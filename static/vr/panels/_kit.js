// The widgets every in-world panel is made of. A panel file calls them from its one function layout(l, m).
// Each widget draws at the cursor l.y over the full width l.w and moves the cursor down. Every length is in degrees of
// view. Nothing here knows three, the canvas or the document: the result is a display list of drawing operations and a
// list of zones that can be pressed. ui.js paints the first and dispatches the second, so a panel can be tested in node.
// How to write a panel file: static/vr/panels/_example.js shows it whole.
import { lines as wrapLines } from '../text.js';

export const FONT = 'GXRoboto, Roboto, system-ui, sans-serif', MONO = 'ui-monospace, Menlo, "Droid Sans Mono", monospace';
export const U = 36;                                                          // texture pixels per degree of view
export const T = { small: 1.12, label: 1.18, body: 1.32, head: 1.5, title: 1.75 }; // text sizes. Nothing is smaller than small
export const ROW = 3.2, GAP = 0.6, PAD = 1.2, HANDS_OFF = 'The headset can only read. Do this on the Mac.';
const px = d => Math.round(d * U);

export const THEMES = {
  dark: { bg: '#1d1f24', card: '#2a2d34', raised: '#343842', text: '#e6e6e6', muted: '#a0a4ab', line: '#3b3f47', edge: '#565c67', bar: '#2c3136', field: '#23262c', teal: '#2dd4bf', tealFill: '#148f8a', tealSoft: '#1f4644', coral: '#e07a5f', coralText: '#f0957d', trueBg: '#1f4229', trueText: '#9fdcaa', falseBg: '#3a3d44', falseText: '#c2c5cb', off: '#7d838d', hl: '#6b5f00', link: '#8ab4ff', err: '#ff8a80', errBg: '#3d2224', track: '#5b606a' },
  light: { bg: '#f8f8f8', card: '#ffffff', raised: '#eef0f3', text: '#303030', muted: '#6a6a6a', line: '#e0e0e0', edge: '#c8c8c8', bar: '#2c3136', field: '#ffffff', teal: '#148f8a', tealFill: '#148f8a', tealSoft: '#dcf1ef', coral: '#e07a5f', coralText: '#b8492c', trueBg: '#e3f4e6', trueText: '#1b6b2a', falseBg: '#ececec', falseText: '#5f5f5f', off: '#8c8c8c', hl: '#fff59d', link: '#1a56db', err: '#c62828', errBg: '#fdecea', track: '#bdbdbd' },
};
export const CREAM = '#f3ead7', BAR = { bg: '#2c3136', text: '#ffffff', muted: '#b9bec6', off: '#747b84', line: '#454b52' };

// ---------- text -----------------------------------------------------------------------
let ruler = null, widths = new Map();
export function forgetWidths() { widths = new Map(); }
/** Width in pixels. Without a canvas (node) it is an estimate, good enough to test what a panel holds. */
export function measure(s, size, weight = 400, font = FONT) {
  if (font === MONO) return s.length * size * 0.6021;
  const k = weight + '|' + size + '|' + s; let w = widths.get(k); if (w !== undefined) return w;
  if (widths.size > 6000) widths = new Map();
  if (!ruler && typeof document !== 'undefined') ruler = document.createElement('canvas').getContext('2d');
  if (ruler) { ruler.font = `${weight} ${size}px ${FONT}`; w = ruler.measureText(s).width; } else w = s.length * size * 0.46;
  widths.set(k, w); return w;
}
export const flat = (v, max = 4000) => String(v ?? '').slice(0, max).replace(/\s+/g, ' ').trim();
// ARNs and ids differ at the tail, so long text loses its middle.
function clip(s, max) {
  if (s.length <= max) return s;
  const head = Math.ceil((max - 1) * 0.55), tail = max - 1 - head;
  return s.slice(0, head) + '…' + (tail > 0 ? s.slice(-tail) : '');
}
export function fit(text, width, size, weight = 400) {
  const s = flat(text, 600); if (measure(s, size, weight) <= width) return s;
  let lo = 1, hi = Math.max(1, s.length - 1);
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (measure(clip(s, m), size, weight) <= width) lo = m; else hi = m - 1; }
  return clip(s, lo);
}
// Breaks after a space or a separator when one is near, otherwise inside the word: ids have no spaces.
export function wrap(text, width, size, weight = 400, maxLines = 3) {
  let rest = flat(text); const lines = [];
  while (rest) {
    if (rest.length <= 600 && measure(rest, size, weight) <= width) { lines.push(rest); break; }
    if (lines.length === maxLines - 1) { lines.push(fit(rest, width, size, weight)); return { lines, cut: true }; }
    let lo = 1, hi = Math.min(rest.length, 600);
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (measure(rest.slice(0, m), size, weight) <= width) lo = m; else hi = m - 1; }
    let at = lo; for (let i = lo; i > lo * 0.3; i--) if ((i > lo * 0.6 ? /[\s:/_.,\-]/ : /\s/).test(rest[i - 1]) && !(/[.,]/.test(rest[i - 1]) && /\d/.test(rest[i] || ''))) { at = i; break; }
    lines.push(rest.slice(0, at).trimEnd()); rest = rest.slice(at).trimStart();
  }
  return { lines: lines.length ? lines : [''], cut: false };
}
/** A name in two lines, cut where a new word begins: AWSEC2 | SecurityGroup, us_east | 1. Ids and long names have no spaces. */
export function twoLines(name, width, size, weight = 400, caps = false) {
  const s = flat(name), show = t => (caps ? t.toUpperCase() : t), ok = t => measure(show(t), size, weight) <= width; let at = 0;
  for (let i = 1; i < s.length && ok(s.slice(0, i)); i++) if (/[\s_.:\/-]/.test(s[i - 1]) || (/[a-z\d]/.test(s[i - 1]) && /[A-Z]/.test(s[i]))) at = i;
  if (at < s.length * 0.25) return wrap(show(s), width, size, weight, 2).lines; return [show(s.slice(0, at).trimEnd()), fit(show(s.slice(at)), width, size, weight)];
}
const luma = c => { const n = parseInt(String(c).slice(1), 16); return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
export const inkOn = c => luma(c) > 0.67 ? '#303030' : '#ffffff';
export const plural = (n, one, many = one + 's') => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const num = n => Number(n || 0).toLocaleString('en-US');
/** The reason why a feature of the capability flag is off, or null when it is on. Goes straight into `off`. */
export const gate = (m, feature) => { const g = m.env?.gate?.[feature]; return g?.ok ? null : g?.reason || HANDS_OFF; };
/** disabled + reason of a menu item as `off`. */
export const offOf = it => it?.disabled ? it.reason || true : null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tidy = v => Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(Math.min(15, Math.max(6, Math.ceil(Math.log10(Math.abs(v) + 1)) + 3)))));

// ---------- the display list -------------------------------------------------------------
/** What ui.js gives a list. This one is for tests: it keeps text fields and state, and draws nothing. */
export function bareHost(more = {}) {
  const fields = new Map();
  return {
    C: THEMES.dark, theme: 'dark', icons: null, state: {}, args: {}, fields, focus: null, shortcut: () => null,
    field(id, o) { let f = fields.get(id); if (!f) fields.set(id, f = { id, value: String(o.value ?? ''), caret: 0, anchor: 0, kind: o.kind || 'line', placeholder: o.placeholder || '' }); return f; },
    body: (key, x, y, w, h, make) => make(null), ...more,
  };
}

export class List {
  constructor(host, w, h, { pad = PAD, inside = false, view = null } = {}) {
    this.host = host; this.C = host.C; this.state = host.state; this.args = host.args || {}; this.pad = pad; this.inside = inside; this.view = view;
    this.x = pad; this.y = pad; this.w = w - 2 * pad; this.pw = w; this.ph = h; this.foot = 0; this.need = 0; this.virtual = false;
    this.ops = []; this.zones = []; this.ids = new Map(); this.sideways = []; this.body = null;
  }

