// The six pictures a graph can be laid out as: one list for the wrist, the Layout panel and the Layout list of the data schema, so each
// has the same name, the same sign and the same place everywhere. The signs show what kind of picture it is, never the data.
import { T } from './_kit.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name });
export const STAR_MOST = 1500, STAR_OFF = 'Star takes at most 1,500 nodes';
/** id -> name, icon where there is room for no more, what it does. In the order of the places: two rows of three. */
const LOOKS = {
  wall: ['Around you', 'Earth', 'Everything in its place, by name or by module'], sphere: ['Sphere', 'Earth', 'All nodes on a ball, the most connected ones apart'],
  layers: ['Layers', 'FormatListBulleted', 'One shelf for each family. Press its name to select what is on it'], force: ['Web', 'GraphOutline', 'What is linked stands together'],
  radial: ['Star', 'Star', 'Rings round the selected node'], hierarchical: ['Tree', 'SitemapOutline', 'Rows, from the selected node down'], families: ['Families', 'SelectionDrag', 'One cluster for each family'],
};
const PLACES = { graph: ['sphere', 'layers', 'force', 'radial', 'hierarchical', 'families'], model: ['wall', 'layers', 'force', 'radial', 'hierarchical', 'families'] };
export const nameOfLook = id => LOOKS[id]?.[0] || 'Layout', iconOfLook = id => LOOKS[id]?.[1] || 'GraphOutline', ROOTED = ['radial', 'hierarchical']; // these begin at one node

/** The six of this room: { id, label, on, working, off, tip, do }. on: it is on show, or on its way. */
export function looks(m) {
  const model = m.S.room === 'model', now = m.S.looking || m.G.doc.layout.name, none = m.G.nodes.length === 0, many = !model && (m.G.counts?.shownNodes ?? 0) > STAR_MOST;
  return PLACES[model ? 'model' : 'graph'].map(id => { const [label, , tip] = LOOKS[id]; return { id, label, tip: model ? tip.replace(' node', ' category') : tip, on: id === now, working: id === m.S.looking, off: none ? 'There are no nodes to lay out' : id === 'radial' && many ? STAR_OFF : null, do: model ? id === 'wall' ? cmd('model.whole') : cmd('model.layout', { name: id }) : cmd('layout.pick', { name: id }) }; });
}

