// Every menu of the 2D page and its command palette, as data. The only item lists in VR.
// Labels, icons, order and disabled states follow app.js. What only VR has comes last, under "In VR".
// Pure: no network, no drawing. main.js builds the list again after each press of a `keep` row.
import { greyItems, isRealId } from './doc.js';
import { facts, inside, neighborFacts, nodesFor } from './select.js';

export const READ_ONLY = 'The headset can only read. Do this on the Mac.';
export const NOT_YET = 'Not in VR yet';
export const COUNTING = 'Counting…';
const CYPHER_ELSEWHERE = 'Cypher runs on the Neo4j source. Switch the data source to write a statement.';
const CYPHER_NO_SOURCE = 'Cypher runs on a Neo4j connection.';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name });
const item = (id, label, icon, does, more) => ({ id, type: 'item', label, ...(icon ? { icon } : {}), ...(Array.isArray(does) || does?.load ? { sub: does } : { run: does }), ...more });
const sep = (id, vr) => ({ id: 'sep/' + id, type: 'sep', label: '', ...(vr ? { vr } : {}) });
const header = (id, label, vr) => ({ id: 'header/' + id, type: 'header', label, ...(vr ? { vr } : {}) });
const off = (when, reason) => (when ? { disabled: true, reason } : {});
const category = name => ({ kind: 'category', name });
const inVr = rows => (rows.length ? [sep('vr', true), header('vr', 'In VR', true), ...rows.map(r => ({ ...r, vr: true }))] : []);

function gated(env, feature) {
  const g = env.gate && env.gate[feature];
  return off(!(g && g.ok), (g && g.reason) || READ_ONLY);
}
// env.missing, optional: what is not built yet, as 'panel/<name>', 'dialog/<name>' or a command name.
function notYet(env, run) {
  if (!env.missing || !run) return {};
  const name = run.args && run.args.name;
  return off(env.missing.has(run.cmd) || (name != null && env.missing.has(`${run.cmd}/${name}`)), NOT_YET);
}
function settle(env, items) {
  if (!env.missing) return items;
  return items.map(i => (Array.isArray(i.sub) ? { ...i, sub: settle(env, i.sub) } : { ...i, ...notYet(env, i.run) }));
}

const isNeo4j = env => env.S.source?.kind === 'neo4j';
const isGraphQL = env => env.S.source?.kind === 'graphql';
const queriesEditable = env => isNeo4j(env) || (isGraphQL(env) && env.S.source.adapter === 'wiz');
const cypherOff = env => off(!isNeo4j(env), isGraphQL(env) ? CYPHER_ELSEWHERE : CYPHER_NO_SOURCE);
const queryRun = (env, q) => ({ run: cmd('query.run', { id: q.id }), ...(q.kind === 'graphql' || q.graphql ? gated(env, 'graphql') : {}) });

const groupById = (G, id) => G.groups.find(g => g.id === id) || null;
// Pins and API calls know no groups: a group stands for its members.
const flat = (G, ids) => [...new Set(ids.flatMap(id => groupById(G, id)?.members || [id]))];
const real = (G, ids) => ids.filter(id => isRealId(G.doc, id));
const allPinned = (G, ids) => ids.length > 0 && ids.every(id => G.doc.pins.has(id));

function hubCaption(h) {
  return `${h.category}${h.type ? ' · ' + h.type : ''} ×${h.approximate ? '~' : ''}${h.count.toLocaleString()}`;
}

// ---------- the lists ------------------------------------------------------------------

function selectItems(env) {
  const f = facts(env.G);
  return [
    item('all', 'All nodes', null, cmd('select.all'), { right: String(f.all) }),
    item('leaf', 'Leaf nodes', null, cmd('select.leaf'), { right: String(f.leaf) }),
    item('isolated', 'Isolated nodes', null, cmd('select.isolated'), { right: String(f.isolated) }),
    sep(1), header('categories', 'Node categories'),
    ...f.categories.map(c => item('cat/' + c.name, c.name, null, cmd('select.category', { name: c.name }), { chip: category(c.name), right: String(c.count) })),
  ];
}

