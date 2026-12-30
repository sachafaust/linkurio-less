// Ghost links: links that are not there although much speaks for them, and real links that nothing else on the canvas is like.
// What speaks for a link is the neighbours that two nodes share. It is a guess from the shape of the graph, never a fact, and it says so.
import { bareFist, drop, effect, glow, short } from './_fx.js';
import { createTwist, handAt, holds } from './_hands.js';
import { createNotes, hexRgb, isAccount, plural } from './_notes.js';
import { createTag } from './_tag.js';

// ---------- pure ----------------------------------------------------------------------------
const BUSY = 60, DOUBT = 0.4; // a node with more links than this is no evidence: nearly everything shares it. DOUBT: a neighbour more that is not shared, so that two of two is less sure than nine of nine
/** Who is linked to whom, once for each pair: [Map of neighbour -> [curves]]. Without accounts, hubs and what is hidden. */
export function linksOf(G) {
  const off = i => G.hidden[i] || G.grey?.[i] || G.nodes[i].kind !== 'node' || isAccount(G.nodes[i]), near = G.nodes.map(() => new Map());
  G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k] || G.curveGrey?.[k] || off(c.a) || off(c.b)) return; for (const [x, y] of [[c.a, c.b], [c.b, c.a]]) { const l = near[x].get(y); if (l) l.push(k); else near[x].set(y, [k]); } }); return near;
}
const weight = d => 1 / Math.log(1 + Math.max(2, d)); // Adamic and Adar: a neighbour that few others have says more
/** How alike two nodes are: the weight of the neighbours they share against the weight of all they have, 0 to 1. not: a neighbour that does not count. shared: the neighbours, the rarest first; of: how many the two have together. */
export function alike(near, a, b, not = -1) {
  let both = 0, all = 0; const shared = []; let of = 0; for (const x of near[a].keys()) { if (x === not || x === b) continue; const w = weight(near[x].size); all += w; of++; if (near[b].has(x)) { both += w; if (near[x].size <= BUSY) shared.push(x); } } for (const x of near[b].keys()) if (x !== not && x !== a && !near[a].has(x)) { all += weight(near[x].size); of++; } shared.sort((x, y) => near[x].size - near[y].size || x - y); return { p: both / (all + DOUBT), shared, of };
}
/**
 * The links that one would expect: [{ a, b, p: 0 to 1, why: 'shared' | 'twin', shared: [nodes], of, twin }], the most likely first.
 * shared: a and b share neighbours, and nodes of their two kinds are linked elsewhere. Two of a kind that share all are alike, and need no link to each other. So for graphs in which only unlike kinds are linked there is
 * twin: b is linked to a node that is as good as a (its twin), but not to a itself.
 */
