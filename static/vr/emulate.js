// An emulated Quest 2 for a mouse and a keyboard, full screen. No headset.
// The page loads this only with ?emulate=1, and before anything that asks for navigator.xr:
//     if (new URLSearchParams(location.search).has('emulate')) await import('/vr/emulate.js');
//     await import('/vr/main.js');
// The runtime is IWER (MIT, Meta), served by `tools/quest.py --emulate` under /emulator/.
//
// The controller is held low on the right, as a person holds one. Its ray must still land on what is
// under the cursor, whatever lies on the way from the hand. A page that has
//   window.__vr.target(ray)     { key, node, far }: what a press along the ray would hit
// is asked twice, once for the eye and once for the hand, and the hand moves until both give the same key.
// target() may also say panel: true, which the reaching hand needs to press with a finger instead of a pinch.
// For other pages depthUnder() finds the depth of what is under the cursor, in this order:
//   window.__vr.aimDepth(ray)   optional, from the page: metres from ray.origin to the first thing hit, or null
//   panels, nodes, links        from the scene and the window.__vr probes
//   none of these               the ray starts beside the eye, where depth does not matter
// Optional too: window.__vr.typing() is true while a text field is open, and window.__vr.typeKey(key, event)
// then takes the real keyboard and returns true for a key it used.
//
// Two hands, one mouse. The mouse moves one hand, Tab gives it the other one. A hand that was holding something
// when the mouse left it goes on holding it, where it was, until that key or mouse button comes up.

