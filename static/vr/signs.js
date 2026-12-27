// The districts of the wall in schema.js: a faint patch behind each, and its name above. One draw for the patches, one for each name.
import * as THREE from 'three';
import { WALL, bend, onWall } from './schema.js';

export function createSigns(parent) {
  const group = new THREE.Group(); group.name = 'districts'; group.visible = false; parent.add(group); let shown = null, theme = null, far = 1;
  const drop = () => { for (const x of [...group.children]) { x.removeFromParent(); x.geometry.dispose(); x.material.map?.dispose(); x.material.dispose(); } };
  function patches(list, dark) {
    const p = [], c = [], at = [], tint = new THREE.Color(), r = WALL.radius + 0.14;
    for (const d of list) {
      const nx = Math.max(2, Math.ceil(d.w / 5)), ny = Math.max(2, Math.ceil(d.h / 6)), base = p.length / 3, x0 = d.x + 0.5, y0 = d.y + 0.5, w = d.w - 1, h = d.h - 1; tint.set(d.color).lerp(new THREE.Color(dark ? '#8a93a0' : '#59636e'), 0.35);
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { p.push(...onWall(x0 + w * i / nx, y0 + h * j / ny, r + (d.lean || 0) * j / ny)); c.push(tint.r, tint.g, tint.b); }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; at.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(at);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: dark ? 0.1 : 0.13, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); m.renderOrder = -4; m.frustumCulled = false; m.userData = { flat: Float32Array.from(p) }; return m;
  }
  function name(d, dark) { // as high as it can be read from the middle, and never wider than its district
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '600 64px GXRoboto, Roboto, system-ui, sans-serif', more = ` ${d.count}`; g.font = font; const a = Math.ceil(g.measureText(d.label).width), b = Math.ceil(g.measureText(more).width); cv.width = a + b + 16; cv.height = 84;
    g.font = font; g.textBaseline = 'middle'; g.fillStyle = dark ? '#f0f0f0' : '#303030'; g.fillText(d.label, 8, 44); g.fillStyle = dark ? '#a9adb6' : '#6b6b6b'; g.fillText(more, 8 + a, 44); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const deg = Math.PI / 180, r = WALL.radius + 0.1 + (d.lean || 0), h = Math.min(d.head ? 2.3 : 2.7, (d.w - 2) / (cv.width / cv.height)) * deg * r, w = h * cv.width / cv.height, el = d.y + d.h - (d.head ? 0.4 + d.head / 2 : 0.7 + WALL.head / 2), mid = d.lean ? -w / r / deg / 2 : d.x + 1.4, az = mid + w / r / deg / 2; // the name of a tier, which goes all the way round, is in front
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.userData = { left: mid, centred: !!d.lean, top: el + h / r / deg / 2, r, w, h, most: Math.max(1, Math.min((d.w - 1.6) / (w / r / deg), d.h * 0.5 / (h / r / deg))) }; m.renderOrder = -3; return m;
  }
  /** Puts the patches and names where the wall is when it stands `out` times as far away. */
  function place(out) {
    far = out; const deg = Math.PI / 180; for (const m of group.children) {
      const { flat, left, centred, top, r, w, h, most } = m.userData; if (!flat) { // further away a name grows, as far as its district has room, or nobody could read it
        const k = Math.min(out, most), az = centred ? 0 : left + w * k / r / deg / 2, el = top - h * k / r / deg / 2; m.scale.setScalar(k); m.renderOrder = out > 1.5 ? 4 : -3; m.material.depthTest = out <= 1.5;
        m.position.fromArray(onWall(az / out, el / out, r * out)); m.rotation.set(el / out * deg, -az / out * deg, 0, 'YXZ'); continue; }
      const to = m.geometry.attributes.position; to.array.set(flat); for (let i = 0; i < flat.length; i += 3) bend(to.array, i, out); to.needsUpdate = true;
    }
  }
  return { group, place, /** The meshes with the names, so that no caption is put over them. */ names: () => (group.visible ? group.children.filter(m => !m.userData.flat) : []),
    /** list: the districts of wallOf(), or null to take them away. */
    show(list, dark) { group.visible = !!list; if (!list || list === shown && dark === theme) return; shown = list; theme = dark; drop(); group.add(patches(list, dark)); for (const d of list) if (d.w > 5) group.add(name(d, dark)); place(far); },
    dispose() { drop(); group.removeFromParent(); } };
}
