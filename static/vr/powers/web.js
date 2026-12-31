// Web shooter: a thread from the wrist to a node, a second one, and the line between them jumps onto the route that connects the two.
// Then both hands reel the route in, and its nodes hang in front of the wearer like a rope. The route comes from path.js, which goes
// round busy nodes when it can. When what is drawn does not connect the two, it looks among what is hidden, and then asks the data (_routes.js).
// What it finds there stands in the graph as a guest until the power ends. Only the picture changes; Keep as path puts it on the canvas.
import { nearOf, route as shortest } from '../powers.js';
import { apart, findRoutes, links } from '../path.js';
import { short } from './_fx.js';
import { askRoute, canAsk, hiddenRoute } from './_routes.js';
import { bend } from '../schema.js';
import { inSchema, terms } from './_schema.js';

export const FLY = 0.2, JOIN = 0.32, LINK = 0.17; // seconds: a thread in the air, two threads becoming one, the line onto one link
const NEAR = 0.5, FAR = 0.9, STEP = 0.17, WIDE = 1.35, SAG = 0.055, KNOTS = 28, CURVE = 8, MOST = 1400, OWNS = 'RESOURCE'; // metres to the rope; what two of its nodes keep between them, unless that makes it wider than WIDE; how deep it hangs
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- pure ----------------------------------------------------------------------------
/** The way between two drawn nodes: { nodes: indexes, curves: the link of each step, only: ids of the hubs when nothing else connects them }, or null. */
export function wayOf(G, a, b) {
  const gone = i => i === undefined || G.hidden[i] || G.grey?.[i], drawn = id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id)), dead = k => k !== undefined && (G.curveHidden?.[k] || G.curveGrey?.[k]), ids = [G.nodes[a].id, G.nodes[b].id];
  const step = (x, y) => { let best = -1; G.curves.forEach((c, k) => { if (dead(k) || !(c.a === x && c.b === y || c.a === y && c.b === x)) return; if (best < 0 || G.curves[best].type === OWNS && c.type !== OWNS) best = k; }); return best; };
  const made = (nodes, only = []) => { const curves = nodes.slice(1).map((y, k) => step(nodes[k], y)); return curves.includes(-1) ? null : { nodes, curves, only }; };
  if (G.doc?.raw) { const at = links([...G.doc.raw.values()].filter(e => !dead(G.curveOf?.get(e.id))), id => !gone(drawn(id))), found = findRoutes(at, id => Math.max(G.doc.nodes.get(id)?.degree ?? 0, at.get(id)?.size ?? 0), ...ids, { avoidHubs: true, max: 1 }), r = found.routes[0]; if (r) { const w = made(r.map(drawn).filter((x, k, l) => x !== l[k - 1]), found.only ? found.hubs : []); if (w) return w; } }
  const r = shortest(nearOf(G, { has: k => dead(k) || gone(G.curves[k].a) || gone(G.curves[k].b) }), a, b); return r && made(r); // an end that is a group or a hub has no relationships of its own
}
/** The same for a route that is known by its ids, on a graph that shows all of it. Null when a link of it is not drawn. */
export function wayAlong(G, ids, only = []) {
  const nodes = ids.map(id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id))).filter((x, k, l) => x !== l[k - 1]); if (nodes.length < 2 || nodes.some(i => i === undefined || G.hidden[i])) return null; const curves = [];
  for (let k = 1; k < nodes.length; k++) { let best = -1; G.curves.forEach((c, n) => { if (G.curveHidden[n] || !(c.a === nodes[k - 1] && c.b === nodes[k] || c.b === nodes[k - 1] && c.a === nodes[k])) return; if (best < 0 || G.curves[best].type === OWNS && c.type !== OWNS) best = n; }); if (best < 0) return null; curves.push(best); }
  return { nodes, curves, only };
}
/** Where the nodes of the rope hang: evenly from one hand to the other, further out than the hands and above them, where it is read without looking down. All in the world, y up. */
export function ropeOf(n, from, to, head) {
  const out = p => { const x = p[0] - head[0], z = p[2] - head[2], l = Math.hypot(x, z) || 1e-6, k = clamp(l + 0.3, 0.72, FAR) / l; return [head[0] + x * k, p[1], head[2] + z * k]; }, a = out(from), b = out(to), d = b.map((x, i) => x - a[i]), wide = Math.hypot(...d) || 1e-6, least = Math.max(0.2, Math.min(WIDE, (n - 1) * STEP)), more = Math.max(0, least / wide - 1) / 2, sag = Math.min(0.09, Math.max(wide, least) * SAG);
  const mid = (a[1] + b[1]) / 2, lift = clamp(mid + 0.18, head[1] - 0.03, head[1] + 0.3) - mid, sum = [0, 2].map(q => (a[q] + b[q]) / 2 - head[q]), far = Math.hypot(...sum) || 1e-6, push = Math.max(0, NEAR + 0.1 - far) / far; // hands that are far apart: the middle between them would be at the face
  return Array.from({ length: n }, (_, i) => { const t = n < 2 ? 0.5 : i / (n - 1), k = t * (1 + 2 * more) - more; return [a[0] + d[0] * k + sum[0] * push, a[1] + d[1] * k + lift - sag * 4 * t * (1 - t), a[2] + d[2] * k + sum[1] * push]; });
}
/** 0 to 1: how far the hands have reeled in since they closed, toward the wearer or apart. */
export const pulled = (was, now) => clamp(Math.max((was.far - now.far) / 0.16, (now.wide - was.wide) / 0.24), 0, 1);

