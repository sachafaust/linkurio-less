import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { alike, linksOf, missing, odd, spread } from '../../static/vr/powers/ghosts.js';

const graph = (kinds, pairs) => ({ nodes: [...kinds].map((c, i) => ({ id: 'n' + i, kind: 'node', category: c, props: {} })), curves: pairs.map(([a, b]) => ({ a, b, count: 1 })), hidden: new Uint8Array(kinds.length), curveHidden: new Uint8Array(pairs.length) });

test('two that share all their neighbors match better than two that share half, and more of them say more', () => {
  const G = graph('aabbbbcc', [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [6, 2], [6, 3], [7, 3], [7, 5]]), near = linksOf(G), full = alike(near, 0, 1), half = alike(near, 6, 7); assert.equal(full.shared.length, 3); assert.equal(full.of, 3); assert.equal(half.shared.length, 1); assert.equal(half.of, 3); assert.ok(full.p > 0.7 && full.p < 1 && half.p < full.p); assert.ok(alike(near, 0, 1, 4).p < full.p);
});
test('nodes of one kind that share all need no link, the link that only one of them has is missing at the other', () => {
  const G = graph('aabbbd', [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [0, 5]]), m = missing(G); assert.ok(!m.some(x => x.a === 0 && x.b === 1)); const g = m.find(x => x.a === 1 && x.b === 5); assert.equal(g.why, 'twin'); assert.equal(g.twin, 0); assert.deepEqual([...g.shared].sort(), [2, 3, 4]); assert.equal(m[0], g);
});
test('two that share neighbors, in a graph where such nodes are linked elsewhere', () => {
  const G = graph('aaaaaa', [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [4, 5]]), g = missing(G).find(x => x.a === 0 && x.b === 1); assert.equal(g.why, 'shared'); assert.equal(g.shared.length, 3); assert.ok(!missing(G).some(x => G.curves.some(c => c.a === x.a && c.b === x.b)), 'a link that is there is no ghost');
});
test('what each has once, like an address, is not missing at its double', () => {
  const G = graph('aabbbcc', [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [0, 5], [1, 6]]); assert.ok(!missing(G, linksOf(G), { least: 0 }).some(x => x.b >= 5));
});
test('accounts, hubs and what is hidden are no evidence', () => {
  const pairs = [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [0, 5]]; for (const off of [G => { G.hidden[2] = G.hidden[3] = 1; }, G => { G.nodes[2].kind = G.nodes[3].kind = 'hub'; }, G => { G.nodes[2].category = G.nodes[3].category = 'AWSAccount'; }, G => { G.curveHidden[0] = G.curveHidden[1] = 1; }]) { const G = graph('aabbbd', pairs); off(G); assert.equal(missing(G).length, 0); }
});
test('the only one of its kind with such a link is odd, a usual link is not', () => {
  const G = graph('aaaaaabbbbbbc', [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11], [0, 12]]), o = odd(G); assert.equal(o.length, 1); assert.deepEqual([o[0].a, o[0].b, o[0].n, o[0].of, o[0].k], [0, 12, 1, 6, 6]);
  assert.equal(odd(graph('aaaaaabbbbbbc', [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11], [0, 12], [6, 12]])).filter(x => x.b === 12 && x.a === 0).length, 0, 'a shared neighbor speaks for it');
});
test('points move apart and stay in the box', () => { const p = spread([[0, 0], [0, 0], [0.01, 0], [0.9, 0.4]], 0.2, 1, 0.5); p.forEach((a, i) => { assert.ok(Math.abs(a[0]) <= 1 && Math.abs(a[1]) <= 0.5); for (let j = 0; j < i; j++) assert.ok(Math.hypot(a[0] - p[j][0], a[1] - p[j][1]) > 0.14); }); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph('ab', [[0, 1]]) } })); assert.equal(power.needs({ S: { G: graph('aba', [[0, 1], [1, 2]]) } }), null); });
