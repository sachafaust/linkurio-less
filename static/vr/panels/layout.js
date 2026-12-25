// Layout: the two preferences and the layout cards of panelLayout() in app.js. "Fast mode" is left out, as it has no effect in 2D.
// Choosing a card only marks it. "Run layout" moves the nodes. What only VR has stands under "In VR".
import { T } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args });
const SIDES = [['TB', 'Top to bottom'], ['BT', 'Bottom to top'], ['LR', 'Left to right'], ['RL', 'Right to left']].map(([id, label]) => ({ id, label }));
const CARDS = [['force', 'Force-directed', 'Default layout. Nodes repel, edges attract.'], ['hierarchical', 'Hierarchical', 'Organizes nodes in layers from a root node.'], ['radial', 'Radial', 'Places nodes in circles around a root node by graph distance (max 1500 nodes).']];
const EXTRA = [['families', 'Families', 'One cluster for each family of categories.'], ['layers', 'Layers', 'One plate for each family, stacked.'], ['sphere', 'Sphere', 'All nodes on a ball, the most connected ones apart.']];

/** A switch with its explanation in full. The whole block flips it. */
function pref(l, m, key, title, about) {
  const y = l.y, on = !!m.S.prefs?.[key]; l.toggle(l.x, y + 1.35, on);
  l.within(l.x + 3.9, l.w - 3.9, () => { l.y += 0.5; l.text(title, { weight: 500, lines: 3 }); l.hint(about, { lines: 4 }); }); l.y = Math.max(l.y, y + 3);
  l.zone('pref/' + key, l.x, y, l.w, l.y - y, { do: cmd('pref', { key, value: !on }) }); l.y += 0.5;
}
function root(l, m) {
  const id = m.G.doc.layout.root, n = id && m.G.doc.nodes.get(id), one = [...m.sel.nodes].some(x => m.G.doc.nodes.has(x));
  l.put('Root node:', l.x, l.y + 0.8, { size: T.small, color: l.C.muted }); l.y += 1.6;
  if (n) l.row({ id: 'root', label: m.style.nodeCaption(n), sub: n.category, bold: true, medal: m.style.node(n), tip: 'Go to this node', do: cmd('goto', { id, kind: 'node' }) }); else l.text('none (selected or most connected node)', { weight: 600, size: T.label });
  l.gap(0.3).buttons([{ id: 'set-root', label: 'Set the selected node', icon: 'SitemapOutline', tip: 'Set the selected node as the root node', off: one ? null : 'Select a node first', do: cmd('layout.root', {}) }], { align: 'fill' });
}
function card(l, m, [id, title, about]) {
  const on = m.G.doc.layout.name === id, y = l.y;
  l.card(() => {
    l.bullet(l.x, l.y + 1, on); l.put(title, l.x + 2.3, l.y + 1, { weight: 500, w: l.w - 2.3 }); l.y += 2.2; l.hint(about, { lines: 5 });
    if (on && (id === 'hierarchical' || id === 'radial')) { l.gap(0.3); root(l, m); }
    if (on && id === 'hierarchical') l.select('side', { label: 'Orientation', value: m.G.doc.layout.orientation, options: SIDES, pick: orientation => cmd('layout.set', { orientation }) });
  }, { tone: on ? 'on' : null });
  l.zone('layout/' + id, l.x, y, l.w, l.y - y - 0.6, { do: on ? null : cmd('layout.set', { name: id }) }); // after the controls inside it, which win
}

export default {
  name: 'layout', slot: 'tool', title: 'Layout', size: [24, 40],
  layout(l, m) {
    const c = m.G.counts;
    l.footer(3.2, () => l.buttons([{ id: 'run', label: 'Run layout', tone: 'primary', off: m.S.busy ? m.S.busy.label || 'Laying out…' : c.nodes ? null : 'No nodes in the visualization.', do: { cmd: 'layout.run' } }], { align: 'right' }));
    l.scroll('all', b => {
      b.heading('User Preferences'); b.hint('These are applied to all your visualizations.').gap(0.3);
      pref(b, m, 'pinOnDrag', 'Pin on drag', 'Pin nodes automatically when you drag them.');
      pref(b, m, 'incremental', 'Incremental expand on Force-directed layout', 'Force-directed layout is applied only to new nodes added to the visualization.');
      b.line(); b.heading('Layout'); for (const k of CARDS) card(b, m, k);
      b.line(); b.caption('In VR'); for (const k of EXTRA) card(b, m, k);
      pref(b, m, 'follow', 'Neighbors follow', 'Dragging a node pulls its neighbors along.');
    });
  },
};
