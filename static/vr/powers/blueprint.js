// Blueprint: the plan comes as a sheet of blue glass and lies down over the real graph. What is in both sits in its outline. What nobody
// planned turns orange and rises off the sheet. What was planned and is not there stays an empty outline. A hand slides the sheet aside.
// The plan is read from tags and properties that name a tool. A canvas without them gets a made-up plan, and is told so.
import { drop, effect, glow, short, strips } from './_fx.js';
import { isCompute, isData, isFinding, isHolder, isIdentity } from './_facts.js';
import { holds, pressed } from './_hands.js';
import { createWords, gone, plural, SAMPLE, seeded } from './_figures.js';

export const ROOM = 220; // so many things find room on the sheet and can still be told apart
const COME = 1.15, SNAP = 0.13, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = x => x * x * (3 - 2 * x), rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);

// ---------- who is in the plan: pure -------------------------------------------------------------
const TOOL = /terraform|opentofu|cloudformation|pulumi|\bcdk\b|ansible|crossplane|helm|argo-?cd|\bflux\b|\bbicep\b|serverless framework|automation/i, KEY = /^(managed[_-]?by|provisioned[_-]?by|provisioner|created[_-]?by|createdby|deployed[_-]?by|iac|iacPlatform|source)$/i, OWN = /terraform|cloudformation|pulumi|aws:cdk/i;
const says = (k, v) => v != null && v !== '' && v !== false && (OWN.test(k) || KEY.test(k) && TOOL.test(String(v)));
/** The tool that made a thing, by its properties: true or false. */
export function marked(n) { for (const [k, v] of Object.entries(n.props || {})) { if (says(k, v)) return true; if (/^(tags?|labels)$/i.test(k) && v) { if (Array.isArray(v) ? v.some(x => typeof x === 'object' && x ? says(String(x.key ?? x.Key ?? ''), x.value ?? x.Value) : TOOL.test(String(x))) : typeof v === 'object' ? Object.entries(v).some(([a, b]) => says(a, b)) : TOOL.test(String(v))) return true; } } return false; }
const isTag = n => /(Tag|Label)$/.test(n.category || '') || (n.labels || []).some(l => /^(AWSTag|.*Tag|Label)$/.test(l));
const counts = (G, i) => !gone(G, i) && G.nodes[i].kind === 'node' && !isFinding(G.nodes[i]) && !isHolder(G.nodes[i]) && !isTag(G.nodes[i]) && !/^(Ip|AWSIpv\w*|DNSRecord)$/i.test(G.nodes[i].category);
/** By the data: Map(index -> 'plan' | 'stray' | 'open'). stray: others of its kind carry a mark and this one does not. open: nothing of its kind has one, so nobody can say. Null when fewer than three things are marked. */
export function planOf(G) {
  const by = new Set(); G.nodes.forEach((n, i) => { if (counts(G, i) && marked(n)) by.add(i); }); for (const c of G.curves) if (c.type === 'TAGGED') for (const [a, b] of [[c.a, c.b], [c.b, c.a]]) { const t = G.nodes[b]; if (isTag(t) && counts(G, a) && says(String(t.props?.key ?? t.props?.name ?? ''), t.props?.value)) by.add(a); }
  if (by.size < 3) return null; const kinds = new Set([...by].map(i => G.nodes[i].category)), out = new Map(); G.nodes.forEach((n, i) => { if (counts(G, i)) out.set(i, by.has(i) ? 'plan' : kinds.has(n.category) ? 'stray' : 'open'); }); return out;
}
/** A made-up plan that has nearly all there is: the same Map, for real nodes. */
export function samplePlan(G) {
  const all = [...G.nodes.keys()].filter(i => counts(G, i)), r = seeded(`${all.length} ${G.nodes[all[0]]?.id}`), n = Math.min(all.length - 1, clamp(Math.round(all.length * 0.03), 1, 6)), kinds = new Set(), out = new Map(all.map(i => [i, 'plan']));
  const like = all.map(i => { const d = G.nodes[i]; return [r() + (isData(d) || isCompute(d) || isIdentity(d) ? 1 : 0), i]; }).sort((a, b) => b[0] - a[0]); let k = 0; for (const once of [true, false]) for (const [, i] of like) if (k < n && out.get(i) === 'plan' && !(once && kinds.has(G.nodes[i].category))) { out.set(i, 'stray'); kinds.add(G.nodes[i].category); k++; } return out;
}
/** What is drawn when there is no room for all: the unplanned, what they are linked to, and the rest in the order of the canvas. */
export function drawnOf(G, plan, most = ROOM) {
  const all = [...plan.keys()].filter(i => plan.get(i) !== 'open'), stray = new Set(all.filter(i => plan.get(i) === 'stray')); if (all.length <= most) return all; const first = new Set([...stray].slice(0, most >> 1)), beside = new Set(); for (const c of G.curves) for (const [a, b] of [[c.a, c.b], [c.b, c.a]]) if (first.has(a) && plan.get(b) === 'plan') beside.add(b);
  return [...new Set([...first, ...beside, ...all.filter(i => !stray.has(i))])].slice(0, most);
}
/** Each point gets a place of its own on a grid, near where it stood, with some places left empty: { cells: [[x, y]] from -1 to 1, free, cols, rows }. ratio: how much wider than high. */
export function gridOf(points, ratio, spare = 1.35) {
  const n = Math.max(1, Math.ceil(points.length * spare) + 3), cols = Math.max(2, Math.round(Math.sqrt(n * ratio))), rows = Math.max(2, Math.ceil(n / cols)), lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const p of points) for (const a of [0, 1]) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
  const at = (p, a, m) => (hi[a] > lo[a] ? (p[a] - lo[a]) / (hi[a] - lo[a]) : 0.5) * (m - 1), full = new Uint8Array(cols * rows), cells = new Array(points.length), xy = c => [(c % cols + 0.5) / cols * 2 - 1, 1 - (Math.floor(c / cols) + 0.5) / rows * 2];
  const order = points.map((p, i) => [i, at(p, 0, cols), rows - 1 - at(p, 1, rows)]).sort((a, b) => Math.hypot(a[1] - cols / 2, a[2] - rows / 2) - Math.hypot(b[1] - cols / 2, b[2] - rows / 2)); for (const [i, x, y] of order) { let best = 0, least = 1e9; for (let c = 0; c < full.length; c++) { if (full[c]) continue; const d = (c % cols - x) ** 2 + (Math.floor(c / cols) - y) ** 2; if (d < least) { least = d; best = c; } } full[best] = 1; cells[i] = xy(best); }
  return { cells, free: [...full.keys()].filter(c => !full[c]).map(xy), cols, rows };
}

