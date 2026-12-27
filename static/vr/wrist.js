// What the hands carry: when the display on the wrist opens and where it stands, what counts as a flick, and the three pockets.
// Pure: no three.js, no page. carry.js feeds it with the poses of each frame. Vectors are [x, y, z] in the world, metres, y up.
const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, between = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) / RAD, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- the display ------------------------------------------------------------------
export const WATCH = {
  openDeg: 35, keepDeg: 50, openMs: 200,      // how far the back of the hand may be turned from the eyes, to open it and to keep it
  across: 0.8, steep: 0.77,                   // a hand that points at something points away from the wearer. One that is looked at lies across, or stands upright
  near: 0.25, far: 0.75, waistM: 0.62,        // metres from the head, and below the eyes
  lookDeg: 42, lostDeg: 50, lostMs: 400,      // the head turns only part of the way to a wrist
  steadyMs: 300, steadyMS: 0.08, idleMs: 1200, againM: 0.24, againMs: 400,
  least: 0.4, most: 0.66, inViewDeg: 24, gap: 0.075,                   // gap: clear of the hand
  sideDeg: 38, quietMs: 0,                                             // how far to the side its edge may stand; how long after the hand did something it may open
};
/** The wrist of the hand that points. That hand is up and turns about all day, so it asks for more: it lies across the body, the eyes are on it, for longer, and it has done nothing just before. An upright controller does not count: that is how one holds the globe or a frame. */
export const TOOL = { ...WATCH, openMs: 320, lookDeg: 40, openDeg: 32, steep: 2, quietMs: 600, gap: 0.085 };
/** Which way is right for a wearer who looks along `look`, level. */
export const rightOf = look => { const l = Math.hypot(look[0], look[2]); return l < 1e-3 ? [1, 0, 0] : [-look[2] / l, 0, look[0] / l]; };
/**
 * True when the wearer holds this wrist to look at it. o = { hand: 'left' | 'right', at, eye, look, back, along, face }.
 * back: out of the back of the hand. along: where the fingers, or the ray, point. face: out of the buttons of a controller, null for a bare hand.
 */
export function faces(o, deg, T = WATCH, loose = 1) {
  const eye = unit(sub(o.eye, o.at)), inward = dot(o.along, rightOf(o.look)) * (o.hand === 'left' ? 1 : -1), x = dot(eye, o.back), y = o.face ? dot(eye, o.face) : -1, a = v => Math.acos(clamp(v, -1, 1)) / RAD;
  if (inward >= T.across * loose) return (x > 0 && y > 0 ? a(Math.hypot(x, y)) : Math.min(a(x), a(y))) <= deg; // across the body the back of the hand and the buttons are two sides of one turn: anything between them will do
  return !!o.face && o.along[1] >= T.steep * loose && a(y) <= deg;
}
export function wellHeld(o, T = WATCH) { const d = len(sub(o.at, o.eye)); return d >= T.near && d <= T.far && o.eye[1] - o.at[1] <= T.waistM && between(o.look, sub(o.at, o.eye)) <= T.lookDeg; }

/**
 * createWatch().update(o) each frame gives { on, held, at, eye }: at = the middle of the display, eye = where it faces. The same object each time.
 * o: as for faces(), and { t, dt, seen, half: half its height in metres, wide: half its width in degrees, block: it may not be there, busy: it may not open now,
 *   ask: a node waits for a pocket, so it opens in any pose, close: the other hand or its ray is near, used: somebody points at it or touches it }
 */
