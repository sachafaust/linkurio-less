// Shockwave: a hit on a node, and light runs out along the links, one hop after the other. A real punch hits what the fist meets, or
// what it points at when that is out of reach. A press on a node does the same. It counts what is on the canvas, not the whole account.
import { hops, nearOf } from '../powers.js';
import { createPaths, inSchema, terms } from './_schema.js';
import { createFacing, createTag } from './_tag.js';

export const HOP = 0.55; // seconds from one hop to the next
export const PUNCH = { near: 1.2, far: 1.5, reach: 0.12, ahead: 0.06, slow: 0.6, wait: 0.5, aimed: 250 }; // metres per second, metres, seconds, and ms that what was pointed at stays the target: a thrust shakes the ray
const HUES = ['#f56b2c', '#f5a623', '#b5d14b', '#3fc0a4', '#4f9fee', '#a084ee'], LIGHT = ['#e0621a', '#d08a00', '#a88b00', '#5f9430', '#1f9484', '#3576bf'], RINGS = 14, PIECES = 10, TAGS = 4;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(a[0], a[1], a[2]), plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

// ---------- what it reaches: pure -------------------------------------------------------
/** at: how many links away each node is, -1 for never. counts[n]: how many nodes are n links away. all: the other nodes it could have reached. */
export function waveOf(G, start) {
  const gone = i => G.hidden[i] || G.grey?.[i], near = nearOf(G, { has: k => gone(G.curves[k].a) || gone(G.curves[k].b) || !!G.curveGrey?.[k] }), at = hops(near, [start]), counts = []; let all = -1;
  G.nodes.forEach((_, i) => { if (!gone(i)) all++; if (at[i] >= 0) counts[at[i]] = (counts[at[i]] || 0) + 1; }); return { at, counts, max: counts.length - 1, all };
}
export const reached = (w, n) => { let sum = 0; for (let k = 1; k <= Math.min(n, w.max); k++) sum += w.counts[k]; return sum; };
/** '1 hop 7, 2 hops 13'. The last three when there are more. */
export function countsText(w, n, hop = 'hop') { const out = []; for (let k = Math.max(1, n - 2); k <= n; k++) out.push(`${plural(k, hop)} ${w.counts[k]}`); return (n > 3 ? '… ' : '') + out.join(', '); }
export const endText = (w, start, { one, at } = { one: 'node', at: 'on your canvas' }, hop = 'hop') => { const n = reached(w, w.max); return n ? `${start} reaches ${n === w.all ? n === 1 ? `the other ${one}` : `all ${n.toLocaleString('en-US')} other ${one}s` : `${n.toLocaleString('en-US')} of the ${plural(w.all, `other ${one}`)}`} ${at}, in ${plural(w.max, hop)}` : `${start} has no links ${at}`; };
/** The angle between two nodes as the wearer sees them from the middle of the wall. */
function angle(pos, i, j) { const a = i * 3, b = j * 3, l = Math.hypot(pos[a], pos[a + 1], pos[a + 2]) * Math.hypot(pos[b], pos[b + 1], pos[b + 2]) || 1; return Math.acos(Math.max(-1, Math.min(1, (pos[a] * pos[b] + pos[a + 1] * pos[b + 1] + pos[a + 2] * pos[b + 2]) / l))); }
/** How far out the ring of each hop goes: where most of its nodes are, and always further than the one before. wall: the rings run along it, so these are angles. */
export function radiiOf(w, pos, start, wall = false) {
  const by = w.counts.map(() => []); w.at.forEach((h, i) => { if (h > 0) by[h].push(wall ? angle(pos, i, start) : Math.hypot(pos[i * 3] - pos[start * 3], pos[i * 3 + 1] - pos[start * 3 + 1], pos[i * 3 + 2] - pos[start * 3 + 2])); });
  const out = [0]; for (let h = 1; h <= w.max; h++) { const d = by[h].sort((a, b) => a - b), last = out[h - 1]; out[h] = Math.max(d[Math.floor((d.length - 1) * 0.8)], last + Math.max(0.05, last * 0.16)); if (wall) out[h] = Math.min(out[h], 3 + h * 0.01); } return out;
}

