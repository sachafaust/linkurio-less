// The quick wheel: eight shortcuts around the point a ray rested on. input.js says how far the ray has gone from there, pickSlice()
// which slice that is, and this file draws it. One canvas holds the plate twice, plain and lit, and every line for the middle, so
// aiming uploads nothing: the lit slice is a small mesh over the plate that shows the second picture.
import * as THREE from 'three';
import { FONT, wrap } from './panels/_kit.js';
import { drawIcon as inkIcon } from './ink.js';

const DEG = Math.PI / 180, STEP = 45, DEAD = 4, BACK = 3.4, STICKY = 7; // degrees the ray moves: out of the middle, back into it, and past the edge of a slice before the next one takes over
const HALF = 12, HOLE = 0.335, FRONT = 41; // degrees from the middle to the rim as the eye sees it, the part of it that is the hole, and drawn over every panel, under the hands
const S = 832, PX = S / 2 / (HALF * 1.03), CW = S * 2 / 5, CH = 236, R = HALF * PX; // pixels: one plate, one degree, a cell for the middle, the radius
const INK = { // dark glass in a metal rim, in both themes, as the menus on the wrists
  dark: { fill: '#1d2328', edge: '#59636d', hole: '#0e1216', text: '#f3ead7', icon: '#2dd4bf', muted: '#a3abb3', pale: '#667079', palefill: '#14181c', on: '#14706a', rim: '#2dd4bf', offOn: '#3a434b' },
  light: { fill: '#1d2328', edge: '#8a949e', hole: '#0e1216', text: '#f3ead7', icon: '#2dd4bf', muted: '#a3abb3', pale: '#667079', palefill: '#14181c', on: '#14706a', rim: '#2dd4bf', offOn: '#3a434b' },
};

/** The slice for a ray that went dx degrees to the right and dy up: 0 is the top one, then clockwise. -1: the middle. last: the one pointed at before, which stays a little longer. */
export function pickSlice(dx, dy, last = -1) {
  const r = Math.hypot(dx, dy); if (r < (last >= 0 ? BACK : DEAD)) return -1; const a = Math.atan2(dx, dy) / DEG;
  if (last >= 0) { const off = Math.abs(((a - last * STEP) % 360 + 540) % 360 - 180); if (off < STEP / 2 + STICKY) return last; } return (Math.round(a / STEP) + 8) % 8;
}

