import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { banks, chooseEnds, flowOf, netOf, streams } from '../../static/vr/powers/river.js';

const graph = (n, pairs, more = {}) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, kind: 'node', category: 'Thing', props: {} })), curves: pairs.map(([a, b, count = 1]) => ({ a, b, count })), hidden: new Uint8Array(n), curveHidden: new Uint8Array(pairs.length), ...more });
const ends = (net, cut) => cut.map(p => [net.pairs[p].a, net.pairs[p].b].join('-')).sort();
/** What runs into a node runs out of it again, but at the two ends. */
function balanced(net, r, s, t) { const sum = new Array(net.n).fill(0); for (const e of streams(net, r.f)) { sum[e.a] -= e.much; sum[e.b] += e.much; } sum.forEach((x, i) => assert.equal(x, i === s ? -r.value : i === t ? r.value : 0, `node ${i}`)); }

test('the narrowest point in the middle: 0 to 7 over the two links 2-3 and 4-5', () => {
  const net = netOf(graph(8, [[0, 1], [0, 2], [0, 4], [1, 2], [1, 4], [2, 3], [4, 5], [3, 6], [5, 6], [3, 7], [5, 7], [6, 7]])), r = flowOf(net, 0, 7); assert.equal(r.value, 2); assert.deepEqual(ends(net, r.cut), ['2-3', '4-5']); assert.ok(r.middle && !r.behind[0] && r.behind[7]); balanced(net, r, 0, 7);
});
test('parallel links let more through, and the number of links in the cut is as large as the flow', () => {
  const net = netOf(graph(3, [[0, 1, 3], [0, 1], [1, 2, 2]])), r = flowOf(net, 0, 2); assert.equal(r.value, 2); assert.deepEqual(ends(net, r.cut), ['1-2']); assert.equal(r.cut.reduce((a, p) => a + net.pairs[p].cap, 0), 2);
});
test('random graphs: the cut is as large as the flow, and without it nothing gets through', () => {
  let x = 7; const rnd = k => (x = (x * 48271) % 2147483647) % k; for (let g = 0; g < 40; g++) { const links = Array.from({ length: 34 }, () => [rnd(14), rnd(14), 1 + rnd(3)]).filter(([a, b]) => a !== b), G = graph(14, links), net = netOf(G), r = flowOf(net, 0, 13); balanced(net, r, 0, 13); assert.equal(r.cut.reduce((a, p) => a + net.pairs[p].cap, 0), r.value); for (const p of r.cut) for (const k of net.pairs[p].curves) G.curveHidden[k] = 1; assert.equal(flowOf(netOf(G), 0, 13).value, 0); }
});
test('the streams stand in columns, and only the narrow ones cross the line', () => {
  const net = netOf(graph(8, [[0, 1], [0, 2], [0, 4], [1, 2], [1, 4], [2, 3], [4, 5], [3, 6], [5, 6], [3, 7], [5, 7], [6, 7]])), r = flowOf(net, 0, 7), l = streams(net, r.f), b = banks(l, 0, 7, r.behind); assert.equal(b.at.get(0)[0], 0); assert.equal(b.at.get(7)[0], 1);
  l.forEach((e, k) => { assert.ok(b.at.get(e.a)[0] < b.at.get(e.b)[0]); assert.equal(b.at.get(e.a)[0] < b.cutX && b.at.get(e.b)[0] > b.cutX, r.cut.includes(e.p)); assert.equal(b.ways[k][0], e.a); assert.equal(b.ways[k].at(-1), e.b); }); const spots = [...b.at.values()].map(String); assert.equal(new Set(spots).size, spots.length);
});
test('accounts, hubs and what is hidden let nothing through', () => {
  const G = graph(4, [[0, 1], [1, 2], [0, 3], [3, 2]]); G.nodes[1].category = 'AWSAccount'; assert.equal(flowOf(netOf(G), 0, 2).value, 1); assert.equal(flowOf(netOf(G, true), 0, 2).value, 2); G.nodes[3].kind = 'hub'; assert.equal(flowOf(netOf(G), 0, 2).value, 0); assert.equal(flowOf(netOf(G, false, [1]), 0, 1).value, 1);
});
test('it starts where the outside gets in, and runs to where data is', () => {
  const G = graph(6, [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5]]); G.nodes[0].props = { exposed_internet: true }; G.nodes[5].category = 'AWSS3Bucket'; const e = chooseEnds(G); assert.deepEqual([e.s, e.t], [0, 5]); assert.equal(chooseEnds(G, 2).s, 2);
});
test('a canvas in two parts: both ends are in one part', () => {
  const G = graph(9, [[0, 1], [0, 2], [1, 2], [3, 4], [3, 5], [4, 6], [5, 6], [3, 6], [4, 5]]); G.nodes[0].props = { exposed_internet: true }; G.nodes[6].category = 'AWSS3Bucket'; const e = chooseEnds(G); assert.ok(flowOf(netOf(G), e.s, e.t).value > 0); const f = chooseEnds(G, 0); assert.ok(f.s === 0 && [1, 2].includes(f.t));
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph(3, []) } })); assert.equal(power.needs({ S: { G: graph(2, [[0, 1]]) } }), null); });
