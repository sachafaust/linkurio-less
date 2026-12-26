// Zip line: the graph as a city to ride through. Every node is a building with the node on its roof, and the height says how many links
// it has on the canvas. The wearer stands on a roof, points at a sign, and glides there. The view is never turned while it moves, and it always
// arrives. City places are in metres with y up from the ground; the graph holds them divided by CITY.
import { lookOf, rgb, ribbons, sign } from './_draw.js';

export const RIDE = { speed: 6, longest: 4, ease: 0.25 }, BLOCK = 6.4; // metres per second, seconds; from one street to the next in metres
const CITY = 4.6, BESIDE = 1.2, SIGNS = 8, DEG = Math.PI / 180, LOW = 2.6, HIGH = 15;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** A building for each shown node: { x, z, h, w } in metres. The picture of the graph seen from above, each node at the free plot next to where it belongs, so no two touch. */
export function cityOf(rest, links, hidden = []) {
  const n = rest.length / 3, x = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n), w = new Float32Array(n), deg = new Int32Array(n), on = [], taken = new Set(); for (const { a, b } of links) { deg[a]++; deg[b]++; } let cx = 0, cy = 0, most = 1;
  for (let i = 0; i < n; i++) if (!hidden[i]) { on.push(i); cx += rest[i * 3]; cy += rest[i * 3 + 1]; most = Math.max(most, deg[i]); } cx /= on.length || 1; cy /= on.length || 1;
  const far = on.map(i => Math.hypot(rest[i * 3] - cx, rest[i * 3 + 1] - cy)).sort((a, b) => a - b), size = far[Math.floor(on.length * 0.9)] || 1, k = Math.sqrt(on.length) * 0.66 / size; let reach = 0;
  for (const i of [...on].sort((a, b) => deg[b] - deg[a] || a - b)) {
    const u = (rest[i * 3] - cx) * k, v = -(rest[i * 3 + 1] - cy) * k, a = Math.round(u), b = Math.round(v); let best = null, least = Infinity;
    for (let r = 0; r <= least + 1 && r < 200; r++) for (let p = -r; p <= r; p++) for (let q = -r; q <= r; q += Math.abs(p) === r ? 1 : Math.max(1, 2 * r)) { const d = Math.hypot(a + p - u, b + q - v); if (d < least && !taken.has(`${a + p},${b + q}`)) { least = d; best = [a + p, b + q]; } }
    taken.add(best.join()); const s = Math.sin(i * 12.9898) * 43758.5453, t = s - Math.floor(s); x[i] = best[0] * BLOCK; z[i] = best[1] * BLOCK; w[i] = 2.9 + t * 0.9; h[i] = LOW + (HIGH - LOW) * Math.log(1 + deg[i]) / Math.log(1 + Math.max(most, 8)) + t * 0.5; reach = Math.max(reach, Math.hypot(x[i], z[i]) + 4);
  }
  return { x, z, h, w, deg, reach };
}
/** How long a ride of d metres takes, and how far one is after t seconds, 0 to 1: a steady speed, eased only at the two ends. */
export function rideTime(d) { return Math.min(RIDE.longest, d / RIDE.speed + RIDE.ease); }
export function rideAt(t, T) { const e = Math.min(RIDE.ease, T / 2), v = 1 / (T - e); t = clamp(t, 0, T); return t < e ? v * t * t / (2 * e) : t > T - e ? 1 - v * (T - t) ** 2 / (2 * e) : v * (t - e / 2); }
/** The height on the way from roof a to roof b, both { x, y, z }: level over the two roofs, so the way goes through no wall of theirs. */
export function climb(a, b, s) { const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, m = Math.min(0.4, 2.7 / d); return a.y + (b.y - a.y) * smooth((s - m) / (1 - 2 * m)); }
/** Where to stand beside a node: the angle from the feet to it. ways: where its links go. heading: where the wearer looks. No link passes the head, and the node is not in front of what comes next. */
export function besideAt(ways, heading) {
  let best = heading + 1, most = -Infinity; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, off = Math.abs(wrap(a - heading)) / DEG, gap = ways.reduce((g, w) => Math.min(g, Math.abs(wrap(w - (a + Math.PI)))), Math.PI) / DEG, score = Math.min(gap, 50) - Math.abs(off - 62) * 0.7 - (off < 42 ? 60 : 0); if (score > most) { most = score; best = a; } } return best;
}

