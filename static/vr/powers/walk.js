// Ghost walk: a figure of light walks from node to node in the order of time and leaves footprints. A closed hand that turns its wrist
// winds the time. The times come from links and nodes that carry one. A canvas without them gets a made-up night, and is told so.
import { nearOf, route } from '../powers.js';
import { drop, effect, glow, short, strips } from './_fx.js';
import { causeOf, isCompute, isData, isFinding, isHolder, isIdentity, isKey, USED } from './_facts.js';
import { actors, createWords, gone, plural, SAMPLE, seeded, timeIn } from './_figures.js';
import { createTwist, holds, pressed } from './_hands.js';
import { createSettle, putAway } from './_scenery.js';

export const LEG = 1.7, STAND = 0.38; // seconds from one stop to the next, and the part of it that the figure stands still
const PRINTS = 400, CORAL = '#ff7d70', AMBER = '#ffb04d', TEAL = '#2dd4bf', MIN = 60000, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);

// ---------- what somebody did: pure ------------------------------------------------------------
const LAST = ['last_used', 'last_used_at', 'last_login', 'last_login_at', 'last_accessed'], FIRST = ['first_seen_in_time_window', 'first_used'];
export const DID = { ASSUMED_ROLE: 'takes a role', ASSUMED_ROLE_WITH_SAML: 'signs in to a role', ASSUMED_ROLE_WITH_WEB_IDENTITY: 'signs in to a role', SSH_LOGIN_TO: 'logs in by SSH' };
/** An hour at which few people work. In UTC: the data does not say where somebody sits. */
export const oddHour = t => { const h = new Date(t).getUTCHours(); return h < 5 || h >= 23; };
/** Real moments by who acted: Map(index -> [{ t, to, verb, odd }]), in the order of time, only those with two moments or more. */
export function walksOf(G) {
  const all = new Map(), put = (who, e) => { if (gone(G, who) || gone(G, e.to)) return; const l = all.get(who) || all.set(who, []).get(who); if (!l.some(o => o.t === e.t && o.to === e.to)) l.push(e); }, where = id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id));
  const links = G.doc?.raw ? [...G.doc.raw.values()].map(e => ({ a: where(e.source), b: where(e.target), type: e.type, props: e.props })) : G.curves; const tied = new Map();
  for (const e of links) {
    if (e.a === undefined || e.b === undefined) continue; const f = timeIn(e.props, FIRST), l = timeIn(e.props, LAST), verb = DID[e.type] || 'uses this', once = Number(e.props?.times_used) === 1;
    if (f !== null || l !== null) { const a = f ?? l; put(e.a, { t: a, to: e.b, verb, odd: once ? 'only time seen' : oddHour(a) ? 'odd hour' : null }); if (l !== null && l !== a) put(e.a, { t: l, to: e.b, verb: `${verb} again`, odd: oddHour(l) ? 'odd hour' : null }); }
    if (isIdentity(G.nodes[e.a]) && isKey(G.nodes[e.b])) tied.set(`${e.a} ${e.b}`, [e.a, e.b]);
  }
  for (const [a, b] of tied.values()) { const t = timeIn(G.nodes[b].props, USED); if (t !== null) put(a, { t, to: b, verb: 'last use of a key', odd: oddHour(t) ? 'odd hour' : null }); }
  G.nodes.forEach((n, i) => { if (!isIdentity(n)) return; const t = timeIn(n.props, USED); if (t !== null) put(i, { t, to: i, verb: 'last seen active', odd: oddHour(t) ? 'odd hour' : null }); });
  for (const [who, l] of all) { l.sort((a, b) => a.t - b.t); if (new Set(l.map(e => e.t)).size < 2) all.delete(who); } return all;
}
const worth = n => (isFinding(n) ? -2 : isData(n) ? 4 : isKey(n) ? 3.4 : isCompute(n) ? 3 : isIdentity(n) ? 2.6 : isHolder(n) ? -1 : 0.5);
const verbOf = (n, k) => (!k ? (isIdentity(n) ? 'signs in' : 'starts here') : isHolder(n) ? 'opens the account' : isIdentity(n) ? (/Role/.test(n.category) ? 'takes a role' : 'acts as somebody else') : isKey(n) ? 'reads a secret' : isData(n) ? 'reads data' : isCompute(n) ? 'runs code' : 'looks around');
/** A way over real links that a made-up night can take: indexes of nodes, the start first. It looks for data, keys and machines, and for steps that can be told apart. */
export function wayFrom(G, near, P, start, long = 6) {
  const far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); let beam = [{ way: [start], score: 0 }], best = beam[0];
  for (let h = 1; h < long && beam.length; h++) {
    const next = []; for (const b of beam) { const from = b.way.at(-1), seen = new Set(); for (const { to } of near[from]) { if (seen.has(to) || b.way.includes(to) || G.nodes[to].kind !== 'node') continue; seen.add(to); const n = G.nodes[to], d = far(from, to), s = b.score + worth(n) + (b.way.some(i => G.nodes[i].category === n.category) ? -1.2 : 0.8) + Math.min(1, d / 0.3) - Math.max(0, d - 0.9) + 0.6; next.push({ way: [...b.way, to], score: s }); } }
    beam = next.sort((a, b) => b.score - a.score).slice(0, 40); if (beam.length) best = beam.find(b => near[b.way.at(-1)].some(({ to }) => !b.way.includes(to) && G.nodes[to].kind === 'node' && !isFinding(G.nodes[to]))) || beam[0]; // a longer way is a better story, and one that could go on is better still
  } return best.way;
}
/** A made-up night on real nodes: [{ t, to, verb, odd }]. */
export function sampleWalk(G, near, P, start) {
  const way = wayFrom(G, near, P, start), r = seeded(G.nodes[start].id); let t = Date.UTC(2024, 0, 15, 2, 10 + Math.floor(r() * 8)); const out = way.map((to, k) => { if (k) t += (3 + Math.floor(r() * 7)) * MIN; return { t, to, verb: verbOf(G.nodes[to], k), odd: k ? null : 'odd hour' }; });
  const last = out.findLast((e, k) => k && isData(G.nodes[e.to])) || (out.length > 2 ? out.at(-1) : null); if (last) last.odd = 'first time'; return out;
}
const two = n => String(n).padStart(2, '0');
/** The hour, with the day when the walk takes longer than one. */
export function clockText(t, long) { const d = new Date(t), h = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; return long ? `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} ${h}` : h; }
export function lastsText(ms) { const m = Math.round(ms / MIN); return m < 120 ? plural(Math.max(1, m), 'minute') : m < 2880 ? plural(Math.round(m / 60), 'hour') : plural(Math.round(m / 1440), 'day'); }

