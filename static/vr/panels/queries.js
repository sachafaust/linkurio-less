// Queries: the saved queries of this connection, their editor, and the file that was refused in part.
// Running and previewing Cypher works in the headset. Every write goes through the capability flag.
import { fmt } from '../text.js';
import { T, U, gate, measure, num, twoLines } from './_kit.js';
import { failed, graphBody, send } from './_server.js';

const cmd = (name, args) => ({ cmd: name, args }), CLOSE = { close: true };
const isNeo = m => m.S.source?.kind === 'neo4j', isGql = m => m.S.source?.kind === 'graphql', isWiz = m => isGql(m) && m.S.source.adapter === 'wiz';
const editable = m => isNeo(m) || isWiz(m), kindOf = q => q.kind || (q.graphql ? 'graphql' : 'cypher');
export function matches(q, term) { const text = [q.name, q.description, ...(q.tags || [])].join('\n').toLowerCase(); return String(term).toLowerCase().split(/\s+/).filter(Boolean).every(w => text.includes(w)); }
export const parseTags = text => String(text || '').split(',').map(t => t.trim()).filter(Boolean);
const runOff = (m, q) => kindOf(q) === 'graphql' ? gate(m, 'graphql') : null;
const edit = args => cmd('dialog', { name: 'query-edit', args });

/** The four buttons of a row in the 2D panel, as the menu of a row. */
const rowMenu = (m, q) => [
  { id: 'run', type: 'item', label: 'Run', icon: 'PlayOutline', run: cmd('query.run', { id: q.id }), disabled: !!runOff(m, q), reason: runOff(m, q) },
  { id: 'edit', type: 'item', label: q.builtin ? 'Edit a copy' : 'Edit', icon: 'PencilOutline', run: edit({ query: q }) },
  { id: 'duplicate', type: 'item', label: 'Duplicate', icon: 'ContentCopy', run: cmd('query.duplicate', { id: q.id }), disabled: !!gate(m, 'saveQuery'), reason: gate(m, 'saveQuery') },
  { id: 'delete', type: 'item', label: q.builtin ? 'Hide' : 'Delete', icon: 'TrashCanOutline', danger: true, run: cmd('query.delete', { id: q.id }), disabled: !!gate(m, 'saveQuery'), reason: gate(m, 'saveQuery') },
];

function queryRow(b, m, q) {
  const C = b.C, off = runOff(m, q), end = 3.2, w = b.w - end, size = T.body, k = Math.round(size * U), names = measure(q.name, k, 500) <= w * U ? [q.name] : twoLines(q.name, w * U, k, 500), h = names.length * 1.7 + 2.5, y = b.y;
  names.forEach((t, i) => b.put(t, b.x, y + 1.35 + i * 1.7, { size, weight: 500, color: off ? C.off : C.text, w: w + 0.1 }));
  let x = b.x; const ty = y + names.length * 1.7 + 1.25; if (q.builtin) { x += b.put('built-in', x, ty, { size: T.small, color: C.teal }) + 0.6; } b.put((q.tags || []).join(' · '), x, ty, { size: T.small, color: C.muted, w: b.x + w - x });
  b.glyph('DotsHorizontal', b.x + b.w - end / 2, y + h / 2, 1.7, C.muted); b.zone('more/' + q.id, b.x + b.w - end, y, end, h, { tip: 'Run, edit, duplicate, delete', do: () => ({ menu: rowMenu(m, q), title: q.name }) });
  b.zone('run/' + q.id, b.x, y, w, h, { do: cmd('query.run', { id: q.id }), off, tip: q.description || null, menu: () => rowMenu(m, q) }); b.box(b.x, y + h - 0.05, b.w, 0.05, { r: 0, fill: C.line }); b.y += h;
}

