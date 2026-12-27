// The way out of a power: one large key that hangs in view as long as a power runs, also while both hands are full. It stands still
// in the room, so that it is easy to hit, and comes after the wearer who turned or walked away. It does nothing itself: the panel
// (panels/powers.js) gives the command, and input.js lets B and Y do the same.
const DEG = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const WAY = { dist: 0.6, up: 27, least: -6, slack: 16, tall: 9, far: 42, near: 0.15, off: 0.12, ease: 7, swing: 0.7, open: 0.25 }; // metres and degrees: how high above the look, clear of the graph and of the title bar, how far to the side and up or down it may be off before it comes, and how far although it is pointed at; a finger or a head that moved, in metres; m/s of a hand that swings, and seconds that a hand has to be open before its pinch counts

/** Where it belongs for someone who looks along f: { yaw, el } in radians. It stays above the notices and the bars, also for one who looks down at what the hands hold. */
export function wanted(f, was = 0) {
  const flat = Math.hypot(f[0], f[2]), look = Math.asin(clamp(f[1] / (Math.hypot(flat, f[1]) || 1), -1, 1)) / DEG; return { yaw: flat > 0.2 ? Math.atan2(f[0], -f[2]) : was, el: clamp(look + WAY.up, WAY.least, 60) * DEG };
}
/** One frame of its way. s: { yaw, el, going }. busy: somebody points at it or reaches for it, so it holds still unless it is nearly out of view. True while it moves. */
export function follow(s, to, { dt, busy = false, still = false, moved = false }) {
  const y = wrap(to.yaw - s.yaw), e = to.el - s.el, side = Math.abs(y * Math.cos(to.el)) / DEG, off = Math.hypot(side, e / DEG); if (busy && off < WAY.far) return s.going = false;
  if (side > WAY.slack || Math.abs(e) / DEG > WAY.tall || moved) s.going = true; if (!s.going) return false; const k = still ? 1 : 1 - Math.exp(-dt * WAY.ease); s.yaw = wrap(s.yaw + y * k); s.el += e * k; if (off < 0.7 && !moved) s.going = false; return true;
}

export function createExit({ ui, head, prefs, sources, fist }) {
  let s = null, clock = 0; const fists = new Map(), eye = [0, 0, 0], at = [0, 0, 0], f = [0, 0, 0], q = head.q;
  return {
    get at() { return at; },
    frame(dt, on) {
      clock += dt; if (!on) { s = null; fists.clear(); return; } if (fist) for (const x of sources()) if (x.kind === 'hand' && fist(x.id)) fists.set(x.id, clock); const h = [head.pos.x, head.pos.y, head.pos.z]; f[0] = -2 * (q.x * q.z + q.w * q.y); f[1] = -2 * (q.y * q.z - q.w * q.x); f[2] = -(1 - 2 * (q.x * q.x + q.y * q.y)); const to = wanted(f, s?.yaw), first = !s; if (first) { s = { ...to, going: false }; eye.splice(0, 3, ...h); }
      const gap = Math.hypot(h[0] - eye[0], h[1] - eye[1], h[2] - eye[2]), busy = sources().some(x => x.hit?.panel === 'exit' || x.joints && Math.hypot(...x.joints.indexTip.map((v, i) => v - at[i])) < WAY.near), still = !!prefs().reduceMotion;
      const goes = follow(s, to, { dt, busy, still, moved: gap > (s.going ? 0.01 : WAY.off) }); if (goes) for (let i = 0; i < 3; i++) eye[i] += (h[i] - eye[i]) * (still ? 1 : 1 - Math.exp(-dt * WAY.ease));
      const c = Math.cos(s.el) * WAY.dist; at[0] = eye[0] + Math.sin(s.yaw) * c; at[1] = eye[1] + Math.sin(s.el) * WAY.dist; at[2] = eye[2] - Math.cos(s.yaw) * c; ui.hang('exit', at, eye);
    },
    /** A press that was meant: not a fist that the headset takes for a pinch, and not a hand on its way through. */
    meant: (i, speed) => speed < WAY.swing && !(clock - fists.get(i.src) < WAY.open),
  };
}
