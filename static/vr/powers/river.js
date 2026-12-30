// The river: water runs from one node to another over every link that helps, as much as the links let through (maximum flow). It is wide
// where many ways run together. The fewest links that stop all of it (the minimum cut) are the narrowest point: they glow red.
import { drop, effect, glow, short, strips } from './_fx.js';
import { exposure, isAdmin, isCompute, isData, isFinding, isKey } from './_facts.js';
import { createNotes, hexRgb, isAccount, plural } from './_notes.js';

const POUR = 1.5, DRAIN = 0.8, PIECES = 24, MOST = 400, WATER = '#4fb8ff', RED = '#ff5a4a', clamp = (x, a, b) => Math.max(a, Math.min(b, x)); // seconds until the water is there, and until it has run out

// ---------- pure ----------------------------------------------------------------------------
/** What the water may use: { n, pairs: [{ a, b, cap: how many links, curves }], at: for each node [{ to, p }] }. accounts: also over what holds nearly everything. ends: nodes that count in any case. */
export function netOf(G, accounts = false, ends = []) {
  const off = i => G.hidden[i] || G.grey?.[i] || G.nodes[i].kind === 'hub' || !accounts && !ends.includes(i) && isAccount(G.nodes[i]), n = G.nodes.length, pairs = [], of = new Map(), at = Array.from({ length: n }, () => []);
  G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k] || G.curveGrey?.[k] || off(c.a) || off(c.b)) return; const a = Math.min(c.a, c.b), b = Math.max(c.a, c.b), key = a * n + b; let p = of.get(key); if (p === undefined) { of.set(key, p = pairs.length); pairs.push({ a, b, cap: 0, curves: [] }); at[a].push({ to: b, p }); at[b].push({ to: a, p }); } pairs[p].cap += c.count || 1; pairs[p].curves.push(k); }); return { n, pairs, at };
}
/**
 * As much as gets from s to t: { value, f: for each pair how much runs from a to b, or back when it is less than 0, cut: [index of a pair], behind: for each node 1 when it lies beyond the cut }.
 * Of the cuts with the fewest links it takes one that is not just all links of an end, when there is one.
 */