// ---------- what the hands do: pure ------------------------------------------------------
/** Says when a hand hits. Its hand must have been slow before, so the way back of a punch is not a second one. */
export function createPunch() {
  const all = new Map();
  /** hand: { p, v, d: along the ray, fist, node: what it points at or -1 }, all in the world. meets(from, to): the node near this piece of the way, or -1. */
  return function step(id, hand, now, head, meets) {
    const s = all.get(id) || { ready: false, last: null, node: -1, seen: -1e9, hit: -1e9, fist: -1e9 }; all.set(id, s); if (!hand) { s.ready = false; s.last = null; return -1; }
    const { p, v, d } = hand, speed = len(v), from = s.last || p; s.last = p; if (hand.fist) s.fist = now; if (speed < PUNCH.slow) s.ready = true; if (hand.node >= 0) { s.node = hand.node; s.seen = now; }
    if (!s.ready || now - s.fist > 150 || now - s.hit < PUNCH.wait * 1000 || speed < PUNCH.near) return -1; const out = sub(p, head), away = len(out) || 1; if (dot(v, out) / speed / away < 0.25) return -1; // a punch goes away from the wearer
    let i = meets(from, p.map((x, k) => x + v[k] / speed * PUNCH.ahead)); if (i < 0 && dot(v, d) > PUNCH.far && dot(v, d) > speed * 0.8 && now - s.seen < PUNCH.aimed) i = s.node; if (i >= 0) { s.ready = false; s.hit = now; } return i;
  };
}
/** An open bare hand that says stop: up, arm out, fingers up, and the palm away from the wearer. normal: where the palm looks. */
export function saysStop({ shape, wrist, tip, normal }, head) {
  if (shape !== 'open' || !wrist || !tip || !normal) return false; const out = [wrist[0] - head[0], 0, wrist[2] - head[2]], far = len(out); if (far < 0.28 || wrist[1] < head[1] - 0.42) return false; return tip[1] - wrist[1] > 0.1 && dot(normal, out) / far > 0.6;
}

// ---------- light: three meshes in the space of the graph -----------------------------------
const FACE = `uniform vec3 uHead; void facing(vec3 p, out vec3 r, out vec3 u, out vec3 f) { f = normalize(uHead - p); vec3 s = cross(vec3(0., 1., 0.), f); float l = length(s); r = l > 0.02 ? s / l : vec3(1., 0., 0.); u = cross(f, r); }`;
const HUE = 'uniform vec3 uHue[6]; vec3 hue(float h) { return uHue[int(clamp(h - 0.5, 0., 5.))]; }';
// The same line as the one view.js draws for a link, so that the light lies on it, also where links fan out.
const LINK_VS = `${FACE}${HUE} attribute vec3 aFrom, aTo; attribute vec4 aLine, aWhen; attribute float aThin; uniform float uT, uFront; varying float vThin, vX, vAt, vRun, vLen; varying vec3 vC; varying float vStart;
void main() { float s = length(modelMatrix[0].xyz); vec3 a = (modelMatrix * vec4(aFrom, 1.)).xyz, b = (modelMatrix * vec4(aTo, 1.)).xyz, d = b - a, side = cross(d, uHead - (a + b) * 0.5); float len = max(length(d), 1e-4), l = length(side), gap = min(0.045 * s, 0.8 * len / max(1., aLine.y - 1.));
  vec3 c = (a + b) * 0.5 + (l > 1e-6 ? side / l : vec3(0.)) * aLine.x * gap * 2.; float t = mix(min(0.45, aLine.z * s / len), 1. - min(0.45, aLine.w * s / len), position.z), u = 1. - t; vec3 p = a * u * u + c * 2. * u * t + b * t * t, go = normalize((c - a) * u + (b - c) * t), f = normalize(uHead - p), x = cross(go, f); x /= max(length(x), 1e-4);
  vThin = aThin; vAt = aWhen.z > 0.5 ? 1. - position.z : position.z; vRun = (uT - aWhen.x) / aWhen.y; vStart = aWhen.x; vLen = len / s; vX = position.x; vC = hue(aWhen.w); float tip = exp(-abs(vRun - vAt) * vLen / 0.05); float w = max(0.0030 * s, distance(p, uHead) * 0.0011) * (1. + 1.3 * tip);
  p += x * position.x * w; p += f * min(uFront * s, distance(p, uHead) * 0.4); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const LINK_FS = `uniform vec3 uTip; uniform float uLimit, uOut; varying float vThin, vX, vAt, vRun, vLen, vStart; varying vec3 vC;
