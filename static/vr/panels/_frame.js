// The panels that are always there: top bar, right toolbar, tool strip, zoom bar, status chips, legend, and the note that
// something is loading. Words, icons and order follow index.html. A panel file with the same name replaces one of these.
import { counts, hasFilters } from '../doc.js';
import { BAR, T, gate, measure, num, plural } from './_kit.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name });
const neo4j = m => m.S.source?.kind === 'neo4j', graphql = m => m.S.source?.kind === 'graphql';
const BUSY = 'Still loading. Try again in a moment.';

const top = {
  name: 'top', slot: 'top', look: 'bar', size: [59, 4.8],
  layout(l, m) {
    const { S, history: h } = m, y = 0.7, s = 3.4, C = l.C; let x = 0.8; const icon = o => { l.iconKey({ bar: true, ...o }, x, y, s); x += s; };
    icon({ id: 'menu', icon: 'Menu', tip: 'Menu', do: { open: 'main' }, on: S.mode?.menu?.kind === 'main' });
    icon({ id: 'undo', icon: 'ArrowLeft', tip: 'Undo', do: cmd('undo'), off: S.busy ? BUSY : h?.canUndo ? null : 'Nothing to undo' });
    icon({ id: 'redo', icon: 'ArrowRight', tip: 'Redo', do: cmd('redo'), off: S.busy ? BUSY : h?.canRedo ? null : 'Nothing to redo' });
    if (neo4j(m)) icon({ id: 'cypher', icon: 'CodeBracesBox', tip: 'Code a query', do: cmd('cypher.open') });
    icon({ id: 'more', icon: 'DotsHorizontal', tip: 'More', do: { open: 'background' }, on: S.mode?.menu?.kind === 'background' });
    const closed = S.prefs?.selPanel === 'closed' && (m.sel.nodes.size || m.sel.edges.size), fw = 5.6, right = l.pw - 0.8 - fw - (closed ? s : 0), bx = Math.max(x + 8, 26), bw = right - bx - 0.8;
    l.put(S.view?.title || 'Untitled', x + 0.5, 2.4, { color: BAR.text, weight: 500, w: bx - x - 1.2 });
    l.box(bx, 0.65, bw, 3.5, { r: 0.35, fill: '#ffffff' }); l.put('Search by name, account, or ARN', bx + 0.9, 2.4, { color: '#757575', w: bw - 4 }); l.glyph('Magnify', bx + bw - 1.7, 2.4, 1.9, '#757575'); l.zone('search', bx, 0.65, bw, 3.5, { do: cmd('search'), tip: 'Search' });
    const on = m.G.doc.result.on; if (on) l.box(right, 0.75, fw, 3.3, { r: 0.35, fill: C.coral }); else l.box(right, 0.75, fw, 3.3, { r: 0.35, line: '#6d747d' }); l.put('FOCUS', right + fw / 2, 2.4, { size: T.label, weight: 500, align: 'center', color: '#ffffff' }); l.zone('focus', right, 0.75, fw, 3.3, { do: cmd('focus.toggle'), tip: 'Dim everything outside the last query' });
    if (closed) { x = right + fw + 0.2; icon({ id: 'open-selection', icon: 'DockLeft', tip: 'Open selection panel', do: cmd('pref', { key: 'selPanel', value: 'auto' }) }); }
  },
};

const PANELS = [['filters', 'Filters', 'FilterVariant'], null, ['design', 'Design', 'Brush'], ['layout', 'Layout', 'GraphOutline'], null, ['nodegroup', 'Node grouping', 'SelectGroup'], ['edgegroup', 'Edge grouping', 'VectorLink'], null, ['queries', 'Queries', 'CodeBraces']];
const DOCK = 5.2; // height of the row under the graph
const toolbar = {
  name: 'toolbar', slot: 'toolbar', look: 'bar', size: [PANELS.filter(Boolean).length * 3.4 + 0.9 + 0.8, DOCK], pad: 0.4, typing: 'hide',
  layout(l, m) { let x = l.x; for (const p of PANELS) { if (!p) { l.box(x + 0.12, 1.1, 0.05, DOCK - 2.2, { r: 0, fill: BAR.line }); x += 0.3; continue; } const [name, tip, icon] = p; l.iconKey({ bar: true, id: name, icon, tip, size: 2.1, on: m.panel === name, dot: name === 'filters' && hasFilters(m.G.doc), do: cmd('panel', { name }) }, x, (DOCK - 3.6) / 2, 3.4, 3.6); x += 3.4; } },
};

