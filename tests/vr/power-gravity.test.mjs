import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { depths, funnel, heaviest, layOut, pack, rankFrom, unfunnel } from '../../static/vr/powers/gravity.js';
import { isAccount, spots } from '../../static/vr/powers/_notes.js';

const graph = (n, pairs, more = {}) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, kind: 'node', category: 'Thing' })), curves: pairs.map(([a, b, count = 1]) => ({ a, b, count })), hidden: new Uint8Array(n), curveHidden: new Uint8Array(pairs.length), ...more });
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('the shares of a walk add up to one, and what is close and well linked has more', () => {
  const G = graph(6, [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4]]), r = rankFrom(pack(G), 0); near(r.reduce((a, b) => a + b, 0), 1); assert.equal(r[5], 0); assert.deepEqual(heaviest(r, [0]), [2, 1, 3, 4]); assert.ok(r[1] > r[3] && r[3] > r[4]);
});
test('two nodes: the walk is known', () => { const r = rankFrom(pack(graph(2, [[0, 1]])), 0, 0.5); near(r[0], 2 / 3); near(r[1], 1 / 3); });
test('a larger reach moves weight away from the start, and parallel links count', () => {
  const L = pack(graph(4, [[0, 1], [1, 2], [2, 3]])), a = rankFrom(L, 0, 0.5), b = rankFrom(L, 0, 0.92); assert.ok(b[0] < a[0] && b[3] > a[3]); const r = rankFrom(pack(graph(3, [[0, 1, 3], [0, 2]])), 0); near(r[1] / r[2], 3, 0.01);
});
test('accounts, hubs and what is hidden carry no weight', () => {
  const G = graph(4, [[0, 1], [1, 2], [0, 3]]); G.nodes[1].category = 'AWSAccount'; let r = rankFrom(pack(G), 0); assert.equal(r[2], 0); assert.ok(r[3] > 0); assert.ok(rankFrom(pack(G, true), 0)[2] > 0); G.nodes[3].kind = 'hub'; r = rankFrom(pack(G), 0); assert.equal(r[3], 0); near(r[0], 1);
  assert.ok(!isAccount({ category: 'AWSRDSEventSubscription' }) && isAccount({ category: 'AzureSubscription' }));
});
test('the pulled one hangs deepest, the others by their weight', () => { const d = depths(Float64Array.from([0.4, 0.3, 0.1, 0]), 0); assert.equal(d[0], 1); assert.ok(d[1] < 1 && d[1] > d[2] && d[2] > d[3]); assert.equal(d[3], 0); for (const x of [0.2, 0.5, 0.8]) near(funnel(unfunnel(x)), x); });
test('nobody lies on another, nobody leaves the sheet, and the heavy ones lie close to the well', () => {
  const n = 300, base = Float32Array.from({ length: n * 2 }, (_, i) => Math.sin(i * 7.3) * (i % 2 ? 1 : 1.5)), rank = Float64Array.from({ length: n }, (_, i) => 1 / (i + 1)), d = depths(rank, 0), r = 0.03, out = layOut(base, [{ i: 0, u: 0.2, w: 0, d }], 0.3, r, () => false, 1.6, 1.1);
  const far = i => Math.hypot(out[i * 2] - out[0], out[i * 2 + 1] - out[1]); assert.ok(far(1) < far(40) && far(3) < far(120)); for (let i = 0; i < n; i++) { assert.ok(Math.abs(out[i * 2]) <= 1.6001 && Math.abs(out[i * 2 + 1]) <= 1.1001); for (let j = 0; j < i; j++) assert.ok(Math.hypot(out[i * 2] - out[j * 2], out[i * 2 + 1] - out[j * 2 + 1]) > r * 2, `${i} on ${j}`); }
});
test('words find free spots and keep them', () => {
  const box = { x: 0, y: 0, hw: 0.1, hh: 0.02, gap: 0.01 }, list = [box, { ...box, x: 0.02 }, { ...box, y: 0.01 }], got = spots(list), at = got.map((s, i) => [list[i].x + s[0], list[i].y + s[1]]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(at[i][0] - at[j][0]) >= 0.2 || Math.abs(at[i][1] - at[j][1]) >= 0.04, `${i} on ${j}`); assert.deepEqual(spots(list, [], null, got), got);
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph(0, []) } })); assert.equal(power.needs({ S: { G: graph(1, []) } }), null); });
