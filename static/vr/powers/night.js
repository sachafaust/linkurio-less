// Night vision: the lights go out, and only what is watched still glows. What says that it writes no log stays black, and what nothing
// is known about is a third thing: a grey shadow. The largest area without a listener has an outline: there someone could hide.
import { rgb } from './_draw.js';
import { isFinding, isHolder, isWatcher, logged, owners } from './_facts.js';
import { bareFist, drop, effect, short, strips } from './_fx.js';
import { DOT, GLOW, RING, lights } from './_mist.js';
import { putAway } from './_scenery.js';
import { createFacing, createTag } from './_tag.js';

export const LAYERS = [{ id: 'both', label: 'Both', say: 'logs or detection' }, { id: 'logs', label: 'Logs', say: 'logs' }, { id: 'detection', label: 'Detection', say: 'detection' }];
export const LIT = 3, WIDE = 2, UNKNOWN = 1, DARK = 0, NONE = -1; // it is watched itself; its account is; nothing says so; it says no; it is nothing that can be watched
export const BROW = { near: 0.25, away: 0.36, below: 0.1, hold: 0.22 }; // metres from the head, how far under the eyes it still counts, seconds
const AREAS = 3, GREEN = '#46e88b', DEEP = '#1f7d4c', SHADOW = '#4b5862', COLD = '#10161d', ALARM = '#ff7566', plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = n => n.toLocaleString('en-US');

// ---------- who is watched: pure ------------------------------------------------------------------
const words = n => [n?.category, ...(n?.labels || [])].filter(Boolean), WRITES = /(Trail|LogGroup|LogMetricFilter|CloudWatch\w*|MetricAlarm|FlowLog|LogDrain|LogStream|LogDelivery)$/i, FINDS = /(HuntressAgent|SentinelOneAgent|CrowdstrikeHost|Sensor)$/i, ACCOUNT = /(CloudTrailTrail|CloudTrail|GuardDutyDetector|SecurityHub)$/i;
/** What kind of watcher a node is: 'logs', 'detection' or null. One that says it is switched off is none. */
export function watcherOf(n) { const p = n?.props || {}; if (/^(disabled|inactive|suspended)$/i.test(String(p.status ?? '')) || p.is_logging === false || p.is_logging_enabled === false) return null; const w = words(n); if (w.some(x => WRITES.test(x))) return 'logs'; return w.some(x => FINDS.test(x)) || isWatcher(n) && !isFinding(n) ? 'detection' : null; }
/** What the fields of a node say about scanners and agents: true, false or null. */
export function scanned(n) { const p = n?.props || {}; let no = false; for (const k of ['vulnerability_scanning_enabled', 'secret_scanning_enabled', 'enable_integrity_monitoring', 'has_agent', 'agent_connected', 'posture_kandji_agent_installed']) { if (p[k] === true || p[k] === 'true') return true; if (p[k] === false || p[k] === 'false') no = true; } for (const k of ['edr_version', 'last_scan_time', 'last_scan_date', 'last_scanned', 'last_successful_scan', 'last_authenticated_scan_date']) if (p[k]) return true; return no ? false : null; }
/**
 * For each layer the state of each node, and why in words: { both, logs, detection }: { of: Int8Array, why: [] }.
 * nameOf: of an id. A trail, a detector or a Security Hub stands for the whole account it belongs to.
 */
