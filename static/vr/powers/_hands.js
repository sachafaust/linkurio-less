// What hands do, in one place, so that every skill reads them the same way. s: a source of kit.sources(). kit.THREE is used, so the fast tests can load this.
import { along, bareFist } from './_fx.js';

/** The trigger, the pinch or the mouse button is down. */
export const pressed = s => { const b = s?.buttons?.[0]; return !!b && (s.kind === 'hand' ? !!b.pressed : (b.value ?? +b.pressed) > 0.5); };
/** A hand that holds on: the grip of a controller, or a closed bare hand. */
export const holds = (kit, s) => (s.kind === 'mouse' ? false : s.kind === 'hand' ? bareFist(kit, s) : kit.shape(s) === 'fist');
/** Where a hand is in the world, or null. out: a Vector3. */
export const handAt = (kit, s, out) => (s && s.kind !== 'mouse' && s.tracked && kit.palm(s, out) ? out : null);
/** The two hands that can be seen, the left one first, or null. */
export function bothHands(kit) { const l = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked); return l.length < 2 ? null : l[0].hand === 'left' ? l : [l[1], l[0]]; }

/** step(s): how far the hand has turned about its own length since the last call, in radians. reset(id) forgets where it was. */
export function createTwist(kit) {
  const { THREE } = kit, u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), sides = new Map();
  return {
    reset: id => sides.delete(id),
    step(s) {
      if (!s || s.kind === 'mouse' || !s.tracked) { if (s) sides.delete(s.id); return 0; }
      if (s.kind === 'hand') { if (!along(kit, s, u) || !kit.hands.joint(s.id, 'index-finger-phalanx-proximal', v) || !kit.hands.joint(s.id, 'pinky-finger-phalanx-proximal', w)) return 0; v.sub(w); } else { if (!s.grip) return 0; u.fromArray(s.ray.d); v.set(1, 0, 0).applyQuaternion(q.fromArray(s.grip.q)); }
      v.addScaledVector(u, -v.dot(u)); if (v.lengthSq() < 1e-8) return 0; v.normalize(); const was = sides.get(s.id); sides.set(s.id, v.clone()); if (!was) return 0;
      const a = Math.atan2(w.crossVectors(was, v).dot(u), was.dot(v)); return Math.abs(a) > 1 ? 0 : a;
    },
  };
}
/** Places that glide: at(), to set a goal for all nodes, and step(dt), which moves `now` there. Give `now` to positions() while busy is true. */
export function createGlide(n = 0) {
  let now = new Float32Array(n), goal = now, busy = false;
  return {
    get now() { return now; }, get busy() { return busy; },
    from(p) { now = Float32Array.from(p); goal = now; busy = false; }, to(p) { goal = p; busy = true; },
    step(dt, speed = 5, still = false) { if (!busy) return false; const k = still ? 1 : 1 - Math.exp(-dt * speed); let far = 0; for (let i = 0; i < now.length; i++) { const d = goal[i] - now[i]; now[i] += d * k; far = Math.max(far, Math.abs(d)); } if (far < 1e-4) { now.set(goal); busy = false; } return true; },
  };
}
