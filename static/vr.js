// The graph explorer in a headset (WebXR), with a flat fallback on the same page.
// Read-only. It uses the same JSON API as the 2D page. The graph moves; the wearer never does.
import * as THREE from 'three';
import { layout } from './vr-layout.js';
import { Panel, FONT, canvasTexture, roundRect, fitText, clip } from './vr-panel.js';

const $ = s => document.querySelector(s);
const MAX_NODES = 600, MAX_EDGES = 1500;
const GRAPH_DIST = 1.5, GRAPH_RADIUS = 0.5, NODE_R = 0.013;
const DEG = Math.PI / 180;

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
  cfg: null, schema: null, cat: {}, scene: null, nodes: [], index: new Map(), raw: [], links: [], adj: [],
  pos: new Float32Array(0), shown: new Float32Array(0), radius: new Float32Array(0), unit: 1, anim: null,
  selected: -1, undo: [], busy: false, online: true, page: 0,
};
const view = { yaw: 0, pitch: 0, scale: 1, spin: 0, pos: new THREE.Vector3(0, -0.05, -GRAPH_DIST), yawTo: null };
const stats = { frames: 0, missed: 0, interval: 0, rate: null, jsMs: 0, draws: 0, tris: 0, step: 0 };
window.__vr = { ready: false, presenting: false, error: null, stats, S, view };

// ---------- API ----------------------------------------------------------------------
async function api(path, body, ms = 15000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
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
const CORAL = '#e07a5f';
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
function caption(n) {
  const st = catStyle(n.category), p = n.props || {}, own = st.caption && st.caption.length;
  let parts = (own ? st.caption : S.cfg.fallback_caption).map(k => fmt(p[k])).filter(Boolean);
  if (!own) parts = parts.slice(0, 1);
  // Some sample users have no name. The 2D page shows their category; here their email or id tells them apart.
  return parts.join(' - ') || fmt(p.email) || fmt(p.id) || n.category;
}
// Navy categories vanish on black, so dark colors are lifted toward white.
const tint = new THREE.Color(), WHITE = new THREE.Color(0xffffff);
function nodeColor(n) {
  tint.set(catStyle(n.category).color);
  const lum = 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b;
  if (lum < 0.12) tint.lerp(WHITE, 0.3);
  return tint.clone();
}

// ---------- three --------------------------------------------------------------------
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 1);
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(0);
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 60); camera.position.set(0, 1.5, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8090a8, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 3, 2); scene.add(sun);
// rig sits at the head, turned the way the wearer faced. Everything hangs from it.
const rig = new THREE.Group(); rig.position.set(0, 1.5, 0); scene.add(rig);
const graph = new THREE.Group(); rig.add(graph);
{ // a still floor ring and stars: a horizon that never moves with the graph
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.2, 64), new THREE.MeshBasicMaterial({ color: 0x33455c, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; scene.add(ring);
  const pts = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) { const y = 1 - (2 * (i + 0.5)) / 360, r = Math.sqrt(1 - y * y), a = i * 2.399963 + Math.sin(i * 7.3); pts.set([18 * r * Math.cos(a), 18 * y, 18 * r * Math.sin(a)], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5b6f8a, size: 2, sizeAttenuation: false })));
}
const instanced = (geo, mat, max) => { const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, WHITE); return m; };
const nodeMesh = instanced(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial(), MAX_NODES);
const edgeMesh = instanced(new THREE.CylinderGeometry(1, 1, 1, 3, 1, true), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX_EDGES);
graph.add(nodeMesh, edgeMesh);
const outline = color => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false })); m.visible = false; graph.add(m); return m; };
const selHalo = outline(0xffffff), hoverHalo = [outline(CORAL), outline(CORAL)];

const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), ray: new THREE.Raycaster() };

