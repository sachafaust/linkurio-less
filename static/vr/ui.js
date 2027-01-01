// The in-world panels: a registry of panel files, where they stand, how they are painted, and what a press on them does.
// A panel file only says what it shows (panels/_kit.js has the widgets). This file knows three and the canvas, not the graph.
//
// Every panel is a canvas texture on a curved sheet that faces the head. It is laid out as a display list, so a refresh
// that changes nothing uploads nothing. A long list lives on a second, taller canvas behind a window: scrolling moves a
// texture offset and repaints only when the window runs out. Hit tests are done on the curve itself, without a raycaster.
// Text goes through fillText only, because names come from the database.
import * as THREE from 'three';
import { fromKeyboard, field as newField, keys, place as placeCaret, press as pressKey } from './text.js';
import { BAR, CREAM, FONT, List, MONO, PAD, T, THEMES, U, bareHost, fit, flat, forgetWidths, frame, inkOn, measure, sameOps, wrap } from './panels/_kit.js';
import { drawIcon as inkIcon } from './ink.js';
import FRAME from './panels/_frame.js';

export { THEMES };
const DEG = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), px = d => Math.round(d * U);

/**
 * Where panels stand, in degrees around the head (spec 3.1). el is the middle; bottom or top hang a panel of any height.
 * low = what changes in the low layout, high = in the high one, flat = in the high one on a plain screen. row = place in the dock row; flank = left or right end
 * of it, with above = the panel it stands on. level = a wide bar that keeps one height all along. order = drawing order.
 */
export const PLACE = {
  top: { az: 0, el: 17.4, dist: 1.02, level: true, low: { el: -21.6 }, flat: { el: 26.4 } },
  toast: { az: 0, el: -11.7, dist: 0.93, order: 30, over: true },
  left: { az: -27, el: 0.7, dist: 1.05, side: true, high: { el: -3.6 }, flat: { az: -42, el: -3 } },
  tool: { az: 27, el: 0.7, dist: 1.05, side: true, high: { el: -3.6 }, flat: { az: 42, el: -3 } },
  // The dock: strip and toolbar side by side in one row, small folded panels at its two ends.
  strip: { az: 0, el: -27, dist: 1.02, level: true, side: true, row: 0, flat: { el: -37.4 } },
  toolbar: { az: 0, el: -27, dist: 1.02, level: true, side: true, row: 1, flat: { el: -37.4 } },
  legend: { az: 0, bottom: -29.6, dist: 0.99, order: 9, level: true, side: true, flank: -1, flat: { bottom: -38 } },
  status: { az: 0, bottom: -29.6, dist: 0.99, order: 9, level: true, side: true, flank: -1, above: 'legend', flat: { bottom: -38 } },
  zoom: { az: 0, bottom: -29.6, dist: 0.99, order: 9, level: true, side: true, flank: 1, flat: { bottom: -38 } },
  minimap: { az: 0, bottom: -29.6, dist: 1.0, side: true, flank: 1, above: 'zoom', flat: { bottom: -38 } },
  center: { az: 0, el: 1.4, dist: 1.05, order: 8, flat: { el: -4 } },
  dialog: { az: 0, el: 0, dist: 0.95, order: 14, over: true },
  search: { az: 0, bottom: -15.1, dist: 1.0, order: 14, near: true, flat: { bottom: -18.4 } },
  keyboard: { az: 0, el: -25.2, dist: 1.0, order: 16, near: true, flat: { el: -29.6 } },
  echo: { az: 0, bottom: -15.1, dist: 1.0, order: 16, near: true, flat: { bottom: -20.2 } },
  menu: { az: 0, el: 0, dist: 0.9, order: 22, over: true },
  exit: { az: 0, el: 0, dist: 0.6, order: 34, over: true, free: true, first: true }, // the way out of a power, hung by exit.js. first: it wins every ray and is drawn over all the others
  wrist: { az: 0, el: 0, dist: 0.5, order: 32, over: true, free: true }, // free: it stands where hang() put it, near a hand, and counts for no other panel. It is the nearest of all, so it is drawn last
};
const EDGE = 40, BOTH = 0.84; // no panel reaches further to the side than EDGE; with a panel at each side both are this much smaller
const HIGH = 35.6, MENU_EL = [-19, 21.2], ROW_GAP = 0.7, FLANK_GAP = 0.6, POINTED = 120, STAYS = 650, SETTLES = 260; // folds: ms a ray rests before one opens, how long it stays, and how long presses wait
const NEAR = { dist: 0.45, pitch: 34 / 450 / DEG, el: -33 };   // the keyboard for fingers: 34 mm from key to key
const EVERYWHERE = new Set(['keyboard', 'echo', 'menu', 'toast', 'dialog', 'zoom', 'wrist']); // what the room of the data schema shares with the graph. A panel with `room` stands only there
const MOST = [70, 44]; // degrees: a dialog made larger in Settings still fits the view
const CLEAR = 31; // degrees to the side that the card leaves free while a power runs
const ONE_AT_A_TIME = new Set(['tool', 'search', 'center', 'left']);

// ---------- painting --------------------------------------------------------------------
const paths = new Map();
function drawIcon(g, icons, name, cx, cy, size, color, flip) {
  const d = icons?.[name]; if (!d) return false;
  g.save(); g.translate(cx, cy); g.scale(size / 24 * (flip ? -1 : 1), size / 24); g.translate(-12, -12); g.fillStyle = color; inkIcon(g, d, paths); g.restore(); return true;
}
function drawOps(g, ops, icons, y0, y1) {
  g.textBaseline = 'alphabetic';
  for (const o of ops) {
    if (o[2] < y0 || o[1] > y1) continue;
    if (o[0] === 'r') { const [, , , x, y, w, h, r, fill, stroke, lw] = o; g.beginPath(); g.roundRect(x, y, Math.max(1, w), Math.max(1, h), Math.min(r, w / 2, h / 2)); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
    } else if (o[0] === 't') { g.font = `${o[8]} ${o[6]}px ${o[10] ? MONO : FONT}`; g.fillStyle = o[7]; g.textAlign = o[9]; if (o[10]) { const w = measure('x', o[6], 400, MONO), real = g.measureText('x').width || w; g.save(); g.translate(o[4], 0); g.scale(w / real, 1); g.fillText(o[3], 0, o[5]); g.restore(); } else g.fillText(o[3], o[4], o[5]);
    } else if (o[0] === 'i') drawIcon(g, icons, o[3], o[4], o[5], o[6], o[7], o[8]);
    else if (o[0] === 'c') { g.save(); g.translate(o[3], o[4]); g.beginPath(); g.rect(0, 0, o[5], o[6]); g.clip(); o.draw(g, o[5], o[6]); g.restore(); g.textBaseline = 'alphabetic';
    } else { // the 2D node: category disc, cream rim, white glyph
      const [, , , cx, cy, r, color, icon, letter] = o; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = CREAM; g.fill(); g.beginPath(); g.arc(cx, cy, r * 0.91, 0, 7); g.fillStyle = color; g.fill();
      if (!drawIcon(g, icons, icon, cx, cy, r * 1.15, inkOn(color), false)) { g.font = `600 ${Math.round(r * 1.05)}px ${FONT}`; g.fillStyle = inkOn(color); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(letter, cx, cy + r * 0.07); g.textBaseline = 'alphabetic'; }
    }
  }
}
const basic = o => new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, transparent: true, ...o });
const FADE = 1.9, fades = {}; // a list that goes on fades out at that end, so no row looks cut off
function fadeTexture(way) {
  if (fades[way]) return fades[way]; const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d'), k = g.createLinearGradient(0, way > 0 ? 0 : 64, 0, way > 0 ? 64 : 0); k.addColorStop(0, 'rgba(255,255,255,0)'); k.addColorStop(0.85, 'rgba(255,255,255,1)'); g.fillStyle = k; g.fillRect(0, 0, 4, 64); const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = false; return fades[way] = t;
}
class Surface {
  constructor(w, h) {
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h; this.g = this.canvas.getContext('2d'); this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.generateMipmaps = true;
  }
  dispose() { this.tex.dispose(); this.canvas.width = this.canvas.height = 0; }
}

