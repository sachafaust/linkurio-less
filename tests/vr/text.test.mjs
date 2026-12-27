// node --test tests/vr/text.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../../static/vr/text.js';

// ---- the 2D functions themselves, cut out of app.js, so a change there fails here ----
const app = readFileSync(new URL('../../static/app.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = app.indexOf(from), b = app.indexOf(to, a); assert.ok(a >= 0 && b > a, `app.js no longer holds ${from}`); return app.slice(a, b); };
const TBL = { showEmpty: false };
const D2 = new Function('TBL', `
  ${cut('const esc =', 'const svgIcon')} ${cut('function redactSecrets', 'async function api')} ${cut('function lighten', '// A browser that blocks')}
  ${cut('function fmt(', '// Page preferences')} const LP_RAW = new Map(); const ico = () => '';
  ${cut('const PROP_LONG', 'function inspectorActions')} ${cut('const ID_KEYS', 'function neo4jBrowserUrl')}
  ${cut('function propSnippet', 'function catIcon')} ${cut('function markText', 'function searchRowsHtml')}
  return { fmt, rawText, shortId, edgeShortId, isEmptyValue, lighten, safeUrl, redactSecrets, propValue, groupedProps, propList, propSnippet, markText, searchSubline };`)(TBL);
const unesc = s => s.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const html = list => list.map(p => p.on ? `[${p.t}]` : p.t).join('');
const marked = s => unesc(s.replace(/<mark>/g, '[').replace(/<\/mark>/g, ']'));
const flat = v => v.rows ? v.rows.map(r => r.k + ' ' + flat(r.v)).join('') + (v.left ? `… ${v.left.toLocaleString()} more (copy the value to see it all)` : '') : v.text + (v.more ? ' Show more' : '');

const SAMPLES = {
  name: 'prod-<b>&"x"', empty: '', nothing: null, no: undefined, yes: true, off: false, zero: 0, port: 443, count: 1234567, ratio: 0.123456789, tiny: 0.00001234, half: 0.5,
  firstseen: 1700000000, lastupdated: 1700000000123, createdAt: 1700000000, uptime: 1700000000, candidate: 1700000000, created_at: '2024-02-29T10:11:12.123456789Z', when: '2024-01-02T03:04+0530', notdate: '2024-01-02',
  url: 'https://example.com/a?b=1', creds: 'https://user:pw@example.com/', longurl: 'https://example.com/' + 'a'.repeat(300), long: 'x'.repeat(181), exact: 'x'.repeat(180),
  list: ['a', null, 3], none: [], nothingIn: {}, nested: { a: 1, b: { c: [1, 2], d: { e: { f: 1 } } }, s: 'y'.repeat(200), e: '' }, objects: [{ id: 1 }, { id: 2 }], many: Object.fromEntries(Array.from({ length: 150 }, (_, i) => ['k' + i, i])),
  deepMany: Array.from({ length: 70 }, (_, i) => ({ a: i, b: i })),
};

test('P-77 every value reads as in 2D: text, title, link, Show more, nested rows', () => {
  for (const [k, v] of Object.entries(SAMPLES)) {
    const got = T.value(k, v), want = D2.propValue(k, v);
    if (k !== 'deepMany') assert.equal(flat(got), unesc(want), k);     // there the "more" lines sit between the rows
    if (got.title) assert.ok(want.includes(`title="${got.title.replace(/&/g, '&amp;')}"`), k);
    else assert.ok(!/^<[^>]*title=/.test(want), k);
    assert.equal(got.kind === 'link', want.startsWith('<a class="pv-link"'), k);
    assert.equal(!!got.more, want.includes('data-more'), k);
    assert.equal(T.isEmpty(v), D2.isEmptyValue(v), k);
    assert.equal(T.fmt(v), D2.fmt(v), k);
    assert.equal(T.rawText(v), D2.rawText(v), k);
  }
  assert.equal(T.value('long', SAMPLES.long, { full: true }).text.length, 181);
  assert.equal(T.value('many', SAMPLES.many).left, 30);
  const count = v => (v.rows || []).reduce((a, r) => a + 1 + count(r.v), 0);
  assert.equal(count(T.value('deepMany', SAMPLES.deepMany)), 120);
  assert.equal(T.value('firstseen', 1700000000, { locale: 'en-US', timeZone: 'UTC' }).text, 'Nov 14, 2023, 10:13:20 PM');
});

const node = { props: { ...SAMPLES, id: 'n1', publicip: true, _module_name: 'm', _ont_x: 1, AZ: 'z', region: 'us-east-1' } };
const el = { data: k => node[k], connectedEdges: () => ['A', 'B', 'B', 'C', 'C'].map(type => ({ data: () => ({ type }) })) };
test('P-76 sections, their order, rows and empty count equal groupedProps()', () => {
  for (const showEmpty of [false, true]) {
    TBL.showEmpty = showEmpty;
    const want = D2.groupedProps(el), got = T.sections(node, { rel: { A: 1, B: 2, C: 2 }, showEmpty });
    assert.deepEqual(got.sections.map(s => s.title), [...want.matchAll(/class="section-t">([^<]+)</g)].map(m => m[1]));
    assert.deepEqual(got.sections.flatMap(s => s.rows.map(r => r.key)), [...want.matchAll(/data-k="([^"]+)"/g)].map(m => m[1]));
    assert.match(want, new RegExp(`properties \\(${got.empties}\\)`));
    assert.deepEqual(got.sections.map(s => s.folded), got.sections.map(s => s.id === 'module'));
    assert.equal(got.sections.flatMap(s => s.rows).filter(r => r.copy).length, (want.match(/data-copy=/g) || []).length);
  }
  TBL.showEmpty = false;
  assert.equal(T.sections({ props: {} }).none, 'No properties');
  assert.equal(T.sections({ props: {} }, { rel: { A: 1 } }).none, null);
  assert.equal(T.sections({ props: { a: null } }).none, 'Every property is empty.');
});
test('P-83 a relationship lists its properties by name, with a note when there are none', () => {
  const p = T.plain({ b: 1, a: 'x', c: null });
  assert.deepEqual(p.sections[0].rows.map(r => r.key), ['a', 'b']);
  assert.equal(p.empties, 1);
  assert.equal(T.plain({}, { note: 'n' }).none, 'n');
});
test('P-78 property search keeps matching rows by key, shown text or raw value', () => {
  const find = query => T.sections(node, { query, rel: { RESOURCE: 1 } }).sections.flatMap(s => s.rows);
  assert.deepEqual(find('US-EAST').map(r => r.key), ['region']);
  assert.ok(find('1234567').some(r => r.key === 'count'));            // raw
  assert.ok(find('1,234,567').some(r => r.key === 'count'));          // shown
  assert.deepEqual(find('resource').map(r => [r.key, r.hit]), [['RESOURCE', true]]);
  assert.deepEqual(find('zzz'), []);
});
test('P-71 match marks, snippets and the second line equal 2D', () => {
  const props = [{ arn: ['arn', 'aws', 'iam', '', '000000000000', 'role/x'].join(':'), name: 'role' }, { a: 'one two', b: 'x'.repeat(80), c: 'before ' + 'y'.repeat(30) + ' two after', firstseen: 1, d: 1, e: 2, f: 3 }, { accountid: '000000000000' }, {}, null];
  for (const p of props) for (const q of ['', 'two', 'ROLE', '0000', 'a ']) {
    assert.equal(html(T.subline(p, q)), marked(D2.searchSubline(p, q)));
    assert.equal(T.snippet(p, q).map(s => `${s.k}: ${html(s.parts)}`).join(' | '), marked(D2.propSnippet(p, q)));
    assert.equal(html(T.mark('Role Two', q)), marked(D2.markText('Role Two', q)));
  }
});
test('P-80 P-113 safe links, redaction, ids and ink equal 2D', () => {
  for (const s of ['https://example.com', 'javascript:alert(1)', 'https://u@example.com/', 'http://a b', 'ftp://x', 'HTTPS://Example.com/x']) assert.equal(T.safeUrl(s), D2.safeUrl(s), s);
  assert.equal(T.safeUrl(null), null);
  for (const s of ['password=abc', 'Authorization: Bearer abcdefghijk', 'bolt://neo4j:pw@host:7687', '{"token": "abc"}', 'NEO4J_PASSWORD=abc', 'plain', null]) assert.equal(T.redact(s), D2.redactSecrets(s));
  assert.doesNotMatch(T.redact('bolt://neo4j:hunter2@host'), /hunter2/);
  for (const e of [{ id: '4:abc:12', source: 'a', type: 'T', target: 'b' }, { id: 'a:T:b', source: 'a', type: 'T', target: 'b' }]) assert.equal(T.edgeShortId(e), D2.edgeShortId(e));
  for (const c of ['#000000', '#ffffff', '#ffb300', '#5c9bd6', '#f7ba75']) assert.equal(T.isDark(c), !D2.lighten(c));
});

// ---- fields ----
const type = (f, ...acts) => acts.reduce((s, a) => T.press(s, a).field, f);
const ch = c => ({ t: 'char', ch: c }), tok = text => ({ t: 'token', text }), area = (value, max = 4000) => T.field('q', { value, max, kind: 'area' });

test('P-71 typing: caret, selection, backspace, max, surrogate pairs', () => {
  let f = type(T.field('s'), ch('a'), ch('c'), { t: 'left' }, ch('b'));
  assert.deepEqual([f.value, f.caret, f.anchor], ['abc', 2, 2]);
  f = type({ ...f, anchor: 0, caret: 2 }, ch('X')); assert.equal(f.value, 'Xc');
  assert.equal(type({ ...f, anchor: 0, caret: 2 }, { t: 'back' }).value, '');
  const p = T.field('s', { value: 'a\u{1F600}b' });
  assert.equal(type(p, { t: 'left' }, { t: 'back' }).value, 'ab');
  assert.equal(type(p, { t: 'left' }, { t: 'left' }).caret, 1);
  assert.equal(type(p, { t: 'home' }, { t: 'right' }, { t: 'right' }).caret, 3);
  assert.equal(T.place(p, 0, 2).caret, 1);
  assert.equal(T.press(T.field('s', { max: 2 }), { t: 'paste' }, { clip: 'a\u{1F600}' }).field.value, 'a');
  const full = T.field('s', { value: 'ab', max: 2 });
  assert.deepEqual(T.press(full, ch('c')), { field: full, event: null });
  assert.equal(T.press(full, ch('c')).field, full);
  assert.equal(T.press(full, { t: 'clear' }).field.value, '');
  assert.equal(T.press(full, { t: 'layer', layer: 'digits' }).event, null);
  assert.equal(T.press(full, { t: 'close' }).event, 'close');
});
test('P-129 Enter: event in a line, a new line in the editor; up and down leave a line alone', () => {
  const f = T.field('s', { value: 'AWSID' });
  assert.deepEqual(T.press(f, { t: 'enter' }), { field: f, event: 'enter' });
  assert.deepEqual(T.press(f, { t: 'up' }), { field: f, event: null });
  assert.deepEqual(T.press(area('a'), { t: 'enter' }).field.value, 'a\n');
});
test('P-79 Paste inserts the clipboard; a line field turns line breaks into spaces', () => {
  assert.equal(T.press(T.field('s', { value: 'x' }), { t: 'paste' }, { clip: 'a\r\nb\nc' }).field.value, 'xa b c');
  assert.equal(T.press(area('x'), { t: 'paste' }, { clip: 'a\r\nb' }).field.value, 'xa\nb');
  assert.equal(T.press(T.field('s'), { t: 'paste' }, { clip: '' }).event, null);
});
test('P-52 number fields keep any typed number exactly and refuse the rest', () => {
  const n = value => T.number(T.field('n', { kind: 'number', value }));
  assert.equal(n('12.345'), 12.345); assert.equal(n('-3'), -3); assert.equal(n('1,234,567.5'), 1234567.5); assert.equal(n(7), 7);
  for (const bad of ['', '-', '1.2.3', 'abc', '1,5', '1e999', null]) assert.equal(n(bad), null, String(bad));
  assert.equal(T.press(T.field('n', { kind: 'number' }), ch('x')).event, null);
});
test('P-95 wrapped lines cover the whole text and carry the caret', () => {
  const value = 'MATCH (a:AWSAccount)-[r:RESOURCE]->(b:AWSS3Bucket)\n\nRETURN a, r, b LIMIT 50\n\u{1F600}\u{1F600}\u{1F600}';
  for (const columns of [1, 2, 7, 13, 30, Infinity]) {
    const f = area(value), all = T.lines(f, columns);
    let back = ''; all.forEach((l, i) => { assert.equal(value.substr(l.start, l.text.length), l.text); back += (i && l.start > back.length ? '\n' : '') + l.text; });
    assert.equal(back, value, 'columns ' + columns);
    if (columns > 1) assert.ok(all.every(l => l.text.length <= columns));
    all.forEach((l, i) => assert.equal(T.place(f, i, 0, columns).caret, l.start));
    // Down from the top reaches the end, up from the end reaches the top.
    let g = type(f, { t: 'home' }); g = { ...g, caret: 0, anchor: 0 };
    for (const _ of all) g = T.press(g, { t: 'down' }, { columns }).field; assert.equal(g.caret, value.length);
    for (const _ of all) g = T.press(g, { t: 'up' }, { columns }).field; assert.equal(g.caret, 0);
  }
  assert.deepEqual(T.lines(T.field('s')), [{ text: '', start: 0 }]);
  const f = area('ab\nabcd'); assert.equal(type(f, { t: 'up' }).caret, 2); assert.equal(type(f, { t: 'home' }).caret, 3);
});
test('P-95 token keys bring their own spaces', () => {
  const after = (value, text, caret = value.length) => type({ ...area(value), caret, anchor: caret }, tok(text)).value;
  assert.equal(after('', 'MATCH'), 'MATCH ');
  assert.equal(after('MATCH ', '(n)'), 'MATCH (n) ');
  assert.equal(after('(n)', 'RETURN'), '(n) RETURN ');
  assert.equal(after('(n:)', 'AWSAccount', 3), '(n:AWSAccount)');
  assert.equal(after('n.', 'name'), 'n.name ');
  assert.equal(after("x = '", 'a'), "x = 'a");
  assert.equal(after("x = 'a'", 'RETURN'), "x = 'a' RETURN ");
  assert.equal(after('a b', 'AND', 1), 'a AND b');
});
test('P-95 a whole query can be typed with the keys alone', () => {
  const byId = (layer, id) => { const k = T.keys(layer, { kind: 'area' }).flat().find(x => x.id === id); assert.ok(k, id); return k.act; };
  const c = id => byId('cypher', id), l = id => byId('letters', id), d = id => byId('digits', id);
  const f = type(area(''), c('tMATCH'), c('k('), l('ka'), c('k:'), tok('AWSAccount'), l('back'), c('k)'), c('k-['), l('kr'), c('k]->'), c('k('), l('kb'), c('k)'), c('tRETURN'), l('ka'), c('k,'), l('kb'), c('tLIMIT'), d('k5'), d('k0'));
  assert.equal(f.value, 'MATCH (a:AWSAccount)-[r]->(b) RETURN a,b LIMIT 50');
});
test('P-71 P-95 P-52 key rows: equal width, unique ids, one Enter and Close, Paste follows the clipboard', () => {
  for (const kind of ['line', 'area', 'number']) for (const layer of ['letters', 'digits', 'cypher']) for (const system of [false, true]) for (const shift of [false, true]) {
    const rows = T.keys(layer, { kind, system, shift, clip: false }), all = rows.flat(), name = `${kind} ${layer}`;
    assert.equal(rows.length, 5, name);
    if (kind !== 'number') for (const r of rows) assert.ok(Math.abs(r.reduce((a, k) => a + k.w, 0) - 12) < 1e-9, name);
    assert.equal(new Set(all.map(k => k.id)).size, all.length, name);
    assert.ok(all.every(k => k.w >= 1 && k.label && k.act.t), name);
    for (const t of ['back', 'clear', 'enter', 'close', 'left', 'right', 'paste']) assert.equal(all.filter(k => k.act.t === t).length, 1, `${name} ${t}`);
    assert.equal(all.some(k => k.act.t === 'system'), system && kind !== 'area', name);
    assert.equal(all.find(k => k.id === 'paste').disabled, true);
    assert.equal(all.find(k => k.id === 'back').repeat, true);
  }
  assert.equal(T.keys('letters', { clip: true }).flat().find(k => k.id === 'paste').disabled, undefined);
  assert.equal(T.keys('letters', { shift: true }).flat().find(k => k.id === 'kq').act.ch, 'Q');
  const reach = new Set(['letters', 'digits', 'cypher'].flatMap(l => T.keys(l, { kind: 'area' }).flat()).filter(k => k.act.t === 'char').flatMap(k => [...k.act.ch]));
  for (let i = 33; i < 127; i++) { const c = String.fromCharCode(i).toLowerCase(); assert.ok(reach.has(c), `no key for ${c}`); }
  const icons = readFileSync(new URL('../../static/icons.js', import.meta.url), 'utf8');
  for (const k of T.keys('letters', { system: true }).flat()) if (k.icon) assert.ok(icons.includes(k.icon), k.icon);
});
test('P-95 labels, types and properties of the data schema, filtered, quoted, each with a share', () => {
  const schema = { labels: { AWSRole: 1, 'My Label': 1, 'odd`one': 1 }, categories: { AWSRole: { props: { name: 'str', arn: 'str' } } }, types: { TRUSTS_AWS_PRINCIPAL: 1, RESOURCE: 2 } };
  assert.deepEqual(T.tokens(schema, 'aws').map(t => [t.group, t.text]), [['label', 'AWSRole'], ['type', 'TRUSTS_AWS_PRINCIPAL']]);
  assert.deepEqual(T.tokens(schema, '').filter(t => t.group === 'label').map(t => t.text), ['AWSRole', '`My Label`', '`odd``one`']);
  const big = { labels: Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['L' + i, 1])), types: { T: 1 }, categories: { L0: { props: { p: 'str' } } } };
  const few = T.tokens(big, '', 10); assert.equal(few.length, 10); assert.deepEqual([...new Set(few.map(t => t.group))], ['label', 'type', 'property']);
  assert.deepEqual(T.tokens(null, 'x'), []);
});
test('P-71 a real keyboard maps to the same keys', () => {
  assert.deepEqual(T.fromKeyboard({ key: 'a' }), ch('a'));
  assert.deepEqual(T.fromKeyboard({ key: 'Enter' }), { t: 'enter' });
  assert.deepEqual(T.fromKeyboard({ key: 'v', metaKey: true }), { t: 'paste' });
  for (const e of [{ key: 'Shift' }, { key: 'a', ctrlKey: true }, { key: 'constructor' }, {}]) assert.equal(T.fromKeyboard(e), null);
});
