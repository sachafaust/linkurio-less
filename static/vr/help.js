// What the wearer can learn from: labels on the controllers and beside the wrists, the eight-step coach, hints, and
// the content of the Help panel. The words for controls come from input.js, which reads them from the table that
// dispatches them, so a label cannot say something that a button does not do.
//
// createLabels() needs three and a canvas. Everything else is plain data and runs in node.
import * as THREE from 'three';
import { createInput } from './input.js';

const RAD = Math.PI / 180, FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
export const HELP_TUNE = {
  firstMs: 120000,                     // labels stay on for the first two minutes of a first session
  lookDeg: 20, lookM: 0.45, leaveDeg: 26, leaveM: 0.55,   // looked at; it takes a little more to lose them again
  swapMs: 2000, wordsMs: 100, fadeS: 0.12, hintAfter: 3,
};

// ---------- names ------------------------------------------------------------------------
const CONTROLLER = ['trigger', 'grip', 'stick', 'stickClick', 'primary', 'secondary'], HAND = ['pinch', 'doublePinch', 'pinchHold', 'otherHand'];
/** What a control is called: 'A' on the right controller, 'X' on the left one. */
export function controlName(control, hand) {
  const right = hand === 'right';
  return { trigger: 'Trigger', grip: 'Grip', stick: 'Stick', stickClick: 'Stick click', primary: right ? 'A' : 'X', secondary: right ? 'B' : 'Y', pinch: 'Pinch', doublePinch: 'Double pinch', pinchHold: 'Pinch and hold', otherHand: 'Other hand' }[control] || control;
}
const cap1 = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// ---------- the controller ---------------------------------------------------------------
// Measured on a Quest 2 controller in grip space, in metres, for the right hand. x is mirrored for the left.
const SPOTS = { primary: [-0.0042, 0.0069, -0.0148], secondary: [-0.0118, -0.0026, -0.0245], stick: [0.0094, -0.0009, -0.0285], stickClick: [0.0094, -0.0009, -0.0285], trigger: [-0.0033, -0.0301, -0.0237], grip: [-0.0126, -0.0075, 0.012] };
const FACE = [0, 0.72, -0.694];        // the way the buttons look out of the face
export const controlSpot = (control, hand) => { const [x, y, z] = SPOTS[control]; return [hand === 'left' ? -x : x, y, z]; };

/** A plain Touch controller, buttons where the real ones are, as one mesh. Add it to the grip space. */
export function controllerModel(hand = 'right', fine = 1) { // fine: fewer sides where glove.js has a hand in front of it
  const N = n => Math.max(6, Math.round(n * fine));
  const pos = [], nor = [], col = [], up = new THREE.Vector3(...FACE), tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), v = new THREE.Vector3(), c = new THREE.Color();
  const add = (geo, color, at, q) => {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal; c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); if (q) v.applyQuaternion(q); pos.push(v.x + at[0], v.y + at[1], v.z + at[2]);
      v.fromBufferAttribute(n, i); if (q) v.applyQuaternion(q); nor.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b);
    }
    g.dispose(); geo.dispose();
  };
  const on = (p, lift) => p.map((k, i) => k + FACE[i] * lift), lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), across = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + 0.25, 0, 0));
  const spot = k => controlSpot(k, hand), mid = [0, 0.0005, -0.0215], ring = tilt.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
  add(new THREE.CapsuleGeometry(0.0155, 0.07, Math.ceil(4 * fine), N(12)), 0x343a41, [0, -0.012, 0.028], lying);
  add(new THREE.CylinderGeometry(0.0215, 0.0185, 0.014, N(22)), 0x23272c, on(mid, -0.007), tilt);
  add(new THREE.TorusGeometry(0.044, 0.0042, N(8), fine < 1 ? 28 : 36), 0x4a525b, [0, 0.004, -0.038], ring);
  for (const k of ['primary', 'secondary']) add(new THREE.CylinderGeometry(0.0046, 0.0046, 0.005, N(14)), 0xf3ead7, on(spot(k), 0.0005), tilt);
  add(new THREE.CylinderGeometry(0.0035, 0.0045, 0.008, N(12)), 0x4a525b, on(spot('stick'), 0.002), tilt); add(new THREE.CylinderGeometry(0.0074, 0.0066, 0.004, N(18)), 0xd9d0bd, on(spot('stick'), 0.008), tilt);
  add(new THREE.CapsuleGeometry(0.0062, 0.011, Math.ceil(3 * fine), N(10)), 0xd9d0bd, spot('trigger'), across); add(new THREE.SphereGeometry(0.0072, N(10), N(8)), 0xd9d0bd, spot('grip'));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.name = 'controller-' + hand; return m;
}

// ---------- labels -------------------------------------------------------------------------
// One mesh and one texture for each hand: the tags, their leader lines and the dots on the controls. The mesh faces the
// head. Only the lines move with the controller, and the texture is painted again only when a word or a press changes.
const PX = 4911;                       // texture pixels per metre: 36 per degree at 42 cm
const CELL_W = 512, CELL_H = 124, COLS = 2, ROWS = 3, SOLID = 24, TEX_H = CELL_H * ROWS + SOLID, GAP = 0.004;
const SKIN = {
  dark: { fill: '#2a2d34', edge: '#4a4f59', text: '#e6e6e6', muted: '#a0a4ab', cap: '#f3ead7', capText: '#1d1f24', on: '#148f8a', onEdge: '#2dd4bf', call: '#e07a5f', line: '#f3ead7' },
  light: { fill: '#ffffff', edge: '#c8c8c8', text: '#303030', muted: '#6a6a6a', cap: '#2c3136', capText: '#ffffff', on: '#148f8a', onEdge: '#0f6f6b', call: '#e07a5f', line: '#148f8a' },
};
// Rows from the top. `in` is the side of the other hand, where the thumb buttons are.
const PLACE = { controller: { in: ['secondary', 'primary', 'trigger'], out: ['stick', 'stickClick', 'grip'] }, hand: { in: [], out: HAND } };

