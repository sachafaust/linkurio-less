// Puts the cuff of glove.js on the hand that has the display on its wrist: what it has to say, which way the other hand points, and
// what to do without it. The display itself stays the panel 'wrist': while the cuff is worn the panel only catches rays and fingers
// and nothing is painted for it. When glove.js does not load, throws, or its shaders are refused, the panel shows as it always did.
import { powerOf } from './powers.js';
import { shortcut } from './shortcuts.js';
import { num } from './panels/_kit.js';
import { looks } from './panels/_looks.js';
import { countOf, placeName } from './panels/wrist.js';

const GRAPH = ['sphere', 'layers', 'force', 'radial', 'hierarchical', 'families'], MODEL = ['wall', ...GRAPH.slice(1)], ROUND = 0.06; // metres round the middle of the cuff that a label keeps clear of
/** Which side of the menu is up. The readout follows it too. */
export const faceOf = m => (m.data?.wrist?.holding ? 'pockets' : m.S.power ? 'power' : 'menu');
/** What the cuff and its menu say: a board of glove.js without its zones. m: the model of the panels. choose: the pockets that are picked for a path, or null. tools: the keys of the power that runs. */
export function words(m, { choose = null, tools = [] } = {}) {
  const { S, G } = m, model = S.room === 'model', w = m.data.wrist, n = model ? G.nodes.length : G.counts?.nodes ?? G.nodes.length, picked = m.sel?.nodes.size || 0, here = p => p.source.id === S.source?.id, power = S.power && powerOf(S.power);
  return {
    place: placeName(m), connected: S.online !== false, busy: S.looking ? 'Arranging' : S.busy?.label || null, count: num(n), unit: model ? n === 1 ? 'category' : 'categories' : n === 1 ? 'node' : 'nodes', selected: picked ? num(picked) : null, note: countOf(m).text,
    looks: looks(m).map(({ id, label, on, working, off }) => ({ id, label, on, working, off: !!off })), keys: (S.prefs?.wristKeys || []).slice(0, 4).map(name => { const s = shortcut(name, m); return { label: s.label, icon: s.icon, off: !!s.off }; }),
    path: { label: choose ? choose.length ? 'Press one more' : 'Press two' : 'Path', icon: 'VectorPolyline', on: !!choose, off: w.pockets.filter(p => p && here(p)).length < 2 },
    pockets: w.pockets.map((p, i) => { if (!p) return null; const { color, icon, letter } = m.style.node(p.node); return { label: m.style.nodeCaption(p.node), color, icon, letter, here: here(p), chosen: !!choose?.includes(i) }; }), holding: w.holding, target: w.target, replaces: w.replaces,
    power: S.power ? { label: power?.label || 'Power', icon: power?.icon || 'AutoFix', tools: tools.map(({ id, label, icon, on, off }) => ({ id, label, icon, on: !!on, off: !!off })) } : null,
  };
}