void main() { if (vAt > vRun) discard; float x = abs(vX), k = exp(-(vRun - vAt) * vLen / 0.07), a = (1. - smoothstep(0.55, 1., x)) * (vStart > uLimit - 0.01 ? uOut : 1.) * mix(vThin, 1., min(1., k)); if (a < 0.01) discard; gl_FragColor = vec4(mix(vC * (0.80 + 0.28 * sqrt(1. - x * x)), uTip, k * 0.9), a); }`;
// A node as the light arrives: a ring that opens round it, then a soft glow that stays. The first one is the hit itself, and larger.
const GLOW_VS = `${FACE}${HUE} attribute vec4 aAt; attribute vec2 aHop; uniform float uT, uHop, uFront, uStill, uLimit; varying vec2 vQ; varying float vAge, vBig; varying vec3 vC;
void main() { float s = length(modelMatrix[0].xyz); vec3 c = (modelMatrix * vec4(aAt.xyz, 1.)).xyz, r, u, f; facing(c, r, u, f); vAge = (uT - aHop.x) * uHop; vBig = aHop.y; vC = hue(max(aHop.x, 1.)); vQ = position.xy; float wide = vBig > 0. ? vBig * (0.72 + 0.28 * min(1., uT)) : aAt.w * (uStill > 0.5 ? 1.55 : mix(2.9, 1.55, smoothstep(0.3, 0.7, vAge)));
  if (vAge < 0. || aHop.x > uLimit + 0.01) { gl_Position = vec4(2., 2., 2., 1.); return; } vec3 p = c + (r * vQ.x + u * vQ.y) * wide * s; p += f * min(uFront * s, distance(p, uHead) * 0.4); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const GLOW_FS = `uniform float uDark, uStill; varying vec2 vQ; varying float vAge, vBig; varying vec3 vC;
void main() { float d = length(vQ), a; if (d > 1.) discard; if (vBig > 0.) a = (0.42 + 0.4 * exp(-vAge * 3.)) * pow(1. - d, 1.7) * mix(0.8, 1., uDark); else { float k = clamp(vAge / 0.5, 0., 1.), at = 0.35 + 0.6 * k, ring = 0.75 * (1. - uStill) * (1. - k) * (1. - smoothstep(0.03, 0.09, abs(d - at))); a = max(ring, (0.15 + 0.2 * exp(-vAge * 5.)) * (1. - smoothstep(0.4, 1., d))); } vec3 c = mix(vC, vec3(1.), vBig > 0. ? 0. : 0.2 * exp(-vAge * 6.) * uDark); gl_FragColor = vec4(mix(c, c * a, uDark), a); }`;
// In the data schema the rings run over the wall like rings on water, all the way round the wearer. There aRing.x is an angle, and uWall how far away the wall stands: further off it is flatter, and an angle on it is less.
const RING_VS = `${FACE}${HUE} attribute vec4 aRing; uniform vec3 uMid; uniform float uWall; varying float vA, vX; varying vec3 vC;
void main() { if (uWall > 0.5) { float R = length(uMid), w = aRing.z * 0.0022, k = aRing.x / uWall + position.z * w; vec3 n = uMid / R, r = normalize(cross(vec3(0., 1., 0.01), n)), u = cross(n, r); vA = aRing.y; vX = position.z; vC = hue(aRing.w); gl_Position = projectionMatrix * modelViewMatrix * vec4((n * cos(k) + (r * position.x + u * position.y) * sin(k)) * R, 1.); return; } float s = length(modelMatrix[0].xyz); vec3 c = (modelMatrix * vec4(uMid, 1.)).xyz, r, u, f; facing(c, r, u, f); vA = aRing.y; vX = position.z; vC = hue(aRing.w); float w = aRing.z * distance(c, uHead) * 0.0022; gl_Position = projectionMatrix * viewMatrix * vec4(c + (r * position.x + u * position.y) * (aRing.x * s + position.z * w), 1.); }`;
const RING_FS = 'varying float vA, vX; varying vec3 vC; void main() { gl_FragColor = vec4(vC, vA * (1. - smoothstep(0.45, 1., abs(vX)))); }';
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

function createLight(kit, w, start, radii, paths = null) {
  const { THREE, S, view } = kit, G = S.G, dark = kit.theme !== 'light', hues = dark ? HUES : LIGHT, mid = kit.drawn(start, new THREE.Vector3()), at_ = new THREE.Vector3();
  const u = { uHead: { value: kit.head.pos }, uHue: { value: hues.map(h => new THREE.Vector3(...rgb(h))) }, uT: { value: 0 }, uHop: { value: HOP }, uFront: { value: 0 }, uLimit: { value: 1e3 }, uOut: { value: 1 }, uMid: { value: mid }, uWall: { value: paths ? kit.pose.out : 0 }, uTip: { value: new THREE.Vector3(...(dark ? [1, 1, 0.94] : [0.45, 0.16, 0])) }, uDark: { value: dark ? 1 : 0 }, uStill: { value: kit.prefs.reduceMotion ? 1 : 0 } };
  const mesh = (geo, vertexShader, fragmentShader, renderOrder, more) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...more })); m.frustumCulled = false; m.renderOrder = renderOrder; m.raycast = () => {}; kit.graph.add(m); return m; };
  const attr = (geo, name, list, size) => { const a = new THREE.InstancedBufferAttribute(Float32Array.from(list), size); geo.setAttribute(name, a); return a; }, geometry = (pos, index, n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.instanceCount = n; return g; };
  const lines = [], when = [], shape = []; G.curves.forEach((c, k) => { // from the near end to the far one. Links between two nodes of one hop light up as both are reached
    const a = w.at[c.a], b = w.at[c.b]; if (a < 0 || b < 0 || c.a === c.b || G.curveHidden[k] || G.curveGrey?.[k]) return;
    if (paths) { // a long link follows the wall, so the light goes along it piece by piece, each a little later than the one before
      const h = Math.max(a, b), same = a === b, many = view.isArc(k) || c.slots > 1 ? paths.pieces : 1, t0 = same ? h - 0.3 : h - 1, dt = (same ? 0.3 : 1) / many, back = a > b; for (let i = 0; i < many; i++) { lines.push({ o: paths.first(k), from: (back ? many - i : i) * paths.pieces / many * 3, to: (back ? many - i - 1 : i + 1) * paths.pieces / many * 3 }); when.push(t0 + dt * i, dt, 0, h); shape.push(0, 1, i ? 0 : view.radius(back ? c.b : c.a), i < many - 1 ? 0 : view.radius(back ? c.a : c.b)); } return;
    }
    lines.push(c); const h = Math.max(a, b), same = a === b; when.push(same ? h - 0.3 : h - 1, same ? 0.3 : 1, a > b ? 1 : 0, h); shape.push((c.slot - (c.slots - 1) / 2) * (c.a < c.b ? 1 : -1), c.slots, view.radius(c.a), view.radius(c.b)); });
  const strip = [], tri = []; for (let i = 0; i <= PIECES; i++) { strip.push(-1, 0, i / PIECES, 1, 0, i / PIECES); if (i) { const o = i * 2; tri.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); } }
  const lg = geometry(strip, tri, lines.length), from = attr(lg, 'aFrom', new Float32Array(lines.length * 3), 3), to = attr(lg, 'aTo', new Float32Array(lines.length * 3), 3); attr(lg, 'aLine', shape, 4); attr(lg, 'aWhen', when, 4); { const by = {}; for (let i = 3; i < when.length; i += 4) by[when[i]] = (by[when[i]] || 0) + 1 / (paths && shape[i - 2] ? 3 : 1); attr(lg, 'aThin', lines.map((_, i) => (paths ? Math.min(1, Math.max(0.13, Math.sqrt(60 / by[when[i * 4 + 3]]))) : 1)), 1); } // a step with hundreds of links is drawn thinly behind its bright front, or it hides the wall
  const lit = [...w.at.keys()].filter(i => w.at[i] > 0), gg = geometry([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3], lit.length + 1), at = attr(gg, 'aAt', new Float32Array((lit.length + 1) * 4), 4), who = [start, ...lit]; attr(gg, 'aHop', who.flatMap((i, k) => [w.at[i], k ? 0 : paths ? 0.3 : Math.min(0.42, Math.max(0.2, (radii[1] || 0) * 0.55))]), 2);
  const circle = [], turn = [], N = 96; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, p = i * 2, q = (i + 1) % N * 2; circle.push(Math.cos(a), Math.sin(a), -1, Math.cos(a), Math.sin(a), 1); turn.push(p, p + 1, q + 1, p, q + 1, q); } const rg = geometry(circle, turn, 0), rings = attr(rg, 'aRing', new Float32Array(RINGS * 4), 4);
  function places() {
    if (paths) { u.uWall.value = kit.pose.out; const p = paths.at; lines.forEach((s, k) => { const a = s.o + s.from, b = s.o + s.to; from.setXYZ(k, p[a], p[a + 1], p[a + 2]); to.setXYZ(k, p[b], p[b + 1], p[b + 2]); }); who.forEach((i, k) => { kit.drawn(i, at_); at.setXYZW(k, at_.x, at_.y, at_.z, view.radius(i)); }); kit.drawn(start, mid); from.needsUpdate = to.needsUpdate = at.needsUpdate = true; return; }
    const p = S.pos; lines.forEach((c, k) => { from.setXYZ(k, p[c.a * 3], p[c.a * 3 + 1], p[c.a * 3 + 2]); to.setXYZ(k, p[c.b * 3], p[c.b * 3 + 1], p[c.b * 3 + 2]); }); who.forEach((i, k) => at.setXYZW(k, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], view.radius(i))); mid.fromArray(p, start * 3); from.needsUpdate = to.needsUpdate = at.needsUpdate = true; }
  places(); // light on dark adds up, but never to more than its colour: twenty neighbours close together would else be one white spot
  const parts = [mesh(gg, GLOW_VS, GLOW_FS, 0.5, dark ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor } : null), mesh(rg, RING_VS, RING_FS, 1.5), mesh(lg, LINK_VS, LINK_FS, 1.6)];
  return { u, mid, hues, places, ring(list) { list.slice(-RINGS).forEach((r, k) => rings.setXYZW(k, ...r)); rg.instanceCount = Math.min(RINGS, list.length); rings.needsUpdate = true; }, dispose() { for (const m of parts) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } } };
}

