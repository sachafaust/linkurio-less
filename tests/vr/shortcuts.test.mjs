// The shortcuts of the wheel and the wrist: every one has a command and an icon that exist, in both rooms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHORTCUTS, shortcut } from '../../static/vr/shortcuts.js';
import { PREF_LISTS } from '../../static/vr/store.js';
const read = f => readFileSync(new URL(`../../static/${f}`, import.meta.url), 'utf8'), icons = read('icons.js'), code = ['vr/main.js', 'vr/panels/datamodel.js', 'vr/panels/shot.js', 'vr/panels/powers.js'].map(read).join('\n');
const m = (room, more = {}) => ({ S: { room }, sel: { nodes: new Set() }, history: {}, data: {}, ...more });
test('each shortcut has an icon and a command that exist', () => { for (const name of Object.keys(SHORTCUTS)) for (const room of ['graph', 'model']) { const s = shortcut(name, m(room)); assert.ok(icons.includes(`"${s.icon}":`), s.icon); if (s.run) assert.ok(code.includes(`'${s.run.cmd}'`) || new RegExp(`\\b${s.run.cmd}[:(]`).test(code), s.run.cmd); else assert.ok(s.off, name); } });
test('the shortcuts one starts with are known', () => { for (const [made] of [PREF_LISTS.wheelKeys, PREF_LISTS.wristKeys]) for (const n of made) assert.ok(SHORTCUTS[n], n); });
test('one that cannot be used now says why', () => { assert.equal(shortcut('undo', m('graph')).off, 'Nothing to undo'); assert.equal(shortcut('undo', m('graph', { history: { canUndo: true } })).off, null); assert.match(shortcut('lasso', m('model')).off, /graph/); assert.match(shortcut('nothing', m('graph')).off, /Settings/); });
test('a power has steps of its own to undo', () => { const x = m('graph'); assert.equal(shortcut('undo', { ...x, S: { ...x.S, power: 'blade' } }).off, null); assert.equal(shortcut('redo', { ...x, S: { ...x.S, power: 'blade' } }).off, null); });
