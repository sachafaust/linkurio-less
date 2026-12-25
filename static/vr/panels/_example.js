// A complete panel, for people who write one. Open it with /vr-panels.html?panel=_example
// It is a small Filters panel: tabs, a search, groups that open, switches, a histogram, a list box, pulled rows, a footer.
import { facets, filterChips, histogram, propsOf } from '../doc.js';
import { mark } from '../text.js';
import { gate, num, plural } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args });

export default {
  name: '_example', slot: 'tool', title: 'Example', icon: 'FilterVariant', size: [24, 40],

  // Kept while the page is open: which tab, what is open. Not the graph: that comes in m on every layout.
  state: () => ({ tab: 'nodes', open: new Set(), order: 'name' }),

  // Extra buttons left of the ×.
  actions: m => [{ id: 'reset', icon: 'Refresh', tip: 'Reset filters', off: filterChips(m.G.doc).length ? null : 'No filter is active', do: cmd('filter.reset') }],

  layout(l, m) {
    const s = l.state, doc = m.G.doc, { categories, types } = facets(doc), applied = filterChips(doc);

    // A function changes what the panel remembers. The panel is laid out again after it.
    l.tabs('tab', [{ id: 'nodes', label: 'Nodes', icon: 'CircleMultipleOutline' }, { id: 'edges', label: 'Edges', icon: 'VectorPolyline' }], s.tab, id => { s.tab = id; });

    // The text lives in the panel system. value() reads it.
    l.search('q', { placeholder: 'Search in this list' });
    const q = l.value('q').trim().toLowerCase();

    // The footer has to come before scroll(), which takes the rest of the height.
    l.footer(3.2, () => l.buttons([
      { id: 'save', label: 'Save', icon: 'ContentSave', off: gate(m, 'saveQuery'), do: cmd('query.edit') }, // off = the reason, shown as a tooltip
      { id: 'layout', label: 'Run layout', tone: 'primary', do: cmd('layout.run') },
    ], { align: 'right' }));

    l.scroll(s.tab, b => {
      if (applied.length) {
        b.heading(`Applied Filters (${applied.length})`, { right: 'Reset filters', do: cmd('filter.reset') });
        b.chips(applied.map(c => ({ id: 'applied/' + c.text, text: c.text, clear: c.clear }))); // a Command can be passed as it is
      }
      if (s.tab === 'edges') {
        for (const t of types.filter(x => x.name.toLowerCase().includes(q))) b.row({ id: 'type/' + t.name, label: mark(t.name, q), wrap: true, line: m.style.edge(t.name).color, right: num(t.count), end: [{ id: 'show/' + t.name, switch: t.shown, do: cmd('filter.type', { name: t.name, shown: !t.shown }) }] });
        return;
      }
      b.select('order', { label: 'Order', value: s.order, options: [{ id: 'name', label: 'By name' }, { id: 'count', label: 'By count' }], pick: id => { s.order = id; } });
      const list = categories.filter(c => c.name.toLowerCase().includes(q)).sort((x, y) => s.order === 'count' ? y.count - x.count : 0);
      if (!list.length) b.empty('No match');
      for (const c of list) {
        const open = s.open.has(c.name), look = m.style.cat(c.name);
        b.row({
          id: 'cat/' + c.name, label: mark(c.name, q), caps: true, wrap: true, open, swatch: look.color, right: num(c.count), do: () => { if (!s.open.delete(c.name)) s.open.add(c.name); },
          end: [{ id: 'select/' + c.name, icon: 'SelectionDrag', tip: 'Select all', do: cmd('select.category', { name: c.name }) }, { id: 'show/' + c.name, switch: c.shown, do: cmd('filter.category', { name: c.name, shown: !c.shown }) }],
          pull: { kind: 'category', name: c.name }, // pulled 6 cm toward the wearer, the row leaves the panel: main gets this in pulled()
        });
        if (open) b.indent(1.6, () => {
          b.hint(plural(c.count, 'node') + ' on the canvas');
          for (const { prop, type } of propsOf(doc, c.name).filter(p => p.type === 'num').slice(0, 2)) {
            const h = histogram(doc, c.name, prop), now = doc.filters.nums.get(c.name)?.get(prop); if (!h || h.min === h.max) continue;
            b.heading(prop, { size: 1.32, right: type }).range('range/' + c.name + '/' + prop, { bins: h.bins, min: h.min, max: h.max, lo: now?.min ?? null, hi: now?.max ?? null, pick: r => cmd('filter.range', { category: c.name, prop, ...r }) });
          }
        });
      }
    });
  },
};
