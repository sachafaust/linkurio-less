import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { MOST, firstCards, freeSpot, pack, suggest, tiesOf, unpack } from '../../static/vr/powers/board.js';

const node = (category, props = {}) => ({ kind: 'node', id: category + (props.id || ''), category, labels: [], props });
const graph = (nodes, links) => ({ nodes, curves: links.map(([a, b, type = 'LINK']) => ({ a, b, type })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length) });
const G = () => graph([node('AWSAccount'), node('AWSRole'), node('AWSLambda'), node('AWSS3Bucket'), node('AWSPolicy'), node('CVE', { severity: 'HIGH' })], [[0, 1, 'RESOURCE'], [0, 2, 'RESOURCE'], [0, 3, 'RESOURCE'], [1, 4], [2, 4], [2, 1], [4, 3], [5, 2]]);

test('suggests what is linked to the most cards, and never the account', () => {
  assert.deepEqual(suggest(G(), [1, 2]), { i: 4, links: 2 }); assert.equal(suggest(G(), []), null); const g = G(); g.hidden[4] = 1; assert.deepEqual(suggest(g, [1]), { i: 2, links: 1 }); assert.equal(suggest(graph([node('A'), node('B')], []), [0]), null);
});
test('starts with the selection, else with a finding, else with a way to data', () => {
  assert.deepEqual(firstCards(G(), [1, 3]).ids, [1, 3]); assert.deepEqual(new Set(firstCards(G(), [1]).ids), new Set([1, 2, 4])); assert.deepEqual(firstCards(G()).ids, [5, 2]); assert.match(firstCards(G()).why, /finding/);
  const g = graph([node('AWSEC2Instance', { exposed_internet: true }), node('AWSRole'), node('AWSS3Bucket')], [[0, 1], [1, 2]]); assert.deepEqual(firstCards(g).ids, [0, 1, 2]); assert.deepEqual(firstCards(graph([node('X')], [])).ids, [0]); assert.equal(firstCards(graph(Array.from({ length: 30 }, (_, i) => node('X', { id: i })), []), [...Array(30).keys()]).ids.length, MOST);
});
test('a string is there once for each pair', () => { const g = G(); g.curves.push({ a: 4, b: 1, type: 'TWICE' }); assert.deepEqual(tiesOf(g, [1, 4, 5]), [[0, 1]]); });
test('the board has a place for each card, apart from each other', () => {
  const cards = []; for (let k = 0; k < MOST; k++) { const p = freeSpot(cards); assert.ok(p, `card ${k}`); cards.push({ x: p[0], y: p[1] }); } assert.equal(freeSpot(cards), null);
  for (const a of cards) for (const b of cards) assert.ok(a === b || Math.abs(a.x - b.x) > 0.47 || Math.abs(a.y - b.y) > 0.177, 'two cards lie over each other');
});
test('what is kept comes back, and nothing else does', () => {
  const cards = [{ id: 'a', state: 'proven', x: 0.1, y: 0 }, { id: 'b', state: 'open', x: 0, y: 0.2 }], text = pack('neo4j', cards, [['a', 'b']]); assert.deepEqual(unpack(text, 'neo4j'), { cards, guesses: [['a', 'b']] }); assert.equal(unpack(text, 'wiz'), null, 'another source');
  for (const bad of [null, '', '{', '[]', '{"v":2}', '{"v":1,"source":"neo4j"}']) assert.equal(unpack(bad, 'neo4j'), null); assert.deepEqual(unpack(JSON.stringify({ v: 1, source: 's', cards: [{ id: 'a', state: 'x', x: 0, y: 0 }, null], guesses: [['a', 'b']] }), 's'), { cards: [], guesses: [] });
});
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([], []) } })); assert.equal(power.needs({ S: { G: G() } }), null); });
