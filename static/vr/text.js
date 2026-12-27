/* Text for the VR explorer: values as the 2D inspector shows them, text fields, and the drawn keyboard.
   Data only. ui.js draws it, main.js holds the open fields, the layer and shift.
   The value rules are copied from static/app.js. Keep the two in step. */

// ---------- values ---------------------------------------------------------------------
export const MISSING = '∅';
const PROP_LONG = 180, NEST_ROWS = 120, NEST_DEPTH = 2;

export function fmt(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
export function rawText(v) { return typeof v === 'string' ? v : v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v); }
export function shortId(id) { const p = String(id).split(':'); return p[p.length - 1]; }
// A GraphQL edge id is source:type:target, so it has no short id of its own.
export function edgeShortId(d) { return String(d.id) === `${d.source}:${d.type}:${d.target}` ? null : shortId(d.id); }
export function isEmpty(v) {
  if (v === null || v === undefined || v === '') return true;
  if (typeof v !== 'object') return false;
  return Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0;
}
export function isDark(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 <= 170;
}
export function safeUrl(s) {
  if (typeof s !== 'string' || !/^https?:\/\/\S+$/i.test(s)) return null;
  // A user name or password can push the real host past the visible text, so such a URL stays text.
  try { const u = new URL(s); return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password ? u.href : null; } catch { return null; }
}
export function redact(text) {
  return String(text == null ? '' : text)
    .replace(/(authorization\s*[:=]\s*"?(?:bearer|basic)\s+)([^\s"]+)/gi, '$1[redacted]')
    .replace(/(^|[^A-Za-z0-9_])((?:bearer|basic)\s+)([A-Za-z0-9\-._~+/]{8,}={0,2})/gi, '$1$2[redacted]')
    .replace(/(^|[^A-Za-z0-9_])((?:access_token|refresh_token|id_token|client_secret|password|passwd|token|secret)=)([^&\s#]+)/gi, '$1$2[redacted]')
    .replace(/("(?:access_token|refresh_token|id_token|client_secret|password|passwd|token|secret|authorization)"\s*:\s*")([^"\\]*)(")/gi, '$1[redacted]$3')
    .replace(/(^|[^A-Za-z0-9_])((?:NEO4J_PASSWORD|GRAPHQL_TOKEN|GRAPHQL_CLIENT_SECRET)\s*=\s*)(\S+)/gi, '$1$2[redacted]')
    .replace(/((?:bolt|neo4j)(?:\+s|\+ssc)?:\/\/[^/\s:@]+:)([^@\s]+)(@)/gi, '$1[redacted]$3');
}

// A number is a time only when its key says so and it has 10 (seconds) or 13 (milliseconds) digits.
const TIME_NAME = /^(?:first_?seen|last_?seen|last_?updated)$/i, TIME_SUFFIX = /[a-z\d](?:At|Date|Time)$|time$|_(?:at|date)$/;
const DURATION_NAME = /(?:up|run|life|down|cpu|idle|retention|response|execution|wait|elapsed)_?time$/i;
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
function epochMs(k, v) {
  if (!Number.isInteger(v) || v <= 0 || !(TIME_NAME.test(k) || TIME_SUFFIX.test(k)) || DURATION_NAME.test(k)) return null;
  const digits = String(v).length;
  return digits === 10 ? v * 1000 : digits === 13 ? v : null;
}
function isoMs(s) {
  const m = ISO_TIME.exec(s); if (!m) return null;
  const frac = m[7] ? m[7].slice(0, 4).padEnd(4, '0') : '';
  const zone = m[8] ? (m[8] === 'Z' ? 'Z' : m[8].replace(/^([+-]\d{2}):?(\d{2})$/, '$1:$2')) : '';
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${frac}${zone}`);
  return Number.isFinite(ms) ? ms : null;
}
function dateValue(ms, raw, o) {
  const when = new Date(ms), iso = when.toISOString();
  const text = when.toLocaleString(o.locale, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: o.timeZone });
  return { kind: 'date', text, title: raw === iso ? raw : raw + ' · ' + iso };
}
function numValue(k, v, o) {
  const ms = epochMs(k, v); if (ms != null) return dateValue(ms, String(v), o);
  if (Number.isInteger(v)) return { kind: 'num', text: v.toLocaleString(o.locale) };
  if (!Number.isFinite(v)) return { kind: 'num', text: String(v) };
  const text = Math.abs(v) >= 1e-3 ? v.toLocaleString(o.locale, { maximumFractionDigits: 4 }) : v.toExponential(3);
  return text === String(v) ? { kind: 'num', text } : { kind: 'num', text, title: String(v) };
}
function textValue(s, depth, plain, o) {
  const cut = s.length > PROP_LONG ? s.slice(0, PROP_LONG) + '…' : s;
  if (!plain) {
    const url = safeUrl(s); if (url) return { kind: 'link', text: cut, title: url, href: url };
    const ms = isoMs(s); if (ms != null) return dateValue(ms, s, o);
  }
  // Only a top-level value has Show more. Copy gives a nested value in full.
  if (cut === s || (depth === 0 && o.full)) return { kind: 'text', text: s };
  return depth === 0 ? { kind: 'text', text: cut, more: true } : { kind: 'text', text: cut };
}
function valueAt(k, v, depth, budget, o) {
  if (v === null || v === undefined || v === '') return { kind: 'null', text: v === '' ? 'empty string' : 'null' };
  if (typeof v === 'boolean') return { kind: 'bool', text: String(v), on: v };
  if (typeof v === 'number') return numValue(k, v, o);
  if (typeof v === 'string') return textValue(v, depth, false, o);
  if (typeof v !== 'object') return { kind: 'text', text: String(v) };
  if (Array.isArray(v) && !v.length) return { kind: 'null', text: '[]' };
  if (Array.isArray(v) && v.every(x => x === null || typeof x !== 'object')) return textValue(v.map(x => x == null ? 'null' : String(x)).join(', '), depth, true, o);
  if (depth >= NEST_DEPTH) return textValue(JSON.stringify(v), depth, true, o);
  const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x]) : Object.entries(v);
  if (!entries.length) return { kind: 'null', text: '{}' };
  const rows = [];
  for (const [key, x] of entries) {
    if (budget.left <= 0) break;
    budget.left--;
    rows.push({ k: key, v: valueAt(key, x, depth + 1, budget, o) });
  }
  return { kind: 'rows', text: rawText(v), rows, left: entries.length - rows.length };
}
/** One property value, ready to draw. `text` of a nested value is its JSON; draw `rows` instead. */
export function value(key, v, opts = {}) { return valueAt(String(key), v, 0, { left: NEST_ROWS }, opts); }

const ID_KEYS = /^(id|name|arn|title|displayname|username|fullname|email|login|instanceid|keyname|accountid|account_id|caption|label)$/i;
const EXPOSE_KEYS = /exposed|public|anonymous|internet|admin|privilege|mfa|2fa|foreign|permission|policy|trust|open|cidr|range/i;
const TIME_KEYS = /firstseen|lastupdated|created|updated|_at$|date|time/i;
const META_KEYS = /_module_|_ont_/;

const seen = val => val.rows ? val.rows.map(r => r.k + ' ' + seen(r.v)).join('\n') : val.text;
// null when the query leaves the row out. The query matches what is drawn, and the raw value.
function matched(row, raw, q) {
  if (!q) return row;
  return (row.key + '\n' + seen(row.value)).toLowerCase().includes(q) || raw.toLowerCase().includes(q) ? { ...row, hit: true } : null;
}
function propRow(key, v, q) {
  const empty = isEmpty(v);
  return matched({ key, value: value(key, v), empty, hit: false, copy: !empty }, empty ? '' : rawText(v), q);
}
const section = (id, title, rows) => ({ id, title, folded: id === 'module', rows: rows.filter(Boolean) });

/** A node's properties in the 2D order: identity, exposure, relationships on the canvas, timestamps, the rest, module fields. */
export function sections(node, { rel = {}, showEmpty = false, query = '' } = {}) {
  const props = node.props || {}, keys = Object.keys(props), q = query.toLowerCase();
  const empties = keys.filter(k => isEmpty(props[k])).length;
  const visible = showEmpty ? keys : keys.filter(k => !isEmpty(props[k]));
  const used = new Set();
  const take = re => visible.filter(k => !used.has(k) && re.test(k)).sort().map(k => { used.add(k); return k; });
  const id = take(ID_KEYS), exposure = take(EXPOSE_KEYS), time = take(TIME_KEYS), meta = take(META_KEYS);
  const other = visible.filter(k => !used.has(k)).sort();
  const rows = ks => ks.map(k => propRow(k, props[k], q));
  const relRows = Object.entries(rel).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t, n]) => matched({ key: t, value: { kind: 'num', text: n.toLocaleString() }, empty: false, hit: false, copy: false }, '', q));
  return {
    empties,
    none: keys.length ? (visible.length ? null : 'Every property is empty.') : (relRows.length ? null : 'No properties'),
    sections: [
      section('identity', 'Identity', rows(id)), section('exposure', 'Exposure', rows(exposure)), section('relationships', 'Relationships', relRows),
      section('timestamps', 'Timestamps', rows(time)), section('properties', 'Properties', rows(other)), section('module', 'Module fields', rows(meta)),
    ].filter(s => s.rows.length),
  };
}
/** One list without headings, by name: the properties of a relationship. */
export function plain(props, { showEmpty = false, query = '', note } = {}) {
  const all = props || {}, keys = Object.keys(all).sort(), q = query.toLowerCase();
  const shown = showEmpty ? keys : keys.filter(k => !isEmpty(all[k]));
  const list = section('properties', '', shown.map(k => propRow(k, all[k], q)));
  return {
    empties: keys.filter(k => isEmpty(all[k])).length,
    none: keys.length ? (shown.length ? null : 'Every property is empty.') : (note || 'No properties'),
    sections: list.rows.length ? [list] : [],
  };
}

const parts = (...list) => list.filter(p => p.t);
export function mark(text, query) {
  const s = String(text ?? ''), q = String(query || '').trim().toLowerCase(), i = q ? s.toLowerCase().indexOf(q) : -1;
  if (i < 0) return parts({ t: s, on: false });
  return parts({ t: s.slice(0, i), on: false }, { t: s.slice(i, i + q.length), on: true }, { t: s.slice(i + q.length), on: false });
}
export function snippet(props, query) {
  const q = String(query || '').toLowerCase(), out = [];
  for (const [k, v] of Object.entries(props || {})) {
    const s = fmt(v), i = s.toLowerCase().indexOf(q);
    if (q && i >= 0) out.unshift({ k, parts: parts({ t: s.slice(Math.max(0, i - 20), i), on: false }, { t: s.slice(i, i + q.length), on: true }, { t: s.slice(i + q.length, i + q.length + 30), on: false }) });
    else if (out.length < 4 && s.length < 60 && !['firstseen', 'lastupdated'].includes(k)) out.push({ k, parts: parts({ t: s, on: false }) });
  }
  return out.slice(0, 4);
}
function accountOf(p) {
  const direct = p.accountid || p.account_id || p.accountId;
  if (direct) return String(direct);
  const m = /:(\d{8,}):/.exec(String(p.arn || ''));
  return m ? m[1] : '';
}
export function subline(props, query) {
  const p = props || {}, found = [accountOf(p), p.arn ? String(p.arn) : ''].filter(Boolean);
  if (found.length) return found.flatMap((s, i) => [...(i ? [{ t: ' · ', on: false }] : []), ...mark(s, query)]);
  return snippet(p, query).flatMap((s, i) => [{ t: (i ? ' | ' : '') + s.k + ': ', on: false }, ...s.parts]);
}

// ---------- fields ---------------------------------------------------------------------
const splitsPair = (s, i) => i > 0 && i < s.length && /[\uD800-\uDBFF]/.test(s[i - 1]) && /[\uDC00-\uDFFF]/.test(s[i]);
const snap = (s, i) => { const at = Math.max(0, Math.min(s.length, Math.trunc(i) || 0)); return splitsPair(s, at) ? at - 1 : at; };

// What a field of this kind takes from typed or pasted text. '' = nothing.
function clean(text, kind) {
  let s = String(text ?? '').replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (kind === 'area') return s;
  s = s.replace(/\n/g, ' ');
  if (kind !== 'number') return s;
  s = s.trim();
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  return /^[\d.eE+-]*$/.test(s) ? s : '';
}
export function field(id, { value: text = '', max = 200, kind = 'line', placeholder = '' } = {}) {
  let v = clean(text, kind); v = v.slice(0, snap(v, max));
  return { id, value: v, caret: v.length, anchor: v.length, max, kind, placeholder };
}
const at = (f, i) => { const caret = snap(f.value, i); return caret === f.caret && caret === f.anchor ? f : { ...f, caret, anchor: caret }; };
const ends = f => [Math.min(f.caret, f.anchor), Math.max(f.caret, f.anchor)];
function replace(f, from, to, text) {
  const s = text.slice(0, snap(text, f.max - (f.value.length - (to - from))));
  if (from === to && !s) return f;
  const next = f.value.slice(0, from) + s + f.value.slice(to), caret = from + s.length;
  return { ...f, value: next, caret, anchor: caret };
}
function insert(f, text) { const s = clean(text, f.kind), [from, to] = ends(f); return s ? replace(f, from, to, s) : f; }

// A token brings its own spaces, except next to one, inside a string, or where it belongs to its neighbour: (n:Label, n.name.
function insertToken(f, token) {
  const [from, to] = ends(f), before = f.value.slice(0, from), after = f.value.slice(to);
  let quote = '';
  for (let i = 0; i < before.length; i++) {
    if (quote) { if (before[i] === '\\' && quote !== '`') i++; else if (before[i] === quote) quote = ''; }
    else if (/['"`]/.test(before[i])) quote = before[i];
  }
  const left = quote || !before || /[\s([{:.$|!&]$/.test(before) ? '' : ' ';
  const right = quote || /^[\s)\]},:.]/.test(after) ? '' : ' ';
  return insert(f, left + token + right);
}

/** Wrapped lines. Every character but the line breaks is in exactly one line; `start` is its offset in the value. */
export function lines(f, columns = Infinity) {
  const out = [], width = Math.max(1, Math.floor(columns) || 1); let start = 0;
  for (const row of f.value.split('\n')) {
    let i = 0;
    while (row.length - i > width) {
      const space = row[i + width] === ' ' ? 0 : row.lastIndexOf(' ', i + width - 1) + 1;
      let cut = space > i ? space : snap(row, i + width);
      if (cut <= i) cut = i + 2;                                       // one pair wider than the line
      out.push({ text: row.slice(i, cut), start: start + i }); i = cut;
    }
    if (i < row.length || !row) out.push({ text: row.slice(i), start: start + i });
    start += row.length + 1;
  }
  return out;
}
/** Caret at a line and column of lines(field, columns). Without `columns`, lines are those of the text itself. */
export function place(f, line, column, columns = Infinity) {
  const all = lines(f, columns), l = all[Math.max(0, Math.min(all.length - 1, Math.trunc(line) || 0))];
  return at(f, l.start + Math.max(0, Math.min(l.text.length, Math.trunc(column) || 0)));
}
function lineAt(all, caret) { let i = all.length - 1; while (i > 0 && all[i].start > caret) i--; return i; }

/** One key. The same field comes back when nothing changed. `columns` makes up and down follow the wrapped lines. */
export function press(f, key, { clip = '', columns = Infinity } = {}) {
  const [from, to] = ends(f);
  const edit = next => ({ field: next, event: next.value === f.value ? null : 'changed' });
  switch (key.t) {
    case 'char': return edit(insert(f, key.ch));
    case 'space': return edit(insert(f, ' '));
    case 'token': return edit(insertToken(f, key.text));
    case 'paste': return edit(insert(f, clip));
    case 'back': return edit(from !== to ? replace(f, from, to, '') : from ? replace(f, snap(f.value, from - 1), from, '') : f);
    case 'clear': return edit(f.value ? { ...f, value: '', caret: 0, anchor: 0 } : f);
    case 'left': return edit(at(f, from !== to ? from : from - 1));
    case 'right': return edit(at(f, from !== to ? to : splitsPair(f.value, from + 1) ? from + 2 : from + 1));
    case 'enter': return f.kind === 'area' ? edit(insert(f, '\n')) : { field: f, event: 'enter' };
    case 'close': return { field: f, event: 'close' };
    case 'home': case 'end': case 'up': case 'down': {
      if (f.kind !== 'area') return edit(key.t === 'home' ? at(f, 0) : key.t === 'end' ? at(f, f.value.length) : f);
      const all = lines(f, columns), i = lineAt(all, f.caret), l = all[i];
      if (key.t === 'home') return edit(at(f, l.start));
      if (key.t === 'end') {
        // At the end of a wrapped line the caret would belong to the next one, so it stops before the last character.
        const stop = l.start + l.text.length;
        return edit(at(f, all[i + 1]?.start === stop ? stop - 1 : stop));
      }
      const to2 = all[i + (key.t === 'up' ? -1 : 1)];
      if (!to2) return edit(at(f, key.t === 'up' ? 0 : f.value.length));
      const wrapped = all[all.indexOf(to2) + 1]?.start === to2.start + to2.text.length;
      return edit(at(f, to2.start + Math.min(f.caret - l.start, to2.text.length - (wrapped ? 1 : 0))));
    }
    default: return { field: f, event: null };                         // layer, system: main's
  }
}
export function number(f) {
  const s = f.value.trim(), n = Number(s);
  return s && Number.isFinite(n) ? n : null;
}

// ---------- the drawn keyboard ---------------------------------------------------------
// Every row of the text layers is 12 key widths, five rows, so a layer change moves no edge.
const ROW = 12;
const act = (id, label, w, a, more) => ({ id, label, w, act: a, repeat: false, ...more });
const char = (ch, w = 1) => act('k' + ch, ch, w, { t: 'char', ch });
const chars = s => [...s].map(ch => char(ch));
const word = (text, w) => act('t' + text, text, w, { t: 'token', text });
const LAYER_NAME = { letters: 'ABC', digits: '?123', cypher: 'Cypher' };

/** The rows of a layer. The key with id 'shift' has the act { t:'layer', layer:'letters' }: main flips its shift there. */
export function keys(layer, { kind = 'line', shift = false, clip = false, system = false } = {}) {
  const back = act('back', 'Delete', 2, { t: 'back' }, { repeat: true }), clear = act('clear', 'Clear', 2, { t: 'clear' });
  const enter = act('enter', 'Enter', 2, { t: 'enter' }), close = act('close', 'Close', 2, { t: 'close' }, { icon: 'Close' });
  const paste = act('paste', 'Paste', 1.5, { t: 'paste' }, clip ? {} : { disabled: true });
  const left = act('left', '←', 1, { t: 'left' }, { icon: 'ArrowLeft', repeat: true }), right = act('right', '→', 1, { t: 'right' }, { icon: 'ArrowRight', repeat: true });
  const up = act('up', '↑', 1, { t: 'up' }, { repeat: true }), down = act('down', '↓', 1, { t: 'down' }, { repeat: true });
  // The first key of the headset keyboard can replace the whole value, so an area never offers it.
  const sys = system && kind !== 'area' ? [act('system', 'Headset keyboard', 1.5, { t: 'system' }, { icon: 'KeyboardOutline' })] : [];
  const area = kind === 'area';

  if (kind === 'number') {
    return [
      [...chars('789'), back], [...chars('456'), clear], [...chars('123'), enter], [...chars('-0.'), close],
      [left, right, paste, ...sys],
    ];
  }
  const layerKey = name => act('l' + name, LAYER_NAME[name], 1.5, { t: 'layer', layer: name });
  const others = ['letters', 'digits', ...(area ? ['cypher'] : [])].filter(l => l !== layer).map(layerKey);
  const bottom = extra => {
    const before = [...others, paste, left, ...(area ? [up, down] : [])], after = [right, ...extra, ...sys];
    const used = [...before, ...after].reduce((a, k) => a + k.w, 0);
    return [...before, act('space', 'Space', ROW - used, { t: 'space' }), ...after];
  };

  if (layer === 'cypher') {
    return [
      [...chars("()[]{}':,."), back],
      [char('-[', 1.25), char(']->', 1.25), char('<-[', 1.25), char(']-', 1.25), ...chars('=<>*|'), clear],
      [word('MATCH', 2), word('WHERE', 2), word('RETURN', 2), word('LIMIT', 2), word('WITH', 2), enter],
      [word('AND', 1), word('OR', 1), word('NOT', 1), word('IN', 1), word('AS', 1), word('CONTAINS', 1.75), word('ORDER BY', 1.75), word('DISTINCT', 1.5), close],
      bottom([]),
    ];
  }
  if (layer === 'digits') {
    return [
      [...chars('1234567890'), back],
      [...chars('@#$%&*+=~^'), clear],
      [...chars('-_.,:;/\\|?'), enter],
      [...chars('()[]{}<>!"'), close],
      bottom(chars("'`")),
    ];
  }
  const letters = s => [...s].map(ch => { const c = shift ? ch.toUpperCase() : ch; return act('k' + ch, c, 1, { t: 'char', ch: c }); });
  return [
    [...chars('1234567890'), back],
    [...letters('qwertyuiop'), clear],
    [...letters('asdfghjkl'), char('-'), enter],
    [act('shift', 'Shift', 1, { t: 'layer', layer: 'letters' }), ...letters('zxcvbnm'), ...chars('_.'), close],
    bottom(area ? [] : chars(':/')),
  ];
}

const quoted = name => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : '`' + name.replace(/`/g, '``') + '`';
/** Labels, types and properties of the data schema that hold the query. Each group gets a fair share of `max`. */
export function tokens(schema, query, max = 40) {
  const cats = schema?.categories || {}, q = String(query || '').trim().toLowerCase();
  const props = new Set(Object.values(cats).flatMap(c => Object.keys(c?.props || {})));
  const labels = Object.keys(schema?.labels || {});
  const rank = n => { const l = n.toLowerCase(); return !q ? 0 : l === q ? 0 : l.startsWith(q) ? 1 : l.includes(q) ? 2 : -1; };
  const groups = [['label', labels.length ? labels : Object.keys(cats)], ['type', Object.keys(schema?.types || {})], ['property', [...props]]]
    .map(([group, names]) => ({ group, take: 0, names: names.filter(n => rank(n) >= 0).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)) }));
  for (let left = max, moved = true; left > 0 && moved;) {
    moved = false;
    for (const g of groups) if (left > 0 && g.take < g.names.length) { g.take++; left--; moved = true; }
  }
  return groups.flatMap(g => g.names.slice(0, g.take).map(n => ({ label: n, text: quoted(n), group: g.group })));
}

const NAMED = { Backspace: 'back', Enter: 'enter', Escape: 'close', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'home', End: 'end', ' ': 'space' };
export function fromKeyboard({ key, ctrlKey, metaKey }) {
  if (ctrlKey || metaKey) return String(key).toLowerCase() === 'v' ? { t: 'paste' } : null;
  if (Object.hasOwn(NAMED, key)) return { t: NAMED[key] };
  return [...String(key ?? '')].length === 1 ? { t: 'char', ch: key } : null;
}
