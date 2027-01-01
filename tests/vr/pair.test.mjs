// What the two gloves say (static/vr/pair.js), when the display on the hand that points opens, and that nothing is lost when glove.js does not come.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boards, createPair } from '../../static/vr/pair.js';
import { TOOL } from '../../static/vr/wrist.js';

const pocket = (id, source = 'neo4j') => ({ node: { id, labels: ['Host'], category: 'Host', props: {} }, source: { id: source, label: source }, n: 0 }), KEYS = ['search', 'filters', 'home', 'photo'];
const model = ({ S = {}, n = 164, sel = [], pockets = [null, null, null], wrist = {}, data = {} } = {}) => { const nodes = Array.from({ length: Math.max(3, S.room === 'model' ? n : 3) }, (_, i) => ({ id: `n${i}`, kind: 'node', category: 'Host', labels: ['Host'], props: { state: 'running' }, count: 12 }));
  return { S: { room: 'graph', source: { id: 'neo4j', label: 'Neo4j' }, sources: [], online: true, prefs: { wristKeys: KEYS }, ...S }, G: { nodes, counts: { nodes: n }, groups: [], curves: [], curveOf: new Map(), doc: { layout: { name: 'force' }, nodes: new Map(nodes.map(q => [q.id, q])), hubs: new Map(), raw: new Map() } }, sel: { nodes: new Set(sel), edges: new Set() }, history: { canUndo: false }, data: { wrist: { holding: false, target: -1, replaces: false, pockets, ...wrist }, ...data }, style: { node: () => ({ color: '#123456', icon: 'Server', letter: 'H' }), cat: () => ({ color: '#123456', icon: 'Server' }), nodeCaption: q => q.id } }; };

test('the glove that changes the picture has one number, one word, six layouts, seven powers and Undo', () => {
  const { shape: a } = boards(model()); assert.deepEqual([a.count, a.unit, a.looks.length, a.powers.length, a.undo.off, a.power], ['164', 'nodes', 6, 7, true, null]); assert.deepEqual(a.looks.filter(q => q.on).map(q => q.id), ['force']); assert.equal(boards(model({ n: 1 })).shape.unit, 'node'); assert.ok(a.powers.every(p => !p.off && p.label.length < 13));
  const m = boards(model({ S: { room: 'model' }, n: 1204, data: { datamodel: { area: '*', model: { total: 2310, left: 1106, nodes: new Map() } } } })).shape; assert.deepEqual([m.count, m.unit, m.powers.length], ['1,204', 'types', 7]);
});
test('it says what is going on: a layout, a load, no connection, a power', () => {
  const of = S => boards(model({ S })).shape; assert.equal(of({ looking: 'radial' }).busy, 'Arranging'); assert.equal(of({ busy: { label: 'Loading…' } }).busy, 'Loading…'); assert.equal(of({ online: false }).connected, false);
  const p = of({ power: 'shockwave' }); assert.equal(p.power.label, 'Shockwave'); assert.equal(p.show, 'shockwave'); assert.deepEqual(p.zones.map(z => z.id), ['exit']); assert.ok(boards(model({ wrist: { holding: true } })).shape.holding);
});
test('the glove that points says what is selected: its name, its kind, how many', () => {
  const of = m => boards(m).work, none = of(model()), one = of(model({ sel: ['n1'] })), two = of(model({ sel: ['n1', 'n2'] })); assert.deepEqual([none.pick.n, none.pick.name, none.tool.label], [0, 'Nothing selected', 'Point']); assert.deepEqual([one.pick.n, one.pick.name, one.pick.sub, one.pick.look.icon], [1, 'n1', 'Host · running', 'Server']); assert.deepEqual([two.pick.count, two.pick.name, two.pick.sub], ['2', '2 selected', '2 Host']);
  assert.deepEqual(one.acts.map(a => a.label), ['Expand', 'Details', 'Bring here', 'Hide', 'Keep']); assert.ok(two.acts[4].off, 'a pocket keeps one node'); assert.deepEqual(none.acts.map(a => a.label), ['Source', 'Settings', 'Data schema', 'Redo', 'Help']); assert.deepEqual(one.keys.map(k => k.label), ['Search', 'Filters', 'Reset view', 'Photo']);
});
test('pockets say which source they are from, and the same state gives the same board, or it is painted again', () => {
  const m = () => model({ pockets: [pocket('a'), pocket('b', 'other'), pocket('c')] }), w = boards(m()).work; assert.deepEqual(w.pockets.map(p => [p.label, p.here]), [['a', true], ['b', false], ['c', true]]); assert.equal(w.path.off, false); assert.equal(boards(model({ pockets: [pocket('a'), pocket('b', 'other'), null] })).work.path.off, true); assert.equal(JSON.stringify(w), JSON.stringify(boards(m()).work));
  const c = boards(model({ pockets: [pocket('a'), pocket('b'), pocket('c')] }), [0]).work; assert.equal(c.path.label, 'Press one more'); assert.equal(c.pockets[0].chosen, true); assert.doesNotMatch(JSON.stringify(w), /"do"|"cmd"/);
});

