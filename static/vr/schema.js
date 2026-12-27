// The data schema as a place: every category is a node, every kind of relationship between two categories a link.
// The whole model stands on a wall around the wearer, one district for each family. A web, a star and a tree of it, or of a part, are bent round the wearer too.
// Pure: no three, no network. main.js keeps this document in a history of its own, so the graph on the canvas is not touched.
import { emptyDoc } from './doc.js';
import { layoutMap } from './_map.js';

const DEG = Math.PI / 180;
export const WALL = { radius: 2, wide: 224, low: -16, high: 30, head: 3.4 }; // metres, and degrees: how far it reaches to both sides together, down and up, and the strip of a district that holds its name
/** A large model gets a larger wall, so that its categories stand apart: nearly all the way round, and higher. */
export function wallFor(n) { const k = Math.max(0, Math.min(1, (n - 450) / 600)); return { wide: WALL.wide + 56 * k, low: WALL.low - 4 * k, high: WALL.high + 10 * k }; }
const NEAR = [6.4, 3.3], EDGE = 1.6, FEW = 4; // room for a category with its name, the margin of a district, and the least a family needs for one of its own
export const idOf = name => `model:${name}`;
export const isWhole = (doc, model) => doc.nodes.size === model.nodes.size;

/**
 * { nodes: Map id -> node, links, selfs: the links from a category to itself, near: Map id -> Set, total, left } of an answer of /api/schema. With more categories than `limit`
 * those with the most links and the most data stay; `first` names some that must be in. lone: nothing in the schema links to it, also not outside this part.
 */
export function readModel(schema, limit = { nodes: 600, edges: 1500 }, first = []) {
  const cats = schema?.categories || {}, all = Object.keys(cats), seen = new Set(), links = [], must = new Set(first);
  for (const l of schema?.links || []) { const k = JSON.stringify([l.source, l.type, l.target]); if (seen.has(k) || !Object.hasOwn(cats, l.source) || !Object.hasOwn(cats, l.target)) continue; seen.add(k); links.push(l); }
  const busy = new Map(all.map(c => [c, 0])); for (const l of links) { busy.set(l.source, busy.get(l.source) + 1); if (l.target !== l.source) busy.set(l.target, busy.get(l.target) + 1); if (first.includes(l.source)) must.add(l.target); if (first.includes(l.target)) must.add(l.source); }
  const rank = c => (first.includes(c) ? 2e9 : must.has(c) ? 1e9 : 0) + busy.get(c) * 1e3 + Math.log1p(cats[c].count || 0), kept = all.length <= limit.nodes ? all : [...all].sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1)).slice(0, limit.nodes);
  const nodes = new Map(), near = new Map(), out = [], selfs = [], tied = new Set((schema?.links || []).flatMap(l => [l.source, l.target])); let seq = 1;
  for (const c of kept) { const v = cats[c], id = idOf(c); near.set(id, new Set()); nodes.set(id, { kind: 'node', id, labels: v.labels?.length ? v.labels : [c], category: c, props: {}, degree: 0, partial: false, seq: seq++, count: v.count ?? null, about: v.about || '', shared: v.shared || null, absent: v.area !== undefined && v.count === 0, area: v.area ?? null, lone: !tied.has(c), fields: v.props || {}, loops: [] }); }
  for (const l of links) {
    const a = nodes.get(idOf(l.source)), b = nodes.get(idOf(l.target)); if (!a || !b) continue; const link = { id: `model:${JSON.stringify([l.source, l.type, l.target])}`, type: l.type, source: a.id, target: b.id, props: {} }; a.degree++; if (a === b) { a.loops.push(l.type); selfs.push(link); continue; }
    out.push(link); b.degree++; near.get(a.id).add(b.id); near.get(b.id).add(a.id);
  }
  return { nodes, links: out, selfs, near, most: limit.edges, first: new Set(first.map(idOf)), total: all.length, left: all.length - kept.length, types: new Set(links.map(l => l.type)).size };
}