const RAD = Math.PI / 180;
const IWER_URL = '/emulator/iwer.min.js', DEVUI_URL = '/emulator/iwer-devui.min.js';
const HEAD = { x: 0, y: 1.6, z: 0 }, IPD = 0.063;
const HAND = [0.25, -0.25, -0.42];     // from the head: right, up, back. Every such place is mirrored for the left hand
const REACH = [HAND, [0.1, -0.22, -0.42], [0.28, -0.14, -0.4], [0, -0.24, -0.42], [0.24, 0, -0.38], [-0.1, -0.22, -0.42], [0.1, -0.1, -0.3], [-0.24, 0, -0.38], [0, 0.2, -0.38], [0.03, -0.05, -0.05]];
const LOOK = { controller: [0.18, -0.09, -0.4], hand: [0.09, -0.12, -0.52] };     // held up to be looked at
const REST = [0.3, -0.5, -0.05], LAP = [0.35, -0.9, -0.25];   // a hand with nothing to do, out of view and pointing down
const ARM = 0.8;                       // metres from the eyes that a hand can reach
const LIGHT = 0.3;                     // a finger resting on the trigger
const CLICK = { press: 0.55, release: 0.35 };          // where a real trigger or grip counts as pulled. The runtime alone takes any touch for a press.
const LENS = 96, LOW = 62 * RAD, GAZE = -5 * RAD;        // a screen is wider than an eye's view, and people look slightly down
const DEPTH = 1.5;                     // what the ray crosses the cursor at when there is nothing under it
const MAX_PIXELS = 3.7e6;              // 2560 x 1440. A 5K screen does not need more.
// The key card. A row is [keys, what it does, what it does with bare hands ('' = nothing, no entry = the same], and a key
// is [what is printed on it, the codes that light it].
const CARD = [
  ['The hand on the mouse', [
    [[['Mouse']], 'aim'],
    [[['Left button', 'Mouse0']], 'trigger: click, double-click, hold, drag', 'pinch: click, double-click, hold, drag'],
    [[['Right button', 'Mouse2'], ['Shift', 'Shift']], 'grip: carry the graph', ''],
    [[['Wheel', 'Wheel']], 'thumbstick up and down. With Alt: left and right', 'swipe forward and back. With Alt: left and right'],
    [[['P', 'KeyP']], 'hold: finger resting on the trigger (peek)', 'hold: finger resting on a panel (scroll by touch)'],
    [[['N', 'KeyN']], '', 'reach out: then a click pinches a node close by, or pokes a panel'],
    [[['Tab', 'Tab']], 'give the mouse the other hand. What this one holds stays held'],
  ]],
  ['The other hand', [
    [[['C', 'KeyC']], 'hold: pull its trigger, on empty space', 'hold: pinch empty space (then click: + select)'],
    [[['G', 'KeyG']], 'hold: its grip', ''],
    [[['I', 'KeyI'], ['J', 'KeyJ'], ['K', 'KeyK'], ['L', 'KeyL']], 'its thumbstick', 'its thumb swipes'],
    [[['Space', 'Space']], 'both grips, mirrored: move out to enlarge', 'both pinch, mirrored: move out to enlarge'],
  ]],
  ['Buttons: tap or hold', [
    [[['1', 'Digit1']], 'A', ''], [[['2', 'Digit2', 'KeyB']], 'B', ''],
    [[['3', 'Digit3', 'KeyX', 'KeyZ']], 'X. Hold it and move the mouse sideways for the history', ''], [[['4', 'Digit4', 'KeyY']], 'Y', ''],
    [[['5', 'Digit5']], 'right stick click', 'right thumb tap'], [[['6', 'Digit6']], 'left stick click', 'left thumb tap'],
  ]],
  ['You', [
    [[['W', 'KeyW'], ['A', 'KeyA'], ['S', 'KeyS'], ['D', 'KeyD']], 'walk'], [[['Q', 'KeyQ'], ['E', 'KeyE']], 'down and up'],
    [[['Arrows', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']], 'look around. Also Alt and drag'], [[['R', 'KeyR']], 'back to the start position'],
  ]],
  ['The headset', [
    [[['F', 'KeyF']], 'put the controllers down: bare hands, with keys of their own', 'pick the controllers up'],
    [[['T', 'KeyT']], 'hold: the cameras lose the hand on the mouse'], [[['0', 'Digit0']], 'the other controller sleeps, or wakes', 'the other hand goes away, or comes back'],
    [[['O', 'KeyO']], 'hold: lift both hands into view, to read their labels'],
    [[['M', 'KeyM']], 'Meta button: the system menu covers the page'],
    [[['V', 'KeyV']], 'picture for both eyes'], [[['-', 'Minus'], ['=', 'Equal']], 'wider or narrower lens'],
    [[['U', 'KeyU']], 'emulator developer panel'], [[['Enter', 'Enter']], 'full screen again'], [[['H', 'KeyH']], 'show or hide these keys'],
  ]],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const script = src => new Promise((ok, bad) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => bad(new Error(`${src} did not load. Start this page with: python tools/quest.py --emulate`));
  document.head.append(s);
});
const el = (tag, cls, text, ...kids) => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e;
};

// ---------- the device ---------------------------------------------------------------
// three.js announces its scenes and renderers here. Only the panels in them are used.
const scenes = new Set();
window.__THREE_DEVTOOLS__ ??= new EventTarget();
window.__THREE_DEVTOOLS__.addEventListener('observe', e => { if (e.detail?.isScene) scenes.add(e.detail); });

if (!window.IWER) await script(IWER_URL);
delete Navigator.prototype.xr;         // Chrome's own WebXR would win otherwise
const dev = new window.IWER.XRDevice(window.IWER.metaQuest2, { ipd: 0 });
dev.installRuntime();
dev.position.set(HEAD.x, HEAD.y, HEAD.z);

const st = {
  session: null, frames: 0, yaw: 0, pitch: GAZE, x: 0, y: 0,      // x and y: the cursor, -1 to 1 over the window
  side: 'right', hand: false, near: false, menu: false, stereo: false, lens: LENS, up: false, help: false, devui: false,
  keys: new Set(), looking: false, held: -1, depth: DEPTH, wheel: [0, 0], push: 0, last: 0, ms: 0,
};

// A press must outlive a frame, and must start only after a frame has seen where it points.
class Button {
  constructor() { this.on = false; this.age = 99; this.queue = []; }
  set(v, at) { if (v !== (this.queue.at(-1)?.v ?? this.on)) this.queue.push({ v, at, t: performance.now(), seen: 0 }); }
  /** Where a press that has not started yet was made, so the aim waits there. */
  get waiting() { const q = this.queue.find(e => e.v); return q ? q.at : null; }
  /** 1 or 0 for this frame. A press waits for the delay, and for the hand to arrive. */
  step(delay, ready = true) {
    this.age++; const q = this.queue[0];
    if (q && q.seen++ > 1 && this.age > 2 && (!q.v || performance.now() - q.t >= (ready ? delay : 300))) { this.on = q.v; this.age = 0; this.queue.shift(); }
    return this.on ? 1 : 0;
  }
  drop() { this.queue = []; if (this.on) this.set(false); }
}
const SIDES = ['left', 'right'], BUTTONS = ['trigger', 'grip', 'primary', 'secondary', 'stickClick'];
const flip = (side, [x, y, z]) => side === 'left' ? [-x, y, z] : [x, y, z];
const makeHand = side => ({
  side, kind: 'controller', at: flip(side, HAND), goal: HAND, aim: null, lost: false, swipe: null, tapped: 0, slide: null, poke: 0,
  light: false, stick: [0, 0], ...Object.fromEntries(BUTTONS.map(b => [b, new Button()])),
});
const H = { left: makeHand('left'), right: makeHand('right') }, both = new Button();
const mine = () => H[st.side], other = () => H[st.side === 'right' ? 'left' : 'right'];
const input = h => (h.kind === 'hand' ? dev.hands : dev.controllers)[h.side];
const clear0 = h => { for (const b of BUTTONS) Object.assign(h[b], new Button()); Object.assign(h, { light: false, stick: [0, 0], swipe: null, slide: null, aim: null, poke: 0 }); };
/** Something is held, or was let go a moment ago: the page still has to see the end of it where it began. */
const busy = h => h.light || BUTTONS.some(b => h[b].on || h[b].queue.length || h[b].age < 6);

// What the runtime can do, but has no method for. Its state hides behind symbols.
const inside = (o, key) => { for (let p = o; p; p = Object.getPrototypeOf(p)) for (const s of Object.getOwnPropertySymbols(p)) if (o[s] && typeof o[s] === 'object' && key in o[s]) return o[s]; return null; };
for (const side of SIDES) for (const i of [0, 1]) { const b = inside(dev.controllers[side].inputSource.gamepad.buttons[i], 'pendingValue'); if (b) b.thresholds = { ...CLICK }; }
/** The source stays, without a place: what a page gets while the cameras cannot see a controller. */
const setTracked = (source, on) => { for (const s of [source.targetRaySpace, source.gripSpace]) { const o = s && inside(s, 'offsetMatrix'); if (o) o.tracked = on; } };
// One hand may hold a controller while the other is bare.
const ownInputs = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Object.getPrototypeOf(dev)), 'activeInputs') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(dev), 'activeInputs');
Object.defineProperty(dev, 'activeInputs', { configurable: true, get() {
  if (st.devui || dev.visibilityState !== 'visible') return ownInputs.get.call(dev);
  return SIDES.map(s => input(H[s])).filter(i => i.connected);
} });

// ---------- small vector help: [x, y, z] and [x, y, z, w] ------------------------------
const headQuat = () => {
  const cy = Math.cos(st.yaw / 2), sy = Math.sin(st.yaw / 2), cp = Math.cos(st.pitch / 2), sp = Math.sin(st.pitch / 2);
  return [cy * sp, sy * cp, -sy * sp, cy * cp];
};
const turn = ([qx, qy, qz, qw], [x, y, z]) => {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
};
const aspect = () => innerWidth / innerHeight * (st.stereo ? 0.5 : 1);
/** The unit ray under a cursor position, in head space. */
function eyeRay([x, y]) {
  if (st.stereo) x = x < 0 ? x * 2 + 1 : x * 2 - 1;
  const t = Math.tan(dev.fovy / 2), v = [x * t * aspect(), y * t, -1], n = Math.hypot(...v);
  return v.map(a => a / n);
}
function hold(input, head, q, offset, dir, depth) {
  // Something closer than the hands brings the hand back with it, so the ray never points backwards.
  const k = Math.min(1, depth / 0.8), o = turn(q, offset.map(a => a * k)), d = turn(q, dir);
  const p = [head.x + o[0], head.y + o[1], head.z + o[2]];
  const to = [head.x + d[0] * depth - p[0], head.y + d[1] * depth - p[1], head.z + d[2] * depth - p[2]], n = Math.hypot(...to);
  const yaw = Math.atan2(-to[0], -to[2]), pitch = Math.asin(clamp(to[1] / n, -1, 1));
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  input.position.set(...p); input.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
}

