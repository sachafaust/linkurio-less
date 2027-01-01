// Asset city: every asset is a building, every account a district. It stands before the wearer like a model on a table, and grows until
// they walk its streets. Height: how many links. Colour: the type. Shape: what it is for. Windows: whether it is used. A red light on
// the roof: an open finding. A press goes inside, where nine rooms hold one side of the asset each (_rooms.js) and doors lead on.
// The graph itself is only hidden. Everything stands in the space of the world, and only the city moves, always led by the hand.
import { nearOf } from '../powers.js';
import { drop, effect, glow, short, strips } from './_fx.js';
import { rgb, sign } from './_draw.js';
import { bothHands, handAt } from './_hands.js';
import { isCompute, isFinding, isHolder, isIdentity, owners, today } from './_facts.js';
import { raised } from './_engineer.js';
import { card, createRooms, doorsOf, factsOf, isLock, isPolicy, isStore, openOf, roomsOf, useOf } from './_rooms.js';

const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), is = re => n => [n?.category, ...(n?.labels || [])].filter(Boolean).some(w => re.test(w));
const isNet = is(/(VPC|Vpc|Subnet|SecurityGroup|LoadBalancer\w*|Listener|TargetGroup|NetworkInterface|Ip|IpRange|IpRule|IpPermission\w*|DNS\w*|NameServer|Gateway\w*|Route\w*|Endpoint|Firewall|NetworkAcl|CidrBlock|Distribution|Ingress|Network)$/);
/** What a building is for. half: half its width and depth, in plots of the city. shape: 0 block, 1 round tank, 2 slim tower with eight sides. */
export const KINDS = [{ id: 'identity', half: [0.25, 0.25], shape: 2 }, { id: 'data', half: [0.38, 0.38], shape: 1 }, { id: 'compute', half: [0.34, 0.34], shape: 0 }, { id: 'network', half: [0.44, 0.27], shape: 0 }, { id: 'lock', half: [0.27, 0.27], shape: 2 }, { id: 'other', half: [0.27, 0.27], shape: 0 }];
export const kindOf = n => (isLock(n) ? 4 : isIdentity(n) || isPolicy(n) || isHolder(n) ? 0 : isStore(n) ? 1 : isNet(n) ? 3 : isCompute(n) ? 2 : 5);
export const FLOOR = 0.2, AVENUE = 1.5, LANE = 0.7; // plots: how high a floor is, and how wide the streets are, between districts and inside them
export const floorsOf = links => Math.min(30, Math.round(2 + 1.6 * links ** 0.62));

/** Puts boxes { w, d } next to each other, the largest first, each where the whole stays smallest: `wide` times as wide as deep. Gives { w, d }, and each box gets x and z of its corner. */
export function pack(boxes, gap, wide = 1.3) {
  const l = [...boxes].sort((a, b) => b.w * b.d - a.w * a.d || b.d - a.d); let W = 0, D = 0;
  if (l.length > 150) { const most = Math.max(...l.map(b => b.w), Math.sqrt(l.reduce((s, b) => s + (b.w + gap) * (b.d + gap), 0) * wide)); let x = 0, z = 0, row = 0; for (const b of l.sort((a, b) => b.d - a.d)) { if (x > 0 && x + b.w > most) { x = 0; z += row + gap; row = 0; } b.x = x; b.z = z; x += b.w + gap; row = Math.max(row, b.d); W = Math.max(W, x - gap); } return { w: W, d: z + row }; } // too many to try every corner: rows
  const xs = [0], zs = [0], put = []; for (const b of l) {
    let best = null; for (const z of zs) for (const x of xs) { const w = Math.max(W, x + b.w), d = Math.max(D, z + b.d), size = Math.max(w / wide, d) * 100 + w * d * 0.05 + z * 0.02 + x * 0.01; if (best && size >= best.size || put.some(q => x < q.x + q.w + gap - 1e-6 && q.x < x + b.w + gap - 1e-6 && z < q.z + q.d + gap - 1e-6 && q.z < z + b.d + gap - 1e-6)) continue; best = { size, x, z }; }
    b.x = best.x; b.z = best.z; put.push(b); W = Math.max(W, b.x + b.w); D = Math.max(D, b.z + b.d); if (!xs.includes(b.x + b.w + gap)) xs.push(b.x + b.w + gap); if (!zs.includes(b.z + b.d + gap)) zs.push(b.z + b.d + gap);
  } return { w: W, d: D };
}
/**
 * The plan of the city: { list: [{ i, x, z, kind, floors, district, block }], at: node -> building or -1, districts: [{ name, x, z, w, d, n }],
 * blocks, w, d, weak: node -> its findings }. The middle is 0. owner: as owners() gives it. A finding that is linked to an asset is
 * the red light on that asset and no building of its own.
 */
export function planCity(G, near, owner) {
  const weak = new Map(), by = new Map(), at = new Int32Array(G.nodes.length).fill(-1), list = [];
  G.nodes.forEach((n, i) => {
    if (G.hidden[i] || n.kind === 'hub') return; if (isFinding(n)) { const on = near[i].map(e => e.to).filter(j => !G.hidden[j] && G.nodes[j].kind !== 'hub' && !isFinding(G.nodes[j]) && !isHolder(G.nodes[j])); if (on.length) { for (const j of new Set(on)) { if (!weak.has(j)) weak.set(j, []); weak.get(j).push(i); } return; } }
    const o = owner[i], key = o ? o[0] : ''; if (!by.has(key)) by.set(key, { key, name: o ? o[1] : 'No account known', all: [] }); by.get(key).all.push(i);
  });
  const districts = [...by.values()].map(q => {
    const kinds = new Map(); for (const i of q.all) { const k = kindOf(G.nodes[i]); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(i); } const few = q.all.length <= 9, parts = few ? [q.all] : [...kinds.values()];
    const blocks = parts.flatMap(l => { l.sort((a, b) => (G.nodes[a].category < G.nodes[b].category ? -1 : G.nodes[a].category > G.nodes[b].category ? 1 : 0) || near[b].length - near[a].length || a - b); const out = [], most = 16; for (let k = 0; k < l.length; k += most) out.push(l.slice(k, k + most)); return out; }).map(l => { const cols = Math.ceil(Math.sqrt(l.length)); return { l, cols, w: cols + 0.2, d: Math.ceil(l.length / cols) + 0.2 }; });
    const size = pack(blocks, LANE); return { key: q.key, name: q.name, n: q.all.length, blocks, w: size.w + 0.6, d: size.d + 0.6 };
  }).sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : 1));
  if (!districts.length) return { list, at, districts, blocks: [], w: 1, d: 1, weak }; const all = pack(districts, AVENUE), W = all.w + AVENUE * 1.6, D = all.d + AVENUE * 1.6, blocks = [];
  districts.forEach((q, di) => { q.x += AVENUE * 0.8 - W / 2; q.z += AVENUE * 0.8 - D / 2; for (const b of q.blocks) { const x0 = q.x + 0.3 + b.x, z0 = q.z + 0.3 + b.z, bi = blocks.push({ x: x0, z: z0, w: b.w, d: b.d, district: di }) - 1; b.l.forEach((i, k) => { at[i] = list.length; list.push({ i, x: x0 + 0.6 + k % b.cols, z: z0 + 0.6 + Math.floor(k / b.cols), kind: kindOf(G.nodes[i]), floors: floorsOf(near[i].length), district: di, block: bi }); }); } });
  return { list, at, districts: districts.map(({ key, name, n, x, z, w, d }) => ({ key, name, n, x, z, w, d })), blocks, w: W, d: D, weak };
}
/** What a ray meets, all in plots: { k: building or -1, t, ground }. o, d: arrays, y up. box: numbers, 5 for each building: x, z, half width, half depth, height. keep: the one that was met last is a little larger, so that it does not flicker. */
export function castCity(o, d, box, n, keep = -1, out = { k: -1, t: Infinity, ground: false }) {
  out.k = -1; out.t = Infinity; out.ground = false;
  for (let k = 0; k < n; k++) {
    const q = k * 5, m = k === keep ? 0.12 : 0.03, hx = box[q + 2] + m, hz = box[q + 3] + m; let a = 0, b = out.t;
    if (Math.abs(d[0]) < 1e-9) { if (Math.abs(o[0] - box[q]) > hx) continue; } else { const i = 1 / d[0], c = (box[q] - o[0]) * i, h = Math.abs(hx * i); a = Math.max(a, c - h); b = Math.min(b, c + h); if (a > b) continue; }
    if (Math.abs(d[2]) < 1e-9) { if (Math.abs(o[2] - box[q + 1]) > hz) continue; } else { const i = 1 / d[2], c = (box[q + 1] - o[2]) * i, h = Math.abs(hz * i); a = Math.max(a, c - h); b = Math.min(b, c + h); if (a > b) continue; }
    if (Math.abs(d[1]) < 1e-9) { if (o[1] < 0 || o[1] > box[q + 4]) continue; } else { const i = 1 / d[1], c = (box[q + 4] / 2 - o[1]) * i, h = Math.abs((box[q + 4] / 2 + m) * i); a = Math.max(a, c - h); b = Math.min(b, c + h); if (a > b) continue; }
    if (a > 1e-4 && a < out.t) { out.k = k; out.t = a; }
  }
  if (out.k < 0 && d[1] < -1e-4) { const t = -o[1] / d[1]; if (t > 0) { // beside them on the ground: the next one within reach of a hand that shakes
    out.t = t; out.ground = true; const x = o[0] + d[0] * t, z = o[2] + d[2] * t; let least = 0.22; for (let k = 0; k < n; k++) { const q = k * 5, r = Math.max(Math.abs(x - box[q]) - box[q + 2], Math.abs(z - box[q + 1]) - box[q + 3]); if (r < least) { least = r; out.k = k; } } } } return out;
}

