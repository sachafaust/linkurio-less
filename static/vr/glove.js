// What the wearer has on the arm: a dark cuff with a small lit readout, always there, and the menu that unfolds out of it when the wrist
// is turned: dark glass in a thin rim, six small lit models of the layouts, keys that go down, sockets for the kept nodes. It only
// draws. When the menu is open, where it stands and what a press does stay with carry.js, ui.js and panels/wrist.js.
//
//   const glove = createGlove({ scene, theme, icons, reduceMotion: () => prefs.reduceMotion, tick: id => cue('target'), opened: () => ..., ready: tex => renderer.initTexture(tex) });
//   glove.update(state, pose, dt)   each frame, after carry.frame() and with the hands of this frame
//   glove.setTheme(theme), glove.dispose(), glove.parts() (what a clean screenshot leaves out), glove.state() (for tests)
//   glove.pick(ray, out), glove.touch(point, out)   the zone that a ray or a fingertip is over, for a page without ui.js
//
// pose = { at, back, along, hand, face }: carry.pose as it is. at: the wrist. back: out of the back of the hand. along: to the fingers.
// face: null for a bare hand. A bare hand also gets a plate on its back; with a controller the cuff sits on the arm behind it.
// state, one object that is written again each frame:
//   seen    the hand that wears it is tracked          on     the menu is open (watch.state.on)
//   at, eye where the menu hangs and what it faces: the two arguments of ui.hang('wrist', at, eye)
//   head    the eyes of the wearer now. The menu may hold still and go on facing where they were; the readout turns to where they are
//   hot     id of the zone that the other ray is on, or null      tip   the other index fingertip [x, y, z], or null      down   a press is on
//   hint    true until the wearer has opened it once: the readout then says how, in turns with what it shows
//   board   what there is to read. Give a NEW object when something in it changes, and the same one otherwise: it is compared by
//           identity, so a frame in which nothing changes costs no memory.
// board = { w, h, zones: [{ id, x, y, w, h }]             degrees from the top left, as in panels/_kit.js
//   place, connected, busy, count: '164', unit: 'nodes' (one word: it stands on the readout), selected: '3' or null, note: right end of the head line, any length
//   looks: [{ id, label, on, working, off }], keys: [{ label, icon, on, off }], path: { label, icon, on, off }
//   pockets: [null or { label, color, icon, letter, here, chosen }], holding, target, replaces, power: null or { label, icon, tools: [{ id, label, icon, on, off }] } }
//
// The zones of ui.js ARE the parts of the glove: a zone `layout/<id>` becomes a model, `key/<i>`, `path`, `power/<id>` a key, `pocket/<i>` a
// socket, `exit` the large way out, each exactly where the zone is. So the panel 'wrist' stays, unseen, as what a ray, a trigger and a
// finger meet, and this file draws on the same curve. To wire it in:
//   1. createGlove() after createCarry(). In the frame loop, after carry.frame(): fill `state`, glove.update(state, carry.pose, dt).
//      carry.frame() reads the pose only for the hand that wears it; seen = hands.wrist(id, carry.pose) came back true. Give false for a moment's
//      loss as well: the glove itself waits a little before the cuff goes.
//   2. glove.cover(ui.panel('wrist')) once the panel is there, and each frame if that is easier: it stops painting, and keeps its zones.
//   3. board: { ...boardOf(ui.panel('wrist'), face, { looks: ids of the six, row: are there kept nodes, tools: ids }), place, count, ... } made in refreshUi(), which runs when something has
//      changed. looks and the rest say what the panel will hold when it opens. Call glove.prepare(boardPlan(face, ...)) once for each face.
//   4. hot: hands.slot(other).hit when it is on the panel 'wrist', its .control. tip: hands.joint(other, 'index-finger-tip', v).
//   5. ...glove.parts() to the list of what photograph() hides. setTheme where the wheel gets its theme.
//   6. WATCH.gap in wrist.js from 0.04 to 0.075, so that the menu stands clear of the cuff.
// tests/vr_powers/glove.py does all this from outside, against the panel as it was. For each eye: one draw call for the cuff, three for the menu.
import * as THREE from 'three';
import { FONT, fit, inkOn, wrap } from './panels/_kit.js';

const DEG = Math.PI / 180, U = 36, R = 0.5, M = R * DEG, FRONT = 33, WORN = 43.2, PARTS = 18; // pixels in a degree; the sheet is bent round eyes half a metre away, M metres for a degree there; drawn over the panels, and with the hands
const OPEN_S = 0.15, HOLD = 0.3, REACH = 0.32, NEAR = 0.05, LIFT = 1.05, CALM = 0.3, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); // seconds; how long the cuff outlives a hand that is lost; the longest arm between cuff and menu, metres; a fingertip counts from here; degrees that a model rises; seconds
/** The looks of what is worn. The glass is dark in both themes: it is a lit instrument, not a page. */
export const LOOK = {
  dark: { shell: '#30363d', edge: '#59636d', deep: '#14171b' }, light: { shell: '#5b656f', edge: '#8a949e', deep: '#22272d' },
  glass: '#0e1216', plate: '#1b2026', cap: '#2a3037', line: '#39424b', ink: '#f3ead7', muted: '#a3abb3', pale: '#7f8a94', teal: '#2dd4bf', dim: '#c3dbe1', warn: '#e98a68', stop: '#c9523a',
};

// ---------- without three: the plan, the fold, the level of the readout ------------------------------
/** Where everything stands on the menu when nobody else says so. face: 'menu', 'pockets' (a node waits for one) or 'power'. */
export function boardPlan(face, { looks = [], row = true, tools = [] } = {}) {
  const w = 24, pad = 0.9, inner = w - 2 * pad, gap = 0.5, zones = [], put = (id, x, y, zw, zh) => zones.push({ id, x, y, w: zw, h: zh }), cell = (i, n) => { const cw = (inner - gap * (n - 1)) / n; return [pad + i * (cw + gap), cw]; };
  if (face === 'pockets') { for (let i = 0; i < 3; i++) { const [x, cw] = cell(i, 3); put(`pocket/${i}`, x, 3, cw, 6.6); } return { w, h: 10.6, zones }; }
  if (face === 'power') { put('exit', pad, 3.1, inner, 7.2); tools.forEach((id, i) => { const [x, cw] = cell(i, tools.length); put(`power/${id}`, x, 11, cw, 4.8); }); return { w, h: tools.length ? 16.8 : 11.3, zones }; }
  looks.forEach((id, i) => { const [x, cw] = cell(i % 3, 3); put(`layout/${id}`, x, 3.1 + Math.floor(i / 3) * 6.4, cw, 6); }); for (let i = 0; i < 4; i++) { const [x, cw] = cell(i, 4); put(`key/${i}`, x, 16.2, cw, 4.8); if (row) put(i < 3 ? `pocket/${i}` : 'path', x, 21.6, cw, 4.4); }
  return { w, h: row ? 26.9 : 21.9, zones };
}
/** The same plan but for the rounding of pixels and the gaps that a zone may reach over: it needs no other shapes. */
export const samePlan = (a, b, slack = 0.3) => { const near = (p, q) => Math.abs(p - q) < slack; return near(a.w, b.w) && near(a.h, b.h) && a.zones.length === b.zones.length && a.zones.every((z, i) => { const q = b.zones[i]; return z.id === q.id && near(z.x, q.x) && near(z.y, q.y) && near(z.w, q.w) && near(z.h, q.h); }); };
/** The plan as the panel of ui.js has it: its size and its zones in degrees. While it is away it has none, and boardPlan(face, more) stands in, so that all is built before the wrist is turned. */
export function boardOf(panel, face = 'menu', more = {}) {
  const plan = boardPlan(face, more); if (!panel?.list || !panel.visible) return plan; const got = { w: panel.pw / U, h: panel.ph / U, zones: (panel.list.zones || []).filter(z => z.id !== 'back').map(z => ({ id: z.id, x: z.x / U, y: z.y / U, w: z.w / U, h: z.h / U })) };
  return samePlan(plan, got, 0.6) ? plan : got; // zones that reach over the gaps between them are the same parts. Taken as they are, each opening would build and paint all of it again
}
/** One step of the fold, 0 closed to 1 open. still: no motion, it is there or it is not. */
export const unfold = (k, on, dt, still) => (still ? (on ? 1 : 0) : on ? Math.min(1, k + dt / OPEN_S) : Math.max(0, k - dt / OPEN_S));
/** The readout stays level, whatever way the arm lies: its turn follows the up of the eyes, a = atan2(x, y) on its plane. It lets a small sway pass, so the numbers do not swim. */
export function level(a, goal, soft) { const off = Math.atan2(Math.sin(goal - a), Math.cos(goal - a)), free = 5 * DEG; return Math.abs(off) <= free ? a : a + (off - Math.sign(off) * free) * soft; }
/** The zone at a place of the menu, in degrees from its top left. */
export const zoneAt = (zones, x, y) => { for (const z of zones) if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z; return null; };

