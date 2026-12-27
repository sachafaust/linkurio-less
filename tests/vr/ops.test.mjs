import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../static/vr/doc.js';
import * as S from '../../static/vr/select.js';
import { createStyle } from '../../static/vr/style.js';
import { createStore } from '../../static/vr/store.js';
import { applyBudget, createOps } from '../../static/vr/ops.js';

const CFG = { categories: {}, edges: { default_color: '#7a7a7a' }, families: [], fallback_caption: ['name'] };
const N = (id, category = 'A', degree = 0, props = { name: id }) => ({ id, labels: [category], category, props, degree });
const E = (id, source, target, type = 'T', props = {}) => ({ id, type, source, target, props });
const tick = () => new Promise(ok => { setTimeout(ok, 0); });
const memory = () => { const m = new Map(); return { get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: k => m.delete(k) }; };

/** A small source that answers as server.py does: hidden neighbours in order, one page, edges to what is visible. */
function source(nodes, edges) {
  const byId = new Map(nodes.map(n => [n.id, n])), degree = id => edges.filter(e => e.source === id || e.target === id).length;
  const near = (ids, visible) => { const out = new Map(); for (const e of edges) for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) if (ids.includes(a) && !visible.includes(b) && !ids.includes(b)) { const l = out.get(b) || []; l.push(e.type); out.set(b, l); } return out; };
  const full = id => ({ ...byId.get(id), degree: degree(id) });
  return {
    full,
    '/api/neighbors': ({ ids, visible }) => {
      const r = { total: 0, categories: {}, types: {}, combos: {}, approximate: false, degree: ids.reduce((s, id) => s + degree(id), 0) };
      for (const [id, types] of near(ids, visible)) for (const t of types) { const c = byId.get(id).category; r.total++; r.categories[c] = (r.categories[c] || 0) + 1; r.types[t] = (r.types[t] || 0) + 1; r.combos[c] ||= {}; r.combos[c][t] = (r.combos[c][t] || 0) + 1; }
      return r;
    },
    '/api/expand': ({ ids, visible, categories, types, limit, q, budget, on_screen: on }) => {
      const room = budget.nodes - on.nodes; if (room <= 0) return { nodes: [], edges: [], more: false, truncation: { message: 'canvas is full', reasons: ['node_budget'] } };
      const all = [...near(ids, visible)].filter(([id, ts]) => (!categories || categories.includes(byId.get(id).category)) && (!types || ts.some(t => types.includes(t))) && (!q || id.includes(q))).map(([id]) => id);
      const page = all.slice(0, Math.min(limit, room)), seen = new Set([...visible, ...ids, ...page]), fresh = new Set(page), more = all.length > page.length;
      return { nodes: page.map(full), edges: edges.filter(e => (fresh.has(e.source) || fresh.has(e.target)) && seen.has(e.source) && seen.has(e.target)), more, truncation: { message: more ? `showing ${page.length} of more neighbors` : null, reasons: more ? ['expand_limit'] : [] } };
    },
    '/api/edges-between': ({ ids }) => ({ edges: edges.filter(e => ids.includes(e.source) && ids.includes(e.target)), truncation: { message: null, reasons: [] } }),
    '/api/nodes': ({ ids }) => ({ nodes: ids.map(full) }),
    '/api/cypher': () => ({ nodes: nodes.map(n => full(n.id)), edges, columns: ['n'], rows: nodes.map(n => [n.id]), truncation: { message: null, reasons: [] } }),
  };
}
/** An ops with everything round it. answers: path -> value or function; a promise keeps the answer waiting. */
function rig({ nodes = [], edges = [], answers = {}, budget = {}, prefs = {}, kind = 'neo4j', arrange } = {}) {
  const calls = [], notes = [], asked = [], busy = [], frames = [], layouts = [], dialogs = {}; let sel = S.EMPTY, G = null;
  const style = createStyle({ cfg: CFG }), history = D.createHistory(), src = { id: 's', kind };
  const limits = { nodes: 2000, edges: 5000, expand_limit: 50, cypher_limit: 500, lru: false, ...budget };
  const env = {
    history, style, store: createStore({ backend: memory() }), budget: () => limits, source: () => src, prefs: () => ({ incremental: false, reduceMotion: false, hideFiltered: false, ...prefs }),
    async api(path, body, opts) { calls.push({ path, body: structuredClone(body), opts }); const a = answers[path]; if (a === undefined) throw new Error(`unexpected ${path}`); return structuredClone(await (typeof a === 'function' ? a(body, opts) : a)); },
    G: () => (G?.doc === history.doc ? G : (G = D.derive(history.doc))), sel: () => sel, setSel: s => { sel = s; },
    async arrange(req) { layouts.push(req); return arrange ? arrange(req, history) : { ok: true, pos: new Map([...history.doc.pos].map(([id, p]) => [id, [p[0] + 1, p[1], p[2]]])), root: req.root }; },
    frame: r => frames.push(r), say: n => notes.push(n), ask: async (name, args) => { asked.push({ name, args }); return dialogs[name] ?? null; },
    busy: (label, ids) => busy.push({ label, ids }), viewCentre: () => [0.5, 0, 0], words: () => ({ doubleTap: 'Double tap' }),
  };
  const ops = createOps(env); if (nodes.length) history.reset(D.merge(D.emptyDoc(), { nodes, edges }, { budget: { nodes: 1e4, edges: 1e4 }, source: kind }).doc);
  return { ops, env, history, calls, notes, asked, busy, frames, layouts, dialogs, limits, answers, src, style, doc: () => history.doc, steps: () => history.list().at, said: () => notes.at(-1)?.text, select: (n, e = []) => { sel = S.only({ nodes: n, edges: e }); }, sel: () => sel, sent: p => calls.filter(c => c.path === p).map(c => c.body) };
}
/** A centre with k neighbours in two categories. */
function star(k, more = {}) {
  const nodes = [N('hub', 'H'), ...Array.from({ length: k }, (_, i) => N(`n${i}`, i % 3 ? 'B' : 'C'))], edges = nodes.slice(1).map((n, i) => E(`e${i}`, 'hub', n.id, i % 2 ? 'T' : 'U')), s = source(nodes, edges);
  return rig({ nodes: [s.full('hub')], answers: s, ...more });
}
const held = () => { let go, stop; const p = new Promise((ok, no) => { go = ok; stop = no; }); return { p, go, stop }; };
/** The step undoes to the same document and redoes to the same one. */
function oneStep(r, before) { assert.equal(r.steps(), 1); const after = D.hash(r.doc()); r.history.undo(); assert.equal(D.hash(r.doc()), before); r.history.redo(); assert.equal(D.hash(r.doc()), after); }

test('P-110 applyBudget: saved, session and headset limits', () => {
  const server = { max_nodes: 20000, max_edges: 50000, expand_limit: 200, cypher_limit: 1000, config: { nodes: 2000, edges: 5000, expand_limit: 40, cypher_limit: 300, lru: true, reason: 'saved' } }, vr = { nodes: 600, edges: 1500 };
  assert.deepEqual(applyBudget(server, vr), { nodes: 600, edges: 1500, expand_limit: 40, cypher_limit: 300, lru: true, max: { nodes: 600, edges: 1500, expand_limit: 200, cypher_limit: 1000 }, by: 'vr', reason: 'This headset shows at most 600 nodes and 1,500 edges.' });
  const mine = applyBudget(server, vr, { nodes: 100, edges: 200, expand_limit: 999, lru: false }); assert.deepEqual([mine.nodes, mine.edges, mine.expand_limit, mine.lru, mine.by], [100, 200, 200, false, 'server']);
  const bare = applyBudget({ max_nodes: 500, max_edges: 900, expand_limit: 200, cypher_limit: 9000 }, vr); assert.deepEqual([bare.nodes, bare.edges, bare.expand_limit, bare.cypher_limit, bare.by], [500, 900, 50, 500, 'server']);
  assert.equal(applyBudget(undefined, vr).nodes, 600);
});

