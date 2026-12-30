// The displays on the two wrists, and the card of a node that was fetched to the hand.
//   'wrist', on the hand that does not point: the disciplines as tabs, the seven places of the open one, the six layouts and Undo. While a power runs it is the way out of it
//   instead, and with a node in the other hand it is the three pockets.
//   'kit', on the hand that points: what is selected and what one can do with it, the pockets, and four keys of one's own choice.
// carry.js and pair.js say when they show and where they hang. The gloves (glove.js) draw them; without the gloves these panels paint
// themselves, on the same plan. data.wrist = { on, kit, pair, card, holding, target, replaces, pockets }.
import * as P from '../powers.js';
import { exitPlan, fan, holdPlan, kitPlan } from '../gloveplan.js';
import { shortcut } from '../shortcuts.js';
import { factsOf } from '../wrist.js';
import { T, fit, inkOn, measure, num, plural, wrap } from './_kit.js';
import { lookCells, looks } from './_looks.js';
import { sourceMenu } from './_frame.js';
import { subject } from './selection.js';

const { canUse, DISCIPLINES, disciplineOf, powerOf, rowOf } = P, cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), W = 24, PADDING = 0.9, INNER = W - 2 * PADDING, GAP = 0.5, NEEDS_TWO = 'Keep a second node first';
const AT = { head: 1.9, looks: 3.1, look: 6, keys: 16.1, key: 4.8, exit: 7.2, tools: 11 }, GROUND = '#14171b', TABS = 4.9, PLAIN = AT.keys + TABS + 2 * AT.key + GAP + PADDING; // degrees from the top
let app = null;
const w = m => m.data?.wrist, wide = (s, size, weight) => measure(s, Math.round(size * 36), weight) / 36, sizeOf = p => [p.w, p.h];
const mine = (m, p) => p.source.id === m.S.source?.id, usable = m => w(m).pockets.map((p, i) => (p && mine(m, p) ? i : -1)).filter(i => i >= 0), inModel = m => m.S.room === 'model';

