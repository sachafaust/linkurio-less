// Motif stamp: a small shape of 3 to 5 linked nodes is traced in the graph and hangs as a stencil beside it. Every place with the same
// shape lights up. The same search runs on shuffled copies of the graph, in which every node keeps its number of links, so one
// sees whether the count is unusual. The stencil can be taken by the grip or a fist, and thrown at the graph: the matches light again.
import '../powers.js';
import { drawIcon } from '../ink.js';
import { bareFist, drop, strips } from './_fx.js';
import { rgb } from './_draw.js';
import { createFacing } from './_tag.js';
import { holds, pressed } from './_hands.js';
import { putAway, withoutCard } from './_scenery.js';
import { createCard, createStage, font, line, plain, plural, random, smooth } from './_stage.js';

export const MOST = 5, COPIES = 40, STEPS = 400000; // corners, shuffled copies, and how many steps one count may take
const WAVE = 1.3, SLICE = 5, ANY = -1; // seconds until the last match is lit; milliseconds of counting in one frame

// ---------- the graph as the search sees it: pure ----------------------------------------------
/** { n, cat: number of the type of each node, or -2 for one that does not count, names, near: [[neighbour]], pairs: [[a, b]] }. Each pair once, whatever links lie between the two. */
export function netOf(G) {
  const n = G.nodes.length, names = [], at = new Map(), cat = new Int32Array(n).fill(-2); G.nodes.forEach((d, i) => { if (G.hidden[i] || G.grey?.[i] || d.kind === 'hub') return; let k = at.get(d.category); if (k === undefined) { at.set(d.category, k = names.length); names.push(d.category); } cat[i] = k; });
  const seen = new Set(), pairs = []; G.curves.forEach((c, k) => { if (c.a === c.b || cat[c.a] < 0 || cat[c.b] < 0 || G.curveHidden?.[k] || G.curveGrey?.[k]) return; const a = Math.min(c.a, c.b), b = Math.max(c.a, c.b), key = a * n + b; if (!seen.has(key)) { seen.add(key); pairs.push([a, b]); } }); return linked({ n, cat, names, pairs });
}
function linked(net) { const { n, pairs } = net; net.near = Array.from({ length: n }, () => []); net.has = new Set(); for (const [a, b] of pairs) { net.near[a].push(b); net.near[b].push(a); net.has.add(a * n + b); net.has.add(b * n + a); } return net; }
/** The same nodes with their links dealt out anew: two links swap their ends, again and again. Every node keeps as many as it had. */
export function shuffled(net, rnd) {
  const { n } = net, pairs = net.pairs.map(p => [...p]), has = new Set(pairs.flatMap(([a, b]) => [a * n + b, b * n + a])), m = pairs.length; for (let t = 0; t < m * 6; t++) {
    const x = pairs[Math.floor(rnd() * m)], y = pairs[Math.floor(rnd() * m)]; if (x === y) continue; let [a, b] = x, [c, d] = y; if (rnd() < 0.5) [c, d] = [d, c]; if (a === c || a === d || b === c || b === d || has.has(a * n + d) || has.has(c * n + b)) continue;
    for (const [p, q] of [[a, b], [c, d]]) { has.delete(p * n + q); has.delete(q * n + p); } for (const [p, q] of [[a, d], [c, b]]) { has.add(p * n + q); has.add(q * n + p); } x[0] = a; x[1] = d; y[0] = c; y[1] = b;
  } return linked({ n, cat: net.cat, names: net.names, pairs });
}
/** The shape that these nodes make: { cats, links: [[corner, corner]] }, with every link that is between them. */
export function shapeOf(net, ids) { const links = []; ids.forEach((a, i) => ids.forEach((b, j) => { if (i < j && net.has.has(a * net.n + b)) links.push([i, j]); })); return { cats: ids.map(i => net.cat[i]), links }; }
/** In which order to look for the corners: the rarest type first, then always one that is linked to an earlier one. */
function orderOf(net, shape) {
  const k = shape.cats.length, size = c => (c === ANY ? 1e9 : net.sizes[c] || 0), near = Array.from({ length: k }, () => []); for (const [a, b] of shape.links) { near[a].push(b); near[b].push(a); }
  net.sizes ||= net.cat.reduce((m, c) => { if (c >= 0) m[c] = (m[c] || 0) + 1; return m; }, []); const left = new Set(shape.cats.keys()), out = [[...left].sort((a, b) => size(shape.cats[a]) - size(shape.cats[b]) || near[b].length - near[a].length)[0]]; left.delete(out[0]);
  while (left.size) { const next = [...left].filter(c => near[c].some(x => out.includes(x))).sort((a, b) => near[b].filter(x => out.includes(x)).length - near[a].filter(x => out.includes(x)).length || size(shape.cats[a]) - size(shape.cats[b]))[0]; if (next === undefined) return null; out.push(next); left.delete(next); } return { out, back: out.map((c, i) => near[c].map(x => out.indexOf(x)).filter(x => x < i)) };
}
/** Looks for all places with this shape, piece by piece: it yields now and then, so that a frame can go on. each(ids by corner) for every way to lay the shape on the graph. Returns { ways, full: false when it gave up }. */
export function* search(net, shape, { steps = STEPS, each = null } = {}) {
  const order = orderOf(net, shape); if (!order) return { ways: 0, full: true }; const { out, back } = order, k = out.length, at = new Int32Array(k), lists = Array(k), pos = new Int32Array(k), ids = new Int32Array(k); let ways = 0, used = 0;
  const all = []; const first = shape.cats[out[0]]; for (let i = 0; i < net.n; i++) if (net.cat[i] >= 0 && (first === ANY || net.cat[i] === first)) all.push(i); lists[0] = all; pos[0] = 0; let d = 0;
  while (d >= 0) {
    if (++used > steps) return { ways, full: false }; if (used % 4000 === 0) yield; if (pos[d] >= lists[d].length) { d--; continue; } const x = lists[d][pos[d]++], c = shape.cats[out[d]]; if (net.cat[x] < 0 || c !== ANY && net.cat[x] !== c) continue; let ok = true; for (let e = 0; e < d && ok; e++) if (at[e] === x) ok = false; for (const b of back[d]) if (ok && !net.has.has(at[b] * net.n + x)) ok = false; if (!ok) continue;
    at[d] = x; if (d === k - 1) { ways++; if (each) { for (let e = 0; e < k; e++) ids[out[e]] = at[e]; each(ids); } continue; } d++; pos[d] = 0; let best = net.near[at[back[d][0]]]; for (const b of back[d]) if (net.near[at[b]].length < best.length) best = net.near[at[b]]; lists[d] = best;
  } return { ways, full: true };
}
export function run(it) { for (;;) { const r = it.next(); if (r.done) return r.value; } }
/** In how many ways the shape lies on itself. A triangle of one type lies on the same three nodes in six ways, and that is one match. */
export function turns(shape) { const k = shape.cats.length, has = new Set(shape.links.flatMap(([a, b]) => [a * k + b, b * k + a])); let n = 0; const go = p => { const i = p.length; if (i === k) { n++; return; } for (let x = 0; x < k; x++) { if (p.includes(x) || shape.cats[x] !== shape.cats[i]) continue; let ok = true; for (let j = 0; j < i && ok; j++) if (has.has(j * k + i) !== has.has(p[j] * k + x)) ok = false; if (ok) go([...p, x]); } }; go([]); return n; }
/** A shape to begin with: three nodes that are all linked, or three in a row, of different types, in a combination that is found several times. The nodes of one of them, or null. near(i): how well a node stands before the wearer, less is better. */
export function commonShape(net, near = () => 0) {
  const found = new Map(), add = (ids, closed) => { const c = ids.map(i => net.cat[i]), key = closed ? 't' + [...c].sort((a, b) => a - b).join() : 'p' + (c[0] < c[2] ? c : [c[2], c[1], c[0]]).join(), f = found.get(key) || { n: 0, closed, kinds: new Set(c).size, hub: 0, ids: null, d: Infinity }; found.set(key, f); f.n++; f.hub = Math.max(f.hub, ...ids.map(i => net.near[i].length)); const d = ids.reduce((a, i) => a + near(i), 0); if (d < f.d) { f.d = d; f.ids = ids; } };
  for (const [a, b] of net.pairs) { const [x, y] = net.near[a].length < net.near[b].length ? [a, b] : [b, a]; for (const c of net.near[x]) if (c > Math.max(a, b) && net.has.has(c * net.n + y)) add([a, b, c], true); }
  let work = 0; for (let m = 0; m < net.n && work < 60000; m++) { const l = net.near[m]; if (l.length > 40) continue; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { work++; if (!net.has.has(l[i] * net.n + l[j])) add([l[i], m, l[j]], false); } }
  const good = f => (f.n < 2 ? 0.2 : f.n <= 30 ? Math.min(f.n, 12) : 6) * (f.closed ? 3 : 1) * f.kinds * (f.hub > net.n * 0.3 ? 0.35 : 1); // what hangs on the one node that has all the links says little
  return [...found.values()].sort((a, b) => good(b) - good(a))[0]?.ids || null;
}
/** What the count means: { text, sure }. counts: of the shuffled copies. */
export function verdict(n, counts) {
  const mean = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length), top = Math.max(...counts), low = Math.min(...counts), about = mean >= 1 ? `about ${Math.round(mean).toLocaleString('en-US')}` : mean > 0 ? 'less than 1' : 'never';
  return { mean, about, text: n > top && n > mean * 1.3 ? (mean === 0 ? `None in ${counts.length} shuffled copies` : mean < 1 ? 'Far more than chance makes' : n / mean >= 1.8 ? `${Math.max(2, Math.round(n / Math.round(mean)))} times what chance makes` : 'More than chance makes') : n < low && n < mean * 0.77 ? 'Rarer than by chance' : 'No more than chance makes', high: n > top && n > mean * 1.3 };
}
/** The bars of the small picture: { from, step, bars: how many copies, at: where the real count stands, 0 to 1, last }. */
export function bins(n, counts, most = 7) { const top = Math.max(1, ...counts), step = Math.max(1, Math.ceil((top + 1) / most)), bars = Array(Math.floor(top / step) + 1).fill(0); for (const c of counts) bars[Math.floor(c / step)]++; const last = Math.max(n * 1.12, step * bars.length); return { step, bars, last, at: n / last }; }
/** Where the corners stand on the card, -1 to 1. A corner that holds all the others stands in the middle, else they go round. */
export function cornersOf(shape) {
  const k = shape.cats.length, near = Array.from({ length: k }, () => []); for (const [a, b] of shape.links) { near[a].push(b); near[b].push(a); } if (k === 1) return [[0, 0]]; if (k === 2) return [[-0.7, 0], [0.7, 0]];
  const mid = shape.links.length === k - 1 && k > 3 ? near.findIndex(l => l.length === k - 1) : -1, ring = []; let at = near.map((l, i) => [l.length, i]).filter(([, i]) => i !== mid).sort((a, b) => a[0] - b[0])[0][1]; const left = new Set(near.keys()); left.delete(mid); // round the ring from neighbour to neighbour, beginning at an end
  while (left.size) { ring.push(at); left.delete(at); const next = near[at].find(x => left.has(x)) ?? [...left][0]; if (next === undefined) break; at = next; } const out = []; if (mid >= 0) out[mid] = [0, 0]; ring.forEach((c, i) => { const a = Math.PI / 2 + (ring.length === 4 ? Math.PI / 4 : 0) - i / ring.length * Math.PI * 2; out[c] = [Math.cos(a) * 0.95, Math.sin(a) * 0.95]; }); return out;
}