const TOWER_V = `attribute vec3 aColor; attribute float aSeed; varying vec3 vP, vN, vS, vC; varying float vSeed, vD;
void main() { vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vP = position * vS; vN = normal; vC = aColor; vSeed = aSeed; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.); vD = distance(p.xyz, cameraPosition) / length(modelMatrix[0].xyz); gl_Position = projectionMatrix * viewMatrix * p; }`;
const TOWER_F = `uniform vec3 wall_, bg; uniform float day, haze; varying vec3 vP, vN, vS, vC; varying float vSeed, vD; float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec3 wall = wall_ * (haze < 0.5 && day < 0.5 ? 1.9 : 1.), c; if (vSeed < 0.) c = wall * 1.9; else if (vN.y > 0.5) { vec2 e = vS.xz * 0.5 - abs(vP.xz); float d = min(e.x, e.y), w = fwidth(d); c = mix(wall * 1.25, vC, (1. - smoothstep(0.09, 0.09 + w, d)) * 0.9); vec2 g = abs(fract(vP.xz / 0.7) - 0.5); c *= 1. - 0.12 * smoothstep(0.47, 0.5, max(g.x, g.y)); }
  else { float x = abs(vN.x) > 0.5 ? vP.z : vP.x, wide = abs(vN.x) > 0.5 ? vS.z : vS.x, n = floor((wide - 0.5) / 0.68), y = vS.y * 0.5 - vP.y - 0.42; vec2 t = vec2(x / 0.68 + n * 0.5, y / 0.92), id = floor(t), f = fract(t), a = fwidth(t) * 0.75 + 0.01;
    c = wall * (abs(vN.x) > 0.5 ? 0.78 : 1.); float in_ = step(0., t.x) * step(t.x, n) * step(0., y) * step(y, vS.y - 1.1), on = rnd(id + vSeed * 91. + vN.xz * 7.); on = on > 0.34 ? 0.45 + 0.55 * on : 0.07;
    vec2 s = smoothstep(vec2(0.22, 0.24) - a, vec2(0.22, 0.24) + a, f) * (1. - smoothstep(vec2(0.78, 0.74) - a, vec2(0.78, 0.74) + a, f)); float blur = smoothstep(0.35, 1.1, max(a.x, a.y)), win = mix(s.x * s.y * on, 0.16, blur) * in_; c = mix(c, mix(vC, vec3(1.), 0.12), win * mix(0.95, 0.75, day)); float rim = 1. - smoothstep(0.05, 0.05 + fwidth(y), y + 0.42); c = mix(c, vC, rim * 0.8); }
  gl_FragColor = vec4(mix(c, bg, haze * smoothstep(24., 150., vD) * 0.86), 1.); }`;
const GROUND_F = `uniform vec3 ground, grid, bg, tint; uniform float reach, near; varying vec2 q; void main() { float r = length(q), e = near > 0.5 ? 0.98 : 1.7; vec2 g = abs(fract(q / ${BLOCK.toFixed(1)}) - 0.5) * ${BLOCK.toFixed(1)}, w = fwidth(q); vec2 l = (1. - smoothstep(vec2(0.04), 0.04 + w * 1.5, g)) * min(vec2(1.), 0.16 / max(w, 1e-3)); vec3 c = mix(ground, grid, max(l.x, l.y) * 0.8); c += tint * 0.05 * exp(-r / reach); c = mix(c, bg, smoothstep(reach * 0.9, reach * 1.9, r) * (1. - near)); gl_FragColor = vec4(c, (1. - smoothstep(reach * e, reach * e + (near > 0.5 ? 0.6 : reach * 0.4), r)) * mix(1., 0.92, near)); }`;
const EDGE_F = 'uniform vec3 tint; uniform float edge, all; varying vec3 d; void main() { float a = acos(clamp(-normalize(d).z, -1., 1.)); gl_FragColor = vec4(tint, max(all, edge * smoothstep(0.44, 0.78, a))); }'; // from 25 degrees off the middle, dark from 45