export function missing(G, near = linksOf(G), { least = 0.3, most = 400 } = {}) {
  const cat = i => G.nodes[i].category, tied = new Set(), key = (a, b) => (cat(a) < cat(b) ? `${cat(a)}\n${cat(b)}` : `${cat(b)}\n${cat(a)}`), n = near.length, found = new Map(), ones = new Map(), put = g => { if (single(g.a, g.b) || single(g.b, g.a)) return; const [a, b] = g.a < g.b ? [g.a, g.b] : [g.b, g.a], k = a * n + b, had = found.get(k); if (!had || g.p > had.p) found.set(k, g); };
  near.forEach((m, a) => { for (const b of m.keys()) tied.add(key(a, b)); }); const seen = new Set();
  for (let z = 0; z < n; z++) { if (near[z].size > BUSY) continue; const l = [...near[z].keys()]; for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) { const a = Math.min(l[i], l[j]), b = Math.max(l[i], l[j]), k = a * n + b; if (seen.has(k)) continue; seen.add(k); if (cat(a) === cat(b)) twins(a, b); if (!near[a].has(b) && tied.has(key(a, b))) { const s = alike(near, a, b); if (s.p >= least && s.shared.length > 1) put({ a, b, p: s.p, why: 'shared', shared: s.shared, of: s.of }); } } }
  // Where each of a kind has one of the other at most, like an address and its interface, one that has its own misses nothing.
  function single(x, y) { const k = `${cat(x)}\n${cat(y)}`; if (!ones.has(k)) { let top = 0, many = 0; for (let i = 0; i < n; i++) if (cat(i) === cat(x)) { let c = 0; for (const o of near[i].keys()) if (cat(o) === cat(y)) c++; if (c) many++; top = Math.max(top, c); } ones.set(k, top === 1 && many > 1); } return ones.get(k) && [...near[x].keys()].some(o => cat(o) === cat(y)); }
  function twins(a, b) { const s = alike(near, a, b); if (s.shared.length < 2) return; for (const [x, t] of [[a, b], [b, a]]) for (const y of near[t].keys()) { if (y === x || near[x].has(y)) continue; const w = alike(near, x, t, y); if (w.p >= least && w.shared.length > 1) put({ a: x, b: y, p: w.p, why: 'twin', shared: w.shared, of: w.of, twin: t }); } }
  return [...found.values()].sort((x, y) => y.p - x.p || y.shared.length - x.shared.length || x.a - y.a || x.b - y.b).slice(0, most);
}
/** Moves points that are too close together apart, inside a box of 2 W by 2 H: [[x, y]], changed in place. */
export function spread(at, gap, W, H, rounds = 90) {
  for (let r = 0; r < rounds; r++) { let go = false; for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) { let dx = at[i][0] - at[j][0], dy = (at[i][1] - at[j][1]) * 1.25, d = Math.hypot(dx, dy); if (d >= gap) continue; if (d < 1e-4) { dx = Math.cos(i * 2.4) * 1e-3; dy = Math.sin(i * 2.4) * 1e-3; d = 1e-3; } const k = (gap - d) / d * 0.5; at[i][0] += dx * k; at[j][0] -= dx * k; at[i][1] += dy * k * 0.8; at[j][1] -= dy * k * 0.8; go = true; } for (const p of at) { p[0] = clamp(p[0], -W, W); p[1] = clamp(p[1], -H, H); } if (!go) break; } return at;
}
/** The real links that nothing speaks for: [{ a, b, k: curve, p, n, of, kind, other }], the least likely first. Of the `of` nodes of the kind of a only n are linked to one of the kind of b, and a and b share nobody. */
export function odd(G, near = linksOf(G), { few = 4, share = 0.21 } = {}) {
  const cat = i => G.nodes[i].category, kinds = new Map(), has = new Map(), out = []; near.forEach((m, i) => { if (!m.size) return; kinds.set(cat(i), (kinds.get(cat(i)) || 0) + 1); for (const c of new Set([...m.keys()].map(cat))) has.set(`${cat(i)}\n${c}`, (has.get(`${cat(i)}\n${c}`) || 0) + 1); });
  near.forEach((m, a) => { for (const [b, curves] of m) { if (a > b) continue; if ([...m.keys()].some(x => near[b].has(x))) continue; let best = null; for (const [x, y] of [[a, b], [b, a]]) { const of = kinds.get(cat(x)), n = has.get(`${cat(x)}\n${cat(y)}`); if (of >= few && n / of <= share && (!best || n / of < best.p)) best = { a: x, b: y, k: curves[0], p: n / of, n, of }; } if (best) out.push(best); } });
  return out.sort((x, y) => x.p - y.p || y.of - x.of || x.a - y.a);
}

// ---------- light ---------------------------------------------------------------------------
const PIECES = 20, MOST = 60, DRAWN = 48, LABELS = 9, ODD = 3, ROWS = 6, STEP = 0.05, NOTCH = 0.17, SLACK = 0.3, CALM = 0.5, STAY = 0.07, REST = 0.25, VIOLET = '#b79cff', RED = '#ff6b5e', clamp = (x, a, b) => Math.max(a, Math.min(b, x)); // NOTCH: radians of the wrist for one step of the dial; SLACK: radians that a fist has to turn before the first one, and CALM: metres per second above which it does not count, because a relaxed hand on its way looks like a loose fist. So the dial begins where the fist stays: within STAY metres for REST seconds
const VS = `attribute vec3 aFrom, aTo; attribute vec4 aLook; uniform vec3 uHead; uniform float uRise; varying float vX, vAt, vLen, vOdd, vK, vHot, vT; void main() { // aLook: half the width, 1 for a real link, how much of it is there, 1 when it is pointed at
  float s = length(modelMatrix[0].xyz), t = position.x, u = 1. - t; vec3 a = (modelMatrix * vec4(aFrom, 1.)).xyz, b = (modelMatrix * vec4(aTo, 1.)).xyz, m = (a + b) * 0.5; float l = distance(a, b); vec3 c = m + (normalize(uHead - m) * 0.45 + vec3(0., uRise, 0.)) * l * (1. - aLook.y), p = a * u * u + c * 2. * u * t + b * t * t, go = (c - a) * u + (b - c) * t;
  vec3 f = uHead - p, x = cross(go, f); x /= max(length(x), 1e-6); float w = max(aLook.x * s, length(f) * 0.0017) * (1. + 0.5 * aLook.w); vX = position.y * 4.; p += x * vX * w; vT = t; vLen = l * 1.15 / w; vAt = t * vLen; vOdd = aLook.y; vK = aLook.z; vHot = aLook.w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (aLook.z < 0.01) gl_Position = vec4(2., 2., 2., 1.); }`;
