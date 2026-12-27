// Who is linked to whom in the picture, how far, and by which way. Pure.

/** The links that are drawn, as neighbors of each node: [[{ to, k }]], k = index of the curve. cut: curves that do not count. */
export function nearOf(G, cut = null) {
  const near = G.nodes.map(() => []); G.curves.forEach((c, k) => { if (c.a === c.b || G.curveHidden?.[k] || G.hidden[c.a] || G.hidden[c.b] || cut?.has(k)) return; near[c.a].push({ to: c.b, k }); near[c.b].push({ to: c.a, k }); }); return near;
}
/** How many links away each node is from the first ones, -1: no way. cut: curves that do not count. */
export function hops(near, from, cut = null) { const d = new Int32Array(near.length).fill(-1), q = [...from]; for (const i of q) d[i] = 0; for (let h = 0; h < q.length; h++) for (const { to, k } of near[q[h]]) if (d[to] < 0 && !cut?.has(k)) { d[to] = d[q[h]] + 1; q.push(to); } return d; }
/** The shortest way over the drawn links as indexes of nodes, or null. */
export function route(near, a, b) { const from = new Int32Array(near.length).fill(-1), q = [a]; from[a] = a; for (let h = 0; h < q.length && from[b] < 0; h++) for (const { to } of near[q[h]]) if (from[to] < 0) { from[to] = q[h]; q.push(to); } if (from[b] < 0) return null; const out = [b]; while (out[0] !== a) out.unshift(from[out[0]]); return out; }
