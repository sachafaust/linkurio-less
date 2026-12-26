// The quick wheel without a canvas: which slice a direction means, and the settings that fill it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const root = new URL('../../', import.meta.url);
registerHooks({ resolve: (name, ctx, next) => name === 'three' ? { url: new URL('static/vendor/three.module.js', root).href, shortCircuit: true } : next(name, ctx) });
const { pickSlice } = await import('../../static/vr/wheel.js'), { SHORTCUTS } = await import('../../static/vr/shortcuts.js'), { createStore } = await import('../../static/vr/store.js'), { createFeedback } = await import('../../static/vr/feedback.js');
const { default: settings, placed } = await import('../../static/vr/panels/settings.js'), { List, U, bareHost, dry } = await import('../../static/vr/panels/_kit.js'), { createSample } = await import('../../static/vr/panels/_sample.js');
const at = (deg, r = 9, last) => pickSlice(Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r, last);

test('eight directions, clockwise from the top, and a middle that means nothing', () => {
  for (let k = 0; k < 8; k++) for (const off of [-22, 0, 22]) assert.equal(at(k * 45 + off), k); assert.equal(at(90, 3.9), -1); assert.equal(at(90, 60), 2, 'far out counts too');
});
test('the slice pointed at stays a little: past its edge, and on the way to the middle', () => {
  assert.equal(at(27, 9, 0), 0); assert.equal(at(31, 9, 0), 1); assert.equal(at(-27, 9, 0), 0); assert.equal(at(-31, 9, 0), 7); assert.equal(at(-27, 9, 7), 7); assert.equal(at(90, 3.6, 2), 2); assert.equal(at(90, 3.6), -1); assert.equal(at(90, 3.3, 2), -1);
});
test('a shortcut stands in one place only', () => {
  assert.deepEqual(placed(['a', 'b', 'c'], 0, 'c'), ['c', 'b', 'a']); assert.deepEqual(placed(['a', 'b', 'c'], 1, 'x'), ['a', 'x', 'c']); const l = ['a', 'b']; assert.equal(placed(l, 0, 'a'), l);
});
test('settings: every shortcut can be chosen, and the board holds without scrolling', () => {
  const s = createSample(), board = dry(settings, s.model()); assert.ok(!board.l.body); for (const z of board.zones) assert.ok(z.y + z.h <= settings.size[1] * U + 1, z.id);
  for (const page of ['wheel', 'wrist']) { const r = dry(settings, s.model(), { state: { page, slot: 0 } }), ids = r.zones.map(z => z.id); for (const n of Object.keys(SHORTCUTS)) assert.ok(ids.includes('use/' + n), n); assert.equal(ids.filter(i => i.startsWith('slot/')).length, page === 'wheel' ? 8 : 4); for (const z of r.zones) assert.ok(z.y + z.h <= settings.size[1] * U + 1 && (z.move || z.h >= 3 * U - 2), z.id); }
});
test('a dial counts at once, says nothing when nothing changes, and a cancelled drag puts it back', () => {
  const got = [], host = bareHost(), lay = value => { const l = new List(host, 24, 10); l.dial('d', { label: 'Size', min: 0.8, max: 1.25, step: 0.05, made: 1, value, pick: v => { got.push(v); } }); return id => l.zones.find(z => z.id === id); };
  let z = lay(1); assert.equal(z('d/made'), undefined, 'nothing to put back'); z('d/+').do(); z('d/-').do(); assert.deepEqual(got.splice(0), [1.05, 0.95]); z('d').slide.move(1, 'move'); assert.deepEqual(got.splice(0), [1.25]);
  z = lay(1.25); assert.ok(z('d/+').off); z('d').slide.move(1, 'move'); assert.equal(got.length, 0); z('d').slide.move(0, 'cancel'); assert.deepEqual(got.splice(0), [1]); z('d/made').do(); assert.deepEqual(got.splice(0), [1]);
});
test('the made settings leave out what the wearer answered', () => {
  const m = new Map(), made = createStore({ backend: { get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: k => m.delete(k), keys: () => [...m.keys()] } }).madePrefs(); assert.equal(made.panelSize, 1); assert.equal(made.wheelKeys.length, 8); for (const k of ['mainHand', 'coached', 'askedHand']) assert.ok(!(k in made), k);
});
test('volume: a factor on what is quiet already, before and after the sound begins', async () => {
  const gain = { value: 0 }, f = createFeedback({ audio: () => ({ state: 'running', destination: {}, createGain: () => ({ gain, connect() {} }) }) }); f.set({ volume: 2 }); await f.resume(); assert.ok(Math.abs(gain.value - 0.44) < 1e-9); f.set({ volume: 0 }); assert.equal(gain.value, 0); f.set({ sound: true }); assert.equal(gain.value, 0);
});