// One row: what each trigger press does, then Close and the list of commands. Undo and Redo stand in the top bar; when that bar
// is far away, over the graph, they are here as well.
const TOOLS = [['point', 'Point', 'CrosshairsGps'], ['add', 'Add', 'PlusBoxMultipleOutline'], ['lasso', 'Lasso', 'Lasso'], ['edge-lasso', 'Edge lasso', 'VectorPolyline'], ['brush', 'Brush', 'Brush']];
function stripCells(m, low) {
  const { S, history: h } = m, tool = S.mode?.tool || 'point', undo = low ? [] : [{ id: 'undo', label: 'Undo', icon: 'ArrowLeft', do: cmd('undo'), off: S.busy ? BUSY : h?.canUndo ? null : 'Nothing to undo' }, { id: 'redo', label: 'Redo', icon: 'ArrowRight', do: cmd('redo'), off: S.busy ? BUSY : h?.canRedo ? null : 'Nothing to redo' }];
  return [...undo, ...TOOLS.map(([name, label, icon]) => ({ id: name, label: name === 'edge-lasso' ? 'Edges' : label, icon, tip: label, on: tool === name, do: cmd('tool', { name }) })), { id: 'peel', label: 'Peel', icon: 'Eye', tip: 'Peel away what is in front', on: !!S.mode?.peel, do: cmd('peel', { depth: S.mode?.peel ? null : 0.2 }) },
    { id: 'close', label: 'Close', icon: 'Close', tip: 'Close the newest thing: menu, dialog, tool, selection', do: cmd('close') }, { id: 'commands', label: 'Find', icon: 'FormatListBulleted', tip: 'Commands', do: cmd('commands') }, { id: 'exit', label: 'Exit VR', icon: 'Home', w: 4.4, do: cmd('exit') }];
}
const CELL = 3.6;
const strip = {
  name: 'strip', slot: 'strip', look: 'bar', size: (m, host) => [0.8 + stripCells(m, host?.low).reduce((a, c) => a + (c.w || CELL), 0), DOCK], pad: 0.4, typing: 'hide',
  layout(l, m) {
    let x = l.x; for (const o of stripCells(m, l.host.low)) {
      const w = o.w || CELL, ink = o.off ? BAR.off : BAR.text; if (o.on) l.box(x + 0.1, 0.55, w - 0.2, DOCK - 1.1, { r: 0.4, fill: l.C.tealFill });
      l.glyph(o.icon, x + w / 2, 1.95, 1.9, ink); l.put(o.label, x + w / 2, 3.75, { size: T.small, color: ink, align: 'center', w: w - 0.1 }); l.zone(o.id, x, 0.4, w, DOCK - 0.8, o); x += w;
    }
  },
};

