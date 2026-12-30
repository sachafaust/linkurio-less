// Light for the powers that need it: glowing strips, and the one answer to "is this bare hand a fist". Not a power.
// kit.THREE comes in as an argument, so the fast tests can load this file.

const STRIP_VS = /* glsl */`uniform vec3 uHead; attribute vec3 aFrom, aTo, aColor; attribute vec3 aLook; varying vec2 vQ; varying float vL; varying vec3 vColor, vLook;
void main() { // aLook: half width in the space of the parent, strength at the start and at the end. The quad is wider than the strip: the rest is its glow
  vec3 a = (modelMatrix * vec4(aFrom, 1.)).xyz, b = (modelMatrix * vec4(aTo, 1.)).xyz, d = b - a, f = uHead - mix(a, b, position.x + 0.5); float l = length(d), w = max(aLook.x * length(modelMatrix[0].xyz), length(f) * 0.0007), pad = w * 4.;
  d = l > 1e-5 ? d / l : normalize(cross(f, vec3(0., 1., 0.01))); vec3 s = normalize(cross(d, f)); float x = (position.x + 0.5) * (l + 2. * pad) - pad, y = position.y * 2. * pad;
  vQ = vec2(x, y) / w; vL = l / w; vColor = aColor; vLook = aLook; gl_Position = projectionMatrix * viewMatrix * vec4(a + d * x + s * y, 1.); if (aLook.y + aLook.z <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const STRIP_FS = /* glsl */`varying vec2 vQ; varying float vL; varying vec3 vColor, vLook;
void main() { float d = length(vec2(vQ.x - clamp(vQ.x, 0., vL), vQ.y)), k = mix(vLook.y, vLook.z, vL > 0.01 ? clamp(vQ.x / vL, 0., 1.) : 0.), core = 1. - smoothstep(0.7, 1.15, d), glow = 0.42 * pow(max(0., 1. - d / 4.), 2.); float a = max(core, glow) * k; if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vColor, vec3(1.), 0.45 * core * core) * a, a * mix(0.45, 1., core)); }`;

/** Premultiplied: bright on a dark page like light, and still to be seen on a light one. */
export const glow = THREE => ({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
export function effect(THREE, parent, geo, mat, order) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.raycast = () => {}; parent.add(m); return m; }
export const drop = m => { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); };

/** Strips of light in one draw call: begin(), add() for each, end(). Points are arrays in the space of the parent. */
export function strips(THREE, parent, most, head, order = 4) {
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const at = Object.fromEntries(['aFrom', 'aTo', 'aColor', 'aLook'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); return [k, a]; })); let n = 0;
  const mesh = effect(THREE, parent, geo, new THREE.ShaderMaterial({ uniforms: { uHead: { value: head } }, vertexShader: STRIP_VS, fragmentShader: STRIP_FS, side: THREE.DoubleSide, ...glow(THREE) }), order); mesh.visible = false;
  return { mesh, begin() { n = 0; }, add(a, b, color, width, from = 1, to = from) { if (n >= most) return; const q = n++ * 3; at.aFrom.array.set(a, q); at.aTo.array.set(b, q); at.aColor.array.set(color, q); at.aLook.array[q] = width; at.aLook.array[q + 1] = from; at.aLook.array[q + 2] = to; },
    end() { mesh.visible = n > 0; geo.instanceCount = n; if (n) for (const a of Object.values(at)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 3); a.needsUpdate = true; } } };
}

let a = null, b = null;
/** A closed bare hand, also when the headset calls it a pinch: there the tip of the index finger stands away from the palm. A hand that points with one finger is none, or it would do things on its way to a key. */
export function bareFist(kit, s) {
  return s.kind === 'hand' && kit.shape(s) === 'fist' && fingertip(kit, s) < (s.buttons?.[0]?.pressed ? 0.1 : 0.135);
}
/** Metres from the wrist to the tip of the index finger, 0 when they are not seen. */
export function fingertip(kit, s) { a ||= new kit.THREE.Vector3(); b ||= new kit.THREE.Vector3(); return kit.hands.joint(s.id, 'index-finger-tip', a) && kit.hands.joint(s.id, 'wrist', b) ? a.distanceTo(b) : 0; }
/** The way a bare hand points, from the wrist to the knuckles: they hold still however the fingers curl. */
export function along(kit, s, out) { a ||= new kit.THREE.Vector3(); if (!kit.hands.joint(s.id, 'middle-finger-phalanx-proximal', out) || !kit.hands.joint(s.id, 'wrist', a)) return false; return out.sub(a).lengthSq() > 1e-6 ? !!out.normalize() : false; }
/** A name that fits a line of the bar. */
export const short = (s, k = 22) => { s = String(s ?? ''); return s.length <= k ? s : s.slice(0, Math.ceil(k / 2) - 1) + '…' + s.slice(-Math.floor(k / 2)); };