/** env: what main.js hands over. See its call. load: how glove.js comes, so that a test can let it fail. */
export function createWear(env, load = () => import('./glove.js')) {
  const { scene, renderer, ui, hands, carry, head, powers } = env, st = { seen: false, on: false, at: null, eye: null, head: [0, 0, 0], hot: null, tip: null, down: false, hint: false, board: null }, tipAt = [0, 0, 0], v = head.pos.clone(), clear = { hand: null, at: [0, 0, 0], r: ROUND };
  let M = null, glove = null, why = null, bad = null, model = null, old = false, list = null, key = '';
  const panel = () => ui.panel('wrist'), wanted = () => { const p = env.prefs(); return p.wrist && p.cuff; };
  function fail(e) { why = String(e?.message || e); console.info('vr: no cuff:', why); const g = glove; glove = null; if (g) { try { for (const o of g.parts()) o.removeFromParent(); g.dispose(); } catch { /* it is out of the scene, which is what counts */ } } panel()?.cover(false); env.touch(); }
  // A shader that a GPU refuses throws nothing: the mesh is not drawn, and the menu would be lost.
  const told = renderer.debug.onShaderError; renderer.debug.onShaderError = (gl, program, a, b) => { if ((gl.getShaderSource(a) || '').includes('uniform vec4 P[')) bad = 'its shader was refused'; else if (told) told(gl, program, a, b); else console.error('vr: a shader was refused', gl.getShaderInfoLog(a), gl.getShaderInfoLog(b)); };
  load().then(m => {
    M = m; glove = M.createGlove({ scene, theme: env.theme(), icons: env.icons, reduceMotion: () => env.prefs().reduceMotion, /* no tick: input.js gives one for whatever a ray or a finger rests on */ opened: () => { if (!env.prefs().knowsWrist) env.setPref('knowsWrist', true); }, ready: tex => renderer.initTexture(tex) });
    for (const looks of [GRAPH, MODEL]) for (const row of [false, true]) glove.prepare(M.boardPlan('menu', { looks, row })); glove.prepare(M.boardPlan('power')); glove.prepare(M.boardPlan('pockets')); old = true;
  }).catch(fail);
  /** A new board only when something on it changed: glove.js knows by that what to paint. */
  function read(p) {
    old = false; list = p.list; const face = faceOf(model), w = model.data.wrist, tools = face === 'power' ? (powers.bar().keys || []).slice(0, 3) : [], said = words(model, { choose: p.state?.choose, tools }), row = w.on ? w.row : carry.pockets.count > 0; // while it is away: as it will be when it opens
    const b = { ...M.boardOf(p, face, { looks: said.looks.map(q => q.id), row, tools: tools.map(t => t.id) }), ...said }, k = JSON.stringify(b); if (k !== key) { key = k; st.board = b; }
  }
  return {
    refresh(m) { model = m; old = true; },
    /** Each frame, after carry.frame() and after the panels were laid out. */
    frame(dt) {
      if (bad && glove) fail(bad); if (!glove) return; const p = panel(), use = wanted(); p.cover(use);
      try {
        if (model && use && (old || p.list !== list)) read(p); const { watch, pose } = carry; st.seen = use && carry.seen; st.on = use && watch.state.on; st.at = watch.state.at; st.eye = watch.state.eye; head.pos.toArray(st.head); st.hint = !env.prefs().knowsWrist && !env.coaching() && st.board?.connected !== false; /* a lost connection is not hidden by a lesson */ st.hot = st.tip = null; st.down = false;
        if (st.on) for (const s of hands.slots) { if (!s.source || !s.seen || s.source.handedness === pose.hand) continue; const h = s.hit, b = s.source.gamepad?.buttons?.[0]; if (h?.on === 'panel' && h.panel === 'wrist' && h.control !== 'back') st.hot = h.control; if (hands.joint(s.i, 'index-finger-tip', v)) st.tip = v.toArray(tipAt); st.down = !!b && (b.pressed || b.value > 0.5); }
        glove.update(st, pose, dt);
      } catch (e) { fail(e); }
    },
    setTheme(t) { try { glove?.setTheme(t); } catch (e) { fail(e); } },
    /** What a clean screenshot leaves out. */
    parts: () => glove?.parts() || [],
    /** Where the cuff is, for the labels beside that hand, or null. */
    get clear() { if (!glove?.worn) return null; clear.hand = carry.pose.hand; v.set(0, 0.012, 0.028).applyMatrix4(glove.parts()[0].matrix).toArray(clear.at); return clear; },
    /** For tests: what is drawn, and why there is no cuff. */
    get why() { return why; }, get glove() { return glove; }, get board() { return st.board; }, state: () => ({ ...(glove ? glove.state() : { worn: false, open: 0 }), why, covered: panel()?.covered, memory: { ...renderer.info.memory, programs: renderer.info.programs.length } }),
  };
}
