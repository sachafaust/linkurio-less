// The display on the wrist: where one is in the graph, four keys, and three pockets that keep nodes. And the card of a node that was
// fetched to the hand. carry.js says when they show and where they hang; data.wrist = { on, card, holding, target, pockets, reason }.
import { shortcut } from '../shortcuts.js';
import { T, fit, measure, num, wrap } from './_kit.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), W = 22, PADDING = 0.9, KEY = 5.2, NEEDS_TWO = 'Keep a second node first';
const w = m => m.data?.wrist, wide = (s, size, weight) => measure(s, Math.round(size * 36), weight) / 36;
const mine = (m, p) => p.source.id === m.S.source?.id, usable = m => w(m).pockets.map((p, i) => (p && mine(m, p) ? i : -1)).filter(i => i >= 0);
const why = m => (m.S.online === false ? m.S.down || 'Not connected' : null), pathKey = m => !w(m).holding && usable(m).length > 1;

/** What the first line calls the place one is in. */
export function placeName(m) {
  const { S } = m; if (S.room === 'model') return 'Data model'; if (S.view?.saved && S.view.title) return S.view.title; return m.data?.scenes?.find(s => s.id === S.scene)?.label || S.source?.label || 'No data source';
}
/** The numbers: [value, what it counts]. */
export function numbers(m) {
  const { S } = m, at = m.history?.at ?? 0, d = m.data?.datamodel, picked = (m.sel?.nodes.size || 0) + (m.sel?.edges.size || 0), steps = [num(at), at === 1 ? 'step to undo' : 'steps to undo'];
  if (S.room !== 'model') { const n = m.G.counts?.nodes ?? m.G.nodes.length; return [[num(n), n === 1 ? 'node' : 'nodes'], [num(picked), 'selected'], steps]; }
  const n = m.G.nodes.length, area = d?.area === '*' ? 'All' : d?.area ? d.known?.areas?.find(a => a.id === d.area)?.label || d.area : 'Your data'; return [[num(n), n === 1 ? 'category' : 'categories'], [num(picked), 'selected'], [area, 'on show']];
}
function head(l, m) {
  const C = l.C, bad = why(m), busy = m.S.busy?.label, right = busy || (bad ? 'Not connected' : 'Connected'), y = l.y + 0.9, rw = Math.min(wide(right, T.small, 500) + 0.1, l.w * 0.5); l.box(l.x + 0.1, y - 0.42, 0.84, 0.84, { r: 0.42, fill: bad ? C.coral : C.teal });
  l.put(right, l.x + l.w, y, { size: T.small, weight: 500, align: 'right', color: bad ? C.err : busy ? C.teal : C.muted, w: rw }); l.put(placeName(m), l.x + 1.5, y, { size: T.head, weight: 600, w: l.w - rw - 2.1 }); l.y += 2.1; if (bad) l.hint(bad, { lines: 2, color: C.err });
}
function counts(l, m) {
  const all = numbers(m), each = all.map(([a, b]) => Math.max(wide(a, /\d/.test(a) ? 2.5 : 1.5, 600), wide(b, T.small, 400))), room = Math.max(0.4, (l.w - each.reduce((a, b) => a + b, 0)) / 2); let x = l.x;
  all.forEach(([a, b], i) => { const long = !/^\d/.test(a); const most = i === 2 ? l.x + l.w - x + 0.2 : each[i] + 0.2; l.put(a, x, l.y + 1.35, { size: long ? 1.5 : 2.5, weight: 600, w: most }); l.put(b, x, l.y + 3.2, { size: T.small, color: l.C.muted, w: most }); x += each[i] + room; }); l.y += 4.3;
}
function keys(l, m) {
  const list = m.S.prefs?.wristKeys || [], gap = 0.5, kw = (l.w - gap * 3) / 4, C = l.C;
  list.slice(0, 4).forEach((name, i) => { const s = shortcut(name, m), x = l.x + i * (kw + gap), ink = s.off ? C.off : C.text; l.box(x, l.y, kw, KEY, { r: 0.6, fill: C.raised, line: C.edge }); const { lines } = wrap(s.label, (kw - 0.4) * 36, Math.round(T.small * 36), 500, 2), two = lines.length > 1; l.glyph(s.icon, x + kw / 2, l.y + (two ? 1.4 : 1.8), 2, ink); lines.forEach((t, k) => l.put(t, x + kw / 2, l.y + (two ? 3.1 + k * 1.3 : 4), { size: T.small, weight: 500, align: 'center', color: ink, w: kw - 0.3 })); l.zone(`key/${i}`, x, l.y, kw, KEY, { do: s.run, off: s.off, shape: 0.6 }); });
  l.y += KEY + 0.7;
}
const named = (l, text, x, y, room, color) => l.put(text, x, y, { size: T.small, weight: 500, align: 'center', color, w: room });
function pockets(l, m) {
  const d = w(m), C = l.C, big = d.holding, choose = l.state.choose, h = big ? 6.6 : 5.2, gap = 0.5, pw = (l.w - gap * 2) / 3, r = big ? 1.9 : 1.5;
  d.pockets.forEach((p, i) => {
    const x = l.x + i * (pw + gap), y = l.y, cx = x + pw / 2, cy = y + r + 0.55, here = p && mine(m, p), lit = d.target === i, on = choose?.includes(i), look = p && m.style.node(p.node), name = p && m.style.nodeCaption(p.node);
    l.box(x, y, pw, h, { r: 0.6, fill: lit || on ? C.tealSoft : null, line: lit || on ? C.teal : big ? C.muted : C.line, lw: lit ? 0.16 : 0.08 });
    if (p) l.medal(cx, cy, r, here ? look : { ...look, color: '#565c67' }); else if (big) { l.box(cx - r, cy - r, r * 2, r * 2, { r, line: lit ? C.teal : C.muted, lw: 0.1 }); l.glyph('Plus', cx, cy, 1.6, lit ? C.teal : C.muted); } else l.box(cx - r, cy - r, r * 2, r * 2, { r, line: C.edge, lw: 0.1 });
    named(l, lit ? (p && d.replaces ? 'Replace' : 'Let go') : p ? name : 'empty', cx, y + h - 0.95, pw - 0.6, lit ? C.teal : p && here ? C.text : C.muted);
    if (big) { l.zone(`pocket/${i}`, x, y, pw, h, { shape: 0.6 }); return; } if (p) { l.glyph('Close', x + pw - 1.05, y + 1.05, 1.1, C.muted); l.zone(`empty/${i}`, x + pw - 2.2, y, 2.2, 2.3, { do: cmd('pocket.empty', { i }), tip: `Empty this pocket` }); }
    const away = p && !here ? `From ${p.source.label}. Switch the data source to use it` : null;
    l.zone(`pocket/${i}`, x, y, pw, h, { shape: 0.6, off: p ? away : 'Empty. Flick a node to your hand, and let go here', tip: p ? `${name} · ${p.node.category}. Press to go to it, or pull it out` : null, pull: p && !away && !choose ? { pocket: i } : null, out: true, do: choose ? () => pickTwo(l.state, i) : cmd('pocket.take', { i }) });
  }); l.y += h + 0.6;
}
/** With three pockets filled one says which two. */
function pickTwo(s, i) { s.choose = s.choose.includes(i) ? s.choose.filter(k => k !== i) : [...s.choose, i]; if (s.choose.length < 2) return; const [a, b] = s.choose; s.choose = null; return cmd('pocket.path', { a, b }); }
function between(l, m) {
  const all = usable(m), s = l.state; if (s.choose && all.length < 3) s.choose = null; const start = () => { if (s.choose) s.choose = null; else if (all.length > 2) s.choose = []; else return cmd('pocket.path', { a: all[0], b: all[1] }); };
  l.key({ id: 'path', label: s.choose ? (s.choose.length ? 'Now press the other one' : 'Press two pockets') : 'Path between them', as: true, icon: 'VectorPolyline', on: !!s.choose, off: all.length < 2 ? NEEDS_TWO : null, do: start }, l.x, l.y, l.w, 3.2); l.y += 3.2;
}
export const display = {
  name: 'wrist', slot: 'wrist', look: 'none', pad: PADDING, close: false, show: m => !!w(m)?.on, state: () => ({ choose: null }),
  size: m => (w(m)?.holding ? [W, PADDING * 2 + 2.1 + 6.6 + 0.2] : [W, PADDING * 2 + 2.1 + (why(m) ? 0.25 + 1.48 * wrap(why(m), (W - 2 * PADDING) * 36, Math.round(T.small * 36), 400, 2).lines.length : 0) + 4.3 + KEY + 0.7 + 5.2 + (pathKey(m) ? 3.8 : 0)]),
  layout(l, m) {
    l.box(0.1, 0.1, l.pw - 0.2, l.ph - 0.2, { r: 1.1, fill: l.host.theme === 'light' ? l.C.card : '#14171b', line: l.C.teal, lw: 0.12 });
    if (w(m).holding) { l.put('Keep it in a pocket', l.x + 0.2, l.y + 0.9, { size: T.head, weight: 600, w: l.w - 0.4 }); l.y += 2.1; pockets(l, m); } else { head(l, m); counts(l, m); keys(l, m); pockets(l, m); if (pathKey(m)) between(l, m); }
    l.zone('back', 0, 0, l.pw, l.ph, {}); // the rest of it stops a ray too
  },
};

