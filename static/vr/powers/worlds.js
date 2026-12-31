// Parallel worlds: what an attacker could walk through stands there twice, as it is now and as a ghost copy. Only the copy is changed:
// a link is cut or a node is taken out there. Then hundreds of random walks run through both from the same start, and one sees how many
// still reach the target, and which nodes went quiet. The walks are the same each time, so a difference comes from the cut alone.
import '../powers.js';
import { drawIcon } from '../ink.js';
import { exposure, isAdmin, isCompute, isData, isFinding, isHolder, isIdentity, isKey } from './_facts.js';
import { rgb } from './_draw.js';
import { bareFist, drop, effect, short, strips } from './_fx.js';
import { netOf } from './motif.js';
import { createFacing, createTag } from './_tag.js';
import { putAway, withoutCard } from './_scenery.js';
import { createCard, createStage, font, line, plain, plural, random, smooth } from './_stage.js';

export const WALKS = 600, LONG = 16; // how many walks for one answer, and after how many links a walker gives up
const SHOWN = 18, SPARKS = 150, STEP = 0.32, RUN = 2.2; // nodes on the stage, sparks in each world, seconds from node to node, and until all have started
const GOLD = '#ffd35c', RED = '#ff6b5e', BLUE = '#56ccff';

// ---------- the walks: pure -----------------------------------------------------------------
/** Nodes that lead anywhere: without the ends that nothing but the start and the target may be. A walker does not enter a dead end. */
export function through(net, start, target) {
  const deg = net.near.map(l => l.length), on = Uint8Array.from(net.cat, c => (c >= 0 ? 1 : 0)), q = []; for (let i = 0; i < net.n; i++) if (on[i] && deg[i] < 2) q.push(i);
  for (let h = 0; h < q.length; h++) { const i = q[h]; if (!on[i] || i === start || i === target) continue; on[i] = 0; for (const j of net.near[i]) if (on[j] && --deg[j] < 2) q.push(j); } return on;
}
const key = (net, a, b) => Math.min(a, b) * net.n + Math.max(a, b);
/**
 * Random walks from the start. Each one goes on to any neighbour but the one it came from, until it reaches the target or gives up.
 * cut: keys of links, gone: nodes, which are not there. { share: 0 to 1, hits, used: Map link -> walks that reached the target over it,
 * seen: how many walks came to each node, when: how far along its way a walk is there, 0 to 1, paths: some walks as lists of nodes, the last one says where it ended }.
 */
export function walk(net, start, target, { on = through(net, start, target), cut = new Set(), gone = new Set(), many = WALKS, long = LONG, seed = 5, keep = SPARKS } = {}) {
  const used = new Map(), seen = new Float32Array(net.n), when = new Float32Array(net.n), came = new Float32Array(net.n), paths = []; let hits = 0; const free = new Map(), nextOf = i => { let l = free.get(i); if (!l) free.set(i, l = net.near[i].filter(j => on[j] && !gone.has(j) && !cut.has(key(net, i, j)))); return l; };
  for (let w = 0; w < many; w++) {
    const rnd = random(seed * 7919 + w), path = [start]; let at = start, from = -1; while (path.length <= long && at !== target) { const l = nextOf(at), n = l.length - (from >= 0 && l.includes(from) ? 1 : 0); if (!n) break; let k = Math.floor(rnd() * n); let to = -1; for (const j of l) if (j !== from && k-- === 0) { to = j; break; } from = at; at = to; path.push(to); }
    const hit = at === target; for (const i of new Set(path)) seen[i]++; if (hit) { hits++; const links = new Set(); for (let i = 1; i < path.length; i++) { links.add(key(net, path[i - 1], path[i])); when[path[i]] += i / (path.length - 1); came[path[i]]++; } for (const k of links) used.set(k, (used.get(k) || 0) + 1); } if (w < keep) paths.push(path);
  } return { share: hits / many, hits, used, seen, when: when.map((x, i) => (came[i] ? x / came[i] : 0)), paths };
}
export const inHundred = r => (r.hits && r.share < 0.005 ? 'Less than 1' : String(Math.round(r.share * 100)));
/** The link that carries the most walks to the target, or null. Of two that carry the same, the one further from the start: a cut there leaves more as it is. */
export function busiest(net, r, start) { let best = null, most = 0; for (const [k, n] of r.used) { const a = Math.floor(k / net.n), b = k % net.n, m = n + (a === start || b === start ? -0.5 : 0); if (m > most) { most = m; best = k; } } return best; }