  // ----- drawing at a place. x, y, w, h in degrees from the top left of the panel -----
  box(x, y, w, h, { r = 0.4, fill = null, line = null, lw = 0.07 } = {}) { const k = line ? Math.max(2, Math.round(lw * U)) : 0; this.ops.push(['r', px(y) - k, px(y + h) + k, px(x), px(y), px(x + w) - px(x), px(y + h) - px(y), px(r), fill, line, k]); }
  /** One line of text; y is the middle of the line. It is cut in the middle to fit w. Returns its width. */
  put(s, x, y, { size = T.body, color = this.C.text, weight = 400, align = 'left', w = 1e3, mono = false } = {}) {
    const k = px(size), text = mono ? String(s) : fit(s, w * U, k, weight); if (!text) return 0;
    this.ops.push(['t', px(y) - k, px(y) + k, text, px(x), Math.round(px(y) + k * 0.355), k, color, weight, align, mono ? 1 : 0]); return measure(text, k, weight, mono ? MONO : FONT) / U;
  }
  /** Text with marked parts, as text.js mark(), snippet() and subline() give them: { t, on }[]. */
  parts(list, x, y, { size = T.body, color = this.C.text, weight = 400, w = 1e3 } = {}) {
    const k = px(size); let at = x; const end = x + w;
    for (const p of list) {
      const t = String(p.t ?? '').replace(/\s+/g, ' '); if (!t || at >= end) continue;
      let s = t, long = measure(s, k, weight) / U;
      if (at + long > end) { while (s && measure(s + '…', k, weight) / U > end - at) s = s.slice(0, -1); s += '…'; long = measure(s, k, weight) / U; }
      if (p.on) this.box(at, y - size * 0.62, long, size * 1.24, { r: 0.15, fill: this.C.hl });
      this.ops.push(['t', px(y) - k, px(y) + k, s, px(at), Math.round(px(y) + k * 0.355), k, color, weight, 'left', 0]); at += long; if (s !== t) break;
    }
    return at - x;
  }
  glyph(name, cx, cy, size = 1.9, color = this.C.text, flip = false) { this.ops.push(['i', px(cy - size), px(cy + size), name, px(cx), px(cy), px(size), color, flip]); }
  /** A node as the graph shows it: category disc, cream rim, white icon. look = style.node(n), or { color, icon, letter }. */
  medal(cx, cy, r, look) { this.ops.push(['m', px(cy - r) - 6, px(cy + r) + 6, px(cx), px(cy), px(r), look?.color || '#7f7f7f', look?.icon || null, look?.letter || '?']); }
  /** Your own drawing: draw(g, w, h) in pixels, run only when `version` changes. For the minimap and the image preview. */
  draw(x, y, w, h, version, draw) { const o = ['c', px(y), px(y + h), px(x), px(y), px(w), px(h), String(version)]; Object.defineProperty(o, 'draw', { value: draw }); this.ops.push(o); }
  /**
   * A spot that can be pressed. The first zone that holds the point wins, so add the small ones first.
   * o = { do, off, tip, repeat, menu, pull, out: it comes out whichever way it is pulled, danger, slide, shape: corner radius }. See widgets below for how they are used.
   */
  zone(id, x, y, w, h, o = {}) {
    const n = (this.ids.get(id) || 0) + 1; this.ids.set(id, n);
    const z = { id: n > 1 ? `${id}#${n}` : id, x: px(x), y: px(y), w: px(w), h: px(h), r: px(o.shape ?? 0.4), do: o.do ?? null, off: o.off || null, tip: o.tip || null, repeat: !!o.repeat, live: !!o.live, menu: o.menu || null, pull: o.pull || null, danger: !!o.danger, slide: o.slide || null, move: !!o.move, out: !!o.out, inside: this.inside, target: null };
    this.zones.push(z); return z;
  }

  // ----- flow -----
  gap(h = GAP) { this.y += h; return this; }
  line() { this.box(this.x, this.y + 0.2, this.w, 0.05, { r: 0, fill: this.C.line }); this.y += 0.5; return this; }
  /** Runs fn with the cursor in a part of the width. */
  within(x, w, fn) { const o = [this.x, this.w]; this.x = x; this.w = w; try { fn(this); } finally { [this.x, this.w] = o; } return this; }
  indent(d, fn) { return this.within(this.x + d, this.w - d, fn); }
  /** Side by side: columns([2, 1], [l => ..., l => ...]). The cursor ends below the taller one. */
  columns(shares, fns, gap = GAP) {
    const all = shares.reduce((a, b) => a + b, 0), room = this.w - gap * (shares.length - 1), y = this.y; let x = this.x, end = y;
    fns.forEach((fn, i) => { const w = room * shares[i] / all; this.y = y; if (fn) this.within(x, w, fn); end = Math.max(end, this.y); x += w + gap; }); this.y = end; return this;
  }
  /** A bordered group. tone: null, 'on' (teal), 'warn' or 'err'. */
  card(fn, { tone = null, pad = 0.7, fill = null } = {}) {
    const C = this.C, at = this.ops.length, y = this.y; this.y += pad; this.within(this.x + pad, this.w - 2 * pad, fn); this.y += pad;
    const rest = this.ops.splice(at); this.box(this.x, y, this.w, this.y - y, { r: 0.4, fill: fill || (tone === 'on' ? C.tealSoft : tone === 'err' ? C.errBg : null), line: tone === 'warn' ? '#ff8a3d' : tone === 'err' ? C.err : tone === 'on' ? C.teal : C.edge }); this.ops.push(...rest); this.y += GAP; return this;
  }
  /** Keeps h degrees at the bottom for fn. Call it before scroll(). */
  footer(h, fn) {
    const y = this.y; this.foot = h + 0.5; this.y = this.ph - this.pad - h; this.box(this.x, this.y - 0.35, this.w, 0.05, { r: 0, fill: this.C.line }); fn(this); this.y = y; return this;
  }
  get room() { return this.ph - this.pad - this.foot - this.y; }
  /** The rest of the panel as a scrolling window. fn gets its own list. A new key starts at the top again. One per panel. */
  scroll(key, fn) {
    const y = this.y, h = Math.max(3, this.room), w = this.w - 0.1;
    this.body = this.host.body(String(key), this.x, y, w, h, view => { const b = new List(this.host, w, h, { pad: 0, inside: true, view }); b.y = 0.1; fn(b); b.height = b.y + 0.3; return b; });
    this.need = y + this.body.height + this.foot + this.pad; this.y = y + h; return this;
  }
  /** Rows of one height. Only those near the window are laid out, so a list may be long. Inside scroll(). */
  list(items, h, fn) {
    const y0 = this.y, v = this.view, a = v ? Math.max(0, Math.floor((v.top - y0) / h)) : 0, z = v ? Math.min(items.length, Math.ceil((v.bottom - y0) / h)) : items.length;
    if (v && (a > 0 || z < items.length)) this.virtual = true;
    for (let i = a; i < z; i++) { this.y = y0 + i * h; fn(items[i], i); } this.y = y0 + items.length * h; return this;
  }

  // ----- text widgets -----
  heading(text, { right = null, size = T.head, do: act, id } = {}) {
    const y = this.y + 1.35; let w = this.w; if (right != null) w -= this.put(String(right), this.x + this.w, y, { size: T.small, color: act ? this.C.teal : this.C.muted, weight: 500, align: 'right', w: this.w * 0.6 }) + 0.5;
    if (act) this.zone(id || 'heading:' + text, this.x + w, this.y - 0.2, this.w - w, 3.1, { do: act }); this.put(text, this.x, y, { size, weight: 600, w }); this.y += 2.7; return this;
  }
  /** Small grey capitals over a group, as in the 2D menus and the landing card. */
  caption(text) { this.put(String(text).toUpperCase(), this.x, this.y + 0.9, { size: T.small, weight: 500, color: this.C.muted, w: this.w }); this.y += 1.9; return this; }
  /** Wrapped text. more: a command or function for "Show more" when it was cut. */
  text(s, { size = T.body, color = this.C.text, weight = 400, lines = 40, align = 'left' } = {}) {
    const step = size * 1.32, r = wrap(s, this.w * U, px(size), weight, lines), x = align === 'center' ? this.x + this.w / 2 : this.x;
    for (const t of r.lines) { this.put(t, x, this.y + step / 2, { size, color, weight, align, w: this.w + 0.2 }); this.y += step; } this.y += 0.25; this.cut = r.cut; return this;
  }
  hint(s, o = {}) { return this.text(s, { size: T.small, color: this.C.muted, ...o }); }
  /** A framed message. tone: 'info', 'warn' or 'err'. */
  note(s, { tone = 'info', icon = tone === 'info' ? null : 'AlertCircleOutline', do: act, label } = {}) {
    return this.card(l => { const c = tone === 'err' ? this.C.err : '#ff8a3d', y = l.y; if (icon) l.glyph(icon, l.x + 0.9, y + 0.95, 1.8, c); l.within(l.x + (icon ? 2.4 : 0), l.w - (icon ? 2.4 : 0), () => { l.text(s, { size: T.label }); if (act) l.buttons([{ id: 'note:' + label, label, do: act }]); }); }, { tone: tone === 'info' ? null : tone });
  }
  /** Shown in place of a list. busy draws a still spinner glyph, since a moving one would upload a texture each frame. */
  empty(s, { busy = false } = {}) { this.gap(0.6); this.put(s, this.x + (busy ? 2.2 : 0.2), this.y + 1, { color: this.C.muted, w: this.w - 2 }); if (busy) this.glyph('Refresh', this.x + 0.9, this.y + 1, 1.6, this.C.teal); this.y += 2.4; return this; }
  /** Grey name over its value, as in the 2D inspector. */
  pair(name, value, { lines = 3, mono = false } = {}) { this.put(name, this.x, this.y + 0.75, { size: T.small, color: this.C.muted, w: this.w }); this.y += 1.55; return this.text(value, { lines, mono }); }

