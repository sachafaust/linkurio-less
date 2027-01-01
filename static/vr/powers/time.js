// Time dial: a ring in the air that turns the graph back, through the wearer's own steps (the documents Undo keeps) or by the day
// Cartography first saw each node. It only shows the past. Nodes that were not there yet stay as outlines, and the graph changes
// only with "Go back to here", which is a jump of the history.
import { hops, nearOf } from './_ways.js';
import { growByCount, growByLinks, grownTo, inSchema, plural as many } from './_schema.js';

// A schema has no past: nobody wrote down when a type came into it. There the ring lets it grow instead, from one type link by link, or
// by how much your data has of each type, and it is called Growth ring.
export const NOTCH = 15 * Math.PI / 180; // how far the ring turns for one step
const RADIUS = 0.17, REACH = 0.13, TICKS = 23, TOP = Math.PI / 2, GOLD = 0xffb454, INK = '#ffe2b0', UNITS = ['day', 'hour', 'minute', 'second'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = n => n.toLocaleString('en-US');
const idsOf = n => (n.kind === 'group' ? n.members : [n.id]);

/** Milliseconds since 1970 for what a database gives as firstseen: milliseconds, seconds, or a text. null: no date. */
export function timeOf(v) {
  if (v == null || v === '' || typeof v === 'boolean') return null; const n = Number(v); if (Number.isFinite(n)) return n > 1e11 ? n : n > 1e8 ? n * 1000 : null;
  const t = Date.parse(String(v).replace(/(\.\d{3})\d+/, '$1').replace(/\[.*\]$/, '')); return Number.isFinite(t) ? t : null; // Neo4j writes nine digits after the point, and the name of the zone
}
/** The start of the day, hour, minute or second, in the time of the wearer. */
export function startOf(t, unit) { const d = new Date(t); if (unit === 'day') d.setHours(0); if (unit === 'day' || unit === 'hour') d.setMinutes(0); if (unit !== 'second') d.setSeconds(0); d.setMilliseconds(0); return d.getTime(); }
/** The steps of cloud time: { unit, at: the starts, of: the step of each node or -1, gain: new nodes at each step, none: nodes without a date }. null: no dates, or all the same. */
export function cloudSteps(G) {
  const seen = id => timeOf(G.doc.nodes.get(id)?.props?.firstseen), first = G.nodes.map(n => (n.kind === 'hub' ? null : idsOf(n).reduce((a, id) => { const t = seen(id); return t == null ? a : a == null ? t : Math.min(a, t); }, null)));
  const have = first.filter(t => t != null), sets = u => [...new Set(have.map(t => startOf(t, u)))]; if (!have.length) return null;
  let unit = 'day', at = sets(unit); if (at.length < 2) for (const u of UNITS.slice(1)) { const next = sets(u); if (next.length > at.length) { unit = u; at = next; } if (at.length > 5) break; } if (at.length < 2) return null; // all inside one day: hours, or minutes, or seconds, the first that gives something to turn through
  at.sort((a, b) => a - b); const step = new Map(at.map((t, i) => [t, i])), gain = at.map(() => 0); let none = 0;
  const of = Int32Array.from(first, (t, i) => { if (t == null) { if (G.nodes[i].kind !== 'hub') none += idsOf(G.nodes[i]).length; return -1; } const s = step.get(startOf(t, unit)); gain[s] += idsOf(G.nodes[i]).length; return s; });
  return { unit, at, of, gain, none };
}
export function dateText(t, unit) { const d = new Date(t), two = n => String(n).padStart(2, '0'), day = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; return unit === 'day' ? [day, ''] : [`${two(d.getHours())}:${two(d.getMinutes())}${unit === 'second' ? `:${two(d.getSeconds())}` : ''}`, day]; }

const real = (G, there) => { let n = 0, of = 0; G.nodes.forEach((d, i) => { if (d.kind === 'hub' || G.hidden[i]) return; const k = idsOf(d).length; of += k; if (there(d, i)) n += k; }); return { n, of }; };
/** The picture of today, as an older document had it: { ghost, cut, places, n, of, gone, hid }. gone: what stood on the canvas then and is not drawn now, hid: some of it is only hidden. */
export function asOf(G, doc) {
  const had = id => doc.nodes.has(id) && !doc.gone.has(id), was = d => (d.kind === 'hub' ? doc.hubs.has(d.id) : idsOf(d).some(had)), ghost = Uint8Array.from(G.nodes, d => (was(d) ? 0 : 1));
  const cut = Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || !c.ids.some(id => doc.raw.has(id) || id.endsWith(':e') && doc.hubs.has(id.slice(0, -2))) ? 1 : 0)), places = Float32Array.from(G.pos); let moved = false;
  G.nodes.forEach((d, i) => { if (ghost[i]) return; const at = (d.kind === 'group' ? d.members : [d.id]).map(id => doc.pos.get(id)); if (at.some(p => !p)) return; for (let q = 0; q < 3; q++) { const v = at.reduce((a, p) => a + p[q], 0) / at.length; if (Math.abs(v - G.pos[i * 3 + q]) > 1e-5) moved = true; places[i * 3 + q] = v; } });
  let gone = 0, hid = false; const drawn = new Set(); G.nodes.forEach((d, i) => { if (!G.hidden[i]) for (const id of idsOf(d)) drawn.add(id); }); for (const id of doc.nodes.keys()) if (had(id) && !drawn.has(id)) { gone++; if (G.doc.nodes.has(id)) hid = true; }
  return { ghost, cut, places: moved ? places : null, ...real(G, (d, i) => !ghost[i]), gone, hid };
}
/** The same for step s of cloud time. What has no date stays. */
export function asSeen(G, T, s) {
  const end = T.at[s + 1] ?? Infinity, ghost = Uint8Array.from(T.of, o => (o > s ? 1 : 0)), late = id => { const t = timeOf(G.doc.raw.get(id)?.props?.firstseen); return t != null && t >= end; };
  return { ghost, cut: Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || c.ids.every(late) ? 1 : 0)), places: null, ...real(G, (d, i) => !ghost[i]), gone: 0 };
}
/** One angle out of a hand that twists and moves round the ring: it follows whichever of the two turns more at the moment, so nothing jumps and neither holds the other back. */
export function createTurn() {
  let sum = 0, twist = 0, move = 0, moving = true;
  return (dTwist, dMove) => { twist = twist * 0.85 + dTwist; move = move * 0.85 + dMove; if (Math.abs(moving ? twist : move) > Math.abs(moving ? move : twist) * 1.25) moving = !moving; return sum += moving ? dMove : dTwist; };
}
/** How far a hand turned about the direction n between two orientations [x, y, z, w]. */
export function twistOf(p, q, n) {
  const x = -p[0], y = -p[1], z = -p[2], w = p[3], [a, b, c, d] = q, v = [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w], s = d * w - a * x - b * y - c * z; return wrap(2 * Math.atan2(v[0] * n[0] + v[1] * n[1] + v[2] * n[2], s));
}

