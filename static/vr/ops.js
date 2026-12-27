// Everything that changes the document of the VR page, with or without the API. It knows nothing of three, the page or
// the state object: main.js hands it an Env (interfaces, section 11). The rules and texts are those of static/app.js.
//
// One action is one undo step. It is committed when the answer is there, so a failure never has to be taken back.
// What comes later (relationships among the nodes, layout positions) joins the same step through history.amend().
// An answer is dropped when it was cancelled, or when the graph, the source or the undo position it was asked for is gone.
import { addHubs, counts, derive, evict, facets, greyItems, hiddenCount, hubId, isRealId, merge, moveBy, nodeGrey, patchNodes, remove, resetFilters,
  setAllGroups, setCategory, setEdgeGroup, setFocus, setGone, setHub, setLayout, setPins, setPositions, setQueryResult, setRange, setRule, setType, setValue, toggleGroup } from './doc.js';
import { EMPTY, inside, only } from './select.js';
import { createChoice } from './choice.js';
import { nameOfLook, ROOTED, STAR_MOST, STAR_OFF } from './panels/_looks.js';
import { redact } from './text.js';

const WAIT = 35000, QUERY_WAIT = 70000;          // ms. The server gives a read 30 s
const PAUSE = 450;                               // ms without motion after the tap that may have started this
const RADIAL_MAX = STAR_MOST, PREVIEW_ROWS = 20;
const BUSY = 'Still loading. Try again in a moment.';
const UNDO = { label: 'UNDO', run: { cmd: 'undo' } };

class Stale extends Error {}                     // the answer is no longer wanted
class Failed extends Error { constructor(e) { super(redact(e?.message || String(e))); this.reason = /headset can only read/i.test(this.message) ? 'gate' : e instanceof TypeError || ['AbortError', 'TimeoutError'].includes(e?.name) || /^No answer in time|explorer is starting/i.test(this.message) ? 'offline' : 'error'; } }

const num = n => n.toLocaleString();
const nodesText = n => `${num(n)} node${n === 1 ? '' : 's'}`, edgesText = n => `${num(n)} edge${n === 1 ? '' : 's'}`;
const sum = ({ nodes, edges }) => [nodes.length && nodesText(nodes.length), edges.length && edgesText(edges.length)].filter(Boolean).join(' and ');
const samePos = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const isRelated = t => t === 'related' || t === 'related (via unselected)';
const none = () => ({ nodes: [], edges: [] });
const no = (reason, message = null) => ({ ok: false, changed: false, added: none(), removed: none(), reason, message });
const yes = (message = null, added = none(), removed = none()) => ({ ok: true, changed: !!(added.nodes.length || added.edges.length || removed.nodes.length || removed.edges.length), added, removed, reason: null, message });
/** What a and b do not share. nodes includes hub groups. */
function diff(a, b) {
  const lost = (x, y) => (x === y ? [] : [...x.keys()].filter(k => !y.has(k)));
  const from = (x, y) => ({ nodes: [...lost(x.nodes, y.nodes), ...lost(x.hubs, y.hubs)], edges: lost(x.raw, y.raw) });
  return { added: from(b, a), removed: from(a, b) };
}

/** The working set: what is saved on the server, or chosen for this session, inside the limits of the server and of VR. */
export function applyBudget(server, vr, session) {
  const s = server || {}, pos = v => { const n = parseInt(v, 10); return n > 0 ? n : 0; };
  const top = { nodes: pos(s.max_nodes) || 2000, edges: pos(s.max_edges) || 5000, expand_limit: pos(s.expand_limit) || 50, cypher_limit: pos(s.cypher_limit) || 500 };
  const usual = { nodes: top.nodes, edges: top.edges, expand_limit: 50, cypher_limit: 500 }, cfg = (pos(s.config?.nodes) ? s.config : s.suggestion) || {};
  const max = { ...top, nodes: Math.min(top.nodes, pos(vr?.nodes) || Infinity), edges: Math.min(top.edges, pos(vr?.edges) || Infinity) }, out = {}; let cut = false;
  for (const k of Object.keys(top)) { const want = Math.min(top[k], pos(session?.[k]) || pos(cfg[k]) || usual[k]); out[k] = Math.min(want, max[k]); if (want > max[k]) cut = true; }
  return { ...out, lru: !!(session?.lru ?? cfg.lru), max, by: cut ? 'vr' : 'server', reason: cut ? `This headset shows at most ${nodesText(max.nodes)} and ${edgesText(max.edges)}.` : cfg.reason || '' };
}

