// What the skills of the security engineer share: plain words for a type, words in space that do not pile up, and a ray that meets a point.
// Not a power. kit.THREE comes in as an argument, so the fast tests can load this file.
import { isHolder } from './_facts.js';

export const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
/** 'AWSEC2SecurityGroup' as one says it: 'security group'. */
export function plainType(c) {
  const s = String(c || '').replace(/^(AWS|GCP|Azure|GitHub|Okta|Semgrep|Kubernetes|Entra|Google)(?=[A-Z])/, '').replace(/^EC2(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ');
  return s.split(' ').map(w => (/^[A-Z][a-z]/.test(w) || /^[A-Z]{5,}$/.test(w) ? w.toLowerCase() : w)).join(' ').trim() || 'node';
}
/** 'MEMBER_OF_DNS_ZONE' as one says it. */
export const plainLink = t => String(t || 'link').replace(/_/g, ' ').toLowerCase();

export const gone = (G, i) => !!(G.hidden[i] || G.grey?.[i]);
/** Links that somebody can walk along or a wall can stop. That something belongs to an account is no way from here to there, so links to the account itself do not count. */
export const counts = (G, k) => { const c = G.curves[k]; return c.a !== c.b && !G.curveHidden?.[k] && !G.curveGrey?.[k] && !gone(G, c.a) && !gone(G, c.b) && !isHolder(G.nodes[c.a]) && !isHolder(G.nodes[c.b]); };

/** Moves boxes apart, up or down, the least that is needed. boxes: [{ x, y, w, h }] with half sizes; the first ones stay. Gives how far each one goes. Pure. */
export function spread(boxes, pad = 0.006) {
  const out = []; boxes.forEach((b, i) => {
    const hits = y => boxes.some((o, k) => k < i && Math.abs(o.x - b.x) < o.w + b.w + pad && Math.abs(o.y + out[k] - y) < o.h + b.h + pad - 1e-9); let best = 0;
    if (hits(b.y)) { let least = Infinity; for (let k = 0; k < i; k++) { const o = boxes[k]; if (Math.abs(o.x - b.x) >= o.w + b.w + pad) continue; for (const s of [-1, 1]) { const y = o.y + out[k] + s * (o.h + b.h + pad); if (!hits(y) && Math.abs(y - b.y) < least) { least = Math.abs(y - b.y); best = y - b.y; } } } }
    out.push(best);
  }); return out;
}
/** Lays tags at places of the graph so that none covers another. list: [{ tag, p }], the most important first; step() once per frame. */
export function createSpread(kit, face) {
  const { THREE } = kit, v = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), boxes = [], was = new WeakMap();
  return function step(list, dt = 1) {
    face.update(); f.set(0, 0, 0).sub(face.head).normalize(); const up = face.u; face.at(v.set(0, 0, 0)); r.copy(face.r); u.copy(up); boxes.length = 0; const shown = list.filter(t => t.tag.mesh.visible);
    for (const t of shown) { v.copy(t.p).sub(face.head); const z = Math.max(0.05, v.dot(f)); boxes.push({ x: v.dot(r) / z, y: v.dot(u) / z, w: t.tag.half[0], h: t.tag.half[1], z }); }
    const go = spread(boxes); shown.forEach((t, k) => { const old = was.get(t.tag) ?? go[k], now = old + (go[k] - old) * Math.min(1, dt * 8); was.set(t.tag, now); v.copy(t.p).addScaledVector(u, now * boxes[k].z); t.tag.place(face, v); });
  };
}
/** How far a ray passes from a point, or Infinity when the point is behind it. */
export function offRay(ray, x, y, z) { if (!ray) return Infinity; const [a, b, c] = ray.o, [d, e, f] = ray.d, px = x - a, py = y - b, pz = z - c, t = px * d + py * e + pz * f; return t <= 0 ? Infinity : Math.hypot(px - d * t, py - e * t, pz - f * t); }
/** Whether this intent is somebody who presses: a hand counts when it lets go where it began, because a fist that closes looks like a pinch. */
export const presses = i => i.type === (i.kind === 'hand' ? 'tap' : 'press') && i.hit?.on !== 'panel';
/** A fist round the grip of a controller would carry the graph away. Both grips still hold it. */
export const carries = i => i.type === 'drag' && i.verb === 'carry' && i.kind === 'controller';
/** Ends the skill and selects these nodes. That is a step in the history, so Undo takes it back. */
export function selectAll(kit, ids, text, edges = []) { kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(edges), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 5000 }); }
/** How much higher than usual the bar stands for these eyes, in metres: somebody who sat down after the start has it before the face. What stands by the height of the head goes up as much, or it would hide Exit. */
export function raised(kit) { const m = kit.flat() ? null : kit.ui.panel('strip')?.mesh; return m ? Math.min(0.5, Math.max(0, m.getWorldPosition(new kit.THREE.Vector3()).y - kit.head.pos.y + 0.42)) : 0; }