const zoom = {
  name: 'zoom', slot: 'zoom', look: 'bar', fold: 'zoom', size: (m, host) => (host?.folded ? [6.6, 3.2] : [11.4, 7.6]), pad: 0.4, typing: 'hide',
  layout(l, m) {
    if (l.host.folded) { l.glyph('Minus', 2, 1.6, 1.7, BAR.text); l.glyph('Plus', 4.6, 1.6, 1.7, BAR.text); l.box(3.28, 0.9, 0.05, 1.4, { r: 0, fill: BAR.line }); l.zone('open', 0, 0, l.pw, l.ph, { tip: 'Zoom, Locate, Fit and Minimap' }); return; }
    const key = (o, x, y, w) => l.iconKey({ bar: true, size: 2, ...o }, l.x + x, 0.4 + y, w, 3.4), a = l.w / 2, b = l.w / 3;
    key({ id: 'zoom-out', icon: 'Minus', tip: 'Zoom out', repeat: true, do: cmd('zoom', { by: 1 / 1.35 }) }, 0, 3.4, a); key({ id: 'zoom-in', icon: 'Plus', tip: 'Zoom in', repeat: true, do: cmd('zoom', { by: 1.35 }) }, a, 3.4, a);
    key({ id: 'locate', icon: 'CrosshairsGps', tip: 'Locate', do: cmd('locate') }, 0, 0, b); key({ id: 'fit', icon: 'ArrowExpandAll', tip: 'Fit', do: cmd('fit') }, b, 0, b); key({ id: 'minimap', icon: 'MapOutline', tip: 'Minimap', on: !!m.S.prefs?.minimap, do: cmd('minimap') }, 2 * b, 0, b);
  },
};

/** The chips of the 2D status bar: { id, text, icon, color, do, off, tip }. */
export function statusChips(m) {
  const { S } = m, v = S.view || {}, b = S.budget || {}, c = counts(m.G.doc), full = c.nodes >= b.nodes || c.edges >= b.edges, out = [];
  out.push(!v.saved ? { id: 'save', text: 'Not saved', icon: 'AlertCircleOutline', tone: '#f39c12', do: cmd('view.save') } : v.autosave ? { id: 'save', text: 'Auto save ON', icon: 'CheckCircle', tone: '#43a047', do: cmd('view.autosave') } : { id: 'save', text: 'Auto save OFF', icon: 'AlertCircleOutline', tone: '#f39c12', do: cmd('view.autosave') });
  const line = `${num(c.nodes)} / ${num(b.nodes)} nodes · ${num(c.edges)} / ${num(b.edges)} edges`; // whole in the tooltip: the chip has room for the one that is nearer its limit
  out.push({ id: 'budget', text: c.edges / (b.edges || 1) > c.nodes / (b.nodes || 1) ? `${num(c.edges)} / ${num(b.edges)} edges` : `${num(c.nodes)} / ${num(b.nodes)} nodes`, line: full ? '#ff8a3d' : null, tip: `${line}. ${b.reason || ''}`.trim(), do: cmd('dialog', { name: 'budget' }) });
  if (S.busy) out.push({ id: 'busy', text: S.busy.label || 'Laying out…', color: 'teal' });
  if (S.online === false) out.push({ id: 'conn', text: 'Cannot reach the data source', color: 'err', do: cmd('dialog', { name: 'connection' }) });
  else out.push({ id: 'conn', text: `${S.source?.label || 'No data source'} · read-only`, do: cmd('dialog', { name: 'connection' }), tip: 'Connection' });
  const age = m.cacheText; if (age) out.push({ id: 'cache', text: age, tip: 'Saved data model. ' + (gate(m, 'cacheRefresh') || 'Press to refresh it.'), off: gate(m, 'cacheRefresh'), do: cmd('cache.refresh') });
  return out;
}
/** The status chips of a model, folded into one short line until they are pointed at. What went wrong or is running shows at once. */
export function statusPanel(chips) {
  const k = Math.round(T.small * 36), wide = c => measure(c.text, k, 400) / 36 + (c.icon ? 1.7 : 0) + 1.3, short = m => {
    const all = chips(m), n = counts(m.G.doc).nodes, run = all.find(c => c.id === 'busy'), save = all.find(c => c.id === 'save'); return run ? { text: run.text, color: 'teal' } : { text: plural(n, 'node'), icon: n ? save?.icon : null, tone: save?.tone };
  }, shut = (m, host) => host?.folded && m.S.online !== false;
  return {
    look: 'none', fold: 'about', max: 20, pad: 0, typing: 'hide', size: (m, host) => (shut(m, host) ? [Math.max(6, Math.round(wide(short(m)) * 4) / 4), 3.2] : [Math.min(20, Math.max(...chips(m).map(wide))), chips(m).length * 3]),
    layout(l, m) {
      const C = l.C, draw = (c, y, w, h) => { l.box(0.06, y, w - 0.12, h, { r: 0.45, fill: BAR.bg, line: c.line || BAR.line }); if (c.icon) l.glyph(c.icon, 1.35, y + h / 2, 1.5, c.tone); l.put(c.text, 0.65 + (c.icon ? 1.7 : 0), y + h / 2, { size: T.small, w: w - (c.icon ? 1.7 : 0) - 1.1, color: c.off ? BAR.muted : c.color === 'teal' ? '#2dd4bf' : c.color === 'err' ? '#ff9d8a' : BAR.text }); };
      if (shut(m, l.host)) { draw(short(m), 0.06, l.pw, 3.08); l.zone('open', 0, 0, l.pw, l.ph, { tip: 'Saving, canvas budget and connection' }); return; }
      for (const c of chips(m)) { draw(c, l.y + 0.2, l.pw, 2.6); if (c.do) l.zone(c.id, 0, l.y, l.pw, 3, c); l.y += 3; }
    },
  };
}
const status = { name: 'status', slot: 'status', ...statusPanel(statusChips) };

