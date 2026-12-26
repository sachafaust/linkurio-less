import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeedback, CUES } from '../../static/vr/feedback.js';

const pad = () => { const calls = []; return { calls, hapticActuators: [{ pulse: (v, ms) => { calls.push([v, ms]); return Promise.resolve(true); } }] }; };
const param = () => ({ value: 0, setValueAtTime(v) { assert.ok(v > 0); }, exponentialRampToValueAtTime(v) { assert.ok(v > 0); } });
function fakeAudio(state = 'suspended') {
  const made = { osc: [], panners: [], closed: 0 }, plug = () => ({ connect() {}, disconnect() {} });
  return { made, state, currentTime: 0, destination: {}, async resume() { this.state = 'running'; }, async close() { made.closed++; },
    listener: Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map(k => [k, param()])),
    createGain: () => ({ ...plug(), gain: param() }), createOscillator() { const o = { ...plug(), frequency: param(), start() {}, stop() {} }; made.osc.push(o); return o; }, createPanner() { const p = { ...plug(), positionX: param(), positionY: param(), positionZ: param() }; made.panners.push(p); return p; } };
}
const setup = () => { const c = { t: 0 }, audio = fakeAudio(), f = createFeedback({ audio: () => audio, now: () => c.t }); return { c, audio, f, pad: pad() }; };
const src = (gamepad, kind = 'controller') => ({ source: { kind, gamepad } });

test('P-116 every cue of spec 4 has its pulse and rank', () => {
  assert.deepEqual(CUES.target.pulse, [0.15, 8, 1]); assert.deepEqual(CUES.refused, { pulse: [0.6, 12, 2], rank: 3, sound: 'knock', gapMs: 0 }); assert.deepEqual(CUES.remove.pulse, [0.4, 15, 2]); assert.equal(CUES.catch.gapMs, 60); assert.equal(Object.keys(CUES).length, 19);
  for (const c of ['select', 'drop', 'arrive', 'remove', 'undo', 'redo', 'menu']) assert.equal(CUES[c].rank, 2);
});
test('P-116 a higher pulse is not cut by a lower one; an equal one replaces it', () => {
  const { c, f, pad: p } = setup(); assert.equal(f.play('arrive', src(p)).pulse, true); c.t = 10; assert.equal(f.play('target', src(p)).pulse, false); assert.equal(f.play('undo', src(p)).pulse, true); assert.equal(f.play('refused', src(p)).pulse, true); assert.equal(f.play('undo', src(p)).pulse, false); c.t = 200; assert.equal(f.play('target', src(p)).pulse, true);
  const q = pad(); c.t = 201; f.play('refused', src(p)); assert.equal(f.play('target', src(q)).pulse, true, 'each controller on its own');
});
test('P-116 a double pulse fires twice, and is called off by a new one, by stop and by the switch', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { f, pad: p } = setup(); f.play('refused', src(p)); assert.equal(p.calls.length, 1); t.mock.timers.tick(100); assert.deepEqual(p.calls, [[0.6, 12], [0.6, 12]]);
  p.calls.length = 0; f.play('refused', src(p)); f.play('refused', src(p)); t.mock.timers.tick(100); assert.equal(p.calls.length, 3); p.calls.length = 0; f.play('refused', src(p)); f.stop(); t.mock.timers.tick(100); assert.deepEqual(p.calls, [[0.6, 12], [0, 1]]); p.calls.length = 0; f.play('refused', src(p)); f.set({ haptics: false }); t.mock.timers.tick(100); assert.equal(p.calls.length, 1); assert.equal(f.play('select', src(p)).pulse, false);
});
test('P-116 a hand feels nothing but hears it; catch at most every 60 ms', async () => {
  const { c, audio, f, pad: p } = setup(); assert.equal(f.play('select', src(p)).sound, false, 'silent before Enter VR'); assert.equal(await f.resume(), true); assert.deepEqual(f.play('select', { ...src(p, 'hand'), at: [1, 2, 3] }), { pulse: false, sound: true }); assert.equal(audio.made.panners[0].positionY.value, 2);
  c.t = 100; assert.equal(f.play('catch', src(p)).pulse, true); c.t = 150; assert.deepEqual(f.play('catch', src(p)), { pulse: false, sound: false }); c.t = 161; assert.equal(f.play('catch', { ...src(p), count: 5 }).sound, true);
});
test('P-116 the listener follows the head; the sound switch and dispose hold', async () => {
  const { audio, f } = setup(); await f.resume(); f.listener([1, 1.6, 2], [0, Math.SQRT1_2, 0, Math.SQRT1_2]); assert.equal(audio.listener.positionY.value, 1.6); assert.ok(Math.abs(audio.listener.forwardX.value + 1) < 1e-9, 'a quarter turn left looks along -x'); assert.ok(Math.abs(audio.listener.upY.value - 1) < 1e-9);
  f.set({ sound: false }); assert.equal(f.play('select').sound, false); f.set({ sound: true }); assert.equal(f.play('select').sound, true); for (let i = 0; i < 40; i++) f.play('arrive'); assert.ok(audio.made.osc.length <= 12); f.dispose(); f.dispose(); assert.equal(audio.made.closed, 1); assert.deepEqual(f.play('select'), { pulse: false, sound: false }); assert.equal(await f.resume(), false);
});
test('P-116 nothing it lacks or that breaks is an error', async () => {
  const f = createFeedback({ audio: () => null, now: () => 0 }); assert.equal(await f.resume(), false); for (const g of [undefined, null, {}, { hapticActuators: [] }, { hapticActuators: [{ pulse() { throw new Error('no'); } }] }]) assert.deepEqual(f.play('refused', { source: { kind: 'controller', gamepad: g } }), { pulse: false, sound: false });
  f.play('select', src({ hapticActuators: [{ pulse: () => Promise.reject(new Error('no')) }] })); f.play('no such cue'); f.play('select', { source: null }); f.listener([0, 0, 0], [0, 0, 0, 1]); f.stop(); await new Promise(r => setTimeout(r, 5));
  assert.equal(await createFeedback({ audio: () => { throw new Error('blocked'); } }).resume(), false);
});
test('P-116 the listener is right for any head pose', async () => {
  const { audio, f } = setup(); await f.resume(); const q = [0.1, -0.5, 0.3, 0.8].map((x, _, a) => x / Math.hypot(...a)), [x, y, z, w] = q, l = audio.listener; f.listener([0, 0, 0], q); // against the rotation matrix of q
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`); near(l.forwardX.value, -2 * (x * z + w * y)); near(l.forwardY.value, -2 * (y * z - w * x)); near(l.forwardZ.value, -(1 - 2 * (x * x + y * y)));
  near(l.upX.value, 2 * (x * y - w * z)); near(l.upY.value, 1 - 2 * (x * x + z * z)); near(l.upZ.value, 2 * (y * z + w * x));
});
