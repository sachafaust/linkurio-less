/* What the VR explorer keeps in this headset's browser: saved views, the recovery draft, styles, grouping rules,
   preferences, the clipboard, saved links and recent searches. Also the files made for the landing page.

   Synchronous on purpose: the draft is written while the page closes. No method throws when storage is full or
   blocked. Views and the draft then report a failure. The small records also stay in memory for the session. */
import { fromJSON, toJSON } from './doc.js';
import { fmt, safeUrl } from './text.js';

const PREFIX = 'gx:vr:';
const WAIT = 700;                    // ms after the last change, as the 2D page
const MAX_LINKS = 50, MAX_SEARCHES = 12, STYLE_REV = 2;
const UNTITLED = 'Untitled visualization';
const BASE_PREFS = {
  pinOnDrag: false, incremental: false, selPanel: 'auto',
  follow: false, hideFiltered: false, reduceMotion: false, sound: true, haptics: true,
  mainHand: 'right', askedHand: false, mirror: false, single: false, low: null, minimap: false, coached: false,
  toldFetch: false, wrist: true, cuff: true, knowsWrist: false, wheel: true, fetch: true, snapTurn: false, // the hands: display on the wrist, as a cuff that is worn, opened once, quick wheel, flick to fetch, turning in steps
  discipline: 'powers', // the tab that is open on the wrist: one of DISCIPLINES in powers.js
  start: 'normal', // how far away the graph and the data schema stand at first: 'near', 'normal' or 'far'
  blade: 'pointer', // the light blade: 'pointer' along the ray, or 'sword' out of the fist or the top of the handle
};
/** Settings with a range: [as it was made, least, most]. */
export const PREF_RANGES = { turnSpeed: [1, 0.3, 2.5], moveSpeed: [1, 0.3, 2.5], holdMs: [600, 300, 1200], panelHeight: [0, -10, 10], panelSize: [1, 0.8, 1.25], panelDist: [1, 0.8, 1.3], panelSee: [0, 0, 0.7], labelSize: [1, 0.7, 1.6], volume: [1, 0, 2] };
/** Lists of shortcuts: [names, how many]. The names are those of shortcuts.js. */
export const PREF_LISTS = { wheelKeys: [['search', 'undo', 'layouts', 'filters', 'focus', 'home', 'model', 'settings'], 8], wristKeys: [['search', 'filters', 'home', 'photo'], 4], /** The six skills of the longest discipline that stand on the wrist, the one chosen last at the end. */ sciencePins: [['rules', 'faults', 'gravity', 'river', 'rain', 'ghosts'], 6] };
const OLD_WRIST = ['undo search home settings', 'undo filters powers home'], PREFS_REV = 3; // the wrist keys as they were made before Undo, the layouts and the powers all stood on the other wrist. Who never chose others gets the new ones, once

const OK = Object.freeze({ ok: true });
const MESSAGES = {
  full: 'This browser\'s storage is full. Delete a saved view to make room.',
  blocked: 'This browser blocks storage. Nothing is kept after the page closes.',
  missing: 'Not found',
  broken: 'This saved record cannot be read.',
};
const fail = (reason, message = MESSAGES[reason]) => ({ ok: false, reason, message });
function why(e) {
  return e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014) ? 'full' : 'blocked';
}
function browserBackend() {
  const ls = () => { const s = globalThis.localStorage; if (!s) throw new Error('no storage'); return s; };
  return { get: k => ls().getItem(k), set: (k, v) => ls().setItem(k, v), remove: k => ls().removeItem(k) };
}
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

