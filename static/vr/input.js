// Hands, controllers and the mouse, turned into intents. It knows no graph and no panel: main.js says what each ray
// hits, this file says what the wearer meant. BINDINGS is the one table: it dispatches, and describe() and
// shortcut() read their words from it. No timers and no browser objects: everything happens in update().

export const TUNE = {
  nodeConeDeg: { controller: 1.5, hand: 2.5, mouse: 0.6 }, linkConeDeg: { controller: 0.9, hand: 1.5, mouse: 0.45 }, badgeConeDeg: 1.25,
  hoverMs: 80, dwellMs: 400, doubleMs: 650, latchMs: { controller: 0, hand: 100, mouse: 0 },
  dragNodeDeg: { controller: 2, hand: 4, mouse: 0.5 }, dragEmptyDeg: { controller: 4, hand: 6, mouse: 0.5 }, dragLoopDeg: { controller: 1.2, hand: 2.5, mouse: 0.5 }, dragPanelDeg: { controller: 3, hand: 6, mouse: 0.5 }, dragSlideDeg: { controller: 1, hand: 2.5, mouse: 0.5 }, // a handle goes along at once: a tap there sets it too, so nothing can go wrong
  pinchSettleMs: 100, dragM: { controller: 0.02, hand: 0.03, mouse: Infinity }, rowPullM: 0.06,
  peekOn: 0.10, peekOff: 0.05, peekLockDeg: 1,
  faceTapMs: 500, historyMs: 400, commandsMs: 500, historyStepM: 0.04, historySlackM: 0.005,
  holdMs: 600, holdShowMs: 250, holdM: 0.015, holdDeg: 2, menuRunDeg: 3, wheelM: 0.8, wheelDeadDeg: 4, // the quick wheel stands that far along the ray, and this much in its middle is no slice
  lostMs: 300, locateAgainMs: 3000, repeatMs: 400, repeatEveryMs: 90,
  stickDead: 0.15, stickClickMax: 0.3, turnDegS: 72, panMS: 0.6, zoomRate: 1.1, push: 2.5,
  bothMs: 300, gripOn: 0.6, gripM: 0.01, gripDeg: 2.5,          // a hand that pulls the trigger squeezes a little too: a grip counts when it is firm and the hand moves
  nearInM: 0.06, nearOutM: 0.09, pokeInM: 0.007, pokeOutM: 0.010, pokeScrollM: 0.015, pokeReachM: 0.6,
  palmDeg: 45, microAfterMs: 300, microTurnDeg: 30, zoomStep: 1.35,
};

// ---------- the table ------------------------------------------------------------------
// c = what is true at that moment, see context(). `act: null` means: known, and it does nothing here.
const thing = c => c.on === 'node' || c.on === 'frame' || c.on === 'badge';
const space = c => c.on === 'link' || c.on === 'empty';
const graph = c => c.on !== 'panel' && !c.blocked;
const loop = c => c.tool === 'lasso' || c.tool === 'edge-lasso';
const row = (on, act, label, when, more = {}) => ({ on, act, label, when, ...more }); // more: kind, role, stroke, cmd, keys