const FS = `uniform vec3 uGhost, uRed; uniform float uNow, uDark; varying float vX, vAt, vLen, vOdd, vK, vHot, vT; void main() { float gap = 5.5, n = max(1., floor(vLen / gap + 0.5)), q = fract(vT * n - uNow * 0.25 * vHot) - 0.5, d = length(vec2(q * vLen / n, vX)), dot_ = 1. - smoothstep(0.95, 1.35, d), line = 1. - smoothstep(0.7, 1.15, abs(vX)), core = mix(dot_, line, vOdd), halo = pow(max(0., 1. - abs(vX) / 4.), 2.) * mix(0.2, 0.42 + 0.14 * sin(uNow * 3.), vOdd) * (1. + 0.7 * vHot) * smoothstep(0., 0.04, vT) * smoothstep(1., 0.96, vT);
  vec3 c = mix(uGhost, uRed, vOdd); float a = max(core, halo) * vK; if (a < 0.004) discard; gl_FragColor = vec4(mix(c, vec3(1.), core * (0.25 + 0.4 * vHot) * uDark) * a, a * mix(mix(1., 0.35, uDark), 1., core)); }`;
const DIAL_FS = 'uniform float uK, uIn; uniform vec3 uHue; varying vec2 vQ; void main() { float r = length(vQ), a = atan(vQ.x, vQ.y), h = 2.2, on = 1. - smoothstep(0.035, 0.06, abs(r - 0.84)), t = (a + h) / (2. * h), arc = step(abs(a), h), full = step(t, uK), knob = 1. - smoothstep(0.075, 0.1, distance(vQ, vec2(sin(uK * 2. * h - h), cos(uK * 2. * h - h)) * 0.84)), tick = step(abs(fract(t * 20. + 0.5) - 0.5), 0.09) * step(abs(r - 0.70), 0.035); vec3 c = mix(vec3(0.55, 0.6, 0.66), uHue, full); float k = max(on * arc * mix(0.4, 1., full), tick * arc * 0.5); c = mix(c, vec3(1.), knob); k = max(k, knob); gl_FragColor = vec4(c * k * uIn, k * uIn * 0.9); }';