/** Breaks a label at a comma when it is too long for one line. When two lines do not hold it either: as even as can be, and four parts on three lines. */
export function twoLines(label, fits) {
  if (fits(label)) return [label]; const parts = label.split(', '); if (parts.length < 2) return [label];
  let best = 1; for (let i = 1; i < parts.length; i++) if (fits(parts.slice(0, i).join(', ') + ',')) best = i;
  const cut = (a, b = parts.length) => [parts.slice(0, a), parts.slice(a, b), parts.slice(b)].filter(q => q.length).map((q, i, all) => q.join(', ') + (i < all.length - 1 ? ',' : '')), two = cut(best); if (two.every(fits)) return two;
  const ways = parts.slice(1).flatMap((_, i) => (parts.length > 3 ? parts.slice(i + 2).map((x, k) => cut(i + 1, i + 2 + k)) : [cut(i + 1)])), wide = q => Math.max(...q.map(s => s.length)); return ways.reduce((a, q) => (wide(q) < wide(a) ? q : a));
}

class LabelSet {
  constructor(theme) {
    this.canvas = document.createElement('canvas'); this.canvas.width = CELL_W * COLS; this.canvas.height = TEX_H; this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const n = COLS * ROWS, quads = n * 3, geo = new THREE.BufferGeometry(), index = []; this.n = n;
    this.p = new Float32Array(quads * 12); this.uv = new Float32Array(quads * 8);
    for (let q = 0; q < quads; q++) index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    geo.setIndex(index); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.mesh.name = 'help-labels'; this.mesh.renderOrder = 20; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.raycast = () => {};
    this.theme = theme; this.tags = []; this.key = ''; this.uploads = 0; this.kind = this.hand = null; this.alpha = 0;
  }
  /** Quad q from a point to a point: a rectangle when it is given two corners. */
  rect(q, x0, y0, x1, y1, z) { const p = this.p, i = q * 12; p[i] = x0; p[i + 1] = y0; p[i + 3] = x1; p[i + 4] = y0; p[i + 6] = x1; p[i + 7] = y1; p[i + 9] = x0; p[i + 10] = y1; p[i + 2] = p[i + 5] = p[i + 8] = p[i + 11] = z; }
  line(q, ax, ay, az, bx, by, bz, w) {
    const p = this.p, i = q * 12, dx = bx - ax, dy = by - ay, l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    p[i] = ax - nx; p[i + 1] = ay - ny; p[i + 2] = az; p[i + 3] = bx - nx; p[i + 4] = by - ny; p[i + 5] = bz; p[i + 6] = bx + nx; p[i + 7] = by + ny; p[i + 8] = bz; p[i + 9] = ax + nx; p[i + 10] = ay + ny; p[i + 11] = az;
  }
  cell(q, x0, y0, x1, y1) { const u = this.uv, i = q * 8, W = CELL_W * COLS; u[i] = u[i + 6] = x0 / W; u[i + 2] = u[i + 4] = x1 / W; u[i + 1] = u[i + 3] = 1 - y1 / TEX_H; u[i + 5] = u[i + 7] = 1 - y0 / TEX_H; }

  /** tags: from describe(). call: the control the coach talks about. */
  set(kind, hand, tags, theme, call) {
    let key = `${kind}|${hand}|${theme}|${call}`; for (const t of tags) key += `|${t.control}${t.held ? '+' : ''}${t.off ? '-' : ''}:${t.label}`;
    if (key === this.key) return; Object.assign(this, { key, kind, hand, theme, call }); this.paint(tags);
  }
  paint(tags) {
    const { g } = this, C = SKIN[this.theme] || SKIN.dark, place = PLACE[this.kind], out = this.hand === 'left' ? -1 : 1; this.tags.length = 0;
    g.clearRect(0, 0, this.canvas.width, TEX_H); [C.line, C.onEdge, C.call].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 64, TEX_H - SOLID, 64, SOLID); g.beginPath(); g.arc(256 + i * 64, TEX_H - SOLID / 2, 11, 0, 7); g.fill(); }); // lines, then dots
    let slot = 0;
    for (const side of ['in', 'out']) {
      const list = place[side].map(c => tags.find(t => t.control === c)).filter(Boolean).map(t => this.draw(t, slot++, C)), high = list.reduce((s, t) => s + t.h + GAP, -GAP); let y = high / 2;
      for (const t of list) { t.side = side === 'in' ? -out : out; t.y = y - t.h / 2; y -= t.h + GAP; this.tags.push(t); }
    }
    this.p.fill(0);
    this.tags.forEach((t, i) => {
      this.cell(i, t.cx, t.cy, t.cx + t.w * PX, t.cy + t.h * PX); const x = t.control === this.call ? 128 : t.held ? 64 : 0;
      this.cell(this.n + i, x + 8, TEX_H - SOLID + 6, x + 56, TEX_H - 6); this.cell(this.n * 2 + i, x + 244, TEX_H - SOLID, x + 268, TEX_H);
    });
    this.mesh.geometry.attributes.uv.needsUpdate = true; this.tex.needsUpdate = true; this.uploads++;
  }
  draw(t, slot, C) {
    const { g } = this, cx = slot % COLS * CELL_W, cy = Math.floor(slot / COLS) * CELL_H, size = 41, name = controlName(t.control, this.hand), round = name.length === 1, plain = t.control === 'otherHand';
    g.save(); g.translate(cx, cy); g.textBaseline = 'middle'; g.font = `600 ${round ? 38 : 32}px ${FONT}`; const capW = plain ? 0 : round ? 58 : Math.ceil(g.measureText(name).width) + 26;
    g.font = `500 ${size}px ${FONT}`; const left = plain ? 22 : capW + 26, room = CELL_W - 6 - left - 20, lines = twoLines(t.label, s => g.measureText(s).width <= room);
    const three = lines.length > 2, step = three ? 35 : 44; let k = three ? 0.8 : 1; for (const s of lines) k = Math.min(k, room / g.measureText(s).width); const px = Math.max(24, Math.floor(size * k)); g.font = `500 ${px}px ${FONT}`;
    const w = Math.min(CELL_W - 4, Math.ceil(left + Math.max(...lines.map(s => g.measureText(s).width)) + 20)), h = three ? 120 : lines.length > 1 ? 114 : 76, hot = t.held, call = t.control === this.call;
    g.globalAlpha = t.off && !hot ? 0.62 : 1;
    g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 18); g.fillStyle = hot ? C.on : C.fill; g.fill(); g.strokeStyle = call ? C.call : hot ? C.onEdge : C.edge; g.lineWidth = call ? 6 : 3; g.stroke();
    if (!plain) { g.beginPath(); g.roundRect(12, h / 2 - 27, capW, 54, round ? 27 : 12); g.fillStyle = C.cap; g.fill(); g.fillStyle = C.capText; g.textAlign = 'center'; g.font = `600 ${round ? 38 : 32}px ${FONT}`; g.fillText(name, 12 + capW / 2, h / 2 + 2); }
    g.textAlign = 'left'; g.font = `500 ${px}px ${FONT}`; g.fillStyle = hot ? '#ffffff' : t.off ? C.muted : C.text; lines.forEach((s, i) => g.fillText(s, left, h / 2 + 2 + (i - (lines.length - 1) / 2) * step));
    g.restore(); return { control: t.control, held: t.held, cx, cy, w: w / PX, h: h / PX, y: 0, side: 1 };
  }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}

