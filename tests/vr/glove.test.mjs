// The gloves without a canvas: where things stand on the two menus, and that each layout and each power has a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { ARCH, exitPlan, fan, holdPlan, kindOf, kitPlan, nameOf } from '../../static/vr/gloveplan.js';

const root = new URL('../../', import.meta.url);
registerHooks({ resolve: (name, ctx, next) => name === 'three' ? { url: new URL('static/vendor/three.module.js', root).href, shortCircuit: true } : next(name, ctx) });
const { drawn, MODELS, POWER_MODELS, POWER_TINT } = await import('../../static/vr/glove.js'), { LAYOUTS } = await import('../../static/vr/sim.js'), { DISCIPLINES, POWERS, SKILLS, pinned, rowOf } = await import('../../static/vr/powers.js');
const LOOKS = ['sphere', 'layers', 'force', 'radial', 'hierarchical', 'families'], NAMES = POWERS.map(p => p.name), TABS = DISCIPLINES.map(d => d.id), plans = { fan: fan(LOOKS, NAMES, TABS), six: fan(LOOKS, NAMES.slice(1), TABS), bare: fan(LOOKS, NAMES), kit: kitPlan(), hold: holdPlan(), exit: exitPlan(), tools: exitPlan(['a', 'b', 'c']) };

test('nothing on a menu overlaps, nothing sticks out, and a finger can hit all of it', () => {
  for (const [name, p] of Object.entries(plans)) for (const [i, z] of p.zones.entries()) {
    assert.ok(z.x >= 0.5 && z.y >= 0.5 && z.x + z.w <= p.w - 0.5 && z.y + z.h <= p.h - 0.3, `${name} ${z.id} sticks out`); assert.ok(z.w >= 4.69 && z.h >= 4.69, `${name} ${z.id} is under 37 mm at 45 cm`);
    for (const q of p.zones.slice(i + 1)) assert.ok(z.x + z.w <= q.x + 0.01 || q.x + q.w <= z.x + 0.01 || z.y + z.h <= q.y + 0.01 || q.y + q.h <= z.y + 0.01, `${name}: ${z.id} on ${q.id}`);
  }
});
test('the left menu has all seven powers, six layouts and Undo at once, on two arcs', () => {
  const { zones, w, h } = plans.fan, of = k => zones.filter(z => z.id.startsWith(k)); assert.equal(of('start/').length, 7); assert.equal(of('layout/').length, 6); assert.ok(zones.some(z => z.id === 'undo')); assert.ok(w <= 45 && h <= 27, `${w} x ${h} is more than one sees at once`);
  const p = of('start/'); assert.ok(Math.max(...p.map(z => z.cy)) < Math.min(...of('layout/').map(z => z.cy)) - 8); assert.ok(p[0].cy - p[3].cy > ARCH * 0.5 && Math.abs(p[0].cy - p[6].cy) < 1e-9, 'the sides stand lower');
});
test('the right menu is about the selection first, then the pockets, then four keys', () => { const y = id => plans.kit.zones.find(z => z.id === id).y; assert.ok(plans.kit.head < y('act/0') && y('act/4') < y('pocket/0') && y('pocket/2') < y('key/0')); assert.equal(plans.kit.zones.length, 13); });
test('the way out of a power is large, and its keys are below', () => { for (const p of [plans.exit, plans.tools]) { const [z] = p.zones; assert.equal(z.id, 'exit'); assert.ok(z.w >= 18 && z.h >= 7); } assert.equal(plans.tools.zones.length, 4); });
test('an id says what it is', () => { assert.deepEqual(['layout/force', 'start/globe', 'undo', 'pocket/1', 'exit', 'act/2', 'key/0', 'path', 'power/again', 'tab/science'].map(kindOf), ['model', 'model', 'model', 'pocket', 'exit', 'key', 'key', 'key', 'key', 'tab']); assert.equal(nameOf('start/globe'), 'globe'); });
test('every layout and every power has a model of its own that stays in its place, and every power a color', () => {
  for (const id of [...LAYOUTS, 'wall']) { assert.ok(MODELS[id], id); const m = MODELS[id](), all = [...m.dots.map(d => d.slice(0, 3)), ...m.bars.flat(), ...m.wires.flat(), ...m.plates.flat()]; assert.ok(m.dots.length > 1, id); for (const p of all) { assert.ok(p.every(Number.isFinite), id); assert.ok(Math.abs(p[0]) <= 2.7 && Math.abs(p[1]) <= 2.2, `${id} ${p}`); } }
  for (const id of NAMES) { assert.ok(POWER_MODELS[id], id); assert.match(POWER_TINT[id], /^#[0-9a-f]{6}$/); const m = POWER_MODELS[id](); for (const p of [...m.dots.map(d => d.slice(0, 3)), ...m.bars.flat(), ...m.tubes.flatMap(t => t[0])]) { assert.ok(p.every(Number.isFinite), id); assert.ok(Math.abs(p[0]) <= 2.7 && Math.abs(p[1]) <= 2.2, `${id} ${p}`); } } assert.equal(new Set(Object.values(POWER_TINT)).size, NAMES.length);
});
test('another tab changes neither the size nor the place of a layout', () => { const at = p => p.zones.filter(z => !z.id.startsWith('start/')); assert.deepEqual(at(plans.fan), at(plans.six)); assert.deepEqual([plans.fan.w, plans.fan.h], [plans.six.w, plans.six.h]); });
test('every skill has its place, a name of its own and an icon, and a long discipline shows six and All', async () => {
  const { LINES } = await import('../../static/vr/ink.js'); assert.equal(SKILLS.length, 29); assert.equal(new Set(SKILLS.map(p => p.name)).size, 29); for (const p of SKILLS.slice(7)) { assert.ok(LINES[p.icon], p.icon); assert.ok(p.label && p.line, p.name); }
  assert.deepEqual(DISCIPLINES.map(d => rowOf(d).length), [7, 7, 6, 6]); const d = DISCIPLINES[1]; assert.deepEqual(rowOf(d), ['rules', 'faults', 'gravity', 'river', 'rain', 'ghosts', 'more']); assert.deepEqual(rowOf(d, null, true), ['motif', 'worlds', 'shape', 'onion', null, null, 'fewer']); assert.deepEqual(rowOf(DISCIPLINES[2], null, true), rowOf(DISCIPLINES[2])); { const at = second => fan([], rowOf(d, null, second)).zones.find(z => /more|fewer/.test(z.id)).x; assert.equal(at(false), at(true)); } assert.deepEqual(pinned(d, ['onion', 'shape', 'nothing']), ['rules', 'faults', 'gravity', 'river', 'shape', 'onion']);
});
test('a skill without a model of its own is its icon in tubes', () => { const m = drawn('onion', [[[-9, 0], [9, 0], [9, 9]], [[1, 1], [1.05, 1]]]); assert.equal(m.tubes.length, 1); assert.equal(m.dots.length, 1); assert.ok(drawn('onion', []).dots.length); });
