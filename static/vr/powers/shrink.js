// Shrink wrap: all that an identity may touch hangs round it in a loose skin. A fist squeezes the skin until it sits tight round what
// was really used, and the rest falls off, grey. Use comes from last-used times. Without them a made-up use is laid over real nodes.
import { nearOf } from '../powers.js';
import { drop, effect, glow, short, strips } from './_fx.js';
import { isCompute, isData, isFinding, isHolder, isIdentity, isKey, today, USED } from './_facts.js';
import { holds } from './_hands.js';
import { actors, createWords, gone, plural, SAMPLE, seeded, timeIn } from './_figures.js';

export const DAYS = 90, MOST = 48; // older use counts as none; how many things are hung round somebody at once
const FALL = 0.75, WIDE = 1.35, DEEP = 0.62, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = x => x * x * (3 - 2 * x), rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255);

// ---------- what somebody has, and what of it was used: pure ------------------------------------------
const GRANTS = /ALLOW|ASSUME|^CAN_|MEMBER|POLICY|STATEMENT|KEY|GRANT|ACCESS|PERMISSION|SSH_LOGIN|ROLE|SECRET/, LAST = ['last_used', 'last_used_at', 'last_login', 'last_login_at', 'last_accessed'];
/** The links that give access, by who has them. seen: the canvas holds records of roles that were taken. */
export function bookOf(G) {
  const where = id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id)), from = new Map(); let seen = false; const add = (a, b, type, props) => { if (a === undefined || b === undefined || gone(G, a) || gone(G, b)) return; if (/^ASSUMED_ROLE/.test(type)) seen = true; if (GRANTS.test(type)) (from.get(a) || from.set(a, []).get(a)).push({ b, type, props }); };
  if (G.doc?.raw) for (const e of G.doc.raw.values()) add(where(e.source), where(e.target), e.type, e.props); else for (const c of G.curves) add(c.a, c.b, c.type, c.props); return { from, seen };
}
/** What the canvas says somebody has, along links that give access: [{ i, state }]. state: used, old (longer ago than DAYS, or allowed and never seen in the records of use), or null when nothing says. */
export function accessOf(G, who, now = today(G), book = bookOf(G)) {
  const { from, seen } = book, out = new Map();
  let edge = [who]; for (let hop = 0; hop < 3 && edge.length; hop++) { const next = []; for (const a of edge) for (const e of from.get(a) || []) { if (e.b === who || isFinding(G.nodes[e.b]) || isHolder(G.nodes[e.b])) continue; const t = Math.max(timeIn(e.props, LAST) ?? 0, timeIn(G.nodes[e.b].props, USED) ?? 0) || null, had = out.get(e.b); if (!had) next.push(e.b); const o = had || { i: e.b, t: null, allowed: false }; if (t !== null && (o.t === null || t > o.t)) o.t = t; if (/ALLOW/.test(e.type)) o.allowed = true; out.set(e.b, o); } edge = next; }
  return [...out.values()].map(o => ({ i: o.i, state: o.t !== null ? (now - o.t <= DAYS * 864e5 ? 'used' : 'old') : o.allowed && seen ? 'old' : null }));
}
/** Enough to be asked about: three things or more, and a use of at least one of them is known. */
export const known = list => list.length > 2 && list.some(o => o.state);
const worth = n => (isData(n) ? 4 : isKey(n) ? 3 : isCompute(n) ? 3 : isIdentity(n) ? 1 : 0.5);
/** A made-up use: real nodes near somebody, of which a few were used. The same each time. */
export function sampleUse(G, near, who, most = 34) {
  const at = new Map([[who, 0]]), q = [who], r = seeded(G.nodes[who].id), all = []; for (let h = 0; h < q.length; h++) for (const { to } of near[q[h]]) if (!at.has(to) && at.get(q[h]) < 4) { at.set(to, at.get(q[h]) + 1); q.push(to); const n = G.nodes[to]; if (n.kind === 'node' && !isFinding(n) && !isHolder(n)) all.push({ i: to, s: worth(n) * 2 - at.get(to) + r() * 2 }); }
  const list = all.sort((a, b) => b.s - a.s).slice(0, most), n = Math.max(1, Math.round(list.length * 0.15)), used = new Set(list.map((o, k) => [r() - k / list.length * 0.3, k]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1])); return list.map((o, k) => ({ i: o.i, state: used.has(k) ? 'used' : 'old' }));
}
export const countOf = list => ({ all: list.length, used: list.filter(o => o.state === 'used').length, go: list.filter(o => o.state === 'old').length, open: list.filter(o => !o.state).length });
/** Where things hang in a ball of radius 1 round somebody: used ones close, the others near the skin, evenly. */
export function ballOf(list) {
  const inner = list.filter(o => o.state === 'used').length, outer = list.length - inner; let a = 0, b = 0;
  return list.map(o => { const close = o.state === 'used', n = close ? inner : outer, k = close ? a++ : b++, y = n < 2 ? 0 : 1 - (k + 0.5) * 2 / n, t = k * 2.39996 + (close ? 0.6 : 0), s = Math.sqrt(1 - y * y), R = close ? (n < 2 ? 0.2 : 0.3) : 0.72 + 0.16 * (k * 0.618 % 1); return [Math.cos(t) * s * R, y * R, Math.sin(t) * s * R]; });
}
/** How far out the skin is in one direction, so that it lies round all points. least: where there is none. */
export function skinAt(d, points, least, gap) { let r = least; for (const p of points) { const l = Math.hypot(...p) || 1e-6, c = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / l; if (c > 0) r = Math.max(r, least + (l + gap - least) * Math.exp(-(1 - c) * 7)); } return r; }
/** What fell off lies in rows below: x and y, in units of the gap between two. */
export function heapOf(n) { const wide = Math.max(1, Math.ceil(Math.sqrt(n * 7))); return Array.from({ length: n }, (_, k) => { const row = Math.floor(k / wide), many = Math.min(wide, n - row * wide); return [(k % wide) - (many - 1) / 2, -row]; }); }

