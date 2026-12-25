// Understand your data model: a map of the categories and how they link, on a sheet of its own. Press a category for its
// properties, drag to move the map or one category, zoom with the stick or the buttons. The graph on the canvas is not touched.
import { FONT, T, U, gate, num, plural } from './_kit.js';
import { cacheItem, cacheText, failed, readCache, wholeGraph } from './_server.js';
import { drawMap, layoutMap, nearest, wholeView } from './_map.js';

const cmd = (name, args) => ({ cmd: name, args }), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), paths = new Map(), REST = 'These are counts, not elements, so this view does not grow with the graph and does not put those nodes on the canvas.';
const known = { schema: null, map: null }; let app = null, asked = 0;
const pathOf = icons => name => { if (!paths.has(name)) paths.set(name, icons?.[name] && typeof Path2D !== 'undefined' ? new Path2D(icons[name]) : null); return paths.get(name); };

/** Reads the model of the source and lays its map out, a few milliseconds at a time. */
async function load() {
  if (!app?.S.ready) return; const mine = ++asked, d = app.data.datamodel = { ...app.data.datamodel, busy: true, slow: false, error: null }, slow = setTimeout(() => { if (mine === asked) { d.slow = true; app.touch(); } }, 3000);
  try {
    const schema = await app.api(app.S.source?.kind === 'graphql' ? '/api/schema?full=1' : '/api/schema', null, { ms: 120000 }); if (mine !== asked) return; if (app.S.source?.kind !== 'graphql') app.S.schema = schema; void readCache(app);
    if (known.key !== keyOf(schema)) { const steps = layoutMap(schema); let r = steps.next(), t = performance.now(); while (!r.done) { if (performance.now() - t > 4) { await new Promise(next => setTimeout(next, 8)); if (mine !== asked) return; t = performance.now(); } r = steps.next(); } known.map = r.value; known.key = keyOf(schema); known.n = (known.n || 0) + 1; }
    app.data.datamodel = { schema, map: known.map, n: known.n, busy: false };
  } catch (e) { if (mine === asked) app.data.datamodel = { ...app.data.datamodel, busy: false, error: failed(e) }; } finally { clearTimeout(slow); app.touch(); }
}
const keyOf = s => JSON.stringify([Object.keys(s.categories || {}), (s.links || []).map(l => [l.source, l.type, l.target])]);