export default {
  name: 'motif', label: 'Motif stamp', icon: 'SkillMotif', line: 'Where else does this shape happen?', rooms: ['graph'], loose: true,
  how: { controller: 'Hold the trigger and draw over 3 to 5 linked nodes, or press them one by one', hand: 'Pinch and draw over 3 to 5 linked nodes, or pinch them one by one', mouse: 'Hold the button and draw over 3 to 5 linked nodes, or click them one by one' },
  needs: kit => (commonShape(netOf(kit.S.G)) ? null : 'It needs at least 3 linked nodes on your canvas'),
  start(kit) {
    const { THREE, S } = kit, V = () => new THREE.Vector3(), stage = createStage(kit, 2.1, withoutCard(kit)), { box } = stage, v = V(), w = V(), face = createFacing(kit), still = () => !!kit.prefs.reduceMotion, icons = globalThis.window?.ICONS || {}, paths = new Map();
    const wide = 0.36, card = createCard(kit, stage, wide, 0.38), chart = createCard(kit, stage, wide, 0.25), left = box.l + wide / 2, cardAt = stage.at(left, box.t - 0.19), chartAt = stage.at(left, box.b + 0.125), middle = stage.at((box.l + wide + 0.05 + box.r) / 2, (box.t + box.b) / 2);
    let G = null, net = null, home = null, out = null, curveOf = null, ids = [], any = new Set(), auto = true, spots = [], found = null, work = null, masks = null, wave = null, clock = 0, painted = 0, drawing = null, grab = null, fly = null, glowOld = true; const beams = strips(THREE, kit.graph, 1500, face.head, 2);
    const look = i => kit.style.node(G.nodes[ids[i]]), shape = () => { const s = shapeOf(net, ids); any.forEach(i => { s.cats[i] = ANY; }); return s; };
    function load() {
      const fresh = G?.nodes.length !== S.G.nodes.length; G = S.G; net = netOf(G); curveOf = new Map(); G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden[k]) return; const key = Math.min(c.a, c.b) * net.n + Math.max(c.a, c.b); curveOf.set(key, [...(curveOf.get(key) || []), k]); });
      const l = box.l + wide + 0.05; home = stage.fill(S.rest, G.nodes.map((_, i) => i).filter(i => !G.hidden[i]), (l + box.r) / 2, (box.t + box.b) / 2 + 0.04, (box.r - l) / 2, (box.t - box.b) / 2 - 0.04); if (fresh || !out) out = Float32Array.from(S.pos);
    }
    // ---------- the two cards
    function paintCard() {
      const s = shape(), at = cornersOf(s); card.paint((g, W, H, C) => {
        const R = W * 0.092, cx = W / 2, cy = H * 0.49, X = W * 0.29, Y = H * 0.27; spots = at.map(([x, y]) => [cx + x * X, cy - y * Y - (ids.length === 3 ? H * 0.0 : 0)]); g.textAlign = 'center'; g.fillStyle = C.muted; g.font = font(31); g.fillText(ids.length < 3 ? 'Your shape so far' : 'The stencil', cx, 52);
        g.lineCap = 'round'; for (const [wd, a] of [[26, 0.25], [9, 1]]) { g.lineWidth = wd; g.strokeStyle = C.line; g.globalAlpha = a; for (const [a_, b] of s.links) { g.beginPath(); g.moveTo(...spots[a_]); g.lineTo(...spots[b]); g.stroke(); } } g.globalAlpha = 1;
        s.cats.forEach((c, i) => { const [x, y] = spots[i]; g.beginPath(); g.arc(x, y, R, 0, 7); const l = look(i), d = icons[l.icon]; g.fillStyle = c === ANY ? '#6b7480' : l.color; g.fill(); g.lineWidth = 5; g.strokeStyle = '#f3ead7'; g.stroke(); if (c === ANY) { g.setLineDash([14, 12]); g.beginPath(); g.arc(x, y, R * 1.35, 0, 7); g.strokeStyle = C.text; g.stroke(); g.setLineDash([]); g.fillStyle = '#ffffff'; g.font = font(40, 600); g.fillText('?', x, y + 14); } else if (!d) { g.fillStyle = l.ink; g.font = font(40, 600); g.fillText(l.letter, x, y + 14); } else { g.save(); g.translate(x - R * 0.58, y - R * 0.58); g.scale(R * 1.16 / 24, R * 1.16 / 24); g.fillStyle = l.ink; drawIcon(g, d, paths); g.restore(); }
          g.font = font(31); const t = c === ANY ? 'Any type' : plain(net.names[c]), tw = Math.min(W * 0.46, g.measureText(t).width) + 18, tx = Math.max(tw / 2 + 14, Math.min(W - tw / 2 - 14, x)), ty = y + R + (c === ANY ? 44 : 34); g.globalAlpha = 0.85; g.fillStyle = C.bg; g.fillRect(tx - tw / 2, ty - 27, tw, 36); g.globalAlpha = 1; g.fillStyle = C.text; line(g, t, tx, ty, W * 0.46); });
      }); if (ids.length < 3) chart.mesh.visible = false;
    }
    function paintChart() {
      if (!found) { chart.mesh.visible = false; return; } chart.paint((g, W, H, C) => {
        g.textAlign = 'left'; g.fillStyle = C.text; g.font = font(43, 600); line(g, `${found.n.toLocaleString('en-US')}${found.full ? '' : ' or more'} ${found.n === 1 ? 'match' : 'matches'} here`, 34, 66, W - 60); g.fillStyle = C.muted; g.font = font(33); const done = found.counts.length; if (!found.full) { line(g, 'Too many to compare.', 34, 116, W - 60); line(g, 'Trace a rarer shape.', 34, 158, W - 60); return; }
        if (done < 4) { line(g, 'Shuffling the links…', 34, 114, W - 60); return; } const say = verdict(found.n, found.counts), b = bins(found.n, found.counts); line(g, `By chance ${say.about}`, 34, 114, W - 60);
        const x0 = 40, x1 = W - 44, base = H - 56, high = base - 150, top = Math.max(...b.bars), X = n => x0 + (x1 - x0) * n / b.last; g.fillStyle = C.bar; b.bars.forEach((k, i) => { const h = k ? Math.max(6, high * k / top) : 0, wd = Math.max(5, X((i + 1) * b.step) - X(i * b.step) - 5); g.fillRect(X(i * b.step), base - h, wd, h); }); g.fillRect(x0, base, x1 - x0, 3);
        g.fillStyle = say.high ? C.line : C.text; const at = Math.min(x1 - 4, X(found.n)); g.fillRect(at - 4, base - high, 8, high); g.textAlign = 'center'; g.font = font(32, 600); g.fillText(found.n.toLocaleString('en-US'), Math.min(x1 - 14, at), base + 38); g.font = font(29); g.fillStyle = C.muted; if (at - x0 > 70) g.fillText('0', x0 + 8, base + 38); const mx = X(say.mean); if (Math.abs(at - mx) > 90 && mx - x0 > 50) g.fillText(Math.round(say.mean).toLocaleString('en-US'), mx, base + 38);
      });
    }
    // ---------- the search
    /** Every match in the graph, at once: it is one search. The copies follow, a little in each frame. */
    function solve(from = null) {
      const s = shape(), lit = new Uint8Array(net.n), links = new Set(); const r = run(search(net, s, { each: at => { for (let c = 0; c < at.length; c++) lit[at[c]] = 1; for (const [a, b] of s.links) links.add(Math.min(at[a], at[b]) * net.n + Math.max(at[a], at[b])); } }));
      found = { s, n: Math.max(1, Math.round(r.ways / turns(s))), full: r.full, lit, links, counts: [], self: turns(s) }; work = r.full ? { rnd: random(11), it: null } : null; light(from); paintCard(); paintChart(); kit.touch();
    }
    /** The matches light up one after the other, away from a place in the graph. */
    function light(from = null) {
      const mid = from || v.fromArray(home, ids[0] * 3).clone(), far = new Float32Array(net.n); let most = 0; for (let i = 0; i < net.n; i++) if (found.lit[i]) { far[i] = Math.hypot(home[i * 3] - mid.x, home[i * 3 + 1] - mid.y, home[i * 3 + 2] - mid.z); most = Math.max(most, far[i]); } wave = { far, most: most || 1, t: still() ? 9 : 0, on: -1 }; if (!still()) kit.cue('whoosh', {}, { pitch: 0.7 }); step(0);
    }
    function step(dt) {
      if (!wave) return; wave.t += dt; const r = smooth(wave.t / WAVE) * wave.most * 1.02 + 1e-4; let on = 0; const lit = new Uint8Array(net.n); for (let i = 0; i < net.n; i++) if (found.lit[i] && wave.far[i] <= r) { lit[i] = 1; on++; } if (on === wave.on && wave.t < WAVE) return; if (on > wave.on && wave.on > 0 && !still() && clock - painted > 0.12) { painted = clock; kit.cue('strand', {}, { pitch: Math.min(1, wave.t / WAVE) }); } wave.on = on;
      const curves = new Uint8Array(G.curves.length), dark = new Uint8Array(G.curves.length).fill(1); for (const key of found.links) { const a = Math.floor(key / net.n), b = key % net.n; if (lit[a] && lit[b]) for (const k of curveOf.get(key) || []) { curves[k] = 1; dark[k] = 0; } }
      glowOld = true; masks = { selNodes: null, halo: lit, dim: Uint8Array.from(lit, x => 1 - x), selCurves: null, haloCurves: curves, pathCurves: null, dimCurves: dark }; kit.repaint(); if (wave.t >= WAVE) { wave = null; if (!still()) kit.cue('arrive'); }
    }
    const marks = list => { const m = new Uint8Array(net.n); for (const i of list) m[i] = 1; return m; };
    /** While a shape is traced: what it has, and what could come next. */
    function tracing() { glowOld = true; const next = marks(ids.flatMap(i => net.near[i])), has = marks(ids), curves = new Uint8Array(G.curves.length); for (const [a, b] of shapeOf(net, ids).links) for (const k of curveOf.get(Math.min(ids[a], ids[b]) * net.n + Math.max(ids[a], ids[b])) || []) curves[k] = 1; masks = ids.length ? { selNodes: has, halo: next, dim: Uint8Array.from(next, (x, i) => (x || has[i] ? 0 : 1)), selCurves: null, haloCurves: curves, pathCurves: null, dimCurves: Uint8Array.from(G.curves, c => (has[c.a] || has[c.b] ? 0 : 1)) } : { selNodes: null, halo: null, dim: null, selCurves: null, haloCurves: null, pathCurves: null, dimCurves: null }; kit.repaint(); }
    /** Light on the links of the matches, over the thin lines of the graph. */
    function shine() {
      if (!glowOld) return; glowOld = false; const c = rgb(kit.theme === 'light' ? '#148f8a' : '#2dd4bf'), p = out, put = (a, b) => beams.add([p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], c, stage.size(0.0036), 0.85); beams.begin();
      if (found) { for (const key of found.links) { const a = Math.floor(key / net.n), b = key % net.n; if (masks.halo[a] && masks.halo[b]) put(a, b); } } else for (const [a, b] of shapeOf(net, ids).links) put(ids[a], ids[b]); beams.end();
    }
    function count() { // a slice of work: the next copies
      if (!work || !found) return; const until = performance.now() + SLICE; while (performance.now() < until) { if (!work.it) { if (found.counts.length >= COPIES) { work = null; paintChart(); tell(); kit.touch(); return; } work.net = shuffled(net, work.rnd); work.it = search(work.net, found.s); } const r = work.it.next(); if (r.done) { work.it = null; found.counts.push(Math.round(r.value.ways / found.self)); if (found.counts.length % 8 === 0) { paintChart(); kit.touch(); } } }
    }
    const tell = () => { const x = verdict(found.n, found.counts); kit.say({ text: `This shape is here ${found.n === 1 ? 'once' : `${found.n.toLocaleString('en-US')} times`}, and ${x.mean === 0 ? 'never' : x.mean < 1 ? 'less than once' : x.about === 'about 1' ? 'about once' : `${x.about} times`} in a copy of your canvas with shuffled links. ${x.text}.`, ms: 9000 }); };
    // ---------- the shape
    function trace(i, src, begin) {
      if (net.cat[i] < 0) { if (begin) kit.refuse('This one is a bundle or is filtered out', { src }); return; } if (ids.includes(i) && !auto) return; const on = !auto && ids.length > 0 && ids.length < MOST && ids.some(x => net.has.has(x * net.n + i)); if (!on) { if (!begin) return; ids = []; any.clear(); found = null; work = null; wave = null; auto = false; }
      ids.push(i); kit.cue('catch', { src }, { pitch: ids.length / MOST }); if (ids.length >= 3) solve(); else { paintCard(); tracing(); } kit.touch();
    }
    function fresh() { ids = []; any.clear(); found = null; work = null; wave = null; auto = false; card.mesh.visible = chart.mesh.visible = false; fly = grab = null; tracing(); kit.say(''); kit.cue('clear'); kit.touch(); }
    function corner(i) { if (ids.length < 3) return; if (any.has(i)) any.delete(i); else if (any.size < ids.length - 1) any.add(i); else return kit.refuse('One corner must keep its type'); kit.cue('press'); solve(); }
    function nextCorner() { const now = any.size === 1 ? [...any][0] : any.size ? ids.length : -1; any.clear(); if (now + 1 < ids.length) any.add(now + 1); kit.cue('press'); solve(); } // each press turns the next one, and then none
    function keep() { const list = G.nodes.filter((_, i) => found.lit[i]).map(n => n.id), text = `Selected the ${plural(list.length, 'node')} of ${plural(found.n, 'match', 'matches')}`; kit.stop('close'); kit.app.setSel({ nodes: new Set(list), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 5000 }); }

    load(); { const mid = middle, d = i => Math.hypot(home[i * 3] - mid.x, home[i * 3 + 1] - mid.y, home[i * 3 + 2] - mid.z), chosen = G.nodes.map((n, i) => (S.sel.nodes.has(n.id) && net.cat[i] >= 0 ? i : -1)).filter(i => i >= 0); let own = null; if (chosen.length >= 3 && chosen.length <= MOST) { const s = shapeOf(net, chosen); if (orderOf(net, s)) own = chosen; } ids = [...(own || commonShape(net, d) || [])]; if (ids.length >= 3) solve(); } const bring = putAway(kit);

    /** The stencil in a hand: the grip or a fist takes it where the ray meets it. Let go, and it flies at the graph and lights the matches again. */
    function hold(dt) {
      if (!found || fly) return; if (!grab) { for (const s of kit.sources()) if (s.kind !== 'mouse' && s.tracked && holds(kit, s) && !grab) { if (taken.has(s.id)) continue; taken.add(s.id); if (card.hit(s.ray, 0.15) || kit.palm(s, v) && kit.inGraph(v, w).distanceTo(card.mesh.position) < stage.size(0.3)) { grab = { src: s.id, at: card.mesh.position.clone(), t: 0 }; kit.cue('grab', { src: s.id }); kit.touch(); } } for (const id of [...taken]) { const s = kit.source(id); if (!s || !holds(kit, s)) taken.delete(id); } return; }
      const s = kit.source(grab.src); grab.t += dt; if (s?.tracked && holds(kit, s) && kit.palm(s, v)) { v.addScaledVector(w.fromArray(s.ray.d), 0.32); v.y += 0.24; const eye = v.distanceTo(kit.head.pos); if (eye < 0.55) v.sub(kit.head.pos).setLength(0.55).add(kit.head.pos); kit.inGraph(v, w); grab.at.lerp(w, still() ? 1 : 1 - Math.exp(-dt * 14)); return; }
      const go = grab.t > 0.25; fly = go ? { from: grab.at.clone(), t: 0, k: grab.k || 0.5 } : null; if (go) kit.cue('whoosh', { src: grab.src }); grab = null; kit.touch();
    }
    const taken = new Set(), mine = new Set(); // hands that closed already, and drags that a held stencil keeps from the graph
    function cards(dt) {
      let at = cardAt, k = 1, a = 1; if (grab) { at = grab.at; k = grab.k = Math.max(0.12, w.copy(at).sub(face.head).length() / stage.size(stage.far) * 0.8); /* as large as it hangs on the stage, or a little less */ a = 0.92; } else if (fly) { fly.t += dt / (still() ? 0.01 : 0.45); if (fly.t < 1) { const e = fly.t * fly.t; at = v.copy(fly.from).lerp(middle, e); k = fly.k + (1.4 - fly.k) * e; a = 1 - e * 0.8; } else { if (!fly.hit) { fly.hit = true; light(middle); } a = Math.min(1, fly.t - 1); if (fly.t >= 2) fly = null; } } card.mesh.material.opacity = a; card.place(at, k); chart.place(chartAt);
    }
    return {
      rate: 60,
      intent(i) {
        if (i.type === 'drag' && i.phase !== 'start' && i.id === drawing?.drag) { if (i.phase !== 'move') drawing = null; return true; } if (i.type === 'drag' && i.phase === 'start' && (drawing?.src === i.src || grab?.src === i.src || i.verb === 'carry' && card.hit(kit.source(i.src)?.ray, 0.15))) { if (drawing?.src === i.src) drawing.drag = i.id; else mine.add(i.id); return true; } if (i.type === 'drag' && mine.has(i.id)) { if (i.phase !== 'move') mine.delete(i.id); return true; }
        if (i.type !== 'press' || i.hit?.on === 'panel') return false; const s = kit.source(i.src); if (!s || s.kind === 'hand' && bareFist(kit, s)) return false; const p = !grab && !fly && card.hit(s.ray); if (p) { i.own = true; let best = -1, least = card.W * 0.17; spots.forEach(([x, y], k) => { const d = Math.hypot(x - p.x, y - p.y); if (d < least) { least = d; best = k; } }); if (best >= 0) corner(best); return true; }
        if (!['node', 'badge'].includes(i.hit?.on)) return false; const k = G.index.get(i.hit.id); if (k === undefined) return false; drawing = { src: i.src, last: k, drag: null }; trace(k, i.src, true); return true;
      },
      frame(dt) {
        clock += dt; if (drawing) { const s = kit.source(drawing.src); if (!s || !pressed(s)) drawing = null; else if (drawing.drag !== null && ['node', 'badge'].includes(s.hit?.on)) { /* a pinch that only shakes a little is no stroke */ const k = G.index.get(s.hit.id); if (k !== undefined && k !== drawing.last) { drawing.last = k; if (!ids.includes(k)) trace(k, s.id, false); } } }
        const e = still() ? 1 : 1 - Math.exp(-dt * 6); let far = 0; for (let i = 0; i < out.length; i++) { const d = home[i] - out[i]; out[i] += d * e; far = Math.max(far, Math.abs(d)); } if (far > 1e-4) glowOld = true; face.update(); hold(dt); step(dt); count(); if (card.mesh.visible) cards(dt); shine();
      },
      positions: () => out, paint(shown) { if (masks && G === S.G) Object.assign(shown, masks); }, uses: id => grab?.src === id || drawing?.src === id,
      undo() { if (auto || !ids.length) return false; if (any.size) { any.clear(); solve(); } else if (ids.length > 3) { ids.pop(); solve(); } else fresh(); kit.cue('undo'); return true; },
      bar() {
        const verb = { hand: 'Pinch', mouse: 'Click' }[kit.kind()] || 'Press', again = { id: 'new', label: 'New shape', icon: 'Refresh', tip: 'Trace another one', off: ids.length ? null : 'Nothing is traced', do: fresh };
        if (!found) return { text: ids.length ? `${ids.length} of 3 to 5 nodes` : 'Trace 3 to 5 linked nodes', sub: ids.length ? 'Go on to a linked node: they are lit' : `Draw over them, or ${verb.toLowerCase()} one by one`, keys: ids.length ? [again] : [] };
        const x = found.counts.length >= COPIES ? verdict(found.n, found.counts) : null, times = `${found.n.toLocaleString('en-US')} ${found.n === 1 ? 'time' : 'times'}`; return { text: !found.full ? `More than ${times}` : x ? `${times}, by chance ${x.about}` : `${times} on your canvas`, sub: !found.full ? 'Too many to compare, on your canvas' : x ? `${x.text}, on your canvas` : `Shuffled copies: ${found.counts.length} of ${COPIES}`, keys: [{ id: 'any', label: 'Any corner', icon: 'CircleOutline', tip: 'Let the next corner be of any type. Or press a corner of the stencil', do: nextCorner }, { id: 'keep', label: 'Select all matches', icon: 'Check', do: keep }, again] };
      },
      changed(g, same) { if (!same) return false; load(); if (ids.some(i => net.cat[i] < 0)) fresh(); else if (ids.length >= 3) solve(); else tracing(); return true; },
      /** For the tests. */
      state: () => ({ ids: [...ids], any: [...any], auto, n: found?.n ?? null, full: found?.full, counts: found?.counts || [], lit: found ? [...found.lit.keys()].filter(i => found.lit[i]) : [], done: !!found && !wave && !work, links: found?.s.links, grab: grab?.src || null, flying: !!fly, spots: spots.map(([x, y]) => { card.mesh.updateWorldMatrix(true, false); return v.set(x / card.W - 0.5, 0.5 - y / card.H, 0).applyMatrix4(card.mesh.matrixWorld).toArray(); }), next: [...new Set(ids.flatMap(i => net.near[i]))].filter(i => !ids.includes(i)) }),
      stop() { bring(); card.dispose(); chart.dispose(); drop(beams.mesh); },
    };
  },
};