  // ----- buttons -----
  /** o = { id, label, icon, do, off, tip, tone: 'primary' | 'plain' | 'link' | 'coral', on, repeat }. Drawn at x, y. */
  key(o, x, y, w, h = 3.1) {
    const C = this.C, tone = o.on ? 'primary' : o.tone || 'plain', fill = tone === 'primary' ? C.tealFill : tone === 'coral' ? C.coral : tone === 'raised' ? C.raised : null, faded = !!o.off;
    const ink = faded ? C.off : fill && tone !== 'raised' ? '#ffffff' : tone === 'link' ? C.teal : C.text;
    if (tone !== 'link') this.box(x + 0.04, y + 0.04, w - 0.08, h - 0.08, { r: 0.4, fill: faded ? (fill ? C.raised : null) : fill, line: tone === 'plain' ? (faded ? C.line : C.edge) : null });
    const label = o.label ? (o.as ? o.label : String(o.label).toUpperCase()) : '', k = T.label, iw = o.icon ? 1.8 : 0, lw = label ? Math.min(measure(label, px(k), 500) / U, w - 0.8 - (iw ? iw + 0.5 : 0)) : 0, all = lw + iw + (iw && lw ? 0.5 : 0); let at = x + (w - all) / 2;
    if (o.icon) { this.glyph(o.icon, at + iw / 2, y + h / 2, 1.8, ink, o.flip); at += iw + 0.5; } if (label) this.put(label, at, y + h / 2, { size: k, weight: 500, color: ink, w: lw + 0.05 });
    this.zone(o.id || o.label || o.icon, x, y, w, h, { ...o, shape: 0.4 });
  }
  static keyWidth(o) { return Math.max(3.1, (o.label ? measure(o.as ? o.label : String(o.label).toUpperCase(), px(T.label), 500) / U + 1.8 : 1.3) + (o.icon ? (o.label ? 2.3 : 1.8) : 0)); }
  /** A line of buttons. align: 'left', 'right' or 'fill' (equal widths). What does not fit goes to the next line. */
  buttons(list, { align = 'left', h = 3.1 } = {}) {
    const items = list.filter(Boolean); if (!items.length) return this;
    if (align === 'fill') { const w = (this.w - GAP * (items.length - 1)) / items.length; items.forEach((o, i) => this.key(o, this.x + i * (w + GAP), this.y, w, h)); this.y += h + GAP; return this; }
    const rows = [[]]; let used = 0; for (const o of items) { const w = Math.min(this.w, List.keyWidth(o)); if (used && used + w > this.w + 0.01) { rows.push([]); used = 0; } rows[rows.length - 1].push([o, w]); used += w + GAP; }
    for (const r of rows) { let x = this.x; if (align === 'right') x += this.w - r.reduce((a, [, w]) => a + w + GAP, -GAP); for (const [o, w] of r) { this.key(o, x, this.y, w, h); x += w + GAP; } this.y += h + GAP; } return this;
  }
  /** An icon without a frame, for bars and row ends. dot: the small teal mark of an active filter. */
  iconKey(o, x, y, s = 3.1, h = s) {
    const C = this.C, bar = o.bar, ink = o.off ? (bar ? BAR.off : C.off) : o.on ? (bar ? '#ffffff' : C.teal) : o.color || (bar ? BAR.text : C.text);
    if (o.on) this.box(x + 0.15, y + 0.15, s - 0.3, h - 0.3, { r: 0.4, fill: bar ? C.tealFill : C.tealSoft });
    if (o.icon) this.glyph(o.icon, x + s / 2, y + h / 2, o.size || 1.9, ink, o.flip); else this.put(o.label, x + s / 2, y + h / 2, { size: T.label, weight: 500, color: ink, align: 'center', w: s - 0.3 });
    if (o.dot) this.box(x + s / 2 + 0.55, y + h / 2 - 1.15, 0.7, 0.7, { r: 0.35, fill: C.teal }); this.zone(o.id || o.icon, x, y, s, h, { ...o, shape: 0.4 });
  }
  /** Tabs with a line under the active one. list = [{ id, label, icon }], pick(id) changes it. The stick pages them too. */
  tabs(id, list, current, pick, { h = 3.4 } = {}) {
    const C = this.C, w = this.w / list.length, y = this.y;
    list.forEach((t, i) => {
      const on = t.id === current, x = this.x + i * w, label = String(t.label).toUpperCase(), iw = t.icon ? 2.3 : 0, lw = Math.min(measure(label, px(T.label), 500) / U, w - iw - 0.5), at = x + (w - iw - lw) / 2, ink = t.off ? C.off : on ? C.text : C.muted;
      if (t.icon) this.glyph(t.icon, at + 0.9, y + h / 2, 1.8, ink); this.put(label, at + iw, y + h / 2, { size: T.label, weight: 500, color: ink, w: lw + 0.05 });
      this.box(x, y + h - (on ? 0.2 : 0.05), w, on ? 0.2 : 0.05, { r: 0, fill: on ? C.teal : C.line }); this.zone(`${id}/${t.id}`, x, y, w, h, { do: () => pick(t.id), off: t.off, tip: t.tip });
    });
    this.sideways.push({ y: px(y), h: px(h), rank: 1, do: by => { const i = list.findIndex(t => t.id === current) + by; if (list[i] && !list[i].off) return pick(list[i].id); } }); this.y += h + 0.5; return this;
  }

  // ----- chips -----
  /** A coloured chip at a place, as the 2D page shows a category (capitals on its colour) or a type. Returns its width. */
  chip(text, x, y, { color = this.C.raised, ink = inkOn(color), icon = null, line = null, max = 30, h = 1.75, caps = true } = {}) {
    const k = T.small, iw = icon ? 1.5 : 0, s = caps ? String(text).toUpperCase() : String(text), w = Math.min(max, measure(flat(s), px(k), 500) / U + iw + 0.9);
    this.box(x, y, w, h, { r: 0.25, fill: color, line }); if (icon) this.glyph(icon, x + 1.05, y + h / 2, 1.3, ink); this.put(s, x + 0.45 + iw, y + h / 2, { size: k, weight: 500, color: ink, w: w - iw - 0.85 }); return w;
  }
  /** Chips that flow over lines. { id, text, color, icon, do, clear, tip }: clear draws the × of a filter chip. */
  chips(list, { caps = true, empty = null } = {}) {
    if (!list.length) return empty ? this.hint(empty) : this; const C = this.C; let x = this.x, any = false;
    for (const c of list) {
      const act = c.do || c.clear, h = act ? 3 : 2.1, k = T.small, s = c.color && caps ? String(c.text).toUpperCase() : String(c.text), tail = c.clear ? 1.7 : 0, iw = c.icon ? 1.5 : 0, w = Math.min(this.w, measure(flat(s), px(k), 500) / U + iw + tail + 1);
      if (any && x + w > this.x + this.w + 0.01) { x = this.x; this.y += h; } any = true; const y = this.y + (h - 2.1) / 2, color = c.color || C.card, ink = c.color ? inkOn(c.color) : C.text;
      this.box(x, y, w, 2.1, { r: 0.25, fill: color, line: c.color ? null : C.edge }); if (c.icon) this.glyph(c.icon, x + 1.05, y + 1.05, 1.3, ink); this.put(s, x + 0.5 + iw, y + 1.05, { size: k, weight: 500, color: ink, w: w - iw - tail - 0.95 });
      if (c.clear) this.glyph('Close', x + w - 1.15, y + 1.05, 1.15, ink); if (act) this.zone(c.id || 'chip/' + c.text, x, this.y, w, h, { do: act, tip: c.tip, off: c.off }); x += w + 0.4; this.last = h;
    }
    this.y += this.last + 0.3; return this;
  }