function background(env) {
  const { G, sel, S } = env;
  const grey = greyItems(G.doc), queries = S.queries || [];
  const noRule = off(!G.doc.rule, 'No node grouping is active');
  const items = [
    item('select', 'Select', 'Select', selectItems(env)),
    item('invert', 'Invert selection', 'SwapHorizontal', cmd('select.invert')),
    item('lasso', 'Lasso', 'Lasso', cmd('tool', { name: 'lasso' })),
    item('edge-lasso', 'Edge lasso', 'Lasso', cmd('tool', { name: 'edge-lasso' })),
    item('remove-filtered', 'Remove filtered items', 'MinusCircleOutline', cmd('remove.filtered'), { danger: true, ...off(!grey.nodes.length && !grey.edges.length, 'Nothing is filtered') }),
    sep(1),
    item('refresh-layout', 'Refresh layout', null, cmd('layout.refresh')),
    item('layout-settings', 'Edit layout settings', null, cmd('panel', { name: 'layout' })),
    sep(2),
    item('collapse-groups', 'Collapse all groups', null, cmd('groups.all', { open: false }), noRule),
    item('expand-groups', 'Expand all groups', null, cmd('groups.all', { open: true }), noRule),
  ];
  if (queriesEditable(env) && queries.length) {
    items.push(sep(3), item('queries', 'Queries', 'CodeBraces', queries.map(q => ({ id: 'query/' + q.id, type: 'item', label: q.name, ...queryRun(env, q) }))));
  }
  return [...items, ...inVr([
    item('copy', 'Copy', 'ContentCopy', cmd('copy'), off(!inside(G, sel).nodes.length, 'Select a node to copy')),
    item('paste', 'Paste', 'PlusBoxMultipleOutline', cmd('paste'), off(!env.canPaste, 'Nothing copied')),
    item('show-hidden', 'Show hidden', 'Eye', cmd('show.hidden'), off(!G.doc.gone.size, 'Nothing is hidden')),
  ])];
}

function hub(env, target) {
  const h = env.G.doc.hubs.get(target.id);
  if (!h) return [];
  return [
    header('hub', hubCaption(h)),
    item('load', `Load next ${env.S.budget.expand_limit}`, 'PlayOutline', cmd('hub.load', { id: h.id })),
    item('filter', 'Filter members…', 'FilterVariant', cmd('hub.filter', { id: h.id })),
    sep(1),
    item('remove', 'Remove group', 'MinusCircleOutline', cmd('remove', { items: { nodes: [h.id], edges: [] } }), { danger: true }),
  ];
}

const loadNeighbors = ids => ({ load: 'neighbors', ids });

