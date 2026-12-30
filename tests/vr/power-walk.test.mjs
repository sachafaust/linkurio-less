import assert from 'node:assert/strict';
import test from 'node:test';
import { nearOf } from '../../static/vr/powers.js';
import { clockText, lastsText, oddHour, sampleWalk, walksOf, wayFrom } from '../../static/vr/powers/walk.js';
import { actors, seeded } from '../../static/vr/powers/_figures.js';

const node = (id, category, props = {}) => ({ id, kind: 'node', category, labels: [category], props });
const graph = (nodes, links) => { const index = new Map(nodes.map((n, i) => [n.id, i])); return { nodes, index, hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length), curves: links.map(([a, b, type = 'R', props = {}]) => ({ a: index.get(a), b: index.get(b), type, props })) }; };
const G = graph([node('u', 'AWSUser'), node('acc', 'AWSAccount'), node('i', 'AWSEC2Instance'), node('b', 'AWSS3Bucket'), node('k', 'AWSKMSKey'), node('cve', 'CVE')], [['u', 'acc'], ['acc', 'i'], ['i', 'b'], ['b', 'k'], ['i', 'cve']]), P = new Float32Array(18).map((_, i) => (i % 3 ? 0 : i / 6));

test('a made-up night goes along real links, in the order of time, and is the same each time', () => {
  const near = nearOf(G), s = sampleWalk(G, near, P, 0); assert.ok(s.length >= 4); assert.equal(s[0].to, 0); assert.ok(!s.some(e => e.to === 5), 'a finding is no place to go');
  for (let k = 1; k < s.length; k++) { assert.ok(s[k].t > s[k - 1].t); assert.ok(near[s[k - 1].to].some(o => o.to === s[k].to), 'there is no link'); }
  assert.deepEqual(s, sampleWalk(G, near, P, 0)); assert.equal(s[0].odd, 'odd hour'); assert.equal(s.filter(e => e.odd === 'first time').length, 1); assert.equal(new Set(wayFrom(G, near, P, 0)).size, s.length);
});
test('real times: two moments or more, sorted, and what is unusual', () => {
  const R = graph([node('u', 'AWSUser'), node('r', 'AWSRole'), node('x', 'AWSRole'), node('v', 'AWSUser')], [['u', 'r', 'ASSUMED_ROLE', { last_used: '2024-01-15T17:00:00', first_seen_in_time_window: '2024-01-15T03:00:00Z', times_used: 3 }], ['v', 'x', 'ASSUMED_ROLE', { last_used: '2024-01-15T10:30:15.123000', first_seen_in_time_window: '2024-01-15T10:30:15.123000', times_used: 1 }], ['u', 'x', 'ALLOWED', { firstseen: 1794437863725, lastupdated: 1 }]]), w = walksOf(R);
  assert.deepEqual([...w.keys()], [0]); assert.deepEqual(w.get(0).map(e => [e.verb, e.odd]), [['takes a role', 'odd hour'], ['takes a role again', null]]); assert.ok(w.get(0)[0].t < w.get(0)[1].t);
  assert.equal(walksOf(G).size, 0, 'nothing is made up here'); R.hidden[1] = 1; assert.equal(walksOf(R).size, 0);
});
test('hours and who comes first', () => {
  assert.ok(oddHour(Date.UTC(2024, 0, 1, 2)) && !oddHour(Date.UTC(2024, 0, 1, 12))); assert.equal(clockText(Date.UTC(2024, 0, 15, 2, 5)), '02:05'); assert.equal(clockText(Date.UTC(2024, 0, 15, 2, 5), true), 'Jan 15 02:05'); assert.equal(lastsText(31 * 60000), '31 minutes'); assert.equal(lastsText(8 * 3600000), '8 hours');
  const near = nearOf(G); assert.deepEqual(actors(G, near), [0]); assert.deepEqual(actors(G, near, { nodes: new Set(['b']) }), [3, 0]); const a = seeded('x'), b = seeded('x'), l = Array.from({ length: 50 }, a); assert.deepEqual(l, Array.from({ length: 50 }, b)); assert.ok(l.every(v => v >= 0 && v < 1) && new Set(l).size > 45);
});
