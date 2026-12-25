// The pure parts behind the panels of tests/run_vr_desk_tests.py: ages and connection lines, the data model map, picture sizes, query fields.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ageText, buildText, cacheItem, cacheLine, cacheText, chipText, connectionText, countText, wholeGraph } from '../../static/vr/panels/_server.js';
import { layoutMap, nearest, wholeView } from '../../static/vr/panels/_map.js';
import { MOST, MOST_PIXELS, sizeOf } from '../../static/vr/panels/_picture.js';
import { matches, parseTags, parseVariables } from '../../static/vr/panels/queries.js';

const run = schema => { const g = layoutMap(schema); let r; while (!(r = g.next()).done); return r.value; };

test('ages and build times read as on the 2D page', () => {
  assert.deepEqual([5, 89, 90, 3600, 90000, 200000].map(ageText), ['5 s', '89 s', '2 min', '60 min', '25 h', '2 d']);
  assert.deepEqual([null, 0.04, 1.62, 12.4].map(buildText), ['?', '<0.1', '1.6', '12']);
});
test('the cache line counts on from the answer, in half minutes', () => {
  const cache = { at: 0, view: { primary: 'schema', model: 'model', items: [{ what: 'schema', label: 'Neo4j data model', cached: true, age: 10, build_seconds: 1.6, on_disk: true, enabled: true }] } }, item = cacheItem(cache);
  assert.equal(cacheItem(cache, 'model'), null); assert.equal(cacheLine(cache, item, 5000), 'Neo4j data model cached just now (built in 1.6 s)'); assert.equal(chipText(cache, item, 25000), 'Neo4j data model · 30 s');
  assert.match(cacheText(cache, { ...item, on_disk: false, note: 'not saved: disk full' }, 0), /Kept in memory only, so each restart reads it again: disk full\./);
  assert.match(cacheText(cache, { ...item, error: 'boom' }, 0), /Last rebuild failed: boom$/); assert.equal(cacheLine(cache, { label: 'X', cached: false }), 'X not cached yet');
});
test('connection lines name no source when there is none', () => {
  assert.match(connectionText({ source: { kind: 'none' } }), /^No data connection/); assert.equal(connectionText({ source: { kind: 'neo4j' }, server: 'S', database: 'd', nodes: 1200, edges: 3 }), 'S · d · 1,200 nodes · 3 edges · read-only');
  assert.equal(countText({ nodes: 5, nodes_floor: true, edges: null }), 'at least 5 nodes'); assert.equal(wholeGraph({ nodes: 2, edges: 1 }), '2 nodes and 1 edges'); assert.match(wholeGraph(null), /stay on the source/);
});
test('the map is the same each time, holds every category, and keeps them apart', () => {
  const categories = Object.fromEntries(Array.from({ length: 120 }, (_, i) => ['C' + i, { count: i, props: {} }])), links = Array.from({ length: 90 }, (_, i) => ({ source: 'C' + i, type: 'T', target: 'C' + (i * 7 + 1) % 95 })).concat({ source: 'C1', type: 'T', target: 'gone' }, { source: 'C2', type: 'SELF', target: 'C2' });
  const a = run({ categories, links }), b = run({ categories, links }); assert.deepEqual([...a.x], [...b.x]); assert.equal(a.names.length, 120); assert.ok(a.links.every(l => l.a !== l.b));
  let least = Infinity; for (let i = 0; i < 120; i++) { assert.ok(a.x[i] >= a.box[0] && a.x[i] <= a.box[2] && a.y[i] >= a.box[1] && a.y[i] <= a.box[3], 'inside its box'); for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(a.x[i] - a.x[j], a.y[i] - a.y[j])); } assert.ok(least > 0.5, String(least));
  const v = wholeView(a, 1000, 800), k = 17; assert.equal(nearest(a, v, 1000, 800, (a.x[k] - v.x) * v.k + 500, (a.y[k] - v.y) * v.k + 400, 10), k); assert.equal(nearest(a, v, 1000, 800, -500, -500, 10), -1);
  assert.deepEqual(run({ categories: {}, links: [] }).names, []);
});
test('a picture never passes 8,000 pixels a side or what a headset can hold', () => {
  assert.deepEqual(sizeOf({ w: 1000, h: 500 }, 2), { k: 2, w: 2000, h: 1000 }); for (const s of [{ w: 9000, h: 100 }, { w: 6000, h: 6000 }, { w: 100, h: 30000 }]) { const r = sizeOf(s, 3); assert.ok(r.w <= MOST && r.h <= MOST && r.w * r.h <= MOST_PIXELS * 1.01, JSON.stringify(r)); }
});
test('query search, tags and variables', () => {
  const q = { name: 'Public buckets', description: 'S3', tags: ['aws'] }; assert.ok(matches(q, 'aws PUBLIC')); assert.ok(matches(q, '')); assert.ok(!matches(q, 'aws azure')); assert.deepEqual(parseTags(' a, ,b '), ['a', 'b']);
  assert.deepEqual(parseVariables(''), {}); assert.throws(() => parseVariables('[1]'), /must be a JSON object/); assert.throws(() => parseVariables('{'), /not JSON/);
});