  // ----- rows -----
  /**
   * The row of every list. All parts are optional:
   *   id, label (text or marked parts), sub (a second line, text or marked parts), caps (category names)
   *   open: true | false   a triangle that shows whether the group under it is open
   *   check: bool, radio: bool   icon, dot: colour, line: colour, swatch: colour, medal: look, chip: { text, color, icon }
   *   right: text, count: number in a pill   on: highlighted   bold, color
   *   end: [{ id, icon | text | switch: bool | swatch: colour, do, off, tip, on }]   controls at the right edge
   *   wrap: a name that is too long takes a second line instead of losing its middle
   *   do, off, tip, danger, menu (what A opens: MenuItem[] or a function), pull (what a pulled-out row carries), h, indent
   */
  row(o) {
    const C = this.C, h = o.h || (o.sub ? 4 : ROW), y = this.y, mid = y + h / 2, dead = !!o.off, x0 = this.x + (o.indent || 0) * 1.6; let x = x0, right = this.x + this.w, edge = right;
    if (o.on) this.box(this.x, y + 0.1, this.w, h - 0.2, { r: 0.35, fill: C.tealSoft });
    for (const e of [...(o.end || [])].filter(Boolean).reverse()) {
      const isSwitch = 'switch' in e, w = isSwitch ? 3.8 : e.text != null ? Math.max(3.1, measure(String(e.text), px(T.small), 500) / U + 1) : 3; right -= w;
      if (isSwitch) this.toggle(right + 0.35, mid, e.switch, !!e.off); else if (e.swatch) this.box(right + 0.6, mid - 0.95, 1.9, 1.9, { r: 0.25, fill: e.swatch, line: C.edge });
      else if (e.text != null) { this.box(right + 0.1, mid - 1.05, w - 0.2, 2.1, { r: 0.25, line: C.edge }); this.put(e.text, right + w / 2, mid, { size: T.small, weight: 500, align: 'center', color: e.off ? C.off : C.text, w: w - 0.4 }); } else this.glyph(e.icon, right + w / 2, mid, e.size || 1.6, e.off ? C.off : e.on ? C.teal : e.color || C.muted);
      this.zone(e.id || `${o.id}/${e.icon || (isSwitch ? 'switch' : e.swatch ? 'swatch' : 'text')}`, right, y, w, h, e);
    }
    if (o.end?.length) { edge = right; right -= 0.3; }
    if (o.count != null) { const s = num(o.count), w = Math.max(1.8, measure(s, px(T.small), 500) / U + 0.9); right -= w; this.box(right, mid - 0.85, w, 1.7, { r: 0.85, fill: C.falseBg }); this.put(s, right + w / 2, mid, { size: T.small, weight: 500, align: 'center', color: C.falseText }); right -= 0.4; }
    if (o.right != null && o.right !== '') right -= this.put(String(o.right), right, mid, { size: T.small, weight: 500, align: 'right', color: C.muted, w: (right - x) * 0.55 }) + 0.5;
    if (o.open != null) { this.glyph(o.open ? 'MenuDown' : 'MenuRight', x + 0.8, mid, 1.9, C.muted); x += 1.9; }
    if (o.check != null) { this.tick(x + 0.1, mid, o.check, dead); x += 2.4; } if (o.radio != null) { this.bullet(x + 0.1, mid, o.radio, dead); x += 2.4; }
    if (o.medal) { const r = o.sub ? 1.4 : 1.15; this.medal(x + r + 0.1, mid, r, o.medal); x += 2 * r + 0.8; }
    if (o.icon) { this.glyph(o.icon, x + 0.95, mid, 1.7, dead ? C.off : o.color || C.text); x += 2.5; } if (o.dot) { this.box(x + 0.15, mid - 0.6, 1.2, 1.2, { r: 0.6, fill: o.dot }); x += 2; }
    if (o.line) { this.box(x, mid - 0.13, 1.7, 0.26, { r: 0.13, fill: o.line }); x += 2.3; } if (o.swatch) { this.box(x + 0.05, mid - 0.9, 1.8, 1.8, { r: 0.25, fill: o.swatch, line: C.edge }); x += 2.5; }
    if (o.chip) x += this.chip(o.chip.text, x, mid - 0.875, { color: o.chip.color || C.raised, icon: o.chip.icon, max: Math.max(3, right - x) }) + 0.6;
    const color = dead ? C.off : o.color && !o.icon ? o.color : C.text, room = Math.max(0.5, right - x), style = { color, weight: o.bold ? 600 : 400, w: room }, ly = o.sub ? mid - 0.85 : mid;
    const label = o.caps ? Array.isArray(o.label) ? o.label.map(p => ({ ...p, t: String(p.t).toUpperCase() })) : String(o.label ?? '').toUpperCase() : o.label, draw = (v, at, st) => Array.isArray(v) ? this.parts(v, x, at, st) : this.put(v, x, at, st);
    if (label != null) {
      const whole = Array.isArray(label) ? label.map(p => p.t).join('') : flat(label), size = T.label, raw = Array.isArray(o.label) ? o.label.map(p => p.t).join('') : o.label, two = o.wrap && !o.sub && measure(whole, px(T.body), style.weight) > room * U ? twoLines(raw, room * U, px(size), style.weight, o.caps) : null;
      if (!two) draw(label, ly, style); else { const hot = Array.isArray(label) ? label.find(p => p.on)?.t : null; two.forEach((t, i) => { const at = hot ? t.indexOf(hot) : -1; this.parts(at < 0 ? [{ t }] : [{ t: t.slice(0, at) }, { t: hot, on: true }, { t: t.slice(at + hot.length) }], x, mid + (i - (two.length - 1) / 2) * 1.35, { ...style, size, w: room + 0.1 }); }); }
    }
    if (o.sub) draw(o.sub, mid + 0.95, { size: T.small, color: C.muted, w: room });
    if (o.do || o.menu || o.off || o.pull) this.zone(o.id, x0, y, edge - x0, h, o); this.y += h; return this;
  }
  toggle(x, mid, on, off = false) { const C = this.C; this.box(x, mid - 0.85, 3.1, 1.7, { r: 0.85, fill: off ? C.line : on ? C.tealFill : C.track }); this.box(x + (on ? 1.55 : 0.2), mid - 0.65, 1.3, 1.3, { r: 0.65, fill: off ? C.off : '#ffffff' }); }
  tick(x, mid, on, off = false) { const C = this.C; this.box(x, mid - 0.8, 1.6, 1.6, { r: 0.25, fill: on ? (off ? C.off : C.tealFill) : null, line: on ? null : off ? C.line : C.muted, lw: 0.1 }); if (on === 'some') this.box(x + 0.35, mid - 0.12, 0.9, 0.24, { r: 0, fill: '#ffffff' }); else if (on) this.glyph('Check', x + 0.8, mid, 1.4, '#ffffff'); }
  bullet(x, mid, on, off = false) { const C = this.C; this.box(x, mid - 0.8, 1.6, 1.6, { r: 0.8, line: off ? C.line : on ? C.teal : C.muted, lw: 0.12 }); if (on) this.box(x + 0.4, mid - 0.4, 0.8, 0.8, { r: 0.4, fill: off ? C.off : C.teal }); }
  /** A setting: name, optional explanation, switch at the right. The whole row flips it. pick(next) */
  switch(id, label, on, pick, { sub, off, tip } = {}) {
    const mid = this.y + (sub ? 2 : ROW / 2); this.toggle(this.x + this.w - 3.3, mid, on, !!off); const w = this.w; this.w -= 3.8; const y = this.y; this.row({ id, label, sub, off: null }); this.w = w; this.zone(id, this.x, y, this.w, this.y - y, { do: () => pick(!on), off, tip }); return this;
  }
  check(id, label, on, pick, { sub, off, tip, bold, count, chip } = {}) { return this.row({ id, label, sub, off, tip, bold, count, chip, check: on, do: () => pick(!on) }); }
  /** One of a few. list = [{ id, label, sub, off }] */
  radio(id, list, current, pick) { for (const o of list) this.row({ ...o, id: `${id}/${o.id}`, radio: o.id === current, do: () => pick(o.id) }); return this; }
  /** Buttons joined in one bar, one of them on: NODES | EDGES, TB BT LR RL. */
  segment(id, list, current, pick) {
    const C = this.C, h = 3, need = list.map(t => (t.label ? measure(t.label, px(T.label), 500) / U + 0.65 : 0) + (t.icon ? 2 : 0)), even = this.w / list.length, spare = (this.w - need.reduce((a, x) => a + x, 0)) / list.length, wide = need.map(x => (spare < 0 || need.every(q => q <= even) ? even : x + spare)); let next = this.x; this.box(this.x, this.y, this.w, h, { r: 0.4, line: C.edge }); // as wide as each other, or, when one would be cut, as wide as each name needs
    list.forEach((t, i) => { const w = wide[i], x = next; next += w; const on = t.id === current, ink = t.off ? C.off : on ? '#ffffff' : C.text; if (on) this.box(x, this.y, w, h, { r: 0.4, fill: C.tealFill }); if (t.icon) this.glyph(t.icon, x + (t.label ? 1.4 : w / 2), this.y + h / 2, 1.7, ink); if (t.label) this.put(t.label, x + w / 2 + (t.icon ? 1 : 0), this.y + h / 2, { size: T.label, weight: 500, color: ink, align: 'center', w: w - 0.6 - (t.icon ? 2 : 0) }); this.zone(`${id}/${t.id}`, x, this.y, w, h, { do: () => pick(t.id), off: t.off, tip: t.tip }); });
    this.sideways.push({ y: px(this.y), h: px(h), rank: 1, do: by => { const t = list[list.findIndex(q => q.id === current) + by]; if (t && !t.off) return pick(t.id); } }); this.y += h + GAP; return this;
  }
  /** A box that opens a list. options = [{ id, label, icon, off }]. More than 12, or filter: true, gets a filter field. */
  select(id, { label = null, value, options, pick, off, placeholder = 'Choose…', filter = options.length > 12 }) {
    const C = this.C, cur = options.find(o => o.id === value); if (label) { this.put(label, this.x, this.y + 0.75, { size: T.small, color: C.muted, w: this.w }); this.y += 1.7; }
    this.box(this.x, this.y, this.w, 3.1, { r: 0.35, fill: C.field, line: off ? C.line : C.edge }); this.put(cur ? cur.label : placeholder, this.x + 0.8, this.y + 1.55, { color: off ? C.off : cur ? C.text : C.muted, w: this.w - 3.4 }); this.glyph('MenuDown', this.x + this.w - 1.4, this.y + 1.55, 2, C.muted);
    this.zone(id, this.x, this.y, this.w, 3.1, { off, do: () => ({ menu: options.map(o => ({ id: String(o.id), type: 'item', label: o.label, icon: o.icon, on: o.id === value, right: o.right, disabled: !!o.off, reason: o.off, do: () => pick(o.id) })), title: label, filter, w: this.w }) }); this.y += 3.1 + GAP; return this;
  }

