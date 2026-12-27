// The panels that are always there: top bar, right toolbar, tool strip, zoom bar, status chips, legend, and the note that
// something is loading. Words, icons and order follow index.html. A panel file with the same name replaces one of these.
import { counts, hasFilters } from '../doc.js';
import { BAR, T, gate, measure, num, plural } from './_kit.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name });
const neo4j = m => m.S.source?.kind === 'neo4j', graphql = m => m.S.source?.kind === 'graphql';
const BUSY = 'Still loading. Try again in a moment.';

/** What one looks at: the graph, or the data schema. The first thing in the bar of both rooms, at the same place. Gives where it ends. */
export function modeKeys(l, m, x) {
  const model = m.S.room === 'model', all = [['back', 'Graph', 6.4, !model, model ? cmd('model.close') : null, model ? 'Back to your graph' : 'Your graph is on show'], ['model', 'Data schema', 9.4, model, model ? null : cmd('model.open'), model ? 'The data schema is on show' : 'Every category and how they link, around you']]; l.box(x, 0.75, 15.8, 3.3, { r: 0.35, line: '#6d747d' });
  for (const [id, text, w, on, does, tip] of all) { if (on) l.box(x + 0.15, 0.9, w - 0.3, 3, { r: 0.35, fill: l.C.tealFill }); l.put(text, x + w / 2, 2.4, { size: T.label, weight: 500, align: 'center', color: on ? '#ffffff' : BAR.text, w: w - 0.6 }); l.zone(id, x, 0.4, w, 4, { do: does, tip }); x += w; } return x;
}
/** Where the data comes from: one button that names it and opens the list. Gives where it ends. */
export function sourceKey(l, m, x) {
  const { S } = m, w = Math.min(12, Math.ceil(measure(S.source?.label || '', Math.round(T.label * 36), 500) / 3.6 + 52) / 10); l.box(x, 0.75, w, 3.3, { r: 0.35, line: '#6d747d' }); l.glyph('DatabaseOutline', x + 1.5, 2.4, 1.7, BAR.muted); l.put(S.source?.label || '', x + 2.7, 2.4, { size: T.label, weight: 500, color: BAR.text, w: w - 4.6 }); l.glyph('MenuDown', x + w - 1.1, 2.4, 1.8, BAR.muted);
  l.zone('source', x, 0.4, w, 4, { off: S.busy ? BUSY : null, tip: 'Where the data comes from', do: () => ({ menu: sourceMenu(m), title: 'Data source' }) }); return x + w;
}
export const sourceMenu = m => (m.S.sources || []).map(s => ({ id: 'source/' + s.id, type: 'item', label: s.label, on: s.id === m.S.source?.id, run: cmd('source.switch', { id: s.id }), disabled: s.id !== m.S.source?.id && !!gate(m, 'source'), reason: gate(m, 'source') }));

const top = {
  name: 'top', slot: 'top', look: 'bar', size: [67, 4.8],
  layout(l, m) {
    const { S, history: h } = m, y = 0.7, s = 3.4, C = l.C; let x = modeKeys(l, m, 0.7) + 0.3; const icon = o => { l.iconKey({ bar: true, ...o }, x, y, s); x += s; };
    icon({ id: 'menu', icon: 'Menu', tip: 'Menu', do: { open: 'main' }, on: S.mode?.menu?.kind === 'main' });
    icon({ id: 'undo', icon: 'ArrowLeft', tip: 'Undo', do: cmd('undo'), off: S.busy ? BUSY : h?.canUndo ? null : 'Nothing to undo' });
    icon({ id: 'redo', icon: 'ArrowRight', tip: 'Redo', do: cmd('redo'), off: S.busy ? BUSY : h?.canRedo ? null : 'Nothing to redo' });
    if (neo4j(m)) icon({ id: 'cypher', icon: 'CodeBracesBox', tip: 'Code a query', do: cmd('cypher.open') });
    icon({ id: 'shot', icon: 'Camera', tip: 'Take a screenshot. It counts to three first', do: cmd('shot.take') });
    icon({ id: 'powers', icon: 'AutoFix', tip: 'Powers: special ways to handle the graph', on: !!S.power, do: cmd('dialog', { name: 'powers' }) });
    icon({ id: 'more', icon: 'DotsHorizontal', tip: 'More', do: { open: 'background' }, on: S.mode?.menu?.kind === 'background' });
    const closed = S.prefs?.selPanel === 'closed' && (m.sel.nodes.size || m.sel.edges.size), fw = 5.6, right = l.pw - 0.8 - fw - (closed ? s : 0), several = (S.sources || []).length > 1, bx = several ? sourceKey(l, m, x + 0.4) + 0.6 : x + 7.5, bw = right - bx - 0.6;
    if (!several) l.put(S.view?.title || 'Untitled', x + 0.5, 2.4, { color: BAR.text, weight: 500, w: bx - x - 1.2 });
    l.box(bx, 0.65, bw, 3.5, { r: 0.35, fill: '#ffffff' }); l.put(['Search by name, account, or ARN', 'Search by name or ARN', 'Search by name'].find(t => measure(t, Math.round(T.body * 36), 400) / 36 <= bw - 4.1) || 'Search', bx + 0.9, 2.4, { color: '#757575', w: bw - 4 }); l.glyph('Magnify', bx + bw - 1.7, 2.4, 1.9, '#757575'); l.zone('search', bx, 0.65, bw, 3.5, { do: cmd('search'), tip: 'Search' });
    const on = m.G.doc.result.on; if (on) l.box(right, 0.75, fw, 3.3, { r: 0.35, fill: C.coral }); else l.box(right, 0.75, fw, 3.3, { r: 0.35, line: '#6d747d' }); l.put('FOCUS', right + fw / 2, 2.4, { size: T.label, weight: 500, align: 'center', color: '#ffffff' }); l.zone('focus', right, 0.75, fw, 3.3, { do: cmd('focus.toggle'), tip: 'Dim everything outside the last query' });
    if (closed) { x = right + fw + 0.2; icon({ id: 'open-selection', icon: 'DockLeft', tip: 'Open selection panel', do: cmd('pref', { key: 'selPanel', value: 'auto' }) }); }
  },
};