// ---------- the figure and its prints ------------------------------------------------------------
const GHOST_VS = 'uniform float uT; varying vec3 vN, vV; varying float vY; void main() { vec3 p = position; float low = 1. - smoothstep(0., 0.45, p.y), a = atan(p.z, p.x); p.xz *= 1. + 0.13 * low * sin(a * 6. + uT * 2.4); p.y += 0.035 * low * sin(a * 3. - uT * 1.7); p.x += 0.02 * sin(uT * 1.3 + p.y * 3.) * p.y; vec4 w = modelMatrix * vec4(p, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vY = position.y; gl_Position = projectionMatrix * viewMatrix * w; }';
const GHOST_FS = 'uniform vec3 uC; uniform float uK, uDark; varying vec3 vN, vV; varying float vY; void main() { float rim = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6), a = (0.30 + 0.7 * rim) * smoothstep(-0.02, 0.3, vY) * uK; vec3 c = mix(uC, mix(uC * 0.45, vec3(1.), uDark), 0.25 + 0.6 * rim); gl_FragColor = vec4(c * a, a * mix(1., 0.8, uDark)); }';
const AURA_VS = 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', AURA_FS = 'uniform vec3 uC; uniform float uK; varying vec2 vQ; void main() { float a = pow(max(0., 1. - length(vQ)), 2.) * 0.42 * uK; gl_FragColor = vec4(uC * a, a * 0.6); }';
const PRINT_VS = `uniform vec3 uHead; uniform float uP, uSize; attribute vec4 aAt; attribute vec4 aWay; varying vec2 vQ; varying float vA; varying float vOdd;
void main() { vec3 a = (modelMatrix * vec4(aAt.xyz, 1.)).xyz, f = normalize(uHead - a), d = normalize(mat3(modelMatrix) * aWay.xyz), s = normalize(cross(d, f)); d = normalize(cross(f, s)); float side = sign(aWay.w), S = distance(a, uHead) * uSize; float age = uP - aAt.w; vOdd = abs(aWay.w) - 1.; vQ = vec2(position.x * side, position.y); vA = age < 0. ? 0. : 0.55 + 0.45 * exp(-age * 2.);
  gl_Position = projectionMatrix * viewMatrix * vec4(a + (s * (position.x * 0.62 + side * 0.72) + d * position.y) * S + f * S * 1.5, 1.); if (age < 0.) gl_Position = vec4(2., 2., 2., 1.); }`;
