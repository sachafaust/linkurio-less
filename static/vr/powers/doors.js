// Blast doors: a heavy wall drops between two groups, and every link that would break sparks against it. A press on a spark cuts a small
// door for it. The groups are accounts, networks or types. The first wall is the one that separates best. Nothing is changed.
import { isHolder, owners } from './_facts.js';
import { bareFist, drop, effect, short, strips } from './_fx.js';
import { rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';
import { carries, createSpread, offRay, plainLink, plural, presses, selectAll } from './_engineer.js';

// ---------- groups and walls: pure --------------------------------------------------------------
const NET = /(Vpc|VPC|VirtualNetwork|GCPVpc|Network)$/, NETS = ['vpcid', 'vpc_id', 'vpcId', 'vnet_id', 'network_id', 'network'], MANY = 14;
const gone = (G, i) => !!(G.hidden[i] || G.grey?.[i]);
/** Links that a wall can stop. That something belongs to an account is no traffic, so links to the account itself do not count. */
export const counts = (G, k) => { const c = G.curves[k]; return c.a !== c.b && !G.curveHidden?.[k] && !G.curveGrey?.[k] && !gone(G, c.a) && !gone(G, c.b) && !isHolder(G.nodes[c.a]) && !isHolder(G.nodes[c.b]); };
/** Nodes without a group join the nearest one that has: what hangs on something stands on its side. */
function fill(G, keys) {
  const near = G.nodes.map(() => []); G.curves.forEach((c, k) => { if (counts(G, k)) { near[c.a].push(c.b); near[c.b].push(c.a); } }); const out = [...keys], q = []; out.forEach((k, i) => { if (k != null) q.push(i); }); for (let h = 0; h < q.length; h++) for (const j of near[q[h]]) if (out[j] == null) { out[j] = out[q[h]]; q.push(j); } return out;
}
/** The ways to divide the canvas: [{ by, keys: the group of each node or null, name: Map }]. families: { of(category), name(id) }. */
export function groupings(G, { nameOf = id => id, familyOf = c => c, familyName = f => f, picked = null } = {}) {
  const out = [], n = G.nodes.length; if (picked?.size) { const keys = G.nodes.map(d => (picked.has(d.id) ? 'mine' : 'rest')); if (new Set(keys).size === 2) out.push({ by: 'selection', keys, name: new Map([['mine', 'Your selection'], ['rest', 'Everything else']]) }); }
  const name = new Map(), own = owners(G, nameOf).map(o => { if (o) name.set(o[0], o[1]); return o?.[0] ?? null; }); if (name.size > 1) out.push({ by: 'account', keys: fill(G, own), name });
  const nets = new Map(), byId = new Map(); G.nodes.forEach((d, i) => { if (d.kind === 'node' && NET.test(d.category) && !/Interface/.test(d.category)) { byId.set(String(d.props?.id ?? d.id), i); byId.set(String(d.props?.vpcid ?? d.id), i); } });
  const own_ = new Set(byId.values()), keys = G.nodes.map((d, i) => { if (own_.has(i)) return d.id; for (const k of NETS) { const v = d.props?.[k]; if (typeof v === 'string' && v) { const at = byId.get(v); const id = at === undefined ? v : G.nodes[at].id; nets.set(id, at === undefined ? v : nameOf(id)); return id; } } return null; });
  for (const i of byId.values()) nets.set(G.nodes[i].id, nameOf(G.nodes[i].id)); if (nets.size) out.push({ by: 'network', keys: fill(G, keys), name: nets });
  const kinds = new Map(), of = G.nodes.map(d => { const f = familyOf(d.category); if (f == null) return null; kinds.set(f, familyName(f)); return f; }); if (n) out.push({ by: 'type', keys: of, name: kinds }); return out;
}
/** Each group against the rest: [{ by, key, name, other, size, rest, cross }], the best wall first: few links across, for two sides that are both large. */
export function wallsOf(G, list) {
  const out = []; let all = 0; G.nodes.forEach((_, i) => { if (!gone(G, i)) all++; }); const least = Math.max(3, all * 0.08);
  for (const g of list) {
    const size = new Map(), cross = new Map(); G.nodes.forEach((_, i) => { const k = g.keys[i]; if (k != null && !gone(G, i)) size.set(k, (size.get(k) || 0) + 1); }); G.curves.forEach((c, k) => { const a = g.keys[c.a], b = g.keys[c.b]; if (a === b || !counts(G, k)) return; for (const x of [a, b]) if (x != null) cross.set(x, (cross.get(x) || 0) + (c.count || 1)); });
    const ks = [...size.keys()], two = ks.length === 2 && [...size.values()].reduce((a, b) => a + b, 0) === all; for (const k of two ? [g.by === 'selection' ? 'mine' : ks[0]] : ks) { const s = size.get(k), rest = all - s; if (!rest) continue; const small = Math.min(s, rest), x = cross.get(k) || 0; out.push({ by: g.by, key: k, name: g.name.get(k) ?? String(k), other: two ? g.name.get(ks.find(y => y !== k)) ?? 'The rest' : 'Everything else', size: s, rest, cross: x, rank: g.by === 'selection' ? -1 : small < least ? 2 : x ? 0 : 1, score: (x + 2) / small }); }
  }
  return out.sort((a, b) => a.rank - b.rank || a.score - b.score || b.size - a.size);
}
/** Which side each node is on, 1 for the group, and the links from one side to the other. */
export function cutBy(G, list, wall) { const keys = list.find(g => g.by === wall.by).keys, side = Uint8Array.from(keys, k => (k === wall.key ? 1 : 0)), cross = [], loose = []; G.curves.forEach((c, k) => { if (side[c.a] === side[c.b]) return; if (counts(G, k)) cross.push(k); else loose.push(k); }); return { side, cross, loose }; }
/** Moves the two sides apart along dir, so that a wall fits between them. Each keeps its heights and its shape, and is pressed together only when it has to. */
export function part(rest, side, skip, dir, gap) {
  const n = side.length, s = new Float32Array(n), box = [[Infinity, -Infinity, 0, 0], [Infinity, -Infinity, 0, 0]]; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { s[i] = rest[i * 3] * dir[0] + rest[i * 3 + 1] * dir[1] + rest[i * 3 + 2] * dir[2]; if (skip(i)) continue; const b = box[side[i]]; b[0] = Math.min(b[0], s[i]); b[1] = Math.max(b[1], s[i]); b[2] += s[i]; b[3]++; lo = Math.min(lo, s[i]); hi = Math.max(hi, s[i]); }
  const mean = b => (b[3] ? b[2] / b[3] : 0), left = mean(box[1]) <= mean(box[0]) ? 1 : 0, all = box[0][3] + box[1][3] || 1, span = Math.max(0.2, hi - lo), pos = Float32Array.from(rest), wide = [0, 0];
  for (const k of [0, 1]) { const f = Math.min(0.68, Math.max(0.32, box[k][3] / all)); wide[k] = Math.min(Math.max(0, box[k][1] - box[k][0]), span * f * 1.1); } const mid = (lo + hi) / 2 + (wide[left] - wide[1 - left]) / 2;
  for (let i = 0; i < n; i++) { const k = side[i], b = box[k], own = b[1] - b[0], t = own > 1e-6 ? Math.min(1, Math.max(0, (s[i] - b[0]) / own)) : 0.5, to = k === left ? mid - gap / 2 - wide[k] * (1 - t) : mid + gap / 2 + wide[k] * t, d = to - s[i]; pos[i * 3] += dir[0] * d; pos[i * 3 + 1] += dir[1] * d; pos[i * 3 + 2] += dir[2] * d; }
  return { pos, mid, left: left === 1, wide };
}
/** Says when a closed hand comes down hard: { y, vy, fist } in metres and metres per second. Once for each time it was slow before. */
export function createSlam() {
  const all = new Map(); return function step(id, hand, now) {
    let s = all.get(id); if (!s) all.set(id, s = { ready: false, top: 0, fist: -1e9 }); if (!hand) { s.ready = false; return false; } if (hand.fist) s.fist = now; if (hand.vy > -0.5) { s.ready = true; s.top = hand.y; return false; }
    if (!s.ready || now - s.fist > 250 || hand.vy > -0.9 || s.top - hand.y < 0.12) return false; s.ready = false; return true;
  };
}

// ---------- the wall and its marks ------------------------------------------------------------------
const WALL_VS = 'varying vec3 vP, vN, vW; void main() { vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const WALL_FS = `uniform vec3 uSize, uTint, uFill; uniform float uFlash, uThin; varying vec3 vP, vN, vW; void main() { vec2 p = vec2(vP.z, vP.y), h = uSize.zy * 0.5, d = h - abs(p); float w = fwidth(p.y) + fwidth(p.x) * 0.5 + 1e-5, m = min(d.x, d.y), face = step(0.5, abs(vN.x)); if (face < 0.5) { gl_FragColor = vec4(uTint, 0.95); return; }
  float edge = 1. - smoothstep(0.010, 0.010 + w, m), glow = 0.35 * exp(-m * 16.), row = (p.y + p.x * 0.18) / (uSize.y / 5.5), bar = 1. - smoothstep(0.004, 0.004 + w * 1.4, abs(fract(row) - 0.5) * uSize.y / 5.5), hit = uFlash * exp(-(p.y + h.y) * 2.2);
  gl_FragColor = vec4(mix(uFill, uTint, clamp(edge + glow + bar * 0.45 + hit * 0.8, 0., 1.)), clamp(uThin + edge + glow * 0.8 + bar * 0.35 + hit * 0.6, 0., 0.97)); }`;
const MARK_VS = `uniform vec3 uHead; uniform float uNow; attribute vec4 aAt; attribute vec2 aKind; varying vec2 vQ; varying vec2 vKind; void main() { vec3 c = (modelMatrix * vec4(aAt.xyz, 1.)).xyz, f = normalize(uHead - c), r = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, r); vQ = position.xy * 2.; vKind = aKind; float s = max(aAt.w * length(modelMatrix[0].xyz), distance(c, uHead) * 0.0145) * (aKind.x > 0.5 ? 1.35 : 1. + 0.16 * sin(uNow * 7. + aAt.y * 40. + aAt.z * 23.)) * (1. + aKind.y * 0.5); gl_Position = projectionMatrix * viewMatrix * vec4(c + f * 0.02 + (r * vQ.x + u * vQ.y) * s, 1.); }`;
const MARK_FS = `uniform vec3 uBad, uGood, uDeep; varying vec2 vQ; varying vec2 vKind; void main() { float d = length(vQ), w = fwidth(d) + 0.01; if (d > 1.) discard; if (vKind.x > 0.5) { float ring = 1. - smoothstep(0.10, 0.10 + w, abs(d - 0.62)), hole = 1. - smoothstep(0.6, 0.6 + w, d), g = 0.4 * (1. - d); gl_FragColor = vec4(mix(uDeep, uGood, max(ring, g * (1. - hole))), max(max(ring, hole * 0.92), g)); }
  else { float x = min(abs(vQ.x - vQ.y), abs(vQ.x + vQ.y)) * 0.707, k = (1. - smoothstep(0.11, 0.11 + w, x)) * (1. - smoothstep(0.68, 0.68 + w, d)), g = 0.45 * pow(1. - d, 1.6); gl_FragColor = vec4(mix(uBad, vec3(1.), k * 0.25), max(k, g)); } if (gl_FragColor.a < 0.01) discard; }`;
const FALL = 0.34, GAP = 0.34, LEAN = 30 * Math.PI / 180, NAMES = { account: 'Account', network: 'Network', type: 'Type', selection: '' };

export default {
  name: 'doors', label: 'Blast doors', icon: 'SkillDoors', line: 'What breaks if I put a wall here?', rooms: ['graph'],
  how: { controller: 'Hold the grip and slam down for another wall. The trigger on a red X cuts a door', hand: 'Bring your fist down hard for another wall. Pinch at a red X to cut a door', mouse: 'Click a node for a wall round its group. Click a red X to cut a door' },
  needs: kit => (kit.S.G.nodes.length < 2 ? 'A wall needs at least two nodes' : wallsOf(kit.S.G, groupings(kit.S.G, { familyOf: kit.style.familyOf })).length ? null : 'All that is here belongs to one group'),
  start(kit) {
    const { THREE, S } = kit, G = S.G, V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), dark = kit.theme !== 'light', still = () => !!kit.prefs.reduceMotion, fam = new Map(kit.style.families(G).map(f => [f.id, f.label || f.id]));
    const C = dark ? { wall: '#2dd4bf', fill: '#10262a', bad: '#ff6b5e', good: '#2dd4bf', a: '#45b5cc', b: '#ee8142' } : { wall: '#148f8a', fill: '#cfe5e3', bad: '#d83a2c', good: '#0f8a7e', a: '#2f93aa', b: '#d9681f' }, RED = rgb(C.bad), TEAL = rgb(C.good), vec = hex => ({ value: new THREE.Vector3(...rgb(hex)) });
    const list = groupings(G, { nameOf: kit.nameOf, familyOf: kit.style.familyOf, familyName: f => fam.get(f) || f, picked: S.sel.nodes }), walls = wallsOf(G, list), face = createFacing(kit), lay = createSpread(kit, face), slam = createSlam(), most = G.curves.length;
    const box = effect(THREE, kit.graph, new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ uniforms: { uSize: { value: V().set(1, 1, 1) }, uTint: vec(C.wall), uFill: vec(C.fill), uFlash: { value: 0 }, uThin: { value: dark ? 0.42 : 0.5 } }, vertexShader: WALL_VS, fragmentShader: WALL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 2.2);
    const mg = new THREE.InstancedBufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); mg.setIndex([0, 1, 2, 0, 2, 3]); mg.instanceCount = 0; const at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4), kind = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2); mg.setAttribute('aAt', at); mg.setAttribute('aKind', kind);
    const marks = effect(THREE, kit.graph, mg, new THREE.ShaderMaterial({ uniforms: { uHead: { value: kit.head.pos }, uNow: { value: 0 }, uBad: vec(C.bad), uGood: vec(C.good), uDeep: vec(dark ? '#06100f' : '#ffffff') }, vertexShader: MARK_VS, fragmentShader: MARK_FS, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }), 5), lines = strips(THREE, kit.graph, most * 2 + 8, kit.head.pos, 4);
    const dir = V(), along = V(), mid = V(), up = V().set(0, 1, 0), a3 = [0, 0, 0], b3 = [0, 0, 0], c3 = [0, 0, 0]; let now = null, cut = null, plan = null, doors = new Set(), tags = [], masks = null, clock = 0, since = 0, landed = true, last = null, hot = -1, high = 1, busy = 2, undone = null;

    const links = ks => ks.reduce((s, k) => s + (G.curves[k].count || 1), 0), broken = () => cut.cross.filter(k => !doors.has(k));
    /** The links that would break, by type, the most frequent first. */
    function types() { const m = new Map(); for (const k of broken()) m.set(G.curves[k].type, (m.get(G.curves[k].type) || 0) + (G.curves[k].count || 1)); return [...m].sort((x, y) => y[1] - x[1]); }
    function drop_(wall, src, hit) {
      now = wall; cut = cutBy(G, list, wall); doors = new Set(); last = undone = null; face.update(); face.at(v.set(0, 0, 0)); const r = face.r, f = face.f; dir.copy(r).multiplyScalar(Math.cos(LEAN)).addScaledVector(f, -Math.sin(LEAN)); dir.y = 0; dir.normalize(); along.crossVectors(dir, up).normalize(); // it stands a little across, so that its face is seen
      plan = part(S.rest, cut.side, i => gone(G, i), dir.toArray(), GAP); let y0 = Infinity, y1 = -Infinity, t0 = Infinity, t1 = -Infinity; const p = plan.pos; for (let i = 0; i < G.nodes.length; i++) { if (gone(G, i)) continue; const t = p[i * 3] * along.x + p[i * 3 + 2] * along.z; y0 = Math.min(y0, p[i * 3 + 1]); y1 = Math.max(y1, p[i * 3 + 1]); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
      const H = Math.max(0.8, y1 - y0 + 0.3), D = Math.max(0.6, t1 - t0 + 0.24); mid.copy(dir).multiplyScalar(plan.mid).addScaledVector(along, (t0 + t1) / 2); mid.y = (y0 + y1) / 2; high = H; box.material.uniforms.uSize.value.set(0.035, H, D); box.geometry.dispose(); box.geometry = new THREE.BoxGeometry(0.035, H, D); box.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, up, w.crossVectors(dir, up)));
      since = clock; landed = false; busy = 2; if (hit) kit.cue('whoosh', { src }); paint(); label(); if (still()) land(src); kit.touch();
    }
    function land(src) { landed = true; kit.cue('boom', { src }, { at: v.copy(mid).applyMatrix4(kit.graph.matrixWorld).toArray(), power: 0.9, pitch: 0.1 }); kit.touch(); }
    function paint() {
      const side = cut.side, end = new Uint8Array(G.nodes.length); for (const k of cut.cross) end[G.curves[k].a] = end[G.curves[k].b] = 1; const off = new Set([...cut.cross, ...cut.loose]);
      masks = { halo: end, selNodes: new Uint8Array(G.nodes.length), dim: null, curveHidden: Uint8Array.from(G.curves, (_, k) => (G.curveHidden[k] || off.has(k) ? 1 : 0)) }; kit.tint(G.nodes.map((_, i) => (side[i] ? C.a : C.b))); kit.repaint();
    }
    function label() {
      for (const t of tags) t.tag.dispose(); tags = []; const add = (text, edge, at_, deg = 2.2) => tags.push({ tag: createTag(kit, text, { edge, deg }), at: at_, p: V() }), n = links(broken()), d = links([...doors]), top = (s, k) => ({ s, side: k }), what = NAMES[now.by];
      add(n ? `${plural(n, 'link')} would break` : d ? 'Nothing breaks' : 'No link goes through', n ? C.bad : C.good, 'low', 2.5); if (d) add(`${d} ${d === 1 ? 'has' : 'have'} a door`, C.good, 'door');
      add(`${what ? what + ': ' : ''}${short(now.name, 26)}, ${plural(now.size, 'node')}`, C.a, top(plan.left ? -1 : 1, 1)); add(`${short(now.other, 26)}, ${plural(now.rest, 'node')}`, C.b, top(plan.left ? 1 : -1, 0));
    }
    function another(src) { const good = walls.filter(x => x.rank < 2).slice(0, MANY), all = good.length > 1 ? good : walls, k = all.indexOf(now); drop_(all[(k + 1) % all.length], src, true); }
    /** A wall round the group of this node: divided as now, or else in the next way that divides it from what is here. */
    function round(i, src) {
      const from = Math.max(0, list.findIndex(g => g.by === now.by)); for (let n = 0; n < list.length; n++) { const g = list[(from + n) % list.length], hit = walls.find(x => x.by === g.by && (x.key === g.keys[i] || x.other !== 'Everything else' && g.keys[i] != null)); if (hit && hit !== now) { drop_(hit, src, true); return true; } } return false;
    }
    function door(ks, on, src) { undone = new Set(doors); for (const k of ks) { if (on) doors.add(k); else doors.delete(k); } last = G.curves[ks[0]].type; busy = 2; kit.cue(on ? 'cut' : 'drop', { src }); label(); kit.touch(); }
    /** The mark that a ray comes closest to, within so many radians. */
    function aimed(ray, cone) { let best = -1, least = cone; for (let i = 0; i < cut.cross.length; i++) { v.fromArray(at.array, i * 4).applyMatrix4(kit.graph.matrixWorld); const d = offRay(ray, v.x, v.y, v.z) / Math.max(0.3, v.distanceTo(kit.head.pos)); if (d < least) { least = d; best = i; } } return best; }
    function draw() { // from the group to the wall, and on through a door
      const p = S.pos, thin = cut.cross.length > 80 ? 0.55 : 1; lines.begin(); cut.cross.forEach((k, i) => {
        const c = G.curves[k], a = cut.side[c.a] ? c.a : c.b, b = a === c.a ? c.b : c.a; for (let x = 0; x < 3; x++) { a3[x] = p[a * 3 + x]; b3[x] = p[b * 3 + x]; } const sa = a3[0] * dir.x + a3[2] * dir.z - plan.mid, sb = b3[0] * dir.x + b3[2] * dir.z - plan.mid, t = Math.abs(sa - sb) < 1e-6 ? 0.5 : Math.min(0.97, Math.max(0.03, sa / (sa - sb))); for (let x = 0; x < 3; x++) c3[x] = a3[x] + (b3[x] - a3[x]) * t;
        const open = doors.has(k); at.setXYZW(i, c3[0], c3[1], c3[2], 0.034); kind.setXY(i, open ? 1 : 0, i === hot ? 1 : 0); if (open) { lines.add(a3, c3, TEAL, 0.0055, 0.95); lines.add(c3, b3, TEAL, 0.0055, 0.95); } else { lines.add(a3, c3, RED, 0.005 * thin, 0.6 * thin, 0.95 * thin); lines.add(c3, b3, RED, 0.002, 0.32 * thin, 0.12); }
      }); lines.end(); mg.instanceCount = cut.cross.length; at.needsUpdate = kind.needsUpdate = true;
    }
    function watch(ms) {
      for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const ok = s.tracked && kit.palm(s, v); if (!slam(s.id, ok ? { y: v.y, vy: kit.speed(s.id).y, fist: s.kind === 'hand' ? bareFist(kit, s) || kit.shape(s) === 'fist' : kit.shape(s) === 'fist' } : null, ms)) continue;
        const a = Math.atan2(v.x - kit.head.pos.x, kit.head.pos.z - v.z); let best = -1, least = 0.35; for (let i = 0; i < G.nodes.length; i++) { if (gone(G, i)) continue; kit.worldOf(i, u).sub(kit.head.pos); const d = Math.abs(Math.atan2(u.x, -u.z) - a); if (d < least) { least = d; best = i; } } if (best < 0 || cut.side[best] && !(now.other !== 'Everything else') || !round(best, s.id)) another(s.id); }
    }
    drop_(walls[0], undefined, false);

    return {
      hide: [], positions: () => plan.pos, get rate() { return still() ? 400 : 6; }, uses: () => false,
      intent(i) {
        if (carries(i)) return true; if (!presses(i)) return false; const ray = kit.source(i.src)?.ray, thing = ['node', 'badge'].includes(i.hit?.on), k = aimed(ray, thing ? 0.022 : 0.055); if (k >= 0) { door([cut.cross[k]], !doors.has(cut.cross[k]), i.src); return true; }
        const j = thing ? G.index.get(i.hit.id) : undefined; if (j === undefined) return false; if (!round(j, i.src)) kit.refuse('It has no other group to put a wall round', { src: i.src }); return true;
      },
      frame(dt, ms) {
        clock += dt; watch(ms); let k = -1; for (const s of kit.sources()) if (k < 0 && s.hit?.on !== 'panel') k = aimed(s.ray, 0.03); if (k !== hot) { hot = k; busy = Math.max(busy, 1); }
        const t = (clock - since) / FALL, fall = still() || t >= 1.5 ? 0 : t < 1 ? 1 - t * t : 0.045 * Math.sin((t - 1) * 2 * Math.PI); if (!landed && t >= 1) land(); box.position.copy(mid); box.position.y += fall * (high + 0.9); box.material.uniforms.uFlash.value = still() ? 0 : t < 1 ? 0 : Math.exp(-(t - 1) * 1.6); marks.visible = lines.mesh.visible = t > 0.9 || still(); marks.material.uniforms.uNow.value = still() ? 0 : clock;
        if (S.moving) busy = 2; if (busy) { draw(); busy--; marks.visible = t > 0.9 || still(); lines.mesh.visible &&= marks.visible; }
        for (const g of tags) { if (g.at === 'low') g.p.copy(mid).setY(mid.y - high / 2 - 0.07); else if (g.at === 'door') g.p.copy(mid).setY(mid.y - high / 2 - 0.2); else { const wide = plan.wide[g.at.side]; g.p.copy(mid).addScaledVector(dir, g.at.s * (0.3 + wide * 0.55)).setY(mid.y + high / 2 + 0.02); } } lay(tags, dt);
      },
      paint(out) { if (masks) Object.assign(out, masks); },
      undo() { if (!undone) return false; doors = undone; undone = null; busy = 2; label(); kit.cue('undo'); kit.touch(); return true; },
      bar() {
        const ks = broken(), n = links(ks), d = links([...doors]), most_ = types(), type = last && most_.some(t => t[0] === last) ? last : most_[0]?.[0], word = type && plainLink(type);
        return { text: !n && !d ? 'Nothing goes through this wall' : `This wall stops ${plural(n, 'link')}${d ? `. ${d} ${d === 1 ? 'has' : 'have'} a door` : ''}`, sub: d || !n ? n ? `Mostly: ${short(plainLink(most_[0][0]), 24)}. On your canvas` : 'On your canvas. Links to an account itself do not count' : `Press a red X to cut a door. On your canvas`,
          keys: [{ id: 'other', label: 'Another wall', icon: 'SkillDoors', tip: `Now by ${now.by}. The next wall that separates well`, off: walls.length > 1 ? null : 'There is only one wall here', do: () => another() }, { id: 'type', label: 'Doors by type', icon: 'CircleOutline', tip: word ? `Cut a door for every link of the type ${word}` : '', off: word ? null : 'No link is stopped', do: () => door(broken().filter(k => G.curves[k].type === type), true) },
            { id: 'keep', label: 'Select broken', icon: 'Check', tip: 'Select the nodes at both ends of the links that would break', off: n ? null : 'No link would break', do: () => { const ids = new Set(broken().flatMap(k => [G.nodes[G.curves[k].a].id, G.nodes[G.curves[k].b].id])); selectAll(kit, ids, `Selected the ${plural(ids.size, 'node')} at ${plural(n, 'broken link')}`, broken().flatMap(k => G.curves[k].ids || [])); } }] };
      },
      /** For the tests. */
      state: () => ({ wall: now, walls: walls.length, cross: cut.cross, doors: [...doors], side: [...cut.side], landed, at: Array.from({ length: cut.cross.length }, (_, i) => v.fromArray(at.array, i * 4).applyMatrix4(kit.graph.matrixWorld).toArray()), dir: dir.toArray(), mid: plan.mid }),
      stop() { for (const t of tags) t.tag.dispose(); tags = []; for (const m of [box, marks, lines.mesh]) drop(m); },
    };
  },
};