export function createOps(env) {
  const { history } = env;
  let job = null;                                // the running request op
  let epoch = 0;                                 // goes up when the graph is replaced
  let shown = null, shownFor = null;
  const flying = new Set(); let order = 0;       // layouts on their way
  const props = new Map();                       // node id -> { pending } | { error }
  let counted = null, countedSeq = 0;            // the last answer of /api/neighbors
  let previewing = null;
  const choice = createChoice({ history, sel: () => env.sel(), show: id => env.looking?.(id) }); // the layout that was chosen last. The data schema uses it too

  // ---------- small helpers ----------
  const graphql = () => env.source()?.kind === 'graphql', kind = () => (graphql() ? 'graphql' : 'neo4j');
  const say = (text, more = {}) => env.say({ text, ...more });
  const nothing = (text, reason = 'nothing') => { if (text) say(text, { cue: 'refused' }); return no(reason, text || null); };
  const realIds = () => [...history.doc.nodes.keys()];
  const real = ids => [...new Set(ids || [])].filter(id => isRealId(history.doc, id));
  const picked = () => real(env.sel().nodes);
  const nameOf = id => { const doc = history.doc, d = doc.nodes.get(id) || doc.hubs.get(id); return d ? env.style.nodeCaption(d) : env.G().groups.find(g => g.id === id)?.caption || 'a node'; };
  const who = ids => (ids.length === 1 ? nameOf(ids[0]) : nodesText(ids.length));
  const stopped = b => `Stopped at the canvas budget (${num(b.nodes)} nodes, ${num(b.edges)} edges).`;
  const droppedText = n => (n ? `Dropped ${num(n)} oldest unpinned node${n === 1 ? '' : 's'}` : null);
  const join = (...parts) => parts.filter(Boolean).join(' — ');
  /** Every graph request says what is on the canvas and what the working set is, as graphBody(). */
  const body = (doc, extra) => { const b = env.budget(), c = counts(doc); return { ...extra, on_screen: { nodes: c.nodes, edges: c.edges }, budget: { nodes: b.nodes, edges: b.edges, expand_limit: b.expand_limit, cypher_limit: b.cypher_limit } }; };

  function show() {
    const label = job?.label ?? (flying.size ? 'Laying out…' : null), ids = job?.ids ?? null;
    if (label !== shown || ids !== shownFor) { shown = label; shownFor = ids; env.busy(label, ids || []); }
  }
  /** One undo step. null when next is the document as it is. */
  function commit(next, label) {
    const before = history.doc, token = history.commit(next, label, env.sel());
    return token && { token, ...diff(before, next) };
  }

  // ---------- requests ----------
  const live = me => !me.ctl.signal.aborted && me.source === env.source()?.id && history.list().at >= me.at;
  /** Runs one request op. fn gets a job with its own api(). job.after runs when the next op may start again; job.full opens "Canvas is full". */
  async function run(label, ids, prefix, fn) {
    if (job) { say(BUSY, { cue: 'refused' }); return no('busy', BUSY); }
    const ctl = new AbortController(), me = job = { label, ids, ctl, source: env.source()?.id, at: history.list().at, after: null, full: null };
    const off = new Promise((_, stop) => ctl.signal.addEventListener('abort', () => stop(new Stale()), { once: true })); off.catch(() => {});
    me.api = async (path, data, ms = WAIT) => {
      let r; try { r = await Promise.race([env.api(path, data, { ms, signal: ctl.signal }), off]); } catch (e) { throw live(me) ? new Failed(e) : new Stale(); }
      if (!live(me)) throw new Stale();
      if (!r || typeof r !== 'object') throw new Failed(new Error('The answer cannot be read.'));
      return r;
    };
    show(); let out;
    try { out = await fn(me); }
    catch (e) { out = e instanceof Stale ? no('cancelled') : failure(e, prefix); }
    finally { if (job === me) job = null; show(); }
    if (me.full) void ops.room(me.full);
    if (me.after) await me.after();
    return out;
  }
  function failure(e, prefix = '') { const text = prefix + redact(e?.message || String(e)); say(text, { ms: 4000, error: true, cue: 'refused' }); return no(e?.reason || 'error', text); }
  const full = (me, text) => { me.full = text; return no('full', text); };

  /** An API answer on the present document, with the oldest nodes dropped when the working set asks for it. */
  function take(g, { near, at, keep = [] } = {}) {
    const doc = history.doc, b = env.budget(), sent = new Set((g.nodes || []).filter(n => n && n.id != null).map(n => n.id)), known = id => doc.nodes.has(id) || sent.has(id);
    const nodes = [...sent].filter(id => !doc.nodes.has(id)).length, edges = new Set((g.edges || []).filter(e => e && !doc.raw.has(e.id) && known(e.source) && known(e.target)).map(e => e.id)).size;
    const room = evict(doc, nodes, edges, b, [...keep, ...sent]), m = merge(room.doc, g, { budget: b, source: kind(), near, at });
    return { ...m, dropped: room.dropped.length, empty: !m.added.nodes.length && !m.added.edges.length, note: g.truncation?.message || (m.trimmed && !m.refused ? stopped(b) : null), fullText: g.truncation?.message || `Canvas is full (${num(b.nodes)} nodes, ${num(b.edges)} edges).` };
  }
  /** Neo4j nodes that came without a degree get it later, in every version. */
  function askDegrees(ids) {
    if (!ids.length) return; const mine = epoch, source = env.source()?.id;
    Promise.resolve().then(() => env.api('/api/nodes', { ids }, { ms: WAIT })).then(r => {
      if (mine === epoch && source === env.source()?.id) history.facts(d => patchNodes(d, (r.nodes || []).filter(n => n.degree != null).map(n => ({ id: n.id, degree: n.degree }))));
    }).catch(() => { /* the badge stays away until something else tells the degree */ });
  }
  /** Relationships among everything on the canvas, as a late part of a step. Returns what to tell the user about it. */
  async function linkUp(me, c) {
    const doc = history.doc, ids = realIds(); if (graphql() || ids.length < 2) return { note: null, error: false };
    try {
      const r = await me.api('/api/edges-between', body(doc, { ids })), b = env.budget(); let trimmed = false;
      // What was on the canvas when this was asked and is not now was removed on purpose.
      const edges = (r.edges || []).filter(e => e && !doc.raw.has(e.id)), now = history.doc;
      history.amend(c.token, d => { const m = merge(d, { nodes: [], edges }, { budget: b, source: kind() }); if (d === now) { trimmed = m.trimmed; c.added.edges.push(...m.added.edges); } return m.doc; });
      return { note: r.truncation?.message || (trimmed ? stopped(b) : null), error: false };
    } catch (e) { if (e instanceof Stale) return { note: null, error: false }; return { note: redact(e.message), error: true }; }
  }

  // ---------- layout ----------
  /** The root of a layout: the one asked for, the saved one, a selected one, the most connected one. Only what is drawn. */
  function rootOf(first = null) {
    const G = env.G(), ok = id => { const i = G.index.get(id); return i !== undefined && !G.hidden[i]; }, saved = history.doc.layout.root;
    if (first !== null && ok(first)) return first; if (saved !== null && ok(saved)) return saved;
    const chosen = [...env.sel().nodes].find(ok); if (chosen !== undefined) return chosen;
    const links = new Float64Array(G.nodes.length); for (const p of G.pairs) { links[p.a] += p.count; links[p.b] += p.count; }
    let best = -1; for (let i = 0; i < links.length; i++) if (!G.hidden[i] && (best < 0 || links[i] > links[best])) best = i;
    return best < 0 ? null : G.nodes[best].id;
  }
  /** Runs a layout. Returns the edit that puts its result into a version, or null.
      A node that was moved, or placed by a newer layout, since this one began keeps its place. */
  async function layOut(req) {
    const me = { n: ++order, epoch, at: history.doc.pos }, force = req.name === 'force'; flying.add(me); show(); let r = null;
    try { r = await env.arrange(req); } catch (e) { say(redact(e?.message || String(e)), { ms: 4000, error: true, cue: 'refused' }); } finally { flying.delete(me); show(); }
    if (!r?.ok || !r.pos || me.epoch !== epoch) return null;
    const to = [...r.pos].filter(([id, p]) => me.at.has(id) && (!req.only || req.only.has(id)) && p?.length === 3 && Number.isFinite(p[0] + p[1] + p[2])), root = ROOTED.includes(req.name) ? r.root ?? req.root : null;
    const fresh = (pos, pins) => new Map(to.filter(([id]) => !(force && pins.has(id)) && samePos(pos.get(id), me.at.get(id))));
    const pins = history.doc.pins; for (const j of flying) if (j.n > me.n) j.at = new Map([...j.at, ...fresh(j.at, pins)]);
    return d => { const out = setPositions(d, fresh(d.pos, d.pins)); return root == null ? out : setLayout(out, { root }); };
  }
  const request = (doc, more) => ({ name: doc.layout.name, orientation: doc.layout.orientation, root: doc.layout.name === 'force' ? null : rootOf(), only: null, fit: true, live: !env.prefs().reduceMotion, ...more });
  const forced = more => ({ name: 'force', root: null, only: null, fit: true, live: !env.prefs().reduceMotion, ...more });
  /** The layout after an op, inside its step. */
  async function arrange(c, req) { const place = await layOut(req); if (place) history.amend(c.token, place); }
  /** The layout the user chose. Radial has a limit, and an added node must not end in a refusal. */
  const arrangeAll = c => arrange(c, history.doc.layout.name === 'radial' && env.G().counts.shownNodes > RADIAL_MAX ? forced() : request(history.doc));
  async function relayout(label) {
    if (choice.working) return yes(); // it is being laid out
    const doc = history.doc; if (!doc.nodes.size && !doc.hubs.size) return nothing();
    if (doc.layout.name === 'radial' && env.G().counts.shownNodes > RADIAL_MAX) return nothing(`Radial takes at most ${num(RADIAL_MAX)} nodes. Remove some, or choose another layout.`, 'refused');
    const at = history.list().at, place = await layOut(request(doc)); if (!place || history.list().at < at) return no('cancelled');
    return { ...yes(), changed: !!commit(place(history.doc), label) };
  }

  // ---------- neighbours ----------
  const countKey = ids => [...ids].sort().join('\n');
  /** The last counts, while the same nodes are on the canvas. */
  const lastCount = ids => { const c = counted; return c && c.epoch === epoch && c.source === env.source()?.id && c.key === countKey(ids) && c.seen.size === history.doc.nodes.size && realIds().every(id => c.seen.has(id)) ? c.summary : null; };
  async function count(ids, api) {
    const mine = ++countedSeq, visible = realIds(), base = { epoch, source: env.source()?.id, key: countKey(ids), seen: new Set(visible) };
    const r = await api('/api/neighbors', { ids, visible });
    const summary = { total: r.total || 0, categories: r.categories || {}, types: r.types || {}, combos: r.combos || {}, approximate: !!r.approximate, degree: typeof r.degree === 'number' ? r.degree : null };
    if (mine === countedSeq) counted = { ...base, summary };
    return summary;
  }
  /** Counts for a branch: the answer, or the result to give back when there is none. */
  async function summaryFor(ids) {
    let summary = lastCount(ids); if (summary) return { summary };
    const out = await run('Finding neighbors…', ids, 'Expand failed: ', async me => { summary = await count(ids, me.api); return yes(); });
    return summary && out.ok ? { summary } : { out };
  }

  async function expandIn(me, ids, { categories = null, types = null, limit, order: by = 'neighbors', q } = {}) {
    const doc = history.doc, b = env.budget(), want = Math.min(limit > 0 ? Math.ceil(limit) : b.expand_limit, b.expand_limit);
    const plan = evict(doc, want, want, b, ids).doc, page = Math.min(want, b.nodes - counts(plan).nodes); if (page <= 0) return full(me, 'No room for more nodes.');
    const hidden = ids.length === 1 ? hiddenCount(doc, ids[0]) : null;
    const g = await me.api('/api/expand', body(plan, { ids, visible: [...doc.nodes.keys()], categories, types, limit: page, order: by, ...(q ? { q } : {}) }));
    const here = real(ids); if (!here.length) throw new Stale();
    const got = (g.nodes || []).length, reasons = g.truncation?.reasons || []; let message = g.truncation?.message || null;
    if (reasons.includes('node_budget') && !got) return full(me, message || 'No room for more nodes.');
    if (hidden !== null && got < hidden) message = `showing ${num(got)} of ${num(hidden)} neighbors${reasons.includes('edge_budget') ? `; edges stopped at ${num((g.edges || []).length)}` : ''}`;
    const m = take({ ...g, truncation: { message } }, { near: here[0], keep: here });
    if (m.refused) return full(me, m.fullText);
    if (m.empty) return nothing(message || 'No more neighbors to show');
    const c = commit(m.doc, `expanding ${who(here)}`), fresh = new Set(m.added.nodes); askDegrees(m.needDegree);
    const text = join(m.note || `Added ${fresh.size ? nodesText(fresh.size) : edgesText(m.added.edges.length)}`, droppedText(m.dropped));
    say(text, { ms: m.note || m.dropped ? 4500 : 2200, cue: 'arrive', at: here[0], action: UNDO });
    if (!env.prefs().incremental) me.after = () => arrange(c, forced({ after: PAUSE }));
    else if (fresh.size) me.after = () => arrange(c, forced({ only: fresh, after: PAUSE }));
    return yes(text, c.added, c.removed);
  }

  const combosOf = summary => Object.entries(summary.combos).flatMap(([category, types]) => Object.entries(types).map(([type, n]) => [category, type, n])).filter(x => x[2] > 0);
  const newHubs = (doc, id, combos) => combos.filter(([c, t]) => !doc.hubs.has(hubId(id, c, t))).length;
  const groupedText = summary => `${num(summary.total)} neighbors grouped by label. ${env.words().doubleTap} a group to load ${env.budget().expand_limit} at a time.`;
  async function groupIn(me, id) {
    const summary = lastCount([id]) || await count([id], me.api); if (!isRealId(history.doc, id)) throw new Stale();
    const combos = combosOf(summary); if (!combos.length) return nothing('All neighbors are already displayed');
    const b = env.budget(), fresh = newHubs(history.doc, id, combos); let doc = history.doc, dropped = 0;
    if (counts(doc).nodes + fresh > b.nodes) { const r = evict(doc, fresh, fresh, b, [id]); doc = r.doc; dropped = r.dropped.length; }
    if (counts(doc).nodes + fresh > b.nodes) return full(me, 'No room for hub groups.');
    const text = join(groupedText(summary), droppedText(dropped)), c = commit(addHubs(doc, id, combos, summary.approximate).doc, `grouping the neighbors of ${nameOf(id)}`);
    say(text, { ms: 4000, cue: 'arrive', at: id, ...(c ? { action: UNDO } : {}) });
    return c ? { ...yes(text, c.added, c.removed), changed: true } : no('nothing', text);
  }

  // ---------- queries and search ----------
  /** The answer of a query: one step with its relationships, its Focus and its layout. */
  async function queryIn(me, q, isGraphql) {
    const b = env.budget(), doc = history.doc, want = Math.min(b.cypher_limit || 500, b.nodes), plan = evict(doc, want, want, b).doc;
    if (counts(plan).nodes >= b.nodes) return full(me, 'No room for query results.');
    const r = isGraphql ? await me.api('/api/graphql', body(plan, { document: q.graphql, variables: q.variables || {} }), QUERY_WAIT) : await me.api('/api/cypher', body(plan, { query: q.cypher }), QUERY_WAIT);
    if (!r.nodes?.length) { const text = r.truncation?.message || (isGraphql ? 'The query returned no entities.' : 'The query returned no nodes.'); return (r.truncation?.reasons || []).includes('node_budget') ? full(me, text) : nothing(text); }
    const m = take(r, { at: env.viewCentre() });
    if (m.refused) return full(me, m.fullText);
    if (m.empty) return nothing('Everything this query returned is already on the canvas');
    const n = m.added.nodes.length, next = isGraphql || !n ? m.doc : setQueryResult(m.doc, { nodes: r.nodes.map(x => x.id), edges: (r.edges || []).map(x => x.id) }, true);
    const c = commit(next, q.name ? `adding "${q.name}"` : 'adding the query result'); askDegrees(m.needDegree);
    const late = isGraphql ? { note: null, error: false } : await linkUp(me, c);
    const added = `Added ${isGraphql ? `${nodesText(n)} and ${edgesText(m.added.edges.length)}` : n ? `${num(n)} nodes` : edgesText(m.added.edges.length)} from the query`;
    const text = join(isGraphql && m.note ? `${added}: ${m.note}` : m.note || added, late.note, droppedText(m.dropped));
    say(text, { ms: text === added ? 2200 : 4500, cue: 'arrive', action: UNDO, ...(late.error ? { error: true } : {}) });
    if (n) me.after = () => arrangeAll(c);
    return yes(text, c.added, c.removed);
  }
  const endsOf = items => ({ nodes: items.flatMap(e => [e.sourceNode, e.targetNode]).filter(Boolean), edges: items });
  /** Items can be selected only when they are drawn: not under Hide, not inside a collapsed group. */
  function reveal(doc, ids) {
    let d = setGone(doc, ids, false); if (d.rule) for (const g of derive(d).groups) if (!g.open && ids.some(id => g.members.includes(id))) d = toggleGroup(d, g.id);
    return d;
  }
  function goTo(edge, ids, still = false) {
    env.setSel(edge === null ? only({ nodes: ids }, { kind: 'node', id: ids[0] }) : only({ edges: [edge] }, { kind: 'edge', id: edge }), 'search'); if (!still) env.frame({ do: 'centre', ids });
    if (env.prefs().hideFiltered && ids.some(id => nodeGrey(history.doc, history.doc.nodes.get(id)))) say('Your filters hide this item');
  }
  /** The relationship on the canvas for a search row: itself, or on GraphQL the one that stands for its pair. */
  const edgeFor = (doc, e) => (doc.raw.has(e.id) ? doc.raw.get(e.id) : graphql() && isRelated(e.type) ? [...doc.raw.values()].find(x => isRelated(x.type) && ((x.source === e.source && x.target === e.target) || (x.source === e.target && x.target === e.source))) : null) || null;

  // ---------- local edits ----------
  /** A step without a request. text(change) is said after it; empty is said when nothing changed. */
  function edit(change, label, { text = null, empty = null, cue, ms } = {}) {
    const next = change(history.doc); if (next === history.doc) return nothing(empty);
    const c = commit(next, typeof label === 'function' ? label(diff(history.doc, next)) : label), said = typeof text === 'function' ? text(c) : text;
    if (said) say(said, { ...(ms ? { ms } : {}), ...(cue ? { cue } : {}), action: UNDO });
    return { ...yes(said, c.added, c.removed), changed: true };
  }

  const ops = {
    /** True while a request op runs. Undo, New and Open wait for it. */
    get running() { return !!job; },
    cancel() { job?.ctl.abort(); },

    // ---- expand ----
    async neighbors(ids) { const mine = epoch, from = env.source()?.id, r = await count(real(ids), (p, d) => env.api(p, d, { ms: WAIT })); if (mine !== epoch || from !== env.source()?.id) throw new Error('The graph changed.'); return r; },
    async expandDefault(id) {
      const doc = history.doc; if (doc.hubs.has(id)) return ops.loadHub(id);
      if (!isRealId(doc, id)) return ops.toggleGroup(id);
      if (doc.nodes.get(id).degree == null) {
        const { summary, out } = await summaryFor([id]); if (!summary) return out; if (!isRealId(history.doc, id)) return no('cancelled');
        if (summary.degree !== null) history.facts(d => (d.nodes.get(id)?.degree == null ? patchNodes(d, [{ id, degree: summary.degree }]) : d));
      }
      const hidden = hiddenCount(history.doc, id); if (hidden === 0) return nothing('All neighbors are already displayed');
      return hidden > env.budget().expand_limit ? ops.groupHub(id) : ops.expand([id]);
    },
    async expandSelection() {
      const ids = picked(); if (!ids.length) return nothing('Select a node to expand');
      return ids.length === 1 ? ops.expandDefault(ids[0]) : ops.expand(ids);
    },
    async expandBranch(ids, category = null) {
      ids = real(ids); if (!ids.length) return nothing('Select a node to expand');
      const { summary, out } = await summaryFor(ids); if (!summary) return out;
      const n = category === null ? summary.total : summary.categories[category] || 0, limit = env.budget().expand_limit;
      if (n > limit) return category === null && ids.length === 1 ? ops.groupHub(ids[0]) : ops.selective(ids, category);
      return ops.expand(ids, category === null ? {} : { categories: [category] });
    },
    async selective(ids, category = null) {
      ids = real(ids); if (!ids.length) return nothing('Select a node to expand');
      const { summary, out } = await summaryFor(ids); if (!summary) return out;
      const mine = epoch, pick = await env.ask('selective-expand', { ids, summary, category }); if (!pick || mine !== epoch) return no('cancelled');
      return ops.expand(ids, pick);
    },
    async expand(ids, opts = {}) {
      ids = real(ids); if (!ids.length) return nothing('Select a node to expand');
      if (opts.categories && !opts.categories.length) return nothing('Select at least one category', 'refused'); // an empty list would mean all of them to the server
      const types = opts.categories?.length === 1 && opts.types?.length ? opts.types : null;
      return run('Expanding…', ids, 'Expand failed: ', me => expandIn(me, ids, { ...opts, types }));
    },
    async groupHub(id) { return isRealId(history.doc, id) ? run('Finding neighbors…', [id], 'Expand failed: ', me => groupIn(me, id)) : nothing(); },
    async loadHub(id, { n, q } = {}) {
      const hub = history.doc.hubs.get(id); if (!hub) return nothing();
      return run('Loading…', [id], 'Load failed: ', async me => {
        const doc = history.doc, b = env.budget(), want = Math.max(1, Math.min(Math.ceil(n) || b.expand_limit, b.expand_limit)), keep = [hub.hub, id];
        const plan = evict(doc, want, want, b, keep).doc, page = Math.min(want, b.nodes - counts(plan).nodes); if (page <= 0) return full(me, 'No room for more nodes.');
        const g = await me.api('/api/expand', body(plan, { ids: [hub.hub], visible: [...doc.nodes.keys()], categories: [hub.category], types: hub.type ? [hub.type] : null, limit: page, q: (q ?? hub.filter) || null }));
        const now = history.doc.hubs.get(id); if (!now) throw new Stale();
        const m = take(g, { near: id, keep }), got = m.added.nodes.length;
        if (m.refused || (!got && (g.truncation?.reasons || []).includes('node_budget'))) return full(me, m.fullText);
        if (!got) return nothing(g.truncation?.message || 'No matching nodes in this group');
        const left = g.more ? Math.max(0, now.count - got) : 0, c = commit(setHub(m.doc, id, { count: left }), `loading ${num(got)} ${hub.category} node${got === 1 ? '' : 's'}`); askDegrees(m.needDegree);
        const tail = g.truncation?.message ? ` — ${g.truncation.message}` : left ? `, ${num(left)} left in the group` : '', text = join(`Loaded ${got} ${hub.category} node${got === 1 ? '' : 's'}${tail}`, droppedText(m.dropped));
        say(text, { ms: tail || m.dropped ? 4500 : 2200, cue: 'arrive', at: hub.hub, action: UNDO });
        me.after = () => arrange(c, forced({ only: new Set(m.added.nodes), fit: false, after: PAUSE }));
        return yes(text, c.added, c.removed);
      });
    },
    async filterHub(id) {
      const hub = history.doc.hubs.get(id); if (!hub) return nothing();
      const pick = await env.ask('hub-filter', { id, caption: nameOf(id), q: hub.filter, limit: env.budget().expand_limit }); if (!pick || !history.doc.hubs.has(id)) return no('cancelled');
      if (job) return ops.loadHub(id); // says that something is loading
      const q = String(pick.q ?? '').trim(); history.facts(d => setHub(d, id, { filter: q })); // remembered on the group, also when nothing matches
      return ops.loadHub(id, { q });
    },
    async collapseHub(id = null) {
      const largest = id === null;
      const links = new Map(), up = x => links.set(x, (links.get(x) || 0) + 1), first = history.doc; for (const e of first.raw.values()) { up(e.source); if (e.target !== e.source) up(e.target); }
      if (id === null) for (const x of first.nodes.keys()) if (links.has(x) && (id === null || links.get(x) > links.get(id))) id = x;
      if (id === null || !isRealId(first, id)) return nothing('Nothing to collapse');
      return run('Collapsing…', [id], 'Expand failed: ', async me => {
        const doc = history.doc, name = nameOf(id), drop = new Set(), groups = [...doc.hubs.values()].filter(h => h.hub === id).map(h => h.id);
        for (const e of doc.raw.values()) for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) if (a === id && b !== id && !doc.pins.has(b)) drop.add(b);
        if (!drop.size && !groups.length) return nothing(links.has(id) ? `${largest ? 'The largest' : 'This'} hub has only pinned neighbors` : 'Nothing to collapse');
        const c = commit(remove(doc, { nodes: [...drop, ...groups], edges: [] }), `collapsing ${name}`), b = env.budget(); let text = `Collapsed ${name}`;
        const out = () => { say(text, { ms: 4000, cue: 'remove', at: id, action: UNDO }); return yes(text, c.added, c.removed); };
        if (!(hiddenCount(history.doc, id) > b.expand_limit)) return out();
        let summary; try { summary = await count([id], me.api); } catch (e) { if (e instanceof Stale) return yes(text, c.added, c.removed); text = join(text, `Expand failed: ${e.message}`); return out(); }
        const combos = combosOf(summary), fits = d => counts(d).nodes + newHubs(d, id, combos) <= b.nodes;
        if (!fits(history.doc)) { me.full = 'No room for hub groups.'; return out(); }
        const before = history.doc; history.amend(c.token, d => (fits(d) ? addHubs(d, id, combos, summary.approximate).doc : d)); c.added.nodes.push(...diff(before, history.doc).added.nodes);
        text = `${text}. ${groupedText(summary)}`; return out();
      });
    },

    // ---- remove, pin, hide, move ----
    async remove(items) {
      if (!items) { const s = env.sel(); items = { nodes: [...s.nodes], edges: [...s.edges] }; }
      const what = r => (r.nodes.length ? nodesText(r.nodes.length) : edgesText(r.edges.length));
      return edit(d => remove(d, items), c => `removing ${what(c.removed)}`, { text: c => `Removed ${what(c.removed)}`, empty: 'Nothing selected', cue: 'remove', ms: 6000 });
    },
    async removeFiltered() {
      const n = greyItems(history.doc).nodes.length;
      return edit(d => remove(d, greyItems(d)), 'removing the filtered items', { text: `Removed ${num(n)} filtered nodes`, empty: 'No filtered items', cue: 'remove', ms: 6000 });
    },
    async pin(ids = null, on = null) {
      ids = ids ? [...ids] : picked(); if (!ids.length) return nothing('Select a node to pin');
      on ??= setPins(history.doc, ids, true) !== history.doc;
      return edit(d => setPins(d, ids, on), `${on ? 'pinning' : 'unpinning'} ${who(ids)}`, { text: on ? 'Pinned' : 'Unpinned', cue: on ? 'toggle-on' : 'toggle-off' });
    },
    async hide(ids) { ids = [...(ids || picked())]; return ids.length ? edit(d => setGone(d, ids, true), `hiding ${who(ids)}`, { text: `Hid ${who(ids)}`, cue: 'remove', ms: 6000 }) : nothing('Select a node first'); },
    async showHidden() { return edit(d => setGone(d, [...d.gone], false), 'showing the hidden nodes', { text: `Showing ${nodesText(history.doc.gone.size)} again`, empty: 'Nothing is hidden', cue: 'arrive' }); },
    /** The end of a drag. pos holds nodes and hubs; a group id moves its members by the same vector. */
    async move(ids, pos, { pin = null } = {}) {
      return edit(doc => {
        let d = setPositions(doc, pos);
        for (const g of env.G().groups) {
          const to = pos.get(g.id); if (!to) continue; const at = [0, 0, 0]; for (const m of g.members) doc.pos.get(m).forEach((x, i) => { at[i] += x / g.members.length; });
          d = moveBy(d, [g.id], [0, 1, 2].map(i => to[i] - at[i]));
        }
        return pin === null ? d : setPins(d, [pin], true);
      }, `moving ${who([...ids])}`);
    },

    // ---- copy and paste ----
    async copy() {
      const doc = history.doc, it = inside(env.G(), env.sel()); if (!it.nodes.length) return nothing('Select a node to copy');
      env.store.setClip({ nodes: it.nodes.map(id => { const { labels, category, props: p, degree, partial } = doc.nodes.get(id); return { id, labels, category, props: p, degree, ...(partial ? { partial } : {}) }; }), edges: it.edges.map(id => doc.raw.get(id)) });
      const text = `Copied ${num(it.nodes.length)} nodes`; say(text, { cue: 'press' }); return yes(text);
    },
    async paste() {
      const clip = env.store.clip(); if (!clip?.nodes.length) return nothing('Nothing to paste');
      return run('Pasting…', [], '', async me => {
        const m = take(clip, { at: env.viewCentre() }), n = m.added.nodes.length; if (m.refused) return full(me, m.fullText); if (m.empty) return nothing('Pasted 0 nodes');
        const c = commit(m.doc, `pasting ${sum(m.added)}`); askDegrees(m.needDegree);
        const late = await linkUp(me, c), text = join(`Pasted ${num(n)} nodes`, m.note, late.note, droppedText(m.dropped));
        say(text, { ms: m.note || late.note || m.dropped ? 4500 : 2200, cue: 'arrive', action: UNDO, ...(late.error ? { error: true } : {}) });
        if (n) me.after = () => arrange(c, forced({ only: new Set(m.added.nodes) }));
        return yes(text, c.added, c.removed);
      });
    },

    // ---- search ----
    /** at: put it there, and leave the view as it is. */
    async searchPick(what, item, { at = null } = {}) {
      const node = what === 'node', held = node ? null : edgeFor(history.doc, item);
      if (node ? isRealId(history.doc, item.id) : held) {
        const ids = node ? [item.id] : [held.source, held.target], c = commit(setPositions(reveal(history.doc, ids), new Map(node && at ? [[item.id, at]] : [])), `showing ${node ? nameOf(item.id) : held.type}`);
        goTo(held?.id ?? null, ids, at); return { ...yes(), changed: !!c };
      }
      return run('Adding…', [], '', async me => {
        const m = take(node ? { nodes: [item], edges: [] } : endsOf([item]), { at: at || env.viewCentre() }), e = node ? null : edgeFor(m.doc, item); if (m.refused) return full(me, m.fullText);
        if (!node && !e) return m.trimmed ? full(me, m.fullText) : nothing('The ends of this edge are not known'); // both ends and the link, or nothing
        const ids = node ? [item.id] : [e.source, e.target], c = commit(reveal(m.doc, ids), `adding ${node ? env.style.nodeCaption(m.doc.nodes.get(item.id)) : e.type}`);
        askDegrees(m.needDegree); goTo(e?.id ?? null, ids, at);
        const late = node ? await linkUp(me, c) : { note: null, error: false }, text = join(m.note, late.note, droppedText(m.dropped)) || null;
        if (text) say(text, { ms: 4500, ...(late.error ? { error: true, cue: 'refused' } : {}) });
        return yes(text, c.added, c.removed);
      });
    },
    /** Out of Hide and out of closed groups, so that they are drawn. */
    async reveal(ids) { return edit(d => reveal(d, ids), `showing ${who(ids)}`); },
    async searchAdd(what, items) {
      if (!items?.length) return nothing('Nothing selected');
      return run('Adding…', [], '', async me => {
        const m = take(what === 'node' ? { nodes: items, edges: [] } : endsOf(items), { at: env.viewCentre() }); if (m.refused) return full(me, m.fullText); if (m.empty) return nothing('These results are already on the canvas');
        const c = commit(m.doc, `adding ${sum(m.added)}`); askDegrees(m.needDegree);
        const late = await linkUp(me, c), text = join(m.note || `Added ${sum(m.added)}`, late.note, droppedText(m.dropped));
        say(text, { ms: m.note || late.note || m.dropped ? 4500 : 2200, cue: 'arrive', action: UNDO, ...(late.error ? { error: true } : {}) });
        me.after = () => arrangeAll(c); return yes(text, c.added, c.removed);
      });
    },

    // ---- queries ----
    async runQuery(q) {
      if (typeof q === 'string') q = { cypher: q }; if (!q) return nothing('Not found');
      const isGraphql = q.kind === 'graphql' || !!q.graphql, source = env.source()?.kind;
      if (!isGraphql && source !== 'neo4j') return nothing(cypherRefusal(source), 'refused');
      return run('Running the query…', [], '', me => queryIn(me, q, isGraphql));
    },
    /** Reads only. A newer preview, or another graph, makes an older answer ok: false without a message. */
    async preview(text) {
      const blank = { ok: false, nodes: 0, edges: 0, rows: [], columns: [], total: 0, note: null, message: null }, source = env.source();
      if (source?.kind !== 'neo4j') return { ...blank, message: cypherRefusal(source?.kind) };
      previewing?.abort(); const mine = previewing = new AbortController(), from = epoch, stale = () => mine !== previewing || from !== epoch || source.id !== env.source()?.id;
      try {
        const r = await env.api('/api/cypher', body(history.doc, { query: text }), { ms: QUERY_WAIT, signal: mine.signal }); if (stale()) return blank;
        const rows = r.rows || []; return { ok: true, nodes: (r.nodes || []).length, edges: (r.edges || []).length, rows: rows.slice(0, PREVIEW_ROWS), columns: r.columns || [], total: rows.length, note: r.truncation?.message || null, message: null };
      } catch (e) { return stale() ? blank : { ...blank, message: redact(e?.message || String(e)) }; }
    },

    // ---- properties of a partial node ----
    propsState: id => props.get(id) || null,
    async loadProps(id) {
      const n = history.doc.nodes.get(id), held = props.get(id); if (!n?.partial) return no('nothing'); if (held) return held.pending ? no('busy') : no('error', held.error);
      const mine = { pending: true }, source = env.source()?.id; props.set(id, mine); const current = () => props.get(id) === mine && source === env.source()?.id;
      const bad = (message, reason) => { props.set(id, { error: message }); say(message, { ms: 4000, error: true }); return no(reason, message); };
      try {
        const r = await env.api('/api/nodes', { ids: [id] }, { ms: WAIT }); if (!current()) { if (props.get(id) === mine) props.delete(id); return no('cancelled'); }
        const got = (r.nodes || []).find(x => x.id === id) || (r.nodes || [])[0]; if (!got) return bad('The source returned no properties for this node.', 'nothing');
        props.delete(id); history.facts(d => patchNodes(d, [{ id, props: got.props || {}, partial: false, degree: got.degree ?? undefined, category: got.category || undefined, labels: got.labels || undefined }]));
        return { ...yes(), changed: true };
      } catch (e) { if (!current()) { if (props.get(id) === mine) props.delete(id); return no('cancelled'); } const f = new Failed(e); return bad(f.message || 'The property read failed.', f.reason); }
    },
    async retryProps(id) { if (!props.get(id)?.pending) props.delete(id); return ops.loadProps(id); },

    // ---- filters, groups, Focus: one step each ----
    /** args as in the filter commands: { name, shown } for category, type and family; { category, prop, value, shown }; { category, prop, min, max, hideMissing? }. */
    async setFilter(what, a) {
      const word = a.shown ? 'showing' : 'filtering out';
      if (what === 'category') return edit(d => setCategory(d, a.name, a.shown), `${word} ${a.name}`);
      if (what === 'type') return edit(d => setType(d, a.name, a.shown), `${word} ${a.name}`);
      if (what === 'family') return edit(d => facets(d).categories.filter(c => env.style.familyOf(c.name) === a.name).reduce((x, c) => setCategory(x, c.name, a.shown), d), `${word} ${a.name}`);
      if (what === 'value') return edit(d => setValue(d, a.category, a.prop, a.value, a.shown), `${word} ${a.prop} ${a.value}`);
      if (what === 'range') return edit(d => setRange(d, a.category, a.prop, a), `the ${a.prop} range`);
      throw new TypeError(`ops.js: unknown filter ${what}`);
    },
    async resetFilters() { return edit(resetFilters, 'resetting the filters'); },
    async setRule(rule) { return edit(d => setRule(d, rule), rule ? `grouping by ${rule.title}` : 'ending the grouping'); },
    async toggleGroup(id) { const g = env.G().groups.find(x => x.id === id); return g ? edit(d => toggleGroup(d, id), `${g.open ? 'collapsing' : 'opening'} ${g.caption}`) : nothing(); },
    async setAllGroups(open) { return edit(d => setAllGroups(d, open), open ? 'expanding all groups' : 'collapsing all groups'); },
    async setEdgeGroup(type, on) { return edit(d => setEdgeGroup(d, type, on), `${on ? 'grouping' : 'ungrouping'} ${type} edges`); },
    async toggleFocus() {
      const on = history.doc.result.on; if (on) return edit(d => setFocus(d, null), 'ending the focus');
      return edit(d => setFocus(d, 'query'), 'focus on the query result', { empty: 'Run a query to focus its result' });
    },
    async focusNeighbors(ids) {
      ids = [...(ids || picked())].filter(id => history.doc.nodes.has(id) || history.doc.hubs.has(id)); if (!ids.length) return nothing('Select a node first');
      const r = history.doc.result; if (r.on === 'neighbors' && r.roots.length === ids.length && ids.every(id => r.roots.includes(id))) return edit(d => setFocus(d, null), 'ending the focus');
      return edit(d => setFocus(d, 'neighbors', ids), `focus on ${who(ids)}`);
    },

    // ---- layout ----
    async setLayout({ name, orientation } = {}) { return edit(d => setLayout(d, { name, orientation }), 'the layout choice'); },
    async setRoot(id = null) {
      id ??= picked()[0] ?? null; if (id === null || !isRealId(history.doc, id)) return nothing('Select a node first');
      return edit(d => setLayout(d, { root: id }), `setting ${nameOf(id)} as root`);
    },
    /** Chooses a picture and lays it out: one step. Star and Tree begin at root, or else at the selected node. */
    async pickLayout({ name = history.doc.layout.name, orientation, root } = {}) {
      if (!history.doc.nodes.size && !history.doc.hubs.size) return nothing('There are no nodes to lay out');
      if (choice.bounced([name, orientation, root].join('|')) || choice.working === name && orientation === undefined && root === undefined) return yes();
      if (name === 'radial' && env.G().counts.shownNodes > RADIAL_MAX) return nothing(STAR_OFF, 'refused');
      const from = root === undefined ? picked()[0] ?? null : root;
      const ok = await choice.make(name, `the ${nameOfLook(name)} layout`, d => setLayout(d, { name, orientation }), async token => {
        const place = await layOut(request(history.doc, ROOTED.includes(name) ? { root: rootOf(from) } : {})); if (place) history.amend(token, place); return !!place;
      });
      return ok ? { ...yes(), changed: true } : no('cancelled');
    },
    /** For the data schema, whose layouts follow the same rules. */
    choice,
    async runLayout() { return relayout('running the layout'); },
    async refreshLayout() { return relayout('refreshing the layout'); },

    // ---- another graph ----
    /** New, Open and scenes. arrange: lay the new graph out inside the same step. camera: main has set it, so no fit. */
    async replace(doc, { camera = null, undoable = false, label = 'opening another graph', arrange: lay = false } = {}) {
      ops.cancel(); epoch++; props.clear(); counted = null; previewing?.abort(); previewing = null;
      const change = diff(history.doc, doc); let c = null; if (undoable) c = commit(doc, label); else history.reset(doc);
      const changed = !undoable || !!c; env.setSel(EMPTY, 'replace');
      if (lay && (doc.nodes.size || doc.hubs.size)) { const place = await layOut(request(history.doc, { fit: !camera })); if (place) { if (c) history.amend(c.token, place); else history.facts(place); } }
      else if (!camera) env.frame({ do: 'fit' });
      return { ...yes(null, change.added, change.removed), changed };
    },
    /** "Canvas is full": offers to remove the filtered nodes or to collapse a hub. */
    async room(why) {
      const mine = epoch, pick = await env.ask('canvas-full', { why: why || 'The working set is full.', filtered: greyItems(history.doc).nodes.length, budget: env.budget() }); if (!pick || mine !== epoch) return no('cancelled');
      return pick.do === 'filtered' ? ops.removeFiltered() : pick.do === 'collapse' ? ops.collapseHub() : no('cancelled');
    },
  };
  const cypherRefusal = source => (source === 'graphql' ? 'Cypher runs on the Neo4j source. Switch the data source to write a statement.' : 'Cypher runs on a Neo4j connection.');
  // No op rejects, whatever goes wrong inside. neighbors() is the one exception.
  for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(ops))) {
    const fn = d.value; if (typeof fn !== 'function' || ['neighbors', 'propsState', 'cancel'].includes(name)) continue;
    ops[name] = async (...args) => { try { return await fn(...args); } catch (e) { return failure(e); } };
  }
  return ops;
}