const SKIN_VS = `attribute vec2 aR; attribute vec3 aBar; uniform float uK, uGrow, uT; varying vec3 vBar, vP; void main() { vec3 d = normalize(position); float r = mix(aR.x, aR.y, uK) * uGrow, w = (1. - uK) * 0.022 + 0.006; r *= 1. + w * (sin(d.x * 5. + uT * 1.7) + sin(d.y * 6. - uT * 1.3) + sin(d.z * 4. + uT)); vec4 p = modelMatrix * vec4(d * r, 1.); vP = p.xyz; vBar = aBar; gl_Position = projectionMatrix * viewMatrix * p; }`;
const SKIN_FS = `uniform vec3 uA, uB; uniform float uK, uGrow, uDark; varying vec3 vBar, vP; void main() { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), v = normalize(cameraPosition - vP); float rim = pow(1. - abs(dot(n, v)), 2.2), e = min(vBar.x, min(vBar.y, vBar.z)), net = 1. - smoothstep(0.4, 1.6, e / fwidth(e)); vec3 c = mix(uA, uB, smoothstep(0.2, 0.9, uK)); float a = (0.05 + 0.5 * rim + net * mix(0.13, 0.3, uK)) * uGrow; gl_FragColor = vec4(c * a, a * mix(1., 0.6, uDark)); }`;