  // ----- numbers -----
  /** − number +. Holding a button repeats. A press on the number types it. pick(next) */
  stepper(id, { label = null, value, min = 0, max = Infinity, step = 1, unit = '', pick, off, sub, w = 0 }) {
    w = Math.min(this.w, Math.max(w, 11, unit ? 6.6 + 1.6 + (measure('0000', px(T.body), 500) + measure(unit, px(T.small), 400)) / U + 0.7 : 0)); // room for the number and its unit
    const C = this.C, y = this.y, h = sub ? 4 : 3.3, x = this.x + this.w - (label ? w : this.w), all = label ? w : this.w, set = v => { const n = clamp(v, min, max); return n === value ? undefined : pick(n); };
    if (label) { const ow = this.w; this.w -= w + 0.4; this.row({ id: id + '/label', label, sub, off: null, h }); this.w = ow; this.y = y; } const t = y + (h - 3.1) / 2;
    const more = e => (e?.repeated > 8 ? 10 : 1) * step; this.key({ id: id + '/-', icon: 'Minus', off: off || value <= min, repeat: true, do: e => set(value - more(e)) }, x, t, 3.1); this.key({ id: id + '/+', icon: 'Plus', off: off || value >= max, repeat: true, do: e => set(value + more(e)) }, x + all - 3.1, t, 3.1);
    this.input(id, x + 3.3, t, all - 6.6, 3.1, { kind: 'number', value: tidy(value) , align: 'center', unit, off, commit: s => { const n = Number(s); return s.trim() && Number.isFinite(n) ? set(n) : undefined; } }); this.y = y + h + 0.1; return this;
  }
  /** One handle. pick(value) comes once, when it is let go; live(value) while it moves, for a preview outside the panel. */
  slider(id, { min, max, value, step = 0, pick, live, label, format = tidy, off }) {
    const s = this.state, k = '~' + id, now = s[k] ?? value; if (label) { this.put(label, this.x, this.y + 0.8, { size: T.label, w: this.w * 0.7 }); this.put(format(now), this.x + this.w, this.y + 0.8, { size: T.label, weight: 500, align: 'right' }); this.y += 1.8; }
    const C = this.C, x = this.x + 0.9, w = this.w - 1.8, mid = this.y + 1.6, f = max > min ? clamp((now - min) / (max - min), 0, 1) : 0, near = v => clamp(step ? min + Math.round((v - min) / step) * step : v, min, max);
    this.box(x, mid - 0.2, w, 0.4, { r: 0.2, fill: C.track }); this.box(x, mid - 0.2, w * f, 0.4, { r: 0.2, fill: off ? C.off : C.tealFill }); this.handle(x + w * f, mid, off);
    const set = (v, phase) => { if (phase === 'cancel') { delete s[k]; return live?.(value); } if (phase === 'end') { delete s[k]; return v === value ? undefined : pick(v); } s[k] = v; return live?.(v); };
    this.zone(id, this.x, this.y, this.w, 3.2, { off, do: e => set(near(min + this.along(e, 0.9) * (max - min)), 'end'), slide: { x: px(x), w: px(w), move: (q, phase) => set(near(min + q * (max - min)), phase), nudge: by => set(near((s[k] ?? value) + by * (step || (max - min) / 20)), 'end') } }); this.y += 3.4; return this;
  }
  /**
   * A setting with a range in one row of 3°: minus, the name over a track, the value, plus. It counts at once, also while the handle is held.
   * made: the value it came with. When it was changed a small mark stands under the value, and a press there puts it back.
   */
  dial(id, { label, value, min, max, step, made, format = tidy, pick, tip }) {
    const C = this.C, s = this.state, k = '~' + id, y = this.y, h = 3, kw = 2.9, vw = 3.7, x = this.x + kw + 0.35, w = this.w - 2 * kw - vw - 0.7, vx = x + w + 0.35, f = clamp((value - min) / (max - min), 0, 1), changed = Math.abs(value - made) > step / 10;
    const near = v => clamp(Math.round((min + Math.round((v - min) / step) * step) * 1000) / 1000, min, max), to = v => { const n = near(v); return n === value ? undefined : pick(n); };
    for (const [way, icon, kx, end] of [[-1, 'Minus', this.x, value <= min && 'This is the least'], [1, 'Plus', this.x + this.w - kw, value >= max && 'This is the most']]) {
      this.box(kx + 0.1, y + 0.25, kw - 0.2, h - 0.5, { r: 0.4, line: end ? C.line : C.edge }); this.key({ id: id + (way < 0 ? '/-' : '/+'), icon, tone: 'link', off: end || null, repeat: true, do: () => to(value + way * step) }, kx, y, kw, h); // the press counts between the rows too
    }
    this.put(label, x, y + 0.85, { size: T.label, w }); const mid = y + 2.2, sx = x + 0.5, sw = w - 1; this.box(sx, mid - 0.16, sw, 0.32, { r: 0.16, fill: C.track }); this.box(sx + sw * clamp((made - min) / (max - min), 0, 1) - 0.06, mid - 0.45, 0.12, 0.9, { r: 0, fill: C.muted }); this.box(sx, mid - 0.16, sw * f, 0.32, { r: 0.16, fill: C.tealFill }); this.box(sx + sw * f - 0.55, mid - 0.6, 1.1, 1.2, { r: 0.4, fill: CREAM, line: C.tealFill, lw: 0.12 });
    this.put(format(value), vx + vw / 2, changed ? y + 0.85 : y + h / 2, { size: T.label, weight: 600, align: 'center', color: changed ? C.teal : C.text, w: vw }); if (changed) { this.glyph('Refresh', vx + vw / 2, mid, 1.4, C.teal, true); this.zone(id + '/made', vx, y, vw, h, { do: () => pick(made), tip: `Put back ${format(made)}` }); }
    this.zone(id, x, y, w, h, { tip, do: e => to(min + clamp((e.x * w - 0.5) / sw, 0, 1) * (max - min)), slide: { x: px(sx), w: px(sw), nudge: by => to(value + by * step), move: (q, phase) => { if (phase === 'cancel') { const was = s[k]; delete s[k]; return was === undefined || was === value ? undefined : pick(was); } s[k] ??= value; if (phase === 'end') delete s[k]; return to(min + q * (max - min)); } } }); this.y += h; return this;
  }
  along(e, inset) { return clamp((e.x * this.w - inset) / (this.w - 2 * inset), 0, 1); }
  handle(x, y, off = false, on = false) { this.box(x - 0.7, y - 0.95, 1.4, 1.9, { r: 0.45, fill: off ? this.C.line : CREAM, line: off ? this.C.off : on ? this.C.teal : this.C.tealFill, lw: 0.13 }); }
  /**
   * Bars with a handle at each end, both ends included. lo and hi null = open. pick({ min, max }) once per change; an end
   * that stands at the edge of the data comes back as null. The numbers under it can be typed and keep any value.
   */
  range(id, { bins, min, max, lo = null, hi = null, pick, format = tidy, off }) {
    const C = this.C, s = this.state, k = '~' + id, now = s[k] || { lo: lo ?? min, hi: hi ?? max }, span = max - min || 1, x = this.x + 0.8, w = this.w - 1.6, top = this.y, h = 4.4, most = Math.max(1, ...(bins || [])), n = bins?.length || 16, at = v => clamp((v - min) / span, 0, 1);
    (bins || []).forEach((c, i) => { const bh = c ? Math.max(0.25, c / most * (h - 0.4)) : 0.06, a = min + span * i / n, z = min + span * (i + 1) / n; this.box(x + w * i / n + 0.05, top + h - bh, w / n - 0.1, bh, { r: 0.1, fill: z >= now.lo && a <= now.hi ? C.tealFill : C.track }); });
    const mid = top + h + 0.95; this.box(x, mid - 0.15, w, 0.3, { r: 0.15, fill: C.track }); this.box(x + w * at(now.lo), mid - 0.15, w * Math.max(0, at(now.hi) - at(now.lo)), 0.3, { r: 0.15, fill: C.tealFill });
    const done = q => { delete s[k]; const a = q.lo <= min ? null : q.lo, z = q.hi >= max ? null : q.hi; return a === lo && z === hi ? undefined : pick({ min: a, max: z }); };
    for (const end of ['lo', 'hi']) {
      const hx = x + w * at(now[end]), bound = v => end === 'lo' ? Math.min(clamp(v, min, max), now.hi) : Math.max(clamp(v, min, max), now.lo);
      this.handle(hx, mid, off); const both = Math.abs(at(now.hi) - at(now.lo)) * w < 3, wide = both ? 1.5 + Math.abs(at(now.hi) - at(now.lo)) * w / 2 : 3; // two handles close together share the space between them
      this.zone(`${id}/${end}`, end === 'lo' ? hx - (both ? 1.5 : 1.5) : hx - (wide - 1.5), mid - 1.6, both ? wide : 3, 3.2, { off, slide: { x: px(x), w: px(w), move: (q, phase) => { if (phase === 'cancel') { delete s[k]; return; } const next = { ...(s[k] || now), [end]: bound(min + q * span) }; if (phase === 'end') return done(next); s[k] = next; }, nudge: by => done({ ...now, [end]: bound(now[end] + by * span / n) }) } });
    }
    this.y = mid + 1.7; const y = this.y, fw = (this.w - 3) / 2, typed = (end, text) => { const t = text.trim(), v = Number(t); if (t && !Number.isFinite(v)) return; const q = { min: lo, max: hi, [end]: t ? v : null }; return q.min === lo && q.max === hi ? undefined : pick(q); };
    this.input(id + '/min', this.x, y, fw, 3.1, { kind: 'number', value: s[k] ? format(now.lo) : tidy(lo ?? min), align: 'center', off, commit: t => typed('min', t) }); this.put('–', this.x + this.w / 2, y + 1.55, { align: 'center', color: C.muted }); this.input(id + '/max', this.x + this.w - fw, y, fw, 3.1, { kind: 'number', value: s[k] ? format(now.hi) : tidy(hi ?? max), align: 'center', off, commit: t => typed('max', t) }); this.y += 3.1 + GAP; return this;
  }

