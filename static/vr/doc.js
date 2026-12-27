// The document behind the VR page: what is on the canvas, where it stands and how it is filtered and grouped.
// A Doc is immutable. Every edit returns a new Doc that shares what did not change, or the same Doc when nothing did.
// derive() turns a Doc into what is drawn. createHistory() holds undo and redo.
// The rules are those of static/app.js (addGraph, evictOldest, applyFilters, applyNodeGrouping, applyEdgeGrouping).
import { fmt, MISSING } from './text.js';

export const PX = 0.0305 / 13;      // metres per 2D pixel: a default node is 13 px / 0.0305 m in radius
export const BASE_RADIUS = 0.0305;  // metres, size factor 1
export const DEPTH = 50;
const GAP = 0.05;                   // metres between the surfaces of nodes placed at a free spot
const INDIRECT = 'related (via unselected)', CORAL = '#e07a5f', PLAIN = '#7a7a7a', BINS = 16;
const LAYOUTS = ['force', 'hierarchical', 'radial', 'families', 'layers', 'sphere'], SIDES = ['TB', 'BT', 'LR', 'RL'];
const FOCUS = [null, 'query', 'neighbors'];

const need = (ok, what) => { if (!ok) throw new TypeError(`doc.js: ${what} is missing`); };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isRelated = t => t === 'related' || t === INDIRECT;
const isVec = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const sameVec = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const whole = v => Math.max(0, Math.round(Number(v)) || 0);
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** One result per Doc. A Doc never changes, so neither does the answer. */
const memo = fn => { const kept = new WeakMap(); return doc => { let r = kept.get(doc); if (r === undefined) kept.set(doc, r = fn(doc)); return r; }; };

/** JSON with sorted keys, so equal content gives equal text. */
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

// ---------- the document ------------------------------------------------------------
export function emptyDoc() {
  return {
    nodes: new Map(), raw: new Map(), hubs: new Map(), pos: new Map(), pins: new Set(), gone: new Set(),
    filters: { cats: new Set(), types: new Set(), vals: new Map(), nums: new Map() },
    rule: null, open: new Set(), edgeGroups: new Set(),
    layout: { name: 'force', orientation: 'TB', root: null }, result: { query: null, on: null, roots: [] }, next: 1,
  };
}
export const hubId = (nodeId, category, type) => `hub:${nodeId}:${category}:${type}`;
export const groupId = (rule, value) => `grp:${rule.id}:${value}`;
export const isRealId = (doc, id) => doc.nodes.has(id);
/** The value of a property as filters and value lists show it. */
export const valueText = (node, prop) => { const v = node.props?.[prop]; return v === undefined ? MISSING : fmt(v); };

export const counts = memo(doc => {
  let links = 0; for (const h of doc.hubs.values()) if (doc.nodes.has(h.hub)) links++;
  return Object.freeze({ nodes: doc.nodes.size + doc.hubs.size, edges: doc.raw.size + links, real: doc.nodes.size, raw: doc.raw.size });
});

/** Neighbours already accounted for at each node: its relationships, and the members its hub groups hold. */
const shownAt = memo(doc => {
  const n = new Map(), add = (id, k) => n.set(id, (n.get(id) || 0) + k);
  for (const e of doc.raw.values()) { add(e.source, 1); if (e.target !== e.source) add(e.target, 1); }
  for (const h of doc.hubs.values()) add(h.hub, h.count || 0);
  return n;
});
export function hiddenCount(doc, id) {
  const n = doc.nodes.get(id); if (!n) return 0;
  return n.degree == null ? null : Math.max(0, n.degree - (shownAt(doc).get(id) || 0));
}

/** Every property group of the active rule, open or collapsed. */
const groupsOf = memo(doc => {
  const rule = doc.rule, buckets = new Map(), out = []; if (!rule) return out;
  for (const n of doc.nodes.values()) {
    if (!rule.categories.includes(n.category) || doc.gone.has(n.id)) continue;
    const v = n.props?.[rule.prop]; if (v === undefined || v === null || v === '') continue;
    const k = fmt(v), b = buckets.get(k); if (b) b.push(n); else buckets.set(k, [n]);
  }
  for (const [value, ns] of buckets) {
    if (ns.length < 2) continue;
    const id = groupId(rule, value);
    out.push({ id, open: doc.open.has(id), members: ns.map(n => n.id), count: ns.length, category: ns[0].category, mixed: ns.some(n => n.category !== ns[0].category), value, caption: `${rule.title}: ${value}` });
  }
  return out;
});
const membersOf = (doc, id) => groupsOf(doc).find(g => g.id === id)?.members || null;
/** Node and hub ids behind a list that may also name groups. Unknown ids are left out. */
function placed(doc, ids) {
  const out = new Set();
  for (const id of ids || []) { if (doc.nodes.has(id) || doc.hubs.has(id)) out.add(id); else for (const m of membersOf(doc, id) || []) out.add(m); }
  return out;
}
function centreOf(doc, ids) {
  const c = [0, 0, 0]; let k = 0;
  for (const id of ids) { const p = doc.pos.get(id); if (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; k++; } }
  return k ? c.map(x => x / k) : c;
}

