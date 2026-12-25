// The dialogs of expanding: Selective expand, Open a hub group, Canvas is full, Canvas budget. ops.js opens the first three with ask().
import { num } from './_kit.js';

const cats = s => Object.entries(s?.combos || {}).sort((a, b) => s.categories[b[0]] - s.categories[a[0]]);
const ORDERS = [{ id: 'neighbors', label: 'neighbors' }, { id: 'most', label: 'most connected neighbors' }, { id: 'least', label: 'least connected neighbors' }];
const ONE = 'A relationship type can be chosen for one category at a time';

export const selective = {
  name: 'selective-expand', slot: 'dialog', title: 'Selective expand', icon: 'ArrowExpandAll', size: [44, 37],
  state: a => { const rows = cats(a?.summary); return { on: new Set(rows.length ? [a.category && a.summary.combos[a.category] ? a.category : rows[0][0]] : []), types: new Map(), limited: true, limit: null, order: 'neighbors' }; },
  layout(l, m) {
    const s = l.state, sum = l.args.summary || { total: 0, categories: {}, combos: {} }, rows = cats(sum), cap = m.S.budget.expand_limit, limit = Math.min(s.limit ?? cap, cap), all = rows.length > 0 && rows.every(([c]) => s.on.has(c));
    if (sum.total > cap) l.note(`Expanding more than ${num(cap)} nodes at once is overwhelming. Select one or more categories to refine the result.`, { tone: 'warn' });
    l.footer(3.4, () => l.buttons([
      { id: 'close', label: 'Close', do: { close: true } },
      { id: 'expand', label: 'Expand', tone: 'primary', off: s.on.size ? null : 'Select at least one category', do: () => ({ answer: { categories: [...s.on], types: s.on.size === 1 && s.types.get([...s.on][0]) ? [s.types.get([...s.on][0])] : null, limit: s.limited ? limit : cap, order: s.order } }) },
    ], { align: 'right' }));
    l.columns([1, 1], [k => (k || l).stepper('limit', { label: 'Limit to', value: limit, min: Math.min(5, cap), max: cap, step: 5, pick: v => { s.limit = v; } }), k => (k || l).select('order', { label: 'Order', value: s.order, options: ORDERS, pick: id => { s.order = id; } })]);
    l.check('all', 'Select all categories', all, () => { s.on = new Set(all ? [] : rows.map(([c]) => c)); });
    l.scroll('list', b => {
      if (!rows.length) b.empty('No hidden neighbors.');
      for (const [c, types] of rows) {
        const on = s.on.has(c), alone = on && s.on.size === 1;
        b.row({ id: 'cat/' + c, label: c, check: on, count: num(sum.categories[c]), dot: m.style.cat(c).color, do: () => { if (!s.on.delete(c)) s.on.add(c); } });
        if (on) b.indent(2.4, () => {
          b.row({ id: `type/${c}/`, label: 'All edges', radio: !s.types.get(c), right: num(sum.categories[c]), do: () => { s.types.delete(c); } });
          for (const [t, n] of Object.entries(types)) b.row({ id: `type/${c}/${t}`, label: t, wrap: true, radio: s.types.get(c) === t && alone, right: num(n), off: alone ? null : ONE, do: () => { s.types.set(c, t); } });
        });
      }
    });
  },
};

export const hubFilter = {
  name: 'hub-filter', slot: 'dialog', title: (m, a) => `Open ${m.G.doc.hubs.get(a?.id)?.category || 'group'}`, icon: 'FilterVariant', size: [38, 'auto'], at: { el: 6 },
  layout(l) {
    const n = l.args.limit, go = () => ({ answer: { q: l.value('q').trim() } });
    l.text(`${l.args.caption || ''}. Filter by name, tag, id, or account, or leave the box blank to page ${n} at a time.`, { lines: 4 });
    l.field('q', { label: 'Filter', value: l.args.q || '', placeholder: 'name, tag, id, or account', enter: go });
    l.gap(0.6); l.buttons([{ id: 'close', label: 'Cancel', do: { close: true } }, { id: 'load', label: `Load ${n}`, tone: 'primary', do: go }], { align: 'right' });
  },
};

export const full = {
  name: 'canvas-full', slot: 'dialog', title: 'Canvas is full', icon: 'AlertCircleOutline', size: [40, 'auto'],
  layout(l, m) {
    const b = l.args.budget || m.S.budget, n = l.args.filtered || 0; l.note(l.args.why || 'The working set is full.', { tone: 'warn' });
    l.text(`The canvas holds at most ${num(b.nodes)} nodes and ${num(b.edges)} edges. Remove filtered nodes, or collapse the largest hub, to free room. The rest of the graph stays on the source.`, { lines: 6 }); l.gap(0.6);
    l.buttons([{ id: 'collapse', label: 'Collapse a hub', do: { answer: { do: 'collapse' } } }, { id: 'filtered', label: `Remove filtered (${n})`, tone: 'primary', off: n ? null : 'Nothing is filtered', do: { answer: { do: 'filtered' } } }], { align: 'right' }); l.buttons([{ id: 'close', label: 'Close', tone: 'link', do: { close: true } }], { align: 'right' });
  },
};

// The session values work here. Keeping them for the next start is a write on the Mac.
export const budget = {
  name: 'budget', slot: 'dialog', title: 'Canvas budget', icon: 'Cog', size: [42, 'auto'], state: () => ({ v: null }),
  layout(l, m) {
    const b = m.S.budget, s = l.state, v = s.v || (s.v = { nodes: b.nodes, edges: b.edges, expand_limit: b.expand_limit, cypher_limit: b.cypher_limit, lru: b.lru });
    const row = (id, label, step) => l.stepper(id, { label: `${label}, at most ${num(b.max[id])}`, value: v[id], min: step, max: b.max[id], step, pick: n => { v[id] = n; } });
    if (b.reason) l.hint(b.reason); row('nodes', 'Nodes', 50); row('edges', 'Edges', 100); row('expand_limit', 'Per expand', 5); row('cypher_limit', 'Query rows', 50);
    l.switch('lru', 'Drop the oldest unpinned nodes when full', v.lru, () => { v.lru = !v.lru; }); l.gap(0.4);
    l.buttons([{ id: 'save', label: 'Save', off: m.env.gate.saveBudget.ok ? null : m.env.gate.saveBudget.reason, do: { close: true } }, { id: 'apply', label: 'Use now', tone: 'primary', do: () => [{ cmd: 'budget.set', args: { ...v } }, { close: true }] }], { align: 'right' });
  },
};

export default [selective, hubFilter, full];