// ---------- what is under the cursor --------------------------------------------------
let THREE = null, caster = null, flats = [], flatsAt = -1e9;
import('three').then(m => { THREE = m; caster = new m.Raycaster(); }).catch(() => {});
/** Panels are thin and 4 cm to 4 m wide. That leaves out the pointer's own dot and beam, the dome, and the floor.
 *  Something small that draws over everything is a label, and a ray passes through labels. */
function findFlats() {
  const now = performance.now(); if (now - flatsAt < 400) return flats; flatsAt = now; flats = [];
  const size = new THREE.Vector3(), scale = new THREE.Vector3();
  for (const s of scenes) s.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    o.geometry.boundingBox.getSize(size).multiply(o.getWorldScale(scale));
    const [a, b, c] = [Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)].sort((p, r) => p - r);
    if (b > 0.04 && c < 4 && a < b * 0.35 && !(c < 0.5 && o.material?.depthTest === false)) flats.push(o);
  });
  return flats;
}
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const nodeSize = i => { const vr = window.__vr; return vr.radius ? vr.radius(i) : (vr.S.radius?.[i] ?? 0.02) * (vr.view?.scale ?? 1); };
let at = [];                                       // where the nodes were in the last look
function depthUnder(head, dir) {
  const vr = window.__vr, origin = new THREE.Vector3(head.x, head.y, head.z), way = new THREE.Vector3(...dir), v = new THREE.Vector3();
  const nodes = vr?.world && vr.S?.nodes ? vr.S.nodes.length : 0; if (!vr?.aimDepth && !nodes) return null;
  let node = -1, best = Infinity, near = Infinity, depth = DEPTH; at = [];
  for (let i = 0; i < nodes; i++) {
    const p = vr.world(i); at.push(p); v.subVectors(p, origin); const d = v.length(), ang = Math.acos(clamp(v.dot(way) / d, -1, 1));
    const score = ang < nodeSize(i) / d ? -1 + d * 0.1 : ang; if (score < best && ang < 12 * RAD) { best = score; near = ang; node = i; depth = d; }
  }
  if (best > 1.5 * RAD) node = -1;                 // near a node, not on it: its depth is still the best guess
  if (vr.aimDepth) {
    const d = vr.aimDepth(new THREE.Ray(origin, way)); if (!(d > 0 && d < 20)) return { depth, node };
    return { depth: d, node: node >= 0 && Math.abs(d - depth) < nodeSize(node) + 0.05 ? node : -1 };
  }
  const panels = (vr.panels || vr.ui?.panels)?.filter(p => p.mesh && p.visible !== false).map(p => p.mesh) || findFlats();
  caster.set(origin, way); caster.near = 0.1; caster.far = 8;
  const flat = caster.intersectObjects(panels.filter(shown), false)[0]?.distance ?? Infinity;
  if (node < 0) {
    const ray = caster.ray, a = new THREE.Vector3(), b = new THREE.Vector3(); let miss = Math.min(0.02, near);
    for (const l of vr.S.links || []) {
      if (!at[l.a] || !at[l.b]) continue;
      const off = Math.sqrt(ray.distanceSqToSegment(at[l.a], at[l.b], a, b)), d = a.distanceTo(origin);
      if (off / d < miss) { miss = off / d; depth = d; }
    }
  }
  return flat < depth - (node >= 0 ? 0.1 : 0) ? { depth: flat, node: -1 } : { depth, node };
}
/** A person moves the hand when another node is in the way of the beam. True when nothing is. */
function clear(head, q, offset, node) {
  const o = turn(q, offset), from = new THREE.Vector3(head.x + o[0], head.y + o[1], head.z + o[2]), way = at[node].clone().sub(from), far = way.length(); way.divideScalar(far);
  const v = new THREE.Vector3();
  return at.every((p, i) => {
    if (i === node) return true; v.subVectors(p, from); const t = v.dot(way), r = nodeSize(i);
    return t <= 0 || t > far + r || v.lengthSq() - t * t > r * r * 1.2;
  });
}
const BESIDE = [[0.012, -0.012, 0], [0, 0, 0]];   // last resort: from the eye itself nothing can be in the way
/** Sets the depth and the hand so that a press lands on what the eye sees under the cursor. */
function aimHand(h, head, q, dir, dt, now) {
  const vr = window.__vr, eye = new THREE.Vector3(head.x, head.y, head.z), way = new THREE.Vector3(...turn(q, dir)), seen = vr.target(new THREE.Ray(eye.clone(), way));
  st.depth = seen.far > 0 ? Math.max(0.1, seen.far) : DEPTH; st.held = seen.node ?? -1; st.want = seen.key; st.flat = seen.panel ?? (st.held < 0 && /\//.test(seen.key || '') && !/^(node|link|frame|badge|strand|handle)\b/.test(seen.key));
  const to = eye.clone().addScaledVector(way, st.depth), k = Math.min(1, st.depth / 0.8);
  const same = o => { const from = new THREE.Vector3(...turn(q, o.map(v => v * k))).add(eye); return vr.target(new THREE.Ray(from, to.clone().sub(from).normalize())).key === seen.key; };
  const tries = [HAND, h.goal, ...REACH, ...BESIDE], next = tries.find(o => same(flip(h.side, o))) || BESIDE[1], jump = now || BESIDE.includes(next) || BESIDE.includes(h.goal); h.goal = next;
  const goal = flip(h.side, next), e = jump ? 1 : 1 - Math.exp(-dt * 22); h.at = h.at.map((v, i) => v + (goal[i] - v) * e);
  if (!same(h.at)) h.at = goal;                     // something is in the way halfway there
}
function moveHand(h, head, q, dt) {
  if (st.held < 0) h.goal = HAND; else if (!clear(head, q, flip(h.side, h.goal), st.held)) h.goal = REACH.find(o => clear(head, q, flip(h.side, o), st.held)) || h.goal;
  const goal = flip(h.side, h.goal), k = 1 - Math.exp(-dt * 22); h.at = h.at.map((v, i) => v + (goal[i] - v) * k);
}
const settled = h => { const goal = flip(h.side, h.goal); return Math.hypot(...h.at.map((v, i) => v - goal[i])) < 0.01; };
/** Where the other hand can point without hitting anything, in head space. */
function emptyWay(h) {
  const from = flip(h.side, HAND), head = dev.position, q = headQuat(), way = (az, el) => { const a = (h.side === 'left' ? -az : az) * RAD, e = el * RAD; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; };
  const tries = [[24, -8], [30, 6], [16, 12], [38, -14], [44, 2], [10, 20], [50, 16], [28, 28], [60, -5], [0, 45], [70, 40]].map(([a, e]) => way(a, e)); if (!THREE || !window.__vr?.target) return tries[4];
  const o = turn(q, from), eye = new THREE.Vector3(head.x + o[0], head.y + o[1], head.z + o[2]);
  return tries.find(d => { const v = turn(q, d), to = new THREE.Vector3(head.x + v[0] * DEPTH, head.y + v[1] * DEPTH, head.z + v[2] * DEPTH), r = window.__vr.target(new THREE.Ray(eye.clone(), to.sub(eye).normalize())); return !r.key || r.key === 'empty'; }) || tries.at(-1);
}

// ---------- a hand that reaches out -----------------------------------------------------
/** Puts the pinch point, or the fingertip, on what is under the cursor. A click then pinches it, or pushes the finger through a panel. */
function reachOut(h, head, q, dir, dt) {
  const i = dev.hands[h.side], pressed = h.trigger.on || h.trigger.queue.length || h.light;
  if (!pressed && h.trigger.age > 5) { h.flat = !!st.flat; h.far = st.depth; }
  else if (h.light && h.flat && st.flat && !h.trigger.on) h.far = st.depth;   // a resting finger follows the panel
  const pose = h.flat ? 'point' : 'default'; if (i.poseId !== pose) i.poseId = pose;
  h.poke += ((h.trigger.on ? 0.016 : h.light ? 0.004 : -0.03) - h.poke) * (1 - Math.exp(-dt * 30));
  const want = (h.far ?? DEPTH) + (h.flat ? h.poke : -0.01) - st.push, d = Math.min(want, ARM), v = turn(q, dir); st.short = want > ARM + 0.02;
  hold(i, head, q, [0, 0, 0], dir, 4);             // the way the hand points, then its place
  const { x, y, z, w } = i.quaternion, o = turn([x, y, z, w], [...i.anchorOffset(h.flat ? 'index-tip' : 'grasp')]);
  i.position.set(head.x + v[0] * d - o[0], head.y + v[1] * d - o[1], head.z + v[2] * d - o[2]);
}

// ---------- every frame of the session -------------------------------------------------
function fitCanvas() {
  const c = dev.appCanvas; if (!c) return;
  const k = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight)));
  const w = Math.round(innerWidth * k / 2) * 2, h = Math.round(innerHeight * k);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  // The lens is set by its width. A headset's full height on a wide screen would stretch the sides.
  dev.fovy = clamp(2 * Math.atan(Math.tan(st.lens / 2 * RAD) / aspect()), st.lens === LENS ? LOW : 40 * RAD, 100 * RAD); // a very wide window still shows the dock
}
function move(dt) {
  const k = c => (st.keys.has(c) ? 1 : 0), side = k('KeyD') - k('KeyA'), fwd = k('KeyW') - k('KeyS'), up = k('KeyE') - k('KeyQ');
  st.yaw += (k('ArrowLeft') - k('ArrowRight')) * 1.5 * dt; st.pitch = clamp(st.pitch + (k('ArrowUp') - k('ArrowDown')) * dt, -1.45, 1.45);
  const p = dev.position, v = 1.1 * dt, s = Math.sin(st.yaw), c = Math.cos(st.yaw);
  if (side || fwd || up) p.set(clamp(p.x + (c * side - s * fwd) * v, -8, 8), clamp(p.y + up * v * 0.7, 0.3, 4), clamp(p.z - (s * side + c * fwd) * v, -8, 8));
  dev.quaternion.set(...headQuat());
}
/** A wheel gives distance and a thumbstick takes time, so the stick stays out until the distance is spent. */
function stick(i, dt) {
  const left = st.wheel[i]; if (!left) return 0;
  const v = Math.sign(left) * clamp(Math.abs(left) * 6, 0.35, 1); st.wheel[i] = Math.abs(left) <= Math.abs(v) * dt ? 0 : left - v * dt; return v;
}
/** The hand that the mouse does not move: where the mouse left it, up in front of you, or in your lap. */
function placeOther(h, head, q) {
  const i = input(h);
  if (busy(h) && h.aim) return hold(i, head, q, h.aim.from, h.aim.dir, h.aim.depth);
  if (st.up) return hold(i, head, q, flip(h.side, LOOK[h.kind]), flip(h.side, [0.05, -0.1, -1]), DEPTH);
  h.aim = null; const o = flip(h.side, REST);
  if (h.primary.on) { h.slide ??= st.x; o[0] += (st.x - h.slide) * 0.4; } else h.slide = null;   // the history strip follows the hand sideways
  hold(i, head, [0, Math.sin(st.yaw / 2), 0, Math.cos(st.yaw / 2)], o, flip(h.side, LAP), 1.6);
}
/** The buttons of one hand, as the runtime wants them. lag: a page may use where a hand pointed 100 ms before it pinched. */
function press(h, dt, two, ready) {
  const i = input(h), on = Object.fromEntries(BUTTONS.map(b => [b, h[b].step(b === 'trigger' && h.kind === 'hand' && !h.flatPress ? 130 : 0, ready)]));
  if (h.kind === 'hand') {
    i.updatePinchValue(st.near && h === mine() && h.flat ? 0 : on.trigger || two);
    const s = h.swipe, pad = i.inputSource.gamepad.buttons;
    for (let k = 5; k < 10; k++) { const b = inside(pad[k], 'pendingValue'), v = s?.button === k && s.frames > 0 ? 1 : 0; if (b && b.value !== v) b.pendingValue = v; }
    if (s && --s.frames < -3) h.swipe = null; return;
  }
  const L = h.side === 'left', coming = h.trigger.queue[0]?.v;   // a finger rests on a trigger before it pulls
  i.updateButtonValue('trigger', on.trigger || (h.light || coming ? LIGHT : 0)); i.updateButtonValue('squeeze', on.grip || two);
  i.updateButtonValue(L ? 'x-button' : 'a-button', on.primary); i.updateButtonValue(L ? 'y-button' : 'b-button', on.secondary); i.updateButtonValue('thumbstick', on.stickClick);
  if (h === mine()) i.updateAxes('thumbstick', stick(0, dt), stick(1, dt)); else i.updateAxes('thumbstick', ...h.stick);
}
/** With bare hands the wheel is a row of thumb swipes. */
function wheelSwipes(h) {
  if (h.kind !== 'hand' || (st.near && (st.push = clamp(st.push + st.wheel[1] * 0.25, -0.4, 0.4), st.wheel[1] = 0, true))) return;
  for (const i of [0, 1]) if (Math.abs(st.wheel[i]) > 0.1) { swipe(h, i ? (st.wheel[i] < 0 ? 7 : 8) : st.wheel[i] < 0 ? 5 : 6); st.wheel = [0, 0]; }
}
const swipe = (h, button) => { if (!h.swipe) h.swipe = { button, frames: 5 }; };
function tick(session) {
  if (st.session !== session) return;
  session.requestAnimationFrame(() => tick(session));
  const now = performance.now(), dt = Math.min(0.1, (now - st.last) / 1000); st.last = now; st.frames++; fitCanvas();
  if (st.devui) return;                            // the developer panel moves the device itself
  move(dt);
  const h = mine(), o = other(), head = dev.position, q = headQuat(), cursor = h.trigger.waiting || [st.x, st.y], dir = eyeRay(cursor), pressed = h.trigger.on || h.grip.on || both.on, pair = both.on || both.queue.length;
  if (THREE) {
    if (both.queue.length && !both.on) { for (const s of [h, o]) { s.goal = HAND; s.at = flip(s.side, HAND); } }   // two hands start from their own sides
    else if (!pressed && window.__vr?.target) { st.blind = false; aimHand(h, head, q, dir, dt, !!h.trigger.waiting); }
    else if (!pressed) {
      const hit = depthUnder(head, turn(q, dir)); st.blind = !hit; st.depth = hit?.depth ?? DEPTH; st.held = hit?.node ?? -1; moveHand(h, head, q, dt);
    } else if (h.trigger.on && st.held >= 0 && st.held < (window.__vr?.S?.nodes?.length ?? 0) && window.__vr.world) {   // the wheel can pull a held node closer
      const p = window.__vr.world(st.held); if (p) st.depth = clamp(Math.hypot(p.x - head.x, p.y - head.y, p.z - head.z), 0.25, 6);
    }
  }
  const reaching = st.near && h.kind === 'hand' && !pair; h.flatPress = reaching && h.flat; wheelSwipes(h);
  const two = both.step(0);
  if (pair || two) {                               // mirrored, each on its own side: outward enlarges from either half of the screen
    const x = st.stereo ? Math.abs(cursor[0] < 0 ? cursor[0] * 2 + 1 : cursor[0] * 2 - 1) : Math.abs(cursor[0]), at = v => eyeRay([st.stereo ? (v + 1) / 2 : v, cursor[1]]);
    for (const s of SIDES) hold(input(H[s]), head, q, flip(s, HAND), at(s === 'left' ? -x : x), DEPTH);
  } else {
    if (reaching) reachOut(h, head, q, dir, dt);
    else { if (h.kind === 'hand' && dev.hands[h.side].poseId !== 'default') dev.hands[h.side].poseId = 'default'; hold(input(h), head, q, st.up ? flip(h.side, LOOK[h.kind]) : st.blind ? flip(h.side, [0.012, -0.012, 0]) : h.at, dir, st.depth); }
    placeOther(o, head, q);
  }
  press(h, dt, two, reaching || settled(h)); press(o, dt, two, true);
  const warn = reaching && st.short; if (warn !== st.warned) { st.warned = warn; status(); }
  st.ms = st.ms * 0.95 + (performance.now() - now) * 0.05;
}
function release() { for (const h of Object.values(H)) { BUTTONS.forEach(b => h[b].drop()); h.light = false; h.stick = [0, 0]; if (h.lost) setLost(h, false); } both.drop(); st.keys.clear(); down.clear(); st.wheel = [0, 0]; st.looking = st.up = false; lit.clear(); light(); }

