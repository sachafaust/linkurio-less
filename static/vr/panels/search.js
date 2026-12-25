// The search box (runSearch, pickSearch and searchRowsHtml of app.js): nodes or relationships, everywhere or on the canvas.
// A press on a result adds it, selects it and goes to it. Enter takes the marked result, or the first one.
import { fmt, mark, subline } from '../text.js';
import { num } from './_kit.js';

const KINDS = [{ id: 'node', label: 'Nodes' }, { id: 'edge', label: 'Edges' }], SCOPES = [{ id: 'all', label: 'All' }, { id: 'local', label: 'Local' }], CLOSE = { cmd: 'panel.close', args: { name: 'search' } }, LOCAL = 30, LIMIT = 25;
let asked = 0, running = null; // the search on its way, so that Enter does not ask twice

/** What is on the canvas and holds the text in a property, its caption or its type. */
export function local(doc, style, kind, q) {
  const low = q.toLowerCase(), has = props => Object.values(props || {}).some(v => fmt(v).toLowerCase().includes(low)), out = [];
  for (const x of (kind === 'node' ? doc.nodes : doc.raw).values()) if ((kind === 'node' ? style.nodeCaption(x) : x.type).toLowerCase().includes(low) || has(x.props)) { out.push(x); if (out.length === LOCAL) break; }
  return out;
}
/** The results by category or type, in the order they came: also the order of the rows. */
const grouped = items => { const by = new Map(); for (const n of items) { const k = n.category || n.type || 'Node'; if (!by.has(k)) by.set(k, []); by.get(k).push(n); } return by; };
const inOrder = items => [...grouped(items).values()].flat();
const isFor = (d, a) => d && d.q === a.q && d.kind === a.kind && d.scope === a.scope;

async function look({ q = '', kind = 'node', scope = 'all' }, app) {
  const a = { q: q.trim(), kind, scope }, mine = ++asked, { data } = app; if (!a.q) { data.search = null; app.touch(); return; }
  if (scope === 'local') { data.search = { ...a, items: local(app.S.doc, app.style, kind, a.q), busy: false }; app.touch(); return; }
  data.search = { ...a, items: [], busy: true }; app.touch(); let done;
  try { const r = await app.api(`/api/search?type=${kind}&limit=${LIMIT}&q=${encodeURIComponent(a.q)}`); done = { ...a, items: (kind === 'node' ? r.nodes : r.edges) || [], busy: false }; } catch (e) { done = { ...a, items: [], busy: false, error: e.message }; }
  if (mine === asked) { data.search = done; app.touch(); }
}
const find = (a, app) => { const p = running = look(a, app).finally(() => { if (running === p) running = null; }); return p; };

export default {
  name: 'search', slot: 'search', title: 'Search', icon: 'Magnify', size: [44, 31], state: () => ({ kind: 'node', scope: 'all', active: -1 }), closeWith: CLOSE,
  commands: {
    'search.find': find,
    'search.pick'({ kind, item }, app) { const q = app.data.search?.q; if (q?.length > 1) app.store.addSearch(q); return app.ops.searchPick(kind, item); }, // a search that led somewhere is worth keeping, not each letter
    /** Enter: waits for the results of what was typed, then takes one. */
    async 'search.enter'({ active = -1, ...a }, app) {
      if (!isFor(app.data.search, a)) await find(a, app); else if (running) await running; const d = app.data.search; if (!isFor(d, a) || d.busy) return; const list = inOrder(d.items), item = list[Math.max(0, active)] || list[0];
      if (item && app.ui.isOpen('search')) { await app.run(CLOSE); return app.run({ cmd: 'search.pick', args: { kind: a.kind, item } }); }
    },
    'search.reveal'({ id }, app) { app.ui.reveal('search', id); },
    /** Search this: from a property of the inspector. */
    async 'search.this'({ text }, app) { await app.run({ cmd: 'search' }); const s = app.ui.panel('search').state; s.active = -1; s.scope = 'all'; app.ui.setField('search', 'q', text); return find({ q: text, kind: s.kind }, app); },
  },
  layout(l, m) {
    const s = l.state, wiz = m.S.source?.kind === 'graphql'; if (wiz) s.kind = 'node';
    const now = q => ({ q: q.trim(), kind: s.kind, scope: s.scope }), ask = q => { s.active = -1; return { cmd: 'search.find', args: now(q) }; }, pick = n => [CLOSE, { cmd: 'search.pick', args: { kind: s.kind, item: n } }];
    const q = l.value('q').trim(), found = m.data.search, fresh = isFor(found, now(q)), items = fresh ? found.items : [], order = inOrder(items);
    const scopes = k => (k || l).segment('scope', SCOPES, s.scope, id => { s.scope = id; return ask(l.value('q')); }), more = k => (k || l).buttons([{ id: 'advanced', label: 'Advanced', tone: 'link', do: { cmd: 'search.advanced', args: { q, kind: s.kind } } }], { align: 'right' });
    if (wiz) l.columns([2, 1], [scopes, more]); else l.columns([3, 3, 2], [k => (k || l).segment('kind', KINDS, s.kind, id => { s.kind = id; return ask(l.value('q')); }), scopes, more]);
    l.search('q', { placeholder: 'Search by name, account, or ARN', wait: 180, change: ask, enter: t => ({ cmd: 'search.enter', args: { ...now(t), active: s.active } }), arrow: by => { if (!order.length) return null; s.active = Math.max(0, Math.min(order.length - 1, s.active + by)); return { cmd: 'search.reveal', args: { id: 'r/' + order[s.active].id } }; } });
    l.scroll(`r${q}/${s.kind}/${s.scope}`, b => {
      if (!q) { const old = m.data.searches || []; b.empty('Type to search every node by its properties.'); if (old.length) b.heading('Recent searches'); for (const t of old) b.row({ id: 'recent/' + t, label: t, icon: 'Magnify', do: () => [{ field: 'q', value: t }, ask(t)] }); return; }
      if (fresh && found.error) { b.note(found.error, { tone: 'err', label: 'Retry', do: () => ask(q) }); return; } if (!fresh || found.busy) { b.empty('Searching…', { busy: true }); return; } if (!items.length) { b.empty('No result'); return; }
      const nameOf = (n, id) => { const x = n || m.G.doc.nodes.get(id); return x ? m.style.nodeCaption(x) : '?'; }; let i = 0;
      for (const [k, list] of grouped(items)) {
        const node = s.kind === 'node', look = node ? m.style.node(list[0]) : null; b.chip(k, b.x, b.y + 0.5, { color: node ? m.style.cat(k).color : m.style.edge(k).color, icon: look?.icon, max: b.w - 6 }); b.put(num(list.length), b.x + b.w - 0.4, b.y + 1.4, { align: 'right', color: b.C.muted }); b.y += 2.7;
        for (const n of list) {
          const on = i++ === s.active, sub = subline(n.props, q), here = node ? m.G.doc.nodes.has(n.id) : m.G.doc.raw.has(n.id);
          b.row({ id: 'r/' + n.id, on, label: mark(node ? m.style.nodeCaption(n) : `${n.type} · ${nameOf(n.sourceNode, n.source)} → ${nameOf(n.targetNode, n.target)}`, q), sub: sub.length ? sub : undefined, h: 4, medal: node ? m.style.node(n) : undefined, line: node ? undefined : m.style.edge(n.type).color, right: here ? 'On canvas' : undefined, do: pick(n), pull: { kind: s.kind, item: n } });
        }
      }
    });
  },
};
