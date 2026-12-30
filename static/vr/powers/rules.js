// Rule finder: a few nodes are picked, and the fewest yes/no questions that tell them from all the others stand as gates in space.
// All nodes fly at them, one gate after the other. What comes out at the end is the picked ones, and sometimes one that was missed.
// It is a small decision tree that only follows its "yes" side, so the rule can be said in one sentence.
import '../powers.js';
import { exposure, isAdmin, isData, isFinding, isHolder, isIdentity, isKey, owners } from './_facts.js';
import { bareFist, short, strips } from './_fx.js';
import { rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';
import { createStage, plain, plural, random, smooth } from './_stage.js';

const GATES = 3, BEAM = 28, MOST = 1600, GATHER = 0.8, EACH = 1.7, FLY = 0.85, SPREAD = 0.65, WAIT = 1.3; // seconds: all nodes come together, one gate, one flight, from the first to the last start, and how long after a pick it looks for the rule
const LEAN = 0.36; // how far a gate is turned to the wearer, so that one sees through it
const YOURS = '#38c7b4', MISSED = '#ffab40', REST = { dark: '#59626d', light: '#b3bac2' };

// ---------- questions about a node: pure -------------------------------------------------
const SKIP = /^_ont_source$|(^|_)(id|ids|arn|arns|uri|url|name|names|hash|sha\d*|digest|etag|fingerprint|description|title|email|key|token|serial|address|addresses|cidr|dns|hostname|path|lastupdated|firstseen|timestamp|version)$|id$|arn$|^_module|date|time|_at$|^firstseen$|^lastupdated$|username|user_name|value$/i;
const wordOf = k => { const s = plain(String(k).replace(/^_ont_/, '')).toLowerCase().replace(/([a-z]{3})(state|status|type|enabled|mode|class)$/, '$1 $2'); return s.charAt(0).toUpperCase() + s.slice(1); };
const said = v => (v === true ? 'yes' : v === false ? 'no' : typeof v === 'number' ? String(v) : typeof v === 'string' && v.trim() && v.length <= 32 && !/^(arn:|https?:|\d{4}-\d\d|\d+\.\d+\.\d+)/.test(v) ? v.trim() : null);
/** Every question that has both answers here: [{ q, a, key, yes: byte per node, n, cost }]. nameOf(i): the name of a node. leave(key): true for a question that must not be asked. */
export function questions(G, { nameOf = i => G.nodes[i].id, leave = () => false } = {}) {
  const n = G.nodes.length, all = new Map(), live = i => !G.hidden[i] && G.nodes[i].kind !== 'hub', put = (id, i, make) => { let f = all.get(id); if (!f) { f = { ...make(), yes: new Uint8Array(n), n: 0 }; all.set(id, f); } if (!f.yes[i]) { f.yes[i] = 1; f.n++; } };
  const own = owners(G), near = Array.from({ length: n }, () => new Set()); G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k] || !live(c.a) || !live(c.b)) return; near[c.a].add(c.b); near[c.b].add(c.a); }); let total = 0, asked = 0; const known = new Map();
  for (let i = 0; i < n; i++) {
    if (!live(i)) continue; total++; const d = G.nodes[i], p = d.props || {}, fact = (key, q, on, cost = 0) => { if (on === true) put('fact:' + key, i, () => ({ q, a: 'yes', key, cost })); };
    put('type:' + d.category, i, () => ({ q: 'Type', a: plain(d.category), key: 'type', cost: 0 })); if (exposure(p) !== null) asked++; fact('exposed', 'Open to the internet', exposure(p)); fact('admin', 'Admin by name or flag', isAdmin(d)); fact('identity', 'User, role or group', isIdentity(d), 0.004); fact('data', 'Holds data', isData(d), 0.004); fact('finding', 'Is a finding', isFinding(d), 0.004); fact('key', 'Is a key or secret', isKey(d), 0.004);
    if (own[i] === null) put('fact:owner', i, () => ({ q: 'Owner', a: 'none', key: 'owner', cost: 0 }));
    const told = new Set(); for (const [k, v] of Object.entries(p)) { if (SKIP.test(k)) continue; const s = said(v), word = wordOf(k); if (s === null) continue; if (!told.has(word)) { told.add(word); known.set(word, (known.get(word) || 0) + 1); } put(`prop:${word}:${s}`, i, () => ({ q: word, word, a: short(s, 24), key: k, cost: k.startsWith('_ont_') ? 0.012 : 0.01 })); }
    const cats = new Set(); for (const j of near[i]) { const t = G.nodes[j]; if (!cats.has(t.category)) { cats.add(t.category); put('to:' + t.category, i, () => ({ q: 'Linked to', a: plain(t.category), key: 'link', cost: 0.006 })); } if (near[j].size > 2) put('at:' + j, i, () => ({ q: 'Linked to', a: short(nameOf(j), 24), key: 'link', cost: 0.014, at: j })); }
    for (const least of [2, 3, 5, 10]) if (near[i].size >= least) put('links:' + least, i, () => ({ q: 'Links', a: `${least} or more`, key: 'links', cost: 0.012 }));
  }
  for (const f of all.values()) f.unsure = f.key === 'exposed' ? asked < total : f.word ? known.get(f.word) < total : false; // a no is no answer for those that say nothing
  const seen = new Map(), out = []; for (const f of [...all.values()].sort((a, b) => a.cost - b.cost)) { if (f.n >= total || leave(f)) continue; const h = f.yes.join(''); if (seen.has(h)) continue; seen.set(h, f); out.push(f); } return out;
}
/** For a yes or no: what it says, and whether those that say nothing pass too. */
const yes = g => (g.a === 'yes') !== !!g.not, orNot = g => (g.not && g.unsure ? ' or unknown' : '');
const NONE = { 'User, role or group': 'no user, role or group', 'Holds data': 'holds no data', 'Is a finding': 'no finding', 'Is a key or secret': 'no key or secret' };
/** What stands on the gate. */
export const gateText = g => (g.a === 'yes' || g.a === 'no' ? `${g.q}: ${yes(g) ? 'yes' : 'no'}${orNot(g)}` : g.a === 'none' ? `${g.q}: ${g.not ? 'known' : 'not known'}` : g.not ? g.q === 'Linked to' ? `Not linked to: ${g.a}` : g.q === 'Links' ? `Links: fewer than ${parseInt(g.a, 10)}` : `${g.q}: not ${g.a}` : `${g.q}: ${g.a}`);
/** The same in a sentence: 'EC2 Instance, linked to Subnet, not encrypted'. The type comes first. */
export function ruleText(gates) {
  const no = g => (g.not ? 'not ' : ''), low = s => s.charAt(0).toLowerCase() + s.slice(1);
  return gates.slice().sort((a, b) => (b.q === 'Type') - (a.q === 'Type')).map(g => (g.q === 'Type' ? no(g) + g.a : g.q === 'Linked to' ? `${no(g)}linked to ${g.a}` : g.q === 'Links' ? (g.not ? `fewer than ${parseInt(g.a, 10)} links` : `${g.a} links`) : g.q === 'Owner' ? (g.not ? 'with an owner' : 'no known owner') : g.a === 'yes' || g.a === 'no' ? orNot(g) ? `${low(g.q)}: ${yes(g) ? 'yes' : 'no'}${orNot(g)}` : yes(g) ? low(g.q) : NONE[g.q] || `not ${low(g.q)}` : `${low(g.q)} ${no(g)}${g.a}`)).join(', ');
}

