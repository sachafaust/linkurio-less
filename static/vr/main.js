// The graph explorer in a headset, on an emulated headset, and on a plain screen: one scene, one set of panels.
// This file wires the others together: input.js makes intents, run() is the only place where a command is carried out, ops.js
// and select.js do the work, history holds the documents, derive() says what is drawn, and view, sim and ui show it.
// Read-only toward the database. The graph moves; the wearer never does.
import * as THREE from 'three';
import { createView, guessIcon } from './view.js';
import { chase, createSim, LAYOUTS, TILT } from './sim.js';
import { createUi } from './ui.js';
import { createInput, TUNE } from './input.js';
import { createFeedback } from './feedback.js';
import { createStore } from './store.js';
import { createStyle } from './style.js';
import { applyBudget, createOps } from './ops.js';
import { commandList, expandItems, menu, NOT_YET, READ_ONLY, strip } from './menus.js';
import { createBrush, createLasso, createPeel, createPull } from './tools.js';
import { createCoach, createHints, createLabels, drawInputMap, helpContent } from './help.js';
import { createHands } from './hands.js';
import { createFlat, MOUSE } from './flat.js';
import { createFan } from './fan.js';
import { clamp, createSpace, DEG, EYE } from './space.js';
import { missing, PANELS } from './panels.js';
import * as D from './doc.js';
import * as Sel from './select.js';
import { createSigns } from './signs.js';
import { createCamera } from './camera.js';
import { createPowers } from './powers.js';
import { placesOf } from './powers/_routes.js';
import { createExit } from './exit.js';
import { createWheel } from './wheel.js';
import { shortcut } from './shortcuts.js';
import { createCarry } from './carry.js';
import { createPair } from './pair.js';
import { bend, SHELF, SHELF_COLOR, shelfAt, sizeOf, unfolded, unfolding, WALL } from './schema.js';
import { redact } from './text.js';

const $ = s => document.querySelector(s), params = new URLSearchParams(location.search), sleep = ms => new Promise(r => setTimeout(r, ms));
const VR_LIMIT = { nodes: 600, edges: 1500 };   // what the headset was measured to draw without missed frames. Raise it only after a measurement
const HEADSET_WRITES = params.get('changes') === '1'; // one flag for what the gate refuses without --allow-changes: queries, cache, diagnostics, budget. The gate decides, not this
const GATED = ['validate', 'saveQuery', 'importQuery', 'cacheRefresh', 'diagnostics', 'saveBudget'];
const GATE = { graphql: { ok: true, reason: '' }, source: { ok: true, reason: '' }, ...Object.fromEntries(GATED.map(f => [f, { ok: HEADSET_WRITES, reason: HEADSET_WRITES ? '' : READ_ONLY }])) }; // reading Wiz and changing the source on this page change nothing on the Mac
const STILL = 700, RESTS = 1400, WAITS = 6000, BUSY = 'Still loading. Try again in a moment.', plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

const TAIL = ' UNWIND ns AS x MATCH (x)-[r]->(y) WHERE y IN ns RETURN x, r, y', around = (match, hops) => `MATCH ${match}-[*0..${hops}]-(n) WITH collect(DISTINCT n) AS ns` + TAIL;
export const SCENES = [
  { id: 'aws', label: 'AWS account', cypher: around("(a:AWSAccount {id:'000000000000'})", 2) }, { id: 'homer', label: 'Homer everywhere', cypher: around("(u:User {id:'hjsimpson@simpson.corp'})", 2) },
  { id: 'okta', label: 'Okta to AWS', cypher: around("(o:OktaOrganization {id:'test-okta-org-id'})", 2) }, { id: 'github', label: 'GitHub', cypher: around("(g:GitHubOrganization {username:'simpsoncorp'})", 2) }, { id: 'keycloak', label: 'Keycloak', cypher: around("(k:KeycloakRealm {name:'simpson-corp'})", 1) },
  { id: 'containers', label: 'Containers', cypher: "MATCH (l:GCPArtifactRegistryImageLayer {id:'sha256:test-gar-supply-chain-project-shared'})-[*0..1]-(n) WITH collect(DISTINCT n) AS core UNWIND core AS c OPTIONAL MATCH (c)--(ri:GCPArtifactRegistryRepositoryImage) WITH core, collect(DISTINCT ri) AS ris WITH core + ris AS ns" + TAIL },
];

/** For Wiz a scene is a saved query and what its entities link to: `hops` says from how many of them, and again from what that brought. */
const WIZ_SCENES = [
  { id: 'wiz-exposed', label: 'Exposed to the internet', query: 'internet-exposed-ec2', hops: [8, 12] }, { id: 'wiz-open', label: 'Open security groups', query: 'open-security-groups', hops: [8] },
];
const scenesOf = () => (S.source?.kind === 'neo4j' ? SCENES : S.source?.adapter === 'wiz' ? WIZ_SCENES : []);

// ---------- state ----------------------------------------------------------------------
// Two rooms: the graph, and the data schema. Each has a history of its own, and `history` is the one of the room the wearer is in.
// What arrives late for the graph (degrees, relationships, a layout) finds its own history, also while the other room is open.
// Each data source has a graph of its own too: takeSource() changes `own`.
const graphs = new Set(), graphHistory = () => { const h = D.createHistory({ onChange: (_, why) => { if (room === h) changed(why); } }); graphs.add(h); return h; }; let own = graphHistory(); const plan = D.createHistory({ onChange: (h, why) => { if (room === plan) changed(why); } }); let room = own;
const history = { // what belongs to the graph and comes while the data schema is open takes the wearer back to the graph
  get doc() { return room.doc; }, get canUndo() { return room.canUndo; }, get canRedo() { return room.canRedo; }, commit(d, ...a) { if (room === plan) for (const id of d.nodes.keys()) { if (!id.startsWith('model:')) enter('graph'); break; } return room.commit(d, ...a); }, amend: (t, f) => [...graphs, plan].some(h => h.amend(t, f)), drop: t => [...graphs, plan].some(h => h.drop(t)),
  facts: f => own.facts(f), undo: () => room.undo(), redo: () => room.redo(), jump: n => room.jump(n), list: () => room.list(), peek: n => room.peek(n), reset: d => room.reset(d),
};
const store = createStore();
let style = null;
const S = {
  get doc() { return history.doc; }, get room() { return room === plan ? 'model' : 'graph'; }, G: D.derive(D.emptyDoc()), sel: Sel.EMPTY, path: null, chip: null, past: null, phase: 'boot', // phase: boot, start, on
  pos: new Float32Array(0), rest: new Float32Array(0), moving: false,        // what is on screen, and where it comes to rest
  cfg: null, schema: null, status: null, queries: [], source: null, sources: [], budget: applyBudget(null, VR_LIMIT), session: {}, busy: null, /** The layout that was chosen and is not there yet. */ looking: null, ready: false, online: true, down: '',
  mode: { tool: 'point', lassoAdd: false, mods: { add: false, near: false }, menu: null, get dialog() { const n = ui.dialog(); return n ? { name: n } : null; }, get typing() { return ui.typing(); }, peel: null },
  get view() { return store.view; }, get prefs() { return prefs; }, get panel() { return panelOpen; }, get nodes() { return S.G.nodes; }, get links() { return S.G.pairs; },
};
let prefs = store.prefs(), panelOpen = null, theme = 'dark'; try { if (localStorage.getItem('gx:vr:theme') === 'light') theme = 'light'; } catch { /* storage is off */ }
const counted = { G: null, version: -1, nodes: 0, links: 0 };
const data = { /** What the picture shows, counted from it when it last stood still: a link between two nodes that pass each other is not left out. { nodes, links }. */ drawn: () => (counted.G === S.G ? counted : { nodes: S.G.nodes.length - S.G.hidden.reduce((a, x) => a + (x ? 1 : 0), 0), links: S.G.counts.shownCurves }), names: () => view.labels().filter(x => x.node >= 0).length, get scenes() { return scenesOf(); }, search: null, coach: null, kind: 'controller', help: { helpContent, drawInputMap }, get views() { return store.views(); }, get searches() { return store.searches(); }, get finding() { return ui.isOpen('search') || ui.isOpen('commands') || ui.isOpen('model-find'); } };
const stats = { frames: 0, missed: 0, interval: 0, rate: null, jsMs: 0, draws: 0, tris: 0, step: 0 }, VR = window.__vr = { ready: false, presenting: false, error: null, stats, S };

// ---------- API ------------------------------------------------------------------------
/** Each request says which source it is about, so another open page, or a restart of the server, cannot change what this page reads. */
const onSource = path => (S.sources.length > 1 && S.source?.id && path.startsWith('/api/') && !/[?&]on=/.test(path) ? `${path}${path.includes('?') ? '&' : '?'}on=${encodeURIComponent(S.source.id)}` : path);
async function api(path, body, { ms = 15000, signal, method = 'POST' } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms), stop = () => ctl.abort(); signal?.addEventListener('abort', stop, { once: true });
  try {
    const r = await fetch(onSource(path), { signal: ctl.signal, ...(body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }), text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* an unknown path answers in plain text */ }
    if (!r.ok || !j) throw new Error(redact((j && j.error) || `HTTP ${r.status}`)); if (S.ready && !S.online) setOnline(true); return j;
  } catch (e) { if (e.name === 'AbortError') throw new Error('No answer in time.'); if (e instanceof TypeError) throw Object.assign(new Error('The Mac does not answer. Keep it awake and the cable in.'), { reason: 'offline' }); throw e; } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
}
async function whyDown() { try { await api('/api/styles', null, { ms: 4000 }); return 'The explorer is running, but Neo4j is not answering. Retrying…'; } catch { return 'Reconnecting to your Mac. Keep it awake and the cable in.'; } }

// ---------- three ----------------------------------------------------------------------
const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(0); renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60); scene.add(camera); scene.add(new THREE.HemisphereLight(0xffffff, 0x59636e, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(1, 3, 2); scene.add(sun);
// rig sits at the head, turned the way the wearer faced. The graph and the panels hang from it.
const rig = new THREE.Group(), graph = new THREE.Group(); rig.position.set(0, EYE, 0); scene.add(rig); rig.add(graph);
const view = createView({ scene, graph, maxNodes: 4096, maxLinks: 8000, icons: window.ICONS }), sim = createSim(), fan = createFan(scene), signs = createSigns(graph);
const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.15, 4, 10).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf3ead7, transparent: true, opacity: 0.85 })); handle.visible = false; handle.renderOrder = 6; rig.add(handle);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), inverse = new THREE.Matrix4(), R = new THREE.Ray(), head = { pos: new THREE.Vector3(0, EYE, 0), q: new THREE.Quaternion() };
let screen = true, stage = 'screen', xrOk = false, exploring = false, needPlace = false; // screen: one flat picture, not a headset
const flat = () => !renderer.xr.isPresenting, live = () => !flat() || !xrOk || exploring, twoEyes = () => !!window.__emulate?.state.stereo, onePicture = () => !!window.__emulate && !twoEyes();
let farNow = 1; /** Draws the wall as far away as it stands. */
function stand() { if (farNow === pose.out) return false; farNow = pose.out; view.setFar(farNow); view.setPositions(S.pos); signs.place(farNow); if (space.inside) view.labelBudget(captions()); return true; }
/** How many captions the view may have. In the data schema every name that has room; when frames were missed fewer, and never fewer categories or links. */
const captions = () => (!space.inside ? stats.step > 2 ? 12 : 28 : stats.step > 3 ? 20 : stats.step > 2 ? 46 : 260);
const bent = (v, back) => { if (space.inside && pose.out !== 1) v.fromArray(bend(v.toArray(bentAt), 0, pose.out, back)); return v; }, bentAt = [0, 0, 0]; // the wall can stand further away than its nodes were laid out
const worldOf = (i, out = new THREE.Vector3()) => bent(out.fromArray(S.pos, i * 3)).applyMatrix4(graph.matrixWorld), where = i => worldOf(i, v4).toArray(), local = (p, out) => bent(out.copy(p).applyMatrix4(inverse.copy(graph.matrixWorld).invert()), true);

const space = createSpace({
  rest: () => S.rest, count: () => S.G.nodes.length, hidden: () => S.G.hidden, radius: i => view.radius(i), floors: () => floors, free: () => ui.free(), screen: () => screen, live, still: () => prefs.reduceMotion, start: () => prefs.start, gaze: () => rig.worldToLocal(v1.set(0, 0, -WALL.radius).applyQuaternion(head.q).add(head.pos)).clone(),
  lens() { if (flat()) { const h = Math.tan(camera.fov / 2 * DEG); return [h * camera.aspect, h, -camera.rotation.x]; } if (onePicture()) { const h = Math.tan(window.__emulate.device.fovy / 2); return [h * innerWidth / innerHeight, h, 5 * DEG]; } return twoEyes() ? [0.9, 0.62, 5 * DEG] : [1, 0.78, 5 * DEG]; }, // what a wearer takes in without turning the head
});
const { pose } = space, lens = createCamera({ renderer, scene });

// ---------- input, feedback, panels ----------------------------------------------------
const input = createInput({ main: prefs.mainHand, probe: { micro: params.has('micro') } }), feedback = createFeedback(), labels = createLabels({ scene, input, theme }), hints = createHints({ input });
const coach = createCoach({ done: true, onEnd: () => { store.setPref('coached', true); prefs = store.prefs(); touchUi(); } });
const ui = createUi({ rig, icons: window.ICONS, theme, panels: PANELS, run: (c, ctx) => run(c, ctx), menu: (kind, ctx) => openMenu(kind, null, ctx.at), sub: countNeighbors, pulled: (what, i) => (what?.pocket != null ? carry.pulled(what.pocket, i) : pulled(what, i)), shortcut: (c, kind) => input.shortcut(c, kind), chipColor: c => c.kind === 'category' ? style.cat(c.name).color : style.edge(c.name).color, clip: () => store.text(),
  cue: (name, i) => cue(name, i), closed: () => touchUi() });
const MISSING = missing(name => !!ui.panel(name));
const powers = createPowers({ // what a power may use
  THREE, S, scene, rig, graph, space, pose, view, camera, head, ui, renderer, get app() { return app; }, get style() { return style; }, get prefs() { return prefs; }, get theme() { return theme; }, get hands() { return hands; },
  kind: () => data.kind, flat: () => flat(), /** Without the hands that are busy with the display on the wrist. */ sources: () => carry.free(frameIn.sources), source: id => frameIn.sources.find(s => s.id === id) || null, palm: (s, out) => hands.palm(s.id, out), shape: s => (s.kind === 'mouse' ? null : hands.shape(s.id)), speed: id => powers.speed(id),
  worldOf: (i, out) => worldOf(i, out), local: (p, out) => local(p, out), /** The place of a node as it is drawn, and a place of the world, in the space of the graph. On a wall that stands further away than it was laid out that is not what S.pos says. */ drawn: (i, out) => bent(out.fromArray(S.pos, i * 3)), inGraph: (p, out) => out.copy(p).applyMatrix4(inverse.copy(graph.matrixWorld).invert()), nameOf: id => nameOf(id), run: (c, x) => run(c, x), say: n => say(n), refuse: (t, i) => refuse(t, i), cue: (name, i, more) => cue(name, i, more), touch: () => touchUi(), repaint: () => { masksOld = true; }, tint: a => view.tint(a), history: () => history, stop: why => powers.stop(why), captions: () => captions(), /** The node that is pointed at, or -1. */ pointed: () => (hover?.on === 'node' ? S.G.index.get(hover.id) ?? -1 : -1),
  /** The wearer went on with something that a power would end. */ taken: () => S.mode.tool !== 'point' || !!S.path || !!panelOpen,
  letGo: () => handleAll(input.release('close')), /** What was only looked at while a power ran goes with it. */ unread: sel => { if (S.sel === read) setSel(sel, 'restore'); read = null; },
  before() { handleAll(input.cancel('replaced')); setTool('point'); endPath(); setPeel(null); ui.closeMenu(); if (panelOpen) { ui.close(panelOpen); panelOpen = null; } if (fold) endFold(); if (S.moving && !stream) { S.pos.set(S.rest); S.moving = false; view.setPositions(S.pos); } },
  after() { view.tint(null); view.setStrands(null); view.setStroke(null); masksOld = true; S.moving = true; if (room !== plan) seenRoom = ''; /* the wall is back where it stood, and stays there */ if (S.chip?.kind === 'power') S.chip = null; },
});
let read = null; // what a press selected that was the step of a power: its attributes are there, nothing else changes
const exit = createExit({ ui, head, prefs: () => prefs, sources: () => frameIn.sources, fist: src => powers.fist(src) });
const wheel = createWheel({ scene, icons: window.ICONS, theme }), wheelAt = new Map(), slices = () => { const m = { S, sel: S.sel, history, data }; return prefs.wheelKeys.map(n => shortcut(n, m)); }; // wheelAt: source -> a press on nothing that fills its ring, or holds the wheel open
const sourceOf = src => { const s = hands.slot(src)?.source; return s ? { kind: s.hand ? 'hand' : 'controller', gamepad: s.gamepad } : null; };
let lastSrc = null; const cue = (name, i, more) => feedback.play(name, { source: sourceOf(i?.src ?? lastSrc), at: i?.hit?.dist ? i.hit.point : undefined, ...more });
const refuse = (text, i) => { say({ text, cue: 'refused', src: i?.src }); return false; };
const menuEnv = () => ({ G: S.G, sel: S.sel, S: { source: S.source, sources: S.sources, queries: S.queries, view: store.view, budget: S.budget, prefs, path: S.path, ready: S.ready, status: S.status, room: S.room }, theme, gate: GATE, words: words(), graphqlName: 'Wiz', canPaste: !!store.clip(), pockets: carry.reason(), kept: id => carry.pockets.find(id, S.source?.id), history: history.list(), missing: MISSING, home: room !== plan ? null : history.doc.layout.name === 'wall' ? data.datamodel?.pos : history.doc.layout.home });
const words = () => ({ doubleTap: input.shortcut('expand.default', data.kind) || 'Double tap' });
function model() {
  const env = menuEnv(); data.coach = coach.view({ kind: data.kind, main: prefs.mainHand, wheel: prefs.wheel && data.kind !== 'mouse' }); const age = S.status?.cache?.age_s;
  return { S, G: S.G, sel: S.sel, style, env, history: { canUndo: history.canUndo, canRedo: history.canRedo, ...env.history }, panel: panelOpen && ui.isOpen(panelOpen) ? panelOpen : null, cacheText: age == null ? null : `Neo4j data schema · ${Math.max(1, Math.round(age / 60))} min`, strip: strip(env), commands: commandList(env), data, icons: window.ICONS, theme, exit: !!powers.name && !flat() && !prefs.wrist, alone: powers.on?.alone || false, picked: powers.picked };
}
let uiOld = true; const touchUi = () => { uiOld = true; };
function refreshUi() {
  uiOld = false; ui.group.visible = !!style && live(); if (style) { const m = model(); ui.refresh(m); wear.refresh(m); } if (S.mode.menu && ui.menuOpen()) ui.setMenu(menuRows(S.mode.menu.kind, S.mode.menu.target, ui.menuLoose())); else S.mode.menu = null;
  const card = VR.ready && flat() && xrOk && !exploring; $('#start').hidden = !card; document.body.classList.toggle('start', card); paintSources(); $('#import').hidden = !GATE.importQuery.ok; paintStatus(); paintKept();
}
/** The start screen has the switch of the data source too. */
function paintSources() {
  const box = $('#sources'), list = S.sources.length > 1 ? S.sources : [], key = list.map(s => s.id + s.label).join(); $('#from').hidden = !list.length; if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...list.map(s => Object.assign(document.createElement('button'), { type: 'button', textContent: s.label, value: s.id, onclick: () => void run({ cmd: 'source.switch', args: { id: s.id } }) }))); }
  for (const b of box.children) { b.setAttribute('aria-pressed', String(b.value === S.source?.id)); b.disabled = !!S.busy; }
}
let keptFiles = ''; function paintKept() { // what was made or saved in VR and needs a browser: files and web links
  const files = store.queue(), links = store.links(), box = $('#keep'), key = [...files.map(f => f.id), ...links.map(l => l.url), stale ? 'new' : ''].filter(Boolean).join(); box.hidden = !flat() || !key; if (key === keptFiles) return; keptFiles = key; box.replaceChildren();
  const add = (tag, text, more = {}) => box.append(Object.assign(document.createElement(tag), { textContent: text }, more)); if (stale) add('button', files.length ? 'Load the new version. Download these first' : 'Load the new version', { type: 'button', onclick: () => void loadNew().then(ok => { if (!ok) say({ text: 'It cannot load yet. Try again in a moment.', error: true }); }) }); if (files.length) add('b', 'Ready to download'); for (const f of files) add('a', f.name, { href: store.exportUrl(f.id), download: f.name }); if (links.length) add('b', 'Saved links'); for (const l of links) add('a', l.label, { href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.url });
}
function say(note) { // { text, ms, error, action, cue, at }
  if (typeof note === 'string') note = { text: note }; if (!note.text) return ui.toast('');
  const action = note.action || (note.cue === 'remove' && history.canUndo ? { label: 'Undo', run: { cmd: 'undo' } } : null); ui.toast({ text: note.text, ms: note.ms, error: note.error, action }); $('#say').textContent = note.text; VR.said = note.text;
  if (note.cue) { const i = note.at == null ? undefined : S.G.index.get(note.at); feedback.play(note.cue, { source: sourceOf(note.src ?? lastSrc), at: i === undefined ? undefined : where(i) }); }
  if (!live()) { $('#status').textContent = note.text; clearTimeout(say.t); say.t = setTimeout(paintStatus, note.ms || 4000); }
}
function paintStatus() { const bad = !S.online && S.down, c = S.G.counts; $('#status').textContent = bad || S.busy?.label || (room === plan ? 'Your data schema' : '') || (!S.ready ? 'Initializing…' : c.nodes ? `${plural(c.nodes, 'node')}, ${plural(c.edges, 'relationship')}` : 'Ready. Search, or open a starter scene.'); $('#status').classList.toggle('bad', !!bad); $('#about').textContent = c.nodes && !bad ? `${plural(c.nodes, 'node')} and ${plural(c.edges, 'relationship')} around you` : $('#status').textContent; }
function setOnline(ok, why = '') { if (ok === S.online && why === S.down) return; const was = S.online; S.online = ok; S.down = why; if (ok ? !was : true) ui.toast(ok ? '' : { text: why, ms: 0, error: true }); touchUi(); paintStatus(); }
function setBusy(label, ids = []) { S.busy = label ? { label, ids, since: performance.now() } : null; touchUi(); paintStatus(); if (!label) setTimeout(beginLesson); }