// ---------- places for new nodes ----------------------------------------------------
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const onSphere = (i, n) => { const y = n > 1 ? 1 - (2 * i + 1) / n : 0, r = Math.sqrt(1 - y * y), a = i * GOLDEN; return [r * Math.cos(a), y, r * Math.sin(a)]; };
/** The first k places round a point that pass a test, nearest first, on a dense even lattice. */
function lattice(c, k, step, ok) {
  const u = step / Math.SQRT2;
  for (let reach = Math.max(3, Math.ceil(Math.cbrt(k)) + 1); ; reach = Math.ceil(reach * 1.6)) {
    const all = [], out = [];
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let l = -reach; l <= reach; l++) { const d = i * i + j * j + l * l; if (!((i + j + l) & 1) && d <= reach * reach) all.push([d, i, j, l]); }
    all.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, l] of all) { const p = [c[0] + i * u, c[1] + j * u, c[2] + l * u]; if (ok(p) && out.push(p) === k) return out; }
  }
}
function around(c, k) {
  if (k > 60) return lattice(c, k, 60 * PX, p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 90 * PX);
  const r = (90 + 6 * Math.sqrt(k)) * PX; return Array.from({ length: k }, (_, i) => onSphere(i, k).map((x, j) => c[j] + x * r));
}
const hubRadius = h => BASE_RADIUS * (1.25 + Math.min(1, Math.log10(Math.max(1, h.count)) / 4));
/** The k free spots nearest a point, with GAP between surfaces. */
function freeSpots(doc, k, at) {
  const step = 2 * BASE_RADIUS + GAP + 1e-6, cell = BASE_RADIUS * 3.25 + GAP, grid = new Map(), key = (x, y, z) => `${x},${y},${z}`, slot = v => Math.floor(v / cell);
  for (const [id, p] of doc.pos) { const h = doc.hubs.get(id), s = [p[0], p[1], p[2], (h ? hubRadius(h) : BASE_RADIUS) + BASE_RADIUS + GAP], q = key(slot(p[0]), slot(p[1]), slot(p[2])), b = grid.get(q); if (b) b.push(s); else grid.set(q, [s]); }
  const free = p => {
    const [x, y, z] = p.map(slot);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) for (const o of grid.get(key(x + i, y + j, z + l)) || []) if (Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) < o[3]) return false;
    return true;
  };
  return lattice(at, k, step, free);
}

// ---------- edits -------------------------------------------------------------------
/** Adds an API answer, in the order and with the limits of addGraph(). */
export function merge(doc, graph, opts) {
  need(graph, 'graph'); need(opts?.budget, 'opts.budget');
  const { budget, source = 'neo4j', near, at } = opts, graphql = source === 'graphql', have = counts(doc);
  const seen = new Set(), fresh = [];
  for (const n of graph.nodes || []) if (n && n.id != null && !seen.has(n.id)) { seen.add(n.id); if (!doc.nodes.has(n.id)) fresh.push(n); }
  const asked = fresh.length, room = Math.max(0, budget.nodes - have.nodes); let trimmed = asked > room;
  if (trimmed) fresh.length = room;
  const nodes = new Map(doc.nodes), pos = new Map(doc.pos), needDegree = []; let next = doc.next, changed = fresh.length > 0;
  if (fresh.length) {
    const c = near === undefined || near === null ? null : doc.pos.get(near) || (membersOf(doc, near) && centreOf(doc, membersOf(doc, near)));
    const spots = c ? around(c, fresh.length) : freeSpots(doc, fresh.length, isVec(at) ? at : [0, 0, 0]);
    fresh.forEach((n, i) => {
      const partial = !!n.partial, labels = n.labels || [];
      if (n.degree == null && !partial && !graphql && graph.degrees?.[n.id] == null) needDegree.push(n.id);
      nodes.set(n.id, { kind: 'node', id: n.id, labels, category: n.category ?? labels[0] ?? '', props: n.props || {}, degree: n.degree != null ? n.degree : partial || graphql ? null : 0, partial, seq: next++ });
      pos.set(n.id, spots[i]);
    });
  }
  const degree = (id, d) => { const n = nodes.get(id); if (n && d != null && n.degree !== d) { nodes.set(id, { ...n, degree: d }); changed = true; } };
  for (const n of graph.nodes || []) if (n) degree(n.id, n.degree);

  // A GraphQL source has one "related" relationship per pair. The one on the canvas wins,
  // except that a direct one replaces an indirect one.
  const pair = (a, b) => JSON.stringify(a < b ? [a, b] : [b, a]), linked = graphql ? new Map() : null;
  if (linked) for (const e of doc.raw.values()) if (isRelated(e.type)) linked.set(pair(e.source, e.target), { id: e.id, type: e.type, old: true });
  const links = new Map(), replaces = new Map();
  for (const e of graph.edges || []) {
    if (!e || e.id == null || links.has(e.id) || doc.raw.has(e.id) || !nodes.has(e.source) || !nodes.has(e.target)) continue;
    if (linked && isRelated(e.type)) {
      const k = pair(e.source, e.target), held = linked.get(k);
      if (held && !(held.type === INDIRECT && e.type !== INDIRECT)) continue;
      if (held?.old) replaces.set(e.id, held.id);
      else if (held) { links.delete(held.id); if (replaces.has(held.id)) { replaces.set(e.id, replaces.get(held.id)); replaces.delete(held.id); } }
      linked.set(k, { id: e.id, type: e.type, old: false });
    }
    links.set(e.id, { id: e.id, type: e.type, source: e.source, target: e.target, props: e.props || {} });
  }
  let raw = doc.raw, used = 0; const added = { nodes: fresh.map(n => n.id), edges: [] }, roomE = Math.max(0, budget.edges - have.edges);
  if (links.size) {
    raw = new Map(doc.raw);
    for (const e of links.values()) {
      const old = replaces.get(e.id), cost = old === undefined ? 1 : 0;
      if (used + cost > roomE) { trimmed = true; break; }
      used += cost; if (old !== undefined) raw.delete(old); raw.set(e.id, e); added.edges.push(e.id);
    }
    if (added.edges.length) changed = true; else raw = doc.raw;
  }
  for (const [id, d] of Object.entries(graph.degrees || {})) degree(id, d);
  return { doc: changed ? { ...doc, nodes, raw, pos, next } : doc, added, trimmed, refused: asked > 0 && !fresh.length, needDegree };
}