// ---------- one panel ----------------------------------------------------------------------
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m1 = new THREE.Matrix4();
class Panel {
  constructor(ui, def) {
    this.ui = ui; this.def = def; this.name = def.name; this.slot = def.slot || 'tool'; this.state = null; this.args = {}; this.open = false; this.visible = false;
    this.fields = new Map(); this.given = new Map(); this.info = new Map(); this.columns = new Map(); this.list = null; this.painted = null; this.window = null; this.stale = false; this.age = 1; this.wait = 0; this.uploads = 0; this.shake = 0; this.since = 0; this.early = new Set(); this.at0 = null; this.raw = null; this.covered = false;
    const base = this.base = { ...PLACE[this.slot], ...def.at }; this.R = this.dist = base.dist; this.m = base.dist * DEG / U; this.E = 0; this.order = base.order || 5; this.inv = new THREE.Matrix4(); this.w = this.h = 0;
    const over = base.over ? { depthTest: false } : {}; this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), basic({ alphaTest: 0.01, ...over })); this.over = over;
    this.mesh.name = 'ui-' + this.name; this.mesh.renderOrder = this.order; this.mesh.visible = false; this.mesh.userData.panel = this; this.rest = new THREE.Vector3(); this.yaw = 0;
    const p = this; this.host = { name: this.name, get C() { return ui.C; }, get theme() { return ui.theme; }, get icons() { return ui.icons; }, get state() { return p.state; }, get args() { return p.args; }, fields: this.fields, columns: this.columns, get focus() { return ui.typing?.panel === p ? ui.typing.id : null; }, get low() { return ui.low; }, get inner() { return (p.slot === 'left' || p.slot === 'tool') && ui.tight() && !ui.moved.has(p.slot === 'tool' ? 'tool' : p.name) && (p.slot === 'tool') !== ui.mirror ? 'left' : null; }, get folded() { return !!def.fold && !ui.unfolded(def.fold); },
      shortcut: c => ui.opts.shortcut?.(c, ui.kind) || null, chipColor: c => ui.opts.chipColor?.(c) || null, field: (id, o) => this.fieldFor(id, o), body: (...a) => this.bodyFor(...a) };
  }
  // ----- layout -----
  fieldFor(id, o) {
    let f = this.fields.get(id); const typing = this.ui.typing?.panel === this && this.ui.typing.id === id, value = o.value === undefined ? undefined : String(o.value);
    if (!f || (value !== undefined && this.given.get(id) !== value && !typing)) { f = newField(id, { value: value ?? f?.value ?? '', max: o.max ?? (o.kind === 'area' ? 20000 : 200), kind: o.kind || 'line', placeholder: o.placeholder || '' }); this.fields.set(id, f); }
    if (!typing) this.given.set(id, value); this.info.set(id, o); return f;
  }
  bodyFor(key, x, y, w, h, make) {
    const b = this.window || (this.window = { scroll: 0, top: 0, key: null, painted: null, list: null }), W = px(w), Hh = px(h); b.now = { x: px(x), y: px(y), w: W, h: Hh }; b.H = Hh * 2;
    if (b.key !== key) { b.key = key; b.scroll = 0; b.painted = null; } b.used = true;
    const run = () => make({ top: (b.scroll - b.H) / U, bottom: (b.scroll + b.H) / U }); let l = run(); const height = Math.round(l.height * U), scroll = clamp(b.scroll, 0, Math.max(0, height - Hh)); if (scroll !== b.scroll) { b.scroll = scroll; if (l.virtual) l = run(); }
    b.list = l; b.height = Math.round(l.height * U); return l;
  }
  relayout() {
    if (!this.visible || !this.ui.model) return; const { def, ui } = this, size = typeof def.size === 'function' ? def.size(ui.model, this.host) : def.size || [24, 40], auto = size[1] === 'auto', max = def.max || 38; let h = auto ? max : size[1]; if (!ui.low && ui.stage !== 'screen' && this.base.high) h = Math.min(h, HIGH);
    const run = () => { if (this.window) this.window.used = false; this.sizeW = size[0]; return frame(def, this.host, ui.model, size[0], h); };
    let l = run(); if (auto) { h = clamp(Math.ceil(l.need * 2) / 2, 3, max); if (h < max) l = run(); }
    this.list = l; this.resize(px(size[0]), px(h)); const b = this.window;
    if (b?.used) this.fitWindow(b); else if (b?.mesh) b.mesh.visible = b.thumb.visible = b.fades[0].visible = b.fades[1].visible = false;
    this.stale = !sameOps(this.painted, l.ops) || (b?.used && !sameOps(b.painted, b.list.ops)) || !this.mesh.visible;
  }
  resize(w, h) {
    if (w === this.pw && h === this.ph) return; const m = this.pw && this.ui.moved.get(this.name); if (m) { const { size, up } = this.ui.tune, k = this.m / m.dist / DEG / 2 * size, bars = (this.ui.low ? -18.8 : -23.8) * size + up + h * k, top = m.top ?? m.el + this.ph * k, low = m.low ?? this.ph, el = top - h * k; this.ui.moved.set(this.name, { ...m, top, low, el: h > low ? Math.max(el, bars) : el }); } /* one that was moved keeps its upper edge, by which it is held, unless it would grow over the bars */ this.pw = w; this.ph = h; this.w = w * this.m; this.h = h * this.m; this.since = performance.now(); /* another size is another face: what stands under a finger now was not there before */ this.surface?.dispose(); this.surface = this.sheet(w, h); this.painted = null; if (this.window) this.window.now && (this.window.x = null);
    this.stand(); this.mesh.material.map = this.surface.tex; this.mesh.material.needsUpdate = true;
  }
  sheet(w, h) { return this.covered ? new Surface(1, 1) : new Surface(w, h); }
  /** Something else is drawn in its place (glove.js): it goes on catching rays and fingers, and nothing is painted or sent to the GPU for it. */
  cover(on) { if (on === this.covered) return; this.covered = on; this.mesh.material.visible = !on; if (!this.surface) return; this.surface.dispose(); this.surface = this.sheet(this.pw, this.ph); this.mesh.material.map = this.surface.tex; this.mesh.material.needsUpdate = true; this.painted = null; this.stale = this.visible; }
  fitWindow(b) {
    const n = b.now; if (b.x === n.x && b.y === n.y && b.w === n.w && b.h === n.h) return; const same = b.w === n.w && b.h === n.h; Object.assign(b, n);
    if (!same || !b.surface) { b.surface?.dispose(); b.surface = new Surface(b.w, b.H); b.painted = null; }
    if (!b.mesh) {
      b.mesh = new THREE.Mesh(new THREE.BufferGeometry(), basic({ ...this.over })); b.mesh.renderOrder = this.order + 0.2; b.mesh.visible = false; this.mesh.add(b.mesh);
      b.thumb = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ ...this.over })); b.thumb.renderOrder = this.order + 0.3; b.thumb.visible = false; this.mesh.add(b.thumb);
      b.fades = [1, -1].map(way => { const f = new THREE.Mesh(new THREE.BufferGeometry(), basic({ map: fadeTexture(way), ...this.over, depthWrite: false })); f.renderOrder = this.order + 0.25; f.visible = false; this.mesh.add(f); return f; });
    }
    this.bend(b.mesh, b.x, b.y, b.w, b.h, 0.002); const f = Math.min(px(FADE), b.h / 4); this.bend(b.fades[0], b.x, b.y + b.h - f, b.w, f, 0.0026); this.bend(b.fades[1], b.x, b.y, b.w, f, 0.0026); b.surface.tex.repeat.set(1, b.h / b.H); b.mesh.material.map = b.surface.tex; b.mesh.material.needsUpdate = true;
  }
  // ----- the curve. Panel pixels to metres in the space of the mesh, and back -----
  at(x, y, lift = 0, out = new THREE.Vector3()) {
    const R = this.R, r = R - lift, dx = (x - this.pw / 2) * this.m, dy = (this.ph / 2 - y) * this.m;
    if (!this.base.level) { const a = dx / R; return out.set(Math.sin(a) * r, dy, R - Math.cos(a) * r); }
    const c = Math.cos(this.E), s = Math.sin(this.E), a = dx / (R * c), e = this.E + dy / R, qx = r * Math.cos(e) * Math.sin(a), qy = r * Math.sin(e), qz = -r * Math.cos(e) * Math.cos(a); return out.set(qx, qy * c + qz * s, R + qz * c - qy * s);
  }
  /** Mesh-local point to panel pixels, in out.x and out.y. out.z = metres behind the sheet. */
  back(p, out) {
    const R = this.R, z = p.z - R;
    if (!this.base.level) { const r = Math.hypot(p.x, z); return out.set(Math.atan2(p.x, -z) * R / this.m + this.pw / 2, this.ph / 2 - p.y / this.m, r - R); }
    const c = Math.cos(this.E), s = Math.sin(this.E), y = p.y * c - z * s, q = z * c + p.y * s, r = Math.hypot(p.x, y, q); return out.set(Math.atan2(p.x, -q) * R * c / this.m + this.pw / 2, this.ph / 2 - (Math.asin(y / (r || 1)) - this.E) * R / this.m, r - R);
  }
  /** Where a ray (space of the panel group) meets the sheet, also beyond its edges. out = pixels, z = distance. False: never. */
  meet(o, d, out) {
    v1.copy(o).applyMatrix4(this.inv); v2.copy(d).transformDirection(this.inv); const y = this.base.level ? 1 : 0, oz = v1.z - this.R, a = v2.x * v2.x + v2.z * v2.z + y * v2.y * v2.y, b = v1.x * v2.x + oz * v2.z + y * v1.y * v2.y, c = v1.x * v1.x + oz * oz + y * v1.y * v1.y - this.R * this.R, D = b * b - a * c;
    if (a < 1e-9 || D < 0) return false; const t = (-b + Math.sqrt(D)) / a; if (t <= 0) return false; v1.addScaledVector(v2, t); this.back(v1, out); out.z = t * this.mesh.scale.x; return true;
  }
  bend(mesh, x, y, w, h, lift) {
    const nx = Math.max(1, Math.ceil(w / U / 2.5)), ny = this.base.level ? Math.max(1, Math.ceil(h / U / 4)) : 1, geo = new THREE.PlaneGeometry(1, 1, nx, ny), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { this.at(x + (p.getX(i) + 0.5) * w, y + (0.5 - p.getY(i)) * h, lift, v3); p.setXYZ(i, v3.x, v3.y, v3.z); } geo.computeBoundingSphere(); mesh.geometry.dispose(); mesh.geometry = geo;
  }
  // ----- place -----
  /** Around the head in a headset. A flat screen is narrower, and a panel turned to the viewer looks skewed there. */
  spot() {
    const { ui, base } = this, moved = ui.moved.get(this.slot === 'tool' || this.slot === 'dialog' ? this.slot : this.name), low = { ...base, ...(ui.low ? base.low : ui.stage === 'screen' && base.flat || base.high) }, fingers = ui.near() && base.near, d = fingers ? NEAR.dist : base.dist, hh = this.ph / U / 2; let { az } = low, fit = 1, el = low.bottom != null ? low.bottom + hh : low.top != null ? low.top - hh : low.el;
    if (this.at0) ({ az, el } = this.at0); else if (this.slot === 'toast' && ui.dialog?.()) el = Math.min(-22.6, -ui.dialog().panel.ph / U / 2 - hh - 0.4); // under a dialog, not over its title
    else if (this.slot === 'toast') { el = ui.chipUp?.() ? -11.7 : -16.4; const m = ui.seen?.('minimap'); if (m && Math.abs(m.raw.az) - m.pw / U / 2 < this.pw / U / 2) el = Math.max(el, m.raw.el + m.ph / U / 2 + 0.3 + hh); }
    else if (fingers) el = this.slot === 'keyboard' ? NEAR.el : NEAR.el + 5 * NEAR.pitch / 2 + 1.6 + hh; else {
      if (base.above) { const q = ui.seen?.(base.above); if (q) el += q.ph / U + 0.4; }
      const wide = this.pw / U / 2 / Math.cos(el * DEG); if (base.row != null) az = ui.rowAt(this).az; else if (base.flank) az = base.flank * Math.min(ui.rowAt(null).half + FLANK_GAP + wide, (ui.tight() ? EDGE + 0.8 : 54) - wide); if (ui.mirror && base.side) az = -az;
      if (ui.tight() && (this.slot === 'left' || this.slot === 'tool')) { fit = ui.both() ? BOTH : 1; az = Math.sign(az) * (EDGE - this.pw / U / 2 * fit); }
      if (this.slot === 'left' && ui.model?.S?.power) az = Math.sign(az) * Math.max(Math.abs(az), CLEAR + this.pw / U / 2 * fit); // what a power shows is what one looks at: a turn of the head reads the card
      if (base.above === 'legend' && ui.low) { const bar = ui.seen('top'); if (bar?.raw && el + hh > bar.raw.el - bar.ph / U / 2) az = Math.sign(az) * Math.max(Math.abs(az), bar.pw / U / 2 / Math.cos(bar.raw.el * DEG) + 0.4 + wide); } // beside the end of the bar
      if (base.above === 'zoom') { const bar = ui.seen(ui.low ? 'top' : 'toolbar'), s = ui.beside(Math.sign(az)); if (bar) el = Math.max(el, bar.raw.el + bar.ph / U / 2 + 0.4 + hh); if (s) az = Math.sign(az) * (Math.abs(s.raw.az) - s.pw / U / 2 * s.raw.fit - 0.6 - wide); }
      if (ui.typing && !ui.near() && ui.tight() && ['left', 'tool', 'dialog', 'center'].includes(this.slot)) el = Math.max(el, hh * fit - 15.1); // clear of the keys
    }
    if (!this.at0 && !moved && this.base.az === 0 && (this.slot === 'toast' && !ui.dialog?.() || this.name === 'chip')) az = ui.middle?.() || 0; // between the panels at the sides
    if (moved) return { az: moved.az, el: moved.el, dist: moved.dist, fit: 1, turn: 1 };
    if (ui.stage === 'screen') return { az: az * 0.86, el: el * 0.83, dist: d, fit: 0.82 * fit, turn: 0.3 }; if (ui.stage === 'eyes') return { az: az * 0.85, el: el * 0.88, dist: d, fit: 0.85 * fit, turn: 1 }; return { az, el, dist: d, fit, turn: 1 };
  }
  /** What Settings make of that place: all panels larger, further away and higher together, so that none runs into another. raw is the place before it, by which the panels keep clear of each other. */
  tuned(s) {
    const { ui } = this, { up, size, dist } = ui.tune, moved = ui.moved.has(this.slot === 'tool' || this.slot === 'dialog' ? this.slot : this.name); if (ui.stage === 'screen' || this.def.steady || ui.near() && this.base.near || this.slot === 'toast' && ui.dialog?.()?.panel.def.steady) return s;
    if (moved) return { ...s, fit: s.fit * size }; if (this.slot === 'menu') return { ...s, az: s.az * size, el: s.el * size, fit: s.fit * size }; // a menu stands where it was asked for
    const k = this.slot === 'dialog' ? Math.min(size, Math.max(1, Math.min(MOST[0] / (this.pw / U), MOST[1] / (this.ph / U)))) : size; const el = s.el * size + up, wide = this.base.row != null || this.base.flank ? Math.cos(s.el * DEG) / Math.cos(el * DEG) : 1; /* the dock goes further around the lower it is */ return { ...s, az: s.az * size * wide, el, dist: s.dist * dist, fit: s.fit * k };
  }
  /** Where a free panel hangs: its middle, and the eyes that it faces. Both in the space of the panel group. It fills the same angle at any distance. */
  hang() {
    const h = this.hung || (this.hung = { at: new THREE.Vector3(0, 0, -this.R), eye: new THREE.Vector3() }), d = v1.subVectors(h.at, h.eye), l = d.length() || 1e-3, a = Math.atan2(d.x, -d.z), e = Math.asin(clamp(d.y / l, -1, 1)), r = h.at.length() || 1e-3;
    this.raw = this.where = { az: Math.atan2(h.at.x, -h.at.z) / DEG, el: Math.asin(h.at.y / r) / DEG, dist: l, fit: l / this.R, turn: 1 }; const key = `${this.pw}|${this.ph}`; if (this.shape !== key) { this.shape = key; this.bend(this.mesh, 0, 0, this.pw, this.ph, 0); }
    this.mesh.position.copy(h.at); this.rest.copy(h.at); this.yaw = -a; this.mesh.rotation.set(e, this.yaw, 0, 'YXZ'); this.mesh.scale.setScalar(this.where.fit); this.mesh.updateMatrix(); this.inv.copy(this.mesh.matrix).invert();
  }
  stand() {
    if (!this.pw) return; if (this.base.free) return this.hang(); const s = this.where = this.tuned(this.raw = this.spot()), a = s.az * DEG, e = s.el * DEG;
    if (this.dist0 !== s.dist && !this.ui.moved.has(this.slot) && !this.ui.moved.has(this.name)) { this.R = s.dist; this.m = s.dist * DEG / U; this.w = this.pw * this.m; this.h = this.ph * this.m; this.shape = null; if (this.window) this.window.x = null; } this.dist0 = s.dist;
    const E = this.base.level ? e : 0, key = `${this.pw}|${this.ph}|${this.R}|${E}`; this.E = E; if (this.shape !== key) { this.shape = key; this.bend(this.mesh, 0, 0, this.pw, this.ph, 0); if (this.window?.used && this.window.now) { this.window.x = null; this.fitWindow(this.window); } }
    this.mesh.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(s.dist); this.rest.copy(this.mesh.position); this.yaw = -a * s.turn; this.mesh.rotation.set(e, this.yaw, 0, 'YXZ'); this.mesh.scale.setScalar(s.fit); this.mesh.updateMatrix(); this.inv.copy(this.mesh.matrix).invert();
  }
  // ----- painting -----
  /** How much of its ground is left. The words on it stay as they are. What stands in front of the graph keeps most of it, or its rows could not be read. */
  get ground() { return this.def.steady ? 1 : 1 - Math.min(this.ui.tune.see, this.base.over ? 0.15 : 1); }
  paint() {
    const { g, tex } = this.surface; this.stale = false; this.wait = 0.045;
    if (this.covered) this.painted = this.list.ops; else if (!sameOps(this.painted, this.list.ops)) { g.clearRect(0, 0, this.pw, this.ph); let { ops } = this.list;
      if (this.ground < 1 && this.def.look !== 'none' && ops[0]?.[0] === 'r') { const card = [...ops[0]]; card[9] = null; g.globalAlpha = this.ground; drawOps(g, [card], this.ui.icons, -1e9, 1e9); g.globalAlpha = 1; const edge = [...ops[0]]; edge[8] = null; ops = [edge, ...ops.slice(1)]; }
      drawOps(g, ops, this.ui.icons, -1e9, 1e9); tex.needsUpdate = true; this.painted = this.list.ops; this.uploads++; }
    const b = this.window; if (b?.used) { if (!sameOps(b.painted, b.list.ops)) this.paintBody(); this.slide(); b.mesh.visible = true; }
    if (!this.mesh.visible) { this.mesh.visible = true; this.age = 0; }
  }
  paintBody() {
    const b = this.window, g = b.surface.g; b.top = Math.max(0, Math.round(Math.min(b.scroll - (b.H - b.h) / 2, b.height - b.H))); g.setTransform(1, 0, 0, 1, 0, 0); if (this.ground < 1) g.clearRect(0, 0, b.w, b.H); /* the card behind it shows */ else { g.fillStyle = this.def.look === 'bar' ? BAR.bg : this.ui.C.card; g.fillRect(0, 0, b.w, b.H); } g.translate(0, -b.top);
    drawOps(g, b.list.ops, this.ui.icons, b.top, b.top + b.H); g.setTransform(1, 0, 0, 1, 0, 0); b.surface.tex.needsUpdate = true; b.painted = b.list.ops; this.uploads++;
  }
  slide() {
    const b = this.window, range = this.range; if (b.scroll < b.top || b.scroll + b.h > b.top + b.H + 0.5) { if (b.list.virtual) this.relayout(); this.paintBody(); this.stale = false; }
    b.surface.tex.offset.y = 1 - (b.scroll - b.top + b.h) / b.H; b.thumb.visible = range > 0; b.fades[0].visible = b.scroll < range - 6; b.fades[1].visible = b.scroll > 6; const under = this.def.look === 'bar' ? BAR.bg : this.ui.C.card; b.fades.forEach(f => { f.material.color.set(under); f.material.opacity = this.ground; }); if (!range) return;
    const len = Math.max(px(2), b.h * b.h / b.height), y = b.y + (b.h - len) * (b.scroll / range); this.at(b.x + b.w + px(0.55), y + len / 2, 0.003, b.thumb.position); b.thumb.rotation.y = -b.thumb.position.x / this.R; b.thumb.scale.set(px(0.32) * this.m, len * this.m, 1); b.thumb.material.color.set(this.ui.C.muted);
  }
  get range() { const b = this.window; return b?.used ? Math.max(0, b.height - b.h) : 0; }
  get canScroll() { return this.visible && this.range > 0; }
  /** by in panel pixels, positive shows what is further down. */
  scrollBy(by) { if (!this.canScroll) return false; const b = this.window, was = b.scroll; b.scroll = clamp(b.scroll + by, 0, this.range); if (b.scroll === was) return false; if (this.mesh.visible && !this.stale) this.slide(); return true; }
  // ----- zones -----
  /** The zone at a pixel, and in `box` the part of it that shows. */
  zoneAt(x, y) {
    const b = this.window, l = this.list; if (!l || x < 0 || y < 0 || x > this.pw || y > this.ph) return null;
    if (b?.used && b.x != null && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { const bx = x - b.x, by = y - b.y + b.scroll; for (const z of b.list.zones) if (bx >= z.x && bx <= z.x + z.w && by >= z.y && by <= z.y + z.h) return z; return null; }
    for (const z of l.zones) if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z; return null;
  }
  zone(id) { return this.list?.zones.find(z => z.id === id) || (this.window?.used && this.window.list.zones.find(z => z.id === id)) || null; }
  /** Its place in panel pixels: [x, y, w, h] cut to the window, or null when scrolled away. */
  boxOf(z) { if (!z.inside) return [z.x, z.y, z.w, z.h]; const b = this.window, y0 = z.y + b.y - b.scroll, a = Math.max(y0, b.y), e = Math.min(y0 + z.h, b.y + b.h); return e - a < Math.min(z.h, px(0.8)) ? null : [z.x + b.x, a, z.w, e - a]; }
  part(z, x, y) { const b = this.window; if (z.inside) { x -= b.x; y -= b.y - b.scroll; } return { x: clamp((x - z.x) / z.w, 0, 1), y: clamp((y - z.y) / z.h, 0, 1) }; }
  drop() { this.surface?.dispose(); this.window?.surface?.dispose(); this.mesh.removeFromParent(); }
}