// ---------- from the document to the picture ---------------------------------------------
const ABSENT = '#59606b'; // a category that the data does not hold
let shape = null, floors = null, laid = null, stream = null, masksOld = true, M = null, simOld = false, growIn = false;
const shapeOf = d => [d.nodes, d.hubs, d.raw, d.edgeGroups, d.rule, d.open, style.version, prefs.hideFiltered], sameList = (a, b) => !!a && a.length === b.length && a.every((x, i) => x === b[i]);
function job(G) { // what sim.js needs to know
  const fam = new Map(), cat = new Map(), id = (m, k) => { if (!m.has(k)) m.set(k, m.size); return m.get(k); };
  return { n: G.nodes.length, links: G.pairs, hidden: G.hidden, pinned: G.pinned, degree: Int32Array.from(G.nodes, n => n.degree || 0), radius: Float32Array.from(G.nodes, (_, i) => view.baseRadius(i)), families: Int32Array.from(G.nodes, n => { const f = style.familyOf(n.category); return f ? id(fam, f) : -1; }), categories: Int32Array.from(G.nodes, n => id(cat, n.category)) };
}
/** A route that a power shows although the canvas does not: { ids, nodes, edges }, ids in the order of the route. Its nodes and links are drawn as long as it stands here. They are in no version of the document, so they are never saved, and Undo knows nothing of them. */
let guests = null;
function withGuests(doc) {
  if (!guests || room !== own) return doc; const m = D.merge(doc, { nodes: guests.nodes, edges: guests.edges }, { budget: { nodes: Infinity, edges: Infinity }, source: S.source?.kind }), fresh = guests.nodes.filter(n => !doc.nodes.has(n.id)), nodes = new Map(m.doc.nodes); for (const n of fresh) nodes.set(n.id, { ...nodes.get(n.id), guest: true });
  const raw = new Map(m.doc.raw); for (const e of raw.values()) if (!doc.raw.has(e.id)) raw.set(e.id, { ...e, guest: true });
  return D.setPositions({ ...m.doc, nodes, raw }, placesOf(guests.ids, id => doc.pos.get(id)));
}
/** Nothing that is hidden or filtered out stays so while it is part of that route. */
function letIn(G) {
  if (!guests || room !== own) return G; const at = guests.ids.map(id => G.index.get(id) ?? G.index.get(G.groupOf.get(id))), next = new Set(at.slice(1).map((b, k) => `${Math.min(at[k], b)},${Math.max(at[k], b)}`)); for (const i of at) if (i !== undefined) G.hidden[i] = G.grey[i] = 0;
  G.curves.forEach((c, k) => { if (next.has(`${Math.min(c.a, c.b)},${Math.max(c.a, c.b)}`)) G.curveHidden[k] = G.curveGrey[k] = 0; }); return G;
}
function rebuild() {
  if (!style) return; if (room === plan && powers.name) powers.renew(); /* before the wall changes: it is put back first */ const doc = withGuests(history.doc); style.setRanges(history.doc.nodes.values()); const was = S.G, now = shapeOf(doc), G = letIn(D.derive(doc, { look: style, hideGrey: prefs.hideFiltered })), same = was.nodes.length === G.nodes.length && was.pairs.length === G.pairs.length && was.nodes.every((n, i) => n.id === G.nodes[i].id);
  const like = (a, b) => a.length === b.length && a.every((x, i) => !x === !b[i]), kept = same && was.curves.length === G.curves.length && was.curves.every((c, k) => c.key === G.curves[k].key) && ['hidden', 'curveHidden', 'grey', 'curveGrey'].every(k => like(was[k] || [], G[k] || [])); // the same picture for a power, which counts links and what is hidden too
  if (!same) { targets.clear(); if (gestures.size) handleAll(input.cancel('replaced')); else input.push({ type: 'reset', t: performance.now() }); again = null; }
  const n = G.nodes.length, old = S.pos, pos = new Float32Array(n * 3), rest = G.pos;
  for (let i = 0; i < n; i++) { let j = was.index.get(G.nodes[i].id); if (j === undefined) { const g = was.groupOf.get(G.nodes[i].id); j = g === undefined ? undefined : was.index.get(g); } if (j === undefined) for (const a of G.adj[i]) if ((j = was.index.get(G.nodes[a.to].id)) !== undefined) break; pos.set(j === undefined || j * 3 + 2 >= old.length ? rest.subarray(i * 3, i * 3 + 3) : old.subarray(j * 3, j * 3 + 3), i * 3); }
  S.G = G; S.pos = pos; S.rest = placed(G); if (stream && !stream.done) stream = same ? { ...stream, G } : null; else stream = null;
  if (!sameList(shape, now)) { shape = now; view.setGraph({ nodes: G.nodes, curves: G.curves, pairs: G.pairs, groups: G.groups, look: room === plan ? d => ({ ...style.node(d), size: sizeOf(d), ...(d.absent ? { color: ABSENT } : null), ...(d.lone ? { ring: 'dashed' } : null) }) : d => (d.guest ? { ...style.node(d), ring: 'dashed' } : style.node(d)), caption: d => d.caption && d.kind !== 'node' ? d.caption : style.nodeCaption(d), always: style.always, round: room === plan, plain: room === plan && data.datamodel?.known?.directed === false }); }
  S.sel = Sel.prune(G, S.sel); if (S.path && (!G.index.has(S.path.from) || S.path.route?.some(id => !G.index.has(id)))) endPath();
  if (gestures.size && same) { simOld = true; for (let i = 0; i < n; i++) if (sim.pinned[i] !== G.pinned[i]) sim.pin(i, G.pinned[i]); } else { loadSim(); if (prefs.reduceMotion) S.pos.set(goalPos()); } S.moving = far(S.pos, goalPos());
  view.setPositions(S.pos); standIn(); space.measure(); if (!kept) powers.changed(G, same); /* before it paints: its masks are for the graph that was */ masksOld = true; paintState(); floors = null; if (laid && doc.layout.name === 'layers' && fits(laid)) floors = laid.floors; showFloors(); onShelves(); if (S.mode.peel) peelNow(true); touchUi();
}
/** The wearer stands in the middle of the data schema, however it is laid out. The graph stands in front of them. */
/** The patches and names behind the categories: the products on the wall, or the tiers of Layers. */
const behind = () => (room !== plan ? null : history.doc.layout.name === 'wall' ? data.datamodel?.districts || null : history.doc.layout.bands || null);
let onWall = false, wallAt = null; // where the wall stood when another picture of the model took its place
function standIn() {
  const on = room === plan, wall = on && history.doc.layout.name === 'wall', was = space.inside > 0, from = onWall; if (was && from && !wall) wallAt = space.goal(); onWall = wall; signs.show(behind(), theme === 'dark'); view.setSigns(signs.names()); if (on) { space.wide = (wall ? data.datamodel?.wide : history.doc.layout.wide) || WALL.wide; const b = history.doc.layout.bands; space.tall = b?.length ? b[0].y + b[0].h - b.at(-1).y : 46; } if (on && was) { if (wall && !from && wallAt) space.restore(wallAt, false); return; } if (on === was) return;
  const left = room !== plan ? null : was ? space.goal() : stood; space.inside = on ? WALL.radius : 0; stood = on ? null : left; stand(); view.labelBudget(captions()); pose.spin = 0; space.fit(false); if (on && left) space.restore(left, false); seenRoom = '';
}
/** Changes the room. Each keeps its selection, its place and its way back; nothing of the data schema is ever saved as the user's graph. */
let stood = null; // where the wall stood when a part of the model came in front of it
const aside = {}, leaving = () => ({ sel: S.sel, cam: { ...space.goal(), framed: space.framed }, list: walks.list, at: walks.at, lost, laid });
function enter(name, doc) {
  const to = name === 'model' ? plan : own; if (to === room && !doc) return true; if (to !== room) powers.stop('room'); handleAll(input.cancel('replaced')); ui.closeMenu(); clearTimeout(counting); summary = null;
  if (to !== room) { if (room === own) { endPath(); setPeel(null); store.flush(); } setTool('point'); aside[S.room] = leaving(); }
  if (to !== room && S.online !== false) ui.toast(''); // its action would work on the other room
  layouts++; sim.stop(); laying = false; stream = null; S.chip = null; hovers.clear(); hover = null; before = null; S.sel = Sel.EMPTY; lost = null; laid = null; walks.list = [{ sel: Sel.EMPTY, cam: null }]; walks.at = 0; const back = to !== room && to === own ? aside.graph : null; room = to; show(back, doc); if (to === own) { keep(); setTimeout(beginLesson); void firstScene(); } cue('arrive'); return true;
}
function show(back, doc = null) {
  if (back) laid = back.laid; if (doc) plan.reset(doc); else rebuild(); stream = null; S.pos.set(S.rest); S.moving = false; view.setPositions(S.pos); space.measure();
  if (back) { S.sel = Sel.prune(S.G, back.sel); walks.list = back.list; walks.at = back.at; lost = back.lost; space.restore(back.cam, false); space.framed = back.cam.framed; } else space.fit(false); masksOld = true; seenRoom = ''; touchUi(); paintStatus();
}
/** Never an empty room: the first time the graph of a source shows and holds nothing, its first scene opens. After New the card for an empty canvas comes. */
const begun = new WeakSet(); async function firstScene() {
  const to = own; if (room !== to || begun.has(to)) return; while (S.busy || ops.running) { await sleep(120); if (room !== to || own !== to) return; }
  if (begun.has(to)) return; begun.add(to); const s = scenesOf()[0]; if (s && !to.doc.nodes.size && !to.doc.hubs.size) await openScene(s.id, false);
}
/** Goes to another data source: st = its /api/status. Each source keeps its graph, its undo steps, its data schema and where the wearer stood. */
const kept = new Map();
function takeSource(st) {
  powers.stop('room');
  handleAll(input.cancel('replaced')); ui.closeMenu(); clearTimeout(counting); summary = null; ops.cancel(); const here = room === own, was = S.source, g = kept.get(st.source.id);
  if (here) { endPath(); setPeel(null); setTool('point'); keep(); store.flush(); aside.graph = leaving(); } store.park(was?.id); if (S.online !== false) ui.toast('');
  if (was) kept.set(was.id, { own, aside: aside.graph, view: { ...store.view }, scene: S.scene, queries: S.queries, schema: S.schema, model: data.datamodel, cache: data.cache });
  own = g?.own || graphHistory(); aside.graph = g?.aside || null; S.status = st; S.source = st.source; S.sources = st.sources || S.sources; S.budget = applyBudget(st.budget, VR_LIMIT, S.session); S.scene = g?.scene ?? null; S.queries = g?.queries || []; S.schema = g?.schema || null; data.datamodel = g?.model || null; data.cache = g?.cache || null; data.search = null; data.cypher = null;
  const d = g ? null : store.parked(st.source.id); if (d) { own.reset(d.doc); begun.add(own); } store.resume(g || d || {}); store.setLastSource(st.source.id);
  if (!here) { S.sel = Sel.EMPTY; useStyle(); plan.reset({ ...D.emptyDoc(), layout: { ...D.emptyDoc().layout, name: 'wall' } }); return; } // not the old model under the new name while the new one loads
 
  room = own; layouts++; sim.stop(); laying = false; stream = null; S.chip = null; hovers.clear(); hover = null; before = null; S.sel = Sel.EMPTY; lost = null; laid = null; walks.list = [{ sel: Sel.EMPTY, cam: null }]; walks.at = 0; useStyle(); show(aside.graph); if (own.doc.nodes.size) keep();
}
const finite = a => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const goalPos = () => { const p = fold?.to || stream?.pos || powers.positions(); return p?.length === S.rest.length ? p : S.rest; }, far = (a, b) => { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return true; return false; };
/** Where the nodes come to rest: as the document says, except that the nodes of a route on show stand far enough apart to be read. One that the user has moved since stays where it was put. */
function placed(G) {
  if (!S.path?.places || S.path.places.size < 2) return G.pos; const out = G.pos.slice(); for (const [id, { from, to }] of S.path.places) { const i = G.index.get(id) ?? G.index.get(G.groupOf.get(id)); if (i !== undefined && from.every((v, q) => Math.abs(v - G.pos[i * 3 + q]) < 1e-5)) out.set(to, i * 3); } return out;
}
function places() { if (gestures.size) return; const next = placed(S.G); if (!far(next, S.rest)) return; S.rest = next; loadSim(); S.moving = far(S.pos, goalPos()); space.measure(); }
function loadSim() { simOld = false; sim.load({ ...job(S.G), pos: S.rest }); }
function changed(why) { if (why !== 'reset' || S.phase === 'on') rebuild(); if (S.phase === 'on') keep(); }
const keep = () => { const h = own, source = S.source; if (room === h) store.touch(() => ({ doc: h.doc, camera: room === h ? space.camera() : aside.graph.cam && { yaw: aside.graph.cam.yaw, pitch: aside.graph.cam.pitch, scale: aside.graph.cam.scale, pos: aside.graph.cam.pos.toArray() }, source })); };
let floorsShown = null; function showFloors() { if (floors !== floorsShown) view.setFloors(floorsShown = floors, TILT); }
/** The shelves of Layers, in either room: { list, of: the shelf of each node, or -1 }, or null. */
const districtsOf = list => Int16Array.from(S.G.nodes, (_, i) => { const x = S.rest[i * 3], y = S.rest[i * 3 + 1], z = S.rest[i * 3 + 2], az = Math.atan2(x, -z) / DEG, el = Math.asin(y / (Math.hypot(x, y, z) || 1)) / DEG; return list.findIndex(b => az >= b.x && az <= b.x + b.w && el >= b.y && el <= b.y + b.h); }); // the district each type stands in
let shelves = null; function onShelves() {
  const bands = room === plan ? behind() : null, list = floors || (bands?.[0]?.head ? bands : null), n = S.G.nodes.length; view.setAreas(bands && !list ? districtsOf(bands) : null); if (fold && fold.list !== list) endFold(); if (!list) { shelves = null; unfoldNext = false; view.setShelves(null); return; }
  const of = new Int16Array(n).fill(-1); if (floors) floors.forEach((f, k) => { for (const i of f.of) of[i] = k; }); else for (let i = 0; i < n; i++) of[i] = shelfAt(bands, S.rest, i * 3); shelves = { list, of };
  if (floors) view.setShelves(of, 0, 2.4 * Math.max(...floors.map(f => f.rz))); else view.setShelves(of, SHELF.front - 0.07, SHELF.front + SHELF.lean + 0.16);
  if (unfoldNext) { unfoldNext = false; if (!prefs.reduceMotion) { fold = { list, t: 0, from: S.pos.slice(), to: S.pos.slice(), open: new Float32Array(list.length) }; foldTo(0); } }
}
/** The shelves unfold one after the other, and what stands on each comes along with it. */
let fold = null, unfoldNext = false; function foldTo(dt) {
  fold.t += dt; const { from, to, open } = fold, K = open.length, done = unfolded(K, fold.t); for (let k = 0; k < K; k++) open[k] = unfolding(k, K, fold.t);
  if (from.length === S.rest.length) for (let i = 0; i < shelves.of.length; i++) { const e = shelves.of[i] < 0 ? open[0] : open[shelves.of[i]]; if (space.inside) roundTo(from, S.rest, to, i * 3, e); else for (let q = i * 3; q < i * 3 + 3; q++) to[q] = from[q] + (S.rest[q] - from[q]) * e; }
  if (done) endFold(); else if (floors) view.foldFloors(open); else signs.unfold(open); S.moving = true;
}
/** Part of the way from a to b round the wearer: straight across would go through their head. */
function roundTo(a, b, to, i, e) { const ra = Math.hypot(a[i], a[i + 1], a[i + 2]) || 1, rb = Math.hypot(b[i], b[i + 1], b[i + 2]) || 1, mix = (x, y) => x + (y - x) * e, r = mix(ra, rb), az = mix(Math.atan2(a[i], -a[i + 2]), Math.atan2(b[i], -b[i + 2])), el = mix(Math.asin(a[i + 1] / ra), Math.asin(b[i + 1] / rb)), c = Math.cos(el) * r; to[i] = Math.sin(az) * c; to[i + 1] = Math.sin(el) * r; to[i + 2] = -Math.cos(az) * c; }
function endFold() { fold = null; view.foldFloors(null); signs.unfold(null); }
/** The shelf whose name is pointed at, or -1: it is lit, and so are the links to the others. */
let onBoard = -1; const boardAtRay = ray => (!shelves || fold ? -1 : floors ? view.pickFloor(R.set(v1.fromArray(ray.o), v2.fromArray(ray.d))) : signs.pick(ray));
function watchBoards() { let k = -1; if (shelves && !gestures.size && !powers.name && !modal()) for (const { id: src, hit } of frameIn.sources) if (hit?.on === 'empty') { /* not from hovers: a ray that never met anything is not in there */ const ray = src === MOUSE ? mouseRay : hands.slot(src)?.ray, at = ray ? boardAtRay(ray) : -1; if (at >= 0) k = at; } if (k === onBoard) return; onBoard = k; view.lightFloor(floors ? k : -1); signs.light(floors ? -1 : k); masksOld = true; }
/** Lights the links of the shelf that is pointed at, when nothing is selected. */
function lightShelf(m) { if (onBoard < 0 || !shelves || !Sel.isEmpty(S.sel) || S.path) return; const { of } = shelves, lit = Uint8Array.from(S.G.curves, c => (of[c.a] === onBoard || of[c.b] === onBoard) && c.a !== c.b ? 1 : 0); m.haloCurves = lit; m.dimCurves = lit.map(x => 1 - x); m.halo = null; m.dim = null; }
// The plates of the Layers layout. They are shown only while the nodes still stand on them, also after an undo.
function floorsOf(G, to) {
  const c = Math.cos(TILT), s = Math.sin(TILT), lean = Math.tan(TILT), rows = [], fams = new Map(style.families(G).map(f => [f.id, f])); let rx = 0, rz = 0;
  G.nodes.map((_, i) => [to[i * 3 + 1] * c + to[i * 3 + 2] * s, i]).filter(([, i]) => !G.hidden[i]).sort((a, b) => b[0] - a[0]).forEach(([y, i]) => { if (!rows.length || rows.at(-1).y - y > 0.02) rows.push({ y, of: [] }); rows.at(-1).of.push(i); rx = Math.max(rx, Math.abs(to[i * 3])); rz = Math.max(rz, Math.abs(to[i * 3 + 2] * c - to[i * 3 + 1] * s + y * lean)); });
  return rows.map(({ y, of }) => { const top = f => { const m = new Map(); for (const i of of) { const k = f(G.nodes[i]); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1])[0]; }, f = top(n => style.familyOf(n.category)), g = top(n => n.category), named = fams.get(f[0]), label = named && f[1] >= of.length * 0.5 ? named.label : g[1] >= of.length * 0.7 ? g[0] : 'Other'; return { y, of, name: label, rx: rx + 0.1, rz: rz + 0.09, label: `${label}  ${of.length}`, color: label === 'Other' ? '#8a8f98' : label === g[0] ? style.cat(label).color : SHELF_COLOR[f[0]] || named.color }; });
}
function fits(l) { const c = Math.cos(TILT), s = Math.sin(TILT); let on = 0, all = 0; for (let i = 0; i < S.G.nodes.length; i++) if (!S.G.hidden[i]) { all++; const y = S.rest[i * 3 + 1] * c + S.rest[i * 3 + 2] * s; if (l.floors.some(f => Math.abs(f.y - y) < 0.021)) on++; } return all > 0 && on >= all * 0.8; }

