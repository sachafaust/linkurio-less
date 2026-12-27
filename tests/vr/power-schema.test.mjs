// The powers in the data schema: their words, how a schema grows, its ball, and the groups that come to the hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canUse, hops, inRoom, nearOf, POWERS } from '../../static/vr/powers.js';
import { globeOf, groupsOf, growByCount, growByLinks, grownTo, hasModules, terms } from '../../static/vr/powers/_schema.js';
import { readLayer } from '../../static/vr/powers/lens.js';
import { kinds } from '../../static/vr/powers/hole.js';

test('all seven work in both rooms, and speak of types and links in the schema', () => {
  for (const p of POWERS) { assert.ok(canUse(p, 'graph') && canUse(p, 'model'), p.name); assert.equal(inRoom(p, 'graph'), p); const s = inRoom(p, 'model'); assert.ok(p.schema?.line && p.schema.how, p.name); for (const t of [s.line, ...Object.values(s.how)]) assert.ok(!/\bnodes?\b|canvas|graph/i.test(t), `${p.name}: ${t}`); }
  assert.equal(inRoom(POWERS.find(p => p.name === 'time'), 'model').label, 'Growth ring');
});
test('the words say when less than the whole schema is counted', () => {
  const kit = (types, room = 'model') => ({ S: { room, G: { nodes: Array(3) } }, app: { data: { datamodel: { full: { types } } } } }); assert.equal(terms(kit(3)).at, 'in the schema'); assert.equal(terms(kit(9)).at, 'on show'); assert.equal(terms(kit(3, 'graph')).one, 'node');
});

const G = { nodes: ['A', 'B', 'C', 'D', 'E'].map((category, i) => ({ id: `model:${category}`, category, area: i < 3 ? 'aws' : 'gcp', count: [1200, 40, 0, null, 7][i], degree: 1 })), hidden: new Uint8Array(5), grey: null, curveHidden: new Uint8Array(3), curves: [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 3, b: 3 }] };
test('it grows link by link, and what no link leads to comes last and is said', () => {
  const T = growByLinks(hops(nearOf(G), [0]), 'A'); assert.deepEqual([...T.of], [0, 1, 2, 3, 3]); assert.deepEqual(T.gain, [1, 1, 1, 2]); assert.equal(T.none, 2); assert.deepEqual(T.names[1], ['1 step', 'from A']); assert.deepEqual(T.names[3], ['And the rest', 'no way from A']);
  const g = grownTo(G, T, 1); assert.deepEqual([[...g.ghost], [...g.cut], g.n, g.of], [[0, 0, 1, 1, 1], [0, 1, 1], 2, 5]); assert.equal(grownTo(G, T, 3).n, 5);
});
test('it grows by the numbers of your data, and never where nobody counted', () => {
  const T = growByCount(G.nodes.map(n => n.count)); assert.deepEqual([...T.of], [0, 1, 3, 4, 2]); assert.deepEqual(T.names.map(n => n[0]), ['1,000 or more', '10 or more', '1 or more', 'And the rest', 'Not counted']); assert.equal(T.gain.reduce((a, b) => a + b), 5);
  assert.equal(growByCount([null, null]), null); assert.equal(growByCount([0, null]), null);
});
test('the wall becomes a ball: all on its surface, none on top of another, left stays left', () => {
  const rest = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 20; j++) { const a = (i / 39 - 0.5) * 4, y = (j / 19 - 0.5) * 1.2; rest.push(Math.sin(a) * Math.cos(y) * 2, Math.sin(y) * 2, -Math.cos(a) * Math.cos(y) * 2); }
  const p = globeOf(Float32Array.from(rest), 2), n = p.length / 3, at = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; let least = 9; for (let i = 0; i < n; i++) { assert.ok(Math.abs(Math.hypot(...at(i)) - 2) < 1e-4); for (let j = 0; j < i; j++) { const a = at(i), b = at(j); least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); } } assert.ok(least > 0.03, String(least));
  assert.ok(p[17 * 20 * 3] < 0 && p[22 * 20 * 3] > 0 && p[20 * 20 * 3 + 2] > 0, 'its front is the middle of the wall');
});
test('modules and families, and the layers of the frame', () => {
  const kit = { S: { G }, style: { familyOf: c => (c === 'A' || c === 'D' ? 'compute' : null), families: () => [{ id: 'compute', label: 'Compute' }] }, app: { data: { datamodel: { known: { areas: [{ id: 'aws', label: 'AWS' }, { id: 'gcp', label: 'Google Cloud' }] } } } } }, by = groupsOf(kit, 'module'), fam = groupsOf(kit, 'family');
  assert.ok(hasModules(kit)); assert.deepEqual(kinds(G, by.key), [['aws', 3], ['gcp', 2]]); assert.equal(by.label('gcp'), 'Google Cloud'); assert.deepEqual(kinds(G, fam.key), [['-', 3], ['compute', 2]]); assert.equal(fam.label('-'), 'no family');
  assert.deepEqual([...readLayer('data', G).of], [3, 1, -1, -1, 0]); const m = readLayer('module', G, { groups: by }); assert.deepEqual([[...m.of], m.keys.map(k => k.label)], [[0, 0, 0, 1, 1], ['AWS', 'Google Cloud']]);
});
