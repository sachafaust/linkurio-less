import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { axesOf, binsOf, farOut, mostly, placeIn, spanOf, stackOf } from '../../static/vr/powers/rain.js';

const graph = (list, pairs = []) => ({ nodes: list.map((d, i) => ({ id: 'n' + i, kind: 'node', category: 'A', labels: [], props: {}, ...d })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(list.length), curveHidden: new Uint8Array(pairs.length) });
const star = n => graph(Array(n).fill({}), Array.from({ length: n - 1 }, (_, i) => [0, i + 1]));
const axis = (value, kind = 'number') => ({ value, kind });

test('offers only what enough nodes say', () => {
  const G = graph(Array.from({ length: 8 }, (_, i) => ({ category: i % 2 ? 'A' : 'B', props: { size: i, port: i, few: i < 3 ? i : undefined, actions: Array(i).fill('x'), lastupdated: 1e9 + i, createdate: i < 6 ? `2020-0${i + 1}-01T00:00:00Z` : undefined } })), [[0, 1], [1, 2]]), ids = axesOf(G).map(a => a.id);
  assert.deepEqual(ids.slice(0, 2), ['links', 'age']); assert.ok(ids.includes('prop:size') && ids.includes('list:actions') && ids.includes('type')); assert.ok(!ids.includes('prop:port') && !ids.includes('prop:few') && !ids.includes('prop:lastupdated')); assert.ok(ids.indexOf('list:actions') < ids.indexOf('prop:size'));
});
test('hidden nodes, grey ones and hubs do not fall', () => {
  const G = star(12); G.hidden[1] = 1; G.nodes[2].kind = 'hub'; G.grey = new Uint8Array(12); G.grey[3] = 1; const a = axesOf(G)[0]; assert.equal(a.id, 'links'); assert.deepEqual([a.value[1], a.value[2], a.value[3]], [null, null, null]); assert.equal(a.has, 9);
});
test('a bundle counts as the links it stands for', () => { const G = star(12); G.curves[0].count = 6; const a = axesOf(G)[0]; assert.deepEqual(a.value.slice(0, 3), [16, 6, 1]); });
test('every value has its column, and the columns add up', () => {
  for (const a of [axis([1, 1, 2, 3, 3, 9], 'count'), axis([1, 2, 2, 3, 4, 6, 116], 'count'), axis([0.5, 3.2, 8, 12.4, 99.5]), axis([0, 4, 40, 40, 1e6, 2e6]), axis([1, 30, 400, 9000, null], 'age'), axis([0, 4, 2, null], 'level'), axis([-5, -3, 2, 40])]) {
    const { bins, at } = binsOf(a); assert.ok(bins.length <= 12 && bins[0].n && bins.at(-1).n, JSON.stringify(bins)); assert.equal(bins.reduce((s, b) => s + b.n, 0), a.value.filter(v => v !== null).length); a.value.forEach((v, i) => assert.equal(at[i] < 0, v === null));
  }
  const { bins, at } = binsOf(axis([1, 2, 2, 3, 4, 6, 116], 'count')); assert.equal(bins[at[6]].label, '89–143'); assert.equal(bins[at[4]].label, '3–4');
});
test('names: the most common first, the rest in one column', () => {
  const { bins, at } = binsOf(axis([...Array(5).fill('X'), ...Array(3).fill('Y'), ...'abcdefghijkl'], 'name')); assert.equal(bins[0].label, 'X'); assert.equal(bins[0].n, 5); assert.ok(bins.at(-1).rest); assert.equal(bins.reduce((s, b) => s + b.n, 0), 20); assert.ok(at.every(k => k >= 0));
});
test('who is far out', () => {
  assert.deepEqual(farOut(axis([1, 2, 2, 3, 3, 4, 2, 1, 116, 3], 'count')), [8]); assert.deepEqual(farOut(axis([1, 2, 3, 4, 5, 6, 7, 8, 9], 'count')), []); assert.deepEqual(farOut(axis([4, 1, null, 4], 'level')), [0, 3]); assert.deepEqual(farOut(axis(Array(9).fill('a'), 'name')), []);
});
test('columns fit, and no two nodes share a place', () => {
  for (const [n, r] of [[5, 0.05], [140, 0.05], [1500, 0.05], [2000, 0.02]]) { const st = stackOf(n, 0.25, 1.1, r); assert.ok(st.rows * st.gap <= 1.2, JSON.stringify(st)); const seen = new Set(); for (let k = 0; k < n; k++) { const p = placeIn(k, n, st); assert.ok(p[1] < st.rows + 1 && Math.abs(p[0]) <= st.across / 2); seen.add(p.join()); } assert.equal(seen.size, n); }
});
test('says a range in words', () => {
  const { bins } = binsOf(axis([1, 2, 2, 3, 4, 6, 116], 'count')); assert.equal(spanOf(bins, 1, 2, 'count'), '2 to 4'); assert.equal(spanOf(bins, 0, 0, 'count'), '1'); assert.deepEqual(mostly([{ n: 1 }, { n: 8 }, { n: 1 }]).slice(0, 2), [1, 1]);
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([]) } })); assert.equal(power.needs({ S: { G: star(12) } }), null); });
