// In-world panels for the VR explorer: dock, inspector, filters, search, popovers, action ring, note.
//
// Every panel is a canvas texture on a gently curved sheet that faces the head. A panel is laid out as a
// display list, so a refresh that changes nothing uploads nothing. Long lists live on a second, taller
// canvas behind a window: scrolling moves a texture offset and repaints only when the window runs out.
// Text goes through fillText only, because names come from the database.
import * as THREE from 'three';

const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
const DEG = Math.PI / 180;
const U = 36;                       // texture pixels per degree of view
const T = { small: 1.12, body: 1.32, label: 1.18, head: 1.5, title: 1.75 }; // text sizes in degrees
const u = d => Math.round(d * U);

export const THEMES = {
  dark: { bg: '#1d1f24', card: '#2a2d34', raised: '#343842', text: '#e6e6e6', muted: '#a0a4ab', line: '#3b3f47', edge: '#4a4f59', bar: '#2c3136', field: '#1d1f24', teal: '#2dd4bf', tealFill: '#148f8a', tealSoft: '#1f4644', coral: '#e07a5f', coralText: '#f0957d', trueBg: '#1f4229', trueText: '#9fdcaa', falseBg: '#3a3d44', falseText: '#c2c5cb', off: '#828892' },
  light: { bg: '#f8f8f8', card: '#ffffff', raised: '#eef0f3', text: '#303030', muted: '#6a6a6a', line: '#e0e0e0', edge: '#c8c8c8', bar: '#2c3136', field: '#f8f8f8', teal: '#148f8a', tealFill: '#148f8a', tealSoft: '#dcf1ef', coral: '#e07a5f', coralText: '#b8492c', trueBg: '#e3f4e6', trueText: '#1b6b2a', falseBg: '#ececec', falseText: '#5f5f5f', off: '#8c8c8c' },
};
const CREAM = '#f3ead7';
const BAR = { bg: '#2c3136', text: '#ffffff', muted: '#b9bec6', off: '#747b84', line: '#454b52' };

// ---------- text -----------------------------------------------------------------------
const ruler = document.createElement('canvas').getContext('2d');
let widths = new Map();
function measure(s, size, weight) {
  const k = weight + '|' + size + '|' + s; let w = widths.get(k);
  if (w === undefined) { if (widths.size > 6000) widths = new Map(); ruler.font = `${weight} ${size}px ${FONT}`; w = ruler.measureText(s).width; widths.set(k, w); }
  return w;
}
const flat = (v, max = 4000) => String(v ?? '').slice(0, max).replace(/\s+/g, ' ').trim();
// ARNs and ids differ at the tail, so long text loses its middle.
function clip(s, max) {
  if (s.length <= max) return s;
  const head = Math.ceil((max - 1) * 0.55), tail = max - 1 - head;
  return s.slice(0, head) + '…' + (tail > 0 ? s.slice(-tail) : '');
}
function fit(text, width, size, weight = 400) {
  const s = flat(text, 600); if (measure(s, size, weight) <= width) return s;
  let lo = 1, hi = s.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (measure(clip(s, m), size, weight) <= width) lo = m; else hi = m - 1; }
  return clip(s, lo);
}
// Breaks after a space or a separator when one is near, otherwise inside the word: ids have no spaces.
function wrap(text, width, size, weight, maxLines) {
  let rest = flat(text); const lines = [];
  while (rest) {
    if (measure(rest.slice(0, 600), size, weight) <= width && rest.length <= 600) { lines.push(rest); break; }
    if (lines.length === maxLines - 1) { lines.push(fit(rest, width, size, weight)); return { lines, cut: true }; }
    let lo = 1, hi = Math.min(rest.length, 600);
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (measure(rest.slice(0, m), size, weight) <= width) lo = m; else hi = m - 1; }
    let at = lo; for (let i = lo; i > lo * 0.3; i--) if ((i > lo * 0.6 ? /[\s:/_.,\-]/ : /\s/).test(rest[i - 1])) { at = i; break; }
    lines.push(rest.slice(0, at).trimEnd()); rest = rest.slice(at).trimStart();
  }
  return { lines: lines.length ? lines : [''], cut: false };
}
const luma = c => { const n = parseInt(String(c).slice(1), 16); return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
const inkOn = c => luma(c) > 0.67 ? '#303030' : '#ffffff';
const tally = (n, all, word) => n < all ? `${n.toLocaleString('en-US')} of ${plural(all, word)}` : plural(all, word);
const plural = (n, one, many = one + 's') => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;

// ---------- property values: the same groups and rules as groupedProps in app.js ----------
const ID_KEYS = /^(id|name|arn|title|displayname|username|fullname|email|login|instanceid|keyname|accountid|account_id|caption|label)$/i;
const EXPOSE_KEYS = /exposed|public|anonymous|internet|admin|privilege|mfa|2fa|foreign|permission|policy|trust|open|cidr|range/i;
const TIME_KEYS = /firstseen|lastupdated|created|updated|_at$|date|time/i;
const META_KEYS = /_module_|_ont_/;
const TIME_NAME = /^(?:first_?seen|last_?seen|last_?updated)$/i, TIME_SUFFIX = /[a-z\d](?:At|Date|Time)$|time$|_(?:at|date)$/;
const DURATION_NAME = /(?:up|run|life|down|cpu|idle|retention|response|execution|wait|elapsed)_?time$/i;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const isEmpty = v => v === null || v === undefined || v === '' || (typeof v === 'object' && (Array.isArray(v) ? !v.length : !Object.keys(v).length));
const day = ms => new Date(ms).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function show(k, v) {
  if (Number.isInteger(v)) {
    if (v > 0 && (TIME_NAME.test(k) || TIME_SUFFIX.test(k)) && !DURATION_NAME.test(k)) { const d = String(v).length; if (d === 10) return day(v * 1000); if (d === 13) return day(v); }
    return v.toLocaleString();
  }
  if (typeof v === 'string') { if (ISO_TIME.test(v)) { const ms = Date.parse(v.replace(/(\.\d{3})\d+/, '$1')); if (Number.isFinite(ms)) return day(ms); } return v; }
  if (Array.isArray(v)) return v.map(x => x !== null && typeof x === 'object' ? JSON.stringify(x) : String(x)).join(', ');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
function groups(props) {
  const p = props || {}, keys = Object.keys(p), full = keys.filter(k => !isEmpty(p[k])), used = new Set();
  const take = re => full.filter(k => !used.has(k) && re.test(k)).sort().map(k => { used.add(k); return k; });
  const id = take(ID_KEYS), exposure = take(EXPOSE_KEYS), time = take(TIME_KEYS), meta = take(META_KEYS);
  return { id, exposure, time, meta, other: full.filter(k => !used.has(k)).sort(), empty: keys.length - full.length, count: full.length };
}

// ---------- display list ----------------------------------------------------------------
// One op is a flat array: [kind, top, bottom, ...arguments]. Two lists compare without any drawing.
class List {
  constructor() { this.ops = []; this.buttons = []; this.ids = new Map(); }
  rect(x, y, w, h, r, fill, stroke = null, lw = 2) { this.ops.push(['r', y - lw, y + h + lw, x, w, h, r, fill, stroke, lw]); }
  text(s, x, y, size, color, { weight = 400, align = 'left', width = 1e4 } = {}) { this.ops.push(['t', y - size, y + size * 0.4, fit(s, width, size, weight), x, y, size, color, weight, align]); }
  icon(name, cx, cy, size, color, flip = false) { this.ops.push(['i', cy - size, cy + size, name, cx, cy, size, color, flip]); }
  medal(cx, cy, r, st) { this.ops.push(['m', cy - r - 6, cy + r + 6, cx, cy, r, st.color || '#7f7f7f', st.icon || null, st.letter || '?']); }
  button(id, x, y, w, h, act, r = 14) {
    const n = (this.ids.get(id) || 0) + 1; this.ids.set(id, n);
    this.buttons.push({ id: n > 1 ? `${id}#${n}` : id, x, y, w, h, r, act });
  }
}
function sameOps(a, b) {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) { const p = a[i], q = b[i]; if (p.length !== q.length) return false; for (let j = 0; j < p.length; j++) if (p[j] !== q[j]) return false; }
  return true;
}
const paths = new Map();
function drawIcon(g, icons, name, cx, cy, size, color, flip) {
  const d = icons?.[name]; if (!d) return false;
  let p = paths.get(name); if (!p) paths.set(name, p = new Path2D(d));
  g.save(); g.translate(cx, cy); g.scale(size / 24 * (flip ? -1 : 1), size / 24); g.translate(-12, -12); g.fillStyle = color; g.fill(p); g.restore();
  return true;
}
function drawOps(g, ops, icons, y0, y1) {
  g.textBaseline = 'alphabetic';
  for (const o of ops) {
    if (o[2] < y0 || o[1] > y1) continue;
    if (o[0] === 'r') {
      const [, top, , x, w, h, r, fill, stroke, lw] = o, y = top + lw;
      g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
      if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
    } else if (o[0] === 't') { g.font = `${o[8]} ${o[6]}px ${FONT}`; g.fillStyle = o[7]; g.textAlign = o[9]; g.fillText(o[3], o[4], o[5]);
    } else if (o[0] === 'i') drawIcon(g, icons, o[3], o[4], o[5], o[6], o[7], o[8]);
    else { // the 2D node: category disc, cream rim, white glyph
      const [, , , cx, cy, r, color, icon, letter] = o;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = CREAM; g.fill();
      g.beginPath(); g.arc(cx, cy, r * 0.91, 0, 7); g.fillStyle = color; g.fill();
      if (!drawIcon(g, icons, icon, cx, cy, r * 1.15, inkOn(color), false)) {
        g.font = `600 ${Math.round(r * 1.05)}px ${FONT}`; g.fillStyle = inkOn(color); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(letter, cx, cy + r * 0.07); g.textBaseline = 'alphabetic';
      }
    }
  }
}

// ---------- geometry --------------------------------------------------------------------
// A sheet bent around the head: every column of the panel is at the same distance.
function sheet(w, h, R, cx, cy, lift) {
  const n = Math.max(1, Math.ceil(w / R / (2.5 * DEG))), geo = new THREE.PlaneGeometry(w, h, n, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = (p.getX(i) + cx) / R; p.setXYZ(i, Math.sin(a) * (R - lift), p.getY(i) + cy, R - Math.cos(a) * (R - lift)); }
  geo.computeBoundingSphere(); return geo;
}
const basic = o => new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, ...o });
class Surface {
  constructor(w, h) {
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h; this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.generateMipmaps = true;
  }
}
const GLOW_V = `uniform vec4 rect; uniform float R; varying vec2 p;
void main() { p = position.xy * (rect.zw + 0.008); vec2 q = rect.xy + p; float a = q.x / R;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * (R - 0.005), q.y, R - cos(a) * (R - 0.005), 1.0); }`;
const GLOW_F = `uniform vec4 rect; uniform float round_; uniform float fill; uniform vec3 color; varying vec2 p;
void main() { vec2 d = abs(p) - rect.zw * 0.5 + round_; float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round_;
  float e = max(fwidth(s), 0.0002); float body = 1.0 - smoothstep(-e, e, s); float rim = 1.0 - smoothstep(0.0012, 0.0012 + e, abs(s));
  float a = max(body * fill, rim); if (a < 0.01) discard; gl_FragColor = vec4(color, a);
  #include <colorspace_fragment>
}`;