export const queries = {
  name: 'queries', slot: 'tool', title: 'Queries', icon: 'CodeBraces', size: [24, 40],
  layout(l, m) {
    const all = m.S.queries || [], neo = isNeo(m), can = editable(m);
    if (!can) { l.hint(isGql(m) ? 'This GraphQL source has no saved queries.' : 'Add a data connection to see its queries.', { lines: 4 }); return; }
    l.hint(neo ? 'Read-only Cypher. Press a query to add its result to the visualization. Focus dims everything outside that result.' : 'Wiz graph search. Press a query to add its entities to the visualization.', { lines: 4 });
    l.switch('focus', 'Focus the last query', !!m.G.doc.result.on, () => cmd('focus.toggle')); if (all.length) l.search('q', { placeholder: 'Name, tag, or description' });
    l.footer(3.2, () => {
      const y = l.y, room = l.w - 3.4 - 0.4, a = neo ? room * 0.56 : 0; l.key({ id: 'menu', icon: 'DotsHorizontal', tip: 'Import, export, and restore', do: { open: 'queries' } }, l.x, y, 3.2);
      if (neo) l.key({ id: 'code', label: 'Code a query', do: cmd('cypher.open') }, l.x + 3.5, y, a); l.key({ id: 'new', label: 'New query', tone: 'primary', do: edit({}) }, l.x + 3.5 + a + 0.3, y, l.w - 3.8 - a);
    });
    const term = l.value('q').trim(), hits = all.filter(q => matches(q, term)), mine = hits.filter(q => !q.builtin);
    l.scroll('list' + term, b => {
      for (const q of hits) if (q.builtin) queryRow(b, m, q); if (mine.length) { b.gap(0.4); b.heading('My queries'); for (const q of mine) queryRow(b, m, q); }
      if (!all.length) b.text('No saved queries for this connection. Use New query to add one.', { color: b.C.muted }); else if (!hits.length) b.empty('No query matches the search.');
    });
  },
};

// ---------- the editor --------------------------------------------------------------------
const RULE = { cypher: 'Read-only Cypher. Write clauses (CREATE, MERGE, SET, DELETE, …) are refused, and every query runs in a READ transaction.', wiz: 'Read-only Wiz graph search. A mutation is refused.', graphql: 'Read-only GraphQL. A mutation or a subscription is refused.' };
let seen = 0;
/** What a preview gave, as the 2D dialog shows it. r = { busy } | { ok, message, note, nodes, edges, rows, total, columns } */
export function outcome(l, r, per = 10) {
  if (!r) return; if (r.busy) { l.empty('Running…', { busy: true }); return; } if (r.fine) { l.note(r.fine, { icon: 'CheckCircle' }); return; } if (!r.ok) { if (r.message) l.note(r.message, { tone: 'err' }); return; }
  l.hint(`${num(r.nodes)} nodes · ${num(r.edges)} edges${r.columns ? ` · ${num(r.total)} rows` : ''}${r.note ? ' — ' + r.note : ''}`, { lines: 3 });
  if (r.columns?.length) l.table('rows', { columns: r.columns.map((c, i) => ({ key: String(i), label: c })), rows: r.rows.map((row, i) => ({ id: String(i), cells: Object.fromEntries(row.map((v, k) => [k, v])) })), text: fmt, per, width: 10, first: 0 });
}

