import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../static/vr/doc.js';
import * as S from '../../static/vr/select.js';

const N = (id, category = 'A', props = {}) => ({ id, labels: [category], category, props, degree: 0 });
const E = (id, source, target, type = 'T') => ({ id, type, source, target, props: {} });
const build = (nodes, edges) => D.merge(D.emptyDoc(), { nodes, edges }, { budget: { nodes: 999, edges: 999 } }).doc;
const node = id => ({ on: 'node', key: `node/${id}`, id, ids: [] });
const link = (G, raw) => { const c = G.curves[G.curveOf.get(raw)]; return { on: 'link', key: `link/${c.key}`, id: c.key, ids: c.ids }; };
const ids = sel => [...sel.nodes].sort().join(''), links = sel => [...sel.edges].sort().join('');
const lit = (G, mask) => G.nodes.filter((_, i) => mask[i]).map(n => n.id).join(''), litC = (G, mask) => G.curves.filter((_, i) => mask[i]).flatMap(c => c.ids).sort().join('');
// a - b - c - d, a second relationship a - b, a loop at d, and e alone
const chain = () => build([N('a'), N('b'), N('c', 'B', { v: 'x|y' }), N('d', 'B'), N('e')], [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'c', 'd', 'U'), E('4', 'b', 'a'), E('5', 'd', 'd')]);

