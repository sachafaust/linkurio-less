// The data schema as a place: which categories come in, where they stand on the wall, and what a part of it holds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { WALL, around, districts, docOf, fullOf, idOf, isWhole, linksOf, onWall, only, partsOf, productsOf, readModel, shownLines, sizeOf, wallOf } from '../../static/vr/schema.js';

const many = (word, n) => Array.from({ length: n }, (_, i) => `${word}Thing${i}`), cats = names => Object.fromEntries(names.map((c, i) => [c, { count: i * 7, labels: [c], props: { id: 'STRING' } }]));
const NAMES = [...many('AWS', 60), ...many('GCP', 25), ...many('GitHub', 9), 'OpenAIUser', 'OpenAIProject', 'OpenAIApiKey', 'OpenAIOrganization', 'Lonely'];
const LINKS = [...Array.from({ length: 50 }, (_, i) => ({ source: `AWSThing${i}`, type: 'T', target: `AWSThing${(i * 7 + 1) % 60}` })), { source: 'AWSThing0', type: 'TRUSTS', target: 'GCPThing0' }, { source: 'AWSThing0', type: 'TRUSTS', target: 'GCPThing0' }, { source: 'GCPThing0', type: 'PART_OF', target: 'GCPThing0' }, { source: 'AWSThing0', type: 'T', target: 'gone' }];
const SCHEMA = { categories: cats(NAMES), links: LINKS };
const wall = model => { const g = wallOf(model, () => null); let r; while (!(r = g.next()).done); return r.value; };

