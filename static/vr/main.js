// The graph explorer in a headset, on an emulated headset, and on a plain screen: one scene, one set of panels.
// view.js draws, sim.js lays out and lets nodes be dragged, ui.js is the in-world panels. This file holds the
// state, talks to the API, and turns hands, controllers and the mouse into the same few gestures.
// Read-only toward the database. The graph moves; the wearer never does.
import * as THREE from 'three';
import { createView, guessIcon } from './view.js';
import { createSim, LAYOUTS, TILT } from './sim.js';
import { createUi } from './ui.js';

const $ = s => document.querySelector(s);
const MAX_NODES = 600, MAX_LINKS = 1500, MAX_RAW = 3000, UNDO_DEPTH = 40;
const DIST = 1.8, DIST_SCREEN = 2.05, HEIGHT = 0.02, RADIUS = 0.85, EYE = 1.5, DEG = Math.PI / 180;
const params = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const TAIL = ' UNWIND ns AS x MATCH (x)-[r]->(y) WHERE y IN ns RETURN x, r, y';
const around = (match, hops) => `MATCH ${match}-[*0..${hops}]-(n) WITH collect(DISTINCT n) AS ns` + TAIL;
export const SCENES = [
  { id: 'aws', label: 'AWS account', root: '000000000000', cypher: around("(a:AWSAccount {id:'000000000000'})", 2) },
  { id: 'homer', label: 'Homer everywhere', root: 'hjsimpson@simpson.corp', cypher: around("(u:User {id:'hjsimpson@simpson.corp'})", 2) },
  { id: 'okta', label: 'Okta to AWS', root: 'test-okta-org-id', cypher: around("(o:OktaOrganization {id:'test-okta-org-id'})", 2) },
  { id: 'github', label: 'GitHub', root: null, cypher: around("(g:GitHubOrganization {username:'simpsoncorp'})", 2) },
  { id: 'keycloak', label: 'Keycloak', root: null, cypher: around("(k:KeycloakRealm {name:'simpson-corp'})", 1) },
  { id: 'containers', label: 'Containers', root: null, cypher: "MATCH (l:GCPArtifactRegistryImageLayer {id:'sha256:test-gar-supply-chain-project-shared'})-[*0..1]-(n) WITH collect(DISTINCT n) AS core UNWIND core AS c OPTIONAL MATCH (c)--(ri:GCPArtifactRegistryRepositoryImage) WITH core, collect(DISTINCT ri) AS ris WITH core + ris AS ns" + TAIL },
];

// ---------- state --------------------------------------------------------------------
const S = {
  cfg: null, schema: null, cat: {}, scene: null, layout: 'force',
  nodes: [], raw: [], links: [], index: new Map(), pair: new Map(), adj: [], loaded: new Uint32Array(0), // links: what the type filters let through
  pos: new Float32Array(0), size: RADIUS, anim: null,                           // pos is what is on screen now
  selected: -1, link: -1, tab: 'properties', history: [],
  gone: new Uint8Array(0), hidden: new Uint8Array(0), off: { family: new Set(), category: new Set(), type: new Set() }, // gone: hidden by hand. hidden: with the filters
  focusOn: false, focusRoot: -1, focus: null, pathFrom: -1, route: null, path: null,
  floors: null, root: null, counts: [0, 0], undo: [], busy: false, online: true, popover: null, filters: false, down: '',
};
let stage = 'screen'; // 'screen', 'head' (a headset), or 'eyes' (the emulator's picture for both eyes)
let screen = true; // one flat picture, not a headset: panels and graph stand so that all of them fit in it
const place = () => new THREE.Vector3(0, HEIGHT, screen ? -DIST_SCREEN : -DIST);
const pose = { yaw: 0, pitch: 0, scale: 1, spin: 0, pos: place(), to: null }; // where the graph stands, relative to the head
const stats = { frames: 0, missed: 0, interval: 0, rate: null, jsMs: 0, draws: 0, tris: 0, step: 0 };
const VR = window.__vr = { ready: false, presenting: false, error: null, stats, S, view: pose };

