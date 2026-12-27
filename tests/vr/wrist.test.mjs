// The rules of static/vr/wrist.js: when the display on the wrist opens and holds still, what is a flick, and the pockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arc, createFlick, createPockets, createWatch, ease, faces, factsOf, TOOL, WATCH } from '../../static/vr/wrist.js';
import { createStore } from '../../static/vr/store.js';
import { actsOf, countOf, faceOf, pickOf, placeName, display, card, kit } from '../../static/vr/panels/wrist.js';
import { dry } from '../../static/vr/panels/_kit.js';

const R = Math.PI / 180, unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, len = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const EYE = [0, 1.6, 0], AHEAD = [0, 0, -1];
/** Turns v by yaw about y, pitch about x and roll about z, in degrees: roll first, as a wrist does. */
const turn = ([x, y, z], yaw = 0, pitch = 0, roll = 0) => { const s = a => Math.sin(a * R), c = a => Math.cos(a * R); [x, y] = [x * c(roll) - y * s(roll), x * s(roll) + y * c(roll)]; [y, z] = [y * c(pitch) - z * s(pitch), y * s(pitch) + z * c(pitch)]; return [x * c(yaw) + z * s(yaw), y, -x * s(yaw) + z * c(yaw)]; };
/** A left controller. Pitch turns up, yaw turns to the left, roll turns the buttons to the left. */
const pad = (yaw, pitch, roll, at = [-0.12, 1.25, -0.35], look) => ({ hand: 'left', at, eye: EYE, look: look || unit(at.map((v, i) => v - EYE[i])), along: turn([0, 0, -1], yaw, pitch, roll), back: turn([-1, 0, 0], yaw, pitch, roll), face: turn([0, 1, 0], yaw, pitch, roll) });
const bare = (yaw, pitch, roll, at, look) => { const p = pad(yaw, pitch, roll, at, look); return { ...p, back: p.face, face: null }; };
const other = o => { const m = v => v && [-v[0], v[1], v[2]]; return { ...o, hand: 'right', at: m(o.at), look: m(o.look), along: m(o.along), back: m(o.back), face: m(o.face) }; };
const LOOKED = pad(-85, 5, -30), LOOKED_HAND = bare(-80, 5, -30);
const drive = () => { const w = createWatch(); let t = 0; return { w, get t() { return t; }, go(o, ms, more = {}) { for (let k = 0; k < ms / 14; k++) w.update({ seen: true, half: 0.1, t: t += 14, dt: 0.014, ...o, ...more }); return { ...w.state, at: [...w.state.at] }; } }; };

test('the wrist opens when one looks at the back of the hand or at the buttons, on both sides', () => {
  for (const o of [LOOKED, LOOKED_HAND, bare(-75, 15, -45), pad(-85, 0, -60), pad(-85, 5, -100), pad(-60, 10, -50)]) for (const p of [o, other(o)]) { const d = drive(); assert.equal(d.go(p, 150).on, false); assert.equal(d.go(p, 120).on, true, JSON.stringify(p)); }
});

test('normal poses never open it: pointing at the graph, at a panel, at the floor, resting, pinching', () => {
  const poses = { ahead: pad(0, 0, 0), 'a little up': pad(0, 25, 0), 'at the floor': pad(0, -35, 0), 'across at a panel on the right': pad(-28, 5, 0), 'to the left': pad(40, 0, 0), 'rolled in the hand': pad(-5, 5, -30), 'rolled the other way': pad(0, 5, 35), 'thumb up': pad(-10, 0, 60),
    'hand points': bare(0, 5, 0), 'hand points across': bare(-28, 5, -20), 'hand flat ahead': bare(-15, 0, 0), 'fingers up, the palm away, as for a pinch': bare(0, 80, 0), 'pinch, turned in': bare(-25, 60, -15), 'palm to the face': bare(-80, 5, 180), 'hands down': pad(0, -60, 0, [-0.25, 0.85, -0.1]) };
  for (const [name, o] of Object.entries(poses)) for (const p of [o, other(o)]) for (const look of [p.look, AHEAD]) assert.equal(drive().go({ ...p, look }, 2000).on, false, `${name}, ${p.hand}`);
});