export function flowOf(net, s, t) {
  const f = new Int32Array(net.pairs.length), from = new Int32Array(net.n), by = new Int32Array(net.n); let value = 0; const room = (i, p) => net.pairs[p].cap - (net.pairs[p].a === i ? f[p] : -f[p]);
  const search = () => { from.fill(-1); from[s] = s; const q = [s]; for (let h = 0; h < q.length; h++) for (const { to, p } of net.at[q[h]]) if (from[to] < 0 && room(q[h], p) > 0) { from[to] = q[h]; by[to] = p; if (to === t) return true; q.push(to); } return false; };
  if (s !== t) while (search()) { let least = Infinity; for (let i = t; i !== s; i = from[i]) least = Math.min(least, room(from[i], by[i])); for (let i = t; i !== s; i = from[i]) f[by[i]] += net.pairs[by[i]].a === from[i] ? least : -least; value += least; }
  const near = Uint8Array.from(from, x => (x >= 0 ? 0 : 1)), back = new Uint8Array(net.n); { back[t] = 1; const q = [t]; for (let h = 0; h < q.length; h++) for (const { to, p } of net.at[q[h]]) if (!back[to] && room(to, p) > 0) { back[to] = 1; q.push(to); } }
  const cutBy = side => net.pairs.flatMap((x, p) => (side[x.a] !== side[x.b] && f[p] ? [p] : [])), one = cutBy(near), two = cutBy(back), atEnd = (c, e) => c.every(p => net.pairs[p].a === e || net.pairs[p].b === e), ends = c => (atEnd(c, s) || atEnd(c, t) ? 1 : 0), second = value && ends(two) < ends(one);
  return { value, f, cut: value ? second ? two : one : [], behind: second ? back : near, middle: value > 0 && !ends(second ? two : one) };
}
/** The streams as [{ p, a, b, much }], from where to where, without water that only goes round in a circle. */
export function streams(net, f) {
  f = Int32Array.from(f); const out = () => net.pairs.flatMap((x, p) => (f[p] ? [{ p, a: f[p] > 0 ? x.a : x.b, b: f[p] > 0 ? x.b : x.a, much: Math.abs(f[p]) }] : []));
  for (let guard = 0; guard < 500; guard++) {
    const list = out(), next = new Map(); for (const e of list) (next.get(e.a) || next.set(e.a, []).get(e.a)).push(e); const mark = new Map(); let ring = null; const walk = (i, way) => { mark.set(i, 1); for (const e of next.get(i) || []) { if (ring) return; if (mark.get(e.b) === 1) { const k = way.findIndex(x => x.a === e.b); ring = k < 0 ? [e] : [...way.slice(k), e]; return; } if (!mark.has(e.b)) walk(e.b, [...way, e]); } mark.set(i, 2); };
    for (const i of next.keys()) { if (!mark.has(i)) walk(i, []); if (ring) break; } if (!ring) return list; const least = Math.min(...ring.map(e => e.much)); for (const e of ring) f[e.p] -= Math.sign(f[e.p]) * least;
  } return out();
}
/** Where each node stands: { at: Map of a node, or of a bend on the way, -> [x: 0 to 1, y: rows about 0], ways: the points of each stream, cutX, rows }. All that is before the cut stands left of it, so one line crosses every narrow link. */
export function banks(list, s, t, behind) {
  const nodes = new Set([s, t]); for (const e of list) { nodes.add(e.a); nodes.add(e.b); } const col = new Map([...nodes].map(i => [i, 0])); let left = 0; const settle = () => { for (let r = 0, go = true; go && r <= nodes.size; r++) { go = false; for (const e of list) if (col.get(e.b) < col.get(e.a) + 1) { col.set(e.b, col.get(e.a) + 1); go = true; } } };
  const inFront = list.filter(e => !behind[e.a] && !behind[e.b]); for (let r = 0, go = true; go && r <= nodes.size; r++) { go = false; for (const e of inFront) if (col.get(e.b) < col.get(e.a) + 1) { col.set(e.b, col.get(e.a) + 1); go = true; } } for (const i of nodes) if (!behind[i]) left = Math.max(left, col.get(i)); for (const i of nodes) if (behind[i]) col.set(i, left + 1); settle();
  const last = Math.max(left + 1, ...[...nodes].map(i => col.get(i))); if (s !== t) col.set(t, last); const cols = Array.from({ length: last + 1 }, () => []), beside = new Map(), tie = (a, b, w) => { for (const [x, y] of [[a, b], [b, a]]) (beside.get(x) || beside.set(x, []).get(x)).push([y, w]); }; for (const i of nodes) cols[col.get(i)].push(i);
  const ways = list.map((e, k) => { const w = [e.a]; for (let c = col.get(e.a) + 1; c < col.get(e.b); c++) { const d = `${k}/${c}`; cols[c].push(d); w.push(d); } w.push(e.b); for (let j = 1; j < w.length; j++) tie(w[j - 1], w[j], e.much); return w; }); // a stream that passes a column has a place of its own in it, so that it does not run under the nodes there
  const y = new Map(), put = l => l.forEach((i, k) => y.set(i, k - (l.length - 1) / 2)); cols.forEach(put); const cross = () => { let n = 0; const segs = ways.flatMap(w => w.slice(1).map((b, j) => [w[j], b])); for (let i = 0; i < segs.length && segs.length < 160; i++) for (let j = 0; j < i; j++) { const [a, b] = segs[i], [c, d] = segs[j]; if (at(a) === at(c) && (y.get(a) - y.get(c)) * (y.get(b) - y.get(d)) < 0) n++; } return n; }, at = i => (typeof i === 'string' ? +i.split('/')[1] : col.get(i));
  let best = null, least = Infinity; for (let r = 0; r < 12; r++) { const n = cross(); if (n < least) { least = n; best = new Map(y); } if (!n) break; for (const l of r % 2 ? [...cols].reverse() : cols) { const w = new Map(l.map(i => { let sum = 0, n = 0; for (const [o, m] of beside.get(i) || []) { sum += y.get(o) * m; n += m; } return [i, n ? sum / n : y.get(i)]; })); l.sort((a, b) => w.get(a) - w.get(b)); put(l); } }
  const wide = last + 0.6, x = c => (c <= left ? c : c + 0.6) / wide; return { at: new Map([...best].map(([i, v]) => [i, [x(at(i)), v]])), ways, left, col: at, cutX: (left + 0.8) / wide, rows: Math.max(...cols.map(l => l.length)), cols: last + 1 };
}
/** A pair of ends that shows something: from what can be reached from outside to where data or secrets are. from, to: indexes that are asked for, or -1. ms: how long it may look. */
export function chooseEnds(G, from = -1, to = -1, ms = 60) {
  const net = netOf(G), ok = i => !G.hidden[i] && !G.grey?.[i] && G.nodes[i].kind !== 'hub' && !isAccount(G.nodes[i]) && !isFinding(G.nodes[i]) && net.at[i].length, all = [...G.nodes.keys()].filter(ok), links = i => net.at[i].reduce((a, x) => a + net.pairs[x.p].cap, 0), sort = l => l.sort((a, b) => links(b) - links(a) || a - b), open = all.filter(i => exposure(G.nodes[i].props) === true), run = all.filter(i => isCompute(G.nodes[i])), worth = all.filter(i => isData(G.nodes[i]) || isKey(G.nodes[i]) || isAdmin(G.nodes[i]));
  const S = from >= 0 ? [from] : [...sort(open).slice(0, 9), ...sort(run).slice(0, 4), ...sort([...all]).slice(0, 3)]; sort(worth); sort(all);
  const part = new Int32Array(net.n).fill(-1); for (const i of all) { if (part[i] >= 0) continue; part[i] = i; const go = [i]; while (go.length) for (const { to: o } of net.at[go.pop()]) if (part[o] < 0) { part[o] = i; go.push(o); } } // a canvas can have parts with no way between them: only ends of one part are tried
  const T = s => { if (to >= 0) return [to]; const near = l => l.filter(i => part[i] === part[s]); return new Set([...near(worth).slice(0, 12), ...near(all).slice(0, from >= 0 ? 12 : 5)]); }; let best = null; const stop = performance.now() + ms;
  for (const s of new Set(S)) for (const t of T(s)) { if (s === t || best && performance.now() > stop) continue; const r = flowOf(net, s, t); if (!r.value) continue; const n = new Set(streams(net, r.f).flatMap(e => [e.a, e.b])).size, loose = r.cut.filter(p => ![s, t].some(i => net.pairs[p].a === i || net.pairs[p].b === i)).length / r.cut.length, score = Math.min(3, r.value) * 2 + loose * 5 + Math.min(12, n) / 3 + (exposure(G.nodes[s].props) === true ? 4 : 0) + (worth.includes(t) ? 7 : 0); if (!best || score > best.score) best = { s, t, score }; }
  return best || (all.length > 1 ? { s: from >= 0 ? from : sort(all)[0], t: to >= 0 ? to : sort(all).find(i => i !== from && i !== sort(all)[0]) ?? all[1], score: 0 } : null);
}

