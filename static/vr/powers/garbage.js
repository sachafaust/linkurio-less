// Garbage file: all that looks like trash lands in one heap at the feet of the graph: not used for long, owned by nobody, switched off,
// with a name for a short time. A hand digs in it. What can still reach a key, an administrator or data glows green, and pulled out it
// says why it is trash and what it still reaches. The reasons are guesses from the properties, so each of them is named.
import { isAdmin, isData, isFinding, isKey, lastUsed, madeAt, owners, today } from './_facts.js';
import { bareFist, short, strips } from './_fx.js';
import { handAt, holds, pressed } from './_hands.js';
import { createFacing, createTag } from './_tag.js';
import { createSettle, createSheet, createStage, cut, cutMiddle, factsOf, holdsOthers, meet, putAway, waysOf } from './_scenery.js';

export const MOST = 200, STEPS = 3; // files in the heap, and how many links away something still counts
const FAR = 1.45, NEAR = 1.3, W = 0.105, H = 0.074, SEGMENTS = 28, DAY = 864e5, DISK = /(Volume|BlockStorage|Disk|NetworkInterface)$/i, TEMP = /(?:^|[^a-z])(te?mp|test|old|backup|bak|copy|poc|demo|deprecated|unused|scratch|sandbox|delete)(?:[^a-z]|$)/i, OFF = /^(stopped|disabled|inactive|detached|deprecated|suspended|archived|deleted|deleting|pendingdeletion|terminated|expired)$/i; // metres to the heap and to what is pulled out; from file to file in it
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, text = v => (v == null ? '' : String(v)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- pure ----------------------------------------------------------------------------
/** '3 years', '5 months', '12 days'. */
export function span(ms) { const d = Math.max(1, Math.round(ms / DAY)); return d >= 700 ? `${Math.floor(d / 365)} years` : d >= 60 ? `${Math.floor(d / 30.4)} months` : plural(d, 'day'); }
/** Why a node looks like trash: { score, why: [sentences], the strongest first }. now: "old" is counted from there. owned: its account is known. links: how many it has that lead somewhere, alone: none at all, used: something holds on to it. */
export function reasons(n, { now, owned = true, links = 1, alone = false, about = true, used: busy = false } = {}) {
  const p = n?.props || {}, out = [], add = (k, t) => out.push([k, t]), used = lastUsed(n), made = madeAt(n), word = TEMP.exec([p.name, p._ont_name, p.id, p.title].map(text).join(' '))?.[1], state = [p.state, p._ont_state, p.status, p.key_state, p.lifecycle_state].map(text).find(s => OFF.test(s));
  if (isFinding(n)) return about ? { score: 0, why: [] } : { score: 3, why: ['It is a finding about nothing here'] };
  if (used !== null && now - used > 90 * DAY) add(3, `Not used for ${span(now - used)}`); else if (used === null && p.inactiveInLast90Days === true) add(3, 'Not used for 90 days'); else if (used === null && made !== null && now - made > 730 * DAY) add(1.5, `${span(now - made)} old, no use on record`);
  if (word) add(2, `Its name says "${word.toLowerCase()}"`); if (state) add(2, `Its state is "${state.toLowerCase()}"`); else if (!busy && DISK.test(n?.category || '') && /^(available|unattached)$/i.test(text(p.state))) add(2, 'Attached to nothing'); /* a database that is available is in use */ else if (p.enabled === false || p.is_active === false || p.active === false) add(2, 'It is switched off');
  if (alone) add(2, 'Linked to nothing'); else if (!links) add(1, 'Linked to nothing but its account'); if (!owned) add(1, 'Nobody here owns it');
  out.sort((a, b) => b[0] - a[0]); return { score: out.reduce((a, x) => a + x[0], 0), why: out.map(x => x[1]) };
}
// When nothing here looks like trash, the skill still shows how it works: real nodes, with made-up reasons, and it says so everywhere.
const SAMPLES = [{ score: 5, why: ['Not used for 2 years', 'Its name says "old"'] }, { score: 4, why: ['It is switched off', 'Nobody here owns it'] }, { score: 3, why: ['Not used for 7 months'] }];
/** The heap of this canvas, or the made-up one, { sample: true }. */
export const orSample = G => { const h = heapOf(G); if (h.list.length) return h; const s = heapOf(G, 24, true); return { ...s, all: s.list.length, sample: true }; };
/** The heap: { list: [{ i, score, why, self, to: [{ i, far }] }] the worst first, green: the places in the list of those that still reach something, best: the first of them }. */
export function heapOf(G, most = MOST, sample = false) {
  const near = waysOf(G), facts = G.nodes.map(n => factsOf(G, n)), own = owners(G), known = own.some(Boolean), now = today({ nodes: facts }), list = [], good = facts.map((n, i) => !G.hidden[i] && !G.grey?.[i] && G.nodes[i].kind !== 'hub' && !isFinding(n) && (isKey(n) || isData(n) || isAdmin(n)));
  const degree = new Uint32Array(facts.length), about = new Uint8Array(facts.length), tied = new Uint8Array(facts.length); G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k]) return; degree[c.a]++; degree[c.b]++; if (/ATTACHED|NETWORK_INTERFACE|USES/.test(c.type || '')) tied[c.a] = tied[c.b] = 1; if (!isFinding(facts[c.b])) about[c.a] = 1; if (!isFinding(facts[c.a])) about[c.b] = 1; });
  facts.forEach((n, i) => { if (G.hidden[i] || G.grey?.[i] || G.nodes[i].kind === 'hub' || holdsOthers(n)) return; if (sample) { if ((i * 7) % 10 < 4 && !isFinding(n)) list.push({ i, ...SAMPLES[i % SAMPLES.length], self: '', to: [] }); return; } const r = reasons(n, { now, owned: !known || !!own[i], links: near[i].length, alone: !degree[i], about: !!about[i], used: !!tied[i] }); if (r.score >= 1.5) list.push({ i, ...r, self: isKey(n) ? 'a key or secret' : isAdmin(n) ? 'an administrator' : '', to: [] }); });
  list.sort((a, b) => b.score - a.score || a.i - b.i); let sure = list.findIndex(x => x.score < 2); if (sure < 0) sure = list.length; if (sure >= 5) list.length = sure; /* what is only old counts when little else is there */ const all = list.length; list.length = Math.min(list.length, most); const inside = new Set(list.map(x => x.i)), at = new Int32Array(facts.length).fill(-1);
  list.forEach((x, k) => { const q = [[x.i, 0]]; at[x.i] = k; for (let h = 0; h < q.length && q.length < 600; h++) { const [i, far] = q[h]; if (far === STEPS) break; for (const { to } of near[i]) { if (at[to] === k) continue; at[to] = k; q.push([to, far + 1]); if (good[to]) x.to.push({ i: to, far: far + 1 }); } } x.to.sort((a, b) => inside.has(a.i) - inside.has(b.i) || a.far - b.far || a.i - b.i); });
  const worth = x => x.score + Math.min(4, x.to.reduce((a, t) => a + 1.5 / t.far, 0)) + (x.self ? 2 : 0), green = [...list.keys()].filter(k => list[k].to.length || list[k].self).sort((a, b) => worth(list[b]) - worth(list[a]) || a - b); return { list, green, all, best: green[0] ?? -1 };
}
const known = new WeakMap(), heapIn = G => { let h = known.get(G); if (!h || h.hidden !== G.hidden || h.grey !== G.grey) known.set(G, h = Object.assign(orSample(G), { hidden: G.hidden, grey: G.grey })); return h; }; // the menu asks again and again whether there is something
/** Where n files lie: [{ x, y, z, turn }] in metres from the middle of the bottom: rows that get shorter to the top, as many layers behind each other as it takes. */
export function pile(n, wide = 1.25) {
  const most = Math.max(4, Math.floor(wide / W)), rows = n > 60 ? 5 : 4, holds = c => { let k = 0; for (let j = 0; j < rows; j++) k += Math.max(0, c - j); return k; }, layers = Math.max(1, Math.ceil(n / holds(most))), each = Math.ceil(n / layers), out = []; let c = 1; while (holds(c) < each) c++;
  const some = q => { const s = Math.sin((out.length + 1) * q) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let l = 0; l < layers; l++) { let left = Math.min(each, n - out.length); for (let j = 0; left > 0; j++) { const k = Math.min(left, c - j); left -= k; for (let i = 0; i < k; i++) { const a = some(12.9898), b = some(78.233); out.push({ x: (i - (k - 1) / 2 + (l % 2) * 0.4 - 0.2) * W + a * 0.045, y: j * H + b * 0.03, z: l * 0.07 + j * 0.02 + a * 0.02, turn: b * 1.1 }); } } } return out;
}