// ---------- solids: one mesh for all that is hard or lit, so that it is one draw call ----------------
const VERT = `attribute vec3 tone; attribute vec3 mid; attribute vec3 part; uniform vec4 P[${PARTS}]; uniform vec3 T[${PARTS}]; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vT; varying vec3 vG;
void main() { int k = int(part.x + 0.5); vec4 s = P[k]; float c = cos(s.z * part.z), n = sin(s.z * part.z); vec3 q = position - mid, m = normal; q *= mix(1.0, s.y, part.z);
q = vec3(q.x * c + q.z * n, q.y, q.z * c - q.x * n); m = vec3(m.x * c + m.z * n, m.y, m.z * c - m.x * n); float far = clamp(0.8 + q.z * 18.0, 0.58, 1.0); q += mid; q.z += s.x * part.z;
#ifdef BEND
float a = q.x / ${R.toFixed(3)}, u = ${R.toFixed(3)} - q.z, ca = cos(a), sa = sin(a); q = vec3(sa * u, q.y, ${R.toFixed(3)} - ca * u); m = vec3(m.x * ca - m.z * sa, m.y, m.x * sa + m.z * ca);
#endif
vec4 w = modelViewMatrix * vec4(q, 1.0); vV = -w.xyz; vN = normalMatrix * m; vC = tone; vT = T[k]; vG = vec3(part.y, s.w, far); gl_Position = projectionMatrix * w; }`;
const FRAG = `uniform sampler2D map; uniform float turn; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying vec3 vT; varying vec3 vG;
void main() { vec3 v = normalize(vV), n = normalize(vN); float e = dot(n, v); if (e < 0.0) { n = -n; e = -e; } vec3 l = normalize(vec3(-0.35, 0.8, 0.55)); float d = max(dot(n, l), 0.0), s = pow(max(dot(n, normalize(l + v)), 0.0), 36.0);
vec3 hard = vC * (0.34 + 0.2 * n.y + 0.95 * d) + vec3(0.9, 0.95, 1.0) * (0.16 * s + 0.05 * pow(1.0 - e, 3.0)); 
#ifdef LENS
float a = cos(turn), b = sin(turn); vec2 o = vC.xy - 0.5; vec3 face = texture2D(map, vec2(o.x * a - o.y * b, o.x * b + o.y * a) + 0.5).rgb; if (vG.x > 1.5) { gl_FragColor = vec4(face + 0.05 * s, 1.0); } else
#endif
{ vec3 lit = vC * vT * vG.y * vG.z * (0.42 + 0.68 * e) + vec3(0.12 * vG.y * s); gl_FragColor = vec4(mix(hard, lit, vG.x), 1.0); }
#include <colorspace_fragment>
}`;
// What is printed: the glass, and on the same picture the tops of the keys, which ride up and down with them.
const PRINT_V = `attribute vec3 part; uniform vec4 P[${PARTS}]; varying vec2 vUv; varying float vL;
void main() { vec4 s = P[int(part.x + 0.5)]; vec3 q = position; q.z += s.x * part.z; float a = q.x / ${R.toFixed(3)}, u = ${R.toFixed(3)} - q.z; q = vec3(sin(a) * u, q.y, ${R.toFixed(3)} - cos(a) * u); vUv = uv; vL = mix(1.0, s.w, part.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0); }`;
const PRINT_F = `uniform sampler2D map; varying vec2 vUv; varying float vL; void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb * vL, c.a);
#include <colorspace_fragment>
}`;

class Solid {
  constructor(k = 1) { this.k = k; this.pos = []; this.nor = []; this.tone = []; this.mid = []; this.part = []; this.c = new THREE.Color(); this.at = [0, 0, 0]; this.now = [0, 0, 0]; }
  /** What comes next: its color, which part it belongs to, how much it glows, and whether it moves with the part, about `mid`. */
  use(color, { part = 0, glow = 0, rides = 0, mid = this.at } = {}) { this.c.set(color); this.now = [part, glow, rides]; this.at = mid; return this; }
  v(p, n) { const { k } = this; this.pos.push(p[0] * k, p[1] * k, p[2] * k); this.nor.push(n[0], n[1], n[2]); this.tone.push(this.c.r, this.c.g, this.c.b); this.mid.push(this.at[0] * k, this.at[1] * k, this.at[2] * k); this.part.push(...this.now); }
  /** The round glass of the readout, on the same mesh as the rest. Its place in the picture travels where a color would. */
  lens(loop, n) { const N = loop.length, uv = i => [0.5 + Math.sin(i / N * TAU) / 2, 0.5 + Math.cos(i / N * TAU) / 2, 0], mid = loop.reduce((a, p) => a.map((x, k) => x + p[k] / N), [0, 0, 0]); this.now = [0, 2, 0]; for (let i = 0; i < N; i++) for (const [p, t] of [[mid, [0.5, 0.5, 0]], [loop[i], uv(i)], [loop[(i + 1) % N], uv(i + 1)]]) { this.c.fromArray(t); this.v(p, n); } return this; }
  /** Loops of points, each joined to the next. smooth: round about, with the edges between two loops kept. */
  loft(loops, smooth = false) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => { const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...q) || 1; return q.map(x => x / l); }, n = loops[0].length;
    for (let j = 0; j + 1 < loops.length; j++) { const A = loops[j], B = loops[j + 1]; for (let i = 0; i < n; i++) { const e = (i + 1) % n, face = i_ => cross(sub(A[(i_ + 1) % n], A[(i_ - 1 + n) % n]), sub(B[i_], A[i_])), flat = smooth ? null : cross(sub(A[e], A[i]), sub(B[i], A[i])), a = flat || face(i), b = flat || face(e); this.v(A[i], a); this.v(A[e], b); this.v(B[e], b); this.v(A[i], a); this.v(B[e], b); this.v(B[i], a); } } return this;
  }
  /** Fills a loop, seen from +z of its own (or the way n points). */
  lid(loop, n = [0, 0, 1]) { const c = loop.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map(x => x / loop.length); loop.forEach((p, i) => { this.v(c, n); this.v(p, n); this.v(loop[(i + 1) % loop.length], n); }); return this; }
  geo(g, turn = q => q) { const f = g.index ? g.toNonIndexed() : g, p = f.attributes.position, n = f.attributes.normal; for (let i = 0; i < p.count; i++) this.v(turn([p.getX(i), p.getY(i), p.getZ(i)]), turn([n.getX(i), n.getY(i), n.getZ(i)], true)); return this; }
  ball(at, r) { const p = BALL.attributes.position; for (let i = 0; i < p.count; i++) { const n = [p.getX(i), p.getY(i), p.getZ(i)]; this.v([at[0] + n[0] * r, at[1] + n[1] * r, at[2] + n[2] * r], n); } return this; }
  /** A thin bar with three sides. */
  bar(a, b, r = 0.05) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, z = d.map(x => x / l), h = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = [h[1] * z[2] - h[2] * z[1], h[2] * z[0] - h[0] * z[2], h[0] * z[1] - h[1] * z[0]], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], ring = p => [0, 1, 2].map(i => { const t = i * 2.0944, c = Math.cos(t) * r, s = Math.sin(t) * r; return [0, 1, 2].map(k => p[k] + x[k] * c + y[k] * s); }); return this.loft([ring(a), ring(b)], true); }
  /** A thin round wire through points that close. */
  wire(points, r = 0.04) { points.forEach((p, i) => this.bar(p, points[(i + 1) % points.length], r)); return this; }
  done() { const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', this.pos], ['normal', this.nor], ['tone', this.tone], ['mid', this.mid], ['part', this.part]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g; }
}
const BALL = new THREE.IcosahedronGeometry(1, 1), TAU = Math.PI * 2;
/** A rectangle with cut corners at height z, drawn in by d. Its long sides have points on the way, so that it can be bent. */
function frameLoop(cx, cy, w, h, cut, z, d = 0, n = 10) { const x = w / 2 - d, y = h / 2 - d, c = Math.max(0.01, cut - d * 0.586), out = []; for (let i = 0; i <= n; i++) out.push([cx - x + c + (2 * (x - c) * i) / n, cy + y, z]); out.push([cx + x, cy + y - c, z], [cx + x, cy - y + c, z]); for (let i = n; i >= 0; i--) out.push([cx - x + c + (2 * (x - c) * i) / n, cy - y, z]); out.push([cx - x, cy - y + c, z], [cx - x, cy + y - c, z]); return out; }
const circle = (cx, cy, r, z, n = 28) => Array.from({ length: n }, (_, i) => [cx + Math.sin(i / n * TAU) * r, cy + Math.cos(i / n * TAU) * r, z]);