test('a model keeps each link once, a link to itself on its category, and none to a category that is not there', () => {
  const m = readModel(SCHEMA); assert.equal(m.nodes.size, NAMES.length); assert.equal(m.left, 0); assert.equal(m.links.filter(l => l.type === 'TRUSTS').length, 1);
  assert.deepEqual(m.nodes.get(idOf('GCPThing0')).loops, ['PART_OF']); assert.ok(m.links.every(l => l.source !== l.target && m.nodes.has(l.source) && m.nodes.has(l.target)));
  assert.ok(m.near.get(idOf('AWSThing0')).has(idOf('GCPThing0'))); assert.equal(m.near.get(idOf('Lonely')).size, 0); assert.equal(linksOf(m, idOf('GCPThing0')).length, 1);
});
test('nothing is a problem for an empty or a broken answer', () => { for (const s of [null, {}, { categories: {} }, { categories: { __proto__: null }, links: [{ source: 'toString', type: 'T', target: 'toString' }] }]) { const m = readModel(s); assert.equal(m.nodes.size, 0); assert.equal(m.links.length, 0); assert.equal(wall(m).pos.size, 0); } });
test('a large model keeps the busiest, and the one that was asked for with what it links to', () => {
  const m = readModel(SCHEMA, { nodes: 20, edges: 10 }); assert.equal(m.nodes.size, 20); assert.equal(m.left, NAMES.length - 20); const few = readModel(SCHEMA, { nodes: 20, edges: 5 }); assert.ok(few.links.length > 5); assert.equal(docOf(few, null, null, {}).raw.size, 5); assert.ok(!m.nodes.has(idOf('Lonely')));
  assert.ok(readModel(SCHEMA, { nodes: 20, edges: 10 }, ['Lonely']).nodes.has(idOf('Lonely'))); const g = readModel(SCHEMA, { nodes: 20, edges: 1500 }, ['GCPThing0']); assert.ok(g.nodes.has(idOf('GCPThing0')) && g.nodes.has(idOf('AWSThing0')));
});
test('inside one product the parts give the groups, by their full name', () => {
  const p = partsOf(['AWSS3Acl', 'AWSS3Bucket', 'AWSS3Notification', 'AWSS3PolicyStatement', 'AWSSageMakerModel', 'AWSSageMakerDomain', 'AWSSageMakerSpace', 'AWSSageMakerTrainingJob', 'AWSRole', 'AccountAccessKey']);
  assert.equal(p.get('AWSS3Bucket'), 'S3'); assert.equal(p.get('AWSSageMakerModel'), 'SageMaker'); assert.equal(p.has('AWSRole'), false); assert.equal(partsOf([]).size, 0);
});
test('one product of the whole schema; what the data has none of is marked', () => {
  const s = { categories: { A: { count: 0, labels: ['A'], props: {}, area: 'x' }, B: { count: 2, labels: ['B'], props: {}, area: 'x' }, C: { count: 1, labels: ['C'], props: {}, area: 'y' } }, links: [{ source: 'A', type: 'T', target: 'B' }, { source: 'A', type: 'T', target: 'C' }] };
  const m = readModel(only(s, 'x')); assert.deepEqual([...m.nodes.values()].map(n => [n.category, n.absent]), [['A', true], ['B', false]]); assert.equal(m.links.length, 1); assert.equal(readModel({ categories: { Z: { count: 0, labels: ['Z'], props: {} } } }).nodes.get(idOf('Z')).absent, false);
});
test('names give the product; OpenAI is one word, and a few alike are not a product', () => { const p = productsOf(NAMES); assert.equal(p.get('AWSThing3'), 'AWS'); assert.equal(p.get('GitHubThing1'), 'GitHub'); assert.equal(p.get('OpenAIUser'), 'OpenAI'); assert.ok(!p.has('Lonely')); assert.equal(productsOf(['DuoUser', 'DuoGroup']).size, 0); });
test('districts fill the wall and never overlap', () => {
  const list = [148, 71, 39, 36, 27, 11, 8, 8, 4, 4].map((n, i) => ({ id: 'd' + i, n })), b = [...districts(list).values()]; assert.equal(b.length, list.length); assert.ok(Math.abs(b.reduce((a, r) => a + r.w * r.h, 0) - WALL.wide * (WALL.high - WALL.low)) < 1e-6);
  for (const p of b) { assert.ok(p.x >= -WALL.wide / 2 - 1e-6 && p.x + p.w <= WALL.wide / 2 + 1e-6 && p.y >= WALL.low - 1e-6 && p.y + p.h <= WALL.high + 1e-6); for (const q of b) if (p !== q) assert.ok(p.x + p.w <= q.x + 1e-6 || q.x + q.w <= p.x + 1e-6 || p.y + p.h <= q.y + 1e-6 || q.y + q.h <= p.y + 1e-6); }
  assert.equal(districts([]).size, 0);
});
test('every category stands on the wall, inside its district, clear of the next, the same each time', () => {
  const m = readModel(SCHEMA), a = wall(m), b = wall(m); assert.deepEqual([...a.pos], [...b.pos]); assert.equal(a.pos.size, NAMES.length); const at = [...a.pos.values()];
  for (const p of at) assert.ok(Math.abs(Math.hypot(...p) - WALL.radius) < 1e-6, String(p)); let least = Infinity; for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1], at[i][2] - at[j][2])); assert.ok(least > 0.06, String(least));
  const aws = a.districts.find(d => d.label === 'AWS'); assert.equal(aws.count, 60); for (let i = 0; i < 60; i++) { const [x, y, z] = a.pos.get(idOf(`AWSThing${i}`)), az = Math.atan2(x, -z) * 180 / Math.PI, el = Math.asin(y / WALL.radius) * 180 / Math.PI; assert.ok(az >= aws.x && az <= aws.x + aws.w && el >= aws.y && el <= aws.y + aws.h - 1, `${az} ${el}`); }
  assert.ok(a.districts.some(d => d.label === 'Other')); assert.deepEqual(onWall(0, 0).map(v => v + 0), [0, 0, -WALL.radius]);
});
test('a part of the model is a document of its own', () => {
  const m = readModel(SCHEMA), ids = around(m, [idOf('GCPThing0')]), d = docOf(m, ids, null, { name: 'radial', root: idOf('GCPThing0') }); assert.deepEqual([...d.nodes.keys()].sort(), [idOf('AWSThing0'), idOf('GCPThing0')]); assert.equal(d.raw.size, 2, 'the link between them, and the one from GCPThing0 to itself'); assert.equal(d.layout.root, idOf('GCPThing0')); assert.ok(!isWhole(d, m)); assert.ok(isWhole(docOf(m, null, null, { name: 'wall' }), m));
  assert.ok(sizeOf({ count: null }) < sizeOf({ count: 1000 })); assert.ok(sizeOf({ count: 1e12 }) <= 1.7 + 1e-9);
});
test('with more links than can be drawn, each category keeps one, the asked one keeps all, and cards name every link', () => {
  const names = Array.from({ length: 200 }, (_, i) => 'C' + String(i).padStart(3, '0')), links = names.flatMap((c, i) => [1, 2, 3, 4, 5].map(k => ({ source: c, type: 'T' + k, target: names[(i + k) % 200] }))), m = readModel({ categories: cats(names), links }, { nodes: 600, edges: 300 }, ['C199']), d = docOf(m, null, null, {});
  assert.equal(d.raw.size, 300); const on = new Set([...d.raw.values()].flatMap(l => [l.source, l.target])); assert.equal(on.size, 200); assert.equal(linksOf(m, idOf('C199')).length, 10); assert.equal([...d.raw.values()].filter(l => l.source === idOf('C199') || l.target === idOf('C199')).length, 10);
});
test('no step of the layout holds a frame up, also with every category in one district', () => {
  const names = many('AWS', 600), m = readModel({ categories: cats(names), links: [] }), g = wallOf(m, () => null); const took = []; for (;;) { const t = performance.now(), r = g.next(); took.push(performance.now() - t); if (r.done) break; } took.sort((a, b) => a - b); assert.ok(took.length > 100, String(took.length)); const most = took[Math.floor(took.length * 0.95)]; assert.ok(most < 12, String(most)); // not the longest: another program can hold any one up
});
test('what stands in front of the wall keeps its direction while the wall goes away, and the way back is exact', async () => {
  const { bend, WALL } = await import('../../static/vr/schema.js'); const az = p => Math.atan2(p[0], -p[2]) * 180 / Math.PI;
  for (const out of [1.5, 2.8, 3.92]) for (const r of [0.6, 0.9, 1.4, 1.9, WALL.radius]) for (const a of [-40, 10, 40]) { const p = [Math.sin(a * Math.PI / 180) * r, 0.1, -Math.cos(a * Math.PI / 180) * r], q = bend([...p], 0, out), b = bend([...q], 0, out, true); assert.ok(Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]) < 1e-3, `${out} ${r} ${a}: ${b} for ${p}`); if (r < 1) assert.ok(Math.abs(az(q) - az(p)) < 7, `${az(p)} to ${az(q)}`); }
});

