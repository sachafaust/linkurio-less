// Soft light for the skills that show shells, trails and what glows: round lights and rings that face the wearer, and trails of vapour.
// Each kind is one draw call, in the space of the graph. Nothing is written per frame but what the caller sets. kit.THREE is used, so the fast tests can load this.
import { drop, effect, glow } from './_fx.js';

export const GLOW = 0, RING = 1, DASHED = 2, SHELL = 3, DOT = 4;
const FACE = 'uniform vec3 uHead; void facing(vec3 p, out vec3 r, out vec3 u, out vec3 f) { f = normalize(uHead - p); vec3 s = cross(vec3(0., 1., 0.), f); float l = length(s); r = l > 0.02 ? s / l : vec3(1., 0., 0.); u = cross(f, r); }';
const LIGHT_VS = `${FACE} attribute vec4 aAt, aColor; attribute float aKind; varying vec2 vQ; varying vec4 vC; varying float vK;
void main() { vec3 c = (modelMatrix * vec4(aAt.xyz, 1.)).xyz, r, u, f; facing(c, r, u, f); vQ = position.xy; vC = aColor; vK = aKind; vec3 p = c + (r * vQ.x + u * vQ.y) * aAt.w * length(modelMatrix[0].xyz); gl_Position = aColor.a > 0. ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.); }`;
const LIGHT_FS = `uniform float uDark, uNow; varying vec2 vQ; varying vec4 vC; varying float vK;
void main() { float d = length(vQ), a, w = fwidth(d) * 1.2; if (d > 1.) discard;
  if (vK < 0.5) a = pow(1. - d, 1.8);
  else if (vK < 2.5) { float e = abs(d - 0.8) - 0.055; a = max(1. - smoothstep(0., w + 0.01, e), 0.3 * exp(-abs(d - 0.8) * 16.)); if (vK > 1.5) a *= smoothstep(0.42, 0.5, abs(fract(atan(vQ.y, vQ.x) / 6.2831853 * 14. + uNow * 0.12) - 0.5) + 0.22); a *= 1. - smoothstep(0.94, 1., d); }
  else if (vK < 3.5) { float line = 1. - smoothstep(0.004, 0.004 + w * 1.4, abs(d - 0.985)); a = max(0.05 + 0.42 * pow(d, 9.), 0.9 * line) * (1. - smoothstep(1. - w, 1., d)); }
  else a = 1. - smoothstep(1. - w * 1.5, 1., d);
  a *= vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * a, a * (vK > 3.5 ? 1. : mix(1., 0.4, uDark))); }`;
/** Round lights: put(i, x, y, z, radius, [r, g, b], strength, kind), then done(count). move(i, x, y, z) for a place only. */
export function lights(kit, max, { order = 0.5, depth = true } = {}) {
  const { THREE } = kit, g = new THREE.InstancedBufferGeometry(), attr = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; const at = attr('aAt', 4), color = attr('aColor', 4), kind = attr('aKind', 1), u = { uHead: { value: kit.head.pos }, uDark: { value: kit.theme === 'light' ? 0 : 1 }, uNow: { value: 0 } };
  const mesh = effect(THREE, kit.graph, g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, side: THREE.DoubleSide, ...glow(THREE), depthTest: depth }), order); mesh.visible = false;
  return { mesh, max, set now(t) { u.uNow.value = t; },
    put(i, x, y, z, r, c, a, k = GLOW) { if (i >= max) return; at.setXYZW(i, x, y, z, r); color.setXYZW(i, c[0], c[1], c[2], a); kind.array[i] = k; },
    move(i, x, y, z) { const q = i * 4; at.array[q] = x; at.array[q + 1] = y; at.array[q + 2] = z; }, moved() { at.needsUpdate = true; },
    done(n) { g.instanceCount = Math.min(n, max); mesh.visible = n > 0; at.needsUpdate = color.needsUpdate = kind.needsUpdate = true; }, dispose: () => drop(mesh) };
}

