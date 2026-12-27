// node --test tests/vr/store.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore, exportGraph, toCsv, graphFiles } from '../../static/vr/store.js';
import * as D from '../../static/vr/doc.js';

const quota = () => Object.assign(new Error('full'), { name: 'QuotaExceededError' });
/** Memory storage with a size limit in characters, as localStorage has. A write that does not fit changes nothing. */
function memory(limit = Infinity) {
  const m = new Map(), size = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0);
  return { m, writes: [], limit, get: k => m.has(k) ? m.get(k) : null, remove(k) { m.delete(k); },
    set(k, v) { if (size() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + v.length > this.limit) throw quota(); m.set(k, v); this.writes.push(k); }, size };
}
const BLOCKED = { get() { throw new Error('denied'); }, set() { throw new Error('denied'); }, remove() { throw new Error('denied'); } };
function setup(backend = memory()) {
  let ms = Date.UTC(2026, 0, 2, 3, 4, 5), n = 0; const timers = new Map(), out = [];
  const store = createStore({ backend, now: () => new Date(ms), setTimer: (fn, wait) => { timers.set(++n, { fn, at: ms + wait }); return n; }, clearTimer: id => timers.delete(id) });
  store.onWrite(e => out.push(e));
  return { store, backend, out, timers, tick(by) { ms += by; for (const [id, t] of [...timers]) if (t.at <= ms) { timers.delete(id); t.fn(); } } };
}
const BUDGET = { budget: { nodes: 1000, edges: 1000 }, source: 'neo4j' };
const N = (id, props = {}, category = 'AWSRole') => ({ id, labels: [category, 'X'], category, props, degree: 3 });
function graph(count = 4, pad = 0) {
  const nodes = Array.from({ length: count }, (_, i) => N('n' + i, { name: 'node ' + i, pad: 'x'.repeat(pad) }));
  const edges = nodes.slice(1).map((n, i) => ({ id: 'e' + i, type: 'RESOURCE', source: 'n0', target: n.id, props: {} }));
  return D.merge(D.emptyDoc(), { nodes, edges }, BUDGET).doc;
}
const CAMERA = { yaw: 0.5, pitch: -0.1, scale: 2, pos: [0, 0.1, -1] }, SOURCE = { id: 'neo4j', label: 'Neo4j' };
const state = doc => ({ doc, camera: CAMERA, source: SOURCE });

