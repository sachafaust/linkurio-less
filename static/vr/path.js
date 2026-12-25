// Routes between two nodes: which ones there are on the canvas, which say something, and the query that looks for more.
// Pure: no page, no three.js, no request. panels/path.js shows what this finds.
// A route may run through a hub only when nothing else connects the two: through an account everything is two steps away.

export const MAX_ROUTES = 5, MAX_STEPS = 6, HUB_DEGREE = 50;
const OWNS = 'RESOURCE', TRIES = 60000; // TRIES: steps of the search before it stops looking for more
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** id -> Map(other id -> the relationships between them). usable(id): nodes a route may use. A loop leads nowhere. */
export function links(raws, usable = () => true) {
  const at = new Map(), put = (a, b, e) => { let m = at.get(a); if (!m) at.set(a, m = new Map()); const l = m.get(b); if (l) l.push(e); else m.set(b, [e]); };
  for (const e of raws) if (e.source !== e.target && usable(e.source) && usable(e.target)) { put(e.source, e.target, e); put(e.target, e.source, e); }
  return at;
}
const owned = list => list.every(e => e.type === OWNS);
/** The nodes a route only passes through because they own both sides, or because nearly everything hangs on them. */
export function hubsOf(at, degree, route) {
  const out = []; for (let k = 1; k < route.length - 1; k++) { const v = route[k], m = at.get(v); if (degree(v) > HUB_DEGREE || (owned(m.get(route[k - 1])) && owned(m.get(route[k + 1])))) out.push(v); } return out;
}
/** Up to max routes without a node twice, shortest first. Longer than MAX_STEPS only when the shortest one is. */
function search(at, degree, from, to, max, free) {
  const big = v => free && v !== from && v !== to && degree(v) > HUB_DEGREE, far = new Map([[to, 0]]), queue = [to]; // steps left to the end: prunes the search
  for (let i = 0; i < queue.length; i++) { const v = queue[i]; if (v === from || big(v)) continue; for (const w of at.get(v)?.keys() || []) if (!far.has(w) && !big(w)) { far.set(w, far.get(v) + 1); queue.push(w); } }
  if (!far.has(from)) return []; const out = [], seen = new Set([from]), route = [from], least = far.get(from); let left = TRIES;
  const next = v => [...at.get(v).keys()].sort((a, b) => (far.get(a) ?? 99) - (far.get(b) ?? 99) || byText(a, b));
  const walk = (v, steps) => { // every route of exactly this many steps
    if (out.length >= max || left-- <= 0) return; if (v === to) { if (!steps) out.push([...route]); return; }
    for (const w of next(v)) {
      const d = far.get(w); if (d === undefined || d > steps - 1) break; if (seen.has(w) || (w === to && steps > 1)) continue;
      if (free && route.length > 1 && owned(at.get(v).get(route[route.length - 2])) && owned(at.get(v).get(w))) continue;
      seen.add(w); route.push(w); walk(w, steps - 1); route.pop(); seen.delete(w); if (out.length >= max) return;
    }
  };
  for (let n = least; n <= Math.max(MAX_STEPS, least) && out.length < max && left > 0; n++) walk(from, n);
  return out;
}
/**
 * { routes: [ids[]], hubs: ids[] }. hubs: what the first route passes through when only such routes exist, or when they are allowed.
 * at: links(), degree(id): all relationships of a node, also those not on the canvas.
 */
export function findRoutes(at, degree, from, to, { avoidHubs = true, max = MAX_ROUTES } = {}) {
  if (from === to || !at.has(from) || !at.has(to)) return { routes: [], hubs: [], only: false };
  const good = search(at, degree, from, to, max, true); if (good.length && (avoidHubs || good.length >= max)) return { routes: good, hubs: [], only: false };
  const had = new Set(good.map(r => r.join('\n'))), rest = search(at, degree, from, to, max + good.length, false).filter(r => !had.has(r.join('\n'))), routes = [...good, ...rest].slice(0, max);
  return { routes, hubs: !good.length && routes.length ? hubsOf(at, degree, routes[0]) : [], only: !good.length && routes.length > 0 };
}
/** What lies between the nodes of a route: { a, b, list, types: [{ type, out, list }] }. out: true along the route, false against it. */
export function stepsOf(at, route) {
  return route.slice(1).map((b, k) => {
    const a = route[k], list = at.get(a)?.get(b) || [], by = new Map();
    for (const e of list) { const out = e.source === a, key = `${e.type}/${out}`; if (!by.has(key)) by.set(key, { type: e.type, out, list: [] }); by.get(key).list.push(e); }
    return { a, b, list, types: [...by.values()].sort((x, y) => (x.type === OWNS) - (y.type === OWNS) || y.list.length - x.list.length || byText(x.type, y.type)) };
  });
}

