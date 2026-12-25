// The selection of the VR page, as pure set operations on ids.
// A Sel is immutable: { nodes, edges, last }. nodes holds nodes, hubs and groups; edges holds raw relationship ids
// and hub link ids. A curve is selected when all of its ids are in edges, so a merged one counts as one item.
import { valueText } from './doc.js';

const make = (nodes, edges, last = null) => Object.freeze({ nodes, edges, last });
export const EMPTY = make(new Set(), new Set());

const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const same2 = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
const openGroup = (G, id) => G.groups.some(g => g.open && g.id === id);
const nodeOk = (G, id) => { const i = G.index.get(id); return i === undefined ? openGroup(G, id) : !G.hidden[i]; };
const full = (sel, c) => c.ids.length > 0 && c.ids.every(id => sel.edges.has(id));
/** Drawn nodes that pass a test. real = only nodes of the source, no hubs or groups. */
const pick = (G, test, real = true) => { const out = new Set(); G.nodes.forEach((n, i) => { if (!G.hidden[i] && (!real || n.kind === 'node') && test(n, i)) out.add(n.id); }); return out; };
const bulk = (nodes, edges = new Set()) => make(nodes, edges);
/** Keeps the old object when the content is the same. */
const settle = (sel, nodes, edges, last) => {
  const l = last && (last.kind === 'node' ? nodes : edges).has(last.id) ? last : null;
  return same2(nodes, sel.nodes) && same2(edges, sel.edges) && l?.id === sel.last?.id && l?.kind === sel.last?.kind ? sel : make(nodes, edges, l);
};

/** The items a target stands for. A tube of several links brings its ids itself. */
function itemsOf(G, t) {
  if (!t) return null;
  if (t.on === 'link') {
    const c = G.curves[G.curveIndex.get(t.id)], ids = (t.ids?.length ? t.ids : c?.ids || []).filter(id => { const i = G.curveOf.get(id); return i !== undefined && !G.curveHidden[i]; });
    return ids.length ? { nodes: [], edges: ids, last: { kind: 'edge', id: ids[0] } } : null;
  }
  return ['node', 'frame', 'badge'].includes(t.on) && nodeOk(G, t.id) ? { nodes: [t.id], edges: [], last: { kind: 'node', id: t.id } } : null;
}

export const isEmpty = sel => !sel.nodes.size && !sel.edges.size;
export function size(G, sel) {
  let edges = 0; const seen = new Set();
  for (const id of sel.edges) { const i = G.curveOf.get(id); if (i !== undefined && !seen.has(i)) { seen.add(i); if (full(sel, G.curves[i])) edges++; } }
  return { nodes: sel.nodes.size, edges, total: sel.nodes.size + edges };
}
export function has(G, sel, target) {
  const it = itemsOf(G, target); return !!it && it.nodes.every(id => sel.nodes.has(id)) && it.edges.every(id => sel.edges.has(id));
}
export const only = (items, last = null) => make(new Set(items?.nodes || []), new Set(items?.edges || []), last);
export const add = (sel, items, last = null) => settle(sel, new Set([...sel.nodes, ...(items?.nodes || [])]), new Set([...sel.edges, ...(items?.edges || [])]), last);
export function take(sel, items) {
  const n = new Set(items?.nodes || []), e = new Set(items?.edges || []);
  return settle(sel, new Set([...sel.nodes].filter(id => !n.has(id))), new Set([...sel.edges].filter(id => !e.has(id))), sel.last);
}
export function toggle(G, sel, target) {
  const it = itemsOf(G, target); if (!it) return sel;
  return has(G, sel, target) ? take(sel, it) : add(sel, it, it.last);
}
export const same = (a, b) => a === b || (same2(a.nodes, b.nodes) && same2(a.edges, b.edges));
/** Drops what is not drawn. Half of a merged curve cannot be shown as selected, so it goes too. */
export const prune = (G, sel) => settle(sel, new Set([...sel.nodes].filter(id => nodeOk(G, id))),
  new Set([...sel.edges].filter(id => { const i = G.curveOf.get(id); return i !== undefined && !G.curveHidden[i] && full(sel, G.curves[i]); })), sel.last);

