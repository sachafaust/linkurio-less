// Follow the scent: vapour drifts from one node to every node that carries the same trace: an image, a key, an address, a part of a name,
// or a neighbour that few others have. A rare trace is thick, a common one thin. A press on an end goes on from there.
// The node and the ends of its trails come out in front of the crowd, else neighbours in the graph would lie on top of each other. They go home at the end.
import { rgb } from './_draw.js';
import { exposure, isFinding, isHolder, severity } from './_facts.js';
import { bareFist, short, strips } from './_fx.js';
import { GLOW, RING, lights, trails } from './_mist.js';
import { putAway } from './_scenery.js';
import { createFacing, createTag } from './_tag.js';
import { nearOf } from './_ways.js';

const HUES = ['#c79bff', '#ffb454', '#6fd3e8', '#ff8f7a', '#93dd86', '#f3a6d8'], INK = ['#7a3fd0', '#b86a00', '#127c97', '#c23c25', '#3d8a2f', '#b03a86'], TRAILS = 72, STRANDS = 3, NAMES = 14;
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- what counts as a trace: pure ----------------------------------------------------
// Fields that say how something is set up, or when. Two nodes with the same one have nothing to do with each other.
const DULL = /^_module|^(lastupdated|firstseen|_ont_source|last_?updated|description|comment|policy_version|platform_\w+|principal|action|effect|progress|label|labels|caption|degree)$|(region|zone|state|status|type|kind|class|version|engine|time|date|_dt|_at|window|port|protocol|enabled|encrypted|public|size|iops|storage|severity|score|architecture|tenancy|scheme|algorithms?|method|model|spec|usage|origin|classification|categories|datatype|count|period|timeout|monitor\w*|interface|publicly\w*|specs?|ttl|mode|level|format|language|os|family|locale|timestamp|launchtimeunix|percent|partition|branch)$/i;
const SHAPES = [
  [/^sha\d+:|@sha\d+:|^[0-9a-f]{40,64}$/i, 'image'], [/^[^@\s/]+@[^@\s/]+\.[a-z]{2,}$/i, 'email'], [/^(AKIA|ASIA|AIDA|AROA)[A-Z0-9]{8,}$/, 'key'], [/^(\d{1,3}\.){3}\d{1,3}(\/\d+)?$|^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}(\/\d+)?$/i, 'address'], [/^\d{12}$/, 'account'],
];
const FIELDS = [ // what a field is called, and which trace that is. The first that fits counts
  [/(image_?(id|digest|uri|name)?|digest|sha256|repo_?uri)$/i, 'image'], [/e?mail/i, 'email'], [/(kms|access_?key|key_?(id|name|pair|fingerprint)|fingerprint|thumbprint|serial|certificate|secret|credential)/i, 'key'], [/(ip|ip_?address|address|cidr\w*|dns_?name|hostname|host|domain|fqdn|endpoint\w*|_ont_value|value)$/i, 'address'],
  [/(creator|created_?by|author|owner_?(id|name)?|requester_?id|master_?username|user_?name|login|assignee|principal_?id|customer_aws_id)$/i, 'creator'], [/(account|project|tenant|subscription|org(anization)?)_?(id|name)?$/i, 'account'], [/tag/i, 'tag'], [/(role|profile)\w*$/i, 'role'], [/(vpc|subnet|security_?group|network|sg)\w*$/i, 'network'], [/cve/i, 'weakness'],
];
export const WORDS = { image: 'Same image', email: 'Same email', key: 'Same key', address: 'Same address', creator: 'Same owner', account: 'Same account', tag: 'Same tag', role: 'Same role', network: 'Same network', weakness: 'Same weakness', name: 'Same word' };
const WEIGHT = { image: 1, email: 1, key: 1, address: 0.95, creator: 0.75, account: 0.45, tag: 0.7, role: 0.9, network: 0.6, weakness: 0.9, name: 0.55, id: 0.85, near: 0.7 };
/** Which kind of trace this value of this field is: a word of WORDS, 'id' for anything else that looks like it belongs to one thing, or null. */
export function traceOf(field, value) {
  if (value == null || typeof value === 'boolean' || typeof value === 'object') return null; const s = String(value).trim(); if (s.length < 3 || s.length > 300 || /^(true|false|none|null|unknown|default|enabled|disabled|available|active|yes|no|n\/a|\*|"\*"|-1)$/i.test(s)) return null; if (/^\d+(\.\d+)?$/.test(s) && !/^\d{12}$/.test(s) && !/(account|owner|project|customer|user|serial|subscription)\w*$/i.test(field)) return null; if (/^\d{4}-\d\d-\d\d/.test(s) || /^(0\.0\.0\.0|::)(\/0)?$/.test(s)) return null;
  for (const [re, k] of SHAPES) if (re.test(s)) return k; if (DULL.test(field)) return null; for (const [re, k] of FIELDS) if (re.test(field)) return k; return /\d/.test(s) && s.length > 3 || /^arn:|[/:]/.test(s) ? 'id' : null;
}
const COMMON = new Set('aws amazon azure google cloud prod production test tests testing staging stage dev development default main name names service services server client internal external public private example group groups role roles policy user users admin data resource resources with from this that some awsid local compute instance cluster node node1 root http https snapshot east west north south central'.split(' '));
/** The words of a name that could tell who made it. */
export const wordsOf = name => [...new Set(String(name ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && w.length <= 24 && /[a-z]{3}/.test(w) && !/^[0-9a-f]{8,}$/.test(w) && !COMMON.has(w)))];
/** What a field is called, for a label: 'db_cluster_identifier' -> 'db cluster'. */
export const plainField = f => String(f ?? '').replace(/^_ont_/, '').replace(/_?(identifier|arn|id|name|ids)$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim().toLowerCase();

/**
 * Every trace on the canvas that two nodes or more carry: [{ kind, label, value, nodes, power }]. power: 0 to 1, rare is strong.
 * What nearly everybody has tells nothing and is left out.
 */
export function traces(G, nameOf = id => id) {
  const here = i => !G.hidden[i] && !G.grey?.[i] && G.nodes[i].kind !== 'hub', all = G.nodes.reduce((s, _, i) => s + (here(i) ? 1 : 0), 0), by = new Map(), most = Math.max(8, all * 0.25), put = (key, i, kind, field, value) => { let t = by.get(key); if (!t) by.set(key, t = { kind, field, value, nodes: new Set() }); else if (WEIGHT[kind] > WEIGHT[t.kind]) { t.kind = kind; t.field = field; } else t.field ??= field; t.nodes.add(i); }, kinds = new Set(G.nodes.flatMap(n => [n.category, ...(n.labels || [])]).filter(Boolean).flatMap(c => String(c).replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/)));
  G.nodes.forEach((n, i) => {
    if (!here(i)) return; const p = n.props || {}; for (const f in p) { const v = p[f], own = f === 'id' || f === 'arn' || f === '_ont_id'; for (const x of Array.isArray(v) ? v.slice(0, 40) : [v]) { const k = own ? (typeof x === 'string' && x.length > 3 ? traceOf('', x) || 'id' : null) : /^(name|title|_ont_name|name_normalized|path)$/i.test(f) ? (SHAPES.find(([re]) => re.test(String(x)))?.[1] || (/\.[a-z]{2,}$/i.test(String(x)) ? 'address' : null)) : traceOf(f, x); if (k) put(String(x).trim().toLowerCase().replace(/\.$/, ''), i, k, own ? null : f, String(x).trim()); } }
    for (const w of wordsOf(p.name ?? p._ont_name ?? p.title ?? n.caption)) if (!kinds.has(w) && !kinds.has(w.replace(/s$/, ''))) put('word ' + w, i, 'name', 'name', w);
  });
  const out = [], near = nearOf(G), strength = (n, kind) => clamp(Math.log2(all / n) / Math.max(1, Math.log2(all / 2)), 0.05, 1) * WEIGHT[kind];
  for (const t of by.values()) { const n = t.nodes.size; if (n < 2 || n > most) continue; const label = WORDS[t.kind] || (plainField(t.field) ? `Same ${short(plainField(t.field), 20)}` : 'Same id'); out.push({ kind: t.kind, label: t.kind === 'name' ? `Name with “${t.value}”` : label, value: t.value, nodes: [...t.nodes], power: strength(n, t.kind) }); }
  G.nodes.forEach((n, i) => { if (!here(i) || isHolder(n) || n.kind !== 'node') return; const l = [...new Set(near[i].map(x => x.to))].filter(j => here(j) && !isHolder(G.nodes[j])); if (l.length < 2 || l.length > Math.min(12, most)) return; out.push({ kind: 'near', label: `Linked to ${short(nameOf(n.id), 12)}`, value: n.id, by: i, nodes: l, power: strength(l.length, 'near') }); });
  return out;
}
/** Which traces each node carries, the strongest first. Two that lead to the same nodes are one, with more: how many others say the same. */
export function byNode(list, n) {
  const at = Array.from({ length: n }, () => []); list.forEach(t => { for (const i of t.nodes) at[i].push(t); });
  return at.map(l => { const seen = new Map(); l.sort((a, b) => b.power - a.power); for (const t of l) { const key = t.nodes.slice().sort((a, b) => a - b).join(); if (seen.has(key)) seen.get(key).more++; else seen.set(key, { ...t, more: 0 }); } return [...seen.values()]; });
}
/** Where to start: a finding or something open to the internet that has traces, else the node with the strongest ones. { i, why } or null. */
export function bestStart(G, at) {
  let best = null, most = 0; G.nodes.forEach((n, i) => { const l = at[i]; if (!l.length || G.hidden[i] || isHolder(n)) return; const sum = l.slice(0, 4).reduce((s, t) => s + t.power, 0), few = Math.min(1.5, 0.4 + 0.1 * new Set(l.slice(0, 6).flatMap(t => t.nodes)).size), bad = isFinding(n) ? 2 + (severity(n) ?? 0) * 0.5 : exposure(n.props) ? 2.5 : 1, score = sum * few * bad; if (score > most) { most = score; best = { i, why: isFinding(n) ? 'A finding' : exposure(n.props) ? 'Open to the internet' : null }; } }); return best;
}
/** The trails from a node: { groups: [{ ...trace, to: [indexes] }], ends: Map(index -> groups it belongs to) }. */
export function scentOf(at, i, cap = 6, beside = 3) {
  const groups = [], ends = new Map(), by = new Map(); let near = 0; for (const t of at[i]) { const same = by.get(t.label), to = t.nodes.filter(j => j !== i && !same?.to.includes(j)); if (!to.length) continue; if (same) { same.to.push(...to); same.more++; } else { if (groups.length >= cap || t.kind === 'near' && near >= beside) continue; if (t.kind === 'near') near++; const g = { ...t, to }; groups.push(g); by.set(t.label, g); } } // two with the same words are one
  for (const g of groups) for (const j of g.to) ends.has(j) ? ends.get(j).push(g) : ends.set(j, [g]); return { groups, ends };
}