const VS = /* glsl */`uniform vec3 uX, uY, uZ; uniform float uGrow; attribute vec4 aAt; attribute vec3 aLook; varying vec2 vQ; varying vec3 vLook;
void main() { float c = cos(aAt.w), s = sin(aAt.w), k = aLook.y * uGrow; vec2 q = position.xy * vec2(0.128, 0.158) * k; q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); vQ = position.xy; vLook = aLook; gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.xyz + uX * q.x + uY * q.y + uZ * 0.012, 1.); }`;
const FS = /* glsl */`uniform vec3 uPaper, uEdge, uGreen; uniform float uNow; varying vec2 vQ; varying vec3 vLook; float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return max(d.x, d.y); }
void main() { vec2 p = vQ * vec2(0.81, 1.); float e = box(p, vec2(0.39, 0.48)), fold = (p.x + p.y - 0.64) * 0.7071; if (max(e, fold) > 0.) discard; float w = fwidth(p.y) + 0.004, rim = 1. - smoothstep(0.018, 0.018 + w, -max(e, fold)), flap = step(0.16, p.x) * step(0.25, p.y) * (1. - smoothstep(0.012, 0.012 + w, min(abs(p.x - 0.165), abs(p.y - 0.255))));
  float rows = step(abs(p.x), 0.25) * (step(abs(p.y + 0.30), 0.012) + step(abs(p.y + 0.38), 0.012) * step(p.x, 0.08)); float g = vLook.x; vec3 c = mix(uPaper * vLook.z, mix(uPaper, uGreen, 0.22), g); c = mix(c, mix(uEdge, uGreen, g), max(max(rim, flap), rows * 0.55)); c += uGreen * g * 0.16 * (1. - smoothstep(0., 0.5, length(p))); gl_FragColor = vec4(c, 1.); }`;
