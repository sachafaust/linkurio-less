// The 2D menus come from static/app.js itself: its functions are cut out and run here on headless Cytoscape.
// The VR lists must have the same rows, icons, counts and disabled states in the same order.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { derive, emptyDoc, addHubs, merge, setAllGroups, setCategory, setGone, setPins, setRule, hubId, groupId } from '../../static/vr/doc.js';
import { EMPTY, add, only } from '../../static/vr/select.js';
import { commandList, expandItems, menu, strip, COUNTING, NOT_YET, READ_ONLY } from '../../static/vr/menus.js';

const file = p => fileURLToPath(new URL('../../static/' + p, import.meta.url));
const APP = readFileSync(file('app.js'), 'utf8'), HTML = readFileSync(file('index.html'), 'utf8');
const cytoscape = createRequire(import.meta.url)(file('vendor/cytoscape.min.js'));

// ---------- the 2D side ------------------------------------------------------------------
function cut(name) {
  const at = APP.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(at >= 0, `app.js has no function ${name}`);
  const line = APP.slice(at, APP.indexOf('\n', at));
  return line.endsWith('{') ? APP.slice(at, APP.indexOf('\n}\n', at) + 2) : line;
}
// The array literal that starts after `marker`.
function cutArray(marker) {
  const at = APP.indexOf(marker);
  assert.ok(at >= 0, `app.js has no ${marker}`);
  let i = APP.indexOf('[', at), depth = 0; const from = i;
  for (; i < APP.length; i++) { if (APP[i] === '[') depth++; if (APP[i] === ']' && !--depth) return APP.slice(from, i + 1); }
  throw new Error('no end for ' + marker);
}
const NAMES = ['realNodes', 'vizCats', 'selectSubmenu', 'sourceIsGraphQL', 'sourceIsNeo4j', 'queriesEditable', 'backgroundMenuItems', 'expandSubmenu',
  'nodeMenuItems', 'sourceMenuItem', 'mainMenuItems', 'commandList', 'queryMenu'];
const SCRIPT = NAMES.map(cut).join('\n')
  + `\nfunction edgeItems(e) { return ${cutArray("showMenu([{ label: 'Select source and target'")}; }`
  + `\nfunction gearItems() { return ${cutArray("if (d.d === 'gear') return showMenu(")}; }`;

const plain = r => ({ dash: r === '-' || undefined, header: r.header, label: r.html || r.label, icon: r.icon, right: r.right ?? (r.count == null ? undefined : String(r.count)), disabled: !!r.disabled });
const row2d = r => {
  if (r === '-') return { type: 'sep' };
  if (r.header) return { type: 'header', label: r.header };
  const p = plain(r);
  return { type: 'item', label: p.label, icon: p.icon, right: p.right, disabled: p.disabled, sub: !!r.sub };
};
const rowVr = r => (r.type === 'item'
  ? { type: 'item', label: r.label, icon: r.icon, right: r.right, disabled: !!r.disabled, sub: !!r.sub }
  : r.type === 'sep' ? { type: 'sep' } : { type: 'header', label: r.label });
const seen = rows => rows.filter(r => !r.vr).map(rowVr);
// Without the disabled flags that the gate adds.
const free = rows => rows.map(({ disabled, ...r }) => r);
const same = (vr, d2) => assert.deepEqual(seen(vr), [...d2].map(row2d));