export default {
  name: 'ghosts', label: 'Ghost links', icon: 'SkillGhosts', line: 'Which links are missing or odd?', rooms: ['graph'],
  how: { controller: 'Hold the grip and twist your wrist for more or fewer. Pull the trigger on a dotted link to see why', hand: 'Make a fist and twist it for more or fewer. Pinch a dotted link to see why', mouse: 'Click a dotted link to see why. More and Fewer are below' },
  needs: kit => { const G = kit.S.G, near = linksOf(G); return near.some(m => m.size > 1) ? null : 'It compares neighbors, and nothing on your canvas has two links yet'; },
  start(kit) {
    const { THREE, S, view, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), q = V(), still = () => !!kit.prefs.reduceMotion, dark = kit.theme !== 'light', n = S.G.nodes.length, twist = createTwist(kit), ghostHue = dark ? VIOLET : '#7a4fd6', redHue = dark ? RED : '#d0382b';
    let G = S.G, near, all = [], list = [], odds = [], strange = 0, level = 0.6, mode = 'ghosts', focus = null, hot = null, clock = 0, seen = null, turned = 0, holder = null, stickAt = -9, dialTill = -9, dialSrc = null, sign = null, signText = '';
    const name = i => kit.nameOf(G.nodes[i].id) || G.nodes[i].category || 'this node', pct = p => `${Math.round(p * 100)}%`, kind = i => G.nodes[i].category;

    // The graph a little flatter and as wide as the view lets it be, so that the arcs have room.
    graph.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(graph.matrixWorld).invert(), mid = V(); { let k = 0; for (let i = 0; i < n; i++) if (!G.hidden[i]) { mid.add(v.fromArray(S.rest, i * 3)); k++; } mid.multiplyScalar(1 / (k || 1)); }
    const up = V().set(0, 1, 0).transformDirection(inv), away = V().copy(mid).applyMatrix4(graph.matrixWorld).sub(kit.head.pos).setY(0).normalize().transformDirection(inv), right = V().crossVectors(away, up).normalize(), R = kit.space.room(), far = V().copy(mid).applyMatrix4(graph.matrixWorld).distanceTo(kit.head.pos) / kit.pose.scale, xs = [], ys = []; for (let i = 0; i < n; i++) if (!G.hidden[i]) { v.fromArray(S.rest, i * 3).sub(mid); xs.push(Math.abs(v.dot(right))); ys.push(Math.abs(v.dot(up))); }
    const q95 = l => l.sort((a, b) => a - b)[Math.floor((l.length - 1) * 0.97)] || 0.1, W = clamp((R.r - R.l) * 0.42, 0.35, 0.7) * far, H = clamp((R.t - R.b) * 0.36, 0.2, 0.42) * far, kx = clamp(W / q95(xs), 1, 2.4), ky = clamp(H / q95(ys), 0.8, 2), big = Math.max(0.02, ...G.nodes.map((_, i) => (G.hidden[i] ? 0 : view.radius(i))));
    const base = new Float32Array(n * 3), P = new Float32Array(n * 3), heart = V().copy(mid).addScaledVector(up, 0.04 * far); for (let i = 0; i < n; i++) { v.fromArray(S.rest, i * 3).sub(mid); base[i * 3] = v.dot(right) * kx; base[i * 3 + 1] = v.dot(up) * ky; base[i * 3 + 2] = v.dot(away) * 0.6; }
    const put = (i, x, y, z) => { v.copy(heart).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(away, z).toArray(P, i * 3); };
    /** What it is about stands in front with room between, the rest behind it. The one that is asked about stands as an answer: its ends at the sides, what they share between them. */
    function arrange() {
      for (let i = 0; i < n; i++) put(i, base[i * 3], base[i * 3 + 1], base[i * 3 + 2] + far * (focus ? 0.45 : 0.18)); const near_ = -far * 0.28;
      if (!focus) { const l = [...new Set(shown().flatMap(x => [x.a, x.b]))], at = l.map(i => [base[i * 3] * 0.8, base[i * 3 + 1] * 0.8]), w_ = W * 0.8, h = H * 0.8; spread(at, Math.min(big * 14, Math.sqrt(w_ * h * 5 / (l.length + 1))), w_, h); l.forEach((i, k) => put(i, at[k][0], at[k][1], near_ + (base[i * 3 + 2] * 0.2))); return; }
      const f = focus, w_ = W * 0.72, h = H * 0.72, many = (f.shared || []).slice(0, ROWS), step = Math.min(h * 1.5 / Math.max(1, many.length), big * 3.6); if (f.odd) { put(f.a, -w_ * 0.7, 0, near_); put(f.b, w_ * 0.7, 0, near_); return; }
      if (f.why === 'shared') { put(f.a, -w_ * 0.7, 0, near_); put(f.b, w_ * 0.7, 0, near_); many.forEach((i, k) => put(i, 0, h * 0.12 - k * step, near_)); } else { const y = -h * 0.35; put(f.a, -w_ * 0.8, y, near_); put(f.twin, w_ * 0.3, y, near_); put(f.b, w_ * 0.8, h * 0.42, near_); many.forEach((i, k) => put(i, -w_ * 0.25, y + ((many.length - 1) / 2 - k) * step, near_)); }
    }

    const geo = new THREE.InstancedBufferGeometry(), pos = [], ix = []; for (let i = 0; i <= PIECES; i++) { pos.push(i / PIECES, -1, 0, i / PIECES, 1, 0); if (i) { const o = i * 2; ix.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); } } geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(ix); geo.instanceCount = 0;
    const at = Object.fromEntries([['aFrom', 3], ['aTo', 3], ['aLook', 4]].map(([k, size]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return [k, a]; })), u = { uRise: { value: 0.5 }, uHead: { value: kit.head.pos }, uNow: { value: 0 }, uDark: { value: dark ? 1 : 0 }, uGhost: { value: V().set(...hexRgb(ghostHue)) }, uRed: { value: V().set(...hexRgb(redHue)) } };
    const arcs = effect(THREE, graph, geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, ...glow(THREE) }), 2.5), notes = createNotes(kit), dial = effect(THREE, kit.scene, new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0.5 }, uIn: { value: 0 }, uHue: u.uGhost }, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: DIAL_FS, side: THREE.DoubleSide, depthTest: false, ...glow(THREE) }), 44); dial.visible = false;

    // ---------- what is shown
    const isOn = x => (mode === 'odd' ? !!x.odd : x.odd ? odds.indexOf(x) < ODD : x.p >= level - 1e-9), shown = () => [...odds, ...list].filter(isOn), ghosts = () => all.filter(x => x.p >= level - 1e-9);
    function load() {
      near = linksOf(G); all = missing(G, near, { least: 0.1, most: 1e6 }); list = all.slice(0, DRAWN); { const l = odd(G, near); strange = l.length; odds = l.slice(0, 8).map(x => ({ ...x, odd: true })); } seen = [...odds, ...list]; seen.forEach(x => { x.see = 0; x.hot = 0; }); focus = hot = null;
      level = 0.95; while (level > 0.1 && list.filter(x => x.p >= level - 1e-9).length < Math.min(7, list.length)) level = Math.round((level - STEP) * 100) / 100; if (!list.length && odds.length) mode = 'odd';
    }
    /** The top of the arc, as in the shader. */
    function crown(x, o, t = 0.5) { v.fromArray(S.pos, x.a * 3).applyMatrix4(graph.matrixWorld); w.fromArray(S.pos, x.b * 3).applyMatrix4(graph.matrixWorld); const l = v.distanceTo(w); q.copy(v).add(w).multiplyScalar(0.5); o.copy(kit.head.pos).sub(q).normalize().multiplyScalar(0.45); o.y += u.uRise.value; o.multiplyScalar(x.odd ? 0 : l).add(q); const z = 1 - t; return o.multiplyScalar(2 * z * t).addScaledVector(v, z * z).addScaledVector(w, t * t); }
    const inG = o => kit.inGraph(o, o);
    function show() {
      u.uRise.value = focus ? 0.34 : 0.5; arrange(); view.labelBudget(focus ? 14 : 10);
      const edge = dark ? '#2dd4bf' : '#148f8a', tags = []; if (focus?.twin !== undefined) tags.push({ key: 't', text: `Like ${short(name(focus.a), 20)}, and it has the link`, edge: '#8a949e', at: o => o.fromArray(S.pos, focus ? focus.twin * 3 : 0), gap: big * 2.4, want: [0.4, -1] }); if (focus?.shared?.length > ROWS) tags.push({ key: 'm', text: `and ${focus.shared.length - ROWS} more`, edge: '#8a949e', at: o => (focus ? o.fromArray(S.pos, focus.shared[ROWS - 1] * 3) : false), gap: big * 2.4, want: [0, -1] });
      const deg = new Map(); for (const x of shown()) for (const i of [x.a, x.b]) deg.set(i, (deg.get(i) || 0) + 1); // arcs that start at one node part on their way, so the words lie nearer to the other end
      const top = shown().sort((x, y) => (y === focus) - (x === focus) || !!y.odd - !!x.odd); for (const x of focus ? [focus] : top.slice(0, LABELS + (mode === 'odd' ? 0 : ODD))) tags.push({ key: `${x.a}/${x.b}`, text: x.odd ? `${focus || mode === 'odd' ? 'Only ' : 'Odd: '}${x.n} of ${x.of}` : pct(x.p), edge: x.odd ? redHue : ghostHue, at: o => inG(crown(x, o, focus ? 0.5 : 0.5 + 0.17 * Math.sign(deg.get(x.a) - deg.get(x.b)))), gap: 0.015, centre: true }); notes.set(tags); kit.repaint(); kit.touch();
    }
    function set(to, src) { to = clamp(Math.round(to / STEP) * STEP, 0.1, 0.95); if (Math.abs(to - level) < 1e-6) { if (src !== undefined && clock - stickAt > 0.4) kit.cue('refused', { src }); return; } level = to; mode = 'ghosts'; focus = null; kit.cue('notch', { src }); show(); }
    function why(x) {
      if (x.odd) return `Only ${x.n} of ${x.of} ${short(kind(x.a), 20)} ${x.n === 1 ? 'has' : 'have'} a link to any ${short(kind(x.b), 20)}, and these two share no neighbor. Worth a question.`;
      const some = l => l.slice(0, 2).map(i => short(name(i), 18)).join(', ') + (l.length > 2 ? ` and ${l.length - 2} more` : ''); return x.why === 'twin' ? `${short(name(x.twin), 18)} has a link to ${short(name(x.b), 18)}, its double does not. The two share ${x.shared.length} of ${x.of} neighbors.` : `They share ${x.shared.length} of ${x.of} neighbors: ${some(x.shared)}. Elsewhere such nodes are linked.`;
    }
    function open(x, i) { focus = focus === x ? null : x; if (focus) { kit.say({ text: why(x), ms: 12000 }); kit.cue('select', i); } show(); }
    /** The arc nearest to a ray, or null. */
    function under(ray, most) { let best = null, least = Math.cos(most); const d = ray.d; for (const x of shown()) { if (x.see < 0.3) continue; for (let k = 1; k < 10; k++) { const p = crown(x, V_, k / 10); p.x -= ray.o[0]; p.y -= ray.o[1]; p.z -= ray.o[2]; const c = (p.x * d[0] + p.y * d[1] + p.z * d[2]) / (p.length() || 1); if (c > least) { least = c; best = x; } } } return best; } const V_ = V();

    // ---------- the dial round the fist
    const nodeOf = h => (h?.on === 'node' || h?.on === 'badge' ? G.index.get(h.id) ?? G.index.get(G.groupOf.get(h.id)) ?? -1 : -1);
    function hands(dt) {
      const all = kit.sources(); let mine = holder && all.find(s => s.id === holder.id); if (!mine || !holds(kit, mine)) { if (holder) { holder = null; kit.touch(); } mine = all.find(s => s.kind !== 'mouse' && s.tracked && holds(kit, s) && s.hit?.on !== 'panel' && !(s.kind === 'hand' && (kit.speed(s.id).length() > CALM || !kit.palm(s, v) || v.y < kit.head.pos.y - 0.6))); if (mine) { holder = { id: mine.id, live: mine.kind !== 'hand', at: v.clone(), t: 0 }; turned = 0; twist.reset(mine.id); kit.cue('grab', { src: mine.id }); kit.touch(); } }
      if (mine) { const by_ = twist.step(mine); if (mine.kind !== 'hand' || kit.speed(mine.id).length() < CALM) turned += by_; if (!holder.live) { holder.t += dt; if (kit.palm(mine, v) && v.distanceTo(holder.at) > STAY) { holder.at.copy(v); holder.t = turned = 0; } if (holder.t < REST) turned = 0; } if (!holder.live && Math.abs(turned) > SLACK) { holder.live = true; turned -= Math.sign(turned) * (SLACK - NOTCH); } if (holder.live && Math.abs(turned) > NOTCH) { const by = Math.sign(turned); turned -= by * NOTCH; set(level + by * STEP, mine.id); } if (holder.live || holder.t >= REST) { dialTill = clock + 1.2; dialSrc = mine.id; } }
      const s = kit.source(dialSrc), p = clock < dialTill && s ? handAt(kit, s, v) : null, m = dial.material.uniforms; m.uIn.value += ((p ? 1 : 0) - m.uIn.value) * (still() ? 1 : 1 - Math.exp(-dt * 12)); dial.visible = m.uIn.value > 0.02; m.uK.value += (level - m.uK.value) * (still() ? 1 : 1 - Math.exp(-dt * 16)); if (p) { dial.position.copy(p); dial.scale.setScalar(0.105); dial.lookAt(kit.head.pos); }
      const text = p ? `Above ${pct(level)}: ${plural(ghosts().length, 'ghost')}` : ''; if (text !== signText) { signText = text; sign?.dispose(); sign = text ? createTag(kit, text, { edge: ghostHue, deg: 2.2 }) : null; if (sign) sign.mesh.renderOrder = 45; } if (sign && p) { w.copy(p); w.y += 0.135; sign.place(notes.face, inG(w)); }
    }
    let last = -1; function frame(dt) {
      clock += dt; u.uNow.value = still() ? 0 : clock; hands(dt); let over = null; for (const s of kit.sources()) { if (!s.ray || !s.tracked && s.kind !== 'mouse' || s.hit?.on === 'panel' || nodeOf(s.hit) >= 0) continue; over = under(s.ray, s.kind === 'hand' ? 0.03 : 0.018); if (over) break; } hot = over;
      const k = still() ? 1 : 1 - Math.exp(-dt * 8); let m = 0; for (const x of seen) { const on = focus ? x === focus : isOn(x); x.see += ((on && clock > 0.5 ? 1 : 0) - x.see) * k; x.hot += ((x === hot || x === focus ? 1 : 0) - x.hot) * k; if (x.see < 0.01 || m >= MOST) continue; const p = S.pos, a = x.a * 3, b = x.b * 3; at.aFrom.setXYZ(m, p[a], p[a + 1], p[a + 2]); at.aTo.setXYZ(m, p[b], p[b + 1], p[b + 2]); at.aLook.setXYZW(m, x.odd ? 0.008 : 0.009 + 0.009 * x.p, x.odd ? 1 : 0, x.see, x.hot); m++; }
      geo.instanceCount = m; arcs.visible = m > 0; if (m || last) for (const a of Object.values(at)) a.needsUpdate = true; last = m; if (clock > 0.6) notes.frame(dt, S.moving);
    }
    notes.avoid(() => (focus ? [focus.a, focus.b, ...(focus.shared || []).slice(0, ROWS)] : [...new Set(shown().flatMap(x => [x.a, x.b]))]).map(i => V().fromArray(S.pos, i * 3)));
    load(); show();
    { const id = S.sel.nodes.has(S.sel.last?.id) ? S.sel.last.id : [...S.sel.nodes][0], i = id == null ? -1 : G.index.get(id) ?? -1, x = i < 0 ? null : list.find(g => g.a === i || g.b === i); if (x) { level = Math.min(level, Math.floor(x.p / STEP + 1e-6) * STEP); focus = x; show(); } }
    return {
      frame, rate: 5, positions: () => P, hide: [], uses: id => holder?.id === id && (holder.live || holder.t >= REST),
      changed(g, same) { if (!same || g.nodes.length !== n) return false; G = g; load(); show(); return true; },
      intent(i) {
        const s = kit.source(i.src); if (i.type === 'drag') { if (i.verb === 'carry' && i.kind === 'controller') return true; return ['node', 'badge', 'stroke'].includes(i.verb) || i.kind === 'hand' && !!s && bareFist(kit, s); } // a grip turns the dial here
        if (i.type === 'gripped') return true; if (i.type === 'stick' && i.verb === 'turn' && i.hit?.on !== 'panel') { if (i.phase !== 'end' && Math.abs(i.x) > 0.5 && clock - stickAt > 0.2) { set(level + Math.sign(i.x) * STEP, i.src); stickAt = clock; } dialSrc = i.src; dialTill = clock + 1.2; return true; }
        if (i.type !== 'tap') return false; if (i.kind === 'hand' && s && bareFist(kit, s)) return true; if (i.hit?.on === 'panel') return false; const k = nodeOf(i.hit);
        if (k < 0) { const ray = i.ray || s?.ray, x = ray && under(ray, i.kind === 'hand' ? 0.045 : 0.03); if (x) open(x, i); else if (focus) { focus = null; show(); } return true; }
        const mine = [...odds, ...list].filter(x => (x.a === k || x.b === k) && (isOn(x) || x === focus)), next = mine[(mine.indexOf(focus) + 1) % (mine.length || 1)]; if (next && next !== focus) open(next, i); else if (next) open(focus, i); else { const best = list.find(x => x.a === k || x.b === k); kit.say({ text: best ? `Its best match for a missing link has ${pct(best.p)}. Press More to see it.` : `Nothing speaks for one more link at ${short(name(k), 26)}`, ms: 5000 }); } return true;
      },
      undo() { if (!focus) return false; focus = null; show(); kit.cue('undo'); return true; },
      paint(shownNow) {
        if (G !== S.G) return; const lit = new Uint8Array(n), on = new Uint8Array(G.curves.length); if (focus) { const ends = [focus.a, focus.b, ...(focus.twin !== undefined ? [focus.twin] : [])]; for (const i of ends) lit[i] = 1; for (const x of (focus.shared || []).slice(0, ROWS)) { lit[x] = 1; for (const e of ends) for (const k of near[e].get(x) || []) on[k] = 1; } if (focus.twin !== undefined) for (const k of near[focus.twin].get(focus.b) || []) on[k] = 1; } else for (const x of shown()) lit[x.a] = lit[x.b] = 1;
        shownNow.halo = lit; shownNow.dim = lit.map(x => 1 - x); shownNow.haloCurves = on; shownNow.dimCurves = on.map(x => 1 - x); shownNow.selNodes = shownNow.selCurves = shownNow.pathCurves = null;
      },
      bar() {
        const c = ghosts().length, k = kit.kind(), odd_ = mode === 'odd', keys = [{ id: 'more', label: 'More', icon: 'Plus', tip: 'Also what matches less. The percentage: how many neighbors two nodes share, the rare ones count more', off: list.length ? level <= 0.1001 ? 'These are all' : null : 'There are none', do: () => set(level - STEP) }, { id: 'fewer', label: 'Fewer', icon: 'Minus', tip: 'Only what matches better', off: !list.length ? 'There are none' : level > 0.94 ? 'Only the surest already' : null, do: () => set(level + STEP) }, { id: 'odd', label: 'Odd links', icon: 'AlertCircleOutline', on: odd_, tip: odd_ ? 'The missing ones again' : 'Real links that nothing else here is like', off: odds.length ? null : 'No real link looks odd', do: () => { mode = odd_ ? 'ghosts' : 'odd'; focus = null; kit.cue('notch', {}); show(); } }];
        const press = k === 'mouse' ? 'Click' : k === 'hand' ? 'Pinch' : 'Press';
        if (focus) return { text: focus.odd ? `Odd: only ${focus.n} of ${focus.of} ${short(kind(focus.a), 20)}` : `${pct(focus.p)} match, but no link`, sub: focus.odd ? `have a link to any ${short(kind(focus.b), 24)}` : focus.why === 'twin' ? `Its double has it: ${focus.shared.length} of ${focus.of} neighbors shared` : `They share ${focus.shared.length} of ${focus.of} neighbors`, keys };
        if (odd_) return { text: `${plural(strange, 'real link')} look${strange === 1 ? 's' : ''} odd`, sub: strange > odds.length ? `The ${odds.length} rarest are drawn. ${press} one: why` : `Rare on your canvas. ${press} one to see why`, keys }; if (!list.length) return { text: 'No link seems to be missing', sub: 'On your canvas, by the neighbors they share', keys };
        return { text: `${plural(c, 'link')} may be missing`, sub: c > list.length ? `The best ${list.length} are drawn. ${press} one: why` : holder ? `Twist: ${pct(level)} or more match` : `On your canvas, above ${pct(level)}. ${press} one: why`, keys };
      },
      /** For the tests. */
      state: () => ({ level, mode, ghosts: ghosts().map(({ a, b, p, why }) => ({ a, b, p, why })), odd: odds.map(({ a, b, p }) => ({ a, b, p })), focus: focus && { a: focus.a, b: focus.b }, seen: seen.filter(x => x.see > 0.5).length, notes: notes.texts(), holder: holder?.id ?? null, dial: dial.visible, crowns: ghosts().map(x => crown(x, V()).toArray()) }),
      stop() { drop(arcs); drop(dial); sign?.dispose(); notes.dispose(); view.labelBudget(kit.captions()); },
    };
  },
};