/**
 * Labels for both hands. `scene` gets their meshes.
 *   attach(slot, { id, kind, hand, at, body? })   when a source connects. at: the grip space, or the wrist joint of a bare hand.
 *   detach(slot)                                  when it leaves
 *   saw(intent)                                   every intent of input.update(): a press or a modifier changes a label at once
 *   update(dt, { now, ctx, head: { pos, quat }, open, on, call, firstSession })   each frame, after input.update()
 *                                                 call: { control, hand } from the coach. on: true or false overrules the rest
 */
export function createLabels({ scene, input, theme = 'dark', tune = {} }) {
  const T = { ...HELP_TUNE, ...tune }, slots = [null, null], v = new THREE.Vector3(), a = new THREE.Vector3(), f = new THREE.Vector3(), back = new THREE.Quaternion();
  let since = null, look = theme, dirty = true;
  function place(s, set, scale, c0) { // the lines and dots follow the controls; the tags stand beside them
    const { p, n } = set, m = set.mesh, inner = set.kind === 'hand' ? 0.045 : 0.056;
    for (let i = 0; i < set.tags.length; i++) {
      const t = set.tags[i], x0 = t.side * (c0 && Math.abs(t.y - c0.y) < c0.z + t.h / 2 ? Math.max(inner, t.side * c0.x + c0.z) : inner), x1 = x0 + t.side * t.w; set.rect(i, Math.min(x0, x1), t.y - t.h / 2, Math.max(x0, x1), t.y + t.h / 2, 0);
      if (set.kind === 'hand') { set.line(n + i, 0.02 * t.side, 0, 0, x0, t.y, 0, i ? 0 : 0.0009); set.rect(n * 2 + i, 0, 0, 0, 0, 0); continue; }
      const c = SPOTS[t.control]; a.set(set.hand === 'left' ? -c[0] : c[0], c[1], c[2]); s.at.localToWorld(a); a.sub(m.position).applyQuaternion(back).divideScalar(scale);
      const r = t.held ? 0.0034 : 0.0022; set.line(n + i, a.x, a.y, a.z, x0, t.y, 0, t.held ? 0.0018 : 0.0011); set.rect(n * 2 + i, a.x - r, a.y - r, a.x + r, a.y + r, a.z);
    }
    p.fill(0, set.tags.length * 12, n * 12); p.fill(0, (n + set.tags.length) * 12, n * 24); p.fill(0, (n * 2 + set.tags.length) * 12); m.geometry.attributes.position.needsUpdate = true;
  }
  /** What is worn as it lies over the tags, seen from the eyes: its middle in x and y, and in z how far round it goes. */
  const cover = new THREE.Vector3(); function shadow({ at, r }, head, tags, scale) {
    f.set(0, 0, -1).applyQuaternion(head.quat); cover.fromArray(at).sub(head.pos); const near = cover.dot(f), k = near > 0.05 ? a.copy(tags).sub(head.pos).dot(f) / near : 1; cover.multiplyScalar(k).add(head.pos).sub(tags).applyQuaternion(back).divideScalar(scale); cover.z = r * k / scale; return cover;
  }
  const seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  return {
    /** All that is drawn of them. */ parts: () => Object.values(slots).filter(Boolean).map(s => s.set.mesh),
    attach(slot, source) { this.detach(slot); const set = new LabelSet(look); scene.add(set.mesh); slots[slot] = { ...source, set, words: -Infinity, until: -Infinity, near: false, wanted: false }; dirty = true; },
    detach(slot) { slots[slot]?.set.dispose(); slots[slot] = null; },
    /** Shows the labels of one hand for a while: after a swap, or when the coach asks. */
    flash(id, ms = T.swapMs, now = performance.now()) { for (const s of slots) if (s && (id === undefined || s.id === id)) s.until = now + ms; },
    saw(it) { if (it.type === 'modifier' || it.type === 'press' || it.type === 'tap' || it.type === 'drag' && it.phase !== 'move' || it.type === 'source') dirty = true; if (it.type === 'source' && it.event === 'swap') this.flash(it.src, T.swapMs, it.t); },
    setTheme(t) { look = t; dirty = true; },
    update(dt, { now = performance.now(), ctx = {}, head, open = false, on = null, call = null, firstSession = true, skip = null, clear = null }) { // skip: the hand whose wrist display is open. clear: { hand, at, r }, what is worn on it and may not cover a label
      since ??= now; const first = firstSession && now - since < T.firstMs, fresh = dirty; dirty = false;
      for (const s of slots) {
        if (!s) continue; const mine = call && (!call.hand || call.hand === s.hand) ? call.control : null; const { set } = s; s.at.getWorldPosition(v); a.copy(v).sub(head.pos); const far = a.length(), angle = f.set(0, 0, -1).applyQuaternion(head.quat).angleTo(a);
        s.near = s.near ? angle < T.leaveDeg * RAD && far < T.leaveM : angle < T.lookDeg * RAD && far < T.lookM;
        const there = seen(s.at) && (!s.body || s.body.visible || s.gloved?.()); s.wanted = there && on !== false && s.hand !== skip && (on === true || open || first || s.near || now < s.until || mine !== null || s.mods === true);
        if (there && (fresh || now - s.words >= T.wordsMs)) { // describe() makes objects, so not on every frame
          s.words = now; const tags = input.describe(ctx, s.id); s.mods = tags.some(t => t.held && (t.control === 'primary' || t.control === 'secondary')); if (tags.length && (s.wanted || s.mods || set.alpha > 0)) set.set(s.kind, s.hand, tags, look, mine);
        }
        const goal = s.wanted || there && s.mods && on !== false && s.hand !== skip ? 1 : 0; set.alpha = there ? goal > set.alpha ? Math.min(goal, set.alpha + dt / T.fadeS) : Math.max(goal, set.alpha - dt / T.fadeS) : 0;
        const m = set.mesh; m.visible = set.alpha > 0.01 && set.tags.length > 0; if (!m.visible) continue;
        m.material.opacity = set.alpha; const scale = Math.min(1.7, Math.max(0.7, far / 0.42)); m.position.copy(v); m.quaternion.copy(head.quat); m.scale.setScalar(scale); back.copy(head.quat).invert(); place(s, set, scale, clear?.hand === s.hand ? shadow(clear, head, v, scale) : null);
      }
    },
    /** For tests: what is on show. */
    state: () => slots.map(s => s && { id: s.id, hand: s.hand, kind: s.kind, shown: s.set.mesh.visible, alpha: s.set.alpha, uploads: s.set.uploads, tags: s.set.tags.map(t => ({ control: t.control, held: t.held })), key: s.set.key, mesh: s.set.mesh }),
    dispose() { slots.forEach((s, i) => this.detach(i)); },
  };
}