test('P-07 P-40 default expand: adds, lays out and is one undo step', async () => {
  const r = star(5), before = D.hash(r.doc()), out = await r.ops.expandDefault('hub');
  assert.equal(out.ok, true); assert.equal(out.added.nodes.length, 5); assert.equal(out.added.edges.length, 5); assert.equal(r.said(), 'Added 5 nodes');
  assert.deepEqual(r.calls.map(c => c.path), ['/api/expand']); assert.equal(r.layouts.length, 1); assert.deepEqual([r.layouts[0].name, r.layouts[0].only, r.layouts[0].fit, r.layouts[0].after], ['force', null, true, 450]);
  assert.deepEqual(r.doc().pos.get('hub'), [1, 0, 0]); oneStep(r, before); assert.deepEqual(r.busy.map(b => b.label), ['Expanding…', null, 'Laying out…', null].filter((x, i, a) => x !== a[i - 1]));
  assert.equal((await r.ops.expandDefault('hub')).reason, 'nothing'); assert.equal(r.said(), 'All neighbors are already displayed'); assert.equal(r.steps(), 1); assert.equal(r.calls.length, 1);
});
test('P-40 unknown degree asks for counts first, keeps the degree, then takes the right branch', async () => {
  const r = star(4); r.history.facts(d => D.patchNodes(d, [{ id: 'hub', degree: null }]));
  await r.ops.expandDefault('hub'); assert.deepEqual(r.calls.map(c => c.path), ['/api/neighbors', '/api/expand']); assert.equal(r.doc().nodes.get('hub').degree, 4); r.history.undo(); assert.equal(r.doc().nodes.get('hub').degree, 4);
  const b = star(9, { budget: { expand_limit: 5 } }); b.history.facts(d => D.patchNodes(d, [{ id: 'hub', degree: null }])); await b.ops.expandDefault('hub');
  assert.deepEqual(b.calls.map(c => c.path), ['/api/neighbors']); assert.equal(b.doc().hubs.size, 4);
  const z = star(0); z.history.facts(d => D.patchNodes(d, [{ id: 'hub', degree: null }])); await z.ops.expandDefault('hub'); assert.equal(z.said(), 'All neighbors are already displayed'); assert.equal(z.steps(), 0);
});
test('P-40 "No more neighbors to show" and a failure leave no undo entry', async () => {
  const r = star(3, {}); r.answers = r.answers; r.history.facts(d => D.patchNodes(d, [{ id: 'hub', degree: 3 }])); const before = r.doc();
  r.answers['/api/expand'] = { nodes: [], edges: [], more: false, truncation: { reasons: [], message: null } };
  let out = await r.ops.expand(['hub'], { categories: ['Nope'] }); assert.equal(out.reason, 'nothing'); assert.equal(r.said(), 'showing 0 of 3 neighbors');
  r.history.facts(d => D.patchNodes(d, [{ id: 'hub', degree: null }])); out = await r.ops.expand(['hub']); assert.equal(r.said(), 'No more neighbors to show');
  r.answers['/api/expand'] = () => { throw new Error('database says password=hunter2'); }; out = await r.ops.expand(['hub']); assert.equal(out.reason, 'error'); assert.equal(r.said(), 'Expand failed: database says password=[redacted]'); assert.equal(r.notes.at(-1).error, true);
  r.answers['/api/expand'] = () => { throw new TypeError('Failed to fetch'); }; assert.equal((await r.ops.expand(['hub'])).reason, 'offline');
  r.answers['/api/expand'] = () => { throw new Error('The headset can only read.'); }; assert.equal((await r.ops.expand(['hub'])).reason, 'gate');
  assert.equal(r.steps(), 0); assert.equal(r.ops.running, false); assert.equal(r.doc().nodes.size, before.nodes.size); assert.equal(r.busy.at(-1).label, null);
});
test('P-41 the request carries the limit, the room and what is on the canvas', async () => {
  const r = star(30, { budget: { nodes: 11, edges: 40, expand_limit: 20 } }); await r.ops.groupHub('hub'); assert.equal(r.doc().hubs.size, 4); r.calls.length = 0;
  await r.ops.expand(['hub', 'hub', [...r.doc().hubs.keys()][0], 'unknown'], { limit: 50 }); const b = r.sent('/api/expand')[0];
  assert.deepEqual(b.ids, ['hub']); assert.deepEqual(b.visible, ['hub']); assert.equal(b.limit, 6); assert.deepEqual(b.on_screen, { nodes: 5, edges: 4 }); assert.deepEqual(b.budget, { nodes: 11, edges: 40, expand_limit: 20, cypher_limit: 500 });
  const t = star(30, { budget: { expand_limit: 20 } }); await t.ops.expand(['hub']); assert.equal(t.sent('/api/expand')[0].limit, 20); assert.equal(t.said(), 'showing 20 of 30 neighbors');
  await t.ops.expand(['hub'], { limit: 3 }); assert.equal(t.sent('/api/expand')[1].limit, 3);
});
test('P-22 E with several nodes sends one request and makes no hub groups', async () => {
  const r = star(80, { budget: { expand_limit: 10 } }); r.history.commit(D.merge(r.doc(), { nodes: [N('x', 'A', 90), N('y', 'A', 90)], edges: [] }, { budget: r.limits }).doc, 'x'); r.select(['hub', 'x', 'y']);
  await r.ops.expandSelection(); assert.equal(r.calls.length, 1); assert.deepEqual(r.calls[0].body.ids, ['hub', 'x', 'y']); assert.equal(r.doc().hubs.size, 0);
  r.select([]); assert.equal((await r.ops.expandSelection()).reason, 'nothing'); assert.equal(r.said(), 'Select a node to expand');
  const o = star(3); o.select(['hub']); await o.ops.expandSelection(); assert.equal(o.doc().nodes.size, 4);
});
test('P-42 the three branches, and the two that simply expand', async () => {
  const limit = { budget: { expand_limit: 10 } }; let r = star(30, limit);
  await r.ops.neighbors(['hub']); await r.ops.expandBranch(['hub']); assert.equal(r.doc().hubs.size, 4); assert.equal(r.calls.length, 1, 'the last counts are used again');
  r = star(30, limit); r.dialogs['selective-expand'] = { categories: ['C'], types: ['T'], limit: 4, order: 'most' }; await r.ops.expandBranch(['hub'], 'B');
  assert.equal(r.asked[0].name, 'selective-expand'); assert.equal(r.asked[0].args.category, 'B'); assert.equal(r.asked[0].args.summary.total, 30);
  const b = r.sent('/api/expand')[0]; assert.deepEqual([b.categories, b.types, b.limit, b.order], [['C'], ['T'], 4, 'most']); assert.equal(r.doc().nodes.size, 5);
  r = star(30, limit); r.history.facts(d => D.merge(d, { nodes: [N('x')], edges: [] }, { budget: r.limits }).doc); assert.equal((await r.ops.expandBranch(['hub', 'x'])).reason, 'cancelled'); assert.deepEqual([r.asked[0].name, r.asked[0].args.ids, r.asked[0].args.category], ['selective-expand', ['hub', 'x'], null]); assert.equal(r.steps(), 0);
  r = star(9, limit); await r.ops.expandBranch(['hub'], 'C'); assert.deepEqual(r.sent('/api/expand')[0].categories, ['C']); assert.equal(r.doc().nodes.size, 4); await r.ops.expandBranch(['hub']); assert.equal(r.sent('/api/neighbors').length, 2, 'the canvas changed, so it asks again'); assert.equal(r.doc().nodes.size, 10);
});
test('P-43 a type goes along with one category only, and no category is not all of them', async () => {
  const r = star(9); await r.ops.expand(['hub'], { categories: ['B', 'C'], types: ['T'], limit: 5, order: 'least' }); assert.deepEqual([r.calls[0].body.types, r.calls[0].body.order], [null, 'least']);
  assert.equal((await r.ops.expand(['hub'], { categories: [] })).reason, 'refused'); assert.equal(r.calls.length, 1); assert.equal(r.said(), 'Select at least one category');
});
test('P-44 hub groups: all or none, one step, and room is made by age when that is on', async () => {
  let r = star(80); const before = D.hash(r.doc()); await r.ops.expandDefault('hub'); assert.equal(r.doc().nodes.size, 1); assert.equal(r.doc().hubs.size, 4); assert.equal(D.hiddenCount(r.doc(), 'hub'), 0);
  assert.equal(r.said(), '80 neighbors grouped by label. Double tap a group to load 50 at a time.'); assert.equal(r.layouts.length, 0); oneStep(r, before);
  assert.equal((await r.ops.groupHub('hub')).changed, false); assert.equal(r.steps(), 1);
  r = star(80, { budget: { nodes: 4 } }); assert.equal((await r.ops.expandDefault('hub')).reason, 'full'); assert.equal(r.doc().hubs.size, 0); assert.equal(r.steps(), 0); assert.equal(r.asked[0].name, 'canvas-full'); assert.equal(r.asked[0].args.why, 'No room for hub groups.');
  r = star(80, { budget: { nodes: 5, lru: true } }); r.history.facts(d => D.setPins(D.merge(d, { nodes: [N('old'), N('pin')], edges: [] }, { budget: { nodes: 99, edges: 99 } }).doc, ['pin'], true)); r.limits.nodes = 6;
  await r.ops.groupHub('hub'); assert.equal(r.doc().hubs.size, 4); assert.deepEqual([...r.doc().nodes.keys()], ['hub', 'pin']); assert.match(r.said(), /Dropped 1 oldest unpinned node$/);
});
test('P-45 a hub group pages: only new nodes move, no fit, the count falls, gone at 0', async () => {
  const r = star(60, { budget: { expand_limit: 7 } }); await r.ops.groupHub('hub'); const id = D.hubId('hub', 'C', 'U'), all = r.doc().hubs.get(id).count; assert.equal(all, 10); const old = new Map(r.doc().pos), steps = r.steps();
  const out = await r.ops.expandDefault(id); assert.equal(out.added.nodes.length, 7); assert.equal(r.doc().hubs.get(id).count, 3); assert.equal(r.steps(), steps + 1); for (const [k, p] of old) assert.deepEqual(r.doc().pos.get(k), p);
  const b = r.sent('/api/expand')[0]; assert.deepEqual([b.ids, b.categories, b.types, b.limit, b.q], [['hub'], ['C'], ['U'], 7, null]); assert.ok(b.visible.every(x => r.doc().nodes.has(x)));
  assert.equal(r.layouts[0].fit, false); assert.deepEqual([...r.layouts[0].only].sort(), out.added.nodes.sort()); assert.equal(r.said(), 'Loaded 7 C nodes — showing 7 of more neighbors'); assert.deepEqual(r.doc().pos.get(out.added.nodes[0]).length, 3);
  await r.ops.loadHub(id, { n: 2 }); assert.equal(r.doc().hubs.get(id).count, 1); await r.ops.loadHub(id); assert.equal(r.doc().hubs.has(id), false); assert.deepEqual(r.frames, []);
  r.history.undo(); assert.equal(r.doc().hubs.get(id).count, 1);
});
test('P-46 a hub filter is sent and stays on the group, also when nothing matches', async () => {
  const r = star(60); await r.ops.groupHub('hub'); const id = D.hubId('hub', 'B', 'T'), n = r.steps(); assert.equal((await r.ops.filterHub(id)).reason, 'cancelled');
  r.dialogs['hub-filter'] = { q: ' zzz ' }; assert.equal((await r.ops.filterHub(id)).reason, 'nothing'); assert.equal(r.said(), 'No matching nodes in this group'); assert.equal(r.sent('/api/expand')[0].q, 'zzz'); assert.equal(r.doc().hubs.get(id).filter, 'zzz'); assert.equal(r.steps(), n);
  assert.equal(r.asked.at(-1).args.caption, r.style.nodeCaption(r.doc().hubs.get(id))); await r.ops.loadHub(id); assert.equal(r.sent('/api/expand')[1].q, 'zzz');
  r.dialogs['hub-filter'] = { q: '' }; await r.ops.filterHub(id); assert.equal(r.asked.at(-1).args.q, 'zzz'); assert.equal(r.sent('/api/expand')[2].q, null); assert.equal(r.steps(), n + 1);
});
test('P-47 collapse a hub: pinned neighbours stay, the rest is grouped again in the same step', async () => {
  let r = star(12, { budget: { expand_limit: 50 } }); await r.ops.expand(['hub']); r.history.reset(D.setPins(r.doc(), ['n1'], true)); const before = D.hash(r.doc()); r.limits.expand_limit = 5;
  const out = await r.ops.collapseHub(); assert.deepEqual([...r.doc().nodes.keys()], ['hub', 'n1']); assert.equal(D.hiddenCount(r.doc(), 'hub'), 0); assert.equal([...r.doc().hubs.values()].reduce((s, h) => s + h.count, 0), 11); assert.equal(out.removed.nodes.length, 11); oneStep(r, before); assert.match(r.said(), /^Collapsed hub\. 11 neighbors grouped/);
  r = star(2); await r.ops.expand(['hub']); r.history.reset(D.setPins(r.doc(), ['n0', 'n1'], true)); await r.ops.collapseHub(); assert.equal(r.said(), 'The largest hub has only pinned neighbors'); r = star(0); await r.ops.collapseHub(); assert.equal(r.said(), 'Nothing to collapse');
  r = star(12); await r.ops.expand(['hub']); r.history.reset(r.doc()); r.limits.expand_limit = 5; r.answers['/api/neighbors'] = () => { throw new Error('gone'); }; assert.equal((await r.ops.collapseHub('hub')).changed, true); assert.equal(r.doc().nodes.size, 1); assert.equal(r.doc().hubs.size, 0); assert.match(r.said(), /Expand failed: gone/); assert.equal(r.steps(), 1);
});
test('P-48 incremental expand moves only new nodes', async () => {
  const r = star(5, { prefs: { incremental: true } }); await r.ops.expand(['hub']); assert.deepEqual(r.doc().pos.get('hub'), [0, 0, 0]); assert.deepEqual([...r.layouts[0].only].sort(), ['n0', 'n1', 'n2', 'n3', 'n4']); assert.equal(r.layouts[0].fit, true);
});
test('P-49 a full canvas opens the dialog, and its two answers work', async () => {
  let r = star(9, { budget: { nodes: 4 } }); r.history.facts(d => D.merge(d, { nodes: [N('x', 'X'), N('y', 'X'), N('z', 'Z')], edges: [] }, { budget: r.limits }).doc); r.history.facts(d => D.setCategory(d, 'X', false)); r.dialogs['canvas-full'] = { do: 'filtered' };
  assert.equal((await r.ops.expand(['hub'])).reason, 'full'); await tick(); assert.equal(r.calls.length, 0); assert.equal(r.asked[0].args.filtered, 2); assert.deepEqual([...r.doc().nodes.keys()], ['hub', 'z']); assert.equal(r.said(), 'Removed 2 filtered nodes');
  r = star(9, { budget: { nodes: 4 } }); await r.ops.expand(['hub']); assert.equal(r.doc().nodes.size, 4); r.dialogs['canvas-full'] = { do: 'collapse' }; await r.ops.expand(['hub']); await tick(); await tick(); assert.equal(r.doc().nodes.size, 1);
  r = star(5); r.answers['/api/expand'] = { nodes: [], edges: [], truncation: { message: 'canvas is full (4 nodes)', reasons: ['node_budget'] } }; assert.equal((await r.ops.expand(['hub'])).reason, 'full'); assert.equal(r.asked[0].args.why, 'canvas is full (4 nodes)');
});
test('P-49 with LRU the oldest unpinned nodes make room, in the same step', async () => {
  const r = star(6, { budget: { nodes: 8, lru: true } }); r.history.reset(D.setPins(D.merge(r.doc(), { nodes: ['a', 'b', 'c', 'd', 'e'].map(x => N(x)), edges: [] }, { budget: r.limits }).doc, ['a'], true)); const before = D.hash(r.doc());
  await r.ops.expand(['hub']); assert.equal(r.doc().nodes.size, 8); assert.deepEqual([...r.doc().nodes.keys()].slice(0, 2), ['hub', 'a']); assert.equal(r.doc().nodes.has('b'), false); assert.match(r.said(), /Added 6 nodes — Dropped 4 oldest unpinned nodes/); oneStep(r, before);
  const f = star(6, { budget: { nodes: 8, lru: true } }); f.history.reset(D.merge(f.doc(), { nodes: ['a', 'b', 'c', 'd', 'e'].map(x => N(x)), edges: [] }, { budget: f.limits }).doc); f.answers['/api/expand'] = () => { throw new Error('no'); }; await f.ops.expand(['hub']); assert.equal(f.doc().nodes.size, 6, 'a failure drops nothing');
});