/** What a schema names: { types, links, lone, loose }. lone: types without any link. loose: links that name a type which is not there, so they cannot be drawn. */
export function fullOf(schema) {
  const cats = schema?.categories || {}, seen = new Set(), tied = new Set(); let loose = 0; for (const l of schema?.links || []) { const k = JSON.stringify([l.source, l.type, l.target]); if (seen.has(k)) continue; if (!Object.hasOwn(cats, l.source) || !Object.hasOwn(cats, l.target)) { loose++; continue; } seen.add(k); tied.add(l.source).add(l.target); }
  const all = Object.keys(cats); return { types: all.length, links: seen.size, lone: all.filter(c => !tied.has(c)).sort(), loose };
}
/** The two lines in the bar: how much of the schema is drawn. on: what the picture counted, all: fullOf(). */
export function shownLines(on, all) { const n = x => x.toLocaleString('en-US'), line = (a, b, w) => (a >= b ? `All ${n(b)} ${w}` : `${n(a)} of ${n(b)} ${w}`); return [line(on.nodes, all.types, 'types'), line(on.links, all.links, 'links')]; }

/** A document with these categories of the model, or all of them. at: Map id -> place. */
export function docOf(model, ids, at, layout) {
  const doc = emptyDoc(); for (const [id, n] of model.nodes) if (!ids || ids.has(id)) { doc.nodes.set(id, n); doc.pos.set(id, at?.get(id) || [0, 0, 0]); }
  let links = [...model.links, ...model.selfs].filter(l => doc.nodes.has(l.source) && doc.nodes.has(l.target)); // the cards name every link; only the picture has a limit, and then each category keeps one
  if (links.length > model.most) { const has = new Set(), best = [], rest = []; for (const l of links) { const own = model.first.has(l.source) || model.first.has(l.target); if (own || !has.has(l.source) || !has.has(l.target)) { has.add(l.source); has.add(l.target); if (own) best.unshift(l); else best.push(l); } else rest.push(l); } links = best.concat(rest).slice(0, model.most); }
  for (const l of links) doc.raw.set(l.id, l); doc.next = model.nodes.size + 1; return { ...doc, layout: { ...doc.layout, root: null, ...layout } };
}
/** These categories and everything they link to. */
export function around(model, ids) { const out = new Set(ids); for (const id of ids) for (const x of model.near.get(id) || []) out.add(x); return out; }
/** The links of one category, by the other end: [{ id, type, out, other }]. */
export const linksOf = (model, id) => model.links.filter(l => l.source === id || l.target === id).map(l => ({ id: l.id, type: l.type, out: l.source === id, other: l.source === id ? l.target : l.source })).sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.other < b.other ? -1 : 1));
/** How large a category is drawn, by how much of it there is. */
export const sizeOf = n => 0.8 + Math.min(0.9, Math.log10(1 + (n.count || 0)) * 0.27);

/** A place on the wall. az to the right and el up, in degrees, as seen from its middle. */
export const onWall = (az, el, r = WALL.radius) => [Math.sin(az * DEG) * Math.cos(el * DEG) * r, Math.sin(el * DEG) * r, -Math.cos(az * DEG) * Math.cos(el * DEG) * r];

/**
 * The wall further away: out times as far. At first it hardly gets narrower, so that it still stands round the wearer; beyond ROUND it
 * closes up, until all of it is in one view, see narrow(). It is much wider than it
 * is high, so upwards it closes up less: all of it in one view is a picture and not a strip. Works on p from i on; back takes it to
 * where it was. Its middle, straight ahead of an unturned wall, stays where it is. What was pulled out in front of the wall keeps about
 * its distance and direction: the nearer it is, the less it goes along.
 */
export const ROUND = 2;
/** How much of its width in degrees is left, when it stands out times as far. widen(k): how far it stands when k of it is left. */
export const narrow = out => (out <= ROUND ? out ** -0.3 : ROUND ** -0.3 * (ROUND / out) ** 1.5), widen = k => (k >= ROUND ** -0.3 ? k ** (-1 / 0.3) : ROUND * (ROUND ** -0.3 / k) ** (1 / 1.5));
const part = r => Math.min(1, r / WALL.radius) ** 4, deeper = (r, out) => (r >= WALL.radius ? r * out : r + (out - 1) * WALL.radius * part(r));
function shallower(d, out) { if (d >= WALL.radius * out) return d / out; let a = 0, b = WALL.radius; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (deeper(m, out) < d) a = m; else b = m; } return (a + b) / 2; }
export function bend(p, i, out, back = false) {
  const x = p[i], y = p[i + 1], z = p[i + 2], r = Math.hypot(x, y, z); if (out === 1 || r < 1e-6) return p;
  const d = back ? shallower(r, out) : deeper(r, out), f = 1 + (out - 1) * part(back ? d : r), k = back ? 1 / narrow(f) : narrow(f), up = Math.sqrt(k), within = (a, most) => Math.max(-most, Math.min(most, a)), az = within(Math.atan2(x, -z) * k, Math.PI * 0.99), el = within(Math.asin(within(y / r, 1)) * up, Math.PI * 0.49), c = Math.cos(el) * d;
  p[i] = Math.sin(az) * c; p[i + 1] = Math.sin(el) * d; p[i + 2] = -Math.cos(az) * c; return p;
}

