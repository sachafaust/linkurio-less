// The light blade without a headset: what a swing crosses, and who loses the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hops, nearOf } from '../../static/vr/powers.js';
import { lostOf, sweep, through, triangle } from '../../static/vr/powers/blade.js';
import { createHold, steady, sword, turn } from '../../static/vr/powers/_hold.js';

const at = (deg, len = 2.6) => ({ o: [0, 0, 0], d: [Math.sin(deg * Math.PI / 180), 0, -Math.cos(deg * Math.PI / 180)], len }), hit = (T, p, q) => T.map(t => through(t, ...p, ...q)).find(u => u >= 0) ?? -1;
const graph = (n, links) => ({ nodes: Array.from({ length: n }, (_, id) => ({ id })), hidden: new Uint8Array(n), curves: links.map(([a, b]) => ({ a, b })) });

test('a line goes through a triangle at one point, or beside it', () => {
  const T = triangle([0, 0, 0], [1, 0, 0], [0, 1, 0]); assert.equal(through(T, 0.2, 0.2, -1, 0.2, 0.2, 3), 0.25); assert.equal(through(T, 0.8, 0.8, -1, 0.8, 0.8, 3), -1); assert.equal(through(T, 0.2, 0.2, 1, 0.2, 0.2, 3), -1); assert.equal(through(triangle([0, 0, 0], [1, 0, 0], [2, 0, 0]), 0.5, -1, 0, 0.5, 1, 0), -1);
});
test('a swing cuts what it crosses at any depth up to the end of the blade, however fast', () => {
  for (const [a, b] of [[-3, 3], [-40, 40]]) { const T = sweep(at(a), at(b)); for (const z of [-0.4, -1.8, -2.55]) assert.ok(hit(T, [0, -0.2, z], [0, 0.2, z]) >= 0, `${a}..${b} at ${z}`); assert.equal(hit(T, [0, -0.2, -2.7], [0, 0.2, -2.7]), -1, 'beyond the end'); assert.equal(hit(T, [0, 0.1, -1], [0, 0.4, -1]), -1, 'above it'); }
  assert.ok(sweep(at(-40), at(40)).length > 20, 'a wide step is an arc'); assert.ok(hit(sweep(at(-40), at(40)), [0, -0.1, -2.58], [0, 0.1, -2.58]) >= 0, 'the far edge of a wide step is no chord');
});
test('no link slips through between two frames', () => { let n = 0; for (let k = 0; k < 40; k++) { const x = (k - 20) * 0.05 + 0.013; for (let a = -45; a < 45; a += 9) if (hit(sweep(at(a), at(a + 9)), [x, -0.1, -1.5], [x, 0.1, -1.5]) >= 0) n++; } assert.equal(n, 40, 'each one once'); });
test('a blade at rest cuts nothing', () => { assert.equal(hit(sweep(at(5), at(5)), [Math.sin(5 * Math.PI / 180) * 1.5, -0.1, -1.5], [0.2, 0.1, -1.5]), -1); });
test('lost are those that had a way and have none any more', () => {
  const G = graph(6, [[0, 1], [1, 2], [2, 3], [0, 2]]); assert.deepEqual(lostOf(G, 0, new Set([1])), []); assert.deepEqual(lostOf(G, 0, new Set([1, 3])), [2, 3]); assert.deepEqual(lostOf(G, 0, new Set([0, 1, 2, 3])), [1, 2, 3]); assert.deepEqual([...hops(nearOf(G), [0])], [0, 1, 1, 2, -1, -1]);
});
test('1,500 links and a fast swing take well under a frame', () => {
  const T = sweep(at(-6), at(6)); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647 * 2 - 1, L = Array.from({ length: 1500 }, () => [r(), r(), r() - 1.8, r(), r(), r() - 1.8]); let n = 0; for (let i = 0; i < 50; i++) for (const l of L) for (const t of T) if (through(t, ...l) >= 0) n++; const t0 = performance.now(); for (let i = 0; i < 50; i++) for (const l of L) for (const t of T) if (through(t, l[0], l[1], l[2], l[3], l[4], l[5]) >= 0) n++; const ms = (performance.now() - t0) / 50; assert.ok(n > 0); assert.ok(ms < 3, `${ms.toFixed(2)} ms`);
});
test('a cut can be left out while counting, without a new list of neighbors', () => {
  const G = graph(6, [[0, 1], [1, 2], [2, 3], [0, 2]]), near = nearOf(G), cut = new Set([1, 3]); assert.deepEqual([...hops(near, [0], cut)], [...hops(nearOf(G, cut), [0])]); assert.deepEqual(lostOf(G, 0, cut, near), lostOf(G, 0, cut));
});

// ---------- where it is in the hand ----------
const D = Math.PI / 180, dt = 1 / 72, spin = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; }, angle = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / D;
const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
/** A wrist and the ray that a headset gives with it: 25 degrees above the hand and beside it, as on a Quest. */
const LOCAL = { d: [0.12, 0.42, -0.9], at: [0.02, 0.03, -0.08] }, l = Math.hypot(...LOCAL.d); LOCAL.d = LOCAL.d.map(v => v / l);
const hand = q => { const p = [0.2, 1.2, -0.3], ray = { o: turn(q, LOCAL.at, []).map((v, i) => v + p[i]), d: turn(q, LOCAL.d, []) }, palm = turn(q, [0, 0, -0.09], []).map((v, i) => v + p[i]); return { wrist: { p, q }, ray, palm }; };
const lineOf = (h, x) => { const o = [], d = []; h.line(x.wrist, x.palm, o, d); return { o, d }; }, beside = (p, { o, d }) => { const v = p.map((x, i) => x - o[i]), t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; return Math.hypot(...v.map((x, i) => x - d[i] * t)); };

