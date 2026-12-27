// How a light blade sits in a hand. Plain numbers, so that it can be tested without a headset.
//
// The ray of a bare hand is made by the headset. It follows the arm as much as the hand, and while the fingers close it goes its own
// way. A blade has to be part of the hand. So while the hand is open and calm this file learns where its ray lies in the frame of the
// wrist. From then on the wrist alone moves that line: it starts on the line that was seen, turns one to one with the hand, and
// nothing jumps when the headset sees a pinch or loses it.
const LEARN = { open: 0.3, other: 1.2, calm: 0.7 }; // seconds to learn a new line with an open hand and with one that is half closed, and radians per second: a hand that turns faster teaches nothing
const LEAN = 15 * Math.PI / 180;                    // a sword held in a fist leans that much towards the knuckles

/** v turned by the quaternion q, or turned back. */
export function turn(q, v, out, back = false) {
  const s = back ? -1 : 1, [x, y, z] = [q[0] * s, q[1] * s, q[2] * s], w = q[3], [a, b, c] = v, i = 2 * (y * c - z * b), j = 2 * (z * a - x * c), k = 2 * (x * b - y * a); out[0] = a + w * i + y * k - z * j; out[1] = b + w * j + z * i - x * k; out[2] = c + w * k + x * j - y * i; return out;
}
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const angleOf = (a, b) => Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 2;
/** Goes after what a hand does: a trembling hand gives a calm line, and one that moves is followed at once. was, now: vectors. full: from this step on it goes all the way. */
export function steady(was, now, full) { const d = Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]), k = Math.min(1, 0.25 + 0.75 * d / full); for (let i = 0; i < 3; i++) was[i] += (now[i] - was[i]) * k; return was; }

/** What one hand has learned. */
export function createHold() {
  const at = [0, 0, 0], way = [0, 0, -1], v = [0, 0, 0], last = [0, 0, 0, 1]; let known = false, seen = false;
  return {
    get known() { return known; },
    /** One frame of an empty hand. wrist: { p, q }, ray: { o, d }. shape: 'open', 'fist' or null. pinch: it is one now. A fist teaches only a hand that knows nothing yet. */
    learn(wrist, ray, { shape, pinch, dt }) {
      const speed = seen ? angleOf(last, wrist.q) / Math.max(dt, 0.004) : 0; seen = true; for (let i = 0; i < 4; i++) last[i] = wrist.q[i]; if (known && (shape === 'fist' || pinch || speed > LEARN.calm)) return;
      const k = known ? 1 - Math.exp(-dt / (shape === 'open' ? LEARN.open : LEARN.other)) : 1; known = true; for (let i = 0; i < 3; i++) v[i] = ray.o[i] - wrist.p[i]; turn(wrist.q, v, v, true); for (let i = 0; i < 3; i++) at[i] += (v[i] - at[i]) * k; turn(wrist.q, ray.d, v, true); for (let i = 0; i < 3; i++) way[i] += (v[i] - way[i]) * k; unit(way);
    },
    /** The line now, starting where it passes the middle of the hand. */
    line(wrist, palm, o, d) { turn(wrist.q, way, d); turn(wrist.q, at, o); let t = 0; for (let i = 0; i < 3; i++) { o[i] += wrist.p[i]; t += (palm[i] - o[i]) * d[i]; } for (let i = 0; i < 3; i++) o[i] += d[i] * t; },
    lost() { seen = false; },
  };
}
/** A real sword. In a fist it stands out at the side of the thumb. The grip space of a controller has the handle as its z axis, with the thumb at -z. */
export function sword(kind, hand, frame, palm, o, d) {
  if (kind === 'hand') { turn(frame.q, [(hand === 'left' ? 1 : -1) * Math.cos(LEAN), 0, -Math.sin(LEAN)], d); turn(frame.q, [0, -0.028, 0.012], o); for (let i = 0; i < 3; i++) o[i] += palm[i]; return; }
  turn(frame.q, [0, 0, -1], d); for (let i = 0; i < 3; i++) o[i] = frame.p[i] + d[i] * 0.045;
}
