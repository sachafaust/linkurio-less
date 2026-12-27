// Diagnostics: the log of the server, with secrets removed. The headset gate does not pass it on, so the window says so.
import { lines, redact } from '../text.js';
import { T, U, gate } from './_kit.js';
import { failed } from './_server.js';

const cmd = (name, args) => ({ cmd: name, args }), SHOW = [{ id: 'query', label: 'Queries' }, { id: '', label: 'All' }, { id: 'server', label: 'Server' }, { id: 'explorer', label: 'Explorer' }]; let app = null;

export default {
  name: 'diagnostics', slot: 'dialog', beside: true, title: 'Diagnostics', icon: 'FileDocumentOutline', size: [50, 38], start(a) { app = a; },
  state: () => { if (app?.gate.diagnostics.ok) setTimeout(() => app.run(cmd('diagnostics.read', { source: 'query' }))); return { source: 'query' }; },
  layout(l, m) {
    const s = l.state, off = gate(m, 'diagnostics'), d = m.data.diagnostics, clear = gate(m, 'cacheRefresh'); l.hint('Queries shows the document of each query, its variables, and the response. Server is the HTTP listener. Explorer is auth and connection tests. Secrets are removed.', { lines: 3 });
    if (off) l.note(`${off} The log is under ≡, Diagnostics on the 2D page.`, { tone: 'warn' });
    l.columns([3, 2], [k => (k || l).segment('show', SHOW.map(o => ({ ...o, off })), s.source, id => { s.source = id; return cmd('diagnostics.read', { source: id }); }), k => (k || l).buttons([{ id: 'clear', label: 'Clear cache', off: clear, tip: 'Drop the saved data schemas for this source. The next read rebuilds them.', do: cmd('cache.clear') }, { id: 'refresh', label: 'Refresh', off, do: () => cmd('diagnostics.read', { source: s.source }) }], { align: 'right' })]);
    l.footer(3.2, () => { if (!off) l.put('Press an entry to copy it.', l.x, l.y + 1.5, { size: T.small, color: l.C.muted, w: l.w - 12 }); l.buttons([{ id: 'close', label: 'Close', do: { close: true } }], { align: 'right' }); });
    if (off) return; const size = T.small, columns = Math.floor((l.w - 0.6) / (size * 0.6021)) - 1, step = 1.7;
    l.scroll('log' + s.source, b => {
      if (!d || d.busy && !d.entries) { b.empty('Loading…', { busy: true }); return; } if (d.error) { b.note(d.error, { tone: 'err' }); return; } if (!d.entries.length) { b.text(s.source === 'query' ? 'No queries yet. Run a search or a saved query, then Refresh.' : 'No log lines yet.', { color: b.C.muted }); return; }
      const rows = d.entries.flatMap((e, i) => { const body = redact(e.message), text = body.includes('\n') ? `${e.t}  ${e.source}\n${body}` : `${e.t}  ${e.source}  ${body}`, all = lines({ value: text }, columns).map((r, n) => ({ t: r.text, i, n, text })); return [...all, { t: '', i: -1 }]; }), spots = new Map();
      b.list(rows, step, r => { if (r.t) b.put(r.t, b.x, b.y + step / 2, { size, mono: true, color: r.n ? b.C.muted : b.C.text }); if (r.i >= 0) { const z = spots.get(r.i); if (z) z.h = b.y + step - z.y; else spots.set(r.i, { y: b.y, h: step, text: r.text }); } });
      const end = b.y; for (const [i, z] of spots) b.zone('entry/' + i, b.x, z.y, b.w, Math.max(3, z.h), { do: cmd('clip.text', { text: z.text, ok: 'Copied the entry' }) }); b.y = end;
    });
  },
  commands: {
    async 'diagnostics.read'(a, x) {
      if (!x.gate.diagnostics.ok) return x.refuse(x.gate.diagnostics.reason); const mine = x.data.diagnostics = { ...x.data.diagnostics, busy: true }; x.touch(); let next; try { const r = await x.api('/api/diagnostics' + (a.source ? `?source=${encodeURIComponent(a.source)}` : '')); next = { entries: [...(r.entries || [])].reverse() }; } catch (e) { next = { error: failed(e) }; } // the newest entry is at the top: a window in space has no "scrolled to the end"
      if (x.data.diagnostics === mine) { x.data.diagnostics = next; x.touch(); } return !next.error;
    },
  },
};
