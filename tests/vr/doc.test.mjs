import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../static/vr/doc.js';

const BUDGET = { nodes: 2000, edges: 5000 };
const N = (id, category = 'A', props = {}, degree = 0) => ({ id, labels: [category], category, props, degree });
const E = (id, source, target, type = 'T', props = {}) => ({ id, type, source, target, props });
const load = (nodes, edges = [], opts = {}, doc = D.emptyDoc()) => D.merge(doc, { nodes, edges }, { budget: BUDGET, ...opts });
const build = (nodes, edges, opts) => load(nodes, edges, opts).doc;
const curve = (G, key) => G.curves[G.curveIndex.get(key)];

/** The rules every document must keep, and that derive() accepts it. */
function sound(doc) {
  const ids = new Set([...doc.nodes.keys(), ...doc.hubs.keys()]), seqs = [...doc.nodes.values(), ...doc.hubs.values()].map(x => x.seq);
  for (const s of [doc.pins, doc.gone]) for (const id of s) assert.ok(ids.has(id), `${id} is flagged but absent`);
  assert.deepEqual([...doc.pos.keys()].sort(), [...ids].sort());
  for (const p of doc.pos.values()) assert.ok(p.length === 3 && p.every(Number.isFinite));
  for (const e of doc.raw.values()) assert.ok(doc.nodes.has(e.source) && doc.nodes.has(e.target));
  assert.equal(new Set(seqs).size, seqs.length); assert.ok(seqs.every(s => s < doc.next));
  for (const m of [doc.filters.vals, doc.filters.nums]) for (const p of m.values()) { assert.ok(p.size); for (const v of p.values()) assert.ok(v instanceof Set ? v.size : v.min !== null || v.max !== null); }
  D.derive(doc); return doc;
}
/** Runs an edit and fails when it wrote into its argument. */
function pure(doc, edit) { const before = D.hash(doc), seq = doc.next, out = edit(doc); assert.equal(D.hash(doc), before); assert.equal(doc.next, seq); return out; }

