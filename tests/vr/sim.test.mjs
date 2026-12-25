// node --test tests/vr/sim.test.mjs      Layouts and dragging, on made-up graphs. No server, no worker: the main-thread path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, createSim, chase, LAYOUTS, GAP } from '../../static/vr/sim.js';

const rnd = (seed = 7) => () => (seed = seed * 16807 % 2147483647) / 2147483647;
function graph(n, m, seed = 7) { // hubs and leaves, as cloud accounts look
  const r = rnd(seed), links = [], seen = new Set(), add = (a, b) => { const k = Math.min(a, b) * n + Math.max(a, b); if (a !== b && !seen.has(k)) { seen.add(k); links.push([a, b]); } };
  for (let i = 1; i < n; i++) add(i, Math.floor(r() ** 2.5 * i));
  while (links.length < m) add(Math.floor(r() ** 2 * n), Math.floor(r() * n));
  return { n, links, families: Int32Array.from({ length: n }, (_, i) => i % 5), categories: Int32Array.from({ length: n }, (_, i) => i % 9), radius: new Float32Array(n).fill(0.0305) };
}
const depths = (g, root) => { const d = new Array(g.n).fill(-1), q = [root]; d[root] = 0; for (let h = 0; h < q.length; h++) for (const [a, b] of g.links) { const j = a === q[h] ? b : b === q[h] ? a : -1; if (j >= 0 && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } } return d; };
const nearest = (p, n) => { let m = Infinity; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) m = Math.min(m, Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2])); return m; };
const at = (p, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const run = (sim, pos, s = 3) => { let moves = 0; for (let t = 0; t < s; t += 1 / 72) if (sim.step(1 / 72, pos)) moves++; return moves; };

test('every layout: finite, the same twice, and no two nodes touch', () => {
  const g = graph(160, 230);
  for (const name of LAYOUTS) {
    const p = computeLayout({ ...g, name }), q = computeLayout({ ...g, name });
    assert.ok(p.every(Number.isFinite), name); assert.deepEqual(p, q, name); assert.ok(nearest(p, g.n) > 0.061, `${name} ${nearest(p, g.n)}`);
  }
});
test('P-64 hierarchical: depth grows along the chosen axis in all four directions', () => {
  for (const g of [graph(160, 230), graph(40, 39, 3)]) {
    const root = 0, d = depths(g, root);
    for (const [side, axis, sign] of [['TB', 1, -1], ['BT', 1, 1], ['LR', 0, 1], ['RL', 0, -1]]) {
      const p = computeLayout({ ...g, name: 'hierarchical', orientation: side, root }), lo = [], hi = [];
      for (let i = 0; i < g.n; i++) { const v = p[i * 3 + axis] * sign; lo[d[i]] = Math.min(lo[d[i]] ?? Infinity, v); hi[d[i]] = Math.max(hi[d[i]] ?? -Infinity, v); assert.ok(Math.abs(p[i * 3 + 2]) < 1e-6); }
      for (let k = 1; k < lo.length; k++) assert.ok(lo[k] > hi[k - 1] + GAP, `${side} level ${k}`);
    }
  }
});
test('P-65 radial: circles by hop distance, in one plane, unreached nodes outside', () => {
  const g = graph(160, 230); g.n = 163; g.families = null; g.categories = null; g.radius = new Float32Array(163).fill(0.0305);
  const p = computeLayout({ ...g, name: 'radial', root: 4 }), d = depths(g, 4), c = at(p, 4), lo = [], hi = [], last = Math.max(...d) + 1;
  for (let i = 0; i < g.n; i++) { const h = d[i] < 0 ? last : d[i], r = dist(at(p, i), c); lo[h] = Math.min(lo[h] ?? Infinity, r); hi[h] = Math.max(hi[h] ?? 0, r); assert.equal(p[i * 3 + 2], 0); }
  for (let k = 1; k < lo.length; k++) assert.ok(lo[k] > hi[k - 1] + 0.03, `hop ${k}: ${lo[k]} after ${hi[k - 1]}`);
});
test('P-63 force: streamed, pinned nodes move 0, hidden nodes stay', async () => {
  const g = graph(120, 170), sim = createSim({ worker: false }), pos = Float32Array.from({ length: 360 }, (_, i) => Math.sin(i * 7.3) * 0.8), pinned = new Uint8Array(120), hidden = new Uint8Array(120);
  pinned[3] = pinned[50] = 1; hidden[7] = 1; sim.load({ ...g, links: g.links.map(([a, b]) => ({ a, b })), pos, pinned, hidden }); const steps = [], t0 = Date.now();
  const p = await sim.layout('force', { onStep: (q, k) => { steps.push([q, k]); } });
  assert.ok(steps.length >= 5, `${steps.length} steps`); assert.ok(Date.now() - t0 > 500, 'too fast to see');
  for (const [q] of [...steps, [p]]) for (const i of [3, 50, 7]) assert.deepEqual(at(q, i), at(pos, i));
  assert.ok(steps[0][0].some((v, i) => Math.abs(v - pos[i]) > 1e-4) && dist(at(steps[0][0], 9), at(pos, 9)) < dist(at(p, 9), at(pos, 9)), 'it must start from where the nodes stand');
  let near = Infinity; for (let i = 0; i < 120; i++) for (let j = 0; j < i; j++) if (!hidden[i] && !hidden[j]) near = Math.min(near, dist(at(p, i), at(p, j))); assert.ok(near > 0.061, `${near}`);
  assert.equal(sim.running, false);
});
test('a newer layout, or stop(), settles the older one with null', async () => {
  const sim = createSim({ worker: false }); sim.load({ ...graph(60, 80), pos: new Float32Array(180) }); let late = 0;
  const a = sim.layout('force', { onStep: () => { late++; } }), b = sim.layout('sphere'); assert.equal(await a, null); assert.equal((await b).length, 180); assert.equal(late, 0);
  const c = sim.layout('force'); assert.equal(sim.stop(), true); assert.equal(await c, null); assert.equal(sim.stop(), false);
});
test('P-08 a set moves as one piece and nothing else moves; place, pin, cancel', () => {
  const g = graph(80, 120), start = computeLayout({ ...g, name: 'force' }), sim = createSim({ worker: false }), ids = [5, 11, 30];
  for (const how of ['place', 'pin', 'cancel']) {
    const pos = start.slice(); sim.load({ ...g, pos }); assert.deepEqual([...sim.grab(ids)], ids); assert.equal(sim.grab(11), null, 'a held node cannot be taken twice');
    const to = at(start, 0); for (let k = 1; k <= 40; k++) { const a = at(start, 5); sim.drag(5, ...a.map((v, q) => v + (to[q] - v) * k / 40)); sim.step(1 / 72, pos); } // straight onto node 0
    for (const [a, b] of [[5, 11], [5, 30], [11, 30]]) assert.ok(Math.abs(dist(at(pos, a), at(pos, b)) - dist(at(start, a), at(start, b))) < 1e-5);
    assert.ok(dist(at(pos, 5), to) < 1e-6); sim.release(5, how); run(sim, pos);
    for (let i = 0; i < g.n; i++) if (!ids.includes(i)) assert.deepEqual(at(pos, i), at(start, i), `${how}: node ${i} moved`);
    assert.ok(how === 'cancel' ? ids.every(i => dist(at(pos, i), at(start, i)) < 1e-6) : dist(at(pos, 5), to) < 1e-6, how);
    assert.deepEqual([...sim.pinned].map((v, i) => v ? i : -1).filter(i => i >= 0), how === 'pin' ? [5] : []); assert.equal(sim.active, false);
  }
});
test('Neighbors follow: linked nodes come along, pinned ones do not, and cancel brings all back', () => {
  const g = graph(80, 100), start = computeLayout({ ...g, name: 'force' }), sim = createSim({ worker: false }), pinned = new Uint8Array(80), i = 6, near = g.links.filter(l => l.includes(i)).map(([a, b]) => a === i ? b : a); pinned[near[0]] = 1;
  for (const how of ['place', 'cancel']) {
    const pos = start.slice(); sim.load({ ...g, pos, pinned }); sim.grab([i], { follow: true }); const a = at(start, i);
    for (let k = 1; k <= 60; k++) { sim.drag(i, a[0], a[1] + 0.4 * k / 60, a[2]); sim.step(1 / 72, pos); } run(sim, pos, 1);
    assert.deepEqual(at(pos, near[0]), at(start, near[0])); let most = 0; for (let j = 0; j < 80; j++) if (j !== i) most = Math.max(most, dist(at(pos, j), at(start, j))); assert.ok(most > 0.05, `${most}`);
    sim.release(i, how); run(sim, pos, 4); if (how === 'cancel') for (let j = 0; j < 80; j++) assert.ok(dist(at(pos, j), at(start, j)) < 1e-6);
    assert.ok(Math.abs(at(pos, i)[1] - a[1] - (how === 'place' ? 0.4 : 0)) < 0.03);
  }
});
test('two hands hold two sets at once', () => {
  const g = graph(40, 50), pos = computeLayout({ ...g, name: 'force' }), start = pos.slice(), sim = createSim({ worker: false }); sim.load({ ...g, pos });
  sim.grab([1, 2]); assert.deepEqual([...sim.grab([2, 3])], [3]); sim.drag(1, 0, 1, 0); sim.drag(3, 1, 0, 0); sim.step(1 / 72, pos); sim.release(3, 'cancel'); run(sim, pos);
  assert.ok(dist(at(pos, 1), [0, 1, 0]) < 1e-6 && dist(at(pos, 3), at(start, 3)) < 1e-6);
});
test('P-45, P-48 add: frozen nodes move 0, new ones find free places near what they are linked to', () => {
  const g = graph(120, 160), pos = computeLayout({ ...g, name: 'force' }), sim = createSim({ worker: false }), n = 170;
  // The new nodes stand in the middle of the list, as real nodes do before the hub groups.
  const map = i => i < 100 ? i : i + 50, fresh = new Uint8Array(n).fill(1, 100, 150), old = new Float32Array(n * 3); for (let i = 0; i < 120; i++) old.set(at(pos, i), map(i) * 3);
  const links = g.links.map(([a, b]) => [map(a), map(b)]); for (let i = 100; i < 150; i++) links.push([i, i < 140 ? 4 : i - 40]);
  const out = sim.add({ n, links, pos: old, fresh, frozen: true, radius: new Float32Array(n).fill(0.0305) });
  for (let i = 0; i < n; i++) if (!fresh[i]) assert.deepEqual(at(out, i), at(old, i)); else assert.ok(dist(at(out, i), at(old, 4)) < 1.4);
  let low = Infinity; for (let i = 100; i < 150; i++) for (let j = 0; j < n; j++) if (i !== j) low = Math.min(low, dist(at(out, i), at(out, j))); assert.ok(low > 0.061, `${low}`);
  const loose = sim.add({ n: 171, links, pos: out, radius: new Float32Array(171).fill(0.0305) }); assert.ok(at(loose, 170).every(Number.isFinite));
});
test('chase ends exactly on the target', () => { const p = new Float32Array(6), to = Float32Array.from([1, 2, 3, -1, 0, 0.5]); let k = 0; while (chase(p, to, 1 / 72)) k++; assert.deepEqual(p, to); assert.ok(k > 10 && k < 200); });
test('P-133 2,000 nodes and 5,000 links: every layout and the drag, in time', () => {
  const g = graph(2000, 5000), out = {};
  for (const name of LAYOUTS) { const t = performance.now(), p = computeLayout({ ...g, name }); out[name] = Math.round(performance.now() - t); const low = nearest(p, g.n); assert.ok(p.every(Number.isFinite) && low > 0.055, `${name}: ${low}`); assert.ok(out[name] < 12000, `${name} ${out[name]} ms`); }
  const pos = computeLayout({ ...g, name: 'force' }), sim = createSim({ worker: false }); let worst = 0; sim.load({ ...g, pos }); sim.grab(Array.from({ length: 50 }, (_, i) => i * 9)); const t = performance.now(); for (let k = 0; k < 200; k++) { const a = performance.now(); sim.drag(0, k / 200, 0, 0); sim.step(1 / 72, pos); worst = Math.max(worst, performance.now() - a); } out.step = `${((performance.now() - t) / 200).toFixed(3)} ms, worst ${worst.toFixed(2)}`;
  sim.release(0); sim.grab([1], { follow: true }); const t2 = performance.now(); for (let k = 0; k < 200; k++) { sim.drag(1, k / 200, 0, 0); sim.step(1 / 72, pos); } out.follow = `${((performance.now() - t2) / 200).toFixed(3)} ms`; console.log(JSON.stringify(out));
});

test('stars of 2 to 14 nodes, two stars at once, and the leaves of one node: every place is a number and no two are the same', () => {
  const star = (n, at = 0) => Array.from({ length: n - 1 }, (_, i) => [at, at + i + 1]), job = (n, links) => ({ n, links, families: new Int32Array(n).fill(-1), categories: Int32Array.from({ length: n }, (_, i) => i), degree: new Int32Array(n).fill(1), radius: new Float32Array(n).fill(0.0305) });
  for (const name of LAYOUTS) { for (let n = 2; n <= 14; n++) { const p = computeLayout({ ...job(n, star(n)), name }); assert.ok(p.every(Number.isFinite), `${name} ${n}`); assert.ok(nearest(p, n) > 0.06, `${name} ${n} ${nearest(p, n)}`); } const p = computeLayout({ ...job(6, [...star(3), ...star(3, 3)]), name }); assert.ok(p.every(Number.isFinite) && nearest(p, 6) > 0.06, `${name}, two stars`); }
  for (const m of [1, 2, 5, 12]) { const sim = createSim({ worker: false }), n = m + 1, fresh = new Uint8Array(n).fill(1, 1), out = sim.add({ n, links: star(n), pos: new Float32Array(n * 3), fresh, frozen: true, radius: new Float32Array(n).fill(0.0305) }); assert.ok(out.every(Number.isFinite) && nearest(out, n) > 0.06, `expand ${m}`); }
});
test('chase leaves a place that is not a number at once', () => { const p = Float32Array.from([NaN, 1, Infinity]), to = Float32Array.from([1, 2, 3]); for (let k = 0; k < 200; k++) chase(p, to, 1 / 72); assert.deepEqual(p, to); });