test('not too near, not too far, not low, and not when one looks elsewhere', () => {
  for (const at of [[-0.05, 1.5, -0.15], [-0.3, 1.3, -0.9], [-0.1, 0.9, -0.2]]) { const o = pad(-85, 5, -15, at); assert.equal(drive().go({ ...o, along: LOOKED.along, back: unit(EYE.map((v, i) => v - at[i])) }, 1000).on, false, at.join()); }
  assert.equal(drive().go({ ...LOOKED, look: [1, 0, 0] }, 1000).on, false);
  assert.equal(drive().go(LOOKED, 1000, { busy: true }).on, false); assert.equal(drive().go(LOOKED, 1000, { block: true }).on, false); assert.equal(drive().go(LOOKED, 1000, { seen: false }).on, false);
});

test('it follows softly, then holds still, and does not move when the arm drops', () => {
  const d = drive(); assert.equal(d.go(LOOKED, 230).on, true); const near = { ...LOOKED, at: [-0.1, 1.27, -0.36] }, a = d.go(near, 28).at, b = d.go(near, 700); assert.ok(b.held && len(a, b.at) < 0.06); assert.ok(b.at[1] > near.at[1] + 0.05, 'above the wrist'); assert.ok(len(b.at, EYE) >= WATCH.least - 1e-6);
  const down = pad(0, -60, 0, [-0.25, 0.85, -0.1], LOOKED.look), c = d.go(down, 1000); assert.ok(c.on && len(b.at, c.at) === 0, 'it stays where it opened'); assert.equal(d.go(down, 400).on, false, 'and goes when nobody uses it');
  const e = drive(); e.go(LOOKED, 230); assert.equal(e.go({ ...LOOKED, at: [-0.05, 1.25, -0.35] }, 14, { close: true }).held, true, 'the other hand holds it still');
  const f = drive(); f.go(LOOKED, 700); assert.equal(f.go(down, 5000, { used: true }).on, true, 'while it is pointed at it stays'); assert.equal(f.go({ ...down, look: [1, 0, 0] }, 600, { used: true }).on, false, 'looking away ends it');
  assert.equal(f.go(LOOKED, 100).on, false); assert.equal(f.go(LOOKED, 200).on, true);
});

test('what took its place ends it, and it does not come back until the wrist was turned again', () => {
  const d = drive(); d.go(LOOKED, 500); assert.equal(d.go(LOOKED, 14, { block: true }).on, false); assert.equal(d.go(LOOKED, 1500).on, false); d.go(pad(0, 0, 0), 100); assert.equal(d.go(LOOKED, 300).on, true);
});

test('a node in the other hand opens it in any pose, in view, at once', () => {
  const low = pad(0, 0, 0, [-0.35, 0.9, -0.25], AHEAD), s = drive().go(low, 28, { ask: true }); assert.ok(s.on); const dir = unit(s.at.map((v, i) => v - EYE[i])); assert.ok(Math.acos(dir[2] * -1) / R <= WATCH.inViewDeg + 0.5, 'it is in view');
  assert.equal(drive().go(low, 500, { ask: true, seen: false }).on, false);
});

// ---------- flicks: a hand 45 cm in front of the chest, sampled at 72 Hz with the noise of tracking
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
/** pose(ms) = { el, az in degrees, p }. Says when and how it was a flick. */
function motion(kind, ms, pose, { noise = 1, step = 13.9, seed = 7 } = {}) {
  const f = createFlick(kind), r = rand(seed); for (let t = 0; t <= ms; t += step) { const { el = 0, az = 0, p = [0.2, 1.3, -0.4] } = pose(t), e = (el + r() * 0.5 * noise) * R, a = (az + r() * 0.5 * noise) * R, got = f.add({ t, d: [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)], p: p.map(v => v + r() * 0.003 * noise), eye: EYE }); if (got) return got; } return null;
}
const s = (t, from, ms) => { const k = Math.min(1, Math.max(0, (t - from) / ms)); return k * k * (3 - 2 * k); };

test('a flick with a controller: a quick turn upwards, or a jerk to the wearer', () => {
  for (let seed = 1; seed < 40; seed++) {
    assert.equal(motion('controller', 900, t => ({ el: -10 + 38 * s(t, 400, 190) }), { seed }), 'up'); assert.equal(motion('controller', 900, t => ({ el: 5 + 50 * s(t, 300, 220), az: 12 * s(t, 300, 220) }), { seed }), 'up');
    assert.equal(motion('controller', 900, t => ({ p: [0.2, 1.3 - 0.03 * s(t, 400, 150), -0.55 + 0.24 * s(t, 400, 190)] }), { seed }), 'pull');
  }
});

