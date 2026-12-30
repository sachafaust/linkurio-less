// The gravity well: the graph lies down as a sheet, and a node that is pulled makes it sag. How deep another node hangs is how much it
// matters seen from there: the share of its time that somebody spends there who starts at the pulled node, walks along links at random and
// now and then goes back to the start (personalized PageRank). A second node makes a second well, and what both pull lies between them.
import { nearOf } from '../powers.js';
import { drop, effect, glow, short } from './_fx.js';
import { createTwist, handAt } from './_hands.js';
import { createNotes, hexRgb, isAccount, plural } from './_notes.js';

export const REACH = [0.4, 0.6, 0.75, 0.85, 0.92, 0.96]; // how likely the walk goes on at each step. One step of the wrist or of a key is one place in this list
const WIDE = 1.5, LONG = 1.0, DEEP = 0.85, TILT = 36 * Math.PI / 180, SPREAD = 0.3, BEND = 1.5; // of the sheet, in sizes of the graph: half its width and length, the deepest well, how wide a well is; and how steep it is
const FIRST = 0.7, PRESS = 0.75, MOST = 1.2, TURN = 0.3, FREE = 0.6, /* a wrist turns a little by itself on the way down: the first step takes more */ TOP = 5, ARM = 1.8, /* an arm is short: what the hand goes down counts more than what the ray does */ BOTH = 0.3, FLAT = 0.2, /* lighter than this: it stays where it lay, only not in the well */ clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- pure ----------------------------------------------------------------------------
/** The links that count, packed: for node i the places at[i] to at[i + 1] of to and w. What stands for nodes that are not here is left out. accounts: also over what holds nearly everything. */
export function pack(G, accounts = false, near = nearOf(G)) {
  const off = i => G.hidden[i] || G.grey?.[i] || G.nodes[i].kind === 'hub' || !accounts && isAccount(G.nodes[i]), n = G.nodes.length, at = new Int32Array(n + 1), to = [], w = [], sum = new Float32Array(n);
  for (let i = 0; i < n; i++) { if (!off(i)) for (const x of near[i]) if (!off(x.to) && !G.curveGrey?.[x.k]) { const c = G.curves[x.k].count || 1; to.push(x.to); w.push(c); sum[i] += c; } at[i + 1] = to.length; } return { n, at, to: Int32Array.from(to), w: Float32Array.from(w), sum };
}
/** The share of the time that a random walk from `start` spends at each node. go: how likely it takes one more step instead of going back to the start. */
export function rankFrom(L, start, go = 0.85, rounds = 90) {
  let a = new Float64Array(L.n), b = new Float64Array(L.n); a[start] = 1;
  for (let r = 0; r < rounds; r++) { b.fill(0); let home = 0; for (let i = 0; i < L.n; i++) { const x = a[i]; if (!x) continue; if (!L.sum[i]) { home += x; continue; } home += x * (1 - go); const k = x * go / L.sum[i]; for (let j = L.at[i]; j < L.at[i + 1]; j++) b[L.to[j]] += k * L.w[j]; } b[start] += home; let d = 0; for (let i = 0; i < L.n; i++) d += Math.abs(a[i] - b[i]); [a, b] = [b, a]; if (d < 1e-6) break; }
  return a;
}
/** How deep each node hangs, 0 to 1: the pulled one deepest, then by its share. A root, so that the light ones are told apart too. */
export function depths(rank, start) { let top = 0; for (let i = 0; i < rank.length; i++) if (i !== start) top = Math.max(top, rank[i]); return Float32Array.from(rank, (x, i) => (i === start ? 1 : top ? 0.84 * Math.sqrt(x / top) : 0)); }
/** The heaviest nodes besides those that pull: [index], the first one weighs most. */
export const heaviest = (rank, not, n = TOP) => [...rank.keys()].filter(i => rank[i] > 1e-5 && !not.includes(i)).sort((a, b) => rank[b] - rank[a] || a - b).slice(0, n);
export const funnel = r => 1 / (1 + Math.pow(Math.max(0, r), BEND)), unfunnel = d => Math.pow(1 / clamp(d, 0.02, 0.999) - 1, 1 / BEND);
/**
 * Where the nodes lie on the sheet, as [u, w] for each: as deep as they matter means as near to the well. base: where they lie on the flat sheet. wells: [{ i, u, w, d: depths }].
 * a: how wide a well is, r: the radius of a node, W and H: half the sheet, which nobody leaves. No two lie on each other: the heavy ones choose first.
 */
