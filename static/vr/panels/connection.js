// Neo4j connection and Wiz connection: how it stands. The forms and every password stay on the Mac (spec P-109).
import { redact } from '../text.js';
import { gate, num } from './_kit.js';
import { cacheItem, cacheText } from './_server.js';
import { sourceMenu } from './status.js';

const cmd = (name, args) => ({ cmd: name, args });
export default {
  name: 'connection', slot: 'dialog', title: (m, a) => `${a.kind === 'graphql' ? wizName(m) : a.kind === 'neo4j' ? 'Neo4j' : m.S.source?.label || 'Data'} connection`, icon: 'DatabaseOutline', size: [40, 'auto'],
  layout(l, m) {
    const { S } = m, st = S.status || {}, kind = l.args.kind || S.source?.kind, mine = kind === S.source?.kind, saved = (S.sources || []).filter(s => s.kind === kind), label = kind === 'graphql' ? wizName(m) : 'Neo4j', item = cacheItem(m.data.cache);
    if (S.online === false) l.note(S.down || 'Cannot reach the data source', { tone: 'err' }); else if (st.error) l.note(redact(st.error), { tone: 'err' });
    if (!mine) l.text(saved.length ? `${saved[0].label} is connected on the Mac. It is not the source on view.` : `No ${label} connection is saved on the Mac.`, { lines: 3 });
    else { const row = (k, v) => { if (v == null || v === '') return; l.put(k, l.x, l.y + 1.1, { size: 1.18, color: l.C.muted, w: 12 }); l.put(String(v), l.x + 13, l.y + 1.1, { w: l.w - 13 }); l.box(l.x, l.y + 2.2, l.w, 0.05, { r: 0, fill: l.C.line }); l.y += 2.3; };
      row('Source', S.source?.label); row('Server', st.server); row('Database', kind === 'neo4j' ? st.database : null); row('Nodes', st.nodes == null ? 'Instances load when you search or expand' : `${st.nodes_floor ? 'at least ' : ''}${num(st.nodes)}`); row('Relationships', st.edges == null ? null : num(st.edges)); row('Access', 'Read-only'); l.gap(0.5); if (item) l.hint(cacheText(m.data.cache, item), { lines: 3 }); }
    l.note(`Change this on the Mac: open the 2D page there, then ≡, ${label} connection. Addresses and passwords are never typed in the headset.`); const others = sourceMenu(m), off = gate(m, 'source');
    l.buttons([others.length > 1 && { id: 'source', label: 'Data source', off, do: () => ({ menu: others, title: 'Data source' }) }, { id: 'diagnostics', label: 'Diagnostics', off: gate(m, 'diagnostics'), do: cmd('dialog', { name: 'diagnostics' }) }, { id: 'close', label: 'Close', tone: 'primary', do: { close: true } }].filter(Boolean), { align: 'right' });
  },
};
export const wizName = m => { const g = (m.S.sources || []).find(s => s.kind === 'graphql'); return g?.adapter === 'generic' ? 'GraphQL' : 'Wiz'; };