// Any way into VR goes through here, so any button of the page also fills the screen.
const fill = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); };
const request = navigator.xr.requestSession.bind(navigator.xr);
navigator.xr.requestSession = async (mode, options) => {
  if (mode !== 'inline') fill();                   // before any await: the press that allows it expires
  const session = await request(mode, options); if (mode === 'inline') return session;
  freshHands(); st.session = session; st.last = performance.now(); st.frames = 0;
  session.addEventListener('end', () => {
    st.session = null; release(); setMenu(false); setDevui(false); setHelp(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); ui();
  });
  session.requestAnimationFrame(() => tick(session)); ui(); wake(7000); return session;
};
function start() {
  const go = window.enterVR || window.__vr?.enterVR; if (st.session) return fill();
  if (go) go(); else document.querySelector('#enter')?.click();
}

// ---------- mouse ----------------------------------------------------------------------
const inView = e => st.session && !st.devui && !e.target.closest?.('.emu');
const cursorOf = e => [clamp(e.clientX / innerWidth * 2 - 1, -1, 1), clamp(1 - e.clientY / innerHeight * 2, -1, 1)];
const on = (type, fn) => addEventListener(type, fn, { capture: true, passive: false });
// Mouse events, not pointer events: a second button held down is a move to a pointer.
on('mousemove', e => {
  if (!st.session) return; if (e.clientY < 70) wake(2500); if (st.devui) return;
  if (st.looking) { st.yaw -= e.movementX * 0.0032; st.pitch = clamp(st.pitch - e.movementY * 0.0032, -1.45, 1.45); return; }
  [st.x, st.y] = cursorOf(e);
});
// Which hand and which button each key and mouse button holds. The end goes to the hand that began it, wherever the mouse is by then.
const down = new Map();
function begin(code, h, button, at) {
  if (down.has(code)) return; if (h === other() && (button === 'trigger' || button === 'grip') && !busy(h)) h.aim = { dir: emptyWay(h), from: flip(h.side, HAND), depth: DEPTH };
  down.set(code, { h, button }); h[button].set(true, at); lit.add(code); light();
}
function finish(code) { const d = down.get(code); lit.delete(code); light(); if (!d) return; down.delete(code); if (![...down.values()].some(o => o.h === d.h && o.button === d.button)) d.h[d.button].set(false); }
on('mousedown', e => {
  if (!inView(e)) return; e.preventDefault();
  if (e.altKey || e.button === 1) { st.looking = true; return; }
  const at = [st.x, st.y] = cursorOf(e); if (e.button === 0) begin('Mouse0', mine(), 'trigger', at); else if (e.button === 2) { if (mine().kind === 'hand') noButtons(); else begin('Mouse2', mine(), 'grip', at); }
});
on('mouseup', e => { st.looking = false; if (e.button === 0 || e.button === 2) finish('Mouse' + e.button); });
on('contextmenu', e => { if (st.session) e.preventDefault(); });
on('wheel', e => {
  if (!inView(e)) return; e.preventDefault(); const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : e.ctrlKey ? 6 : 1;
  lit.add('Wheel'); light(); clearTimeout(wheelOff); wheelOff = setTimeout(() => { lit.delete('Wheel'); light(); }, 160);
  const way = e.altKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
  way.forEach((d, i) => { if (st.wheel[i] * d < 0) st.wheel[i] = 0; st.wheel[i] = clamp(st.wheel[i] + d * k / 900, -1.2, 1.2); });
});
let wheelOff = 0;
addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