test('P-103 Save, New, Open restores nodes, positions, pins, filters, grouping, layout and camera', () => {
  const { store, tick } = setup();
  let doc = graph();
  doc = D.setPins(doc, ['n1'], true); doc = D.setPositions(doc, new Map([['n2', [1, 2, 3]]])); doc = D.setCategory(doc, 'Gone', false); doc = D.setValue(doc, 'AWSRole', 'name', 'a|b', false);
  doc = D.setEdgeGroup(doc, 'RESOURCE', true); doc = D.setRule(doc, { id: 'r1', title: 'T', prop: 'name', categories: ['AWSRole'] }); doc = D.setLayout(doc, { name: 'radial', root: 'n0' });
  const saved = store.save(state(doc), { title: ' My view ' });
  assert.equal(saved.ok, true); assert.match(saved.id, /^v\d+$/);
  assert.deepEqual(store.view, { id: saved.id, title: 'My view', saved: true, autosave: true });
  store.newView(); assert.deepEqual(store.view, { id: null, title: null, saved: false, autosave: true });
  const back = store.open(saved.id);
  assert.equal(back.ok, true); assert.equal(D.hash(back.doc), D.hash(doc)); assert.deepEqual(back.camera, CAMERA); assert.equal(back.meta.nodes, 4);
  tick(5); const copy = store.save(state(doc), { title: 'Copy', asNew: true });
  assert.notEqual(copy.id, saved.id); assert.deepEqual(store.views().map(v => v.title), ['Copy', 'My view']);
  assert.notEqual(store.save(state(doc), { asNew: true }).id, copy.id, 'two saves in one millisecond get two ids');
  assert.equal(store.save(state(doc)).id, store.view.id);
});
test('P-103 Delete; auto-save does not bring a deleted view back', () => {
  const { store, tick } = setup(); const { id } = store.save(state(graph()), { title: 'A' });
  store.touch(() => state(graph(5))); assert.equal(store.removeView(id).ok, true); tick(700);
  assert.deepEqual(store.views(), []); assert.equal(store.open(id).reason, 'missing'); assert.equal(store.removeView(id).reason, 'missing');
  assert.equal(store.view.saved, false); assert.equal(store.view.title, 'A');
});
test('P-105 an unknown or unreadable view gives a reason and changes nothing', () => {
  const { store, backend } = setup(); store.save(state(graph()), { title: 'A' }); const before = store.view;
  assert.deepEqual(store.open('v1'), { ok: false, reason: 'missing', message: 'Not found' });
  for (const [i, text] of ['{oops', 'null', '7', '{"doc":null}'].entries()) { backend.m.set('gx:vr:view:b' + i, text); assert.equal(store.open('b' + i).reason, 'broken', text); }
  assert.deepEqual(store.view, before);
  backend.m.set('gx:vr:views', '{oops'); assert.deepEqual(store.views(), []);
});
test('P-104 P-135 one write per burst, 700 ms after the last change', () => {
  const { store, backend, tick, out } = setup(); store.save(state(graph()), { title: 'A' }); backend.writes.length = 0;
  let asked = 0; for (let i = 0; i < 10; i++) { store.touch(() => { asked++; return state(graph(4 + i)); }); tick(100); }
  assert.equal(backend.writes.length, 0); tick(599); assert.equal(backend.writes.length, 0); tick(1);
  assert.deepEqual(backend.writes, ['gx:vr:view:' + store.view.id, 'gx:vr:views', 'gx:vr:draft']); assert.equal(asked, 1);
  assert.deepEqual(out.slice(-2).map(e => [e.what, e.result.ok]), [['view', true], ['draft', true]]);
  assert.equal(store.views()[0].nodes, 13);
});
test('P-126 auto-save off: only the draft is written', () => {
  const { store, backend, tick } = setup(); store.save(state(graph()), { title: 'A' }); store.setAutosave(false); backend.writes.length = 0;
  store.touch(() => state(graph(9))); tick(700); assert.deepEqual(backend.writes, ['gx:vr:draft']); assert.equal(store.views()[0].nodes, 4);
});
test('P-104 opening another view first writes the waiting changes of the old one', () => {
  const { store, tick } = setup(); const a = store.save(state(graph(2)), { title: 'A' }).id; const b = store.save(state(graph(3)), { title: 'B', asNew: true }).id;
  store.touch(() => state(graph(8))); assert.equal(store.open(a).ok, true); tick(5000);
  assert.equal(store.view.id, a); assert.equal(store.open(b).doc.nodes.size, 8); assert.equal(store.open(a).doc.nodes.size, 2);
});
test('P-104 a full store reports once until a write works again, and the old record stays whole', () => {
  const { store, backend, tick, out } = setup(); const { id } = store.save(state(graph(3)), { title: 'A' });
  const old = backend.m.get('gx:vr:view:' + id); backend.limit = backend.size() + 50;
  const big = graph(5, 500);
  for (let i = 0; i < 3; i++) { store.touch(() => state(big)); tick(700); }
  assert.deepEqual(out.filter(e => !e.result.ok).map(e => [e.what, e.result.reason]), [['view', 'full']]);
  assert.equal(backend.m.get('gx:vr:view:' + id), old); assert.equal(store.open(id).doc.nodes.size, 3); assert.equal(store.views()[0].nodes, 3);
  assert.equal(store.save(state(big), { asNew: true, title: 'B' }).reason, 'full'); assert.equal(store.view.title, 'A'); assert.equal(store.views().length, 1);
  assert.deepEqual([...backend.m.keys()].filter(k => k.includes('view:')), ['gx:vr:view:' + id]);
  backend.limit = Infinity; store.touch(() => state(big)); tick(700); assert.equal(store.open(id).doc.nodes.size, 5);
  backend.limit = backend.size(); store.touch(() => state(graph(9, 900))); tick(700); assert.equal(out.filter(e => e.what === 'view' && !e.result.ok).length, 2);
});
test('P-104 when the list does not fit, the new record is taken back', () => {
  const b = memory(), set = b.set; const { store } = setup(b); store.save(state(graph(2)), { title: 'A' }); store.dropDraft();
  b.set = function (k, v) { if (k === 'gx:vr:views') throw quota(); return set.call(this, k, v); };
  const before = new Map(b.m); assert.equal(store.save(state(graph(3)), { asNew: true }).reason, 'full'); assert.deepEqual(b.m, before);
  assert.equal(store.save(state(graph(3))).reason, 'full'); assert.deepEqual(b.m, before);
});
test('P-104 a view the user saves goes before the draft when both do not fit', () => {
  const { store, backend, tick, out } = setup(); const doc = graph(5, 400);
  store.touch(() => state(doc)); tick(700); backend.limit = Math.round(backend.size() * 1.5);
  assert.equal(store.save(state(doc), { title: 'A' }).ok, true); assert.equal(store.draft(), null, 'no older draft may return over the view');
  assert.equal(store.views().length, 1); assert.equal(out.at(-1).what, 'draft'); assert.equal(out.at(-1).result.reason, 'full');
});
test('P-135 the draft brings the graph, camera and view back', () => {
  const b = memory(); const first = setup(b); const { id } = first.store.save(state(graph()), { title: 'A' }); const doc = graph(6);
  first.store.touch(() => state(doc)); assert.equal(first.store.flush().ok, true); assert.equal(first.timers.size, 0);
  const d = setup(b).store.draft(); assert.equal(D.hash(d.doc), D.hash(doc)); assert.deepEqual(d.camera, CAMERA); assert.deepEqual(d.source, SOURCE);
  assert.deepEqual(d.view, { id, title: 'A', saved: true, autosave: true });
  const next = setup(b).store; next.resume(d); assert.equal(next.view.id, id);
  first.store.removeView(id); assert.equal(first.store.draft().view.saved, false);
  first.store.newView(); assert.equal(first.store.draft(), null);
});
test('P-135 an empty graph is not written; an unreadable draft reads as none; flush with nothing to do is fine', () => {
  const { store, backend, tick } = setup(); assert.equal(store.flush().ok, true);
  store.touch(() => state(graph())); tick(700); const kept = backend.m.get('gx:vr:draft'); store.touch(() => state(D.emptyDoc())); tick(700); assert.equal(backend.m.get('gx:vr:draft'), kept);
  for (const t of ['{', '{"v":2}', '{"v":1}']) { backend.m.set('gx:vr:draft', t); assert.equal(store.draft(), null); }
});
test('P-135 a write that failed is tried again when the page closes', () => {
  const { store, backend, tick } = setup(memory(10)); store.touch(() => state(graph())); tick(700); assert.equal(store.draft(), null);
  backend.limit = Infinity; assert.equal(store.flush().ok, true); assert.equal(store.draft().doc.nodes.size, 4);
});
test('P-104 blocked storage: nothing throws, views fail with a reason, small records last for the session', () => {
  for (const { store, tick, out } of [setup(BLOCKED), (() => { const s = setup(); s.store = createStore(); return { ...s, store: s.store }; })()]) {
    assert.equal(store.save(state(graph())).reason, 'blocked'); assert.equal(store.open('v1').reason, 'blocked'); assert.equal(store.removeView('v1').reason, 'blocked');
    assert.deepEqual(store.views(), []); assert.equal(store.draft(), null); store.dropDraft(); store.newView();
    store.touch(() => state(graph())); assert.equal(store.flush().reason, 'blocked');
    assert.equal(store.setPref('follow', true).reason, 'blocked'); assert.equal(store.prefs().follow, true);
    const { rule, saved } = store.addRule({ title: '', prop: 'region', categories: ['A'] }); assert.equal(saved.ok, false); assert.deepEqual(store.rules(), [rule]); assert.equal(rule.title, 'Group');
    store.saveStyles({ rev: 2, cat: {}, edge: {} }); assert.equal(store.styles().rev, 2); store.dropStyles(); assert.equal(store.styles(), null);
    store.addSearch('a'); assert.deepEqual(store.searches(), ['a']); store.setClip({ nodes: [N('a')], edges: [] }); assert.equal(store.clip().nodes.length, 1);
    void tick; void out;
  }
});
test('P-75 preferences survive a reload; unknown keys throw; damaged values fall back', () => {
  const b = memory(); const { store } = setup(b); assert.equal(store.setPref('selPanel', 'closed').ok, true); store.setPref('mainHand', 'left'); store.setPref('low', true);
  const p = setup(b).store.prefs(); assert.deepEqual([p.selPanel, p.mainHand, p.low, p.sound], ['closed', 'left', true, true]);
  assert.throws(() => store.setPref('nope', 1), TypeError); assert.throws(() => store.setPref('constructor', 1), TypeError);
  b.m.set('gx:vr:prefs', '{"selPanel":"x","sound":"yes","mainHand":3,"extra":1}'); const q = store.prefs(); assert.deepEqual([q.selPanel, q.sound, q.mainHand, q.extra], ['auto', true, 'right', undefined]);
  assert.equal(q.blade, 'pointer'); store.setPref('blade', 'sword'); assert.equal(setup(b).store.prefs().blade, 'sword'); b.m.set('gx:vr:prefs', '{"blade":"axe"}'); assert.equal(store.prefs().blade, 'pointer');
});
test('wrist keys nobody chose become the new ones, once', () => {
  const NEW = ['search', 'filters', 'home', 'photo'], OLD = ['undo', 'filters', 'powers', 'home'], b = memory(), { store } = setup(b); assert.deepEqual(store.prefs().wristKeys, NEW); b.m.set('gx:vr:prefs', JSON.stringify({ wristKeys: OLD, sound: false })); assert.deepEqual(store.prefs().wristKeys, NEW); assert.equal(store.prefs().sound, false);
  b.m.set('gx:vr:prefs', JSON.stringify({ wristKeys: ['undo', 'search', 'home', 'settings'], rev: 2 })); assert.deepEqual(store.prefs().wristKeys, NEW, 'and those before them');
  store.setPref('sound', true); store.setPref('wristKeys', OLD); assert.deepEqual(store.prefs().wristKeys, OLD, 'chosen now, so they stay'); assert.equal(store.prefs().rev, undefined);
  b.m.set('gx:vr:prefs', JSON.stringify({ wristKeys: ['photo', 'search', 'home', 'settings'] })); assert.equal(store.prefs().wristKeys[0], 'photo');
});
test('P-86 P-92 styles survive a reload; another revision reads as none', () => {
  const b = memory(); setup(b).store.saveStyles({ rev: 2, cat: { A: { color: '#fff' } }, edge: {}, edgeCaptionsAlways: true });
  assert.equal(setup(b).store.styles().cat.A.color, '#fff'); b.m.set('gx:vr:styles', '{"rev":1}'); assert.equal(setup(b).store.styles(), null);
  assert.ok([...b.m.keys()].every(k => k.startsWith('gx:vr:')));
});
test('P-125 grouping rules survive a reload and can be deleted', () => {
  const b = memory(); const { store } = setup(b); const a = store.addRule({ title: 'Region', prop: 'region', categories: ['A'] }).rule, c = store.addRule({ title: 'B', prop: 'x', categories: [] }).rule;
  assert.notEqual(a.id, c.id); assert.deepEqual(setup(b).store.rules().map(r => r.id), [a.id, c.id]);
  store.removeRule(a.id); assert.deepEqual(setup(b).store.rules().map(r => r.id), [c.id]); assert.equal(store.removeRule('zz').reason, 'missing');
});
test('P-27 the clipboard keeps real nodes and the relationships among them', () => {
  const { store } = setup(); store.setClip({ nodes: [N('a'), N('b'), { id: 'hub:a:X:T', kind: 'hub' }], edges: [{ id: 'e', source: 'a', target: 'b' }, { id: 'f', source: 'a', target: 'hub:a:X:T' }] });
  assert.deepEqual([store.clip().nodes.map(n => n.id), store.clip().edges.map(e => e.id)], [['a', 'b'], ['e']]);
});
test('P-79 P-80 P-71 text clipboard, saved links and recent searches', () => {
  const { store } = setup(); store.setText('v'); assert.equal(store.text(), 'v');
  assert.equal(store.addLink('javascript:alert(1)', 'x').ok, false); assert.equal(store.addLink('https://u:p@example.com/', 'x').ok, false); assert.deepEqual(store.links(), []);
  for (let i = 0; i < 55; i++) store.addLink('https://example.com/' + i, 'l' + i); store.addLink('https://example.com/20', 'again');
  assert.equal(store.links().length, 50); assert.equal(store.links()[0].label, 'again'); store.removeLink('https://example.com/20'); assert.equal(store.links().length, 49);
  for (let i = 0; i < 14; i++) store.addSearch('q' + i); store.addSearch(' Q9 '); store.addSearch(' '); assert.equal(store.searches().length, 12); assert.equal(store.searches()[0], 'Q9'); assert.ok(!store.searches().includes('q9'));
});