// The card beside a node in the hand. No ray meets it.
const facts = m => w(m)?.card?.facts || [];
export const card = {
  name: 'fetched', slot: 'wrist', look: 'none', pad: 0.9, close: false, passing: true, show: m => !!w(m)?.card, size: m => [19, 4.9 + facts(m).length * 1.7 + (w(m)?.card?.hint ? 1.8 : 0)],
  layout(l, m) {
    const c = w(m).card, C = l.C, r = c.medal ? 1.45 : 0; l.box(0.1, 0.1, l.pw - 0.2, l.ph - 0.2, { r: 0.8, fill: l.host.theme === 'light' ? C.card : '#14171b', line: C.teal, lw: 0.12 }); if (c.medal) l.medal(l.x + r + 0.1, l.y + r + 0.05, r, c.medal); const x = l.x + (r ? 2 * r + 0.8 : 0.1), room = l.x + l.w - x;
    l.put(c.title, x, l.y + 0.75, { size: T.head, weight: 600, w: room }); l.put(c.sub, x, l.y + 2.35, { size: T.small, color: C.muted, w: room }); l.y += 3.6;
    const kw = Math.min(l.w * 0.45, Math.max(0, ...facts(m).map(([k]) => wide(k, T.small, 400))) + 0.8); for (const [k, v] of facts(m)) { l.put(fit(k, (kw - 0.4) * 36, Math.round(T.small * 36)), l.x + 0.1, l.y + 0.75, { size: T.small, color: C.muted }); l.put(v, l.x + kw, l.y + 0.75, { size: T.small, weight: 500, w: l.w - kw }); l.y += 1.7; }
    if (c.hint) l.put(c.hint, l.x + 0.1, l.y + 0.85, { size: T.small, color: C.teal, w: l.w - 0.2 });
  },
};