/** Boxes of the districts, side by side in columns, the largest in front. list: [{ id, n }]. Gives Map id -> { x, y, w, h }, in degrees. */
export function districts(list, { wide = WALL.wide, low = WALL.low, high = WALL.high } = {}) {
  const tall = high - low, sum = list.reduce((a, d) => a + d.n, 0), out = new Map(); if (!sum) return out;
  const per = wide * tall / sum, sorted = [...list].sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)), columns = []; let now = [];
  const worst = c => { const w = c.reduce((a, d) => a + d.n, 0) * per / tall; return Math.max(...c.map(d => { const h = d.n * per / w; return Math.max(w / h, h / w); })); };
  for (const d of sorted) { if (now.length && worst([...now, d]) > worst(now)) { columns.push(now); now = []; } now.push(d); } if (now.length) columns.push(now);
  const row = []; columns.forEach((c, i) => (i % 2 ? row.push(c) : row.unshift(c))); // out from the middle, by turns
  const widths = row.map(c => c.reduce((a, d) => a + d.n, 0) * per / tall); let x = -wide / 2;
  row.forEach((c, i) => { let y = high; for (const d of c) { const h = d.n * per / widths[i]; y -= h; out.set(d.id, { x, y, w: widths[i], h }); } x += widths[i]; }); return out;
}

/** Moves places apart that are nearer than sx, sy, in degrees. hold(i): stays. row: only places of one row push each other, and only sideways. box: [x0, y0, x1, y1] or null. */
function spread(x, y, sx, sy, { hold = null, row = null, box = null, rounds = 90 } = {}) {
  const n = x.length; for (let round = 0; round < rounds; round++) {
    const cells = new Map(), key = (a, b) => a * 4096 + b; for (let i = 0; i < n; i++) { const k = key(Math.floor(x[i] / sx), row ? row[i] : Math.floor(y[i] / sy)); const c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); } let most = 0;
    for (let i = 0; i < n; i++) { const cx = Math.floor(x[i] / sx), cy = row ? row[i] : Math.floor(y[i] / sy); for (let a = cx - 1; a <= cx + 1; a++) for (let b = row ? cy : cy - 1; b <= (row ? cy : cy + 1); b++) for (const j of cells.get(key(a, b)) || []) {
      if (j <= i || hold?.(i) && hold(j)) continue; let dx = (x[j] - x[i]) / sx, dy = row ? 0 : (y[j] - y[i]) / sy; const d = Math.hypot(dx, dy); if (d >= 1) continue; if (d < 1e-3) { dx = Math.cos(i * 2.4 + j) || 1; dy = row ? 0 : Math.sin(i * 2.4 + j); }
      const f = (1 - d) / Math.max(d, 1e-3) * 0.45, fi = hold?.(i) ? 0 : hold?.(j) ? 1 : 0.5, fj = 1 - fi; x[i] -= dx * f * sx * fi; x[j] += dx * f * sx * fj; y[i] -= dy * f * sy * fi; y[j] += dy * f * sy * fj; most = Math.max(most, 1 - d);
    } }
    if (box) for (let i = 0; i < n; i++) { x[i] = Math.max(box[0], Math.min(box[2], x[i])); y[i] = Math.max(box[1], Math.min(box[3], y[i])); } if (most < 0.03) break;
  }
}
const DEEP = 0.22; // how much further than the wall the back of a web stands
/**
 * A picture that sim.js laid out in front of the wearer, bent round them, so that it can be turned, pushed away and pulled closer like
 * the wall. at: x, y, z of each node. name: 'force' | 'radial' | 'hierarchical'. Gives { at, wide }: places on or behind the wall, and how wide it is in degrees.
 */