/** Takes nodes and hubs out, with their relationships, and any single relationships named. */
function without(doc, ids, edges) {
  const gone = id => ids.has(id), keep = set => ([...set].some(gone) ? new Set([...set].filter(id => !gone(id))) : set);
  const drop = (map, test) => { const out = new Map(); for (const [k, v] of map) if (!test(k, v)) out.set(k, v); return out.size === map.size ? map : out; };
  const nodes = drop(doc.nodes, gone), hubs = drop(doc.hubs, gone), raw = drop(doc.raw, (id, e) => edges.has(id) || gone(e.source) || gone(e.target));
  if (nodes === doc.nodes && hubs === doc.hubs && raw === doc.raw) return doc;
  return { ...doc, nodes, hubs, raw, pos: drop(doc.pos, gone), pins: keep(doc.pins), gone: keep(doc.gone) };
}

/** Makes room by dropping the oldest unpinned nodes and hubs. Only when the budget asks for it. */
export function evict(doc, needNodes, needEdges, budget, keep = []) {
  need(budget, 'budget');
  let { nodes: n, edges: m } = counts(doc); const full = () => n + needNodes > budget.nodes || m + needEdges > budget.edges;
  if (!budget.lru || !full()) return { doc, dropped: [] };
  const spare = new Set(keep), at = new Map(), touch = (id, e) => { const s = at.get(id); if (s) s.add(e); else at.set(id, new Set([e])); };
  for (const e of doc.raw.values()) { touch(e.source, e.id); touch(e.target, e.id); }
  for (const h of doc.hubs.values()) if (doc.nodes.has(h.hub)) { touch(h.hub, `${h.id}:e`); touch(h.id, `${h.id}:e`); }
  const line = [...doc.nodes.values(), ...doc.hubs.values()].filter(x => !doc.pins.has(x.id) && !spare.has(x.id)).sort((a, b) => a.seq - b.seq), dropped = [], cut = new Set();
  for (const x of line) {
    if (!full()) break;
    dropped.push(x.id); n--; for (const e of at.get(x.id) || []) if (!cut.has(e)) { cut.add(e); m--; }
  }
  return { doc: dropped.length ? without(doc, new Set(dropped), new Set()) : doc, dropped };
}

export function remove(doc, items) {
  need(items, 'items');
  const ids = placed(doc, items.nodes), edges = new Set();
  for (const id of items.edges || []) { if (doc.raw.has(id)) edges.add(id); else if (typeof id === 'string' && id.endsWith(':e') && doc.hubs.has(id.slice(0, -2))) ids.add(id.slice(0, -2)); }
  return ids.size || edges.size ? without(doc, ids, edges) : doc;
}

function flag(doc, field, ids, on) {
  const set = new Set(doc[field]); for (const id of placed(doc, ids)) if (on) set.add(id); else set.delete(id);
  return sameSet(set, doc[field]) ? doc : { ...doc, [field]: set };
}
export const setPins = (doc, ids, on) => flag(doc, 'pins', ids, on);
export const setGone = (doc, ids, on) => flag(doc, 'gone', ids, on);

export function setPositions(doc, pos) {
  need(pos, 'pos'); let out = null;
  for (const [id, p] of pos) if (doc.pos.has(id) && p && p.length === 3) { const v = [p[0], p[1], p[2]]; if (isVec(v) && !sameVec(v, doc.pos.get(id))) (out ||= new Map(doc.pos)).set(id, v); }
  return out ? { ...doc, pos: out } : doc;
}
export function moveBy(doc, ids, delta) {
  need(isVec(delta), 'delta');
  return setPositions(doc, new Map([...placed(doc, ids)].map(id => { const p = doc.pos.get(id); return [id, [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]]]; })));
}

