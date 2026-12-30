// Onion: the k-core of the graph. Every node stands on a shell by how tightly it is tied to the rest, the loose ones outside. A pull of
// one hand takes the outer shell off, until only the core is left: the nodes that hold each other.
import { nearOf } from '../powers.js';
import { rgb } from './_draw.js';
import { short, strips } from './_fx.js';
import { holds, pressed } from './_hands.js';
import { GLOW, SHELL, lights } from './_mist.js';
import { createFacing, createTag } from './_tag.js';

export const PULL = { slack: 0.03, full: 0.18, off: 0.5 }; // metres of a hand that do nothing yet, metres for all of the way, and the part of it after which the shell does not come back
const WINDOW = 0.62, GAP = 2.5, FADE = 0.7, LOOSE = '#7d90a8', MIDDLE = '#ffb454', CORE = '#e5484d', SHOWN = 5; // WINDOW: the shells are open towards the wearer, cos of the angle; GAP: between two nodes, in radii; FADE: seconds until a shell is gone
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- which layer: pure ----------------------------------------------------------------
/** The neighbours of each node, each of them once, among what can be seen. */
export function tiesOf(G) { const gone = i => G.hidden[i] || G.grey?.[i]; return nearOf(G, { has: k => gone(G.curves[k].a) || gone(G.curves[k].b) || !!G.curveGrey?.[k] }).map(l => [...new Set(l.map(x => x.to))]); }
/** The core number of each node: the largest k for which it is part of a group where each has k links or more to the others. */
export function coresOf(ties) {
  const n = ties.length, deg = Int32Array.from(ties, l => l.length), core = new Int32Array(n), bins = []; for (let i = 0; i < n; i++) (bins[deg[i]] ||= []).push(i); const done = new Uint8Array(n); let k = 0, left = n;
  for (let d = 0; left > 0;) { const b = bins[d]; if (!b?.length) { d++; continue; } const i = b.pop(); if (done[i] || deg[i] !== d) continue; k = Math.max(k, d); core[i] = k; done[i] = 1; left--; for (const j of ties[i]) if (!done[j] && deg[j] > 0) { deg[j]--; (bins[deg[j]] ||= []).push(j); if (deg[j] < d) d = deg[j]; } }
  return core;
}
/**
 * The layers from the outside in: { layers: [{ k, nodes }], at: the layer of each node or -1, rounds }. The last one is the core.
 * Where all are equally tight, as in a tree, the loose ends come off round by round instead: rounds is true then.
 */
export function layersOf(G, ties = tiesOf(G)) {
  const n = G.nodes.length, at = new Int32Array(n).fill(-1), here = i => !G.hidden[i] && !G.grey?.[i], core = coresOf(ties), ks = [...new Set([...core].filter((_, i) => here(i)))].sort((a, b) => a - b); let layers = ks.map(k => ({ k, nodes: [] })), rounds = false; const of = new Map(ks.map((k, i) => [k, i])); for (let i = 0; i < n; i++) if (here(i)) layers[of.get(core[i])].nodes.push(i);
  if (layers.length === 1 && layers[0].k === 1) { const left = new Set(layers[0].nodes), out = []; while (left.size && out.length < 12) { const ends = [...left].filter(i => ties[i].reduce((s, j) => s + (left.has(j) ? 1 : 0), 0) <= 1); if (!ends.length || ends.length === left.size) break; out.push({ k: 1, nodes: ends }); ends.forEach(i => left.delete(i)); } if (out.length && left.size) { layers = [...out, { k: 1, nodes: [...left] }]; rounds = true; } }
  layers.forEach((l, j) => l.nodes.forEach(i => { at[i] = j; })); return { layers, at, rounds };
}
/** What holds a layer, in words. */
export const heldBy = (l, rounds, one = l.nodes.length === 1) => (rounds ? `${one ? 'a loose end' : 'loose ends'}` : l.k === 0 ? `${one ? 'has' : 'have'} no link at all` : l.k === 1 ? `${one ? 'hangs' : 'hang'} on by one link` : `${one ? 'has' : 'have'} ${l.k} links inwards at most`);
const wereHeld = (l, rounds) => (rounds ? 'were loose ends' : l.k === 0 ? 'had no link at all' : l.k === 1 ? 'hung on by one link' : `had ${l.k} links inwards at most`);
/** The core in words. */
export function coreText(l, ties) { const n = l.nodes.length, all = new Set(l.nodes); if (n === 1) return 'one node'; let least = Infinity; for (const i of l.nodes) least = Math.min(least, ties[i].reduce((s, j) => s + (all.has(j) ? 1 : 0), 0)); return least === n - 1 ? 'all linked to each other' : least < 1 ? 'nothing holds them together' : `each has ${least} or more links to the others`; }