// ---------- keyboard -------------------------------------------------------------------
const HOLD = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const FACE = { Digit1: ['right', 'primary'], Digit2: ['right', 'secondary'], KeyB: ['right', 'secondary'], Digit3: ['left', 'primary'], KeyX: ['left', 'primary'], KeyZ: ['left', 'primary'], Digit4: ['left', 'secondary'], KeyY: ['left', 'secondary'], Digit5: ['right', 'stickClick'], Digit6: ['left', 'stickClick'] };
const PUSH = { KeyI: [1, -1, 7], KeyK: [1, 1, 8], KeyJ: [0, -1, 5], KeyL: [0, 1, 6] };   // axis, way, and the swipe of a bare hand
const TAP = {
  KeyF: () => setHands(!st.hand), KeyN: () => setNear(!st.near), Tab: () => swap(), KeyM: () => setMenu(!st.menu), Digit0: () => setAway(other(), input(other()).connected),
  KeyV: () => setStereo(!st.stereo), KeyU: () => setDevui(!st.devui), KeyH: () => setHelp(!st.help), KeyR: () => reset(),
  Minus: () => { st.lens = Math.min(120, st.lens + 6); }, Equal: () => { st.lens = Math.max(54, st.lens - 6); }, Enter: fill, Escape: () => setHelp(false),
};
const noButtons = () => say('A bare hand has no buttons. F picks the controllers up.');
const sticks = () => { const o = other(); H.left.stick = [0, 0]; H.right.stick = [0, 0]; for (const [c, [i, v]] of Object.entries(PUSH)) if (st.keys.has(c)) o.stick[i] += v; };
on('keydown', e => {
  if (e.target.closest?.('input, textarea, select')) return;
  if (!st.session) { if (e.code === 'Enter' && !e.metaKey && !e.ctrlKey && !card.hidden && !go.disabled) { e.preventDefault(); start(); } return; }
  const vr = window.__vr; if ((vr?.typing || vr?.finderOpen)?.() && vr.typeKey?.(e.key, e)) { e.preventDefault(); e.stopPropagation(); return; }
  if (e.metaKey || e.ctrlKey) return;
  if (st.devui && e.code !== 'KeyU') return;       // the panel has its own keys
  const c = e.code, first = !e.repeat, bare = h => h.kind === 'hand';
  if (HOLD.has(c)) st.keys.add(c);
  else if (e.key === 'Shift') { if (first) { if (bare(mine())) noButtons(); else begin('Shift', mine(), 'grip'); } }
  else if (c === 'Space') { if (first) both.set(true); }
  else if (FACE[c]) { if (first) { const h = H[FACE[c][0]], b = FACE[c][1]; if (!bare(h)) begin(c, h, b); else if (b === 'stickClick') swipe(h, 9); else noButtons(); } }
  else if (PUSH[c]) { if (first) { st.keys.add(c); if (bare(other())) swipe(other(), PUSH[c][2]); else sticks(); } }
  else if (c === 'KeyC') { if (first) begin(c, other(), 'trigger'); }
  else if (c === 'KeyG') { if (first) { if (bare(other())) noButtons(); else begin(c, other(), 'grip'); } }
  else if (c === 'KeyO') st.up = true;
  else if (c === 'KeyP') { if (first) { const h = mine(); h.light = true; down.set(c, { h, light: true }); } }
  else if (c === 'KeyT') { if (first) { const h = mine(); setLost(h, true); down.set(c, { h, lost: true }); } }
  else if (TAP[c]) { if (first) TAP[c](); }
  else if (e.key !== 'Alt') return;
  lit.add(e.key === 'Shift' ? 'Shift' : c); light(); e.preventDefault(); e.stopPropagation();
});
on('keyup', e => {
  const c = e.key === 'Shift' ? 'Shift' : e.code, d = down.get(c); st.keys.delete(c); lit.delete(c);
  if (d?.light) { d.h.light = false; down.delete(c); } else if (d?.lost) { setLost(d.h, false); down.delete(c); } else if (d) finish(c);
  if (c === 'Space') both.set(false); if (c === 'KeyO') st.up = false; if (PUSH[c]) sticks(); light();
});