export function roundOf(at, name, floors = null) {
  if (name === 'layers' && floors?.length) return tiersOf(at, floors);
  const n = at.length / 3, out = new Float32Array(at.length); if (!n) return { at: out, wide: WALL.wide }; const size = wallFor(n), room = n * NEAR[0] * NEAR[1] * 1.4, most = size.high - size.low, tall = Math.min(most, Math.max(26, Math.sqrt(room / 2))), wide = Math.min(size.wide, Math.max(44, room / tall)), mid = tall < most ? 5 : (size.high + size.low) / 2;
  const x = new Float32Array(n), y = new Float32Array(n), of = k => Float32Array.from({ length: n }, (_, i) => at[i * 3 + k]), X = of(0), Y = of(1), Z = of(2), even = a => { const lo = Math.min(...a), span = Math.max(...a) - lo, rank = new Float32Array(n); [...a.keys()].sort((i, j) => a[i] - a[j] || i - j).forEach((i, k) => { rank[i] = n > 1 ? k / (n - 1) : 0.5; }); return i => (span < 1e-6 ? 0.5 : ((a[i] - lo) / span + rank[i]) / 2) - 0.5; }; // half by its place, half by its turn: no crowd in the middle and no empty edge
  let row = null; if (name === 'radial') { // rings stay rings round the one in the middle, each as far from the next
    const r = Float32Array.from(X, (v, i) => Math.hypot(v, Y[i])), rings = [...new Set([...r].map(v => Math.round(v * 50)))].sort((a, b) => a - b), step = 0.5 / Math.max(1, rings.length - 1); for (let i = 0; i < n; i++) { const k = rings.indexOf(Math.round(r[i] * 50)) * step, a = Math.atan2(Y[i], X[i]); x[i] = Math.cos(a) * k * wide; y[i] = Math.sin(a) * k * tall; }
  } else if (name === 'hierarchical') {
    const rows = [...new Set([...Y].map(v => Math.round(v * 100)))].sort((a, b) => a - b), k = even(X); row = Int32Array.from(Y, v => rows.indexOf(Math.round(v * 100))); for (let i = 0; i < n; i++) { x[i] = k(i) * wide; y[i] = rows.length > 1 ? (row[i] / (rows.length - 1) - 0.5) * tall : 0; }
  } else { const a = even(X), b = even(Y); for (let i = 0; i < n; i++) { x[i] = a(i) * wide; y[i] = b(i) * tall; } }
  const k = Math.min(1.5, Math.sqrt(wide * tall / n / (NEAR[0] * NEAR[1]))) * 0.95; spread(x, y, NEAR[0] * k, NEAR[1] * k, { row, box: [-wide / 2, -tall / 2, wide / 2, tall / 2] });
  const front = Math.max(...Z), deep = front - Math.min(...Z); for (let i = 0; i < n; i++) out.set(onWall(x[i], y[i] + mid, WALL.radius * (1 + (name === 'force' && deep > 1e-3 ? DEEP * (front - Z[i]) / deep : 0))), i * 3); return { at: out, wide };
}
/** Families whose own color is nearly that of another one: Findings and Compute are both orange, GCP and Storage both green. As large areas one above the other they need colors of their own. */
export const SHELF_COLOR = { findings: '#d9c414', gcp: '#0a9bb0' };
/**
 * The floors of the Layers picture as shelves round the wearer, one above the other with a clear gap between them. Each leans towards
 * the wearer: its front edge is the nearest and the lowest part of it, with a board under it that holds its name, and the types stand on it.
 * floors: [{ name, color, of: [node] }] from the top. What belongs to no family comes last, at the bottom, and closer together: it
 * is often more than all the rest. bands: { y, h: all of a shelf, base: its front edge, head: its board, front, lean: metres from the head
 * to the front edge, and from there to the back edge }, which signs.js draws.
 */
