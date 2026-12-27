// The light blade: cut links on the screen and see which nodes lose their way to the chosen one. The document never changes; the
// cuts live here, by the key of the curve, and go with the power. Where the blade is in the hand: _hold.js.
import { hops, nearOf } from '../powers.js';
import { bareFist, drop, effect, glow, short, strips } from './_fx.js';
import { createPaths, inSchema, terms } from './_schema.js';
import { createHold, steady, sword } from './_hold.js';

const REST = 0.9, MOST = 6, STUB = 0.12;       // metres: at rest, at most, and before a panel, which it may not cover
const CUTS = { controller: 3.8, hand: 2.6 };   // radians per second: a swing. Pointing at something is slower, and nobody points with a fist
const APART = 0.6, FALL = 0.07;                // seconds: the halves shrink away, and the dark goes from one node to the next
const FAN = 0.05, LOOP = 0.5;                  // how far a link leaves the straight way for each one beside it, and a link to itself, in the space of the graph: a little more than view.js bends them
const BLUE = [0.33, 0.8, 1], HOT = [1, 0.56, 0.18], PALE = [1, 0.84, 0.55], SPARKS = 420, TRAIL = 16;
const HOLDS = { left: createHold(), right: createHold() }; // a hand that has learned its line keeps it for the next time
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

// ---------- the cut, plain numbers so that it can be tested ----------
/** A triangle, ready to be asked what goes through it. */
export function triangle(a, b, c) {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], ee = dot(e, e), ef = dot(e, f), ff = dot(f, f);
  return { a, e, f, n, ee, ef, ff, d: ee * ff - ef * ef, size: Math.sqrt(dot(n, n)) };
}
/** Where the line from p to q goes through the triangle, 0..1, or -1. Most lines lie on one side of it, and are done after two products. */
export function through(T, px, py, pz, qx, qy, qz) {
  const { a, e, f, n } = T, s = (px - a[0]) * n[0] + (py - a[1]) * n[1] + (pz - a[2]) * n[2], r = (qx - a[0]) * n[0] + (qy - a[1]) * n[1] + (qz - a[2]) * n[2]; if (s > 0 === r > 0 || !(T.d > 1e-14)) return -1;
  const t = s / (s - r), x = px + (qx - px) * t - a[0], y = py + (qy - py) * t - a[1], z = pz + (qz - pz) * t - a[2], xe = x * e[0] + y * e[1] + z * e[2], xf = x * f[0] + y * f[1] + z * f[2], u = (T.ff * xe - T.ef * xf) / T.d, v = (T.ee * xf - T.ef * xe) / T.d;
  return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 ? t : -1;
}
/** What a blade sweeps on its way from one place to the next, as triangles. Blades: { o, d, len }. A wide step is cut in slices, so its far edge is an arc. */
export function sweep(from, to, put = p => p) {
  const dot = Math.min(1, from.d[0] * to.d[0] + from.d[1] * to.d[1] + from.d[2] * to.d[2]), ang = Math.acos(Math.max(-1, dot)), steps = Math.max(1, Math.ceil(ang / 0.1)), out = []; let was = null;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, w = ang > 1e-3 ? [Math.sin((1 - k) * ang) / Math.sin(ang), Math.sin(k * ang) / Math.sin(ang)] : [1 - k, k], len = from.len + (to.len - from.len) * k, o = [0, 1, 2].map(q => from.o[q] + (to.o[q] - from.o[q]) * k), base = put(o), tip = put(o.map((v, q) => v + (from.d[q] * w[0] + to.d[q] * w[1]) * len));
    if (was) out.push(triangle(was.base, was.tip, tip), triangle(was.base, tip, base)); was = { base, tip };
  }
  return out;
}
/** The nodes that had a way to `from` and have none any more. */
export function lostOf(G, from, cut, near = nearOf(G)) { const was = hops(near, [from]), now = hops(near, [from], cut), out = []; for (let i = 0; i < was.length; i++) if (was[i] >= 0 && now[i] < 0) out.push(i); return out; }

