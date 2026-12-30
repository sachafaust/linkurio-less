import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { busiest, crowd, entries, firstPair, inHundred, stand, targets, through, walk, worth } from '../../static/vr/powers/worlds.js';
import { netOf } from '../../static/vr/powers/motif.js';
import { random } from '../../static/vr/powers/_stage.js';

const graph = (nodes, pairs) => { const G = { nodes: nodes.map((n, i) => ({ id: 'n' + i, kind: 'node', labels: [], props: {}, ...(typeof n === 'string' ? { category: n } : n) })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(pairs.length) }; return G; };
const key = (net, a, b) => Math.min(a, b) * net.n + Math.max(a, b);
// 0 start, two ways to 5: over 1 and 2, or over 3 and 4. 6 is a dead end
const two = () => netOf(graph(Array(7).fill('X'), [[0, 1], [1, 2], [2, 5], [0, 3], [3, 4], [4, 5], [1, 6]]));

test('the same walks each time, and none when the way is cut', () => {
  const net = two(), a = walk(net, 0, 5), b = walk(net, 0, 5); assert.equal(a.hits, b.hits); assert.equal(a.share, 1, 'both ways lead there, and nobody turns back or enters a dead end');
  const both = new Set([key(net, 2, 5), key(net, 4, 5)]); assert.equal(walk(net, 0, 5, { cut: both }).hits, 0); assert.equal(walk(net, 0, 5, { gone: new Set([1, 3]) }).hits, 0);
});
test('one cut takes away the walks of one way', () => { const net = two(), on = through(net, 0, 5), r = walk(net, 0, 5, { on, cut: new Set([key(net, 2, 5)]) }); assert.ok(r.share > 0.3 && r.share < 0.7, String(r.share)); assert.equal(r.used.has(key(net, 2, 5)), false); assert.ok(r.seen[4] > 0); });
test('dead ends are left out, but not the start and the target', () => { const net = netOf(graph(Array(6).fill('X'), [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5]])); assert.deepEqual([...through(net, 0, 3)], [1, 1, 1, 1, 0, 0]); });
test('names the link that carries the most, away from the start', () => { const net = netOf(graph(Array(4).fill('X'), [[0, 1], [1, 2], [2, 3]])), r = walk(net, 0, 3); assert.equal(busiest(net, r, 0), key(net, 1, 2)); assert.equal(busiest(net, walk(net, 0, 3, { cut: new Set([key(net, 1, 2)]) }), 0), null); });
test('says it in a hundred', () => { assert.equal(inHundred({ hits: 0, share: 0 }), '0'); assert.equal(inHundred({ hits: 1, share: 0.001 }), 'Less than 1'); assert.equal(inHundred({ hits: 37, share: 0.37 }), '37'); });
test('begins outside and goes for what is worth something', () => {
  const G = graph([{ category: 'AWSEC2Instance', props: { publicipaddress: '1.2.3.4' } }, 'AWSRole', 'AWSS3Bucket', 'AWSEC2Subnet', { category: 'CVE' }], [[0, 1], [1, 2], [0, 3], [3, 1], [0, 4]]), net = netOf(G);
  assert.equal(entries(G, net)[0], 0); assert.ok(worth(G.nodes[2]) > worth(G.nodes[1])); assert.equal(worth(G.nodes[4]), 0); assert.equal(targets(G, net, 0)[0].i, 2); const f = firstPair(G, net); assert.equal(f.start, 0); assert.equal(f.list[0].i, 2);
  assert.equal(firstPair(G, net, [3]).start, 3, 'the selection is the start'); const p = firstPair(G, net, [2, 3]); assert.equal(p.start, 2); assert.equal(p.list[0].i, 3);
});
test('without anything of value it still has a question, and none without links', () => { const G = graph(Array(5).fill('X'), [[0, 1], [1, 2], [2, 3], [3, 4]]); assert.ok(firstPair(G, netOf(G)).list.length); assert.ok(power.needs({ S: { G: graph(['A', 'B'], []) } })); assert.equal(power.needs({ S: { G } }), null); });
test('the stage holds the busiest nodes, each in its own place', () => {
  const pairs = []; for (let i = 1; i < 40; i++) pairs.push([0, i], [i, 40]); for (let i = 1; i < 39; i++) pairs.push([i, i + 1]); const net = netOf(graph(Array(41).fill('X'), pairs)), r = walk(net, 0, 40), ids = crowd(net, r, 0, 40), at = stand(ids, r.when, r.seen); assert.ok(ids.length <= 18); assert.equal(ids[0], 0); assert.equal(ids.at(-1), 40); assert.equal(new Set(ids).size, ids.length);
  const p = ids.map(i => at.get(i)); assert.ok(p.every(x => x && Math.abs(x[0]) <= 1.01 && Math.abs(x[1]) <= 1.1)); for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) > 0.2, `${p[i]} ${p[j]}`);
});
test('a large canvas is ready in a moment', () => {
  const rnd = random(2), types = ['AWSRole', 'AWSS3Bucket', 'AWSEC2Subnet', 'AWSEC2Instance', 'AccountAccessKey'], G = graph(Array.from({ length: 2000 }, (_, i) => ({ category: types[i % 5], props: i % 25 === 3 ? { publicipaddress: '1.2.3.4' } : {} })), Array.from({ length: 4000 }, () => [Math.floor(rnd() ** 2 * 2000), Math.floor(rnd() * 2000)]).filter(([a, b]) => a !== b));
  const t = performance.now(), f = firstPair(G, netOf(G)); assert.ok(f); assert.ok(performance.now() - t < 1200, `${performance.now() - t} ms`);
});