function node(env, target) {
  const { G, sel, S } = env;
  const group = groupById(G, target.id);
  if (!group && !isRealId(G.doc, target.id)) return [];
  const ids = nodesFor(G, sel, target.id), members = flat(G, ids), apiIds = real(G, members);
  const near = neighborFacts(G, ids), pinned = allPinned(G, members);
  const items = [
    group
      ? item('group', group.open ? 'Collapse group' : 'Expand group', 'SelectGroup', cmd('group.toggle', { id: group.id }))
      : item('expand', 'Expand', 'ArrowExpandAll', loadNeighbors(apiIds), off(!apiIds.length, 'Select a node to expand')),
    item('select', 'Select', 'Select', [
      item('all', 'All neighbors', null, cmd('select.neighbors', { ids }), { right: String(near.total), keep: true }),
      sep(1), header('categories', 'Neighbors by node category'),
      ...near.categories.map(c => item('cat/' + c.name, c.name, null, cmd('select.neighbors', { ids, category: c.name }), { chip: category(c.name), right: String(c.count), keep: true })),
    ]),
  ];
  if (isNeo4j(env)) {
    items.push(item('queries', 'Queries', 'CodeBraces', [
      item('cypher', 'Cypher for this selection…', null, cmd('cypher.open', { text: `MATCH (n)-[r]-(m) WHERE elementId(n) IN ${JSON.stringify(apiIds)}\nRETURN n, r, m LIMIT 100` })),
    ]));
  }
  items.push(
    sep(1),
    item('pin', pinned ? 'Unpin' : 'Pin', 'PinOutline', cmd('pin', { ids: members, on: !pinned })),
    item('remove', 'Remove from visualization', 'MinusCircleOutline', cmd('remove', { items: { nodes: ids, edges: [] } }), { danger: true }),
    sep(2),
    item('export', 'Export selection data', 'Download', cmd('export.data', { selected: true })),
  );
  if (group) return items;
  const { id } = target, path = S.path;
  return [...items, ...inVr([
    ...(apiIds.length === 2 ? [item('path-two', 'Find path', 'VectorPolyline', cmd('path.find', { from: apiIds[0], to: apiIds[1] }))] : []),
    path && path.from === id
      ? item('path', 'Close path', 'VectorPolyline', cmd('path.end'))
      : item('path', 'Find path from here', 'VectorPolyline', cmd('path.from', { id })),
    item('focus', 'Focus on neighbors', 'CrosshairsGps', cmd('focus.neighbors', { ids: apiIds })),
    item('hide', 'Hide', 'EyeOff', cmd('hide', { ids: members })),
    item('bring', 'Bring closer', 'Magnify', cmd('bring', { id })),
    (env.kept?.(id) ?? -1) >= 0 ? item('pocket', 'Take out of the pocket', 'BriefcaseOutline', cmd('pocket.empty', { i: env.kept(id) })) : item('pocket', 'Keep in a pocket', 'BriefcaseOutline', cmd('pocket.put', { id }), off(env.pockets || !G.doc.nodes.has(id), env.pockets || 'A pocket keeps a single node of your graph')),
    item('collapse', 'Collapse this hub', 'ArrowCollapseAll', cmd('hub.collapse', { id }), off(!neighborFacts(G, [id]).total, 'No neighbors on the canvas')),
    item('root', 'Set as root', 'SitemapOutline', cmd('layout.root', { id })),
  ])];
}

function edge(env, target) {
  const { G, sel } = env;
  const curve = G.curves[G.curveIndex.get(target.id)];
  const ids = target.ids && target.ids.length ? target.ids : curve ? curve.ids : [];
  // As in 2D: the ends of the pressed relationship, but every selected relationship goes.
  const ends = curve ? cmd('select.add', { nodes: [...new Set([G.nodes[curve.a].id, G.nodes[curve.b].id])] }) : cmd('select.ends');
  const gone = sel.edges.size ? [...sel.edges] : [...ids];
  return [
    item('ends', 'Select source and target', 'Select', ends),
    item('remove', 'Remove from visualization', 'MinusCircleOutline', cmd('remove', { items: { nodes: [], edges: gone } }), { danger: true }),
    sep(1),
    item('export', 'Export selection data', 'Download', cmd('export.data', { selected: true })),
  ];
}

const settings = env => [
  item('neo4j', 'Neo4j connection…', 'DatabaseOutline', cmd('dialog', { name: 'connection', args: { kind: 'neo4j' } })),
  item('graphql', `${env.graphqlName} connection…`, 'GraphOutline', cmd('dialog', { name: 'connection', args: { kind: 'graphql' } })),
  item('diagnostics', 'Diagnostics…', 'FileDocumentOutline', cmd('dialog', { name: 'diagnostics' }), gated(env, 'diagnostics')),
  item('budget', 'Canvas budget…', 'Cog', cmd('dialog', { name: 'budget' })),
];