export const SHELF = { front: WALL.radius, lean: 0.6, head: 3.7, gap: 2.3, foot: 1.7, over: 0.3, most: 87, mid: 13 }; // metres, and degrees: the board, between two shelves, from the front edge to the middle of the first row, behind the last one, all shelves together, and where their middle is
export function tiersOf(at, floors) {
  const n = at.length / 3, out = new Float32Array(at.length), size = wallFor(n), { head, gap, foot, over, front, lean } = SHELF, list = [...floors.filter(f => f.name !== 'Other'), ...floors.filter(f => f.name === 'Other')], K = list.length, own = head + gap + foot + over, bands = [];
  const wide = Math.min(size.wide - 40, Math.max(80, n * 0.7)), free = Math.min(SHELF.most - own * K, Math.max(NEAR[1] * 0.4 * K, n * NEAR[0] * NEAR[1] * 0.62 / wide)), part = f => Math.max(0, f.of.length - wide / NEAR[0] * 0.6) ** 0.6, sum = list.reduce((a, f) => a + part(f), 0); let top = SHELF.mid + (free + own * K - gap) / 2;
  for (const f of list) {
    const m = f.of.length, deep = sum ? free * part(f) / sum : 0, h = foot + deep + over, base = top - h, rank = q => { const r = new Float32Array(m); [...f.of.keys()].sort((a, b) => at[f.of[a] * 3 + q] - at[f.of[b] * 3 + q] || a - b).forEach((i, k) => { r[i] = m > 1 ? k / (m - 1) - 0.5 : 0; }); return r; }, across = Math.min(wide - 6, Math.max(m * NEAR[0] * 1.15 * NEAR[1] / Math.max(NEAR[1], deep + NEAR[1] * 0.5), 12));
    const y0 = base + foot, x = rank(0).map(v => v * across), y = rank(2).map(v => y0 + deep / 2 - v * deep), k = Math.min(1.3, Math.sqrt(across * (deep + 1.5) / m / (NEAR[0] * NEAR[1])) * 0.95); spread(x, y, NEAR[0] * k, NEAR[1] * k, { box: [-across / 2, y0, across / 2, y0 + deep], rounds: 200 });
    f.of.forEach((i, j) => out.set(onWall(x[j], y[j], front + lean * (y[j] - y0) / h), i * 3)); // as far in front of the surface as the first row is above the front edge: they stand on it and are not cut by it
    bands.push({ id: f.name, label: f.name, count: m, color: f.color, x: -wide / 2, w: wide, y: base - head, h: h + head, base, head, front, lean }); top = base - head - gap;
  }
  return { at: out, wide, tall: SHELF.mid * 2 - 2 * (top + gap), bands };
}
/** The shelf that this place belongs to, by its number, or -1: what was pulled out stands on none. p: as it was laid out, from i on. */
export function shelfAt(bands, p, i = 0) { const r = Math.hypot(p[i], p[i + 1], p[i + 2]) || 1, el = Math.asin(Math.max(-1, Math.min(1, p[i + 1] / r))) / DEG; return bands.findIndex(b => el > b.base && el < b.y + b.h + 0.01 && r > b.front - 0.02 && r < b.front + b.lean + 0.02); }
/** The board with the name that this direction meets, or -1. d: from the middle of the wall, bent when it stands further away. */
export function boardAt(bands, d, out = 1) { const p = bend([d[0], d[1], d[2]].map(v => v * WALL.radius * out / (Math.hypot(...d) || 1)), 0, out, true), az = Math.atan2(p[0], -p[2]) / DEG, el = Math.asin(Math.max(-1, Math.min(1, p[1] / WALL.radius))) / DEG; return bands.findIndex(b => el >= b.y && el <= b.base && az >= b.x && az <= b.x + b.w); }
/** How far each shelf is unfolded, 0 to 1, t seconds after the first began: one after the other, from the bottom up, and all of them within a second or so. */
export const FOLD = { each: 0.55, next: 0.11, most: 0.8 };
export function unfolding(k, K, t) { const x = Math.max(0, Math.min(1, (t - (K - 1 - k) * Math.min(FOLD.next, FOLD.most / Math.max(1, K - 1))) / FOLD.each)); return 1 - (1 - x) ** 3; }
export const unfolded = (K, t) => t >= FOLD.each + (K - 1) * Math.min(FOLD.next, FOLD.most / Math.max(1, K - 1));
/** Places beside what they link to, for categories that come into a picture that is already there. pos: Map id -> place, near: Map id -> Set. Nothing that is there moves. */
export function besideOf(pos, fresh, near) {
  const ids = [...pos.keys()].filter(id => !fresh.includes(id)), all = [...ids, ...fresh], x = new Float32Array(all.length), y = new Float32Array(all.length), index = new Map(all.map((id, i) => [id, i])), turns = new Map(); ids.forEach((id, i) => { const p = pos.get(id), r = Math.hypot(...p) || 1; x[i] = Math.atan2(p[0], -p[2]) / DEG; y[i] = Math.asin(Math.max(-1, Math.min(1, p[1] / r))) / DEG; });
  fresh.forEach((id, k) => { const i = ids.length + k, j = [...near.get(id) || []].map(q => index.get(q)).find(q => q < i) ?? -1, t = (turns.get(j) || 0) + 1, a = t * 2.4, r = 4 + 2.6 * Math.sqrt(t); turns.set(j, t); x[i] = (j < 0 ? 0 : x[j]) + Math.cos(a) * r * 1.5; y[i] = (j < 0 ? 5 : y[j]) + Math.sin(a) * r; });
  spread(x, y, NEAR[0], NEAR[1], { hold: i => i < ids.length, rounds: 160 }); return new Map(fresh.map((id, k) => { const i = ids.length + k; return [id, onWall(x[i], Math.max(-35, Math.min(55, y[i])))]; }));
}

