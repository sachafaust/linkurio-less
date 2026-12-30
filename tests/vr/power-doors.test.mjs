import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import { counts } from '../../static/vr/powers/_engineer.js';
import { createSlam, cutBy, groupings, part, wallsOf } from '../../static/vr/powers/doors.js';

/** Nodes as [category, props], links as [a, b, type]. */
const graph = (nodes, pairs) => { const G = { nodes: nodes.map(([category, props = {}], i) => ({ id: 'n' + i, kind: 'node', category, labels: [category], props })), curves: pairs.map(([a, b, type = 'X']) => ({ a, b, type, count: 1 })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(pairs.length) }; G.adj = G.nodes.map((_, i) => G.curves.filter(c => c.a === i || c.b === i).map(c => ({ to: c.a === i ? c.b : c.a }))); return G; };
const family = { familyOf: c => c[0] };

test('the first wall has few links across and two large sides', () => {
  const nodes = [...Array(6).fill(['A']), ...Array(6).fill(['B']), ['C']], pairs = [[0, 1], [1, 2], [6, 7], [0, 6, 'Y'], [12, 0], [12, 1], [12, 7]], G = graph(nodes, pairs), list = groupings(G, family), walls = wallsOf(G, list);
  assert.deepEqual(list.map(g => g.by), ['type']); assert.equal(walls[0].key, 'B'); assert.equal(walls[0].cross, 2); assert.equal(walls.at(-1).key, 'C', 'one node is no large group'); const cut = cutBy(G, list, walls[0]); assert.deepEqual(cut.cross, [3, 6]); assert.equal(cut.side.reduce((a, b) => a + b, 0), 6);
});
test('accounts: links to the account itself are no traffic, and two groups make one wall', () => {
  const G = graph([['AWSAccount', { id: '111111111111' }], ['AWSAccount', { id: '222222222222' }], ['VM', { accountid: '111111111111' }], ['VM', { accountid: '222222222222' }], ['Disk']], [[0, 2], [1, 3], [2, 3], [0, 3], [3, 4]]), list = groupings(G, { nameOf: id => 'name ' + id, ...family }), g = list.find(x => x.by === 'account');
  assert.equal(g.keys[4], '222222222222', 'what hangs on something stands on its side'); assert.ok(!counts(G, 0)); assert.ok(counts(G, 2)); const walls = wallsOf(G, list).filter(w => w.by === 'account'); assert.equal(walls.length, 1); assert.equal(walls[0].cross, 1); assert.equal(walls[0].other, 'name n1'); assert.deepEqual(cutBy(G, list, walls[0]).loose, [3]);
});
test('networks from the fields, and your selection comes first', () => {
  const G = graph([['AWSVpc', { id: 'vpc-1' }], ['VM', { vpcid: 'vpc-1' }], ['VM', { vpcid: 'vpc-2' }], ['VM', { vpcid: 'vpc-2' }]], [[0, 1], [1, 2], [2, 3]]), list = groupings(G, { ...family, picked: new Set(['n3']) }); assert.deepEqual(list.map(g => g.by), ['selection', 'network', 'type']); assert.deepEqual(list[1].keys, ['n0', 'n0', 'vpc-2', 'vpc-2']); const w = wallsOf(G, list); assert.equal(w[0].by, 'selection'); assert.equal(w[0].name, 'Your selection'); assert.equal(w[0].cross, 1);
});
test('the sides stand apart, with room between them, at the same heights', () => {
  const n = 40, rest = new Float32Array(n * 3).map((_, i) => Math.sin(i * 7.3)), side = Uint8Array.from({ length: n }, (_, i) => i % 3 === 0), dir = [0.8, 0, -0.6], out = part(rest, side, i => i === 5, dir, 0.3), s = i => out.pos[i * 3] * dir[0] + out.pos[i * 3 + 2] * dir[2];
  for (let i = 0; i < n; i++) { assert.ok(Math.abs(out.pos[i * 3 + 1] - rest[i * 3 + 1]) < 1e-6); const d = s(i) - out.mid; assert.ok((side[i] === 1) === out.left ? d <= -0.149 : d >= 0.149, `${i} ${d}`); }
});
test('a slam: closed, fast and down, once', () => {
  const slam = createSlam(), go = (y, vy, fist, t) => slam(1, { y, vy, fist }, t); assert.ok(!go(1.5, 0, true, 0)); assert.ok(!go(1.45, -1.5, true, 20)); assert.ok(go(1.35, -2, true, 60)); assert.ok(!go(1.2, -2, true, 100)); assert.ok(!go(1.2, 0, false, 900)); assert.ok(!go(1.0, -2, false, 960), 'an open hand'); slam(1, null, 970); assert.ok(!go(0.5, -2, true, 980), 'found elsewhere');
});