// ---------- how it looks ----------
const NOISE = 'float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';
const HOUSE_VS = `attribute vec3 aAt, aSize, aColor; attribute vec4 aHow; attribute vec2 aSide; uniform float grow, hot; uniform vec3 head; varying vec3 vC, vW, vN; varying vec2 vQ, vMany; varying vec4 vHow; varying float vTop, vHot, vFace, vRound;
void main() { // aHow: use (1 yes, 0 no, .5 not known), a number of its own, floors, when it rises. aSide: along the wall from 0 to 1, and which measure is its width (0 x, 1 z, 2 one of eight sides, 3 all round)
  float up = clamp((grow - aHow.w) * 2.2, 0., 1.); up = up * up * (3. - 2. * up); float wide = aSide.y < 0.5 ? aSize.x : aSide.y < 1.5 ? aSize.z : aSide.y < 2.5 ? aSize.x * 0.414 : aSize.x * 3.14;
  vRound = step(2.5, aSide.y); vFace = vRound > 0.5 ? 0. : floor(dot(normal.xz, vec2(3.1, 9.7)) * 4.); vHot = 1. - step(0.5, abs(float(gl_InstanceID) - hot)); vec3 p = aAt + position * vec3(aSize.x, aSize.y * max(up, 0.001), aSize.z); vTop = step(0.5, normal.y); vMany = vec2(max(1., floor(wide / 0.155 + 0.5)), aHow.z); vQ = vTop > 0.5 ? position.xz * aSize.xz : vec2(aSide.x, position.y); vC = aColor; vHow = aHow; vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
const HOUSE_FS = `uniform float dark, show, far; uniform vec3 head, haze; varying vec3 vC, vW, vN; varying vec2 vQ, vMany; varying vec4 vHow; varying float vTop, vHot, vFace, vRound; ${NOISE}
float box(vec2 f, vec2 a, vec2 b, vec2 w) { vec2 q = smoothstep(a - w, a + w, f) * (1. - smoothstep(b - w, b + w, f)); return q.x * q.y; }
void main() { float d = distance(vW, head); if (d < 0.36 || (show < 1. && noise(gl_FragCoord.xy) > show)) discard; float use = vHow.x, off = 1. - step(0.25, use), sure = step(0.75, use); vec3 grey = vec3(dot(vC, vec3(0.33))), c = mix(vC, grey, off * 0.75);
  float sun = dark > 0.5 ? 0.62 + 0.38 * max(0., dot(vN, normalize(vec3(0.6, 0.5, 0.75)))) : 0.80 + 0.20 * max(0., dot(vN, normalize(vec3(0.45, 0.6, 0.65))));
  vec3 wall = dark > 0.5 ? mix(vec3(0.050, 0.075, 0.115), c, 0.15 + 0.17 * sun - off * 0.08) : mix(vec3(1.), c, 0.15) * sun, trim = dark > 0.5 ? mix(c, vec3(1.), 0.12) * (1. - 0.62 * off) : mix(c, vec3(0.12), 0.12) * (1. - 0.3 * off); vec3 col;
  if (vTop > 0.5) { col = dark > 0.5 ? mix(vec3(0.06, 0.09, 0.13), c, 0.42 - 0.26 * off) : mix(vec3(1.), c, 0.26); }
  else { vec2 g = vec2(vQ.x, vQ.y) * vMany, f = fract(g), w = clamp(fwidth(g), 0.001, 0.5); vec2 id = floor(g); float lit = step(noise(id + vHow.y * 91.7 + vFace), off > 0.5 ? 0. : sure > 0.5 ? 0.88 : 0.50), far_ = smoothstep(0.35, 0.95, max(w.x, w.y)), pane = mix(box(f, vec2(0.24, 0.22), vec2(0.76, 0.74), w * 0.7), 0.27, far_); lit = mix(lit, off > 0.5 ? 0. : sure > 0.5 ? 0.88 : 0.50, far_);
    vec3 glass = dark > 0.5 ? mix(vec3(0.11, 0.145, 0.205), c, 0.06) : mix(vec3(0.93), c, 0.30), shine = dark > 0.5 ? (sure > 0.5 ? mix(c, vec3(1., 0.90, 0.62), 0.62) * 1.12 : mix(c, vec3(1.), 0.10) * 0.92) : (sure > 0.5 ? mix(c, vec3(0.98, 0.72, 0.18), 0.55) : c); col = mix(wall, mix(glass, shine, lit), pane);
    vec2 e = vec2(min(vQ.x, 1. - vQ.x) * vMany.x * 0.155, min(vQ.y, 1. - vQ.y) * vMany.y * 0.2) + vec2(vRound * 9., 0.), ew = fwidth(vQ * vMany * vec2(0.155, 0.2)); float edge = max(1. - smoothstep(0.012, 0.012 + ew.x * 1.4, e.x), 1. - smoothstep(0.014, 0.014 + ew.y * 1.4, e.y)); col = mix(col, trim, edge * (dark > 0.5 ? 0.9 : 0.75)); }
  col = mix(col, dark > 0.5 ? mix(c, vec3(1.), 0.45) : mix(c, vec3(1.), 0.30), vHot * (vTop > 0.5 ? 0.75 : 0.34)); gl_FragColor = vec4(mix(col, haze, smoothstep(far * 0.45, far, d)), 1.); }`;
const FLAT_VS = 'attribute vec4 aRect; attribute vec4 aTint; attribute vec3 aMore; varying vec2 vP; varying vec2 vH; varying vec4 vT; varying vec3 vM; varying vec3 vW; void main() { vH = aRect.zw * 0.5; vP = position.xy * (vH + 0.06) * 2.; vT = aTint; vM = aMore; vec4 w = modelMatrix * vec4(aRect.x + vP.x, 0., aRect.y + vP.y, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; if (aTint.a + aMore.x <= 0.) gl_Position = vec4(2., 2., 2., 1.); }'; // aRect: middle and size. aTint: colour and fill. aMore: border, roundness, lane
const FLAT_FS = `uniform float dark, show, far, time; uniform vec3 head, haze; varying vec2 vP, vH; varying vec4 vT; varying vec3 vM, vW; ${NOISE}
void main() { float away = distance(vW, head); if (show < 1. && noise(gl_FragCoord.xy) > show) discard; vec2 q = abs(vP) - vH + vM.y; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - vM.y, w = max(fwidth(d), 1e-4), body = 1. - smoothstep(-w, w, d), rim = 1. - smoothstep(0.022, 0.022 + w * 1.5, abs(d + 0.022)); float a = vT.a * body; vec3 c = vT.rgb;
  if (vM.z > 0.5) { float along = q.x > q.y ? vP.y * sign(vP.x) : -vP.x * sign(vP.y), f = fract(along * 1.1 - time * 0.35), dash = smoothstep(0.04, 0.08, f) * (1. - smoothstep(0.42, 0.46, f)); a = rim * dash * vM.x; } else { c = mix(c, mix(c, vec3(1.), dark > 0.5 ? 0.25 : 0.), rim); a = max(a, rim * vM.x * body); }
  a *= 1. - smoothstep(far * 0.45, far, away); if (a < 0.004) discard; gl_FragColor = vec4(c, a); }`;
const LAMP_VS = 'attribute vec4 aAt; uniform vec3 head; uniform float grow, time; varying vec2 q; varying float vK; void main() { q = position.xy * 2.; vec4 w = modelMatrix * vec4(aAt.xyz, 1.); float s = length(modelMatrix[0].xyz), r = max(0.30 * s, distance(w.xyz, head) * 0.012); vK = smoothstep(0.8, 1., grow) * (0.72 + 0.28 * sin(time * 3.4 + aAt.w)); vec4 v = viewMatrix * w; v.xy += position.xy * 2. * min(r, 0.9 * s + 0.01); gl_Position = projectionMatrix * v; }';
const LAMP_FS = 'uniform float show; varying vec2 q; varying float vK; void main() { float d = length(q); if (d > 1.) discard; float core = 1. - smoothstep(0.22, 0.30, d), a = max(core, 0.55 * pow(1. - d, 1.7) * vK) * show; gl_FragColor = vec4(mix(vec3(1., 0.20, 0.17), vec3(1., 0.72, 0.66), core * 0.55) * a, a * mix(0.55, 1., core)); }';

/** The three shapes, one unit in each measure, standing on 0. */
function shapes(THREE) {
  const make = (sides, turn, smooth) => { const P = [], N = [], S = [], ix = [], r = smooth ? 0.5 : 0.5 / Math.cos(Math.PI / sides), at = k => { const a = (k + turn) / sides * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; }; for (let k = 0; k < sides; k++) { const a = at(k), b = at(k + 1), m = (k + turn + 0.5) / sides * Math.PI * 2, n = [Math.sin(m), 0, Math.cos(m)], q = P.length / 3; P.push(a[0], 0, a[1], b[0], 0, b[1], b[0], 1, b[1], a[0], 1, a[1]); for (const v of [a, b, b, a]) N.push(...(smooth ? [v[0] / r, 0, v[1] / r] : n)); for (const u of [0, 1, 1, 0]) S.push(smooth ? (k + u) / sides : u, smooth ? 3 : sides === 4 ? Math.abs(n[0]) > 0.5 ? 1 : 0 : 2); ix.push(q, q + 1, q + 2, q, q + 2, q + 3); const t = P.length / 3; P.push(0, 1, 0, a[0], 1, a[1], b[0], 1, b[1]); for (let i = 0; i < 3; i++) { N.push(0, 1, 0); S.push(0, 0); } ix.push(t, t + 1, t + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(ix); return g; };
  return [make(4, 0.5, false), make(16, 0, true), make(8, 0.5, false)];
}

const TABLE = 1.6, NEAR = 0.92, DOWN = 0.03, LEAN = 24 * Math.PI / 180, STREET = 3, MOST = 6, SMOOTH = 13, FLY = 1.15; // metres: how wide the city is at first, how far away its edge, how far its middle is below the eyes, and how much it leans to the wearer, so that the keys at the bottom do not hide it; metres for one plot in the streets and at most; how fast it follows a hand; seconds of a flight
const ARCS = 36, BITS = 20, SIGNS = 6;
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);

export default {
  name: 'city', label: 'Asset city', icon: 'SkillCity', line: 'Fly through assets as buildings.', rooms: ['graph'],
  how: { controller: 'Point at a building and pull the trigger to go inside. Drag moves the city, the stick makes it grow.', hand: 'Point at a building and pinch to go inside. Pinch and drag moves the city, both hands make it grow.', mouse: 'Click a building to go inside. Drag moves the city, the wheel makes it grow.' },
  needs: kit => (kit.S.G.nodes.some((n, i) => !kit.S.G.hidden[i] && n.kind !== 'hub') ? null : 'There are no assets on your canvas yet'),
  start(kit) {
    const { THREE, S, head, scene } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), fwd = V(), still = () => !!kit.prefs.reduceMotion, board = new THREE.Group(), root = new THREE.Group(); root.name = 'city'; board.add(root); scene.add(board); kit.graph.visible = false;
    let G = null, near = [], plan = null, owner = [], now = 0, box = new Float32Array(0), slots = [], theme = '', clock = 0, step_ = 0.014, dead = false;
    let focus = -1, hot = -1, sure = -1, sureAt = -9, inside = -1, from = -1, room = -1, open = -1, told = '', hood = -1, moved = false, pointedAt = -9, back = null, lean = 0, stood = V(); // buildings by their number in the plan. sure: what a ray has rested on for a moment. from: the building one came from
    const pose = { F: [0, 0], W: [0, 0], s: 0.05, yaw: 0, lift: 0 }, goal = { W: [0, 0], s: 0.05, yaw: 0, lift: 0 }; const pivot = V(), axis = V().set(1, 0, 0), me = V(), away = new THREE.Matrix4(), flatRay = { o: [0, 0, 0], d: [0, 0, 0] }; let base = 0.05, flight = null, level = { table: 1, floor: 0 }, grab = null;

    // ---------- what is drawn: three shapes of houses, the ground, the lamps and the light of the links, one draw each ----------
    const U = { dark: { value: 1 }, show: { value: 1 }, far: { value: 50 }, grow: { value: 0 }, time: { value: 0 }, head: { value: head.pos }, haze: { value: V() } }, geos = shapes(THREE), houses = geos.map(g => effect(THREE, root, g, new THREE.ShaderMaterial({ uniforms: { ...U, hot: { value: -1 } }, vertexShader: HOUSE_VS, fragmentShader: HOUSE_FS, toneMapped: false }), 0)), quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    const ground = effect(THREE, root, quad(), new THREE.ShaderMaterial({ uniforms: U, vertexShader: FLAT_VS, fragmentShader: FLAT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), -1), lamps = effect(THREE, root, quad(), new THREE.ShaderMaterial({ uniforms: U, vertexShader: LAMP_VS, fragmentShader: LAMP_FS, side: THREE.DoubleSide, ...glow(THREE) }), 5), arcs = strips(THREE, root, ARCS * BITS, head.pos, 4);
    const signs = Array.from({ length: SIGNS }, () => sign(kit, { high: 3.4, order: 7 })), tips = Array.from({ length: 3 }, () => sign(kit, { high: 2.9, order: 7 })), tag = card(kit, { wide: 20 }), sheet = card(kit, { w: 1024, h: 900, wide: 31, order: 9 }), rooms = createRooms(kit); for (const t of [...signs, ...tips, tag, sheet]) scene.add(t.mesh);
    const dot = effect(THREE, scene, new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false, toneMapped: false, fog: false }), 9); dot.visible = false; let marks = 0, flat = null, linksOf = [];

    const node = k => G.nodes[plan.list[k].i], nameAt = k => kit.nameOf(node(k).id), colorAt = k => kit.style.node(node(k)).color || '#8a93a0', weakAt = k => plan.weak.get(plan.list[k].i) || [], facts = k => ({ near, nameOf: kit.nameOf, now, findings: weakAt(k), owner: owner[plan.list[k].i]?.[1] || null });
    const accent = () => (kit.theme === 'light' ? '#148f8a' : '#2dd4bf');
    function build() {
      const keep = focus >= 0 && G ? node(focus).id : null, in_ = inside >= 0 && G ? node(inside).id : null; G = S.G; near = nearOf(G); owner = owners(G, kit.nameOf); now = today(G); plan = planCity(G, near, owner); const L = plan.list, many = [0, 0, 0]; box = new Float32Array(L.length * 5); slots = []; for (const b of L) { const s = KINDS[b.kind].shape; slots.push([s, many[s]++]); }
      const R = Math.hypot(plan.w, plan.d) / 2; geos.forEach((g, s) => { const n = many[s], a = { aAt: [n, 3], aSize: [n, 3], aColor: [n, 3], aHow: [n, 4] }; for (const [k, [m, q]] of Object.entries(a)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, m) * q), q)); g.instanceCount = n; houses[s].visible = n > 0; });
      L.forEach((b, k) => { const n = G.nodes[b.i], [hx, hz] = KINDS[b.kind].half, h = b.floors * FLOOR, [s, j] = slots[k], at = geos[s].attributes, use = useOf(n, now).on, c = rgb(G.grey?.[b.i] ? '#7d828b' : colorAt(k)); box.set([b.x, b.z, hx, hz, h], k * 5); at.aAt.setXYZ(j, b.x, 0, b.z); at.aSize.setXYZ(j, hx * 2, h, hz * 2); at.aColor.setXYZ(j, ...c); at.aHow.setXYZW(j, use === true ? 1 : use === false ? 0 : 0.5, (k * 0.618034) % 1, b.floors, still() ? -1 : Math.hypot(b.x, b.z) / R * 0.55); });
      const red = L.map((b, k) => k).filter(k => plan.weak.has(L[k].i) || isFinding(node(k))), l = new Float32Array(Math.max(1, red.length) * 4); red.forEach((k, j) => l.set([L[k].x, L[k].floors * FLOOR + 0.16, L[k].z, k * 1.7], j * 4)); lamps.geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(l, 4)); lamps.geometry.instanceCount = red.length; lamps.visible = red.length > 0;
      if (keep !== null) { focus = plan.at[G.index.get(keep)] ?? -1; if (focus < 0 && L.length) focus = 0; } /* there is always one that counts: the way down to the street leads to it */ heat(-1); sure = from = -1; paintGround(); light(); mark(0, focus, accent()); selected(); if (in_ !== null) { const k = plan.at[G.index.get(in_)] ?? -1; if (k < 0) leave(); else { inside = k; open = -1; fill(); } }
    }
    function paintGround() {
      const dark = kit.theme !== 'light', n = 2 + plan.districts.length * 2 + plan.blocks.length + 3, R = new Float32Array(n * 4), T = new Float32Array(n * 4), M = new Float32Array(n * 3); let k = 0; const put = (x, z, w, d, c, fill, rim, round, lane = 0) => { R.set([x + w / 2, z + d / 2, w, d], k * 4); T.set([...rgb(c), fill], k * 4); M.set([rim, round, lane], k * 3); return k++; };
      put(-plan.w / 2, -plan.d / 2, plan.w, plan.d, dark ? '#0b121c' : '#dfe3e6', 0.94, 0.9, 0.7); put(-plan.w / 2 + 0.25, -plan.d / 2 + 0.25, plan.w - 0.5, plan.d - 0.5, dark ? '#2dd4bf' : '#148f8a', 0, 0.35, 0.6);
      for (const q of plan.districts) { const m = AVENUE / 2; put(q.x - m + 0.05, q.z - m + 0.05, q.w + 2 * m - 0.1, q.d + 2 * m - 0.1, dark ? '#e6c98a' : '#8d8468', 0, 0.75, 0.5, 1); put(q.x, q.z, q.w, q.d, dark ? '#142231' : '#eef0f1', 1, 0, 0.28); } for (const b of plan.blocks) put(b.x, b.z, b.w, b.d, dark ? '#1c2f41' : '#ffffff', 1, dark ? 0.35 : 0.8, 0.16);
      marks = k; for (let q = 0; q < 3; q++) put(0, 0, 1, 1, '#000000', 0, 0, 0.2); const g = ground.geometry; for (const [name, a, q] of [['aRect', R, 4], ['aTint', T, 4], ['aMore', M, 3]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(a, q)); g.instanceCount = k; flat = { R, T, M };
    }
    /** A frame of light on the ground round a building: 0 the one that counts, 1 what is selected, 2 the one a ray rests on. */
    function mark(q, k, color) { const j = marks + q, g = ground.geometry.attributes; if (k < 0) { flat.T[j * 4 + 3] = 0; flat.M[j * 3] = 0; } else { const b = plan.list[k], [hx, hz] = KINDS[b.kind].half; flat.R.set([b.x, b.z, hx * 2 + 0.26, hz * 2 + 0.26], j * 4); flat.T.set([...rgb(color), 0.25], j * 4); flat.M.set([1, 0.12, 0], j * 3); } for (const a of [g.aRect, g.aTint, g.aMore]) a.needsUpdate = true; }

    // ---------- where the city stands. F: a point of the plan, W: where it is in the room, over the floor. Everything turns and grows about it ----------
    const grown = s => { const t = clamp(Math.log(s / base) / Math.log(STREET / base), 0, 1); return t * t * (3 - 2 * t); }, heightOf = (s, lift) => level.table + (level.floor - level.table) * grown(s) + lift, toWorld = (p, F, x, z, out) => { const c = Math.cos(p.yaw), n = Math.sin(p.yaw), a = x - F[0], b = z - F[1]; out[0] = p.W[0] + p.s * (a * c + b * n); out[1] = p.W[1] + p.s * (b * c - a * n); return out; };
    const toPlan = (p, F, x, z, out) => { const c = Math.cos(p.yaw), n = Math.sin(p.yaw), a = (x - p.W[0]) / p.s, b = (z - p.W[1]) / p.s; out[0] = F[0] + a * c - b * n; out[1] = F[1] + b * c + a * n; return out; }, two = [0, 0], one = [0, 0];
    function anchor(x, z) { const a = toWorld(pose, pose.F, x, z, [0, 0]), b = toWorld(goal, pose.F, x, z, [0, 0]); pose.F[0] = x; pose.F[1] = z; pose.W = a; goal.W = b; }
    /** The board leans, and all that counts on it is reckoned as if it lay flat: rays and the head come over to it first. */
    const lay = ray => { v.fromArray(ray.o).applyMatrix4(away).toArray(flatRay.o); w.fromArray(ray.d).transformDirection(away).toArray(flatRay.d); return flatRay; }, own = () => me.copy(head.pos).applyMatrix4(away);
    /** Stops where it is, so that a hand can take it. */
    function hold() { flight = null; Object.assign(goal, { W: [...pose.W], s: pose.s, yaw: pose.yaw, lift: pose.lift }); }
    /** The wearer never gets far away from the city. */
    function fence() { const m = 1.3 / goal.s, h = own(), p = toPlan(goal, pose.F, h.x, h.z, two), x = clamp(p[0], -plan.w / 2 - m, plan.w / 2 + m), z = clamp(p[1], -plan.d / 2 - m, plan.d / 2 + m); if (x !== p[0] || z !== p[1]) { const q = toWorld(goal, pose.F, x, z, one); goal.W[0] += h.x - q[0]; goal.W[1] += h.z - q[1]; } }
    const ahead = () => { fwd.set(0, 0, -1).applyQuaternion(head.q); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); return fwd.normalize(); };
    /** One flight: the point F of the plan comes to `far` metres before the wearer, who then looks north over the city. */
    function fly(F, far, s, { lift = 0, dur = FLY, done = null, yaw = null } = {}) {
      anchor(...F); const f = ahead(), y0 = pose.yaw, y1 = yaw ?? Math.atan2(-f.x, -f.z); Object.assign(goal, { W: [head.pos.x + f.x * far, head.pos.z + f.z * far], s, yaw: y0 + Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)), lift }); if (still()) { settle(); flight = null; done?.(); return; } flight = { t: 0, dur, a: { W: [...pose.W], s: pose.s, yaw: pose.yaw, lift: pose.lift }, done }; kit.cue('whoosh', {});
    }
    function settle() { pose.W = [...goal.W]; pose.s = goal.s; pose.yaw = goal.yaw; pose.lift = goal.lift; }
    function table(quick = false) { const far = NEAR + plan.d * base / 2; { const f = ahead(); axis.set(-f.z, 0, f.x); pivot.copy(head.pos).addScaledVector(f, far); pivot.y = level.table; } if (!quick) return fly([0, 0], far, base); const f = ahead(); pose.F = [0, 0]; goal.W = [head.pos.x + f.x * far, head.pos.z + f.z * far]; goal.s = base; goal.yaw = Math.atan2(-f.x, -f.z); goal.lift = 0; settle(); }
    /** In the lane beside the block of a building, looking along it. */
    function street(k) { const b = plan.blocks[plan.list[k].block]; fly([b.x - LANE / 2, Math.min(plan.list[k].z + 2.2, b.z + b.d + 0.5)], 0, STREET); hood = plan.list[k].district; }
    function district(q) { hood = q; const d = plan.districts[q], s = clamp(3 / Math.max(d.w, d.d * 0.8), base * 1.5, 1.1); fly([d.x + d.w / 2, d.z + d.d], 0.85, s); }
    const large = () => goal.s > base * 1.6;
    function move(dt) {
      if (flight) { flight.t = Math.min(1, flight.t + dt / flight.dur); const t = smooth(flight.t), a = flight.a; pose.s = a.s * (goal.s / a.s) ** t; for (const q of [0, 1]) pose.W[q] = a.W[q] + (goal.W[q] - a.W[q]) * t; pose.yaw = a.yaw + (goal.yaw - a.yaw) * t; pose.lift = a.lift + (goal.lift - a.lift) * t; if (flight.t >= 1) { const f = flight.done; flight = null; f?.(); } }
      else { const k = still() ? 1 : 1 - Math.exp(-dt * SMOOTH); pose.s *= (goal.s / pose.s) ** k; for (const q of [0, 1]) pose.W[q] += (goal.W[q] - pose.W[q]) * k; pose.yaw += (goal.yaw - pose.yaw) * k; pose.lift += (goal.lift - pose.lift) * k; }
      const p = toWorld(pose, pose.F, 0, 0, two); root.position.set(p[0], heightOf(pose.s, pose.lift), p[1]); root.rotation.y = pose.yaw; root.scale.setScalar(pose.s); board.quaternion.setFromAxisAngle(axis, LEAN * (1 - grown(pose.s)) ** 2); board.position.copy(pivot).sub(v.copy(pivot).applyQuaternion(board.quaternion)); board.updateMatrixWorld(true); away.copy(board.matrixWorld).invert();
    }

    // ---------- hands ----------
    const ro = [0, 0, 0], rd = [0, 0, 0], met = { k: -1, t: Infinity, ground: false }, turnTo = { inv: new THREE.Matrix4() };
    /** What a ray of the world meets in the city. t is in metres then. */
    function cast(ray, keep = -1) { turnTo.inv.copy(root.matrixWorld).invert(); v.fromArray(ray.o).applyMatrix4(turnTo.inv).toArray(ro); w.fromArray(ray.d).transformDirection(turnTo.inv).toArray(rd); castCity(ro, rd, box, plan.list.length, keep, met); met.t *= pose.s; return met; }
    const pointer = src => { const s = kit.source(src); return s?.tracked && s.ray ? s : null; };
    /** The place on the level y that a ray means. It never runs away to the horizon. */
    const onLevel = (ray, y, out) => { const h = Math.max(0.12, ray.o[1] - y), l = Math.hypot(ray.d[0], ray.d[2]) || 1e-6, t = h / Math.max(0.16, -ray.d[1]); out[0] = ray.o[0] + ray.d[0] / l * Math.min(t, 40) * l; out[1] = ray.o[2] + ray.d[2] / l * Math.min(t, 40) * l; return out; };
    const onArc = (ray, r, out) => { const l = Math.hypot(ray.d[0], ray.d[2]) || 1e-6; out[0] = ray.o[0] + ray.d[0] / l * r; out[1] = ray.o[2] + ray.d[2] / l * r; return out; };
    function take(i) {
      const s = pointer(i.src); if (!s) return; hold(); const F = i.verb === 'both' ? null : { o: [...lay(s.ray).o], d: [...lay(s.ray).d] }; if (i.verb === 'both') { const two_ = bothHands(kit); if (!two_ || !handAt(kit, two_[0], v) || !handAt(kit, two_[1], w)) return; const m = cast(s.ray); if (m.t < 60) { const r = lay(s.ray); anchor(...toPlan(pose, pose.F, r.o[0] + r.d[0] * m.t, r.o[2] + r.d[2] * m.t, [0, 0])); handAt(kit, two_[0], v); handAt(kit, two_[1], w); } grab = { id: i.id, both: true, src: i.src, d: Math.max(0.05, v.distanceTo(w)), a: Math.atan2(w.x - v.x, w.z - v.z), m: [(v.x + w.x) / 2, (v.y + w.y) / 2, (v.z + w.z) / 2], W: [...goal.W], s: goal.s, yaw: goal.yaw, lift: goal.lift }; kit.cue('grab', i); return; }
      const m = cast(s.ray), y = m.t < 90 ? F.o[1] + F.d[1] * m.t : root.position.y, high = F.o[1] - y > 0.25 && F.d[1] < -0.12, P = high ? onLevel(F, y, [0, 0]) : onArc(F, clamp(m.t, 0.6, 8), [0, 0]); anchor(...toPlan(pose, pose.F, P[0], P[1], [0, 0])); grab = { id: i.id, src: i.src, y, high, r: clamp(m.t, 0.6, 8), carry: i.verb === 'carry', palm: handAt(kit, s, v)?.y ?? null, lift: goal.lift, reach: s.kind === 'mouse' ? null : v.distanceTo(head.pos) }; kit.cue('grab', i);
    }
    function drag() {
      if (!grab) return; const s = pointer(grab.src); if (!s) return;
      if (grab.both) { const l = bothHands(kit); if (!l || !handAt(kit, l[0], v) || !handAt(kit, l[1], w)) return; const k = (Math.max(0.05, v.distanceTo(w)) / grab.d) ** 1.7, a = Math.atan2(w.x - v.x, w.z - v.z) - grab.a; goal.s = clamp(grab.s * k, base * 0.7, MOST); goal.yaw = grab.yaw + Math.atan2(Math.sin(a), Math.cos(a)); const g = 1 + Math.min(3, goal.s); goal.W[0] = grab.W[0] + ((v.x + w.x) / 2 - grab.m[0]) * g; goal.W[1] = grab.W[1] + ((v.z + w.z) / 2 - grab.m[2]) * g; goal.lift = clamp(grab.lift + (v.y + w.y) / 2 - grab.m[1], -1.2, 0.6); fence(); return; }
      if (grab.high) onLevel(lay(s.ray), grab.y, goal.W); else { let r = grab.r; if (grab.reach !== null && handAt(kit, s, v)) r *= Math.exp((v.distanceTo(head.pos) - grab.reach) * 3.2); onArc(lay(s.ray), r, goal.W); } if (grab.carry && grab.palm !== null && handAt(kit, s, v)) goal.lift = clamp(grab.lift + (v.y - grab.palm) * 1.3, -1.2, 0.6); fence();
    }
    function zoom(by, src = null) {
      if (flight) hold(); const s = src === null ? kit.sources().find(x => x.kind === 'mouse') : pointer(src), m = s ? cast(s.ray) : null; if (m && m.t < 60) { const r = lay(s.ray); anchor(...toPlan(pose, pose.F, r.o[0] + r.d[0] * m.t, r.o[2] + r.d[2] * m.t, [0, 0])); } else if (focus >= 0) anchor(plan.list[focus].x, plan.list[focus].z); const was = large(); goal.s = clamp(goal.s * by, base * 0.7, MOST); fence(); if (was !== large()) kit.touch();
    }
    function turn(by) { if (inside >= 0) { rooms.group.rotation.y += by; return; } if (flight) hold(); const h = own(); anchor(...toPlan(pose, pose.F, h.x, h.z, [0, 0])); goal.yaw += by; }
    function walk(x, y, dt) { if (flight) hold(); const f = ahead(), k = clamp(goal.s * 1.1, 0.35, 3.2) * dt; goal.W[0] -= (-f.z * x - f.x * y) * k; goal.W[1] -= (f.x * x - f.z * y) * k; fence(); }

    // ---------- one building ----------
    /** The links of the building that counts, as light from roof to roof. */
    function light() { linksOf = focus < 0 ? [] : [...new Set(near[plan.list[focus].i].map(e => plan.at[e.to]))].filter(k => k >= 0 && k !== focus).sort((a, b) => plan.list[b].floors - plan.list[a].floors || a - b).slice(0, ARCS).map(k => ({ k, c: rgb(colorAt(k)), p: [0, 0, 0], q: [0, 0, 0] })); born = clock; }
    let born = 0; const top = (k, up = 0) => plan.list[k].floors * FLOOR + up;
    function shine() {
      const t = still() ? 1 : clamp((clock - born) / 0.5, 0, 1); const wide = Math.min(0.022, 0.026 / pose.s), near2 = (0.6 / pose.s) ** 2, eye = root.worldToLocal(v.copy(head.pos)); arcs.begin(); if (focus >= 0 && inside < 0 && U.show.value > 0.9) { const a = plan.list[focus], y0 = top(focus, 0.05); for (const e of linksOf) { const b = plan.list[e.k], y1 = top(e.k, 0.05), far = Math.hypot(b.x - a.x, b.z - a.z), up = Math.max(y0, y1) + 0.35 + far * 0.24, run = still() ? -1 : (clock * 0.45 + e.k * 0.37) % 1.4; let k = 0; for (let j = 0; j <= BITS; j++) { const u = j / BITS * t, m = 1 - u, z = e.p; e.p = e.q; e.q = z; z[0] = a.x + (b.x - a.x) * u; z[2] = a.z + (b.z - a.z) * u; z[1] = m * m * y0 + 2 * m * u * (2 * up - (y0 + y1) / 2) + u * u * y1; if (j) { const h = (z[0] - eye.x) ** 2 + (z[1] - eye.y) ** 2 + (z[2] - eye.z) ** 2 < near2 ? 0 : 0.45 + 0.9 * Math.max(0, 1 - Math.abs(u - run) * 7); /* light that passes the face would be a beam across the view */ arcs.add(e.p, e.q, e.c, wide, k, h); k = h; } else k = 0.45; } } } arcs.end();
    }
    function look(k) { if (k === focus || k < 0) return; focus = k; light(); mark(0, k, accent()); selected(); }
    function selected() { mark(1, plan.at[G.index.get(kept)] ?? -1, kit.theme === 'light' ? '#303030' : '#ffffff'); }
    function enter(k, by = null) {
      if (k < 0 || flight?.going) return; const b = plan.list[k], was = inside; if (was < 0) { back = { F: [...pose.F], W: [...pose.W], s: pose.s, yaw: pose.yaw, lift: pose.lift }; from = -1; } else if (was !== k) from = was; look(k); heat(-1); open = -1; if (by) kit.cue('select', by); kit.say(''); const id = node(k).id; // how to begin is known now, and those words would hang before the rooms
      const come = () => { k = plan.at[G.index.get(id)] ?? -1; if (k < 0) { back = null; return table(true); } inside = k; root.visible = false; U.show.value = 1; rooms.group.position.set(head.pos.x, head.pos.y, head.pos.z); const f = ahead(); if (was < 0 || !kit.flat()) rooms.group.rotation.y = Math.atan2(-f.x, -f.z); if (kit.flat()) { rooms.group.position.addScaledVector(f, 1.35); rooms.group.position.y += 0.02; rooms.group.rotation.y = Math.atan2(-f.x, -f.z); } fill(); rooms.group.visible = true; stage = still() ? 1 : 0; room = -1; stood.copy(head.pos); kit.repaint(); kit.touch(); kit.cue('arrive', {}); };
      if (was >= 0) { stage = 0; come(); } else { const [, hz] = KINDS[b.kind].half; fly([b.x, b.z + hz], 0.75, clamp(1.7 / KINDS[b.kind].half[0] / 2, base, 4), { dur: 0.95, lift: 0, done: come }); if (flight) flight.going = true; } kit.touch();
    }
    /** The rooms and doors of the building the wearer is in. */
    function fill() { const k = inside, i = plan.list[k].i, E = facts(k); rooms.put(roomsOf(G, i, E), doorsOf(G, i, near, from >= 0 ? plan.list[from].i : -1).map(e => ({ k: plan.at[e.to], name: kit.nameOf(e.n.id), kind: e.n.category, how: from >= 0 && e.to === plan.list[from].i ? 'The way back' : `${e.out ? 'to' : 'from'}: ${e.type.toLowerCase().replace(/_/g, ' ')}`, color: colorAt(plan.at[e.to]) || '#8a93a0' })).filter(e => e.k >= 0), colorAt(k)); }
    let stage = 1;
    function leave() { if (inside < 0) return; inside = -1; open = room = -1; rooms.group.visible = false; sheet.mesh.visible = false; root.visible = true; if (back) { pose.F = [...back.F]; Object.assign(goal, { W: [...back.W], s: back.s, yaw: back.yaw, lift: back.lift }); settle(); flight = null; } back = null; stood.copy(head.pos); lean = 0; mark(0, focus, accent()); born = clock; kit.cue('whoosh', {}, { pitch: 0 }); kit.repaint(); kit.touch(); }
    function next() { const w_ = rooms.doors, q = w_.find(e => !visited.has(e.k)) || w_[1] || w_[0]; if (q) { visited.add(q.k); enter(q.k); kit.cue('notch', {}); } } const visited = new Set();
    function read(k) { if (k < 0 || open === k) { open = -1; return; } open = k; const r = rooms.rooms[k]; sheet.set({ title: r.title, sub: r.say, lines: r.more.slice(0, 11), foot: r.more.length > 11 ? `and ${r.more.length - 11} more on your canvas` : r.more.length ? '' : r.known ? 'Your canvas says no more than that' : 'Neither its properties nor its links on your canvas say anything', color: r.color, big: 52 }); }

    // ---------- each frame ----------
    const tell = V(), place = V(), dirA = V(), dirB = V(), shownDirs = []; const roofAt = (k, up, out) => root.localToWorld(out.set(plan.list[k].x, top(k, up), plan.list[k].z)), apart = (p, deg) => { dirA.copy(p).sub(head.pos).normalize(); for (const q of shownDirs) if (dirA.angleTo(q.v) < (deg + q.r) * Math.PI / 180) return false; return true; }, mind = (p, r) => { shownDirs.push({ v: V().copy(p).sub(head.pos).normalize(), r }); };
    function words() {
      const on = inside < 0 && !flight?.going; shownDirs.length = 0; const k = hot >= 0 ? hot : large() || told ? hot : -1;
      if (on && k >= 0) { const key = `${k}/${kit.theme}`; if (told !== key) { told = key; tag.set({ title: nameAt(k), sub: node(k).category || 'Asset', lines: factsOf(G, plan.list[k].i, facts(k)), foot: kit.kind() === 'mouse' ? 'Click to go inside' : kit.kind() === 'hand' ? 'Pinch to go inside' : 'Press to go inside', color: colorAt(k) }); } roofAt(k, 0.1, tell); if (tell.y > head.pos.y + 0.5) tell.y = head.pos.y + 0.1; const d = Math.max(0.5, tell.distanceTo(head.pos)); dirA.copy(tell).sub(head.pos).normalize(); place.copy(head.pos).addScaledVector(dirA, d * 0.96); place.y += d * Math.tan((tag.tall / 2 + 1.5) * Math.PI / 180); tag.mesh.visible = true; tag.stand(place, head.pos); mind(place, tag.wide / 2); } else tag.mesh.visible = false;
      signs.forEach((t, j) => { const q = plan.districts[j]; if (!on || !q || U.grow.value < 0.6) { t.mesh.visible = false; return; } const big = large(); root.localToWorld(tell.set(q.x + q.w / 2, big ? 2.6 : 0, big ? q.z + q.d / 2 : q.z + q.d)); const d = tell.distanceTo(head.pos); dirA.copy(tell).sub(head.pos).normalize(); const front = dirA.dot(fwd.set(0, 0, -1).applyQuaternion(head.q)) > 0.35; t.set({ title: q.name, sub: plural(q.n, 'building') }); const show = front && d > 0.42 && d < 16 && dirA.y > -0.24 && apart(tell, t.wide / 2); t.mesh.visible = show; if (show) { t.stand(tell, head.pos); mind(tell, t.wide / 2); } });
      const first = on && !moved && hot < 0 && U.grow.value > 0.95 && !large(); tips.forEach((t, j) => { const e = lessons[j]; if (!first || !e) { t.mesh.visible = false; return; } t.set({ title: e.text }); roofAt(e.k, 0.15, tell); const d = tell.distanceTo(head.pos); tell.y += d * Math.tan((2.4 + e.up) * Math.PI / 180); t.mesh.visible = apart(tell, t.wide / 2 - 0.4); if (!t.mesh.visible) return; t.stand(tell, head.pos); mind(tell, t.wide / 2 - 0.4); });
    }
    // Words stand in front of everything, but a panel that is open goes before them. One of them is looked up in each frame.
    const labels = [tag, ...signs, ...tips].map(t => ({ m: t.mesh, under: false })), eyes = new THREE.Raycaster(), sight = { o: [0, 0, 0], d: [0, 0, 0] }; let turnOf = 0;
    function behind() { const l = labels[turnOf = (turnOf + 1) % labels.length]; if (l.m.visible) { head.pos.toArray(sight.o); dirA.copy(l.m.position).sub(head.pos).normalize().toArray(sight.d); l.under = !!kit.ui.group.visible && !!kit.ui.hit(sight, eyes); } else l.under = false; for (const q of labels) if (q.under) q.m.visible = false; }
    let lessons = [];
    /** Three buildings that explain the city by themselves: the highest, one with a red light, one in the dark or one with the lights on. */
    function teach() { const L = plan.list, all = L.map((_, k) => k), high = all.reduce((a, b) => (L[b].floors > L[a].floors ? b : a), 0), far = (k, l) => l.every(o => Math.abs(L[k].x - L[o].x) * base > 0.3 || Math.abs(L[k].z - L[o].z) * base > 0.42), out = [{ k: high, text: `Tall: ${plural(near[L[high].i].length, 'link')}`, up: 0 }], add = (f, text) => { const k = all.find(q => f(q) && far(q, out.map(e => e.k))); if (k !== undefined && out.length < 3) out.push({ k, text, up: 0 }); }; add(k => weakAt(k).length > 0, 'Red light: open finding'); add(k => useOf(node(k), now).on === false, 'Dark: not in use'); add(k => useOf(node(k), now).on === true, 'Bright windows: in use'); add(k => KINDS[L[k].kind].id === 'data', 'Round: holds data'); return out; }
    function points(dt) {
      let best = null; dot.visible = false; for (const s of kit.sources()) { if (!s.ray || !s.tracked && s.kind !== 'mouse' || s.hit?.on === 'panel' || grab?.src === s.id || grab?.both) continue; if (inside >= 0) { const h = rooms.hit(s.ray); if (h.k >= 0 && (!best || best.k < 0)) best = { k: h.k, t: h.t, s }; } else { const m = cast(s.ray, hot); if (m.k >= 0 && (!best || m.t < best.t)) best = { k: m.k, t: m.t, s }; } }
      const k = best && !flight ? best.k : -1; if (best && !flight) { dot.visible = best.s.kind !== 'mouse'; dot.position.fromArray(best.s.ray.o).addScaledVector(v.fromArray(best.s.ray.d), best.t); dot.scale.setScalar(Math.max(0.003, best.t * 0.0045)); }
      if (inside >= 0) { if (k !== room) { room = k; rooms.hot = k; if (k >= 0) kit.cue('target', { src: best.s.id }); } return; }
      if (k !== hot) { const was = hot; heat(k); pointedAt = clock; if (k >= 0) { kit.cue('target', { src: best.s.id }); } else if (was >= 0) told = ''; } else if (k >= 0 && clock - pointedAt > 0.07) { sure = k; sureAt = clock; if (k !== focus && clock - pointedAt > 0.12) { look(k); moved ||= clock > 2; kit.touch(); } }
    }
    const heat = k => { hot = k; houses.forEach((m, s) => { m.material.uniforms.hot.value = k >= 0 && slots[k][0] === s ? slots[k][1] : -1; }); };
    /** The head itself goes into the building that is pointed at. */
    function leans(dt) {
      if (kit.flat() || inside >= 0 || flight || grab || hot < 0 || head.pos.distanceTo(stood) < 0.18) { lean = 0; return; } const b = hot * 5; root.worldToLocal(v.copy(head.pos)); v.set(Math.max(0, Math.abs(v.x - box[b]) - box[b + 2]), Math.max(0, v.y - box[b + 4]), Math.max(0, Math.abs(v.z - box[b + 1]) - box[b + 3])).multiplyScalar(pose.s); lean = v.length() < 0.4 ? lean + dt : 0; if (lean > 0.45) { lean = 0; enter(hot, {}); }
    }
    function frame(dt) {
      if (dead) return; clock += dt; step_ = dt; if (kit.graph.visible) kit.graph.visible = false; if (theme !== kit.theme) { const first = !theme; theme = kit.theme; const dark = theme !== 'light'; U.dark.value = dark ? 1 : 0; U.haze.value.fromArray(rgb(dark ? '#1b2028' : '#eceeee')); dot.material.color.set(dark ? '#ffffff' : '#148f8a'); told = ''; if (!first) { paintGround(); const f = focus; focus = -1; look(f); if (inside >= 0) rooms.repaint(); } }
      U.time.value = still() ? 0 : clock; U.grow.value = still() ? 2 : Math.min(2, U.grow.value + dt * 0.95); if (grab) drag(); move(dt); U.show.value = flight?.going ? clamp((1 - flight.t) * 3.2, 0, 1) : 1; U.far.value = clamp(pose.s * 26, 12, 56); points(dt); leans(dt); shine(); words(); behind();
      if (inside >= 0) { stage = Math.min(1, stage + dt * 2.6); const t = 1 - (1 - stage) ** 3; rooms.show = t; rooms.group.scale.setScalar(1.22 - 0.22 * t); rooms.group.updateMatrixWorld(true); tag.set({ title: nameAt(inside), sub: node(inside).category || 'Asset', lines: [], color: colorAt(inside) }); told = ''; rooms.group.localToWorld(place.set(0, rooms.high + 0.36, -2.3)); tag.mesh.visible = stage > 0.6 && !kit.flat(); /* there the bar at the top is in its place, and the keys say the name too */ tag.stand(place, head.pos, 1.25); sheet.mesh.visible = open >= 0; if (open >= 0) { rooms.middle(open, v); place.copy(head.pos).lerp(v, 0.62); place.y = head.pos.y + (place.y - head.pos.y) * 0.3; sheet.stand(place, head.pos); } }
    }

    const had = S.sel; let kept = null; if (had.nodes.size || had.edges.size) kit.app.setSel(null, 'restore'); // what is selected opens its card in front of the city. It comes back at the end, or what was selected here
    build(); level = { table: head.pos.y - DOWN + raised(kit), floor: head.pos.y > 0.8 && head.pos.y < 2.3 ? 0.03 : head.pos.y - 1.5 }; base = Math.min(TABLE / plan.w, 1.15 / plan.d, 0.16); table(true); lessons = teach(); stood.copy(head.pos);
    { const id = had.nodes.has(had.last?.id) ? had.last.id : [...had.nodes][0], i = id == null ? -1 : G.index.get(id) ?? G.index.get(G.groupOf?.get(id)) ?? -1, best = plan.list.reduce((a, b, k) => { const n = G.nodes[b.i], s = (plan.weak.get(b.i)?.length || 0) * 4 + near[b.i].length - (isHolder(n) ? 1e4 : 0); return s > a.s ? { k, s } : a; }, { k: 0, s: -Infinity }).k; look(i >= 0 && plan.at[i] >= 0 ? plan.at[i] : i >= 0 && isFinding(G.nodes[i]) ? plan.list.findIndex(b => plan.weak.get(b.i)?.includes(i)) : best); if (focus < 0) look(best); }
    const openMany = plan.list.filter(b => openOf(G.nodes[b.i], G) === true && !/DNSZone$/.test(G.nodes[b.i].category)).length; // a public DNS zone is what such a zone is for
    return {
      frame, clear: true, own: true, hide: [], changed() { if (!S.G.nodes.some((n, i) => !S.G.hidden[i] && n.kind !== 'hub')) return false; build(); lessons = []; return true; }, uses: id => grab?.src === id || !!grab?.both, wheel: by => { if (inside < 0) zoom(by ** 1.8); },
      intent(i) {
        if (i.type === 'drag') {
          if (i.phase === 'start') { if (inside >= 0) { const s = pointer(i.src); grab = s ? { id: i.id, src: i.src, turn: Math.atan2(s.ray.d[0], -s.ray.d[2]), yaw: rooms.group.rotation.y, rooms: true } : null; } else take(i); return true; }
          if (grab?.id === i.id) { if (i.phase === 'move') { if (grab.rooms) { const s = pointer(i.src); if (s) rooms.group.rotation.y = grab.yaw - (Math.atan2(s.ray.d[0], -s.ray.d[2]) - grab.turn) * 1.6; } } else { const l = large(); grab = null; moved = true; if (l !== large()) kit.touch(); kit.touch(); } } return true;
        }
        if (i.type === 'stick') { if (i.phase === 'end') { kit.touch(); return true; } moved = true; if (i.verb === 'turn') turn(i.x * 1.1 * step_); else if (inside >= 0) return true; else if (i.verb === 'zoom') zoom(Math.exp(-i.y * 1.7 * step_), i.src); else if (i.verb === 'pan') walk(i.x, i.y, step_); return true; }
        if (i.type === 'step') { if (i.verb === 'turn') turn(i.by); else if (i.verb === 'zoom' && inside < 0) zoom(i.by ** 1.5, i.src); else if (i.verb === 'walk') { if (inside >= 0) i.by < 0 ? leave() : next(); else far(); } return true; }
        if (['gripped', 'minimap', 'home', 'locate'].includes(i.type)) { if (i.type !== 'gripped' && inside < 0) table(); return true; } if (i.type !== 'tap') return false; moved = true;
        if (inside >= 0) { const s = pointer(i.src), h = s ? rooms.hit(s.ray).k : -1, k = h >= 0 ? h : i.kind === 'hand' ? room : -1; if (k > 8) { visited.add(rooms.doors[k - 9].k); enter(rooms.doors[k - 9].k, i); } else { read(k); kit.cue(k >= 0 ? 'select' : 'clear', i); } return true; }
        const s = pointer(i.src), m = s ? cast(s.ray, hot).k : -1, k = i.kind === 'hand' && sure >= 0 && clock - sureAt < 0.35 ? sure : m; if (k >= 0) { visited.clear(); visited.add(k); enter(k, i); } return true; // a pinch drags the ray along, so what it rested on counts
      },
      bar() {
        const n = plan.list.length, red = plan.list.filter((b, k) => weakAt(k).length).length, k = kit.kind(); if (inside >= 0) { const r = rooms.rooms, bad = r.filter(x => x.bad && x.id !== 'basement').map(x => x.say.toLowerCase()), b = r.find(x => x.id === 'basement'); return { text: `${short(nameAt(inside), 18)}: ${[...new Set([b?.known ? b.say : null, ...bad].filter(Boolean))].slice(0, 2).join(', ') || 'no weak spot known'}`, sub: `${k === 'mouse' ? 'Click' : k === 'hand' ? 'Pinch at' : 'Press'} a room or a door. From your canvas`, keys: keys() }; }
        return { text: `${plural(n, 'asset')}, ${red ? `${red} with an open finding` : openMany ? `${openMany} open to the internet` : plural(plan.districts.length, 'district')}`, sub: flight?.going ? 'Going in' : `${k === 'mouse' ? 'Click' : k === 'hand' ? 'Pinch' : 'Press'} one to go inside. From your canvas`, keys: keys() };
      },
      state: () => ({ kept, inside: inside >= 0 ? node(inside).id : null, focus: focus >= 0 ? node(focus).id : null, hot: hot >= 0 ? node(hot).id : null, room, open: open >= 0 ? rooms.rooms[open].id : null, scale: pose.s, base, yaw: pose.yaw, flying: !!flight, grow: U.grow.value, stage, buildings: plan.list.length, districts: plan.districts.length, hood, links: linksOf.length, rooms: rooms.rooms.map(r => [r.id, r.say]), doors: rooms.doors.map(e => node(e.k).id), at: [root.position.x, root.position.y, root.position.z], turn: rooms.group.rotation.y, grab: !!grab,
        /** Where a building, a room or a door is, for the tests. */ where: id => { const q = plan.at[G.index.get(id)]; return q >= 0 ? root.localToWorld(V().set(plan.list[q].x, top(q) * 0.6, plan.list[q].z)).toArray() : null; }, spot: q => rooms.middle(q, V())?.toArray() || null, met: id => { const q = plan.at[G.index.get(id)], p = root.localToWorld(V().set(plan.list[q].x, top(q) * 0.6, plan.list[q].z)); return o => { const m = cast({ o, d: p.clone().sub(V().fromArray(o)).normalize().toArray() }); return m.k === q; }; }, lamps: lamps.visible ? lamps.geometry.instanceCount : 0 }),
      stop() { dead = true; for (const t of [...signs, ...tips, tag, sheet]) t.dispose(); rooms.dispose(); for (const m of [...houses, ground, lamps, arcs.mesh, dot]) drop(m); board.removeFromParent(); kit.graph.visible = true; const sel = kept !== null && G.index.has(kept) ? { nodes: new Set([kept]), edges: new Set(), last: { kind: 'node', id: kept } } : had; if (sel.nodes.size || sel.edges.size) kit.app.setSel(sel, kept !== null ? 'replace' : 'restore'); },
    };
    function far() { if (flight?.going) return; if (large()) table(); else street(focus); kit.touch(); }
    function keys() {
      return [inside >= 0 ? { id: 'street', label: '\u00a0Back to the street\u00a0', icon: 'ArrowLeft', tip: 'Out of this building, to where you were', do: leave } : large() ? { id: 'street', label: '\u00a0Whole city\u00a0', icon: 'ArrowCollapseAll', tip: 'All of it as a model before you', do: far } : { id: 'street', label: '\u00a0Down to the street\u00a0', icon: 'ArrowExpandAll', tip: 'It grows until you stand between the buildings', do: far },
        inside >= 0 ? { id: 'next', label: '\u00a0Next building\u00a0', icon: 'ChevronRight', tip: 'Through a door you have not taken yet', off: rooms.doors.length ? null : 'No other building is linked to it', do: next } : { id: 'next', label: '\u00a0Next district\u00a0', icon: 'ChevronRight', tip: 'Fly to the next account', off: flight?.going ? 'Going in' : null, do: () => { moved = true; district((hood + 1) % plan.districts.length); kit.touch(); } },
        { id: 'select', label: 'Select it', icon: 'Check', tip: 'You find it selected in your graph when you leave', off: focus >= 0 ? null : 'Point at a building first', do: () => { const k = inside >= 0 ? inside : focus; kept = node(k).id; selected(); kit.say({ text: `${short(nameAt(k), 30)} is selected. You find it so in your graph when you leave`, ms: 5000 }); kit.cue('select', {}); } }];
    }
  },
};