export const BINDINGS = [
  // Trigger or pinch, moved
  row('drag', null, '', c => !graph(c) && c.on !== 'panel'),
  row('drag', 'node', 'drag to pull it out', c => c.wall && c.loose && (c.tool === 'point' || c.tool === 'add') && !c.near && !c.add), // selected, or out already. Any other is part of the wall
  row('drag', 'turn', 'drag to turn, push or pull', c => c.wall && (c.tool === 'point' || c.tool === 'add') && !c.near && (!c.add || c.pinchAdd) && (thing(c) || space(c))),
  row('drag', null, '', c => c.pinchAdd && graph(c) && c.on !== 'handle'),
  row('drag', 'stroke', 'paint', c => graph(c) && c.tool === 'brush', { stroke: 'brush' }),
  row('drag', 'stroke', 'draw a loop', c => graph(c) && c.tool === 'lasso', { stroke: 'node' }),
  row('drag', 'stroke', 'draw a loop', c => graph(c) && c.tool === 'edge-lasso', { stroke: 'edge' }),
  row('drag', 'stroke', 'drag for a link lasso', c => (space(c) || c.wall && thing(c)) && c.near, { stroke: 'edge', kind: 'controller', cmd: ['tool:edge-lasso'], keys: 'Hold {tool2} + drag' }),
  row('drag', 'stroke', 'drag for a lasso', c => (space(c) || c.wall && thing(c)) && c.add, { stroke: 'node', kind: 'controller', cmd: ['tool:lasso'], keys: 'Hold {tool1} + drag' }),
  row('drag', null, '', c => thing(c) && (c.add || c.near)),
  row('drag', 'badge', 'pull for categories', c => c.on === 'badge'),
  row('drag', 'node', 'drag to move', thing),
  row('drag', 'turn', 'drag to turn', space),
  row('drag', 'carry', 'drag to carry the graph', c => c.on === 'handle'),
  row('drag', 'scroll', 'drag to scroll', c => c.on === 'panel' && c.drag === 'scroll'),
  row('drag', 'slide', 'drag to set', c => c.on === 'panel' && c.drag === 'slide' && !c.off),
  row('drag', 'panel', 'drag to move', c => c.on === 'panel' && c.drag === 'move'),
  row('drag', 'row', 'pull out', c => c.on === 'panel' && c.drag === 'row'),
  // Trigger or pinch, let go where it began
  row('tap', 'tap', '+ neighbors', c => graph(c) && c.near, { cmd: ['select.grow'], kind: 'controller', keys: 'Hold {tool2} + tap' }),
  row('tap', 'tap', '+ select', c => graph(c) && c.add && !c.pinchAdd, { cmd: ['select.toggle'], kind: 'controller', keys: 'Hold {tool1} + tap' }),
  row('tap', 'tap', '+ select', c => graph(c) && c.add, { cmd: ['select.toggle'], kind: 'hand', keys: 'Other hand holds a pinch + pinch' }),
  row('tap', 'tap', '+ select', c => graph(c) && c.on !== 'empty' && c.tool === 'add'),
  row('tap', 'tap', 'Pick up', c => c.on === 'thing' && graph(c)),
  row('tap', 'tap', 'Select', c => graph(c) && c.on !== 'empty' && c.on !== 'handle' && !loop(c) && c.tool !== 'brush'),
  row('tap', 'tap', 'Clear', c => graph(c) && c.on === 'empty' && c.selection > 0 && c.tool === 'point'),
  row('tap', 'tap', '', c => graph(c)),
  row('tap', 'tap', 'Press', c => c.on === 'panel'),
  row('double', 'tap', 'Open', c => graph(c) && c.on !== 'link' && c.node === 'group', { cmd: ['group.toggle'], keys: '{double}' }),
  row('double', 'tap', 'Load more', c => graph(c) && c.on !== 'link' && c.node === 'hub', { cmd: ['hub.load'], keys: '{double}' }),
  row('double', 'tap', 'Expand', c => graph(c) && !c.add && !c.near && (thing(c) || c.on === 'empty'), { cmd: ['expand.default'], keys: '{double}' }),
  // Held still
  row('hold', null, '', c => !graph(c) || c.add || c.near || loop(c) || c.tool === 'brush' || c.on === 'badge'),
  row('hold', 'menu', 'Menu', c => thing(c) || c.on === 'link', { kind: 'hand' }),
  row('hold', 'menu', 'Menu', c => thing(c) || c.on === 'link', { kind: 'controller', role: 'off' }),
  row('hold', 'menu', 'Put away', c => c.on === 'thing', { kind: 'hand' }), // something of app.things in main.js
  // The quick wheel, for either hand. Not for the mouse, which rests with the button down before it turns the graph
  row('hold', 'wheel', 'hold for shortcuts', c => c.on === 'empty' && c.wheel && c.tool === 'point' && !c.typing && !c.dialog, { kind: 'controller' }),
  row('hold', 'wheel', 'Shortcuts', c => c.on === 'empty' && c.wheel && c.tool === 'point' && !c.typing && !c.dialog, { kind: 'hand' }),
  // Grip
  row('grip', 'panel', 'Move the panel', c => c.on === 'panel', { kind: 'controller' }),
  row('grip', 'carry', 'Pick up', c => c.on === 'thing'),
  row('grip', 'carry', 'Push, pull or turn', c => c.wall && graph(c) && !c.stroke && !c.badge),
  row('grip', 'carry', 'Carry the graph', c => graph(c) && !c.stroke && !c.badge),
  // Face buttons
  row('primary.tap', 'pin-flip', 'Pin on release', c => c.moving && !c.wall, { kind: 'controller', role: 'tool' }),
  row('primary.tap', 'menu', 'Put away', c => c.on === 'thing' && graph(c) && !c.editing, { kind: 'controller', role: 'tool' }),
  row('primary.tap', 'menu', 'Menu', c => !c.editing && (c.on === 'panel' || graph(c)), { kind: 'controller', role: 'tool' }),
  row('primary.held', 'add', '+ select', () => true, { kind: 'controller', role: 'tool' }),
  row('primary.tap', 'undo', 'Undo', c => !c.blocked && !c.editing, { kind: 'controller', role: 'off', cmd: ['undo'], keys: '{off1}' }),
  row('primary.hold', 'history', 'hold for history', c => !c.blocked && !c.editing, { kind: 'controller', role: 'off', cmd: ['history.jump'], keys: 'Hold {off1}' }),
  row('secondary.tap', 'close', 'Close', () => true, { kind: 'controller', role: 'tool', cmd: ['close'], keys: '{tool2}' }),
  row('secondary.held', 'near', '+ neighbors', () => true, { kind: 'controller', role: 'tool' }),
  row('secondary.tap', 'redo', 'Redo', c => !c.blocked && !c.editing && (!c.power || c.again), { kind: 'controller', role: 'off', cmd: ['redo'], keys: '{off2}' }),
  row('secondary.tap', 'close', 'Exit', c => c.power, { kind: 'controller', role: 'off' }), // a power ends by either hand, unless there is a step of its own to make again
  row('secondary.hold', 'commands', 'hold to find a category', c => c.room === 'model' && !c.dialog && !c.editing, { kind: 'controller', role: 'off' }),
  row('secondary.hold', 'commands', 'hold for commands', c => !c.dialog && !c.editing, { kind: 'controller', role: 'off', cmd: ['commands'], keys: 'Hold {off2}' }),
  // Sticks. The larger axis picks the row and keeps it until the stick is centred.
  row('stick.y', 'radius', 'Brush size', c => c.stroke === 'brush'), row('stick.x', null, '', c => c.stroke === 'brush'),
  row('stick.x', 'amount', 'Amount', c => c.badge), row('stick.y', null, '', c => c.badge),
  row('stick.y', null, '', c => c.stroke), row('stick.x', null, '', c => c.stroke),
  row('stick.y', 'depth', 'Nearer, farther', c => c.own === 'node' || c.own === 'carry'), row('stick.x', null, '', c => c.own === 'node' || c.own === 'carry'),
  row('stick.y', 'scroll', 'Scroll', c => c.on === 'panel'), row('stick.x', 'columns', 'columns', c => c.on === 'panel'),
  row('stick.y', null, '', c => c.blocked), row('stick.x', null, '', c => c.blocked),
  row('stick.y', 'radius', 'Brush size', c => c.tool === 'brush', { role: 'off' }),
  row('stick.y', 'zoom', 'Nearer, farther', c => c.wall, { role: 'tool' }), row('stick.x', 'turn', 'turn the wall', c => c.wall, { role: 'tool' }),
  row('stick.y', 'pan', 'Up, down', c => c.wall, { role: 'off' }), row('stick.x', 'pan', 'turn the wall', c => c.wall, { role: 'off' }),
  row('stick.y', 'zoom', 'Zoom', () => true, { role: 'tool', kind: 'controller', cmd: ['zoom'], keys: 'Stick up / down' }), row('stick.x', 'turn', 'turn', () => true, { role: 'tool' }),
  row('stick.y', 'pan', 'Pan', () => true, { role: 'off' }), row('stick.x', 'pan', 'Pan', () => true, { role: 'off' }),
  row('stick.click', 'locate', 'Locate', c => !c.blocked && !c.editing, { kind: 'controller', role: 'tool', cmd: ['locate'], keys: 'Stick click' }),
  row('stick.click', 'home', 'Straighten the wall', c => c.wall && !c.blocked && !c.editing, { kind: 'controller', role: 'off' }),
  row('stick.click', 'minimap', 'Minimap', c => c.room !== 'model' && !c.blocked && !c.editing, { kind: 'controller', role: 'off', cmd: ['minimap'], keys: '{offHand} stick click' }),
  // Microgestures of a hand, by gamepad button. Off until the headset probe passes.
  row('micro.9', 'menu', 'Menu', c => c.on === 'panel' || graph(c), { kind: 'hand', role: 'tool' }),
  row('micro.9', 'commands', 'Commands', c => !c.dialog, { kind: 'hand', role: 'off', cmd: ['commands'], keys: '{offHand} thumb tap' }),
  row('micro.5', 'turn', 'Turn', c => !c.blocked, { kind: 'hand', role: 'tool', by: t => -t.microTurnDeg * RAD }), row('micro.6', 'turn', 'Turn', c => !c.blocked, { kind: 'hand', role: 'tool', by: t => t.microTurnDeg * RAD }),
  row('micro.7', 'scroll', 'Scroll', c => c.on === 'panel', { kind: 'hand', role: 'tool', by: () => -1 }), row('micro.8', 'scroll', 'Scroll', c => c.on === 'panel', { kind: 'hand', role: 'tool', by: () => 1 }),
  row('micro.7', 'zoom', 'Zoom', c => !c.blocked, { kind: 'hand', role: 'tool', by: t => t.zoomStep }), row('micro.8', 'zoom', 'Zoom', c => !c.blocked, { kind: 'hand', role: 'tool', by: t => 1 / t.zoomStep }),
  row('micro.5', 'walk', 'Back', c => !c.blocked, { kind: 'hand', role: 'off', by: () => -1 }), row('micro.6', 'walk', 'Forward', c => !c.blocked, { kind: 'hand', role: 'off', by: () => 1 }),
  // For labels only: what the free hand can add to a held pinch
  row('other', 'add', 'Other hand pinches: + select', c => !c.blocked, { kind: 'hand' }),
];

