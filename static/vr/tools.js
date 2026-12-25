// Spatial tools: lasso, brush, badge pull, peel. Geometry and state only. Nothing here draws or commits.
// Points are [x,y,z] in world metres, rays { o, d } with d of unit length.
// `where(i)` gives the world position of G.nodes[i]. `skip` is a mask of peeled nodes, or null.

const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (o, d, t) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = (a, other = [0, 0, 1]) => { const l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : other.slice(); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const angle = (a, b) => Math.atan2(len(cross(a, b)), dot(a, b));
const finite = p => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);

// Right and up of a plane, as seen by someone the normal points to.
function basis(normal) {
  const up0 = Math.abs(normal[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
  const right = unit(cross(up0, normal));
  return { right, up: cross(normal, right) };
}

// Even-odd rule, as pointInPoly in app.js. The polygon closes itself.
export function inPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];   // by index: taking pairs apart makes garbage, and this runs for every node in every frame of a loop
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

const drawn = (G, i, skip) => !(G.hidden && G.hidden[i]) && !(skip && skip[i]);

// ---------- lasso ----------------------------------------------------------------------

const MAX_OFF = Math.cos(80 * RAD);   // a point farther than this from the axis would stretch the loop without end

export function createLasso({ mode, add = false, base, head, centre, stepDeg = 0.5 }) {
  if (!finite(head) || !finite(centre) || !base) throw new TypeError('createLasso needs head, centre and base');
  head = head.slice();
  const step = stepDeg * RAD;
  const pts = [], poly = [];
  let plane = null, lastDir = null;
  let result = null;                  // { nodes, edges, links } of the finished loop
  let current = mode === 'edge' ? 'edge' : 'node';

  function setPlane(c, normal) { plane = { c, normal, dist: dot(sub(head, c), normal), ...basis(normal) }; }
  // The plane goes through the graph centre. Someone who stands in the graph may look away from the centre:
  // the plane then stands one metre along the first ray.
  function start(ray) {
    const away = sub(head, centre);
    const normal = unit(away);
    if (len(away) > 0.05 && dot(ray.d, normal) < -MAX_OFF) return setPlane(centre.slice(), normal);
    setPlane(along(head, ray.d, 1), [-ray.d[0], -ray.d[1], -ray.d[2]]);
  }
  // Seen from the saved head point. null: behind the head.
  function project(p) {
    const d = sub(p, head), depth = -dot(d, plane.normal);
    if (!(depth > 1e-4)) return null;
    const q = sub(along(head, d, plane.dist / depth), plane.c);
    return [dot(q, plane.right), dot(q, plane.up)];
  }
  function hits(G, where, skip) {
    const out = { nodes: [], edges: [], links: 0 };
    if (poly.length < 3) return out;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [u, v] of poly) { if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const inside = p => {
      const q = finite(p) && project(p);
      return !!q && q[0] >= u0 && q[0] <= u1 && q[1] >= v0 && q[1] <= v1 && inPolygon(q, poly);
    };
    // Copied: where() may hand out the same array each time.
    const at = G.nodes.map((n, i) => { const p = drawn(G, i, skip) ? where(i) : null; return p && [p[0], p[1], p[2]]; });
    G.nodes.forEach((n, i) => { if (at[i] && inside(at[i])) out.nodes.push(n.id); });
    G.curves.forEach((c, k) => {
      const a = at[c.a], b = at[c.b];
      if (!a || !b || (G.curveHidden && G.curveHidden[k])) return;
      if (inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])) { out.links++; out.edges.push(...c.ids); }
    });
    return out;
  }
  // The count shown while the loop grows. The graph stands still during a stroke, so every point is projected once.
  // A new corner k changes what is inside by the triangle (first corner, k - 1, k), so only that is looked at.
  let seen = null; const three = [null, null, null], one = [0, 0];
  const still = (where, n) => seen.marks.every(([i, x, y, z]) => { const p = i < n && where(i); return p && p[0] === x && p[1] === y && p[2] === z; });
  function look(G, where, skip) {
    const n = G.nodes.length, m = G.curves.length, u = new Float64Array(n + m), v = new Float64Array(n + m), at = new Float64Array(3 * n), marks = [];
    const put = (k, p) => { const q = finite(p) ? project(p) : null; u[k] = q ? q[0] : NaN; v[k] = q ? q[1] : NaN; };
    for (let i = 0; i < n; i++) {
      const p = drawn(G, i, skip) ? where(i) : null;
      if (p) { at[3 * i] = p[0]; at[3 * i + 1] = p[1]; at[3 * i + 2] = p[2]; if (i % Math.ceil(n / 8) === 0) marks.push([i, p[0], p[1], p[2]]); } else at[3 * i] = NaN;
      put(i, p);
    }
    G.curves.forEach((c, k) => {
      const a = 3 * c.a, b = 3 * c.b;
      put(n + k, G.curveHidden && G.curveHidden[k] ? null : [(at[a] + at[b]) / 2, (at[a + 1] + at[b + 1]) / 2, (at[a + 2] + at[b + 2]) / 2]);
    });
    seen = { G, skip, u, v, marks, inside: new Uint8Array(n + m), corners: 2 };
  }
  function count(G, where, skip) {
    if (poly.length < 3) return { nodes: 0, links: 0 };
    if (!seen || seen.G !== G || seen.skip !== skip || !still(where, G.nodes.length)) look(G, where, skip);
    const { u, v, inside } = seen, n = G.nodes.length;
    for (; seen.corners < poly.length; seen.corners++) {
      three[0] = poly[0]; three[1] = poly[seen.corners - 1]; three[2] = poly[seen.corners]; const [a, b, c] = three;
      const u1 = Math.max(a[0], b[0], c[0]), v0 = Math.min(a[1], b[1], c[1]), v1 = Math.max(a[1], b[1], c[1]);
      for (let k = 0; k < u.length; k++) if (v[k] >= v0 && v[k] < v1 && u[k] < u1) { one[0] = u[k]; one[1] = v[k]; if (inPolygon(one, three)) inside[k] ^= 1; }
    }
    const out = { nodes: 0, links: 0 };
    for (let k = 0; k < inside.length; k++) if (inside[k]) { if (k < n) out.nodes++; else out.links++; }
    return out;
  }
  const picked = () => (current === 'node' ? { nodes: result.nodes, edges: [] } : { nodes: [], edges: result.edges });
  function union() {
    if (!result) return base;
    const p = picked();
    return { nodes: new Set([...base.nodes, ...p.nodes]), edges: new Set([...base.edges, ...p.edges]), last: null };
  }
  function answer() {
    const p = picked();
    return {
      ...p, links: result.links,
      sel: add ? union() : { nodes: new Set(p.nodes), edges: new Set(p.edges), last: null },
      text: current === 'node' ? `${p.nodes.length} nodes selected` : `${result.links} edges selected`,
    };
  }
  return {
    move(ray) {
      if (result || !ray || !finite(ray.o) || !finite(ray.d)) return false;
      if (!plane) start(ray);
      const down = -dot(ray.d, plane.normal);
      if (down < 1e-6) return false;
      const t = dot(sub(ray.o, plane.c), plane.normal) / down;
      if (!(t > 0)) return false;
      const point = along(ray.o, ray.d, t), dir = unit(sub(point, head));
      if (-dot(dir, plane.normal) < MAX_OFF) return false;
      if (lastDir && angle(lastDir, dir) < step - 1e-9) return false;
      lastDir = dir; pts.push(point); poly.push(project(point));
      return true;
    },
    outline: () => pts.map(p => p.slice()),
    live: (G, where, skip = null) => count(G, where, skip),
    end(G, where, skip = null) {
      if (poly.length < 3) return null;
      result = hits(G, where, skip);
      return answer();
    },
    other() {
      if (!result) return null;
      current = current === 'node' ? 'edge' : 'node';
      return answer();
    },
    withBase: union,
  };
}

