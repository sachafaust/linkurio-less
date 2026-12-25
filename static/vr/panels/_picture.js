// The graph as a flat picture, for Export image. A photograph of it is taken once, when the dialog opens: where each node and
// relationship stands on paper. Drawing it is pure canvas work, so the preview and the file come from the same code.
// The look follows render.js: category disc with its icon, cream rim, coloured relationships with arrows, names under the nodes.
import { EMPTY, masks } from '../select.js';
import { FONT, fit, inkOn, measure } from './_kit.js';

const PX = 13 / 0.0305, BASE = 0.0305, SEEN = [0.9, 0.62], VIEW_W = 1440, PAD = 40, TAU = Math.PI * 2; // 2D pixels per metre; radius of a node; half of what a wearer takes in, as tangents (space.js)
export const PAPER = { dark: { bg: '#1d1f24', text: '#e6e6e6', halo: '#1d1f24', muted: '#a0a4ab', grey: '#4a4d55', greyEdge: '#3a3d45' }, light: { bg: '#f8f8f8', text: '#303030', halo: '#f8f8f8', muted: '#6a6a6a', grey: '#dedede', greyEdge: '#e9e9e9' } };
export const MOST = 8000, MOST_PIXELS = 36e6; // a side, and in all: a canvas of 8,000 x 8,000 takes 256 MB, which a headset does not spare

/** { whole, view }: two sheets { w, h, nodes, curves, frames } in pixels at 1x. app as main.js gives it. */
export function photograph(app) {
  const { S, space, style, view: seen } = app, { G } = S, { pose } = space, rig = app.ui.group.parent, n = G.nodes.length, m = masks(G, { sel: EMPTY, result: G.doc.result, path: S.path?.route }), cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch);
  const at = i => { const x = S.pos[i * 3], y = S.pos[i * 3 + 1], z = S.pos[i * 3 + 2], u = x * cy + z * sy, w = z * cy - x * sy; return [u * pose.scale + pose.pos.x, (y * cp - w * sp) * pose.scale + pose.pos.y, (y * sp + w * cp) * pose.scale + pose.pos.z]; }; // as main.js places the graph: Rx(pitch) · Ry(yaw)
  const where = G.nodes.map((_, i) => at(i)), lines = G.curves.map((c, k) => { if (G.curveHidden[k]) return null; const out = []; for (let j = 0; j <= 10; j++) { const p = seen.linkPoint(k, j / 10); if (!p) return null; rig.worldToLocal(p); out.push([p.x, p.y, p.z]); } return out; });
  let eye = [0, 0, 0], turn = p => p; if (app.head) { const e = rig.worldToLocal(app.head.pos.clone()), q = rig.quaternion.clone().invert().multiply(app.head.q).invert(), v = e.clone(); eye = [e.x, e.y, e.z]; turn = p => { v.set(...p).applyQuaternion(q); return [v.x, v.y, v.z]; }; }
  const f = VIEW_W / 2 / SEEN[0], vw = VIEW_W, vh = Math.round(VIEW_W * SEEN[1] / SEEN[0]);
  const flat = p => [(p[0] - pose.pos.x) / pose.scale * PX, -(p[1] - pose.pos.y) / pose.scale * PX, p[2], PX], through = p => { const q = turn([p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]); return q[2] > -0.12 ? null : [q[0] / -q[2] * f + vw / 2, -q[1] / -q[2] * f + vh / 2, q[2], f * pose.scale / -q[2]]; };
  const sheet = put => {
    const spots = where.map((p, i) => (G.hidden[i] ? null : put(p))), nodes = [], curves = [], frames = [];
    G.nodes.forEach((d, i) => { const p = spots[i]; if (!p) return; const look = style.node(d); nodes.push({ x: p[0], y: p[1], z: p[2], r: BASE * look.size * p[3], color: look.color, icon: look.icon, letter: look.letter, dashed: look.ring === 'dashed', grey: !!G.grey[i], dim: !!m.dim[i], pinned: !!G.pinned[i], more: G.badge[i] || 0, count: d.kind === 'group' ? look.count ?? d.members?.length : null, caption: d.caption && d.kind !== 'node' ? d.caption : style.nodeCaption(d) }); });
    G.curves.forEach((c, k) => { const pts = lines[k]?.map(put); if (!pts || pts.some(p => !p) || !spots[c.a] || !spots[c.b]) return; const s = G.nodes[c.b]; curves.push({ pts, z: Math.min(pts[0][2], pts[10][2]), color: c.color, width: c.width, k: pts[5][3] / PX, dashed: c.dashed, end: BASE * style.node(s).size * spots[c.b][3], loop: c.loop, label: c.labelAlways || style.always ? c.label : '', grey: !!G.curveGrey[k], dim: !!m.dimCurves[k], path: !!m.pathCurves[k] }); });
    for (const g of G.groups) if (g.open) { const own = nodes.length && g.members.map(id => G.index.get(id)).filter(i => i !== undefined && spots[i]); if (!own?.length) continue; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const i of own) { const [x, y, , k] = spots[i], r = BASE * k * 1.6; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r * 1.6); } frames.push({ x: x0 - 10, y: y0 - 10, w: x1 - x0 + 20, h: y1 - y0 + 20, caption: g.caption }); }
    return { nodes: nodes.sort((a, b) => a.z - b.z), curves: curves.sort((a, b) => a.z - b.z), frames };
  };
  const all = sheet(flat); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const grow = (x, y, r, b = r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + b); };
  for (const q of all.nodes) { grow(q.x, q.y, q.r, q.r + 18); if (q.caption) grow(q.x, q.y, measure(fit(q.caption, 160, 12), 12) / 2, 0); } for (const c of all.curves) for (const p of c.pts) grow(p[0], p[1], 0); for (const g of all.frames) { grow(g.x, g.y, 0); grow(g.x + g.w, g.y + g.h, 0); } if (x0 === Infinity) { x0 = y0 = 0; x1 = y1 = 1; }
  const dx = PAD - x0, dy = PAD - y0; for (const q of [...all.nodes, ...all.frames]) { q.x += dx; q.y += dy; } for (const c of all.curves) for (const p of c.pts) { p[0] += dx; p[1] += dy; }
  return { whole: { ...all, w: x1 - x0 + 2 * PAD, h: y1 - y0 + 2 * PAD }, view: { ...sheet(through), w: vw, h: vh } };
}

