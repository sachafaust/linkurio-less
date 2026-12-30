import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { createRow, fell, push, risksOf, rowsOf, stepRow } from '../../static/vr/powers/dominoes.js';
import { offRay, plainLink, plainType, spread } from '../../static/vr/powers/_engineer.js';

const graph = (nodes, pairs) => ({ nodes: nodes.map(([category, props = {}], i) => ({ id: 'n' + i, kind: 'node', category, labels: [category], props })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(pairs.length) });
const CVE = id => ['TrivyImageFinding', { cve_id: id }];

test('findings stand with what most of them hang on, each one once, the longest row first', () => {
  const G = graph([['ECRImage'], CVE('a'), CVE('b'), CVE('c'), ['AWSRole'], CVE('d'), CVE('d'), ['AWSAccount']], [[0, 1], [0, 2], [0, 3], [4, 5], [7, 1], [7, 2], [7, 3], [7, 5], [7, 6]]), r = rowsOf(G, id => id);
  assert.ok(r.real); assert.equal(r.all, 5); assert.deepEqual(r.rows.map(x => x.tiles), [[1, 2, 3], [5, 6]]); assert.equal(r.rows[0].root, 0); assert.equal(r.rows[0].fix, 'Fix ECR image n0'); assert.equal(r.rows[1].fix, 'Fix d', 'the same cause without a node'); assert.ok(!r.rows.some(x => x.root === 7), 'an account is nothing to fix');
});
test('two CVEs of Wiz, where the type only repeats the kind of the node, are two rows', () => {
  const G = graph([['CVE', { type: 'CVE', name: 'CVE-1' }], ['CVE', { type: 'CVE', name: 'CVE-2' }]], []), r = rowsOf(G); assert.deepEqual(r.rows.map(x => [x.fix, x.tiles.length]), [['Fix CVE-1', 1], ['Fix CVE-2', 1]]);
});
test('through a package to the image that has it', () => {
  const G = graph([['ECRImage'], ['Package'], ['Package'], CVE('a'), CVE('b')], [[0, 1], [0, 2], [1, 3], [2, 4]]), r = rowsOf(G); assert.equal(r.rows.length, 1); assert.equal(r.rows[0].root, 0);
});
test('no findings: the open risks that the properties tell, and it says so', () => {
  const G = graph([['AWSS3Bucket', { anonymous_access: true }], ['AWSS3Bucket', { anonymous_access: true }], ['AWSDNSZone', { is_public: true }], ['AWSEC2Instance', { exposed_internet: false }]], []);
  assert.deepEqual(risksOf(G).map(x => x.i), [0, 1]); const r = rowsOf(G); assert.ok(!r.real); assert.equal(r.rows[0].fix, 'Close every S3 bucket to the internet'); G.hidden[0] = 1; assert.equal(rowsOf(G).all, 1);
  assert.equal(power.needs({ S: { G } }), null); assert.ok(power.needs({ S: { G: graph([['AWSEC2Instance']], []) } }));
});
for (const n of [1, 2, 12, 40]) test(`a row of ${n} falls to its end, one after the other`, () => {
  const r = createRow(n, 0.3, 0.1); assert.equal(stepRow(r, 0.01), 0); assert.ok(push(r)); assert.ok(!push(r), 'once'); let last = 1, t = 0; for (; t < 20 && !r.still; t += 0.004) { const on = stepRow(r, 0.004, 24); assert.ok(on >= last && on <= last + 1); last = on; for (let i = 0; i < n - 1; i++) assert.ok(r.a[i] >= r.a[i + 1] - 1e-6 || r.a[i] > 1, 'none passes through the next'); }
  assert.ok(r.still && last === n && t < 6, `${t} s`); assert.ok(r.a.every(a => a > 1)); const f = createRow(n, 0.3, 0.1); fell(f); f.a.forEach((a, i) => assert.ok(Math.abs(a - r.a[i]) < 0.05, `${a} ${r.a[i]}`));
});
test('words, rays and tags', () => {
  assert.equal(plainType('AWSEC2SecurityGroup'), 'security group'); assert.equal(plainType('GCPBucketACL'), 'bucket ACL'); assert.equal(plainLink('MEMBER_OF_DNS_ZONE'), 'member of dns zone');
  assert.equal(offRay({ o: [0, 0, 0], d: [0, 0, -1] }, 0.1, 0, -5), 0.1); assert.equal(offRay({ o: [0, 0, 0], d: [0, 0, -1] }, 0, 0, 5), Infinity);
  const b = [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0.5, y: 0.5, w: 1, h: 1 }, { x: 5, y: 0, w: 1, h: 1 }, { x: 0, y: -0.2, w: 1, h: 1 }], go = spread(b, 0); assert.equal(go[0], 0); assert.equal(go[2], 0); const y = b.map((x, i) => x.y + go[i]); for (const [i, j] of [[0, 1], [0, 3], [1, 3]]) assert.ok(Math.abs(y[i] - y[j]) >= 2 - 1e-6);
});