// ---------- brush ----------------------------------------------------------------------

const TOUCH_M = 0.03;                 // the ray touches a node when it passes this close to its centre
const SWEEP = 2 * RAD, SWEEP_M = 0.02, MAX_SWEEP = 48;

function toSegment(p, a, b) {
  const ab = sub(b, a), l = dot(ab, ab);
  const t = l > 1e-12 ? clamp(dot(sub(p, a), ab) / l, 0, 1) : 0;
  return len(sub(p, along(a, ab, t)));
}

export function createBrush({ base, erase = false, radius = 0.08, depth }) {
  if (!base || !Number.isFinite(depth)) throw new TypeError('createBrush needs base and depth');
  const limit = r => clamp(r, 0.02, 0.40);
  let r = limit(Number.isFinite(radius) ? radius : 0.08);
  let locked = false, before = null, sel = base, done = false;
  const touched = new Set();

  return {
    move(ray, G, where, skip = null) {
      const caught = [];
      if (done) return { point: along(ray.o, ray.d, depth), caught, sel };
      const from = before || ray;
      const n = clamp(Math.ceil(Math.max(angle(from.d, ray.d) / SWEEP, len(sub(ray.o, from.o)) / SWEEP_M)), 1, MAX_SWEEP);
      const left = [];
      G.nodes.forEach((node, i) => {
        if (!drawn(G, i, skip) || touched.has(node.id)) return;
        const p = where(i);
        if (finite(p)) left.push({ id: node.id, p: [p[0], p[1], p[2]] });
      });
      const at = k => ({ o: along(from.o, sub(ray.o, from.o), k / n), d: unit(along(from.d, sub(ray.d, from.d), k / n), ray.d) });
      let prev = at(0);
      for (let k = 1; k <= n; k++) {
        const now = at(k);
        const take = () => {
          const a = along(prev.o, prev.d, depth), b = along(now.o, now.d, depth);
          for (let j = left.length - 1; j >= 0; j--) {
            if (toSegment(left[j].p, a, b) > r) continue;
            locked = true;
            const { id } = left[j];
            left.splice(j, 1); touched.add(id);
            if (base.nodes.has(id) === erase) caught.push(id);
          }
        };
        take();
        if (!locked) {                // the first node on the ray sets the depth for the rest of the stroke
          let near = Infinity;
          for (const { p } of left) {
            const t = dot(sub(p, now.o), now.d);
            if (t > 0 && t < near && len(sub(p, along(now.o, now.d, t))) <= Math.min(r, TOUCH_M)) near = t;
          }
          if (near < Infinity) { depth = near; prev = now; take(); }
        }
        prev = now;
      }
      before = { o: ray.o.slice(), d: ray.d.slice() };
      if (caught.length) {
        const nodes = new Set(sel.nodes);
        for (const id of caught) erase ? nodes.delete(id) : nodes.add(id);
        sel = { nodes, edges: sel.edges, last: null };
      }
      return { point: along(ray.o, ray.d, depth), caught, sel };
    },
    radius(m) { if (Number.isFinite(m)) r = limit(m); return r; },
    end() { done = true; return sel; },
    cancel() { done = true; sel = base; return base; },
  };
}

