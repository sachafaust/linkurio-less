// What the panels of this folder that speak of the server share: requests, the age of the saved data schema, and the
// words for a connection. Words follow app.js. Pure, apart from the three functions that take `app`.
import { counts } from '../doc.js';
import { redact } from '../text.js';
import { num } from './_kit.js';

/** A write. Only behind the capability flag: the headset gate lets none of these through. */
export const send = (app, method, path, body = {}) => app.api(path, body, { method, ms: 30000 });
/** graphBody() of the 2D page: what is on the canvas, and what may come. */
export const graphBody = (app, extra) => { const b = app.S.budget; return { ...extra, on_screen: counts(app.S.doc), budget: { nodes: b.nodes, edges: b.edges, expand_limit: b.expand_limit, cypher_limit: b.cypher_limit } }; };
export const failed = e => redact(e?.message || String(e));

// ---------- the saved data schema --------------------------------------------------------
export function ageText(seconds) { const s = Math.max(0, Math.round(Number(seconds) || 0)); return s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 129600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`; }
export function buildText(seconds) { const n = Number(seconds); return seconds == null || !Number.isFinite(n) ? '?' : n < 0.1 ? '<0.1' : n < 10 ? n.toFixed(1) : String(Math.round(n)); }
/** cache = { view: the answer of /api/cache, at: when it came }. which: 'primary' (search and filters) or 'model' (the data schema window). */
export const cacheItem = (cache, which = 'primary') => (cache?.view?.items || []).find(i => i.what === cache.view[which]) || null;
const ageNow = (cache, item, now) => (Number(item.age) || 0) + Math.max(0, (now - cache.at) / 1000);
/** The age, counted in half minutes, so that a panel is not painted again each second. */
const steady = s => (s < 60 ? 30 * Math.floor(s / 30) : s);
export function cacheLine(cache, item, now = Date.now()) {
  if (!item) return ''; const label = item.label || 'Schema'; if (!item.cached) return item.rebuilding ? `Reading the ${label}` : `${label} not cached yet`;
  const s = steady(ageNow(cache, item, now)); return `${label} cached ${s < 30 ? 'just now' : ageText(s) + ' ago'} (built in ${buildText(item.build_seconds)} s)`;
}
export function cacheText(cache, item, now = Date.now()) {
  if (!item) return ''; const busy = !!item.rebuilding, why = item.note ? String(item.note).replace(/^not saved:\s*/i, '') : '';
  return cacheLine(cache, item, now) + '.' + (busy ? item.stale ? ' Refreshing in the background.' : ' Refreshing.' : '') + (item.enabled === false ? ' The disk cache is off for this run.' : item.cached && !item.on_disk && why ? ` Kept in memory only, so each restart reads it again: ${why}.` : '') + (item.error && !busy ? ` Last rebuild failed: ${redact(item.error)}` : '');
}
export function chipText(cache, item, now = Date.now()) { const s = steady(ageNow(cache, item, now)); return `${item.rebuilding ? 'Refreshing' : item.label || 'Schema'} · ${s < 30 ? 'now' : ageText(s)}`; }

export async function readCache(app) { try { app.data.cache = { view: await app.api('/api/cache', null, { ms: 8000 }), at: Date.now() }; app.touch(); } catch { /* the chip then shows the last age, or none */ } return app.data.cache || null; }

// ---------- the connection --------------------------------------------------------------
/** One line for the status bar, as connectionText() of the 2D page. */
export function connectionText(st) {
  const src = st?.source || { label: 'No connection', kind: 'none' }, bad = st?.error ? redact(st.error) : '';
  if (src.kind === 'none') return bad || 'No data connection. Add Neo4j or Wiz on the Mac.';
  const join = (...a) => a.filter(Boolean).join(' · ');
  if (src.kind === 'graphql') return join(src.label, st.endpoint, countText(st), 'read-only', bad);
  return st.nodes == null ? join(st.database || 'Neo4j', 'read-only', bad) : join(st.server, st.database, countText(st), 'read-only');
}
export function countText(st) { const n = st.nodes == null ? null : `${st.nodes_floor ? 'at least ' : ''}${num(st.nodes)} nodes`; return n == null ? 'instances load as you explore' : st.edges == null ? n : `${n} · ${num(st.edges)} edges`; }
/** The line under the data schema: instanceCountLine() of the 2D page. */
export function wholeGraph(st) {
  if (st?.nodes == null) return 'instance totals stay on the source until you search or expand'; if (st.edges != null) return `${num(st.nodes)} nodes and ${num(st.edges)} edges`;
  return `${st.nodes_floor ? 'at least ' : ''}${num(st.nodes)} nodes; relationship totals stay on the source`;
}