/** The size of the file in pixels, and the factor that gives it: never over 8,000 a side. */
export function sizeOf(sheet, scale) { const k = Math.min(scale, MOST / sheet.w, MOST / sheet.h, Math.sqrt(MOST_PIXELS / (sheet.w * sheet.h))); return { k, w: Math.min(MOST, Math.ceil(sheet.w * k)), h: Math.min(MOST, Math.ceil(sheet.h * k)) }; }

/** Draws a sheet at the origin of g, k canvas pixels for one of the sheet's. icon(name) gives a Path2D. bg null leaves it clear. */
export function develop(g, sheet, k, { theme = 'dark', bg = true, icon = () => null } = {}) {
  const T = PAPER[theme] || PAPER.dark; if (bg) { g.fillStyle = T.bg; g.fillRect(0, 0, Math.ceil(sheet.w * k), Math.ceil(sheet.h * k)); } g.save(); g.scale(k, k); g.lineCap = g.lineJoin = 'round'; const fine = 0.8 / k;
  for (const f of sheet.frames) { g.strokeStyle = T.muted; g.lineWidth = Math.max(1.2, fine); g.beginPath(); g.roundRect(f.x, f.y, f.w, f.h, 14); g.stroke(); g.globalAlpha = 0.06; g.fillStyle = T.text; g.fill(); g.globalAlpha = 1; }
  for (const c of sheet.curves) {
    const color = c.grey ? T.greyEdge : c.path ? '#e07a5f' : c.color, w = Math.max(fine, c.width * 1.8 * c.k * (c.path ? 1.3 : 1)), tip = c.pts[10], back = c.pts[9], d = Math.hypot(tip[0] - back[0], tip[1] - back[1]) || 1, ux = (tip[0] - back[0]) / d, uy = (tip[1] - back[1]) / d, x = tip[0] - ux * (c.loop ? 0 : c.end), y = tip[1] - uy * (c.loop ? 0 : c.end), s = Math.max(4 * fine, w * 1.6 + 4 * c.k);
    g.globalAlpha = c.dim ? 0.18 : 1; g.strokeStyle = g.fillStyle = color; g.lineWidth = w; if (c.dashed) g.setLineDash([w * 3, w * 3]); g.beginPath(); g.moveTo(c.pts[0][0], c.pts[0][1]); const far = (p, i) => i < 9 || Math.hypot(p[0] - tip[0], p[1] - tip[1]) > c.end + s; c.pts.forEach((p, i) => { if (i && i < 10 && far(p, i)) g.lineTo(p[0], p[1]); }); g.lineTo(x - ux * s * 0.7, y - uy * s * 0.7); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - ux * s - uy * s * 0.5, y - uy * s + ux * s * 0.5); g.lineTo(x - ux * s + uy * s * 0.5, y - uy * s - ux * s * 0.5); g.fill();
  }
  const disc = (x, y, r, color, rim) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = color; g.fill(); if (rim) { g.strokeStyle = '#f3ead7'; g.lineWidth = Math.max(fine, r * rim); g.stroke(); } }, glyph = (name, x, y, size, color) => { const p = icon(name); if (!p) return false; g.save(); g.translate(x, y); g.scale(size / 24, size / 24); g.translate(-12, -12); g.fillStyle = color; g.fill(p); g.restore(); return true; };
  const text = (s, x, y, size, color, { weight = 400, halo = true } = {}) => { g.font = `${weight} ${size}px ${FONT}`; if (halo) { g.strokeStyle = T.halo; g.lineWidth = 3; g.strokeText(s, x, y); } g.fillStyle = color; g.fillText(s, x, y); };
  g.textAlign = 'center'; g.textBaseline = 'middle'; for (const n of sheet.nodes) {
    const color = n.grey ? T.grey : n.color; g.globalAlpha = n.dim ? 0.22 : 1; disc(n.x, n.y, n.r, color, 0.08); if (n.dashed) { g.setLineDash([5, 4]); g.strokeStyle = T.text; g.lineWidth = 1.5; g.beginPath(); g.arc(n.x, n.y, n.r + 3, 0, TAU); g.stroke(); g.setLineDash([]); }
    if (!n.grey && n.r * k > 4 && !glyph(n.icon, n.x, n.y, n.r * 1.16, inkOn(color))) text(n.letter || '?', n.x, n.y, n.r, inkOn(color), { weight: 600, halo: false });
    if (!n.grey && n.r * k > 6) { const b = Math.max(6, n.r * 0.42), bx = n.x + n.r * 0.72; const label = n.count ? 'x' + n.count : n.more > 0 && !n.dashed ? (n.more > 999 ? '999+' : String(n.more)) : null; if (label) { disc(bx, n.y - n.r * 0.72, b + Math.max(0, label.length - 2) * b * 0.25, color, 0.14); text(label, bx, n.y - n.r * 0.72, b * 0.95, inkOn(color), { weight: 500, halo: false }); } if (n.pinned) { disc(bx, n.y + n.r * 0.72, b * 0.85, color, 0.14); glyph('PinOutline', bx, n.y + n.r * 0.72, b * 1.2, inkOn(color)); } }
  }
  // Names never cover each other. In space one node can stand behind another, so the nearer one keeps its name.
  const taken = [], free = b => taken.every(t => b[0] > t[2] || b[2] < t[0] || b[1] > t[3] || b[3] < t[1]), size = 12; for (const n of [...sheet.nodes].sort((a, b) => a.dim - b.dim || b.z - a.z)) {
    if (n.grey || !n.caption || n.x < 0 || n.y < 0 || n.x > sheet.w || n.y > sheet.h) continue; const s = fit(n.caption, 160, size), w = measure(s, size) / 2, y = n.y + n.r + 4 + size / 2, b = [n.x - w, y - size / 2, n.x + w, y + size / 2]; if (!free(b)) continue; taken.push(b); g.globalAlpha = n.dim ? 0.35 : 1; text(s, n.x, y, size, T.text); }
  for (const c of sheet.curves) if (c.label && !c.grey) { const [x, y] = c.pts[5], s = fit(c.label, 160, 10), w = measure(s, 10) / 2, b = [x - w, y - 5, x + w, y + 5]; if (!free(b)) continue; taken.push(b); g.globalAlpha = c.dim ? 0.35 : 1; text(s, x, y, 10, T.muted); }
  g.globalAlpha = 1; for (const f of sheet.frames) if (f.caption) text(fit(f.caption, 240, 13), f.x + f.w / 2, f.y - 10, 13, T.text, { weight: 600 }); g.restore();
}