// ---------- what there is to say, as plain data ----------
/** What the first line calls the place one is in. */
export function placeName(m) {
  const { S } = m; if (inModel(m)) return 'Data schema'; if (S.view?.saved && S.view.title) return S.view.title; return m.data?.scenes?.find(s => s.id === S.scene)?.label || S.source?.label || 'No data source';
}
/** How much is on show: { text, short }. In the data schema it says whether that is everything. short: something had to be left out. */
export function countOf(m) {
  const { S, G } = m; if (S.room !== 'model') return { text: plural(G.counts?.nodes ?? G.nodes.length, 'node'), short: false };
  const d = m.data?.datamodel, n = G.nodes.length, total = d?.model?.total ?? n, held = d?.model?.nodes?.size ?? n; if (d?.model?.left > 0) return { text: `${num(n)} of ${num(total)} types`, short: true };
  if (n < held) return { text: `${num(n)} of ${num(held)} types`, short: false }; if (d?.area && d.area !== '*') return { text: `${num(n)} in ${d.known?.areas?.find(a => a.id === d.area)?.label || d.area}`, short: false };
  return { text: !d?.area && d?.known ? `${num(n)} in your data` : `All ${plural(n, 'type')}`, short: false };
}
/** The discipline that is open, its tabs, and what stands on the wrist for it: { id, label, tip, on, off, do }. They stand there in both rooms; one that cannot be used says why. */
const SHORT = { lens: 'Frame' }, openOf = m => disciplineOf(m.S.prefs?.discipline), pinsOf = (m, d) => m.S.prefs?.[`${d.id}Pins`], names = m => { const d = openOf(m); return rowOf(d, pinsOf(m, d), m.S.morePowers === d.id); };
export const tabsOf = m => { const now = openOf(m).id; return DISCIPLINES.map(d => ({ id: d.id, label: d.label, icon: d.icon, color: d.color, on: d.id === now, do: cmd('discipline', { id: d.id }) })); };
export const powersOf = m => names(m).map((name, at) => { if (!name) return null; if (name === 'more' || name === 'fewer') return { id: name, at, label: name === 'more' ? `${openOf(m).list.length - P.ROW + 1} more` : 'Back', icon: name === 'more' ? 'SkillMore' : 'SkillFewer', color: '#ffffff', tip: name === 'more' ? 'The other skills of this tab' : 'The first six', on: false, off: null, do: cmd('discipline.more') }; const q = P.SKILLS.find(p => p.name === name), room = m.S.room || 'graph', p = P.inRoom ? P.inRoom(q, room) : q; return { id: q.name, at, label: p.label === q.label && SHORT[q.name] || p.label, icon: p.icon, tip: p.line, on: m.S.power === q.name, off: canUse(q, room) ? null : room === 'model' ? 'That works on your graph' : 'That works in the data schema', do: cmd('power', { name: q.name }) }; }).filter(Boolean);
/** What is selected, in few words: { n, ids, kind, name, sub, look }. look: { color, icon, letter } of its medal, or null. */
export function pickOf(m) {
  const none = { n: 0, ids: [], kind: 'none', name: 'Nothing selected', sub: inModel(m) ? 'Point at a category and press it' : 'Point at a node and press it', look: null }; if (!m.sel?.nodes.size && !m.sel?.edges?.size) return none; const it = subject(m); if (!it) return none; const ids = [...m.sel.nodes], { style } = m;
  if (it.kind === 'node') { const { node } = it, name = style.nodeCaption(node); return { n: 1, ids, kind: 'node', name, sub: inModel(m) ? node.count == null ? 'Count not known' : `${num(node.count)} in your data` : [node.category, factsOf(node, name, 1)[0]?.[1]].filter(Boolean).join(' · '), look: style.node(node) }; }
  if (it.kind === 'group') return { n: 1, ids, kind: 'group', name: it.g.caption, sub: `Group of ${num(it.g.count)}`, look: { ...style.cat(it.g.category), icon: 'SelectGroup' } }; if (it.kind === 'hub') return { n: 1, ids, kind: 'hub', name: style.nodeCaption(it.h), sub: `${num(it.h.count)} not on the canvas`, look: style.cat(it.h.category) };
  if (it.kind === 'edge') return { n: 1, ids, kind: 'edge', name: it.c.type || 'Link', sub: it.list.length > 1 ? plural(it.list.length, 'link') : 'Link', look: { color: style.edge(it.c.type).color, icon: 'VectorLink' } };
  const links = m.sel.edges?.size || 0, cats = new Set(ids.map(id => m.G.doc.nodes.get(id)?.category).filter(Boolean)), n = ids.length + links; return { n, ids, kind: ids.length ? 'many' : 'edge', name: `${num(n)} selected`, sub: [ids.length && (cats.size === 1 && !inModel(m) ? `${num(ids.length)} ${[...cats][0]}` : inModel(m) ? plural(ids.length, 'type') : plural(ids.length, 'node')), links && plural(links, 'link')].filter(Boolean).join(', '), look: { color: '#2dd4bf', icon: 'CircleMultipleOutline' } };
}
/** In the data schema: this category is not at its place on the wall. */
const isOut = (m, id) => { const d = m.G.doc, a = d.pos?.get(id), b = (d.layout.name === 'wall' ? m.data.datamodel?.pos : d.layout.home)?.get?.(id); return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.02; };
/** The five things one does with the selection, always in the same places: { id, label, icon, on, off, do }. While nothing is selected: five for the whole, which are far away otherwise. */
export function actsOf(m, pick = pickOf(m)) {
  const { ids, kind } = pick, one = ids.length === 1, id = ids[0], node = kind === 'node', noNode = ids.length ? null : 'That works on nodes', down = m.S.online === false ? m.S.down || 'Not connected' : null, act = (label, icon, run, off = null, on = false) => ({ label, icon, on, off, do: run }); let list;
  if (!pick.n) {
    const redo = shortcut('redo', m), room = shortcut('model', m); list = [act('Source', 'DatabaseOutline', () => ({ menu: sourceMenu(m), title: 'Data source' }), (m.S.sources || []).length > 1 ? null : 'There is one data source'), act('Settings', 'Cog', cmd('dialog', { name: 'settings' })), act(room.label, room.icon, room.run, room.off), act(redo.label, redo.icon, redo.run, redo.off), act('Help', 'HelpCircleOutline', cmd('help'))];
  } else if (inModel(m)) {
    const card = app?.ui.panel('model-card')?.state, out = ids.some(q => isOut(m, q)); list = [act('Open links', 'ArrowExpandAll', cmd('model.expand', { ids }), noNode), act('Details', 'FormatListBulleted', () => { if (card) { card.open = !card.open; app.touch(); } }, noNode, !!card?.open),
      act(one ? 'Bring here' : 'Go there', 'CrosshairsGps', node ? cmd('model.go', { name: m.G.doc.nodes.get(id)?.category }) : cmd('centre', { ids }), noNode), act(out ? 'Put back' : 'Pull out', out ? 'ArrowCollapseAll' : 'SelectionDrag', cmd(out ? 'model.put' : 'model.pull', { ids }), noNode), act('Clear', 'Close', cmd('select.clear'))];
  } else {
    const open = m.S.prefs?.selPanel !== 'closed', kept = node && w(m).pockets.some(p => p && mine(m, p) && p.node.id === id), first = kind === 'group' ? act('Open group', 'SelectGroup', cmd('group.toggle', { id })) : kind === 'hub' ? act('Load more', 'ArrowExpandAll', cmd('hub.load', { id }), down) : act('Expand', 'ArrowExpandAll', node ? cmd('expand.default', { id }) : cmd('expand.selection'), noNode || down);
    list = [first, act('Details', 'FormatListBulleted', cmd('pref', { key: 'selPanel', value: open ? 'closed' : 'auto' }), null, open), act(one ? 'Bring here' : 'Go there', 'CrosshairsGps', one ? cmd('bring', { id }) : cmd('centre', { ids }), noNode), act('Hide', 'EyeOff', cmd('hide', { ids }), noNode), act(kept ? 'Kept' : 'Keep', kept ? 'Check' : 'Download', cmd('pocket.put', { id }), kept ? 'It is in a pocket already' : node ? null : 'A pocket keeps a single node', kept)];
  } return list.map((a, i) => ({ id: `act/${i}`, ...a }));
}
/** Everything there is to read and to press on both wrists. It is made from m alone, also while they are away. s: the state of the kit, which knows whether two pockets are being chosen.
 *  face: 'menu' | 'pockets' (a node waits for one) | 'power'. off: why it cannot be pressed, or null. do: the command of a press. The ids are those of the zones in gloveplan.js. */