const PRINT_FS = 'uniform vec3 uC, uO; varying vec2 vQ; varying float vA, vOdd; void main() { float sole = length((vQ - vec2(0., 0.32)) / vec2(0.62, 0.62)), heel = length((vQ - vec2(0.06, -0.62)) / vec2(0.42, 0.34)), d = min(sole, heel), w = fwidth(d); float a = (1. - smoothstep(1. - w, 1. + w, d)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(mix(uC, uO, vOdd) * a, a); }';
function createGhost(kit, room) {
  const { THREE, graph } = kit, dark = kit.theme !== 'light', C = new THREE.Vector3(...rgb(dark ? CORAL : '#d8432f')), pts = [[0.33, 0], [0.3, 0.16], [0.27, 0.36], [0.24, 0.52], [0.18, 0.62], [0.085, 0.675], [0.07, 0.7]]; for (let k = 1; k < 10; k++) { const a = -Math.PI / 2 + 0.45 + (Math.PI - 0.45) * k / 9; pts.push([Math.max(0.0005, Math.cos(a) * 0.15), 0.85 + Math.sin(a) * 0.15]); }
  const u = { uT: { value: 0 }, uK: { value: 1 }, uC: { value: C }, uDark: { value: dark ? 1 : 0 } }, body = effect(THREE, graph, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 36), new THREE.ShaderMaterial({ uniforms: u, vertexShader: GHOST_VS, fragmentShader: GHOST_FS, side: THREE.DoubleSide, depthTest: false, ...glow(THREE) }), 5);
  const aura = effect(THREE, graph, new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, vertexShader: AURA_VS, fragmentShader: AURA_FS, depthTest: false, ...glow(THREE) }), 0.6);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4), W = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4); g.setAttribute('aAt', A); g.setAttribute('aWay', W); g.instanceCount = 0;
  const uP = { value: 0 }, prints = effect(THREE, graph, g, new THREE.ShaderMaterial({ uniforms: { uHead: { value: kit.head.pos }, uP, uSize: { value: 0.0085 }, uC: { value: C }, uO: { value: new THREE.Vector3(...rgb(dark ? AMBER : '#b86a00')) } }, vertexShader: PRINT_VS, fragmentShader: PRINT_FS, side: THREE.DoubleSide, depthTest: false, ...glow(THREE) }), 4.5);
  const v = new THREE.Vector3();
  return { body, aura, prints, u, /** Prints along each leg: left, right, left. */
    lay(legs, steps) {
      let n = 0; const gap = room.gap(); legs.forEach((leg, k) => { if (!leg) return; const L = leg.long, m = Math.max(2, Math.round((L - leg.r0 - leg.r1) / gap)); for (let j = 0; j < m && n < PRINTS; j++) { const f = (leg.r0 + (L - leg.r0 - leg.r1) * (j + 0.5) / m) / L; leg.at(f, v); A.setXYZW(n, v.x, v.y, v.z, k - 1 + STAND + (1 - STAND) * f * 0.98); W.setXYZW(n, leg.dir.x, leg.dir.y, leg.dir.z, (j % 2 ? 1 : -1) * (steps[k].odd ? 2 : 1)); n++; } }); g.instanceCount = n; A.needsUpdate = W.needsUpdate = true; },
    set p(x) { uP.value = x; }, get count() { return g.instanceCount; }, dispose() { for (const m of [body, aura, prints]) drop(m); } };
}

