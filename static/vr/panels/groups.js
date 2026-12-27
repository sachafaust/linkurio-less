// Node grouping, the dialog that creates a rule, and Edge grouping: panelNodeGroup(), openRuleDialog(), panelEdgeGroup() of app.js.
// Under the rule that is on, VR also lists its groups and their members: a press on a member goes there.
import { facets } from '../doc.js';
import { num } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), flip = (set, k) => { if (!set.delete(k)) set.add(k); };
/** The stored rules, and the one of an opened view that this headset does not know. */
const rulesOf = m => { const list = m.data.rules || [], now = m.G.doc.rule; return now && !list.some(r => r.id === now.id) ? [...list, now] : list; };

function groups(b, m, s) {
  const { groups: list, doc } = m.G; if (!list.length) return b.hint('No value is shared by two or more nodes in the visualization.');
  b.heading(`Groups (${list.length})`, { size: 1.32 });
  b.buttons([{ id: 'collapse-all', label: 'Collapse all', icon: 'ArrowCollapseAll', off: list.some(g => g.open) ? null : 'All groups are collapsed', do: cmd('groups.all', { open: false }) }, { id: 'expand-all', label: 'Expand all', icon: 'ArrowExpandAll', off: list.some(g => !g.open) ? null : 'All groups are expanded', do: cmd('groups.all', { open: true }) }], { align: 'left' });
  for (const g of list) {
    const open = s.open.has(g.id); b.row({ id: 'group/' + g.id, label: g.value, sub: g.mixed ? 'MIXED' : g.category, open, right: '×' + num(g.count), do: () => flip(s.open, g.id), end: [{ id: 'toggle/' + g.id, icon: g.open ? 'ArrowCollapseAll' : 'ArrowExpandAll', tip: g.open ? 'Collapse group' : 'Expand group', color: b.C.text, do: cmd('group.toggle', { id: g.id }) }] });
    if (open) b.indent(1.4, () => b.list(g.members, 4, id => { const n = doc.nodes.get(id); b.row({ id: 'member/' + id, label: m.style.nodeCaption(n), sub: n.category, medal: m.style.node(n), on: m.sel.nodes.has(id), do: cmd('goto', { id, kind: 'node' }) }); }));
  }
}

const nodegroup = {
  name: 'nodegroup', slot: 'tool', title: 'Node grouping', size: [24, 40], state: () => ({ open: new Set() }),
  /** Called once by main.js. The rules live in the headset's storage, not in the document. */
  start(app) { if (!Object.getOwnPropertyDescriptor(app.data, 'rules')) Object.defineProperty(app.data, 'rules', { get: () => app.store.rules(), enumerable: true, configurable: true }); },
  commands: { // as in 2D a new rule waits until it is switched on. rule.add of main.js switches it on at once
    'rule.create'(a, app) { const { saved } = app.store.addRule(a); if (!saved.ok) return app.refuse(saved.message); app.touch(); },
  },
  layout(l, m) {
    const list = rulesOf(m), now = m.G.doc.rule;
    l.footer(3.2, () => l.buttons([{ id: 'create', label: 'Create rule', tone: 'primary', do: cmd('dialog', { name: 'grouping-rule' }) }], { align: 'right' }));
    l.scroll('rules', b => {
      b.hint(`Only one rule can be active at a time. ${m.env?.words?.doubleTap || 'Double tap'} a group to collapse or expand it.`, { lines: 5 }).gap(0.3);
      for (const r of list) {
        const on = now?.id === r.id; b.row({ label: r.title, sub: `${r.prop} · ${r.categories.join(', ')}`, bold: true, end: [{ id: 'delete/' + r.id, icon: 'TrashCanOutline', tip: 'Delete', do: cmd('rule.delete', { id: r.id }) }, { id: 'rule/' + r.id, switch: on, do: cmd('group.rule', { rule: on ? null : r }) }] });
        if (on) { b.gap(0.3); groups(b, m, l.state); b.line(); }
      }
      if (!list.length) b.hint('No grouping rule yet. Group nodes that share a property value (for example every EC2 instance in the same region).', { lines: 8 });
    });
  },
};

const SKIP = new Set(['firstseen', 'lastupdated', 'id']), titleOf = prop => prop ? prop[0].toUpperCase() + prop.slice(1).replace(/_/g, ' ') : 'Group';
const rule = {
  name: 'grouping-rule', slot: 'dialog', title: 'Create a node grouping rule', icon: 'SelectGroup', size: [38, 36],
  state: () => ({ prop: null, off: new Set(), title: null }),
  layout(l, m) {
    const s = l.state, cats = m.S.schema?.categories; if (!cats) return void l.empty('Loading the data schema…', { busy: true });
    const props = [...new Set(Object.values(cats).flatMap(c => Object.keys(c.props || {})))].filter(p => !SKIP.has(p)).sort(), prop = s.prop ?? (props.includes('region') ? 'region' : props[0]), all = Object.keys(cats).filter(c => prop in (cats[c].props || {})).sort(), on = all.filter(c => !s.off.has(c));
    l.footer(3.2, () => l.buttons([{ id: 'cancel', label: 'Cancel', do: { close: true } }, { id: 'ok', label: 'Create', tone: 'primary', off: on.length ? null : 'Pick at least one category', do: () => [cmd('rule.create', { title: l.value('title').trim() || 'Group', prop, categories: on }), { close: true }] }], { align: 'right' }));
    l.field('title', { label: 'Title', value: s.title ?? titleOf(prop), change: t => { s.title = t; } });
    l.select('prop', { label: 'Group nodes sharing the same value of', value: prop, options: props.map(id => ({ id, label: id })), filter: true, pick: id => { s.prop = id; s.off = new Set(); } });
    l.row({ id: 'all', label: 'Categories', check: on.length === all.length && all.length > 0 ? true : on.length ? 'some' : false, right: `${on.length} / ${all.length}`, do: () => { s.off = new Set(on.length === all.length ? all : []); } });
    l.scroll('cats/' + prop, b => { if (!all.length) b.empty('No category has this property.'); b.list(all, 3.2, c => b.row({ id: 'cat/' + c, check: !s.off.has(c), chip: { text: c, color: m.style.cat(c).color }, do: () => flip(s.off, c) })); });
  },
};

const edgegroup = {
  name: 'edgegroup', slot: 'tool', title: 'Edge grouping', size: [24, 40],
  layout(l, m) {
    const { types } = facets(m.G.doc);
    l.scroll('types', b => {
      b.hint('Group parallel edges of the same type and direction into one edge.', { lines: 4 }).gap(0.3);
      for (const t of types) b.row({ label: t.name, wrap: true, right: num(t.count), end: [{ id: 'group/' + t.name, switch: t.grouped, do: cmd('edgegroup', { type: t.name, on: !t.grouped }) }] });
      if (!types.length) b.empty('No edges in the visualization.');
    });
  },
};

export default [nodegroup, rule, edgegroup];
