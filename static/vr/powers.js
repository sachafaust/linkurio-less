// Powers: special ways to handle the graph with the hands. One at a time. A power only changes the picture: where nodes stand, how
// large the graph is, what is dim. What it leaves behind goes through a command, so Undo takes it back.
// These files do not import three.js. It comes as kit.THREE, so the panels and the fast tests can load them.
//
// A file in powers/ exports { name, label, icon, line, how, rooms, loose, needs(kit), start(kit, args) }.
//   line: one short sentence for the picker. how: { controller, hand, mouse }, what to do first. rooms: ['graph'] when left out.
//   loose: the graph may have any size and place while it runs. needs: a reason why it cannot start now, or null.
//   start() gives what runs, every part of it optional:
//     intent(i)      an intent of input.js that did not go to a panel. True: it is done with. What it leaves goes to the view (turn,
//                    carry, zoom, hover); presses on nodes, loops and menus never reach the graph while a power runs.
//     frame(dt, now) once per frame, before the graph is drawn
//     positions()    Float32Array with the places all nodes glide to (space of the graph), or null for where they belong
//     paint(shown)   changes the masks of view.setState() for this frame. Call kit.repaint() when they change. New arrays, never the old ones changed
//     undo(), redo() true when it took the step itself
//     bar()          { text, sub, keys: [{ id, label, icon, on, off, do }] } for the bar at the bottom
//     changed(G, same)  nodes or links came, went or were hidden. same: the nodes did not change. False, or left out: the power ends
//     again()        its colors are made at the start: what to give start() when the theme changes, so that it begins once more
//     captions       how many names of nodes may show, where that is not for the view to say
//     clear          true: no haze over what is far away, for a picture that goes all round the wearer
//     wheel(by)      the wheel of the mouse and the zoom commands. Left out: they scale the graph
//     alone          true: no panels while this lasts, both hands are full
//     hide           objects that a clean screenshot leaves out
//     stop(why)      puts everything back. why: 'close' | 'room' | 'changed' | 'other' | 'exit'
import globe from './powers/globe.js';
import shockwave from './powers/shockwave.js';
import time from './powers/time.js';
import blade from './powers/blade.js';
import web from './powers/web.js';
import hole from './powers/hole.js';
import zip from './powers/zip.js';
import lens from './powers/lens.js';

export const POWERS = [globe, shockwave, time, blade, web, hole, zip, lens];
export const powerOf = name => POWERS.find(p => p.name === name) || null;
export const canUse = (p, room) => (p.rooms || ['graph']).includes(room);

/** The links that are drawn, as neighbors of each node: [[{ to, k }]], k = index of the curve. cut: curves that do not count. */
export function nearOf(G, cut = null) {
  const near = G.nodes.map(() => []); G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k] || G.hidden[c.a] || G.hidden[c.b] || cut?.has(k)) return; near[c.a].push({ to: c.b, k }); near[c.b].push({ to: c.a, k }); }); return near;
}
/** How many links away each node is from the first ones, -1: no way. cut: curves that do not count. */
export function hops(near, from, cut = null) { const d = new Int32Array(near.length).fill(-1), q = [...from]; for (const i of q) d[i] = 0; for (let h = 0; h < q.length; h++) for (const { to, k } of near[q[h]]) if (d[to] < 0 && !cut?.has(k)) { d[to] = d[q[h]] + 1; q.push(to); } return d; }
/** The shortest way over the drawn links as indexes of nodes, or null. */
export function route(near, a, b) { const from = new Int32Array(near.length).fill(-1), q = [a]; from[a] = a; for (let h = 0; h < q.length && from[b] < 0; h++) for (const { to } of near[q[h]]) if (from[to] < 0) { from[to] = q[h]; q.push(to); } if (from[b] < 0) return null; const out = [b]; while (out[0] !== a) out.unshift(from[out[0]]); return out; }

const KEEPS = new Set(['tap', 'menu', 'menu-run', 'hold', 'peek', 'pin-flip', 'history', 'locate', 'wheel']); // these never reach the graph while a power runs
export function createPowers(kit) {
  const { THREE } = kit;
  let def = null, on = null; const speeds = new Map(), v = new THREE.Vector3();
  const api = {
    get name() { return def?.name || null; }, get def() { return def; }, get on() { return on; },
    start(name, args = {}) {
      const d = powerOf(name); if (!d) return kit.refuse('There is no such power'); if (!canUse(d, kit.S.room)) return kit.refuse(kit.S.room === 'model' ? 'That works on your graph' : 'That works on the data model');
      const no = d.needs?.(kit); if (no) return kit.refuse(no); api.stop('other'); kit.before(); if (d.loose) kit.space.loose = true;
      try { on = d.start(kit, args); } catch (e) { on = null; if (d.loose) kit.space.loose = false; throw e; } if (!on) { if (d.loose) kit.space.loose = false; return false; }
      def = d; kit.S.power = d.name; kit.repaint(); kit.touch(); kit.cue('arrive'); const how = d.how?.[kit.kind()] || d.how?.controller; if (how) kit.say({ text: how, ms: 7000 }); return true;
    },
    stop(why = 'close') {
      if (!on) return false; const was = on, d = def; on = def = null; kit.S.power = null; try { was.stop?.(why); } finally { if (d.loose) { kit.space.loose = false; if (why !== 'exit') kit.space.fit(why !== 'room'); } kit.repaint(); kit.touch(); kit.after(); } return true;
    },
    frame(dt, now) {
      for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const m = speeds.get(s.id) || { at: null, v: new THREE.Vector3() }; speeds.set(s.id, m); if (!s.tracked || !kit.palm(s, v)) { m.at = null; m.v.set(0, 0, 0); continue; } if (m.at) m.v.lerp(v.clone().sub(m.at).divideScalar(Math.max(dt, 0.004)), 0.5); (m.at ||= new THREE.Vector3()).copy(v); }
      on?.frame?.(dt, now);
    },
    /** How fast a hand moves, in metres per second. */
    speed: src => speeds.get(src)?.v || new THREE.Vector3(),
    /** True: the graph is not to do anything with it. */
    intent(i) { if (!on) return false; if (on.intent?.(i)) return true; return KEEPS.has(i.type) || i.type === 'drag' && ['node', 'stroke', 'badge'].includes(i.verb); },
    positions: () => on?.positions?.() || null, paint: shown => on?.paint?.(shown), undo: () => !!on?.undo?.(), redo: () => !!on?.redo?.(), bar: () => on?.bar?.() || {}, hide: () => on?.hide || [],
    changed(G, same = false) { if (on && !on.changed?.(G, same)) api.stop('changed'); },
  };
  return api;
}
