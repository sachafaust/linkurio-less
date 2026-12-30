import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { alike, axesFor, compare, likeLayout, oddOf, plain, slideOf, traitsOf } from '../../static/vr/powers/shape.js';

const make = (cats, pairs) => ({ nodes: cats.map((c, i) => ({ id: 'n' + i, kind: 'node', category: c, props: {} })), curves: pairs.map(([a, b, type = 'HAS']) => ({ a, b, type })), hidden: new Uint8Array(cats.length), curveHidden: new Uint8Array(pairs.length) });
/** An account with six hosts and six buckets, and one odd thing that hangs elsewhere. */
const world = () => make(['Account', ...Array(6).fill('Host'), ...Array(6).fill('Bucket'), 'Printer', 'Cable'], [...Array.from({ length: 12 }, (_, i) => [0, i + 1]), [13, 14, 'PLUGGED']]);
const all = G => { const g = compare(G); for (;;) { const x = g.next(); if (x.done) return x.value; } };

test('the same kind with the same links is 100 percent alike, and it goes both ways', () => {
  const T = traitsOf(world()); assert.equal(alike(T, 1, 2), 1); const a = alike(T, 1, 7); assert.ok(a > 0.2 && a < 0.8, String(a)); assert.equal(a, alike(T, 7, 1)); assert.equal(alike(T, 1, 14), alike(T, 14, 1)); assert.ok(alike(T, 1, 14) < a);
});
test('groups of lookalikes, and who is like nothing else', () => {
  const G = world(), C = all(G); assert.deepEqual(C.groups.filter(g => g.length > 2).map(g => g.length), [6, 6]); assert.ok(C.lone.includes(0) && C.lone.includes(13)); assert.ok(!C.lone.includes(1)); assert.deepEqual(C.best[1].map(b => b[1]), [1, 1, 1]); assert.ok(C.best[1].every(([j]) => G.nodes[j].category === 'Host')); assert.equal(C.groups.flat().length, 15);
});
test('hidden nodes are not compared', () => { const G = world(); G.hidden[13] = 1; const C = all(G); assert.ok(!C.groups.flat().includes(13) && !C.lone.includes(13)); });
test('settings count when several share them, names and ids do not', () => {
  const G = make(['A', 'A', 'A', 'A'], []); G.nodes.forEach((d, i) => { d.props = { encrypted: i < 2, name: 'x' + i, arn: 'a' + i }; }); const T = traitsOf(G); assert.equal(alike(T, 0, 1), 1); assert.ok(alike(T, 0, 2) < 1); assert.ok(!T.names.some(t => t.kind === 'prop' && t.a !== 'encrypted'));
});
test('the layout: groups beside each other, nobody left out', () => {
  const G = world(), C = all(G), { at, discs } = likeLayout(C, 15, 3, 1.5, 0.05); assert.ok(at.every(Boolean)); for (let i = 0; i < 15; i++) { assert.ok(Math.abs(at[i][0]) < 1.6 && Math.abs(at[i][1]) < 0.85); for (let j = 0; j < i; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) > 0.06, `${i} on ${j}`); } assert.equal(discs.filter(d => d.lone).length, C.lone.length);
});
test('axes: finite, also when all are the same', () => { const T = traitsOf(make(['A', 'A', 'A'], [])); assert.ok(axesFor(T, [0, 1, 2]).flat().every(Number.isFinite)); });
test('says what sets a node apart', () => { const G = world(), C = all(G); assert.match(oddOf(C.T, 13, 15), /^The only/); assert.equal(plain('AWSEC2SecurityGroup'), 'EC2 Security Group'); });
test('the palm slides between the two', () => { assert.equal(slideOf(0.5, 1.2, 1.2), 0.5); assert.equal(slideOf(0, 1.1, 1.5), 1); assert.equal(slideOf(1, 1.5, 1), 0); });
test('fast enough for 2000 nodes', () => { const n = 2000, G = make(Array.from({ length: n }, (_, i) => 'T' + i % 40), Array.from({ length: 4000 }, (_, i) => [i % n, (i * 31 + 7) % n, 'R' + i % 9])), t = performance.now(); all(G); assert.ok(performance.now() - t < 4000, String(performance.now() - t)); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: make(['A'], []) } })); assert.equal(power.needs({ S: { G: world() } }), null); });