test('P-49 LRU never drops a node that the answer names again', async () => {
  const r = rig({ nodes: ['a', 'b', 'c'].map(x => N(x)), budget: { nodes: 3, cypher_limit: 1, lru: true }, answers: { '/api/cypher': { nodes: [N('a'), N('new')], edges: [] }, '/api/edges-between': { edges: [] } }, arrange: async () => ({ ok: false }) }), at = r.doc().pos.get('a');
  await r.ops.runQuery('MATCH'); assert.deepEqual([...r.doc().nodes.keys()], ['a', 'c', 'new']); assert.equal(r.doc().pos.get('a'), at);
});
test('one request at a time; local edits go on and the answer lands on them', async () => {
  const r = star(5), h = held(), real = r.answers['/api/expand']; r.history.facts(d => D.merge(d, { nodes: [N('x')], edges: [] }, { budget: r.limits }).doc); r.answers['/api/expand'] = async b => { await h.p; return real(b); };
  const p = r.ops.expand(['hub']); assert.equal(r.ops.running, true); const second = await r.ops.expand(['x']); assert.equal(second.reason, 'busy'); assert.equal(r.said(), 'Still loading. Try again in a moment.');
  await r.ops.remove({ nodes: ['x'], edges: [] }); await r.ops.pin(['hub'], true); h.go(); await p; assert.equal(r.doc().nodes.size, 6); assert.equal(r.doc().nodes.has('x'), false); assert.ok(r.doc().pins.has('hub')); assert.deepEqual(r.history.list().labels, ['removing 1 node', 'pinning hub', 'expanding hub']);
});
test('stale answers change nothing: cancel, removed node, replaced graph, other source, undo', async () => {
  const cases = { cancel: r => r.ops.cancel(), removed: r => r.ops.remove({ nodes: ['hub'], edges: [] }), replaced: r => r.ops.replace(D.emptyDoc()), source: r => { r.src.id = 'other'; }, undo: r => r.history.undo() };
  for (const [name, act] of Object.entries(cases)) {
    const r = star(5), h = held(), real = r.answers['/api/expand']; r.history.commit(D.setPins(r.doc(), ['hub'], true), 'pinning'); r.answers['/api/expand'] = async b => { await h.p; return real(b); };
    const p = r.ops.expand(['hub']); await act(r); const now = r.doc(), notes = r.notes.length, redo = r.history.canRedo; h.go(); const out = await p; assert.equal(out.reason, 'cancelled', name); assert.equal(r.doc(), now, name); assert.equal(r.notes.length, notes, name); assert.equal(r.history.canRedo, redo, name); assert.equal(r.ops.running, false, name); assert.equal(r.layouts.length, 0, name);
  }
  const r = star(5); r.answers['/api/expand'] = () => new Promise(() => {}); const p = r.ops.expand(['hub']); r.ops.cancel(); assert.equal((await p).reason, 'cancelled', 'cancel does not wait for a server that never answers'); assert.equal(r.calls[0].opts.signal.aborted, true);
});
test('a hub group removed while its page loads stays away, and so do its nodes', async () => {
  const r = star(60), h = held(), real = r.answers['/api/expand']; await r.ops.groupHub('hub'); const id = [...r.doc().hubs.keys()][0]; r.answers['/api/expand'] = async b => { await h.p; return real(b); };
  const p = r.ops.loadHub(id); await r.ops.remove({ nodes: [id], edges: [] }); h.go(); assert.equal((await p).reason, 'cancelled'); assert.equal(r.doc().nodes.size, 1); assert.equal(r.doc().hubs.size, 3);
});
test('a layout answer keeps what the user moved meanwhile and joins its own step', async () => {
  const h = held(), r = star(4, { arrange: async (req, hist) => { const pos = new Map([...hist.doc.pos].map(([id, p]) => [id, [p[0], p[1] + 5, p[2]]])); await h.p; return { ok: true, pos }; } }), p = r.ops.expand(['hub']); await tick(); assert.equal(r.ops.running, false);
  await r.ops.move(['n1'], new Map([['n1', [9, 9, 9]]]), { pin: 'n1' }); h.go(); await p; assert.deepEqual(r.doc().pos.get('n1'), [9, 9, 9]); assert.equal(r.doc().pos.get('hub')[1], 5); assert.equal(r.steps(), 2);
  r.history.undo(); assert.ok(r.doc().pos.get('n1')[1] > 4, 'the step before has the layout'); r.history.undo(); assert.deepEqual(r.doc().pos.get('hub'), [0, 0, 0]);
});
test('two layouts at once: the newer one wins, whichever ends first', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const hs = [held(), held()]; let k = 0; const r = rig({ nodes: [N('a'), N('b')], arrange: async (req, hist) => { const i = k++, ids = [...hist.doc.pos.keys()]; await hs[i].p; return { ok: true, pos: new Map(ids.map((id, j) => [id, [i + 1, j, 0]])) }; } });
    const p = [r.ops.runLayout(), r.ops.refreshLayout()]; for (const i of order) { hs[i].go(); await p[i]; } assert.deepEqual(r.doc().pos.get('b'), [2, 1, 0], String(order));
  }
});