// ---------- one fixture for both ----------------------------------------------------------
const CAT = { a: 'AWSAccount', b: 'AWSRole', c: 'AWSRole', d: 'S3Bucket', e: 'S3Bucket', f: 'AWSAccount' };
const LINKS = [['r1', 'a', 'b', 'RESOURCE'], ['r2', 'a', 'c', 'RESOURCE'], ['r3', 'b', 'd', 'STS_ASSUMEROLE_ALLOW'], ['r4', 'c', 'd', 'STS_ASSUMEROLE_ALLOW'], ['r5', 'a', 'd', 'RESOURCE']];
const QUERIES = [{ id: 'q1', name: 'Public buckets', cypher: 'MATCH (n) RETURN n' }, { id: 'q2', name: 'Admin roles', cypher: 'MATCH (n) RETURN n' }];
const NEO = { id: 'neo4j', label: 'Neo4j', kind: 'neo4j' }, WIZ = { id: 'wiz', label: 'Wiz', kind: 'graphql', adapter: 'wiz' }, OTHER = { id: 'gql', label: 'GraphQL', kind: 'graphql', adapter: 'generic' };
const RULE = { id: 'r1', title: 'Region', prop: 'region', categories: ['S3Bucket'] };
const OPEN_GATE = Object.fromEntries(['graphql', 'validate', 'saveQuery', 'importQuery', 'source', 'cacheRefresh', 'diagnostics', 'saveBudget'].map(k => [k, { ok: true, reason: '' }]));

function baseDoc() {
  const nodes = Object.entries(CAT).map(([id, category]) => ({ id, labels: [category], category, props: category === 'S3Bucket' ? { region: 'eu-west-1' } : {}, degree: 9 }));
  const edges = LINKS.map(([id, source, target, type]) => ({ id, type, source, target, props: {} }));
  return merge(emptyDoc(), { nodes, edges }, { budget: { nodes: 600, edges: 1500 }, source: 'neo4j' }).doc;
}
function world({ doc = baseDoc(), sel = EMPTY, source = NEO, sources = [NEO], queries = QUERIES, view = {}, theme = 'dark', gate = OPEN_GATE, ...more } = {}) {
  return {
    G: derive(doc), sel, theme, gate, words: { doubleTap: 'Double tap' }, graphqlName: 'Wiz', canPaste: false,
    S: { source, sources, queries, budget: { expand_limit: 50 }, prefs: { mainHand: 'right', sound: true, haptics: true, reduceMotion: false, low: null }, path: null, ready: true,
      view: { id: null, title: null, saved: false, autosave: true, ...view } }, ...more,
  };
}
// A Cytoscape core keeps a timer running, so node would never exit.
const cores = [];
afterEach(() => { for (const cy of cores.splice(0)) cy.destroy(); });
// The 2D page with the same graph, selection and state.
function page(env, summary) {
  const { doc } = env.G;
  const cy = cytoscape({ headless: true, styleEnabled: true });
  cores.push(cy);
  for (const n of doc.nodes.values()) cy.add({ group: 'nodes', data: { id: n.id, category: n.category, labels: n.labels, props: n.props, pinned: doc.pins.has(n.id) } });
  for (const r of doc.raw.values()) cy.add({ group: 'edges', data: { id: r.id, source: r.source, target: r.target, type: r.type, props: r.props } });
  const greyed = [...doc.nodes.values()].filter(n => doc.filters.cats.has(n.category));
  greyed.forEach(n => cy.getElementById(n.id).addClass('filtered'));
  for (const id of [...env.sel.nodes, ...env.sel.edges]) cy.getElementById(id).select();
  const box = {
    cy, esc: s => s, catChip: c => c, toast() {}, shown: null,
    EXPAND_THRESHOLD: env.S.budget.expand_limit, HUB_THRESHOLD: env.S.budget.expand_limit,
    api: async () => { if (!summary) throw new Error('down'); return summary; },
    savedGraphqlName: () => env.graphqlName,
    document: { body: { classList: { contains: () => env.theme === 'dark' } } },
    S: { source: env.S.source, sources: env.S.sources, queries: env.S.queries, viz: env.S.view, activeRule: doc.rule?.id || null, collapsed: new Set(), focus: {} },
  };
  // Every action a row names but does not run.
  for (const n of ['newViz', 'openVizDialog', 'openExportImage', 'openDataModel', 'refreshSchema', 'openDiagnostics', 'openBudgetSettings', 'toggleTheme', 'openHelp', 'openVrGuide', 'removeFiltered',
    'expandShortcut', 'pinShortcut', 'importQueries', 'exportQueries', 'restoreBuiltinQueries']) box[n] = () => {};
  box.showMenu = items => { box.shown = items; };
  box.openCodeQuery = text => { box.text = text; };
  vm.createContext(box);
  vm.runInContext(SCRIPT, box);
  return box;
}
const byId = (rows, id) => rows.find(r => r.id === id);
const target = id => ({ on: 'node', key: 'node/' + id, id, ids: [] });