/**
 * Where they stand: the node at the left, the ends in a fan to the right, trace by trace from the top. Right and up, in metres, the middle at 0.
 * { ends: Map(index -> [x, y]), marks: [[x, y]] for the label of each trace }. skip: nodes that stand elsewhere. high: how far two labels keep apart.
 * No more than `most` have a place: each trace gets its first one, then its second one, so that a large trace does not push the others out.
 */
export function fan(groups, skip = [], most = 16, high = 0.17) {
  const seen = new Set(skip), own = groups.map(g => g.to.filter(j => !seen.has(j) && seen.add(j))), room = own.map(() => 0); for (let left = most, more = true; left && more;) { more = false; own.forEach((l, c) => { if (left && room[c] < l.length) { room[c]++; left--; more = true; } }); }
  const list = [], of = []; own.forEach((l, c) => l.slice(0, room[c]).forEach(j => { list.push(j); of.push(c); }));
  const n = list.length, half = Math.min(46, 7 * (n - 1)) * Math.PI / 180, cols = n < 5 ? 1 : n < 13 ? 2 : 3, ends = new Map(), sum = groups.map(() => [0, 0]);
  list.forEach((j, k) => { const a = n < 2 ? 0 : half - 2 * half * k / (n - 1), R = 1.5 + (cols > 1 ? (k % cols) * 0.42 - (cols - 1) * 0.07 : 0.1), p = [-1.2 + Math.cos(a) * R * 1.12, Math.sin(a) * R * 0.86 + 0.06]; ends.set(j, p); const q = sum[of[k]]; q[0] += Math.sin(a); q[1]++; });
  const y = groups.map((g, c) => { if (sum[c][1]) return sum[c][0] / sum[c][1] * 0.62; const at = g.to.filter(j => ends.has(j)).map(j => ends.get(j)[1]); return at.length ? at.reduce((a, b) => a + b, 0) / at.length * 0.45 : 0; }), order = y.map((_, i) => i).sort((a, b) => y[b] - y[a]);
  for (let round = 0; round < 40; round++) for (let i = 1; i < order.length; i++) { const a = order[i - 1], b = order[i], d = high - (y[a] - y[b]); if (d > 1e-4) { y[a] += d / 2; y[b] -= d / 2; } } return { ends, marks: y.map(v => [-0.5 + 0.1 * Math.cos(v * 2), v]) };
}