// ---------- layouts: what ops.js asks for ------------------------------------------------
let layouts = 0, laying = false;
async function arrange(req) {
  const mine = ++layouts; sim.stop(); if (req.after) while (performance.now() < lastTap + req.after) await sleep(30); while (gestures.size && mine === layouts) await sleep(50); if (mine !== layouts) return { ok: false }; // the graph never leaves a hand that holds it
  const G = S.G, n = G.nodes.length; if (!n) return { ok: true, pos: new Map() }; let to = null, root = null;
  if (req.only) { const fresh = Uint8Array.from(G.nodes, d => req.only.has(d.id) ? 1 : 0); if (!fresh.includes(1)) return { ok: true, pos: new Map() }; to = sim.add({ ...job(G), pos: S.rest.slice(), fresh, frozen: true }); if (!far(to, S.rest)) return { ok: true, pos: new Map() }; }
  else {
    const at = req.root == null ? -1 : G.index.get(req.root) ?? -1, tell = req.live && !growIn ? (p => { if (mine === layouts && S.G.nodes.length === n && finite(p)) { stream = { G: S.G, pos: p, done: false }; S.moving = true; } }) : null; loadSim(); laying = true; touchUi();
    try { to = await sim.layout(req.name, { root: at, orientation: req.orientation, onStep: tell }); } finally { if (mine === layouts) laying = false; touchUi(); }
    unfoldNext = !!to && req.name === 'layers' && !growIn; const plates = to && req.name === 'layers' ? floorsOf(G, to) : null; if (to && req.shape) to = req.shape(to, plates); if (!to || mine !== layouts) { if (mine === layouts) { stream = null; S.moving = true; } return { ok: false }; } if (req.root != null) root = req.root; if (plates && !req.shape) laid = { floors: plates }; // what is bent round the wearer has bands instead
  }
  if (!finite(to)) { stream = null; S.moving = true; say({ text: 'The layout found no place for every node. The graph stays as it was.', ms: 5000, error: true, cue: 'refused' }); return { ok: false }; }
  if (gestures.size) handleAll(input.cancel('replaced')); if (S.G.nodes.length === n) { stream = { G: S.G, pos: to, done: true }; S.moving = true; }
  const pos = new Map(), was = G.pos; G.nodes.forEach((d, i) => { if (req.only && !req.only.has(d.id)) return; const p = [to[i * 3], to[i * 3 + 1], to[i * 3 + 2]]; if (d.kind !== 'group') pos.set(d.id, p); else for (const id of d.members) { const m = G.doc.pos.get(id); if (m) pos.set(id, m.map((x, k) => x + p[k] - was[i * 3 + k])); } });
  setTimeout(() => { if (stream?.done) { stream = null; S.moving = true; } if (growIn) appear(); if (req.fit) space.fit(!growIn); growIn = false; }); return { ok: true, pos, root };
}
function appear() { graph.visible = true; if (prefs.reduceMotion || space.inside) return; S.pos.fill(0); S.moving = true; view.setPositions(S.pos); }

// ---------- selection --------------------------------------------------------------------
const walks = { list: [{ sel: Sel.EMPTY, cam: null }], at: 0 }; let lost = null, counting = 0;
function setSel(next, why = '') {
  next = Sel.prune(S.G, next || Sel.EMPTY); if (Sel.same(next, S.sel) && next.last?.id === S.sel.last?.id) return false; const before = S.sel; S.sel = next; masksOld = true; touchUi(); if (ui.menuLoose() && !(S.mode.menu?.target && Sel.has(S.G, next, S.mode.menu.target))) ui.closeMenu(); if (why !== 'lasso' && S.chip?.kind === 'loop') S.chip = S.mode.peel ? peelChip() : null;
  if (why === 'paint') return true; if (why !== 'walk') { const w = walks; w.list[w.at].cam = space.goal(); w.list[w.at].cam.framed = space.framed; if (!Sel.isEmpty(next) || why === 'replace') { w.list.length = w.at + 1; w.list.push({ sel: next, cam: null }); if (w.list.length > 60) w.list.shift(); w.at = w.list.length - 1; } }
  if (why !== 'restore' && Sel.isEmpty(next)) lost = before; clearTimeout(counting); const ids = [...next.nodes]; if (room === own && ids.length === 1 && S.G.badge[S.G.index.get(ids[0])] > 0) counting = setTimeout(() => { if (!ops.running) ops.neighbors(ids).then(s => { summary = { id: ids[0], s, n: history.doc.nodes.size }; }, () => {}); }, 300); // a badge pull needs them
  return true;
}
let summary = null; const summaryOf = id => summary?.id === id && summary.n === history.doc.nodes.size ? summary.s : null;
function clearSel(quiet) { const n = Sel.size(S.G, S.sel).total; if (!n) return; setSel(Sel.EMPTY); cue('clear'); if (n > 1 && !quiet) say({ text: `Cleared ${n}`, ms: 6000, action: { label: 'Restore', run: { cmd: 'select.restore' } } }); }
const indexes = ids => [...new Set([...ids].map(id => S.G.index.get(id) ?? S.G.index.get(S.G.groupOf.get(id))).filter(i => i !== undefined && !S.G.hidden[i]))];
function selIndexes() { const out = []; for (const id of S.sel.nodes) { const g = S.G.groups.find(x => x.id === id && x.open); if (g) out.push(...g.members); else out.push(id); } for (const id of S.sel.edges) { const c = S.G.curves[S.G.curveOf.get(id)]; if (c) out.push(S.G.nodes[c.a].id, S.G.nodes[c.b].id); } return indexes(out); }
let hover = null; const NOPEEL = { mask: null, curves: null };
function paintState() {
  if (masksOld) { masksOld = false; const only = powers.name && S.sel === read; M = Sel.masks(S.G, { sel: only ? Sel.EMPTY : S.sel, hover, result: only ? null : room === plan && S.sel.nodes.size ? { on: 'neighbors', roots: [...S.sel.nodes] } : history.doc.result, path: S.path?.route }); const at = S.path ? indexes(S.path.route || [S.path.from]) : null; M.path = at && Uint8Array.from(S.G.nodes, () => 0); at?.forEach(i => { M.path[i] = 1; }); M.tags = null; S.path?.paint?.(M, S.G); lightShelf(M); if (powers.name && !Sel.isEmpty(S.sel)) { const own = Sel.masks(S.G, { sel: S.sel, hover: null, result: null, path: null }); M.ownNodes = own.selNodes; M.ownCurves = own.selCurves; if (only) { M.selNodes = own.selNodes; M.selCurves = own.selCurves; } } M.selFrames = Uint8Array.from(S.G.groups, g => S.sel.nodes.has(g.id) ? 1 : 0); }
  const G = S.G, p = S.mode.peel || NOPEEL; Object.assign(shown, M, { grey: G.grey, curveGrey: G.curveGrey, hidden: G.hidden, curveHidden: VR.linksOff = G.curveHidden, pinned: G.pinned, badge: G.badge, peel: p.mask, alone: null }); shown.hover.node = hover && hover.id != null && hover.on !== 'link' && hover.on !== 'frame' ? G.index.get(hover.id) ?? -1 : -1; shown.hover.curve = hover?.on === 'link' ? G.curveIndex.get(hover.id) ?? -1 : -1; shown.hover.frame = hover?.on === 'frame' ? G.groups.findIndex(g => g.id === hover.id) : -1; powers.paint(shown); if (powers.name && !Sel.isEmpty(S.sel)) { shown.selNodes ||= M.ownNodes; shown.selCurves ||= M.ownCurves; } view.setState(shown); signs.away(!!shown.alone);
}
const shown = { hover: { node: -1, curve: -1, frame: -1 } };

// ---------- operations ---------------------------------------------------------------------
const ops = createOps({
  history, api, G: () => S.G, sel: () => S.sel, setSel, budget: () => S.budget, source: () => S.source, prefs: () => prefs, get style() { return style; }, store, arrange, busy: setBusy, looking: id => { S.looking = id; touchUi(); }, say, words,
  frame({ do: what, ids }) { space.measure(); if (what === 'fit') space.fit(true, true); else if (what === 'locate') space.locate(ids ? indexes(ids) : selIndexes()); else if (what === 'centre') space.centre(indexes(ids || [])); },
  ask(name, args) { if (!ui.panel(name)) { refuse(NOT_YET); return Promise.resolve(null); } handleAll(input.cancel('replaced')); const p = ui.ask(name, args); touchUi(); return p.finally(touchUi); },
  viewCentre() { const r = space.room(); v1.set((r.l + r.r) / 2, (r.t + r.b) / 2, -1).normalize().multiplyScalar(Math.max(0.8, pose.pos.length())); v1.applyAxisAngle(v2.set(1, 0, 0), -r.g); return local(rig.localToWorld(v1), v2).toArray(); },
});
async function openScene(id, undoable = true) {
  const sc = scenesOf().find(s => s.id === id); if (!sc) return false; if (ops.running || S.busy) return refuse(BUSY); const from = S.source; setBusy('Loading…'); let r; try { r = sc.query ? await wizScene(sc) : await api('/api/cypher', { query: sc.cypher, limit: 1000 }, { ms: 70000 }); } catch (e) { refuse(redact(e?.message || String(e))); return false; } finally { setBusy(null); } if (from !== S.source) return false;
  if (!r.nodes?.length) { refuse(`${sc.query ? S.source.label : 'This database'} has no data for "${sc.label}".`); return false; } const m = D.merge(D.emptyDoc(), r, { budget: S.budget, source: from.kind }); let doc = m.doc; const wanted = params.get('layout'); doc = D.setLayout(doc, { name: LAYOUTS.includes(wanted) ? wanted : history.doc.layout.name });
  growIn = true; graph.visible = false; S.scene = id; endPath(); setTool('point'); try { await ops.replace(doc, { undoable, label: `opening ${sc.label}`, arrange: true }); } finally { graph.visible = true; growIn = false; } if (r.truncated || m.trimmed) say({ text: 'Showing part of this scene', ms: 4000 }); return true;
}
/** What a saved Wiz query finds, and what that links to. A hop that fails leaves what is there. */
async function wizScene(sc) {
  if (!S.queries.length) S.queries = await readQueries(); const q = S.queries.find(x => x.id?.endsWith(`:${sc.query}`)); if (!q) throw new Error('This source does not have the query of this scene.');
  const nodes = new Map(), edges = new Map(), asked = new Set(); let truncated = false; const add = r => { for (const n of r.nodes || []) if (!nodes.has(n.id)) nodes.set(n.id, n); for (const e of r.edges || []) edges.set(e.id, e); truncated ||= !!(r.truncated || r.more); };
  const near = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(S.status?.endpoint || ''), pair = e => [e.source, e.target].sort().join('\n'); // the sample answers at once, so it shows more; a tenant is asked for little
  add(await api('/api/graphql', { document: q.graphql, variables: q.variables, limit: 200 }, { ms: 70000 })); for (const most of near ? [20, 20, 20] : sc.hops) { const ids = [...nodes.keys()].filter(id => !asked.has(id)).slice(0, most); if (!ids.length) break; ids.forEach(id => asked.add(id)); try { add(await api('/api/expand', { ids, visible: [...nodes.keys()], limit: 100 }, { ms: 70000 })); } catch (e) { truncated = true; console.info('wiz scene:', e.message); break; } }
  if (near) for (let ids = [...nodes.keys()], i = 0; i < ids.length; i += 8) { const r = await api('/api/edges-between', { ids: [...ids.slice(i, i + 8), ...ids.slice(0, i), ...ids.slice(i + 8)] }, { ms: 30000 }).catch(() => null); if (!r) break; const has = new Set([...edges.values()].map(pair)); for (const e of r.edges || []) if (!has.has(pair(e))) edges.set(e.id, e); }
  return { nodes: [...nodes.values()], edges: [...edges.values()], truncated };
}
const readQueries = () => api('/api/queries').then(q => (Array.isArray(q) ? q : q.queries || []), () => []);
function step(got, word) { if (!got) return refuse(word === 'Undid' ? 'Nothing to undo' : 'Nothing to redo'); const s = got.sel && !Sel.isEmpty(got.sel) ? got.sel : S.sel; setSel(s, 'restore'); if (S.path?.route) void table['path.reframe']({}); else space.settle([], {}); cue(word === 'Undid' ? 'undo' : 'redo'); say(`${word}: ${got.steps > 1 ? plural(got.steps, 'step') : got.label}`); return true; }
const mayStep = () => ops.running || S.busy && !laying && !S.looking ? refuse(BUSY) : [...gestures.values()].some(g => EDITING.has(g.verb)) ? refuse('Let go of the node first') : true;
/** Ends a layout that is on its way. */
function halt() { if (fold) endFold(); layouts++; sim.stop(); laying = false; stream = null; }
function jump(n) { if (!mayStep()) return false; halt(); return step(history.jump(n), n < 0 ? 'Undid' : 'Redid'); }
function walk(by) {
  const w = walks; w.list[w.at].cam = space.goal(); w.list[w.at].cam.framed = space.framed;
  for (let k = w.at + by; k >= 0 && k < w.list.length; k += by) { const e = w.list[k], sel = Sel.prune(S.G, e.sel); if (Sel.isEmpty(sel) && k || Sel.same(sel, S.sel)) continue; w.at = k; setSel(sel, 'walk'); if (e.cam) space.restore(e.cam); else space.settle(selIndexes(), { face: true, refit: false }); cue('select'); return true; } return refuse(by < 0 ? 'Nothing to go back to' : 'Nothing further');
}
const followAt = [0, 0, 0], whereId = id => { const i = S.G.index.get(id); return i === undefined ? null : worldOf(i, v4).toArray(followAt); }; // for the line of an empty path slot, each frame
const nameOf = id => { const n = S.G.nodes[S.G.index.get(id)] || S.G.doc.nodes.get(id); return n ? n.kind === 'group' || n.kind === 'hub' ? n.caption || n.category : style.nodeCaption(n) : S.G.groups.find(g => g.id === id)?.caption || 'a node'; };

