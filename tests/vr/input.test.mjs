// input.js against made-up frames at 72 Hz, shaped like what a Quest 2 sends: events first, then the poses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput, TUNE, BINDINGS } from '../../static/vr/input.js';

const RAD = Math.PI / 180, STEP = 1000 / 72, TOUCH = 'oculus-touch-v2', HAND = 'generic-hand-select';
const hit = (on, key, more = {}) => ({ on, key, id: null, ids: [], kind: null, panel: null, control: null, drag: 'none', off: false, dist: 1.5, point: [0, 1.5, -1.5], ...more });
const empty = () => hit('empty', 'empty', { dist: 0 });
const node = (id = 'a') => hit('node', 'node/' + id, { id, kind: 'node' });
const link = () => hit('link', 'link/l1', { id: 'l1', ids: ['r1'] });
const panel = (control, more = {}) => hit('panel', `panel/${more.panel || 'layout'}/${control}`, { panel: 'layout', control, ...more });
const dir = (yaw = 0) => [Math.sin(yaw * RAD), 0, -Math.cos(yaw * RAD)];

/** A wearer. `r` and `l` are the two sources; change them, then run(). */
function world({ kind = 'controller', main = 'right', ctx = {}, probe, kinds = [kind, kind] } = {}) {
  const input = createInput({ main, probe }), all = [];
  const make = (id, hand, k) => ({ id, hand, kind: k, profile: k === 'hand' ? HAND : TOUCH, tracked: true, there: true, yaw: 0, pos: [hand === 'left' ? -0.2 : 0.2, 1.2, -0.3], hit: empty(), near: null, poke: null, palm: [0, 0, -1],
    down: false, value: 0, squeeze: false, stick: [0, 0], b: {} });
  const w = { input, all, t: 1000, ctx: { typing: false, dialog: false, menu: false, tool: 'point', peel: false, selection: 0, path: false, busy: false, ready: true, blocked: null, ...ctx }, r: make(0, 'right', kinds[1]), l: make(1, 'left', kinds[0]) };
  const sample = s => {
    const buttons = Array.from({ length: s.kind === 'hand' ? 10 : 7 }, (_, i) => ({ pressed: i === 0 ? s.down : i === 1 ? s.squeeze : !!s.b[i], touched: false, value: i === 0 ? (s.down ? 1 : s.value) : i === 1 && s.squeeze ? s.firm ?? 1 : 0 }));
    return { id: s.id, hand: s.hand, kind: s.kind, profile: s.profile, tracked: s.tracked, ray: { o: [...s.pos], d: dir(s.yaw) }, grip: { p: [...s.pos], q: [0, 0, 0, 1] }, buttons, axes: [0, 0, ...s.stick], joints: s.kind === 'hand' ? { pinch: [...s.pos], indexTip: [...s.pos], palm: s.palm } : null, hit: s.hit, near: s.near, poke: s.poke };
  };
  w.frame = () => { w.t += STEP; const got = input.update({ t: w.t, dt: STEP / 1000, head: { p: [0, 1.6, 0], q: [0, 0, 0, 1] }, ctx: w.ctx, sources: [w.r, w.l].filter(s => s.there).map(sample) }); all.push(...got); return got; };
  w.run = ms => { const got = []; for (let n = Math.max(1, Math.round(ms / STEP)); n--;) got.push(...w.frame()); return got; };
  const ev = (type, s) => input.push({ type, source: s.id, t: w.t + STEP });
  w.press = s => { s.down = true; ev('selectstart', s); return w.frame(); };
  w.release = s => { s.down = false; ev('select', s); ev('selectend', s); return w.frame(); };
  w.cut = s => { s.down = false; ev('selectend', s); return w.frame(); };
  w.grip = (s, on) => { s.squeeze = on; ev(on ? 'squeezestart' : 'squeezeend', s); const got = w.frame(); if (on && s.kind === 'controller') { s.pos[0] += 0.011; got.push(...w.frame()); } return got; }; // a firm grip and a hand that moves
  w.see = state => { input.push({ type: 'visibility', state, t: w.t + STEP }); return w.frame(); };
  w.tap = (s, ms = 60) => [...w.press(s), ...w.run(ms), ...w.release(s)];
  w.button = (s, i, ms = 80) => { s.b[i] = true; const got = w.run(ms); s.b[i] = false; return [...got, ...w.frame()]; };
  w.turnBy = (s, deg, ms = 150) => { const n = Math.max(1, Math.round(ms / STEP)), got = []; for (let i = 0; i < n; i++) { s.yaw += deg / n; got.push(...w.frame()); } return got; };
  w.tool = main === 'right' ? w.r : w.l; w.off = main === 'right' ? w.l : w.r;
  w.run(200); all.length = 0; return w;
}
const of = (list, type, f = () => true) => list.filter(i => i.type === type && f(i));
const drags = (list, phase, verb) => of(list, 'drag', d => (!phase || d.phase === phase) && (!verb || d.verb === verb));
const names = list => [...new Set(list.map(i => i.type === 'drag' ? `${i.verb}:${i.phase}` : i.type))].filter(n => !['hover', 'settle', 'dwell', 'press', 'ask-hand', 'modifier', 'peek'].includes(n));
/** The quick wheel: its phases, the moves left out. */
const wheels = list => of(list, 'wheel', i => i.phase !== 'move').map(i => i.phase);
const balanced = list => { const open = new Map(); for (const d of of(list, 'drag')) { if (d.phase === 'start') { assert.ok(!open.has(d.id)); open.set(d.id, 0); } else if (d.phase === 'move') assert.ok(open.has(d.id)); else { assert.ok(open.delete(d.id), 'an end without a start'); } } return open.size; };
const both = (name, fn) => { for (const main of ['right', 'left']) test(`${name} [main hand ${main}]`, () => fn(main)); };
const kinds = (name, fn) => { for (const kind of ['controller', 'hand']) for (const main of ['right', 'left']) test(`${name} [${kind}, main hand ${main}]`, () => fn(kind, main)); };