function main(env) {
  const { S } = env, sources = S.sources || [], prefs = S.prefs || {};
  const flip = (id, label, key, icon) => item(id, label, icon, cmd('pref', { key }), { right: prefs[key] ? 'On' : 'Off', keep: true });
  const left = prefs.mainHand === 'left';
  return [
    item('new', 'New visualization', 'FileOutline', cmd('view.new')),
    item('open', 'Open…', 'FolderOpenOutline', cmd('view.open')),
    item('save', 'Save…', 'ContentSave', cmd('view.save')),
    item('save-as', 'Save as…', 'ContentCopy', cmd('view.saveAs')),
    item('autosave', S.view.autosave ? 'Switch auto-save off' : 'Switch auto-save on', null, cmd('view.autosave'), off(!S.view.saved, 'Save this visualization first')),
    sep(1),
    item('export', 'Export', 'Download', [
      item('image', 'Image (PNG)…', 'ImageOutline', cmd('export.image')),
      item('data', 'Data (CSV, JSON)…', 'Table', cmd('export.data', { selected: false })),
    ]),
    ...(sources.length < 2 ? [] : [sep(2), item('source', 'Data source', 'DatabaseOutline',
      sources.map(s => item('source/' + s.id, `${s.id === S.source?.id ? '✓ ' : ''}${s.label}`, null, cmd('source.switch', { id: s.id }), gated(env, 'source'))))]),
    sep(3),
    item('data-model', 'Understand your data schema', 'DatabaseOutline', cmd('model.open')),
    item('refresh-model', 'Refresh data schema', 'Refresh', cmd('cache.refresh'), gated(env, 'cacheRefresh')),
    ...settings(env),
    item('theme', env.theme === 'dark' ? 'Light theme' : 'Dark theme', 'ThemeLightDark', cmd('theme')),
    item('help', 'Keyboard shortcuts & help', 'KeyboardOutline', cmd('help')),
    ...inVr([
      item('settings', 'Settings…', 'Cog', cmd('dialog', { name: 'settings' })),
      item('hand', 'Handedness', 'SwapHorizontal', cmd('pref', { key: 'mainHand', value: left ? 'right' : 'left' }), { right: left ? 'Left' : 'Right', keep: true }),
      // null follows the source: low for hands, high for controllers.
      item('low', 'Low layout', null, cmd('pref', { key: 'low', value: !prefs.low }), { right: prefs.low == null ? 'Auto' : prefs.low ? 'On' : 'Off', keep: true }),
      item('powers', 'Powers…', 'AutoFix', cmd('dialog', { name: 'powers' })),
      item('shot', 'Take a screenshot', 'Camera', cmd('shot.take')),
      item('panels-back', 'Put panels back', 'Refresh', cmd('panels.back')),
      flip('sound', 'Sound', 'sound'), flip('haptics', 'Haptics', 'haptics'), flip('reduce-motion', 'Reduce motion', 'reduceMotion'),
    ]),
  ];
}

const gear = env => [...settings(env), item('reset-styles', 'Reset styles to default', 'Refresh', cmd('style.reset'))];

const queries = env => [
  item('import', 'Import…', 'FolderOpenOutline', cmd('query.import'), gated(env, 'importQuery')),
  item('export', 'Export', 'Download', cmd('query.export')),
  item('restore', 'Restore built-in queries', 'Refresh', cmd('query.restore'), gated(env, 'saveQuery')),
];

const selectedReal = ({ G, sel }) => real(G, [...sel.nodes]);

function selectionExpand(env) {
  const ids = selectedReal(env);
  return ids.length ? [item('expand', 'Expand', 'ArrowExpandAll', loadNeighbors(ids))] : [];
}

