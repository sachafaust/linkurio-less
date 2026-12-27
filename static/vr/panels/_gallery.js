// Every widget once, to look at and to test. /vr-panels.html?panel=_gallery
import { mark } from '../text.js';
import { PALETTE } from '../style.js';

const ROWS = Array.from({ length: 27 }, (_, i) => ({ id: 'r' + i, cells: { id: String(100 + i), name: 'web-' + (i + 1), region: ['us-east-1', 'eu-west-1'][i % 2], cpus: 2 ** (i % 6), state: i % 7 ? 'running' : 'stopped', memory: i * 1.5 } }));
export default {
  name: '_gallery', slot: 'dialog', title: 'Gallery', icon: 'Brush', size: [44, 38],
  state: () => ({ tab: 'rows', on: true, some: 'b', color: PALETTE[3], icon: 'Star', n: 50, zoom: 1.5, lo: null, hi: null, pick: 'two', side: 'TB', checks: new Set(['a']), last: '' }),
  layout(l, m) {
    const s = l.state; l.tabs('tab', [['rows', 'Rows'], ['input', 'Input'], ['grid', 'Grids'], ['table', 'Table']].map(([id, label]) => ({ id, label })), s.tab, id => { s.tab = id; });
    l.footer(3.2, () => l.buttons([{ id: 'dirty', label: s.dirty ? 'Edited' : 'Edit', do: () => { s.dirty = !s.dirty; } }, { id: 'no', label: 'Close', do: { close: true } }, { id: 'yes', label: 'Expand', tone: 'primary', do: () => ({ answer: { limit: s.n } }) }], { align: 'right' }));
    l.scroll(s.tab, b => ({
      rows() {
        b.note('Expanding more than 50 nodes at once is overwhelming. Select one or more categories to refine the result.', { tone: 'warn' }); b.heading('Rows', { right: 'Reset filters', do: () => { s.last = 'reset'; } });
        b.row({ id: 'medal', medal: { color: '#ea580c', icon: 'Server' }, label: mark('web-01 in us-east-1', 'us-e'), sub: 'AWSEC2Instance', right: '12', pull: { id: 1 }, end: [{ icon: 'ChevronRight', do: () => { s.last = 'chevron'; } }] }); b.row({ id: 'style', caps: true, open: false, label: 'AWSRole', end: [{ icon: 'Star', do: () => {} }, { swatch: '#0ea5b7', do: () => {} }, { text: '100%', do: () => {} }], do: () => {} });
        b.row({ id: 'off', label: 'Refresh data schema', icon: 'Refresh', off: 'The headset can only read. Do this on the Mac.' }); b.switch('switch', 'Pin on drag', s.on, v => { s.on = v; }, { sub: 'A dragged node stays where it is put' }); for (const c of ['a', 'b']) b.check('check/' + c, 'Category ' + c.toUpperCase(), s.checks.has(c), v => { if (v) s.checks.add(c); else s.checks.delete(c); }, { count: 38, chip: { text: 'AWSRole', color: '#0ea5b7' } }); b.radio('radio', [{ id: 'a', label: 'All' }, { id: 'b', label: 'RESOURCE' }, { id: 'c', label: 'Not here', off: 'Select one category first' }], s.some, v => { s.some = v; });
        b.card(c => { c.caption('In a card'); c.pair('instanceid', 'i-0f00ba12'); c.pair('exposed_internet', 'true'); }); b.chips([{ text: 'AWSEC2Instance', color: '#ea580c', icon: 'Server' }, { text: 'AWSS3Bucket', color: '#389704' }, { id: 'chip', text: 'Category: AWSAccount', clear: () => { s.last = 'chip'; } }, { text: 'mine' }]);
        b.text('Last: ' + (s.last || 'nothing'));
      },
      input() {
        b.field('name', { label: 'Name', placeholder: 'Name of the visualization', max: 80 }); b.search('q', { change: t => { s.last = t; }, wait: 180 }); b.area('query', { label: 'Cypher', rows: 6, value: 'MATCH (n:AWSRole)-[r]-(m)\nWHERE n.name CONTAINS "admin"\nRETURN n, r, m LIMIT 25' }); b.stepper('limit', { label: 'Limit to', value: s.n, min: 5, max: 500, step: 5, unit: 'neighbors', w: 17, pick: v => { s.n = v; } });
        b.slider('zoom', { label: 'Scale', min: 1, max: 3, step: 0.5, value: s.zoom, format: v => v + 'x', pick: v => { s.zoom = v; } }); b.range('range', { bins: [1, 4, 9, 14, 20, 11, 8, 6, 5, 3, 2, 2, 1, 0, 1, 1], min: 0, max: 160, lo: s.lo, hi: s.hi, pick: r => { s.lo = r.min; s.hi = r.max; } });
        b.select('select', { label: 'Property', value: s.pick, options: ['one', 'two', 'three', ...Array.from({ length: 20 }, (_, i) => 'property_' + i)].map(id => ({ id, label: id })), pick: id => { s.pick = id; } }); b.segment('side', ['TB', 'BT', 'LR', 'RL'].map(id => ({ id, label: id })), s.side, id => { s.side = id; });
      },
      grid() { b.heading('Colour').swatches('color', PALETTE, s.color, c => { s.color = c; }, { across: 12 }); b.heading('Icon').icons('icon', Object.keys(m.icons || {}).slice(0, 40), s.icon, n => { s.icon = n; }, { color: s.color }); b.heading('Tiles').tiles([{ id: 't1', icon: 'Magnify', label: 'Search', sub: 'Find a node or relationship and place it on the canvas.', do: () => {} }, { id: 't2', icon: 'CodeBraces', label: 'Queries', sub: 'Open a saved query and add its result.', on: true, do: () => {} }], { h: 6 }); b.heading('Your own drawing'); b.draw(b.x, b.y, 12, 5, s.color, (g, w, h) => { g.fillStyle = s.color; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(w * (0.1 + i * 0.1), h * (0.5 + 0.3 * Math.sin(i)), 12, 0, 7); g.fill(); } }); b.gap(5.6); },
      table() { b.search('find', { placeholder: 'Search in the properties' }); b.table('t', { q: b.value('find'), columns: [['id', 'Node ID'], ['name', 'Node Caption'], ['region', 'region'], ['cpus', 'cpus'], ['state', 'state'], ['memory', 'memory_gb']].map(([key, label]) => ({ key, label })), rows: ROWS, press: (r, e) => { s.last = r.id + ' x' + e.count; } }); b.heading('A long list', { right: '5,000' }); b.list(Array.from({ length: 5000 }, (_, i) => i), 3.2, i => b.row({ id: 'long/' + i, label: 'Row ' + i, do: () => { s.last = 'row ' + i; } })); },
    })[s.tab]());
  },
};
