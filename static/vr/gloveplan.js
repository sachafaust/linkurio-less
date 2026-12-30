// Where everything stands on the menus of the two gloves (glove.js), in degrees from the top left. panels/wrist.js makes its zones of the
// same plan, so a ray and a finger meet each thing exactly where it is drawn. Without three.js, so that the panels can load it.
//
// A plan: { w, h, zones: [{ id, x, y, w, h, cx, cy }], captions: [{ text, x, y, w, warm }], arch, split }. cx, cy: the middle of a dish. arch: how much
// lower the sides stand than the middle. split: where the ground of the upper row ends. Ids: tab/<discipline>, layout/<name>, start/<power>, undo, exit,
// power/<key>, pocket/<0-2>, path, act/<0-4> (what one does with the selection), key/<0-3> (the keys one chooses).
export const COLUMN = 6, DISH = 2.5, ARCH = 1.7, POCKETS = 3, ACTS = 5;
const SIDE = 0.9, TAB = 4.7, row = (n, i, w, gap = 0.5) => { const cw = (w - 2 * SIDE - gap * (n - 1)) / n; return [SIDE + i * (cw + gap), cw]; };

/** powers: null leaves its place empty. The hand that does not point: the disciplines as tabs on top, the seven places of the one that is open on the outer arc, the six layouts and Undo on the inner one. Its size and the layouts are the same for every tab. */
export function fan(looks, powers, tabs = []) {
  const w = COLUMN * Math.max(7, powers.length) + 2 * SIDE, d = tabs.length ? TAB - 1.3 : 0, zones = [], bow = x => ((x - w / 2) / (w / 2)) ** 2 * ARCH, put = (id, i, n, y, h) => { const cx = w / 2 + (i - (n - 1) / 2) * COLUMN, cy = y + d + bow(cx); zones.push({ id, x: cx - COLUMN / 2 + 0.05, y: cy - DISH - 0.3, w: COLUMN - 0.1, h, cx, cy }); };
  tabs.forEach((id, i) => { const [x, cw] = row(tabs.length, i, w, 0.3), cx = x + cw / 2; zones.push({ id: `tab/${id}`, x, y: 0.55 + bow(cx), w: cw, h: TAB }); }); powers.forEach((id, i) => id && put(`start/${id}`, i, powers.length, 5.3, 8.5)); const low = [...looks.map(id => `layout/${id}`), 'undo']; low.forEach((id, i) => put(id, i, low.length, 16.3, 7.3));
  const cap = (text, y, warm) => ({ text, x: SIDE + 0.5, y: y + bow(4), w: 12, warm }); return { w, h: 21.8 + d + ARCH, zones, arch: ARCH, split: 11.4 + d, captions: [...(tabs.length ? [] : [cap('Powers', 0.75, true)]), cap('Layouts', 11.75 + d, false)] };
}
/** The hand that points: what is selected and what one can do with it, the three pockets, and four keys of one's own choice. */
export function kitPlan() {
  const w = 30, zones = [], put = (id, n, i, y, h, more) => { const [x, cw] = row(n, i, w); zones.push({ id, x, y, w: cw, h, ...(more ? { cx: x + cw / 2, cy: y + more } : {}) }); };
  for (let i = 0; i < ACTS; i++) put(`act/${i}`, ACTS, i, 6.1, 5); for (let i = 0; i < POCKETS; i++) put(`pocket/${i}`, 4, i, 12, 6.7, 2.75); put('path', 4, 3, 12.7, 5); for (let i = 0; i < 4; i++) put(`key/${i}`, 4, i, 19.4, 4.8);
  return { w, h: 25.1, head: 5.8, zones, captions: [], arch: 0, split: 11.6 };
}
/** While a power runs the hand that wears it has the way out, large, and the keys of the power. */
export function exitPlan(tools = []) { const w = 27, zones = [{ id: 'exit', x: 7.9, y: 3.4, w: w - 7.9 - SIDE, h: 7.4 }]; tools.forEach((id, i) => { const [x, cw] = row(tools.length, i, w); zones.push({ id: `power/${id}`, x, y: 11.6, w: cw, h: 4.8 }); }); return { w, h: tools.length ? 17.3 : 11.7, head: 3, zones, captions: [], arch: 0, split: 0 }; }
/** With a node in the other hand: only the pockets, large. */
export function holdPlan() { const w = 25; return { w, h: 11.4, head: 3, zones: Array.from({ length: POCKETS }, (_, i) => { const [x, cw] = row(POCKETS, i, w); return { id: `pocket/${i}`, x, y: 3.1, w: cw, h: 7.4, cx: x + cw / 2, cy: 6.1 }; }), captions: [], arch: 0, split: 0 }; }
export const kindOf = id => (/^(layout|start)\//.test(id) || id === 'undo' ? 'model' : id.startsWith('tab/') ? 'tab' : id.startsWith('pocket/') ? 'pocket' : id === 'exit' ? 'exit' : 'key'), nameOf = id => id.slice(id.indexOf('/') + 1);
