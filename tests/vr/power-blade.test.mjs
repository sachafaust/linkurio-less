// The light blade without a headset: what a swing crosses, and who loses the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hops, nearOf } from '../../static/vr/powers.js';
import { lostOf, sweep, through, triangle } from '../../static/vr/powers/blade.js';

const at = (deg, len = 2.6) => ({ o: [0, 0, 0], d: [Math.sin(deg * Math.PI / 180), 0, -Math.cos(deg * Math.PI / 180)], len }), hit = (T, p, q) => T.map(t => through(t, ...p, ...q)).find(u => u >= 0) ?? -1;
const graph = (n, links) => ({ nodes: Array.from({ length: n }, (_, id) => ({ id })), hidden: new Uint8Array(n), curves: links.map(([a, b]) => ({ a, b })) });

test('a line goes through a triangle at one point, or beside it', () => {
  const T = triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]); assert.equal(through(T, 0.2, 0.2, -1, 0.2, 0.2, 3), 0.25); assert.equal(through(T, 0.8, 0.8, -1, 0.8, 0.8, 3), -1); assert.equal(through(T, 0.2, 0.2, 1, 0.2, 0.2, 3), -1); assert.equal(through(triangle([0, 0, 0], [1, 0, 0], [2, 0, 0]), 0.5, -1, 0, 0.5, 1, 0), -1);
});
test('a swing cuts what it crosses at any depth up to the end of the blade, however fast', () => {
  for (const [a, b] of [[-3, 3], [-40, 40]]) { const T = sweep(at(a), at(b)); for (const z of [-0.4, -1.8, -2.55]) assert.ok(hit(T, [0, -0.2, z], [0, 0.2, z]) >= 0, `${a}..${b} at ${z}`); assert.equal(hit(T, [0, -0.2, -2.7], [0, 0.2, -2.7]), -1, 'beyond the end'); assert.equal(hit(T, [0, 0.1, -1], [0, 0.4, -1]), -1, 'above it'); }
  assert.ok(sweep(at(-40), at(40)).length > 20, 'a wide step is an arc'); assert.ok(hit(sweep(at(-40), at(40)), [0, -0.1, -2.58], [0, 0.1, -2.58]) >= 0, 'the far edge of a wide step is no chord');
});
test('no link slips through between two frames', () => { let n = 0; for (let k = 0; k < 40; k++) { const x = (k - 20) * 0.05 + 0.013; for (let a = -45; a < 45; a += 9) if (hit(sweep(at(a), at(a + 9)), [x, -0.1, -1.5], [x, 0.1, -1.5]) >= 0) n++; } assert.equal(n, 40, 'each one once'); });
test('a blade at rest cuts nothing', () => { assert.equal(hit(sweep(at(5), at(5)), [Math.sin(5 * Math.PI / 180) * 1.5, -0.1, -1.5], [0.2, 0.1, -1.5]), -1); });
test('lost are those that had a way and have none any more', () => {
  const G = graph(6, [[0, 1], [1, 2], [2, 3], [0, 2]]); assert.deepEqual(lostOf(G, 0, new Set([1])), []); assert.deepEqual(lostOf(G, 0, new Set([1, 3])), [2, 3]); assert.deepEqual(lostOf(G, 0, new Set([0, 1, 2, 3])), [1, 2, 3]); assert.deepEqual([...hops(nearOf(G), [0])], [0, 1, 1, 2, -1, -1]);
});
test('1,500 links and a fast swing take well under a frame', () => {
  const T = sweep(at(-6), at(6)); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647 * 2 - 1, L = Array.from({ length: 1500 }, () => [r(), r(), r() - 1.8, r(), r(), r() - 1.8]); let n = 0; for (let i = 0; i < 50; i++) for (const l of L) for (const t of T) if (through(t, ...l) >= 0) n++; const t0 = performance.now(); for (let i = 0; i < 50; i++) for (const l of L) for (const t of T) if (through(t, l[0], l[1], l[2], l[3], l[4], l[5]) >= 0) n++; const ms = (performance.now() - t0) / 50; assert.ok(n > 0); assert.ok(ms < 3, `${ms.toFixed(2)} ms`);
});
test('a cut can be left out while counting, without a new list of neighbors', () => {
  const G = graph(6, [[0, 1], [1, 2], [2, 3], [0, 2]]), near = nearOf(G), cut = new Set([1, 3]); assert.deepEqual([...hops(near, [0], cut)], [...hops(nearOf(G, cut), [0])]); assert.deepEqual(lostOf(G, 0, cut, near), lostOf(G, 0, cut));
});
