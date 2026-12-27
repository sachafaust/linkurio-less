// Layouts and live physics for the VR page. No imports, no DOM, deterministic.
// Positions are Float32Array xyz in metres, graph-local, centred on 0; +z points at the wearer.
// Indexes are those of derive(): nodes, hub groups and collapsed groups, with G.pairs as the links.
// The same file is the module worker that computes the layouts.

export const RADIUS = 0.85;   // 95% of the nodes of a layout lie within this, up, down, and in depth
export const WIDE = { force: 1.85, families: 1.85, layers: 2.9, sphere: 1.3 }; // and this many times as far to the sides: a view is wider than it is high
export const GAP = 0.05;      // free space wanted between two node surfaces
export const LAYOUTS = ['force', 'hierarchical', 'radial', 'families', 'layers', 'sphere']; // the first three are those of the 2D page, and lie in one plane but for force
export const SIDES = ['TB', 'BT', 'LR', 'RL'];

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Used when load() gets no radius array: about the size view.js gives a node.
const guessRadius = () => 0.0305;
const MANY = 300;             // above this many nodes, pairs are found through a grid

// ---------- graph helpers ------------------------------------------------------------
const ends = l => Array.isArray(l) ? l : [l.a, l.b]; // [a, b], or a pair of derive()
function prepare(job) {
  const { n } = job, seen = new Set(), links = [];
  for (const l of job.links) {
    const [a, b] = ends(l), k = a < b ? a * n + b : b * n + a;
    if (a === b || a < 0 || b < 0 || a >= n || b >= n || seen.has(k)) continue;
    seen.add(k); links.push([a, b]);
  }
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b] of links) { adj[a].push(b); adj[b].push(a); }
  const degree = job.degree || adj.map(l => l.length);
  return { ...job, links, adj, deg: adj.map(l => l.length), degree, families: job.families || new Int32Array(n).fill(-1),
    categories: job.categories || null, radius: job.radius || Float32Array.from({ length: n }, guessRadius) };
}
const rootOf = (g, root) => root >= 0 && root < g.n ? root : g.deg.reduce((best, d, i) => d > g.deg[best] ? i : best, 0);

function hops(g, root) { // distance from root; what it cannot reach sits one shell further out
  const d = new Int32Array(g.n).fill(-1), q = [root]; d[root] = 0; let max = 0;
  for (let h = 0; h < q.length; h++) for (const j of g.adj[q[h]]) if (d[j] < 0) { max = d[j] = d[q[h]] + 1; q.push(j); }
  return d.map(v => v < 0 ? max + 1 : v);
}

// A node tied to a large part of the graph says nothing about who belongs together.
function hubsOf(g) { const cut = Math.max(12, g.n * 0.22); return g.deg.map(d => d >= cut); }

// Louvain on the graph without its hubs. Nodes tied to hubs only are grouped by kind.
function communities(g) {
  const { n } = g, hub = hubsOf(g), com = Int32Array.from({ length: n }, (_, i) => i);
  let nbr = g.adj.map((l, i) => { const m = new Map(); if (!hub[i]) for (const j of l) if (!hub[j]) m.set(j, 1); return m; });
  let self = new Float64Array(n);
  for (let level = 0; level < 4; level++) {
    const size = nbr.length, c = Int32Array.from({ length: size }, (_, i) => i);
    const k = nbr.map((m, i) => { let s = self[i]; for (const w of m.values()) s += w; return s; });
    const tot = Float64Array.from(k), m2 = k.reduce((s, v) => s + v, 0); if (!m2) break;
    let any = false;
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let i = 0; i < size; i++) {
        if (!nbr[i].size) continue;
        const w = new Map(); for (const [j, x] of nbr[i]) w.set(c[j], (w.get(c[j]) || 0) + x);
        tot[c[i]] -= k[i];
        let best = c[i], gain = (w.get(best) || 0) - tot[best] * k[i] / m2;
        for (const [t, x] of w) { const v = x - tot[t] * k[i] / m2; if (v > gain + 1e-9) { gain = v; best = t; } }
        tot[best] += k[i]; if (best !== c[i]) { c[i] = best; moved = any = true; }
      }
      if (!moved) break;
    }
    if (!any) break;
    const id = new Map(); for (const v of c) if (!id.has(v)) id.set(v, id.size);
    const next = Array.from({ length: id.size }, () => new Map()), loops = new Float64Array(id.size);
    for (let i = 0; i < size; i++) {
      const a = id.get(c[i]); loops[a] += self[i];
      for (const [j, x] of nbr[i]) { const b = id.get(c[j]); if (a === b) loops[a] += x; else next[a].set(b, (next[a].get(b) || 0) + x); }
    }
    for (let i = 0; i < n; i++) com[i] = id.get(c[com[i]]);
    nbr = next; self = loops;
  }
  const kind = i => g.categories ? 'c' + g.categories[i] : 'f' + g.families[i];
  const count = new Map(); for (const v of com) count.set(v, (count.get(v) || 0) + 1);
  const names = Array.from({ length: n }, (_, i) => hub[i] ? 'hub' + i : count.get(com[i]) > 1 ? 'k' + com[i] : `leaf${g.adj[i].filter(j => hub[j]).join()}|${kind(i)}`);
  return { hub, ...number(names) };
}
function number(names) { // names -> dense ids in order of first use, with their members
  const id = new Map(), members = [], of = new Int32Array(names.length);
  names.forEach((v, i) => { if (!id.has(v)) { id.set(v, members.length); members.push([]); } of[i] = id.get(v); members[of[i]].push(i); });
  return { of, members };
}

// Families, refined so that one of them never swallows the picture.
function familyGroups(g, root, { share = 0.45, small = 3, max = 12 } = {}) {
  const names = Array.from(g.families, (f, i) => i === root ? 'root' : 'f' + f);
  const count = {}; for (const v of names) count[v] = (count[v] || 0) + 1;
  const com = communities(g);
  const split = names.map((v, i) => v !== 'root' && (v === 'f-1' || count[v] > g.n * share) && count[v] > 8
    ? `${v}/${g.categories ? g.categories[i] : com.of[i]}` : v);
  const parts = {}; for (const v of split) parts[v] = (parts[v] || 0) + 1;
  const kept = new Set(Object.entries(parts).filter(([v, c]) => c >= small || !v.includes('/')).sort((a, b) => b[1] - a[1]).slice(0, max).map(([v]) => v));
  return number(split.map(v => kept.has(v) || v === 'root' ? v : v.split('/')[0] + '/rest'));
}

// ---------- geometry helpers ---------------------------------------------------------
const fib = (i, n) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y); return [r * Math.sin(GOLDEN * i), y, r * Math.cos(GOLDEN * i)]; };

