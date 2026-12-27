// The snow globe without three.js: the ball round the graph, the places around the wearer, what the hands ask for, and what two copies share.
import test from 'node:test';
import assert from 'node:assert/strict';
import globe, { apart, around, ballOf, reach, SIZE, sizeAt, spun } from '../../static/vr/powers/globe.js';
import { compare, sameGraph } from '../../static/vr/powers/_parked.js';

const cloud = (n, flat = false) => { let s = 5; const r = () => ((s = s * 16807 % 2147483647) / 2147483647 - 0.5) * 2; return Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 && flat ? 0 : r())); };
const far = (p, i) => Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);

test('the ball holds every node that is shown, and no other', () => {
  const p = cloud(80); p[0] = 50; const hidden = new Uint8Array(80); hidden[0] = 1; const { c, r } = ballOf(p, hidden);
  assert.ok(r < 3); for (let i = 1; i < 80; i++) assert.ok(Math.hypot(p[i * 3] - c[0], p[i * 3 + 1] - c[1], p[i * 3 + 2] - c[2]) <= r); assert.ok(ballOf(new Float32Array(3), new Uint8Array(1)).r > 0);
});
for (const flat of [false, true]) test(`inside, nodes are on every side and none is near the head (${flat ? 'flat' : 'round'} layout)`, () => {
  const n = 164, p = cloud(n, flat), hidden = new Uint8Array(n), out = around(p, hidden); let rounds = 0; while (rounds++ < 26 && apart(out, hidden)); const sides = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { assert.ok(far(out, i) >= 1.2 && far(out, i) <= 3.1, String(far(out, i))); sides[Math.floor((Math.atan2(out[i * 3], -out[i * 3 + 2]) + Math.PI) / (Math.PI / 2)) % 4]++; assert.ok(Math.abs(out[i * 3 + 1]) / far(out, i) < 0.83); }
  assert.ok(Math.min(...sides) > n * 0.12, sides.join());
  let least = 9; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = far(out, i), b = far(out, j); least = Math.min(least, Math.hypot(out[i * 3] / a - out[j * 3] / b, out[i * 3 + 1] / a - out[j * 3 + 1] / b, out[i * 3 + 2] / a - out[j * 3 + 2] / b)); } assert.ok(least > 0.08, String(least));
});
test('one node, and 600, find a place too', () => { for (const n of [1, 2, 600]) { const out = around(cloud(n), new Uint8Array(n)); apart(out, new Uint8Array(n)); assert.ok(out.every(Number.isFinite)); for (let i = 0; i < n; i++) assert.ok(far(out, i) >= 1.2); } });
test('opening the arms goes inside, bringing the hands together comes back, holding still does neither', () => {
  const t = { most: 0.4 }; assert.ok(!reach(0.4, t)); assert.ok(!reach(0.7, t)); assert.ok(reach(0.49, t)); assert.ok(!reach(0.4, { most: 0.45 }));
  let r = 0; for (let d = 0; d < 1.6; d += 0.01) { const n = sizeAt(d); assert.ok(n >= r && n - r < 0.1, `a jump at ${d}`); r = n; } assert.equal(sizeAt(0.08), SIZE.least); assert.equal(sizeAt(1.3), SIZE.full); assert.ok(Math.abs(sizeAt(0.3) - 0.105) < 1e-9);
  const dt = 1 / 72; let om = 0; for (let k = 0; k < 20; k++) om = spun(om, 6, dt); assert.ok(om > 5, 'a flick'); for (let k = 0; k < 40; k++) om = spun(om, -1.5, dt); assert.ok(om > 4, 'the hand turns back under it'); for (let k = 0; k < 72 * 8; k++) om = spun(om, 0, dt); assert.ok(Math.abs(om) < 0.05, 'it comes to rest'); for (let k = 0; k < 30; k++) om = spun(om, 0.7, dt); assert.ok(Math.abs(om - 0.7) < 0.05, 'it goes along with a slow hand');
});
test('two copies: what only one of them holds, and when they are the same graph', () => {
  const doc = (ids, pos = {}) => ({ nodes: new Map(ids.map(i => [i, {}])), raw: new Map(), hubs: new Map(), pos: new Map(ids.map(i => [i, pos[i] || [0, 0, 0]])) }), a = doc(['a', 'b', 'c']), b = doc(['b', 'c', 'd', 'e']);
  assert.deepEqual(compare(a, b), { a: 1, b: 2, both: 2 }); assert.ok(sameGraph(a, doc(['a', 'b', 'c']))); assert.ok(!sameGraph(a, b)); assert.ok(!sameGraph(a, doc(['a', 'b', 'c'], { b: [1, 0, 0] })));
});
test('it says what to do first, and why it cannot start', () => { for (const k of ['controller', 'hand', 'mouse']) assert.ok(globe.how[k].length > 20); assert.ok(globe.needs({ S: { G: { nodes: [] } } })); assert.equal(globe.needs({ S: { G: { nodes: [1] } } }), null); });