// ---------- commands: the only dispatcher (interfaces.md 10.3) -------------------------------
const pick = f => a => { setSel(f(S.G, S.sel, a)); cue('select'); return true; }, idsOf = a => a.ids || [...S.sel.nodes], EARLY = new Set(['help', 'help.coach', 'search', 'panel.close', 'cache.refresh', 'theme', 'exit', 'close', 'pref', 'prefs.made', 'panels.back']);
/** While a power runs in the data schema nothing under it changes: it leaves the wall as it was. */
const stays = () => room === plan && !!powers.name;
const table = {
  undo: () => powers.undo() || (stays() ? refuse('This power has nothing to undo') : jump(-1)), redo: () => powers.redo() || (stays() ? refuse('This power has nothing to redo') : jump(1)), 'history.jump': a => jump(a.steps),
  'select.only': a => { const n = a.nodes?.[0], e = a.edges?.[0]; setSel(Sel.only(a, n != null ? { kind: 'node', id: n } : e != null ? { kind: 'edge', id: e } : null)); cue('select'); }, 'select.add': pick((G, s, a) => Sel.add(s, a)), 'select.toggle': a => { const on = !Sel.has(S.G, S.sel, a.target); setSel(Sel.toggle(S.G, S.sel, a.target)); cue(on ? 'toggle-on' : 'toggle-off'); }, 'select.grow': pick((G, s, a) => Sel.grow(G, s, a.target)),
  'select.all': pick(Sel.all), 'select.addAll': pick(Sel.addAll), 'select.leaf': pick(Sel.leaf), 'select.isolated': pick(Sel.isolated), 'select.invert': pick(Sel.invert), 'select.ends': pick(Sel.ends), 'select.clear': () => clearSel(), 'select.restore': () => { if (lost) setSel(lost, 'restore'); },
  'select.category': pick((G, s, a) => Sel.byCategory(G, a.name)), 'select.type': pick((G, s, a) => Sel.byType(G, a.name)), 'select.family': pick((G, s, a) => Sel.byFamily(G, a.name, style.familyOf)), 'select.value': pick((G, s, a) => Sel.byValue(G, a.category, a.prop, a.value)), 'select.neighbors': pick((G, s, a) => Sel.neighbors(G, a.ids?.some(id => !s.nodes.has(id)) ? Sel.add(s, { nodes: a.ids }) : s, a.category)),
  async goto({ id, kind = 'node' }) {
    const ends = kind === 'edge' ? S.doc.raw.get(id) : null, at = kind === 'edge' ? ends && [ends.source, ends.target] : [id]; if (!at) return refuse('That is not on the canvas'); for (const x of at) { const g = S.G.groups.find(q => !q.open && q.members.includes(x)); if (g) await ops.toggleGroup(g.id); }
    if (!setSel(Sel.only(kind === 'edge' ? { edges: [id] } : { nodes: [id] }, { kind, id })) && Sel.isEmpty(S.sel)) return refuse('That node is hidden. Show hidden brings it back.'); space.settle(indexes(at), { face: true, refit: false }); cue('select');
  },
  'expand.default': a => ops.expandDefault(a.id), 'expand.selection': () => ops.expandSelection(), 'expand.branch': a => ops.expandBranch(a.ids, a.category), 'expand.more': a => ops.selective(a.ids, a.category),
  'hub.load': a => ops.loadHub(a.id, { n: a.n }), 'hub.filter': a => ops.filterHub(a.id), 'hub.collapse': a => ops.collapseHub(a.id), 'group.toggle': a => ops.toggleGroup(a.id), 'groups.all': a => ops.setAllGroups(a.open), 'group.rule': a => ops.setRule(a.rule), edgegroup: a => ops.setEdgeGroup(a.type, a.on),
  'rule.add': a => { const { rule, saved } = store.addRule(a); if (!saved.ok) say({ text: saved.message, error: true }); return ops.setRule(rule); }, 'rule.delete': a => { store.removeRule(a.id); return S.doc.rule?.id === a.id ? ops.setRule(null) : true; },
  remove: a => ops.remove(a.items), 'remove.filtered': () => ops.removeFiltered(), pin: a => ops.pin(a.ids, a.on), hide: a => ops.hide(idsOf(a)), 'show.hidden': () => ops.showHidden(), copy: () => ops.copy(), paste: () => ops.paste(),
  'filter.category': a => ops.setFilter('category', a), 'filter.type': a => ops.setFilter('type', a), 'filter.family': a => ops.setFilter('family', a), 'filter.value': a => ops.setFilter('value', a), 'filter.range': a => ops.setFilter('range', a), 'filter.reset': () => ops.resetFilters(),
  'layout.set': a => ops.setLayout(a), 'layout.pick': a => ops.pickLayout(a), 'layout.root': a => ops.setRoot(a.id), 'layout.run': () => ops.runLayout(), 'layout.refresh': () => ops.refreshLayout(), 'focus.toggle': () => ops.toggleFocus(), 'focus.neighbors': a => ops.focusNeighbors(a.ids),
  'search.pick': a => ops.searchPick(a.kind, a.item), 'search.addMany': a => ops.searchAdd(a.kind, a.items), 'query.run': a => { const q = S.queries.find(x => x.id === a.id); return !q ? refuse('Not found') : (q.kind === 'graphql' || q.graphql) && !GATE.graphql.ok ? refuse(GATE.graphql.reason) : ops.runQuery(q); }, 'cypher.add': a => ops.runQuery({ id: 'typed', name: 'Cypher', kind: 'cypher', cypher: a.text }), 'cypher.preview': async a => { data.cypher = { busy: true }; touchUi(); data.cypher = await ops.preview(a.text); touchUi(); },
  'cypher.open': a => ui.open('cypher', a), 'query.export': () => {
    const list = store.exportQueries(S.queries), label = String(S.source?.label || 'queries').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'queries'; if (!list.length) return refuse('There are no queries of your own to export');
    store.addExport({ name: `${label}-queries.json`, type: 'application/json', data: JSON.stringify(list, null, 2) + '\n' }); say(`Exported ${list.length} quer${list.length === 1 ? 'y' : 'ies'}. The file waits on the page outside VR.`);
  },
  async 'view.new'() { if (!mayStep()) return false; store.flush(); await ops.replace(D.setLayout(D.emptyDoc(), { name: S.doc.layout.name, orientation: S.doc.layout.orientation })); store.newView(S.source?.id); endPath(); S.scene = null; setTool('point'); lost = null; space.fit(false); },
  'view.save': a => saveView(a), 'view.saveAs': a => a.title ? saveView({ ...a, asNew: true }) : refuse(NOT_YET), 'view.autosave': () => { store.setAutosave(!store.view.autosave); say(store.view.autosave ? 'Auto-save is on' : 'Auto-save is off'); }, 'view.delete': a => { const r = store.removeView(a.id); say(r.ok ? 'Deleted' : { text: r.message, error: true }); },
  async 'view.open'(a) { if (!a.id) return ui.panel('views') ? ui.open('views') : refuse(NOT_YET); if (!mayStep()) return false; const of = store.sourceOf(a.id); if (of && of !== S.source?.id && S.sources.some(s => s.id === of) && !await run({ cmd: 'source.switch', args: { id: of, bare: true } })) return false; const r = store.open(a.id); if (!r.ok) return refuse(r.message); endPath(); await ops.replace(r.doc, { camera: r.camera }); space.measure(); space.restore(r.camera, false); S.scene = null; say(`Opened ${r.meta.title}`); },
  'scene.open': a => openScene(a.id).catch(e => refuse(e.message)), 'style.changed': () => { store.saveStyles(style.record()); rebuild(); }, 'style.reset': () => { style.reset(); store.dropStyles(); rebuild(); }, 'clip.text': a => { store.setText(a.text); say(a.ok || 'Copied'); }, 'link.save': a => { const r = store.addLink(a.url, a.label); say(r.ok ? 'Saved. The link is on the page outside VR.' : { text: r.message, error: true }); },
  panel(a) { if (!ui.panel(a.name)) return refuse(NOT_YET); panelOpen = ui.toggle(a.name, a.at) ? a.name : null; }, 'panel.close': a => { ui.blur(); ui.close(a.name); }, dialog(a) { if (!ui.panel(a.name)) return refuse(NOT_YET); void ui.ask(a.name, a.args || {}).then(touchUi); },
  tool: a => setTool(S.mode.tool === a.name && a.name !== 'point' ? 'point' : a.name), peel: a => setPeel(a.depth), 'loop.other': () => loop('other'), 'loop.add': () => loop('add'), 'brush.size': a => sizeBrush(a.by), 'pull.amount': a => { for (const g of gestures.values()) if (g.pull) { g.amount = g.pull.amount(a.by); chipPull(g); } },
  /** Settings as they came. Which hand is the main one stays: that is the wearer, not a taste. */
  async 'prefs.made'() { if (!await ui.ask('confirm', { title: 'Put everything back?', text: 'All settings go back to how they came: comfort, panels, look, sound and shortcuts. Your main hand stays.', ok: 'Put back', cancel: 'Keep' })) return false; for (const [k, v] of Object.entries(store.madePrefs())) store.setPref(k, v); if (theme !== 'dark') setTheme('dark'); ui.panelsBack(); usePrefs('made'); say({ text: 'All settings are as they came', cue: 'arrive' }); },
  close: (a, ctx) => closeOne(ctx), fit: () => { space.fit(true, true); }, locate: () => locate(false), zoom: a => powers.on?.wheel ? powers.on.wheel(a.by) : space.zoom(a.by, null, true), centre: a => space.centre(indexes(a.ids)), bring: a => space.centre(indexes([a.id]), 0.62), walk: a => walk(a.by), minimap: () => setPref('minimap', !prefs.minimap),
  theme: () => setTheme(theme === 'dark' ? 'light' : 'dark'), help: () => { void ui.ask('help', {}).then(touchUi); }, async 'help.coach'(a) { if (a.do === 'start') { ui.close('landing'); if (!S.G.nodes.length && !await openScene(scenesOf()[0]?.id)) return false; } coach.run(a.do); } , commands: () => openFinder('commands'), search: () => openFinder('search'), pref: a => setPref(a.key, a.value === undefined ? !prefs[a.key] : a.value), 'panels.back': () => { ui.panelsBack(); },
  'budget.set': a => { S.session = a; S.budget = applyBudget(S.status?.budget, VR_LIMIT, a); say('Used until this page closes'); }, exit: () => { const s = renderer.xr.getSession(); if (s) s.end(); else if (xrOk) enterVR(); else location.href = '/'; },
};
/** What the commands of a panel file get besides their arguments. capture(f): the next presses on nodes go to f(id) until capture(null); f may return false to let one pass. */
const app = { setPref: (k, x) => setPref(k, x), cue: (name, i, more) => cue(name, i, more), powers, exit, get carry() { return carry; }, /** What stands in the room besides the graph and the panels, in both rooms: { id, group, radius, press(i), menu(i), frame(dt), hot, hide }. */ things: [], /** What the wearer sees now, twice: { graph, all }, as canvases. through: a window in the world, then { frame, graph }, what is seen through it and the whole. */ shoot: (through = null) => shooting ||= new Promise((done, fail) => { snapped = { done, fail, through, wait: 2, got: {}, todo: through ? ['frame', 'graph'] : ['graph', 'all'] }; }).finally(() => { shooting = snapped = null; }), /** Shows what the controls do for a while. */ showControls: ms => { labels.flash(undefined, ms); }, inVr: () => !flat(), takeSource, firstScene, begin: () => begun.add(own), readQueries, rebuild: () => rebuild(), /** Lets a route into the picture that is not on the canvas, or sends it away again. */ guests: g => { if (g === guests) return; guests = g; rebuild(); }, /** Makes the names of the districts ready before the wall is shown, so no frame waits for them. */ warm: list => { signs.show(list, theme === 'dark'); signs.group.visible = room === plan && plan.doc.layout.name === 'wall'; return Promise.race([renderer.compileAsync(signs.group, camera, scene).catch(() => {}), sleep(1500)]); }, S, data, api, ops, store, history, space, ui, run: (c, ctx) => run(c, ctx), say, refuse, setSel, touch: () => touchUi(), setBusy, gate: GATE, indexes, nameOf, get style() { return style; }, get view() { return view; }, get sim() { return sim; }, get head() { return head; }, useStyle: () => useStyle(), redraw() { masksOld = true; touchUi(); }, places: () => places(), halt: () => halt(), capture(f) { capture = f; }, get captured() { return !!capture; }, enter, arrange, /** Puts what arrange() found into the step it belongs to. */ positions: (token, pos, layout = null) => { const put = d => { const x = D.setPositions(d, pos); return layout ? { ...x, layout: { ...x.layout, ...layout } } : x; }, d = plan.doc; if (!token || !plan.amend(token, put)) plan.commit(put(d), 'moving', S.sel); } };
let capture = null;
/** Every way out of a path: its panel, its line and its claim on the next press go together. */
function endPath() { if (S.path || capture) table['path.end']({}); S.path = null; places(); capture = null; view.setStroke(null); masksOld = true; touchUi(); }
for (const d of PANELS) for (const [name, f] of Object.entries(d.commands || {})) table[name] = (a, ctx) => f(a, app, ctx); for (const d of PANELS) d.start?.(app);
const REFUSED = { 'query.edit': 'saveQuery', 'query.duplicate': 'saveQuery', 'query.delete': 'saveQuery', 'query.import': 'importQuery', 'query.restore': 'saveQuery', 'source.switch': 'source', 'cache.refresh': 'cacheRefresh', 'cache.clear': 'cacheRefresh' }, WITH_ID = new Set(['view.open', 'view.saveAs']);
const GROWS = new Set(['expand.default', 'expand.selection', 'expand.branch', 'expand.more', 'hub.load', 'group.toggle']), ENDS_ADD = new Set(['model.expand', 'model.remove', ...GROWS, 'remove', 'pin', 'hide', 'copy', 'paste', 'path.find', 'path.from', 'focus.neighbors', 'nodes.group']); // what one does with a set of nodes: the Add tool has served then
/** The room of the data schema: what a command of the graph means there, and which ones mean the same. Everything else is refused, so nothing of the graph can change unseen. */
const IN_MODEL = { 'expand.default': a => ({ cmd: 'model.expand', args: { ids: [a.id] } }), 'expand.selection': () => ({ cmd: 'model.expand' }), search: () => ({ cmd: 'model.find' }), commands: () => ({ cmd: 'model.find' }), remove: a => ({ cmd: 'model.remove', args: { ids: a.items?.nodes || [...S.sel.nodes] } }) };
const MODEL_TOO = new Set(['undo', 'redo', 'history.jump', 'select.only', 'select.add', 'select.toggle', 'select.grow', 'select.all', 'select.addAll', 'select.ends', 'select.clear', 'select.restore', 'select.neighbors', 'pin', 'tool', 'close', 'fit', 'locate', 'zoom', 'centre', 'bring', 'walk', 'theme', 'help', 'exit', 'pref', 'prefs.made', 'panels.back', 'panel.close', 'cache.refresh', 'source.switch', 'loop.other', 'loop.add', 'shot.take', 'shot.save', 'power', 'power.key', 'discipline', 'discipline.more', 'discipline.pin', 'pocket.take', 'pocket.path', 'pocket.empty']);
const OF_SEL = new Set(['expand.selection', 'remove', 'copy', 'hide', 'pin']);
/** True for a command about something that a power shows and that is not on the canvas. */
function onGuest(cmd, a) { const n = [a.id, a.from, a.to, a.root, ...(a.ids || []), ...(a.items?.nodes || [])], e = [...(a.items?.edges || [])]; if (OF_SEL.has(cmd) && !a.id && !a.ids && !a.items) { n.push(...S.sel.nodes); e.push(...S.sel.edges); } return n.some(id => S.G.doc.nodes.get(id)?.guest) || e.some(id => S.G.doc.raw.has(id) && !history.doc.raw.has(id)); }
/** Runs a command. Gives true when it was known and allowed, after it is done. */
async function run(c, ctx = {}) {
  if (!c?.cmd) return false; if (ctx.src != null) lastSrc = ctx.src; const f = table[c.cmd], a = c.args || {}, name = a.name; VR.ran.push(c.cmd); if (VR.ran.length > 200) VR.ran.shift(); touchUi();
  if (room === plan) { if (powers.name && /^model\.(?!shown|layouts|areas|find)/.test(c.cmd)) { const had = S.sel; powers.renew('other'); if (!Sel.isEmpty(had)) setSel(had, 'restore'); } /* it changes the wall, which stands in its place again first. It is about what is selected now */ const other = IN_MODEL[c.cmd]; if (other) return run(other(a), ctx); if (!/^model\./.test(c.cmd) && !MODEL_TOO.has(c.cmd) && !(c.cmd === 'dialog' && ['model-about', 'settings', 'powers'].includes(name))) { say({ text: 'That works on your graph', ms: 5000, cue: 'refused', src: ctx.src, action: { label: 'Back to your graph', run: { cmd: 'model.close' } } }); return false; } }
  if (guests && !/^(select|centre|bring|power)/.test(c.cmd) && onGuest(c.cmd, a)) return refuse('It is not on your canvas. Press Keep as path first', ctx);
  if (Object.hasOwn(REFUSED, c.cmd) && !GATE[REFUSED[c.cmd]].ok) return refuse(GATE[REFUSED[c.cmd]].reason);
  if (!f || MISSING.has(c.cmd) && !(WITH_ID.has(c.cmd) && (a.id || a.title)) || name && MISSING.has(`${c.cmd}/${name}`)) return refuse(NOT_YET);
  if (!S.ready && !EARLY.has(c.cmd) && !(c.cmd === 'dialog' && ['budget', 'diagnostics', 'connection', 'settings', 'confirm'].includes(name))) return refuse('Initializing…');
  const via = /^menu/.test(ctx.panel || '') ? 'menu' : ctx.panel === 'strip' ? 'strip' : ctx.panel ? 'panel' : null, tip = via && hints.used(c, { via, kind: ctx.kind || data.kind });
  try { const r = await f(a, ctx), ok = r !== false && r?.ok !== false; touchUi(); if (ok) { if (S.mode.tool === 'add' && ENDS_ADD.has(c.cmd)) setTool('point'); if (GROWS.has(c.cmd) && S.path?.route) void table['path.reframe']({}); } learn({ cmd: c.cmd, args: a, ok, count: S.sel.nodes.size }); if (tip) setTimeout(() => say({ text: tip, ms: 5000 }), 2300); return r !== false; } catch (e) { console.warn('vr:', e.message); say({ text: redact(e.message), ms: 4000, error: true, cue: 'refused' }); return false; }
}
VR.ran = [];
function learn(x) { if (room === own && coach.active && coach.saw(x)) { cue('arrive'); touchUi(); } }
function saveView({ title, asNew = false }) { const r = store.save({ doc: history.doc, camera: space.camera(), source: S.source }, { title, asNew }); say(r.ok ? { text: `Saved as ${store.view.title}`, cue: 'arrive' } : { text: r.message, error: true, ms: 5000 }); return r.ok; }
function setTheme(t) { theme = t; if (signs.group.visible) { signs.show(behind(), t === 'dark'); view.setSigns(signs.names()); } try { localStorage.setItem('gx:vr:theme', t); } catch { /* storage is off */ } view.setTheme(t); ui.setTheme(t); labels.setTheme(t); wheel.setTheme(t); wear.setTheme(t); document.body.classList.toggle('light', t === 'light'); touchUi(); }
function setPref(key, value) { const r = store.setPref(key, value); if (!r.ok) say({ text: r.message, error: true }); usePrefs(key); }
function usePrefs(key) { prefs = store.prefs(); input.setMain(prefs.mainHand); input.setSingle(prefs.single); input.setHold(prefs.holdMs); feedback.set({ sound: prefs.sound, haptics: prefs.haptics, volume: prefs.volume }); if (key === 'volume') cue('notch'); view.labelSize(prefs.labelSize); place(); if (key === 'hideFiltered' || key === 'made') rebuild(); if (key === 'start' || key === 'made') { space.framed = true; space.fit(); } touchUi(); }
function place() { const bare = hands.bare && !flat(); data.kind = flat() ? 'mouse' : bare ? 'hand' : 'controller'; ui.arrange({ stage, low: flat() ? false : prefs.low ?? true, mirror: prefs.mirror, hands: bare, still: prefs.reduceMotion, tune: { up: prefs.panelHeight, size: prefs.panelSize, dist: prefs.panelDist, see: prefs.panelSee } }); }
function openFinder(name) { handleAll(input.cancel('replaced')); ui.closeMenu(); ui.open(name); if (name === 'search' || flat()) ui.focus(name, 'q'); touchUi(); }
let before = null; function locate(back) { if (back && before) { space.restore(before); before = null; return; } before = space.goal(); before.framed = space.framed; const at = selIndexes(); if (at.length) space.locate(at); else space.fit(true, true); }

// ---------- menus --------------------------------------------------------------------------
/** With a tap: the rows of the 2D menu and the way to Path. The rest of "In VR" is on the menu button, so this one stays narrow. */
function menuRows(kind, target, short) { const all = menu(kind, menuEnv(), target || undefined), cut = short ? all.findIndex(q => q.label === 'In VR') : -1; return cut < 0 ? all : [...all.slice(0, cut), ...all.slice(cut).filter(q => q.id === 'path' || q.id === 'pocket' && !q.disabled && (frameIn.sources.length < 2 || q.run.cmd === 'pocket.empty'))]; }
function openMenu(kind, target, at, ray, more) { S.mode.menu = { kind, target, items: null }; const title = target && kind !== 'hub' ? kind === 'edge' ? S.G.curves[S.G.curveIndex.get(target.id)]?.type : S.sel.nodes.size > 1 ? `${S.sel.nodes.size} nodes` : nameOf(target.id) : null; ui.openMenu({ items: menuRows(kind, target, more?.loose), title, at, ray, kind, ...more }); touchUi(); }
/** The second press of two that comes along the same ray, onto a panel that the first one brought there, belongs to what the first one hit. */
let first = null; const underIt = i => first?.src === i.src && performance.now() - first.t < 650 && v1.fromArray(rayOf(i.src)).angleTo(v2.fromArray(first.d)) < 1.5 * DEG;
/** A press that comes without moving the ray after a menu opened was meant for what stood there before. */
let menuRay = null; const menuFresh = i => /^menu/.test(i.hit.panel || '') && menuRay?.src === i.src && performance.now() - menuRay.t < 900 && v1.fromArray(rayOf(i.src)).angleTo(v2.fromArray(menuRay.d)) < 1.5 * DEG;
function menuAt(hit, i, withTap = false) { // withTap: it came with the tap that selected the node, with Expand open, as a right click and Expand do on the 2D page
  const t = hit.on === 'badge' ? { ...hit, on: 'node' } : hit; if (['node', 'frame', 'link'].includes(t.on)) { if (!Sel.has(S.G, S.sel, t)) setSel(Sel.toggle(S.G, Sel.EMPTY, t)); } const kind = t.on === 'link' ? 'edge' : t.on === 'frame' ? 'group' : t.on === 'node' ? t.kind : 'background';
  if (!withTap) cue('menu', i); menuRay = i?.src == null || i.src === MOUSE ? null : { src: i.src, d: [...rayOf(i.src)], t: performance.now() }; if (!withTap) learn({ menu: kind }); openMenu(kind, t.id == null ? null : { id: t.id, ids: t.ids, on: t.on, kind: t.kind }, hit.on === 'empty' ? null : hit.point, i?.src === MOUSE ? mouseRay : hands.slot(i?.src)?.ray, withTap ? { sub: room === own ? 'expand' : null, loose: true } : undefined);
}
async function countNeighbors(load, path) { let s = null; try { s = await ops.neighbors(load.ids); if (load.ids.length === 1) summary = { id: load.ids[0], s, n: history.doc.nodes.size }; } catch { /* the list then offers all neighbors without a count */ } ui.setSub(path, expandItems(load.ids, s, menuEnv())); }
/** Close, one step: menu, typing, dialog, the panel pointed at, tool or path, peel, selection. A running press is ended by input.js. */
function closeOne(ctx) {
  const p = ctx?.hit?.on === 'panel' && !powers.name && !['strip', 'top', 'zoom', 'toolbar'].includes(ctx.hit.panel) ? ui.panel(ctx.hit.panel) : null, did = ui.closeOne(p); if (did) { if (did === panelOpen) panelOpen = null; cue('clear'); touchUi(); return true; } if (panelOpen && room === own && !powers.name) { ui.close(panelOpen); panelOpen = null; cue('clear'); return true; }
  if (powers.name || powers.forget()) { powers.stop(); cue('clear'); return true; }
  if (S.mode.tool !== 'point') { setTool('point'); cue('clear'); return true; } if (S.path) { endPath(); cue('clear'); return true; } if (S.mode.peel) { setPeel(null); cue('clear'); return true; } if (S.chip) { S.chip = null; touchUi(); } if (!Sel.isEmpty(S.sel)) { clearSel(); return true; } return true;
}

