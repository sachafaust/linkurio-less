// 3D force layout for the VR page. Pure and deterministic, so a scene always looks the same.
// Runs on the main thread or, when loaded as a module worker, answers {id, n, edges, ...}.
// All pairs repel: the VR page caps a scene at 600 nodes, so no tree is needed.

export function layout({ n, edges, pos = null, mobility = null, iters = 300 }) {
  const p = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const spread = 6 * Math.cbrt(Math.max(1, n));
  if (pos) p.set(pos);
  else for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y);
    p[i * 3] = spread * r * Math.cos(golden * i); p[i * 3 + 1] = spread * y; p[i * 3 + 2] = spread * r * Math.sin(golden * i);
  }
  const deg = new Uint16Array(n), seen = new Set(), springs = [];
  for (const [a, b] of edges) {
    const k = a < b ? a * n + b : b * n + a;
    if (a === b || seen.has(k)) continue;
    seen.add(k); springs.push(a, b); deg[a]++; deg[b]++;
  }
  const v = new Float32Array(n * 3);
  for (let it = 0; it < iters; it++) {
    const alpha = Math.pow(0.001, it / iters) * (pos ? 0.5 : 1);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = p[i * 3] - p[j * 3], dy = p[i * 3 + 1] - p[j * 3 + 1], dz = p[i * 3 + 2] - p[j * 3 + 2];
      const d2 = dx * dx + dy * dy + dz * dz + 0.01;
      let f = (30 * alpha) / (d2 + 0.5);
      if (d2 < 9) f += (alpha * 0.6 * (3 - Math.sqrt(d2))) / 3;
      v[i * 3] += dx * f; v[i * 3 + 1] += dy * f; v[i * 3 + 2] += dz * f;
      v[j * 3] -= dx * f; v[j * 3 + 1] -= dy * f; v[j * 3 + 2] -= dz * f;
    }
    for (let e = 0; e < springs.length; e += 2) {
      const a = springs[e], b = springs[e + 1];
      const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
      const rest = 5 + 0.6 * Math.sqrt(Math.max(deg[a], deg[b]));
      const f = ((d - rest) / d) * alpha * (1 / Math.min(deg[a], deg[b]));
      const wa = deg[b] / (deg[a] + deg[b]), wb = 1 - wa;
      v[a * 3] += dx * f * wa; v[a * 3 + 1] += dy * f * wa; v[a * 3 + 2] += dz * f * wa;
      v[b * 3] -= dx * f * wb; v[b * 3 + 1] -= dy * f * wb; v[b * 3 + 2] -= dz * f * wb;
    }
    for (let i = 0; i < n; i++) {
      const m = mobility ? mobility[i] : 1;
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c;
        v[q] = (v[q] - p[q] * 0.01 * alpha) * 0.6;
        const step = Math.max(-4, Math.min(4, v[q])) * m;
        p[q] += step;
      }
    }
  }
  return p;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ev => {
    const out = layout(ev.data);
    self.postMessage({ id: ev.data.id, pos: out }, [out.buffer]);
  };
}
