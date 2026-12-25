// Canvas-texture panels for the VR page. Text goes through fillText only: names come from the database.
import * as THREE from 'three';

export const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';

export function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
// ARNs and ids differ at the tail, so long text loses its middle.
export function clip(text, max) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const head = Math.ceil((max - 1) * 0.55);
  return s.slice(0, head) + '…' + s.slice(s.length - (max - 1 - head));
}
export function fitText(g, text, width) {
  let s = clip(text, 400);
  if (g.measureText(s).width <= width) return s;
  let lo = 1, hi = s.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(clip(s, m)).width <= width) lo = m; else hi = m - 1; }
  return clip(s, lo);
}
export function canvasTexture(w, h, aniso = 4) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  return { canvas, g: canvas.getContext('2d'), tex };
}

// A flat panel with rectangular buttons. draw(g, panel) paints it and calls panel.button().
export class Panel {
  constructor({ w, h, px, draw, name }) {
    this.name = name; this.w = w; this.h = h; this.pw = Math.round(w * px); this.ph = Math.round(h * px);
    const { canvas, g, tex } = canvasTexture(this.pw, this.ph);
    this.canvas = canvas; this.g = g; this.tex = tex; this.draw = draw; this.buttons = [];
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: true, toneMapped: false }));
    this.mesh.renderOrder = 5; this.mesh.userData.panel = this;
    // Hover is its own quad, so pointing at a button never uploads the texture again.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false }));
    this.glow.position.z = 0.002; this.glow.renderOrder = 6; this.glow.visible = false; this.mesh.add(this.glow);
  }
  get visible() { return this.mesh.visible; }
  set visible(v) { this.mesh.visible = v; if (!v) this.glow.visible = false; }
  redraw() {
    const g = this.g; this.buttons = [];
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.pw, this.ph);
    g.fillStyle = 'rgba(14,20,30,0.96)'; roundRect(g, 2, 2, this.pw - 4, this.ph - 4, 28); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 3; g.stroke();
    this.draw(g, this); this.tex.needsUpdate = true;
  }
  text(s, x, y, size, color = '#e8edf4', width = this.pw - x - 32, weight = 400) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(fitText(g, s, width), x, y);
  }
  button(label, x, y, w, h, act, { on = false, off = false, size = 34, id = label } = {}) {
    const g = this.g;
    g.fillStyle = off ? '#1a212c' : on ? '#e07a5f' : '#2a3546'; roundRect(g, x, y, w, h, 16); g.fill();
    g.font = `500 ${size}px ${FONT}`; g.fillStyle = off ? '#66717f' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const at = label.indexOf(' ');
    if (at > 0 && h > size * 2.6 && g.measureText(label).width > w - 20) { // two lines before any cut
      g.fillText(fitText(g, label.slice(0, at), w - 20), x + w / 2, y + h / 2 - size * 0.58);
      g.fillText(fitText(g, label.slice(at + 1), w - 20), x + w / 2, y + h / 2 + size * 0.62);
    } else g.fillText(fitText(g, label, w - 20), x + w / 2, y + h / 2 + 2);
    if (!off) this.buttons.push({ id, x, y, w, h, act });
  }
  hit(uv) {
    const x = uv.x * this.pw, y = (1 - uv.y) * this.ph;
    return this.buttons.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  }
  highlight(b) {
    this.glow.visible = !!b; if (!b) return;
    this.glow.scale.set((b.w / this.pw) * this.w, (b.h / this.ph) * this.h, 1);
    this.glow.position.x = ((b.x + b.w / 2) / this.pw - 0.5) * this.w;
    this.glow.position.y = (0.5 - (b.y + b.h / 2) / this.ph) * this.h;
  }
}
