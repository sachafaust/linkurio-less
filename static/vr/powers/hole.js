// The black hole: make a fist, and every node of one kind streams to the hand and goes round it. They fly home when the hand
// opens. Thrown down, or kept with the key, they land as a group below the graph: one move in the history, so Undo takes it back.
import { nearOf } from '../powers.js';
import { bend } from '../schema.js';
import { groupsOf, hasModules, inSchema, terms } from './_schema.js';
import { along, bareFist, drop, effect, glow, short } from './_fx.js';

const CORE = 0.05, FACE = 0.42, CAP = 0.48, RINGS = 60;  // metres: the dark ball, what stays free before the face, the widest orbit. Above so many nodes: shells, not rings
const FLY = 0.62, SPREAD = 0.5, FIST = 0.25, OPEN = 0.12; // seconds: one flight, from the first to the last start, and how long a bare hand holds its shape before it counts
const THROW = 1.3, SLOW = 0.28, LOW = -0.05;               // metres per second downward; radians per second of the inner orbit; how far down the hole may float
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

// ---------- places, plain numbers so that they can be tested ----------
/** Where n nodes with radius r go round: [{ r, a, h, ring }], the first ones closest. Rings while they fit, else balls inside each other. h: off the plane of the orbit. */
export function orbits(n, r, cap = CAP) {
  const gap = r * 2.45, out = [], first = CORE + r * 2.2, rings = []; let left = n;
  if (n <= RINGS) for (let R = first, j = 0; left > 0 && R <= cap + 1e-9; R += gap, j++) { const k = Math.min(left, Math.max(1, Math.floor(2 * Math.PI / (2 * Math.asin(Math.min(1, gap / 2 / R)))))); rings.push([R, k, j]); left -= k; }
  if (!left) { for (const [R, k, j] of rings) for (let i = 0; i < k; i++) out.push({ r: R, a: i / k * Math.PI * 2 + j * 0.7, h: 0, ring: j }); return out; }
  const shells = [], most = R => 4 * Math.PI * R * R * 0.72 / (gap * gap); let room = 0; for (let R = first; (room < n || shells.length < 2) && (R <= cap || !shells.length); R += gap) { shells.push(Math.min(R, cap)); room += most(R); } const area = shells.reduce((a, R) => a + R * R, 0); // no more balls than it takes. What is too much for all of them is shared out, and touches
  let rest = n; shells.forEach((R, j) => { const k = j === shells.length - 1 ? rest : Math.min(rest, Math.round(n * R * R / area)); rest -= k; for (let i = 0; i < k; i++) { const y = k > 1 ? 1 - 2 * (i + 0.5) / k : 0; out.push({ r: R * Math.sqrt(1 - y * y), a: i * 2.399963, h: R * y, ring: j }); } }); return out;
}
/** A tidy block of n places, its middle at 0: [[x, y]], row by row from the top, the last row centred. */
export function block(n, dx, dy) { const cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 2.2)))), rows = Math.ceil(n / cols); return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / cols), k = row === rows - 1 ? n - row * cols : cols; return [(i % cols - (k - 1) / 2) * dx, ((rows - 1) / 2 - row) * dy]; }); }
/** The kinds on the canvas, the most frequent first: [[name, how many]]. A closed group counts for its members; what stands for nodes that are not here does not count. */
export function kinds(G, key = d => d.category) { const m = new Map(); G.nodes.forEach((d, i) => { if (!G.hidden[i] && d.kind !== 'hub') m.set(key(d), (m.get(key(d)) || 0) + (d.kind === 'group' ? d.count || 1 : 1)); }); return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); }