// ---------- the rule: pure -------------------------------------------------------------------
const bits = (n, on) => { const b = new Uint32Array(Math.ceil(n / 32)); for (let i = 0; i < n; i++) if (on(i)) b[i >> 5] |= 1 << (i & 31); return b; };
const kept = new WeakMap(), bothOf = (f, live, L) => { let k = kept.get(f); if (!k || k.live !== live) { const b = bits(live.length, i => live[i] && !!f.yes[i]); kept.set(f, k = { live, b, no: b.map((x, w) => ~x & L[w]) }); } return k; }; // many groups are tried at the start, with the same questions
const count = x => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
/**
 * The best short rules for the picked nodes: [{ gates: [{ q, a, not, yes }], left: how many pass each gate, hit, extra, lost, score }].
 * picked, live: a byte for each node. It tries the best few beginnings side by side, so a weak first question may still win.
 */
export function findRules(list, picked, live, most = 8) {
  const n = picked.length, P = bits(n, i => picked[i] && live[i]), L = bits(n, i => live[i]), W = P.length; let want = 0; for (const x of P) want += count(x); if (!want) return []; const need = want <= 4 ? want : Math.ceil(want * 0.75);
  const asks = []; for (const f of list) for (const not of [false, true]) { const b = not ? bothOf(f, live, L).no : bothOf(f, live, L).b; let hit = 0; for (let w = 0; w < W; w++) hit += count(b[w] & P[w]); if (hit >= need) asks.push({ f, not, b, at: asks.length, cost: f.cost + (not ? 0.07 : 0) }); }
  if (asks.length > MOST) asks.length = MOST; let beam = [{ b: L, use: [], cost: 0, score: 0 }]; const done = [], known = new Set();
  for (let depth = 0; depth < GATES; depth++) {
    const next = []; for (const s of beam) { let was = 0; for (let w = 0; w < W; w++) was += count(s.b[w]); for (const a of asks) {
      if (s.use.some(x => x === a || x.f.key === 'type' && a.f.key === 'type')) continue; let hit = 0, all = 0; for (let w = 0; w < W; w++) { const x = s.b[w] & a.b[w]; if (!x) continue; all += count(x); const y = x & P[w]; if (y) hit += count(y); } if (hit < need || all >= was) continue;
      const cost = s.cost + a.cost + 0.045, score = 2 * hit / (hit + (all - hit) + want) - cost; if (score > s.score + 0.005) next.push({ s, a, hit, all, cost, score });
    } }
    next.sort((x, y) => y.score - x.score); beam = []; for (const c of next) { const use = [...c.s.use, c.a], id = use.map(a => a.at).sort((x, y) => x - y).join(); if (known.has(id)) continue; known.add(id); const s = { b: c.s.b.map((x, w) => x & c.a.b[w]), use, cost: c.cost, score: c.score, hit: c.hit, all: c.all }; beam.push(s); done.push(s); if (beam.length >= BEAM) break; } if (!beam.length) break;
  }
  done.sort((x, y) => y.score - x.score); const out = [], used = new Set(), given = new Set(), others = L.reduce((x, y) => x + count(y), 0) - want; for (const s of done) { if (s.all - s.hit > others * 0.5) continue; /* most of the others pass too: that says nothing about the picked ones */ // another rule asks another first thing: a rule with one more word is no news
    for (let k = s.use.length; k-- > 0 && s.use.length > 1;) { const rest = s.use.filter((_, j) => j !== k); let all = 0; for (let w = 0; w < W; w++) { let x = L[w]; for (const a of rest) x &= a.b[w]; all += count(x); } if (all === s.all) s.use = rest; } /* a gate that stops nobody is no part of it */ const id = s.use.map(a => a.at).sort((x, y) => x - y).join(); if (given.has(id)) continue; given.add(id);
    const fresh = s.use.filter(a => !used.has(a.f)); if (out.length && !fresh.length || out.length && s.score < out[0].score * 0.45) continue; s.use.forEach(a => used.add(a.f)); const size = a => a.b.reduce((x, y) => x + count(y), 0), gates = s.use.slice().sort((a, b) => size(b) - size(a)); // the wide gate first
    const now = L.slice(), left = gates.map(a => { let all = 0; for (let w = 0; w < W; w++) { now[w] &= a.b[w]; all += count(now[w]); } return all; }); out.push({ gates: gates.map(a => ({ q: a.f.q, a: a.f.a, key: a.f.key, not: a.not, unsure: a.f.unsure, yes: a.f.yes })), left, hit: s.hit, extra: s.all - s.hit, lost: want - s.hit, score: s.score }); if (out.length >= most) break;
  } return out;
}
export const passes = (g, i) => !!g.yes[i] !== g.not;
/** '9 left: your 8, and 1 you missed'. mine: how the picked ones are called when the wearer did not pick them. */
export function leftText(rule, want, auto = null) {
  const all = rule.hit + rule.extra, whose = auto ? (rule.lost ? `${rule.hit} of the ${want}` : `the ${want}`) : rule.lost ? `${rule.hit} of your ${want}` : want === 1 ? 'yours' : `your ${want}`; return rule.extra ? `${all} left: ${whose}, and ${rule.extra} ${auto ? 'more like them' : 'you missed'}` : `Just ${whose}, and no other`;
}

