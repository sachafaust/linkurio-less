// The time dial without its ring: dates, steps, what stood where, and the angle of a hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../static/vr/doc.js';
import power, { asOf, asSeen, cloudSteps, createTurn, dateText, startOf, timeOf, twistOf } from '../../static/vr/powers/time.js';

const N = (id, firstseen, category = 'X') => ({ id, category, labels: [category], props: firstseen === undefined ? {} : { firstseen }, degree: 0 }), R = (id, source, target, firstseen) => ({ id, type: 'T', source, target, props: firstseen === undefined ? {} : { firstseen } }), BUDGET = { nodes: 99, edges: 99 };
const load = (doc, nodes, edges = []) => D.merge(doc, { nodes, edges }, { budget: BUDGET }).doc, day = n => new Date(2026, 4, n, 9, 30).getTime();

test('dates come as milliseconds, seconds or text, and a wrong one is no date', () => {
  assert.equal(timeOf(1794437863593), 1794437863593); assert.equal(timeOf('1794437863593'), 1794437863593); assert.equal(timeOf(1794437863), 1794437863000); assert.equal(timeOf('2024-08-01T10:00:00.123456789Z'), Date.UTC(2024, 7, 1, 10, 0, 0, 123)); assert.equal(timeOf('2024-08-01T10:00:00Z[UTC]'), Date.UTC(2024, 7, 1, 10));
  for (const v of [null, undefined, '', 0, 12, true, 'soon']) assert.equal(timeOf(v), null, String(v));
});
test('cloud time goes by days, or finer when all of it was one day', () => {
  const G = nodes => D.derive(load(D.emptyDoc(), nodes)), T = cloudSteps(G([N('a', day(3)), N('b', day(1)), N('c', day(3) + 5000), N('d')])); assert.equal(T.unit, 'day'); assert.deepEqual([[...T.of], T.gain, T.none], [[1, 0, 1, -1], [1, 2], 1]);
  const m = cloudSteps(G([N('a', day(1)), N('b', day(1) + 60e3), N('c', day(1) + 120e3)])); assert.equal(m.unit, 'minute'); assert.equal(m.at.length, 3); const s = cloudSteps(G([N('a', day(1)), N('b', day(1) + 2000)])); assert.equal(s.unit, 'second');
  assert.equal(cloudSteps(G([N('a')])), null); assert.equal(cloudSteps(G([N('a', day(1)), N('b', day(1) + 5)])), null); assert.equal(startOf(day(2), 'day'), new Date(2026, 4, 2).getTime()); assert.deepEqual(dateText(day(2), 'day'), ['2 May 2026', '']); assert.deepEqual(dateText(day(2), 'minute'), ['09:30', '2 May 2026']);
});
test('cloud time: later nodes are outlines, later links are away, and what has no date stays', () => {
  const G = D.derive(load(D.emptyDoc(), [N('a', day(1)), N('b', day(2)), N('c'), N('d', day(1))], [R('r', 'a', 'd', day(2)), R('s', 'a', 'c', day(1)), R('t', 'c', 'd')])), T = cloudSteps(G), was = asSeen(G, T, 0);
  assert.deepEqual([...was.ghost], [0, 1, 0, 0]); assert.deepEqual([...was.cut], [1, 0, 0]); assert.deepEqual([was.n, was.of, was.places], [3, 4, null]); assert.ok(asSeen(G, T, 1).ghost.every(g => !g));
});
test('own steps: what was not there, what stood elsewhere, and what was removed since', () => {
  const h = D.createHistory(); h.commit(load(h.doc, [N('a'), N('b'), N('gone')], [R('r', 'a', 'b')]), 'one'); h.commit(D.moveBy(h.doc, ['a'], [1, 0, 0]), 'move'); h.commit(load(h.doc, [N('c')], [R('s', 'a', 'c')]), 'more'); h.commit(D.remove(h.doc, { nodes: ['gone'], edges: [] }), 'less');
  const G = D.derive(h.doc), at = id => G.index.get(id), was = asOf(G, h.peek(-3)); assert.equal(was.ghost[at('c')], 1); assert.equal(was.ghost[at('a')], 0); assert.deepEqual([was.n, was.of, was.gone], [2, 3, 1]); assert.ok(Math.abs(was.places[at('a') * 3] - (G.pos[at('a') * 3] - 1)) < 1e-5); assert.equal(was.places[at('b') * 3], G.pos[at('b') * 3]);
  assert.deepEqual(G.curves.map((c, k) => [c.ids[0], was.cut[k]]), [['r', 0], ['s', 1]]); assert.equal(asOf(G, h.peek(-1)).places, null); assert.equal(D.hash(h.doc), D.hash(h.peek(0)));
});
test('a hand turns the ring by its wrist or by going round, the larger counts, and nothing jumps', () => {
  const a = createTurn(); assert.ok(Math.abs(a(0.02, 0) - 0.02) < 1e-9); let last = 0.02; for (let i = 0; i < 20; i++) { const v = a(0.02, 0.01); assert.ok(v > last && v - last < 0.021); last = v; } assert.ok(Math.abs(last - 0.42) < 1e-9);
  for (let i = 0; i < 30; i++) { const v = a(-0.001, 0.03); assert.ok(Math.abs(v - last) < 0.031); last = v; } assert.ok(last > 1.1, 'the other one takes over, also when the first one turns back');
  const q = t => [0, 0, Math.sin(t / 2), Math.cos(t / 2)]; assert.ok(Math.abs(twistOf(q(0.3), q(0.8), [0, 0, 1]) - 0.5) < 1e-9); assert.ok(Math.abs(twistOf(q(0.3), q(0.8), [1, 0, 0])) < 1e-9);
});
test('without steps and without dates it says why', () => {
  const kit = (doc, h = D.createHistory({ doc }), label = 'Wiz') => ({ S: { G: D.derive(h.doc), source: { label } }, history: () => h }); assert.match(power.needs(kit(D.emptyDoc())), /nothing on the canvas/); assert.match(power.needs(kit(load(D.emptyDoc(), [N('a')]))), /Wiz does not say/); assert.equal(power.needs(kit(load(D.emptyDoc(), [N('a', day(1)), N('b', day(2))]))), null);
  const h = D.createHistory(); h.commit(load(h.doc, [N('a')]), 'one'); assert.ok(power.needs(kit(null, h)), 'an empty canvas is no step'); h.commit(load(h.doc, [N('b')]), 'two'); assert.equal(power.needs(kit(null, h)), null);
});
