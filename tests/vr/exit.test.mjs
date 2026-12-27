// The way out of a power without a headset: where Exit hangs, when it comes after the wearer, and what lets the globe go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createExit, follow, wanted, WAY } from '../../static/vr/exit.js';
import { POWERS, powerOf, wayOut } from '../../static/vr/powers.js';
import { HAND, takes } from '../../static/vr/powers/globe.js';
import { exit } from '../../static/vr/panels/powers.js';
import { dry } from '../../static/vr/panels/_kit.js';

const DEG = Math.PI / 180, dt = 1 / 72, look = (yaw, pitch = 0) => [Math.sin(yaw * DEG) * Math.cos(pitch * DEG), Math.sin(pitch * DEG), -Math.cos(yaw * DEG) * Math.cos(pitch * DEG)];
const deg = a => a / DEG;

test('Exit hangs above the look, and never further from it than one sees', () => {
  for (const pitch of [30, 0, -20, -33]) assert.ok(Math.abs(deg(wanted(look(40, pitch)).el) - pitch - WAY.up) < 1e-6); assert.ok(Math.abs(deg(wanted(look(40)).yaw) - 40) < 1e-6);
  for (let p = -45; p <= 45; p += 5) { const up = deg(wanted(look(0, p)).el) - p; assert.ok(up > 14 && up < 40, `${p}: ${up}`); } assert.equal(wanted(look(80, -89), 1).yaw, 1, 'straight down says nothing about the side');
});
test('it holds still for a glance, comes for a turn, all the way, and takes the short way round', () => {
  const s = { ...wanted(look(0)), going: false }; for (let i = 0; i < 200; i++) assert.equal(follow(s, wanted(look(12, 5)), { dt }), false); assert.equal(s.yaw, 0);
  let n = 0; while (follow(s, wanted(look(70)), { dt }) && n < 500) n++; assert.ok(Math.abs(deg(s.yaw) - 70) < 1 && n * dt < 1.2, `${deg(s.yaw)} in ${n * dt} s`);
  s.yaw = 170 * DEG; follow(s, wanted(look(-150)), { dt }); assert.ok(deg(s.yaw) > 170 || deg(s.yaw) < -150); const j = { ...wanted(look(0)), going: false }; follow(j, wanted(look(90)), { dt, still: true }); assert.ok(Math.abs(deg(j.yaw) - 90) < 1e-6, 'reduced motion: no glide');
});
test('it does not run away from who points at it, but comes when it is nearly out of view', () => {
  const s = { ...wanted(look(0)), going: false }; assert.equal(follow(s, wanted(look(35)), { dt, busy: true }), false); assert.equal(follow(s, wanted(look(60)), { dt, busy: true }), true);
});
test('it hangs within reach and faces the eyes', () => {
  let at = null, eye = null; const head = { pos: { x: 1, y: 1.6, z: 2 }, q: { x: 0, y: Math.sin(45 * DEG), z: 0, w: Math.cos(45 * DEG) } }, e = createExit({ ui: { hang: (n, a, b) => { at = [...a]; eye = [...b]; } }, head, prefs: () => ({}), sources: () => [] }); e.frame(dt, true);
  assert.ok(Math.abs(Math.hypot(at[0] - 1, at[1] - 1.6, at[2] - 2) - WAY.dist) < 1e-9 && at[0] < 0.6 && at[1] > 1.7, String(at)); assert.deepEqual(eye, [1, 1.6, 2]);
  head.pos.x = 2; for (let i = 0; i < 200; i++) e.frame(dt, true); assert.ok(Math.abs(eye[0] - 2) < 0.02, 'it goes along with one who walks');
});
test('a fist and a swing do not press it', () => {
  let closed = true; const e = createExit({ ui: { hang() {} }, head: { pos: { x: 0, y: 1.6, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 } }, prefs: () => ({}), sources: () => [{ id: 0, kind: 'hand' }, { id: 1, kind: 'controller' }], fist: () => closed }); e.frame(dt, true);
  assert.ok(!e.meant({ src: 0 }, 0.1), 'a fist'); assert.ok(e.meant({ src: 1 }, 0.1)); assert.ok(!e.meant({ src: 1 }, 1.5), 'a swing'); closed = false; for (let i = 0; i < 5; i++) e.frame(dt, true); assert.ok(!e.meant({ src: 0 }, 0.1), 'it has just opened'); for (let i = 0; i < 20; i++) e.frame(dt, true); assert.ok(e.meant({ src: 0 }, 0.1));
});
test('the panel is one large key', () => { const d = dry(exit, { S: { power: 'globe' } }); assert.deepEqual(d.zones.map(z => [z.id, z.w >= 15 * 36, z.h >= 5 * 36]), [['exit', true, true]]); assert.deepEqual(d.press('exit'), { cmd: 'power', args: undefined }); assert.deepEqual(d.texts, ['Exit', 'Snow globe']); });
test('every power says how it ends, in three lines', () => { for (const p of POWERS) for (const k of ['controller', 'hand', 'mouse']) assert.ok((p.how[k] + wayOut(k)).length <= 146, `${p.name} ${k}: ${(p.how[k] + wayOut(k)).length}`); });
test('a power that is gone is no power', () => { assert.equal(powerOf('zip'), null); assert.equal(POWERS.length, 7); });

/** Runs takes() for a while. Gives when it changed. */
const palms = (s, from, secs, f) => { const out = []; let held = s.held; for (let t = from; t < from + secs; t += dt) { const now = takes(s, { now: t, held, ...f(t - from) }); if (now !== held) out.push([now, t - from]); held = s.held = now; } return out; };
test('palms take the globe when they are held still, not in passing', () => {
  const s = { since: null, free: 0, held: false }; assert.deepEqual(palms(s, 0, 0.3, () => ({ facing: 0.9, speed: 0 })), []); assert.deepEqual(palms(s, 1, 0.2, () => ({ facing: 0, speed: 0 })), []); assert.deepEqual(palms(s, 2, 3, () => ({ facing: 0.9, speed: 0.6 })), []);
  const [[on, t]] = palms(s, 6, 1, () => ({ facing: 0.9, speed: 0.1 })); assert.ok(on && Math.abs(t - HAND.takes) < 0.04, String(t));
});
test('turning the palms away lets go, and nothing is taken right after', () => {
  const s = { since: null, free: 0, held: true }; assert.deepEqual(palms(s, 0, 1, () => ({ facing: 0.4, speed: 2 })), [], 'a fast turn keeps it'); assert.equal(palms(s, 1, 0.1, () => ({ facing: 0.2, speed: 0 }))[0][0], false);
  const [[on, t]] = palms(s, 1.1, 4, () => ({ facing: 1, speed: 0 })); assert.ok(on && t > HAND.again + HAND.takes - 0.15, String(t));
});