const WORD = /^(?:GitHub|GitLab|OpenAI|[A-Z]+(?=[A-Z][a-z])|[A-Z]+(?![a-z])|[A-Z]?[a-z]+)/;
/** The product a category belongs to, read from its name: AWS for AWSRole and AWSEC2Instance. Map category -> word, for words that several share. */
export function productsOf(names, few = FEW) {
  const n = new Map(), first = new Map(names.map(c => [c, WORD.exec(c)?.[0] || ''])); for (const w of first.values()) if (w.length > 1) n.set(w, (n.get(w) || 0) + 1);
  const words = [...n].filter(([, k]) => k >= few).map(([w]) => w).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)), out = new Map();
  for (const c of names) { const w = words.find(x => first.get(c).startsWith(x)); if (w) out.set(c, w); } return out;
}

/** Inside one product: the words after the name that most of them share. EC2 for AWSEC2Instance. */
const PART = /^(?:[A-Z]+\d+|[A-Z]+(?=[A-Z][a-z])|[A-Z]+(?![a-z])|[A-Z]?[a-z]+)/;
export function partsOf(names, few = FEW) {
  const words = [...new Set(names.map(c => WORD.exec(c)?.[0] || ''))].filter(w => w.length > 1).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)), own = words.find(w => names.filter(c => c.startsWith(w)).length * 2 > names.length) || '';
  const rest = new Map(names.map(c => [c, c.startsWith(own) ? c.slice(own.length) : c])), first = new Map([...rest].map(([c, r]) => [c, PART.exec(r)?.[0] || ''])), many = new Map(); for (const w of first.values()) if (w.length > 1) many.set(w, (many.get(w) || 0) + 1);
  const full = new Map(); for (const [c, w] of first) if (many.get(w) >= few) { const r = rest.get(c), was = full.get(w) ?? r; let i = 0; while (i < was.length && was[i] === r[i]) i++; full.set(w, was.slice(0, i)); } // SageMaker, not Sage
  for (const [w, t] of full) { let end = t.length; const cuts = [...rest].filter(([c]) => first.get(c) === w).map(([, r]) => r); while (end > w.length && cuts.some(r => /[a-z\d]/.test(r[end] || ''))) { end--; while (end > w.length && !/[A-Z]/.test(t[end])) end--; } full.set(w, t.slice(0, Math.max(end, w.length))); }
  return new Map([...first].filter(([, w]) => full.has(w)).map(([c, w]) => [c, full.get(w)]));
}
/** The categories that the connected data has. One that nobody counted stays. */
export const held = schema => ({ ...schema, categories: Object.fromEntries(Object.entries(schema.categories).filter(([, v]) => v.count !== 0)) });
/** The categories of one product of a whole model. */
export const only = (schema, area) => ({ ...schema, categories: Object.fromEntries(Object.entries(schema.categories).filter(([, v]) => v.area === area)) });

/**
 * A generator, so that a page can give it a few milliseconds per frame. Yields while it works and returns
 * { pos: Map id -> [x, y, z], districts: [{ id, label, color, count, x, y, w, h }], wide }. familyOf(category) = { id, label, color } or null; a shared first word goes before it.
 * modules: Map area -> label. With it every module of the source has a district of its own, however small.
 */