test('P-03 P-04 a tap leaves one item; clearing leaves none', () => {
  const G = D.derive(chain()), one = S.only({ nodes: ['a'] }, { kind: 'node', id: 'a' }); assert.deepEqual(S.size(G, one), { nodes: 1, edges: 0, total: 1 });
  assert.equal(S.isEmpty(S.EMPTY), true); assert.equal(S.isEmpty(one), false); assert.equal(S.same(one, S.only({ nodes: ['a'] })), true);
});
test('P-05 toggle: nodes and links, and back', () => {
  const G = D.derive(chain()); let s = S.toggle(G, S.EMPTY, node('a')); s = S.toggle(G, s, node('b')); s = S.toggle(G, s, link(G, '1')); assert.equal(S.size(G, s).total, 3); assert.deepEqual(s.last, { kind: 'edge', id: '1' });
  s = S.toggle(G, s, node('a')); assert.equal(ids(s), 'b'); assert.equal(S.has(G, s, node('a')), false); assert.equal(S.has(G, s, link(G, '1')), true); assert.equal(S.toggle(G, s, node('nope')), s); assert.equal(S.EMPTY.nodes.size, 0);
});
test('P-60 P-61 a merged link is one item with all its ids; parallel ones are separate', () => {
  const doc = build([N('a'), N('b')], [E('1', 'a', 'b'), E('2', 'a', 'b'), E('3', 'a', 'b')]); let G = D.derive(doc); assert.equal(links(S.toggle(G, S.EMPTY, link(G, '2'))), '2');
  G = D.derive(D.setEdgeGroup(doc, 'T', true)); const s = S.toggle(G, S.only({ edges: ['1'] }), link(G, '2')); assert.equal(links(s), '123'); assert.equal(S.size(G, s).edges, 1); assert.equal(S.toggle(G, s, link(G, '1')).edges.size, 0); assert.equal(S.prune(G, S.only({ edges: ['1'] })).edges.size, 0);
});
test('P-06 grow twice equals a 2-hop search; a link adds itself only', () => {
  const G = D.derive(chain()); let s = S.grow(G, S.EMPTY, node('a')); assert.equal(ids(s), 'ab'); s = S.grow(G, s, node('a')); assert.equal(ids(s), 'abc'); assert.equal(s.edges.size, 0);
  const l = S.grow(G, s, link(G, '3')); assert.equal(ids(l), 'abc'); assert.equal(links(l), '3');
});
test('P-24 P-31 P-32 all, add all, leaf, isolated, category, invert', () => {
  const G = D.derive(chain()), withLink = S.only({ nodes: ['a'], edges: ['1'] });
  assert.equal(ids(S.all(G)), 'abcde'); assert.equal(S.all(G).edges.size, 0); assert.equal(links(S.addAll(G, withLink)), '1'); assert.equal(S.addAll(G, withLink).nodes.size, 5);
  assert.equal(ids(S.leaf(G)), ''); assert.equal(ids(S.isolated(G)), 'e'); assert.equal(ids(S.byCategory(G, 'B')), 'cd'); const inv = S.invert(G, withLink); assert.equal(ids(inv), 'bcde'); assert.equal(inv.edges.size, 0);
  assert.deepEqual(S.facts(G), { all: 5, leaf: 0, isolated: 1, categories: [{ name: 'A', count: 3 }, { name: 'B', count: 2 }] });
  assert.equal(ids(S.leaf(D.derive(build([N('a'), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c')])))), 'ac');
});
test('P-54 by value, type and family; values may hold a bar', () => {
  const G = D.derive(chain()); assert.equal(ids(S.byValue(G, 'B', 'v', 'x|y')), 'c'); assert.equal(ids(S.byValue(G, 'B', 'v', '∅')), 'd'); assert.equal(links(S.byType(G, 'T')), '1245'); assert.equal(ids(S.byFamily(G, 'f', c => (c === 'B' ? 'f' : null))), 'cd');
});
test('P-34 P-36 neighbours add; both ends of a link join', () => {
  const G = D.derive(chain()), s = S.only({ nodes: ['b'] }); assert.equal(ids(S.neighbors(G, s)), 'abc'); assert.equal(ids(S.neighbors(G, s, 'B')), 'bc');
  assert.deepEqual(S.neighborFacts(G, ['b']), { total: 2, categories: [{ name: 'A', count: 1 }, { name: 'B', count: 1 }] }); assert.deepEqual(S.neighborFacts(G, ['d']).total, 1); assert.equal(S.neighborFacts(G, ['a', 'b']).total, 3);
  const e = S.ends(G, S.only({ edges: ['3'] })); assert.equal(ids(e), 'cd'); assert.equal(links(e), '3');
});
test('P-27 P-33 what Copy takes and what a menu acts on', () => {
  const G = D.derive(D.addHubs(chain(), 'a', [['Z', 'T', 3]], false).doc), s = S.only({ nodes: ['a', 'b', 'hub:a:Z:T'] }); assert.deepEqual(S.inside(G, s), { nodes: ['a', 'b'], edges: ['1', '4'] });
  assert.deepEqual(S.nodesFor(G, s, 'c'), ['a', 'b', 'hub:a:Z:T']); assert.deepEqual(S.nodesFor(G, S.EMPTY, 'c'), ['c']); assert.deepEqual(S.nodesFor(G, S.EMPTY, 'nope'), []);
});
test('P-19 halo is the closed neighbourhood, nothing dims, a hover changes nothing then', () => {
  const G = D.derive(chain()); let m = S.masks(G, { sel: S.only({ nodes: ['b'] }), hover: node('d') }); assert.equal(lit(G, m.selNodes), 'b'); assert.equal(lit(G, m.halo), 'abc'); assert.equal(litC(G, m.haloCurves), '124'); assert.equal(m.dim.some(Boolean), false);
  m = S.masks(G, { sel: S.only({ edges: ['3'] }) }); assert.equal(lit(G, m.halo), 'cd'); assert.equal(litC(G, m.selCurves), '3'); assert.equal(litC(G, m.haloCurves), '3');
});
test('P-01 a hovered node lights its neighbourhood; a hovered link nothing', () => {
  const G = D.derive(chain()); assert.equal(lit(G, S.masks(G, { hover: node('d') }).halo), 'cd'); assert.equal(lit(G, S.masks(G, { hover: link(G, '1') }).halo), '');
});
test('P-68 focus dims what is outside; selected items stay bright; result links are coral', () => {
  const doc = D.setQueryResult(chain(), { nodes: ['a', 'b'], edges: ['1'] }, true), G = D.derive(doc); let m = S.masks(G, { sel: S.only({ nodes: ['e'], edges: ['3'] }), result: doc.result }); assert.equal(lit(G, m.dim), 'cd'); assert.equal(litC(G, m.dimCurves), '245'); assert.equal(litC(G, m.pathCurves), '1');
  const r = D.setFocus(doc, 'neighbors', ['c']).result; m = S.masks(G, { result: r }); assert.equal(lit(G, m.dim), 'ae'); assert.equal(litC(G, m.dimCurves), '145'); assert.equal(litC(G, m.pathCurves), '');
  assert.equal(S.masks(G, { result: { ...r, on: null } }).dim.some(Boolean), false); assert.equal(litC(G, S.masks(G, { path: ['a', 'b', 'c'] }).pathCurves), '124');
});
test('P-57 collapsed groups: bright through any member, members leave the selection, open ids stay', () => {
  let doc = D.setRule(build([N('a', 'A', { g: 1 }), N('b', 'A', { g: 1 }), N('c')], [E('1', 'a', 'c'), E('2', 'b', 'c')]), { id: 'r', title: 'G', prop: 'g', categories: ['A'] }); const gid = 'grp:r:1';
  let G = D.derive(doc); assert.deepEqual([...S.prune(G, S.only({ nodes: ['a', 'c', gid], edges: ['1'] })).nodes], ['c', gid]); assert.equal(ids(S.isolated(G)) + ids(S.leaf(G)), ''); assert.equal(S.all(G).nodes.size, 2);
  const r = D.setQueryResult(doc, { nodes: ['a'], edges: ['1'] }, true).result, m = S.masks(G, { result: r }); assert.equal(lit(G, m.dim), 'c'); assert.equal(litC(G, m.pathCurves), '12'); assert.deepEqual(S.nodesFor(G, S.only({ nodes: [gid] }), gid), [gid]);
  G = D.derive(D.toggleGroup(doc, gid)); assert.equal(S.prune(G, S.only({ nodes: [gid] })).nodes.size, 1); assert.equal(S.has(G, S.only({ nodes: [gid] }), { on: 'frame', id: gid }), true); assert.equal(ids(S.leaf(G)), 'ab');
});
test('P-18 greyed items can be selected, hidden ones cannot', () => {
  const doc = D.setCategory(chain(), 'B', false); let G = D.derive(doc); assert.equal(ids(S.all(G)), 'abcde'); G = D.derive(doc, { hideGrey: true }); assert.equal(ids(S.all(G)), 'abe'); assert.equal(ids(S.neighbors(G, S.only({ nodes: ['b'] }))), 'ab');
  assert.equal(S.toggle(G, S.EMPTY, node('c')), S.EMPTY); assert.equal(links(S.prune(G, S.only({ edges: ['1', '2'] }))), '1'); assert.equal(links(S.byType(G, 'T')), '14');
});

// ---------- added in the verification pass ---------------------------------------------
test('P-59 only the frame of an open group can be selected; a closed or unknown one is dropped', () => {
  let doc = D.setRule(build([N('a', 'A', { k: 1 }), N('b', 'A', { k: 1 }), N('c', 'A', { k: 2 }), N('d', 'A', { k: 2 })], []), { id: 'r', title: 'K', prop: 'k', categories: ['A'] }); const [x, y] = D.derive(doc).groups.map(g => g.id); doc = D.toggleGroup(doc, x);
  const G = D.derive(doc), s = S.prune(G, S.only({ nodes: [x, y, 'grp:other:1', 'a', 'c'] })); assert.ok(s.nodes.has(x)); assert.ok(s.nodes.has(y), 'a collapsed group is a drawn node'); assert.ok(!s.nodes.has('grp:other:1')); assert.ok(s.nodes.has('a')); assert.ok(!s.nodes.has('c'), 'inside a collapsed group');
});
test('P-29 a hidden node gives no neighbours, no light and no path', () => {
  const doc = D.setGone(chain(), ['b'], true), G = D.derive(doc); assert.equal(ids(S.neighbors(G, S.only({ nodes: ['b'] }))), 'b'); assert.equal(ids(S.neighbors(G, S.only({ nodes: ['a'] }))), 'a');
  const m = S.masks(G, { sel: S.only({ nodes: ['b'] }) }); assert.equal(lit(G, m.selNodes), ''); assert.equal(litC(G, m.haloCurves), ''); const h = S.masks(G, { hover: node('b') }); assert.equal(lit(G, h.halo), '');
  const p = S.masks(G, { path: ['a', 'nowhere', 'c', 'd'] }); assert.equal(litC(G, p.pathCurves), '3'); assert.equal(litC(G, S.masks(G, { path: ['a', 'b', 'c'] }).pathCurves), '');
});
test('P-31 P-34 all, add all and invert take hubs too; leaf and isolated do not', () => {
  const doc = D.addHubs(chain(), 'a', [['C', 'T', 7]]).doc, G = D.derive(doc), hub = [...doc.hubs.keys()][0]; assert.ok(S.all(G).nodes.has(hub)); assert.equal(S.facts(G).all, S.all(G).nodes.size - 1); /* as in 2D: the number is that of the real nodes */ assert.ok(S.addAll(G, S.EMPTY).nodes.has(hub));
  assert.ok(S.invert(G, S.only({ nodes: ['a'] })).nodes.has(hub)); assert.equal(S.invert(G, S.only({ nodes: ['a'] })).nodes.size, 5); assert.ok(!S.leaf(G).nodes.has(hub)); assert.ok(!S.isolated(G).nodes.has(hub));
});
