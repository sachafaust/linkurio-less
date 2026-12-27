// Screenshots: the size, which way up, and the name. The drawing and the level horizon are tested on the page, in run_vr_desk_tests.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toComputer, fileName, FRAMED, frameOf, LONG, upright } from '../../static/vr/panels/shot.js';

test('a picture has the shape of the view and a size a headset can hold', () => {
  assert.deepEqual(frameOf(), { w: 1920, h: 1080 }); assert.deepEqual(frameOf(0.5), { w: 960, h: 1920 });
  for (const a of [0, NaN, 0.01, 1, 40]) { const { w, h } = frameOf(a); assert.ok(w > 0 && h > 0 && Math.max(w, h) === LONG && Number.isInteger(w) && Number.isInteger(h), `${a}`); }
});
test('a picture through a frame has the shape of that frame', () => { assert.deepEqual(frameOf(0.4 / 0.28, FRAMED), { w: 1600, h: 1120 }); assert.deepEqual(frameOf(0.5, FRAMED), { w: 800, h: 1600 }); });
test('the first row of the graphics card is the last of the picture, and nothing is see-through', () => {
  const from = Uint8Array.from([1, 1, 1, 0, 2, 2, 2, 9, 3, 3, 3, 0, 4, 4, 4, 255]); assert.deepEqual([...upright(from, 2, 2)], [3, 3, 3, 255, 4, 4, 4, 255, 1, 1, 1, 255, 2, 2, 2, 255]);
});
test('a file is named after the time, so they sort', () => assert.equal(fileName(new Date(2026, 0, 2, 3, 4, 5)), 'screenshot-2026-01-02-03-04-05.png'));

test('through the launcher a picture goes to the computer, and stays on the page when that fails', async () => {
  const sent = [], ask = async (path, o) => { sent.push([path, o.method, o.headers['Content-Type'], o.body]); return { ok: true, json: async () => ({ name: 'a.png', folder: 'Pictures/X' }) }; };
  assert.deepEqual(await toComputer('png', { quest: true, ask }), { name: 'a.png', folder: 'Pictures/X' }); assert.deepEqual(sent, [['/quest/shot', 'POST', 'image/png', 'png']]);
  assert.equal(await toComputer('png', { quest: false, ask }), null); assert.equal(await toComputer('png', { quest: true, ask: async () => ({ ok: false }) }), null); assert.equal(await toComputer('png', { quest: true, ask: async () => { throw new Error('gone'); } }), null);
});
