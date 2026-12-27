// The modules together, wired as main.js has to wire them (interfaces, sections 2, 10.3 and 13).
// Every command a list gives out is run here on the real modules, so an argument that does not fit shows up.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../../static/vr/doc.js';
import * as S from '../../static/vr/select.js';
import { createStyle } from '../../static/vr/style.js';
import { createStore } from '../../static/vr/store.js';
import { createOps } from '../../static/vr/ops.js';
import { createInput } from '../../static/vr/input.js';
import { createBrush, createLasso, createPull } from '../../static/vr/tools.js';
import { commandList, expandItems, menu, strip } from '../../static/vr/menus.js';
import { CUES } from '../../static/vr/feedback.js';

const CFG = { categories: {}, edges: { default_color: '#7a7a7a' }, families: [{ id: 'identity', label: 'Identity', color: '#123456' }], fallback_caption: ['name'] };
const CATS = ['AWSUser', 'AWSRole', 'S3Bucket', 'Other'];
const FEATURES = ['graphql', 'validate', 'saveQuery', 'importQuery', 'source', 'cacheRefresh', 'diagnostics', 'saveBudget'];
const tick = () => new Promise(ok => { setTimeout(ok, 0); });
const memory = () => { const m = new Map(); return { get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: k => m.delete(k) }; };
function random(seed) { let s = seed * 7919 + 1; const next = () => (s = (s * 16807) % 2147483647) / 2147483647; return { next, int: n => Math.floor(next() * n), pick: a => a[Math.floor(next() * a.length)] }; }

/** A source that answers as server.py does. */
function source(count, links, seed = 3) {
  const r = random(seed), nodes = Array.from({ length: count }, (_, i) => ({ id: `n${i}`, labels: [CATS[i % 4]], category: CATS[i % 4], props: { name: `node ${i}`, region: `r|${i % 3}`, size: i } }));
  const edges = Array.from({ length: links }, (_, i) => ({ id: `e${i}`, type: `T${i % 3}`, source: `n${r.int(8)}`, target: `n${r.int(count)}`, props: { w: i } })), byId = new Map(nodes.map(n => [n.id, n]));
  const degree = id => edges.filter(e => e.source === id || e.target === id).length, full = id => ({ ...byId.get(id), degree: degree(id) });
  const near = (ids, visible) => { const out = new Map(), known = new Set([...visible, ...ids]); for (const e of edges) for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) if (ids.includes(a) && !known.has(b)) out.set(b, [...(out.get(b) || []), e.type]); return out; };
  return {
    full, '/api/neighbors': ({ ids, visible }) => { const s = { total: 0, categories: {}, types: {}, combos: {}, approximate: false, degree: ids.reduce((n, id) => n + degree(id), 0) }; for (const [id, [t]] of near(ids, visible)) { const c = byId.get(id).category; s.total++; s.categories[c] = (s.categories[c] || 0) + 1; s.types[t] = (s.types[t] || 0) + 1; (s.combos[c] ||= {})[t] = (s.combos[c][t] || 0) + 1; } return s; },
    '/api/expand': ({ ids, visible, categories, types, limit, q }) => { const all = [...near(ids, visible)].filter(([id, [t]]) => (!categories || categories.includes(byId.get(id).category)) && (!types || types.includes(t)) && (!q || byId.get(id).props.name.includes(q))).map(([id]) => id), page = all.slice(0, limit), seen = new Set([...visible, ...page]); return { nodes: page.map(full), edges: edges.filter(e => seen.has(e.source) && seen.has(e.target)), more: all.length > page.length, truncation: { message: null, reasons: [] } }; },
    '/api/edges-between': ({ ids }) => ({ edges: edges.filter(e => ids.includes(e.source) && ids.includes(e.target)), truncation: { message: null, reasons: [] } }),
    '/api/nodes': ({ ids }) => ({ nodes: ids.map(full) }), '/api/cypher': () => ({ nodes: nodes.slice(0, 20).map(n => full(n.id)), edges: [], columns: ['n'], rows: [], truncation: { message: null, reasons: [] } }),
  };
}