// ---------- the signs: 5.6 wide and 3.4 high. p: { dot, line, main, ground }, main: the color of what the picture begins at
const W = 5.6, H = 3.4, TAU = Math.PI * 2, ring = (n, r, at = 0, squash = 1) => Array.from({ length: n }, (_, i) => { const a = at + i / n * TAU; return [W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r * squash]; });
const disc = (g, [x, y], d, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, d / 2, 0, TAU); g.fill(); };
const lines = (g, list, color, w = 0.1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); for (const [a, b] of list) { g.moveTo(...a); g.lineTo(...b); } g.stroke(); };
const oval = (g, x, y, rx, ry, color, w = 0.1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.stroke(); };
const SIGNS = {
  wall(g, p) { for (let i = 0; i < 7; i++) { const a = Math.PI * (1 + i / 6); g.fillStyle = p.dot; g.beginPath(); g.roundRect(W / 2 + Math.cos(a) * 2.45 - 0.3, 2.62 + Math.sin(a) * 2.25 - 0.3, 0.6, 0.6, 0.12); g.fill(); } disc(g, [W / 2, 2.3], 0.7, p.main); g.fillStyle = p.main; g.beginPath(); g.ellipse(W / 2, 3.4, 0.72, 0.62, 0, Math.PI, TAU); g.fill(); },
  sphere(g, p) { oval(g, W / 2, H / 2, 1.55, 1.55, p.line); oval(g, W / 2, H / 2, 1.55, 0.5, p.line); for (const at of [[2.8, 0.42], [1.7, 1.0], [3.75, 0.95], [2.35, 2.12], [3.6, 2.02], [2.0, 2.78], [3.3, 2.88]]) disc(g, at, 0.56, p.dot); },
  layers(g, p) { [2.8, 1.7, 0.6].forEach(y => { const slant = 0.55; g.beginPath(); g.moveTo(0.6 + slant, y - 0.4); g.lineTo(5.0, y - 0.4); g.lineTo(5.0 - slant, y + 0.4); g.lineTo(0.6, y + 0.4); g.closePath(); g.fillStyle = p.ground; g.fill(); g.strokeStyle = p.line; g.lineWidth = 0.1; g.stroke(); for (const x of [1.65, 2.8, 3.95]) disc(g, [x, y], 0.55, p.dot); }); },
  force(g, p) { const at = [[2.75, 1.65], [1.2, 0.75], [3.6, 0.45], [4.7, 1.5], [3.95, 2.85], [2.1, 2.95], [0.75, 2.2]]; lines(g, [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [5, 6], [3, 4], [2, 3]].map(q => q.map(i => at[i])), p.line); at.forEach((q, i) => disc(g, q, i ? 0.58 : 0.8, p.dot)); },
  radial(g, p) { const c = [W / 2, H / 2], a = ring(5, 0.86, -Math.PI / 2), b = ring(8, 1.42, -Math.PI / 2 + 0.2); oval(g, ...c, 1.42, 1.42, p.line, 0.06); lines(g, a.map(q => [c, q]), p.line); for (const q of a) disc(g, q, 0.5, p.dot); for (const q of b) disc(g, q, 0.5, p.dot); disc(g, c, 0.8, p.main); },
  hierarchical(g, p) { const top = [2.8, 0.45], two = [[1.55, 1.7], [4.05, 1.7]], four = [[0.85, 2.95], [2.25, 2.95], [3.35, 2.95], [4.75, 2.95]]; lines(g, [[top, two[0]], [top, two[1]], [two[0], four[0]], [two[0], four[1]], [two[1], four[2]], [two[1], four[3]]], p.line); for (const q of [...two, ...four]) disc(g, q, 0.62, p.dot); disc(g, top, 0.8, p.main); },
  families(g, p) { for (const [x, y] of [[1.4, 1.02], [4.1, 1.02], [2.75, 2.47]]) { g.fillStyle = p.ground; g.beginPath(); g.arc(x, y, 0.88, 0, TAU); g.fill(); oval(g, x, y, 0.88, 0.88, p.line, 0.07); for (const [a, b] of [[-0.34, -0.3], [0.34, -0.34], [-0.3, 0.36], [0.36, 0.32]]) disc(g, [x + a, y + b], 0.52, p.dot); } },
};
function colors(C, theme, l) {
  if (l.on) return { dot: '#ffffff', line: 'rgba(255,255,255,0.6)', main: '#ffffff', ground: 'rgba(255,255,255,0.14)' }; if (l.off) return { dot: C.off, line: C.track, main: C.off, ground: 'transparent' };
  return theme === 'light' ? { dot: '#6b7480', line: '#a4abb5', main: C.teal, ground: '#dfe3e8' } : { dot: '#d3d8df', line: '#8b929d', main: C.teal, ground: '#414652' };
}
/** The grid, at x, y and w wide. Each zone reaches to the middle of the gaps, so there is no dead strip between two. run(command) says what a press gives back; tips: a line for who rests on one. Gives where it ends. */
export function lookCells(l, m, x, y, w, cellH, { gap = [0.51, 0.4], tips = false, run = c => c } = {}) {
  const C = l.C, cw = (w - gap[0] * 2) / 3, k = cellH / 6, dark = l.host.theme;
  looks(m).forEach((q, i) => {
    const cx = x + (i % 3) * (cw + gap[0]), cy = y + Math.floor(i / 3) * (cellH + gap[1]), ink = q.on ? '#ffffff' : q.off ? C.off : C.text, p = colors(C, dark, q);
    l.box(cx, cy, cw, cellH, { r: 0.6, fill: q.on ? C.tealFill : C.raised, line: q.on ? C.teal : C.edge });
    l.draw(cx + (cw - W * k) / 2, cy + 0.55 * k, W * k, H * k, `${q.id}|${q.on}|${!!q.off}|${dark}`, (g, pw) => { g.scale(pw / W, pw / W); g.lineCap = 'round'; SIGNS[q.id](g, p); });
    l.put(q.label, cx + cw / 2, cy + 5.02 * k, { size: k > 1.1 ? T.body : T.label, weight: q.on ? 600 : 500, align: 'center', color: ink, w: cw - 0.4 }); if (q.on) l.glyph(q.working ? 'DotsHorizontal' : 'Check', cx + cw - 0.85, cy + 0.85, q.working ? 1.4 : 1.1, '#ffffff');
    const x0 = i % 3 ? gap[0] / 2 : 0, x1 = i % 3 < 2 ? gap[0] / 2 : 0, y0 = i > 2 ? gap[1] / 2 : 0, y1 = i < 3 ? gap[1] / 2 : 0; l.zone(`layout/${q.id}`, cx - x0, cy - y0, cw + x0 + x1, cellH + y0 + y1, { do: run(q.do), off: q.off, tip: tips ? q.tip : null, shape: 0.6 });
  }); return y + 2 * cellH + gap[1];
}