// ---------- parity -----------------------------------------------------------------------
test('P-30 background menu equals backgroundMenuItems() in app.js', () => {
  const plainEnv = world();
  same(menu('background', plainEnv), page(plainEnv).backgroundMenuItems());
  const on = world({ doc: setRule(setCategory(baseDoc(), 'AWSRole', false), RULE) });
  const vr = menu('background', on);
  same(vr, page(on).backgroundMenuItems());
  assert.ok(!byId(vr, 'remove-filtered').disabled && !byId(vr, 'collapse-groups').disabled);
  const queries = [...page(on).backgroundMenuItems()].at(-1).sub();
  assert.deepEqual(byId(vr, 'queries').sub.map(r => r.label), [...queries].map(q => q.label));
  assert.deepEqual(byId(vr, 'queries').sub[0].run, { cmd: 'query.run', args: { id: 'q1' } });
});

test('P-31 Select submenu equals selectSubmenu(), with counts', () => {
  const env = world();
  const sub = byId(menu('background', env), 'select').sub;
  same(sub, page(env).selectSubmenu());
  assert.deepEqual(sub.filter(r => r.right).map(r => r.right), ['6', '0', '2', '2', '2', '2']);
  assert.deepEqual(byId(sub, 'cat/AWSRole'), { id: 'cat/AWSRole', type: 'item', label: 'AWSRole', run: { cmd: 'select.category', args: { name: 'AWSRole' } }, chip: { kind: 'category', name: 'AWSRole' }, right: '2' });
});

test('P-33 node menu equals nodeMenuItems(), for one node, several, and all pinned', () => {
  for (const [picked, pins, id] of [[['a'], [], 'a'], [['a', 'b'], ['a'], 'b'], [['a', 'b'], ['a', 'b'], 'a']]) {
    const env = world({ doc: setPins(baseDoc(), pins, true), sel: only({ nodes: picked, edges: [] }) });
    const p = page(env), vr = menu('node', env, target(id));
    same(vr, p.nodeMenuItems(p.cy.getElementById(id)));
    assert.deepEqual(byId(vr, 'remove').run, { cmd: 'remove', args: { items: { nodes: picked, edges: [] } } });
    assert.deepEqual(byId(vr, 'pin').run.args, { ids: picked, on: pins.length !== 2 });
    assert.equal(byId(vr, 'pin').label, pins.length === 2 ? 'Unpin' : 'Pin');
  }
});

test('P-34 Select submenu of a node equals 2D and stays open', () => {
  const env = world({ sel: only({ nodes: ['a'], edges: [] }) });
  const p = page(env), vr = byId(menu('node', env, target('a')), 'select').sub;
  same(vr, p.nodeMenuItems(p.cy.getElementById('a'))[1].sub());
  assert.deepEqual(vr.filter(r => r.run).map(r => [r.label, r.right, r.keep]), [['All neighbors', '3', true], ['AWSRole', '2', true], ['S3Bucket', '1', true]]);
});

test('P-06 pressing All neighbors twice, with the menu built again, reaches two hops', () => {
  const env = world({ sel: only({ nodes: ['b'], edges: [] }) });
  const all = () => byId(byId(menu('node', env, target('b')), 'select').sub, 'all').run.args.ids;
  assert.deepEqual(all(), ['b']);
  env.sel = add(env.sel, { nodes: ['a', 'd'], edges: [] });
  assert.deepEqual([...all()].sort(), ['a', 'b', 'd']);
});