// ---------- from where to where: pure -------------------------------------------------------------
/** How much a node is worth to an attacker, 0 for nothing. */
export const worth = n => (isFinding(n) || n.kind !== 'node' ? 0 : isAdmin(n) && (isIdentity(n) || isHolder(n)) ? 6 : isKey(n) ? 5 : isData(n) ? 4 : isIdentity(n) ? 3 : isHolder(n) ? 1.5 : 0);
/** Where walks may begin: nodes that are open to the internet, else addresses and names on the outside, else what runs code. */
export function entries(G, net) { const rank = n => (n.kind !== 'node' || isFinding(n) ? 0 : exposure(n.props) === true ? (isCompute(n) ? 4 : 3) : /(^|[a-z])(Ip|IpAddress|DNSRecord|LoadBalancer\w*|Endpoint|Internet\w*)$/.test(n.category) ? 2 : isCompute(n) ? 1 : 0); return G.nodes.map((n, i) => [net.cat[i] >= 0 && net.near[i].length ? rank(n) : 0, i]).filter(x => x[0]).sort((a, b) => b[0] - a[0] || net.near[b[1]].length - net.near[a[1]].length).map(x => x[1]); }
/** What the walks from here may reach, the most valuable first: [{ i, share }]. Those that nearly nobody reaches come last. */
export function targets(G, net, start, most = 8) {
  const list = G.nodes.map((n, i) => [net.cat[i] >= 0 && i !== start && net.near[i].length && !net.has.has(start * net.n + i) ? worth(n) : 0, i]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 16), out = [];
  for (const [w, i] of list) { const r = walk(net, start, i, { many: 50, keep: 0 }); if (r.hits) out.push({ i, share: r.share, good: w + (r.share >= 0.25 ? 4 : r.share >= 0.15 ? 3 : r.share >= 0.06 ? 1.5 : 0) + (r.share > 0.85 ? -2 : 0) }); } return out.sort((a, b) => b.good - a.good || b.share - a.share).slice(0, most);
}
/** The first question: { start, list of targets }, or null when nothing of value can be reached. */
export function firstPair(G, net, chosen = []) {
  let best = null; const tryAt = s => { const list = targets(G, net, s); if (list.length && (!best || list[0].good > best.list[0].good + 0.5)) best = { start: s, list }; }; if (chosen.length === 2) { const r = walk(net, chosen[0], chosen[1], { many: 80, keep: 0 }); if (r.hits) return { start: chosen[0], list: [{ i: chosen[1], share: r.share, good: 9 }, ...targets(G, net, chosen[0]).filter(t => t.i !== chosen[1])] }; }
  if (chosen.length) { tryAt(chosen[0]); if (best) return best; } for (const s of entries(G, net).slice(0, 8)) tryAt(s); if (best) return best;
  const ends = [...net.near.keys()].filter(i => net.near[i].length > 0).sort((a, b) => net.near[a].length - net.near[b].length)[0]; if (ends === undefined) return null; tryAt(ends); if (best) return best; // nothing of value: then simply something that is a few links away
  const far = []; const seen = new Set([ends]); let ring = [ends]; for (let d = 0; ring.length && d < 6; d++) { const next = []; for (const i of ring) for (const j of net.near[i]) if (!seen.has(j)) { seen.add(j); next.push(j); } if (d && next.length) far.push(next[0]); ring = next; } const list = far.map(i => ({ i, share: walk(net, ends, i, { many: 80, keep: 0 }).share, good: 0 })).filter(t => t.share > 0); return list.length ? { start: ends, list } : null;
}
/** Which nodes stand on the stage: those that the most walks to the target come through. */
export function crowd(net, r, start, target, most = SHOWN) { const n = new Map(); for (const [k, c] of r.used) for (const i of [Math.floor(k / net.n), k % net.n]) n.set(i, (n.get(i) || 0) + c); n.delete(start); n.delete(target); return [start, ...[...n].sort((a, b) => b[1] - a[1]).slice(0, most - 2).map(x => x[0]), target]; }
/** Places for them, -1 to 1: the start at the left, the target at the right, and between them in the order in which the walks come by. */
export function stand(ids, when, seen) {
  const s = ids[0], t = ids.at(-1), mid = ids.slice(1, -1).sort((a, b) => when[a] - when[b]), at = new Map([[s, [-1, 0]], [t, [1, 0]]]), cols = Math.max(1, Math.min(5, Math.ceil(mid.length / 3.6))); let from = 0;
  for (let c = 0; c < cols; c++) { // the busiest in the middle of its column, and each second column a little lower, so that no link runs through a node
    const l = mid.slice(from, from += Math.ceil((mid.length - from) / (cols - c))).sort((a, b) => seen[b] - seen[a]), rows = l.map((i, k) => [k % 2 ? k + 1 : -k, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]), n = rows.length; rows.forEach((i, k) => at.set(i, [(c + 1) / (cols + 1) * 2 - 1 + (k % 2 ? 0.05 : -0.05), (n > 1 ? (1 - 2 * k / (n - 1)) * (c % 2 ? 0.8 : 1) : 0) + (c % 2 ? -0.12 : 0.08)])); } return at;
}