// ---------- API ----------------------------------------------------------------------
async function api(path, body, ms = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal });
    const text = await r.text(); let j = null;
    try { j = JSON.parse(text); } catch { /* an unknown path answers in plain text */ }
    if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`);
    return j;
  } catch (e) { throw e.name === 'AbortError' ? new Error('No answer in time.') : e; } finally { clearTimeout(t); }
}
async function whyDown() {
  try { await api('/api/styles', null, 4000); return 'The explorer is running, but Neo4j is not answering. Retrying…'; }
  catch { return 'Reconnecting to your Mac. Keep it awake and the cable in.'; }
}

// ---------- styles: the same rules as app.js (familyOf, initStyles, edgeColor, nodeCaption) ----
const CORAL = '#e07a5f', OTHER = { id: 'other', label: 'Other', color: '#8a8f98' };
const CORAL_EDGE = /TRUST|POLICY|IP_RULE|ALLOWED_BY|ASSUMED_ROLE|ASSUME_ROLE|STS_ASSUMEROLE/i;
const fmt = v => v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
function initStyles() {
  const pal = S.cfg.fallback_palette; let k = 0; S.cat = {};
  for (const c of new Set([...Object.keys(S.cfg.categories), ...Object.keys(S.schema?.categories || {})])) {
    const d = S.cfg.categories[c];
    S.cat[c] = { color: d?.color || pal[k++ % pal.length], icon: d?.icon || null, caption: d?.caption || null };
  }
}
function catStyle(c) {
  if (!S.cat[c]) { const pal = S.cfg.fallback_palette; S.cat[c] = { color: pal[Object.keys(S.cat).length % pal.length], icon: null, caption: null }; }
  return S.cat[c];
}
function edgeColor(type) {
  const def = S.cfg.edges.default_color, c = S.cfg.edges.colors[type] || def;
  return c.toLowerCase() !== def.toLowerCase() ? c : CORAL_EDGE.test(type || '') ? CORAL : def;
}
function familyOf(name) {
  const n = String(name || ''), listed = S.cfg.categories[n];
  if (listed && Object.hasOwn(listed, 'family')) return listed.family || OTHER.id;
  const rule = [[/tag$/i, null], [/GuardDuty|Inspector|CVE|Finding|^Risk$/i, 'findings'], [/^GitHub|^ProgrammingLanguage/i, 'github'], [/^Okta/i, 'okta'], [/^GCP/i, 'gcp'], [/S3|RDS|KMS|Bucket/i, 'storage'],
    [/Vpc|Subnet|SecurityGroup|IpPermission|IpRange|Network/i, 'network'], [/User|Group|Role|Principal|Policy|AccessKey/i, 'identity'], [/Account|EC2|Lambda|LoadBalancer|InstanceProfile|KeyPair|Compute/i, 'compute']].find(([re]) => re.test(n));
  return rule?.[1] || OTHER.id;
}
function caption(n) {
  const st = catStyle(n.category), p = n.props || {}, own = st.caption && st.caption.length;
  let parts = (own ? st.caption : S.cfg.fallback_caption).map(k => fmt(p[k])).filter(Boolean);
  if (!own) parts = parts.slice(0, 1);
  // Some sample users have no name. The 2D page shows their category; here their email or id tells them apart.
  return parts.join(' - ') || fmt(p.email) || fmt(p.id) || n.category;
}
const iconFor = new Map();
function style(n) {
  const st = catStyle(n.category), k = n.category;
  if (!iconFor.has(k)) iconFor.set(k, st.icon && window.ICONS?.[st.icon] ? st.icon : guessIcon(n, window.ICONS));
  return { color: st.color, icon: iconFor.get(k), letter: (n.category || '?')[0].toUpperCase() };
}

// ---------- three --------------------------------------------------------------------
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(0); renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60); scene.add(camera);
scene.add(new THREE.HemisphereLight(0xffffff, 0x59636e, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 3, 2); scene.add(sun);
// rig sits at the head, turned the way the wearer faced. The graph and the panels hang from it.
const rig = new THREE.Group(); rig.position.set(0, EYE, 0); scene.add(rig);
const graph = new THREE.Group(); rig.add(graph);
const view = createView({ scene, graph, maxNodes: MAX_NODES, maxLinks: MAX_LINKS, icons: window.ICONS });
const sim = createSim();
let theme = 'dark'; try { if (localStorage.getItem('gx:vr:theme') === 'light') theme = 'light'; } catch { /* storage is off */ }
const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
const worldOf = (i, out = new THREE.Vector3()) => out.fromArray(S.pos, i * 3).applyMatrix4(graph.matrixWorld);

// ---------- graph structure ----------------------------------------------------------
function buildLinks(nodes, raw, offTypes = null) {
  const index = new Map(nodes.map((n, i) => [n.id, i])), pair = new Map(), links = [];
  for (const e of raw) {
    const s = index.get(e.source), t = index.get(e.target); if (s === undefined || t === undefined || s === t || offTypes?.has(e.type)) continue;
    const a = Math.min(s, t), b = Math.max(s, t), k = a * 4096 + b, coral = edgeColor(e.type) === CORAL; let i = pair.get(k);
    if (i === undefined) { if (links.length >= MAX_LINKS) continue; i = links.length; pair.set(k, i); links.push({ a, b, edges: [], color: edgeColor(e.type), coral: false, forward: false, back: false }); }
    const l = links[i]; l.edges.push(e); if (coral) { l.coral = true; l.color = CORAL; } if (s === a) l.forward = true; else l.back = true;
  }
  return { index, pair, links };
}
const linkBetween = (a, b) => S.pair.get(Math.min(a, b) * 4096 + Math.max(a, b)) ?? -1;
function simJob() { // what sim.js needs to know about the graph on screen
  const fam = new Map(), cat = new Map(), id = (m, k) => { if (!m.has(k)) m.set(k, m.size); return m.get(k); };
  return { n: S.nodes.length, links: S.links.map(l => [l.a, l.b]), degree: S.nodes.map(n => n.degree || 0), radius: Float32Array.from(S.nodes, (_, i) => view.radius(i)),
    families: Int32Array.from(S.nodes, n => { const f = familyOf(n.category); return f === OTHER.id ? -1 : id(fam, f); }), categories: Int32Array.from(S.nodes, n => id(cat, n.category)) };
}
function structure(nodes, raw) { // new nodes, relationships or type filters. Positions of nodes that stay are kept.
  const at = new Map(S.nodes.map((n, i) => [n.id, i])), was = S.pos, sel = S.links[S.link]?.edges[0]?.id, pos = new Float32Array(nodes.length * 3), known = new Uint8Array(nodes.length);
  nodes.forEach((n, i) => { const j = at.get(n.id); if (j !== undefined) { pos.set(was.subarray(j * 3, j * 3 + 3), i * 3); known[i] = 1; } });
  Object.assign(S, { nodes, raw, pos }, buildLinks(nodes, raw, S.off.type)); S.adj = nodes.map(() => []); S.links.forEach((l, k) => { S.adj[l.a].push([l.b, k]); S.adj[l.b].push([l.a, k]); });
  S.loaded = new Uint32Array(nodes.length); for (const e of raw) { const a = S.index.get(e.source), b = S.index.get(e.target); if (a !== undefined) S.loaded[a]++; if (b !== undefined && b !== a) S.loaded[b]++; }
  S.link = sel === undefined ? -1 : S.links.findIndex(l => l.edges.some(e => e.id === sel));
  view.setGraph({ nodes, links: S.links, style, caption, badge: hiddenCount }); view.setPositions(pos); return known;
}
const hiddenCount = i => S.nodes[i] ? Math.max(0, (S.nodes[i].degree || 0) - S.loaded[i]) : 0;
function extent(p) { // the radius that holds 95% of the nodes, and nearly holds the farthest one
  const d = []; for (let i = 0; i < p.length; i += 3) d.push(Math.hypot(p[i], p[i + 1], p[i + 2])); d.sort((a, b) => a - b); return Math.max(d[Math.ceil((d.length - 1) * 0.95)] || 0, (d.at(-1) || 0) * 0.9);
}
function glide(to, ms, from = Float32Array.from(S.pos)) {
  S.size = Math.max(0.1, extent(to)); S.pos = Float32Array.from(from); S.anim = { from, to, t0: performance.now(), ms }; view.setPositions(S.pos); }
const rest = () => Float32Array.from(S.anim ? S.anim.to : S.pos);

/** Works out everything that follows from the filters and the selection, then repaints. */
function settleState() {
  const n = S.nodes.length, shown = i => i >= 0 && i < n && !S.hidden[i];
  S.hidden = Uint8Array.from(S.nodes, (x, i) => S.gone[i] || S.off.category.has(x.category) || S.off.family.has(familyOf(x.category)) ? 1 : 0); sim.setHidden(S.hidden);
  if (!shown(S.selected)) S.selected = -1;
  const l = S.links[S.link]; if (!l || !shown(l.a) || !shown(l.b)) S.link = -1; if (S.selected >= 0) S.link = -1;
  if (!shown(S.pathFrom)) S.pathFrom = -1;
  if (S.focusOn && S.selected >= 0) S.focusRoot = S.selected; if (!shown(S.focusRoot)) { S.focusOn = false; S.focusRoot = -1; }
  S.focus = S.focusOn ? new Set([S.focusRoot, ...S.adj[S.focusRoot].map(x => x[0]).filter(shown)]) : null;
  S.counts = [n - S.hidden.reduce((a, b) => a + b, 0), S.raw.filter(e => { const a = S.index.get(e.source), b = S.index.get(e.target); return shown(a ?? -1) && shown(b ?? -1) && !S.off.type.has(e.type); }).length];
  if (S.route) { const steps = S.route.slice(1).map((b, i) => linkBetween(S.route[i], b)); if (!S.route.every(shown) || steps.includes(-1)) S.route = null; else S.path = new Set(steps); } if (!S.route) S.path = null;
  refreshUi();
}

// ---------- undo ---------------------------------------------------------------------
const snapshot = () => ({ scene: S.scene, layout: S.layout, nodes: S.nodes, raw: S.raw, pos: rest(), pinned: sim.pinned.slice(), gone: S.gone.slice(), selected: S.nodes[S.selected]?.id ?? null, edge: S.links[S.link]?.edges[0]?.id ?? null,
  off: Object.fromEntries(Object.entries(S.off).map(([k, v]) => [k, new Set(v)])), focusOn: S.focusOn, focusRoot: S.focusRoot, route: S.route, pathFrom: S.pathFrom, floors: S.floors, root: S.root });
/** Saves the state before a change. label finishes the sentence "Undid: ...". */
function pushUndo(label) { if (!S.nodes.length) return null; const s = { ...snapshot(), label }; S.undo.push(s); if (S.undo.length > UNDO_DEPTH) S.undo.shift(); return s; }
function forget(s) { const i = S.undo.indexOf(s); if (i >= 0) S.undo.splice(i, 1); } // a change that did not happen after all
function undo() {
  // An answer still on its way belongs to the graph on screen now.
  if (S.busy) return toast('Still loading. Try again in a moment.');
  if (pointers.some(p => p.press?.mode === 'drag')) return toast('Let go of the node first');
  if (search.open) openSearch(false);
  const last = S.undo.pop(); if (!last) return toast('Nothing to undo');
  const rebuild = last.nodes !== S.nodes || last.raw !== S.raw || [...last.off.type].join() !== [...S.off.type].join(), now = S.nodes[S.selected]?.id; S.off = last.off;
  if (rebuild) { const known = structure(last.nodes, last.raw); known.forEach((k, i) => { if (!k) S.pos.set(last.pos.subarray(i * 3, i * 3 + 3), i * 3); }); }
  Object.assign(S, { scene: last.scene, layout: last.layout, gone: last.gone, focusOn: last.focusOn, focusRoot: last.focusRoot, route: last.route, pathFrom: last.pathFrom, root: last.root }); setFloors(last.floors);
  S.selected = S.index.get(last.selected) ?? (last.edge === null ? S.index.get(now) : -1) ?? -1; // nothing was selected then: what is selected now stays S.link = last.edge === null ? -1 : S.links.findIndex(l => l.edges.some(e => e.id === last.edge));
  sim.load({ ...simJob(), pos: last.pos, pinned: last.pinned }); glide(last.pos, 450); settleState(); settleView(chosen()); toast(last.label ? `Undid: ${last.label}` : 'Undone');
}

// ---------- loading ------------------------------------------------------------------
async function busy(label, fn) {
  if (S.busy) { toast('Still loading. Try again in a moment.'); return false; }
  S.busy = true; setStatus(label); refreshUi();
  try { await fn(); S.online = true; return true; }
  catch (e) { console.warn('vr:', e.message); toast(e.message); return false; }
  finally { S.busy = false; setStatus(); refreshUi(); }
}
function setFloors(list) { if (list === S.floors) return; S.floors = list; view.setFloors(list, TILT); }
function floorsOf(to) { // the plates of the Layers layout: which nodes share a height, and what most of them are
  const c = Math.cos(TILT), s = Math.sin(TILT), rows = []; let rx = 0, rz = 0; const fams = new Map((S.cfg.families || []).map(f => [f.id, f]));
  S.nodes.map((_, i) => [to[i * 3 + 1] * c + to[i * 3 + 2] * s, i]).sort((a, b) => b[0] - a[0]).forEach(([y, i]) => { if (!rows.length || rows.at(-1).y - y > 0.02) rows.push({ y, of: [] }); rows.at(-1).of.push(i); rx = Math.max(rx, Math.abs(to[i * 3])); rz = Math.max(rz, Math.abs(to[i * 3 + 2] * c - to[i * 3 + 1] * s)); });
  return rows.map(({ y, of }) => {
    const top = f => { const m = new Map(); for (const i of of) { const k = f(S.nodes[i]); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); }, f = top(n => familyOf(n.category)), g = top(n => n.category), named = fams.get(f[0][0]);
    const label = named && f[0][1] >= of.length * 0.5 ? named.label : g[0][1] >= of.length * 0.7 ? g[0][0] : 'Other'; return { y, rx: rx + 0.09, rz: rz + 0.07, label: `${label}  ${of.length}`, color: label === 'Other' ? OTHER.color : label === g[0][0] ? catStyle(label).color : named.color };
  });
}
async function showNodes(nodes, raw, sceneId, rootId) {
  dropDrags(); nodes = nodes.slice(0, MAX_NODES); raw = raw.slice(0, MAX_RAW); pushUndo(sceneId ? `opening ${SCENES.find(s => s.id === sceneId).label}` : 'opening a search result');
  Object.assign(S, { scene: sceneId, selected: -1, link: -1, history: [], focusOn: false, focusRoot: -1, route: null, pathFrom: -1, popover: null, gone: new Uint8Array(nodes.length), hidden: new Uint8Array(nodes.length), off: { family: new Set(), category: new Set(), type: new Set() }, pos: new Float32Array(0), anim: null, nodes: [] });
  setFloors(null); graph.visible = false; structure(nodes, raw); // nothing to see until the layout is there
  let root = rootId ? nodes.findIndex(n => n.props?.id === rootId || n.id === rootId) : -1;
  if (root < 0) root = nodes.reduce((best, n, i) => S.adj[i].length > S.adj[best].length ? i : best, 0);
  S.root = nodes[root]?.id ?? null; sim.load({ ...simJob(), pos: null }); let to; try { to = await sim.layout(S.layout, { root }); } finally { graph.visible = !search.open; }
  if (!sceneId) S.selected = root; // a scene opens calm, with nothing selected
  if (S.layout === 'layers') setFloors(floorsOf(to)); glide(to, 1200); settleState(); resetPose(false); settleView(chosen());
}
const openScene = id => busy('Loading…', async () => {
  const sc = SCENES.find(s => s.id === id), r = await api('/api/cypher', { query: sc.cypher, limit: 1000 }, 70000);
  if (!r.nodes.length) throw new Error(`This database has no data for "${sc.label}".`);
  await showNodes(r.nodes, r.edges, id, sc.root); if (r.truncated) toast('Showing part of this scene');
});
const useLayout = name => busy('Arranging…', async () => {
  const to = await sim.layout(name, { root: S.selected >= 0 ? S.selected : S.focusRoot >= 0 ? S.focusRoot : S.index.get(S.root) ?? -1 });
  dropDrags(); pushUndo(`${name[0].toUpperCase()}${name.slice(1)} layout`); S.layout = name; S.popover = null; setFloors(name === 'layers' ? floorsOf(to) : null); glide(to, 900); settleState();
  framed = true; settleView(chosen(), { pose: { ...goal(), yaw: pose.yaw - wrap(pose.yaw), pitch: 0 } }); // level, and seen from the front
});
const expand = i => busy('Expanding…', async () => {
  const node = S.nodes[i]; if (!node) return;
  if (S.nodes.length >= MAX_NODES) throw new Error('The scene is full. Undo, or open another scene.');
  const r = await api('/api/expand', { ids: [node.id], visible: S.nodes.map(n => n.id), limit: 40, offset: 0, on_screen: { nodes: S.nodes.length, edges: S.raw.length }, budget: { nodes: MAX_NODES, edges: MAX_RAW } });
  const old = S.nodes.length, fresh = r.nodes.filter(n => !S.index.has(n.id)).slice(0, MAX_NODES - old), have = new Set(S.raw.map(e => e.id)), raw = S.raw.concat(r.edges.filter(e => !have.has(e.id)));
  if (!fresh.length && raw.length === S.raw.length) return toast('Nothing more to add');
  dropDrags(); pushUndo(`expanding ${caption(node)}`); const before = rest(); structure(S.nodes.concat(fresh), raw);
  S.gone = Uint8Array.from(S.nodes, (_, k) => S.gone[k] || 0); const to = sim.add({ ...simJob(), parent: i, pos: before }), from = Float32Array.from(S.pos);
  fresh.forEach((_, k) => from.set(S.pos.subarray(i * 3, i * 3 + 3), (old + k) * 3)); // new nodes come out of the one that was opened
  glide(to, 700, from); S.selected = i; settleState(); settleView([i]); const off = fresh.filter((_, k) => S.hidden[old + k]).length;
  toast(`Added ${count(fresh.length, 'node')}${off ? `, ${off} hidden by your filters` : ''}`);
});

// ---------- selecting and walking ----------------------------------------------------
const here = () => S.selected >= 0 ? { node: S.nodes[S.selected].id } : S.link >= 0 ? { edge: S.links[S.link].edges[0].id } : null;
function remember() { const h = here(); if (h) { h.pose = goal(); h.framed = framed; S.history.push(h); if (S.history.length > 60) S.history.shift(); } }
function select(i, { face = false, keep = false } = {}) {
  if (i < 0 || i >= S.nodes.length) return deselect();
  if (S.hidden[i]) return toast('That node is hidden. Show all in Filters brings it back.');
  if (i !== S.selected) { if (!keep) remember(); S.selected = i; S.link = -1; S.popover = null; settleState(); }
  settleView([i], face ? { face } : { refit: false });
}
function selectLink(k, { face = false, keep = false } = {}) {
  const l = S.links[k]; if (!l) return; if (k !== S.link) { if (!keep) remember(); S.link = k; S.selected = -1; S.popover = null; settleState(); }
  settleView([l.a, l.b], face ? { face } : { refit: false });
}
/** An empty press lets go of the selection and nothing else. Back returns to it, and a path has its own button. */
function deselect() { if (S.selected < 0 && S.link < 0 && !S.popover) return; remember(); S.selected = S.link = -1; S.popover = null; settleState(); }
function endPath() { if (!S.route && S.pathFrom < 0) return; if (S.route) pushUndo('ending the path'); S.route = null; S.pathFrom = -1; settleState(); }
function back() {
  while (S.history.length) {
    const h = S.history.pop(), i = h.node === undefined ? -1 : S.index.get(h.node) ?? -1, k = h.edge === undefined ? -1 : S.links.findIndex(l => l.edges.some(e => e.id === h.edge));
    if (i >= 0 && i !== S.selected && !S.hidden[i]) select(i, { keep: true }); else if (k >= 0 && k !== S.link && !S.hidden[S.links[k].a] && !S.hidden[S.links[k].b]) selectLink(k, { keep: true }); else continue;
    framed = h.framed; settleView(chosen(), { pose: h.pose }); return; // the graph stands as it stood then
  }
  toast('Nothing to go back to'); refreshUi();
}
/** A node picked in the scene or by search also ends a path that was started. Walking along relationships does not. */
function choose(i, o) { if (S.pathFrom >= 0 && S.pathFrom !== i) path(i); select(i, o); }
function path(i) {
  if (S.pathFrom === i) { S.pathFrom = -1; toast('Path cancelled'); return settleState(); }
  if (S.pathFrom < 0) { S.pathFrom = i; S.route = null; toast('Now press the node the path should lead to.', 7000); return settleState(); }
  const from = S.pathFrom, prev = new Map([[from, -1]]), q = [from];
  for (let h = 0; h < q.length && !prev.has(i); h++) for (const [j] of S.adj[q[h]]) if (!prev.has(j) && !S.hidden[j]) { prev.set(j, q[h]); q.push(j); }
  if (!prev.has(i)) { S.pathFrom = -1; toast('No path between them on screen. Expand a node and try again.'); return settleState(); }
  S.pathFrom = -1; pushUndo(`path to ${caption(S.nodes[i])}`); const route = []; for (let j = i; j >= 0; j = prev.get(j)) route.unshift(j); S.route = route; settleState();
  toast(`${count(route.length - 1, 'step')} from ${caption(S.nodes[from])} to ${caption(S.nodes[i])}`, 6000);
}
function focus() {
  if (!S.focusOn && S.selected < 0) return toast('Select a node first'); pushUndo(S.focusOn ? 'ending focus' : `focus on ${caption(S.nodes[S.selected])}`); S.focusOn = !S.focusOn; S.focusRoot = S.focusOn ? S.selected : -1; settleState();
}
function hide(i) { if (!S.nodes[i]) return; const name = caption(S.nodes[i]); pushUndo(`hiding ${name}`); S.gone[i] = 1; settleState(); toast(`Hid ${name}. Undo brings it back.`); }
function pin(i) { pushUndo(`${sim.pinned[i] ? 'unpinning' : 'pinning'} ${caption(S.nodes[i])}`); sim.pin(i, !sim.pinned[i]); refreshUi(); }
function toggle(kind, id) {
  const set = S.off[kind], name = kind === 'family' ? facts?.families.find(f => f.id === id)?.label || id : id; dropDrags(); pushUndo(`${set.has(id) ? 'showing' : 'hiding'} ${name}`); if (!set.delete(id)) set.add(id);
  if (kind === 'type') relink(); settleState();
}
function only(kind, id) { // this one alone; a second press brings the others back
  const rows = facts[{ family: 'families', category: 'categories', type: 'types' }[kind]], set = S.off[kind], others = rows.map(r => r.id ?? r.name).filter(x => x !== id), alone = !set.has(id) && others.every(x => set.has(x));
  dropDrags(); pushUndo(`only ${rows.find(r => (r.id ?? r.name) === id)?.label || id}`); set.clear(); if (!alone) others.forEach(x => set.add(x));
  if (kind === 'type') relink(); else S.off[kind === 'family' ? 'category' : 'family'].clear(); settleState();
}
function relink() { const at = rest(), pins = sim.pinned.slice(); structure(S.nodes, S.raw); sim.load({ ...simJob(), pos: at, pinned: pins }); }
function showAll() { dropDrags(); pushUndo('Show all'); const types = S.off.type.size; Object.values(S.off).forEach(s => s.clear()); S.gone.fill(0); if (types) relink(); settleState(); }

// ---------- search -------------------------------------------------------------------
const search = { open: false, text: '', rows: [], seq: 0, timer: 0, note: 'Type two or more letters' };
function setSearch(text) {
  search.text = text.slice(0, 60); clearTimeout(search.timer); const seq = ++search.seq;
  if (search.text.trim().length < 2) { search.rows = []; search.note = 'Type two or more letters'; return refreshUi(); }
  search.note = 'Searching…'; refreshUi();
  search.timer = setTimeout(async () => {
    try {
      const r = await api('/api/search?limit=20&q=' + encodeURIComponent(search.text.trim()));
      if (seq !== search.seq) return; search.rows = r.nodes; search.note = r.nodes.length ? '' : 'No match';
    } catch (e) { if (seq !== search.seq) return; search.rows = []; search.note = e.message; }
    refreshUi();
  }, 300);
}
async function pickResult(n) {
  const i = S.index.get(n.id); if (i === undefined && S.busy) return toast('Still loading. Try again in a moment.');
  openSearch(false); if (i !== undefined) return choose(i, { face: true });
  await busy('Opening…', async () => {
    const r = await api('/api/expand', { ids: [n.id], visible: [n.id], limit: 40, offset: 0, on_screen: { nodes: 1, edges: 0 }, budget: { nodes: MAX_NODES, edges: MAX_RAW } });
    await showNodes([n, ...r.nodes.filter(x => x.id !== n.id)], r.edges, null, n.id);
  });
}
let quietUntil = 0; // the second half of a double click on a result must not press what appears behind it
function openSearch(on) { dropDrags(); if (on && !search.open) setSearch(''); if (!on && search.open) quietUntil = performance.now() + 400; search.open = !!on; S.popover = null; graph.visible = !on; refreshUi(); }
function typeKey(key) { // a real keyboard, on the flat page or beside the emulated headset
  if (!search.open) return false;
  if (key === 'Escape') openSearch(false); else if (key === 'Enter') { if (search.rows[0]) pickResult(search.rows[0]); } else if (key === 'Backspace') setSearch(search.text.slice(0, -1)); else if ([...key].length === 1) setSearch(search.text + key); else return false;
  return true;
}

// ---------- panels -------------------------------------------------------------------
const ui = createUi({ rig, icons: window.ICONS, theme, actions: {
  scene: openScene, layout: useLayout, openSearch, key: ch => setSearch(search.text + ch), backspace: () => setSearch(search.text.slice(0, -1)), clear: () => setSearch(''), result: pickResult,
  expand, focus, pin, hide, center, path, selectNode: i => select(i, { face: true }), selectLink: k => selectLink(k, { face: true }), deselect, back, endPath, only,
  toggleFamily: id => toggle('family', id), toggleCategory: id => toggle('category', id), toggleType: id => toggle('type', id), showAll, undo, reset: () => resetPose(true),
  theme: () => setTheme(theme === 'dark' ? 'light' : 'dark'), popover: p => { S.popover = p; refreshUi(); }, filters: b => { S.filters = b; refreshUi(); }, tab: t => { S.tab = t; refreshUi(); },
  exit: () => { const s = renderer.xr.getSession(); if (s) s.end(); else if (xrOk) enterVR(); else location.href = '/'; },
} });
let xrOk = false, exploring = false;
const flat = () => !renderer.xr.isPresenting, live = () => !flat() || !xrOk || exploring; // the landing page of a headset shows the graph and one big button
function legend() {
  const fams = new Map((S.cfg?.families || []).map(f => [f.id, f])), tally = list => { const m = new Map(); for (const k of list) m.set(k, (m.get(k) || 0) + 1); return m; };
  const F = tally(S.nodes.map(n => familyOf(n.category))), C = tally(S.nodes.map(n => n.category)), T = tally(S.raw.map(e => e.type)), by = m => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0]));
  return { families: by(F).map(([id, c]) => ({ ...(fams.get(id) || { ...OTHER, id, label: id === OTHER.id ? OTHER.label : id }), count: c, on: !S.off.family.has(id) })),
    categories: by(C).map(([name, c]) => ({ name, color: catStyle(name).color, count: c, on: !S.off.category.has(name) && !S.off.family.has(familyOf(name)) })),
    types: by(T).map(([name, c]) => ({ name, count: c, on: !S.off.type.has(name), coral: edgeColor(name) === CORAL })) };
}
let facts = null, factsOf = [];
function refreshUi() {
  if (!S.cfg) return; const key = [S.nodes, S.raw, ...Object.values(S.off).map(s => [...s].join())]; if (!facts || key.some((k, i) => k !== factsOf[i])) { facts = legend(); factsOf = key; }
  ui.refresh({ scene: S.scene, scenes: SCENES, layout: S.layout, layouts: LAYOUTS, nodes: S.nodes, links: S.links, selectedNode: S.selected, selectedLink: S.link, caption, style, hiddenCount, ...facts, focusOn: S.focusOn, pathFrom: S.pathFrom, pinned: sim.pinned,
    search, popover: S.popover, filtersOpen: S.filters && !search.open, tab: S.tab, busy: S.busy, shownNodes: S.counts[0], shownLinks: S.counts[1], allLinks: S.raw.length, routeOn: !!S.route, canUndo: S.undo.length > 0, history: S.history.length, exit: flat() ? xrOk ? { icon: 'ArrowExpandAll', label: 'Enter VR' } : { icon: 'ArrowLeft', label: '2D view' } : null });
  ui.group.visible = live(); $('#start').hidden = !(VR.ready && flat() && xrOk && !exploring); paintStatus();
}
function setTheme(t) { theme = t; try { localStorage.setItem('gx:vr:theme', t); } catch { /* storage is off */ } view.setTheme(t); ui.setTheme(t); document.body.classList.toggle('light', t === 'light'); refreshUi(); }
let status = '';
function toast(msg, ms = 4000) { status = ''; ui.toast(msg, ms); $('#say').textContent = msg; if (live()) return; $('#status').textContent = msg; clearTimeout(toast.t); toast.t = setTimeout(paintStatus, ms || 4000); }
function setStatus(msg) { if (msg) { status = msg; ui.toast(msg, 0); } else if (status) { status = ''; ui.toast(''); } paintStatus(); }
function paintStatus() {
  const bad = !S.online && S.down; $('#status').textContent = bad || status || (S.nodes.length ? `${count(S.nodes.length, 'node')}, ${count(S.raw.length, 'relationship')}` : 'Loading the graph…'); $('#status').classList.toggle('bad', !!bad);
}
function setOnline(ok, why = '') { if (ok === S.online && why === S.down) return; S.online = ok; S.down = why; ui.toast(ok ? '' : why, 0); paintStatus(); }

// ---------- where the graph stands ---------------------------------------------------
function turn(yaw, pitch) { pose.yaw += yaw; pose.pitch = clamp(pose.pitch + pitch, -1.2, 1.2); pose.to = null; }
function clampPose(p = pose) { // the nearest part of the graph stays at least 40 cm from the head
  p.scale = clamp(p.scale, 0.3, 3); const min = S.size * p.scale + 0.4, d = p.pos.length();
  if (d < min) { if (d < 1e-3) p.pos.set(0, 0, -min); else p.pos.multiplyScalar(min / d); } else if (d > 6) p.pos.multiplyScalar(6 / d);
}
function zoom(f) { pose.scale *= f; pose.to = null; framed = false; clampPose(); }
const goal = () => ({ yaw: pose.to?.yaw ?? pose.yaw, pitch: pose.to?.pitch ?? pose.pitch, scale: pose.to?.scale ?? pose.scale, pos: (pose.to?.pos ?? pose.pos).clone() }); // where the graph stands, or is on its way to
let framed = true; // the page keeps the graph fitted to the free part of the view, until the wearer carries or scales it
const twoEyes = () => !!window.__emulate?.state.stereo;
function lens() { // half the width and height of the picture as tangents, and how far it looks down
  if (flat()) { const h = Math.tan(camera.fov / 2 * DEG); return [h * camera.aspect, h, -camera.rotation.x]; }
  if (window.__emulate && !twoEyes()) { const h = Math.tan(window.__emulate.device.fovy / 2); return [h * innerWidth / innerHeight, h, 5 * DEG]; }
  return [0.9, 0.62, 5 * DEG]; // what a wearer takes in without turning the head
}
const tilt = (v, g) => { const c = Math.cos(g), s = Math.sin(g), y = v.y * c - v.z * s; v.z = v.y * s + v.z * c; v.y = y; return v; };
function room() { // the free part of the view, between the open panels
  const [w, h, g] = lens(), r = { l: -w * 0.94, r: w * 0.94, b: -h * 0.9, t: h * 0.9, g }, at = (name, x, y) => { const v = ui.edge(name, x, y); return v && tilt(v, g); };
  if (!live()) { r.b = -h * 0.5; return r; }
  const dock = at('dock', 0, 1), right = at('inspector', -1, 0), left = at('filters', 1, 0);
  if (dock) r.b = Math.max(r.b, dock.y / -dock.z + 0.07); if (right) r.r = Math.min(r.r, right.x / -right.z - 0.035); if (left) r.l = Math.max(r.l, left.x / -left.z + 0.035); return r;
}
const turned = (i, t, q, g, out) => tilt(out.fromArray(S.anim ? S.anim.to : S.pos, i * 3).multiplyScalar(t.scale).applyQuaternion(q).add(t.pos), g);
const spinOf = t => new THREE.Quaternion().setFromEuler(new THREE.Euler(t.pitch, t.yaw, 0, 'XYZ'));
function fitPose(yaw, pitch) { // the size and place at which every node on show fills the free part of the view
  const R = room(), far = place().length(), q = spinOf({ yaw, pitch }), pts = [], v = tmp.a, cap = clamp((far - 0.42) / S.size, 0.3, 2), zero = { scale: 1, pos: new THREE.Vector3() };
  for (let i = 0; i < S.nodes.length; i++) if (!S.hidden[i]) { turned(i, zero, q, R.g, v); pts.push(v.x, v.y, v.z, view.radius(i) * 1.2); }
  for (const f of S.floors || []) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { v.set(a * f.rx, f.y, b * f.rz).applyAxisAngle(tmp.s.set(1, 0, 0), TILT).applyQuaternion(q); tilt(v, R.g); pts.push(v.x, v.y, v.z, 0); }
  let k = Math.min(1, cap), x = (R.l + R.r) / 2 * far, y = (R.t + R.b) / 2 * far;
  for (let round = 0; round < 24 && pts.length; round++) {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < pts.length; i += 4) { const z = Math.max(0.3, far - pts[i + 2] * k), a = (x + pts[i] * k) / z, b = (y + pts[i + 1] * k) / z, r = pts[i + 3] * k / z; x0 = Math.min(x0, a - r); x1 = Math.max(x1, a + r); y0 = Math.min(y0, b - r - 0.025); y1 = Math.max(y1, b + r); }
    k = clamp(k * Math.min((R.r - R.l) / (x1 - x0), (R.t - R.b) / (y1 - y0)) ** 0.8, 0.3, cap); x += ((R.l + R.r) - (x0 + x1)) / 2 * far * 0.9; y += ((R.t + R.b) - (y0 + y1)) / 2 * far * 0.9;
  }
  return { yaw, pitch, scale: k, pos: tilt(new THREE.Vector3(x, y, -far), -R.g) };
}
function clearOf(ids, t) { // slides the graph until these nodes, with the buttons around them and their close neighbours, are clear of the panels
  const R = room(), q = spinOf(t), v = tmp.a, box = [9, 9, -9, -9]; let depth = 1;
  const grow = (b, i, l, d, r, u) => { turned(i, t, q, R.g, v); const z = Math.max(0.3, -v.z); return [Math.min(b[0], v.x / z - l), Math.min(b[1], v.y / z - d), Math.max(b[2], v.x / z + r), Math.max(b[3], v.y / z + u)]; };
  let b = box; for (const i of ids) { b = grow(b, i, 0.115, 0.075, 0.115, 0.14); depth = Math.max(0.3, -v.z); }
  if (ids.length === 1 && S.adj[ids[0]].length <= 24) { let all = b; for (const [j] of S.adj[ids[0]]) if (!S.hidden[j]) all = grow(all, j, 0.03, 0.05, 0.03, 0.03); if (all[2] - all[0] < R.r - R.l && all[3] - all[1] < R.t - R.b) b = all; }
  const slide = (a, z, lo, hi) => z - a > hi - lo ? (lo + hi - a - z) / 2 : a < lo ? lo - a : z > hi ? hi - z : 0;
  t.pos.x += slide(b[0], b[2], R.l, R.r) * depth; t.pos.y += slide(b[1], b[3], R.b, R.t) * depth;
}
/** Moves the graph as little as it takes. ids: nodes that must be easy to see. face: they may not be at the back. refit: fit the whole graph again. */
function settleView(ids = [], { face = false, refit = framed, pose: from = goal() } = {}) {
  const t = from; ids = ids.filter(i => i >= 0 && i < S.nodes.length);
  if (face && ids.length) {
    const p = ids.reduce((v, i) => v.add(restOf(i)), new THREE.Vector3()).divideScalar(ids.length), a = wrap(Math.atan2(p.x, p.z) + t.yaw), most = 55 * DEG;
    if (Math.hypot(p.x, p.z) > 0.12 && Math.abs(a) > most) t.yaw -= a - Math.sign(a) * most;
  }
  if (refit && framed && S.nodes.length) Object.assign(t, fitPose(t.yaw, t.pitch)); if (ids.length) clearOf(ids, t); clampPose(t);
  if (Math.abs(t.yaw - pose.yaw) + Math.abs(t.pitch - pose.pitch) + Math.abs(t.scale - pose.scale) + t.pos.distanceTo(pose.pos) < 1e-3) { pose.to = null; return; } pose.spin = 0; pose.to = t;
}
const chosen = () => S.selected >= 0 ? [S.selected] : S.links[S.link] ? [S.links[S.link].a, S.links[S.link].b] : [];
function resetPose(animate) {
  framed = true; pose.spin = 0; if (!S.nodes.length) return void Object.assign(pose, { yaw: 0, pitch: 0, scale: 1, pos: place(), to: null });
  const t = fitPose(animate ? pose.yaw - wrap(pose.yaw) : 0, 0); if (animate) { pose.to = t; if (!flat()) needPlace = true; } else Object.assign(pose, t, { to: null });
}
const restOf = i => tmp.c.fromArray(S.anim ? S.anim.to : S.pos, i * 3);
function center(i) {
  const p = restOf(i).clone(), yaw = Math.hypot(p.x, p.z) < 0.02 ? pose.yaw : pose.yaw + wrap(-Math.atan2(p.x, p.z) - pose.yaw), scale = clamp(Math.max(pose.scale, 1.2), 0.3, 3), out = Math.hypot(p.x, p.z) * scale;
  const to = { yaw, pitch: 0, scale, pos: new THREE.Vector3(0, -0.04 - p.y * scale, -(1.0 + out)) }; clampPose(to); framed = false; pose.spin = 0; pose.to = to;
}
let seenRoom = '';
function watchRoom() { // a panel opened or closed, or the window changed: the graph moves over
  if (search.open || !S.nodes.length || S.busy || pointers.some(p => p.press || p.squeeze)) return;
  const [w, h] = lens(), key = [stage, live(), w.toFixed(2), h.toFixed(2), ...['inspector', 'filters'].map(n => !!ui.panels.find(p => p.name === n)?.visible)].join(); if (key === seenRoom) return;
  seenRoom = key; settleView(chosen());
}
let needPlace = false;
const head = { pos: new THREE.Vector3(0, EYE, 0), q: new THREE.Quaternion() };
function readHead(frame) {
  if (flat()) { head.pos.copy(camera.position); head.q.copy(camera.quaternion); return; }
  const ref = renderer.xr.getReferenceSpace(), at = frame && ref && frame.getViewerPose(ref); if (!at) return;
  const { position: p, orientation: o } = at.transform; head.pos.set(p.x, p.y, p.z); head.q.set(o.x, o.y, o.z, o.w);
  if (needPlace) { needPlace = false; tmp.a.set(0, 0, -1).applyQuaternion(head.q); rig.position.copy(head.pos); rig.rotation.y = Math.atan2(-tmp.a.x, -tmp.a.z); rig.updateMatrixWorld(true); }
}

// ---------- what a ray points at -----------------------------------------------------
const caster = new THREE.Raycaster();
function aim(ray, { node: nodeCone, link: linkCone, sticky = -1 }) {
  let hit = null; caster.ray.copy(ray);
  if (ui.group.visible) for (const p of ui.panels) { if (!p.visible || !p.mesh.visible) continue; const h = caster.intersectObject(p.mesh, false)[0]; if (h && (!hit || h.distance < hit.distance) && (p !== ui.ring.panel || p.hit(h.uv))) hit = { distance: h.distance, panel: p, uv: h.uv, button: p.hit(h.uv) }; }
  if (hit?.panel === ui.ring.panel) return { panel: hit.panel, button: hit.button, uv: hit.uv, node: -1, link: -1, far: hit.distance }; // the ring is drawn over the nodes, so it is pressed before them
  const node = view.pickNode(ray, hit ? 1e-4 : nodeCone, sticky), far = node >= 0 ? worldOf(node, tmp.a).distanceTo(ray.origin) : Infinity;
  if (hit && !(far < hit.distance)) return { panel: hit.panel, button: hit.button, uv: hit.uv, node: -1, link: -1, far: hit.distance }; // a node in front of a panel is in front of it for the ray too
  if (node >= 0) return { panel: null, button: null, node, link: -1, far };
  const link = view.pickLink(ray, linkCone); return { panel: null, button: null, node: -1, link, far: link >= 0 ? view.lastT : 0 };
}
const same = (a, b) => a?.panel === b?.panel && a?.button?.id === b?.button?.id && a?.node === b?.node && a?.link === b?.link;

// ---------- pointers: two controllers or hands, and the mouse or finger on a flat screen ----
const pointer = extra => ({ ray: new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1)), live: false, hover: null, press: null, squeeze: false, grip: null, hist: [], tick: 0, last: null, held: [false, false], ...extra });
const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tint: { value: new THREE.Color() } }, vertexShader: 'varying float t; void main() { t = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.z, -position.y, 1.0); }',
  fragmentShader: 'uniform vec3 tint; varying float t; void main() { gl_FragColor = vec4(tint, smoothstep(0.0, 0.05, t) * mix(0.75, 0.12, t)); }' });
const beamGeo = new THREE.CylinderGeometry(0.0009, 0.0016, 1, 6, 1, true).translate(0, 0.5, 0), dotGeo = new THREE.RingGeometry(0.55, 1, 24), coreGeo = new THREE.CircleGeometry(0.4, 16);
const lambert = c => new THREE.MeshLambertMaterial({ color: c });
function controllerModel() { // a plain Touch-like shape: a grip, a face, a tracking ring
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0155, 0.075, 4, 12), lambert(0x343a41)), face = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.012, 20), lambert(0x23272c)), ring = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0045, 8, 32), lambert(0x4a525b)), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 14), lambert(0xf3ead7));
  body.rotation.x = Math.PI / 2; body.position.z = 0.02; face.position.set(0, 0.012, -0.036); ring.position.set(0, 0.012, -0.05); ring.rotation.x = -1.05; cap.position.set(0, 0.021, -0.036); g.add(body, face, ring, cap); return g;
}
const BONES = 25, xrPointers = [0, 1].map(i => {
  const o = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  const beam = new THREE.Mesh(beamGeo, beamMat); beam.frustumCulled = false; beam.renderOrder = 9; beam.visible = false; o.add(beam);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }), dot = new THREE.Mesh(dotGeo, mat); dot.add(new THREE.Mesh(coreGeo, mat)); dot.renderOrder = dot.children[0].renderOrder = 12; dot.visible = false; dot.frustumCulled = false;
  const body = controllerModel(); grip.add(body);
  const inst = (geo, n) => { const m = new THREE.InstancedMesh(geo, lambert(0xcfc6b4), n); m.frustumCulled = false; m.count = 0; return m; }, joints = inst(new THREE.IcosahedronGeometry(1, 1), BONES), bones = inst(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), BONES);
  scene.add(o, grip, hand, joints, bones, dot);
  const it = pointer({ i, o, hand, beam, dot, body, joints, bones, source: null });
  o.addEventListener('connected', e => { it.source = e.data; body.visible = !e.data.hand; cancel(it); });
  o.addEventListener('disconnected', () => { cancel(it); it.source = null; it.hover = null; joints.count = bones.count = 0; });
  let whole = false; // a press that ends without 'select' was cut off: the controller went to sleep or left the view
  o.addEventListener('selectstart', () => { whole = false; startPress(it); }); o.addEventListener('select', () => { whole = true; }); o.addEventListener('selectend', () => { if (whole) endPress(it); else cancel(it); });
  o.addEventListener('squeezestart', () => { it.squeeze = true; it.grip = null; it.last = null; }); o.addEventListener('squeezeend', () => { it.squeeze = false; it.grip = null; it.last = null; });
  return it;
});
const mouse = pointer({ flat: true, xy: new THREE.Vector2(9, 9) }), pointers = [...xrPointers, mouse];
const isHand = it => !!it.source?.hand;
const allowed = it => it.flat ? flat() && live() : renderer.xr.getSession()?.visibilityState === 'visible';
function buzz(it, power, ms) { try { it.source?.gamepad?.hapticActuators?.[0]?.pulse?.(power, ms)?.catch?.(() => {}); } catch { /* no haptics */ } }

function cancel(it) { // tracking was lost, or the system took over: the drag is called off
  if (it.press?.mode === 'drag') { sim.release(it.press.node, false); forget(it.press.mark); refreshUi(); }
  it.press = null; it.squeeze = false; it.grip = null; it.last = null; it.hist = [];
}
function dropDrags() { for (const p of pointers) if (p.press?.mode === 'drag' || p.press?.mode === 'wait' && (p.press.node >= 0 || p.press.link >= 0)) { cancel(p); p.press = { mode: 'none' }; } } // their numbers belong to the graph as it was
function startPress(it) {
  if (!it.hover || !allowed(it) || performance.now() < quietUntil) return;
  // A closing pinch drags the ray, so a hand uses what it pointed at 100 ms earlier.
  const then = performance.now() - (isHand(it) ? 100 : 0); let target = it.hover; for (const h of it.hist) if (h.t <= then) target = h.hover;
  const spot = spotOf(it, target); if (lastClick.node >= 0 && lastClick.node < S.nodes.length && performance.now() - lastClick.t < 450 && (!target.panel || target.panel === ui.ring.panel) && spot.angleTo(lastClick.spot) < 2.5 * DEG) target = { panel: null, button: null, node: lastClick.node, link: -1 }; // the second half of a double click: the graph may have moved over since the first
  it.press = { spot, panel: target.panel, button: target.button, node: target.node, link: target.link, mode: 'wait', dir: it.ray.direction.clone(), from: it.ray.origin.clone(), t: performance.now() }; it.last = null; pose.spin = 0; if (target.node < 0) pose.to = null;
}
let lastClick = { node: -1, t: 0, spot: null };
const spotOf = (it, h) => it.ray.origin.clone().addScaledVector(it.ray.direction, h.far || 2).sub(head.pos); // which way the wearer looks at it
function endPress(it) {
  const p = it.press; it.press = null; it.last = null; if (!p || !allowed(it)) return;
  if (p.mode === 'drag') {
    if (p.node >= S.nodes.length) return; if (p.travel < 0.012) { sim.release(p.node, false); forget(p.mark); refreshUi(); return choose(p.node); } // hardly moved: that was a press
    sim.release(p.node, true); buzz(it, 0.4, 20); S.size = Math.max(0.1, extent(S.pos)); if (p.node === S.selected) refreshUi(); select(p.node); // its Unpin button is now at hand
    if (!endPress.told) { endPress.told = true; toast('Pinned where you left it. Unpin lets it move again.', 3500); } return;
  }
  if (p.mode !== 'wait') return;
  if (p.panel) { // the button may have been laid out again since, so its action is read now
    const now = it.hover, b = p.button; if (!b || !(isHand(it) || (now?.panel === p.panel && now?.button?.id === b.id))) return;
    const act = p.panel.name === 'search' ? b.act : p.panel.buttons.find(x => x.id === b.id)?.act; if (act) { buzz(it, 0.5, 25); act(); } return;
  }
  if (search.open) return;
  if (p.node >= 0 && p.node < S.nodes.length) {
    buzz(it, 0.5, 25); const now = performance.now(), twice = lastClick.node === p.node && now - lastClick.t < 450; lastClick = { node: twice ? -1 : p.node, t: now, spot: p.spot };
    if (twice && hiddenCount(p.node) && !S.busy) expand(p.node); else choose(p.node);
  } else if (p.link >= 0 && p.link < S.links.length) { buzz(it, 0.4, 20); selectLink(p.link); } else deselect();
}

// ---------- gestures -----------------------------------------------------------------
const dead = v => Math.abs(v || 0) < 0.15 ? 0 : v;
const reach = it => rig.worldToLocal(tmp.b.copy(it.ray.origin).addScaledVector(it.ray.direction, 0.35)).clone(); // a point a little ahead of the hand, so both moving and turning the hand count
/** Something held at the end of the ray. Pushing the hand forward sends it further than the hand went. */
function carry(it, h, stick, dt) {
  const push = h.origin ? tmp.b.copy(it.ray.origin).sub(h.origin).dot(it.ray.direction) : 0; h.origin = (h.origin || new THREE.Vector3()).copy(it.ray.origin);
  h.depth = clamp(h.depth + push * 2.5, 0.25, 6) * Math.exp(-stick * dt * 1.3); return new THREE.Vector3().copy(it.ray.origin).addScaledVector(it.ray.direction, h.depth);
}
function begin(it) { // the press has turned into a movement
  const p = it.press; if (p.panel) { p.mode = p.panel.canScroll ? 'scroll' : p.button ? 'wait' : 'none'; p.y = null; return; }
  if (search.open) { p.mode = 'none'; return; }
  if (p.node >= 0 && p.node < S.nodes.length && !S.anim && !S.busy) {
    p.mark = pushUndo(`moving ${caption(S.nodes[p.node])}`); if (!sim.grab(p.node)) { forget(p.mark); p.mode = 'none'; return; }
    p.mode = 'drag'; p.start = worldOf(p.node); p.depth = p.start.distanceTo(it.ray.origin); const held = (o, d) => p.start.clone().sub(tmp.b.copy(o).addScaledVector(d, p.depth)); p.off = held(it.ray.origin, it.ray.direction); p.offTo = held(p.from, p.dir); // no jump at the start, then the node catches up with the ray
    p.travel = 0; pose.to = null; buzz(it, 0.3, 15); refreshUi(); return;
  }
  p.mode = p.node >= 0 ? 'none' : 'turn'; it.last = null;
}
function uvOn(it, panel) { caster.ray.copy(it.ray); const h = caster.intersectObject(panel.mesh, false)[0]; return h ? h.uv : null; }
const inverse = new THREE.Matrix4();
function handleGestures(now, dt) {
  const movers = [];
  for (const it of pointers) {
    if (!it.live) continue; const p = it.press, axes = it.source?.gamepad?.axes || [], x = dead(axes[2]), y = dead(axes[3]);
    if (p?.mode === 'wait') {
      const far = it.ray.origin.distanceTo(p.from), ang = it.ray.direction.angleTo(p.dir), h = isHand(it), node = p.node >= 0;
      if (it.flat ? ang > 0.5 * DEG : far > (h ? 0.03 : 0.02) || ang > (h ? node ? 4 : 6 : node ? 2 : p.panel ? 3 : 4) * DEG) begin(it);
    }
    if (p?.mode === 'drag') {
      const to = carry(it, p, y, dt).add(p.off.lerp(p.offTo, 1 - Math.exp(-dt * 14))); p.travel = Math.max(p.travel, to.distanceTo(p.start)); to.applyMatrix4(inverse.copy(graph.matrixWorld).invert()); const r = to.length(); if (r > 2.2) to.multiplyScalar(2.2 / r);
      sim.drag(p.node, to.x, to.y, to.z); it.last = null; continue;
    }
    if (p?.mode === 'scroll') { const uv = uvOn(it, p.panel); if (uv) { if (p.y !== null) p.panel.scroll((uv.y - p.y) * p.panel.h); p.y = uv.y; } continue; }
    if (!search.open && (it.squeeze || p?.mode === 'turn')) movers.push(it); else { it.last = null; it.grip = null; }
    if (it.hover?.panel?.canScroll) { if (y) it.hover.panel.scroll(y * dt * 0.55); } else if (!search.open && !it.squeeze) { if (x) turn(x * 72 * DEG * dt, 0); if (y) zoom(Math.exp(-y * dt * 1.1)); }
    const b = it.source?.gamepad?.buttons || []; [undo, back].forEach((fn, k) => { const on = !!b[5 - k]?.pressed; if (on && !it.held[k]) fn(); it.held[k] = on; }); // B or Y undoes, A or X goes back
  }
  if (movers.length === 2) {
    const [a, b] = movers.map(reach);
    if (pairLast) {
      const d0 = pairLast[0].distanceTo(pairLast[1]), d1 = a.distanceTo(b); if (d0 > 0.02 && d1 > 0.02) pose.scale *= clamp(d1 / d0, 0.8, 1.25); framed = false;
      const yaw = (p, q) => Math.atan2(q.x - p.x, q.z - p.z); pose.yaw += wrap(yaw(a, b) - yaw(...pairLast)); pose.to = null; pose.pos.add(tmp.a.addVectors(a, b).sub(pairLast[0]).sub(pairLast[1]).multiplyScalar(0.75)); clampPose();
    }
    pairLast = [a, b]; pose.spin = 0; movers.forEach(m => { m.last = null; m.grip = null; }); return;
  }
  pairLast = null; const it = movers[0]; if (!it) return;
  if (it.squeeze) { // carry the whole graph
    const g = it.grip || (it.grip = { depth: rig.localToWorld(tmp.a.copy(pose.pos)).distanceTo(it.ray.origin) }), at = rig.worldToLocal(carry(it, g, dead(it.source?.gamepad?.axes?.[3]), dt));
    if (g.last) { pose.pos.add(tmp.a.subVectors(at, g.last)); pose.to = null; framed = false; clampPose(); } g.last = at; return;
  }
  const at = it.flat ? new THREE.Vector3(it.px, -it.py, 0) : reach(it), k = it.flat ? 0.006 : Math.PI / 0.45;
  if (it.last) { const dx = (at.x - it.last.x) * k, dy = (at.y - it.last.y) * k; turn(dx, -dy); pose.spin = pose.spin * 0.7 + dx / Math.max(dt, 0.005) * 0.3; } it.last = at;
}
let pairLast = null;

function point(it, now) {
  if (it.flat) { it.live = allowed(it) && Math.abs(it.xy.x) <= 1; if (it.live) { caster.setFromCamera(it.xy, camera); it.ray.copy(caster.ray); } } else {
    it.live = allowed(it) && !!it.source && it.o.visible; if (it.live) { it.o.getWorldPosition(it.ray.origin); it.ray.direction.set(0, 0, -1).transformDirection(it.o.matrixWorld); }
  }
  if (!it.live) { if (it.press || it.squeeze) { if (!it.flat || !allowed(it)) cancel(it); } it.hover = null; it.hist = []; it.last = null; if (!it.flat) it.beam.visible = it.dot.visible = false; return; }
  const h = isHand(it), mode = it.press?.mode; let hover;
  if (mode === 'drag') hover = { panel: null, button: null, node: it.press.node, link: -1, far: worldOf(it.press.node, tmp.a).distanceTo(it.ray.origin) };
  else if (mode === 'turn' || mode === 'none' || it.squeeze) hover = { panel: null, button: null, node: -1, link: -1, far: 0 };
  else hover = aim(it.ray, { node: (h ? 2.5 : it.flat ? 0.6 : 1.5) * DEG, link: (h ? 1.5 : it.flat ? 0.45 : 0.9) * DEG, sticky: window.__emulate ? -1 : it.hover?.node ?? -1 }); // a mouse does not tremble
  if (mode === 'scroll') hover.button = null;
  if (!same(hover, it.hover)) it.tick = now; else if (it.tick && now - it.tick > 80) { if (hover.node >= 0 || hover.button) buzz(it, 0.15, 8); it.tick = 0; }
  it.hover = hover; it.hist.push({ t: now, hover }); while (it.hist.length > 30) it.hist.shift(); if (it.flat) return;
  const len = hover.far || 1.4; it.beam.visible = !(window.__emulate && it.ray.origin.distanceTo(head.pos) < 0.2); it.beam.scale.set(1, len, 1); it.dot.visible = hover.far > 0;
  if (it.dot.visible) { it.dot.position.copy(it.ray.origin).addScaledVector(it.ray.direction, len - 0.004); it.dot.scale.setScalar((it.press ? 0.0042 : 0.0058) * Math.max(0.4, it.dot.position.distanceTo(head.pos))); it.dot.lookAt(head.pos); it.dot.material.color.set(hover.button || hover.node >= 0 || hover.link >= 0 ? theme === 'dark' ? 0x2dd4bf : 0x148f8a : theme === 'dark' ? 0xffffff : 0x4a525b); }
}
function inTheWay(it) { // the emulated controller goes wherever its ray needs it, so it may not cover what is read
  const p = tmp.a.setFromMatrixPosition(it.body.matrixWorld), far = p.distanceTo(head.pos); if (far < 0.25) return true;
  caster.ray.origin.copy(head.pos); caster.ray.direction.copy(p).sub(head.pos).normalize(); return ui.panels.some(q => q.visible && q.mesh.visible && q !== ui.ring.panel && caster.intersectObject(q.mesh, false).length > 0);
}
function drawHands() {
  for (const it of xrPointers) {
    if (!isHand(it) || !it.hand.visible) { it.joints.count = it.bones.count = 0; continue; } let j = 0, b = 0, prev = null; const wrist = it.hand.joints?.wrist;
    for (const [name, joint] of Object.entries(it.hand.joints || {})) {
      if (!joint.visible || j >= BONES) { prev = null; continue; } const r = joint.jointRadius || 0.008, p = tmp.a.setFromMatrixPosition(joint.matrixWorld).clone(); it.joints.setMatrixAt(j++, tmp.m.makeScale(r, r, r).setPosition(p));
      const from = /metacarpal$/.test(name) ? wrist && tmp.b.setFromMatrixPosition(wrist.matrixWorld).clone() : prev;
      if (from && name !== 'wrist') { const d = tmp.c.subVectors(p, from), len = d.length() || 1e-4; tmp.q.setFromUnitVectors(tmp.up, d.divideScalar(len)); it.bones.setMatrixAt(b++, tmp.m.compose(from.add(p).multiplyScalar(0.5), tmp.q, tmp.s.set(r * 0.86, len, r * 0.86))); }
      prev = p;
    }
    it.joints.count = j; it.bones.count = b; it.joints.instanceMatrix.needsUpdate = it.bones.instanceMatrix.needsUpdate = true;
  }
}

// ---------- the flat screen: mouse, finger, keyboard ---------------------------------
const fingers = new Map(); let pinch = 0;
const track = e => { const r = canvas.getBoundingClientRect(); mouse.px = e.clientX; mouse.py = e.clientY; mouse.xy.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); };
canvas.addEventListener('pointerdown', e => {
  if (!flat()) return; if (!live()) { if (VR.ready && xrOk) enterVR(); return; } fingers.set(e.pointerId, [e.clientX, e.clientY]); try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
  if (fingers.size === 2) { cancel(mouse); mouse.press = { mode: 'none' }; pinch = 0; return; } if (fingers.size > 2) return;
  track(e); point(mouse, performance.now()); if (e.button === 2 || e.shiftKey) { mouse.squeeze = true; mouse.grip = null; } else if (e.button === 0) startPress(mouse);
});
canvas.addEventListener('pointermove', e => {
  if (!flat()) return; if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch); pinch = d; return; } track(e);
});
canvas.addEventListener('pointerup', e => { const last = fingers.size === 1; fingers.delete(e.pointerId); if (!flat() || !last) return; track(e); mouse.squeeze = false; mouse.grip = null; endPress(mouse); if (e.pointerType === 'touch') mouse.xy.set(9, 9); });
canvas.addEventListener('pointercancel', e => { fingers.delete(e.pointerId); cancel(mouse); });
canvas.addEventListener('pointerleave', () => { if (!mouse.press) mouse.xy.set(9, 9); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  if (!flat()) return; e.preventDefault(); const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1), p = mouse.hover?.panel;
  if (mouse.press?.mode === 'drag') mouse.press.depth = clamp(mouse.press.depth * Math.exp(-dy * 0.001), 0.25, 6); else if (p) { if (p.canScroll) p.scroll(dy * 0.0008); } else if (!search.open) zoom(Math.exp(-dy * 0.0012));
}, { passive: false });
addEventListener('keydown', e => {
  if (!flat() || !live() || !VR.ready) return; const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') undo(); else if (mod || e.altKey) return; else if (typeKey(e.key)) { /* the search took it */ } else if (e.key === '/') openSearch(true); else if (e.key === 'Escape') { if (chosen().length || S.popover) deselect(); else endPath(); } else if (e.key === 'f') focus(); else if (e.key === 'Backspace') back(); else return;
  e.preventDefault();
});
$('#enter').onclick = () => enterVR(); $('#explore').onclick = () => { exploring = true; resize(); refreshUi(); };

// ---------- session ------------------------------------------------------------------
const emulatedScreen = () => !!window.__emulate && !window.__emulate.state.stereo; // the emulated headset with one picture for both eyes
let starting = false, greeted = false;
async function enterVR() {
  if (starting || !flat() || !navigator.xr) return false; starting = true; let session = null;
  try { // requestSession comes before any other await: the press that allows it expires
    session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    session.addEventListener('end', onEnd); session.addEventListener('visibilitychange', () => { xrPointers.forEach(cancel); pairLast = null; quality.skip = 60; });
    cancel(mouse); mouse.hover = null; needPlace = true; screen = emulatedScreen(); resetPose(false); await renderer.xr.setSession(session);
    renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => { needPlace = true; });
    const rates = session.supportedFrameRates; if (rates && [...rates].includes(72)) session.updateTargetFrameRate(72).catch(() => {});
    VR.presenting = true; VR.error = null; quality.skip = 144; if (S.nodes.length) { glide(rest(), 1200, new Float32Array(S.pos.length)); S.anim.t0 += 250; }
    if (!greeted) { greeted = true; toast('Press a node to select it. Hold a node to move it, or empty space to turn the graph.', 7000); } refreshUi(); return true;
  } catch (e) { session?.end().catch(() => {}); VR.error = e.message; // or the headset would refuse the next try
    toast(`VR did not start: ${e.message}`); return false; } finally { starting = false; }
}
function onEnd() {
  VR.presenting = false; xrPointers.forEach(it => { cancel(it); it.hover = null; it.beam.visible = it.dot.visible = false; it.joints.count = it.bones.count = 0; }); search.open = false; graph.visible = true;
  rig.position.set(0, EYE, 0); rig.rotation.y = 0; setTimeout(() => { resize(); refreshUi(); }, 0);
}
const quality = { n: 0, miss: 0, skip: 120 };
function watchFrames(dt) { // missed frames, not the median: a frame time only ever lands on a multiple of the interval
  const session = renderer.xr.getSession(), rate = session?.frameRate || 72; stats.rate = session?.frameRate || null; stats.interval = 1000 / rate;
  if (quality.skip > 0 || S.busy || session?.visibilityState !== 'visible') { quality.skip--; quality.n = quality.miss = 0; return; }
  const late = dt * 1000 > stats.interval * 1.5; stats.frames++; quality.n++; if (late) { stats.missed++; quality.miss++; }
  if (quality.n >= rate * 3) { if (quality.miss / quality.n > 0.05 && stats.step < 3) { stats.step++; if (stats.step < 3) renderer.xr.setFoveation(stats.step / 2); else view.labelBudget(12); } quality.n = quality.miss = 0; }
}
function resize() { // the panels reach 47 degrees to each side, so a window that is not too narrow shows them all
  if (!flat()) return; const aspect = innerWidth / innerHeight, open = live(); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = aspect;
  camera.fov = open ? clamp(2 * Math.atan(Math.max(Math.tan(29.5 * DEG), 1.09 / aspect)) / DEG, 40, 100) : 50; camera.position.set(0, EYE, 0); camera.rotation.set((open ? -5 : -4) * DEG, 0, 0); camera.scale.set(1, 1, 1); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
}
addEventListener('resize', resize);
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => { if (renderer.getContext().isContextLost()) location.reload(); }, 3000); });

let lastT = 0;
renderer.setAnimationLoop((t, frame) => {
  const now = performance.now(), dt = clamp((t - lastT) / 1000 || 0.014, 0.001, 0.1), vr = !flat(); if (vr) watchFrames((t - lastT) / 1000); lastT = t; renderer.info.reset(); readHead(frame);
  let moving = !!S.anim;
  if (S.anim) { const { from, to, t0, ms } = S.anim, k = clamp((now - t0) / ms, 0, 1), e = 1 - (1 - k) ** 3; for (let i = 0; i < to.length; i++) S.pos[i] = from[i] + (to[i] - from[i]) * e; view.setPositions(S.pos); if (k >= 1) { S.pos.set(to); S.anim = null; } }
  for (const it of pointers) point(it, now); handleGestures(now, dt);
  if (!S.anim && sim.active) { if (sim.step(dt, S.pos)) { view.setPositions(S.pos); moving = true; } }
  if (pose.to) { // ease toward where a button or a walk sends the graph
    const k = 1 - Math.exp(-dt * 7), g = pose.to; let left = 0; for (const key of ['yaw', 'pitch', 'scale']) if (g[key] !== undefined) { const d = g[key] - pose[key]; pose[key] += d * k; left = Math.max(left, Math.abs(d)); }
    if (g.pos) { left = Math.max(left, g.pos.distanceTo(pose.pos)); pose.pos.lerp(g.pos, k); } moving = true; if (left < 0.002) { for (const key of ['yaw', 'pitch', 'scale']) if (g[key] !== undefined) pose[key] = g[key]; if (g.pos) pose.pos.copy(g.pos); pose.to = null; }
  } else if (Math.abs(pose.spin) > 0.02 && !pointers.some(it => it.press || it.squeeze)) { pose.spin = clamp(pose.spin, -1.5, 1.5); pose.yaw += pose.spin * dt; pose.spin *= Math.exp(-2.5 * dt); moving = true; }
  screen = !vr || emulatedScreen(); stage = screen ? 'screen' : twoEyes() ? 'eyes' : 'head'; ui.arrange(stage); watchRoom();
  xrPointers.forEach(it => { it.body.scale.setScalar(screen ? 0.6 : 1); if (window.__emulate && it.source && !isHand(it)) it.body.visible = !inTheWay(it); });
  graph.position.copy(pose.pos); graph.scale.setScalar(pose.scale); graph.rotation.set(pose.pitch, pose.yaw, 0, 'XYZ'); graph.updateWorldMatrix(true, true);
  const hot = pointers.filter(it => it.live && it.hover).sort((a, b) => (b.press ? 1 : 0) - (a.press ? 1 : 0)), hoverNode = hot.find(it => it.hover.node >= 0)?.hover.node ?? -1, dragging = pointers.some(it => it.press?.mode === 'drag');
  view.setState({ selectedNode: S.selected, selectedLink: S.link, hoverNode, hoverLink: hoverNode >= 0 ? -1 : hot.find(it => it.hover.link >= 0)?.hover.link ?? -1, focus: S.focus, hidden: S.hidden, pinned: sim.pinned, path: S.path });
  view.update(dt, { headPos: head.pos, headQuat: head.q, graphMoving: moving || pointers.some(it => it.press?.mode === 'turn' || it.squeeze) });
  if (S.selected >= 0 && !dragging && !S.anim && live()) ui.ring.place(worldOf(S.selected, tmp.a), head.pos, view.radius(S.selected) * pose.scale); else if (ui.ring.visible) ui.ring.hide();
  for (const p of ui.panels) if (p.visible) { const it = hot.find(q => q.hover.panel === p && q.hover.button); p.highlight(it?.hover.button || null, !!it?.press); }
  ui.update(dt, { headPos: head.pos }); if (vr) drawHands(); else canvas.style.cursor = !live() ? 'pointer' : dragging || mouse.press?.mode === 'turn' ? 'grabbing' : mouse.hover?.button || mouse.hover?.node >= 0 || mouse.hover?.link >= 0 ? 'pointer' : mouse.hover?.panel ? 'default' : 'grab';
  renderer.render(scene, camera); stats.jsMs = stats.jsMs * 0.95 + (performance.now() - now) * 0.05; stats.draws = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
});

// ---------- start --------------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function boot() {
  const font = Promise.all([400, 500, 600].map(w => document.fonts.load(`${w} 20px GXRoboto`))).catch(() => {});
  const check = async () => { try { xrOk = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { xrOk = false; } resize(); };
  await check(); navigator.xr?.addEventListener?.('devicechange', async () => { await check(); refreshUi(); });
  for (;;) {
    try {
      S.cfg = S.cfg || await api('/api/styles');
      // Exact 2D colors need the schema. A slow first build must not hold up the graph.
      S.schema = S.schema || await Promise.race([api('/api/schema').catch(() => null), sleep(2500).then(() => null)]); initStyles(); await Promise.race([font, sleep(4000)]);
      if (VR.themed === undefined) { VR.themed = true; setTheme(theme); }
      const wanted = params.get('scene'); if (LAYOUTS.includes(params.get('layout'))) S.layout = params.get('layout');
      if (await openScene(SCENES.some(s => s.id === wanted) ? wanted : 'aws')) break; throw new Error('no scene');
    } catch { setOnline(false, await whyDown()); await sleep(3000); }
  }
  setOnline(true); S.undo = []; VR.ready = true; refreshUi(); if (live()) toast('Click a node to select it. Drag a node to move it, or empty space to turn the graph.', 7000);
}
// tools/quest.py opens the page with ?quest=1 and learns from these pings that it is on screen.
if (params.has('quest')) {
  const ping = () => fetch('/quest/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visible: document.visibilityState === 'visible', ready: VR.ready, presenting: VR.presenting, error: VR.error, xr: xrOk, nodes: S.nodes.length, stats }), signal: AbortSignal.timeout(2500) })
    .then(r => { if (!S.online && r.ok && VR.ready) setOnline(true); }, () => { if (VR.ready) setOnline(false, 'Reconnecting to your Mac. The graph still works; expand and search need the cable.'); });
  setInterval(ping, 3000); ping(); document.addEventListener('visibilitychange', ping);
}

// ---------- probes for tests/run_vr2_tests.py and static/vr/emulate.js -----------------
window.enterVR = enterVR;
Object.assign(VR, {
  enterVR, select, selectLink, hidden: hiddenCount, typeKey, finderOpen: () => search.open, panels: ui.panels, ui, sim, camera, graphView: view,
  world: i => worldOf(i), radius: i => view.radius(i) * pose.scale, style: n => ({ color: catStyle(n.category).color, caption: caption(n) }), theme: () => theme,
  buttonAt: (name, id) => ui.buttonWorld(name, id), reveal: (name, id) => ui.reveal(name, id), pointers: () => pointers.map(p => ({ live: p.live, mode: p.press?.mode || null, panel: p.hover?.panel?.name || null, button: p.hover?.button?.id || null, node: p.hover?.node ?? -1, link: p.hover?.link ?? -1 })),
  aimDepth: ray => { const h = aim(ray, { node: 1 * DEG, link: 0.7 * DEG }); return h.far > 0 ? h.far : null; },
  /** What a press along this ray would hit, as a key that two rays can be compared by. */
  target: ray => { const hand = xrPointers.some(isHand), h = aim(ray, { node: (hand ? 2.5 : 1.5) * DEG, link: (hand ? 1.5 : 0.9) * DEG }); return { key: h.panel ? `${h.panel.name}/${h.button?.id || ''}` : h.node >= 0 ? `node ${h.node}` : h.link >= 0 ? `link ${h.link}` : '', node: h.node, far: h.far }; },
  room, goal, back, deselect, framed: () => framed,
  /** The world point of a link that a ray from the eye, or from a given place, reaches first, or null. */
  linkAt: (k, from) => { const o = from ? new THREE.Vector3(...from) : head.pos, l = S.links[k], a = worldOf(l.a), b = worldOf(l.b); for (const u of [0.5, 0.42, 0.58, 0.35, 0.65, 0.28, 0.72]) { const p = a.clone().lerp(b, u), h = aim(new THREE.Ray(o.clone(), p.clone().sub(o).normalize()), { node: 1.5 * DEG, link: 0.9 * DEG }); if (h.link === k) return p; } return null; },
  /** Nodes a ray from the eye reaches, nearest the middle first. */
  pickable: from => { const o = from ? new THREE.Vector3(...from) : head.pos, out = []; S.nodes.forEach((_, i) => { if (S.hidden[i] || i === S.selected) return; const p = worldOf(i), d = p.clone().sub(o).normalize(), h = aim(new THREE.Ray(o.clone(), d), { node: 1.5 * DEG, link: 0 }); if (h.node === i) out.push([Math.hypot(d.x, d.y + 0.05), i]); }); return out.sort((a, b) => a[0] - b[0]).map(x => x[1]); },
});
resize(); boot();