// ---------- the models of the layouts: 5 degrees wide and 3.4 high, about their middle ---------------
const tilt = (list, a) => list.map(([x, y, z]) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]), ringOf = (n, r, y = 0, at = 0, flat = 1) => Array.from({ length: n }, (_, i) => [Math.cos(at + i / n * TAU) * r, y, Math.sin(at + i / n * TAU) * r * flat]);
/** Each gives { dots: [[x, y, z, size, color]], bars: [[a, b]], wires: [[points]], plates: [[four corners]] }. Colors: 0 as the part, 1 cream, 2 warm, 3 cool. */
export const MODELS = {
  wall() { const A = 0.42, plates = []; for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) { const a = Math.PI * (1.02 + 0.96 * i / 6), b = 0.16, y = r ? -0.62 : 0.42, q = s => [Math.cos(a + s * b) * 2.15, 0, Math.sin(a + s * b) * 1.7]; plates.push(tilt([[q(-1)[0], y, q(-1)[2]], [q(1)[0], y, q(1)[2]], [q(1)[0], y + 0.84, q(1)[2]], [q(-1)[0], y + 0.84, q(-1)[2]]], A)); } return { dots: [[...tilt([[0, 0.1, 0.5]], A)[0], 0.33, 1], [...tilt([[0, -0.45, 0.5]], A)[0], 0.42, 1]], bars: [], wires: [], plates }; },
  sphere() { const n = 13, dots = Array.from({ length: n }, (_, i) => { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996 + 0.9; return [Math.cos(a) * r * 1.62, y * 1.62, Math.sin(a) * r * 1.62, i === 5 ? 0.34 : 0.25, i === 5 ? 1 : 0]; }), T = (q, a = 0.35) => tilt(q, a); return { dots, bars: [], wires: [T(ringOf(28, 1.56)), T(ringOf(28, 1.56), 1.92)], plates: [], core: 1.5 }; },
  layers() { const A = 0.42, dots = [], plates = []; [1.2, 0, -1.2].forEach((y, k) => { plates.push(tilt([[-2.1, y, 0.85], [2.1, y, 0.85], [2.1, y, -0.85], [-2.1, y, -0.85]], A)); for (let i = 0; i < 4; i++) dots.push([...tilt([[-1.35 + i * 0.9, y + 0.24, i % 2 ? 0.35 : -0.3]], A)[0], 0.28, k === 0 && i === 1 ? 1 : 0]); }); return { dots, bars: [], wires: [], plates, thin: true }; },
  force() { const at = [[0, 0.1, 0.3], [-1.55, 0.85, -0.3], [0.75, 1.35, -0.4], [1.95, 0.35, 0.3], [1.25, -1.1, -0.2], [-0.55, -1.25, 0.4], [-1.95, -0.6, 0.2], [-0.5, 1.3, 0.5], [0.95, 0.15, -0.9]]; return { dots: at.map((p, i) => [...p, i ? 0.25 : 0.4, i ? 0 : 1]), bars: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 7], [1, 6], [5, 6], [3, 4], [2, 8], [3, 8], [1, 7]].map(([a, b]) => [at[a], at[b]]), wires: [], plates: [] }; },
  radial() { const A = 0.72, a = tilt(ringOf(5, 1.15, 0, 0.3), A), b = tilt(ringOf(9, 2.2, 0, 0.1), A); return { dots: [[0, 0, 0, 0.5, 1], ...a.map(p => [...p, 0.28, 0]), ...b.map(p => [...p, 0.25, 0])], bars: a.map(p => [[0, 0, 0], p]), wires: [tilt(ringOf(24, 1.15), A), tilt(ringOf(30, 2.2), A)], plates: [] }; }, // rings that lie, seen from above, so that nobody takes it for the ball
  hierarchical() { const A = 0.22, top = tilt([[0, 1.45, 0]], A)[0], two = tilt([[-1.35, 0.2, 0.1], [0, 0.2, -0.5], [1.35, 0.2, 0.1]], A), low = tilt([[-2.05, -1.2, 0.3], [-1.05, -1.2, -0.3], [-0.42, -1.2, 0.3], [0.42, -1.2, -0.5], [1.05, -1.2, 0.3], [2.05, -1.2, -0.1]], A); return { dots: [[...top, 0.4, 1], ...two.map(p => [...p, 0.29, 0]), ...low.map(p => [...p, 0.24, 0])], bars: [...two.map(p => [top, p]), ...low.map((p, i) => [two[Math.floor(i / 2)], p])], wires: [], plates: [] }; },
  families() { const dots = [], wires = [], bars = []; [[-1.45, 0.6, 0, 0], [1.45, 0.75, -0.2, 2], [0.1, -0.85, 0.4, 3]].forEach(([x, y, z, c]) => { wires.push(tilt(ringOf(18, 1.02, 0, 0), 0.95).map(p => [p[0] + x, p[1] + y, p[2] + z])); dots.push([x, y, z, 0.36, c]); for (const p of tilt(ringOf(5, 0.68, 0, 0.3), 0.95)) { const q = [p[0] + x, p[1] + y, p[2] + z]; dots.push([...q, 0.25, c]); bars.push([[x, y, z], q]); } }); return { dots, bars, wires, plates: [] }; },
};
const MODEL = 1.1, DEEP = 0.68, TONES = ['#ffffff', '#fff3dc', '#ffc27a', '#a9c8ff'];
function model(s, id, cx, cy, part) {
  const m = (MODELS[id] || MODELS.force)(), mid = [cx, cy, 1.15], to = p => [p[0] * MODEL + mid[0], p[1] * MODEL + mid[1], p[2] * DEEP + mid[2]], on = (color, glow = 1) => s.use(color, { part, glow, rides: 1, mid }); // flatter than it is wide, or it would stand far out of the glass
  if (m.core) { on('#3f7078'); const p = BALL.attributes.position; for (let i = 0; i < p.count; i++) { const n = [p.getX(i), p.getY(i), p.getZ(i)]; s.v([mid[0] + n[0] * m.core * MODEL, mid[1] + n[1] * m.core * MODEL, mid[2] + n[2] * m.core * DEEP], n); } }; on('#a9bfc5'); for (const [a, b] of m.bars) s.bar(to(a), to(b), 0.055); for (const w of m.wires) s.wire(w.map(to), 0.035);
  for (const p of m.plates) { const q = p.map(to), t = m.thin ? 0.05 : 0.04; on(m.thin ? '#4f7f86' : '#b5c9cc'); const back = q.map(([x, y, z]) => [x, y - (m.thin ? t * 2 : 0), z - (m.thin ? 0 : t)]); s.loft([back, q]).lid(q, m.thin ? [0, 0.6, 0.8] : [0, 0, 1]); }
  for (const [x, y, z, r, c] of m.dots) on(TONES[c]).ball(to([x, y, z]), r * 1.3);
}

