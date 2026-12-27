// The display on the wrist: where one is, the six layouts, four keys and three pockets that keep nodes. While a power runs it is the
// way out of it instead. And the card of a node that was fetched to the hand. carry.js says when they show and where they hang;
// data.wrist = { on, card, holding, target, row, pockets }.
import { powerOf } from '../powers.js';
import { shortcut } from '../shortcuts.js';
import { T, fit, inkOn, measure, num, plural, wrap } from './_kit.js';
import { lookCells, looks } from './_looks.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), W = 24, PADDING = 0.9, INNER = W - 2 * PADDING, GAP = 0.5, NEEDS_TWO = 'Keep a second node first';
const AT = { head: 1.9, looks: 3.1, look: 6, keys: 16.2, key: 4.8, row: 21.6, pocket: 4.4, exit: 7.2, tools: 11 }, GROUND = '#14171b'; // degrees from the top
let app = null;
const w = m => m.data?.wrist, wide = (s, size, weight) => measure(s, Math.round(size * 36), weight) / 36;
const mine = (m, p) => p.source.id === m.S.source?.id, usable = m => w(m).pockets.map((p, i) => (p && mine(m, p) ? i : -1)).filter(i => i >= 0);
const cell = i => { const kw = (INNER - GAP * 3) / 4; return [PADDING + i * (kw + GAP), kw]; }; // four columns, for the keys and for the pockets

/** What the first line calls the place one is in. */
export function placeName(m) {
  const { S } = m; if (S.room === 'model') return 'Data model'; if (S.view?.saved && S.view.title) return S.view.title; return m.data?.scenes?.find(s => s.id === S.scene)?.label || S.source?.label || 'No data source';
}
/** How much is on show: { text, short }. In the data model it says whether that is everything. short: the model had to leave something out. */
export function countOf(m) {
  const { S, G } = m; if (S.room !== 'model') return { text: plural(G.counts?.nodes ?? G.nodes.length, 'node'), short: false };
  const d = m.data?.datamodel, n = G.nodes.length, total = d?.model?.total ?? n, held = d?.model?.nodes?.size ?? n; if (d?.model?.left > 0) return { text: `${num(n)} of ${num(total)} categories`, short: true };
  if (n < held) return { text: `${num(n)} of ${num(held)} categories`, short: false }; if (d?.area && d.area !== '*') return { text: `${num(n)} in ${d.known?.areas?.find(a => a.id === d.area)?.label || d.area}`, short: false };
  return { text: !d?.area && d?.known ? `${num(n)} in your data` : `All ${plural(n, 'category', 'categories')}`, short: false };
}
/** Everything there is to read and to press on the wrist, as plain data: this panel draws from it, and so can another picture of the same display.
 *  It is made from m alone, also while the display is away. s: the state of the panel, which knows whether two pockets are being chosen.
 *  { open, face: 'menu' | 'pockets' (a node waits for one) | 'power', place, connected, busy: text or null, count: { text, short },
 *    looks: [{ id, label, on, working, off, tip, do }], keys: [{ id, label, icon, off, do }], row: the pockets are on show,
 *    pockets: [null | { name, category, look, here, away, chosen }], choosing: null or how many are chosen, path: { id, label, icon, on, off, do },
 *    target, replaces: where the node in the hand would go, power: null | { name, label, icon, exit: command, keys: [{ id, label, icon, on, off, do }] } }.
 *  off: why it cannot be pressed, or null. do: the command of a press. The ids are those of the zones. */