test('a flick with a bare hand: a short pull', () => {
  for (let seed = 1; seed < 40; seed++) for (const ms of [140, 200, 260]) assert.equal(motion('hand', 900, t => ({ p: [0.2, 1.3, -0.45 + 0.1 * s(t, 400, ms)] }), { seed, noise: 1.4 }), 'pull', `${ms} ms, ${seed}`);
});

test('a normal drag is never a flick', () => {
  const calm = {
    'slow to the side': t => ({ az: 60 * s(t, 200, 1500) }), 'quick to the side': t => ({ az: 70 * s(t, 200, 250), el: 12 * s(t, 200, 250) }), 'slowly up': t => ({ el: -20 + 60 * s(t, 200, 1100) }), 'quite quickly up': t => ({ el: -10 + 40 * s(t, 200, 600) }), 'quickly down': t => ({ el: 30 - 60 * s(t, 200, 220) }),
    'the arm to the side': t => ({ p: [0.2 - 0.4 * s(t, 200, 400), 1.3, -0.4], az: -30 * s(t, 200, 400) }), 'the arm up': t => ({ p: [0.2, 1.1 + 0.3 * s(t, 200, 500), -0.4], el: 15 * s(t, 200, 500) }), 'slowly to the wearer': t => ({ p: [0.2, 1.3, -0.6 + 0.35 * s(t, 200, 1600)] }), 'pushed away': t => ({ p: [0.2, 1.3, -0.35 - 0.3 * s(t, 200, 250)] }),
    'trembling': t => ({ el: 3 * Math.sin(t / 25), az: 3 * Math.cos(t / 31), p: [0.2 + 0.006 * Math.sin(t / 20), 1.3, -0.4 + 0.008 * Math.sin(t / 24)] }), 'held still, the stick pulls the node': () => ({}),
  };
  for (const [name, pose] of Object.entries(calm)) for (const kind of ['controller', 'hand']) for (let seed = 1; seed < 25; seed++) assert.equal(motion(kind, 2400, pose, { seed, noise: 1.5 }), null, `${name}, ${kind}`);
});

test('a jump of the tracking and a gap in it are no flick', () => {
  for (const kind of ['controller', 'hand']) { assert.equal(motion(kind, 1200, t => ({ el: t > 500 ? 40 : 0, p: t > 500 ? [0.2, 1.3, -0.25] : [0.2, 1.3, -0.45] })), null, kind); }
  const f = createFlick('controller'); for (let t = 0; t < 200; t += 14) f.add({ t, d: [0, 0, -1], p: [0, 1.3, -0.4], eye: EYE }); let got = null; for (let t = 400; t < 600; t += 14) got ||= f.add({ t, d: [0, Math.sin(0.8), -Math.cos(0.8)], p: [0, 1.3, -0.4], eye: EYE }); assert.equal(got, null);
});

test('it comes at the same with fewer frames', () => { for (const step of [11.1, 16.7, 22]) assert.equal(motion('controller', 900, t => ({ el: 40 * s(t, 400, 200) }), { step }), 'up', `${step} ms`); });

test('the way to the hand is a light arc that ends in the hand', () => {
  const a = [0, 1, -3], b = [0.2, 1.2, -0.5]; assert.deepEqual(arc(a, b, 0).map(v => +v.toFixed(6)), a); assert.ok(len(arc(a, b, 1), b) < 1e-9); assert.ok(arc(a, b, 0.5)[1] > 1.3); assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.ok(ease(0.3) > 0.4);
});

test('a card says what helps, not what its title says, and nothing about the import', () => {
  const n = { props: { firstseen: 1, lastupdated: 2, id: 'x', _module_name: 'aws', name: 'web', arn: 'arn:x', region: 'us-east-1', instancetype: 't3', long: 'x'.repeat(90), empty: '', list: ['a'] } };
  assert.deepEqual(factsOf(n, 'web'), [['instancetype', 't3'], ['region', 'us-east-1'], ['arn', 'arn:x']]); assert.deepEqual(factsOf({ props: { id: 'x' } }, 'x'), []);
});