// ---------- what is worn. Metres: x across the hand, y out of its back, z up the arm ----------------
const SIDE = 0.026, TOP = 0.041, AT_Z = 0.013, WEDGE = 24 * DEG, WS = Math.sin(WEDGE), WC = Math.cos(WEDGE); // half the readout, how high it stands over the bones, where on the wrist, and how far it leans towards the wearer, who mostly sees it from behind
const lean = ([x, y, z]) => { const a = y - TOP + 0.006, b = z - AT_Z; return [x, TOP - 0.006 + a * WC - b * WS, AT_Z + a * WS + b * WC]; }; // about the middle of its foot
function cuff(C, bare) {
  const s = new Solid(), oval = (rx, ry, z, y = 0) => Array.from({ length: 40 }, (_, i) => { const a = i / 40 * TAU; return [Math.sin(a) * rx, y + Math.cos(a) * ry, z]; }), band = (z0, z1, rx, ry, color, o) => s.use(color, o).loft([oval(rx - 0.003, ry - 0.003, z0), oval(rx - 0.001, ry - 0.001, z0), oval(rx, ry, z0 + 0.002), oval(rx, ry, z1 - 0.002), oval(rx - 0.001, ry - 0.001, z1), oval(rx - 0.003, ry - 0.003, z1)], true);
  band(0.006, 0.025, 0.0365, 0.0285, C.shell); band(0.024, 0.031, 0.0352, 0.0272, '#ffffff', { part: 1, glow: 1 }); band(0.03, 0.052, 0.0365, 0.0285, C.shell); s.use(C.deep).loft([oval(0.0318, 0.0238, 0.006), oval(0.0318, 0.0238, 0.0555)], true).lid(oval(0.0325, 0.0245, 0.05), [0, 0.3, 0.95]); // no arm is drawn in it, so it is closed behind: an open pipe is not worn by anybody
  band(0.0515, 0.056, 0.0378, 0.0298, C.edge);
  for (const x of [-1, 1]) s.use(C.edge).geo(new THREE.BoxGeometry(0.005, 0.014, 0.034), ([a, b, c], n) => (n ? [a, b, c] : [a + x * 0.0365, b + 0.004, c + 0.029])); // the two clasps
  const up = (l, y) => l.map(([a, b]) => lean([a, y, AT_Z - b])), sq = (half, d) => frameLoop(0, 0, half * 2, half * 2, 0.017, 0, d, 1), ring = (r, y) => up(circle(0, 0, r, 0, 40), y); // the box of the readout
  s.use(C.shell).loft([up(sq(SIDE + 0.007, 0), 0.02), up(sq(SIDE + 0.007, 0), TOP - 0.005)]); s.use(C.edge).loft([up(sq(SIDE + 0.007, 0), TOP - 0.005), up(sq(SIDE + 0.007, 0.0025), TOP - 0.003)]).lid(up(sq(SIDE + 0.007, 0.0025), TOP - 0.003), [0, WC, WS]);
  s.use(C.shell).loft([ring(SIDE + 0.004, TOP - 0.003), ring(SIDE + 0.0036, TOP)], true); s.use(C.edge).loft([ring(SIDE + 0.0036, TOP), ring(SIDE + 0.0014, TOP + 0.0012), ring(SIDE, TOP - 0.0006)], true); s.lens(ring(SIDE + 0.0004, TOP - 0.0004), [0, WC, WS]); // the round rim, and the glass in it
  if (bare) { const wide = [[0.0215, 0.0215, -0.012], [0.0235, 0.022, -0.032], [0.025, 0.02, -0.052], [0.019, 0.0175, -0.066]]; for (let i = 0; i + 1 < wide.length; i++) { const [a, ya, za] = wide[i], [b, yb, zb] = wide[i + 1], q = (w, y, z, d) => [[-w - 0.003, y - 0.008, z], [-w, y, z], [-w * 0.35, y + 0.003, z], [w * 0.35, y + 0.003, z], [w, y, z], [w + 0.003, y - 0.008, z]].slice(d, 6); s.use(i === 1 ? C.shell : C.edge).loft([q(a, ya, za, 0), q(b, yb, zb + 0.0015, 0)]); } s.use('#ffffff', { part: 1, glow: 1 }).geo(new THREE.BoxGeometry(0.0035, 0.002, 0.03), ([a, b, c], n) => (n ? [a, b, c] : [a, b + 0.0245, c - 0.036])); } // plates on the back of the hand, with a lit line that points to the menu
  return s.done();
}

