// Layout: the six pictures, what one of them begins at, and the preferences of panelLayout() in app.js. "Fast mode" is left out, as it
// has no effect in 2D. Every choice here counts at once, so there is nothing to run.
import { T } from './_kit.js';
import { lookCells, ROOTED } from './_looks.js';

const cmd = (name, args) => ({ cmd: name, args });
const SIDES = [['TB', 'Top to bottom'], ['BT', 'Bottom to top'], ['LR', 'Left to right'], ['RL', 'Right to left']].map(([id, label]) => ({ id, label }));

/** A switch with its explanation in full. The whole block flips it. */
function pref(l, m, key, title, about) {
  const y = l.y, on = !!m.S.prefs?.[key]; l.toggle(l.x, y + 1.35, on);
  l.within(l.x + 3.9, l.w - 3.9, () => { l.y += 0.5; l.text(title, { weight: 500, lines: 3 }); l.hint(about, { lines: 4 }); }); l.y = Math.max(l.y, y + 3);
  l.zone('pref/' + key, l.x, y, l.w, l.y - y, { do: cmd('pref', { key, value: !on }) }); l.y += 0.5;
}
/** Where a star or a tree begins. */
function root(l, m) {
  const { layout, nodes } = m.G.doc, n = layout.root && nodes.get(layout.root), one = [...m.sel.nodes].find(x => nodes.has(x));
  l.put('Begins at', l.x, l.y + 0.8, { size: T.small, color: l.C.muted }); l.y += 1.6;
  if (n) l.row({ id: 'root', label: m.style.nodeCaption(n), sub: n.category, bold: true, medal: m.style.node(n), tip: 'Go to this node', do: cmd('goto', { id: n.id, kind: 'node' }) }); else l.text('The node with the most links', { weight: 600, size: T.label });
  l.gap(0.3).buttons([{ id: 'set-root', label: 'Begin at the selected node', icon: 'SitemapOutline', as: true, off: !one ? 'Select a node first' : one === layout.root ? 'It begins there' : null, do: cmd('layout.pick', { name: layout.name, root: one }) }], { align: 'fill' });
}

export default {
  name: 'layout', slot: 'tool', title: 'Layout', size: [24, 40],
  layout(l, m) {
    const { name, orientation, root: from } = m.G.doc.layout; l.y = lookCells(l, m, l.x, l.y, l.w, 5.9, { gap: [0.4, 0.4], tips: true }) + 0.6;
    l.scroll('all', b => {
      if (ROOTED.includes(name)) { root(b, m); if (name === 'hierarchical') b.select('side', { label: 'Orientation', value: orientation, options: SIDES, pick: o => cmd('layout.pick', { name, orientation: o, root: from }) }); b.line().gap(0.3); }
      pref(b, m, 'follow', 'Neighbors follow', 'Dragging a node pulls its neighbors along.');
      pref(b, m, 'pinOnDrag', 'Pin on drag', 'Pin nodes automatically when you drag them.');
      pref(b, m, 'incremental', 'Incremental expand on Force-directed layout', 'The Web layout is then applied only to new nodes added to the visualization.');
    });
  },
};