const SHEET_FS = 'uniform vec3 uC, uL; uniform float uK; uniform vec2 uCells; varying vec2 vQ; void main() { vec2 q = vQ * uCells, w = fwidth(q), g = abs(fract(q - 0.5) - 0.5) / w; float line = 1. - min(1., min(g.x, g.y)); vec2 e = min(vQ, 1. - vQ) / fwidth(vQ); float edge = 1. - smoothstep(1.5, 3., min(e.x, e.y)); float a = max(0.5 + 0.12 * line, edge * 0.95) * uK; gl_FragColor = vec4(mix(mix(uC, uL, line * 0.3), uL, edge), a); }', SHEET_VS = 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const BOX_VS = 'attribute vec4 aAt; attribute float aKind; uniform vec3 uR, uU; varying vec2 vQ; varying float vKind; void main() { vQ = position.xy; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.xyz + (uR * position.x + uU * position.y) * aAt.w, 1.); }';
const BOX_FS = 'uniform vec3 uC; uniform float uK, uT; varying vec2 vQ; varying float vKind; void main() { vec2 p = abs(vQ) - 0.62; float d = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - 0.3, w = fwidth(d), on = 1. - smoothstep(0.035, 0.035 + w * 1.5, abs(d)); if (vKind > 0.5) { float a = atan(vQ.y, vQ.x) / 6.28318; on *= step(0.42, fract(a * 14.)); on = max(on * 1.15, 0.6 * (0.7 + 0.3 * sin(uT * 3.)) * step(d, 0.)); } float a = on * uK * (vKind > 0.5 ? 1. : 0.85); if (a < 0.01) discard; gl_FragColor = vec4(uC * a, a); }';

