// Export data and Export image. A headset has no download folder, so a file goes to "Ready to download" on the page
// outside VR, where the browser can save it.
import { exportGraph, graphFiles } from '../store.js';
import { T, U, num } from './_kit.js';
import { MOST, develop, photograph, sizeOf } from './_picture.js';

const cmd = (name, args) => ({ cmd: name, args }), CLOSE = { close: true }, WAITS = 'The file waits under "Ready to download" on the page outside VR.';
const paths = new Map(), icon = name => { if (!paths.has(name)) { const d = globalThis.ICONS?.[name]; paths.set(name, d ? new Path2D(d) : null); } return paths.get(name); }; let app = null;

export const data = {
  name: 'export', slot: 'dialog', title: 'Export data', icon: 'Table', size: [40, 'auto'], state: a => ({ selected: !!a?.selected, format: 'csv' }),
  layout(l, m) {
    const s = l.state, none = m.sel.nodes.size || m.sel.edges.size ? null : 'Nothing selected';
    l.radio('what', [{ id: 'all', label: 'All visible data' }, { id: 'selected', label: 'Selected data only', off: none }], s.selected && !none ? 'selected' : 'all', id => { s.selected = id === 'selected'; });
    l.select('format', { label: 'Format', value: s.format, options: [{ id: 'csv', label: 'CSV (nodes.csv + edges.csv)' }, { id: 'json', label: 'JSON' }], pick: id => { s.format = id; } });
    l.hint(`Exports raw data only; colors and positions are not included. ${WAITS}`, { lines: 3 }); l.gap(0.4);
    l.buttons([{ id: 'cancel', label: 'Cancel', do: CLOSE }, { id: 'download', label: 'Download', tone: 'primary', off: m.G.nodes.length ? null : 'The canvas is empty', do: () => [{ answer: true }, cmd('export.rows', { selected: s.selected && !none, format: s.format })] }], { align: 'right' });
  },
  commands: {
    'export.data'(a, x) { void x.ui.ask('export', { selected: !!a.selected }); },
    'export.rows'(a, x) { const rows = exportGraph(x.S.G, a.selected ? x.S.sel : null, x.style); for (const f of graphFiles(rows, a.format)) x.store.addExport(f); x.say({ text: `Exported ${num(rows.nodes.length)} nodes and ${num(rows.edges.length)} edges. ${WAITS}`, ms: 5000, cue: 'arrive' }); },
  },
};

export const image = {
  name: 'export-image', slot: 'dialog', title: 'Export image', icon: 'ImageOutline', size: [50, 34], start(a) { app = a; },
  state: () => ({ area: 'full', scale: 2, bg: true, shot: app?.S.G?.nodes.length && app.style ? photograph(app) : null }),
  layout(l, m) {
    const s = l.state, C = l.C; if (!s.shot) { l.empty('The canvas is empty'); l.buttons([{ id: 'close', label: 'Close', do: CLOSE }], { align: 'right' }); return; }
    const sheet = s.area === 'full' ? s.shot.whole : s.shot.view, file = sizeOf(sheet, s.scale), side = 15, w = l.w - side - 0.8;
    l.footer(3.2, () => l.buttons([{ id: 'cancel', label: 'Cancel', do: CLOSE }, { id: 'export', label: 'Export PNG', tone: 'primary', do: () => [{ answer: true }, cmd('export.picture', { sheet, scale: s.scale, bg: s.bg, theme: m.theme })] }], { align: 'right' }));
    const h = l.room, y = l.y, k = Math.min((w - 0.2) * U / sheet.w, (h - 0.2) * U / sheet.h), pw = sheet.w * k / U, ph = sheet.h * k / U, px = l.x + (w - pw) / 2, py = y + (h - ph) / 2; l.box(l.x, y, w, h, { r: 0.35, line: C.line });
    l.draw(px, py, pw, ph, [s.area, s.bg, m.theme, Math.round(k * 1e4)].join(), (g, gw, gh) => { if (!s.bg) for (let x = 0; x * 18 < gw; x++) for (let r = 0; r * 18 < gh; r++) { g.fillStyle = (x + r) % 2 ? '#8a8a8a' : '#a4a4a4'; g.fillRect(x * 18, r * 18, 18, 18); } develop(g, sheet, k, { theme: m.theme, bg: s.bg, icon }); });
    l.within(l.x + w + 0.8, side, () => {
      l.select('area', { label: 'Area', value: s.area, options: [{ id: 'full', label: 'Whole graph' }, { id: 'view', label: 'Current view' }], pick: id => { s.area = id; } }); l.put('Size', l.x, l.y + 0.75, { size: T.small, color: C.muted }); l.y += 1.7;
      l.segment('size', [1, 2, 3].map(n => ({ id: n, label: n + 'x' })), s.scale, n => { s.scale = n; }); l.check('background', 'Background visible', s.bg, on => { s.bg = on; }); l.gap(0.4); l.hint(`Format: PNG, ${file.w} × ${file.h} pixels${file.k < s.scale - 1e-6 ? `. Made smaller: at most ${num(MOST)} a side, and what a headset can hold` : ''}`, { lines: 6 });
    });
  },
  commands: {
    'export.image'(a, x) { if (!x.S.G.nodes.length) return x.refuse('The canvas is empty'); void x.ui.ask('export-image', {}); return true; },
    async 'export.picture'(a, x) {
      const { k, w, h } = sizeOf(a.sheet, a.scale), c = Object.assign(document.createElement('canvas'), { width: w, height: h }); let blob = null; try { const g = c.getContext('2d'); if (g) { develop(g, a.sheet, k, { theme: a.theme, bg: a.bg, icon }); blob = await new Promise(done => c.toBlob(done, 'image/png')); } } finally { c.width = c.height = 0; }
      if (!blob) return x.refuse('This picture is too large for the headset. Choose a smaller size.'); x.store.addExport({ name: `graph-${Date.now()}.png`, type: 'image/png', data: blob, note: `${w} × ${h}` }); x.say({ text: `Exported a picture of ${w} × ${h} pixels. ${WAITS}`, ms: 5000, cue: 'arrive' }); return true;
    },
  },
};
export default [data, image];