// ---------- the skill -----------------------------------------------------------------------------
export default {
  name: 'scent', label: 'Follow the scent', icon: 'SkillScent', line: 'What carries the same traces?', rooms: ['graph'],
  how: { controller: 'Press on a node at the end of a trail to follow it, or hold up any other node', hand: 'Pinch a node at the end of a trail to follow it, or hold up any other node', mouse: 'Click a node at the end of a trail to follow it, or click any other node' },
  needs: kit => (kit.S.G.nodes.filter((_, i) => !kit.S.G.hidden[i] && !kit.S.G.grey?.[i]).length > 1 ? null : 'It needs two nodes or more on your canvas'),
  start(kit) {
    const { THREE, S } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), dark = kit.theme !== 'light', hues = (dark ? HUES : INK).map(rgb), face = createFacing(kit), mist = trails(kit, TRAILS * STRANDS), light = lights(kit, 220, { order: 0.6 }), crumbs = strips(THREE, kit.graph, 64, kit.head.pos, 3.5), still = () => !!kit.prefs.reduceMotion;
    let G = null, at = null, src = -1, why = null, path = [], now = null, tags = [], masks = null, clock = 0, t0 = 0, drawn = 0, home = null, lifted = null, front = new Set(), P = null, axes = null, count = 0; // path: the nodes that were left behind, the first one first
    const taken = new Set(), name = (i, k = 24) => short(kit.nameOf(G.nodes[i].id), k), gone = i => G.hidden[i] || G.grey?.[i];

    function load() { G = S.G; at = byNode(traces(G, kit.nameOf), G.nodes.length); }
    function from(i, i2) { lifted = null; src = i; now = scentOf(at, i); t0 = clock; tags.forEach(t => t.tag.dispose()); tags = now.groups.map((g, k) => ({ g, k, tag: createTag(kit, `${g.label}: ${g.to.length.toLocaleString('en-US')}`, { edge: (dark ? HUES : INK)[k], deg: 2 }), p: V() })); tags.forEach(t => { t.tag.mesh.material.opacity = 0; }); seat(); S.moving = true; draw(); paintMasks(); kit.touch(); if (i2 !== undefined) kit.cue(now.groups.length ? 'whoosh' : 'notch', i2); }
    /** Brings the node, the ends of its trails and the last steps out in front of the graph. */
    function seat() {
      const lo = [9, 9, 9], hi = [-9, -9, -9], p = S.rest; for (let i = 0; i < G.nodes.length; i++) if (!gone(i)) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[i * 3 + c]); hi[c] = Math.max(hi[c], p[i * 3 + c]); }
      const C = v.set(...lo.map((x, c) => (x + hi[c]) / 2)).clone(); kit.graph.updateWorldMatrix(true, false); face.update(); const away = face.at(C), near = Math.max(...hi.map((x, c) => x - lo[c])) * 0.22, size = clamp((away - 0.4) / 2.7, 0.45, 1), out = clamp(Math.max(near, away * 0.16), 0, Math.max(0, away - 1.1 / kit.pose.scale)); C.addScaledVector(face.f, out); axes = { C, r: face.r.clone(), u: face.u.clone(), size };
      P = Float32Array.from(p); const put = (i, x, y) => { w.copy(C).addScaledVector(axes.r, x * size).addScaledVector(axes.u, y * size).toArray(P, i * 3); }, last = path.slice(-4).reverse(), L = fan(now.groups, last); front = new Set([...L.ends.keys(), ...last.filter(i => now.ends.has(i))]); for (const [j, [x, y]] of L.ends) put(j, x, y); last.forEach((i, k) => { put(i, -1.32 - 0.1 * k, -0.34 * (k + 1)); }); put(src, -1.2, 0); tags.forEach((t, k) => t.p.copy(C).addScaledVector(axes.r, L.marks[k][0] * size).addScaledVector(axes.u, L.marks[k][1] * size));
    }
    /** Goes to a node. An end of a trail: the way to it stays. Any other: a new trail. */
    function go(i, i2) {
      if (gone(i)) return kit.refuse('This node is filtered out', i2); if (G.nodes[i].kind === 'hub') return kit.refuse('Those nodes are not on your canvas', i2); if (i === src) { from(i, i2); return; } why = null; const old = path.lastIndexOf(i); if (old >= 0) path = path.slice(0, old); else if (now?.ends.has(i)) path.push(src); else path = []; if (path.length > 30) path.shift(); kit.say(''); from(i, i2 || {});
    }
    function back(i2) { if (!path.length) return false; why = null; from(path.pop(), i2 || {}); return true; }
    const next = () => { for (const g of now.groups) for (const j of g.to) if (!path.includes(j) && at[j].length > 1 && !gone(j) && !isHolder(G.nodes[j])) return j; return -1; };
    function keep() { const ids = [...new Set([...path, src, ...now.ends.keys()])].map(i => G.nodes[i].id), text = `Selected the trail: ${plural(ids.length, 'node')}`; kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 5000 }); }

    /** The trails: the strongest trace first, and each end in the colour of its trace. */
    function draw() {
      const p = S.pos, A = [p[src * 3], p[src * 3 + 1], p[src * 3 + 2]]; let n = 0, k = 0; face.update(); face.at(v.fromArray(A)); const U = axes.u;
      now.groups.forEach((g, c) => g.to.forEach((j, m) => {
        if (k >= TRAILS || !front.has(j)) return; k++; const B = [p[j * 3], p[j * 3 + 1], p[j * 3 + 2]], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d) || 1e-6, r = Math.min(kit.view.radius(j) * 0.9, l * 0.3), end = B.map((x, q) => x - d[q] / l * r), rise = d[0] * U.x + d[1] * U.y + d[2] * U.z, side = (rise >= 0 ? 1 : -1) * (0.05 + 0.03 * ((c + m) % 3)) * l + rise * 0.12, up = [U.x, U.y, U.z].map(u => u * side);
        for (let s = 0; s < STRANDS; s++) mist.put(n++, { from: A, to: end, bow: up, color: hues[c], alpha: s ? 0.24 + 0.12 * g.power : 0.5 + 0.4 * g.power, wide: (0.007 + 0.02 * g.power ** 2) * (s ? 1.9 : 1), seed: j * 1.7 + s * 2.1, wave: s ? 0.045 : 0.012, at: 0.1 * c + 0.03 * Math.min(m, 10) });
      })); mist.done(n); count = k;
      n = 0; const r0 = kit.view.radius(src); light.put(n++, ...A, Math.max(0.16, r0 * 6), hues[0], dark ? 0.6 : 0.35, GLOW); light.put(n++, ...A, r0 * 1.75, [1, 1, 1].map(x => (dark ? x : 0.2)), 0.95, RING); for (const [j, gs] of now.ends) { if (n > 200) break; if (!front.has(j)) continue; const c = now.groups.indexOf(gs[0]), q = j * 3, r = kit.view.radius(j); light.put(n++, p[q], p[q + 1], p[q + 2], r * 3.2, hues[c], 0.35, GLOW); light.put(n++, p[q], p[q + 1], p[q + 2], r * 1.7, hues[c], 1, RING); } light.done(n);
      crumbs.begin(); const line = [...path, src]; for (let i = 1; i < line.length; i++) { const a = line[i - 1] * 3, b = line[i] * 3; crumbs.add([p[a], p[a + 1], p[a + 2]], [p[b], p[b + 1], p[b + 2]], dark ? [0.95, 0.97, 1] : [0.2, 0.25, 0.3], 0.0045, 0.35 + 0.5 * i / line.length, 0.35 + 0.5 * (i + 1) / line.length); } crumbs.end();
    }
    function paintMasks() {
      const n = G.nodes.length, lit = new Uint8Array(n), one = new Uint8Array(n), halo = new Uint8Array(n); one[src] = 1; for (const i of path) lit[i] = halo[i] = 1; lit[src] = 1; let k = 0; for (const j of front) { lit[j] = 1; if (k++ < NAMES) halo[j] = 1; }
      masks = { selNodes: one, halo, dim: Uint8Array.from(lit, x => 1 - x), selCurves: null, haloCurves: null, pathCurves: null, dimCurves: new Uint8Array(G.curves.length).fill(1) }; kit.repaint();
    }
    load(); { const id = S.sel.nodes.has(S.sel.last?.id) ? S.sel.last.id : [...S.sel.nodes][0], i = id == null ? -1 : G.index.get(id) ?? -1, b = bestStart(G, at); if (i >= 0 && !gone(i) && G.nodes[i].kind !== 'hub') from(i); else if (b) { why = b.why; from(b.i); } else from(G.nodes.findIndex((_, k) => !gone(k))); } const bring = putAway(kit); // the panel of the selection takes a third of the view
    function drop() { lifted = null; P.set(home, src * 3); kit.touch(); }
    return {
      get rate() { return lifted ? 20 : 7; }, positions: () => P,
      frame(dt) {
        clock += dt; mist.now = still() ? 9 : clock - t0; if (S.moving || lifted) { draw(); drawn = clock; } else if (clock - drawn < 0.3) draw();
        face.update(); for (const t of tags) { const a = still() ? 1 : clamp((clock - t0 - 0.35 - 0.1 * t.k) * 4, 0, 1); t.tag.mesh.material.opacity = lifted ? 0 : a; t.tag.mesh.visible = !lifted && a > 0; t.tag.place(face, t.p); }
      },
      intent(i) {
        const k = ['node', 'badge'].includes(i.hit?.on) ? G.index.get(i.hit.id) ?? -1 : -1;
        if (i.type === 'drag') { // held up: the node comes along with the hand, and the scent streams from it
          if (i.phase === 'start') { if (i.verb !== 'node' && i.verb !== 'badge') return false; taken.add(i.id); if (k >= 0 && !gone(k) && G.nodes[k].kind !== 'hub') { if (k !== src) go(k, i); home = Array.from(P.subarray(src * 3, src * 3 + 3)); lifted = { id: i.id, far: Math.max(0.6, i.hit.dist || 1.5) }; } return true; }
          if (!taken.has(i.id)) return false; if (i.phase !== 'move') { taken.delete(i.id); if (lifted?.id === i.id) drop(); return true; } if (lifted?.id === i.id && i.ray) { const s = lifted; s.far += (Math.max(0.75, s.far * 0.55) - s.far) * 0.04; w.fromArray(i.ray.o).addScaledVector(v.fromArray(i.ray.d), s.far); kit.inGraph(w, w); P[src * 3] = w.x; P[src * 3 + 1] = w.y; P[src * 3 + 2] = w.z; } return true;
        }
        if (i.type === 'menu' || i.type === 'tap') { const s = kit.source(i.src); if (k >= 0 && !(s && bareFist(kit, s))) go(k, i); return true; } return false;
      },
      paint(shown) { if (G === S.G && masks) Object.assign(shown, masks); },
      undo() { return back(); }, uses: id => false,
      bar() {
        const n = now.ends.size, far = next(), g = now.groups[0], keys = [{ id: 'follow', label: 'Strongest', icon: 'ChevronRight', tip: 'Go on along the strongest trail', off: far < 0 ? 'No trail leads further' : null, do: () => { const j = next(); if (j >= 0) go(j); } }, { id: 'back', label: 'Back', icon: 'ArrowLeft', tip: 'One step back on the trail', off: path.length ? null : 'This is where the trail starts', do: () => back() }, { id: 'keep', label: 'Keep the trail', icon: 'Check', tip: 'Select where you came along, and all that shares a trace with this node', off: n ? null : 'There is no trail to keep', do: keep }];
        if (!n) return { text: `${name(src)} leaves no trace`, sub: 'Nothing else on your canvas shares one', keys };
        return { text: `${n.toLocaleString('en-US')} ${n === 1 ? 'shares' : 'share'} a trace with ${name(src, 13)}`, sub: why ? `${why}. Follow a thick trail` : path.length ? `Step ${path.length + 1}. ${n === 1 ? 'Its' : 'The rarest'} trace: ${g.label.replace(/^S/, 's').replace(/^L/, 'l').replace(/^N/, 'n')}` : n > front.size ? `${front.size} of them stand in front of you` : 'On your canvas. Follow a thick trail', keys };
      },
      changed(g, same) { const id = G.nodes[src]?.id, old = path.map(i => G.nodes[i]?.id); load(); const i = G.index.get(id); if (i === undefined || gone(i)) return false; path = old.map(x => G.index.get(x)).filter(x => x !== undefined); from(i); return true; },
      /** For the tests. */
      state: () => ({ src, id: G.nodes[src].id, why, path: [...path], groups: now.groups.map(g => ({ label: g.label, kind: g.kind, value: g.value, to: g.to, power: g.power, more: g.more })), ends: [...now.ends.keys()], front: [...front], trails: count, lifted: !!lifted, next: next(), age: clock - t0 }),
      stop() { bring(); tags.forEach(t => t.tag.dispose()); mist.dispose(); light.dispose(); crumbs.mesh.removeFromParent(); crumbs.mesh.geometry.dispose(); crumbs.mesh.material.dispose(); },
    };
  },
};