test('the blade starts on the line that was seen, in the hand, and turns one to one with it', () => {
  const h = createHold(), q0 = spin([0.6, 0.8, 0], 0.4), a = hand(q0); for (let i = 0; i < 60; i++) h.learn(a.wrist, a.ray, { shape: 'open', pinch: false, dt }); const s = lineOf(h, a); assert.ok(angle(s.d, a.ray.d) < 0.01, 'the same way'); assert.ok(beside(s.o, a.ray) < 1e-6 && beside(a.ray.o, s) < 1e-6, 'on the same line'); assert.ok(Math.hypot(...s.o.map((v, i) => v - a.palm[i])) < 0.08, 'in the hand');
  let most = 0; for (let i = 0; i < 40; i++) { const x = hand(times(spin([0, 1, 0], i * 0.05), q0)); h.learn(x.wrist, { o: [0, 0, 0], d: [1, 0, 0] }, { shape: 'fist', pinch: i % 9 === 4, dt }); most = Math.max(most, angle(lineOf(h, x).d, x.ray.d)); } assert.ok(most < 0.01, `${most} degrees off in a swing, whatever the ray of the headset does meanwhile`);
});
test('a fist, a pinch and a fast hand teach nothing, a calm open hand does', () => {
  const a = hand([0, 0, 0, 1]), other = { o: a.ray.o, d: [Math.sin(0.3), 0, -Math.cos(0.3)] }; for (const [shape, pinch, much] of [['fist', false, false], ['open', true, false], ['open', false, true]]) { const h = createHold(); h.learn(a.wrist, a.ray, { shape: 'open', pinch: false, dt }); for (let i = 0; i < 120; i++) h.learn(a.wrist, other, { shape, pinch, dt }); assert.equal(angle(lineOf(h, a).d, other.d) < 3, much, `${shape} ${pinch}`); }
  const h = createHold(); h.learn(a.wrist, a.ray, { shape: 'open', pinch: false, dt }); let q = [0, 0, 0, 1]; for (let i = 0; i < 40; i++) { q = times(spin([0, 1, 0], 2 * dt), q); h.learn({ p: a.wrist.p, q }, { o: a.ray.o, d: [1, 0, 0] }, { shape: 'open', pinch: false, dt }); } assert.ok(angle(lineOf(h, a).d, a.ray.d) < 0.01);
});
test('a hand that begins as a fist takes the line there is', () => { const h = createHold(), a = hand(spin([1, 0, 0], 0.3)); h.learn(a.wrist, a.ray, { shape: 'fist', pinch: false, dt }); assert.ok(h.known && angle(lineOf(h, a).d, a.ray.d) < 0.01); });
test('a trembling hand gives a calm blade, and a swing is not held back', () => {
  let s = 3; const r = () => (s = s * 16807 % 2147483647) / 2147483647 * 2 - 1, d = [0, 0, -1]; let raw = 0, calm = 0, was = [...d]; for (let i = 0; i < 400; i++) { const n = [r() * 0.002, r() * 0.002, -1]; raw += Math.hypot(n[0] - was[0], n[1] - was[1]); const b = [...d]; steady(d, n, 0.014); calm += Math.hypot(d[0] - b[0], d[1] - b[1]); was = n; } assert.ok(calm < raw * 0.5, `${calm / raw}`);
  for (const speed of [1.2, 2.6, 8]) { const x = [0, 0, -1]; let most = 0; for (let i = 1; i < 60; i++) { const a = i * speed * dt, n = [Math.sin(a), 0, -Math.cos(a)]; steady(x, n, 0.014); const m = Math.hypot(...x); most = Math.max(most, angle(x.map(v => v / m), n)); } assert.ok(most < 0.25, `${speed} rad/s: ${most} degrees behind`); }
});
test('a sword stands out at the thumb of a fist, and out of the top of a controller', () => {
  const q = [0, 0, 0, 1], o = [], d = []; sword('hand', 'right', { p: [0, 0, 0], q }, [0, 0, -0.09], o, d); assert.ok(d[0] < -0.9 && Math.abs(d[1]) < 1e-9 && d[2] < 0, 'palm down, the thumb of the right hand is at the left'); assert.ok(Math.hypot(o[0], o[1], o[2] + 0.09) < 0.04, 'it starts in the fist');
  sword('hand', 'left', { p: [0, 0, 0], q }, [0, 0, -0.09], o, d); assert.ok(d[0] > 0.9); sword('controller', 'right', { p: [1, 2, 3], q: spin([1, 0, 0], 60 * D) }, null, o, d); assert.ok(angle(d, [0, Math.sin(60 * D), -Math.cos(60 * D)]) < 0.01); assert.ok(Math.hypot(o[0] - 1, o[1] - 2, o[2] - 3) < 0.05);
});