export default {
  name: 'zip', label: 'Zip line', icon: 'ArrowExpandAll', line: 'Make the graph as large as a city and ride the links.', loose: true,
  how: { controller: 'Point at a sign and pull the trigger: you glide along the link to that node.', hand: 'Point at a sign and pinch: you glide along the link to that node.', mouse: 'Click a sign to glide along the link to that node.' },
  needs: kit => (kit.S.G.curves.some((c, k) => c.a !== c.b && !kit.S.G.curveHidden[k]) ? null : 'There is no link to ride yet. Expand a node first'),
  start(kit, args) {
    const { THREE, S, rig, pose, head, view, camera } = kit, G = S.G, n = G.nodes.length, V = (x, y, z) => new THREE.Vector3(x, y, z), v = V(), w = V(), u = V(), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), UP = V(0, 1, 0), C = lookOf(kit), accent = rgb(C.accent), pale = rgb(C.link);
    const links = G.curves.map((c, k) => ({ ...c, k })).filter(c => c.a !== c.b && !G.curveHidden[c.k]), city = cityOf(S.rest, links, G.hidden), near = G.nodes.map(() => new Map()); for (const c of links) for (const [a, b, out] of [[c.a, c.b, true], [c.b, c.a, false]]) { const e = near[a].get(b); if (e) e.ks.push(c.k); else near[a].set(b, { type: c.type, out, ks: [c.k] }); }
    const eye = clamp(head.pos.y, 1.05, 1.85), disc = Math.max(0.62, eye - 0.38), places = new Float32Array(n * 3), top = i => city.h[i] + disc; for (let i = 0; i < n; i++) places.set([city.x[i] / CITY, top(i) / CITY, city.z[i] / CITY], i * 3); // the node stands a little under the eyes
    const world = new THREE.Group(); world.scale.setScalar(1 / CITY); kit.graph.add(world); const mat = (vs, fs, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, x]) => [k, { value: Array.isArray(x) ? V(...x) : x }])), toneMapped: false, ...more });

    /** From the rim of one node to the middle of the other. */
    const wire = (i, j) => { const dx = city.x[j] - city.x[i], dy = top(j) - top(i), dz = city.z[j] - city.z[i], r = 0.27 / (Math.hypot(dx, dy, dz) || 1); return [city.x[i] + dx * r, top(i) + dy * r, city.z[i] + dz * r, city.x[j], top(j), city.z[j]]; };
    const box = new THREE.BoxGeometry(1, 1, 1), towers = new THREE.InstancedMesh(box, mat(TOWER_V, TOWER_F, { wall_: rgb(C.wall), haze: 1, bg: rgb(C.bg), day: kit.theme === 'light' ? 1 : 0 }), n * 2), tone = new Float32Array(n * 6), seed = new Float32Array(n * 2); G.nodes.forEach((d, i) => { tone.set(rgb(kit.style.node(d).color), i * 3); seed[i] = (i * 0.618) % 1; seed[n + i] = -1; });
    box.setAttribute('aColor', new THREE.InstancedBufferAttribute(tone, 3)); box.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1)); towers.frustumCulled = false; towers.raycast = () => {}; world.add(towers);
    const build = (i, h = city.h[i], post = disc) => { const s = G.hidden[i] ? 0 : 1; towers.setMatrixAt(i, m4.compose(v.set(city.x[i], h / 2, city.z[i]), q0, w.set(city.w[i] * s, h * s, city.w[i] * s))); towers.setMatrixAt(n + i, m4.compose(v.set(city.x[i], h + post / 2, city.z[i]), q0, w.set(0.07 * s, post * s, 0.07 * s))); towers.instanceMatrix.needsUpdate = true; }; for (let i = 0; i < n; i++) build(i);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(city.reach * 2.1, 64).rotateX(-Math.PI / 2), mat('varying vec2 q; void main() { q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', GROUND_F, { ground: rgb(C.ground), grid: rgb(C.grid), bg: rgb(C.bg), tint: accent, near: 0, reach: city.reach }, { transparent: true, depthWrite: false })); ground.renderOrder = -3; ground.raycast = () => {}; world.add(ground);
    const street = ribbons(kit, links.length, { flat: true, order: -2, least: 0 }); street.far = 90; world.add(street.mesh); const glow = i => { const many = links.length > 400; street.clear(); for (const c of links) { const mine = c.a === i || c.b === i; street.add(city.x[c.a], 0.05, city.z[c.a], city.x[c.b], 0.05, city.z[c.b], accent, mine ? 0.5 : many ? 0.1 : 0.2, mine ? 0.7 : 0.5); } street.done(); };
    const cables = ribbons(kit, Math.max(...near.map(m => m.size), 1), { order: 1, least: 0.0008 }); world.add(cables.mesh); /** The links of this stop, thin: up close those of view.js would be as thick as an arm. */ const hang = i => { cables.clear(); for (const j of near[i].keys()) cables.add(...wire(i, j), pale, 0.6, 0.0036); cables.done(); };
    const wires = ribbons(kit, 96, { depth: false, order: 5, least: 0.0011 }); world.add(wires.mesh); const signs = Array.from({ length: SIGNS }, () => ({ s: sign(kit, { high: 3.9 }), to: -1, at: V() })); for (const x of signs) kit.scene.add(x.s.mesh);
    const edge = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 16), mat('varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', EDGE_F, { tint: rgb(kit.theme === 'dark' ? '#07090b' : '#1b2024'), edge: 0, all: 0 }, { transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide })); edge.renderOrder = 8; edge.frustumCulled = false; edge.visible = false; edge.raycast = () => {}; kit.scene.add(edge);

    let here = -1, stand = null, yaw = 0, above = false, ride = null, fade = null, grip = null, aimAt = -1, masks = null, gaze = 0, shown = '', where = '', queue = []; const trail = [], aims = new Map(), low = [], farWas = camera.far; camera.far = Math.max(200, city.reach * 3.2); camera.updateProjectionMatrix(); view.labelBudget(0);
    const headIn = () => rig.worldToLocal(u.copy(head.pos)), looks = () => { v.set(0, 0, -1).applyQuaternion(head.q); return Math.atan2(v.x, -v.z) + rig.rotation.y; }; // angles: 0 is ahead of the rig, to the right is more
    const inCity = a => a + yaw, wayTo = (i, from) => Math.atan2(city.x[i] - from.x, -(city.z[i] - from.z)); // turning the city by yaw takes what is at the angle a in it to a - yaw
    /** Puts this place of a roof under the feet. */
    function put(p) { pose.scale = CITY; pose.yaw = yaw; pose.pitch = pose.roll = pose.spin = 0; pose.to = null; const h = headIn(); pose.pos.set(h.x, -rig.position.y, h.z).sub(v.set(p.x, p.y, p.z).applyAxisAngle(UP, yaw)); sync(); }
    const stood = V(), sync = () => { const g = kit.graph; stood.copy(pose.pos); g.position.copy(pose.pos); g.rotation.set(pose.pitch, pose.yaw, 0, 'ZXY'); g.scale.setScalar(pose.scale); g.updateMatrixWorld(true); }; // signs are placed in the same frame
    const spot = (i, heading) => { const a = besideAt([...near[i].keys()].map(j => wayTo(j, { x: city.x[i], z: city.z[i] })), heading), d = Math.min(BESIDE, city.w[i] / 2 - 0.12); return V(city.x[i] - Math.sin(a) * BESIDE * (d / BESIDE), city.h[i], city.z[i] + Math.cos(a) * d); };
    /** Seen from above, like a model on a table. */
    function table() { const k = 0.6 / city.reach; pose.scale = CITY * k; pose.yaw = -looks(); pose.pitch = 0.72; pose.roll = pose.spin = 0; pose.to = null; const h = headIn(), a = looks(); pose.pos.set(h.x + Math.sin(a) * 1.05, h.y, h.z - Math.cos(a) * 1.05); sync(); }

    function paint() { // new masks, once for each stop and each change of what is pointed at
      const M = masks = { halo: null, haloCurves: null, dimCurves: null, selCurves: null, hidden: null, curveHidden: null }, off = ride?.off, mine = near[here]; ground.scale.setScalar(above ? 0.5 : 1); ground.material.uniforms.near.value = above ? 1 : 0; towers.material.uniforms.haze.value = above ? 0 : 1; cables.mesh.visible = !above; if (above) { M.dimCurves = Uint8Array.from(G.curves, c => (c.a === here || c.b === here ? 0 : 1)); kit.repaint(); return; } M.halo = new Uint8Array(n); M.haloCurves = new Uint8Array(G.curves.length); M.dimCurves = new Uint8Array(G.curves.length).fill(1); M.curveHidden = Uint8Array.from(G.curveHidden); const to = ride?.to ?? aimAt;
      for (const [j, e] of mine) { M.halo[j] = 1; for (const k of e.ks) { M.haloCurves[k] = 1; M.dimCurves[k] = 0; if (j !== to || !ride) M.curveHidden[k] = 1; } } if (ride) { M.selCurves = new Uint8Array(G.curves.length); for (const k of mine.get(to)?.ks || []) M.selCurves[k] = 1; } if (off?.length) { M.hidden = Uint8Array.from(G.hidden); for (const i of off) M.hidden[i] = 1; } kit.repaint();
    }
    /** The signs of the neighbors nearest to where the wearer looks. They stand over their nodes, and move up when they would cover each other. */
    function choose(force = false) {
      if (above || ride || here < 0) { for (const x of signs) { x.to = -1; x.s.mesh.visible = false; } shown = ''; wires.clear(); if (above) wires.add(city.x[here], top(here), city.z[here], city.x[here], top(here) + 22, city.z[here], accent, 0.9, 0.16); wires.done(); return; }
      gaze = looks(); const h = headIn().clone(), ranked = [...near[here].keys()].map(j => { kit.graph.localToWorld(w.set(places[j * 3], places[j * 3 + 1], places[j * 3 + 2])); rig.worldToLocal(w).sub(h); const d = w.length(); return { j, d, az: Math.atan2(w.x, -w.z) / DEG, el: Math.asin(w.y / d) / DEG }; }).sort((a, b) => Math.abs(wrap(a.az * DEG - gaze)) - Math.abs(wrap(b.az * DEG - gaze))), all = []; for (const a of ranked) { if (all.length >= SIGNS) break; if (all.filter(b => Math.abs(wrap((a.az - b.az) * DEG)) < 16 * DEG).length < 3) all.push(a); } const key = all.map(a => a.j).sort().join(); const side = !ranked.length ? '' : Math.abs(wrap(ranked[0].az * DEG - gaze)) < 40 * DEG ? '' : Math.abs(wrap(ranked[0].az * DEG - gaze)) > 125 * DEG ? 'behind you' : wrap(ranked[0].az * DEG - gaze) < 0 ? 'to your left' : 'to your right'; if (side !== where) { where = side; kit.touch(); } if (key === shown && !force) return; shown = key;
      const free = signs.filter(x => !all.some(a => a.j === x.to)); for (const a of all) { let x = signs.find(q => q.to === a.j); if (!x) { x = free.pop(); x.to = a.j; x.s.mesh.visible = false; queue.push(x); } a.x = x; } for (const x of free) { x.to = -1; x.s.mesh.visible = false; }
      const put_ = [], half = 9.8, high = 4.3; for (const a of all.sort((p, q) => p.el - q.el || p.j - q.j)) { let el = clamp(a.el + 3.4, Math.abs(a.az) < 42 ? -6.5 : -14, 40); for (let again = true; again;) { again = false; for (const b of put_) if (Math.abs(wrap((a.az - b.az) * DEG)) / DEG < half * 2 && Math.abs(el - b.up) < high - 0.01) { el = b.up + high; again = true; } } a.up = el; put_.push(a); }
      wires.clear(); for (const a of all) {
        const e = a.up * DEG, z = a.az * DEG, r = clamp(a.d, 2.4, 7); a.x.at.set(Math.sin(z) * Math.cos(e), Math.sin(e), -Math.cos(z) * Math.cos(e)).multiplyScalar(r).add(h); rig.localToWorld(a.x.at); const on = a.j === aimAt, B = v.set(city.x[a.j], top(a.j), city.z[a.j]); wires.add(...wire(here, a.j), on ? accent : pale, on ? 1 : 0.55, on ? 0.008 : 0.005);
        if (a.up - a.el > 4) { world.worldToLocal(w.copy(a.x.at)); wires.add(w.x, w.y, w.z, B.x, B.y, B.z, pale, 0.3, 0.004); } } wires.done();
    }
    const nameAt = i => kit.nameOf(G.nodes[i].id) || 'this node', words = x => { const e = near[here].get(x.to), d = G.nodes[x.to], more = e.ks.length > 1 ? ` +${e.ks.length - 1}` : ''; x.s.set({ title: nameAt(x.to), sub: `${e.out ? '→' : '←'} ${e.type}${more}`, more: `${e.out ? '→' : '←'} ${e.type}${more}`, color: kit.style.node(d).color }); };

    function arrive(i, heading) { here = i; aims.clear(); aimAt = -1; glow(i); hang(i); paint(); shown = ''; choose(true); kit.touch(); if (heading !== undefined) gaze = heading; }
    /** Behind a dark moment: a new place without a way there. */
    function jump(f) { if (fade && !fade.done) fade.f(); fade = { t: 0, f, done: false }; }
    function go(to, back = false) {
      if (ride || fade || to < 0 || to === here) return false; if (!back) trail.push(here); if (trail.length > 60) trail.shift(); const from = stand.clone(), dir = wayTo(to, from), end = spot(to, dir); if (above || kit.prefs.reduceMotion) { jump(() => { above = false; stand = end; here = to; yaw += behind(); put(stand); arrive(to); }); kit.cue('whoosh'); return true; }
      const d = Math.hypot(end.x - from.x, climb(from, end, 1) - from.y, end.z - from.z), off = []; for (let j = 0; j < n; j++) { // what stands in the way steps down for the ride
        if (G.hidden[j]) continue; const dx = end.x - from.x, dz = end.z - from.z, l = dx * dx + dz * dz || 1, s = clamp(((city.x[j] - from.x) * dx + (city.z[j] - from.z) * dz) / l, 0, 1), gap = Math.hypot(from.x + dx * s - city.x[j], from.z + dz * s - city.z[j]); let feet = Infinity; for (const t of [s - 0.12, s, s + 0.12]) feet = Math.min(feet, climb(from, end, clamp(t, 0, 1)));
        if (j === here) { if (gap < 0.75) off.push(j); } else if (j !== to && gap < city.w[j] * 0.71 + 0.5 && city.h[j] + disc + 0.5 > feet - 0.3) { off.push(j); low.push(j); build(j, Math.max(0.4, Math.min(city.h[j], feet - 1.2)), 0); } }
      ride = { from, end, to, t: 0, T: rideTime(d), off }; aimAt = -1; choose(); paint(); wires.add(...wire(here, to), accent, 1, 0.008); wires.done(); kit.cue('whoosh'); kit.touch(); return true;
    }
    function land() { const { to, end } = ride; stand = end; ride = null; for (const j of low) build(j); low.length = 0; put(stand); arrive(to); kit.cue('hop'); face(); }
    /** At the edge of the city every link can be behind the wearer. Then the city is turned round in a dark moment, never in sight. */
    const behind = () => { const off = [...near[here].keys()].map(j => wrap(wayTo(j, stand) - yaw - looks())).sort((a, b) => Math.abs(a) - Math.abs(b))[0] || 0; return Math.abs(off) < 70 * DEG ? 0 : off; };
    function face() { const off = behind(); if (!off) return; jump(() => { yaw += off; put(stand); arrive(here); }); }

    /** Which neighbor each ray means: its sign, or the node itself, in a wide cone. The one that is meant already keeps a little longer. */
    function point(now) {
      let best = -1, least = Infinity; const mine = near[here]; for (const s of kit.sources()) {
        const had = aims.get(s.id) || { j: -1, at: 0 }; aims.set(s.id, had); if (!s.tracked || s.hit?.on === 'panel') { had.now = -1; continue; } let j = -1, low_ = 1; v.fromArray(s.ray.d); const o = u.fromArray(s.ray.o), cone = grip?.src === s.id ? 16 : s.kind === 'hand' ? 5 : 3.5;
        for (const [k] of mine) { kit.worldOf(k, w).sub(o); const a = w.angleTo(v) / DEG / (cone * (k === had.j ? 1.4 : 1)); if (a < low_) { low_ = a; j = k; } }
        for (const x of signs) if (x.to >= 0 && x.s.mesh.visible) { w.copy(x.at).sub(o).normalize(); const a = Math.asin(clamp(v.y, -1, 1)) - Math.asin(clamp(w.y, -1, 1)), b = wrap(Math.atan2(v.x, -v.z) - Math.atan2(w.x, -w.z)), k = Math.max(Math.abs(a) / DEG / (x.s.high / 2 + 0.6), Math.abs(b) / DEG / (x.s.wide / 2 + 0.8)) * 0.6; if (k < 0.6 && k < low_) { low_ = k; j = x.to; } }
        had.now = j; if (j >= 0) { had.j = j; had.at = now; } if (j >= 0 && low_ < least) { least = low_; best = j; }
      }
      if (grip?.lean >= 0) best = grip.lean; if (best !== aimAt) { aimAt = best; for (const x of signs) x.s.hot(x.to === best && best >= 0); if (best >= 0) kit.cue('target'); paint(); choose(true); }
    }
    const meant = src => { const a = aims.get(src); return a && a.j >= 0 && performance.now() - a.at < 350 ? a.j : -1; };
    /** The trigger is held and the hand leans somewhere: the link that goes that way. */
    function lean(i) { const p = w.fromArray(i.kind === 'hand' ? i.reach : kit.source(i.src)?.grip?.p || i.ray.o); if (!grip.from) { grip.from = p.clone(); return; } const d = p.sub(grip.from); if (Math.hypot(d.x, d.z) < 0.09) return; const a = Math.atan2(d.x, -d.z) + rig.rotation.y + yaw; let best = -1, most = 40 * DEG; for (const [j] of near[here]) { const o = Math.abs(wrap(wayTo(j, stand) - a)); if (o < most) { most = o; best = j; } } if (best >= 0) { grip.lean = best; const g = grip; grip = null; if (!go(best)) grip = g; } }

    const busiest = () => { let b = -1; for (let i = 0; i < n; i++) if (!G.hidden[i] && (b < 0 || city.deg[i] > city.deg[b])) b = i; return b; }, chosen = [args?.at, ...S.sel.nodes].map(id => G.index.get(id)).find(i => i !== undefined && city.deg[i] > 0);
    jump(() => { // it begins in the dark too, or the graph would fly through the wearer
      const i = chosen ?? busiest(), ways = [...near[i].keys()].map(j => wayTo(j, { x: city.x[i], z: city.z[i] })), front = ways.reduce((b, a) => { const c = ways.filter(x => Math.abs(wrap(x - a)) < 0.7).length; return c > b.c ? { a, c } : b; }, { a: 0, c: 0 }).a; // most of its links go this way: that is ahead
      yaw = front - looks(); stand = spot(i, front); S.pos.set(places); S.moving = false; view.setPositions(S.pos); world.visible = true; put(stand); arrive(i);
    }); world.visible = false; fade.t = kit.prefs.reduceMotion ? 1 : 0;

    return {
      clear: true, captions: 0, again: () => ({ at: G.nodes[ride?.to ?? here]?.id }), hide: [edge], get here() { return here; }, get riding() { return !!ride; }, get above() { return above; }, get aim() { return aimAt; }, get signs() { return signs.filter(x => x.to >= 0 && x.s.mesh.visible).map(x => ({ to: x.to, at: x.at.toArray() })); }, city, get stand() { return stand; }, near: i => [...near[i].keys()],
      positions: () => (world.visible ? places : null),
      paint(o) { if (!masks) return; Object.assign(o, { selNodes: null, dim: null, halo: masks.halo, haloCurves: masks.haloCurves, dimCurves: masks.dimCurves, selCurves: masks.selCurves, badge: null, pinned: null }); if (masks.curveHidden) o.curveHidden = masks.curveHidden; if (masks.hidden) o.hidden = masks.hidden; if (above) { if (o.hover.node < 0) o.hover.node = here; } else if (ride) o.hover.node = -1; else if (aimAt >= 0) o.hover.node = signs.some(x => x.to === aimAt) ? -1 : aimAt; /* a neighbor without a sign says its name under itself */ o.hover.curve = -1; },
      frame(dt, now) {
        if (!ride && here >= 0 && (pose.to || kit.flat() && !pose.pos.equals(stood))) { if (above) table(); else put(stand); } // Fit, Locate and the arrow keys place a graph, not a city
        const U = edge.material.uniforms; edge.position.copy(head.pos); edge.quaternion.copy(head.q);
        if (fade) { fade.t += dt; if (!fade.done && fade.t > 0.17 + dt) { fade.done = true; fade.f(); } const t = fade.t; U.all.value = fade.done ? 1 - smooth((t - 0.22) / 0.33) : smooth(t / 0.15); if (t > 0.6) { fade = null; U.all.value = 0; kit.touch(); } }
        if (ride) { ride.t += dt; const s = rideAt(ride.t, ride.T), a = ride.from, b = ride.end; if (ride.t >= ride.T) land(); else put({ x: a.x + (b.x - a.x) * s, y: climb(a, b, s), z: a.z + (b.z - a.z) * s }); }
        U.edge.value = clamp(U.edge.value + (ride ? dt / 0.15 : -dt / 0.3), 0, 0.94); edge.visible = U.edge.value > 0 || U.all.value > 0; if (here < 0) return;
        if (!ride && !fade?.t && !above) { point(now); if (Math.abs(wrap(looks() - gaze)) > 16 * DEG) choose(); } else if (!ride && !above && fade?.done) point(now);
        const x = queue.shift(); if (x && x.to >= 0) { words(x); x.s.mesh.visible = !ride && !above; } for (const q of signs) if (q.to >= 0 && q.s.mesh.visible) q.s.stand(q.at, head.pos, q.to === aimAt ? 1.12 : 1); // one sign is painted in a frame
      },
      intent(i) {
        if (i.type === 'tap') { if (ride || fade || here < 0) return true; const j = above ? (i.hit.on === 'node' ? G.index.get(i.hit.id) ?? -1 : -1) : meant(i.src); if (j >= 0) go(j); else if (above) kit.refuse('Point at a node to go to its roof', i); else kit.refuse(i.hit.on === 'node' && i.hit.id !== G.nodes[here].id ? `No link goes from here to ${kit.nameOf(i.hit.id)}` : 'Point at one of the signs', i); return true; }
        if (i.type === 'stick') { if (i.phase === 'start' && Math.abs(i.x) > Math.abs(i.y) && !ride && !fade && here >= 0) { if (above) return true; yaw += Math.sign(i.x) * Math.PI / 6; { put(stand); choose(true); } } return true; } // a step, not a glide: a view that turns by itself makes one sick
        if (i.type !== 'drag') return i.type === 'step';
        if (i.phase === 'start') { grip = { src: i.src, lean: -1, from: null }; lean(i); return true; } if (grip?.src !== i.src) return true; if (i.phase === 'move') { if (!ride && !fade && !above && i.kind !== 'mouse') lean(i); return true; }
        grip = null; if (i.phase === 'end' && !ride && !fade && !above) { const j = meant(i.src); if (j >= 0) go(j); } return true;
      },
      wheel: () => true,
      bar() {
        const i = ride?.to ?? here, d = city.deg[i] || 0; return { text: i < 0 ? 'Building the city' : ride ? `To ${nameAt(i)}` : nameAt(i), sub: i < 0 ? '' : above ? 'Point at a node to land there' : `${d} link${d === 1 ? '' : 's'} on your canvas${!ride && where ? `, ${where}` : ''}`,
          keys: [{ id: 'back', label: 'Back', icon: 'ArrowLeft', tip: 'Ride back to the stop before', off: trail.length ? null : 'This is the first stop', do: () => { if (!ride && !fade && trail.length) { const to = trail.at(-1); if (go(to, true)) trail.pop(); } } }, above ? { id: 'down', label: 'Down', icon: 'ArrowExpandAll', tip: 'Back to the roof you stood on', do: () => { jump(() => { above = false; put(stand); arrive(here); }); } } : { id: 'above', label: 'From above', icon: 'MapOutline', tip: 'See the city like a model on a table', do: () => { if (!ride && here >= 0) jump(() => { above = true; table(); paint(); choose(); kit.touch(); }); } }] };
      },
      changed: () => false,
      stop(why) {
        camera.far = farWas; camera.updateProjectionMatrix(); for (const x of [towers, ground, edge]) { x.removeFromParent(); x.geometry.dispose(); x.material.dispose(); } towers.dispose(); street.dispose(); wires.dispose(); cables.dispose(); for (const x of signs) x.s.dispose(); world.removeFromParent(); view.labelBudget(kit.captions());
        if (S.rest.length === S.pos.length) S.pos.set(S.rest); view.setPositions(S.pos); pose.yaw = pose.pitch = pose.roll = 0; pose.scale = 0.3; pose.pos.set(0, 0, -1.8); if (why === 'exit') pose.scale = 1; // the graph comes back from in front, not out of the city
      },
    };
  },
};