function cleanPrefs(saved) {
  const out = { ...BASE_PREFS };
  for (const k of Object.keys(out)) {
    const v = isObject(saved) ? saved[k] : undefined;
    if (typeof BASE_PREFS[k] === 'boolean' ? typeof v === 'boolean' : k === 'low' && (v === null || typeof v === 'boolean')) out[k] = v;
  }
  for (const [k, [made, least, most]] of Object.entries(PREF_RANGES)) out[k] = Number.isFinite(saved?.[k]) ? Math.min(most, Math.max(least, saved[k])) : made;
  for (const [k, [made, many]] of Object.entries(PREF_LISTS)) out[k] = Array.isArray(saved?.[k]) && saved[k].length === many && saved[k].every(x => typeof x === 'string' && x.length < 40) ? [...saved[k]] : [...made];
  if (saved && saved.rev !== PREFS_REV && OLD_WRIST.includes(out.wristKeys.join(' '))) out.wristKeys = [...PREF_LISTS.wristKeys[0]]; out.rev = PREFS_REV;
  if (saved?.selPanel === 'closed') out.selPanel = 'closed';
  if (['science', 'hunter', 'engineer'].includes(saved?.discipline)) out.discipline = saved.discipline;
  if (saved?.mainHand === 'left') out.mainHand = 'left';
  if (saved?.blade === 'sword') out.blade = 'sword';
  if (saved?.start === 'near' || saved?.start === 'far') out.start = saved.start;
  return out;
}
function cleanCamera(c) {
  const num = (v, or) => Number.isFinite(v) ? v : or;
  return { yaw: num(c?.yaw, 0), pitch: num(c?.pitch, 0), scale: c?.scale > 0 ? num(c.scale, 1) : 1, pos: [0, 1, 2].map(i => num(c?.pos?.[i], 0)) };
}

