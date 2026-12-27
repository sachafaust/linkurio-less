import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { pulled, ropeOf, wayOf } from '../../static/vr/powers/web.js';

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