const BEAM_VS = 'varying vec3 vP; void main() { vec4 p = modelMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }';
// Light in the air: how near the look through this pixel comes to the line of the blade. It is right from every side, also along the blade.
const BEAM_FS = /* glsl */`uniform vec3 uA, uB, uTint; uniform float uPower, uWide; varying vec3 vP;
void main() { vec3 o = cameraPosition, d = normalize(vP - o), u = uB - uA, w = o - uA; float a = max(dot(u, u), 1e-8), b = dot(u, d), c = dot(u, w), e = dot(d, w), D = a - b * b, s = clamp(D > 1e-7 ? (c - b * e) / D : 0., 0., 1.); vec3 p = uA + u * s; float t = max(0., dot(p - o, d)), r = length(o + d * t - p) / uWide;
  float core = 1. - smoothstep(0.09, 0.15, r), halo = 1. - smoothstep(0.15, 0.36, r), soft = pow(max(0., 1. - r), 2.2); vec3 col = uTint * (halo * 0.85 + soft * 0.5); col = mix(col, vec3(0.93, 0.99, 1.), core); float k = max(core, max(halo * 0.75, soft * 0.35)); if (k < 0.006) discard; gl_FragColor = vec4(col, k) * uPower; }`;
const TRAIL_VS = 'attribute float aAge; varying float vA; varying float vS; attribute float aSide; void main() { vA = aAge; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const TRAIL_FS = 'uniform vec3 uTint; varying float vA, vS; void main() { float a = vA * vA * (0.06 + 0.5 * vS * vS); gl_FragColor = vec4(uTint * a, a * 0.5); }';
const SPARK_VS = 'attribute vec3 aFly; attribute float aBorn; uniform float uNow; varying float vK; void main() { float t = uNow - aBorn; vK = t < 0. ? 0. : 1. - t / (0.35 + 0.3 * fract(aBorn * 91.7 + position.x * 53.)); vec3 p = position + aFly * t * (1. - 0.6 * t) - vec3(0., 0.55 * t * t, 0.); vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = vK > 0. ? projectionMatrix * q : vec4(2., 2., 2., 1.); gl_PointSize = min(26., (4. + 9. * vK) * 1.5 / max(0.3, -q.z)); }';
const SPARK_FS = 'varying float vK; void main() { float d = length(gl_PointCoord - 0.5) * 2.; if (d > 1.) discard; float a = pow(1. - d, 1.4) * min(1., vK * 2.); gl_FragColor = vec4(mix(vec3(1., 0.45, 0.1), vec3(1., 0.95, 0.8), vK * (1. - d)) * a * 1.5, a * 0.4); }';
const MARK_VS = 'uniform vec3 uAt; uniform float uR; varying vec2 vQ; void main() { vec3 c = (modelMatrix * vec4(uAt, 1.)).xyz, f = normalize(cameraPosition - c), r = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, r); vQ = position.xy * 2.; gl_Position = projectionMatrix * viewMatrix * vec4(c + (r * vQ.x + u * vQ.y) * uR, 1.); }';
const MARK_FS = 'uniform float uNow; varying vec2 vQ; void main() { float d = length(vQ), w = fwidth(d) * 1.2, ring = smoothstep(0.045 + w, 0.045, abs(d - 0.80)), a = fract(atan(vQ.y, vQ.x) / 6.2831853 * 4. + uNow * 0.12), arc = smoothstep(0.045 + w, 0.045, abs(d - 0.94)) * step(a, 0.62), soft = 0.30 * exp(-24. * (d - 0.84) * (d - 0.84)) * step(d, 1.); float k = max(max(ring, arc * 0.8), soft * smoothstep(1., 0.9, d)); if (k < 0.01) discard; gl_FragColor = vec4(vec3(1., 0.80, 0.40) * k, k); }';

