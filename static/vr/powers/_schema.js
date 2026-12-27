// What the powers need to know in the data schema, where the wearer stands inside a wall of types. No three, so the fast tests load it.
export const inSchema = kit => kit.S?.room === 'model';
/** True when the wall shows the whole schema. A module, or a part that was opened, is less. */
export const isAll = kit => { const d = kit.app?.data?.datamodel; return !!d?.full && kit.S.G.nodes.length >= d.full.types; };
/** The words for what stands there: { one, many, at }. at: where the numbers count. */
export const terms = kit => (inSchema(kit) ? { one: 'type', many: 'types', at: isAll(kit) ? 'in the schema' : 'on show' } : { one: 'node', many: 'nodes', at: 'on your canvas' });
export const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

const PIECES = 8;
/**
 * The links as they are drawn on the wall, as short straight pieces in the space of the graph, and a box round each link: long links follow
 * the wall, so a straight line between their ends is somewhere else. at: PIECES + 1 points for each link. They are read again after the
 * wall changed, not more often than every `wait` seconds, so that pushing it away costs little.
 */
export function createPaths(kit, wait = 0.15) {
  const { view, S, pose } = kit; let G = null, out = 0, old = true, since = 1e9, all = [], at = new Float32Array(0), box = new Float32Array(0);
  const p = { pieces: PIECES, get at() { return at; }, get box() { return box; }, version: 0, first: k => k * (PIECES + 1) * 3,
    /** True when they were read again. */
    frame(dt) {
      since += dt; if (G !== S.G) { G = S.G; all = G.curves.map((_, k) => k); at = new Float32Array(all.length * (PIECES + 1) * 3); box = new Float32Array(all.length * 6); old = true; since = 1e9; } if (S.moving || out !== pose.out) { old = true; out = pose.out; } if (!old || since < wait) return false;
      old = false; since = 0; view.linkPaths(all, PIECES, at); for (let k = 0, o = 0; k < all.length; k++) { const b = k * 6; for (let q = 0; q < 3; q++) { box[b + q] = Infinity; box[b + 3 + q] = -Infinity; } for (let i = 0; i <= PIECES; i++, o += 3) for (let q = 0; q < 3; q++) { const v = at[o + q]; if (v < box[b + q]) box[b + q] = v; if (v > box[b + 3 + q]) box[b + 3 + q] = v; } } p.version++; return true;
    } }; return p;
}

/** The groups that stand on the wall: { key(node), label(key), color(key) }. by: 'module', the part of the source that reads a type, or 'family'. */
export function groupsOf(kit, by) {
  const d = kit.app.data.datamodel || {}, areas = new Map((d.known?.areas || []).map(a => [a.id, a.label])); if (by === 'module') return { key: n => n.area ?? '-', label: k => areas.get(k) || 'your own' };
  const fams = new Map(kit.style.families(kit.S.G).map(f => [f.id, f])); return { key: n => kit.style.familyOf(n.category) || '-', label: k => (k === '-' ? 'no family' : fams.get(k)?.label || k) };
}
export const hasModules = kit => (kit.app.data.datamodel?.known?.areas?.length || 0) > 1 && kit.S.G.nodes.some(n => n.area);

// ---------- a schema that grows, for the ring ----------
/**
 * Each type gets the step at which it appears: { of, names: [[large, small]], gain: how many come with each step }.
 * By links: how many links it is away from the first one, and at the end those that no link leads to.
 */
export function growByLinks(dist, name) {
  let most = 0, none = 0; for (const d of dist) { if (d < 0) none++; else most = Math.max(most, d); } const n = most + 1 + (none ? 1 : 0), gain = Array(n).fill(0), of = Int32Array.from(dist, d => (d < 0 ? most + 1 : d)); for (const s of of) gain[s]++;
  const names = gain.map((_, s) => (s > most ? ['And the rest', `no way from ${name}`] : s ? [plural(s, 'step'), `from ${name}`] : [name, 'the first type'])); return { of, gain, names, none };
}
/** By how many nodes your data has of it, the most frequent first. counts: a number, or null when nobody counted. Null: nothing is counted. */
export function growByCount(counts) {
  if (!counts.some(c => c > 0)) return null; const bin = c => (c == null ? -1 : c > 0 ? Math.floor(Math.log10(c) + 1e-9) : -0.5), bins = [...new Set(counts.map(bin))].sort((a, b) => (a === -1 ? 1 : b === -1 ? -1 : b - a)), step = new Map(bins.map((b, i) => [b, i])), of = Int32Array.from(counts, c => step.get(bin(c))), gain = Array(bins.length).fill(0); for (const s of of) gain[s]++;
  return { of, gain, none: 0, names: bins.map(b => (b === -1 ? ['Not counted', 'nobody counted these'] : b === -0.5 ? ['And the rest', 'your data has none of them'] : [`${(10 ** b).toLocaleString('en-US')} or more`, 'nodes in your data'])) };
}
/** What has appeared at step s. The others stay as outlines, and no link goes to them. */
export function grownTo(G, T, s) {
  const ghost = Uint8Array.from(T.of, (o, i) => (o > s && !G.hidden[i] ? 1 : 0)), cut = Uint8Array.from(G.curves, (c, k) => (G.curveHidden[k] || ghost[c.a] || ghost[c.b] ? 1 : 0)); let n = 0, of = 0; for (let i = 0; i < ghost.length; i++) if (!G.hidden[i]) { of++; if (!ghost[i]) n++; } return { ghost, cut, places: null, n, of, gone: 0 };
}

// ---------- a ball of it, for the snow globe ----------
/** The wall as a globe of radius r: what stood side by side stays side by side, all the way round and nearly from pole to pole. Its front is the middle of the wall, and left stays left. */
export function globeOf(rest, r, most = 4) {
  const n = rest.length / 3, out = new Float32Array(rest.length), az = new Float32Array(n), up = new Float32Array(n); let a0 = 9, a1 = -9, y0 = 9, y1 = -9;
  for (let i = 0; i < n; i++) { const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2], l = Math.hypot(x, y, z) || 1; az[i] = Math.atan2(x, -z); up[i] = Math.asin(Math.max(-1, Math.min(1, y / l))); a0 = Math.min(a0, az[i]); a1 = Math.max(a1, az[i]); y0 = Math.min(y0, up[i]); y1 = Math.max(y1, up[i]); }
  const wide = Math.max(1e-3, a1 - a0), tall = Math.max(1e-3, y1 - y0), fa = Math.min(most, Math.PI * 1.9 / wide), fy = Math.min(most, 1.84 / tall); // sines from -0.92 to 0.92: as many on each strip of the ball as on each strip of the wall
  for (let i = 0; i < n; i++) { const a = (az[i] - (a0 + a1) / 2) * fa, y = (up[i] - (y0 + y1) / 2) * fy, h = Math.sqrt(Math.max(0, 1 - y * y)); out[i * 3] = Math.sin(a) * h * r; out[i * 3 + 1] = y * r; out[i * 3 + 2] = Math.cos(a) * h * r; } return out;
}