// ---------- water ---------------------------------------------------------------------------
const VS = `attribute vec3 aFrom, aTo; attribute vec4 aLook; attribute vec3 aAlong; uniform vec3 uHead, uR; varying float vX, vAt, vLen, vWide, vCut, vGo; void main() { // aLook: half the width, 1 for a narrow link, how far on the way it starts and ends. aAlong: some difference from stream to stream
  float s = length(modelMatrix[0].xyz), t = position.x, u = 1. - t; vec3 a = (modelMatrix * vec4(aFrom, 1.)).xyz, b = (modelMatrix * vec4(aTo, 1.)).xyz, r = normalize((modelMatrix * vec4(uR, 0.)).xyz); float reach = max(dot(b - a, r), 0.) * 0.5; vec3 c = a + r * reach, d = b - r * reach, p = a * u * u * u + c * 3. * u * u * t + d * 3. * u * t * t + b * t * t * t, go = (c - a) * u * u + (d - c) * 2. * u * t + (b - d) * t * t;
  vec3 f = uHead - p, x = cross(go, f); x /= max(length(x), 1e-6); vWide = max(aLook.x * s, length(f) * 0.0016); vX = position.y * 3.; p += x * vX * vWide; vLen = distance(a, b) / vWide; vAt = t * vLen + aAlong.x * 40.; vCut = aLook.y; vGo = mix(aLook.z, aLook.w, t); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const FS = `uniform float uNow, uFill, uDry, uGate, uDark, uK; uniform vec3 uBlue, uRed; varying float vX, vAt, vLen, vWide, vCut, vGo; void main() {
  float x = abs(vX), body = 1. - smoothstep(0.86, 1.06, x), wet = 1. - smoothstep(uFill - 0.02, uFill + 0.02, vGo); if (uDry >= 0.) { float dry = uGate + (1.06 - uGate) * uDry; wet *= max(1. - smoothstep(uGate - 0.012, uGate + 0.012, vGo), smoothstep(dry, dry + 0.05, vGo)); } float beat = 0.75 + 0.25 * sin(uNow * 4.);
  vec3 hue = mix(uBlue, uRed, vCut), rim = hue * mix(0.72, 0.42, uDark), c = mix(rim, hue, 1. - smoothstep(0.55, 0.9, x)); float run = fract((vAt - uNow * 9.) / 11.), foam = (1. - smoothstep(0.10, 0.2, x)) * smoothstep(0.0, 0.06, run) * (1. - smoothstep(0.42, 0.5, run)); c = mix(c, vec3(1.), foam * 0.8 + 0.14 * (1. - x) * step(x, 1.) * (0.5 + 0.5 * sin(vAt * 0.7 - uNow * 5.)));
  float halo = (1. - body) * pow(max(0., 1. - x / 3.), 2.) * mix(0.22, 0.75 * beat, vCut), front = exp(-pow((vGo - uFill) / 0.03, 2.)) * step(uFill, 1.2), a = (body * 0.95 + halo) * wet, bed = body * 0.16 * (1. - wet); c = mix(c, vec3(1.), front * 0.7 * wet); gl_FragColor = vec4((mix(hue, c, body) * a + vec3(0.45, 0.55, 0.62) * bed) * uK, (body * wet * 0.95 + halo * wet * mix(1., 0.3, uDark) + bed) * uK); }`;
function water(kit, u) {
  const { THREE } = kit, geo = new THREE.InstancedBufferGeometry(), pos = [], ix = []; for (let i = 0; i <= PIECES; i++) { pos.push(i / PIECES, -1, 0, i / PIECES, 1, 0); if (i) { const o = i * 2; ix.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); } } geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(ix); geo.instanceCount = 0;
  const at = Object.fromEntries([['aFrom', 3], ['aTo', 3], ['aLook', 4], ['aAlong', 3]].map(([k, size]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return [k, a]; })), mesh = effect(THREE, kit.graph, geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, ...glow(THREE) }), 1.6);
  return { mesh, geo, at, done() { for (const a of Object.values(at)) a.needsUpdate = true; } };
}

export default {
  name: 'river', label: 'River', icon: 'SkillRiver', line: 'Where is the bottleneck?', rooms: ['graph'],
  how: { controller: 'Hold the trigger on a node, drag to another one and let go: the water runs there', hand: 'Pinch a node, drag to another one and let go: the water runs there', mouse: 'Drag from one node to another: the water runs there' },
  needs: kit => (chooseEnds(kit.S.G, -1, -1, 0) ? null : 'It needs two nodes that can be linked, and your canvas has none'),
  start(kit) {
    const { THREE, S, view, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, dark = kit.theme !== 'light', n = S.G.nodes.length; let G = S.G, s = -1, t = -1, run = null, next = 'from', blocked = false, clock = 0, fill = 0, dry = -1, P = null, moved = 0, held = null;
    const name = i => kit.nameOf(G.nodes[i].id) || G.nodes[i].category || 'this node', of = h => (h?.on === 'node' || h?.on === 'badge' ? G.index.get(h.id) ?? G.index.get(G.groupOf.get(h.id)) ?? -1 : -1);
    // The river runs from left to right as the wearer stands now, on a plane in front of the graph, as wide as the free part of the view.
    graph.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(graph.matrixWorld).invert(), mid = V(); { let k = 0; for (let i = 0; i < n; i++) if (!G.hidden[i]) { mid.add(v.fromArray(S.rest, i * 3)); k++; } mid.multiplyScalar(1 / (k || 1)); } let size = 0.5; { const d = []; for (let i = 0; i < n; i++) if (!G.hidden[i]) d.push(v.fromArray(S.rest, i * 3).distanceTo(mid)); d.sort((a, b) => a - b); size = Math.max(0.5, d[Math.floor((d.length - 1) * 0.95)] || 0); }
    const up = V().set(0, 1, 0).transformDirection(inv), out = V().copy(mid).applyMatrix4(graph.matrixWorld).sub(kit.head.pos).setY(0).normalize(), away = out.clone().transformDirection(inv), right = V().crossVectors(away, up).normalize(), scale = kit.pose.scale, R = kit.space.room(), far = V().copy(mid).applyMatrix4(graph.matrixWorld).distanceTo(kit.head.pos), dist = clamp(far * 0.66, 1.1, 2.3);
    const heart = V().copy(kit.head.pos).addScaledVector(out, dist); heart.y += clamp((R.t + R.b + 0.1) / 2 + R.g, -0.25, 0.1) * dist; heart.applyMatrix4(inv); const W = clamp((R.r - R.l) * 0.42, 0.35, 0.72) * dist / scale, H = clamp((R.t - R.b) * 0.36, 0.2, 0.42) * dist / scale, back = away.clone().multiplyScalar(size * 0.7), big = Math.max(0.02, ...G.nodes.map((_, i) => (G.hidden[i] ? 0 : view.radius(i))));

    const u = { uHead: { value: kit.head.pos }, uR: { value: right }, uNow: { value: 0 }, uFill: { value: 0 }, uDry: { value: -1 }, uGate: { value: 0.5 }, uDark: { value: dark ? 1 : 0 }, uK: { value: 1 }, uBlue: { value: V().set(...hexRgb(dark ? WATER : '#2f8fdc')) }, uRed: { value: V().set(...hexRgb(dark ? RED : '#d93a2b')) } }, W_ = water(kit, u), lines = strips(THREE, graph, 90, kit.head.pos, 4), notes = createNotes(kit), a3 = [0, 0, 0], b3 = [0, 0, 0], red = hexRgb(dark ? RED : '#d93a2b'), blue = hexRgb(WATER);

    // ---------- the answer
    function solve(quiet) {
      let net = netOf(G, false, [s, t]), r = flowOf(net, s, t), over = false; if (!r.value) { const all = netOf(G, true), x = flowOf(all, s, t); if (x.value) { net = all; r = x; over = true; } } const round = !over && r.value > 0 && flowOf(netOf(G, true), s, t).value > r.value; /* there is a way over an account besides */ const list = streams(net, r.f).slice(0, MOST), b = banks(list, s, t, r.behind);
      run = { net, ...r, list, ...b, over, round, nodes: new Set([...b.at.keys()].filter(i => typeof i === 'number')), segs: b.ways.flatMap((w, k) => w.slice(1).map((to, j) => ({ e: list[k], from: w[j], to, cut: r.cut.includes(list[k].p) && b.col(w[j]) === b.left }))).slice(0, MOST), spot: new Map(), links: r.cut.reduce((a, p) => a + net.pairs[p].cap, 0), ids: r.cut.flatMap(p => net.pairs[p].curves.flatMap(k => G.curves[k].ids || [])) }; blocked = false; dry = -1; fill = still() ? 1.3 : 0; moved = 0;
      P = Float32Array.from(S.rest); for (let i = 0; i < n; i++) if (!run.nodes.has(i)) { P[i * 3] += back.x; P[i * 3 + 1] += back.y; P[i * 3 + 2] += back.z; }
      const step = Math.min(H * 2 / Math.max(1, run.rows - 1), big * 5.4); for (const [i, [x, y]] of run.at) { v.copy(heart).addScaledVector(right, (x * 2 - 1) * W).addScaledVector(up, -y * step); if (typeof i === 'number') v.toArray(P, i * 3); else run.spot.set(i, v.toArray()); } run.half = Math.max(big * 2.2, (run.rows - 1) / 2 * step + big * 1.8);
      const most = Math.max(1, ...list.map(e => e.much)), unit = Math.min(big * 0.42, big * 1.1 / most); run.segs.forEach((g, k) => { W_.at.aLook.setXYZW(k, Math.max(big * 0.14, unit * g.e.much * (g.cut ? 0.6 : 1)), g.cut ? 1 : 0, run.at.get(g.from)[0], run.at.get(g.to)[0]); W_.at.aAlong.setXYZ(k, (k * 0.618) % 1, 0, 0); }); W_.geo.instanceCount = run.segs.length; u.uGate.value = run.cutX; W_.mesh.visible = list.length > 0; flow(); say(); if (!quiet) kit.cue('whoosh', {}); kit.repaint(); kit.touch();
    }
    /** The ends of the streams are where the nodes are. */
    function flow() { const { aFrom: a, aTo: b } = W_.at; run.segs.forEach((g, k) => { ofPoint(g.from, v); a.setXYZ(k, v.x, v.y, v.z); ofPoint(g.to, v); b.setXYZ(k, v.x, v.y, v.z); }); W_.done(); }
    const ofPoint = (i, o) => (typeof i === 'number' ? o.fromArray(S.pos, i * 3) : o.fromArray(run.spot.get(i)));
    const top = (o, k) => o.copy(heart).addScaledVector(right, (run.cutX * 2 - 1) * W).addScaledVector(up, run.half * k);
    function say() {
      const place = i => o => o.fromArray(S.pos, i * 3), edge = dark ? '#2dd4bf' : '#148f8a', list = [{ key: 's', text: 'From here', edge, at: place(s), gap: big * 1.2, want: [-0.35, 1] }, { key: 't', text: 'To here', edge, at: place(t), gap: big * 1.2, want: [0.35, 1] }], hot = dark ? RED : '#d93a2b';
      if (run.value) { list.push({ key: 'cut', text: `Narrowest point: ${plural(run.links, 'link')}`, edge: hot, at: o => top(o, 1), gap: 0.01, want: [0, 1] }); if (blocked) list.push({ key: 'dry', text: 'Nothing gets through', edge: hot, at: o => top(o, -1), gap: 0.01, want: [0, -1] }); } notes.set(list);
    }
    const these = () => `Block ${run.links === 1 ? 'this link' : `these ${run.links}`} and nothing gets through`, pairName = p => `${short(name(run.net.pairs[p].a), 18)} to ${short(name(run.net.pairs[p].b), 18)}`;
    function tell() { kit.say(run.value ? { text: `${these()} to ${short(name(t), 22)}. The narrowest: ${run.cut.slice(0, 2).map(pairName).join('; ')}${run.cut.length > 2 ? `; ${run.cut.length - 2} more` : ''}.${run.round ? ' Ways over an account are not counted.' : ''}`, ms: 9000 } : { text: `Nothing on your canvas leads from ${short(name(s), 24)} to ${short(name(t), 24)}`, ms: 6000 }); }
    function pour(a, b, i) { for (const k of [a, b]) if (G.nodes[k].kind === 'hub') return void kit.refuse('Those nodes are not on your canvas', i); if (a === b) return void kit.refuse('The water needs another node to run to', i); s = a; t = b; solve(); tell(); }
    function block() { if (!run?.value) return; blocked = !blocked; dry = blocked ? still() ? 1.2 : 0 : -1; if (!blocked && !still()) fill = run.cutX; kit.cue(blocked ? 'drop' : 'whoosh', {}); say(); kit.touch(); }
    function pick() { const ids = run.ids; kit.stop('close'); kit.app.setSel({ nodes: new Set(), edges: new Set(ids), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected the ${plural(ids.length, 'link')} of the narrowest point`, ms: 6000 }); }

    function frame(dt) {
      clock += dt; moved += dt; u.uNow.value = still() ? 0 : clock; if (S.moving || moved < 0.3) flow(); if (fill < 1.3 && moved > 0.35) fill += dt / POUR; u.uFill.value = fill; if (blocked && dry < 1.2) dry += dt / DRAIN; u.uDry.value = blocked ? dry : -1; u.uK.value = Math.min(1, moved * 3);
      lines.begin(); if (run?.value) { // the dashed line over all that is narrow, and a gate on each of them
        const k = clamp((moved - 0.5) * 2, 0, 1), many = 16; for (let i = 0; i < many * k; i++) { top(v, 1 - i / many * 2).toArray(a3); top(v, 1 - (i + 0.55) / many * 2).toArray(b3); lines.add(a3, b3, red, big * 0.05, 0.9); }
        if (blocked) for (const g of run.segs) if (g.cut) { ofPoint(g.from, w); w.add(ofPoint(g.to, v)).multiplyScalar(0.5); const h = big * 0.9; w.toArray(a3); for (const c of [-1, 1]) { v.copy(w).addScaledVector(up, h).addScaledVector(right, h * 0.6 * c).toArray(a3); v.copy(w).addScaledVector(up, -h).addScaledVector(right, -h * 0.6 * c).toArray(b3); lines.add(a3, b3, red, big * 0.13, 1); } }
      }
      if (held) { const src = kit.source(held.src), hit = of(src?.hit); if (src) { held.over = hit >= 0 && hit !== held.i ? hit : -1; v.fromArray(S.pos, held.i * 3).toArray(a3); if (held.over >= 0) w.fromArray(S.pos, held.over * 3); else { w.fromArray(src.ray.d).multiplyScalar(held.dist).add(v.fromArray(src.ray.o)); kit.inGraph(w.clone(), w); } w.toArray(b3); const m = 14; let q = [...a3]; for (let i = 1; i <= m; i++) { const f = i / m, z = [0, 1, 2].map(j => a3[j] + (b3[j] - a3[j]) * f - (j === 1 ? Math.sin(f * Math.PI) * 0.06 * size : 0)); lines.add(q, z, blue, big * (0.2 + 0.05 * Math.sin(clock * 12 - i)), 0.95); q = z; } } }
      lines.end(); notes.frame(dt, S.moving);
    }

    { const ids = [...S.sel.nodes].map(id => G.index.get(id) ?? -1).filter(i => i >= 0 && !G.hidden[i] && G.nodes[i].kind !== 'hub'), e = ids.length > 1 ? { s: ids[0], t: ids.at(-1) } : chooseEnds(G, ids[0] ?? -1); s = e.s; t = e.t; solve(true); }
    return {
      frame, rate: 6, positions: () => P, hide: [], uses: id => held?.src === id,
      changed(g, same) { if (!same || g.nodes.length !== n) return false; G = g; if (G.hidden[s] || G.hidden[t]) return false; solve(true); return true; },
      intent(i) {
        if (i.type === 'drag') {
          if (i.phase === 'start') { if (!['node', 'badge', 'carry'].includes(i.verb)) return false; const k = of(i.hit); if (k < 0) return i.verb !== 'carry'; if (G.nodes[k].kind === 'hub') { kit.refuse('Those nodes are not on your canvas', i); return true; } held = { id: i.id, src: i.src, i: k, over: -1, dist: kit.worldOf(k, V()).distanceTo(v.fromArray((i.from || i.ray || kit.source(i.src)?.ray).o)) }; kit.cue('catch', i); kit.touch(); return true; }
          if (held?.id !== i.id) return ['node', 'badge', 'stroke'].includes(i.verb); if (i.phase === 'move') return true; const h = held; held = null; if (i.phase === 'end') { const to = of(kit.source(i.src)?.hit); if (to >= 0 && to !== h.i) h.over = to; if (h.over >= 0) { next = 'from'; pour(h.i, h.over, i); } else kit.say({ text: 'Let go on another node, and the water runs there', ms: 4000 }); } kit.touch(); return true;
        }
        if (i.type !== 'tap') return false; const k = of(i.hit); if (k < 0) return i.hit?.on !== 'panel'; if (next === 'to' && k !== s) { next = 'from'; pour(s, k, i); return true; } if (k === s && next === 'to') { next = 'from'; kit.touch(); return true; }
        if (G.nodes[k].kind === 'hub') { kit.refuse('Those nodes are not on your canvas', i); return true; } next = 'to'; pour(k, k === t ? s : t, i); return true;
      },
      paint(shown) { if (G !== S.G || !run) return; const on = Uint8Array.from(G.nodes, (_, i) => (run.nodes.has(i) ? 1 : 0)); shown.halo = on; shown.dim = on.map(x => 1 - x); shown.selNodes = shown.selCurves = shown.haloCurves = shown.pathCurves = null; shown.dimCurves = new Uint8Array(G.curves.length).fill(1); shown.curveHidden = Uint8Array.from(G.curves, (c, k) => (G.curveHidden?.[k] || c.labelAlways ? 1 : 0)); /* a bundle has its word also when it is dim, and that would stand over the water */ },
      bar() {
        const none = run.value ? null : 'No water runs', kind = kit.kind(), press = kind === 'mouse' ? 'Click' : 'Press', keys = [{ id: 'block', label: blocked ? 'Let it run' : 'Block them', icon: blocked ? 'PlayOutline' : 'Wall', on: blocked, tip: blocked ? 'The water runs again' : 'See what happens without these links. Only in the picture', off: none, do: block }, { id: 'pick', label: 'Select them', icon: 'Check', tip: 'Ends the river, and keeps the narrow links as your selection', off: none, do: pick }, { id: 'swap', label: 'Swap ends', icon: 'SwapHorizontal', tip: 'The water runs the other way', do: () => { next = 'from'; pour(t, s); } }];
        if (held) return { text: `From ${short(name(held.i), 26)}`, sub: held.over >= 0 ? `To ${short(name(held.over), 28)}: let go` : 'Drag to the node it runs to', keys }; const sub = next === 'to' ? `${press} the node it runs to` : run.over ? 'Only over an account. Others leave it out' : run.round ? 'On your canvas, not counting ways over accounts' : `On your canvas. ${press} a node: new start`;
        return { text: !run.value ? `No way to ${short(name(t), 26)}` : blocked ? 'Blocked: nothing gets through' : these(), sub: !run.value && next !== 'to' ? `From ${short(name(s), 18)}, on your canvas` : sub, keys };
      },
      /** For the tests. */
      state: () => ({ s, t, value: run.value, links: run.links, cut: run.ids, nodes: [...run.nodes], fill, dry, blocked, next, over: run.over, round: run.round, notes: notes.texts(), held: held && { i: held.i, over: held.over } }),
      stop() { drop(W_.mesh); lines.mesh.removeFromParent(); lines.mesh.geometry.dispose(); lines.mesh.material.dispose(); notes.dispose(); },
    };
  },
};
