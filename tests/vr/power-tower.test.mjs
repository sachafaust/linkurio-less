import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { climbFrom, floorOf, placesOn, towerOf, zigzag } from '../../static/vr/powers/tower.js';

const node = (category, props = {}) => ({ kind: 'node', id: category + JSON.stringify(props), category, labels: [], props });
const graph = (nodes, links) => ({ nodes, curves: links.map(([a, b, type = 'LINK']) => ({ a, b, type })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length) });

test('each thing stands on the floor of its use', () => {
  assert.equal(floorOf(node('AWSEC2Instance', { exposed_internet: true })), 0); assert.equal(floorOf(node('AWSRole', { name: 'reader' })), 1); assert.equal(floorOf(node('AccountAccessKey')), 1); assert.equal(floorOf(node('AWSPolicy', { name: 'read' })), 1);
  assert.equal(floorOf(node('AWSEC2Instance')), 2); assert.equal(floorOf(node('AWSEC2SecurityGroup')), 2); assert.equal(floorOf(node('AWSDNSZone', { _ont_public: true })), 2, 'a public name is no door'); assert.equal(floorOf(node('AWSS3Bucket')), 3); assert.equal(floorOf(node('AWSSecretsManagerSecret')), 3);
  assert.equal(floorOf(node('AWSRole', { name: 'Administrator' })), 3); assert.equal(floorOf(node('AWSAccount')), 3); assert.equal(floorOf(node('AWSRDSEventSubscription')), 2, 'no cloud subscription'); assert.equal(floorOf(node('CVE')), -1);
});
const G = () => graph([node('AWSEC2Instance', { exposed_internet: true }), node('AWSRole', { name: 'app' }), node('AWSLambda'), node('AWSS3Bucket'), node('AWSAccount'), node('AWSEC2Instance', { exposed_internet: true, id: 2 }), node('CVE')], [[0, 1], [1, 2], [2, 3], [4, 0, 'RESOURCE'], [4, 3, 'RESOURCE'], [4, 5, 'RESOURCE'], [6, 0]]);
test('the climb goes over links, and not through the account that holds everything', () => {
  const T = towerOf(G()); assert.deepEqual(T.counts, [3, 1, 1, 2], 'a finding stands beside what it is about'); assert.deepEqual(T.climbs, [0]); assert.deepEqual(climbFrom(T, 0), [0, 1, 2, 3]); assert.deepEqual(climbFrom(T, 1), [1, 2, 3]);
  assert.deepEqual(climbFrom(T, 3), [0, 1, 2, 3], 'from the top: the way to it'); assert.equal(climbFrom(T, 5), null); assert.equal(climbFrom(T, 6), null, 'a finding is no way');
});
test('what is hidden carries no climb, and without an open door it starts on the lowest floor there is', () => {
  const g = G(); g.hidden[1] = 1; assert.deepEqual(towerOf(g).climbs, []); const h = graph([node('AWSRole', { name: 'a' }), node('AWSS3Bucket')], [[0, 1]]), T = towerOf(h); assert.equal(T.low, 1); assert.deepEqual(climbFrom(T, 0), [0, 1]);
  const one = towerOf(graph([node('AWSLambda')], [])); assert.equal(one.low, one.top); assert.deepEqual(one.climbs, []);
});
test('Wiz: a disk is no prize, and a machine does not climb into the subscription that holds it', () => {
  assert.equal(floorOf(node('VOLUME', { name: 'disk' })), 2); const g = graph([node('VIRTUAL_MACHINE', { exposed_internet: true }), node('SUBSCRIPTION', { name: 'a' }), node('SECRET_INSTANCE', { name: 'b' })], [[0, 1, 'related'], [1, 2, 'related']]); assert.deepEqual(towerOf(g).climbs, []);
});
test('places stay on their floor and behind the climb', () => {
  for (const n of [1, 5, 40, 900]) { const p = placesOn(n, 2.8, 0.86); assert.equal(p.length, n); assert.ok(p.every(([x, z]) => Math.abs(x) <= 1 && z >= 0.39 && z <= 0.93)); } assert.ok(zigzag(6).every(x => Math.abs(x) < 0.8)); assert.ok(zigzag(4)[0] < 0 && zigzag(4)[1] > 0);
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([], []) } })); assert.equal(power.needs({ S: { G: G() } }), null); });