/** What main.js has to be around the modules, without a headset. main = the commands that only main can run. */
function desk({ start = 12, limits = {}, slow = false, seed = 3 } = {}) {
  const src = source(60, 150, seed), style = createStyle({ cfg: CFG }), history = D.createHistory(), store = createStore({ backend: memory() }), notes = [], main = [], frames = [], errors = [], dialogs = { 'selective-expand': { categories: null, types: null, limit: 5, order: 'most' }, 'hub-filter': { q: 'node 1' }, 'canvas-full': null };
  const budget = { nodes: 2000, edges: 5000, expand_limit: 6, cypher_limit: 500, lru: false, ...limits }, W = { path: null, layouts: 0 }; let sel = S.EMPTY, G = null;
  const env = {
    history, style, store, budget: () => budget, source: () => ({ id: 'neo', kind: 'neo4j', label: 'Neo4j' }), prefs: () => store.prefs(), words: () => ({ doubleTap: 'Double tap' }), viewCentre: () => [0, 0, 0],
    api: async (path, body) => { if (slow) await tick(); return structuredClone(src[path](structuredClone(body))); },
    G: () => (G?.doc === history.doc ? G : (G = D.derive(history.doc, { look: style }))), sel: () => sel, setSel: s => { sel = s; },
    arrange: async req => { const from = history.doc.pos; W.layouts++; if (slow) { await tick(); await tick(); } return { ok: true, root: req.root ?? undefined, pos: new Map([...from].filter(([id]) => !req.only || req.only.has(id)).map(([id, p]) => [id, [p[0] + 0.1, p[1], p[2] - 0.1]])) }; },
    frame: f => frames.push(f), ask: async name => dialogs[name] ?? null, busy() {},
    say: n => { notes.push(n); if (n.error) errors.push(n.text); assert.ok(typeof n.text === 'string' && n.text); if (n.cue) assert.ok(CUES[n.cue], `no such cue: ${n.cue}`); if (n.action) assert.ok(TABLE[n.action.run.cmd]); },
  };
  const ops = createOps(env); history.reset(D.merge(D.emptyDoc(), { nodes: Array.from({ length: start }, (_, i) => src.full(`n${i}`)), edges: src['/api/edges-between']({ ids: Array.from({ length: start }, (_, i) => `n${i}`) }).edges }, { budget: { nodes: 1e4, edges: 1e4 } }).doc);
  const d = { env, ops, history, store, style, notes, main, frames, errors, dialogs, src, budget, W, get sel() { return sel; }, set sel(s) { sel = s; }, get G() { return env.G(); }, get doc() { return history.doc; } };
  d.run = async c => { const f = TABLE[c.cmd]; if (!f) throw new Error(`unknown command: ${c.cmd}`); const out = await f(d, c.args || {}); sel = S.prune(env.G(), sel); return out; };
  d.menuEnv = more => ({ G: d.G, sel, S: { source: env.source(), sources: [env.source(), { id: 'wiz', kind: 'graphql', label: 'Wiz' }], queries: [{ id: 'q1', name: 'Twenty', kind: 'cypher', cypher: 'MATCH (n) RETURN n' }], view: store.view, budget, prefs: store.prefs(), path: W.path, ready: true }, theme: 'dark', gate: Object.fromEntries(FEATURES.map(f => [f, { ok: true, reason: '' }])), words: { doubleTap: 'Double tap' }, graphqlName: 'Wiz', canPaste: !!store.clip(), history: history.list(), ...more });
  return d;
}
const pick = fn => (d, a) => { d.sel = fn(d.G, d.sel, a); };
const mains = Object.fromEntries('goto path.from path.find path.end search.advanced cypher.open panel dialog tool peel close fit locate minimap theme help commands search exit zoom centre walk bring pref panels.back source.switch cache.refresh cache.clear query.edit query.duplicate query.delete query.import query.restore query.export model.open view.new view.save view.saveAs view.open view.delete view.autosave export.data export.image link.save link.open clip.text style.reset shot.take select.restore pocket.put'.split(' ').map(c => [c, (d, a) => { d.main.push([c, a]); }]));
/** The command table of section 10.3 as calls. This is also what main.run() has to look like. */
const TABLE = {
  ...mains,
  undo: d => { const s = d.history.undo(); if (s?.sel && !S.isEmpty(s.sel)) d.sel = s.sel; }, redo: d => { d.history.redo(); }, 'history.jump': (d, a) => { d.history.jump(a.steps); },
  'select.only': pick((G, sel, a) => S.only(a)), 'select.add': pick((G, sel, a) => S.add(sel, a)), 'select.toggle': pick((G, sel, a) => S.toggle(G, sel, a.target)), 'select.grow': pick((G, sel, a) => S.grow(G, sel, a.target)),
  'select.all': pick(S.all), 'select.addAll': pick(S.addAll), 'select.leaf': pick(S.leaf), 'select.isolated': pick(S.isolated), 'select.invert': pick(S.invert), 'select.ends': pick(S.ends), 'select.clear': pick(() => S.EMPTY),
  'select.category': pick((G, sel, a) => S.byCategory(G, a.name)), 'select.type': pick((G, sel, a) => S.byType(G, a.name)), 'select.value': pick((G, sel, a) => S.byValue(G, a.category, a.prop, a.value)),
  'select.neighbors': pick((G, sel, a) => S.add(sel, S.neighbors(G, S.only({ nodes: a.ids }), a.category))),
  'expand.default': (d, a) => d.ops.expandDefault(a.id), 'expand.selection': d => d.ops.expandSelection(), 'expand.branch': (d, a) => d.ops.expandBranch(a.ids, a.category), 'expand.more': (d, a) => d.ops.selective(a.ids, a.category),
  'hub.load': (d, a) => d.ops.loadHub(a.id, { n: a.n }), 'hub.filter': (d, a) => d.ops.filterHub(a.id), 'hub.collapse': (d, a) => d.ops.collapseHub(a.id),
  'group.toggle': (d, a) => d.ops.toggleGroup(a.id), 'groups.all': (d, a) => d.ops.setAllGroups(a.open), 'group.rule': (d, a) => d.ops.setRule(a.rule), 'rule.add': (d, a) => d.ops.setRule(d.store.addRule(a).rule), edgegroup: (d, a) => d.ops.setEdgeGroup(a.type, a.on),
  remove: (d, a) => d.ops.remove(a.items), 'remove.filtered': d => d.ops.removeFiltered(), pin: (d, a) => d.ops.pin(a.ids, a.on), hide: (d, a) => d.ops.hide(a.ids), 'show.hidden': d => d.ops.showHidden(), copy: d => d.ops.copy(), paste: d => d.ops.paste(),
  'filter.category': (d, a) => d.ops.setFilter('category', a), 'filter.type': (d, a) => d.ops.setFilter('type', a), 'filter.family': (d, a) => d.ops.setFilter('family', a), 'filter.value': (d, a) => d.ops.setFilter('value', a), 'filter.range': (d, a) => d.ops.setFilter('range', a), 'filter.reset': d => d.ops.resetFilters(),
  'layout.set': (d, a) => d.ops.setLayout(a), 'layout.root': (d, a) => d.ops.setRoot(a.id), 'layout.run': d => d.ops.runLayout(), 'layout.refresh': d => d.ops.refreshLayout(), 'focus.toggle': d => d.ops.toggleFocus(), 'focus.neighbors': (d, a) => d.ops.focusNeighbors(a.ids),
  'search.pick': (d, a) => d.ops.searchPick(a.kind, a.item), 'search.addMany': (d, a) => d.ops.searchAdd(a.kind, a.items), 'query.run': (d, a) => d.ops.runQuery({ id: a.id, name: 'Twenty', kind: 'cypher', cypher: 'MATCH (n) RETURN n' }), 'cypher.add': (d, a) => d.ops.runQuery(a.text),
};
const flat = items => items.flatMap(i => [i, ...(Array.isArray(i.sub) ? flat(i.sub) : [])]);
const row = (items, id) => flat(items).find(i => i.id === id);
const target = (d, id) => ({ on: 'node', key: `node/${id}`, id, ids: [], kind: d.doc.hubs.has(id) ? 'hub' : d.doc.nodes.has(id) ? 'node' : 'group' });
/** Everything an undo has to bring back. What the source told us, and a hub's remembered filter, are facts and stay. */
const picture = doc => D.hash({ ...doc, nodes: new Map([...doc.nodes].map(([id, n]) => [id, { ...n, degree: null }])), hubs: new Map([...doc.hubs].map(([id, h]) => [id, { ...h, filter: '' }])) });
function sound(doc, budget) {
  for (const e of doc.raw.values()) assert.ok(doc.nodes.has(e.source) && doc.nodes.has(e.target)); for (const id of [...doc.nodes.keys(), ...doc.hubs.keys()]) assert.ok(doc.pos.get(id)?.every(Number.isFinite), `no place for ${id}`);
  assert.equal(doc.pos.size, doc.nodes.size + doc.hubs.size); for (const id of [...doc.pins, ...doc.gone]) assert.ok(doc.pos.has(id)); const c = D.counts(doc); assert.ok(c.nodes <= budget.nodes && c.edges <= budget.edges);
}