const ELEMENT = /^[\w:.-]{1,200}$/;
/**
 * Read-only Cypher for at most MAX_ROUTES routes of at most MAX_STEPS relationships. Null when an id is not one of Neo4j's own.
 * old: for a server that does not know SHORTEST; the caller ranks what comes back.
 */
export function routeQuery(from, to, { avoidHubs = true, old = false } = {}) {
  if (![from, to].every(id => typeof id === 'string' && ELEMENT.test(id)) || from === to) return null; const a = JSON.stringify(from), b = JSON.stringify(to), ends = `MATCH (a) WHERE elementId(a) = ${a}\nMATCH (b) WHERE elementId(b) = ${b}\n`;
  if (old) return `${ends}MATCH p = allShortestPaths((a)-[*..${MAX_STEPS}]-(b))\nRETURN p LIMIT ${MAX_ROUTES}`;
  if (!avoidHubs) return `${ends}MATCH p = SHORTEST ${MAX_ROUTES} (a) (()-[r]-()){1,${MAX_STEPS}} (b)\nRETURN p LIMIT ${MAX_ROUTES}`;
  return `${ends}MATCH p = SHORTEST 25 (a) (()-[r]-(y WHERE elementId(y) = ${b} OR COUNT { (y)--() } <= ${HUB_DEGREE})){1,${MAX_STEPS}} (b)\nWITH p, [x IN relationships(p) | type(x)] AS t\nWHERE none(i IN range(1, size(t) - 1) WHERE t[i - 1] = '${OWNS}' AND t[i] = '${OWNS}')\nRETURN p LIMIT ${MAX_ROUTES}`;
}

/** Positions for a route as one level line across the view, middle where it was. Leaves of a route node come along. */
export function straighten(at, route, pos, { yaw = 0, gap = 0.3, most = 1.8 } = {}) {
  const had = route.filter(id => pos.has(id)); if (had.length < 2) return new Map(); const step = Math.min(gap, most / (had.length - 1)), mid = [0, 0, 0], out = new Map(), on = new Set(route);
  for (const id of had) pos.get(id).forEach((v, i) => { mid[i] += v / had.length; }); const dir = [Math.cos(yaw), 0, Math.sin(yaw)];
  had.forEach((id, k) => { const d = (k - (had.length - 1) / 2) * step; out.set(id, mid.map((v, i) => v + dir[i] * d)); });
  for (const id of had) for (const w of at.get(id)?.keys() || []) { if (on.has(w) || out.has(w) || !pos.has(w) || at.get(w).size > 1) continue; const p = pos.get(w), was = pos.get(id), to = out.get(id); out.set(w, p.map((v, i) => v - was[i] + to[i])); }
  return out;
}

/**
 * Places for the nodes of a route at which their names do not cover each other, seen by someone who looks along yaw. at: [x, y, z][] in the
 * order of the route. Each moves as little as it takes, and only across the view. Only the picture changes, not the document.
 */
export function apart(at, { yaw = 0, wide = 0.3, high = 0.17 } = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw), a0 = at.map(p => p[0] * c + p[2] * s), b0 = at.map(p => p[1]), a = [...a0], b = [...b0], next = at.length < 5 ? 2.1 : at.length < 6 ? 1.75 : 1.45; // room for the name of the relationship between two that follow each other
  for (let round = 0; round < 200; round++) {
    let moved = 0; for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const k = j === i + 1 ? next : 1, W = wide * k, H = high * k; let x = (a[j] - a[i]) / W, y = (b[j] - b[i]) / H, q = Math.hypot(x, y); if (q >= 0.999) continue; if (q < 1e-3) { x = 1; y = 0.3 * (j - i); q = Math.hypot(x, y) * 1e3; }
      const by = (1 - Math.min(q, 1)) / 2 / (Math.hypot(x, y) || 1); a[i] -= x * by * W; a[j] += x * by * W; b[i] -= y * by * H; b[j] += y * by * H; moved++;
    } if (!moved) break;
  }
  return at.map((p, i) => { const d = a[i] - a0[i]; return [p[0] + d * c, p[1] + b[i] - b0[i], p[2] + d * s]; });
}