test('P-50 P-25 remove: links go too, undo restores places, and a merged edge takes its relationships', async () => {
  const r = rig({ nodes: [N('a'), N('b'), N('c')], edges: [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'b', 'c')] }), before = D.hash(r.doc()); r.select(['b']); const out = await r.ops.remove(); assert.deepEqual(out.removed, { nodes: ['b'], edges: ['1', '2', '3'] }); assert.equal(D.counts(r.doc()).nodes, 2); assert.equal(r.said(), 'Removed 1 node'); assert.equal(r.notes[0].action.run.cmd, 'undo'); oneStep(r, before); r.history.undo();
  r.select([], ['2', '3']); await r.ops.remove(); assert.equal(r.doc().raw.size, 1); assert.equal(r.said(), 'Removed 2 edges'); r.select([]); assert.equal((await r.ops.remove()).reason, 'nothing');
});
test('P-55 remove filtered items', async () => {
  const r = rig({ nodes: [N('a'), N('b', 'B'), N('c', 'B')], edges: [E('1', 'a', 'b')] }); assert.equal((await r.ops.removeFiltered()).reason, 'nothing'); assert.equal(r.said(), 'No filtered items');
  await r.ops.setFilter('category', { name: 'B', shown: false }); await r.ops.removeFiltered(); assert.equal(r.said(), 'Removed 2 filtered nodes'); assert.equal(r.doc().nodes.size, 1); r.history.undo(); assert.equal(r.doc().nodes.size, 3);
});
test('P-23 pin: mixed becomes all pinned, again none; and Hide', async () => {
  const r = rig({ nodes: [N('a'), N('b')] }); r.select(['a', 'b']); await r.ops.pin(['a'], true); await r.ops.pin(); assert.deepEqual([...r.doc().pins], ['a', 'b']); assert.equal(r.said(), 'Pinned'); await r.ops.pin(); assert.equal(r.doc().pins.size, 0); assert.equal(r.said(), 'Unpinned'); r.select([]); await r.ops.pin(); assert.equal(r.said(), 'Select a node to pin');
  await r.ops.hide(['a']); assert.ok(r.doc().gone.has('a')); await r.ops.showHidden(); assert.equal(r.doc().gone.size, 0); assert.equal((await r.ops.showHidden()).reason, 'nothing');
});
test('P-08 P-09 P-10 move: one step, one pin, and a group takes its members along', async () => {
  const r = rig({ nodes: [N('a', 'A', 0, { r: 1 }), N('b', 'A', 0, { r: 1 }), N('c')] }); await r.ops.move(['a', 'c'], new Map([['a', [1, 1, 1]], ['c', [2, 2, 2]]]), { pin: 'a' }); assert.equal(r.steps(), 1); assert.deepEqual([...r.doc().pins], ['a']); assert.equal((await r.ops.move(['a'], new Map([['a', [1, 1, 1]]]))).changed, false);
  await r.ops.setRule({ id: 'r', title: 'R', prop: 'r', categories: ['A'] }); const g = r.env.G().groups[0], a = r.doc().pos.get('a'), b = r.doc().pos.get('b'), mid = a.map((x, i) => (x + b[i]) / 2); await r.ops.move([g.id], new Map([[g.id, mid.map(x => x + 1)]]));
  r.doc().pos.get('a').forEach((x, i) => assert.ok(Math.abs(x - a[i] - 1) < 1e-9)); r.doc().pos.get('b').forEach((x, i) => assert.ok(Math.abs(x - b[i] - 1) < 1e-9));
});