export function faceOf(m, s = {}) {
  const d = w(m), p = m.S.power ? powerOf(m.S.power) : null, all = usable(m), choose = all.length > 2 ? s.choose || null : null;
  return {
    open: !!d.on, face: d.holding ? 'pockets' : m.S.power ? 'power' : 'menu', place: placeName(m), connected: m.S.online !== false, busy: m.S.looking ? 'Arranging' : m.S.busy?.label || null, count: countOf(m), looks: looks(m), row: !!d.row, choosing: choose ? choose.length : null, target: d.target, replaces: !!d.replaces,
    keys: (m.S.prefs?.wristKeys || []).slice(0, 4).map((name, i) => { const k = shortcut(name, m); return { id: `key/${i}`, label: k.label, icon: k.icon, off: k.off || null, do: k.run }; }),
    pockets: d.pockets.map((q, i) => (q ? { name: m.style.nodeCaption(q.node), category: q.node.category, look: m.style.node(q.node), here: mine(m, q), away: mine(m, q) ? null : `From ${q.source.label}. Switch the data source to use it`, chosen: !!choose?.includes(i) } : null)),
    path: { id: 'path', label: choose ? choose.length ? 'Press one more' : 'Press two' : 'Path', icon: 'VectorPolyline', on: !!choose, off: all.length < 2 ? NEEDS_TWO : null, do: () => { if (s.choose) s.choose = null; else if (all.length > 2) s.choose = []; else return cmd('pocket.path', { a: all[0], b: all[1] }); } },
    power: m.S.power ? { name: m.S.power, label: p?.label || 'Power', icon: p?.icon || 'AutoFix', exit: cmd('power'), keys: tools().map(k => ({ id: `power/${k.id}`, label: k.label, icon: k.icon, on: !!k.on, off: k.off || null, do: cmd('power.key', { id: k.id }) })) } : null,
  };
}
function head(l, f) {
  const C = l.C, bad = !f.connected, { busy, count } = f, right = bad ? 'Not connected' : busy || count.text, rw = Math.min(wide(right, T.small, 500) + 0.1, INNER * 0.62);
  l.box(PADDING + 0.1, AT.head - 0.42, 0.84, 0.84, { r: 0.42, fill: bad ? C.coral : C.teal }); l.put(right, W - PADDING - 0.1, AT.head, { size: T.small, weight: 500, align: 'right', color: bad ? C.err : busy ? C.teal : count.short ? C.err : C.muted, w: rw }); l.put(f.place, 2.4, AT.head, { size: T.head, weight: 600, w: W - PADDING - rw - 3.1 });
}
/** One key: a glyph over its name, which may take two lines. */
function key(l, o, x, y, kw, h = AT.key) {
  const C = l.C, ink = o.off ? C.off : o.on ? '#ffffff' : C.text; l.box(x, y, kw, h, { r: 0.6, fill: o.on ? C.tealFill : C.raised, line: o.on ? C.teal : C.edge }); const { lines } = wrap(o.label, (kw - 0.4) * 36, Math.round(T.small * 36), 500, 2), two = lines.length > 1;
  l.glyph(o.icon, x + kw / 2, y + h * (two ? 0.26 : 0.365), two ? 1.7 : 2, ink); lines.forEach((t, k) => l.put(t, x + kw / 2, y + h * (two ? 0.56 : 0.76) + k * 1.22, { size: T.small, weight: 500, align: 'center', color: ink, w: kw - 0.3 })); l.zone(o.id, x, y, kw, h, { do: o.do, off: o.off, shape: 0.6 });
}
const keys = (l, f) => f.keys.forEach((o, i) => { const [x, kw] = cell(i); key(l, o, x, AT.keys, kw); });

// ---------- the pockets ----------
/** With three pockets filled one says which two. */
function pickTwo(s, i) { s.choose = s.choose.includes(i) ? s.choose.filter(k => k !== i) : [...s.choose, i]; if (s.choose.length < 2) return; const [a, b] = s.choose; s.choose = null; return cmd('pocket.path', { a, b }); }
function pockets(l, f) {
  const C = l.C, y = AT.row, h = AT.pocket, s = l.state, choose = f.choosing !== null; if (!choose) s.choose = null;
  f.pockets.forEach((p, i) => {
    const [x, kw] = cell(i), cx = x + kw / 2, on = p?.chosen;
    l.box(x, y, kw, h, { r: 0.6, fill: on ? C.tealSoft : null, line: on || choose && p?.here ? C.teal : p ? C.edge : C.line, lw: on ? 0.16 : 0.08 }); if (p) l.medal(cx, y + 1.65, 1.3, p.here ? p.look : { ...p.look, color: '#565c67' }); else l.box(cx - 1.1, y + 0.55, 2.2, 2.2, { r: 1.1, line: C.line, lw: 0.1 });
    l.put(p ? p.name : 'empty', cx, y + 3.62, { size: T.small, weight: 500, align: 'center', color: p?.here ? C.text : C.muted, w: kw - 0.5 });
    l.zone(`pocket/${i}`, x, y, kw, h, { shape: 0.6, off: p ? p.away : 'Empty. Flick a node to your hand, and let go here', tip: p ? `${p.name} · ${p.category}${choose ? '' : '. Press to go to it, or pull it out'}` : null, pull: p?.here && !choose ? { pocket: i } : null, out: true, do: choose ? () => pickTwo(s, i) : cmd('pocket.take', { i }) });
  });
  const [x, kw] = cell(3); key(l, f.path, x, y, kw, h);
}
/** With a node in the other hand there are only the pockets, large. */
function hold(l, f) {
  const C = l.C, h = 6.6, y = 3, pw = (INNER - GAP * 2) / 3, r = 1.9; l.put('Keep it in a pocket', PADDING + 0.2, AT.head - 0.1, { size: T.head, weight: 600, w: INNER - 0.4 });
  f.pockets.forEach((p, i) => {
    const x = PADDING + i * (pw + GAP), cx = x + pw / 2, cy = y + r + 0.55, lit = f.target === i; l.box(x, y, pw, h, { r: 0.6, fill: lit ? C.tealSoft : null, line: lit ? C.teal : C.muted, lw: lit ? 0.16 : 0.08 });
    if (p) l.medal(cx, cy, r, p.here ? p.look : { ...p.look, color: '#565c67' }); else { l.box(cx - r, cy - r, r * 2, r * 2, { r, line: lit ? C.teal : C.muted, lw: 0.1 }); l.glyph('Plus', cx, cy, 1.6, lit ? C.teal : C.muted); }
    l.put(lit ? (p && f.replaces ? 'Replace' : 'Let go') : p ? p.name : 'empty', cx, y + h - 0.95, { size: T.small, weight: 500, align: 'center', color: lit ? C.teal : p?.here ? C.text : C.muted, w: pw - 0.6 }); l.zone(`pocket/${i}`, x, y, pw, h, { shape: 0.6 });
  });
}

