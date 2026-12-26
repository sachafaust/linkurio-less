// help.js without a page: the words, the coach, the hints and the content of the Help panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const root = new URL('../../', import.meta.url), text = f => readFileSync(new URL(f, root), 'utf8');
registerHooks({ resolve: (name, ctx, next) => name === 'three' ? { url: new URL('static/vendor/three.module.js', root).href, shortCircuit: true } : next(name, ctx) }); // what the import map does in the page
const H = await import('../../static/vr/help.js'), { createInput, BINDINGS } = await import('../../static/vr/input.js'), { commandList } = await import('../../static/vr/menus.js');

/** The shortcuts of the 2D Help, read from app.js. */
const in2d = [...text('static/app.js').match(/function openHelp\(\)[\s\S]*?\n}/)[0].matchAll(/\$\{k\('([^']+)', '([^']+)'\)\}/g)].map(m => [m[1], m[2]]);

test('P-113: every 2D shortcut is there, in order, with a way for controllers and one for hands', () => {
  const rows = H.shortcutRows(); assert.equal(in2d.length, 21);
  assert.deepEqual(rows.map(r => [r.keys.join('+'), r.label]), in2d);
  for (const r of rows) { assert.ok(r.controller.length > 1 || /^[XY]$/.test(r.controller), r.label); assert.ok(r.hand.length > 1, r.label); assert.doesNotMatch(r.controller + r.hand, /[{}]|undefined/); assert.doesNotMatch(r.hand, /trigger|\bgrip\b|\bstick\b/i, r.label); }
});
test('P-113: the shortcuts agree with the input table, for both main hands', () => {
  for (const main of ['right', 'left']) {
    const input = createInput({ main }), row = l => H.shortcutRows(main).find(r => r.label === l), pairs = { undo: 'Undo', redo: 'Redo', close: 'Clear selection', commands: 'Command palette', 'select.toggle': 'Add/remove from selection', 'select.grow': 'Select direct neighbors' };
    for (const [cmd, label] of Object.entries(pairs)) assert.ok(row(label).controller.startsWith(input.shortcut(cmd, 'controller')), `${main} ${label}: ${row(label).controller}`);
    assert.ok(row('Lasso').controller.startsWith(input.shortcut('tool:lasso', 'controller'))); assert.ok(row('Edge lasso').controller.startsWith(input.shortcut('tool:edge-lasso', 'controller')));
    assert.ok(row('Expand node / toggle group').hand === input.shortcut('expand.default', 'hand'));
  }
});
test('P-113: the entries it sends people to exist', () => {
  const env = { G: { index: new Map(), nodes: [], curves: [] }, sel: { nodes: new Set(), edges: new Set() }, S: { queries: [], sources: [], source: { kind: 'neo4j' }, prefs: {}, view: {}, budget: {} }, shortcut: () => null, features: {}, history: null };
  const list = commandList(env).map(r => r.label); for (const l of ['Expand selection', 'Pin selection', 'Select all nodes', 'Copy', 'Paste']) assert.ok(list.includes(l), l);
  assert.match(text('static/vr/menus.js'), /'Keyboard shortcuts & help'/); assert.match(text('static/vr/menus.js'), /'Remove from visualization'/);
});

