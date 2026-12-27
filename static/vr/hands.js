// The controllers and hands of a WebXR session: their samples for input.js, and what is drawn of them (body, ray, dot, ring).
// It decides nothing. What a ray meets comes from main.js, what a press means from input.js.
import * as THREE from 'three';
import { controllerModel } from './help.js';

const BONES = 25, FRONT = 42; // drawn after dialogs and menus, or a hand would vanish behind them
const none = [];
const lit = c => new THREE.MeshLambertMaterial({ color: c, transparent: true });
const beamMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tint: { value: new THREE.Color() }, power: { value: 1 } }, vertexShader: 'varying float t; void main() { t = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.z, -position.y, 1.0); }',
  fragmentShader: 'uniform vec3 tint; uniform float power; varying float t; void main() { gl_FragColor = vec4(tint, power * smoothstep(0.0, 0.05, t) * mix(0.75, 0.12, t));\n#include <colorspace_fragment>\n}' });
// A ring that fills while a press is held for a menu.
const ringMat = () => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: 0 }, tint: { value: new THREE.Color() } }, vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform float k; uniform vec3 tint; varying vec2 p; void main() { float a = atan(p.x, p.y) / 6.2831853; a = a < 0.0 ? a + 1.0 : a; gl_FragColor = a < k ? vec4(tint, 1.0) : vec4(1.0, 1.0, 1.0, 0.28);\n#include <colorspace_fragment>\n}' });

/**
 * hit(ray, aim, slot, kind) -> Hit, near(point) -> Hit or null, poke(slot, tip) -> { hit, depth, side } or null,
 * coming(slot) and gone(slot): a source came or went, lost(): a press may not go on.
 */
export function createHands({ scene, xr, input, labels, hit, near, poke, coming = () => {} }) {
  const beamGeo = new THREE.CylinderGeometry(0.0009, 0.0016, 1, 6, 1, true).translate(0, 0.5, 0), dotGeo = new THREE.RingGeometry(0.55, 1, 24), coreGeo = new THREE.CircleGeometry(0.4, 16), ringGeo = new THREE.RingGeometry(2.3, 3.1, 40);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  const slots = [0, 1].map(i => {
    const o = xr.getController(i), grip = xr.getControllerGrip(i), hand = xr.getHand(i), beam = new THREE.Mesh(beamGeo, beamMat()), dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }), dot = new THREE.Mesh(dotGeo, dotMat), ring = new THREE.Mesh(ringGeo, ringMat());
    dot.add(new THREE.Mesh(coreGeo, dotMat)); beam.renderOrder = FRONT; dot.renderOrder = dot.children[0].renderOrder = FRONT + 4; ring.renderOrder = FRONT + 5; for (const x of [beam, dot, dot.children[0], ring]) { x.frustumCulled = false; x.visible = x === dot.children[0]; } o.add(beam);
    const inst = geo => { const x = new THREE.InstancedMesh(geo, lit(0xcfc6b4), BONES); x.frustumCulled = false; x.count = 0; x.visible = false; x.renderOrder = FRONT + 1; return x; }, joints = inst(new THREE.IcosahedronGeometry(1, 1)), bones = inst(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true));
    scene.add(o, grip, hand, joints, bones, dot, ring);
    const s = { i, o, grip, hand, beam, dot, ring, joints, bones, source: null, body: null, fill: 0, busy: false, hit: null, ray: null, seen: false, idle: 0, home: null, gloved: false };
    o.addEventListener('connected', e => {
      s.source = e.data; const bare = !!e.data.hand; if (s.body) { grip.remove(s.body); s.body = null; }
      if (!bare) { s.body = controllerModel(e.data.handedness); s.body.traverse(x => { if (x.isMesh) { x.renderOrder = FRONT + 1; x.material.transparent = true; } }); grip.add(s.body); }
      const src = s.source, tie = () => { if (s.source !== src) return; const at = bare ? hand.joints?.wrist : grip; if (!at) return void setTimeout(tie, 50); labels.attach(i, { id: i, kind: bare ? 'hand' : 'controller', hand: src.handedness, at, body: bare ? undefined : s.body, gloved: () => s.gloved }); }; tie(); coming(s);
    });
    o.addEventListener('disconnected', () => { s.source = null; labels.detach(i); hide(s); if (s.body) { grip.remove(s.body); s.body = null; } });
    for (const type of ['selectstart', 'select', 'selectend', 'squeezestart', 'squeezeend']) o.addEventListener(type, () => input.push({ type, source: i, t: performance.now() }));
    return s;
  });
  function hide(s) { s.beam.visible = s.dot.visible = s.ring.visible = s.joints.visible = s.bones.visible = false; s.joints.count = s.bones.count = 0; s.fill = 0; s.hit = null; }
  const at = (o, out) => out.setFromMatrixPosition(o.matrixWorld);

  function sample(s) {
    const { source, o, grip, hand } = s, bare = !!source.hand, pad = source.gamepad, kind = bare ? 'hand' : 'controller', tracked = o.visible; let joints = null, close = null, touch = null; o.updateWorldMatrix(true, false); grip.updateWorldMatrix(true, false); if (bare) hand.updateWorldMatrix(true, true); // the pose of this frame. Without this it is the one that was drawn last, and what follows the ray trails behind the hand
    const ray = { o: at(o, v).toArray(), d: w.set(0, 0, -1).transformDirection(o.matrixWorld).toArray() }, aim = input.aimFor(s.i);
    if (bare && tracked && hand.visible) {
      const tip = hand.joints?.['index-finger-tip'], thumb = hand.joints?.['thumb-tip'], wrist = hand.joints?.wrist;
      if (tip?.visible && thumb?.visible && wrist?.visible) {
        const index = at(tip, v).toArray(), pinch = at(thumb, w).add(v).multiplyScalar(0.5).toArray(), palm = u.set(0, -1, 0).transformDirection(wrist.matrixWorld).toArray(); joints = { pinch, indexTip: index, palm }; close = near(pinch); touch = poke(s.i, index);
      }
    }
    s.ray = ray; s.seen = tracked; s.hit = tracked ? hit(ray, aim, s.i, kind) : null;
    return { id: s.i, hand: source.handedness, kind, profile: source.profiles?.[0] || '', tracked, ray, grip: tracked ? { p: at(grip, v).toArray(), q: q.setFromRotationMatrix(m4.extractRotation(grip.matrixWorld)).toArray() } : null, buttons: pad?.buttons || none, axes: pad?.axes || none, joints, hit: s.hit || hit.none, near: close, poke: touch };
  }

  function drawHand(s) {
    if (s.gloved) { s.joints.visible = s.bones.visible = false; return; } // glove.js draws a whole hand in its place
    let j = 0, b = 0, prev = null; const wrist = s.hand.joints?.wrist;
    for (const name in s.hand.joints || {}) {
      const joint = s.hand.joints[name]; if (!joint.visible || j >= BONES) { prev = null; continue; } const r = joint.jointRadius || 0.008, p = at(joint, v); s.joints.setMatrixAt(j++, m4.makeScale(r, r, r).setPosition(p));
      const from = name.endsWith('metacarpal') ? wrist : prev; if (from && name !== 'wrist') { at(from, w); u.subVectors(p, w); const len = u.length() || 1e-4; q.setFromUnitVectors(up, u.divideScalar(len)); w.add(p).multiplyScalar(0.5); s.bones.setMatrixAt(b++, m4.compose(w, q, u.set(r * 0.86, len, r * 0.86))); } prev = joint;
    }
    s.joints.count = j; s.bones.count = b; s.joints.visible = s.bones.visible = j > 0; s.joints.instanceMatrix.needsUpdate = s.bones.instanceMatrix.needsUpdate = true;
  }
  /** shown(s): the hit to end the ray at, which for a held node is that node. hide(s): this body stands in front of something that is read. */
  function draw(dt, { head, dark, scale, shown, hidden, near: byHand }) {
    for (const s of slots) {
      if (!s.source || !s.seen) { hide(s); continue; } const bare = !!s.source.hand; if (bare) drawHand(s); else if (s.body) { s.body.scale.setScalar(scale); s.body.visible = !hidden(s) && !s.gloved; }
      const h = shown(s), dist = h?.dist || 0, on = dist > 0 && h.on !== 'empty', reach = byHand(s); s.idle = on || s.busy ? 0 : s.idle + dt;
      s.beam.visible = !reach && at(s.o, v).distanceTo(head.pos) >= 0.2; s.beam.scale.set(1, 1, on ? dist : 1.4); s.beam.material.uniforms.tint.value.set(dark ? 0xffffff : 0x4a525b); s.beam.material.uniforms.power.value += ((s.idle > 0.6 ? 0.3 : 1) - s.beam.material.uniforms.power.value) * Math.min(1, dt * 8);
      s.dot.visible = on; if (!on) { s.ring.visible = false; continue; }
      const p = v.fromArray(s.ray.o).addScaledVector(w.fromArray(s.ray.d), Math.max(0.02, dist - 0.004)); if (reach) p.fromArray(h.point); const k = Math.max(0.4, p.distanceTo(head.pos));
      s.dot.position.copy(p); s.dot.scale.setScalar((s.busy ? 0.0042 : 0.0058) * k); s.dot.lookAt(head.pos); s.dot.material.color.set(h.control || h.on !== 'panel' ? dark ? 0x2dd4bf : 0x148f8a : dark ? 0xffffff : 0x4a525b);
      s.ring.visible = s.fill > 0; if (s.fill > 0) { s.ring.position.copy(p); s.ring.quaternion.copy(s.dot.quaternion); s.ring.scale.setScalar(0.0062 * k); s.ring.material.uniforms.k.value = s.fill; s.ring.material.uniforms.tint.value.set(dark ? 0x2dd4bf : 0x148f8a); }
    }
  }
  const TIPS = ['index', 'middle', 'ring', 'pinky'], a1 = new THREE.Vector3(), a2 = new THREE.Vector3();
  /** The middle of the hand, whatever is in it. False: not seen. */
  function palm(i, out) { const s = slots[i]; if (!s?.source || !s.seen) return false; if (!s.source.hand) { at(s.grip, out); return true; } const j = s.hand.joints?.['middle-finger-phalanx-proximal'] || s.hand.joints?.wrist; if (!j?.visible) return false; at(j, out); return true; }
  /** 'fist', 'open' or null. A controller is a fist while its grip is squeezed. */
  function shape(i) {
    const s = slots[i]; if (!s?.source || !s.seen) return null; if (!s.source.hand) return (s.source.gamepad?.buttons?.[1]?.value || 0) > 0.6 ? 'fist' : 'open';
    const js = s.hand.joints || {}, wrist = js.wrist; if (!wrist?.visible) return null; at(wrist, a1); let far = 0, n = 0; for (const f of TIPS) { const t = js[`${f}-finger-tip`]; if (t?.visible) { far += at(t, a2).distanceTo(a1); n++; } } if (n < 3) return null; far /= n; return far < 0.105 ? 'fist' : far > 0.145 ? 'open' : null; // metres from the wrist to the fingertips
  }
  /** How a wrist is held: at, back (out of the back of the hand), along (where the fingers or the ray point), face (out of the buttons, null for a bare hand). False: not seen. */
  function wrist(i, out) {
    const s = slots[i]; if (!s?.source || !s.seen) return false; const way = (o, x, y, z) => a2.set(x, y, z).transformDirection(o.matrixWorld).toArray(); out.hand = s.source.handedness;
    if (s.source.hand) { const j = s.hand.joints?.wrist; if (!j?.visible) return false; out.at = at(j, a1).toArray(); out.back = way(j, 0, 1, 0); out.along = way(j, 0, 0, -1); out.face = null; return true; }
    out.at = at(s.grip, a1).addScaledVector(a2.fromArray(s.ray.d), -0.07).toArray(); out.back = way(s.grip, out.hand === 'left' ? -1 : 1, 0, 0); out.along = s.ray.d; out.face = way(s.o, 0, 1, 0); return true; // the grip space of WebXR: x out of the back of the right hand. The arm comes from behind the ray
  }
  /** Where a joint of a bare hand is, or false. */
  function joint(i, name, out) { const j = slots[i]?.hand.joints?.[name]; if (!slots[i]?.source?.hand || !j?.visible) return false; at(j, out); return true; }
  return { palm, shape, wrist, joint, slots, draw, samples: out => { for (const s of slots) if (s.source) out.push(sample(s)); }, slot: i => slots[i] || null, get bare() { return slots.some(s => s.source?.hand); }, hide: () => slots.forEach(hide), /** All that is drawn of them. */ parts: () => slots.flatMap(s => [s.o, s.grip, s.hand, s.beam, s.dot, s.ring, s.joints, s.bones]) };
}
