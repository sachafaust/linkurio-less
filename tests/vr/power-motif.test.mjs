import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { bins, commonShape, cornersOf, netOf, run, search, shapeOf, shuffled, turns, verdict } from '../../static/vr/powers/motif.js';
import { random } from '../../static/vr/powers/_stage.js';

const graph = (cats, pairs, more = {}) => ({ nodes: [...cats].map((category, i) => ({ id: 'n' + i, kind: 'node', category })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(cats.length), curveHidden: new Uint8Array(pairs.length), ...more });
const count = (net, shape) => run(search(net, shape)).ways / turns(shape);

test('finds every place with the same shape and the same types, once', () => {
  const net = netOf(graph('ABCABCAB', [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [6, 7], [2, 7], [2, 1]])), s = shapeOf(net, [0, 1, 2]); assert.deepEqual(s.links, [[0, 1], [0, 2], [1, 2]]); assert.equal(count(net, s), 2);
  const seen = []; run(search(net, s, { each: at => seen.push([...at]) })); assert.deepEqual(seen.sort((a, b) => a[0] - b[0]), [[0, 1, 2], [3, 4, 5]]);
});
test('a shape that lies on itself in several ways still counts once', () => { const net = netOf(graph('AAAA', [[0, 1], [1, 2], [2, 0], [2, 3]])), t = shapeOf(net, [0, 1, 2]); assert.equal(turns(t), 6); assert.equal(count(net, t), 1); const p = shapeOf(net, [0, 2, 3]); assert.equal(turns(p), 2); assert.equal(count(net, p), 5); }); // paths of three: 5
test('a corner of any type finds more', () => { const net = netOf(graph('ABCD', [[0, 1], [1, 2], [1, 3]])), s = shapeOf(net, [0, 1, 2]); assert.equal(count(net, s), 1); s.cats[2] = -1; assert.equal(count(net, s), 2); });
test('what is hidden, grey or a bundle is no match', () => {
  const G = graph('ABAB', [[0, 1], [2, 3]]), s = { cats: [0, 1], links: [[0, 1]] }; assert.equal(count(netOf(G), s), 2); G.hidden[0] = 1; assert.equal(netOf(G).pairs.length, 1); G.hidden[0] = 0; G.curveHidden[1] = 1; assert.equal(netOf(G).pairs.length, 1); G.nodes[0].kind = 'hub'; assert.equal(netOf(G).pairs.length, 0);
});
test('shuffled copies keep the links of each node, and the original stays as it is', () => {
  const rnd = random(4), pairs = []; for (let i = 0; i < 60; i++) for (let j = i + 1; j < 60; j++) if (rnd() < 0.08) pairs.push([i, j]); const net = netOf(graph('ABC'.repeat(20), pairs)), was = JSON.stringify(net.pairs), x = shuffled(net, random(9)); assert.equal(JSON.stringify(net.pairs), was); assert.deepEqual(x.near.map(l => l.length), net.near.map(l => l.length));
  assert.notDeepEqual(x.pairs, net.pairs); assert.equal(new Set(x.pairs.map(p => [...p].sort((a, b) => a - b).join())).size, net.pairs.length); assert.ok(x.pairs.every(([a, b]) => a !== b));
});
test('too much to count: it gives up and says so', () => { const net = netOf(graph('H' + 'A'.repeat(300), Array.from({ length: 300 }, (_, i) => [0, i + 1]))), r = run(search(net, shapeOf(net, [0, 1, 2, 3, 4]), { steps: 20000 })); assert.equal(r.full, false); assert.ok(r.ways > 1000); });
test('begins with a closed shape that is found several times, not with the one node that holds all', () => {
  const pairs = []; for (let k = 0; k < 4; k++) { const a = 1 + k * 3; pairs.push([a, a + 1], [a + 1, a + 2], [a + 2, a]); } for (let i = 1; i < 13; i++) pairs.push([0, i]); const net = netOf(graph('H' + 'ABC'.repeat(4), pairs)), ids = commonShape(net, i => (i > 9 ? 0 : 5)); assert.deepEqual([...ids].sort((a, b) => a - b), [10, 11, 12]);
  assert.equal(commonShape(netOf(graph('AB', [[0, 1]]))), null); assert.equal(commonShape(netOf(graph('ABC', [[0, 1], [1, 2]]))).length, 3);
});
test('says what the count means', () => {
  assert.match(verdict(23, [3, 4, 5, 4]).text, /^6 times/); assert.equal(verdict(23, [3, 4, 5, 4]).about, 'about 4'); assert.equal(verdict(5, [0, 0]).text, 'None in 2 shuffled copies'); assert.equal(verdict(4, [3, 4, 5]).text, 'No more than chance makes'); assert.equal(verdict(1, [8, 9, 7]).text, 'Rarer than by chance'); assert.equal(verdict(8, [0, 1, 0, 0]).about, 'less than 1');
});
test('the bars hold all copies, and the real count is on the picture', () => { const b = bins(23, [0, 3, 4, 5, 9]); assert.equal(b.bars.reduce((x, y) => x + y), 5); assert.ok(b.at > 0 && b.at < 1); assert.ok(bins(400, [350, 420, 380]).bars.length <= 8); });
test('corners stand apart, and the middle of a star in the middle', () => { const at = cornersOf({ cats: [0, 1, 2, 3], links: [[1, 0], [1, 2], [1, 3]] }); assert.deepEqual(at[1], [0, 0]); for (const s of [{ cats: [0, 1, 2], links: [[0, 1], [1, 2]] }, { cats: [0, 1, 2, 3, 4], links: [[0, 1], [1, 2], [2, 3], [3, 4]] }]) { const p = cornersOf(s); for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) > 0.8); } });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph('AB', [[0, 1]]) } })); assert.equal(power.needs({ S: { G: graph('ABC', [[0, 1], [1, 2]]) } }), null); });
test('a large canvas is searched in a moment', () => {
  const rnd = random(2), G = graph('ABCDE'.repeat(400), Array.from({ length: 4000 }, () => [Math.floor(rnd() ** 2 * 2000), Math.floor(rnd() * 2000)]).filter(([a, b]) => a !== b)), t = performance.now(), net = netOf(G), ids = commonShape(net), r = run(search(net, shapeOf(net, ids))); assert.ok(r.ways); shuffled(net, rnd); assert.ok(performance.now() - t < 1200, `${performance.now() - t} ms`);
});