// ---------- pointing, tapping, dragging -------------------------------------------------
kinds('P-01 P-115 hover, settle at 80 ms, dwell at 400 ms, once each', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = node(); const first = w.frame(); assert.equal(of(first, 'hover')[0].hit.key, 'node/a');
  assert.deepEqual(names(first), []); assert.equal(of(w.run(60), 'settle').length, 0); const got = w.run(600);
  assert.equal(of(got, 'settle').length, 1); assert.equal(of(got, 'dwell').length, 1); assert.equal(of(got, 'hover').length, 0);
});
test('P-02 aim cones per kind of source, and what to stick to', () => {
  const w = world({ kinds: ['hand', 'controller'] }), c = w.input.aimFor(0), h = w.input.aimFor(1);
  assert.ok(Math.abs(c.node / RAD - 1.5) < 1e-9 && Math.abs(c.link / RAD - 0.9) < 1e-9); assert.ok(Math.abs(h.node / RAD - 2.5) < 1e-9 && Math.abs(h.link / RAD - 1.5) < 1e-9);
  assert.equal(c.stickyKey, null); w.r.hit = node(); w.frame(); assert.equal(w.input.aimFor(0).stickyKey, 'node/a');
});
test('2.2 peek starts at 0.10 and ends at 0.05, and a press is only ever selectstart', () => {
  const w = world(); w.r.hit = node(); w.frame(); w.r.value = 0.09; assert.equal(of(w.frame(), 'peek').length, 0); w.r.value = 0.11; assert.equal(of(w.frame(), 'peek')[0].on, true); assert.ok(w.input.aimFor(0).peek);
  w.r.value = 0.07; assert.equal(of(w.frame(), 'peek').length, 0); w.r.value = 0.95; assert.deepEqual(names(w.run(500)), []); w.r.value = 0.04; assert.equal(of(w.frame(), 'peek')[0].on, false);
});
kinds('P-03 P-04 a short press is one tap on what was hit', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = node(); w.run(200); const got = w.tap(w.tool); const [t] = of(got, 'tap'); assert.deepEqual([t.hit.key, t.count, t.via, t.role, t.mods], ['node/a', 1, 'ray', 'tool', { add: false, near: false }]);
  w.tool.hit = empty(); w.run(600); assert.equal(of(w.tap(w.tool), 'tap')[0].hit.on, 'empty');
});
kinds('P-07 double tap within 650 ms on the same key only', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = node(); w.run(200); const got = [...w.tap(w.tool), ...w.run(150), ...w.tap(w.tool)]; assert.deepEqual(of(got, 'tap').map(t => t.count), [1, 2]);
  assert.deepEqual(of([...w.run(50), ...w.tap(w.tool)], 'tap').map(t => t.count), [1], 'a third tap starts again');
  w.run(700); assert.equal(of(w.tap(w.tool), 'tap')[0].count, 1); w.run(500); assert.equal(of(w.tap(w.tool), 'tap')[0].count, 2, 'a slow second press counts'); w.run(100); w.tap(w.tool); w.tool.hit = node('b'); w.run(150); assert.equal(of(w.tap(w.tool), 'tap')[0].count, 1);
});
kinds('P-08 a drag on a node: start, moves, one end, no tap', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = node(); w.run(200); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 1.5)]; assert.equal(drags(got).length, 0, 'below the threshold');
  got.push(...w.turnBy(w.tool, 8), ...w.release(w.tool)); assert.equal(drags(got, 'start', 'node').length, 1); assert.ok(drags(got, 'move').length > 3); assert.equal(drags(got, 'end').length, 1); assert.equal(of(got, 'tap').length, 0); assert.equal(balanced(got), 0);
  assert.ok(drags(got, 'end')[0].travel > 9 * RAD);
});
test('P-08 the drag thresholds: 2 and 4 degrees for a controller, 4 and 6 for a hand, or 2 and 3 cm', () => {
  for (const [kind, target, under, over] of [['controller', node(), 1.8, 2.3], ['controller', empty(), 3.8, 4.3], ['hand', node(), 3.8, 4.3], ['hand', empty(), 5.8, 6.3]]) for (const [deg, n] of [[under, 0], [over, 1]]) {
    const w = world({ kind }); w.r.hit = target; w.run(200); assert.equal(drags([...w.press(w.r), ...w.turnBy(w.r, deg)], 'start').length, n, `${kind} ${target.on} ${deg}`);
  }
  for (const [kind, m, n] of [['controller', 0.018, 0], ['controller', 0.022, 1], ['hand', 0.028, 0], ['hand', 0.032, 1]]) { const w = world({ kind }); w.r.hit = node(); w.run(200); w.press(w.r); w.run(110); w.r.pos[0] += m; assert.equal(drags(w.frame(), 'start').length, n); }
});
kinds('P-11 a drag on empty or on a link turns, and moves no node', (kind, main) => {
  for (const target of [empty(), link()]) { const w = world({ kind, main }); w.tool.hit = target; w.run(200); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 12), ...w.release(w.tool)]; assert.deepEqual(names(got), ['turn:start', 'turn:move', 'turn:end']); }
});
test('P-11 the Move handle carries the graph with a pinch', () => {
  const w = world({ kind: 'hand' }); w.r.hit = hit('handle', 'handle', { drag: 'move' }); w.run(200); assert.deepEqual(names([...w.press(w.r), ...w.turnBy(w.r, 9), ...w.release(w.r)]), ['carry:start', 'carry:move', 'carry:end']);
});
test('P-12 the second grip joins the first although its ray meets a panel', () => {
  const w = world(); w.grip(w.tool, true); w.run(50); w.off.hit = panel('bar'); const got = [...w.grip(w.off, true), ...w.run(50)]; assert.equal(drags(got, 'start', 'both').length, 1); assert.equal(drags(got, 'start', 'panel').length, 0);
});
both('P-12 grip carries at once; both grips become one gesture and fall back to one', main => {
  const w = world({ main }), got = [...w.grip(w.tool, true), ...w.run(50)]; assert.deepEqual(names(got), ['carry:start', 'carry:move']);
  got.push(...w.grip(w.off, true), ...w.run(50)); const b = drags(got, 'start', 'both')[0]; assert.equal(b.other.src, w.off.id); assert.equal(drags(got, 'cancel', 'carry')[0].why, 'second');
  got.push(...w.grip(w.tool, false)); assert.equal(drags(got, 'end', 'both').length, 1); assert.equal(drags(got, 'start', 'carry')[1].src, w.off.id); got.push(...w.grip(w.off, false)); assert.equal(balanced(got), 0);
});
test('P-12 both hands pinch empty, any time apart: move, scale, turn', () => {
  const w = world({ kind: 'hand' }), got = [...w.press(w.l), ...w.run(3000), ...w.press(w.r), ...w.run(100)]; assert.equal(drags(got, 'start', 'both').length, 1); assert.equal(of(got, 'menu').length, 0); assert.deepEqual(wheels(got), ['open', 'cancel'], 'the quick wheel makes room');
  got.push(...w.release(w.r), ...w.turnBy(w.l, 20), ...w.release(w.l)); assert.equal(drags(got, 'end', 'both').length, 1); assert.equal(drags(got, 'start', 'turn').length, 0); assert.equal(of(got, 'tap').length, 0); assert.equal(balanced(got), 0);
});
test('2.2 a grip on a panel carries that panel; the trigger is dead while the grip is held', () => {
  const w = world(); w.r.hit = panel('x'); w.run(50); const got = [...w.grip(w.r, true), ...w.run(30), ...w.tap(w.r), ...w.grip(w.r, false)]; assert.deepEqual(names(got), ['panel:start', 'panel:move', 'gripped', 'panel:end']);
});
test('2.4 near pinch takes the node at 6 cm and lets go at 9 cm; via is near', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node('far'); w.r.near = { ...node('close'), dist: 0.07 }; assert.equal(of(w.run(30), 'hover').at(-1).hit.key, 'node/far');
  w.r.near.dist = 0.055; assert.equal(of(w.run(30), 'hover').at(-1).hit.key, 'node/close'); w.r.near.dist = 0.08; w.run(200); const [t] = of(w.tap(w.r), 'tap'); assert.deepEqual([t.hit.key, t.via], ['node/close', 'near']); w.r.near.dist = 0.095; assert.equal(of(w.run(30), 'hover').at(-1).hit.key, 'node/far');
});
test('2.4 a hand uses the target from 100 ms before contact, a controller the present one', () => {
  for (const [kind, want] of [['hand', 'node/a'], ['controller', 'node/b']]) { const w = world({ kind }); w.r.hit = node('a'); w.run(300); w.r.hit = node('b'); w.run(50); assert.equal(of(w.tap(w.r), 'tap')[0].hit.key, want); }
});

