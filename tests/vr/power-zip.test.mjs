// The zip line without three.js: the graph grown, the speed of a ride, and where one hangs.
import test from 'node:test';
import assert from 'node:assert/strict';
import zip, { besideAt, GAP, spaceOf, RIDE, rideAt, rideTime } from '../../static/vr/powers/zip.js';

const cloud = n => { let s = 3; const r = () => ((s = s * 16807 % 2147483647) / 2147483647 - 0.5) * 2; return Float32Array.from({ length: n * 3 }, r); };
const star = n => Array.from({ length: n - 1 }, (_, i) => ({ a: 0, b: i + 1 }));

test('one can float between any two nodes, also when all lie on one spot or in a plane', () => {
  const flat = cloud(164); for (let i = 2; i < flat.length; i += 3) flat[i] = 0;
  for (const rest of [cloud(164), cloud(600), flat, new Float32Array(90)]) { const n = rest.length / 3, c = spaceOf(rest, star(n)); let least = 99; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) least = Math.min(least, Math.hypot(c.x[i] - c.x[j], c.y[i] - c.y[j], c.z[i] - c.z[j])); assert.ok(least > GAP * 0.6, `${n}: ${least}`); assert.ok(c.reach < 60, `${c.reach}`); assert.ok(Math.max(...c.z) - Math.min(...c.z) > 4 || n < 40); }
});
test('it keeps the shape of the graph', () => { const r = cloud(100), c = spaceOf(r, star(100)); let same = 0; for (let i = 1; i < 100; i++) same += Math.sign(c.x[i] - c.x[0]) === Math.sign(r[i * 3] - r[0]) ? 1 : 0; assert.ok(same > 88, String(same)); assert.equal(c.deg[0], 99); });
test('a ride keeps its speed, is eased only at its ends, and is never longer than four seconds', () => {
  for (const d of [6.4, 18, 200]) {
    const T = rideTime(d); assert.ok(T <= RIDE.longest); assert.equal(rideAt(0, T), 0); assert.equal(rideAt(T, T), 1); const v = t => (rideAt(t + 0.01, T) - rideAt(t, T)) * d / 0.01; assert.ok(Math.abs(v(0.3) - v(T - 0.32)) < 1e-6 * d + 1e-6); if (T < RIDE.longest) assert.ok(Math.abs(v(0.3) - RIDE.speed) < 0.01, String(v(0.3))); let was = -1; for (let t = 0; t <= T; t += 0.02) { const s = rideAt(t, T); assert.ok(s >= was); was = s; }
  }
});
test('one hangs beside the node: not behind it, and out of the way of its links', () => {
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI; for (const ways of [[0], [0, 1.6], [0, Math.PI], [1, 2, 3], []]) { const a = besideAt(ways, 0); assert.ok(off(a, 0) >= 42, `in front: ${off(a, 0)}`); for (const w of ways) assert.ok(off(a + Math.PI, w) > 20, `${ways}: ${off(a + Math.PI, w)}`); }
});
test('without a link there is no ride', () => { const G = { curves: [{ a: 1, b: 1 }], curveHidden: [0] }; assert.ok(zip.needs({ S: { G } })); G.curves.push({ a: 0, b: 1 }); assert.equal(zip.needs({ S: { G } }), null); for (const k of ['controller', 'hand', 'mouse']) assert.ok(zip.how[k].length > 20); });
