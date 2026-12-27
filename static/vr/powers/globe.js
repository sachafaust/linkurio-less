// Snow globe: the whole graph as a ball between the hands. Turn the wrists to look around it, open the arms and stand inside it, or
// set it down beside the dock (_parked.js). The power holds the pose itself: `to` is where the globe should be, `now` where it is.
import { lookOf, rgb, ribbons } from './_draw.js';
import { setDown } from './_parked.js';
import { globeOf, inSchema, plural } from './_schema.js';

export const SIZE = { start: 0.12, least: 0.02, most: 0.33, full: 1.8, close: 0.5, inside: 1.6 }; // radii in metres: at first, a marble, the largest that is still handled like a ball, and one that fills the view. close: hands nearer than this turn the inside into a globe again. inside: scale of the graph around the wearer
const REST = 0.5, FACE = 0.35, NEAR = 1.45, FAR = 3; // metres: nothing of the globe comes nearer to the face; how far away the nodes stand inside
export const HAND = { facing: 0.45, keeps: 0.35, calm: 0.3, takes: 0.4, opens: 0.3, again: 0.5 }; // bare hands: how well the palms face each other to take hold and to keep it (1: exactly), how slow they are held up (m/s) and for how long, how long open arms ask to go inside, and how long after letting go nothing is taken
/** An open hand under it, palm up: how far up the palm looks to take the globe and to keep it, how large the globe is at most on a hand, the gap to the palm, and how near it may then come to the face, in metres. joins, apart: a second open hand carries it as well only close beside the first, and until they are this far apart. */
export const REST_ON = { up: 0.62, keeps: 0.3, most: 0.16, gap: 0.03, face: 0.2, joins: 0.28, apart: 0.36 };
/** Of two bare hands that hold it between them, the one it settles on: its palm looks up and no longer at the other hand, or that one turns or goes away. -1: neither. up, facing: of each hand. d: metres between them. */
export const settles = (up, facing, d) => [0, 1].find(i => up[i] > REST_ON.up && up[1 - i] < REST_ON.up && (facing[i] < 0.6 || facing[1 - i] < 0.7 || d > 0.6)) ?? -1;
/** Where the middle of a globe of radius r is that lies on one palm, or on two that are d apart: on two it sinks in between them. */
export const liesAt = (r, d = 0) => Math.max(r * 0.55, Math.sqrt(Math.max(0, (r + REST_ON.gap) ** 2 - (d / 2) ** 2)));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The ball round all shown nodes: { c, r } in the space of the graph. */
export function ballOf(rest, hidden) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let r = 0; for (let i = 0; i * 3 < rest.length; i++) if (!hidden[i]) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], rest[i * 3 + q]); hi[q] = Math.max(hi[q], rest[i * 3 + q]); }
  const c = lo.map((v, q) => (v + hi[q]) / 2), span = hi.map((v, q) => v - lo[q]); if (!(hi[0] >= lo[0])) return { c: [0, 0, 0], r: 1, span: [0, 0, 0] };
  for (let i = 0; i * 3 < rest.length; i++) if (!hidden[i]) r = Math.max(r, Math.hypot(rest[i * 3] - c[0], rest[i * 3 + 1] - c[1], rest[i * 3 + 2] - c[2])); return { c, r: Math.max(0.1, r * 1.06), span };
}
/** Places on every side of the wearer, who stands at 0: what was near each other stays near each other. In metres. A flat layout is bent round. */
export function around(rest, hidden, { c, r, span } = ballOf(rest, hidden)) {
  const n = rest.length / 3, out = new Float32Array(rest.length), on = []; for (let i = 0; i < n; i++) if (!hidden[i]) on.push(i);
  const flat = span[2] < 0.25 * Math.max(span[0], span[1]), az = new Float32Array(n), up = new Float32Array(n), far = new Float32Array(n), rankOf = a => { const rank = new Float32Array(n); [...on].sort((i, j) => a[i] - a[j] || i - j).forEach((i, k) => { rank[i] = on.length > 1 ? k / (on.length - 1) : 0.5; }); return rank; };
  for (const i of on) { const x = rest[i * 3] - c[0], y = rest[i * 3 + 1] - c[1], z = rest[i * 3 + 2] - c[2]; far[i] = Math.hypot(x, y, z); az[i] = flat ? x / Math.max(1e-3, span[0]) * Math.PI * 1.9 : Math.atan2(x, -z); up[i] = flat ? y : y / (far[i] || 1); }
  const a = rankOf(az), b = rankOf(up), d = rankOf(far), most = Math.sin(48 * Math.PI / 180); for (const i of on) { const t = (az[i] + (a[i] * 2 - 1) * Math.PI * 0.97) / 2, y = (b[i] * 2 - 1) * most + 0.06, h = Math.sqrt(1 - y * y), m = NEAR + 0.1 + (FAR - NEAR - 0.1) * d[i]; out.set([Math.sin(t) * h * m, y * m, -Math.cos(t) * h * m], i * 3); }
  return out;
}
/** One step that moves directions apart which are nearer than they need to be. Distances stay. True when something still moves. */
export function apart(p, hidden, n = p.length / 3) {
  const on = [], d = []; for (let i = 0; i < n; i++) if (!hidden[i]) { const m = Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) || 1; on.push(i); d.push(p[i * 3] / m, p[i * 3 + 1] / m, p[i * 3 + 2] / m, m); } const k = on.length, sep = Math.min(0.5, Math.sqrt(9.4 / Math.max(1, k)) * 0.86); let any = false;
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const a = i * 4, b = j * 4, x = d[a] - d[b], y = d[a + 1] - d[b + 1], z = d[a + 2] - d[b + 2], q = x * x + y * y + z * z; if (q >= sep * sep) continue; const l = Math.sqrt(q) || 1e-3, f = (sep - l) / l * 0.4, u = q ? x : ((i * 7 + j) % 5 - 2) * 1e-3; d[a] += u * f; d[a + 1] += y * f; d[a + 2] += z * f; d[b] -= u * f; d[b + 1] -= y * f; d[b + 2] -= z * f; if (sep - l > sep * 0.06) any = true; }
  on.forEach((i, s) => { let [x, y, z, m] = d.slice(s * 4, s * 4 + 4); const l = Math.hypot(x, y, z) || 1; y = clamp(y / l, -0.6, 0.82); const h = Math.sqrt(1 - y * y) / (Math.hypot(x, z) || 1); p[i * 3] = x * h * m; p[i * 3 + 1] = y * m; p[i * 3 + 2] = z * h * m; }); return any;
}
/** The radius that two hands ask for which are d apart: it fits between them while they are near each other, and spreads faster and faster as the arms open, until it fills the view. */
export const sizeAt = d => { const x = Math.max(0, d - 0.6); return clamp(Math.min(d, 0.6) / 2 - 0.045 + 0.5 * x + 3.9 * x * x, SIZE.least, SIZE.full); };
/** Inside, hands that come together ask for the globe again. s: { most } since both took hold. */
export function reach(d, s) { s.most = Math.max(s.most, d); return d < SIZE.close && d < s.most - 0.12; }
export const SPIN = { coast: 1.2, stop: 4, slows: 0.35, least: 0.05, touch: 0.08, most: 14 }; // radians per second: from here on it spins by itself, and only a turn this fast the other way brakes it; how it slows down per second; when it stands still; metres from its skin where a hand touches it
/** The spin of a globe that lies on a hand which turns at `by`: it goes along with a slow hand, keeps on after a flick, and the hand may turn back under it. */
export function spun(om, by, dt) {
  const same = om * by >= 0, a = Math.abs(om), b = Math.abs(by); if (same && b >= a || a < SPIN.coast || !same && b > SPIN.stop) return om + (by - om) * (1 - Math.exp(-dt * (b >= a || a < 0.3 ? 20 : 3))); return om * Math.exp(-dt * SPIN.slows);
}

