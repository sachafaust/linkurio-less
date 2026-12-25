// Design: colours, icons, sizes, widths and captions, as panelDesign() and its popovers in app.js.
// What 2D opens in a popover opens here as a card under its row, so the graph stays in sight and changes live.
import { propsOf } from '../doc.js';
import { ICON_CHOICES, PALETTE, SIZES, WIDTHS, parseColor } from '../style.js';
import { fmt } from '../text.js';
import { num } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), flip = (set, k) => { if (!set.delete(k)) set.add(k); }, H = 3.2;
const KINDS = [{ id: 'nodes', label: 'Nodes', icon: 'CircleMultipleOutline' }, { id: 'edges', label: 'Edges', icon: 'VectorPolyline' }], SCALES = [{ id: 'linear', label: 'Linear' }, { id: 'log', label: 'Logarithmic' }];
const short = s => (s.length > 9 ? s.slice(0, 8) + '…' : s), numeric = t => t === 'int' || t === 'float' || t === 'number' || t === 'num';
/** The model may name hundreds of categories. A closed row far from the window only takes its place. */
const skip = b => { const v = b.view; if (!v || (b.y + H >= v.top && b.y <= v.bottom)) return false; b.y += H; b.virtual = true; return true; };
/** Schema properties. A category the model does not know yet shows what its nodes have. */
const propsFor = (m, c) => { const p = m.S.schema?.categories?.[c]?.props; return p ? Object.keys(p).sort() : propsOf(m.G.doc, c).map(x => x.prop); };
const numbersFor = (m, c) => { const p = m.S.schema?.categories?.[c]?.props; return p ? Object.keys(p).filter(k => numeric(p[k])).sort() : propsOf(m.G.doc, c).filter(x => x.type === 'num').map(x => x.prop); };
const edgeProps = (m, type) => { const out = new Map(); for (const e of m.G.doc.raw.values()) if (e.type === type) for (const [k, v] of Object.entries(e.props)) out.set(k, out.get(k) || typeof v === 'number'); return out; };

/** 24 squares, a field for any other colour, Reset. pick(colour or null) gives a command. */
function colors(b, id, current, pick) {
  b.card(() => {
    b.swatches(id, PALETTE, current, pick, { across: 6 });
    b.field(id + '/typed', { value: current, placeholder: '#hex, rgb(), name', commit: t => pick(t.trim()) });
    b.buttons([{ id: id + '/reset', label: 'Reset', tone: 'link', do: () => pick(null) }], { align: 'right' });
  });
}
function rule(b, id, label, props, now, pick) {
  b.select(id + '/prop', { label, value: now?.prop || '', options: [{ id: '', label: '— none —' }, ...props.map(p => ({ id: p, label: p }))], pick: p => pick(p ? { prop: p, scale: now?.scale || 'linear' } : null) });
  b.segment(id + '/scale', SCALES.map(o => ({ ...o, off: now ? null : 'Choose a property first' })), now?.scale || (now ? 'linear' : null), scale => pick({ prop: now.prop, scale }));
}

