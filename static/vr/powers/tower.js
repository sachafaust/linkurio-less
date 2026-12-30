// Attack tower: the graph stands on four floors, from what can be reached from outside up to what would hurt, and the easiest climb
// from the lowest floor to the highest is lit, step by step. A closed hand that goes up lifts the climb with it.
// It follows links. It does not know whether a link can be abused, and it says so.
import { hops } from './_ways.js';
import { exposure, isAdmin, isData, isFinding, isIdentity, isKey } from './_facts.js';
import { strips } from './_fx.js';
import { holds, handAt } from './_hands.js';
import { bareFist, short } from './_fx.js';
import { createFacing, createTag } from './_tag.js';
import { createSettle, createStage, factsOf, holdsOthers, putAway, waysOf } from './_scenery.js';

export const FLOORS = ['Get in', 'Gain power', 'Move around', 'Do damage'];
const COLORS = ['#d6b27c', '#ff9d42', '#f0705a', '#ff4d6d'], INKS = ['#8a6420', '#b85c00', '#c23a22', '#c4173d'], FAR = 2.6, LEAN = 0.42, DEEP = 0.86, LEG = 0.55, LIFT = 0.11; // metres to the tower; radians one looks down on each floor; metres from front to back; seconds for a step; metres a hand goes up for a step
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

// ---------- pure ----------------------------------------------------------------------------
const named = re => n => [n?.category, ...(n?.labels || [])].some(w => re.test(w || ''));
const isRight = named(/(Policy|PolicyStatement|Permission\w*|RoleBinding|Binding|KMSKey|GrantedRole|OAuthApp|S3Acl|InstanceProfile)$/i), isLogin = named(/(AccessKey|APIKey|KeyPair|Token|Certificate|ACCESS_KEY)$/i), isName = named(/(DNSZone|DNSRecord|NameServer|Domain)$/i), isOutside = named(/^(Internet|PublicIp|AWSElasticIPAddress|ElasticIPAddress|ExternalUser)$/i);
const isDisk = named(/^(BlockStorage|EBSVolume|AWSEBSVolume|\w*FilesystemSnapshot|AzureDisk|GCPDisk)$/i);
/** 0 to 3, or -1 for a finding: it is about a place and is none. */
export function floorOf(n) {
  if (isFinding(n)) return -1; if ((exposure(n?.props) === true || isOutside(n)) && !isName(n)) return 0; // the name of a site is public, and no door
  if (holdsOthers(n)) return 3; if (isIdentity(n) || isRight(n)) return isAdmin(n) ? 3 : 1; if (isLogin(n)) return 1;
  if (isDisk(n)) return 2; /* who has the machine has its disk: that is no step up */ return isKey(n) || isData(n) ? 3 : 2;
}
/** { of: the floor of each node, near, counts, low, top: floors that have nodes, up: links to the top floor, down: links to the lowest one, climbs: the nodes a climb starts from, the shortest first; open data is no door but the prize itself, so it comes last }. */
export function towerOf(G) {
  const near = waysOf(G), gone = i => !!G.hidden[i] || !!G.grey?.[i], real = i => !gone(i) && G.nodes[i].kind !== 'hub', of = Int8Array.from(G.nodes, n => floorOf(factsOf(G, n)));
  const counts = [0, 0, 0, 0], loose = new Uint8Array(of.length); of.forEach((k, i) => { if (k < 0 || G.nodes[i].kind === 'hub') { loose[i] = 1; const at = G.curves.find(c => (c.a === i || c.b === i) && of[c.a === i ? c.b : c.a] >= 0); of[i] = at ? of[at.a === i ? at.b : at.a] : 2; } }); of.forEach((k, i) => { if (real(i)) counts[k]++; });
  const low = counts.findIndex(n => n > 0), top = counts.findLastIndex(n => n > 0), on = k => [...of.keys()].filter(i => of[i] === k && real(i) && !loose[i]), up = hops(near, low === top ? [] : on(top)), down = hops(near, low === top ? [] : on(low));
  const T = { of, near, counts, low, top, up, down, climbs: [] }, rank = new Map(); for (const i of low === top ? [] : on(low)) if (up[i] > 0) { const w = climbFrom(T, i); rank.set(i, [isData(factsOf(G, G.nodes[i])) ? 1 : 0, w.length, -new Set(w.map(x => of[x])).size, near[w.at(-1)].length]); }
  T.climbs = [...rank.keys()].sort((a, b) => { const x = rank.get(a), y = rank.get(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3] || a - b; }); return T;
}
const walk = (T, i, d) => { const out = [i]; while (d[i] > 0) { let best = -1; for (const { to } of T.near[i]) if (d[to] === d[i] - 1 && (best < 0 || Math.abs(T.of[to] - T.of[i] - 1) < Math.abs(T.of[best] - T.of[i] - 1))) best = to; i = best; out.push(i); } return out; }; // of two ways of the same length, the one that takes the next floor
/** The shortest way up from a node, or to it when it stands on the highest floor already. Null: there is none. */
export function climbFrom(T, i) { if (T.of[i] === T.top) return T.down[i] > 0 ? walk(T, i, T.down).reverse() : null; return T.up[i] > 0 ? walk(T, i, T.up) : null; }
/** Places on one floor for n nodes, -1 to 1 across and 0 to 1 from front to back. The front is left free for the climb. */
export function placesOn(n, wide, deep) { const cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * wide / (deep * 0.6))))), rows = Math.ceil(n / cols) || 1; return Array.from({ length: n }, (_, k) => { const row = Math.floor(k / cols), many = row === rows - 1 ? n - row * cols : cols; return [many < 2 ? 0 : ((k % cols + 0.5 + (row % 2 ? 0.2 : -0.2) * (rows > 1)) / many * 2 - 1) * 0.94, rows < 2 ? 0.68 : 0.40 + 0.52 * row / (rows - 1)]; }); }
/** How far across each step of a climb stands: from side to side, so that each step is seen. */
export const zigzag = n => Array.from({ length: n }, (_, k) => (n < 2 ? 0 : (k % 2 ? 0.36 : -0.36) + (k / (n - 1) - 0.5) * 0.44));