export function* wallOf(model, familyOf, colorOf = () => '#8a8f98', modules = null) {
  const groups = new Map(), small = { id: '', label: 'Other', color: '#8a8f98' };
  const names = [...model.nodes.values()].map(n => n.category), products = model.area ? partsOf(names) : productsOf(names);
  for (const n of model.nodes.values()) { const w = products.get(n.category), f = modules ? { id: `module:${n.area ?? ''}`, label: modules.get(n.area) || 'Not in the schema', color: colorOf(n.category) } : w ? { id: `word:${w}`, label: w, color: colorOf(n.category) } : familyOf(n.category) || small; if (!groups.has(f.id)) groups.set(f.id, { ...f, of: [] }); groups.get(f.id).of.push(n); }
  const other = groups.get('') || { ...small, of: [] }; if (groups.size > 1 && !modules) for (const [id, g] of groups) if (id && g.of.length < FEW) { other.of.push(...g.of); groups.delete(id); } if (other.of.length) groups.set('', other);
  const size = wallFor(model.nodes.size), boxes = districts([...groups.values()].map(g => ({ id: g.id, n: g.of.length + 2 })), size), pos = new Map(), list = [], links = model.links.map(l => ({ source: model.nodes.get(l.source).category, target: model.nodes.get(l.target).category, type: l.type }));
  for (const g of groups.values()) {
    const b = boxes.get(g.id), own = new Set(g.of.map(n => n.category)), steps = layoutMap({ categories: Object.fromEntries(g.of.map(n => [n.category, 1])), links: links.filter(l => own.has(l.source) && own.has(l.target)) });
    let r = steps.next(); while (!r.done) { yield; r = steps.next(); }
    const map = r.value, n = map.names.length, x = new Float32Array(n), y = new Float32Array(n), tight = b.h < 16 ? 0.4 : 1, dx = (EDGE + 1.4) * (b.w < 16 ? 0.7 : 1), low = (EDGE + 1.6) * (tight < 1 ? 0.75 : 1), x0 = b.x + dx, y0 = b.y + low, w = Math.max(0.1, b.w - 2 * dx), h = Math.max(0.1, b.h - low - EDGE * tight - WALL.head); // a small one has no room to give away
    const [ax, bx] = [Math.min(...map.x), Math.max(...map.x)], [ay, by] = [Math.min(...map.y), Math.max(...map.y)]; for (let i = 0; i < n; i++) { x[i] = bx > ax ? (map.x[i] - ax) / (bx - ax) * w : w / 2; y[i] = by > ay ? (map.y[i] - ay) / (by - ay) * h : h / 2; }
    const k = Math.min(1.5, Math.sqrt(w * h / n / (NEAR[0] * NEAR[1]))), sx = NEAR[0] * k, sy = NEAR[1] * k; // what a district has room for, wider than high because names are
    let work = 0; for (let round = 0; round < 160; round++) {
      let most = 0; for (let i = 0; i < n; i++) { if ((work += n - i) > 12000) { work = 0; yield; } for (let j = i + 1; j < n; j++) { let dx = (x[j] - x[i]) / sx, dy = (y[j] - y[i]) / sy; const d = Math.hypot(dx, dy); if (d >= 1) continue; if (d < 1e-3) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); } const f = (1 - d) / Math.max(d, 1e-3) * 0.45; x[i] -= dx * f * sx * 0.5; x[j] += dx * f * sx * 0.5; y[i] -= dy * f * sy * 0.5; y[j] += dy * f * sy * 0.5; most = Math.max(most, 1 - d); } }
      for (let i = 0; i < n; i++) { x[i] = Math.max(0, Math.min(w, x[i])); y[i] = Math.max(0, Math.min(h, y[i])); } if (most < 0.02) break;
    }
    let least = 9; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot((x[j] - x[i]) / sx, (y[j] - y[i]) / sy));
    if (least < 0.55) { // too many for it to settle: rows, each category near where it wanted to be
      const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * w / h * NEAR[1] / NEAR[0])))), rows = Math.ceil(n / cols), order = [...Array(n).keys()].sort((i, j) => y[i] - y[j] || i - j);
      for (let r = 0; r < rows; r++) { const of = order.slice(r * cols, (r + 1) * cols).sort((i, j) => x[i] - x[j] || i - j); of.forEach((i, c) => { x[i] = of.length > 1 ? c / (of.length - 1) * w : w / 2; y[i] = rows > 1 ? r / (rows - 1) * h : h / 2; }); }
    }
    map.names.forEach((c, i) => pos.set(idOf(c), onWall(x0 + x[i], y0 + y[i]))); list.push({ id: g.id, label: g.label, color: g.color, count: n, ...b }); yield;
  }
  return { pos, districts: list, wide: size.wide };
}
