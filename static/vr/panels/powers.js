// Powers: the list to choose one from, and the bar that takes the place of the dock while one runs.
import { canUse, DISCIPLINES, disciplineOf, homeOf, inRoom, pinned, powerOf, ROW } from '../powers.js';
import { barKey, keyW as narrow } from './_frame.js';
import { BAR, T, inkOn, measure } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), DOCK = 5.2, keyW = label => narrow(label) + 0.7; // these labels are longer than those of the dock, and would touch
let app = null; const light = l => l.host.theme === 'light';
const PINS = d => `${d.id}Pins`;
/** Every skill: the disciplines at the left, the cards of the chosen one at the right. A long discipline has pins, that say which six stand on the wrist. */
export const picker = {
  name: 'powers', slot: 'dialog', beside: true, title: 'Powers and skills', icon: 'AutoFix', size: [66, 42], start(a) { app = a; }, state: () => ({ d: null }),
  layout(l, m) {
    const s = l.state, C = l.C, room = m.S.room || 'graph', d = disciplineOf(s.d || m.S.prefs?.discipline), pins = d.list.length > ROW ? pinned(d, m.S.prefs?.[PINS(d)]) : null, side = 17.5, top = l.y; let y = top;
    for (const q of DISCIPLINES) { const on = q === d, ink = on ? inkOn(q.color) : C.text; l.box(l.x, y, side, 5.2, { r: 0.6, fill: on ? q.color : C.raised, line: q.color, lw: 0.08 }); l.glyph(q.icon, l.x + 1.9, y + 2.6, 2.3, on ? ink : q.color); l.put(q.label, l.x + 3.7, y + 2.6, { weight: 600, color: ink, w: side - 6.2 }); l.put(String(q.list.length), l.x + side - 0.8, y + 2.6, { size: T.small, weight: 600, align: 'right', color: on ? ink : C.muted }); l.zone('tab/' + q.id, l.x, y, side, 5.2, { shape: 0.6, do: () => { s.d = q.id; return cmd('discipline', { id: q.id }); } }); y += 5.9; }
    l.within(l.x, side, () => { l.y = y + 0.6; l.hint(room === 'model' ? 'They change only the picture. Exit on your wrist, B or Y puts the wall back.' : 'They change only the picture, and know only what is on your canvas. Exit on your wrist, B or Y ends them.', { lines: 7 }); });
    const x0 = l.x + side + 1.2, w = (l.w - side - 2.2) / 2, h = 5.9; y = top; if (pins) { l.put(`First on your wrist: ${pins.length} of ${d.list.length}`, x0, y + 0.7, { size: T.small, weight: 600 }); l.put('Press a pin to put a skill first', l.x + l.w, y + 0.7, { size: T.small, align: 'right', color: C.muted }); y += 1.9; }
    d.list.map(p => inRoom(p, room)).forEach((p, i) => {
      const x = x0 + (i % 2) * (w + 1), cy = y + Math.floor(i / 2) * (h + 0.6), off = canUse(p, room) ? null : room === 'model' ? 'That works on your graph' : 'That works in the data schema', on = m.S.power === p.name, there = pins?.includes(p.name), tw = w - 5.3 - (pins ? 3.4 : 0.5);
      l.box(x, cy, w, h, { r: 0.6, fill: on ? C.tealFill : C.field || C.line, line: there ? d.color : null, lw: 0.1 }); l.glyph(p.icon, x + 2.5, cy + h / 2, 2.8, off ? C.muted : on ? '#ffffff' : light(l) ? C.text : d.color); l.put(p.label, x + 4.8, cy + 1.35, { weight: 600, color: off ? C.muted : on ? '#ffffff' : C.text, w: tw });
      l.within(x + 4.8, tw, () => { const was = l.y; l.y = cy + 2.3; l.text(off || p.sample || p.line, { size: T.small, color: on ? '#ffffff' : C.muted, lines: 2 }); l.y = was; });
      l.zone('power/' + p.name, x, cy, w - (pins ? 3.2 : 0), h, { off, do: [{ close: true }, cmd('power', { name: p.name })] });
      if (pins) { const px = x + w - 1.75; l.box(px - 1.25, cy + h / 2 - 1.25, 2.5, 2.5, { r: 1.25, fill: there ? d.color : null, line: there ? d.color : C.muted, lw: 0.1 }); l.glyph('PinTack', px, cy + h / 2, 1.7, there ? inkOn(d.color) : C.muted); l.zone('pin/' + p.name, x + w - 3.1, cy, 3.1, h, { tip: there ? 'It stands on your wrist' : 'Put it on your wrist, in place of the one chosen longest ago', do: cmd('discipline.pin', { name: p.name }) }); }
    });
  },
  commands: {
    /** Opens another tab on the wrist, and keeps it. by: the one before or after it, all the way round. */
    discipline({ id, by }, a) { const now = DISCIPLINES.indexOf(disciplineOf(a.S.prefs?.discipline)), d = by ? DISCIPLINES[(now + by + DISCIPLINES.length) % DISCIPLINES.length] : disciplineOf(id); if (d !== DISCIPLINES[now]) { a.S.morePowers = null; a.setPref('discipline', d.id); a.cue('notch'); } return true; },
    /** Turns the page of a long discipline on the wrist, there and back. */
    'discipline.more'(_, a) { const d = disciplineOf(a.S.prefs?.discipline); if (d.list.length <= ROW) return false; a.S.morePowers = a.S.morePowers === d.id ? null : d.id; a.cue('notch'); a.touch(); return true; },
    /** Puts a skill on the wrist. The one that was chosen longest ago makes room. */
    'discipline.pin'({ name }, a) { const d = homeOf(name), pins = pinned(d, a.S.prefs?.[PINS(d)]); if (pins.includes(name)) return a.refuse('It stands on your wrist. Press the pin of another one to swap'); const kept = (a.S.prefs?.[PINS(d)] || pins).filter(n => pins.includes(n)), out = kept[0], label = n => powerOf(n)?.label; a.setPref(PINS(d), [...kept.slice(1), name]); a.cue('select'); a.say(`${label(name)} is on your wrist, in place of ${label(out)}`); return true; },
    /** Starts a power, or ends it when it runs. Without a name: ends the one that runs. */
    power({ name, ...args } = {}, a) { if (!name) { a.powers.stop(); return true; } a.ui.closeMenu(); a.ui.close('powers'); const home = homeOf(name).id; if (a.S.prefs?.discipline !== home) a.setPref('discipline', home); return a.powers.name === name && !args.again ? a.powers.stop() : a.powers.start(name, args); },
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
let room = 0, whose = null; const textW = b => { const p = powerOf(app?.S.power), w = Math.max(measure(b.text || p?.label || '', Math.round(T.body * 36), 600), measure(b.sub || '', Math.round(T.small * 36), 400)) / 36; if (whose !== app?.powers.on) { whose = app?.powers.on; room = 0; } return room = Math.max(room, Math.min(26, Math.max(12, Math.ceil((w + 0.6) / 2) * 2))); }; // in steps, and never narrower while the same power runs: Exit must not move away under a hand because the words changed
const keysOf = b => [...(b.keys || []).map(k => ({ ...k, tip: k.tip || k.label, do: cmd('power.key', { id: k.id }) })), { id: 'close', label: 'Exit', icon: 'Close', tip: 'End this power. Everything goes back', do: cmd('power') }];
/** The way out for who wears no display on the wrist, see exit.js. All of it is the key. */
export const exit = {
  name: 'exit', slot: 'exit', look: 'none', pad: 0, close: false, size: [17, 6.4],
  layout(l, m) {
    const w = l.pw, h = l.ph, p = powerOf(m.S.power); l.box(0.1, 0.1, w - 0.2, h - 0.2, { r: h / 2, fill: '#14171b', line: '#f3ead7', lw: 0.16 }); l.box(0.75, 0.75, h - 1.5, h - 1.5, { r: h / 2, fill: '#f3ead7' }); l.glyph('Close', h / 2, h / 2, 3, '#14171b');
    l.put('Exit', h + 0.2, 2.35, { size: 2.2, weight: 600, color: '#ffffff' }); l.put(p?.label || '', h + 0.2, 4.4, { size: T.label, color: BAR.muted, w: w - h - 1.4 }); l.zone('exit', 0, 0, w, h, { shape: h / 2, do: cmd('power') });
  },
};
