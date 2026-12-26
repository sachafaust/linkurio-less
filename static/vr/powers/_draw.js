// What the large powers draw with: ribbons (many straight pieces in one draw) and signs (a pill with a name and a second line).
// Colours are plain sRGB from end to end, like in view.js, so the shaders write them as they are.
export const rgb = hex => { const n = parseInt(String(hex || '#7f7f7f').slice(1, 7), 16) || 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const LOOK = {
  dark: { bg: '#262a31', card: '#14181d', text: '#f0f0f0', muted: '#a9adb6', line: '#4a4f59', accent: '#2dd4bf', hot: '#0f5f58', wall: '#20262d', ground: '#15191e', grid: '#39424d', link: '#9fb0bf' },
  light: { bg: '#f1f1ef', card: '#ffffff', text: '#303030', muted: '#6b6b6b', line: '#c9cccf', accent: '#148f8a', hot: '#d5efec', wall: '#55606b', ground: '#dfe1e0', grid: '#c0c5c8', link: '#6d7780' },
};
export const lookOf = kit => LOOK[kit.theme] || LOOK.dark;

/** Straight pieces from a to b in the space of their parent. flat: they lie on the ground with soft edges. least: how thin they may look, in radians. */
export function ribbons({ THREE }, max, { flat = false, depth = true, order = 2, least = 0.0008 } = {}) {
  const g = new THREE.InstancedBufferGeometry(), at = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -1, 0, 0.5, -1, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; const from = at('aFrom', 4), to = at('aTo', 3), color = at('aColor', 4); // aFrom.w: half the width
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: depth, side: THREE.DoubleSide, toneMapped: false, uniforms: { power: { value: 1 }, least: { value: least }, far: { value: 1e6 } },
    vertexShader: `attribute vec4 aFrom, aColor; attribute vec3 aTo; uniform float least; varying vec4 vC; varying float vX, vD;
void main() { vec3 a = (modelMatrix * vec4(aFrom.xyz, 1.)).xyz, b = (modelMatrix * vec4(aTo, 1.)).xyz, p = mix(a, b, position.x + 0.5), d = b - a, f = cameraPosition - p; vD = length(f);
  vec3 s = cross(d, ${flat ? 'vec3(0., 1., 0.)' : 'f'}); s /= max(length(s), 1e-6); p += s * position.y * max(aFrom.w * length(modelMatrix[0].xyz), vD * least); vC = aColor; vX = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (aColor.a <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: `uniform float power, far; varying vec4 vC; varying float vX, vD; void main() { float x = abs(vX); gl_FragColor = vec4(vC.rgb, vC.a * power * exp(-vD / far) * ${flat ? '(1. - x) * (1. - x)' : '(1. - smoothstep(1. - fwidth(vX) * 1.5, 1., x))'}); }` }));
  m.frustumCulled = false; m.renderOrder = order; m.raycast = () => {}; let k = 0;
  return { mesh: m, get count() { return k; }, clear() { k = 0; }, set power(v) { m.material.uniforms.power.value = v; m.visible = v > 0.004; }, set far(v) { m.material.uniforms.far.value = v; },
    add(ax, ay, az, bx, by, bz, c, alpha, wide) { if (k >= max) return -1; from.setXYZW(k, ax, ay, az, wide); to.setXYZ(k, bx, by, bz); color.setXYZW(k, c[0], c[1], c[2], alpha); return k++; },
    paint(i, c, alpha) { color.setXYZW(i, c[0], c[1], c[2], alpha); }, painted() { color.needsUpdate = true; }, done() { g.instanceCount = k; from.needsUpdate = to.needsUpdate = color.needsUpdate = true; }, dispose() { m.removeFromParent(); g.dispose(); m.material.dispose(); } };
}

const W = 1024, H = 128, FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
const cut = (g, s, w) => { s = String(s ?? ''); if (g.measureText(s).width <= w) return s; const a = [...s]; while (a.length > 1 && g.measureText(a.join('') + '…').width > w) a.pop(); return a.join('').trimEnd() + '…'; };
/** A sign: its texture holds it twice, quiet and pointed at, so that pointing uploads nothing. high: its height in degrees as the wearer sees it. */
export function sign(kit, { high = 3.4, order = 7 } = {}) {
  const { THREE } = kit, cv = document.createElement('canvas'); cv.width = W; cv.height = H * 2; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.repeat.set(1, 0.5);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); m.renderOrder = order; m.frustumCulled = false; m.visible = false; m.raycast = () => {}; let key = '', wide = 0, hot = false; const v = new THREE.Vector3();
  const s = { mesh: m, get wide() { return wide; }, high, /** Degrees across, measured before it is painted. */
    /** text: { title, sub, more, color }. more: the second line while it is pointed at. True when it had to be painted. */
    set({ title, sub = '', more = sub, color = null }) {
      const C = lookOf(kit), now = [title, sub, more, color, kit.theme].join('\n'); if (now === key) return false; key = now; g.clearRect(0, 0, W, H * 2); const big = `600 46px ${FONT}`, small = `500 33px ${FONT}`, x = color ? 74 : 32, room = 520; g.font = big; title = cut(g, title, room); let w = g.measureText(title).width; g.font = small; sub = cut(g, sub, room); more = cut(g, more, room); w = Math.max(w, g.measureText(sub).width, g.measureText(more).width); const all = Math.ceil(x + w + 34);
      [[0, sub, C.card, C.line, 3], [H, more, C.hot, C.accent, 5]].forEach(([y, line, fill, edge, thick]) => {
        g.beginPath(); g.roundRect(5, y + 7, all - 10, H - 14, 34); g.fillStyle = fill; g.globalAlpha = 0.94; g.fill(); g.globalAlpha = 1; g.strokeStyle = edge; g.lineWidth = thick; g.stroke(); if (color) { g.beginPath(); g.arc(42, y + H / 2, 17, 0, 7); g.fillStyle = color; g.fill(); g.strokeStyle = '#f3ead7'; g.lineWidth = 3; g.stroke(); }
        g.textBaseline = 'alphabetic'; g.fillStyle = C.text; g.font = big; g.fillText(title, x, y + (line ? 58 : 80)); if (line) { g.fillStyle = y ? C.text : C.muted; g.font = small; g.fillText(line, x, y + 100); }
      });
      wide = high * all / H; map.repeat.x = all / W; map.needsUpdate = true; s.hot(hot); return true;
    },
    hot(on) { hot = on; map.offset.y = on ? 0 : 0.5; },
    /** Stands at a point of the world, faces the head, and looks the same size from anywhere. */
    stand(p, head, k = 1) { m.position.copy(p); m.parent.worldToLocal(m.position); m.lookAt(head); const d = p.distanceTo(head) * Math.PI / 180 * k / m.parent.getWorldScale(v).x; m.scale.set(wide * d, high * d, 1); },
    dispose() { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); map.dispose(); } };
  return s;
}
