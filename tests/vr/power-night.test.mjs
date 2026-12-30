import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { DARK, LIT, NONE, UNKNOWN, WIDE, areas, areaText, createBrow, inside, outline, scanned, tally, watch, watcherOf } from '../../static/vr/powers/night.js';

const graph = (list, pairs = []) => { const G = { nodes: list.map(([category, props = {}], i) => ({ id: 'n' + i, kind: 'node', category, labels: [category], props })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(list.length), curveHidden: new Uint8Array(pairs.length) }; G.adj = list.map((_, i) => pairs.filter(p => p.includes(i)).map(([a, b]) => ({ to: a === i ? b : a }))); return G; };

test('yes, no and not known are three things', () => {
  const G = graph([['S3Bucket', { logging_enabled: true }], ['S3Bucket', { logging_enabled: false }], ['S3Bucket'], ['CVE'], ['EC2Instance', { edr_version: '7' }]]), w = watch(G); assert.deepEqual([...w.logs.of], [LIT, DARK, UNKNOWN, NONE, UNKNOWN]); assert.deepEqual([...w.detection.of], [UNKNOWN, UNKNOWN, UNKNOWN, NONE, LIT]); assert.deepEqual([...w.both.of], [LIT, DARK, UNKNOWN, NONE, LIT]);
  assert.equal(w.logs.why[1], 'Its logs are off'); assert.deepEqual(tally(w.both.of), { lit: 2, wide: 0, dark: 1, unknown: 1 }); assert.equal(scanned({ props: {} }), null);
});
test('a watcher lights what it is linked to, and one for the account all that belongs to it', () => {
  const G = graph([['AWSAccount', { id: '1' }], ['GuardDutyDetector', { accountid: '1' }], ['EC2Instance', { accountid: '1' }], ['EC2Instance', { accountid: '2' }], ['CloudWatchLogGroup'], ['AWSLambda'], ['GuardDutyFinding'], ['EC2Instance']], [[0, 1], [4, 5], [6, 7]]), w = watch(G);
  assert.equal(w.detection.of[0], LIT); assert.equal(w.detection.of[1], LIT); assert.equal(w.detection.of[2], WIDE); assert.equal(w.detection.of[3], UNKNOWN); assert.equal(w.logs.of[5], LIT); assert.equal(w.detection.of[5], UNKNOWN); assert.equal(w.detection.of[7], LIT); assert.equal(w.detection.why[2], 'Only its account has a GuardDuty Detector');
  G.nodes[1].props.status = 'DISABLED'; assert.equal(watcherOf(G.nodes[1]), null); assert.equal(watch(G).detection.of[2], UNKNOWN); assert.equal(watcherOf({ category: 'AWSCloudTrailTrail' }), 'logs');
  const H = graph([['CloudWatchLogGroup'], ['AWSLambda']], [[0, 1]]); H.hidden[0] = 1; assert.equal(watch(H).logs.of[1], UNKNOWN, 'a watcher that is filtered out');
});
test('the dark areas: close to each other, the largest first', () => {
  const pos = []; for (let i = 0; i < 6; i++) pos.push(i * 0.1, 0, 0); for (let i = 0; i < 4; i++) pos.push(5 + i * 0.1, 0, 0); pos.push(2.5, 0, 0); const of = [0, 1, 1, 0, 3, 3, 0, 0, 0, 0, 3], A = areas(of, pos); assert.deepEqual(A.map(l => l.sort((a, b) => a - b)), [[0, 1, 2, 3], [6, 7, 8, 9]]);
  assert.equal(areaText([6, 7, 8, 9], of, 0), '4 nodes nobody listens to'); assert.equal(areaText([0, 1, 2, 3], of, 0), '4 nodes with no known listener'); assert.equal(areaText([6, 7], of, 1), 'And these 2'); assert.deepEqual(areas([3, 3], pos), []);
});
test('an outline goes round all of them', () => { const L = outline([[0, 0, 0.1], [1, 0, 0.1], [0.5, 0.2, 0.1]]); assert.ok(L.length > 8); assert.ok(Math.min(...L.map(p => p[0])) < -0.09 && Math.max(...L.map(p => p[0])) > 1.09); });
test('a hand at the brow counts once, until it was away', () => {
  const b = createBrow(); assert.equal(b(0, 0.6, 0.1), false); assert.equal(b(0, 0.2, 0.15), false); assert.equal(b(0, 0.2, 0.15), true); assert.equal(b(0, 0.2, 5), false); assert.equal(b(0, 0.3, 0.1), false); assert.equal(b(0, 0.2, 1), false, 'not away yet'); b(0, 0.5, 0.1); assert.equal(b(0, 0.2, 0.3), true); assert.equal(b(1, null, 1), false);
});
test('two thousand nodes in a moment', () => { let x = 3; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647, G = graph(Array.from({ length: 2000 }, (_, i) => ['AWSLambda', i % 9 ? {} : { logging_enabled: false }]), []), t = performance.now(), w = watch(G); areas(w.both.of, Float32Array.from({ length: 6000 }, rnd)); assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms`); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([]) } })); assert.equal(power.needs({ S: { G: graph([['X']]) } }), null); });
test('a point in an outline', () => { const L = outline([[0, 0, 0.1], [1, 0, 0.1], [0.5, 1, 0.1]]); assert.ok(inside(L, 0.5, 0.3)); assert.ok(!inside(L, 0, 1)); });