// ---------- where they stand: pure ------------------------------------------------------------
/** n directions, evenly over a ball that is open around `front` (cos of the half angle, 1: closed). */
export function shell(n, front, open) { const out = [], part = (1 + open) / 2, all = Math.max(n, Math.ceil(n / part)); for (let extra = 0; out.length < n; extra++) { out.length = 0; const m = all + extra; for (let i = 0; i < m && out.length < n; i++) { const y = 1 - 2 * (i + 0.5) / m, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)]; if (d[0] * front[0] + d[1] * front[1] + d[2] * front[2] <= open) out.push(d); } if (extra > n + 50) break; } return out; }
/** Gives each node the free place that lies most in its direction. want: [[x, y, z]] unit vectors. */
export function seat(want, places) { const free = places.slice(), out = []; for (const w of want) { let best = 0, most = -9; for (let i = 0; i < free.length; i++) { const p = free[i], d = p[0] * w[0] + p[1] * w[1] + p[2] * w[2]; if (d > most) { most = d; best = i; } } out.push(free[best]); free[best] = free[free.length - 1]; free.pop(); } return out; }
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
/** A direction for each node and how far out it is: { dir: Float32Array, far: Float32Array (1 = on its shell), radii: of each layer }. mid, rest: where they stood. R: of the outermost shell. size: radius of a node. */
export function place({ layers, at }, ties, rest, mid, front, R, size) {
  const n = at.length, dir = new Float32Array(n * 3), far = new Float32Array(n).fill(1), L = layers.length, own = i => unit([rest[i * 3] - mid[0], rest[i * 3 + 1] - mid[1], rest[i * 3 + 2] - mid[2]]) || [0, 1, 0], gap = size * GAP, set = new Uint8Array(n);
  const core = layers[L - 1].nodes, need = Math.cbrt(core.length / 0.55) * gap / 2, rc = L === 1 ? R * 0.8 : clamp(need, core.length < 2 ? 0.02 : R * 0.2, R * 0.55), radii = layers.map((_, j) => (L === 1 ? rc : rc + (R - rc) * ((L - 1 - j) / (L - 1)) ** 0.8));
  { const ball = core.length > 14, pts = core.length < 2 ? [[0, 0, 0]] : shell(core.length, front, 1), got = seat(core.map(own), pts); core.forEach((i, k) => { dir.set(got[k], i * 3); far[i] = ball ? Math.cbrt((k * 0.618034 % 1) * 0.9 + 0.1) : 1; set[i] = 1; }); }
  for (let j = L - 2; j >= 0; j--) {
    const todo = new Set(layers[j].nodes), order = [], want = new Map(); let ring = layers[j].nodes.filter(i => ties[i].some(t => set[t]));
    while (todo.size) { if (!ring.length) ring = [todo.values().next().value]; for (const i of ring) todo.delete(i); const next = new Set(); for (const i of ring) { const s = [0, 0, 0], o = own(i); let m = 0; for (const t of ties[i]) if (set[t]) { const w = want.get(t) || [dir[t * 3], dir[t * 3 + 1], dir[t * 3 + 2]]; s[0] += w[0]; s[1] += w[1]; s[2] += w[2]; m++; } want.set(i, unit([s[0] / (m || 1) + o[0] * 0.8, s[1] / (m || 1) + o[1] * 0.8, s[2] / (m || 1) + o[2] * 0.8]) || o); order.push(i); for (const t of ties[i]) if (todo.has(t)) next.add(t); } for (const i of ring) set[i] = 1; ring = [...next]; } // outwards from what is tied to the inside, so that links are short and do not cross
    const m = order.length, open = m < 6 ? 0.3 : WINDOW, crowd = m * gap * gap / (4 * Math.PI * radii[j] ** 2 * (1 + open) / 2 * 0.8), got = seat(order.map(i => want.get(i)), shell(m, front, open)), step = j + 1 < L ? (radii[j] - radii[j + 1]) * 0.45 : 0; order.forEach((i, k) => { dir.set(got[k], i * 3); if (crowd > 1) far[i] = 1 - (k % 3) / 2 * step / radii[j]; }); // too many for one ball: three close to each other
  }
  return { dir, far, radii };
}
/** How large each shell is when `off` layers are gone: what is left grows into the free room. */
export function sizes(radii, off, R) { const L = radii.length, out = radii[Math.min(off, L - 1)], to = off >= L - 1 ? R * 0.86 : R * 0.97, k = Math.max(1, to / Math.max(out, 1e-3)); return radii.map(r => r * k); }