// Balls around a centre ball, wide rather than deep, so the wearer sees all of them.
function packBalls(radii, pull, centre, gap, flat = [1, 1.25, 2.1]) {
  const K = radii.length, c = new Float64Array(K * 3), order = radii.map((_, i) => i).filter(i => i !== centre).sort((a, b) => radii[b] - radii[a] || a - b);
  const big = Math.max(...radii, 0.01);
  order.forEach((k, i) => { const a = i * GOLDEN + 0.35, r = big * 1.2 + (radii[centre] || 0) + radii[k]; c[k * 3] = Math.cos(a) * r * (1 + i * 0.02); c[k * 3 + 1] = Math.sin(a) * r * 0.85; c[k * 3 + 2] = ((i % 3) - 1) * r * 0.28; });
  for (let it = 0; it < 500; it++) {
    const al = it < 380 ? 0.05 * (1 - it / 380) : 0;
    for (const [a, b, w] of pull) {
      if (a === centre || b === centre) continue;
      for (let q = 0; q < 3; q++) { const d = (c[b * 3 + q] - c[a * 3 + q]) * al * Math.min(0.5, w * 0.06); c[a * 3 + q] += d; c[b * 3 + q] -= d; }
    }
    for (let k = 0; k < K; k++) if (k !== centre) for (let q = 0; q < 3; q++) c[k * 3 + q] *= 1 - al * flat[q] * 0.5;
    for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) {
      const dx = c[a * 3] - c[b * 3], dy = c[a * 3 + 1] - c[b * 3 + 1], dz = c[a * 3 + 2] - c[b * 3 + 2], d = Math.hypot(dx, dy, dz) || 1e-3;
      const over = radii[a] + radii[b] + gap - d; if (over <= 0) continue;
      const fa = a === centre ? 0 : b === centre ? 1 : radii[b] / (radii[a] + radii[b]), f = over / d;
      c[a * 3] += dx * f * fa; c[a * 3 + 1] += dy * f * fa; c[a * 3 + 2] += dz * f * fa;
      c[b * 3] -= dx * f * (1 - fa); c[b * 3 + 1] -= dy * f * (1 - fa); c[b * 3 + 2] -= dz * f * (1 - fa);
    }
  }
  for (let k = 0; k < K; k++) c[k * 3] *= WIDE.force; // the clusters spread sideways, each stays round
  return c;
}

// Calls visit(i, j) once for every pair closer than reach along each axis, and for some pairs that are not.
export function near(p, n, reach, visit) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], dim = [1, 1, 1], size = [reach, reach, reach];
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { const v = p[i * 3 + q]; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; }
  for (let q = 0; q < 3; q++) { size[q] = Math.max(reach, (hi[q] - lo[q]) / 40, 1e-9); dim[q] = Math.floor((hi[q] - lo[q]) / size[q]) + 1; }
  const [X, Y, Z] = dim, head = new Int32Array(X * Y * Z).fill(-1), next = new Int32Array(n), cell = (i, q) => Math.min(dim[q] - 1, Math.floor((p[i * 3 + q] - lo[q]) / size[q])), at = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) { const x = at[i * 3] = cell(i, 0), y = at[i * 3 + 1] = cell(i, 1), z = at[i * 3 + 2] = cell(i, 2), c = x + X * (y + Y * z); next[i] = head[c]; head[c] = i; }
  for (let i = 0; i < n; i++) {
    const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], x1 = Math.min(X - 1, x + 1), y1 = Math.min(Y - 1, y + 1), z1 = Math.min(Z - 1, z + 1);
    for (let c = Math.max(0, z - 1); c <= z1; c++) for (let b = Math.max(0, y - 1); b <= y1; b++) for (let a = Math.max(0, x - 1); a <= x1; a++) for (let j = head[a + X * (b + Y * c)]; j >= 0; j = next[j]) if (j > i) visit(i, j);
  }
}

// All pairs repel, springs pull, every node may have a home. Units: 1 = usual spacing.
// after(p) may push the points back onto a surface.
function relax(p, n, { springs = [], home = null, homeK = null, iters = 200, charge = 0.5, range = 1e9, same = null, after = null, heat = 1, tick = null }) {
  const v = new Float32Array(n * 3), big = n > MANY; if (big) { range = Math.min(range, 5); iters = Math.min(iters, 160); } // far pushes hardly count, and cost the most
  for (let it = 0; it < iters; it++) {
    const al = heat * Math.pow(0.02, it / iters);
    const push = (i, j) => {
      const dx = p[i * 3] - p[j * 3], dy = p[i * 3 + 1] - p[j * 3 + 1], dz = p[i * 3 + 2] - p[j * 3 + 2], d2 = dx * dx + dy * dy + dz * dz + 0.02; if (d2 > range) return;
      let f = charge * al / (d2 * (same && same[i] === same[j] ? 1 : 0.8)); if (d2 < 1) f += al * 0.5 * (1 - d2);
      v[i * 3] += dx * f; v[i * 3 + 1] += dy * f; v[i * 3 + 2] += dz * f; v[j * 3] -= dx * f; v[j * 3 + 1] -= dy * f; v[j * 3 + 2] -= dz * f;
    };
    if (big) near(p, n, Math.sqrt(range), push); else for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) push(i, j);
    for (const [a, b, rest, k, wa] of springs) {
      const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
      const f = (d - rest) / d * k * al, fa = f * wa, fb = f * (1 - wa);
      v[a * 3] += dx * fa; v[a * 3 + 1] += dy * fa; v[a * 3 + 2] += dz * fa; v[b * 3] -= dx * fb; v[b * 3 + 1] -= dy * fb; v[b * 3 + 2] -= dz * fb;
    }
    for (let q = 0; q < n * 3; q++) {
      if (home) v[q] += (home[q] - p[q]) * homeK[(q / 3) | 0] * al;
      v[q] *= 0.6; p[q] += clamp(v[q], -0.6, 0.6);
    }
    if (after) after(p); if (tick) tick(p, (it + 1) / iters);
  }
  return p;
}

// Push overlapping nodes apart until every pair has its gap. weight 0 holds a node still.
function separate(p, n, need, { iters = 80, after = null, weight = null, reach = Infinity } = {}) { // no pair needs more than reach
  for (let it = 0; it < iters; it++) {
    let worst = 0;
    const part = (i, j) => {
      let dx = p[i * 3] - p[j * 3]; if (dx > reach || dx < -reach) return;
      let dy = p[i * 3 + 1] - p[j * 3 + 1]; if (dy > reach || dy < -reach) return;
      let dz = p[i * 3 + 2] - p[j * 3 + 2]; const min = need(i, j);
      let d2 = dx * dx + dy * dy + dz * dz; if (d2 >= min * min) return;
      if (d2 < 1e-10) { [dx, dy, dz] = fib((i * 7 + j) % 64, 64).map(x => x * 1e-4); d2 = 1e-8; }
      const d = Math.sqrt(d2), over = min - d, wi = weight ? weight[i] : 1, wj = weight ? weight[j] : 1, w = wi + wj; if (!w) return;
      worst = Math.max(worst, over / min); const f = over * 1.02 / d / w;
      p[i * 3] += dx * f * wi; p[i * 3 + 1] += dy * f * wi; p[i * 3 + 2] += dz * f * wi; p[j * 3] -= dx * f * wj; p[j * 3 + 1] -= dy * f * wj; p[j * 3 + 2] -= dz * f * wj;
    };
    if (n > MANY && reach < Infinity) near(p, n, reach, part); else for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) part(i, j);
    if (after) after(p);
    if (worst < 0.01) break;
  }
}
/** Moves nodes aside, only across the view, until few of those near each other in depth hide one another from the front. */
function unveil(p, g, { iters = 60, clear = 2.2 } = {}) { // 2.2: the view draws a node up to 1.9 times as large
  const { n } = g, r = g.radius, deep = n > MANY ? 0.4 : 3, reach = Math.max(deep, reachOf(g));
  for (let it = 0; it < iters; it++) {
    let moved = 0; const part = (i, j) => {
      const min = (r[i] + r[j]) * clear, dx = p[i * 3] - p[j * 3], dy = p[i * 3 + 1] - p[j * 3 + 1]; if (Math.abs(dx) >= min || Math.abs(dy) >= min || Math.abs(p[i * 3 + 2] - p[j * 3 + 2]) > deep) return; let d = Math.hypot(dx, dy); if (d >= min) return;
      const a = GOLDEN * (i * 7 + j), ux = d > 1e-5 ? dx / d : Math.cos(a), uy = d > 1e-5 ? dy / d : Math.sin(a), f = (min - d) * 0.4; p[i * 3] += ux * f; p[i * 3 + 1] += uy * f; p[j * 3] -= ux * f; p[j * 3 + 1] -= uy * f; moved++;
    };
    if (n > MANY) near(p, n, reach, part); else for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) part(i, j); if (!moved) break;
  }
}
const needOf = g => (i, j) => g.radius[i] + g.radius[j] + GAP;
const reachOf = g => { let r = 0; for (const x of g.radius) if (x > r) r = x; return 2 * r + GAP; };