// ---------- what a ray meets -----------------------------------------------------------------
const EMPTY = Object.freeze({ on: 'empty', key: 'empty', id: null, ids: Object.freeze([]), kind: null, panel: null, control: null, drag: 'none', off: false, dist: 0, point: Object.freeze([0, 0, 0]) });
/* targets: one object for each thing, so pointing makes little garbage */ const targets = new Map(), rays = [{}, {}, {}, {}]; let again = null, lastTap = -1e9, tappedAt = null; // tappedAt: which way the ray pointed when it last pressed something of the graph
const holdsStill = src => { const d = tappedAt && rayOf(src); return !!d && d[0] * tappedAt[0] + d[1] * tappedAt[1] + d[2] * tappedAt[2] > Math.cos(1.5 * DEG); };
function targetOf(on, id, kind = null, ids = EMPTY.ids) { const key = `${on}/${id}`; let t = targets.get(key); if (!t) targets.set(key, t = { on, key, id, ids, kind, panel: null, control: null, drag: 'none', off: false }); return t; }
const hitAt = (t, dist, ray) => ({ on: t.on, key: t.key, id: t.id, ids: t.ids, kind: t.kind, panel: t.panel, control: t.control, drag: t.drag, off: t.off, out: t.out, loose: t.on === 'node' && space.inside > 0 && canPull(t.id), dist, point: [ray.o[0] + ray.d[0] * dist, ray.o[1] + ray.d[1] * dist, ray.o[2] + ray.d[2] * dist] });
/** On the wall a press takes hold of all of it. A category that is selected, or that stands in front of it already, comes alone. */
const canPull = id => S.sel.nodes.has(id) || space.isOut(S.G.index.get(id) ?? 0);
const modal = () => !!ui.dialog() || !!ui.typing() || data.finding, /** Something waits for an answer. A window that only offers something leaves the wrists alone, as it does the bars. */ asks = () => !!ui.dialog() && !ui.offers() || !!ui.typing() || data.finding;
function hit(ray, aim, slot = 3) {
  const h = ui.group.visible ? ui.hit(ray, rays[slot], slot === carry.slot ? ui.panel('wrist') : slot === wear.slot ? ui.panel('kit') : null) : null, panel = () => { const t = ui.target(h); return hitAt(t, h.dist, ray); }; if (h && (h.panel.base.over || h.panel.name === 'power' || modal())) return panel(); /* the keys of a power can always be reached, also through what it holds in front of them */ if (!graph.visible || modal() || !live()) return h ? panel() : EMPTY;
  R.origin.fromArray(ray.o); R.direction.fromArray(ray.d); const thing = app.things.length ? thingAt(ray, h ? h.dist : Infinity, aim.node) : null; if (thing) return thing; const G = S.G, near = again && performance.now() < again.until && v1.copy(R.direction).angleTo(v2.fromArray(again.d)) < 2.5 * DEG ? again.hit : null;
  const held = aim.stickyKey?.startsWith('node/') ? G.index.get(aim.stickyKey.slice(5)) ?? -1 : -1; let i = view.pickNode(R, h ? 1e-4 : aim.node, window.__emulate && !aim.peek ? -1 : held);
  if (aim.peek && held >= 0 && i !== held && i < 0) { worldOf(held, v1).sub(R.origin); if (v1.angleTo(R.direction) < 1 * DEG + Math.atan2(view.radius(held) * pose.scale, v1.length())) i = held; }
  const dist = i >= 0 ? worldOf(i, v1).distanceTo(R.origin) : 0; if (h && !(i >= 0 && dist < h.dist)) return panel();
  if (!h && S.mode.tool === 'point' && room === own) { const b = view.pickBadge(R, aim.badge); if (b >= 0 && G.nodes[b].kind === 'node') { view.badgePoint(b, v3).sub(R.origin); const off = v3.angleTo(R.direction); if (near?.id !== G.nodes[b].id && (i < 0 || i === b && off < v1.sub(R.origin).angleTo(R.direction) || i !== b && off < Math.atan(view.radius(b) * pose.scale * 0.42 / v3.length()))) return hitAt(targetOf('badge', G.nodes[b].id, 'node'), v3.length(), ray); } }
  if (i >= 0) return hitAt(targetOf('node', G.nodes[i].id, G.nodes[i].kind), dist, ray); if (near && G.index.has(near.id)) return hitAt(near, near.dist, ray); // the second half of a double tap may slip a little
  if (shelves && boardAtRay(ray) >= 0) return EMPTY; // the board of a shelf is solid: no link behind it is meant
  const k = view.pickLink(R, aim.link); if (k >= 0) return hitAt(targetOf('link', G.curves[k].key, null, G.curves[k].ids), view.lastT, ray); const f = view.pickFrame(R, aim.link); if (f >= 0) return hitAt(targetOf('frame', G.groups[f].id, 'group'), view.lastT, ray);
  if (handle.visible) { handle.getWorldPosition(v1).sub(R.origin); const t = v1.dot(R.direction), q = v2.copy(R.direction).multiplyScalar(t).sub(v1); if (t > 0 && Math.abs(q.y) < Math.max(0.02, t * 1.5 * DEG) && Math.hypot(q.x, q.z) < 0.1 + t * DEG) return hitAt(targetOf('handle', 'graph'), t, ray); }
  return EMPTY;
}
hit.none = EMPTY;
/** What stands in the room besides the graph and the panels (app.things), seen as balls. */
function thingAt(ray, before, cone) {
  let best = null, least = before; for (const t of app.things) { if (!t.group.visible) continue; t.group.getWorldPosition(v1).sub(R.origin); const d = v1.length(); if (d - t.radius < least && v1.angleTo(R.direction) < Math.atan(t.radius / d) + cone) { best = t; least = d - t.radius; } } return best && hitAt(targetOf('thing', best.id), Math.max(0.01, least), ray);
}
/** A press, a drag or a grip on one of them takes it, a menu press puts it away. True: that is all it means. */
function useThing(i) {
  const t = app.things.find(x => x.id === i.hit.id); if (!t) return ['tap', 'drag', 'menu'].includes(i.type); if (i.type === 'tap' || i.type === 'drag' && i.phase === 'start') { t.press(i); return true; } if (i.type === 'menu') { t.menu(i); return true; } return i.type === 'drag';
}
function nearest(p) { // the node next to a pinch
  if (!graph.visible || modal() || !S.G.nodes.length) return null; local(v1.fromArray(p), v2); let best = -1, least = Infinity; for (let i = 0; i < S.G.nodes.length; i++) { if (S.G.hidden[i] || S.mode.peel?.mask?.[i]) continue; const d = Math.hypot(S.pos[i * 3] - v2.x, S.pos[i * 3 + 1] - v2.y, S.pos[i * 3 + 2] - v2.z) - view.radius(i); if (d < least) { least = d; best = i; } }
  if (best < 0 || least * pose.scale > 0.12) return null; const n = S.G.nodes[best], h = hitAt(targetOf('node', n.id, n.kind), 0, { o: where(best), d: [0, 0, 0] }); h.dist = Math.max(0, least * pose.scale); return h;
}
const hands = createHands({ scene, xr: renderer.xr, input, labels, hit, near: nearest, poke: (slot, tip) => (slot === carry.slot || slot === wear.slot ? null : ui.poke(slot, tip)), coming: () => setTimeout(() => { place(); touchUi(); }) });
/** The display on the wrist, the flick that fetches a node, and the pockets. */
const carry = createCarry({
  ui, hands, view, head, S, store, data, sim, gestures: { values: () => gestures.values() }, sources: () => frameIn.sources, prefs: () => prefs, flat: () => flat(), modal: () => asks(), coaching: () => coach.active, uses: id => powers.uses(id), style: () => style, worldOf: i => worldOf(i), local: (p, out) => local(p, out), radius: i => view.radius(i) * pose.scale,
  cue: (name, i) => cue(name, i), touch: () => touchUi(), say: n => say(n), run: (c, x) => run(c, x), setPref: (k, x) => setPref(k, x), nameOf: (id, n) => (S.G.index.has(id) ? nameOf(id) : style.nodeCaption(n)), select: id => setSel(S.mode.tool === 'add' ? Sel.add(S.sel, { nodes: [id] }, { kind: 'node', id }) : Sel.only({ nodes: [id] }, { kind: 'node', id })),
  /** Where in the graph a place in the world is, no further out than a drag may go. */ spot: p => { local(v1.fromArray(p), v2); let most = 2.2; for (let k = 0; k < S.rest.length; k += 3) most = Math.max(most, Math.hypot(S.rest[k], S.rest[k + 1], S.rest[k + 2]) * 1.1); if (v2.length() > most) v2.setLength(most); return v2.toArray(); },
});
/** The two gloves, the menus that rise out of them, and the display on the hand that points. Without the gloves both displays are plain panels. */
const wear = createPair({ modal: () => asks(), flat: () => flat(), cue: (n, i) => cue(n, i), data, S, scene, renderer, ui, hands, carry, head, powers, icons: window.ICONS, theme: () => theme, prefs: () => prefs, coaching: () => coach.active, setPref: (k, x) => setPref(k, x), touch: () => touchUi() });
const mouse = createFlat({ canvas, input, on: {
  now: () => readInput(performance.now(), 0.001), active: () => flat() && live() && VR.ready !== undefined, press() { if (!flat() || live()) return false; if (VR.ready && xrOk) enterVR(); return true; }, pinch: () => handleAll(input.cancel('second')), zoom: f => { if (!modal()) powers.on?.wheel ? powers.on.wheel(f) : space.zoom(f); }, pan(dx, dy) { if (modal()) return; const k = 2 * Math.tan(camera.fov / 2 * DEG) * (space.inside || pose.pos.length()) / innerHeight; space.move(v1.set(dx * k, -dy * k, 0)); },
  menu() { const h = mouseHit; if (ui.menuOpen()) ui.closeMenu(); if (h.on === 'panel') { if (h.panel !== 'menu') ui.handle({ type: 'menu', hit: h, src: MOUSE, kind: 'mouse' }); return; } if (S.ready && !modal()) menuAt(h, { src: MOUSE, by: 'button' }); }, key: onKey,
  wheel(e) { const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1), g = [...gestures.values()][0], h = mouseHit; if (g?.depth) g.depth = clamp(g.depth * Math.exp(-dy * 0.001), 0.25, 6); else if (h.on === 'panel') { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) ui.handle({ type: 'stick', verb: 'columns', phase: 'start', x: e.deltaX, y: 0, hit: h, src: MOUSE, kind: 'mouse' }); else ui.panel(h.panel)?.scrollBy(dy); } else if (!modal()) powers.on?.wheel ? powers.on.wheel(Math.exp(-dy * 0.0012)) : space.zoom(Math.exp(-dy * 0.0012), spotOf(h)); },
} }); let mouseHit = EMPTY;
const spotOf = h => h?.on && h.on !== 'empty' && h.on !== 'panel' ? rig.worldToLocal(new THREE.Vector3(...h.point)) : null;
const KEYS = { f: { cmd: 'fit' }, e: { cmd: 'expand.selection' }, p: { cmd: 'pin' }, '/': { cmd: 'search' }, '?': { cmd: 'help' }, '+': { cmd: 'zoom', args: { by: 1.35 } }, '=': { cmd: 'zoom', args: { by: 1.35 } }, '-': { cmd: 'zoom', args: { by: 1 / 1.35 } } }, MOD = { a: { cmd: 'select.addAll' }, c: { cmd: 'copy' }, v: { cmd: 'paste' }, k: { cmd: 'commands' }, y: { cmd: 'redo' }, backspace: { cmd: 'remove' }, delete: { cmd: 'remove' } }, ARROWS = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] };
function onKey(e) { // the shortcuts of the 2D page
  if (ui.typing()) { if (e.key === 'Escape') { closeOne(); return true; } const k = ui.fromKeyboard(e); return !!k && ui.key(k); } const key = e.key.toLowerCase();
  if (e.key === 'Escape') { if (gestures.size) handleAll(input.cancel('close')); else closeOne(); return true; } if (e.metaKey || e.ctrlKey) { const c = key === 'z' ? { cmd: e.shiftKey ? 'redo' : 'undo' } : MOD[key]; if (!c) return false; run(c); return true; } if (e.altKey || modal()) return false;
  if (ARROWS[e.key]) { space.move(v1.set(...ARROWS[e.key], 0)); return true; } if (!KEYS[key]) return false; run(KEYS[key]); return true;
}

// ---------- intents ----------------------------------------------------------------------------
const gestures = new Map(), hovers = new Map(), EDITING = new Set(['node', 'stroke', 'badge']), GRAPH_DRAG = new Set(['node', 'stroke', 'badge', 'turn', 'carry', 'both']), LOOP = new Set(['lasso', 'edge-lasso']); // gestures: drag id -> what is held
const handleAll = list => { for (const i of list) onIntent(i, 0); };
const modsOf = i => { const m = i.src === MOUSE ? mouse.m.mod : null; return { add: i.mods.add || S.mode.tool === 'add' || m === 'add' || m === 'edge', near: i.mods.near || m === 'near' }; };
function onIntent(i, dt) {
  labels.saw(i); if (i.type === 'tap' || i.type === 'press' || i.type === 'menu') lastSrc = i.src; if (i.type === 'press' || i.type === 'tap') pointing = i.src;
  if (i.type === 'tap' && i.hit?.panel === 'exit' && !exit.meant(i, powers.speed(i.src).length())) return;
  if (i.type === 'tap' && i.hit?.on === 'panel' && i.hit.panel !== 'exit' && underIt(i)) i = { ...i, count: 2, hit: first.hit };
  if (i.type === 'stick' && carry.turned(i)) return;
  if (i.hit?.on === 'panel' && !(i.type === 'drag' && GRAPH_DRAG.has(i.verb)) && !['close', 'undo', 'redo', 'commands', 'locate', 'minimap', 'home', 'hold'].includes(i.type)) { i.dt = dt; if (i.type === 'hover') setHover(i); if (i.type === 'tap' && menuFresh(i)) return; if (i.type === 'tap' && !i.hit.control && !['menu', 'toast'].includes(i.hit.panel)) ui.closeMenu(); ui.handle(i); if (i.type === 'tap') { lastTap = i.t; if (i.hit.off) touchUi(); } if (i.type === 'settle' && i.hit.control) cue('target', i); return; }
  if (i.hit?.on === 'thing' && useThing(i)) return;
  if (powers.name) { // a power is a lens on top of the graph: what it does not take goes on to the graph, and what it takes can still be read
    if (ui.menuOpen() && !ui.menuLoose() && (i.type === 'press' || i.type === 'tap')) { if (i.type === 'tap') ui.closeMenu(); return; } // beside an open menu a press only closes it
    if (powers.intent(i)) { if (i.type === 'tap' && !i.own && !powers.on?.own) look(i); return; }
  }
  switch (i.type) {
    case 'hover': ui.handle(i); setHover(i); break;
    case 'settle': cue('target', i); break;
    case 'peek': if (i.on) cue('peek', i); peekCard(i.on ? i.hit : null); break;
    case 'tap': lastTap = i.t; tappedAt = ['node', 'badge', 'link'].includes(i.hit.on) ? [...rayOf(i.src)] : null; tap(i); break;
    case 'drag': drag(i); break;
    case 'hold': { if (i.hit.on === 'empty') { if (i.phase === 'fill' && !wheelAt.has(i.src)) { wheelAt.set(i.src, true); wheel.prepare(slices()); } else if (i.phase === 'stop') { wheelAt.delete(i.src); wheel.close(); } } const s = hands.slot(i.src); if (s) s.fill = i.phase === 'fill' ? i.k : 0; if (i.phase === 'fill' && !holding) cue('hold-fill', i); holding = i.phase === 'fill'; break; }
    case 'menu': comeAlong(); if (ui.menuOpen()) ui.closeMenu(); if (!S.ready) refuse('Initializing…', i); else if (i.hit.on !== 'handle') menuAt(i.hit, i); break;
    case 'wheel': turnWheel(i); break;
    case 'menu-run': ui.handle(i); break;
    case 'close': closeOne(i); break;
    case 'undo': case 'redo': case 'commands': case 'minimap': case 'home': if (i.type === 'commands') comeAlong(); run({ cmd: i.type === 'home' ? 'fit' : i.type }, { src: i.src, kind: i.kind }); break;
    case 'history': pastBy(i); break;
    case 'locate': if (S.ready) locate(i.again); break;
    case 'pin-flip': for (const g of gestures.values()) if (g.verb === 'node' && !g.fetched) { g.flip = !g.flip; say(prefs.pinOnDrag !== g.flip ? 'Will be pinned where you let go' : 'Will not be pinned'); cue(prefs.pinOnDrag !== g.flip ? 'toggle-on' : 'toggle-off', i); } break;
    case 'stick': stick(i, dt); break;
    case 'step': if (i.verb === 'turn') { const g = space.goal(); g.yaw += i.by; space.go(g); } else if (i.verb === 'zoom') space.zoom(i.by, null, true); else if (i.verb === 'walk') run({ cmd: 'walk', args: { by: i.by } }); break;
    case 'modifier': S.mode.mods = { add: i.add, near: i.near }; touchUi(); break;
    case 'source': if (i.event === 'swap' || i.event === 'on') setTimeout(place); if (i.event === 'off' && !flat() && !prefs.single && i.kind === 'controller') say({ text: `The ${i.hand} controller is gone`, ms: 8000, action: { label: 'Use one controller', run: { cmd: 'pref', args: { key: 'single', value: true } } } }); touchUi(); break;
    case 'gripped': cue('refused', i); labels.flash(i.src); break;
    case 'ask-hand': if (!prefs.askedHand) { store.setPref('askedHand', true); prefs = store.prefs(); if (i.hand !== prefs.mainHand) say({ text: 'Use this hand as your main hand?', ms: 10000, action: { label: `Use ${i.hand}`, run: { cmd: 'pref', args: { key: 'mainHand', value: i.hand } } } }); } break;
  }
}
let holding = false, resting = 0;
/** The quick wheel: it opens on the ray of the hand that held still, and what is let go of runs. */
function turnWheel(i) {
  if (i.phase === 'open') { ui.closeMenu(); wheelAt.set(i.src, true); wheel.open(slices(), v1.fromArray(i.at), head.pos); cue('menu', i); return; }
  if (i.phase === 'move') { const k = wheel.aim(i.dx, i.dy); if (k !== null) cue(k < 0 ? 'target' : 'notch', i); return; } wheelAt.delete(i.src); if (i.phase === 'cancel') return wheel.close();
  const s = wheel.end(i.dx, i.dy); if (!s) return void cue('clear', i); if (s.off || !s.run) return void refuse(s.off || NOT_YET, i); comeAlong(); cue('select', i); void run(s.run, { src: i.src, kind: i.kind });
}
/** What is behind a node, before it is opened: name, kind, how much of its neighbourhood is here. By a light pull, or by resting on it. */
/** What a node is stands under the node itself, so nothing else is covered. */
view.about = i => { if (room === plan) { const n = S.G.nodes[i]; return n ? `${n.count == null ? '' : `${n.count.toLocaleString('en-US')} in your data · `}${n.lone ? 'no link in the schema' : plural(n.degree, 'link')}` : ''; } const n = S.G.nodes[i], more = S.G.badge[i]; return n && n.kind === 'node' ? `${n.category} · ${S.G.adj[i]?.length || 0} shown${more > 0 ? `, ${more.toLocaleString('en-US')} hidden` : ''}` : ''; };
function peekCard(h) { // a link: its two ends
  if (S.chip && S.chip.kind !== 'peek') return; const k = h?.on === 'link' ? S.G.curveIndex.get(h.id) : undefined, was = S.chip; S.chip = null;
  if (k !== undefined) { const c = S.G.curves[k]; S.chip = { kind: 'peek', text: c.type, sub: `${nameOf(S.G.nodes[c.a].id)} → ${nameOf(S.G.nodes[c.b].id)}` }; } if (was || S.chip) touchUi();
}
function setHover(i) {
  clearTimeout(resting); if (S.chip?.kind === 'peek') peekCard(null); if (['node', 'badge', 'link'].includes(i.hit.on)) resting = setTimeout(() => { if (hovers.get(i.src)?.key === i.hit.key && !gestures.size && !ui.menuOpen() && S.sel.last?.id !== i.hit.id) peekCard(i.hit); }, 400);
  hovers.set(i.src, i.hit); for (const t of app.things) { t.hot = false; for (const x of hovers.values()) if (x.on === 'thing' && x.id === t.id) t.hot = true; } let h = null; for (const x of hovers.values()) if (['node', 'link', 'frame', 'badge'].includes(x.on)) h = x; if (h?.key === hover?.key) return; hover = h; if (Sel.isEmpty(S.sel)) masksOld = true; }