// ---------- the coach ------------------------------------------------------------------------
const hands = kind => kind === 'hand', other = hand => hand === 'left' ? 'right' : 'left';
// `control` is the label that lights up. The words are for the source that is live: c = { kind, main, tap, key }.
const STEPS = [
  { id: 'select', title: 'Select a node', control: c => hands(c.kind) ? 'pinch' : 'trigger', text: c => `Point at a node. ${c.tap} it.${c.kind === 'mouse' ? '' : ' Its menu opens beside it.'}` },
  { id: 'turn', title: 'Turn the graph', control: c => hands(c.kind) ? 'pinch' : 'trigger', text: c => hands(c.kind) ? 'Pinch empty space, move your hand sideways, then let go.' : 'Pull the trigger on empty space, move your hand sideways, then let go.' },
  { id: 'expand', title: 'Load its neighbors', control: c => hands(c.kind) ? 'doublePinch' : 'trigger', text: c => `${hands(c.kind) ? 'Double pinch' : 'Double tap'} a node that has a number. The number says how many neighbors are hidden.` },
  { id: 'badge', title: 'Choose what to load', control: c => hands(c.kind) ? 'pinch' : 'trigger', text: c => `Point at a node with a number. ${hands(c.kind) ? 'Pinch' : 'Hold the trigger on'} the number, pull it out, and let go on one category.` },
  { id: 'menu', title: 'Open a menu', control: c => hands(c.kind) ? 'pinchHold' : 'primary', text: c => (hands(c.kind) ? 'Pinch a node and hold still until the ring is full.' : `Point at a node and press ${c.key('A', 'X')}.`) + (c.wheel ? hands(c.kind) ? ' On empty space the same opens the quick wheel.' : ' The trigger, held still on empty space, opens the quick wheel.' : '') },
  { id: 'add', title: 'Select a second node', control: c => hands(c.kind) ? 'otherHand' : 'primary', text: c => hands(c.kind) ? `Hold a pinch on empty space with your ${other(c.main)} hand. Pinch another node with the ${c.main} one.` : `Hold ${c.key('A', 'X')} and tap another node.` },
  { id: 'lasso', title: 'Draw a loop', control: c => hands(c.kind) ? 'pinch' : 'primary', text: c => hands(c.kind) ? 'Press Lasso below the graph. Then pinch and draw a loop around some nodes.' : `Hold ${c.key('A', 'X')}, start on empty space, and draw a loop around some nodes with the trigger.` },
  { id: 'undo', title: 'Take it back', control: c => hands(c.kind) ? null : 'primary', text: c => hands(c.kind) ? 'Press Undo below the graph. It takes back every change, up to 50.' : `Press ${c.key('X', 'A')} on the ${other(c.main)} controller. It takes back every change, up to 50.` },
];
export const COACH_STEPS = STEPS.map(s => s.id);
const EXPANDS = new Set(['expand.default', 'expand.selection', 'expand.branch', 'expand.more', 'hub.load', 'group.toggle']);