export const editor = {
  name: 'query-edit', slot: 'dialog', icon: 'CodeBraces', size: [46, 38], title: (m, a) => (a.query?.id ? (a.query.builtin ? 'Edit built-in query' : 'Edit query') : 'New query'),
  state: a => ({ key: ++seen, q: a?.query || null, tried: false, dirty: false, dirtyText: 'Discard the unsaved changes to this query?' }),
  layout(l, m) {
    const s = l.state, q = s.q, kind = q ? kindOf(q) : isNeo(m) ? 'cypher' : 'graphql', gql = kind === 'graphql', first = { name: q?.name || '', tags: (q?.tags || []).join(', '), description: q?.description || '', body: q?.[kind] || '', vars: gql ? JSON.stringify(q?.variables || {}, null, 2) : '' };
    const read = () => ({ name: s.text.name, description: s.text.description, tags: parseTags(s.text.tags), kind, [kind]: s.text.body, ...(gql ? { variables: s.text.vars } : {}) });
    const now = s.text || (s.text = { ...first }), field = (id, more = {}) => ({ value: now[id], change: v => { now[id] = v; s.dirty = Object.keys(first).some(k => now[k] !== first[k]); }, ...more }); // a field that is left shows what the panel gives it
    const out = m.data.tryout?.key === s.key ? m.data.tryout : null, busy = out?.busy ? 'Still running' : null, args = () => ({ key: s.key, id: q?.id || null, query: read() }), save = gate(m, 'saveQuery') || busy;
    l.footer(3.2, () => {
      const y = l.y; l.buttons([{ id: 'validate', label: 'Validate', off: gate(m, 'validate') || busy, do: () => cmd('query.validate', args()) }, { id: 'preview', label: 'Preview', off: (gql && gate(m, 'graphql')) || busy, do: () => cmd('query.preview', args()) }]); l.y = y;
      l.buttons([{ id: 'cancel', label: 'Cancel', do: CLOSE }, { id: 'save', label: 'Save', off: save, do: () => cmd('query.save', args()) }, { id: 'save-run', label: 'Save and run', tone: 'primary', off: save, do: () => cmd('query.save', { ...args(), run: true }) }], { align: 'right' });
    });
    l.scroll('form', b => {
      if (gate(m, 'saveQuery')) b.hint(`Preview runs here. ${gate(m, 'saveQuery')}`, { lines: 2 }); if (q?.id && q.builtin) b.hint('Saving makes your own copy and hides the built-in. Restore built-in queries in the menu of the Queries panel brings it back.', { lines: 3 });
      if (out) outcome(b, out, 5);
      b.columns([3, 2], [k => (k || b).field('name', field('name', { label: 'Name', max: 120 })), k => (k || b).field('tags', field('tags', { label: 'Tags', placeholder: 'aws, network' }))]); b.field('description', field('description', { label: 'Description', max: 2000 }));
      b.hint(RULE[gql ? (isWiz(m) ? 'wiz' : 'graphql') : 'cypher'], { lines: 3 }); b.area('body', field('body', { rows: 8, placeholder: gql ? 'query Name($projectId: String!) { graphSearch(...) { ... } }' : 'MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 50' }));
      if (gql) b.area('vars', field('vars', { rows: 5, label: 'Variables (JSON object)' }));
    });
  },
};
export const skipped = {
  name: 'query-import', slot: 'dialog', title: 'Import queries', size: [40, 'auto'],
  layout(l) { const a = l.args, list = a.skipped || []; l.hint(`Imported ${num(a.added)}. Skipped ${list.length}:`); l.footer(3.2, () => l.buttons([{ id: 'ok', label: 'Close', tone: 'primary', do: CLOSE }], { align: 'right' })); l.scroll('skipped', b => { for (const s of list) b.pair(`${s.index + 1}. ${s.name || '(no name)'}`, s.reason); }); },
};

