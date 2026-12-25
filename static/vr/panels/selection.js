// The selection panel: one node, one relationship, a merged relationship, a group, a hub group, or a table for several items.
// Content, order and words follow renderLeftPanel() of app.js; the values come from text.js, which copies its rules.
// What only VR has: the way back and forward, the Relationships tab, and the menu on a value.
import { hiddenCount } from '../doc.js';
import { size } from '../select.js';
import { edgeShortId, mark, plain, rawText, sections, shortId, value } from '../text.js';
import { T, U, measure, num, offOf } from './_kit.js';
import { groupsOf, lookOf, tables } from './table.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), NEVER = new Set(['firstseen', 'lastupdated']);
const BROWSER = 'The headset cannot reach the Neo4j Browser. Use the Cypher button next to this one.', WIZ_NOTE = 'Wiz graph search does not report the relationship type for this edge.';
const related = t => t === 'related' || t === 'related (via unselected)';
let app = null; // set by start(): the properties of a partial node are read as soon as the panel shows it

/** The Path panel stands in this place while it is open, and shows the same properties. */
const onPath = m => !!m.data?.path && m.S.path === m.data.path.shown;

/** What is selected, as the panel needs it: { kind: 'node' | 'hub' | 'group' | 'edge' | 'many', ... } or null. */
export function subject(m) {
  const { G, sel } = m, n = size(G, sel); if (!n.total) return null; if (n.total > 1) return { kind: 'many', key: 'many', n };
  if (sel.nodes.size) { const [id] = sel.nodes, g = G.groups.find(x => x.id === id), h = G.doc.hubs.get(id), node = G.doc.nodes.get(id); return g ? { kind: 'group', key: id, id, g } : h ? { kind: 'hub', key: id, id, h } : node ? { kind: 'node', key: id, id, node } : null; }
  const c = G.curves[G.curveOf.get([...sel.edges][0])]; if (!c) return null; const list = c.ids.map(id => G.doc.raw.get(id)).filter(Boolean); return { kind: 'edge', key: c.key, id: c.ids[0], c, list, a: list[0]?.source ?? G.nodes[c.a].id, b: list[0]?.target ?? G.nodes[c.b].id };
}
const itemOf = (m, id) => m.G.doc.nodes.get(id) || m.G.doc.hubs.get(id) || m.G.nodes[m.G.index.get(id)] || null;
export const captionOf = (m, id) => { const n = itemOf(m, id); return n ? m.style.nodeCaption(n) : shortId(id); };
export const goTo = (id, kind = 'node') => cmd('goto', { id, kind });
/** Numbers of merged relationships, as edgeGroupAgg() of app.js. */
export function aggregate(list) {
  const by = new Map(); for (const e of list) for (const [k, v] of Object.entries(e.props || {})) if (typeof v === 'number' && !NEVER.has(k)) { if (!by.has(k)) by.set(k, []); by.get(k).push(v); }
  return [...by].map(([key, vs]) => { const sum = vs.reduce((a, b) => a + b, 0); return { key, n: vs.length, sum, avg: (sum / vs.length).toFixed(2), min: Math.min(...vs), max: Math.max(...vs) }; });
}
/** The relationships of a node by type and direction, most frequent first. */
export function relationsOf(doc, id) {
  const by = new Map(); for (const e of doc.raw.values()) if (e.source === id || e.target === id) { const out = e.source === id, key = `${e.type}/${out ? 'out' : 'in'}`; if (!by.has(key)) by.set(key, { key, type: e.type, out, list: [] }); by.get(key).list.push({ id: e.id, other: out ? e.target : e.source }); }
  return [...by.values()].sort((a, b) => b.list.length - a.list.length || a.key.localeCompare(b.key));
}