// ---------- neighbours --------------------------------------------------------------
function neighborIds(G, ids, category) {
  const out = new Set();
  for (const id of ids) {
    const i = G.index.get(id); if (i === undefined || G.hidden[i]) continue;
    for (const a of G.adj[i]) if (!G.hidden[a.to] && a.curves.some(c => !G.curveHidden[c]) && (category === undefined || category === null || G.nodes[a.to].category === category)) out.add(G.nodes[a.to].id);
  }
  return out;
}
export function grow(G, sel, target) {
  const it = itemsOf(G, target); if (!it) return sel; if (it.edges.length) return add(sel, it, it.last);
  const nodes = new Set([...sel.nodes, ...it.nodes]); return settle(sel, new Set([...nodes, ...neighborIds(G, nodes)]), sel.edges, it.last);
}
export const neighbors = (G, sel, category) => add(sel, { nodes: [...neighborIds(G, sel.nodes, category)] });
export function ends(G, sel) {
  const nodes = [];
  for (const id of sel.edges) { const c = G.curves[G.curveOf.get(id)]; if (c) for (const i of [c.a, c.b]) if (!G.hidden[i]) nodes.push(G.nodes[i].id); }
  return add(sel, { nodes }, sel.last);
}

// ---------- bulk picks --------------------------------------------------------------
const degrees = new WeakMap();
/** Relationships and hub links at each node of the document. A self-loop counts twice, as in cytoscape. */
function degreeOf(G, id) {
  let d = degrees.get(G.doc);
  if (!d) {
    degrees.set(G.doc, d = new Map()); const up = x => d.set(x, (d.get(x) || 0) + 1);
    for (const e of G.doc.raw.values()) { up(e.source); up(e.target); }
    for (const h of G.doc.hubs.values()) if (G.doc.nodes.has(h.hub)) { up(h.hub); up(h.id); }
  }
  return d.get(id) || 0;
}
export const all = G => bulk(pick(G, () => true, false));
export const addAll = (G, sel) => add(sel, { nodes: [...pick(G, () => true, false)] });
export const leaf = G => bulk(pick(G, n => degreeOf(G, n.id) === 1));
export const isolated = G => bulk(pick(G, n => degreeOf(G, n.id) === 0));
export const byCategory = (G, category) => bulk(pick(G, n => n.category === category));
export const byValue = (G, category, prop, value) => bulk(pick(G, n => n.category === category && valueText(n, prop) === value));
export function byType(G, type) {
  const edges = new Set(); G.curves.forEach((c, i) => { if (c.type === type && c.kind !== 'hub' && !G.curveHidden[i]) for (const id of c.ids) edges.add(id); });
  return bulk(new Set(), edges);
}
export const byFamily = (G, familyId, familyOf) => bulk(pick(G, n => familyOf(n.category) === familyId));
export const invert = (G, sel) => bulk(pick(G, n => !sel.nodes.has(n.id), false));

const tally = names => { const c = new Map(); for (const n of names) c.set(n, (c.get(n) || 0) + 1); return [...c].sort(byName).map(([name, count]) => ({ name, count })); };
export function facts(G) {
  return { all: pick(G, () => true).size, /* the number leaves hub groups out, as in 2D; the command takes them too */ leaf: leaf(G).nodes.size, isolated: isolated(G).nodes.size, categories: tally([...pick(G, () => true)].map(id => G.doc.nodes.get(id).category)) };
}
export function neighborFacts(G, ids) {
  const near = [...neighborIds(G, ids)]; return { total: near.length, categories: tally(near.map(id => G.nodes[G.index.get(id)].category)) };
}
export function inside(G, sel) {
  const nodes = [...sel.nodes].filter(id => G.doc.nodes.has(id)), set = new Set(nodes), edges = [];
  if (set.size) for (const e of G.doc.raw.values()) if (set.has(e.source) && set.has(e.target)) edges.push(e.id);
  return { nodes, edges };
}
export function nodesFor(G, sel, id) {
  const out = [...sel.nodes].filter(x => G.doc.nodes.has(x) || G.doc.hubs.has(x));
  return out.length ? out : id !== undefined && id !== null && nodeOk(G, id) ? [id] : [];
}