// ---------- commands --------------------------------------------------------------------
test('P-30 P-33 P-35 P-36 P-37 P-38 P-112 every command of every list runs on the modules', async () => {
  const fresh = async () => {
    const d = desk({ start: 24 }); await d.ops.groupHub('n0'); await d.ops.setRule({ id: 'g', title: 'Region', prop: 'region', categories: ['Other'] }); await d.ops.setEdgeGroup('T1', true); await d.ops.setFilter('category', { name: 'S3Bucket', shown: false }); await d.ops.setFilter('value', { category: 'AWSRole', prop: 'region', value: 'r|1', shown: false });
    d.sel = S.only({ nodes: ['n1', 'n4'], edges: [[...d.doc.raw.keys()][0]] }); await d.ops.copy(); return d;
  };
  const lists = d => { const e = d.menuEnv(), g = d.G, hub = [...d.doc.hubs.keys()][0], c = g.curves.find(x => x.kind === 'edge' || x.kind === 'merged'), m = (k, t) => menu(k, e, t); return [
    ...['main', 'background', 'gear', 'queries', 'selection-expand'].map(k => m(k)), m('node', target(d, 'n1')), m('hub', target(d, hub)), ...(g.groups.length ? [m('group', target(d, g.groups[0].id))] : []), m('edge', { on: 'link', key: `link/${c.key}`, id: c.key, ids: c.ids, kind: null }),
    strip(e), commandList(e), expandItems(['n1'], d.src['/api/neighbors']({ ids: ['n1'], visible: [...d.doc.nodes.keys()] }), e), expandItems(['n1'], null, e), D.filterChips(d.doc).map(x => ({ run: x.clear }))]; };
  const first = await fresh(), all = lists(first), rows = l => flat(l).filter(i => i.run && !i.disabled); let ran = 0;
  assert.ok(first.G.groups.length, 'the fixture has a property group');
  for (let l = 0; l < all.length; l++) for (let i = 0; i < rows(all[l]).length; i++) {
    const d = await fresh(), it = rows(lists(d)[l])[i], before = d.history.list().at; const out = await d.run(it.run); await tick(); ran++;
    assert.deepEqual(d.errors, [], `${it.run.cmd} ${it.label}`); if (out) assert.ok(out.ok || ['nothing', 'refused'].includes(out.reason), `${it.run.cmd}: ${out.reason} ${out.message}`); sound(d.doc, d.budget);
    assert.ok(d.history.list().at - before <= 1, `${it.run.cmd} is one undo step at most`);
  }
  assert.ok(ran > 90, `${ran} commands`);
});
test('P-31 P-34 a select row selects as many nodes as it says', async () => {
  const d = desk(); d.sel = S.only({ nodes: ['n1'], edges: [[...d.doc.raw.keys()][0]] });
  for (const id of ['all', 'leaf', 'isolated', ...CATS.map(c => 'cat/' + c)]) { const it = row(row(menu('background', d.menuEnv()), 'select').sub, id); d.sel = S.only({ nodes: ['n2'], edges: [[...d.doc.raw.keys()][0]] }); await d.run(it.run); assert.equal(String(d.sel.nodes.size), it.right, id); assert.equal(d.sel.edges.size, 0); }
  for (const id of ['all', ...CATS.map(c => 'cat/' + c)]) { d.sel = S.only({ nodes: ['n1'] }); const it = row(row(menu('node', d.menuEnv(), target(d, 'n1')), 'select').sub, id); if (!it) continue; await d.run(it.run); assert.equal(String(d.sel.nodes.size - 1), it.right, id); assert.ok(d.sel.nodes.has('n1')); }
});
test('P-59 P-23 P-36 the arguments of a row do what its label says', async () => {
  const d = desk(); await d.run({ cmd: 'rule.add', args: { title: 'Region', prop: 'region', categories: CATS } }); assert.ok(d.G.groups.length && d.G.groups.every(g => !g.open)); const bg = () => menu('background', d.menuEnv());
  await d.run(row(bg(), 'expand-groups').run); assert.ok(d.G.groups.every(g => g.open)); await d.run(row(bg(), 'collapse-groups').run); assert.ok(d.G.groups.every(g => !g.open));
  const g = d.G.groups[0], open = row(menu('group', d.menuEnv(), target(d, g.id)), 'group'); assert.equal(open.label, 'Expand group'); await d.run(open.run); assert.ok(d.G.groups.find(x => x.id === g.id).open);
  const pin = () => row(menu('group', d.menuEnv(), target(d, g.id)), 'pin'); assert.equal(pin().label, 'Pin'); await d.run(pin().run); assert.deepEqual([...d.doc.pins].sort(), [...g.members].sort()); assert.equal(pin().label, 'Unpin'); await d.run(pin().run); assert.equal(d.doc.pins.size, 0);
  await d.run({ cmd: 'group.rule', args: { rule: null } }); const c = d.G.curves.find(x => !x.loop); d.sel = S.only({ edges: c.ids }); const edge = menu('edge', d.menuEnv(), { on: 'link', id: c.key, ids: c.ids });
  await d.run(row(edge, 'ends').run); assert.deepEqual([...d.sel.nodes].sort(), [d.G.nodes[c.a].id, d.G.nodes[c.b].id].sort()); await d.run(row(edge, 'remove').run); assert.ok(c.ids.every(id => !d.doc.raw.has(id)));
});
test('2.6 8 what removes something is marked danger, in every list, and nothing else is', () => {
  const d = desk(); d.sel = S.only({ nodes: ['n1'] }); const e = d.menuEnv(), c = d.G.curves[0], all = [menu('background', e), menu('node', e, target(d, 'n1')), menu('edge', e, { on: 'link', id: c.key, ids: c.ids }), menu('main', e), strip(e)].flatMap(flat);
  for (const i of all) if (i.run) assert.equal(!!i.danger, /^remove/.test(i.run.cmd), i.label); assert.ok(all.filter(i => i.danger).length >= 5);
  assert.ok(all.filter(i => i.run?.cmd === 'export.data' && i.id === 'export').every(i => i.run.args.selected === true)); assert.equal(row(menu('main', e), 'data').run.args.selected, false);
});
test('P-53 P-54 each filter chip takes away its own filter, also for values with |', async () => {
  const d = desk(), on = [['filter.category', { name: 'Other', shown: false }], ['filter.type', { name: 'T1', shown: false }], ['filter.value', { category: 'AWSUser', prop: 'region', value: 'r|1', shown: false }], ['filter.range', { category: 'AWSRole', prop: 'size', min: 2, max: 6.5 }]];
  for (const [cmd, args] of on) await d.run({ cmd, args }); assert.equal(D.filterChips(d.doc).length, 4); await d.run({ cmd: 'select.value', args: { category: 'AWSUser', prop: 'region', value: 'r|1' } }); assert.deepEqual([...d.sel.nodes], ['n4']);
  for (let n = 4; n > 0; n--) { assert.equal(D.filterChips(d.doc).length, n); await d.run(D.filterChips(d.doc)[0].clear); } assert.ok(!D.hasFilters(d.doc)); await d.run({ cmd: 'filter.family', args: { name: 'identity', shown: false } }); assert.deepEqual([...d.doc.filters.cats].sort(), ['AWSRole', 'AWSUser']);
});