const PANELS = [['filters', 'Filters', 'FilterVariant'], null, ['design', 'Design', 'PaletteOutline'], ['layout', 'Layout', 'GraphOutline'], null, ['nodegroup', 'Node grouping', 'SelectGroup', 'Groups'], ['edgegroup', 'Edge grouping', 'VectorLink', 'Edges'], null, ['queries', 'Queries', 'CodeBraces']];
const DOCK = 5.2; // height of the row under the graph
/** As wide as its name, so none is cut short. */
export const keyW = label => Math.max(3.1, Math.ceil(measure(label, Math.round(T.small * 36), 400) / 3.6 + 2) / 10);
/** An icon over its name: how every button of the dock looks. */
export function barKey(l, o, x, w) {
  const ink = o.off ? BAR.off : o.on ? '#ffffff' : BAR.text; if (o.on) l.box(x + 0.1, 0.55, w - 0.2, DOCK - 1.1, { r: 0.4, fill: l.C.tealFill }); l.glyph(o.icon, x + w / 2, 1.95, 1.9, ink); if (o.dot) l.box(x + w / 2 + 0.7, 0.85, 0.7, 0.7, { r: 0.35, fill: l.C.teal }); l.put(o.label, x + w / 2, 3.75, { size: T.small, color: ink, align: 'center', w: w - 0.1 }); l.zone(o.id, x, 0.4, w, DOCK - 0.8, o);
}
const toolbar = {
  name: 'toolbar', slot: 'toolbar', look: 'bar', size: () => [PANELS.reduce((a, p) => a + (p ? keyW(p[3] || p[1]) : 0.2), 0.8), DOCK], pad: 0.4, typing: 'hide',
  layout(l, m) { let x = l.x; for (const p of PANELS) { if (!p) { l.box(x + 0.08, 1.1, 0.05, DOCK - 2.2, { r: 0, fill: BAR.line }); x += 0.2; continue; } const [name, tip, icon, label = tip] = p; barKey(l, { id: name, icon, label, tip, on: m.panel === name, dot: name === 'filters' && hasFilters(m.G.doc), do: cmd('panel', { name }) }, x, keyW(label)); x += keyW(label); } },
};

