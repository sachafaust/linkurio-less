import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrush, createLasso, createPeel, createPull, inPolygon } from '../../static/vr/tools.js';

// ---------- fixtures: a graph with only what tools.js reads ------------------------------
const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const minus = (a, b) => a.map((x, i) => x - b[i]);
const EMPTY = { nodes: new Set(), edges: new Set(), last: null };
const pick = (nodes, edges = []) => ({ nodes: new Set(nodes), edges: new Set(edges), last: null });

// nodes: { id: [x,y,z] }, links: [a, b, ids]
function graph(places, links = []) {
  const ids = Object.keys(places), index = new Map(ids.map((id, i) => [id, i]));
  const curves = links.map(([a, b, raw]) => ({ a: index.get(a), b: index.get(b), ids: raw, loop: a === b, count: raw.length }));
  const G = {
    nodes: ids.map(id => ({ id })), index, curves,
    hidden: new Uint8Array(ids.length), grey: new Uint8Array(ids.length),
    curveHidden: new Uint8Array(curves.length), curveGrey: new Uint8Array(curves.length),
  };
  return { G, where: i => places[ids[i]] };
}
const HEAD = [0, 1.6, 2], CENTRE = [0, 1.6, 0];
const HAND = [0.25, 1.2, 1.8];                   // the ray does not start at the head
const at = (p, from = HAND) => ({ o: from, d: unit(minus(p, from)) });
// Draws straight sides through points of the plane z = 0.
function draw(lasso, corners, from = HAND) {
  corners.forEach((c, i) => {
    const n = corners[(i + 1) % corners.length];
    for (let k = 0; k < 40; k++) lasso.move(at(c.map((x, j) => x + (n[j] - x) * k / 40), from));
  });
}
const box = (x0, y0, x1, y1) => [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]];
const lasso = (more = {}) => createLasso({ mode: 'node', add: false, base: EMPTY, head: HEAD, centre: CENTRE, ...more });

// ---------- lasso ----------------------------------------------------------------------
test('P-15 node lasso equals an independent polygon test from the saved head point', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const places = {};
  for (let i = 0; i < 400; i++) places['n' + i] = [rnd() * 3 - 1.5, rnd() * 3 + 0.1, rnd() * 5 - 2];
  const { G, where } = graph(places);
  const l = lasso(), corners = [[-0.6, 1.1, 0], [0.7, 1.3, 0], [0.1, 1.6, 0], [0.5, 2.2, 0], [-0.7, 2.0, 0]];
  draw(l, corners);
  // Independent: winding number, from the drawn outline, in the head's own angles (tangents of the view).
  const seen = p => { const d = minus(p, HEAD); return d[2] < 0 ? [d[0] / -d[2], d[1] / -d[2]] : null; };
  const loop = l.outline().map(seen);
  const winds = q => { let sum = 0; loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; const u = [a[0] - q[0], a[1] - q[1]], v = [b[0] - q[0], b[1] - q[1]]; sum += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); }); return Math.abs(sum) > 3; };
  const want = Object.keys(places).filter(id => { const q = seen(places[id]); return q && winds(q); });
  const got = l.end(G, where, null);
  assert.ok(want.length > 10 && want.length < 390, String(want.length));
  assert.deepEqual(got.nodes, want);
  assert.deepEqual([...got.sel.nodes], want);
  assert.equal(got.text, `${want.length} nodes selected`);
  assert.deepEqual(got.edges, []);
});

test('P-15 takes every depth, replaces the selection, and never hits behind the head', () => {
  const { G, where } = graph({ near: [0, 1.6, 1], mid: [0, 1.6, 0], far: [0, 1.6, -4], behind: [0, 1.6, 4], out: [1, 1.6, 0] });
  const l = lasso({ base: pick(['out'], ['e9']) });
  draw(l, box(-0.3, 1.3, 0.3, 1.9));
  const r = l.end(G, where, null);
  assert.deepEqual(r.nodes, ['near', 'mid', 'far']);
  assert.deepEqual([...r.sel.nodes], ['near', 'mid', 'far']);
  assert.equal(r.sel.edges.size, 0);
});

