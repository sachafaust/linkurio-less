// Screenshot: counts down so that one can look at what matters, takes the picture, and shows it before it is kept.
// Two are taken at once, the graph alone and with the panels and hands, so there is nothing to choose beforehand.
// While the director's frame is up it can take what is seen through it instead, next to the whole view.
const cmd = (name, args) => ({ cmd: name, args }), WAITS = 'It waits under "Ready to download" on the page outside VR. Download it before you close the page.', COUNT = 3;
let app = null, timer = 0, left = 0, taking = false, turn = 0, framed = false; // framed: through the window of the power that runs
const drop = shots => { for (const c of Object.values(shots || {})) c.width = c.height = 0; }; // a canvas keeps its memory until then
export const LONG = 1920, FRAMED = 1600; // pixels on the long side, of a whole view and of one through a frame
/** The size of a picture for a view of this shape. */
export function frameOf(aspect = 16 / 9, long = LONG) { const a = Math.min(3, Math.max(1 / 3, aspect || 16 / 9)); return a >= 1 ? { w: long, h: Math.round(long / a) } : { w: Math.round(long * a), h: long }; }
/** Rows from the graphics card start at the bottom, those of a picture at the top. Nothing in it is see-through. */
export function upright(from, w, h, to = new Uint8ClampedArray(w * h * 4)) {
  const row = w * 4; for (let y = 0; y < h; y++) to.set(from.subarray((h - 1 - y) * row, (h - y) * row), y * row); for (let i = 3; i < to.length; i += 4) to[i] = 255; return to;
}
/** screenshot-2026-12-26-14-05-09.png, in the time of the wearer. */
export function fileName(d = new Date()) { const two = n => String(n).padStart(2, '0'); return `screenshot-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.png`; }

/** Through the launcher a picture goes straight to a folder of the computer. Null: there is no launcher, or it could not. */
export async function toComputer(blob, { quest = new URLSearchParams(globalThis.location?.search || '').has('quest'), ask = globalThis.fetch } = {}) {
  if (!quest) return null; try { const r = await ask('/quest/shot', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: blob, signal: AbortSignal.timeout(15000) }); return r.ok ? await r.json() : null; } catch { return null; }
}
function count() {
  if (left > 0) { app.say({ text: `${framed ? 'Hold the frame over' : 'Look at'} what you want in the picture. ${left}`, ms: 0, cue: 'strand' }); left--; timer = setTimeout(count, 1000); return; }
  timer = 0; void snap();
}
async function snap() {
  taking = true; app.say(''); let shots = null; try { shots = await app.shoot(framed ? app.powers.on?.through?.() : null); } catch (e) { console.warn('vr: screenshot:', e.message); } finally { taking = false; }
  if (!shots) { app.refuse('The picture did not work. Try again.'); return; } app.say({ text: 'Got it', ms: 1200, cue: 'shutter' });
  const asked = app.ui.ask('shot', { shots, id: ++turn }); app.touch(); if (await asked !== 'saved') drop(shots); app.touch();
}

export default {
  name: 'shot', slot: 'dialog', title: 'Screenshot', icon: 'Camera', size: [50, 37], start(a) { app = a; }, state: () => ({ what: null }),
  layout(l) {
    const s = l.state, { shots, id } = l.args, cut = !!shots?.frame, what = shots?.[s.what] ? s.what : cut ? 'frame' : 'graph', c = shots?.[what]; if (!c?.width) { l.empty('There is no picture'); return; }
    l.footer(3.2, () => l.buttons([{ id: 'discard', label: 'Discard', do: { answer: null } }, { id: 'again', label: 'Take another', icon: 'Camera', do: cut ? { answer: null } : [{ answer: null }, cmd('shot.take')] }, { id: 'save', label: 'Save', tone: 'primary', do: () => [{ answer: 'saved' }, cmd('shot.save', { shots, what })] }], { align: 'right' }));
    l.segment('what', cut ? [{ id: 'frame', label: 'Through the frame' }, { id: 'graph', label: 'Whole view' }] : [{ id: 'graph', label: 'Graph only' }, { id: 'all', label: 'With panels and hands' }], what, w => { s.what = w; }); l.gap(0.3);
    const k = Math.min(l.w / c.width, l.room / c.height), w = c.width * k, h = c.height * k; l.draw(l.x + (l.w - w) / 2, l.y, w, h, `${id}|${what}`, (g, gw, gh) => { g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, gw, gh); });
  },
  commands: {
    /** The second press stops the countdown. frame: through the window of the power that runs. now: at once, for a hand that holds still already. */
    'shot.take'({ frame = false, now = false } = {}) {
      if (taking) return true; if (timer) { clearTimeout(timer); timer = 0; app.say({ text: 'No picture taken', cue: 'clear' }); return true; }
      app.ui.closeMenu(); app.ui.close('commands'); framed = !!frame; left = now ? 0 : COUNT; count(); return true;
    },
    async 'shot.save'({ shots, what }) {
      const c = shots[what], note = `${c.width} × ${c.height}`; let blob = null; try { blob = await new Promise(done => c.toBlob(done, 'image/png')); } finally { drop(shots); }
      if (!blob) return app.refuse('This picture could not be saved. Try again.'); const there = await toComputer(blob); if (there) { app.say({ text: `Saved on your computer, in ${there.folder}`, ms: 5000, cue: 'arrive' }); return true; }
      app.store.addExport({ name: fileName(), type: 'image/png', data: blob, note }); app.say({ text: `Saved. ${WAITS}`, ms: 5000, cue: 'arrive' }); return true;
    },
  },
};
