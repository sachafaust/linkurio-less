// The black hole without a headset: the orbits, the place of a kept group, and the kinds.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js';
import { block, kinds, orbits } from '../../static/vr/powers/hole.js';

const flat = o => [Math.cos(o.a) * o.r, o.h, Math.sin(o.a) * o.r], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
test('nodes on rings keep apart, the first ones closest', () => {
  for (const n of [1, 2, 7, 24, 40]) { const o = orbits(n, 0.045), rings = Map.groupBy ? [...Map.groupBy(o, x => x.ring).values()] : [o]; assert.equal(o.length, n); for (let i = 1; i < n; i++) assert.ok(o[i].r >= o[i - 1].r); assert.ok(o.every(x => x.h === 0 && x.r <= 0.48 + 1e-9 && x.r > 0.05 + 0.045)); for (const l of rings) for (let i = 1; i < l.length; i++) assert.ok(far(flat(l[i]), flat(l[i - 1])) > 0.09, `${n}: two touch`); }
});
test('many nodes go round on balls, never further out than the cap', () => { for (const n of [61, 200, 600]) { const o = orbits(n, 0.03); assert.equal(o.length, n); assert.ok(o.every(x => Math.hypot(x.r, x.h) <= 0.48 + 1e-6)); assert.ok(new Set(o.map(x => x.ring)).size > 1); for (let i = 1; i < n; i++) assert.ok(o[i].ring >= o[i - 1].ring); } });
test('what does not fit still has a place for each', () => { const o = orbits(600, 0.06); assert.equal(o.length, 600); assert.ok(o.every(x => Number.isFinite(x.r + x.a + x.h))); });
test('a kept group is a tidy block with its middle at 0', () => { for (const n of [1, 5, 24, 131]) { const b = block(n, 0.1, 0.12); assert.equal(b.length, n); assert.equal(new Set(b.map(p => p.map(v => v.toFixed(4)).join())).size, n); const x = b.map(p => p[0]), y = b.map(p => p[1]); assert.ok(Math.abs(Math.min(...x) + Math.max(...x)) < 1e-9 && Math.abs(Math.min(...y) + Math.max(...y)) < 1e-9); } });
test('kinds by number, without what is hidden or not on the canvas', () => {
  const G = { nodes: [['A'], ['B'], ['B'], ['C', 'hub'], ['A', 'group', 5], ['D']].map(([category, kind = 'node', count]) => ({ category, kind, count })), hidden: [0, 0, 0, 0, 0, 1] }; assert.deepEqual(kinds(G), [['A', 6], ['B', 2]]);
});