/** The press was the step of a power. What it met is selected too, without a menu, so its attributes can be read. */
function look(i) {
  const h = i.hit; if (!S.ready || i.kind === 'hand' && powers.fist(i.src)) return; if (h?.on === 'empty') { if (S.sel === read) setSel(Sel.EMPTY, 'walk'); return; }
  if (!['node', 'badge', 'link'].includes(h?.on)) return; if (setSel(Sel.toggle(S.G, Sel.EMPTY, h.on === 'badge' ? { ...h, on: 'node' } : h), 'walk')) read = S.sel;
}
function tap(i) {
  comeAlong(); const h = i.hit, m = modsOf(i), tool = S.mode.tool; first = room === plan && i.src !== MOUSE && h.on === 'node' && !m.add && !m.near ? { src: i.src, d: [...rayOf(i.src)], t: performance.now(), hit: h } : null; let was = null; if (ui.menuOpen()) { const loose = ui.menuLoose(); was = loose ? S.mode.menu?.target?.id : null; ui.closeMenu(); if (!loose) return; } if (!S.ready) return refuse('Initializing…', i); // a press outside a menu only closes it, unless the menu came with a selection
  if (h.on === 'empty' && shelves && !capture && !LOOP.has(tool)) { const k = boardAtRay(i.src === MOUSE ? mouseRay : hands.slot(i.src)?.ray || mouseRay); if (k >= 0) { const nodes = S.G.nodes.filter((d, j) => shelves.of[j] === k && !S.G.hidden[j]).map(d => d.id); setSel(m.add ? Sel.add(S.sel, { nodes }) : Sel.only({ nodes })); cue('select', i); say({ text: `${shelves.list[k].name || shelves.list[k].label}: ${plural(nodes.length, room === plan ? 'type' : 'node')} selected`, ms: 3000 }); return; } } // the name of a shelf stands for all that is on it
  if (h.on === 'empty' || h.on === 'handle') { if (tool === 'point' && !m.add && !m.near) clearSel(); return; } if (LOOP.has(tool)) return refuse('Hold and draw a loop around the nodes', i);
  if (capture) { if (h.on !== 'node' && h.on !== 'badge') return refuse('Choose a node', i); if (capture(h.id, i) !== false) { cue('select', i); return; } }
  if (i.count === 2 && !i.mods.add && !m.near && h.on !== 'link') { if (tool === 'add' && !S.sel.nodes.has(h.id)) setSel(Sel.add(S.sel, { nodes: [h.id] })); return void run({ cmd: 'expand.default', args: { id: h.id } }, { src: i.src, kind: i.kind }); }
  const t = h.on === 'badge' ? { ...h, on: 'node' } : h;
  if (m.near) return void run({ cmd: 'select.grow', args: { target: t } }, { src: i.src }); if (m.add) return void run({ cmd: 'select.toggle', args: { target: t } }, { src: i.src }); again = h.on === 'link' ? null : { hit: { ...h, on: t.on, key: `${t.on}/${h.id}` }, d: i.kind === 'hand' && i.via === 'near' ? [0, 0, 0] : rayOf(i.src), until: i.t + STILL };
  setSel(Sel.toggle(S.G, Sel.EMPTY, t)); cue('select', i); if (t.on === 'node') learn({ cmd: 'select.only', args: {}, ok: true }); $('#say').textContent = h.on === 'link' ? S.G.curves[S.G.curveIndex.get(h.id)]?.type || '' : nameOf(h.id);
  if (i.kind !== 'mouse' && i.role === 'tool' && t.on !== 'link' && t.id !== was && !powers.name /* there it would cover what the power shows, and has its own button */) menuAt(t, i, true); // the main trigger, or a pinch of the main hand. A second tap on the same node puts the menu away
}
/** Who looks to the side of the wall and presses there gets the panels there too. The wall stays where it is. */
function comeAlong() {
  if (!space.inside || flat() || stage === 'screen' || gestures.size) return; v1.set(0, 0, -1).applyQuaternion(head.q); const a = Math.atan2(-v1.x, -v1.z), by = Math.atan2(Math.sin(a - rig.rotation.y), Math.cos(a - rig.rotation.y)); if (Math.abs(by) < 38 * DEG) return;
  rig.rotation.y += by; rig.updateMatrixWorld(true); space.follow(by);
}
const rayOf = src => (src === MOUSE ? mouseRay.d : hands.slot(src)?.ray?.d) || [0, 0, 0], mouseRay = { o: [0, 0, 0], d: [0, 0, -1] };
function pastBy(i) {
  if (i.phase === 'cancel') { S.past = null; return touchUi(); } const l = history.list(); if (i.phase === 'end') { S.past = null; touchUi(); const n = clamp(i.steps, -l.at, l.labels.length - l.at); if (n) run({ cmd: 'history.jump', args: { steps: n } }, { src: i.src }); return; }
  if (!mayStep()) return; const n = clamp(i.steps || 0, -l.at, l.labels.length - l.at); if (S.past?.steps !== n) cue('strand', i); S.past = { ...l, steps: n }; touchUi();
}
function stick(i, dt) {
  const { verb, x, y } = i, k = dt || 1 / 72; if (verb === 'depth') { for (const g of gestures.values()) if (space.inside && g.verb === 'carry' && g.src === i.src) space.push(Math.exp(y * k * 1.1 * prefs.moveSpeed), g.ahead); else if (g.depth && g.src === i.src) g.depth = clamp(g.depth * Math.exp(-y * k * 1.3 * prefs.moveSpeed), 0.25, 6); return; }
  if (verb === 'radius') return sizeBrush(Math.exp(-y * k * 1.4), true); if (verb === 'amount') { if (i.phase === 'start') amountAt = 0; if (i.phase === 'end' || i.t - amountAt < 180) return; amountAt = i.t; return void table['pull.amount']({ by: Math.sign(x) }); }
  const steps = prefs.snapTurn && (verb === 'turn' || verb === 'pan' && space.inside), turning = prefs.turnSpeed * DEG * k, moving = prefs.moveSpeed * k; if (steps) turnStep(i);
  if (i.phase === 'end' || laying) return; if (space.inside && verb === 'pan') { if (i.phase === 'start') comeAlong(); return space.turn(steps ? 0 : x * 60 * turning, -y * 30 * turning); } if (steps) return; if (verb === 'zoom' && y) space.zoom(Math.exp(-y * 1.1 * moving), spotOf(i.hit)); else if (verb === 'turn' && x) space.turn(x * 72 * turning, 0); else if (verb === 'pan') space.move(v1.set(x * 0.6 * moving, -y * 0.6 * moving, 0).applyQuaternion(q1.copy(rig.quaternion).invert().multiply(head.q)));
}
let amountAt = 0; const stepped = new Set(); // sticks that have made their step and have not come back yet
/** Turning in steps: one push of the stick is 30 degrees. It takes the next one when the stick was back in the middle. */
function turnStep(i) {
  const x = i.phase === 'end' ? 0 : i.x; if (Math.abs(x) < 0.25) return void stepped.delete(i.src); if (stepped.has(i.src) || Math.abs(x) < 0.5 || laying) return;
  stepped.add(i.src); cue('notch', i); const by = Math.sign(x) * 30 * DEG; if (space.inside && space.pose.out > 1) return space.turn(by, 0); const to = space.goal(); to.yaw += by; space.go(to);
}

// ---------- gestures -----------------------------------------------------------------------------
/** The hand itself, not the far end of its ray. */
const handOf = i => i.ray.o;
const reachIn = p => rig.worldToLocal(new THREE.Vector3(...p));
/** Something held at the end of the ray. Pushing the hand forward sends it further than the hand went. */
function carried(g, i) { if (i.via === 'near') return v1.fromArray(i.reach); const { o, d } = i.ray; if (g.o) g.depth = clamp(g.depth + ((o[0] - g.o[0]) * d[0] + (o[1] - g.o[1]) * d[1] + (o[2] - g.o[2]) * d[2]) * 2.5, 0.25, 8); g.o = o; return v1.set(o[0] + d[0] * g.depth, o[1] + d[1] * g.depth, o[2] + d[2] * g.depth); }
function drag(i) {
  if (i.phase === 'start') { if (ui.menuLoose()) ui.closeMenu(); pose.spin = 0; pose.to = null; const g = { verb: i.verb, src: i.src, at: performance.now() }; if (GRAB[i.verb] && GRAB[i.verb](g, i) !== false) gestures.set(i.id, g); busyHand(i.src, true); return; }
  if (i.phase !== 'move') busyHand(i.src, false); const g = gestures.get(i.id); if (!g) return; if (i.phase === 'move') return void MOVE[i.verb]?.(g, i); if (i.phase === 'end') MOVE[i.verb]?.(g, i);
  gestures.delete(i.id); if (i.phase === 'end' && g.turned) learn({ type: 'drag', verb: i.verb, phase: 'end', travel: g.turned }); DROP[i.verb]?.(g, i, i.phase === 'end'); if (simOld && !gestures.size) loadSim(); touchUi();
}
const busyHand = (src, on) => { const s = hands.slot(src); if (s) s.busy = on; };
const settled = i => { if (laying || ops.running && stream) { refuse('Laying out. Try again in a moment.', i); return false; } if (fold) endFold(); if (S.moving) { S.pos.set(goalPos()); S.moving = false; view.setPositions(S.pos); } return true; };
const GRAB = {
  node(g, i) {
    if (!settled(i)) return false; const h = i.hit, id = h.id, G = S.G, open = x => G.groups.find(q => q.id === x && q.open), of = x => open(x)?.members || [x]; g.wall = space.inside > 0; g.ids = S.sel.nodes.has(id) && !g.wall ? [id, ...[...S.sel.nodes].filter(x => x !== id)] : [id]; g.id = id; const at = indexes(g.ids.flatMap(of)); if (sim.active || simOld) loadSim();
    const taken = sim.grab(at, { follow: prefs.follow && !g.wall }); if (!taken) return false; g.lead = taken[0]; g.flip = false; g.start = worldOf(g.lead); g.depth = Math.max(0.25, v2.fromArray(i.from.o).distanceTo(g.start)); g.o = i.from.o; g.most = 2.2; for (let k = 0; k < S.rest.length; k += 3) g.most = Math.max(g.most, Math.hypot(S.rest[k], S.rest[k + 1], S.rest[k + 2]) * 1.1); g.hold = i.via === 'near' ? g.start.clone().sub(v1.fromArray(i.reach)) : g.start.clone().sub(v1.fromArray(i.from.d).multiplyScalar(g.depth).add(v2)); g.travel = 0; cue('grab', i); carry.grabbed(g, i);
  },
  turn(g, i) { if (laying) return false; comeAlong(); g.last = null; }, carry(g, i) { comeAlong(); g.depth = rig.localToWorld(v1.copy(pose.pos)).distanceTo(v2.fromArray(i.ray.o)); cue('grab', i); }, both(g, i) { if (space.inside) comeAlong(); g.last = null; },
  stroke(g, i) {
    if (!S.ready || !settled(i)) return false; pose.spin = 0; comeAlong(); if (i.stroke !== 'brush') S.chip = null; g.kind = i.stroke; g.base = S.sel; if (i.stroke === 'brush') { const d = i.hit.dist || rig.localToWorld(v1.copy(pose.pos)).distanceTo(v2.fromArray(i.ray.o)); g.erase = i.hit.on === 'node' && S.sel.nodes.has(i.hit.id); g.tool = createBrush({ base: S.sel, erase: g.erase, radius: brushSize, depth: d }); MOVE.stroke(g, i); return; }
    g.add = i.add || S.mode.lassoAdd; g.tool = createLasso({ mode: i.stroke === 'edge' ? 'edge' : 'node', add: g.add, base: S.sel, head: head.pos.toArray(), centre: space.inside ? head.pos.toArray() : rig.localToWorld(v1.copy(pose.pos)).toArray() }); g.tool.move(i.from); MOVE.stroke(g, i); cue('grab', i);
  },
  badge(g, i) {
    if (!settled(i)) return false; const id = i.hit.id, k = S.G.index.get(id); if (k === undefined) return false; if (S.G.doc.nodes.get(id)?.guest) { refuse('It is not on your canvas. Press Keep as path first', i); return false; } const at = view.badgePoint(k, new THREE.Vector3()), s = summaryOf(id); g.id = id; g.from = at.toArray(); g.o = i.from.o; g.depth = v1.fromArray(i.from.o).distanceTo(at); g.hold = at.clone().sub(v2.fromArray(i.from.d).multiplyScalar(g.depth).add(v1)); g.limit = S.budget.expand_limit; g.amount = g.limit;
    g.pull = createPull({ id, origin: g.from, normal: head.pos.clone().sub(at).normalize().toArray(), summary: s, limit: g.limit, reach: 0.14 * Math.max(1, head.pos.distanceTo(at)) }); if (!s) ops.neighbors([id]).then(r => { summary = { id, s: r, n: history.doc.nodes.size }; if ([...gestures.values()].includes(g)) { g.pull.setSummary(r); chipPull(g); } }, e => { g.failed = e.message; }); if (!S.sel.nodes.has(id)) setSel(Sel.only({ nodes: [id] }, { kind: 'node', id })); cue('grab', i); chipPull(g);
  },
  scroll: () => false, slide: () => false, panel: () => false, row: () => false,
};
/** Pushing the hand away sends the wall away, pulling brings what was grabbed closer. An arm's length goes most of the way. at and ahead: the hand and the direction, in the space of the wearer. */
function shove(g, at, ahead, still = 0.025) {
  at = at.clone().sub(rig.worldToLocal(v3.copy(head.pos))); ahead = ahead.clone(); ahead.y *= 0.5; ahead.normalize(); // as seen from the wearer, who may walk or turn
  if (!g.from) { g.from = at; g.ahead = ahead; g.sum = g.gone = 0; return; } const way = v2.addVectors(ahead, g.ahead).normalize(); g.sum += v3.subVectors(at, g.from).dot(way); g.from = at; g.ahead = ahead; // step by step along the ray: a swing of the arm goes across it and only turns
  const d = g.sum, gone = Math.sign(d) * Math.max(0, Math.abs(d) - still), by = gone - g.gone; if (Math.abs(by) < 5e-4) return;
  g.gone = gone; space.push(Math.exp(by * 4.5), g.ahead); g.turned = (g.turned || 0) + Math.abs(by);
}
const inRig = d => new THREE.Vector3(...d).applyQuaternion(q1.copy(rig.quaternion).invert());
/** The wall goes with the ray, as if it were held there. */
function follow(g, i, glide) {
  const d = v1.fromArray(i.ray.d).applyQuaternion(q1.copy(rig.quaternion).invert()), az = Math.atan2(d.x, -d.z), el = Math.asin(clamp(d.y, -1, 1)); if (g.az != null) { const n = space.nearness(), by = -Math.atan2(Math.sin(az - g.az), Math.cos(az - g.az)) / n; space.turn(by, (el - g.el) / n); g.turned = (g.turned || 0) + Math.abs(by); if (glide) pose.spin = pose.spin * 0.7 + by / Math.max(frameDt, 0.005) * 0.3; } g.az = az; g.el = el;
}
const MOVE = {
  node(g, i) {
    if (carry.moved(g, i)) return; if (g.wall) { // an arm's length brings it from the wall to the hand. It never comes into the face, nor goes behind the wall
      if (i.via !== 'near') { const { o, d } = i.ray; g.depth = clamp(g.depth * Math.exp(((o[0] - g.o[0]) * d[0] + (o[1] - g.o[1]) * d[1] + (o[2] - g.o[2]) * d[2]) * 4), 0.4, 12); g.o = o; v1.set(o[0] + d[0] * g.depth, o[1] + d[1] * g.depth, o[2] + d[2] * g.depth); } else v1.fromArray(i.reach);
      const p = v1.add(g.hold); g.travel = Math.max(g.travel, p.distanceTo(g.start)); v3.subVectors(p, head.pos); if (v3.length() < 0.48) p.copy(head.pos).add(v3.setLength(0.48)); local(p, v2); g.rim ??= Math.max(WALL.radius, v2.length()); v2.setLength(clamp(v2.length(), 0.55, g.rim)); sim.drag(g.lead, v2.x, v2.y, v2.z); return;
    }
    const p = carried(g, i).add(g.hold); g.travel = Math.max(g.travel, p.distanceTo(g.start)); local(p, v2); const r = v2.length(); if (r > g.most) v2.multiplyScalar(g.most / r); sim.drag(g.lead, v2.x, v2.y, v2.z); },
  turn(g, i) {
    if (space.inside) { follow(g, i, true); if (i.kind !== 'mouse') shove(g, reachIn(handOf(i)), inRig(i.ray.d), 0.04); return; } const p = i.kind === 'mouse' ? v1.set(mouse.m.px, -mouse.m.py, 0) : v1.copy(reachIn(i.reach)), k = i.kind === 'mouse' ? 0.006 : Math.PI / 0.45; if (g.last) { const dx = (p.x - g.last.x) * k; space.turn(dx, -(p.y - g.last.y) * k); g.turned = (g.turned || 0) + Math.abs(dx); pose.spin = pose.spin * 0.7 + dx / Math.max(frameDt, 0.005) * 0.3; } g.last = (g.last || new THREE.Vector3()).copy(p);
  },
  carry(g, i) { if (space.inside) { follow(g, i, false); if (i.kind !== 'mouse') shove(g, reachIn(handOf(i)), inRig(i.ray.d)); return; } const p = rig.worldToLocal(carried(g, i)); if (g.last) space.move(v2.subVectors(p, g.last)); g.last = (g.last || new THREE.Vector3()).copy(p); },
  both(g, i) {
    const a = reachIn(i.reach), b = reachIn(i.other.reach); if (g.last) { const [p, q] = g.last, d0 = p.distanceTo(q), d1 = a.distanceTo(b), yaw = (x, y) => Math.atan2(y.x - x.x, y.z - x.z), turn = yaw(a, b) - yaw(p, q); if (d0 > 0.02 && d1 > 0.02) space.zoom(clamp(d1 / d0, 0.8, 1.25)); const by = Math.atan2(Math.sin(turn), Math.cos(turn)); space.turn(by, 0); g.turned = (g.turned || 0) + Math.abs(by); space.move(v2.addVectors(a, b).sub(p).sub(q).multiplyScalar(0.75)); } if (space.inside) shove(g, v2.addVectors(a, b).multiplyScalar(0.5), inRig(i.ray.d).add(inRig(i.other.ray.d))); g.last = [a, b]; pose.spin = 0;
  },
  stroke(g, i) {
    const skip = S.mode.peel?.mask || null; if (g.kind === 'brush') { const r = g.tool.move(i.ray, S.G, where, skip); view.setBrush({ point: r.point, radius: g.tool.radius(brushSize), erase: g.erase }); if (r.caught.length) { setSel(r.sel, 'paint'); cue('catch', i, { count: r.caught.length }); } return; }
    if (g.tool.move(i.ray)) view.setStroke(g.tool.outline(), { edge: g.kind === 'edge' }); if (i.t - (g.told || 0) > 60) { g.told = i.t; const c = g.tool.live(S.G, where, skip); if (c.nodes > (g.most || 0)) cue('catch', i); g.most = c.nodes; if (S.chip?.nodes !== c.nodes || S.chip?.links !== c.links) { S.chip = { kind: 'draw', ...c }; touchUi(); } }
  },
  badge(g, i) { const p = carried(g, i); if (i.via !== 'near') p.add(g.hold); g.point = p.toArray(); const r = g.pull.move(g.point); if (r.strand !== g.strand) { g.strand = r.strand; if (r.strand) cue('strand', i); chipPull(g); } view.setStrands([{ from: g.from, to: g.point, on: true }, ...(r.state === 'fan' ? g.pull.strands().map(s => ({ from: g.from, to: s.tip, on: s.key === r.strand })) : [])]); fan.set(r.state === 'fan' ? g.pull.strands() : null, r.strand, theme === 'dark', head.q, head.pos, g.from); },
};
function chipPull(g) { const s = g.pull.strands().find(x => x.key === g.strand); S.chip = { kind: 'pull', label: s?.label, count: s?.count, amount: g.amount, wait: !g.pull.strands().length && !g.failed }; touchUi(); }
const DROP = {
  node(g, i, done) {
    if (carry.dropped(g, i, done)) return; if (!done || g.travel < 0.012) { sim.release(g.lead, 'cancel'); if (done) sim.step(0, S.pos); return; } sim.release(g.lead, 'place'); const to = S.pos.slice(); const until = performance.now() + 5; for (let k = 0; k < 600 && sim.active && performance.now() < until; k++) sim.step(1 / 60, to); /* never more than part of a frame */ const pos = new Map(); S.G.nodes.forEach((n, k) => { if (Math.abs(to[k * 3] - S.rest[k * 3]) + Math.abs(to[k * 3 + 1] - S.rest[k * 3 + 1]) + Math.abs(to[k * 3 + 2] - S.rest[k * 3 + 2]) > 1e-6) pos.set(n.id, [to[k * 3], to[k * 3 + 1], to[k * 3 + 2]]); });
    if (g.wall) { for (const id of pos.keys()) if (!g.ids.includes(id)) pos.delete(id); if (!pos.size) return loadSim(); void run({ cmd: 'model.moved', args: { ids: g.ids, pos } }, { src: i.src }); cue('drop', i); return; }
    const pin = prefs.pinOnDrag !== g.flip && S.G.doc.nodes.has(g.id) ? g.id : null; if (!pos.size) return loadSim(); ops.move(g.ids, pos, { pin }); cue('drop', i); if (pin) say('Pinned');
  },
  stroke(g, i, done) {
    view.setStroke(null); view.setBrush(null); if (S.chip?.kind === 'draw') S.chip = S.mode.tool === 'brush' ? S.chip : null; if (g.kind === 'brush') { const sel = done ? g.tool.end() : g.tool.cancel(); S.sel = g.base; masksOld = true; if (done) setSel(sel, 'brush'); S.chip = { kind: 'brush', radius: brushSize }; return; }
    if (!done) return; const r = g.tool.end(S.G, where, S.mode.peel?.mask || null); if (LOOP.has(S.mode.tool)) setTool('point'); S.mode.lassoAdd = false; if (!r) return refuse('Draw a larger loop', i); setSel(r.sel, 'lasso'); learn({ lasso: S.sel.nodes.size + S.sel.edges.size }); cue('select', i); S.chip = { kind: 'loop', text: r.text, mode: g.kind === 'edge' ? 'edge' : 'node', added: g.add, tool: g.tool, until: performance.now() + 6000 }; $('#say').textContent = VR.said = r.text;
  },
  badge(g, i, done) {
    view.setStrands(null); fan.set(null); S.chip = null; if (!done) return; const r = g.pull.end(); if (!r) { const why = g.pull.why(); if (why === 'wait') refuse(g.failed || 'Neighbor counts did not arrive in time', i); return; } const s = g.pull.strands().find(x => x.key === g.strand); cue('drop', i);
    const work = r.more ? ops.selective(r.ids) : s?.over || g.amount === g.limit ? ops.expandBranch(r.ids, r.category || undefined) : ops.expand(r.ids, { categories: r.category ? [r.category] : null, limit: g.amount });
    Promise.resolve(work).then(x => { if (x === false || x?.ok === false) return; learn({ cmd: 'expand.branch', via: 'badge', ok: true }); if (S.path?.route) void table['path.reframe']({}); }, () => {});
  },
  carry: (g, i, done) => { if (done) keep(); }, turn: (g, i, done) => { if (!done) pose.spin = 0; else if (i.t - g.at > 0) keep(); }, both: () => keep(),
};
function pulled(what, i) { if (!what?.item || i.phase === 'move') return; if (i.phase === 'start') { say({ text: 'Let go over the graph to add it', ms: 6000 }); cue('grab', i); } else if (i.phase === 'end') { ui.close('search'); run({ cmd: 'search.pick', args: what }, { src: i.src }); } }