test('P-72 merge adds nodes and relationships, keeps old positions and skips loose ends', () => {
  const doc = build([N('a'), N('b')], [E('1', 'a', 'b')]);
  const r = pure(doc, d => load([N('b'), N('c'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'c', 'nowhere'), E('4', 'c', 'c')], { at: [1, 0, 0] }, d));
  sound(r.doc); assert.deepEqual(r.added, { nodes: ['c'], edges: ['2', '4'] }); assert.equal(r.trimmed, false); assert.equal(r.refused, false);
  assert.equal(r.doc.pos.get('a'), doc.pos.get('a')); assert.equal(r.doc.nodes.get('a'), doc.nodes.get('a')); assert.deepEqual(r.doc.pos.get('c'), [1, 0, 0]);
  assert.equal(load([N('a')], [E('1', 'a', 'b')], {}, doc).doc, doc);
});
test('P-41 merge stops at the budget and says so', () => {
  const doc = build([N('a')]), nodes = Array.from({ length: 5 }, (_, i) => N(`n${i}`)), edges = nodes.map((n, i) => E(`e${i}`, 'a', n.id));
  let r = load(nodes, edges, { budget: { nodes: 4, edges: 2 } }, doc);
  assert.deepEqual(D.counts(r.doc), { nodes: 4, edges: 2, real: 4, raw: 2 }); assert.equal(r.trimmed, true); assert.equal(r.refused, false);
  r = load(nodes, edges, { budget: { nodes: 1, edges: 9 } }, doc); assert.equal(r.refused, true); assert.equal(r.doc, doc);
});
test('P-40 degree: sent, unknown, asked for, and changed later', () => {
  const no = id => { const n = N(id); delete n.degree; return n; };
  let r = D.merge(D.emptyDoc(), { nodes: [N('a', 'A', {}, 7), no('b'), { ...no('c'), partial: true }, no('d')], degrees: { d: 4 } }, { budget: BUDGET });
  assert.deepEqual([...r.doc.nodes.values()].map(n => n.degree), [7, 0, null, 4]); assert.deepEqual(r.needDegree, ['b']);
  r = load([N('a', 'A', {}, 9)], [], {}, r.doc); assert.equal(r.doc.nodes.get('a').degree, 9); assert.deepEqual(r.added.nodes, []);
  r = load([no('x')], [], { source: 'graphql' }); assert.equal(r.doc.nodes.get('x').degree, null); assert.deepEqual(r.needDegree, []);
  assert.equal(D.hiddenCount(r.doc, 'x'), null);
});
test('P-97 a GraphQL source keeps one related link per pair; a direct one replaces an indirect one for free', () => {
  const far = 'related (via unselected)', g = { source: 'graphql' };
  const doc = build([N('a'), N('b'), N('c')], [E('1', 'a', 'b', far), E('2', 'b', 'a', 'related'), E('3', 'a', 'b', 'related'), E('4', 'a', 'c', far)], g);
  assert.deepEqual([...doc.raw.keys()], ['2', '4']);
  const r = load([], [E('5', 'c', 'a', 'related'), E('6', 'a', 'b', far)], { ...g, budget: { nodes: 9, edges: 2 } }, doc);
  assert.deepEqual([...r.doc.raw.keys()], ['2', '5']); assert.equal(r.trimmed, false); sound(r.doc);
  assert.equal(D.derive(doc).curves[D.derive(doc).curveOf.get('4')].dashed, true);
});
test('P-48 new nodes start round their parent, even and repeatable', () => {
  for (const k of [1, 12, 60, 61, 400]) {
    const kids = Array.from({ length: k }, (_, i) => N(`k${i}`)), doc = D.moveBy(build([N('p')]), ['p'], [1, 2, 3]), go = () => load(kids, [], { near: 'p' }, doc).doc, a = go(), P = kids.map(n => a.pos.get(n.id));
    assert.equal(D.hash(a), D.hash(go())); let min = Infinity;
    for (let i = 0; i < k; i++) { min = Math.min(min, Math.hypot(P[i][0] - 1, P[i][1] - 2, P[i][2] - 3)); for (let j = 0; j < i; j++) min = Math.min(min, Math.hypot(...P[i].map((x, q) => x - P[j][q]))); }
    assert.ok(min > 2 * D.BASE_RADIUS, `${k} nodes overlap: ${min}`);
    if (k <= 60) assert.ok(P.every(p => Math.abs(Math.hypot(p[0] - 1, p[1] - 2, p[2] - 3) - (90 + 6 * Math.sqrt(k)) * D.PX) < 1e-9));
  }
});
test('P-72 nodes without a parent take free spots with 5 cm between surfaces', () => {
  let doc = build(Array.from({ length: 80 }, (_, i) => N(`a${i}`)), [], { at: [0.3, 0, 0] }); doc = load(Array.from({ length: 40 }, (_, i) => N(`b${i}`)), [], { at: [0.33, 0.02, 0] }, doc).doc;
  const P = [...doc.pos.values()]; let min = Infinity; P.forEach((p, i) => P.slice(0, i).forEach(q => { min = Math.min(min, Math.hypot(...p.map((x, j) => x - q[j]))); }));
  assert.ok(min >= 2 * D.BASE_RADIUS + 0.05 - 1e-9, String(min)); assert.ok(Math.max(...P.map(p => Math.hypot(...p))) < 0.9);
});
test('P-49 evict drops the oldest unpinned nodes, only with lru', () => {
  let doc = D.setPins(build(['a', 'b', 'c', 'd'].map(x => N(x)), [E('1', 'a', 'b'), E('2', 'c', 'd')]), ['a'], true); const b = { nodes: 4, edges: 9, lru: true };
  assert.equal(D.evict(doc, 2, 0, { ...b, lru: false }).doc, doc); assert.equal(D.evict(doc, 0, 0, b).doc, doc);
  let r = pure(doc, d => D.evict(d, 2, 0, b, ['c'])); assert.deepEqual(r.dropped, ['b', 'd']); assert.equal(r.doc.raw.size, 0); sound(r.doc);
  r = D.evict(doc, 0, 1, { nodes: 9, edges: 2, lru: true }); assert.deepEqual(r.dropped, ['b']); assert.deepEqual([...r.doc.raw.keys()], ['2']);
});
test('P-50 remove takes incident relationships, flags and positions', () => {
  let doc = build([N('a'), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'a', 'a')]); doc = D.setGone(D.setPins(doc, ['a'], true), ['a'], true);
  const r = sound(pure(doc, d => D.remove(d, { nodes: ['a', 'zz'], edges: [] }))); assert.deepEqual([...r.raw.keys()], ['2']); assert.equal(r.pins.size + r.gone.size, 0);
  assert.deepEqual([...D.remove(doc, { nodes: [], edges: ['2'] }).raw.keys()], ['1', '3']); assert.equal(D.remove(doc, { nodes: ['zz'], edges: ['9'] }), doc);
});
test('P-08 P-09 moving: one vector for all, groups through their members, nothing else', () => {
  let doc = build([N('a', 'A', { r: 1 }), N('b', 'A', { r: 1 }), N('c')]); doc = D.setRule(doc, { id: 'r1', title: 'R', prop: 'r', categories: ['A'] });
  const to = sound(pure(doc, d => D.moveBy(d, ['grp:r1:1', 'a'], [1, 0, 0])));
  for (const id of ['a', 'b']) assert.ok(Math.abs(to.pos.get(id)[0] - doc.pos.get(id)[0] - 1) < 1e-12); assert.equal(to.pos.get('c'), doc.pos.get('c'));
  assert.equal(D.moveBy(doc, ['a'], [0, 0, 0]), doc); assert.equal(D.setPositions(doc, new Map([['x', [1, 1, 1]], ['a', [NaN, 0, 0]]])), doc);
});
test('P-10 P-23 pins: ids of nodes and hubs; a group is pinned when all members are', () => {
  let doc = D.setRule(build([N('a', 'A', { r: 1 }), N('b', 'A', { r: 1 }), N('c')]), { id: 'x', title: 'R', prop: 'r', categories: ['A'] });
  const pinned = d => { const G = D.derive(d); return G.nodes.filter((_, i) => G.pinned[i]).map(n => n.id); };
  doc = D.setPins(doc, ['a'], true); assert.deepEqual(pinned(doc), []); doc = D.setPins(doc, ['grp:x:1'], true); assert.deepEqual(pinned(doc), ['grp:x:1']); assert.equal(D.setPins(doc, ['a', 'nope'], true), doc);
});