// ---------- badge pull -----------------------------------------------------------------

const NEAR_M = 0.04, TIP_M = 0.14, AIM_M = 0.015, STICKY = 5 * RAD;

export function createPull({ id, origin, normal, summary = null, limit, shown = 0, reach = TIP_M }) { // reach: how far out the words stand, in metres
  if (id == null || !finite(origin) || !finite(normal)) throw new TypeError('createPull needs id, origin and normal');
  origin = origin.slice();
  const top = Math.max(1, Math.floor(limit) || 1), low = Math.min(5, top);
  const { right, up } = basis(unit(normal));
  let amount = top, list = [], state = 'near', strand = null, dist = 0, point = null, reason = null;

  function fan() {
    list = [];
    if (!summary || !(summary.total > 0)) return;
    const cats = Object.entries(summary.categories || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const all = [
      { key: 'all', label: 'All', count: summary.total, category: null, more: false },
      ...cats.map(([c, n]) => ({ key: 'cat/' + c, label: c, count: n, category: c, more: false })),
      { key: 'more', label: 'More…', count: null, category: null, more: true },
    ];
    // Clockwise from the top, as the wearer sees it.
    list = all.map((s, i) => {
      const turn = 2 * Math.PI * i / all.length;
      const tip = along(along(origin, up, Math.cos(turn) * reach), right, Math.sin(turn) * reach);
      return { ...s, over: s.count != null && s.count > top, tip, turn };
    });
  }
  function aim() {
    if (!point) return;
    const w = sub(point, origin); dist = len(w);
    if (dist < NEAR_M) { state = 'near'; strand = null; return; }
    if (!summary) { state = 'wait'; strand = null; return; }
    state = 'fan';
    const x = dot(w, right), y = dot(w, up);
    if (!list.length || Math.hypot(x, y) < AIM_M) { strand = null; return; }   // straight at the head: on no strand
    const turn = Math.atan2(x, y);
    const off = s => Math.abs(Math.atan2(Math.sin(turn - s.turn), Math.cos(turn - s.turn)));
    const best = list.reduce((a, b) => (off(b) < off(a) ? b : a));
    const held = list.find(s => s.key === strand);
    if (!held || off(best) < off(held) - STICKY) strand = best.key;
  }
  fan();
  return {
    setSummary(s) { summary = s || null; fan(); aim(); },
    // Down from an uneven limit goes to the next lower multiple of 5; up ends at the limit.
    amount(step = 0) {
      for (let k = Math.abs(Math.trunc(step) || 0); k > 0; k--) {
        amount = clamp(step < 0 ? (Math.ceil(amount / 5) - 1) * 5 : (Math.floor(amount / 5) + 1) * 5, low, top);
      }
      return amount;
    },
    move(p) { if (finite(p)) { point = p.slice(); aim(); } return { state, strand, dist }; },
    strands: () => list.map(({ turn, ...s }) => ({ ...s, tip: s.tip.slice() })),
    end() {
      const s = state === 'fan' ? list.find(x => x.key === strand) : null;
      reason = s ? null : state === 'fan' ? 'none' : state;
      return s ? { ids: [id], category: s.category, more: s.more, limit: amount } : null;
    },
    why: () => reason,
  };
}

// ---------- peel -----------------------------------------------------------------------

export function createPeel({ head, dir, depth = 0.2 }) {
  if (!finite(head) || !finite(dir)) throw new TypeError('createPeel needs head and dir');
  const limit = d => clamp(d, 0.2, 3);
  let h = head.slice(), v = unit(dir, [0, 0, -1]), at = limit(Number.isFinite(depth) ? depth : 0.2);
  let last = new Uint8Array(0), seen = 0;
  return {
    depth(d) { if (Number.isFinite(d)) at = limit(d); return at; },
    face(p, d) { if (finite(p)) h = p.slice(); if (finite(d)) v = unit(d, v); },
    mask(G, where) {
      const m = new Uint8Array(G.nodes.length); seen = 0;
      for (let i = 0; i < m.length; i++) {
        const p = where(i);
        if (!finite(p) || dot(sub(p, h), v) >= at) continue;
        m[i] = 1;
        if (!(G.hidden && G.hidden[i])) seen++;
      }
      last = m;
      return m;
    },
    count: () => seen,                // of the last mask(), without nodes that were not drawn anyway
    curveMask: G => Uint8Array.from(G.curves, c => (last[c.a] || last[c.b] ? 1 : 0)),   // of the last mask()
  };
}