/**
 * Which step something finishes, or null. It takes what happened, never what was only tried:
 *   an intent of input.js                       turn (a drag that ended after 8 degrees or more)
 *   { cmd, args, ok, via: 'badge'?, count? }    a command after it ran. ok: it changed something. count: selected afterwards
 *   { menu: 'node' }                            a menu is on show
 *   { lasso: 14 }                               a loop caught that many
 */
export function stepOf(x) {
  if (x.menu) return 'menu'; if (x.lasso > 0) return 'lasso';
  if (x.type === 'drag') return x.phase === 'end' && (x.verb === 'turn' || x.verb === 'both') && x.travel >= 8 * RAD ? 'turn' : null;
  if (!x.cmd || x.ok === false) return null;
  if (EXPANDS.has(x.cmd)) return x.via === 'badge' ? 'badge' : x.cmd === 'group.toggle' ? null : 'expand';
  if (x.cmd === 'select.only') return 'select'; if (x.cmd === 'select.toggle' || x.cmd === 'select.grow') return x.count > 1 ? 'add' : null;
  return x.cmd === 'undo' || x.cmd === 'history.jump' && x.args?.steps < 0 ? 'undo' : null;
}

/** The eight steps. done: they were finished or skipped before (prefs.coached). onEnd(finished) is called once at the end. */
export function createCoach({ done = false, onEnd = () => {} } = {}) {
  let at = done ? -1 : 0, finished = new Set(), told = null;
  const end = ok => { at = -1; told = null; onEnd(ok); };
  const forward = () => { if (at + 1 < STEPS.length) at++; else end(finished.size === STEPS.length); };
  return {
    get active() { return at >= 0; },
    start(step = 0) { at = Math.max(0, Math.min(STEPS.length - 1, step)); if (!step) finished = new Set(); told = null; },
    stop() { if (at >= 0) end(false); },
    skip() { if (at >= 0) { told = null; forward(); } }, back() { if (at > 0) { at--; told = null; } },
    /** Returns the id of the step this finished, or null. Only the step on show can finish. */
    saw(x) { if (at < 0) return null; const id = stepOf(x); if (id !== STEPS[at].id) return null; finished.add(id); told = STEPS[at].title; forward(); return id; },
    /** What the card shows, or null. The buttons are commands for main.run(). */
    view({ kind = 'controller', main = 'right', wheel = kind !== 'mouse' } = {}) {
      if (at < 0) return null; const s = STEPS[at], c = { kind, main, wheel, tap: hands(kind) ? 'Pinch' : kind === 'mouse' ? 'Click' : 'Tap the trigger on', key: (r, l) => main === 'right' ? r : l }, call = s.control(c);
      const button = (id, label, disabled = false) => ({ id, label, disabled, run: { cmd: 'help.coach', args: { do: id } } });
      return { step: at + 1, of: STEPS.length, id: s.id, title: s.title, text: s.text(c), call: call ? { control: call, hand: s.id === 'undo' ? other(main) : main } : null, praise: told ? `Done: ${told}` : null, finished: STEPS.map(x => finished.has(x.id)), buttons: [button('back', 'Back', at === 0), button('skip', at === STEPS.length - 1 ? 'Finish' : 'Skip'), button('stop', 'Close')] };
    },
    /** Handles { cmd: 'help.coach', args: { do } }. */
    run(what) { ({ start: () => this.start(), back: () => this.back(), skip: () => this.skip(), stop: () => this.stop() })[what]?.(); },
  };
}

/** One tip for each command that has a faster way, after it was used the slow way three times. seen: tips given in earlier sessions. */
export function createHints({ input, seen = [] }) {
  const given = new Set(seen), uses = new Map(), name = c => c.cmd === 'tool' ? `tool:${c.args?.name}` : c.cmd;
  return {
    /** via: 'menu', 'panel' or 'strip' is slow. Returns the text of a toast, or null. label: the words on the row that was pressed. */
    used(command, { via, kind, label }) {
      const id = name(command); if (!['menu', 'panel', 'strip'].includes(via) || given.has(id)) return null; const keys = input.shortcut(id, kind); if (!keys) return null;
      const n = (uses.get(id) || 0) + 1; uses.set(id, n); if (n < HELP_TUNE.hintAfter) return null; given.add(id); return `Faster: ${keys} for ${label || id}`;
    },
    seen: () => [...given],
  };
}