class Panel {
  // az, el in degrees and dist in metres place the panel around the head. layout(list, body, panel) fills it.
  constructor(ui, name, { az = 0, el = 0, dist = 1.1, screen = null, eyes = null, layout }) {
    this.ui = ui; this.name = name; this.dist = dist; this.R = dist; this.m = dist * DEG / U; this.layout = layout;
    this.want = false; this.stale = false; this.pw = this.ph = 0; this.list = new List(); this.painted = null; this.body = null; this.age = 1; this.uploads = 0;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), basic({ transparent: true, alphaTest: 0.01 }));
    this.mesh.name = 'ui-' + name; this.mesh.renderOrder = 5; this.mesh.visible = false; this.mesh.userData.panel = this;
    this.spots = { head: { az, el, fit: 1, turn: 1 }, screen: { az: az * 0.86, el: el * 0.83, fit: 0.82, turn: 0.3, ...screen }, eyes: { az, el, fit: 1, turn: 1, ...eyes } }; this.fit = 1; this.stand('head');
    // Hover is its own sheet, so pointing at a button never uploads a texture.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 1), new THREE.ShaderMaterial({ vertexShader: GLOW_V, fragmentShader: GLOW_F, transparent: true, depthWrite: false,
      uniforms: { rect: { value: new THREE.Vector4() }, R: { value: this.R }, round_: { value: 0 }, fill: { value: 0.16 }, color: { value: new THREE.Color() } } }));
    this.glow.frustumCulled = false; this.glow.renderOrder = 8; this.glow.visible = false; this.glow.raycast = () => {}; this.mesh.add(this.glow);
  }
  // Around the head for a headset. A screen shows one flat, narrower picture of that, where a panel turned to the
  // viewer looks skewed: there the panels are smaller, closer to the middle, and nearly parallel to the screen.
  // 'eyes' is the emulator's picture for both eyes, which is narrower than a headset and has no head to turn quickly.
  stand(mode) {
    const s = this.spots[mode], a = s.az * DEG, e = s.el * DEG, k = s.turn; this.fit = s.fit; this.mesh.scale.setScalar(this.fit);
    this.mesh.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(this.dist); this.mesh.rotation.set(e, -a * k, 0, 'YXZ');
  }
  get visible() { return this.want; }
  set visible(v) { if (!!v === this.want) return; this.want = !!v; if (!v) { this.mesh.visible = false; this.glow.visible = false; } else this.stale = true; }
  size(w, h) {
    if (w === this.pw && h === this.ph) return;
    this.pw = w; this.ph = h; this.w = w * this.m; this.h = h * this.m; this.surface?.tex.dispose(); this.surface = new Surface(w, h); this.painted = null;
    this.mesh.geometry.dispose(); this.mesh.geometry = this.shape ? this.shape() : sheet(this.w, this.h, this.R, 0, 0, 0);
    this.mesh.material.map = this.surface.tex; this.mesh.material.needsUpdate = true;
  }
  // The scrolling window: x, y, w, h in panel pixels. key names what is shown, so a new subject starts at the top.
  window(x, y, w, h, key) {
    const b = this.body || (this.body = { scroll: 0, top: 0, key: null, painted: null, list: null });
    if (b.x !== x || b.y !== y || b.w !== w || b.h !== h) {
      Object.assign(b, { x, y, w, h, H: h * 2, painted: null }); b.surface?.tex.dispose(); b.surface = new Surface(w, b.H);
      const cx = (x + w / 2 - this.pw / 2) * this.m, cy = (this.ph / 2 - y - h / 2) * this.m, geo = sheet(w * this.m, h * this.m, this.R, cx, cy, 0.002);
      if (!b.mesh) {
        b.mesh = new THREE.Mesh(geo, basic({ transparent: true })); // transparent only so that it is drawn after the labels of the graph
        b.mesh.renderOrder = 6; b.mesh.raycast = () => {}; b.mesh.visible = false; this.mesh.add(b.mesh);
        b.thumb = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ transparent: true })); b.thumb.renderOrder = 7; b.thumb.raycast = () => {}; this.mesh.add(b.thumb);
      } else { b.mesh.geometry.dispose(); b.mesh.geometry = geo; }
      b.surface.tex.repeat.set(1, h / b.H); b.mesh.material.map = b.surface.tex; b.mesh.material.needsUpdate = true;
    }
    if (b.key !== key) { b.key = key; b.scroll = 0; b.painted = null; }
    b.used = true; b.list = new List(); b.height = 0; return b;
  }
  relayout() {
    if (!this.want) return;
    this.list = new List(); if (this.body) this.body.used = false; this.layout(this.list, this);
    const b = this.body; if (b) { if (!b.used) b.mesh.visible = b.thumb.visible = false; b.scroll = Math.max(0, Math.min(b.scroll, this.range)); }
    this.stale = !sameOps(this.painted, this.list.ops) || (b?.used && !sameOps(b.painted, b.list.ops)) || !this.mesh.visible;
  }
  paint() {
    const { g, tex } = this.surface; this.stale = false;
    if (!sameOps(this.painted, this.list.ops)) { g.clearRect(0, 0, this.pw, this.ph); drawOps(g, this.list.ops, this.ui.icons, -1e9, 1e9); tex.needsUpdate = true; this.painted = this.list.ops; this.uploads++; this.glow.visible = false; }
    if (this.body?.used) { if (!sameOps(this.body.painted, this.body.list.ops)) this.paintBody(); this.slide(); this.body.mesh.visible = true; }
    if (!this.mesh.visible) { this.mesh.visible = true; this.age = 0; }
  }
  paintBody() {
    const b = this.body, g = b.surface.g; b.top = Math.max(0, Math.round(Math.min(b.scroll - (b.H - b.h) / 2, b.height - b.H)));
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = this.ui.C.card; g.fillRect(0, 0, b.w, b.H); g.translate(0, -b.top);
    drawOps(g, b.list.ops, this.ui.icons, b.top, b.top + b.H); g.setTransform(1, 0, 0, 1, 0, 0);
    b.surface.tex.needsUpdate = true; b.painted = b.list.ops; this.uploads++;
  }
  slide() {
    const b = this.body, range = this.range;
    if (b.scroll < b.top || b.scroll + b.h > b.top + b.H + 0.5) this.paintBody();
    b.surface.tex.offset.y = 1 - (b.scroll - b.top + b.h) / b.H;
    b.thumb.visible = range > 0; if (!range) return;
    const track = b.h, len = Math.max(u(2), track * b.h / b.height), y = b.y + (track - len) * (b.scroll / range);
    this.at(b.x + b.w + u(0.45), y + len / 2, 0.003, b.thumb.position); b.thumb.rotation.y = -b.thumb.position.x / this.R;
    b.thumb.scale.set(u(0.32) * this.m, len * this.m, 1); b.thumb.material.color.set(this.ui.C.muted);
  }
  get range() { const b = this.body; return b?.used ? Math.max(0, b.height - b.h) : 0; }
  get canScroll() { return this.want && this.range > 0; }
  // dy in metres along the panel. Positive shows what is further down. Returns true if it moved.
  scroll(dy) {
    if (!this.canScroll) return false; const b = this.body, was = b.scroll;
    b.scroll = Math.max(0, Math.min(this.range, b.scroll + dy / this.m)); if (b.scroll === was) return false;
    if (!this.stale && this.mesh.visible) this.slide(); return true;
  }
  at(px, py, lift = 0, out = new THREE.Vector3()) { // panel pixels to mesh-local metres
    const a = (px - this.pw / 2) * this.m / this.R; return out.set(Math.sin(a) * (this.R - lift), (this.ph / 2 - py) * this.m, this.R - Math.cos(a) * (this.R - lift));
  }
  place(b) { // a body button in panel pixels, cut to the window, or null when scrolled away
    const w = this.body, y0 = b.y + w.y - w.scroll, a = Math.max(y0, w.y), z = Math.min(y0 + b.h, w.y + w.h);
    return z - a < Math.min(b.h, u(1)) ? null : { ...b, x: b.x + w.x, y: a, h: z - a };
  }
  get buttons() { return this.body?.used ? this.list.buttons.concat(this.body.list.buttons.map(b => this.place(b)).filter(Boolean)) : this.list.buttons; }
  hit(uv) {
    if (!uv) return null; const x = uv.x * this.pw, y = (1 - uv.y) * this.ph, on = b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const w = this.body;
    if (w?.used && x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h) { const bx = x - w.x, by = y - w.y + w.scroll, b = w.list.buttons.find(k => bx >= k.x && bx <= k.x + k.w && by >= k.y && by <= k.y + k.h); return b ? this.place(b) : null; }
    return this.list.buttons.find(on) || null;
  }
  highlight(b, pressed = false) {
    this.glow.visible = !!b && this.mesh.visible; this.onHover?.(b); if (!this.glow.visible) return; const q = this.glow.material.uniforms, m = this.m;
    q.rect.value.set((b.x + b.w / 2 - this.pw / 2) * m, (this.ph / 2 - b.y - b.h / 2) * m, b.w * m, b.h * m);
    q.round_.value = Math.min(b.r ?? 14, b.w / 2, b.h / 2) * m; q.fill.value = pressed ? 0.36 : 0.16; q.color.value.set(this.ui.C.teal);
  }
}