// ---------- the line: one mesh, its points written each frame -----------------------------------
const VS = 'attribute vec4 aLook; varying vec4 vLook; void main() { vLook = aLook; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }'; // aLook: across, along in units of its half width, strength, 1 with knots
const FS = `uniform vec3 uTint, uEdge; varying vec4 vLook; void main() { float x = abs(vLook.x) * 3.6, w = fwidth(x) + 0.05, core = 1. - smoothstep(1. - w, 1., x), a = core; vec3 c = mix(uEdge, uTint, core * (0.55 + 0.45 * sqrt(max(0., 1. - x * x))));
  if (vLook.w > 0.5) { float s = (fract(vLook.y / 11.) - 0.5) * 11., k = min(abs(s - vLook.x * 0.75), abs(s + vLook.x * 0.75)), q = fwidth(vLook.y) + 0.02; a = max(a, 0.9 * (1. - smoothstep(0.17, 0.17 + q, k)) * (1. - smoothstep(0.86, 1., abs(vLook.x)))); }
  else a = max(a, 0.22 * exp(-abs(vLook.x) * 4.)); if (a * vLook.z < 0.01) discard; gl_FragColor = vec4(mix(c, uTint, step(1., x)), a * vLook.z); }`;
function createLine(kit, order) {
  const { THREE } = kit, dark = kit.theme !== 'light', geo = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(MOST * 6), 3), look = new THREE.BufferAttribute(new Float32Array(MOST * 8), 4), index = new Uint16Array((MOST - 1) * 6); for (const a of [at, look]) a.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MOST - 1; i++) index.set([i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2], i * 6); geo.setAttribute('position', at); geo.setAttribute('aLook', look); geo.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uTint: { value: dark ? new THREE.Vector3(0.95, 0.99, 1) : new THREE.Vector3(0.10, 0.34, 0.38) }, uEdge: { value: dark ? new THREE.Vector3(0.45, 0.72, 0.74) : new THREE.Vector3(0.05, 0.22, 0.25) } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.raycast = () => {}; kit.scene.add(mesh); let n = 0; const P = at.array, L = look.array;
  function put(x, y, z, sx, sy, sz, w, along, a, knots) { const p = n * 6, l = n * 8; for (let k = 0; k < 2; k++) { const s = k ? 1 : -1; P[p + k * 3] = x + sx * w * s; P[p + k * 3 + 1] = y + sy * w * s; P[p + k * 3 + 2] = z + sz * w * s; L[l + k * 4] = s; L[l + k * 4 + 1] = along; L[l + k * 4 + 2] = a; L[l + k * 4 + 3] = knots; } n++; }
  return { mesh, begin() { n = 0; },
    /** p: x, y, z of `many` points in the world. thick: how much wider than usual. */
    strip(p, many, { a = 1, knots = 0, thick = 1 } = {}) {
      if (many < 2 || n + many + 3 > MOST) return; const h = kit.head.pos; let along = 0; if (n) n += 2; const first = n; // two places between two strips, whose triangles have no size
      for (let i = 0; i < many; i++) {
        const o = i * 3, q = Math.max(0, i - 1) * 3, r = Math.min(many - 1, i + 1) * 3, dx = p[r] - p[q], dy = p[r + 1] - p[q + 1], dz = p[r + 2] - p[q + 2], fx = h.x - p[o], fy = h.y - p[o + 1], fz = h.z - p[o + 2], far = Math.hypot(fx, fy, fz); let sx = dy * fz - dz * fy, sy = dz * fx - dx * fz, sz = dx * fy - dy * fx; const l = Math.hypot(sx, sy, sz) || 1e-9, w = Math.max(0.0075, far * 0.0078) * thick;
        if (i) along += Math.hypot(p[o] - p[o - 3], p[o + 1] - p[o - 2], p[o + 2] - p[o - 1]) / w; put(p[o], p[o + 1], p[o + 2], sx / l, sy / l, sz / l, w, along, a, knots);
      }
      if (first) for (let k = 0; k < 3; k++) { P[(first - 2) * 6 + k] = P[(first - 2) * 6 + 3 + k] = P[(first - 3) * 6 + 3 + k]; P[(first - 1) * 6 + k] = P[(first - 1) * 6 + 3 + k] = P[first * 6 + k]; }
    },
    end() { mesh.visible = n > 0; geo.setDrawRange(0, Math.max(0, (n - 1) * 6)); at.clearUpdateRanges(); at.addUpdateRange(0, n * 6); at.needsUpdate = true; look.clearUpdateRanges(); look.addUpdateRange(0, n * 8); look.needsUpdate = true; },
    dispose() { mesh.removeFromParent(); geo.dispose(); mesh.material.dispose(); } };
}

