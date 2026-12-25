// The words at the ends of a badge pull: up to eight plates in one draw call, always turned to the head and always in front.
import * as THREE from 'three';

const MAX = 8, W = 560, H = 92, WIDE = 0.135, /* half of a plate at 1.5 m: ten degrees wide, letters of nearly one */ HIGH = WIDE * H / W;
export function createFan(scene) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H * MAX; const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.BufferGeometry(), at = new Float32Array(MAX * 12), uv = new Float32Array(MAX * 8), index = []; for (let i = 0; i < MAX; i++) { const a = i * 4, y0 = 1 - (i + 1) / MAX, y1 = 1 - i / MAX; uv.set([0, y0, 1, y0, 1, y1, 0, y1], i * 8); index.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); mesh.renderOrder = 7; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
  const r = new THREE.Vector3(), u = new THREE.Vector3(); let shown = '';
  /** strands of createPull(), the key of the chosen one, the colours, the orientation of the head, the badge they start from. null hides them. */
  function set(strands, active, dark, quat, head, from = null) {
    mesh.visible = !!strands?.length; if (!mesh.visible) { shown = ''; return; } const list = strands.slice(0, MAX), key = active + dark + list.map(s => s.key + s.count + s.over).join();
    if (key !== shown) {
      shown = key; g.clearRect(0, 0, W, H * MAX); g.textBaseline = 'middle';
      list.forEach((s, i) => { const on = s.key === active, y = i * H, count = s.count == null ? '' : s.count.toLocaleString('en-US'); g.beginPath(); g.roundRect(3, y + 4, W - 6, H - 8, 14); g.fillStyle = on ? '#148f8a' : dark ? '#2c3136' : '#ffffff'; g.fill(); g.lineWidth = 3; g.strokeStyle = on ? '#2dd4bf' : dark ? '#565e67' : '#b8bdc4'; g.stroke();
        g.fillStyle = on || dark ? '#ffffff' : '#303030'; g.font = '500 50px GXRoboto, Roboto, sans-serif'; g.textAlign = 'right'; g.fillText(count, W - 20, y + H / 2 + 2); const room = W - 52 - g.measureText(count).width; g.textAlign = 'left'; let t = s.label; while (t.length > 3 && g.measureText(t).width > room) t = t.slice(0, -2).replace(/…$/, '') + '…'; g.fillText(t, 20, y + H / 2 + 2); }); tex.needsUpdate = true;
    }
    r.set(1, 0, 0).applyQuaternion(quat); u.set(0, 1, 0).applyQuaternion(quat); geo.setDrawRange(0, list.length * 6);
    list.forEach((s, i) => { const k = Math.max(0.5, Math.hypot(s.tip[0] - head.x, s.tip[1] - head.y, s.tip[2] - head.z)) / 1.5, w = WIDE * k, h = HIGH * k, side = from ? (s.tip[0] - from[0]) * r.x + (s.tip[1] - from[1]) * r.y + (s.tip[2] - from[2]) * r.z : 0, out = Math.abs(side) < 0.02 ? 0 : Math.sign(side) * w * 0.85; [[-w, -h], [w, -h], [w, h], [-w, h]].forEach(([a, b], q) => { for (let c = 0; c < 3; c++) at[i * 12 + q * 3 + c] = s.tip[c] + r.getComponent(c) * (a + out) + u.getComponent(c) * b; }); }); geo.attributes.position.needsUpdate = true;
  }
  return { set, mesh };
}
