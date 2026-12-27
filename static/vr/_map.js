// Where the categories of a data schema stand on a flat sheet, in units of its own. schema.js puts one such sheet in each district of its wall.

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