// ---------- values. Also used by the path panel ---------------------------------------
const pad = 0.55;
function nested(b, v) {
  for (const r of v.rows) {
    const inner = r.v.rows, w = b.put(r.k, b.x, b.y + 0.8, { size: T.small, color: b.C.muted, w: b.w * 0.45 }) + 0.6;
    if (inner) { b.y += 1.55; b.indent(0.9, () => nested(b, r.v)); } else b.within(b.x + w, b.w - w, () => b.text(r.v.text, { size: T.label, lines: 6, color: r.v.kind === 'null' ? b.C.muted : b.C.text }));
  }
  if (v.left) b.hint(`… ${num(v.left)} more (copy the value to see it all)`);
}
function valueMenu(row, raw, category) {
  const text = rawText(raw), items = [{ id: 'copy', type: 'item', label: 'Copy value', icon: 'ContentCopy', run: cmd('clip.text', { text, ok: 'Copied the value' }) }], { href } = row.value, plainValue = raw === null || typeof raw !== 'object';
  if (href) items.push({ id: 'save-link', type: 'item', label: 'Save link for later', icon: 'Link', run: cmd('link.save', { url: href, label: text }) }, { id: 'open-link', type: 'item', label: 'Open now (leaves VR)', icon: 'Web', run: cmd('inspect.leave', { url: href, label: text }) });
  if (plainValue && text.length <= 200) items.push({ id: 'search', type: 'item', label: 'Search this', icon: 'Magnify', run: cmd('search.this', { text }) });
  if (category && plainValue) {
    items.push({ id: 'select', type: 'item', label: 'Select all with this value', icon: 'Select', run: cmd('select.value', { category, prop: row.key, value: text }) }); if (typeof raw === 'number') items.push({ id: 'filter', type: 'item', label: 'Filter by this', icon: 'FilterVariant', run: cmd('filter.range', { category, prop: row.key, min: raw, max: raw }) });
    items.push({ id: 'without', type: 'item', label: 'Filter this out', icon: 'EyeOff', run: cmd('filter.value', { category, prop: row.key, value: text, shown: false }) });
  } return items;
}
/** One property: grey name, value under it, copy at the right edge. A press or A on it opens what can be done with the value. */
export function property(b, row, { props, q = '', full, id, category }) {
  const C = b.C, y = b.y, raw = props[row.key], tail = row.copy ? 3 : 0, whole = `${id}/${row.key}`, v = row.value.more && full.has(whole) ? value(row.key, raw, { full: true }) : row.value; b.y += pad / 2;
  b.within(b.x, b.w - tail - 0.3, () => {
    b.parts(mark(row.key, q), b.x, b.y + 0.75, { size: T.small, color: C.muted, w: b.w }); b.y += 1.6;
    if (v.kind === 'bool') { b.chip(v.text, b.x, b.y, { color: v.on ? C.trueBg : C.falseBg, ink: v.on ? C.trueText : C.falseText, caps: false }); b.y += 2; }
    else if (v.rows) nested(b, v);
    else { const color = v.kind === 'null' ? C.muted : v.kind === 'link' ? C.link : C.text; if (q && measure(v.text, Math.round(T.body * U)) < b.w * U) { b.parts(mark(v.text, q), b.x, b.y + 0.87, { color, w: b.w }); b.y += 2; } else b.text(v.text, { color }); }
  });
  if (row.value.more && !full.has(whole)) { b.put('Show more', b.x, b.y + 1.3, { size: T.label, weight: 500, color: C.teal }); b.zone('more/' + row.key, b.x, b.y - 0.2, 9, 3, { do: () => { full.add(whole); } }); b.y += 2.7; }
  b.y = Math.max(b.y + pad / 2, y + 3.4); const h = b.y - y; if (row.hit) b.box(b.x - 0.75, y + 0.4, 0.18, h - 0.8, { r: 0.09, fill: C.teal });
  if (row.copy) { b.glyph('ContentCopy', b.x + b.w - 1.5, y + 1.7, 1.5, C.muted); b.zone('copy/' + row.key, b.x + b.w - 3, y, 3, 3.4, { tip: 'Copy value', do: cmd('clip.text', { text: rawText(raw), ok: 'Copied the value' }) }); const items = () => valueMenu(row, raw, category); b.zone('prop/' + row.key, b.x, y, b.w - 3, h, { do: () => ({ menu: items(), title: row.key }), menu: items }); }
}
/** The sections of text.js sections() or plain(), with "Show empty properties (n)" on top. */
export function properties(b, r, { state: s, q, id, props, category, onType }) {
  if (r.empties) { b.put(`${s.showEmpty ? 'Hide' : 'Show'} empty properties (${num(r.empties)})`, b.x, b.y + 1.4, { size: T.label, color: b.C.teal, weight: 500, w: b.w }); b.zone('empty', b.x, b.y, b.w, 3, { do: () => { s.showEmpty = !s.showEmpty; } }); b.y += 3; }
  for (const sec of r.sections) {
    if (sec.folded) { b.row({ id: 'fold/' + sec.id, label: sec.title, bold: true, open: !!s.unfolded || !!q, right: num(sec.rows.length), do: () => { s.unfolded = !s.unfolded; } }); if (!s.unfolded && !q) continue; } else if (sec.title) b.heading(sec.title);
    for (const row of sec.rows) if (sec.id === 'relationships') b.row({ id: 'rel/' + row.key, label: mark(row.key, q), wrap: true, right: row.value.text, do: onType ? () => onType(row.key) : null }); else property(b, row, { props, q, full: s.full, id, category }); b.gap(0.5);
  }
  if (r.none) b.empty(r.none); else if (q && !r.sections.length) b.empty('No match');
}

