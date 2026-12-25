// Advanced search (openAdvancedSearch of app.js): text, category, property and value, 20 results a page, added one by one or all.
import { mark, snippet } from '../text.js';
import { num } from './_kit.js';

const PAGE = 20, KINDS = [{ id: 'node', label: 'Nodes' }, { id: 'edge', label: 'Edges' }], any = label => ({ id: '', label }), byName = o => Object.keys(o || {}).sort(); let asked = 0;
const ready = a => !!(a.q.trim() || a.category || (a.prop && a.value.trim()));

async function find(a, app) {
  const mine = ++asked, { data } = app; if (!ready(a)) { data.adv = null; app.touch(); return; } data.adv = { ...a, items: [], total: null, busy: true }; app.touch(); let done;
  try { const r = await app.api('/api/search?' + new URLSearchParams({ q: a.q, type: a.kind, limit: PAGE, offset: a.offset, category: a.category, prop: a.prop, value: a.value, fuzzy: a.fuzzy ? '1' : '0' })); done = { ...a, items: (a.kind === 'node' ? r.nodes : r.edges) || [], total: r.total ?? null, busy: false }; } catch (e) { done = { ...a, items: [], total: null, busy: false, error: e.message }; }
  if (mine === asked) { data.adv = done; app.touch(); }
}

export default {
  name: 'advsearch', slot: 'dialog', title: 'Advanced search', icon: 'Magnify', size: [44, 38], state: a => ({ kind: a?.kind || 'node', category: '', prop: '', fuzzy: false, offset: 0, picked: new Set() }),
  commands: {
    'adv.find': find,
    'search.advanced'({ q = '', kind = 'node' }, app) { app.ui.blur(); app.ui.close('search'); app.data.adv = null; void app.ui.ask('advsearch', { q, kind }).then(() => { if (!app.ui.isOpen('advsearch')) asked++; app.touch(); }); /* a late answer finds nobody */ return find({ q, kind, category: '', prop: '', value: '', fuzzy: false, offset: 0 }, app); },
  },
  layout(l, m) {
    const s = l.state, { schema } = m.S, wiz = m.S.source?.kind === 'graphql', listed = wiz && Array.isArray(schema?.entities) && schema.entities.length ? [...schema.entities].sort() : null, filters = wiz && Array.isArray(schema?.filters) && schema.filters.length ? [...schema.filters].sort() : null, open = wiz && schema?.filter_mode === 'open', node = s.kind === 'node';
    const ask = (offset = 0) => { s.offset = offset; s.picked.clear(); return { cmd: 'adv.find', args: { q: l.value('q'), kind: s.kind, category: s.category, prop: (open ? l.value('prop') : s.prop).trim(), value: l.value('value'), fuzzy: s.fuzzy, offset } }; }, again = () => ask();
    const d = m.data.adv, items = d?.items || [], names = node ? listed || byName(schema?.categories) : byName(schema?.types), props = filters || (s.category && node ? byName(schema?.categories?.[s.category]?.props) : []);
    const text = k => (k || l).search('q', { placeholder: 'Search text', value: l.args.q || '', wait: 250, change: again, enter: again, commit: () => null }), kinds = k => (k || l).segment('kind', KINDS, s.kind, id => { s.kind = id; s.category = s.prop = ''; return ask(); });
    if (wiz) text(); else l.columns([2, 1], [text, kinds]);
    l.columns(wiz ? [1, 1, 1] : [5, 5, 5, 3], [
      k => (k || l).select('category', { value: s.category, options: [any(node ? listed ? 'Any entity type' : 'Any category' : 'Any type'), ...names.map(c => ({ id: c, label: c }))], pick: c => { s.category = c; if (!filters) s.prop = ''; return ask(); } }),
      k => open ? (k || l).field('prop', { placeholder: 'property, e.g. nativeType', wait: 250, change: again, commit: () => null }) : (k || l).select('prop', { value: s.prop, options: [any('Property…'), ...props.map(p => ({ id: p, label: p }))], off: props.length ? null : node ? 'Choose a category first' : 'Only nodes can be searched by property', pick: p => { s.prop = p; return ask(); } }),
      k => (k || l).field('value', { placeholder: wiz ? 'exact value (true/false for flags)' : 'exact value', wait: 250, change: again, enter: again, commit: () => null }),
      ...(wiz ? [] : [k => (k || l).check('fuzzy', 'fuzzy', s.fuzzy, on => { s.fuzzy = on; return ask(); }, { tip: 'Uses the full-text index if configured' })]),
    ]);
    if (wiz && schema?.name_search === 'inventory') l.hint('A name with no entity type uses the Wiz resource search. Choose an entity type to combine a name and a property.');
    const page = s.offset / PAGE + 1, last = items.length < PAGE || (d?.total != null && s.offset + PAGE >= d.total), add = list => [{ close: true }, { cmd: 'search.addMany', args: { kind: s.kind, items: list } }], none = d?.busy ? 'Searching…' : 'No result';
    l.footer(3.4, () => {
      if (d && !d.busy && !d.error) l.put(d.total != null ? `${num(d.total)} result${d.total === 1 ? '' : 's'} · page ${page}` : `page ${page}`, l.x, l.y + 1.6, { color: l.C.muted, w: 13 });
      l.buttons([{ id: 'previous', icon: 'ArrowLeft', tip: 'Previous page', off: s.offset ? null : 'First page', do: () => ask(s.offset - PAGE) }, { id: 'next', icon: 'ArrowRight', tip: 'Next page', off: last ? 'Last page' : null, do: () => ask(s.offset + PAGE) }, { id: 'add', label: 'Add selected', off: s.picked.size ? null : 'Nothing selected', do: () => add(items.filter(n => s.picked.has(n.id))) }, { id: 'all', label: 'Add all', tone: 'primary', tip: 'Adds this page', off: items.length ? null : none, do: () => add(items) }], { align: 'right' });
    });
    l.scroll(d ? `${d.q}/${d.kind}/${d.category}/${d.prop}/${d.value}/${d.offset}` : 'none', b => {
      if (!d) { b.empty('Type a name, or choose an entity type.'); return; } if (d.busy) { b.empty('Searching…', { busy: true }); return; } if (d.error) { b.note(d.error, { tone: 'err', label: 'Retry', do: () => ask(s.offset) }); return; }
      if (!items.length) { b.empty(open && d.prop ? 'No result. Wiz does not check property names, so a misspelt key returns nothing.' : 'No result'); return; }
      for (const n of items) { const sub = snippet(n.props, d.q).flatMap((x, i) => [{ t: `${i ? ' | ' : ''}${x.k}: ` }, ...x.parts]); b.row({ id: 'r/' + n.id, check: s.picked.has(n.id), label: mark(node ? m.style.nodeCaption(n) : n.type, d.q), sub: sub.length ? sub : undefined, h: 4, medal: node ? m.style.node(n) : undefined, line: node ? undefined : m.style.edge(n.type).color, right: node ? n.category : undefined, do: () => { if (!s.picked.delete(n.id)) s.picked.add(n.id); } }); }
    });
  },
};
