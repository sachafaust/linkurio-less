// Where a way between two nodes is found when the canvas does not show one: among what is hidden or filtered out, and then in the data.
// The web shooter asks this. What comes back stands in the graph as guests (main.js, withGuests) as long as the power runs. No three.js.
import { findRoutes, links, routeQuery } from '../path.js';
import { isHolder } from './_facts.js';

const ROUNDS = 4, WIDE = 20, PAGE = 100; // Wiz: how often its neighbors are asked for, from how many nodes at once, and how many come back
/** The best route over these relationships: { ids, only }, or null. only: nothing connects the two but an account or a node that everything hangs on. node(id) gives what is known about one. */
export function bestOf(raws, node, from, to) {
  const list = [...raws], held = id => id !== from && id !== to && !!node(id) && isHolder(node(id));
  const look = usable => { const at = links(list, usable); return findRoutes(at, id => Math.max(node(id)?.degree ?? 0, at.get(id)?.size ?? 0), from, to, { avoidHubs: true, max: 1 }); };
  const good = look(id => !held(id)); if (good.routes.length && !good.only) return { ids: good.routes[0], only: false };
  const any = look(() => true); return any.routes.length ? { ids: any.routes[0], only: any.only || any.routes[0].some(held) } : null;
}
/** Among all that is on the canvas, also what one does not see. */
export const hiddenRoute = (doc, from, to) => bestOf(doc.raw.values(), id => doc.nodes.get(id), from, to);

/** Can this source be asked for a way? */
export const canAsk = source => ['neo4j', 'graphql'].includes(source?.kind);
/** Asks the data. { ids, only, nodes, edges }: the route, and all of it that the source sent. Null: there is none within reach. Throws what the source says. live(): false ends it early. */
export async function askRoute({ api, source, budget, doc, from, to, live = () => true }) {
  const size = { on_screen: { nodes: 0, edges: 0 }, budget: { nodes: budget.nodes, edges: budget.edges, expand_limit: Math.max(PAGE, budget.expand_limit || 0), cypher_limit: budget.cypher_limit } }, nodes = new Map(), edges = new Map(), node = id => doc.nodes.get(id) || nodes.get(id);
  const take = r => { for (const n of r?.nodes || []) if (!nodes.has(n.id)) nodes.set(n.id, n); for (const e of r?.edges || []) edges.set(e.id, e); }, known = () => [...edges.values()].filter(e => node(e.source) && node(e.target)), done = r => (r ? { ...r, nodes: r.ids.map(id => nodes.get(id)).filter(Boolean), edges: between(edges.values(), r.ids) } : null);
  if (source.kind === 'neo4j') {
    const read = query => api('/api/cypher', { query, limit: 5, ...size }, { ms: 40000 });
    for (const avoidHubs of [true, false]) {
      const query = routeQuery(from, to, { avoidHubs }); if (!query) throw new Error('These nodes have no id the database knows'); let r;
      try { r = await read(query); } catch (e) { if (!/SHORTEST|syntax|Invalid input/i.test(e.message)) throw e; r = await read(routeQuery(from, to, { old: true })); }
      if (!live()) return null; take(r); const best = bestOf(known(), node, from, to); if (best) return done({ ...best, only: best.only || !avoidHubs }); if (r.truncation?.message && !r.edges?.length) throw new Error(r.truncation.message);
    } return null;
  }
  // Wiz has no question for a path. Its neighbors are asked for from both ends in turn, until the two sides meet. What is on the canvas already helps.
  const sides = [{ edge: [from], seen: new Set([from]) }, { edge: [to], seen: new Set([to]) }], all = () => [...doc.raw.values(), ...known()]; let last = null;
  for (let n = 0; n < ROUNDS; n++) {
    const s = sides[n % 2], ids = s.edge.slice(0, WIDE); if (!ids.length) continue; const r = await api('/api/expand', { ids, visible: [], categories: null, types: null, limit: PAGE, order: 'neighbors', ...size }, { ms: 40000 }); if (!live()) return null; take(r);
    s.edge = (r.nodes || []).map(x => x.id).filter(id => !s.seen.has(id) && !isHolder(node(id))); s.edge.forEach(id => s.seen.add(id)); last = bestOf(all(), node, from, to); if (last && !last.only) break;
  } return done(last);
}
/** The relationships between the neighbors on a route. */
export function between(raws, ids) { const next = new Set(ids.slice(1).flatMap((b, k) => [`${ids[k]}\n${b}`, `${b}\n${ids[k]}`])); return [...raws].filter(e => next.has(`${e.source}\n${e.target}`)); }
/** Places for the nodes of a route that have none: on a bow between the two next to them that do. at(id): [x, y, z], or nothing. */
export function placesOf(ids, at) {
  const out = new Map(); for (let k = 1; k < ids.length - 1; k++) { if (at(ids[k])) continue; let a = k - 1, b = k + 1; while (a > 0 && !at(ids[a])) a--; while (b < ids.length - 1 && !at(ids[b])) b++; const p = at(ids[a]), q = at(ids[b]); if (!p || !q) continue; const t = (k - a) / (b - a), up = Math.hypot(...p.map((x, i) => x - q[i])) * 0.25 * 4 * t * (1 - t); out.set(ids[k], p.map((x, i) => x + (q[i] - x) * t + (i === 1 ? up : 0))); } return out;
}