function nodeStyles(b, m, s, cats) {
  const { style } = m, edit = (kind, at) => () => { s.edit = s.edit === kind + '/' + at ? null : kind + '/' + at; };
  for (const c of cats) {
    const open = s.open.has(c), at = s.edit?.slice(s.edit.indexOf('/') + 1), mine = at === c; if (!open && !mine && skip(b)) continue;
    const st = style.cat(c), icon = style.node({ kind: 'node', category: c, labels: [c], props: {} }).icon, own = !(icon && style.guessed?.(c)), patch = p => cmd('style.cat', { category: c, patch: p });
    b.row({ id: 'cat/' + c, label: c, caps: true, wrap: true, open, on: mine || s.at === c, do: () => flip(s.open, c), end: [
      { id: 'icon/' + c, icon: icon || 'Plus', tip: own ? 'Icon' : 'Icon: automatic', color: own ? b.C.text : b.C.muted, on: mine && s.edit.startsWith('icon/'), do: edit('icon', c) }, { id: 'color/' + c, swatch: st.color, tip: 'Color', do: edit('color', c) },
      { id: 'size/' + c, text: st.sizeRule ? '↗' + short(st.sizeRule.prop) : st.size + '%', tip: 'Size', do: edit('size', c) }] });
    if (mine && s.edit.startsWith('color/')) colors(b, 'pick', st.color, color => patch({ color }));
    if (mine && s.edit.startsWith('icon/')) b.card(() => { b.heading('Icons library', { size: 1.32 }); if (!own) b.hint('Automatic: picked by the name of the category. The 2D page shows no icon here until you choose one.', { lines: 3 }); b.icons('glyph', ICON_CHOICES(m.icons), own ? icon : null, name => patch({ icon: name }), { color: st.color }); });
    if (mine && s.edit.startsWith('size/')) b.card(() => {
      b.hint('Static size'); b.buttons(SIZES.map(v => ({ id: 'percent/' + v, label: v + '%', on: st.size === v && !st.sizeRule, do: patch({ size: v, sizeRule: null }) })));
      rule(b, 'size', 'Dynamic size by property', numbersFor(m, c), st.sizeRule, sizeRule => patch({ sizeRule }));
    });
    if (open) b.indent(1.4, () => { const props = propsFor(m, c); for (const p of props) values(b, m, s, c, p, st); if (!props.length) b.hint('No properties'); });
  }
}
/** Colour by property value: the values on the canvas, faint until they have a colour of their own. */
function values(b, m, s, c, p, st) {
  const key = `${c}/${p}`, open = s.open.has(key); b.row({ id: 'prop/' + key, label: p, wrap: true, open, do: () => flip(s.open, key) }); if (!open) return;
  const seen = new Map(); for (const n of m.G.doc.nodes.values()) if (n.category === c) { const v = fmt(n.props?.[p]); if (v) seen.set(v, (seen.get(v) || 0) + 1); }
  b.indent(1.4, () => {
    for (const v of [...seen.keys()].sort().slice(0, 40)) {
      const own = st.valueColors?.[p]?.[v], at = `value/${key}/${v}`; b.row({ label: v, wrap: true, right: num(seen.get(v)), on: s.edit === at, end: [{ id: at, swatch: own || st.color + '59', tip: own ? 'Color of this value' : 'Give this value its own color', do: () => { s.edit = s.edit === at ? null : at; } }] });
      if (s.edit === at) colors(b, 'pick', own || st.color, color => cmd('style.value', { category: c, prop: p, value: v, color }));
    }
    if (!seen.size) b.hint('No values in the visualization');
  });
}
function edgeStyles(b, m, s, types) {
  for (const t of types) {
    const kind = s.edit === 'ecolor/' + t ? 'color' : s.edit === 'width/' + t ? 'width' : null; if (!kind && skip(b)) continue;
    const st = m.style.edge(t), color = m.style.edgeColor({ type: t }), patch = p => cmd('style.edge', { type: t, patch: p }), edit = at => () => { s.edit = s.edit === at ? null : at; };
    b.row({ label: t, wrap: true, on: !!kind || s.at === t, end: [{ id: 'color/' + t, swatch: color, tip: 'Color', do: edit('ecolor/' + t) }, { id: 'width/' + t, text: st.widthRule ? '↗' + short(st.widthRule.prop) : st.width + 'px', tip: 'Width', do: edit('width/' + t) }] });
    if (kind === 'color') colors(b, 'pick', color, c => patch({ color: c }));
    if (kind === 'width') b.card(() => {
      b.hint('Static width'); b.segment('px', WIDTHS.map(v => ({ id: v, label: v + 'px' })), st.widthRule ? null : st.width, width => patch({ width, widthRule: null }));
      rule(b, 'width', 'Dynamic width by property', [...edgeProps(m, t)].filter(([, n]) => n).map(([k]) => k).sort(), st.widthRule, r => cmd('style.widthRule', { type: t, rule: r }));
    });
  }
}
/** The chosen properties in the order in which the caption joins them, then every property with a box. */
function captions(b, kind, name, chosen, props) {
  const move = (p, by) => cmd('style.captionMove', { kind, name, prop: p, by });
  b.indent(1.4, () => {
    if (!chosen.length) b.hint(kind === 'node' ? 'No caption property: using defaults' : 'No caption');
    chosen.forEach((p, i) => b.row({ label: `${i + 1}. ${p}`, wrap: true, bold: true, end: [chosen.length > 1 && { id: `earlier/${name}/${p}`, icon: 'ArrowLeft', tip: 'Earlier in the caption', off: i ? null : 'This is the first one', do: move(p, -1) }, chosen.length > 1 && { id: `later/${name}/${p}`, icon: 'ArrowRight', tip: 'Later in the caption', off: i < chosen.length - 1 ? null : 'This is the last one', do: move(p, 1) }, { id: `drop/${name}/${p}`, icon: 'Close', tip: 'Remove', do: cmd('style.caption', { kind, name, prop: p }) }] }));
    if (chosen.length) b.line(); for (const p of props) b.check(`caption/${name}/${p}`, p, chosen.includes(p), () => cmd('style.caption', { kind, name, prop: p }));
  });
}