// ---------- the menus of the data schema room ----------
const isMoved = (a, b) => !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.02;
const modelNode = ({ G, sel, home }, target) => {
  const ids = nodesFor(G, sel, target.id), wall = G.doc.layout.name === 'wall', away = ids.some(id => isMoved(G.doc.pos.get(id), home?.get(id)));
  return [
    item('expand', 'Open what it links to', 'ArrowExpandAll', cmd('model.expand', { ids })),
    away ? item('put', 'Put it back', 'ArrowCollapseAll', cmd('model.put', { ids })) : item('pull', 'Pull it out', 'SelectionDrag', cmd('model.pull', { ids })),
    item('bring', 'Bring here', 'CrosshairsGps', cmd('centre', { ids: [target.id] })),
    item('select', 'Select its neighbors', 'Select', cmd('select.neighbors', { ids }), { right: String(neighborFacts(G, ids).total) }),
    ...(wall ? [] : [sep(1), item('away', 'Put away', 'MinusCircleOutline', cmd('model.remove', { ids }))]),
  ];
};
const modelBack = env => [
  item('find', 'Find a category', 'Magnify', cmd('model.find')), item('whole', 'Around you: the whole schema', 'Earth', cmd('model.whole')), item('fit', 'Fit', 'ArrowExpandAll', cmd('fit')), sep(1),
  item('about', 'About this data schema…', 'DatabaseOutline', cmd('dialog', { name: 'model-about' })), item('refresh-model', 'Refresh data schema', 'Refresh', cmd('cache.refresh', { what: 'model' }), gated(env, 'cacheRefresh')),
  item('settings', 'Settings…', 'Cog', cmd('dialog', { name: 'settings' })), item('theme', env.theme === 'dark' ? 'Light theme' : 'Dark theme', 'ThemeLightDark', cmd('theme')), item('shot', 'Take a screenshot', 'Camera', cmd('shot.take')), item('help', 'Help', 'HelpCircleOutline', cmd('help')), sep(2), item('back', 'Back to your graph', 'ArrowLeft', cmd('model.close')),
];
const modelEdge = ({ G }, target) => { const c = G.curves[G.curveIndex.get(target.id)]; return c ? [item('ends', 'Select source and target', 'Select', cmd('select.add', { nodes: [G.nodes[c.a].id, G.nodes[c.b].id] }))] : []; };
const MODEL = { node: modelNode, edge: modelEdge };

const LISTS = { main, background, node, group: node, hub, edge, gear, queries, 'selection-expand': selectionExpand };
const NEEDS_TARGET = new Set(['node', 'group', 'hub', 'edge']);

export function menu(kind, env, target) {
  if (!Object.hasOwn(LISTS, kind)) throw new TypeError('Unknown menu: ' + kind);
  if (NEEDS_TARGET.has(kind) && !target) throw new TypeError(`The ${kind} menu needs a target`);
  return settle(env, (env.S.room === 'model' ? MODEL[kind] || modelBack : LISTS[kind])(env, target));
}

// The answer of /api/neighbors as rows. ops.expandBranch picks the branch for a count over the limit.
export function expandItems(ids, summary, env) {
  const all = right => item('all', 'All neighbors', null, cmd('expand.branch', { ids }), right == null ? {} : { right, ...off(right === '0', 'All neighbors are already displayed') });
  if (!summary) return settle(env, [all()]);
  return settle(env, [
    all(String(summary.total)),
    sep(1),
    ...Object.entries(summary.categories).sort((a, b) => b[1] - a[1])
      .map(([c, n]) => item('cat/' + c, c, null, cmd('expand.branch', { ids, category: c }), { right: String(n) })),
    sep(2),
    item('more', 'More options…', null, cmd('expand.more', { ids })),
  ]);
}