test('P-15 fewer than 3 points gives null; points closer than 0.5 degrees are dropped', () => {
  const { G, where } = graph({ a: CENTRE });
  const l = lasso();
  assert.equal(l.end(G, where, null), null);
  assert.equal(l.move(at([0, 1.6, 0])), true);
  assert.equal(l.move(at([0.005, 1.6, 0])), false);       // 0.14 degrees from the head
  assert.equal(l.move(at([0.02, 1.6, 0])), true);         // 0.57 degrees
  assert.equal(l.outline().length, 2);
  assert.equal(l.end(G, where, null), null);
  assert.equal(l.other(), null);
});

test('P-15 a ray away from the plane adds no point; inside the graph the loop still works', () => {
  const l = lasso();
  l.move(at([0, 1.6, 0]));
  assert.equal(l.move({ o: HAND, d: [0, 0, 1] }), false);
  assert.equal(l.move({ o: HAND, d: unit([1, 0, -0.001]) }), false);
  // The wearer stands past the centre and looks away from it.
  const { G, where } = graph({ ahead: [0, 1.6, -3], centre: [0, 1.6, 0] });
  const inside = createLasso({ mode: 'node', add: false, base: EMPTY, head: [0, 1.6, -1], centre: [0, 1.6, 0] });
  for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) assert.ok(inside.move({ o: [0, 1.6, -1], d: unit([x, y, -2]) }));
  assert.deepEqual(inside.end(G, where, null).nodes, ['ahead']);
});

test('P-16 edge lasso takes the midpoint, each relationship once, a grouped edge as 1', () => {
  const { G, where } = graph(
    { a: [-1, 1.6, 0], b: [1, 1.6, 0], c: [-1, 3, 0], d: [1, 3, 0], self: [0.1, 1.6, 0] },
    [['a', 'b', ['r1']], ['a', 'b', ['r2']], ['b', 'a', ['r3']], ['a', 'b', ['m1', 'm2', 'm3']], ['c', 'd', ['r4']], ['self', 'self', ['loop']]]);
  const l = lasso({ mode: 'edge', base: pick(['a'], ['r4']) });
  draw(l, box(-0.3, 1.3, 0.3, 1.9));
  assert.deepEqual(l.live(G, where, null), { nodes: 1, links: 5 });
  const r = l.end(G, where, null);
  assert.deepEqual(r.edges, ['r1', 'r2', 'r3', 'm1', 'm2', 'm3', 'loop']);
  assert.equal(r.links, 5);
  assert.equal(r.text, '5 edges selected');
  assert.equal(r.sel.nodes.size, 0);
  assert.ok(!r.sel.edges.has('r4'));
});

test('P-17 Add to selection unions with the selection from before the stroke; Links instead uses the same loop', () => {
  const { G, where } = graph({ a: [0, 1.6, 0], b: [0.1, 1.7, 0], old: [2, 1.6, 0] }, [['a', 'b', ['r1']]]);
  const base = pick(['old'], ['r0']);
  const l = lasso({ base });
  assert.equal(l.withBase(), base);
  draw(l, box(-0.3, 1.3, 0.3, 1.9));
  const r = l.end(G, where, null);
  assert.deepEqual([...r.sel.nodes], ['a', 'b']);
  assert.equal(r.links, 1);
  assert.deepEqual([...l.withBase().nodes].sort(), ['a', 'b', 'old']);
  assert.deepEqual([...l.withBase().edges], ['r0']);
  const links = l.other();
  assert.deepEqual([links.nodes, links.edges, links.text], [[], ['r1'], '1 edges selected']);
  assert.deepEqual([...l.withBase().edges].sort(), ['r0', 'r1']);
  assert.deepEqual([...l.withBase().nodes], ['old']);
  assert.deepEqual(l.other().nodes, ['a', 'b']);
  const adding = lasso({ base, add: true });
  draw(adding, box(-0.3, 1.3, 0.3, 1.9));
  assert.deepEqual([...adding.end(G, where, null).sel.nodes].sort(), ['a', 'b', 'old']);
  assert.deepEqual([...base.nodes], ['old']);
});

test('P-18 a greyed node is hit; a hidden or peeled one is not, nor a link at a peeled end', () => {
  const { G, where } = graph({ grey: [0, 1.6, 0], hidden: [0.1, 1.6, 0], peeled: [-0.1, 1.6, 0] }, [['grey', 'peeled', ['r1']], ['grey', 'grey', ['r2']]]);
  G.grey[0] = 1; G.hidden[1] = 1;
  const l = lasso();
  draw(l, box(-0.3, 1.3, 0.3, 1.9));
  assert.deepEqual(l.end(G, where, Uint8Array.of(0, 0, 1)).nodes, ['grey']);
  assert.deepEqual(l.other().edges, ['r2']);
});