// ---------- the menu -----------------------------------------------------------------------
const kindOf = id => (id.startsWith('layout/') ? 'look' : id.startsWith('pocket/') ? 'pocket' : id === 'exit' ? 'exit' : 'key');
/** The solids and the printed sheet for one plan. parts: which part a zone is. */
function build(board, C) {
  const s = new Solid(M), { w, h } = board, X = x => x - w / 2, Y = y => h / 2 - y, parts = new Map(), P = { pos: [], uv: [], part: [], idx: [] };
  const sheet = (x, y, sw, sh, z, nx, part, rides) => { const o = P.pos.length / 3; for (let i = 0; i <= nx; i++) for (const e of [0, 1]) { const a = x + sw * i / nx, b = y + sh * e; P.pos.push(X(a) * M, Y(b) * M, z * M); P.uv.push(a / w, 1 - b / h); P.part.push(part, 0, rides); } for (let i = 0; i < nx; i++) { const k = o + i * 2; P.idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } };
  const disc = (cx, cy, r, z, part) => { const o = P.pos.length / 3, n = 32; for (const [x, y] of [[cx, cy], ...circle(cx, cy, r, z, n)]) { P.pos.push(x * M, y * M, z * M); P.uv.push((x + w / 2) / w, (y + h / 2) / h); P.part.push(part, 0, 1); } for (let i = 0; i < n; i++) P.idx.push(o, o + 1 + (i + 1) % n, o + 1 + i); };
  sheet(0, 0, w, h, 0, 24, 0, 0); const loop = (d, z) => frameLoop(0, 0, w, h, 1.5, z, d, 24);
  s.use(C.edge).loft([loop(0.1, 0.02), loop(0.02, 0.35), loop(0.12, 0.62)]); s.use(C.shell).loft([loop(0.12, 0.62), loop(0.36, 0.62), loop(0.5, 0.05)]); // the rim
  s.use('#ffffff', { part: 1, glow: 1 }); for (const e of [-1, 1]) s.geo(new THREE.BoxGeometry(2.6, 0.16, 0.12), ([a, b, c], n) => (n ? [a, b, c] : [a + e * 4.2, b - h / 2 + 0.24, c + 0.62])); s.use(C.edge).geo(new THREE.CylinderGeometry(0.42, 0.42, 5, 12), ([a, b, c], n) => (n ? [b, a, c] : [b, a - h / 2 + 0.1, c + 0.2])); // two lamps and the other half of the hinge
  board.zones.forEach((z, i) => {
    const part = i + 2, kind = kindOf(z.id), cx = X(z.x + z.w / 2), cy = Y(z.y + z.h / 2); if (part >= PARTS) return; parts.set(z.id, part);
    if (kind === 'look') { const y = Y(z.y + 2.35); model(s, z.id.slice(7), cx, y, part); const ring = (r, q) => ringOf(30, r).map(p => [cx + p[0], y - 1.98 + p[2] * 0.2, 0.5 + p[2] * 0.35 + q]); s.use(C.shell).loft([ring(2.0, -0.3), ring(2.0, 0), ring(1.75, 0.04)], true); s.use('#ffffff', { part, glow: 1 }).loft([ring(1.75, 0.05), ring(1.58, 0.05)], true); return; } // the model, and the lit stand under it
    if (kind === 'pocket') { const r = Math.min(z.h * 0.31, 2.1), y = cy + z.h * 0.13, mid = [cx, y, 0.2]; s.use(C.edge).loft([circle(cx, y, r + 0.42, 0.02), circle(cx, y, r + 0.36, 0.42), circle(cx, y, r + 0.16, 0.42)], true); s.use('#ffffff', { part, glow: 1 }).loft([circle(cx, y, r + 0.16, 0.4), circle(cx, y, r + 0.02, 0.3)], true); s.use(C.edge, { part, rides: 1, mid }).loft([circle(cx, y, r * 0.98, 0.05), circle(cx, y, r * 0.98, 0.28)], true); s.use('#07090b').lid(circle(cx, y, r + 0.2, 0.04)); disc(cx, y, r, 0.28, part); return; } // the dark floor hides the same picture on the glass, which would show beside the lid when it comes out
    const high = kind === 'exit' ? 0.75 : 0.5, cut = kind === 'exit' ? 0.9 : 0.55, d = 0.16; s.use(kind === 'exit' ? '#7c2f20' : C.shell, { part, rides: 1, mid: [cx, cy, 0] }).loft([frameLoop(cx, cy, z.w - d, z.h - d, cut, -0.6, 0, 6), frameLoop(cx, cy, z.w - d, z.h - d, cut, high - 0.14, 0, 6)]); s.use(kind === 'exit' ? '#ef8a70' : C.edge, { part, rides: 1, mid: [cx, cy, 0] }).loft([frameLoop(cx, cy, z.w - d, z.h - d, cut, high - 0.14, 0, 6), frameLoop(cx, cy, z.w - d, z.h - d, cut, high, 0.14, 6)]);
    sheet(z.x + d / 2 + 0.12, z.y + d / 2 + 0.12, z.w - d - 0.24, z.h - d - 0.24, high - 0.01, Math.ceil(z.w / 2), part, 1);
  });
  const print = new THREE.BufferGeometry(); print.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3)); print.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2)); print.setAttribute('part', new THREE.Float32BufferAttribute(P.part, 3)); print.setIndex(P.idx); return { solid: s.done(), print, parts };
}

