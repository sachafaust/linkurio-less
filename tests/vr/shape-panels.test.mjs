// Filters, Design, Layout, Node and Edge grouping and Minimap, laid out without a canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dry, U } from '../../static/vr/panels/_kit.js';
import { createSample } from '../../static/vr/panels/_sample.js';
import filters from '../../static/vr/panels/filters.js';
import design from '../../static/vr/panels/design.js';
import layout from '../../static/vr/panels/layout.js';
import groups from '../../static/vr/panels/groups.js';
import minimap, { fitMap } from '../../static/vr/panels/minimap.js';

const [nodegroup, rule, edgegroup] = groups, words = r => [...r.l.ops, ...(r.l.body?.ops || [])].filter(o => o[0] === 't').map(o => o[3]).join(' '), of = (r, id) => r.zones.find(z => z.id === id);
const press = (def, m, state, id) => { const z = of(dry(def, m, { state }), id); assert.ok(z, id); const r = z.do; return typeof r === 'function' ? r({}) : r; };

test('P-51 P-86 P-60 an empty canvas says so, and every control is high enough', () => {
  const m = createSample({ empty: true }).model();
  assert.match(words(dry(filters, m)), /No nodes in the visualization\./); assert.match(words(dry(filters, m, { state: { tab: 'edges', open: new Set() } })), /No edges in the visualization\./); assert.match(words(dry(edgegroup, m)), /No edges in the visualization\./);
  assert.ok(['sphere', 'layers', 'force', 'radial', 'hierarchical', 'families'].every(k => of(dry(layout, m), `layout/${k}`).off));
  for (const d of [filters, design, layout, nodegroup, edgegroup]) for (const z of dry(d, createSample().model()).zones) if (!z.move) assert.ok(z.h >= 3 * U - 2, `${d.name}: ${z.id}`);
});
test('P-89 choosing a fixed size ends the rule, and a color typed wrong is refused', async () => {
  const m = createSample().model(), s = { ...design.state(), edit: 'size/AWSRole' }; assert.deepEqual(press(design, m, s, 'percent/150'), { cmd: 'style.cat', args: { category: 'AWSRole', patch: { size: 150, sizeRule: null } } });
  let said = null, set = 0; const app = { style: { setCat: () => { set++; } }, refuse: t => { said = t; return false; }, run: () => true };
  assert.equal(await design.commands['style.cat']({ category: 'AWSRole', patch: { color: 'nocolor' } }, app), false); assert.match(said, /not a color/); assert.equal(set, 0);
  await design.commands['style.cat']({ category: 'AWSRole', patch: { color: null } }, app); assert.equal(set, 1);
});
test('P-91 the arrows stop at the ends of the caption', () => {
  const s = createSample(); s.style.setCat('AWSRole', { caption: ['name', 'arn'] }); const r = dry(design, s.model(), { state: { ...design.state(), tab: 'captions', open: new Set(['c:AWSRole']) } });
  assert.ok(of(r, 'earlier/AWSRole/name').off && of(r, 'later/AWSRole/arn').off && !of(r, 'later/AWSRole/name').off);
});
test('P-56 P-125 the rule of an opened view is listed even when this headset does not know it', () => {
  const s = createSample(), m = s.model(); m.data.rules = []; assert.match(words(dry(nodegroup, m)), /No grouping rule yet/);
  m.G = { ...m.G, doc: { ...m.G.doc, rule: { id: 'far', title: 'Far', prop: 'region', categories: ['AWSRole'] } } }; assert.ok(of(dry(nodegroup, m), 'rule/far')); assert.deepEqual(press(nodegroup, m, nodegroup.state(), 'rule/far'), { cmd: 'group.rule', args: { rule: null } });
});
test('P-56 the dialog needs a category', () => {
  const m = createSample().model(), r = dry(rule, m), cats = r.zones.filter(z => z.id.startsWith('cat/')).map(z => z.id.slice(4)); if (!cats.length) return assert.match(words(r), /No category has this property|Loading/);
  const all = of(r, 'all').do, state = { prop: null, off: new Set(), title: null }; assert.ok(all); assert.ok(!of(dry(rule, m, { state }), 'ok').off); press(rule, m, state, 'all'); assert.ok(of(dry(rule, m, { state }), 'ok').off);
});
test('P-69 the map fills its sheet, and shows the frame of the view when that is not much larger', () => {
  const d = (x, y, box) => ({ n: 2, xy: [-x, -y, x, y], show: [1, 1], box }), near = { x: 0, y: 0, w: 0.5, h: 0.4 };
  assert.equal(fitMap(d(1, 0.5, near), 400, 300), 192); assert.ok(Math.abs(fitMap(d(1, 0.5, { x: 0, y: 0, w: 1.2, h: 0.9 }), 400, 300) - 142 / 0.9) < 1e-9); assert.ok(Math.abs(fitMap(d(1, 0.5, { x: 0, y: 0, w: 9, h: 9 }), 400, 300) - 192 * 0.6) < 1e-9);
  assert.equal(minimap.show({ S: { prefs: {} }, G: { nodes: [1] } }), false);
});