const STEPS = 30;
// A trail bends like smoke: a wide bow, and waves on it that wander off with time. uT runs from 0, and each trail starts at its own moment.
const TRAIL_VS = `uniform vec3 uHead; uniform float uT, uStill; attribute vec4 aFrom, aTo, aColor, aLook; attribute vec3 aBow; varying vec4 vC; varying float vX, vT, vRun, vSeed, vLen;
vec3 path(float t) { float u = 1. - t; vec3 a = aFrom.xyz, b = aTo.xyz, m = (a + b) * 0.5 + aBow; vec3 p = a * u * u + m * 2. * u * t + b * t * t; float now = uT * (1. - uStill), k = aLook.y * sin(3.14159 * t), l = length(b - a);
  vec3 s = normalize(cross(b - a, vec3(0.31, 0.9, 0.2))), v = normalize(cross(s, b - a)); return p + (s * sin(t * 7. + aLook.x - now * 0.9) + v * cos(t * 5. + aLook.x * 1.7 - now * 0.7)) * k * l; }
void main() { float t = position.x; vec3 p = (modelMatrix * vec4(path(t), 1.)).xyz, q = (modelMatrix * vec4(path(t + 0.02), 1.)).xyz, d = q - p, f = uHead - p, s = cross(d, f); s /= max(length(s), 1e-6);
  float w = max(aFrom.w * length(modelMatrix[0].xyz), length(f) * 0.0022); w *= mix(0.55, 1.25, t) * (1. + 0.16 * sin(t * 13. + aLook.x * 3.)); vC = aColor; vX = position.y; vT = t; vSeed = aLook.x; vLen = length(aTo.xyz - aFrom.xyz); vRun = uStill > 0.5 ? 2. : (uT - aTo.w) / 0.9; gl_Position = projectionMatrix * viewMatrix * vec4(p + s * position.y * w, 1.); }`;
const TRAIL_FS = `uniform float uT, uStill, uDark; varying vec4 vC; varying float vX, vT, vRun, vSeed, vLen;
void main() { if (vT > vRun) discard; float x = abs(vX), now = uT * (1. - uStill), soft = pow(1. - x, 1.5), flow = 0.72 + 0.28 * sin(vT * vLen * 22. - now * 3.2 + vSeed + 1.4 * sin(vX * 2.6 + vT * 9.)), tip = uStill > 0.5 ? 0. : exp(-(vRun - vT) * 9.), a = vC.a * soft * flow * (1. + tip) * smoothstep(0., 0.05, vT);
  if (a < 0.004) discard; vec3 c = mix(vC.rgb, vec3(1.), uDark * 0.35 * pow(1. - x, 5.) + 0.3 * tip * uDark); a = min(a, 1.); gl_FragColor = vec4(c * a, a * mix(1., 0.55, uDark)); }`;
/** Trails of vapour: put(i, { from, to, bow, color, alpha, wide, seed, wave, at }), then done(count). from, to and bow are arrays. at: when it starts, in seconds of `now`. */
export function trails(kit, max, { order = 3 } = {}) {
  const { THREE } = kit, g = new THREE.InstancedBufferGeometry(), attr = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const pos = [], index = []; for (let i = 0; i <= STEPS; i++) { pos.push(i / STEPS, -1, 0, i / STEPS, 1, 0); if (i) { const o = i * 2; index.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.instanceCount = 0;
  const from = attr('aFrom', 4), to = attr('aTo', 4), color = attr('aColor', 4), look = attr('aLook', 4), bow = attr('aBow', 3), u = { uHead: { value: kit.head.pos }, uT: { value: 0 }, uStill: { value: kit.prefs.reduceMotion ? 1 : 0 }, uDark: { value: kit.theme === 'light' ? 0 : 1 } };
  const mesh = effect(THREE, kit.graph, g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, side: THREE.DoubleSide, ...glow(THREE), depthTest: false }), order); mesh.visible = false;
  return { mesh, max, set now(t) { u.uT.value = t; },
    put(i, t) { if (i >= max) return; from.setXYZW(i, ...t.from, t.wide); to.setXYZW(i, ...t.to, t.at || 0); color.setXYZW(i, ...t.color, t.alpha); look.setXYZW(i, t.seed || 0, t.wave ?? 0.02, 0, 0); bow.setXYZ(i, ...t.bow); },
    done(n) { g.instanceCount = Math.min(n, max); mesh.visible = n > 0; for (const a of [from, to, color, look, bow]) a.needsUpdate = true; }, dispose: () => drop(mesh) };
}