// ---------- modifiers -------------------------------------------------------------------
both('P-05 P-06 A held adds, B held adds with neighbours, for either trigger', main => {
  for (const [i, mods] of [[4, { add: true, near: false }], [5, { add: false, near: true }]]) for (const who of ['tool', 'off']) {
    const w = world({ main }); w.tool.b[i] = true; const m = of(w.frame(), 'modifier')[0]; assert.deepEqual([m.add, m.near], [mods.add, mods.near]); w[who].hit = node(); w.run(50);
    const got = [...w.tap(w[who]), ...w.run(50), ...w.tap(w[who])]; w.tool.b[i] = false; got.push(...w.run(600)); assert.deepEqual(of(got, 'tap').map(t => [t.count, t.mods]), [[1, mods], [1, mods]], 'two quick ones never make a double tap'); assert.deepEqual(names(got), ['tap']);
  }
});
both('P-05 negative: A + trigger with 5 degrees of drift only toggles', main => {
  const w = world({ main }); w.tool.hit = node(); w.tool.b[4] = true; w.run(50); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 5), ...w.release(w.tool)]; w.tool.b[4] = false; got.push(...w.run(100));
  assert.deepEqual(names(got), ['tap']); assert.equal(of(got, 'tap')[0].mods.add, true);
});
test('P-05 the first hand holds empty, the other pinches a node or a link: toggle, not a drag, not a menu', () => {
  for (const [first, second] of [['l', 'r'], ['r', 'l']]) for (const target of [node(), link()]) {
    const w = world({ kind: 'hand' }); w[second].hit = target; w.run(200); const got = [...w.press(w[first]), ...w.run(3000)]; assert.equal(w.input.modes().add, true);
    got.push(...w.press(w[second]), ...w.run(900), ...w.turnBy(w[second], 7), ...w.release(w[second]), ...w.run(100), ...w.tap(w[second]), ...w.release(w[first]), ...w.run(400)); assert.deepEqual(names(got).filter(n => n !== 'hold' && n !== 'wheel'), ['tap']); assert.deepEqual(wheels(got), ['open', 'cancel']); assert.deepEqual(of(got, 'tap').map(t => [t.hit.key, t.mods.add, t.count]), [[target.key, true, 1], [target.key, true, 1]]);
  }
});
test('P-05 a running turn stops with the second pinch and does not resume', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node(); w.run(200); const got = [...w.press(w.l), ...w.turnBy(w.l, 15)]; assert.equal(drags(got, 'start', 'turn').length, 1);
  got.push(...w.tap(w.r), ...w.turnBy(w.l, 20), ...w.release(w.l)); assert.equal(drags(got, 'cancel', 'turn')[0].why, 'second'); assert.equal(drags(got, 'start').length, 1); assert.equal(of(got, 'tap').length, 1); assert.equal(balanced(got), 0);
});
test('2.4 one hand drags a node, the other pinches empty: it turns, and its tap clears nothing', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node(); w.run(200); const got = [...w.press(w.r), ...w.turnBy(w.r, 8), ...w.press(w.l), ...w.turnBy(w.l, 12)]; assert.equal(drags(got, 'start', 'turn').length, 1); assert.equal(drags(got, 'cancel').length, 0);
  got.push(...w.release(w.l), ...w.tap(w.l)); assert.equal(of(got, 'tap').length, 0); got.push(...w.release(w.r)); assert.equal(drags(got, 'end', 'node').length, 1); assert.equal(balanced(got), 0);
});
test('2.2 the light squeeze that comes with a trigger press takes nothing from the press', () => {
  for (const [firm, when] of [[0.3, 'before'], [1, 'before'], [0.3, 'during'], [1, 'during']]) {
    const w = world(); w.r.hit = node(); w.run(100); w.r.firm = firm; const squeeze = on => { w.r.squeeze = on; w.input.push({ type: on ? 'squeezestart' : 'squeezeend', source: 0, t: w.t + STEP }); return w.frame(); };
    const got = when === 'before' ? [...squeeze(true), ...w.run(60), ...w.tap(w.r), ...w.run(60), ...squeeze(false)] : [...w.press(w.r), ...squeeze(true), ...w.run(40), ...w.release(w.r), ...squeeze(false)];
    assert.equal(of(got, 'tap').length, 1, `${firm} ${when}`); assert.equal(drags(got).length, 0);
  }
});
test('2.2 a second hand that holds still joins the one that has the graph', () => {
  for (const first of ['still', 'moves']) {
    const w = world(), close = s => { s.squeeze = true; w.input.push({ type: 'squeezestart', source: s.id, t: w.t + STEP }); }; w.run(100); const got = [];
    if (first === 'still') { close(w.l); got.push(...w.run(400)); assert.equal(drags(got).length, 0); got.push(...w.grip(w.r, true)); } else { got.push(...w.grip(w.r, true)); close(w.l); }
    got.push(...w.run(50)); assert.equal(drags(got, 'start', 'both').length, 1, first);
  }
});
test('2.2 two hands that close at once take the graph, also with both rays on a panel; one after the other they do not', () => {
  for (const [apart, both] of [[0, 1], [40, 0]]) {
    const w = world(); w.r.hit = w.l.hit = { on: 'panel', key: 'panel/top/bar', panel: 'top', id: 'bar', point: [0, 1, -1], dist: 1 }; w.run(100);
    const got = w.grip(w.r, true); got.push(...w.run(apart * 10)); got.push(...w.grip(w.l, true)); assert.equal(drags(got, 'start', 'both').length, both, `${apart}`);
  }
});
test('2.2 a grip counts when it is firm and the hand moves by a centimetre', () => {
  const w = world(), hold = (firm, move) => { w.r.firm = firm; w.r.squeeze = true; w.input.push({ type: 'squeezestart', source: 0, t: w.t + STEP }); const got = w.run(100); w.r.pos[1] += move; got.push(...w.run(50)); w.r.squeeze = false; w.input.push({ type: 'squeezeend', source: 0, t: w.t + STEP }); got.push(...w.frame()); return drags(got, 'start', 'carry').length; };
  assert.deepEqual([hold(0.4, 0.05), hold(1, 0.004), hold(1, 0.02)], [0, 0, 1]);
});
test('2.2 the trigger says why it does nothing while the grip carries the graph', () => {
  const w = world(); w.r.hit = node(); w.grip(w.r, true); assert.equal(of(w.press(w.r), 'gripped').length, 1); w.release(w.r); w.grip(w.r, false);
});
test('P-28 a double tap is one with the Add tool too', () => {
  const w = world({ ctx: { tool: 'add' } }); w.r.hit = node(); w.run(100); assert.deepEqual(of([...w.tap(w.r), ...w.run(120), ...w.tap(w.r)], 'tap').map(t => t.count), [1, 2]);
});
test('2.3 a grip moves the graph while the other hand holds a node', () => {
  const w = world(); w.r.hit = node(); w.run(100); const got = [...w.press(w.r), ...w.turnBy(w.r, 8), ...w.grip(w.l, true), ...w.run(50)]; assert.equal(drags(got, 'start', 'carry').length, 1); assert.equal(drags(got, 'cancel').length, 0);
});

// ---------- lasso, brush, badge ---------------------------------------------------------
both('P-15 P-16 A or B held and a drag from empty or a link is a lasso', main => {
  for (const [i, stroke] of [[4, 'node'], [5, 'edge']]) for (const target of [empty(), link()]) { const w = world({ main }); w.tool.hit = target; w.tool.b[i] = true; w.run(50); const s = drags([...w.press(w.tool), ...w.turnBy(w.tool, 10)], 'start')[0]; assert.deepEqual([s.verb, s.stroke, s.add], ['stroke', stroke, false]); }
});
both('P-15 negative: A released mid-lasso does not end it; A held 1 s opens no menu', main => {
  const w = world({ main }); w.tool.b[4] = true; w.run(50); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 10)]; w.tool.b[4] = false; got.push(...w.turnBy(w.tool, 20)); assert.equal(drags(got, 'end').length + drags(got, 'cancel').length, 0); got.push(...w.release(w.tool)); assert.equal(drags(got, 'end', 'stroke').length, 1); assert.equal(of(got, 'menu').length, 0);
  assert.equal(of([...w.button(w.tool, 4, 1000), ...w.run(100)], 'menu').length, 0);
});
kinds('P-17 a latched lasso starts anywhere, nodes too; a brush paints from the first touch', (kind, main) => {
  for (const [tool, stroke] of [['lasso', 'node'], ['edge-lasso', 'edge']]) { const w = world({ kind, main, ctx: { tool } }); w.tool.hit = node(); w.run(200); const got = [...w.press(w.tool), ...w.run(900), ...w.turnBy(w.tool, 9), ...w.release(w.tool)]; assert.deepEqual(names(got), ['stroke:start', 'stroke:move', 'stroke:end']); assert.equal(drags(got, 'start')[0].stroke, stroke); }
  const w = world({ kind, main, ctx: { tool: 'brush' } }); w.tool.hit = node(); w.run(200); const got = [...w.press(w.tool), ...w.release(w.tool)]; assert.deepEqual(names(got), ['stroke:start', 'stroke:end']); assert.equal(drags(got)[0].stroke, 'brush');
});
test('P-42 a pull on a badge is a badge gesture, and the off stick gives its amount', () => {
  const w = world(); w.r.hit = hit('badge', 'badge/a', { id: 'a', kind: 'node' }); w.run(50); w.press(w.r); assert.equal(drags(w.turnBy(w.r, 5), 'start', 'badge').length, 1); w.l.stick = [0.8, 0.1]; assert.equal(of(w.frame(), 'stick')[0].verb, 'amount');
});