export function createWheel({ scene, icons = {}, theme = 'dark' }) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'); canvas.width = S * 2; canvas.height = S + CH * 2; const W = canvas.width, H = canvas.height;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const group = new THREE.Group(), mesh = (geo, order) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); m.renderOrder = FRONT + order; m.frustumCulled = false; m.raycast = () => {}; group.add(m); return m; };
  const round = S / 2 / R; // the plate has a margin around its rim
  const plate = mesh(new THREE.PlaneGeometry(2 * round, 2 * round), 0), lit = mesh(slicesGeometry(), 0.1), middle = mesh(new THREE.PlaneGeometry(CW / R, CH / R), 0.2);
  group.name = 'quick-wheel'; group.visible = false; scene.add(group);
  plate.geometry.attributes.uv.array.set([0, 1, S / W, 1, 0, 1 - S / H, S / W, 1 - S / H]);
  let list = [], key = '', at = -1, open = false, primed = false, alpha = 0, uploads = 0;

  /** All eight slices in one geometry, each a run of triangles, with the lit picture on them. */
  function slicesGeometry() {
    const pos = [], uv = [], idx = [], N = 10; for (let k = 0; k < 8; k++) for (let i = 0; i <= N; i++) for (const r of [HOLE, 1.02]) { const a = (k * STEP - STEP / 2 + STEP * i / N) * DEG, x = Math.sin(a) * r, y = Math.cos(a) * r; pos.push(x, y, 0); uv.push((S * 1.5 + x * R) / W, 1 - (S / 2 - y * R) / H); }
    for (let k = 0; k < 8; k++) for (let i = 0; i < N; i++) { const o = (k * (N + 1) + i) * 2; idx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.userData.run = N * 6; return q;
  }
  function icon(name, x, y, size, color) { const d = icons[name]; if (!d) return; g.save(); g.translate(x, y); g.scale(size / 24, size / 24); g.translate(-12, -12); g.fillStyle = color; inkIcon(g, d); g.restore(); }
  /** One line, smaller when it is too wide. */
  function line(s, x, y, size, weight, color, most, least = 1.15) { let k = size; const set = () => { g.font = `${weight} ${Math.round(k * PX)}px ${FONT}`; }; for (set(); k > least && g.measureText(s).width > most; set()) k -= 0.05; g.fillStyle = color; g.fillText(s, x, y, most); }
  function paint() {
    const C = INK[theme] || INK.dark; g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const on of [false, true]) {
      const cx = S / 2 + (on ? S : 0), cy = S / 2; if (!on) { g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = C.hole; g.fill(); g.beginPath(); g.arc(cx, cy, R + 3, 0, 7); g.strokeStyle = C.edge; g.lineWidth = 8; g.stroke(); g.beginPath(); g.arc(cx, cy, R - 1, 0, 7); g.strokeStyle = '#0b0e11'; g.lineWidth = 2; g.stroke(); } // behind the gaps, so that no graph shines through, and the rim
      list.forEach((s, k) => {
        const a = (k * STEP - 90) * DEG, half = (STEP / 2) * DEG, r0 = HOLE * R + 5, r1 = R - 6, gap = r => 4 / r, off = !!s.off, ink = on ? '#ffffff' : off ? C.pale : C.text;
        g.beginPath(); g.arc(cx, cy, r1, a - half + gap(r1), a + half - gap(r1)); g.arc(cx, cy, r0, a + half - gap(r0), a - half + gap(r0), true); g.closePath(); g.fillStyle = on ? off ? C.offOn : C.on : off ? C.palefill : C.fill; g.fill(); if (!off) { const shine = g.createRadialGradient(cx, cy, r0, cx, cy, r1); shine.addColorStop(0, on ? '#2dd4bf40' : '#00000040'); shine.addColorStop(1, on ? '#2dd4bf00' : '#ffffff14'); g.fillStyle = shine; g.fill(); } g.strokeStyle = on && !off ? C.rim : '#39424b'; g.lineWidth = on ? 5 : 2.5; g.stroke();
        const flat = k % 4 === 2, x = cx + Math.cos(a) * R * 0.685, y = cy + Math.sin(a) * R * 0.69 + (k % 4 ? 0 : -0.1 * PX), most = R * (k % 4 === 0 ? 0.49 : flat ? 0.55 : 0.52); // names keep off the edges
        icon(s.icon, x, y - 1.15 * PX, 2.3 * PX, on || off ? ink : C.icon); line(s.label, x, y + 1.0 * PX, 1.45, on ? 600 : 500, ink, most);
      });
    }
    g.beginPath(); g.arc(S / 2, S / 2, HOLE * R - 3, 0, 7); g.fillStyle = C.hole; g.fill(); g.strokeStyle = C.edge; g.lineWidth = 2.5; g.stroke();
    [null, ...list].forEach((s, i) => {
      const x = (i % 5 + 0.5) * CW, y = S + (Math.floor(i / 5) + 0.5) * CH, most = HOLE * R * 1.8; if (!s) { line('Let go here', x, y - 0.8 * PX, 1.25, 500, C.muted, most); line('to cancel', x, y + 0.8 * PX, 1.25, 500, C.muted, most); return; }
      if (!s.off) return line(s.label, x, y, 1.5, 600, C.text, most); const why = wrap(s.off, most, Math.round(1.15 * PX), 400, 3).lines; line(s.label, x, y - (why.length * 0.72 + 0.1) * PX, 1.35, 600, C.muted, most * 0.86); why.forEach((t, n) => line(t, x, y + (n * 1.42 + 0.95 - (why.length - 1) * 0.6) * PX, 1.15, 400, C.text, most));
    }); tex.needsUpdate = true; uploads++;
  }
  function show(k) {
    at = k; lit.visible = k >= 0; if (k >= 0) lit.geometry.setDrawRange(k * lit.geometry.userData.run, lit.geometry.userData.run);
    const i = k + 1, x = (i % 5) * CW / W, y = 1 - (S + Math.floor(i / 5) * CH) / H, uv = middle.geometry.attributes.uv; uv.array.set([x, y, x + CW / W, y, x, y - CH / H, x + CW / W, y - CH / H]); uv.needsUpdate = true;
  }
  const fade = () => { for (const m of [plate, lit, middle]) m.material.opacity = alpha; };
  return {
    /** Paints what changed and shows it unseen for a moment, so that the frame in which it opens has no texture to upload. */
    prepare(next) { const k = theme + next.map(s => [s.name, s.label, s.icon, s.off].join('/')).join('|'); list = next; if (k !== key) { key = k; paint(); } if (!open) { primed = true; alpha = 0; fade(); show(-1); group.visible = true; } },
    /** at: the middle. head: it faces this point. Both in the world. */
    open(next, middleAt, head) { this.prepare(next); open = true; primed = false; show(-1); group.position.copy(middleAt); group.up.set(0, 1, 0); group.lookAt(head); group.scale.setScalar(Math.tan(HALF * DEG) * Math.max(0.35, middleAt.distanceTo(head))); },
    /** Gives the slice that is newly pointed at, -1 for the middle, or null when nothing changed. */
    aim(dx, dy) { if (!open) return null; const k = pickSlice(dx, dy, at); if (k === at) return null; show(k); return k; },
    /** It goes, and gives what was chosen: a slice, or null for the middle. */
    end(dx, dy) { if (!open) return null; this.aim(dx, dy); open = false; return at < 0 ? null : list[at]; },
    /** Puts it away with nothing chosen. */
    close() { open = primed = false; },
    update(dt, still = false) { if (!group.visible) return; const to = open ? 1 : 0; if (alpha !== to) { alpha = still ? to : to > alpha ? Math.min(1, alpha + dt / 0.1) : Math.max(0, alpha - dt / 0.14); fade(); } if (!open && !primed && alpha === 0) group.visible = false; },
    setTheme(t) { theme = t; }, get isOpen() { return open; }, parts: () => [group], /** For tests. */ state: () => ({ open, at, alpha, uploads, shown: group.visible && alpha > 0, labels: list.map(s => s.label), off: list.map(s => s.off), pos: group.position.toArray(), scale: group.scale.x }),
  };
}