// ---------- pockets
const N = (id, more) => ({ id, labels: ['AWSRole'], category: 'AWSRole', props: { name: id }, degree: 3, ...more }), NEO = { id: 'neo4j', label: 'Cartography' }, WIZ = { id: 'wiz', label: 'Wiz' };
test('three pockets: the empty ones first, then the one it is dropped on, then the oldest', () => {
  const p = createPockets(); assert.equal(p.put(N('a'), NEO, 2).i, 2); assert.equal(p.put(N('b'), NEO, 2).i, 0, 'an empty one is left'); assert.equal(p.put(N('c'), NEO).i, 1); assert.equal(p.count, 3);
  const r = p.put(N('d'), NEO, 1); assert.equal(r.i, 1); assert.equal(r.out.node.id, 'c'); const old = p.put(N('e'), NEO); assert.equal(old.i, 2); assert.equal(old.out.node.id, 'a');
  assert.deepEqual(p.put(N('e', { degree: 9 }), NEO, 0), { i: 2, out: null }, 'the same node stays in its pocket'); assert.equal(p.list[2].node.degree, 9); assert.equal(p.empty(0).node.id, 'b'); assert.equal(p.empty(0), null); assert.equal(p.count, 2);
});
test('what is broken in the storage of the tab is left out', () => {
  const good = { node: { id: 'a', labels: ['Host'], category: 'Host', props: { name: 'a' } }, source: { id: 'neo4j', label: 'Cartography' }, n: 3 }, load = x => createPockets({ load: () => [x] }); assert.equal(load(good).count, 1);
  for (const node of [{ props: null }, { props: undefined }, { props: 'x' }, { category: undefined }, { category: 7 }, { labels: [null, 3] }, { id: {} }]) assert.equal(load({ ...good, node: { ...good.node, ...node } }).count, 0, JSON.stringify(node));
  assert.equal(load({ ...good, source: { id: 'neo4j' } }).count, 0); const odd = load({ ...good, n: 'x' }); odd.put(N('b'), NEO); assert.ok(odd.list.filter(Boolean).every(p => Number.isFinite(p.n)));
});
test('a pocket knows its data source', () => { const p = createPockets(); p.put(N('a'), NEO); p.put(N('a'), WIZ); p.put(N('b'), NEO); assert.deepEqual(p.of('neo4j'), [0, 2]); assert.deepEqual(p.of('wiz'), [1]); assert.deepEqual(p.of('other'), []); });
test('pockets live with the tab, not in the lasting storage', () => {
  const disk = new Map(), tab = new Map(), mem = m => ({ get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), remove: k => m.delete(k), keys: () => [...m.keys()] }), make = () => createStore({ backend: mem(disk), tab: mem(tab), setTimer: () => 0, clearTimer: () => {} });
  const a = make(); createPockets({ load: a.pockets, save: a.setPockets }).put(N('secret-role'), NEO); assert.ok(![...disk.values()].some(v => String(v).includes('secret-role'))); const b = make(), again = createPockets({ load: b.pockets, save: b.setPockets }); assert.equal(again.list[0].node.id, 'secret-role'); assert.equal(again.put(N('x'), NEO).i, 1);
  tab.set([...tab.keys()][0], '{broken'); assert.equal(createPockets({ load: make().pockets }).count, 0); assert.equal(createPockets({ load: () => [{ node: {} }, 7, null, N('a')] }).count, 0);
});

