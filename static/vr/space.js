// Where the graph stands: turning, carrying, scaling, and fitting it into the free part of the view between the panels.
// The wearer never moves, only the graph does. Everything here is a view change, so nothing of it can be undone.
// The numbers (distance, size, clearance) were set on the headset for comfort. Change them there, not at a desk.
import * as THREE from 'three';
import { TILT } from './sim.js';
import { bend, narrow, widen } from './schema.js';

export const DEG = Math.PI / 180, EYE = 1.5, NEAREST = 0.4;
const DIST = 1.8, DIST_SCREEN = 2.05, HEIGHT = 0.02, SCALE = [0.3, 3];
const KEEP = { one: 0.85, two: 0.3, screen: 0.8 }; // how much of its size the graph keeps at least when panels open at one side, at both, or on a flat screen
/** How far away a picture stands when it first shows, after Fit, another layout, another source: the choice in Settings. far: times DIST. clear: no node is nearer than this, in metres. view: how many degrees of the view all of the data schema takes, 0 for a start inside it. wall: how far away it stands at first, in metres: round the wearer and not in front of them. Fit shows all of it. */
export const START = { near: { far: 1, clear: NEAREST + 0.1, view: 0 }, normal: { far: 1.7, clear: 1.9, view: 78, wall: 4 }, far: { far: 2.4, clear: 2.8, view: 62 } };
const CLOSE = 1.15, FAR = 3.3, FACE = 0.45, OUT = 0.97; // the wall: metres to the part that is nearest, a little behind the panels, and how many times its first distance it goes away; all of it is in view there. What was pulled out of the wall comes no nearer to the face than FACE; it is out when it stands nearer than OUT of the radius
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * env: { rest() positions the nodes come to rest at, count(), hidden() bytes, radius(i), floors() or null, free() degrees between the
 * panels, lens() [half width, half height as tangents, radians it looks down], screen() one flat picture, live() panels are shown,
 * still() Reduce motion, start() a name in START, gaze() the point of the wall that is looked at }
 */