export default {
  name: 'blade', label: 'Light blade', icon: 'VectorPolyline', line: 'Cut links and see which nodes lose their way in.',
  how: { controller: 'Swing through the links, or hold the trigger and draw. Press a node to choose another one.', hand: 'Make a fist and swing it through the links, or hold a pinch and draw. Pinch a node to choose another one.', mouse: 'Press and draw across the links. Click a node to choose another one.' },
  schema: { line: 'Cut links or types and see what is cut off. Only in the picture.', needs: kit => (kit.S.G.curves.some(c => c.a !== c.b) ? null : 'There are no links here to cut'),
    how: { controller: 'Swing through the links, or hold the trigger and draw. Press a type to ask who loses the way to it.', hand: 'Make a fist and swing it through the links, or hold a pinch and draw. Pinch a type to ask who loses the way to it.', mouse: 'Press and draw across the links. Click a type to ask who loses the way to it.' } },
  needs: kit => (kit.S.G.curves.some((c, k) => c.a !== c.b && !kit.S.G.curveHidden?.[k] && !kit.S.G.hidden[c.a] && !kit.S.G.hidden[c.b]) ? null : 'There are no links on your canvas to cut'),
  start(kit) {
    const { THREE, S, view, head } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), d = V(), o = V(), q = new THREE.Quaternion(), still = () => !!kit.prefs.reduceMotion;
    const cut = new Set(), done = [], undone = [], parts = []; // cut: keys of curves. done: one list of keys for each swing. parts: links that come apart, or together again
    const wall = inSchema(kit), W = terms(kit), paths = wall ? createPaths(kit) : null, struck = new Set(), spot = (i, out) => kit.drawn(i, out), a3 = V(); let types = false; // in the schema a blade can also cut a whole type: struck holds their ids
    let G = null, near = null, chosen = -1, lost = [], dark = new Map(), depth = null, clock = 0, swing = null, quietAt = 0, humAt = -9, cueAt = -9, boomAt = -9, told = 0, waves = false;
    let press = null, drag = null, from = null, was = null, speed = 0, len = 0, reachAt = -9, lit = false, fistAt = -9, spark = 0; const now = { o: [0, 0, 0], d: [0, 0, -1], len: 0 };

    const beam = effect(THREE, kit.scene, new THREE.CylinderGeometry(1, 1, 1, 12, 1).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uA: { value: V() }, uB: { value: V() }, uTint: { value: new THREE.Color().setRGB(...BLUE, '') }, uPower: { value: 1 }, uWide: { value: 0.042 } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, side: THREE.BackSide, ...glow(THREE) }), 5);
    const tg = new THREE.BufferGeometry(), tp = new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3), ta = new THREE.BufferAttribute(new Float32Array(TRAIL * 2), 1), index = []; for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    tg.setAttribute('position', tp); tg.setAttribute('aAge', ta); tg.setAttribute('aSide', new THREE.BufferAttribute(Float32Array.from({ length: TRAIL * 2 }, (_, i) => i % 2), 1)); tg.setIndex(index);
    const trail = effect(THREE, kit.scene, tg, new THREE.ShaderMaterial({ uniforms: { uTint: beam.material.uniforms.uTint }, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, side: THREE.DoubleSide, ...glow(THREE) }), 5), path = [];
    const sg = new THREE.BufferGeometry(), sp = ['position', 'aFly'].map(() => new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)), born = new THREE.BufferAttribute(new Float32Array(SPARKS).fill(-99), 1); sg.setAttribute('position', sp[0]); sg.setAttribute('aFly', sp[1]); sg.setAttribute('aBorn', born);
    const sparks = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { uNow: { value: 0 } }, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, ...glow(THREE) })); sparks.frustumCulled = false; sparks.renderOrder = 6; sparks.raycast = () => {}; kit.graph.add(sparks);
    const mark = effect(THREE, kit.graph, new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { uAt: { value: V() }, uR: { value: 0.1 }, uNow: { value: 0 } }, vertexShader: MARK_VS, fragmentShader: MARK_FS, depthTest: false, ...glow(THREE) }), 5), halves = strips(THREE, kit.graph, 400, head.pos, 5);

    let offs = null; const cutNow = () => { if (offs) return offs; offs = new Set(); for (const key of cut) { const k = G.curveIndex.get(key); if (k !== undefined) offs.add(k); } return offs; }; // made again after each change of `cut`
    const nameOf = () => (chosen < 0 ? '' : short(kit.nameOf(G.nodes[chosen].id)) || 'this node');
    /** Who is lost now. The dark spreads from the cuts, one link after the other. */
    function reckon() {
      const before = lost.length, off = cutNow(); lost = chosen < 0 ? [] : lostOf(G, chosen, off, near); const in_ = new Set(lost), ends = []; for (const key of cut) { const c = G.curves[G.curveIndex.get(key)]; if (c) for (const i of [c.a, c.b]) if (in_.has(i)) ends.push(i); }
      depth = hops(near, new Set(ends), off); for (const i of [...dark.keys()]) if (!in_.has(i)) dark.delete(i); for (const i of lost) if (!dark.has(i)) dark.set(i, clock + (still() ? 0 : 0.12 + Math.min(9, Math.max(0, depth[i])) * FALL)); waves = lost.length > 0;
      if (lost.length > before && clock - boomAt > 0.4) { boomAt = clock; kit.cue('boom', { src: srcId }, { at: undefined }); } kit.repaint(); kit.touch();
    }
    let srcId = null;
    function load() { if (G === S.G) return; G = S.G; near = nearOf(G); for (const key of cut) if (!G.curveIndex.has(key)) cut.delete(key); offs = null; if (chosen < 0 || chosen >= G.nodes.length || G.hidden[chosen]) choose(first()); else reckon(); }
    function first() { // what is selected, or what has the most links
      const id = S.sel.last?.kind !== 'edge' && S.sel.nodes.has(S.sel.last?.id) ? S.sel.last.id : [...S.sel.nodes][0], i = G.index.get(id) ?? G.index.get(G.groupOf.get(id)); if (i !== undefined && !G.hidden[i]) return i;
      let best = -1, most = -1; near.forEach((l, k) => { if (!G.hidden[k] && l.length > most) { most = l.length; best = k; } }); return best;
    }
    function choose(i) { chosen = i; lost = []; dark.clear(); reckon(); }

    /** Parts the curve k at p, a point in the space of the graph. */
    function part(k, p, seg = 4) {
      const c = G.curves[k]; if (cut.has(c.key)) return false; cut.add(c.key); offs = null; if (!swing) { swing = []; done.push(swing); undone.length = 0; } swing.push(c.key); if (still()) return true;
      if (parts.length > 90) return true; parts.push({ k, key: c.key, p, t: 0, back: false, seg }); for (let i = 0; i < 9; i++) { const n = spark++ % SPARKS, a = Math.random() * 6.283, y = Math.random() * 1.6 - 0.5, r = 0.12 + Math.random() * 0.3; sp[0].setXYZ(n, ...p); sp[1].setXYZ(n, Math.cos(a) * r, y * 0.4, Math.sin(a) * r); born.setX(n, clock); } sp[0].needsUpdate = sp[1].needsUpdate = born.needsUpdate = true; return true;
    }
    const ends = V(), put = p => kit.inGraph(ends.fromArray(p), v).toArray();
    /** Everything that the blade crossed on its way from one place to the other. */
    function cross(a, b) {
      const T = sweep(a, b, put), pos = S.pos, hid = G.curveHidden, box = [0, 1, 2].flatMap(x => { const all = T.flatMap(t => [t.a[x], t.a[x] + t.e[x], t.a[x] + t.f[x]]); return [Math.min(...all), Math.max(...all)]; }); let n = 0;
      const beside = (i, j, room) => { for (let x = 0; x < 3; x++) { const p = pos[i + x], q = pos[j + x]; if ((p < q ? q : p) < box[x * 2] - room || (p < q ? p : q) > box[x * 2 + 1] + room) return true; } return false; }; // most links are nowhere near the blade
      const says = p => { if (clock - cueAt > 0.05) { cueAt = clock; kit.cue('cut', { src: srcId }, { at: kit.graph.localToWorld(w.fromArray(p)).toArray(), pitch: Math.min(1, swing.length / 12) }); } };
      if (types) for (let i = 0; i < G.nodes.length; i++) { // through the disc of a type: a short piece across the way of the blade
        spot(i, a3); const r = view.radius(i); if (struck.has(G.nodes[i].id) || a3.x < box[0] - r || a3.x > box[1] + r || a3.y < box[2] - r || a3.y > box[3] + r || a3.z < box[4] - r || a3.z > box[5] + r) continue;
        for (const t of T) { const s = r / (t.size || 1); if (through(t, a3.x - t.n[0] * s, a3.y - t.n[1] * s, a3.z - t.n[2] * s, a3.x + t.n[0] * s, a3.y + t.n[1] * s, a3.z + t.n[2] * s) < 0) continue; strike(i); n++; says([a3.x, a3.y, a3.z]); break; }
      }
      else if (wall) for (let k = 0, B = paths.box, A = paths.at; k < G.curves.length; k++) { // the long ones follow the wall, so each is looked at piece by piece
        const b = k * 6; if (B[b] > box[1] || B[b + 3] < box[0] || B[b + 1] > box[3] || B[b + 4] < box[2] || B[b + 2] > box[5] || B[b + 5] < box[4] || hid?.[k] || cut.has(G.curves[k].key)) continue; let at = null, seg = 0;
        for (let i = 0, o = paths.first(k); i < paths.pieces && !at; i++, o += 3) for (const t of T) { const u = through(t, A[o], A[o + 1], A[o + 2], A[o + 3], A[o + 4], A[o + 5]); if (u >= 0) { at = [0, 1, 2].map(x => A[o + x] + (A[o + 3 + x] - A[o + x]) * u); seg = i; break; } }
        if (at && part(k, at, seg)) { n++; says(at); }
      }
      else for (let k = 0; k < G.curves.length; k++) {
        const c = G.curves[k]; if (hid?.[k] || G.hidden[c.a] || G.hidden[c.b]) continue; const i = c.a * 3, j = c.b * 3, bent = c.a === c.b || c.slots > 1 && c.slot !== (c.slots - 1) / 2; if (beside(i, j, c.a === c.b ? LOOP : bent ? FAN * c.slots : 0) || cut.has(c.key)) continue; let at = null;
        if (!bent) { for (const t of T) { const u = through(t, pos[i], pos[i + 1], pos[i + 2], pos[j], pos[j + 1], pos[j + 2]); if (u >= 0) { at = [0, 1, 2].map(x => pos[i + x] + (pos[j + x] - pos[i + x]) * u); break; } } }
        else if (T.some(t => { const s = x => ((pos[x] - t.a[0]) * t.n[0] + (pos[x + 1] - t.a[1]) * t.n[1] + (pos[x + 2] - t.a[2]) * t.n[2]) / (t.size || 1), x = s(i), y = s(j); return x > 0 !== y > 0 || Math.min(Math.abs(x), Math.abs(y)) < 0.25; })) { // only near the blade it is worth to follow the bend
          let p = kit.local(view.linkPoint(k, 0, w), v).toArray(); for (let s = 1; s <= 8 && !at; s++) { const r = kit.local(view.linkPoint(k, s / 8, w), v).toArray(); for (const t of T) { const u = through(t, ...p, ...r); if (u >= 0) { at = p.map((x, y) => x + (r[y] - x) * u); break; } } p = r; }
        }
        if (at && part(k, at)) { n++; if (clock - cueAt > 0.05) { cueAt = clock; kit.cue('cut', { src: srcId }, { at: kit.graph.localToWorld(w.fromArray(at)).toArray(), pitch: Math.min(1, swing.length / 12) }); } }
      }
      if (n) reckon(); return n;
    }
    /** Cuts a type out, with all its links. */
    function strike(i) {
      const { id } = G.nodes[i]; if (!swing) { swing = []; done.push(swing); undone.length = 0; } struck.add(id); swing.push({ type: id }); for (const { k } of near[i]) { const first = G.curves[k].a === i, s = first ? 1 : paths.pieces - 1, o = paths.first(k) + s * 3; part(k, [paths.at[o], paths.at[o + 1], paths.at[o + 2]], first ? 0 : paths.pieces - 1); } marks();
    }
    const marks = () => { if (wall) kit.tint(struck.size ? G.nodes.map(n => (struck.has(n.id) ? '#e0702a' : null)) : null); }, counted = (l, word) => { const t = l.filter(k => k.type).length, m = l.length - t; return [t ? plural(t, 'type') : '', m || !t ? plural(m, 'link') : ''].filter(Boolean).join(' and ') + word; };
    function undo() {
      swing = null; const list = done.pop(); if (!list) { kit.refuse('Nothing is cut'); return true; } undone.push(list); offs = null; for (const key of list) { if (key.type) { struck.delete(key.type); continue; } cut.delete(key); const k = G.curveIndex.get(key), old = parts.find(p => p.key === key); if (k === undefined || still()) continue; if (old) { old.back = true; continue; } if (parts.length > 90) continue; const m = kit.inGraph(view.linkPoint(k, 0.5, w), v).toArray(); parts.push({ k, key, p: m, t: APART, back: true, seg: 4 }); }
      marks(); reckon(); kit.cue('undo', { src: srcId }); kit.say(`Joined ${counted(list, ' again')}`); return true;
    }
    function redo() {
      swing = null; const list = undone.pop(); if (!list) { kit.refuse('No cut to make again'); return true; } const rest = [...undone]; swing = []; done.push(swing); for (const key of list) { if (key.type) { struck.add(key.type); swing.push(key); continue; } const k = G.curveIndex.get(key); if (k !== undefined) { const old = parts.findIndex(p => p.key === key); if (old >= 0) parts.splice(old, 1); part(k, kit.inGraph(view.linkPoint(k, 0.5, w), v).toArray()); } } swing = null; undone.length = 0; undone.push(...rest); marks(); reckon(); kit.cue('redo', { src: srcId }); kit.say(`Cut ${counted(list, ' again')}`); return true;
    }
    function selectLost() { const ids = lost.map(i => G.nodes[i].id), name = nameOf(); if (!ids.length) return; kit.stop('close'); void kit.run({ cmd: 'select.only', args: { nodes: ids } }); kit.say({ text: `Selected the ${plural(ids.length, W.one)} that lost ${ids.length === 1 ? 'its' : 'their'} way to ${name}. Every link is back.`, ms: 6000 }); }

    /** The hand that holds it: the main one, or the only one. */
    const holder = () => { const l = kit.sources(); return (drag || press) && l.find(s => s.id === (drag || press).src) || l.find(s => s.hand === kit.prefs.mainHand && s.kind !== 'mouse') || l[0] || null; };
    const L = { p: [0, 0, 0], q: [0, 0, 0, 1], palm: [0, 0, 0], o: [0, 0, 0], d: [0, 0, -1] }; // the wrist and the line out of it
    /** Where it starts and points to. False: this hand has no blade now. */
    function aim(s, dt) {
      if (!s?.tracked) return false; const mine = press?.src === s.id || drag?.src === s.id;
      if (s.kind === 'mouse') { o.fromArray(s.ray.o); d.fromArray(s.ray.d); return true; }
      const real = kit.prefs.blade === 'sword'; if (s.kind === 'controller') { if (!real || !s.grip) { o.fromArray(s.ray.o); d.fromArray(s.ray.d); return true; } sword('controller', s.hand, s.grip, null, L.o, L.d); o.fromArray(L.o); d.fromArray(L.d); return true; }
      const j = kit.hands.slots[s.id]?.hand.joints?.wrist, hold = HOLDS[s.hand] || HOLDS.right; if (!j?.visible || !kit.palm(s, w)) { hold.lost(); return false; } j.getWorldQuaternion(q).toArray(L.q); v.setFromMatrixPosition(j.matrixWorld).toArray(L.p); w.toArray(L.palm);
      if (kit.shape(s) === 'fist') fistAt = clock; hold.learn(L, s.ray, { shape: kit.shape(s), pinch: !!s.buttons?.[0]?.pressed, dt }); if (!mine && clock - fistAt > 0.25) return false; // an open hand holds nothing
      if (real) sword('hand', s.hand, L, L.palm, L.o, L.d); else hold.line(L, L.palm, L.o, L.d); if (lit && was) { steady(now.o, L.o, 0.008); steady(now.d, L.d, 0.014); } else { now.o = [...L.o]; now.d = [...L.d]; } o.fromArray(now.o); d.fromArray(now.d).normalize(); return true; // joints tremble, and two metres further on that shows
    }
    function frame(dt) {
      clock += dt; load(); paths?.frame(dt); const s = holder(), has = aim(s, dt), id = s?.id ?? null; if (id !== srcId) { srcId = id; was = null; }
      if (press && !drag && !(s?.buttons?.[0]?.pressed) && clock - press.at > 0.05) press = null;
      if (has && !lit) { was = null; len = still() ? REST : 0; if (s.kind !== 'mouse') kit.cue('whoosh', { src: id }); } lit = has;
      if (has) {
        const mouse = s.kind === 'mouse', real = !mouse && kit.prefs.blade === 'sword', busy = s.kind === 'controller' && kit.shape(s) === 'fist'; // that hand carries the graph
        let far; if (wall) { w.copy(o).sub(kit.graph.getWorldPosition(w)); const b = w.dot(d), R = kit.space.inside * kit.pose.scale * kit.pose.out * 1.3; far = THREE.MathUtils.clamp(-b + Math.sqrt(Math.max(0, b * b - w.lengthSq() + R * R)), REST, 12); } else far = THREE.MathUtils.clamp(kit.graph.getWorldPosition(w).distanceTo(o) + kit.space.size * kit.pose.scale, REST, MOST); // the far side of the graph
        if (was) { const a = v.fromArray(was.d).angleTo(d); speed += ((a > 0.7 ? 0 : a / Math.max(dt, 0.004)) - speed) * 0.6; } const limit = CUTS[s.kind] || Infinity, panel = s.hit?.on === 'panel' && !real && !bareFist(kit, s) && !drag && speed < limit, fast = !busy && speed > limit; // a swing goes on past a panel
        if (fast || drag || press) reachAt = clock; const early = busy || panel ? 0 : THREE.MathUtils.smoothstep(speed, limit * 0.4, limit * 0.8), goal = mouse ? far : panel ? STUB : clock - reachAt < 0.3 ? far : REST + (far - REST) * early;
        const grow = len < REST && goal >= REST ? REST / 0.25 * dt : 0; len = still() ? goal : grow ? Math.min(goal, len + grow) : len + (goal - len) * (1 - Math.exp(-dt * (goal > len ? 26 : 7))); o.toArray(now.o); d.toArray(now.d); now.len = len;
        const last = from ? { o: from.o, d: from.d, len } : was; if (last && (drag || fast)) { if (!swing && clock - humAt > 0.35) { humAt = clock; kit.cue('whoosh', { src: id }, { pitch: Math.min(1, speed / 14) }); } cross(last, now); quietAt = clock; } from = null; if (swing && !drag && clock - quietAt > 0.3) swing = null;
        was = { o: [...now.o], d: [...now.d], len }; if (press && press.src === id) press.from ||= was;
        // The mouse has no place in the room, so its blade comes from below and ends where the pointer meets the graph.
        const A = beam.material.uniforms.uA.value.copy(o), B = beam.material.uniforms.uB.value.copy(d).multiplyScalar(mouse && wall ? far * 0.8 : mouse ? Math.max(1, far - kit.space.size * kit.pose.scale) : len).add(o); if (mouse) A.add(w.set(0.32, -0.42, -0.7).applyQuaternion(head.q));
        beam.position.copy(A).add(B).multiplyScalar(0.5); v.subVectors(B, A); const long = v.length() || 1e-3; beam.quaternion.setFromUnitVectors(w.set(0, 0, 1), v.divideScalar(long)); beam.scale.set(0.05, 0.05, long + 0.09); beam.material.uniforms.uPower.value = panel ? 0.5 : mouse && !drag ? 0.45 : busy ? 0.4 : 1;
        const bright = drag || fast ? 1 : 0; path.unshift({ a: A.toArray(), b: B.toArray(), t: clock, k: bright }); path.length = Math.min(path.length, TRAIL);
      } else { speed = 0; was = null; len = 0; path.length = 0; if (swing && !drag) swing = null; }
      const ray = has && s.hit?.on !== 'panel' && kit.hands.slots?.[s.id]?.beam?.material?.uniforms?.power; if (ray) ray.value = kit.prefs.blade === 'sword' && !bareFist(kit, s) ? Math.min(ray.value, 0.25) : 0; /* two lines out of one hand are one too many, but a sword does not show what a press meets */ beam.visible = has && len > 0.02; let on = false; for (let i = 0; i < TRAIL; i++) { const p = path[Math.min(i, path.length - 1)]; if (!p) break; const age = i < path.length ? Math.max(0, 1 - (clock - p.t) / 0.26) * p.k : 0; on ||= age > 0.02; tp.array.set(p.a, i * 6); tp.array.set(p.b, i * 6 + 3); ta.array[i * 2] = ta.array[i * 2 + 1] = age; } trail.visible = on && has && !still(); if (on) tp.needsUpdate = ta.needsUpdate = true;
      halves.begin(); const pos = S.pos; for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i], c = G.curves[p.k]; p.t += p.back ? -dt * 1.8 : dt; if (!c || c.key !== p.key || p.t > APART || p.t < 0) { parts.splice(i, 1); if (p.back) kit.repaint(); continue; }
        const u = p.t / APART, k = p.back ? u : 1 - (1 - u) ** 2.2, dim = Math.min(1, (1 - u) * 2.5); for (const e of c.a === c.b ? [c.a] : [c.a, c.b]) { const o = wall ? paths.first(p.k) + (e === c.a ? Math.max(0, p.seg - 1) : Math.min(paths.pieces, p.seg + 2)) * 3 : e * 3, from = wall ? paths.at : pos, end = [from[o], from[o + 1], from[o + 2]], /* on the wall only the part near the cut shrinks, for the rest goes round a corner */ tip = p.p.map((x, y) => x + (end[y] - x) * k); halves.add(tip, end, p.back ? BLUE : HOT, 0.0032, dim, dim * 0.55); halves.add(tip, tip, p.back ? BLUE : PALE, 0.0068, dim); }
      } halves.end();
      if (waves) { let n = 0; for (const t of dark.values()) if (t <= clock) n++; if (n !== told) { told = n; kit.repaint(); } if (n === dark.size) waves = false; } else told = dark.size;
      sparks.material.uniforms.uNow.value = mark.material.uniforms.uNow.value = still() ? 0 : clock; mark.visible = chosen >= 0 && !G.hidden[chosen]; if (mark.visible) { spot(chosen, mark.material.uniforms.uAt.value); mark.material.uniforms.uR.value = view.radius(chosen) * kit.pose.scale * 1.75; }
    }
    G = null; load();
    return {
      frame, undo, redo, get again() { return undone.length > 0; }, hide: [beam, trail],
      intent(i) {
        const hit = i.hit;
        if (i.type === 'press') { if (hit?.on !== 'panel' && !(i.kind === 'hand' && bareFist(kit, kit.source(i.src)))) press = { src: i.src, at: clock, from: was && srcId === i.src ? { o: [...was.o], d: [...was.d] } : null }; return false; }
        if (i.type === 'tap') { press = null; if (['node', 'badge'].includes(hit?.on) && !(i.kind === 'hand' && bareFist(kit, kit.source(i.src)))) { const k = G.index.get(hit.id); if (k !== undefined && k !== chosen) { choose(k); kit.cue('select', i); } } return true; }
        if (i.type !== 'drag') return false; if (drag?.id === i.id) { if (i.phase !== 'move') { drag = press = swing = null; } return true; }
        if (i.phase !== 'start' || !['turn', 'node', 'badge'].includes(i.verb) || drag || i.kind !== 'mouse' && kit.sources().some(s => s.hand === kit.prefs.mainHand && s.tracked && s.kind === i.kind) && i.hand !== kit.prefs.mainHand) return false; // the other hand still turns the graph
        drag = { id: i.id, src: i.src }; from = i.kind === 'mouse' ? { o: i.from.o, d: i.from.d } : press?.from || null; swing = null; return true;
      },
      paint(shown) {
        if (G !== S.G) return; const off = cutNow(); if (off.size || parts.length) { const all = new Uint8Array(G.curves.length); if (shown.curveHidden) all.set(shown.curveHidden); for (const k of off) all[k] = 1; for (const p of parts) if (p.back) all[p.k] = 1; shown.curveHidden = all; }
        if (struck.size) { const d = new Uint8Array(G.nodes.length); for (const id of struck) d[G.index.get(id)] = 1; shown.peel = d; } /* a type that was cut leaves its outline */ if (!dark.size) return; const copy = (from, n) => { const a = new Uint8Array(n); if (from) a.set(from); return a; }, dim = shown.dim = copy(shown.dim, G.nodes.length), halo = shown.halo = copy(shown.halo, G.nodes.length), curves = shown.dimCurves = copy(shown.dimCurves, G.curves.length); // a swing paints in every frame, so plain loops
        for (const [i, t] of dark) if (t <= clock) { dim[i] = 1; halo[i] = 0; for (const l of near[i]) curves[l.k] = 1; }
      },
      bar() {
        const n = cut.size, m = lost.length, name = nameOf(); if (wall) { const others = m - (chosen >= 0 ? lost.filter(i => struck.has(G.nodes[i].id)).length : 0); return { text: n || struck.size ? `${struck.size ? `${plural(struck.size, 'type')} and ` : ''}${plural(n, 'link')} cut` : 'Nothing is cut', sub: n || struck.size ? `${others ? plural(others, struck.size ? 'other type' : 'type') : struck.size ? 'No other type' : 'No type'} lost the way to ${name}. Only in the picture` : `Who loses the way to ${name}? Only in the picture`, keys: [
          { id: 'mend', label: 'Mend', icon: 'VectorLink', tip: 'Join the last cut again', off: done.length ? null : 'Nothing is cut', do: undo }, { id: 'types', label: types ? '\u00a0Cut links\u00a0' : '\u00a0Cut types\u00a0', icon: types ? 'VectorPolyline' : 'GraphOutline', tip: types ? 'The blade goes through types and cuts links' : 'The blade cuts whole types, with all their links', do: () => { types = !types; swing = null; kit.touch(); } },
          { id: 'pick', label: m ? `\u00a0Select the ${m.toLocaleString('en-US')}\u00a0` : '\u00a0Select them\u00a0', icon: 'SelectGroup', tip: 'Keep the types that lost their way as the selection', off: m ? null : 'No type lost its way', do: selectLost }] }; } return { text: n ? `${plural(n, 'link')} cut` : 'No link is cut', sub: n ? `${m ? plural(m, 'node') : 'No node'} lost ${m === 1 ? 'its' : m ? 'their' : 'its'} way to ${name}, on your canvas` : `Who loses the way to ${name}? Only on your screen`,
          keys: [{ id: 'mend', label: 'Mend', icon: 'VectorLink', tip: 'Join the last cut again', off: done.length ? null : 'Nothing is cut', do: undo }, { id: 'pick', label: m ? `\u00a0Select the ${m.toLocaleString('en-US')}\u00a0` : '\u00a0Select them\u00a0', icon: 'SelectGroup', tip: 'Keep the nodes that lost their way as the selection', off: m ? null : 'No node lost its way', do: selectLost }] };
      },
      changed: (_, same) => same, // links or hidden nodes: load() counts again
      /** For the tests: what is cut and who is lost, and what the blade does now. */
      state: () => ({ types, struck: [...struck], side: holder()?.hand, cut: [...cut], lost: [...lost], chosen, len, speed, lit, dragging: !!drag, ray: holder()?.ray, grip: holder()?.grip, a: beam.material.uniforms.uA.value.toArray(), b: beam.material.uniforms.uB.value.toArray() }),
      stop() { for (const m of [beam, trail, sparks, mark, halves.mesh]) drop(m); },
    };
  },
};