// ---------- tools ---------------------------------------------------------------------------------
let brushSize = 0.08;
function setTool(name) { const m = S.mode; if (m.tool === name) return; if (!['point', 'add', 'lasso', 'edge-lasso', 'brush'].includes(name) || room === plan && !['point', 'add'].includes(name)) return refuse(NOT_YET); handleAll(input.cancel('replaced')); m.tool = name; m.lassoAdd = false; S.chip = name === 'brush' ? { kind: 'brush', radius: brushSize } : m.peel ? peelChip() : null; if (name !== 'point') { cue('toggle-on'); say(TOLD[name]); } touchUi(); }
const TOLD = { add: 'Each press adds to the selection. Point, Close, or what you do with them ends it.', lasso: 'Draw a loop around the nodes', 'edge-lasso': 'Draw a loop around the edges', brush: 'Paint over nodes to select them' };
function sizeBrush(by) { brushSize = clamp(brushSize * by, 0.02, 0.4); for (const g of gestures.values()) if (g.kind === 'brush') g.tool.radius(brushSize); if (S.mode.tool === 'brush') { const r = Math.round(brushSize * 100) / 100; if (S.chip?.radius !== r) { S.chip = { kind: 'brush', radius: r }; touchUi(); } } }
function loop(what) { const c = S.chip; if (c?.kind !== 'loop') return; if (what === 'add') { setSel(c.tool.withBase(), 'lasso'); c.added = true; } else { const r = c.tool.other(); if (!r) return; c.mode = c.mode === 'node' ? 'edge' : 'node'; c.text = r.text; setSel(c.added ? c.tool.withBase() : r.sel, 'lasso'); } S.chip = { ...c, until: performance.now() + 6000 }; cue('select'); touchUi(); }
const facing = () => rig.localToWorld(v1.copy(pose.pos)).sub(head.pos).normalize().toArray(), peelChip = () => ({ kind: 'peel', depth: S.mode.peel.depth, count: S.mode.peel.tool.count() });
function setPeel(depth) {
  if (depth == null) { S.mode.peel = null; if (S.chip?.kind === 'peel') S.chip = null; paintState(); return touchUi(); } let p = S.mode.peel; if (!p) p = S.mode.peel = { tool: createPeel({ head: head.pos.toArray(), dir: facing(), depth: Math.max(depth, rig.localToWorld(v2.copy(pose.pos)).distanceTo(head.pos) - space.size * pose.scale * 0.6) }), depth: 0, mask: null }; else { p.tool.face(head.pos.toArray(), facing()); p.tool.depth(depth); } p.depth = p.tool.depth(); peelNow(true);
}
let peelAt = 0; function peelNow(force) { const p = S.mode.peel; if (!p || !force && performance.now() - peelAt < 120) return; peelAt = performance.now(); const m = p.tool.mask(S.G, where); if (p.mask?.length === m.length) p.mask.set(m); else p.mask = m; if (S.chip?.kind !== 'loop' && S.chip?.kind !== 'pull' && S.mode.tool !== 'brush') { const c = peelChip(); if (S.chip?.count !== c.count || S.chip?.depth !== c.depth) { S.chip = c; touchUi(); } } paintState(); }

// ---------- frame -----------------------------------------------------------------------------------
function readHead(frame) {
  if (flat()) { head.pos.copy(camera.position); head.q.copy(camera.quaternion); return; } const ref = renderer.xr.getReferenceSpace(), at = frame && ref && frame.getViewerPose(ref); if (!at) return; const { position: p, orientation: o } = at.transform; head.pos.set(p.x, p.y, p.z); head.q.set(o.x, o.y, o.z, o.w);
  if (needPlace) { needPlace = false; v1.set(0, 0, -1).applyQuaternion(head.q); rig.position.copy(head.pos); rig.rotation.y = Math.atan2(-v1.x, -v1.z); rig.updateMatrixWorld(true); }
}
let seenRoom = '', roomAt = 0, roomWaits = false;
function watchRoom(now) { // a panel opened or closed, or the window changed: the graph moves over, but never under a finger or in the middle of a double tap
  if (now - roomAt < 120) return; roomAt = now; const bare = hands.bare && !flat(); if (handle.visible !== (bare && graph.visible && S.G.nodes.length > 0 && !space.inside && !space.loose)) handle.visible = !handle.visible;
  if (handle.visible) { const R0 = space.room(), low = Math.max(R0.b - 0.012, (pose.pos.y - space.size * pose.scale * 0.95) / Math.max(0.5, -pose.pos.z) + Math.tan(R0.g)); v1.set(clamp(pose.pos.x / Math.max(0.5, -pose.pos.z), R0.l + 0.1, R0.r - 0.1), low, -1).multiplyScalar(0.95).applyAxisAngle(v2.set(1, 0, 0), -R0.g); handle.position.copy(v1); }
  if (!S.G.nodes.length) { roomWaits = false; return; } const f = ui.free(); edgeAt(f); if (S.power) { roomWaits = false; return; } const key = [stage, live(), innerWidth, innerHeight, ...Object.values(f).map(Math.round)].join(); roomWaits = key !== seenRoom; if (!roomWaits || modal() || ui.menuOpen() || gestures.size || laying || busyAiming(now)) return; roomWaits = false; const first = !seenRoom; seenRoom = key; const at = S.path?.route && S.path.route.length < 40 ? indexes(S.path.route) : selIndexes(); if (S.path?.route) space.settle(at, { refit: false }); else space.settle(at.length <= 2 ? at : []); if (first && pose.to) space.restore({ ...space.goal(), framed: space.framed }, false);
}
/** Where the panels at the sides begin as the eyes see it, for the captions. */
function edgeAt(f) { v1.set(0, 0, -1).applyQuaternion(head.q); const turn = Math.atan2(-v1.x, -v1.z) - rig.rotation.y, at = a => { const x = Math.atan2(Math.sin(a * DEG + turn), Math.cos(a * DEG + turn)); return Math.abs(x) > 1.4 ? Math.sign(x) * 9 : Math.tan(x); }; headOf.edges = [f.left > -40 ? at(f.left) : -9, f.right < 40 ? at(f.right) : 9]; }
let keyHeld = false; for (const type of ['keydown', 'keyup', 'blur']) addEventListener(type, e => { keyHeld = !!(e.ctrlKey || e.metaKey || e.shiftKey); });
/** True while the next press may follow at once: right after one, with a modifier or a tool, or while a ray rests on a node, also the one just pressed. */
function busyAiming(now) {
  if (seenRoom && (keyHeld || S.mode.mods.add || S.mode.mods.near || S.mode.tool !== 'point' || S.chip?.kind === 'loop')) return true; const since = now - lastTap; if (since < STILL) return true; if (since > WAITS) return false;
  const on = (src, h) => ['node', 'badge', 'link'].includes(h.on) || h.on === 'panel' && holdsStill(src); // it still rests on one, or on the details that have opened in front of it
  if (since > RESTS) return [...hovers].some(([src, h]) => (pointing == null || src === pointing) && on(src, h)); // that is where the next press goes
  for (const [src, h] of hovers) if (on(src, h)) return true; return false; // on the node just pressed too: a second press may still come
}
const ctx = { typing: false, dialog: false, menu: false, tool: 'point', peel: false, selection: 0, path: false, busy: false, ready: true, blocked: null, wheel: true, room: 'graph', power: false, again: false }, frameIn = { t: 0, dt: 0, head: { p: [0, 0, 0], q: [0, 0, 0, 1] }, ctx, sources: [] }, caster = new THREE.Raycaster(), xy = new THREE.Vector2();
const mouseSample = { id: MOUSE, hand: 'right', kind: 'mouse', profile: '', tracked: true, ray: mouseRay, grip: null, buttons: [{ pressed: false, touched: false, value: 0 }], axes: [], joints: null, hit: EMPTY, near: null, poke: null };
function readInput(now, dt) {
  const list = frameIn.sources; list.length = 0; ctx.typing = !!ui.typing(); ctx.wall = space.inside > 0; ctx.dialog = !!ui.dialog(); ctx.menu = !!ui.menuOpen() && !ui.menuLoose(); ctx.peel = !!S.mode.peel; ctx.selection = S.sel.nodes.size + S.sel.edges.size; ctx.path = !!S.path; ctx.busy = !!S.busy; ctx.ready = S.ready; ctx.blocked = modal() ? 'graph' : null; ctx.tool = S.mode.tool; ctx.room = S.room; ctx.wheel = prefs.wheel && !powers.name; ctx.power = !!powers.name; ctx.again = !!powers.on?.again;
  if (flat()) {
    if (live()) { const m = mouse.m, over = mouse.over(); if (over) { caster.setFromCamera(xy.set(m.x, m.y), camera); mouseSample.ray = { o: caster.ray.origin.toArray(), d: caster.ray.direction.toArray() }; mouseRay.o = mouseSample.ray.o; mouseRay.d = mouseSample.ray.d; mouseHit = hit(mouseSample.ray, input.aimFor(MOUSE), 2); } else mouseHit = EMPTY; mouseSample.hit = mouseHit; const b = mouseSample.buttons[0]; b.pressed = b.touched = m.down; b.value = +m.down; list.push(mouseSample); if (ctx.tool === 'point' && (m.mod === 'add' || m.mod === 'edge') && !['node', 'frame', 'badge', 'panel'].includes(mouseHit.on)) ctx.tool = m.mod === 'edge' ? 'edge-lasso' : 'lasso'; }
  } else hands.samples(list);
  frameIn.t = now; frameIn.dt = dt; head.pos.toArray(frameIn.head.p); head.q.toArray(frameIn.head.q); for (const i of input.update(frameIn)) onIntent(i, dt);
}
const quality = { n: 0, miss: 0, skip: 120 };
function watchFrames(dt) { // missed frames, not the median: a frame time only ever lands on a multiple of the interval
  const session = renderer.xr.getSession(), rate = session?.frameRate || 72; stats.rate = session?.frameRate || null; stats.interval = 1000 / rate; if (quality.skip > 0 || S.busy || session?.visibilityState !== 'visible') { quality.skip--; quality.n = quality.miss = 0; return; }
  const late = dt * 1000 > stats.interval * 1.5; stats.frames++; quality.n++; if (late) { stats.missed++; quality.miss++; } if (quality.n >= rate * 3) { if (quality.miss / quality.n > 0.05 && stats.step < (space.inside ? 4 : 3)) { stats.step++; if (stats.step < 3) renderer.xr.setFoveation(stats.step / 2); else view.labelBudget(captions()); } quality.n = quality.miss = 0; }
}
const inTheWay = s => { if (!window.__emulate) return false; v1.setFromMatrixPosition(s.body.matrixWorld); const d = v1.distanceTo(head.pos); if (d < 0.25) return true; v1.sub(head.pos).normalize(); return !!ui.hit({ o: head.pos.toArray(), d: v1.toArray() }, rays[3]); }; // the emulated controller goes wherever its ray needs it, so it may not cover what is read
const voidHit = { on: 'void', control: null, dist: TUNE.wheelM, point: [0, 0, 0] }, heldHit = { on: 'node', control: null, dist: 0, point: [0, 0, 0] };
const shownHit = s => { for (const g of gestures.values()) if (g.src === s.i) { if (g.verb === 'node') { worldOf(g.lead, v1); heldHit.dist = v1.distanceTo(v2.fromArray(s.ray.o)); v1.toArray(heldHit.point); return heldHit; } if (g.verb === 'carry' || g.verb === 'turn' || g.verb === 'both') return EMPTY; } return wheelAt.has(s.i) ? voidHit : s.hit; };
const drawing = { head, dark: true, scale: 1, shown: shownHit, hidden: inTheWay, near: s => !!s.source?.hand && hovers.get(s.i)?.on === 'node' && input.aimFor(s.i).stickyKey && s.hit?.key !== hovers.get(s.i)?.key }, labelOf = { now: 0, ctx, head: { pos: head.pos, quat: head.q }, call: null, firstSession: false, open: false }, headOf = { headPos: head.pos, headQuat: head.q, graphMoving: false, inside: false };
let lastT = 0, frameDt = 0.014, veil = 0, pulseAt = 0, firstSession = !prefs.askedHand;
renderer.setAnimationLoop((t, frame) => {
  const now = performance.now(), vr = !flat(), dt = frameDt = clamp((t - lastT) / 1000 || 0.014, 0.001, 0.1); if (vr) watchFrames((t - lastT) / 1000); lastT = t; renderer.info.reset(); readHead(frame);
  const s0 = stage; screen = !vr || onePicture(); stage = screen ? 'screen' : twoEyes() ? 'eyes' : 'head'; if (s0 !== stage) place(); let moving = S.moving;
  readInput(now, dt); powers.frame(dt, now); exit.frame(dt, !!powers.name && !flat() && !prefs.wrist); /* the glove has the way out, and B and Y; the large key comes only for who wears none */ carry.frame(dt, now); for (const x of app.things) x.frame(dt, now); if (!S.moving && powers.positions()) S.moving = far(S.pos, goalPos()); if (fold) foldTo(dt); if (S.moving) { S.moving = chase(S.pos, goalPos(), dt, fold ? 40 : growing > now ? 4 : powers.on?.rate || 9); view.setPositions(S.pos); } else if (sim.active && sim.step(dt, S.pos)) { view.setPositions(S.pos); moving = true; }
  const held = gestures.size > 0; if (space.step(dt, [...gestures.values()].some(g => !EDITING.has(g.verb)))) moving = true; if (!live() && !pose.to && !prefs.reduceMotion && S.G.nodes.length) { pose.yaw += dt * 0.07; moving = true; } if (stand()) moving = true; graph.position.copy(pose.pos); graph.scale.setScalar(pose.scale); graph.rotation.set(pose.pitch, pose.yaw, space.inside ? 0 : pose.roll, 'ZXY'); graph.updateWorldMatrix(true, true); watchRoom(now);
  if (S.chip?.until && now > S.chip.until) { S.chip = S.mode.peel ? peelChip() : null; touchUi(); } if (S.mode.peel && (moving || held)) peelNow(); if (S.busy?.ids.length && now - pulseAt > 1300) { pulseAt = now; view.pulse(indexes(S.busy.ids)); }
  watchBoards(); if (uiOld) refreshUi(); wear.frame(dt); if (masksOld || hover?.key !== paintedHover) { paintedHover = hover?.key; paintState(); } const wantVeil = ui.dialog() === 'settings' ? 0.25 : ui.dialog() || data.finding ? 0.65 : 0; /* a setting shows on the graph as it is changed */ if (veil !== wantVeil) { veil += (wantVeil - veil) * Math.min(1, dt * 9); if (Math.abs(veil - wantVeil) < 0.01) veil = wantVeil; view.setVeil(veil); }
  if (S.path?.follow) { const s = pointer(), h = hovers.get(s?.id); S.path.follow(view, whereId, s?.ray, h?.on === 'node' || h?.on === 'badge' ? whereId(h.id) : h?.on === 'panel' && h.dist > 0.05 ? h.dist : 0); } headOf.graphMoving = moving || held; headOf.inside = space.inside > 0 || !!powers.on?.clear; view.update(dt, headOf); if (room === plan && !S.moving && !fold && !stream && (counted.G !== S.G || counted.version !== view.tally.version)) { counted.G = S.G; counted.version = view.tally.version; counted.nodes = view.tally.nodes; counted.links = view.tally.links; touchUi(); } ui.update(dt); wheel.update(dt, prefs.reduceMotion);
  if (vr) { drawing.dark = theme === 'dark'; drawing.scale = screen ? 0.6 : 1; hands.draw(dt, drawing); labelOf.now = now; labelOf.firstSession = firstSession; labelOf.open = ui.dialog() === 'help'; labelOf.on = S.power && !labelOf.open ? false : null; /* a power gives the buttons other work, and hands that are held up would cover it */ labelOf.call = data.coach?.call || null; labelOf.skip = carry.hand || wear.hand; labelOf.clear = wear.clear; labels.update(dt, labelOf); feedback.listener(frameIn.head.p, frameIn.head.q); }
  else canvas.style.cursor = !live() ? 'pointer' : held ? 'grabbing' : LOOP.has(S.mode.tool) || S.mode.tool === 'brush' ? 'crosshair' : mouseHit.on === 'panel' ? mouseHit.control && !mouseHit.off ? 'pointer' : 'default' : mouseHit.on === 'empty' ? 'grab' : 'pointer';
  renderer.render(scene, camera); if (snapped) photograph(); stats.jsMs = stats.jsMs * 0.95 + (performance.now() - now) * 0.05; stats.draws = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
});
/** Takes the two pictures of a screenshot in two frames, so that neither of them is late by both. The first frames are for the note of the countdown to go. */
let shooting = null, snapped = null; function photograph() {
  const s = snapped; if (s.wait-- > 0) return; const what = s.todo.shift(); if (!what) return; const hide = what === 'all' ? [] : [ui.group, handle, fan.mesh, ...powers.hide(), ...app.things.flatMap(t => t.hide), ...wheel.parts(), ...wear.parts(), ...labels.parts(), ...hands.parts()];
  s.got[what] = lens.take({ pos: head.pos, quat: head.q, hide, ...(flat() && { aspect: innerWidth / innerHeight, fov: camera.fov }), ...(what === 'frame' && { through: s.through }) }); s.got[what].catch(s.fail); if (!s.todo.length) Promise.all(Object.entries(s.got).map(async ([k, c]) => [k, await c])).then(all => s.done(Object.fromEntries(all)), s.fail);
}
let paintedHover, growing = 0, pointing = null;
/** The hand that points: the one that moved or pressed last, and at first the main hand. */
const swing = new Map();
function pointer() {
  let best = null, most = 0; for (const s of frameIn.sources) { if (!s.tracked) continue; const m = swing.get(s.id) || { v: 0, d: [...s.ray.d] }, by = Math.hypot(s.ray.d[0] - m.d[0], s.ray.d[1] - m.d[1], s.ray.d[2] - m.d[2]); m.v = m.v * 0.92 + by; m.d[0] = s.ray.d[0]; m.d[1] = s.ray.d[1]; m.d[2] = s.ray.d[2]; swing.set(s.id, m); if (m.v > most) { most = m.v; best = s; } }
  const now = frameIn.sources.find(s => s.id === pointing && s.tracked) || frameIn.sources.find(s => s.hand === prefs.mainHand && s.tracked) || frameIn.sources[0]; if (best && best !== now && most > 0.05 && most > 3 * (swing.get(now?.id)?.v || 0)) { pointing = best.id; return best; } return now;
}

