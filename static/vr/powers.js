// Powers: special ways to handle the graph with the hands. One at a time. A power only changes the picture: where nodes stand, how
// large the graph is, what is dim. What it leaves behind goes through a command, so Undo takes it back.
// These files do not import three.js. It comes as kit.THREE, so the panels and the fast tests can load them.
//
// They work in both rooms: on the graph, and in the data schema, where the wearer stands inside the wall. There they are about types and
// what links them, a wall that stood somewhere stands there again afterwards, and the selection and what was pulled out are as they were.
//
// A file in powers/ exports { name, label, icon, line, how, rooms, loose, needs(kit), start(kit, args), schema }.
//   sample: a line that says it runs on made-up data as long as the real data is not there. Left out: it needs none.
//   schema: what is said in the data schema instead: { label, line, how, needs }, each of them optional. inRoom() puts it in.
//   line: one short sentence for the picker. how: { controller, hand, mouse }, what to do first. rooms: both when left out.
//   loose: the graph may have any size and place while it runs. In the data schema the wall then stands in front of the wearer, not round them. needs: a reason why it cannot start now, or null.
//   start() gives what runs, every part of it optional:
//     intent(i)      an intent of input.js that did not go to a panel. True: it is done with. What it leaves goes to the graph as always: a
//                    power is a lens on top of the graph, no lock. So take only what the power needs, and never `menu`: that one opens the
//                    menu of a node everywhere. A press that was taken still selects what it met, so its attributes can be read. Set
//                    i.own = true when it met something that the power itself drew. Nodes can be moved while positions() gives null.
//     frame(dt, now) once per frame, before the graph is drawn
//     positions()    Float32Array with the places all nodes glide to (space of the graph), or null for where they belong
//     paint(shown)   changes the masks of view.setState() for this frame. Call kit.repaint() when they change. New arrays, never the old ones changed
//     undo(), redo() true when it took the step itself
//     again          true: there is a step to make again, so the button that also ends a power redoes it first
//     bar()          { text, sub, keys: [{ id, label, icon, on, off, do }] } for the bar at the bottom
//     changed(G, same)  nodes or links came, went or were hidden. same: the nodes did not change. False, or left out: the power starts afresh on what is there now
//     clear          true: no haze over what is far away, for a picture that goes all round the wearer
//     wheel(by)      the wheel of the mouse and the zoom commands. Left out: they scale the graph
//     alone          true: no panels while this lasts but the way out, both hands are full. 'held': only what is on the wrist. 'rest': that, and what is said
//     own            true: what stands there is all its own, so a press never means the graph behind it
//     uses(id)       true: this hand is at work, so a turn of its wrist does not open the display on it
//     hide           objects that a clean screenshot leaves out
//     stop(why)      puts everything back. why: 'close' | 'room' | 'changed' | 'other' | 'exit'
// How one gets out is the same for all of them and nothing that a power decides: exit.js, and `close` in input.js.
import './ink.js';
import { fingertip } from './powers/_fx.js';
import { hops, nearOf, route } from './powers/_ways.js';
import globe from './powers/globe.js';
import shockwave from './powers/shockwave.js';
import time from './powers/time.js';
import blade from './powers/blade.js';
import web from './powers/web.js';
import hole from './powers/hole.js';
import lens from './powers/lens.js';
import rules from './powers/rules.js';
import faults from './powers/faults.js';
import gravity from './powers/gravity.js';
import river from './powers/river.js';
import rain from './powers/rain.js';
import ghosts from './powers/ghosts.js';
import motif from './powers/motif.js';
import worlds from './powers/worlds.js';
import shape from './powers/shape.js';
import onion from './powers/onion.js';
import scent from './powers/scent.js';
import night from './powers/night.js';
import tower from './powers/tower.js';
import garbage from './powers/garbage.js';
import board from './powers/board.js';
import walk from './powers/walk.js';
import dominoes from './powers/dominoes.js';
import doors from './powers/doors.js';
import tripwires from './powers/tripwires.js';
import city from './powers/city.js';
import shrink from './powers/shrink.js';
import blueprint from './powers/blueprint.js';

