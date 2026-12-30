import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../static/vr/powers.js'; // first: the powers and their list import each other
import power, { cloud, findRules, firstGroup, gateText, leftText, passes, questions, ruleText } from '../../static/vr/powers/rules.js';
import { plain, plural, random } from '../../static/vr/powers/_stage.js';

/** nodes: [category, props]. pairs: links. */
const graph = (nodes, pairs = []) => { const G = { nodes: nodes.map(([category, props = {}, more = {}], i) => ({ id: 'n' + i, kind: 'node', category, labels: [category], props, ...more })), curves: pairs.map(([a, b]) => ({ a, b })), hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(pairs.length) }; G.adj = G.nodes.map((_, i) => pairs.filter(p => p.includes(i)).map(([a, b]) => ({ to: a === i ? b : a }))); return G; };
const marks = (G, list) => Uint8Array.from(G.nodes, (_, i) => (list.includes(i) ? 1 : 0)), all = G => new Uint8Array(G.nodes.length).fill(1);
const store = (open, tier, n = 1) => Array.from({ length: n }, () => ['Store', { encrypted: open, tier }]);

test('two questions tell the picked ones from the rest, and find the one that was missed', () => {
  const G = graph([...store(true, 'gold', 4), ...store(true, 'tin', 5), ...store(false, 'gold', 6), ['Host', { tier: 'tin' }], ['Host', { tier: 'tin' }]]), r = findRules(questions(G), marks(G, [0, 1, 2]), all(G))[0];
  assert.equal(r.gates.length, 2); assert.equal(r.hit, 3); assert.equal(r.extra, 1); assert.equal(r.left.at(-1), 4); assert.ok(r.left[0] > r.left[1]); assert.ok(r.gates.every(g => passes(g, 3)), 'the missed one passes'); assert.ok(!r.gates.every(g => passes(g, 4)));
  assert.equal(leftText(r, 3), '4 left: your 3, and 1 you missed'); assert.equal(leftText(r, 3, { label: 'x' }), '4 left: the 3, and 1 more like them');
});
test('one question is enough when one tells them', () => {
  const G = graph([['A'], ['A'], ['B'], ['B'], ['C']]), r = findRules(questions(G), marks(G, [0, 1]), all(G))[0];
  assert.equal(ruleText(r.gates), 'A'); assert.equal(gateText(r.gates[0]), 'Type: A'); assert.deepEqual(r.left, [2]); assert.equal(leftText(r, 2), 'Just your 2, and no other');
});
test('links are questions, and hidden links and nodes are not', () => {
  const G = graph([['A'], ['A'], ['A'], ['A'], ['Hub']], [[0, 4], [1, 4], [2, 3]]), r = findRules(questions(G), marks(G, [0, 1]), all(G)); assert.ok(r.some(x => x.gates.some(g => gateText(g) === 'Linked to: Hub')));
  G.curveHidden.fill(1); assert.ok(!questions(G).some(q => q.q === 'Linked to')); G.hidden[0] = 1; assert.equal(questions(G).find(q => q.a === 'A').yes[0], 0);
});
test('names, ids, dates and long texts are no questions', () => {
  const p = { id: 'x', arn: 'arn:a', name: 'same', createdate: '2020-01-01', instanceid: 'i', firstseen: 1, lastupdated: 2, state: 'running', note: 'x'.repeat(40) }, G = graph([['A', p], ['A', p], ['B', { state: 'off' }], ['B']]);
  assert.deepEqual(questions(G).filter(q => q.key === 'state').map(q => q.a).sort(), ['off']); assert.ok(!questions(G).some(q => ['id', 'arn', 'name', 'createdate', 'instanceid', 'note', 'firstseen'].includes(q.key))); // the same answer as the type is asked only once
});
test('says no in plain words', () => {
  assert.equal(gateText({ q: 'Encrypted', a: 'yes', not: true }), 'Encrypted: no'); assert.equal(gateText({ q: 'Links', a: '3 or more', not: true }), 'Links: fewer than 3'); assert.equal(gateText({ q: 'Linked to', a: 'Host', not: true }), 'Not linked to: Host');
  assert.equal(ruleText([{ q: 'Encrypted', a: 'yes', not: true }, { q: 'Type', a: 'Store' }, { q: 'Owner', a: 'none' }]), 'Store, not encrypted, no known owner');
});
test('a no does not claim what the data leaves open', () => {
  const G = graph([['A', { mfa: true }], ['A', { mfa: false }], ['A'], ['B', { exposed_internet: true }], ['B']]), q = questions(G), mfa = q.find(x => x.key === 'mfa' && x.a === 'yes'), open = q.find(x => x.key === 'exposed');
  assert.equal(gateText({ ...mfa, not: true }), 'Mfa: no or unknown'); assert.equal(ruleText([{ ...open, not: true }]), 'open to the internet: no or unknown'); assert.equal(gateText({ ...open, not: false }), 'Open to the internet: yes'); assert.equal(gateText({ q: 'Mfa', a: 'no', not: true }), 'Mfa: yes');
});
test('a rule that lets most of the others through is none', () => {
  const G = graph([['A', { on: true }], ['B', { on: true }], ...Array.from({ length: 6 }, (_, i) => ['C' + i, { on: true }]), ['D'], ['E']]); assert.deepEqual(findRules(questions(G), marks(G, [0, 1]), all(G)).filter(r => r.extra > 4), []);
});
test('every gate stops somebody', () => {
  const G = graph([['User'], ['User'], ['Host', { exposed_internet: true }], ['Host', { exposed_internet: true }], ['Host'], ['Store'], ['Store'], ['Key']]), b = firstGroup(G, all(G), re => questions(G).filter(f => !re.test(f.key))); assert.ok(b);
  for (const r of [...b.rules, ...findRules(questions(G), marks(G, [2, 3, 4]), all(G))]) r.gates.forEach((_, k) => { if (r.gates.length > 1) assert.ok(G.nodes.filter((n, i) => r.gates.every((g, j) => j === k || passes(g, i))).length > r.left.at(-1), ruleText(r.gates)); });
  assert.equal(ruleText([{ q: 'User, role or group', a: 'yes', not: true }]), 'no user, role or group');
});
test('nothing picked, or no rule: nothing said', () => { const G = graph([['A'], ['A'], ['A']]); assert.deepEqual(findRules(questions(G), marks(G, []), all(G)), []); assert.deepEqual(findRules(questions(G), marks(G, [0, 1]), all(G)), []); });
test('begins with a group that means something, and does not ask what makes the group', () => {
  const G = graph([...Array.from({ length: 3 }, () => ['Host', { exposed_internet: true, tier: 'gold' }]), ...Array.from({ length: 4 }, () => ['Host', { exposed_internet: false, tier: 'tin' }]), ...Array.from({ length: 6 }, () => ['Store', { tier: 'gold' }])]), asks = questions(G), b = firstGroup(G, all(G), re => asks.filter(f => !re?.test(f.key)));
  assert.equal(b.label, 'Host nodes open to the internet'); assert.deepEqual([...b.picked].slice(0, 4), [1, 1, 1, 0]); assert.equal(ruleText(b.rules[0].gates), 'Host, tier gold'); assert.ok(b.rules.every(r => r.gates.every(g => !/expos/.test(g.key))));
});
test('large canvases stay fast', () => {
  const rnd = random(1), G = graph(Array.from({ length: 2000 }, (_, i) => ['T' + (i % 40), { a: Math.floor(rnd() * 30), b: rnd() > 0.5, c: 'v' + Math.floor(rnd() * 200), d: 'w' + Math.floor(rnd() * 50) }]), []); const pairs = Array.from({ length: 4000 }, () => ({ a: Math.floor(rnd() * 2000), b: Math.floor(rnd() * 2000) })); G.curves = pairs; G.curveHidden = new Uint8Array(4000);
  const t = performance.now(), r = findRules(questions(G), marks(G, [1, 41, 81, 121, 161]), all(G)); assert.ok(r.length); assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms`);
});
test('a cloud keeps its places apart and says how wide it is', () => { for (const n of [1, 7, 60, 300]) { const c = cloud(n, 0.05); assert.equal(c.at.length, n); assert.ok(c.at.every(p => Math.hypot(p[0], p[1]) <= c.half)); } assert.ok(cloud(1500, 0.05, 0.6).half < 0.8); });
test('names of types as one reads them', () => { assert.equal(plain('AWSLoadBalancerV2'), 'Load Balancer V2'); assert.equal(plain('AWSEC2Instance'), 'EC2 Instance'); assert.equal(plain('VIRTUAL_MACHINE'), 'VIRTUAL MACHINE'); assert.equal(plural(1, 'node'), '1 node'); });
test('says why it cannot start', () => { assert.ok(power.needs({ S: { G: graph([['A']]) } })); assert.equal(power.needs({ S: { G: graph([['A'], ['A'], ['B']]) } }), null); });
