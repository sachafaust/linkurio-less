// Tripwires: the routes from outside to what is worth taking stand side by side, and sparks run along them. A wire across a route rings
// when a spark comes by. Routes that arrive unheard are red. A wire is a place where one could put a log. Nothing is changed.
import { nearOf } from '../powers.js';
import { exposure, isAdmin, isData, isFinding, isHolder, isIdentity, isKey } from './_facts.js';
import { drop, short, strips } from './_fx.js';
import { rgb } from './_draw.js';
import { pressed } from './_hands.js';
import { createFacing, createTag } from './_tag.js';
import { carries, counts, createSpread, gone, offRay, plainLink, plural } from './_engineer.js';

// ---------- routes: pure ---------------------------------------------------------------------------
export const MOST = 12, FARTHEST = 8;
const PERSON = /(User|UserAccount|HUMAN|USER_ACCOUNT)$/;
/** Who comes in and what they want: { from, to, people }. people: nothing says that it is open to the internet, or no route starts there, so persons are the way in. */
export function endsOf(G, picked = null, persons = false) {
  const real = (n, i) => n.kind === 'node' && !gone(G, i) && !isHolder(n) && !isFinding(n), all = test => G.nodes.flatMap((n, i) => (real(n, i) && test(n) ? [i] : [])); let from = persons ? [] : all(n => exposure(n.props) === true && !/DNSZone$/.test(n.category)), people = false; if (!from.length) { from = all(n => PERSON.test(n.category)); people = from.length > 0; }
  let to = all(n => isData(n) || isKey(n)); if (!to.length) to = all(n => isIdentity(n) && isAdmin(n)); const mine = picked?.size ? all(n => picked.has(n.id)) : []; if (mine.length) { const goal = mine.every(i => to.includes(i)); if (goal) to = mine; else { from = mine; people = false; to = to.filter(i => !mine.includes(i)); } } return { from, to, people, mine: mine.length > 0 };
}
/** Short routes from the ways in to the targets, each target first by its nearest way in, then by the next one: [{ nodes, curves }]. */
export function routesOf(G, { from, to }, most = MOST) {
  const near = nearOf(G, { has: k => !counts(G, k) }), starts = new Set(from), found = to.slice(0, 400).map(t => {
    const dist = new Int32Array(near.length).fill(-1), by = new Int32Array(near.length).fill(-1), via = new Int32Array(near.length).fill(-1), q = [t], hits = []; dist[t] = 0;
    for (let h = 0; h < q.length && hits.length < 6; h++) { const i = q[h]; if (i !== t && starts.has(i)) { hits.push(i); continue; } if (dist[i] >= FARTHEST) continue; for (const { to: j, k } of near[i]) if (dist[j] < 0) { dist[j] = dist[i] + 1; by[j] = i; via[j] = k; q.push(j); } } // a route does not come in twice
    return hits.map(i => { const nodes = [i], curves = []; for (let x = i; x !== t; x = by[x]) { curves.push(via[x]); nodes.push(by[x]); } return { nodes, curves }; });
  }), out = []; for (const far of [true, false]) for (let n = 0; n < 3; n++) for (const l of found) { const r = l.filter(x => x.curves.length > 1 === far)[n]; if (r && out.length < most) out.push(r); } return out; // a machine and its own disk are one step: ways that go through something tell more
}
/** The ends and the routes to start with. When nothing leads in from what is open, people are the way in. */
export function begins(G, picked = null, most = MOST) { let ends = endsOf(G, picked), routes = routesOf(G, ends, most); if (!routes.length && picked?.size) { ends = endsOf(G); routes = routesOf(G, ends, most); } if (!routes.length && !ends.people) { const other = endsOf(G, null, true), more = routesOf(G, other, most); if (more.length) return { ends: other, routes: more }; } return { ends, routes }; }
/** Lays the routes out as a plan: the ways in at the left, the targets at the right: Map(node -> [x, y]), x from -0.5 to 0.5, y in the same measure. */
export function planOf(routes, wide = 2.3, high = 1.25) {
  const at = new Map(), order = routes.map((r, k) => k).sort((a, b) => routes[a].nodes[0] - routes[b].nodes[0] || routes[a].nodes.at(-1) - routes[b].nodes.at(-1) || a - b); order.forEach((k, lane) => routes[k].nodes.forEach((i, h, l) => { const s = at.get(i) || { x: 0, y: 0, n: 0, first: false, last: false }; at.set(i, s); s.x += h / (l.length - 1); s.y += lane; s.n++; s.first ||= !h; s.last ||= h === l.length - 1; }));
  const cols = new Map(); for (const [i, s] of at) { const x = s.first ? 0 : s.last ? 1 : Math.min(0.86, Math.max(0.14, s.x / s.n)), c = Math.round(x * 7); let col = cols.get(c); if (!col) cols.set(c, col = []); col.push({ i, x, y: s.y / s.n }); }
  const out = new Map(), step = Math.min(0.24, high / Math.max(1, ...[...cols.values()].map(c => c.length - 1))), mid = (routes.length - 1) / 2, unit = Math.min(0.24, high / Math.max(1, routes.length - 1));
  for (const col of cols.values()) { col.sort((a, b) => a.y - b.y || a.i - b.i); const ys = col.map(c => (mid - c.y) * unit); for (let k = 1; k < ys.length; k++) ys[k] = Math.min(ys[k], ys[k - 1] - step); const off = ys.reduce((a, y, k) => a + (mid - col[k].y) * unit - y, 0) / ys.length; col.forEach((c, k) => { const y = ys[k] + off; out.set(c.i, [(c.x - 0.5) * wide, y + 0.035 * Math.sin(c.i * 2.4)]); }); } // a little off the line, so that links do not lie on each other
  return out;
}
const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** Where a wire from p to q crosses the link from a to b, 0 to 1 along the link, or -1. */
export function meet(p, q, a, b) { const s = side(p, q, a), t = side(p, q, b); if (s * t >= 0) return -1; if (side(a, b, p) * side(a, b, q) > 0) return -1; return s / (s - t); }
/** What a wire crosses: Map(link -> how far along it from its first node). segs: Map(link -> [a, b] in the plan). */
export function crossed(wire, segs) { const out = new Map(); for (const [k, [a, b]] of segs) { const t = meet(wire.p, wire.q, a, b); if (t >= 0) out.set(k, t); } return out; }
export const hears = (route, wires) => wires.some(w => route.curves.some(k => w.on.has(k)));
/** The link that most of the unheard routes use, or -1. Of two alike the one in the middle of its routes: there it is neither the front door nor the target itself. */
export function suggest(routes, wires) {
  const n = new Map(); for (const r of routes) if (!hears(r, wires)) r.curves.forEach((k, h) => { const s = n.get(k) || { n: 0, off: 0 }; n.set(k, s); s.n++; s.off += Math.abs((h + 0.5) / r.curves.length - 0.5); }); let best = -1, most = 0; for (const [k, s] of n) { const v = s.n - s.off / s.n * 0.5; if (v > most) { most = v; best = k; } } return best;
}

