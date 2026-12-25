// Filters: categories, property values, number ranges and relationship types that are greyed out on the canvas.
// Content, order and words follow panelFilters() in app.js. "Hide filtered items" and "Remove filtered" are extras of VR.
import { facets, filterChips, greyItems, histogram, propsOf, valuesOf } from '../doc.js';
import { num } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), flip = (set, k) => { if (!set.delete(k)) set.add(k); };
const BADGE = { str: 'Abc', num: '1₂₃', bool: 'T/F' }, KINDS = [{ id: 'nodes', label: 'Nodes', icon: 'CircleMultipleOutline' }, { id: 'edges', label: 'Edges', icon: 'VectorPolyline' }];

/** The histogram with its two handles, the numbers under it, and how many nodes have one. */
function numbers(b, m, category, prop) {
  const doc = m.G.doc, h = histogram(doc, category, prop); if (!h) return b.hint('No numbers in the visualization');
  const now = doc.filters.nums.get(category)?.get(prop);
  b.range(`range/${category}/${prop}`, { bins: h.bins, min: h.min, max: h.max, lo: now?.min ?? null, hi: now?.max ?? null, pick: r => cmd('filter.range', { category, prop, ...r }) });
  b.hint(`${num(h.valid)} valid · ${num(h.invalid)} missing/invalid`);
}
function values(b, m, category, prop) {
  for (const v of valuesOf(m.G.doc, category, prop)) {
    const args = { category, prop, value: v.value }, key = `${category}/${prop}/${v.value}`;
    b.row({ label: v.missing ? 'Missing values' : v.value || '(empty)', color: v.missing || !v.value ? b.C.muted : undefined, wrap: true, right: num(v.count), end: [
      { id: 'select/' + key, icon: 'SelectionDrag', tip: 'Select', do: cmd('select.value', args) }, { id: 'show/' + key, switch: v.shown, do: cmd('filter.value', { ...args, shown: !v.shown }) }] });
  }
}

export default {
  name: 'filters', slot: 'tool', title: 'Filters', size: [24, 40],
  state: () => ({ tab: 'nodes', open: new Set() }),
  layout(l, m) {
    const s = l.state, doc = m.G.doc, { categories, types } = facets(doc), applied = filterChips(doc), hide = !!m.S.prefs?.hideFiltered, grey = greyItems(doc);
    l.tabs('tab', KINDS, s.tab, id => { s.tab = id; });
    l.footer(3.2, () => l.buttons([
      { id: 'remove-filtered', label: 'Remove filtered', icon: 'MinusCircleOutline', off: grey.nodes.length || grey.edges.length ? null : 'Nothing is filtered', do: cmd('remove.filtered') },
      { id: 'help', label: 'Help', icon: 'HelpCircleOutline', do: { cmd: 'help' } },
    ], { align: 'right' }));
    l.scroll(s.tab, b => {
      b.hint('Disable categories or property values below to hide them from the graph.');
      if (applied.length) {
        b.heading(`Applied Filters (${applied.length})`, { size: 1.32, right: 'RESET FILTERS', id: 'reset', do: cmd('filter.reset') });
        b.chips(applied.map((c, i) => ({ id: 'applied/' + i, text: c.text, clear: c.clear, tip: c.text })));
      }
      if (applied.length || hide) b.switch('hide', 'Hide filtered items', hide, on => cmd('pref', { key: 'hideFiltered', value: on }));
      if (s.tab === 'edges') {
        for (const t of types) b.row({ label: t.name, wrap: true, right: num(t.count), end: [{ id: 'select/' + t.name, icon: 'SelectionDrag', tip: 'Select all', do: cmd('select.type', { name: t.name }) }, { id: 'show/' + t.name, switch: t.shown, do: cmd('filter.type', { name: t.name, shown: !t.shown }) }] });
        if (!types.length) b.empty('No edges in the visualization.'); return;
      }
      for (const c of categories) {
        const open = s.open.has(c.name);
        b.row({ id: 'cat/' + c.name, label: c.name, caps: true, wrap: true, open, right: num(c.count), do: () => flip(s.open, c.name), end: [
          { id: 'select/' + c.name, icon: 'SelectionDrag', tip: 'Select all', do: cmd('select.category', { name: c.name }) }, { id: 'show/' + c.name, switch: c.shown, do: cmd('filter.category', { name: c.name, shown: !c.shown }) }] });
        if (open) b.indent(1.4, () => {
          for (const { prop, type } of propsOf(doc, c.name)) {
            const key = `${c.name}/${prop}`, on = s.open.has(key); b.row({ id: 'prop/' + key, label: prop, wrap: true, open: on, right: BADGE[type], do: () => flip(s.open, key) });
            if (on) b.indent(1.4, () => (type === 'num' ? numbers : values)(b, m, c.name, prop));
          }
        });
      }
      if (!categories.length) b.empty('No nodes in the visualization.');
    });
  },
};