export function faceOf(m, s = {}) {
  const d = w(m), p = m.S.power ? powerOf(m.S.power) : null, all = usable(m), choose = all.length > 2 ? s.choose || null : null, undo = shortcut('undo', m), pick = pickOf(m);
  return {
    open: !!d.on, face: d.holding ? 'pockets' : m.S.power ? 'power' : 'menu', place: placeName(m), connected: m.S.online !== false, busy: m.S.looking ? 'Arranging' : m.S.busy?.label || null, count: countOf(m), looks: looks(m), tabs: tabsOf(m), color: openOf(m).color, powers: powersOf(m), undo: { id: 'undo', label: undo.label, icon: undo.icon, off: undo.off || null, do: undo.run }, pick, acts: actsOf(m, pick), choosing: choose ? choose.length : null, target: d.target, replaces: !!d.replaces,
    keys: (m.S.prefs?.wristKeys || []).slice(0, 4).map((name, i) => { const k = shortcut(name, m); return { id: `key/${i}`, label: k.label, icon: k.icon, off: k.off || null, do: k.run }; }),
    pockets: d.pockets.map((q, i) => (q ? { name: m.style.nodeCaption(q.node), category: q.node.category, look: m.style.node(q.node), here: mine(m, q), away: mine(m, q) ? null : `From ${q.source.label}. Switch the data source to use it`, chosen: !!choose?.includes(i) } : null)),
    path: { id: 'path', label: choose ? choose.length ? 'Press one more' : 'Press two' : 'Path', icon: 'VectorPolyline', on: !!choose, off: all.length < 2 ? NEEDS_TWO : null, do: () => { if (s.choose) s.choose = null; else if (all.length > 2) s.choose = []; else return cmd('pocket.path', { a: all[0], b: all[1] }); } },
    power: m.S.power ? { name: m.S.power, label: p?.label || 'Power', icon: p?.icon || 'AutoFix', color: P.homeOf(m.S.power).color, exit: cmd('power'), keys: tools().map(k => ({ id: `power/${k.id}`, label: k.label, icon: k.icon, on: !!k.on, off: k.off || null, do: cmd('power.key', { id: k.id }) })) } : null,
  };
}
const tools = () => (app?.powers.bar().keys || []).slice(0, 3);
/** What stands where on the wrist that wears the menu, now. */
export const planOf = m => (w(m).holding ? holdPlan() : m.S.power ? exitPlan(tools().map(k => k.id)) : fan(looks(m).map(q => q.id), names(m), DISCIPLINES.map(d => d.id)));

