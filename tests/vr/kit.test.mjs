// The widgets of static/vr/panels/_kit.js, the bars and the example panel, laid out without a canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { List, U, bareHost, dry, gate, sameOps, twoLines } from '../../static/vr/panels/_kit.js';
import { createSample } from '../../static/vr/panels/_sample.js';
import FRAME, { statusChips } from '../../static/vr/panels/_frame.js';
import example from '../../static/vr/panels/_example.js';
import gallery from '../../static/vr/panels/_gallery.js';

const list = (w = 24, h = 40) => new List(bareHost(), w, h), zone = (l, id) => l.zones.find(z => z.id === id), bar = name => FRAME.find(d => d.name === name);

test('two layouts of the same model compare equal, a change does not', () => {
  const s = createSample(), a = dry(example, s.model()), b = dry(example, s.model()); assert.ok(sameOps(a.l.ops, b.l.ops) && sameOps(a.l.body.ops, b.l.body.ops));
  assert.ok(!sameOps(a.l.body.ops, dry(example, s.model(), { state: { tab: 'edges', open: new Set(), order: 'name' } }).l.body.ops));
});
test('rows: the control at the end wins over the row, and every control is at least 3 degrees high', () => {
  const l = list(); let hit = null; l.row({ id: 'a', label: 'Name', right: '12', do: () => { hit = 'row'; }, end: [{ id: 's', switch: true, do: () => { hit = 'switch'; } }] });
  const s = zone(l, 's'), a = zone(l, 'a'); assert.ok(l.zones.indexOf(s) < l.zones.indexOf(a)); assert.ok(a.x + a.w <= s.x + 1, 'the row ends where its controls begin'); s.do(); assert.equal(hit, 'switch');
  const sample = createSample();
  for (const d of [...FRAME, example, gallery]) for (const tab of d === gallery ? ['rows', 'input', 'grid', 'table'] : [undefined]) { const h = {}; if (tab) h.state = { ...gallery.state(), tab }; const r = dry(d, sample.model(), h); for (const z of r.zones) if (!z.move) assert.ok(z.h >= 3 * U - 2, `${d.name}: ${z.id} is ${(z.h / U).toFixed(2)} high`); }
});
test('no control lies outside its panel, and two controls with one id stay apart', () => {
  const s = createSample({ select: 'many' }); for (const d of [...FRAME, example, gallery]) { const r = dry(d, s.model()); for (const z of r.l.zones) assert.ok(z.x >= -1 && z.y >= -1 && z.x + z.w <= r.l.pw * U + 2 && z.y + z.h <= r.l.ph * U + 2, `${d.name}: ${z.id}`); assert.equal(new Set(r.zones.map(z => z.id)).size, r.zones.length); }
});
test('P-52 the histogram gives null at the edge of the data, keeps a typed number exactly, and steps by a bin', () => {
  const l = list(), got = []; l.range('r', { bins: new Array(16).fill(1), min: 0, max: 160, lo: null, hi: 100, pick: r => got.push(r) }); const lo = zone(l, 'r/lo');
  lo.slide.move(0.25, 'move'); assert.equal(got.length, 0, 'nothing while it moves'); lo.slide.move(0.25, 'end'); assert.deepEqual(got.pop(), { min: 40, max: 100 });
  zone(l, 'r/hi').slide.move(1, 'end'); assert.deepEqual(got.pop(), { min: null, max: null }); lo.slide.nudge(1); assert.deepEqual(got.pop(), { min: 10, max: 100 });
  lo.slide.move(0.9, 'end'); assert.deepEqual(got.pop(), { min: 100, max: 100 }, 'the handles do not pass each other'); lo.slide.move(0.5, 'move'); lo.slide.move(0.5, 'cancel'); assert.equal(got.length, 0); assert.equal(l.state['~r'], undefined);
});
test('P-52 a typed number between two bins comes out as it was typed', () => {
  const infos = new Map(), host = bareHost(), was = host.field; host.field = (id, o) => { infos.set(id, o); return was(id, o); }; const l = new List(host, 24, 40), got = []; l.range('r', { bins: [1, 2], min: 0, max: 160, pick: r => { got.push(r); } });
  infos.get('r/min').commit('13.37'); infos.get('r/max').commit('900'); infos.get('r/min').commit('x'); infos.get('r/min').commit(''); assert.deepEqual(got, [{ min: 13.37, max: null }, { min: null, max: 900 }]);
});
test('slider and stepper keep to their limits and say nothing when nothing changes', () => {
  const l = list(), got = []; l.slider('s', { min: 1, max: 3, step: 0.5, value: 2, pick: v => { got.push(v); } }); const s = zone(l, 's').slide; s.move(0.9, 'end'); s.move(0.5, 'end'); s.nudge(9); assert.deepEqual(got.splice(0), [3, 3]);
  l.stepper('n', { label: 'Limit', value: 5, min: 5, max: 50, step: 5, pick: v => { got.push(v); } }); assert.ok(zone(l, 'n/-').off); zone(l, 'n/+').do({ repeated: 0 }); zone(l, 'n/+').do({ repeated: 12 }); assert.deepEqual(got, [10, 50]);
});
test('a stepper makes room for its unit', () => { const w = unit => { const l = list(28); l.stepper('n', { label: 'Limit to', value: 7, unit, pick() {} }); return zone(l, 'n/+').x - zone(l, 'n/-').x; }; assert.ok(w('neighbors') > w('') + 2 * U); });
test('P-85 tables: numbers sort as numbers, search narrows, the pager reaches row 11, the stick pages the columns', () => {
  const rows = Array.from({ length: 23 }, (_, i) => ({ id: 'n' + i, cells: { id: i, size: (i * 7) % 23, a: 'x' + i, b: '', c: '', d: '' } })), columns = ['id', 'size', 'a', 'b', 'c', 'd'].map(key => ({ key, label: key })), host = bareHost(), pressed = [];
  const run = (q = '') => { const l = new List(host, 30, 60); l.table('t', { columns, rows, q, press: (r, e) => pressed.push([r.id, e.count]) }); return l; }, ids = l => l.zones.filter(z => z.id.startsWith('t/row/')).map(z => z.id.slice(6));
  let l = run(); assert.equal(ids(l).length, 10); zone(l, 't/>').do(); assert.equal(ids(run())[0], 'n10'); zone(run(), 't/col/size').do(); host.state.t.page = 0; l = run(); assert.deepEqual(ids(l).slice(0, 3).map(id => rows[+id.slice(1)].cells.size), [0, 1, 2]); zone(l, 't/col/size').do(); assert.equal(rows[+ids(run())[0].slice(1)].cells.size, 22);
  assert.deepEqual(ids(run('x22')), ['n22']); l = run('nothing'); assert.equal(ids(l).length, 0); run().sideways[0].do(1); assert.ok(host.state.t.from > 0); l = run(); l.zones.find(z => z.id.startsWith('t/row/')).do({ count: 2 }); assert.equal(pressed[0][1], 2);
});
test('a list of 5,000 rows lays out only what is near the window', () => {
  const l = new List(bareHost(), 24, 40, { pad: 0, inside: true, view: { top: 300, bottom: 400 } }), n = []; l.list(Array.from({ length: 5000 }, (_, i) => i), 3.2, i => n.push(i)); assert.ok(n.length < 40 && n[0] === 93 && l.virtual); assert.equal(Math.round(l.y), 16000);
});
test('a name breaks where a word begins', () => {
  const w = 'AWSEC2SecurityGroup'; assert.deepEqual(twoLines(w, 13 * 42 * 0.46, 42), ['AWSEC2', 'SecurityGroup']); assert.deepEqual(twoLines('MEMBER_OF_EC2_SECURITY_GROUP', 18 * 42 * 0.46, 42), ['MEMBER_OF_EC2_', 'SECURITY_GROUP']);
});
test('the capability flag turns into a reason', () => { const m = createSample().model(); assert.match(gate(m, 'saveQuery'), /Mac/); assert.equal(gate(createSample({ open: ['saveQuery'] }).model(), 'saveQuery'), null); assert.match(gate({}, 'x'), /only read/); });