test('labels: the input map asks the real table', () => {
  const [tool, off] = H.inputMap('controller', 'right'), on = (m, c) => m.controls.find(x => x.control === c), has = (m, c, l) => on(m, c).does.some(d => d.label.toLowerCase().includes(l));
  assert.deepEqual([tool.hand, off.hand], ['right', 'left']); assert.deepEqual(tool.controls.map(c => c.name), ['Trigger', 'Grip', 'Stick', 'Stick click', 'A', 'B']); assert.deepEqual(off.controls.map(c => c.name).slice(4), ['X', 'Y']);
  assert.ok(has(tool, 'primary', 'menu') && has(tool, 'secondary', 'close') && has(off, 'primary', 'undo') && has(off, 'secondary', 'redo') && has(tool, 'stick', 'zoom') && has(off, 'stick', 'pan') && has(off, 'stickClick', 'minimap') && has(tool, 'grip', 'move the panel'));
  assert.match(on(tool, 'primary').held, /\+\u00a0select/); assert.match(on(tool, 'secondary').held, /\+\u00a0neighbors/); assert.equal(on(off, 'primary').held, null);
  const words = new Set(BINDINGS.map(b => b.label.toLowerCase())); for (const m of [tool, off]) for (const c of m.controls) for (const d of c.does) for (const part of d.label.toLowerCase().replace(/\u00a0/g, ' ').split(', ')) assert.ok(words.has(part) || words.has(d.label.toLowerCase()) || part === 'farther', part);
});
test('labels: a left-handed wearer gets the other letters', () => {
  const [tool, off] = H.inputMap('controller', 'left'); assert.equal(tool.hand, 'left'); assert.equal(tool.controls.find(c => c.control === 'primary').name, 'X'); assert.equal(tool.controls.find(c => c.control === 'primary').does[0].label, 'Menu'); assert.equal(off.controls.find(c => c.control === 'primary').name, 'A');
  assert.match(H.shortcutRows('left').find(r => r.label === 'Undo').controller, /^A/);
});
test('labels: bare hands get four lines at most', () => {
  const [hand, more] = H.inputMap('hand', 'right'); assert.equal(more, undefined); assert.deepEqual(hand.controls.map(c => c.name), ['Pinch', 'Double pinch', 'Pinch and hold', 'Other hand']);
  assert.deepEqual(hand.controls[1].does, [{ on: 'Node', label: 'Expand' }]);
});
test('labels: long ones break at a comma, short ones do not', () => {
  const fits = n => s => s.length <= n; assert.deepEqual(H.twoLines('Undo, hold for history', fits(40)), ['Undo, hold for history']); assert.deepEqual(H.twoLines('Undo, hold for history', fits(18)), ['Undo,', 'hold for history']); assert.deepEqual(H.twoLines('Carry the graph', fits(4)), ['Carry the graph']);
  assert.deepEqual(H.twoLines('Clear, drag to turn, hold for shortcuts', fits(18)), ['Clear, drag to turn,', 'hold for shortcuts']); assert.deepEqual(H.twoLines('Clear, drag to turn, push or pull, hold for shortcuts', fits(18)), ['Clear, drag to turn,', 'push or pull,', 'hold for shortcuts']);
});
test('the controller model is one mesh, mirrored, and small', () => {
  const r = H.controllerModel('right'), l = H.controllerModel('left'), tri = r.geometry.attributes.position.count / 3; assert.ok(tri < 2500, tri); r.geometry.computeBoundingBox(); l.geometry.computeBoundingBox();
  assert.ok(Math.abs(r.geometry.boundingBox.min.x + l.geometry.boundingBox.max.x) < 1e-6); assert.ok(H.controlSpot('stick', 'right')[0] > 0 && H.controlSpot('primary', 'right')[0] < 0 && H.controlSpot('stick', 'left')[0] < 0);
});

// ---------- the coach
const DONE = { select: { cmd: 'select.only', ok: true, count: 1 }, turn: { type: 'drag', verb: 'turn', phase: 'end', travel: 0.4 }, expand: { cmd: 'expand.default', ok: true }, badge: { cmd: 'expand.branch', ok: true, via: 'badge' }, menu: { menu: 'node' }, add: { cmd: 'select.toggle', ok: true, count: 2 }, lasso: { lasso: 14 }, undo: { cmd: 'undo', ok: true } };
test('coach: eight steps, each ends only with its own deed', () => {
  let ended = null; const c = H.createCoach({ onEnd: ok => { ended = ok; } }); assert.deepEqual(H.COACH_STEPS, ['select', 'turn', 'expand', 'badge', 'menu', 'add', 'lasso', 'undo']);
  H.COACH_STEPS.forEach((id, i) => {
    assert.equal(c.view().step, i + 1); for (const [other, x] of Object.entries(DONE)) if (other !== id) assert.equal(c.saw(x), null, `${other} ended ${id}`);
    assert.equal(c.view().id, id); assert.equal(c.saw(DONE[id]), id);
  });
  assert.equal(ended, true); assert.equal(c.view(), null); assert.equal(c.active, false);
});
test('coach: what was only tried does not count', () => {
  for (const x of [{ cmd: 'expand.default', ok: false }, { type: 'drag', verb: 'turn', phase: 'cancel', travel: 1 }, { type: 'drag', verb: 'turn', phase: 'end', travel: 0.05 }, { type: 'drag', verb: 'badge', phase: 'end', travel: 1 }, { cmd: 'select.toggle', ok: true, count: 1 }, { lasso: 0 }, { cmd: 'history.jump', args: { steps: 2 }, ok: true }, { cmd: 'group.toggle', ok: true }]) assert.equal(H.stepOf(x), null, JSON.stringify(x));
});
test('coach: it can be skipped, taken back, closed and repeated', () => {
  const ends = [], c = H.createCoach({ done: true, onEnd: ok => ends.push(ok) }); assert.equal(c.view(), null); c.run('start'); assert.equal(c.view().step, 1); assert.equal(c.view().buttons[0].disabled, true); c.run('skip'); c.saw(DONE.turn); assert.equal(c.view().praise, 'Done: Turn the graph'); assert.deepEqual(c.view().finished.slice(0, 3), [false, true, false]);
  c.run('back'); assert.equal(c.view().id, 'turn'); c.run('stop'); assert.deepEqual(ends, [false]); c.run('start'); for (let i = 0; i < 8; i++) c.run('skip'); assert.deepEqual(ends, [false, false]); assert.equal(c.active, false);
});
test('coach: the words match the live source and the main hand', () => {
  const c = H.createCoach(); for (const id of H.COACH_STEPS) {
    const pad = c.view({ kind: 'controller', main: 'right' }), left = c.view({ kind: 'controller', main: 'left' }), hand = c.view({ kind: 'hand', main: 'right' }); assert.equal(pad.id, id);
    assert.doesNotMatch(hand.text, /trigger|\b[ABXY]\b(?! node)|controller/, hand.text); assert.doesNotMatch(pad.text, /pinch/i); if (hand.call) assert.ok(['pinch', 'doublePinch', 'pinchHold', 'otherHand'].includes(hand.call.control));
    if (id === 'undo') { assert.match(pad.text, /X on the left/); assert.match(left.text, /A on the right/); assert.deepEqual(pad.call, { control: 'primary', hand: 'left' }); } if (id === 'add') { assert.match(pad.text, /Hold A/); assert.match(left.text, /Hold X/); } c.skip();
  }
});
test('hints: one for each command, after the third slow use', () => {
  const h = H.createHints({ input: createInput() }), use = (cmd, via = 'panel', kind = 'controller') => h.used({ cmd }, { via, kind, label: 'Undo' });
  assert.equal(use('undo'), null); assert.equal(use('undo', 'button'), null); assert.equal(use('undo'), null); assert.equal(use('undo'), 'Faster: X for Undo'); assert.equal(use('undo'), null); assert.deepEqual(h.seen(), ['undo']);
  for (let i = 0; i < 5; i++) { assert.equal(use('theme'), null); assert.equal(use('redo', 'menu', 'hand'), null); } assert.equal(H.createHints({ input: createInput(), seen: ['undo'] }).used({ cmd: 'undo' }, { via: 'menu', kind: 'controller' }), null);
});

