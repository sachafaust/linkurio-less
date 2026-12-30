// Data rain: the nodes leave the graph and rain down into columns, by how many links they have, by age, or by anything else that the
// data says about enough of them. So one sees how something is spread, and who is far out. They fly home with the picked ones still lit.
// It counts what is on the canvas. Nodes that say nothing about a property stay out of its picture, and the bar says how many.
import { nearOf } from '../powers.js';
import { bareFist, short, strips } from './_fx.js';
import { holds } from './_hands.js';
import { lastUsed, madeAt, moment, severity, today } from './_facts.js';
import { lookOf, rgb } from './_draw.js';
import { createFacing, createTag } from './_tag.js';

const DAY = 864e5, AMBER = '#ffb347', AMBER_LIGHT = '#c86a00', MOST = 11, ENOUGH = 5; // the most columns, and how many nodes must have a value before it is worth a picture
const FALL = 1.15, SPREAD = 1.25, TRAILS = 400, FLING = 1.9, REST = 0.9;  // seconds of one fall and between the first and the last start; how many get a trail; metres per second of a closed hand that throws them down or up (an arm that is just lowered or raised is slower), and the pause after it
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- what can be counted: pure ----------
const SKIP = /(^|_)(id|ids|port|version|account|number|zone|cidr|fromport|toport|firstseen|lastupdated|timestamp|epoch|hash|uid|gid|code|index|priority|rank)$|^(firstseen|lastupdated|x|y|z)$|date|time|_at$/i;
const LISTS = /(action|permission|polic|privilege|scope|role|cve|right|member|group)/i;
const say = k => { const s = k.replace(/^_ont_/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim().toLowerCase(); return s[0].toUpperCase() + s.slice(1); };
/** Everything the nodes can be dropped by, the best first: [{ id, label, short, unit, kind, value: [number, name or null for each node] }]. kind: 'count' | 'age' | 'level' | 'number' | 'name'. */
export function axesOf(G, now = today(G)) {
  const n = G.nodes.length, ok = i => !G.hidden[i] && !G.grey?.[i] && G.nodes[i].kind !== 'hub', near = nearOf(G), out = [], real = i => ok(i) && G.nodes[i].kind !== 'group';
  const add = (a, get, can = real) => { const value = Array.from({ length: n }, (_, i) => (can(i) ? get(G.nodes[i], i) ?? null : null)), has = value.filter(v => v !== null); if (has.length < ENOUGH || new Set(has).size < 2) return; out.push({ ...a, value, has: has.length }); };
  const days = t => (t === null ? null : Math.max(0, (now - t) / DAY));
  add({ id: 'links', label: 'Links per node', short: 'links', unit: 'link', kind: 'count' }, (_, i) => near[i].reduce((a, x) => a + (G.curves[x.k].count || 1), 0), ok); // a bundle is as many links as it says
  add({ id: 'age', label: 'Age', short: 'age', unit: 'day', kind: 'age' }, d => days(madeAt(d))); add({ id: 'used', label: 'Time since last use', short: 'last use', unit: 'day', kind: 'age' }, d => days(lastUsed(d)));
  add({ id: 'severity', label: 'Severity', short: 'severity', kind: 'level' }, d => severity(d));
  // Numbers and lists of the nodes themselves: those that say what something may do come first, then those that most nodes have.
  const keys = new Map(); G.nodes.forEach((d, i) => { if (real(i)) for (const [k, v] of Object.entries(d.props || {})) { const list = Array.isArray(v); if (list ? !LISTS.test(k) : typeof v !== 'number' || !Number.isFinite(v) || SKIP.test(k) || moment(v) !== null) continue; const id = (list ? 'list:' : 'prop:') + k; keys.set(id, (keys.get(id) || 0) + 1); } });
  for (const [id] of [...keys].filter(k => k[1] >= ENOUGH).sort((a, b) => LISTS.test(b[0]) - LISTS.test(a[0]) || b[1] - a[1]).slice(0, 5)) { const k = id.slice(5), list = id.startsWith('list:'); add({ id, label: list ? `${say(k)} per node` : say(k), short: say(k).toLowerCase(), unit: '', kind: list ? 'count' : 'number' }, d => { const v = d.props?.[k]; return list ? (Array.isArray(v) ? v.length : null) : typeof v === 'number' && Number.isFinite(v) ? v : null; }); }
  add({ id: 'reach', label: 'Nodes within two links', short: 'reach', unit: 'node', kind: 'count' }, (_, i) => { const s = new Set(); for (const { to } of near[i]) { s.add(to); for (const q of near[to]) s.add(q.to); } s.delete(i); return s.size; }, ok);
  add({ id: 'type', label: 'Type', short: 'type', kind: 'name' }, d => d.category || 'No type', ok); return out;
}
const whole = v => Math.abs(v) >= 1e4 ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v) : (Math.round(v * 100) / 100).toLocaleString('en-US');
const FIB = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584, 4181, 6765];
const AGES = [[0, 'under a week'], [7, '1–4 weeks'], [28, '1–3 months'], [91, '3–6 months'], [182, '6–12 months'], [365, '1–2 years'], [730, '2–3 years'], [1095, '3–5 years'], [1825, '5–10 years'], [3650, 'over 10 years']];
const LEVELS = ['Info', 'Low', 'Medium', 'High', 'Critical'];
/** The columns: { bins: [{ label, n }], at: the column of each node, -1 for none }. Empty columns at both ends are left out. */
export function binsOf(axis) {
  const { value, kind } = axis, has = value.filter(v => v !== null); let edges, labels;
  if (kind === 'name') { const m = new Map(); for (const v of has) m.set(v, (m.get(v) || 0) + 1); const all = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)), top = all.length <= MOST - 2 ? all : all.slice(0, MOST - 3), at = new Map(top.map(([k], i) => [k, i])), more = all.length - top.length; const bins = top.map(([label, n]) => ({ label, n })); if (more) bins.push({ label: `${more} other types`, n: all.slice(top.length).reduce((s, x) => s + x[1], 0), rest: true }); return { bins, at: Int16Array.from(value, v => (v === null ? -1 : at.get(v) ?? top.length)) }; }
  let lo = Infinity, hi = -Infinity, ints = true; for (const v of has) { lo = Math.min(lo, v); hi = Math.max(hi, v); ints &&= Number.isInteger(v); } const mid = [...has].sort((a, b) => a - b)[has.length >> 1];
  if (kind === 'level') { edges = [0, 1, 2, 3, 4]; labels = LEVELS; } else if (kind === 'age') { edges = AGES.map(a => a[0]); labels = AGES.map(a => a[1]); }
  else if (ints && hi - lo < MOST - 1) { edges = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i); labels = edges.map(whole); }
  else if (ints && lo >= 0 && hi <= 6765 && hi > Math.max(1, mid) * 4) { edges = FIB.filter(e => e <= hi); labels = edges.map((e, i) => { const to = (FIB[i + 1] ?? Infinity) - 1; return to > e ? `${whole(e)}–${whole(to)}` : whole(e); }); }
  else if (lo >= 0 && hi > Math.max(1e-9, mid) * 20) { const from = Math.floor(Math.log10(Math.max(1e-3, Math.min(...has.filter(v => v > 0))))), to = Math.floor(Math.log10(hi)), step = Math.max(1, Math.ceil((to - from + 1) / (MOST - 2))); edges = lo === 0 ? [0] : []; for (let e = from; e <= to; e += step) edges.push(10 ** e); labels = edges.map((e, i) => (e === 0 ? '0' : `${whole(e)}–${whole(edges[i + 1] ?? 10 ** (to + step))}`)); }
  else { const raw = (hi - lo) / 8 || 1, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(ints ? 1 : 0, [1, 2, 5, 10].map(k => k * p).find(s => s >= raw)), first = Math.floor(lo / step) * step; edges = []; for (let e = first; e <= hi + step * 1e-6; e += step) edges.push(e); labels = edges.map(e => `${whole(e)}–${whole(ints ? e + step - 1 : e + step)}`); }
  const at = Int16Array.from(value, v => { if (v === null) return -1; let k = 0; while (k + 1 < edges.length && v >= edges[k + 1]) k++; return k; }), n = labels.map(() => 0); for (const k of at) if (k >= 0) n[k]++;
  const a = n.findIndex(Boolean), b = n.findLastIndex(Boolean); return { bins: labels.slice(a, b + 1).map((label, i) => ({ label, n: n[a + i] })), at: at.map(k => (k < 0 ? -1 : k - a)) };
}
/** The nodes far above all the others: well beyond the upper end of the middle half of the values, and never more than one in fifteen. For levels: the critical ones. */
export function farOut(axis) {
  const { value, kind } = axis, out = []; if (kind === 'name') return out; if (kind === 'level') { value.forEach((v, i) => { if (v === 4) out.push(i); }); return out; }
  const s = value.filter(v => v !== null).sort((a, b) => a - b); if (s.length < 8) return out; const q1 = s[Math.floor(s.length * 0.25)], q3 = s[Math.floor(s.length * 0.75)], many = s[0] >= 0 && kind !== 'age', L = many ? Math.log1p : x => x, reach = many ? 2.5 * Math.max(L(q3) - L(q1), 0.4) : 3 * Math.max(q3 - q1, Math.abs(q3) * 0.25, kind === 'age' ? 30 : 1), fence = many ? Math.expm1(L(q3) + reach) : q3 + reach; /* counts are lopsided by nature: a few have many. So those are compared by how many times more, not by how many more */ value.forEach((v, i) => { if (v !== null && v > fence) out.push(i); });
  out.sort((a, b) => value[b] - value[a]); return out.slice(0, Math.max(3, Math.floor(s.length / 15))); 
}
/** Where the nodes of all columns stand, so that the highest one just fits: { gap, across, deep, rows }. The same for all, so that the height of a column is its number. w: room for one column, r: radius of a node, all in metres. */
export function stackOf(most, w, h, r) {
  let gap = r * 2.12; for (let round = 0; round < 40; round++) { const across = Math.max(1, Math.floor(w * 0.86 / gap)); for (let deep = 1; deep <= 4; deep++) { const use = most <= h / gap ? 1 : across, rows = Math.ceil(most / (use * deep)); if (rows * gap <= h) return { gap, across: use, deep, rows }; } gap *= 0.93; }
  return { gap, across: Math.max(1, Math.floor(w * 0.86 / gap)), deep: 4, rows: Math.ceil(h / gap) };
}
/** The k-th of a column: how far beside its middle, above the floor and behind the front, in steps of gap. */
export const placeIn = (k, n, { across, deep }) => { const each = across * deep, row = Math.floor(k / each), inRow = Math.min(each, n - row * each), j = k - row * each, layer = Math.floor(j / across), wide = Math.min(across, inRow - layer * across); return [(j % across) - (wide - 1) / 2, row + 0.5, layer]; };
/** What most of them have, in words: the narrowest run of columns with at least 60 in a hundred. */
export function mostly(bins) { const all = bins.reduce((s, b) => s + b.n, 0); let best = null; for (let a = 0; a < bins.length; a++) for (let b = a, sum = 0; b < bins.length; b++) { sum += bins[b].n; if (sum >= all * 0.6) { if (!best || b - a < best[1] - best[0] || b - a === best[1] - best[0] && sum > best[2]) best = [a, b, sum]; break; } } return best; }
/** '3–4' and '8–12' as one range. */
export const spanOf = (bins, a, b, kind) => { if (a === b) return bins[a].label; if (kind === 'name') return `${b - a + 1} types`; if (kind === 'level') return `${bins[a].label} to ${bins[b].label}`; return `${bins[a].label.split('–')[0]} to ${bins[b].label.split('–').at(-1)}`; };