// ---------- the way out of a power ----------
const tools = () => (app?.powers.bar().keys || []).slice(0, 3);
/** Nothing here changes while the power runs, so nothing is painted again. */
function leave(l, { power: p }) {
  const C = l.C, ink = inkOn(C.coral), mid = W / 2, y = AT.looks, list = p.keys, kw = (INNER - GAP * (list.length - 1)) / list.length; l.glyph(p.icon, PADDING + 1, AT.head, 1.8, C.teal); l.put(p.label, PADDING + 2.6, AT.head, { size: T.head, weight: 600, w: INNER - 2.8 });
  const tw = wide('Exit', 2.4, 600), x = mid - (3 + 0.7 + tw) / 2; l.box(PADDING, y, INNER, AT.exit, { r: 0.8, fill: C.coral }); l.glyph('Close', x + 1.5, y + 2.75, 3, ink); l.put('Exit', x + 3.7, y + 2.75, { size: 2.4, weight: 600, color: ink }); l.put('Everything goes back', mid, y + 5.55, { size: T.small, weight: 500, align: 'center', color: ink, w: INNER - 1 }); l.zone('exit', PADDING, y, INNER, AT.exit, { do: p.exit, shape: 0.8 });
  list.forEach((k, i) => key(l, k, PADDING + i * (kw + GAP), AT.tools, kw));
}

export const display = {
  name: 'wrist', slot: 'wrist', look: 'none', pad: PADDING, close: false, calm: 250, show: m => !!w(m)?.on, state: () => ({ choose: null }), start(a) { app = a; },
  size: m => [W, w(m)?.holding ? 10.6 : m.S.power ? tools().length ? 16.8 : 11.3 : w(m)?.row ? 26.9 : 21.9],
  layout(l, m) {
    l.box(0.1, 0.1, l.pw - 0.2, l.ph - 0.2, { r: 1.1, fill: l.host.theme === 'light' ? l.C.card : GROUND, line: l.C.teal, lw: 0.12 });
    const f = faceOf(m, l.state); if (f.face === 'pockets') hold(l, f); else if (f.face === 'power') leave(l, f); else { head(l, f); lookCells(l, m, PADDING, AT.looks, INNER, AT.look); keys(l, f); if (f.row) pockets(l, f); }
    l.zone('back', 0, 0, l.pw, l.ph, {}); // the rest of it stops a ray too
  },
};

// The card beside a node in the hand. No ray meets it.
const facts = m => w(m)?.card?.facts || [];
export const card = {
  name: 'fetched', slot: 'wrist', look: 'none', pad: 0.9, close: false, passing: true, show: m => !!w(m)?.card, size: m => [19, 4.9 + facts(m).length * 1.7 + (w(m)?.card?.hint ? 1.8 : 0)],
  layout(l, m) {
    const c = w(m).card, C = l.C, r = c.medal ? 1.45 : 0; l.box(0.1, 0.1, l.pw - 0.2, l.ph - 0.2, { r: 0.8, fill: l.host.theme === 'light' ? C.card : GROUND, line: C.teal, lw: 0.12 }); if (c.medal) l.medal(l.x + r + 0.1, l.y + r + 0.05, r, c.medal); const x = l.x + (r ? 2 * r + 0.8 : 0.1), room = l.x + l.w - x;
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