export { hops, nearOf, route };
export const POWERS = [globe, shockwave, time, blade, web, hole, lens];
/** All there is, by discipline: the tabs on the wrist and the groups of the full list. tip: what the discipline is for. */
export const DISCIPLINES = [
  { id: 'powers', label: 'Powers', color: '#ffa04d', icon: globe.icon, finger: 'index', list: POWERS },
  { id: 'science', label: 'Data science', color: '#b79cff', icon: rain.icon, finger: 'middle', list: [rules, faults, gravity, river, rain, ghosts, motif, worlds, shape, onion] },
  { id: 'hunter', label: 'Threat hunter', color: '#ff7d70', icon: scent.icon, finger: 'ring', list: [scent, night, tower, garbage, board, walk] },
  { id: 'engineer', label: 'Security engineer', color: '#6cc4ff', icon: doors.icon, finger: 'pinky', list: [dominoes, doors, tripwires, city, shrink, blueprint] },
];
export const SKILLS = DISCIPLINES.flatMap(d => d.list), ROW = 7;
export const disciplineOf = id => DISCIPLINES.find(d => d.id === id) || DISCIPLINES[0], homeOf = name => DISCIPLINES.find(d => d.list.some(p => p.name === name)) || DISCIPLINES[0];
/** The six of a long discipline that stand on the wrist: the chosen ones, in the order of the list. pins: names, or nothing for the first six. */
export function pinned(d, pins) { if (d.list.length <= ROW) return d.list.map(p => p.name); const all = d.list.map(p => p.name), good = all.filter(n => pins?.includes(n)); for (const n of all) if (good.length < ROW - 1 && !good.includes(n)) good.push(n); return all.filter(n => good.includes(n)).slice(0, ROW - 1); }
/** What stands on the wrist for a discipline: names. A long one has two pages, and its last place turns the page: 'more', or 'fewer' on the second one. null: an empty place. */
export function rowOf(d, pins, second = false) { const first = pinned(d, pins); if (d.list.length <= ROW) return first; if (!second) return [...first, 'more']; const rest = d.list.map(p => p.name).filter(n => !first.includes(n)); return [...Array.from({ length: ROW - 1 }, (_, i) => rest[i] || null), 'fewer']; }
let where = 'graph'; const said = new Map(); // the room the last power was started in
/** A power with the words it has in this room. */
export function inRoom(p, room) { if (!p || room !== 'model' || !p.schema) return p; if (!said.has(p)) said.set(p, { ...p, ...p.schema }); return said.get(p); }
export const powerOf = (name, room = where) => inRoom(SKILLS.find(p => p.name === name), room) || null;
export const canUse = (p, room) => (p.rooms || ['graph', 'model']).includes(room);

const JUMP = 10; // metres per second: no hand is that fast. The headset lost it and found it elsewhere, and that is no throw and no punch
/** The last words of what a power says when it starts. */
export const wayOut = kind => ({ hand: 'Pinch or touch Exit to end it.', mouse: 'Esc ends it.' }[kind] || 'B, Y or Exit ends it.');