/** The documents Undo keeps, newest first after today, as long as there was something on the canvas. */
const steps = kit => { const h = kit.history(), l = h.list(); let n = l.at; while (n && !h.peek(-n)?.nodes.size) n--; return n; };
const noDates = kit => (kit.S.G.nodes.some(n => timeOf(n.props?.firstseen) != null) ? 'These nodes were all first seen at the same time' : `${kit.S.source?.label || 'This source'} does not say when it first saw these nodes`);

export default {
  name: 'time', label: 'Time dial', icon: 'ClockOutline', line: 'Turn a ring to see the graph as it was before.',
  how: { controller: 'Hold the trigger at the golden ring and turn it to the left to go back in time', hand: 'Pinch near the golden ring and turn it to the left to go back in time', mouse: 'Drag the golden ring to the left to go back in time' },
  schema: { label: 'Growth ring', line: 'Turn a ring and the schema grows from one type, or by your data.', needs: kit => (kit.S.G.nodes.length > 1 ? null : 'There is nothing that could grow yet'),
    how: { controller: 'Hold the trigger at the golden ring and turn it left to shrink the schema, right to let it grow. Press a type to grow from there', hand: 'Pinch near the golden ring and turn it left to shrink the schema, right to let it grow. Pinch a type to grow from there', mouse: 'Drag the golden ring. Click a type to grow from there' } },
  needs: kit => (!kit.S.G.nodes.length ? 'There is nothing on the canvas yet' : steps(kit) || cloudSteps(kit.S.G) ? null : `There is no step to go back to, and ${noDates(kit).replace(/^T/, 't')}`),
  start(kit) {
    const { THREE, S } = kit, side = kit.prefs.mainHand === 'left' ? -1 : 1, flat = kit.flat(), group = new THREE.Group(), made = [];
    const mesh = (geo, color, opacity, order, more = {}) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...more })); m.renderOrder = order; m.frustumCulled = false; made.push(m); group.add(m); return m; };
    mesh(new THREE.CircleGeometry(RADIUS - 0.004, 64), 0x11151a, 0.72, 5); const rim = mesh(new THREE.TorusGeometry(RADIUS, 0.0045, 10, 96), GOLD, 0.9, 6), past = mesh(new THREE.RingGeometry(RADIUS - 0.017, RADIUS - 0.007, 192, 1, TOP), GOLD, 0.5, 5);
    const ticks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }), TICKS); ticks.renderOrder = 6; ticks.frustumCulled = false; made.push(ticks); group.add(ticks);
    const pointer = new THREE.Group(), wedge = new THREE.Shape([[-0.014, 0.03], [0.014, 0.03], [0, -0.012]].map(p => new THREE.Vector2(...p))); const tip = mesh(new THREE.ShapeGeometry(wedge), 0xfff3dc, 1, 7), knob = mesh(new THREE.CircleGeometry(0.0125, 24), 0xfff3dc, 1, 7); tip.position.y = RADIUS - 0.028; knob.position.y = RADIUS; pointer.add(tip, knob); group.add(pointer);
    const cv = Object.assign(document.createElement('canvas'), { width: 640, height: 400 }), g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; mesh(new THREE.PlaneGeometry(0.256, 0.16), 0xffffff, 1, 7, { map });
    kit.rig.add(group); const az = (flat ? 31 : 40) * Math.PI / 180, far = flat ? 1 : 0.62; group.position.set(Math.sin(az) * far * side, (flat ? -0.06 : -0.07) + (inSchema(kit) ? 0.1 : 0), -Math.cos(az) * far); /* clear of the search field of the schema */ group.scale.setScalar(flat ? 1.15 : 1); group.updateWorldMatrix(true, false); group.lookAt(kit.head.pos); group.updateWorldMatrix(true, false);
    const wall = inSchema(kit), home = { ...kit.space.goal(), framed: kit.space.framed }, over = kit.space.goal(); over.pos.x -= (flat ? 0.42 : 0.34) * side; if (!wall) kit.space.go(over); // the graph makes room for the ring, and comes back afterwards

    // ---------- in the data schema
    let seed = -1, byData = false; const ties = wall ? nearOf(S.G) : null, whole = wall ? growByCount(S.G.nodes.map(n => n.count ?? null)) : null;
    const grow = () => { if (!wall) return cloudSteps(S.G); if (byData && whole) return { ...whole, at: whole.names }; const t = growByLinks(hops(ties, [seed]), kit.nameOf(S.G.nodes[seed].id)); return { ...t, at: t.names }; };
    if (wall) { const id = [...S.sel.nodes][0]; seed = S.G.index.get(id) ?? ties.reduce((a, l, i) => (l.length > ties[a].length ? i : a), 0); }
    const plantAt = i => { seed = i; byData = false; T = grow(); back = most(); play = 0; look(true); kit.view.pulse([i]); kit.cue('select'); };
    let step = kit.history().list().at, G = S.G, T = grow(), own = wall ? 0 : steps(kit), cloud = !own, back = 0, now = null, held = null, play = 0, rest = 0, stickAt = 0, shown = 0, text = '', news = 0;
    const centre = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3(), o = new THREE.Vector3(), d = new THREE.Vector3(), m4 = new THREE.Matrix4(), tint = new THREE.Color(), size = kit.S.G.nodes.length;
    const most = () => (cloud ? T.at.length - 1 : own), gains = new Map();
    /** How much came with a step, 0 to 1: the length of its mark, and how it feels. */
    const gain = b => { if (cloud) return Math.min(1, T.gain[T.at.length - 1 - b] / Math.max(12, size * 0.15)); let k = gains.get(b); if (k === undefined) { const a = kit.history().peek(-b), c = kit.history().peek(-b - 1); gains.set(b, k = a && c ? Math.min(1, Math.abs(a.nodes.size - c.nodes.size) / Math.max(12, size * 0.15)) : 0); } return k; };
    function draw() {
      const line = (s, y, px, weight, color) => { g.font = `${weight} ${px}px GXRoboto, Roboto, sans-serif`; let t = s; while (t.length > 3 && g.measureText(t).width > 600) t = t.slice(0, -2).replace(/…$/, '') + '…'; g.fillStyle = color; g.fillText(t, 320, y); };
      let big, small, more; if (wall) { [big, small] = T.names[most() - back]; if (!back) [big, small] = ['Everything', byData ? 'by number in your data' : `from ${kit.nameOf(G.nodes[seed].id)}`]; more = back ? `${num(now.n)} of ${many(now.of, 'type')}` : `All ${many(now.of, 'type')}`; } else if (cloud) { [big, small] = dateText(T.at[most() - back], T.unit); more = back ? `${num(now.n)} of ${many(now.of, 'node')}` : `All ${many(now.of, 'node')}`; } else { const l = kit.history().list(); big = back ? `${many(back, 'step')} ago` : 'Now'; small = back ? `before ${l.labels[l.at - back] || 'that'}` : own ? 'Turn left to go back' : 'No step to go back to'; more = back ? `${num(now.n)} of ${many(now.of, 'node')}` : ''; }
      const key = big + small + more; if (key === text) return; text = key; g.clearRect(0, 0, 640, 400); g.textAlign = 'center'; g.textBaseline = 'middle'; if (cloud) line(wall ? byData ? 'Most nodes first' : 'Link by link' : 'First seen by Cartography', 62, 36, 400, '#c9b48e'); line(big, 152, big.length > 11 ? 76 : 92, 700, INK); line(small, 236, 42, 400, INK); line(more, 312, 42, 500, '#ffffff'); map.needsUpdate = true;
    }
    function look(quiet = false) {
      const was = now; now = !back ? { ghost: null, cut: null, places: null, ...real(G, () => true), gone: 0 } : wall ? grownTo(G, T, most() - back) : cloud ? asSeen(G, T, most() - back) : asOf(G, kit.history().peek(-back)); draw(); marks(); kit.repaint(); kit.touch();
      if (!quiet && was?.ghost && !kit.prefs.reduceMotion) { const came = []; for (let i = 0; i < size && came.length < 60; i++) if (was.ghost[i] && !now.ghost?.[i]) came.push(i); if (came.length && came.length < 60 && performance.now() - news > 1400) { news = performance.now(); kit.view.pulse(came); } } // what just appeared shows itself, but not at each click of a fast turn
    }
    /** The marks stand still like the hours of a clock: today is at the top, each step back is one notch further to the left. */
    function marks() {
      const from = clamp(back - 11, 0, Math.max(0, most() - TICKS + 1)); for (let i = 0; i < TICKS; i++) { const b = from + i; if (b > most()) { ticks.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; } const a = TOP + b * NOTCH, k = b < most() || cloud ? gain(b) : 0, l = 0.011 + 0.034 * Math.sqrt(k), r = RADIUS + 0.011 + l / 2; q.setFromAxisAngle(p.set(0, 0, 1), a - TOP); ticks.setMatrixAt(i, m4.compose(p.set(Math.cos(a) * r, Math.sin(a) * r, 0), q, d.set(k > 0.5 ? 0.006 : 0.0036, l, 1))); ticks.setColorAt(i, tint.set(b === back ? 0xffffff : GOLD)); }
      ticks.instanceMatrix.needsUpdate = true; if (ticks.instanceColor) ticks.instanceColor.needsUpdate = true;
    }
    function to(b, src, mute = false) {
      b = clamp(b, 0, most()); if (b === back) return false; let big = 0; for (let k = Math.min(b, back); k < Math.max(b, back); k++) big = Math.max(big, gain(k)); back = b; if (!mute) kit.cue(big > 0.5 ? 'detent' : 'notch', { src, hit: null }); look(); return true;
    }
    const pressed = s => (held.grip ? kit.shape(s) === 'fist' : s.buttons?.[0] ? s.buttons[0].pressed : s.kind !== 'hand' || !kit.hands.joint(s.id, 'thumb-tip', o) || !kit.hands.joint(s.id, 'index-finger-tip', d) || o.distanceTo(d) < 0.045);
    const handAt = s => (s.kind === 'hand' && s.joints?.pinch ? o.fromArray(s.joints.pinch) : s.kind !== 'mouse' && kit.palm(s, o) ? o : null);
    /** Where the ray of a hand meets the plane of the ring. */
    const rayAt = s => { d.fromArray(s.ray.d); o.fromArray(s.ray.o); const k = d.dot(n), t = Math.abs(k) < 1e-3 ? -1 : p.subVectors(centre, o).dot(n) / k; return t > 0 && t < 3 ? o.addScaledVector(d, t) : null; };
    /** How a hand is turned. A bare hand has no grip pose, its wrist tells. */
    const quatOf = s => { const w = s.kind === 'hand' ? kit.hands.slot(s.id)?.hand.joints?.wrist : null; return w ? (w.visible ? q.setFromRotationMatrix(m4.extractRotation(w.matrixWorld)).toArray() : null) : s.grip?.q.slice() || null; };
    const near = (s, ray = true) => { const k = group.scale.x, a = handAt(s); if (a && a.distanceTo(centre) < (RADIUS + REACH) * k) return 'hand'; const b = ray && rayAt(s); return b && b.distanceTo(centre) < (RADIUS + 0.05) * k ? 'ray' : null; };
    const angle = s => { const a = held.by === 'hand' ? handAt(s) : rayAt(s); if (!a) return null; a.sub(centre); p.set(1, 0, 0).applyQuaternion(group.quaternion).applyQuaternion(kit.rig.quaternion); d.crossVectors(n, p); const x = a.dot(p), y = a.dot(d); return x * x + y * y < 0.0016 ? null : Math.atan2(y, x); }; // in the middle of the ring a hand has no direction
    function grab(s, by, grip) { /* settle: fingers that close take the point between them along */ held = { src: s.id, by, grip, turn: createTurn(), from: back, a: null, q: null, lost: 0, zero: 0, settle: s.kind === 'hand' ? 0.12 : 0 }; held.a = angle(s); held.q = quatOf(s); play = 0; kit.cue('grab', { src: s.id, hit: null }); kit.touch(); }
    function drop() { if (!held) return; const src = held.src; held = null; kit.cue('drop', { src, hit: null }); kit.touch(); }
    const squeezed = new Map();
    look(true);

    return {
      rate: kit.prefs.reduceMotion ? 1e3 : 6, hide: [group], get back() { return back; }, get cloud() { return cloud; }, get now() { return now; }, ring: () => ({ at: centre.toArray(), held: !!held, radius: RADIUS * group.scale.x }),
      intent(i) {
        if (wall && i.type === 'tap' && !held && ['node', 'badge'].includes(i.hit?.on)) { const k = S.G.index.get(i.hit.id), s = kit.source(i.src); if (k !== undefined && !(s && near(s))) plantAt(k); return true; }
        if (i.type === 'press' && !held) { const s = kit.source(i.src), by = s && near(s); if (by) { i.own = true; grab(s, by, false); } return !!by; }
        if (held && i.src === held.src) { if (i.type === 'drag') { if (i.phase === 'end' || i.phase === 'cancel') { if (!held.grip) drop(); } return true; } if (i.type === 'tap') { if (!held.grip) drop(); return true; } if (i.type === 'stick') return true; }
        if (i.type === 'drag' && i.verb === 'carry' && i.phase === 'start') { const s = kit.source(i.src); if (s && near(s, false)) return true; }
        if (i.type === 'stick' && i.verb === 'turn' && i.role === 'tool') { if (i.phase === 'end') stickAt = 0; else if (Math.abs(i.x) > 0.4 && i.t >= stickAt) { stickAt = i.t + (stickAt ? 170 : 420); play = 0; if (!to(back - Math.sign(i.x), i.src)) stickAt = i.t + 420; } return true; }
        return false;
      },
      frame(dt, t) {
        const at = kit.history().list().at; if (at !== step) { step = at; own = steps(kit); gains.clear(); if (!cloud && back) { back = play = 0; look(true); } } // a new step of one's own, such as a pin
        if (S.G !== G) { G = S.G; T = grow(); own = steps(kit); if (cloud && !T) cloud = false; gains.clear(); back = Math.min(back, most()); look(true); } // late properties, or a new look
        group.getWorldPosition(centre); n.set(0, 0, 1).applyQuaternion(group.quaternion).applyQuaternion(kit.rig.quaternion); group.visible = !kit.ui.dialog(); let hot = false;
        for (const s of kit.sources()) {
          if (s.kind === 'controller') { const on = kit.shape(s) === 'fist'; if (on && !squeezed.get(s.id) && !held && s.tracked && near(s, false)) grab(s, 'hand', true); squeezed.set(s.id, on); }
          if (!held && s.tracked && s.hit?.on !== 'panel' && near(s)) hot = true;
        }
        if (held) {
          const s = kit.source(held.src); if (!s?.tracked) { held.lost += dt; if (held.lost > 0.4) drop(); } else if (!pressed(s)) drop(); else {
            held.lost = 0; held.settle -= dt; const a = angle(s), dm = a == null || held.a == null || held.settle > 0 ? 0 : wrap(a - held.a), turned = quatOf(s), dq = turned && held.q ? twistOf(held.q, turned, [n.x, n.y, n.z]) : 0; held.a = a; if (turned) held.q = turned; let at = held.from + (held.turn(dq, dm) - held.zero) / NOTCH;
            if (at < 0 || at > most()) { const end = clamp(at, 0, most()); held.zero += (at - end) * NOTCH; at = end; } // at an end it slips, so that the way back counts at once
            if (Math.abs(at - back) > 0.6) to(Math.round(at), held.src); rest = clamp(at - back, -0.6, 0.6) * 0.6;
          }
        } else rest = 0;
        if (play && t >= play) { if (!back) { play = 0; kit.touch(); kit.cue('arrive'); } else { to(back - 1); play = t + clamp(18000 / most(), 350, 1100); } }
        const aim = back + rest; shown += (aim - shown) * (kit.prefs.reduceMotion ? 1 : 1 - Math.exp(-dt * 22)); if (Math.abs(aim - shown) < 1e-4) shown = aim; pointer.rotation.z = shown * NOTCH; past.geometry.setDrawRange(0, Math.min(192, Math.round(shown * NOTCH / (Math.PI * 2) * 192)) * 6);
        rim.material.color.set(held ? 0xffd9a0 : GOLD); rim.material.opacity = held || hot ? 1 : 0.8; const w = held ? 1.03 : hot ? 1.015 : 1; rim.scale.setScalar(w); knob.scale.setScalar(held ? 1.4 : hot ? 1.2 : 1);
      },
      positions: () => now.places,
      paint(M) { if (!now.ghost) return; M.peel = now.ghost; M.curveHidden = now.cut; },
      undo: () => { play = 0; return to(back + 1) || true; }, redo: () => { play = 0; return to(back - 1) || true; },
      get grown() { return wall && { seed, byData, steps: T.gain, none: T.none }; },
      bar() {
        if (wall) {
          const [big, small] = T.names[most() - back], s2 = (a, b) => (/^And|^Not/.test(a) ? `${a}: ${b}` : back === most() && !byData ? `Only ${a}. Turn right to let it grow` : `${a} ${b}`), text = back ? `${num(now.n)} of ${many(now.of, 'type')}` : `All ${many(now.of, 'type')}`; return { text, sub: !back ? (byData ? 'Turn left: the rare ones go first' : `Turn left to shrink back to ${kit.nameOf(G.nodes[seed].id)}`) : s2(big, small), keys: [
            { id: 'one', label: '\u00a0From the start\u00a0', icon: 'ArrowCollapseAll', tip: 'Back to the first step', off: back < most() ? null : 'This is the first step', do: () => { play = 0; to(most()); } },
            { id: 'data', label: byData ? '\u00a0By links\u00a0' : '\u00a0By your data\u00a0', icon: byData ? 'VectorLink' : 'DatabaseOutline', off: whole ? null : 'This source does not say how many there are', tip: byData ? 'Grow from one type, link by link' : 'Grow by how many nodes your data has of each type', do: () => { byData = !byData; T = grow(); back = play = 0; look(true); } },
            { id: 'play', label: play ? 'Stop' : 'Play', icon: 'PlayOutline', on: !!play, tip: 'Let it grow slowly', do: () => { if (play) play = 0; else { if (!back) to(most(), undefined, true); play = performance.now() + 900; } } }] };
        }
        const none = cloud && T.none ? `${num(T.none)} ${T.none === 1 ? 'has' : 'have'} no date` : '', text = back ? `${num(now.n)} of ${many(now.of, 'node')}` : `Now: ${many(now.of, 'node')}`, less = now.gone ? `and ${num(now.gone)} that you removed${now.hid ? ' or hid' : ''} since` : '';
        return { text, sub: cloud ? `First seen by Cartography${none ? `. ${none}` : ''}` : less || (back ? 'As it was. Nothing is changed yet' : 'Your own steps on this canvas'), keys: [
          { id: 'back', label: 'Go back to here', icon: 'ArrowLeft', off: cloud ? 'That works with your own steps' : back ? null : 'Turn the ring to the left first', tip: 'Undo up to here. Redo brings it back', do: () => { const by = -back; kit.stop('close'); void kit.run({ cmd: 'history.jump', args: { steps: by } }); } },
          { id: 'cloud', label: cloud ? 'My steps' : 'Cloud time', icon: cloud ? 'Account' : 'CloudOutline', off: cloud ? own ? null : 'There is no step to go back to yet' : T ? null : noDates(kit), tip: cloud ? 'Go through what you did on this canvas' : 'Go by the time Cartography first saw each node', do: () => { cloud = !cloud; back = play = 0; look(true); } },
          { id: 'play', label: play ? 'Stop' : 'Play', icon: 'PlayOutline', on: !!play, tip: 'Run through it slowly, forward', do: () => { if (play) play = 0; else { if (!back) to(most(), undefined, true); play = performance.now() + 900; } } }] };
      },
      changed() { if (wall) return false; G = S.G; T = cloudSteps(G); own = steps(kit); if (!T && !own) return false; if (cloud && !T) cloud = false; if (!cloud && !own) cloud = true; gains.clear(); back = play = 0; look(true); return true; },
      stop(why) { made.forEach(m => { m.geometry.dispose(); m.material.dispose(); m.dispose?.(); }); map.dispose(); group.removeFromParent(); if (wall || why === 'exit') return; if (why === 'room' || !home.framed) kit.space.restore(home, why !== 'room'); else kit.space.fit(); },
    };
  },
};