// ---------- the glove -------------------------------------------------------------------------
export function createGlove({ scene, theme = 'dark', icons = {}, reduceMotion = () => false, tick = () => {}, opened = () => {}, ready = () => {} }) {
  let C = LOOK[theme] || LOOK.dark, board = null, shape = null, parts = new Map(), rows = [], k = 0, wasOn = false, seen = false, bare = null, turned = 0, clock = 0, hintAt = 0, hintOn = false, lost = 1e3, hot = null, sheetKey = '', stale = -1, uploads = 0, builds = 0, openedOnce = false;
  const values = () => ({ P: { value: Array.from({ length: PARTS }, () => new THREE.Vector4(0, 1, 0, 1)) }, T: { value: Array.from({ length: PARTS }, () => new THREE.Color('#ffffff')) } }), menuV = values(), wornV = values(), goalP = Array.from({ length: PARTS }, () => new THREE.Vector4(0, 1, 0, 1));
  const surface = () => { const c = document.createElement('canvas'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.minFilter = THREE.LinearMipmapLinearFilter; return { c, g: c.getContext('2d'), tex }; }, sheet = surface(), face = surface(); face.c.width = face.c.height = 256;
  const solid = (uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, defines, side: THREE.DoubleSide, transparent: true });
  const add = (parent, geo, mat, order, name) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.frustumCulled = false; m.raycast = () => {}; m.name = name; parent.add(m); return m; };
  const worn = new THREE.Group(), menu = new THREE.Group(); worn.name = 'glove-cuff'; menu.name = 'glove-menu'; worn.visible = menu.visible = false; worn.matrixAutoUpdate = menu.matrixAutoUpdate = false; scene.add(worn, menu);
  const shells = [cuff(C, false), cuff(C, true)], dial = { map: { value: face.tex }, turn: { value: 0 } }, body = add(worn, shells[0], solid({ ...wornV, ...dial }, { LENS: 1 }), WORN, 'cuff');
  // The glass writes its depth over whatever was there, so that the models stand in front of it and in front of each other, and nothing of the graph comes through.
  const glass = add(menu, new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: PRINT_V, fragmentShader: PRINT_F, uniforms: { P: menuV.P, map: { value: sheet.tex } }, transparent: true, depthFunc: THREE.AlwaysDepth }), FRONT, 'glass'), solids = add(menu, new THREE.BufferGeometry(), solid(menuV, { BEND: 1 }), FRONT + 0.1, 'solids');
  const arm = add(scene, armGeometry(), solid(wornV), FRONT + 0.2, 'arm'); arm.matrixAutoUpdate = false; arm.visible = false;
  function armGeometry() { const s = new Solid(); for (const x of [-0.5, 0.5]) s.use('#ffffff', { part: 1, glow: 1 }).loft([[0, 0.02], [1, 0.02]].map(([y, r]) => [[x - r, y, 0], [x, y, 0.0009], [x + r, y, 0], [x, y, -0.0009]])); s.use('#7c8a92', { part: 1, glow: 1 }).loft([0, 1].map(y => [[-0.03, y, 0], [0, y, 0.0006], [0.03, y, 0], [0, y, -0.0006]])); return s.done(); }

  // ----- pictures -----
  const paths = new Map(), g = sheet.g, px = v => v * U;
  function icon(q, name, x, y, size, color) { const d = icons[name]; if (!d) return false; let p = paths.get(name); if (!p) paths.set(name, p = new Path2D(d)); q.save(); q.translate(x, y); q.scale(size / 24, size / 24); q.translate(-12, -12); q.fillStyle = color; q.fill(p); q.restore(); return true; }
  function text(q, s, x, y, size, color, { weight = 500, align = 'center', most = 1e4 } = {}) { const n = Math.round(size); q.font = `${weight} ${n}px ${FONT}`; q.fillStyle = color; q.textAlign = align; q.textBaseline = 'middle'; q.fillText(fit(s, most, n, weight), x, y + n * 0.04); }
  /** Smaller when it is too wide, down to `least`, and only then cut. */
  function snug(q, t, x, y, size, least, color, o) { const wide = n => { q.font = `${o.weight || 500} ${Math.round(n)}px ${FONT}`; return q.measureText(t).width; }; while (size > least && wide(size) > o.most) size--; text(q, t, x, y, Math.max(size, least), color, o); }
  function outline(q, x, y, w, h, c) { q.beginPath(); q.moveTo(x + c, y); q.lineTo(x + w - c, y); q.lineTo(x + w, y + c); q.lineTo(x + w, y + h - c); q.lineTo(x + w - c, y + h); q.lineTo(x + c, y + h); q.lineTo(x, y + h - c); q.lineTo(x, y + c); q.closePath(); }
  function medal(q, p, x, y, r) { const color = p.here === false ? '#565c67' : p.color; q.beginPath(); q.arc(x, y, r, 0, TAU); q.fillStyle = LOOK.ink; q.fill(); q.beginPath(); q.arc(x, y, r * 0.9, 0, TAU); q.fillStyle = color; q.fill(); if (!icon(q, p.icon, x, y, r * 1.15, inkOn(color))) text(q, p.letter || '', x, y, r, inkOn(color), { weight: 600 }); }
  /** The glass, all words on it, and the tops of the keys. */
  function paintSheet() {
    const b = board, W = Math.round(px(b.w)), H = Math.round(px(b.h)); if (sheet.c.width !== W || sheet.c.height !== H) { sheet.c.width = W; sheet.c.height = H; sheet.tex.dispose(); } g.clearRect(0, 0, W, H); outline(g, px(0.12), px(0.12), W - px(0.24), H - px(0.24), px(1.45)); g.save(); g.clip();
    const fill = g.createLinearGradient(0, 0, W * 0.35, H); fill.addColorStop(0, '#182027fc'); fill.addColorStop(0.45, LOOK.glass + 'fc'); fill.addColorStop(1, '#0b0e11fd'); g.fillStyle = fill; g.fillRect(0, 0, W, H); g.fillStyle = '#ffffff07'; g.beginPath(); g.moveTo(W * 0.52, 0); g.lineTo(W * 0.78, 0); g.lineTo(W * 0.3, H); g.lineTo(W * 0.04, H); g.fill(); // light on the glass
    const first = b.zones.find(z => kindOf(z.id) === 'key'); if (first && !b.power) { g.fillStyle = LOOK.plate; g.fillRect(0, px(first.y - 0.35), W, H); g.fillStyle = '#00000066'; g.fillRect(0, px(first.y - 0.35), W, 3); g.fillStyle = '#ffffff14'; g.fillRect(0, px(first.y - 0.35) + 3, W, 2); } // the keys stand in metal under the glass
    const bad = b.connected === false; if (b.power) { icon(g, b.power.icon, px(2.1), px(1.9), px(1.9), LOOK.teal); text(g, b.power.label, px(3.5), px(1.9), px(1.6), LOOK.ink, { weight: 600, align: 'left', most: W - px(5) }); }
    else if (b.holding) text(g, 'Keep it in a pocket', W / 2, px(1.85), px(1.6), LOOK.ink, { weight: 600, most: W - px(4) });
    else { const note = bad ? 'Not connected' : b.busy || b.note || `${b.count} ${b.unit}`; g.font = `600 ${Math.round(px(1.5))}px ${FONT}`; const name = Math.min(g.measureText(b.place).width, W * 0.5), room = W - px(3.8) - name; snug(g, note, W - px(1.5), px(1.85), px(1.2), px(1.05), bad ? LOOK.warn : b.busy ? LOOK.teal : LOOK.muted, { align: 'right', most: room }); text(g, b.place, px(1.5), px(1.85), px(1.5), LOOK.ink, { weight: 600, align: 'left', most: name + 1 }); }
    for (const z of b.zones) {
      const kind = kindOf(z.id), id = z.id.slice(z.id.indexOf('/') + 1), cx = px(z.x + z.w / 2), x = px(z.x), y = px(z.y), w = px(z.w), h = px(z.h);
      if (kind === 'look') { const q = b.looks?.find(s => s.id === id) || {}; if (q.on) { const glow = g.createRadialGradient(cx, y + px(3.9), 0, cx, y + px(3.2), px(3.9)); glow.addColorStop(0, '#2dd4bf4d'); glow.addColorStop(1, '#2dd4bf00'); g.fillStyle = glow; g.fillRect(x, y - px(0.6), w, h + px(0.6)); } snug(g, q.working ? `${q.label} …` : q.label || '', cx, y + px(5.4), px(1.36), px(1.12), q.off ? LOOK.pale : q.on ? '#ffffff' : LOOK.ink, { weight: q.on ? 700 : 500, most: w - px(0.3) }); }
      else if (kind === 'exit') { g.fillStyle = LOOK.stop; g.fillRect(x, y, w, h); const shine = g.createLinearGradient(0, y, 0, y + h); shine.addColorStop(0, '#ffffff26'); shine.addColorStop(0.5, '#ffffff00'); g.fillStyle = shine; g.fillRect(x, y, w, h); g.font = `700 ${Math.round(px(3))}px ${FONT}`; const tw = g.measureText('Exit').width, l = cx - (tw + px(3.7)) / 2; icon(g, 'Close', l + px(1.5), y + px(2.85), px(3.6), '#ffffff'); text(g, 'Exit', l + px(3.7), y + px(2.85), px(3), '#ffffff', { weight: 700, align: 'left' }); text(g, 'Everything goes back', cx, y + px(5.65), px(1.25), '#ffffff', { most: w - px(1) }); }
      else if (kind === 'pocket') { const p = b.pockets?.[+id], r = Math.min(z.h * 0.31, 2.1), cy = px(z.y + z.h * 0.37), lit = b.target === +id; g.beginPath(); g.arc(cx, cy, px(r + 0.5), 0, TAU); g.fillStyle = '#07090b'; g.fill(); if (p) medal(g, p, cx, cy, px(r * 0.97)); else { g.beginPath(); g.arc(cx, cy, px(r), 0, TAU); g.fillStyle = lit ? '#17443f' : '#0b0e11'; g.fill(); if (b.holding) icon(g, 'Plus', cx, cy, px(r * 0.95), lit ? '#ffffff' : LOOK.muted); } const words = lit ? (p && b.replaces ? 'Replace' : 'Let go') : p ? p.label : 'empty'; text(g, words, cx, px(z.y + z.h * (b.holding ? 0.87 : 0.88)), px(1.14), lit ? LOOK.teal : p ? LOOK.ink : LOOK.pale, { most: w - px(0.2) }); }
      else { const q = z.id === 'path' ? b.path || {} : z.id.startsWith('power/') ? b.power?.tools?.find(t => t.id === id) || {} : b.keys?.[+id] || {}, ink = q.off ? LOOK.pale : q.on ? '#ffffff' : LOOK.ink; g.fillStyle = q.on ? '#14706a' : LOOK.cap; g.fillRect(x, y, w, h); const shine = g.createLinearGradient(0, y, 0, y + h); shine.addColorStop(0, '#ffffff16'); shine.addColorStop(0.4, '#ffffff00'); g.fillStyle = shine; g.fillRect(x, y, w, h); const { lines } = wrap(q.label || '', w - px(0.7), Math.round(px(1.18)), 500, 2), two = lines.length > 1, bare = !icons[q.icon]; icon(g, q.icon, cx, y + h * (two ? 0.28 : 0.37), px(two ? 1.8 : 2.2), q.off ? LOOK.pale : q.on ? '#ffffff' : LOOK.teal); lines.forEach((t, i) => text(g, t, cx, y + h * ((two ? 0.6 + i * 0.24 : 0.77) - (bare ? two ? 0.22 : 0.27 : 0)), px(1.18), ink, { most: w - px(0.5) })); }
    } g.restore(); sheet.tex.needsUpdate = true; uploads++; ready(sheet.tex);
  }
  /** The small readout, to be read in passing: one large number, one word for what it counts, and three lights for the pockets. */
  function paintFace() {
    const q = face.g, b = board, S = 256, mid = S / 2, small = (t, y, size, most, color, weight) => snug(q, t, mid, y, size, 32, color, { weight, most }); q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = '#080b0d'; q.fillRect(0, 0, S, S); const glow = q.createRadialGradient(mid, 120, 10, mid, 120, 150), bad = b?.connected === false; glow.addColorStop(0, bad ? '#4a221a' : '#123a37'); glow.addColorStop(1, '#080b0d'); q.fillStyle = glow; q.fillRect(0, 0, S, S); if (!b) { face.tex.needsUpdate = true; return; }
    if (hintOn) { q.strokeStyle = LOOK.teal; q.lineWidth = 13; q.lineCap = 'round'; q.beginPath(); q.arc(mid, 72, 36, 2.6, 6.6); q.stroke(); q.fillStyle = LOOK.teal; q.beginPath(); q.moveTo(mid + 55, 70); q.lineTo(mid + 10, 76); q.lineTo(mid + 39, 109); q.fill(); text(q, 'Turn your', mid, 146, 46, LOOK.ink, { weight: 600 }); text(q, 'wrist', mid, 196, 50, '#ffffff', { weight: 700 }); face.tex.needsUpdate = true; uploads++; return; }
    // Six degrees across at arm's length are about 120 pixels of the headset: nothing under 40 of the 256 here can be read, so it says a number and one word.
    if (bad) { text(q, '!', mid, 72, 100, LOOK.warn, { weight: 700 }); text(q, 'Not', mid, 146, 42, LOOK.ink, { weight: 600 }); text(q, 'connected', mid, 190, 42, LOOK.ink, { weight: 600, most: 208 }); }
    else if (b.power) { icon(q, b.power.icon, mid, 72, 92, LOOK.warn); small(b.power.label, 150, 46, 236, '#ffffff', 600); text(q, 'running', mid, 202, 40, LOOK.warn); }
    else { const picked = b.selected, big = String(picked || b.count); text(q, big, mid, 98, big.length > 5 ? 72 : big.length > 4 ? 88 : 116, picked ? LOOK.teal : '#ffffff', { weight: 700, most: 236 }); small(b.busy || (picked ? 'selected' : b.unit), 174, 42, 216, b.busy ? LOOK.teal : LOOK.ink, 500);
      for (let i = 0; i < 3; i++) { const p = b.pockets?.[i], x = mid + (i - 1) * 42, y = i === 1 ? 226 : 219; q.beginPath(); q.arc(x, y, p ? 15 : 10, 0, TAU); if (p) { q.fillStyle = p.here === false ? '#565c67' : p.color; q.fill(); q.lineWidth = 4; q.strokeStyle = LOOK.ink; } else { q.lineWidth = 3; q.strokeStyle = '#3d4a50'; } q.stroke(); } }
    face.tex.needsUpdate = true; uploads++;
  }

  // ----- what it shows -----
  /** The shapes of a plan, built once. Few plans are ever in use: the menu with and without its pockets, the way out, the pockets alone. */
  let made = []; const drop = r => { r.print.dispose(); r.solid.dispose(); };
  function shapes(b) { let r = made.find(q => samePlan(q.plan, b)); if (!r) { r = build(b, C); r.plan = b; builds++; } made = [r, ...made.filter(q => q !== r)]; for (const q of made.splice(8)) drop(q); return r; }
  function show(next) {
    const was = shape; board = next; shape = shapes(next);
    if (shape !== was) { const r = shape; glass.geometry = r.print; solids.geometry = r.solid; parts = r.parts; rows = [...parts].map(([id, part]) => ({ id, part, kind: kindOf(id), off: false })); hot = null; for (const p of menuV.P.value) p.set(0, 1, 0, 1); }
    const lamp = next.connected === false || next.power ? LOOK.warn : LOOK.teal; wornV.T.value[1].set(lamp); menuV.T.value[1].set(lamp);
    for (const [id, part] of parts) { const kind = kindOf(id), t = menuV.T.value[part], name = id.slice(id.indexOf('/') + 1), at = goalP[part]; at.set(0, 1, 0, 1); // the light and the height of a part that nobody points at
      if (kind === 'look') { const q = next.looks?.find(s => s.id === name) || {}; t.set(q.on ? LOOK.teal : LOOK.dim); at.w = q.off ? 0.22 : q.on ? 1.5 : 1.05; at.y = q.on ? 1.04 : 0.94; } else if (kind === 'pocket') { const p = next.pockets?.[+name], lit = next.target === +name || p?.chosen; t.set(lit ? LOOK.teal : p && p.here !== false ? p.color : LOOK.line); at.w = lit ? 1.5 : p ? 1 : next.holding ? 0.9 : 0.6; at.x = p ? 0.3 : 0; if (next.holding && !lit && !p) t.set(LOOK.dim); } }
    for (const q of rows) q.off = isOff(q.id); const words = theme + JSON.stringify({ ...next, selected: 0 }); if (words !== sheetKey) { sheetKey = words; stale = 0; } paintFace();
  }

  // ----- where it is -----
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), at = new THREE.Vector3(), eye = new THREE.Vector3(), head = new THREE.Vector3(0, 1.6, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), root = new THREE.Vector3(), stand = new THREE.Vector3(), q2 = new THREE.Quaternion(), inv = new THREE.Matrix4(), spot = { zone: null, id: null, x: 0, y: 0, depth: 0, dist: 0 };
  const rise = new THREE.Vector3(), out = new THREE.Vector3(); // the plane of the readout: its up, and what it faces
  function wear(pose, soft) {
    const nowBare = !pose.face; if (nowBare !== bare) { bare = nowBare; body.geometry = shells[bare ? 1 : 0]; } Z.fromArray(pose.along).negate().normalize(); Y.fromArray(pose.back); if (!bare) Y.addScaledVector(v.fromArray(pose.face), 1.3); /* a controller is held with the thumb up, so the back of the hand looks away to the side: there the readout sits on the edge between the two, where the eyes are */ Y.addScaledVector(Z, -Y.dot(Z)); if (Y.lengthSq() < 1e-4) return; Y.normalize(); X.crossVectors(Y, Z); rise.copy(Y).multiplyScalar(WS).addScaledVector(Z, -WC); out.copy(Y).multiplyScalar(WC).addScaledVector(Z, WS);
    at.fromArray(pose.at); if (!bare) at.addScaledVector(Z, 0.012); worn.matrix.makeBasis(X, Y, Z).setPosition(at); worn.matrixWorldNeedsUpdate = true;
    v.copy(head).sub(at).normalize(); w.set(0, 1, 0).addScaledVector(v, -v.y); turned = level(turned, Math.atan2(w.dot(X), w.dot(rise)), soft); dial.turn.value = turned; // the up of the eyes on the plane of the readout
  }
  function place(state) {
    if (state.on) { stand.fromArray(state.at); eye.fromArray(state.eye); } v.subVectors(stand, eye); const l = v.length() || 1e-3, full = l / R; euler.set(Math.asin(clamp(v.y / l, -1, 1)), -Math.atan2(v.x, -v.z), 0); q1.setFromEuler(euler); // as Panel.hang() in ui.js
    const e = 1 - (1 - k) ** 3, tall = clamp(e * 1.5 - 0.5, 0, 1); root.set(0, TOP - 0.006 + 0.0056 * WC, AT_Z + 0.0056 * WS).applyMatrix4(worn.matrix).addScaledVector(X, Math.sin(turned) * (SIDE + 0.004)).addScaledVector(rise, Math.cos(turned) * (SIDE + 0.004)); if (!worn.visible) root.copy(stand); // the edge of the readout that is up now. With no cuff in sight it opens and folds where it hangs
    if (k < 1) { m4.makeBasis(X, rise, out); q0.setFromRotationMatrix(m4).premultiply(q2.setFromAxisAngle(out, -turned)).slerp(q1, clamp(e * 1.4, 0, 1)); v.copy(root).lerp(stand, e); size.set(full * (0.18 + 0.82 * e), full * (0.04 + 0.96 * tall), full * Math.max(0.05, tall)); menu.matrix.compose(v, q0, size); } else menu.matrix.compose(stand, q1, size.setScalar(full)); menu.matrixWorldNeedsUpdate = true; menu.visible = true; if (!worn.visible) { arm.visible = false; return; }
    // Two lines of light from the hinge to the foot of the menu. They go when the arm is dropped while the menu stays.
    v.set(0, -(board.h / 2) * M, 0.002).applyMatrix4(menu.matrix); w.subVectors(v, root); const long = w.length(); arm.visible = worn.visible && long > 0.01 && long < REACH; if (!arm.visible) return; w.divideScalar(long); v.set(1, 0, 0).applyQuaternion(q1); v.addScaledVector(w, -v.dot(w)).normalize(); eye2.crossVectors(v, w); m4.makeBasis(v, w, eye2); m4.scale(size.set(0.03, long, 1)); arm.matrix.copy(m4).setPosition(root); arm.matrixWorldNeedsUpdate = true;
  }
  const eye2 = new THREE.Vector3();

  // ----- pointing -----
  function under(x, y, lift) { spot.x = x / M + board.w / 2; spot.y = board.h / 2 - y / M; spot.depth = lift; spot.zone = zoneAt(board.zones, spot.x, spot.y); spot.id = spot.zone?.id ?? null; return spot; }
  /** What a point in the world is over: { id, depth: metres in front of the glass, x, y }, or null when it is not near. */
  function touch(point, into = spot) { if (!menu.visible || !board) return null; inv.copy(menu.matrix).invert(); v.fromArray(point).applyMatrix4(inv); const u = R - v.z, a = Math.atan2(v.x, u), r = Math.hypot(v.x, u), s = under(a * R, v.y, (R - r) * menu.matrix.getMaxScaleOnAxis()); if (s.x < 0 || s.y < 0 || s.x > board.w || s.y > board.h || Math.abs(s.depth) > NEAR + 0.02) return null; return into === spot ? s : Object.assign(into, s); }
  /** Where a ray { o, d } meets the menu: { id, dist, x, y }, or null. */
  function pick(ray, into = spot) {
    if (!menu.visible || !board) return null; inv.copy(menu.matrix).invert(); v.fromArray(ray.o).applyMatrix4(inv); w.fromArray(ray.o).add(eye2.fromArray(ray.d)).applyMatrix4(inv).sub(v); const oz = v.z - R, a = w.x * w.x + w.z * w.z, b = v.x * w.x + oz * w.z, c = v.x * v.x + oz * oz - R * R, D = b * b - a * c; if (a < 1e-9 || D < 0) return null; const t = (-b + Math.sqrt(D)) / a; if (t <= 0) return null; // the far side of the curve, as in ui.js
    v.addScaledVector(w, t); const s = under(Math.atan2(v.x, R - v.z) * R, v.y, 0); s.dist = t; if (s.x < 0 || s.y < 0 || s.x > board.w || s.y > board.h) return null; return into === spot ? s : Object.assign(into, s);
  }
  function point(state, dt, still) {
    let id = state.hot || null, depth = Infinity; if (state.tip && k === 1) { const s = touch(state.tip); if (s && s.depth < NEAR) { id = s.id; depth = Math.max(0, s.depth); } }
    if (id !== hot) { hot = id; if (id && parts.has(id) && k === 1 && !board.holding) tick(id); /* a pocket has the cue of carry.js */ }
    const P = menuV.P.value, soft = still ? 1 : 1 - Math.exp(-dt * 18); for (let i = 0; i < rows.length; i++) {
      const { id: name, part, kind, off } = rows[i], rest = goalP[part], p = P[part], is = name === hot, up = kind === 'look' ? LIFT : 0.28; let lift = rest.x * M, grow = rest.y, light = rest.w, turn = 0;
      if (is && !off) { lift += up * M; light = kind === 'look' ? Math.max(1.15, rest.w * 1.15) : kind === 'pocket' ? rest.w * 1.25 : 1.35; if (kind === 'look') { grow = 1.2; turn = still ? 0.35 : Math.sin(clock * 1.6) * 0.5; } if (state.down) lift = -0.25 * M; lift = Math.min(lift, Math.max(-0.4 * M, depth - (kind === 'look' ? 2.4 : 0.5) * M)); } // it comes to meet a finger, and gives way before it
      p.x += (lift - p.x) * soft; p.y += (grow - p.y) * soft; p.z += (turn - p.z) * (still ? 1 : 1 - Math.exp(-dt * 7)); p.w += (light - p.w) * soft; }
  }
  const isOff = id => { const i = id.indexOf('/'), name = id.slice(i + 1); if (id === 'path') return !!board.path?.off; if (id.startsWith('key/')) return !!board.keys?.[+name]?.off; if (id.startsWith('layout/')) return !!board.looks?.find(q => q.id === name)?.off; if (id.startsWith('power/')) return !!board.power?.tools?.find(t => t.id === name)?.off; return id.startsWith('pocket/') && !board.holding && !board.pockets?.[+name]; };

  return {
    update(state, pose, dt) {
      clock += dt; const still = !!reduceMotion(); if (state.board && state.board !== board) show(state.board); if (!board) return; if (state.head) head.fromArray(state.head);
      seen = !!state.seen && !!pose; if (seen) { wear(pose, still || lost > HOLD ? 1 : 1 - Math.exp(-dt * 12)); lost = 0; } else lost += dt; worn.visible = lost <= HOLD; // it stays where it was while the tracking drops a few frames, and starts level when the hand comes back
       if (state.on && !wasOn && !openedOnce) { openedOnce = true; opened(); } wasOn = !!state.on; k = unfold(k, wasOn, dt, still);
      if (seen && !state.on) hintAt += dt; const wantHint = !!state.hint && !openedOnce && !state.on && hintAt > 2 && hintAt % 9 > 4 ; if (wantHint !== hintOn) { hintOn = wantHint; paintFace(); } // in turns with what it shows, so that neither is missed
      const breath = state.hint && !openedOnce && !still ? 0.95 + 0.55 * Math.sin(clock * 3) : state.on ? 1.5 : 1.05; wornV.P.value[1].w = breath; menuV.P.value[1].w = 1.3; // half a breath a second
      if (stale >= 0) { stale += dt; if (k > 0 || state.on || stale > CALM) { stale = -1; paintSheet(); } } // while it is folded away the glass is painted once things have come to rest
      if (k === 0) { if (menu.visible) { menu.visible = arm.visible = false; hot = null; } return; } place(state); point(state, dt, still);
    },
    /** Makes a panel of ui.js unseen. Its zones go on catching rays, triggers and fingers, and nothing is painted for it. */
    cover(panel) { if (!panel?.mesh || panel.mesh.material.visible === false) return; panel.mesh.material.visible = false; },
    /** Builds the shapes of a plan ahead, so that no frame waits for them. */
    prepare(plan) { shapes(plan); }, pick, touch, parts: () => [worn, menu, arm],
    setTheme(t) { if (t === theme) return; theme = t; C = LOOK[t] || LOOK.dark; shells.forEach(s => s.dispose()); shells[0] = cuff(C, false); shells[1] = cuff(C, true); body.geometry = shells[bare ? 1 : 0]; const plans = made.map(q => q.plan).reverse(); made.forEach(drop); made = []; shape = null; sheetKey = ''; plans.forEach(shapes); if (board) show(board); },
    dispose() { made.forEach(drop); for (const m of [body, glass, solids, arm]) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); } shells.forEach(s => s.dispose()); for (const s of [sheet, face]) { s.tex.dispose(); s.c.width = s.c.height = 0; } worn.removeFromParent(); menu.removeFromParent(); },
    /** For tests. */
    state: () => ({ worn: worn.visible, open: k, hot, hint: hintOn, turned, uploads, builds, bare, draws: (worn.visible ? 1 : 0) + (menu.visible ? 2 : 0) + (arm.visible ? 1 : 0), tris: (worn.visible ? body.geometry.attributes.position.count / 3 : 0) + (menu.visible ? solids.geometry.attributes.position.count / 3 : 0), parts: Object.fromEntries([...parts].map(([id, p]) => [id, menuV.P.value[p].toArray()])) }),
  };
}