test('P-113: the status table leaves secrets out', () => {
  const rows = H.statusRows({ ok: true, password: 'p1', auth_token: 't1', uri: 'bolt://neo:hunter2@db', note: 'Authorization: Bearer abcdefghijkl', nested: { client_secret: 'zzz' } }), all = JSON.stringify(rows);
  assert.deepEqual(rows.map(r => r.key), ['ok', 'uri', 'note', 'nested']); for (const s of ['p1', 't1', 'hunter2', 'abcdefghijkl', 'zzz']) assert.ok(!all.includes(s), s); assert.equal(H.statusRows(null)[0].value, 'Loading…'); assert.equal(H.statusRows(new Error('down'))[0].bad, true);
});
test('P-113: the redaction rule is the one of app.js', () => { const rule = s => [...s.matchAll(/\.replace\((\/.+?\/gi), '([^']+)'\)/g)].map(m => [m[1], m[2]]), a = rule(text('static/app.js').match(/function redactSecrets[\s\S]*?\n}/)[0]), b = rule(text('static/vr/help.js')); assert.equal(a.length, 6); assert.deepEqual(b, a); });
test('P-113: the panel has the text of 2D, both pictures, the main hand and the switches', () => {
  const c = H.helpContent({ kind: 'hand', prefs: { mainHand: 'left', sound: false, coached: true }, status: { ok: 1 } }); assert.ok(text('static/app.js').includes(H.ABOUT)); assert.equal(c.open, 'hand'); assert.equal(c.shortcuts.length, 21); assert.equal(c.mapOf('controller').length, 2); assert.equal(c.mapOf('hand').length, 1);
  assert.equal(c.hand.options.find(o => o.on).id, 'left'); assert.deepEqual(c.switches.map(s => [s.id, s.on]), [['mirror', false], ['single', false], ['sound', false], ['haptics', true], ['reduceMotion', false]]); assert.equal(c.actions[0].label, 'Repeat the lesson');
  const known = text('static/vr/store.js'); for (const s of c.switches) assert.match(known, new RegExp(`\\b${s.id}: `)); assert.equal(H.helpContent({ kind: 'mouse' }).open, 'controller');
});
test('the Hands page names no move that is off in Settings', () => { const names = prefs => H.helpContent({ prefs }).moves.map(q => q[0]); assert.ok(names({}).includes('Fetch') && names({}).includes('Your left wrist')); assert.ok(!names({ fetch: false }).includes('Fetch')); assert.ok(!names({ wrist: false }).some(n => /wrist/.test(n))); assert.ok(!names({ wheel: false }).includes('Quick wheel')); });