// ---------- the skill -----------------------------------------------------------------------------
export default {
  name: 'onion', label: 'Onion', icon: 'SkillOnion', line: 'What is left in the core?', rooms: ['graph'],
  how: { controller: 'Squeeze the grip and pull: the outer layer comes off. Or press on a node of it', hand: 'Pinch or grab, and pull: the outer layer comes off', mouse: 'Click a node of the outer layer, and the layer comes off' },
  needs: kit => (kit.S.G.nodes.some((_, i) => !kit.S.G.hidden[i] && !kit.S.G.grey?.[i]) ? null : 'There is no node on your canvas yet'),
  start(kit) {
    const { THREE, S } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), q = new THREE.Quaternion(), face = createFacing(kit), dark = kit.theme !== 'light', still = () => !!kit.prefs.reduceMotion, light = lights(kit, 16, { order: 0.4 }), lines = strips(THREE, kit.graph, 32, kit.head.pos, 4);
    let G = null, ties, T, P, goal, R = 1, mid = [0, 0, 0], off = 0, tags = [], masks = null, pull = null, clock = 0, gone = -9, now = [], flung = [], hiddenYet = true, asked = -1, turned = false; // off: how many layers are gone; now: the radius of each shell as it is drawn; flung: the way each layer went
    const taken = new Set(), last = () => T.layers.length - 1, left = n => { let s = 0; for (let j = n; j < T.layers.length; j++) s += T.layers[j].nodes.length; return s; }, colors = () => T.layers.map((_, j) => (j === last() ? CORE : mix(LOOSE, MIDDLE, last() < 2 ? 0.35 : j / (last() - 1))));

    function load() {
      G = S.G; ties = tiesOf(G); T = layersOf(G, ties); off = Math.min(off, last()); const rest = S.rest, lo = [9, 9, 9], hi = [-9, -9, -9]; G.nodes.forEach((_, i) => { if (T.at[i] < 0) return; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], rest[i * 3 + c]); hi[c] = Math.max(hi[c], rest[i * 3 + c]); } }); mid = lo.map((x, c) => (x + hi[c]) / 2);
      let size = 0.03; for (const l of T.layers) for (const i of l.nodes) size = Math.max(size, kit.view.radius(i)); size = Math.min(size, 0.06); kit.graph.updateWorldMatrix(true, false); face.update(); v.fromArray(mid); const away = face.at(v), front = face.f.toArray(), many = Math.max(...T.layers.map(l => l.nodes.length));
      R = clamp(Math.max((hi[1] - lo[1]) * 0.56, (hi[0] - lo[0]) * 0.4, Math.sqrt(many / 7) * size * GAP), 0.32, Math.max(0.35, away - 0.7 / kit.pose.scale)); P = place(T, ties, rest, mid, front, R, size); goal = Float32Array.from(rest); now = P.radii.map(() => R * 1.1); flung = T.layers.map((_, j) => flung[j] || null); aim(); paintMasks(); kit.tint(G.nodes.map((_, i) => (T.at[i] < 0 ? null : colors()[T.at[i]]))); label();
    }
    /** Where all of them go. The layer that is being pulled follows the hand. */
    function aim() {
      const want = sizes(P.radii, off, R), k = pull?.k || 0, to = pull?.to; for (let j = 0; j < T.layers.length; j++) {
        const away = j < off, side = away ? flung[j] : j === off && k ? to : null, by = away ? R * 1.5 : k * R * 0.75, r = away ? R * 1.18 : want[j] * (j === off ? 1 + 0.12 * k : 1), sx = side ? side[0] * by : 0, sy = side ? side[1] * by : 0, sz = side ? side[2] * by : 0;
        for (const i of T.layers[j].nodes) { const o = i * 3, f = r * P.far[i]; goal[o] = mid[0] + P.dir[o] * f + sx; goal[o + 1] = mid[1] + P.dir[o + 1] * f + sy; goal[o + 2] = mid[2] + P.dir[o + 2] * f + sz; }
      }
    }
    function paintMasks() {
      const n = G.nodes.length, at = T.at, out = i => at[i] >= 0 && at[i] < off, core = off >= last(), all = hiddenYet; masks = { dim: Uint8Array.from(at, a => (a < off ? 1 : 0)), halo: null, selNodes: new Uint8Array(n), selCurves: null, dimCurves: Uint8Array.from(G.curves, c => (out(c.a) || out(c.b) ? 1 : 0)), haloCurves: null };
      if (all && off) masks.hidden = Uint8Array.from(at, (_, i) => (G.hidden[i] || out(i) ? 1 : 0)); masks.haloCurves = Uint8Array.from(G.curves, c => (at[c.a] === last() && at[c.b] === last() ? 1 : 0)); if (core && T.layers[last()].nodes.length <= 24 || asked >= 0) masks.halo = Uint8Array.from(at, (a, i) => (i === asked || core && a === last() && T.layers[last()].nodes.length <= 24 ? 1 : 0)); kit.repaint();
    }
    /** What stands beside each shell. The outermost ones, and always the core. */
    function label() {
      tags.forEach(t => t.tag.dispose()); tags = []; const L = last(), list = []; for (let j = off; j < L && list.length < SHOWN - 1; j++) list.push(j); list.push(L);
      const c = colors(); list.forEach((j, k) => { const l = T.layers[j], n = l.nodes.length; tags.push({ j, k, n: list.length, tag: createTag(kit, j === L ? `Core: ${plural(n, 'node')}` : T.rounds ? `Layer ${j + 1}: ${plural(n, 'loose end')}` : `Layer ${j + 1}: ${n.toLocaleString('en-US')} ${l.k === 0 ? 'with' : 'held by'} ${l.k === 0 ? 'no link' : plural(l.k, 'link')}`, { edge: c[j], deg: 2 }), rgb: rgb(c[j]) }); });
    }

    // ---------- on and off
    /** way: where the hand pulled, in the world. The layer goes to that side, never into the face. */
    function side(way) { if (way) w.copy(way); v.fromArray(mid); face.update(); face.at(v); if (way) { w.applyQuaternion(kit.graph.getWorldQuaternion(q).invert()); const x = w.dot(face.r), y = w.dot(face.u); if (Math.hypot(x, y) > 0.02) { const l = Math.hypot(x, y); return face.r.clone().multiplyScalar(x / l).addScaledVector(face.u, y / l).toArray(); } } return face.r.clone().multiplyScalar(0.96).addScaledVector(face.u, 0.28).toArray(); }
    function peel(i, way = null) {
      if (off >= last()) { kit.refuse('This is the core. Nothing looser is left', i); return false; } flung[off] = way || side(null); off++; pull = null; asked = -1; gone = clock; hiddenYet = still(); aim(); paintMasks(); label(); kit.say(''); kit.cue('whoosh', i || {}); kit.touch(); return true;
    }
    function back(i) { if (!off) { kit.refuse('Every layer is on', i); return false; } off--; pull = null; asked = -1; hiddenYet = true; aim(); paintMasks(); label(); kit.cue('drop', i || {}); kit.touch(); return true; }
    function keep() { const ids = T.layers[last()].nodes.map(i => G.nodes[i].id), text = `Selected the core: ${plural(ids.length, 'node')}`; kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 5000 }); }

    // ---------- hands
    /** Whether a ray goes through the onion, or close by. */
    function aimed(s) { if (!s?.ray) return false; v.fromArray(mid); kit.graph.localToWorld(v); w.fromArray(s.ray.o); v.sub(w); w.fromArray(s.ray.d); const t = v.dot(w); return t > 0 && v.addScaledVector(w, -t).length() < R * 1.15 * kit.pose.scale; }
    const shut = s => s.tracked && (pressed(s) || holds(kit, s)), was = new Map();
    function hands() {
      const list = kit.sources().filter(s => s.kind !== 'mouse'), both = list.length > 1 && list.every(s => s.tracked && (pressed(s) || s.kind !== 'hand' && holds(kit, s))); // the loose fist of a hand that rests stops no pull
      for (const s of list) {
        const on = shut(s), had = was.get(s.id); was.set(s.id, on); if (pull?.src === s.id) { if (both || !s.tracked) { if (both) release(true); continue; } if (!on) { release(); continue; } if (!kit.palm(s, v)) continue; v.sub(pull.at); const far = v.length(), k = clamp((far - PULL.slack) / PULL.full, 0, 1); if (k > 0.02) { const to = side(v); if (!pull.to || k < 0.9) pull.to = pull.to ? pull.to.map((x, c) => x + (to[c] - x) * 0.25) : to; } if (pull.k < PULL.off !== k < PULL.off) { kit.cue('notch', { src: s.id }); kit.touch(); } pull.k = off >= last() ? k * 0.2 : k; continue; }
        if (on && !had && !pull && !both && s.hit?.on !== 'panel' && (s.kind !== 'hand' && holds(kit, s) || aimed(s)) && kit.palm(s, v)) pull = { src: s.id, at: v.clone(), k: 0, to: null };
      }
      if (pull && pull.src !== 'mouse' && !list.some(s => s.id === pull.src)) release(true);
    }
    function release(no = false) { const p = pull; if (!p) return; pull = null; if (!no && p.k >= PULL.off && off < last()) { peel({ src: p.src }, p.to); return; } if (p.k > 0.05) { kit.touch(); if (!no && off >= last()) kit.refuse('This is the core. It holds together', { src: p.src }); } }
    let shown = '', big = 0;
    load(); kit.cue('whoosh');
    return {
      get rate() { return pull?.k ? 16 : still() ? 60 : clock - gone < 0.9 ? 5 : 4.5; }, positions: () => goal,
      frame(dt) {
        clock += dt; if (!pull || pull.src !== 'mouse') hands(); if (pull?.k || big) aim(); big = pull?.k || 0; if (off && !hiddenYet && clock - gone > FADE) { hiddenYet = true; paintMasks(); }
        const want = sizes(P.radii, off, R), k = still() ? 1 : 1 - Math.exp(-dt * 5), c = colors(), base = pull?.k || 0; face.update(); v.fromArray(mid); face.at(v); let n = 0; const L = last();
        light.put(n++, mid[0], mid[1], mid[2], Math.max(0.2, now[L] * 2.3), rgb(CORE), dark ? 0.55 : 0.22, GLOW); if (off < L) light.put(n++, mid[0], mid[1], mid[2], now[off] * 1.35, rgb(MIDDLE), dark ? 0.2 : 0.1, GLOW);
        for (let j = 0; j <= L; j++) { const away = j < off, fade = away ? clamp(1 - (clock - gone) / FADE, 0, 1) * (j === off - 1 ? 1 : 0) : 1, r = away ? R * 1.18 : want[j] * 1.06 + 0.02; now[j] += (r - now[j]) * k; if (n > 15 || fade <= 0) continue; const s = away ? flung[j] : j === off && base ? pull.to : null, by = away ? R * 1.5 * (1 - Math.exp(-(clock - gone) * 5)) : base * R * 0.75; light.put(n++, mid[0] + (s ? s[0] * by : 0), mid[1] + (s ? s[1] * by : 0), mid[2] + (s ? s[2] * by : 0), now[j], rgb(c[j]), (j === L ? 0.5 : j === off ? 0.75 : 0.45) * fade, SHELL); } light.done(n);
        lines.begin(); const out = now[off] || R; for (const t of tags) { // a label on the right for each shell, one under the other, with a line to its shell
          const y = t.n < 2 ? 0.55 : 0.8 - 1.45 * t.k / (t.n - 1), a = Math.asin(clamp(y * 0.8, -0.9, 0.9)), r = now[t.j], ex = Math.cos(a) * r, ey = Math.sin(a) * r, far = face.at(v), half = t.tag.half[0] * far, x = Math.max(out, R * 0.75) * 1.1 + half + 0.06, ty = y * Math.max(out, R * 0.75) * 0.95; w.copy(v).addScaledVector(face.r, x).addScaledVector(face.u, ty); t.p ||= V(); t.p.copy(w); const A = v.clone().addScaledVector(face.r, ex).addScaledVector(face.u, ey).toArray(), B = v.clone().addScaledVector(face.r, x - half).addScaledVector(face.u, ty).toArray(); lines.add(A, B, t.rgb, 0.0025, 0.75);
        } const aside = base > 0.04 && pull.to && pull.to[0] * face.r.x + pull.to[1] * face.r.y + pull.to[2] * face.r.z > 0.1; lines.end(); if (aside) lines.mesh.visible = false; /* the layer comes this way */ for (const t of tags) { t.tag.mesh.visible = !aside; t.tag.place(face, t.p); }
        const key = `${off}/${pull && pull.k > PULL.off}`; if (key !== shown) { shown = key; kit.touch(); }
      },
      intent(i) {
        if (i.type === 'drag') {
          if (i.verb === 'both') return false; if (i.phase === 'start') { const s = kit.source(i.src), mine = i.kind === 'mouse' ? i.verb === 'node' : i.verb === 'carry' || i.verb === 'node' || i.verb === 'badge' || i.verb === 'turn' && aimed(s); if (!mine) return false; taken.add(i.id); if (i.kind === 'mouse') pull = { src: 'mouse', k: 0, to: null, from: i.ray?.d?.slice() }; return true; }
          if (!taken.has(i.id)) return false; if (i.kind === 'mouse' && pull?.src === 'mouse' && i.ray) { v.fromArray(i.ray.d).sub(w.fromArray(pull.from)); const k = clamp((v.length() - 0.02) / 0.16, 0, 1); if (k > 0.02) pull.to = side(v.multiplyScalar(2)); pull.k = pull.to ? k : 0; } if (i.phase === 'move') return true; taken.delete(i.id); if (i.kind === 'mouse') release(i.phase === 'cancel'); return true;
        }
        if (i.type === 'stick' && i.verb === 'zoom') { if (Math.abs(i.y) < 0.3 || i.phase === 'end') turned = false; else if (!turned && Math.abs(i.y) > 0.6) { turned = true; if (i.y > 0) peel(i); else back(i); } return true; } // towards the wearer: one off
        if (i.type !== 'tap') return false; if (!['node', 'badge'].includes(i.hit?.on)) { if (asked >= 0) { asked = -1; paintMasks(); kit.touch(); } return true; } const k = G.index.get(i.hit.id); if (k === undefined || T.at[k] < off) return true; if (T.at[k] === off && off < last()) { peel(i); return true; } asked = k; paintMasks(); kit.cue('select', i); kit.touch(); return true;
      },
      paint(shownNow) { if (G === S.G && masks) Object.assign(shownNow, masks); },
      undo() { if (!off) return false; back(); return true; },
      uses: id => pull?.src === id && pull.k > 0,
      bar() {
        const L = last(), core = T.layers[L], keys = [{ id: 'peel', label: 'Peel', icon: 'CircleOutline', tip: 'Take the outer layer off', off: off >= L ? 'This is the core' : null, do: () => peel() }, { id: 'back', label: 'Put back', icon: 'ArrowCollapseAll', tip: 'Put the last layer back on', off: off ? null : 'Every layer is on', do: () => back() }, { id: 'keep', label: 'Keep the core', icon: 'Check', tip: `Select the ${plural(core.nodes.length, 'node')} of the core`, do: keep }];
        if (asked >= 0) { const j = T.at[asked]; return { text: `${short(kit.nameOf(G.nodes[asked].id), 24)} is in ${j === L ? 'the core' : `layer ${j + 1}`}`, sub: `It has ${plural(ties[asked].length, 'link')} on your canvas`, keys }; }
        if (!L) return { text: core.nodes.length === 1 ? 'One node, no layers' : 'No layers: all are equally tight', sub: `${plural(core.nodes.length, 'node')}, ${coreText(core, ties)}`, keys }; const next = T.layers[off];
        if (off >= L) return { text: `The core of your canvas: ${core.nodes.length.toLocaleString('en-US')}`, sub: `${coreText(core, ties)[0].toUpperCase()}${coreText(core, ties).slice(1)}`, keys };
        if (pull?.k > PULL.off) return { text: 'Let go: it comes off', sub: `${plural(next.nodes.length, 'node')} ${heldBy(next, T.rounds)}`, keys };
        if (!off) return { text: `${plural(L, 'layer')} round a core of ${core.nodes.length.toLocaleString('en-US')}`, sub: `Outside: ${next.nodes.length.toLocaleString('en-US')} ${T.rounds ? '' : 'that '}${heldBy(next, T.rounds)}`, keys };
        const was_ = T.layers[off - 1]; return { text: `Layer ${off} off: ${left(off).toLocaleString('en-US')} of ${left(0).toLocaleString('en-US')} left`, sub: `${was_.nodes.length.toLocaleString('en-US')} ${wereHeld(was_, T.rounds)}. Pull again`, keys };
      },
      changed(g, same) { load(); kit.touch(); return true; },
      /** For the tests. */
      state: () => ({ off, layers: T.layers.map(l => ({ k: l.k, n: l.nodes.length })), at: [...T.at], rounds: T.rounds, pull: pull && { src: pull.src, k: pull.k }, R, mid, hidden: hiddenYet, tags: tags.map(t => t.tag.text) }),
      stop() { tags.forEach(t => t.tag.dispose()); light.dispose(); lines.mesh.removeFromParent(); lines.mesh.geometry.dispose(); lines.mesh.material.dispose(); },
    };
  },
};
function mix(a, b, t) { const x = rgb(a), y = rgb(b); return '#' + x.map((c, i) => Math.round((c + (y[i] - c) * clamp(t, 0, 1)) * 255).toString(16).padStart(2, '0')).join(''); }