// ---------- commands ------------------------------------------------------------------------
const find = (app, id) => app.S.queries.find(q => q.id === id), ies = n => `quer${n === 1 ? 'y' : 'ies'}`;
const take = (app, r) => { if (Array.isArray(r?.queries)) app.S.queries = r.queries; app.touch(); return r; };
const blocked = (app, feature) => (app.gate[feature]?.ok ? false : (app.refuse(app.gate[feature]?.reason), true));
/** Runs `work` for one editor. The answer goes to that editor only, and a closed one ignores it. */
async function trying(app, key, work) { app.data.tryout = { key, busy: true }; app.touch(); let r; try { r = await work(); } catch (e) { r = { ok: false, message: failed(e) }; } if (app.data.tryout?.key === key) { app.data.tryout = r ? { ...r, key } : null; app.touch(); } return r; }
export function parseVariables(text) {
  let v = {}; try { v = String(text || '').trim() ? JSON.parse(text) : {}; } catch (e) { throw new Error(`Variables must be a JSON object. The text is not JSON: ${e.message}`); } if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Variables must be a JSON object.'); return v;
}
queries.commands = {
  'query.preview': (a, app) => trying(app, a.key, async () => {
    const q = a.query; if (q.kind !== 'graphql') return app.ops.preview(q.cypher); if (!app.gate.graphql.ok) return { ok: false, message: app.gate.graphql.reason };
    const r = await app.api('/api/graphql', graphBody(app, { document: q.graphql, variables: parseVariables(q.variables) }), { ms: 70000 }); return { ok: true, nodes: r.nodes.length, edges: r.edges.length, note: r.truncation?.message };
  }).then(r => !!r?.ok),
  'query.validate': (a, app) => !blocked(app, 'validate') && trying(app, a.key, async () => ({ ok: true, fine: (await app.api('/api/queries/validate', a.query)).note || 'No write clauses found. Preview runs it.' })).then(r => !!r?.ok),
  async 'query.save'(a, app) {
    if (blocked(app, 'saveQuery')) return false; let saved = null; const query = a.query.kind === 'graphql' ? { ...a.query } : a.query;
    await trying(app, a.key, async () => { const r = take(app, a.id ? await send(app, 'PUT', '/api/queries/' + encodeURIComponent(a.id), query) : await send(app, 'POST', '/api/queries', query)); saved = r.query; app.say({ text: r.hid ? 'Saved your copy. The built-in query is hidden.' : `Saved "${r.query.name}"`, ms: 3500 }); return null; });
    if (!saved) return false; app.ui.close('query-edit'); return a.run ? app.run(cmd('query.run', { id: saved.id })) : true;
  },
  /** Save of "Code a query": the text and a name. */
  async 'query.keep'(a, app) { if (blocked(app, 'saveQuery')) return false; const r = take(app, await send(app, 'POST', '/api/queries', { name: a.name.trim() || 'Untitled query', kind: 'cypher', cypher: a.text, tags: [] })); app.say({ text: `Saved "${r.query.name}" to the queries panel`, ms: 3000 }); },
  async 'query.duplicate'(a, app) {
    const q = find(app, a.id); if (!q) return app.refuse('Not found'); if (blocked(app, 'saveQuery')) return false; const kind = kindOf(q);
    const r = take(app, await send(app, 'POST', '/api/queries', { name: `${q.name} (copy)`.slice(0, 120), description: q.description || '', tags: q.tags || [], kind, [kind]: q[kind], ...(kind === 'graphql' ? { variables: q.variables || {} } : {}) })); app.say(`Saved "${r.query.name}"`);
  },
  async 'query.delete'(a, app) {
    const q = find(app, a.id); if (!q) return app.refuse('Not found'); if (blocked(app, 'saveQuery')) return false; const last = !q.builtin && q.replaces && !app.S.queries.some(o => o.id !== q.id && o.replaces === q.replaces);
    const text = q.builtin ? `Hide the built-in query "${q.name}"? Restore built-in queries brings it back.` : last ? `Delete your copy "${q.name}"? The built-in query it replaced shows again.` : `Delete the query "${q.name}"?`;
    if (!await app.ui.ask('confirm', { title: q.builtin ? 'Hide query' : 'Delete query', text, ok: q.builtin ? 'Hide' : 'Delete', danger: true })) return false;
    const r = take(app, await send(app, 'DELETE', '/api/queries/' + encodeURIComponent(q.id))), back = r.restored_builtin ? ` The built-in "${r.restored_builtin.name}" shows again.` : '';
    app.say({ text: `${q.builtin ? 'Hid' : 'Deleted'} "${q.name}".${back}`, ms: 6000, action: { label: 'Undo', run: cmd('query.undelete', { builtin: !!r.builtin, id: q.id, name: q.name, query: r.query }) } });
  },
  async 'query.undelete'(a, app) { if (blocked(app, 'saveQuery')) return false; take(app, a.builtin ? await send(app, 'POST', '/api/queries/restore-builtins', { ids: [a.id] }) : await send(app, 'POST', '/api/queries', a.query)); app.say(`Restored "${a.name}"`); },
  async 'query.restore'(a, app) { if (blocked(app, 'saveQuery')) return false; const r = take(app, await send(app, 'POST', '/api/queries/restore-builtins', {})); app.say(r.restored ? `Restored ${r.restored} built-in ${ies(r.restored)}` : 'No built-in query is hidden'); },
  /** With `entries`, the content of a file. Without, it asks for the file, which a browser only shows outside VR. */
  async 'query.import'(a, app) {
    if (blocked(app, 'importQuery')) return false; let { entries } = a;
    if (!entries) {
      if (globalThis.__vr?.presenting) return app.refuse('A file can only be chosen on the page outside VR. Exit VR, then import it there.');
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' }), file = await new Promise(done => { input.onchange = () => done(input.files[0]); input.oncancel = () => done(null); input.click(); }); if (!file) return false;
      try { entries = JSON.parse(await file.text()); } catch { return app.refuse(`${file.name} is not JSON.`); }
    }
    const r = take(app, await send(app, 'POST', '/api/queries/import', entries)), lost = r.skipped || []; if (lost.length) void app.ui.ask('query-import', { added: r.added, skipped: lost }); else app.say(`Imported ${r.added} ${ies(r.added)}`);
  },
};
export default [queries, editor, skipped];