// ---------- the Help panel -------------------------------------------------------------------
// The shortcuts of openHelp() in app.js, in its order, and how each is done here. A word in braces is a button of the main
// hand ({A}, {B}) or of the other one ({X}, {Y}); {main} and {other} are the hands themselves.
const KEYS_2D = [
  ['←/↑/→/↓', 'Move camera', '{other} stick', 'Pinch and drag the bar below the graph'],
  ['+', 'Zoom in', '{main} stick up', 'Both hands pinch empty space and move apart'],
  ['-', 'Zoom out', '{main} stick down', 'Both hands pinch empty space and move together'],
  ['Ctrl+click', 'Add/remove from selection', 'Hold {A} + tap', '{other} hand holds a pinch on empty space, {main} hand pinches the node. Or the Add tool'],
  ['Ctrl+A', 'Select all nodes', 'Hold {Y} ▸ In VR ▸ Select all nodes', 'Commands ▸ In VR ▸ Select all nodes'],
  ['Ctrl+Backspace', 'Remove selection from visualization', '{A} ▸ Remove from visualization', 'Pinch and hold ▸ Remove from visualization'],
  ['Ctrl+drag', 'Lasso', 'Hold {A} + drag from empty space', 'The Lasso tool, then pinch and drag'],
  ['Ctrl+Shift+drag', 'Edge lasso', 'Hold {B} + drag from empty space', 'The Edge lasso tool, then pinch and drag'],
  ['Shift+click', 'Select direct neighbors', 'Hold {B} + tap', 'Pinch and hold ▸ Select ▸ All neighbors'],
  ['Ctrl+C', 'Copy selected nodes', 'Hold {Y} ▸ In VR ▸ Copy', 'Commands ▸ In VR ▸ Copy'],
  ['Ctrl+V', 'Paste copied nodes', 'Hold {Y} ▸ In VR ▸ Paste', 'Commands ▸ In VR ▸ Paste'],
  ['Ctrl+Z', 'Undo', '{X}. Hold it for the history', 'Undo in the tool strip'],
  ['Ctrl+Y', 'Redo', '{Y}', 'Redo in the tool strip'],
  ['/', 'Focus search', 'Press the search box', 'Press the search box'],
  ['F', 'Fit the graph', 'Fit in the zoom bar. {main} stick click shows the selection', 'Fit in the zoom bar'],
  ['E', 'Expand the selection', 'Expand ▸ in the selection panel, or hold {Y} ▸ Expand selection', 'Expand ▸ in the selection panel, or Commands ▸ Expand selection'],
  ['P', 'Pin or unpin the selection', '{A} ▸ Pin, or hold {Y} ▸ Pin selection', 'Pinch and hold ▸ Pin, or Commands ▸ Pin selection'],
  ['?', 'Open this help', '≡ ▸ Keyboard shortcuts & help', '≡ ▸ Keyboard shortcuts & help'],
  ['Ctrl+K', 'Command palette', 'Hold {Y}', 'Commands in the tool strip'],
  ['Double-click', 'Expand node / toggle group', 'Double tap the trigger', 'Double pinch'],
  ['Esc', 'Clear selection', '{B}, one step at a time', 'Close in the tool strip'],
];
const words = (s, main) => { const right = main === 'right'; return cap1(s.replace(/\{(\w+)\}/g, (_, k) => ({ A: right ? 'A' : 'X', B: right ? 'B' : 'Y', X: right ? 'X' : 'A', Y: right ? 'Y' : 'B', main, other: other(main) })[k])); };
export const shortcutRows = (main = 'right') => KEYS_2D.map(([keys, label, controller, hand]) => ({ keys: keys.split(/(?<=.)\+(?=.)/), label, controller: words(controller, main), hand: words(hand, main) }));

// The same places a label is asked about: [title, what the ray is on, a button held].
const PLACES = [['Node', 'node'], ['Link', 'link'], ['Empty space', 'empty'], ['Panel', 'panel']], ON_WALL = [['Category', 'node'], ['Selected category', 'node', true], ['Link', 'link'], ['Empty space', 'empty'], ['Panel', 'panel']];
/**
 * What every control does, for the two pictures in Help: [{ side, hand, controls: [{ control, name, does: [{ on, label }], held }] }].
 * It asks an input of its own that is shown a node, a link, nothing and a panel in turn, so it is always the real table.
 */
export function inputMap(kind = 'controller', main = 'right', wall = false, wheel = true) {
  const profile = kind === 'hand' ? 'generic-hand' : 'oculus-touch-v3', list = kind === 'hand' ? HAND : CONTROLLER;
  const places = wall ? ON_WALL : PLACES, ask = (hand, on, held, loose = false) => {
    const input = createInput({ main }), ctx = { tool: 'point', selection: 1, ready: true, blocked: null, wall, wheel, room: wall ? 'model' : 'graph' };
    const hit = { on, key: on === 'empty' ? 'empty' : `${on}/x`, id: on === 'empty' ? null : 'x', ids: [], kind: on === 'node' ? 'node' : null, panel: on === 'panel' ? 'x' : null, control: null, drag: on === 'panel' ? 'scroll' : 'none', off: false, loose, dist: 1, point: [0, 0, -1] };
    const sources = down => [main, other(main)].map((h, id) => ({ id, hand: h, kind, profile, tracked: true, ray: { o: [0, 1, 0], d: [0, 0, -1] }, grip: { p: [0, 1, 0], q: [0, 0, 0, 1] }, axes: [0, 0, 0, 0], joints: kind === 'hand' ? { pinch: [0, 1, 0], indexTip: [0, 1, 0], palm: [0, -1, 0] } : null, hit, near: null, poke: null, buttons: Array.from({ length: 6 }, (_, i) => ({ pressed: down === i, touched: false, value: down === i ? 1 : 0 })) }));
    let t = 0; for (const down of [-1, held ?? -1]) { t += 100; input.update({ t, dt: 0.1, head: { p: [0, 1.6, 0], q: [0, 0, 0, 1] }, ctx, sources: sources(down) }); } return input.describe(ctx, hand === main ? 0 : 1);
  };
  return (kind === 'hand' ? [main] : [main, other(main)]).map(hand => {
    const seen = places.map(([title, on, loose]) => [title, ask(hand, on, undefined, loose)]), tool = hand === main;
    return { side: tool ? 'main' : 'other', hand, controls: list.map(control => {
      const does = []; for (const [title, tags] of seen) { const t = tags.find(x => x.control === control); if (!t || t.off || control === 'doublePinch' && title !== places[0][0]) continue; const same = does.find(d => d.label === t.label); if (same) same.on.push(title); else does.push({ on: [title], label: cap1(t.label.replace(/^Other hand /, '')).replace(/\+ /, '+\u00a0') }); }
      for (const d of does) d.on = d.on.length === places.length ? '' : cap1(d.on.join(', ').toLowerCase());
      const held = tool && kind !== 'hand' && (control === 'primary' || control === 'secondary') ? ask(hand, 'node', control === 'primary' ? 4 : 5).find(t => t.control === 'trigger')?.label : null;
      return { control, name: controlName(control, hand), does, held: held ? `Held, with the trigger: ${(held[0].toLowerCase() + held.slice(1)).replace('+ ', '+\u00a0')}` : null };
    }).filter(c => c.does.length) };
  });
}