// ---------- the plain drawing, for who wears no gloves ----------
const board = l => l.box(0.1, 0.1, l.pw - 0.2, l.ph - 0.2, { r: 1.1, fill: l.host.theme === 'light' ? l.C.card : GROUND, line: l.C.teal, lw: 0.12 });
function head(l, f) {
  const C = l.C, bad = !f.connected, { busy, count } = f, right = bad ? 'Not connected' : busy || count.text, rw = Math.min(wide(right, T.small, 500) + 0.1, INNER * 0.62);
  l.box(PADDING + 0.1, AT.head - 0.42, 0.84, 0.84, { r: 0.42, fill: bad ? C.coral : C.teal }); l.put(right, W - PADDING - 0.1, AT.head, { size: T.small, weight: 500, align: 'right', color: bad ? C.err : busy ? C.teal : count.short ? C.err : C.muted, w: rw }); l.put(f.place, 2.4, AT.head, { size: T.head, weight: 600, w: W - PADDING - rw - 3.1 });
}
/** One key: a glyph over its name, which may take two lines. */
function key(l, o, x, y, kw, h = AT.key) {
  const C = l.C, ink = o.off ? C.off : o.on ? '#ffffff' : C.text; l.box(x, y, kw, h, { r: 0.6, fill: o.on ? C.tealFill : C.raised, line: o.on ? C.teal : C.edge }); const most = Math.max(...o.label.split(' ').map(t => wide(t, T.small, 500))), size = T.small * Math.min(1, (kw - 0.4) / most), { lines } = wrap(o.label, (kw - 0.3) * 36, Math.round(size * 36), 500, 2), two = lines.length > 1; // a word is never cut: it gets a little smaller
  l.glyph(o.icon, x + kw / 2, y + h * (two ? 0.26 : 0.365), two ? 1.7 : 2, ink); lines.forEach((t, k) => l.put(t, x + kw / 2, y + h * (two ? 0.56 : 0.76) + k * 1.22, { size, weight: 500, align: 'center', color: ink, w: kw - 0.1 })); l.zone(o.id, x, y, kw, h, { do: o.do, off: o.off, tip: o.tip, shape: 0.6 });
}
const grey = p => (p.here ? p.look : { ...p.look, color: '#565c67' });
/** With a node in the other hand there are only the pockets, large. */
function hold(l, f) {
  const C = l.C, h = 6.6, y = 3, pw = (INNER - GAP * 2) / 3, r = 1.9; l.put('Keep it in a pocket', PADDING + 0.2, AT.head - 0.1, { size: T.head, weight: 600, w: INNER - 0.4 });
  f.pockets.forEach((p, i) => {
    const x = PADDING + i * (pw + GAP), cx = x + pw / 2, cy = y + r + 0.55, lit = f.target === i; l.box(x, y, pw, h, { r: 0.6, fill: lit ? C.tealSoft : null, line: lit ? C.teal : C.muted, lw: lit ? 0.16 : 0.08 });
    if (p) l.medal(cx, cy, r, grey(p)); else { l.box(cx - r, cy - r, r * 2, r * 2, { r, line: lit ? C.teal : C.muted, lw: 0.1 }); l.glyph('Plus', cx, cy, 1.6, lit ? C.teal : C.muted); }
    l.put(lit ? (p && f.replaces ? 'Replace' : 'Let go') : p ? p.name : 'empty', cx, y + h - 0.95, { size: T.small, weight: 500, align: 'center', color: lit ? C.teal : p?.here ? C.text : C.muted, w: pw - 0.6 }); l.zone(`pocket/${i}`, x, y, pw, h, { shape: 0.6 });
  });
}
/** The way out of a power. Nothing here changes while the power runs, so nothing is painted again. */
function leave(l, { power: p }) {
  const C = l.C, ink = inkOn(C.coral), mid = W / 2, y = AT.looks, list = p.keys, kw = (INNER - GAP * (list.length - 1)) / list.length; l.glyph(p.icon, PADDING + 1, AT.head, 1.8, C.teal); l.put(p.label, PADDING + 2.6, AT.head, { size: T.head, weight: 600, w: INNER - 2.8 });
  const tw = wide('Exit', 2.4, 600), x = mid - (3 + 0.7 + tw) / 2; l.box(PADDING, y, INNER, AT.exit, { r: 0.8, fill: C.coral }); l.glyph('Close', x + 1.5, y + 2.75, 3, ink); l.put('Exit', x + 3.7, y + 2.75, { size: 2.4, weight: 600, color: ink }); l.put('Everything goes back', mid, y + 5.55, { size: T.small, weight: 500, align: 'center', color: ink, w: INNER - 1 }); l.zone('exit', PADDING, y, INNER, AT.exit, { do: p.exit, shape: 0.8 });
  list.forEach((k, i) => key(l, k, PADDING + i * (kw + GAP), AT.tools, kw));
}
/** The disciplines as four signs with the name of the open one, and under them its skills and Undo, in two rows of four. Undo is always the last. */
function powerKeys(l, f) {
  const kw = (INNER - GAP * 3) / 4, tw = 4.4; let x = PADDING;
  for (const t of f.tabs) { const w = t.on ? INNER - 3 * (tw + 0.3) : tw, y = AT.keys, ink = t.on ? inkOn(t.color) : t.color, size = T.small * Math.min(1, (w - 0.5) / wide(t.label, T.small, 600)); l.box(x, y, w, 4.4, { r: 0.6, fill: t.on ? t.color : null, line: t.color, lw: 0.1 }); l.glyph(t.icon, x + w / 2, y + (t.on ? 1.55 : 2.2), 2, ink); if (t.on) l.put(t.label, x + w / 2, y + 3.4, { size, weight: 600, align: 'center', color: ink, w: w - 0.2 }); l.zone(`tab/${t.id}`, x, y, w, 4.4, { do: t.do, tip: t.label, shape: 0.6 }); x += w + 0.3; }
  const list = Array(P.ROW).fill(null); for (const p of f.powers) list[p.at] = { ...p, id: `start/${p.id}` }; [...list, f.undo].forEach((o, i) => o && key(l, o, PADDING + (i % 4) * (kw + GAP), AT.keys + TABS + Math.floor(i / 4) * (AT.key + GAP), kw));
}