// Colored dots until it is pointed at, then the names and counts.
const DOT = 1.55, legend = {
  name: 'legend', slot: 'legend', look: 'bar', fold: 'about', pad: 0.4, typing: 'hide', show: m => m.G.doc.nodes.size > 0 && m.style.families(m.G).length > 0,
  size(m, host) { const all = m.style.families(m.G), k = Math.round(T.small * 36); if (host?.folded) return [Math.min(12, all.length) * DOT + 1.3, 3.2]; const w = Math.max(...all.map(f => measure(f.label, k, 400) / 36 + measure(num(f.count), k, 400) / 36)) + 3.8; return [w * Math.ceil(all.length / 8) + 0.8, 0.8 + 3 * Math.min(8, all.length)]; },
  layout(l, m) {
    const all = m.style.families(m.G); if (l.host.folded) { all.slice(0, 12).forEach((f, i) => l.box(0.65 + i * DOT + 0.2, 1.02, 1.15, 1.15, { r: 0.58, fill: f.shown ? f.color : null, line: f.shown ? null : BAR.off, lw: 0.1 })); l.zone('open', 0, 0, l.pw, l.ph, { tip: 'Legend: the families on the canvas' }); return; }
    const w = l.w / Math.ceil(all.length / 8); all.forEach((f, i) => {
      const x = l.x + Math.floor(i / 8) * w, y = l.y + (i % 8) * 3; l.box(x + 0.5, y + 0.92, 1.15, 1.15, { r: 0.58, fill: f.shown ? f.color : null, line: f.shown ? null : BAR.off, lw: 0.1 });
      const nw = l.put(num(f.count), x + w - 0.5, y + 1.5, { size: T.small, align: 'right', color: f.shown ? BAR.muted : BAR.off }); l.put(f.label, x + 2.2, y + 1.5, { size: T.small, color: f.shown ? BAR.text : BAR.off, w: w - nw - 2.9 });
      l.zone('family/' + f.id, x, y, w, 3, { tip: f.shown ? 'Grey out this family' : 'Show this family', do: cmd('filter.family', { name: f.id, shown: !f.shown }) });
    });
  },
};

// Text of the built-in dialogs. args = { title, text, ok, cancel, danger }. The answer is true or null.
const confirm = {
  name: 'confirm', slot: 'dialog', size: [34, 'auto'], title: (m, a) => a.title || 'Are you sure?',
  layout(l) { const a = l.args; l.footer(3.2, () => l.buttons([{ id: 'cancel', label: a.cancel || 'Cancel', do: { answer: null } }, { id: 'ok', label: a.ok || 'OK', tone: a.danger ? 'coral' : 'primary', do: { answer: true } }], { align: 'right' })); if (a.text) l.text(a.text); },
};

export default [top, toolbar, strip, zoom, status, legend, confirm];
export { graphql, neo4j, plural };