// ---------- hubs --------------------------------------------------------------------
test('P-39 P-44 P-45 hub groups: a slot each, counted as shown, gone at 0', () => {
  let doc = build([N('h', 'A', {}, 1301), N('a')], [E('1', 'h', 'a')]); assert.equal(D.hiddenCount(doc, 'h'), 1300);
  const r = pure(doc, d => D.addHubs(d, 'h', [['B', 'T', 1000], ['C', 'U', 300]], true)); doc = sound(r.doc);
  assert.deepEqual(r.added, ['hub:h:B:T', 'hub:h:C:U']); assert.equal(D.hiddenCount(doc, 'h'), 0); assert.deepEqual(D.counts(doc), { nodes: 4, edges: 3, real: 2, raw: 1 });
  for (const id of r.added) assert.ok(Math.abs(Math.hypot(...doc.pos.get(id).map((x, i) => x - doc.pos.get('h')[i])) - 166 * D.PX) < 1e-9);
  const G = D.derive(doc), c = curve(G, 'h:hub:h:B:T'); assert.deepEqual([c.kind, c.label, c.ids, G.nodes[c.a].id, G.nodes[c.b].id], ['hub', '', ['hub:h:B:T:e'], 'h', 'hub:h:B:T']);
  assert.deepEqual([G.badge[G.index.get('h')], G.badge[c.b]], [0, -1]); assert.deepEqual(G.nodes[c.b].labels, ['B']); assert.equal(D.derive({ ...doc }).nodes[c.b], G.nodes[c.b]);
  assert.equal(D.addHubs(doc, 'h', [['B', 'T', 1000]], true).doc, doc); assert.equal(D.addHubs(doc, 'h', [['B', 'T', 5]], true).doc.hubs.get('hub:h:B:T').count, 5);
  const less = D.setHub(doc, 'hub:h:B:T', { count: 950, filter: 'web' }); assert.equal(less.hubs.get('hub:h:B:T').filter, 'web'); assert.equal(D.hiddenCount(less, 'h'), 50);
  assert.equal(sound(D.setHub(doc, 'hub:h:B:T', { count: 0 })).hubs.size, 1); assert.equal(sound(D.remove(doc, { nodes: [], edges: ['hub:h:C:U:e'] })).hubs.size, 1);
  const alone = sound(D.remove(doc, { nodes: ['h'], edges: [] })); assert.equal(alone.hubs.size, 2); assert.equal(D.counts(alone).edges, 0); assert.equal(D.derive(alone).curves.length, 0);
  assert.equal(D.isRealId(doc, 'hub:h:B:T'), false); assert.equal(D.isRealId(doc, 'h'), true);
});
test('P-39 no badge on greyed nodes, hubs, groups and unknown degrees; a self-loop counts once', () => {
  let doc = D.merge(D.emptyDoc(), { nodes: [N('a', 'A', {}, 5), { ...N('b', 'B'), degree: null, partial: true }], edges: [E('1', 'a', 'a')] }, { budget: BUDGET }).doc;
  assert.deepEqual([...D.derive(doc).badge], [4, -1]); assert.deepEqual([...D.derive(D.setCategory(doc, 'A', false)).badge], [-1, -1]);
});

// ---------- filters -----------------------------------------------------------------
const mixed = () => build([N('a', 'A', { n: 5, s: 'x|y' }), N('b', 'A', { n: '7', s: 'z' }), N('c', 'A', { n: null }), N('d', 'A', {}), N('e', 'B', { n: 6 }), N('f', 'A', { n: true, s: null })], [E('1', 'a', 'e'), E('2', 'b', 'e', 'U'), E('3', 'c', 'd')]);
const greyIds = d => D.greyItems(d).nodes.sort().join('');
test('P-51 category, type and value filters grey nodes and their links', () => {
  const doc = mixed(); let d = sound(pure(doc, x => D.setCategory(x, 'B', false))); assert.equal(greyIds(d), 'e'); assert.deepEqual(D.greyItems(d).edges, ['1', '2']); assert.equal(D.nodeGrey(d, d.nodes.get('e')), true);
  let G = D.derive(d); assert.deepEqual([G.counts.greyNodes, G.counts.greyEdges, G.counts.shownNodes], [1, 2, 6]); G = D.derive(d, { hideGrey: true }); assert.deepEqual([G.counts.shownNodes, G.counts.shownCurves, G.hidden[G.index.get('e')]], [5, 1, 1]);
  assert.equal(D.setCategory(d, 'B', true).filters.cats.size, 0); d = D.setType(doc, 'U', false); assert.equal(greyIds(d), ''); assert.deepEqual(D.greyItems(d).edges, ['2']);
  d = sound(D.setValue(doc, 'A', 's', 'x|y', false)); assert.equal(greyIds(d), 'a'); d = D.setValue(d, 'A', 's', '∅', false); assert.equal(greyIds(d), 'acd');
  d = D.setValue(D.setValue(d, 'A', 's', 'x|y', true), 'A', 's', '∅', true); sound(d); assert.equal(D.hasFilters(d), false); assert.equal(D.hash(d), D.hash(doc)); assert.equal(D.resetFilters(doc), doc);
});
test('P-52 numeric filter: inclusive, exact, numeric text compared, the rest stays unless asked', () => {
  const doc = mixed(); assert.equal(greyIds(sound(D.setRange(doc, 'A', 'n', { min: 5, max: 7 }))), ''); assert.equal(greyIds(D.setRange(doc, 'A', 'n', { min: 5.0001, max: null })), 'a'); assert.equal(greyIds(D.setRange(doc, 'A', 'n', { min: null, max: 6.9 })), 'b');
  const d = D.setRange(doc, 'A', 'n', { min: 0.1 + 0.2, max: null, hideMissing: true }); assert.equal(greyIds(d), 'cdf'); assert.equal(d.filters.nums.get('A').get('n').min, 0.30000000000000004);
  assert.equal(D.hasFilters(D.setRange(d, 'A', 'n', null)), false); assert.equal(D.setRange(doc, 'A', 'n', { min: null, max: null }), doc); assert.equal(D.setRange(d, 'A', 'n', { min: 0.1 + 0.2, max: null }), d);
});
test('P-52 histogram: 16 bins, valid and missing counts', () => {
  const doc = build([...Array.from({ length: 33 }, (_, i) => N(`n${i}`, 'A', { v: i })), N('x', 'A', {}), N('y', 'A', { v: 'a' })]), h = D.histogram(doc, 'A', 'v');
  assert.equal(h.bins.length, 16); assert.equal(h.bins.reduce((a, b) => a + b), 33); assert.equal(h.bins[15], 3); assert.deepEqual([h.min, h.max, h.valid, h.invalid], [0, 32, 33, 2]);
  assert.equal(D.histogram(doc, 'A', 'w'), null); assert.equal(D.histogram(build([N('a', 'A', { v: 2 })]), 'A', 'v').bins[0], 1);
});
test('P-53 filter chips carry the 2D text and the command that clears them', () => {
  let d = D.setRange(D.setValue(D.setType(D.setCategory(mixed(), 'B', false), 'U', false), 'A', 's', 'x|y', false), 'A', 'n', { min: 5, max: null });
  const chips = D.filterChips(d); assert.deepEqual(chips.map(c => c.text), ['Category: B', 'Edge type: U', 'A.s = x|y', 'A.n ∈ [5, +∞]']);
  const run = { 'filter.category': (x, a) => D.setCategory(x, a.name, a.shown), 'filter.type': (x, a) => D.setType(x, a.name, a.shown), 'filter.value': (x, a) => D.setValue(x, a.category, a.prop, a.value, a.shown), 'filter.range': (x, a) => D.setRange(x, a.category, a.prop, a) };
  for (const c of chips) d = run[c.clear.cmd](d, c.clear.args); assert.equal(D.hasFilters(d), false);
});
test('P-51 facts for the panels: counts, property types, values', () => {
  const doc = D.setValue(D.setEdgeGroup(mixed(), 'U', true), 'A', 's', 'z', false);
  assert.deepEqual(D.facets(doc), { categories: [{ name: 'A', count: 5, shown: true }, { name: 'B', count: 1, shown: true }], types: [{ name: 'T', count: 2, shown: true, grouped: false }, { name: 'U', count: 1, shown: true, grouped: true }] });
  assert.deepEqual(D.propsOf(doc, 'A'), [{ prop: 'n', type: 'str' }, { prop: 's', type: 'str' }]); assert.deepEqual(D.propsOf(doc, 'B'), [{ prop: 'n', type: 'num' }]);
  assert.deepEqual(D.valuesOf(doc, 'A', 's'), [{ value: '∅', missing: true, count: 2, shown: true }, { value: '', missing: false, count: 1, shown: true }, { value: 'x|y', missing: false, count: 1, shown: true }, { value: 'z', missing: false, count: 1, shown: false }]); assert.equal(D.valuesOf(doc, 'A', 's', 2).length, 2);
});