// ---------- the layouts ---------------------------------------------------------
// Clusters sit around the main hub like petals; inside each, its own links shape it and leaves fan outward.
function force(g, root, tick = null) {
  const { n } = g, { hub, of, members } = communities(g), centre = of[root];
  const rad = members.map((m, k) => m.length === 1 ? 0.5 : 0.72 * Math.cbrt(m.length) + 0.25);
  const between = new Map();
  for (const [a, b] of g.links) { const x = Math.min(of[a], of[b]), y = Math.max(of[a], of[b]); if (x !== y) between.set(x * 4096 + y, (between.get(x * 4096 + y) || 0) + 1); }
  const pull = [...between].map(([k, w]) => [Math.floor(k / 4096), k % 4096, w]);
  const c = packBalls(rad, pull, centre, 0.75), p = new Float32Array(n * 3), home = new Float32Array(n * 3), homeK = new Float32Array(n);
  members.forEach((m, k) => {
    const list = [...m].sort((a, b) => g.deg[b] - g.deg[a] || a - b);
    list.forEach((i, r) => { const d = fib(r, list.length), s = list.length > 1 ? rad[k] * Math.cbrt((r + 0.5) / list.length) : 0; for (let q = 0; q < 3; q++) { home[i * 3 + q] = c[k * 3 + q]; p[i * 3 + q] = c[k * 3 + q] + d[q] * s; } homeK[i] = hub[i] ? 0.5 : 0.12; });
  });
  const springs = [];
  for (const [a, b] of g.links) {
    if (hub[a] || hub[b]) continue; // a hub's links are drawn, but they do not shape a cluster
    const inside = of[a] === of[b], wa = g.deg[b] / (g.deg[a] + g.deg[b]);
    springs.push([a, b, inside ? 0.95 : 2.2, inside ? 0.7 / Math.sqrt(Math.min(g.deg[a], g.deg[b])) : 0.04, wa]);
  }
  relax(p, n, { springs, home, homeK, iters: 260, charge: 0.07, range: 30, same: of, tick });
  fanLeaves(g, p, root, hub);
  return p;
}
// Leaves of a node spread over the half sphere that faces away from the graph. A node that is the whole graph with its leaves has no such side.
function fanLeaves(g, p, root, hub) {
  for (let i = 0; i < g.n; i++) {
    if (hub[i]) continue; const leaves = g.adj[i].filter(j => g.deg[j] === 1); if (leaves.length < 2) continue;
    const d = [0, 1, 2].map(q => { let s = 0, k = 0; for (const j of g.adj[i]) if (g.deg[j] > 1) { s += p[j * 3 + q]; k++; } return p[i * 3 + q] - (k ? s / k : p[root * 3 + q]); });
    const l = Math.hypot(...d), R = Math.max(0.95, 0.5 * Math.sqrt(leaves.length));
    (l > 1e-6 ? cap(d.map(x => x / l), Math.min(1.35, 0.45 + 0.16 * leaves.length), leaves.length) : leaves.map((_, r) => fib(r, leaves.length))).forEach((u, r) => { for (let q = 0; q < 3; q++) p[leaves[r] * 3 + q] = p[i * 3 + q] + u[q] * R; });
  }
}
// m directions evenly over the cap of half angle t around axis, middle first.
function cap(axis, t, m) {
  const s = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [s[1] * axis[2] - s[2] * axis[1], s[2] * axis[0] - s[0] * axis[2], s[0] * axis[1] - s[1] * axis[0]]; const l = Math.hypot(...u); u = u.map(x => x / l);
  const w = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]];
  return Array.from({ length: m }, (_, i) => { const z = m === 1 ? 1 : 1 - (1 - Math.cos(t)) * (i + 0.35) / m, r = Math.sqrt(Math.max(0, 1 - z * z)), a = GOLDEN * i; return [0, 1, 2].map(q => axis[q] * z + (u[q] * Math.cos(a) + w[q] * Math.sin(a)) * r); });
}

// One ball per family around the root, the best connected node in the middle of its ball.
function families(g, root) {
  const { of, members } = familyGroups(g, root), rad = members.map(m => m.length === 1 ? 0.5 : 0.62 * Math.cbrt(m.length) + 0.3);
  const c = packBalls(rad, [], of[root], 1.3), p = new Float32Array(g.n * 3), home = new Float32Array(g.n * 3), homeK = new Float32Array(g.n), springs = [];
  const inside = new Int32Array(g.n); for (const [a, b] of g.links) if (of[a] === of[b]) { inside[a]++; inside[b]++; }
  members.forEach((m, k) => [...m].sort((a, b) => inside[b] - inside[a] || a - b).forEach((i, r) => {
    const d = fib(r, m.length), s = m.length > 1 ? rad[k] * Math.cbrt(r / m.length) : 0;
    for (let q = 0; q < 3; q++) { home[i * 3 + q] = c[k * 3 + q]; p[i * 3 + q] = c[k * 3 + q] + d[q] * s; } homeK[i] = r === 0 ? 0.6 : 0.22;
  }));
  for (const [a, b] of g.links) if (of[a] === of[b]) springs.push([a, b, 0.9, 0.3 / Math.sqrt(Math.min(inside[a], inside[b])), inside[b] / (inside[a] + inside[b])]);
  return relax(p, g.n, { springs, home, homeK, iters: 180, charge: 0.05, range: 9, same: of });
}