test('P-35 hub group menu equals 2D', () => {
  const doc = addHubs(baseDoc(), 'a', [['EC2Instance', 'RESOURCE', 1200]], false).doc, id = hubId('a', 'EC2Instance', 'RESOURCE');
  const env = world({ doc, sel: only({ nodes: [id], edges: [] }) }), p = page(env);
  const caption = `EC2Instance · RESOURCE ×${(1200).toLocaleString()}`;
  p.cy.add({ data: { id, hubgroup: true, caption } });
  const vr = menu('hub', env, target(id));
  same(vr, p.nodeMenuItems(p.cy.getElementById(id)));
  assert.equal(byId(vr, 'load').label, 'Load next 50');
  assert.deepEqual(byId(vr, 'remove').run.args.items, { nodes: [id], edges: [] });
});

test('P-35 property group menu equals 2D, collapsed and open; it acts on the members', () => {
  const gid = groupId(RULE, 'eu-west-1');
  for (const open of [false, true]) {
    const doc = setAllGroups(setRule(baseDoc(), RULE), open);
    const env = world({ doc, sel: only({ nodes: [gid], edges: [] }) }), p = page(env);
    p.cy.add({ data: { id: gid, group: true, members: ['d', 'e'], category: 'S3Bucket' } });
    if (open) p.S.collapsed.add('open:' + gid);
    const vr = menu('group', env, target(gid));
    same(vr, p.nodeMenuItems(p.cy.getElementById(gid)));
    assert.equal(vr[0].label, open ? 'Collapse group' : 'Expand group');
    assert.deepEqual(byId(vr, 'pin').run.args, { ids: ['d', 'e'], on: true });
    assert.ok(!byId(vr, 'queries').sub[0].run.args.text.includes('grp:'));
  }
});

test('P-36 edge menu equals 2D; it selects both ends and removes the selected relationships', () => {
  const env = world({ sel: only({ nodes: [], edges: ['r1', 'r3'] }) });
  const link = { on: 'link', key: 'link/e:r1', id: 'e:r1', ids: ['r1'] }, vr = menu('edge', env, link);
  same(vr, page(env).edgeItems({}));
  assert.deepEqual(byId(vr, 'ends').run, { cmd: 'select.add', args: { nodes: ['a', 'b'] } });
  assert.deepEqual(byId(vr, 'remove').run.args.items, { nodes: [], edges: ['r1', 'r3'] });
  assert.deepEqual(byId(menu('edge', world(), link), 'remove').run.args.items.edges, ['r1']);
});

test('P-37 selection strip has the six 2D buttons in order', () => {
  const at = APP.indexOf('<button data-lp="close" title="Close panel">');
  const html = APP.slice(at, APP.indexOf('</div>`;', at));
  const buttons = [...html.matchAll(/title="([^"]+)">\$\{ico\('(\w+)'\)\}/g)].map(m => [m[1], m[2]]);
  assert.equal(buttons.length, 6);
  const env = world({ sel: only({ nodes: ['b', 'a'], edges: ['r1'] }) }), vr = strip(env);
  assert.deepEqual(vr.map(r => [r.label, r.icon]), buttons);
  assert.deepEqual(byId(vr, 'expand').sub, { load: 'neighbors', ids: ['b', 'a'] });
  // More = the node menu of the first selected node on the canvas.
  assert.deepEqual(byId(vr, 'more').sub, menu('node', env, target('a')));
  const links = strip(world({ sel: only({ nodes: [], edges: ['r1'] }) }));
  assert.deepEqual(byId(links, 'more').sub.map(r => r.label), ['Remove from visualization']);
  assert.equal(byId(links, 'expand').disabled, true);
  assert.deepEqual(menu('selection-expand', env).map(r => [r.label, r.icon]), [['Expand', 'ArrowExpandAll']]);
});