// ---------- groups ------------------------------------------------------------------
const RULE = { id: 'r', title: 'Region', prop: 'g', categories: ['A', 'B'] };
const regions = () => D.setRule(build([N('a', 'A', { g: 'eu' }), N('b', 'A', { g: 'eu' }), N('c', 'B', { g: 'us' }), N('d', 'A', { g: 'us' }), N('e', 'A', { g: 'solo' }), N('f', 'C', { g: 'eu' }), N('h', 'A', { g: '' })],
  [E('1', 'a', 'b'), E('2', 'a', 'f'), E('3', 'b', 'f'), E('4', 'f', 'a'), E('5', 'a', 'c'), E('6', 'a', 'a'), E('7', 'e', 'f', 'U')]), RULE);
test('P-56 P-57 groups: two members or more, collapsed first, merged links per direction', () => {
  const doc = sound(regions()), G = D.derive(doc), eu = 'grp:r:eu', us = 'grp:r:us'; assert.equal(D.groupId(RULE, 'eu'), eu);
  assert.deepEqual(G.nodes.map(n => n.id), ['e', 'f', 'h', eu, us]); assert.deepEqual(G.groups.map(g => [g.id, g.open, g.count, g.mixed, g.caption, g.node]), [[eu, false, 2, false, 'Region: eu', 3], [us, false, 2, true, 'Region: us', 4]]);
  const out = curve(G, `g:${JSON.stringify([eu, 'f', 'T'])}`), back = curve(G, `g:${JSON.stringify(['f', eu, 'T'])}`), cross = curve(G, `g:${JSON.stringify([eu, us, 'T'])}`);
  assert.deepEqual([out.ids, out.label, out.labelAlways, out.kind], [['2', '3'], 'T (2)', true, 'group']); assert.deepEqual([back.ids, back.label], [['4'], 'T (1)']); assert.deepEqual(cross.ids, ['5']);
  assert.equal(G.curveOf.has('1') || G.curveOf.has('6'), false); assert.equal(G.curves.length, 4); assert.deepEqual([out.slot, out.slots, back.slot, back.slots], [0, 2, 1, 2]);
  const mid = [0, 1, 2].map(j => (doc.pos.get('a')[j] + doc.pos.get('b')[j]) / 2); mid.forEach((x, j) => assert.ok(Math.abs(G.pos[9 + j] - x) < 1e-6)); assert.equal(D.hiddenCount(doc, eu), 0);
});
test('P-58 P-59 opening one group or all; the state outlives the rule', () => {
  let doc = D.toggleGroup(regions(), 'grp:r:eu'), G = D.derive(doc); assert.deepEqual(G.groups.map(g => [g.open, g.node]), [[true, -1], [false, 5]]); assert.ok(G.index.has('a') && !G.index.has('c')); assert.equal(G.groupOf.get('a'), 'grp:r:eu');
  assert.equal(D.toggleGroup(doc, 'grp:r:none'), doc); doc = D.setAllGroups(doc, true); assert.equal(D.derive(doc).nodes.length, 7); assert.equal(D.setAllGroups(doc, true), doc); assert.equal(D.setAllGroups(doc, false).open.size, 0);
  const off = D.setRule(doc, null); assert.equal(D.derive(off).groups.length, 0); assert.equal(D.hash(D.setRule(off, RULE)), D.hash(doc));
  assert.deepEqual([...sound(D.remove(regions(), { nodes: ['grp:r:eu'], edges: [] })).nodes.keys()], ['c', 'd', 'e', 'f', 'h']); assert.equal(D.derive(D.setGone(regions(), ['a'], true)).groups.length, 1);
});
test('P-60 edge grouping: same source, target and type, two or more', () => {
  const doc = build([N('a'), N('b')], [E('1', 'a', 'b'), E('2', 'a', 'b'), E('3', 'a', 'b'), E('4', 'b', 'a'), E('5', 'a', 'b', 'U'), E('6', 'a', 'a'), E('7', 'a', 'a')]), G = D.derive(sound(D.setEdgeGroup(doc, 'T', true)));
  assert.deepEqual(G.curves.map(c => [c.kind, c.label, c.ids.join(), c.loop]), [['merged', 'T (3)', '1,2,3', false], ['edge', 'T', '4', false], ['edge', 'U', '5', false], ['merged', 'T (2)', '6,7', true]]);
  assert.deepEqual(G.pairs[0].ids, ['1', '2', '3', '4', '5']); assert.equal(D.setEdgeGroup(doc, 'T', false), doc);
});
test('P-61 P-120 one curve per relationship, with slots, loops, direction and look', () => {
  const doc = build([N('a'), N('b')], [E('1', 'a', 'b'), E('2', 'b', 'a', 'TRUSTS'), E('3', 'a', 'b'), E('4', 'b', 'b'), E('5', 'b', 'b')]);
  const look = { edgeColor: e => (e.type === 'TRUSTS' ? '#e07a5f' : '#112233'), edgeWidth: () => 99, edgeCaption: e => `<${e.type}>` }, G = D.derive(doc, { look });
  assert.deepEqual(G.curves.map(c => [c.a, c.b, c.slot, c.slots, c.loop, c.pair]), [[0, 1, 0, 3, false, 0], [1, 0, 1, 3, false, 0], [0, 1, 2, 3, false, 0], [1, 1, 0, 2, true, -1], [1, 1, 1, 2, true, -1]]);
  assert.deepEqual([G.curves[1].coral, G.curves[0].coral, G.curves[0].width, G.curves[0].label], [true, false, 7, '<T>']);
  const p = G.pairs[0]; assert.deepEqual([p.forward, p.back, p.coral, p.color, p.count, p.edges.length], [true, true, true, '#e07a5f', 3, 3]); assert.deepEqual(G.adj[1], [{ to: 0, pair: 0, curves: [0, 1, 2] }]);
  assert.deepEqual(D.derive(doc).curves.map(c => [c.color, c.width])[0], ['#7a7a7a', 1]);
});