test('P-15 where() may reuse one array', () => {
  const places = { a: [-0.2, 1.6, 0], b: [0.2, 1.6, 0], c: [3, 1.6, 0] }, out = [0, 0, 0];
  const { G, where } = graph(places, [['a', 'b', ['r']], ['b', 'c', ['s']]]);
  const l = lasso();
  draw(l, box(-0.4, 1.3, 0.4, 1.9));
  const r = l.end(G, i => { const p = where(i); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out; }, null);
  assert.deepEqual(r.nodes, ['a', 'b']);
  assert.equal(r.links, 1);
});

test('inPolygon: concave polygon, fewer than 3 points', () => {
  const c = [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]];
  assert.equal(inPolygon([2, 0.5], c), true);
  assert.equal(inPolygon([2, 2], c), false);
  assert.equal(inPolygon([5, 1], c), false);
  assert.equal(inPolygon([0, 0], [[-1, -1], [1, 1]]), false);
});

// ---------- brush (VR extra, spec 2.5) ---------------------------------------------------
const O = [0, 0, 0], toward = (x, y, z) => ({ o: O, d: unit([x, y, z]) });

test('2.5 brush adds nodes in its sphere, keeps links, and a cancel gives the base back', () => {
  const { G, where } = graph({ a: [0, 0, -1], b: [0.05, 0, -1], deep: [0, 0, -2], side: [0.5, 0, -1], old: [5, 0, 0] });
  const base = pick(['old', 'b'], ['e1']);
  const b = createBrush({ base, erase: false, depth: 1 });
  const r = b.move(toward(0, 0, -1), G, where, null);
  assert.deepEqual(r.caught, ['a']);                      // b was selected already
  assert.deepEqual([...r.sel.nodes].sort(), ['a', 'b', 'old']);
  assert.deepEqual([...r.sel.edges], ['e1']);
  assert.deepEqual(r.point, [0, 0, -1]);
  assert.deepEqual(b.move(toward(0, 0, -1), G, where, null).caught, []);
  assert.equal(b.end(), r.sel);
  assert.equal(b.cancel(), base);
  assert.equal(base.nodes.size, 2);
});

test('2.5 brush: a fast stroke leaves no gaps', () => {
  const places = {};
  for (let i = 0; i <= 40; i++) { const t = (i - 20) * 2 * Math.PI / 180; places['n' + i] = [Math.sin(t) * 1.5, 0, -Math.cos(t) * 1.5]; }
  const { G, where } = graph(places);
  const b = createBrush({ base: EMPTY, erase: false, radius: 0.03, depth: 1.5 });
  b.move({ o: O, d: unit(places.n0) }, G, where, null);
  b.move({ o: O, d: unit(places.n40) }, G, where, null);
  assert.equal(b.end().nodes.size, 41);
});

test('2.5 brush: the first node on the ray sets the depth', () => {
  const { G, where } = graph({ near: [0, 0, -0.6], next: [0.2, 0, -0.6], centre: [0.4, 0, -2] });
  const b = createBrush({ base: EMPTY, erase: false, depth: 2 });
  assert.deepEqual(b.move(toward(0, 0, -1), G, where, null).caught, ['near']);
  assert.ok(Math.abs(b.move(toward(0.2, 0, -0.6), G, where, null).point[2] + 0.57) < 0.02);
  assert.deepEqual([...b.end().nodes].sort(), ['near', 'next']);
});

test('2.5 brush: erase, hidden and peeled nodes, radius limits', () => {
  const { G, where } = graph({ a: [0, 0, -1], b: [0.02, 0, -1], hid: [0.03, 0, -1], peel: [0.04, 0, -1] });
  G.hidden[2] = 1;
  const base = pick(['a', 'hid', 'peel']);
  const b = createBrush({ base, erase: true, depth: 1 });
  const r = b.move(toward(0, 0, -1), G, where, Uint8Array.of(0, 0, 0, 1));
  assert.deepEqual(r.caught, ['a']);
  assert.deepEqual([...r.sel.nodes], ['hid', 'peel']);
  assert.equal(b.radius(), 0.08);
  assert.equal(b.radius(1), 0.40);
  assert.equal(b.radius(0), 0.02);
  assert.equal(createBrush({ base, erase: false, depth: 1 }).end(), base);
});