// ---------- commands ----------------------------------------------------------------------
const elsewhere = p => `From ${p.source.label}. Switch the data source to use it`, onCanvas = (app, id) => app.S.G.index.has(id) && !app.S.G.hidden[app.S.G.index.get(id)];
display.commands = {
  /** Keeps a node. i: the pocket it was let go over. Nothing changes on the canvas. */
  'pocket.put'({ id, i = -1 }, app) {
    const no = app.carry.reason(); if (no) return app.refuse(no); const n = app.S.room === 'model' ? null : app.S.doc.nodes.get(id); if (!n || n.kind !== 'node') return app.refuse('A pocket keeps a single node of your graph');
    const r = app.carry.pockets.put(n, app.S.source, i); app.say(r.out ? `In pocket ${r.i + 1}, in place of ${app.style.nodeCaption(r.out.node)}` : `In pocket ${r.i + 1}, on your wrist${app.carry.lone() ? '. It shows once both hands are there' : ''}`); app.touch(); return true;
  },
  /** Goes to a kept node, or puts it back on the canvas. to: the place in the graph it was pulled out to. */
  async 'pocket.take'({ i, to = null }, app) {
    const p = app.carry.pockets.list[i], { S } = app; if (!p) return app.refuse('That pocket is empty'); if (p.source.id !== S.source?.id) return app.refuse(elsewhere(p)); const { id } = p.node; if (S.room === 'model') { to = null; if (!await app.run(cmd('model.close'))) return false; }
    if (!onCanvas(app, id)) return app.ops.searchPick('node', p.node, { at: to }); if (!to) return app.run(cmd('goto', { id })); app.setSel({ nodes: new Set([id]), edges: new Set(), last: { kind: 'node', id } }); return app.ops.move([id], new Map([[id, to]]));
  },
  'pocket.empty'({ i }, app) { const p = app.carry.pockets.empty(i); if (!p) return app.refuse('That pocket is empty'); app.say(`Pocket ${i + 1} is empty`); app.touch(); return true; },
  /** The path between two kept nodes, by default the first two. What is not on the canvas is added first, and what is hidden is shown. */
  async 'pocket.path'({ a, b } = {}, app) {
    const { pockets } = app.carry, { S } = app, of = pockets.of(S.source?.id), two = [a ?? of[0], b ?? of.find(k => k !== (a ?? of[0]))].map(k => pockets.list[k]); if (!two[0] || !two[1] || two[0] === two[1]) return app.refuse(NEEDS_TWO); const other = two.find(p => p.source.id !== S.source?.id); if (other) return app.refuse(elsewhere(other));
    if (S.room === 'model' && !await app.run(cmd('model.close'))) return false; const gone = two.filter(p => !S.doc.nodes.has(p.node.id)); if (gone.length) { const r = await app.ops.searchAdd('node', gone.map(p => p.node)); if (!r?.ok) return false; }
    const ids = two.map(p => p.node.id); if (!ids.every(id => onCanvas(app, id))) await app.ops.reveal(ids); if (!ids.every(id => onCanvas(app, id))) return app.refuse('Your filters hide one of them');
    return app.run(cmd('path.find', { from: two[0].node.id, to: two[1].node.id }));
  },
};
