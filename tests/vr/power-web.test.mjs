import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { pulled, ropeOf, wayAlong, wayOf } from '../../static/vr/powers/web.js';
import { askRoute, bestOf, hiddenRoute, placesOf } from '../../static/vr/powers/_routes.js';

function graph(n, edges, degree = {}) { // edges: [from, to, type]
  const nodes = Array.from({ length: n }, (_, i) => ({ id: 'n' + i })), raw = new Map(edges.map(([a, b, type = 'X'], k) => ['e' + k, { id: 'e' + k, source: 'n' + a, target: 'n' + b, type }]));
  return { nodes, index: new Map(nodes.map((x, i) => [x.id, i])), groupOf: new Map(), curves: edges.map(([a, b, type = 'X']) => ({ a, b, type, slot: 0, slots: 1 })), curveOf: new Map(edges.map((_, k) => ['e' + k, k])), hidden: new Uint8Array(n), curveHidden: new Uint8Array(edges.length), doc: { raw, nodes: new Map(nodes.map((x, i) => [x.id, { degree: degree[i] }])) } };
}
test('goes round a busy node when it can, and says when it cannot', () => {
  const G = graph(5, [[0, 1], [1, 2], [0, 3], [3, 4], [4, 2]], { 1: 400 }); assert.deepEqual(wayOf(G, 0, 2).nodes, [0, 3, 4, 2]); assert.deepEqual(wayOf(G, 0, 2).curves, [2, 3, 4]); assert.deepEqual(wayOf(G, 0, 2).only, []);
  const H = graph(3, [[0, 1], [1, 2]], { 1: 400 }); assert.deepEqual(wayOf(H, 0, 2), { nodes: [0, 1, 2], curves: [0, 1], only: ['n1'] });
});
test('uses only what is drawn', () => {
  const G = graph(4, [[0, 1], [1, 3], [0, 2], [2, 3]]); G.curveHidden[1] = 1; assert.deepEqual(wayOf(G, 0, 3).nodes, [0, 2, 3]); G.hidden[2] = 1; assert.equal(wayOf(G, 0, 3), null); assert.equal(wayOf(graph(3, [[0, 1]]), 0, 2), null);
});
test('names the link that says more, and finds the way to a group by what is drawn', () => {
  const G = graph(2, [[0, 1, 'RESOURCE'], [0, 1, 'CAN_ACCESS']]); assert.deepEqual(wayOf(G, 0, 1).curves, [1]);
  const H = graph(3, [[0, 1], [1, 2]]); H.doc.raw.delete('e1'); assert.deepEqual(wayOf(H, 0, 2).nodes, [0, 1, 2]);
});
test('the rope hangs evenly, in reach and never at the face', () => {
  const head = [0, 1.6, 0], p = ropeOf(5, [-0.35, 1.4, -0.4], [0.35, 1.4, -0.4], head), far = p.map(x => Math.hypot(x[0], x[1] - 1.6, x[2])); assert.ok(far.every(d => d >= 0.55 && d < 1), far); assert.ok(p[2][1] < p[0][1], 'it sags');
  const gaps = p.slice(1).map((x, i) => x[0] - p[i][0]); assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1e-6);
  const long = ropeOf(9, [-0.05, 1.4, -0.3], [0.05, 1.4, -0.3], head); assert.ok(long[8][0] - long[0][0] > 0.7, 'hands together: still room for each'); const spread = ropeOf(5, [-0.7, 1.4, -0.1], [0.7, 1.4, -0.1], head); assert.ok([...long, ...spread].every(x => Math.hypot(x[0], x[1] - 1.6, x[2]) >= 0.499)); assert.ok(spread[2][1] > 1.45, 'above the hands');
});
test('toward the wearer or apart reels in', () => { const was = { far: 0.6, wide: 0.4 }; assert.equal(pulled(was, was), 0); assert.equal(pulled(was, { far: 0.4, wide: 0.4 }), 1); assert.equal(pulled(was, { far: 0.6, wide: 0.7 }), 1); assert.equal(pulled(was, { far: 0.8, wide: 0.3 }), 0); });
test('needs a link', () => { assert.ok(power.needs({ S: { G: graph(2, []) } })); assert.equal(power.needs({ S: { G: graph(2, [[0, 1]]) } }), null); });

