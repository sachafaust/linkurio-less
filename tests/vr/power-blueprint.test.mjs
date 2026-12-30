import assert from 'node:assert/strict';
import test from 'node:test';
import '../../static/vr/powers.js';
import { drawnOf, gridOf, marked, planOf, samplePlan } from '../../static/vr/powers/blueprint.js';

const node = (id, category, props = {}) => ({ id, kind: 'node', category, labels: [category], props });
const graph = (nodes, links = []) => { const index = new Map(nodes.map((n, i) => [n.id, i])); return { nodes, index, hidden: new Uint8Array(nodes.length), curveHidden: new Uint8Array(links.length), curves: links.map(([a, b, type]) => ({ a: index.get(a), b: index.get(b), type, props: {} })) }; };

test('the mark of a tool, wherever a source writes it', () => {
  for (const p of [{ managed_by: 'terraform' }, { 'aws:cloudformation:stack-name': 'web' }, { tags: { ManagedBy: 'Terraform' } }, { tags: ['env:prod', 'terraform'] }, { tags: [{ Key: 'aws:cloudformation:stack-id', Value: 'x' }] }, { created_by: 'release-automation' }, { labels: '{"managed-by":"pulumi"}' }]) assert.ok(marked(node('a', 'X', p)), JSON.stringify(p));
  for (const p of [{}, { managed_by: 'my-service' }, { created_by: 'anna' }, { requester_managed: true }, { stack_type: 'IPV4_ONLY' }, { tags: { env: 'prod' } }, { name: 'terraform-state' }]) assert.ok(!marked(node('a', 'X', p)), JSON.stringify(p));
});
test('unplanned is only what others of its kind have a mark for', () => {
  const G = graph([node('a', 'AWSS3Bucket', { managed_by: 'terraform' }), node('b', 'AWSS3Bucket', { managed_by: 'terraform' }), node('c', 'AWSS3Bucket'), node('d', 'AWSEC2Instance'), node('t', 'AWSTag', { key: 'managed-by', value: 'terraform' }), node('e', 'AWSLambda'), node('acc', 'AWSAccount'), node('v', 'CVE')], [['e', 't', 'TAGGED']]);
  assert.deepEqual(Object.fromEntries([...planOf(G)].map(([i, s]) => [G.nodes[i].id, s])), { a: 'plan', b: 'plan', c: 'stray', d: 'open', e: 'plan' }); G.hidden[0] = 1; assert.equal(planOf(G), null, 'two marks say nothing');
});
test('a made-up plan has nearly all, and is the same each time', () => {
  const G = graph([node('acc', 'AWSAccount'), ...Array.from({ length: 160 }, (_, i) => node(`n${i}`, ['AWSS3Bucket', 'AWSEC2Instance', 'AWSRole', 'AWSEC2Subnet'][i % 4]))]), p = samplePlan(G), n = [...p.values()].filter(s => s === 'stray').length; assert.equal(p.size, 160); assert.equal(n, 5); assert.deepEqual(p, samplePlan(G)); assert.ok(!p.has(0));
  const d = drawnOf(G, p, 60); assert.equal(new Set(d).size, 60); assert.equal(d.filter(i => p.get(i) === 'stray').length, 5); assert.equal(drawnOf(G, p, 200).length, 160);
});
test('everything has a place of its own on the sheet, and some stay empty', () => {
  const pts = Array.from({ length: 200 }, (_, i) => [Math.sin(i * 7.1) * 1.4, Math.cos(i * 3.3) * 0.8]), g = gridOf(pts, 2.2); assert.equal(new Set(g.cells.map(String)).size, 200); assert.ok(g.free.length >= 3); assert.ok([...g.cells, ...g.free].every(c => c.every(v => v > -1 && v < 1))); const all = new Set(g.cells.map(String)); assert.ok(g.free.every(c => !all.has(String(c)))); assert.equal(gridOf([[0, 0]], 2).cells.length, 1);
});