// ---------- modes ----------------------------------------------------------------------
function freshHands() {                             // nothing stays pressed
  for (const h of Object.values(H)) {
    clear0(h); for (const b of ['trigger', 'squeeze']) dev.controllers[h.side].updateButtonValue(b, 0); dev.hands[h.side].updatePinchValue(0); setTracked(dev.controllers[h.side].inputSource, true); h.lost = false;
  }
  Object.assign(both, new Button()); down.clear(); st.wheel = [0, 0];
}
/** Takes a controller up, or puts it down. Both hands, unless one is named. */
function setKind(side, kind) { freshHands(); H[side].kind = kind; st.hand = mine().kind === 'hand'; dev.primaryInputMode = st.hand ? 'hand' : 'controller'; redraw(); }
function setHands(v) { if (H.left.kind === (v ? 'hand' : 'controller') && H.right.kind === H.left.kind) return; for (const s of SIDES) setKind(s, v ? 'hand' : 'controller'); if (!v) setNear(false); wake(3000); }
function swap(side = other().side) {
  if (side === st.side) return; const h = mine(); h.aim = { dir: eyeRay([st.x, st.y]), from: [...h.at], depth: st.depth };
  st.side = side; const n = mine(); n.aim = null; n.goal = HAND; n.at = flip(side, HAND); st.push = 0; st.hand = n.kind === 'hand'; sticks(); redraw();
}
function setNear(v) { if (v && mine().kind !== 'hand') return say('Reaching out is for bare hands. F puts the controllers down.'); st.near = v; st.push = 0; for (const s of SIDES) { H[s].far = null; H[s].poke = -0.03; } status(); }
/** The cameras lose sight of a hand. A controller stays without a place, a bare hand is taken away. */
function setLost(h, v) { h.lost = v; if (h.kind === 'hand') dev.hands[h.side].connected = !v; else setTracked(dev.controllers[h.side].inputSource, !v); status(); }
/** A controller goes to sleep: the source leaves. */
function setAway(h, v) { dev.controllers[h.side].connected = dev.hands[h.side].connected = !v; status(); }
function setMenu(v) { if (v === st.menu) return; st.menu = v; if (v) release(); dev.updateVisibilityState(v ? 'visible-blurred' : 'visible'); status(); }
function setStereo(v) { st.stereo = v; dev.stereoEnabled = v; dev.ipd = v ? IPD : 0; ui(); }
function setHelp(v) { st.help = v; ui(); }
function reset() {                                 // like holding the Meta button: the page puts its things in front of you again
  st.yaw = 0; st.pitch = GAZE; st.lens = LENS; st.push = 0; dev.position.set(HEAD.x, HEAD.y, HEAD.z); dev.quaternion.set(0, 0, 0, 1); dev.recenter();
}
let panel = null, loading = false;
async function setDevui(v) {
  if (v === st.devui || loading) return;
  if (v && !panel) {
    loading = true;
    try {
      if (!window.IWER_DevUI) await script(DEVUI_URL);
      dev.installDevUI(function DevUI(device) {
        panel = new window.IWER_DevUI.DevUI(device); const draw = panel.render.bind(panel); panel.render = t => { if (st.devui) draw(t); }; return panel;
      });
      panel.devUICanvas.style.zIndex = '3'; panel.devUIContainer.style.zIndex = '5';
      if (dev.activeSession) dev.canvasContainer.append(panel.devUICanvas, panel.devUIContainer);
    } catch (e) { say(e.message); return; } finally { loading = false; }
    if (!st.session) v = false;
  }
  if (!panel) return;
  release(); freshHands(); st.devui = v;
  for (const s of SIDES) for (const b of ['trigger', 'squeeze', 'thumbstick', ...(s === 'left' ? ['x-button', 'y-button'] : ['a-button', 'b-button'])]) if (dev.controllers[s].getButtonValue(b)) dev.controllers[s].updateButtonValue(b, 0);
  for (const n of [panel.devUICanvas, panel.devUIContainer]) n.style.display = v ? '' : 'none';
  if (!v) {                                        // carry on from where the panel left the head
    const { x, y, z, w } = dev.quaternion; st.yaw = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); st.pitch = Math.asin(clamp(2 * (w * x - y * z), -1, 1));
    st.hand = dev.primaryInputMode === 'hand'; for (const s of SIDES) H[s].kind = st.hand ? 'hand' : 'controller';
  }
  dev.controlMode = v ? 'manual' : 'programmatic'; if (st.stereo) dev.ipd = IPD; ui();
}

