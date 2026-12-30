// Fault lines: both hands take hold and pull apart, and the graph cracks into the groups that it is made of. Pulled further, the pieces
// crack again. The links between the pieces glow: those are what holds it together. Hands pushed together heal it.
// The pieces come from the Louvain method: groups with many links inside and few to the others. Only links on the canvas count.
import { nearOf } from '../powers.js';
import { effect, glow, short, strips } from './_fx.js';
import { bothHands, handAt, holds, pressed } from './_hands.js';
import { rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';

const HUES = ['#ff8a3c', '#38bdd1', '#a98bff', '#4fd07a', '#ff7fb8', '#ffd24a', '#6ea8ff', '#e8745f', '#8fd6b4', '#c9a27a'], DARK = ['#c65a10', '#0f7f92', '#6a45cf', '#1f8a48', '#c03a7c', '#9a7400', '#2d66c4', '#b03f2b', '#3f8a68', '#855f38'], AMBER = '#ffb347', AMBER_LIGHT = '#c86a00';
const STEP = 0.13, FLOOR = 0.35, LEVELS = 6, TAGS = 8, SMALL = 3, SLICE = 5; // metres the hands move apart for one more crack; below this much of the first crack it heals; the most cracks; how many pieces get a sign; a piece needs so many nodes; ms of a frame for the maths
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- the pieces: pure ----------
/** The group of each node by the Louvain method: Int32Array. near: [[{ to }]]. ids: only among these. gamma: higher gives more and smaller groups. */
export function louvain(near, ids, gamma = 1) {
  const at = new Map(ids.map((i, k) => [i, k])); let n = ids.length, adj = ids.map((i, k) => { const m = new Map(); for (const { to } of near[i]) { const j = at.get(to); if (j !== undefined && j !== k) m.set(j, (m.get(j) || 0) + 1); } return m; }), self = new Float64Array(n), of = Int32Array.from({ length: n }, (_, k) => k);
  for (let round = 0; round < 12; round++) {
    const deg = adj.map((m, k) => { let s = self[k]; for (const w of m.values()) s += w; return s; }), all = deg.reduce((a, b) => a + b, 0); if (!all) break; const com = Int32Array.from({ length: n }, (_, k) => k), tot = Float64Array.from(deg); let moved = false;
    for (let pass = 0; pass < 20; pass++) {
      let did = 0; for (let k = 0; k < n; k++) {
        const w = new Map(); for (const [j, x] of adj[k]) w.set(com[j], (w.get(com[j]) || 0) + x); const old = com[k]; tot[old] -= deg[k]; let best = old, most = (w.get(old) || 0) - gamma * tot[old] * deg[k] / all;
        for (const [c, x] of w) { const gain = x - gamma * tot[c] * deg[k] / all; if (gain > most + 1e-9) { most = gain; best = c; } } tot[best] += deg[k]; if (best !== old) { com[k] = best; did++; moved = true; }
      } if (!did) break;
    }
    if (!moved) break; const name = new Map(); for (const c of com) if (!name.has(c)) name.set(c, name.size); const next = Array.from({ length: name.size }, () => new Map()), own = new Float64Array(name.size);
    for (let k = 0; k < n; k++) { const a = name.get(com[k]); own[a] += self[k]; for (const [j, x] of adj[k]) { const b = name.get(com[j]); if (a === b) own[a] += x; else next[a].set(b, (next[a].get(b) || 0) + x); } } of = of.map(c => name.get(com[c])); adj = next; self = own; n = name.size;
  }
  return of;
}
/** Every crack, one after the other, as a generator that rests between the steps: levels[k] = { of: piece of each node (-1: not shown), pieces: [[nodes]], largest first }. A crack only ever splits what is there, so the pieces stay the same ones. */
export function* cracks(G, near = nearOf(G)) {
  const n = G.nodes.length, shown = []; for (let i = 0; i < n; i++) if (!G.hidden[i]) shown.push(i); const levels = [levelOf(n, [shown])]; yield levels; if (shown.length < 4) return levels;
  // What hangs together at all comes first: a gap in the graph is the clearest line of all.
  let now = [shown], gamma = 0.35; for (let round = 0; round < 14 && levels.length <= LEVELS; round++, gamma *= 1.45) {
    const next = []; for (const ids of now) { if (ids.length < SMALL * 2) { next.push(ids); continue; } const of = louvain(near, ids, gamma * (round ? ids.length / shown.length : 1) ** 0.5), parts = new Map(); ids.forEach((i, k) => { if (!parts.has(of[k])) parts.set(of[k], []); parts.get(of[k]).push(i); }); next.push(...join(near, [...parts.values()])); yield levels; }
    const big = next.filter(p => p.length >= SMALL).length, was = levels.at(-1).pieces.filter(p => p.length >= SMALL).length; now = next; if (big > was) levels.push(levelOf(n, next)); if (big > 24) break;
  }
  return levels;
}
/** Crumbs of one or two nodes stay with the part that they have the most links to. Those with no link to any stay crumbs. */
export function join(near, parts) {
  const of = new Map(); parts.forEach((p, k) => p.forEach(i => of.set(i, k))); for (const p of [...parts].sort((a, b) => a.length - b.length)) { if (p.length >= SMALL || !p.length) continue; const k = of.get(p[0]), w = new Map(); for (const i of p) for (const { to } of near[i]) { const j = of.get(to); if (j !== undefined && j !== k) w.set(j, (w.get(j) || 0) + 1); } const best = [...w].sort((a, b) => b[1] - a[1])[0]; if (best) { for (const i of p) { of.set(i, best[0]); parts[best[0]].push(i); } p.length = 0; } }
  return parts.filter(p => p.length);
}
function levelOf(n, parts) { const pieces = parts.map(p => [...p]).sort((a, b) => b.length - a.length || a[0] - b[0]), of = new Int32Array(n).fill(-1); pieces.forEach((p, k) => p.forEach(i => { of[i] = k; })); return { of, pieces }; }
/** The links that go from one piece to another: { all: [index of curve], links: how many they are, as a bundle stands for several, pairs: [{ a, b, n, k }] with the thinnest first }. */
export function bridges(G, of) {
  const all = [], m = new Map(); let links = 0; G.curves.forEach((c, k) => { const a = of[c.a], b = of[c.b]; if (a === b || a < 0 || b < 0 || G.curveHidden?.[k]) return; const many = c.count || 1; all.push(k); links += many; const id = a < b ? `${a},${b}` : `${b},${a}`; if (!m.has(id)) m.set(id, { a: Math.min(a, b), b: Math.max(a, b), n: 0, k }); m.get(id).n += many; }); return { all, links, pairs: [...m.values()].sort((x, y) => x.n - y.n) };
}
/** Where the pieces drift: discs on a board, each near where it was, none over another, inside w times h. disc: [{ x, y, r }] as they are. Gives { at: [[x, y]], k: how much smaller all of it has to be }. */
export function apart(discs, w, h, gap = 0.1, room = 0.09) {
  let k = 1; const n = discs.length; let at = []; // they use all of the board: what lay close together before goes further apart
  const most = Math.max(0.01, ...discs.map(d => d.r)), wx = Math.max(1e-6, ...discs.map(d => Math.abs(d.x))), wy = Math.max(1e-6, ...discs.map(d => Math.abs(d.y))), sx = clamp((w / 2 - most) / wx, 0.6, 4), sy = clamp((h / 2 - most) / wy, 0.6, 4);
  for (let round = 0; round < 9; round++) {
    at = discs.map((d, i) => [d.x * sx + Math.cos(i * 2.4) * 1e-3, d.y * sy + Math.sin(i * 2.4) * 1e-3]); const r = discs.map(d => d.r * k); let worst = 0;
    for (let step = 0; step < 260; step++) {
      worst = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { let x = at[i][0] - at[j][0], y = (at[i][1] - at[j][1]); const need = r[i] + r[j] + gap * k, ny = need + room * k, d = Math.hypot(x / need, y / ny) || 1e-6; if (d >= 1) continue; worst = Math.max(worst, 1 - d); const push = (1 / d - 1) * 0.5 * 0.6, a = r[j] / (r[i] + r[j]), b = 1 - a; x *= push * 2; y *= push * 2; at[i][0] += x * a; at[i][1] += y * a; at[j][0] -= x * b; at[j][1] -= y * b; }
      for (let i = 0; i < n; i++) { at[i][0] = clamp(at[i][0] * 0.998, -Math.max(0, w / 2 - r[i]), Math.max(0, w / 2 - r[i])); at[i][1] = clamp(at[i][1] * 0.998, -Math.max(0, h / 2 - r[i] - room * k), Math.max(0, h / 2 - r[i])); } if (worst < 0.02) break;
    }
    if (worst < 0.06) break; k *= 0.88;
  }
  const fx = Math.min(1.7, ...at.map((p, i) => (w / 2 - discs[i].r * k) / (Math.abs(p[0]) || 1e-6))), fy = Math.min(1.7, ...at.map((p, i) => (h / 2 - discs[i].r * k - room * k) / (Math.abs(p[1]) || 1e-6))); // what room is left goes between them
  return { at: at.map(p => [p[0] * Math.max(1, fx), p[1] * Math.max(1, fy)]), k };
}
/** The outline of flat points, a little outside of them: a polygon with straight edges, like a shard. */
export function hull(pts, pad) {
  const around = pts.length < 90 ? 7 : 5, all = []; for (const [x, y] of pts) for (let k = 0; k < around; k++) all.push([x + Math.cos(k / around * 6.2832 + 0.4) * pad, y + Math.sin(k / around * 6.2832 + 0.4) * pad]); all.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => { const h = []; for (const p of list) { while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; const h = [...half(all), ...half(all.reverse())];
  const out = []; for (const p of h) if (!out.length || Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) > pad * 0.7) out.push(p); return out.length > 2 ? out : h;
}
/** What most of a piece is: { type, n }. */
export function mainType(G, ids) { const m = new Map(); for (const i of ids) { const c = G.nodes[i].category || 'No type'; m.set(c, (m.get(c) || 0) + 1); } const [type, n] = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]; return { type, n }; }
/** How far it is pulled after the hands moved from d0 to d metres apart. */
export const pullOf = (p0, d0, d, most) => clamp(p0 + (d - d0) / STEP, 0, most + 0.45);

export default {
  name: 'faults', label: 'Fault lines', icon: 'SkillFaults', line: 'Which groups are there, and what joins them?', rooms: ['graph'],
  how: { controller: 'Squeeze both grips and pull your hands apart: it cracks further. Push them together and it heals', hand: 'Pinch or make a fist with both hands and pull them apart: it cracks further. Push them together and it heals', mouse: 'Turn the wheel, or press More pieces' },
  needs: kit => { const G = kit.S.G; let n = 0; for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i]) n++; return n < 6 ? 'There are too few nodes on your canvas to break apart' : G.curves.some((_, k) => !G.curveHidden?.[k]) ? null : 'There are no links on your canvas that could hold it together'; },
  start(kit) {
    const { THREE, S, graph, head } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, light = () => kit.theme === 'light', amber = () => (light() ? AMBER_LIGHT : AMBER), hueOf = k => (light() ? DARK : HUES)[k % HUES.length];
    let G = null, near = null, job = null, levels = [], plans = [], level = 0, pull = 0, goal = null, P = null, hold = null, clock = 0, focus = -1, masks = null, tags = [], link = null, ready = false, colors = [], opened = false, turned = 0; const basis = new THREE.Matrix4(), inv = new THREE.Matrix4(), mid = V(), R = V(), U = V(), F = V(); const mine = new Set(), face = createFacing(kit);
    const beams = strips(THREE, graph, 1600, head.pos, 2), rims = strips(THREE, graph, 900, head.pos, 1); let glass = null, moved = 0, sway = 0;

    /** The board the pieces drift on: it faces the wearer, through the middle of the graph. Its measures are those of the graph. */
    function board() {
      graph.updateWorldMatrix(true, false); inv.copy(graph.matrixWorld).invert(); const scale = kit.pose.scale, room = kit.space.room(), c = Math.cos(room.g), s = Math.sin(room.g), at = (a, b, d) => kit.rig.localToWorld(V().set(a * d, b * d * c - d * s, -b * d * s - d * c)); // the free part of the view looks a little down
      let far = 0, n = 0; mid.set(0, 0, 0); for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i]) { mid.add(w.fromArray(S.rest, i * 3)); n++; } mid.divideScalar(n || 1); far = clamp(graph.localToWorld(w.copy(mid)).distanceTo(head.pos), 1.5, 2.1) /* a little nearer than the graph stood: it opens towards the wearer */; const l = Math.max(room.l, -0.78) , r = Math.min(room.r, 0.78), b = room.b + 0.13, t = Math.min(room.t - 0.08, room.b + 0.86);
      const o = at((l + r) / 2, (b + t) / 2, far), x = at((l + r) / 2 + 0.1, (b + t) / 2, far).sub(o).normalize(), y = at((l + r) / 2, (b + t) / 2 + 0.1, far).sub(o).normalize(); mid.copy(o).applyMatrix4(inv); R.copy(x).transformDirection(inv); U.copy(y).transformDirection(inv); F.crossVectors(R, U); return { w: (r - l) * far / scale, h: (t - b) * far / scale };
    }
    /** Where each node stands when the graph is cracked this far. */
    function planOf(k) {
      if (plans[k]) return plans[k]; const { pieces, of } = levels[k], B = plans.board, pos = Float32Array.from(S.rest), flat = i => { v.fromArray(S.rest, i * 3).sub(mid); return [v.dot(R), v.dot(U), v.dot(F)]; };
      const big = pieces.filter(p => p.length >= SMALL), crumbs = pieces.slice(big.length).flat(), sets = crumbs.length ? [...big, crumbs] : big, r0 = Math.max(0.01, kit.view.baseRadius?.(big[0]?.[0] ?? 0) || kit.view.radius(big[0]?.[0] ?? 0));
      const discs = sets.map((ids, s) => { const pts = ids.map(flat), c = [0, 1, 2].map(a => pts.reduce((q, p) => q + p[a], 0) / pts.length); const need = r0 * 1.7 * Math.sqrt(ids.length) + r0 * 0.6; // room for all of them side by side
        // The shape of a piece stays, only closer together: those that would lie on top of each other make room.
        const spread = Math.sqrt(pts.reduce((q, p) => q + (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2, 0) / pts.length) || 1, at = pts.map(p => [(p[0] - c[0]) / spread * need * 0.62, (p[1] - c[1]) / spread * need * 0.62]);
        if (at.length <= 500) for (let step = 0; step < 46; step++) { let hit = false; for (let a = 0; a < at.length; a++) for (let b = 0; b < a; b++) { let x = at[a][0] - at[b][0], y = at[a][1] - at[b][1]; const d = Math.hypot(x, y), want = r0 * 2.35; if (d >= want) continue; hit = true; if (d < 1e-6) { x = Math.cos(a * 2.4); y = Math.sin(a * 2.4); } else { x /= d; y /= d; } const q = (want - d) * 0.45; at[a][0] += x * q; at[a][1] += y * q; at[b][0] -= x * q; at[b][1] -= y * q; } if (step < 30) for (const p of at) { p[0] *= 0.975; p[1] *= 0.975; } if (!hit) break; }
        return { ids, at, x: c[0], y: c[1], r: Math.max(...at.map(p => Math.hypot(p[0], p[1]))) + r0 * 1.7, crumbs: s >= big.length }; });
      const { at, k: small } = apart(discs, B.w, B.h, r0 * 2.6, r0 * 2.6); discs.forEach((d, s) => { d.x = at[s][0]; d.y = at[s][1]; d.k = small; d.line = d.crumbs ? [] : hull(d.at.map(p => [p[0] * small, p[1] * small]), r0 * 1.75); d.low = Math.min(...d.at.map(p => p[1])) * small - r0 * 1.8; d.ids.forEach((i, j) => { w.copy(mid).addScaledVector(R, d.x + d.at[j][0] * small).addScaledVector(U, d.y + d.at[j][1] * small).toArray(pos, i * 3); }); });
      const cut = bridges(G, of), meet = new Map(); for (const x of cut.all) for (const i of [G.curves[x].a, G.curves[x].b]) meet.set(i, (meet.get(i) || 0) + (G.curves[x].count || 1)); const [node, n] = [...meet].sort((a, b) => b[1] - a[1])[0] || [-1, 0]; // the node that most of the links between the pieces go to
      return (plans[k] = { knot: cut.links > 3 && n >= cut.links * 0.6 ? { node, n } : null, pos, discs, of, big: big.length, crumbs: crumbs.length, small, r0, ...cut });
    }
    const plan = () => (level ? planOf(level) : null), most = () => levels.length - 1;
    function load() { G = S.G; near = nearOf(G); levels = []; plans = []; plans.board = board(); job = cracks(G, near); ready = false; level = 0; focus = -1; P = Float32Array.from(S.pos); link = null; colors = []; }
    /** One colour for a piece as long as it lasts: the largest part of a piece keeps the one of the whole. */
    function colorsOf(k) {
      if (colors[k]) return colors[k]; if (!k) return (colors[0] = [0]); const was = colorsOf(k - 1), taken = new Set(), used = new Map(), out = levels[k].pieces.map(ids => { const old = was[levels[k - 1].of[ids[0]]] ?? 0; if (!taken.has(old)) { taken.add(old); used.set(old, 1); return old; } return -1; }); let next = 0; for (let i = 0; i < out.length; i++) if (out[i] < 0) { while (taken.has(next)) next++; out[i] = next; taken.add(next); } return (colors[k] = out);
    }
    function clearTags() { tags.forEach(t => t.tag.dispose()); tags = []; if (glass) { glass.removeFromParent(); glass.geometry.dispose(); glass.material.dispose(); glass = null; } }
    /** Another number of pieces. */
    function crack(k, src) {
      k = clamp(k, 0, most()); if (k === level && P) return; const more = k > level; level = k; focus = -1; clearTags(); S.moving = true; moved = clock; if (k) { sign(); shards(); } mark(); kit.cue(more ? 'catch' : 'drop', { src }, { count: k, at: graph.localToWorld(w.copy(mid)).toArray() }); if (more) kit.cue('boom', { src }, { at: graph.localToWorld(w.copy(mid)).toArray(), pitch: 0.6, power: 0.35 }); kit.view.labelBudget(k ? 0 : kit.captions()); kit.touch();
    }
    /** What a piece is about: the type of most of it, else the node that most of it is linked to. */
    function title(ids) {
      const plain = t => short(t.replace(/^AWS(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2'), 24), { type, n } = mainType(G, ids); if (n >= ids.length * 0.5) return plain(type);
      const own = new Set(ids); let hub = -1, most = 0; for (const i of ids) { const seen = new Set(); for (const { to } of near[i]) if (own.has(to)) seen.add(to); if (seen.size > most) { most = seen.size; hub = i; } } return hub >= 0 && most >= ids.length * 0.35 ? `Around ${short(kit.nameOf(G.nodes[hub].id), 18)}` : `Mixed, mostly ${plain(type)}`;
    }
    function sign() {
      const p = plan(), hue = colorsOf(level); face.update(); const far = face.at(mid); p.discs.slice(0, p.big).slice(0, TAGS + 4).forEach((d, s) => { if (tags.length >= TAGS) return; const tag = createTag(kit, `${title(d.ids)}, ${d.ids.length}`, { edge: hueOf(hue[s]), deg: 1.9 }); tag.mesh.material.opacity = 0; const y = d.y + d.low; if (tags.some(t => Math.abs(t.d.x - d.x) < (t.tag.half[0] + tag.half[0]) * far * 1.04 && Math.abs(t.d.y + t.d.low - y) < tag.half[1] * far * 2.3)) return tag.dispose(); /* the sign of a larger piece stands there */ tags.push({ tag, d, s }); });
    }
    /** The ground of each piece: one mesh for all of them, in the colours of the pieces. */
    function shards() {
      const p = plan(), hue = colorsOf(level), pos = [], col = [], piece = []; p.discs.forEach((d, s) => { if (d.line.length < 3) return; const c = rgb(hueOf(hue[s])); for (let i = 0; i < d.line.length; i++) { for (const q of [[0, 0], d.line[i], d.line[(i + 1) % d.line.length]]) { pos.push(d.x + q[0], d.y + q[1], -p.r0 * 1.5); col.push(...c); piece.push(s); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(piece, 1)); glass = effect(THREE, graph, g, new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 }, uF: { value: -1 }, uT: { value: light() ? 0.2 : 0.17 } }, side: THREE.DoubleSide, ...glow(THREE), vertexShader: 'attribute vec3 aC; attribute float aS; uniform float uF; varying vec3 vC; varying float vK; void main() { vC = aC; vK = uF < -0.5 || abs(aS - uF) < 0.5 ? 1. : 0.3; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uK, uT; varying vec3 vC; varying float vK; void main() { float a = uK * uT * vK; gl_FragColor = vec4(vC * a, a); }' }), -1); basis.makeBasis(R, U, F).setPosition(mid); glass.matrixAutoUpdate = false; glass.matrix.copy(basis); glass.matrixWorldNeedsUpdate = true;
    }
    function mark() {
      const p = plan(); if (!p) { masks = null; kit.repaint(); return; } const ends = new Uint8Array(G.nodes.length), over = new Set(p.all); for (const k of p.all) { const c = G.curves[k]; if (focus < 0 || p.of[c.a] === focus || p.of[c.b] === focus) ends[c.a] = ends[c.b] = 1; }
      const few = p.all.length <= 60 || focus >= 0; masks = { halo: few ? ends : null, dim: focus >= 0 ? Uint8Array.from(G.nodes, (_, i) => (p.of[i] === focus || ends[i] ? 0 : 1)) : null, curveHidden: Uint8Array.from(G.curves, (_, k) => (G.curveHidden?.[k] || over.has(k) ? 1 : 0)), dimCurves: focus >= 0 ? Uint8Array.from(G.curves, c => (p.of[c.a] === focus ? 0 : 1)) : null, selNodes: null }; kit.repaint();
    }
    function draw() {
      const p = plan(); beams.begin(); rims.begin(); if (p) {
        const k = still() ? 1 : clamp((clock - moved) / 0.5, 0, 1), c = rgb(amber()), many = clamp(26 / Math.sqrt(p.all.length || 1) / 2.6, 0.22, 0.95), hue = colorsOf(level), A = [0, 0, 0], B = [0, 0, 0]; let n = 0;
        for (const x of p.all) { if (n++ > 1500) break; const q = G.curves[x], on = focus < 0 || p.of[q.a] === focus || p.of[q.b] === focus, a = q.a * 3, b = q.b * 3; for (let j = 0; j < 3; j++) { A[j] = S.pos[a + j]; B[j] = S.pos[b + j]; } beams.add(A, B, c, p.r0 * (p.all.length > 120 ? 0.05 : 0.09), k * (on ? focus >= 0 ? 0.95 : many : 0.05)); }
        p.discs.forEach((d, s) => { const h = rgb(hueOf(hue[s])), on = focus < 0 || focus === s ? 0.95 : 0.25; for (let i = 0; i < d.line.length; i++) { const a = d.line[i], b = d.line[(i + 1) % d.line.length]; for (const [q, o] of [[a, A], [b, B]]) { w.copy(mid).addScaledVector(R, (d.x + q[0]) * (1 + sway)).addScaledVector(U, (d.y + q[1]) * (1 + sway)).toArray(o); } rims.add(A, B, h, p.r0 * 0.07, k * on); } }); if (glass) { glass.matrix.copy(basis).scale(w.setScalar(1 + sway)); glass.matrixWorldNeedsUpdate = true; glass.material.uniforms.uK.value = k; glass.material.uniforms.uF.value = focus; }
      } beams.end(); rims.end();
    }
    // ---------- hands
    function grab() {
      const two = bothHands(kit); if (!two || two.some(s => !(holds(kit, s) || pressed(s)) || !hold && s.hit?.on === 'panel' && !(s.kind === 'hand' && holds(kit, s)) /* a pinch there presses a key, a fist does not */)) { if (hold && (hold.gone ??= clock) + 0.15 < clock) { hold = null; if (pull < FLOOR) { goal = 0; S.moving = true; } else pull = Math.min(level, most()); kit.touch(); } return; }
      const a = handAt(kit, two[0], v), d = a && handAt(kit, two[1], w) ? v.distanceTo(w) : null; if (d === null) return; if (!hold) { hold = { d, p: pull, ids: two.map(s => s.id) }; goal = null; kit.touch(); } hold.gone = null; if (ready) { pull = pullOf(hold.p, hold.d, d, most()); if (hold.p >= most() && d > hold.d) pull = most() + Math.min(0.45, (d - hold.d) / STEP); follow(hold.ids[0]); }
    }
    /** The pieces go by how far it is pulled. A little slack on both sides, so that a trembling hand does not flicker. */
    function follow(src) { const k = clamp(Math.floor(pull + 1 - FLOOR), 0, most()); if (k > level || k < level && pull < level - 1 + FLOOR - 0.12) crack(k, src); }
    const step = by => { goal = clamp((goal ?? Math.min(level, most())) + by, 0, most()); };
    function whole() { goal = 0; }
    function select(k, src) { if (!plan() || k === focus) k = -1; focus = k; mark(); kit.cue('notch', { src }); kit.touch(); }
    function keep() { const ids = plan().discs[focus].ids.map(i => G.nodes[i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, 'node')}`, ms: 5000 }); }
    function places() {
      const p = plan(), to = p ? p.pos : S.rest; if (!level && pull < 0.01 && !hold) return; // between two cracks the pieces already lean away from each other
      const more = still() ? 0 : level ? (hold ? clamp(pull - level, -0.5, 0.45) * 0.16 : 0) : pull * 0.10; for (let i = 0; i < to.length; i += 3) { const x = to[i] - mid.x, y = to[i + 1] - mid.y, z = to[i + 2] - mid.z; P[i] = mid.x + x * (1 + more); P[i + 1] = mid.y + y * (1 + more); P[i + 2] = mid.z + z * (1 + more); } sway = more;
    }
    load();
    return {
      get rate() { return still() ? 1e3 : hold ? 9 : 5; }, positions: () => (level || pull > 0.01 ? P : null), hide: [],
      changed(g, same) { if (!same) return false; const k = level; clearTags(); load(); opened = true; goal = k; return true; },
      frame(dt) {
        clock += dt; if (!ready) { const t = performance.now(); while (performance.now() - t < SLICE) { const x = job.next(); if (x.value) levels = x.value; if (x.done) { ready = true; kit.touch(); break; } } }
        if (ready && !opened) { opened = true; if (most()) goal = 1; else kit.say({ text: 'It is one single piece: there is no line to break it along', ms: 6000 }); } if (ready) grab();
        if (goal !== null && ready && !hold) { const d = goal - pull; pull = still() || Math.abs(d) < 0.03 ? goal : pull + Math.sign(d) * Math.min(Math.abs(d), dt * 1.7); follow(); if (pull === goal) { if (level !== goal) crack(goal); goal = null; } }
        if (turned && !hold && clock - turned > 0.35) { turned = 0; goal ??= level; } places(); draw(); if (tags.length) { face.update(); const p = plan(), k = clamp((clock - moved) / 0.6, 0, 1); for (const t of tags) { w.copy(mid).addScaledVector(R, t.d.x * (1 + sway)).addScaledVector(U, (t.d.y + t.d.low) * (1 + sway)); const far = face.at(w); w.addScaledVector(U, -far * 0.022).addScaledVector(F, p.r0 * 1.5); t.tag.place(face, w); t.tag.mesh.material.opacity = k * (focus < 0 || focus === t.s ? 1 : 0.35); } }
      },
      wheel(by) { if (!ready) return; const add = Math.log(by) * 1.6; goal = null; pull = clamp(pull + add, 0, most()); S.moving = true; follow(); turned = clock; },
      intent(i) {
        if (i.type === 'drag') { if (i.phase === 'start') { const take = i.verb === 'both' || i.verb === 'carry' && i.hit?.on !== 'handle' || !!hold; if (take) mine.add(i.id); return take; } if (!mine.has(i.id)) return false; if (i.phase !== 'move') mine.delete(i.id); return true; }
        if (i.type === 'gripped') return true; if (i.type !== 'tap' || i.hit?.on === 'panel') return false; if (hold) return true; const p = plan(), k = i.hit?.on === 'node' || i.hit?.on === 'badge' ? S.G.index.get(i.hit.id) ?? -1 : -1; if (k >= 0 && !p) { step(1); return true; } if (k >= 0 && p.of[k] >= 0 && p.of[k] < p.big) select(p.of[k], i.src); else if (focus >= 0) select(-1, i.src); return true;
      },
      paint(shown) { if (masks && G === S.G) Object.assign(shown, masks); },
      bar() {
        const p = plan(), kind = kit.kind(), pullOn = kind === 'mouse' ? 'Turn the wheel for more' : 'Pull your hands apart for more', keys = [{ id: 'more', label: '\u00a0More pieces\u00a0', icon: 'Plus', tip: 'It cracks once more', off: !ready ? 'Still looking for the lines' : level >= most() ? 'It does not break any further' : null, do: () => step(1) }, { id: 'less', label: '\u00a0Fewer pieces\u00a0', icon: 'Minus', tip: 'The last crack heals', off: level ? null : 'It is whole', do: () => step(-1) }, { id: 'whole', label: 'Whole', icon: 'ArrowCollapseAll', tip: 'All cracks heal', off: level ? null : 'It is whole', do: whole }];
        if (!ready) return { text: 'Looking for the fault lines', sub: 'On your canvas', keys }; if (!p) return most() ? { text: 'One piece', sub: kind === 'mouse' ? 'Turn the wheel to crack it' : 'Take hold with both hands and pull', keys } : { text: 'One single piece', sub: 'No line to break it along, on your canvas', keys };
        if (focus >= 0) { const d = p.discs[focus], { type, n } = mainType(G, d.ids), out = p.pairs.filter(x => x.a === focus || x.b === focus), links = out.reduce((s, x) => s + x.n, 0); keys[2] = { id: 'keep', label: '\u00a0Keep selected\u00a0', icon: 'Check', tip: 'Select this piece', do: keep }; return { text: n === d.ids.length ? `${n} ${short(type, 26)}` : `${plural(d.ids.length, 'node')}, ${n} ${short(type, 22)}`, sub: links ? `${plural(links, 'link')} to ${plural(out.length, 'other piece')} on your canvas` : 'No link to the rest of your canvas', keys }; }
        const loose = p.crumbs ? `, ${p.crumbs} loose` : ''; return { text: `${plural(p.big, 'piece')}${loose}, ${p.all.length ? `${plural(p.links, 'link')} between` : 'no link between'}`, sub: hold ? 'Push your hands together to heal it' : p.knot ? `On your canvas ${p.knot.n === p.links ? 'all' : `${p.knot.n} of them`} meet in ${short(kit.nameOf(G.nodes[p.knot.node].id), 16)}` : p.all.length ? `On your canvas. ${pullOn}` : 'They do not touch, on your canvas', keys };
      },
      uses: id => !!hold && hold.ids.includes(id),
      state: () => ({ ready, level, most: most(), pull, held: !!hold, pieces: plan()?.discs.slice(0, plan().big).map(d => d.ids.length) || [], crumbs: plan()?.crumbs || 0, links: plan()?.links || 0, focus, small: plan()?.small, sizes: levels.map(l => l.pieces.filter(p => p.length >= SMALL).length), busy: goal !== null, first: k => plan().discs[k].ids[0] }),
      stop() { clearTags(); for (const s of [beams, rims]) { s.mesh.removeFromParent(); s.mesh.geometry.dispose(); s.mesh.material.dispose(); } kit.view.labelBudget(kit.captions()); },
    };
  },
};