const NODE_VS = `uniform vec3 uHead; uniform float uCells; attribute vec4 aAt; attribute vec2 aLook; varying vec2 vUv; varying float vDim, vRing; varying vec2 vQ; void main() { float s = length(modelMatrix[0].xyz); vec3 c = (modelMatrix * vec4(aAt.xyz, 1.)).xyz, f = normalize(uHead - c), r = normalize(cross(vec3(0., 1., 0.001), f)), u = cross(f, r); vQ = position.xy * 2.; vUv = vec2((position.x + 0.5 + aLook.x) / uCells, position.y + 0.5); vDim = aLook.y; gl_Position = projectionMatrix * viewMatrix * vec4(c + (r * position.x + u * position.y) * aAt.w * 2.3 * s, 1.); }`;
const NODE_FS = 'uniform sampler2D uMap; uniform float uDark; varying vec2 vUv, vQ; varying float vDim; void main() { vec4 t = texture2D(uMap, vUv); if (t.a < 0.02) discard; vec3 g = vec3(dot(t.rgb, vec3(0.3, 0.59, 0.11))); gl_FragColor = vec4(mix(t.rgb, mix(g * 0.5, g * 0.4 + 0.5, 1. - uDark), vDim), t.a * mix(1., 0.6, vDim)); }';

