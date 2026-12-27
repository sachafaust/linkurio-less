// What stands behind the types of the data schema: the districts of the wall, a faint patch and a name each, and the shelves of Layers,
// solid and with their names on the board under their front edge. One draw for the patches or the shelves, and one for all the names.
import * as THREE from 'three';
import { SHELF, WALL, bend, boardAt, narrow, onWall } from './schema.js';

const DEG = Math.PI / 180, SIDES = 58; // degrees from the middle at which the name of a shelf stands again, for who looks to the side from the inside
export function createSigns(parent) {
  const group = new THREE.Group(); group.name = 'districts'; group.visible = false; parent.add(group); let shown = null, theme = null, far = 1, fold = null, lit = -1, body = null, letters = null, plates = []; const at = new THREE.Vector3(), inverse = new THREE.Matrix4();
  const drop = () => { for (const x of [...group.children]) { x.removeFromParent(); x.geometry.dispose(); x.material.map?.dispose(); x.material.dispose(); } body = letters = null; plates = []; lit = -1; };
  function mesh(p, c, index, more) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(index);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false, ...more })); m.renderOrder = -4; m.frustumCulled = false; m.userData = { flat: Float32Array.from(p) }; return m;
  }
  function patches(list, dark) {
    const p = [], c = [], index = [], tint = new THREE.Color(), r = WALL.radius + 0.14;
    for (const d of list) {
      const nx = Math.max(2, Math.ceil(d.w / 5)), ny = Math.max(2, Math.ceil(d.h / 6)), base = p.length / 3, x0 = d.x + 0.5, y0 = d.y + 0.5, w = d.w - 1, h = d.h - 1; tint.set(d.color).lerp(new THREE.Color(dark ? '#8a93a0' : '#59636e'), 0.35);
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { p.push(...onWall(x0 + w * i / nx, y0 + h * j / ny, r)); c.push(tint.r, tint.g, tint.b); }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    }
    return mesh(p, c, index, { transparent: true, opacity: dark ? 0.1 : 0.13, depthWrite: false });
  }
  /** Solid, so that what runs behind a shelf is behind it: from the bottom of its board to its back edge, in strips of one color, the front edge the brightest. */
  function shelves(list, dark) {
    const p = [], c = [], index = [], own = new THREE.Color(), ground = new THREE.Color(dark ? '#1b1f26' : '#f1f1ef'), white = new THREE.Color('#ffffff'), part = [];
    const strip = (d, a, b, ra, rb, ca, cb) => { const n = Math.ceil(d.w / 4), o = p.length / 3; for (let i = 0; i <= n; i++) for (const [el, r, q] of [[a, ra, ca], [b, rb, cb]]) { p.push(...onWall(d.x + d.w * i / n, el, r)); c.push(q.r, q.g, q.b); } for (let i = 0; i < n; i++) { const k = o + i * 2; index.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); } };
    for (const d of list) {
      own.set(d.color); const of = (k, w = 0) => ground.clone().lerp(own, k).lerp(white, dark ? w : 0), { front: r, lean, base: y, head } = d, back = d.y + d.h, start = p.length / 3, surface = back - y;
      strip(d, d.y, d.y + 0.2, r, r, of(0.6), of(0.6)); strip(d, d.y + 0.2, y - 0.42, r, r, of(dark ? 0.34 : 0.5), of(dark ? 0.46 : 0.6)); strip(d, y - 0.42, y, r, r, of(1, 0.3), of(1, 0.45)); // the board, and the bright edge over it
      strip(d, y, y + surface * 0.3, r, r + lean * 0.3, of(dark ? 0.4 : 0.55), of(dark ? 0.26 : 0.42)); strip(d, y + surface * 0.3, back, r + lean * 0.3, r + lean, of(dark ? 0.26 : 0.42), of(dark ? 0.12 : 0.25)); strip(d, back, back + 0.15, r + lean, r + lean, of(0.6), of(0.6)); part.push([start, p.length / 3]);
    }
    const m = mesh(p, c, index); m.userData.part = part; m.userData.own = Float32Array.from(c); return m;
  }
  /** The names: as high as they can be read from the middle, and never wider than their district. All of them stand in one picture and are one draw. */
  function naming(list, dark) {
    const H = list[0].head ? 72 : 84, W = 2048, cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '600 64px GXRoboto, Roboto, system-ui, sans-serif', spots = []; g.font = font; let x = 0, y = 0;
    for (const d of list) if (d.w > 5) { const more = ` ${d.count}`, a = Math.ceil(g.measureText(d.label).width), w = Math.min(W, a + Math.ceil(g.measureText(more).width) + 16); if (x + w > W) { x = 0; y += H + 4; } spots.push({ d, more, a, w, x, y }); x += w + 4; }
    cv.width = W; cv.height = y + H; g.font = font; g.textBaseline = 'middle'; plates = [];
    for (const { d, more, a, w, x: X, y: Y } of spots) {
      g.fillStyle = dark ? d.head ? '#ffffff' : '#f0f0f0' : d.head ? '#101010' : '#303030'; g.fillText(d.label, X + 8, Y + H / 2 + 2); g.fillStyle = dark ? d.head ? '#d5d9df' : '#a9adb6' : d.head ? '#333333' : '#6b6b6b'; g.fillText(more, X + 8 + a, Y + H / 2 + 2);
      const wide = w / H, uv = [X / W, (X + w) / W, 1 - (Y + H) / cv.height, 1 - Y / cv.height], make = (width, height, data) => { const o = new THREE.Object3D(); o.geometry = { parameters: { width, height } }; o.userData = { w: width, h: height, uv, ...data }; plates.push(o); };
      if (d.head) { const r = d.front - 0.1, h = (d.head - 0.6) * DEG * r, k = list.indexOf(d); for (const az of d.w > SIDES * 2 + 20 ? [0, -SIDES, SIDES] : [0]) make(h * wide, h, { shelf: k, az, el: d.y + (d.head - 0.1) / 2, r, most: 2.4 }); continue; }
      const r = WALL.radius + 0.1, h = Math.min(2.7, (d.w - 2) / wide) * DEG * r, over = h / r / DEG; make(h * wide, h, { left: d.x + 1.4, top: d.y + d.h - 0.7 - WALL.head / 2 + over / 2, r, most: Math.max(1, Math.min((d.w - 1.6) / (over * wide), d.h * 0.5 / over)) });
    }
    if (!plates.length) return null; const map = new THREE.CanvasTexture(cv), geo = new THREE.BufferGeometry(), index = []; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; plates.forEach((_, k) => { const i = k * 4; index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); });
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(plates.length * 12), 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(plates.flatMap(({ userData: { uv: [l, r, b, t] } }) => [l, b, r, b, l, t, r, t]), 2)); geo.setIndex(index);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.name = 'names'; m.frustumCulled = false; m.renderOrder = -3; return m;
  }
  let list_ = [], back_ = false;
  const openOf = k => (fold ? fold[k] : 1), foldedOn = (d, e, p, i) => { const r = Math.hypot(p[i], p[i + 1], p[i + 2]), az = Math.atan2(p[i], -p[i + 2]) * e, el = Math.asin(p[i + 1] / r), low = d.y * DEG, y = low + (el - low) * e, c = Math.cos(y) * r; p[i] = Math.sin(az) * c; p[i + 1] = Math.sin(y) * r; p[i + 2] = -Math.cos(az) * c; }; // it grows out of the middle of its lower edge
  /** Puts the patches, the shelves and the names where the wall is when it stands `out` times as far away. */
  function place(out) {
    far = out; const less = 1 / narrow(out), flatter = Math.sqrt(less); /* how many times narrower and lower it looks */ if (body) {
      const u = body.userData, to = body.geometry.attributes.position, a = to.array; a.set(u.flat); if (u.part && fold) u.part.forEach(([i0, i1], k) => { if (fold[k] < 1) for (let i = i0; i < i1; i++) foldedOn(list_[k], fold[k], a, i * 3); }); for (let i = 0; i < a.length; i += 3) bend(a, i, out); to.needsUpdate = true;
    }
    if (!letters) return; const to = letters.geometry.attributes.position, up = !list_[0].head && less > 1.6; letters.renderOrder = up ? 4 : -3; letters.material.depthTest = !up;
    plates.forEach((m, j) => {
      const u = m.userData, { r, w, h, most } = u; let az, el, k; if (u.shelf !== undefined) { const d = list_[u.shelf], e = openOf(u.shelf); k = Math.min(out / flatter, most) * e; az = u.az && Math.sign(u.az) * Math.min(SIDES / flatter, d.w / 2 / less - (w * k / r / DEG / 2 + 2) / out) * e; /* further to the side than the shelf itself came in, or the bars would cover the lowest one */ el = (d.y + (u.el - d.y) * e) / flatter; m.visible = e > 0.05 && (!u.az || less < 2.6); }
      else { k = out * Math.min(1, most / less); az = u.left / less + w * k / r / DEG / 2 / out; el = u.top / flatter - h * k / r / out / DEG / 2; } // further away a name grows, as far as its district has room, or nobody could read it
      m.scale.setScalar(Math.max(1e-3, k)); m.position.fromArray(onWall(az, el, r * out)); m.rotation.set(el * DEG, -az * DEG, 0, 'YXZ'); m.updateMatrix(); for (let c = 0; c < 4; c++) { at.set(m.visible ? (c % 2 - 0.5) * w : 0, m.visible ? ((c >> 1) - 0.5) * h : 0, 0).applyMatrix4(m.matrix); to.setXYZ(j * 4 + c, at.x, at.y, at.z); }
    }); to.needsUpdate = true;
  }
  return { group, place, /** Where the names stand, as planes, so that no caption is put over them. */ names: () => (group.visible ? plates : []),
    /** The middle of the name of each shelf, in the world. */ points: () => plates.filter(m => !m.userData.az).map(m => parent.localToWorld(m.position.clone())),
    /** How far each shelf is unfolded, or null: all of them are. */ unfold(k) { fold = k; place(far); },
    /** The shelf whose board a ray meets, or -1. ray: { o, d } in the world. */
    pick(ray) { if (!group.visible || !list_[0]?.head || fold) return -1; parent.updateWorldMatrix(true, false); inverse.copy(parent.matrixWorld).invert(); const o = new THREE.Vector3(...ray.o).applyMatrix4(inverse), d = at.set(...ray.d).transformDirection(inverse), R = SHELF.front * far, b = o.dot(d), q = b * b - o.lengthSq() + R * R; if (q <= 0) return -1; const t = Math.sqrt(q) - b; return t > 0 ? boardAt(list_, o.addScaledVector(d, t).toArray(), far) : -1; },
    /** Lights a shelf that is pointed at. */
    light(k) { if (k === lit || !body?.userData.own) return; const c = body.geometry.attributes.color, { own, part } = body.userData; for (const j of [lit, k]) if (part[j]) for (let i = part[j][0] * 3; i < part[j][1] * 3; i++) c.array[i] = j === k ? Math.min(1, own[i] * 1.7 + 0.012) : own[i]; lit = k; c.needsUpdate = true; },
    /** A route is on show and nothing may compete with it: all of this steps back. */
    away(on) { if (!body || on === back_) return; back_ = on; const solid = !!list_[0]?.head, m = body.material; m.transparent = on || !solid; m.opacity = (on ? 0.14 : 1) * (solid ? 1 : theme ? 0.1 : 0.13); m.depthWrite = solid && !on; m.needsUpdate = true; if (letters) letters.material.opacity = on ? 0.3 : 1; },
    /** list: the districts of wallOf(), the shelves of tiersOf(), or null to take them away. */
    show(list, dark) { group.visible = !!list; if (!list || list === shown && dark === theme) return; shown = list_ = list; theme = dark; back_ = false; drop(); group.add(body = list[0]?.head ? shelves(list, dark) : patches(list, dark)); if (letters = naming(list, dark)) group.add(letters); place(far); },
    dispose() { drop(); group.removeFromParent(); } };
}