export function createSpace(env) {
  const start = () => START[env.start?.()] || START.normal, place = () => new THREE.Vector3(0, HEIGHT, -(env.screen() ? DIST_SCREEN : DIST) * start().far);
  const pose = { yaw: 0, pitch: 0, scale: 1, spin: 0, roll: 0, out: 1, pos: place(), to: null }; // relative to the head as it was at the start
  const v = new THREE.Vector3(), w = new THREE.Vector3(), w0 = new THREE.Vector3(), axis = new THREE.Vector3(1, 0, 0), q0 = new THREE.Quaternion(), e0 = new THREE.Euler();
  let far = FAR, wide = 200, tall = 46, free = []; // free: the nodes that stand in front of the wall
  let loose = false; // a power holds the graph: any size, any place
  let inside = 0; // the radius of a wall the wearer stands in the middle of, or 0: the graph is in front of them
  let framed = true, size = 0.85;   // framed: the page keeps the graph fitted, until the wearer carries or scales it. size: radius that holds nearly every node

  /** How far the shown nodes reach. Call it when the positions they come to rest at have changed. */
  function measure() {
    const p = env.rest(), off = env.hidden(), d = []; for (let i = 0; i < env.count(); i++) if (!off[i]) d.push(Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); d.sort((a, b) => a - b);
    free = []; if (inside) for (let i = 0; i < env.count(); i++) if (Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) < inside * OUT) free.push(i);
    size = Math.max(0.1, d[Math.ceil((d.length - 1) * 0.95)] || 0, (d.at(-1) || 0) * 0.9);
    if (free.length) { const t = goal(), was = t.pos.clone(); keepClear(t); if (was.distanceTo(t.pos) > 1e-3) go(t); }
  }
  /** Out of the wall, in front of it. */
  const isOut = i => inside > 0 && Math.hypot(env.rest()[i * 3], env.rest()[i * 3 + 1], env.rest()[i * 3 + 2]) < inside * OUT;
  const goal = () => ({ yaw: pose.to?.yaw ?? pose.yaw, pitch: pose.to?.pitch ?? pose.pitch, scale: pose.to?.scale ?? pose.scale, out: pose.to?.out ?? pose.out, pos: (pose.to?.pos ?? pose.pos).clone() });
  /** Nothing comes nearer than 40 cm or gets behind the head. whole: the ball round the graph keeps out, not only its nodes. */
  function keepClear(p = pose, whole = false) {
    if (loose) { p.scale = clamp(p.scale, 0.01, 60); return; }
    if (inside) {
      p.scale = clamp(p.scale, 1, 3); p.pitch = clamp(p.pitch, -0.6, 0.6); p.out = clamp(p.out ?? 1, 1, far);
      const most = p.scale * inside * p.out - CLOSE, d = p.pos.length(); if (d > most) p.pos.multiplyScalar(most / d); if (!free.length) return;
      const rest = env.rest(), q = spin(p), at = free.map(i => new THREE.Vector3().fromArray(bend([rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]], 0, p.out)).multiplyScalar(p.scale).applyQuaternion(q)), l2 = p.pos.lengthSq() || 1, ok = f => at.every(x => w.copy(p.pos).multiplyScalar(clamp(-x.dot(p.pos) / l2, 0, f)).add(x).length() >= FACE); // all the way there, so that none goes through the head and out behind it
      if (!ok(1)) { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; } p.pos.multiplyScalar(a); } return;
    }
    p.scale = clamp(p.scale, ...SCALE); const d = p.pos.length(); if (d < 1e-3) { p.pos.set(0, 0, -size * p.scale - NEAREST); return; } let near = d - size * p.scale; if (d > 6) p.pos.multiplyScalar(6 / d); if (near >= NEAREST) return;
    if (!whole) { // the way to the graph, seen by its nodes
      const ux = p.pos.x / d, uy = p.pos.y / d, uz = p.pos.z / d, c = Math.cos(p.pitch), s = Math.sin(p.pitch), y = uy * c + uz * s, z = uz * c - uy * s, cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), x = ux * cy - z * sy, z2 = ux * sy + z * cy, at = env.rest(), hid = env.hidden(); let least = 0;
      for (let i = 0, n = env.count(); i < n; i++) if (!hid[i]) least = Math.min(least, x * at[i * 3] + y * at[i * 3 + 1] + z2 * at[i * 3 + 2]); near = d + least * p.scale;
    }
    if (near < NEAREST) p.pos.multiplyScalar((d + NEAREST - near) / d);
  }
  /** How far the wall is in this direction, from the head. */
  const wallAt = (t, d) => { const r = inside * t.scale * t.out, b = t.pos.dot(d); return b + Math.sqrt(Math.max(0, b * b - t.pos.lengthSq() + r * r)); };
  /** How much larger than at the start the nearest part of the wall looks. */
  const nearness = (t = pose) => (inside && t.out === 1 ? t.scale * inside / Math.max(CLOSE * 0.9, t.scale * inside - t.pos.length()) : 1);
  /** Far away the wall ends at both sides. A turn does not take all of it out of the front, and does not pull it back there either. */
  function yawBy(by) {
    if (inside && pose.out > 1) { const y = wrap(pose.yaw), most = Math.PI * narrow(pose.out); if (Math.abs(y + by) > most && Math.abs(y + by) > Math.abs(y)) by = Math.abs(y) >= most ? 0 : Math.sign(y + by) * most - y; } pose.yaw += by; return by;
  }
  /**
   * The wall comes nearer (by < 1) or goes away, seen in the direction dir, which keeps what it points at. Nearer than CLOSE it grows instead.
   * Further away than it was laid out it unbends, and its middle comes to the front, until all of it is in view.
   */
  function push(by, dir = null, eased = false) {
    if (!inside || !(by > 0)) return; const t = eased ? goal() : pose, d = new THREE.Vector3().copy(dir || env.gaze()).normalize(), was = t.out; let k = by; const first = wallAt(t, d);
    const about = f => { const p = w0.copy(d).multiplyScalar(wallAt(t, d)); t.pos.sub(p).multiplyScalar(f).add(p); t.scale *= f; };
    if (k < 1) {
      if (t.out > 1) { t.out = Math.max(1, was * k); k *= was / t.out; }
      if (k < 0.9999) { const from = wallAt(t, d), to = Math.min(from, Math.max(CLOSE, from * k)); t.pos.addScaledVector(d, to - from); k *= from / to; if (k < 0.9999) about(Math.min(1 / k, 3 / t.scale)); }
    } else {
      if (t.scale > 1) { const f = Math.min(k, t.scale); about(1 / f); k /= f; }
      const along = t.pos.dot(d); if (along < 0 && k > 1) { const from = wallAt(t, d), used = Math.min(from * (k - 1), -along); t.pos.addScaledVector(d, used); k *= from / wallAt(t, d); } // it was pulled in on this side: back the same way
      if (k > 1.0001) { const to = wallAt(t, d) * k; t.pos.multiplyScalar(k ** -3); t.out = clamp(w0.copy(d).multiplyScalar(to).sub(t.pos).length() / inside, was, far); } // what is left of a pull on another side goes as the wall unbends, and here it never comes nearer
    }
    if (t.out !== was) { // what dir points at stays there; the further away, the more the middle of the wall comes to the front
      const a = Math.atan2(d.x, -d.z), at = wrap(a + t.yaw) * narrow(t.out) / narrow(was) - a, z = narrow(t.out), most = Math.max(0, 170 * DEG * (z - 0.42) / 0.58), y = clamp(wrap(at + a), -most, most) - a; t.yaw += wrap(y - t.yaw); t.pitch *= Math.sqrt(narrow(t.out) / narrow(was));
    }
    framed = false; keepClear(t); if (by > 1) for (let i = 0; i < 4 && wallAt(t, d) < first - 1e-4; i++) { t.pos.addScaledVector(d, first - wallAt(t, d)); keepClear(t); } // a push never brings it nearer
    if (eased) go(t); else pose.to = null;
  }
  const tilt = (p, g) => { const c = Math.cos(g), s = Math.sin(g), y = p.y * c - p.z * s; p.z = p.y * s + p.z * c; p.y = y; return p; };
  /** The free part of the view as tangents, seen along the middle of the picture: { l, r, b, t, g }. */
  function room(f = env.free()) {
    const [W, H, g] = env.lens(), r = { l: -W * 0.94, r: W * 0.94, b: -H * 0.9, t: H * 0.9, g }; if (!env.live()) { r.b = -H * 0.5; return r; }
    const up = d => Math.tan(clamp(d * DEG + g, -1.2, 1.2));
    r.l = Math.max(r.l, Math.tan(f.left * DEG) + 0.03); r.r = Math.min(r.r, Math.tan(f.right * DEG) - 0.03); r.b = Math.max(r.b, up(f.bottom) + 0.03); r.t = Math.min(r.t, up(f.top) - 0.015); return r;
  }
  const spin = t => q0.setFromEuler(e0.set(t.pitch, t.yaw, t.roll || 0, 'ZXY'));
  const turned = (i, t, q, g, out) => tilt(out.fromArray(env.rest(), i * 3).multiplyScalar(t.scale).applyQuaternion(q).add(t.pos), g);
  /** All of the picture at once has air round it: this part of the free view, about its middle. */
  const airy = R => { const k = 1 / start().far, x = (R.l + R.r) / 2, y = (R.t + R.b) / 2; return { ...R, l: x + (R.l - x) * k, r: x + (R.r - x) * k, b: y + (R.b - y) * k, t: y + (R.t - y) * k }; };
  /** How far the data schema goes away at first, or, whole, so that all of it is in one view. */
  const first = (whole = false) => { const { view, wall = Infinity } = start(), all = view ? clamp(Math.max(widen(view / wide), widen(Math.min(1, (50 / tall) ** 2)), 1.3), 1, far) : 1; return whole ? all : Math.min(all, Math.max(wall / inside, widen(Math.min(1, (62 / tall) ** 2)))); }; // shelves are high: they stand further away, so that the top one is not overhead
  /** The size and place at which these nodes, or all that are shown, fill the free part of the view. */
  function fitPose(yaw, pitch, ids = null, most = 2, R = room(), least = 0) {
    if (!ids) R = airy(R); const far = place().length(), clear = ids ? NEAREST + 0.1 : start().clear, q = spin({ yaw, pitch }), pts = [], off = env.hidden(), rest = env.rest();
    const put = r => { tilt(v.applyQuaternion(q), R.g); pts.push(v.x, v.y, v.z, r); };
    for (const i of ids || Array(env.count()).keys()) if (!off[i]) { v.fromArray(rest, i * 3); put(env.radius(i) * 1.2); }
    if (!ids) for (const f of env.floors() || []) for (const [a, b] of [[-0.97, -0.9], [0.97, -0.9], [-0.97, 0.9], [0.97, 0.9]]) { v.set(a * f.rx, f.y, b * f.rz - f.y * Math.tan(TILT)).applyAxisAngle(axis, TILT); put(0); }
    let front = 0.01; for (let i = 0; i < pts.length; i += 4) front = Math.max(front, pts[i + 2] + pts[i + 3]); const cap = clamp((far - clear) / front, 0.3, most), low = clamp(least, 0.3, cap), W = R.r - R.l; // what is nearest to the wearer keeps clear of them
    let k = Math.min(1, cap), x = (R.l + R.r) / 2 * far, y = (R.t + R.b) / 2 * far;
    for (let round = 0; round < 24 && pts.length; round++) {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (let i = 0; i < pts.length; i += 4) { const z = Math.max(0.3, far - pts[i + 2] * k), a = (x + pts[i] * k) / z, b = (y + pts[i + 1] * k) / z, r = pts[i + 3] * k / z; x0 = Math.min(x0, a - r); x1 = Math.max(x1, a + r); y0 = Math.min(y0, b - r - 0.025); y1 = Math.max(y1, b + r + 0.02); }
      k = clamp(k * Math.min(W / (x1 - x0), (R.t - R.b) / (y1 - y0)) ** 0.8, low, cap); const over = x1 - x0 > W + 0.01 ? R.open || 0 : 0; // too wide: it stays clear of the panel and runs out at the free side
      x += (over > 0 ? R.l - x0 : over < 0 ? R.r - x1 : ((R.l + R.r) - (x0 + x1)) / 2) * far * 0.9; y += ((R.t + R.b) - (y0 + y1)) / 2 * far * 0.9;
    }
    return { yaw, pitch, scale: k, pos: tilt(new THREE.Vector3(x, y, -far), -R.g) };
  }
  /** The pose beside the open panels. The graph moves over and keeps nearly the size it has without them. */
  function beside(yaw, pitch) {
    const f = env.free(), left = f.left > -40, right = f.right < 40; if (!left && !right) return fitPose(yaw, pitch); const whole = fitPose(yaw, pitch, null, 2, room({ ...f, left: -45, right: 45 }));
    return fitPose(yaw, pitch, null, 2, { ...room(f), open: left && right ? 0 : left ? 1 : -1 }, whole.scale * (left && right ? KEEP.two : env.screen() ? KEEP.screen : KEEP.one));
  }
  /** What these nodes take of the view in pose t, with room for their captions: left, bottom, right, top, and the depth of the last. */
  function span(ids, t, R, q) {
    const b = [9, 9, -9, -9, 1]; for (const i of ids) { turned(i, t, q, R.g, v); const z = b[4] = Math.max(0.3, -v.z), a = v.x / z, c = v.y / z; b[0] = Math.min(b[0], a - 0.085); b[1] = Math.min(b[1], c - 0.075); b[2] = Math.max(b[2], a + 0.085); b[3] = Math.max(b[3], c + 0.07); } return b;
  }
  function clearOf(ids, t) { // slides the graph until these nodes are clear of the panels
    const R = room(), b = span(ids, t, R, spin(t)), depth = b[4];
    const slide = (a, z, lo, hi) => z - a > hi - lo ? (lo + hi - a - z) / 2 : a < lo ? lo - a : z > hi ? hi - z : 0; t.pos.x += slide(b[0], b[2], R.l, R.r) * depth; t.pos.y += slide(b[1], b[3], R.b, R.t) * depth;
  }
  function go(t) {
    t.out ??= 1;
    if (env.still()) { Object.assign(pose, { yaw: t.yaw, pitch: t.pitch, scale: t.scale, out: t.out ?? 1, spin: 0, to: null }); pose.pos.copy(t.pos); return; }
    if (Math.abs(t.yaw - pose.yaw) + Math.abs(t.pitch - pose.pitch) + Math.abs(t.scale - pose.scale) + Math.abs(t.out - pose.out) + t.pos.distanceTo(pose.pos) < 1e-3) { pose.to = null; return; } pose.spin = 0; pose.to = t;
  }
  /** Turns the wall so that the middle of these nodes is in the free part of the view, at a height that is easy to look at. */
  function toFront(ids, s) {
    const t = goal(), R = room(); v.set(0, 0, 0); for (const i of ids) v.add(w.fromArray(env.rest(), i * 3)); v.divideScalar(ids.length); if (v.length() < 0.05) return;
    const single = ids.every(isOut), own = single ? Math.min(...ids.map(i => w.fromArray(env.rest(), i * 3).length())) : inside; // in front of the wall already: a turn is enough
    const big = single ? 1 : clamp(s ?? nearness(t), 1, 3); if (s) t.out = 1; v.setLength(own); v.fromArray(bend(v.toArray(), 0, t.out)); const d = v.length(), az = Math.atan2(v.x, -v.z), el = Math.asin(clamp(v.y / d, -1, 1)), to = Math.atan((R.l + R.r) / 2), up = clamp(el, -4 * DEG, 12 * DEG);
    t.yaw = pose.yaw + wrap(az - to - pose.yaw); t.pitch = 0; const away = single ? d : Math.max(CLOSE, d / big); t.scale = t.out > 1 ? 1 : clamp(big * away / d, 1, 3); tiltTo(t, up, to); w.copy(v).multiplyScalar(t.scale).applyQuaternion(spin(t)); t.pos.set(Math.sin(to) * Math.cos(up), Math.sin(up), -Math.cos(to) * Math.cos(up)).multiplyScalar(t.out > 1 ? d : away).sub(w); framed = false; keepClear(t); go(t);
  }
  /** The pitch at which what v points at stands at the height `up`. */
  function tiltTo(t, up, to) { w.copy(v).normalize().applyAxisAngle(w0.set(0, 1, 0), t.yaw); const a = Math.atan2(w.y, -w.z), b = Math.atan2(Math.sin(up), Math.cos(up) * Math.cos(to)); t.pitch = clamp(b - a, -0.6, 0.6); }
  /** The space of the wearer has turned by `by`, and nothing on the wall moves. What was a tilt is then in part a roll, which step() takes away around what is looked at. */
  function follow(by) {
    const q = spin(pose).clone().premultiply(new THREE.Quaternion().setFromAxisAngle(w0.set(0, 1, 0), -by)), e = new THREE.Euler().setFromQuaternion(q, 'ZXY'), yaw = pose.yaw - by;
    pose.to = null; pose.pos.applyAxisAngle(w0, -by); pose.yaw = yaw + wrap(e.y - yaw); pose.pitch = e.x; pose.roll = e.z; keepClear();
  }
  /** Where a node stands to the side of the front, in radians. */
  const sideOf = (i, t = pose) => { w.fromArray(env.rest(), i * 3); w.fromArray(bend(w.toArray(), 0, t.out)); w.multiplyScalar(t.scale).applyQuaternion(spin(t)).add(t.pos); return Math.atan2(w.x, -w.z); };
  /** Moves the graph as little as it takes. ids: nodes that must be easy to see. face: they may not be at the back. */
  function settle(ids = [], { face = false, refit = framed, pose: t = goal() } = {}) {
    if (inside) { const R = room(), out = ids.some(i => { const a = sideOf(i, t); return a < Math.atan(R.l) + 0.05 || a > Math.atan(R.r) - 0.05; }); if (ids.length && (face || out)) toFront(ids); return; }
    if (face && ids.length) { v.set(0, 0, 0); for (const i of ids) v.add(w.fromArray(env.rest(), i * 3)); v.divideScalar(ids.length); const a = wrap(Math.atan2(v.x, v.z) + t.yaw), most = 55 * DEG; if (Math.hypot(v.x, v.z) > 0.12 && Math.abs(a) > most) t.yaw -= a - Math.sign(a) * most; }
    if (refit && framed && env.count()) Object.assign(t, beside(t.yaw, t.pitch)); if (ids.length) clearOf(ids, t); keepClear(t); go(t);
  }
  /** Everything, seen from the front. whole: all of the data schema in one view, for Fit. */
  function fit(animate = true, whole = false) {
    framed = true; pose.spin = 0; measure(); if (inside) { const t = { yaw: animate ? pose.yaw - wrap(pose.yaw) : 0, pitch: 0, scale: 1, out: first(whole), pos: new THREE.Vector3() }; if (animate) go(t); else Object.assign(pose, t, { to: null }); return; } const n = env.count() ? fitPose(animate ? pose.yaw - wrap(pose.yaw) : 0, 0) : { yaw: 0, pitch: 0, scale: 1, pos: place() }; keepClear(n); if (animate) go(n); else Object.assign(pose, n, { to: null });
  }
  /** Locate: these nodes fill the view, as far as nothing comes too close. most: how much larger than the whole graph in view they may get. */
  function locate(ids, most = 0) {
    if (inside) { if (ids.length) toFront(ids, ids.length > 12 ? 1 : 1.5); return; }
    const at = goal(), t = fitPose(at.yaw, at.pitch, ids, most ? Math.max(SCALE[0], fitPose(at.yaw, at.pitch).scale * most) : Math.max(1.6, Math.min(at.scale, 3))), R = room(), q = spin(t); framed = false;
    for (let k = 0; k < 14; k++) { // what else is near the wearer pushes the graph away, and moving it aside can bring something near
      keepClear(t); clearOf(ids, t); const [a, b, c, d] = span(ids, t, R, q); if (a >= R.l - 0.01 && c <= R.r + 0.01 && b >= R.b - 0.01 && d <= R.t + 0.01) break; t.scale = Math.max(SCALE[0], t.scale * 0.93);
    }
    keepClear(t); go(t);
  }
  /** Brings the middle of these nodes to the front, at eye height and about a metre away. */
  function centre(ids, near = Math.max(1, start().clear)) {
    if (!ids.length) return; if (inside) return toFront(ids, pose.out > 1 ? 1.2 : null); const p = new THREE.Vector3(); for (const i of ids) p.add(w.fromArray(env.rest(), i * 3)); p.divideScalar(ids.length);
    const yaw = Math.hypot(p.x, p.z) < 0.02 ? pose.yaw : pose.yaw + wrap(-Math.atan2(p.x, p.z) - pose.yaw), scale = clamp(Math.max(pose.scale, 1.2), ...SCALE), t = { yaw, pitch: 0, scale, pos: new THREE.Vector3(0, -0.04 - p.y * scale, -(near + Math.hypot(p.x, p.z) * scale)) };
    keepClear(t); clearOf(ids, t); framed = false; go(t);
  }
  function turn(yaw, pitch) { if (inside) framed = false; if (pose.to && inside && Math.abs(pose.to.out - pose.out) > 0.01) { pose.to.yaw += yaw; return; } /* on its way out or in: it keeps going */ yawBy(yaw); pose.pitch = clamp(pose.pitch + pitch, -1.2, 1.2); pose.to = null; keepClear(); }
  /** Scales about a point of the rig, so what was pointed at stays where it is. Without one, about the middle of the graph. */
  function zoom(f, about = null, eased = false) {
    if (inside) return push(1 / f, about, eased); const t = eased ? goal() : pose, s = clamp(t.scale * f, ...(loose ? [0.01, 60] : SCALE)), k = s / t.scale; if (about) t.pos.sub(about).multiplyScalar(k).add(about); t.scale = s; framed = false; keepClear(t); if (eased) go(t); else pose.to = null;
  }
  function move(d) { if (inside) return turn(-d.x / inside / nearness(), d.y / inside / nearness()); pose.pos.add(d); pose.to = null; framed = false; keepClear(); }
  /** One frame of easing or of the last of a turn. True while the graph moves. */
  function step(dt, held) {
    if (pose.roll && !loose) { pose.roll = env.still() || Math.abs(pose.roll) < 0.002 ? 0 : pose.roll * Math.exp(-4 * dt); if (!pose.to) { if (Math.abs(pose.spin) <= 0.02 || held) return true; } }
    if (pose.to) {
      const k = 1 - Math.exp(-dt * 7), g = pose.to; let left = g.pos.distanceTo(pose.pos); pose.pos.lerp(g.pos, k); for (const key of ['yaw', 'pitch', 'scale', 'out']) { const d = g[key] - pose[key]; pose[key] += d * k; left = Math.max(left, Math.abs(d)); }
      if (left < 0.002) { pose.yaw = g.yaw; pose.pitch = g.pitch; pose.scale = g.scale; pose.out = g.out; pose.pos.copy(g.pos); pose.to = null; } return true;
    }
    if (Math.abs(pose.spin) > 0.02 && !held && !env.still()) { pose.spin = clamp(pose.spin, -1.5, 1.5); if (!yawBy(pose.spin * dt)) pose.spin = 0; keepClear(); pose.spin *= Math.exp(-2.5 * dt); return true; } if (!held) pose.spin = 0; return false;
  }
  const camera = () => { const g = goal(); return { yaw: g.yaw, pitch: g.pitch, scale: g.scale, pos: g.pos.toArray() }; }; // of a graph; the wall is not stored
  return { pose, measure, goal, room, fitPose, settle, fit, locate, centre, turn, zoom, push, nearness, move, step, keepClear, go, camera,
    /** A stored camera or an earlier goal(). */
    restore(c, animate = true) { const t = { yaw: c.yaw, pitch: c.pitch, scale: c.scale, out: inside ? c.out ?? 1 : 1, pos: Array.isArray(c.pos) ? new THREE.Vector3(...c.pos) : c.pos.clone() }; framed = !!c.framed; keepClear(t); if (animate) go(t); else { Object.assign(pose, t, { spin: 0, to: null }); } },
    get framed() { return framed; }, set framed(on) { framed = on; }, get size() { return size; }, get loose() { return loose; }, set loose(on) { loose = !!on; }, follow, isOut, /** How wide the wall is, in degrees: a wider one goes further away until all of it is in view. */ set wide(deg) { wide = deg; far = FAR * Math.max(1, deg / 200); pose.out = Math.min(pose.out, far); if (pose.to?.out > far) pose.to.out = far; }, /** How high it is, in degrees. */ set tall(deg) { tall = deg; }, get first() { return first(); }, get inside() { return inside; }, set inside(r) { inside = r; pose.out = 1; pose.to = null; } };
}