// ---------- the power ---------------------------------------------------------------------------------
const PACE = 0.5, NEXT = 0.24, PAUSE = 1.8, FRONT = 0.55, ALARM = '#ffb454'; // seconds for a link, between two starts and between two rounds; how far the plan stands before the graph
export default {
  name: 'tripwires', label: 'Tripwires', icon: 'SkillTripwires', line: 'Which routes get by unheard?', rooms: ['graph'],
  how: { controller: 'Pull both triggers and stretch a wire across the routes, or pull one at a link', hand: 'Pinch with both hands and stretch a wire over the routes, or pinch a link', mouse: 'Click a link of a route to put a wire there. Click a wire to take it away' },
  needs: kit => { const { ends: e, routes } = begins(kit.S.G, kit.S.sel.nodes, 1); return !e.from.length ? 'Nothing here is open to the internet, and there are no people either' : !e.to.length ? 'No data, no keys and no administrators on your canvas' : routes.length ? null : 'No route leads from outside to data or keys on your canvas'; },
  start(kit) {
    const { THREE, S } = kit, G = S.G, V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), dark = kit.theme !== 'light', still = () => !!kit.prefs.reduceMotion, { ends, routes: all_ } = begins(G, S.sel.nodes, MOST + 1), routes = all_.slice(0, MOST), more = all_.length > MOST, plan = planOf(routes);
    const C = Object.fromEntries(Object.entries(dark ? { calm: '#8fa3b0', wire: ALARM, bad: '#ff3626', good: '#2dd4bf', spark: '#ffffff' } : { calm: '#6d7f8b', wire: '#c97a08', bad: '#d8362a', good: '#0f8a7e', spark: '#303a42' }).map(([k, c]) => [k, { hex: c, rgb: rgb(c) }]));
    const face = createFacing(kit), lay = createSpread(kit, face), light = strips(THREE, kit.graph, 700, kit.head.pos, 4), out = S.rest.slice(), net = new Set(plan.keys()), used = new Set(routes.flatMap(r => r.curves)), segs = new Map();
    // The plan stands in front of the graph and looks at the wearer. All of it is in the space of the graph, so it turns along.
    face.update(); face.at(v.set(0, 0, 0)); const R = face.r.clone(), F = face.f.clone().setY(0).normalize(), U = V().set(0, 1, 0), O = F.clone().multiplyScalar(FRONT); const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const [i, [x, y]] of plan) { v.copy(O).addScaledVector(R, x).addScaledVector(U, y); out.set([v.x, v.y, v.z], i * 3); box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y); } for (const k of used) { const c = G.curves[k]; segs.set(k, [plan.get(c.a), plan.get(c.b)]); }
    const place = (x, y, to) => to.copy(O).addScaledVector(R, x).addScaledVector(U, y).addScaledVector(F, 0.03), pt = (x, y) => place(x, y, v).toArray();
    let wires = [], past = [], tags = [], clock = 0, t0 = 0, round = 0, gap = -1, pull = null, mask = null, hot = null; const run = routes.map(() => ({ rung: new Set(), done: false })), taken = new Set(), eaten = new Set();

    const heard = () => routes.filter(r => hears(r, wires)).length, long = () => (routes.length - 1) * NEXT + Math.max(...routes.map(r => r.curves.length)) * PACE;
    function begin(first = true) { t0 = clock; if (first) round = 0; for (const r of run) { r.rung.clear(); r.done = still(); } for (const x of wires) x.rang = 0; }
    function changed(quiet) { gap = suggest(routes, wires); begin(); paint(); label(); if (!quiet) kit.touch(); }
    const remember = () => { past.push([...wires]); if (past.length > 30) past.shift(); };
    function add(p, q, src) { const wire = { p, q, on: null, flash: 0, rang: 0 }; wire.on = crossed(wire, segs); if (!wire.on.size) return false; const key = [...wire.on.keys()].sort().join(), same = wires.findIndex(x => [...x.on.keys()].sort().join() === key); remember(); if (same >= 0) wires = wires.filter((_, n) => n !== same); else wires = [...wires, wire]; kit.cue(same >= 0 ? 'drop' : 'strand', { src }, { power: 1.5 }); changed(); return true; }
    /** A short wire across the middle of one link. */
    function across(k) { const [a, b] = segs.get(k), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, h = 0.095; return [[x - dy / l * h, y + dx / l * h], [x + dy / l * h, y - dx / l * h]]; }
    /** A wire beside a node, across all routes that go on from there, or that arrive when none goes on. */
    function beside(i) { const [x, y] = plan.get(i); for (const s of [1, -1]) { const at = x + s * 0.1, ys = []; for (const [k, [a, b]] of segs) { const c = G.curves[k]; if (c.a !== i && c.b !== i) continue; if ((a[0] - at) * (b[0] - at) < 0) ys.push(a[1] + (b[1] - a[1]) * (at - a[0]) / (b[0] - a[0])); } if (ys.length) return [[at, Math.max(y, ...ys) + 0.06], [at, Math.min(y, ...ys) - 0.06]]; } return null; }
    function propose(src, quiet) { const k = suggest(routes, wires); if (k < 0) return false; const c = G.curves[k], [p, q] = across(k), old = wires.length; add(p, q, src); if (wires.length <= old) return false; if (!quiet) kit.say({ text: `A log on this link hears the most: ${short(kit.nameOf(G.nodes[c.a].id), 24)}, ${plainLink(c.type)}, ${short(kit.nameOf(G.nodes[c.b].id), 24)}`, ms: 7000 }); return true; }

    function paint() {
      const n = G.nodes.length, on = new Uint8Array(n), end = new Uint8Array(n); for (const i of net) on[i] = 1; for (const r of routes) { end[r.nodes[0]] = 1; end[r.nodes.at(-1)] = 1; }
      mask = { halo: end, selNodes: new Uint8Array(n), dim: Uint8Array.from(on, x => 1 - x), dimCurves: new Uint8Array(G.curves.length).fill(1), curveHidden: Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || on[c.a] || on[c.b] ? 1 : 0)) }; kit.repaint(); // the links of the plan are drawn here
    }
    function label() {
      for (const t of tags) t.tag.dispose(); tags = []; const put = (text, edge, x, y, deg = 2.1) => tags.push({ tag: createTag(kit, text, { edge, deg }), p: place(x, y, V()) }), n = heard(), top = (list) => Math.max(...list.map(i => plan.get(i)[1])) + 0.25, from = [...new Set(routes.map(r => r.nodes[0]))], to = [...new Set(routes.map(r => r.nodes.at(-1)))];
      put(n === routes.length ? more ? `All ${n} shown ring` : 'Every route rings' : `${n} of ${routes.length} routes ring`, n === routes.length ? C.good.hex : C.wire.hex, 0, box.y1 + 0.34, 2.5); put(ends.people ? 'People' : ends.mine ? 'From here' : from.length > 1 ? 'Ways in' : 'Way in', '#d9b26a', box.x0, top(from)); put(to.length > 1 ? 'Targets' : 'Target', C.good.hex, box.x1, top(to));
      for (const x of wires.slice(-5)) { const m = routes.filter(r => r.curves.some(k => x.on.has(k))).length, hi = x.p[1] > x.q[1] ? x.p : x.q; put(plural(m, 'route'), C.wire.hex, hi[0], hi[1] + 0.07, 1.9); } if (gap >= 0) { const [a, b] = segs.get(gap); put('No wire here yet', C.bad.hex, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.13, 1.9); }
    }

    // ---------- hands
    /** Where a ray meets the plan, as [x, y], or null. */
    function onPlan(o, d) { kit.inGraph(v.fromArray(o), v); kit.inGraph(w.fromArray(o).add(u.fromArray(d)), w).sub(v); const den = w.dot(F), t = den ? (u.copy(O).sub(v).dot(F)) / den : -1; if (t <= 0) return null; v.addScaledVector(w, t).sub(O); return [v.dot(R), v.y]; }
    const inBox = p => p && p[0] > box.x0 - 0.35 && p[0] < box.x1 + 0.35 && p[1] > box.y0 - 0.4 && p[1] < box.y1 + 0.4, clip = p => [Math.min(box.x1 + 0.2, Math.max(box.x0 - 0.2, p[0])), Math.min(box.y1 + 0.3, Math.max(box.y0 - 0.3, p[1]))];
    /** The spot of a hand: straight behind it as the wearer sees it, or where it points. */
    function spot(s, held) { if (!held) return onPlan(s.ray.o, s.ray.d); if (!kit.palm(s, w)) return null; const h = kit.head.pos; return onPlan(h.toArray(), [w.x - h.x, w.y - h.y, w.z - h.z]); }
    function stretch() {
      const list = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked && s.ray), both = list.length === 2 && list.every(pressed);
      if (!pull) { if (!both || list.some(s => s.hit?.on === 'panel')) return; const held = list.every(s => inBox(spot(s, true))); pull = { held, p: null, q: null, src: list[1].id, ids: list.map(s => s.id), since: clock }; for (const s of list) { eaten.add(s.id); kit.cue('grab', { src: s.id }); } kit.touch(); }
      if (list.length === 2) { if (both) { const p = spot(list[0], pull.held), q = spot(list[1], pull.held); if (p && q) { pull.p = clip(p); pull.q = clip(q); } return; } } else if (clock - pull.since < 0.2) return;
      const { p, q, src } = pull; pull = null; kit.touch(); if (!p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05 || !add(p, q, src)) kit.refuse('That wire crosses no route', { src });
    }
    /** What a ray points at: { wire } or { link }, or null. */
    function aimed(ray) {
      let best = null, least = 0.05; const test = (x, y, what, give) => { place(x, y, v).applyMatrix4(kit.graph.matrixWorld); const d = offRay(ray, v.x, v.y, v.z) / Math.max(0.3, v.distanceTo(kit.head.pos)) - give; if (d < least) { least = d; best = what; } };
      for (const x of wires) for (let n = 0; n <= 4; n++) test(x.p[0] + (x.q[0] - x.p[0]) * n / 4, x.p[1] + (x.q[1] - x.p[1]) * n / 4, { wire: x }, 0.004); for (const [k, [a, b]] of segs) for (let n = 2; n <= 10; n++) test(a[0] + (b[0] - a[0]) * n / 12, a[1] + (b[1] - a[1]) * n / 12, { link: k }, 0); return best;
    }

    function draw(dt) {
      light.begin(); const p = S.pos, arrived = new Set(); routes.forEach((r, n) => { if (run[n].done && !hears(r, wires)) for (const k of r.curves) arrived.add(k); });
      for (const k of used) { const c = G.curves[k], a = [p[c.a * 3], p[c.a * 3 + 1], p[c.a * 3 + 2]], b = [p[c.b * 3], p[c.b * 3 + 1], p[c.b * 3 + 2]], bad = arrived.has(k); light.add(a, b, bad ? C.bad.rgb : C.calm.rgb, bad ? 0.0075 : 0.0045, hot?.link === k ? 1 : bad ? 0.95 : 0.6); }
      for (const x of wires) { x.flash = Math.max(0, x.flash - dt * 2.2); const g = hot?.wire === x ? 0.5 : 0; light.add(pt(...x.p), pt(...x.q), C.wire.rgb, 0.008 + 0.008 * x.flash, Math.min(1, 0.85 + g)); for (const [k, t] of x.on) { const [a, b] = segs.get(k), o = pt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); light.add(o, o, C.wire.rgb, 0.013 + 0.03 * x.flash, 1); } }
      if (pull?.p) { const test = { p: pull.p, q: pull.q }; light.add(pt(...pull.p), pt(...pull.q), C.wire.rgb, 0.009, 1); for (const [k, t] of crossed(test, segs)) { const [a, b] = segs.get(k), o = pt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); light.add(o, o, C.wire.rgb, 0.018, 1); } let n = 0; for (const s of kit.sources()) if (pull.ids.includes(s.id) && kit.palm(s, w)) { kit.inGraph(w, w); const e = n++ ? pull.q : pull.p; light.add(w.toArray(), pt(...e), C.wire.rgb, 0.0015, 0.5, 0.3); } }
      if (gap >= 0) { const [a, b] = segs.get(gap), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, turn = still() ? 0 : clock * 0.5; for (let n = 0; n < 10; n++) { const f = turn + n / 10 * Math.PI * 2, g = f + 0.36; light.add(pt(x + Math.cos(f) * 0.075, y + Math.sin(f) * 0.075), pt(x + Math.cos(g) * 0.075, y + Math.sin(g) * 0.075), C.bad.rgb, 0.0045, 0.95); } } // here the next wire would hear the most
      if (!still()) routes.forEach((r, n) => { const s = run[n], t = (clock - t0 - n * NEXT) / PACE; if (t < 0) return; const h = Math.floor(t); if (h >= r.curves.length) { if (!s.done) { s.done = true; if (!s.rung.size && !round) kit.cue('notch', {}, { at: kit.worldOf(r.nodes.at(-1), v).toArray(), pitch: 0, power: 1.2 }); } const late = t - r.curves.length; if (late < 1 && !s.rung.size) { const i = r.nodes.at(-1) * 3, o = [p[i], p[i + 1], p[i + 2]]; light.add(o, o, C.bad.rgb, 0.05 + 0.05 * late, 0.8 * (1 - late)); } return; }
        const f = t - h, i = r.nodes[h] * 3, j = r.nodes[h + 1] * 3, a = [0, 0, 0], b = [0, 0, 0], tail = Math.max(0, f - 0.32); for (let x = 0; x < 3; x++) { a[x] = p[i + x] + (p[j + x] - p[i + x]) * tail; b[x] = p[i + x] + (p[j + x] - p[i + x]) * f; }
        const back = G.curves[r.curves[h]].a !== r.nodes[h]; for (const x of wires) { const at = x.on.get(r.curves[h]); if (at === undefined || s.rung.has(x) || f < (back ? 1 - at : at)) continue; s.rung.add(x); x.flash = 1; x.rang++; if (round < 2) kit.cue('hop', {}, { at: v.fromArray(b).applyMatrix4(kit.graph.matrixWorld).toArray(), pitch: 0.45 + 0.5 * (wires.indexOf(x) % 4) / 3, power: round ? 0.3 : 0.8 }); } // a bell at the wire. After two rounds it goes on without a sound
        light.add(a, b, s.rung.size ? C.wire.rgb : hears(r, wires) ? C.spark.rgb : C.bad.rgb, 0.011, 0.05, 1); });
      light.end();
    }
    changed(true); { propose(undefined, true); propose(undefined, true); past = []; } kit.touch();

    return {
      hide: [], positions: () => out, get rate() { return still() ? 400 : 5; }, uses: id => !!pull?.ids.includes(id),
      intent(i) {
        if (i.type === 'drag') { // two hands that pull a wire do not turn or scale the graph
          if (i.phase === 'start') { const two = i.verb === 'both' && kit.sources().filter(s => s.kind !== 'mouse' && pressed(s)).length > 1; if (!pull && !carries(i) && !two) return false; /* both grips still scale it */ taken.add(i.id); return true; } const end = i.phase !== 'move'; if (taken.has(i.id)) { if (end) taken.delete(i.id); return true; } if (pull && !end) return true; if (pull && end) i.phase = 'cancel'; return false;
        }
        if (i.type !== 'tap' || i.hit?.on === 'panel') { if (i.type === 'press') eaten.delete(i.src); return false; } if (pull || eaten.delete(i.src)) return true;
        const j = ['node', 'badge'].includes(i.hit?.on) ? G.index.get(i.hit.id) : undefined; if (net.has(j)) { const x = beside(j); if (x) add(...x, i.src); return true; }
        const at = aimed(kit.source(i.src)?.ray); if (at?.wire) { remember(); wires = wires.filter(x => x !== at.wire); kit.cue('drop', { src: i.src }); changed(); } else if (at) add(...across(at.link), i.src); else if (j !== undefined) kit.refuse('No route goes through this node', { src: i.src }); return true;
      },
      frame(dt) {
        clock += dt; stretch(); hot = null; for (const s of kit.sources()) if (!hot && !pull && s.hit?.on !== 'panel' && s.ray) hot = aimed(s.ray); if (!still() && clock - t0 > long() + PAUSE) { begin(false); round++; for (const r of run) r.done = true; } draw(dt); lay(tags, dt);
      },
      paint(shown) { if (mask) Object.assign(shown, mask); },
      undo() { if (!past.length) return false; wires = past.pop(); kit.cue('undo'); changed(); return true; },
      bar() {
        const n = heard(), all = routes.length, miss = all - n; return { text: pull ? 'Let go across the routes' : miss ? `${n} of ${all} routes ring. ${miss} ${miss === 1 ? 'gets' : 'get'} by unheard` : more ? `All ${all} routes that are shown ring` : `Every route rings, all ${all} of them`, sub: ends.people ? 'No way in from the internet, so from people' : more && !pull ? `Shows ${all} routes, your canvas has more` : wires.length ? 'A wire is a place to log. On your canvas' : 'Stretch a wire across them. On your canvas',
          keys: [{ id: 'suggest', label: 'Suggest', icon: 'Plus', tip: 'A wire on the link that most of the unheard routes use', off: miss ? null : 'Every route rings already', do: () => propose() }, { id: 'again', label: 'Run again', icon: 'PlayOutline', tip: 'Send the sparks once more, with sound', do: () => { begin(); kit.cue('press'); } }, { id: 'clear', label: 'Clear wires', icon: 'Close', tip: 'Take all wires away', off: wires.length ? null : 'There is no wire', do: () => { remember(); wires = []; kit.cue('clear'); changed(); } }] };
      },
      /** For the tests. */
      state: () => ({ routes, wires: wires.map(x => ({ on: [...x.on.keys()], rang: x.rang })), heard: heard(), done: run.map(r => r.done), gap, pull: !!pull, people: ends.people, segs: [...segs].map(([k, [a, b]]) => [k, place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, V()).applyMatrix4(kit.graph.matrixWorld).toArray()]), corner: [[0, box.y1 + 0.2], [0, box.y0 - 0.2]].map(([x, y]) => place(x, y, V()).applyMatrix4(kit.graph.matrixWorld).toArray()) }),
      stop() { for (const t of tags) t.tag.dispose(); tags = []; drop(light.mesh); },
    };
  },
};