// ---------- badge pull -------------------------------------------------------------------
const SUM = { total: 130, categories: { A: 10, B: 70, C: 20, D: 5, E: 5, F: 5, G: 5, H: 10 } };
test('the strands of a badge pull reach as far as asked, and the choice does not depend on it', () => {
  for (const reach of [0.14, 0.31]) {
    const p = pull({ reach }); p.move([O[0], O[1] + 0.1, O[2]]); const all = p.strands(); assert.ok(all.length > 2);
    for (const s of all) assert.ok(Math.abs(Math.hypot(s.tip[0] - O[0], s.tip[1] - O[1], s.tip[2] - O[2]) - reach) < 1e-6);
    assert.equal(p.move([O[0], O[1] + 0.1, O[2]]).strand, 'all');
  }
});
const pull = (more = {}) => createPull({ id: 'n1', origin: O, normal: [0, 0, 1], summary: SUM, limit: 50, shown: 3, ...more });

test('P-42 pull: at most 8 strands: All, 6 categories by count, More…', () => {
  const s = pull().strands();
  assert.deepEqual(s.map(x => x.label), ['All', 'B', 'C', 'A', 'H', 'D', 'E', 'More…']);
  assert.deepEqual(s.map(x => x.over), [true, true, false, false, false, false, false, false]);
  assert.deepEqual(s.map(x => x.count), [130, 70, 20, 10, 10, 5, 5, null]);
  for (const { tip } of s) assert.ok(Math.abs(Math.hypot(...tip) - 0.14) < 1e-9);
  assert.ok(s[0].tip[1] > 0.13 && s[2].tip[0] > 0.13, 'clockwise from the top');
});

test('P-42 pull: a release on each strand gives its branch', () => {
  for (const s of pull().strands()) {
    const p = pull();
    assert.deepEqual(p.move(s.tip).state, 'fan');
    assert.equal(p.move(s.tip).strand, s.key);
    assert.deepEqual(p.end(), { ids: ['n1'], category: s.category, more: s.more, limit: 50 });
    assert.equal(p.why(), null);
  }
});

test('2.5 pull: near the start cancels, also after a visit to a strand', () => {
  const p = pull();
  p.move([0, 0.1, 0]);
  assert.deepEqual(p.move([0, 0.039, 0]).state, 'near');
  assert.equal(p.end(), null);
  assert.equal(p.why(), 'near');
  assert.equal(p.move([0, 0.041, 0]).strand, 'all');
  p.move([0, 0, 0.2]);                                    // straight at the head: no strand
  assert.equal(p.end(), null);
  assert.equal(p.why(), 'none');
});

test('2.5 pull: counts that come late, never, or empty', () => {
  const p = pull({ summary: null });
  assert.deepEqual(p.strands(), []);
  assert.equal(p.move([0, 0.1, 0]).state, 'wait');
  assert.equal(p.end(), null);
  assert.equal(p.why(), 'wait');
  p.setSummary(SUM);
  assert.equal(p.end().category, null);
  const none = pull({ summary: { total: 0, categories: {} } });
  none.move([0, 0.1, 0]);
  assert.equal(none.end(), null);
  assert.equal(none.why(), 'none');
});

test('P-41 pull: the amount goes in steps of 5 from 5 to the limit', () => {
  const p = pull();
  assert.equal(p.amount(0), 50);
  assert.equal(p.amount(1), 50);
  assert.equal(p.amount(-2), 40);
  p.move([0, 0.1, 0]);
  assert.equal(p.end().limit, 40);
  assert.equal(p.amount(-99), 5);
  const odd = pull({ limit: 42 });
  assert.deepEqual([odd.amount(-1), odd.amount(-1), odd.amount(1), odd.amount(1)], [40, 35, 40, 42]);
  assert.equal(pull({ limit: 3 }).amount(-1), 3);
});

// ---------- peel -------------------------------------------------------------------------
test('2.5 peel hides what is nearer along the view, with its links, and counts it', () => {
  const { G, where } = graph({ a: [0, 0, -0.5], wide: [2, 0, -0.9], far: [0, 0, -2], back: [0, 0, 1], hid: [0, 0, -0.4] }, [['a', 'far', ['r']], ['far', 'far', ['s']]]);
  G.hidden[4] = 1;
  const p = createPeel({ head: O, dir: [0, 0, -1] });
  assert.equal(p.depth(), 0.2);
  assert.deepEqual([...p.mask(G, where)], [0, 0, 0, 1, 0]);
  assert.equal(p.depth(1), 1);
  assert.deepEqual([...p.mask(G, where)], [1, 1, 0, 1, 1]);
  assert.equal(p.count(), 3);
  assert.deepEqual([...p.curveMask(G)], [1, 0]);
  p.face([0, 0, -3], [0, 0, 1]);                          // from the other side
  assert.deepEqual([...p.mask(G, where)], [0, 0, 0, 0, 0]);
  assert.deepEqual([p.depth(99), p.depth(-1)], [3, 0.2]);
});