// ---- exports against the 2D functions, cut out of app.js ----
const app = readFileSync(new URL('../../static/app.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = app.indexOf(from), b = app.indexOf(to, a); assert.ok(a >= 0 && b > a, `app.js no longer holds ${from}`); return app.slice(a, b); };
const style = { nodeCaption: n => n.kind === 'hub' ? 'hub caption' : n.props.name || n.category };
function d2Export(nodes, edges, format) {
  const files = [], list = a => ({ map: f => a.map(x => f({ id: () => x.id, data: k => k ? x[k] : x })), filter: f => list(a.filter(x => f({ data: k => x[k] }))) });
  const all = { nodes: () => list(nodes), edges: () => list(edges) };
  new Function('cy', 'nodeCaption', 'download', 'Blob', 'toast', 'setTimeout', `${cut('function fmt(', '// Page preferences')} ${cut('function csvCell', 'function openExportData')} exportData(false, ${JSON.stringify(format)});`)(
    { elements: () => all }, style.nodeCaption, (name, blob) => files.push({ name, data: blob.text }), function (p) { this.text = p[0]; }, () => {}, f => f());
  return files;
}
test('P-106 CSV and JSON equal the 2D export of the same canvas, with a merged edge, a hub group and odd values', () => {
  let doc = D.merge(D.emptyDoc(), {
    nodes: [N('a', { name: 'say "hi", you', zed: 1, list: [1, 2], obj: { a: 1 }, multi: 'x\ny' }), N('b', { id: 'own id', name: null }), N('c', { on: false })],
    edges: [{ id: 'e1', type: 'T', source: 'a', target: 'b', props: { w: 2, type: 'own' } }, { id: 'e2', type: 'T', source: 'a', target: 'b', props: {} }, { id: 'e3', type: 'U', source: 'b', target: 'c', props: { a: 'é' } }],
  }, BUDGET).doc;
  doc = D.addHubs(doc, 'a', [['AWSUser', 'MEMBER', 9]]).doc;
  const raws = [...doc.raw.values()], hub = [...doc.hubs.values()][0], ends = { id: hub.id + ':e', type: 'MEMBER', source: 'a', target: hub.id, props: {} };
  const nodes = [...doc.nodes.values(), { ...hub, labels: ['AWSUser'], props: {} }];
  const compare = (d, sel, edges) => { for (const f of ['csv', 'json']) assert.deepEqual(graphFiles(exportGraph(D.derive(d), sel, style), f).map(x => x.data), d2Export(sel ? nodes.filter(n => sel.nodes.has(n.id)) : nodes, edges, f).map(x => x.data)); };
  compare(doc, null, [...raws, ends]);
  compare(D.setCategory(doc, 'AWSRole', false), null, [...raws, ends]);                         // greyed items stay in
  const merged = D.setEdgeGroup(doc, 'T', true);
  compare(merged, null, [...raws, ends]);                                                       // a merged one stands for those in it
  compare(merged, { nodes: new Set(['a']), edges: new Set(['e1', 'e2']) }, raws.slice(0, 2));    // a selected merged one gives them
  const names = f => graphFiles({ nodes: [], edges: [] }, f, new Date(Date.UTC(2026, 0, 2, 3, 4, 5))).map(x => x.name);
  assert.deepEqual([...names('csv'), ...names('json')], ['nodes-2026-01-02-03-04-05.csv', 'edges-2026-01-02-03-04-05.csv', 'graph-2026-01-02-03-04-05.json']);
  assert.equal(toCsv([{ a: 1, c: 3, b: 2 }], ['c']), 'c,a,b\n3,1,2');
});
test('P-106 a collapsed group gives its members and their relationships; only what the user hid stays out', () => {
  let doc = D.merge(D.emptyDoc(), { nodes: [N('a', { region: 'x' }), N('b', { region: 'x' }), N('c'), N('d')], edges: [{ id: 'e', type: 'T', source: 'a', target: 'c', props: {} }, { id: 'in', type: 'T', source: 'a', target: 'b', props: {} }, { id: 'gone', type: 'T', source: 'c', target: 'd', props: {} }] }, BUDGET).doc;
  doc = D.setRule(D.setGone(doc, ['d'], true), { id: 'r', title: 'R', prop: 'region', categories: ['AWSRole'] });
  const G = D.derive(doc), ids = rows => [rows.nodes.map(n => n.id), rows.edges.map(e => e.id)], group = G.groups[0].id; assert.equal(G.groups[0].open, false);
  assert.deepEqual(ids(exportGraph(G, null, style)), [['a', 'b', 'c'], ['e', 'in']]);
  assert.deepEqual(ids(exportGraph(G, { nodes: new Set([group]), edges: new Set() }, style)), [['a', 'b'], []]);
  const grey = D.derive(D.setCategory(doc, 'AWSRole', false), { hideGrey: true }); assert.deepEqual(ids(exportGraph(grey, null, style)), [[], []]);
});
test('P-100 exported queries are the own ones without id, builtin, editable and replaces', () => {
  const own = { id: 'q1', name: 'A', description: '', tags: ['t'], kind: 'cypher', cypher: 'RETURN 1', variables: {}, replaces: 'b', created: 'c', updated: 'u', builtin: false, editable: true };
  assert.deepEqual(setup().store.exportQueries([own, { ...own, builtin: true }]), [{ name: 'A', description: '', tags: ['t'], kind: 'cypher', cypher: 'RETURN 1', variables: {}, created: 'c', updated: 'u' }]);
});
test('P-106 P-107 the queue holds text and images, gives one link each, and lets go of it', async () => {
  const { store } = setup(); const a = store.addExport({ name: 'a.csv', type: 'text/csv', data: 'é', note: 'n' }), b = store.addExport({ name: 'b.png', type: 'image/png', data: new Blob(['1234']) });
  assert.deepEqual(store.queue().map(x => [x.name, x.size]), [['a.csv', 2], ['b.png', 4]]); assert.equal(await a.blob.text(), 'é'); assert.equal(a.blob.type, 'text/csv');
  const url = store.exportUrl(a.id); assert.match(url, /^blob:/); assert.equal(store.exportUrl(a.id), url); assert.equal(await (await fetch(url)).text(), 'é');
  store.dropExport(a.id); await assert.rejects(fetch(url)); assert.equal(store.exportUrl(a.id), ''); assert.deepEqual(store.queue(), [b]);
});