// ---------- the power -----------------------------------------------------------------------------
export default {
  name: 'web', label: 'Web shooter', icon: 'GraphOutline', line: 'Shoot a thread at two nodes and pull their route to you.',
  how: { controller: 'Point at a node and pull the trigger, then at a second one. Both grips reel the route in.', hand: 'Point at a node and pinch, then at a second one. Pinch with both hands and pull to reel the route in.', mouse: 'Click a node, then a second one.' },
  schema: { line: 'Shoot a thread at two types and see the route between them.', needs: kit => (kit.S.G.curves.some(c => c.a !== c.b) ? null : 'There are no links here yet'),
    how: { controller: 'Point at a type and pull the trigger, then at a second one. Both grips reel the route in.', hand: 'Point at a type and pinch, then at a second one. Pinch with both hands and pull to reel the route in.', mouse: 'Click a type, then a second one.' } },
  needs: kit => (kit.S.G.curves.some((c, k) => c.a !== c.b && !kit.S.G.curveHidden[k]) || canAsk(kit.S.source) && kit.S.G.nodes.filter((n, i) => n.kind === 'node' && !kit.S.G.hidden[i]).length > 1 ? null : 'There are no links on your canvas yet'),
  start(kit) {
    const { THREE, S, pose } = kit, threads = createLine(kit, 6), line = createLine(kit, 2.5), vec = () => new THREE.Vector3(), v = vec(), a = vec(), b = vec(), m = vec(), e = new THREE.Euler(), q = new THREE.Quaternion(), buf = new Float32Array(MOST * 3), still = () => kit.prefs.reduceMotion;
    const wall = inSchema(kit), W = terms(kit), trace = new Float32Array(39); // wall: the wearer stands inside it, so a line between two types goes round them
    let phase = 'aim', shots = [], t = 0, way = null, at = 0, out = null, spread = null, rope = null, reel = null, masks = null, quiet = -1e9, clock = 0; // phase: aim, join, ask, snap, route, none. at: links the line lies on
    let brought = null, moving = false, seq = 0, asking = false, error = null, auto = Infinity; // brought: what the canvas did not show. moving: the graph changes because of this. auto: when the route comes to the wearer by itself
    const used = new Set(), mine = new Set(), name = i => kit.nameOf(S.G.nodes[i]?.id) || `this ${W.one}`, single = i => S.G.nodes[i]?.kind === 'node';

    function reset() { seq++; phase = 'aim'; shots = []; way = null; out = spread = rope = reel = null; masks = null; asking = false; error = null; auto = Infinity; letIn(null); kit.repaint(); kit.touch(); }
    /** The nodes and links of a route that the canvas does not show stand in it from here on. Null: they go. */
    function letIn(r) { if (!r && !brought) return; way = null; masks = null; brought = r; moving = true; try { kit.app.guests(r && { ids: r.ids, nodes: r.nodes || [], edges: r.edges || [] }); } finally { moving = false; } for (const s of shots) s.i = S.G.index.get(s.id) ?? s.i; }
    /** Where a thread leaves the hand. The mouse has none, so it comes from below the view. */
    function wrist(src, to) { const s = kit.source(src); if (s && s.kind !== 'mouse') { if (s.tracked && (s.kind === 'hand' && kit.hands.joint(src, 'wrist', to) || kit.palm(s, to))) return true; return false; } to.set(0.16, -0.34, -0.6).applyQuaternion(kit.head.q).add(kit.head.pos); return true; }
    function shoot(i, src) {
      if (S.G.hidden[i] || S.G.grey?.[i]) return kit.refuse('This node is filtered out', { src }); const { id } = S.G.nodes[i]; if (phase !== 'aim') { if (brought && (S.G.nodes[i].guest || hid.has(id))) return kit.refuse('It is not on your canvas. Keep the route first', { src }); reset(); i = S.G.index.get(id); if (i === undefined) return; } if (shots[0]?.i === i) return kit.refuse(`Now a second ${W.one}`, { src });
      const s = { i, id, src, t: 0, stuck: false, hand: vec() }; wrist(src, s.hand); shots.push(s); kit.cue('whoosh', { src }, { at: s.hand.toArray() }); paintMasks(); kit.say(''); kit.touch();
    }
    function stuck(s) { s.stuck = true; kit.cue('notch', { src: s.src }, { at: kit.worldOf(s.i, v).toArray(), power: 1.6 }); if (shots.length === 2 && shots.every(x => x.stuck)) { phase = 'join'; t = 0; kit.touch(); } }
    function find() {
      const found = wayOf(S.G, shots[0].i, shots[1].i); if (found) return follow(found); if (wall || !ends()) return none();
      const h = hiddenRoute(S.doc, shots[0].id, shots[1].id); if (h) return bring(h); if (canAsk(S.source)) void ask(); else none();
    }
    const ends = () => shots.length === 2 && shots.every(s => single(s.i)), hid = new Set();
    function none(e = null) { phase = 'none'; error = e; t = 0; masks = null; kit.repaint(); kit.cue('refused', { src: shots[1].src }); kit.touch(); }
    /** Shows a route of which something is not on the canvas, or not to be seen there. */
    function bring(r) {
      const { doc } = S, G = S.G, off = id => { const i = G.index.get(id) ?? G.index.get(G.groupOf.get(id)); return i !== undefined && (G.hidden[i] || G.grey[i]); }; hid.clear(); for (const id of r.ids) if (doc.nodes.has(id) && off(id)) hid.add(id);
      rope = reel = null; letIn({ ...r, fresh: r.ids.filter(id => !doc.nodes.has(id)).length }); const found = wayAlong(S.G, r.ids, r.only ? r.ids.slice(1, -1) : []); if (!found) { letIn(null); return none(); } follow(found);
    }
    /** Asks the data. better: there is a route already, and only one that says more, or is shorter, takes its place. */
    async function ask(better = false) {
      const mine = ++seq, [from, to] = shots.map(s => s.id), source = S.source, live = () => mine === seq && S.source?.id === source.id; asking = true; error = null; if (!better) { phase = 'ask'; t = 0; } kit.touch(); let r = null, e = null;
      try { r = await askRoute({ api: kit.app.api, source, budget: S.budget || {}, doc: S.doc, from, to, live }); } catch (x) { e = x; } if (!live()) return; asking = false;
      if (better) { if (r && (way.only.length && !r.only || r.ids.length < way.nodes.length)) return bring(r); kit.refuse(e ? 'Your data did not answer' : 'No better way in your data'); kit.touch(); return; }
      if (r) bring(r); else none(e && String(e.message || e));
    }
    function follow(found) {
      way = found; way.ids = way.nodes.map(i => S.G.nodes[i].id); at = 0; t = 0; auto = Infinity; phase = 'snap'; set(); paintMasks(); kit.touch();
    }
    /** Where the nodes of the route stand while they are not in front of the wearer. */
    function set() {
      const from = way.nodes.map(i => [...S.rest.subarray(i * 3, i * 3 + 3)]); const g = kit.space.goal(), f = Math.max(1, g.pos.length() / 1.8 / g.scale); spread = wall ? from : apart(from, { yaw: g.yaw, wide: 0.36 * f, high: 0.2 * f }); /* names are as large to the eye further away, so there the nodes stand further apart */ out = S.rest.slice(); way.nodes.forEach((i, k) => out.set(spread[k], i * 3));
    }
    /** The part of the route that the line lies on is lit, with its names. */
    function paintMasks() {
      const G = S.G, ends = new Uint8Array(G.nodes.length); for (const s of shots) ends[s.i] = 1; masks = { selNodes: ends, selCurves: null, halo: null, haloCurves: null };
      if (way) {
        const on = new Uint8Array(G.nodes.length), run = new Uint8Array(G.curves.length), tags = []; way.nodes.forEach((i, k) => { if (k <= at || k === way.nodes.length - 1) { on[i] = 1; tags[i] = `${k + 1} ·`; } }); way.curves.forEach((k, n) => { if (n < at) run[k] = 1; });
        Object.assign(masks, { path: on, pathCurves: run, tags, dim: Uint8Array.from(on, x => 1 - x), dimCurves: Uint8Array.from(run, x => 1 - x) }); if (at >= way.curves.length) { masks.alone = true; masks.curveHidden = Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || !run[k] ? 1 : 0)); } /* the route is there: nothing else is drawn between its nodes */ else if (rope) masks.curveHidden = Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || !run[k] && (on[c.a] || on[c.b]) ? 1 : 0)); // in front of the wearer the route hangs alone
      } kit.repaint();
    }
    const hung = () => way.nodes.length;
    /** Lays the route out in front of the wearer, for one hand or none. */
    function here() { const h = kit.head, wide = clamp((hung() - 1) * 0.21, 0.3, WIDE) / 2; v.set(0, 0, -1).applyQuaternion(h.q).setY(0).normalize(); a.set(-v.z, 0, v.x); m.copy(h.pos).addScaledVector(v, 0.6).setY(h.pos.y - 0.18); hang(m.clone().addScaledVector(a, -wide), m.clone().addScaledVector(a, wide), sides()); rope.k = 1; kit.cue('whoosh'); paintMasks(); kit.touch(); }
    /** True when the first end of the route goes to the right. */
    function sides() { v.set(1, 0, 0).applyQuaternion(kit.head.q); return kit.worldOf(way.nodes[0], a).dot(v) > kit.worldOf(way.nodes.at(-1), b).dot(v); }
    function hang(left, right, flip) { const p = ropeOf(hung(), (flip ? right : left).toArray(), (flip ? left : right).toArray(), kit.head.pos.toArray()); if (rope) rope.at = p; else rope = { at: p, k: 0, since: clock }; }
    function letGo() { auto = Infinity; rope = null; reel = null; way.nodes.forEach((i, k) => out.set(spread[k], i * 3)); kit.cue('drop'); paintMasks(); kit.touch(); }
    /** Opens the route in the Path panel. What was brought is put on the canvas first, as steps that Undo takes back. */
    async function handOver() {
      const [from, to] = shots.map(s => s.id), { app } = kit, r = brought, G = S.G, of = id => { const { guest, ...n } = G.doc.nodes.get(id); return n; }, edges = r ? (r.edges || []).filter(e => !S.doc.raw.has(e.id)).map(e => ({ ...e, sourceNode: of(e.source), targetNode: of(e.target) })) : []; kit.stop('close');
      if (r) { if (edges.length && !(await app.ops.searchAdd('edge', edges))?.ok) return; if (hid.size) await app.ops.reveal(r.ids); const left = r.ids.filter(id => { const i = S.G.index.get(id); return i !== undefined && (S.G.grey[i] || S.G.hidden[i]); }).length; if (left) return kit.refuse(`Your filters hide ${plural(left, 'node')} of this route`); }
      void kit.run({ cmd: 'path.find', args: { from, to } });
    }
    /** From the world to where the graph will stand in this frame. kit.local() knows the last one. */
    function local(p) { v.fromArray(p); kit.rig.worldToLocal(v).sub(pose.pos).applyQuaternion(q.setFromEuler(e.set(pose.pitch, pose.yaw, 0, 'XYZ')).invert()).divideScalar(pose.scale); if (wall && pose.out !== 1) v.fromArray(bend(v.toArray(), 0, pose.out, true)); return v; }

    // ---------- both hands reel
    const closed = s => s.tracked && (s.kind === 'controller' ? (s.buttons[1]?.value || 0) > 0.6 : !!s.buttons[0]?.pressed), hands = [];
    function pull(now) {
      hands.length = 0; for (const s of kit.sources()) if (s.kind !== 'mouse') hands.push(s); const on = phase === 'route' && hands.length === 2 && (reel ? hands.every(s => !s.tracked || closed(s)) : hands.every(closed));
      if (on) auto = Infinity; if (!on) { if (reel) { quiet = now + 300; reel = null; if (rope) { rope.since = clock; if (rope.k < 0.35) letGo(); else { rope.k = 1; kit.cue('drop'); kit.touch(); } } } return; }
      const [l, r] = hands[0].hand === 'left' ? hands : [hands[1], hands[0]]; if (!kit.palm(l, a) || !kit.palm(r, b)) return; const h = kit.head.pos, is = { far: m.addVectors(a, b).multiplyScalar(0.5).distanceTo(h), wide: a.distanceTo(b) };
      if (!reel) { const own = shots[0].src !== shots[1].src; reel = { was: is, flip: own ? kit.source(shots[0].src)?.hand === 'right' : sides(), step: 0 }; kit.cue('grab', { src: l.id }); kit.cue('grab', { src: r.id }); }
      const k = pulled(reel.was, is), fresh = !rope; if (fresh && k < 0.06) return; const A = a.clone(), B = b.clone(); hang(A, B, reel.flip); rope.k = Math.max(rope.k, k > 0.9 ? 1 : k); if (fresh) { kit.cue('whoosh', { src: r.id }); paintMasks(); kit.touch(); }
      const step = Math.floor(rope.k * 6); if (step !== reel.step) { reel.step = step; kit.cue('notch', { src: l.id }, { pitch: rope.k }); kit.cue('notch', { src: r.id }, { pitch: rope.k }); }
    }

    // ---------- what is drawn
    /** No line comes near the face on its way from one side of the wall to the other. */
    const clear = p => { const d = p.distanceTo(kit.head.pos); if (d < 1.1) { if (d < 0.05) p.y += 0.3; p.sub(kit.head.pos).setLength(1.1).add(kit.head.pos); } };
    let far_ = false; const put = (n, p) => { if (far_) clear(p); buf[n * 3] = p.x; buf[n * 3 + 1] = p.y; buf[n * 3 + 2] = p.z; }, bow = (p, c, r, u, to) => to.set(0, 0, 0).addScaledVector(p, (1 - u) * (1 - u)).addScaledVector(c, 2 * u * (1 - u)).addScaledVector(r, u * u), A = vec(), B = vec(), C = vec(), D = vec(), up = new THREE.Vector3(0, 1, 0);
    function slack(L, from, to, drop, look, wave = 0) { // hangs between two places; wave: how much it still swings to the side
      C.addVectors(from, to).multiplyScalar(0.5).y -= drop * 2; D.subVectors(to, from).cross(up).normalize(); for (let i = 0; i <= KNOTS; i++) { const u = i / KNOTS; bow(from, C, to, u, v); if (wave) v.addScaledVector(D, Math.sin(u * 15 - clock * 34) * wave * Math.sin(u * Math.PI)); put(i, v); } L.strip(buf, KNOTS + 1, look);
    }
    function thread(s, k = 1) { // from the wrist to its node
      if (!wrist(s.src, A)) A.copy(s.hand); else s.hand.copy(A); kit.worldOf(s.i, B); const far = A.distanceTo(B), u = still() ? 1 : clamp(s.t / FLY, 0, 1), since = s.t - FLY; if (u < 1) { B.lerpVectors(A, B, 1 - (1 - u) ** 2); slack(threads, A, B, 0, { a: k }, 0.028 * (1 - u * 0.6)); return; } B.lerp(A, Math.min(0.4, kit.view.radius(s.i) * pose.scale * 0.95 / far)); const swing = still() ? 0 : Math.exp(-since * 5) * Math.cos(since * 13);
      slack(threads, A, B, far * 0.1 * (1 - swing), { a: k }, 0.012 * Math.exp(-since * 6));
    }
    function lay(k, part, look) { // the line on one link, along the way, up to `part` of it
      if (wall) { const x = way.nodes[k], c = S.G.curves[way.curves[k]], back = c.a !== x, r = kit.view.radius(x); kit.view.linkPaths([way.curves[k]], 12, trace); let long = 1e-6; for (let i = 3; i < 39; i++) if (i % 3 === 0) long += Math.hypot(trace[i] - trace[i - 3], trace[i + 1] - trace[i - 2], trace[i + 2] - trace[i - 1]); const r0 = Math.min(0.45, r * 1.05 / long), end = Math.min(part, 1 - Math.min(0.45, kit.view.radius(way.nodes[k + 1]) * 1.05 / long)); if (end <= r0) return; for (let i = 0; i <= 12; i++) { const u = (r0 + (end - r0) * i / 12), q = (back ? 1 - u : u) * 12, j = Math.min(11, Math.floor(q)) * 3, f = q - j / 3; v.set(trace[j] + (trace[j + 3] - trace[j]) * f, trace[j + 1] + (trace[j + 4] - trace[j + 1]) * f, trace[j + 2] + (trace[j + 5] - trace[j + 2]) * f); kit.graph.localToWorld(v); put(i, v); } line.strip(buf, 13, look); return; }
      const x = way.nodes[k], c = S.G.curves[way.curves[k]], back = c.a !== x, many = c.slots > 1 ? CURVE : 1; kit.worldOf(x, A); kit.worldOf(way.nodes[k + 1], B); const len = A.distanceTo(B) || 1e-6, r0 = kit.view.radius(x) * pose.scale * 1.05 / len, r1 = 1 - kit.view.radius(way.nodes[k + 1]) * pose.scale * 1.05 / len, end = Math.min(r1, part); if (end <= r0) return;
      for (let i = 0; i <= many; i++) { const u = r0 + (end - r0) * i / many; if (many === 1) v.lerpVectors(A, B, u); else kit.view.linkPoint(way.curves[k], back ? 1 - u : u, v); put(i, v); } line.strip(buf, many + 1, look);
    }
    function draw() {
      far_ = wall && (phase === 'join' || phase === 'none' || phase === 'snap'); threads.begin(); line.begin(); const first = shots[0], last = shots[1];
      if (phase === 'aim' || phase === 'join') { const k = phase === 'join' ? 1 - t / JOIN : 1; if (phase === 'aim') shots.forEach(s => thread(s)); else { // the two leave the hands and are one that hangs between the nodes
        kit.worldOf(first.i, A); kit.worldOf(last.i, B); m.addVectors(first.hand, last.hand).multiplyScalar(0.5); C.addVectors(A, B).multiplyScalar(0.5); C.y -= A.distanceTo(B) * 0.35; C.lerp(m, k * k); for (let i = 0; i <= KNOTS; i++) put(i, bow(A, C, B, i / KNOTS, v)); threads.strip(buf, KNOTS + 1); } }
      else if (phase === 'ask') { kit.worldOf(first.i, A); kit.worldOf(last.i, B); const far = A.distanceTo(B); slack(threads, A, B, far * 0.17, { a: still() ? 0.7 : 0.6 + 0.3 * Math.sin(clock * 5) }, still() ? 0 : far * 0.012); } // it hangs between the two while the data is asked
      else if (phase === 'none') { const k = t / 0.9; if (k < 1) { kit.worldOf(first.i, A).y -= k * k * 1.1; kit.worldOf(last.i, B).y -= k * k * 1.1; slack(threads, A, B, A.distanceTo(B) * 0.17, { a: 1 - k }); } }
      else {
        const n = way.curves.length; for (let k = 0; k < Math.min(at, n); k++) lay(k, 1, { knots: 1, thick: 1.25 });
        if (phase === 'snap' && at < n) { const u = clamp(t / LINK, 0, 1), go = u * u * (3 - 2 * u); lay(at, go, { knots: 1, thick: 1.25 }); kit.worldOf(way.nodes[at], A); kit.worldOf(way.nodes[at + 1], B); m.lerpVectors(A, B, go); kit.worldOf(last.i, B); slack(threads, m.clone(), B, m.distanceTo(B) * 0.17 * (1 - (at + go) / n), {}); }
        else if (reel || rope && rope.k < 1) { const flip = reel?.flip; hands.forEach(s => { const right = s.hand === 'right'; if (!kit.palm(s, A)) return; kit.worldOf(right === !!flip ? way.nodes[0] : way.nodes.at(-1), B); slack(threads, A, B, A.distanceTo(B) * 0.03, { a: 0.8 }); }); }
        else if (!rope && first.src !== last.src) for (const s of shots) thread(s, 0.35); // they still hold it: this is what is pulled
      }
      threads.end(); line.end();
    }

    return {
      hide: [threads.mesh],
      get rate() { return still() ? 400 : reel ? 20 : rope && clock - rope.since > 0.9 ? 400 : 9; }, // a rope that hangs stays where it is while the graph turns behind it
      intent(i) {
        const now = performance.now();
        if (i.type === 'drag') {
          if (i.phase === 'start') { if (!reel) return false; mine.add(i.id); return true; } const own = mine.has(i.id), end = i.phase !== 'move'; if (own && end) mine.delete(i.id); if (own) return true;
          if (reel && !end) return true; if (end && (reel || now < quiet)) i.phase = 'cancel'; return false; // it had begun to move the graph before the other hand closed: it ends there, without a last jump
        }
        if (used.has(i.src) && (i.type === 'hold' || i.type === 'menu' && i.by === 'hold')) return true; // a shot that is held a little long opens no menu as well
        if (i.type !== 'press' && i.type !== 'tap') return false; if (reel || now < quiet) { used.delete(i.src); return true; } if (i.type === 'tap' && used.delete(i.src)) return true; if (i.type === (i.kind === 'hand' && phase === 'route' ? 'press' : 'tap') || i.hit?.on !== 'node' && i.hit?.on !== 'badge') return false; // two hands that pinch may mean the rope, so there a pinch counts when it opens
        const k = S.G.index.get(i.hit.id); if (k === undefined || phase === 'route' && way.nodes.includes(k)) return false; /* the nodes of the route are there to be read */ if (i.type === 'press') used.add(i.src); shoot(k, i.src); return true;
      },
      frame(dt, now) {
        clock += dt; t += dt; for (const s of shots) { s.t += dt; if (!s.stuck && (still() || s.t >= FLY)) stuck(s); }
        if (phase === 'join' && (still() || t >= JOIN)) find();
        if (phase === 'snap') { const n = way.curves.length; if (still()) { at = n; } else if (t >= LINK) { t = 0; at++; kit.cue('notch', { src: shots[1].src }, { at: kit.worldOf(way.nodes[at], v).toArray(), pitch: at / Math.max(n, 6), power: 1.4 }); paintMasks(); } if (at >= n) { phase = 'route'; if (!wall) auto = clock + (still() ? 0.1 : 0.7); kit.cue('arrive', { src: shots[1].src }, { at: kit.worldOf(shots[1].i, v).toArray() }); paintMasks(); kit.touch(); } }
        pull(now); if (clock >= auto && phase === 'route' && !rope && !reel) { auto = Infinity; here(); } if (rope && way) way.nodes.forEach((i, k) => { const p = local(rope.at[k]), s = spread[k], f = rope.k * rope.k * (3 - 2 * rope.k); out[i * 3] = s[0] + (p.x - s[0]) * f; out[i * 3 + 1] = s[1] + (p.y - s[1]) * f; out[i * 3 + 2] = s[2] + (p.z - s[2]) * f; });
        draw();
      },
      positions: () => (way ? out : null),
      paint(shown) { if (masks) Object.assign(shown, masks); },
      changed(G) { // what was found stays in the hands as long as it is all there
        if (!moving && shots.some(s => !G.index.has(s.id))) return false; for (const s of shots) s.i = G.index.get(s.id) ?? s.i; if (moving) return true;
        if (way) { const found = wayAlong(G, way.ids, way.only); if (!found) return false; const n = Object.assign(found, { ids: way.ids }); way = n; set(); }
        paintMasks(); return true;
      },
      undo() { if (rope) letGo(); else if (shots.length) { reset(); kit.cue('undo'); } else return false; return true; },
      bar() {
        const broughtText = () => [brought.fresh && `${plural(brought.fresh, 'node')} from your data`, hid.size && `${plural(hid.size, 'hidden node')}`].filter(Boolean).join(', ') || 'Its links were not on show';
        const fresh = { id: 'new', label: 'New threads', icon: 'Refresh', tip: 'Let go of these two nodes', do: () => { reset(); kit.cue('clear'); } }, far = shots.length === 2 && shots.every(s => single(s.i)) ? null : 'The ends must be single nodes';
        if (phase === 'aim') return shots.length ? { text: `Now the second ${W.one}`, sub: `From ${name(shots[0].i)}`, keys: [fresh] } : { text: `Shoot at two ${W.many}`, sub: kit.kind() === 'hand' ? 'Point at one and pinch' : 'Point at one and press' };
        const ends = wall && way && `${short(name(way.nodes[0]))} to ${short(name(way.nodes.at(-1)))}`; if (wall && phase === 'none') return { text: 'No route between them', sub: `Nothing links these two ${W.at}`, keys: [fresh] };
        if (phase === 'ask') return { text: 'Looking in your data', sub: 'Your canvas does not link them', keys: [fresh] };
        if (phase === 'none') return error ? { text: 'Your data did not answer', sub: error, keys: [{ id: 'ask', label: 'Try again', icon: 'Refresh', do: () => { void ask(); } }, fresh] } : far ? { text: 'No way on your canvas', sub: 'To look in your data, shoot at single nodes', keys: [fresh] } : { text: 'No way between them', sub: canAsk(S.source) ? S.source.kind === 'neo4j' ? 'Not in your data either, up to six links' : 'Not in your data either, up to four links' : 'Not on your canvas', keys: [fresh] };
        if (phase !== 'route') return { text: 'Finding the way', sub: `To ${name(shots[1].i)}` };
        const how = { controller: 'Hold both grips and pull', hand: 'Pinch with both hands and pull', mouse: wall ? ends : 'Every link is on your canvas' }[kit.kind()];
        return { text: `Route: ${plural(way.curves.length, 'link')}`, sub: asking ? 'Looking for a better way…' : brought && !way.only.length ? broughtText() : wall && rope ? 'Their other links are not drawn while they hang here' : way.only.length ? `Only through ${kit.nameOf(way.only[0])}` : rope ? `${short(name(way.nodes[0]))} to ${short(name(way.nodes.at(-1)))}` : how, keys: [rope ? { id: 'here', label: 'Let it go', icon: 'ArrowExpandAll', on: true, tip: wall ? 'The route goes back to its place on the wall' : 'The route goes back to its place in the graph', do: letGo } : { id: 'here', label: 'Pull it here', icon: 'ArrowCollapseAll', tip: 'Hang the route in front of you', do: here }, wall ? { id: 'keep', label: '\u00a0Select them\u00a0', icon: 'Check', tip: 'Keep the types of the route as the selection', do: () => { const ids = way.nodes.map(i => S.G.nodes[i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected the ${plural(ids.length, 'type')} of the route`, ms: 5000 }); } } : { id: 'keep', label: 'Keep as path', icon: 'VectorPolyline', off: far, tip: brought ? 'Put it on your canvas and open it in the Path panel' : 'Open it in the Path panel', do: () => { void handOver(); } }, ...(!wall && !brought && !far && canAsk(S.source) && (way.only.length || way.curves.length > 2) ? [{ id: 'better', label: 'Other way', icon: 'DatabaseOutline', off: asking ? 'It is looking' : null, tip: 'Look in your data for a shorter one, or one that says more', do: () => { void ask(true); } }] : []), fresh] };
      },
      get web() { return { phase, shots: shots.map(s => s.i), way, brought: brought && { ids: brought.ids, fresh: brought.fresh, hidden: hid.size, only: brought.only }, asking, rope: rope && { k: rope.k, at: rope.at }, reel: !!reel }; }, // for the tests
      stop() { seq++; threads.dispose(); line.dispose(); masks = null; const had = brought; brought = null; if (had) kit.app.guests(null); },
    };
  },
};
