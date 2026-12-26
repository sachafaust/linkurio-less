// The director's frame without its window: what the layers say, the shape between two hands, and the tilt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../../static/vr/doc.js';
import { boxOf, createTilt, exposure, LAYERS, owners, readLayer } from '../../static/vr/powers/lens.js';

const N = (id, category, props = {}, labels = [category]) => ({ id, category, labels, props, degree: 0 }), R = (id, source, target) => ({ id, type: 'RESOURCE', source, target, props: {} });
const G = (nodes, edges = []) => D.derive(D.merge(D.emptyDoc(), { nodes, edges }, { budget: { nodes: 99, edges: 99 } }).doc);

test('open, not open, or no field that says so', () => {
  for (const p of [{ exposed_internet: true }, { _ont_public: 'True' }, { scheme: 'internet-facing' }, { load_balancing_scheme: 'EXTERNAL' }, { publicipaddress: '1.2.3.4' }, { public_ips: ['x'] }, { publicly_accessible: false, anonymous_access: true }]) assert.equal(exposure(p), true, JSON.stringify(p));
  for (const p of [{ publicly_accessible: false }, { _ont_scheme: 'internal' }, { public_network_access: 'Disabled' }, { no_modeled_internet_path: true }]) assert.equal(exposure(p), false, JSON.stringify(p));
  for (const p of [{}, null, { publicipaddress: '' }, { public_ips: [] }, { scheme: 'https' }, { exposed_internet: null }, { no_modeled_internet_path: false }]) assert.equal(exposure(p), null, JSON.stringify(p));
});
test('the fields it reads are fields that Cartography writes', () => {
  const text = readFileSync(new URL('../../data/schemas/cartography.json', import.meta.url), 'utf8'), code = readFileSync(new URL('../../static/vr/powers/lens.js', import.meta.url), 'utf8'); for (const f of ['exposed_internet', '_ont_public', 'publicly_accessible', '_ont_scheme', 'load_balancing_scheme', 'publicipaddress', '_ont_public_ip_address', 'anonymous_access', 'no_modeled_internet_path']) assert.ok(text.includes(`"${f}"`) && code.includes(f), f);
});
test('a node belongs to the account it names, or else to the one it is linked to', () => {
  const g = G([N('a', 'AWSAccount', { id: '000000000000' }), N('b', 'EC2Instance'), N('c', 'GuardDutyFinding', { accountid: 'other-account' }), N('d', 'EBSVolume', { ownerid: '000000000000' }), N('e', 'IpRange', { ownerid: 'amazon' })], [R('r', 'a', 'b')]), of = owners(g, id => `name of ${id}`);
  assert.deepEqual(of, [['000000000000', 'name of a'], ['000000000000', 'name of a'], ['other-account', 'other-account'], ['000000000000', 'name of a'], null]);
  const l = readLayer('owner', g, { nameOf: id => id }); assert.deepEqual([...l.of], [0, 0, 1, 0, -1]); assert.notEqual(l.keys[0].color, l.keys[1].color);
});
test('links and categories', () => {
  const g = G([N('a', 'A'), N('b', 'B'), N('c', 'C'), N('d', 'A')], [R('1', 'a', 'b'), R('2', 'a', 'd')]), l = readLayer('links', g); assert.deepEqual([...l.of], [1, 0, -1, 0]); assert.equal(l.keys[1].label, '2 to 4');
  const style = { familyOf: c => ({ A: 'x', B: 'y' })[c] || null, families: () => [{ id: 'x', label: 'Ex', color: '#111111' }, { id: 'y', label: 'Why', color: '#222222' }] }, f = readLayer('category', g, { style }); assert.deepEqual([...f.of], [0, 1, -1, 0]); assert.deepEqual(f.keys[0], { label: 'Ex', color: '#111111' }); assert.equal(LAYERS.length, 4);
});
test('two corners in any order give the same window, and level hands do not give a flat one', () => {
  const a = boxOf([[-0.2, -0.1], [0.2, 0.17]]); for (const p of [[[0.2, 0.17], [-0.2, -0.1]], [[-0.2, 0.17], [0.2, -0.1]], [[0.2, -0.1], [-0.2, 0.17]]]) assert.deepEqual(boxOf(p), a); assert.ok(Math.abs(a.w - 0.4) < 1e-9 && Math.abs(a.h - 0.27) < 1e-9); const flat = boxOf([[-0.2, 0], [0.2, 0]]); assert.ok(flat.h > 0.2 && flat.w === 0.4); assert.ok(boxOf([[0, 0], [0, 0.4]]).w > 0.25);
});
test('one quick tilt is one step, a slow or a held one is none', () => {
  const DT = 1 / 72, run = (t, from, to, s) => { let n = 0; const k = Math.round(s / DT); for (let i = 1; i <= k; i++) if (t.step(from + (to - from) * i / k, DT)) n++; return n; };
  let t = createTilt(); assert.equal(run(t, -0.8, 0.1, 0.5), 0, 'the hands come up'); run(t, 0.1, 0.1, 0.3); assert.equal(run(t, 0.1, 0.75, 0.25), 1); assert.equal(run(t, 0.75, 0.75, 0.5), 0); assert.equal(run(t, 0.75, 0.1, 0.25), 0); assert.equal(run(t, 0.1, -0.55, 0.25), 1);
  t = createTilt(); run(t, 0, 0, 1); assert.equal(run(t, 0, 0.7, 2.5), 0); t = createTilt(); run(t, 3.1, 3.1, 1); assert.equal(run(t, -3.1, -3.1, 0.2), 0, 'which hand is called the first does not matter');
});