// Distance from the root for the two flat layouts. A part of the graph that the root does not reach has its own
// best connected node as root and stands beside; single nodes come last.
function levels(g, root) {
  const depth = new Int32Array(g.n).fill(-1), part = new Int32Array(g.n), up = new Int32Array(g.n).fill(-1), order = []; let parts = 0, max = 0;
  const walk = from => { depth[from] = 0; const q = [from]; for (let h = 0; h < q.length; h++) { const a = q[h]; part[a] = parts; order.push(a); max = Math.max(max, depth[a]); for (const b of g.adj[a]) if (depth[b] < 0) { depth[b] = depth[a] + 1; up[b] = a; q.push(b); } } parts++; };
  walk(root);
  const rest = Array.from({ length: g.n }, (_, i) => i).sort((a, b) => g.deg[b] - g.deg[a] || a - b);
  for (const i of rest) if (depth[i] < 0 && g.deg[i]) walk(i);
  const single = rest.filter(i => depth[i] < 0); for (const i of single) { depth[i] = max + 1; part[i] = parts; order.push(i); }
  const rows = []; for (const i of order) (rows[depth[i]] ||= []).push(i);
  return { depth, part, up, rows };
}
// Moves values that are in order as little as it takes to be at least gap apart.
function spread(want, gap) {
  const blocks = []; want.forEach((w, i) => { let b = { s: w - i * gap, k: 1 }; while (blocks.length && blocks.at(-1).s / blocks.at(-1).k > b.s / b.k) { const a = blocks.pop(); b = { s: a.s + b.s, k: a.k + b.k }; } blocks.push(b); });
  const out = []; for (const b of blocks) for (let c = 0; c < b.k; c++) out.push(b.s / b.k + out.length * gap); return out;
}
// Breadth-first levels, as the 2D page: each further from the root along the chosen axis. A level with more nodes than fit
// side by side takes several rows, and no row of the next level starts before they end.
function hierarchical(g, root, orientation) {
  const { part, rows } = levels(g, root), cell = reachOf(g), at = new Float32Array(g.n), p = new Float32Array(g.n * 3), flat = orientation === 'LR' || orientation === 'RL';
  rows.forEach(r => r.forEach((i, k) => { at[i] = (k + 0.5) / r.length; }));
  for (let sweep = 0; sweep < 6; sweep++) { // linked nodes come to stand under each other
    const list = sweep % 2 ? rows.slice().reverse() : rows;
    for (const r of list) {
      const key = new Map(r.map(i => { let s = 0, k = 0; for (const j of g.adj[i]) { s += at[j]; k++; } return [i, k ? s / k : at[i]]; }));
      r.sort((a, b) => part[a] - part[b] || key.get(a) - key.get(b) || a - b); r.forEach((i, k) => { at[i] = (k + 0.5) / r.length; });
    }
  }
  const most = Math.max(...rows.map(r => r.length)), high = c => rows.reduce((s, r) => s + (Math.ceil(r.length / c) - 1) * cell, 0) + (rows.length - 1) * cell * 2.1 + cell; let cap = most, best = Infinity;
  for (let c = 1; c <= most; c++) { const w = c * cell, h = high(c), e = Math.abs(Math.log((flat ? h / w : w / h) / 1.75)); if (e < best - 1e-9) { best = e; cap = c; } }
  const width = Math.max(1, cap - 1) * cell, cross = new Float32Array(g.n); let along = 0;
  rows.forEach((r, level) => {
    const lines = Math.ceil(r.length / cap), cols = Math.ceil(r.length / lines), pitch = cols > 1 ? Math.max(cell, Math.min(width / (cols - 1), cell * 2.4)) : cell;
    let mid = 0, k = 0; if (level) for (const i of r) for (const j of g.adj[i]) if (cross[j]) { mid += cross[j]; k++; } mid = k ? mid / k : 0;
    if (lines === 1) {
      const want = r.map((i, c) => { let s = 0, q = 0; if (level) for (const j of g.adj[i]) if (cross[j] || j === root) { s += cross[j]; q++; } const own = (c - (cols - 1) / 2) * pitch + mid; return q ? s / q * 0.5 + own * 0.5 : own; });
      const got = spread(want, cell), lo = got[0], hi = got.at(-1), shift = Math.max(-width / 2 - lo, 0) + Math.min(width / 2 - hi, 0); r.forEach((i, c) => { cross[i] = got[c] + (hi - lo > width ? 0 : shift); });
    } else r.forEach((i, c) => { cross[i] = ((c / lines | 0) - (cols - 1) / 2) * pitch + (c % lines % 2 ? 0.25 : -0.25) * pitch; });
    r.forEach((i, c) => {
      const y = along + (c % lines) * cell, x = cross[i];
      if (flat) { p[i * 3] = orientation === 'LR' ? y : -y; p[i * 3 + 1] = -x; } else { p[i * 3] = x; p[i * 3 + 1] = orientation === 'BT' ? y : -y; }
    });
    along += (lines - 1) * cell + cell * 2.1;
  });
  return p;
}
// Circles by hop distance in one plane, as the 2D page. A crowded hop takes several circles close together.
function radial(g, root) {
  const d = hops(g, root), up = levels(g, root).up, cell = reachOf(g), p = new Float32Array(g.n * 3), angle = new Float32Array(g.n), rows = []; let out = 0;
  for (let i = 0; i < g.n; i++) (rows[d[i]] ||= []).push(i);
  for (let h = 1; h < rows.length; h++) {
    const r = rows[h]; if (!r) continue; const key = i => up[i] < 0 || up[i] === root ? i / g.n * 1e-3 + (h > 1 ? 9 : g.categories ? g.categories[i] * 1e-2 : 0) : angle[up[i]];
    r.sort((a, b) => key(a) - key(b) || a - b);
    const first = Math.max(out + cell * 1.5, Math.min(r.length * cell * 1.05 / (2 * Math.PI), out + cell * 3.5)), room = [], used = []; let sum = 0;
    while (sum < r.length) { const c = Math.max(1, Math.floor(2 * Math.PI * (first + room.length * cell) / (cell * 1.05))); room.push(c); used.push(0); sum += c; }
    // Every circle takes its share of the nodes in turn, so nodes that follow each other stay on the same side.
    const spot = r.map((_, k) => { let best = 0, need = -Infinity; room.forEach((c, l) => { const v = (k + 1) * c / sum - used[l]; if (used[l] < c && v > need + 1e-9) { need = v; best = l; } }); return [best, used[best]++]; }), way = ([l, j]) => (j + (l % 2) / 2) / used[l] * 2 * Math.PI;
    let turn = 0; if (h > 1) { let x = 0, y = 0; r.forEach((i, k) => { if (up[i] < 0) return; const a = angle[up[i]] - way(spot[k]); x += Math.cos(a); y += Math.sin(a); }); turn = Math.atan2(y, x); }
    r.forEach((i, k) => { const a = turn + way(spot[k]), R = first + spot[k][0] * cell; angle[i] = (a + 4 * Math.PI) % (2 * Math.PI); p[i * 3] = Math.sin(a) * R; p[i * 3 + 1] = Math.cos(a) * R; });
    out = first + (room.length - 1) * cell;
  }
  return p;
}

// Horizontal floors, one per family. The most connected floor sits in the middle of the stack.
export const TILT = 0.62; // radians: at eye level a level floor is only a line
function layers(g, root) {
  let { of, members } = familyGroups(g, root, { max: 5, share: 0.6 });
  if (members.length < 3) ({ of, members } = number(Array.from(hops(g, root), h => 'h' + h)));
  else { // the root stands on the floor of its own kind
    const like = members.findIndex((m, k) => k !== of[root] && m.some(i => g.families[i] === g.families[root]));
    const names = Array.from(of, (k, i) => String(i === root && like >= 0 ? like : k)); ({ of, members } = number(names));
  }
  const K = members.length, w = Array.from({ length: K }, () => new Float64Array(K));
  for (const [a, b] of g.links) if (a !== root && b !== root) { w[of[a]][of[b]]++; w[of[b]][of[a]]++; }
  // Order the floors so that linked floors are neighbours: best swap until none helps.
  const order = members.map((_, k) => k), cost = o => { let s = 0; for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) s += w[o[i]][o[j]] * (j - i); return s + Math.abs(o.indexOf(of[root]) - (K - 1) / 2) * 6; };
  for (let better = true, now = cost(order); better;) { better = false; for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { [order[i], order[j]] = [order[j], order[i]]; const c = cost(order); if (c < now - 1e-9) { now = c; better = true; } else [order[i], order[j]] = [order[j], order[i]]; } }
  const widest = Math.max(...members.map(m => m.length)), Rmax = Math.max(2.4, 0.62 * Math.sqrt(widest)), step = Rmax * clamp(3 / Math.max(1, K - 1), 0.72, 1.2);
  const p = new Float32Array(g.n * 3), y = new Float32Array(g.n), lim = new Float32Array(g.n), start = force(g, root), high = f => { const a = K > 1 ? f / (K - 1) - 0.5 : 0; return -(a + 0.22 * (a * a - 0.25)) * (K - 1); }; // the lower one stands, the more of it is seen from above, so the more room it needs
  order.forEach((k, f) => {
    const R = members[k].length < 2 ? 0.5 : clamp(0.95 * Math.sqrt(members[k].length), Rmax * 0.62, Rmax), list = members[k].filter(i => i !== root);
    // Phyllotaxis slots, filled by the direction each node has in the force layout.
    const slots = list.map((_, r) => { const rr = R * Math.sqrt((r + 0.8) / (list.length + 0.3)), a = GOLDEN * r; return [Math.cos(a) * rr, Math.sin(a) * rr]; });
    const far = Math.max(1e-6, ...list.map(i => Math.hypot(start[i * 3], start[i * 3 + 2])));
    for (const i of [...list].sort((a, b) => g.deg[b] - g.deg[a] || a - b)) {
      const x = start[i * 3] / far * R, z = start[i * 3 + 2] / far * R; let best = 0, bd = Infinity;
      slots.forEach((s, q) => { if (s) { const e = (s[0] - x) ** 2 + (s[1] - z) ** 2; if (e < bd) { bd = e; best = q; } } });
      p[i * 3] = slots[best][0]; p[i * 3 + 2] = slots[best][1]; slots[best] = null;
    }
    for (const i of members[k]) { y[i] = high(f) * step; lim[i] = R; }
  });
  const flat = q => { q[root * 3] = q[root * 3 + 2] = 0; for (let i = 0; i < g.n; i++) { q[i * 3 + 1] = y[i]; const l = Math.hypot(q[i * 3], q[i * 3 + 2]); if (l > lim[i] * 1.08) { q[i * 3] *= lim[i] * 1.08 / l; q[i * 3 + 2] *= lim[i] * 1.08 / l; } } };
  flat(p);
  const springs = g.links.filter(([a, b]) => a !== root && b !== root).map(([a, b]) => [a, b, of[a] === of[b] ? 0.95 : Math.abs(y[a] - y[b]), 0.1 / Math.sqrt(Math.min(g.deg[a], g.deg[b])), g.deg[b] / (g.deg[a] + g.deg[b])]);
  relax(p, g.n, { springs, iters: 140, charge: 0.06, range: 4, after: flat, heat: 0.7 });
  for (let i = 0; i < g.n; i++) { p[i * 3] *= WIDE.layers; p[i * 3 + 2] *= 0.42; } // wide and shallow, so that a gap stays open between one shelf and the next
  return { p, after: null, floors: y };
}

