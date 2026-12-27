// Code a query: one read-only Cypher statement, its preview, and its result added to the canvas.
import { press, tokens } from '../text.js';
import { gate } from './_kit.js';
import { outcome } from './queries.js';

const cmd = (name, args) => ({ cmd: name, args }), EXAMPLE = 'MATCH (a:AWSAccount)-[r:RESOURCE]->(b:AWSS3Bucket)\nRETURN a, r, b LIMIT 50';
const WORDS = [['label', 'Label', 'Labels'], ['type', 'Type', 'Relationship types'], ['property', 'Property', 'Properties']];
let opened = 0;

/** A menu of names from the data schema. Choosing one writes it at the caret, with the spaces it needs. */
function names(l, schema, group) {
  const only = { label: { labels: schema.labels, categories: schema.labels ? {} : schema.categories }, type: { types: schema.types, categories: {} }, property: { categories: schema.categories } }[group], all = tokens({ labels: {}, types: {}, ...only }, '', 6000).filter(t => t.group === group);
  return all.map(t => ({ id: t.label, type: 'item', label: t.label, do: () => {
    let f = l.host.fields.get('text'); const last = f.value.slice(0, f.caret).at(-1) || '', open = /[([][^)\]]*$/.test(f.value.slice(0, f.caret)), join = group === 'property' ? (/\w/.test(last) ? '.' : '') : open && !/[:|&!]/.test(last) ? ':' : ''; // (a + a label = (a:Label
    if (join) f = press(f, { t: 'char', ch: join }).field; const next = press(f, { t: 'token', text: t.text }).field, line = next.value.slice(0, next.caret).split('\n').length - 1, column = next.caret - (next.value.lastIndexOf('\n', next.caret - 1) + 1); if (next === f) return undefined;
    return [{ field: 'text', value: next.value }, { focus: 'text', line, column, columns: Infinity }];
  } }));
}

export default {
  name: 'cypher', slot: 'dialog', title: 'Code a query', icon: 'CodeBracesBox', size: [46, 38],
  state: a => ({ key: ++opened, text: a?.text || EXAMPLE }),
  layout(l, m) {
    const s = l.state, text = () => s.text, out = m.data.tryout?.key === 'code' + s.key ? m.data.tryout : null, busy = out?.busy ? 'Still running' : null, save = gate(m, 'saveQuery'), empty = () => (text().trim() ? null : 'Write a statement first');
    l.hint('Read-only Cypher. Write clauses (CREATE, MERGE, SET, DELETE, …) are refused, and every query runs in a READ transaction.', { lines: 3 });
    l.area('text', { rows: 7, value: s.text, change: v => { s.text = v; } });
    l.buttons([...WORDS.map(([group, label, title]) => ({ id: 'insert/' + group, label, icon: 'Plus', tip: `Write a name from the data schema: ${title.toLowerCase()}`, off: m.S.schema ? null : 'The data schema is not here yet', do: () => ({ menu: names(l, m.S.schema, group), title, filter: true, w: 30 }) })), { id: 'clear', label: 'Clear', tone: 'link', do: [{ field: 'text', value: '' }, { focus: 'text' }] }]);
    l.footer(3.3, () => {
      const y = l.y, w = 12.5; l.input('name', l.x, y, w, 3.1, { placeholder: 'Name to save', max: 120, off: save }); l.y = y;
      l.within(l.x + w + 0.5, l.w - w - 0.5, () => l.buttons([{ id: 'save', label: 'Save', off: save || empty(), do: () => cmd('query.keep', { name: l.value('name'), text: text() }) }, { id: 'preview', label: 'Preview', off: busy || empty(), do: () => cmd('query.preview', { key: 'code' + s.key, query: { kind: 'cypher', cypher: text() } }) },
        { id: 'add', label: 'Add to visualization', tone: 'primary', off: busy || empty(), do: () => cmd('cypher.place', { key: 'code' + s.key, text: text() }) }], { align: 'right' }));
    });
    l.scroll('out', b => { if (out) outcome(b, out, 20); });
  },
  commands: {
    /** Adds the result and closes the window. What went wrong stays in the window, beside the text that caused it. */
    async 'cypher.place'(a, app) {
      app.data.tryout = { key: a.key, busy: true }; app.touch(); const mine = app.data.tryout, r = await app.ops.runQuery({ id: 'typed', name: 'Cypher', kind: 'cypher', cypher: a.text }); if (app.data.tryout !== mine) return r.ok;
      app.data.tryout = r.ok ? null : { key: a.key, ok: false, message: r.message || 'The query returned no nodes.' }; if (r.ok) app.ui.close('cypher'); app.touch(); return r.ok;
    },
  },
};