export function addHubs(doc, centre, combos, approximate = false) {
  need(combos, 'combos'); const c = doc.pos.get(centre), added = []; approximate = !!approximate;
  if (!doc.nodes.has(centre) || !c) return { doc, added };
  const list = combos.filter(x => whole(x[2]) > 0), r = (150 + 8 * list.length) * PX, hubs = new Map(doc.hubs), pos = new Map(doc.pos); let next = doc.next, changed = false;
  list.forEach(([category, type, n], i) => {
    type = type || ''; const id = hubId(centre, category, type), old = hubs.get(id), count = whole(n);
    if (old) { if (old.count !== count || old.approximate !== approximate) { hubs.set(id, { ...old, count, approximate }); changed = true; } return; }
    hubs.set(id, { kind: 'hub', id, hub: centre, category, type, count, approximate, filter: '', seq: next++ });
    pos.set(id, onSphere(i, list.length).map((x, j) => c[j] + x * r)); added.push(id); changed = true;
  });
  return { doc: changed ? { ...doc, hubs, pos, next } : doc, added };
}
export function setHub(doc, id, { count, filter } = {}) {
  const h = doc.hubs.get(id); if (!h) return doc;
  if (count !== undefined && whole(count) <= 0) return without(doc, new Set([id]), new Set());
  const n = { ...h, count: count === undefined ? h.count : whole(count), filter: filter === undefined ? h.filter : String(filter ?? '') };
  return n.count === h.count && n.filter === h.filter ? doc : { ...doc, hubs: new Map(doc.hubs).set(id, n) };
}

export function patchNodes(doc, patches) {
  let nodes = null;
  for (const p of patches || []) {
    const n = (nodes || doc.nodes).get(p?.id); if (!n) continue;
    const to = { ...n }; for (const k of ['props', 'labels', 'category', 'degree', 'partial']) if (p[k] !== undefined && stable(p[k]) !== stable(n[k])) to[k] = p[k];
    if (['props', 'labels', 'category', 'degree', 'partial'].some(k => to[k] !== n[k])) (nodes ||= new Map(doc.nodes)).set(n.id, to);
  }
  return nodes ? { ...doc, nodes } : doc;
}

export function setLayout(doc, patch = {}) {
  const old = doc.layout, to = { ...old };
  if (LAYOUTS.includes(patch.name)) to.name = patch.name;
  if (SIDES.includes(patch.orientation)) to.orientation = patch.orientation;
  if (patch.root !== undefined) to.root = patch.root;
  return to.name === old.name && to.orientation === old.orientation && to.root === old.root ? doc : { ...doc, layout: to };
}
/** Keeps what a query returned. on = show it as the Focus at once. */
export function setQueryResult(doc, items, on) {
  need(items, 'items'); const query = { nodes: new Set(items.nodes || []), edges: new Set(items.edges || []) }, was = doc.result;
  const to = { query, on: on && query.nodes.size ? 'query' : was.on === 'query' ? null : was.on, roots: was.roots };
  if (to.on === 'query') to.roots = [];
  return was.query && sameSet(was.query.nodes, query.nodes) && sameSet(was.query.edges, query.edges) && was.on === to.on ? doc : { ...doc, result: to };
}
/** 'query' without a result and 'neighbors' without roots change nothing. */
export function setFocus(doc, on, roots = []) {
  const was = doc.result; if (!FOCUS.includes(on)) return doc;
  if ((on === 'query' && !was.query?.nodes.size) || (on === 'neighbors' && !roots.length)) return doc;
  const to = on === 'neighbors' ? [...new Set(roots)] : [];
  return was.on === on && stable(was.roots) === stable(to) ? doc : { ...doc, result: { ...was, on, roots: to } };
}

// ---------- filters -----------------------------------------------------------------
const withFilters = (doc, patch) => ({ ...doc, filters: { ...doc.filters, ...patch } });
function off(doc, key, name, shown) {
  const set = doc.filters[key]; if (set.has(name) === !shown) return doc;
  const to = new Set(set); if (shown) to.delete(name); else to.add(name); return withFilters(doc, { [key]: to });
}
export const setCategory = (doc, category, shown) => off(doc, 'cats', category, shown);
export const setType = (doc, type, shown) => off(doc, 'types', type, shown);
/** Sets or drops one entry of category -> property -> value. Empty Maps go. */
function entry(map, category, prop, value) {
  const props = new Map(map.get(category)), out = new Map(map);
  if (value === null) props.delete(prop); else props.set(prop, value);
  if (props.size) out.set(category, props); else out.delete(category); return out;
}
export function setValue(doc, category, prop, value, shown) {
  const was = doc.filters.vals.get(category)?.get(prop); if (!!was?.has(value) === !shown) return doc;
  const to = new Set(was); if (shown) to.delete(value); else to.add(value);
  return withFilters(doc, { vals: entry(doc.filters.vals, category, prop, to.size ? to : null) });
}
export function setRange(doc, category, prop, range) {
  const was = doc.filters.nums.get(category)?.get(prop), min = finite(range?.min), max = finite(range?.max);
  if (min === null && max === null) return was ? withFilters(doc, { nums: entry(doc.filters.nums, category, prop, null) }) : doc;
  const hideMissing = !!(range.hideMissing ?? was?.hideMissing);
  if (was && was.min === min && was.max === max && was.hideMissing === hideMissing) return doc;
  return withFilters(doc, { nums: entry(doc.filters.nums, category, prop, { min, max, hideMissing }) });
}
export const hasFilters = doc => !!(doc.filters.cats.size || doc.filters.types.size || doc.filters.vals.size || doc.filters.nums.size);
export const resetFilters = doc => (hasFilters(doc) ? { ...doc, filters: emptyDoc().filters } : doc);

