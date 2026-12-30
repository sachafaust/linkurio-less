// Shape shift: the nodes leave their places by links and go where their like is. What has the same type, the same kinds of links, the
// same kinds of neighbors and the same settings stands together, however far apart it was. What is left alone looks like nothing else.
// A palm that looks up is a slide: lift it, and the graph goes from one layout to the other. Percent: how much of all their traits two nodes share.
import { nearOf } from '../powers.js';
import { drop, effect, glow, short, strips } from './_fx.js';
import { apart } from './faults.js';
import { holds, pressed } from './_hands.js';
import { rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';

const SPAN = 0.3, SLICE = 5, SAME = 0.45, ALONE = 0.5, MOST = 3, LIKE = 3, TAGS = 11, SLIDE = 2.4; // metres of the hand from 0 to 100 percent; ms of a frame for the maths; how alike a group is; below this a node is alone; how many of those are named; lookalikes that are shown; signs; seconds of the first slide
const AMBER = '#ffb347', AMBER_LIGHT = '#c86a00', TEAL = '#2dd4bf', TEAL_LIGHT = '#148f8a';
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = t => t * t * (3 - 2 * t);
export const plain = t => String(t).replace(/^AWS(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');

// ---------- what a node is like: pure ----------
const NO = /(^|_)(id|ids|arn|name|title|uri|url|dns|ip|key|hash|date|time|at|description|version|tags?|updated|seen|region|account|owner)$|arn|date|time|firstseen|lastupdated|_ont_|name|module|id$/i;
/** The traits of every node: { names: [{ kind, a, b, n }], of: [[index of trait, weight]] sorted, sum: all the weight of a node }. */
export function traitsOf(G, near = nearOf(G)) {
  const n = G.nodes.length, index = new Map(), names = [], own = Array.from({ length: n }, () => new Map()), add = (i, kind, a, b, w) => { const id = `${kind}\n${a}\n${b}`; let k = index.get(id); if (k === undefined) { k = names.length; index.set(id, k); names.push({ kind, a, b, n: 0 }); } if (!own[i].has(k)) names[k].n++; own[i].set(k, w); };
  const props = new Map(); // a setting counts when several nodes have it and it takes only a few values
  G.nodes.forEach((d, i) => { if (!G.hidden[i] && d.kind === 'node') for (const [k, v] of Object.entries(d.props || {})) if (!NO.test(k) && (typeof v === 'boolean' || typeof v === 'string' && v && v.length < 25)) { let m = props.get(k); if (!m) props.set(k, m = new Map()); m.set(v, (m.get(v) || 0) + 1); } });
  G.nodes.forEach((d, i) => {
    if (G.hidden[i]) return; add(i, 'type', d.category || 'No type', d.kind === 'hub' ? 'hub' : '', 2.2); const rel = new Map(), next = new Map(); let links = 0;
    for (const { to, k } of near[i]) { const c = G.curves[k], r = `${c.type || c.label || 'link'}\n${c.a === i ? 'out' : 'in'}`, t = G.nodes[to].category || 'No type'; rel.set(r, (rel.get(r) || 0) + 1); next.set(t, (next.get(t) || 0) + 1); links++; }
    for (const [r, x] of rel) { const [a, b] = r.split('\n'); add(i, 'rel', a, b, 0.8 + 0.35 * Math.log2(x)); } for (const [t, x] of next) add(i, 'next', t, '', 0.8 + 0.35 * Math.log2(x)); add(i, 'links', links > 40 ? 'very many' : links > 12 ? 'many' : links > 4 ? 'some' : links ? 'few' : 'no', '', links > 12 || !links ? 1.4 : 0.6);
    let most = 0; if (d.kind === 'node') for (const [k, v] of Object.entries(d.props || {})) { const m = props.get(k); if (!m || m.size > 6 || !m.has(v) || most >= 10 || [...m.values()].reduce((a, b) => a + b, 0) < 3) continue; add(i, 'prop', k, String(v), 0.3); most++; }
  });
  const of = own.map(m => [...m].sort((a, b) => a[0] - b[0])); return { names, of, sum: Float64Array.from(of, l => l.reduce((s, t) => s + t[1], 0)) };
}
/** 0 to 1: the traits two nodes share, as a part of all that the two have. */
export function alike(T, i, j) { const a = T.of[i], b = T.of[j]; let x = 0, y = 0, s = 0; while (x < a.length && y < b.length) { if (a[x][0] === b[y][0]) s += Math.min(a[x++][1], b[y++][1]); else if (a[x][0] < b[y][0]) x++; else y++; } const all = T.sum[i] + T.sum[j] - s; return all > 0 ? s / all : 0; }
/** Everything about likeness, a bit at a time: yields until it is done. { T, best: for each node its lookalikes [[node, likeness]], like: how alike those are, groups: [[nodes]], the largest first, few: the group of those that have only one or two like them (-1: none), lone: the nodes like nothing else, the oddest first, the first few, alone: how many there are, of }. */
export function* compare(G, near = nearOf(G)) {
  const T = traitsOf(G, near), n = G.nodes.length, shown = []; for (let i = 0; i < n; i++) if (!G.hidden[i]) shown.push(i); yield null;
  const best = Array.from({ length: n }, () => []), density = new Float64Array(n), put = (i, j, s) => { const b = best[i]; if (b.length === LIKE && s <= b[LIKE - 1][1]) return; let k = b.length; while (k && b[k - 1][1] < s) k--; b.splice(k, 0, [j, s]); if (b.length > LIKE) b.pop(); };
  for (let x = 0; x < shown.length; x++) { const i = shown[x]; for (let y = 0; y < x; y++) { const s = alike(T, i, shown[y]); if (s > 0) { put(i, shown[y], s); put(shown[y], i, s); if (s >= SAME) { density[i] += s; density[shown[y]] += s; } } } if (x % 4 === 3) yield null; }
  const like = Float64Array.from(best, b => (b.length ? b.reduce((s, x) => s + x[1], 0) / LIKE : 0)); const lone = shown.filter(i => like[i] < ALONE && (best[i][0]?.[1] || 0) < ALONE + 0.12).sort((a, b) => like[a] - like[b]), alone = lone.length; lone.length = Math.min(alone, MOST); const odd = new Set(lone);
  // Groups: the most typical node leads, and who is like it joins. Who is like none of them goes with its nearest lookalike.
  const leaders = [], groups = [], of = new Int32Array(n).fill(-1); for (const i of [...shown].sort((a, b) => density[b] - density[a] || a - b)) { if (odd.has(i)) continue; let to = -1, most = SAME; for (let k = 0; k < leaders.length; k++) { const s = alike(T, i, leaders[k]); if (s > most) { most = s; to = k; } } if (to < 0) { to = leaders.length; leaders.push(i); groups.push([]); } groups[to].push(i); of[i] = to; } yield null;
  for (let round = 0; round < 2; round++) for (let k = 0; k < groups.length; k++) if (groups[k].length && groups[k].length < 3) for (const i of [...groups[k]]) { const b = best[i].find(([j]) => of[j] >= 0 && of[j] !== k && groups[of[j]].length >= 3); if (b && b[1] > 0.3) { groups[k].splice(groups[k].indexOf(i), 1); groups[of[b[0]]].push(i); of[i] = of[b[0]]; } }
  const some = groups.map((g, k) => ({ g, lead: leaders[k] })).filter(x => x.g.length).sort((a, b) => b.g.length - a.g.length), few = some.filter(x => x.g.length < 3), kept = few.length > 2 ? some.filter(x => x.g.length >= 3) : some; if (few.length > 2) kept.push({ g: few.flatMap(x => x.g), lead: few[0].lead, few: true }); // ones and twos stand together: a dot here and a dot there would say nothing
  for (const i of lone) kept.push({ g: [i], lead: i, lone: true }); kept.forEach((x, k) => x.g.forEach(i => { of[i] = k; }));
  return { T, best, like, lone, alone, of, groups: kept.map(x => x.g), few: kept.findIndex(x => x.few), leads: kept.map(x => (x.g.includes(x.lead) ? x.lead : x.g[0])) };
}
/** Two axes and a depth for the groups, by power iteration over their traits: groups with much in common come out close to each other. */
export function axesFor(T, leads) {
  const m = leads.length, rows = leads.map(i => T.of[i]), t = T.names.length, mean = new Float64Array(t); for (const r of rows) for (const [k, w] of r) mean[k] += w / m; const found = [], out = leads.map(() => [0, 0, 0]);
  for (let c = 0; c < 3; c++) {
    let v = Float64Array.from({ length: t }, (_, k) => Math.sin(k * 12.9898 + c * 78.233)); for (let step = 0; step < 40; step++) { for (const f of found) { let d = 0; for (let k = 0; k < t; k++) d += v[k] * f[k]; for (let k = 0; k < t; k++) v[k] -= d * f[k]; } let mv = 0; for (let k = 0; k < t; k++) mv += mean[k] * v[k]; const y = rows.map(r => r.reduce((s, [k, w]) => s + w * v[k], 0) - mv), z = new Float64Array(t); let sum = 0; rows.forEach((r, i) => { for (const [k, w] of r) z[k] += w * y[i]; sum += y[i]; }); let len = 0; for (let k = 0; k < t; k++) { z[k] -= mean[k] * sum; len += z[k] * z[k]; } len = Math.sqrt(len); if (len < 1e-9) { v.fill(0); break; } for (let k = 0; k < t; k++) v[k] = z[k] / len; }
    found.push(v); let mv = 0; for (let k = 0; k < t; k++) mv += mean[k] * v[k]; const y = rows.map(r => r.reduce((s, [k, w]) => s + w * v[k], 0) - mv), top = Math.max(1e-9, ...y.map(Math.abs)); y.forEach((x, i) => { out[i][c] = x / top; });
  } return out;
}
/** Where everybody stands on a board of w times h: { at: [[x, y, z] of each node, or null], discs: [{ x, y, r }] of each group }. r: radius of a node. Who is like nothing else stands at the edge, with room around it. */
export function likeLayout(C, n, w, h, r) {
  const ax = axesFor(C.T, C.leads), odd = new Set(C.lone), step = r * 1.42, discs = C.groups.map((g, k) => { const lone = g.length === 1 && odd.has(g[0]); let [x, y] = ax[k]; x = Math.sign(x) * Math.sqrt(Math.abs(x)); y = Math.sign(y) * Math.sqrt(Math.abs(y)); /* from a few strong axes: the crowd in the middle spreads */ if (lone) { const d = Math.hypot(x, y) || 1; x = x / d * 1.9; y = y / d * 1.5; } return { x, y, r: step * Math.sqrt(g.length) + r * 1.3 + (lone ? r * 3.4 : 0), lone }; });
  const { at, k: small } = apart(discs, w, h, r * 1.8, r * 2), out = Array(n).fill(null); discs.forEach((d, k) => { d.x = at[k][0]; d.y = at[k][1]; if (d.lone) d.r = r * 2 / small; d.r *= small; d.z = clamp(ax[k][2], -1, 1) * h * 0.08; const g = [...C.groups[k]].sort((a, b) => alike(C.T, b, C.leads[k]) - alike(C.T, a, C.leads[k]) || a - b); g.forEach((i, j) => { const q = step * small * Math.sqrt(j + (g.length > 1 ? 0.35 : 0)), a = j * 2.39996; out[i] = [d.x + Math.cos(a) * q, d.y + Math.sin(a) * q, d.z]; }); }); return { at: out, discs, small };
}
/** What sets a node apart, in words: its rarest trait. */
export function oddOf(T, i, all) {
  const l = T.of[i].map(([k, w]) => ({ t: T.names[k], s: w * Math.log((all + 1) / T.names[k].n) })).filter(x => x.t.kind !== 'links' || /many|no/.test(x.t.a)).sort((a, b) => b.s - a.s), { t } = l[0] || {}; if (!t) return 'Nothing is known about it'; const only = t.n === 1 ? 'The only' : `One of ${t.n}`, one = t.n === 1 ? 'one ' : '';
  return t.kind === 'type' ? `${only} ${short(plain(t.a), 26)}` : t.kind === 'rel' ? `${only} ${one}with ${t.b === 'in' ? 'an incoming ' : ''}${short(t.a, 22)}` : t.kind === 'next' ? `${only} ${one}linked to ${short(plain(t.a), 22)}` : t.kind === 'links' ? `${only} ${one}with ${t.a} links` : `${only} ${one}with ${short(`${t.a}: ${t.b}`, 24)}`;
}
/** Which of its two layouts a palm asks for: t0 when it began at height y0, now at y. */
export const slideOf = (t0, y0, y) => clamp(t0 + (y - y0) / SPAN, 0, 1);

export default {
  name: 'shape', label: 'Shape shift', icon: 'SkillShape', line: 'What looks alike, what looks like nothing?', rooms: ['graph'],
  how: { controller: 'Squeeze the grip and lift or lower it: by links below, by likeness above. Point at a node for its lookalikes', hand: 'Turn a palm up and lift or lower it: by links below, by likeness above. Point at a node for its lookalikes', mouse: 'Turn the wheel: by links or by likeness. Point at a node for its lookalikes' },
  needs: kit => { let n = 0; for (let i = 0; i < kit.S.G.nodes.length; i++) if (!kit.S.G.hidden[i]) n++; return n < 5 ? 'There are too few nodes on your canvas to compare' : null; },
  start(kit) {
    const { THREE, S, graph, head } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, light = () => kit.theme === 'light', amber = () => (light() ? AMBER_LIGHT : AMBER), teal = () => (light() ? TEAL_LIGHT : TEAL);
    let G = null, job = null, C = null, L = null, from = null, to = null, P = null, t = 0, goal = null, clock = 0, wait = 0, zone = 0, masks = null, tags = [], near = [], shownFor = -1, asked = -1, hot = -1, hotAt = 0, hold = null, opened = false, turned = 0, tour = -1, moved = false; const mid = V(), R = V(), U = V(), F = V(), basis = new THREE.Matrix4(), inv = new THREE.Matrix4(), face = createFacing(kit), mine = new Set(), palms = new Map(), marks = new Map(); let r0 = 0.05;
    const rings = strips(THREE, graph, 900, head.pos, 1), beams = strips(THREE, graph, 24, head.pos, 4), rail = strips(THREE, kit.scene, 6, head.pos, 8); let glass = null;

    /** The board of the likeness: it faces the wearer, a little nearer than the graph. Its measures are those of the graph. */
    function board() {
      graph.updateWorldMatrix(true, false); inv.copy(graph.matrixWorld).invert(); const room = kit.space.room(), c = Math.cos(room.g), s = Math.sin(room.g), at = (a, b, d) => kit.rig.localToWorld(V().set(a * d, b * d * c - d * s, -b * d * s - d * c)), far = 2.1, l = Math.max(room.l, -0.78), r = Math.min(room.r, 0.78), b = room.b + 0.18 /* clear of the handle under the graph */, top = Math.min(room.t - 0.08, room.b + 0.86), scale = kit.pose.scale;
      const o = at((l + r) / 2, (b + top) / 2, far), x = at((l + r) / 2 + 0.1, (b + top) / 2, far).sub(o).normalize(), y = at((l + r) / 2, (b + top) / 2 + 0.1, far).sub(o).normalize(); mid.copy(o).applyMatrix4(inv); R.copy(x).transformDirection(inv); U.copy(y).transformDirection(inv); F.crossVectors(R, U); basis.makeBasis(R, U, F).setPosition(mid); return { w: (r - l) * far / scale, h: (top - b) * far / scale };
    }
    function load() { G = S.G; job = compare(G); C = L = null; from = Float32Array.from(S.rest); to = Float32Array.from(S.rest); P = Float32Array.from(S.pos); asked = shownFor = tour = -1; clearTags(); clearNear(); }
    function done(c) {
      C = c; const B = board(); r0 = 0.02; for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i]) r0 = Math.max(r0, kit.view.radius(i)); L = likeLayout(C, G.nodes.length, B.w, B.h, r0); L.at.forEach((p, i) => { if (p) w.copy(mid).addScaledVector(R, p[0]).addScaledVector(U, p[1]).addScaledVector(F, p[2]).toArray(to, i * 3); });
      if (glass) drop(glass); const pos = [], col = []; L.discs.forEach((d, k) => { if (C.groups[k].length < 3 || d.lone) return; const c3 = rgb(hueOf(k)); for (let j = 0; j < 30; j++) for (const a of [null, j, j + 1]) { pos.push(d.x + (a === null ? 0 : Math.cos(a / 30 * 6.28318) * d.r * 1.08), d.y + (a === null ? 0 : Math.sin(a / 30 * 6.28318) * d.r * 1.08), d.z - r0 * 1.2); col.push(...c3); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(col, 3)); glass = effect(THREE, graph, g, new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, side: THREE.DoubleSide, ...glow(THREE), vertexShader: 'attribute vec3 aC; varying vec3 vC; void main() { vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uK; varying vec3 vC; void main() { gl_FragColor = vec4(vC * uK, uK); }' }), -1); glass.matrixAutoUpdate = false; glass.matrix.copy(basis); glass.matrixWorldNeedsUpdate = true; kit.touch();
    }
    /** The colour of a group: the one of its most common type. */
    const typeOf = k => { const m = new Map(); for (const i of C.groups[k]) { const c = G.nodes[i].category || 'No type'; m.set(c, (m.get(c) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); }, hueOf = k => kit.style?.nodeColor(G.nodes[C.groups[k].find(i => (G.nodes[i].category || 'No type') === typeOf(k)[0][0])]) || '#8fb7d9';
    const nameOf = (i, k = 20) => short(kit.nameOf(G.nodes[i].id) || plain(G.nodes[i].category || 'node'), k);
    function clearTags() { tags.forEach(x => x.tag.dispose()); tags = []; } function clearNear() { near.forEach(x => x.tag.dispose()); near = []; shownFor = -1; }
    function signs() {
      clearTags(); if (!C || zone < 2) return; face.update(); const far = face.at(mid), put = (text, d, low, edge, ids, deg) => { const tag = createTag(kit, text, { edge, deg }), y = d.y + low; if (tags.some(x => Math.abs(x.d.x - d.x) < (x.tag.half[0] + tag.half[0]) * far * 1.04 && Math.abs(x.y - y) < tag.half[1] * far * 2.3)) return tag.dispose(); tags.push({ tag, d, y, ids }); };
      const down = far * 0.02; let n = 0; L.discs.forEach((d, k) => { if (d.lone && n < MOST) { n++; put(`${nameOf(C.groups[k][0], 15)}: like nothing else`, d, -d.r - down, amber(), C.groups[k], 2.1); } }); const order = L.discs.map((_, k) => k).sort((a, b) => C.groups[b].length - C.groups[a].length); order.forEach(k => { const d = L.discs[k]; if (tags.length >= TAGS || d.lone || C.groups[k].length < 3) return; const [[type, m], more] = typeOf(k), g = C.groups[k].length; put(k === C.few ? `Few of their kind, ${g}` : m >= g * 0.6 ? `${short(plain(type), 22)}, ${g}` : `${short(plain(type), 14)}${more ? ` and ${typeOf(k).length > 2 ? 'others' : short(plain(more[0]), 14)}` : ''}, ${g}`, d, -d.r * 1.08 - down, hueOf(k), C.groups[k], 1.85); });
    }
    /** zone 0: by links, 1: on the way, 2: by likeness. Masks and signs change only between them. */
    function look() { const z = !C ? 0 : t > 0.9 ? 2 : t > 0.12 ? 1 : 0; if (z === zone) return; zone = z; signs(); mark(); kit.view.labelBudget(z ? 0 : kit.captions()); kit.touch(); }
    const focus = () => (asked >= 0 ? asked : hot);
    function mark() {
      if (!C) { masks = null; return; } const n = G.nodes.length, halo = new Uint8Array(n), i = focus(); let dim = null; if (i >= 0) { halo[i] = 1; for (const [j] of C.best[i]) halo[j] = 1; if (asked >= 0) dim = halo.map(x => 1 - x); } else for (const j of C.lone.slice(0, MOST)) halo[j] = 1;
      masks = { halo, dim }; if (zone === 2) masks.curveHidden = new Uint8Array(G.curves.length).fill(1); else if (zone === 1) masks.dimCurves = new Uint8Array(G.curves.length).fill(1); kit.repaint();
    }
    /** The lookalikes of a node: lines to them, and how alike they are. */
    function showNear(i) { if (i === shownFor) return; clearNear(); shownFor = i; if (i >= 0 && C) for (const [j, s] of C.best[i]) near.push({ j, tag: createTag(kit, `${Math.round(s * 100)}%`, { edge: teal(), deg: 2 }) }); mark(); kit.touch(); }
    function ask(i, src) { asked = i === asked ? -1 : i; hot = -1; showNear(asked); kit.cue(asked >= 0 ? 'select' : 'clear', { src }); kit.touch(); }
    const slide = x => { goal = clamp(x, 0, 1); }; function nextLone() { if (!C?.lone.length) return; tour = (tour + 1) % Math.min(MOST, C.lone.length); if (t < 0.9) slide(1); asked = -1; ask(C.lone[tour]); }
    function keep() { const ids = (asked >= 0 ? [asked, ...C.best[asked].map(b => b[0])] : C.lone.slice(0, MOST)).map(i => G.nodes[i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, 'node')}`, ms: 5000 }); }

    // ---------- the hand that slides
    function watch(dt) {
      let on = null; for (const s of kit.sources()) {
        if (s.kind === 'mouse' || !s.tracked || !kit.palm(s, v)) { palms.delete(s.id); continue; } const was = hold?.id === s.id, up = s.kind === 'hand' && s.joints && s.joints.palm[1] > (was ? 0.35 : 0.62) && !pressed(s), grip = s.kind !== 'hand' && holds(kit, s); /* not a fist: a relaxed hand looks like one */ if (!(up || grip) || !was && (grip && s.hit?.on === 'panel' || v.y < head.pos.y - 0.8)) { palms.delete(s.id); continue; }
        palms.set(s.id, (palms.get(s.id) || 0) + dt); if (palms.get(s.id) > (s.kind === 'hand' ? 0.18 : 0) && (!on || was)) on = { s, at: v.clone() };
      }
      if (!on || !C) { if (hold) { hold = null; if (t < 0.07 || t > 0.93) slide(Math.round(t)); kit.touch(); } return; }
      if (hold?.id !== on.s.id) { hold = { id: on.s.id, y: on.at.y, t, live: false, side: on.s.hand === 'left' ? 1 : -1, notch: Math.round(t * 10) }; kit.touch(); } hold.at = on.at; if (!hold.live && Math.abs(on.at.y - hold.y) > 0.025) { hold.live = true; hold.y = on.at.y; hold.t = t; goal = null; kit.touch(); }
      if (hold.live) { const x = slideOf(hold.t, hold.y, on.at.y); if (x === 0 || x === 1) { hold.y = on.at.y; hold.t = x; } /* at an end the slide goes along, so the way back starts at once */ t = x; const k = Math.round(t * 10); if (k !== hold.notch) { hold.notch = k; kit.cue('notch', { src: hold.id }); kit.touch(); } }
    }
    /** The slide beside that hand. */
    function drawRail() {
      rail.begin(); let label = null; if (hold) { const x = hold.at, a = v.set(0, 0, 0).subVectors(x, head.pos).setY(0).normalize(), ox = -a.z * 0.1 * hold.side, oz = a.x * 0.1 * hold.side, y0 = x.y - t * SPAN + 0.03, px = x.x + ox, pz = x.z + oz, lo = [px, y0, pz], hi = [px, y0 + SPAN, pz], at = [px, y0 + t * SPAN, pz], c = rgb(teal()); rail.add(lo, hi, light() ? [0.5, 0.52, 0.55] : [0.42, 0.45, 0.5], 0.003, 0.8); if (t > 0.01) rail.add(lo, at, c, 0.0045, 1); rail.add(at, [at[0], at[1] + 1e-4, at[2]], [1, 1, 1], 0.011, 1);
        const k = Math.round(t * 10) * 10; label = marks.get(k); if (!label) marks.set(k, label = createTag(kit, k === 0 ? 'By links' : k === 100 ? 'By likeness' : `${k}% likeness`, { edge: teal(), deg: 2.4 })); w.set(px + ox * 0.55, at[1] + 0.045, pz + oz * 0.55); kit.inGraph(w, w); label.place(face, w); label.mesh.renderOrder = 9; }
      for (const m of marks.values()) m.mesh.visible = m === label; rail.end();
    }
    function draw() {
      const A = [0, 0, 0], B = [0, 0, 0], k = smooth(clamp((t - 0.7) / 0.3, 0, 1)); rings.begin(); beams.begin(); if (L && k > 0.01) {
        L.discs.forEach((d, g) => { const m = C.groups[g].length; if (m < 3 && !d.lone) return; const c = rgb(d.lone ? amber() : hueOf(g)), q = d.lone ? 22 : 26, r = d.lone ? d.r * (1 + (still() ? 0 : 0.07 * Math.sin(clock * 3))) : d.r * 1.08; for (let j = 0; j < q; j++) { [[j, A], [j + (d.lone ? 1 : 0.55), B]].forEach(([a, o]) => { a = a / q * 6.28318; w.copy(mid).addScaledVector(R, d.x + Math.cos(a) * r).addScaledVector(U, d.y + Math.sin(a) * r).addScaledVector(F, d.z).toArray(o); }); rings.add(A, B, c, r0 * (d.lone ? 0.1 : 0.05), k * (d.lone ? 1 : 0.8)); } }); }
      if (shownFor >= 0) { const c = rgb(teal()), i = shownFor * 3; for (const x of near) { const j = x.j * 3; for (let q = 0; q < 3; q++) { A[q] = S.pos[i + q]; B[q] = S.pos[j + q]; } beams.add(A, B, c, r0 * 0.1, 0.95); w.fromArray(B); const d = face.at(w); (x.at ||= V()).copy(w).addScaledVector(face.r, d * x.tag.half[0] + r0 * 1.5); } fanOut(); for (const x of near) x.tag.place(face, x.at); }
      rings.end(); beams.end(); if (glass) { glass.visible = k > 0.01; glass.material.uniforms.uK.value = k * (light() ? 0.13 : 0.1); } for (const x of tags) { w.copy(mid).addScaledVector(R, x.d.x).addScaledVector(U, x.y).addScaledVector(F, x.d.z + r0 * 1.5); const d = face.at(w), under = hot >= 0 && x.ids.includes(hot) || near.some(y => y.at && Math.abs(v.subVectors(y.at, w).dot(face.r)) < (x.tag.half[0] + y.tag.half[0]) * d && Math.abs(v.dot(face.u)) < (x.tag.half[1] + y.tag.half[1]) * d); x.tag.place(face, w); x.tag.mesh.material.opacity = k * (under ? 0.1 : asked >= 0 && !x.ids.includes(asked) ? 0.25 : 1); /* a percentage or the card of the node lies over it */ }
    }
    /** Percents that would stand on each other move apart. */
    function fanOut() { for (let a = 1; a < near.length; a++) for (let b = 0; b < a; b++) { const p = near[a].at, q = near[b].at, d = face.at(q), need = near[a].tag.half[1] * 2.2 * d, dx = Math.abs(v.subVectors(p, q).dot(face.r)), dy = v.dot(face.u); if (dx < near[a].tag.half[0] * 2.1 * d && Math.abs(dy) < need) p.addScaledVector(face.u, (dy < 0 ? -need : need) - dy); } }
    function places() {
      const e = smooth(t); for (let i = 0; i < P.length; i += 3) { const b = e * (1 - e) * 1.1, s = ((i * 31) % 13) / 13 - 0.5; P[i] = from[i] + (to[i] - from[i]) * e + U.x * b * s; P[i + 1] = from[i + 1] + (to[i + 1] - from[i + 1]) * e + U.y * b * s; P[i + 2] = from[i + 2] + (to[i + 2] - from[i + 2]) * e + U.z * b * s; } // each on its own bow, so that one can follow it
    }
    load();
    return {
      get rate() { return still() ? 1e3 : 16; }, positions: () => (t > 0.001 ? P : null), hide: [],
      changed(g, same) { if (!same) return false; zone = 0; load(); masks = null; return true; },
      frame(dt) {
        clock += dt; if (!C) { const a = performance.now(); while (performance.now() - a < SLICE) { const x = job.next(); if (x.done) { done(x.value); mark(); wait = 0.35; break; } } } else if (!opened && (wait -= dt) <= 0) { opened = true; slide(1); kit.cue('whoosh', {}); }
        const was = t; watch(dt); if (goal !== null && !hold?.live) { const d = goal - t; t = still() || Math.abs(d) < 0.004 ? goal : t + Math.sign(d) * Math.min(Math.abs(d), dt / SLIDE * (turned ? 3 : 1)); if (t === goal) { goal = null; turned = 0; } } if (t !== was || moved) { places(); S.moving = true; moved = t !== was; } look();
        const i = asked >= 0 ? -1 : kit.pointed(); if (i !== hot) { hot = i; hotAt = clock; } if (asked < 0 && C && hot !== shownFor && (hot < 0 || clock - hotAt > 0.12)) showNear(hot); face.update(); draw(); drawRail();
      },
      wheel(by) { if (!C) return; turned = 1; slide((goal ?? t) + Math.log(by) * 1.1); },
      intent(i) {
        if (i.type === 'drag') { if (i.phase === 'start') { const take = i.verb === 'carry' && i.hit?.on !== 'handle' || !!hold?.live && hold.id === i.src; if (take) mine.add(i.id); return take; } if (!mine.has(i.id)) return false; if (i.phase !== 'move') mine.delete(i.id); return true; }
        if (i.type === 'gripped') return true; if (i.type !== 'tap' || i.hit?.on === 'panel') return false; const k = i.hit?.on === 'node' || i.hit?.on === 'badge' ? S.G.index.get(i.hit.id) ?? -1 : -1; if (k >= 0 && C) ask(k, i.src); else if (asked >= 0) ask(asked, i.src); return true;
      },
      paint(shown) { if (masks && G === S.G) Object.assign(shown, masks); },
      bar() {
        const all = C ? C.of.reduce((s, x) => s + (x >= 0 ? 1 : 0), 0) : 0, i = focus(), off = C ? null : 'Still comparing', high = (goal ?? t) > 0.5, keys = [{ id: 'side', label: high ? '\u00a0By links\u00a0' : '\u00a0By likeness\u00a0', icon: high ? 'GraphOutline' : 'SkillShape', tip: high ? 'Back to the layout you know' : 'What is alike goes together', off, do: () => slide(high ? 0 : 1) }, { id: 'lone', label: '\u00a0Next loner\u00a0', icon: 'ChevronRight', tip: 'A node that looks like nothing else', off: off || (C.lone.length ? null : 'Everything here has something like it'), do: nextLone }, { id: 'keep', label: '\u00a0Keep selected\u00a0', icon: 'Check', tip: asked >= 0 ? 'Select this node and its lookalikes' : 'Select those that look like nothing else', off: off || (asked >= 0 || C.lone.length ? null : 'Press a node first'), do: keep }];
        if (!C) return { text: 'Comparing the nodes', sub: 'Types, links, neighbors and settings', keys }; const groups = C.groups.filter(g => g.length >= 3).length;
        if (i >= 0 && C.best[i]) { const b = C.best[i][0], odd = C.lone.includes(i); return { text: odd ? `${nameOf(i, 18)}: like nothing else` : b ? `${Math.round(b[1] * 100)}% like ${nameOf(b[0], 20)}` : `${nameOf(i)}: like nothing`, sub: `${oddOf(C.T, i, all)} on your canvas`, keys }; }
        return { text: hold?.live ? `${Math.round(t * 100)}% by likeness` : C.lone.length ? `${plural(C.alone, 'node')} like nothing else` : `Everything has something like it`, sub: hold?.live ? 'Lift it for likeness, lower it for links' : C.alone > MOST ? `The ${MOST} oddest stand apart, on your canvas` : `${plural(groups, 'group')} of lookalikes on your canvas`, keys };
      },
      uses: id => !!hold?.live && hold.id === id,
      state: () => ({ ready: !!C, t, goal, zone, held: !!hold?.live, asked, hot, lone: C ? [...C.lone] : [], groups: C ? C.groups.map(g => g.length) : [], near: C && focus() >= 0 ? C.best[focus()] : [], small: L?.small, sliding: goal !== null, signs: tags.map(x => x.tag.text) }),
      stop() { clearTags(); clearNear(); for (const m of marks.values()) m.dispose(); for (const s of [rings, beams, rail]) drop(s.mesh); if (glass) drop(glass); kit.view.labelBudget(kit.captions()); },
    };
  },
};
