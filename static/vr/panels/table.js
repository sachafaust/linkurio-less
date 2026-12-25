// What several selected items look like: one table for each category and each relationship type (multiTable of app.js).
// tables() draws them into the selection panel. The dialog "table" shows one of them with more columns.
import { edgeShortId, fmt, shortId } from '../text.js';
import { num } from './_kit.js';

const PER = 10, COLUMNS = 8, SKIP = new Set(['firstseen', 'lastupdated']), cmd = (name, args) => ({ cmd: name, args });
const kept = new WeakMap(); // the groups of a selection, so that a press on a table does not sort 600 nodes again

/** [{ key: 'n:AWSRole' | 'e:RESOURCE', node, name, columns, rows: [{ id, ids, cells, text }] }], nodes first. ids = the nodes a press shows. */
export function groupsOf(m) {
  const had = kept.get(m.sel); if (had && had.doc === m.G.doc && had.version === m.style.version) return had.list;
  const { doc } = m.G, at = new Map(), put = (key, row, props) => { let g = at.get(key); if (!g) at.set(key, g = { key, node: key[0] === 'n', name: key.slice(2), rows: [], freq: new Map() }); for (const p of Object.keys(props)) if (!SKIP.has(p)) g.freq.set(p, (g.freq.get(p) || 0) + 1); g.rows.push({ ...row, props }); };
  for (const id of m.sel.nodes) { const n = doc.nodes.get(id) || doc.hubs.get(id); if (n) put('n:' + n.category, { id, ids: [id], sid: shortId(id), cap: m.style.nodeCaption(n) }, n.props || {}); }
  for (const id of m.sel.edges) { const e = doc.raw.get(id); if (e) put('e:' + e.type, { id, ids: [e.source, e.target], sid: edgeShortId(e) ?? '', cap: e.type }, e.props || {}); }
  const list = [...at.values()].map(({ freq, rows, ...g }) => {
    const cols = [...freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, COLUMNS).map(([p]) => p);
    return { ...g, columns: [{ key: '@', label: g.node ? 'Node Caption' : 'Type' }, { key: '#', label: g.node ? 'Node ID' : 'Edge ID' }, ...cols.map(p => ({ key: 'p:' + p, label: p }))], rows: rows.map(r => { const cells = { '@': r.cap, '#': r.sid }; for (const p of cols) cells['p:' + p] = fmt(r.props[p]); return { id: r.id, ids: r.ids, cells, text: Object.values(cells).join('\n').toLowerCase() }; }) };
  });
  kept.set(m.sel, { doc: m.G.doc, version: m.style.version, list }); return list;
}
export const lookOf = (m, g) => g.node ? m.style.cat(g.name) : { color: m.style.edge(g.name).color, icon: null };
const target = (m, g, r) => g.node ? { on: 'node', id: r.id } : { on: 'link', id: m.G.curves[m.G.curveOf.get(r.id)]?.key, ids: [r.id] };
const rowMenu = (m, g, r) => [
  { id: 'only', type: 'item', label: 'Select only this', icon: 'Select', run: cmd('goto', { id: r.id, kind: g.node ? 'node' : 'edge' }) }, { id: 'centre', type: 'item', label: 'Bring to the centre', icon: 'CrosshairsGps', run: cmd('centre', { ids: r.ids }) },
  { id: 'drop', type: 'item', label: 'Take out of the selection', icon: 'MinusCircleOutline', run: cmd('select.toggle', { target: target(m, g, r) }) },
];
/** One press shows where it is, a second one brings it to the middle, as in 2D. */
export const press = (g, r, e) => e.count >= 2 ? cmd('centre', { ids: r.ids }) : cmd('inspect.pulse', { ids: r.ids });

/** Every table under each other. Those far from the window only take their room. marks: key -> where it begins, for the chips. */
export function tables(b, m, groups, q, marks, width = 7) {
  const low = q.trim().toLowerCase(); let any = false; marks.clear();
  for (const g of groups) {
    const n = low ? g.rows.reduce((k, r) => k + r.text.includes(low), 0) : g.rows.length; if (!n) continue; any = true; marks.set(g.key, b.y);
    const s = b.state[g.key], pages = Math.ceil(n / PER), page = Math.min(s?.page || 0, pages - 1), fits = Math.max(1, Math.floor(b.w / width) - 1), h = 3.1 + 3 * (Math.min(PER, n - page * PER) + 1) + 0.3 + (pages > 1 || g.columns.length - 1 > fits ? 3.2 : 0) + 0.4;
    if (b.view && (b.y + h < b.view.top || b.y > b.view.bottom)) { b.y += h; b.virtual = true; continue; }
    const look = lookOf(m, g), y = b.y, w = b.chip(g.name, b.x, y + 0.6, { color: look.color, icon: look.icon, max: b.w - 9 }); b.put(`(${num(g.rows.length)})`, b.x + w + 0.6, y + 1.5);
    b.iconKey({ id: 'wide/' + g.key, icon: 'ArrowExpand', tip: 'Show more columns', color: b.C.muted, do: cmd('dialog', { name: 'table', args: { key: g.key } }) }, b.x + b.w - 3, y, 3); b.y = y + 3.1;
    b.table(g.key, { columns: g.columns, rows: g.rows, q, per: PER, width, press: (r, e) => press(g, r, e), menu: r => rowMenu(m, g, r) });
  }
  if (!any) b.empty(low ? 'No match' : 'Nothing to list'); return b;
}

export default {
  name: 'table', slot: 'dialog', icon: 'Table', size: [46, 38], title: (m, a) => { const g = groupsOf(m).find(x => x.key === a.key); return g ? `${g.name} (${num(g.rows.length)})` : 'Table'; }, state: () => ({}),
  layout(l, m) {
    const g = groupsOf(m).find(x => x.key === l.args.key); if (!g) { l.empty('Nothing selected'); return; }
    l.search('q', { placeholder: 'Search in the properties', commit: () => null }); const q = l.value('q');
    l.scroll('table' + q, b => { b.table('wide', { columns: g.columns, rows: g.rows, q, per: PER, width: 8.6, press: r => [{ close: true }, cmd('goto', { id: r.id, kind: g.node ? 'node' : 'edge' })] }); b.hint('Press a row to select it alone and go to it.'); });
  },
};