/** Reads the properties of a partial node once and says how it goes. A failed read waits for Retry. */
export function readPartial(l, node) {
  if (!node.partial) return; const { id } = node, load = app?.ops.propsState(id);
  if (app && !load) queueMicrotask(() => { if (!app.ops.propsState(id)) { void app.ops.loadProps(id).then(app.touch); app.touch(); } });
  if (load?.error) l.note(`Could not read the properties: ${load.error}`, { tone: 'err', label: 'Retry', do: cmd('inspect.retry', { id }) }); else l.hint('Reading properties…');
}

// ---------- the head of the panel -----------------------------------------------------------
function head(l, title, id, whole = null) {
  const y = l.y, step = (key, by, tip, x) => l.iconKey({ id: key, icon: 'ChevronRight', flip: by < 0, tip, do: cmd('walk', { by }) }, x, y - 0.4, 3); step('back', -1, 'Walk back', l.x - 0.7); step('forward', 1, 'Walk forward', l.x + 2.3);
  if (id) { l.put(id, l.x + l.w, y + 1.1, { size: T.small, color: l.C.muted, align: 'right', w: l.w - 6.5 }); if (whole) l.zone('id', l.x + l.w - 9, y - 0.4, 9, 3, { tip: 'Copy id', do: cmd('clip.text', { text: whole, ok: 'Copied id' }) }); }
  l.y = y + 2.8; l.text(title, { size: 1.6, weight: 600, lines: 2 }); l.gap(0.2);
}
/** Chips over at most two lines, unless all were asked for. */
function chips(l, list, s, w, all = () => { s.allChips = true; }) {
  const long = c => measure(c.color && c.caps !== false ? String(c.text).toUpperCase() : String(c.text), Math.round(T.small * U), 500) / U + (c.icon ? 1.5 : 0) + 1.4; let line = 0, x = 0, n = 0;
  for (const c of list) { const cw = Math.min(w, long(c)); if (x && x + cw > w) { if (line) break; line++; x = 0; } x += cw; n++; } const cut = !s.allChips && n < list.length; if (cut && x + 3.6 > w) n = Math.max(1, n - 1); // room for +n
  l.within(l.x, w, () => l.chips(cut ? [...list.slice(0, n), { id: 'chips', text: `+${list.length - n}`, tip: list.slice(n, n + 6).map(c => c.text).join(', '), do: all }] : list));
}
/** A small coloured square that opens the styles of its category, with its icon and size. */
function swatch(l, m, y, color, icon, pct, category) {
  const x = l.x + l.w - 7, C = l.C; l.box(x, y, 2.1, 2.1, { r: 0.25, fill: color, line: C.edge }); if (icon) l.glyph(icon, x + 3.3, y + 1.05, 1.2, C.text); l.put(pct, l.x + l.w, y + 1.05, { size: T.small, align: 'right' });
  l.zone('design', x - 0.3, y - 0.5, 7.3, 3.1, { tip: 'Design', off: m.env.missing?.has('panel/design') ? 'Not in VR yet' : null, do: cmd('design.at', { category }) });
}
const find = l => { l.search('q', { placeholder: 'Search in the properties', commit: () => null }); return l.value('q').trim().toLowerCase(); };

