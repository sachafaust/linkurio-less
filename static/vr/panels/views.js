// Saved visualizations: Open, and the name asked for by Save and Save as. They live in this headset's browser only.
import { num } from './_kit.js';

const cmd = (name, args) => ({ cmd: name, args }), CLOSE = { close: true }, UNTITLED = 'Untitled visualization';
const when = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); };

export const open = {
  name: 'views', slot: 'dialog', beside: true, title: 'Open visualization', icon: 'FolderOpenOutline', size: m => (m.data.views?.length ? [44, Math.min(34, 17 + m.data.views.length * 4)] : [38, 15]),
  layout(l, m) {
    const list = m.data.views || [], now = m.S.view?.id; if (!list.length) { l.footer(3.2, () => l.buttons([{ id: 'close', label: 'Close', do: CLOSE }, { id: 'save', label: 'Save this view', tone: 'primary', off: m.G.nodes.length ? null : 'The canvas is empty', do: () => [CLOSE, cmd('view.save')] }], { align: 'right' })); l.empty('No saved visualization in this browser yet.'); return; }
    if (list.length > 6) l.search('q', { placeholder: 'Name' }); const q = l.value('q').trim().toLowerCase(), hits = list.filter(v => String(v.title).toLowerCase().includes(q));
    l.footer(1.8, () => l.hint('Saved in this headset only. Views saved on the Mac stay on the Mac.', { lines: 1 }));
    l.scroll('views' + q, b => {
      for (const v of hits) b.row({ id: 'open/' + v.id, h: 4, icon: 'GraphOutline', label: v.title, bold: v.id === now, sub: `${num(v.nodes)} nodes · ${when(v.updated)}${v.id === now ? ' · open now' : ''}`, do: () => [{ answer: v.id }, cmd('view.open', { id: v.id })], end: [{ id: 'delete/' + v.id, icon: 'TrashCanOutline', tip: 'Delete', do: cmd('view.discard', { id: v.id, title: v.title }) }] });
      if (!hits.length) b.empty('No match');
    });
  },
  commands: {
    async 'view.discard'(a, app) { if (!await app.ui.ask('confirm', { title: 'Delete visualization', text: `Delete "${a.title}"? This cannot be undone.`, ok: 'Delete', danger: true })) return false; return app.run(cmd('view.delete', { id: a.id })); },
    /** Without a title: a saved view is written again, a new one asks for its name. quick: the chip of the status bar, which saves at once. */
    'view.save'(a, app) { const v = app.store.view; if (!v.saved && !a.title && !a.quick) { void app.ui.ask('save-as', {}); return true; } return save(app, { title: a.title }, v.saved && !a.title ? 'Saved' : null, a.quick && !v.saved); },
    'view.saveAs'(a, app) { if (a.title) return save(app, { title: a.title, asNew: true }); void app.ui.ask('save-as', { asNew: true }); return true; },
  },
};
function save(app, { title, asNew = false }, text, rename) {
  const r = app.store.save({ doc: app.S.doc, camera: app.space.camera(), source: app.S.source }, { title, asNew }); app.touch(); if (!r.ok) { app.say({ text: r.message, error: true, ms: 5000 }); return false; }
  app.say({ text: text || `Saved as ${app.store.view.title}`, cue: 'arrive', ...(rename ? { ms: 6000, action: { label: 'Name it', run: cmd('dialog', { name: 'save-as', args: { rename: true } }) } } : {}) }); return true;
}

export const saveAs = {
  name: 'save-as', slot: 'dialog', title: (m, a) => (a.asNew ? 'Save as' : 'Save visualization'), icon: 'ContentSave', size: [36, 'auto'], at: { el: 4 }, state: () => ({ name: null }),
  layout(l, m) {
    const a = l.args, was = m.S.view?.title || UNTITLED, s = l.state, go = () => { const title = l.state.name.trim() || UNTITLED; return [{ answer: title }, cmd(a.asNew ? 'view.saveAs' : 'view.save', { title })]; };
    s.name ??= a.asNew ? `${was} (copy)` : was; l.field('name', { label: 'Name', value: s.name, change: v => { s.name = v; }, max: 120, enter: go }); l.hint('Saved in this browser only (localStorage). Nothing is shared.', { lines: 2 });
    l.gap(0.4); l.buttons([{ id: 'cancel', label: 'Cancel', do: CLOSE }, { id: 'save', label: 'Save', tone: 'primary', do: go }], { align: 'right' });
  },
};
export default [open, saveAs];