// One shell. Every family owns a territory on it, its best connected node in the middle; hubs float inside.
function sphere(g, root) {
  const { of, members } = familyGroups(g, root), total = g.n - 1 || 1, caps = [], p = new Float32Array(g.n * 3), R = Math.max(2, 0.36 * Math.sqrt(g.n));
  members.forEach((m, k) => { if (k !== of[root]) caps.push({ m: [...m].sort((a, b) => g.deg[b] - g.deg[a] || a - b), t: Math.acos(clamp(1 - 2 * 0.74 * m.length / total, -1, 1)) }); });
  caps.sort((a, b) => b.m.length - a.m.length || a.m[0] - b.m[0]);
  caps.forEach((c, i) => { const f = i ? fib(i - 1, Math.max(1, caps.length - 1)) : [0, 0.15, 1], l = Math.hypot(...f); c.d = f.map(x => x / l); });
  for (let it = 0; it < 600; it++) for (let a = 0; a < caps.length; a++) for (let b = a + 1; b < caps.length; b++) {
    const A = caps[a], B = caps[b], dot = clamp(A.d[0] * B.d[0] + A.d[1] * B.d[1] + A.d[2] * B.d[2], -1, 1), over = A.t + B.t + 0.16 - Math.acos(dot); if (over <= 0) continue;
    const wa = B.t / (A.t + B.t) * (a ? 1 : 0.1), push = (X, Y, f) => { const e = X.d.map((x, q) => x - Y.d[q]), l = Math.hypot(...e) || 1; const u = X.d.map((x, q) => x + e[q] / l * f), s = Math.hypot(...u) || 1; X.d = u.map(x => x / s); };
    push(A, B, over * 0.3 * wa); push(B, A, over * 0.3 * (1 - wa));
  }
  for (const c of caps) cap(c.d, c.t, c.m.length).forEach((u, r) => { for (let q = 0; q < 3; q++) p[c.m[r] * 3 + q] = u[q] * R; });
  const onSphere = q => { for (let i = 0; i < g.n; i++) { if (i === root) { q[i * 3] = q[i * 3 + 1] = q[i * 3 + 2] = 0; continue; } const l = Math.hypot(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]) || 1e-6; for (let c = 0; c < 3; c++) q[i * 3 + c] *= R / l; } };
  onSphere(p);
  return { p, after: onSphere };
}

// ---------- to metres ----------------------------------------------------------------
function rotateX(p, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < p.length; i += 3) { const y = p[i + 1], z = p[i + 2]; p[i + 1] = y * c - z * s; p[i + 2] = y * s + z * c; } }
function p95(p, n, wide) { const d = Array.from({ length: n }, (_, i) => Math.hypot(p[i * 3] / wide, p[i * 3 + 1], p[i * 3 + 2])).sort((a, b) => a - b); return d[Math.ceil((n - 1) * 0.95)] || 0; }
const targetRadius = n => n > 700 ? RADIUS * Math.cbrt(n / 700) : Math.min(RADIUS, 0.2 + 0.11 * Math.sqrt(Math.max(0, n - 1))); // a handful of nodes stays within reach; a very large graph needs the room
function centre(p, n) { for (let q = 0; q < 3; q++) { let s = 0; for (let i = 0; i < n; i++) s += p[i * 3 + q]; for (let i = 0; i < n; i++) p[i * 3 + q] -= s / n; } }
function fit(p, n, wide) {
  const want = targetRadius(n), r = p95(p, n, wide); if (!(r > 1e-6)) return 1;
  for (let q = 0; q < n * 3; q++) p[q] *= want / r; return want / r;
}
function pullIn(p, n, wide) { // an outlier would be the one node that touches the wearer's face
  const far = targetRadius(n) * 1.15;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[i * 3] / wide, p[i * 3 + 1], p[i * 3 + 2]); if (d > far) for (let q = 0; q < 3; q++) p[i * 3 + q] *= far / d; }
}

const STEPS = 10;
/**
 * job: { name, n, links, root, orientation, radius, families, categories, degree } and, all optional,
 * from (where the nodes stand now), pinned and hidden (one byte per node). Hidden nodes take no room and stay where
 * they are. Force and Families leave pinned nodes exactly in place; the others arrange everything, as the 2D page does.
 * onStep(positions, k 0..1) gets the picture while force is still finding it.
 */
