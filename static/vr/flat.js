// The page on a plain screen: the mouse or a finger as a third source for input.js, and the keys of the 2D page.
// Ctrl, Shift, the right button and the wheel have no place in input.js, so they are turned into commands here.
export const MOUSE = 2;

/**
 * on: { active() the screen is the stage, press() a press that only starts VR, hit(), zoom(f), pan(dx, dy) in pixels, wheel(event),
 * now() read the input at once, menu(), key(event) -> true when it was used, pinch() two fingers came down }
 */
export function createFlat({ canvas, input, on }) {
  const m = { x: 9, y: 9, px: 0, py: 0, down: false, mod: null, pan: false, touch: false }, fingers = new Map(); let pinch = null, right = null, away = 0;
  const track = e => { const r = canvas.getBoundingClientRect(); m.px = e.clientX; m.py = e.clientY; m.x = (e.clientX - r.left) / r.width * 2 - 1; m.y = 1 - (e.clientY - r.top) / r.height * 2; m.touch = e.pointerType === 'touch'; away = 0; }, push = type => input.push({ type, source: MOUSE, t: performance.now() });
  const leave = () => { m.x = m.y = 9; };
  canvas.addEventListener('pointerdown', e => {
    if (on.press()) return; if (!on.active()) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    if (fingers.size === 2) { m.down = false; on.pinch(); pinch = null; return; } if (fingers.size > 2) return; track(e);
    if (e.button) { right = { x: e.clientX, y: e.clientY, button: e.button }; m.pan = false; return; } m.mod = e.ctrlKey || e.metaKey ? e.shiftKey ? 'edge' : 'add' : e.shiftKey ? 'near' : null; on.now(); m.down = true; push('selectstart'); on.now(); // the press belongs to this place, wherever the pointer is when the next frame comes
  });
  canvas.addEventListener('pointermove', e => {
    if (!on.active()) return; const was = fingers.get(e.pointerId); if (was) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], now = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { on.zoom(now[0] / pinch[0]); on.pan(now[1] - pinch[1], now[2] - pinch[2]); } pinch = now; return; }
    if (right) { if (!m.pan && Math.hypot(e.clientX - right.x, e.clientY - right.y) > 5) m.pan = true; if (m.pan) on.pan(e.clientX - m.px, e.clientY - m.py); } track(e);
  });
  canvas.addEventListener('pointerup', e => {
    const last = fingers.size === 1; fingers.delete(e.pointerId); if (!on.active() || !last) return; track(e);
    if (right) { const menu = !m.pan && right.button === 2; right = null; m.pan = false; if (menu) on.menu(); return; } if (!m.down) return; on.now(); m.down = false; push('select'); push('selectend'); on.now(); if (m.touch) away = performance.now() + 500;
  });
  canvas.addEventListener('pointercancel', e => { fingers.delete(e.pointerId); right = null; if (m.down) { m.down = false; push('selectend'); } });
  canvas.addEventListener('pointerleave', () => { if (!m.down) leave(); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { if (!on.active()) return; e.preventDefault(); on.wheel(e); }, { passive: false });
  addEventListener('keydown', e => { if (on.active() && on.key(e)) e.preventDefault(); });
  return { m, over: () => { if (away && performance.now() > away) { away = 0; leave(); } return Math.abs(m.x) <= 1 && Math.abs(m.y) <= 1; }, reset() { m.down = m.pan = false; m.mod = null; right = null; fingers.clear(); leave(); } };
}