// ---------- focus, layout, properties -----------------------------------------------
test('P-68 focus keeps the query result beside the neighbour focus', () => {
  let d = build([N('a'), N('b')], [E('1', 'a', 'b')]); assert.equal(D.setFocus(d, 'query'), d); assert.equal(D.setFocus(d, 'neighbors', []), d); assert.equal(D.setQueryResult(d, { nodes: [], edges: [] }, true).result.on, null);
  d = D.setQueryResult(d, { nodes: ['a'], edges: ['1'] }, true); assert.equal(d.result.on, 'query'); d = D.setFocus(d, 'neighbors', ['b']); assert.deepEqual([d.result.on, d.result.roots, d.result.query.nodes.size], ['neighbors', ['b'], 1]);
  d = D.setFocus(d, 'query'); assert.deepEqual(d.result.roots, []); assert.equal(D.setFocus(d, 'query'), d); assert.equal(D.setFocus(d, null).result.query.nodes.has('a'), true);
});
test('P-66 P-82 layout choice and late properties', () => {
  const d = build([N('a')]); assert.equal(D.setLayout(d, { name: 'force' }), d); assert.equal(D.setLayout(d, { name: 'nope' }), d); assert.deepEqual(D.setLayout(d, { name: 'hierarchical', orientation: 'LR', root: 'a' }).layout, { name: 'hierarchical', orientation: 'LR', root: 'a' });
  const p = D.patchNodes(d, [{ id: 'a', props: { x: [1] }, degree: 3 }, { id: 'zz', degree: 1 }]); assert.deepEqual([p.nodes.get('a').props, p.nodes.get('a').degree], [{ x: [1] }, 3]); assert.equal(D.patchNodes(p, [{ id: 'a', props: { x: [1] } }]), p);
});