// ---------- undo ------------------------------------------------------------------------
test('P-26 random work with late answers: undo and redo go through the same pictures', async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = random(seed), d = desk({ slow: true, seed, limits: seed % 3 ? {} : { nodes: 30, edges: 60, lru: seed % 2 === 0 } }), ids = () => [...d.doc.nodes.keys()], any = () => r.pick(ids()) ?? 'n0';
    const work = [
      () => ({ cmd: 'expand.default', args: { id: r.next() < 0.3 && d.doc.hubs.size ? [...d.doc.hubs.keys()][0] : any() } }), () => ({ cmd: 'expand.selection' }), () => ({ cmd: 'hub.collapse', args: { id: any() } }), () => ({ cmd: 'remove' }), () => ({ cmd: 'pin' }), () => ({ cmd: 'hide', args: { ids: [any()] } }), () => ({ cmd: 'show.hidden' }), () => ({ cmd: 'copy' }), () => ({ cmd: 'paste' }),
      () => ({ cmd: 'filter.category', args: { name: r.pick(CATS), shown: r.next() < 0.5 } }), () => ({ cmd: 'filter.range', args: { category: r.pick(CATS), prop: 'size', min: r.int(20), max: null } }), () => ({ cmd: 'remove.filtered' }), () => ({ cmd: 'group.rule', args: { rule: r.next() < 0.6 ? { id: 'g', title: 'R', prop: 'region', categories: CATS } : null } }), () => ({ cmd: 'groups.all', args: { open: r.next() < 0.5 } }),
      () => ({ cmd: 'edgegroup', args: { type: `T${r.int(3)}`, on: r.next() < 0.6 } }), () => ({ cmd: 'layout.set', args: { name: r.pick(['force', 'radial', 'hierarchical']) } }), () => ({ cmd: 'layout.run' }), () => ({ cmd: 'focus.neighbors', args: { ids: [any()] } }), () => ({ cmd: 'query.run', args: { id: 'q1' } }), () => ({ cmd: 'search.pick', args: { kind: 'node', item: d.src.full(`n${r.int(60)}`) } }),
    ];
    for (let i = 0; i < 45; i++) {
      d.sel = S.only({ nodes: ids().filter(() => r.next() < 0.15) }); const doing = d.run(r.pick(work)()); if (r.next() < 0.5) await doing; else { const id = any(); if (d.doc.pos.has(id)) await d.ops.move([id], new Map([[id, [r.next(), r.next(), r.next()]]]), { pin: null }); await doing; }
      sound(d.doc, d.budget); const G = d.G; assert.equal(D.hash(D.fromJSON(JSON.parse(JSON.stringify(D.toJSON(d.doc))))), D.hash(d.doc)); assert.ok(G.curves.every(c => c.a < G.nodes.length && c.b < G.nodes.length)); for (const id of d.sel.nodes) assert.ok(G.index.has(id) || G.groups.some(g => g.id === id));
    }
    for (let i = 0; i < 6; i++) await tick(); assert.deepEqual(d.errors, []); const n = d.history.list().at, back = [picture(d.doc)]; assert.ok(n > 10, `${n} steps`);
    while (d.history.undo()) back.unshift(picture(d.doc)); assert.equal(back.length, n + 1); assert.equal(new Set(back).size > n / 2, true); for (let i = 1; i <= n; i++) { d.history.redo(); assert.equal(picture(d.doc), back[i], `seed ${seed}, step ${i}`); } assert.equal(d.history.redo(), null);
    for (let k = 0; k < 20; k++) { const at = d.history.list().at, by = r.int(2 * n) - n; d.history.jump(by); assert.equal(picture(d.doc), back[Math.max(0, Math.min(n, at + by))]); }
  }
});