// ---------- what view.js shows ------------------------------------------------------
export function masks(G, { sel = EMPTY, hover = null, result = null, path = null } = {}) {
  const n = G.nodes.length, m = G.curves.length;
  const M = { selNodes: new Uint8Array(n), halo: new Uint8Array(n), dim: new Uint8Array(n), selCurves: new Uint8Array(m), haloCurves: new Uint8Array(m), dimCurves: new Uint8Array(m), pathCurves: new Uint8Array(m) };
  /** Drawn index of an id. A member of a collapsed group stands for its group. */
  const at = id => G.index.get(id) ?? G.index.get(G.groupOf.get(id));
  for (const id of sel.nodes) { const i = G.index.get(id); if (i !== undefined && !G.hidden[i]) M.selNodes[i] = 1; }
  G.curves.forEach((c, i) => { if (!G.curveHidden[i] && full(sel, c)) M.selCurves[i] = 1; });

  /** Marks the nodes of a set, what they link to and the links between. */
  const near = (from, nodes, curves) => {
    for (let i = 0; i < n; i++) if (from[i] && !G.hidden[i]) nodes[i] = 1;
    G.curves.forEach((c, i) => { if (!G.curveHidden[i] && (from[c.a] || from[c.b])) { curves[i] = 1; nodes[c.a] = nodes[c.b] = 1; } });
  };
  if (!isEmpty(sel)) { near(M.selNodes, M.halo, M.haloCurves); G.curves.forEach((c, i) => { if (M.selCurves[i]) { M.haloCurves[i] = 1; M.halo[c.a] = M.halo[c.b] = 1; } }); }
  else if (hover && ['node', 'badge'].includes(hover.on)) { const i = G.index.get(hover.id); if (i !== undefined && !G.hidden[i]) { const one = new Uint8Array(n); one[i] = 1; near(one, M.halo, M.haloCurves); } }

  if (result?.on === 'query' && result.query) {
    const q = result.query;
    G.nodes.forEach((d, i) => { if (!M.selNodes[i] && !(d.kind === 'group' ? d.members.some(id => q.nodes.has(id)) : q.nodes.has(d.id))) M.dim[i] = 1; });
    G.curves.forEach((c, i) => { if (c.ids.some(id => q.edges.has(id))) M.pathCurves[i] = 1; else if (!M.selCurves[i]) M.dimCurves[i] = 1; });
  } else if (result?.on === 'neighbors') {
    const roots = new Uint8Array(n), lit = new Uint8Array(n), litCurves = new Uint8Array(m); let any = false;
    for (const id of result.roots) { const i = at(id); if (i !== undefined && !G.hidden[i]) { roots[i] = 1; any = true; } }
    if (any) { // with every root removed there is nothing to focus on
      near(roots, lit, litCurves);
      for (let i = 0; i < n; i++) if (!lit[i] && !M.selNodes[i]) M.dim[i] = 1;
      for (let i = 0; i < m; i++) if (!litCurves[i] && !M.selCurves[i]) M.dimCurves[i] = 1;
    }
  }
  for (let k = 1; k < (path?.length || 0); k++) {
    const a = at(path[k - 1]), b = at(path[k]); if (a === undefined || b === undefined) continue;
    for (const x of G.adj[a]) if (x.to === b) for (const c of x.curves) if (!G.curveHidden[c]) M.pathCurves[c] = 1;
  }
  return M;
}
