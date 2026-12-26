// The zip line without three.js: the plots of the city, the speed of a ride, the way over the roofs, and where one stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import zip, { besideAt, BLOCK, cityOf, climb, RIDE, rideAt, rideTime } from '../../static/vr/powers/zip.js';

const cloud = n => { let s = 3; const r = () => ((s = s * 16807 % 2147483647) / 2147483647 - 0.5) * 2; return Float32Array.from({ length: n * 3 }, r); };
const star = n => Array.from({ length: n - 1 }, (_, i) => ({ a: 0, b: i + 1 }));

test('no two buildings touch, also when all nodes lie on one spot', () => {
  for (const rest of [cloud(164), cloud(600), new Float32Array(90)]) { const n = rest.length / 3, c = cityOf(rest, star(n)); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(Math.max(Math.abs(c.x[i] - c.x[j]), Math.abs(c.z[i] - c.z[j])) >= BLOCK - 1e-3); assert.ok(Math.max(...c.w) < BLOCK - 2); assert.ok(c.reach < 150, String(c.reach)); }
});
test('the more links, the higher', () => { const c = cityOf(cloud(40), [...star(40), { a: 1, b: 2 }, { a: 1, b: 3 }, { a: 1, b: 4 }, { a: 1, b: 5 }]); assert.equal(c.deg[0], 39); assert.ok(c.h[0] > c.h[1] + 1 && c.h[1] > c.h[9] + 1); assert.ok(c.h.every(h => h > 2)); });
test('a ride keeps its speed, is eased only at its ends, and is never longer than four seconds', () => {
  for (const d of [6.4, 18, 200]) {
    const T = rideTime(d); assert.ok(T <= RIDE.longest); assert.equal(rideAt(0, T), 0); assert.equal(rideAt(T, T), 1); const v = t => (rideAt(t + 0.01, T) - rideAt(t, T)) * d / 0.01; assert.ok(Math.abs(v(0.3) - v(T - 0.32)) < 1e-6 * d + 1e-6); if (T < RIDE.longest) assert.ok(Math.abs(v(0.3) - RIDE.speed) < 0.01, String(v(0.3))); let was = -1; for (let t = 0; t <= T; t += 0.02) { const s = rideAt(t, T); assert.ok(s >= was); was = s; }
  }
});
test('the way is level over the two roofs', () => { const a = { x: 0, y: 3, z: 0 }, b = { x: 20, y: 12, z: 0 }; assert.equal(climb(a, b, 0), 3); assert.equal(climb(a, b, 0.1), 3); assert.equal(climb(a, b, 0.9), 12); assert.equal(climb(a, b, 1), 12); assert.ok(climb(a, b, 0.5) > 6); });
test('one stands beside the node: not behind it, and out of the way of its links', () => {
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI; for (const ways of [[0], [0, 1.6], [0, Math.PI], [1, 2, 3], []]) { const a = besideAt(ways, 0); assert.ok(off(a, 0) >= 42, `in front: ${off(a, 0)}`); for (const w of ways) assert.ok(off(a + Math.PI, w) > 20, `${ways}: ${off(a + Math.PI, w)}`); }
});
test('without a link there is no ride', () => { const G = { curves: [{ a: 1, b: 1 }], curveHidden: [0] }; assert.ok(zip.needs({ S: { G } })); G.curves.push({ a: 0, b: 1 }); assert.equal(zip.needs({ S: { G } }), null); for (const k of ['controller', 'hand', 'mouse']) assert.ok(zip.how[k].length > 20); });