export function layOut(base, wells, a, r, off = () => false, W = Infinity, H = Infinity) {
  const n = base.length / 2, out = Float32Array.from(base), cell = r * 2.15, taken = new Map(), key = (x, y) => Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663, order = []; for (let i = 0; i < n; i++) if (!off(i)) order.push(i);
  const free = (x, y) => { for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const l = taken.get(key(x + p * cell, y + q * cell)); if (l) for (const j of l) if ((out[j * 2] - x) ** 2 + (out[j * 2 + 1] - y) ** 2 < cell * cell) return false; } return true; }, put = (i, x, y) => { out[i * 2] = x; out[i * 2 + 1] = y; const k = key(x, y), l = taken.get(k); if (l) l.push(i); else taken.set(k, [i]); };
  const deep = i => { let d = 0; for (const w of wells) d = Math.max(d, w.d[i]); return d; }; order.sort((x, y) => deep(y) - deep(x) || x - y); for (const w of wells) put(w.i, w.u, w.w);
  for (const i of order) {
    if (wells.some(w => w.i === i)) continue; let x = base[i * 2], y = base[i * 2 + 1], sum = 0, sx = 0, sy = 0;
    for (const w of wells) { const dx = x - w.u, dy = y - w.w, l = Math.hypot(dx, dy) || 1e-3, R = unfunnel(w.d[i]) * a, to = w.d[i] < FLAT ? Math.max(l, unfunnel(FLAT) * a) : R, k = w.d[i] ** 2 + 1e-4; sx += (w.u + dx / l * to) * k; sy += (w.w + dy / l * to) * k; sum += k; }
    if (sum) { x = clamp(sx / sum, -W, W); y = clamp(sy / sum, -H, H); } let k = 0, px = x, py = y; while (k < 900 && (Math.abs(px) > W || Math.abs(py) > H || !free(px, py))) { k++; const g = k * 2.399963, t = cell * 0.5 * Math.sqrt(k); px = x + Math.cos(g) * t; py = y + Math.sin(g) * t; } put(i, px, py);
  } return out;
}