// The nodes that keep their light are drawn a little in front of the crowd (nearer() in view.js). The hole and its orbits do the same, so that what goes round behind it is behind it.
const NEAR = 'uniform float uNear, uBack; vec4 set(vec3 p) { vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.), c = projectionMatrix * viewMatrix * vec4(p + normalize(cameraPosition - p) * (min(uNear, distance(p, cameraPosition) * 0.5) - uBack), 1.); q.z = c.z / c.w * q.w; return q; }';
const BALL_VS = `${NEAR} varying vec3 vN, vV; void main() { vec4 p = modelMatrix * vec4(position, 1.); vN = normal; vV = cameraPosition - p.xyz; gl_Position = set(p.xyz); }`;
const BALL_FS = 'varying vec3 vN, vV; void main() { float e = 1. - max(0., dot(normalize(vN), normalize(vV))), k = smoothstep(0.42, 0.95, e); vec3 c = mix(vec3(0.012, 0.006, 0.03), vec3(0.62, 0.42, 1.), k); gl_FragColor = vec4(mix(c, vec3(0.96, 0.92, 1.), smoothstep(0.80, 1., e)), 1.); }';
const HALO_VS = `${NEAR} uniform float uR; varying vec2 vQ; void main() { vec3 c = modelMatrix[3].xyz, f = normalize(cameraPosition - c), r = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, r); vQ = position.xy * 2.; gl_Position = set(c + (r * vQ.x + u * vQ.y) * uR); }`;
const HALO_FS = 'uniform float uK, uCore, uNow; varying vec2 vQ; void main() { float d = length(vQ); if (d > 1.) discard; float soft = 0.40 * pow(1. - d, 2.2), x = d - uCore * 1.12, rim = 0.85 * exp(-pow(x / (uCore * 0.16), 2.)), a = atan(vQ.y, vQ.x), swirl = 0.10 * pow(1. - d, 1.5) * (0.5 + 0.5 * sin(a * 3. + 14. * log(d + 0.05) + uNow * 1.6)); float k = (soft + rim + swirl) * uK; gl_FragColor = vec4(mix(vec3(0.44, 0.25, 0.92), vec3(0.86, 0.78, 1.), rim) * k, k * 0.45); }';
const RING_VS = `${NEAR} uniform vec3 uC; attribute float aA, aSide; attribute vec3 aU, aV; attribute vec2 aR; varying float vK; varying float vS; void main() { float c = cos(aA), s = sin(aA); vec3 o = aU * c + aV * s, p = uC + o * aR.x, t = aV * c - aU * s, f = normalize(cameraPosition - p), w = normalize(cross(t, f)); p += w * aSide * max(0.0022, distance(p, cameraPosition) * 0.0016); vK = aR.y; vS = aSide; gl_Position = aR.x > 0. ? set(p) : vec4(2., 2., 2., 1.); }`;
const RING_FS = 'varying float vK, vS; void main() { float a = vK * (1. - vS * vS); gl_FragColor = vec4(vec3(0.68, 0.52, 1.) * a, a * 0.6); }';
const MANY = 8, STEPS = 72;