const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

export default {
  name: 'garbage', label: 'Garbage file', icon: 'SkillGarbage', line: 'What looks like trash and still has keys?', rooms: ['graph'],
  how: { controller: 'Hold the grip and sweep through the heap to dig. Point at a green file and pull the trigger to take it out.', hand: 'Wave your hand through the heap to dig. Pinch a green file to take it out.', mouse: 'Drag across the heap to dig. Click a green file to take it out.' },
  needs: kit => (!kit.S.G.nodes.length ? 'There are no nodes on your canvas yet' : heapIn(kit.S.G).list.length ? null : 'It needs a few more nodes on your canvas'),
  start(kit) {
    const { THREE, S, graph } = kit, pale = kit.theme === 'light' ? [0.10, 0.46, 0.05] : [0.80, 1, 0.70], V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, light = kit.theme === 'light', GREEN = light ? '#2f8f1d' : '#8cff66', green = hex(GREEN), G = S.G, name = i => kit.nameOf(G.nodes[i].id) || G.nodes[i].category || 'this node';
    let heap = heapIn(G), n = heap.list.length, big = Math.max(clamp(Math.sqrt(75 / n), 1, 1.45), Math.min(2.1, Math.max(0, ...heap.list.slice(0, 20).map(x => kit.view.radius(x.i))) * (kit.pose.to?.scale ?? kit.pose.scale) * 26)), /* on a small canvas nodes are large, and a file has to show round its node */ stage = null, P = null, clock = 0, out = -1, found = [], since = -9, dug = 0, busy = 1.5, tags = [], card = null; const turn = new THREE.Matrix4(), O = V(), X = V(), Y = V(), Z = V(), settle = createSettle(kit), home = pile(n, 1.25 / big).map(h => ({ ...h, x: h.x * big, y: h.y * big })), item = new Map(), points = new Map(), taken = new Map(), hot = new Uint8Array(n), wormy = heap.best >= 0;
    // x, y: how far a file was pushed off its place; vx, vy: how fast it still moves; sink: how far it falls once it was turned over; lift: 0 in the heap, 1 pulled out
    const M = Array.from({ length: n }, (_, k) => ({ x: 0, y: 0, vx: 0, vy: 0, turn: home[k].turn, spin: 0, lift: 0, glow: 0, sink: 0, seed: (Math.sin(k * 91.7) + 1) / 2 })); heap.list.forEach((x, k) => item.set(x.i, k)); { const g = heap.best; if (g >= 0 && n > 6) { let m = 0, d = 9; home.forEach((h, k) => { const q = Math.abs(h.x) + Math.abs(h.y - 0.12); if (q < d) { d = q; m = k; } }); [home[g], home[m]] = [home[m], home[g]]; } } // the best one lies in the middle
    for (const k of heap.green) hot[k] = 1;
    const face = createFacing(kit), lines = strips(THREE, graph, 200, face.head, 5), worm = strips(THREE, graph, SEGMENTS * 2, face.head, 6), geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.instanceCount = n;
    const aAt = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), aLook = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); aAt.setUsage(THREE.DynamicDrawUsage); aLook.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aAt', aAt); geo.setAttribute('aLook', aLook); const at3 = c => new THREE.Vector3(...hex(c));
    const files = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uX: { value: X }, uY: { value: Y }, uZ: { value: Z }, uGrow: { value: 0 }, uNow: { value: 0 }, uPaper: { value: at3(light ? '#dfe2e6' : '#343c47') }, uEdge: { value: at3(light ? '#8b939d' : '#66717f') }, uGreen: { value: at3(GREEN) } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, toneMapped: false })); files.frustumCulled = false; files.renderOrder = 0; files.raycast = () => {}; graph.add(files);

    /** The heap has its own axes, in the space of the graph: one metre to the right, up, and away from the wearer. */
    function build() {
      stage = createStage(kit); const R = stage.room, y0 = Math.max(R.b + 0.13, -0.15) + 0.045 * big, mid = clamp(0, R.l + 0.5, Math.max(R.l + 0.5, R.r - 0.5)); stage.graph(mid, y0, FAR, O); kit.inGraph(stage.world(mid, y0, FAR, v).add(stage.r), X).sub(O); kit.inGraph(stage.world(mid, y0, FAR, v).add(stage.up), Y).sub(O); kit.inGraph(stage.world(mid, y0, FAR, v).add(stage.f), Z).sub(O); stage.mid = mid; stage.y0 = y0; stage.out = clamp(0.36, y0 + 0.3, R.t - 0.2);
      P = S.rest.slice(); const c = V(), k = 0.8; let m = 0; for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i] && !item.has(i)) { c.add(v.fromArray(S.rest, i * 3)); m++; } if (m) c.divideScalar(m); stage.graph(mid, Math.min(0.46, R.t - 0.22), 3.3, w); for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i]) for (let q = 0; q < 3; q++) P[i * 3 + q] = (S.rest[i * 3 + q] - c.getComponent(q)) * k + w.getComponent(q); settle.set(); back = P.slice(); aim();
    }
    let back = null, goals = []; const beside = new Map(); // back: where the rest of the graph stands
    /** What the pulled one still reaches stands beside it, one below the other. */
    function aim() { P.set(back); goals = []; beside.clear(); if (out < 0) return; const to = heap.list[out].to.filter(t => t.i !== heap.list[out].i).slice(0, 4); to.forEach((t, j) => { const y = stage.out + 0.24 - j * 0.13 - (4 - to.length) * 0.03; stage.graph(stage.mid + 0.36 + (j % 2) * 0.06, y, NEAR, w).toArray(P, t.i * 3); goals.push(t); if (item.has(t.i)) beside.set(item.get(t.i), w.toArray()); }); }
    const inHeap = k => home[k].x + M[k].x, highIn = k => home[k].y + M[k].y;
    /** A push at a place in the heap: what lies there rolls aside. */
    function push(x, y, dx, dy, size = 0.17) { size *= big;
      let any = false; for (let k = 0; k < n; k++) { if (k === out) continue; const m = M[k], a = inHeap(k) - x, b = highIn(k) - y, d = Math.hypot(a, b); if (d > size) continue; const f = (1 - d / size) * (found.includes(k) ? 0.35 : 1), l = d || 1; m.vx += (a / l * 1.2 + dx * 7) * f; m.vy += (b / l * 0.7 + 0.8 + dy * 5) * f; m.spin += (m.seed - 0.5) * 16 * f; m.sink = Math.min(home[k].y * 0.8, m.sink + 0.09 * f * big); any = true; } if (any) busy = 1.6; return any;
    }
    function reveal(k, src) {
      if (k < 0 || found.includes(k)) return; found.push(k); if (k === heap.best) since = clock; busy = 1.6; kit.cue(k === heap.best ? 'arrive' : 'catch', { src }, { at: worldOf(k).toArray(), count: found.length }); kit.repaint(); kit.touch(); if (k === heap.best && found.length > 1) kit.say({ text: `There it is: ${short(name(heap.list[k].i), 34)}`, ms: 5000 });
    }
    const hidden = () => heap.green.filter(k => !found.includes(k)), worldOf = k => graph.localToWorld(v.copy(O).addScaledVector(X, inHeap(k)).addScaledVector(Y, highIn(k)).addScaledVector(Z, home[k].z));
    /** The second find is the best one, wherever it was dug. */
    function next(x, y) { const left = hidden(); if (!left.length) return -1; if (left.includes(heap.best) && (found.length || left.length < 3)) return heap.best; return left.reduce((a, k) => { const d = Math.hypot(inHeap(k) - x, highIn(k) - y); return d < a[1] ? [k, d] : a; }, [-1, 9])[0]; }
    function dig() { putBack(true); const left = hidden(), k = left.length > 2 && !found.length ? left.at(-1) : left.includes(heap.best) ? heap.best : left[0]; const m = k ?? Math.floor(clock * 7) % n; push(inHeap(m), highIn(m), M[m].seed - 0.5, 0.1, 0.26); kit.cue('whoosh', {}); if (k !== undefined) reveal(k); else kit.touch(); }
    function pull(k, src) {
      if (k === out) return putBack(); if (hot[k]) { if (!found.includes(k)) reveal(k, src); } out = k; busy = 1.6; aim(); kit.say(''); kit.cue('grab', { src }); paper(); kit.repaint(); kit.touch();
    }
    function putBack(quiet) { if (out < 0) return; out = -1; busy = 1.6; aim(); tags.forEach(t => t.dispose()); tags = []; card?.dispose(); card = null; if (!quiet) kit.cue('drop'); kit.repaint(); kit.touch(); }
    /** The card that says why it is trash, and the names of what it still reaches. */
    function paper() {
      tags.forEach(t => t.dispose()); card?.dispose(); const x = heap.list[out], why = x.why.slice(0, 4), h = 186 + why.length * 50 + 66; card = createSheet(kit, graph, 620, h, 8); const ink = light ? '#303030' : '#f0f0f0', soft = light ? '#6b6b6b' : '#a9adb6', more = x.to.length;
      card.draw((g, cw, ch, font) => { g.beginPath(); g.roundRect(4, 4, cw - 8, ch - 8, 26); g.fillStyle = light ? '#ffffff' : '#12161b'; g.fill(); g.lineWidth = 5; g.strokeStyle = hot[out] ? GREEN : soft; g.stroke(); g.fillStyle = ink; g.font = font(42, 700); g.fillText(cutMiddle(g, name(x.i), cw - 72), 36, 52); g.fillStyle = soft; g.font = font(31); g.fillText(cut(g, G.nodes[x.i].category || '', cw - 72), 36, 98); g.fillText(heap.sample ? 'Made-up reasons, as a sample' : 'It looks like trash because', 36, 142);
        why.forEach((t, j) => { g.fillStyle = soft; g.beginPath(); g.arc(46, 189 + j * 50, 6, 0, 7); g.fill(); g.fillStyle = ink; g.font = font(35); g.fillText(cut(g, t, cw - 104), 68, 190 + j * 50); }); g.fillStyle = hot[out] ? GREEN : soft; g.font = font(35, 600); g.fillText(cut(g, more ? `Still reaches ${more} that matter${more === 1 ? 's' : ''}` : x.self ? `It is ${x.self} itself` : 'Reaches no key and no data', cw - 72), 36, ch - 48); });
      card.high = h / 620; tags = goals.map(t => createTag(kit, `${short(name(t.i), 22)}  ·  ${plural(t.far, 'step')}`, { edge: GREEN, deg: 2 }));
    }
    const mark = heap.sample ? createTag(kit, 'Made-up sample', { edge: '#f2b84b', deg: 2.2 }) : null;
    build(); const bring = putAway(kit); kit.view.labelBudget(0); // names would lie over each other in a heap. What is pointed at still says its name

    // ---------- hands
    /** Where a hand, or its ray, is in the heap: metres to the right and up, or null. */
    function inside(s) {
      const p = handAt(kit, s, v); graph.localToWorld(w.copy(O)); if (p) { const a = p.clone().sub(w), z = a.dot(stage.f); if (z > -0.35 && z < 0.5) return [a.dot(stage.r), a.y]; } if (!s.ray || s.kind !== 'mouse' && !s.tracked || s.hit?.on === 'panel') return null; const m = meet(s.ray.o, s.ray.d, w, stage.f); return m && [(m[0] - w.x) * stage.r.x + (m[2] - w.z) * stage.r.z, m[1] - w.y];
    }
    const over = p => p && Math.abs(p[0]) < 0.95 && p[1] > -0.12 && p[1] < 0.62;
    /** The file under a place in the heap, the front one first. */
    const under = p => { let best = -1, least = 0.075 * big; if (p) for (let k = 0; k < n; k++) { if (k === out) continue; const d = Math.hypot(inHeap(k) - p[0], highIn(k) - p[1]) - (found.includes(k) ? 0.03 : 0) + home[k].z * 0.2; if (d < least) { least = d; best = k; } } return best; };
    function sweep(dt) {
      for (const a of points.values()) a.on = false; // a hand that is gone is not at work
      for (const s of kit.sources()) {
        const p = inside(s), a = points.get(s.id); if (!over(p)) { points.delete(s.id); continue; } if (!a) { points.set(s.id, { p, at: clock }); continue; } const dx = p[0] - a.p[0], dy = p[1] - a.p[1], d = Math.hypot(dx, dy), hold = s.kind === 'mouse' ? pressed(s) : pressed(s) || holds(kit, s); a.p = p; a.on = false; if (d > 0.6 || d < 0.0015 || !hold && (s.kind === 'mouse' || d / Math.max(dt, 0.004) < 1.5)) continue; // pointing at something is no digging, a wave is
        a.on = hold; if (out >= 0 && !hold) continue; if (!push(p[0], p[1], clamp(dx, -0.12, 0.12), clamp(dy, -0.12, 0.12))) continue; dug += d; if (clock - (a.tick || 0) > 0.09) { a.tick = clock; kit.cue('catch', { src: s.id }, { count: Math.floor(dug * 8) }); } if (dug > 0.45) { const k = next(p[0], p[1]); if (k >= 0) { dug = 0; reveal(k, s.id); } }
      }
    }
    function move(dt) { // files fall back a little, and stay where they rolled
      const h = Math.min(dt, 0.03); for (let k = 0; k < n; k++) { const m = M[k]; m.x += m.vx * h; m.y += m.vy * h; m.turn += m.spin * h; const drag = Math.exp(-h * 5); m.vx *= drag; m.spin *= drag; m.vy = m.vy * drag - (m.y > -m.sink ? 5 * h : 0); const floor = -home[k].y * 0.85; if (m.y < -m.sink) { m.y += (-m.sink - m.y) * Math.min(1, h * 6); m.vy *= 0.6; } if (m.y < floor) m.y = floor; m.x = clamp(m.x, -0.3 * big, 0.3 * big); }
      const some = Math.min(found.length, 40), gap = 0.095 * big; for (let a = 0; a < some; a++) for (let b = a + 1; b < some; b++) { const p = found[a], q = found[b], dx = inHeap(q) - inHeap(p), d = Math.hypot(dx, highIn(q) - highIn(p)); if (d < gap) { const f = (gap - d) * Math.min(1, h * 8) * (dx < 0 ? -0.5 : 0.5); M[p].x -= f; M[q].x += f; } } // what was found makes room for each other, so that each can be pressed
    }
    const nodeOf = i => (['node', 'badge'].includes(i.hit?.on) ? item.get(G.index.get(i.hit.id)) ?? -1 : -1), a3 = [0, 0, 0], b3 = [0, 0, 0], c3 = V();
    /** A point of the worm: it goes round in an eight, small and deep in the heap, and large once it is out. */
    function crawl(t, k, to) { const i = heap.list[heap.best].i, u = still() ? +(since >= 0) : clamp((clock - since - k * 0.03) / 1.1, 0, 1) * (since >= 0), e = u * u * (3 - 2 * u), r = (0.026 + 0.024 * e) * (big + (2.2 - big) * M[heap.best].lift), ph = t * 0.5 - k * 0.12, wave = Math.sin(ph * 4 + 1) * 0.32; to.fromArray(S.pos, i * 3).addScaledVector(X, Math.sin(ph) * r * (0.85 + wave)).addScaledVector(Y, Math.cos(ph) * r * (1.05 + wave) + Math.sin(e * Math.PI) * 0.16).addScaledVector(Z, 0.05 - e * 0.09); return e; }

    return {
      get rate() { return still() ? 400 : clock < 1.4 ? 4 : 11; }, positions: () => P, hide: [], uses: id => !!points.get(id)?.on, changed: () => false,
      undo() { if (out < 0) return false; putBack(); return true; },
      intent(i) {
        if (i.type === 'drag') {
          if (i.phase === 'start') { const s = kit.source(i.src), p = s && inside(s); let k = nodeOf(i); if (i.hit?.on === 'panel') return false; if (k < 0 && i.kind === 'hand' && over(p)) k = under(p); if (i.verb === 'carry' || k >= 0 || over(p) || i.kind === 'hand' && s && bareFist(kit, s)) { taken.set(i.id, 1); if (i.verb !== 'carry' && k >= 0 && k !== out && (found.includes(k) || i.kind === 'hand' && hot[k])) pull(k, i.src); /* a bare hand moves while it pinches: that is still a press on a green file. It digs with a wave */ return true; } return false; }
          if (!taken.has(i.id)) return false; if (i.phase !== 'move') taken.delete(i.id); return true;
        }
        if (i.type !== 'tap' || i.hit?.on === 'panel') return false; const s = kit.source(i.src); if (i.kind === 'hand' && s && bareFist(kit, s)) return true; let k = nodeOf(i); if (k < 0 && s) { const p = inside(s); if (over(p)) k = under(p); } if (k >= 0) { pull(k, i.src); return true; } if (out >= 0) { putBack(); return true; } if (i.hit?.on === 'node') { kit.refuse(`${short(name(G.index.get(i.hit.id)), 30)} does not look like trash`, i); return true; } return false;
      },
      frame(dt) {
        clock += dt; graph.updateWorldMatrix(true, false); if (clock < 2.5 && settle.moved()) build(); sweep(dt); if (busy > 0) { busy -= dt; move(dt); } face.update(); mark?.place(face, stage.graph(stage.mid - 0.7, stage.y0 + 0.04, FAR, w)); const grow = still() ? 1 : clamp((clock - 0.15) / 0.7, 0, 1), u = files.material.uniforms; u.uGrow.value = grow; if (grow <= 0) return;
        for (let k = 0; k < n; k++) { // the files go with their nodes
          const m = M[k], i = heap.list[k].i, o = i * 3, on = k === out ? 1 : 0, up = found.includes(k); m.lift += (on - m.lift) * (still() ? 1 : 1 - Math.exp(-dt * 7)); if (m.lift < 0.001 && !on) m.lift = 0; const beat = still() ? 0.35 : 0.26 + 0.2 * Math.sin(clock * 2.6 + m.seed * 6), glowTo = !hot[k] ? 0 : up ? 1 : beat; m.glow += (glowTo - m.glow) * Math.min(1, dt * 6);
          const aside = beside.get(k); if (on) stage.graph(stage.mid, stage.out, NEAR, v); else if (aside) v.fromArray(aside); else { v.copy(O).addScaledVector(X, inHeap(k)).addScaledVector(Y, highIn(k) + (up ? 0.03 : 0)).addScaledVector(Z, home[k].z - (up ? k === heap.best ? 0.2 : 0.12 : 0)); } P[o] = v.x; P[o + 1] = v.y; P[o + 2] = v.z;
          aAt.setXYZW(k, S.pos[o], S.pos[o + 1], S.pos[o + 2], m.turn * (1 - m.lift) + 0.1 * m.lift * Math.sin(clock * 1.3) * !still()); aLook.setXYZ(k, m.glow, big * (1 - m.lift) + 2.4 * m.lift + (up ? 0.12 : 0) - (aside ? 0.45 * big : 0), light ? 0.9 + m.seed * 0.12 : 0.78 + m.seed * 0.4);
        } aAt.needsUpdate = aLook.needsUpdate = true;
        worm.begin(); if (wormy && grow === 1) { const t = still() ? 0 : clock * (since >= 0 ? 2.1 : 0.9), size = kit.pose.scale; for (let k = 0; k < SEGMENTS; k++) { const e = crawl(t, k, c3); c3.toArray(a3); crawl(t, k + 1, c3); c3.toArray(b3); const thick = (0.0085 - 0.005 * k / SEGMENTS) * (1 + 0.5 * M[heap.best].lift) / size; worm.add(b3, a3, green, thick * 0.55, 0.4 + 0.5 * e); worm.add(a3, a3, k ? pale : [1, 0.30, 0.26], k ? thick * 1.25 : 0.016 * (1 + 0.5 * M[heap.best].lift) / size, 1); } } worm.end();
        lines.begin(); if (out >= 0) {
          const x = heap.list[out], from = c3.fromArray(S.pos, x.i * 3), size = kit.pose.scale, run = still() ? 0 : clock * 1.6 % 1; goals.forEach((t, j) => { w.fromArray(S.pos, t.i * 3); const q = 18; for (let s = 0; s < q; s++) { const p = (s + run) / q, r = (s + run + 0.5) / q, bend = (z, to) => { const f = Math.min(1, z), h = Math.sin(f * Math.PI) * 0.05; to[0] = from.x + (w.x - from.x) * f + Y.x * h; to[1] = from.y + (w.y - from.y) * f + Y.y * h; to[2] = from.z + (w.z - from.z) * f + Y.z * h; return to; }; if (p > 0.17 && r < 0.93) lines.add(bend(p, a3), bend(r, b3), green, 0.0035 / size, 0.9); }
            const d = face.at(w); w.addScaledVector(face.u, -kit.view.radius(t.i) * 1.15 - d * 0.024); tags[j]?.place(face, w); });
          stage.graph(stage.mid - 0.40, stage.out + 0.03, NEAR, v); const d = face.at(v), high = d * 0.40 * card.high; card.mesh.position.copy(v); card.mesh.quaternion.setFromRotationMatrix(turn.makeBasis(face.r, face.u, face.f)); card.mesh.scale.setScalar(high); card.mesh.material.opacity = M[out].lift; v.addScaledVector(face.r, d * 0.20); lines.add(v.toArray(a3), [from.x - X.x * 0.13, from.y - X.y * 0.13, from.z - X.z * 0.13], green, 0.002 / size, hot[out] ? 0.8 : 0);
        } lines.end();
      },
      paint(shown) {
        const c = G.nodes.length, on = new Uint8Array(c); for (const k of found) on[heap.list[k].i] = 1; if (out >= 0) { on.fill(0); on[heap.list[out].i] = 1; for (const t of goals) on[t.i] = 1; } shown.dim = Uint8Array.from(on, x => 1 - x); shown.selNodes = new Uint8Array(c); shown.halo = shown.path = shown.pathCurves = shown.selCurves = shown.haloCurves = null; shown.dimCurves = new Uint8Array(G.curves.length).fill(1);
        shown.curveHidden = Uint8Array.from(G.curves, (e, k) => (G.curveHidden[k] || out >= 0 || item.has(e.a) || item.has(e.b) ? 1 : 0));
      },
      bar() { const b = barOf(); if (heap.sample) { b.text = `For example: ${b.text.charAt(0).toLowerCase()}${b.text.slice(1)}`; b.sub = 'Made-up sample: nothing here looks like trash'; } return b; },
      state: () => ({ sample: !!heap.sample, heap: heap.list.map(x => x.i), all: heap.all, green: heap.green.map(k => heap.list[k].i), best: heap.best < 0 ? -1 : heap.list[heap.best].i, found: found.map(k => heap.list[k].i), out: out < 0 ? -1 : heap.list[out].i, why: out < 0 ? null : heap.list[out].why, to: goals.map(t => t.i), worm: since >= 0, clock, shift: M.reduce((a, m) => a + Math.abs(m.x), 0) }),
      /** A place in the heap, for the tests. */ at: (x, y) => graph.localToWorld(V().copy(O).addScaledVector(X, x).addScaledVector(Y, y)).toArray(),
      stop() { bring(); kit.view.labelBudget(kit.captions()); mark?.dispose(); tags.forEach(t => t.dispose()); card?.dispose(); for (const m of [files, lines.mesh, worm.mesh]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },
    };
    function barOf() {
        const many = heap.green.length, left = hidden().length, x = out >= 0 ? heap.list[out] : null, keys = [{ id: 'dig', label: 'Dig', icon: 'Refresh', tip: 'Turn the heap over', do: dig }, { id: 'pull', label: x && found.length > 1 ? 'Pull the next' : 'Pull it out', icon: 'ArrowExpand', tip: 'Hold up what still reaches the most', off: many ? found.length === 1 && x && out === found[0] ? 'Dig for another one first' : null : 'None of them reaches a key or data', do: take }, { id: 'select', label: 'Select the glowing', icon: 'Check', tip: 'Keep all that looks like trash and still reaches something', off: many ? null : 'None of them reaches a key or data', do: keep }];
        if (x) return { text: x.to.length ? `Trash that still reaches ${x.to.length}` : x.self ? `Trash, and ${x.self}` : 'Just trash', sub: x.to.length || x.self ? `${short(name(x.i), 22)}, on your canvas` : 'No key and no data within 3 steps', keys };
        return { text: `${heap.all.toLocaleString('en-US')} look${heap.all === 1 ? 's' : ''} like trash`, sub: !many ? 'None reaches a key or data on your canvas' : left ? found.length ? `${found.length} of ${many} that still reach something are out` : `${many} still reach${many === 1 ? 'es' : ''} keys or data. Dig for ${many === 1 ? 'it' : 'them'}` : `${many} still reach${many === 1 ? 'es' : ''} keys or data on your canvas`, keys };
    }
    function take() { if (!found.length) { reveal(heap.best); pull(heap.best); return; } const order = heap.green.filter(k => found.includes(k)), at = order.indexOf(out), k = order[(at + 1) % order.length]; if (k !== out) { if (out >= 0) putBack(true); pull(k); } }
    function keep() { const ids = heap.green.map(k => G.nodes[heap.list[k].i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, 'node')}: ${heap.sample ? 'a made-up sample' : 'they look like trash and still reach something'}`, ms: 6000 }); }
  },
};
