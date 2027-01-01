// Puts the two gloves of glove.js on the hands: what each has to say, and which way the other hand points. It also opens the display over
// the hand that points, the panel 'kit', with gloves or without; the one over the other hand, the panel 'wrist', is opened by carry.js.
// While the gloves are worn both panels are covered: they only catch rays and fingers. If glove.js does not load, throws, or a GPU
// refuses its shaders, the plain panels show in their place.
import { num } from './panels/_kit.js';
import { TOOL, createWatch } from './wrist.js';
import { faceOf, planOf } from './panels/wrist.js';
import { kitPlan } from './gloveplan.js';

const TOOLS = { point: ['Point', 'CrosshairsGps'], add: ['Add', 'PlusBoxMultipleOutline'], lasso: ['Lasso', 'Lasso'], 'edge-lasso': ['Edges', 'VectorPolyline'], brush: ['Brush', 'Brush'] }, RAD = Math.PI / 180;
/** The two boards of glove.js, from the model of the panels. choose: the pockets that are picked for a path, or null. Plain data without a command in it, so that two of them can be compared. */
export function boards(m, choose = null) {
  const f = faceOf(m, { choose }), model = m.S.room === 'model', n = model ? m.G.nodes.length : m.G.counts?.nodes ?? m.G.nodes.length, [label, icon] = TOOLS[m.S.mode?.tool] || TOOLS.point, say = ({ id, label: name, icon: sign, on, off, working, color }) => ({ id, label: name, icon: sign, on: !!on, off: !!off, working: !!working, ...(color && { color }) }), of = look => (look ? { color: look.color, icon: look.icon, letter: look.letter } : null);
  const both = { connected: f.connected, target: f.target, replaces: f.replaces, pockets: f.pockets.map(p => p && { label: p.name, ...of(p.look), here: p.here, chosen: p.chosen }) };
  return {
    shape: { ...planOf(m), ...both, count: num(n), total: n, unit: model ? n === 1 ? 'type' : 'types' : n === 1 ? 'node' : 'nodes', busy: f.busy, looks: f.looks.map(say), tabs: f.tabs.map(say), color: f.color, first: f.tabs[0].on, powers: f.powers.map(say), undo: say(f.undo), show: f.power?.name || null, power: f.power && { label: f.power.label, icon: f.power.icon, color: f.power.color, tools: f.power.keys.map(k => ({ ...say(k), id: k.id.slice(6) })) }, holding: f.face === 'pockets' },
    work: { ...kitPlan(), ...both, tool: { label, icon }, pick: { n: f.pick.n, count: num(f.pick.n), name: f.pick.name, sub: f.pick.sub, look: of(f.pick.look) }, acts: f.acts.map(say), keys: f.keys.map(say), path: say(f.path) },
  };
}
/** env: what main.js hands over. See its call. load: how glove.js comes, so that a test can let it fail. */
export function createPair(env, load = () => import('./glove.js')) {
  const { scene, renderer, ui, hands, carry, head, powers, data } = env, watch = createWatch(TOOL), pose = { hand: 'right', at: [0, 0, 0], back: [0, 1, 0], along: [0, 0, -1], face: null }, o = {}, look = [0, 0, -1], eye = [0, 0, 0], v = head.pos.clone(), w = v.clone(), press = { trigger: 0, grip: 0 }, clear = { hand: null, at: [0, 0, 0], r: 0.07 };
  const blank = () => ({ on: false, at: null, eye: null, hot: null, down: false, board: null, head: eye }), st = { shape: blank(), work: blank() }, keys = { shape: '', work: '' }; let pair = null, model = null, old = false, why = null, bad = null, slot = -1, clock = 0, lists = false;
  const wanted = () => { const p = env.prefs(); return p.wrist && p.cuff; }, state = () => ui.panel('kit')?.state;
  function use(on) { if (!!data.wrist.pair !== on) { data.wrist.pair = on; env.touch(); } ui.panel('wrist')?.cover(on); ui.panel('kit')?.cover(on); }
  function bare() { for (const s of hands.slots) { s.gloved = false; s.beam.material.depthTest = true; } }
  function fail(e) { why = String(e?.message || e); console.info('vr: no gloves:', why); const p = pair; pair = null; try { p?.dispose(); } catch { /* it is out of the scene, which is what counts */ } bare(); use(false); }
  // A shader that a GPU refuses throws nothing: the mesh is not drawn, and the menu would be lost.
  const told = renderer.debug.onShaderError; renderer.debug.onShaderError = (gl, program, a, b) => { if (/uniform (vec4 P|mat4 B)\[|uniform float arch/.test(`${gl.getShaderSource(a) || ''}${gl.getShaderSource(b) || ''}`)) bad = `its shader was refused ${gl.getShaderInfoLog(a) || ''}${gl.getShaderInfoLog(b) || ''}`; else if (told) told(gl, program, a, b); else console.error('vr: a shader was refused', gl.getShaderInfoLog(a), gl.getShaderInfoLog(b)); };
  load().then(async m => { await globalThis.document?.fonts?.ready; pair = m.createGloves({ scene, theme: env.theme(), icons: env.icons, ready: t => renderer.initTexture(t) }); old = true; }).catch(fail);
  /** A new board only when something on it changed: glove.js knows by that what to paint. */
  function read() { old = false; const b = boards(model, state()?.choose || null); for (const r of ['shape', 'work']) { const k = JSON.stringify(b[r]); if (k !== keys[r]) { keys[r] = k; st[r].board = b[r]; } } }
  /** The wrist of the hand that points opens when it is held to be read, and never while that hand does something, points at the other menu, or is at work for a power. s: that hand, other: the one that presses. */
  function kit(s, other, dt, may) {
    const seen = !!s?.seen && hands.wrist(s.i, pose), was = watch.state, hit = other?.seen ? other.hit : null, onIt = hit?.on === 'panel' && hit.panel === 'kit'; let close = onIt, used = onIt;
    if (was.on && other?.seen) { if (other.ray) { v.fromArray(was.at).sub(w.fromArray(other.ray.o)); close ||= v.angleTo(w.fromArray(other.ray.d)) < 13 * RAD; } if (hands.palm(other.i, v)) { const d = v.distanceTo(w.fromArray(was.at)); close ||= d < 0.26; used ||= d < 0.15; } }
    const [a, b] = s?.source?.gamepad?.buttons || [], bareHand = !!s?.source?.hand, p = ui.panel('kit'), list = ui.isOpen('model-areas') || ui.isOpen('model-layouts') || !!ui.menuOpen() || !!ui.dialog(); if (was.on && list && !lists) watch.close(); lists = list; // a list or a window that it opened stands in its place; turned again it opens beside a window
    Object.assign(o, pose, { t: clock, dt, seen, eye, look, half: (p?.ph || 900) / 72 * RAD * (p?.where?.dist || 0.5), wide: (p?.pw || 1080) / 72, block: !may || !s || !other || env.modal() || env.coaching() || !!powers.name && !!s && !!powers.uses?.(s.i) || carry.watch.state.on, busy: bareHand ? !!a?.pressed : (a?.value || 0) > 0.3 || (b?.value || 0) > 0.5, ask: false, close, used }); watch.update(o);
    if (!!data.wrist.kit !== was.on) { data.wrist.kit = was.on; if (was.on) env.cue('peek', { src: s.i }); else if (state()) state().choose = null; env.touch(); } slot = was.on ? s.i : -1; if (was.on) ui.hang('kit', was.at, was.eye); return hit;
  }
  const tipAt = [0, 0, 0], on = (hit, name) => (hit?.on === 'panel' && hit.panel === name && hit.control !== 'back' ? hit.control : null);
  /** What the finger of a bare hand is about to touch: it answers a finger as it answers a ray. */
  const touched = (s, name) => { if (!s?.seen || !s.source?.hand || !hands.joint(s.i, 'index-finger-tip', v)) return null; return on(ui.poke('pair', v.toArray(tipAt))?.hit, name); };
  const pressOf = s => { const [a, b] = s?.source?.gamepad?.buttons || []; press.trigger = a?.value || 0; press.grip = b?.value || 0; return press; };
  const show = (t, by, other, name, hit) => { t.on = by.on; t.at = by.at; t.eye = by.eye; t.hot = t.on ? touched(other, name) || on(hit, name) : null; t.down = pressOf(other).trigger > 0.5; };
  return {
    refresh(m) { model = m; old = true; },
    /** Each frame, after carry.frame() and with the hands of this frame. */
    frame(dt) {
      if (bad && pair) fail(bad); clock += dt * 1000; head.pos.toArray(eye); v.set(0, 0, -1).applyQuaternion(head.q).toArray(look); const { mainHand: main, wrist, knowsWrist, reduceMotion } = env.prefs(); let a = null, b = null; for (const s of hands.slots) if (s.source) { if (s.source.handedness === main) b = s; else a = s; }
      const hit = kit(b, a, dt, wrist && !env.flat()), left = carry.watch.state; if (left.on && !knowsWrist) env.setPref('knowsWrist', true); if (!pair) return;
      const worn = wanted(), still = !!reduceMotion; use(worn); if (!worn) { bare(); for (const r of ['shape', 'work']) { pair.dress(r, null); st[r].on = false; pair.update(r, st[r], dt, true); } return; }
      try {
        if (model && old) read(); show(st.shape, left, b, 'wrist', b?.seen ? b.hit : null); show(st.work, watch.state, a, 'kit', hit); const l = pair.dress('shape', a, pressOf(a)), r = pair.dress('work', b, pressOf(b)); if (a) a.gloved = l; if (b) b.gloved = r; pair.update('shape', st.shape, dt, still); pair.update('work', st.work, dt, still);
        pair.front(pair.open || !powers.name); /* who stands among the nodes still sees their hands. In a power hands and nodes hide each other: there they touch */ for (const s of hands.slots) s.beam.material.depthTest = !pair.open; // an open menu stands in front of all, so the ray to it does too
      } catch (e) { fail(e); }
    },
    setTheme(t) { try { pair?.setTheme(t); } catch (e) { fail(e); } }, parts: () => pair?.parts() || [],
    /** The hand whose own ray and finger do not press what stands over it. */ get slot() { return slot; }, get hand() { return slot >= 0 ? pose.hand : null; },
    /** Round the display of the glove no label of a button is written. */ get clear() { if (!pair || !carry.seen || !wanted()) return null; clear.hand = carry.pose.hand; for (let i = 0; i < 3; i++) clear.at[i] = carry.pose.at[i]; return clear; },
    /** For tests. */ get why() { return why; }, get glove() { return pair; }, get board() { return st.shape.board; }, get kitBoard() { return st.work.board; }, watch, pose, state: () => ({ worn: !!pair?.roles.shape.glove.visible, both: !!pair?.roles.work.glove.visible, open: pair?.roles.shape.k || 0, kit: pair?.roles.work.k || 0, hot: pair?.roles.shape.hot || null, kitHot: pair?.roles.work.hot || null, ...(pair?.state() || {}), why, covered: ui.panel('wrist')?.covered }),
  };
}