// ---------- the panels --------------------------------------------------------------------
const LAYOUTS = {
  force: ['Force', 'Linked nodes meet', 'GraphOutline'], families: ['Families', 'Family clusters', 'ChartBubble'],
  radial: ['Radial', 'Shells by hops', 'CrosshairsGps'], layers: ['Layers', 'Family floors', 'SitemapOutline'], sphere: ['Sphere', 'One shell', 'CircleMultipleOutline'],
};
const KEYS = ['1234567890', 'qwertyuiop', 'asdfghjkl-', 'zxcvbnm._@'];

export function createUi({ rig, actions, icons, theme = 'dark' }) {
  const ui = { icons: icons || {}, C: THEMES[theme] || THEMES.dark, theme };
  const group = new THREE.Group(); group.name = 'ui'; rig.add(group);
  let M = null, note = '', noteLeft = 0;
  const more = new Set(); // long values the wearer opened, as "node or edge id | key"
  const act = (name, ...a) => () => actions[name]?.(...a);
  const styleOf = n => { const s = M.style?.(n) || {}; return { color: s.color || '#7f7f7f', icon: s.icon && ui.icons[s.icon] ? s.icon : null, letter: s.letter || (n?.category || '?')[0].toUpperCase() }; };
  const nameOf = n => flat(n ? M.caption?.(n) || n.category || n.id : '?', 600);
  const isPinned = i => !!(M.pinned?.has ? M.pinned.has(i) : M.pinned?.[i]);
  const deg = (a, b) => [u(a), u(b)];

  const card = (l, p) => l.rect(2, 2, p.pw - 4, p.ph - 4, u(0.8), ui.C.card, ui.C.edge, 3);
  // Icon over a short label. tone: null, 'teal' (on) or 'coral' (focus on, as in the 2D bar).
  function tile(l, id, x, y, w, h, icon, label, fn, { tone = null, off = false, bar = false, badge = 0, flip = false } = {}) {
    const C = ui.C, ink = tone ? '#ffffff' : off ? (bar ? BAR.off : C.off) : bar ? BAR.text : C.text, r = u(0.5);
    if (tone) l.rect(x, y, w, h, r, tone === 'coral' ? C.coral : C.tealFill); else if (!bar) l.rect(x, y, w, h, r, C.raised);
    l.icon(icon, badge ? x + u(1.35) : x + w / 2, y + h * 0.36, u(2), ink, flip); l.text(label, x + w / 2, y + h - u(0.75), u(T.small), ink, { weight: 500, align: 'center', width: w - 8 });
    if (badge) {
      const s = badge > 999 ? Math.floor(badge / 1000) + 'k' : String(badge), bw = Math.max(u(1.5), measure(s, u(T.small), 600) + u(0.5)), bx = x + w - bw - 5;
      l.rect(bx, y + 5, bw, u(1.5), u(0.75), off ? C.off : C.coral); l.text(s, bx + bw / 2, y + 5 + u(1.15), u(T.small), '#ffffff', { weight: 600, align: 'center' });
    }
    if (!off) l.button(id, x, y, w, h, fn, r);
  }
  function iconButton(l, id, x, y, s, icon, fn, color = ui.C.text) { l.icon(icon, x + s / 2, y + s / 2, u(1.9), color); l.button(id, x, y, s, s, fn, s / 2); }
  // Chips in one row. What does not fit is counted.
  function chips(l, items, x, y, width) {
    const size = u(T.small), h = u(1.9); let at = x;
    items.forEach((c, i) => {
      if (at < 0) return; const left = items.length - i - 1, spare = left ? u(2.6) : 0, ic = c.icon ? u(1.7) : 0;
      let w = measure(c.text, size, 500) + ic + u(0.9), text = c.text;
      if (at + w + spare > x + width) { if (i) { l.text('+' + (left + 1), at + u(0.2), y + u(1.35), size, ui.C.muted, { weight: 500 }); at = -1; return; } w = width - spare; text = fit(c.text, w - ic - u(0.9), size, 500); }
      l.rect(at, y, w, h, u(0.25), c.fill, c.stroke || null); if (ic) l.icon(c.icon, at + u(1.2), y + h / 2, u(1.4), c.ink);
      l.text(text, at + u(0.45) + ic, y + u(1.35), size, c.ink, { weight: 500 }); at += w + u(0.4);
    });
  }
  const heading = (l, title, y, w, count = null) => {
    l.text(title, 0, y + u(1.7), u(T.head), ui.C.text, { weight: 600, width: w - u(5) });
    if (count !== null) l.text(count, w - u(0.4), y + u(1.7), u(T.small), ui.C.muted, { weight: 500, align: 'right' });
    return y + u(2.5);
  };
  // Key above value, as in the 2D inspector. A long value opens and closes on a press.
  function property(l, owner, k, v, y, w) {
    const C = ui.C, size = u(T.body), key = owner + '|' + k, open = more.has(key);
    l.text(k, 0, y + u(1.15), u(T.small), C.muted, { width: w });
    if (typeof v === 'boolean') {
      const s = String(v), pw = measure(s, u(T.label), 500) + u(1.2); l.rect(0, y + u(1.6), pw, u(1.9), u(0.95), v ? C.trueBg : C.falseBg); l.text(s, pw / 2, y + u(2.95), u(T.label), v ? C.trueText : C.falseText, { weight: 500, align: 'center' });
      return y + u(4.2);
    }
    const { lines, cut } = wrap(show(k, v), w - u(0.4), size, 400, open ? 24 : 3);
    lines.forEach((s, i) => l.text(s, 0, y + u(2.75) + i * u(1.7), size, C.text));
    let h = u(1.5) + lines.length * u(1.7) + u(0.9);
    if (cut || open) { l.text(open ? 'Show less' : 'Show more', 0, y + h + u(0.55), u(T.small), C.teal, { weight: 500 }); h += u(1.4); l.button('prop:' + k, 0, y, w, h - u(0.2), () => { if (!more.delete(key)) more.add(key); inspector.relayout(); }); }
    return y + h;
  }
  const rule = (l, y, w) => l.rect(0, y, w, 2, 0, ui.C.line, null, 0);

  // ----- dock -----
  const dock = new Panel(ui, 'dock', { el: -34, dist: 1.0, screen: { el: -30.5 }, layout(l, p) {
    const bw = u(5.4), gap = u(0.3), pad = u(0.9), sep = u(1.1), busy = !!M.busy, all = M.nodes?.length || 0, seen = M.shownNodes ?? all, off = [M.families, M.categories, M.types].some(k => k?.some(x => x.on === false));
    const row = [
      ['scenes', 'MapOutline', 'Scenes', act('popover', M.popover === 'scenes' ? null : 'scenes'), { tone: M.popover === 'scenes' ? 'teal' : null, off: busy }],
      ['search', 'Magnify', 'Search', act('openSearch', !M.search?.open), { tone: M.search?.open ? 'teal' : null }],
      ['layouts', 'GraphOutline', 'Layouts', act('popover', M.popover === 'layouts' ? null : 'layouts'), { tone: M.popover === 'layouts' ? 'teal' : null, off: busy }],
      ['filters', 'FilterVariant', 'Filters', act('filters', !M.filtersOpen), { tone: M.filtersOpen ? 'teal' : null, badge: all - seen || (off ? '!' : 0) }], null,
      ['focus', 'ArrowCollapseAll', 'Focus', act('focus'), { tone: M.focusOn ? 'coral' : null, off: !M.focusOn && !(M.selectedNode >= 0) }],
      M.routeOn ? ['endpath', 'VectorPolyline', 'End path', act('endPath'), { tone: 'teal' }] : false,
      ['undo', 'Refresh', 'Undo', act('undo'), { off: busy || !M.canUndo, flip: true }],
      ['reset', 'Home', 'Reset', act('reset')],
      ['theme', 'ThemeLightDark', ui.theme === 'dark' ? 'Light' : 'Dark', act('theme')], null,
      M.exit ? ['exit', M.exit.icon, M.exit.label, act('exit')] : ['exit', 'Close', 'Exit VR', act('exit')], // on a flat screen this button enters VR or goes back to the 2D page
    ].filter(b => b !== false);
    const n = row.filter(Boolean).length; p.size(pad * 2 + n * bw + (n - 1) * gap + 2 * sep, u(8.7));
    l.rect(2, 2, p.pw - 4, p.ph - 4, u(0.9), ui.C.bar, BAR.line, 3);
    const scene = (M.scenes || []).find(s => s.id === M.scene), layoutId = typeof M.layout === 'string' ? M.layout : M.layout?.id;
    const line = [scene?.label, tally(seen, all, 'node'), tally(M.shownLinks ?? M.allLinks, M.allLinks || 0, 'relationship'), LAYOUTS[layoutId] ? LAYOUTS[layoutId][0] + ' layout' : null].filter(Boolean).join('   ·   ');
    l.text(line, p.pw / 2, u(1.65), u(T.small), BAR.muted, { align: 'center', weight: 500, width: p.pw - 2 * pad });
    let x = pad; for (const b of row) { if (!b) { l.rect(x + sep / 2 - gap / 2 - 1, u(2.9), 2, u(4.6), 0, BAR.line, null, 0); x += sep; continue; } tile(l, b[0], x, u(2.35), bw, u(5.6), b[1], b[2], b[3], { bar: true, ...b[4] }); x += bw + gap; }
  } });

  // ----- inspector -----
  const IW = 31, IH = 41, PAD = 1.2;
  function neighbours(i) {
    const id = M.nodes[i].id, by = new Map(); let count = 0;
    (M.links || []).forEach((k, li) => { if (k.a !== i && k.b !== i) return; const other = k.a === i ? k.b : k.a;
      for (const e of k.edges) { count++; const t = e.type || 'RELATED'; if (!by.has(t)) by.set(t, { type: t, coral: k.coral && k.edges.length === 1, color: k.color, rows: [] }); by.get(t).rows.push({ li, other, e, out: e.source === id }); } });
    const types = new Map((M.types || []).map(t => [t.name, t]));
    const list = [...by.values()].sort((a, b) => b.rows.length - a.rows.length || a.type.localeCompare(b.type));
    for (const g of list) { for (const q of g.rows) { q.kind = M.nodes[q.other]?.category || ''; q.name = nameOf(M.nodes[q.other]); } g.rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, undefined, { numeric: true })); }
    list.forEach(g => { g.coral = types.has(g.type) ? !!types.get(g.type).coral : g.coral; });
    return { list, count };
  }
  function corner(l, p) { // close, and back along the walk when main offers it
    const s = u(3), x = p.pw - u(0.6) - s; iconButton(l, 'close', x, u(0.6), s, 'Close', actions.deselect ? act('deselect') : act('selectNode', -1), ui.C.muted);
    const n = Array.isArray(M.history) ? M.history.length : Number(M.history) || 0; if (!actions.back || !n) return x;
    iconButton(l, 'back', x - s, u(0.6), s, 'ArrowLeft', act('back'), ui.C.muted); return x - s;
  }
  function inspectNode(l, p, i) {
    const C = ui.C, n = M.nodes[i], st = styleOf(n), pad = u(PAD), w = p.pw - 2 * pad, hidden = M.hiddenCount?.(i) || 0, busy = !!M.busy, rel = neighbours(i), g = groups(n.props), relTab = /^rel/i.test(M.tab || '');
    const right = corner(l, p), r = u(2.5); l.medal(pad + r, u(1.1) + r, r, st);
    const tx = pad + 2 * r + u(1), name = wrap(nameOf(n), right - tx - u(0.3), u(T.title), 600, 2).lines;
    name.forEach((s, k) => l.text(s, tx, u(name.length > 1 ? 2.9 : 3.3) + k * u(2.15), u(T.title), C.text, { weight: 600 }));
    if (name.length < 2) l.text(plural(rel.count, 'relationship') + (hidden ? `, ${hidden.toLocaleString()} hidden` : ''), tx, u(5.2), u(T.small), C.muted);
    const others = (n.labels || []).filter(x => x !== n.category);
    chips(l, [{ text: n.category || 'Node', icon: st.icon, fill: st.color, ink: inkOn(st.color), stroke: C.edge }, ...others.map(t => ({ text: t, fill: C.raised, ink: C.text }))], pad, u(6.8), w);
    const from = M.pathFrom ?? -1, bw = Math.floor((w - 5 * u(0.35)) / 6), y = u(9.4); let x = pad;
    for (const b of [
      ['expand', 'ArrowExpandAll', 'Expand', act('expand', i), { off: busy || !hidden, badge: hidden }],
      ['focus', 'ArrowCollapseAll', 'Focus', act('focus'), { tone: M.focusOn ? 'coral' : null }],
      ['pin', isPinned(i) ? 'Pin' : 'PinOutline', isPinned(i) ? 'Unpin' : 'Pin', act('pin', i), { tone: isPinned(i) ? 'teal' : null }],
      ['hide', 'EyeOff', 'Hide', act('hide', i)], ['center', 'CrosshairsGps', 'Center', act('center', i)],
      ['path', 'VectorPolyline', from === i ? 'Start' : from >= 0 ? 'Path to' : 'Path', act('path', i), { tone: from === i ? 'teal' : null }],
    ]) { tile(l, b[0], x, y, bw, u(5.2), b[1], b[2], b[3], b[4]); x += bw + u(0.35); }
    const ty = u(15.2), tw = w / 2, th = u(3.2);
    [['properties', 'Properties', g.count, !relTab], ['relationships', 'Relationships', rel.count, relTab]].forEach(([id, label, c, on], k) => {
      l.text(`${label}  ${c.toLocaleString()}`, pad + tw * k + tw / 2, ty + u(2.05), u(T.body), on ? C.teal : C.muted, { weight: 500, align: 'center', width: tw - 8 });
      l.button('tab:' + id, pad + tw * k, ty, tw, th, act('tab', id)); if (on) l.rect(pad + tw * k, ty + th - 6, tw, 6, 3, C.teal, null, 0);
    });
    l.rect(pad, ty + th, w, 2, 0, C.line, null, 0);
    const top = ty + th + u(0.5), b = p.window(pad, top, w - u(0.4), p.ph - top - u(0.9), n.id + (relTab ? '|r' : '|p')), bl = b.list; let at = u(0.2);
    if (relTab) {
      if (!rel.count) bl.text(hidden ? 'None on screen. Press Expand to load them.' : 'No relationships', 0, u(2), u(T.body), C.muted, { width: b.w });
      for (const t of rel.list) {
        bl.rect(0, at + u(0.55), u(0.35), u(1.5), u(0.17), t.coral ? C.coral : C.muted, null, 0);
        bl.text(t.type, u(0.8), at + u(1.75), u(T.label), t.coral ? C.coralText : C.text, { weight: 600, width: b.w - u(5) });
        bl.text(t.rows.length.toLocaleString(), b.w - u(0.4), at + u(1.75), u(T.small), C.muted, { weight: 500, align: 'right' }); at += u(2.6);
        const many = t.rows.length > 12, kinds = new Map(); if (many) for (const q of t.rows) kinds.set(q.kind, (kinds.get(q.kind) || 0) + 1); let kind = null;
        for (const q of t.rows) {
          if (many && q.kind !== kind) { kind = q.kind; bl.text(kind, u(0.8), at + u(1.5), u(T.small), C.teal, { weight: 600, width: b.w - u(5) }); bl.text(String(kinds.get(kind)), b.w - u(0.4), at + u(1.5), u(T.small), C.muted, { align: 'right' }); at += u(2.1); }
          const o = M.nodes[q.other], h = u(4), cw = u(3.6), mid = at + h / 2;
          bl.icon(q.out ? 'ArrowRight' : 'ArrowLeft', u(0.95), mid, u(1.5), t.coral ? C.coral : C.muted); bl.medal(u(3.4), mid, u(1.4), styleOf(o));
          const nx = u(5.4), nw = b.w - cw - nx - u(0.4); bl.text(nameOf(o), nx, at + u(1.75), u(T.body), C.text, { width: nw }); bl.text(o?.category || '', nx, at + u(3.2), u(T.small), C.muted, { width: nw });
          bl.rect(b.w - cw, at + u(0.7), 2, h - u(1.4), 0, C.line, null, 0); bl.icon('ChevronRight', b.w - cw / 2, mid, u(2), C.muted);
          bl.button('node:' + q.other, 0, at, b.w - cw - 4, h, act('selectNode', q.other)); bl.button('link:' + q.li, b.w - cw + 4, at, cw - 4, h, act('selectLink', q.li)); at += h + u(0.1);
        }
        at += u(0.7);
      }
    } else {
      const section = (title, keys) => { if (!keys.length) return; at = heading(bl, title, at, b.w); for (const k of keys) at = property(bl, n.id, k, n.props[k], at, b.w); at += u(0.5); };
      section('Identity', g.id); section('Exposure', g.exposure);
      if (rel.count) {
        at = heading(bl, 'Relationships', at, b.w);
        for (const t of rel.list) { bl.text(t.type, 0, at + u(1.65), u(T.small), t.coral ? C.coralText : C.text, { width: b.w - u(4) }); bl.text(t.rows.length.toLocaleString(), b.w - u(0.4), at + u(1.65), u(T.body), C.text, { weight: 500, align: 'right' }); rule(bl, at + u(2.4), b.w); at += u(2.6); }
        bl.button('relcounts', 0, at - rel.list.length * u(2.6), b.w, rel.list.length * u(2.6), act('tab', 'relationships')); at += u(0.7);
      }
      section('Timestamps', g.time); section('Properties', g.other); section('Module fields', g.meta);
      if (!g.count) { bl.text(g.empty ? 'Every property is empty.' : 'No properties', 0, at + u(1.7), u(T.body), C.muted); at += u(2.6); }
      else if (g.empty) { bl.text(plural(g.empty, 'empty property', 'empty properties') + ' not shown', 0, at + u(1.2), u(T.small), C.muted); at += u(2.2); }
    }
    b.height = at + u(0.4);
  }
  function inspectLink(l, p, li) {
    const C = ui.C, k = M.links[li], pad = u(PAD), w = p.pw - 2 * pad, back = k.back && !k.forward, s = back ? k.b : k.a, t = back ? k.a : k.b, types = [...new Set(k.edges.map(e => e.type || 'RELATED'))], both = k.forward && k.back;
    corner(l, p); l.text(k.edges.length > 1 ? plural(k.edges.length, 'relationship') : 'Relationship', pad, u(2.55), u(T.head), C.muted, { weight: 500 });
    const r = u(2.3), my = u(6.5), sx = pad + u(4.4), ex = p.pw - pad - u(4.4), ink = k.coral ? C.coral : C.muted;
    l.rect(sx + r + u(0.5), my - 4, ex - sx - 2 * r - u(1.5), 8, 4, ink, null, 0); l.icon('MenuRight', ex - r - u(0.95), my, u(3), ink); if (both) l.icon('MenuRight', sx + r + u(0.95), my, u(3), ink, true);
    l.medal(sx, my, r, styleOf(M.nodes[s])); l.medal(ex, my, r, styleOf(M.nodes[t]));
    const label = types.length === 1 ? types[0] : plural(types.length, 'type'), lines = wrap(label, w - u(1), u(T.body), 600, 2).lines; // under the arrow, where a long type has room
    lines.forEach((q, n) => l.text(q, p.pw / 2, u(10.8) + n * u(1.7), u(T.body), k.coral ? C.coralText : C.text, { weight: 600, align: 'center' }));
    const y = u(13.7), h = u(4.6), bw = (w - u(0.6)) / 2;
    [[s, 'source', 'From'], [t, 'target', 'To']].forEach(([i, id, word], n) => {
      const x = pad + n * (bw + u(0.6)), o = M.nodes[i]; l.rect(x, y, bw, h, u(0.5), C.raised); l.text(both ? 'Go to' : word, x + u(0.8), y + u(1.65), u(T.small), C.teal, { weight: 500 });
      l.text(nameOf(o), x + u(0.8), y + u(3.45), u(T.body), C.text, { weight: 500, width: bw - u(3.2) }); l.icon('ChevronRight', x + bw - u(1.3), y + h / 2, u(1.9), C.muted); l.button(id, x, y, bw, h, act('selectNode', i), u(0.5));
    });
    l.rect(pad, u(19.2), w, 2, 0, C.line, null, 0);
    const top = u(19.6), b = p.window(pad, top, w - u(0.4), p.ph - top - u(0.9), 'link|' + (k.edges[0]?.id ?? li)), bl = b.list, coral = new Map((M.types || []).map(q => [q.name, q.coral])); let at = u(0.2);
    k.edges.forEach((e, n) => {
      if (n) { rule(bl, at, b.w); at += u(0.5); }
      const c = coral.has(e.type) ? coral.get(e.type) : k.coral, name = wrap(e.type || 'RELATED', b.w - u(1), u(T.body), 600, 2).lines; bl.rect(0, at + u(0.5), u(0.35), name.length * u(1.7), u(0.17), c ? C.coral : C.muted, null, 0);
      name.forEach((q, m) => bl.text(q, u(0.8), at + u(1.75) + m * u(1.7), u(T.body), c ? C.coralText : C.text, { weight: 600 })); at += name.length * u(1.7) + u(0.6);
      const out = e.source === M.nodes[k.a].id, A = M.nodes[out ? k.a : k.b], B = M.nodes[out ? k.b : k.a], half = (b.w - u(2.6)) / 2;
      const left = fit(nameOf(A), half, u(T.small)); bl.text(left, 0, at + u(1.2), u(T.small), C.muted); const lw = measure(left, u(T.small), 400);
      bl.icon('ArrowRight', lw + u(1.3), at + u(0.8), u(1.4), C.muted); bl.text(nameOf(B), lw + u(2.6), at + u(1.2), u(T.small), C.muted, { width: b.w - lw - u(2.6) }); at += u(2.1);
      const g = groups(e.props), keys = [...g.id, ...g.exposure, ...g.other, ...g.time, ...g.meta];
      if (!keys.length) { bl.text('No attributes', 0, at + u(1.3), u(T.small), C.muted); at += u(2.2); }
      for (const key of keys) at = property(bl, 'edge ' + (e.id ?? n), key, e.props[key], at, b.w); at += u(0.4);
    });
    b.height = at + u(0.4);
  }
  const inspector = new Panel(ui, 'inspector', { az: 39.5, el: -1, dist: 1.1, eyes: { az: 32, fit: 0.86 }, layout(l, p) {
    p.size(...deg(IW, IH)); card(l, p); if (M.selectedNode >= 0) inspectNode(l, p, M.selectedNode); else inspectLink(l, p, M.selectedLink);
  } });

  // ----- filters and legend -----
  let filterTab = 'families';
  const filters = new Panel(ui, 'filters', { az: -38, el: -1, dist: 1.1, eyes: { az: -33, fit: 0.86 }, layout(l, p) {
    const C = ui.C, pad = u(PAD), all = [...(M.families || []), ...(M.categories || []), ...(M.types || [])], off = all.filter(x => x.on === false).length;
    p.size(...deg(28, 41)); card(l, p); l.icon('FilterVariant', pad + u(1), u(2.4), u(2), C.text); l.text('Filters', pad + u(2.7), u(3), u(T.title), C.text, { weight: 600 });
    iconButton(l, 'close', p.pw - u(3.6), u(0.8), u(3), 'Close', act('filters', false), C.muted);
    const w = p.pw - 2 * pad, y = u(4.7); l.rect(pad, y, w, u(3.2), u(0.5), off ? C.tealFill : C.raised); l.icon('Eye', pad + w / 2 - u(3.6), y + u(1.6), u(1.7), off ? '#ffffff' : C.off);
    l.text(off ? 'Show all' : 'All shown', pad + w / 2 + u(0.9), y + u(2.05), u(T.body), off ? '#ffffff' : C.off, { weight: 500, align: 'center' }); if (off) l.button('showall', pad, y, w, u(3.2), act('showAll'), u(0.5));
    const tabs = [['families', 'Families', M.families], ['categories', 'Categories', M.categories], ['types', 'Types', M.types]], tw = w / 3, ty = u(8.3), th = u(3.2);
    tabs.forEach(([id, label, rows], k) => {
      const on = filterTab === id, some = rows?.some(r => r.on === false); l.text(`${label} ${rows?.length || 0}`, pad + tw * k + tw / 2, ty + u(2.05), u(1.22), on ? C.teal : some ? C.coralText : C.muted, { weight: 500, align: 'center', width: tw - 8 });
      l.button('ftab:' + id, pad + tw * k, ty, tw, th, () => { filterTab = id; filters.relayout(); }); if (on) l.rect(pad + tw * k, ty + th - 6, tw, 6, 3, C.teal, null, 0);
    });
    l.rect(pad, ty + th, w, 2, 0, C.line, null, 0);
    const top = ty + th + u(0.5), b = p.window(pad, top, w - u(0.4), p.ph - top - u(0.9), 'filters|' + filterTab), bl = b.list, ow = u(3.6); let at = u(0.2);
    const section = (rows, kind, fn, dot) => {
      if (!rows?.length) return; const pre = kind + ':';
      for (const r of rows) {
        const on = r.on !== false, h = u(3.1), mid = at + h / 2, id = r.id ?? r.name; if (dot) { bl.rect(u(0.3), mid - u(0.65), u(1.3), u(1.3), u(0.65), on ? r.color : null, on ? CREAM : C.off, 3); } else { bl.rect(0, mid - 4, u(1.9), 8, 4, !on ? C.line : r.coral ? C.coral : C.muted, null, 0); }
        const count = Number(r.count || 0).toLocaleString(), cw = measure(count, u(T.small), 500), lx = u(2.5);
        bl.text(r.label ?? r.name, lx, mid + u(0.45), u(T.body), on ? C.text : C.off, { width: b.w - lx - cw - ow - u(3.7) }); bl.text(count, b.w - ow - u(3.1), mid + u(0.42), u(T.small), on ? C.muted : C.off, { weight: 500, align: 'right' });
        bl.icon(on ? 'Eye' : 'EyeOff', b.w - u(1.3), mid, u(1.7), on ? C.teal : C.off); bl.rect(b.w - ow - u(2.7), at + u(0.5), ow, h - u(1), u(0.4), C.raised); bl.text('Only', b.w - ow / 2 - u(2.7), mid + u(0.42), u(T.small), C.text, { weight: 500, align: 'center' });
        bl.button('only:' + pre + id, b.w - ow - u(2.7), at, ow, h, act('only', kind, id)); bl.button(pre + id, 0, at, b.w, h, act(fn, id)); at += h;
      }
    };
    if (filterTab === 'families') section(M.families, 'family', 'toggleFamily', true); else if (filterTab === 'categories') section(M.categories, 'category', 'toggleCategory', true); else section(M.types, 'type', 'toggleType', false);
    b.height = at;
  } });

  // ----- search -----
  const search = new Panel(ui, 'search', { el: 7, dist: 1.05, layout(l, p) {
    const C = ui.C, s = M.search || {}, pad = u(1), rows = s.rows || []; p.size(...deg(40.2, 26.4)); card(l, p); const fw = p.pw - 2 * pad - u(4.2);
    l.rect(pad, pad, fw, u(3.6), u(0.5), C.field, C.teal, 3); l.icon('Magnify', pad + u(1.6), pad + u(1.8), u(2), C.muted);
    const size = u(1.6), room = fw - u(4), text = String(s.text || ''); let shown = text; while (shown && measure(shown, size, 400) > room) shown = shown.slice(1); // the caret end stays in view
    l.text(text ? shown : 'Search by name, account, or ARN', pad + u(3.1), pad + u(2.35), size, text ? C.text : C.muted, { width: room + 8 }); l.rect(pad + u(3.15) + (text ? measure(flat(shown), size, 400) + (/\s$/.test(shown) ? u(0.4) : 0) : 0), pad + u(0.8), 4, u(2), 0, C.teal, null, 0);
    iconButton(l, 'close', p.pw - pad - u(3.6), pad, u(3.6), 'Close', act('openSearch', false));
    const top = u(5.2), b = p.window(pad, top, p.pw - 2 * pad - u(0.8), p.ph - top - u(0.7), 'search|' + text), bl = b.list, h = u(4);
    if (!rows.length) bl.text(s.note || (text ? 'No match' : 'Type two or more letters'), u(0.4), u(2.2), u(T.body), C.muted, { width: b.w });
    rows.forEach((n, i) => { const y = i * h; bl.medal(u(2), y + h / 2, u(1.45), styleOf(n)); bl.text(nameOf(n), u(4.2), y + u(1.8), u(T.body), C.text, { weight: 500, width: b.w - u(4.8) }); bl.text(n.category || '', u(4.2), y + u(3.25), u(T.small), C.muted, { width: b.w - u(4.8) }); if (i) rule(bl, y, b.w); bl.button('r' + i, 0, y + 3, b.w, h - 5, act('result', n)); });
    b.height = rows.length * h;
  } });
  const keyboard = new Panel(ui, 'keyboard', { el: -20.5, dist: 0.98, layout(l, p) {
    const C = ui.C, kw = u(3.6), kh = u(3.4), gap = u(0.32), pad = u(0.8); p.size(pad * 2 + kw * 10 + gap * 9, pad * 2 + kh * 5 + gap * 4); card(l, p);
    const key = (id, label, x, y, w, fn, size = T.head) => { l.rect(x, y, w, kh, u(0.45), C.raised); l.text(label, x + w / 2, y + kh / 2 + u(size) * 0.35, u(size), C.text, { weight: 500, align: 'center' }); l.button(id, x, y, w, kh, fn, u(0.45)); };
    KEYS.forEach((row, r) => [...row].forEach((ch, c) => key('k' + ch, ch, pad + c * (kw + gap), pad + r * (kh + gap), kw, act('key', ch), 1.75)));
    let x = pad; const y = pad + 4 * (kh + gap), span = n => kw * n + gap * (n - 1);
    for (const [id, label, n, fn] of [['k:', ':', 1, act('key', ':')], ['k/', '/', 1, act('key', '/')], ['space', 'Space', 4, act('key', ' ')], ['delete', 'Delete', 2, act('backspace')], ['clear', 'Clear', 2, act('clear')]]) { key(id, label, x, y, span(n), fn, n > 1 ? T.head : 1.75); x += span(n) + gap; }
  } });

  // ----- popovers -----
  function popover(name, title, items, current, fn) {
    return new Panel(ui, name, { el: -20.5, dist: 0.96, layout(l, p) {
      const C = ui.C, list = items(), cols = list.length === 5 || list.length > 4 ? 3 : 2, cw = u(13), h = u(4.8), gap = u(0.5), pad = u(1), rows = Math.max(1, Math.ceil(list.length / cols)), shown = Math.min(rows, 3);
      p.size(pad * 2 + cols * cw + (cols - 1) * gap + (rows > shown ? u(0.8) : 0), u(4.2) + shown * h + (shown - 1) * gap + pad); card(l, p); l.text(title, pad + u(0.2), u(2.6), u(T.head), C.text, { weight: 600 }); iconButton(l, 'close', p.pw - u(3.5), u(0.5), u(3), 'Close', act('popover', null), C.muted);
      const b = p.window(pad, u(4.2), cols * cw + (cols - 1) * gap, shown * h + (shown - 1) * gap, name), bl = b.list; b.height = rows * h + (rows - 1) * gap;
      list.forEach((it, i) => {
        const x = (i % cols) * (cw + gap), y = Math.floor(i / cols) * (h + gap), on = it.id === current(); bl.rect(x + 2, y + 2, cw - 4, h - 4, u(0.5), on ? C.tealSoft : C.raised, on ? C.teal : null, 4);
        bl.icon(it.icon, x + u(1.7), y + h / 2, u(2), on ? C.teal : C.text); const tx = x + u(3.2), tw = cw - u(3.6), hint = it.hint ? wrap(it.hint, tw, u(T.small), 400, 1).lines : [], lines = hint.length ? [it.label] : wrap(it.label, tw, u(T.body), 500, 2).lines;
        const y0 = y + h / 2 + u(0.45) - (lines.length + hint.length - 1) * u(0.85); lines.forEach((s, k) => bl.text(s, tx, y0 + k * u(1.7), u(T.body), C.text, { weight: 500, width: tw })); hint.forEach(s => bl.text(s, tx, y0 + u(1.7), u(T.small), C.muted, { width: tw }));
        if (!M.busy) bl.button(it.id, x, y, cw, h, act(fn, it.id), u(0.5));
      });
    } });
  }
  const sceneIcon = s => ui.icons[s.icon] ? s.icon : [[/github|repo/i, 'Github'], [/homer|user|person|people/i, 'Account'], [/okta|keycloak|identity|sso/i, 'ShieldKeyOutline'], [/aws|amazon/i, 'Aws'], [/container|image|kube|docker/i, 'Cube'], [/gcp|google/i, 'GoogleCloud']].find(([re]) => re.test(`${s.id} ${s.label}`))?.[1] || 'GraphOutline';
  const scenes = popover('scenes', 'Scenes', () => (M.scenes || []).map(s => ({ id: s.id, label: s.label || s.id, hint: s.hint, icon: sceneIcon(s) })), () => M.scene, 'scene');
  const layouts = popover('layouts', 'Layouts', () => (M.layouts || Object.keys(LAYOUTS)).map(x => { const id = typeof x === 'string' ? x : x.id ?? x.name, d = LAYOUTS[id] || [id, '', 'GraphOutline']; return { id, label: x.label || d[0], hint: d[1], icon: d[2] }; }), () => typeof M.layout === 'string' ? M.layout : M.layout?.id, 'layout');

  // ----- note -----
  // One slim line that sits on the dock, below the graph. While a menu stands there it moves to the top.
  const NOTE = { head: { az: 0, el: -26.7, fit: 1, turn: 1 }, screen: { az: 0, el: -24.6, fit: 0.82, turn: 1 }, eyes: { az: 0, el: -26.7, fit: 1, turn: 1 } };
  const UP = { head: { az: 0, el: 27, fit: 1, turn: 1 }, screen: { az: 0, el: 21, fit: 0.82, turn: 1 }, eyes: { az: 0, el: 27, fit: 1, turn: 1 } };
  const toastPanel = new Panel(ui, 'note', { el: -26.7, dist: 1.0, layout(l, p) {
    p.size(...deg(56, 5)); const size = u(1.25), { lines } = wrap(note, p.pw - u(4), size, 500, 2), w = Math.max(...lines.map(s => measure(s, size, 500))) + u(2.4), h = u(lines.length > 1 ? 4.5 : 2.7), x = (p.pw - w) / 2, y = p.ph - h - 4;
    l.rect(x, y, w, h, u(1.35), ui.C.bar, BAR.line, 3); lines.forEach((s, i) => l.text(s, p.pw / 2, y + h / 2 + u(0.44) + (i - (lines.length - 1) / 2) * u(1.75), size, '#ffffff', { weight: 500, align: 'center' }));
  } });

  toastPanel.mesh.material.depthTest = false; toastPanel.mesh.renderOrder = 10; // a message is never hidden by a node

  // ----- action ring -----
  // Only the discs are geometry, so a ray between them still reaches the graph.
  const RING = ['expand', 'focus', 'pin', 'hide', 'path'], RD = 3.2, RR = 5.5, RW = 14.8, RH = 10.6;
  const disc = k => { const a = (160 - k * 35) * DEG; return [u(RW / 2 + Math.cos(a) * RR), u(RH - 3.2 - Math.sin(a) * RR)]; };
  const ringPanel = new Panel(ui, 'ring', { dist: 1, layout(l, p) {
    const C = ui.C, i = M.selectedNode, hidden = M.hiddenCount?.(i) || 0, from = M.pathFrom ?? -1; p.size(...deg(RW, RH));
    const state = { expand: ['ArrowExpandAll', null, !!M.busy || !hidden], focus: ['ArrowCollapseAll', M.focusOn && C.coral], pin: [isPinned(i) ? 'Pin' : 'PinOutline', isPinned(i) && C.tealFill], hide: ['EyeOff'], path: ['VectorPolyline', from === i && C.tealFill] };
    RING.forEach((id, k) => { // no cream rim: these must not look like nodes. A button with nothing to do is left out.
      const [x, y] = disc(k), r = u(RD / 2) - 6, [icon, tone, off] = state[id]; if (off) return; l.rect(x - r, y - r, 2 * r, 2 * r, r, tone || BAR.bg, C.teal, 4); l.icon(icon, x, y, u(1.7), '#ffffff');
      l.button(id, x - r, y - r, 2 * r, 2 * r, id === 'focus' ? act('focus') : act(id, i), r);
    });
  } });
  // The ring shows over the nodes around it, or half of its buttons would be covered. Panels are drawn later and still cover it.
  ringPanel.mesh.renderOrder = 4; ringPanel.glow.renderOrder = 4.2; ringPanel.mesh.material.depthTest = ringPanel.mesh.material.depthWrite = ringPanel.glow.material.depthTest = false;
  ringPanel.R = 60; ringPanel.glow.material.uniforms.R.value = 60; // flat
  ringPanel.shape = function () {
    const pos = [], uv = [], idx = [];
    RING.forEach((_, k) => { const [x, y] = disc(k), r = u(RD / 2), o = pos.length / 3, put = (px, py) => { pos.push((px - this.pw / 2) * this.m, (this.ph / 2 - py) * this.m, 0); uv.push(px / this.pw, 1 - py / this.ph); }; put(x, y);
      for (let j = 0; j <= 24; j++) { const a = j / 24 * Math.PI * 2; put(x + Math.cos(a) * r, y - Math.sin(a) * r); if (j) idx.push(o, o + j, o + j + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
  };
  { // the name of the button under the ray, from one small sheet with a row per button
    const names = () => ({ expand: `Expand ${(M.hiddenCount?.(M.selectedNode) || 0).toLocaleString()}`, focus: M.focusOn ? 'End focus' : 'Focus', pin: isPinned(M.selectedNode) ? 'Unpin' : 'Pin', hide: 'Hide', path: M.pathFrom >= 0 && M.pathFrom !== M.selectedNode ? 'Path to here' : 'Path from here' });
    const w = u(12), h = u(2.6), tip = new Surface(w, h), mesh = new THREE.Mesh(new THREE.PlaneGeometry(12 * DEG, 2.6 * DEG), basic({ map: tip.tex, transparent: true, alphaTest: 0.01, depthTest: false, depthWrite: false })); let last = '';
    mesh.position.set(0, (RH / 2 + 1.3) * DEG, 0.002); mesh.renderOrder = 4.4; mesh.visible = false; mesh.raycast = () => {}; ringPanel.mesh.add(mesh);
    ringPanel.onHover = b => {
      mesh.visible = !!b; if (!b) return; const s = names()[b.id] || ''; if (s === last) return; last = s;
      const l = new List(), tw = measure(s, u(T.body), 500) + u(1.8); l.rect((w - tw) / 2, 4, tw, h - 8, u(1.2), ui.C.bar, BAR.line, 3); l.text(s, w / 2, u(1.75), u(T.body), '#ffffff', { weight: 500, align: 'center' });
      tip.g.clearRect(0, 0, w, h); drawOps(tip.g, l.ops, ui.icons, -1e9, 1e9); tip.tex.needsUpdate = true;
    };
  }
  let ringPlaced = false, ringOn = false; const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const ring = {
    panel: ringPanel,
    // nodeRadius is the node's world radius. The ring opens up when a near node would touch it.
    place(worldPos, headPos, nodeRadius = 0.03) {
      v1.copy(headPos).sub(worldPos); const d = Math.max(0.05, v1.length()), ahead = Math.min(d * 0.3, nodeRadius + 0.2), at = d - ahead, k = Math.max(mode === 'screen' ? 0.88 : 1, (nodeRadius / d) / Math.tan((RR - RD / 2 - 0.9) * DEG));
      const size = at * k; ringPanel.baseScale = size; ringPanel.mesh.scale.setScalar(size);
      v2.copy(worldPos).addScaledVector(v1, ahead / d); ringPanel.mesh.position.copy(v2); group.worldToLocal(ringPanel.mesh.position); ringPanel.mesh.lookAt(headPos);
      // The arc is centred on the node, not on the canvas.
      v2.set(0, (RH / 2 - 3.2) * DEG * size, 0).applyQuaternion(ringPanel.mesh.quaternion); ringPanel.mesh.position.add(v2); ringPanel.mesh.updateMatrixWorld(true);
      if (!ringPlaced) { ringPlaced = true; sync(ringPanel, ringOn); }
    },
    hide() { ringPlaced = false; ringPanel.visible = false; },
    get visible() { return ringPanel.visible; },
  };

  // ---------- refresh ----------
  const panels = [search, keyboard, scenes, layouts, ringPanel, dock, inspector, filters, toastPanel];
  panels.forEach(p => group.add(p.mesh));
  let mode = 'head';
  function sync(p, on) { p.visible = on; if (on && M) p.relayout(); }
  function refresh(model = M) {
    if (!model) return; M = model; const s = !!M.search?.open, node = M.selectedNode >= 0 && !!M.nodes?.[M.selectedNode], link = !node && M.selectedLink >= 0 && !!M.links?.[M.selectedLink]; ringOn = node && !s && !M.popover;
    sync(search, s); sync(keyboard, s); sync(dock, !s); sync(scenes, !s && M.popover === 'scenes'); sync(layouts, !s && M.popover === 'layouts');
    sync(inspector, node || link); sync(filters, !!M.filtersOpen); sync(ringPanel, ringOn && ringPlaced); if (note) { settleNote(); sync(toastPanel, true); }
  }
  function settleNote() { const to = M?.popover || M?.search?.open ? UP : NOTE; if (toastPanel.spots !== to) { toastPanel.spots = to; toastPanel.stand(mode); } }
  function toast(msg, ms = 4000) { settleNote(); note = flat(msg, 300); noteLeft = ms > 0 ? ms / 1000 : Infinity; toastPanel.visible = !!note; if (note) { toastPanel.list = new List(); toastPanel.layout(toastPanel.list, toastPanel); toastPanel.stale = true; } }
  function setTheme(t) { ui.theme = THEMES[t] ? t : 'dark'; ui.C = THEMES[ui.theme]; repaint(); }
  function repaint() { widths = new Map(); panels.forEach(p => { p.painted = null; if (p.body) p.body.painted = null; }); refresh(); if (note) toast(note, noteLeft === Infinity ? 0 : noteLeft * 1000); }
  function update(dt) {
    // One panel a frame, so opening several never costs one long frame.
    const next = panels.find(p => p.want && p.stale && p.surface); if (next) next.paint();
    if (note && (noteLeft -= dt) <= 0) { note = ''; toastPanel.visible = false; }
    for (const p of panels) if (p.age < 1 && p.mesh.visible) { p.age = Math.min(1, p.age + dt * 7); if (p !== ringPanel) p.mesh.scale.setScalar(p.fit * (0.95 + 0.05 * (1 - (1 - p.age) ** 3))); }
  }
  const find = (name, id) => { const p = panels.find(x => x.name === name); return p?.want ? { p, b: p.buttons.find(x => x.id === id) } : null; };
  function buttonWorld(name, id) {
    const hit = find(name, id), alt = !hit?.b && name === 'search' ? find('keyboard', id) : hit; if (!alt?.b) return null;
    alt.p.mesh.updateWorldMatrix(true, false); return alt.p.mesh.localToWorld(alt.p.at(alt.b.x + alt.b.w / 2, alt.b.y + alt.b.h / 2));
  }
  function reveal(name, id) { // scrolls a list row into view, for tests and for jumps
    const p = panels.find(x => x.name === name), b = p?.body?.used && p.body.list.buttons.find(x => x.id === id); if (!b) return false;
    p.scroll((b.y + b.h / 2 - p.body.h / 2 - p.body.scroll) * p.m); return true;
  }
  // Canvas text drawn before the web font arrives would keep the wrong face.
  if (document.fonts && !document.fonts.check(`500 20px GXRoboto`)) Promise.all([400, 500, 600].map(w => document.fonts.load(`${w} 20px GXRoboto`))).then(repaint, () => {});
  function arrange(to) { if (to === mode) return; mode = to; panels.forEach(p => { if (p !== ringPanel) p.stand(to); }); }
  /** A point on the edge of an open panel, in the space of the panels: x and y run from -1 to 1. Null when it is closed. */
  function edge(name, x, y) { const p = panels.find(q => q.name === name); if (!p?.want || !p.pw) return null; p.mesh.updateMatrix(); return p.at((x + 1) / 2 * p.pw, (1 - y) / 2 * p.ph).applyMatrix4(p.mesh.matrix); }
  return { group, edge, panels, ring, arrange, refresh, setTheme, toast, buttonWorld, reveal, update };
}