export default {
  name: 'hole', label: 'Black hole', icon: 'CrosshairsGps', line: 'Close your fist and all nodes of one kind come to you.',
  how: { controller: 'Point at a node and squeeze the grip: all of its kind come to you. Let go and they fly home.', hand: 'Point at a node and make a fist: all of its kind come to you. Open your hand and they fly home.', mouse: 'Click a node: all of its kind come to you. Click beside them and they fly home.' },
  schema: { line: 'All types of one module, or of one family, come to your hand.', needs: kit => (kit.S.G.nodes.length ? null : 'There are no types here yet'),
    how: { controller: 'Point at a type and squeeze the grip: its whole module comes to you. Let go and they fly home.', hand: 'Point at a type and make a fist: its whole module comes to you. Open your hand and they fly home.', mouse: 'Click a type: its whole module comes to you. Click beside them and they fly home.' } },
  needs: kit => (kinds(kit.S.G).length ? null : 'There are no nodes on your canvas yet'),
  start(kit) {
    const { THREE, S, view, head, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), inv = new THREE.Matrix4(), q = new THREE.Quaternion(), still = () => !!kit.prefs.reduceMotion;
    const wall = inSchema(kit), W = terms(kit), un = [0, 0, 0]; let by_ = hasModules(kit) ? 'module' : 'family', groups = wall ? groupsOf(kit, by_) : null; const keyOf = d => (wall ? groups.key(d) : d.category); // in the schema a kind is a module or a family
    let G = null, list = [], kind = null, held = null, clock = 0, busy = false, landing = 0, dull = false, arrived = 0; // held: { src, by, want } the hand that has them
    let P = null, U = null, D = null, on = null, slot = [], links = []; // for each node: how far it is on its way, when it starts, whether it is called, its orbit
    const C = V(), hold = V(), phase = new Float32Array(MANY), hands = new Map(), taken = new Set(); let spin = SLOW, size = 0, open = 0, wide = 0.3, balls = false;
    // Orbits lie in planes that tilt a little against each other, all of them seen from above.
    const planes = Array.from({ length: MANY }, (_, j) => { const n = V().set(0.30 + 0.10 * Math.sin(j * 2.1), 1, 0.52 + 0.12 * Math.cos(j * 1.7)).normalize(), x = V().set(1, 0, 0).addScaledVector(n, -n.x).normalize(); return { n, x, y: V().crossVectors(n, x) }; });

    const near = { value: 0 }, ball = effect(THREE, kit.scene, new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ uniforms: { uNear: near, uBack: { value: 0 } }, vertexShader: BALL_VS, fragmentShader: BALL_FS, toneMapped: false }), 0);
    const halo = effect(THREE, kit.scene, new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { uNear: near, uBack: { value: 0 }, uR: { value: 0.5 }, uK: { value: 1 }, uCore: { value: 0.1 }, uNow: { value: 0 } }, vertexShader: HALO_VS, fragmentShader: HALO_FS, ...glow(THREE) }), 2);
    const rg = new THREE.InstancedBufferGeometry(), at = [], side = [], ix = []; for (let i = 0; i <= STEPS; i++) { at.push(i / STEPS * Math.PI * 2, i / STEPS * Math.PI * 2); side.push(-1, 1); if (i < STEPS) ix.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2); }
    rg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(at.length * 3), 3)); rg.setAttribute('aA', new THREE.Float32BufferAttribute(at, 1)); rg.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); rg.setIndex(ix); rg.instanceCount = MANY;
    rg.setAttribute('aU', new THREE.InstancedBufferAttribute(Float32Array.from(planes.flatMap(p => p.x.toArray())), 3)); rg.setAttribute('aV', new THREE.InstancedBufferAttribute(Float32Array.from(planes.flatMap(p => p.y.toArray())), 3)); const radii = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 2), 2); rg.setAttribute('aR', radii);
    const lines = effect(THREE, kit.scene, rg, new THREE.ShaderMaterial({ uniforms: { uNear: near, uBack: { value: 0.06 }, uC: { value: C } }, vertexShader: RING_VS, fragmentShader: RING_FS, side: THREE.DoubleSide, ...glow(THREE) }), 3); ball.visible = halo.visible = lines.visible = false;

    const indexOf = id => G.index.get(id) ?? G.index.get(G.groupOf.get(id)) ?? -1, members = k => { const out = []; G.nodes.forEach((d, i) => { if (!G.hidden[i] && d.kind !== 'hub' && keyOf(d) === k) out.push(i); }); return out; };
    const named = (n, k = 60) => (wall ? `${plural(n, 'type')} of ${short(groups.label(kind), k)}` : kind ? `${n.toLocaleString('en-US')} ${short(kind, k)}` : `${plural(n, 'node')} without a category`), count = () => list.find(k => k[0] === kind)?.[1] || 0, called = () => { const out = []; for (let i = 0; i < on.length; i++) if (on[i]) out.push(i); return out; };
    function load() {
      if (G === S.G) return; const n = S.G.nodes.length, fresh = !G || G.nodes.length !== n; G = S.G; list = kinds(G, keyOf); links = nearOf(G).map(l => l.length); if (fresh) { P = new Float32Array(n * 3); U = new Float32Array(n); D = new Float32Array(n); on = new Uint8Array(n); slot = Array(n).fill(null); }
      for (let i = 0; i < n; i++) if (on[i] && G.hidden[i]) on[i] = 0; if (!list.some(k => k[0] === kind)) kind = list[0]?.[0] ?? null;
    }
    /** All of this kind come to that hand. The others that are out go home. */
    function call(k, src, by, i) {
      load(); if (k == null || !list.some(x => x[0] === k)) return false; const same = held && kind === k && called().length; kind = k; held = { src, by, at: clock }; if (same) { kit.touch(); return true; }
      if (!open) { const s = kit.source(src); C.copy(spot(s) || hold); size = 0; } on.fill(0); const ids = members(k), most = Math.max(0.01, ...ids.map(x => view.radius(x))) * kit.pose.scale, where = orbits(ids.length, most, wall && ids.length > 90 ? 0.62 : CAP);
      ids.sort((a, b) => links[b] - links[a] || (G.nodes[b].degree || 0) - (G.nodes[a].degree || 0)); ids.forEach((x, j) => { on[x] = 1; slot[x] = where[j]; }); wide = Math.max(...where.map(o => Math.hypot(o.r, o.h))) + most; arrived = 0;
      ids.map(x => [kit.worldOf(x, v).distanceTo(C), x]).sort((a, b) => a[0] - b[0]).forEach(([, x], j) => { D[x] = clock + (still() || ids.length < 2 ? 0 : j / (ids.length - 1) * SPREAD); });
      radii.array.fill(0); balls = where.some(o => o.h); if (!balls) for (const o of where) { radii.array[o.ring * 2] = o.r; radii.array[o.ring * 2 + 1] = 0.62 / (1 + o.ring * 0.45); } radii.needsUpdate = true; dull = G.nodes.length - ids.length > 0 && ids.length < G.nodes.length * 0.5;
      kit.cue('whoosh', i || { src }); kit.repaint(); kit.touch(); return true;
    }
    function release(quiet) { if (!held) return; held = null; let j = 0; for (const x of called()) { D[x] = clock + (still() ? 0 : Math.min(0.25, j++ * 0.012)); on[x] = 0; } if (!quiet) kit.cue('whoosh', {}, { pitch: 0 }); kit.repaint(); kit.touch(); }
    /** They stay together, on a free spot below the graph, on the side where the hand is. */
    function keep() {
      if (!held) return; if (wall) { const ids = called().map(i => G.nodes[i].id), text = `Selected the ${named(ids.length)}`; kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 5000 }); return; } const ids = called(), out = new Set(ids), scale = kit.pose.scale, r = Math.max(...ids.map(i => view.radius(i))) * scale; let low = Infinity, left = Infinity, right = -Infinity; const mid = graph.getWorldPosition(V()), ahead = V().copy(mid).sub(head.pos).setY(0).normalize(), across = V().set(-ahead.z, 0, ahead.x);
      G.nodes.forEach((_, i) => { if (out.has(i) || G.hidden[i]) return; v.fromArray(S.rest, i * 3); graph.localToWorld(v); low = Math.min(low, v.y - view.radius(i) * scale); const x = v.sub(mid).dot(across); left = Math.min(left, x); right = Math.max(right, x); }); if (low === Infinity) { low = mid.y; left = right = 0; }
      ids.sort((a, b) => links[b] - links[a]); const at = block(ids.length, r * 2.7, r * 3.0), high = Math.max(...at.map(p => p[1])) + r, half = Math.max(...at.map(p => p[0])), x = THREE.MathUtils.clamp(v.copy(C).sub(mid).dot(across), Math.min(0, left + half), Math.max(0, right - half)), up = V().set(0, 0.88, 0).addScaledVector(ahead, 0.47), c = mid.clone().addScaledVector(across, x).setY(low - high * 0.88 - r * 1.2), pos = new Map();
      ids.forEach((i, k) => pos.set(G.nodes[i].id, kit.local(v.copy(c).addScaledVector(across, at[k][0]).addScaledVector(up, at[k][1]), w).toArray())); const name = named(count());
      release(true); landing = clock + (still() ? 0 : FLY + 0.25); void kit.app.ops.move(new Set(pos.keys()), pos, {}); kit.space.settle(ids, { refit: false }); kit.say({ text: `${name} together below the graph`, ms: 6000, action: { label: 'Undo', run: { cmd: 'undo' } } });
    }
    function next() { load(); if (!list.length) return; const k = list[(list.findIndex(x => x[0] === kind) + 1) % list.length][0]; if (held) { const { src, by } = held; call(k, src, by); held.by = by; } else { kind = k; kit.repaint(); kit.touch(); kit.cue('notch', {}); } }

    const WHERE = wall ? 'On the wall.' : 'On your canvas.';
    /** Module or family. What was called goes home. */
    function other() { release(true); by_ = by_ === 'module' ? 'family' : 'module'; groups = groupsOf(kit, by_); list = kinds(G, keyOf); kind = list[0]?.[0] ?? null; kit.repaint(); kit.touch(); kit.cue('notch', {}); }
    /** Where the hole floats for this hand: before the fist and a little above, and never so near that a node comes close to the face. */
    function spot(s) {
      if (!s?.tracked && s) return null; const h = head.pos, reach = wide * (balls ? 1.3 : 1) + FACE;
      if (!s || s.kind === 'mouse') { hold.set(0.30, -0.06, -1).normalize().multiplyScalar(Math.max(0.95, reach)).applyQuaternion(head.q).add(h); return hold; }
      if (!kit.palm(s, hold)) return null; if (!(s.kind === 'hand' ? along(kit, s, u) : u.fromArray(s.ray.d))) u.copy(hold).sub(h).normalize(); hold.addScaledVector(u, 0.12 + CORE); hold.y += 0.12; u.subVectors(hold, h); const d = u.length(); if (d < 0.05) u.set(0, 0, -1).applyQuaternion(head.q); else u.divideScalar(d);
      const falls = clock - (hands.get(s.id)?.fell ?? -9) < 0.5, low = Math.max(LOW, Math.min(0.22, wide * (balls ? 1 : 0.55) / Math.max(d, reach) - 0.24)); if (!falls && u.y < low) { const k = Math.sqrt(1 - low * low) / (Math.hypot(u.x, u.z) || 1); u.set(u.x * k, low, u.z * k); } return hold.copy(h).addScaledVector(u, Math.max(d, reach)); // a hand that rests in the lap does not put it before the keys
    }
    /** How far the hand has turned about its own length since the last frame, in radians. */
    function twist(s, m) {
      if (s.kind === 'mouse') return 0; if (s.kind === 'hand') { if (!along(kit, s, u) || !kit.hands.joint(s.id, 'index-finger-phalanx-proximal', v) || !kit.hands.joint(s.id, 'pinky-finger-phalanx-proximal', w)) return 0; v.sub(w); } else { if (!s.grip) return 0; u.fromArray(s.ray.d); v.set(1, 0, 0).applyQuaternion(q.fromArray(s.grip.q)); }
      v.addScaledVector(u, -v.dot(u)); if (v.lengthSq() < 1e-8) return 0; v.normalize(); const was = m.side; m.side = (was || V()).clone().copy(v); if (!was) return 0; const a = Math.atan2(w.crossVectors(was, v).dot(u), was.dot(v)); return Math.abs(a) > 1 ? 0 : a;
    }
    /** Fists that close and hands that open. */
    function watch(s) {
      let m = hands.get(s.id); if (!m) hands.set(s.id, m = { fist: false, since: clock, open: clock, node: null, nodeAt: -9, fell: -9, side: null }); if (!s.tracked) { m.since = m.open = clock; m.side = null; return m; } const bare = s.kind === 'hand', shape = kit.shape(s), fist = bare ? bareFist(kit, s) : shape === 'fist';
      if (kit.speed(s.id).y < -THROW) m.fell = clock; if (!fist) { m.since = clock; if (['node', 'badge'].includes(s.hit?.on)) { m.node = s.hit.id; m.nodeAt = clock; } } if (shape !== 'open') m.open = clock;
      if (!m.fist && fist && clock - m.since >= (bare ? FIST : 0)) { m.fist = true; if (s.hit?.on === 'panel' && !bare && held?.src !== s.id) return m; const i = clock - m.nodeAt < 0.7 ? indexOf(m.node) : -1, d = i >= 0 && !on[i] && G.nodes[i].kind !== 'hub' ? keyOf(G.nodes[i]) : null; call(d ?? kind, s.id, 'fist'); } // a closing hand drags its ray away, so what it pointed at a moment ago counts
      else if (m.fist && !fist && clock - m.open >= (bare ? OPEN : 0) && (shape === 'open' || !bare)) { m.fist = false; if (held?.src === s.id && held.by === 'fist') { if (clock - m.fell < 0.35) keep(); else release(); } } return m;
    }
    function frame(dt) {
      clock += dt; load(); let mine = null; for (const s of kit.sources()) { if (s.kind === 'mouse') { if (held?.src === s.id) mine = s; continue; } const m = watch(s); if (held?.src === s.id) { mine = s; const turn = s.tracked ? twist(s, m) : 0, fast = Math.abs(turn) / dt; m.turn = (m.turn || 0) * 0.6 + turn / dt * 0.4; if (fast > 0.5) spin += (THREE.MathUtils.clamp(m.turn * -2.2, -7, 7) - spin) * 0.35; } else m.side = null; }
      if (held && !mine) { held.gone ??= clock; if (clock - held.gone > 2) release(); } else if (held) held.gone = null; spin += ((still() ? 0 : SLOW * (spin < -0.05 ? -1 : 1)) - spin) * (1 - Math.exp(-dt * (still() ? 20 : 1.1))); if (still() && Math.abs(spin) < 0.02) spin = 0;
      open = 0; for (let i = 0; i < U.length; i++) if (U[i] > 0 || on[i]) open++; if (!open && !busy && !held) { if (landing && clock > landing) landed(); return; }
      if (held && mine) { const to = spot(mine); if (to) C.lerp(to, size < 0.05 || still() ? 1 : 1 - Math.exp(-dt * 14)); } size += ((held ? 1 : 0) - size) * (still() ? 1 : 1 - Math.exp(-dt * (held ? 9 : 5)));
      for (let j = 0; j < MANY; j++) phase[j] += spin * dt / (1 + j * 0.42);
      // World axes in the space of the graph, so that a place costs three sums and no matrix.
      graph.updateWorldMatrix(true, false); const e = inv.copy(graph.matrixWorld).invert().elements, rest = S.rest, cx = e[0] * C.x + e[4] * C.y + e[8] * C.z + e[12], cy = e[1] * C.x + e[5] * C.y + e[9] * C.z + e[13], cz = e[2] * C.x + e[6] * C.y + e[10] * C.z + e[14]; P.set(rest); let out = 0, ticks = 0; const far = wall ? kit.pose.out : 1; // a wall further away than it was laid out is bent as it is drawn, and these places are for before that
      for (let i = 0; i < U.length; i++) {
        if (!(on[i] || U[i] > 0)) continue; const was = U[i]; if (clock >= D[i]) U[i] = still() ? on[i] : Math.max(0, Math.min(1, was + (on[i] ? dt : -dt) / FLY)); if (U[i] > 0) out++; if (on[i] && was < 1 && U[i] === 1) ticks++; const o = slot[i], b = planes[o.ring % MANY], a = o.a + phase[o.ring % MANY], co = Math.cos(a) * o.r, si = Math.sin(a) * o.r;
        const x = b.x.x * co + b.y.x * si + b.n.x * o.h, y = b.x.y * co + b.y.y * si + b.n.y * o.h, z = b.x.z * co + b.y.z * si + b.n.z * o.h; let ox = cx + e[0] * x + e[4] * y + e[8] * z, oy = cy + e[1] * x + e[5] * y + e[9] * z, oz = cz + e[2] * x + e[6] * y + e[10] * z; const k = i * 3; if (far !== 1) { un[0] = ox; un[1] = oy; un[2] = oz; bend(un, 0, far, true); ox = un[0]; oy = un[1]; oz = un[2]; }
        const t = U[i] * U[i] * (3 - 2 * U[i]), s1 = (1 - t) * (1 - t), s2 = 2 * t * (1 - t), s3 = t * t, mx = rest[k] * 0.45 + ox * 0.55 + e[4] * 0.35, my = rest[k + 1] * 0.45 + oy * 0.55 + e[5] * 0.35, mz = rest[k + 2] * 0.45 + oz * 0.55 + e[6] * 0.35; // over the top, like water
        P[k] = rest[k] * s1 + mx * s2 + ox * s3; P[k + 1] = rest[k + 1] * s1 + my * s2 + oy * s3; P[k + 2] = rest[k + 2] * s1 + mz * s2 + oz * s3;
      }
      if (ticks) { arrived += ticks; kit.cue('catch', { src: held?.src }, { at: C.toArray(), count: arrived }); }
      const been = busy; busy = out > 0 || !!held; if (been && !busy) { kit.repaint(); kit.touch(); if (landing) landed(); }
      const see = size > 0.02; ball.visible = halo.visible = see; lines.visible = see; if (!see) return; near.value = dull ? 0.6 * kit.pose.scale : 0; ball.position.copy(C); ball.scale.setScalar(CORE * size); halo.position.copy(C); const R = Math.max(0.3, wide * 1.45); const h = halo.material.uniforms; h.uR.value = R; h.uCore.value = CORE * size / R; h.uK.value = size; h.uNow.value = still() ? 0 : clock; lines.material.uniforms.uC.value.copy(C);
      rg.instanceCount = size > 0.9 ? MANY : Math.floor(size * MANY);
    }
    function landed() { landing = 0; kit.cue('drop', {}); }
    G = null; load(); { const id = S.sel.nodes.has(S.sel.last?.id) ? S.sel.last.id : [...S.sel.nodes][0], i = id == null ? -1 : indexOf(id); if (i >= 0 && G.nodes[i].kind !== 'hub' && !G.hidden[i]) kind = keyOf(G.nodes[i]); }
    return {
      frame, get rate() { return busy ? 45 : 9; }, positions: () => (busy ? P : null), hide: [], changed: () => false,
      intent(i) {
        if (i.type === 'drag') {
          if (i.phase === 'start') { const s = kit.source(i.src), mine = i.verb === 'carry' || i.verb === 'both' && held || held?.src === i.src || i.kind === 'hand' && s && bareFist(kit, s); if (mine) taken.add(i.id); return !!mine; } // a grip belongs to the hole here
          if (!taken.has(i.id)) return false; if (i.phase !== 'move') taken.delete(i.id); return true;
        }
        if (i.type === 'gripped') return true; if (i.type !== 'tap') return false; load(); const s = kit.source(i.src); if (i.kind === 'hand' && s && bareFist(kit, s)) return true; const k = ['node', 'badge'].includes(i.hit?.on) ? indexOf(i.hit.id) : -1;
        if (k < 0) { if (held?.by === 'press' && held.src === i.src && i.hit?.on === 'empty') release(); return true; }
        if (on[k]) { void kit.run({ cmd: 'select.only', args: { nodes: [G.nodes[k].id] } }, { src: i.src }); return true; }
        if (G.nodes[k].kind === 'hub') { kit.refuse('Those nodes are not on your canvas', i); return true; } if (held && held.by === 'press' && held.src === i.src && keyOf(G.nodes[k]) === kind) release(); else call(keyOf(G.nodes[k]), held?.src ?? i.src, held?.by || 'press', i); return true;
      },
      paint(shown) {
        if (G !== S.G) return; if (!held) { if (kind != null && !busy) { const base = shown.halo; shown.halo = Uint8Array.from(G.nodes, (d, i) => (base?.[i] || keyOf(d) === kind && d.kind !== 'hub' && !G.hidden[i] ? 1 : 0)); } return; } // who would come
        shown.dim = Uint8Array.from(G.nodes, (_, i) => (on[i] ? 0 : 1)); shown.halo = new Uint8Array(G.nodes.length); shown.dimCurves = new Uint8Array(G.curves.length).fill(1); shown.haloCurves = Uint8Array.from(G.curves, c => (on[c.a] && on[c.b] ? 1 : 0));
      },
      bar() {
        const n = count(), one = held && S.sel.nodes.size === 1 ? indexOf([...S.sel.nodes][0]) : -1, k = kit.kind(), off = held ? null : 'Call them first';
        return { text: named(n, 30), sub: one >= 0 && on[one] ? `${short(kit.nameOf(G.nodes[one].id), 26)}: ${plural(links[one], 'link')} ${W.at}` : held ? held.by === 'fist' ? k === 'hand' ? 'Open your hand and they fly home' : 'Let the grip go and they fly home' : 'Press beside them and they fly home' : k === 'hand' ? `${WHERE} Make a fist to call them` : k === 'mouse' ? `${WHERE} Click one to call them` : `${WHERE} Squeeze the grip to call them`,
          keys: wall ? [{ id: 'keep', label: '\u00a0Select them\u00a0', icon: 'Check', tip: 'Keep them as the selection. They stay where they are on the wall', off, do: keep }, { id: 'by', label: by_ === 'module' ? '\u00a0By family\u00a0' : '\u00a0By module\u00a0', icon: by_ === 'module' ? 'SelectGroup' : 'FolderOpenOutline', tip: by_ === 'module' ? 'Call what does the same work, from all modules' : 'Call what one part of the source reads', off: hasModules(kit) ? null : 'This source has no modules', do: other }, { id: 'next', label: by_ === 'module' ? '\u00a0Next module\u00a0' : '\u00a0Next family\u00a0', icon: 'ChevronRight', tip: 'The one that comes next by number', off: list.length > 1 ? null : 'There is only one', do: next }] : [{ id: 'keep', label: '\u00a0Keep as a group\u00a0', icon: 'SelectGroup', tip: 'Put them together below the graph. Undo takes it back', off, do: keep }, { id: 'home', label: 'Let go', icon: 'ArrowExpandAll', tip: 'They fly home', off, do: () => release() }, { id: 'next', label: '\u00a0Next kind\u00a0', icon: 'ChevronRight', tip: 'The kind that comes next by number', off: list.length > 1 ? null : 'There is only one kind', do: next }] };
      },
      /** For the tests. */
      state: () => ({ kind, held: held && { src: held.src, by: held.by }, on: called(), out: open, at: C.toArray(), spin, busy, size, wide, there: called().every(i => U[i] === 1) }),
      stop() { for (const m of [ball, halo, lines]) drop(m); },
    };
  },
};