// ---------- one of each kind ------------------------------------------------------------------
const VIEWS = {
  node(l, m, it) {
    const { node, id } = it, { doc } = m.G, s = l.state, C = l.C, st = m.style.cat(node.category), look = m.style.node(node), neo = m.S.source?.kind === 'neo4j', list = relationsOf(doc, id), hubs = [...doc.hubs.values()].filter(h => h.hub === id), links = list.reduce((a, g) => a + g.list.length, 0);
    head(l, m.style.nodeCaption(node), '#' + shortId(id), id); const y = l.y; swatch(l, m, y, look.color, look.icon, `${st.size}%`, node.category);
    chips(l, node.labels.map(t => t === node.category ? { text: t, color: st.color, icon: look.icon } : { text: t, color: C.falseBg }), s, l.w - 7.6); l.y = Math.max(l.y, y + 2.8);
    const text = `MATCH (n)-[r]-(m) WHERE elementId(n) IN ${JSON.stringify([id])}\nRETURN n, r, m LIMIT 100`;
    l.buttons([{ id: 'copy-id', label: 'Copy id', do: cmd('clip.text', { text: id, ok: 'Copied id' }) }, neo && { id: 'neo4j', label: 'In Neo4j', tip: 'Open in Neo4j', off: BROWSER }, neo && { id: 'cypher', icon: 'CodeBracesBox', tip: 'Cypher for this selection', off: m.env.missing?.has('cypher.open') ? 'Not in VR yet' : null, do: cmd('cypher.open', { text }) }, { id: 'path', icon: 'VectorPolyline', tip: 'Find path from here', do: cmd('path.from', { id }) }]);
    readPartial(l, node);
    l.tabs('tab', [{ id: 'props', label: 'Properties' }, { id: 'rel', label: `Links (${num(links)})`, tip: 'Relationships of this node' }], s.tab, t => { s.tab = t; }); const q = find(l);
    if (s.tab === 'rel') { relations(l, m, it, list, hubs, q); return; }
    const rel = {}; for (const g of list) rel[g.type || 'RELATED'] = (rel[g.type || 'RELATED'] || 0) + g.list.length;
    l.scroll(`${id}/props`, b => properties(b, sections(node, { rel, showEmpty: s.showEmpty, query: q }), { state: s, q, id, props: node.props, category: node.category, onType: t => { s.tab = 'rel'; s.shut.clear(); for (const g of list) if (g.type !== t) s.shut.add(g.key); } }));
  },
  hub(l, m, { h, id }) {
    const n = m.S.budget.expand_limit; head(l, m.style.nodeCaption(h), null); chips(l, [{ text: h.category, color: m.style.cat(h.category).color, icon: m.style.cat(h.category).icon }, ...(h.type ? [{ text: h.type, color: m.style.edge(h.type).color }] : [])], l.state, l.w); l.gap(0.4);
    l.text(`${num(h.count)} neighbors of ${captionOf(m, h.hub)} that are not on the canvas.`, { lines: 4 }); if (h.filter) l.hint(`Filter: ${h.filter}`); l.gap(0.4);
    l.buttons([{ id: 'load', label: `Load next ${n}`, tone: 'primary', do: cmd('hub.load', { id }) }, { id: 'filter', label: 'Filter members…', do: cmd('hub.filter', { id }) }]); l.row({ id: 'end/source', label: captionOf(m, h.hub), sub: 'Hub', medal: m.style.node(itemOf(m, h.hub)), do: goTo(h.hub) });
  },
  group(l, m, { g }) {
    head(l, g.caption, 'x' + num(g.count)); const st = m.style.cat(g.category); chips(l, [{ text: g.category, color: st.color, icon: st.icon }, ...(g.mixed ? [{ text: 'Mixed', color: '#9e9e9e' }] : [])], l.state, l.w);
    l.buttons([{ id: 'toggle', label: g.open ? 'Collapse group' : 'Expand group', icon: 'SelectGroup', do: cmd('group.toggle', { id: g.id }) }]); const q = find(l), low = q.trim();
    const all = g.members.map(id => ({ id, n: m.G.doc.nodes.get(id), name: captionOf(m, id) })).filter(x => !low || `${x.name}\n${x.n?.category}`.toLowerCase().includes(low));
    l.scroll(g.id + q, b => { b.list(all, 4, x => b.row({ id: 'member/' + x.id, label: mark(x.name, q), sub: x.n?.category, medal: x.n && m.style.node(x.n), do: goTo(x.id) })); if (!all.length) b.empty('No match'); });
  },
  edge(l, m, it) {
    const { c, list } = it, many = c.ids.length > 1, one = list[0], short = one && !many ? edgeShortId(one) : null, hub = c.kind === 'hub', color = m.style.edge(c.type).color, s = l.state, wiz = m.S.source?.kind === 'graphql' && related(c.type);
    head(l, c.type + (many ? ` (${num(c.ids.length)})` : ''), many || hub ? 'group' : short != null ? '#' + short : null, one?.id); const y = l.y; chips(l, [{ text: c.type, color }], s, l.w - 3); l.box(l.x + l.w - 2.1, y, 2.1, 2.1, { r: 0.25, fill: color, line: l.C.edge });
    for (const [label, id] of [['source', it.a], ['target', it.b]]) { const n = itemOf(m, id); l.put(label, l.x, l.y + 0.75, { size: T.small, color: l.C.muted }); l.y += 1.4; l.row({ id: 'end/' + label, label: captionOf(m, id), color: l.C.link, sub: n?.category, medal: n && m.style.node(n), tip: 'Go to this node', do: goTo(id) }); }
    if (m.G.doc.edgeGroups.has(c.type)) l.buttons([{ id: 'ungroup', label: 'Ungroup these edges', icon: 'VectorLink', do: cmd('edgegroup', { type: c.type, on: false }) }]);
    if (many) {
      l.scroll(it.key, b => {
        b.heading(`${num(list.length)} grouped edges`); const rows = aggregate(list); if (!rows.length) b.hint('No numeric properties to aggregate.');
        for (const r of rows) { b.put(`${r.key} (${r.n})`, b.x, b.y + 1, { weight: 500, w: b.w }); const w = b.w / 4; [['Sum', r.sum], ['Avg', r.avg], ['Min', r.min], ['Max', r.max]].forEach(([k, v], i) => { b.put(k, b.x + i * w, b.y + 2.6, { size: T.small, color: b.C.muted }); b.put(String(v), b.x + i * w, b.y + 4.1, { w: w - 0.4 }); }); b.y += 5.4; b.line(); }
      }); return;
    }
    if (wiz) l.note(WIZ_NOTE); if (hub) { l.hint('This line stands for neighbors that are not on the canvas.'); return; } const q = find(l);
    l.scroll(it.key, b => properties(b, plain(one.props, { showEmpty: s.showEmpty, query: q }), { state: s, q, id: one.id, props: one.props }));
  },
  many(l, m) {
    const all = groupsOf(m), s = l.state, nodes = all.filter(g => g.node).reduce((a, g) => a + g.rows.length, 0), edges = all.filter(g => !g.node).reduce((a, g) => a + g.rows.length, 0), groups = [...m.sel.nodes].map(id => m.G.groups.find(g => g.id === id)).filter(Boolean);
    head(l, 'Selection Information', null); const y = 1.2; l.glyph('CircleMultipleOutline', l.x + 7.4, y + 1.1, 1.7, l.C.muted); l.put(`${num(nodes)} NODES${edges ? ` · ${num(edges)} EDGES` : ''}`, l.x + 8.8, y + 1.1, { size: T.small, color: l.C.muted, w: l.w - 8.8 });
    chips(l, all.map(g => ({ id: 'jump/' + g.key, text: g.name, color: lookOf(m, g).color, icon: lookOf(m, g).icon, tip: 'Go to this table', do: cmd('inspect.jump', { key: g.key }) })), s, l.w, () => ({ menu: all.map(g => ({ id: 'jump/' + g.key, type: 'item', label: g.name, right: num(g.rows.length), run: cmd('inspect.jump', { key: g.key }) })), title: 'Go to', filter: all.length > 12 })); const two = [...m.sel.nodes].filter(id => m.G.doc.nodes.has(id)); if (two.length === 2 && m.sel.nodes.size === 2) l.buttons([{ id: 'path', label: 'Find path', icon: 'VectorPolyline', tone: 'primary', do: cmd('path.find', { from: two[0], to: two[1] }) }]); const q = find(l), first = [...m.sel.nodes, ...m.sel.edges][0];
    l.scroll(`many/${first}/${nodes}/${edges}/${q}`, b => { for (const g of groups) b.row({ id: 'group/' + g.id, label: g.caption, sub: g.category, icon: 'SelectGroup', count: g.count, do: goTo(g.id) }); if (all.length || !groups.length) tables(b, m, all, q, s.marks); });
  },
};
/** The other ends of a node's relationships, to walk along. Long lists lay out only what is near the window. */
function relations(l, m, it, list, hubs, q) {
  const s = l.state, hidden = hiddenCount(m.G.doc, it.id), rows = []; for (const g of list) {
    const items = g.list.map(x => ({ ...x, name: captionOf(m, x.other), category: itemOf(m, x.other)?.category || '' })).filter(x => !q || `${g.type}\n${x.name}\n${x.category}`.toLowerCase().includes(q)); if (!items.length) continue; const open = !s.shut.has(g.key) || !!q; rows.push({ g, n: items.length, open, h: 3.2 }); if (open) for (const x of items) rows.push({ g, x, h: 4 });
  }
  if (hidden > 0) l.footer(3.2, () => l.buttons([{ id: 'expand', label: `Expand (${num(hidden)} hidden)`, icon: 'ArrowExpandAll', do: cmd('expand.default', { id: it.id }) }], { align: 'fill' }));
  l.scroll(`${it.id}/rel`, b => {
    for (const h of hubs) b.row({ id: 'hub/' + h.id, label: m.style.nodeCaption(h), sub: 'Not on the canvas', icon: 'CircleMultipleOutline', do: goTo(h.id), end: [{ id: 'load/' + h.id, icon: 'PlayOutline', tip: `Load next ${m.S.budget.expand_limit}`, do: cmd('hub.load', { id: h.id }) }] });
    for (const r of rows) {
      if (b.view && (b.y + r.h < b.view.top || b.y > b.view.bottom)) { b.y += r.h; b.virtual = true; continue; } const { g, x } = r;
      if (!x) b.row({ id: 'type/' + g.key, label: mark(g.type, q), bold: true, wrap: true, open: r.open, right: `${g.out ? 'out' : 'in'} ${num(r.n)}`, do: () => { if (!s.shut.delete(g.key)) s.shut.add(g.key); } });
      else { const n = itemOf(m, x.other); b.row({ id: 'to/' + x.id, label: mark(x.name, q), sub: x.category, icon: g.out ? 'ArrowRight' : 'ArrowLeft', color: b.C.muted, medal: n && m.style.node(n), do: goTo(x.other), end: [{ id: 'link/' + x.id, icon: 'VectorLink', tip: 'Show this relationship', do: goTo(x.id, 'edge') }] }); }
    }
    if (!rows.length && !hubs.length) b.empty(q ? 'No match' : hidden ? 'None on the canvas. Expand loads them.' : 'No relationships');
  });
}

