// The settings board: everything one can set in the headset, in one view. A change counts at once and shows around the board, so
// the board itself keeps its place, its size and its ground whatever is set. Its second page fills the quick wheel and the wrist.
import { SHORTCUTS } from '../shortcuts.js';
import { PREF_LISTS, PREF_RANGES } from '../store.js';
import { T, measure } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), pref = (key, value) => cmd('pref', { key, value });
const W = 62, H = 42.6, HEAD = 1.9, ROW = 3, GAP = 0.5, percent = v => `${Math.round(v * 100)} %`;
const LISTS = {
  wheel: { key: 'wheelKeys', title: 'The eight wheel slices', text: 'Choose a place, then what goes there. The same direction always runs the same shortcut.', slots: [[1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1], [0, 0]] },
  wrist: { key: 'wristKeys', title: 'The four wrist keys', text: 'Choose a key, then what it does. They stand on the wrist of the hand that points.', slots: [[0, 0], [1, 0], [2, 0], [3, 0]] },
};
/** The list with this shortcut in that place. One that has a place already changes places, so none is there twice. */
export function placed(list, slot, name) { const out = [...list], at = out.indexOf(name); if (at === slot) return list; if (at >= 0) out[at] = out[slot]; out[slot] = name; return out; }

/** A group: a teal strip with its name, and its rows in a frame. */
function group(l, title, rows) {
  const C = l.C, h = HEAD + rows.length * ROW + 0.2; l.box(l.x, l.y, l.w, h, { r: 0.5, line: C.edge }); l.box(l.x, l.y, l.w, HEAD, { r: 0.5, fill: C.tealFill }); l.box(l.x, l.y + HEAD - 0.6, l.w, 0.6, { r: 0, fill: C.tealFill });
  l.put(title, l.x + 0.7, l.y + HEAD / 2, { size: T.body, weight: 600, color: '#ffffff', w: l.w - 1.4 }); const y = l.y + HEAD + 0.1; l.within(l.x + 0.35, l.w - 0.7, () => rows.forEach((row, i) => { l.y = y + i * ROW; row(l); })); l.y = y - 0.1 - HEAD + h + GAP;
}

function board(l, m) {
  const p = m.S.prefs || {}, hands = m.data?.kind === 'hand';
  const flip = (key, label, tip) => b => b.row({ id: key, h: ROW, label, tip, check: !!p[key], do: pref(key, !p[key]) });
  const either = (id, label, list, now, pick) => b => { const y = b.y, w = Math.min(10.6, b.w - measure(label, Math.round(T.body * 36), 400) / 36 - 0.7); b.put(label, b.x + 0.15, y + ROW / 2, { w: b.w - w - 0.4 }); b.within(b.x + b.w - w, w, () => b.segment(id, list, now, pick)); };
  const dial = (key, label, step, format, tip) => b => { const [made, min, max] = PREF_RANGES[key]; b.dial(key, { label, tip, min, max, step, made, value: p[key] ?? made, format, pick: v => pref(key, v) }); };
  const go = (id, label, icon, run, tip) => b => b.key({ id, label, icon, tip, as: true, do: run }, b.x, b.y, b.w, ROW), page = name => () => { l.state.page = name; l.state.slot = 0; };
  l.columns([1, 1, 1], [
    () => {
      group(l, 'Hands', [either('mainHand', 'Main hand', [{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }], p.mainHand || 'right', id => pref('mainHand', id)), flip('single', 'One controller', 'Everything on the main hand'),
        either('wrist', 'Wrist display', [{ id: 'cuff', label: 'Gloves', tip: 'Turn a wrist to you, as to read a watch. The other hand has layouts and powers, the one that points has what is selected' }, { id: 'flat', label: 'Plain', tip: 'No gloves. The same menus come as plain panels' }, { id: 'off', label: 'Off', tip: 'Nothing on your wrists' }], p.wrist === false ? 'off' : p.cuff === false ? 'flat' : 'cuff', id => [pref('wrist', id !== 'off'), ...(id === 'off' ? [] : [pref('cuff', id === 'cuff')])]), flip('wheel', 'Quick wheel', hands ? 'Pinch empty space and hold still' : 'Hold the trigger still on empty space'), flip('fetch', 'Flick to fetch', 'A flick brings a node to your hand'),
        either('blade', 'Light blade', [{ id: 'pointer', label: 'Pointer', tip: 'Along your pointer' }, { id: 'sword', label: 'Sword', tip: 'Like a sword: out of your fist, or out of the top of the controller' }], p.blade || 'pointer', id => pref('blade', id))]);
      group(l, 'Graph', [either('start', 'Start distance', [{ id: 'near', label: 'Near', tip: 'The graph within reach, the data schema all round you' }, { id: 'normal', label: 'Normal', tip: 'The graph in one view, the data schema about 3 m away' }, { id: 'far', label: 'Far', tip: 'Further back, all of the data schema in one view' }], p.start || 'normal', id => pref('start', id)), flip('pinOnDrag', 'Pin after dragging'), flip('follow', 'Neighbors follow', 'Neighbors move along with a node you drag'), flip('incremental', 'Incremental expand', 'Nodes keep their places when more come in'), flip('hideFiltered', 'Hide what is filtered', 'Off: it stays there in grey')]);
    },
    () => {
      group(l, 'Comfort', [flip('reduceMotion', 'Reduce motion', 'The graph jumps to its place without gliding'), flip('snapTurn', 'Turn in steps', 'One push of the stick turns by 30 degrees'),
        dial('turnSpeed', 'Turn speed', 0.1, v => `${Math.round(v * 72)} °/s`, 'How fast the stick turns the graph'), dial('moveSpeed', 'Push and pull', 0.1, percent, 'How fast the stick zooms, pushes and pans'), dial('holdMs', 'Hold time', 50, v => `${(v / 1000).toFixed(2)} s`, 'For the wheel and the menu of a node')]);
      group(l, 'Look and sound', [either('theme', 'Theme', [{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }], m.theme, id => (id === m.theme ? undefined : cmd('theme'))), dial('labelSize', 'Label size', 0.1, percent, 'The names in the graph'),
        flip('sound', 'Sound'), dial('volume', 'Volume', 0.1, percent), flip('haptics', 'Vibration', 'Controllers only')]);
    },
    () => {
      group(l, 'Panels', [flip('mirror', 'Mirror the panels', 'Tools at the left, selection at the right'), either('low', 'Title bar', [{ id: 'high', label: 'High' }, { id: 'low', label: 'Low' }], p.low === false ? 'high' : 'low', id => pref('low', id === 'low')), dial('panelHeight', 'Height', 1, v => `${v > 0 ? '+' : ''}${Math.round(v)}°`), dial('panelSize', 'Size', 0.05, percent), dial('panelDist', 'Distance', 0.05, percent), dial('panelSee', 'See-through', 0.1, percent), flip('minimap', 'Minimap')]);
      group(l, 'Shortcuts', [go('wheelKeys', 'Choose the eight wheel slices', 'CircleOutline', page('wheel')), go('wristKeys', 'Choose the four wrist keys', 'Select', page('wrist')), b => { const w = b.w * 0.44; b.key({ id: 'back', label: 'Panels back', tip: 'Panels you moved go to their places', as: true, do: cmd('panels.back') }, b.x, b.y, w, ROW); b.key({ id: 'made', label: 'Everything back', tip: 'All settings as they came', as: true, do: cmd('prefs.made') }, b.x + w + 0.3, b.y, b.w - w - 0.3, ROW); }]);
    },
  ], GAP);
}

