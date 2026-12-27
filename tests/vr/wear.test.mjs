// What the cuff and its menu say (static/vr/wear.js), and that nothing is lost when glove.js does not come.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWear, faceOf, words } from '../../static/vr/wear.js';

const boardPlan = (face, { looks = [], tools = [] } = {}) => ({ w: 24, h: 20, zones: [...looks, ...tools].map(id => ({ id })) }); // glove.js itself needs three

const pocket = (id, source = 'neo4j') => ({ node: { id, labels: ['Host'], category: 'Host', props: {} }, source: { id: source, label: source }, n: 0 });
const model = ({ S = {}, nodes = 3, counts = { nodes: 164 }, sel = 0, pockets = [null, null, null], wrist = {}, data = {} } = {}) => ({ S: { room: 'graph', source: { id: 'neo4j', label: 'Neo4j' }, online: true, prefs: { wristKeys: ['undo', 'filters', 'powers', 'home'] }, ...S }, G: { nodes: Array(nodes).fill({}), counts, doc: { layout: { name: 'force' } } }, sel: { nodes: new Set(Array(sel).keys()) }, history: { canUndo: false }, data: { wrist: { holding: false, target: -1, replaces: false, pockets, ...wrist }, ...data }, style: { node: () => ({ color: '#123456', icon: 'Server', letter: 'H' }), nodeCaption: n => n.id } });

test('the readout has one number and one word, in both rooms', () => {
  const a = words(model()); assert.deepEqual([a.count, a.unit, a.selected, a.note], ['164', 'nodes', null, '164 nodes']); assert.equal(words(model({ counts: { nodes: 1 } })).unit, 'node'); assert.equal(words(model({ sel: 3 })).selected, '3');
  const m = words(model({ S: { room: 'model' }, nodes: 1204, data: { datamodel: { area: '*', model: { total: 2310, left: 1106, nodes: new Map() } } } })); assert.deepEqual([m.count, m.unit, m.place], ['1,204', 'categories', 'Data model']); assert.match(m.note, /1,204 of 2,310/); for (const w of [a.unit, m.unit]) assert.doesNotMatch(w, / /);
});
test('it says what is going on: a layout, a load, no connection, a power', () => {
  assert.equal(words(model({ S: { looking: 'radial' } })).busy, 'Arranging'); assert.equal(words(model({ S: { busy: { label: 'Loading…' } } })).busy, 'Loading…'); assert.equal(words(model({ S: { online: false } })).connected, false);
  const p = model({ S: { power: 'shockwave' } }), w = words(p, { tools: [{ id: 'a', label: 'Again', icon: 'Undo', do() {}, off: 'Not now' }] }); assert.equal(faceOf(p), 'power'); assert.equal(w.power.label, 'Shockwave'); assert.deepEqual(w.power.tools, [{ id: 'a', label: 'Again', icon: 'Undo', on: false, off: true }]); assert.equal(words(model()).power, null);
});
test('six looks with exactly one lit, four keys, and pockets that say which source they are from', () => {
  const w = words(model({ pockets: [pocket('a'), pocket('b', 'other'), null] }), { choose: [0] }); assert.equal(w.looks.length, 6); assert.deepEqual(w.looks.filter(q => q.on).map(q => q.id), ['force']); assert.deepEqual(w.keys.map(k => k.label), ['Undo', 'Filters', 'Powers', 'Reset view']); assert.equal(w.keys[0].off, true);
  assert.deepEqual(w.pockets.map(p => p && [p.label, p.here, p.chosen]), [['a', true, true], ['b', false, false], null]); assert.deepEqual([w.path.label, w.path.on, w.path.off], ['Press one more', true, true]); assert.equal(words(model({ pockets: [pocket('a'), pocket('b'), null] })).path.off, false); assert.equal(faceOf(model({ wrist: { holding: true } })), 'pockets');
  assert.equal(JSON.stringify(w), JSON.stringify(words(model({ pockets: [pocket('a'), pocket('b', 'other'), null] }), { choose: [0] })), 'the same state has to give the same board, or it is painted again');
});

function rig(load, prefs = { wrist: true, cuff: true, knowsWrist: true, reduceMotion: false }) {
  const covers = [], panel = { list: {}, state: {}, covered: false, cover(on) { if (on !== this.covered) covers.push(on); this.covered = on; } }, V = { clone: () => V, toArray: a => a }, env = { scene: {}, renderer: { debug: {}, info: { memory: {}, programs: [] } }, ui: { panel: () => panel }, hands: { slots: [], joint: () => false }, carry: { seen: true, pose: { hand: 'left' }, watch: { state: { on: false, at: [0, 0, 0], eye: [0, 0, 0] } }, pockets: { count: 0 } }, head: { pos: V }, powers: { bar: () => ({}) }, theme: () => 'dark', prefs: () => prefs, coaching: () => false, setPref() {}, cue() {}, touch() {} };
  return { wear: createWear(env, load), panel, covers, prefs, env };
}
const glove = over => { const got = { plans: [], seen: [], gone: false }; return { got, M: { boardPlan: boardPlan, boardOf: (p, face, more) => boardPlan(face, more), createGlove: () => ({ prepare: p => got.plans.push(p), update: s => got.seen.push({ ...s }), parts: () => [], dispose() { got.gone = true; }, ...over }) } }; };
const tick = () => new Promise(r => setTimeout(r));
test('the panel is covered while the cuff is worn, and a new board comes only when something changed', async () => {
  const { M, got } = glove(), { wear, panel, prefs } = rig(async () => M); assert.equal(panel.covered, false); wear.refresh(model()); wear.frame(0.01); assert.equal(panel.covered, false, 'not before it is there'); await tick(); assert.equal(got.plans.length, 6);
  wear.frame(0.01); const first = wear.board; assert.ok(first.looks); assert.equal(panel.covered, true); wear.refresh(model()); wear.frame(0.01); assert.equal(wear.board, first); wear.refresh(model({ sel: 1 })); wear.frame(0.01); assert.notEqual(wear.board, first);
  for (const key of ['cuff', 'wrist']) { prefs[key] = false; wear.frame(0.01); assert.equal(panel.covered, false); assert.equal(got.seen.at(-1).seen, false); prefs[key] = true; wear.frame(0.01); assert.equal(panel.covered, true); }
});
test('glove.js that does not load, or throws in a frame, leaves the panel', async () => {
  const a = rig(() => Promise.reject(new Error('404'))); a.wear.refresh(model()); await tick(); a.wear.frame(0.01); assert.equal(a.wear.why, '404'); assert.equal(a.panel.covered, false); assert.deepEqual(a.wear.parts(), []); assert.equal(a.wear.clear, null);
  const { M, got } = glove({ update() { throw new Error('lost'); } }), b = rig(async () => M); b.wear.refresh(model()); await tick(); b.wear.frame(0.01); assert.equal(b.wear.why, 'lost'); assert.equal(b.panel.covered, false); assert.ok(got.gone); b.wear.frame(0.01); b.wear.setTheme('light');
  const c = glove(), d = rig(async () => c.M); await tick(); d.wear.refresh(model()); d.wear.frame(0.01); d.env.renderer.debug.onShaderError({ getShaderSource: () => 'uniform vec4 P[18];' }); d.wear.frame(0.01); assert.equal(d.panel.covered, false, 'a refused shader throws nothing'); assert.match(d.wear.why, /shader/);
});
