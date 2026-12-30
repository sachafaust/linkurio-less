// A stage in front of the wearer, for the skills that lay the graph out like a drawing (rules, motif, worlds): places said as tangents
// of the view, cards with a picture on them, and which card or line a ray meets. All of it hangs in the graph, so it goes along with it.
// kit.THREE is used, so the fast tests can load this file.
const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
export const font = (size, weight = 500) => `${weight} ${size}px ${FONT}`;
export const plural = (n, w, many = w + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? w : many}`;
/** 'AWSLoadBalancerV2' as one reads it: 'Load Balancer V2'. */
export const plain = c => String(c ?? '').replace(/^(AWS|GCP|Azure|_ont_)(?=[A-Z])/, '').replace(/_/g, ' ').replace(/([a-z\d])([A-Z])(?=[a-z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2').replace(/\bGit (Hub|Lab)\b/g, 'Git$1').trim();
export const smooth = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/** The same numbers each time, from 0 to 1. */
export function random(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** far: metres to the middle of the stage. box: what is free, as tangents. */
export function createStage(kit, far = 2.1, free = undefined) { // free: which part of the view, as ui.free() says it, when a panel is about to go
  const { THREE } = kit, v = new THREE.Vector3(), w = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), R = kit.space.room(free), one = new THREE.Vector3();
  const box = { l: Math.max(-0.74, R.l), r: Math.min(0.74, R.r), t: Math.min(0.46, R.t), b: Math.max(-0.30, R.b + 0.07) }, scale = kit.graph.getWorldScale(new THREE.Vector3()).x;
  /** x, y: tangents. deep: metres behind the stage. A place in the graph. */
  const at = (x, y, deep = 0, out = new THREE.Vector3()) => { const d = far + deep; v.set(x * d, y * d, -d).applyAxisAngle(X, -R.g); kit.rig.localToWorld(v); return kit.local(v, out); };
  const o = at(0, 0), r = at(0.1, 0).sub(o).normalize(), u = at(0, 0.1).sub(o).normalize(), f = r.clone().cross(u).normalize(); // right, up, and towards the wearer
  return { box, far, scale, r, u, f, at, /** Metres of the world as a length in the graph. */ size: m => m / scale, /** A tangent as a length in the graph, at the middle of the stage. */ wide: t => t * far / scale,
    /** How the nodes stand now, moved and stretched so that they fill x, y (middle, tangents) and half, high (half its width and height). ids: only these, the others go along. */
    fill(rest, ids, x, y, half, high, out = new Float32Array(rest.length)) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], axes = [r, u, f], put = i => { one.fromArray(rest, i * 3); return axes.map(a => one.dot(a)); };
      for (const i of ids) put(i).forEach((d, k) => { lo[k] = Math.min(lo[k], d); hi[k] = Math.max(hi[k], d); }); const mid = lo.map((a, k) => (a + hi[k]) / 2), H = half * far / scale, V = high * far / scale, k = Math.min(H / Math.max(1e-4, (hi[0] - lo[0]) / 2), V / Math.max(1e-4, (hi[1] - lo[1]) / 2)), kd = Math.min(k, 0.45 / scale / Math.max(1e-4, (hi[2] - lo[2]) / 2)); at(x, y, 0, w);
      for (let i = 0; i < rest.length / 3; i++) { const p = put(i), a = (p[0] - mid[0]) * k, b = (p[1] - mid[1]) * k, c = (p[2] - mid[2]) * kd; out[i * 3] = w.x + r.x * a + u.x * b + f.x * c; out[i * 3 + 1] = w.y + r.y * a + u.y * b + f.y * c; out[i * 3 + 2] = w.z + r.z * a + u.z * b + f.z * c; } return out;
    } };
}

/** A card with a picture: paint(g, W, H, colors) draws it, place() puts it on the stage. wide, high: tangents. */
export function createCard(kit, stage, wide, high, px = 1500) {
  const { THREE } = kit, cv = document.createElement('canvas'), g = cv.getContext('2d'), W = Math.round(wide * px), H = Math.round(high * px); cv.width = W; cv.height = H; const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide })); mesh.renderOrder = 6; mesh.frustumCulled = false; mesh.raycast = () => {}; mesh.visible = false; kit.graph.add(mesh);
  const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4(), look = new THREE.Vector3(), rr = new THREE.Vector3(), uu = new THREE.Vector3();
  const card = { mesh, W, H, k: 1,
    paint(fn) { const dark = kit.theme !== 'light', C = dark ? { bg: '#14191d', line: '#2dd4bf', text: '#f0f0f0', muted: '#a9b0b8', bar: '#7b8590' } : { bg: '#ffffff', line: '#148f8a', text: '#303030', muted: '#606870', bar: '#a3abb3' }; g.clearRect(0, 0, W, H); g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 34); g.globalAlpha = 0.93; g.fillStyle = C.bg; g.fill(); g.globalAlpha = 1; g.strokeStyle = C.line; g.lineWidth = 5; g.stroke(); fn(g, W, H, C); map.needsUpdate = true; mesh.visible = true; },
    /** p: a place in the graph. It turns to the head and keeps the size it has on the stage. */
    place(p, k = 1) { kit.graph.worldToLocal(look.copy(kit.head.pos)).sub(p).normalize(); rr.crossVectors(stage.u, look).normalize(); uu.crossVectors(look, rr); mesh.position.copy(p); mesh.quaternion.setFromRotationMatrix(m.makeBasis(rr, uu, look)); mesh.scale.set(stage.wide(wide) * k, stage.wide(high) * k, 1); card.k = k; },
    /** Where a ray of the world meets it: { x, y } in its pixels, or null. */
    hit(ray, margin = 0) { if (!mesh.visible || !ray) return null; mesh.updateWorldMatrix(true, false); inv.copy(mesh.matrixWorld).invert(); o.fromArray(ray.o).applyMatrix4(inv); d.fromArray(ray.d).transformDirection(inv); /* its length does not matter */ if (Math.abs(d.z) < 1e-6) return null; const t = -o.z / d.z; if (t < 0) return null; const x = o.x + d.x * t, y = o.y + d.y * t; return Math.abs(x) > 0.5 + margin || Math.abs(y) > 0.5 + margin ? null : { x: (x + 0.5) * W, y: (0.5 - y) * H }; },
    dispose() { mesh.removeFromParent(); map.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); } };
  return card;
}
/** Text that never runs out of its line. */
export function line(g, text, x, y, most) { let s = String(text); if (g.measureText(s).width > most) { const a = [...s]; while (a.length > 1 && g.measureText(a.join('') + '…').width > most) a.pop(); s = a.join('').trimEnd() + '…'; } g.fillText(s, x, y); }