export function createWatch(T = WATCH) {
  const out = { on: false, held: false, at: [0, 0, 0], eye: [0, 0, 0] }; let quiet = -1e9, since = null, armed = true, still = null, last = null, speed = 0, used = 0, lost = null, apart = null, asked = false;
  const off = again => { out.on = out.held = false; since = still = lost = apart = null; armed = again; return out; };
  /** Above the wrist, not too near the face, and never out of view when it opens by itself. */
  function goal(o) {
    let d = sub(add(o.at, [0, 1, 0], o.half + T.gap + (o.face ? 0.035 : 0)), o.eye), l = clamp(len(d), T.least, T.most); d = unit(d);
    if (o.ask) { const a = between(o.look, d); if (a > T.inViewDeg) { const k = Math.sin(T.inViewDeg * RAD), side = unit(add(d, o.look, -dot(d, o.look))); d = unit(add([0, 1, 2].map(i => o.look[i] * Math.cos(T.inViewDeg * RAD)), side, k)); } }
    if (o.wide) { const flat = Math.hypot(d[0], d[2]), at = Math.atan2(d[0], -d[2]), front = Math.atan2(o.look[0], -o.look[2]), off = Math.atan2(Math.sin(at - front), Math.cos(at - front)), most = Math.max(6, T.sideDeg - o.wide) * RAD, a = front + clamp(off, -most, most); d = [Math.sin(a) * flat, d[1], -Math.cos(a) * flat]; } // a wide menu over a wrist at the side would end where nobody can see it
    return add(o.eye, d, l);
  }
  return {
    get state() { return out; }, close: () => off(false),
    update(o) {
      const { t } = o, dt = Math.max(o.dt, 1e-3); if (o.busy) quiet = t; if (o.block) return off(false); // what took its place ends: the wrist has to be turned again
      if (o.seen) { if (last) speed += (len(sub(o.at, last)) / dt - speed) * Math.min(1, dt * 14); last = [...o.at]; } else last = null;
      const good = o.seen && wellHeld(o, T) && faces(o, T.openDeg, T); if (!o.seen || !faces(o, T.keepDeg, T, 0.5)) armed = true;
      if (!out.on) {
        if (o.ask ? !o.seen : !good || !armed || o.busy || t - quiet < T.quietMs) { since = null; return out; } since ??= t; if (!o.ask && t - since < T.openMs) return out;
        out.on = true; out.held = false; out.at = goal(o); out.eye = [...o.eye]; used = t; still = lost = apart = null; asked = !!o.ask; return out;
      }
      const facing = o.seen && faces(o, T.keepDeg, T, 0.5) && o.eye[1] - o.at[1] <= T.waistM + 0.05; if (facing || o.used || o.ask || asked) used = t; asked = !!o.ask;
      if (t - used > T.idleMs) return off(true);
      if (between(o.look, sub(out.at, o.eye)) > T.lostDeg) { lost ??= t; if (t - lost > T.lostMs) { if (!o.ask) return off(false); out.held = false; lost = null; } } else lost = null; // with a node in the other hand it comes along
      if (o.close) { out.held = true; still = apart = null; return out; }
      if (!o.seen) return out; const to = goal(o), off_ = len(sub(to, out.at));
      if (out.held) { if (off_ > T.againM && (facing || o.ask) && speed < T.steadyMS * 3) { apart ??= t; if (t - apart > T.againMs) { out.held = false; apart = still = null; } } else apart = null; return out; }
      const k = 1 - Math.exp(-dt * 10); out.at = add(out.at, sub(to, out.at), k); const d = sub(out.at, o.eye), l = len(d); if (l < T.least) out.at = add(o.eye, d, T.least / l); out.eye = [...o.eye]; // the straight way between two places can lead too near the face
      if (speed < T.steadyMS && off_ < 0.03) { still ??= t; if (t - still >= T.steadyMs) out.held = true; } else still = null; return out;
    },
  };
}

// ---------- the flick --------------------------------------------------------------------
export const FLICK = {
  ms: 250, upDeg: 25, peakDegS: 150, skew: 0.8,        // a turn of the wrist. An arm that lifts a node is slower, and a throw to the side is no flick
  pullMS: 1.2, pullM: 0.055, pullMs: 160,              // a jerk with a controller
  handM: 0.06, handMs: 300, handPeakMS: 0.45, lean: 0.7, // a short pull with a bare hand
  glitch: 0.6, gapMs: 90,                              // no single sample may be most of the way: that is the tracking, not the hand
};
/** add({ t, d: direction of the ray, p: the hand, eye }) gives 'up', 'pull' or null. The stick moves only the node, so it is never seen here. */
export function createFlick(kind = 'controller', T = FLICK) {
  let list = []; const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function up(b) {
    let a = null, at = 0; list.forEach((s, i) => { if (b.t - s.t <= T.ms && (!a || s.el < a.el)) { a = s; at = i; } }); const rise = (b.el - a.el) / RAD; if (rise < T.upDeg || list.length - at < 4) return false;
    if (Math.abs(wrap(b.az - a.az)) * Math.cos((a.el + b.el) / 2) / RAD > rise * T.skew) return false; let peak = 0, most = 0;
    for (let i = at + 1; i < list.length; i++) { most = Math.max(most, (list[i].el - list[i - 1].el) / RAD); if (i > at + 1) peak = Math.max(peak, (list[i].el - list[i - 2].el) / RAD / Math.max(1, list[i].t - list[i - 2].t) * 1000); } return most < rise * T.glitch && peak >= T.peakDegS;
  }
  function pull(b, hand) {
    const to = unit([-b.p[0], -b.p[1] - 0.25, -b.p[2]]); // p is as seen from the eyes; the arm pulls to the chest
    for (let i = list.length - 4; i >= 0; i--) {
      const a = list[i], ms = b.t - a.t; if (ms > (hand ? T.handMs : T.pullMs)) break; const d = sub(b.p, a.p), way = dot(d, to), side = len(add(d, to, -way)); if (way < (hand ? T.handM : T.pullM) || side > way * T.lean || !hand && way / ms * 1000 < T.pullMS) continue;
      let most = 0, peak = 0; for (let k = i + 1; k < list.length; k++) { most = Math.max(most, dot(sub(list[k].p, list[k - 1].p), to)); const n = hand ? 4 : 3; if (k >= i + n) peak = Math.max(peak, dot(sub(list[k].p, list[k - n].p), to) / Math.max(1, list[k].t - list[k - n].t) * 1000); } if (most < way * T.glitch && peak >= (hand ? T.handPeakMS : T.pullMS)) return true;
    } return false;
  }
  return {
    add({ t, d, p, eye }) {
      const last = list[list.length - 1]; if (last && t <= last.t) return null; if (last && t - last.t > T.gapMs) list = [];
      const b = { t, el: Math.asin(clamp(d[1], -1, 1)), az: Math.atan2(d[0], -d[2]), p: sub(p, eye) }; list.push(b); while (t - list[0].t > T.handMs + 20) list.shift(); if (list.length < 4) return null;
      const got = kind === 'hand' ? (pull(b, true) ? 'pull' : null) : up(b) ? 'up' : pull(b, false) ? 'pull' : null; if (got) list = []; return got;
    },
  };
}
/** A point on the way of a fetched node: a light arc. k runs from 0 to 1. */
export function arc(a, b, k, out = [0, 0, 0]) { const lift = Math.sin(Math.PI * k) * Math.min(0.3, 0.14 * len(sub(b, a))); for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * k; out[1] += lift; return out; }
/** Quick at first, soft at the end. */
export const ease = k => 1 - (1 - clamp(k, 0, 1)) ** 2.2;

