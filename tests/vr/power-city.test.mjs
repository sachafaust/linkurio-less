import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import { castCity, FLOOR, floorsOf, kindOf, KINDS, pack, planCity } from '../../static/vr/powers/city.js';
import { doorsOf, factsOf, linked, roomsOf, settings, useOf } from '../../static/vr/powers/_rooms.js';
import { nearOf } from '../../static/vr/powers/_ways.js';

const N = (id, category, props = {}, more = {}) => ({ id, category, labels: [category], kind: 'node', props, ...more });
const graph = (nodes, links) => { const curves = links.map(([a, b, type = 'LINK', count = 1]) => ({ a, b, type, count })); return { nodes, curves, hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(curves.length), adj: nodes.map((_, i) => curves.filter(c => c.a === i || c.b === i).map(c => ({ to: c.a === i ? c.b : c.a }))) }; };
const DAY = 864e5, now = Date.parse('2025-06-01');
const small = () => graph([N('vm', 'EC2Instance', { state: 'running', publicipaddress: '203.0.113.9', instancetype: 'small', region: 'north-1' }), N('role', 'AWSRole', { name: 'site-admin' }), N('store', 'S3Bucket', { default_encryption: false }), N('cve', 'CVE', { severity: 'HIGH' }), N('acct', 'AWSAccount', { id: '1' }), N('key', 'AccountAccessKey', { lastuseddate: '2024-01-01' }), N('odd', 'Thing')],
  [[1, 0, 'CAN_LOGIN'], [0, 2, 'READS'], [3, 0, 'AFFECTS'], [4, 0, 'RESOURCE'], [1, 5, 'HAS_KEY'], [0, 1, 'STS_ASSUMEROLE_ALLOW']]);
const roomOf = (G, i, more = {}) => Object.fromEntries(roomsOf(G, i, { near: nearOf(G), nameOf: id => id, now, ...more }).map(r => [r.id, r]));