/** Whether two bare hands take the globe: held still with the palms to each other for a moment, never just because they pass each other. s: { since, free } goes along from frame to frame. now in seconds. True: they hold it. */
export function takes(s, { now, held, facing, speed }) {
  if (held) { if (facing > HAND.keeps) return true; s.free = now + HAND.again; s.since = null; return false; }
  if (!(facing > HAND.facing) || speed > HAND.calm || now < s.free) { s.since = null; return false; } s.since ??= now; return now - s.since >= HAND.takes;
}

const SHELL_V = 'varying vec2 q; void main() { q = position.xy * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const SHELL_F = `uniform vec3 tint, deep; uniform float power; varying vec2 q; void main() { float d = length(q) * 1.7, w = fwidth(d); if (d > 1.7) discard; vec4 c;
  if (d < 1.) { float rim = pow(d, 14.), arc = smoothstep(0.045, 0.012, abs(d - 0.86)) * smoothstep(0.5, 0.95, dot(q / max(length(q), 1e-4), normalize(vec2(-0.72, 0.7)))); c = vec4(mix(deep, tint, rim), 0.16 + 0.5 * rim); c = mix(c, vec4(1., 1., 1., 0.55), arc); c = mix(c, vec4(tint, 0.95), smoothstep(0.985 - w, 0.985, d)); }
  else c = vec4(tint, 0.34 * pow(1. - (d - 1.) / 0.7, 2.6));
  gl_FragColor = vec4(c.rgb, c.a * power); }`;

export default {
  name: 'globe', label: 'Snow globe', icon: 'Earth', line: 'Hold the whole graph in your hands, or step inside it.', loose: true,
  how: { controller: 'Squeeze both grips to hold the globe between your hands. Open your arms and it fills the view. Stroke it to spin it.', hand: 'Put an open hand under it, stroke it to spin it. Between two hands it grows and shrinks.', mouse: 'Drag to turn it, scroll to change its size. Inside is in the bar.' },
  schema: { line: 'Hold the whole schema in your hands, or let it stand round you again.', needs: kit => (kit.S.G.nodes.length ? null : 'There is no schema to hold yet'),
    how: { controller: 'Squeeze both grips to hold the schema between your hands. Open your arms and it fills the view. Stroke it to spin it.', hand: 'Put an open hand under it, stroke it to spin it. Between two hands it grows and shrinks.', mouse: 'Drag to turn it, scroll to change its size. Round you is in the bar.' } },
  needs: kit => (kit.S.G.nodes.some((_, i) => !kit.S.G.hidden?.[i]) ? null : 'There is no graph to hold yet'),
  start(kit, { from = null, stood = null } = {}) {
    const wall = inSchema(kit); // the data schema: the wall becomes a ball, and inside is the wall itself, where it stood
    const { THREE, S, rig, pose, head, view } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), back = new THREE.Quaternion();
    let ball = ballOf(S.rest, S.G.hidden), inside = false, places = null, loose = 0, arcs = null, arcOf = null, lit = -1, hold = null, turn = null, near = '', nearMask = null, noLinks = null, since = 0, shell = 1, clock = 0, seen = 0, small = false, glow = 0, step = 0.014;
    const om = V(), flung = V(), arm = V(), way = V(); // how it spins, radians per second round an axis in the rig
    const now = { at: V(), r: 1, q: new THREE.Quaternion(), mid: V() }, to = { at: V(), r: SIZE.start, q: new THREE.Quaternion(), mid: V() }; // at: in the rig. mid: the point of the graph that is there
    const areas = wall ? kit.graph.getObjectByName('districts') : null, signed = !!areas?.visible, signs = on => { if (areas) areas.visible = on && signed; }; // the fields behind the wall have no place on a ball
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: SHELL_V, fragmentShader: SHELL_F, transparent: true, depthWrite: false, toneMapped: false, uniforms: { tint: { value: V() }, deep: { value: V() }, power: { value: 1 } } })); glass.renderOrder = 2; glass.frustumCulled = false; glass.raycast = () => {}; kit.scene.add(glass);
    const eyes = () => rig.worldToLocal(u.copy(head.pos)), ahead = (out, d, up) => { v.set(0, 0, -1).applyQuaternion(head.q); const a = Math.atan2(v.x, -v.z) + rig.rotation.y; return out.copy(eyes()).add(v.set(Math.sin(a) * d, up, -Math.cos(a) * d)); };
    const toChest = () => ahead(to.at, 0.56, 0.03), level = o => o.setFromEuler(e.set(0, e.setFromQuaternion(o, 'YXZ').y, 0, 'YXZ'));
    const palm = (s, out) => kit.palm(s, out) && rig.worldToLocal(out), wrist = (s, out) => { const j = s.kind === 'hand' && kit.hands.slots[s.id]?.hand.joints?.wrist; if (j?.visible) j.getWorldQuaternion(out); else if (s.grip) out.fromArray(s.grip.q); else return false; out.premultiply(back.copy(rig.quaternion).invert()); return true; };

    function measure() { if (wall) { ball = { c: [0, 0, 0], r: 2.16, span: [4, 4, 4] }; places = globeOf(S.rest, 2); to.mid.set(0, 0, 0); return; } ball = ballOf(S.rest, S.G.hidden); places = around(S.rest, S.G.hidden, ball); for (let i = 0; i < places.length; i++) places[i] /= SIZE.inside; loose = 26; noLinks = Uint8Array.from(S.G.curves, () => 1); arcs?.dispose(); arcs = null; if (!inside) to.mid.fromArray(ball.c); }
    /** Inside, a straight link would run through the head. There they are arcs from node to node, as far away as the nodes. */
    function draw() {
      const G = S.G, C = rgb(lookOf(kit).link), many = G.curves.length > 700 ? 6 : 10, dir = (i, out) => out.fromArray(places, i * 3); arcs?.dispose(); arcs = ribbons(kit, Math.max(1, G.curves.length * many), { order: 1, least: 0.0011 }); arcs.power = 0; kit.graph.add(arcs.mesh); arcOf = []; lit = -1;
      const a = V(), b = V(), p = V(), o = V(), axis = V(); G.curves.forEach((c, k) => {
        if (G.curveHidden[k] || c.a === c.b) return; const ra = dir(c.a, a).length(), rb = dir(c.b, b).length(); a.normalize(); b.normalize(); const t = a.angleTo(b); axis.crossVectors(a, b); if (axis.length() < 1e-4) axis.set(0, 1, 0); axis.normalize(); const first = arcs.count; o.copy(a).multiplyScalar(ra);
        for (let i = 1; i <= many; i++) { p.copy(a).applyAxisAngle(axis, t * i / many).multiplyScalar(ra + (rb - ra) * i / many); arcs.add(o.x, o.y, o.z, p.x, p.y, p.z, C, REST, 0.0016); o.copy(p); } arcOf.push({ a: c.a, b: c.b, first, n: many });
      }); arcs.done();
    }
    function light(i) { // the links of the node that is pointed at
      if (i === lit) return; lit = i; const C = lookOf(kit), dull = rgb(C.link), on = rgb(C.accent); for (const x of arcOf) { const mine = i >= 0 && (x.a === i || x.b === i); for (let k = 0; k < x.n; k++) arcs.paint(x.first + k, mine ? on : dull, i < 0 ? REST : mine ? 1 : 0.12); } arcs.painted();
    }
    function goInside(on) {
      if (on === inside) return; inside = on; since = 0; hold &&= { ...hold, inside: on, most: hold.d }; om.set(0, 0, 0); if (on && wall) { to.at.copy(stood.pos); to.r = stood.scale * ball.r; to.mid.set(0, 0, 0); to.q.setFromEuler(e.set(stood.pitch, stood.yaw, 0, 'ZXY')); } else if (on) { to.at.copy(eyes()); to.r = SIZE.inside * ball.r; to.mid.set(0, 0, 0); level(to.q); } else { to.r = SIZE.start; to.mid.fromArray(ball.c); toChest(); }
      signs(on); view.labelBudget(on ? kit.captions() : 5); kit.repaint(); kit.cue('whoosh'); kit.touch();
    }
    const keepOff = (face = FACE) => { const h = eyes(), d = v.subVectors(to.at, h).length(), least = to.r * (1 - 0.3 * clamp((to.r - 0.4) / 0.8, 0, 1)) + face; /* one that fills the view comes nearer: what would be in the face is not drawn */ if (d < least) to.at.copy(h).addScaledVector(d > 0.05 ? v.divideScalar(d) : v.set(0, 0, -1), least); };

    /** Who holds it: both hands, one hand, or nobody. */
    const grip = { since: null, free: 0 }; // of two bare hands, see takes()
    function grasp() {
      const all = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked), fists = all.filter(s => s.kind === 'controller' && kit.shape(s) === 'fist'); if (fists.length === 2) return { n: 2, s: fists };
      const bare = all.filter(s => s.kind === 'hand' && s.joints), both = hold?.n === 2; let facing = -1; if (bare.length === 2) { // held up, palms to each other
        const [a, b] = bare.map(s => palm(s, V())); if (a && b) { const d = v.subVectors(b, a).length(), m = back.copy(rig.quaternion).invert(); v.divideScalar(d || 1); const f = w.fromArray(bare[0].joints.palm).applyQuaternion(m).dot(v), g = -w.fromArray(bare[1].joints.palm).applyQuaternion(m).dot(v), low = eyes().y - 0.6; if (a.y > low && b.y > low && d > 0.05 && (both || inside || (now.r > SIZE.most ? Math.min(a.y, b.y) > eyes().y - 0.32 : d < 0.8))) { facing = Math.min(f, g); if (hold?.lies ? bare.some(s => kept(s) && s.joints.palm[1] > REST_ON.keeps) : both && !inside && now.r <= SIZE.most && settles(bare.map(s => s.joints.palm[1]), [f, g], d) >= 0) facing = -1; } /* it stays on the hand it lies on, also when the other one comes to stroke it: both take it when that palm turns away from the ceiling too */ /* one that fills the view: hands that rest leave it as it is, and so do those that drop */ if (both && now.r > SIZE.most && bare.every(s => kit.speed(s.id).y < -0.6)) facing = -1; }
      }
      if (bare.length === 2 && bare.every(s => s.buttons[0]?.pressed && s.hit?.on !== 'panel')) return { n: 2, s: bare }; // two pinches hold it as well: pull them apart
      const busy = bare.some(s => s.buttons[0]?.pressed || s.hit?.on === 'panel' && !(palm(s, w) && w.distanceTo(now.at) < now.r + 0.25)); /* a hand at the globe means the globe, also when its ray happens to end on the bar behind it */ if (takes(grip, { now: clock, held: both && bare.length === 2, facing: busy && !both ? -1 : facing, speed: Math.max(0, ...bare.map(s => kit.speed(s.id).length())) })) return { n: 2, s: bare };
      if (inside) return null; const off = s => palm(s, v).distanceTo(now.at), under = all.filter(lying).sort((a, b) => kept(b) - kept(a) || off(a) - off(b)); if (under.length) { if (under.length === 2 && palm(under[0], v).distanceTo(palm(under[1], w)) > (kept(under[1]) ? REST_ON.apart : REST_ON.joins)) under.length = 1; return { n: under.length, s: under, lies: true }; }
      if (fists.length === 1 && (hold?.n === 1 || fists[0].hit?.on !== 'panel')) return { n: 1, s: fists };
      for (const s of bare) if (s.buttons[0]?.pressed && (hold?.n === 1 && hold.ids === String(s.id) || !hold && !turn && s.id !== pinched && s.hit?.on !== 'panel' && rig.worldToLocal(w.fromArray(s.joints.pinch)).distanceTo(now.at) < Math.max(now.r, 0.06) + 0.07)) return { n: 1, s: [s] };
      return null;
    }
    /** This hand is open under the globe, palm up. It takes one that is near or that nobody holds, and keeps it while the palm looks up at all. */
    const kept = s => !!hold?.lies && hold.ids.split(',').includes(String(s.id));
    function lying(s) {
      if (!palm(s, w) || w.y < eyes().y - (kept(s) ? 0.95 : 0.75) || !kept(s) && now.r > SIZE.most || !kept(s) && (kit.speed(s.id).length() > 0.8 || s.buttons[0]?.pressed)) return false;
      if (s.kind === 'hand') { if (!s.joints) return false; v.fromArray(s.joints.palm); } else { if (!s.grip) return false; v.set(s.hand === 'left' ? 1 : -1, 0, 0).applyQuaternion(q.fromArray(s.grip.q)); } return v.y > (kept(s) ? REST_ON.keeps : REST_ON.up);
    }
    /** The bars would cut across the globe and catch the hands. Who wears the way out on the wrist does not see them at all, only what is said ('rest'), and not even that while it lies on a hand ('held'). */
    const full = () => (inside ? false : hold?.lies ? 'held' : hold?.n === 2 ? true : kit.kind() !== 'mouse' && kit.prefs.wrist && !(kit.prefs.single && kit.sources().filter(s => s.kind !== 'mouse').length < 2) ? 'rest' : false);
    let alone = false, pinched = null; // a pinch that began away from the globe does not take it when it comes near
    function held(g) {
      const ids = g.s.map(s => s.id).join(), at = g.s.map(s => palm(s, V())), quats = g.s.map(s => { const o = new THREE.Quaternion(); return wrist(s, o) ? o : null; }); if (at.some(p => !p)) return; const same = hold?.ids === ids && !!hold.lies === !!g.lies;
      if (g.lies) { // it sits on the open hand, or on both, and turns with them
        const d = g.n === 2 ? at[0].distanceTo(at[1]) : 0; if (!same) { if (!hold?.lies) om.set(0, 0, 0); /* the hand that catches it brushed it on its way */ hold = { n: g.n, ids, lies: true, quats, since: clock }; kit.cue('grab'); kit.touch(); } let by = 0; quats.forEach((o, i) => { if (!o || !hold.quats[i]) return; q.copy(o).multiply(q2.copy(hold.quats[i]).invert()); if (g.n === 2) q.slerp(q2.identity(), 0.5); const turned = wrap(2 * Math.atan2(q.y, q.w)); if (Math.abs(turned) > step * 25) return; /* no hand turns that fast: the headset saw it anew */ by += turned; to.q.premultiply(q.multiply(q2.setFromAxisAngle(v.set(0, 1, 0), -turned))); }); to.q.normalize(); hold.quats = quats; if (clock - hold.since > 0.2) om.y = spun(om.y, clamp(by / Math.max(step, 0.004), -SPIN.most, SPIN.most), step);
        to.r = Math.min(to.r, REST_ON.most); to.at.copy(at[0]); if (g.n === 2) to.at.add(at[1]).multiplyScalar(0.5); hold.palm = to.at.toArray(); to.at.y += liesAt(to.r, d); keepOff(REST_ON.face); return;
      }
      if (g.n === 2) {
        const d = at[0].distanceTo(at[1]), axis = V().subVectors(at[1], at[0]).normalize(); if (!same) hold = { n: 2, ids, inside, most: d, at: clock }; hold.d = d;
        if (same && inside) { const by = wrap(Math.atan2(axis.x, axis.z) - Math.atan2(hold.axis.x, hold.axis.z)); to.q.premultiply(q.setFromAxisAngle(v.set(0, 1, 0), by)); now.q.copy(to.q); }
        else if (same) { let twist = 0, k = 0; quats.forEach((o, i) => { if (!o || !hold.quats[i]) return; q.copy(o).multiply(q2.copy(hold.quats[i]).invert()); twist += wrap(2 * Math.atan2(v.set(q.x, q.y, q.z).dot(axis), q.w)); k++; }); to.q.premultiply(q.setFromUnitVectors(hold.axis, axis)); if (k) to.q.premultiply(q.setFromAxisAngle(axis, clamp(twist / k, -0.5, 0.5))); to.q.normalize(); }
        hold.axis = axis; hold.quats = quats; if (!same) kit.cue('grab'); om.set(0, 0, 0); if (inside) { if (reach(d, hold)) goInside(false); return; }
        to.at.addVectors(at[0], at[1]).multiplyScalar(0.5); to.r = sizeAt(d); to.at.y += (eyes().y - 0.05 - to.at.y) * clamp((to.r - 0.3) / 0.6, 0, 1); to.at.y += Math.max(0, 0.07 - to.r); /* one that fills the view stands before the eyes, and a marble above the hands that would hide it */ keepOff(); return;
      }
      const s = g.s[0]; om.set(0, 0, 0); if (!same) { hold = { n: 1, ids, off: V().subVectors(now.at, at[0]), quats: null }; const far = hold.off.length() > now.r + 0.14; hold.pull = far; kit.cue('grab'); } // one that is far away comes to the hand
      if (quats[0] && hold.quats) { q.copy(quats[0]).multiply(q2.copy(hold.quats).invert()); to.q.premultiply(q).normalize(); hold.off.applyQuaternion(q); }
      hold.quats = quats[0]; if (hold.pull) { v.fromArray(s.ray.d).applyQuaternion(back.copy(rig.quaternion).invert()).multiplyScalar(to.r + 0.07); hold.off.lerp(v, 1 - Math.exp(-step * 9)); } to.at.copy(at[0]).add(hold.off); keepOff();
    }
    /** A hand that is not holding it strokes its skin and sets it spinning, or stops it by resting there. */
    function stroked() {
      if (inside || hold?.n === 2 && !hold.lies || hold?.n === 1 && !hold.lies || turn || now.r > SIZE.most) return;
      for (const s of kit.sources()) {
        if (s.kind === 'mouse' || !s.tracked || kept(s) || s.buttons[0]?.pressed) continue; const tip = s.kind === 'hand' && s.joints?.indexTip ? rig.worldToLocal(arm.fromArray(s.joints.indexTip)) : palm(s, arm); if (!tip) continue;
        arm.sub(now.at); const far = arm.length(); if (Math.abs(far - now.r) > SPIN.touch) continue; way.copy(kit.speed(s.id)).applyQuaternion(back.copy(rig.quaternion).invert()); const fast = way.length(); if (fast < 0.1) { om.multiplyScalar(Math.exp(-step * 6)); continue; }
        way.crossVectors(arm, way).divideScalar(Math.max(far * far, 0.0036)); if (way.length() > SPIN.most) way.setLength(SPIN.most); if (way.length() > 0.8) om.lerp(way, 1 - Math.exp(-step * 14));
      }
    }
    function roll() { const a = om.length(); if (inside || turn || a < SPIN.least) { if (!turn) om.set(0, 0, 0); return; } to.q.premultiply(q.setFromAxisAngle(v.copy(om).divideScalar(a), a * step)).normalize(); const slow = Math.exp(-step * (kit.prefs.reduceMotion ? 20 : SPIN.slows)); om.x *= slow; om.z *= slow; if (!hold?.lies || kit.prefs.reduceMotion) om.y *= slow; }
    const spin = (dx, dy) => { if (inside) { to.q.premultiply(q.setFromAxisAngle(v.set(0, 1, 0), -dx * 0.4)); return; } to.q.premultiply(q.setFromAxisAngle(v.set(0, 1, 0), dx)).premultiply(q.setFromAxisAngle(v.set(1, 0, 0), dy)).normalize(); };
    const resize = f => { if (inside) { if (f < 0.995) goInside(false); return; } to.r = clamp(to.r * f, SIZE.least, SIZE.full); keepOff(); };

    function write() { pose.scale = now.r / ball.r; pose.to = null; pose.spin = 0; e.setFromQuaternion(now.q, 'ZXY'); pose.pitch = e.x; pose.yaw = e.y; pose.roll = e.z; pose.pos.copy(now.at).sub(v.copy(now.mid).multiplyScalar(pose.scale).applyQuaternion(now.q)); }
    /** While it grows past the wearer or shrinks again, what would come into the face is not drawn. */
    function clearFace() {
      let key = ''; if (since < 1.6 || now.r > SIZE.most * 1.2) { const h = eyes(), n = S.G.nodes.length; q.copy(now.q); for (let i = 0; i < n; i++) { v.fromArray(S.pos, i * 3).multiplyScalar(pose.scale).applyQuaternion(q).add(pose.pos); if (v.distanceTo(h) < 0.4 + view.radius(i) * pose.scale) key += i + ','; } }
      if (key === near) return; near = key; nearMask = key ? Uint8Array.from(S.G.hidden) : null; if (nearMask) for (const i of key.split(',')) if (i) nearMask[i] = 1; kit.repaint();
    }

    now.mid.fromArray(ball.c); measure(); if (from) { now.at.copy(from.at); now.r = from.r; now.q.copy(from.q); } else { now.q.setFromEuler(e.set(pose.pitch, pose.yaw, 0, 'ZXY')); now.r = pose.scale * ball.r; now.at.copy(now.mid).multiplyScalar(pose.scale).applyQuaternion(now.q).add(pose.pos); }
    to.q.copy(now.q); toChest(); { const two = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked), [a, b] = two.map(s => palm(s, V())); if (a && b && a.distanceTo(b) < 0.7) { v.addVectors(a, b).multiplyScalar(0.5); w.copy(v).sub(eyes()); if (w.y > -0.85 * Math.hypot(w.x, w.z)) { to.at.copy(v); to.r = clamp(a.distanceTo(b) / 2 - 0.035, SIZE.least, SIZE.start); keepOff(); } } } // hands that are held up already have it between them
    signs(false); view.labelBudget(5);

    return {
      rate: 6, hide: [glass], get clear() { return inside || wall; }, get inside() { return inside; }, /** Both hands are full: the panels would shine through the glass. */ get alone() { return full(); }, get now() { return now; }, get om() { return om; }, get held() { return hold?.n || 0; }, /** Where the open hand is that it sits on. */ get lies() { return hold?.palm || null; }, /** A globe that is turned brings the back of a hand before the eyes, as a look at a watch does. */ uses: id => (hold?.lies ? hold.ids.split(',').includes(String(id)) : hold?.n === 2),
      positions: () => (inside !== wall ? places : null), // on the graph the places are those of inside, in the schema those of the globe
      paint(shown) { if (nearMask) shown.hidden = nearMask; if (inside && !wall) shown.curveHidden = noLinks; },
      frame(dt) {
        step = dt; since += dt; clock += dt; for (const s of kit.sources()) if (s.kind === 'hand') { if (!s.buttons[0]?.pressed) { if (pinched === s.id) pinched = null; } else if (pinched === null && hold?.ids !== String(s.id) && s.joints && rig.worldToLocal(w.fromArray(s.joints.pinch)).distanceTo(now.at) > Math.max(now.r, 0.06) + 0.07) pinched = s.id; }
        const g = grasp(); if (g) { seen = clock; held(g); } else if (hold && clock - seen < 0.4 && hold.ids.split(',').some(id => !kit.sources().find(s => String(s.id) === id)?.tracked)) { /* the headset lost a hand for a moment: it stays where it is */ } else if (hold) { hold = null; kit.cue('drop'); kit.touch(); } stroked(); roll(); { const a = full(); if (alone !== a) { alone = a; kit.touch(); } } if (small !== now.r < 0.07 && !inside) { small = !small; view.labelBudget(small ? 0 : 5); }
        if (inside && loose > 0) { loose--; if (!apart(places, S.G.hidden)) loose = 0; if (!loose) draw(); }
        const still = kit.prefs.reduceMotion, k = still ? 1 : 1 - Math.exp(-dt * (g ? hold?.at != null ? Math.min(22, 7 + (clock - hold.at) * 40) : 22 : 5)), grow = still ? 1 : 1 - Math.exp(-dt * (since < 1.6 ? 4 : 9)); now.at.lerp(to.at, inside ? grow : k); now.mid.lerp(to.mid, grow); now.q.slerp(to.q, g || turn || om.lengthSq() ? 1 - Math.exp(-dt * 26) : k); now.r *= (to.r / now.r) ** grow; write(); if (still && inside !== wall && since < 0.1) { S.pos.set(places); view.setPositions(S.pos); } clearFace();
        shell += ((inside || now.r > 0.7 ? 0 : 1) - shell) * (1 - Math.exp(-dt * 7)); glass.visible = shell > 0.01 && now.r < 0.9; if (glass.visible) { const C = lookOf(kit), m = glass.material.uniforms; rig.localToWorld(glass.position.copy(now.at)); const d = glass.position.distanceTo(head.pos); glass.lookAt(head.pos); glass.scale.setScalar(now.r * 3.4 / Math.sqrt(Math.max(0.2, 1 - (now.r / d) ** 2))); m.tint.value.fromArray(rgb(C.accent)); m.deep.value.fromArray(rgb(C.bg)).multiplyScalar(kit.theme === 'dark' ? 0.4 : 1); glow += ((grip.since === null || hold ? 0 : 1) - glow) * (1 - Math.exp(-dt * 9)); m.power.value = shell * (1 + 0.7 * glow); /* it brightens while the hands are about to take it */ }
        if (arcs) { arcs.power = inside ? clamp((since - 0.7) * 2, 0, 1) : 0; if (inside) light(kit.pointed()); }
      },
      intent(i) {
        if (i.type === 'stick') { if (i.phase === 'end') return true; const k = step; if (i.verb === 'turn') spin(i.x * 1.4 * k * (inside ? -2 : 1), 0); else if (i.verb === 'zoom') resize(Math.exp(-i.y * k * 1.1)); else if (i.verb === 'pan' && !inside) { to.at.add(v.set(i.x * 0.4 * k, -i.y * 0.4 * k, 0)); keepOff(); } else if (i.verb === 'pan') spin(-i.x * 2.8 * k, 0); else return false; return true; }
        if (i.type === 'step' && i.verb !== 'walk') { if (i.verb === 'turn') spin(i.by, 0); else resize(i.by); return true; }
        if (i.type !== 'drag' || !['turn', 'node', 'badge', 'carry', 'both', 'stroke'].includes(i.verb)) return false;
        if (i.phase === 'end' || i.phase === 'cancel') { if (turn?.id === i.id) { if (!inside && !hold && clock - turn.at < 0.1) om.copy(flung); turn = null; } return true; } if (hold && (hold.n === 2 || hold.ids === String(i.src))) { turn = null; return true; } if (i.verb === 'carry' && !inside || i.verb === 'both') return true; // the grip holds it, see grasp()
        const p = i.kind === 'mouse' ? V().fromArray(i.ray.d) : rig.worldToLocal(V().fromArray(i.reach)); if (turn?.id !== i.id) { turn = { id: i.id, p, at: clock }; flung.set(0, 0, 0); om.set(0, 0, 0); return true; } const f = i.kind === 'mouse' ? 4 : 7; { const dx = (p.x - turn.p.x) * f, dy = -(p.y - turn.p.y) * f; spin(dx, dy); flung.lerp(v.set(dy, dx, 0).divideScalar(Math.max(step, 0.004)), 0.3); if (flung.length() > SPIN.most) flung.setLength(SPIN.most); } turn.p = p; turn.at = clock; return true;
      },
      wheel(f) { resize(f); return true; },
      changed() { measure(); near = ''; nearMask = null; kit.repaint(); kit.touch(); return S.G.nodes.length > 0; },
      bar() {
        const n = S.G.nodes.length - S.G.hidden.reduce((a, b) => a + b, 0), count = wall ? plural(n, 'type') : `${n} node${n === 1 ? '' : 's'}`, kind = kit.kind(); return { text: `${count} ${inside ? 'around you' : hold ? 'in your hands' : 'in the globe'}`,
          sub: inside ? kind === 'mouse' ? 'Drag to turn' : 'Bring your hands together for a globe' : kind === 'mouse' ? 'Drag to turn it' : hold?.lies ? 'Stroke it to spin it' : kind === 'hand' ? hold?.n === 2 ? 'Turn your palms away to let go' : 'Hold an open hand under it' : hold?.n === 2 ? 'Open your arms to spread it' : 'Squeeze both grips to hold it',
          keys: [inside ? { id: 'globe', label: 'Globe', icon: 'ArrowCollapseAll', tip: 'Back to a globe', do: () => goInside(false) } : { id: 'inside', label: wall ? '\u00a0Round you\u00a0' : 'Inside', icon: 'ArrowExpandAll', tip: wall ? 'Let the schema stand round you again' : 'Stand inside the graph', do: () => goInside(true) }, ...(wall ? [] : [{ id: 'down', label: 'Set down', icon: 'Pin', tip: 'Park a copy beside you. It stays in both rooms', do: () => { const p = inside ? { at: ahead(V(), 0.6, -0.1), r: 0.08, q: now.q.clone() } : { at: now.at.clone(), r: now.r, q: now.q.clone() }, t = setDown(kit, ball, p); kit.stop(); kit.cue('drop'); kit.say({ text: `${t.name} stands to the right of the dock. Point at it and press to pick it up again.`, ms: 6000 }); } }])] };
      },
      stop(why) {
        signs(true); glass.removeFromParent(); glass.geometry.dispose(); glass.material.dispose(); arcs?.dispose(); view.labelBudget(kit.captions()); if (why === 'room' || why === 'exit') pose.roll = 0;
        if (inside && !wall) { S.pos.set(S.rest.length === S.pos.length ? S.rest : S.pos); view.setPositions(S.pos); pose.roll = 0; pose.scale = 0.3; pose.pos.copy(ahead(V(), 1.6, -0.1)); } // it comes back from in front, not through the head
      },
    };
  },
};