// ---------- gestures into tools into the document ---------------------------------------
const STEP = 1000 / 72, HEAD = [0, 1.5, 0], CENTRE = [0, 1.5, -1.5];
/** One right controller or hand whose ray main has tested against the graph. */
function wearer(kind = 'controller') {
  const input = createInput(), w = { t: 1000, yaw: 0, pitch: 0, reach: [0.2, 1.3, -0.4], b: {}, down: false, tracked: true, ctx: { tool: 'point' }, hit: { on: 'empty', key: 'empty', id: null, ids: [], kind: null, panel: null, control: null, drag: 'none', off: false, dist: 0, point: [0, 0, 0] } };
  const dir = () => [Math.sin(w.yaw) * Math.cos(w.pitch), Math.sin(w.pitch), -Math.cos(w.yaw) * Math.cos(w.pitch)];
  w.frame = (...ev) => { w.t += STEP; for (const type of ev) input.push({ type, source: 0, t: w.t }); return input.update({ t: w.t, dt: STEP / 1000, head: { p: HEAD, q: [0, 0, 0, 1] }, ctx: w.ctx, sources: [{ id: 0, hand: 'right', kind, profile: kind === 'hand' ? 'generic-hand-select' : 'oculus-touch-v2', tracked: w.tracked, ray: { o: HEAD, d: dir() }, grip: { p: w.reach, q: [0, 0, 0, 1] }, buttons: Array.from({ length: 7 }, (_, i) => ({ pressed: i ? !!w.b[i] : w.down, touched: false, value: 0 })), axes: [0, 0, 0, 0], joints: kind === 'hand' ? { pinch: w.reach, indexTip: w.reach, palm: [0, 0, -1] } : null, hit: w.hit, near: null, poke: null }] }); };
  w.idle = n => { const all = []; while (n--) all.push(...w.frame()); return all; }; w.press = () => { w.down = true; return w.frame('selectstart'); }; w.release = () => { w.down = false; return w.frame('select', 'selectend'); }; w.idle(20); return w;
}
/** The graph in front of the wearer: a tenth of a metre between places on a 4-wide board. */
const board = i => [(i % 4 - 1.5) * 0.3, 1.5 + (Math.floor(i / 4) - 1) * 0.3, -1.5];
function lasso(d, w, { lost = false } = {}) {
  let l = null; const out = { live: null, result: null, cancelled: null }; const feed = list => { for (const i of list) if (i.type === 'drag' && i.verb === 'stroke') {
    if (i.phase === 'start') { l = createLasso({ mode: i.stroke, add: i.add, base: d.sel, head: HEAD, centre: CENTRE }); l.move(i.from); } if (i.phase !== 'cancel') l.move(i.ray); if (i.phase === 'end') { out.live = l.live(d.G, board, null); out.result = l.end(d.G, board, null); if (out.result) d.sel = out.result.sel; } if (i.phase === 'cancel') out.cancelled = i.why; } };
  w.yaw = -0.22; w.pitch = 0.12; w.idle(5); feed(w.press()); const path = [[0.02, 0.12], [0.02, -0.3], [-0.45, -0.3], [-0.45, 0.12], [-0.22, 0.12]];
  for (const [y, p] of path) { const [y0, p0] = [w.yaw, w.pitch]; for (let k = 1; k <= 12; k++) { w.yaw = y0 + (y - y0) * k / 12; w.pitch = p0 + (p - p0) * k / 12; feed(w.frame()); } }
  if (lost) { w.tracked = false; feed(w.idle(30)); w.tracked = true; } feed(w.release()); return out;
}
/** The nodes whose direction from the head lies in the drawn rectangle, worked out from angles alone. */
const boxed = G => G.nodes.filter((_, i) => { const [x, y, z] = board(i), a = Math.tan(-0.45), b = Math.tan(0.02), u = x / -z, v = (y - 1.5) / -z; return u > a && u < b && v < Math.tan(0.12) * 0.99 && v > Math.tan(-0.3) / Math.cos(0.45); }).map(n => n.id);
test('P-15 P-16 P-17 a held button and a drag give a lasso, from the input to the selection', () => {
  const d = desk(), w = wearer(); d.sel = S.only({ nodes: ['n11'], edges: [[...d.doc.raw.keys()][0]] }); w.b[4] = true; w.idle(4); let r = lasso(d, w); w.b[4] = false; const want = boxed(d.G); assert.ok(want.length >= 2 && want.length < 12);
  assert.deepEqual(r.result.nodes.sort(), want.sort()); assert.equal(r.live.nodes, want.length); assert.equal(r.live.links, r.result.links); assert.deepEqual([...d.sel.nodes].sort(), want); assert.equal(d.sel.edges.size, 0); assert.deepEqual(w.idle(60).filter(i => i.type === 'menu'), []);
  w.b[5] = true; w.idle(4); r = lasso(d, w); w.b[5] = false; assert.equal(d.sel.nodes.size, 0); assert.ok(d.sel.edges.size >= r.result.links && r.result.links > 0); assert.equal(S.size(d.G, d.sel).edges, r.result.links);
  d.sel = S.only({ nodes: ['n11'] }); w.ctx = { tool: 'lasso' }; w.idle(5); w.b[4] = true; w.idle(3); lasso(d, w); w.b[4] = false; assert.deepEqual([...d.sel.nodes].sort(), [...new Set(['n11', ...want])].sort(), 'with the tool on, the button adds');
});
test('Tracking loss in a lasso leaves the selection and the document alone', () => {
  for (const kind of ['controller', 'hand']) { const d = desk(), w = wearer(kind); d.sel = S.only({ nodes: ['n11'] }); w.ctx = { tool: 'lasso' }; w.idle(5); const before = d.sel, doc = d.doc, r = lasso(d, w, { lost: true }); assert.equal(r.cancelled, 'lost'); assert.equal(r.result, null); assert.equal(d.sel, before); assert.equal(d.doc, doc); }
});
test('Slice 5 a brush stroke from the input selects, and a cancelled one gives the old selection back', () => {
  for (const cancel of [false, true]) {
    const d = desk(), w = wearer(); d.sel = S.only({ nodes: ['n11'] }); w.ctx = { tool: 'brush' }; w.yaw = Math.atan2(-0.45, 1.5); w.pitch = 0; w.idle(4); let b = null; const base = d.sel;
    const feed = l => { for (const i of l) if (i.type === 'drag') { assert.equal(i.stroke, 'brush'); if (i.phase === 'start') b = createBrush({ base: d.sel, erase: false, depth: 1.5 }); if (i.phase === 'cancel') d.sel = b.cancel(); else { d.sel = b.move(i.ray, d.G, board, null).sel; if (i.phase === 'end') d.sel = b.end(); } } };
    feed(w.press()); for (let k = 0; k < 20; k++) { w.yaw += 0.032; feed(w.frame()); } assert.ok(['n4', 'n5', 'n6', 'n7', 'n11'].every(id => d.sel.nodes.has(id)), [...d.sel.nodes].join()); assert.equal(d.sel.nodes.size, 5);
    if (cancel) { w.tracked = false; feed(w.idle(30)); assert.equal(d.sel, base); } else { feed(w.release()); assert.equal(d.sel.nodes.size, 5); }
  }
});
test('P-42 the badge fan and the menu take the same branch for the same row', async () => {
  const shape = d => [d.history.list().at, [...d.doc.nodes.keys()].sort(), [...d.doc.hubs.keys()].sort()];
  for (const limit of [6, 50]) for (const key of ['all', 'more', ...CATS.map(c => 'cat/' + c)]) {
    const m = desk({ limits: { expand_limit: limit } }), summary = await m.ops.neighbors(['n1']), it = row(expandItems(['n1'], summary, m.menuEnv()), key); if (!it) continue; await m.run(it.run);
    const p = desk({ limits: { expand_limit: limit } }), pull = createPull({ id: 'n1', origin: [0, 1.5, -1], normal: [0, 0, 1], summary: await p.ops.neighbors(['n1']), limit, shown: 0 }), s = pull.strands().find(x => x.key === key); pull.move(s.tip); const r = pull.end();
    // The rule of section 12 for what main does with the result.
    if (r.more) await p.ops.selective(r.ids); else if (s.over || r.limit === limit) await p.ops.expandBranch(r.ids, r.category); else await p.ops.expand(r.ids, { categories: r.category && [r.category], limit: r.limit });
    assert.deepEqual(shape(p), shape(m), `${key} at ${limit}`);
  }
});
test('P-26 P-112 a row that goes back or forward several steps names the step it lands on, and lands there', async () => {
  const d = desk(); for (const id of ['n1', 'n2', 'n3', 'n4']) await d.run({ cmd: 'pin', args: { ids: [id], on: true } }); const rows = () => commandList(d.menuEnv()).filter(r => r.run.cmd === 'history.jump');
  assert.deepEqual(rows().map(r => r.run.args.steps), [-2, -3, -4]); await d.run(rows().find(r => r.run.args.steps === -3).run); assert.deepEqual([...d.doc.pins], ['n1']); assert.deepEqual(rows().map(r => r.run.args.steps), [2, 3]);
  const labels = d.history.list().labels; assert.equal(rows()[1].hint, labels[3]); await d.run(rows()[1].run); assert.equal(d.doc.pins.size, 4); assert.equal(rows()[0].hint, labels[2]);
});
test('5 a settings row keeps the menu open, a row that acts does not', () => {
  const d = desk(), rows = flat(menu('main', d.menuEnv())); for (const i of rows) if (['pref', 'sound', 'haptics'].includes(i.run?.cmd)) assert.equal(i.keep, true, i.label);
  for (const i of rows) if (['fit', 'view.new', 'export.data', 'remove', 'undo'].includes(i.run?.cmd)) assert.ok(!i.keep, i.label);
});
test('P-08 a group dragged while one of its members goes away moves what is left, or nothing', async () => {
  const d = desk({ start: 24 }); await d.ops.setRule({ id: 'g', title: 'R', prop: 'region', categories: ['Other'] }); const g = d.G.groups[0], [gone, stays] = g.members; await d.ops.remove({ nodes: [gone], edges: [] });
  const before = d.doc.pos.get(stays), r = await d.ops.move([g.id], new Map([[g.id, [3, 3, 3]]])); assert.deepEqual(d.errors, []); assert.ok(r.ok || r.reason === 'nothing', r.reason); if (r.ok) assert.notDeepEqual(d.doc.pos.get(stays), before); sound(d.doc, d.budget);
});