/** The number a numeric filter compares, or null for a missing value. */
function numberOf(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isNaN(n) ? null : n;
}
export function nodeGrey(doc, node) {
  const f = doc.filters; if (!node || node.kind === 'group') return false;
  if (f.cats.has(node.category)) return true;
  for (const [p, set] of f.vals.get(node.category) || []) if (set.has(valueText(node, p))) return true;
  for (const [p, b] of f.nums.get(node.category) || []) {
    const v = numberOf(node.props?.[p]); if (v === null) { if (b.hideMissing) return true; continue; }
    if ((b.min !== null && v < b.min) || (b.max !== null && v > b.max)) return true;
  }
  return false;
}
const grey = memo(doc => {
  const nodes = new Set(), edges = []; if (!hasFilters(doc)) return { nodes, edges };
  for (const n of doc.nodes.values()) if (nodeGrey(doc, n)) nodes.add(n.id);
  for (const h of doc.hubs.values()) if (nodeGrey(doc, h)) nodes.add(h.id);
  const t = doc.filters.types;
  for (const e of doc.raw.values()) if (t.has(e.type) || nodes.has(e.source) || nodes.has(e.target)) edges.push(e.id);
  for (const h of doc.hubs.values()) if (doc.nodes.has(h.hub) && (t.has(h.type) || nodes.has(h.id) || nodes.has(h.hub))) edges.push(`${h.id}:e`);
  return { nodes, edges };
});
export const greyItems = doc => ({ nodes: [...grey(doc).nodes], edges: [...grey(doc).edges] });

// ---------- grouping ----------------------------------------------------------------
export function setRule(doc, rule) {
  const to = rule ? { id: rule.id, title: rule.title, prop: rule.prop, categories: [...(rule.categories || [])] } : null;
  return stable(to) === stable(doc.rule) ? doc : { ...doc, rule: to };
}
export function toggleGroup(doc, gid) {
  if (!membersOf(doc, gid)) return doc;
  const open = new Set(doc.open); if (!open.delete(gid)) open.add(gid); return { ...doc, open };
}
export function setAllGroups(doc, on) {
  const open = new Set(doc.open); for (const g of groupsOf(doc)) if (on) open.add(g.id); else open.delete(g.id);
  return sameSet(open, doc.open) ? doc : { ...doc, open };
}
export function setEdgeGroup(doc, type, on) {
  if (doc.edgeGroups.has(type) === !!on) return doc;
  const to = new Set(doc.edgeGroups); if (on) to.add(type); else to.delete(type); return { ...doc, edgeGroups: to };
}

// ---------- facts for the panels ----------------------------------------------------
const tally = (items, key) => { const c = new Map(); for (const x of items) { const k = key(x); c.set(k, (c.get(k) || 0) + 1); } return c; };
const ofCategory = (doc, category) => [...doc.nodes.values()].filter(n => n.category === category);
export function facets(doc) {
  const f = doc.filters, list = m => [...m].sort((a, b) => byText(a[0], b[0]));
  return {
    categories: list(tally(doc.nodes.values(), n => n.category)).map(([name, count]) => ({ name, count, shown: !f.cats.has(name) })),
    types: list(tally(doc.raw.values(), e => e.type)).map(([name, count]) => ({ name, count, shown: !f.types.has(name), grouped: doc.edgeGroups.has(name) })),
  };
}
export function propsOf(doc, category) {
  const seen = new Map();
  for (const n of ofCategory(doc, category)) for (const [k, v] of Object.entries(n.props)) { let s = seen.get(k); if (!s) seen.set(k, s = new Set()); if (v !== undefined && v !== null) s.add(typeof v); }
  const type = s => (s.size !== 1 ? 'str' : s.has('boolean') ? 'bool' : s.has('number') ? 'num' : 'str');
  return [...seen].sort((a, b) => byText(a[0], b[0])).map(([prop, s]) => ({ prop, type: type(s) }));
}
export function valuesOf(doc, category, prop, max = 60) {
  const hidden = doc.filters.vals.get(category)?.get(prop);
  return [...tally(ofCategory(doc, category), n => valueText(n, prop))].sort((a, b) => b[1] - a[1] || byText(a[0], b[0])).slice(0, max)
    .map(([value, count]) => ({ value, missing: value === MISSING, count, shown: !hidden?.has(value) }));
}
export function histogram(doc, category, prop) {
  const all = ofCategory(doc, category), vs = all.map(n => finite(n.props[prop])).filter(v => v !== null); if (!vs.length) return null;
  let min = Infinity, max = -Infinity; for (const v of vs) { if (v < min) min = v; if (v > max) max = v; }
  const bins = new Array(BINS).fill(0); for (const v of vs) bins[max > min ? Math.min(BINS - 1, Math.floor((v - min) / (max - min) * BINS)) : 0]++;
  return { bins, min, max, valid: vs.length, invalid: all.length - vs.length };
}
export function filterChips(doc) {
  const f = doc.filters, out = [], chip = (text, cmd, args) => out.push({ text, clear: { cmd, args } });
  for (const name of f.cats) chip(`Category: ${name}`, 'filter.category', { name, shown: true });
  for (const name of f.types) chip(`Edge type: ${name}`, 'filter.type', { name, shown: true });
  for (const [category, props] of f.vals) for (const [prop, set] of props) for (const value of set) chip(`${category}.${prop} = ${value}`, 'filter.value', { category, prop, value, shown: true });
  for (const [category, props] of f.nums) for (const [prop, b] of props) chip(`${category}.${prop} ∈ [${b.min ?? '−∞'}, ${b.max ?? '+∞'}]`, 'filter.range', { category, prop, min: null, max: null });
  return out;
}