// ---------- menus -----------------------------------------------------------------------
both('P-13 P-14 a tap on A opens the menu at the ray of its own controller', main => {
  const w = world({ main }); w.tool.hit = node('mine'); w.off.hit = node('other'); w.run(50); w.tap(w.off); w.run(500); const got = w.button(w.tool, 4), [m] = of(got, 'menu'); assert.deepEqual([m.hit.key, m.by, m.src], ['node/mine', 'button', w.tool.id]);
  w.tool.hit = empty(); w.run(50); assert.equal(of(w.button(w.tool, 4), 'menu')[0].hit.on, 'empty');
});
both('P-13 a still pinch of 0.6 s opens the menu, with either hand; so does the off trigger, never the tool trigger', main => {
  for (const who of ['tool', 'off']) for (const target of [node(), link()]) {
    const w = world({ kind: 'hand', main }); w[who].hit = target; w.run(200); const got = [...w.press(w[who]), ...w.run(230)]; assert.equal(of(got, 'hold').length, 0); got.push(...w.run(200)); const k = w.input.modes().hold; assert.ok(k.k > 0 && k.k < 1 && k.key === target.key);
    got.push(...w.run(250)); assert.equal(of(got, 'hold', h => h.phase === 'open').length, 1); assert.equal(of(got, 'menu')[0].by, 'hold'); w.ctx.menu = true; assert.deepEqual(names([...w.release(w[who]), ...w.run(50)]), []);
  }
  const w = world({ main }); w.tool.hit = w.off.hit = node(); w.run(50); assert.equal(of([...w.press(w.tool), ...w.run(1000)], 'menu').length, 0); w.release(w.tool); assert.equal(of([...w.press(w.off), ...w.run(700)], 'menu').length, 1);
});
test('2.4 a hold on empty space never opens a menu, and drift or a second pinch stops one', () => {
  const w = world({ kind: 'hand' }); assert.equal(of([...w.press(w.r), ...w.run(3000)], 'menu').length, 0); w.release(w.r); w.run(300);
  w.r.hit = node(); w.run(200); w.press(w.r); w.run(400); assert.equal(of(w.turnBy(w.r, 2.5), 'hold').at(-1).phase, 'stop'); assert.equal(of(w.run(900), 'menu').length, 0); w.release(w.r); w.run(300);
  w.press(w.r); w.run(400); w.l.hit = panel('x'); assert.equal(of(w.press(w.l), 'hold').at(-1).phase, 'stop'); assert.equal(of(w.run(900), 'menu').length, 0);
});
test('2.6 a menu opened by a hold: right after, nothing runs; after 3 degrees the row runs; a hand uses the row from 100 ms before', () => {
  const row = id => panel(id, { panel: 'menu' });
  for (const kind of ['hand', 'controller']) {
    const w = world({ kind }), s = w.l, open = () => { s.hit = node(); s.yaw = 0; w.ctx.menu = false; w.run(300); w.press(s); assert.equal(of(w.run(700), 'menu').length, 1); w.ctx.menu = true; };
    open(); s.hit = row('expand'); assert.deepEqual(names(w.release(s)), []); w.run(400); open(); w.turnBy(s, 2); s.hit = row('expand'); w.run(200); assert.deepEqual(names(w.release(s)), [], 'too little travel');
    w.run(400); open(); w.turnBy(s, 5); s.hit = row('expand'); assert.equal(of(w.run(200), 'hover')[0].hit.control, 'expand'); if (kind === 'hand') { s.hit = row('pin'); w.run(50); } const got = w.release(s); assert.equal(of(got, 'menu-run')[0].hit.control, 'expand'); assert.equal(of(got, 'tap').length, 0);
  }
});
test('3.2 with a menu open, a press outside is one tap: no drag, no hold', () => {
  const w = world({ kind: 'hand', ctx: { menu: true } }); w.r.hit = node(); w.run(200); assert.deepEqual(names([...w.press(w.r), ...w.run(800), ...w.turnBy(w.r, 10), ...w.release(w.r)]), ['tap']);
});

// ---------- the quick wheel ---------------------------------------------------------------
kinds('a press held still on empty space opens the wheel, a move aims, letting go runs', (kind, main) => {
  for (const who of ['tool', 'off']) {
    const w = world({ kind, main }), s = w[who], got = [...w.press(s), ...w.run(700)]; assert.deepEqual(wheels(got), ['open']); assert.equal(of(got, 'hold').at(-1).phase, 'open'); assert.ok(of(got, 'hold', h => h.phase === 'fill').length > 5); assert.equal(of(got, 'menu').length, 0);
    const o = of(got, 'wheel')[0]; assert.deepEqual([o.src, o.dx, o.dy], [s.id, 0, 0]); const aim = of(w.turnBy(s, 9), 'wheel').at(-1); assert.ok(Math.abs(aim.dx - 9) < 0.1 && Math.abs(aim.dy) < 1, `${aim.dx} ${aim.dy}`);
    w.run(150); const end = w.release(s); assert.deepEqual(names(end), ['wheel']); assert.equal(of(end, 'wheel')[0].phase, 'end'); assert.ok(of(end, 'wheel')[0].dx > 8.9); assert.deepEqual(names(w.run(400)), []);
  }
});
test('the wheel: up is up, and a hand that moves without turning aims too', () => {
  const w = world({ kind: 'hand' }); w.press(w.r); w.run(700); w.r.pos[1] += 0.1; const a = of(w.frame(), 'wheel')[0]; assert.ok(Math.abs(a.dy - Math.atan(0.1 / 0.8) / RAD) < 0.1 && Math.abs(a.dx) < 0.1, `${a.dx} ${a.dy}`); w.r.pos[0] -= 0.2; assert.ok(of(w.frame(), 'wheel')[0].dx < -10);
});
test('the wheel: one quick move after the hold is enough, and back in the middle is a cancel', () => {
  for (const kind of ['controller', 'hand']) {
    const w = world({ kind }); w.press(w.r); w.run(620); const end = of([...w.turnBy(w.r, 12, 50), ...w.release(w.r)], 'wheel').at(-1); assert.equal(end.phase, 'end'); assert.ok(end.dx > 4, `${kind} ${end.dx}`);
    w.r.yaw = 0; w.run(500); w.press(w.r); w.run(700); w.turnBy(w.r, 12); w.run(200); w.turnBy(w.r, -12, 40); assert.ok(of(w.release(w.r), 'wheel')[0].dx < 1, kind);
  }
  const w = world({ kind: 'hand' }); w.press(w.r); w.run(700); w.turnBy(w.r, 12); w.run(200); w.r.yaw += 6; assert.ok(Math.abs(of(w.release(w.r), 'wheel')[0].dx - 12) < 0.2, 'opening the fingers drags the ray');
});
test('the wheel is not there while a hand moves, on a thing, with a tool, a power, a dialog, a modifier, or for the mouse', () => {
  const none = (set, more = {}) => { const w = world(more); set(w); w.run(100); const got = [...w.press(w.r), ...w.run(1000), ...w.release(w.r)]; assert.deepEqual(wheels(got), []); return got; };
  none(w => { w.ctx.wheel = false; }); none(w => { w.ctx.tool = 'add'; }); none(w => { w.ctx.tool = 'lasso'; }); none(w => { w.ctx.dialog = true; w.ctx.blocked = 'graph'; }); none(w => { w.ctx.typing = true; }); none(w => { w.r.b[4] = true; }); none(w => { w.r.b[5] = true; }); none(w => { w.ctx.menu = true; }); none(w => { w.r.hit = node(); }); none(w => { w.r.hit = panel('x'); }); none(w => { w.r.kind = 'mouse'; });
  assert.equal(of(none(w => { w.ctx.wheel = false; }), 'tap').length, 1, 'a long press is a tap, as before');
  const w = world(); assert.deepEqual(wheels([...w.press(w.r), ...w.turnBy(w.r, 10, 700), ...w.run(900), ...w.release(w.r)]), []);
});
kinds('the wheel on the wall of the data schema opens between categories', (kind, main) => {
  const w = world({ kind, main, ctx: { wall: true, room: 'model' } }); assert.deepEqual(wheels([...w.press(w.tool), ...w.run(700), ...w.turnBy(w.tool, 8), ...w.release(w.tool)]), ['open', 'end']);
  assert.equal(of([...w.press(w.tool), ...w.run(700)], 'wheel')[0].phase, 'open'); const got = [...w.press(w.off), ...w.turnBy(w.off, 9)]; assert.deepEqual(wheels(got), ['cancel']); assert.equal(drags(got, 'start', 'both').length, 1);
});
both('the wheel goes with lost tracking, a visibility change, the face buttons and the other hand', main => {
  const cases = { lost: w => { w.tool.tracked = false; return w.run(400); }, blur: w => w.see('hidden'), tool2: w => w.button(w.tool, 5), off2: w => w.button(w.off, 5), off1: w => w.button(w.off, 4), other: w => w.press(w.off), grip: w => w.grip(w.off, true), reset: w => { w.input.push({ type: 'reset', t: w.t }); return w.frame(); } };
  for (const [name, f] of Object.entries(cases)) { const w = world({ main }); w.press(w.tool); w.run(700); const got = f(w); assert.deepEqual(wheels(got), ['cancel'], name); assert.deepEqual(names(got).filter(n => !['wheel', 'source', 'carry:start', 'carry:move'].includes(n)), [], name); w.tool.tracked = true; assert.equal(of([...w.release(w.tool), ...w.run(400)], 'tap').length, 0, name); }
  const w = world({ main }); w.press(w.tool); w.run(700); w.tool.tracked = false; w.run(60); w.tool.tracked = true; assert.deepEqual(wheels([...w.run(100), ...w.release(w.tool)]), ['end'], 'a flicker is forgiven');
});
test('the hold time: also for the menu, and a short one shows its ring sooner', () => {
  const w = world({ kind: 'hand' }); w.input.setHold(300); w.r.hit = node(); w.run(200); assert.equal(of([...w.press(w.r), ...w.run(320)], 'menu').length, 1); w.release(w.r); w.r.hit = empty(); w.run(300); const got = [...w.press(w.r), ...w.run(320)]; assert.deepEqual(wheels(got), ['open']); assert.ok(of(got, 'hold', h => h.phase === 'fill').length > 5);
  w.release(w.r); w.input.setHold(1200); w.run(300); assert.deepEqual(wheels([...w.press(w.r), ...w.run(1100)]), []); assert.deepEqual(wheels(w.run(200)), ['open']);
});
test('the wheel has its words, and none when it is off', () => {
  const c = world(), h = world({ kind: 'hand' }), says = w => w.input.describe(w.ctx, 0).map(t => `${t.control}: ${t.label}${t.off ? ' off' : ''}`); assert.ok(says(c).includes('trigger: Drag to turn, hold for shortcuts')); assert.ok(says(h).includes('pinchHold: Shortcuts')); c.ctx.wheel = false; assert.ok(says(c).includes('trigger: Drag to turn'));
});

