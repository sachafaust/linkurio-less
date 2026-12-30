import assert from 'node:assert/strict';
import test from 'node:test';
import { nearOf } from '../../static/vr/powers.js';
import { accessOf, ballOf, countOf, heapOf, known, sampleUse, skinAt } from '../../static/vr/powers/shrink.js';

const node = (id, category, props = {}) => ({ id, kind: 'node', category, labels: [category], props });
const graph = (nodes, links) => { const index = new Map(nodes.map((n, i) => [n.id, i])); return { nodes, index, hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length), curves: links.map(([a, b, type = 'RESOURCE', props = {}]) => ({ a: index.get(a), b: index.get(b), type, props })) }; };
const NOW = Date.UTC(2024, 5, 1);

test('what is used, what is old, and what nobody knows', () => {
  const G = graph([node('u', 'AWSUser'), node('new', 'AWSRole'), node('old', 'AWSRole'), node('never', 'AWSRole'), node('key', 'AccountAccessKey', { lastuseddate: '2024-05-20T00:00:00' }), node('g', 'AWSGroup'), node('p', 'AWSPolicy'), node('acc', 'AWSAccount'), node('cve', 'CVE')],
    [['u', 'new', 'ASSUMED_ROLE', { last_used: '2024-05-30T10:00:00' }], ['u', 'new', 'STS_ASSUMEROLE_ALLOW'], ['u', 'old', 'ASSUMED_ROLE', { last_used: '2023-05-30T10:00:00' }], ['u', 'never', 'STS_ASSUMEROLE_ALLOW'], ['u', 'key', 'AWS_ACCESS_KEY'], ['u', 'g', 'MEMBER_AWS_GROUP'], ['g', 'p', 'POLICY'], ['acc', 'u', 'RESOURCE'], ['new', 'cve', 'HAS_ACCESS']]);
  const l = accessOf(G, 0, NOW); assert.deepEqual(Object.fromEntries(l.map(o => [G.nodes[o.i].id, o.state])), { new: 'used', old: 'old', never: 'old', key: 'used', g: null, p: null }); assert.deepEqual(countOf(l), { all: 6, used: 2, go: 2, open: 2 }); assert.ok(known(l));
  const H = graph([node('u', 'AWSUser'), node('a', 'AWSRole'), node('b', 'AWSRole'), node('c', 'AWSRole')], [['u', 'a', 'STS_ASSUMEROLE_ALLOW'], ['u', 'b', 'STS_ASSUMEROLE_ALLOW'], ['u', 'c', 'STS_ASSUMEROLE_ALLOW']]); assert.ok(!known(accessOf(H, 0, NOW)), 'without records of use nobody can say that it is not used');
});
test('a made-up use: real nodes, a few of them used, the same each time', () => {
  const ids = Array.from({ length: 60 }, (_, i) => node(`n${i}`, i % 2 ? 'AWSS3Bucket' : 'AWSEC2Instance')), G = graph([node('u', 'AWSUser'), node('acc', 'AWSAccount'), node('x', 'CVE'), ...ids], [['acc', 'u'], ['acc', 'x'], ...ids.map(n => ['acc', n.id])]), l = sampleUse(G, nearOf(G), 0), c = countOf(l);
  assert.equal(c.all, 34); assert.equal(c.used, 5); assert.equal(c.go, 29); assert.ok(!l.some(o => o.i < 3), 'the account, a finding or the identity itself hang in the skin'); assert.deepEqual(l, sampleUse(G, nearOf(G), 0));
});
test('the skin lies round all points, and what fell keeps its distance', () => {
  const list = Array.from({ length: 34 }, (_, i) => ({ i, state: i % 7 ? 'old' : 'used' })), at = ballOf(list); at.forEach((p, k) => { const l = Math.hypot(...p); assert.ok(list[k].state === 'used' ? l < 0.35 : l > 0.7 && l < 0.9); assert.ok(skinAt(p.map(x => x / l), at, 0.86, 0.1) >= l + 0.099); });
  const h = heapOf(29), keys = new Set(h.map(String)); assert.equal(keys.size, 29); assert.ok(h.every(([, y]) => y <= 0)); assert.ok(Math.abs(h.slice(0, 5).reduce((a, p) => a + p[1], 0)) < 1e-9);
});