export function computeLayout(job, onStep = null) {
  const { n } = job, from = job.from && job.from.length >= n * 3 ? job.from : null; let some = false;
  if (job.hidden) for (let i = 0; i < n && !some; i++) some = !!job.hidden[i];
  if (!some) return solve(job, from, onStep);
  const ids = [], at = new Int32Array(n).fill(-1); for (let i = 0; i < n; i++) if (!job.hidden[i]) { at[i] = ids.length; ids.push(i); }
  const pick = a => a ? a.constructor.from(ids, i => a[i]) : null, start = from ? Float32Array.from({ length: ids.length * 3 }, (_, q) => from[ids[q / 3 | 0] * 3 + q % 3]) : null;
  const links = []; for (const l of job.links) { const [a, b] = ends(l); if (at[a] >= 0 && at[b] >= 0) links.push([at[a], at[b]]); }
  const whole = p => { const out = from ? Float32Array.from(from.subarray(0, n * 3)) : new Float32Array(n * 3); ids.forEach((i, k) => { for (let q = 0; q < 3; q++) out[i * 3 + q] = p[k * 3 + q]; }); return out; };
  return whole(solve({ ...job, n: ids.length, links, hidden: null, root: job.root >= 0 ? at[job.root] : -1, radius: pick(job.radius), families: pick(job.families), categories: pick(job.categories), degree: pick(job.degree), pinned: pick(job.pinned) }, start, onStep && ((p, k) => onStep(whole(p), k))));
}
function solve(job, from, onStep) {
  const g = prepare(job), { n } = g, fixed = from && (job.name === 'force' || job.name === 'families') && job.pinned?.some(Boolean) ? job.pinned : null;
  if (!n) return new Float32Array(0); if (n === 1) return fixed ? Float32Array.from(from.subarray(0, 3)) : new Float32Array(3);
  const root = rootOf(g, job.root ?? -1), need = needOf(g), reach = reachOf(g), wide = WIDE[job.name] || WIDE.force;
  if (job.name === 'hierarchical' || job.name === 'radial') { // laid out in metres with room for every node: only ever made wider
    const p = job.name === 'radial' ? radial(g, root) : hierarchical(g, root, job.orientation || 'TB'); if (job.name === 'hierarchical') centre(p, n);
    const k = clamp(targetRadius(n) / (p95(p, n, 1.6) || 1), 1, 2.4); for (let q = 0; q < n * 3; q++) p[q] *= k; return p;
  }
  let said = 0; // while force runs: from where the nodes stood, step by step into the picture
  const tick = onStep && job.name === 'force' ? (p, k) => {
    if (k * STEPS < said + 1) return; said++; const q = p.slice(); centre(q, n); fit(q, n, wide); if (fixed) hold(g, q, from, fixed, false);
    const e = Math.min(1, k * k * (3 - 2 * k)); if (from) for (let i = 0; i < n * 3; i++) q[i] = from[i] + (q[i] - from[i]) * e; onStep(q, k);
  } : null;
  const made = ({ force, families, layers, sphere }[job.name] || force)(g, root, tick), p = made.p || made;
  if (job.name === 'sphere') { // keep every node on its shell while making room
    let k = fit(p, n, 1);
    for (let round = 0; round < 3; round++) {
      const s = k; separate(p, n, need, { iters: n > MANY ? 150 : 40, reach, after: q => { for (let i = 0; i < n * 3; i++) q[i] /= s; made.after(q); for (let i = 0; i < n * 3; i++) q[i] *= s; } });
      k *= fit(p, n, 1);
    }
    for (let i = 0; i < n; i++) p[i * 3] *= wide;
    return p;
  }
  if (job.name !== 'layers') centre(p, n);
  let k = fit(p, n, wide);
  for (let round = 0; round < 4; round++) {
    const s = k; separate(p, n, need, { iters: 40, reach, after: made.floors ? q => { for (let i = 0; i < n; i++) q[i * 3 + 1] = made.floors[i] * s; } : null });
    if (!made.floors) { centre(p, n); pullIn(p, n, wide); }
    k *= fit(p, n, wide);
  }
  if (job.name === 'force') for (let round = 0; round < 3; round++) { unveil(p, g); separate(p, n, need, { iters: 40, reach }); centre(p, n); fit(p, n, wide); if (round === 2) separate(p, n, need, { iters: 60, reach }); }
  if (made.floors) { for (let i = 0; i < n; i++) p[i * 3 + 2] -= p[i * 3 + 1] * Math.tan(TILT); rotateX(p, TILT); } // each shelf leans toward the wearer, and the stack of them stands upright
  if (fixed) hold(g, p, from, fixed, true);
  return p;
}
// Carries a finished layout to its pinned nodes: they stay, and what is linked to them comes along.
function hold(g, p, from, fixed, room) {
  const { n } = g, D = new Float32Array(n * 3), mean = [0, 0, 0]; let k = 0;
  for (let i = 0; i < n; i++) if (fixed[i]) { k++; for (let q = 0; q < 3; q++) mean[q] += D[i * 3 + q] = from[i * 3 + q] - p[i * 3 + q]; }
  for (let q = 0; q < 3; q++) mean[q] /= k; for (let i = 0; i < n; i++) if (!fixed[i]) for (let q = 0; q < 3; q++) D[i * 3 + q] = mean[q];
  for (let it = 0; it < 30; it++) for (let i = 0; i < n; i++) if (!fixed[i]) for (let q = 0; q < 3; q++) { let s = mean[q] * 0.5; for (const j of g.adj[i]) s += D[j * 3 + q]; D[i * 3 + q] = s / (0.5 + g.adj[i].length); }
  for (let q = 0; q < n * 3; q++) p[q] += D[q];
  const pin = () => { for (let i = 0; i < n; i++) if (fixed[i]) for (let q = 0; q < 3; q++) p[i * 3 + q] = from[i * 3 + q]; }; pin();
  if (room) { separate(p, n, needOf(g), { iters: 80, reach: reachOf(g), weight: Float32Array.from({ length: n }, (_, i) => fixed[i] ? 0 : 1) }); pin(); }
}

// ---------- making room for new nodes ------------------------------------------------
// fresh marks the new nodes. The others keep their places exactly when frozen, and otherwise give way a little.
function placeNew(job, old, fresh, frozen, pinned) {
  const g = prepare(job), { n } = g, p = new Float32Array(n * 3), off = i => job.hidden?.[i], done = Uint8Array.from({ length: n }, (_, i) => fresh[i] ? 0 : 1);
  p.set(old.subarray(0, Math.min(old.length, n * 3))); let left = []; for (let i = 0; i < n; i++) if (fresh[i]) left.push(i); if (!left.length) return p;
  const given = job.parent >= 0 && done[job.parent] ? job.parent : -1; let size = 0; for (const i of left) size = Math.max(size, g.radius[i]);
  while (left.length) { // those next to something that has its place come first
    const groups = new Map(), wait = [];
    for (const i of left) { let par = given >= 0 && g.adj[i].includes(given) ? given : -1; if (par < 0) for (const j of g.adj[i]) if (done[j] && !off(j) && (par < 0 || g.deg[j] > g.deg[par])) par = j; if (par < 0) wait.push(i); else if (groups.has(par)) groups.get(par).push(i); else groups.set(par, [i]); }
    left = wait; if (!groups.size) { groups.set(given, given < 0 ? [wait.shift()] : wait); if (given >= 0) left = []; } // linked to nothing that is placed
    for (const [par, list] of groups) around(par, list);
  }
  function around(par, list) { // candidates on growing shells; the best is outward, near, and clear of everything placed so far
    const o = par >= 0 ? par : list[0], P = [p[o * 3], p[o * 3 + 1], p[o * 3 + 2]], len = Math.hypot(...P), out = len > 0.02 ? P.map(x => x / len) : [0, 0.6, 0.8], R0 = par >= 0 ? 0.11 + g.radius[par] : 0, cand = [], per = 90, shells = 6 + Math.ceil(list.length / 45);
    list.sort((a, b) => (g.categories ? g.categories[a] - g.categories[b] : 0) || g.families[a] - g.families[b] || a - b);
    for (let s = 0; s < shells; s++) for (let i = 0; i < per; i++) { const u = fib(i, per), r = R0 + s * 0.085; cand.push({ x: P[0] + u[0] * r, y: P[1] + u[1] * r, z: P[2] + u[2] * r, clear: 1, base: (u[0] * out[0] + u[1] * out[1] + u[2] * out[2]) * 0.7 - r * 3 }); }
    const far = R0 + shells * 0.085 + 0.3, occupy = j => { if (off(j) || Math.abs(p[j * 3] - P[0]) > far || Math.abs(p[j * 3 + 1] - P[1]) > far) return; const k = 1 / (size + g.radius[j] + GAP); for (const c of cand) { const dx = c.x - p[j * 3], dy = c.y - p[j * 3 + 1], dz = c.z - p[j * 3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) * k; if (d < c.clear) c.clear = d; } };
    for (let j = 0; j < n; j++) if (done[j]) occupy(j);
    for (const i of list) {
      const ties = g.adj[i].filter(j => done[j] && j !== par).slice(0, 4); let best = null, top = -Infinity;
      for (const c of cand) {
        let s = c.clear * 6 + c.base; for (const j of ties) s -= Math.min(1, Math.hypot(c.x - p[j * 3], c.y - p[j * 3 + 1], c.z - p[j * 3 + 2])) * 0.5;
        if (s > top) { top = s; best = c; }
      }
      p[i * 3] = best.x; p[i * 3 + 1] = best.y; p[i * 3 + 2] = best.z; done[i] = 1; occupy(i);
    }
  }
  const weight = Float32Array.from({ length: n }, (_, i) => fresh[i] ? 1 : frozen || pinned[i] || i === given ? 0 : 0.35), need = needOf(g);
  // Only new nodes make room: old pairs that were already close are left as the user knows them.
  separate(p, n, (i, j) => !fresh[i] && !fresh[j] || off(i) || off(j) ? 0 : need(i, j), { iters: 60, weight, reach: reachOf(g) });
  return p;
}