// ---------- where to begin: pure --------------------------------------------------------------
const START = [['open to the internet', n => exposure(n.props) === true, /^exposed$|public|expos|internet|scheme|anonym|endpoint/i], ['with admin rights', n => isAdmin(n), /^admin$|admin/i], ['with no known owner', (n, i, own) => own[i] === null && !isHolder(n), /^owner$|^link|account|project/i], ['that are findings', n => isFinding(n), /^finding$/i], ['that hold data', n => isData(n), /^data$/i], ['that are keys', n => isKey(n), /^key$/i]];
/**
 * The first group, when nobody picked one: nodes of one type that are open to the internet, or admins, and so on, whichever a rule tells best
 * from the rest. { label, leave, picked, rules }. The question that makes the group is not asked: the answer would be the question.
 */
export function firstGroup(G, live, ask) {
  let best = null, most = -1; const own = owners(G), N = live.reduce((a, b) => a + b, 0), size = new Map(); G.nodes.forEach((d, i) => { if (live[i]) size.set(d.category, (size.get(d.category) || 0) + 1); });
  const look = (label, leave, ids, more) => { const picked = new Uint8Array(G.nodes.length); for (const i of ids) picked[i] = 1; const worth = r => r.score + (r.gates.length > 1 ? 0.15 : 0) + (r.extra && r.extra <= 3 ? 0.18 : 0), rules = findRules(ask(leave), picked, live).sort((a, b) => worth(b) - worth(a)); if (!rules.length) return; /* two gates, and one more that looks like them, show best what this does */ const good = worth(rules[0]) + more; if (good > most) { most = good; best = { label, leave, picked, rules }; } };
  START.forEach(([label, is, leave], rank) => { const by = new Map(); G.nodes.forEach((d, i) => { if (live[i] && is(d, i, own)) by.set(d.category, [...(by.get(d.category) || []), i]); }); for (const [c, ids] of [...by].sort((a, b) => b[1].length - a[1].length).slice(0, 5)) if (ids.length > 1 && ids.length < N * 0.5) look(`${plain(c)} nodes ${label}`, leave, ids, -0.04 * rank - (ids.length === size.get(c) ? 0.3 : 0)); });
  if (!best) for (const [c, k] of [...size].sort((a, b) => b[1] - a[1])) if (k > 1 && k < N) { look(`${plain(c)} nodes`, /^type$/i, [...live.keys()].filter(i => live[i] && G.nodes[i].category === c), 0); if (best) break; }
  return best;
}
/** A cloud of n places about 0: discs behind each other, each one filled like a sunflower. [[x, y, z]], and how wide it is. gap: from one place to the next. */
export function cloud(n, gap, high = Infinity) { const c = gap * 0.58; let layers = n > 70 ? 2 : 1; while (layers < 7 && c * Math.sqrt(n / layers) > high) layers++; const per = Math.ceil(n / layers), at = []; for (let i = 0; i < n; i++) { const k = Math.floor(i / layers), z = i % layers, r = c * Math.sqrt(k + 0.5), a = k * 2.399963 + z * 0.8; at.push([Math.cos(a) * r, Math.sin(a) * r, -z * gap * 1.6]); } return { at, half: c * Math.sqrt(per) + gap * 0.4 }; }

