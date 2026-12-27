import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { countsText, createPunch, endText, radiiOf, reached, saysStop, waveOf } from '../../static/vr/powers/shockwave.js';

const graph = (n, pairs, more = {}) => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i })), curves: pairs.map(([a, b]) => ({ a, b, slot: 0, slots: 1 })), hidden: new Uint8Array(n), curveHidden: new Uint8Array(pairs.length), ...more });

test('counts each hop once, and only what is on the canvas', () => {
  const G = graph(8, [[0, 1], [0, 2], [2, 3], [3, 1], [3, 4], [4, 4], [6, 7]]), w = waveOf(G, 0);
  assert.deepEqual([...w.at], [0, 1, 1, 2, 3, -1, -1, -1]); assert.deepEqual(w.counts, [1, 2, 1, 1]); assert.equal(w.max, 3); assert.equal(w.all, 7);
  assert.equal(reached(w, 2), 3); assert.equal(reached(w, 99), 4); assert.equal(countsText(w, 2), '1 hop 2, 2 hops 1');
  assert.equal(endText(w, 'Web'), 'Web reaches 4 of the 7 other nodes on your canvas, in 3 hops');
});
test('what is filtered out or hidden does not carry the wave', () => {
  const G = graph(4, [[0, 1], [1, 2], [2, 3]]); G.grey = Uint8Array.from([0, 0, 1, 0]); let w = waveOf(G, 0); assert.deepEqual([...w.at], [0, 1, -1, -1]); assert.equal(w.all, 2);
  G.grey = null; G.hidden = Uint8Array.from([0, 1, 0, 0]); w = waveOf(G, 0); assert.equal(w.max, 0); assert.equal(endText(w, 'A'), 'A has no links on your canvas');
});
test('says all when it reaches all, and keeps the last three hops', () => {
  const w = waveOf(graph(5, [[0, 1], [1, 2], [2, 3], [3, 4]]), 0); assert.equal(endText(w, 'A'), 'A reaches all 4 other nodes on your canvas, in 4 hops'); assert.equal(countsText(w, 4), '… 2 hops 1, 3 hops 1, 4 hops 1');
});
test('rings always grow', () => {
  const w = waveOf(graph(4, [[0, 1], [1, 2], [2, 3]]), 0), r = radiiOf(w, Float32Array.from([0, 0, 0, 1, 0, 0, 0.1, 0, 0, 0.2, 0, 0]), 0); assert.equal(r[1], 1); assert.ok(r[2] > r[1] && r[3] > r[2]);
});
const head = [0, 1.6, 0], hand = (z, vz, more = {}) => ({ p: [0, 1.4, z], v: [0, 0, vz], d: [0, 0, -1], fist: true, node: -1, ...more });
test('a punch hits what it meets, once, and not on the way back', () => {
  const punch = createPunch(), meets = (a, b) => (b[2] < -0.5 ? 7 : -1);
  assert.equal(punch(0, hand(-0.2, 0), 0, head, meets), -1); assert.equal(punch(0, hand(-0.3, -2), 20, head, meets), -1); assert.equal(punch(0, hand(-0.5, -2), 40, head, meets), 7);
  assert.equal(punch(0, hand(-0.6, -2), 60, head, meets), -1); assert.equal(punch(0, hand(-0.6, 0), 800, head, meets), -1); assert.equal(punch(0, hand(-0.55, 2), 820, head, meets), -1, 'back');
  assert.equal(punch(0, hand(-0.4, 0), 900, head, meets), -1); assert.equal(punch(0, hand(-0.55, -2), 920, head, meets), 7, 'again');
});
test('slow, open, or lost: no hit. Out of reach: a thrust along the ray', () => {
  const near = () => 3, none = () => -1; let punch = createPunch(); punch(0, hand(-0.3, 0), 0, head, near); assert.equal(punch(0, hand(-0.4, -1), 20, head, near), -1); assert.equal(punch(0, hand(-0.4, -2, { fist: false }), 900, head, near), -1); assert.equal(punch(0, null, 910, head, near), -1);
  punch = createPunch(); punch(0, hand(-0.3, 0, { node: 5 }), 0, head, none); assert.equal(punch(0, hand(-0.35, -1.3), 20, head, none), -1, 'too slow for that'); assert.equal(punch(0, hand(-0.4, -1.8), 40, head, none), 5);
  punch = createPunch(); punch(0, hand(-0.3, 0, { node: 5 }), 0, head, none); assert.equal(punch(0, hand(-0.4, -1.8), 400, head, none), -1, 'it pointed there too long ago');
});
test('only a raised open hand with the palm away stops it', () => {
  const up = { shape: 'open', wrist: [0.2, 1.35, -0.4], tip: [0.2, 1.53, -0.42], normal: [0, 0.1, -1] }; assert.ok(saysStop(up, head));
  assert.ok(!saysStop({ ...up, shape: 'fist' }, head)); assert.ok(!saysStop({ ...up, normal: [0, 0, 1] }, head), 'palm to the face'); assert.ok(!saysStop({ ...up, tip: [0.2, 1.36, -0.58] }, head), 'pointing ahead'); assert.ok(!saysStop({ ...up, wrist: [0.2, 0.9, -0.4], tip: [0.2, 1.1, -0.4] }, head), 'low'); assert.ok(!saysStop({ ...up, wrist: [0.1, 1.35, -0.1] }, head), 'at the body');
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph(0, []) } })); assert.equal(power.needs({ S: { G: graph(1, []) } }), null); });
