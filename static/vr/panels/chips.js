// What a running tool says and asks: the chip of the loop, the brush, peel and a badge pull, the history card, and the coach.
// m.S.chip = { kind: 'loop' | 'draw' | 'brush' | 'peel' | 'pull' | 'peek', ... } or null. m.S.past = { steps, at, labels } while X is held.
import { BAR, T, num, plural } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), cm = m => `${Math.round(m * 100)} cm`;
const PARTS = {
  peek: c => [c.text, { id: 'about', text: c.sub, wide: 22 }],
  draw: c => [`${plural(c.nodes, 'node')} · ${plural(c.links, 'link')}`],
  loop: c => [c.text, { id: 'other', label: c.mode === 'node' ? 'Links instead' : 'Nodes instead', do: cmd('loop.other') }, { id: 'add', label: 'Add to selection', off: c.added ? 'Already added' : null, do: cmd('loop.add') }],
  brush: c => [`Brush ${cm(c.radius)}`, { id: 'less', icon: 'Minus', repeat: true, do: cmd('brush.size', { by: 1 / 1.25 }) }, { id: 'more', icon: 'Plus', repeat: true, do: cmd('brush.size', { by: 1.25 }) }],
  peel: c => [c.count ? `${num(c.count)} in front hidden` : 'Nothing hidden yet', { id: 'depth', slide: c }, { id: 'close', icon: 'Close', do: cmd('peel', { depth: null }) }],
  pull: c => [c.wait ? 'Counting neighbors…' : c.label ? `${c.label}${c.count == null ? '' : ` · ${num(c.count)}`}` : 'Pull to a category', { id: 'fewer', icon: 'Minus', repeat: true, do: cmd('pull.amount', { by: -1 }) }, { id: 'most', text: `up to ${num(c.amount)}` }, { id: 'more', icon: 'Plus', repeat: true, do: cmd('pull.amount', { by: 1 }) }],
};
const DEEP = 3, SHALLOW = 0.2;

// passing: it comes and goes, so the graph does not make room for it. Brush and peel stay on, and get room.
export const chip = {
  name: 'chip', passing: m => !['brush', 'peel'].includes(m.S.chip?.kind), slot: 'status', look: 'bar', size: m => [m.S.chip?.kind === 'loop' ? 44 : m.S.chip?.kind === 'peek' ? 40 : m.S.chip?.kind === 'draw' ? 22 : 36, 4.2], pad: 0.5, close: false, at: { az: 0, el: -18.9, bottom: null, flank: 0, above: null, dist: 0.96, order: 18, side: false }, show: m => !!m.S.chip && !!PARTS[m.S.chip.kind],
  layout(l, m) {
    const c = m.S.chip; if (!c) return; const [text, ...rest] = PARTS[c.kind](c), h = 3.4, y = 0.4; let x = l.pw - 0.5;
    for (const o of rest.reverse()) {
      if (o.slide) { x -= 13; l.within(x, 12.6, () => l.slider('depth', { min: SHALLOW, max: DEEP, step: 0.05, value: c.depth, pick: v => cmd('peel', { depth: v }), live: v => cmd('peel', { depth: v }) })); continue; }
      if (o.text) { const w = o.wide || 7; x -= w; l.put(o.text, x + w / 2, l.ph / 2, { color: BAR.muted, align: 'center', size: T.small, w: w - 0.4 }); continue; }
      const w = o.icon ? 3.4 : o.label.length * 0.68 + 1.8; x -= w; if (o.icon) l.iconKey({ bar: true, size: 1.9, ...o }, x, y, w, h); else { l.box(x + 0.15, y + 0.2, w - 0.3, h - 0.4, { r: 0.4, line: BAR.line, lw: 0.08 }); l.put(o.label, x + w / 2, l.ph / 2, { color: o.off ? BAR.off : BAR.text, align: 'center', weight: 500, size: T.label, w: w - 0.8 }); l.zone(o.id, x, y, w, h, o); }
    }
    l.put(text, 1.2, l.ph / 2, { color: BAR.text, weight: 500, w: x - 1.6 });
  },
};

export const past = {
  name: 'past', passing: true, slot: 'status', look: 'bar', title: 'History', close: false, size: [34, 'auto'], max: 28, at: { az: 0, el: 1, bottom: null, flank: 0, above: null, dist: 0.92, order: 20, side: false }, show: m => !!m.S.past,
  layout(l, m) {
    const p = m.S.past; if (!p) return; const to = Math.max(0, Math.min(p.labels.length, p.at + p.steps)), from = Math.max(0, Math.min(to - 3, p.labels.length - 7));
    for (let i = from; i <= Math.min(p.labels.length, from + 7); i++) {
      const y = l.y, text = i ? p.labels[i - 1] : 'The start'; if (i === to) l.box(l.x, y + 0.1, l.w, 2.8, { r: 0.4, fill: l.C.tealFill }); l.put(text[0].toUpperCase() + text.slice(1), l.x + 0.9, y + 1.5, { color: i === to ? '#ffffff' : i <= to ? BAR.text : BAR.off, weight: i === to ? 600 : 400, w: l.w - 7 }); if (i === p.at) l.put('now', l.x + l.w - 0.9, y + 1.5, { align: 'right', size: T.small, color: BAR.muted }); l.y += 3;
    }
    l.put(to === p.at ? 'Move the hand left for back, right for forward' : `${plural(Math.abs(to - p.at), 'step')} ${to < p.at ? 'back' : 'forward'}. Let go to use it`, l.x + 0.9, l.y + 1.1, { size: T.small, color: BAR.muted, w: l.w - 1.6 }); l.y += 2.2;
  },
};

export const coach = {
  name: 'coach', slot: 'status', aside: true, title: m => m.data.coach ? `Step ${m.data.coach.step} of ${m.data.coach.of}` : 'Learn', icon: 'HelpCircleOutline', size: [24, 'auto'], close: false, at: { az: 35, el: 6, bottom: null, flank: 0, above: null, dist: 1, order: 9, side: true, level: false }, show: m => !!m.data.coach && !m.S.mode?.dialog && !m.panel,
  layout(l, m) {
    const c = m.data.coach; if (!c) return; if (c.praise) l.note(c.praise); l.heading(c.title); l.text(c.text, { lines: 6 }); l.gap(0.4);
    for (const b of [c.buttons.slice(0, 2), c.buttons.slice(2)]) if (b.length) l.buttons(b.map(q => ({ id: q.id, label: q.label, off: q.disabled ? 'This is the first step' : null, tone: q.id === 'skip' ? 'primary' : 'plain', do: q.run })), { align: 'fill' });
  },
};

export default [chip, past, coach];