test('boxes never touch, and the whole is about as deep as wide', () => {
  for (const n of [1, 2, 9, 40, 200]) { const l = Array.from({ length: n }, (_, i) => ({ w: 1 + i * 7 % 5, d: 1 + i * 3 % 4 })), s = pack(l, 0.5); for (const a of l) { assert.ok(a.x >= 0 && a.z >= 0 && a.x + a.w <= s.w + 1e-9 && a.z + a.d <= s.d + 1e-9); for (const b of l) if (a !== b) assert.ok(a.x + a.w + 0.5 <= b.x + 1e-6 || b.x + b.w + 0.5 <= a.x + 1e-6 || a.z + a.d + 0.5 <= b.z + 1e-6 || b.z + b.d + 0.5 <= a.z + 1e-6, `${n}`); } if (n > 8) assert.ok(s.w / s.d < 2.4 && s.d / s.w < 1.6, `${n}: ${s.w} by ${s.d}`); }
});
test('every asset is one building, a finding is a light on its asset, and hidden nodes and bundles are not there', () => {
  const G = small(); G.nodes.push(N('hub', 'EC2Instance', {}, { kind: 'hub' }), N('alone', 'CVE')); G.hidden = new Uint8Array(9); G.hidden[6] = 1; G.adj.push([], []); const near = nearOf(G), P = planCity(G, near, G.nodes.map((_, i) => (i < 5 ? ['1', 'one'] : null)));
  assert.deepEqual(P.list.map(b => G.nodes[b.i].id).sort(), ['acct', 'alone', 'key', 'role', 'store', 'vm']); assert.deepEqual(P.weak.get(0), [3]); assert.equal(P.at[3], -1); assert.equal(P.at[6], -1);
  assert.deepEqual(P.districts.map(d => [d.name, d.n]), [['one', 4], ['No account known', 2]]); for (const b of P.list) { assert.ok(Math.abs(b.x) < P.w / 2 && Math.abs(b.z) < P.d / 2); for (const c of P.list) if (b !== c) assert.ok(Math.abs(b.x - c.x) > 0.99 || Math.abs(b.z - c.z) > 0.99); }
});
test('more links, more floors; the shape says what it is for', () => {
  assert.ok(floorsOf(0) < floorsOf(1) && floorsOf(4) < floorsOf(12) && floorsOf(1e6) === 30); assert.deepEqual(['S3Bucket', 'AWSRole', 'EC2Instance', 'EC2SecurityGroup', 'KMSKey', 'Thing', 'RDSInstance'].map(c => KINDS[kindOf(N('x', c))].id), ['data', 'identity', 'compute', 'network', 'lock', 'other', 'data']);
});
test('a ray meets the first building, and the ground near one helps a hand that shakes', () => {
  const box = Float32Array.from([0, 0, 0.3, 0.3, 5 * FLOOR, 0, -2, 0.3, 0.3, 3]); let m = castCity([0, 0.5, 5], [0, 0, -1], box, 2); assert.equal(m.k, 0); assert.ok(Math.abs(m.t - 4.67) < 0.01); assert.equal(castCity([0, 2, 5], [0, 0, -1], box, 2).k, 1); assert.equal(castCity([5, 0.5, 5], [0, 0, -1], box, 2).k, -1);
  m = castCity([0.45, 4, 0], [0, -1, 0], box, 2); assert.ok(m.ground); assert.equal(m.k, 0); assert.equal(castCity([1.2, 4, 0], [0, -1, 0], box, 2).k, -1);
});
test('use is yes, no, or not known', () => {
  assert.equal(useOf(N('a', 'X', { state: 'stopped' }), now).on, false); assert.equal(useOf(N('a', 'X', { status: 'active' }), now).on, true); assert.equal(useOf(N('a', 'X'), now).on, null); assert.equal(useOf(N('a', 'X', { last_used: new Date(now - 200 * DAY).toISOString() }), now).on, false); assert.match(useOf(N('a', 'X', { last_used: new Date(now - 3 * DAY).toISOString() }), now).why, /3 days ago/);
});
test('the rooms answer from properties and links, and say when nothing is known', () => {
  const G = small(), r = roomOf(G, 0, { findings: [3], owner: 'one' }); assert.equal(r.lobby.say, 'Open to the internet'); assert.match(r.lobby.more[0], /203\.0\.113\.9/); assert.match(r.basement.say, /^1 open finding, 1 weak spot$/); assert.match(r.basement.more[0], /cve, high/); assert.match(r.archive.say, /1 data store/); assert.match(r.control.say, /1 identity/); assert.ok(r.control.bad); assert.match(r.roof.say, /one/); assert.match(r.server.say, /state: running/); assert.equal(r.vault.known, false);
  const odd = roomOf(G, 6); assert.equal(Object.keys(odd).length, 9); for (const q of Object.values(odd)) { assert.equal(q.say, 'Nothing known'); assert.equal(q.known, false); }
  assert.equal(roomOf(G, 2).archive.say, 'Holds data, not encrypted'); assert.match(roomOf(G, 5).keys.say, /Opens 1 other/); assert.match(roomOf(G, 1).keys.say, /Opens 1 other|Opens 2 other/);
});
test('doors lead to assets only, the way back first and accounts last', () => {
  const G = small(), near = nearOf(G); assert.deepEqual(doorsOf(G, 0, near).map(e => e.n.id), ['role', 'store', 'acct']); assert.equal(doorsOf(G, 0, near, 2)[0].n.id, 'store'); assert.equal(linked(G, 0, near).find(e => e.n.id === 'role').count, 2); assert.equal(doorsOf(G, 0, near, -1, 1).length, 1);
});
test('three facts, the worst first, and settings without noise', () => {
  const G = small(), near = nearOf(G); assert.deepEqual(factsOf(G, 0, { near, now, findings: [3], owner: null }), ['1 open finding', 'Open to the internet', '5 links on your canvas']); assert.equal(factsOf(G, 6, { near, now }).length, 2);
  assert.deepEqual(settings({ id: 'x', arn: 'arn:x', _hidden: 1, state: 'on', _ont_type: 'a', type: 'a', big: { a: 1 }, tags: ['p', 'q'] }), ['state: on', 'type: a', 'tags: p, q']);
});