  // ----- text fields -----
  /** The text of a field of this panel. '' until it was laid out once. */
  value(id) { return this.host.fields?.get(id)?.value ?? ''; }
  /**
   * A field at a place. o = { value, placeholder, kind: 'line' | 'number', max, icon, clear, off, wait, unit, align,
   *   change(text): at each key, or after `wait` ms of silence   enter(text): Enter   commit(text): Enter or leaving it }
   */
  input(id, x, y, w, h, o = {}) {
    const f = this.host.field(id, o), t = this.textBox(f, this.host.focus === id, x, y, w, h, o), { value } = f, k = px(T.body), wide = s => measure(s, k, 400);
    if (o.clear && value) { const z = this.zone(id + '/clear', x + w - 2.8, y, 2.8, h, { do: () => ({ field: id, value: '' }), tip: 'Clear' }); z.r = px(0.35); }
    this.zone(id, x, y, w, h, { off: o.off, tip: o.tip, do: e => { const want = (e.x * w - (t.x - x)) * U; let i = t.from; while (i < value.length && wide(value.slice(t.from, i + 1)) - wide(value[i]) / 2 < want) i++; return { focus: id, line: 0, column: i }; } });
  }
  /** Draws a field record. The caret stays in view. Gives where its text begins and which character that is. */
  textBox(f, on, x, y, w, h, o = {}) {
    const C = this.C, { value } = f, iw = o.icon ? 2.3 : 0, cw = o.clear && value ? 2.6 : 0, k = px(T.body), room = (w - 1.4 - iw - cw) * U, wide = s => measure(s, k, 400), mid = y + h / 2;
    this.box(x, y, w, h, { r: 0.35, fill: C.field, line: o.off ? C.line : on ? C.teal : C.edge, lw: on ? 0.11 : 0.07 }); if (o.icon) this.glyph(o.icon, x + 1.4, mid, 1.7, C.muted); if (cw) this.glyph('Close', x + w - 1.4, mid, 1.5, C.muted);
    let from = 0; if (on) while (from < f.caret && wide(value.slice(from, f.caret)) > room - 4) from++; let to = value.length; while (to > from && wide(value.slice(from, to)) > room) to--;
    const cut = !on && to < value.length, shown = cut ? value.slice(from, Math.max(from, to - 1)) + '…' : value.slice(from, to), left = x + 0.7 + iw, center = o.align === 'center', uw = o.unit && value ? measure(o.unit, px(T.small), 400) / U + 0.7 : 0, tx = center ? x + (w - uw - wide(shown) / U) / 2 : left;
    if (value) this.ops.push(['t', px(y), px(y + h), shown, px(tx), Math.round(px(mid) + k * 0.355), k, o.off ? C.off : C.text, 400, 'left', 0]); else this.put(o.placeholder || '', center ? x + w / 2 : left, mid, { color: C.muted, w: w - 1.2 - iw, align: center ? 'center' : 'left' });
    if (o.unit && value) this.put(o.unit, x + w - 0.6, mid, { size: T.small, color: C.muted, align: 'right' }); if (on) this.box(tx + wide(value.slice(from, f.caret)) / U - 0.05, y + 0.65, 0.1, h - 1.3, { r: 0, fill: C.teal }); return { x: tx, from };
  }
  field(id, o = {}) { if (o.label) { this.put(o.label, this.x, this.y + 0.75, { size: T.small, color: this.C.muted, w: this.w }); this.y += 1.7; } this.input(id, this.x, this.y, this.w, 3.3, o); this.y += 3.3 + GAP; return this; }
  search(id, o = {}) { return this.field(id, { icon: 'Magnify', clear: true, placeholder: 'Search', ...o }); }
  /** Several lines, in a fixed-width font: the query editor. rows = lines on view. A press sets the caret. */
  area(id, { rows = 8, label, ...o } = {}) {
    if (label) { this.put(label, this.x, this.y + 0.75, { size: T.small, color: this.C.muted, w: this.w }); this.y += 1.7; }
    const C = this.C, f = this.host.field(id, { max: 20000, ...o, kind: 'area' }), on = this.host.focus === id, size = T.label, step = 1.75, cw = size * 0.6021, columns = Math.max(8, Math.floor((this.w - 1.4) / cw)), all = wrapLines(f, columns), h = rows * step + 0.8, x = this.x + 0.7;
    let at = all.length - 1; while (at > 0 && all[at].start > f.caret) at--; const k = '^' + id, top = this.state[k] = clamp(this.state[k] || 0, Math.max(0, on ? at - rows + 1 : 0), Math.max(0, on ? Math.min(at, all.length - 1) : all.length - rows));
    this.box(this.x, this.y, this.w, h, { r: 0.35, fill: C.field, line: on ? C.teal : C.edge, lw: on ? 0.11 : 0.07 }); if (!f.value) this.put(o.placeholder || '', x, this.y + 0.4 + step / 2, { size, color: C.muted, w: this.w - 1.4 });
    for (let i = top; i < Math.min(all.length, top + rows); i++) { const y = this.y + 0.4 + (i - top + 0.5) * step; this.put(all[i].text, x, y, { size, mono: true, color: o.off ? C.off : C.text }); if (on && i === at) this.box(x + (f.caret - all[i].start) * cw - 0.05, y - 0.8, 0.1, 1.6, { r: 0, fill: C.teal }); }
    if (all.length > rows) this.put(`${top + 1}–${Math.min(all.length, top + rows)} / ${all.length}`, this.x + this.w - 0.5, this.y + h - 0.8, { size: T.small, color: C.muted, align: 'right' });
    if (this.host.columns) this.host.columns.set(id, columns); this.zone(id, this.x, this.y, this.w, h, { off: o.off, do: e => ({ focus: id, line: top + Math.floor((e.y * h - 0.4) / step), column: Math.round((e.x * this.w - 0.7) / cw), columns }) }); this.y += h + GAP; return this;
  }

