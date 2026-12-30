import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { coreText, coresOf, heldBy, layersOf, place, seat, shell, sizes, tiesOf } from '../../static/vr/powers/onion.js';

const graph = (n, pairs, more = {}) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(n), curveHidden: new Uint8Array(pairs.length), ...more });
// A clique of four, a triangle that hangs on it, a chain of two, and one node alone.
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3], [3, 4], [4, 5], [5, 3], [5, 6], [6, 7]];

test('the core numbers, also with links twice', () => {
  const G = graph(9, [...PAIRS, [7, 6], [2, 2]]); assert.deepEqual([...coresOf(tiesOf(G))], [3, 3, 3, 3, 2, 2, 1, 1, 0]);
  const L = layersOf(G); assert.deepEqual(L.layers.map(l => [l.k, l.nodes.length]), [[0, 1], [1, 2], [2, 2], [3, 4]]); assert.equal(L.at[8], 0); assert.equal(L.at[0], 3); assert.equal(L.rounds, false);
  assert.equal(coreText(L.layers[3], tiesOf(G)), 'all linked to each other'); assert.equal(heldBy(L.layers[1]), 'hang on by one link'); assert.equal(heldBy(L.layers[0]), 'has no link at all');
});
test('core numbers agree with taking nodes away one by one', () => {
  let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647, pairs = Array.from({ length: 420 }, () => [Math.floor(rnd() ** 2 * 120), Math.floor(rnd() * 120)]), ties = tiesOf(graph(120, pairs)), got = coresOf(ties), slow = new Int32Array(120);
  for (let k = 1; k < 40; k++) { const left = new Set(ties.keys()); for (let more = true; more;) { more = false; for (const i of left) if (ties[i].filter(j => left.has(j)).length < k) { left.delete(i); more = true; } } for (const i of left) slow[i] = k; } assert.deepEqual([...got], [...slow]);
});
test('what is filtered out does not count', () => { const G = graph(9, PAIRS); G.hidden[0] = 1; const L = layersOf(G); assert.equal(L.at[0], -1); assert.equal(L.layers.at(-1).k, 2); });
test('a tree comes off round by round', () => {
  const L = layersOf(graph(6, [[0, 1], [0, 2], [0, 3], [3, 4], [4, 5]])); assert.ok(L.rounds); assert.deepEqual(L.layers[0].nodes, [1, 2, 5]); assert.equal(L.layers.reduce((s, l) => s + l.nodes.length, 0), 6);
  assert.equal(layersOf(graph(4, [[0, 1], [1, 2], [2, 3], [3, 0]])).layers.length, 1, 'a ring has no layers'); assert.equal(layersOf(graph(3, [])).layers.length, 1);
});
test('the shells are open towards the wearer, and everybody has a place of their own', () => {
  const front = [0, 0, 1], pts = shell(200, front, 0.6); assert.equal(pts.length, 200); assert.ok(pts.every(p => p[2] <= 0.6 && Math.abs(Math.hypot(...p) - 1) < 1e-6)); const got = seat(pts.map(() => [0, 1, 0]), pts); assert.equal(new Set(got).size, 200); assert.ok(got[0][1] > 0.95);
  const G = graph(9, PAIRS), ties = tiesOf(G), L = layersOf(G, ties), rest = Float32Array.from({ length: 27 }, (_, i) => Math.sin(i * 3)), P = place(L, ties, rest, [0, 0, 0], front, 1, 0.04); assert.ok(P.dir.every(Number.isFinite)); for (let j = 1; j < P.radii.length; j++) assert.ok(P.radii[j] < P.radii[j - 1]);
  assert.ok(sizes(P.radii, 2, 1)[2] > P.radii[2], 'what is left grows'); assert.ok(sizes(P.radii, 3, 1)[3] < 1);
});
test('two thousand nodes in a moment', () => { let x = 3; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647, n = 2000, G = graph(n, Array.from({ length: 4000 }, () => [Math.floor(rnd() ** 3 * n), Math.floor(rnd() * n)])), t = performance.now(), ties = tiesOf(G), L = layersOf(G, ties); place(L, ties, Float32Array.from({ length: n * 3 }, rnd), [0, 0, 0], [0, 0, 1], 1, 0.03); assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms`); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph(0, []) } })); assert.equal(power.needs({ S: { G: graph(1, []) } }), null); });