export default {
  name: 'rules', label: 'Rule finder', icon: 'SkillRules', line: 'What do these few have in common?', rooms: ['graph'],
  how: { controller: 'Pull the trigger on a few nodes that feel alike, and the gates show what they share', hand: 'Pinch a few nodes that feel alike, and the gates show what they share', mouse: 'Click a few nodes that feel alike, and the gates show what they share' },
  needs: kit => (kit.S.G.nodes.filter((d, i) => !kit.S.G.hidden[i] && d.kind !== 'hub').length < 3 ? 'It needs at least 3 nodes on your canvas' : null),
  start(kit) {
    const { THREE, S, view } = kit, stage = createStage(kit), face = createFacing(kit), v = new THREE.Vector3(), w = new THREE.Vector3(), still = () => !!kit.prefs.reduceMotion;
    let G = null, live = null, asks = null, home = null, out = null, picked = null, auto = null, none = 0, rules = [], which = 0, run = null, clock = 0, due = 0; const tags = [], rings = strips(THREE, kit.graph, 400, face.head, 4);
    const total = () => live.reduce((a, b) => a + b, 0), want = () => picked.reduce((a, b) => a + b, 0), rule = () => rules[which] || null;
    const leaveOut = re => asks.filter(f => !re?.test(f.key));
    function load() { G = S.G; live = Uint8Array.from(G.nodes, (d, i) => (G.hidden[i] || G.grey?.[i] || d.kind === 'hub' ? 0 : 1)); asks = questions(G, { nameOf: i => kit.nameOf(G.nodes[i].id) || G.nodes[i].id }); if (home) return; home = stage.fill(S.rest, G.nodes.map((_, i) => i).filter(i => !G.hidden[i]), (stage.box.l + stage.box.r) / 2, (stage.box.b + stage.box.t) / 2, 0.6, 0.36); out = Float32Array.from(home); }
    const wipe = () => { for (const t of tags) t.tag.dispose(); tags.length = 0; };
    /** p: a place in the graph. up: moves it by its own height, for a word that stands above or below. */
    const word = (text, p, edge, at, deg = 2.1) => tags.push({ tag: createTag(kit, text, { edge, deg }), p, at, down: false });

    /** Where the gates and the clouds stand for this rule. */
    function plan() {
      const r = rule(); wipe(); if (!r) { run = null; colors(); return; } const { box } = stage, K = r.gates.length, W = (box.r - box.l) * stage.far, high = (box.t - box.b) * stage.far * 0.4, ids = [...live.keys()].filter(i => live[i]), sizes = ids.map(i => view.radius(i)).sort((a, b) => a - b), rad = (sizes[Math.floor(sizes.length * 0.8)] || 0.02) * stage.scale;
      const deep = new Uint8Array(G.nodes.length); for (const i of ids) while (deep[i] < K && passes(r.gates[deep[i]], i)) deep[i]++; // how many gates it gets through
      const at = Array.from({ length: K + 1 }, (_, k) => ids.filter(i => deep[i] >= k)), gapOf = n => rad * (n <= 4 ? 6 : n <= 14 ? 4.8 : n <= 40 ? 3.6 : 2.7), R = Math.min(0.42, high * 0.95), lane = R * LEAN * 2 + 0.08; let clouds, need, small = 1; for (let t = 0; t < 8; t++) { clouds = at.map(l => cloud(l.length, gapOf(l.length) * small, Math.min(high, W * 0.17))); need = clouds.reduce((a, c) => a + c.half * 2, 0) + lane * K; if (need <= W) break; small *= 0.9; }
      const air = Math.min(0.4, Math.max(0, W - need) / (K * 2 + 0.5)); let x = -(need + air * K * 2) / 2; const mid = (box.l + box.r) / 2 * stage.far, my = (box.t + box.b) / 2 + 0.01, mids = [], doors = []; clouds.forEach((c, k) => { x += c.half; mids.push(x + mid); x += c.half; if (k < K) { x += air + lane / 2; doors.push(x + mid); x += lane / 2 + air; } });
      const spot = (k, p) => stage.at((mids[k] + p[0]) / stage.far, my + p[1] / stage.far, 0, new THREE.Vector3()).addScaledVector(stage.f, stage.size(p[2])), slot = at.map((l, k) => { const rnd = random(7 + k), order = l.map(i => [k === K ? picked[i] : rnd(), i]).sort((a, b) => a[0] - b[0]), m = new Map(); order.forEach(([, i], j) => m.set(i, spot(k, clouds[k].at[j]))); return m; }); // the missed ones in the middle
      const gates = doors.map((d, k) => ({ g: r.gates[k], mid: stage.at(d / stage.far, my, 0), R: stage.size(R), t: GATHER + k * EACH, glow: 0 })), way = new Map(), rnd = random(3);
      for (const i of ids) { const legs = [{ a: v.fromArray(out, i * 3).toArray(), b: slot[0].get(i).toArray(), t: 0, d: GATHER }]; for (let k = 0; k < deep[i]; k++) { const h = gates[k], n = at[k + 1].length, a = slot[k].get(i), b = slot[k + 1].get(i), c = h.mid.clone().addScaledVector(stage.u, (rnd() - 0.5) * h.R).addScaledVector(stage.f, (rnd() - 0.5) * h.R * 0.5); c.multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(b, -0.5); legs.push({ a: a.toArray(), c: c.toArray(), b: b.toArray(), t: h.t + (n > 1 ? rnd() * SPREAD : 0.2), d: FLY, k }); } way.set(i, legs); }
      gates.forEach((h, k) => { const top = h.mid.clone().addScaledVector(stage.u, h.R), low = h.mid.clone().addScaledVector(stage.u, -h.R); word(short(gateText(h.g), 36), { p: top, by: K > 2 && k % 2 ? 0.105 : 0.045 }, '#2dd4bf', h.t - 0.3, 2.4); word(`${r.left[k].toLocaleString('en-US')} left`, { p: low, by: -0.045 }, '#7b838d', h.t + FLY * 0.6); });
      const row = my + R / stage.far + (K > 2 ? 0.21 : 0.16); word(auto ? `${want()} ${short(auto.label, 44)}` : `${plural(ids.length, 'node')}, ${want()} ${want() === 1 ? 'is yours' : 'are yours'}`, { p: stage.at(Math.max(box.l + 0.12, mids[0] / stage.far), row), by: 0 }, YOURS, 0.3); // both stand higher than the words of the gates, so that they do not meet
      word(leftText(r, want(), auto), { p: stage.at(Math.min(box.r - 0.1, mids[K] / stage.far), row), by: 0 }, r.extra ? MISSED : YOURS, GATHER + K * EACH - 0.5, 2.3);
      run = { r, K, gates, way, deep, t: still() ? 1e3 : 0, end: GATHER + K * EACH + 0.2, over: false, heard: -1, others: ids.filter(i => deep[i] === K && !picked[i]) }; colors(); if (!still()) kit.cue('whoosh');
    }
    /** Yours, the missed ones once they are through, and grey for the rest. While nodes are picked the graph keeps its own colours. */
    function colors() { if (!run) { kit.tint(null); kit.repaint(); return; } const rest = REST[kit.theme] || REST.dark, late = run.over || still(); const miss = new Set(late ? run.others : []); kit.tint(G.nodes.map((_, i) => (!live[i] ? null : picked[i] ? YOURS : miss.has(i) ? MISSED : rest))); kit.repaint(); }
    function solve() { due = 0; which = 0; rules = want() >= 2 ? findRules(auto ? leaveOut(auto.leave) : asks, picked, live) : []; plan(); kit.touch(); }
    function finish() { const r = run.r; run.over = true; colors(); kit.cue(r.extra ? 'arrive' : 'select'); kit.say({ text: auto && none ? `No short rule fits the ${none} you selected. The gates show an example: ${want()} ${auto.label}.` : `${auto ? `The ${want()} ${auto.label}` : `Your ${want()}`}: ${ruleText(r.gates)}. ${leftText(r, want(), auto)}.`, ms: 9000 }); kit.touch(); }
    /** The first one that is picked takes the place of the example: nobody asked for those. */
    function toggle(i, src) { if (!live[i]) return kit.refuse('This one is a bundle or is filtered out', { src }); picked = auto ? new Uint8Array(G.nodes.length) : Uint8Array.from(picked); auto = null; picked[i] ^= 1; kit.cue('select', { src }); due = want() >= 2 ? clock + WAIT : 0; if (want() < 2 && run) { rules = []; wipe(); run = null; } colors(); kit.touch(); }
    function begin() {
      load(); const chosen = Uint8Array.from(G.nodes, (d, i) => (live[i] && S.sel.nodes.has(d.id) ? 1 : 0)); picked = chosen; const k = want(); if (k >= 2 && k < total()) { solve(); if (rules.length) return; none = k; }
      example();
    }
    function example() {
      const first = firstGroup(G, live, re => leaveOut(re)); if (first) { picked = first.picked; rules = first.rules; auto = { label: first.label, leave: first.leave }; plan(); } else picked = new Uint8Array(G.nodes.length); colors();
    }
    function clear() { auto = null; none = 0; picked = new Uint8Array(G.nodes.length); rules = []; which = 0; due = 0; wipe(); run = null; colors(); kit.say(''); kit.cue('clear'); kit.touch(); }
    function keep() { const r = run.r, ids = G.nodes.filter((_, i) => run.deep[i] === run.K && live[i]).map(n => n.id), text = `Selected ${plural(ids.length, 'node')}: ${ruleText(r.gates)}`; kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text, ms: 6000 }); }
    face.update(); begin();

    function move(dt) {
      if (!run) { const k = still() ? 1 : 1 - Math.exp(-dt * 5); for (let i = 0; i < out.length; i++) out[i] += (home[i] - out[i]) * k; return; }
      run.t += dt; const t = run.t; for (const h of run.gates) h.glow = Math.max(0, h.glow - dt * 2.5); if (run.settled) return;
      for (const [i, legs] of run.way) { let l = legs[0]; for (let k = 1; k < legs.length; k++) if (t >= legs[k].t) l = legs[k]; const raw = Math.min(1, (t - l.t) / l.d), s = smooth(raw), q = 1 - s, o = i * 3; for (let x = 0; x < 3; x++) out[o + x] = l.c ? l.a[x] * q * q + l.c[x] * 2 * q * s + l.b[x] * s * s : l.a[x] * q + l.b[x] * s; if (l.c && raw > 0.35 && raw < 0.65) run.gates[l.k].glow = 1; }
      const k = run.gates.findIndex((h, j) => j > run.heard && t >= h.t + FLY * 0.5); if (k >= 0 && !still()) { run.heard = k; kit.cue('hop', {}, { pitch: k / 3 }); } if (t >= run.end) { run.settled = true; if (!run.over) finish(); }
    }
    function draw() {
      face.update(); rings.begin(); if (run) { const acc = rgb(kit.theme === 'light' ? '#148f8a' : '#2dd4bf'), side = v, N = 44; for (const h of run.gates) { face.at(h.mid); side.copy(face.f).multiplyScalar(Math.sqrt(1 - LEAN * LEAN)).addScaledVector(face.r, -LEAN); const open = smooth((run.t - h.t + 0.6) / 0.5); if (open <= 0) continue; for (const [size, thick, a] of [[1, 0.0065, 0.85 + 0.15 * h.glow], [0.9, 0.0022, 0.35 + 0.6 * h.glow]]) for (let j = 0; j < N; j++) { const p = j / N * Math.PI * 2, q = (j + 1) / N * Math.PI * 2, R = h.R * size * open; const A = w.copy(h.mid).addScaledVector(stage.u, Math.cos(p) * R).addScaledVector(side, Math.sin(p) * R).toArray(), B = w.copy(h.mid).addScaledVector(stage.u, Math.cos(q) * R).addScaledVector(side, Math.sin(q) * R).toArray(); rings.add(A, B, acc, stage.size(thick), a * open); } } } rings.end();
      const t = run?.t ?? 0; for (const x of tags) { const a = Math.min(1, Math.max(0, (t - x.at) / 0.25)); x.tag.mesh.visible = a > 0; if (!a) continue; x.tag.mesh.material.opacity = a; w.copy(x.p.p).addScaledVector(stage.u, stage.wide(x.p.by)); x.tag.place(face, w); }
    }
    return {
      rate: 60,
      /** A bare hand picks when the pinch opens, or when it wanders off while it is closed: no hand holds quite still. */
      intent(i) { if (i.type !== (i.kind === 'hand' ? 'tap' : 'press') && !(i.kind === 'hand' && i.type === 'drag' && i.phase === 'start') || !['node', 'badge'].includes(i.hit?.on)) return false; const k = G.index.get(i.hit.id); if (k === undefined) return false; const s = kit.source(i.src); if (!(s?.kind === 'hand' && bareFist(kit, s))) toggle(k, i.src); return true; },
      frame(dt) { clock += dt; if (due && clock >= due) solve(); move(dt); draw(); },
      positions: () => out,
      paint(shown) {
        if (G !== S.G) return; const n = G.nodes.length, m = G.curves.length; shown.haloCurves = shown.pathCurves = shown.selCurves = null;
        if (!run) { shown.selNodes = Uint8Array.from(picked); shown.halo = null; shown.dim = null; shown.dimCurves = null; return; }
        shown.curveHidden = new Uint8Array(m).fill(1); shown.selNodes = null; shown.halo = Uint8Array.from(picked); shown.dim = run.over ? Uint8Array.from(G.nodes, (_, i) => (run.deep[i] === run.K || picked[i] ? 0 : 1)) : new Uint8Array(n); if (run.over) for (const i of run.others) shown.halo[i] = 1;
      },
      undo() { if (!want() || auto) return false; clear(); return true; },
      bar() {
        const r = run?.r, k = want(), verb = { hand: 'Pinch', mouse: 'Click' }[kit.kind()] || 'Press'; const clearKey = { id: 'clear', label: auto ? 'Pick my own' : 'Clear', icon: auto ? 'CrosshairsGps' : 'Close', tip: 'Start again with nothing picked', off: k ? null : 'Nothing is picked', do: clear };
        if (due) return { text: `${plural(k, 'node')} picked`, sub: 'Go on, or wait for the rule', keys: [{ id: 'find', label: 'Find the rule', icon: 'Magnify', do: solve }, clearKey] };
        if (!r) return k >= 2 ? { text: 'No short rule fits them', sub: `${verb} one to drop it, or pick others`, keys: [clearKey] } : { text: k ? 'Now one or two more like it' : `${verb} 2 or more nodes that feel alike`, sub: k ? 'The rule needs at least 2' : 'It finds what only they share', keys: k ? [clearKey] : [] };
        return { text: short(ruleText(r.gates), 58), sub: auto && none ? `No short rule fits your ${none}. An example` : run.over ? r.extra && r.lost ? `${r.hit + r.extra} left on your canvas, ${r.hit} of ${auto ? 'the' : 'your'} ${k}` : `${leftText(r, k, auto)}, on your canvas` : `What do ${auto ? 'the' : 'your'} ${k} have in common?`, keys: [{ id: 'keep', label: 'Keep as selection', icon: 'Check', tip: 'Select all that pass the gates', off: run.over ? null : 'They are still flying', do: keep }, { id: 'next', label: 'Next rule', icon: 'ChevronRight', tip: 'Another way to say what they share', off: rules.length > 1 ? null : 'There is no other good rule', do: () => { which = (which + 1) % rules.length; plan(); kit.touch(); } }, clearKey] };
      },
      /** Something was hidden or came back: the rule is looked for again among what is there now. */
      changed(g, same) { if (!same) return false; const was = live, old = G.curveHidden; load(); if (live.every((x, i) => x === was[i]) && (G.curveHidden || []).every((x, k) => x === old?.[k])) return true; if (total() < 3) return false; picked = picked.map((x, i) => x & live[i]); if (auto) { auto = null; rules = []; run = null; wipe(); example(); } else if (want() >= 2) solve(); else { rules = []; run = null; due = 0; wipe(); colors(); } return true; },
      /** For the tests. */
      state: () => ({ picked: [...picked.keys()].filter(i => picked[i]), auto: auto?.label || null, over: !!run?.over, which, rules: rules.map(r => ({ text: ruleText(r.gates), left: r.left, hit: r.hit, extra: r.extra, lost: r.lost, score: r.score })), missed: run?.others || [], through: run ? [...live.keys()].filter(i => live[i] && run.deep[i] === run.K) : [], tags: tags.map(t => t.tag.text) }),
      stop() { wipe(); rings.mesh.removeFromParent(); rings.mesh.geometry.dispose(); rings.mesh.material.dispose(); kit.tint(null); },
    };
  }, loose: true,
};