  // ----- grids -----
  /** Colour squares, `across` in a row. pick(colour) */
  swatches(id, colors, current, pick, { across = 8 } = {}) {
    const C = this.C, s = this.w / across, h = Math.min(3.1, Math.max(3, s)); colors.forEach((c, i) => { const x = this.x + (i % across) * s, y = this.y + Math.floor(i / across) * h, on = String(c).toLowerCase() === String(current).toLowerCase(); this.box(x + (s - 2.3) / 2, y + (h - 2.3) / 2, 2.3, 2.3, { r: 0.35, fill: c, line: on ? C.text : C.edge, lw: on ? 0.16 : 0.07 }); if (on) this.glyph('Check', x + s / 2, y + h / 2, 1.6, inkOn(c)); this.zone(`${id}/${c}`, x, y, s, h, { do: () => pick(c), tip: c }); });
    this.y += Math.ceil(colors.length / across) * h + GAP; return this;
  }
  /** Icons by name, the first one is "No icon". pick(name | null) */
  icons(id, names, current, pick, { across = Math.floor(this.w / 3.3), color = null } = {}) {
    const C = this.C, s = this.w / across; [null, ...names].forEach((n, i) => { const x = this.x + (i % across) * s, y = this.y + Math.floor(i / across) * s, on = n === (current ?? null); if (on) this.box(x + 0.15, y + 0.15, s - 0.3, s - 0.3, { r: 0.35, fill: color || C.tealFill }); if (n) this.glyph(n, x + s / 2, y + s / 2, 1.9, on ? inkOn(color || C.tealFill) : C.text); else this.put('None', x + s / 2, y + s / 2, { size: T.small, align: 'center', color: on ? '#ffffff' : C.muted, w: s }); this.zone(`${id}/${n || 'none'}`, x, y, s, s, { do: () => pick(n), tip: n || 'No icon' }); });
    this.y += Math.ceil((names.length + 1) / across) * s + GAP; return this;
  }
  /** Large tiles with an icon, a name and a line of text: the landing card, starter scenes, layouts. */
  tiles(list, { across = 2, h = 5.2 } = {}) {
    const C = this.C, w = (this.w - GAP * (across - 1)) / across; list.forEach((t, i) => {
      const x = this.x + (i % across) * (w + GAP), y = this.y + Math.floor(i / across) * (h + GAP), ink = t.off ? C.off : t.on ? C.teal : C.text; this.box(x, y, w, h, { r: 0.45, fill: t.on ? C.tealSoft : C.raised, line: t.on ? C.teal : null }); if (t.icon) this.glyph(t.icon, x + 1.9, y + h / 2, 2, ink);
      const tx = x + (t.icon ? 3.6 : 0.9), tw = w - (tx - x) - 0.6, sub = t.sub ? wrap(t.sub, tw * U, px(T.small), 400, Math.max(1, Math.floor((h - 2.6) / 1.45))).lines : [], top = y + (h - 1.8 - sub.length * 1.45) / 2; this.put(t.label, tx, top + 0.9, { size: T.body * Math.max(0.85, Math.min(1, tw / (measure(t.label, px(T.body), 500) / U + 0.05))), weight: 500, color: ink, w: tw }); /* a little smaller before it is cut */ sub.forEach((s, k) => this.put(s, tx, top + 2.4 + k * 1.45, { size: T.small, color: C.muted, w: tw + 0.1 })); this.zone(t.id, x, y, w, h, { ...t, shape: 0.45 });
    }); this.y += Math.ceil(list.length / across) * (h + GAP); return this;
  }

  // ----- tables -----
  /**
   * columns = [{ key, label }], rows = [{ id, cells: { [key]: value } }]. Sorting, pages of `per` and the page of columns are
   * kept in the panel's state. q keeps the rows that hold it in any cell. press(row, e): e.count is 2 for a double press.
   */
  table(id, { columns, rows, q = '', per = 10, press, text = v => v == null ? '' : String(v), width = 9.2, first = 1, menu }) {
    const C = this.C, s = this.state[id] ||= { col: null, dir: 1, page: 0, from: 0 }, low = q.trim().toLowerCase(); let list = low ? rows.filter(r => columns.some(c => text(r.cells[c.key]).toLowerCase().includes(low))) : rows;
    if (s.col !== null) list = [...list].sort((a, b) => { const x = text(a.cells[s.col]), y = text(b.cells[s.col]), p = Number(x), r = Number(y); return s.dir * (x.trim() && y.trim() && !Number.isNaN(p) && !Number.isNaN(r) ? p - r : x.localeCompare(y)) || a.id.localeCompare(b.id); });
    const pages = Math.max(1, Math.ceil(list.length / per)); s.page = clamp(s.page, 0, pages - 1); const fixed = columns.slice(0, first), rest = columns.slice(first), fits = Math.max(1, Math.floor(this.w / width) - fixed.length); s.from = clamp(s.from, 0, Math.max(0, rest.length - fits));
    const shown = [...fixed, ...rest.slice(s.from, s.from + fits)], w = this.w / shown.length, y0 = this.y, visible = list.slice(s.page * per, s.page * per + per), h = 3, high = h * (visible.length + 1);
    this.box(this.x, y0, this.w, high, { r: 0.35, line: C.edge }); this.box(this.x, y0, this.w, h, { r: 0.35, fill: C.raised });
    shown.forEach((c, i) => { const x = this.x + i * w, on = s.col === c.key; this.put(c.label, x + 0.6, y0 + h / 2, { size: T.small, weight: 600, w: w - (on ? 2.2 : 0.8) }); if (on) this.glyph('MenuDown', x + w - 1, y0 + h / 2, 1.8, C.teal, false); if (on && s.dir > 0) { this.ops.pop(); this.glyph('SortAscending', x + w - 1, y0 + h / 2, 1.2, C.teal); } else if (on) { this.ops.pop(); this.glyph('SortDescending', x + w - 1, y0 + h / 2, 1.2, C.teal); } this.zone(`${id}/col/${c.key}`, x, y0, w, h, { do: () => { if (s.col === c.key) s.dir = -s.dir; else { s.col = c.key; s.dir = 1; } }, tip: 'Sort by ' + c.label }); });
    visible.forEach((r, n) => { const y = y0 + h * (n + 1); if (n) this.box(this.x, y, this.w, 0.04, { r: 0, fill: C.line }); shown.forEach((c, i) => this.put(text(r.cells[c.key]), this.x + i * w + 0.6, y + h / 2, { size: T.label, w: w - 0.9 })); this.zone(`${id}/row/${r.id}`, this.x, y, this.w, h, { do: press ? e => press(r, e) : null, menu: menu ? () => menu(r) : null }); });
    this.y += high + 0.3; const side = by => { s.from = clamp(s.from + by * fits, 0, Math.max(0, rest.length - fits)); }; this.sideways.push({ y: px(y0), h: px(high), rank: 2, do: side });
    if (!list.length) this.empty(low ? 'No match' : 'No rows');
    if (pages > 1 || rest.length > fits) {
      const y = this.y, put = (k, icon, label, x, off, act) => this.iconKey({ id: `${id}/${k}`, icon, flip: k.endsWith('<'), off: off ? label : null, tip: label, do: act }, x, y, 3); if (rest.length > fits) { put('col<', 'ChevronRight', 'Previous columns', this.x, !s.from, () => side(-1)); this.put(`columns ${s.from + 1}–${s.from + fits} / ${rest.length}`, this.x + 3.1, y + 1.5, { size: T.small, color: C.muted, w: 9 }); put('col>', 'ChevronRight', 'Next columns', this.x + 11.6, s.from + fits >= rest.length, () => side(1)); }
      if (pages > 1) { const x = this.x + this.w; put('<', 'ChevronRight', 'Previous page', x - 9.6, !s.page, () => { s.page--; }); this.put(`${s.page + 1} / ${pages}`, x - 4.8, y + 1.5, { size: T.small, color: C.muted, align: 'center', w: 3.4 }); put('>', 'ChevronRight', 'Next page', x - 3, s.page >= pages - 1, () => { s.page++; }); } this.y += 3.2;
    }
    return this.gap(0.4);
  }
  /** ‹ 2 / 7 › for lists that main pages. pick(page), counted from 0. */
  pager(id, page, pages, pick) { if (pages < 2) return this; const mid = this.x + this.w / 2, y = this.y; this.iconKey({ id: id + '/<', icon: 'ChevronRight', flip: true, off: page <= 0 ? 'First page' : null, tip: 'Previous page', do: () => pick(page - 1) }, mid - 6, y, 3); this.put(`${page + 1} / ${pages}`, mid, y + 1.5, { size: T.label, align: 'center', color: this.C.muted }); this.iconKey({ id: id + '/>', icon: 'ChevronRight', off: page >= pages - 1 ? 'Last page' : null, tip: 'Next page', do: () => pick(page + 1) }, mid + 3, y, 3); this.y += 3.3; return this; }

