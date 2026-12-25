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
// For other pages depthUnder() finds the depth of what is under the cursor, in this order:
//   window.__vr.aimDepth(ray)   optional, from the page: metres from ray.origin to the first thing hit, or null
//   panels, nodes, links        from the scene and the window.__vr probes
//   none of these               the ray starts beside the eye, where depth does not matter
// Optional too: window.__vr.typeKey(key) returns true when an open search took the key.

const RAD = Math.PI / 180;
const IWER_URL = '/emulator/iwer.min.js', DEVUI_URL = '/emulator/iwer-devui.min.js';
const HEAD = { x: 0, y: 1.6, z: 0 }, IPD = 0.063;
const HAND = [0.25, -0.25, -0.42];     // from the head: right, up, back
const REACH = [HAND, [0.1, -0.22, -0.42], [0.28, -0.14, -0.4], [0, -0.24, -0.42], [0.24, 0, -0.38], [-0.1, -0.22, -0.42], [0.1, -0.1, -0.3], [-0.24, 0, -0.38], [0, 0.2, -0.38], [0.03, -0.05, -0.05]];
const REST = [-0.3, -0.5, -0.05];      // the idle left hand, out of view and pointing down
const LENS = 96, LOW = 62 * RAD, GAZE = -5 * RAD;        // a screen is wider than an eye's view, and people look slightly down
const DEPTH = 1.5;                     // what the ray crosses the cursor at when there is nothing under it
const MAX_PIXELS = 3.7e6;              // 2560 x 1440. A 5K screen does not need more.
const HELP = [
  ['Mouse', 'aim the right controller'],
  ['Left button', 'trigger: press, or hold and drag'],
  ['Right button or Shift', 'grip: move the graph'],
  ['Space', 'both hands grip: move out to enlarge'],
  ['Wheel', 'thumbstick'],
  ['Z / X', 'B button (undo) / A button (back)'],
  ['W A S D, Q E', 'walk, down and up'],
  ['Arrows or Alt + drag', 'look around'],
  ['R', 'back to the start position'],
  ['F', 'hand tracking: the left button pinches'],
  ['V', 'picture for both eyes'],
  ['- / =', 'wider or narrower lens'],
  ['U', 'emulator developer panel'],
  ['Enter', 'full screen again'],
  ['H', 'show or hide these keys'],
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
  hand: false, stereo: false, lens: LENS, help: false, devui: false,
  keys: new Set(), looking: false, held: -1, depth: DEPTH, wheel: [0, 0], last: 0, ms: 0,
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
const trigger = new Button(), grip = new Button(), both = new Button(), aKey = new Button(), bKey = new Button();
const all = [trigger, grip, both, aKey, bKey];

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
let hand = [...HAND], goal = HAND;
const BESIDE = [[0.012, -0.012, 0], [0, 0, 0]];   // last resort: from the eye itself nothing can be in the way
/** Sets the depth and the hand so that a press lands on what the eye sees under the cursor. */
function aimHand(head, q, dir, dt, now) {
  const vr = window.__vr, eye = new THREE.Vector3(head.x, head.y, head.z), way = new THREE.Vector3(...turn(q, dir)), seen = vr.target(new THREE.Ray(eye.clone(), way));
  st.depth = seen.far > 0 ? Math.max(0.1, seen.far) : DEPTH; st.held = seen.node; st.want = seen.key;
  const to = eye.clone().addScaledVector(way, st.depth), k = Math.min(1, st.depth / 0.8);
  const same = o => { const from = new THREE.Vector3(...turn(q, o.map(v => v * k))).add(eye); return vr.target(new THREE.Ray(from, to.clone().sub(from).normalize())).key === seen.key; };
  const next = [HAND, goal, ...REACH, ...BESIDE].find(same) || BESIDE[1], jump = now || BESIDE.includes(next) || BESIDE.includes(goal); goal = next;
  const e = jump ? 1 : 1 - Math.exp(-dt * 22); hand = hand.map((v, i) => v + (goal[i] - v) * e);
  if (!same(hand)) hand = [...goal];                // something is in the way halfway there
}
function moveHand(head, q, dt) {
  if (st.held < 0) goal = HAND; else if (!clear(head, q, goal, st.held)) goal = REACH.find(o => clear(head, q, o, st.held)) || goal;
  const k = 1 - Math.exp(-dt * 22); hand = hand.map((v, i) => v + (goal[i] - v) * k);
}
const settled = () => Math.hypot(...hand.map((v, i) => v - goal[i])) < 0.01;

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
function tick(session) {
  if (st.session !== session) return;
  session.requestAnimationFrame(() => tick(session));
  const now = performance.now(), dt = Math.min(0.1, (now - st.last) / 1000); st.last = now; st.frames++; fitCanvas();
  if (st.devui) return;                            // the developer panel moves the device itself
  move(dt);
  const head = dev.position, q = headQuat(), cursor = trigger.waiting || [st.x, st.y], dir = eyeRay(cursor);
  if (THREE) {
    const pressed = trigger.on || grip.on || both.on;
    if (both.queue.length && !both.on) { goal = HAND; hand = [...HAND]; }   // two hands start from their own sides
    else if (!pressed && window.__vr?.target) { st.blind = false; aimHand(head, q, dir, dt, !!trigger.waiting); }
    else if (!pressed) {
      const hit = depthUnder(head, turn(q, dir)); st.blind = !hit; st.depth = hit?.depth ?? DEPTH; st.held = hit?.node ?? -1; moveHand(head, q, dt);
    } else if (trigger.on && st.held >= 0 && st.held < window.__vr.S.nodes.length) {   // the wheel can pull a held node closer
      const p = window.__vr.world(st.held); st.depth = clamp(Math.hypot(p.x - head.x, p.y - head.y, p.z - head.z), 0.25, 6);
    }
  }
  const inputs = st.hand ? dev.hands : dev.controllers, place = st.blind ? [0.012, -0.012, 0] : hand;
  const lag = st.hand ? 130 : 0;                   // a page may use where a hand pointed 100 ms before it pinched
  const t = trigger.step(lag, settled()), g = grip.step(0), two = both.step(0);
  if (two || both.queue.length) {                  // mirrored, each on its own side: outward enlarges from either half of the screen
    const out = st.stereo ? Math.abs(cursor[0] < 0 ? cursor[0] * 2 + 1 : cursor[0] * 2 - 1) : Math.abs(cursor[0]), at = x => eyeRay([st.stereo ? (x + 1) / 2 : x, cursor[1]]);
    hold(inputs.right, head, q, HAND, at(out), DEPTH); hold(inputs.left, head, q, [-HAND[0], HAND[1], HAND[2]], at(-out), DEPTH);
  } else hold(inputs.right, head, q, place, dir, st.depth);
  if (two || both.queue.length) { /* both are placed */ }
  else hold(inputs.left, head, [0, Math.sin(st.yaw / 2), 0, Math.cos(st.yaw / 2)], REST, [-0.35, -0.9, -0.25], 1.6);
  if (st.hand) { dev.hands.right.updatePinchValue(t || two); dev.hands.left.updatePinchValue(two); }
  else {
    const { right, left } = dev.controllers;
    right.updateButtonValue('trigger', t); right.updateButtonValue('squeeze', g || two); left.updateButtonValue('squeeze', two);
    right.updateButtonValue('a-button', aKey.step(0)); right.updateButtonValue('b-button', bKey.step(0));
    right.updateAxes('thumbstick', stick(0, dt), stick(1, dt));
  }
  st.ms = st.ms * 0.95 + (performance.now() - now) * 0.05;
}
function release() { all.forEach(b => b.drop()); st.keys.clear(); st.wheel = [0, 0]; st.looking = false; }

// Any way into VR goes through here, so any button of the page also fills the screen.
const fill = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); };
const request = navigator.xr.requestSession.bind(navigator.xr);
navigator.xr.requestSession = async (mode, options) => {
  if (mode !== 'inline') fill();                   // before any await: the press that allows it expires
  const session = await request(mode, options); if (mode === 'inline') return session;
  all.forEach(b => Object.assign(b, new Button())); st.session = session; st.last = performance.now(); st.frames = 0;
  session.addEventListener('end', () => {
    st.session = null; release(); setDevui(false); setHelp(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); ui();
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
on('mousedown', e => {
  if (!inView(e)) return; e.preventDefault();
  if (e.altKey || e.button === 1) { st.looking = true; return; }
  const at = [st.x, st.y] = cursorOf(e); if (e.button === 0) trigger.set(true, at); else if (e.button === 2 && !st.hand) grip.set(true, at);
});
on('mouseup', e => { st.looking = false; if (e.button === 0) trigger.set(false); if (e.button === 2 && !st.keys.has('Shift')) grip.set(false); });
on('contextmenu', e => { if (st.session) e.preventDefault(); });
on('wheel', e => {
  if (!inView(e)) return; e.preventDefault(); const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : e.ctrlKey ? 6 : 1;
  [e.deltaX, e.deltaY].forEach((d, i) => { if (st.wheel[i] * d < 0) st.wheel[i] = 0; st.wheel[i] = clamp(st.wheel[i] + d * k / 900, -1.2, 1.2); });
});
addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

// ---------- keyboard -------------------------------------------------------------------
const HOLD = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const TAP = {
  KeyF: () => setHands(!st.hand), KeyV: () => setStereo(!st.stereo), KeyU: () => setDevui(!st.devui), KeyH: () => setHelp(!st.help), KeyR: () => reset(),
  Minus: () => { st.lens = Math.min(120, st.lens + 6); }, Equal: () => { st.lens = Math.max(54, st.lens - 6); }, Enter: fill, Escape: () => setHelp(false),
};
on('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.target.closest?.('input, textarea, select')) return;
  if (!st.session) { if (e.code === 'Enter' && !card.hidden && !go.disabled) { e.preventDefault(); start(); } return; }
  if (window.__vr?.finderOpen?.() && window.__vr.typeKey?.(e.key)) { e.preventDefault(); e.stopPropagation(); return; }
  if (st.devui && e.code !== 'KeyU') return;       // the panel has its own keys
  const c = e.code;
  if (HOLD.has(c)) st.keys.add(c);
  else if (e.key === 'Shift') { st.keys.add('Shift'); if (!e.repeat && !st.hand) grip.set(true); }
  else if (c === 'Space') { if (!e.repeat) both.set(true); }
  else if (c === 'KeyZ' || c === 'KeyX') { if (!e.repeat) (c === 'KeyZ' ? bKey : aKey).set(true); }
  else if (TAP[c]) { if (!e.repeat) TAP[c](); }
  else if (e.key !== 'Alt') return;
  e.preventDefault(); e.stopPropagation();
});
on('keyup', e => {
  st.keys.delete(e.code); if (e.key === 'Shift') { st.keys.delete('Shift'); grip.set(false); }
  if (e.code === 'Space') both.set(false); if (e.code === 'KeyZ') bKey.set(false); if (e.code === 'KeyX') aKey.set(false);
});

// ---------- modes ----------------------------------------------------------------------
function setHands(v) {
  if (v === st.hand) return; all.forEach(b => Object.assign(b, new Button())); st.wheel = [0, 0];
  for (const s of ['left', 'right']) {             // nothing stays pressed on the side that goes away
    if (st.hand) dev.hands[s].updatePinchValue(0); else for (const b of ['trigger', 'squeeze']) dev.controllers[s].updateButtonValue(b, 0);
  }
  st.hand = v; dev.primaryInputMode = v ? 'hand' : 'controller'; ui(); wake(3000);
}
function setStereo(v) { st.stereo = v; dev.stereoEnabled = v; dev.ipd = v ? IPD : 0; ui(); }
function setHelp(v) { st.help = v; ui(); }
function reset() {                                 // like holding the Meta button: the page puts its things in front of you again
  st.yaw = 0; st.pitch = GAZE; st.lens = LENS; dev.position.set(HEAD.x, HEAD.y, HEAD.z); dev.quaternion.set(0, 0, 0, 1); dev.recenter();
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
  release(); all.forEach(b => Object.assign(b, new Button())); st.devui = v;
  for (const c of Object.values(dev.controllers)) for (const b of ['trigger', 'squeeze', 'a-button', 'b-button']) if (c.getButtonValue(b)) c.updateButtonValue(b, 0);
  for (const n of [panel.devUICanvas, panel.devUIContainer]) n.style.display = v ? '' : 'none';
  if (!v) {                                        // carry on from where the panel left the head
    const { x, y, z, w } = dev.quaternion; st.yaw = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); st.pitch = Math.asin(clamp(2 * (w * x - y * z), -1, 1));
    st.hand = dev.primaryInputMode === 'hand';
  }
  dev.controlMode = v ? 'manual' : 'programmatic'; if (st.stereo) dev.ipd = IPD; ui();
}

// ---------- the start card, the help, and the bar -----------------------------------------
const css = el('style'); css.textContent = `
.emu, .emu * { box-sizing: border-box; } .emu[hidden], .emu [hidden] { display: none !important; }
.emu { position: fixed; z-index: 1200; font: 15px/1.4 GXRoboto, Roboto, system-ui, sans-serif; color: #e6e6e6; user-select: none; }
.emu button { font: 500 14px/1 GXRoboto, Roboto, system-ui, sans-serif; color: inherit; background: none; border: 0; border-radius: 6px; cursor: pointer; }
.emu button:focus-visible { outline: 2px solid #2dd4bf; outline-offset: 2px; }
.emu-card { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(640px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto; padding: 26px 28px;
  background: #2a2d34f5; border: 1px solid #3b3f47; border-radius: 12px; box-shadow: 0 18px 60px #0008; }
.emu-card h2 { margin: 0 0 4px; font-size: 22px; font-weight: 600; } .emu-card p { margin: 0 0 18px; color: #a0a4ab; }
.emu-card .go { display: block; width: 100%; padding: 17px; margin-bottom: 20px; font-size: 18px; color: #fff; background: #148f8a; border-radius: 8px; }
.emu-card .go:hover { background: #17a29c; } .emu-card .go:disabled { background: #3b3f47; color: #a0a4ab; cursor: default; }
.emu-keys { display: grid; grid-template-columns: auto 1fr; gap: 7px 16px; margin: 0; font-size: 14px; }
.emu-keys dt { justify-self: start; padding: 1px 8px; color: #f3ead7; background: #1d1f24; border: 1px solid #3b3f47; border-radius: 5px; white-space: nowrap; }
.emu-keys dd { margin: 0; padding-top: 2px; color: #c9ccd1; }
.emu-help { left: 24px; bottom: 24px; padding: 18px 20px; background: #2a2d34f0; border: 1px solid #3b3f47; border-radius: 12px; pointer-events: none; }
.emu-bar { left: 50%; top: 12px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 5px; background: #2c3136; border-radius: 9px; box-shadow: 0 4px 18px #0007; transition: opacity .25s; white-space: nowrap; }
.emu-bar.away { opacity: 0; pointer-events: none; }
.emu-bar span { padding: 0 10px; font-size: 13px; color: #f3ead7; } .emu-bar button { padding: 9px 11px; font-size: 13px; }
.emu-bar button:hover { background: #ffffff1a; } .emu-bar button.on { background: #148f8a; color: #fff; } .emu-bar kbd { margin-left: 6px; font: inherit; color: #a0a4ab; } .emu-bar .on kbd { color: #fff; }
.emu-start #start, .emu-start #enter, .emu-start .bar { display: none !important; }
[data-webxr_runtime] { cursor: crosshair; }`;
const keys = () => el('dl', 'emu-keys', '', ...HELP.flatMap(([k, d]) => [el('dt', '', k), el('dd', '', d)]));
const go = el('button', 'go', 'Loading the graph…'); go.type = 'button'; go.disabled = true; go.onclick = start;
const card = el('div', 'emu emu-card', '', el('h2', '', 'Emulated Quest 2'), el('p', '', 'The same page a headset shows, driven with a mouse and a keyboard.'), go, keys());
const help = el('div', 'emu emu-help', '', keys());
const note = el('span', '', 'Quest 2');
const barButton = (label, key, act) => { const b = el('button', '', label, el('kbd', '', key)); b.type = 'button'; b.onclick = () => { act(); b.blur(); }; return b; };
const tools = {
  hand: barButton('Hands', 'F', () => setHands(!st.hand)), stereo: barButton('Both eyes', 'V', () => setStereo(!st.stereo)),
  devui: barButton('Developer panel', 'U', () => setDevui(!st.devui)), full: barButton('Full screen', 'Enter', fill), help: barButton('Keys', 'H', () => setHelp(!st.help)),
};
const bar = el('div', 'emu emu-bar', '', note, ...Object.values(tools));
card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Emulated Quest 2');
let away = 0;
function wake(ms) { bar.classList.remove('away'); clearTimeout(away); away = setTimeout(() => { if (bar.matches(':hover')) wake(1500); else bar.classList.add('away'); }, ms); }
function say(text) { note.textContent = text; wake(8000); setTimeout(() => { note.textContent = 'Quest 2'; }, 8000); }
function ui() {
  const live = !!st.session; card.hidden = live; bar.hidden = !live; help.hidden = !live || !st.help; document.documentElement.classList.toggle('emu-start', !live);
  for (const k of ['hand', 'stereo', 'devui', 'help']) tools[k].classList.toggle('on', st[k]);
  tools.full.hidden = !!document.fullscreenElement;
}
document.addEventListener('fullscreenchange', () => { ui(); if (st.session && !document.fullscreenElement) wake(5000); });
document.head.append(css); document.body.append(card, help, bar); ui();
const watch = setInterval(() => {
  if (!window.__vr?.ready) return; clearInterval(watch); go.disabled = false; go.textContent = 'Step inside, full screen'; go.focus({ preventScroll: true });
}, 150);

window.__emulate = { device: dev, state: st, start, setHands, setStereo, setHelp, setDevui, reset };
export const emulator = window.__emulate;