// ---------- face buttons, history, sticks -----------------------------------------------
both('P-26 P-28 P-112 the four face buttons, by role', main => {
  const w = world({ main }); assert.deepEqual(names(w.button(w.off, 4)), ['undo']); assert.deepEqual(names(w.button(w.off, 5)), ['redo']); assert.deepEqual(names(w.button(w.tool, 4)), ['menu']); assert.deepEqual(names(w.button(w.tool, 5)), ['close']);
  assert.deepEqual(names(w.button(w.off, 5, 700)), ['commands']); assert.deepEqual(names(w.button(w.tool, 5, 700)), []); assert.deepEqual(names(w.button(w.tool, 4, 700)), []);
});
both('P-26 X held 0.4 s is the history strip: 4 cm a step', main => {
  const w = world({ main }), s = w.off, x = s.pos[0]; s.b[4] = true; let got = w.run(450); assert.deepEqual(of(got, 'history').map(h => h.phase), ['start']); s.pos[0] = x - 0.085; got = w.run(30); assert.equal(of(got, 'history')[0].steps, -2);
  s.pos[0] = x - 0.078; assert.equal(of(w.run(30), 'history').length, 0, 'no flicker at the edge'); s.pos[0] = x - 0.05; assert.equal(of(w.run(30), 'history')[0].steps, -1); s.b[4] = false; got = w.frame(); assert.deepEqual(of(got, 'history').map(h => [h.phase, h.steps]), [['end', -1]]); assert.equal(of(got, 'undo').length, 0);
  s.pos[0] = x; w.run(50); s.b[4] = true; w.run(450); s.pos[0] = x + 0.05; w.run(30); s.pos[0] = x; w.run(30); s.b[4] = false; assert.equal(of(w.frame(), 'history')[0].phase, 'cancel');
});
both('P-26 negative: the tool controller loses its pose for 5 s: X still undoes', main => {
  const w = world({ main }); w.tool.tracked = false; w.run(5000); assert.deepEqual(names(w.button(w.off, 4)), ['undo']); assert.equal(of(w.all, 'undo')[0].role, 'off'); w.tool.there = false; w.run(5000); assert.deepEqual(names(w.button(w.off, 4)), ['undo'], 'roles stay');
});
both('P-10 A during a node drag flips pin on release; B calls the drag off and closes nothing', main => {
  const w = world({ main }); w.tool.hit = node(); w.run(50); w.press(w.tool); w.turnBy(w.tool, 8); assert.equal(of(w.button(w.tool, 4), 'pin-flip')[0].on, true); assert.ok(w.input.modes().pinFlip); assert.equal(of(w.button(w.tool, 4), 'pin-flip')[0].on, false);
  assert.deepEqual(names(w.button(w.off, 4)), ['node:move'], 'no undo in the middle of a drag'); const got = w.button(w.tool, 5); assert.equal(drags(got, 'cancel', 'node')[0].why, 'close'); assert.equal(of(got, 'close').length, 0); assert.deepEqual(names(w.release(w.tool)), []); assert.deepEqual(names(w.button(w.tool, 5)), ['close']);
});
both('a power: B and Y end it at once, whatever the hands hold, and only a step of its own to make again comes before Y', main => {
  const ctx = { power: true }, down = (w, s, i) => { s.b[i] = true; const got = w.frame(); s.b[i] = false; got.push(...w.run(100)); return got; };
  for (const who of ['tool', 'off']) for (const hold of ['nothing', 'both grips', 'a drag', 'a press', 'one grip and a trigger']) {
    const w = world({ main, ctx }); if (hold === 'both grips') { w.grip(w.r, true); w.grip(w.l, true); } if (hold === 'a drag') { w.press(w.tool); w.turnBy(w.tool, 12); } if (hold === 'a press') { w.tool.hit = node(); w.run(50); w.press(w.tool); } if (hold === 'one grip and a trigger') { w.grip(w.off, true); w.press(w.tool); w.turnBy(w.tool, 12); }
    const s = w[who]; s.b[5] = true; const first = w.frame(); assert.equal(of(first, 'close').length, 1, `${who}, ${hold}: in the frame of the press`); const rest = w.run(900); s.b[5] = false; rest.push(...w.run(50)); assert.deepEqual(names(rest).filter(n => ['close', 'redo', 'commands'].includes(n)), [], 'and once'); assert.equal(balanced(w.all), 0, `${who}, ${hold}: something is still held`);
  }
  const w = world({ main, ctx: { power: true, again: true } }); assert.deepEqual(names(down(w, w.off, 5)), ['redo']); assert.deepEqual(names(down(w, w.tool, 5)), ['close']); assert.deepEqual(names(down(w, w.off, 4)), ['undo'], 'X stays');
});
both('released for good: hands that are still closed start nothing until they were opened', main => {
  const w = world({ main }); w.grip(w.r, true); w.grip(w.l, true); w.run(400); assert.equal(balanced(w.all), 1); w.all.push(...w.input.release('close')); assert.equal(balanced(w.all), 0); w.all.length = 0; w.r.pos[0] += 0.2; w.l.pos[1] += 0.2; w.turnBy(w.r, 20); w.run(300); assert.equal(drags(w.all).length, 0, 'it goes on with the graph');
  w.grip(w.l, false); w.run(50); assert.equal(drags(w.all).length, 0, 'one hand opens: the other does not take over'); w.grip(w.r, false); w.run(50); w.grip(w.r, true); w.run(400); assert.equal(drags(w.all, 'start').length, 1, 'closed again it counts');
});
both('a power: a trigger on Exit counts also while that hand squeezes', main => {
  const w = world({ main }), s = w.tool; w.grip(w.r, true); w.grip(w.l, true); w.run(100); s.hit = node(); w.run(50); assert.equal(of(w.tap(s), 'gripped').length, 1); s.hit = panel('exit', { panel: 'exit' }); w.run(50); const got = w.tap(s); assert.deepEqual([of(got, 'gripped').length, of(got, 'tap')[0]?.hit.panel], [0, 'exit']);
});
both('P-12 P-20 the sticks: zoom, turn, pan, and the larger axis wins until centred', main => {
  const w = world({ main }); w.tool.stick = [0.2, 0.14]; let [s] = of(w.frame(), 'stick'); assert.deepEqual([s.verb, s.phase, s.y], ['turn', 'start', 0]); w.tool.stick = [0.2, 1]; [s] = of(w.frame(), 'stick'); assert.deepEqual([s.verb, s.phase], ['turn', 'move']); w.tool.stick = [0, 0]; assert.equal(of(w.frame(), 'stick')[0].phase, 'end');
  w.tool.stick = [0, -1]; [s] = of(w.frame(), 'stick'); assert.deepEqual([s.verb, s.y], ['zoom', -1]); w.off.stick = [0.6, -0.6]; [s] = of(w.frame(), 'stick', i => i.role === 'off'); assert.ok(s.verb === 'pan' && s.x > 0 && s.y < 0); w.tool.stick = [0.14, 0.14]; assert.equal(of(w.frame(), 'stick', i => i.role === 'tool')[0].phase, 'end');
});
both('P-12 negative: a stick held up while the ray crosses a panel keeps zooming, and a scroll stays a scroll', main => {
  const w = world({ main }); w.tool.stick = [0, -0.9]; w.run(50); w.tool.hit = panel('list', { drag: 'scroll' }); assert.ok(of(w.run(200), 'stick').every(s => s.verb === 'zoom')); w.tool.stick = [0, 0]; w.frame(); w.tool.stick = [0, 0.9]; assert.equal(of(w.frame(), 'stick')[0].verb, 'scroll'); w.tool.hit = empty(); assert.ok(of(w.run(100), 'stick').every(s => s.verb === 'scroll'));
  w.tool.stick = [0, 0]; w.frame(); w.tool.hit = panel('table'); w.tool.stick = [1, 0]; assert.equal(of(w.frame(), 'stick')[0].verb, 'columns');
});
test('2.2 2.3 the stick during a drag is depth; during a brush it is the radius, and nothing moves the graph then', () => {
  const w = world(); w.r.hit = node(); w.run(50); w.press(w.r); w.turnBy(w.r, 8); w.r.stick = [0, 0.8]; assert.equal(of(w.frame(), 'stick')[0].verb, 'depth'); w.release(w.r); assert.equal(of(w.frame(), 'stick').length + of(w.all, 'stick', s => s.phase === 'end').length, 1); w.r.stick = [0, 0];
  w.l.stick = [0.5, 0.5]; assert.equal(of(w.run(30), 'stick')[0].verb, 'pan'); w.ctx.tool = 'brush'; assert.equal(of(w.press(w.r), 'stick').at(-1).phase, 'end'); assert.equal(of(w.run(50), 'stick').length, 0); w.l.stick = [0, 0]; w.frame(); w.l.stick = [0, 0.5]; assert.equal(of(w.frame(), 'stick')[0].verb, 'radius');
});
both('P-21 P-69 stick clicks: Locate, again within 3 s, and the minimap; not with the stick pushed', main => {
  const w = world({ main }), click = s => of(w.button(s, 3), 'locate').map(l => l.again); assert.deepEqual([click(w.tool), click(w.tool), click(w.tool)], [[false], [true], [false]]); w.run(3200); assert.deepEqual(click(w.tool), [false]); assert.deepEqual(names(w.button(w.off, 3)), ['minimap']); w.run(3200); w.tool.stick = [0, 0.4]; assert.equal(of(w.button(w.tool, 3), 'locate').length, 0);
});