export default {
  name: 'worlds', label: 'Parallel worlds', icon: 'SkillWorlds', line: 'What if I change this?', rooms: ['graph'], loose: true,
  how: { controller: 'Pull the trigger on a link or node of the copy on the right to take it out, then on empty space to run the walks', hand: 'Pinch a link or node of the copy on the right to take it out, then pinch in the air to run the walks', mouse: 'Click a link or node of the copy on the right to take it out, then click beside it to run the walks' },
  needs: kit => (netOf(kit.S.G).pairs.length > 1 ? null : 'It needs a few linked nodes on your canvas'),
  start(kit) {
    const { THREE, S, view } = kit, V = () => new THREE.Vector3(), stage = createStage(kit, 2.1, withoutCard(kit)), { box } = stage, face = createFacing(kit), v = V(), w = V(), o = V(), d = V(), still = () => !!kit.prefs.reduceMotion, dark = kit.theme !== 'light', icons = globalThis.window?.ICONS || {}, nameOf = i => kit.nameOf(G.nodes[i].id) || plain(G.nodes[i].category);
    const G = S.G, net = netOf(G), first = firstPair(G, net, [...S.sel.nodes].map(id => G.index.get(id)).filter(i => i !== undefined && net.cat[i] >= 0)); if (!first) { kit.refuse('Nothing on your canvas is more than one link away from its start'); return null; } const bring = putAway(kit), start = first.start; let which = 0, target = -1, on = null, now = null, then_ = null, cuts = [], pending = false, hint = null, ids = [], at = null, pairs = [], out = Float32Array.from(S.pos), home = null, run = null, masks = null, clock = 0, hot = null, quiet = new Set(), slid = 0, tags = [], hotTag = null, slot = new Map(), sparks = [], pulse = [0, 0], shownAt = [-1, -1];
    const half = 0.29, mid = [box.l + half + 0.03, box.r - half - 0.03], my = (box.t + box.b) / 2 + 0.06, high = 0.235, cards = [0, 1].map(() => createCard(kit, stage, 0.34, 0.115)), cardAt = mid.map(x => stage.at(x, box.b + 0.05));
    const lines = strips(THREE, kit.graph, 700, face.head, 3), lights = strips(THREE, kit.graph, SPARKS * 2 + 8, face.head, 5); let nodes = null, atlas = null, geo = null;
    const cutSet = () => new Set(cuts.filter(c => c.k !== undefined).map(c => c.k)), goneSet = () => new Set(cuts.filter(c => c.i !== undefined).map(c => c.i)), ends = k => [Math.floor(k / net.n), k % net.n];

    /** The nodes of the copy: one picture that holds all of them, and one square for each that turns to the head. */
    function build() {
      if (nodes) { drop(nodes); atlas.dispose(); } const C = 128, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = C * ids.length; cv.height = C; const paths = new Map(); ids.forEach((i, k) => { const l = kit.style.node(G.nodes[i]), x = k * C + C / 2; g.beginPath(); g.arc(x, C / 2, 50, 0, 7); g.fillStyle = l.color; g.fill(); g.lineWidth = 5; g.strokeStyle = BLUE; g.stroke(); g.fillStyle = l.ink; if (icons[l.icon]) { g.save(); g.translate(x - 30, C / 2 - 30); g.scale(2.5, 2.5); drawIcon(g, icons[l.icon], paths); g.restore(); } else { g.font = font(52, 600); g.textAlign = 'center'; g.fillText(l.letter, x, C / 2 + 18); } });
      atlas = new THREE.CanvasTexture(cv); atlas.colorSpace = THREE.NoColorSpace; atlas.anisotropy = 4; geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.instanceCount = ids.length; geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(ids.length * 4), 4)); geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(ids.length * 2), 2));
      nodes = effect(THREE, kit.graph, geo, new THREE.ShaderMaterial({ uniforms: { uHead: { value: kit.head.pos }, uCells: { value: ids.length }, uMap: { value: atlas }, uDark: { value: dark ? 1 : 0 } }, vertexShader: NODE_VS, fragmentShader: NODE_FS, transparent: true, depthWrite: false, toneMapped: false }), 4);
    }
    /** A new target: who stands on the stage, and where. */
    function aim(n) {
      which = n; target = first.list[n].i; on = through(net, start, target); cuts = []; quiet = new Set(); pending = false; now = then_ = walk(net, start, target, { on }); ids = crowd(net, now, start, target); at = stand(ids, now.when, now.seen); slot = new Map(ids.map((i, k) => [i, k])); const has = new Set(ids); pairs = net.pairs.filter(([a, b]) => has.has(a) && has.has(b)).map(([a, b]) => key(net, a, b)); hint = busiest(net, now, start);
      home = Float32Array.from(S.rest); // the others stay in their place and are not drawn
      for (const i of ids) { const [x, y] = at.get(i); stage.at(mid[0] + x * half, my + y * high, 0, v).toArray(home, i * 3); } for (const t of tags) t.tag.dispose(); tags = []; const put = (text, world, i, up, edge) => tags.push({ tag: createTag(kit, text, { edge, deg: 1.9 }), world, i, up }); for (const k of [0, 1]) { put('Start', k, start, -0.07, '#2dd4bf'); put('Target', k, target, -0.07, GOLD); }
      build(); title(); slid = still() ? 1 : 0; masks = null; begin(); kit.repaint(); kit.touch();
    }
    function title() { for (const t of tags.filter(x => x.top)) t.tag.dispose(); tags = tags.filter(x => !x.top); const l = cuts.filter(c => c.k !== undefined).length, n = cuts.length - l, what = [l && `${plural(l, 'link')} cut`, n && `${plural(n, 'node')} out`].filter(Boolean).join(', '); tags.push({ tag: createTag(kit, `Now: ${ids.length} of ${net.cat.reduce((n, c) => n + (c >= 0 ? 1 : 0), 0)} nodes`, { edge: dark ? '#9fb0bf' : '#6d7780', deg: 2.3 }), top: 0 }, { tag: createTag(kit, what ? `What if: ${what}` : 'The copy: change it', { edge: BLUE, deg: 2.3 }), top: 1 }); }
    /** Walks run through both worlds: the same ones, but for what is cut in the copy. */
    function begin() {
      then_ = cuts.length ? walk(net, start, target, { on, cut: cutSet(), gone: goneSet() }) : now; pending = false; quiet = new Set(cuts.length ? ids.filter(i => i !== start && (now.seen[i] >= 4 && then_.seen[i] < now.seen[i] * 0.2 || goneSet().has(i))) : []); hint = busiest(net, then_, start); sparks = []; const has = new Set(ids);
      [now, then_].forEach((r, world) => r.paths.forEach((p, j) => { let n = 1; while (n < p.length && has.has(p[n])) n++; if (n > 1) sparks.push({ world, path: p.slice(0, n), all: n === p.length && p.at(-1) === target, t: -(j / SPARKS) * RUN - (slid < 1 ? 0.9 : 0), pace: 0.8 + (j * 37 % 40) / 100, side: (j * 53 % 100) / 100 - 0.5, hit: false }); })); run = { t: still() ? 9 : slid < 1 ? -0.9 : 0 }; shownAt = [-1, -1]; if (!still()) kit.cue('whoosh', {}, { pitch: 0.4 }); kit.touch();
    }
    /** What went quiet beside what was taken out, in words. */
    const hushed = () => { const gone = goneSet(), n = [...quiet].filter(i => !gone.has(i)).length, more = gone.size ? 'other ' : ''; return n ? `${plural(n, more + 'node')} went quiet` : `No ${more}node went quiet`; };
    function finish() { const a = inHundred(now), b = inHundred(then_); run.over = true; kit.cue(cuts.length ? 'arrive' : 'select'); if (cuts.length) kit.say({ text: `${b} in 100 walks from ${short(nameOf(start), 20)} ${then_.share > now.share ? 'now' : 'still'} reach ${short(nameOf(target), 20)}. Before it was ${a}.${then_.share > now.share + 0.01 ? ' This only took wrong turns away.' : quiet.size ? ` ${hushed()}.` : ''}`, ms: 9000 }); kit.touch(); }
    function take(c, src) {
      if (c.i !== undefined && (c.i === start || c.i === target)) return kit.refuse(`The ${c.i === start ? 'start' : 'target'} must stay`, { src }); const was = cuts.findIndex(x => x.k === c.k && x.i === c.i); if (was >= 0) cuts.splice(was, 1); else cuts.push(c); pending = true; quiet = goneSet(); hint = null; kit.cue(was >= 0 ? 'undo' : 'cut', { src }); title(); kit.touch();
    }
    function snap(src) { if (!pending) { if (hint === null) return; take({ k: hint }, src); } begin(); }
    function undo() { if (!cuts.length) return false; cuts.pop(); kit.cue('undo'); title(); begin(); return true; }

    const place = (world, i, p) => { p.fromArray(out, i * 3); if (world) p.addScaledVector(stage.r, stage.wide(mid[1] - mid[0]) * smooth(slid)); return p; };
    /** What of the copy a ray points at: a node before a link. */
    function pick(ray, kind) {
      if (!ray || slid < 1) return null; kit.inGraph(o.fromArray(ray.o), o); kit.inGraph(d.fromArray(ray.d).add(v.fromArray(ray.o)), d).sub(o).normalize(); const cone = kind === 'hand' ? 0.03 : kind === 'mouse' ? 0.012 : 0.02; let best = null, least = 1;
      for (const i of ids) { place(1, i, v).sub(o); const t = v.dot(d); if (t <= 0) continue; const off = Math.sqrt(Math.max(0, v.lengthSq() - t * t)) / t, r = view.radius(i) / t * 1.1 + cone * 0.5; if (off < r && off < least) { least = off; best = { i }; } } if (best) return best; least = cone;
      for (const k of pairs) { const [a, b] = ends(k); place(1, a, v); place(1, b, w); for (let j = 1; j < 16; j++) { const x = v.x + (w.x - v.x) * j / 16 - o.x, y = v.y + (w.y - v.y) * j / 16 - o.y, z = v.z + (w.z - v.z) * j / 16 - o.z, t = x * d.x + y * d.y + z * d.z, off = t > 0 ? Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)) / t : 9; if (off < least) { least = off; best = { k }; } } } return best;
    }
    const same = (a, b) => a?.i === b?.i && a?.k === b?.k, isCut = c => cuts.some(x => same(x, c));
    function hover() {
      let to = null; for (const s of kit.sources()) if (s.tracked && s.hit?.on !== 'panel') to = pick(s.ray, s.kind) || to; if (same(to, hot)) return; hot = to; hotTag?.dispose(); hotTag = null; if (!hot) return;
      const text = hot.i !== undefined ? hot.i === start || hot.i === target ? short(nameOf(hot.i), 26) : `${isCut(hot) ? 'Put back' : 'Take out'}: ${short(nameOf(hot.i), 24)}` : isCut(hot) ? 'Join this link again' : hot.k === hint ? 'Cut this link: the busiest' : 'Cut this link'; hotTag = createTag(kit, text, { edge: isCut(hot) ? BLUE : RED, deg: 2.1 });
    }
    const A = [0, 0, 0], B = [0, 0, 0], M = [0, 0, 0], teal = rgb('#2dd4bf'), gold = rgb(dark ? GOLD : '#d08a00'), red = rgb(dark ? RED : '#d8402f'), blue = rgb(dark ? BLUE : '#1677b5'), grey = rgb(dark ? '#8794a1' : '#7d8790');
    function draw(dt) {
      face.update(); const cut = cutSet(), gone = goneSet(), thin = stage.size(0.0016), beat = 0.5 + 0.5 * Math.sin(clock * 4); lines.begin();
      for (const k of pairs) { // the links of the copy. The real ones are drawn by the graph itself
        const [a, b] = ends(k), dead = gone.has(a) || gone.has(b) || quiet.has(a) || quiet.has(b); place(1, a, v).toArray(A); place(1, b, w).toArray(B); const lit = hot?.k === k; if (cut.has(k)) { for (const [from, to] of [[0, 0.4], [0.6, 1]]) { for (let x = 0; x < 3; x++) M[x] = A[x] + (B[x] - A[x]) * from; const E = [0, 1, 2].map(x => A[x] + (B[x] - A[x]) * to); lines.add(M, E, red, stage.size(0.0034), 0.95); } v.add(w).multiplyScalar(0.5); const R = stage.size(0.021); for (const q of [1, -1]) { w.copy(v).addScaledVector(stage.r, R).addScaledVector(stage.u, R * q).toArray(A); w.copy(v).addScaledVector(stage.r, -R).addScaledVector(stage.u, -R * q).toArray(B); lines.add(A, B, red, stage.size(0.0036), 1); } continue; }
        if (k === hint && !lit && run?.over) lines.add(A, B, gold, stage.size(0.004), 0.45 + 0.5 * beat); else lines.add(A, B, lit ? red : grey, lit ? stage.size(0.0045) : thin, lit ? 1 : dead ? 0.08 : 0.28);
      }
      const cx = stage.at(mid[1], my, 0, v).clone(), N = 72, rx = stage.wide(half + 0.055), ry = stage.wide(high + 0.06), open = smooth(slid * 1.4 - 0.4); if (open > 0) for (let j = 0; j < N; j += 2) { const p = j / N * Math.PI * 2 + (still() ? 0 : clock * 0.03), q = p + Math.PI * 2 / N * 1.1; w.copy(cx).addScaledVector(stage.r, Math.cos(p) * rx).addScaledVector(stage.u, Math.sin(p) * ry).toArray(A); w.copy(cx).addScaledVector(stage.r, Math.cos(q) * rx).addScaledVector(stage.u, Math.sin(q) * ry).toArray(B); lines.add(A, B, blue, stage.size(0.0022), 0.6 * open); }
      for (let world = 0; world < 2; world++) for (const [i, c] of [[start, teal], [target, gold]]) { place(world, i, v); face.at(v); const R = view.radius(i) * (1.45 + (i === target ? pulse[world] * 0.5 : 0)); for (let j = 0; j < 20; j++) { const p = j / 20 * Math.PI * 2, q = (j + 1) / 20 * Math.PI * 2; w.copy(v).addScaledVector(face.r, Math.cos(p) * R).addScaledVector(face.u, Math.sin(p) * R).toArray(A); w.copy(v).addScaledVector(face.r, Math.cos(q) * R).addScaledVector(face.u, Math.sin(q) * R).toArray(B); lines.add(A, B, c, stage.size(0.0028), 0.9); } } lines.end(); pulse[0] = Math.max(0, pulse[0] - dt * 5); pulse[1] = Math.max(0, pulse[1] - dt * 5);
      ids.forEach((i, k) => { place(1, i, v); geo.attributes.aAt.setXYZW(k, v.x, v.y, v.z, view.radius(i) * (hot?.i === i ? 1.2 : 1)); const now_ = geo.attributes.aLook.getY(k), to = quiet.has(i) ? 1 : 0; geo.attributes.aLook.setXY(k, k, still() ? to : now_ + (to - now_) * Math.min(1, dt * 4)); }); geo.attributes.aAt.needsUpdate = geo.attributes.aLook.needsUpdate = true;
      lights.begin(); if (!still()) for (const s of sparks) { // a spark is one walk. It fades where its walk leaves the stage or ends
        s.t += dt; const e = s.t / STEP * s.pace; if (e < 0) continue; const n = s.path.length - 1; if (e >= n) { if (s.all && !s.hit) pulse[s.world] = 1; s.hit = true; if (e > n + 5) { s.t = -((s.side + 0.5) * RUN); s.hit = false; } continue; } if (s.world && pending) continue; const k = Math.floor(e), f = e - k, a = s.path[k], b = s.path[k + 1]; place(s.world, a, v); place(s.world, b, w); const fade = !s.all && k === n - 1 ? 1 - f : 1; w.sub(v); v.addScaledVector(w, f).addScaledVector(stage.u, stage.size(0.012) * s.side).toArray(A); w.setLength(Math.min(w.length() * 0.1, stage.size(0.016))); v.sub(w).toArray(B); s.all ? lights.add(B, A, gold, stage.size(0.0078), 0.5, 1) : lights.add(B, A, gold, stage.size(0.005), 0.25 * fade, 0.75 * fade); /* those that arrive are what counts */;
      } lights.end();
      const up = smooth(slid); for (const t of tags) { if (t.top !== undefined) stage.at(mid[t.top], my + high + 0.115, 0, v); else place(t.world, t.i, v).addScaledVector(stage.u, stage.wide(t.up)); t.tag.mesh.material.opacity = up; t.tag.place(face, v); }
      if (hotTag) { if (hot.i !== undefined) place(1, hot.i, v); else { const [a, b] = ends(hot.k); place(1, a, v).add(place(1, b, w)).multiplyScalar(0.5); } v.addScaledVector(stage.u, stage.wide(0.058)); hotTag.place(face, v); }
      const part = Math.min(1, Math.max(0, run.t / RUN)); [now, then_].forEach((r, k) => { const n = k && pending ? -2 : part >= 1 ? 1000 : Math.round(r.share * 100 * smooth(part)); if (n !== shownAt[k]) { shownAt[k] = n; cards[k].paint((g, W, H, C) => { if (k) { g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 34); g.lineWidth = 6; g.strokeStyle = dark ? BLUE : '#1677b5'; g.stroke(); } g.textAlign = 'center'; g.fillStyle = C.text; g.font = font(62, 600); line(g, n === -2 ? '? in 100' : `${n === 1000 ? inHundred(r) : n} in 100`, W / 2, 78, W - 30); g.font = font(35); g.fillStyle = C.muted; line(g, n === -2 ? 'Run the walks to see' : 'walks reach the target', W / 2, 134, W - 30); }); } cards[k].mesh.material.opacity = up; cards[k].place(cardAt[k]); });
    }
    kit.view.labelBudget(9); face.update(); aim(0); // few names: the stage is small
    return {
      rate: 60,
      intent(i) {
        if (i.type !== (i.kind === 'hand' ? 'tap' : 'press') || i.hit?.on === 'panel') return false; const s = kit.source(i.src); if (!s || s.kind === 'hand' && bareFist(kit, s)) return false; let c = pick(s.ray, s.kind); if (c) i.own = true; if (!c && ['node', 'badge'].includes(i.hit?.on)) { const k = G.index.get(i.hit.id); if (slot.has(k)) c = { i: k }; } if (!c && i.hit?.on === 'link') { const l = G.curves[G.curveIndex.get(i.hit.id)], k = l && key(net, l.a, l.b); if (pairs.includes(k)) c = { k }; } // the same thing in the graph as it is now means the copy too
        if (c) { take(c, i.src); return true; } if (pending) { snap(i.src); return true; } return false;
      },
      frame(dt) {
        clock += dt; const e = still() ? 1 : 1 - Math.exp(-dt * 5); let far = 0; for (let i = 0; i < out.length; i++) { const x = home[i] - out[i]; out[i] += x * e; far = Math.max(far, Math.abs(x)); } if (slid < 1 && far < stage.size(0.25)) slid = Math.min(1, slid + dt / 0.8); if (run) { run.t += dt; if (!run.over && run.t >= RUN) finish(); } hover(); draw(dt);
      },
      positions: () => out,
      paint(shown) {
        if (!masks) { const has = new Set(ids), a = new Set(pairs); masks = { selNodes: null, halo: new Uint8Array(net.n), dim: null, selCurves: null, haloCurves: null, pathCurves: null, dimCurves: null, hidden: Uint8Array.from(G.nodes, (_, i) => (has.has(i) ? 0 : 1)), curveHidden: Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || !a.has(key(net, c.a, c.b)) ? 1 : 0)) }; } Object.assign(shown, masks);
      },
      undo,
      bar() {
        const a = inHundred(now), b = inHundred(then_), keys = [{ id: 'snap', label: pending || hint === null ? 'Snap' : 'Cut the lit link', icon: pending || hint === null ? 'PlayOutline' : 'VectorLink', tip: pending ? 'Run the walks through both' : 'Cut the link that carries the most walks, and run them again', off: pending || hint !== null && run.over ? null : run.over ? 'No walk gets through any more' : 'The walks are running', do: () => snap() }, { id: 'undo', label: 'Undo cut', icon: 'ArrowLeft', off: cuts.length ? null : 'Nothing is cut', do: undo }, { id: 'target', label: 'Next target', icon: 'CrosshairsGps', tip: 'Another node that is worth something', off: first.list.length > 1 ? null : 'There is no other target', do: () => aim((which + 1) % first.list.length) }];
        if (pending) return { text: 'Now run the walks', sub: `${{ hand: 'Pinch in the air', mouse: 'Click beside it' }[kit.kind()] || 'Trigger on empty space'}, or press Snap`, keys }; if (!run.over) return { text: 'Random walks are running', sub: `${short(nameOf(start), 18)} to ${short(nameOf(target), 18)}`, keys };
        return cuts.length ? { text: then_.hits ? `${b} in 100 walks get there, before ${a}` : `No walk gets there, before ${a} in 100`, sub: then_.share > now.share + 0.01 ? 'That only took wrong turns away, on your canvas' : `${hushed()}, of the ${ids.length} shown`, keys } : { text: `${a} in 100 walks reach the target`, sub: `Cut a link in the copy. To ${short(nameOf(target), 18)}, on your canvas`, keys };
      },
      /** For the tests. */
      state: () => ({ start, target, ids: [...ids], cuts: cuts.map(c => ({ ...c })), pending, now: now.share, then: then_.share, over: !!run?.over, ready: slid >= 1, hint, quiet: [...quiet], pairs: pairs.length, others: first.list.length, linkAt: hint === null ? null : (() => { const [a, b] = ends(hint); return place(1, a, V()).add(place(1, b, V())).multiplyScalar(0.5).applyMatrix4(kit.graph.matrixWorld).toArray(); })(), nodeAt: ids.map(i => place(1, i, V()).applyMatrix4(kit.graph.matrixWorld).toArray()) }),
      stop() { bring(); for (const t of tags) t.tag.dispose(); hotTag?.dispose(); for (const c of cards) c.dispose(); drop(lines.mesh); drop(lights.mesh); drop(nodes); atlas.dispose(); kit.view.labelBudget(kit.captions()); },
    };
  },
};
