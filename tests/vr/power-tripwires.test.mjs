import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { begins, crossed, endsOf, hears, meet, planOf, routesOf, suggest } from '../../static/vr/powers/tripwires.js';

const graph = (nodes, pairs) => ({ nodes: nodes.map(([category, props = {}], i) => ({ id: 'n' + i, kind: 'node', category, labels: [category], props })), curves: pairs.map(([a, b]) => ({ a, b, type: 'X' })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(pairs.length) });
const OPEN = { exposed_internet: true };
// 0 and 1 are open; 2 is what both go through; 3 and 4 are buckets; 5 is an account that holds everything; 6 is a bucket with a way of its own
const G = graph([['Web', OPEN], ['Web', OPEN], ['Role'], ['S3Bucket'], ['S3Bucket'], ['AWSAccount'], ['S3Bucket'], ['Role']], [[0, 2], [2, 1], [2, 3], [4, 2], [5, 0], [5, 3], [5, 4], [1, 7], [7, 6]]);

test('routes go from what is open to what is worth taking, not through the account', () => {
  const e = endsOf(G); assert.deepEqual([e.from, e.to, e.people], [[0, 1], [3, 4, 6], false]); const r = routesOf(G, e); assert.deepEqual(r.map(x => x.nodes), [[0, 2, 3], [0, 2, 4], [1, 7, 6], [1, 2, 3], [1, 2, 4], [0, 2, 1, 7, 6]].slice(0, r.length)); assert.ok(r.length >= 5); r.forEach(x => x.curves.forEach((k, h) => { const c = G.curves[k]; assert.deepEqual([c.a, c.b].sort(), [x.nodes[h], x.nodes[h + 1]].sort()); }));
  assert.equal(routesOf(G, e, 2).length, 2);
});
test('nothing open: people are the way in, and it knows so. The selection comes first', () => {
  const P = graph([['User'], ['Role'], ['Secret']], [[0, 1], [1, 2]]); assert.ok(endsOf(P).people); const Q = graph([['Repo', OPEN], ['User'], ['Secret']], [[1, 2]]); assert.ok(begins(Q).ends.people, 'nothing leads on from what is open'); assert.equal(begins(Q).routes.length, 1); assert.equal(begins(Q, new Set(['n0'])).routes.length, 1, 'a selection that leads nowhere does not stop it'); assert.deepEqual(endsOf(G, new Set(['n2'])).from, [2]); assert.deepEqual(endsOf(G, new Set(['n3'])).to, [3]);
  assert.equal(power.needs({ S: { G, sel: { nodes: new Set() } } }), null); assert.ok(power.needs({ S: { G: graph([['Role']], []), sel: { nodes: new Set() } } }));
});
test('a wire hears what crosses it', () => {
  assert.equal(meet([0, 1], [0, -1], [-1, 0], [1, 0]), 0.5); assert.equal(meet([0, 1], [0, 0.5], [-1, 0], [1, 0]), -1); assert.equal(meet([3, 1], [3, -1], [-1, 0], [1, 0]), -1);
  const on = crossed({ p: [0, 1], q: [0, -1] }, new Map([[4, [[-1, 0], [3, 0]]], [5, [[1, 0], [2, 0]]]])); assert.deepEqual([...on], [[4, 0.25]]); assert.ok(hears({ curves: [1, 4] }, [{ on }])); assert.ok(!hears({ curves: [5] }, [{ on }]));
});
test('the next wire goes where most unheard routes pass', () => {
  const r = [{ curves: [0, 1] }, { curves: [2, 1] }, { curves: [3, 4, 5] }]; assert.equal(suggest(r, []), 1); assert.equal(suggest(r, [{ on: new Map([[1, 0]]) }]), 4); assert.equal(suggest(r, [{ on: new Map([[1, 0], [3, 0]]) }]), -1);
});
test('the plan: ways in left, targets right, none on top of another', () => {
  const p = planOf(routesOf(G, endsOf(G))), at = [...p.values()]; assert.ok(p.get(0)[0] < p.get(2)[0] && p.get(2)[0] < p.get(3)[0]); for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) > 0.1);
});