// ---------- the panel system -------------------------------------------------------------------
/**
 * createUi({ rig, icons, theme, run, menu, sub, pulled, shortcut, chipColor, cue, clip, system, closed })
 *   run(command, ctx)          every command a panel gives out
 *   menu(kind, ctx)            a button asks for a menu of menus.js ('main', 'background', 'gear', ...); main calls openMenu
 *   sub(load, path)            a submenu that has to be loaded; main calls setSub(path, items) when it is there
 *   pulled(what, intent)       a row was pulled out of its panel (phase start, move, end, cancel)
 *   frame: false            leaves the bars out, for the harness that shows one panel alone
 *   ctx = { panel, control, src, kind, at: [x, y, z] world }
 */
export function createUi(opts) {
  const { rig, icons = {}, theme = 'dark', panels: files = [] } = opts, group = new THREE.Group(); group.name = 'ui'; rig.add(group);
  const ui = { opts, icons, theme, C: THEMES[theme] || THEMES.dark, model: null, stage: 'head', low: false, mirror: false, still: false, kind: 'controller', moved: new Map(), typing: null, fingers: false, /** Of Settings: degrees higher, times larger, times further, and how much shows through. */ tune: { up: 0, size: 1, dist: 1, see: 0 }, near: () => ui.fingers && !!ui.typing && ui.stage === 'head' };
  const all = new Map(), list = [], dialogs = [], waits = new Map(), hovers = new Map(), drags = new Map(); let menus = [], note = null, waitId = 0;

  // ----- places that depend on other panels -----
  /** A headset, or a picture of one: the sides are short. A plain screen has room for everything. */
  ui.tight = () => ui.low || ui.stage !== 'screen';
  const atSide = p => p.slot === 'left' || p.slot === 'tool' || p.name === 'coach';
  ui.both = () => { const on = list.filter(p => atSide(p) && p.visible); return on.some(p => p.slot === 'left') && on.some(p => p.slot !== 'left'); };
  ui.beside = way => list.find(p => atSide(p) && p.visible && p.pw && p.raw && Math.sign(p.raw.az) === way) || null;
  ui.seen = name => { const p = all.get(name); return p?.visible && p.pw ? p : null; }; ui.chipUp = () => !!ui.seen('chip');
  ui.middle = () => {
    const f = free('raw'); for (const p of list) if (p.def.grab && seen(p) && p.raw && p.raw.el - p.ph / U / 2 < -12) { const w = p.pw / U * p.raw.fit / 2; if (p.raw.az < -8) f.left = Math.max(f.left, p.raw.az + w); if (p.raw.az > 8) f.right = Math.min(f.right, p.raw.az - w); } // a small card takes nothing of the view, but a notice goes beside it
    const l = f.left > -40, r = f.right < 40; return l === r ? 0 : l ? Math.min(12, (f.left + 45) / 2) : Math.max(-12, (f.right - 45) / 2); };
  /** The dock row: where p stands in it, and half its width, both in degrees of azimuth. */
  ui.rowAt = p => { const row = list.filter(q => q.base.row != null && (q === p || q.visible) && q.pw).sort((a, b) => a.base.row - b.base.row), k = 1 / Math.cos(PLACE.strip.el * DEG), all_ = row.reduce((a, q) => a + q.pw / U, 0) + ROW_GAP * Math.max(0, row.length - 1); let x = -all_ / 2, az = 0; for (const q of row) { const w = q.pw / U; if (q === p) az = (x + w / 2) * k; x += w + ROW_GAP; } return { az, half: Math.max(all_ / 2, 27) * k }; };
  const moves = p => p.base.row != null || p.base.flank || p.slot === 'toast' || p.name === 'chip' || atSide(p) || p.slot === 'dialog' || p.slot === 'center';
  function line() { for (const p of list) if (p.visible && p.pw && p.raw && moves(p)) { const s = p.spot(), w = p.raw; if (Math.abs(s.az - w.az) + Math.abs(s.el - w.el) + Math.abs(s.fit - w.fit) > 0.01) p.stand(); } }
  // ----- folded panels: small until a ray rests on them. Panels with the same fold name open together -----
  const folds = new Map(), under = new Map(); // fold name -> { open, since, until }, source -> panel
  const foldOf = name => { let f = folds.get(name); if (!f) folds.set(name, f = { open: false, since: 0, opened: 0, until: 0, met: new Map() }); return f; };
  ui.unfolded = name => foldOf(name).open;
  function unfold(name, ms = 0) { const f = foldOf(name), now = performance.now(); f.until = Math.max(f.until, now + (ms || STAYS)); if (!f.open) { f.open = true; f.opened = ms ? 0 : now; f.met.clear(); sync(); } }
  function breathe(now) {
    const on = new Set(); for (const p of under.values()) if (p.visible && p.def.fold) on.add(p.def.fold);
    for (const n of on) { const f = foldOf(n); f.since ||= now; if (f.open) f.until = Math.max(f.until, now + STAYS); else if (now - f.since >= POINTED) unfold(n); }
    for (const [n, f] of folds) { if (!on.has(n)) f.since = 0; if (f.open && now > f.until) { f.open = false; sync(); } }
  }

  // ----- registry -----
  function register(def) {
    for (const d of Array.isArray(def) ? def : [def]) {
      if (!d?.name || typeof d.layout !== 'function') throw new TypeError('ui.js: a panel needs a name and layout(l, m)'); if (d.slot && !PLACE[d.slot]) throw new TypeError(`ui.js: ${d.name}: there is no slot "${d.slot}". There are: ${Object.keys(PLACE).join(', ')}`);
      const old = all.get(d.name); if (old) { old.drop(); list.splice(list.indexOf(old), 1); } const p = new Panel(ui, d); all.set(d.name, p); list.push(p); group.add(p.mesh); p.state = d.state?.({}) || {};
    } sync();
  }
  const always = p => ['top', 'toolbar', 'strip', 'zoom', 'status', 'legend', 'minimap', 'left', 'center'].includes(p.slot);
  const dialog = () => dialogs[dialogs.length - 1] || null; ui.dialog = dialog;
  function shown(p) {
    const m = ui.model; if (!m) return false; if (p.slot === 'exit') return !!m.exit && !dialog() && !ui.typing; if (m.alone && !(m.alone !== true && p.slot === 'wrist' || m.alone === 'rest' && (p.name === 'toast' || p.slot === 'dialog') || m.alone !== true && (p.slot === 'menu' || p.slot === 'left' && m.picked))) return false; /* what was pressed there can be read, and its menu opens */ if (p.name === 'power') return !!m.S.power && !ui.typing; if (m.S.power && (p.slot === 'strip' || p.slot === 'toolbar')) return false; if (p.def.room ? p.def.room !== m.S.room : (m.S.room || 'graph') !== 'graph' && !EVERYWHERE.has(p.slot) && p.name !== 'chip' && p.name !== 'past') return false; if (p.name === 'keyboard') return !!ui.typing; if (p.name === 'echo') return !!ui.typing && (ui.near() ? ui.typing.panel.slot !== 'search' : !['search', 'dialog', 'center'].includes(ui.typing.panel.slot)); if (p.slot === 'menu') return menus.some(q => q.panel === p); if (p.name === 'toast') return !!note; if (p.name === 'chip' && note && m.S.chip?.kind === 'peek') return false; // one line under the graph, one thing on it
    if (p.slot === 'dialog') return dialog()?.panel === p; if (atSide(p) && ui.tight() && (dialog() || list.some(q => q.slot === 'search' && q.open))) return false; // a dialog or the search stands where they would show behind it
    if (ui.typing && (p.def.typing === 'hide' || ['minimap', 'legend', 'toolbar'].includes(p.slot))) return false; if (ui.typing && ui.low && p.slot === 'top') return false; if (p.def.show) return !!p.def.show(m); return always(p) ? p.def.auto !== false || p.open : p.open;
  }
  /** Shows and hides panels as the state says, and lays out the shown ones. */
  function sync() { for (const p of list) { const on = shown(p); if (on !== p.visible) { p.visible = on; if (!on) { p.mesh.visible = false; dropFor(p); } else { p.since = performance.now(); p.early.clear(); p.stand(); } } if (on) p.relayout(); } line(); tidyHover(); }
  function dropFor(p) { for (const [k, h] of hovers) if (h.panel === p) hovers.delete(k); if (tip.panel === p) hideTip(); }
  function refresh(model = ui.model) { ui.model = model; if (model) sync(); }
  function relay(p) { if (p.visible) p.relayout(); if (moves(p)) line(); tidyHover(); }

  function open(name, args = {}) {
    const p = all.get(name); if (!p) return false; if (p.slot === 'dialog') { ask(name, args); return true; }
    if (ONE_AT_A_TIME.has(p.slot)) for (const q of list) if (q !== p && q.slot === p.slot && q.open) close(q.name); if (!p.open) { p.open = true; if (p.def.fresh) reset(p, args); } p.args = args; sync(); return true;
  }
  function reset(p, args) { p.args = args; p.state = p.def.state?.(args) || {}; p.fields.clear(); p.given.clear(); p.info.clear(); if (p.window) p.window.key = null; }
  function close(name) { const p = all.get(name); if (!p) return false; if (p.slot === 'dialog') { const d = dialogs.find(q => q.panel === p); if (d) answer(null, d); return !!d; } if (!p.open) return false; if (ui.typing?.panel === p) blur(); p.open = false; sync(); return true; }
  const toggle = (name, args) => (all.get(name)?.open ? (close(name), false) : open(name, args));

  // ----- dialogs. ask() is what ops.env.ask needs: null when it was closed -----
  function ask(name, args = {}) {
    const p = all.get(name); if (!p || p.slot !== 'dialog') return Promise.resolve(null); const twice = dialogs.find(d => d.panel === p); if (twice) answer(null, twice); closeMenu(); blur(); reset(p, args);
    return new Promise(done => { dialogs.push({ panel: p, name, args, done }); all.get('toast').stand(); sync(); });
  }
  function answer(value, d = dialog()) { if (!d) return; if (ui.typing?.panel === d.panel) { ui.typing = null; } dialogs.splice(dialogs.indexOf(d), 1); all.get('toast').stand(); sync(); d.done(value ?? null); opts.closed?.(d.name); }
  /** Asks before it throws edits away: a dialog sets l.state.dirty. */
  async function leave(d = dialog()) { if (!d) return; if (d.panel.state?.dirty && all.has('confirm')) { const sure = await ask('confirm', { title: 'Discard your changes?', text: d.panel.state.dirtyText || 'What you typed here is not saved.', ok: 'Discard', cancel: 'Keep editing', danger: true }); if (!sure) return; } if (dialogs.includes(d)) answer(null, d); }

  // ----- menus -----
  const MENU_W = [17, 30], menuDef = i => ({
    name: i ? 'menu' + i : 'menu', slot: 'menu', pad: 0.5, size: () => [menus[i]?.width || 20, menus[i] ? tall(menus[i]) : 10],
    layout(l) {
      const e = menus[i]; if (!e) return; if (e.title) { l.put(e.title, l.x + 0.5, l.y + 1.2, { size: T.small, weight: 600, color: ui.C.muted, w: l.w - 1 }); l.y += 2.3; }
      if (e.filter) l.search('filter', { placeholder: 'Filter', change: () => undefined }); const q = e.filter ? l.value('filter').trim().toLowerCase() : '', items = q ? e.items.filter(it => it.type === 'item' && it.label.toLowerCase().includes(q)) : e.items, press = it => it.sub ? { do: () => { openSub(i, it); }, on: e.sub === it.id } : { do: ev => runItem(it, ev) }, cut_ = halves(e);
      if (cut_) return void l.columns([1, 1], [q => (q || l).menu(e.items.slice(0, cut_), press), q => (q || l).menu(e.items.slice(cut_), press)]);
      l.scroll(e.key + q, b => { b.menu(items, press); if (!items.length) b.empty(q ? 'No match' : 'Nothing here'); });
    },
  });
  const panelOf = i => { const name = i ? 'menu' + i : 'menu'; if (!all.has(name)) register(menuDef(i)); return all.get(name); };
  function wide(items, title, least = 0) { let w = Math.max(MENU_W[0], least, title ? measure(title, px(T.small), 600) / U + 3 : 0); const pic = items.some(i => i.icon) ? 2.5 : 0; for (const it of items) if (it.label) w = Math.max(w, measure(it.label, px(T.body), 400) / U + pic + 2.8 + (it.right ? measure(String(it.right), px(T.small), 500) / U + 0.8 : 0) + (it.sub ? 1.7 : 0) + (it.run ? (ui.opts.shortcut?.(it.run.cmd, ui.kind)?.length || 0) * 0.6 + 0.6 : 0)); return Math.min(MENU_W[1], Math.ceil(w)); }
  /** As high as its rows. One that is too long ends half way down a row, so it is seen to go on. */
  const TALL = MENU_EL[1] - MENU_EL[0], rowsOf = items => items.map(it => (it.type === 'sep' ? 0.5 : it.type === 'header' ? 2.1 : 3.1)), headOf = e => 1.5 + (e.title ? 2.3 : 0) + (e.filter ? 4 : 0), high = items => rowsOf(items).reduce((a, h) => a + h, 0);
  /** A menu of its own that is too tall for one column stands in two, so that every row is in view. The second begins at a line or a heading where it can. 0: one column. */
  function halves(e) {
    if (e.path?.length || e.filter || !e.items.some(it => it.type === 'header' || it.type === 'sep')) return 0; const head = headOf(e), all_ = high(e.items); if (head + all_ <= TALL) return 0; let best = 0, least = Infinity;
    for (let i = 1; i < e.items.length; i++) { const t = Math.max(high(e.items.slice(0, i)), high(e.items.slice(i))), clean = e.items[i].type === 'header' || e.items[i - 1].type === 'sep'; if (head + t > TALL || e.items[i].type === 'sep' || e.items[i - 1].type === 'header') continue; const cost = t - (clean ? 9 : 0); if (cost < least) { least = cost; best = i; } } return best;
  }
  const room = (e, least = 0) => { const at = halves(e); if (!at) return wide(e.items, e.title, least); const one = Math.min(20, Math.max(wide(e.items.slice(0, at)), wide(e.items.slice(at)))); return Math.max(least, one * 2 + 0.6); };
  const tall = e => {
    const head = headOf(e), rows = rowsOf(e.items), all_ = head + (high(e.items) || 2.4), two = halves(e); if (two) return head + Math.max(high(e.items.slice(0, two)), high(e.items.slice(two))); if (all_ <= TALL) return all_;
    let h = head, at = head; for (let i = 0; i < rows.length; i++) { if (rows[i] === 3.1 && h + 1.7 <= TALL) at = h + 1.7; h += rows[i]; } return at;
  };
  /**
   * openMenu({ items, title, at: [x, y, z] world, kind, filter, width }). It opens 3° right of the point and in front of it, inside
   * ±38° and MENU_EL. Panel names are menu, menu1, menu2, so input.js knows them.
   */
  const menuEl = (el, h) => clamp(el, MENU_EL[0] + h / 2, Math.max(MENU_EL[0] + h / 2, MENU_EL[1] - h / 2));
  const WAIT = () => [{ id: 'wait', type: 'item', label: 'Counting…', disabled: true, reason: 'Still counting' }];
  function openMenu({ items, load = null, title = null, at = null, ray = null, filter = false, width = 0, kind = null, from = null, sub = null, loose = false }) { // sub: the row whose submenu opens with it. loose: a press elsewhere closes it and still counts. load: rows that come later, through setSub([], rows)
    hideTip(); closeMenu(true); if (load) { items = WAIT(); width ||= 20; } const p = panelOf(0), e = { items, load, title, filter, kind, from, loose, path: [], sub: null, key: 'menu' + ++waitId, width: 0, panel: p }; e.width = width || room(e); menus = [e]; reset(p, {}); const h = tall(e), s = at ? sphere(at) : { az: 0, el: 0, dist: 1 }; const k = ui.stage === 'screen' ? [0.86, 0.83, 0.82] : ui.stage === 'eyes' ? [0.85, 0.88, 0.85] : [1, 1, 1]; if (ui.stage !== 'screen') for (let i = 0; i < 3; i++) k[i] *= ui.tune.size;
    let a0 = s.az, a1 = s.az; if (ray) { toGroup(ray); const D = clamp(s.dist - 0.08, 0.6, 0.92), b = o1.dot(d1), q = b * b - o1.lengthSq() + D * D; if (q > 0) { o1.addScaledVector(d1, Math.sqrt(q) - b); const az = Math.atan2(o1.x, -o1.z) / DEG; if (Math.abs(az - s.az) < 25) { a0 = Math.min(a0, az); a1 = Math.max(a1, az); } } } // where the ray passes the menu: the hand is not at the eye, and no row may open under it
    const beside = sub && items.find(q => q.id === sub && q.sub && !q.disabled), left = beside ? (a1 / k[0] + 3 + e.width + 20 > 50 ? -1 : 1) : a1 / k[0] + 3 + e.width > 38 ? -1 : 1; p.at0 = { az: clamp((left > 0 ? a1 : a0) / k[0] + left * (3 + e.width / 2), -38 + e.width / 2, 38 - e.width / 2), el: menuEl(s.el / k[1] - h / 2 + 2, h) }; p.base.dist = p.R = clamp(s.dist - 0.08, 0.6, 0.92); p.m = p.R * DEG / U; p.dist0 = null; p.shape = null; sync(); if (load) opts.sub?.(load, []); if (beside) openSub(0, beside, left);
  }
  function openSub(i, it, way = 0) { // way: the side to open on, away from the node; 0: right if there is room
    const e = menus[i]; if (!e) return; const again = e.sub === it.id; cut(i + 1); if (again) { e.sub = null; sync(); return; } e.sub = it.id;
    const path = [...e.path, it.id], load = !Array.isArray(it.sub), items = load ? WAIT() : it.sub, p = panelOf(i + 1), s = { items, title: null, filter: false, path, sub: null, key: 'menu' + ++waitId, width: Math.max(wide(items), load ? 20 : 0), panel: p, load }; menus.push(s); reset(p, {});
    const a = e.panel.at0, off = (e.width + s.width) / 2 + 0.4, right = way ? way > 0 : a.az + off + s.width / 2 <= 40, h = tall(s), row = e.panel.boxOf(e.panel.zone(it.id) || { x: 0, y: 0, w: 0, h: 0 }), y = row ? a.el + (e.panel.ph / 2 - row[1]) / U : a.el;
    p.at0 = { az: right ? a.az + off : a.az - off, el: menuEl(y - h / 2 + 0.6, h) }; p.base.dist = p.R = Math.max(0.5, e.panel.R - 0.02); p.m = p.R * DEG / U; p.dist0 = null; p.shape = null; sync(); if (load) opts.sub?.(it.sub, path);
  }
  /** The rows of a loaded submenu. A late answer for a closed one is dropped. */
  function setSub(path, items) { const e = menus.find(q => q.path.join('/') === path.join('/') && q.load); if (!e) return false; e.items = items; e.width = room(e); e.key = 'menu' + ++waitId; const p = e.panel, h = tall(e), t = p.at0.el + tall({ title: e.title, items: [{ type: 'item' }] }) / 2; p.at0 = { ...p.at0, el: menuEl(t - h / 2, h) }; sync(); return true; }
  /** New rows for the open menu after a `keep` row, with the same submenus open. */
  function setMenu(items) { if (!menus.length) return; menus[0].items = items; for (let i = 1; i < menus.length; i++) { const it = menus[i - 1].items.find(q => q.id === menus[i - 1].sub); if (!it) { cut(i); break; } if (Array.isArray(it.sub)) menus[i].items = it.sub; } sync(); }
  function cut(i) { for (const e of menus.splice(i)) { if (ui.typing?.panel === e.panel) blur(); } }
  function closeMenu(quiet) { if (!menus.length) return false; cut(0); if (!quiet) sync(); return true; }
  function runItem(it, ev) { const from = menus[0]?.from; if (!it.keep) closeMenu(); const r = it.do ? it.do(ev) : it.run; result(r, from || menus[0]?.panel, ev); if (from) relay(from); }

  // ----- toasts and tooltips -----
  /** toast('text') or toast({ text, ms, error, action: { label, run } }). ms 0 stays until the next one; '' closes it. */
  function toast(n, ms) { const o = typeof n === 'string' ? { text: n, ms } : n || {}; note = o.text ? { ...o, text: flat(o.text, 300), left: o.ms === 0 ? Infinity : (o.ms || (o.action ? 6000 : o.error ? 5000 : 2200)) / 1000 } : null; sync(); }
  const toastSize = () => { const wide = 34 - (note?.action ? 9 : 0) - 2.4, r = wrap(note?.text || '', wide * U, px(T.body), 500, 3), w = Math.max(...r.lines.map(s => measure(s, px(T.body), 500))) / U + 2.6; return { lines: r.lines, text: w, w: w + (note?.action ? List.keyWidth({ label: note.action.label }) + 0.4 : 0), h: Math.max(note?.action ? 4 : 3.2, r.lines.length * 1.75 + 1.3) }; };
  const toastDef = { name: 'toast', slot: 'toast', look: 'none', pad: 0, size: () => { const s = toastSize(); return [Math.ceil(s.w * 2) / 2, s.h]; }, layout(l) {
    const s = toastSize(), w = l.pw; l.box(0.06, 0.06, w - 0.12, l.ph - 0.12, { r: 0.6, fill: '#323232', line: note?.error ? ui.C.coral : BAR.line, lw: note?.error ? 0.12 : 0.07 }); s.lines.forEach((t, i) => l.put(t, 1.3, l.ph / 2 + (i - (s.lines.length - 1) / 2) * 1.75, { color: '#ffffff', weight: 500, w: s.text }));
    if (note?.action) { const label = note.action.label.toUpperCase(), aw = List.keyWidth({ label }); l.put(label, w - aw / 2 - 0.5, l.ph / 2, { color: '#8ab4ff', weight: 600, size: T.label, align: 'center' }); l.zone('action', w - aw - 0.9, 0.2, aw + 0.7, l.ph - 0.4, { do: () => { const r = note.action.run; note = null; setTimeout(sync); return r; } }); }
  } };
  const tip = { surface: null, mesh: null, text: '', panel: null };
  function showTip(p, z, text, keys = null) {
    if (!text) return hideTip(); const W = px(26), H = px(6.6); if (!tip.mesh) { tip.surface = new Surface(W, H); tip.mesh = new THREE.Mesh(new THREE.PlaneGeometry(26 * DEG, 6.6 * DEG), basic({ map: tip.surface.tex, alphaTest: 0.01, depthTest: false, depthWrite: false })); tip.mesh.name = 'ui-tip'; tip.mesh.renderOrder = 40; group.add(tip.mesh); }
    const b = p.boxOf(z); if (!b) return hideTip(); const all = text + '|' + (keys || '') + ui.theme;
    if (tip.text !== all) { tip.text = all; const l = new List(bareHost({ C: ui.C }), 26, 6.6, { pad: 0 }), kw = keys ? measure(keys, px(T.small), 500) / U + 1 : 0, { lines } = wrap(text, (23.6 - kw) * U, px(T.label), 500, 3), tw = Math.max(...lines.map(s => measure(s, px(T.label), 500))) / U + kw + 1.6, h = lines.length * 1.6 + 1, y = 3.3 - h / 2, x = 13 - tw / 2; l.box(x, y + 0.06, tw, h - 0.12, { r: 0.4, fill: '#111317', line: BAR.line }); lines.forEach((s, i) => l.put(s, x + 0.8, y + 0.5 + (i + 0.5) * 1.6, { size: T.label, weight: 500, color: '#ffffff' })); if (keys) l.put(keys, x + tw - 0.7, y + 0.5 + 0.8, { size: T.small, weight: 500, color: '#9fdcd7', align: 'right' }); const g = tip.surface.g; g.clearRect(0, 0, W, H); drawOps(g, l.ops, ui.icons, -1e9, 1e9); tip.surface.tex.needsUpdate = true; tip.tw = tw; tip.th = h; }
    // Beside a panel at the side and beside wide rows, under the dock, and over everything else: never on the row above or below.
    const bar = p.base.level, wide = !bar && b[2] > p.pw * 0.45, side = p.base.side || p.slot === 'menu' || wide, way = p.where.az > 8 ? -1 : 1, low = bar && (p.base.row != null || !!p.base.flank), half = px(tip.tw / 2 + 0.6), high = px(tip.th / 2 + 0.35);
    p.at(side && !bar ? (way > 0 ? p.pw + half : -half) : clamp(b[0] + b[2] / 2, bar ? -1e4 : half, bar ? 1e4 : p.pw - half), side && !bar ? b[1] + b[3] / 2 : low ? p.ph + high : (bar ? 0 : b[1]) - high, 0.02, v1).applyMatrix4(p.mesh.matrix);
    tip.mesh.scale.setScalar(v1.length() * p.where.fit); tip.mesh.position.copy(v1); tip.mesh.rotation.set(Math.asin(v1.y / v1.length()), Math.atan2(-v1.x, -v1.z) * p.where.turn, 0, 'YXZ'); tip.mesh.visible = true; tip.panel = p; tip.zone = z.id; tip.why = text === z.off ? text : null; tip.left = 6;
  }
  function hideTip() { if (tip.mesh) tip.mesh.visible = false; tip.panel = null; }

  // ----- typing -----
  function focus(p, id, at = null) {
    if (!p.fields.has(id)) return false; const t = ui.typing; if (!t || t.panel !== p || t.id !== id) { if (t) commit(t); const f = p.fields.get(id); ui.typing = { panel: p, id, layer: 'letters', shift: false, from: f.value }; if (at?.line == null) p.fields.set(id, placeCaret(f, 1e6, 1e6)); }
    if (at?.line != null) p.fields.set(id, placeCaret(p.fields.get(id), at.line, at.column, p.fields.get(id).kind === 'area' ? at.columns ?? p.columns.get(id) : Infinity)); sync(); for (const q of list) if (q.visible && q.base.near) q.stand(); return true;
  }
  function commit(t) { flushWait(t.panel, t.id); const o = t.panel.info.get(t.id), f = t.panel.fields.get(t.id); if (!o || !f) return; if (o.commit && f.value !== t.from) { result(o.commit(f.value), t.panel, {}); } t.panel.given.delete(t.id); }
  function blur() { const t = ui.typing; if (!t) return false; ui.typing = null; commit(t); sync(); for (const q of list) if (q.visible && q.base.near) q.stand(); return true; }
  /** One key: a KeyAct of text.js. Also for a real keyboard: ui.key(fromKeyboard(event)). False when no field is open. */
  function key(act) {
    const t = ui.typing; if (!t || !act) return false; const p = t.panel, f = p.fields.get(t.id), o = p.info.get(t.id) || {}; if (!f) { ui.typing = null; sync(); return false; }
    if (act.t === 'layer') { if (act.layer === 'letters' && t.layer === 'letters') t.shift = !t.shift; else { t.layer = act.layer; t.shift = false; } relay(all.get('keyboard')); return true; }
    if (act.t === 'system') { opts.system?.(f, text => setField(p, t.id, text)); return true; } if (act.t === 'close') { blur(); return true; } if (act.t === 'token') t.layer = t.layer === 'letters' ? t.layer : 'cypher';
    const { field: next, event } = pressKey(f, act, { clip: opts.clip?.() || '', columns: p.columns.get(t.id) ?? Infinity }); p.fields.set(t.id, next); if (t.shift && act.t === 'char') t.shift = false;
    if (f.kind !== 'area' && (act.t === 'up' || act.t === 'down')) { if (o.arrow) result(o.arrow(act.t === 'up' ? -1 : 1), p, {}); }
    if (event === 'enter') { flushWait(p, t.id); if (o.enter) result(o.enter(next.value), p, {}); if (o.commit) blur(); } else if (event === 'changed') changed(p, t.id, o, next); relay(p); relay(all.get('keyboard')); relay(all.get('echo')); return true;
  }
  function changed(p, id, o, f) { if (!o.change) return; const k = p.name + '/' + id; if (!o.wait) { result(o.change(f.value), p, {}); return; } waits.set(k, { left: o.wait / 1000, p, id }); }
  function flushWait(p, id) { const k = p.name + '/' + id, w = waits.get(k); if (!w) return; waits.delete(k); const o = p.info.get(id); if (o?.change) result(o.change(p.fields.get(id)?.value ?? ''), p, {}); }
  function setField(p, id, value) { const f = p.fields.get(id), o = p.info.get(id) || {}; if (!f) return false; const next = newField(id, { value, max: f.max, kind: f.kind, placeholder: f.placeholder }); p.fields.set(id, next); if (next.value !== f.value) { changed(p, id, o, next); if (o.commit && !(ui.typing?.panel === p && ui.typing.id === id)) result(o.commit(next.value), p, {}); } relay(p); return true; }
  const kindOf = t => t.panel.fields.get(t.id)?.kind || 'line';
  const rows = () => { const t = ui.typing; return t ? keys(kindOf(t) === 'number' ? 'digits' : t.layer, { kind: kindOf(t), shift: t.shift, clip: !!opts.clip?.(), system: !!opts.system }) : []; };
  const keyboardDef = {
    name: 'keyboard', slot: 'keyboard', pad: 0.6, size: () => { const pitch = ui.near() ? NEAR.pitch : 3.62, r = rows(), w = Math.max(...r.map(q => q.reduce((a, k) => a + k.w, 0)), 5); return [w * pitch + 1.2, r.length * pitch + 1.2]; },
    layout(l) { const near = ui.near(); l.keyboard(rows(), k => { key(k.act); }, { pitch: near ? NEAR.pitch : 3.62, gap: near ? NEAR.pitch * 0.3 : 0.4, shift: ui.typing?.shift }); },
  };
  // What is being typed, right above the keys, when its panel stands to the side.
  const echoDef = { name: 'echo', slot: 'echo', pad: 0.5, size: [44.6, 4.3], layout(l) {
    const t = ui.typing, f = t?.panel.fields.get(t.id); if (!f) return; const o = t.panel.info.get(t.id) || {}, a = f.kind === 'area' ? f.value.lastIndexOf('\n', f.caret - 1) + 1 : 0, z = f.value.indexOf('\n', f.caret), value = f.kind === 'area' ? f.value.slice(a, z < 0 ? undefined : z) : f.value;
    l.textBox({ value, caret: f.caret - a }, true, l.x, 0.5, l.w, 3.3, { placeholder: o.label || o.placeholder });
  } };

  // ----- what a press gives back -----
  const place = (p, z) => { const b = z && p.boxOf(z); if (!b) return null; p.at(b[0] + b[2] / 2, b[1] + b[3] / 2, 0, v1).applyMatrix4(p.mesh.matrix).applyMatrix4(group.matrixWorld); return v1.toArray(); };
  function result(r, p, ev = {}) {
    if (!r) return; if (Array.isArray(r)) { r.forEach(q => result(q, p, ev)); return; } const ctx = { panel: p?.name ?? null, control: ev.control ?? null, src: ev.src ?? null, kind: ev.kind || ui.kind, at: ev.at || null, count: ev.count || 1 };
    if (r.cmd) opts.run?.(r, ctx); else if ('answer' in r) { const d = dialogs.find(q => q.panel === p); if (d) answer(r.answer, d); } else if (r.menu) openMenu({ items: r.menu, title: r.title, filter: r.filter, width: r.w ? Math.max(17, Math.min(30, Math.ceil(r.w))) : 0, at: ev.at, from: p }); else if (r.open) opts.menu?.(r.open, ctx);
    else if (r.focus) focus(p, r.focus, r); else if (r.field) setField(p, r.field, r.value); else if (r.key) key(r.key); else if (r.close) shut(p); else if (typeof r.then === 'function') r.then(q => { result(q, p, ev); relay(p); }, () => {});
  }
  function shut(p) { if (p.slot === 'menu') { closeMenu(); return; } if (p.slot === 'dialog') { leave(dialogs.find(d => d.panel === p)); return; } const c = p.def.closeWith; if (c) result(typeof c === 'function' ? c(ui.model) : c, p, {}); else if (p.slot === 'tool') opts.run?.({ cmd: 'panel', args: { name: p.name } }, { panel: p.name, control: 'close', src: null, kind: ui.kind, at: null }); else { close(p.name); opts.closed?.(p.name); } }
  /** A panel with `calm` hears no press in its first ms: it may have opened under a finger. Nothing happens then, and nothing sounds. */
  const calm = p => !!p.def.calm && performance.now() - p.since < p.def.calm;
  function pressZone(p, z, e) {
    if (calm(p) || p.early.delete(e.src)) return { did: 'nothing' };
    if (menus.length && p.slot !== 'menu' && p.slot !== 'keyboard') { const loose = menus[0].loose; closeMenu(); if (!loose) return { did: 'closed' }; } // a press outside a menu only closes it, unless the menu came with a selection
    if (p.def.fold && e.src != null && !z.live && performance.now() - foldOf(p.def.fold).opened < SETTLES) return { did: 'nothing' }; // it has just opened: what stands under the ray now was not there when the press began
    if (p.def.fold && e.src != null && !z.live && foldOf(p.def.fold).met.get(e.src) === z.id) { foldOf(p.def.fold).met.set(e.src, null); return { did: 'nothing' }; } // it opened under a resting ray, so nobody chose this row; the next press counts
    if (z.off) { opts.cue?.('refused', e); p.shake = 0.22; if (typeof z.off === 'string') showTip(p, z, z.off); return { did: 'refused', refused: z.off }; }
    if (ui.typing && p.slot !== 'keyboard' && !(ui.typing.panel === p) && p.slot !== 'menu') blur(); if (!z.do) return { did: 'nothing' };
    if ((beside(p) && p.slot !== 'zoom' && !WORKS_ON.has(z.id)) || (p.slot === 'strip' && z.id === dialog()?.name)) { // the wearer goes on to something else, so the dialog makes room. The key that opened it only closes it
      const d = dialog(), same = z.do.cmd === 'dialog' && z.do.args?.name === d.name; leave(d); if (same || dialogs.includes(d)) { opts.cue?.('press', e); return { did: same ? 'closed' : 'asked' }; }
    }
    hideTip(); const at = e.at || place(p, z), ev = { count: 1, repeated: 0, x: 0.5, y: 0.5, ...e, at, control: z.id }, r = typeof z.do === 'function' ? z.do(ev) : z.do; opts.cue?.('press', e); result(r, p, ev); relay(p); return { did: 'pressed', panel: p.name, control: z.id };
  }

  // ----- pointing -----
  const o1 = new THREE.Vector3(), d1 = new THREE.Vector3(), out = new THREE.Vector3(), inverse = new THREE.Matrix4(), best = new THREE.Vector3();
  const toGroup = ray => { inverse.copy(group.matrixWorld).invert(); o1.fromArray(ray.o).applyMatrix4(inverse); d1.fromArray(ray.d).transformDirection(inverse); };
  function sphere(world) { v3.fromArray(world).applyMatrix4(inverse.copy(group.matrixWorld).invert()); const r = v3.length() || 1; return { az: Math.atan2(v3.x, -v3.z) / DEG, el: Math.asin(v3.y / r) / DEG, dist: r }; }
  const MODAL = new Set(['dialog', 'menu', 'keyboard', 'echo', 'toast', 'strip']);
  /** The bars and the displays on the wrists stay alive beside a dialog that only offers something (`beside` in its definition). One that asks something waits for its answer. */
  const BARS = new Set(['top', 'toolbar', 'zoom', 'status', 'legend', 'wrist']), WORKS_ON = new Set(['undo', 'redo', 'shot', 'fit']);
  const beside = p => BARS.has(p.slot) && !!dialog()?.panel.def.beside, blocked = p => !!dialog() && !MODAL.has(p.slot) && !beside(p);
  /**
   * What a ray { o, d } (world) meets: { panel, zone, x, y, dist, point } or null. Pass `into` to reuse one object for each hand.
   * x and y are panel pixels. A dialog makes the other panels deaf, but they still stop the ray.
   */
  // A notice does not stand in the way of a node, only its button does.
  function hit(ray, into = {}, skip = null) { // skip: a panel that this ray never means
    if (!group.visible) return null; toGroup(ray); let found = null, near = Infinity, top = -1;
    for (const p of list) { if (!p.visible || !p.mesh.visible || p.name === 'echo' || p === skip || !p.meet(o1, d1, out)) continue; if (out.x < 0 || out.y < 0 || out.x > p.pw || out.y > p.ph) continue; const t = out.z, o = p.base.first ? 2 : p.base.over ? 1 : 0; if (o < top || (o === top && t >= near)) continue; if ((p.def.look === 'none' || p.def.passing) && !p.zoneAt(out.x, out.y)) continue; found = p; near = t; top = o; best.copy(out); }
    if (!found) return null; into.panel = found; into.x = best.x; into.y = best.y; into.zone = blocked(found) ? null : found.zoneAt(best.x, best.y); into.dist = near; const pt = into.point || (into.point = [0, 0, 0]); for (let i = 0; i < 3; i++) pt[i] = ray.o[i] + ray.d[i] * near; return into;
  }
  /** The Target of interfaces 7.1 for a hit. One object for each control, so it is made once and not each frame. */
  function target(h) {
    const p = h.panel, z = h.zone, scrolls = !blocked(p) && p.canScroll; if (!z) { const drag = scrolls ? 'scroll' : 'none', b = p.blank; return b?.drag === drag ? b : (p.blank = { on: 'panel', key: `panel/${p.name}/`, id: null, ids: [], kind: null, panel: p.name, control: null, drag, off: false }); }
    const drag = z.move ? 'move' : z.slide ? 'slide' : z.pull ? 'row' : scrolls ? 'scroll' : 'none'; if (z.target?.drag === drag) return z.target; return z.target = { on: 'panel', key: `panel/${p.name}/${z.id}`, id: null, ids: [], kind: null, panel: p.name, control: z.id, drag, off: !!z.off, out: z.out };
  }
  const fingersAt = new Map();
  /** For hands: { hit, depth, side } when the finger tip (world) is within 5 cm of a panel nearer than 0.6 m to the head. */
  function poke(src, tipAt) {
    v3.fromArray(tipAt).applyMatrix4(inverse.copy(group.matrixWorld).invert()); let found = null, close = 0.05, x = 0, y = 0, depth = 0; const tx = v3.x, ty = v3.y, tz = v3.z;
    for (const p of list) { if (!p.visible || !p.mesh.visible || p.name === 'echo' || p.where.dist > (p.base.free ? 0.8 : 0.6) || blocked(p) || p.def.passing) continue; v1.set(tx, ty, tz).applyMatrix4(p.inv); p.back(v1, out); if (p.base.free) out.z *= p.where.fit; if (out.x < 0 || out.y < 0 || out.x > p.pw || out.y > p.ph || Math.abs(out.z) >= (p.base.first ? 0.05 : close)) continue; close = p.base.first ? 0 : Math.abs(out.z); found = p; x = out.x; y = out.y; depth = out.z; }
    if (!found) { fingersAt.delete(src); return null; } let f = fingersAt.get(src); if (!f || f.panel !== found || depth <= 0) fingersAt.set(src, f = { panel: found, x, y }); const z = found.zoneAt(x, y); return { hit: { ...target({ panel: found, zone: z }), dist: Math.max(0, -depth), point: [...tipAt] }, depth, side: Math.hypot(x - f.x, y - f.y) * found.m * (found.base.free ? found.where.fit : 1) };
  }
  const spotOn = (p, point) => { v3.fromArray(point).applyMatrix4(inverse.copy(group.matrixWorld).invert()).applyMatrix4(p.inv); return p.back(v3, out); };

  // ----- dragging -----
  function drag(i) {
    const p = all.get(i.hit.panel); if (!p) return null; const id = i.src + '/' + i.id; let g = drags.get(id);
    const aim = () => { if (i.via === 'poke' || i.via === 'near') return spotOn(p, i.reach); toGroup(i.ray); return p.meet(o1, d1, out) ? out : null; };
    if (i.phase === 'start') {
      if (calm(p) || p.early.has(i.src)) return null; const z = i.hit.control ? p.zone(i.hit.control) : null; g = { p, z, control: i.hit.control, verb: i.verb, mode: i.verb === 'row' ? 'pull' : i.verb, y: null, pull: z?.pull || null }; drags.set(id, g); hideTip(); if (g.mode === 'panel') { g.from = grabbed(i); g.at = { ...p.where }; opts.cue?.('grab', i); } if (g.mode === 'scroll') { const a = aim(); g.y = a?.y ?? null; return { did: 'scroll' }; }
    } if (!g) return null; const end = i.phase === 'end' || i.phase === 'cancel'; if (end) drags.delete(id);
    if (g.mode === 'scroll') { if (end) return { did: 'scroll' }; const a = aim(); if (a) { if (g.y !== null) p.scrollBy(g.y - a.y); g.y = a.y; } return { did: 'scroll' }; }
    if (g.mode === 'slide') { const z = p.zone(g.control); if (!z?.slide) return null; const a = i.phase === 'cancel' ? null : i.phase === 'start' && i.hit.point ? spotOn(p, i.hit.point) : aim(); if (a) { const b = p.window; g.q = clamp((a.x - (z.inside ? b.x : 0) - z.slide.x) / z.slide.w, 0, 1); g.r = clamp((a.y - (z.inside ? b.y - b.scroll : 0) - z.y) / z.h, 0, 1); } const phase = i.phase === 'start' ? 'move' : i.phase; result(z.slide.move(g.q ?? 0, phase, g.r), p, {}); relay(p); return { did: 'slide' }; }
    if (g.mode === 'panel') { if (!end) carry(p, g, grabbed(i)); else { p.shape = null; p.stand(); opts.cue?.('drop', i); } return { did: 'panel' }; }
    if (g.mode === 'pull') { opts.pulled?.(g.pull, i); return { did: 'pull', pull: g.pull }; } return null;
  }
  // The point that is held: where the ray met the panel, at the distance it had then. Moving the hand forward pushes 2.5 times as far.
  function grabbed(i) { const w = i.hit.dist || 1, o = i.ray.o, d = i.ray.d; v1.fromArray(i.from.o); const g0 = v1.applyMatrix4(inverse.copy(group.matrixWorld).invert()).length(); v2.fromArray(o).applyMatrix4(inverse); const push = clamp((v2.length() - g0) * 1.5, -w * 0.7, 1); return sphere([o[0] + d[0] * (w + push), o[1] + d[1] * (w + push), o[2] + d[2] * (w + push)]); }
  function carry(p, g, now) { const a = { az: g.at.az + now.az - g.from.az, el: clamp(g.at.el + now.el - g.from.el, -55, 55), dist: clamp(g.at.dist + now.dist - g.from.dist, 0.35, 2) }; ui.moved.set(p.slot === 'tool' || p.slot === 'dialog' ? p.slot : p.name, a); p.stand(); }
  /** Hangs a free panel at a place in the world, facing the eyes. Call it as often as the place changes: nothing is painted or built for it. */
  function hang(name, at, eye) { const p = all.get(name); if (!p) return; p.hung ||= { at: new THREE.Vector3(), eye: new THREE.Vector3() }; inverse.copy(group.matrixWorld).invert(); p.hung.at.fromArray(at).applyMatrix4(inverse); p.hung.eye.fromArray(eye).applyMatrix4(inverse); if (p.pw) p.hang(); }
  function panelsBack() { ui.moved.clear(); for (const p of list) { p.dist0 = null; p.stand(); } sync(); }

  // ----- the one entrance for intents -----
  function sideways(p, point, by) { const a = point && spotOn(p, point), b = p.window; const pick = (l, y) => l.sideways.filter(s => y == null || (y >= s.y && y <= s.y + s.h)).sort((q, r) => r.rank - q.rank)[0]; const inBody = b?.used && a && a.y >= b.y && a.y <= b.y + b.h; const s = (inBody && pick(b.list, a.y - b.y + b.scroll)) || (a && !inBody && pick(p.list, a.y)) || pick(p.list) || (b?.used && pick(b.list)); if (!s) return false; result(s.do(by), p, {}); relay(p); return true; }
  /** An intent of input.js whose hit is a panel. Gives { did, ... }, or null when it is not for the panels. */
  function handle(i) {
    ui.kind = i.kind === 'mouse' ? ui.kind : i.kind || ui.kind; const on = i.hit?.on === 'panel', p = on ? all.get(i.hit.panel) : null;
    if (i.type === 'hover') { if (p) under.set(i.src, p); else under.delete(i.src); const z = p && i.hit.control ? i.hit.control : null; if (z) hovers.set(i.src, { panel: p, control: z, down: false }); else hovers.delete(i.src); if (p?.def.fold && ui.unfolded(p.def.fold)) { const f = foldOf(p.def.fold); if (!f.met.has(i.src)) f.met.set(i.src, f.opened ? z : null); else if (f.met.get(i.src) !== z) f.met.set(i.src, null); } if (tip.panel && !(p === tip.panel && z === tip.zone)) hideTip(); return on ? { did: 'hover' } : null; }
    if (!p) return null; const z = i.hit.control ? p.zone(i.hit.control) : null;
    if (i.type === 'press') { if (calm(p)) p.early.add(i.src); else p.early.delete(i.src); const h = hovers.get(i.src); if (h) h.down = true; return { did: 'press' }; }
    if (i.type === 'dwell') { if (z && (!menus.length || p.slot === 'menu')) showTip(p, z, (typeof z.off === 'string' && z.off) || z.tip, z.do?.cmd && !z.off ? opts.shortcut?.(z.do.cmd, ui.kind) : null); return { did: 'tip' }; }
    if (i.type === 'tap' || i.type === 'repeat' || i.type === 'menu-run') {
      const h = hovers.get(i.src); if (h && i.type === 'tap') h.down = false; if (!z) { if (menus.length && p.slot !== 'menu' && p.slot !== 'keyboard') closeMenu(); return { did: 'nothing' }; } if (i.type === 'repeat' && !z.repeat) return { did: 'nothing' }; if (i.type === 'tap' && i.repeated && z.repeat) return { did: 'nothing' }; if (i.type === 'menu-run' && z.danger) return { did: 'nothing' };
      const at = i.hit.point ? spotOn(p, i.hit.point) : null, part = at ? p.part(z, at.x, at.y) : {}; return pressZone(p, z, { ...part, count: i.count || 1, repeated: i.type === 'repeat' ? i.n : 0, src: i.src, kind: i.kind, at: place(p, z) });
    }
    if (i.type === 'drag') { const h = hovers.get(i.src); if (h && (i.phase === 'end' || i.phase === 'cancel')) h.down = false; return drag(i); }
    if (i.type === 'stick') {
      if (i.verb === 'scroll') { if (z?.slide?.wheel) { result(z.slide.wheel(i.y * (i.dt || 1 / 72)), p, {}); relay(p); return { did: 'scroll' }; } p.scrollBy(i.y * (i.dt || 1 / 72) * 24 * U); return { did: 'scroll' }; }
      if (i.verb === 'columns') { if (i.phase === 'end') { p.side = 0; return { did: 'columns' }; } p.side = (p.side || 0) - (i.dt || 1 / 72); if (i.phase === 'start' || p.side <= 0) { p.side = i.phase === 'start' ? 0.4 : 0.18; const by = Math.sign(i.x); if (z?.slide) { result(z.slide.nudge(by), p, {}); relay(p); } else { const n = p.side; sideways(p, i.hit.point, by); p.side = Math.max(n, 0.35); } } return { did: 'columns' }; }
    }
    if (i.type === 'step' && i.verb === 'scroll') { p.scrollBy(i.by * px(6)); return { did: 'scroll' }; }
    if (i.type === 'menu') { if (!z?.menu) return null; const items = typeof z.menu === 'function' ? z.menu() : z.menu; if (!items?.length) return null; openMenu({ items, at: place(p, z), from: p }); return { did: 'menu' }; }
    if (i.type === 'close') return closeOne(p) ? { did: 'closed' } : null; return null;
  }
  /** Close, one step: menu, what is being typed, dialog, then the panel under the ray. Gives what it closed, or null. */
  function closeOne(p = null) {
    if (menus.length) { closeMenu(); return 'menu'; } if (ui.typing) { const q = ui.typing.panel; blur(); if (q.slot === 'search') { close(q.name); opts.closed?.(q.name); } return 'typing'; } if (dialog()) { leave(); return 'dialog'; }
    if (p && p.def.close !== false && ((p.def.title || p.slot === 'search') && p.open || p.def.closeWith && p.visible)) { shut(p); return p.name; } const s = list.find(q => q.slot === 'search' && q.open); if (s) { close(s.name); opts.closed?.(s.name); return s.name; } return null;
  }

  // ----- hover glow: its own small sheet for each hand, so pointing never uploads a texture -----
  const GLOW_F = 'uniform vec2 size; uniform float r; uniform float fill; uniform vec3 color; varying vec2 vUv;\nvoid main() { vec2 p = (vUv - 0.5) * size; vec2 d = abs(p) - (size - 0.008) * 0.5 + r; float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; float e = max(fwidth(s), 0.0002); float a = max((1.0 - smoothstep(-e, e, s)) * fill, 1.0 - smoothstep(0.0012, 0.0012 + e, abs(s))); if (a < 0.01) discard; gl_FragColor = vec4(color, a);\n#include <colorspace_fragment>\n}';
  const glows = [0, 1].map(() => { const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: GLOW_F, transparent: true, depthWrite: false, uniforms: { size: { value: new THREE.Vector2() }, r: { value: 0 }, fill: { value: 0.16 }, color: { value: new THREE.Color() } } })); g.visible = false; g.frustumCulled = false; g.name = 'ui-glow'; g.userData = { key: '' }; g.matrixAutoUpdate = false; group.add(g); return g; });
  function paintGlow() {
    let n = 0; for (const [, h] of hovers) { if (n > 1) break; const { panel: p } = h, z = p.visible && p.mesh.visible && !blocked(p) ? p.zone(h.control) : null, b = z && !p.covered && (!z.move || p.def.grab) && !z.off && (z.move || z.do || z.slide || z.menu || z.pull) ? p.boxOf(z) : null; if (!b) continue; const g = glows[n++], u = g.material.uniforms, k = p.m, e = 0.004 / k;
      if (g.userData.p !== p || g.userData.x !== b[0] || g.userData.y !== b[1] || g.userData.w !== b[2] || g.userData.h !== b[3] || g.userData.shape !== p.shape) { Object.assign(g.userData, { p, x: b[0], y: b[1], w: b[2], h: b[3], shape: p.shape }); const q = g.geometry.attributes.position, uv = g.geometry.attributes.uv; for (let i = 0; i < q.count; i++) { p.at(b[0] - e + uv.getX(i) * (b[2] + 2 * e), b[1] - e + (1 - uv.getY(i)) * (b[3] + 2 * e), 0.004, v3); q.setXYZ(i, v3.x, v3.y, v3.z); } q.needsUpdate = true; u.size.value.set((b[2] + 2 * e) * k, (b[3] + 2 * e) * k); u.r.value = Math.min(z.r, b[2] / 2, b[3] / 2) * k; }
      g.matrix.copy(p.mesh.matrix); g.matrixWorldNeedsUpdate = true; g.renderOrder = p.order + 0.5; g.material.depthTest = !p.base.over; u.fill.value = z.move ? 0 : h.down ? 0.36 : 0.16; u.color.value.set(p.def.look === 'bar' ? '#2dd4bf' : ui.C.teal); g.visible = true; }
    for (; n < 2; n++) glows[n].visible = false;
  }
  function tidyHover() { for (const [k, h] of hovers) if (!h.panel.visible) hovers.delete(k); }

  // ----- each frame -----
  function update(dt) {
    breathe(performance.now());
    for (const [k, w] of waits) { w.left -= dt; if (w.left <= 0) { flushWait(w.p, w.id); waits.delete(k); relay(w.p); } }
    if (note && (note.left -= dt) <= 0) { note = null; sync(); } if (tip.panel && ((tip.left -= dt) <= 0 || tip.why && tip.panel.zone(tip.zone)?.off !== tip.why)) hideTip(); // a reason goes with what it explained
    let next = null; for (const p of list) { if (p.wait > 0) p.wait -= dt; if (p.visible && p.stale && p.surface && p.wait <= 0 && (!next || p.order > next.order)) next = p; } if (next) next.paint(); // one panel a frame, so opening several never costs one long frame
    for (const p of list) {
      if (p.age < 1 && p.mesh.visible) { p.age = ui.still ? 1 : Math.min(1, p.age + dt * 7); p.mesh.scale.setScalar(p.where.fit * (0.95 + 0.05 * (1 - (1 - p.age) ** 3))); }
      if (p.shake > 0) { p.shake = Math.max(0, p.shake - dt); p.mesh.rotation.y = p.yaw + (ui.still ? 0 : Math.sin(p.shake * 60) * 0.3 * DEG * (p.shake / 0.22)); }
    } paintGlow();
  }
  function repaint() { forgetWidths(); for (const p of list) { p.painted = null; if (p.window) p.window.painted = null; } sync(); }
  function setTheme(t) { ui.theme = THEMES[t] ? t : 'dark'; ui.C = THEMES[ui.theme]; tip.text = ''; repaint(); }
  /** arrange({ stage: 'head' | 'screen' | 'eyes', low, mirror, hands, still, tune }): only what changes has to be given. */
  const setup = () => [ui.stage, ui.low, ui.mirror, ui.fingers, ui.tune.up, ui.tune.size, ui.tune.dist].join();
  function arrange(o) { const was = setup(), { see } = ui.tune; if (o.tune) ui.tune = { ...ui.tune, ...o.tune }; if (ui.tune.see !== see) repaint(); if (o.stage) ui.stage = o.stage; if (o.low !== undefined) ui.low = !!o.low; if (o.mirror !== undefined) ui.mirror = !!o.mirror; if (o.hands !== undefined) ui.fingers = !!o.hands; if (o.still !== undefined) ui.still = !!o.still; if (was === setup()) return; for (const p of list) if (p.pw) { p.dist0 = null; p.stand(); } sync(); }

  // ----- for main and for tests -----
  const seen = p => p?.visible && p.pw;
  /** The free window between the panels in degrees, for Fit and Locate: { left, right, bottom, top }. */
  function free(which = 'where') { const f = { left: -45, right: 45, bottom: ui.stage === 'screen' ? -40 : -34, top: ui.stage === 'screen' && ui.low ? 21.5 : 31 }; for (const p of list) { if (!seen(p) || !p[which] || p.slot === 'left' && ui.model?.S?.power /* it opens at each press, and stands clear of the picture: that is not to move */ || (typeof p.def.passing === 'function' ? p.def.passing(ui.model) : p.def.passing) || p.base.flank || p.base.free || ['menu', 'dialog', 'toast', 'center'].includes(p.slot)) continue; const s = p[which], q = p.raw, w = p.pw / U * s.fit / 2, h = p.ph / U * s.fit / 2; if (p.pw / U < 30 && (p.ph / U * q.fit / 2 > 9 || p.def.aside)) { if (q.az < -8) f.left = Math.max(f.left, s.az + w); if (q.az > 8) f.right = Math.min(f.right, s.az - w); } else if (Math.abs(q.az) < 26) { if (q.el > 8) f.top = Math.min(f.top, s.el - h); if (q.el < -12) f.bottom = Math.max(f.bottom, s.el + h); } } return f; }
  function buttonWorld(name, id) { const p = all.get(name), z = seen(p) && p.zone(id); group.updateWorldMatrix(true, false); return z ? place(p, z) : null; }
  function reveal(name, id) { const p = all.get(name); if (p?.def.fold) unfold(p.def.fold, 6000); const z = seen(p) && p.window?.used && p.window.list.zones.find(q => q.id === id); if (!z) return false; p.scrollBy(z.y + z.h / 2 - p.window.h / 2 - p.window.scroll); return true; }
  /** A corner or edge point of an open panel in the space of the rig; x and y run from -1 to 1. */
  function edge(name, x, y) { const p = all.get(name); return seen(p) ? p.at((x + 1) / 2 * p.pw, (1 - y) / 2 * p.ph).applyMatrix4(p.mesh.matrix) : null; }
  register([toastDef, keyboardDef, echoDef, menuDef(0), ...FRAME.filter(d => opts.frame !== false || d.slot === 'dialog'), ...files]);
  const fresh = () => { all.get('keyboard').state = {}; repaint(); }; if (typeof document !== 'undefined' && document.fonts && !document.fonts.check('500 20px GXRoboto')) Promise.all([400, 500, 600].map(w => document.fonts.load(`${w} 20px GXRoboto`))).then(fresh, () => {}); // text drawn before the web font arrives would keep the wrong face

  return {
    unfold, folded: name => { const f = all.get(name)?.def.fold; return !!f && !ui.unfolded(f); }, group, register, refresh, update, setTheme, arrange, open, close, toggle, /** The dialog that is open only offers something: nothing waits for its answer. */ offers: () => !!dialog()?.panel.def.beside, isOpen: name => !!all.get(name)?.open || dialogs.some(d => d.name === name), ask, answer, dialog: () => dialog()?.name || null, leave, openMenu, setMenu, setSub, closeMenu, menuLoose: () => !!menus[0]?.loose, menuOpen: () => menus.length ? { kind: menus[0].kind, path: menus[menus.length - 1].path } : null,
    toast, tip: () => (tip.mesh?.visible ? tip.text : null), hit, target, poke, handle, closeOne, key, fromKeyboard, focus: (name, id) => focus(all.get(name), id), blur, typing: () => ui.typing && { field: `${ui.typing.panel.name}/${ui.typing.id}` }, field: (name, id) => all.get(name)?.fields.get(id)?.value ?? null, setField: (name, id, v) => setField(all.get(name), id, v), panelsBack, hang, free: () => free(), edge, buttonWorld, reveal,
    get panels() { return list; }, panel: name => all.get(name) || null, get moved() { return ui.moved; }, stats: () => ({ panels: list.filter(p => p.mesh.visible).length, uploads: list.reduce((a, p) => a + p.uploads, 0), draws: list.reduce((a, p) => a + (p.mesh.visible && !p.covered ? 1 + (p.window?.mesh?.visible ? 1 : 0) + (p.window?.thumb?.visible ? 1 : 0) : 0), 0) + glows.filter(g => g.visible).length + (tip.mesh?.visible ? 1 : 0), pixels: list.reduce((a, p) => a + (p.surface && !p.covered ? p.pw * p.ph : 0) + (p.window?.surface ? p.window.w * p.window.H : 0), 0) }),
  };
}