test('P-115 the tooltips of the bars are the titles of index.html', async () => {
  const { readFileSync } = await import('node:fs'), html = readFileSync(new URL('../../static/index.html', import.meta.url), 'utf8'), titles = new Set([...html.matchAll(/title="([^"]+)"/g)].map(m => m[1].replace(/ \([^)]*\)$/, ''))), s = createSample({ state: { prefs: { selPanel: 'closed' } } });
  for (const name of ['top', 'toolbar', 'zoom']) for (const z of dry(bar(name), s.model()).zones) if (z.tip && !['back', 'model', 'source', 'shot', 'peel', 'powers'].includes(z.id) && !['Fit', 'Search'].includes(z.tip)) assert.ok(titles.has(z.tip), `${name}: "${z.tip}"`);
});
test('P-117 a source without Cypher has no Cypher button', () => { assert.ok(dry(bar('top'), createSample().model()).zones.some(z => z.id === 'cypher')); assert.ok(!dry(bar('top'), createSample({ state: { source: { id: 'w', kind: 'graphql', label: 'Wiz' } } }).model()).zones.some(z => z.id === 'cypher')); });
test('P-53 the toolbar shows a dot only while a filter is active', async () => { const s = createSample(), n = () => dry(bar('toolbar'), s.model()).l.ops.length, before = n(); await s.run({ cmd: 'filter.category', args: { name: 'AWSRole', shown: false } }); assert.equal(n(), before + 1); await s.run({ cmd: 'filter.reset' }); assert.equal(n(), before); });
test('P-126 the save chip saves first and then toggles', () => { const chip = view => statusChips(createSample({ state: { view } }).model())[0]; assert.deepEqual([chip({ saved: false }).text, chip({ saved: false }).do.cmd], ['Not saved', 'view.save']); assert.deepEqual([chip({ saved: true, autosave: true }).text, chip({ saved: true, autosave: true }).do.cmd], ['Auto save ON', 'view.autosave']); assert.equal(chip({ saved: true, autosave: false }).text, 'Auto save OFF'); });
test('P-93 the legend names the families on the canvas', () => { const s = createSample(), m = s.model(), r = dry(bar('legend'), m); for (const f of m.style.families(m.G)) assert.ok(r.texts.includes(f.label)); });
test('the example does what its rows say', async () => { const s = createSample(), r = dry(example, s.model()); await s.run(r.press('show/AWSRole')); assert.ok(s.history.doc.filters.cats.has('AWSRole')); assert.match(r.press('save').refused, /Mac/); r.press('cat/AWSEC2Instance'); assert.ok(r.again().zones.some(z => z.id.startsWith('range/AWSEC2Instance/'))); });
// Panel files of other people land in this folder too. What they all have to keep is checked here.
for (const file of readdirSync(new URL('../../static/vr/panels/', import.meta.url)).filter(f => /^[^_].*\.js$/.test(f))) test(`panels/${file} lays out for every selection, empty and full`, async () => {
  const mod = (await import(`../../static/vr/panels/${file}`)).default; for (const def of [mod].flat()) if (def?.layout) for (const select of ['node', 'edge', 'many', null]) for (const empty of [false, true]) { if (empty && select) continue; const m = createSample({ select, empty }).model(); if (def.show && !def.show(m)) continue; const r = dry(def, m); for (const z of r.zones) assert.ok(z.move || z.h >= 3 * U - 2, `${def.name}: ${z.id} is ${(z.h / U).toFixed(2)} degrees high`); }
});
