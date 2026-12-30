// The command palette: the rows of menus.commandList, then nodes that match what was typed. Usable without typing.
import { canUse, DISCIPLINES, inRoom } from '../powers.js';
import { mark, subline } from '../text.js';

const SHUT = { cmd: 'panel.close', args: { name: 'commands' } }, MORE = [{ label: 'Open…', hint: null, run: { cmd: 'view.open' } }, { label: 'Save…', hint: null, run: { cmd: 'view.save' } }, { label: 'Powers…', hint: null, run: { cmd: 'dialog', args: { name: 'powers' } } }, { label: 'Take a screenshot', hint: null, run: { cmd: 'shot.take' } }, { label: 'Export image…', hint: null, run: { cmd: 'export.image' } }, { label: 'Export data…', hint: null, run: { cmd: 'export.data' } }, { label: 'Canvas budget…', hint: null, run: { cmd: 'dialog', args: { name: 'budget' } } }, { label: 'Settings…', hint: null, run: { cmd: 'dialog', args: { name: 'settings' } } }];
/** Every power and skill by name, with its discipline at the right. The name of a discipline finds all of its skills. */
const skills = room => DISCIPLINES.flatMap(d => d.list.map(p => ({ label: inRoom(p, room).label, hint: d.label, skill: true, disabled: !canUse(p, room), reason: room === 'model' ? 'That works on your graph' : 'That works in the data schema', run: { cmd: 'power', args: { name: p.name } } })));
const row = (r, i, q) => ({ id: 'cmd/' + i, label: mark(r.label, q), right: r.hint ? String(r.hint).slice(0, 26) : undefined, off: r.disabled ? r.reason : null, do: [SHUT, r.run] });
export default {
  name: 'commands', slot: 'search', title: 'Commands', icon: 'FormatListBulleted', size: [44, 31], fresh: true, state: () => ({}),
  layout(l, m) {
    const list = m.commands.length ? m.commands : [], rows = [...list, ...MORE.map(r => ({ ...r, vr: true })), ...skills(m.S.room || 'graph')].map((r, i) => ({ r, i })), found = m.data.search, search = q => ({ cmd: 'search.find', args: { q, kind: 'node' } });
    const pass = q => rows.filter(({ r }) => r.label.toLowerCase().includes(q) || q && r.skill && r.hint.toLowerCase().includes(q)), pick = n => [SHUT, { cmd: 'search.pick', args: { kind: 'node', item: n } }], first = q => { const p = pass(q).find(({ r }) => !r.disabled); return p ? row(p.r, p.i, '').do : found?.q.toLowerCase() === q && found.items[0] ? pick(found.items[0]) : null; };
    l.search('q', { placeholder: 'Commands, queries, or nodes', wait: 180, change: search, enter: t => first(t.trim().toLowerCase()) });
    const q = l.value('q').trim().toLowerCase(), hits = pass(q), nodes = q.length > 1 && found?.kind === 'node' && found.q.toLowerCase() === q ? found.items.slice(0, 15) : [];
    l.scroll('list' + q, b => {
      const plain = hits.filter(x => !x.r.vr && !x.r.skill), vr = hits.filter(x => x.r.vr), own = hits.filter(x => x.r.skill); if (plain.length) b.caption('Commands'); for (const x of plain) b.row(row(x.r, x.i, q)); if (vr.length) { b.caption('In VR'); for (const x of vr) b.row(row(x.r, x.i, q)); } if (own.length) { b.caption('Powers and skills'); for (const x of own) b.row(row(x.r, x.i, q)); }
      const groups = new Map(); for (const n of nodes) { const c = n.category || 'Node'; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(n); } if (nodes.length) b.caption('Nodes');
      for (const [c, own] of groups) { b.hint(c); for (const n of own) b.row({ id: 'node/' + n.id, label: mark(m.style.nodeCaption(n), q), sub: subline(n.props, q), medal: m.style.node(n), do: pick(n) }); }
      if (!hits.length && !nodes.length) b.empty(found?.busy ? 'Searching…' : 'No match', { busy: !!found?.busy });
    });
  },
};