test('P-38 main menu equals mainMenuItems(), with one and two sources, saved or not, both themes', () => {
  for (const o of [{}, { sources: [NEO, WIZ] }, { source: WIZ, sources: [NEO, WIZ] }, { view: { saved: true, autosave: true } }, { view: { saved: true, autosave: false }, theme: 'light' }]) {
    const env = world(o), d2 = page(env).mainMenuItems().filter(r => r.label !== 'View in VR'), vr = menu('main', env);
    same(vr, d2);
    for (const label of ['Export', 'Data source']) {
      const a = vr.find(r => r.label === label), b = d2.find(r => r.label === label);
      assert.equal(!!a, !!b);
      if (a) same(a.sub, b.sub);
    }
  }
});

test('P-42 Expand submenu equals expandSubmenu(), also when the request failed', async () => {
  const summary = { total: 63, categories: { AWSRole: 3, S3Bucket: 60 }, types: {}, combos: {} };
  const env = world({ sel: only({ nodes: ['a'], edges: [] }) });
  const d2 = page(env, summary), vr = expandItems(['a'], summary, env);
  same(vr, await d2.expandSubmenu(d2.cy.nodes('#a')));
  assert.deepEqual(vr.filter(r => r.run).map(r => r.run), [
    { cmd: 'expand.branch', args: { ids: ['a'] } }, { cmd: 'expand.branch', args: { ids: ['a'], category: 'S3Bucket' } },
    { cmd: 'expand.branch', args: { ids: ['a'], category: 'AWSRole' } }, { cmd: 'expand.more', args: { ids: ['a'] } }]);
  const down = page(env, null);
  same(expandItems(['a'], null, env), await down.expandSubmenu(down.cy.nodes('#a')));
  assert.equal(COUNTING, 'Counting…');
});

test('P-96 Cypher for this selection has the 2D text', () => {
  const env = world({ sel: only({ nodes: ['a', 'c'], edges: [] }) }), p = page(env);
  const row = byId(byId(menu('node', env, target('a')), 'queries').sub, 'cypher');
  const d2 = p.nodeMenuItems(p.cy.getElementById('a')).find(r => r.label === 'Queries').sub()[0];
  assert.equal(row.label, d2.label);
  d2.act();
  assert.equal(row.run.args.text, p.text);
});