test('the shelves of Layers stand one above the other with a gap, each with room for its nodes and a board for its name', async () => {
  const { boardAt, narrow, onWall, SHELF, shelfAt, tiersOf } = await import('../../static/vr/schema.js');
  for (const sizes of [[22, 30, 33, 144, 4, 24, 15], [143, 705, 54, 33, 30, 22, 74, 28, 17], [1, 1]]) {
    let i = 0; const floors = sizes.map((m, k) => ({ name: 'F' + k, color: '#888888', of: Array.from({ length: m }, () => i++) })), at = Float32Array.from({ length: i * 3 }, (_, q) => Math.sin(q * 7.3)), r = tiersOf(at, floors); let last = 91;
    assert.equal(r.bands.length, sizes.length); r.bands.forEach((b, k) => { assert.ok(b.y + b.h < last - 1.5, 'no gap'); last = b.y; assert.ok(b.head >= 3 && Math.abs(b.base - b.y - b.head) < 1e-6); for (const out of [1, 2.8]) { const p = onWall(b.x / 2 * narrow(out), (b.y + b.head / 2) * Math.sqrt(narrow(out)), 1); assert.equal(boardAt(r.bands, p, out), k); } assert.equal(b.count, sizes[k]); for (const j of floors[k].of) { const [x, y, z] = r.at.subarray(j * 3, j * 3 + 3), d = Math.hypot(x, y, z), el = Math.asin(y / d) * 180 / Math.PI; assert.ok(d >= SHELF.front - 1e-4 && d < SHELF.front + SHELF.lean && el > b.base + 1 && el < b.y + b.h, `${k}: ${el} in ${b.y} + ${b.h}`); assert.equal(shelfAt(r.bands, r.at, j * 3), k); } });
    assert.ok(last > -32 && r.bands[0].y + r.bands[0].h < 58, 'too high or too low');
  }
  const r = tiersOf(new Float32Array(600 * 3).map((_, q) => Math.sin(q * 7.3)), [{ name: 'Other', color: '#888888', of: Array.from({ length: 500 }, (_, i) => i) }, { name: 'A', color: '#888888', of: Array.from({ length: 100 }, (_, i) => 500 + i) }]); assert.equal(r.bands.at(-1).id, 'Other', 'what has no family comes last'); assert.ok(r.bands[1].h < r.bands[0].h * 3, 'and does not swamp the rest'); assert.equal(shelfAt(r.bands, [0, 0, -0.8]), -1, 'what was pulled out stands on none');
});
test('no two shelves have nearly the same color', async () => {
  const { SHELF_COLOR } = await import('../../static/vr/schema.js'), { readFileSync } = await import('node:fs'), { families } = JSON.parse(readFileSync(new URL('../../data/cartography_styles.json', import.meta.url))), rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const all = [...families.map(f => [f.id, rgb(SHELF_COLOR[f.id] || f.color)]), ['other', rgb('#8a8f98')]]; all.forEach(([a, x], i) => all.slice(i + 1).forEach(([b, y]) => assert.ok(Math.hypot(...x.map((v, q) => v - y[q])) > 60, `${a} and ${b}`)));
});
test('the shelves unfold one after the other, from the bottom up, and all of them soon', async () => {
  const { unfolded, unfolding } = await import('../../static/vr/schema.js');
  for (const K of [1, 3, 9, 16]) { for (let k = 0; k < K; k++) { assert.equal(unfolding(k, K, 0), 0); assert.ok(unfolding(k, K, 1.4) > 0.999); if (k) assert.ok(unfolding(k, K, 0.3) >= unfolding(k - 1, K, 0.3)); } assert.ok(!unfolded(K, 0.3) && unfolded(K, 1.4)); }
});