// ---------- exports --------------------------------------------------------------------
/** The rows of the 2D exportData(). Raw data only. `sel` null means all visible data, which includes greyed items. */
export function exportGraph(G, sel, style) {
  // The data, not the drawing: a collapsed group stands for its members and a merged relationship for the ones in it. Only what the user hid stays out.
  const out = id => { const i = G.index.get(id); return i !== undefined ? !!G.hidden[i] : G.doc.gone.has(id) || G.hideGrey && G.dull.has(id); };
  const taken = id => !sel || sel.nodes.has(id) || sel.nodes.has(G.groupOf.get(id));
  const nodes = [...G.doc.nodes.values(), ...G.nodes.filter(n => n.kind === 'hub')].filter(n => !n.guest && !out(n.id) && taken(n.id)).sort((a, b) => a.seq - b.seq);
  const drawn = id => { const i = G.curveOf.get(id); return i === undefined ? null : !G.curveHidden[i]; }, off = e => out(e.source) || out(e.target) || G.hideGrey && (G.doc.filters.types.has(e.type) || G.dull.has(e.source) || G.dull.has(e.target));
  const edges = [];
  for (const e of G.doc.raw.values()) if (!e.guest && (sel ? sel.edges.has(e.id) && drawn(e.id) : !off(e))) edges.push(e);
  for (const h of G.doc.hubs.values()) if (drawn(h.id + ':e') && (!sel || sel.edges.has(h.id + ':e'))) edges.push({ id: h.id + ':e', type: h.type, source: h.hub, target: h.id, props: {} });
  return {
    // As in 2D, a property named like a column takes that column.
    nodes: nodes.map(n => ({ id: n.id, categories: n.labels.join(';'), caption: style.nodeCaption(n), ...n.props })),
    edges: edges.map(e => ({ id: e.id, type: e.type, source: e.source, target: e.target, ...e.props })),
  };
}
function csvCell(v) { const s = fmt(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
export function toCsv(rows, first) {
  const cols = [...first, ...[...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => !first.includes(k)).sort()];
  return [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n');
}
/** The files of the 2D export dialog, ready for addExport(). format = 'csv' | 'json'. */
export function graphFiles(rows, format, at = new Date()) {
  const stamp = at.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const note = `${rows.nodes.length} nodes and ${rows.edges.length} edges`;
  if (format === 'json') return [{ name: `graph-${stamp}.json`, type: 'application/json', data: JSON.stringify({ nodes: rows.nodes, edges: rows.edges }, null, 1), note }];
  return [
    { name: `nodes-${stamp}.csv`, type: 'text/csv', data: toCsv(rows.nodes, ['id', 'categories', 'caption']), note: `${rows.nodes.length} nodes` },
    { name: `edges-${stamp}.csv`, type: 'text/csv', data: toCsv(rows.edges, ['id', 'type', 'source', 'target']), note: `${rows.edges.length} edges` },
  ];
}
/** The user's own queries as the server's export writes them. */
export function exportQueries(list) {
  return list.filter(q => !q.builtin).map(({ id, builtin, editable, replaces, ...rest }) => rest);
}

// ---------- the store ------------------------------------------------------------------
const tabBackend = () => ({ get: k => globalThis.sessionStorage?.getItem(k) ?? null, set: (k, v) => globalThis.sessionStorage?.setItem(k, v) });
export function createStore({
  backend = browserBackend(), tab = tabBackend(), now = () => new Date(),
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = t => clearTimeout(t),
} = {}) {
  // ---- raw access. Nothing below this block may throw on storage ----
  const get = key => backend.get(PREFIX + key) ?? null;                // may throw
  const peek = key => { try { return get(key); } catch { return null; } };
  const put = (key, text) => { try { backend.set(PREFIX + key, text); return OK; } catch (e) { return fail(why(e)); } };
  const drop = key => { try { backend.remove(PREFIX + key); return OK; } catch (e) { return fail(why(e)); } };
  const parse = text => { try { return JSON.parse(text); } catch { return null; } };

  // Small records: when a write fails, the value stays here and wins over the older stored one.
  const session = new Map();
  const read = key => parse(session.has(key) ? session.get(key) : peek(key));
  function write(key, v) {
    const text = JSON.stringify(v), done = put(key, text);
    if (done.ok) session.delete(key); else session.set(key, text);
    return done;
  }
  const readList = (key, ok) => { const v = read(key); return Array.isArray(v) ? v.filter(ok) : []; };

  // ---- views and draft ----
  const NEW_VIEW = { id: null, title: null, saved: false, autosave: true };
  let view = { ...NEW_VIEW };
  let timer = null, pending = null;                                    // pending = the get() of changes not written yet
  const listeners = new Set(), reported = { view: false, draft: false };

  const okMeta = v => isObject(v) && typeof v.id === 'string';
  const views = () => { const v = parse(peek('views')); return Array.isArray(v) ? v.filter(okMeta) : []; };
  const newId = (prefix, taken) => { let ms = now().getTime(); while (taken(prefix + ms)) ms++; return prefix + ms; };

  // The record and the list change together or not at all.
  function writeView({ id, title }, snap) {
    const key = 'view:' + id, updated = now().toISOString();
    let old, oldList;
    try { old = get(key); oldList = get('views'); } catch (e) { return fail(why(e)); }
    const text = JSON.stringify({ v: 1, id, title, updated, ...snap.json });
    const list = JSON.stringify([{ id, title, updated, nodes: snap.nodes }, ...views().filter(v => v.id !== id)]);
    const attempt = () => {
      const a = put(key, text); if (!a.ok) return a;
      const b = put('views', list); if (b.ok) return b;
      if (old === null) drop(key); else put(key, old);
      if (oldList !== null && peek('views') !== oldList) put('views', oldList);
      return b;
    };
    const first = attempt(); if (first.ok || first.reason !== 'full') return first;
    // The draft is a second copy of the same graph. A view the user asked for goes before it.
    const draftText = peek('draft'); if (draftText === null) return first;
    drop('draft');
    const second = attempt(); if (!second.ok) put('draft', draftText);
    return second;
  }
  function writeDraft(snap, viewIsSafe) {
    if (!snap.size) return null;                                       // an empty graph is not worth a recovery
    const done = put('draft', JSON.stringify({ v: 1, at: now().toISOString(), ...snap.json, view }));
    if (!done.ok && viewIsSafe) drop('draft');                         // an older draft must not come back over a newer saved view
    return done;
  }
  function snapshot(state) {
    const { doc, camera, source } = state;
    return { nodes: doc.nodes.size, size: doc.nodes.size + doc.hubs.size, json: { doc: toJSON(doc), camera: cleanCamera(camera), source: source ? { id: source.id, label: source.label } : null } };
  }
  function report(what, result, quiet) {
    if (result.ok) reported[what] = false;
    else if (reported[what]) return;
    else { reported[what] = true; if (quiet) return; }
    for (const fn of listeners) fn({ what, result });
  }
  const stop = () => { if (timer !== null) clearTimer(timer); timer = null; };

  function flush() {
    stop();
    if (!pending) return OK;
    const get = pending;
    let snap; try { snap = snapshot(get()); } catch { return fail('broken', 'The graph could not be written.'); }
    const saved = view.saved && view.autosave ? writeView(view, snap) : null;
    const draft = writeDraft(snap, !!saved?.ok);
    const result = saved && !saved.ok ? saved : draft && !draft.ok ? draft : OK;
    pending = result.ok ? null : get;                                  // the end of the session tries again
    if (saved) report('view', saved);
    if (draft) report('draft', draft, saved && !saved.ok);             // one message when both fail
    return result;
  }
  function touch(get) { pending = get; stop(); timer = setTimer(() => { timer = null; flush(); }, WAIT); }

  function save(state, { title, asNew = false } = {}) {
    const name = String(title ?? '').trim();
    let snap; try { snap = snapshot(state); } catch { return fail('broken', 'The graph could not be written.'); }
    const list = views(), fresh = !view.id || asNew;
    const next = {
      id: fresh ? newId('v', id => id === view.id || list.some(v => v.id === id) || peek('view:' + id) !== null) : view.id,
      title: name || view.title || UNTITLED, saved: true, autosave: true,
    };
    const done = writeView(next, snap); if (!done.ok) return done;
    view = next; reported.view = false; pending = null; stop();
    const draft = writeDraft(snap, true); if (draft) report('draft', draft);
    return { ok: true, id: next.id };
  }
  function open(id) {
    let text; try { text = get('view:' + id); } catch (e) { return fail(why(e)); }
    if (text === null) return fail('missing');
    const rec = parse(text); let doc = null;
    try { doc = isObject(rec) ? fromJSON(rec.doc) : null; } catch { /* reported below */ }
    if (!doc) return fail('broken');
    if (pending) flush();                                              // the last changes of the graph that is being left
    pending = null; stop();
    const meta = views().find(v => v.id === id) || { id, title: rec.title || 'Untitled', updated: rec.updated || now().toISOString(), nodes: doc.nodes.size };
    view = { id, title: meta.title || 'Untitled', saved: true, autosave: true };
    return { ok: true, doc, camera: cleanCamera(rec.camera), meta };
  }
  function removeView(id) {
    let known; try { known = get('view:' + id) !== null; } catch (e) { return fail(why(e)); }
    const list = views();
    if (!known && !list.some(v => v.id === id)) return fail('missing');
    const done = put('views', JSON.stringify(list.filter(v => v.id !== id))); if (!done.ok) return done;
    // Auto-save must not bring a deleted view back.
    if (view.id === id) view = { ...NEW_VIEW, title: view.title };
    return drop('view:' + id);
  }
  function draft(key = 'draft') {
    const rec = parse(peek(key)); if (!isObject(rec) || rec.v !== 1) return null;
    let doc = null; try { doc = fromJSON(rec.doc); } catch { /* unreadable */ }
    if (!doc) return null;
    const v = isObject(rec.view) ? rec.view : NEW_VIEW;
    const saved = !!v.saved && typeof v.id === 'string' && peek('view:' + v.id) !== null;    // the view may be deleted since
    return { doc, camera: cleanCamera(rec.camera), view: { id: saved ? v.id : null, title: v.title ?? null, saved, autosave: v.autosave !== false }, source: rec.source || null, at: rec.at };
  }

  // ---- text clipboard and exports, in memory ----
  let text = '', exports = [], made = 0;
  const urls = new Map();

  const styles = () => { const r = read('styles'); return isObject(r) && r.rev === STYLE_REV ? r : null; };
  const rules = () => readList('rules', r => isObject(r) && typeof r.id === 'string' && typeof r.prop === 'string' && Array.isArray(r.categories));
  const links = () => readList('links', l => isObject(l) && safeUrl(l.url));
  const searches = () => readList('searches', s => typeof s === 'string' && s);
  const isReal = n => (n.kind === undefined || n.kind === 'node') && !/^(hub|grp):/.test(n.id);

  return {
    views, save, open, removeView, touch, flush,
    get view() { return { ...view }; },
    /** Drops changes that wait for auto-save, because get() may already answer for the new graph. Call flush() first to keep them. */
    newView(source) { stop(); pending = null; view = { ...NEW_VIEW }; drop('draft'); if (source) drop('draft:' + source); }, // or an older copy would come back later
    setAutosave(on) { view = { ...view, autosave: !!on }; },
    onWrite(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    draft: () => draft(),
    /** The last graph of a source waits here while another source is on show. */
    park(id) { const text = peek('draft'); if (id && parse(text)?.source?.id === id) put('draft:' + id, text); },
    parked(id) {
      const d = draft('draft:' + id), rec = d?.view.id ? parse(peek('view:' + d.view.id)) : null;
      if (!(rec?.updated > d?.at)) return d;
      try { return { ...d, doc: fromJSON(rec.doc), camera: cleanCamera(rec.camera) }; } catch { return d; }     // the saved view went on without this copy
    },
    /** The source on show, so that the page opens on it again. */
    lastSource: () => peek('source'), setLastSource(id) { put('source', id); },
    sourceOf: id => parse(peek('view:' + id))?.source?.id || null,
    /** Continue the view a draft belongs to, after main has put its graph back. */
    resume(d) {
      stop(); pending = null;                                          // what could not be written belongs to the view that is left
      view = { ...NEW_VIEW, ...d.view };
      if (view.id && peek('view:' + view.id) === null) view = { ...view, id: null, saved: false };    // deleted meanwhile
    },
    dropDraft() { drop('draft'); },

    styles, saveStyles: rec => write('styles', rec),
    dropStyles() { session.delete('styles'); if (!drop('styles').ok) session.set('styles', 'null'); },
    rules,
    addRule({ title, prop, categories }) {
      const list = rules(), rule = { id: newId('r', id => list.some(r => r.id === id)), title: title || 'Group', prop, categories: [...categories] };
      return { rule, saved: write('rules', [...list, rule]) };
    },
    removeRule(id) { const list = rules(); return list.some(r => r.id === id) ? write('rules', list.filter(r => r.id !== id)) : fail('missing'); },
    clip() { const c = read('clip'); return isObject(c) && Array.isArray(c.nodes) && Array.isArray(c.edges) ? c : null; },
    setClip(c) {
      const nodes = c.nodes.filter(isReal), ids = new Set(nodes.map(n => n.id));
      return write('clip', { nodes, edges: c.edges.filter(e => ids.has(e.source) && ids.has(e.target)) });
    },
    /** What the pockets on the wrist hold. It lives as long as this tab, not longer. */
    pockets() { try { return parse(tab.get(PREFIX + 'pockets')); } catch { return null; } }, setPockets(list) { try { tab.set(PREFIX + 'pockets', JSON.stringify(list)); return OK; } catch (e) { return fail(why(e)); } },
    text: () => text, setText(s) { text = String(s ?? ''); },
    links,
    addLink(url, label) {
      const href = safeUrl(url); if (!href) return fail('broken', 'This is not a web link that can be saved.');
      return write('links', [{ url: href, label: String(label || href), at: now().toISOString() }, ...links().filter(l => l.url !== href)].slice(0, MAX_LINKS));
    },
    removeLink(url) { const href = safeUrl(url) || url, list = links(); return list.some(l => l.url === href) ? write('links', list.filter(l => l.url !== href)) : fail('missing'); },
    searches,
    addSearch(q) {
      const s = String(q ?? '').trim(); if (!s) return;
      write('searches', [s, ...searches().filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, MAX_SEARCHES));
    },

    prefs() { const { rev, ...prefs } = cleanPrefs(read('prefs')); return prefs; },
    setPref(key, value) {
      if (!Object.hasOwn(BASE_PREFS, key) && !Object.hasOwn(PREF_RANGES, key) && !Object.hasOwn(PREF_LISTS, key)) throw new TypeError(`Unknown preference: ${key}`);
      return write('prefs', cleanPrefs({ ...cleanPrefs(read('prefs')), [key]: value }));
    },

    exportGraph, toCsv, exportQueries,
    /** Every setting as it was made, without what the wearer only answered once. */
    madePrefs() { const { coached, askedHand, selPanel, mainHand, rev, ...made } = cleanPrefs({}); return made; },
    queue: () => [...exports],
    addExport({ name, type, data, note = '' }) {
      const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
      const item = { id: 'x' + ++made, name, type, size: blob.size, at: now().toISOString(), note, blob };
      exports = [...exports, item]; return item;
    },
    dropExport(id) {
      exports = exports.filter(x => x.id !== id);
      if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
    },
    exportUrl(id) {
      const item = exports.find(x => x.id === id); if (!item) return '';
      if (!urls.has(id)) urls.set(id, URL.createObjectURL(item.blob));
      return urls.get(id);
    },
  };
}