/** Two lines at most for the name of a type: 'AWSEC2SecurityGroup' gives 'EC2 Security', 'Group'. */
function broken(g, s, room) {
  if (g.measureText(s).width <= room) return [s]; const words = s.replace(/^AWS(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' '), rows = ['']; for (const w of words) { const t = rows.at(-1) ? `${rows.at(-1)} ${w}` : w; if (rows.at(-1) && g.measureText(t).width > room) rows.push(w); else rows[rows.length - 1] = t; }
  const two = rows.slice(0, 2); if (rows.length > 2) two[1] += '…'; return two.map(t => { while (t.length > 2 && g.measureText(t).width > room * 1.08) t = t.replace(/…$/, '').slice(0, -1) + '…'; return t; });
}

export default {
  name: 'rain', label: 'Data rain', icon: 'SkillRain', line: 'How is this spread, and who is far out?', rooms: ['graph'],
  how: { controller: 'Point at a column and pull the trigger, or drag over several. Squeeze the grip and throw down for the next property', hand: 'Point at a column and pinch, or drag over several. Make a fist and throw it down for the next property', mouse: 'Click a column, or drag over several' },
  needs: kit => (axesOf(kit.S.G).length ? null : 'There are too few nodes on your canvas to compare'),
  start(kit) {
    const { THREE, S, graph, rig, head } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), u = V(), inv = new THREE.Matrix4(), m = new THREE.Matrix4(), still = () => !!kit.prefs.reduceMotion, C = () => lookOf(kit), amber = () => (kit.theme === 'light' ? AMBER_LIGHT : AMBER);
    const box = new THREE.Group(); graph.add(box); box.matrixAutoUpdate = false; const face = createFacing(kit); let wide = 2, high = 1, D = 2; // the floor of the chart: x to the right, y up, z to the wearer, in metres as they were at the start
    let G = null, axes = [], axis = null, plan = null, out = [], from = null, to = null, P = null, begin = null, clock = 0, down = false, falling = false, landed = 0, range = null, drag = null, over = -1, masks = null, tick = 0, quiet = -9, wait = 0.12;
    const quad = (order, color, alpha) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide })); q.renderOrder = order; q.frustumCulled = false; q.raycast = () => {}; q.visible = false; box.add(q); return q; };
    const plate = quad(-2, '#ffffff', 0.07), glass = quad(-1, AMBER, 0.13), edges = strips(THREE, box, 8, head.pos, 3), trails = strips(THREE, graph, TRAILS, head.pos, 3); let ground = null, pill = null, pillAt = null; const grips = new Set(); // drags of closed hands

    /** The free part of the view as the wearer has it now: the chart stands upright in it, and stays there with the graph. */
    function stand() {
      const R = kit.space.room(), c = Math.cos(R.g), s = Math.sin(R.g); D = 2.1; const l = Math.max(R.l, -0.74), r = Math.min(R.r, 0.74), mid = (l + r) / 2, at = (a, b) => rig.localToWorld(V().set(a * D, b * D, -D)), rise = b => (b * c - s) / (c + b * s); // a tangent of the tilted view as one of the level one
      const low = rise(R.b) + 0.27, top = Math.min(rise(R.t) - 0.12, low + 0.66); wide = (r - l) * D; high = Math.max(0.4, (top - low) * D);
      const o = at(mid, low), x = at(mid + 1 / D, low).sub(o), y = at(mid, low + 1 / D).sub(o), z = V().crossVectors(x, y); m.makeBasis(x, y, z).setPosition(o); graph.updateWorldMatrix(true, false); box.matrix.copy(inv.copy(graph.matrixWorld).invert()).multiply(m); box.matrixWorldNeedsUpdate = true;
    }
    function load(id) {
      const was = axis?.id; G = S.G; axes = axesOf(G); if (!axes.length) return false; axis = axes.find(a => a.id === (id ?? was)) || axes[0]; plan = binsOf(axis); out = farOut(axis); range = drag = null; return true;
    }
    /** All of them leave where they are now, and rain into the columns. */
    function rain(id, src) {
      if (!load(id)) return kit.stop('close'); stand(); const n = G.nodes.length, { bins, at } = plan, cols = bins.length, each = Math.min(wide / cols, 0.42), all = each * cols, scale = kit.pose.scale; let r = 0; for (let i = 0; i < n; i++) if (at[i] >= 0) r = Math.max(r, kit.view.radius(i)); r *= scale;
      const st = stackOf(Math.max(...bins.map(b => b.n)), each, high, r); Object.assign(plan, { st, each, all, r, x: k => (k + 0.5) * each - all / 2, rows: bins.map(b => Math.ceil(b.n / (st.across * st.deep))) }); from = Float32Array.from(S.pos); P = Float32Array.from(S.pos); to = Float32Array.from(S.rest); begin = new Float32Array(n).fill(-1);
      const list = bins.map(() => []); at.forEach((k, i) => { if (k >= 0) list[k].push(i); }); const top = Math.max(...plan.rows, 1);
      list.forEach((ids, k) => { ids.sort((a, b) => (axis.kind === 'name' ? 0 : (G.nodes[a].category || '') < (G.nodes[b].category || '') ? -1 : G.nodes[a].category === G.nodes[b].category ? 0 : 1)); ids.forEach((i, j) => { const [x, y, z] = placeIn(j, ids.length, st); v.set(plan.x(k) + x * st.gap, y * st.gap, -z * st.gap).applyMatrix4(box.matrix); v.toArray(to, i * 3); begin[i] = clock + (still() ? -9 : (y / top * 0.75 + ((i * 7919) % 97) / 97 * 0.25) * SPREAD * Math.min(1, 0.35 + ids.length / 40)); }); });
      down = falling = true; landed = 0; tick = 0; mark(); axisSign(); note(null); kit.view.labelBudget(0); kit.cue('whoosh', { src }); kit.touch();
    }
    function home(src) { if (!down) return rain(axis.id, src); down = falling = false; drag = null; over = -1; plate.visible = glass.visible = false; edges.begin(); edges.end(); trails.begin(); trails.end(); if (ground) ground.visible = false; note(null); S.moving = true; /* main.js looks for places only while there are some */ kit.view.labelBudget(kit.captions()); mark(); kit.cue('whoosh', { src }, { pitch: 0 }); kit.touch(); }
    const nextAxis = () => axes[(axes.indexOf(axis) + 1) % axes.length], picked = () => { const ids = []; if (range) plan.at.forEach((k, i) => { if (k >= range[0] && k <= range[1]) ids.push(i); }); else ids.push(...out); return ids; };
    function mark() {
      const lit = new Uint8Array(G.nodes.length), ids = falling ? [] : picked(); for (const i of ids) lit[i] = 1; const some = ids.length > 0;
      masks = { halo: lit, dim: some && (range || !down) ? lit.map(x => 1 - x) : null };
      if (down) { masks.hidden = Uint8Array.from(G.nodes, (_, i) => (G.hidden[i] || plan.at[i] < 0 ? 1 : 0)); masks.curveHidden = new Uint8Array(G.curves.length).fill(1); masks.selNodes = null; }
      else { masks.haloCurves = Uint8Array.from(G.curves, c => (lit[c.a] || lit[c.b] ? 1 : 0)); masks.dimCurves = some ? masks.haloCurves.map(x => 1 - x) : null; } kit.repaint();
    }
    /** The floor with what each column stands for. One picture, so one draw. */
    function axisSign() {
      if (ground) { ground.removeFromParent(); ground.material.map.dispose(); ground.material.dispose(); ground.geometry.dispose(); }
      const { bins, all, each } = plan, L = C(), W = 2048, room = Math.max(all, 0.9) + 0.3, px = W / room, em = px * D * 0.0245, H = Math.ceil(em * 5.4), cv = document.createElement('canvas'), g = cv.getContext('2d'), F = 'GXRoboto, Roboto, system-ui, sans-serif'; cv.width = W; cv.height = H; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillStyle = L.muted; g.fillRect((room - all) / 2 * px - em * 0.4, 0, all * px + em * 0.8, em * 0.11); bins.forEach((b, k) => { const x = (room / 2 + plan.x(k)) * px; g.font = `600 ${em}px ${F}`; g.fillStyle = L.text; const rows = broken(g, b.label, each * px * 0.94); rows.forEach((t, j) => g.fillText(t, x, em * (1.3 + j * 1.02))); g.font = `500 ${em * 0.92}px ${F}`; g.fillStyle = b.n ? L.accent : L.muted; g.fillText(b.n ? whole(b.n) : '–', x, em * (axis.kind === 'name' ? 3.5 : 2.5)); });
      if (axis.kind !== 'name') { g.font = `500 ${em}px ${F}`; g.fillStyle = L.muted; g.fillText(axis.label, W / 2, em * 3.95); }
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; ground = new THREE.Mesh(new THREE.PlaneGeometry(room, H / px), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide })); ground.position.set(0, -H / px / 2, 0); ground.renderOrder = 2; ground.frustumCulled = false; ground.raycast = () => {}; box.add(ground);
    }
    function note(text, x, y) { if (pill?.text === text && text) { pillAt.set(x, y, 0.02); return; } pill?.dispose(); pill = null; if (!text) return; pill = createTag(kit, text, { edge: amber(), deg: 2.3 }); pillAt = V().set(x, y, 0.02); }
    const words = n => (range && axis.kind === 'name' ? `${plural(n, 'node')}, ${spanOf(plan.bins, ...range, axis.kind)}` : range ? `${plural(n, 'node')}, ${unitOf(spanOf(plan.bins, ...range, axis.kind))}` : outWords()), unitOf = t => (axis.unit && axis.kind !== 'age' ? `${t} ${axis.unit}${t === '1' ? '' : 's'}` : axis.kind === 'age' ? `${t}${axis.id === 'used' ? ' ago' : ' old'}` : t);
    const outWords = () => (axis.kind === 'level' ? `${out.length} critical` : `${plural(out.length, 'node')} far ${axis.kind === 'age' ? 'older than' : 'above'} the rest`);
    /** The frame round what is picked, or round those far out. */
    function frameIt() {
      edges.begin(); glass.visible = false; if (!down || falling) { edges.end(); return; } let a, b; if (range) [a, b] = range; else if (out.length) { const ks = out.map(i => plan.at[i]); a = Math.min(...ks); b = Math.max(...ks); } else { edges.end(); note(null); return; }
      const x0 = plan.x(a) - plan.each * 0.48, x1 = plan.x(b) + plan.each * 0.48, y1 = Math.max(...plan.rows.slice(a, b + 1), 1) * plan.st.gap + 0.05, y0 = 0.004, c = rgb(amber()), z = plan.r + 0.005; for (const [p, q] of [[[x0, y0, z], [x0, y1, z]], [[x0, y1, z], [x1, y1, z]], [[x1, y1, z], [x1, y0, z]], [[x1, y0, z], [x0, y0, z]]]) edges.add(p, q, c, 0.004); edges.end();
      glass.visible = true; glass.material.color.set(amber()); glass.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); glass.scale.set(x1 - x0, y1 - y0, 1); const n = range ? picked().length : out.length, half = Math.min(plan.all / 2, 0.55); note(words(n), clamp((x0 + x1) / 2, -half, half), y1 + 0.085);
    }
    const settle = src => { mark(); frameIt(); kit.touch(); if (src) kit.cue('notch', src); };
    function pick(a, b, src) { const r = a <= b ? [a, b] : [b, a]; if (range && range[0] === r[0] && range[1] === r[1]) return; range = r; settle(src); }
    function keep() { const ids = picked().map(i => G.nodes[i].id); if (!ids.length) return; kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `Selected ${plural(ids.length, 'node')}`, ms: 5000 }); }
    /** The column a ray meets, or -1. loose: beside the chart counts as its first or last column. */
    function column(s, loose = false) {
      if (!down || !plan || !s?.ray || s.tracked === false) return -1; m.multiplyMatrices(graph.matrixWorld, box.matrix); inv.copy(m).invert(); v.fromArray(s.ray.o).applyMatrix4(inv); w.fromArray(s.ray.d).transformDirection(inv); if (Math.abs(w.z) < 1e-4) return -1; const t = -v.z / w.z; if (t <= 0) return -1; const x = v.x + w.x * t, y = v.y + w.y * t, k = Math.floor((x + plan.all / 2) / plan.each); if (loose) return clamp(k, 0, plan.bins.length - 1); return k < 0 || k >= plan.bins.length || y < -0.3 || y > high + 0.12 ? -1 : k;
    }
    /** A closed hand that is thrown down lets it rain by the next property, thrown up it sends them home. */
    function hands() {
      for (const s of kit.sources()) { if (s.kind === 'mouse' || !s.tracked || !holds(kit, s) || clock - quiet < REST) continue; const y = kit.speed(s.id).y; if (y < -FLING) { quiet = clock; rain(down ? nextAxis().id : axis.id, s.id); } else if (y > FLING && down) { quiet = clock; home(s.id); } }
    }
    function fall() {
      if (!falling) return; let busy = false, hits = 0; const n = G.nodes.length, e = box.matrix.elements, ux = e[4], uy = e[5], uz = e[6], top = high + 0.12, col = trails; col.begin(); const each = Math.max(1, Math.ceil(n / TRAILS));
      for (let i = 0; i < n; i++) {
        if (begin[i] === -1) continue; const k = i * 3, t = still() ? 1 : clamp((clock - begin[i]) / FALL, 0, 1), y1 = to[k + 1]; if (t >= 1) { if (P[k] !== to[k] || P[k + 1] !== y1 || P[k + 2] !== to[k + 2]) { P[k] = to[k]; P[k + 1] = y1; P[k + 2] = to[k + 2]; hits++; } continue; } busy = true; if (t <= 0) continue;
        // First over its column, up in the air, then down like a drop: slow at first, and one small bounce.
        const q = Math.min(1, t / 0.5), s = q * q * (3 - 2 * q), f = clamp((t - 0.42) / 0.46, 0, 1), b = t > 0.88 ? Math.sin((t - 0.88) / 0.12 * Math.PI) * 0.022 : 0, up = top * (1 - f * f) * s + b; // up: how far above the place it falls to
        const h = up * (0.7 + 0.3 * ((i * 31) % 17) / 17); P[k] = from[k] + (to[k] - from[k]) * s + ux * h; P[k + 1] = from[k + 1] + (y1 - from[k + 1]) * s + uy * h; P[k + 2] = from[k + 2] + (to[k + 2] - from[k + 2]) * s + uz * h;
        if (f > 0.05 && f < 1 && i % each === 0) { const L = 0.05 + 0.3 * f; TA[0] = P[k]; TA[1] = P[k + 1]; TA[2] = P[k + 2]; TB[0] = P[k] + ux * L; TB[1] = P[k + 1] + uy * L; TB[2] = P[k + 2] + uz * L; col.add(TA, TB, hue(i), 0.0035, 0.75, 0.02); }
      }
      col.end(); if (hits && clock - tick > 0.07) { tick = clock; kit.cue('catch', {}, { count: ++landed, at: v.setFromMatrixPosition(m.multiplyMatrices(graph.matrixWorld, box.matrix)).toArray() }); } if (!busy) { falling = false; settle(); kit.cue('drop', {}); }
    }
    const TA = [0, 0, 0], TB = [0, 0, 0], hues = new Map(), hue = i => { const c = kit.style?.nodeColor(G.nodes[i]) || '#8fb7d9'; let h = hues.get(c); if (!h) hues.set(c, h = rgb(c)); return h; };
    if (!load()) return null; wait = 0.12;
    return {
      get rate() { return still() ? 1e3 : falling ? 90 : down ? 14 : 5; }, positions: () => (down ? P : null), hide: [], 
      changed(g, same) { if (!same) return false; const d = down; if (d) rain(axis.id); else { if (!load(axis.id)) return false; mark(); } return true; },
      frame(dt) {
        clock += dt; if (wait > 0) { wait -= dt; if (wait <= 0) rain(axis.id); return; } hands(); fall(); if (!down) return;
        if (drag) { const k = column(kit.source(drag.src), true); if (k >= 0) pick(drag.a, k, { src: drag.src }); }
        let k = -1; for (const s of kit.sources()) if (s.hit?.on !== 'panel') { const c = column(s); if (c >= 0) k = c; } if (falling) k = -1; if (k !== over) { over = k; kit.touch(); plate.visible = k >= 0; if (k >= 0) { plate.material.color.set(kit.theme === 'light' ? '#000000' : '#ffffff'); plate.position.set(plan.x(k), high / 2, -plan.st.gap * plan.st.deep - 0.01); plate.scale.set(plan.each * 0.96, high, 1); } }
        if (pill) { face.update(); pill.place(face, v.copy(pillAt).applyMatrix4(box.matrix)); }
      },
      intent(i) {
        const s = kit.source(i.src); if (i.type === 'drag') {
          if (i.phase !== 'start') { if (!drag || drag.id !== i.id) return i.verb === 'carry' && grips.has(i.id) ? (i.phase !== 'move' && grips.delete(i.id), true) : false; if (i.phase !== 'move') drag = null; return true; }
          if (i.verb === 'carry' && i.hit?.on !== 'handle' || i.kind === 'hand' && s && bareFist(kit, s)) { grips.add(i.id); return i.verb === 'carry'; } // a closed hand throws, it does not carry the graph
          if (i.hit?.on === 'panel' || falling || i.verb === 'both') return false; const k = column(i.from?.o ? { ray: i.from } : s); if (k < 0) return false; drag = { id: i.id, src: i.src, a: k }; pick(k, k, i); return true;
        }
        if (i.type === 'gripped') return true; if (i.type !== 'tap' || i.hit?.on === 'panel') return false; if (!down) { const k = i.hit?.on === 'node' || i.hit?.on === 'badge' ? S.G.index.get(i.hit.id) ?? -1 : -1; if (k >= 0) void kit.run({ cmd: 'select.only', args: { nodes: [G.nodes[k].id] } }, { src: i.src }); return true; }
        if (falling) return true; const hit = i.hit?.on === 'node' ? S.G.index.get(i.hit.id) ?? -1 : -1, k = hit >= 0 ? plan.at[hit] : column(s); if (k < 0 || range && range[0] === k && range[1] === k) { if (range) { range = null; settle(i); } return true; } range = null; pick(k, k, i); return true;
      },
      paint(shown) { if (masks && G === S.G) Object.assign(shown, masks); },
      bar() {
        const k = kit.kind(), one = nextAxis(), less = G.nodes.reduce((a, d, i) => a + (G.hidden[i] || d.kind === 'hub' ? 0 : 1), 0) - axis.has, silent = less > 0 && !['links', 'type', 'reach'].includes(axis.id) ? `Known for ${axis.has} of ${axis.has + less} on your canvas` : '', ids = falling ? [] : picked(), { bins } = plan, top = mostly(bins), usual = axis.kind === 'name' ? `Most common: ${short(bins[0].label, 26)}, ${bins[0].n}` : `Most ${axis.id === 'used' ? 'were used' : axis.kind === 'age' ? 'are' : 'have'} ${unitOf(spanOf(bins, top[0], top[1], axis.kind))}`, invite = k === 'mouse' ? 'Click a column to pick it' : k === 'hand' ? 'Pinch a column to pick it' : 'Pull the trigger on a column';
        const keys = [{ id: 'next', label: `\u00a0Drop by ${short(one.short, 16)}\u00a0`, icon: 'SkillRain', tip: `Let it rain again, by ${one.short}`, off: axes.length > 1 ? null : 'Nothing else is known about enough of them', do: () => rain(one.id) }, { id: 'keep', label: '\u00a0Keep selected\u00a0', icon: 'Check', tip: 'Select the lit ones and go back to your graph', off: ids.length ? null : 'Pick a column first', do: keep }, down ? { id: 'home', label: 'Fly home', icon: 'Home', tip: 'Back to their places, the lit ones stay lit', do: () => home() } : { id: 'home', label: 'Rain again', icon: 'Refresh', tip: 'Back into the columns', do: () => rain(axis.id) }];
        if (falling || !P) return { text: axis.label, sub: 'Raining down into columns', keys }; const first = ids.length === 1 ? short(kit.nameOf(G.nodes[ids[0]].id), 26) : '';
        if (!down) return { text: ids.length ? range ? words(ids.length) : outWords() : axis.label, sub: ids.length ? `${first ? `${first}. ` : ''}Lit where they live on your canvas` : 'Nothing was picked. Let it rain again', keys };
        if (range) return { text: words(ids.length), sub: first ? `${first}, on your canvas` : `${Math.round(ids.length / axis.has * 100) || 'Under 1'}% of ${axis.has.toLocaleString('en-US')} on your canvas. Drag for more`, keys };
        return { text: first && axis.kind !== 'level' ? `${first}: ${axis.kind === 'age' ? unitOf(bins[plan.at[ids[0]]].label) : unitOf(whole(axis.value[ids[0]]))}, far out` : out.length ? outWords() : usual, sub: silent || (out.length ? `On your canvas m${usual.slice(1)}` : `On your canvas. ${invite}`), keys };
      },
      /** A hand that drags over columns, or throws. */
      uses: id => !!drag && drag.src === id || kit.sources().some(s => s.id === id && s.kind !== 'mouse' && holds(kit, s) && Math.abs(kit.speed(id).y) > FLING * 0.4), // a closed hand that rests is free to turn its wrist
      /** For the tests. */
      state: () => ({ axis: axis?.id, axes: axes.map(a => a.id), bins: plan?.bins, at: plan && [...plan.at], range, out, down, falling, over, far: P ? Math.max(...G.nodes.map((_, i) => (plan.at[i] < 0 ? 0 : Math.hypot(S.pos[i * 3] - to[i * 3], S.pos[i * 3 + 1] - to[i * 3 + 1], S.pos[i * 3 + 2] - to[i * 3 + 2])))) : 0, middle: k => { v.set(plan.x(k), 0.05, 0).applyMatrix4(box.matrix); return graph.localToWorld(v).toArray(); }, parts: box.children.length }),
      stop() { note(null); if (ground) { ground.material.map.dispose(); ground.material.dispose(); ground.geometry.dispose(); } for (const q of [plate, glass, edges.mesh, trails.mesh]) { q.removeFromParent(); q.geometry.dispose(); q.material.dispose(); } box.removeFromParent(); kit.view.labelBudget(kit.captions()); },
    };
  },
};