export default {
  name: 'shrink', label: 'Shrink wrap', icon: 'SkillShrink', line: 'How much access is really used?', rooms: ['graph'], sample: 'Made-up sample until last-used times are loaded',
  how: { controller: 'Squeeze the grip, and the skin shrinks to what was used', hand: 'Make a fist, and the skin shrinks to what was used', mouse: 'Press Squeeze, and the skin shrinks to what was used' },
  needs(kit) { const G = kit.S.G; return G.curves.some((c, k) => c.a !== c.b && !G.curveHidden[k]) ? null : 'There are no links on your canvas, so nobody can reach anything'; },
  start(kit) {
    const { THREE, S, pose, graph } = kit, V = () => new THREE.Vector3(), words = createWords(kit), v = V(), w = V(), C = V(), still = () => kit.prefs.reduceMotion, dark = kit.theme !== 'light', RED = dark ? '#ff7d70' : '#cf4433', TEAL = dark ? '#2dd4bf' : '#148f8a', GREY = dark ? '#727a86' : '#a4a9b0';
    let G = S.G, near = nearOf(G, { has: k => !!G.curveGrey?.[k] || gone(G, G.curves[k].a) || gone(G, G.curves[k].b) }); const picked = new Set([...S.sel.nodes].map(id => G.index.get(id))), all = actors(G, near, S.sel), when = today(G), book = bookOf(G), real = new Map(all.map(i => [i, accessOf(G, i, when, book)]).filter(([, l]) => known(l))), made = !real.size, cache = new Map();
    const useOf = i => { if (!cache.has(i)) cache.set(i, made ? sampleUse(G, near, i) : (real.get(i) || accessOf(G, i, when, book)).slice().sort((a, b) => (b.state === 'used') - (a.state === 'used') || (b.state === 'old') - (a.state === 'old'))); return cache.get(i); };
    const people = made ? all.filter(i => useOf(i).length > 3) : [...real.keys()].sort((a, b) => picked.has(b) - picked.has(a) || real.get(b).length - real.get(a).length); if (!people.length) { words.dispose(); return kit.refuse('Nobody on your canvas has links to more than three things'); }
    let who = -1, all_ = [], list = [], num = {}, tight = false, k = 0, speed = 0, held = null, grow = 0, clock = 0, U = new Float32Array(0), fallen = 0, down = 0, spots = [], heap = [], turns = [], place = S.rest, size = 0.3, basis = new THREE.Matrix4(), masks = null, said = '', greyed = -1; const since = new Map(), opened = new Set(), R3 = [V(), V(), V()];

    const geo = new THREE.IcosahedronGeometry(1, 9), N = geo.attributes.position.count, aR = new THREE.BufferAttribute(new Float32Array(N * 2), 2), aBar = new Float32Array(N * 3); for (let i = 0; i < N; i++) aBar[i * 3 + i % 3] = 1; geo.setAttribute('aR', aR); geo.setAttribute('aBar', new THREE.BufferAttribute(aBar, 3));
    const u = { uK: { value: 0 }, uGrow: { value: 0 }, uT: { value: 0 }, uDark: { value: dark ? 1 : 0 }, uA: { value: V().set(...rgb(RED)) }, uB: { value: V().set(...rgb(TEAL)) } }, skin = effect(THREE, graph, geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKIN_VS, fragmentShader: SKIN_FS, side: THREE.DoubleSide, depthTest: false, ...glow(THREE) }), 3.5); skin.matrixAutoUpdate = false;
    const ties = strips(THREE, graph, MOST + 2, kit.head.pos, 0.7), from = [0, 0, 0], to = [0, 0, 0], cUsed = rgb(TEAL), cOld = rgb(RED);

    /** From the ball, whose radius is 1, to the space of the graph: wider than high, and not as deep. */
    const inBall = (p, out) => out.copy(C).addScaledVector(R3[0], p[0]).addScaledVector(R3[1], p[1]).addScaledVector(R3[2], p[2]);
    function begin(i, src) {
      who = i; all_ = useOf(i); list = all_.slice(0, MOST); num = countOf(all_); tight = false; k = speed = grow = 0; fallen = 0; U = new Float32Array(list.length); spots = ballOf(list); down = list.filter(o => o.state === 'old').length; heap = heapOf(down); let h = 0; turns = list.map((o, n) => (o.state === 'old' ? { at: 0.22 + 0.68 * ((n * 0.618) % 1), slot: h++ } : null)); place = S.rest.slice(); greyed = -1;
      const R = words.room, y = R.b + 0.2 + (R.t - R.b - 0.2) * 0.5, high = Math.min(0.29, (R.t - R.b - 0.2) * 0.5), D = Math.max(1.15, pose.pos.length() * 0.72); words.spot((R.l + R.r) / 2, y, D, C); words.face.update(); size = high * words.face.at(C); R3[0].copy(words.face.r).multiplyScalar(size * WIDE); R3[1].copy(words.face.u).multiplyScalar(size); R3[2].copy(words.face.f).multiplyScalar(size * DEEP);
      const round = kit.view.radius(who) / size, gap = Math.max(0.1, round * 1.6), used = spots.filter((_, n) => list[n].state !== 'old'), P = geo.attributes.position, d = [0, 0, 0]; for (let n = 0; n < N; n++) { const l = Math.hypot(P.getX(n), P.getY(n), P.getZ(n)); d[0] = P.getX(n) / l; d[1] = P.getY(n) / l; d[2] = P.getZ(n) / l; aR.setXY(n, skinAt(d, spots, 0.86, gap), skinAt(d, used, 0.2 + round, gap)); } aR.needsUpdate = true;
      skin.matrix.makeBasis(...R3).setPosition(C); words.only(id => id === 'sample'); tell(); paint(); if (still()) grow = 1; else kit.cue('whoosh', { src }, { at: v.copy(C).applyMatrix4(graph.matrixWorld).toArray() }); kit.touch();
    }
    const name = i => short(kit.nameOf(G.nodes[i].id) || 'this node', 24);
    /** The words that go with how tight it is. */
    function tell() {
      const now = k > 0.85 ? 'tight' : 'loose'; if (now === said && words.list.some(t => t.id === 'used')) return; said = now;
      words.set('used', `${num.used} used`, { edge: TEAL, deg: 2.5, rank: 1, slot: now === 'tight' ? 7 : 0, must: true, at: p => (k > 0.85 ? inBall([-0.42, 0, 0.1], p) : inBall([0, -0.34, 0.2], p)) });
      if (now === 'loose') { words.drop('go'); words.set('all', `Has ${num.all}`, { edge: RED, deg: 2.5, rank: 2, slot: 4, must: true, at: p => inBall([0.74, 0.74, 0], p) }); } else { words.drop('all'); if (num.go) words.set('go', `${num.go} can go`, { edge: '#8b939e', deg: 2.5, rank: 2, slot: 6, must: true, at: p => heapAt(Math.min(down, Math.ceil(Math.sqrt(down * 7))) - 1, p) }); }
      words.keep(list.filter(o => o.state === 'used').map(o => o.i)); kit.touch();
    }
    const heapAt = (n, out) => { const h = heap[n] || [0, 0], g = Math.max(0.15, kit.view.radius(who) * 2.6 / size); return inBall([h[0] * g / WIDE, -1.14 + h[1] * g, 0.1], out); };
    function paint() {
      const inside = new Map(list.map((o, n) => [o.i, n])), lit = i => i === who || inside.has(i); greyed = fallen; kit.tint(G.nodes.map((_, i) => { const n = inside.get(i); return n === undefined ? null : U[n] > 0 ? GREY : null; }));
      masks = { selNodes: null, halo: Uint8Array.from(G.nodes, (_, i) => (i === who || list[inside.get(i)]?.state === 'used' ? 1 : 0)), dim: Uint8Array.from(G.nodes, (_, i) => (lit(i) ? 0 : 1)), dimCurves: new Uint8Array(G.curves.length).fill(1), haloCurves: null, selCurves: null, pathCurves: null, curveHidden: new Uint8Array(G.curves.length).fill(1), alone: true, tags: Object.assign([], { [who]: 'Who ·' }) }; kit.repaint();
    }
    function squeeze(on, src) { if (on === tight) return; tight = on; kit.cue(on ? 'grab' : 'drop', { src }); kit.touch(); }
    const next = () => begin(people[(people.indexOf(who) + 1) % people.length]);
    function keep() { const ids = all_.filter(o => o.state === 'old').map(o => G.nodes[o.i].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: made ? `Selected ${plural(ids.length, 'node')} of the made-up sample` : `Selected ${plural(ids.length, 'node')} with no use in ${DAYS} days`, ms: 6000 }); }

    words.sample(made, -0.42, 0.2); begin(people[0]);
    return {
      rate: 60, positions: () => place, uses: id => held?.src === id,
      intent(i) {
        if (i.type === 'drag') return i.verb === 'carry' || held?.src === i.src; if (i.type === 'gripped') return true; if (i.type !== 'tap' || !['node', 'badge'].includes(i.hit?.on)) return false; const s = kit.source(i.src); if (s && holds(kit, s)) return true; const n = G.index.get(i.hit.id); if (n === undefined) return true; const o = list.find(x => x.i === n);
        if (n === who) { squeeze(!tight, i.src); return true; } if (o) { kit.say({ text: `${made ? 'For example: ' : ''}${name(n)} ${o.state === 'used' ? `was used in the last ${DAYS} days` : o.state ? `was not used in the last ${DAYS} days` : 'does not say when it was used'}`, ms: 5000 }); kit.cue('select', { src: i.src }); return true; }
        if (!gone(G, n) && G.nodes[n].kind === 'node' && useOf(n).length > 3) { if (!people.includes(n)) people.unshift(n); begin(n, i.src); } else kit.refuse(made ? 'It has too few links' : 'Your canvas does not say what this one uses', { src: i.src }); return true;
      },
      frame(dt) {
        clock += dt; let hand = null; for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const on = s.tracked && holds(kit, s), t = on ? (since.get(s.id) || 0) + dt : 0; since.set(s.id, t); if (s.tracked && !on && held?.src !== s.id) opened.add(s.id); if (held?.src !== s.id && !opened.has(s.id)) continue; /* a fist counts once: the hand has to open before the next one */ if (t > (s.kind === 'hand' ? 0.12 : 0) && (!hand || held?.src === s.id)) hand = s; }
        if (hand && !held) { held = { src: hand.id, bare: hand.kind === 'hand', was: tight, top: k, gone: 0 }; opened.delete(hand.id); kit.cue('grab', { src: hand.id }); kit.touch(); } // a fist when it is tight already lets it loosen
        if (held) { held.top = held.was ? 0 : Math.max(held.top, k); held.gone = hand ? 0 : held.gone + dt; if (held.gone > (held.bare ? 0.2 : 0)) { /* the headset loses a closed hand for a moment now and then */ tight = !held.was && held.top > 0.55; kit.cue('drop', { src: held.src }); held = null; kit.touch(); } }
        const goal = held ? (held.was ? 0 : 1) : tight ? 1 : 0, was = k; if (still()) { k = goal; grow = 1; } else { const step = Math.min(dt, 0.04), hard = held ? 26 : 60; speed += ((goal - k) * hard - speed * (held ? 11 : 7.5)) * step; k += speed * step; grow = Math.min(1, grow + dt / 0.8); } // the skin is elastic: it runs a little too far and comes back
        const g = smooth(grow), K = clamp(k, -0.06, 1.05); u.uK.value = K; u.uGrow.value = Math.max(0.02, g); u.uT.value = still() ? 0 : clock; if (was < 0.85 !== k < 0.85) { tell(); if (k > 0.85) kit.cue('arrive', { src: held?.src }); }
        let n = 0; place[who * 3] = S.rest[who * 3] + (C.x - S.rest[who * 3]) * g; place[who * 3 + 1] = S.rest[who * 3 + 1] + (C.y - S.rest[who * 3 + 1]) * g; place[who * 3 + 2] = S.rest[who * 3 + 2] + (C.z - S.rest[who * 3 + 2]) * g; ties.begin(); from[0] = place[who * 3]; from[1] = place[who * 3 + 1]; from[2] = place[who * 3 + 2];
        for (let j = 0; j < list.length; j++) { const o = list[j], q = o.i * 3, t = turns[j]; if (t) { const off = k > t.at; U[j] = still() ? +off : clamp(U[j] + (off ? dt : -dt) / FALL, 0, 1); if (off) n++; } inBall(spots[j], v); if (U[j] > 0) { heapAt(t.slot, w); const f = U[j]; v.lerp(w, f * f * (2 - f)); if (f < 1) v.addScaledVector(R3[0], Math.sin(f * Math.PI) * 0.16 * Math.sign(spots[j][0] || 1)); }
          place[q] = S.rest[q] + (v.x - S.rest[q]) * g; place[q + 1] = S.rest[q + 1] + (v.y - S.rest[q + 1]) * g; place[q + 2] = S.rest[q + 2] + (v.z - S.rest[q + 2]) * g; const a = (1 - U[j] * 1.6) * g; if (a > 0.02) { to[0] = place[q]; to[1] = place[q + 1]; to[2] = place[q + 2]; const used = o.state === 'used'; ties.add(from, to, used ? cUsed : cOld, size * (used ? 0.008 : 0.004), a * (used ? 0.9 : 0.35)); } }
        ties.end(); if (n !== fallen) { if (n > fallen) kit.cue('notch', { src: held?.src }, { pitch: n / Math.max(1, down), power: 1.3 }); fallen = n; } if (greyed !== fallen) paint(); words.frame(dt);
      },
      paint(shown) { if (masks) Object.assign(shown, masks); },
      changed(g, same) { if (!same) return false; G = g; near = nearOf(G); paint(); return true; },
      undo() { if (!tight) return false; squeeze(false); return true; },
      bar() {
        const now = tight || held && !held.was, more = num.open ? `, ${num.open} not known` : '', text = `${made ? 'For example: has' : 'Has'} ${num.all}, used ${num.used}${now ? `: ${num.go} can go` : ''}${more}`, how = { hand: now ? 'A fist loosens it' : 'Make a fist to squeeze', controller: now ? 'The grip loosens it' : 'Squeeze the grip', mouse: now ? 'Press Loosen to see all' : 'Press Squeeze' }[kit.kind()];
        return { text, sub: `${made ? SAMPLE : `${name(who)}, on your canvas`}. ${all_.length > MOST ? `Shows ${MOST} of them` : how}`, keys: [
          { id: 'squeeze', label: tight ? 'Loosen' : 'Squeeze', icon: tight ? 'ArrowExpandAll' : 'ArrowCollapseAll', on: tight, tip: tight ? 'Show all it may touch again' : 'Shrink it to what was used', do: () => squeeze(!tight) },
          { id: 'next', label: '\u00a0Next identity\u00a0', icon: 'AccountOutline', tip: 'Somebody else on your canvas', off: people.length > 1 ? null : 'There is only one on your canvas', do: next },
          { id: 'keep', label: '\u00a0Select what can go\u00a0', icon: 'Check', tip: 'Keep them as the selection', off: num.go ? null : 'Everything was used', do: keep }] };
      },
      state: () => ({ made, who, ...num, k, tight, held: !!held, fallen, grow, landed: turns.every((t, j) => !t || U[j] === 1), people: people.length, usedNodes: list.filter(o => o.state === 'used').map(o => o.i), goNodes: list.filter(o => o.state === 'old').map(o => o.i), tags: words.list.filter(t => t.tag.mesh.visible).map(t => t.text) }),
      stop() { words.dispose(); drop(skin); drop(ties.mesh); masks = null; kit.tint(null); },
    };
  },
};
