// Powers: the list to choose one from, and the bar that takes the place of the dock while one runs.
import { canUse, inRoom, POWERS, powerOf } from '../powers.js';
import { barKey, keyW as narrow } from './_frame.js';
import { BAR, T, measure } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), DOCK = 5.2, keyW = label => narrow(label) + 0.7; // these labels are longer than those of the dock, and would touch
let app = null;
export const picker = {
  name: 'powers', slot: 'dialog', beside: true, title: 'Powers', icon: 'AutoFix', size: [58, 37], start(a) { app = a; },
  layout(l, m) {
    const w = (l.w - 1) / 2, h = 7.1, room = m.S.room || 'graph'; l.hint(room === 'model' ? 'Special ways to look at the schema with your hands. They change only the picture. Exit on your wrist, B or Y puts the wall back.' : 'Special ways to handle the graph with your hands. They change only the picture. Exit on your wrist, B or Y ends them.');
    POWERS.map(p => inRoom(p, room)).forEach((p, i) => {
      const x = l.x + (i % 2) * (w + 1), y = l.y + Math.floor(i / 2) * (h + 0.6), off = canUse(p, room) ? null : room === 'model' ? 'That works on your graph' : 'That works in the data schema', on = m.S.power === p.name;
      l.box(x, y, w, h, { r: 0.6, fill: on ? l.C.tealFill : l.C.field || l.C.line }); l.glyph(p.icon, x + 2.6, y + h / 2, 2.8, off ? l.C.muted : on ? '#ffffff' : l.C.teal || l.C.text); l.put(p.label, x + 5.1, y + 1.7, { weight: 600, color: on ? '#ffffff' : l.C.text, w: w - 5.6 });
      l.within(x + 5.1, w - 5.8, () => { const was = l.y; l.y = y + 2.8; l.text(p.line, { size: T.small, color: on ? '#ffffff' : l.C.muted, lines: 2 }); l.y = was; });
      l.zone('power/' + p.name, x, y, w, h, { off, do: [{ close: true }, cmd('power', { name: p.name })] });
    });
  },
  commands: {
    /** Starts a power, or ends it when it runs. Without a name: ends the one that runs. */
    power({ name, ...args } = {}, a) { if (!name) { a.powers.stop(); return true; } a.ui.closeMenu(); a.ui.close('powers'); return a.powers.name === name && !args.again ? a.powers.stop() : a.powers.start(name, args); },
    'power.key'({ id }, a) { const k = a.powers.bar().keys?.find(x => x.id === id); if (!k || k.off) return false; k.do(); a.touch(); return true; },
  },
};
export const bar = {
  name: 'power', slot: 'strip', look: 'bar', pad: 0.4, room: null, show: m => !!m.S.power, typing: 'hide',
  size: () => { const b = app?.powers.bar() || {}; return [Math.max(30, textW(b) + keysOf(b).reduce((a, k) => a + keyW(k.label), 0) + 6.4), DOCK]; },
  layout(l, m) {
    const p = powerOf(m.S.power), b = app.powers.bar(); if (!p) return; l.glyph(p.icon, l.x + 2, DOCK / 2, 2.4, '#2dd4bf'); l.put(b.text || p.label, l.x + 4, b.sub ? 1.8 : DOCK / 2, { color: BAR.text, weight: 600, w: textW(b) }); if (b.sub) l.put(b.sub, l.x + 4, 3.55, { color: BAR.muted, size: T.small, w: textW(b) });
    let x = l.x + 4.6 + textW(b); for (const k of keysOf(b)) { const w = keyW(k.label); barKey(l, k, x, w); x += w; }
  },
};
const textW = b => { const p = powerOf(app?.S.power), w = Math.max(measure(b.text || p?.label || '', Math.round(T.body * 36), 600), measure(b.sub || '', Math.round(T.small * 36), 400)) / 36; return Math.min(26, Math.max(12, Math.ceil((w + 0.6) / 2) * 2)); }; // in steps, so that the keys do not move with every number
const keysOf = b => [...(b.keys || []).map(k => ({ ...k, tip: k.tip || k.label, do: cmd('power.key', { id: k.id }) })), { id: 'close', label: 'Exit', icon: 'Close', tip: 'End this power. Everything goes back', do: cmd('power') }];
/** The way out for who wears no display on the wrist, see exit.js. All of it is the key. */
export const exit = {
  name: 'exit', slot: 'exit', look: 'none', pad: 0, close: false, size: [17, 6.4],
  layout(l, m) {
    const w = l.pw, h = l.ph, p = powerOf(m.S.power); l.box(0.1, 0.1, w - 0.2, h - 0.2, { r: h / 2, fill: '#14171b', line: '#f3ead7', lw: 0.16 }); l.box(0.75, 0.75, h - 1.5, h - 1.5, { r: h / 2, fill: '#f3ead7' }); l.glyph('Close', h / 2, h / 2, 3, '#14171b');
    l.put('Exit', h + 0.2, 2.35, { size: 2.2, weight: 600, color: '#ffffff' }); l.put(p?.label || '', h + 0.2, 4.4, { size: T.label, color: BAR.muted, w: w - h - 1.4 }); l.zone('exit', 0, 0, w, h, { shape: h / 2, do: cmd('power') });
  },
};
