import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { heapOf, pile, reasons, span } from '../../static/vr/powers/garbage.js';

const DAY = 864e5, now = Date.parse('2024-06-01T00:00:00Z'), ago = d => new Date(now - d * DAY).toISOString();
const node = (category, props = {}) => ({ kind: 'node', id: `${category} ${props.name || ''}`, category, labels: [], props });
const graph = (nodes, links) => { const adj = nodes.map(() => []); links.forEach(([a, b], k) => { adj[a].push({ to: b, k }); adj[b].push({ to: a, k }); }); return { nodes, adj, doc: { nodes: new Map() }, curves: links.map(([a, b, type = 'LINK']) => ({ a, b, type })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length) }; };

test('says in words how long, and why', () => {
  assert.equal(span(3.2 * 365 * DAY), '3 years'); assert.equal(span(100 * DAY), '3 months'); assert.equal(span(12 * DAY), '12 days'); assert.equal(span(DAY), '1 day');
  assert.deepEqual(reasons(node('AccountAccessKey', { name: 'tmp-key', lastuseddate: ago(1200) }), { now, owned: false }).why, ['Not used for 3 years', 'Its name says "tmp"', 'Nobody here owns it']);
  assert.deepEqual(reasons(node('AWSEC2Instance', { name: 'web', state: 'stopped' }), { now }).why, ['Its state is "stopped"']); assert.deepEqual(reasons(node('OktaUser', { name: 'u', enabled: false }), { now }).why, ['It is switched off']); assert.equal(reasons(node('AWSEC2Instance', { name: 'latest', state: 'running' }), { now }).score, 0, 'latest is not a test');
});
test('what is in use is no trash', () => {
  assert.equal(reasons(node('AWSRDSInstance', { name: 'shop', state: 'available' }), { now }).score, 0, 'an available database runs'); assert.equal(reasons(node('EBSVolume', { name: 'v', state: 'available' }), { now }).score, 2); assert.equal(reasons(node('EBSVolume', { name: 'v', state: 'available' }), { now, used: true }).score, 0, 'the canvas shows who uses it');
  assert.equal(reasons(node('AWSS3Bucket', { name: 'b', creationdate: ago(1200) }), { now }).score, 1.5, 'old alone is not enough'); assert.equal(reasons(node('CVE'), { now }).score, 0); assert.equal(reasons(node('CVE'), { now, about: false }).score, 3);
});
const G = () => graph([node('AWSAccount', { id: '1' }), node('AWSRole', { name: 'temp-role' }), node('AWSPolicy', { name: 'p' }), node('AWSS3Bucket', { name: 'pay' }), node('AWSLambda', { name: 'old-job' }), node('AWSS3Bucket', { name: 'far' })], [[0, 1, 'RESOURCE'], [0, 3, 'RESOURCE'], [0, 4, 'RESOURCE'], [0, 5, 'RESOURCE'], [1, 2], [2, 3]]);
test('glows when it still reaches something, and the account is no way', () => {
  const h = heapOf(G()), role = h.list.find(x => x.i === 1), job = h.list.find(x => x.i === 4); assert.equal(h.list.length, 2); assert.deepEqual(role.to, [{ i: 3, far: 2 }]); assert.deepEqual(job.to, []); assert.equal(h.green.length, 1); assert.equal(h.list[h.best].i, 1);
  const g = G(); g.hidden[2] = 1; assert.equal(heapOf(g).best, -1); assert.equal(heapOf(G(), 1).all, 2, 'all are counted, also those that do not fit');
});
test('the heap is wide below and stands on the ground', () => {
  for (const n of [1, 3, 27, 90, 200]) { const p = pile(n); assert.equal(p.length, n); assert.ok(p.every(q => q.y > -0.03 && q.y < 0.4 && Math.abs(q.x) < 0.85), String(n)); } const p = pile(90), low = p.filter(q => q.y < 0.04).length, high = p.filter(q => q.y > 0.25).length; assert.ok(low > high);
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([], []) } })); assert.equal(power.needs({ S: { G: G() } }), null); });
test('the facts know the names that Wiz uses', async () => {
  const f = await import('../../static/vr/powers/_facts.js'), n = (category, props = {}) => ({ category, props });
  assert.equal(f.exposure({ 'accessibleFrom.internet': true }), true); assert.equal(f.exposure({ 'accessibleFrom.internet': false }), false); assert.equal(f.exposure({ region: 'us-east-1' }), null);
  assert.ok(f.lastUsed(n('ACCESS_KEY', { lastUsedAt: '2026-01-02T03:04:05Z' }))); assert.ok(f.madeAt(n('BUCKET', { creationDate: '2020-01-02T03:04:05Z' }))); assert.ok(f.isKey(n('SECRET_INSTANCE'))); assert.ok(f.isData(n('VOLUME'))); assert.ok(f.isAdmin(n('SERVICE_ACCOUNT', { riskFactor_has_admin_privileges: true }))); assert.equal(f.logged(n('BUCKET', { loggingEnabled: true })), true);
  assert.ok(f.isHolder(n('SUBSCRIPTION'))); assert.ok(!f.isHolder(n('AWSSNSTopicSubscription'))); assert.equal(f.moment('2024-01-15T17:00:00.000000'), Date.UTC(2024, 0, 15, 17));
  assert.ok(reasons(n('ACCESS_KEY', { inactiveInLast90Days: true }), { now: Date.now() }).score >= 3);
});
test('where nothing looks like trash there is a sample, and it says so', async () => {
  const { orSample } = await import('../../static/vr/powers/garbage.js'), n = 12, G = { nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, kind: 'node', category: 'EC2Instance', props: { name: `web-${i}` } })), hidden: new Uint8Array(n), grey: null, curves: Array.from({ length: n }, (_, i) => ({ a: i, b: (i + 1) % n, count: 1 })), curveHidden: new Uint8Array(n), adj: Array.from({ length: n }, (_, i) => [{ to: (i + 1) % n, curve: i }, { to: (i + n - 1) % n, curve: (i + n - 1) % n }]), doc: { nodes: new Map() }, index: new Map() };
  const h = orSample(G); assert.equal(h.sample, true); assert.ok(h.list.length >= 4 && h.list.length <= 24);
});
