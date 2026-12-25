// The map in "Understand your data model": where each category stands, and how the map is drawn on a flat sheet.
// Pure. Units of the map are its own; the panel says how many pixels one of them takes.
import { fit, inkOn, measure } from './_kit.js';

/**
 * A generator, so that the page can give it a few milliseconds per frame. It yields while it works and returns
 * { names, x, y, links: [{ a, b, type }], at: Map name -> index, box: [x0, y0, x1, y1] }. The same input gives the same map.
 */
export function* layoutMap(schema) {
  const names = Object.keys(schema?.categories || {}), n = names.length, at = new Map(names.map((c, i) => [c, i])), x = new Float32Array(n), y = new Float32Array(n);
  const links = (schema?.links || []).filter(l => l.source !== l.target && at.has(l.source) && at.has(l.target)).map(l => ({ a: at.get(l.source), b: at.get(l.target), type: l.type }));
  const near = names.map(() => []); for (const { a, b } of links) { near[a].push(b); near[b].push(a); }
  const parts = [], seen = new Uint8Array(n); for (let i = 0; i < n; i++) { if (seen[i]) continue; const part = [i]; seen[i] = 1; for (let k = 0; k < part.length; k++) for (const j of near[part[k]]) if (!seen[j]) { seen[j] = 1; part.push(j); } parts.push(part); }
  parts.sort((p, q) => q.length - p.length || p[0] - q[0]);
  const boxes = []; for (const part of parts) {
    if (part.length === 1) { boxes.push({ part, x0: -0.5, y0: -0.5, w: 1, h: 1 }); continue; }
    part.sort((p, q) => near[q].length - near[p].length || p - q); part.forEach((i, k) => { const r = 0.7 * Math.sqrt(k), a = k * 2.39996; x[i] = r * Math.cos(a); y[i] = r * Math.sin(a); }); // sunflower, the busiest in the middle
    const inside = new Set(part), own = links.filter(l => inside.has(l.a)), fx = new Float32Array(n), fy = new Float32Array(n), rounds = part.length > 60 ? 260 : 160;
    for (let round = 0; round < rounds; round++) {
      const heat = 0.9 * (1 - round / rounds) ** 1.4 + 0.01; for (const i of part) fx[i] = fy[i] = 0;
      for (let p = 0; p < part.length; p++) for (let q = p + 1; q < part.length; q++) { const i = part[p], j = part[q], dx = x[i] - x[j], dy = y[i] - y[j], d2 = dx * dx + dy * dy + 0.01, f = d2 > 90 ? 0 : (1 / d2) * (d2 < 1 ? 2 : 1); fx[i] += dx * f; fy[i] += dy * f; fx[j] -= dx * f; fy[j] -= dy * f; }
      for (const { a, b } of own) { const dx = x[b] - x[a], dy = y[b] - y[a], d = Math.hypot(dx, dy) || 0.01, k = 0.5 * (d - 1.2) / d / Math.sqrt(Math.min(near[a].length, near[b].length)); fx[a] += dx * k; fy[a] += dy * k; fx[b] -= dx * k; fy[b] -= dy * k; }
      for (const i of part) { fx[i] -= x[i] * 0.035; fy[i] -= y[i] * 0.035; const l = Math.hypot(fx[i], fy[i]) || 1, s = Math.min(heat, l) / l; x[i] += fx[i] * s; y[i] += fy[i] * s; } if (part.length > 20) yield round / rounds;
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const i of part) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]); } boxes.push({ part, x0: x0 - 0.6, y0: y0 - 0.6, w: x1 - x0 + 1.2, h: y1 - y0 + 1.2 });
  }
  // The parts stand in rows, the largest first, in a sheet a little wider than high.
  const area = boxes.reduce((a, b) => a + b.w * b.h, 0), wide = Math.max(boxes[0]?.w || 1, Math.sqrt(area * 1.15)); let cx = 0, cy = 0, row = 0, x1 = 1;
  for (const b of boxes) { if (cx && cx + b.w > wide + 0.01) { cx = 0; cy += row; row = 0; } for (const i of b.part) { x[i] += cx - b.x0; y[i] += cy - b.y0; } cx += b.w; row = Math.max(row, b.h); x1 = Math.max(x1, cx); }
  return { names, x, y, links, at, box: [0, 0, x1, cy + row] };
}

