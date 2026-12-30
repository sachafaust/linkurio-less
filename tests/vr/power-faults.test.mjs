import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { apart, bridges, cracks, hull, join, louvain, mainType, pullOf } from '../../static/vr/powers/faults.js';
import { nearOf } from '../../static/vr/powers/_ways.js';

const graph = (n, pairs) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, category: i % 2 ? 'A' : 'B' })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(n), curveHidden: new Uint8Array(pairs.length) });
/** k rings of friends with s nodes each, all of them linked inside, and one link from each to the next. */
const cliques = (k, s) => { const p = []; for (let c = 0; c < k; c++) { for (let i = 0; i < s; i++) for (let j = 0; j < i; j++) p.push([c * s + i, c * s + j]); if (c) p.push([(c - 1) * s, c * s + 1]); } return graph(k * s, p); };
const all = g => { let l; for (const x of cracks(g)) l = x; return l; };

test('finds the groups that everybody sees', () => {
  const G = cliques(4, 6), of = louvain(nearOf(G), G.nodes.map((_, i) => i), 1); assert.equal(new Set(of).size, 4); for (let c = 0; c < 4; c++) assert.equal(new Set(of.slice(c * 6, c * 6 + 6)).size, 1);
  const { all: k, pairs } = bridges(G, of); assert.equal(k.length, 3); assert.ok(pairs.every(p => p.n === 1));
});
test('a bundle counts as the links it stands for', () => { const G = graph(4, [[0, 1], [1, 2], [2, 3]]); G.curves[1].count = 5; const b = bridges(G, [0, 0, 1, 1]); assert.equal(b.links, 5); assert.equal(b.pairs[0].n, 5); });
test('every crack splits what is there, and leaves nobody out', () => {
  const G = cliques(12, 5), L = all(G); assert.equal(L[0].pieces.length, 1); assert.ok(L.length >= 3, String(L.length)); for (let k = 1; k < L.length; k++) { assert.ok(L[k].pieces.length > L[k - 1].pieces.length); assert.equal(L[k].pieces.flat().length, 60); for (const p of L[k].pieces) assert.equal(new Set(p.map(i => L[k - 1].of[i])).size, 1, 'a piece from two'); }
});
test('hidden nodes belong to no piece, and a gap is a line', () => { const G = cliques(3, 5); G.hidden[0] = 1; const L = all(G); assert.equal(L[0].of[0], -1); assert.ok(L[1].of[1] !== L[1].of[6]); });
test('crumbs go where their links go', () => { const G = graph(7, [[0, 1], [1, 2], [0, 2], [2, 3], [5, 6]]); assert.deepEqual(join(nearOf(G), [[0, 1, 2], [3], [4], [5, 6]]).map(p => p.length).sort(), [1, 2, 4]); });
test('the pieces lie beside each other on the board', () => {
  const discs = Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * 0.05, y: 0, r: 0.2 + i * 0.03 })), { at, k } = apart(discs, 3, 1.6); for (let i = 0; i < 9; i++) { assert.ok(Math.abs(at[i][0]) <= 1.5 && Math.abs(at[i][1]) <= 0.8); for (let j = 0; j < i; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) > (discs[i].r + discs[j].r) * k * 0.97, `${i} on ${j}`); }
});
test('an outline holds its nodes', () => { const h = hull([[0, 0], [1, 0], [0.5, 1]], 0.1); assert.ok(h.length >= 5 && Math.min(...h.map(p => p[0])) < -0.05 && Math.max(...h.map(p => p[1])) > 1.05); });
test('hands: apart is more, together is whole', () => { assert.equal(pullOf(1, 0.4, 0.4, 5), 1); assert.ok(pullOf(1, 0.4, 0.7, 5) > 3); assert.equal(pullOf(1, 0.6, 0.3, 5), 0); assert.ok(pullOf(5, 0.2, 1.2, 5) < 5.5); });
test('fast enough for 2000 nodes', () => { const p = []; for (let i = 1; i < 2000; i++) { p.push([i, Math.floor(i / 7)]); p.push([i, (i * 7 + 3) % 2000]); } const G = graph(2000, p), t = performance.now(); all(G); assert.ok(performance.now() - t < 1500, String(performance.now() - t)); });
test('says what a piece is, and why it cannot start', () => { assert.deepEqual(mainType(graph(5, []), [0, 2, 1]), { type: 'B', n: 2 }); assert.ok(power.needs({ S: { G: graph(3, []) } })); assert.ok(power.needs({ S: { G: graph(9, []) } })); assert.equal(power.needs({ S: { G: cliques(2, 4) } }), null); });