// ---------- history and storage -----------------------------------------------------
test('P-26 five edits, undos and redos give equal documents; depth 50; a new change clears redo', () => {
  const start = regions(), h = D.createHistory({ doc: start }), sel = { nodes: new Set(['a']) };
  const edits = [d => D.remove(d, { nodes: ['a'], edges: [] }), d => D.setPins(d, ['b'], true), d => D.moveBy(d, ['c'], [1, 1, 1]), d => D.setCategory(d, 'B', false), d => D.setRule(d, null)], seen = [D.hash(h.doc)];
  for (const [i, f] of edits.entries()) { assert.ok(h.commit(f(h.doc), `step ${i}`, i ? null : sel)); seen.push(D.hash(h.doc)); }
  for (let i = 4; i >= 0; i--) { const s = h.undo(); assert.equal(D.hash(s.doc), seen[i]); assert.equal(s.label, `step ${i}`); if (!i) assert.equal(s.sel, sel); } assert.equal(h.undo(), null); assert.equal(h.doc, start);
  for (let i = 1; i <= 5; i++) assert.equal(D.hash(h.redo().doc), seen[i]); assert.equal(h.redo(), null);
  const s = h.jump(-3); assert.deepEqual([s.steps, s.label, h.list().at, h.list().labels.length], [3, 'step 2', 2, 5]); assert.equal(h.commit(h.doc, 'nothing'), null); assert.equal(h.canRedo, true);
  h.commit(D.setPins(h.doc, ['f'], true), 'new'); assert.equal(h.canRedo, false); assert.deepEqual(h.list(), { labels: ['step 0', 'step 1', 'new'], at: 3 });
  for (let i = 0; i < 60; i++) h.commit(D.moveBy(h.doc, ['f'], [1, 0, 0]), `m${i}`); assert.equal(h.list().labels.length, 50); assert.equal(h.jump(-99).steps, 50); assert.equal(h.canUndo, false);
});
test('an older document can be looked at without going there', () => {
  const h = D.createHistory({ doc: build([N('a')]) }), seen = [h.doc]; for (let i = 0; i < 3; i++) { h.commit(D.moveBy(h.doc, ['a'], [1, 0, 0]), `m${i}`); seen.push(h.doc); }
  assert.deepEqual([0, -1, -3].map(n => h.peek(n)), [seen[3], seen[2], seen[0]]); assert.equal(h.peek(-4), null); assert.equal(h.peek(1), null); assert.equal(h.doc, seen[3]); assert.equal(h.list().at, 3);
  h.jump(-2); assert.equal(h.peek(1), seen[2]); assert.equal(h.peek(-1), seen[0]);
});
test('P-26 late parts of a step, facts, drop and reset', () => {
  const why = [], h = D.createHistory({ doc: build([N('a')]), onChange: (_, w) => why.push(w) });
  const t = h.commit(load([N('b')], [], {}, h.doc).doc, 'one'), u = h.commit(load([N('c')], [], {}, h.doc).doc, 'two');
  assert.equal(h.amend(t, d => D.setPositions(d, new Map([['b', [9, 9, 9]]]))), true); assert.equal(h.doc.pos.get('b')[0], 9); h.undo(); assert.equal(h.doc.pos.get('b')[0], 9); assert.equal(h.canRedo, true); assert.equal(h.redo().doc.pos.get('b')[0], 9);
  h.facts(d => D.patchNodes(d, [{ id: 'a', degree: 8 }])); assert.equal(h.drop(t), false); assert.equal(h.drop(u), true); assert.equal(h.canRedo, false); h.undo(); assert.equal(h.doc.nodes.get('a').degree, 8); assert.equal(h.doc.nodes.size, 1);
  assert.equal(h.amend(u, d => d), false); assert.throws(() => h.facts(() => { throw new Error('x'); })); assert.equal(h.doc.nodes.get('a').degree, 8);
  h.reset(D.emptyDoc()); assert.equal(h.canUndo || h.canRedo, false); assert.deepEqual(why, ['commit', 'commit', 'amend', 'undo', 'redo', 'facts', 'undo', 'undo', 'reset']);
});
test('P-103 P-135 a stored document comes back equal; damage is repaired or refused', () => {
  let d = D.addHubs(regions(), 'e', [['B', 'T', 12]], true).doc; d = D.setRange(D.setValue(D.setType(D.setCategory(d, 'C', false), 'U', false), 'A', 'g', 'eu', false), 'A', 'n', { min: 1, max: null });
  d = D.setQueryResult(D.setLayout(D.setEdgeGroup(D.setGone(D.setPins(D.toggleGroup(d, 'grp:r:eu'), ['a', 'hub:e:B:T'], true), ['f'], true), 'T', true), { name: 'radial', root: 'a' }), { nodes: ['a'], edges: ['1'] }, true);
  const back = D.fromJSON(JSON.parse(JSON.stringify(D.toJSON(d)))); sound(back); assert.equal(D.hash(back), D.hash(d)); assert.equal(back.next, d.next); assert.deepEqual(D.toJSON(back), D.toJSON(d));
  for (const bad of [null, 3, [], {}, { v: 2, nodes: [] }]) assert.equal(D.fromJSON(bad), null);
  const j = D.toJSON(d); j.raw.push(E('x', 'a', 'gone')); delete j.pos.a; j.pins.push('nobody'); for (const n of j.nodes) n.seq = 1; const fixed = sound(D.fromJSON(j)); assert.equal(fixed.raw.has('x'), false);
});
test('P-103 hash ignores the order of arrival and sees content', () => {
  const at = new Map([['a', [0, 0, 0]], ['b', [1, 0, 0]]]), x = D.setPositions(build([N('a'), N('b')]), at), y = D.setPositions(build([N('b'), N('a')]), at); assert.equal(D.hash(x), D.hash(y));
  assert.notEqual(D.hash(x), D.hash(D.moveBy(x, ['a'], [1e-3, 0, 0]))); assert.equal(D.hash(x), D.hash(D.moveBy(x, ['a'], [1e-7, 0, 0])));
});
test('P-133 derive: 2,000 nodes and 5,000 relationships in under 15 ms', () => {
  const nodes = Array.from({ length: 2000 }, (_, i) => N(`n${i}`, `C${i % 20}`, { v: i, g: i % 50 }, 9)), edges = Array.from({ length: 5000 }, (_, i) => E(`e${i}`, `n${i % 2000}`, `n${(i * 7 + 13) % 2000}`, `T${i % 9}`));
  let doc = D.setRange(build(nodes, edges), 'C1', 'v', { min: 100, max: null }); doc = D.setEdgeGroup(doc, 'T1', true); const times = [];
  for (let i = 0; i < 40; i++) { const d = D.moveBy(doc, ['n0'], [0.001 * (i + 1), 0, 0]), t = performance.now(); D.derive(d); times.push(performance.now() - t); }
  times.sort((a, b) => a - b); console.log(`derive: median ${times[20].toFixed(1)} ms, worst ${times[39].toFixed(1)} ms`); assert.ok(times[20] < 15);
});