function paintColors() {
  const sel = S.selected, near = sel >= 0 ? new Set([sel, ...S.adj[sel].keys()]) : null;
  S.nodes.forEach((n, i) => { const c = n._color || (n._color = nodeColor(n)); nodeMesh.setColorAt(i, near && !near.has(i) ? tint.copy(c).multiplyScalar(0.22) : c); });
  S.links.forEach((l, i) => {
    tint.set(l.color);
    if (!near) tint.multiplyScalar(0.72);
    else if (l.a === sel || l.b === sel) { if (l.color !== CORAL) tint.lerp(WHITE, 0.2); } else tint.multiplyScalar(0.16);
    edgeMesh.setColorAt(i, tint);
  });
  nodeMesh.instanceColor.needsUpdate = true; edgeMesh.instanceColor.needsUpdate = true;
}
function placeInstances() {
  const p = S.shown, sel = S.selected;
  for (let i = 0; i < S.nodes.length; i++) {
    tmp.m.makeScale(S.radius[i], S.radius[i], S.radius[i]).setPosition(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nodeMesh.setMatrixAt(i, tmp.m);
  }
  S.links.forEach((l, i) => {
    tmp.a.fromArray(p, l.a * 3); tmp.b.fromArray(p, l.b * 3); tmp.c.subVectors(tmp.b, tmp.a);
    const len = tmp.c.length() || 1e-5, w = l.a === sel || l.b === sel ? 0.0019 : 0.0012;
    tmp.q.setFromUnitVectors(tmp.up, tmp.c.divideScalar(len)); tmp.a.add(tmp.b).multiplyScalar(0.5);
    edgeMesh.setMatrixAt(i, tmp.m.compose(tmp.a, tmp.q, tmp.s.set(w, len, w)));
  });
  nodeMesh.count = S.nodes.length; edgeMesh.count = S.links.length;
  nodeMesh.instanceMatrix.needsUpdate = true; edgeMesh.instanceMatrix.needsUpdate = true;
}

// ---------- graph data ---------------------------------------------------------------
let worker = null, jobs = new Map(), jobId = 0;
try {
  worker = new Worker('/vr-layout.js', { type: 'module' });
  worker.onmessage = e => { jobs.get(e.data.id)?.(e.data.pos); jobs.delete(e.data.id); };
  worker.onerror = () => { worker = null; for (const f of jobs.values()) f(null); jobs.clear(); };
} catch { worker = null; }
async function runLayout(job) {
  if (worker) { const out = await new Promise(res => { const id = ++jobId; jobs.set(id, res); worker.postMessage({ ...job, id }); }); if (out) return out; }
  return layout(job);
}
function buildLinks(nodes, raw) {
  const index = new Map(nodes.map((n, i) => [n.id, i])), byPair = new Map(), adj = nodes.map(() => new Map());
  for (const e of raw) {
    const a = index.get(e.source), b = index.get(e.target); if (a === undefined || b === undefined) continue;
    if (a === b) continue;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`; let l = byPair.get(k);
    if (!l) { l = { a, b, color: edgeColor(e.type) }; byPair.set(k, l); adj[a].set(b, l); adj[b].set(a, l); }
    else if (edgeColor(e.type) === CORAL) l.color = CORAL;
  }
  return { index, adj, links: [...byPair.values()] };
}
function measure(pos, n) { // centre, and the radius that holds 95% of the nodes
  const c = [0, 0, 0]; for (let i = 0; i < n * 3; i++) c[i % 3] += pos[i] / n;
  const d = []; for (let i = 0; i < n; i++) d.push(Math.hypot(pos[i * 3] - c[0], pos[i * 3 + 1] - c[1], pos[i * 3 + 2] - c[2]));
  d.sort((x, y) => x - y); return { c, r: Math.max(d[Math.floor((n - 1) * 0.95)] || 0, 2) };
}
function nodeRadii(pos, nodes) {
  return Float32Array.from(nodes, (n, i) => {
    let gap = Infinity;
    for (let j = 0; j < nodes.length; j++) if (j !== i) gap = Math.min(gap, Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]));
    return Math.max(0.005, Math.min(NODE_R * Math.min(1.8, 1 + 0.25 * Math.log10(1 + (n.degree || 0))), gap * 0.45));
  });
}
function applyGraph(g, { from = null, ms = 1200 } = {}) {
  Object.assign(S, g, buildLinks(g.nodes, g.raw));
  S.radius = nodeRadii(S.pos, S.nodes);
  const start = from || new Float32Array(S.pos.length);
  S.shown = Float32Array.from(start); S.anim = { from: start, t0: performance.now(), ms };
  S.selected = Math.min(g.selected ?? -1, S.nodes.length - 1); S.page = 0;
  paintColors(); placeInstances(); refreshUi();
}
const snapshot = () => ({ scene: S.scene, nodes: S.nodes, raw: S.raw, pos: S.pos, unit: S.unit, selected: S.selected });
function pushUndo() { if (S.nodes.length) { S.undo.push(snapshot()); if (S.undo.length > 10) S.undo.shift(); } }
function undo() {
  // An answer still on its way belongs to the graph on screen now.
  if (S.busy) return toast('Still loading. Try again in a moment.');
  if (search.open) openSearch(false);
  const last = S.undo.pop(); if (!last) return toast('Nothing to undo');
  const from = Float32Array.from(last.pos); last.nodes.forEach((n, i) => { const j = S.index.get(n.id); if (j !== undefined) from.set(S.shown.subarray(j * 3, j * 3 + 3), i * 3); });
  applyGraph(last, { from, ms: 500 });
}
async function busy(label, fn) {
  if (S.busy) { toast('Still loading. Try again in a moment.'); return false; }
  S.busy = true; setStatus(label); refreshUi();
  try { await fn(); S.online = true; return true; }
  catch (e) { console.warn('vr:', e.message); toast(e.message); return false; }
  finally { S.busy = false; setStatus(); refreshUi(); }
}
async function showNodes(nodes, raw, sceneId, rootId) {
  nodes = nodes.slice(0, MAX_NODES); raw = raw.slice(0, MAX_EDGES * 2);
  const { links } = buildLinks(nodes, raw);
  const pos = await runLayout({ n: nodes.length, edges: links.map(l => [l.a, l.b]) });
  const { c, r } = measure(pos, nodes.length), unit = GRAPH_RADIUS / r, far = GRAPH_RADIUS * 1.15;
  for (let i = 0; i < nodes.length; i++) {
    const p = [0, 1, 2].map(k => (pos[i * 3 + k] - c[k]) * unit), d = Math.hypot(...p), f = d > far ? far / d : 1;
    pos.set(p.map(x => x * f), i * 3);
  }
  let selected = rootId ? nodes.findIndex(n => n.props?.id === rootId || n.id === rootId) : -1;
  if (selected < 0) selected = nodes.reduce((best, n, i) => (n.degree || 0) > (nodes[best]?.degree || 0) ? i : best, 0);
  resetView(false); applyGraph({ scene: sceneId, nodes, raw, pos, unit, selected });
}
const openScene = id => busy('Loading…', async () => {
  const sc = SCENES.find(s => s.id === id);
  const r = await api('/api/cypher', { query: sc.cypher, limit: 1000 }, 70000);
  if (!r.nodes.length) throw new Error(`This database has no data for "${sc.label}".`);
  pushUndo(); await showNodes(r.nodes, r.edges, id, sc.root);
  if (r.truncated) toast('Showing part of this scene');
});
const caps = () => ({ on_screen: { nodes: S.nodes.length, edges: S.raw.length }, budget: { nodes: MAX_NODES, edges: MAX_EDGES * 2 } });
const shownDegree = i => S.raw.reduce((k, e) => k + (e.source === S.nodes[i].id || e.target === S.nodes[i].id), 0);
const hiddenCount = i => Math.max(0, (S.nodes[i].degree || 0) - shownDegree(i));
const expand = i => busy('Expanding…', async () => {
  const node = S.nodes[i]; if (!node) return;
  if (S.nodes.length >= MAX_NODES) throw new Error('The scene is full. Undo, or open another scene.');
  const r = await api('/api/expand', { ids: [node.id], visible: S.nodes.map(n => n.id), limit: 40, offset: 0, ...caps() });
  await merge(r, i);
});
async function merge(r, parent) {
  const old = S.nodes.length, fresh = r.nodes.filter(n => !S.index.has(n.id)).slice(0, MAX_NODES - old);
  const have = new Set(S.raw.map(e => e.id)), raw = S.raw.concat(r.edges.filter(e => !have.has(e.id)));
  if (!fresh.length && raw.length === S.raw.length) return toast('Nothing more to add');
  const nodes = S.nodes.concat(fresh), seed = new Float32Array(nodes.length * 3), k = 1 / S.unit;
  for (let q = 0; q < old * 3; q++) seed[q] = S.pos[q] * k;
  // New nodes start on the outer side of their parent, where there is room.
  const px = S.pos.subarray(parent * 3, parent * 3 + 3), out = new THREE.Vector3(...px).normalize();
  if (!out.lengthSq()) out.set(0, 1, 0);
  fresh.forEach((_, i) => { const y = 1 - (2 * (i + 0.5)) / fresh.length, q = Math.sqrt(1 - y * y), a = i * 2.399963; [q * Math.cos(a) + out.x, y + out.y, q * Math.sin(a) + out.z].forEach((d, c) => { seed[(old + i) * 3 + c] = px[c] * k + d * 5; }); });
  const { links } = buildLinks(nodes, raw), mobility = new Float32Array(nodes.length).fill(1).fill(0.12, 0, old);
  const pos = await runLayout({ n: nodes.length, edges: links.map(l => [l.a, l.b]), pos: seed, mobility, iters: 120 });
  for (let q = 0; q < pos.length; q++) pos[q] *= S.unit;
  const from = Float32Array.from(pos); from.set(S.shown.subarray(0, old * 3)); fresh.forEach((_, i) => from.set(px, (old + i) * 3));
  pushUndo(); applyGraph({ scene: S.scene, nodes, raw, pos, unit: S.unit, selected: parent }, { from, ms: 600 });
  toast(`Added ${fresh.length} node${fresh.length === 1 ? '' : 's'}`);
}
function select(i) {
  S.selected = i === S.selected ? -1 : i; S.page = 0; paintColors(); placeInstances(); refreshUi();
}
function faceNode(i) { const p = S.pos; view.yawTo = view.yaw + wrap(-Math.atan2(p[i * 3], p[i * 3 + 2]) - view.yaw); view.spin = 0; }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- search -------------------------------------------------------------------
const search = { open: false, text: '', rows: [], seq: 0, timer: 0, note: 'Type at least 2 characters' };
function setSearch(text) {
  search.text = text.slice(0, 40); clearTimeout(search.timer); const seq = ++search.seq;
  if (search.text.trim().length < 2) { search.rows = []; search.note = 'Type at least 2 characters'; return refreshUi(); }
  search.note = 'Searching…'; refreshUi();
  search.timer = setTimeout(async () => {
    try {
      const r = await api('/api/search?limit=5&q=' + encodeURIComponent(search.text.trim()));
      if (seq !== search.seq) return; search.rows = r.nodes; search.note = r.nodes.length ? '' : 'No match';
    } catch (e) { if (seq !== search.seq) return; search.rows = []; search.note = e.message; }
    refreshUi();
  }, 300);
}
async function pickResult(n) {
  const i = S.index.get(n.id); if (i === undefined && S.busy) return toast('Still loading. Try again in a moment.');
  openSearch(false);
  if (i !== undefined) { S.selected = -1; select(i); faceNode(i); return; }
  await busy('Opening…', async () => {
    const r = await api('/api/expand', { ids: [n.id], visible: [n.id], limit: 40, offset: 0, on_screen: { nodes: 1, edges: 0 }, budget: { nodes: MAX_NODES, edges: MAX_EDGES } });
    pushUndo(); await showNodes([n, ...r.nodes.filter(x => x.id !== n.id)], r.edges, null, n.id);
  });
}
function openSearch(on) { search.open = on; graph.visible = !on; refreshUi(); }

// ---------- in-world panels ----------------------------------------------------------
function details(i) {
  const n = S.nodes[i], first = [...(catStyle(n.category).caption || []), 'name', 'id', 'arn', 'email'];
  const keys = Object.keys(n.props || {}).filter(k => !k.startsWith('_') && !['lastupdated', 'firstseen'].includes(k) && fmt(n.props[k]) !== '');
  keys.sort((a, b) => ((first.indexOf(a) + 99) % 99 - (first.indexOf(b) + 99) % 99) || a.localeCompare(b));
  const types = {}; S.raw.forEach(e => { if (e.source === n.id || e.target === n.id) types[e.type] = (types[e.type] || 0) + 1; });
  return { n, keys, types: Object.entries(types).sort((a, b) => b[1] - a[1]), hidden: hiddenCount(i) };
}
function drawIcon(g, n, x, y, size) {
  const st = catStyle(n.category), color = '#' + nodeColor(n).getHexString();
  g.fillStyle = color; g.beginPath(); g.arc(x + size / 2, y + size / 2, size / 2, 0, 7); g.fill();
  const light = new THREE.Color(color).convertLinearToSRGB(); g.fillStyle = light.r * 0.299 + light.g * 0.587 + light.b * 0.114 > 0.67 ? '#303030' : '#fff';
  const path = st.icon && window.ICONS?.[st.icon];
  if (path) { g.save(); g.translate(x + size * 0.2, y + size * 0.2); g.scale(size * 0.025, size * 0.025); g.fill(new Path2D(path)); g.restore(); }
  else { g.font = `600 ${size * 0.55}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((n.category || '?')[0], x + size / 2, y + size / 2 + 2); }
}
const dock = new Panel({ name: 'dock', w: 0.84, h: 0.27, px: 1600, draw(g, p) {
  const w = 206, gap = 14;
  SCENES.forEach((s, i) => p.button(s.label, 22 + i * (w + 11), 26, w, 170, () => { if (search.open) openSearch(false); openScene(s.id); }, { on: S.scene === s.id, off: S.busy, size: 28, id: s.id }));
  const row = [['Search', () => openSearch(!search.open), { on: search.open }], ['Undo', undo, { off: S.busy || !S.undo.length }], ['Reset view', () => resetView(true)], ['Exit VR', () => renderer.xr.getSession()?.end()]];
  row.forEach(([label, act, o], i) => p.button(label, 22 + i * (315 + gap), 222, 315, 180, act, { size: 38, ...o }));
} });
dock.mesh.position.set(0, -0.585, -0.749); dock.mesh.rotation.x = -38 * DEG;
const info = new Panel({ name: 'info', w: 0.52, h: 0.66, px: 1500, draw(g, p) {
  if (S.selected < 0) return; const d = details(S.selected), per = 6, pages = Math.max(1, Math.ceil(d.keys.length / per)); S.page %= pages;
  drawIcon(g, d.n, 32, 32, 96);
  p.text(caption(d.n), 148, 74, 40, '#fff', p.pw - 180, 600); p.text(d.n.category, 148, 118, 30, '#9fb0c5');
  let y = 182;
  for (const k of d.keys.slice(S.page * per, S.page * per + per)) { p.text(k, 32, y, 25, '#8fa0b5'); p.text(fmt(d.n.props[k]), 32, y + 35, 31); y += 78; }
  y = 672; d.types.slice(0, 3).forEach(([t, c], i) => p.text(`${c} × ${t}`, 32, y + i * 38, 27, edgeColor(t) === CORAL ? '#f0957d' : '#b9c6d6'));
  if (d.types.length > 3) p.text(`and ${d.types.length - 3} more types`, 32, y + 114, 24, '#8fa0b5');
  p.button(d.hidden ? `Expand (${d.hidden} hidden)` : 'All links shown', 24, 822, 470, 140, () => expand(S.selected), { off: !d.hidden || S.busy, id: 'expand' });
  p.button(`More ${S.page + 1}/${pages}`, 512, 822, 244, 140, () => { S.page++; info.redraw(); }, { off: pages < 2, id: 'more' });
} });
info.mesh.position.set(Math.sin(42 * DEG) * 1.1, -0.02, -Math.cos(42 * DEG) * 1.1); info.mesh.rotation.y = -42 * DEG;
const KEYS = ['1234567890', 'qwertyuiop', 'asdfghjkl-', 'zxcvbnm._@'];
const finder = new Panel({ name: 'finder', w: 0.96, h: 0.8, px: 1200, draw(g, p) {
  g.fillStyle = '#05080d'; roundRect(g, 28, 26, 852, 84, 14); g.fill(); p.text(search.text ? search.text + '|' : 'Search for a node', 50, 82, 40, search.text ? '#fff' : '#66717f', 800);
  p.button('Close', 900, 26, 224, 84, () => openSearch(false));
  if (!search.rows.length) p.text(search.note, 40, 176, 32, '#9fb0c5');
  search.rows.slice(0, 5).forEach((n, i) => p.button(`${clip(caption(n), 38)}   (${n.category})`, 28, 122 + i * 68, 1096, 60, () => pickResult(n), { size: 30, id: 'r' + i }));
  KEYS.forEach((row, r) => [...row].forEach((ch, c) => p.button(ch, 28 + c * 110, 474 + r * 94, 100, 84, () => setSearch(search.text + ch), { size: 40, id: 'k' + ch })));
  p.button('Space', 28, 850, 540, 88, () => setSearch(search.text + ' ')); p.button('Delete', 584, 850, 262, 88, () => setSearch(search.text.slice(0, -1))); p.button('Clear', 862, 850, 262, 88, () => setSearch(''));
} });
finder.mesh.position.set(0, -0.02, -1.05);
const note = new Panel({ name: 'note', w: 0.9, h: 0.1, px: 1300, draw(g, p) { g.font = `500 42px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(fitText(g, note.msg || '', p.pw - 60), p.pw / 2, p.ph / 2 + 2); } });
note.mesh.position.set(0, 0.5, -1.25);
const panels = [finder, dock, info]; panels.concat(note).forEach(p => { p.visible = false; rig.add(p.mesh); });
const HINT = 'Trigger or pinch to select. Hold and move to turn.';
let toastT = 0, statusText = '', hint = true;
function toast(msg) { statusText = msg; clearTimeout(toastT); toastT = setTimeout(() => { statusText = ''; paintNote(); }, 4000); paintNote(); }
function setStatus(msg) { if (msg) { clearTimeout(toastT); statusText = msg; } else if (/…$/.test(statusText)) statusText = ''; paintNote(); }
function paintNote() {
  const live = !S.online && window.__vr.down; const msg = live || statusText || (renderer.xr.isPresenting && hint ? HINT : '');
  $('#status').textContent = msg || (S.nodes.length ? `${S.nodes.length} nodes, ${S.raw.length} relationships` : ''); $('#status').classList.toggle('bad', !!live);
  if (note.msg !== msg) { note.msg = msg; note.redraw(); } note.visible = renderer.xr.isPresenting && !!msg;
}

// ---------- flat controls ------------------------------------------------------------
let xrOk = false, exploring = false;
function button(label, act, on = false) { const b = document.createElement('button'); b.textContent = label; b.className = on ? 'on' : ''; b.disabled = S.busy; b.onclick = act; return b; }
function refreshUi() {
  const vr = renderer.xr.isPresenting;
  dock.visible = vr; info.visible = vr && S.selected >= 0 && !search.open; finder.visible = vr && search.open;
  if (vr) { dock.redraw(); if (info.visible) info.redraw(); if (finder.visible) finder.redraw(); }
  labelsDirty = true; paintNote(); if (vr) return;
  const bar = $('#bar'); bar.replaceChildren(...SCENES.map(s => button(s.label, () => openScene(s.id), S.scene === s.id)), button('Undo', undo), button('Reset view', () => resetView(true)));
  if (xrOk) bar.append(button(exploring ? 'Done exploring' : 'Explore here', () => { exploring = !exploring; refreshUi(); }));
  const two = document.createElement('a'); two.href = '/'; two.textContent = '2D explorer'; bar.append(two);
  $('#enter').hidden = !xrOk || exploring || !window.__vr.ready;
  const box = $('#info'); box.hidden = S.selected < 0 || (xrOk && !exploring); if (box.hidden) return;
  const d = details(S.selected), h = document.createElement('b'), c = document.createElement('div'), dl = document.createElement('dl'); h.textContent = caption(d.n); c.textContent = d.n.category;
  d.keys.slice(0, 12).forEach(k => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = clip(fmt(d.n.props[k]), 160); dl.append(dt, dd); });
  const x = button(d.hidden ? `Expand (${d.hidden} hidden)` : 'All links shown', () => expand(S.selected)); x.disabled = !d.hidden || S.busy; box.replaceChildren(h, c, dl, x);
}
const ptr = new Map(); let dragged = 0, pinch = 0;
canvas.addEventListener('pointerdown', e => { ptr.set(e.pointerId, [e.clientX, e.clientY]); dragged = 0; pinch = 0; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  const last = ptr.get(e.pointerId); if (!last || renderer.xr.isPresenting) return;
  const dx = e.clientX - last[0], dy = e.clientY - last[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); dragged += Math.hypot(dx, dy);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch); pinch = d; } else turn(dx * 0.006, dy * 0.006);
});
const lift = e => { ptr.delete(e.pointerId); pinch = 0; }; canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('pointerup', e => {
  lift(e); if (dragged > 10 || renderer.xr.isPresenting) return;
  if (xrOk && !exploring) return enterVR();
  const r = canvas.getBoundingClientRect(); tmp.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  const i = pickNode(tmp.ray.ray, 1.2 * DEG); if (i >= 0) select(i); else if (S.selected >= 0) select(S.selected);
});
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
$('#enter').onclick = () => enterVR();

// ---------- moving the graph ---------------------------------------------------------
function turn(yaw, pitch) { view.yaw += yaw; view.pitch = Math.max(-1.05, Math.min(1.05, view.pitch + pitch)); view.yawTo = null; }
function clampView() { // the nearest part of the graph stays at least 40 cm from the head
  view.scale = Math.max(0.3, Math.min(3, view.scale)); const min = GRAPH_RADIUS * view.scale + 0.4, d = view.pos.length();
  if (d < min) { if (d < 1e-3) view.pos.set(0, 0, -min); else view.pos.multiplyScalar(min / d); } else if (d > 4) view.pos.multiplyScalar(4 / d);
}
function zoom(f) { view.scale *= f; clampView(); }
function resetView(animate) { Object.assign(view, { pitch: 0, scale: 1, spin: 0, yawTo: null }); if (!animate) view.yaw = 0; else view.yawTo = view.yaw - wrap(view.yaw); view.pos.set(0, -0.05, -GRAPH_DIST); if (animate && renderer.xr.isPresenting) needPlace = true; }
let needPlace = false;
const head = { pos: new THREE.Vector3(0, 1.5, 0), q: new THREE.Quaternion(), ok: false };
function readHead(frame) {
  const ref = renderer.xr.getReferenceSpace(), pose = frame && ref && frame.getViewerPose(ref); head.ok = !!pose; if (!pose) return;
  const { position: p, orientation: o } = pose.transform; head.pos.set(p.x, p.y, p.z); head.q.set(o.x, o.y, o.z, o.w);
  if (needPlace) { needPlace = false; tmp.a.set(0, 0, -1).applyQuaternion(head.q); rig.position.copy(head.pos); rig.rotation.y = Math.atan2(-tmp.a.x, -tmp.a.z); rig.updateMatrixWorld(true); }
}

// ---------- picking ------------------------------------------------------------------
const inv = new THREE.Matrix4(), localRay = new THREE.Ray();
function pickNode(ray, cone, sticky = -1) {
  if (!graph.visible) return -1; localRay.copy(ray).applyMatrix4(inv.copy(graph.matrixWorld).invert());
  let best = -1, score = 1;
  for (let i = 0; i < S.nodes.length; i++) {
    tmp.a.fromArray(S.shown, i * 3).sub(localRay.origin); const d = tmp.a.length(), t = tmp.a.dot(localRay.direction); if (t <= 0) continue;
    const ang = Math.acos(Math.min(1, t / d)), size = Math.asin(Math.min(1, S.radius[i] / d)), lim = Math.max(size, cone);
    const sc = ang <= size ? -1 + d * 0.1 : ang / lim * (i === sticky ? 0.7 : 1); if (sc < score) { score = sc; best = i; }
  }
  return best;
}

// ---------- controllers and hands ----------------------------------------------------
const inputs = [0, 1].map(i => {
  const o = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xaec2dc, transparent: true, opacity: 0.55 })); line.frustumCulled = false; o.add(line);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); o.add(dot);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.09, 4, 10), new THREE.MeshLambertMaterial({ color: 0x5f7591 })); body.rotation.x = Math.PI / 2; grip.add(body);
  const joints = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.007, 1), new THREE.MeshLambertMaterial({ color: 0xc9d6e6 }), 25); joints.frustumCulled = false; joints.count = 0;
  scene.add(o, grip, hand, joints);
  const it = { i, o, grip, hand, line, dot, body, joints, source: null, hist: [], hover: null, press: null, squeeze: false, last: null, moved: 0, undoHeld: false, tick: 0 };
  o.addEventListener('connected', e => { it.source = e.data; body.visible = !e.data.hand; cancel(it); });
  o.addEventListener('disconnected', () => { cancel(it); it.source = null; it.hover = null; joints.count = 0; });
  o.addEventListener('selectstart', () => startPress(it)); o.addEventListener('selectend', () => endPress(it));
  o.addEventListener('squeezestart', () => { it.squeeze = true; it.last = null; }); o.addEventListener('squeezeend', () => { it.squeeze = false; it.last = null; });
  return it;
});
function cancel(it) { it.press = null; it.squeeze = false; it.last = null; it.hist = []; }
const isHand = it => !!it.source?.hand;
function startPress(it) {
  if (!it.hover || renderer.xr.getSession()?.visibilityState !== 'visible') return;
  // A closing pinch drags the ray, so a hand uses what it pointed at 100 ms earlier.
  const then = performance.now() - (isHand(it) ? 100 : 0); let target = it.hover;
  for (const h of it.hist) if (h.t <= then) target = h.hover;
  it.press = { ...target, grab: false, dir: it.o.getWorldDirection(new THREE.Vector3()), from: it.o.getWorldPosition(new THREE.Vector3()) }; it.last = null; view.spin = 0;
}
function endPress(it) {
  const p = it.press; it.press = null; it.last = null; if (!p || p.grab || renderer.xr.getSession()?.visibilityState !== 'visible') return;
  if (p.panel) { const now = it.hover; if (p.button && (isHand(it) || (now?.panel === p.panel && now?.button?.id === p.button.id))) { buzz(it, 0.5, 25); p.button.act(); } return; }
  if (search.open) return;
  if (p.node >= 0 && p.node < S.nodes.length) { buzz(it, 0.5, 25); select(p.node); } else if (S.selected >= 0) select(S.selected);
}
function buzz(it, power, ms) { try { it.source?.gamepad?.hapticActuators?.[0]?.pulse?.(power, ms)?.catch?.(() => {}); } catch { /* no haptics */ } }
const same = (a, b) => a?.panel === b?.panel && a?.button?.id === b?.button?.id && a?.node === b?.node;
function point(it, now) {
  const { ray } = tmp.ray; it.o.getWorldPosition(ray.origin); ray.direction.set(0, 0, -1).transformDirection(it.o.matrixWorld);
  let hit = null; for (const p of panels) { if (!p.visible) continue; const h = tmp.ray.intersectObject(p.mesh, false)[0]; if (h && (!hit || h.distance < hit.distance)) hit = { distance: h.distance, panel: p, button: p.hit(h.uv) }; }
  const node = hit ? -1 : pickNode(ray, (isHand(it) ? 2.5 : 1.5) * DEG, it.hover?.node ?? -1);
  const hover = { panel: hit?.panel || null, button: hit?.button || null, node };
  if (!same(hover, it.hover)) it.tick = now; else if (it.tick && now - it.tick > 80) { if (node >= 0 || hover.button) buzz(it, 0.15, 8); it.tick = 0; }
  it.hover = hover; it.hist.push({ t: now, hover }); while (it.hist.length > 30) it.hist.shift();
  let len = hit ? hit.distance : 1.2; if (node >= 0) len = tmp.b.fromArray(S.shown, node * 3).applyMatrix4(graph.matrixWorld).distanceTo(ray.origin);
  it.line.scale.z = len; it.dot.position.z = -len; it.dot.visible = !!hit || node >= 0;
}
const reach = it => { const v = new THREE.Vector3(0, 0, -0.35).applyMatrix4(it.o.matrixWorld); return rig.worldToLocal(v); };
function handleInputs(now, dt) {
  const visible = renderer.xr.getSession()?.visibilityState === 'visible', grabs = [];
  for (const it of inputs) {
    const live = visible && it.source && it.o.visible;
    if (!live) { it.last = null; it.hover = null; it.hist = []; it.line.visible = it.dot.visible = false; hoverHalo[it.i].visible = false; if (!visible) cancel(it); continue; }
    it.line.visible = true; point(it, now);
    if (it.press && !it.press.grab && !it.press.panel) {
      const far = it.o.getWorldPosition(tmp.a).distanceTo(it.press.from), ang = it.o.getWorldDirection(tmp.b).angleTo(it.press.dir), h = isHand(it);
      if (far > (h ? 0.03 : 0.02) || ang > (h ? 6 : 4) * DEG) { it.press.grab = true; if (hint) { hint = false; paintNote(); } }
    }
    if (!search.open && (it.press?.grab || it.squeeze)) grabs.push(it);
    const ax = it.source.gamepad?.axes || [], x = dead(ax[2]), y = dead(ax[3]);
    if (x) turn(x * 45 * DEG * dt * 1.6, 0); if (y) zoom(Math.exp(-y * dt * 1.1));
    const b = !!it.source.gamepad?.buttons?.[5]?.pressed; if (b && !it.undoHeld) undo(); it.undoHeld = b;
  }
  if (grabs.length === 2) {
    const [a, b] = grabs.map(reach);
    if (pairLast) {
      const d0 = pairLast[0].distanceTo(pairLast[1]), d1 = a.distanceTo(b); if (d0 > 0.02 && d1 > 0.02) view.scale *= Math.max(0.8, Math.min(1.25, d1 / d0));
      const yaw = v => Math.atan2(v[1].x - v[0].x, v[1].z - v[0].z); view.yaw += wrap(yaw([a, b]) - yaw(pairLast)); view.yawTo = null;
      view.pos.add(tmp.a.addVectors(a, b).sub(pairLast[0]).sub(pairLast[1]).multiplyScalar(0.75)); clampView();
    }
    pairLast = [a, b]; view.spin = 0; grabs.forEach(g => { g.last = null; }); return;
  }
  pairLast = null;
  for (const it of inputs) {
    if (it !== grabs[0]) { it.last = null; continue; }
    const p = reach(it); if (it.last) {
      const dx = p.x - it.last.x, dy = p.y - it.last.y;
      if (it.squeeze) { view.pos.addScaledVector(p.clone().sub(it.last), 2); clampView(); }
      else { const k = Math.PI / 0.45; turn(dx * k, -dy * k); view.spin = view.spin * 0.7 + (dx * k / Math.max(dt, 0.005)) * 0.3; }
    }
    it.last = p;
  }
}
let pairLast = null; const dead = v => Math.abs(v || 0) < 0.15 ? 0 : v;
function drawHands() {
  for (const it of inputs) { if (!isHand(it) || !it.hand.visible) { it.joints.count = 0; continue; } let k = 0; for (const j of Object.values(it.hand.joints || {})) if (j.visible && k < 25) it.joints.setMatrixAt(k++, tmp.m.copy(j.matrixWorld)); it.joints.count = k; it.joints.instanceMatrix.needsUpdate = true; }
}

// ---------- labels -------------------------------------------------------------------
let labelsDirty = true, labelMax = 24, labelT = 0; const LW = 640, LH = 144;
const labels = Array.from({ length: 24 }, () => { const c = canvasTexture(LW, LH); const mesh = new THREE.Mesh(new THREE.PlaneGeometry(LW / LH, 1), new THREE.MeshBasicMaterial({ map: c.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); mesh.visible = false; mesh.renderOrder = 3; scene.add(mesh); return { ...c, mesh, key: null, node: -1, width: 1 }; });
const ruler = document.createElement('canvas').getContext('2d');
function labelWidth(n) { if (n._lw) return n._lw; ruler.font = `600 54px ${FONT}`; const a = ruler.measureText(clip(caption(n), 24)).width; ruler.font = `400 36px ${FONT}`; return (n._lw = Math.min(LW, Math.max(a, ruler.measureText(clip(n.category, 30)).width) + 48)); }
function drawLabel(l, n) {
  const g = l.g, w = labelWidth(n), x = (LW - w) / 2; g.clearRect(0, 0, LW, LH); g.fillStyle = 'rgba(6,10,16,0.82)'; roundRect(g, x, 2, w, LH - 4, 26); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.font = `600 54px ${FONT}`; g.fillText(fitText(g, clip(caption(n), 24), LW - 40), LW / 2, 66);
  g.fillStyle = '#a9bace'; g.font = `400 36px ${FONT}`; g.fillText(fitText(g, clip(n.category, 30), LW - 40), LW / 2, 118); l.tex.needsUpdate = true; l.key = n.id;
}
const LABEL_H = 0.042; // height per metre of distance, about 2.4 degrees
const eye = { inv: new THREE.Quaternion() };
function chooseLabels() {
  const want = [], add = i => { if (i >= 0 && i < S.nodes.length && !want.includes(i)) want.push(i); };
  if (graph.visible) {
    inputs.forEach(it => add(it.hover?.node ?? -1)); add(S.selected);
    const byDegree = list => list.sort((a, b) => (S.nodes[b].degree || 0) - (S.nodes[a].degree || 0));
    if (S.selected >= 0) byDegree([...S.adj[S.selected].keys()]).slice(0, 40).forEach(add); else byDegree(S.nodes.map((_, i) => i)).slice(0, 14).forEach(add);
  }
  const boxes = [], keep = [], forced = 1 + inputs.filter(it => it.hover?.node >= 0).length; eye.inv.copy(head.q).invert();
  for (const i of want) {
    if (keep.length >= labelMax) break; tmp.a.fromArray(S.shown, i * 3).applyMatrix4(graph.matrixWorld).sub(head.pos).applyQuaternion(eye.inv); if (tmp.a.z > -0.05) continue;
    const x = tmp.a.x / -tmp.a.z, y = tmp.a.y / -tmp.a.z, w = (labelWidth(S.nodes[i]) / LH) * LABEL_H, box = [x - w / 2, y, x + w / 2, y + LABEL_H * 1.1];
    if (keep.length >= forced && boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue; boxes.push(box); keep.push(i);
  }
  const free = labels.filter(l => { const k = l.node >= 0 && l.key === S.nodes[l.node]?.id && keep.includes(l.node); if (!k) { l.node = -1; l.mesh.visible = false; } return !k; });
  let uploads = 0; labelsDirty = false;
  for (const i of keep) { if (labels.some(l => l.node === i)) continue; if (uploads >= (renderer.xr.isPresenting ? 3 : 24)) { labelsDirty = true; break; } const l = free.find(f => f.key === S.nodes[i].id && f.node < 0) || free.find(f => f.node < 0); if (!l) break; if (l.key !== S.nodes[i].id) { drawLabel(l, S.nodes[i]); uploads++; } l.node = i; }
}
function placeLabels() {
  for (const l of labels) {
    if (l.node < 0 || l.node >= S.nodes.length || !graph.visible) { l.mesh.visible = false; continue; }
    const p = tmp.a.fromArray(S.shown, l.node * 3).applyMatrix4(graph.matrixWorld), dir = tmp.b.subVectors(head.pos, p), d = dir.length(), r = S.radius[l.node] * view.scale, h = LABEL_H * d;
    p.addScaledVector(dir.divideScalar(d), r + 0.02); p.y += r + h * 0.62; l.mesh.position.copy(p); l.mesh.scale.setScalar(h); l.mesh.lookAt(head.pos); l.mesh.visible = true;
  }
}
function halo(mesh, i, grow) { mesh.visible = i >= 0 && i < S.nodes.length; if (mesh.visible) { mesh.position.fromArray(S.shown, i * 3); mesh.scale.setScalar(S.radius[i] * grow + 0.002); } }

// ---------- session ------------------------------------------------------------------
let starting = false;
async function enterVR() {
  if (starting || renderer.xr.isPresenting || !navigator.xr) return false; starting = true;
  try { // requestSession comes before any other await: the press that allows it expires
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    session.addEventListener('end', onEnd); session.addEventListener('visibilitychange', () => { inputs.forEach(cancel); pairLast = null; quality.skip = 60; });
    needPlace = true; await renderer.xr.setSession(session);
    renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => { needPlace = true; });
    const rates = session.supportedFrameRates; if (rates && [...rates].includes(72)) session.updateTargetFrameRate(72).catch(() => {});
    window.__vr.presenting = true; window.__vr.error = null; quality.skip = 144; S.anim = { from: new Float32Array(S.pos.length), t0: performance.now() + 250, ms: 1200 }; refreshUi(); return true;
  } catch (e) { window.__vr.error = e.message; toast(`VR did not start: ${e.message}`); return false; } finally { starting = false; }
}
function onEnd() {
  window.__vr.presenting = false; inputs.forEach(cancel); search.open = false; graph.visible = true;
  rig.position.set(0, 1.5, 0); rig.rotation.y = 0; head.pos.set(0, 1.5, 0); head.q.identity(); setTimeout(() => { resize(); refreshUi(); }, 0);
}
window.enterVR = enterVR;
const quality = { n: 0, miss: 0, skip: 120 };
function watchFrames(dt) { // missed frames, not the median: a frame time only ever lands on a multiple of the interval
  const session = renderer.xr.getSession(), rate = session?.frameRate || 72; stats.rate = session?.frameRate || null; stats.interval = 1000 / rate;
  if (quality.skip > 0 || S.busy || session?.visibilityState !== 'visible') { quality.skip--; quality.n = quality.miss = 0; return; }
  const late = dt * 1000 > stats.interval * 1.5; stats.frames++; quality.n++; if (late) { stats.missed++; quality.miss++; }
  if (quality.n >= rate * 3) { if (quality.miss / quality.n > 0.05 && stats.step < 2) { stats.step++; if (stats.step === 1) renderer.xr.setFoveation(0.5); else labelMax = 12; } quality.n = quality.miss = 0; }
}
function resize() { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = 50; camera.position.set(0, 1.28, 0); camera.quaternion.identity(); camera.scale.set(1, 1, 1); camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => { if (renderer.getContext().isContextLost()) location.reload(); }, 3000); });

let lastT = 0;
renderer.setAnimationLoop((t, frame) => {
  const now = performance.now(), dt = Math.min(0.1, (t - lastT) / 1000 || 0.014), vr = renderer.xr.isPresenting; if (vr) watchFrames((t - lastT) / 1000); lastT = t; renderer.info.reset();
  if (vr) readHead(frame);
  if (S.anim) { const k = Math.max(0, Math.min(1, (now - S.anim.t0) / S.anim.ms)), e = 1 - Math.pow(1 - k, 3), f = S.anim.from; for (let i = 0; i < S.pos.length; i++) S.shown[i] = f[i] + (S.pos[i] - f[i]) * e; placeInstances(); labelsDirty = true; if (k >= 1) S.anim = null; }
  if (vr) handleInputs(now, dt);
  if (view.yawTo !== null) { const d = view.yawTo - view.yaw; view.yaw += d * Math.min(1, dt * 7); if (Math.abs(d) < 0.002) view.yawTo = null; }
  else if (Math.abs(view.spin) > 0.02 && !inputs.some(it => it.press || it.squeeze)) { view.spin = Math.max(-1.5, Math.min(1.5, view.spin)); view.yaw += view.spin * dt; view.spin *= Math.exp(-2.5 * dt); }
  graph.position.copy(view.pos); graph.scale.setScalar(view.scale); graph.rotation.set(view.pitch, view.yaw, 0, 'XYZ'); graph.updateWorldMatrix(true, true);
  halo(selHalo, S.selected, 1.22); hoverHalo.forEach((m, i) => halo(m, vr ? inputs[i].hover?.node ?? -1 : -1, 1.3));
  panels.forEach(p => { if (p.visible) p.highlight(inputs.map(it => it.hover).find(h => h?.panel === p && h.button)?.button || null); });
  if (vr) drawHands(); if (S.nodes.length && (labelsDirty || now - labelT > 200)) { labelT = now; chooseLabels(); } placeLabels();
  renderer.render(scene, camera); stats.jsMs = stats.jsMs * 0.95 + (performance.now() - now) * 0.05; stats.draws = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
});

// ---------- start --------------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function boot() {
  const font = document.fonts.load(`500 20px GXRoboto`).catch(() => {});
  if (navigator.xr) { try { xrOk = await navigator.xr.isSessionSupported('immersive-vr'); } catch { xrOk = false; } navigator.xr.addEventListener?.('devicechange', async () => { xrOk = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false); refreshUi(); }); }
  for (;;) {
    try {
      S.cfg = S.cfg || await api('/api/styles');
      // Exact 2D colors need the schema. A slow first build must not hold up the graph.
      S.schema = S.schema || await Promise.race([api('/api/schema').catch(() => null), sleep(2500).then(() => null)]); initStyles(); await font;
      const wanted = new URLSearchParams(location.search).get('scene'); if (await openScene(SCENES.some(s => s.id === wanted) ? wanted : 'aws')) break;
      throw new Error('no scene');
    } catch { S.online = false; window.__vr.down = await whyDown(); paintNote(); await sleep(3000); }
  }
  S.online = true; S.undo = []; window.__vr.ready = true; refreshUi();
}
// tools/quest.py opens the page with ?quest=1 and learns from these pings that it is on screen.
if (new URLSearchParams(location.search).has('quest')) {
  const ping = () => fetch('/quest/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visible: document.visibilityState === 'visible', ready: window.__vr.ready, presenting: window.__vr.presenting, error: window.__vr.error, xr: xrOk, nodes: S.nodes.length, stats }), signal: AbortSignal.timeout(2500) })
    .then(r => { if (!S.online && r.ok && window.__vr.ready) { S.online = true; paintNote(); } }, () => { if (window.__vr.ready) { S.online = false; window.__vr.down = 'Reconnecting to your Mac. The graph still works; expand and search need the cable.'; paintNote(); } });
  setInterval(ping, 3000); ping(); document.addEventListener('visibilitychange', ping);
}
// Read-only probes for tests/run_vr_tests.py.
Object.assign(window.__vr, {
  select, hidden: hiddenCount, finderOpen: () => search.open,
  world: i => new THREE.Vector3().fromArray(S.shown, i * 3).applyMatrix4(graph.matrixWorld),
  style: n => ({ color: catStyle(n.category).color, caption: caption(n) }),
  buttonAt: (name, id) => { const p = panels.find(x => x.name === name), b = p?.visible && p.buttons.find(x => x.id === id); return b ? p.mesh.localToWorld(new THREE.Vector3(((b.x + b.w / 2) / p.pw - 0.5) * p.w, (0.5 - (b.y + b.h / 2) / p.ph) * p.h, 0)) : null; },
  pickable: () => S.nodes.map((_, i) => i).filter(i => i !== S.selected).sort((a, b) => window.__vr.world(b).z - window.__vr.world(a).z)[0],
});
boot();