export default {
  name: 'blueprint', label: 'Blueprint', icon: 'SkillBlueprint', line: 'What did nobody plan?', rooms: ['graph'], sample: 'Made-up sample until tags or plan files are loaded',
  how: { controller: 'Orange was not planned. Hold the grip and move the plan aside to compare', hand: 'Orange was not planned. Make a fist and move the plan aside to compare', mouse: 'Orange was not planned. Drag the plan aside to compare' },
  needs(kit) { const G = kit.S.G; return [...G.nodes.keys()].filter(i => counts(G, i)).length > 3 ? null : 'Your canvas has too few things to compare with a plan'; },
  start(kit) {
    const { THREE, S, pose, graph } = kit, V = () => new THREE.Vector3(), words = createWords(kit), v = V(), w = V(), C = V(), palm = V(), ray = V(), still = () => kit.prefs.reduceMotion, dark = kit.theme !== 'light', ORANGE = dark ? '#ff9a3d' : '#d86a00', BLUE = dark ? '#6d9be0' : '#7fa9e2', LINE = rgb(dark ? '#a9d0ff' : '#2b6cc4'), HOT = rgb(ORANGE);
    let G = S.G, plan = planOf(G); const made = !plan; plan ||= samplePlan(G); const count = s => [...plan.values()].filter(x => x === s).length, on = drawnOf(G, plan), strays = on.filter(i => plan.get(i) === 'stray'), many = count('stray'), good = count('plan'), open = count('open'), less = many + good - on.length, stray = new Set(strays), sheeted = new Set(on);
    const R = words.room, D = Math.max(1.2, pose.pos.length() * 0.8), hx = Math.min(0.62, (R.r - R.l) * 0.4), hy = Math.min(0.32, (R.t - R.b - 0.16) * 0.5), my = R.b + 0.15 + hy; words.spot((R.l + R.r) / 2, my, D, C); const face = words.face; face.update(); const far = face.at(C), X = face.r.clone().multiplyScalar(hx * far), Y = face.u.clone().multiplyScalar(hy * far), Z = face.f.clone(), wide = X.length() * 2, high = Y.length() * 2;
    const rest = S.rest.slice(), place = S.rest.slice(), ux = face.r.clone(), uy = face.u.clone(), pts = on.map(i => { v.fromArray(rest, i * 3); return [v.dot(ux), v.dot(uy)]; }), grid = gridOf(pts, wide / high), radius = Math.max(...on.map(i => kit.view.radius(i))), half = Math.min(wide * 0.95 / grid.cols, high * 0.9 / grid.rows) * 0.43; const spot = (x, y, out) => out.copy(C).addScaledVector(X, x * 0.95).addScaledVector(Y, y * 0.9);
    on.forEach((i, k) => { spot(...grid.cells[k], v).toArray(rest, i * 3); }); const lifted = strays.map(i => { v.fromArray(rest, i * 3); return v.clone().addScaledVector(Z, far * 0.2).addScaledVector(uy, radius * 1.5); });
    // What was planned and is not there: empty places beside planned things. Only a made-up plan knows them, tags do not
    const planned = on.filter(i => !stray.has(i)), missing = []; if (made) { const r = seeded(planned.length), P = i => v.fromArray(rest, i * 3); for (const c of grid.free.map(c => [r() + Math.hypot(...c) * 0.4, c]).sort((a, b) => a[0] - b[0]).slice(0, clamp(Math.round(on.length * 0.02), 1, 3))) missing.push({ at: spot(...c[1], V()) }); for (const m of missing) m.to = planned.map(i => [P(i).distanceTo(m.at), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(x => x[1]); }

    // ---------- the plan: sheet, outlines and thin lines, all in one group that slides
    const group = new THREE.Group(); graph.add(group); const turn = new THREE.Matrix4().makeBasis(ux, uy, Z), sheet = effect(THREE, group, new THREE.PlaneGeometry(wide, high), new THREE.ShaderMaterial({ uniforms: { uC: { value: V().set(...rgb(dark ? '#123a78' : '#cfe0f7')) }, uL: { value: V().set(...rgb(dark ? '#4f9bff' : '#2b6cc4')) }, uK: { value: 0 }, uCells: { value: new THREE.Vector2(Math.round(wide / high * 10), 10) } }, vertexShader: SHEET_VS, fragmentShader: SHEET_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 0.2); sheet.position.copy(C).addScaledVector(Z, -radius * 1.4); sheet.quaternion.setFromRotationMatrix(turn);
    const bg = new THREE.InstancedBufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); bg.setIndex([0, 1, 2, 0, 2, 3]); const aAt = [], kind = []; for (const i of planned) { aAt.push(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], Math.min(half, kit.view.radius(i) * 1.62)); kind.push(0); } for (const m of missing) { aAt.push(m.at.x, m.at.y, m.at.z, Math.min(half, radius * 1.8)); kind.push(1); } bg.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(aAt), 4)); bg.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 1)); bg.instanceCount = kind.length;
    const boxes = effect(THREE, group, bg, new THREE.ShaderMaterial({ uniforms: { uR: { value: ux }, uU: { value: uy }, uC: { value: V().set(...LINE) }, uK: { value: 0 }, uT: { value: 0 } }, vertexShader: BOX_VS, fragmentShader: BOX_FS, ...glow(THREE) }), 1.2);
    const inPlan = G.curves.map((c, k) => (sheeted.has(c.a) && sheeted.has(c.b) && !stray.has(c.a) && !stray.has(c.b) && c.a !== c.b && !G.curveHidden[k] ? k : -1)).filter(k => k >= 0), drawn = strips(THREE, group, inPlan.length + 120, kit.head.pos, 0.6), thin = far * 0.0008; drawn.begin(); const seen = new Set(); for (const k of inPlan) { const c = G.curves[k], key = Math.min(c.a, c.b) * 65536 + Math.max(c.a, c.b); if (seen.has(key)) continue; seen.add(key); drawn.add([...rest.subarray(c.a * 3, c.a * 3 + 3)], [...rest.subarray(c.b * 3, c.b * 3 + 3)], LINE, thin, 0.42); }
    for (const m of missing) for (const i of m.to) { v.fromArray(rest, i * 3); for (let j = 1; j < 9; j++) drawn.add(w.lerpVectors(m.at, v, j / 9).toArray(), w.lerpVectors(m.at, v, (j + 0.5) / 9).toArray(), LINE, thin * 1.4, 0.8); } drawn.end();
    const ties = strips(THREE, graph, 260, kit.head.pos, 1.4), near = new Map(strays.map(i => [i, G.curves.filter((c, k) => c.a !== c.b && (c.a === i || c.b === i) && !G.curveHidden[k]).map(c => (c.a === i ? c.b : c.a)).filter(j => sheeted.has(j)).slice(0, 12)]));

    let t = still() ? 9 : 0, up = still() ? 1 : 0, slide = [still() ? 0 : -1.5, 0], goal = [0, 0], held = null, only = false, landed = still(), masks = null, clock = 0; const since = new Map(), from = [0, 0, 0], to = [0, 0, 0], off = () => Math.hypot(slide[0], slide[1]), aside = () => goal[0] !== 0 || goal[1] !== 0;
    function paint() {
      const show = i => (stray.has(i) || !only && sheeted.has(i)), few = Uint8Array.from(G.nodes, (_, i) => (show(i) ? 0 : 1)); kit.tint(G.nodes.map((_, i) => (stray.has(i) ? ORANGE : sheeted.has(i) ? BLUE : null)));
      masks = { selNodes: null, halo: Uint8Array.from(G.nodes, (_, i) => (stray.has(i) ? 1 : 0)), dim: few, selCurves: null, haloCurves: null, pathCurves: null, dimCurves: null, alone: true, tags: Object.assign([], Object.fromEntries(strays.slice(0, 8).map(i => [i, '! ']))), curveHidden: Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || !sheeted.has(c.a) || !sheeted.has(c.b) || stray.has(c.a) || stray.has(c.b) || only ? 1 : 0)) }; kit.repaint(); kit.touch();
    }
    function tell() {
      const at = p => p.add(group.position); if (strays.length) words.set('stray', `${made ? 'Not in the plan' : 'No plan tag'}: ${many}`, { edge: ORANGE, deg: 2.5, rank: 1, slot: 1, must: true, at: p => p.copy(C).addScaledVector(Y, 1.02) }); words.set('plan', made ? `${good} as planned` : `${good} with a plan tag`, { edge: dark ? '#6fb0ff' : '#2b6cc4', deg: 2.3, rank: 2, slot: 0, must: true, at: p => at(p.copy(C).addScaledVector(X, -0.72).addScaledVector(Y, -1.02)) });
      if (missing.length) words.set('gap', `Planned, but missing: ${missing.length}`, { edge: dark ? '#e6f0ff' : '#5a6b80', deg: 2.3, rank: 3, slot: 0, must: true, at: p => at(p.copy(C).addScaledVector(X, 0.6).addScaledVector(Y, -1.02)) });
    }
    const name = i => short(kit.nameOf(G.nodes[i].id) || 'this node', 24), toSide = src => { goal = aside() ? [0, 0] : [1.12, 0]; landed = goal[0] !== 0; kit.cue('whoosh', { src }); kit.touch(); };
    /** Where a ray meets the sheet, in the space of the graph. */
    function onSheet(s, out) { if (!s?.ray) return false; out.fromArray(s.ray.o); kit.inGraph(out, out); ray.fromArray(s.ray.d).transformDirection(turn.copy(graph.matrixWorld).invert()); const k = ray.dot(Z), l = k ? w.copy(C).sub(out).dot(Z) / k : -1; if (l < 0) return false; out.addScaledVector(ray, l); return true; }
    const within = p => { w.copy(p).sub(C).sub(group.position); return Math.abs(w.dot(ux)) < wide / 2 && Math.abs(w.dot(uy)) < high / 2; };
    function grab(src, by) { held = { src, by, was: null, from: [...slide] }; landed = false; t = 9; kit.cue('grab', { src }); kit.touch(); }
    function letGo() { const src = held.src; held = null; if (off() < SNAP * 2) goal = [0, 0]; else { goal = [clamp(slide[0], -1.5, 1.5), clamp(slide[1], -1, 1)]; landed = true; } kit.cue('drop', { src }); kit.touch(); }
    function keep() { const ids = [...plan.keys()].filter(i => plan.get(i) === 'stray').map(i => G.nodes[i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: made ? `Selected ${plural(ids.length, 'node')} of the made-up sample` : `Selected ${plural(ids.length, 'node')} without a mark of a tool`, ms: 6000 }); }

    words.sample(made, -0.42, 0.07); words.keep(strays); kit.view.labelBudget(0); paint(); kit.cue('whoosh', {});
    return {
      rate: 40, positions: () => place, uses: id => held?.src === id,
      intent(i) {
        if (i.type === 'drag') { if (held?.src === i.src) { if (held.by === 'ray' && i.phase !== 'move' && i.phase !== 'start') letGo(); return true; } if (i.verb === 'carry') return true; const s = kit.source(i.src); if (i.phase === 'start' && !held && i.verb === 'turn' && s && onSheet(s, v) && within(v)) { grab(i.src, 'ray'); return true; } return false; }
        if (i.type === 'gripped') return true; if (i.type !== 'tap' || !['node', 'badge'].includes(i.hit?.on)) return false; const n = G.index.get(i.hit.id), s = plan.get(n); if (n === undefined) return true;
        kit.say({ text: `${made && s ? 'For example: ' : ''}${name(n)} ${s === 'stray' ? (made ? 'is not in the plan' : 'has no mark of a tool, others of its kind have one') : s === 'plan' ? (made ? 'is in the plan' : 'was made by a tool') : 'is not compared'}`, ms: 5000 }); kit.cue('select', { src: i.src }); return true;
      },
      frame(dt) {
        clock += dt; t += dt; let hand = null; for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const x = s.tracked && holds(kit, s), y = x ? (since.get(s.id) || 0) + dt : 0; since.set(s.id, y); if (y > (s.kind === 'hand' ? 0.12 : 0) && (!hand || held?.src === s.id)) hand = s; } if (hand && !held) grab(hand.id, 'grip'); else if (held?.by === 'grip' && hand?.id !== held.src) letGo();
        if (held) { const s = kit.source(held.src), ok = held.by === 'ray' ? s && pressed(s) && onSheet(s, palm) : s && kit.palm(s, palm) && kit.inGraph(palm, palm); if (held.by === 'ray' && s && !pressed(s)) letGo(); else if (ok) { if (!held.was) held.was = palm.clone(); w.copy(palm).sub(held.was); const more = held.by === 'ray' ? 1 : Math.max(1, far * pose.scale / 0.55); slide[0] = clamp(held.from[0] + w.dot(ux) * more / (wide / 2), -1.6, 1.6); slide[1] = clamp(held.from[1] + w.dot(uy) * more / (high / 2), -1.2, 1.2); } }
        else { const k = still() ? 1 : t < COME ? 0 : 1 - Math.exp(-dt * 9); if (t < COME && !still()) slide[0] = -1.5 * (1 - smooth(clamp(t / (COME * 0.95), 0, 1))); else for (const a of [0, 1]) slide[a] += (goal[a] - slide[a]) * k; if (!landed && off() < 0.03 && t >= COME) { landed = true; kit.cue('detent', {}); kit.cue('arrive', {}); kit.touch(); } }
        const over = off() < SNAP, want = t > COME ? 1 : 0; up += (want - up) * (still() ? 1 : 1 - Math.exp(-dt * 5)); if (t > COME * 0.8 && !words.list.some(x => x.id === 'plan')) tell();
        group.position.copy(X).multiplyScalar(slide[0]).addScaledVector(Y, slide[1]).addScaledVector(Z, Math.min(1, off() * 2) * far * 0.05); const come = smooth(clamp(t / 0.6, 0, 1)) * (only ? 0.35 : 1); sheet.material.uniforms.uK.value = come; boxes.material.uniforms.uK.value = come * (over ? 1 : 0.9); boxes.material.uniforms.uT.value = still() ? 0 : clock;
        const g = still() ? 1 : smooth(clamp(t / 0.9, 0, 1)); if (g < 1 || !place.done) { place.done = g === 1; for (const i of on) for (let a = i * 3; a < i * 3 + 3; a++) place[a] = S.rest[a] + (rest[a] - S.rest[a]) * g; }
        ties.begin(); const wave = still() ? 0 : Math.sin(clock * 2.2) * 0.04; strays.forEach((i, k) => { const q = i * 3, u = clamp(up * (1 + wave), 0, 1.1), l = lifted[k]; place[q] = S.rest[q] + (rest[q] + (l.x - rest[q]) * u - S.rest[q]) * g; place[q + 1] = S.rest[q + 1] + (rest[q + 1] + (l.y - rest[q + 1]) * u - S.rest[q + 1]) * g; place[q + 2] = S.rest[q + 2] + (rest[q + 2] + (l.z - rest[q + 2]) * u - S.rest[q + 2]) * g; if (up < 0.05) return; for (let a = 0; a < 3; a++) from[a] = place[q + a]; for (const j of near.get(i)) { for (let a = 0; a < 3; a++) to[a] = place[j * 3 + a]; ties.add(from, to, HOT, thin * 1.9, 0.9 * up, 0.35 * up); } }); ties.end(); words.frame(dt);
      },
      paint(shown) { if (masks) Object.assign(shown, masks); },
      changed(g, same) { if (!same) return false; G = g; paint(); return true; },
      undo() { if (only) { only = false; paint(); return true; } if (aside()) { toSide(); return true; } return false; },
      bar() {
        const n = many, part = less ? `Shows ${on.length} of ${(many + good).toLocaleString('en-US')}` : null, text = made ? `For example: ${n} not planned` : n ? `${plural(n, 'thing')} without a plan tag` : 'All of these have a plan tag', how = { hand: 'A fist moves the plan', controller: 'The grip moves the plan', mouse: 'Drag to move the plan' }[kit.kind()];
        return { text, sub: made ? `${SAMPLE}. ${part || how}` : `By tags, on your canvas. ${open ? `${open.toLocaleString('en-US')} not known` : part || how}`, keys: [
          { id: 'only', label: 'Only the unplanned', icon: 'FilterVariant', on: only, tip: only ? 'Show the planned ones again' : 'Fade what is as planned', off: n ? null : 'There are none', do: () => { only = !only; kit.cue('toggle-on', {}); paint(); } },
          { id: 'slide', label: aside() ? 'Lay it over' : 'Slide the plan', icon: 'SwapHorizontal', on: aside(), tip: 'Move the plan aside to compare, and back', do: () => toSide() },
          { id: 'keep', label: 'Select the unplanned', icon: 'Check', tip: 'Keep them as the selection', off: n ? null : 'There are none', do: keep }] };
      },
      state: () => ({ made, planned: good, strays: [...strays], missing: missing.length, open, drawn: on.length, slide: [...slide], landed, up, only, held: held?.by || null, first: planned[0], sheet: group.localToWorld(C.clone()).toArray(), corner: group.localToWorld(missing[0]?.at.clone() || C.clone()).toArray(), tags: words.list.filter(x => x.tag.mesh.visible).map(x => x.text) }),
      stop() { words.dispose(); for (const m of [sheet, boxes, drawn.mesh, ties.mesh]) drop(m); group.removeFromParent(); masks = null; kit.tint(null); kit.view.labelBudget(kit.captions()); },
    };
  },
};