const selection = {
  name: 'selection', slot: 'left', size: [28, 40], closeWith: cmd('pref', { key: 'selPanel', value: 'closed' }), show: m => m.S.prefs?.selPanel !== 'closed' && m.S.phase !== 'boot' && !onPath(m) && !!subject(m),
  state: () => ({ tab: 'props', showEmpty: false, unfolded: false, allChips: false, full: new Set(), shut: new Set(), marks: new Map(), seen: null }),
  start(a) { app = a; },
  commands: {
    'clip.text'({ text, ok }, a) { a.store.setText(text); try { navigator.clipboard?.writeText(text).catch(() => {}); } catch { /* the text is still on the Paste key */ } a.say(ok || 'Copied'); },
    'inspect.pulse'({ ids }, a) { a.view.pulse(a.indexes(ids)); },
    'inspect.retry'({ id }, a) { const done = a.ops.retryProps(id); a.touch(); return done.then(a.touch); },
    'inspect.jump'({ key }, a) { const p = a.ui.panel('selection'), y = p?.state.marks.get(key); if (y === undefined) return false; p.scrollBy(y * U - p.window.scroll); a.touch(); },
    /** The rows of Expand beside the button: "Counting…" first, then all neighbours and each category. */
    'inspect.expand'({ ids, item }, a, ctx) { a.ui.openMenu({ items: [item], at: ctx.at }); const p = a.ui.panel('menu'); a.ui.handle({ type: 'tap', hit: { on: 'panel', panel: 'menu', control: item.id, dist: 0 }, src: ctx.src, kind: ctx.kind, count: 1 }); return !!p; },
    /** A web page needs the browser: the link is kept and the session ends, so that it stands on the page outside. */
    async 'inspect.leave'({ url, label }, a) { const r = a.store.addLink(url, label); if (!r.ok) return a.refuse(r.message); if (a.data.kind === 'mouse') { const w = window.open(url, '_blank', 'noopener'); if (!w) a.say('The link is on the list at the right.'); return true; } return a.run({ cmd: 'exit' }); },
  },
  layout(l, m) {
    const it = subject(m); if (!it) return; const s = l.state; if (s.seen !== it.key) { s.seen = it.key; s.allChips = false; s.full.clear(); s.shut.clear(); }
    const side = 3.6, x = l.x + l.w - side + 0.9; l.box(x - 0.35, 1.2, 0.05, l.ph - 2.4, { r: 0, fill: l.C.line }); let y = 0.9;
    for (const i of m.strip) {
      const act = i.id === 'expand' ? cmd('inspect.expand', { ids: i.sub?.ids, item: { ...i, type: 'item', disabled: false } }) : Array.isArray(i.sub) ? () => ({ menu: i.sub }) : i.run;
      l.iconKey({ id: i.id, icon: i.icon, tip: i.label, off: offOf(i), do: act, size: 2 }, x, y, 3.3); y += 3.3; if (i.id === 'close') { l.box(x + 0.4, y + 0.25, 2.5, 0.05, { r: 0, fill: l.C.line }); y += 0.5; }
    }
    l.within(l.x, l.w - side, () => VIEWS[it.kind](l, m, it)); l.zone('title', 0, 0, l.pw - side - 1, 3.6, { move: true });
  },
};
/** What is left of a closed panel while something is selected. */
const tab = {
  name: 'selection-tab', slot: 'left', size: [3.7, 7], pad: 0.3, close: false, at: { az: -39 }, show: m => m.S.prefs?.selPanel === 'closed' && m.S.phase !== 'boot' && !onPath(m) && !!subject(m),
  layout(l) { l.iconKey({ id: 'open', icon: 'ChevronRight', tip: 'Open selection panel', size: 2.4, do: cmd('pref', { key: 'selPanel', value: 'auto' }) }, 0.3, 0.3, 3.1, 6.4); },
};
export default [selection, tab];