export default {
  name: 'datamodel', slot: 'dialog', title: 'Understand your data model', icon: 'DatabaseOutline', size: [52, 38], load,
  start(a) { app = a; },
  state: () => { if (app) setTimeout(load); return { pick: null, view: null, held: null, moved: 0, moves: new Map(), n: 0 }; },
  layout(l, m) {
    const s = l.state, C = l.C, d = m.data.datamodel || {}, { schema, map } = d, cache = m.data.cache, item = cacheItem(cache, 'model'), off = gate(m, 'cacheRefresh'), cats = schema?.categories || {};
    l.footer(4.6, () => {
      const y = l.y, w = 11.5; l.within(l.x, l.w - w - 0.6, () => { l.hint(`Whole graph: ${wholeGraph(m.S.status)}.${schema ? ` ${num(map.names.length)} node categories · ${plural(Object.keys(schema.types).length, 'relationship type')}.` : ''} ${item ? cacheText(cache, item) : ''}`, { lines: 2 }); }); l.y = y;
      l.within(l.x + l.w - w, w, () => l.buttons([{ id: 'refresh', label: 'Refresh', icon: 'Refresh', off: off || (item?.rebuilding ? 'Refreshing' : null), do: cmd('cache.refresh', { what: 'model' }) }], { align: 'right' }));
    });
    if (!map) { if (d.error) { l.note(d.error, { tone: 'err' }); l.buttons([{ id: 'again', label: 'Retry', do: () => { load(); } }]); } else { l.empty('Reading the data model…', { busy: true }); if (d.slow) l.hint('A large database can take a minute. This machine keeps the result.'); } return; }
    if (d.n !== s.n) { s.n = d.n; s.view = null; if (!cats[s.pick]) s.pick = map.names[0] || null; } // opened, or a new model came
    const side = 17.5, w = l.w - side - 0.8, h = l.room, x = l.x, y = l.y, W = w * U, H = h * U, whole = wholeView(map, W, H), v = s.view || (s.view = whole), pick = map.at.get(s.pick) ?? -1;
    // ----- the map -----
    const zoom = f => { const k = clamp(s.view.k * f, whole.k * 0.7, 260), c = f > 1 && pick >= 0 && near(pick) ? { x: map.x[pick], y: map.y[pick] } : s.view, t = f > 1 ? 1 - s.view.k / k : 0; s.view = { k, x: s.view.x + (c.x - s.view.x) * t, y: s.view.y + (c.y - s.view.y) * t }; };
    const near = i => Math.abs((map.x[i] - v.x) * v.k) < W / 2 && Math.abs((map.y[i] - v.y) * v.k) < H / 2, choose = i => { if (i >= 0) s.pick = map.names[i]; };
    l.box(x, y, w, h, { r: 0.35, fill: C.bg, line: C.line });
    l.draw(x + 0.1, y + 0.1, w - 0.2, h - 0.2, [d.n, s.moved, v.k.toFixed(2), v.x.toFixed(3), v.y.toFixed(3), s.pick, m.theme, m.style.version].join(), (g, gw, gh) => drawMap(g, gw, gh, map, v, { look: c => m.style.cat(c), label: c => (cats[c]?.count == null ? c : `${c} (${num(cats[c].count)})`), icon: pathOf(m.icons), picked: pick, C, size: Math.round(T.small * U), font: FONT, keep: [[W - 3.6 * U, 0, 3.6 * U, 10.6 * U]] }));
    const key = (o, i) => { const kx = x + w - 3.5, ky = y + 0.4 + i * 3.3; l.box(kx, ky, 3.1, 3.1, { r: 0.4, fill: C.card, line: C.edge }); l.iconKey(o, kx, ky, 3.1); }; key({ id: 'in', icon: 'Plus', tip: 'Zoom in', repeat: true, do: () => zoom(1.35) }, 0); key({ id: 'out', icon: 'Minus', tip: 'Zoom out', repeat: true, do: () => zoom(1 / 1.35) }, 1); key({ id: 'whole', icon: 'ArrowExpandAll', tip: 'Fit', do: () => { s.view = whole; } }, 2);
    // A drag gives where the ray is, from 0 to 1 in both directions. It moves the category it began on, or the sheet.
    const drag = (q, phase, r) => {
      const px = q * W, py = (r ?? 0.5) * H; if (phase === 'cancel') { s.held = null; return; } if (!s.held) s.held = { i: r == null ? -1 : nearest(map, s.view, W, H, px, py, 0.4 * U), px, py };
      const g = s.held, dx = (px - g.px) / s.view.k, dy = (py - g.py) / s.view.k; g.px = px; g.py = py; if (g.i >= 0) { map.x[g.i] += dx; map.y[g.i] += dy; s.moved++; } else s.view = { ...s.view, x: s.view.x - dx, y: s.view.y - dy }; if (phase === 'end') s.held = null;
    };
    l.zone('map', x, y, w, h, { do: e => choose(nearest(map, s.view, W, H, e.x * W, e.y * H, 1.3 * U)), slide: { x: Math.round(x * U), w: Math.round(W), move: drag, nudge: by => { s.view = { ...s.view, x: s.view.x + by * W * 0.18 / s.view.k }; }, wheel: by => zoom(Math.exp(by * 1.6)) } });
    // ----- the picked category -----
    l.within(x + w + 0.8, side, () => {
      const go = name => { s.pick = name; const i = map.at.get(name); s.view = { k: Math.max(s.view.k, 70), x: map.x[i], y: map.y[i] }; };
      l.select('category', { value: s.pick, options: map.names.map(c => ({ id: c, label: c, right: cats[c].count == null ? undefined : num(cats[c].count) })), pick: go, placeholder: 'Find a category' }); const c = cats[s.pick]; if (!c) return;
      l.scroll('props' + s.pick, b => {
        const look = m.style.cat(s.pick); b.chip(s.pick, b.x, b.y + 0.2, { color: look.color, icon: look.icon, max: b.w }); b.y += 2.5; b.hint(`Labels: ${(c.labels || []).join(', ')}`, { lines: 6 });
        for (const [name, type] of Object.entries(c.props || {}).sort(([p], [q]) => (p < q ? -1 : 1))) { b.put(name, b.x + 0.2, b.y + 1.1, { size: T.label, w: b.w - 5 }); b.put(type, b.x + b.w - 0.2, b.y + 1.1, { size: T.small, color: C.muted, align: 'right', w: 4.4 }); b.box(b.x, b.y + 2.15, b.w, 0.05, { r: 0, fill: C.line }); b.y += 2.2; }
        const links = map.links.filter(k => k.a === pick || k.b === pick), at = i => map.names[i]; if (links.length) b.heading('Relationships', { right: num(links.length) });
        b.list(links, 4, ({ a, b: z, type }) => { const out = a === pick, o = at(out ? z : a); b.row({ id: `link/${out ? '>' : '<'}${type}/${o}`, label: type, sub: `${out ? '→' : '←'} ${o}`, dot: m.style.cat(o).color, do: () => go(o) }); });
      });
    });
  },
};
