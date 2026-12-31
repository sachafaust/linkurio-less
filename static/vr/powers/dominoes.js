// Dominoes: findings that hang on the same thing stand in one row, the longest row first. Push the first tile and all of them fall:
// that is what one fix is worth. Where there are no findings the open risks that the properties tell stand there, and it says so.
import { nearOf } from '../powers.js';
import { causeOf, exposure, isAdmin, isFinding, isHolder, isIdentity, isKey, isWatcher, lastUsed, logged, madeAt, severity, today } from './_facts.js';
import { drop, short, strips } from './_fx.js';
import { rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';
import { carries, offRay, plainType, plural, presses, raised, selectAll } from './_engineer.js';

// ---------- rows: pure ----------------------------------------------------------------------
const OLD = 90 * 864e5, STEPS = /(Package|Dependency|Library|Image|ImageLayer|Layer)$/, NOFIX = /(Feed|Deployment|Assistant|Scan|Tenant|DNSZone|CVE)$/, SHARED = /(SecurityGroup|Policy|PolicyStatement|Image|ImageLayer|Package|Dependency|Firewall|LaunchTemplate|KeyPair)$/;
const RANK = [/(Image|ImageLayer|LaunchTemplate)$/, /(Package|Dependency|Library)$/, /(Policy|PolicyStatement|SecurityGroup|Firewall|Role)$/]; // of two causes with the same number the one that is mended once and for all
const rank = c => { const k = RANK.findIndex(r => r.test(c)); return k < 0 ? RANK.length : k; };
/** What the properties say is open: [{ i, risk }]. A public DNS zone is what such a zone is for, so it is none. */
export function risksOf(G) {
  const out = [], now = today(G); G.nodes.forEach((n, i) => {
    if (G.hidden[i] || G.grey?.[i] || n.kind !== 'node' || isHolder(n)) return; if (exposure(n.props) === true && !/DNSZone$/.test(n.category)) out.push({ i, risk: 'open' });
    if (isIdentity(n) && isAdmin(n)) out.push({ i, risk: 'admin' }); if (logged(n) === false) out.push({ i, risk: 'log' }); if (isKey(n)) { const t = lastUsed(n) ?? madeAt(n); if (t !== null && now - t > OLD) out.push({ i, risk: 'old' }); }
  }); return out;
}
const DO = { open: c => `Close every ${c} to the internet`, admin: c => `Take admin away from every ${c}`, log: c => `Turn on logs for every ${c}`, old: c => `Renew every old ${c}` };
const ONE = { open: c => `Close ${c} to the internet`, admin: c => `Take admin away from ${c}`, log: c => `Turn on logs for ${c}`, old: c => `Renew the old ${c}` };
/** { rows: [{ key, root: the node to mend or -1, fix: what to do, tiles: [node] }], all, real }: each finding in one row, the longest first. real: these are findings, not open risks. */
export function rowsOf(G, nameOf = id => id) {
  const found = []; G.nodes.forEach((n, i) => { if (!G.hidden[i] && !G.grey?.[i] && n.kind === 'node' && isFinding(n)) found.push({ i }); }); const real = found.length > 0, list = real ? found : risksOf(G), near = nearOf(G), sets = new Map();
  const put = (key, k, more) => { let s = sets.get(key); if (!s) sets.set(key, s = { key, root: -1, rank: 9, ...more, has: new Set() }); s.has.add(k); };
  list.forEach(({ i, risk }, k) => {
    const n = G.nodes[i]; if (real) { const c = causeOf(n); put('c:' + c, k, { fix: `Fix ${c}` }); } else put(`r:${risk}:${n.category}`, k, { fix: DO[risk](plainType(n.category)) }); // one rule for all of a type
    const seen = new Set([i]), meet = (j, deep) => { const m = G.nodes[j]; if (seen.has(j) || m.kind !== 'node' || isFinding(m) || isHolder(m) || isWatcher(m) || G.grey?.[j]) return; seen.add(j); if (NOFIX.test(m.category) || !real && !SHARED.test(m.category)) return; put((real ? 'n:' : `n:${risk}:`) + j, k, { root: j, rank: rank(m.category), fix: `Fix ${plainType(m.category)} ${nameOf(m.id)}` }); if (deep && STEPS.test(m.category)) for (const e of near[j]) if (STEPS.test(G.nodes[e.to].category)) meet(e.to, false); };
    for (const e of near[i]) meet(e.to, real);
  });
  const rows = []; let left = [...sets.values()]; while (left.length) {
    let best = left[0]; for (const s of left) if (s.has.size > best.has.size || s.has.size === best.has.size && (s.rank < best.rank || s.rank === best.rank && s.key < best.key)) best = s; if (!best.has.size) break;
    const mine = [...best.has]; const alone = !real && best.root < 0 && mine.length === 1 ? list[mine[0]] : null; rows.push({ key: best.key, root: best.root, fix: alone ? ONE[alone.risk](nameOf(G.nodes[alone.i].id)) : best.fix, tiles: mine.map(k => list[k].i).sort((a, b) => (severity(G.nodes[b]) ?? -1) - (severity(G.nodes[a]) ?? -1) || a - b) }); for (const s of left) if (s !== best) for (const k of mine) s.has.delete(k); left = left.filter(s => s !== best && s.has.size);
  }
  return { rows, all: list.length, real };
}

// ---------- how a row falls: pure -------------------------------------------------------------
/** A row of n tiles: a = how far each one leans, v = how fast, in radians. gap: from one to the next, both in heights of a tile. */
export const createRow = (n, gap, thick) => ({ n, gap, thick, a: new Float32Array(n), v: new Float32Array(n), on: 0, still: true });
export const push = r => { if (r.on || !r.n) return false; r.on = 1; r.v[0] = 1.6; r.still = false; return true; };
/** One step. Each tile falls by its weight, wakes the next one when it touches it, and comes to rest on it. Gives how many have been hit so far. */
export function stepRow(r, dt, pull = 42) {
  if (r.still || !r.on) return r.on; const touch = Math.asin(Math.min(0.9, Math.max(0.05, r.gap - r.thick))), flat = Math.PI / 2, rest = flat - Math.asin(Math.min(0.9, r.thick / r.gap)); let moves = false;
  for (let i = 0; i < r.on; i++) { r.v[i] += pull * Math.sin(r.a[i] + 0.04) * dt; r.a[i] += r.v[i] * dt; if (i === r.on - 1 && r.a[i] >= touch * 0.9 && r.on < r.n) { r.v[r.on] = Math.max(1.6, r.v[i] * 0.62); r.on++; } }
  for (let i = r.n - 1; i >= 0; i--) { const most = i === r.n - 1 ? flat : Math.min(rest, r.a[i + 1] + touch * Math.cos(r.a[i + 1])); if (r.a[i] > most) { r.a[i] = most; r.v[i] = Math.min(r.v[i], r.v[i + 1] || 0); } } // it leans on the one before it
  for (let i = 0; i < r.on; i++) if (r.v[i] > 0.01 && r.a[i] < (i === r.n - 1 ? flat : rest) - 1e-3) moves = true; if (!moves && r.on === r.n) r.still = true; return r.on;
}
export function fell(r) { r.on = r.n; r.still = true; const rest = Math.PI / 2 - Math.asin(Math.min(0.9, r.thick / r.gap)); r.a.fill(rest); r.a[r.n - 1] = Math.PI / 2; }

// ---------- the power ---------------------------------------------------------------------------
const HIGH = 0.135, WIDE = 0.075, THICK = 0.016, FAR = 0.66, LONG = 0.98, MOST = 40, SHOW = 4, TURN = 0.42; // metres: one tile, how far away and how long a row is: a finger has to get there without a step; tiles in a row, rows at once, and how much a row runs away from the wearer
const VS = 'attribute vec4 aLook; varying vec2 vUv; varying vec3 vN; varying vec4 vLook; void main() { vUv = uv; vLook = aLook; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }'; // aLook: colour, and how bright its edges are
const FS = 'varying vec2 vUv; varying vec3 vN; varying vec4 vLook; void main() { vec2 e = min(vUv, 1. - vUv) / max(fwidth(vUv), vec2(1e-5)); float line = 1. - smoothstep(1., 2.4, min(e.x, e.y)), l = 0.36 + 0.42 * max(0., vN.z) + 0.34 * max(0., vN.y) + 0.10 * max(0., -vN.x); gl_FragColor = vec4(mix(vLook.rgb * l, min(vec3(1.), vLook.rgb), line * vLook.a), 1.); }';

export default {
  name: 'dominoes', label: 'Dominoes', icon: 'SkillDominoes', line: 'Which one fix closes the most?', rooms: ['graph'], loose: true,
  how: { controller: 'Push over the first tile, or point at a row and pull the trigger', hand: 'Push over the first tile with your finger, or point at a row and pinch', mouse: 'Click a row of tiles to push it over' },
  needs: kit => (rowsOf(kit.S.G).all ? null : 'No findings and no open risks on your canvas'),
  start(kit) {
    const { THREE, S } = kit, G = S.G, V = () => new THREE.Vector3(), v = V(), w = V(), found = rowsOf(G, kit.nameOf), dark = kit.theme !== 'light', still = () => !!kit.prefs.reduceMotion, one = found.real ? 'finding' : 'open risk';
    const C = Object.fromEntries(Object.entries(dark ? { wait: '#ffb454', back: '#7f8f9d', done: '#3ecf8e', root: '#ff7d70' } : { wait: '#d08312', back: '#8b99a5', done: '#1d9e64', root: '#d8483a' }).map(([k, c]) => [k, { hex: c, rgb: rgb(c) }]));
    // The rows stand on steps in front of the wearer, towards the graph.
    const base = new THREE.Group(); kit.scene.add(base); kit.graph.getWorldPosition(v).sub(kit.head.pos); base.position.copy(kit.head.pos); base.rotation.y = Math.atan2(-v.x, -v.z); base.updateMatrixWorld(true);
    { const g = kit.space.goal(); g.pos = g.pos.clone(); g.pos.y += 0.36; g.pos.z -= 0.25; kit.space.restore({ ...g, framed: false }, false); } // the graph makes room for them, and comes back at the end
    const rows = found.rows.map((r, at) => { const n = Math.min(MOST, r.tiles.length), gap = Math.min(0.07, LONG / Math.max(1, n - 1)); return { ...r, at, n, gap, thick: Math.min(THICK, gap * 0.42), fall: createRow(n, gap / HIGH, Math.min(THICK, gap * 0.42) / HIGH), lit: 0, slot: at, k: 1, x: 0, y: 0, z: 0 }; });
    const room = Math.max(...rows.map(r => r.n)) * SHOW, geo = new THREE.BoxGeometry(1, 1, 1).translate(-0.5, 0.5, 0), tiles = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, toneMapped: false }), room), look = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); geo.setAttribute('aLook', look); // it turns about the lower edge at the side it falls to
    look.setUsage(THREE.DynamicDrawUsage); tiles.frustumCulled = false; tiles.renderOrder = 2.5; tiles.raycast = () => {}; tiles.count = 0; base.add(tiles);
    const light = strips(THREE, base, 260, kit.head.pos, 4), face = createFacing(kit), m = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), axis = V().set(0, 0, 1), size = V(), a3 = [0, 0, 0], b3 = [0, 0, 0], cosT = Math.cos(TURN), sinT = Math.sin(TURN), side = new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), TURN);
    const low = kit.flat() ? -0.33 : -0.135 + raised(kit) * 0.75, far_ = kit.flat() ? 0.86 : FAR; // on a plain screen the bar stands lower, and nobody reaches
    let now = 0, clock = 0, tags = [], inside = new Map(), sparks = [], painted = -1, hot = -1, dirty = true, masks = null, calm = 0;

    const slotOf = r => (r.at - now + rows.length) % rows.length, shown = () => rows.filter(r => slotOf(r) < SHOW), done = () => rows.filter(r => r.fall.on === r.n), sum = list => list.reduce((s, r) => s + r.tiles.length, 0);
    /** Where a row belongs: the one in front lowest and nearest, the others behind it on steps. */
    function spot(r, out) { const k = Math.min(SHOW, slotOf(r)); return out.set(-(r.n - 1) * r.gap / 2 * cosT + k * 0.02, low + k * 0.08, -far_ - k * 0.2); }
    const where = (r, i, up, out) => out.set(r.x + i * r.gap * cosT, r.y + up, r.z - (i * r.gap - (r.n - 1) * r.gap / 2) * sinT); // place of a tile, in the space of the base

    function paint() { // the row in front is lit in the graph, what has fallen is green
      const r = rows[now], halo = new Uint8Array(G.nodes.length), on = new Uint8Array(G.nodes.length), tint = Array(G.nodes.length).fill(null), one_ = new Uint8Array(G.nodes.length);
      for (const i of r.tiles) { on[i] = halo[i] = 1; tint[i] = C.wait.hex; } for (const x of rows) { const lit = x.fall.on === x.n ? x.tiles.length : Math.floor(x.lit / x.n * x.tiles.length); for (let k = 0; k < lit; k++) { const i = x.tiles[k]; on[i] = 1; tint[i] = C.done.hex; } if (x.root >= 0 && x.fall.on === x.n) { on[x.root] = 1; tint[x.root] = C.done.hex; } }
      if (r.root >= 0) { on[r.root] = one_[r.root] = 1; if (r.fall.on < r.n) tint[r.root] = C.root.hex; } masks = { selNodes: one_, halo, dim: Uint8Array.from(on, x => 1 - x), dimCurves: Uint8Array.from(G.curves, c => (on[c.a] && on[c.b] ? 0 : 1)), haloCurves: Uint8Array.from(G.curves, c => (r.root >= 0 && (c.a === r.root && halo[c.b] || c.b === r.root && halo[c.a]) ? 1 : 0)) };
      kit.tint(tint); kit.repaint(); painted = clock; dirty = false;
    }
    function label() {
      for (const t of tags) t.tag.dispose(); tags = []; const add = (text, edge, r, i, up, deg, side) => tags.push({ tag: createTag(kit, text, { edge, deg }), r, i, up, side }); // side: -1 ends at the tile, 1 begins there
      for (const r of shown()) { const k = slotOf(r), d = r.fall.on === r.n, n = r.tiles.length, c = d ? C.done.hex : C.wait.hex; if (!k) { add(short(r.fix, 42), c, r, 0, 0.225, 2.4, -1); add(d ? `${plural(n, one)} would close` : `${plural(n, one)} ${n === 1 ? 'falls' : 'fall'} with it`, c, r, 0, 0.18, 2.4, -1); } else add(`${n} · ${short(r.fix, 44)}`, d ? C.done.hex : '#7b838d', r, r.n - 1, 0.1, 1.9, 1); }
    }
    function tip(r, src) {
      if (r.fall.on) { stand(r); return; } if (slotOf(r)) { now = r.at; calm = clock + 0.8; label(); } kit.cue('press', { src }); push(r.fall); r.src = src; if (still()) { fell(r.fall); r.lit = r.n; end(r); } dirty = true; kit.say(''); kit.touch();
    }
    function stand(r = rows[now]) { r.fall = createRow(r.n, r.gap / HIGH, r.thick / HIGH); r.lit = 0; r.up = clock; dirty = true; label(); kit.cue('undo'); kit.touch(); }
    function end(r) { kit.cue('arrive', { src: r.src }, { at: where(r, r.n - 1, 0, v).applyMatrix4(base.matrixWorld).toArray() }); label(); dirty = true; kit.touch(); }
    function next() { now = (now + 1) % rows.length; calm = clock + 0.8; dirty = true; label(); kit.cue('notch', {}); kit.touch(); }
    function keep() { const r = rows[now], ids = new Set(r.tiles.map(i => G.nodes[i].id)); if (r.root >= 0) ids.add(G.nodes[r.root].id); selectAll(kit, ids, `Selected the ${plural(r.tiles.length, one)} of this row${r.root >= 0 ? ' and what to fix' : ''}`); }
    /** The row that a ray meets: the first one it passes close to. */
    function aimed(ray) { let best = -1, least = 0.075; for (const r of shown()) for (let i = 0; i < r.n; i++) { where(r, i, HIGH / 2, v).applyMatrix4(base.matrixWorld); const d = offRay(ray, v.x, v.y, v.z); if (d < least) { least = d; best = r.at; } } return best; }
    /** A finger, or the front of a controller, that goes into a row. It must have been outside, so a hand that stays there does not push it twice. */
    function touch(s) {
      if (!(s.kind === 'hand' ? kit.hands.joint(s.id, 'index-finger-tip', v) : s.tracked && kit.palm(s, v))) { inside.delete(s.id); return; } base.worldToLocal(v); let at = -1;
      for (const r of shown()) { const i = Math.round((v.x - r.x) / (r.gap * cosT)); if (i < -1 || i > r.n) continue; where(r, i, 0, w); const reach = s.kind === 'hand' ? 0.045 : 0.075; if (Math.abs(v.z - w.z) < WIDE / 2 + reach && v.y > w.y - reach && v.y < w.y + HIGH + reach && Math.abs(v.x - w.x) < r.gap + reach) { at = r.at; break; } }
      const was = clock < calm ? undefined : inside.get(s.id); if (at < 0) inside.set(s.id, -1); else if (was !== at) { inside.set(s.id, at); if (was !== undefined && !rows[at].fall.on) tip(rows[at], s.id); } // seen for the first time in there, or the rows came to it: it did not push
    }
    for (const r of rows) { spot(r, v); r.x = v.x; r.y = v.y; r.z = v.z; } paint(); label();

    return {
      hide: [], positions: () => null, uses: () => false,
      intent(i) {
        if (carries(i)) return true; if (!presses(i)) return false; const ray = kit.source(i.src)?.ray, at = aimed(ray); if (at >= 0) { i.own = true; tip(rows[at], i.src); return true; }
        const k = ['node', 'badge'].includes(i.hit?.on) ? G.index.get(i.hit.id) : undefined; if (k === undefined) return false; const list = [...rows.slice(now), ...rows.slice(0, now)], r = list.find(x => x.root === k) || list.find(x => x.tiles.includes(k)); if (r) tip(r, i.src); else kit.refuse(`No ${one} hangs on this node`, { src: i.src }); return true;
      },
      frame(dt) {
        clock += dt; hot = -1; for (const s of kit.sources()) { if (s.kind !== 'mouse') touch(s); if (hot < 0 && s.hit?.on !== 'panel') hot = aimed(s.ray); }
        const ease = still() ? 1 : 1 - Math.exp(-dt * 7), list = shown(); let n = 0;
        for (const r of rows) { spot(r, v); const jump = slotOf(r) === SHOW - 1 && Math.abs(r.z - v.z) > 0.3; if (jump || slotOf(r) >= SHOW) { r.x = v.x; r.y = v.y; r.z = v.z; } else { r.x += (v.x - r.x) * ease; r.y += (v.y - r.y) * ease; r.z += (v.z - r.z) * ease; } }
        light.begin();
        for (const r of list) {
          const front = slotOf(r) === 0, was = r.fall.on; if (!r.fall.still && was) { for (let k = 0; k < 4; k++) stepRow(r.fall, Math.min(dt, 0.03) / 4, 24); }
          if (r.fall.on > r.lit) { for (let i = r.lit; i < r.fall.on; i++) { sparks.push({ r, i, t: 0 }); kit.cue('hop', { src: r.src }, { at: where(r, i, 0, v).applyMatrix4(base.matrixWorld).toArray(), pitch: r.n > 1 ? i / (r.n - 1) : 0.5, power: 0.75 }); } const all = r.fall.on === r.n && r.lit < r.n; r.lit = r.fall.on; dirty = true; if (all) end(r); }
          for (let i = 0; i < r.n; i++) {
            const since = clock - (r.up ?? 0) - (r.up === undefined ? slotOf(r) * 0.08 : 0) - i * 0.018, rise = still() ? 1 : Math.max(0.02, Math.min(1, since / 0.22)), idle = front && !r.fall.on && !i && !still() ? Math.max(0, Math.sin(clock * 2.6)) ** 6 * 0.11 : 0; // the first tile nods: push me
            where(r, i, 0, v); q.copy(side).multiply(lean.setFromAxisAngle(axis, -(r.fall.a[i] + idle))); size.set(r.thick, HIGH * rise, WIDE); tiles.setMatrixAt(n, m.compose(v, q, size));
            const c = i < r.fall.on ? C.done.rgb : front ? C.wait.rgb : C.back.rgb, k = front || i < r.fall.on ? 1 : 0.72, up = hot === r.at ? 1.18 : 1; look.setXYZW(n, Math.min(1, c[0] * k * up), Math.min(1, c[1] * k * up), Math.min(1, c[2] * k * up), 1); n++;
          }
          if (front) { const c = r.fall.on ? C.done.rgb : C.wait.rgb, half = WIDE / 2 + 0.05, z = i => where(r, i, 0.002, v), dash = Math.max(6, Math.round((r.n + 1) * r.gap / 0.045)), run = still() ? 0 : clock * 0.6 % 1; // an arrow along the row, on the side of the wearer
            const line = (f, g, k) => { z(f * (r.n + 0.6) - 0.5); a3[0] = v.x + sinT * half; a3[1] = v.y; a3[2] = v.z + cosT * half; z(g * (r.n + 0.6) - 0.5); b3[0] = v.x + sinT * half; b3[1] = v.y; b3[2] = v.z + cosT * half; light.add(a3, b3, c, 0.0022, k); };
            for (let d = 0; d < dash; d++) { const f = (d + run) / dash; line(f, Math.min(1, f + 0.55 / dash), 0.85); } z(r.n + 0.1); const ex = v.x + sinT * half, ey = v.y, ez = v.z + cosT * half; for (const s of [-1, 1]) { a3[0] = ex; a3[1] = ey; a3[2] = ez; b3[0] = ex - 0.032 * cosT + sinT * s * 0.024; b3[1] = ey; b3[2] = ez + 0.032 * sinT + cosT * s * 0.024; light.add(a3, b3, c, 0.0026, 0.95); } }
        }
        tiles.count = n; tiles.instanceMatrix.needsUpdate = look.needsUpdate = true;
        for (const s of sparks) { // from the tile to the node it stands for
          s.t += dt; const k = s.t / 0.7; if (k >= 1) continue; const node = s.r.tiles[Math.min(s.r.tiles.length - 1, Math.floor(s.i / s.r.n * s.r.tiles.length))]; where(s.r, s.i, HIGH * 0.5, v); kit.worldOf(node, w); base.worldToLocal(w); const h = Math.min(1, k * 1.8), t = Math.max(0, k * 1.8 - 0.8); a3[0] = v.x + (w.x - v.x) * t; a3[1] = v.y + (w.y - v.y) * t; a3[2] = v.z + (w.z - v.z) * t; b3[0] = v.x + (w.x - v.x) * h; b3[1] = v.y + (w.y - v.y) * h; b3[2] = v.z + (w.z - v.z) * h; light.add(a3, b3, C.done.rgb, 0.0016, 0.1, 0.9 * (1 - k * 0.6));
        } if (sparks.length && sparks.every(s => s.t > 0.7)) sparks = []; light.end();
        if (dirty && clock - painted > 0.08) paint(); face.update(); for (const t of tags) { where(t.r, t.i, t.up, v).applyMatrix4(base.matrixWorld); kit.inGraph(v, w); const far = face.at(w); t.tag.place(face, w.addScaledVector(face.r, t.side * (t.tag.half[0] * far + 0.012 / kit.pose.scale) - (t.side < 0 ? -0.05 / kit.pose.scale : 0))); }
      },
      paint(out) { if (masks) Object.assign(out, masks); },
      undo() { const r = rows[now]; if (!r.fall.on) return false; stand(r); return true; },
      bar() {
        const r = rows[now], n = r.tiles.length, down = done(), fallen = r.fall.on > 0, over = r.fall.on === r.n, many = down.length > 1, first = found.real ? short(r.fix, 28) : 'No findings on your canvas';
        return { text: over ? `${plural(many ? down.length : 1, 'fix').replace('fixs', 'fixes')} ${many ? 'close' : 'closes'} ${sum(down)} of ${plural(found.all, one)}` : `One fix closes ${plural(n, one)}`, sub: over ? `${short(r.fix, 26)}, on your canvas` : fallen ? 'They fall one after the other' : `${first}. Push the first tile`,
          keys: [{ id: 'push', label: fallen ? 'Stand up' : 'Push', icon: fallen ? 'Refresh' : 'PlayOutline', tip: fallen ? 'Put this row up again' : 'Push over the first tile', do: () => tip(rows[now]) }, { id: 'next', label: 'Next row', icon: 'ChevronRight', tip: `Row ${now + 1} of ${rows.length}, the longest first`, off: rows.length > 1 ? null : 'There is only one row', do: next }, { id: 'keep', label: 'Select them', icon: 'Check', tip: `Select what stands in this row${r.root >= 0 ? ', and what to fix' : ''}`, do: keep }] };
      },
      /** For the tests. */
      state: () => ({ now, rows: rows.map(r => ({ key: r.key, root: r.root, fix: r.fix, tiles: r.tiles, n: r.n, on: r.fall.on, still: r.fall.still, lean: [...r.fall.a] })), all: found.all, real: found.real, at: rows.map(r => where(r, 0, HIGH * 0.6, V()).applyMatrix4(base.matrixWorld).toArray()), run: V().set(cosT, 0, -sinT).applyQuaternion(base.quaternion).toArray() }),
      stop() { for (const t of tags) t.tag.dispose(); tags = []; light.mesh.removeFromParent(); drop(light.mesh); drop(tiles); tiles.dispose(); base.removeFromParent(); },
    };
  },
};