// ---------- the power -----------------------------------------------------------------------
export default {
  name: 'shockwave', label: 'Shockwave', icon: 'CircleMultipleOutline', line: 'Hit a node and see what it touches, one link at a time.',
  how: { controller: 'Punch a node, or point at it and pull the trigger. The trigger on empty space stops the wave.', hand: 'Punch a node with your fist, or point and pinch. An open raised hand stops the wave.', mouse: 'Click a node. A click on empty space stops the wave.' },
  schema: { line: 'Hit a type and see what it links to, step by step.', needs: kit => (kit.S.G.nodes.length ? null : 'There is no type to hit yet'),
    how: { controller: 'Point at a type and pull the trigger, or punch towards it. The trigger on empty space stops the wave.', hand: 'Point at a type and pinch, or punch towards it. An open raised hand stops the wave.', mouse: 'Click a type. A click on empty space stops the wave.' } },
  needs: kit => (kit.S.G.nodes.some((_, i) => !kit.S.G.hidden[i]) ? null : 'There is no node on your canvas yet'),
  start(kit) {
    const { THREE, S } = kit, punch = createPunch(), face = createFacing(kit), v = new THREE.Vector3(), q = new THREE.Vector3(), j = { wrist: new THREE.Vector3(), tip: new THREE.Vector3() }, stopping = new Map(), hidden = i => S.G.hidden[i] || S.G.grey?.[i];
    const wall = inSchema(kit), W = terms(kit), HOPS = wall ? 'step' : 'hop', paths = wall ? createPaths(kit) : null;
    let wave = null; // { start, w, radii, light, t in hops, done: hops that have arrived, limit: the last one that may, over, out, tags, masks, src }

    const drop = () => { if (!wave) return; wave.light.dispose(); wave.tags.forEach(t => t.tag.dispose()); wave = null; kit.tint(null); kit.repaint(); kit.touch(); };
    function hit(i, src, limit = 1e3) {
      if (hidden(i)) return kit.refuse('This node is filtered out', { src }); drop(); const w = waveOf(S.G, i), radii = radiiOf(w, S.pos, i, wall); paths?.frame(9); const size = Math.min(1, Math.log10(1 + (w.counts[1] || 0) + reached(w, 2) * 0.3) / 2.2);
      wave = { start: i, id: S.G.nodes[i].id, w, radii, light: createLight(kit, w, i, radii, paths), t: 0, done: 0, limit: Math.min(limit, w.max), over: false, out: 1, tags: [], masks: null, src }; for (const k of stopping.keys()) stopping.set(k, null);
      paintMasks(); kit.say(''); kit.cue('boom', { src }, { at: kit.worldOf(i, v).toArray(), pitch: 1 - size, power: 0.45 + 0.85 * size }); if (!w.max) finish(); kit.touch();
    }
    /** New arrays each time something arrives: the view sees a change by that. The nodes take the colour of their hop. */
    function paintMasks() {
      const { w, done, light } = wave, G = S.G, on = i => w.at[i] >= 0 && w.at[i] <= done, one = new Uint8Array(G.nodes.length), dim = Uint8Array.from(G.nodes, (_, i) => (on(i) ? 0 : 1)), few = dim.reduce((a, b) => a + b, 0) > G.nodes.length * 0.5; one[wave.start] = 1; light.u.uFront.value = few ? 0.5 : 0.02; // view.js draws the lit ones in front only while they are the smaller part
      wave.masks = { selNodes: one, dim, halo: null, selCurves: null, haloCurves: null, pathCurves: null, dimCurves: Uint8Array.from(G.curves, c => (on(c.a) && on(c.b) ? 0 : 1)) };
      kit.tint(G.nodes.map((_, i) => (w.at[i] > 0 && on(i) ? light.hues[Math.min(5, w.at[i] - 1)] : null))); kit.repaint();
    }
    function arrive(h) {
      const n = wave.w.counts[h], size = Math.min(1, Math.log10(1 + n) / 2.2); wave.done = h; paintMasks(); label(h, `${plural(h, HOPS)}: ${n.toLocaleString('en-US')}`); kit.touch();
      kit.cue('hop', { src: wave.src }, { at: kit.worldOf(wave.start, v).toArray(), pitch: Math.min(1, (h - 1) / 7), power: 0.6 + 1.6 * size }); if (h === wave.limit) finish();
    }
    function finish() {
      const { w } = wave; wave.over = true; if (wave.done < w.max) label(wave.done + 1, `${plural(wave.done + 1, HOPS)}: next`, true); else kit.say({ text: endText(w, kit.nameOf(wave.id) || `This ${W.one}`, W, HOPS), ms: 8000 }); kit.touch();
    }
    /** Stops the light where it is. A wave that has reached nothing yet still takes its first hop. */
    function freeze(src) { if (!wave || wave.over || wave.limit <= Math.max(1, wave.done)) return false; const n = Math.max(1, wave.done); wave.limit = n; wave.src = src ?? wave.src; kit.cue('notch', { src }); if (wave.done >= n) { wave.cut = wave.t; finish(); } return true; }
    function more() { if (!wave?.over || wave.done >= wave.w.max) return; wave.tags.filter(t => t.next).forEach(t => t.tag.dispose()); wave.tags = wave.tags.filter(t => !t.next); wave.t = wave.done; wave.limit = wave.done + 1; wave.over = false; wave.cut = null; wave.out = 1; kit.touch(); }
    function keep() { const { w, done } = wave, ids = S.G.nodes.filter((_, i) => w.at[i] >= 0 && w.at[i] <= done).map(n => n.id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, W.one)}`, ms: 5000 }); }

    /** The number of a hop on its ring, at the spot with the most room around it that is in view, clear of the panels and of the note above the bar. */
    function label(h, text, next = false) {
      if (wall) { const { light, tags } = wave, tag = createTag(kit, text, { edge: next ? '#7b838d' : light.hues[Math.min(5, h - 1)] }); tag.mesh.material.opacity = 0; tags.push({ tag, h, next, at: performance.now() }); tags.filter(t => !t.next).slice(0, -TAGS).forEach(t => { t.tag.mesh.visible = false; }); return; } // the rings leave the view there, so the numbers stand in a list under the type
      face.update(); const { light, w, radii, tags } = wave, R = kit.space.room(), c = Math.cos(R.g), s = Math.sin(R.g), see = p => { q.copy(p).applyMatrix4(kit.graph.matrixWorld); kit.rig.worldToLocal(q); const y = q.y * c - q.z * s, z = Math.min(-0.05, q.y * s + q.z * c); return [q.x / -z, y / -z]; };
      const tag = createTag(kit, text, { edge: next ? '#7b838d' : light.hues[Math.min(5, h - 1)] }), [hw, hh] = tag.half, shown = []; for (let i = 0; i < S.G.nodes.length; i++) if (w.at[i] >= 0 && w.at[i] <= h) shown.push([...see(v.fromArray(S.pos, i * 3)), w.at[i] === 0 ? 0.13 : 0]); // the name of the hit node stands under it
      face.at(light.mid); const r = face.r.clone(), u = face.u.clone(), taken = tags.filter(t => t.tag.mesh.visible).map(t => see(v.copy(light.mid).addScaledVector(t.r, t.x).addScaledVector(t.u, t.y))); let best = null, most = -1e9;
      for (const k of [1, 0.82, 0.64, 0.46]) for (let n = 0; n < 24; n++) {
        const a = (225 + n * 15) * Math.PI / 180, x = Math.cos(a) * radii[h] * k, y = Math.sin(a) * radii[h] * k, [px, py] = see(v.copy(light.mid).addScaledVector(r, x).addScaledVector(u, y)); if (px - hw < R.l || px + hw > R.r || py - hh < R.b + 0.09 || py + hh > R.t) continue;
        let room = 0.09; for (const [nx, ny, wide] of shown) room = Math.min(room, Math.hypot(Math.max(0, Math.abs(px - nx) - hw), Math.max(0, Math.abs(py - ny + wide * 0.35) - hh - wide * 0.4))); for (const [tx, ty] of taken) if (Math.abs(tx - px) < hw * 2.2 && Math.abs(ty - py) < hh * 2.6) room -= 1; const score = room - (1 - k) * 0.08 - Math.min(n, 24 - n) * 0.0008; if (score > most) { most = score; best = [x, y]; }
      }
      const [x, y] = best || [0, -Math.min(radii[h], 0.2)]; tags.push({ tag, x, y, r, u, h, next, at: performance.now() }); tag.mesh.material.opacity = 0; tags.filter(t => !t.next).slice(0, -TAGS).forEach(t => { t.tag.mesh.visible = false; });
    }

    // ---------- hands
    const meets = (a, b) => { // the node next to a piece of the way, in the space of the graph
      const s = kit.pose.scale, A = kit.local(v.fromArray(a), new THREE.Vector3()), D = kit.local(v.fromArray(b), new THREE.Vector3()).sub(A), l2 = D.lengthSq() || 1e-9, p = S.pos; let best = -1, least = PUNCH.reach / s;
      for (let i = 0; i < S.G.nodes.length; i++) { if (hidden(i)) continue; const x = p[i * 3] - A.x, y = p[i * 3 + 1] - A.y, z = p[i * 3 + 2] - A.z, t = Math.max(0, Math.min(1, (x * D.x + y * D.y + z * D.z) / l2)), d = Math.hypot(x - D.x * t, y - D.y * t, z - D.z * t) - kit.view.radius(i); if (d < least) { least = d; best = i; } } return best;
    };
    function watch(now) {
      const list = kit.sources(), head = kit.head.pos.toArray(), both = list.filter(s => s.kind === 'controller' && kit.shape(s) === 'fist').length > 1; // both grips hold the graph
      for (const s of list) {
        if (s.kind === 'mouse') continue; const ok = s.tracked && kit.palm(s, v), shape = ok ? kit.shape(s) : null, h = s.hit, node = h?.on === 'node' || h?.on === 'badge' ? S.G.index.get(h.id) ?? -1 : -1;
        const i = punch(s.id, ok && !both ? { p: v.toArray(), v: kit.speed(s.id).toArray(), d: s.ray.d, fist: s.kind === 'controller' || shape === 'fist', node } : null, now, head, meets); if (i >= 0) { struck = { src: s.id, t: now }; hit(i, s.id); continue; }
        if (s.kind !== 'hand') continue; const up = ok && s.joints && kit.hands.joint(s.id, 'wrist', j.wrist) && kit.hands.joint(s.id, 'middle-finger-tip', j.tip) && saysStop({ shape, wrist: j.wrist.toArray(), tip: j.tip.toArray(), normal: s.joints.palm }, head) && kit.speed(s.id).length() < 0.8;
        if (!up) stopping.set(s.id, 0); else { const since = stopping.get(s.id); if (since === 0) stopping.set(s.id, now); else if (since && now - since > 160) { stopping.set(s.id, null); freeze(s.id); } } // null: it was up already when the wave began, or it has stopped one
      }
    }
    let struck = { src: null, t: -1e9 };

    return {
      intent(i) {
        const node = i.hit?.on === 'node' || i.hit?.on === 'badge';
        if (i.type === 'drag' && i.verb === 'carry' && i.kind === 'controller') return true; // a fist around the grip would take the graph along and never meet a node. Both grips still hold it
        if (i.type === (i.kind === 'hand' ? 'tap' : 'press') && !(i.src === struck.src && performance.now() - struck.t < 500)) { // a fist that closes looks like a pinch, so a hand counts when it lets go where it began
          if (node) { const k = S.G.index.get(i.hit.id); if (k !== undefined) hit(k, i.src); return true; } if (i.hit?.on !== 'panel') freeze(i.src);
        } return false;
      },
      frame(dt, now) {
        watch(now); if (!wave) return; const { light, radii } = wave, u = light.u; if (wall ? paths.frame(dt) : S.moving) light.places(); face.update();
        if (!wave.over || wave.t < wave.done + 3) wave.t += dt / HOP; if (!wave.over && wave.t >= wave.done + 1) { wave.t = Math.max(wave.t, wave.done + 1); arrive(wave.done + 1); } if (!wave) return;
        if (wave.cut != null) { wave.out -= dt * 4; if (wave.out <= 0) { wave.cut = null; wave.out = 0; } } const still = kit.prefs.reduceMotion; u.uT.value = still ? wave.done + 3 : wave.t; u.uLimit.value = wave.over || still ? wave.done : 1e3; /* Reduce motion: each hop is there at once */ u.uOut.value = wave.cut != null ? wave.out : 0;
        const list = [], next = wave.done + 1, k = wave.t - wave.done, calm = wave.over ? 1 - 0.45 * Math.min(1, k) : 1; for (let h = Math.max(1, next - RINGS + 2); h <= wave.done; h++) list.push([radii[h], calm * (h === wave.done ? 0.9 - 0.3 * Math.min(1, k) : 0.42 * 0.75 ** (wave.done - h - 1)), h === wave.done ? 1.7 : 1.1, h]);
        if (!wave.over && next <= wave.w.max && !still) { const e = k * (2 - k) * 0.5 + k * 0.5; list.push([radii[next - 1] + (radii[next] - radii[next - 1]) * e, 0.95, 2.4, next]); } else if (wave.over && next <= wave.w.max) list.push([radii[next], 0.16, 1, next]); light.ring(list);
        let row = 0; for (const t of wave.tags) if (t.tag.mesh.visible && wall) { const far = face.at(light.mid); v.copy(light.mid).addScaledVector(face.u, -far * (0.085 + 0.044 * row++)); t.tag.place(face, v); t.tag.mesh.material.opacity = Math.min(1, (now - t.at) / 180) * (t.next ? 0.8 : 1); }
        else if (t.tag.mesh.visible) { face.at(light.mid); v.copy(light.mid).addScaledVector(face.r, t.x).addScaledVector(face.u, t.y); t.tag.place(face, v); t.tag.mesh.material.opacity = Math.min(1, (now - t.at) / 180) * (t.next ? 0.8 : 1); }
      },
      paint(shown) { if (wave?.masks) Object.assign(shown, wave.masks); },
      undo() { if (!wave) return false; drop(); kit.cue('undo'); return true; },
      bar() {
        if (!wave) return { text: `Hit a ${W.one}`, sub: kit.kind() === 'mouse' ? 'Click one, and the wave starts' : 'Punch it, or point at it and press' };
        const { w, done, over } = wave, n = reached(w, done); if (!over) return { text: done ? `${plural(done, HOPS)}: ${plural(n, W.one)}` : kit.nameOf(wave.id) || 'Hit', sub: done > 1 ? countsText(w, done, HOPS) : done ? `From ${kit.nameOf(wave.id) || `this ${W.one}`}` : 'The wave runs along its links', keys: [{ id: 'stop', label: 'Stop', icon: 'MinusCircleOutline', tip: 'Freeze the wave here', do: () => freeze() }] };
        const again = { id: 'again', label: 'Again', icon: 'Refresh', tip: `The same ${W.one} once more`, do: () => hit(wave.start, wave.src) }; if (!w.max) return { text: 'No links here', sub: `This ${W.one} has none ${W.at}`, keys: [again] };
        return { text: `${plural(done, HOPS)}: ${n.toLocaleString('en-US')} of ${plural(w.all, W.one)}`, sub: done > 1 ? countsText(w, done, HOPS) : `From ${kit.nameOf(wave.id) || `this ${W.one}`}${wall ? ', in either direction' : ''}`, keys: [{ id: 'keep', label: 'Keep as selection', icon: 'Check', tip: `Select the hit ${W.one} and all the wave has reached`, do: keep }, { id: 'more', label: `One more ${HOPS}`, icon: 'Plus', off: done >= w.max ? `Nothing further is linked ${W.at}` : null, do: more }, again] };
      },
      get wave() { return wave && { start: wave.start, done: wave.done, max: wave.w.max, counts: wave.w.counts, over: wave.over, all: wave.w.all, at: wave.w.at }; }, // for the tests
      stop() { drop(); },
    };
  },
};
