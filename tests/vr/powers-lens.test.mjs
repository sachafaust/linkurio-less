// What reaches the graph while a power runs: powers.js as a lens on top of it, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../../static/vendor/three.module.js';
import { createPowers } from '../../static/vr/powers.js';

const sel = (...nodes) => ({ nodes: new Set(nodes), edges: new Set() });
function rig(room = 'graph') {
  const S = { room, sel: sel(), G: { nodes: [{ id: 'a' }], curves: [] }, pos: new Float32Array(3), rest: new Float32Array(3), power: null, busy: null }, pose = { pos: new THREE.Vector3(), roll: 0 }, log = { started: 0 }, state = { taken: false, menu: false };
  const kit = { THREE, S, pose, prefs: {}, sources: () => [], source: () => null, shape: () => null, kind: () => 'controller', refuse: () => false, before() {}, after() {}, letGo() {}, unread() {}, taken: () => state.taken, repaint() {}, touch() {}, cue() {}, say() {}, captions: () => 0, view: { labelBudget() {}, setPositions() {} },
    ui: { menuOpen: () => state.menu, dialog: () => null }, app: { setSel: s => { S.sel = s || sel(); } }, space: { goal: () => ({ pos: new THREE.Vector3() }), framed: true, inside: 0, restore() {}, fit() {} } };
  const powers = createPowers(kit); return { S, powers, log, state, kit };
}
/** Puts a power of the test in the place of a real one. */
async function run(r, power, name = 'night') { const { SKILLS } = await import('../../static/vr/powers.js'), d = SKILLS.find(p => p.name === name), was = { start: d.start, needs: d.needs }; d.start = () => { r.log.started++; return power; }; d.needs = null; const ok = r.powers.start(name); return () => { r.powers.stop(); Object.assign(d, was); assert.ok(ok); }; }
const at = (type, more = {}) => ({ type, src: 1, kind: 'controller', hit: { on: 'node', id: 'a' }, ...more }), drag = (phase, more) => at('drag', { id: 7, verb: 'node', phase, ...more });

test('what a power does not take reaches the graph: presses, menus, links and drags', async () => {
  const r = rig(), end = await run(r, { intent: () => false }); for (const type of ['press', 'tap', 'menu', 'menu-run', 'hold', 'peek', 'history', 'locate']) assert.equal(r.powers.intent(at(type)), false, type);
  for (const verb of ['node', 'badge', 'stroke', 'turn']) for (const phase of ['start', 'move', 'end']) assert.equal(r.powers.intent(drag(phase, { verb })), false, `${verb} ${phase}`); end();
});
test('a press that the power took is its own to the end, and tells when it met something of the power', async () => {
  const r = rig(); let own = true; const end = await run(r, { intent: i => i.type === 'press' && ((i.own = own), true) }); r.powers.intent(at('press')); assert.equal(r.powers.intent(at('menu', { by: 'hold' })), true, 'a held press on the power opened a menu'); assert.equal(r.powers.intent(drag('start')), true); assert.equal(r.powers.intent(drag('move')), true); const tap = at('tap'); assert.equal(r.powers.intent(tap), true); assert.equal(tap.own, true);
  own = false; r.powers.intent(at('press')); const next = at('tap'); assert.equal(r.powers.intent(next), true); assert.ok(!next.own); assert.equal(r.powers.intent(at('tap')), false, 'it is over with the tap'); end();
});
test('a tap that the power takes itself still knows what its press met', async () => {
  const r = rig(), end = await run(r, { intent: i => (i.type === 'press' ? (i.own = true) : i.type === 'tap') }); r.powers.intent(at('press')); const tap = at('tap'); assert.equal(r.powers.intent(tap), true); assert.equal(tap.own, true); end();
});
test('nodes that the power places cannot be dragged, and a drag ends when it begins to', async () => {
  let places = new Float32Array(3); const r = rig(), end = await run(r, { positions: () => places }); assert.equal(r.powers.intent(drag('start')), true); r.powers.intent(drag('end')); places = null; assert.equal(r.powers.intent(drag('start')), false); places = new Float32Array(3);
  const move = drag('move'); assert.equal(r.powers.intent(move), false); assert.equal(move.phase, 'cancel', 'the places of the power would be kept as the layout'); assert.equal(r.powers.intent(drag('move')), true); end();
});
test('a power comes back on the graph that changed, once, and not when the wearer moved on', async () => {
  for (const [name, f, times] of [['it comes back', () => {}, 2], ['close', r => assert.equal(r.powers.forget(), true), 1], ['a tool or a path', r => { r.state.taken = true; }, 1], ['another room', r => { r.S.room = 'model'; }, 1], ['stopped', r => r.powers.stop('exit'), 1]]) {
    const r = rig(), end = await run(r, { changed: () => false }); r.S.busy = {}; r.powers.changed(r.S.G); assert.equal(r.powers.name, null); r.powers.frame(0.01, 1); assert.equal(r.log.started, 1, 'while the graph is still laid out'); f(r); r.S.busy = null; for (let i = 0; i < 3; i++) r.powers.frame(0.01, 2); assert.equal(r.log.started, times, name); end();
  }
});