function chooser(l, m) {
  const C = l.C, s = l.state, which = LISTS[s.page], now = m.S.prefs?.[which.key] || PREF_LISTS[which.key][0], made = PREF_LISTS[which.key][0], wheel = s.page === 'wheel', put = list => pref(which.key, list);
  l.key({ id: 'all', label: 'All settings', icon: 'ArrowLeft', as: true, do: () => { s.page = null; } }, l.x, l.y, 13); l.put(which.title, l.x + 14.2, l.y + 1.55, { size: T.head, weight: 600, w: 26 });
  l.key({ id: 'list-made', label: 'Put these back', icon: 'Refresh', as: true, off: made.every((n, i) => n === now[i]) ? 'They are as they came' : null, do: put([...made]) }, l.x + l.w - 14.5, l.y, 14.5); l.y += 3.9; const top = l.y;
  const cw = wheel ? 8.6 : 6.5, ch = wheel ? 7.4 : 6, left = 27.4;
  l.within(l.x, left, () => { l.text(which.text, { color: C.muted, size: T.label }); l.y += 0.5; const y = l.y, x0 = l.x + (left - (cw + 0.3) * (wheel ? 3 : 4) + 0.3) / 2;
    which.slots.forEach(([cx, cy], i) => { const q = SHORTCUTS[now[i]]?.graph, on = i === s.slot, x = x0 + cx * (cw + 0.3), at = y + cy * (ch + 0.3); l.box(x, at, cw, ch, { r: 0.6, fill: on ? C.tealSoft : C.raised, line: on ? C.teal : C.edge, lw: on ? 0.16 : 0.07 }); l.glyph(q?.icon || 'Close', x + cw / 2, at + ch * 0.36, 2.4, on ? C.teal : C.text); l.put(q?.label || 'Empty', x + cw / 2, at + ch * 0.76, { size: T.label, weight: on ? 600 : 500, align: 'center', w: cw - 0.6 }); l.zone(`slot/${i}`, x, at, cw, ch, { do: () => { s.slot = i; } }); });
    if (wheel) { l.put('Middle:', x0 + cw * 1.5 + 0.3, y + ch * 1.5 - 0.4, { size: T.small, color: C.muted, align: 'center', w: cw }); l.put('cancel', x0 + cw * 1.5 + 0.3, y + ch * 1.5 + 1, { size: T.small, color: C.muted, align: 'center', w: cw }); }
    l.y = y + (wheel ? 3 : 1) * (ch + 0.3) + 0.5; l.hint('At the right, in grey: what it does on the data schema.'); });
  const names = Object.keys(SHORTCUTS), half = Math.ceil(names.length / 2), column = list => () => list.forEach(name => { const { graph: g, model: o } = SHORTCUTS[name], at = now.indexOf(name); l.row({ id: `use/${name}`, h: 3.1, icon: g.icon, color: at >= 0 ? C.teal : C.text, label: g.label, right: o ? o.label === g.label ? '' : o.label : 'Graph only', on: at === s.slot, tip: at < 0 ? null : at === s.slot ? 'It is here' : 'It changes places with this one', do: () => { const next = placed(now, s.slot, name); return next === now ? undefined : put(next); } }); });
  l.y = top; l.within(l.x + left + 1.2, l.w - left - 1.8, () => l.columns([1, 1], [column(names.slice(0, half)), column(names.slice(half))], 1.4));
}

export default {
  name: 'settings', slot: 'dialog', beside: true, title: 'Settings', icon: 'Cog', size: [W, H], pad: 0.6, steady: true,
  state: ({ page = null } = {}) => ({ page: LISTS[page] ? page : null, slot: 0 }),
  layout(l, m) { if (l.state?.page) chooser(l, m); else board(l, m); },
};