// ---------- session ----------------------------------------------------------------------------------
let starting = false, lessonDue = false, toModel = false;
/** The lesson of a first session. It speaks of nodes, so it waits until there are some. */
function beginLesson() { if (!lessonDue || flat() || !S.G.nodes.length || S.busy || toModel || room === plan) return; lessonDue = false; coach.start(); touchUi(); }
async function enterVR() {
  if (starting || !flat() || !navigator.xr) return false; starting = true; let session = null;
  try { // requestSession comes before any other await: the press that allows it expires
    const asked = navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] }); feedback.resume().catch(() => {}); session = await asked;
    session.addEventListener('end', onEnd); session.addEventListener('visibilitychange', () => { input.push({ type: 'visibility', state: session.visibilityState, t: performance.now() }); quality.skip = 60; if (session.visibilityState !== 'visible') store.flush(); });
    powers.stop('exit'); /* one that began on the page stands where the page looks */ handleAll(input.cancel('replaced')); mouse.reset(); needPlace = true; screen = onePicture(); stage = screen ? 'screen' : twoEyes() ? 'eyes' : 'head'; firstSession = !prefs.askedHand; await renderer.xr.setSession(session); renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => { needPlace = true; });
    const rates = session.supportedFrameRates; if (rates && [...rates].includes(72)) session.updateTargetFrameRate(72).catch(() => {}); VR.presenting = true; VR.error = null; quality.skip = 144; seenRoom = ''; refreshUi(); place(); space.fit(false); if (S.G.nodes.length) { growing = performance.now() + 1500; appear(); }
    lessonDue = firstSession && !prefs.coached && !coach.active; beginLesson(); touchUi(); return true;
  } catch (e) { session?.end().catch(() => {}); VR.error = e.message; say({ text: `VR did not start: ${e.message}`, error: true }); return false; } finally { starting = false; } // or the headset would refuse the next try
}
function onEnd() { VR.presenting = false; powers.stop('exit'); handleAll(input.cancel('blur')); hovers.clear(); hover = null; masksOld = true; hands.hide(); wheelAt.clear(); wheel.close(); fan.set(null); handle.visible = false; ui.closeMenu(); store.flush(); rig.position.set(0, EYE, 0); rig.rotation.y = 0; setTimeout(() => { resize(); place(); seenRoom = ''; space.fit(false); touchUi(); }); }
function resize() { if (!flat()) return; const aspect = innerWidth / innerHeight, open = live(); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = aspect; camera.fov = open ? clamp(2 * Math.atan(Math.max(Math.tan(29.5 * DEG), 1.09 / aspect)) / DEG, 40, 100) : 50; camera.position.set(0, EYE, 0); camera.rotation.set((open ? -5 : -4) * DEG, 0, 0); camera.scale.set(1, 1, 1); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); }
addEventListener('resize', resize); addEventListener('pagehide', () => store.flush()); document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') store.flush(); });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); store.flush(); setTimeout(() => { if (renderer.getContext().isContextLost()) location.reload(); }, 3000); });
$('#enter').onclick = () => enterVR(); $('#import').onclick = () => run({ cmd: 'query.import' }); $('#explore').onclick = () => { exploring = true; resize(); seenRoom = ''; space.fit(false); touchUi(); };
/** The other way in: straight to the data schema. The session is asked for first, because the press that allows it expires. */
$('#enter-model').onclick = async () => { toModel = true; try { if (await enterVR()) { for (const t = performance.now(); (S.busy || ops.running) && performance.now() - t < 90000;) await sleep(120); if (!flat()) await run({ cmd: 'model.open' }); } } finally { toModel = false; beginLesson(); } };

// ---------- start --------------------------------------------------------------------------------------
function useStyle() { style = createStyle({ cfg: S.cfg, schema: S.schema, icons: window.ICONS, saved: store.styles(), guessIcon }); shape = null; }
async function firstGraph() { begun.add(own); // what a new version took along wins, then ?viz=, then ?scene=, then what was open when the last session ended, then the first starter scene
  const viz = params.get('viz'), wanted = params.get('scene'), took = mine(), left = store.draft()?.source?.id; if (left && left !== S.source?.id) store.park(left); // it waits for its own source
  const kept = took && (took.source == null || took.source.id === S.source?.id) ? took : null, again = async (d, note) => { store.resume(d); await ops.replace(d.doc, { camera: d.camera }); space.measure(); space.fit(false); say(note); };
  if (kept) return again(kept, { text: 'The new version is here, with your graph', ms: 6000 }); if (viz) { const r = store.open(viz); if (r.ok) { await ops.replace(r.doc, { camera: r.camera }); space.measure(); space.restore(r.camera, false); return; } say({ text: r.message, error: true }); }
  if (scenesOf().some(s => s.id === wanted)) { await openScene(wanted, false); return; } if (wanted === 'none') return; const last = store.draft(), d = last && (last.source == null || last.source.id === S.source?.id) ? last : store.parked(S.source?.id); if (d) return again(d, { text: 'Your last graph is back', ms: 6000, action: { label: 'New', run: { cmd: 'view.new' } } });
  if (scenesOf().length) await openScene(scenesOf()[0].id, false); // never an empty room: the card for an empty canvas comes after New
}
async function boot() {
  let missed = '';
  const font = Promise.all([400, 500, 600].map(w => document.fonts.load(`${w} 20px GXRoboto`))).catch(() => {}), check = async () => { try { xrOk = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { xrOk = false; } resize(); }; await check(); navigator.xr?.addEventListener?.('devicechange', async () => { await check(); touchUi(); });
  for (;;) {
    try {
      S.cfg ||= await api('/api/styles'); if (!style) { await Promise.race([font, sleep(4000)]); useStyle(); setTheme(theme); S.phase = 'start'; usePrefs(); }
      S.status = await api('/api/status'); S.source = S.status.source || { id: 'neo4j', label: 'Neo4j', kind: 'neo4j' }; S.sources = S.status.sources || [S.source]; const last = lastSource(); if (last && last !== S.source.id && S.sources.some(s => s.id === last)) { const st = await api(`/api/status?on=${encodeURIComponent(last)}`).catch(() => null); missed = ''; if (st && !st.error) { S.status = st; S.source = st.source; } else missed = S.sources.find(s => s.id === last).label; }
      S.budget = applyBudget(S.status.budget, VR_LIMIT, S.session); if (S.status.error) throw new Error(S.status.error);
      if (!S.schema) { const of = S.source.id, wait = api('/api/schema', null, { ms: 120000 }).then(s => { if (S.source.id !== of) { if (kept.has(of)) kept.get(of).schema = s; return; } const late = S.phase === 'on'; S.schema = s; if (late) { useStyle(); rebuild(); } }, () => {}); await Promise.race([wait, sleep(2500)]); useStyle(); } // a slow first build must not hold up the graph
      S.phase = 'on'; S.ready = true; rebuild(); await firstGraph(); if (missed) say({ text: `${missed} does not answer, so this is ${S.source.label}. Your ${missed} graph is kept.`, ms: 9000 }); break;
    } catch (e) { console.info('vr start:', e.message); S.ready = false; S.phase = 'start'; setOnline(false, await whyDown()); await sleep(3000); }
  }
  setOnline(true); VR.ready = true; touchUi(); const of = S.source; void readQueries().then(q => { if (S.source === of) { S.queries = q; touchUi(); } }); store.onWrite(({ result }) => { if (!result.ok) say({ text: result.message, error: true, ms: 6000 }); touchUi(); });
}
// tools/quest.py opens the page with ?quest=1 and learns from these pings that it is on screen.
/** A page stays open in the headset for days. When the files on the Mac have changed it loads again, but never while it is worn in VR. */
let version = null, next = null, stale = false; const MINE = 'gx:vr:mine', DRAFT = 'gx:vr:draft';
async function newer(v) {
  if (!v) return; version ??= v; if (v === version) { next = null; return; } if (v !== next) { next = v; return; } // twice the same, or the files are still being replaced
  if (!stale) { stale = true; touchUi(); if (!flat()) say({ text: 'There is a new version. It loads when you leave VR.', ms: 6000 }); }
  if (flat() && !starting && !S.busy && VR.ready && !modal() && !gestures.size && !store.queue().length) await loadNew();
}
/** The graph of this tab goes along: another tab may have written the shared draft since. */
async function loadNew() {
  try { const r = await fetch(location.href, { signal: AbortSignal.timeout(4000) }); if (!r.ok || !/html/.test(r.headers.get('Content-Type') || '')) return false; } catch { return false; } if (!flat() || starting) return false;
  if (room === plan) enter('graph'); keep(); if (!store.flush().ok) return false; try { const d = localStorage.getItem(DRAFT); if (d && store.draft()?.source?.id === S.source?.id) sessionStorage.setItem(MINE, d); } catch { return false; } location.reload(); return true;
}
/** The source of the graph that comes back when the page opens, so that a page left on Wiz opens on Wiz. */
function lastSource() { const viz = params.get('viz'); if (viz) return store.sourceOf(viz); if (params.get('scene')) return null; try { return JSON.parse(sessionStorage.getItem(MINE))?.source?.id || store.lastSource() || store.draft()?.source?.id || null; } catch { return store.lastSource(); } }
/** What loadNew() took along, once. */
function mine() { try { const d = sessionStorage.getItem(MINE); if (!d) return null; sessionStorage.removeItem(MINE); localStorage.setItem(DRAFT, d); return store.draft(); } catch { return null; } }
if (params.has('quest')) {
  const ping = () => fetch('/quest/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visible: document.visibilityState === 'visible', ready: VR.ready, presenting: VR.presenting, error: VR.error, xr: xrOk, nodes: S.G.nodes.length, stats }), signal: AbortSignal.timeout(2500) }).then(async r => { if (!S.online && r.ok && VR.ready) setOnline(true); newer((await r.json().catch(() => null))?.version); }, () => { if (VR.ready) setOnline(false, 'Reconnecting to your Mac. The graph still works; expand and search need the cable.'); });
  setInterval(ping, 3000); ping(); document.addEventListener('visibilitychange', ping);
}

// ---------- probes for the tests and for emulate.js ------------------------------------------------------
window.enterVR = enterVR; const AIM = { node: 1.5 * DEG, link: 0.9 * DEG, badge: 1.25 * DEG, stickyKey: null, peek: false }, aimBy = () => hands.bare ? { ...AIM, node: 2.5 * DEG, link: 1.5 * DEG } : AIM, plain = r => ({ o: r.origin.toArray(), d: r.direction.toArray() });
Object.assign(VR, {
  /** The shelves of Layers, for the tests: how far each is open while they unfold, the one whose name is pointed at, where each name stands in the world, and what is on it. */
  folding: () => (fold ? [...fold.open] : null), onBoard: () => onBoard, boardPoints: () => (floors ? view.floorPoints() : signs.points()).map(p => p.toArray()), shelf: k => S.G.nodes.filter((d, i) => shelves?.of[i] === k && !S.G.hidden[i]).map(d => d.id),
  powers, wheel, wear, hands, enterVR, run, ui, sim, input, history, store, ops, camera, space, view: pose, graphView: view, app, masks: () => shown, gestures, coach, labels, model, setSel, scenes: SCENES, G: () => S.G, id: i => S.G.nodes[i]?.id, index: id => S.G.index.get(id) ?? -1, sel: () => ({ nodes: [...S.sel.nodes], edges: [...S.sel.edges] }), style: n => ({ color: style.node(n).color, caption: style.nodeCaption(n) }), theme: () => theme,
  get panels() { return ui.panels; }, world: i => worldOf(i), radius: i => view.radius(i) * pose.scale, buttonAt: (name, id) => { const w = ui.buttonWorld(name, id); return w && new THREE.Vector3(...w); }, reveal: (name, id) => ui.reveal(name, id), typing: () => !!ui.typing(), typeKey: (key, e) => onKey(e?.key ? e : { key }), finderOpen: () => data.finding,
  idle: () => VR.ready && !(roomWaits && live() && S.mode.tool === 'point' && !S.mode.mods.add && !S.mode.mods.near && S.chip?.kind !== 'loop' && !modal() && !ui.menuOpen()) && !S.moving && !S.busy && !laying && !stream && !pose.to && !sim.active && !uiOld && gestures.size === 0 && ui.group.children.length > 0,
  aimDepth: ray => { const h = hit(plain(ray), { ...AIM, node: DEG, link: 0.7 * DEG }); return h.dist > 0 ? h.dist : null; }, target: ray => { const h = hit(plain(ray), aimBy()); return { key: h.key === 'empty' ? '' : h.key, node: h.on === 'node' || h.on === 'badge' ? S.G.index.get(h.id) ?? -1 : -1, far: h.dist, panel: h.on === 'panel', id: h.id }; }, tips: side => frameIn.sources.find(q => q.hand === side)?.joints?.indexTip || null, hovers: () => [...hovers].map(([src, h]) => ({ src, key: h.key })), room: space.room, goal: space.goal, framed: () => space.framed,
  /** A world point of a curve that a ray from the eye, or from a given place, reaches first, or null. */
  linkAt: (k, from) => { const o = from || head.pos.toArray(); for (const u of [0.5, 0.42, 0.58, 0.35, 0.65, 0.28, 0.72]) { const p = view.linkPoint(k, u); if (!p) continue; const w = p.isVector3 ? p.clone() : new THREE.Vector3(...p), d = w.clone().sub(v1.fromArray(o)).normalize().toArray(), h = hit({ o, d }, AIM); if (h.on === 'link' && h.id === S.G.curves[k].key) return w; } return null; },
  /** Nodes a ray from the eye reaches, nearest the middle first. */
  pickable: from => { const o = from || head.pos.toArray(), out = []; S.G.nodes.forEach((n, i) => { if (S.G.hidden[i] || S.sel.nodes.has(n.id)) return; const d = worldOf(i).sub(v1.fromArray(o)).normalize(), h = hit({ o, d: d.toArray() }, { ...AIM, link: 0 }); if (h.on === 'node' && h.id === n.id) out.push([Math.hypot(d.x, d.y + 0.05), i]); }); return out.sort((a, b) => a[0] - b[0]).map(x => x[1]); },
});
resize(); boot();
