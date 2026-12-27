// The card on an empty canvas: what the data holds, how to begin, recent views and starter scenes. Words follow index.html.
import { redact } from '../text.js';
import { gate, num } from './_kit.js';
import { cacheItem, cacheText } from './_server.js';
import { wizName } from './connection.js';

const cmd = (name, args) => ({ cmd: name, args }), sleep = ms => new Promise(r => setTimeout(r, ms));
export default {
  name: 'landing', slot: 'center', title: 'linkurio-less', close: false, size: [38, 39],
  show: m => m.S.phase !== 'boot' && !m.G.doc.nodes.size && !m.G.doc.hubs.size && !m.S.busy && !m.data.finding && !m.S.mode?.dialog && !m.panel, // a window that is open would hang right behind it
  /** The note about the data schema comes after 3 s, as on the 2D page: a quick start never shows it. */
  async start(app) { while (app.S.phase === 'boot') await sleep(200); await sleep(3000); if (!app.S.ready) { app.data.slow = true; app.touch(); } },
  layout(l, m) {
    const st = m.S.status || {}, off = name => m.env.missing?.has(name) ? 'Not in VR yet' : null, neo = m.S.source?.kind === 'neo4j', gql = m.S.source?.kind === 'graphql', stat = v => v == null ? '—' : typeof v === 'number' ? num(v) : String(v), item = cacheItem(m.data.cache), sources = m.S.sources || [];
    l.put(gql ? `Read-only ${m.S.source.label}` : neo ? 'Read-only Neo4j' : m.S.ready ? 'No data connection' : 'Starting', l.x, l.y + 0.8, { size: 1.18, weight: 500, color: l.C.teal, w: l.w }); l.y += 1.9;
    l.text(gql ? 'Search a node, open a saved query, or open the data schema. Results stay in this view. Nothing is copied into Neo4j.' : neo || !m.S.ready ? 'Search a node, open a saved query, or write Cypher. Each result adds one neighborhood to the canvas.' : 'Add Neo4j or Wiz on the Mac. Nothing is loaded until a connection is saved.', { lines: 3, color: l.C.muted });
    if (m.S.online === false || st.error) l.note(m.S.online === false ? m.S.down || 'Cannot reach the data source' : redact(st.error), { tone: 'err' });
    l.columns([1, 1, 1], [['Nodes', st.nodes], ['Relationships', st.edges], ['Database', gql ? m.S.source.label : st.database]].map(([k, v]) => q => { const b = q || l; b.put(stat(v), b.x + b.w / 2, b.y + 1.1, { align: 'center', weight: 600, size: 1.6, w: b.w }); b.put(k, b.x + b.w / 2, b.y + 2.7, { align: 'center', size: 1.12, color: l.C.muted, w: b.w }); b.y += 3.8; }));
    const foot = h => l.footer(h, () => { l.buttons([{ id: 'neo4j', label: 'Neo4j connection', tone: 'link', icon: 'DatabaseOutline', do: cmd('dialog', { name: 'connection', args: { kind: 'neo4j' } }) }, { id: 'wiz', label: sources.some(s => s.kind === 'graphql') ? `${wizName(m)} connection` : 'Add Wiz', tone: 'link', icon: 'GraphOutline', do: cmd('dialog', { name: 'connection', args: { kind: 'graphql' } }) }]); l.y -= 0.4; l.buttons([{ id: 'diagnostics', label: 'Diagnostics', tone: 'link', icon: 'FileDocumentOutline', off: gate(m, 'diagnostics'), do: cmd('dialog', { name: 'diagnostics' }) }, { id: 'help', label: 'Help', tip: 'Help and shortcuts', tone: 'link', icon: 'HelpCircleOutline', do: cmd('help') }, { id: 'settings', label: 'Settings', tone: 'link', icon: 'Cog', off: off('dialog/settings'), do: cmd('dialog', { name: 'settings' }) }]); });
    if (!m.S.ready) { l.empty('Initializing…', { busy: true }); if (m.data.slow) l.hint('Reading the data schema. The first time can take a minute. This machine keeps the result for the next start.', { lines: 3 }); foot(6.4); return; }
    l.tiles([
      { id: 'search', icon: 'Magnify', label: 'Search', sub: 'Find a node or relationship', do: cmd('search') }, { id: 'queries', icon: 'CodeBraces', label: 'Queries', sub: 'Open a saved query', off: off('panel/queries') || (neo || gql ? null : 'Add a data connection to open its queries.'), do: cmd('panel', { name: 'queries' }) },
      ...(neo ? [{ id: 'cypher', icon: 'CodeBracesBox', label: 'Cypher', sub: 'One read-only statement', off: off('cypher.open'), do: cmd('cypher.open') }] : []), { id: 'data-model', icon: 'DatabaseOutline', label: 'Data schema', sub: 'Labels, links, properties', off: off('model.open'), do: cmd('model.open') },
    ].map(({ sub, icon, ...t }) => ({ ...t, tip: sub })), { across: neo ? 4 : 3, h: 3.2 });
    foot(6.4);
    l.scroll('land', b => {
      if (m.data.scenes?.length) { b.caption('Starter scenes'); const s = m.data.scenes; for (let i = 0; i < s.length; i += 2) b.columns([1, 1], s.slice(i, i + 2).map(x => q => (q || b).row({ id: 'scene/' + x.id, label: x.label, icon: 'GraphOutline', do: cmd('scene.open', { id: x.id }) }))); }
      const views = m.data.views || []; if (views.length) b.caption('Recent views'); for (const v of views.slice(0, 6)) b.row({ id: 'view/' + v.id, label: v.title, icon: 'FolderOpenOutline', right: `${num(v.nodes)} nodes`, do: cmd('view.open', { id: v.id }) });
      b.gap(0.3); b.row({ id: 'coach', label: 'Learn in 8 steps', icon: 'HelpCircleOutline', do: cmd('help.coach', { do: 'start' }) });
      if (sources.length > 1) b.select('source', { label: 'Data source', value: m.S.source?.id, options: sources, off: gate(m, 'source'), pick: id => cmd('source.switch', { id }) });
      if (item) { b.gap(0.3); b.hint(cacheText(m.data.cache, item), { lines: 3 }); b.buttons([{ id: 'refresh', label: 'Refresh', icon: 'Refresh', off: gate(m, 'cacheRefresh') || (item.rebuilding ? 'Refreshing' : null), do: cmd('cache.refresh', { what: 'schema' }) }]); }
    });
  },
};