  // ----- menus and keys -----
  /** Rows of menus.js. hook(item) = { do, on } says what a press does; without it the item's own run or do. */
  menu(items, hook = null) {
    const C = this.C; for (const it of items) {
      if (it.type === 'sep') { this.line(); continue; } if (it.type === 'header') { this.put(it.label, this.x + 0.5, this.y + 1.1, { size: T.small, color: C.muted, weight: 500, w: this.w - 1 }); this.y += 2.1; continue; }
      const more = hook?.(it) || {}, off = offOf(it), y = this.y, h = 3.1, mid = y + h / 2, on = more.on || it.on, ink = off ? C.off : C.text; let x = this.x + 0.6, right = this.x + this.w - 0.6; if (on) this.box(this.x, y + 0.05, this.w, h - 0.1, { r: 0.3, fill: C.tealSoft });
      if (it.sub) { this.glyph('ChevronRight', right - 0.5, mid, 1.6, off ? C.off : C.muted); right -= 1.7; } const keys = !it.sub && it.run && !off && this.host.shortcut?.(it.run.cmd); if (keys) right -= this.put(keys, right, mid, { size: T.small, color: C.muted, align: 'right', w: 9 }) + 0.6;
      if (it.right != null && it.right !== '') right -= this.put(String(it.right), right, mid, { size: T.small, weight: 500, color: C.muted, align: 'right', w: 7 }) + 0.6; if (it.icon) this.glyph(it.icon, x + 0.9, mid, 1.7, ink); if (it.icon || items.some(q => q.icon)) x += 2.5;
      if (it.chip) this.chip(it.label, x, mid - 0.875, { color: this.host.chipColor?.(it.chip) || C.raised, max: right - x }); else this.put(it.label, x, mid, { color: ink, w: right - x }); this.zone(it.id, this.x, y, this.w, h, { do: it.do || it.run, off, danger: it.danger, ...more, shape: 0.3 }); this.y += h;
    } return this;
  }
  /** Rows of keys from text.js keys(). h = height of a row, gap = space between two keys. */
  keyboard(rows, press, { gap = 0.4, pitch = this.w / 12, h = pitch, shift = false } = {}) {
    const C = this.C; rows.forEach((row, r) => { let x = this.x + (this.w - row.reduce((a, k) => a + k.w, 0) * pitch) / 2; for (const k of row) {
      const w = k.w * pitch - gap, y = this.y + r * h, special = k.act.t !== 'char' && k.act.t !== 'token', on = k.id === 'shift' && shift, ink = k.disabled ? C.off : on ? '#ffffff' : C.text; this.box(x + gap / 2, y + gap / 2, w, h - gap, { r: 0.45, fill: on || k.id === 'enter' ? C.tealFill : special ? C.bar : C.raised, line: special ? C.line : null });
      const color = k.id === 'enter' || (special && !k.disabled) ? '#ffffff' : ink; if (k.icon) this.glyph(k.icon, x + gap / 2 + w / 2, y + h / 2, 1.8, color); else this.put(k.label, x + gap / 2 + w / 2, y + h / 2, { size: [...k.label].length === 1 ? T.title : T.label, weight: 500, align: 'center', color, w: w - 0.3 }); this.zone(k.id, x, y, w + gap, h, { do: () => press(k), repeat: k.repeat, off: k.disabled ? 'Nothing copied' : null, shape: 0.45 }); x += k.w * pitch;
    } }); this.y += rows.length * h; return this;
  }
}
export function sameOps(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) { const p = a[i], q = b[i]; if (p.length !== q.length) return false; for (let j = 0; j < p.length; j++) if (p[j] !== q[j]) return false; }
  return true;
}
/** Lays a panel out without a canvas. For tests: { l, zones, texts, press(id, e), value }. */
export function dry(def, m, host = {}) {
  const h = bareHost({ state: def.state?.(host.args || {}) || {}, ...host }), size = typeof def.size === 'function' ? def.size(m) : def.size || [24, 40];
  const run = () => { const l = frame(def, h, m, size[0], size[1] === 'auto' ? def.max || 38 : size[1]); const all = [...l.zones, ...(l.body?.zones || [])]; return { l, zones: all, host: h, texts: [...l.ops, ...(l.body?.ops || [])].filter(o => o[0] === 't').map(o => o[3]), press(id, e = {}) { const z = all.find(q => q.id === id); if (!z) throw new Error(`no control "${id}". There are: ${all.map(q => q.id).join(', ')}`); if (z.off) return { refused: z.off }; return typeof z.do === 'function' ? z.do({ x: 0.5, y: 0.5, count: 1, repeated: 0, ...e }) : z.do; }, again: run }; };
  return run();
}
/** The card, the title bar and the panel's own layout. */
export function frame(def, host, m, w, h) {
  const C = host.C, bar = def.look === 'bar', l = new List(host, w, h, { pad: def.pad ?? (bar ? 0.4 : PAD) }); if (def.look !== 'none') l.box(0.06, 0.06, w - 0.12, h - 0.12, { r: 0.6, fill: bar ? BAR.bg : C.card, line: bar ? BAR.line : C.edge });
  const title = typeof def.title === 'function' ? def.title(m, host.args || {}) : def.title;
  if (title && def.slot !== 'dialog' || def.grab) l.box(w / 2 - 2.6, 0.42, 5.2, 0.42, { r: 0.21, fill: C.muted }); if (def.grab) l.y += 0.7; // the handle it is moved by
  if (title) {
    let x = l.x, right = w - 0.5; if (def.close !== false) { const first = host.inner === 'left', at = first ? 0.5 : right -= 3.1; l.iconKey({ id: 'close', icon: 'Close', color: C.muted, tip: 'Close', do: { close: true } }, at, 0.6); if (first) x = 3.9; } // at the corner that is nearer the middle of the view
    for (const a of [...(def.actions?.(m, host) || [])].filter(Boolean).reverse()) { right -= 3.1; l.iconKey(a, right, 0.6); } if (def.icon) { l.glyph(def.icon, x + 1, 2.15, 2, C.teal); x += 2.7; }
    l.put(String(title).toUpperCase(), x, 2.15, { size: T.head, weight: 500, w: right - x - 0.3 }); l.zone('title', x - 0.3, 0, right - x + 0.3, 4, { move: true }); l.y = 4.3;
  }
  def.layout(l, m); if (!l.body) l.need = l.y + l.foot + l.pad; if (bar && !def.passing) l.zone('bar', 0, 0, w, h, { move: true }); if (def.grab) l.zone('grab', 0, 0, w, h, { move: true, tip: 'Drag it to where you want it' }); return l;
}