// ---------- live: the sample graph from a server of our own (GX_LIVE=1) ----------------
// Read-only. It needs .venv and the running fixture Neo4j, and stops only the server it started.
test('live scenes: P-39 P-51 P-56 P-60 P-61 derive agrees with a direct computation on the VR scenes', { skip: process.env.GX_LIVE !== '1' && 'set GX_LIVE=1' }, async t => {
  const { spawn } = await import('node:child_process'), { createServer } = await import('node:net'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { fileURLToPath } = await import('node:url');
  const { createStyle } = await import('../../static/vr/style.js'), S = await import('../../static/vr/select.js');
  const root = fileURLToPath(new URL('../../', import.meta.url)), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gx-doc-'));
  const port = await new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  // As START in tools/quest.py: without it a slow reverse DNS lookup can hold the server back for minutes.
  const start = "import runpy, socket, sys; socket.getfqdn = lambda name='': name or 'localhost'; sys.argv = sys.argv[1:]; sys.path.insert(0, sys.argv[0].rpartition('/')[0]); runpy.run_path(sys.argv[0], run_name='__main__')";
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), QUIET: '1', CYPHER_ROW_LIMIT: '1000', GX_CONFIG: path.join(folder, 'gx.local.json'), GX_CACHE_DIR: path.join(folder, 'cache') }; delete env.GX_QUERIES;
  const server = spawn(path.join(root, '.venv/bin/python'), ['-c', start, path.join(root, 'server.py')], { cwd: root, env, stdio: 'ignore' });
  t.after(() => { server.kill(); fs.rmSync(folder, { recursive: true, force: true }); });
  const ask = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); assert.ok(r.ok, j.error); return j; };
  let cfg; for (let i = 0; i < 120 && !cfg; i++) cfg = await ask('/api/styles').catch(() => new Promise(ok => { setTimeout(ok, 500); })); assert.ok(cfg, 'the server did not start');
  const schema = await ask('/api/schema'), page = fs.readFileSync(path.join(root, 'static/vr/main.js'), 'utf8').replace(/^import .*$/gm, '');
  const scenes = new Function(`${page.slice(page.indexOf('const TAIL'), page.indexOf('// ---------- state')).replace('export ', '')} return SCENES;`)(); let seen = 0;
  for (const scene of scenes) {
    const g = await ask('/api/cypher', { query: scene.cypher, limit: 1000 }), look = createStyle({ cfg, schema }), r = D.merge(D.emptyDoc(), g, { budget: BUDGET }); let doc = sound(r.doc); assert.ok(g.nodes.length > 1, scene.id); seen++;
    const nodes = [...new Map(g.nodes.map(n => [n.id, n])).values()], have = new Set(nodes.map(n => n.id)), raw = [...new Map(g.edges.map(e => [e.id, e])).values()].filter(e => have.has(e.source) && have.has(e.target));
    let G = D.derive(doc, { look }); assert.deepEqual([G.nodes.length, G.curves.length], [nodes.length, raw.length]); assert.equal(new Set(G.pairs.map(p => `${p.a} ${p.b}`)).size, G.pairs.length);
    assert.equal(G.pairs.reduce((s, p) => s + p.count, 0) + G.curves.filter(c => c.loop).length, raw.length); for (const c of G.curves) { const e = doc.raw.get(c.ids[0]); assert.deepEqual([G.nodes[c.a].id, G.nodes[c.b].id, c.type], [e.source, e.target, e.type]); }
    nodes.forEach(n => { const i = G.index.get(n.id); if (doc.nodes.get(n.id).degree) assert.equal(G.badge[i], Math.max(0, doc.nodes.get(n.id).degree - raw.filter(e => e.source === n.id || e.target === n.id).length)); });
    const cat = D.facets(doc).categories.sort((a, b) => b.count - a.count)[0].name, off = D.setCategory(doc, cat, false), dull = new Set(nodes.filter(n => n.category === cat).map(n => n.id)); G = D.derive(off, { look });
    assert.equal(G.counts.greyNodes, dull.size); assert.equal(G.counts.greyEdges, raw.filter(e => dull.has(e.source) || dull.has(e.target)).length); sound(D.remove(off, D.greyItems(off)));
    let merged = doc; for (const x of D.facets(doc).types) merged = D.setEdgeGroup(merged, x.name, true); G = D.derive(merged, { look }); assert.equal(G.curves.length, new Set(raw.map(e => JSON.stringify([e.source, e.target, e.type]))).size); assert.equal(G.curves.reduce((s, c) => s + c.count, 0), raw.length);
    const prop = 'lastupdated', rule = { id: 'r', title: 'T', prop, categories: D.facets(doc).categories.map(c => c.name) }, by = new Map(); for (const n of nodes) { const v = n.props[prop]; if (v !== undefined && v !== null && v !== '') by.set(String(v), [...by.get(String(v)) || [], n.id]); }
    const big = [...by.values()].filter(m => m.length > 1), held = new Map(big.flatMap((m, i) => m.map(id => [id, i]))); doc = sound(D.setRule(doc, rule)); G = D.derive(doc, { look }); assert.equal(G.groups.length, big.length); assert.equal(G.nodes.length, nodes.length - held.size + big.length);
    assert.equal(G.curves.reduce((s, c) => s + c.count, 0), raw.filter(e => !(held.has(e.source) && held.get(e.source) === held.get(e.target))).length); assert.equal(D.hash(D.fromJSON(JSON.parse(JSON.stringify(D.toJSON(doc))))), D.hash(doc));
    G = D.derive(r.doc, { look }); const M = S.masks(G, { sel: S.only({ nodes: [nodes[0].id] }) }), near = new Set([nodes[0].id, ...raw.filter(e => e.source === nodes[0].id || e.target === nodes[0].id).flatMap(e => [e.source, e.target])]); assert.deepEqual(G.nodes.filter((_, i) => M.halo[i]).map(n => n.id).sort(), [...near].sort());
    console.log(`${scene.id}: ${nodes.length} nodes, ${raw.length} relationships, ${G.pairs.length} pairs, ${raw.filter(e => e.source === e.target).length} loops, ${big.length} groups`);
  }
  assert.ok(seen >= 6);
});