// ---------- the start card, the help, and the bar -----------------------------------------
const css = el('style'); css.textContent = `
.emu, .emu * { box-sizing: border-box; } .emu[hidden], .emu [hidden] { display: none !important; }
.emu { position: fixed; z-index: 1200; font: 15px/1.4 GXRoboto, Roboto, system-ui, sans-serif; color: #e6e6e6; user-select: none; }
.emu button { font: 500 14px/1 GXRoboto, Roboto, system-ui, sans-serif; color: inherit; background: none; border: 0; border-radius: 6px; cursor: pointer; }
.emu button:focus-visible { outline: 2px solid #2dd4bf; outline-offset: 2px; }
.emu-card { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(1000px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto; padding: 26px 28px;
  background: #2a2d34f5; border: 1px solid #3b3f47; border-radius: 12px; box-shadow: 0 18px 60px #0008; }
.emu-card h2 { margin: 0 0 4px; font-size: 22px; font-weight: 600; } .emu-card p { margin: 0 0 18px; color: #a0a4ab; }
.emu-card .go { display: block; width: 100%; padding: 17px; margin-bottom: 20px; font-size: 18px; color: #fff; background: #148f8a; border-radius: 8px; }
.emu-card .go:hover { background: #17a29c; } .emu-card .go:disabled { background: #3b3f47; color: #a0a4ab; cursor: default; }
.emu-keys { columns: 2; column-gap: 30px; font-size: 13.5px; } .emu-keys section { break-inside: avoid; margin-bottom: 14px; }
.emu-keys h3 { margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid #3b3f47; font-size: 12.5px; font-weight: 600; color: #f3ead7; }
.emu-keys p { display: grid; grid-template-columns: 104px 1fr; gap: 10px; align-items: baseline; margin: 0; padding: 2px 0; color: #c9ccd1; }
.emu-keys .k { display: flex; flex-wrap: wrap; gap: 3px; }
.emu-keys kbd { padding: 1px 6px; min-width: 21px; text-align: center; font: 500 12.5px/1.45 GXRoboto, Roboto, system-ui, sans-serif; color: #f3ead7; background: #1d1f24; border: 1px solid #4a4f59; border-radius: 4px; white-space: nowrap; }
.emu-keys kbd.lit { color: #fff; background: #148f8a; border-color: #2dd4bf; }
.emu-help { left: 16px; bottom: 16px; width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 90px); overflow: hidden; padding: 14px 18px 2px; background: #2a2d34f0; border: 1px solid #3b3f47; border-radius: 12px; pointer-events: none; }
.emu-help .emu-keys { font-size: 12.5px; } .emu-help .emu-keys section { margin-bottom: 10px; } .emu-help .emu-keys p { padding: 1px 0; }
@media (max-height: 800px) { .emu-help { width: min(1120px, calc(100vw - 32px)); } .emu-help .emu-keys { columns: 3; } }
.emu-now { left: 16px; bottom: 16px; padding: 8px 13px; font-size: 13.5px; background: #2c3136; border-left: 3px solid #2dd4bf; border-radius: 6px; pointer-events: none; }
.emu-now.warn { border-color: #e07a5f; }
.emu-bar { left: 50%; top: 12px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 5px; background: #2c3136; border-radius: 9px; box-shadow: 0 4px 18px #0007; transition: opacity .25s; white-space: nowrap; }
.emu-bar.away { opacity: 0; pointer-events: none; }
.emu-bar span { padding: 0 10px; font-size: 13px; color: #f3ead7; } .emu-bar button { padding: 9px 11px; font-size: 13px; }
.emu-bar button:hover { background: #ffffff1a; } .emu-bar button.on { background: #148f8a; color: #fff; } .emu-bar kbd { margin-left: 6px; font: inherit; color: #a0a4ab; } .emu-bar .on kbd { color: #fff; }
.emu-start #start, .emu-start #enter, .emu-start .bar { display: none !important; }
[data-webxr_runtime] { cursor: crosshair; }`;
const lit = new Set(), caps = [];                   // the codes that are down, and every key drawn on a card
/** The key card for what the hands hold now. Built again when that changes. */
function keys() {
  const bare = st.hand, box = el('div', 'emu-keys');
  for (const [title, rows] of CARD) {
    const part = el('section', '', '', el('h3', '', title));
    for (const [ks, text, hand] of rows) {
      const words = bare && hand !== undefined ? hand : text; if (!words) continue; const k = el('span', 'k');
      for (const [name, ...codes] of ks) { const key = el('kbd', '', name); caps.push([key, codes]); k.append(key); } part.append(el('p', '', '', k, el('span', '', words)));
    }
    if (part.childElementCount > 1) box.append(part);
  }
  return box;
}
function light() { for (const [key, codes] of caps) key.classList.toggle('lit', codes.some(c => lit.has(c))); }
const go = el('button', 'go', 'Loading the graph…'); go.type = 'button'; go.disabled = true; go.onclick = start;
const card = el('div', 'emu emu-card', '', el('h2', '', 'Emulated Quest 2'), el('p', '', 'The same page a headset shows, driven with a mouse and a keyboard.'), go);
const help = el('div', 'emu emu-help'), now = el('div', 'emu emu-now');
const note = el('span', '', 'Quest 2');
/** Only what a person could forget: the mouse on the left hand, a hand that reaches, is lost, or sleeps. */
function status() {
  const h = mine(), o = other(), name = x => `${x.side === 'left' ? 'Left' : 'Right'} ${x.kind === 'hand' ? 'hand' : 'controller'}`, says = [], warn = h.lost || st.menu || !!st.warned;
  if (st.side === 'left') says.push(`The mouse has the ${name(h).toLowerCase()} (Tab)`); if (st.near) says.push(st.warned ? 'Out of reach: walk closer with W' : 'Reaching out (N)');
  if (h.lost) says.push(`${name(h)} out of sight`); if (!input(o).connected) says.push(`${name(o)} is away (0)`); if (st.menu) says.push('System menu open (M)');
  now.textContent = says.join('  ·  '); now.classList.toggle('warn', warn); now.hidden = !st.session || !says.length || st.help;
}
function redraw() { caps.length = 0; card.querySelector('.emu-keys')?.remove(); card.append(keys()); help.replaceChildren(keys()); light(); ui(); }
const barButton = (label, key, act) => { const b = el('button', '', label, el('kbd', '', key)); b.type = 'button'; b.onclick = () => { act(); b.blur(); }; return b; };
const tools = {
  hand: barButton('Bare hands', 'F', () => setHands(!st.hand)), side: barButton('Left on the mouse', 'Tab', () => swap()), stereo: barButton('Both eyes', 'V', () => setStereo(!st.stereo)),
  devui: barButton('Developer panel', 'U', () => setDevui(!st.devui)), full: barButton('Full screen', 'Enter', fill), help: barButton('Keys', 'H', () => setHelp(!st.help)),
};
const bar = el('div', 'emu emu-bar', '', note, ...Object.values(tools));
card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Emulated Quest 2');
let away = 0;
function wake(ms) { bar.classList.remove('away'); clearTimeout(away); away = setTimeout(() => { if (bar.matches(':hover')) wake(1500); else bar.classList.add('away'); }, ms); }
function say(text) { note.textContent = text; wake(8000); setTimeout(() => { note.textContent = 'Quest 2'; }, 8000); }
function ui() {
  const live = !!st.session; card.hidden = live; bar.hidden = !live; help.hidden = !live || !st.help; document.documentElement.classList.toggle('emu-start', !live);
  for (const k of ['hand', 'stereo', 'devui', 'help']) tools[k].classList.toggle('on', st[k]); tools.side.classList.toggle('on', st.side === 'left'); status();
  tools.full.hidden = !!document.fullscreenElement;
}
document.addEventListener('fullscreenchange', () => { ui(); if (st.session && !document.fullscreenElement) wake(5000); });
document.head.append(css); document.body.append(card, help, now, bar); redraw();
const watch = setInterval(() => {
  if (!window.__vr?.ready) return; clearInterval(watch); go.disabled = false; go.textContent = 'Step inside, full screen'; go.focus({ preventScroll: true });
}, 150);

window.__emulate = { device: dev, state: st, hands: H, start, setHands, setKind, swap, setNear, setLost: (side, v) => setLost(H[side], v), setAway: (side, v) => setAway(H[side], v), setMenu, setStereo, setHelp, setDevui, reset };
export const emulator = window.__emulate;