// ---------- what a card says -------------------------------------------------------------
const FIRST = ['instancetype', 'type', 'state', 'status', 'region', 'accountid', 'email', 'engine', 'runtime', 'name', 'arn'], META = /^(firstseen|lastupdated|_module_|_ont_|id$)/;
const short = v => (typeof v === 'string' && v.trim() && v.length <= 60) || typeof v === 'number' || typeof v === 'boolean';
/** Two or three facts of a node: [name, value]. What its caption says already is left out. */
export function factsOf(node, caption = '', most = 3) {
  const all = Object.entries(node.props || {}).filter(([k, v]) => !META.test(k) && short(v) && String(v) !== caption), rank = k => { const i = FIRST.indexOf(k.toLowerCase()); return i < 0 ? FIRST.length : i; }, seen = new Set();
  return all.sort((a, b) => rank(a[0]) - rank(b[0])).filter(([, v]) => !seen.has(String(v)) && seen.add(String(v))).slice(0, most).map(([k, v]) => [k, String(v)]);
}

// ---------- the pockets ------------------------------------------------------------------
export const POCKETS = 3;
/** Three places for nodes that stay with the wearer. load() gives what was kept, save(list) keeps it. */
export function createPockets({ load = () => null, save = () => {} } = {}) {
  const text = x => typeof x === 'string', ok = p => text(p?.node?.id) && Array.isArray(p.node.labels) && p.node.labels.every(text) && text(p.node.category) && !!p.node.props && typeof p.node.props === 'object' && text(p.source?.id) && text(p.source.label), was = load(), list = Array.from({ length: POCKETS }, (_, i) => (ok(was?.[i]) ? { ...was[i], n: Number.isFinite(was[i].n) ? was[i].n : 0 } : null)); let next = Math.max(0, ...list.map(p => (p?.n || 0) + 1));
  const find = (id, source) => list.findIndex(p => p && p.node.id === id && p.source.id === source);
  /** Which pocket a node goes to that is let go over pocket i, or anywhere on the wrist (-1): an empty one while there is one, else i, else the oldest. */
  function slotFor(i = -1, id = null, source = null) {
    const has = find(id, source); if (has >= 0) return has; if (list[i] === null) return i; const free = list.indexOf(null); if (free >= 0) return free; if (list[i]) return i; return list.reduce((a, p, k) => (p.n < list[a].n ? k : a), 0);
  }
  return {
    list, slotFor, find, get count() { return list.filter(Boolean).length; },
    put(node, source, i = -1) {
      const k = slotFor(i, node.id, source.id), old = list[k]; list[k] = { node: { id: node.id, labels: [...(node.labels || [])], category: node.category, props: { ...node.props }, degree: node.degree ?? null, ...(node.partial ? { partial: true } : {}) }, source: { id: source.id, label: source.label }, n: next++ };
      save(list); return { i: k, out: old && old.node.id !== node.id ? old : null };
    },
    empty(i) { const p = list[i]; if (!p) return null; list[i] = null; save(list); return p; },
    /** The filled ones of a source, as places in the list. */
    of: source => list.map((p, i) => (p && p.source.id === source ? i : -1)).filter(i => i >= 0),
  };
}