/** Shows a category or a type and brings its row into view. Also what "panel design" with at: { category } asks for. */
function show(s, { category, type }) { s.tab = 'styles'; s.sub = type ? 'edges' : 'nodes'; s.at = type || category; s.edit = (type ? 'ecolor/' : 'color/') + s.at; }
const styled = app => app.run({ cmd: 'style.changed' });
const colored = (p, app) => p.color == null || parseColor(p.color) ? null : app.refuse('That is not a color. Use #hex, rgb() or a name.');

export default {
  name: 'design', slot: 'tool', title: 'Design', icon: 'PaletteOutline', size: [24, 40],
  state: () => ({ tab: 'styles', sub: 'nodes', open: new Set(), edit: null, at: null, args: null }),
  commands: {
    async 'style.cat'({ category, patch }, app) { if (colored(patch, app) === false) return false; app.style.setCat(category, patch); return styled(app); },
    async 'style.value'({ category, prop, value, color }, app) { if (colored({ color }, app) === false) return false; app.style.setValueColor(category, prop, value, color); return styled(app); },
    async 'style.edge'({ type, patch }, app) { if (colored(patch, app) === false) return false; app.style.setEdge(type, patch); return styled(app); },
    async 'style.widthRule'({ type, rule: r }, app) { app.style.setEdge(type, { widthRule: r && app.style.widthRuleFor(type, r.prop, r.scale, app.S.doc.raw.values()) }); return styled(app); },
    async 'style.always'({ on }, app) { app.style.setAlways(on); return styled(app); },
    async 'style.caption'({ kind, name, prop }, app) { app.style.toggleCaption(kind, name, prop); return styled(app); },
    async 'style.captionMove'({ kind, name, prop, by }, app) { app.style.moveCaption(kind, name, prop, by); return styled(app); },
    async 'style.reset'(a, app) { app.style.reset(); await styled(app); app.store.dropStyles(); app.say('Styles reset to defaults'); },
    /** { category } or { type }: for the swatch of the inspector. Works with the panel open or closed. */
    async 'design.at'(a, app) {
      const p = app.ui.panel('design'); if (app.S.panel !== 'design') await app.run({ cmd: 'panel', args: { name: 'design' } });
      show(p.state, a); app.ui.setField('design', 'find', ''); app.ui.refresh(); app.ui.reveal('design', (a.type ? 'color/' : 'cat/') + (a.type || a.category));
    },
  },
  layout(l, m) {
    const s = l.state; if (l.args !== s.args) { s.args = l.args; if (l.args?.category || l.args?.type) show(s, l.args); }
    const nodes = s.sub === 'nodes', names = nodes ? m.style.categories(m.G) : m.style.types(m.G);
    l.segment('tab', [{ id: 'styles', label: 'STYLES' }, { id: 'captions', label: 'CAPTIONS' }], s.tab, id => { s.tab = id; s.edit = null; });
    l.tabs('sub', KINDS, s.sub, id => { s.sub = id; s.edit = null; });
    if (names.length > 40) l.search('find', { placeholder: nodes ? 'Search categories' : 'Search types', commit: () => undefined }); // Enter puts the keyboard away
    const q = names.length > 40 ? l.value('find').trim().toLowerCase() : '', list = q ? names.filter(n => n.toLowerCase().includes(q)) : names;
    l.footer(3.2, () => { const y = l.y; l.iconKey({ id: 'help', icon: 'HelpCircleOutline', tip: 'Help', do: { cmd: 'help' } }, l.x, y, 3.2); l.iconKey({ id: 'gear', icon: 'Cog', tip: 'Settings', do: { open: 'gear' } }, l.x + l.w - 3.2, y, 3.2); });
    l.scroll([s.tab, s.sub, q].join('/'), b => {
      if (s.tab === 'styles') (nodes ? nodeStyles : edgeStyles)(b, m, s, list);
      else {
        if (!nodes) b.switch('always', 'Always show edge captions', m.style.always, on => cmd('style.always', { on }));
        for (const n of list) {
          const key = 'c:' + n, open = s.open.has(key); if (!open && skip(b)) continue; const chosen = (nodes ? m.style.cat(n) : m.style.edge(n)).caption || [];
          b.row({ id: 'cat/' + n, label: n, caps: nodes, wrap: true, open, do: () => flip(s.open, key) }); if (open) captions(b, nodes ? 'node' : 'edge', n, chosen, nodes ? propsFor(m, n) : ['type', ...[...edgeProps(m, n).keys()].filter(k => k !== 'type')]);
        }
      }
      if (!list.length) b.empty(q ? 'No match' : nodes ? 'No nodes in the visualization.' : 'No edges in the visualization.');
    });
  },
};
