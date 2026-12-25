// node --test tests/vr/path.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apart, MAX_ROUTES, findRoutes, hubsOf, links, routeQuery, stepsOf, straighten } from '../../static/vr/path.js';

let n = 0; const E = (source, target, type = 'KNOWS') => ({ id: 'e' + n++, source, target, type, props: {} }), few = () => 3, run = (es, a, b, o, deg = few) => findRoutes(links(es), deg, a, b, o);

test('shortest first, no node twice, at most five', () => {
  const es = [E('a', 'b'), E('b', 'z'), E('a', 'c'), E('c', 'd'), E('d', 'z'), E('z', 'z')], r = run(es, 'a', 'z');
  assert.deepEqual(r.routes, [['a', 'b', 'z'], ['a', 'c', 'd', 'z']]); assert.equal(r.only, false);
  const many = []; for (let i = 0; i < 9; i++) many.push(E('a', 'm' + i), E('m' + i, 'z')); assert.equal(run(many, 'a', 'z').routes.length, MAX_ROUTES);
  for (const x of run(many, 'a', 'z').routes) assert.equal(new Set(x).size, x.length);
});
test('the direction of a relationship does not matter for finding, and is told for reading', () => {
  const es = [E('b', 'a', 'IN'), E('b', 'z', 'OUT'), E('b', 'z', 'OUT'), E('z', 'b', 'BACK')], at = links(es), { routes } = findRoutes(at, few, 'a', 'z'); assert.deepEqual(routes, [['a', 'b', 'z']]);
  const s = stepsOf(at, routes[0]); assert.deepEqual(s[0].types.map(t => [t.type, t.out, t.list.length]), [['IN', false, 1]]); assert.deepEqual(s[1].types.map(t => [t.type, t.out, t.list.length]), [['OUT', true, 2], ['BACK', false, 1]]);
});
test('a longer route without a hub wins, a hub by ownership or by degree', () => {
  const es = [E('acc', 'a', 'RESOURCE'), E('acc', 'z', 'RESOURCE'), E('a', 'b'), E('b', 'c'), E('c', 'z')], r = run(es, 'a', 'z');
  assert.deepEqual(r.routes, [['a', 'b', 'c', 'z']]); const all = run(es, 'a', 'z', { avoidHubs: false }); assert.deepEqual(all.routes, [['a', 'b', 'c', 'z'], ['a', 'acc', 'z']]);
  const big = run([E('h', 'a'), E('h', 'z'), E('a', 'b'), E('b', 'z')], 'a', 'z', {}, id => (id === 'h' ? 51 : 2)); assert.deepEqual(big.routes, [['a', 'b', 'z']]);
});
test('only a hub connects them: shown, and said', () => {
  const es = [E('acc', 'a', 'RESOURCE'), E('acc', 'z', 'RESOURCE')], r = run(es, 'a', 'z'); assert.deepEqual(r, { routes: [['a', 'acc', 'z']], hubs: ['acc'], only: true });
  assert.deepEqual(hubsOf(links(es), few, ['a', 'acc', 'z']), ['acc']);
});
test('a node that is itself From or To may have any degree', () => { assert.deepEqual(run([E('h', 'b'), E('b', 'z')], 'h', 'z', {}, id => (id === 'h' ? 900 : 2)).routes, [['h', 'b', 'z']]); });
test('nothing connects them', () => { assert.deepEqual(run([E('a', 'b'), E('c', 'z')], 'a', 'z').routes, []); assert.deepEqual(run([], 'a', 'z').routes, []); assert.deepEqual(run([E('a', 'b')], 'a', 'a').routes, []); });
test('a longer way than six is found when it is the shortest', () => { const es = []; for (let i = 0; i < 9; i++) es.push(E('n' + i, 'n' + (i + 1))); assert.equal(run(es, 'n0', 'n9').routes[0].length, 10); });
test('a dense graph of 600 nodes stays quick', () => {
  const es = []; for (let i = 0; i < 600; i++) for (let k = 1; k < 9; k++) es.push(E('n' + i, 'n' + ((i * 7 + k * 31) % 600), k % 3 ? 'RESOURCE' : 'X')); const t = performance.now(), r = run(es, 'n0', 'n311', {}, () => 16); assert.ok(r.routes.length); assert.ok(performance.now() - t < 400, `${performance.now() - t} ms`);
});
test('the query reads, is bounded, and takes no other ids', () => {
  const q = routeQuery('4:abc-1:5', '4:abc-1:6'); assert.match(q, /\{1,6\}/); assert.match(q, /LIMIT 5$/); assert.doesNotMatch(q, /\b(CREATE|MERGE|SET|DELETE|REMOVE|CALL)\b/); assert.match(routeQuery('4:a:5', '4:a:6', { old: true }), /\*\.\.6/);
  for (const bad of ['x" OR 1=1 //', "a'b", '', null, 'a b', 'a}\n']) assert.equal(routeQuery(bad, '4:a:6'), null); assert.equal(routeQuery('4:a:6', '4:a:6'), null);
});
test('straighten: a level line, evenly spaced, leaves come along, others stay', () => {
  const es = [E('a', 'b'), E('b', 'c'), E('b', 'leaf'), E('a', 'x'), E('c', 'x')], pos = new Map([['a', [0, 0, 0]], ['b', [1, 3, 0]], ['c', [2, 0, 0]], ['leaf', [1, 4, 0]], ['x', [1, -1, 0]]]), to = straighten(links(es), ['a', 'b', 'c'], pos);
  assert.deepEqual([...to.keys()].sort(), ['a', 'b', 'c', 'leaf']); const [a, b, c] = ['a', 'b', 'c'].map(k => to.get(k)); assert.ok(Math.abs(a[1] - c[1]) < 1e-9 && Math.abs(b[0] - a[0] - 0.3) < 1e-9 && Math.abs(c[0] - b[0] - 0.3) < 1e-9); assert.ok(Math.abs(to.get('leaf')[1] - b[1] - 1) < 1e-9);
});

test('apart: every pair can be read, nothing moves in depth or without need, whatever way the wearer looks', () => {
  const far = [[0, 0, 0], [1, 0, 0], [2, 0.5, 0]]; assert.deepEqual(apart(far), far);
  for (const yaw of [0, 1.1]) for (const n of [2, 3, 5, 7]) {
    const at = Array.from({ length: n }, (_, i) => [Math.sin(i * 7) * 0.05, Math.cos(i * 5) * 0.05, i * 0.01]), to = apart(at, { yaw }), c = Math.cos(yaw), s = Math.sin(yaw), side = p => p[0] * c + p[2] * s, deep = p => p[2] * c - p[0] * s;
    for (let i = 0; i < n; i++) { assert.ok(Math.abs(deep(at[i]) - deep(to[i])) < 1e-9); for (let j = i + 1; j < n; j++) assert.ok(Math.hypot((side(to[i]) - side(to[j])) / 0.3, (to[i][1] - to[j][1]) / 0.17) > 0.95, `${n} ${i} ${j}`); }
  }
  assert.ok(apart([[1, 1, 1], [1, 1, 1], [1, 1, 1]]).flat().every(Number.isFinite));
});