/** The view that shows the whole map in w x h pixels: { k pixels per unit, x, y the middle }. */
export function wholeView(map, w, h) { const [x0, y0, x1, y1] = map.box; return { k: Math.min(w / (x1 - x0 + 0.8), h / (y1 - y0 + 0.8)), x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; }
const radius = (map, i, k) => Math.max(6, Math.min(34, k * 0.26));
/** The category nearest to a pixel, within `reach` pixels of its edge, or -1. */
export function nearest(map, view, w, h, px, py, reach) { let best = -1, least = reach; for (let i = 0; i < map.names.length; i++) { const d = Math.hypot((map.x[i] - view.x) * view.k + w / 2 - px, (map.y[i] - view.y) * view.k + h / 2 - py) - radius(map, i, view.k); if (d < least) { least = d; best = i; } } return best; }

/** look(name) = { color, icon }; label(name) = its text; paths(icon) = Path2D or null. picked: index or -1. */
export function drawMap(g, w, h, map, view, { look, label, icon, picked = -1, C, size = 40, font, keep = [] }) {
  const X = i => (map.x[i] - view.x) * view.k + w / 2, Y = i => (map.y[i] - view.y) * view.k + h / 2, mine = new Set(); g.lineCap = 'round';
  for (const pass of [0, 1]) for (const { a, b } of map.links) {
    const on = a === picked || b === picked; if (on !== !!pass) continue; if (on) { mine.add(a); mine.add(b); } const ax = X(a), ay = Y(a), bx = X(b), by = Y(b); if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > w || Math.max(ay, by) < 0 || Math.min(ay, by) > h) continue;
    const d = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / d, uy = (by - ay) / d, r = radius(map, b, view.k), ex = bx - ux * r, ey = by - uy * r, s = on ? 13 : Math.min(10, 4 + view.k * 0.06); g.strokeStyle = g.fillStyle = on ? C.teal : C.edge; g.lineWidth = on ? 3.5 : 1.5;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ex - ux * s * 0.8, ey - uy * s * 0.8); g.stroke(); g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - ux * s - uy * s * 0.5, ey - uy * s + ux * s * 0.5); g.lineTo(ex - ux * s + uy * s * 0.5, ey - uy * s - ux * s * 0.5); g.fill();
  }
  const order = map.names.map((_, i) => i).filter(i => { const x = X(i), y = Y(i); return x > -60 && x < w + 60 && y > -60 && y < h + 60; });
  for (const i of order) {
    const { color, icon: name } = look(map.names[i]), r = radius(map, i, view.k), x = X(i), y = Y(i); g.globalAlpha = picked < 0 || i === picked || mine.has(i) ? 1 : 0.55; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = i === picked ? 6 : 2; g.strokeStyle = i === picked ? C.teal : '#f3ead7'; g.stroke();
    const p = r > 11 && name ? icon(name) : null; if (p) { g.save(); g.translate(x, y); g.scale(r * 1.15 / 24, r * 1.15 / 24); g.translate(-12, -12); g.fillStyle = inkOn(color); g.fill(p); g.restore(); }
  } g.globalAlpha = 1;
  // Names keep the size that can be read. The picked one comes first, then its neighbours, then the busiest; what does not fit waits for a zoom.
  const busy = new Uint16Array(map.names.length); for (const { a, b } of map.links) { busy[a]++; busy[b]++; } const rank = i => (i === picked ? 0 : mine.has(i) ? 1 : 2), taken = [...keep], most = view.k < 40 ? 18 : 60; let shown = 0; const free = (x, y, a, b) => taken.every(t => x + a < t[0] || x > t[0] + t[2] || y + b < t[1] || y > t[1] + t[3]);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; for (const i of order.sort((a, b) => rank(a) - rank(b) || busy[b] - busy[a])) {
    if (taken.length > most) break; const weight = i === picked ? 600 : 400, s = fit(label(map.names[i]), 460, size, weight), tw = measure(s, size, weight), y = Y(i) + radius(map, i, view.k) + size * 0.75; let x = X(i); x = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, x)); if (Math.abs(x - X(i)) > tw / 2 + 10 || (i !== picked && !free(x - tw / 2 - 6, y - size * 0.55, tw + 12, size * 1.1))) continue;
    taken.push([x - tw / 2 - 6, y - size * 0.55, tw + 12, size * 1.1]); g.font = `${weight} ${size}px ${font}`; g.strokeStyle = C.bg; g.lineWidth = 7; g.strokeText(s, x, y); g.fillStyle = i === picked ? C.teal : C.text; g.fillText(s, x, y);
  }
  // Types stand on the lines of the picked category, when there is room.
  for (const { a, b, type } of map.links) { if (a !== picked && b !== picked || shown > 7) continue; const s = fit(type, 420, size * 0.85), tw = measure(s, size * 0.85), x = (X(a) + X(b)) / 2, y = (Y(a) + Y(b)) / 2, len = Math.hypot(X(a) - X(b), Y(a) - Y(b)); if (len < size * 3 || x - tw / 2 < 0 || x + tw / 2 > w || y < size || y > h - size || !free(x - tw / 2, y - size * 0.5, tw, size)) continue; shown++; taken.push([x - tw / 2, y - size * 0.5, tw, size]); g.font = `400 ${Math.round(size * 0.85)}px ${font}`; g.strokeStyle = C.bg; g.lineWidth = 7; g.strokeText(s, x, y); g.fillStyle = C.muted; g.fillText(s, x, y); }
}
