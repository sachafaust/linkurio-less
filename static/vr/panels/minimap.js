// Minimap: the whole graph seen from the head, with a frame round what fills the view. A press brings that spot to the middle.
// The picture follows the graph and the head. It is looked at eight times a second and painted only when something moved.
const EVERY = 125, W = 10, H = 6.6, BG = { dark: '#23262c', light: '#ffffff' };

/** Pixels per map unit and the middle, so the graph fills the sheet and the frame of the view fits when it is not much larger. */
export function fitMap(d, w, h) {
  let x = 0.2, y = 0.2; for (let i = 0; i < d.n; i++) if (d.show[i]) { x = Math.max(x, Math.abs(d.xy[i * 2])); y = Math.max(y, Math.abs(d.xy[i * 2 + 1])); }
  const b = d.box, fit = (a, c) => Math.min((w / 2 - 8) / a, (h / 2 - 8) / c), whole = fit(x, y); return Math.max(whole * 0.6, Math.min(whole, fit(Math.abs(b.x) + b.w, Math.abs(b.y) + b.h)));
}
export function paint(g, w, h, d, k) {
  const X = i => w / 2 + d.xy[i * 2] * k, Y = i => h / 2 - d.xy[i * 2 + 1] * k; g.strokeStyle = 'rgba(140,146,156,.45)'; g.lineWidth = 1; g.beginPath();
  for (const p of d.pairs) if (d.show[p.a] && d.show[p.b]) { g.moveTo(X(p.a), Y(p.a)); g.lineTo(X(p.b), Y(p.b)); } g.stroke();
  for (let i = 0; i < d.n; i++) if (d.show[i]) { g.fillStyle = d.show[i] === 2 ? '#6b7079' : d.color[i] || '#9e9e9e'; g.beginPath(); g.arc(X(i), Y(i), 4, 0, 7); g.fill(); }
  const b = d.box, side = (v, most) => Math.max(3, Math.min(most - 3, v)), x0 = side(w / 2 + (b.x - b.w) * k, w), x1 = side(w / 2 + (b.x + b.w) * k, w), y0 = side(h / 2 - (b.y + b.h) * k, h), y1 = side(h / 2 - (b.y - b.h) * k, h); g.strokeStyle = '#148f8a'; g.lineWidth = 4; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
}
/** A number that changes when the picture does. */
function mark(d) {
  let a = d.version | 0; const add = v => { a = Math.imul(a ^ (v | 0), 16777619); }; add(d.n); add(d.box.x * 60); add(d.box.y * 60); add(d.box.w * 60); add(d.box.h * 60);
  for (let i = 0; i < d.n; i++) { add(d.xy[i * 2] * 150); add(d.xy[i * 2 + 1] * 150); add(d.show[i]); } return a;
}

export default {
  name: 'minimap', slot: 'minimap', look: 'bar', size: [W, H], pad: 0.4, typing: 'hide', show: m => !!m.S.prefs?.minimap && m.G.nodes.length > 0,
  /** Called once by main.js. */
  start(app) {
    let last = null; const mini = app.data.minimap = { map: null, version: 0, k: 1 };
    setInterval(() => {
      const p = app.ui.panel('minimap'); if (!p?.visible) { last = null; return; } const r = app.space.room(), d = app.view.minimap({ halfWidth: Math.atan((r.r - r.l) / 2), halfHeight: Math.atan((r.t - r.b) / 2) }), now = mark(d); if (now === last) return;
      last = now; mini.map = d; mini.version++; mini.k = fitMap(d, Math.round((W - 0.8) * 36), Math.round((H - 0.8) * 36)); p.relayout();
    }, EVERY);
  },
  commands: {
    /** x and y in map units. Only the place of the graph changes, not its size or turn. */
    'minimap.go'({ x, y }, app) {
      const [px, py, pz] = app.view.minimap().at(x, y), t = app.space.goal(), r = app.space.room(), c = Math.cos(t.yaw), s = Math.sin(t.yaw), cp = Math.cos(t.pitch), sp = Math.sin(t.pitch), cg = Math.cos(r.g), sg = Math.sin(r.g);
      const ax = (px * c + pz * s) * t.scale, az = (-px * s + pz * c) * t.scale, ay = py * t.scale, X = ax + t.pos.x, Y = ay * cp - az * sp + t.pos.y, Z = ay * sp + az * cp + t.pos.z; // the spot, seen from the head
      const down = Y * cg - Z * sg, away = -(Y * sg + Z * cg), dx = (r.l + r.r) / 2 * away - X, dy = (r.t + r.b) / 2 * away - down; t.pos.x += dx; t.pos.y += dy * cg; t.pos.z -= dy * sg; app.space.framed = false; app.space.keepClear(t); app.space.go(t);
    },
  },
  layout(l, m) {
    const d = m.data.minimap, w = l.w, h = l.ph - 2 * l.pad; l.box(l.x, l.y, w, h, { r: 0.3, fill: BG[m.theme] || BG.dark }); if (!d?.map) return;
    l.draw(l.x, l.y, w, h, d.version + m.theme, (g, pw, ph) => paint(g, pw, ph, d.map, d.k));
    l.zone('map', l.x, l.y, w, h, { tip: 'Press a spot to bring it to the middle', do: e => ({ cmd: 'minimap.go', args: { x: (e.x - 0.5) * w * 36 / d.k, y: (0.5 - e.y) * h * 36 / d.k } }) });
  },
};