// ---------- the panel
const model = (more = {}) => { const p = createPockets(), doc = { layout: { name: 'force', root: null, ...more.layout }, nodes: new Map((more.sel || []).map(id => [id, { ...N(id), kind: 'node', count: 7 }])), hubs: new Map(), raw: new Map(), pos: new Map() }; return { S: { room: 'graph', source: NEO, online: true, prefs: { wrist: true, wristKeys: ['search', 'filters', 'home', 'photo'] }, view: {}, scene: 's', ...more.S }, G: { doc, groups: [], curves: [], curveOf: new Map(), nodes: { length: more.n ?? 164 }, counts: { nodes: more.n ?? 164, shownNodes: more.n ?? 164 } }, sel: { nodes: new Set(more.sel || []), edges: new Set() }, history: { at: 6, canUndo: true }, env: {}, style: { node: () => ({ color: '#fff', icon: 'Server' }), cat: () => ({ color: '#fff', icon: 'Server' }), nodeCaption: n => n.id }, data: { scenes: [{ id: 's', label: 'AWS account' }], wrist: { on: true, card: null, kit: true, pair: false, holding: false, target: -1, replaces: false, pockets: p.list }, ...more.data }, pockets: p, icons: {}, theme: 'dark' }; };
const wall = (n, held, total, more = {}) => model({ n, layout: { name: 'wall' }, S: { room: 'model', ...more.S }, data: { datamodel: { area: '*', known: { areas: [{ id: 'ec2', label: 'EC2' }] }, model: { nodes: { size: held }, total, left: total - held }, ...more.d } } });
const words = m => dry(display, m).texts.map(t => (Array.isArray(t) ? t.join(' ') : typeof t === 'string' ? t : t.text ?? JSON.stringify(t))).join(' | '), ops = m => dry(display, m).l.ops;
const DEG = 36;
test('the first line says where one is, and how much is on show', () => {
  const m = model(); assert.equal(placeName(m), 'AWS account'); assert.equal(countOf(m).text, '164 nodes'); m.S.view = { saved: true, title: 'My view' }; assert.equal(placeName(m), 'My view');
  assert.equal(placeName(wall(312, 312, 312)), 'Data schema'); assert.deepEqual(countOf(wall(312, 312, 312)), { text: 'All 312 categories', short: false }); assert.equal(countOf(wall(12, 312, 312)).text, '12 of 312 categories');
  assert.equal(countOf(wall(48, 48, 48, { d: { area: 'ec2' } })).text, '48 in EC2'); assert.equal(countOf(wall(212, 212, 212, { d: { area: '' } })).text, '212 in your data');
});
test('it never says "All" when the model had to leave something out', () => { for (const area of ['*', '', 'ec2']) { const c = countOf(wall(300, 300, 1312, { d: { area } })); assert.equal(c.text, '300 of 1,312 categories'); assert.equal(c.short, true); } });
test('six pictures in their places in both rooms, one lit, nothing scrolls', () => {
  for (const [m, first, lit] of [[model(), 'sphere', 'force'], [wall(9, 9, 9), 'wall', 'wall']]) {
    const r = dry(display, m), at = r.zones.filter(z => z.id.startsWith('layout/')); assert.deepEqual(at.map(z => z.id.slice(7)), [first, 'layers', 'force', 'radial', 'hierarchical', 'families']); assert.ok(!r.l.body, 'no scrolling');
    assert.ok(at[0].x < at[1].x && at[1].x < at[2].x && at[0].y === at[2].y && at[3].y > at[0].y && Math.abs(at[3].x - at[0].x) < 1); assert.equal(JSON.stringify(r.l.ops).split('Check').length - 1, 1, 'one is lit'); assert.deepEqual(r.zones.filter(z => z.id.startsWith('start/')).map(z => z.id.slice(6)), ['globe', 'shockwave', 'time', 'blade', 'web', 'hole', 'lens'], 'and all the powers under them'); assert.ok(r.zones.some(z => z.id === 'undo'));
    m.S.looking = 'radial'; const s = JSON.stringify(ops(m)); assert.ok(s.includes('DotsHorizontal') && !s.includes('"Check"'), 'the one that was chosen lights at once'); assert.match(words(m), /Arranging/); m.S.looking = null; assert.equal(lit, m.G.doc.layout.name);
  }
});
test('every place to press is large enough for a finger, and none lie over each other', () => {
  const faces = [model(), wall(9, 9, 9), model({ S: { power: 'globe' } })]; for (const pair of [false, true]) for (const panel of [display, kit]) for (const m of faces) { m.data.wrist.pair = pair; const z = dry(panel, m).zones.filter(q => q.id !== 'back'); assert.ok(z.length); for (const q of z) assert.ok(q.w >= 4.4 * DEG - 1 && q.h >= 4.4 * DEG - 1, `${q.id} ${q.w / DEG} x ${q.h / DEG}`); for (const a of z) for (const b of z) if (a !== b) assert.ok(a.x + a.w <= b.x + 1.5 || b.x + b.w <= a.x + 1.5 || a.y + a.h <= b.y + 1.5 || b.y + b.h <= a.y + 1.5, `${a.id} over ${b.id}`); }
});
test('what a picture does, and why it cannot', () => {
  const zone = (m, id) => dry(display, m).zones.find(z => z.id === id); assert.deepEqual(zone(model(), 'layout/radial').do, { cmd: 'layout.pick', args: { name: 'radial' } }); assert.deepEqual(zone(wall(9, 9, 9), 'layout/radial').do, { cmd: 'model.layout', args: { name: 'radial' } }); assert.deepEqual(zone(wall(9, 9, 9), 'layout/wall').do, { cmd: 'model.whole' });
  assert.match(zone(model({ n: 1501 }), 'layout/radial').off, /1,500/); assert.ok(!zone(model({ n: 1501 }), 'layout/layers').off); for (const id of ['sphere', 'force']) assert.match(zone(model({ n: 0 }), `layout/${id}`).off, /no nodes/);
});
test('the hand that points has what one does with the selection, three pockets, the path and four keys', () => {
  const m = model({ sel: ['x'] }), zone = id => dry(kit, m).zones.find(z => z.id === id); assert.deepEqual(dry(kit, m).zones.map(z => z.id).sort(), ['act/0', 'act/1', 'act/2', 'act/3', 'act/4', 'back', 'key/0', 'key/1', 'key/2', 'key/3', 'path', 'pocket/0', 'pocket/1', 'pocket/2']); assert.deepEqual(zone('act/0').do, { cmd: 'expand.default', args: { id: 'x' } }); assert.deepEqual(zone('act/4').do, { cmd: 'pocket.put', args: { id: 'x' } });
  m.pockets.put(N('x'), NEO); assert.match(zone('act/4').off, /already/); assert.ok(zone('pocket/1').off && !zone('pocket/0').off); assert.equal(zone('path').off, 'Keep a second node first'); m.pockets.put(N('b'), WIZ); assert.match(zone('pocket/1').off, /Wiz/); assert.ok(zone('path').off, 'two sources make no pair'); m.pockets.put(N('c'), NEO); assert.ok(!zone('path').off);
  m.data.wrist.holding = true; const ids = dry(display, m).zones.map(z => z.id); assert.deepEqual(ids, ['pocket/0', 'pocket/1', 'pocket/2', 'back'], 'with a node in the hand there are only pockets on the other wrist');
});
test('what can be done with a selection, in both rooms, and with none', () => {
  const of = m => actsOf(m).map(a => [a.label, !!a.off]), many = model({ sel: ['x', 'y'] }); assert.equal(pickOf(many).name, '2 selected'); assert.deepEqual(of(many), [['Expand', false], ['Details', false], ['Go there', false], ['Hide', false], ['Keep', true]]); assert.deepEqual(actsOf(many)[0].do, { cmd: 'expand.selection' });
  const w = model({ sel: ['x'], layout: { name: 'wall' }, S: { room: 'model' }, data: { datamodel: { pos: new Map([['x', [0, 0, 0]]]) } } }); assert.deepEqual(of(w).map(a => a[0]), ['Open links', 'Details', 'Bring here', 'Pull out', 'Clear']); assert.equal(pickOf(w).sub, '7 in your data'); w.G.doc.pos.set('x', [1, 0, 0]); assert.equal(actsOf(w)[3].label, 'Put back'); assert.deepEqual(actsOf(w)[3].do, { cmd: 'model.put', args: { ids: ['x'] } });
  const off = model({ sel: ['x'], S: { online: false, down: 'Neo4j does not answer' } }); assert.equal(actsOf(off)[0].off, 'Neo4j does not answer'); assert.deepEqual(actsOf(model()).map(a => a.label), ['Source', 'Settings', 'Data schema', 'Redo', 'Help']); assert.equal(actsOf(wall(9, 9, 9))[2].label, 'Graph');
});
test('the wrist of the hand that points asks for more, and a wide menu stays in view', () => {
  const lie = other(LOOKED), up = other(pad(0, 88, 0, [-0.12, 1.4, -0.35])), T = TOOL; const run = (o, ms, more = {}) => { const w = createWatch(T); let t = 0; for (; t < ms; t += 14) w.update({ seen: true, half: 0.1, t, dt: 0.014, ...o, ...more }); return w.state.on; };
  assert.equal(run(lie, 280), false); assert.equal(run(lie, 400), true); assert.equal(run(up, 2000), false, 'an upright controller holds something'); for (const p of [pad(0, 0, 0), pad(-28, 5, 0), pad(0, -35, 0), bare(-28, 5, -20), bare(0, 80, 0)]) assert.equal(run(other(p), 2000), false);
  const w = createWatch(); for (let t = 0; t < 600; t += 14) w.update({ ...pad(-46, 5, -30, [-0.45, 1.3, -0.3], unit([-0.6, -0.3, -0.75])), seen: true, half: 0.1, wide: 22, t, dt: 0.014 }); assert.ok(w.state.on); const d = w.state.at.map((v, i) => v - EYE[i]), side = Math.abs(Math.atan2(d[0], -d[2]) - Math.atan2(-0.6, 0.75)) / R; assert.ok(side < 17, `its middle is ${side} degrees to the side`);
});
test('while a power runs there is the way out, large, and the keys of the power', () => {
  const m = model({ S: { power: 'globe', looking: null } }), app = { powers: { bar: () => ({ keys: app.keys }) }, keys: [] }; display.start(app); const ids = () => dry(display, m).zones.map(z => z.id);
  assert.deepEqual(ids(), ['exit', 'back']); assert.equal(display.size(m)[1], 11.3); const z = dry(display, m).zones[0]; assert.deepEqual(z.do, { cmd: 'power' }); assert.ok(z.w > 22 * DEG && z.h > 7 * DEG);
  app.keys = [{ id: 'reset', label: 'Reset', icon: 'Refresh' }, { id: 'b', label: 'B', icon: 'Refresh', off: 'why' }]; assert.deepEqual(ids(), ['exit', 'power/reset', 'power/b', 'back']); assert.equal(display.size(m)[1], 16.8); assert.deepEqual(dry(display, m).zones[1].do, { cmd: 'power.key', args: { id: 'reset' } }); display.start(null);
});
test('what the display shows is there as plain data too, for another drawing of it', () => {
  const m = model({ S: { looking: 'radial' } }), f = faceOf(m); assert.equal(f.face, 'menu'); assert.ok(f.open && f.connected && f.power === null && f.powers.length === 7); assert.equal(f.busy, 'Arranging'); assert.deepEqual(f.looks.filter(q => q.on).map(q => [q.id, q.working]), [['radial', true]]); assert.deepEqual(f.keys.map(k => k.label), ['Search', 'Filters', 'Reset view', 'Photo']); assert.deepEqual(f.pockets, [null, null, null]); assert.equal(f.path.off, 'Keep a second node first');
  const s = { choose: null }; for (const id of ['a', 'b', 'c']) m.pockets.put(N(id), NEO); faceOf(m, s).path.do(); s.choose = [1]; const g = faceOf(m, s); assert.equal(g.choosing, 1); assert.deepEqual(g.pockets.map(p => p.chosen), [false, true, false]); assert.equal(g.path.label, 'Press one more'); assert.ok(g.pockets.every(p => p.here && p.name));
  m.data.wrist.holding = true; assert.equal(faceOf(m).face, 'pockets'); m.data.wrist.holding = false; m.S.power = 'globe'; const p = faceOf(m); assert.equal(p.face, 'power'); assert.deepEqual(p.power.exit, { cmd: 'power' }); assert.deepEqual(p.power.keys, []);
});
test('it says so when it is not connected, and only what needs the server is off', () => { const m = model({ S: { online: false, down: 'Neo4j does not answer', prefs: { wristKeys: ['undo', 'search', 'home', 'settings'] } } }); assert.match(words(m), /Not connected/); assert.equal(dry(kit, m).zones.find(q => q.id === 'key/1').off, 'Neo4j does not answer'); assert.ok(!dry(display, m).zones.find(q => q.id === 'layout/layers').off); });
test('the card has room for its facts', () => { const m = model(); m.data.wrist.card = { title: 'i-02', sub: 'EC2Instance', facts: [['state', 'running'], ['region', 'us-east-1']], medal: { color: '#fff', icon: 'Server' } }; const l = dry(card, m); assert.match(JSON.stringify(l.texts), /running/); });
