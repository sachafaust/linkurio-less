// What the hands carry with them: the display on the wrist, a node that was fetched with a flick, and the pockets. It reads the hands
// each frame and says where the panels of panels/wrist.js hang. The rules are in wrist.js; a drag of a node comes here from main.js first.
import * as THREE from 'three';
import { DISCIPLINES } from './powers.js';
import { arc, createFlick, createPockets, createWatch, ease, factsOf } from './wrist.js';

const FLY = 350, FRONT = 0.35, FACE = 0.42, FAR = 0.7, ON_WRIST = 0.12, DASHES = 14, RAD = Math.PI / 180; // ms of the flight; metres in front of the hand, from the face, to what is worth fetching, to the wrist
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** env: what main.js hands over. See its call. */
export function createCarry(env) {
  const { ui, hands, view, head, S, store, data, sim } = env, watch = createWatch(), pockets = createPockets({ load: store.pockets, save: store.setPockets });
  const shown = data.wrist = { on: false, card: null, holding: false, /** The other display, on the hand that points. pair.js opens it. */ kit: false, /** The gloves are worn. */ pair: false, target: -1, replaces: false, pockets: pockets.list };
  const v = new THREE.Vector3(), w = new THREE.Vector3(), way = new THREE.Vector3(), pose = { hand: 'left', at: [0, 0, 0], back: [0, 1, 0], along: [0, 0, -1], face: null }, o = {}, eye = [0, 0, 0], look = [0, 0, -1];
  const dashes = Array.from({ length: DASHES }, () => ({ from: [0, 0, 0], to: [0, 0, 0], on: true })); let trail = null, slot = -1, pulling = false, over = -1, tracked = false, busyOther = -1, ran = null, listed = false, opened = -1e9; const touch = { armed: false, at: -1, since: 0 };
  const reason = () => (env.flat() ? 'The pockets are on your wrist, in VR' : !env.prefs().wrist ? 'The display on the wrist is off in Settings' : null);
  const set = (key, value) => { if (shown[key] !== value) { shown[key] = value; env.touch(); return true; } return false; }, fetched = () => { for (const g of env.gestures.values()) if (g.fetched) return g; return null; };
  const lone = () => !env.sources().some(s => s.kind !== 'mouse' && s.hand !== env.prefs().mainHand); // nobody wears the display: there is one controller
  const down = s => { const [a, b] = s.buttons || []; return s.kind === 'hand' ? !!a?.pressed : (a?.value || 0) > 0.3 || (b?.value || 0) > 0.5; };
  const keeps = g => S.room === 'graph' && S.doc.nodes.get(g.id)?.kind === 'node' && !reason();

  // ---------- the display ----------
  /** A fingertip of the hand that wears the menu, touched with the index finger of the other one, opens the menu on the discipline of that finger. The hand is open, and the touch is on one finger, so that folded hands do nothing. */
  function onFinger(mine, other, now) {
    if (!mine?.tracked || !other?.tracked || mine.kind !== 'hand' || other.kind !== 'hand' || S.power || fetched() || down(other) || hands.shape(mine.id) !== 'open' || !hands.joint(other.id, 'index-finger-tip', v)) { touch.armed = false; touch.at = -1; return; }
    let best = -1, near = 9, next = 9; DISCIPLINES.forEach((d, i) => { if (!hands.joint(mine.id, `${d.finger}-finger-tip`, w)) return; const l = v.distanceTo(w); if (l < near) { next = near; near = l; best = i; } else if (l < next) next = l; });
    if (near > 0.045) { touch.armed = true; touch.at = -1; return; } if (!touch.armed || near > 0.018 || next - near < 0.006) { touch.at = -1; return; } if (touch.at !== best) { touch.at = best; touch.since = now; return; } if (now - touch.since < 45) return;
    touch.armed = false; opened = now; env.cue('target', { src: other.id }); void env.run({ cmd: 'discipline', args: { id: DISCIPLINES[best].id } }, { src: other.id });
  }
  /** The stick of the hand that wears the menu goes from tab to tab while the menu shows. True: the stick did nothing else. */
  function turned(i) { if (slot < 0 || i.src !== slot || S.power) return false; if (i.phase === 'start' && i.x) void env.run({ cmd: 'discipline', args: { by: Math.sign(i.x) } }, { src: i.src }); return true; }
  function frame(dt, now) {
    drawTrail(now); const sources = env.sources(), prefs = env.prefs(), g = fetched(), ask = !!g && keeps(g), bare = sources.filter(s => s.kind !== 'mouse'), alone = bare.length < 2 && prefs.single;
    const mine = env.flat() || !prefs.wrist || alone ? null : bare.find(s => (ask ? s.id !== g.src : s.hand !== prefs.mainHand)) || null, other = bare.find(s => s !== mine) || null, seen = tracked = !!mine?.tracked && hands.wrist(mine.id, pose);
    if (!env.modal() && !env.coaching() && !env.flat() && prefs.wrist) onFinger(mine, other, now);
    head.pos.toArray(eye); way.set(0, 0, -1).applyQuaternion(head.q).toArray(look); const st = watch.state, p = ui.panel('wrist'), hit = other?.tracked ? hands.slot(other.id)?.hit : null, onIt = hit?.on === 'panel' && hit.panel === 'wrist'; let close = onIt, used = onIt || pulling;
    if (st.on && other?.tracked) { if (hands.palm(other.id, v)) { const d = v.distanceTo(w.fromArray(st.at)); close ||= d < 0.26; used ||= d < 0.15; } v.fromArray(st.at).sub(w.fromArray(other.ray.o)); close ||= v.angleTo(w.fromArray(other.ray.d)) < 13 * RAD; }
    // While a power runs the way out has to open whatever the other hand holds. Only the hand that wears it can put it off, by a button that is down or by its work in the power.
    let block = !mine || env.modal() || env.coaching() || shown.kit && !ask /* this hand presses what stands over the other one */, busy = !!mine && (down(mine) || env.uses(mine.id)); for (const x of env.gestures.values()) { if (!S.power && (x.verb === 'both' || x.verb === 'stroke' || x.verb === 'badge')) block = true; if (x.src === mine?.id) busy = true; }
    const list = ui.isOpen('model-areas') || ui.isOpen('model-layouts') || !!ui.dialog(), power = S.power || null; if (st.on && (power !== ran || list && !listed)) watch.close(); ran = power; listed = list; // another face, or a list in front of it: the wrist has to be turned again, so nothing is pressed by accident
    Object.assign(o, pose, { t: now, dt, seen, eye, look, half: (p?.ph || 790) / 72 * RAD * (p?.where?.dist || 0.5), wide: (p?.pw || 860) / 72, block, busy, ask: ask || !S.power && now - opened < 2500, close, used }); watch.update(o);
    const hold = st.on && ask; busyOther = st.on && other && used ? other.id : -1;
    if (set('on', st.on) && st.on) env.cue('peek', { src: mine.id }); set('holding', hold); slot = st.on ? mine.id : -1; if (st.on) ui.hang('wrist', st.at, st.eye); aim(g, ask && st.on, hit, seen);
  }
  /** The pocket that a node in the hand would go to now, or none. */
  function aim(g, may, hit, seen) {
    let k = -1; if (may) {
      const m = hit?.on === 'panel' && hit.panel === 'wrist' && /^pocket\/\d$/.test(hit.control || '') ? +hit.control.slice(7) : null, src = S.source?.id; if (m !== null) k = pockets.slotFor(m, g.id, src);
      else { const t = ui.poke('pocket', g.fetched.hand)?.hit || ui.poke('pocket', g.fetched.at)?.hit; if (/^pocket\/\d$/.test(t?.control || '')) k = pockets.slotFor(+t.control.slice(7), g.id, src); else if (seen && (gap(g.fetched.at, pose.at) < ON_WRIST || gap(g.fetched.hand, pose.at) < ON_WRIST)) k = pockets.slotFor(-1, g.id, src); }
    }
    if (k !== over) { over = k; if (k >= 0) env.cue('target', { src: g.src }); } shown.replaces = k >= 0 && !!pockets.list[k] && pockets.list[k].node.id !== g.id; set('target', k);
  }

  // ---------- the flick ----------
  const handAt = i => (i.kind === 'hand' ? i.reach : i.ray.o);
  /** A drag of a node begins. Only what is far, and one thing, can be fetched. */
  function grabbed(g, i) { if (!env.prefs().fetch || i.kind === 'mouse' || i.via === 'near' || !S.G.index.has(g.id)) return; g.far = gap(g.start.toArray(), i.ray.o); if (g.far < FAR) return; g.flick = createFlick(i.kind); head.pos.toArray(eye); g.flick.add({ t: i.t - 14, d: i.from.d, p: i.kind === 'hand' ? i.reach : i.from.o, eye }); }
  /** True: the node is in the hand, and the drag is not to move it. */
  function moved(g, i) {
    if (!g.fetched) { if (!g.flick) return false; head.pos.toArray(eye); if (!g.flick.add({ t: i.t, d: i.ray.d, p: handAt(i), eye }) || !fetch(g, i)) return false; }
    const f = g.fetched, k = env.prefs().reduceMotion ? 1 : ease((i.t - f.t) / FLY), { o: from, d } = i.ray, base = i.kind === 'hand' ? i.reach : from; v.fromArray(base).addScaledVector(w.fromArray(d), FRONT); w.subVectors(v, head.pos); if (w.length() < FACE) v.copy(head.pos).add(w.setLength(FACE));
    f.hand = handAt(i); v.toArray(f.to); arc(f.from, f.to, k, f.at); if (k >= 1 && !f.here) { f.here = true; env.cue('grab', i); } env.local(v.fromArray(f.at), w); sim.drag(g.lead, w.x, w.y, w.z); hangCard(f.at, env.radius(g.lead), i.hand); return true;
  }
  function fetch(g, i) {
    const at = S.G.index.get(g.id); if (at === undefined) return false; const from = env.worldOf(at).toArray(); sim.release(g.lead, 'cancel'); const got = sim.grab([at]); if (!got) return false; g.lead = got[0]; // the others of a selection stay where they are
    g.fetched = { t: i.t, from, to: [...from], at: [...from], hand: handAt(i), here: false }; trail = env.prefs().reduceMotion ? null : { t: i.t, a: from, b: g.fetched.to }; env.cue('whoosh', i); env.select(g.id); shown.card = cardOf(S.G.nodes[at]); env.touch(); return true;
  }
  /** What the hand lets go. True: it was a fetched node, and the drag has moved nothing. */
  function dropped(g, i, done) {
    if (!g.fetched) { tell(g, i, done); return false; } const to = done ? shown.target : -1; shown.card = null; sim.release(g.lead, 'cancel'); if (done) env.cue('drop', i); over = -1; shown.target = -1; g.fetched = null; env.touch(); if (to >= 0) void env.run({ cmd: 'pocket.put', args: { id: g.id, i: to } }, { src: i.src }); return true;
  }
  /** Once: after somebody has carried a far node a long way. */
  function tell(g, i, done) { const p = env.prefs(); if (!done || !g.flick || p.toldFetch || p.pinOnDrag || S.room !== 'graph' || g.travel < 0.25 || g.far < 1 || env.coaching()) return; env.setPref('toldFetch', true); env.say({ text: i.kind === 'hand' ? 'A short pull brings it to your hand' : 'Flick up to bring it to your hand', ms: 7000 }); }
  function cardOf(n, hint = null) {
    const style = env.style(), title = env.nameOf(n.id, n), medal = style.node(n); if (S.room === 'model') return { title, medal, sub: 'Category', facts: [...(n.count == null ? [] : [['In your data', n.count.toLocaleString('en-US')]]), ['Links to', String(S.G.adj[S.G.index.get(n.id)]?.length ?? 0)]], hint };
    return { title, medal, sub: n.kind === 'hub' ? `A group of ${n.category}` : n.category, facts: n.kind === 'hub' ? [] : factsOf(n, title), hint };
  }
  /** Beside what is held, on the side of the hand that holds it, so that the other hand has room. */
  function hangCard(at, radius, hand) {
    const p = ui.panel('fetched'), d = v.fromArray(at).sub(head.pos).length(), half = (p.pw || 684) / 72 * RAD * d; w.copy(v).normalize(); w.set(-w.z, 0, w.x).normalize().multiplyScalar((hand === 'left' ? -1 : 1) * (radius + 0.02 + half)); v.fromArray(at).add(w); v.y += 0.02; ui.hang('fetched', v.toArray(), eye);
  }
  /** A light trail of dashes along the way it came. */
  function drawTrail(now) {
    if (!trail) return; const a = ease((now - trail.t) / FLY), z = Math.max(0, (now - trail.t - 160) / 420); if (z >= 1) { trail = null; view.setStrands(null); return; }
    dashes.forEach((s, i) => { const u = Math.min(a, Math.max(z, i / DASHES)), e = Math.min(a, Math.max(z, (i + 0.6) / DASHES)); arc(trail.a, trail.b, u, s.from); arc(trail.a, trail.b, e, s.to); }); view.setStrands(dashes);
  }

  // ---------- out of a pocket ----------
  function pulled(k, i) {
    const p = pockets.list[k]; if (!p) return; if (i.phase === 'start') { pulling = true; shown.card = cardOf(p.node, 'Let go to put it in the graph'); env.cue('grab', i); env.touch(); } if (!pulling) return;
    const at = (i.via === 'ray' || !i.reach ? v.fromArray(i.ray.o).addScaledVector(w.fromArray(i.ray.d), FRONT + 0.1) : v.fromArray(i.reach)).toArray(); head.pos.toArray(eye); hangCard(at, 0, i.hand); if (i.phase !== 'end' && i.phase !== 'cancel') return;
    pulling = false; shown.card = null; env.touch(); const hit = hands.slot(i.src)?.hit; if (i.phase === 'end' && !(hit?.on === 'panel' && (hit.panel === 'wrist' || hit.panel === 'kit'))) void env.run({ cmd: 'pocket.take', args: { i: k, to: env.spot(at) } }, { src: i.src }); // back onto the display: it stays in its pocket
  }
  /** The hands a power may read: not the one that wears the display while it shows, nor the one that points at it or touches it. */
  const free = list => (slot < 0 ? list : list.filter(s => s.id !== slot && s.id !== busyOther));
  return { pockets, reason, free, turned, lone, frame, grabbed, moved, dropped, pulled, watch, fetched, pose, /** The wrist in `pose` was seen in this frame. */ get seen() { return tracked; }, /** For tests: where the finger of a hand is. */ touchAt: i => (hands.joint(i, 'index-finger-tip', v) ? v.toArray() : null), /** The hand whose wrist it is, while it shows: its own ray does not press it. */ get slot() { return slot; }, get hand() { return slot >= 0 ? pose.hand : null; } };
}
