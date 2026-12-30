import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { bestStart, byNode, fan, plainField, scentOf, traceOf, traces, wordsOf } from '../../static/vr/powers/scent.js';

const graph = (props, pairs = [], cats = []) => ({ nodes: props.map((p, i) => ({ id: 'n' + i, kind: 'node', category: cats[i] || 'Thing', props: p })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(props.length), curveHidden: new Uint8Array(pairs.length) });
const many = n => Array.from({ length: n }, (_, i) => ({ id: `other-${i}`, lastupdated: 123456789, region: 'us-east-1', enabled: true, _module_name: 'cartography:aws' }));

test('which values are a trace', () => {
  assert.equal(traceOf('imagedigest', 'sha256:' + 'a'.repeat(64)), 'image'); assert.equal(traceOf('whatever', 'ann@example.com'), 'email'); assert.equal(traceOf('x', '203.0.113.7'), 'address'); assert.equal(traceOf('kms_key_id', 'k-1'), 'key'); assert.equal(traceOf('master_username', 'root1'), 'creator'); assert.equal(traceOf('db_cluster_identifier', 'cluster-7'), 'id'); assert.equal(traceOf('accountid', '000000000000'), 'account');
  for (const [f, v] of [['lastupdated', 123456789], ['firstseen', 1], ['_module_name', 'cartography:aws'], ['region', 'us-east-1'], ['encrypted', true], ['state', 'available'], ['launchtime', '2018-10-14T16:30:26'], ['port', 443], ['x', '0.0.0.0/0'], ['instancetype', 'c4.large'], ['name', null], ['engine_version', '9.6.8']]) assert.equal(traceOf(f, v), null, f);
  assert.equal(plainField('db_cluster_identifier'), 'db cluster'); assert.equal(plainField('volumeId'), 'volume');
});
test('words of a name that could tell who made it', () => { assert.deepEqual(wordsOf('prod-crossfire-node-01'), ['crossfire']); assert.deepEqual(wordsOf('aws-default-service'), []); assert.deepEqual(wordsOf('deadbeef01-ab'), []); });
test('the same value, also under another field name, and what everybody has is left out', () => {
  const G = graph([{ id: 'i-1', imageid: 'ami-77', volume_id: 'vol-9' }, { id: 'i-2', image_id: 'AMI-77' }, { id: 'vol-9' }, ...many(20)]), T = traces(G), at = byNode(T, 23);
  assert.deepEqual(T.map(t => [t.label, t.nodes]).sort(), [['Same image', [0, 1]], ['Same volume', [0, 2]]]); const s = scentOf(at, 0); assert.equal(s.groups[0].label, 'Same image'); assert.deepEqual([...s.ends.keys()].sort(), [1, 2]); assert.ok(!at[10].length);
});
test('rare is stronger than common, and a rare neighbour counts', () => {
  const G = graph([{ kms_key: 'k-1' }, { kms_key: 'k-1' }, ...Array.from({ length: 6 }, () => ({ kms_key: 'k-2' })), ...many(32), {}], [[40, 10], [40, 11]]), T = traces(G), of = v => T.find(t => t.value === v); assert.ok(of('k-1').power > of('k-2').power); const n = T.find(t => t.kind === 'near'); assert.deepEqual(n.nodes, [10, 11]); assert.ok(n.label.startsWith('Linked to'));
  G.hidden[1] = 1; assert.ok(!traces(G).some(t => t.value === 'k-1'), 'one that is hidden shares nothing');
});
test('starts at what is open or wrong', () => {
  const G = graph([{ kms_key: 'k-1' }, { kms_key: 'k-1' }, { kms_key: 'k-2', publicly_accessible: true }, { kms_key: 'k-2' }, ...many(12)]); let b = bestStart(G, byNode(traces(G), 16)); assert.equal(b.i, 2); assert.equal(b.why, 'Open to the internet');
  G.nodes[1].category = 'GuardDutyFinding'; G.nodes[1].props.severity = 9; b = bestStart(G, byNode(traces(G), 16)); assert.equal(b.i, 1); assert.equal(b.why, 'A finding'); assert.equal(bestStart(graph(many(4)), byNode(traces(graph(many(4))), 4)), null);
});
test('the ends stand in a fan, apart from each other, and no label over another', () => {
  for (const sizes of [[1], [2, 1], [3, 2, 4, 1, 1], [9, 9, 9, 9]]) { let k = 1; const F = fan(sizes.map(n => ({ to: Array.from({ length: n }, () => k++) }))), p = [...F.ends.values()]; assert.equal(p.length, Math.min(16, sizes.reduce((a, b) => a + b))); for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) > 0.13, `${sizes}: ${i} ${j}`); const y = F.marks.map(m => m[1]).sort((a, b) => a - b); for (let i = 1; i < y.length; i++) assert.ok(y[i] - y[i - 1] > 0.165); assert.ok(p.every(q => q[0] > 0 - 0.35 && Math.abs(q[1]) < 1.4)); }
});
test('two thousand nodes in a moment', () => { const G = graph(Array.from({ length: 2000 }, (_, i) => Object.fromEntries(Array.from({ length: 30 }, (_, k) => [`field${k}_id`, `v-${k}-${(i * (k + 3)) % (40 + k * 30)}`]))), Array.from({ length: 4000 }, (_, i) => [i % 2000, (i * 7 + 1) % 2000])), t = performance.now(); byNode(traces(G), 2000); assert.ok(performance.now() - t < 2500, `${performance.now() - t} ms`); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([{}]) } })); assert.equal(power.needs({ S: { G: graph([{}, {}]) } }), null); });
test('two traces with the same words are one trail', () => { const t = (label, nodes, power, kind = 'near') => ({ label, nodes, power, kind, more: 0 }), S = scentOf([[t('Linked to Default', [0, 1], 0.7), t('Linked to Default', [0, 2, 1], 0.6), t('Linked to b', [0, 3], 0.5), t('Linked to c', [0, 4], 0.4), t('Linked to d', [0, 5], 0.3), t('Same key', [0, 6], 0.2, 'key')]], 0); assert.deepEqual(S.groups.map(g => [g.label, g.to]), [['Linked to Default', [1, 2]], ['Linked to b', [3]], ['Linked to c', [4]], ['Same key', [6]]]); assert.equal(S.ends.size, 5); });
test('a large trace leaves room for the small ones', () => { const F = fan([{ to: Array.from({ length: 40 }, (_, i) => i) }, { to: [50] }, { to: [60, 61] }]); assert.equal(F.ends.size, 16); for (const j of [0, 50, 60, 61]) assert.ok(F.ends.has(j), `${j}`); assert.ok(!F.ends.has(39)); });
