import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { merge, emptyDoc, derive, addHubs, setCategory } from '../../static/vr/doc.js';
import * as Y from '../../static/vr/style.js';

const root = new URL('../../', import.meta.url), cfg = JSON.parse(readFileSync(new URL('data/cartography_styles.json', root))), box = { window: {} };
vm.runInNewContext(readFileSync(new URL('static/icons.js', root), 'utf8'), box); const icons = box.window.ICONS;
const schema = { categories: { AWSAccount: { props: {} }, Zed: { props: {} }, Alpha: { props: {} } }, types: { OWNS: 1, 'STS_ASSUMEROLE_ALLOW': 1 } };
const make = (more = {}) => Y.createStyle({ cfg, schema, icons, ...more });
const node = (category, props = {}, id = 'x') => ({ kind: 'node', id, category, labels: [category], props, degree: 0 });
const edge = (type, props = {}, more = {}) => ({ type, props, count: 1, merged: false, hub: false, ...more });

test('P-88 the icon list is that of the 2D page', () => {
  const src = readFileSync(new URL('static/app.js', root), 'utf8'), re = /filter\(n => !(\/\^\(Menu.*?\)\/)\.test/.exec(src)[1]; const want = Object.keys(icons).filter(n => !new RegExp(re.slice(1, -1)).test(n));
  assert.deepEqual(Y.ICON_CHOICES(icons), want); assert.equal(want.length, 89); assert.deepEqual(Y.PALETTE, JSON.parse(/const PALETTE = (\[.*?\]);/.exec(src)[1].replaceAll("'", '"'))); assert.equal(Y.PALETTE.length, 24);
});
test('P-86 colours: default, live change, bad text ignored, reset, reload', () => {
  const s = make(), n = node('AWSAccount'), was = s.nodeColor(n), v = s.version; assert.equal(was, cfg.categories.AWSAccount.color); s.setCat('AWSAccount', { color: 'rebeccapurple' }); assert.equal(s.nodeColor(n), '#663399'); assert.ok(s.version > v);
  s.setCat('AWSAccount', { color: 'no colour' }); assert.equal(s.nodeColor(n), '#663399'); const again = make({ saved: JSON.parse(JSON.stringify(s.record())) }); assert.equal(again.nodeColor(n), '#663399'); assert.deepEqual(again.record(), s.record());
  s.setCat('AWSAccount', { color: null }); assert.equal(s.nodeColor(n), was); assert.deepEqual([s.nodeColor(node('Zed')), s.nodeColor(node('Alpha'))], cfg.fallback_palette.slice(0, 2)); assert.equal(make({ saved: { rev: 1, cat: { AWSAccount: { color: '#000000' } } } }).nodeColor(n), was);
});
test('P-86 typed colours', () => {
  for (const [a, b] of [['#ABC', '#aabbcc'], ['#A1b2C3', '#a1b2c3'], [' Teal ', '#008080'], ['rgb(1, 2, 255)', '#0102ff'], ['rgb(1 2 300)', '#0102ff'], ['rgb(100%,0%,0%)', '#ff0000'], ['#12', null], ['rgb(1,2)', null], ['constructor', null], ['', null], [null, null]]) assert.equal(Y.parseColor(a), b, String(a));
});
test('P-87 colour by value: first match wins, and only own values', () => {
  const s = make(); s.setValueColor('Zed', 'env', 'prod', 'red'); s.setValueColor('Zed', 'tier', '1', 'blue'); assert.equal(s.nodeColor(node('Zed', { env: 'prod', tier: 1 })), '#ff0000'); assert.equal(s.nodeColor(node('Zed', { env: 'dev', tier: 1 })), '#0000ff');
  assert.equal(s.nodeColor(node('Zed', { env: 'constructor' })), s.cat('Zed').color); s.setValueColor('Zed', 'env', 'prod', null); assert.deepEqual(Object.keys(s.cat('Zed').valueColors), ['tier']);
});
test('P-88 icon: chosen, guessed, or none; the guess survives a reload', () => {
  let s = make({ guessIcon: n => (n.category === 'Zed' ? 'Cube' : null) }); assert.equal(s.node(node('Zed')).icon, 'Cube'); assert.equal(s.node(node('AWSAccount')).icon, 'Aws'); assert.equal(s.node(node('Alpha')).icon, null); assert.equal(s.node(node('Alpha')).letter, 'A');
  s = make({ guessIcon: () => 'Cube', saved: JSON.parse(JSON.stringify(s.record())) }); assert.equal(s.node(node('Zed')).icon, 'Cube'); s.setCat('Zed', { icon: null }); assert.equal(s.node(node('Zed')).icon, null);
  s = make({ guessIcon: () => 'Cube', saved: JSON.parse(JSON.stringify(s.record())) }); assert.equal(s.node(node('Zed')).icon, null); s.setCat('Zed', { icon: 'Web' }); assert.equal(s.node(node('Zed')).icon, 'Web');
});
test('P-89 size: fixed, linear, log, hubs and groups', () => {
  const s = make(), ns = [2, 10, 42].map(v => node('Zed', { v })); assert.equal(s.nodeSize(ns[0]), 1); s.setCat('Zed', { size: 150 }); assert.equal(s.nodeSize(ns[0]), 1.5);
  s.setCat('Zed', { sizeRule: { prop: 'v', scale: 'linear' } }); assert.equal(s.nodeSize(ns[0]), 1.5); assert.equal(s.setRanges(ns), true); assert.equal(s.setRanges(ns), false); assert.deepEqual(ns.map(n => +s.nodeSize(n).toFixed(9)), [0.6, 0.6 + 2.4 * 0.2, 3]);
  s.setCat('Zed', { sizeRule: { prop: 'v', scale: 'log' } }); assert.ok(Math.abs(s.nodeSize(ns[1]) - (0.6 + 2.4 * Math.log1p(8) / Math.log1p(40))) < 1e-12); assert.equal(s.nodeSize(node('Zed', { v: 'x' })), 1.5);
  assert.equal(s.nodeSize({ kind: 'group' }), 1.6); assert.equal(s.nodeSize({ kind: 'hub', count: 100 }), 1.75); assert.equal(s.nodeSize({ kind: 'hub', count: 1e9 }), 2.25);
});
test('P-90 P-120 link colour and width', () => {
  const s = make(); assert.equal(s.edgeColor(edge('OWNS')), '#7a7a7a'); assert.equal(s.edgeColor(edge('STS_ASSUMEROLE_ALLOW')), Y.CORAL); assert.equal(s.edgeColor(edge('OWNS', {}, { hub: true })), '#9e9e9e'); s.setEdge('STS_ASSUMEROLE_ALLOW', { color: '#00ff00' }); assert.equal(s.edgeColor(edge('STS_ASSUMEROLE_ALLOW')), '#00ff00');
  s.setEdge('STS_ASSUMEROLE_ALLOW', { color: null }); assert.equal(s.edgeColor(edge('STS_ASSUMEROLE_ALLOW')), Y.CORAL); s.setEdge('OWNS', { width: 4 }); assert.equal(s.edgeWidth(edge('OWNS')), 4); assert.equal(s.edgeWidth(edge('OWNS', {}, { merged: true, count: 4 })), 3.5); assert.equal(s.edgeWidth(edge('OWNS', {}, { merged: true, count: 9999 })), 6);
  const rule = s.widthRuleFor('OWNS', 'w', 'linear', [{ props: { w: -8 } }, { props: {} }]); assert.deepEqual(rule, { prop: 'w', scale: 'linear', max: 8 }); s.setEdge('OWNS', { widthRule: rule }); assert.deepEqual([0, 4, 800].map(w => s.edgeWidth(edge('OWNS', { w }))), [1, 4, 7]); assert.equal(s.edgeWidth(edge('OWNS')), 4);
});
test('P-91 captions: chosen, fallback, cut, order; hubs and groups', () => {
  const s = make(); assert.equal(s.nodeCaption(node('Zed')), 'Zed'); assert.equal(s.nodeCaption(node('Zed', { title: 't', name: 'n' })), 'n'); s.toggleCaption('node', 'Zed', 'title'); s.toggleCaption('node', 'Zed', 'name'); assert.equal(s.nodeCaption(node('Zed', { title: 't', name: 'n' })), 't - n'); s.moveCaption('node', 'Zed', 'name', -1); assert.equal(s.nodeCaption(node('Zed', { title: 't', name: 'n' })), 'n - t'); s.moveCaption('node', 'Zed', 'name', -1);
  assert.equal(s.nodeCaption(node('Zed', { name: 'x'.repeat(48) })).length, 48); assert.equal(s.nodeCaption(node('Zed', { name: 'x'.repeat(49) })), `${'x'.repeat(46)}…`); s.toggleCaption('node', 'Zed', 'name'); s.toggleCaption('node', 'Zed', 'title'); assert.equal(s.nodeCaption(node('Zed', { title: 't', name: 'n' })), 'n');
  assert.equal(s.subtitle(node('Zed', { id: 'i', email: 'e' })), 'e'); assert.equal(s.nodeCaption({ kind: 'hub', category: 'Zed', type: 'T', count: 12, approximate: true }), 'Zed · T ×~12'); assert.equal(s.nodeCaption({ kind: 'group', caption: 'Region: eu' }), 'Region: eu');
  assert.equal(s.edgeCaption(edge('OWNS')), 'OWNS'); s.toggleCaption('edge', 'OWNS', 'since'); assert.equal(s.edgeCaption(edge('OWNS', { since: 3 })), 'OWNS - 3'); assert.equal(s.edgeCaption(edge('OWNS', {}, { merged: true, count: 3 })), 'OWNS (3)');
});
test('P-92 reset gives /api/styles again; categories on the canvas come first', () => {
  const s = make(), first = s.record(); s.setCat('Zed', { color: 'red', size: 200, icon: 'Web' }); s.setEdge('OWNS', { width: 6 }); s.setAlways(true); s.reset(); assert.deepEqual(s.record(), { ...first, edgeCaptionsAlways: true });
  const G = derive(merge(emptyDoc(), { nodes: [node('Zed', {}, 'z')], edges: [] }, { budget: { nodes: 9, edges: 9 } }).doc); assert.deepEqual(s.categories(G), ['Zed', 'Alpha', 'AWSAccount']); assert.deepEqual(s.types(G), ['OWNS', 'STS_ASSUMEROLE_ALLOW']);
});
test('P-93 legend: families on the canvas', () => {
  const s = make(); let doc = merge(emptyDoc(), { nodes: [node('AWSAccount', {}, 'a'), node('OktaThing', {}, 'o'), node('AWSS3Bucket', {}, 'b'), node('Zed', {}, 'z')], edges: [] }, { budget: { nodes: 9, edges: 9 } }).doc; doc = setCategory(addHubs(doc, 'a', [['GCPThing', 'T', 2]], false).doc, 'OktaThing', false);
  assert.deepEqual(s.families(derive(doc)).map(f => [f.id, f.label, f.count, f.shown]), [['compute', 'Compute', 1, true], ['okta', 'Okta', 1, false], ['storage', 'Storage', 1, true]]);
});
test('P-121 marks: dashed hubs, grey mixed groups, ink by brightness', () => {
  const s = make(), hub = s.node({ kind: 'hub', category: 'Zed', labels: ['Zed'], props: {}, type: 'T', count: 3 }), g = s.node({ kind: 'group', category: 'Zed', mixed: true, count: 4 }); assert.deepEqual([hub.ring, hub.count], ['dashed', null]); assert.deepEqual([g.color, g.mixed, g.count, g.icon, g.ring, g.size], ['#9e9e9e', true, 4, 'SelectGroup', 'cream', 1.6]);
  s.setCat('Zed', { color: '#ffffff' }); assert.equal(s.node(node('Zed')).ink, '#303030'); s.setCat('Zed', { color: '#000000' }); assert.equal(s.node(node('Zed')).ink, '#ffffff');
});