const E = (a, b, type = 'X') => ({ id: `${a}-${b}`, source: a, target: b, type }), docOf = (ids, edges) => ({ nodes: new Map(ids.map(id => [id, { id, category: /^acc/.test(id) ? 'AWSAccount' : 'Thing', degree: 1 }])), raw: new Map(edges.map(e => [e.id, e])) });
test('finds the way through what is hidden, and an account only when nothing else connects the two', () => {
  const doc = docOf(['a', 'b', 'c', 'd', 'acc'], [E('acc', 'a'), E('acc', 'b'), E('a', 'c'), E('c', 'd'), E('d', 'b')]); assert.deepEqual(hiddenRoute(doc, 'a', 'b'), { ids: ['a', 'c', 'd', 'b'], only: false });
  const few = docOf(['a', 'b', 'acc'], [E('acc', 'a'), E('acc', 'b')]); assert.deepEqual(hiddenRoute(few, 'a', 'b'), { ids: ['a', 'acc', 'b'], only: true }); assert.equal(hiddenRoute(docOf(['a', 'b'], []), 'a', 'b'), null);
});
test('a route by its ids needs every link of it', () => { const G = graph(3, [[0, 1], [1, 2]]); assert.deepEqual(wayAlong(G, ['n0', 'n1', 'n2']), { nodes: [0, 1, 2], curves: [0, 1], only: [] }); G.curveHidden[1] = 1; assert.equal(wayAlong(G, ['n0', 'n1', 'n2']), null); assert.equal(wayAlong(G, ['n0', 'x']), null); });
test('new nodes stand between the two next to them that have a place', () => { const at = { a: [0, 0, 0], d: [3, 0, 0] }, p = placesOf(['a', 'b', 'c', 'd'], id => at[id]); assert.deepEqual([...p.keys()], ['b', 'c']); assert.ok(Math.abs(p.get('b')[0] - 1) < 1e-9 && p.get('b')[1] > 0); });
test('asks Neo4j for one that says more first, then for any', async () => {
  const asked = [], doc = docOf(['4:x:1', '4:x:2'], []), budget = { nodes: 1000, edges: 1000 }, base = { source: { kind: 'neo4j' }, budget, doc, from: '4:x:1', to: '4:x:2' };
  const mid = { id: '4:x:3', category: 'Thing' }, edges = [E('4:x:1', '4:x:3'), E('4:x:3', '4:x:2')], r = await askRoute({ ...base, api: async (path, b) => { asked.push(b); return asked.length === 1 ? { nodes: [], edges: [] } : { nodes: [mid], edges }; } });
  assert.equal(asked.length, 2); assert.deepEqual(r.ids, ['4:x:1', '4:x:3', '4:x:2']); assert.deepEqual(r.nodes, [mid]); assert.equal(r.edges.length, 2); assert.deepEqual(asked[0].on_screen, { nodes: 0, edges: 0 }); assert.equal(await askRoute({ ...base, api: async () => ({ nodes: [], edges: [] }) }), null);
  await assert.rejects(askRoute({ ...base, api: async () => { throw new Error('no answer'); } })); assert.equal(await askRoute({ ...base, live: () => false, api: async () => ({ nodes: [mid], edges }) }), null);
});
test('asks Wiz from both ends until the sides meet, and never goes on from an account', async () => {
  const net = { a: ['acc', 'm'], b: ['acc', 'k'], m: ['a', 'k'], k: ['m', 'b'], acc: ['a', 'b'] }, asked = [], doc = docOf(['a', 'b'], []), api = async (path, b) => { asked.push(b.ids); const nodes = [], edges = []; for (const x of b.ids) for (const y of net[x]) if (!b.ids.includes(y) && !nodes.some(n => n.id === y)) { nodes.push({ id: y, category: y === 'acc' ? 'AWSAccount' : 'Thing' }); edges.push(E(x, y, 'related')); } return { nodes, edges }; };
  const r = await askRoute({ api, source: { kind: 'graphql' }, budget: {}, doc, from: 'a', to: 'b' }); assert.deepEqual(r.ids, ['a', 'm', 'k', 'b']); assert.equal(r.only, false); assert.ok(!asked.flat().includes('acc')); assert.ok(asked.length <= 4);
});