export default {
  name: 'walk', label: 'Ghost walk', icon: 'SkillWalk', line: 'What did this identity really do?', rooms: ['graph'], sample: 'Made-up sample until activity logs are loaded',
  how: { controller: 'Watch it walk. Hold the grip and turn your wrist to wind the time', hand: 'Watch it walk. Make a fist and turn your wrist to wind the time', mouse: 'Watch it walk. Drag the line of time, or press Step' },
  needs(kit) { const G = kit.S.G; return G.curves.some((c, k) => c.a !== c.b && !G.curveHidden[k]) ? null : 'There are no links on your canvas that anybody could walk along'; },
  start(kit) {
    const { THREE, S, pose } = kit, V = () => new THREE.Vector3(), words = createWords(kit), face = words.face, v = V(), a = V(), b = V(), feet = V(), m = new THREE.Matrix4(), twist = createTwist(kit), still = () => kit.prefs.reduceMotion, dark = kit.theme !== 'light';
    let G = S.G; const linked = () => nearOf(G, { has: k => !!G.curveGrey?.[k] || gone(G, G.curves[k].a) || gone(G, G.curves[k].b) }); let near = linked(), real = walksOf(G); const made = !real.size, sessions = new Map();
    const far = () => Math.max(0.5, pose.pos.length()) / pose.scale, ghost = createGhost(kit, { gap: () => far() * 0.02 }), dots = strips(THREE, kit.graph, 90, kit.head.pos, 4), bar = strips(THREE, kit.rig, 40, kit.head.pos, 6); for (const s of [dots, bar]) s.mesh.material.depthTest = false;
    const stepsOf = i => { if (!sessions.has(i)) sessions.set(i, made ? sampleWalk(G, near, S.rest, i) : real.has(i) ? [{ t: real.get(i)[0].t, to: i, verb: 'starts here', odd: null, start: true }, ...real.get(i)] : []); return sessions.get(i); };
    const people = made ? actors(G, near, S.sel).filter(i => stepsOf(i).length > 2) : [...new Set([...S.sel.nodes].map(id => G.index.get(id)).filter(i => real.has(i)))].concat([...real.keys()].sort((x, y) => real.get(y).length - real.get(x).length)).filter((x, k, l) => l.indexOf(x) === k);
    if (!people.length && made) people.push(...[...G.nodes.keys()].filter(i => !gone(G, i) && near[i].length).sort((x, y) => near[y].length - near[x].length).slice(0, 8)); if (!people.length) { words.dispose(); ghost.dispose(); drop(dots.mesh); drop(bar.mesh); return kit.refuse('There is nobody on your canvas who could walk'); }
    let who = -1, steps = [], legs = [], p = 0, goal = null, place = S.rest, play = true, stop = -1, masks = null, held = null, drag = null, clock = 0, next = [], bare = new Map(), barOld = true, shown = '', turned = 0, wound = -9, again = Infinity; // again: when the stops take their places once more, turned: how far the closed hand has turned, wound: when it did so last

    /** A way between two stops, over the links that are drawn. */
    function legOf(i, j) {
      const way = i === j ? null : route(near, i, j) || [i, j]; if (!way) return null; const pt = way.map(n => V().fromArray(place, n * 3)), sums = [0]; for (let k = 1; k < pt.length; k++) sums.push(sums[k - 1] + pt[k].distanceTo(pt[k - 1])); const long = sums.at(-1) || 1e-6, dir = V();
      return { nodes: way, long, r0: kit.view.radius(i) * 1.2, r1: kit.view.radius(j) * 1.2, dir, at(f, out) { const d = f * long; let k = 1; while (k < sums.length - 1 && sums[k] < d) k++; out.lerpVectors(pt[k - 1], pt[k], (d - sums[k - 1]) / (sums[k] - sums[k - 1] || 1)); dir.subVectors(pt[k], pt[k - 1]); return out; } };
    }
    function lay() { legs = steps.map((e, k) => (k ? legOf(steps[k - 1].to, e.to) : null)); ghost.lay(legs, steps); }
    /** The stops stand in a row before the graph, wide enough to tell them apart, from the first on the left to the last on the right. Then come the places it could go next. */
    function stage() {
      place = S.rest.slice(); const stops = [...new Set(steps.map(e => e.to))], last = steps.at(-1).to, seen = new Set(stops); next = near[last].map(o => o.to).filter(i => !seen.has(i) && G.nodes[i].kind === 'node' && !isFinding(G.nodes[i]) && seen.add(i)).sort((x, y) => worth(G.nodes[y]) - worth(G.nodes[x])).slice(0, 3); if (stops.length > 10) return;
      const R = words.room, half = Math.min(0.66, (R.r - R.l) * 0.42), mid = (R.l + R.r) / 2, y = R.b + 0.2 + (R.t - R.b - 0.2) * 0.32, tall = Math.min(0.1, (R.t - R.b) * 0.14), D_ = Math.max(1.1, pose.pos.length() * 0.66), cols = stops.length - 1 + (next.length ? 1 : 0) || 1;
      const set = (i, f, h) => words.spot(mid + (f - 0.5) * 2 * half, h, D_, v).toArray(place, i * 3); stops.forEach((i, k) => set(i, k / cols, y + (k % 2 ? tall : -tall))); next.forEach((i, k) => set(i, 1, y + (next.length < 2 ? 0 : (k / (next.length - 1) - 0.5) * 2 * tall * 1.5)));
    }
    function begin(i, src) { who = i; steps = stepsOf(i); stage(); p = 0; goal = null; play = true; stop = -1; words.only(id => id === 'sample'); lay(); arrive(0, src); if (still()) { p = steps.length - 1; arrive(p, src); play = false; } barOld = true; kit.touch(); }
    const name = i => kit.nameOf(G.nodes[i].id) || causeOf(G.nodes[i]) || 'this node', long = () => steps.at(-1).t - steps[0].t > 20 * 60 * MIN || new Date(steps[0].t).getUTCDate() !== new Date(steps.at(-1).t).getUTCDate();
    /** The last stop it has come to. New masks, new words, and where it could go from there. */
    function arrive(k, src) {
      stop = k; const done = new Set(steps.slice(0, k + 1).map(e => e.to)), all = new Set(steps.map(e => e.to)), way = new Set(); for (let j = 1; j <= k; j++) { const n = legs[j]?.nodes || []; for (let x = 1; x < n.length; x++) way.add(`${Math.min(n[x], n[x - 1])} ${Math.max(n[x], n[x - 1])}`); }
      const here = steps[k].to, front = new Set([...all, ...next]), lit = new Set([...done, ...(k === steps.length - 1 ? next : [])]);
      const run = c => way.has(`${Math.min(c.a, c.b)} ${Math.max(c.a, c.b)}`); masks = { selNodes: null, halo: Uint8Array.from(G.nodes, (_, i) => (done.has(i) ? 1 : 0)), dim: Uint8Array.from(G.nodes, (_, i) => (lit.has(i) ? 0 : 1)), selCurves: null, haloCurves: Uint8Array.from(G.curves, c => (run(c) ? 1 : 0)), dimCurves: Uint8Array.from(G.curves, c => (run(c) ? 0 : 1)), pathCurves: null, curveHidden: Uint8Array.from(G.curves, (c, n) => (G.curveHidden[n] || (front.has(c.a) || front.has(c.b)) && !run(c) ? 1 : 0)) };
      const from = Math.max(0, k - 5); words.only(id => id === 'sample' || id === 'from' || id === 'to' || typeof id === 'number' && id <= k && id >= from); for (let j = from; j <= k; j++) { const e = steps[j]; words.set(j, `${clockText(e.t, long())} ${e.verb}${e.odd ? `, ${e.odd}` : ''}`, { edge: e.odd ? (dark ? AMBER : '#b86a00') : TEAL, rank: 20 - j, at: out => out.fromArray(place, e.to * 3) }); }
      if (k === steps.length - 1 && next.length) words.set('next', 'Could go next', { edge: '#7b838d', rank: 30, slot: 0, at: out => out.fromArray(place, next[0] * 3) }); words.keep(stops_(k)); if (k || src) kit.cue(steps[k].odd ? 'detent' : 'hop', { src }, { at: kit.worldOf(here, v).toArray(), pitch: k / Math.max(1, steps.length), power: 1 }); barOld = true; kit.repaint(); kit.touch();
    }
    const stops_ = k => (k === steps.length - 1 ? [...new Set(steps.map(e => e.to)), ...next] : steps.slice(0, k + 2).map(e => e.to));
    /** To a moment, counted in stops. */
    function wind(x, src) { p = clamp(x, 0, steps.length - 1); const k = Math.floor(p + 1e-4); if (k !== stop) arrive(k, src); barOld = true; }
    const pause = () => { if (play) { play = false; kit.touch(); } goal = null; };
    const other = () => { const k = people.indexOf(who); begin(people[(k + 1) % people.length]); };
    const timeAt = x => { const k = Math.min(steps.length - 1, Math.floor(x)), f = clamp((x - k - STAND) / (1 - STAND), 0, 1), n = steps[Math.min(k + 1, steps.length - 1)]; return steps[k].t + (n.t - steps[k].t) * f; };

    // ---------- the line of time, in the view and out of the way of the bar
    const wide = 0.27, D = 1.2; const barAt = (f, y, out) => { const R = words.room, c = Math.cos(R.g), s = Math.sin(R.g), x = (R.l + R.r) / 2 + (f - 0.5) * 2 * Math.min(wide, (R.r - R.l) * 0.36), Y = (R.b + 0.1 + y) * D, Z = -D; return out.set(x * D, Y * c + Z * s, -Y * s + Z * c); };
    const share = t => (t - steps[0].t) / (steps.at(-1).t - steps[0].t || 1), back = f => { const t = steps[0].t + f * (steps.at(-1).t - steps[0].t); for (let k = 1; k < steps.length; k++) if (t <= steps[k].t) { const u = (t - steps[k - 1].t) / (steps[k].t - steps[k - 1].t || 1); return k - 1 + (u >= 1 ? 1 : u <= 0 ? 0 : STAND + (1 - STAND) * u); } return steps.length - 1; };
    function drawBar() {
      barOld = false; const at = (f, y = 0) => barAt(f, y, v).toArray(), now = share(timeAt(p)), C = rgb(dark ? CORAL : '#d8432f'), quiet = dark ? [0.36, 0.39, 0.44] : [0.7, 0.72, 0.75]; bar.begin(); bar.add(at(now), at(1), quiet, 0.0032, 0.9); if (now > 0) bar.add(at(0), at(now), C, 0.0036, 1);
      steps.forEach((e, k) => { const f = share(e.t), h = e.odd ? 0.017 : 0.011; bar.add(at(f, -h), at(f, h), e.odd ? rgb(dark ? AMBER : '#b86a00') : k <= p ? C : quiet, 0.0024, 1); }); bar.add(at(now), at(now), dark ? [1, 1, 1] : C, held || drag ? 0.013 : 0.0095, 1); bar.end();
    }
    /** Where the ray of a hand or the mouse meets the line, 0 to 1, or null. */
    function onBar(s, tight = true) { if (!s?.ray) return null; kit.rig.worldToLocal(a.fromArray(s.ray.o)); b.fromArray(s.ray.d).transformDirection(m.copy(kit.rig.matrixWorld).invert()); const l = barAt(0, 0, V()), r = barAt(1, 0, V()), n = barAt(0.5, 0, V()).negate().normalize(), k = b.dot(n); if (Math.abs(k) < 1e-3) return null; const t = v.copy(l).sub(a).dot(n) / k; if (t < 0) return null; a.addScaledVector(b, t).sub(l); r.sub(l); const f = a.dot(r) / r.lengthSq(), off = a.addScaledVector(r, -f).length(); return tight && (off > 0.055 || f < -0.06 || f > 1.06) ? null : clamp(f, 0, 1); }

    words.sample(made, -0.4, 0.1); const settle = createSettle(kit); settle.set(); begin(people[0]); const bring = putAway(kit); // the panel of the selection takes a third of the view. Without it there is more room
    return {
      hide: [bar.mesh], uses: id => held === id && clock - wound < 0.35 || drag?.src === id, // a closed hand that holds still may be the wrist that is turned for the way out
      intent(i) {
        if (i.type === 'press' && !drag) { const s = kit.source(i.src), f = i.hit?.on === 'panel' ? null : onBar(s); if (f !== null) { i.own = true; drag = { src: i.src }; pause(); wind(back(f), i.src); return true; } }
        if (drag && i.src === drag.src && ['tap', 'drag', 'hold', 'press'].includes(i.type)) { if (i.type === 'tap' || i.phase === 'end' || i.phase === 'cancel') { drag = null; barOld = true; } return true; }
        if (i.type === 'drag' && (i.verb === 'carry' || held === i.src)) return true; // a grip winds the time here
        if (i.type === 'stick' && i.role === 'tool' && i.verb === 'turn') { if (i.phase !== 'end' && Math.abs(i.x) > 0.25) { pause(); wind(p + i.x * 0.03, i.src); } return true; }
        if (i.type !== 'tap' || !['node', 'badge'].includes(i.hit?.on)) return false; const s = kit.source(i.src); if (i.kind === 'hand' && s && holds(kit, s)) return true; const k = G.index.get(i.hit.id); if (k === undefined) return true;
        const j = steps.findLastIndex(e => e.to === k); if (j >= 0) { pause(); goal = null; wind(j, i.src); return true; } if (made ? !gone(G, k) && G.nodes[k].kind === 'node' && near[k].length && stepsOf(k).length > 1 : real.has(k)) { if (!people.includes(k)) people.unshift(k); begin(k, i.src); return true; }
        kit.refuse(made ? 'Nobody can walk from there' : 'Your canvas has no times for this one', { src: i.src }); return true;
      },
      frame(dt) {
        clock += dt; words.frame(dt); if (clock < 2.5 && settle.moved()) { settle.set(); again = clock + 0.25; } if (clock > again) { again = Infinity; stage(); lay(); arrive(stop); barOld = true; } let hand = null;
        for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const on = s.tracked && holds(kit, s); let t = bare.get(s.id) || 0; t = on ? t + dt : 0; bare.set(s.id, t); if (t > (s.kind === 'hand' ? 0.12 : 0) && (held === s.id || !held && !hand)) hand = s; }
        if ((hand?.id || null) !== held) { if (hand) { if (hand.kind !== 'hand') pause(); turned = 0; twist.reset(hand.id); kit.cue('grab', { src: hand.id }); } else kit.cue('drop', { src: held }); held = hand?.id || null; barOld = true; kit.touch(); }
        if (hand) { const by = twist.step(hand); turned += by; if (Math.abs(by) > 0.003) wound = clock; if (by && (!play && goal === null || Math.abs(turned) > 0.15)) { pause(); wind(p + by * 1.25, hand.id); } } /* a hand that only hangs there half closed does not stop the walk */ if (drag) { const s = kit.source(drag.src); if (!s || !pressed(s)) { drag = null; barOld = true; } else { const f = onBar(s, false); if (f !== null) { const x = back(f); if (Math.abs(x - p) > 0.003) wind(x, drag.src); } } }
        if (play || goal !== null) { const end = goal ?? steps.length - 1; if (still()) wind(end); else wind(Math.min(end, p + dt / LEG)); if (p >= end - 1e-6) { goal = null; if (play && p >= steps.length - 1) { play = false; kit.cue('arrive', {}); } kit.touch(); } }
        const k = Math.min(steps.length - 1, Math.floor(p + 1e-6)), f = clamp((p - k - STAND) / (1 - STAND), 0, 1), e = f * f * (3 - 2 * f), leg = f > 0 ? legs[k + 1] : null; if (leg) leg.at(e, feet); else feet.fromArray(place, steps[k].to * 3); const d = face.at(feet), H = d * 0.145, r = leg ? 0 : kit.view.radius(steps[k].to);
        const hop = leg && !still() ? Math.abs(Math.sin(e * Math.PI * Math.max(2, Math.round(leg.long / 0.12)))) * H * 0.05 : still() ? 0 : Math.sin(clock * 1.8) * H * 0.018; v.copy(feet).addScaledVector(face.u, r * 0.75 + hop); ghost.body.position.copy(v); m.makeBasis(face.r, face.u, face.f); ghost.body.quaternion.setFromRotationMatrix(m); ghost.body.scale.setScalar(H); ghost.aura.position.copy(v).addScaledVector(face.u, H * 0.5); ghost.aura.quaternion.copy(ghost.body.quaternion); ghost.aura.scale.setScalar(H * 1.35); ghost.u.uT.value = still() ? 0 : clock; ghost.p = p;
        const text = clockText(timeAt(p), long()); if (text !== shown || !words.list.some(t => t.id === 'clock')) { shown = text; words.set('clock', text, { edge: dark ? CORAL : '#d8432f', deg: 2.7, rank: 0, slot: 1, must: true, at: out => out.copy(ghost.body.position).addScaledVector(face.u, ghost.body.scale.x * 0.98) }); }
        dots.begin(); if (stop === steps.length - 1 && p >= stop) for (const n of next) { a.fromArray(place, steps[stop].to * 3); b.fromArray(place, n * 3); const L = a.distanceTo(b), gap = far() * 0.011, many = Math.min(28, Math.floor(L / gap / 2)); for (let j = 1; j < many; j++) dots.add(v.lerpVectors(a, b, j / many).toArray(), v.lerpVectors(a, b, (j + 0.45) / many).toArray(), dark ? [0.72, 0.75, 0.8] : [0.35, 0.37, 0.42], gap * 0.12, 0.8); } dots.end(); if (barOld) drawBar();
      },
      positions: () => place, rate: still() ? 400 : 6,
      paint(shown_) { if (masks) Object.assign(shown_, masks); },
      changed(g, same) { if (!same) return false; G = g; near = linked(); if (!steps.some(e => gone(G, e.to))) { stage(); lay(); arrive(stop); return true; }
        real = walksOf(G); if (made === !!real.size) return false; sessions.clear(); const left = people.filter(i => !gone(G, i) && (made ? near[i].length : real.has(i)) && stepsOf(i).length > 1); if (!left.length) return false; people.splice(0, people.length, ...left); begin(left.includes(who) ? who : left[0]); return true; // a stop is hidden now: nobody walks over what is not there
      },
      bar() {
        const e = steps[stop], odd = steps.filter(x => x.odd).length, many = steps.filter(x => !x.start).length, end = stop === steps.length - 1 && !play, who_ = short(name(who), 24); const text = end ? `${plural(many, 'step')} in ${lastsText(steps.at(-1).t - steps[0].t)}, ${odd} unusual` : `${made ? 'For example ' : ''}${clockText(e.t, long())} ${e.verb}${e.odd ? `, ${e.odd}` : ''}`;
        const how = { hand: 'Fist and turn to wind time', controller: 'Grip and turn to wind time', mouse: 'Drag the line of time' }[kit.kind()]; return { text, sub: made ? `${SAMPLE}. ${end ? 'Your canvas has no times' : how}` : end ? `${who_}, times in UTC, on your canvas` : `${who_}. ${how}`, keys: [
          { id: 'play', label: play ? 'Pause' : end ? 'Play again' : 'Play', icon: play ? 'MinusCircleOutline' : 'PlayOutline', on: play, tip: 'Let it walk', do: () => { if (play) pause(); else { if (p >= steps.length - 1) wind(0); play = true; goal = null; } kit.touch(); } },
          { id: 'step', label: 'Step', icon: 'ChevronRight', tip: 'Go to the next moment', off: stop < steps.length - 1 ? null : 'This was the last moment', do: () => { play = false; goal = Math.min(steps.length - 1, Math.floor((goal ?? p) + 1e-4) + 1); kit.touch(); } },
          { id: 'other', label: '\u00a0Another identity\u00a0', icon: 'AccountOutline', tip: 'Follow somebody else', off: people.length > 1 ? null : 'There is only one on your canvas', do: other }] };
      },
      state: () => ({ made, who, p, stop, play, held, drag: !!drag, steps: steps.map(e => ({ ...e })), prints: ghost.count, people: people.length, tags: words.list.filter(t => t.tag.mesh.visible).map(t => t.text), ghost: ghost.body.getWorldPosition(new THREE.Vector3()).toArray(), next: next.length, bar: [0, 0.5, 1].map(f => kit.rig.localToWorld(barAt(f, 0, V())).toArray()) }),
      stop() { bring(); words.dispose(); ghost.dispose(); drop(dots.mesh); drop(bar.mesh); masks = null; },
    };
  },
};