export default {
  name: 'tower', label: 'Attack tower', icon: 'SkillTower', line: 'How far up could an attacker climb?', rooms: ['graph'],
  how: { controller: 'Squeeze a grip and raise your hand: the climb goes up with it. Point at any node and pull the trigger to climb from there.', hand: 'Close your hand and raise it: the climb goes up with it. Pinch any node to climb from there.', mouse: 'Press Up to go step by step, or click any node to climb from there.' },
  needs: kit => (kit.S.G.nodes.some((_, i) => !kit.S.G.hidden[i]) ? null : 'There are no nodes on your canvas yet'),
  start(kit) {
    const { THREE, S, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), still = () => !!kit.prefs.reduceMotion, light = kit.theme === 'light', tint = light ? INKS : COLORS, rgb = tint.map(c => new THREE.Color(c)), raw = tint.map(c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; });
    const face = createFacing(kit), glowing = strips(THREE, graph, 160, face.head, 4), edges = strips(THREE, graph, 24, face.head, 1), hot = light ? [0.85, 0.42, 0] : [1, 0.70, 0.28], pale = light ? [0.55, 0.42, 0.25] : [0.62, 0.50, 0.36]; let P = null, T = null, G = null, stage = null, base = null, wide = 1.4, tags = [], note = null, names = [];
    let climb = null, at = 0, goal = 0, turn = 0, own = false, clock = 0, seen = -1, held = null; const taken = new Set(), settle = createSettle(kit); // at: how many steps are lit, goes to goal. turn: which of the climbs. own: it starts at a pressed node
    const slab = new THREE.BufferGeometry(), quads = new Float32Array(4 * 4 * 3), shade = new Float32Array(4 * 4 * 4), ix = []; for (let k = 0; k < 4; k++) ix.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); slab.setAttribute('position', new THREE.BufferAttribute(quads, 3)); slab.setAttribute('color', new THREE.BufferAttribute(shade, 4)); slab.setIndex(ix);
    const glass = new THREE.Mesh(slab, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); glass.frustumCulled = false; glass.renderOrder = -1; glass.raycast = () => {}; graph.add(glass);
    const name = i => kit.nameOf(G.nodes[i].id) || G.nodes[i].category || 'this node', spots = [];

    /** A place on a floor, in the space of the graph. x: -1 to 1, z: 0 at the front edge, 1 at the back. */
    function spot(k, x, z, out) { const m = stage.mids[k], a = stage.leans[k], d = (z - 0.5) * DEEP; out.copy(m).addScaledVector(stage.r, x * wide).addScaledVector(stage.f, d * Math.cos(a)); out.y += d * Math.sin(a); return kit.inGraph(out, out); }
    function build() {
      stage = createStage(kit); const R = stage.room, lo = Math.max(R.b + 0.13, -0.16), hi = Math.min(R.t - 0.09, 0.56), gap = Math.min(0.215, (hi - lo) / 3), y0 = lo + (hi - lo - gap * 3) * 0.35; wide = Math.min(0.56, (R.r - R.l) / 2 - 0.22) * FAR; stage.mids = []; stage.leans = [];
      for (let k = 0; k < 4; k++) { const y = y0 + gap * k; stage.mids.push(stage.world((R.l + R.r) / 2 - 0.09, y, FAR)); stage.leans.push(Math.atan(y) + LEAN); }
      base = new Float32Array(S.rest.length); for (let k = 0; k < 4; k++) { const list = []; T.of.forEach((f, i) => { if (f === k && !G.hidden[i]) list.push([v.fromArray(S.rest, i * 3).x, i]); }); const at = placesOn(list.length, wide * 2, DEEP), rows = [...new Set(at.map(p => p[1]))]; list.sort((a, b) => a[0] - b[0]);
        const order = at.map((p, j) => [rows.length > 1 ? p[0] : j, j]).sort((a, b) => a[0] - b[0]); order.forEach(([, j], m) => { spot(k, at[j][0], at[j][1], w).toArray(base, list[m][1] * 3); }); } // who stood on the left stays there
      G.nodes.forEach((_, i) => { if (G.hidden[i]) for (let q = 0; q < 3; q++) base[i * 3 + q] = S.rest[i * 3 + q]; }); P = base.slice(); settle.set();
      for (let k = 0; k < 4; k++) { [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([x, z], j) => { spot(k, x, z, w).toArray(quads, (k * 4 + j) * 3); const c = rgb[k], o = (k * 4 + j) * 4; shade[o] = c.r; shade[o + 1] = c.g; shade[o + 2] = c.b; shade[o + 3] = z ? 0.05 : 0.20; }); } slab.attributes.position.needsUpdate = slab.attributes.color.needsUpdate = true; stand();
    }
    /** The nodes of the climb step forward on their floors. */
    function stand() {
      P.set(base); if (!climb) return; const x = zigzag(climb.length), many = [0, 0, 0, 0]; climb.forEach((i, k) => { const f = T.of[i]; spot(f, x[k], 0.16 + 0.1 * (many[f]++ % 2), w).toArray(P, i * 3); });
    }
    function load() { G = S.G; T = towerOf(G); }
    function signs() { tags.forEach(t => t.dispose()); tags = FLOORS.map((f, k) => createTag(kit, `${k + 1}  ${f}  ·  ${T.counts[k].toLocaleString('en-US')}`, { edge: tint[k], deg: 2.2 })); note ||= createTag(kit, 'How far a link leads, not a proof of an attack', { edge: light ? '#a9adb6' : '#59606b', deg: 1.9 }); }
    /** The names of the climb, larger than the captions, which they cover. */
    function label() { names.forEach(t => t.dispose()); names = (climb || []).slice(0, 9).map((i, k) => createTag(kit, `${k + 1}  ${short(name(i), 20)}`, { edge: tint[T.of[i]], deg: 2.1 })); }
    function show(way, from = 0, to = way ? way.length - 1 : 0) { climb = way; label(); at = Math.min(from, to); goal = to; seen = -1; stand(); kit.repaint(); kit.touch(); }
    function pick(n) { if (!T.climbs.length) return; turn = (n + T.climbs.length) % T.climbs.length; own = false; show(climbFrom(T, T.climbs[turn])); if (still()) at = goal; }
    /** One step up. From the top it starts again at the bottom. */
    function step(src) { if (!climb) return; if (goal >= climb.length - 1 && at >= goal - 0.01) { at = goal = 0; kit.cue('drop', { src }); kit.repaint(); } else { goal = at < goal ? goal : goal + 1; if (at < goal - 1) at = goal - 1; } if (still()) at = goal; kit.touch(); }
    /** A closed hand that goes up takes the climb along. */
    function lift() {
      if (held && !kit.sources().some(s => s.id === held.src)) { goal = Math.round(at); held = null; kit.touch(); } /* it went to the display on the wrist, or away */ if (!climb) return; for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const on = s.tracked && holds(kit, s) && s.hit?.on !== 'panel', p = on && handAt(kit, s, v); if (held?.src === s.id) { if (!p) { goal = Math.round(at); held = null; kit.touch(); continue; } held.y0 = Math.min(held.y0, p.y); if (Math.abs(p.y - held.y) > 0.006) { held.y = p.y; held.moved = clock; } const by = Math.min(LIFT, 0.42 / (climb.length - 1)), x = (p.y - held.y0) / by; if (!held.up && x < 0.35) continue; if (!held.up) { held.up = true; at = 0; kit.cue('grab', { src: s.id }); } goal = at = Math.min(climb.length - 1, Math.max(0, x)); } else if (p && !held) held = { src: s.id, y0: p.y, y: p.y, moved: clock, up: false }; }
    }
    function reach(k, src) { seen = k; const i = climb[k]; if (k) kit.cue(k === climb.length - 1 ? 'arrive' : 'hop', { src }, { at: kit.worldOf(i, v).toArray(), pitch: k / 8, power: 1 }); kit.repaint(); kit.touch(); }
    load(); build(); signs(); kit.view.labelBudget(0); { const i = [...S.sel.nodes].map(id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id))).find(x => x !== undefined && !G.hidden[x] && climbFrom(T, x)); if (i !== undefined) { own = true; show(climbFrom(T, i)); } else pick(0); at = still() ? goal : -1.2; } const bring = putAway(kit); // first the floors, then the climb

    return {
      get rate() { return still() ? 400 : clock < 1.6 ? 4.5 : 8; }, positions: () => P, hide: [], uses: id => held?.src === id && held.up && clock - held.moved < 0.35, /* a hand that holds still may be the wrist that is turned for the way out */
      changed(g, same) { if (!g.nodes.some((_, i) => !g.hidden[i])) return false; load(); build(); signs(); const id = same && own && climb ? climb[0] : -1; if (id >= 0 && climbFrom(T, id)) show(climbFrom(T, id)); else { climb = null; label(); pick(0); } return true; },
      intent(i) {
        if (i.type === 'drag') { if (i.phase === 'start') { const s = kit.source(i.src); if (i.verb === 'carry' && i.hit?.on !== 'panel' || i.kind === 'hand' && s && bareFist(kit, s)) { taken.add(i.id); return true; } return false; } if (!taken.has(i.id)) return false; if (i.phase !== 'move') taken.delete(i.id); return true; } // one closed hand lifts the climb, and both still hold the graph
        if (i.type !== 'tap') return false; const s = kit.source(i.src); if (i.kind === 'hand' && s && bareFist(kit, s)) return true; const k = ['node', 'badge'].includes(i.hit?.on) ? G.index.get(i.hit.id) : undefined; if (k === undefined) return false;
        if (G.nodes[k].kind === 'hub') return kit.refuse('Those nodes are not on your canvas', i), true; const way = climbFrom(T, k); if (!way) { kit.refuse(`${short(name(k), 30)}: no link leads ${T.of[k] === T.top ? 'up to it' : 'up from it'} on your canvas`, i); return true; }
        own = true; show(way); at = still() ? goal : 0; kit.cue('select', i); return true;
      },
      frame(dt) {
        clock += dt; if (S.G !== G) return; graph.updateWorldMatrix(true, false); if (clock < 2.5 && settle.moved()) build(); // the graph may still glide to its place
        lift(); if (climb && !held?.up && at < goal) at = Math.min(goal, at + dt / LEG); const k = climb ? Math.max(0, Math.floor(at + 1e-4)) : -1; if (climb && at >= 0 && k !== seen) reach(k, held?.src);
        face.update(); const grow = still() ? 1 : Math.min(1, clock / 0.6), size = kit.pose.scale; glass.material.opacity = grow; edges.begin(); for (let f = 0; f < 4; f++) { const q = f * 12, lit = climb && at >= 0 && T.of[climb[k]] === f ? 1 : 0.55, p = j => (spots[j] ||= [0, 0, 0], spots[j][0] = quads[q + j * 3], spots[j][1] = quads[q + j * 3 + 1], spots[j][2] = quads[q + j * 3 + 2], spots[j]); for (let j = 0; j < 4; j++) edges.add(p(j), p((j + 1) % 4), raw[f], 0.0035 / size, lit * grow * (j ? 0.6 : 1)); } edges.end();
        for (let f = 0; f < 4; f++) { const t = tags[f]; spot(f, 1, 0.3, w); const far = face.at(w); w.addScaledVector(face.r, far * (t.half[0] + 0.018)); t.place(face, w); t.mesh.material.opacity = grow; } spot(3, 0, 1, w); const far = face.at(w); w.addScaledVector(face.u, far * 0.05); note.place(face, w); note.mesh.material.opacity = grow * 0.9;
        names.forEach((t, j) => { const i = climb[j]; w.fromArray(S.pos, i * 3); const d = face.at(w); w.addScaledVector(face.u, -kit.view.radius(i) * 1.12 - d * 0.023); t.place(face, w); t.mesh.material.opacity = grow; });
        glowing.begin(); if (climb && at > -0.6) { const p = S.pos; for (let j = 1; j < climb.length; j++) { const a = climb[j - 1] * 3, b = climb[j] * 3, done = Math.min(1, Math.max(0, at - j + 1)); v.set(p[a], p[a + 1], p[a + 2]); w.set(p[b], p[b + 1], p[b + 2]).sub(v); const l = w.length() || 1e-6, r0 = kit.view.radius(climb[j - 1]) * 1.15 / l, r1 = 1 - kit.view.radius(climb[j]) * 1.15 / l, on = (u, o) => { o[0] = v.x + w.x * u; o[1] = v.y + w.y * u; o[2] = v.z + w.z * u; return o; }, tip = r0 + (r1 - r0) * done; if (done > 0) glowing.add(on(r0, A), on(tip, B), hot, 0.011 / size, 0.95); if (done < 1) { const n = 9; for (let q = 0; q < n; q++) { const u = r0 + (r1 - r0) * (q + 0.25) / n, u2 = r0 + (r1 - r0) * (q + 0.75) / n; if (u > tip) glowing.add(on(u, A), on(u2, B), pale, 0.0045 / size, 0.75); } if (done > 0) glowing.add(on(tip, A), A, [1, 1, 0.9], 0.02 / size, 1); } } } glowing.end();
      },
      paint(shown) {
        if (G !== S.G) return; const n = G.nodes.length, on = new Uint8Array(n), lit = new Uint8Array(n), k = Math.max(0, Math.floor(at + 1e-4)); climb?.forEach((i, j) => { on[i] = 1; if (j <= k) lit[i] = 1; });
        shown.path = lit; shown.selNodes = new Uint8Array(n); shown.halo = new Uint8Array(n); shown.dim = Uint8Array.from(on, x => 1 - x); shown.selCurves = shown.haloCurves = shown.pathCurves = null; shown.dimCurves = new Uint8Array(G.curves.length).fill(1); shown.curveHidden = Uint8Array.from(G.curves, (c, j) => (G.curveHidden[j] || on[c.a] && on[c.b] ? 1 : 0)); // the climb draws its own links
      },
      bar() {
        const last = climb ? climb.length - 1 : 0, k = climb ? Math.max(0, Math.min(last, Math.floor(at + 1e-4))) : 0, many = T.climbs.length;
        const keys = [{ id: 'up', label: k >= last ? 'Again' : 'Up', icon: k >= last ? 'Refresh' : 'ArrowExpand', tip: k >= last ? 'Climb it once more, step by step' : 'One step up', off: climb ? null : 'There is no climb', do: () => step() }, { id: 'next', label: 'Next climb', icon: 'ChevronRight', tip: 'The climb that comes next by the number of steps', off: many > 1 || many && own ? null : many ? 'There is only one' : 'There is no climb', do: () => pick(own ? 0 : turn + 1) }, { id: 'select', label: 'Select the climb', icon: 'Check', tip: 'Keep the nodes of this climb as the selection', off: climb ? null : 'There is no climb', do: keep }];
        if (!climb) return { text: 'No way up', sub: T.low === T.top ? 'All of it stands on one floor, on your canvas' : `No link leads from floor ${T.low + 1} to floor ${T.top + 1} on your canvas`, keys };
        if (k < last) return { text: k ? `Step ${k} of ${last}: ${short(name(climb[k]), 24)}` : `Start: ${short(name(climb[0]), 26)}`, sub: `Floor ${T.of[climb[k]] + 1}, ${FLOORS[T.of[climb[k]]].toLowerCase()}. Next: ${short(name(climb[k + 1]), 22)}`, keys };
        return { text: `${plural(last, 'step')} up to ${short(name(climb[last]), 22)}`, sub: own ? `From ${short(name(climb[0]), 20)}, on your canvas` : T.low ? `Climb ${turn + 1} of ${many}. Nothing here is open to the outside` : `Climb ${turn + 1} of ${many} on your canvas`, keys };
      },
      state: () => ({ climb: climb && [...climb], at, goal, turn, own, climbs: T.climbs.length, counts: T.counts, floors: [...T.of], held: held && { ...held }, clock }),
      stop() { bring(); kit.view.labelBudget(kit.captions()); [...tags, ...names, note].forEach(t => t.dispose()); for (const m of [glowing.mesh, edges.mesh, glass]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },
    };
    function keep() { const ids = climb.map(i => G.nodes[i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected the ${plural(ids.length, 'node')} of the climb`, ms: 5000 }); }
  },
};
const A = [0, 0, 0], B = [0, 0, 0];