test('P-99 P-100 queries menu equals queryMenu()', () => {
  const env = world(), p = page(env);
  p.queryMenu({ getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  same(menu('queries', env), p.shown);
  const shut = menu('queries', world({ gate: {} }));
  assert.deepEqual(shut.map(r => !!r.disabled), [true, false, true]);
});

test('P-112 Commands: the first part equals commandList(), then In VR', () => {
  const env = world({ sel: only({ nodes: ['a'], edges: [] }) });
  const vr = commandList(env), d2 = [...page(env).commandList()].filter(r => r.label !== 'View in VR');
  assert.equal(d2.length, 11 + QUERIES.length);
  assert.deepEqual(vr.slice(0, d2.length).map(r => [r.label, r.hint, r.vr]), d2.map(c => [c.label, c.hint ?? null, false]));
  assert.deepEqual(vr.slice(d2.length).map(r => [r.label, r.vr]), ['Select all nodes', 'Remove', 'Copy', 'Paste', 'Undo', 'Redo', 'Advanced search', 'Find path', 'Close path', 'Walk back', 'Walk forward'].map(l => [l, true]));
  assert.deepEqual(vr.find(r => r.label === 'Admin roles').run, { cmd: 'query.run', args: { id: 'q2' } });
  const past = commandList(world({ history: { labels: ['expanding X', 'moving 3 nodes', 'removing Y'], at: 2 } })).filter(r => r.vr);
  assert.deepEqual(past.filter(r => /Undo|Redo/.test(r.label)).map(r => [r.label, r.hint]), [['Undo', 'moving 3 nodes'], ['Redo', 'removing Y'], ['Undo 2 steps', 'expanding X']]);
  assert.deepEqual(past.find(r => r.label === 'Undo 2 steps').run, { cmd: 'history.jump', args: { steps: -2 } });
});

test('P-117 a Wiz source has no Cypher; another GraphQL source has no queries', () => {
  const wiz = world({ source: WIZ, sources: [NEO, WIZ], sel: only({ nodes: ['a'], edges: [] }) }), p = page(wiz);
  const vr = menu('node', wiz, target('a'));
  same(vr, p.nodeMenuItems(p.cy.getElementById('a')));
  assert.ok(!byId(vr, 'queries'));
  same(menu('background', wiz), p.backgroundMenuItems());
  assert.match(commandList(wiz).find(r => r.label === 'Cypher').reason, /runs on the Neo4j source/);
  const other = world({ source: OTHER });
  assert.ok(!byId(menu('background', other), 'queries'));
  same(menu('background', other), page(other).backgroundMenuItems());
});

test('P-127 Design gear menu equals 2D', () => {
  const env = world();
  same(menu('gear', env), page(env).gearItems());
});

// ---------- the gate, what is not built, In VR ---------------------------------------------
const walk = rows => rows.flatMap(r => [r, ...(Array.isArray(r.sub) ? walk(r.sub) : [])]);
const everything = env => ['main', 'background', 'gear', 'queries', 'selection-expand'].flatMap(k => walk(menu(k, env)))
  .concat(walk(menu('node', env, target('a'))), walk(menu('edge', env, { id: 'e:r1', ids: ['r1'] })), walk(strip(env)), commandList(env));

test('P-102 P-108 P-111 the gate is shut by default: labels stay, rows are disabled with a reason', () => {
  const o = { sources: [NEO, WIZ], sel: only({ nodes: ['a'], edges: [] }) };
  const shut = menu('main', world({ ...o, gate: null })), open = menu('main', world(o));
  assert.deepEqual(free(seen(shut)), free(seen(open)));
  for (const id of ['refresh-model', 'diagnostics']) assert.deepEqual([byId(shut, id).disabled, byId(shut, id).reason], [true, READ_ONLY]);
  assert.ok(byId(shut, 'source').sub.every(r => r.disabled && r.reason === READ_ONLY));
  assert.ok(!byId(shut, 'neo4j').disabled && !byId(shut, 'budget').disabled);
  const wizQuery = world({ source: WIZ, queries: [{ id: 'w', name: 'Wiz one', kind: 'graphql' }], gate: {} });
  assert.equal(byId(menu('background', wizQuery), 'queries').sub[0].reason, READ_ONLY);
});

test('every disabled row has a reason, every row an action, ids are unique in a list', () => {
  for (const env of [world({ gate: {}, sel: only({ nodes: ['a'], edges: [] }) }), world({ sources: [NEO, WIZ], source: WIZ })]) {
    for (const r of everything(env)) {
      if (r.disabled) assert.ok(r.reason, r.label);
      if (r.type === 'item') assert.ok(!!r.run !== !!r.sub, r.label);
      if (r.type === 'item') assert.ok(r.label && r.id);
    }
    for (const rows of [menu('main', env), menu('background', env), menu('node', env, target('a'))]) assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  }
});

test('every command is in the table of interfaces.md 10.3', () => {
  const known = new Set(('undo redo history.jump select.only select.add select.toggle select.grow select.all select.addAll select.leaf select.isolated select.invert select.ends select.clear select.restore '
    + 'select.category select.type select.family select.value select.neighbors goto expand.default expand.selection expand.branch expand.more hub.load hub.filter hub.collapse group.toggle groups.all group.rule '
    + 'rule.add rule.delete edgegroup remove remove.filtered pin hide show.hidden copy paste filter.category filter.type filter.family filter.value filter.range filter.reset layout.set layout.root layout.run '
    + 'layout.refresh focus.toggle focus.neighbors path.from path.find path.end search.advanced search.pick search.addMany query.run cypher.add cypher.preview cypher.open query.edit query.duplicate query.delete query.import query.restore '
    + 'query.export view.new view.save view.saveAs view.open view.delete view.autosave export.data export.image link.save link.open clip.text style.reset panel dialog tool peel close fit locate minimap theme help shot.take '
    + 'commands search exit zoom centre walk bring pref panels.back source.switch cache.refresh cache.clear model.open pocket.put').split(' '));
  const env = world({ sources: [NEO, WIZ], sel: only({ nodes: ['a'], edges: [] }), history: { labels: ['a', 'b', 'c'], at: 2 } });
  for (const r of everything(env)) if (r.run) assert.ok(known.has(r.run.cmd), r.run.cmd);
});

test('every icon exists in icons.js', () => {
  const names = new Set([...readFileSync(file('icons.js'), 'utf8').matchAll(/["']?(\w+)["']?\s*:/g)].map(m => m[1]));
  for (const r of everything(world({ sources: [NEO, WIZ], sel: only({ nodes: ['a'], edges: [] }) }))) if (r.icon) assert.ok(names.has(r.icon), r.icon);
});

test('In VR: extras come last under their header, in the order of spec 3.2', () => {
  const env = world({ doc: setGone(baseDoc(), ['f'], true), sel: only({ nodes: ['a'], edges: [] }), canPaste: true });
  const extras = rows => { const at = rows.findIndex(r => r.vr); assert.ok(rows.slice(at).every(r => r.vr)); return rows.slice(at).map(r => r.label); };
  assert.deepEqual(extras(menu('node', env, target('a'))), ['', 'In VR', 'Find path from here', 'Focus on neighbors', 'Hide', 'Bring closer', 'Keep in a pocket', 'Collapse this hub', 'Set as root']);
  assert.deepEqual(extras(menu('background', env)), ['', 'In VR', 'Copy', 'Paste', 'Show hidden']);
  assert.ok(menu('background', env).filter(r => r.vr).every(r => !r.disabled));
  assert.deepEqual(extras(menu('main', env)), ['', 'In VR', 'Settings…', 'Handedness', 'Low layout', 'Powers…', 'Take a screenshot', 'Put panels back', 'Sound', 'Haptics', 'Reduce motion']);
  assert.deepEqual(byId(menu('main', env), 'hand').run.args, { key: 'mainHand', value: 'left' });
  const two = world({ sel: only({ nodes: ['a', 'b'], edges: [] }) }); assert.deepEqual(byId(menu('node', two, target('a')), 'path-two').run, { cmd: 'path.find', args: { from: 'a', to: 'b' } });
  env.S.path = { from: 'a', route: null };
  assert.deepEqual(byId(menu('node', env, target('a')), 'path').run, { cmd: 'path.end' });
});

test('spec 6 slice 3: a panel that is not built keeps its place, disabled', () => {
  const env = world({ missing: new Set(['panel/layout', 'model.open', 'export.image']) });
  const row = byId(menu('background', env), 'layout-settings');
  assert.deepEqual([row.disabled, row.reason], [true, NOT_YET]);
  assert.equal(byId(menu('main', env), 'data-model').reason, NOT_YET);
  assert.equal(byId(byId(menu('main', env), 'export').sub, 'image').reason, NOT_YET);
  assert.equal(commandList(env).find(r => r.label === 'Data schema').reason, NOT_YET);
});

test('P-115 the 2D toolbar titles that the menus share are still in index.html', () => {
  for (const t of ['Menu', 'More', 'Locate', 'Queries']) assert.ok(HTML.includes(`title="${t}"`), t);
});

test('menus are pure and refuse a wrong call', () => {
  const env = world({ sel: only({ nodes: ['a'], edges: [] }) });
  assert.deepEqual(menu('node', env, target('a')), menu('node', env, target('a')));
  assert.deepEqual(menu('node', env, target('nobody')), []);
  assert.deepEqual(menu('hub', env, target('nobody')), []);
  assert.throws(() => menu('nope', env), TypeError);
  assert.throws(() => menu('node', env), TypeError);
});