// ---------- added in the verification pass ---------------------------------------------
test('P-39 a node placed at a free spot stays clear of a hub by its size', () => {
  const doc = D.addHubs(build([N('a')]), 'a', [['B', 'T', 9000]]).doc, id = [...doc.hubs.keys()][0], p = doc.pos.get(id);
  const r = load(Array.from({ length: 30 }, (_, i) => N(`n${i}`)), [], { at: p }, doc).doc, hub = D.BASE_RADIUS * (1.25 + Math.log10(9000) / 4);
  for (let i = 0; i < 30; i++) { const q = r.pos.get(`n${i}`), d = Math.hypot(...q.map((x, j) => x - p[j])); assert.ok(d >= hub + D.BASE_RADIUS + 0.05 - 1e-6, `n${i} at ${d}`); }
});
test('P-37 addHubs without its centre changes nothing', () => { const doc = build([N('a')]); const r = D.addHubs(doc, 'gone', [['B', 'T', 3]]); assert.equal(r.doc, doc); assert.deepEqual(r.added, []); });
test('P-45 P-70 an edit that changes nothing gives the same document back, so no undo step', () => {
  const doc = build([N('a'), N('b')]); assert.equal(D.setLayout(doc, { name: 'force' }), doc); assert.equal(D.setLayout(doc, { name: 'no such layout', orientation: 'XX' }), doc); assert.equal(D.setLayout(doc, {}), doc);
  for (const patch of [{ name: 'radial' }, { orientation: 'LR' }, { root: 'a' }]) { const d = D.setLayout(doc, patch); assert.notEqual(d, doc); assert.equal(D.setLayout(d, patch), d); }
  const f = D.setFocus(doc, 'neighbors', ['a']); assert.notEqual(f, doc); assert.equal(D.setFocus(f, 'neighbors', ['a']), f); assert.notEqual(D.setFocus(f, 'neighbors', ['b']), f); assert.equal(D.setFocus(doc, null), doc);
});
test('P-70 a new query result takes or leaves the focus', () => {
  const doc = build([N('a'), N('b')]), near = D.setFocus(doc, 'neighbors', ['a']); let d = D.setQueryResult(near, { nodes: ['b'], edges: [] }, false); assert.equal(d.result.on, 'neighbors'); assert.deepEqual(d.result.roots, ['a']);
  d = D.setQueryResult(near, { nodes: ['b'], edges: [] }, true); assert.equal(d.result.on, 'query'); assert.deepEqual(d.result.roots, []); assert.equal(D.setQueryResult(d, { nodes: ['b'], edges: [] }, true), d);
  assert.equal(D.setQueryResult(d, { nodes: ['a'], edges: [] }, false).result.on, null); assert.equal(D.setQueryResult(d, { nodes: [], edges: [] }, true).result.on, null);
});
test('P-61 an indirect link is dashed, others are not; a pair knows its directions', () => {
  const G = D.derive(build([N('a'), N('b'), N('c'), N('d')], [E('1', 'a', 'b', 'related (via unselected)'), E('2', 'b', 'c'), E('3', 'c', 'b'), E('4', 'd', 'c')])); assert.equal(curve(G, 'e:1').dashed, true); assert.equal(curve(G, 'e:2').dashed, false);
  const way = key => { const p = G.pairs[curve(G, key).pair]; return [p.forward, p.back]; }; assert.deepEqual(way('e:1'), [true, false]); assert.deepEqual(way('e:2'), [true, true]); assert.deepEqual(way('e:4'), [false, true]);
});
test('P-78 a saved graph with a wrong counter still gives every new node its own number', () => {
  const doc = build([N('a'), N('b'), N('c')]), json = JSON.parse(JSON.stringify(D.toJSON(doc))); json.next = 1; const back = D.fromJSON(json); sound(back); sound(load([N('x'), N('y')], [], {}, back).doc);
});
test('P-26 a late part joins its own step and the later ones, never the versions before it', () => {
  const h = D.createHistory(); h.commit(build([N('a')]), 'one'); const a = h.doc; const token = h.commit(D.setPins(a, ['a'], true), 'two'); h.commit(D.setGone(h.doc, ['a'], true), 'three');
  h.amend(token, d => D.setPositions(d, new Map([['a', [7, 7, 7]]]))); assert.deepEqual(h.doc.pos.get('a'), [7, 7, 7]); h.undo(); assert.deepEqual(h.doc.pos.get('a'), [7, 7, 7]); assert.equal(h.undo().doc, a); assert.equal(h.doc, a);
});