// ---------- light ---------------------------------------------------------------------------
const SHEET = `uniform vec3 uMid, uR, uA, uUp; uniform vec4 uW1, uW2; uniform vec3 uSize; float well(vec2 p, vec4 w) { return w.z / (1. + pow(length(p - w.xy) / uSize.z, ${BEND.toFixed(2)})); }
float high(vec2 p) { vec2 e = 1. - smoothstep(vec2(0.8), vec2(1.), abs(p) / uSize.xy); return min(1.35, well(p, uW1) + well(p, uW2)) * e.x * e.y; } vec3 onto(vec2 p) { return uMid + uR * p.x + uA * p.y - uUp * high(p); }`;
const LINE_VS = `${SHEET} uniform vec3 uHead; attribute vec2 aAt, aDir; attribute float aSide; varying float vX, vDeep, vEdge; void main() { float s = length(modelMatrix[0].xyz); vec3 p = (modelMatrix * vec4(onto(aAt), 1.)).xyz, q = (modelMatrix * vec4(onto(aAt + aDir * 0.02), 1.)).xyz, f = uHead - p, x = cross(q - p, f); x /= max(length(x), 1e-6); vDeep = high(aAt);
  vec2 e = abs(aAt) / uSize.xy; vEdge = 1. - 0.65 * smoothstep(0.55, 1., max(e.x, e.y)); vX = aSide; p += x * aSide * max(0.003 * s, length(f) * 0.0014) * (1. + vDeep); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const LINE_FS = 'uniform vec3 uCalm, uHot; uniform float uIn; varying float vX, vDeep, vEdge; void main() { float k = smoothstep(0.02, 0.75, vDeep), a = (1. - smoothstep(0.4, 1., abs(vX))) * mix(0.62, 1., k) * vEdge * uIn; gl_FragColor = vec4(mix(uCalm, uHot, k) * a, a); }';
const GLOW_VS = `${SHEET} uniform vec3 uHead; uniform float uWhich; varying vec2 vQ; varying float vK; void main() { vec4 w = uWhich < 0.5 ? uW1 : uW2; vK = w.z; vQ = position.xy * 2.; float s = length(modelMatrix[0].xyz); vec3 c = (modelMatrix * vec4(onto(w.xy), 1.)).xyz, f = normalize(uHead - c), r = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, r); c += (r * vQ.x + u * vQ.y) * uSize.z * s * 2.3 * (0.5 + 0.5 * w.z); gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.); }`;
const GLOW_FS = 'uniform vec3 uHot; uniform float uIn; varying vec2 vQ; varying float vK; void main() { float d = length(vQ); if (d > 1. || vK < 0.01) discard; float a = 0.42 * pow(1. - d, 2.) * min(1., vK) * uIn; gl_FragColor = vec4(uHot * a, a * 0.5); }';
function gridOf(W, L, nx = 32, ny = 22, fine = 3) {
  const at = [], dir = [], side = [], ix = [], line = (x0, y0, x1, y1, n) => { const o = at.length / 2, dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; at.push(x, y, x, y); dir.push(dx, dy, dx, dy); side.push(-1, 1); if (i) { const q = o + i * 2; ix.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } } };
  for (let i = 0; i <= nx; i++) { const x = (i / nx * 2 - 1) * W; line(x, -L, x, L, ny * fine); } for (let i = 0; i <= ny; i++) { const y = (i / ny * 2 - 1) * L; line(-W, y, W, y, nx * fine); } return { at, dir, side, ix };
}

export default {
  name: 'gravity', label: 'Gravity well', icon: 'SkillGravity', line: 'What matters most, seen from here?', rooms: ['graph'],
  how: { controller: 'Point at a node, hold the trigger and pull it down', hand: 'Pinch a node and pull it down', mouse: 'Drag a node down, or click it' },
  needs: kit => (kit.S.G.nodes.some((n, i) => !kit.S.G.hidden[i] && n.kind !== 'hub') ? null : 'There is no node on your canvas yet'),
  start(kit) {
    const { THREE, S, view, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, twist = createTwist(kit), dark = kit.theme !== 'light', n = S.G.nodes.length;
    let G = S.G, L = pack(G), all = pack(G, true), level = 3, wells = [], picked = false, clock = 0, turned = 0, asleep = false, lists = null; // wells: { i, id, src, u, w: its middle, du, dw: how far a hand draws it aside, p: how deep now, v, to, rank, d }
    const gone = i => G.hidden[i] || G.nodes[i].kind === 'hub', name = i => kit.nameOf(G.nodes[i].id) || G.nodes[i].category || 'this node', holds = new Map(); // drag id -> what a hand pulls

    // The sheet: across, away from the wearer and a little up, and the way things fall. All in the space of the graph.
    graph.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(graph.matrixWorld).invert(), mid = V(); { let k = 0; for (let i = 0; i < n; i++) if (!gone(i)) { mid.x += S.rest[i * 3]; mid.y += S.rest[i * 3 + 1]; mid.z += S.rest[i * 3 + 2]; k++; } mid.multiplyScalar(1 / (k || 1)); }
    const up = V().set(0, 1, 0).transformDirection(inv), away = w.copy(mid).applyMatrix4(graph.matrixWorld).sub(kit.head.pos).setY(0).normalize().clone().transformDirection(inv), right = V().crossVectors(away, up).normalize(), across = V().copy(away).multiplyScalar(Math.cos(TILT)).addScaledVector(up, Math.sin(TILT));
    const far = [], xs = [], ys = []; for (let i = 0; i < n; i++) if (!gone(i)) { v.fromArray(S.rest, i * 3).sub(mid); far.push(v.length()); xs.push(Math.abs(v.dot(right))); ys.push(Math.abs(v.dot(up) + v.dot(away) * 0.35)); } const q95 = l => l.sort((a, b) => a - b)[Math.floor((l.length - 1) * 0.95)] || 0, big = Math.max(...G.nodes.map((_, i) => (gone(i) ? 0 : view.radius(i))), 0.02);
    const wide = kit.space.room(), away_ = v.copy(mid).applyMatrix4(graph.matrixWorld).distanceTo(kit.head.pos) / kit.pose.scale, least = Math.max(0.5, q95(far), Math.sqrt(far.length) * big * 1.25), size = clamp(Math.min(wide.r - wide.l, 1.5) * 0.44 * away_ / WIDE, least, least * 2), W = size * WIDE, H = size * LONG, A = size * SPREAD, DROP = size * DEEP, kx = W * 0.8 / Math.max(0.05, q95(xs)), ky = H * 0.8 / Math.max(0.05, q95(ys)); mid.addScaledVector(up, size * 0.12);
    const base = new Float32Array(n * 2); for (let i = 0; i < n; i++) { v.fromArray(S.rest, i * 3).sub(mid); base[i * 2] = clamp(v.dot(right) * kx, -W * 0.94, W * 0.94); base[i * 2 + 1] = clamp((v.dot(up) + v.dot(away) * 0.35) * ky, -H * 0.94, H * 0.94); }
    const flat = layOut(base, [], A, big, gone, W * 0.95, H * 0.95), now = Float32Array.from(flat); let goal = flat, come = 0; const P = Float32Array.from(S.rest); let bothAt = null;

    const u = { uMid: { value: mid }, uR: { value: right }, uA: { value: across }, uUp: { value: V().copy(up).multiplyScalar(DROP) }, uW1: { value: new THREE.Vector4() }, uW2: { value: new THREE.Vector4() }, uSize: { value: V().set(W, H, A) }, uHead: { value: kit.head.pos }, uIn: { value: 0 }, uCalm: { value: V().set(...hexRgb(dark ? '#56808a' : '#7d9299')) }, uHot: { value: V().set(...hexRgb(dark ? '#2dd4bf' : '#0f8f86')) } };
    const g = gridOf(W, H), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(g.side.length * 3), 3)); geo.setAttribute('aAt', new THREE.Float32BufferAttribute(g.at, 2)); geo.setAttribute('aDir', new THREE.Float32BufferAttribute(g.dir, 2)); geo.setAttribute('aSide', new THREE.Float32BufferAttribute(g.side, 1)); geo.setIndex(g.ix);
    const sheet = effect(THREE, graph, geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: LINE_VS, fragmentShader: LINE_FS, side: THREE.DoubleSide, ...glow(THREE) }), 0.4), pools = [0, 1].map(k => effect(THREE, graph, new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { ...u, uWhich: { value: k } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, side: THREE.DoubleSide, ...glow(THREE) }), 0.3)), notes = createNotes(kit);
    view.labelBudget(0); notes.avoid(() => (lists ? [...wells.map(c => c.i), ...lists.top, ...lists.both.slice(0, 8)].map(i => place(i, V())) : []));

    const wellAt = (x, y, c) => c.p * funnel(Math.hypot(x - c.u - c.du, y - c.w - c.dw) / A), edge = x => { const t = clamp((Math.abs(x) - 0.8) / 0.2, 0, 1); return 1 - t * t * (3 - 2 * t); };
    /** How far the sheet hangs down there, as in the shader. */
    function high(x, y) { let h = 0; for (let k = 0; k < wells.length; k++) h += wellAt(x, y, wells[k]); return Math.min(1.35, h) * edge(x / W) * edge(y / H); }
    const place = (i, out) => out.fromArray(S.pos, i * 3);

    // ---------- what is pulled
    /** Middles that leave room for a whole well, two of them side by side. */
    function middles() {
      for (const c of wells) { c.u0 = clamp(flat[c.i * 2] * (wells.length > 1 ? 0.8 : 0.45), -W * 0.55, W * 0.55); c.w0 = clamp(flat[c.i * 2 + 1] * 0.3 + H * 0.2, 0, H * 0.4); }
      if (wells.length > 1) { const [a, b] = [...wells].sort((x, y) => x.u0 - y.u0 || x.i - y.i), least = size * 1.45, m = clamp((a.u0 + b.u0) / 2, -W * 0.1, W * 0.1); if (b.u0 - a.u0 < least) { a.u0 = m - least / 2; b.u0 = m + least / 2; } }
      for (const c of wells) { if (c.u === null) { c.u = flat[c.i * 2]; c.w = flat[c.i * 2 + 1]; } }
    }
    function work() {
      for (const c of wells) if (c.go !== REACH[level]) { c.go = REACH[level]; c.rank = rankFrom(L.sum[c.i] ? L : all, c.i, c.go); c.d = depths(c.rank, c.i); } middles(); goal = layOut(base, wells.map(c => ({ i: c.i, u: c.u0, w: c.w0, d: c.d })), A, big, gone, W * 0.95, H * 0.95); if (!wells.length) goal = flat; asleep = false;
      const not = wells.map(c => c.i); lists = wells.length ? { top: heaviest(wells.length > 1 ? wells[0].rank.map((x, i) => (x + wells[1].rank[i]) / 2) : wells[0].rank, not), both: wells.length > 1 ? [...G.nodes.keys()].filter(i => !gone(i) && !not.includes(i) && wells.every(c => c.d[i] >= BOTH)).sort((a, b) => Math.min(...wells.map(c => c.d[b])) - Math.min(...wells.map(c => c.d[a]))) : [] } : null;
      const both = new Set(lists?.both), top = new Set(lists?.top); kit.tint(wells.length ? G.nodes.map((_, i) => (not.includes(i) || top.has(i) && !both.has(i) ? null : both.has(i) ? '#ffc24d' : wells.some(c => c.d[i] >= 0.3) ? null : dark ? '#55606a' : '#a9b2b8')) : null); say(); kit.repaint(); kit.touch();
    }
    function say() {
      const share = i => { const x = wells.length > 1 ? Math.max(...wells.map(c => c.rank[i])) : wells[0].rank[i]; return x >= 0.0095 ? `${Math.round(x * 100)}%` : 'under 1%'; }, edgeOf = dark ? '#2dd4bf' : '#148f8a', list = wells.map((c, k) => ({ key: 'w' + c.id, text: `${k ? 'Second well' : 'Well'}: ${short(name(c.i), 24)}`, edge: '#ffffff', at: o => place(c.i, o), gap: big * 1.5 }));
      if (!dark) for (const x of list) x.edge = '#303030';
      if (lists) { const seen = lists.both.slice(0, wells.length > 1 ? 3 : 0); if (seen.length) list.push({ key: 'both', text: `${plural(lists.both.length, 'node')} matter${lists.both.length === 1 ? 's' : ''} to both`, edge: '#ffc24d', at: o => { if (!wells[1]) return false; o.set(0, 0, 0); for (const i of seen) o.add(place(i, v)); return o.multiplyScalar(1 / seen.length); }, gap: big * 3 }); for (const i of [...new Set([...seen, ...lists.top])].slice(0, TOP + (wells.length > 1 ? 1 : 0))) list.push({ key: 'n' + i, text: `${short(name(i), 22)}  ${share(i)}`, edge: seen.includes(i) ? '#ffc24d' : edgeOf, at: o => place(i, o), gap: big }); }
      notes.set(list);
    }
    /** A node starts to pull. The well that was only an example makes place; a third one takes the place of the older one. */
    function sink(i, src, to) {
      if (gone(i)) { kit.refuse(G.hidden[i] ? 'This node is filtered out' : 'Those nodes are not on your canvas', { src }); return null; } const had = wells.find(c => c.i === i); if (had) { picked = true; if (to !== undefined) had.to = to; asleep = false; return had; }
      if (!picked) wells = []; else if (wells.length > 1) { const free = wells.findIndex(c => ![...holds.values()].some(h => h.c === c)); wells.splice(Math.max(0, free), 1); } picked = true; const c = { i, id: G.nodes[i].id, u: null, w: 0, du: 0, dw: 0, p: 0, v: 0, to: to ?? 0.12, u0: 0, w0: 0, go: 0, rank: null, d: null }; wells.push(c); work(); return c;
    }
    function tell(c) { const one = lists?.top[0]; if (one === undefined) kit.say({ text: `${name(c.i)} has no links on your canvas, so nothing hangs on it`, ms: 6000 }); else kit.say({ text: `The percentage: how often a random walk along the links from ${short(name(c.i), 24)} is at that node. Deeper is more.${left()}`, ms: 8000 }); }
    const left = () => (wells.every(c => L.sum[c.i]) && G.nodes.some((x, i) => !G.hidden[i] && isAccount(x)) ? ' Accounts are left out: they hold everything.' : '');
    function reach(by, src) { const to = clamp(level + by, 0, REACH.length - 1); if (to === level) { kit.cue('refused', { src }); return; } level = to; kit.cue('notch', { src }); work(); }
    function clear() { wells = []; picked = true; holds.clear(); work(); notes.set([]); kit.cue('clear'); }

    // ---------- hands
    const rayAt = (ray, d, out) => out.fromArray(ray.d).multiplyScalar(d).add(w.fromArray(ray.o));
    function pull(i) { const h = holds.get(i.id); if (!h) return; h.src = i.src; if (!i.ray) return; rayAt(i.ray, h.dist, v).sub(h.from); const s = kit.pose.scale, at = handAt(kit, kit.source(i.src), w), arm = at && h.hand ? (h.hand.y - at.y) * ARM : 0; h.c.to = clamp(h.base + (arm - v.y) / (DROP * s), 0.04, MOST); h.c.du = clamp(v.dot(h.right) / s, -A, A); asleep = false; }
    const nodeOf = h => (h?.on === 'node' || h?.on === 'badge' ? G.index.get(h.id) ?? G.index.get(G.groupOf.get(h.id)) ?? -1 : -1);

    function frame(dt) {
      clock += dt; dt = Math.min(dt, 0.05); const moving = !asleep; for (const h of holds.values()) { const s = kit.source(h.src); if (!s) continue; turned += twist.step(s); const need = h.set ? TURN : FREE; if (Math.abs(turned) > need) { const by = Math.sign(turned); turned -= by * need; h.set = true; reach(-by, h.src); } } // clockwise, as the wearer sees it, is further
      let most = 0; const calm = still(), k = calm ? 1 : 1 - Math.exp(-dt * 6); come = calm ? 1 : Math.min(1, come + dt / 0.9); if (come < 1) most = 1;
      for (const c of wells) { const held = [...holds.values()].some(h => h.c === c); if (calm) { c.p = c.to; c.v = 0; } else for (let t = 0; t < 4; t++) { const e = dt / 4; c.v += ((c.to - c.p) * (held ? 900 : 95) - c.v * (held ? 60 : 8)) * e; c.p += c.v * e; } if (!held) { c.du -= c.du * k; if (c.p < 0.02) c.p = 0; } c.u += (c.u0 - c.u) * k; c.w += (c.w0 - c.w) * k; most = Math.max(most, Math.abs(c.v), Math.abs(c.to - c.p), Math.abs(c.u0 - c.u), Math.abs(c.w0 - c.w), Math.abs(c.du), held ? 1 : 0); }
      if (!asleep) {
        const e = come * come * (3 - 2 * come); for (let i = 0; i < n; i++) {
          const a = i * 2, b = i * 3; let x = now[a], y = now[a + 1]; const dx = goal[a] - x, dy = goal[a + 1] - y; now[a] = x += dx * k; now[a + 1] = y += dy * k; const m = Math.abs(dx) + Math.abs(dy); if (m > most) most = m; for (let j = 0; j < wells.length; j++) if (wells[j].i === i) { now[a] = x = wells[j].u + wells[j].du; now[a + 1] = y = wells[j].w; }
          const h = high(x, y) * DROP; P[b] = S.rest[b] + (mid.x + right.x * x + across.x * y - up.x * h - S.rest[b]) * e; P[b + 1] = S.rest[b + 1] + (mid.y + right.y * x + across.y * y - up.y * h - S.rest[b + 1]) * e; P[b + 2] = S.rest[b + 2] + (mid.z + right.z * x + across.z * y - up.z * h - S.rest[b + 2]) * e;
        } if (most < 1e-3) asleep = true;
        [u.uW1, u.uW2].forEach((x, j) => { const c = wells[j]; if (c) x.value.set(c.u + c.du, c.w + c.dw, c.p, 0); else x.value.z = 0; }); u.uIn.value = e;
      }
      if (come > 0.6) notes.frame(dt, moving);
    }

    { const id = S.sel.nodes.has(S.sel.last?.id) ? S.sel.last.id : [...S.sel.nodes][0], i = id == null ? -1 : G.index.get(id) ?? -1; let best = i >= 0 && !gone(i) ? i : -1, most = -1; if (best < 0) for (const alone of [false, true]) { if (best >= 0) break; for (let k = 0; k < n; k++) if (!gone(k) && (alone || L.sum[k]) && all.sum[k] > most && (alone || !isAccount(G.nodes[k]))) { most = L.sum[k]; best = k; } } sink(best, null, FIRST); picked = false; }
    return {
      frame, get rate() { return 60; }, positions: () => P, hide: [], uses: id => [...holds.values()].some(h => h.src === id),
      changed(next, same) { if (!same || next.nodes.length !== n) return false; G = next; L = pack(G); all = pack(G, true); wells = wells.filter(c => !gone(c.i)); for (const [id, h] of holds) if (gone(h.c.i)) holds.delete(id); /* what is hidden pulls no more */ for (const c of wells) c.go = 0; work(); return true; },
      intent(i) {
        if (i.type === 'drag') {
          if (i.phase === 'start') { const k = nodeOf(i.hit); if (k < 0 || !['node', 'badge', 'carry'].includes(i.verb)) return false; const was = wells.find(c => c.i === k), c = sink(k, i.src, was ? undefined : 0.12); if (!c) return true; const at = kit.worldOf(k, V()), ray = i.from || i.ray; if (!ray) return true; const dist = at.distanceTo(v.fromArray(ray.o)); twist.reset(i.src); turned = 0; holds.set(i.id, { c, src: i.src, dist, from: rayAt(ray, dist, V()), base: was ? c.p : 0.12, hand: handAt(kit, kit.source(i.src), V()), right: V().copy(right).transformDirection(graph.matrixWorld) }); kit.cue('catch', i); pull(i); kit.touch(); return true; }
          const h = holds.get(i.id); if (!h) return ['node', 'badge', 'stroke'].includes(i.verb); if (i.phase === 'move') { pull(i); return true; } holds.delete(i.id); twist.reset(i.src); asleep = false; if (h.c.to < 0.1) { wells = wells.filter(c => c !== h.c); work(); } else { kit.cue('drop', i); tell(h.c); } kit.touch(); return true;
        }
        if (i.type === 'tap') { const k = nodeOf(i.hit); if (k < 0) return i.hit?.on !== 'panel'; const was = wells.find(c => c.i === k), c = sink(k, i.src, was && picked ? was.to > 0.9 ? 0.45 : 1.1 : PRESS); if (c) { kit.cue('drop', i); tell(c); kit.touch(); } return true; }
        return false;
      },
      paint(shown) {
        if (G !== S.G) return; const main = new Set(wells.map(c => c.i)), lit = new Set([...main, ...(lists?.top || []), ...(lists?.both || [])]); shown.selNodes = null; shown.halo = Uint8Array.from(G.nodes, (_, i) => (lit.has(i) ? 1 : 0)); shown.dim = null; shown.selCurves = null; shown.pathCurves = null;
        const on = c => lit.has(c.a) && lit.has(c.b); shown.haloCurves = Uint8Array.from(G.curves, c => (on(c) ? 1 : 0)); shown.dimCurves = Uint8Array.from(G.curves, c => (on(c) ? 0 : 1)); shown.curveHidden = Uint8Array.from(G.curves, (c, k) => (G.curveHidden?.[k] || c.labelAlways && !on(c) ? 1 : 0)); // a bundle has its word also when it is dim, and that would stand over the names
      },
      bar() {
        const k = kit.kind(), how = k === 'mouse' ? 'Drag a node down' : k === 'hand' ? 'Pinch a node, pull down' : 'Hold a node, pull it down', keys = [{ id: 'more', label: 'Reach +', icon: 'Plus', tip: 'What is further away counts more', off: !wells.length ? 'Press a node first' : level === REACH.length - 1 ? 'It reaches everything already' : null, do: () => reach(1) }, { id: 'less', label: 'Reach -', icon: 'Minus', tip: 'Only what is close counts', off: !wells.length ? 'Press a node first' : level ? null : 'Only the closest count already', do: () => reach(-1) }, { id: 'clear', label: 'Clear', icon: 'Refresh', tip: 'The sheet is flat again', off: wells.length ? null : 'It is flat already', do: clear }];
        if (!wells.length) return { text: 'A flat sheet: nothing pulls yet', sub: how, keys }; const top = lists.top[0], steps = Math.round(1 / (1 - REACH[level]));
        if (wells.length > 1) return { text: lists.both.length ? `${plural(lists.both.length, 'node')} on your canvas matter${lists.both.length === 1 ? 's' : ''} to both` : 'Nothing here matters much to both', sub: lists.both.length ? `Most: ${short(name(lists.both[0]), 30)}` : 'Reach + looks further along the links', keys };
        return { text: top === undefined ? `${short(name(wells[0].i), 22)} has no links here` : `${short(name(top), 26)} matters most`, sub: holds.size ? `${k === 'mouse' ? 'Reach + goes further' : 'Twist to reach further'}: now ${steps} links` : `To ${short(name(wells[0].i), 18)}. ${picked ? 'Now pull a second node' : how}`, keys };
      },
      /** For the tests. */
      state: () => ({ wells: wells.map(c => ({ i: c.i, p: c.p, to: c.to, u: c.u, w: c.w })), level, top: lists?.top || [], both: lists?.both || [], asleep, notes: notes.texts(), size, share: lists ? lists.top.map(i => wells[0].rank[i]) : [], held: holds.size, depth: lists ? lists.top.map(i => high(now[i * 2], now[i * 2 + 1])) : [] }),
      stop() { drop(sheet); pools.forEach(drop); notes.dispose(); kit.tint(null); view.labelBudget(kit.captions()); },
    };
  },
};