// ---------- small vector helpers -------------------------------------------------------
const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const angle = (a, b) => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; return Math.atan2(len(c), dot(a, b)); };
const rightOf = ([x, y, z, w]) => { const v = [1 - 2 * (y * y + z * z), 0, 2 * (x * z - w * y)], l = len(v); return l > 1e-6 ? [v[0] / l, 0, v[2] / l] : [1, 0, 0]; }; // level, whatever the head tilt
const EMPTY = Object.freeze({ on: 'empty', key: 'empty', id: null, ids: Object.freeze([]), kind: null, panel: null, control: null, drag: 'none', off: false, dist: 0, point: Object.freeze([0, 0, 0]) });
const CTX = { typing: false, dialog: false, menu: false, tool: 'point', wall: false, room: 'graph', peel: false, selection: 0, path: false, busy: false, ready: true, blocked: null, wheel: true, power: false, again: false };
const isTouch = profile => /(oculus|meta-quest)-touch/i.test(profile || '');
const EDITS = new Set(['node', 'stroke', 'badge', 'slide', 'row', 'panel']), GRAPH_EDITS = new Set(['node', 'stroke', 'badge']), VIEWS = new Set(['turn', 'carry', 'both']);

export function createInput({ tune = {}, main = 'right', probe = {} } = {}) {
  const T = { ...TUNE };
  for (const [k, v] of Object.entries(tune)) T[k] = v && typeof v === 'object' ? { ...TUNE[k], ...v } : v;
  let mainHand = main, single = false, micro = !!probe.micro, now = 0, ctx = CTX, head = { p: [0, 1.6, 0], q: [0, 0, 0, 1] };
  let out = [], queue = [], blurred = false, asked = false, nextId = 1, pinFlip = false, lastLocate = -Infinity, history = null;
  let shown = { add: false, near: false }, shownBy = null;
  const srcs = new Map(), lastKind = {}, gestures = new Set(); // srcs: 'left' | 'right' | 'mouse' -> state

  // ---------- who is who ---------------------------------------------------------------
  const here = s => !s.gone;
  const role = s => {
    if (s.kind === 'mouse') return 'tool';
    if (single && here(s) && [...srcs.values()].filter(o => o.kind !== 'mouse' && here(o)).length === 1) return 'tool';
    return s.hand === mainHand ? 'tool' : 'off';
  };
  const touch = s => s.kind === 'controller' && isTouch(s.profile);
  const heldBy = name => [...srcs.values()].find(s => here(s) && role(s) === 'tool' && s[name].down && !s[name].stale);
  /** The other hand holds a pinch on empty space: the hands' Ctrl key. */
  const pinchAdd = s => s.kind === 'hand' && [...srcs.values()].some(o => o !== s && holdsEmpty(o));
  const holdsEmpty = o => o.kind === 'hand' && here(o) && o.lostAt === null && !!o.press && o.press.up === null && !o.press.outside && o.press.hit.on === 'empty' && (!o.press.g || o.press.g.verb === 'turn');
  const modsOf = s => { const pinch = pinchAdd(s); return { add: !!heldBy('primary') || pinch, near: !!heldBy('secondary'), pinch }; };
  const effective = hit => !hit || (ctx.blocked === 'graph' && hit.on !== 'panel') ? EMPTY : hit;

  function context(s, hit, mods = modsOf(s)) {
    const g = [...gestures], own = g.find(x => x.srcs.includes(s));
    return { on: hit.on, node: hit.kind, loose: !!hit.loose, room: ctx.room, drag: hit.drag, off: hit.off, add: mods.add, near: mods.near, pinchAdd: !!mods.pinch, tool: ctx.tool || 'point', wall: !!ctx.wall, blocked: ctx.blocked === 'graph', dialog: !!ctx.dialog, typing: !!ctx.typing, wheel: !!ctx.wheel, power: !!ctx.power, again: !!ctx.again, selection: ctx.selection || 0,
      own: own?.verb || null, moving: g.some(x => x.verb === 'node'), stroke: g.find(x => x.verb === 'stroke')?.stroke || null, badge: g.some(x => x.verb === 'badge'), editing: !!history || g.some(x => EDITS.has(x.verb)) };
  }
  const fits = (r, s, on) => r.on === on && (!r.kind || r.kind === s.kind) && (!r.role || r.role === role(s));
  const resolve = (s, on, c) => BINDINGS.find(r => fits(r, s, on) && r.when(c)) || null;
  const acts = (s, on, c) => { const r = resolve(s, on, c); return r?.act ? r : null; };

  // ---------- giving out intents -------------------------------------------------------
  const emit = (s, type, more = {}, mods = modsOf(s)) => { out.push({ type, t: now, src: s.id, hand: s.hand, kind: s.kind, role: role(s), mods: { add: mods.add, near: mods.near }, ...more }); };
  const reachOf = s => s.near2 || [0, 1, 2].map(i => s.ray.o[i] + s.ray.d[i] * 0.35);
  const spot = s => s.near2 || s.ray.o; // what "moved by 2 cm" is measured on
  function emitDrag(g, phase, why) {
    const [s, o] = g.srcs; g.travel = Math.max(g.travel, angle(g.from.d, s.ray.d));
    emit(s, 'drag', { id: g.id, verb: g.verb, phase, hit: g.hit, ray: s.ray, from: g.from, via: g.via, reach: reachOf(s), travel: g.travel, ...(why && { why }), ...(o && { other: { src: o.id, ray: o.ray, reach: reachOf(o) } }), ...(g.verb === 'stroke' && { stroke: g.stroke, add: g.add }) }, g.mods);
  }
  function begin(verb, by, list, { hit, via = 'ray', from = list[0].ray, mods = modsOf(list[0]), ...more }) {
    if (verb === 'stroke' || verb === 'badge') for (const g of [...gestures]) if (VIEWS.has(g.verb)) stop(g, 'cancel', 'second'); // the graph stands still while a loop is drawn on it
    closeWheels('second', list); const g = { id: nextId++, t0: now, verb, by, srcs: list, hit, via, from, mods, travel: 0, ...more }; gestures.add(g);
    for (const s of list) { if (by === 'press') s.press.g = g; else if (by === 'grip') s.gripG = g; else s.poke.g = g; }
    if (verb === 'node') pinFlip = false;
    emitDrag(g, 'start'); return g;
  }
  function stop(g, phase, why) {
    if (!gestures.delete(g)) return;
    for (const s of g.srcs) { if (s.press?.g === g) s.press = null; if (s.gripG === g) s.gripG = null; if (s.poke.g === g) s.poke.g = null; }
    emitDrag(g, phase, why); if (g.verb === 'node') pinFlip = false;
  }
  function dropHold(s) { const p = s.press; if (p?.hold === 'fill') emit(s, 'hold', { hit: p.hit, phase: 'stop', k: 0 }, p.mods); if (p) p.hold = 'off'; }
  // ---------- the quick wheel: a press on nothing that was held still. Where the ray points then is its middle ----------
  /** How far the ray has gone from the middle, in degrees to the right and up as the wearer sees its end move. A hand that moves without turning counts too: it is measured where the wheel stands. */
  function wheelAt(p, ray) {
    const { o, d, at, f } = p.wheel, l = Math.hypot(f[0], f[2]), R = l > 0.05 ? [-f[2] / l, 0, f[0] / l] : rightOf(head.q), U = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]];
    const tip = [0, 1, 2].map(i => ray.o[i] + ray.d[i] * T.wheelM), move = sub(tip, at), x = dot(move, R), y = dot(move, U), side = Math.hypot(x, y), a = angle(d, sub(tip, o)) / RAD; return side < 1e-6 ? { dx: 0, dy: 0 } : { dx: a * x / side, dy: a * y / side };
  }
  function endWheel(s, phase, at = { dx: 0, dy: 0 }, why) { const p = s.press; if (!p?.wheel) return false; p.wheel = null; emit(s, 'wheel', { phase, hit: p.hit, ...at, ...(why && { why }) }, p.mods); return true; }
  /** The other hand does something, so the wheel goes. The press that opened it stays and counts as a held pinch, as it would without a wheel. */
  function closeWheels(why, but = []) { let any = false; for (const s of srcs.values()) if (s.press?.wheel) { any = true; if (!but.includes(s)) s.press.spent = true; endWheel(s, 'cancel', undefined, why); } return any; }
  /** Ends a press without a result. */
  function dropPress(s, why) { if (!s.press) return; endWheel(s, 'cancel', undefined, why); dropHold(s); if (s.press.g) stop(s.press.g, 'cancel', why); s.press = null; }
  function dropHistory() { if (!history) return; const h = history; history = null; emit(h.s, 'history', { phase: 'cancel', steps: 0 }); }
  function dropStick(s) { if (s.stick?.verb) { emit(s, 'stick', { verb: s.stick.verb, x: 0, y: 0, hit: s.stick.hit, phase: 'end' }); s.stick.verb = null; } }
  function dropAll(why) {
    for (const s of srcs.values()) { dropPress(s, why); if (s.gripG) stop(s.gripG, 'cancel', why); if (s.poke.g) stop(s.poke.g, 'cancel', why); s.poke.slid = true; dropStick(s); if (s.peek) { s.peek = false; emit(s, 'peek', { hit: s.hover, on: false }); } }
    dropHistory();
  }
  const forget = s => { dropPress(s, 'lost'); if (s.gripG) stop(s.gripG, 'cancel', 'lost'); if (s.poke.g) stop(s.poke.g, 'cancel', 'lost'); if (history?.s === s) dropHistory(); };

  // ---------- sources coming and going -------------------------------------------------
  const key = q => q.kind === 'mouse' ? 'mouse' : q.hand;
  const button = () => ({ down: false, at: 0, used: false, stale: false, fired: false, during: false });
  function fresh(q) {
    return { id: q.id, hand: q.hand, kind: q.kind, profile: q.profile, sample: q, ray: q.ray || { o: [0, 0, 0], d: [0, 0, -1] }, near2: null, hit: EMPTY, via: 'ray', hist: [], nearOn: false, lostAt: null, gone: false,
      hover: EMPTY, hoverAt: now, told: 0, press: null, squeezed: false, squeeze: null, gripG: null, poke: { armed: false, down: false, g: null }, peek: false, stick: null, click: true, micro: null, pinchAt: -Infinity, lastTap: null,
      primary: { ...button(), stale: true }, secondary: { ...button(), stale: true } };
  }
  function register(samples) {
    const seen = new Set();
    for (const q of samples) {
      const k = key(q); let s = srcs.get(k); seen.add(k);
      if (s && s.kind !== q.kind) { forgetFor(s, 'swap'); srcs.delete(k); s = null; }
      if (!s) { s = fresh(q); srcs.set(k, s); emit(s, 'source', { event: lastKind[k] && lastKind[k] !== q.kind ? 'swap' : 'on' }); lastKind[k] = q.kind; }
      const back = s.gone; s.id = q.id; s.profile = q.profile; s.sample = q; s.gone = false;
      if (!q.tracked) { lose(s); continue; }
      if (s.lostAt !== null) { if (now - s.lostAt >= T.lostMs) forget(s); s.returned = back; emit(s, 'source', { event: 'back' }); if (s.press && !s.press.g) s.press.t0 += now - s.lostAt; if (s.press?.up === null) s.press.apart = false; s.lostAt = null; s.hist = []; s.nearOn = false; }
      s.ray = q.ray; s.near2 = q.kind === 'hand' ? q.joints?.pinch || null : null;
      const reach = q.kind === 'hand' && q.near && ctx.blocked !== 'graph' && !(ctx.menu && q.hit?.on === 'panel') ? q.near.dist : Infinity;
      s.nearOn = reach <= (s.nearOn ? T.nearOutM : T.nearInM);
      s.via = s.nearOn ? 'near' : 'ray'; s.hit = s.nearOn ? q.near : effective(q.hit);
      s.hist.push({ t: now, hit: s.hit, via: s.via, ray: s.ray }); while (s.hist.length > 2 && s.hist[1].t < now - 400) s.hist.shift();
    }
    for (const [k, s] of srcs) if (!seen.has(k)) { // a hand that leaves the cameras is often taken away and given back
      s.gone = true; lose(s); if (now - s.lostAt >= T.lostMs) { forget(s); dropStick(s); if (s.hover.key !== 'empty') { s.hover = EMPTY; emit(s, 'hover', { hit: EMPTY }); } srcs.delete(k); emit(s, 'source', { event: 'off' }); }
    }
  }
  function forgetFor(s, why) { dropPress(s, why); if (s.gripG) stop(s.gripG, 'cancel', why); if (s.poke.g) stop(s.poke.g, 'cancel', why); if (history?.s === s) dropHistory(); dropStick(s); }
  function lose(s) { if (s.lostAt === null) { s.lostAt = now; s.hit = EMPTY; s.hist = []; emit(s, 'source', { event: 'lost' }); } if (s.press) s.press.apart = true; }

  // ---------- presses ------------------------------------------------------------------
  function latched(s, t) { // a closing pinch drags the ray, so a hand uses what it pointed at a little earlier
    const wait = T.latchMs[s.kind] || 0; let e = s.hist[0]; if (!wait) return s.hist[s.hist.length - 1]; for (const h of s.hist) if (h.t <= t - wait) e = h; return e;
  }
  const palmToHead = s => { const j = s.sample.joints; return s.kind === 'hand' && !!j?.palm && angle(j.palm, sub(head.p, j.pinch)) <= T.palmDeg * RAD; }; // Meta keeps that pinch for itself
  const editingBy = (s, set) => [...gestures].some(g => set.has(g.verb) && !g.srcs.includes(s));

  function onStart(s, t) {
    if (s.press?.up != null && t - s.press.up < T.lostMs) { s.press.up = null; s.press.whole = false; s.press.apart = false; return; } // the same pinch, cut in two by the cameras
    dropPress(s, 'lost');
    if (s.gripG && s.kind !== 'hand' && s.hit.panel !== 'exit') { if (s.hit.panel !== 'wrist') { emit(s, 'gripped', { hit: s.hit }); return; } stop(s.gripG, 'cancel', 'second'); } /* a press on the wrist counts also while this hand still holds its grip: it may be the way out */ if (s.squeeze) s.squeeze.wait = true; // the trigger goes first: the light squeeze that came with it starts nothing
    if (s.lostAt !== null || palmToHead(s) || s.poke.down || history) return;
    closeWheels('second', [s]);
    if (!asked && s.kind !== 'mouse') { asked = true; emit(s, 'ask-hand'); }
    for (const o of srcs.values()) { if (o !== s) dropHold(o); if (o.primary.down && (o === s || role(o) === 'tool')) o.primary.used = true; if (o.secondary.down && (o === s || role(o) === 'tool')) o.secondary.used = true; }
    if (s.peek) { s.peek = false; emit(s, 'peek', { hit: s.hover, on: false }); }
    const e = latched(s, t), hit = effective(e.hit); s.pinchAt = t;
    if (ctx.blocked === 'graph' && hit.on !== 'panel') return;
    const mods = modsOf(s), p = s.press = { t0: t, hit, via: e.via, ray0: s.ray, at0: spot(s), mods, up: null, whole: false, apart: false, g: null, hold: 'off', open: null, wheel: null, n: 0, last: 0, spent: false, k: 0,
      outside: !!ctx.menu && hit.on !== 'panel', quiet: hit.on !== 'panel' && editingBy(s, GRAPH_EDITS) };
    emit(s, 'press', { hit }, mods); if (p.outside) return;
    const other = s.kind === 'hand' && [...srcs.values()].find(o => o !== s && holdsEmpty(o));
    if (other && hit.on !== 'panel') {
      const q = other.press; if (q.g) { stop(q.g, 'cancel', 'second'); other.press = q; q.g = null; }
      if (hit.on === 'empty') { p.mods = { add: false, near: mods.near }; other.press.spent = true; begin('both', 'press', [other, s], { hit: other.press.hit, mods: p.mods }); return; }
      other.press.spent = true;
      if (hit.on === 'handle') { p.mods = { add: false, near: mods.near }; other.press = null; }
    }
    if (!p.quiet && acts(s, 'hold', context(s, hit, p.mods))) p.hold = 'wait';
    const r = resolve(s, 'drag', context(s, hit, p.mods)); if (r?.stroke === 'brush' && !p.quiet) startDrag(s, r); // paint starts at the first touch
  }
  function startDrag(s, r) {
    const p = s.press, verb = r.act; dropHold(s);
    const o = ctx.wall && verb === 'turn' && [...srcs.values()].find(x => x !== s && x.lostAt === null && x.press && x.press.up === null && !x.press.outside && x.press.hit.on !== 'panel' && (!x.press.g || x.press.g.verb === 'turn'));
    if (o) { // two hands on the wall, whatever each of them met there
      const q = o.press; if (q.g) { stop(q.g, 'cancel', 'second'); o.press = q; q.g = null; } dropHold(o); q.spent = true; begin('both', 'press', [o, s], { hit: q.hit, mods: { add: false, near: false } }); return;
    }
    const refused = GRAPH_EDITS.has(verb) ? editingBy(s, GRAPH_EDITS) : VIEWS.has(verb) && ([...gestures].some(g => g.verb === 'stroke' || g.verb === 'badge') || verb === 'turn' && [...gestures].some(g => g.verb === 'turn' || g.verb === 'both' || ctx.wall && g.verb === 'carry'));
    if (refused) { s.press = null; return; }
    begin(verb, 'press', [s], { hit: p.hit, via: p.via, from: p.ray0, mods: p.mods, ...(verb === 'stroke' && { stroke: r.stroke, add: (ctx.tool === 'lasso' || ctx.tool === 'edge-lasso') && (p.mods.add || p.mods.near) }) });
  }
  function tap(s, hit, via, mods, more) {
    const plain = !mods.add && !mods.near && !more?.single, twice = plain && s.lastTap?.key === hit.key && now - s.lastTap.t < T.doubleMs;
    s.lastTap = twice || !plain ? null : { key: hit.key, t: now }; const { single: _, ...rest } = more || {};
    emit(s, 'tap', { hit, count: twice ? 2 : 1, via, ...rest }, mods);
  }
  function onEnd(s, t, clean) {
    const p = s.press; s.pinchAt = t; if (!p) return;
    if (!clean || s.lostAt !== null) { p.up = t; p.whole = false; p.apart = s.lostAt !== null; return; } // cut off: wait for it to come back
    if (p.g) {
      const g = p.g, o = ctx.wall && g.verb === 'both' && g.srcs.find(x => x !== s), q = o?.press; stop(g, 'end');
      if (o && q && o.lostAt === null && q.up === null) { o.press = q; begin('turn', 'press', [o], { hit: q.hit, mods: { add: false, near: false } }); } return; // the other hand keeps the wall
    }
    if (p.open) {
      const e = latched(s, t), h = e.hit; s.press = null;
      if (h.on === 'panel' && /^menu/.test(h.panel || '') && h.control && !h.off && angle(p.open.d, e.ray.d) >= T.menuRunDeg * RAD) emit(s, 'menu-run', { hit: h }, p.mods);
      return;
    }
    if (p.wheel) { // opening the fingers drags the ray, so a hand let go where it pointed a little earlier, unless it was still on its way out, or is back in the middle
      const far = a => Math.hypot(a.dx, a.dy) >= T.wheelDeadDeg, last = wheelAt(p, s.ray), was = wheelAt(p, latched(s, t)?.ray || s.ray); endWheel(s, 'end', far(last) && far(was) ? was : last); s.press = null; return;
    }
    dropHold(s); s.press = null; if (p.spent || p.quiet) return;
    if (p.hit.on === 'empty' && [...srcs.values()].some(o => o.press && o.press.hit.on !== 'panel' && o.press.hit.on !== 'empty')) return; // the other hand is busy with something: this must not clear the selection
    if (p.hit.on !== 'panel' && ctx.blocked === 'graph') return;
    if (p.hit.on === 'panel' && s.kind !== 'hand' && s.hit.key !== p.hit.key) return; // slid off the button before letting go
    tap(s, p.hit, p.via, p.mods, { ...(p.outside && { single: true }), ...(p.n && { repeated: p.n }) });
  }
  const isDown = s => { const b = s.sample.buttons?.[0]; return b ? !!b.pressed : null; };
  const showMs = () => Math.min(T.holdShowMs, T.holdMs * 0.42); // a short hold shows its ring sooner
  function pollPress(s) {
    const p = s.press; if (!p) return;
    if (s.returned && p.up === null && isDown(s) === false) p.up = now; // it was let go while nobody could see it
    if (p.up !== null) {
      if (s.lostAt !== null || isDown(s) === false) p.apart = true;
      if (s.lostAt === null && p.apart && isDown(s)) { p.up = null; p.apart = false; p.polled = true; } // came back pressed, without an event
      else { if (now - p.up >= T.lostMs) dropPress(s, 'lost'); return; }
    }
    if (s.lostAt !== null) { if (now - s.lostAt >= T.lostMs) dropPress(s, 'lost'); return; }
    if (p.polled && isDown(s) === false) return onEnd(s, now, true);
    if (p.g) { if (p.g.srcs[0] === s && p.g.srcs.every(o => o.lostAt === null && o.press?.up == null) && p.g.since !== now) emitDrag(p.g, 'move'); return; }
    if (p.wheel) { emit(s, 'wheel', { phase: 'move', hit: p.hit, ...wheelAt(p, s.ray) }, p.mods); return; }
    if (p.open || p.outside) return;
    if (s.kind === 'hand' && now - p.t0 < T.pinchSettleMs) p.at0 = spot(s); // the fingers still close after the pinch counts, and the point between them moves
    const k = s.kind, turn = p.via === 'near' ? 0 : angle(p.ray0.d, s.ray.d) / RAD, move = sub(spot(s), p.at0), dist = len(move), age = now - p.t0;
    if (p.hold === 'wait' || p.hold === 'fill') {
      if (turn >= T.holdDeg || dist >= T.holdM) dropHold(s);
      else if (age >= T.holdMs) {
        p.hold = 'done'; emit(s, 'hold', { hit: p.hit, phase: 'open', k: 1 }, p.mods);
        if (p.hit.on === 'empty') { const o = [...s.ray.o], d = [...s.ray.d], at = o.map((v, i) => v + d[i] * T.wheelM), f = sub(at, head.p), l = len(f) || 1; p.wheel = { o, d, at, f: f.map(v => v / l) }; emit(s, 'wheel', { phase: 'open', hit: p.hit, at, dx: 0, dy: 0 }, p.mods); return; }
        p.open = s.ray; emit(s, 'menu', { hit: p.hit, by: 'hold' }, p.mods); return;
      } else if (age >= showMs()) { p.hold = 'fill'; p.k = (age - showMs()) / (T.holdMs - showMs()); emit(s, 'hold', { hit: p.hit, phase: 'fill', k: p.k }, p.mods); }
    }
    if (p.spent) return;
    const r = acts(s, 'drag', context(s, p.hit, p.mods));
    if (r) {
      const deg = r.act === 'slide' ? T.dragSlideDeg : p.hit.on === 'panel' ? T.dragPanelDeg : r.act === 'stroke' ? T.dragLoopDeg : p.hit.on === 'empty' || p.hit.on === 'link' ? T.dragEmptyDeg : T.dragNodeDeg, limit = T.dragM[k];
      if (r.act === 'row') { // toward the wearer pulls the row out, along the panel scrolls
        const to = sub(head.p, p.at0), pull = dot(move, to) / (len(to) || 1), along = Math.sqrt(Math.max(0, dist * dist - pull * pull));
        if (pull >= T.rowPullM || p.hit.out && (turn > deg[k] || dist > limit)) return startDrag(s, r); if (turn > deg[k] || along > limit) return startDrag(s, { act: 'scroll' });
      } else if (turn > deg[k] || dist > limit) return startDrag(s, r);
    }
    if (p.hit.on === 'panel' && age >= T.repeatMs && now - p.last >= T.repeatEveryMs && !p.hit.off && (k === 'hand' || s.hit.key === p.hit.key)) { p.last = now; emit(s, 'repeat', { hit: p.hit, n: ++p.n }, p.mods); }
  }

  // ---------- grip ---------------------------------------------------------------------
  function startGrip(s, hit = s.hit) { // what it took hold of when it closed, not what the ray has reached since
    if (s.lostAt !== null || history) return; const r = acts(s, 'grip', context(s, hit)); if (!r) return;
    const other = (r.act === 'carry' || r.act === 'panel') && [...srcs.values()].find(o => o !== s && o.lostAt === null && (o.gripG?.verb === 'carry' || o.gripG?.verb === 'panel' && now - o.gripG.t0 < T.bothMs)); // with the graph in one hand, the other takes hold of it too, whatever its ray meets; and two hands that close at once mean the graph
    if (ctx.wall && r.act === 'carry') for (const g of [...gestures]) if (g.verb === 'turn') stop(g, 'cancel', 'second'); // one of the two moves it, or it would go twice as fast
    if (other) { stop(other.gripG, 'cancel', 'second'); begin('both', 'grip', [other, s], { hit }); } else if (r.act !== 'carry' || !editingBothBusy()) begin(r.act, 'grip', [s], { hit });
  }
  const editingBothBusy = () => [...gestures].some(g => g.verb === 'both');
  function onSqueeze(s, on) {
    if (s.kind === 'hand') return;
    if (on) { s.squeeze = { at: gripAt(s), d: s.ray.d, hit: s.hit, wait: !!s.press }; return; } s.squeeze = null; s.squeezed = false;
    const g = s.gripG; if (!g) return; const rest = g.srcs.find(o => o !== s); stop(g, s.lostAt === null ? 'end' : 'cancel', s.lostAt === null ? undefined : 'lost');
    if (rest?.squeezed) startGrip(rest);
  }
  function pollSqueeze(s) {
    const q = s.squeeze; if (!q || q.over || s.squeezed || s.lostAt !== null) return; if (s.press) { q.wait = true; return; } if (q.wait) { q.wait = false; q.at = gripAt(s); q.d = s.ray.d; q.hit = s.hit; return; }
    if ((s.sample.buttons?.[1]?.value || 1) < T.gripOn) { q.at = gripAt(s); q.d = s.ray.d; q.hit = s.hit; return; }
    const joins = [...srcs.values()].some(o => o !== s && o.gripG?.verb === 'carry' && o.lostAt === null); // the other hand has the graph: this one may hold still, as the point it turns about
    if (!joins && len(sub(gripAt(s), q.at)) < T.gripM && angle(q.d, s.ray.d) < T.gripDeg * RAD) return; s.squeezed = true; startGrip(s, q.hit);
  }
  function pollGrip(s) {
    const g = s.gripG; if (!g || g.srcs[0] !== s && g.srcs[0].lostAt === null && s.lostAt === null) return;
    const lost = g.srcs.filter(o => o.lostAt !== null); if (lost.some(o => now - o.lostAt >= T.lostMs)) return stop(g, 'cancel', 'lost');
    if (!lost.length) emitDrag(g, 'move');
  }

  // ---------- poke ---------------------------------------------------------------------
  function pollPoke(s) {
    if (s.kind !== 'hand') return; const k = s.poke, q = s.sample.poke;
    if (s.lostAt !== null) { if (now - s.lostAt >= T.lostMs) { if (k.g) stop(k.g, 'cancel', 'lost'); s.poke = { armed: false, down: false, g: null }; } return; }
    if (!q || q.hit.on !== 'panel') { if (k.g) stop(k.g, 'end'); s.poke = { armed: false, down: false, g: null }; return; }
    if (!k.down) {
      if (q.depth > 0 && q.depth < T.pokeInM && k.armed && q.side >= T.pokeScrollM) { k.down = true; k.slid = true; k.hit = q.hit; if (q.hit.drag === 'scroll' || q.hit.drag === 'row') { dropPress(s, 'second'); begin('scroll', 'poke', [s], { hit: q.hit, via: 'poke' }); } }
      else if (q.depth < T.pokeInM) k.armed = true;
      else if (k.armed) { Object.assign(k, { down: true, slid: false, hit: q.hit, at: now, n: 0, last: 0 }); dropPress(s, 'second'); const mods = modsOf(s); emit(s, 'press', { hit: q.hit }, mods); tap(s, q.hit, 'poke', mods); }
    } else if (q.depth <= T.pokeInM - T.pokeOutM) { if (k.g) stop(k.g, 'end'); s.poke = { armed: true, down: false, g: null }; }
    else if (k.g) emitDrag(k.g, 'move');
    else if (!k.slid && !k.hit.off && q.hit.key === k.hit.key && now - k.at >= T.repeatMs && now - k.last >= T.repeatEveryMs) { k.last = now; emit(s, 'repeat', { hit: k.hit, n: ++k.n }); }
  }

  // ---------- face buttons -------------------------------------------------------------
  const FACE = [['primary', 4], ['secondary', 5]];
  const pressed = (s, i) => here(s) && touch(s) && !!s.sample.buttons?.[i]?.pressed;
  function faceDown(s) {
    for (const [name, i] of FACE) { const b = s[name]; if (b.down || !pressed(s, i)) continue; if (b.stale) continue; // held since before we listened
      const shut = [...srcs.values()].filter(o => o.press?.wheel); shut.forEach(o => dropPress(o, 'close')); // any of these buttons puts the wheel away, and does nothing else then
      s[name] = { ...button(), down: true, at: now, used: shut.length > 0 || name === 'primary' && !!s.press && !s.press.g, during: [...gestures].some(g => g.verb === 'node') };
      if (ctx.power && name === 'secondary' && !shut.length && resolve(s, 'secondary.tap', context(s, s.hit))?.act === 'close') { s[name].fired = true; act(s, 'close'); } } // the way out of a power does not wait for the button to come up
  }
  function pollFace(s) {
    for (const [name, i] of FACE) {
      const b = s[name], on = pressed(s, i); if (b.stale) { if (!on) s[name] = button(); continue; } if (!b.down) continue;
      const age = now - b.at, off = role(s) === 'off', c = context(s, s.hit), x = off && name === 'primary';
      if (!on) {
        s[name] = button(); if (history?.s === s && name === 'primary') { const h = history; if (s.lostAt !== null || !h.steps) dropHistory(); else { history = null; emit(s, 'history', { phase: 'end', steps: h.steps }); } continue; }
        if (b.used || b.fired || s.gone || age >= (x ? T.historyMs : T.faceTapMs)) continue;
        const r = acts(s, name + '.tap', c); if (r) act(s, r.act, b, c); continue;
      }
      if (b.used || b.fired || !off) continue;
      if (x && age >= T.historyMs) { b.fired = true; if (s.lostAt === null && acts(s, 'primary.hold', c)) { history = { s, from: gripAt(s), right: rightOf(head.q), steps: 0 }; emit(s, 'history', { phase: 'start', steps: 0 }); } }
      if (!x && age >= T.commandsMs) { b.fired = true; if (acts(s, 'secondary.hold', c)) emit(s, 'commands'); }
    }
    if (history?.s === s) {
      if (s.lostAt !== null) { if (now - s.lostAt >= T.lostMs) dropHistory(); return; }
      const d = dot(sub(gripAt(s), history.from), history.right), n = Math.trunc(d / T.historyStepM + Math.sign(d) * 1e-6) + 0; // + 0: no minus zero
      const back = Math.abs(n) < Math.abs(history.steps) && Math.abs(d) > Math.abs(history.steps) * T.historyStepM - T.historySlackM && Math.sign(d) === Math.sign(history.steps); // no flicker at an edge
      if (n !== history.steps && !back) { history.steps = n; emit(s, 'history', { phase: 'move', steps: n }); }
    }
  }
  const gripAt = s => s.sample.grip?.p || s.ray.o;
  function act(s, name, b, c) {
    if (name === 'close') {
      if (ctx.power) { dropAll('close'); return emit(s, 'close', { hit: s.hit }); } // whatever the hands hold, one press ends it
      const edits = [...gestures].filter(g => EDITS.has(g.verb)), waiting = [...srcs.values()].filter(o => o.press && !o.press.g && !o.press.open && !o.press.spent);
      if (edits.length || waiting.length || history) { edits.forEach(g => stop(g, 'cancel', 'close')); waiting.forEach(o => dropPress(o, 'close')); dropHistory(); return; } // one step at a time
      return emit(s, 'close', { hit: s.hit });
    }
    if (name === 'pin-flip') { if (b.during) { pinFlip = !pinFlip; emit(s, 'pin-flip', { on: pinFlip }); } return; }
    if (name === 'menu') { if (!b.during && s.lostAt === null) emit(s, 'menu', { hit: s.hit, by: 'button' }); return; }
    if (!c.editing) emit(s, name);
  }

  // ---------- stick --------------------------------------------------------------------
  const past = v => Math.abs(v || 0) <= T.stickDead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - T.stickDead) / (1 - T.stickDead));
  function pollStick(s) {
    if (!touch(s) || s.gone) { if (s.stick) { dropStick(s); s.stick = null; } return; }
    const [, , ax = 0, ay = 0] = s.sample.axes || [], x = past(ax), y = past(ay), o = s.stick, give = (q, phase) => emit(s, 'stick', { verb: q.verb, x: q.verb === 'pan' || q.axis === 'x' ? x : 0, y: q.verb === 'pan' || q.axis === 'y' ? y : 0, hit: q.hit, phase });
    const on = !!s.sample.buttons?.[3]?.pressed;
    if (on && !s.click && Math.abs(ax) <= T.stickClickMax && Math.abs(ay) <= T.stickClickMax) {
      const r = acts(s, 'stick.click', context(s, s.hit));
      if (r?.act === 'locate') { const again = now - lastLocate <= T.locateAgainMs; lastLocate = again ? -Infinity : now; emit(s, 'locate', { again }); } else if (r) emit(s, r.act);
    }
    s.click = on;
    if (!x && !y) { if (o) { dropStick(s); s.stick = null; } return; }
    if (!o) { const axis = Math.abs(y) >= Math.abs(x) ? 'y' : 'x', r = acts(s, 'stick.' + axis, context(s, s.hit)); s.stick = { verb: r?.act || null, hit: s.hit, axis }; if (r) give(s.stick, 'start'); return; }
    if (!o.verb) return; const c = context(s, o.hit);
    const over = (c.stroke || c.badge) && ['zoom', 'turn', 'pan'].includes(o.verb) || o.verb === 'depth' && c.own !== 'node' && c.own !== 'carry' || o.verb === 'amount' && !c.badge || o.verb === 'radius' && c.stroke !== 'brush' && c.tool !== 'brush' || c.blocked && ['zoom', 'turn', 'pan'].includes(o.verb);
    if (over) dropStick(s); else give(o, 'move');
  }

  // ---------- microgestures, hover, peek -----------------------------------------------
  function pollMicro(s) {
    if (s.kind !== 'hand') return; const b = s.sample.buttons || [], was = s.micro; s.micro = [5, 6, 7, 8, 9].map(i => !!b[i]?.pressed);
    if (!micro || !was || s.lostAt !== null || s.press || s.poke.down || now - s.pinchAt < T.microAfterMs || palmToHead(s)) return;
    s.micro.forEach((on, k) => {
      if (!on || was[k]) return; const r = acts(s, 'micro.' + (k + 5), context(s, s.hit)); if (!r) return;
      if (r.act === 'menu') emit(s, 'menu', { hit: s.hit, by: 'micro' }); else if (r.act === 'commands') emit(s, 'commands'); else emit(s, 'step', { verb: r.act, by: r.by(T) });
    });
  }
  function pollHover(s) {
    if (s.lostAt !== null) { if (now - s.lostAt >= T.lostMs && s.hover.key !== 'empty') { setHover(s, EMPTY); } return; }
    if (s.press && !s.press.open || s.gripG || s.poke.g) return;
    if (s.hit.key !== s.hover.key) setHover(s, s.hit); else s.hover = s.hit;
    if (s.hover.on === 'empty') return; const age = now - s.hoverAt;
    if (s.told < 1 && age >= T.hoverMs) { s.told = 1; emit(s, 'settle', { hit: s.hover }); }
    if (s.told < 2 && age >= T.dwellMs) { s.told = 2; emit(s, 'dwell', { hit: s.hover }); }
  }
  function setHover(s, hit) { if (s.peek) { s.peek = false; emit(s, 'peek', { hit: s.hover, on: false }); } s.hover = hit; s.hoverAt = now; s.told = 0; emit(s, 'hover', { hit }); }
  function pollPeek(s) {
    if (s.kind !== 'controller') return; const v = s.sample.buttons?.[0]?.value || 0;
    if (s.peek ? v <= T.peekOff || s.lostAt !== null : false) { s.peek = false; emit(s, 'peek', { hit: s.hover, on: false }); }
    else if (!s.peek && v >= T.peekOn && !s.sample.buttons[0].pressed && !s.press && !s.squeezed && s.lostAt === null && s.hover.on !== 'empty') { s.peek = true; emit(s, 'peek', { hit: s.hover, on: true }); }
  }
  function flags() { const hand = [...srcs.values()].find(holdsEmpty); return { add: !!heldBy('primary') || !!hand, near: !!heldBy('secondary'), by: heldBy('primary') || heldBy('secondary') || hand || null }; }

  // ---------- events and frames --------------------------------------------------------
  function rest() { for (const s of srcs.values()) { s.hist = []; s.primary = { ...button(), stale: true }; s.secondary = { ...button(), stale: true }; s.squeezed = false; s.squeeze = null; s.click = true; s.micro = null; s.lastTap = null; s.poke = { armed: false, down: false, g: null }; if (s.stick) s.stick.verb = null; } }
  function onEvent(ev, samples) {
    if (ev.type === 'visibility') {
      const off = ev.state !== 'visible'; if (off === blurred) return;
      if (off) { dropAll('blur'); for (const s of srcs.values()) if (s.hover.key !== 'empty') setHover(s, EMPTY); rest(); blurred = true; } else { blurred = false; register(samples); }
      return;
    }
    if (blurred) return;
    if (ev.type === 'reset') { dropAll('replaced'); for (const s of srcs.values()) { s.lastTap = null; if (s.lostAt === null) s.hist = s.hist.slice(-1); } return; }
    const s = [...srcs.values()].find(o => o.id === ev.source && here(o)) || [...srcs.values()].find(o => o.id === ev.source); if (!s) return;
    if (ev.type === 'selectstart') onStart(s, ev.t);
    else if (ev.type === 'select') { if (s.press) s.press.whole = true; }
    else if (ev.type === 'selectend') onEnd(s, ev.t, !!s.press?.whole);
    else if (ev.type === 'squeezestart') onSqueeze(s, true); else if (ev.type === 'squeezeend') onSqueeze(s, false);
  }
  function modifiers() { const f = flags(); if (f.add !== shown.add || f.near !== shown.near) { shownBy = f.by || shownBy; shown = { add: f.add, near: f.near }; if (shownBy) emit(shownBy, 'modifier', shown, shown); } }
  const take = () => { const list = out; out = []; return list; };

  return {
    push(ev) { queue.push(ev); },
    update(frame) {
      now = frame.t; ctx = { ...CTX, ...frame.ctx }; head = frame.head || head; const events = queue; queue = [];
      if (!blurred) { register(frame.sources); for (const s of srcs.values()) faceDown(s); }
      const before = nextId; for (const ev of events) onEvent(ev, frame.sources);
      if (blurred) { modifiers(); return take(); }
      for (const g of gestures) g.since = g.id >= before ? now : null; // a gesture that began in this frame has nothing to add yet
      for (const s of [...srcs.values()]) { pollPress(s); pollPoke(s); }
      for (const s of srcs.values()) pollSqueeze(s); for (const s of srcs.values()) if (s.gripG?.since !== now) pollGrip(s);
      for (const s of srcs.values()) { pollFace(s); s.returned = false; }
      for (const s of srcs.values()) { pollStick(s); pollMicro(s); pollHover(s); pollPeek(s); }
      modifiers(); return take();
    },
    aimFor(sourceId) {
      const s = [...srcs.values()].find(o => o.id === sourceId && here(o)), k = s?.kind || 'controller', at = s?.press ? s.press.hit : s?.hover;
      return { node: T.nodeConeDeg[k] * RAD, link: T.linkConeDeg[k] * RAD, badge: T.badgeConeDeg * RAD, stickyKey: at && at.on !== 'empty' ? at.key : null, peek: !!s?.peek };
    },
    cancel(why) { dropAll(why); modifiers(); return take(); },
    /** Ends everything that is held, for good: a grip or a pinch that is still closed starts nothing until it was opened. */
    release(why) { for (const s of srcs.values()) if (s.squeeze) { s.squeeze.over = true; s.squeezed = false; } dropAll(why); modifiers(); return take(); },
    setMain(hand) { if (hand === mainHand) return; mainHand = hand; stale(); },
    setSingle(on) { if (single === !!on) return; single = !!on; stale(); },
    setMicro(on) { micro = !!on; },
    /** How long a press is held still for a menu or the wheel. */ setHold(ms) { T.holdMs = ms; },
    modes() {
      const f = flags(), h = [...srcs.values()].find(s => s.press && (s.press.hold === 'wait' || s.press.hold === 'fill')), g = [...gestures].find(x => EDITS.has(x.verb)) || [...gestures][0];
      return { add: f.add, near: f.near, hold: h ? { key: h.press.hit.key, k: h.press.hold === 'fill' ? h.press.k : 0 } : null, gesture: g?.verb || null, pinFlip };
    },
    describe(c, sourceId) {
      const s = [...srcs.values()].find(o => o.id === sourceId); if (!s) return []; const was = ctx; ctx = { ...CTX, ...c };
      const hit = effective(s.press ? s.press.hit : s.hover), at = context(s, hit, s.press ? s.press.mods : modsOf(s)), tags = [];
      const tag = (control, ons, held) => {
        const rows = ons.map(on => resolve(s, on, at)).filter(r => r?.act && r.label), any = rows.length ? rows : ons.map(on => BINDINGS.find(r => fits(r, s, on) && r.act && r.label)).filter(Boolean); if (!any.length) return;
        const words = [...new Set(any.map(r => r.label))].join(', '); tags.push({ control, label: words[0].toUpperCase() + words.slice(1), held: !!held, off: !rows.length || (hit.off && ons.includes('tap')) });
      };
      const plain = !at.add && !at.near, b = i => !!s.sample.buttons?.[i]?.pressed;
      if (s.kind === 'hand') { tag('pinch', plain ? ['tap', 'drag'] : ['tap'], s.press); tag('doublePinch', ['double']); tag('pinchHold', ['hold'], s.press?.hold === 'fill' || s.press?.open || s.press?.wheel); tag('otherHand', ['other'], pinchAdd(s)); }
      else {
        tag('trigger', plain ? ['tap', 'drag', ...(resolve(s, 'hold', at)?.act === 'wheel' ? ['hold'] : [])] : ['tap'], s.press); tag('grip', ['grip'], s.squeezed || s.squeeze);
        if (touch(s)) { tag('stick', ['stick.y', 'stick.x'], s.stick); tag('stickClick', ['stick.click'], b(3)); for (const [name] of FACE) { const d = s[name].down; tag(name, d && role(s) === 'tool' && !at.moving ? [name + '.held'] : [name + '.tap', name + '.hold'], d); } }
      }
      ctx = was; return tags;
    },
    shortcut(command, kind) {
      const right = mainHand === 'right', words = { tool1: right ? 'A' : 'X', tool2: right ? 'B' : 'Y', off1: right ? 'X' : 'A', off2: right ? 'Y' : 'B', offHand: right ? 'Left' : 'Right', double: { controller: 'Double tap', hand: 'Double pinch', mouse: 'Double-click' }[kind] };
      const r = BINDINGS.find(x => x.cmd?.includes(command) && (!x.kind || x.kind === kind) && (micro || !x.on.startsWith('micro.')) && !(single && x.role === 'off'));
      return r ? r.keys.replace(/\{(\w+)\}/g, (_, w) => words[w]) : null;
    },
  };
  function stale() { for (const s of srcs.values()) for (const [name] of FACE) if (s[name].down) s[name] = { ...button(), stale: true }; }
}