// ---------- derive ------------------------------------------------------------------
const hubNodes = new WeakMap(); // one drawn object per Hub record, so identity tells what changed
const hubNode = h => { let d = hubNodes.get(h); if (!d) hubNodes.set(h, d = { ...h, labels: [h.category], props: {}, degree: 0 }); return d; };

/** What is drawn. Indexes in the result are valid only together with it. */
export function derive(doc, { look, hideGrey = false } = {}) {
  need(doc, 'doc');
  const nodes = [], index = new Map(), at = new Map(), groupOf = new Map(), put = d => { index.set(d.id, nodes.length); at.set(d.id, nodes.length); nodes.push(d); };
  const groups = groupsOf(doc).map(g => ({ id: g.id, open: g.open, node: -1, members: g.members, count: g.count, category: g.category, mixed: g.mixed, value: g.value, caption: g.caption })), inside = new Set();
  for (const g of groups) for (const id of g.members) { groupOf.set(id, g.id); if (!g.open) inside.add(id); }
  for (const n of doc.nodes.values()) if (!inside.has(n.id)) put(n);
  for (const h of doc.hubs.values()) put(hubNode(h));
  const firstGroup = nodes.length;
  for (const g of groups) if (!g.open) {
    g.node = nodes.length; for (const id of g.members) at.set(id, g.node);
    put({ kind: 'group', id: g.id, category: g.category, labels: [g.category], props: {}, degree: 0, members: g.members, count: g.count, mixed: g.mixed, value: g.value, caption: g.caption });
  }

  const n = nodes.length, pos = new Float32Array(3 * n), hidden = new Uint8Array(n), greyed = new Uint8Array(n), pinned = new Uint8Array(n), badge = new Int32Array(n), dull = grey(doc), shown = shownAt(doc);
  for (let i = 0; i < n; i++) {
    const d = nodes[i], isGroup = i >= firstGroup, p = isGroup ? centreOf(doc, d.members) : doc.pos.get(d.id); if (p) pos.set(p, 3 * i);
    greyed[i] = !isGroup && dull.nodes.has(d.id) ? 1 : 0;
    hidden[i] = doc.gone.has(d.id) || (hideGrey && greyed[i]) ? 1 : 0;
    pinned[i] = (isGroup ? d.members.every(id => doc.pins.has(id)) : doc.pins.has(d.id)) ? 1 : 0;
    badge[i] = d.kind !== 'node' || greyed[i] || d.degree == null ? -1 : Math.max(0, d.degree - (shown.get(d.id) || 0));
  }

  const curves = [], curveOf = new Map(), buckets = new Map(), many = new Map(), types = doc.filters.types;
  const bucket = (a, b, type) => `${a},${b},${type}`;
  if (doc.edgeGroups.size) for (const e of doc.raw.values()) if (doc.edgeGroups.has(e.type)) { const k = bucket(at.get(e.source), at.get(e.target), e.type); many.set(k, (many.get(k) || 0) + 1); }
  const add = (key, kind, type, a, b, id, props) => {
    curveOf.set(id, curves.length);
    curves.push({ key, kind, type, a, b, ids: [id], count: 1, loop: a === b, slot: 0, slots: 1, color: PLAIN, width: 1, dashed: kind === 'edge' && type === INDIRECT, coral: false, label: '', labelAlways: kind === 'merged' || kind === 'group', pair: -1, props });
  };
  for (const e of doc.raw.values()) {
    const a = at.get(e.source), b = at.get(e.target), grouped = a >= firstGroup || b >= firstGroup;
    if (a === b && grouped) continue; // inside one collapsed group
    const k = grouped || many.size ? bucket(a, b, e.type) : '';
    if (!grouped && !(many.get(k) > 1)) { add(`e:${e.id}`, 'edge', e.type, a, b, e.id, e.props); continue; }
    const had = buckets.get(k);
    if (had !== undefined) { curves[had].ids.push(e.id); curveOf.set(e.id, had); continue; }
    buckets.set(k, curves.length);
    add(`${grouped ? 'g' : 'm'}:${JSON.stringify([nodes[a].id, nodes[b].id, e.type])}`, grouped ? 'group' : 'merged', e.type, a, b, e.id, {});
  }
  for (const h of doc.hubs.values()) { const a = at.get(h.hub); if (a !== undefined) add(`h:${h.id}`, 'hub', h.type, a, index.get(h.id), `${h.id}:e`, {}); }

  const m = curves.length, curveHidden = new Uint8Array(m), curveGrey = new Uint8Array(m), curveIndex = new Map(), pairs = [], adj = Array.from({ length: n }, () => []), pairAt = new Map(), loops = new Map();
  let shownCurves = 0;
  for (let i = 0; i < m; i++) {
    const c = curves[i], hub = c.kind === 'hub', props = c.props; delete c.props; curveIndex.set(c.key, i); c.count = c.ids.length;
    const edge = { type: c.type, props, count: c.count, merged: c.labelAlways, hub };
    if (look) { c.color = look.edgeColor(edge) || PLAIN; const w = Number(look.edgeWidth(edge)); c.width = w > 0 ? Math.min(7, w) : 1; }
    c.coral = c.color.toLowerCase() === CORAL;
    c.label = hub ? '' : c.labelAlways ? `${c.type} (${c.count})` : look ? look.edgeCaption(edge) : c.type;
    curveGrey[i] = types.has(c.type) || greyed[c.a] || greyed[c.b] ? 1 : 0;
    curveHidden[i] = hidden[c.a] || hidden[c.b] || (hideGrey && curveGrey[i]) ? 1 : 0; if (!curveHidden[i]) shownCurves++;
    if (c.loop) { const l = loops.get(c.a); if (l) l.push(i); else loops.set(c.a, [i]); continue; }
    const a = Math.min(c.a, c.b), b = Math.max(c.a, c.b), k = a * n + b; let j = pairAt.get(k);
    if (j === undefined) {
      pairAt.set(k, j = pairs.length); pairs.push({ a, b, curves: [], ids: [], edges: [], count: 0, color: c.color, coral: false, forward: false, back: false });
      adj[a].push({ to: b, pair: j, curves: pairs[j].curves }); adj[b].push({ to: a, pair: j, curves: pairs[j].curves });
    }
    const p = pairs[j]; c.pair = j; p.curves.push(i); if (c.coral) { p.coral = true; p.color = c.color; } if (c.a === a) p.forward = true; else p.back = true;
    for (const id of c.ids) { p.ids.push(id); const e = doc.raw.get(id); if (e) p.edges.push(e); } p.count = p.ids.length;
  }
  for (const list of [...loops.values(), ...pairs.map(p => p.curves)]) list.forEach((i, s) => { curves[i].slot = s; curves[i].slots = list.length; });

  let shownNodes = 0; for (let i = 0; i < n; i++) if (!hidden[i]) shownNodes++;
  const c = counts(doc);
  return { doc, dull: dull.nodes, hideGrey, nodes, index, curves, curveIndex, curveOf, pairs, adj, groups, groupOf, pos, hidden, grey: greyed, curveHidden, curveGrey, pinned, badge,
    counts: { nodes: c.nodes, edges: c.edges, shownNodes, shownCurves, greyNodes: dull.nodes.size, greyEdges: dull.edges.length } };
}