const EDITS = new Set(['node', 'badge', 'stroke']); // drags that change the graph
export function createPowers(kit) {
  const { THREE } = kit;
  /** The wall of the data schema as it stood: its place, also how far away, and what was selected. */
  function putBack(why) { const s = kit.space; s.loose = false; kit.pose.roll = 0; if (s.inside !== stood.inside) { s.inside = stood.inside; if (kit.S.pos.length === kit.S.rest.length) { kit.S.pos.set(kit.S.rest); kit.view.setPositions(kit.S.pos); } } s.restore(stood, !def?.loose && (why === 'close' || why === 'other')); kit.view.labelBudget(kit.captions()); kit.app.setSel(stood.sel, stood.sel.nodes.size || stood.sel.edges.size ? 'walk' : 'restore'); }
  let def = null, on = null, stood = null, ending = false, given = null, next = null; const taken = new Map(), moves = new Set(), speeds = new Map(), v = new THREE.Vector3();
  const api = {
    get name() { return def?.name || null; }, /** Something was selected while it runs. */ get picked() { return !!on && kit.S.sel !== stood.sel && kit.S.sel.nodes.size + kit.S.sel.edges.size > 0; }, get def() { return def; }, get on() { return on; },
    start(name, args = {}, quiet = false) {
      next = null; const room = kit.S.room, schema = room === 'model', d = powerOf(name, room); if (!d) return kit.refuse('There is no such power'); if (!canUse(d, kit.S.room)) return kit.refuse(kit.S.room === 'model' ? 'That works on your graph' : 'That works on the data schema');
      if (schema && (kit.S.busy || kit.S.looking)) return kit.refuse('Still loading. Try again in a moment.'); const no = d.needs?.(kit); if (no) return kit.refuse(no); api.stop('other'); kit.before(); stood = { ...kit.space.goal(), framed: kit.space.framed, inside: kit.space.inside, sel: kit.S.sel, schema }; stood.pos = stood.pos.clone(); if (d.loose) { kit.space.loose = true; if (schema) kit.space.inside = 0; } where = room;
      const off = () => { on = null; if (schema) { def = d; putBack('room'); def = null; } else if (d.loose) kit.space.loose = false; }; try { on = d.start(kit, { ...args, stood }); } catch (e) { off(); throw e; } if (!on) { off(); return false; }
      if (schema) kit.app.setSel(null, 'restore'); // a selection puts the rest of the wall in the dark, and its card stands in front. Both come back at the end
      def = d; given = args; taken.clear(); moves.clear(); kit.S.power = d.name; kit.repaint(); kit.touch(); if (quiet) return true; kit.cue('arrive'); const how = d.how?.[kit.kind()] || d.how?.controller; if (how) kit.say({ text: `${how.replace(/\.$/, '')}. ${wayOut(kit.kind())}`, ms: 9000 }); return true;
    },
    stop(why = 'close') {
      next = null; if (!on || ending) return false; ending = true; try { kit.letGo(); } finally { ending = false; } /* what the hands still hold is not for the graph */ kit.unread(stood.sel); const was = on, d = def; on = def = null; kit.S.power = null; try { was.stop?.(why); } finally { if (stood.schema) { def = d; putBack(why); def = null; } else if (d.loose) { kit.space.loose = false; if (why === 'close' || why === 'other') kit.space.restore(stood); else if (why !== 'exit') kit.space.fit(why !== 'room'); } kit.repaint(); kit.touch(); kit.after(); } return true;
    },
    /** What comes next changes what the power stands on: it goes, and comes back on what is there then. */
    renew(why = 'changed') { if (!on || ending) return; const n = { name: def.name, args: { ...given, again: true }, room: where }; delete n.args.stood; api.stop(why); next = n; },
    frame(dt, now) {
      if (next && !on && kit.taken()) next = null;
      if (next && !on && !kit.S.busy && !kit.S.looking && !kit.ui.menuOpen() && !kit.ui.dialog()) { const n = next; next = null; if (kit.S.room === n.room && kit.S.G.nodes.length) api.start(n.name, n.args, true); }
      for (const s of kit.sources()) { if (s.kind === 'mouse') continue; const m = speeds.get(s.id) || { at: null, v: new THREE.Vector3() }; speeds.set(s.id, m); if (!s.tracked || !kit.palm(s, v)) { m.at = null; m.v.set(0, 0, 0); continue; } if (m.at) { const way = v.clone().sub(m.at).divideScalar(Math.max(dt, 0.004)); if (way.length() < JUMP) m.v.lerp(way, 0.5); else m.v.set(0, 0, 0); } (m.at ||= new THREE.Vector3()).copy(v); }
      on?.frame?.(dt, now);
    },
    /** It is about to come back, and the wearer wants it gone. */
    forget() { const was = !!next; next = null; return was; },
    /** How fast a hand moves, in metres per second. */
    speed: src => speeds.get(src)?.v || new THREE.Vector3(),
    /** A closed bare hand, whatever the headset makes of it. A hand that points with one finger is none. */
    fist: src => { const s = kit.source(src); return s?.kind === 'hand' && kit.shape(s) === 'fist' && fingertip(kit, s) < 0.1; },
    /** True: the graph is not to do anything with it. */
    intent(i) {
      if (!on) return false; if (i.type === 'press') taken.delete(i.src); if (on.intent?.(i)) { if (i.type === 'press') taken.set(i.src, !!i.own); else if (i.type === 'tap') { i.own ||= !!taken.get(i.src); taken.delete(i.src); } return true; }
      if (i.type === 'tap' && taken.has(i.src)) { i.own ||= taken.get(i.src); taken.delete(i.src); return true; } // the power had it when it went down
      if (taken.get(i.src) && (i.type === 'hold' || i.type === 'menu' && i.by === 'hold')) return true; // a hand that holds what the power drew opens no menu as well
      if (i.type !== 'drag' || !EDITS.has(i.verb)) return false; if (i.phase === 'start' && !taken.has(i.src) && !(i.kind === 'hand' && api.fist(i.src)) /* a fist that closes looks like a pinch */ && !(i.verb === 'node' && (on.positions?.() || stood.schema)) && !(i.verb === 'badge' && stood.schema)) moves.add(i.id); const may = moves.has(i.id); if (may && i.verb === 'node' && i.phase !== 'start' && on.positions?.()) i.phase = 'cancel'; /* the power moves the nodes from here on: none of that is to be kept */ if (i.phase !== 'move' && i.phase !== 'start') moves.delete(i.id); return !may;
    },
    positions: () => on?.positions?.() || null, paint: shown => on?.paint?.(shown), undo: () => !!on?.undo?.(), redo: () => !!on?.redo?.(), bar: () => on?.bar?.() || {}, hide: () => on?.hide || [], uses: id => !!on?.uses?.(id),
    changed(G, same = false) { if (on && !on.changed?.(G, same)) api.renew(); },
  };
  return api;
}