test('P-27 copy, New, paste: nodes and links come back, edges-between joins the step, old nodes stand still', async () => {
  const s = source([N('a'), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c')]), r = rig({ nodes: [N('a', 'A', 1), N('b', 'A', 2)], edges: [E('1', 'a', 'b')], answers: s }); r.select(['a', 'b']); await r.ops.copy(); assert.equal(r.said(), 'Copied 2 nodes');
  await r.ops.replace(D.merge(D.emptyDoc(), { nodes: [N('c')], edges: [] }, { budget: r.limits }).doc); const at = r.doc().pos.get('c'); await r.ops.paste(); assert.deepEqual([...r.doc().raw.keys()], ['1', '2']); assert.deepEqual(r.doc().pos.get('c'), at); assert.deepEqual([...r.layouts.at(-1).only], ['a', 'b']); assert.equal(r.layouts.at(-1).fit, true); assert.equal(r.said(), 'Pasted 2 nodes'); assert.equal(r.steps(), 1);
  assert.equal((await r.ops.paste()).changed, false); assert.equal(r.steps(), 1); r.history.undo(); assert.deepEqual([...r.doc().nodes.keys()], ['c']); assert.equal(r.doc().raw.size, 0);
});
test('P-72 a search pick adds, links, selects and centres without a layout', async () => {
  const s = source([N('a'), N('b')], [E('1', 'a', 'b')]), r = rig({ nodes: [N('a', 'A', 1)], answers: s }), at = r.doc().pos.get('a'), before = D.hash(r.doc()); await r.ops.searchPick('node', s.full('b'));
  assert.deepEqual([...r.doc().nodes.keys()], ['a', 'b']); assert.equal(r.doc().raw.size, 1); assert.deepEqual([...r.sel().nodes], ['b']); assert.deepEqual(r.frames, [{ do: 'centre', ids: ['b'] }]); assert.equal(r.layouts.length, 0); assert.deepEqual(r.doc().pos.get('a'), at); assert.deepEqual(r.doc().pos.get('b'), [0.5, 0, 0]); oneStep(r, before);
  r.calls.length = 0; await r.ops.searchPick('node', s.full('a')); assert.equal(r.steps(), 1); assert.equal(r.calls.length, 0); assert.deepEqual([...r.sel().nodes], ['a']);
  await r.ops.setRule({ id: 'r', title: 'R', prop: 'k', categories: ['A'] }); r.history.facts(d => D.patchNodes(d, ['a', 'b'].map(id => ({ id, props: { k: 1 } })))); assert.equal(r.env.G().index.has('a'), false); await r.ops.searchPick('node', s.full('a')); assert.ok(r.env.G().index.has('a'), 'its group opens');
});
test('P-73 an edge pick adds both ends and the edge, or nothing', async () => {
  const e = { ...E('1', 'a', 'b'), sourceNode: N('a'), targetNode: N('b') }, r = rig(); await r.ops.searchPick('edge', e); assert.equal(r.doc().nodes.size, 2); assert.deepEqual([...r.sel().edges], ['1']); assert.deepEqual(r.frames[0].ids, ['a', 'b']); assert.equal(r.calls.length, 0); assert.equal(r.steps(), 1); assert.equal('sourceNode' in r.doc().raw.get('1'), false);
  await r.ops.searchPick('edge', E('1', 'a', 'b')); assert.equal(r.steps(), 1); const f = rig({ budget: { nodes: 1 } }); assert.equal((await f.ops.searchPick('edge', e)).reason, 'full'); assert.equal(f.doc().nodes.size, 0); assert.equal((await rig().ops.searchPick('edge', E('9', 'p', 'q'))).reason, 'nothing');
});
test('P-74 Add all: edges-between, the chosen layout and a fit, one step', async () => {
  const s = source([N('a'), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c')]), r = rig({ answers: s }), before = D.hash(r.doc()); await r.ops.setLayout({ name: 'hierarchical', orientation: 'LR' }); r.history.reset(r.doc()); const start = D.hash(r.doc());
  await r.ops.searchAdd('node', ['a', 'b', 'c'].map(s.full)); assert.equal(r.doc().raw.size, 2); const q = r.layouts[0]; assert.deepEqual([q.name, q.orientation, q.root, q.fit, q.only], ['hierarchical', 'LR', 'b', true, null]); assert.equal(r.doc().layout.root, 'b'); oneStep(r, start); assert.notEqual(before, start);
  await r.ops.searchAdd('node', []); assert.equal(r.said(), 'Nothing selected'); const x = rig({ answers: s }); await x.ops.searchAdd('edge', [{ ...E('1', 'a', 'b'), sourceNode: N('a'), targetNode: N('b') }]); assert.equal(x.doc().nodes.size, 2); assert.equal(x.steps(), 1);
});
test('edges-between: a failure keeps the nodes, a removed link stays away, a late undo is respected', async () => {
  const s = source([N('a'), N('b')], [E('1', 'a', 'b')]), r = rig({ nodes: [N('a')], answers: { ...s, '/api/edges-between': () => { throw new Error('slow'); } } }); const out = await r.ops.searchPick('node', N('b')); assert.equal(out.changed, true); assert.equal(r.doc().nodes.size, 2); assert.equal(r.said(), 'slow'); assert.equal(r.notes.at(-1).error, true);
  const h = held(), x = rig({ nodes: [N('a'), N('b')], edges: [E('1', 'a', 'b')], answers: { ...s, '/api/edges-between': async () => { await h.p; return { edges: [E('1', 'a', 'b'), E('2', 'c', 'a')] }; } } }), p = x.ops.searchPick('node', N('c')); await tick(); await x.ops.remove({ nodes: [], edges: ['1'] }); h.go(); await p; assert.deepEqual([...x.doc().raw.keys()], ['2']); x.history.undo(); assert.deepEqual([...x.doc().raw.keys()], ['1', '2']); x.history.undo(); assert.deepEqual([...x.doc().raw.keys()], ['1']); assert.equal(x.doc().nodes.size, 2);
  const g = held(), u = rig({ nodes: [N('a')], answers: { ...s, '/api/edges-between': async () => { await g.p; return { edges: [E('1', 'a', 'b')] }; } } }), w = u.ops.searchPick('node', N('b')); await tick(); u.history.undo(); g.go(); await w; assert.equal(u.doc().nodes.size, 1); u.history.redo(); assert.equal(u.doc().raw.size, 1);
});

test('P-94 P-95 a query adds, links, lays out, fits and turns Focus on, in one step', async () => {
  const s = source([N('a'), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c')]); s['/api/cypher'] = { nodes: [N('a'), N('b')], edges: [E('1', 'a', 'b')], columns: [], rows: [], truncation: { message: null, reasons: [] } };
  const r = rig({ nodes: [N('c')], answers: s }), before = D.hash(r.doc()); await r.ops.runQuery({ name: 'Q', kind: 'cypher', cypher: 'MATCH' }); assert.deepEqual(r.calls.map(c => c.path), ['/api/cypher', '/api/edges-between']); assert.equal(r.sent('/api/cypher')[0].query, 'MATCH'); assert.equal(r.doc().raw.size, 2); assert.equal(r.doc().result.on, 'query'); assert.deepEqual([...r.doc().result.query.nodes], ['a', 'b']); assert.deepEqual([...r.doc().result.query.edges], ['1']); assert.equal(r.layouts[0].fit, true); assert.equal(r.said(), 'Added 2 nodes from the query'); oneStep(r, before);
  assert.equal((await r.ops.runQuery('MATCH')).changed, false); assert.equal(r.steps(), 1);
  r.answers['/api/cypher'] = { nodes: [], edges: [], truncation: { reasons: [] } }; await r.ops.runQuery('x'); assert.equal(r.said(), 'The query returned no nodes.'); r.answers['/api/cypher'] = () => { throw new Error('Write clauses are refused'); }; assert.equal((await r.ops.runQuery('CREATE (n)')).message, 'Write clauses are refused'); assert.equal(r.steps(), 1);
  r.limits.nodes = 3; assert.equal((await r.ops.runQuery('x')).reason, 'full'); await tick(); assert.equal(r.asked[0].args.why, 'No room for query results.');
});
test('P-95 preview changes nothing, shows 20 rows, and only the newest answer counts', async () => {
  const s = source(Array.from({ length: 30 }, (_, i) => N(`x${i}`)), []), r = rig({ answers: s }), doc = r.doc(), p = await r.ops.preview('MATCH'); assert.deepEqual([p.ok, p.nodes, p.rows.length, p.total, p.columns], [true, 30, 20, 30, ['n']]); assert.equal(r.doc(), doc);
  const h = held(); r.answers['/api/cypher'] = async b => { if (b.query === 'old') await h.p; return { nodes: [], edges: [], rows: [[b.query]], columns: ['q'] }; }; const old = r.ops.preview('old'), now = await r.ops.preview('new'); h.go(); assert.deepEqual(now.rows, [['new']]); assert.deepEqual([(await old).ok, (await old).message], [false, null]);
  r.answers['/api/cypher'] = () => { throw new Error('refused'); }; assert.equal((await r.ops.preview('CREATE')).message, 'refused');
});
test('P-97 P-117 GraphQL: no edges-between, Focus unchanged; Cypher refuses with the reason', async () => {
  const r = rig({ kind: 'graphql', nodes: [N('z')], answers: { '/api/graphql': { nodes: [{ ...N('a'), degree: null }, { ...N('b'), degree: null, partial: true }], edges: [E('1', 'a', 'b', 'related')], truncation: { message: null, reasons: [] } } } }); await r.ops.runQuery({ name: 'W', kind: 'graphql', graphql: 'query {}', variables: { a: 1 } });
  assert.deepEqual(r.calls.map(c => c.path), ['/api/graphql']); assert.deepEqual([r.calls[0].body.document, r.calls[0].body.variables], ['query {}', { a: 1 }]); assert.equal(r.doc().result.on, null); assert.equal(r.said(), 'Added 2 nodes and 1 edge from the query'); assert.equal(r.doc().nodes.get('a').degree, null);
  assert.equal((await r.ops.runQuery('MATCH')).reason, 'refused'); assert.match(r.said(), /^Cypher runs on the Neo4j source/); assert.equal((await r.ops.preview('MATCH')).ok, false); await r.ops.searchPick('node', N('q')); assert.equal(r.calls.length, 1);
  await r.ops.searchPick('edge', { ...E('x', 'b', 'a', 'related'), sourceNode: N('b'), targetNode: N('a') }); assert.deepEqual([...r.sel().edges], ['1'], 'the link that stands for the pair');
});
test('P-82 a partial node is read once, without an undo step, and Retry reads again', async () => {
  let n = 0; const r = rig({ kind: 'graphql', nodes: [{ ...N('w'), degree: null, partial: true }], answers: { '/api/nodes': () => { if (!n++) throw new Error('late'); return { nodes: [{ id: 'w', props: { a: 1 }, category: 'VM', degree: null }] }; } } }), p = r.ops.loadProps('w'); assert.deepEqual(r.ops.propsState('w'), { pending: true }); assert.equal((await r.ops.loadProps('w')).reason, 'busy'); await p; assert.deepEqual(r.ops.propsState('w'), { error: 'late' });
  await r.ops.loadProps('w'); assert.equal(n, 1); await r.ops.retryProps('w'); assert.equal(n, 2); const w = r.doc().nodes.get('w'); assert.deepEqual([w.props, w.partial, w.category, w.degree, w.labels], [{ a: 1 }, false, 'VM', null, ['A']]); assert.equal(r.ops.propsState('w'), null); assert.equal(r.steps(), 0); await r.ops.loadProps('w'); assert.equal(n, 2);
});
test('P-40 nodes that came without a degree get it in the background', async () => {
  const s = source([N('a'), N('b')], [E('1', 'a', 'b')]), item = N('b'); delete item.degree; const r = rig({ nodes: [N('a', 'A', 1)], answers: s }); await r.ops.searchPick('node', item); await tick(); assert.equal(r.doc().nodes.get('b').degree, 1); assert.equal(r.steps(), 1);
});

test('P-51 P-52 P-53 P-56 P-59 P-60 P-68 filters, groups and Focus are one step each', async () => {
  const r = rig({ nodes: [N('a', 'A', 0, { k: 'x|y', n: 1 }), N('b', 'A', 0, { k: 'x|y', n: 5 }), N('c', 'B')], edges: [E('1', 'a', 'b'), E('2', 'a', 'b')] }), o = r.ops; let k = 0; const step = async p => { assert.equal((await p).changed, true); assert.equal(r.steps(), ++k); };
  await step(o.setFilter('value', { category: 'A', prop: 'k', value: 'x|y', shown: false })); assert.equal(D.greyItems(r.doc()).nodes.length, 2); await step(o.setFilter('range', { category: 'A', prop: 'n', min: 1.37, max: null })); await step(o.setFilter('type', { name: 'T', shown: false })); await step(o.resetFilters()); assert.equal((await o.resetFilters()).changed, false);
  await step(o.setFilter('family', { name: r.style.familyOf('B'), shown: false })); await step(o.setRule({ id: 'r', title: 'K', prop: 'k', categories: ['A'] })); const g = r.env.G().groups[0].id; await step(o.expandDefault(g)); assert.equal(r.env.G().groups[0].open, true); await step(o.setAllGroups(false)); await step(o.setEdgeGroup('T', true)); await step(o.setRule(null));
  await o.toggleFocus(); assert.equal(r.said(), 'Run a query to focus its result'); assert.equal(r.steps(), k); await step(o.focusNeighbors(['a'])); assert.equal(r.doc().result.on, 'neighbors'); await step(o.focusNeighbors(['a'])); assert.equal(r.doc().result.on, null);
  assert.equal((await o.setFilter('nonsense', {})).reason, 'error', 'ops never reject');
});
test('P-63 P-65 P-66 P-67 run layout: one step, the root is kept, radial has a limit', async () => {
  const r = rig({ nodes: [N('a'), N('b'), N('c')], edges: [E('1', 'a', 'b'), E('2', 'b', 'c')] }); await r.ops.setLayout({ name: 'radial' }); await r.ops.runLayout(); assert.equal(r.layouts[0].root, 'b'); assert.equal(r.doc().layout.root, 'b'); assert.deepEqual(r.history.list().labels, ['the layout choice', 'running the layout']); r.select(['c']); await r.ops.refreshLayout(); assert.equal(r.layouts[1].root, 'b', 'saved before selected'); await r.ops.setRoot(); assert.equal(r.doc().layout.root, 'c');
  r.history.reset(D.setPins(D.setLayout(r.doc(), { name: 'force' }), ['a'], true)); const at = r.doc().pos.get('a'); await r.ops.runLayout(); assert.deepEqual(r.doc().pos.get('a'), at, 'a pinned node stands still'); assert.ok(r.busy.some(b => b.label === 'Laying out…'));
  const big = rig({ nodes: Array.from({ length: 1501 }, (_, i) => N(`b${i}`)) }); await big.ops.setLayout({ name: 'radial' }); assert.equal((await big.ops.runLayout()).reason, 'refused'); assert.equal(big.layouts.length, 0); assert.equal((await rig().ops.runLayout()).changed, false);
  const failing = rig({ nodes: [N('a')], arrange: () => { throw new Error('no worker'); } }); assert.equal((await failing.ops.runLayout()).ok, false); assert.equal(failing.steps(), 0); assert.equal(failing.busy.at(-1).label, null);
});
test('a picture is chosen and laid out in one step, and one undo gives the former places and name', async () => {
  const r = rig({ nodes: [N('a'), N('b'), N('c')], edges: [E('1', 'a', 'b'), E('2', 'b', 'c')] }), was = r.doc(), at = r.steps(); assert.equal((await r.ops.pickLayout({ name: 'layers' })).changed, true); assert.equal(r.steps(), at + 1); assert.equal(r.doc().layout.name, 'layers'); assert.notDeepEqual(r.doc().pos, was.pos); assert.equal(r.history.list().labels.at(-1), 'the Layers layout');
  r.history.undo(); assert.deepEqual(r.doc().pos, was.pos); assert.equal(r.doc().layout.name, was.layout.name);
});
test('the newest picture wins: one step. One that fails leaves none', async () => {
  const wait = [], r = rig({ nodes: [N('a'), N('b')], arrange: req => new Promise(ok => wait.push(() => ok({ ok: req.name === 'layers', pos: new Map([['a', [9, 9, 9]]]), root: null }))) }), at = r.steps(), was = r.doc();
  const one = r.ops.pickLayout({ name: 'families' }); assert.equal(r.doc().layout.name, 'families'); const two = r.ops.pickLayout({ name: 'layers' }); await tick(); assert.equal(r.steps(), at + 1); wait.forEach(f => f()); await one; await tick(); wait.forEach(f => f()); assert.ok((await two).changed); assert.ok(!(await one).changed); assert.equal(r.steps(), at + 1); assert.equal(r.doc().layout.name, 'layers'); assert.deepEqual(r.doc().pos.get('a'), [9, 9, 9]);
  const bad = r.ops.pickLayout({ name: 'sphere' }); await tick(); wait.at(-1)(); assert.ok(!(await bad).changed); assert.equal(r.steps(), at + 1); assert.equal(r.doc().layout.name, 'layers'); r.history.undo(); assert.deepEqual(r.doc().pos, was.pos); assert.equal(r.doc().layout.name, 'force');
  const back = r.ops.pickLayout({ name: 'families' }); await tick(); r.history.undo(); wait.at(-1)(); await back; assert.equal(r.steps(), at); assert.ok(!r.history.canRedo, 'undone while it worked: nothing to redo'); assert.equal(r.doc().layout.name, 'force');
});
test('a star begins at the selected node, also when another is saved; the same press twice is one', async () => {
  const r = rig({ nodes: [N('a'), N('b'), N('c')], edges: [E('1', 'a', 'b'), E('2', 'b', 'c')] }); r.history.reset(D.setLayout(r.doc(), { root: 'a' })); r.select(['c']); await r.ops.pickLayout({ name: 'radial' }); assert.equal(r.layouts[0].root, 'c'); assert.equal(r.doc().layout.root, 'c');
  assert.ok(!(await r.ops.pickLayout({ name: 'radial' })).changed); assert.equal(r.layouts.length, 1); r.select([]); await r.ops.pickLayout({ name: 'hierarchical' }); assert.equal(r.layouts[1].root, 'c', 'the saved one'); const n = r.steps(); assert.equal((await rig().ops.pickLayout({ name: 'layers' })).changed, false); assert.equal(r.steps(), n);
});
test('P-103 replace: New clears the history, a scene can be undone, its layout is in the step', async () => {
  const r = star(3); await r.ops.expand(['hub']); const next = D.merge(D.emptyDoc(), { nodes: [N('q')], edges: [] }, { budget: r.limits }).doc; r.layouts.length = 0; await r.ops.replace(next, { undoable: true, label: 'opening Accounts', arrange: true }); assert.deepEqual(r.doc().pos.get('q'), [1, 0, 0]); assert.equal(r.steps(), 2); r.history.undo(); assert.equal(r.doc().nodes.size, 4); r.select(['hub']); await r.ops.replace(next, {}); assert.equal(r.history.canUndo, false); assert.equal(S.isEmpty(r.sel()), true); assert.deepEqual(r.frames.at(-1), { do: 'fit' });
});

// ---------- live: our own server.py and the running fixture Neo4j (GX_LIVE=1). Read-only -----------
test('live: P-39 to P-49 P-72 P-74 P-94 P-95 every request against server.py', { skip: process.env.GX_LIVE !== '1' && 'set GX_LIVE=1' }, async t => {
  const { spawn } = await import('node:child_process'), { createServer } = await import('node:net'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { fileURLToPath } = await import('node:url');
  const root = fileURLToPath(new URL('../../', import.meta.url)), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gx-ops-')), port = await new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const start = "import runpy, socket, sys; socket.getfqdn = lambda name='': name or 'localhost'; sys.argv = sys.argv[1:]; sys.path.insert(0, sys.argv[0].rpartition('/')[0]); runpy.run_path(sys.argv[0], run_name='__main__')"; // as START in tools/quest.py
  const conf = { ...process.env, HOST: '127.0.0.1', PORT: String(port), QUIET: '1', GX_CONFIG: path.join(folder, 'gx.local.json'), GX_CACHE_DIR: path.join(folder, 'cache') }; delete conf.GX_QUERIES;
  const server = spawn(path.join(root, '.venv/bin/python'), ['-c', start, path.join(root, 'server.py')], { cwd: root, env: conf, stdio: 'ignore' }); t.after(() => { server.kill(); fs.rmSync(folder, { recursive: true, force: true }); });
  const ask = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
  let cfg; for (let i = 0; i < 120 && !cfg; i++) cfg = await ask('/api/styles').catch(() => new Promise(ok => { setTimeout(ok, 500); })); assert.ok(cfg, 'the server did not start');
  const status = await ask('/api/status'), limits = applyBudget(status.budget, { nodes: 600, edges: 1500 }); assert.equal(limits.max.nodes <= 600, true);
  const live = more => { const r = rig({ budget: { ...limits, expand_limit: 20, ...more } }); r.env.api = async (p, b) => { r.calls.push({ path: p, body: b }); return ask(p, b); }; return r; };
  const r = live(), log = [];
  await r.ops.searchAdd('node', (await ask('/api/search?type=node&limit=5&q=AWSID')).nodes); assert.ok(r.doc().nodes.size >= 1); log.push(`search: ${r.said()}`);
  const top = (await ask('/api/cypher', { query: 'MATCH (n) WITH n, COUNT { (n)--() } AS d ORDER BY d DESC LIMIT 1 RETURN n' })).nodes[0]; await r.ops.replace(D.emptyDoc()); await r.ops.searchPick('node', top); assert.ok(top.degree > 20);
  await r.ops.expandDefault(top.id); assert.ok(r.doc().hubs.size > 0); assert.equal(D.hiddenCount(r.doc(), top.id), 0); log.push(`hub: ${r.said()}`);
  const big = [...r.doc().hubs.values()].sort((a, b) => b.count - a.count)[0], was = new Map(r.doc().pos), out = await r.ops.expandDefault(big.id); assert.equal(out.ok, true); assert.equal(r.doc().hubs.get(big.id)?.count ?? 0, Math.max(0, big.count - out.added.nodes.length)); for (const [id, p] of was) if (r.doc().pos.has(id)) assert.deepEqual(r.doc().pos.get(id), p); log.push(`page: ${r.said()}`);
  for (const e of r.doc().raw.values()) assert.ok(r.doc().nodes.has(e.source) && r.doc().nodes.has(e.target));
  const n = r.steps(); await r.ops.collapseHub(top.id); assert.equal(r.steps(), n + 1); log.push(`collapse: ${r.said()}`); r.history.undo(); assert.ok(r.doc().nodes.size > 1);
  const x = live(); await x.ops.searchPick('node', top); const s = await x.ops.neighbors([top.id]), [cat] = Object.entries(s.categories).sort((a, b) => a[1] - b[1])[0]; x.dialogs['selective-expand'] = { categories: [cat], types: null, limit: 5, order: 'most' }; const some = await x.ops.selective([top.id]); assert.ok(some.added.nodes.length > 0 && some.added.nodes.length <= 5); assert.ok(some.added.nodes.every(id => x.doc().nodes.get(id).category === cat)); log.push(`selective: ${x.said()}`);
  await x.ops.expand([...x.doc().nodes.keys()]); log.push(`several: ${x.said()}`); assert.equal(D.counts(x.doc()).nodes <= x.limits.nodes, true);
  const queries = (await ask('/api/queries')).filter(q => q.builtin); assert.equal(queries.length, 9); let ran = 0;
  for (const q of queries) { const z = live(); const a = await z.ops.runQuery(q); assert.ok(a.ok || a.reason === 'nothing', `${q.name}: ${a.message}`); if (!a.ok) assert.equal((await ask('/api/cypher', { query: q.cypher })).nodes.length, 0); if (a.ok) { ran++; assert.equal(z.doc().result.on, 'query'); assert.equal(z.steps(), 1); const ids = [...z.doc().nodes.keys()], all = ids.length > 1 ? (await ask('/api/edges-between', { ids })).edges : []; assert.ok(all.every(e => z.doc().raw.has(e.id)) || z.doc().raw.size >= 1500); } log.push(`${q.name}: ${z.said()}`); } assert.ok(ran > 0);
  const p = await r.ops.preview('MATCH (n) RETURN n LIMIT 30'); assert.deepEqual([p.ok, p.nodes, p.rows.length, p.total], [true, 30, 20, 30]); const no = await r.ops.preview('CREATE (n) RETURN n'); assert.equal(no.ok, false); assert.ok(no.message); log.push(`CREATE: ${no.message}`); assert.equal((await r.ops.runQuery('CREATE (n) RETURN n')).reason, 'error');
  const small = live({ nodes: 12, expand_limit: 10, lru: true }); await small.ops.searchPick('node', top); await small.ops.expand([top.id]); await small.ops.expand([top.id]); assert.ok(D.counts(small.doc()).nodes <= 12); assert.ok(small.doc().nodes.has(top.id)); assert.match(small.said(), /Dropped/); log.push(`LRU: ${small.said()}`); small.limits.lru = false; await small.ops.expand([top.id]); await small.ops.expand([top.id]); await tick(); assert.equal(small.asked.at(-1).name, 'canvas-full');
  console.log(log.join('\n'));
});