// ---------- panels, poke, keyboard ------------------------------------------------------
kinds('2.6 negative: a drag crossing a panel presses nothing, and a panel press never moves the graph', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = node(); w.run(200); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 8)]; w.tool.hit = panel('remove'); got.push(...w.turnBy(w.tool, 10), ...w.run(500), ...w.release(w.tool)); assert.deepEqual(names(got), ['node:start', 'node:move', 'node:end']); assert.ok(of(got, 'drag').every(d => d.hit.key === 'node/a'));
  w.run(400); const p = [...w.press(w.tool)]; w.tool.hit = node(); p.push(...w.turnBy(w.tool, 20), ...w.release(w.tool)); assert.equal(drags(p).length, 0); assert.ok(of(p, 'tap').every(t => t.hit.key === 'panel/layout/remove'));
});
test('3.3 panel drags follow what the spot offers; a disabled slider does not slide; sliding off a button is no press', () => {
  for (const [drag, verb] of [['scroll', 'scroll'], ['slide', 'slide'], ['move', 'panel']]) { const w = world(); w.r.hit = panel('p', { drag }); w.run(50); assert.equal(drags([...w.press(w.r), ...w.turnBy(w.r, 5)], 'start')[0].verb, verb); }
  const w = world(); w.r.hit = panel('p', { drag: 'slide', off: true }); w.run(50); assert.equal(drags([...w.press(w.r), ...w.turnBy(w.r, 9)]).length, 0); w.release(w.r); w.r.hit = panel('one'); w.run(50); w.press(w.r); w.r.hit = panel('two'); assert.equal(of(w.release(w.r), 'tap').length, 0);
});
test('the fingers may still close for 100 ms after a pinch counts: that is no drag', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node(); w.run(200); w.press(w.r); w.r.pos[0] += 0.04; const got = [...w.run(300), ...w.release(w.r)]; assert.equal(drags(got, 'start').length, 0); assert.equal(of(got, 'tap').length, 1);
});
test('P-72 a row: 6 cm toward the wearer pulls it out, along the panel scrolls', () => {
  for (const kind of ['hand', 'controller']) for (const [axis, verb] of [[2, 'row'], [0, 'scroll']]) { const w = world({ kind }); w.r.pos = [0, 1.6, -0.5]; w.r.hit = panel('r1', { drag: 'row' }); w.run(200); const got = w.press(w.r); w.run(110); for (let i = 0; i < 8; i++) { w.r.pos[axis] += 0.01; got.push(...w.frame()); } assert.equal(drags(got, 'start')[0].verb, verb); }
});
kinds('P-20 P-129 a held panel control repeats after 400 ms, every 90 ms, and the tap says how often', (kind, main) => {
  const w = world({ kind, main }); w.tool.hit = panel('back', { panel: 'keyboard' }); w.run(200); const got = [...w.press(w.tool), ...w.run(380)]; assert.equal(of(got, 'repeat').length, 0); got.push(...w.run(400)); const n = of(got, 'repeat').length; assert.ok(n >= 3 && n <= 5, String(n)); assert.equal(of(w.release(w.tool), 'tap')[0].repeated, n);
});
test('2.4 poke fires once at 7 mm from the front and again only after 10 mm back; sideways first scrolls', () => {
  const w = world({ kind: 'hand' }), key = panel('k', { panel: 'keyboard' }), at = (mm, side = 0, h = key) => { w.r.poke = { hit: h, depth: mm / 1000, side }; return w.frame(); };
  assert.deepEqual(names(at(12)), [], 'came from behind'); w.r.poke = null; w.frame(); at(-20); at(3); assert.equal(of(w.all, 'tap').length, 0); const [t] = of(at(8), 'tap'); assert.equal(t.via, 'poke'); assert.equal(of([...at(15), ...at(5), ...at(8), ...at(-1), ...at(9)], 'tap').length, 0); at(-4); assert.equal(of(at(8), 'tap').length, 1);
  w.r.poke = null; w.frame(); const list = panel('l', { drag: 'scroll' }); at(-10, 0, list); at(3, 0.005, list); const got = [...at(4, 0.016, list), ...at(9, 0.03, list), ...at(-5, 0.05, list)]; assert.deepEqual(names(got), ['scroll:start', 'scroll:move', 'scroll:end']);
});
test('2.6 a dialog or typing blocks the graph, not the panels', () => {
  const w = world({ ctx: { blocked: 'graph', dialog: true } }); w.r.hit = node(); w.run(50); assert.deepEqual(names([...w.tap(w.r), ...w.press(w.r), ...w.turnBy(w.r, 9), ...w.release(w.r), ...w.grip(w.r, true), ...w.grip(w.r, false), ...w.button(w.r, 4), ...w.button(w.l, 4), ...w.button(w.l, 5, 700)]), []);
  w.r.hit = panel('ok'); w.run(50); assert.equal(of(w.tap(w.r), 'tap').length, 1); assert.deepEqual(names(w.button(w.r, 5)), ['close']);
});