// ---------- the live count, which looks only at what the last corner changed --------------
test('P-15 P-16 the live count equals the final one after every corner, also for a loop that crosses itself', () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 8; round++) {
    const places = {}, links = []; for (let i = 0; i < 120; i++) places['n' + i] = [rnd() * 3 - 1.5, rnd() * 3 + 0.1, rnd() * 5 - 2];
    for (let i = 0; i < 150; i++) links.push(['n' + Math.floor(rnd() * 120), 'n' + Math.floor(rnd() * 120), ['r' + i]]);
    const { G, where } = graph(places, links), skip = new Uint8Array(120); G.hidden[3] = 1; G.curveHidden[5] = 1; skip[7] = 1;
    const l = lasso(), rays = []; let most = 0;
    for (let k = 0; k < 60; k++) {
      const ray = at([rnd() * 1.6 - 0.8, 1.6 + rnd() * 1.6 - 0.8, 0]); if (!l.move(ray)) continue; rays.push(ray); if (k % 3) continue; // several corners may come between two looks
      const fresh = lasso(); rays.forEach(r => fresh.move(r)); const want = fresh.end(G, where, skip), got = l.live(G, where, skip);
      assert.deepEqual(got, want ? { nodes: want.nodes.length, links: want.links } : { nodes: 0, links: 0 }); most = Math.max(most, got.nodes);
    }
    assert.ok(most > 5, String(most));
  }
});
test('P-15 the live count starts again when the graph, what is drawn or the places change', () => {
  const places = { a: [0, 1.6, 0], b: [0.1, 1.6, 0], c: [2, 1.6, 0] }, one = graph(places), two = graph({ ...places, d: [0, 1.7, 0] }), l = lasso(); draw(l, box(-0.3, 1.3, 0.3, 1.9));
  assert.equal(l.live(one.G, one.where).nodes, 2); assert.equal(l.live(two.G, two.where).nodes, 3); assert.equal(l.live(one.G, one.where, Uint8Array.of(1, 0, 0)).nodes, 1);
  assert.equal(l.live(one.G, one.where).nodes, 2); places.a = [3, 1.6, 0]; assert.equal(l.live(one.G, one.where).nodes, 1); assert.equal(l.end(one.G, one.where).nodes.length, 1);
});
test('P-15 the live count projects the graph once in a stroke', () => {
  const { G, where } = graph(Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['n' + i, [i / 100 - 1, 1.6, 0]]))); let asked = 0; const counting = i => { asked++; return where(i); };
  const l = lasso(); draw(l, box(-0.3, 1.3, 0.3, 1.9)); l.live(G, counting); assert.equal(asked, 200); l.move(at([-0.5, 1.5, 0])); l.live(G, counting); assert.ok(asked < 220, String(asked));
});
test('P-16 a midpoint counts depth: a link that ends far behind is judged where its middle is seen', () => {
  const { G, where } = graph({ a: [0.4, 1.6, 0], b: [0.4, 1.6, -4] }, [['a', 'b', ['r1']]]), l = lasso({ mode: 'edge' }); draw(l, box(0.16, 1.4, 0.3, 1.8)); // the middle, 2 m behind the plane, is seen at x = 0.2
  assert.deepEqual(l.live(G, where), { nodes: 0, links: 1 }); assert.deepEqual(l.end(G, where).edges, ['r1']);
});
test('P-15 a lasso and a brush refuse what they cannot use', () => {
  const l = lasso(); assert.equal(l.move(null), false); assert.equal(l.move({ o: [0, 0, NaN], d: [0, 0, -1] }), false); assert.equal(l.move({ o: [0, 1.6, 2], d: [0, NaN, -1] }), false); assert.equal(l.outline().length, 0);
  assert.throws(() => createBrush({ base: null, depth: 1 }), TypeError); assert.throws(() => createBrush({ base: EMPTY }), TypeError);
});