// ---------- the panels ----------
/** Under the gloves nothing is painted: the zones stand where the models are. */
function worn(l, m, f, plan) {
  const all = new Map([...f.looks.map(q => [`layout/${q.id}`, q]), ...f.powers.map(q => [`start/${q.id}`, q]), ['undo', f.undo], ...f.tabs.map(q => [`tab/${q.id}`, q]), ...(f.power?.keys || []).map(q => [q.id, q]), ['exit', { do: f.power?.exit }]]);
  for (const z of plan.zones) { const q = all.get(z.id) || {}; l.zone(z.id, z.x, z.y, z.w, z.h, { do: q.do, off: q.off, shape: 0.6 }); }
}
export const display = {
  name: 'wrist', slot: 'wrist', look: 'none', pad: PADDING, close: false, calm: 250, show: m => !!w(m)?.on, start(a) { app = a; },
  size: m => (w(m)?.pair ? sizeOf(planOf(m)) : [W, w(m)?.holding ? 10.6 : m.S.power ? tools().length ? 16.8 : 11.3 : PLAIN]),
  layout(l, m) {
    const f = faceOf(m); if (w(m).pair) worn(l, m, f, planOf(m)); else { board(l); if (f.face === 'pockets') hold(l, f); else if (f.face === 'power') leave(l, f); else { head(l, f); lookCells(l, m, PADDING, AT.looks, INNER, AT.look); powerKeys(l, f); } }
    l.zone('back', 0, 0, l.pw, l.ph, {}); // the rest of it stops a ray too
  },
};
/** With three pockets filled one says which two. */
function pickTwo(s, i) { s.choose = s.choose.includes(i) ? s.choose.filter(k => k !== i) : [...s.choose, i]; if (s.choose.length < 2) return; const [a, b] = s.choose; s.choose = null; return cmd('pocket.path', { a, b }); }
export const kit = {
  name: 'kit', slot: 'wrist', look: 'none', pad: PADDING, close: false, calm: 250, show: m => !!w(m)?.kit, state: () => ({ choose: null }), size: () => sizeOf(kitPlan()),
  layout(l, m) {
    const s = l.state, C = l.C, f = faceOf(m, s), choose = f.choosing !== null, plain = !w(m).pair, all = new Map([...f.acts, ...f.keys, f.path].map(q => [q.id, q])); if (!choose) s.choose = null;
    if (plain) { const { pick } = f, x = pick.look ? 5.9 : 1.6; board(l); if (pick.look) l.medal(3.2, 3.2, 1.8, pick.look); l.put(pick.name, x, 2.4, { size: T.title, weight: 600, w: l.pw - x - 1, color: pick.n ? C.text : C.muted }); l.put(pick.sub, x, 4.4, { size: T.small, color: C.muted, w: l.pw - x - 1 }); }
    for (const z of kitPlan().zones) {
      const q = all.get(z.id), i = +z.id.split('/')[1], p = q ? null : f.pockets[i]; if (q) { if (plain) key(l, q, z.x, z.y, z.w, z.h); else l.zone(z.id, z.x, z.y, z.w, z.h, { do: q.do, off: q.off, shape: 0.6 }); continue; }
      if (plain) { l.box(z.x, z.y, z.w, z.h, { r: 0.6, fill: p?.chosen ? C.tealSoft : null, line: p?.chosen || choose && p?.here ? C.teal : p ? C.edge : C.line, lw: p?.chosen ? 0.16 : 0.08 }); if (p) l.medal(z.cx, z.cy, 1.9, grey(p)); else l.box(z.cx - 1.7, z.cy - 1.7, 3.4, 3.4, { r: 1.7, line: C.line, lw: 0.1 }); l.put(p ? p.name : `Pocket ${i + 1}`, z.cx, z.y + z.h - 0.95, { size: T.small, weight: 500, align: 'center', color: p?.here ? C.text : C.muted, w: z.w - 0.5 }); }
      l.zone(z.id, z.x, z.y, z.w, z.h, { shape: 0.6, off: p ? p.away : 'Empty. Select a node and press Keep, or flick one to your hand', tip: plain && p ? `${p.name} · ${p.category}${choose ? '' : '. Press to go to it, or pull it out'}` : null, pull: p?.here && !choose ? { pocket: i } : null, out: true, do: choose ? () => pickTwo(s, i) : cmd('pocket.take', { i }) });
    } l.zone('back', 0, 0, l.pw, l.ph, {});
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