// ---------- hands are not controllers ---------------------------------------------------
both('negative: hand buttons 4 to 9 and a hand squeeze do nothing', main => {
  const w = world({ kind: 'hand', main }); for (const s of [w.tool, w.off]) { s.hit = node(); w.run(200); const got = []; for (const i of [3, 4, 5, 6, 7, 8, 9]) got.push(...w.button(s, i, 100), ...w.button(s, i, 700)); got.push(...w.grip(s, true), ...w.run(200), ...w.grip(s, false)); assert.deepEqual(names(got), []); }
});
both('2.4 with microgestures on they only step, open a menu or Commands; quiet after a pinch and with the palm to the head', main => {
  const w = world({ kind: 'hand', main, probe: { micro: true } }), steps = (s, i) => of(w.button(s, i, 60), 'step').map(x => [x.verb, Math.round(x.by * 100) / 100]); w.run(400);
  assert.deepEqual(steps(w.tool, 5), [['turn', -0.52]]); assert.deepEqual(steps(w.tool, 6), [['turn', 0.52]]); assert.deepEqual(steps(w.tool, 7), [['zoom', 1.35]]); w.tool.hit = panel('l'); w.frame(); assert.deepEqual(steps(w.tool, 8), [['scroll', 1]]); assert.deepEqual(steps(w.off, 5), [['walk', -1]]); assert.equal(of(w.button(w.off, 9), 'commands').length, 1); assert.equal(of(w.button(w.tool, 9), 'menu')[0].by, 'micro');
  w.tap(w.tool); assert.deepEqual(steps(w.tool, 5), []); w.run(400); w.tool.palm = [0, 0.4, 0.3]; assert.deepEqual(steps(w.tool, 5), []);
});
both('2.6 a pinch with the palm to the head is ignored from the start', main => {
  const w = world({ kind: 'hand', main }), s = w.tool; s.hit = node(); s.palm = [-s.pos[0] / 0.54, 0.4 / 0.54, 0.3 / 0.54]; w.run(200); assert.deepEqual(names([...w.press(s), ...w.run(700), ...w.turnBy(s, 20), ...w.release(s)]), []);
});
test('2.1 an unknown profile has trigger and grip only', () => {
  const w = world(); w.r.profile = 'generic-trigger-squeeze-thumbstick'; w.frame(); w.r.stick = [0, 1]; assert.deepEqual(names([...w.button(w.r, 4), ...w.button(w.r, 3), ...w.run(50)]), []); assert.equal(of(w.tap(w.r), 'tap').length, 1);
});

// ---------- losing track ----------------------------------------------------------------
const strokes = { node: { hit: node(), ctx: {} }, stroke: { hit: empty(), ctx: { tool: 'lasso' } }, brush: { hit: node(), ctx: { tool: 'brush' } }, badge: { hit: hit('badge', 'badge/a', { id: 'a', kind: 'node' }), ctx: {} } };
for (const [name, { hit: target, ctx }] of Object.entries(strokes)) kinds(`negative: loss under 300 ms continues, loss over 300 ms cancels: ${name}`, (kind, main) => {
  for (const how of ['tracked', 'there', 'cut']) {
    const w = world({ kind, main, ctx: { ...ctx } }), s = w.tool; s.hit = target; w.run(200); const got = [...w.press(s), ...w.turnBy(s, 9)]; assert.equal(drags(got, 'start').length, 1);
    if (how !== 'tracked') got.push(...w.cut(s)); if (how !== 'cut') s[how] = false; const gap = w.run(200); assert.equal(drags(gap).length, 0, 'it stands still'); got.push(...gap);
    s[how] = true; got.push(...(how === 'tracked' ? w.run(60) : [...w.press(s), ...w.run(60)])); assert.equal(drags(got, 'start').length, 1, how); assert.equal(drags(got, 'cancel').length, 0, how); got.push(...w.release(s)); assert.equal(drags(got, 'end').length, 1, how); assert.equal(balanced(got), 0);
    w.run(400); s.hit = target; w.run(200); const lost = [...w.press(s), ...w.turnBy(s, 9)]; if (how !== 'tracked') lost.push(...w.cut(s)); if (how !== 'cut') s[how] = false; lost.push(...w.run(400)); s[how] = true; lost.push(...w.run(100), ...w.release(s), ...w.run(400));
    assert.equal(drags(lost, 'end').length, 0, how); assert.equal(drags(lost, 'cancel').length, 1, how); assert.equal(drags(lost, 'cancel')[0].why, 'lost'); assert.equal(of(lost, 'tap').length, 0); assert.equal(balanced(lost), 0);
  }
});
kinds('2.6 back within 300 ms and still pressed, without a new event: it continues and still ends', (kind, main) => {
  const w = world({ kind, main }), s = w.tool; s.hit = node(); w.run(200); const got = [...w.press(s), ...w.turnBy(s, 9), ...w.cut(s)]; s.there = false; got.push(...w.run(150)); s.there = true; s.down = true; got.push(...w.run(100)); s.down = false; got.push(...w.run(50)); assert.equal(drags(got, 'end').length, 1); assert.equal(drags(got, 'cancel').length, 0);
});
test('2.6 a full release that arrives while the hand is unseen does not commit', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node(); w.run(200); const got = [...w.press(w.r), ...w.turnBy(w.r, 9)]; w.r.tracked = false; got.push(...w.release(w.r), ...w.run(100)); w.r.tracked = true; got.push(...w.run(400)); assert.equal(drags(got, 'end').length, 0); assert.equal(drags(got, 'cancel').length, 1);
});
test('2.6 one hand of a two-hand gesture lost: one cancel', () => {
  const w = world({ kind: 'hand' }), got = [...w.press(w.l), ...w.press(w.r), ...w.run(50)]; w.r.there = false; got.push(...w.run(500), ...w.release(w.l)); assert.equal(drags(got, 'cancel', 'both').length, 1); assert.equal(balanced(got), 0);
});
kinds('2.6 blur cancels everything, keeps silent, and nothing fires on return', (kind, main) => {
  const w = world({ kind, main, ctx: { typing: true } }); w.tool.hit = node(); w.run(200); const got = [...w.press(w.tool), ...w.turnBy(w.tool, 9)]; w.off.b[4] = true; got.push(...w.run(50), ...w.see('visible-blurred')); assert.equal(drags(got, 'cancel')[0].why, 'blur'); assert.equal(balanced(got), 0);
  assert.deepEqual([...w.release(w.tool), ...w.run(300), ...w.tap(w.tool)], []); const back = [...w.see('visible'), ...w.run(100)]; w.off.b[4] = false; back.push(...w.run(100)); assert.deepEqual(names(back), []); assert.equal(of([...got, ...back], 'close').length, 0, 'the text field stays'); w.tool.hit = panel('k'); w.run(200); assert.equal(of(w.tap(w.tool), 'tap').length, 1);
});
test('2.6 cancel() and a recentre stop all gestures, once', () => {
  const w = world(); w.r.hit = node(); w.run(50); const got = [...w.press(w.r), ...w.turnBy(w.r, 9)], c = w.input.cancel('replaced'); assert.equal(drags(c, 'cancel')[0].why, 'replaced'); assert.deepEqual(names([...w.turnBy(w.r, 9), ...w.release(w.r)]), []);
  w.press(w.r); w.turnBy(w.r, 9); w.input.push({ type: 'reset', t: w.t }); assert.equal(drags(w.frame(), 'cancel').length, 1); assert.equal(balanced([...got, ...c]), 0);
});

