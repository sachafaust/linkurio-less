// The wall of the data schema: how it goes away, comes closer and turns. No headset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, narrow, onWall, WALL, widen } from '../../static/vr/schema.js';
const DEG = Math.PI / 180, near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('further away the wall keeps its width and takes less of the view, and it closes up less upwards', () => {
  for (const [az, el] of [[0, 0], [100, 30], [-100, -16], [40, 12]]) for (const out of [1, 1.3, 2.8]) {
    const p = onWall(az, el), q = bend([9, ...p], 1, out).slice(1); near(Math.hypot(...q), WALL.radius * out); near(Math.atan2(q[0], -q[2]) / DEG, az * narrow(out), 1e-6); near(Math.asin(q[1] / Math.hypot(...q)) / DEG, el * Math.sqrt(narrow(out)), 1e-6);
    bend(q, 0, out, true).forEach((v, k) => near(v, p[k]));
  }
  assert.ok(WALL.wide * narrow(3.6) < 80, 'all of it fits one view'); assert.ok(WALL.wide * narrow(2) > 175, 'at first it stands round the wearer'); for (const out of [1, 1.4, 2, 3, 4.6]) near(widen(narrow(out)), out, 1e-9);
});