// The strip above the selection panel. The labels are the tooltips of the 2D buttons.
export function strip(env) {
  const { G, sel } = env, ids = selectedReal(env);
  const nothing = off(!sel.nodes.size && !sel.edges.size, 'Nothing selected');
  // 2D takes the first selected node in the order of the canvas. An open group is not drawn as a node.
  const drawn = [...sel.nodes].filter(id => G.index.has(id)).sort((a, b) => G.index.get(a) - G.index.get(b));
  const id = drawn[0] ?? [...sel.nodes].find(x => groupById(G, x));
  const kind = id == null ? null : groupById(G, id) ? 'group' : G.doc.hubs.has(id) ? 'hub' : 'node';
  const remove = more => item('remove', 'Remove from visualization', 'MinusCircleOutline', cmd('remove'), { danger: true, ...more });
  return settle(env, [
    item('close', 'Close panel', 'ChevronDoubleLeft', cmd('pref', { key: 'selPanel', value: 'closed' })),
    item('locate', 'Locate', 'ArrowExpandAll', cmd('locate')),
    item('expand', 'Expand', 'PlayOutline', loadNeighbors(ids), off(!ids.length, 'Select a node to expand')),
    remove(nothing),
    item('export', 'Export selection data', 'Download', cmd('export.data', { selected: true })),
    item('more', 'More', 'DotsHorizontal', kind ? LISTS[kind](env, { id }) : [remove(nothing)]),
  ]);
}

const FAR = 5;   // history steps offered as rows in each direction

// The command palette. Rows also carry disabled and reason, as menu items do.
// env.history, optional: history.list(), so that undo can go back several steps.
export function commandList(env) {
  const row = (label, hint, run, more) => ({ label, hint, run, vr: false, ...more });
  const list = [
    row('Search', '/', cmd('search')),
    row('Fit', 'F', cmd('fit')),
    row('Expand selection', 'E', cmd('expand.selection')),
    row('Pin selection', 'P', cmd('pin')),
    row('Help', '?', cmd('help')),
    row('Queries', null, cmd('panel', { name: 'queries' })),
    row('Cypher', null, cmd('cypher.open'), cypherOff(env)),
    row('Data schema', null, cmd('model.open')),
    row('Refresh data schema', null, cmd('cache.refresh'), gated(env, 'cacheRefresh')),
    row('Toggle focus', null, cmd('focus.toggle')),
    row('Toggle theme', null, cmd('theme')),
    ...(env.S.queries || []).map(q => ({ label: q.name, hint: 'Query', vr: false, ...queryRun(env, q) })),
  ];
  const { sel, G } = env, past = env.history;
  const steps = [];
  if (past) {
    for (let k = 2; k <= Math.min(FAR, past.at); k++) steps.push(row(`Undo ${k} steps`, past.labels[past.at - k], cmd('history.jump', { steps: -k })));
    for (let k = 2; k <= Math.min(FAR, past.labels.length - past.at); k++) steps.push(row(`Redo ${k} steps`, past.labels[past.at + k - 1], cmd('history.jump', { steps: k })));
  }
  const vr = [
    row('Select all nodes', null, cmd('select.addAll')),
    row('Remove', null, cmd('remove'), off(!sel.nodes.size && !sel.edges.size, 'Nothing selected')),
    row('Copy', null, cmd('copy'), off(!inside(G, sel).nodes.length, 'Select a node to copy')),
    row('Paste', null, cmd('paste'), off(!env.canPaste, 'Nothing copied')),
    row('Undo', past?.labels[past.at - 1] ?? null, cmd('undo'), off(past && !past.at, 'Nothing to undo')),
    row('Redo', past?.labels[past.at] ?? null, cmd('redo'), off(past && past.at >= past.labels.length, 'Nothing to redo')),
    ...steps,
    row('Advanced search', null, cmd('search.advanced')),
    row('Find path', null, cmd('path.find'), off(real(G, [...sel.nodes]).length > 2, 'Select two nodes')),
    row('Close path', null, cmd('path.end'), off(!env.S.path, 'No path is open')),
    row('Walk back', null, cmd('walk', { by: -1 })),
    row('Walk forward', null, cmd('walk', { by: 1 })),
  ];
  return [...list, ...vr.map(r => ({ ...r, vr: true }))].map(r => ({ ...r, ...notYet(env, r.run) }));
}