// The rule of redactSecrets() in app.js.
export function redact(text) {
  return String(text ?? '')
    .replace(/(authorization\s*[:=]\s*"?(?:bearer|basic)\s+)([^\s"]+)/gi, '$1[redacted]')
    .replace(/(^|[^A-Za-z0-9_])((?:bearer|basic)\s+)([A-Za-z0-9\-._~+/]{8,}={0,2})/gi, '$1$2[redacted]')
    .replace(/(^|[^A-Za-z0-9_])((?:access_token|refresh_token|id_token|client_secret|password|passwd|token|secret)=)([^&\s#]+)/gi, '$1$2[redacted]')
    .replace(/("(?:access_token|refresh_token|id_token|client_secret|password|passwd|token|secret|authorization)"\s*:\s*")([^"\\]*)(")/gi, '$1[redacted]$3')
    .replace(/(^|[^A-Za-z0-9_])((?:NEO4J_PASSWORD|GRAPHQL_TOKEN|GRAPHQL_CLIENT_SECRET)\s*=\s*)(\S+)/gi, '$1$2[redacted]')
    .replace(/((?:bolt|neo4j)(?:\+s|\+ssc)?:\/\/[^/\s:@]+:)([^@\s]+)(@)/gi, '$1[redacted]$3');
}
/** The rows of the Connection table. A key that names a secret is left out, as in 2D. status: the answer of /api/status, or an Error. */
export function statusRows(status) {
  if (!status) return [{ key: '', value: 'Loading…' }]; if (status instanceof Error) return [{ key: '', value: redact(status.message), bad: true }];
  return Object.entries(status).filter(([k]) => !/token|authorization|password|secret/i.test(k)).map(([key, v]) => ({ key, value: redact(v && typeof v === 'object' ? JSON.stringify(v) : String(v)) }));
}
export const ABOUT = 'Unofficial Explore-phase prototype inspired by a commercial graph-investigation UI. Not affiliated with or endorsed by its vendor. Read-only. Search, expand, and the data schema follow the source you pick. Cypher and saved queries run on Neo4j.';

const maps = new Map();
/** Everything the Help panel shows, as data. Buttons and switches are commands for main.run(). */
export function helpContent({ kind = 'controller', prefs = {}, status = null, wall = false } = {}) {
  const main = prefs.mainHand || 'right', wheel = prefs.wheel !== false, key = `${kind === 'mouse' ? 'controller' : kind}|${main}|${wall}|${wheel}`; if (!maps.has(key)) maps.set(key, inputMap(key.split('|')[0], main, wall, wheel));
  const flip = (id, label, value) => ({ id, label, on: !!value, run: { cmd: 'pref', args: { key: id } } });
  return {
    title: 'Help', about: ABOUT,
    tabs: [{ id: 'shortcuts', label: 'Shortcuts' }, { id: 'controller', label: 'Controllers' }, { id: 'hand', label: 'Hands' }, { id: 'connection', label: 'Connection' }], open: kind === 'hand' ? 'hand' : 'controller',
    shortcuts: shortcutRows(main), moves: HAND_MOVES(main).filter(q => (wheel || q[0] !== 'Quick wheel') && (prefs.fetch !== false || q[0] !== 'Fetch') && (prefs.wrist !== false || !q[0].endsWith(' wrist'))), map: maps.get(key), mapOf: k => { const id = `${k}|${main}|${wall}|${wheel}`; if (!maps.has(id)) maps.set(id, inputMap(k, main, wall, wheel)); return maps.get(id); },
    hand: { label: 'Main hand', value: main, options: ['left', 'right'].map(h => ({ id: h, label: cap1(h), on: h === main, run: { cmd: 'pref', args: { key: 'mainHand', value: h } } })) },
    switches: [flip('mirror', 'Mirror the panels', prefs.mirror), flip('single', 'Use one controller', prefs.single), flip('sound', 'Sound', prefs.sound !== false), flip('haptics', 'Haptics', prefs.haptics !== false), flip('reduceMotion', 'Reduce motion', prefs.reduceMotion)],
    actions: [{ id: 'coach', label: prefs.coached ? 'Repeat the lesson' : 'Learn in 8 steps', run: { cmd: 'help.coach', args: { do: 'start' } } }],
    status: statusRows(status),
  };
}

/** Moves that take more than one press: hands only, after the table of single gestures. */
export const HAND_MOVES = main => [
  ['Turn', `Pinch empty space with either hand and move it sideways.`],
  ['Zoom and turn', 'Pinch empty space with both hands. Move them apart, together, or around each other.'],
  ['Quick wheel', 'Pinch empty space and hold still until the ring is full. Move towards a slice and let go. Let go in the middle to cancel. Settings has the eight slices.'],
  ['Carry', 'Pinch the bar below the graph and move it.'],
  ['Data schema', 'It opens a few steps away. Pinch anywhere on it with one hand or both and pull: it stands around you. Push it away to see more, Fit shows all of it, or move sideways to turn it. In Layers, pinch the name of a shelf to select what is on it.'],
  ['Pull a category out', 'Pinch it to select it. Pinch it again, hold, and move your hand slowly toward you. It stays where you let go.'],
  ['Fetch', 'Pinch a node that is far away and pull it a little toward you, quickly. It comes to your hand. Let go: it flies home. Let go at your other wrist: it stays in a pocket.'],
  ['Powers', `Press Powers in the bar below the graph for the list of all of them, or take one from your ${other(main)} wrist, on your graph or in the data schema. Special ways to look at it. They change only the picture, and the graph still works below them: press a node or a link to read it, or open its menu. Exit puts everything back.`],
  [`Your ${other(main)} wrist`, `Turn it to you, as to read a watch: six layouts, Undo, and four tabs with powers and skills. A long tab ends in a key such as 4 more, which shows the rest. The stick of that hand, or a touch on its fingertips, changes the tab. During a power it shows a large Exit. Press with the ${main} hand.`],
  [`Your ${main} wrist`, `Hold it across your body and look at its back for a moment: what is selected, your pockets and four keys. Press with the ${other(main)} hand.`],
  ['Move a panel', 'Pinch the bar at its upper edge, or any part of the card of a category that is no button, and move it.'],
  ['Select several', `Hold a pinch on empty space with the ${other(main)} hand and pinch nodes with the ${main} one. Or press Add below the graph.`],
  ['Draw a loop', 'Press Lasso or Edge lasso below the graph, then pinch and draw.'],
  ['Look closer', 'Rest the ray on a node or a relationship for a moment.'],
  ['Press and scroll', 'Point at a button and pinch. Pinch a list and move to scroll it.'],
  ['Type', 'The keyboard and the search come close to your hands: press the keys with a fingertip, or point and pinch.'],
  ['Close, Undo, Redo', 'They are buttons below the graph.'],
];

/**
 * The picture of one controller, or of a hand that pinches, for the Help panel. The letters on it are those of the list beside it.
 * g: a 2D context. box: { x, y, w, h } in pixels. m: one entry of inputMap(). C: { teal }.
 */
export function drawInputMap(g, box, m, C) {
  const { x, y, w, h } = box, bare = m.controls.some(c => HAND.includes(c.control)), out = m.hand === 'left' ? 1 : -1, r = Math.min(w * 0.2, h * 0.2), cx = x + w / 2, cy = y + h * 0.42; g.save(); g.textBaseline = 'middle'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, r / 16);
  g.strokeStyle = '#8f98a3'; g.fillStyle = '#c3c9d0'; if (bare) { hand(g, cx, cy, r * 1.25, m.hand === 'left' ? -1 : 1, C); g.restore(); return; }
  g.beginPath(); g.ellipse(cx, cy - r * 0.45, r * 1.5, r * 1.32, 0, 0, 7); g.lineWidth = r * 0.24; g.strokeStyle = '#aab2bc'; g.stroke(); g.lineWidth = Math.max(3, r / 16); g.strokeStyle = '#8f98a3';
  g.beginPath(); g.roundRect(cx - r * 0.46, cy + r * 0.3, r * 0.92, r * 2.1, r * 0.42); g.fill(); g.stroke(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = '#dde1e6'; g.fill(); g.stroke();
  const cap = (id, dx, dy, s, label) => { if (!m.controls.some(c => c.control === id)) return; const px = cx + dx * r * out, py = cy + dy * r; g.beginPath(); if (label.length > 1) g.roundRect(px - r * s * label.length * 0.36 - r * 0.12, py - r * s, r * s * label.length * 0.72 + r * 0.24, r * s * 2, r * 0.12); else g.arc(px, py, r * s, 0, 7); g.fillStyle = '#f3ead7'; g.fill(); g.strokeStyle = '#5d6670'; g.stroke(); g.fillStyle = '#1d1f24'; g.font = `600 ${Math.round(r * s * 1.25)}px ${FONT}`; g.fillText(label, px, py + r * 0.02); }; // out: the side the thumb buttons are on, as seen by the wearer
  cap('stick', -0.4, -0.12, 0.3, 'S'); cap('secondary', 0.42, -0.38, 0.24, controlName('secondary', m.hand)); cap('primary', 0.3, 0.32, 0.24, controlName('primary', m.hand)); cap('trigger', 0, -1.32, 0.23, 'Trigger'); cap('grip', 0.75, 1.15, 0.23, 'Grip'); g.restore();
}
function hand(g, cx, cy, r, side, C) { // a hand that pinches, seen from the side of the thumb
  const p = (x, y) => [cx + x * r * side, cy + y * r]; g.beginPath(); g.moveTo(...p(-0.55, 1.5)); g.lineTo(...p(-0.6, 0.35)); g.quadraticCurveTo(...p(-0.75, -0.6), ...p(-0.1, -0.95)); g.quadraticCurveTo(...p(0.55, -1.15), ...p(0.78, -0.5)); g.lineTo(...p(0.6, -0.36)); g.quadraticCurveTo(...p(0.35, -0.75), ...p(0.05, -0.45)); g.quadraticCurveTo(...p(0.1, -0.1), ...p(0.55, -0.24)); g.lineTo(...p(0.68, -0.02)); g.quadraticCurveTo(...p(0.4, 0.35), ...p(0.12, 0.45)); g.lineTo(...p(0.15, 1.5)); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.arc(...p(0.69, -0.27), r * 0.13, 0, 7); g.fillStyle = C.teal; g.fill();
}
