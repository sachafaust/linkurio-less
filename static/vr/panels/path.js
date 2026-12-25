// Path: two slots, From and To, then the route between them, readable from top to bottom. The panel is the mode: it stands as long
// as a path is being chosen or shown, in the place of the selection panel. The route itself comes from ../path.js.
// data.path = { from, to: node or null, picking: 'from' | 'to' | null, avoid, routes, at, on: row, open, hubs, only, busy, error, asked, shown }.
// shown is the object main keeps in S.path. When main drops it (B, or a route node that went away), the panel goes too.
import { counts, hiddenCount } from '../doc.js';
import { findRoutes, hubsOf, links, routeQuery, stepsOf, straighten } from '../path.js';
import { mark, plain, sections, subline } from '../text.js';
import { T, num, plural } from './_kit.js';
import { properties, readPartial } from './selection.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), KEYS = ['arn', 'email', 'region', 'accountid', 'instancetype', 'state', 'status', 'type', 'id'], META = /^(firstseen|lastupdated|_module_|_ont_)/;
const alive = (S, p) => !!p && S.path === p.shown, other = side => (side === 'from' ? 'to' : 'from'), flat = v => (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') && String(v).trim() !== '';
let asked = 0;

const made = new WeakMap(); // the links of a graph, once
const linksOf = G => { let at = made.get(G); if (!at) made.set(G, at = links(G.doc.raw.values(), id => { const i = G.index.get(id) ?? G.index.get(G.groupOf.get(id)); return i !== undefined && !G.hidden[i] && !G.grey?.[i]; })); return at; };
const degreeOf = (G, at) => id => Math.max(G.doc.nodes.get(id)?.degree ?? 0, at.get(id)?.size ?? 0);
/** Up to two values that tell a node apart, without its caption. */
function facts(node, caption) { const out = []; for (const k of KEYS) { const v = node.props?.[k]; if (flat(v) && String(v) !== caption && !out.includes(String(v))) out.push(String(v)); if (out.length === 2) break; } return out; }
const fact = list => { for (const e of list) for (const [k, v] of Object.entries(e.props || {})) if (!META.test(k) && flat(v)) return `${k}: ${v}`; return null; };
/** The rows of a route: node, relationship, node, ... */
export function rowsOf(G, route) { const steps = stepsOf(linksOf(G), route), rows = []; route.forEach((id, k) => { rows.push({ kind: 'node', id, k }); if (steps[k]) rows.push({ kind: 'edge', id: `step/${k}`, k, ...steps[k] }); }); return rows; }

// ---------- what main draws -------------------------------------------------------------
/** The route stays bright and numbered, and so does all that came after it was found. The rest dims. Main calls it after masks(). */
function painter(route, known) {
  return (M, G) => {
    const on = new Set(route.map(id => G.index.get(id) ?? G.index.get(G.groupOf.get(id)))); M.tags = []; route.forEach((id, k) => { const i = G.index.get(id) ?? G.index.get(G.groupOf.get(id)); if (i !== undefined) M.tags[i] = k === 0 ? '1 From ·' : k === route.length - 1 ? `${k + 1} To ·` : `${k + 1} ·`; });
    const lit = i => on.has(i) || M.selNodes[i] || !known.has(G.nodes[i].id); for (let i = 0; i < G.nodes.length; i++) if (!lit(i)) M.dim[i] = 1;
    G.curves.forEach((c, k) => { if (!M.pathCurves[k] && !M.selCurves[k] && !(lit(c.a) && lit(c.b))) M.dimCurves[k] = 1; });
  };
}
/** While a slot waits: a line from the other end to what the ray points at. Main calls it each frame. */
function follower(id) { const pts = [[0, 0, 0], [0, 0, 0]]; return (view, at, ray, dist) => { const a = at(id); if (!a || !ray) return view.setStroke(null); for (let i = 0; i < 3; i++) { pts[0][i] = a[i]; pts[1][i] = ray.o[i] + ray.d[i] * dist; } view.setStroke(pts); }; }

function put(app, p, route) {
  const { S } = app, G = S.G, here = [p.from, p.to].find(n => n && S.doc.nodes.has(n.id)); app.view.setStroke?.(null);
  S.path = p.shown = route ? { from: p.from.id, route, paint: painter(route, new Set(G.nodes.map(n => n.id))) } : { from: here?.id ?? G.nodes[0]?.id, route: null, follow: p.picking && here ? follower(here.id) : null }; app.redraw();
}
const pathOf = app => (alive(app.S, app.data.path) ? app.data.path : null);
function close(app) { asked++; const p = app.data.path; if (alive(app.S, p)) app.S.path = null; app.data.path = null; app.data.pathSearch = null; app.capture(null); app.view.setStroke?.(null); app.ui.closeMenu(); app.redraw(); }
const slotOf = (app, id) => { const n = app.S.doc.nodes.get(id); return n ? { ...n } : null; };

function pick(app, p, side) {
  p.picking = side; if (!side) { app.capture(null); return; }
  app.capture(id => { if (pathOf(app) !== p || !p.picking) { app.capture(null); return false; } const n = slotOf(app, id); if (!n) { app.refuse(app.S.G.groups.some(g => g.id === id) ? 'Expand the group and choose one of its nodes' : 'Choose a single node'); return true; } fill(app, p, p.picking, n); return true; });
}
function open(app, from, to) {
  app.ui.close?.('search'); if (app.data.path) close(app); const p = app.data.path = { from, to, picking: null, avoid: true, routes: [], at: 0, on: 0, open: null, hubs: [], only: false, busy: null, error: null, asked: false, shown: null }; const s = app.ui.panel('path')?.state; if (s) { s.full.clear(); s.unfolded = false; }
  if (from && to) return find(app, p, true); pick(app, p, from ? 'to' : 'from'); put(app, p, null); return p;
}
function fill(app, p, side, node) {
  if (p[other(side)]?.id === node.id) { app.refuse('From and To are the same node'); return null; } p[side] = node; app.data.pathSearch = null; app.ui.setField?.('path', 'q', ''); app.ui.blur?.();
  if (p.from && p.to) return find(app, p, true); pick(app, p, other(side)); put(app, p, null); return null;
}
/** The canvas first, then the database when nothing was found there. */
async function find(app, p, look = false) {
  pick(app, p, null); const { S } = app, at = linksOf(S.G), r = findRoutes(at, degreeOf(S.G, at), p.from.id, p.to.id, { avoidHubs: p.avoid }); Object.assign(p, r, { at: 0, on: 0, open: null, error: null, asked: false }); show(app, p);
  if (!r.routes.length && look && S.source?.kind === 'neo4j') await database(app, p);
}
/** Fits these nodes into the view, with room for their captions beside the panels. */
function view(app, ids) { const at = app.indexes(ids); if (!at.length) return; app.ui.refresh?.(); app.space.locate(at); } // the panel stands first, so that the route goes beside it
function show(app, p) { const route = p.routes[p.at] || null; put(app, p, route); if (route) view(app, route); else app.view.setStroke?.(null); }
/** Again once the layout of what was added has ended, or the route would be somewhere else. */
async function frame(app, p) { const route = p.routes[p.at], { on } = p; for (let i = 0; i < 60 && (app.S.busy || i < 3); i++) await new Promise(r => setTimeout(r, 120)); if (route && pathOf(app) === p && p.routes[p.at] === route && p.on === on) view(app, route); }
async function database(app, p) {
  const { S } = app, mine = ++asked, live = () => mine === asked && pathOf(app) === p, had = new Set(p.routes.map(r => r.join('\n'))), b = S.budget, c = counts(S.doc); p.busy = 'Searching the database…'; p.error = null; app.touch();
  const read = query => app.api('/api/cypher', { query, limit: 5, on_screen: { nodes: c.nodes, edges: c.edges }, budget: { nodes: b.nodes, edges: b.edges, expand_limit: b.expand_limit, cypher_limit: b.cypher_limit } }, { ms: 40000 });
  const ask = async avoidHubs => { const q = routeQuery(p.from.id, p.to.id, { avoidHubs }); if (!q) throw new Error('These nodes have no id the database knows'); try { return await read(q); } catch (e) { if (!/SHORTEST|syntax|Invalid input/i.test(e.message)) throw e; return read(routeQuery(p.from.id, p.to.id, { old: true })); } };
  try {
    let r = await ask(p.avoid); if (live() && !r.edges?.length && p.avoid && !p.routes.length) r = await ask(false); if (!live()) return; p.busy = null; p.asked = true;
    const nodes = new Map((r.nodes || []).map(n => [n.id, n])), edges = (r.edges || []).filter(e => nodes.has(e.source) && nodes.has(e.target)), fresh = edges.filter(e => !S.doc.raw.has(e.id));
    if (!edges.length && r.truncation?.message) { p.error = r.truncation.message; return; }
    if (fresh.length) { const done = await app.ops.searchAdd('edge', fresh.map(e => ({ ...e, sourceNode: nodes.get(e.source), targetNode: nodes.get(e.target) }))); if (mine !== asked || app.data.path !== p) return; if (done?.ok === false) { p.error = done.message || 'The route does not fit on the canvas'; return; } }
    if (mine !== asked || app.data.path !== p) return; const at = linksOf(S.G), again = findRoutes(at, degreeOf(S.G, at), p.from.id, p.to.id, { avoidHubs: p.avoid }); Object.assign(p, again, { at: Math.max(0, again.routes.findIndex(x => !had.has(x.join('\n')))), on: 0, open: null }); show(app, p); if (fresh.length) void frame(app, p);
  } catch (e) { if (live()) p.error = e.message; } finally { if (p.busy) p.busy = null; app.touch(); }
}
async function look({ q }, app) {
  const mine = ++asked; q = q.trim(); if (!q) { app.data.pathSearch = null; return; } app.data.pathSearch = { q, items: [], busy: true }; app.touch(); let done;
  try { done = { q, items: (await app.api(`/api/search?type=node&limit=25&q=${encodeURIComponent(q)}`)).nodes || [] }; } catch (e) { done = { q, items: [], error: e.message }; } if (mine === asked) { app.data.pathSearch = done; app.touch(); }
}
/** Selects a row of the route and brings it near. The path stays. */
async function go(app, p, k, toggle = false) {
  const rows = rowsOf(app.S.G, p.routes[p.at]), r = rows[Math.max(0, Math.min(rows.length - 1, k))]; if (!r) return false; p.on = rows.indexOf(r); p.open = toggle && p.open === r.id ? null : toggle || p.open ? r.id : null;
  const id = r.kind === 'node' ? r.id : r.list[0]?.id; if (id) await app.run(cmd('goto', { id, kind: r.kind })); if (pathOf(app) !== p) return false; const around = r.kind === 'edge' ? [r.a, r.b] : p.routes[p.at].slice(Math.max(0, r.k - 1), r.k + 2); view(app, around); /* the item and what it links to: nearer, and other nodes would stand before the panel */ app.ui.reveal('path', `row/${p.on}`); app.touch(); return true;
}
const withPath = f => (a, app, ctx) => { const p = pathOf(app); return p ? f(p, a || {}, app, ctx) : app.refuse('No path is open'); };

const commands = {
  'path.from': ({ id }, app) => { const n = slotOf(app, id); if (!n) return app.refuse('Choose a single node'); void open(app, n, null); },
  /** Two ids, or the two selected nodes. */
  'path.find': ({ from, to } = {}, app) => { const ids = from && to ? [from, to] : [...app.S.sel.nodes].filter(id => app.S.doc.nodes.has(id)); if (!ids.length) { void open(app, null, null); return; } if (ids.length > 2) return app.refuse('Select two nodes'); const [a, b] = ids.map(id => slotOf(app, id)); if (!a || (ids[1] && !b)) return app.refuse('That is not on the canvas'); if (!b) { void open(app, a, null); return; } return open(app, a, b); },
  'path.end': (a, app) => close(app),
  'path.search': look,
  'path.fill': withPath((p, { node, side }, app) => { void fill(app, p, side || p.picking || 'to', node); }),
  'path.pick': withPath((p, { side }, app) => { pick(app, p, p.picking === side && p.from && p.to ? null : side); if (p.picking) { p.routes = []; put(app, p, null); } else return find(app, p); }),
  'path.clear': withPath((p, { side }, app) => { asked++; p.busy = null; p[side] = null; p.routes = []; p.error = null; pick(app, p, side); put(app, p, null); }),
  'path.swap': withPath((p, a, app) => { [p.from, p.to] = [p.to, p.from]; if (p.from && p.to) return find(app, p); if (p.from || p.to) pick(app, p, p.from ? 'to' : 'from'); put(app, p, null); }),
  'path.avoid': withPath((p, { on }, app) => { p.avoid = on; return p.from && p.to ? find(app, p) : null; }),
  /** Expand on a row: the usual rules. The path stays, and the view comes back to it after the layout. */
  'path.grow': withPath(async (p, { id }, app) => { await app.ops.expandDefault(id); if (pathOf(app) === p) await frame(app, p); }),
  'path.expand': withPath(async (p, { id }, app) => { await app.ops.expandDefault(id); if (pathOf(app) === p) return find(app, p); }),
  'path.again': withPath((p, a, app) => find(app, p)),
  'path.database': withPath((p, a, app) => database(app, p)),
  'path.route': withPath((p, { by }, app) => { const to = p.at + by; if (!p.routes[to]) return app.refuse(by < 0 ? 'First route' : 'Last route'); p.at = to; p.on = 0; p.open = null; p.hubs = p.only || !p.avoid ? hubsOf(linksOf(app.S.G), degreeOf(app.S.G, linksOf(app.S.G)), p.routes[to]) : []; show(app, p); }),
  'path.go': withPath((p, { k, toggle }, app) => go(app, p, k, toggle)),
  'path.step': withPath((p, { by }, app) => go(app, p, p.on + by)),
  'path.whole': withPath((p, a, app) => { view(app, p.routes[p.at]); }),
  'path.straighten': withPath(async (p, a, app) => { const route = p.routes[p.at], to = straighten(linksOf(app.S.G), route, app.S.doc.pos, { yaw: app.space.goal().yaw }); await app.ops.move([...to.keys()], to); view(app, route); }),
};

// ---------- the panel --------------------------------------------------------------------
function slot(l, m, p, side) {
  const n = p[side], C = l.C, y = l.y, h = n ? 4 : 3.4, on = p.picking === side; if (on) l.box(l.x, y + 0.1, l.w, h - 0.2, { r: 0.35, fill: C.tealSoft, line: C.teal });
  l.put(side === 'from' ? 'From' : 'To', l.x + 0.5, y + h / 2, { size: T.small, weight: 600, color: on ? C.teal : C.muted });
  l.within(l.x + 4.2, l.w - 4.2, () => { if (n) l.row({ id: 'slot/' + side, h, label: m.style.nodeCaption(n), sub: n.category, medal: m.style.node(n), tip: 'Press to choose another node', do: cmd('path.pick', { side }), end: [{ id: 'clear/' + side, icon: 'Close', tip: 'Clear', do: cmd('path.clear', { side }) }] }); else l.row({ id: 'slot/' + side, h, label: on ? 'Point at a node, or search' : 'Choose a node', color: C.muted, do: cmd('path.pick', { side }) }); });
}
function choose(l, m, p) {
  const s = m.data.pathSearch, find = q => cmd('path.search', { q }), q = l.value('q').trim(), taken = p[other(p.picking)]?.id; l.gap(0.4);
  l.search('q', { placeholder: 'Search by name, account, or ARN', wait: 180, change: find, enter: t => (s?.q === t.trim() && s.items.find(n => n.id !== taken) ? cmd('path.fill', { node: s.items.find(n => n.id !== taken) }) : find(t)) });
  l.scroll('choose' + q, b => {
    if (!q) { b.hint(`Press the node in the graph where the path ${p.picking === 'from' ? 'starts' : 'should lead to'}, or type its name. The database is searched as well.`); return; } if (!s || s.q !== q || s.busy) { b.empty('Searching…', { busy: true }); return; } if (s.error) { b.note(s.error, { tone: 'err' }); return; } if (!s.items.length) { b.empty('No result'); return; }
    for (const n of s.items) { const sub = subline(n.props, q); b.row({ id: 'pick/' + n.id, label: mark(m.style.nodeCaption(n), q), sub: sub.length ? sub : undefined, h: 4, medal: m.style.node(n), off: n.id === taken ? 'Already the other end' : null, do: cmd('path.fill', { node: n }) }); }
  });
}
function nodeRow(b, m, p, r, i) {
  const node = m.G.doc.nodes.get(r.id); if (!node) return; const caption = m.style.nodeCaption(node), hidden = hiddenCount(m.G.doc, r.id), open = p.open === r.id;
  b.row({ id: `row/${i}`, h: 4.2, on: p.on === i, label: `${r.k + 1} ${caption}`, bold: true, medal: m.style.node(node), sub: [node.category, ...facts(node, caption)].join(' · '), do: cmd('path.go', { k: i, toggle: true }), end: hidden > 0 ? [{ id: 'expand/' + r.id, text: `Expand ${num(hidden)}`, tip: `${plural(hidden, 'neighbor')} not on the canvas`, do: cmd('path.grow', { id: r.id }) }] : [] });
  if (open) b.indent(1.4, () => { readPartial(b, node); const rel = {}; for (const e of m.G.doc.raw.values()) if (e.source === r.id || e.target === r.id) rel[e.type || 'RELATED'] = (rel[e.type || 'RELATED'] || 0) + 1; properties(b, sections(node, { rel, showEmpty: b.state.showEmpty, query: '' }), { state: b.state, q: '', id: r.id, props: node.props, category: node.category }); });
}
function edgeRow(b, m, p, r, i) {
  const [t, ...more] = r.types; if (!t) { b.hint('This relationship is no longer on the canvas.'); return; } const C = b.C, y = b.y, n = r.list.length, sub = fact(r.list) || (more.length ? more.map(x => `${x.out ? '↓' : '↑'} ${x.type}`).join(', ') : null), h = sub ? 4 : 3; b.box(b.x + 1.4, y, 0.12, h, { r: 0, fill: C.teal });
  b.within(b.x + 3.2, b.w - 3.2, () => b.row({ id: `row/${i}`, h, on: p.on === i, label: `${t.out ? '↓' : '↑'} ${t.type}`, sub, right: n > 1 ? `× ${n}` : undefined, tip: t.out ? 'Runs along the path' : 'Runs against the path', do: cmd('path.go', { k: i, toggle: true }) }));
  if (p.open === r.id) b.indent(2, () => { for (const x of r.types) for (const e of x.list) { if (n > 1) b.heading(`${x.out ? '↓' : '↑'} ${x.type}`); properties(b, plain(e.props, { showEmpty: b.state.showEmpty, query: '' }), { state: b.state, q: '', id: e.id, props: e.props }); } });
}

export default {
  name: 'path', slot: 'left', title: 'Path', icon: 'VectorPolyline', size: [26, 39.4], show: m => alive(m.S, m.data?.path), closeWith: cmd('path.end'), state: () => ({ showEmpty: false, unfolded: false, full: new Set() }), commands,
  actions: m => [{ id: 'swap', icon: 'SwapHorizontal', tip: 'Swap From and To', off: m.data?.path?.from || m.data?.path?.to ? null : 'Nothing to swap', do: cmd('path.swap') }],
  layout(l, m) {
    const p = m.data?.path; if (!p) { l.empty('No path is open'); return; } slot(l, m, p, 'from'); slot(l, m, p, 'to'); if (p.picking) { choose(l, m, p); return; }
    const route = p.routes[p.at], cypher = m.S.source?.kind !== 'neo4j' ? 'Searching the database for a path needs a Neo4j source' : null, rest = b => { b.switch('avoid', 'Avoid hubs', p.avoid, () => cmd('path.avoid', { on: !p.avoid }), { sub: 'Not through accounts or busy nodes' }); };
    const dig = (b, tone) => b.buttons([{ id: 'database', label: 'Search the database', icon: 'DatabaseOutline', tone, off: cypher || (p.busy ? p.busy : null), do: cmd('path.database') }]);
    if (route) {
      const rows = rowsOf(m.G, route), y = l.y + 0.3, key = (id, flip, x, off, tip, run) => l.iconKey({ id, icon: 'ChevronRight', flip, off, tip, do: run }, x, y, 3); l.y = y;
      key('route/<', true, l.x - 0.6, p.at ? null : 'First route', 'Previous route', cmd('path.route', { by: -1 })); l.put(`Route ${p.at + 1} of ${p.routes.length}`, l.x + 7, y + 1.5, { size: T.label, align: 'center' }); key('route/>', false, l.x + 11.6, p.at < p.routes.length - 1 ? null : 'Last route', 'Next route', cmd('path.route', { by: 1 }));
      key('step/<', true, l.x + l.w - 10.4, p.on ? null : 'Start of the route', 'Previous on the route', cmd('path.step', { by: -1 })); l.put(`${p.on + 1} / ${rows.length}`, l.x + l.w - 5, y + 1.5, { size: T.label, align: 'center', color: l.C.muted }); key('step/>', false, l.x + l.w - 2.6, p.on < rows.length - 1 ? null : 'End of the route', 'Next on the route', cmd('path.step', { by: 1 })); l.y = y + 3.2;
      l.footer(3.3, () => l.buttons([{ id: 'whole', label: 'Whole path', do: cmd('path.whole') }, { id: 'straighten', label: 'Straighten', tip: 'Lays the route out as a line. Undo puts it back.', do: cmd('path.straighten') }], { align: 'fill' }));
      l.scroll(route.join(), b => {
        b.sideways?.push({ y: 0, h: 1e6, rank: 1, do: by => cmd('path.step', { by }) }); b.hint(plural(route.length - 1, 'relationship')); if (p.hubs.length) b.note(`${p.only ? 'Only connected' : 'Runs'} through ${p.hubs.map(id => { const n = m.G.doc.nodes.get(id); return n ? `${/account/i.test(n.category) ? 'account ' : ''}${m.style.nodeCaption(n)}` : id; }).join(', ')}`);
        rows.forEach((r, i) => (r.kind === 'node' ? nodeRow(b, m, p, r, i) : edgeRow(b, m, p, r, i))); b.gap(0.8); b.line(); if (p.busy) b.empty(p.busy, { busy: true }); if (p.error) b.note(p.error, { tone: 'err' }); if (p.asked && !p.busy) b.hint('The database was searched too.'); rest(b); dig(b, 'plain');
      }); return;
    }
    l.scroll('none', b => {
      if (p.busy) { b.empty(p.busy, { busy: true }); return; } if (p.error) b.note(p.error, { tone: 'err' });
      b.note(p.asked ? 'No path of up to 6 relationships connects these two nodes, on the canvas or in the database.' : 'No path between them on the canvas.', { tone: 'warn' }); b.hint('What you can do next:'); rest(b); dig(b, 'primary');
      for (const side of ['from', 'to']) { const n = p[side]; if (n && m.G.doc.nodes.has(n.id)) b.buttons([{ id: 'expand/' + n.id, label: `Expand ${m.style.nodeCaption(n)}`.slice(0, 26), icon: 'PlayOutline', do: cmd('path.expand', { id: n.id }) }]); }
      b.buttons([{ id: 'again', label: 'Try again', do: cmd('path.again') }]);
    });
  },
};