export function watch(G, nameOf = id => id) {
  const n = G.nodes.length, own = owners(G, nameOf), kind = G.nodes.map(watcherOf), wide = { logs: new Map(), detection: new Map() }, out = {}, members = d => (d.kind === 'group' ? (d.members || []).map(id => G.doc?.nodes.get(id)).filter(Boolean) : [d]), off = i => G.hidden[i] || G.grey?.[i], by = { logs: Array(n).fill(null), detection: Array(n).fill(null) };
  G.nodes.forEach((d, i) => { if (kind[i] && own[i] && words(d).some(w => ACCOUNT.test(w))) wide[kind[i]].set(own[i][0], nice(d)); });
  G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k]) return; for (const [a, b] of [[c.a, c.b], [c.b, c.a]]) { if (off(a) || off(b)) continue; if (kind[a] && !(isHolder(G.nodes[b]) && kind[a] === 'logs' && !words(G.nodes[a]).some(w => ACCOUNT.test(w)))) by[kind[a]][b] ||= `Watched by a ${nice(G.nodes[a])}`; else if (isFinding(G.nodes[a]) && !isFinding(G.nodes[b])) by.detection[b] ||= 'A scanner has reported on it'; } });
  for (const id of ['logs', 'detection']) {
    const of = new Int8Array(n), why = Array(n).fill(''); G.nodes.forEach((d, i) => {
      const list = members(d), say = list.map(id === 'logs' ? logged : scanned), put = (s, w) => { of[i] = s; why[i] = w; }; if (off(i) || d.kind === 'hub' || isFinding(d)) return put(NONE, 'Nothing that could be watched');
      if (kind[i]) return put(LIT, 'It is a watcher itself'); if (say.length && say.every(x => x === true)) return put(LIT, id === 'logs' ? 'Its logs are on' : 'A scanner looks at it'); if (by[id][i]) return put(LIT, by[id][i]);
      if (say.includes(false)) return put(DARK, id === 'logs' ? 'Its logs are off' : 'No scanner looks at it'); const w = own[i] && wide[id].get(own[i][0]); if (w) return put(WIDE, `Only its account has a ${w}`); put(UNKNOWN, id === 'logs' ? 'Nothing here says if it is logged' : 'Nothing here says if it is watched');
    }); out[id] = { of, why };
  }
  const a = out.logs, b = out.detection, of = new Int8Array(n), why = Array(n); for (let i = 0; i < n; i++) { const x = a.of[i], y = b.of[i], first = x === NONE ? NONE : x >= WIDE || y >= WIDE ? Math.max(x, y) : Math.min(x, y); of[i] = first; why[i] = first === x ? a.why[i] : b.why[i]; if (first === UNKNOWN) why[i] = 'Nothing here says if it is watched'; } out.both = { of, why }; return out;
}
const nice = n => { const c = String(n.category || 'watcher').replace(/^(AWS|GCP|Azure)/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^Cloud Trail Trail$/, 'CloudTrail').replace(/^Cloud Watch/, 'CloudWatch').replace(/^Guard Duty/, 'GuardDuty'); return c; };
/** { lit, dark, unknown }: how many of each. wide: how many of the lit ones only through their account. */
export function tally(of) { const t = { lit: 0, wide: 0, dark: 0, unknown: 0 }; for (const s of of) if (s >= WIDE) { t.lit++; if (s === WIDE) t.wide++; } else if (s === DARK) t.dark++; else if (s === UNKNOWN) t.unknown++; return t; }
/** Groups of nodes that nobody is known to listen to and that stand close to each other, the largest first. pos: where they stand. */
export function areas(of, pos, links = []) {
  const list = []; of.forEach((s, i) => { if (s === DARK || s === UNKNOWN) list.push(i); }); const all = []; of.forEach((s, i) => { if (s !== NONE) all.push(i); }); if (!list.length) return []; const far = (i, j) => Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
  const some = all.filter((_, k) => k % Math.max(1, Math.floor(all.length / 150)) === 0), near = some.map(i => { let d = Infinity; for (const j of all) if (j !== i) d = Math.min(d, far(i, j)); return d; }).filter(Number.isFinite).sort((a, b) => a - b), gap = Math.max(0.05, (near[Math.floor(near.length / 2)] || 0.1) * 1.9);
  const root = new Map(list.map(i => [i, i])), find = i => { while (root.get(i) !== i) { root.set(i, root.get(root.get(i))); i = root.get(i); } return i; }, join = (a, b) => root.set(find(a), find(b)), cells = new Map(), cell = i => [0, 1, 2].map(c => Math.floor(pos[i * 3 + c] / gap));
  for (const i of list) { const k = cell(i).join(); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); } for (const i of list) { const [x, y, z] = cell(i); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cells.get(`${x + a},${y + b},${z + c}`) || []) if (j < i && far(i, j) < gap) join(i, j); }
  for (const c of links) if (root.has(c.a) && root.has(c.b) && far(c.a, c.b) < gap * 2) join(c.a, c.b); const groups = new Map(); for (const i of list) { const r = find(i); groups.has(r) ? groups.get(r).push(i) : groups.set(r, [i]); } return [...groups.values()].sort((a, b) => b.length - a.length);
}
/** The outline of round spots [[x, y, r]] in a plane, as points that go round. */
export function outline(spots, turns = 12) {
  const p = spots.flatMap(([x, y, r]) => Array.from({ length: turns }, (_, i) => [x + Math.cos(i / turns * Math.PI * 2) * r, y + Math.sin(i / turns * Math.PI * 2) * r])).sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = l => { const h = []; for (const q of l) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; }; return [...side(p), ...side(p.slice().reverse())];
}
/** Whether a point is inside of such an outline. */
export const inside = (line, x, y) => line.every((a, i) => { const b = line[(i + 1) % line.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= -1e-9; });
/** The label of an area. What is not known is said so. */
export const areaText = (l, of, k) => { const dark = l.reduce((s, i) => s + (of[i] === DARK ? 1 : 0), 0); return k ? `And these ${num(l.length)}` : dark === l.length ? `${plural(l.length, 'node')} nobody listens to` : `${plural(l.length, 'node')} with no known listener`; };
/** Says when a hand has come to the brow: once, until it has been away again. d: metres from the head, or null. */
export function createBrow() { const all = new Map(); return (id, d, dt) => { const s = all.get(id) || { t: 0, done: false }; all.set(id, s); if (d === null) return false; if (d > BROW.away) { s.done = false; s.t = 0; } else if (d < BROW.near && !s.done) { s.t += dt; if (s.t >= BROW.hold) { s.done = true; return true; } } else if (d >= BROW.near) s.t = 0; return false; }; }

// ---------- the dark ------------------------------------------------------------------------------
const DOME_VS = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const DOME_FS = 'uniform float uK, uDark; uniform vec3 uAhead; varying vec3 vP; void main() { float c = dot(normalize(vP), uAhead), s = smoothstep(0.35, 1., c); vec3 n = mix(vec3(0.004, 0.018, 0.012), vec3(0.022, 0.125, 0.070), s * s), d = mix(vec3(0.62, 0.74, 0.66), vec3(0.82, 0.92, 0.85), s); gl_FragColor = vec4(mix(d, n, uDark), uK * mix(0.6, 0.86, uDark)); }';

export default {
  name: 'night', label: 'Night vision', icon: 'SkillNight', line: 'Where could someone hide?', rooms: ['graph'],
  how: { controller: 'Press on a node: who watches it? A hand at your brow turns the lights on', hand: 'Pinch a node: who watches it? A hand at your brow turns the lights on', mouse: 'Click a node: who watches it? A click beside them turns the lights on' },
  needs: kit => (kit.S.G.nodes.some((n, i) => !kit.S.G.hidden[i] && !kit.S.G.grey?.[i] && n.kind !== 'hub') ? null : 'There is no node on your canvas yet'),
  start(kit) {
    const { THREE, S } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), theme = kit.theme !== 'light', still = () => !!kit.prefs.reduceMotion, face = createFacing(kit), brow = createBrow(), alarm = rgb(theme ? ALARM : '#c93a2b'), green = rgb(theme ? GREEN : '#0f9a50');
    const glows = lights(kit, S.G.nodes.length + 64, { order: 0.5 }), rings = lights(kit, S.G.nodes.length + 66, { order: 5, depth: false }), dashes = strips(THREE, kit.graph, 420, kit.head.pos, 4), ahead = V().set(0, 0, -1);
    const dome = effect(THREE, kit.scene, new THREE.SphereGeometry(18, 32, 20), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 }, uDark: { value: theme ? 1 : 0 }, uAhead: { value: ahead } }, vertexShader: DOME_VS, fragmentShader: DOME_FS, transparent: true, depthWrite: false, side: THREE.BackSide, toneMapped: false }), -20);
    const holeGeo = new THREE.BufferGeometry(), holeAt = new THREE.BufferAttribute(new Float32Array(3 * 1500), 3); holeAt.setUsage(THREE.DynamicDrawUsage); holeGeo.setAttribute('position', holeAt); const pit = effect(THREE, kit.graph, holeGeo, new THREE.MeshBasicMaterial({ color: theme ? 0x010403 : 0x9fb0a6, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }), 0.3);
    let G = null, all = null, layer = 0, on = true, k = 0, asked = -1, list = [], tags = [], masks = null, seen = V().set(9, 9, 9), clock = 0, since = 0, busy = new Set(), order = null, size = 1, placed = false;

    const now = () => all[LAYERS[layer].id];
    function load() { G = S.G; all = watch(G, kit.nameOf); show(); }
    function show() {
      const { of } = now(), n = G.nodes.length; list = areas(of, S.rest, G.curves).filter((l, j) => l.length > 1 || !j).slice(0, AREAS); if (!tally(of).lit) list = [[...of.keys()].filter(i => of[i] === DARK || of[i] === UNKNOWN)].filter(l => l.length); else if (list[0]?.length > n * 0.35) list.length = 1; /* the others would lie behind it */ tags.forEach(t => t.dispose()); tags = list.map((l, j) => createTag(kit, areaText(l, of, j), { edge: theme ? ALARM : '#c93a2b', deg: j ? 1.9 : 2.3 })); tags.forEach(t => { t.mesh.material.opacity = 0; }); seen.set(9, 9, 9); since = clock;
      // It lights up from the middle outwards.
      order = new Float32Array(n); size = 0.01; for (let i = 0; i < n; i++) { order[i] = Math.hypot(S.rest[i * 3], S.rest[i * 3 + 1], S.rest[i * 3 + 2]); size = Math.max(size, order[i]); } paint(); placed = false; kit.touch();
    }
    function paint() {
      const { of } = now(), n = G.nodes.length; if (!on) { masks = asked >= 0 ? { halo: Uint8Array.from(of, (_, i) => (i === asked ? 1 : 0)) } : null; kit.tint(null); kit.repaint(); return; }
      let dark = 0; for (const s of of) if (s === DARK) dark++; masks = { selNodes: new Uint8Array(n), selCurves: null, pathCurves: null, haloCurves: null, halo: Uint8Array.from(of, (s, i) => (i === asked || s === DARK && dark <= 14 ? 1 : 0)), dim: Uint8Array.from(of, (s, i) => (s === UNKNOWN && i !== asked || s === NONE ? 1 : 0)), dimCurves: Uint8Array.from(G.curves, c => (of[c.a] >= WIDE && of[c.b] >= WIDE ? 0 : 1)) };
      kit.tint(Array.from(of, s => (s === LIT ? (theme ? '#2fbf72' : '#0f9a50') : s === WIDE ? (theme ? DEEP : '#7fbf9c') : s === DARK ? COLD : SHADOW))); kit.repaint();
    }
    function glow() {
      const { of } = now(), p = S.pos, n = G.nodes.length, wave = still() ? 9 : (clock - since) / 0.7; let q = 0, r = 0; for (let i = 0; i < n; i++) { const s = of[i]; if (s < WIDE) continue; const a = clamp((wave - order[i] / size) * 3, 0, 1), flash = still() ? 0 : Math.max(0, 1 - Math.abs(wave - order[i] / size - 0.2) * 4) * 0.5, R = kit.view.radius(i); glows.put(q++, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], R * (s === LIT ? 3.6 : n > 900 ? 1.8 : 2.2), green, k * ((s === LIT ? 0.85 : 0.3) * a + flash) * (theme ? 1 : 0.6), GLOW); }
      const many = tally(of).dark > 40; for (let i = 0; i < n; i++) if (of[i] === DARK) rings.put(r++, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], kit.view.radius(i) * (many ? 0.6 : 2), alarm, k * 0.95, many ? DOT : RING); /* each one is marked: a ring, or a small dot when there are many */ if (asked >= 0) rings.put(r++, p[asked * 3], p[asked * 3 + 1], p[asked * 3 + 2], kit.view.radius(asked) * 2.3, theme ? [1, 1, 1] : [0.1, 0.1, 0.1], 0.9, RING); glows.done(q); rings.done(r);
    }
    /** The outlines, as they are seen from where the head is now. */
    function draw() {
      face.update(); dashes.begin(); let t = 0; const done = [], put = (q, x) => { x.toArray(holeAt.array, q * 3); };
      list.forEach((l, j) => {
        const c = V(); for (const i of l) c.add(w.fromArray(S.pos, i * 3)); c.divideScalar(l.length); const d = face.at(c), r = face.r.clone(), u = face.u.clone(), f = face.f.clone(); let back = 0; const spots = l.map(i => { w.fromArray(S.pos, i * 3).sub(face.head); const z = -w.dot(f), s = d / Math.max(0.2, z); back = Math.max(back, z - d); return [w.dot(r) * s, w.dot(u) * s, (kit.view.radius(i) * 1.5 + 0.045) * s]; }), line = outline(spots), g = tags[j], eye = w.copy(c).sub(face.head).normalize().clone(); g.off = done.some(o => o(eye)); if (g.off) return; done.push(e => { const z = e.dot(c.clone().sub(face.head)) > 0 ? d / Math.max(0.2, -e.dot(f)) : 0; return z > 0 && inside(line, e.dot(r) * z, e.dot(u) * z); }); const at = ([x, y], z = 0) => { const s = (d + z) / d; return V().copy(face.head).addScaledVector(f, -(d + z)).addScaledVector(r, x * s).addScaledVector(u, y * s); };
        let len = 0; const step = line.map((a, i) => { const b = line[(i + 1) % line.length], m = Math.hypot(b[0] - a[0], b[1] - a[1]); len += m; return m; }), n = clamp(Math.round(len / 0.07), 10, 120), dash = len / n; let i = 0, s = 0; const spot = x => { while (i < line.length - 1 && x > s + step[i]) s += step[i++]; const a = line[i], b = line[(i + 1) % line.length], q = clamp((x - s) / (step[i] || 1), 0, 1); return at([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]).toArray(); };
        for (let m = 0; m < n; m++) { const A = spot(m * dash), B = spot((m + 0.55) * dash); dashes.add(A, B, alarm, j ? 0.0035 : 0.005, k * (j ? 0.7 : 1)); }
        const deep = back + 0.08, mid = at([line.reduce((a, b) => a + b[0], 0) / line.length, line.reduce((a, b) => a + b[1], 0) / line.length], deep); for (let m = 0; m < line.length && t < 1494; m++) { put(t++, mid); put(t++, at(line[m], deep)); put(t++, at(line[(m + 1) % line.length], deep)); }
        const top = line.reduce((a, b) => (b[1] > a[1] ? b : a)), low = line.reduce((a, b) => (b[1] < a[1] ? b : a)), h = g.half[1] * d; g.at = j ? at([low[0], low[1] - h * 1.6]) : at([top[0], top[1] + h * 1.7]); g.flat = [w.copy(g.at).sub(face.head).dot(r) / d, w.dot(u) / d];
      });
      for (let a = 1; a < tags.length; a++) for (let b = 0; b < a; b++) { const A = tags[a], B = tags[b]; if (A.off || B.off) continue; const y = A.half[1] * 2.4; if (Math.abs(A.flat[0] - B.flat[0]) < A.half[0] + B.half[0] && Math.abs(A.flat[1] - B.flat[1]) < y) { const by = (B.flat[1] - y - A.flat[1]); A.flat[1] += by; A.at.addScaledVector(face.u, by * A.at.distanceTo(face.head)); } }
      dashes.end(); holeGeo.setDrawRange(0, t); holeAt.needsUpdate = true; seen.copy(face.head);
    }
    function flip(i) { on = !on; since = clock; paint(); kit.cue(on ? 'whoosh' : 'notch', i || {}); kit.say({ text: on ? 'Lights out. What glows is watched' : 'Lights on. Once more, and it is night again', ms: 3500 }); kit.touch(); }
    function next() { layer = (layer + 1) % LAYERS.length; asked = -1; if (!on) on = true; show(); kit.cue('notch'); }
    function select() { const { of } = now(), t = tally(of), ids = G.nodes.filter((_, i) => of[i] === DARK || of[i] === UNKNOWN).map(n => n.id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, 'node')}: ${num(t.dark)} not watched, ${num(t.unknown)} not known`, ms: 6000 }); }
    load(); kit.cue('whoosh'); const bring = putAway(kit); // the panel of the selection takes a third of the view
    return {
      frame(dt) {
        clock += dt; busy.clear(); for (const s of kit.sources()) { if (s.kind === 'mouse') continue; let d = null; if (s.tracked && kit.palm(s, v)) { d = v.distanceTo(kit.head.pos); if (v.y < kit.head.pos.y - BROW.below) d += 1; } if (d !== null && d < BROW.near) busy.add(s.id); if (brow(s.id, d, dt)) flip({ src: s.id }); }
        const goal = on ? 1 : 0, was = k; k = still() ? goal : k + clamp(goal - k, -dt * 2.4, dt * 2.4); dome.position.copy(kit.head.pos); dome.material.uniforms.uK.value = k; dome.visible = k > 0.004; v.copy(kit.graph.position); kit.graph.getWorldPosition(v).sub(kit.head.pos).normalize(); if (v.lengthSq() > 0.5) ahead.copy(v);
        const live = clock - since < 1.8 || was !== k || S.moving; if (live || !placed) { glow(); placed = !live; } face.update(); const moved = face.head.distanceTo(seen) > 0.04; if (k > 0.004 && (moved || live)) draw(); dashes.mesh.visible = k > 0.01 && list.length > 0; pit.visible = k > 0.01 && list.length > 0; pit.material.opacity = k * (theme ? 0.62 : 0.4);
        tags.forEach((t, j) => { const a = still() ? k : k * clamp((clock - since - 0.7 - j * 0.15) * 4, 0, 1); t.mesh.visible = a > 0.01 && !t.off; t.mesh.material.opacity = a; if (t.at) t.place(face, t.at); });
      },
      intent(i) {
        if (i.type === 'drag') return ['node', 'stroke', 'badge'].includes(i.verb); if (i.type !== 'tap') return false; const s = kit.source(i.src); if (s && bareFist(kit, s)) return true; const j = ['node', 'badge'].includes(i.hit?.on) ? G.index.get(i.hit.id) ?? -1 : -1; if (j < 0) { if (asked >= 0) { asked = -1; paint(); since = Math.min(since, clock - 1); placed = false; kit.touch(); } else if (i.hit?.on === 'empty' && i.kind === 'mouse') flip(i); /* a ray that just missed a node must not turn the lights on */ return true; }
        asked = asked === j ? -1 : j; paint(); placed = false; kit.cue('select', i); kit.touch(); return true;
      },
      paint(shown) { if (G === S.G && masks) Object.assign(shown, masks); },
      uses: id => busy.has(id),
      bar() {
        const { of, why } = now(), t = tally(of), L = LAYERS[layer], none = t.dark + t.unknown, keys = [{ id: 'layer', label: `Show: ${L.label}`, icon: 'SwapHorizontal', tip: 'Logs, detection, or both', do: next }, { id: 'select', label: 'Select the dark', icon: 'Check', tip: 'Select what is not watched or not known', off: none ? null : 'Everything here is watched', do: select }, { id: 'lights', label: on ? 'Lights on' : 'Lights out', icon: on ? 'Eye' : 'EyeOff', tip: 'The same as a hand at your brow', do: () => flip() }];
        if (asked >= 0) { const s = of[asked]; return { text: `${short(kit.nameOf(G.nodes[asked].id), 18)}: ${s >= WIDE ? 'watched' : s === DARK ? 'not watched' : s === NONE ? 'not a hiding place' : 'not known'}`, sub: why[asked], keys }; }
        if (!t.lit && none) return { text: 'No known listener on your canvas', sub: `${t.dark ? `${num(t.dark)} ${t.dark === 1 ? 'says' : 'say'} no, ` : ''}${num(t.unknown)} ${t.unknown === 1 ? 'says' : 'say'} nothing about ${L.say}`, keys };
        return { text: `${num(t.lit)} watched, ${t.dark ? `${num(t.dark)} not, ` : ''}${num(t.unknown)} not known`, sub: t.wide ? `${num(t.wide)} only through their account, on your canvas` : none ? `By ${L.say}, as far as your canvas says` : 'Nobody could hide on your canvas', keys };
      },
      changed(g, same) { asked = -1; if (g.nodes.length + 64 > glows.max) return false; load(); return true; },
      /** For the tests. */
      state: () => ({ on, k, layer: LAYERS[layer].id, of: [...now().of], why: now().why, areas: list, tally: tally(now().of), asked, tags: tags.map(t => t.text) }),
      stop() { bring(); tags.forEach(t => t.dispose()); glows.dispose(); rings.dispose(); drop(dashes.mesh); drop(dome); drop(pit); },
    };
  },
};