/** Brings pos a step closer to to, for streamed positions. Returns true while there is some way left. A place that is no number is replaced at once. */
export function chase(pos, to, dt, rate = 9) {
  const k = 1 - Math.exp(-dt * rate); let far = 0;
  for (let i = 0; i < to.length; i++) { const d = to[i] - pos[i]; if (d !== d) { if (to[i] === to[i]) pos[i] = to[i]; continue; } if (d > far) far = d; else if (-d > far) far = -d; pos[i] = d < 2e-4 && d > -2e-4 ? to[i] : pos[i] + d * k; }
  return far > 2e-4;
}

// ---------- the simulation the page holds --------------------------------------------
// A drag moves a rigid set: the nodes in it keep their distances, and nothing else moves. With follow, each other node
// comes along by its share f, the chance that a random walk over the links reaches the set before it gives up: a leaf
// follows closely, a hub barely, and distant nodes not at all.
const FOLLOW = 0.86, SLEEP_V = 0.004, SLEEP_D = 0.0006, PACE = 110; // ms between two streamed pictures
export function createSim({ worker: useWorker = true } = {}) {
  let g = null, jobInfo = null, pinned = new Uint8Array(0), hidden = null, worker = null, seq = 0;
  let home, vel, last, rate, holder, awake = false, idle = 0;
  const jobs = new Map(), grabs = new Map(), held = []; // lead -> { lead, ids, start, to, live, follow, f, was }; held: the same, as a list for step()

  const fallback = j => { setTimeout(() => { if (j.dead) return; try { j.ok(computeLayout(j.job, j.step)); } catch (e) { j.no(e); } }, 0); };
  function lost() { worker?.terminate(); worker = null; useWorker = false; const open = [...jobs.values()]; jobs.clear(); open.forEach(fallback); }
  function ask(job, step) {
    if (useWorker && !worker && typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL(import.meta.url), { type: 'module' });
        worker.onmessage = e => { const j = jobs.get(e.data.id); if (!j) return; if (e.data.step) return j.step?.(e.data.step, e.data.k); jobs.delete(e.data.id); if (e.data.pos) j.ok(e.data.pos); else fallback(j); };
        worker.onerror = e => { e.preventDefault?.(); lost(); }; worker.onmessageerror = lost;
      } catch { useWorker = false; worker = null; }
    }
    const id = ++seq, j = { job, step, id }; j.done = new Promise((ok, no) => { j.ok = ok; j.no = no; });
    if (!worker) fallback(j); else { jobs.set(id, j); try { worker.postMessage({ ...job, live: !!step, id }); } catch { lost(); } }
    return j;
  }

  // ---- layouts. One at a time: a new request, or stop(), settles the one before with null.
  let run = null;
  function stop() {
    if (!run) return false; const r = run; run = null; r.j.dead = true; clearTimeout(r.timer);
    if (jobs.delete(r.j.id)) { worker?.terminate(); worker = null; } r.end(null); return true; // terminate: a large layout would hold up the next one
  }
  /** onStep(positions, k) gets force while it runs, evenly paced. It is not called again once the promise has settled. */
  function layout(name, { root = -1, orientation = 'TB', from = null, onStep = null } = {}) {
    stop(); if (!g) return Promise.resolve(new Float32Array(0));
    const queue = [], r = run = { timer: 0, end: null, j: null }; let result = null;
    return new Promise((ok, no) => {
      r.end = ok;
      const next = () => { r.timer = 0; if (run !== r) return; if (queue.length) { onStep(...queue.shift()); if (run === r) r.timer = setTimeout(next, PACE); } else if (result) { run = null; ok(result); } };
      const step = onStep ? (p, k) => { if (run !== r) return; queue.push([p, k]); if (!r.timer) next(); } : null;
      r.j = ask({ ...jobInfo, name, root, orientation, from: from ? from.slice(0, g.n * 3) : home.slice(), pinned: pinned.slice(), hidden: hidden ? hidden.slice(0, g.n) : null }, step);
      r.j.done.then(p => { if (run !== r) return; result = p; if (!r.timer) next(); }, e => { if (run === r) { run = null; no(e); } });
    });
  }

  function load({ n, links, pos = null, families = null, degree = null, categories = null, radius = null, pinned: pins = null, hidden: mask = null }) {
    const own = a => a ? a.slice(0) : null;
    jobInfo = { n, links: links.map(ends), families: own(families), degree: own(degree), categories: own(categories), radius: own(radius) };
    g = prepare(jobInfo); grabs.clear(); held.length = 0; awake = false; hidden = mask;
    pinned = new Uint8Array(n); if (pins) pinned.set(pins.subarray(0, n));
    home = new Float32Array(n * 3); vel = new Float32Array(n * 3); last = new Float32Array(n * 3).fill(NaN);
    if (pos) { home.set(pos.subarray(0, n * 3)); last.set(home); }
    rate = new Float32Array(n).fill(9); holder = new Int32Array(n).fill(-1);
  }

  function shares(ids) { // solve f = FOLLOW * mean(f of neighbours), f = 1 in the set; pinned and held nodes do not follow
    const f = new Float32Array(g.n), dist = new Int32Array(g.n).fill(-1), reach = [...ids]; for (const i of ids) { dist[i] = 0; f[i] = 1; }
    for (let h = 0; h < reach.length; h++) { const a = reach[h]; if (dist[a] < 4) for (const b of g.adj[a]) if (dist[b] < 0) { dist[b] = dist[a] + 1; reach.push(b); } }
    for (let it = 0; it < 24; it++) for (const a of reach) {
      if (!dist[a] || pinned[a] || holder[a] >= 0 || (hidden && hidden[a])) { if (dist[a]) f[a] = 0; continue; }
      let s = 0, k = 0; for (const b of g.adj[a]) if (!hidden || !hidden[b]) { s += f[b]; k++; } f[a] = k ? FOLLOW * s / k : 0;
    }
    // Pulling a hub must not carry the whole graph along: that is what turning and moving the graph is for.
    if (ids.some(i => g.deg[i] >= Math.max(12, g.n * 0.22))) for (const a of reach) if (dist[a]) f[a] *= 0.55;
    for (const a of reach) rate[a] = [40, 17, 12, 9, 8][dist[a]]; // rad/s: the pull travels outward as a wave
    return f;
  }
  function clearHomes() { // where the nodes come to rest nothing overlaps, so the motion can end
    let reach = 0; for (const r of g.radius) reach = Math.max(reach, 2 * r + 0.02);
    const off = i => hidden && hidden[i], weight = Float32Array.from({ length: g.n }, (_, i) => pinned[i] || holder[i] >= 0 ? 0 : 1);
    separate(home, g.n, (i, j) => off(i) || off(j) ? 0 : g.radius[i] + g.radius[j] + 0.02, { iters: 12, weight, reach });
  }
  function wake() { awake = true; idle = 0; }
  /** Takes nodes as one rigid piece. The first that is free leads: drag() and release() name it. Returns the nodes taken, or null. */
  function grab(ids, { follow = false } = {}) {
    if (!g) return null; const free = [...new Set(typeof ids === 'number' ? [ids] : ids)].filter(i => i >= 0 && i < g.n && holder[i] < 0); if (!free.length) return null;
    const lead = free[0], start = new Float32Array(free.length * 3); free.forEach((i, k) => { holder[i] = lead; for (let q = 0; q < 3; q++) start[k * 3 + q] = Number.isNaN(last[i * 3 + q]) ? home[i * 3 + q] : last[i * 3 + q]; for (const it of held) if (it.f) it.f[i] = 0; });
    const it = { lead, ids: Int32Array.from(free), start, to: new Float64Array(3), live: false, follow, f: null, was: pinned[lead] };
    if (follow) it.f = shares(free); grabs.set(lead, it); held.push(it); wake(); return it.ids;
  }
  function drag(lead, x, y, z) { const it = grabs.get(lead); if (!it || !Number.isFinite(x + y + z)) return; it.to[0] = x; it.to[1] = y; it.to[2] = z; it.live = true; wake(); }
  /** 'place': stays where it was put. 'pin': the same, and the lead is pinned. 'cancel': everything goes back. */
  function release(lead, how = 'place') {
    const it = grabs.get(lead); if (!it) return false;
    if (how !== 'cancel' && it.live) {
      if (it.f) { const d = [0, 1, 2].map(q => it.to[q] - home[lead * 3 + q]); for (let j = 0; j < g.n; j++) if (it.f[j] && holder[j] < 0) for (let q = 0; q < 3; q++) home[j * 3 + q] += d[q] * it.f[j]; }
      it.ids.forEach((i, k) => { for (let q = 0; q < 3; q++) home[i * 3 + q] = it.start[k * 3 + q] + it.to[q] - it.start[q]; });
      if (how === 'pin') pinned[lead] = 1; if (it.f) clearHomes();
    } else if (how === 'pin') pinned[lead] = 1; else if (how === 'cancel') for (const i of it.ids) rate[i] = 14;
    for (const i of it.ids) holder[i] = -1; grabs.delete(lead); held.splice(held.indexOf(it), 1); wake(); return true;
  }

  function step(dt, pos) {
    if (!g || !awake) return false;
    const { n } = g, N3 = n * 3; dt = clamp(dt || 0, 0, 0.05); let pull = false;
    for (let q = 0; q < N3; q++) if (pos[q] !== last[q]) { home[q] = pos[q]; vel[q] = 0; } // moved by a layout or an undo: that is home now
    for (let k = 0; k < held.length; k++) { // a held set is where the hand is
      const it = held[k]; if (it.f && it.live) pull = true;
      const dx = it.live ? it.to[0] - it.start[0] : 0, dy = it.live ? it.to[1] - it.start[1] : 0, dz = it.live ? it.to[2] - it.start[2] : 0;
      for (let m = 0; m < it.ids.length; m++) { const a = it.ids[m] * 3; pos[a] = it.start[m * 3] + dx; pos[a + 1] = it.start[m * 3 + 1] + dy; pos[a + 2] = it.start[m * 3 + 2] + dz; vel[a] = vel[a + 1] = vel[a + 2] = 0; }
    }
    const parts = dt > 0.018 ? 2 : 1, h = dt / parts; let busy = 0;
    for (let part = 0; part < parts; part++) {
      if (pull) for (let k = 0; k < held.length; k++) { const it = held[k]; if (it.f) for (let m = 0; m < it.ids.length && m < 24; m++) aside(it.ids[m], pos, h); }
      for (let i = 0; i < n; i++) {
        if (holder[i] >= 0) continue; const a = i * 3; let x = home[a], y = home[a + 1], z = home[a + 2];
        if (pull) for (let k = 0; k < held.length; k++) { const it = held[k], f = it.f && it.live ? it.f[i] : 0; if (!f) continue; const b = it.lead * 3; x += (it.to[0] - home[b]) * f; y += (it.to[1] - home[b + 1]) * f; z += (it.to[2] - home[b + 2]) * f; }
        const ex = x - pos[a], ey = y - pos[a + 1], ez = z - pos[a + 2], e2 = ex * ex + ey * ey + ez * ez; if (e2 === 0 && vel[a] === 0 && vel[a + 1] === 0 && vel[a + 2] === 0) continue;
        const w = rate[i], k = w * w * h, c = 1 / (1 + 2 * 0.72 * w * h + w * w * h * h); // implicit, so it never blows up
        const vx = (vel[a] + ex * k) * c, vy = (vel[a + 1] + ey * k) * c, vz = (vel[a + 2] + ez * k) * c, s2 = vx * vx + vy * vy + vz * vz;
        if (s2 < SLEEP_V * SLEEP_V && e2 < SLEEP_D * SLEEP_D) { vel[a] = vel[a + 1] = vel[a + 2] = 0; pos[a] = x; pos[a + 1] = y; pos[a + 2] = z; continue; }
        vel[a] = vx; vel[a + 1] = vy; vel[a + 2] = vz; pos[a] += vx * h; pos[a + 1] += vy * h; pos[a + 2] += vz * h; if (s2 > SLEEP_V * SLEEP_V) busy++;
      }
    }
    let moved = false; for (let q = 0; q < N3; q++) if (pos[q] !== last[q]) { moved = true; last[q] = pos[q]; }
    idle = busy || held.length ? 0 : idle + 1;
    if (idle > 20) { awake = false; vel.fill(0); }
    return moved;
  }
  function aside(i, pos, h) { // nodes in the way of a held node step aside
    for (let j = 0; j < g.n; j++) {
      const dx = pos[i * 3] - pos[j * 3]; if (dx > 0.3 || dx < -0.3 || pinned[j] || holder[j] >= 0 || (hidden && hidden[j])) continue;
      const dy = pos[i * 3 + 1] - pos[j * 3 + 1], dz = pos[i * 3 + 2] - pos[j * 3 + 2], d2 = dx * dx + dy * dy + dz * dz, min = g.radius[i] + g.radius[j] + 0.045;
      if (d2 >= min * min || d2 < 1e-10) continue;
      const d = Math.sqrt(d2), f = (min - d) / d * 420 * h; vel[j * 3] -= dx * f; vel[j * 3 + 1] -= dy * f; vel[j * 3 + 2] -= dz * f;
    }
  }

  return {
    load, step, grab, drag, release, layout, stop,
    pin(i, on) { if (!g || i < 0 || i >= g.n) return; pinned[i] = on ? 1 : 0; for (const it of held) if (on && it.f && holder[i] < 0) it.f[i] = 0; },
    get pinned() { return pinned; },
    get active() { return awake; },
    get running() { return !!run; },
    setHidden(mask) { hidden = mask; },
    /** New nodes among the old. fresh: one byte per node, or none for "all beyond the end of pos". frozen: old nodes do not move at all. */
    add({ n, links, parent = -1, pos, fresh = null, frozen = false, families = null, degree = null, categories = null, radius = null, pinned: pins = null, hidden: mask = null }) {
      const old = pos || new Float32Array(0), keep = new Uint8Array(n); keep.set((pins || pinned).subarray(0, n));
      const job = { n, links, parent, families, degree, categories, radius, hidden: mask }, out = placeNew(job, old, fresh || Uint8Array.from({ length: n }, (_, i) => i * 3 >= old.length ? 1 : 0), frozen, keep);
      load({ ...job, pos: out, pinned: keep }); return out;
    },
    dispose() { stop(); worker?.terminate(); worker = null; jobs.clear(); },
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = e => {
    const { id } = e.data;
    try { const pos = computeLayout(e.data, e.data.live ? (step, k) => self.postMessage({ id, step, k }, [step.buffer]) : null); self.postMessage({ id, pos }, [pos.buffer]); }
    catch { self.postMessage({ id, pos: null }); }
  };
}