// One row: what each trigger press does, then Close and the list of commands. Undo and Redo stand in the top bar, on
// X and Y, and nowhere twice.
const TOOLS = [['point', 'Point', 'CrosshairsGps'], ['add', 'Add', 'PlusBoxMultipleOutline'], ['lasso', 'Lasso', 'Lasso'], ['edge-lasso', 'Edge lasso', 'VectorPolyline'], ['brush', 'Brush', 'Brush']];
function stripCells(m) {
  const { S } = m, plain = m.data?.kind === 'mouse';
  const tool = S.mode?.tool || 'point';
  return [...TOOLS.map(([name, label, icon]) => ({ id: name, label, icon, tip: label, on: tool === name, do: cmd('tool', { name }) })), { id: 'peel', label: 'Peel', icon: 'Eye', tip: 'Peel away what is in front', on: !!S.mode?.peel, do: cmd('peel', { depth: S.mode?.peel ? null : 0.2 }) },
    { id: 'close', label: 'Close', icon: 'Close', tip: 'Close the newest thing: menu, dialog, tool, selection', do: cmd('close') }, { id: 'commands', label: 'Commands', icon: 'FormatListBulleted', tip: 'Every command, by name', do: cmd('commands') }, { id: 'exit', label: plain ? '2D page' : 'Exit VR', icon: 'Home', do: cmd('exit') }];
}
const strip = {
  name: 'strip', slot: 'strip', look: 'bar', size: m => [0.8 + stripCells(m).reduce((a, c) => a + keyW(c.label), 0), DOCK], pad: 0.4, typing: 'hide',
  layout(l, m) {
    let x = l.x; for (const o of stripCells(m)) {
      const w = keyW(o.label); barKey(l, o, x, w); x += w;
    }
  },
};

// Minus and plus are always there and never move; pointing at them adds the rest above.
const HALF = 3.1, STEP = 3.4, zoom = {
  name: 'zoom', slot: 'zoom', look: 'bar', fold: 'zoom', size: (m, host) => [2 * HALF + 0.2, host?.folded ? STEP + 0.2 : 3 * STEP + 0.2], pad: 0.1, typing: 'hide',
  layout(l, m) {
    const key = (o, col, row, w = HALF) => l.iconKey({ bar: true, size: 2, ...o }, l.x + col * HALF, l.ph - 0.1 - (row + 1) * STEP, w, STEP);
    key({ id: 'zoom-out', icon: 'Minus', tip: 'Zoom out', repeat: true, live: true, do: cmd('zoom', { by: 1 / 1.35 }) }, 0, 0); key({ id: 'zoom-in', icon: 'Plus', tip: 'Zoom in', repeat: true, live: true, do: cmd('zoom', { by: 1.35 }) }, 1, 0); if (l.host.folded) return;
    key({ id: 'fit', icon: 'ArrowExpandAll', tip: 'Fit', do: cmd('fit') }, 0, 1); key({ id: 'locate', icon: 'CrosshairsGps', tip: 'Locate', do: cmd('locate') }, 1, 1); key({ id: 'minimap', icon: 'MapOutline', tip: 'Minimap', on: !!m.S.prefs?.minimap, do: cmd('minimap') }, 0, 2, 2 * HALF);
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
  const age = m.cacheText; if (age) out.push({ id: 'cache', text: age, tip: 'Saved data schema. ' + (gate(m, 'cacheRefresh') || 'Press to refresh it.'), off: gate(m, 'cacheRefresh'), do: cmd('cache.refresh') });
  return out;
}
/** The status chips of a model, folded into one short line until they are pointed at. What went wrong or is running shows at once. */
export function statusPanel(chips) {
  const k = Math.round(T.small * 36), wide = c => measure(c.text, k, 400) / 36 + (c.icon ? 1.7 : 0) + 1.3, short = m => {
    const all = chips(m), n = counts(m.G.doc).nodes, run = all.find(c => c.id === 'busy'); return run ? { text: run.text, color: 'teal' } : { text: plural(n, 'node') }; // whether it is saved is said in words, one level deeper: a warning sign next to the count read as a warning about the count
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
const DOT = 1.4, ACROSS = 4, legend = {
  name: 'legend', slot: 'legend', look: 'bar', fold: 'about', pad: 0.4, typing: 'hide', show: m => m.G.doc.nodes.size > 0 && m.style.families(m.G).length > 0,
  size(m, host) { const all = m.style.families(m.G), k = Math.round(T.small * 36); if (host?.folded) return [ACROSS * DOT + 0.8, Math.ceil(Math.min(12, all.length) / ACROSS) * DOT + 0.7]; const w = Math.max(...all.map(f => measure(f.label, k, 400) / 36 + measure(num(f.count), k, 400) / 36)) + 3.8; return [w * Math.ceil(all.length / 8) + 0.8, 0.8 + 3 * Math.min(8, all.length)]; },
  layout(l, m) {
    const all = m.style.families(m.G); if (l.host.folded) { all.slice(0, 12).forEach((f, i) => l.box(0.5 + (i % ACROSS) * DOT, 0.45 + Math.floor(i / ACROSS) * DOT, 1.15, 1.15, { r: 0.58, fill: f.shown ? f.color : null, line: f.shown ? null : BAR.off, lw: 0.1 })); l.zone('open', 0, 0, l.pw, l.ph, { tip: 'Legend: the families on the canvas' }); return; }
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