const V = () => ({ x: 0, y: 0, z: 0, clone() { return V(); }, set(x, y, z) { Object.assign(this, { x, y, z }); return this; }, fromArray(a) { return this.set(...a); }, toArray(a = []) { a[0] = this.x; a[1] = this.y; a[2] = this.z; return a; }, sub(b) { return this.set(this.x - b.x, this.y - b.y, this.z - b.z); }, applyQuaternion() { return this; }, angleTo: () => 9, distanceTo: () => 9 });
/** Two hands: the left one, which presses, and the right one, which points. arm: how the right one is held. */
function rig(load, prefs = {}) {
  const panels = {}, panel = n => panels[n] ||= { list: {}, state: {}, ph: 900, pw: 1080, covered: false, cover(on) { this.covered = on; } }, hand = (i, handedness) => ({ i, seen: true, hit: null, ray: null, gloved: false, source: { handedness, gamepad: { buttons: [{ value: 0 }, { value: 0 }] } }, beam: { material: {} } }), arm = { at: [0.05, 1.3, -0.38], along: [-1, 0, 0], back: [0, 0.6, 0.8], face: null };
  const head = V(); head.set(0, 1.6, 0); const p = { wrist: true, cuff: true, knowsWrist: true, reduceMotion: true, mainHand: 'right', ...prefs }, data = { wrist: { holding: false, target: -1, pockets: [null, null, null] } }, told = [], env = { scene: {}, renderer: { debug: {}, initTexture() {} }, head: { pos: head, q: null }, ui: { panel, isOpen: () => false, menuOpen: () => false, dialog: () => env.window || null, hang: (...a) => told.push(a), poke: () => null }, hands: { slots: [hand(0, 'left'), hand(1, 'right')], joint: () => false, palm: () => false, wrist(i, out) { if (i !== 1) return false; Object.assign(out, arm, { hand: 'right' }); return true; } }, carry: { seen: true, pose: { hand: 'left', at: [0, 0, 0] }, watch: { state: { on: false, at: [0, 0, 0], eye: [0, 0, 0] } } }, powers: { name: null, bar: () => ({ keys: [] }) }, data, S: { room: 'graph' }, prefs: () => p, flat: () => false, modal: () => env.dialog, dialog: false, coaching: () => false, setPref() {}, touch() {}, cue() {}, theme: () => 'dark', icons: {} };
  const wear = createPair(env, load), run = ms => { for (let t = 0; t < ms; t += 14) wear.frame(0.014); return !!data.wrist.kit; }; return { wear, env, arm, run, panel, prefs: p, data };
}
const glove = over => { const got = { seen: [], gone: false }, roles = { shape: { k: 0, glove: {} }, work: { k: 0, glove: {} } }; return { got, load: async () => ({ createGloves: () => ({ roles, open: false, front() {}, dress: (r, s) => !!s, update: (r, s) => got.seen.push([r, { ...s }]), parts: () => [], setTheme() {}, state: () => ({}), dispose() { got.gone = true; }, ...over }) }) }; }, tick = () => new Promise(r => setTimeout(r, 5));
test('the wrist of the hand that points opens when it is held to be read, with gloves and without', async () => {
  for (const load of [glove().load, () => Promise.reject(new Error('404'))]) { const r = rig(load); await tick(); r.wear.refresh(model()); assert.equal(r.run(TOOL.openMs * 0.8), false, 'not at a glance'); assert.equal(r.run(200), true); assert.equal(r.wear.slot, 1); assert.equal(r.wear.hand, 'right'); r.arm.along = [0, 0, -1]; r.run(2000); assert.equal(r.data.wrist.kit, false, 'it points again'); }
});
test('it stays shut while that hand works, a power runs, the other menu is open, or a dialog asks', async () => {
  const shut = async f => { const r = rig(glove().load); await tick(); r.wear.refresh(model()); f(r); assert.equal(r.run(1500), false, String(f)); };
  for (const f of [r => { r.arm.along = [0, 0, -1]; }, r => { r.arm.along = [-0.6, 0, -0.8]; }, r => { r.arm.back = [0, -0.6, -0.8]; }, r => { r.env.hands.slots[1].source.gamepad.buttons[0].value = 1; }, r => { r.env.powers.name = 'web'; r.env.powers.uses = () => true; }, r => { r.env.carry.watch.state.on = true; }, r => { r.env.dialog = true; }, r => { r.prefs.wrist = false; }, r => { r.env.hands.slots[0].source = null; }]) await shut(f);
  const r = rig(glove().load); await tick(); r.wear.refresh(model()); const { buttons } = r.env.hands.slots[1].source.gamepad; buttons[0].value = 1; r.run(500); buttons[0].value = 0; assert.equal(r.run(TOOL.quietMs * 0.9), false, 'just after a press it is still at work'); assert.equal(r.run(600), true);
});
test('a window that it opened stands in its place, and turned again it opens beside that window', async () => {
  const r = rig(glove().load); await tick(); r.wear.refresh(model()); assert.equal(r.run(1500), true); r.env.window = { name: 'settings' }; assert.equal(r.run(100), false, 'it hangs in front of the window'); const { along } = r.arm; r.arm.along = [0, 0, -1]; r.run(1500); r.arm.along = along; assert.equal(r.run(1500), true, 'the window locks it');
});
test('the panels are covered while the gloves are worn, and a new board comes only when something changed', async () => {
  const { got, load } = glove(), r = rig(load); r.wear.refresh(model()); r.wear.frame(0.01); assert.equal(r.panel('wrist').covered, false, 'not before they are there'); await tick(); r.wear.frame(0.01); const a = r.wear.board, b = r.wear.kitBoard; assert.ok(a.looks && b.acts); assert.ok(r.panel('wrist').covered && r.panel('kit').covered && r.data.wrist.pair);
  r.wear.refresh(model()); r.wear.frame(0.01); assert.equal(r.wear.board, a); assert.equal(r.wear.kitBoard, b); r.wear.refresh(model({ sel: ['n1'] })); r.wear.frame(0.01); assert.equal(r.wear.board, a, 'the other glove has nothing new to paint'); assert.notEqual(r.wear.kitBoard, b);
  for (const key of ['cuff', 'wrist']) { r.prefs[key] = false; r.wear.frame(0.01); assert.equal(r.panel('kit').covered, false); assert.equal(got.seen.at(-1)[1].on, false); r.prefs[key] = true; r.wear.frame(0.01); assert.ok(r.panel('kit').covered); }
});
test('glove.js that does not load, throws in a frame, or has its shader refused leaves the plain panels', async () => {
  const a = rig(() => Promise.reject(new Error('404'))); a.wear.refresh(model()); await tick(); a.wear.frame(0.01); assert.equal(a.wear.why, '404'); assert.equal(a.panel('wrist').covered, false); assert.deepEqual(a.wear.parts(), []); assert.equal(a.wear.clear, null);
  const g = glove({ update() { throw new Error('lost'); } }), b = rig(g.load); b.wear.refresh(model()); await tick(); b.wear.frame(0.01); assert.equal(b.wear.why, 'lost'); assert.equal(b.panel('kit').covered, false); assert.ok(g.got.gone && !b.data.wrist.pair); b.wear.frame(0.01); b.wear.setTheme('light');
  for (const src of ['uniform vec4 P[20];', 'uniform mat4 B[27];', 'uniform float arch;']) { const d = rig(glove().load); await tick(); d.wear.refresh(model()); d.wear.frame(0.01); d.env.renderer.debug.onShaderError({ getShaderSource: () => src, getShaderInfoLog: () => 'no' }); d.wear.frame(0.01); assert.equal(d.panel('wrist').covered, false, 'a refused shader throws nothing'); assert.match(d.wear.why, /shader/); }
});
