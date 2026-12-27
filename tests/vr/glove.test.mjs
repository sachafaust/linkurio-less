// The glove without a canvas: where things stand on the menu, how it unfolds, how the readout stays level, and that each layout has a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const root = new URL('../../', import.meta.url);
registerHooks({ resolve: (name, ctx, next) => name === 'three' ? { url: new URL('static/vendor/three.module.js', root).href, shortCircuit: true } : next(name, ctx) });
const { MODELS, boardOf, boardPlan, level, samePlan, unfold, zoneAt } = await import('../../static/vr/glove.js'), { LAYOUTS } = await import('../../static/vr/sim.js');
const RAD = Math.PI / 180, plans = { menu: boardPlan('menu', { looks: LAYOUTS }), short: boardPlan('menu', { looks: LAYOUTS, row: false }), pockets: boardPlan('pockets'), power: boardPlan('power'), tools: boardPlan('power', { tools: ['a', 'b', 'c'] }) };

test('nothing on the menu overlaps, nothing sticks out, and a finger can hit all of it', () => {
  for (const [name, p] of Object.entries(plans)) for (const [i, z] of p.zones.entries()) {
    assert.ok(z.x >= 0.5 && z.y >= 0.5 && z.x + z.w <= p.w - 0.5 && z.y + z.h <= p.h - 0.5, `${name} ${z.id} sticks out`); assert.ok(z.w >= 3 && z.h >= 3, `${name} ${z.id} is under 26 mm`);
    for (const q of p.zones.slice(i + 1)) assert.ok(z.x + z.w <= q.x || q.x + q.w <= z.x || z.y + z.h <= q.y || q.y + q.h <= z.y, `${name}: ${z.id} on ${q.id}`);
  }
});
test('the way out of a power is most of what is there', () => { const [z] = plans.power.zones; assert.equal(z.id, 'exit'); assert.ok(z.w * z.h > plans.power.w * plans.power.h * 0.55); });
test('a place finds its zone', () => { const { zones } = plans.menu; for (const z of zones) assert.equal(zoneAt(zones, z.x + z.w / 2, z.y + z.h / 2), z); assert.equal(zoneAt(zones, 0, 0), null); });
test('the zones of a panel come over in degrees, and a panel that is away has the usual plan', () => {
  assert.deepEqual(boardOf({ visible: true, pw: 864, ph: 360, list: { zones: [{ id: 'back', x: 0, y: 0, w: 864, h: 360 }, { id: 'key/0', x: 36, y: 72, w: 180, h: 144 }] } }), { w: 24, h: 10, zones: [{ id: 'key/0', x: 1, y: 2, w: 5, h: 4 }] });
  assert.deepEqual(boardOf({ visible: false, list: { zones: [] } }, 'power'), plans.power); assert.deepEqual(boardOf(null, 'pockets'), plans.pockets);
});
test('the real panel, whose zones reach over the gaps, gives the very plan that was built ahead', () => {
  const p = plans.menu, zones = p.zones.map((z, i) => { const l = z.id.startsWith('layout/'), a = l && i % 3 ? 0.255 : 0, b = l && i % 3 < 2 ? 0.255 : 0, c = l && i > 2 ? 0.2 : 0, d = l && i < 3 ? 0.2 : 0; return { id: z.id, x: (z.x - a) * 36, y: (z.y - c) * 36, w: (z.w + a + b) * 36, h: (z.h + c + d) * 36 }; });
  assert.deepEqual(boardOf({ visible: true, pw: p.w * 36, ph: Math.round(p.h * 36), list: { zones } }, 'menu', { looks: LAYOUTS }), p);
});
test('a plan that differs by the rounding of pixels keeps its shapes', () => {
  const p = plans.menu, near = { ...p, zones: p.zones.map(z => ({ ...z, x: z.x + 0.02, w: z.w + 0.25 })) }; assert.ok(samePlan(p, near)); assert.ok(!samePlan(p, plans.short)); assert.ok(!samePlan(p, { ...p, zones: p.zones.map((z, i) => (i ? z : { ...z, id: 'layout/wall' })) }));
});
test('it unfolds in 150 ms and back, and at once without motion', () => {
  let k = 0, n = 0; while (k < 1) { k = unfold(k, true, 0.01, false); n++; } assert.ok(n >= 15 && n <= 16, n); assert.ok(unfold(1, false, 0.01, false) < 1); assert.equal(unfold(0, true, 0.01, true), 1); assert.equal(unfold(1, false, 0.01, true), 0);
});
test('the readout stays level the short way round, and lets a small sway pass', () => {
  assert.equal(level(1, 1 + 4 * RAD, 1), 1); assert.ok(Math.abs(level(0, 1, 1) - (1 - 5 * RAD)) < 1e-9); const a = level(3, -3, 0.5); assert.ok(a > 3 && a < 3.3, 'over the back, not through the front');
});
test('every layout has a model of its own that stays in its place', () => {
  for (const id of [...LAYOUTS, 'wall']) { assert.ok(MODELS[id], id); const m = MODELS[id](), all = [...m.dots.map(d => d.slice(0, 3)), ...m.bars.flat(), ...m.wires.flat(), ...m.plates.flat()]; assert.ok(m.dots.length > 1, id); for (const p of all) { assert.ok(p.every(Number.isFinite), id); assert.ok(Math.abs(p[0]) <= 2.7 && Math.abs(p[1]) <= 2.2, `${id} ${p}`); } }
});