// ---------- stored form -------------------------------------------------------------
const nested = (map, fn) => Object.fromEntries([...map].map(([c, props]) => [c, Object.fromEntries([...props].map(([p, v]) => [p, fn(v)]))]));
export function toJSON(doc) {
  const f = doc.filters, q = doc.result.query;
  return {
    v: 1, nodes: [...doc.nodes.values()], raw: [...doc.raw.values()], hubs: [...doc.hubs.values()], pos: Object.fromEntries([...doc.pos].map(([id, p]) => [id, [...p]])), pins: [...doc.pins], gone: [...doc.gone],
    filters: { cats: [...f.cats], types: [...f.types], vals: nested(f.vals, s => [...s]), nums: nested(f.nums, b => ({ ...b })) },
    rule: doc.rule && { ...doc.rule, categories: [...doc.rule.categories] }, open: [...doc.open], edgeGroups: [...doc.edgeGroups], layout: { ...doc.layout },
    result: { query: q && { nodes: [...q.nodes], edges: [...q.edges] }, on: doc.result.on, roots: [...doc.result.roots] }, next: doc.next,
  };
}
export function fromJSON(json) {
  try {
    if (!isObject(json) || json.v !== 1 || !Array.isArray(json.nodes)) return null;
    let doc = emptyDoc(); const list = v => (Array.isArray(v) ? v : []), texts = v => list(v).filter(x => typeof x === 'string'), used = new Set(), late = [];
    const keep = (map, x) => { map.set(x.id, x); if (Number.isInteger(x.seq) && !used.has(x.seq)) used.add(x.seq); else late.push(x); };
    for (const n of json.nodes) if (isObject(n) && typeof n.id === 'string') keep(doc.nodes, { kind: 'node', id: n.id, labels: texts(n.labels), category: String(n.category ?? ''), props: isObject(n.props) ? n.props : {}, degree: finite(n.degree), partial: !!n.partial, seq: n.seq });
    for (const h of list(json.hubs)) if (isObject(h) && typeof h.id === 'string' && typeof h.hub === 'string' && whole(h.count) > 0) keep(doc.hubs, { kind: 'hub', id: h.id, hub: h.hub, category: String(h.category ?? ''), type: String(h.type ?? ''), count: whole(h.count), approximate: !!h.approximate, filter: String(h.filter ?? ''), seq: h.seq });
    let next = Number.isInteger(json.next) ? json.next : 1; for (const s of used) if (s >= next) next = s + 1;
    for (const x of late) x.seq = next++;
    for (const e of list(json.raw)) if (isObject(e) && typeof e.id === 'string' && doc.nodes.has(e.source) && doc.nodes.has(e.target)) doc.raw.set(e.id, { id: e.id, type: String(e.type ?? ''), source: e.source, target: e.target, props: isObject(e.props) ? e.props : {} });
    const lost = [];
    for (const id of [...doc.nodes.keys(), ...doc.hubs.keys()]) { const p = isObject(json.pos) && Object.hasOwn(json.pos, id) ? json.pos[id] : null; if (isVec(p)) doc.pos.set(id, [...p]); else lost.push(id); }
    if (lost.length) freeSpots(doc, lost.length, [0, 0, 0]).forEach((p, i) => doc.pos.set(lost[i], p));
    for (const k of ['pins', 'gone']) doc[k] = new Set(texts(json[k]).filter(id => doc.pos.has(id)));
    const f = isObject(json.filters) ? json.filters : {};
    for (const c of texts(f.cats)) doc = setCategory(doc, c, false);
    for (const t of texts(f.types)) doc = setType(doc, t, false);
    for (const [c, props] of Object.entries(f.vals || {})) for (const [p, vs] of Object.entries(props || {})) for (const v of texts(vs)) doc = setValue(doc, c, p, v, false);
    for (const [c, props] of Object.entries(f.nums || {})) for (const [p, b] of Object.entries(props || {})) doc = setRange(doc, c, p, b);
    const r = json.rule, q = json.result?.query, on = json.result?.on;
    return {
      ...doc, next, rule: isObject(r) && typeof r.id === 'string' && typeof r.prop === 'string' ? { id: r.id, title: String(r.title ?? ''), prop: r.prop, categories: texts(r.categories) } : null,
      open: new Set(texts(json.open)), edgeGroups: new Set(texts(json.edgeGroups)), layout: setLayout(doc, isObject(json.layout) ? json.layout : {}).layout,
      result: { query: isObject(q) ? { nodes: new Set(texts(q.nodes)), edges: new Set(texts(q.edges)) } : null, on: FOCUS.includes(on) && !(on === 'query' && !isObject(q)) ? on ?? null : null, roots: texts(json.result?.roots) },
    };
  } catch { return null; }
}
/** Equal for equal content, whatever the order it arrived in. Not a security hash. */
export function hash(doc) {
  const j = toJSON(doc), plain = ({ seq, ...x }) => x, order = l => [...l].sort(byText), rows = l => l.map(x => stable(plain(x))).sort(byText);
  const text = stable({
    nodes: rows(j.nodes), raw: rows(j.raw), hubs: rows(j.hubs), pos: Object.fromEntries([...doc.pos].map(([id, p]) => [id, p.map(x => Math.round(x * 1e5) + 0)])), pins: order(j.pins), gone: order(j.gone),
    filters: { cats: order(j.filters.cats), types: order(j.filters.types), vals: nested(doc.filters.vals, s => order(s)), nums: j.filters.nums },
    rule: j.rule, open: order(j.open), edgeGroups: order(j.edgeGroups), layout: j.layout, result: { query: j.result.query && { nodes: order(j.result.query.nodes), edges: order(j.result.query.edges) }, on: j.result.on, roots: order(j.result.roots) },
  });
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(16).padStart(8, '0')}${(a >>> 0).toString(16).padStart(8, '0')}-${text.length}`;
}

// ---------- undo and redo -----------------------------------------------------------
/** kept[i] is the document before steps[i], kept[i + 1] the one after it. at = steps done. */
export function createHistory({ doc = emptyDoc(), depth = DEPTH, onChange } = {}) {
  let kept = [doc], steps = [], at = 0;
  const tell = why => onChange?.(h, why);
  /** Applies fn to the versions from one place on. All or nothing: a throw leaves them as they were. */
  const edit = (from, fn, why) => { const to = kept.map((d, i) => (i < from ? d : fn(d))); if (to.some((d, i) => d !== kept[i])) { kept = to; tell(why); } };
  const h = {
    get doc() { return kept[at]; },
    get canUndo() { return at > 0; },
    get canRedo() { return at < steps.length; },
    commit(next, label, sel = null) {
      need(next, 'next'); if (next === kept[at]) return null;
      const token = Object.freeze({ step: true });
      kept.length = at + 1; steps.length = at; kept.push(next); steps.push({ label: String(label ?? ''), sel, token }); at++;
      while (steps.length > depth) { steps.shift(); kept.shift(); at--; }
      tell('commit'); return token;
    },
    amend(token, fn) {
      const i = steps.findIndex(s => s.token === token); if (i < 0) return false;
      edit(i + 1, fn, 'amend'); return true;
    },
    /** Takes the newest step away for good, also when it was undone before it was finished. */
    drop(token) {
      if (at === steps.length - 1 && steps[at].token === token) { steps.pop(); kept.pop(); tell('undo'); return true; }
      if (!at || at < steps.length || steps[at - 1].token !== token) return false;
      steps.pop(); kept.pop(); at--; tell('undo'); return true;
    },
    facts(fn) { edit(0, fn, 'facts'); },
    undo: () => h.jump(-1),
    redo: () => h.jump(1),
    jump(n) {
      const to = Math.max(0, Math.min(steps.length, at + Math.trunc(n || 0))), by = to - at; if (!by) return null;
      at = to; const s = steps[by < 0 ? to : to - 1]; tell(by < 0 ? 'undo' : 'redo');
      return { doc: kept[at], sel: by < 0 ? s.sel : null, label: s.label, steps: Math.abs(by) };
    },
    list: () => ({ labels: steps.map(s => s.label), at }),
    /** The document that many steps away, as jump(n) would give it, without going there. null: there is none. */
    peek: n => kept[at + Math.trunc(n || 0)] || null,
    reset(next) { need(next, 'doc'); kept = [next]; steps = []; at = 0; tell('reset'); },
  };
  return h;
}