// ---------- sources and roles -----------------------------------------------------------
test('5.7 controllers put down, hands picked up: a swap, gestures called off', () => {
  const w = world(); w.r.hit = node(); w.run(50); w.press(w.r); w.turnBy(w.r, 9); Object.assign(w.r, { kind: 'hand', profile: HAND, down: false }); const got = w.frame(); assert.equal(drags(got, 'cancel')[0].why, 'swap'); assert.equal(of(got, 'source')[0].event, 'swap');
  w.l.there = false; assert.deepEqual(of(w.run(600), 'source').map(s => s.event), ['lost', 'off']); Object.assign(w.l, { there: true, kind: 'hand', profile: HAND }); assert.equal(of(w.frame(), 'source')[0].event, 'swap');
});
both('2.1 one controller: its role changes only when asked', main => {
  const w = world({ main }); w.tool.there = false; w.run(600); assert.deepEqual(names(w.button(w.off, 4)), ['undo']); w.input.setSingle(true); w.run(50); assert.deepEqual(names(w.button(w.off, 4)), ['menu']); assert.deepEqual(names(w.button(w.off, 5)), ['close']); w.off.stick = [0, 1]; assert.equal(of(w.frame(), 'stick')[0].verb, 'zoom');
});
test('2.1 the first press asks for the main hand once; setMain swaps the buttons', () => {
  const w = world(), got = [...w.tap(w.l), ...w.tap(w.r)]; assert.deepEqual(of(got, 'ask-hand').map(a => a.hand), ['left']); w.input.setMain('left'); w.run(50); assert.deepEqual(names(w.button(w.l, 4)), ['menu']); assert.deepEqual(names(w.button(w.r, 4)), ['undo']);
});
test('2.1 a hand and a controller live together, each by its own rules', () => {
  const w = world({ kinds: ['hand', 'controller'] }); w.l.hit = node(); w.run(200); assert.deepEqual(names(w.button(w.l, 4)), []); assert.deepEqual(names(w.button(w.r, 4)), ['menu']); assert.equal(of([...w.press(w.l), ...w.run(700)], 'menu').length, 1);
});

// ---------- words -----------------------------------------------------------------------
both('5.1 describe() names what each control does now', main => {
  const w = world({ main }), tag = (s, c) => w.input.describe(w.ctx, s.id).find(t => t.control === c); w.tool.hit = node(); w.frame(); assert.equal(tag(w.tool, 'trigger').label, 'Select, drag to move'); assert.equal(tag(w.tool, 'primary').label, 'Menu'); assert.equal(tag(w.off, 'primary').label, 'Undo, hold for history'); assert.equal(tag(w.off, 'secondary').label, 'Redo, hold for commands'); assert.equal(tag(w.tool, 'stick').label, 'Zoom, turn');
  w.tool.b[4] = true; w.frame(); assert.equal(tag(w.tool, 'trigger').label, '+ select'); assert.deepEqual([tag(w.tool, 'primary').label, tag(w.tool, 'primary').held], ['+ select', true]); w.tool.b[4] = false; w.tool.b[5] = true; w.run(20); assert.equal(tag(w.tool, 'trigger').label, '+ neighbors'); assert.equal(tag(w.off, 'trigger').label, '+ neighbors');
  w.tool.b[5] = false; w.run(20); w.press(w.tool); w.turnBy(w.tool, 9); assert.equal(tag(w.tool, 'primary').label, 'Pin on release'); assert.equal(tag(w.tool, 'stick').label, 'Nearer, farther'); assert.ok(tag(w.tool, 'trigger').held);
});
test('5.2 a hand gets at most four labels', () => {
  const w = world({ kind: 'hand' }); w.r.hit = node(); w.frame(); assert.deepEqual(w.input.describe(w.ctx, 0).map(t => t.label), ['Select, drag to move', 'Expand', 'Menu', 'Other hand pinches: + select']); assert.deepEqual(w.input.describe(w.ctx, 99), []);
});
test('5.6 shortcut() follows the main hand and the kind of source', () => {
  const r = createInput(), l = createInput({ main: 'left' }), s = c => [r.shortcut(c, 'controller'), l.shortcut(c, 'controller'), r.shortcut(c, 'hand')];
  assert.deepEqual(s('undo'), ['X', 'A', null]); assert.deepEqual(s('close'), ['B', 'Y', null]); assert.deepEqual(s('commands'), ['Hold Y', 'Hold B', null]); assert.deepEqual(s('select.grow'), ['Hold B + tap', 'Hold Y + tap', null]); assert.deepEqual(s('expand.default'), ['Double tap', 'Double tap', 'Double pinch']); assert.deepEqual(s('minimap'), ['Left stick click', 'Right stick click', null]); assert.equal(r.shortcut('nothing', 'hand'), null);
});
test('5.1 one table: every binding has words or is a stated nothing, and every shortcut names its command', () => {
  for (const b of BINDINGS) { assert.ok(b.on && typeof b.when === 'function'); if (b.cmd) assert.ok(b.keys, b.on); }
  assert.equal(TUNE.doubleMs, 650); assert.equal(createInput({ tune: { nodeConeDeg: { hand: 9 } } }).aimFor(0).node / RAD, 1.5);
});
kinds('any mess of events keeps one end for each start', (kind, main) => {
  const w = world({ kind, main }); let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n, hits = [empty, node, link, () => panel('p', { drag: 'scroll' }), () => panel('q'), () => hit('badge', 'badge/a', { id: 'a', kind: 'node' })];
  for (let i = 0; i < 6000; i++) { const s = rnd(2) ? w.r : w.l; switch (rnd(12)) { case 0: s.hit = hits[rnd(hits.length)](); break; case 1: w.press(s); break; case 2: w.release(s); break; case 3: w.cut(s); break; case 4: s.tracked = !s.tracked; break; case 5: s.there = !s.there; break; case 6: w.grip(s, !s.squeeze); break; case 7: s.b[4 + rnd(2)] = !!rnd(2); break; case 8: s.stick = [rnd(3) - 1, rnd(3) - 1]; break; case 9: w.ctx.tool = ['point', 'add', 'lasso', 'brush'][rnd(4)]; break; case 10: w.see(rnd(4) ? 'visible' : 'hidden'); break; default: w.turnBy(s, rnd(20) - 10, 60 + rnd(300)); } }
  w.see('visible'); for (const s of [w.r, w.l]) { s.there = s.tracked = true; s.b = {}; } w.all.push(...w.input.cancel('close')); assert.equal(balanced(w.all), 0); let up = 0; for (const p of wheels(w.all)) { if (p === 'open') up++; else assert.ok(--up >= 0, 'a wheel that never opened'); } assert.equal(up, 0); const h = of(w.all, 'history'); assert.ok(h.filter(x => x.phase === 'start').length === h.filter(x => x.phase === 'end' || x.phase === 'cancel').length);
});