for (const id of ['wiz', 'cartography']) test(`every type and every link of data/schemas/${id}.json comes into the room, also a link from a type to itself`, () => {
  const file = JSON.parse(readFileSync(new URL(`../../data/schemas/${id}.json`, import.meta.url), 'utf8')), schema = { categories: Object.fromEntries(Object.entries(file.types).map(([c, v]) => [c, { count: null, labels: [c], props: {}, area: v.area }])), links: file.links.map(([source, type, target]) => ({ source, type, target })) };
  const m = readModel(schema, { nodes: 4000, edges: 8000 }), d = docOf(m, null, null, { name: 'wall' }), all = fullOf(schema), key = l => JSON.stringify([l.source.replace('model:', ''), l.type, l.target.replace('model:', '')]);
  assert.deepEqual([...d.nodes.values()].map(n => n.category).sort(), Object.keys(file.types).sort()); assert.deepEqual([...d.raw.values()].map(key).sort(), file.links.map(l => JSON.stringify(l)).sort());
  assert.deepEqual([all.types, all.links, all.loose], [d.nodes.size, d.raw.size, 0]); assert.ok(m.selfs.length > 20); assert.deepEqual([...m.nodes.values()].filter(n => n.lone).map(n => n.category).sort(), all.lone); if (id === 'wiz') assert.equal(all.lone.length, 70);
});
test('what is on show is told in words, and a link that cannot be drawn is counted', () => {
  assert.deepEqual(shownLines({ nodes: 272, links: 1650 }, { types: 272, links: 1650 }), ['All 272 types', 'All 1,650 links']); assert.deepEqual(shownLines({ nodes: 41, links: 96 }, { types: 1106, links: 2957 }), ['41 of 1,106 types', '96 of 2,957 links']);
  const f = fullOf(SCHEMA); assert.equal(f.loose, 1); assert.ok(f.lone.includes('Lonely')); assert.equal(f.types, NAMES.length); assert.deepEqual(fullOf(null), { types: 0, links: 0, lone: [], loose: 0 });
});
