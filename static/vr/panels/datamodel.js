// "Understand your data model", in the room of its own that schema.js lays out: the bar and the keys of that room, the card of
// a category or a relationship, the list to find one, and what the room does. The 2D page shows the same model in a window.
// What the data holds, or a product at a time from the schema that ships with the explorer (data/schemas/), where grey means that the data has none.
// Everything here reads /api/schema only. The graph on the canvas waits, as it was, in its own history.
import { mark } from '../text.js';
import { around, docOf, idOf, isWhole, linksOf, only, readModel, wallOf } from '../schema.js';
import { sourceKeys } from './_frame.js';
import { BAR, T, gate, measure, num, plural } from './_kit.js';
import { cacheItem, cacheText, failed, readCache, wholeGraph } from './_server.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), ROOM = 'model', sleep = ms => new Promise(r => setTimeout(r, ms));
let app = null, asked = 0, reading = null;
const WAIT = 'Still loading. Try again in a moment.';
const M = () => app.data.datamodel || {}, here = () => app.S.room === ROOM, nodeAt = id => M().model?.nodes.get(id) || null;
const keyOf = s => JSON.stringify([Object.entries(s.categories || {}).map(([c, v]) => [c, v.count, Object.keys(v.props || {}).length]), (s.links || []).length, app.style.version]);

/** What the room shows of each source: '' what its data holds, '*' the whole schema, or one product of it. A Wiz tenant has no model of its own data, so there it is the schema. */
const shows = new Map(), knownOf = () => M().known || app.S.schema?.known || app.S.source?.known || null, areaNow = () => shows.get(app.S.source?.id) ?? (app.S.source?.kind === 'graphql' && (app.S.schema?.known || app.S.source?.known) ? '*' : ''), areaOf = (m, id) => m.data.datamodel?.known?.areas?.find(a => a.id === id);
/** Lays the wall out, a few milliseconds at a time, so the headset keeps its rate. */
async function build(schema, first, mine, area) {
  const b = app.S.budget.max || {}, model = readModel(schema, { nodes: b.nodes || 600, edges: b.edges || 1500 }, first), fams = new Map((app.S.cfg?.families || []).map(f => [f.id, f])), color = c => app.style.cat(c).color;
  model.area = area && area !== '*' ? area : null; const steps = wallOf(model, c => { const id = app.style.familyOf(c), f = fams.get(id); return id ? { id, label: f?.label || id, color: f?.color || color(c) } : null; }, color); let r = steps.next(), t = performance.now();
  while (!r.done) { if (performance.now() - t > 4 && !document.hidden) { await sleep(8); if (mine !== asked) return null; t = performance.now(); } r = steps.next(); } return { model, ...r.value };
}
/** Reads the model of the source. Gives false when it cannot be had, and says why. */
async function load(first = []) {
  const mine = ++asked, d = M(), src = app.S.source?.id, area = areaNow(); let busy = null; if (!d.model || (d.area || '') !== area) { app.setBusy('Reading the data model…'); reading = busy = app.S.busy; } const slow = setTimeout(() => { if (mine === asked && !d.model) app.say({ text: 'A large database can take a minute. Your Mac keeps the result.', ms: 8000 }); }, 3000);
  try {
    const schema = await app.api(area ? '/api/schema?known=1' : app.S.source?.kind === 'graphql' ? '/api/schema?full=1' : '/api/schema', null, { ms: 120000 }); if (mine !== asked || src !== app.S.source?.id) return false; if (app.S.source?.kind !== 'graphql' && !area) app.S.schema = schema; void readCache(app);
    if (area ? !schema.known || area !== '*' && !schema.known.areas.some(a => a.id === area) : schema.known && app.S.source.kind !== 'graphql' && !Object.keys(schema.categories || {}).length) { if (shows.get(src) === area || !area) { if (area) shows.set(src, ''); else shows.set(src, '*'); return load(first); } } // another database now, or an empty one
    const part = area && area !== '*' ? only(schema, area) : schema, key = area + keyOf(part);
    if (!d.model || d.key !== key || first.length) { const got = await build(part, first, mine, area); if (!got || src !== app.S.source?.id) return false; await app.warm?.(got.districts); if (mine !== asked || src !== app.S.source?.id) return false; app.data.datamodel = { ...got, schema, key, area, known: schema.known || null }; } else { const k = schema.known || null, old = d.known; Object.assign(app.data.datamodel, { schema, known: k && !k.areas && old?.areas && k.have === old.have && k.version === old.version ? old : k }); } return true;
  } catch (e) { if (mine === asked) app.say({ text: failed(e), ms: 6000, error: true, cue: 'refused' }); return false; } finally { clearTimeout(slow); if (busy && app.S.busy === busy) app.setBusy(null); }
}
const wall = () => docOf(M().model, null, M().pos, { name: 'wall' });
const nameOf = id => nodeAt(id)?.category || 'a category';

/** What to say when a model shows. All of it, or what the limit left out. */
function told(name = '') {
  const { model } = M(), hidden = model.links.length - app.S.doc.raw.size, who = name ? `${name}: ` : '';
  const part = M().area && M().area !== '*' && M().known.areas.find(a => a.id === M().area);
  if (part) return app.say({ ms: 7000, text: `${part.label}: ${plural(part.total, 'category', 'categories')}${part.have == null ? '' : part.have === part.total ? ', all in your data' : `, ${num(part.have)} in your data. The grey ones are not`}.` });
  app.say({ ms: 7000, text: model.left ? `${who}${name ? 'the' : 'The'} ${num(model.nodes.size)} categories with the most links, of ${num(model.total)}. Find lists them all.` : name ? `${who}${plural(model.total, 'category', 'categories')}, all around you`
    : hidden > 0 ? `Your data model, all around you. ${num(hidden)} links are not drawn; the card of a category names them all.` : 'Your data model, all around you. Grab it and push to see more of it, or pull to bring it closer.' });
}
const commands = {
  async 'model.open'({ at } = {}) {
    if (here()) return at ? commands['model.go']({ name: at }) : true; if (app.S.busy || app.ops.running) return app.refuse(WAIT); app.ui.close('search'); app.ui.close('commands');
    if (!await load(at ? [at] : [])) return false; if (!M().model.nodes.size) return app.refuse('This source has no categories yet'); for (const src = app.S.source?.id, t = performance.now(); app.S.busy || app.ops.running;) { await sleep(120); if (src !== app.S.source?.id || !M().model) return false; if (performance.now() - t > 60000) return app.refuse('The data model is ready. Open it when the graph has loaded.'); } if (here()) return false; app.enter(ROOM, wall()); if (at) return commands['model.go']({ name: at }); // never into the middle of other work
    told(); return true;
  },
  'model.close'() { app.ui.close('model-find'); asked++; if (reading && app.S.busy === reading) app.setBusy(null); return app.enter('graph'); },
  /** After a refresh the room shows the new model, on the wall. */
  async 'model.reload'() { if (!here()) return true; const was = [...app.S.sel.nodes]; if (!await load() || !here()) return false; app.enter(ROOM, wall()); app.setSel({ nodes: new Set(was), edges: new Set(), last: null }); return true; },
  /** Another source: its model takes the place of this one. Without one, the graph of that source shows. */
  async 'model.swap'() { app.ui.close('model-find'); app.ui.close('model-about'); const src = app.S.source.id, ok = await load(); if (!here() || src !== app.S.source.id) return false; if (!ok) { app.enter('graph'); return false; } if (!M().model.nodes.size) { app.enter('graph'); return app.refuse(`${app.S.source.label} has no categories yet`); } app.enter(ROOM, wall()); told(app.S.source.label); return true; },
  /** The list of products. The first time it asks for the whole schema. */
  async 'model.areas'() {
    if (!knownOf()) return app.refuse('There is no schema of this source in the explorer'); if (!M().model || app.S.busy) return app.refuse(WAIT); app.ui.closeMenu(); app.ui.close('model-find'); const src = app.S.source.id;
    if (!M().known?.areas) { app.setBusy('Reading the schema…'); try { const s = await app.api('/api/schema?known=1', null, { ms: 60000 }); if (src !== app.S.source.id || !M().model) return false; M().known = s.known; } catch (e) { return app.refuse(failed(e)); } finally { app.setBusy(null); } } if (!here()) return false;
    app.ui.open('model-areas'); app.touch(); return true;
  },
  /** Shows one product of the schema, all of it, or what the data holds. */
  async 'model.area'({ id = '' }) {
    if (!here()) return false; if (app.S.busy) return app.refuse(WAIT); const src = app.S.source.id, was = areaNow(), areas = M().known; app.ui.close('model-areas'); shows.set(src, id); const ok = await load(); if (src !== app.S.source.id) return false;
    if (!ok) { if (shows.get(src) === id) shows.set(src, was); return false; } if (!here()) return false; if (!M().model.nodes.size) { shows.set(src, was); await load(); return app.refuse('There is nothing to show for it'); } M().known ||= areas; app.enter(ROOM, wall()); told(); return true;
  },
  'model.find'() { app.ui.closeMenu(); app.ui.open('model-find'); app.ui.focus('model-find', 'q'); app.touch(); return true; },
  /** Goes to a category by name. One that the limit left out comes in with what it links to. */
  async 'model.go'({ name }) {
    if (!M().model) return app.refuse(WAIT);    app.ui.close('model-find'); const id = idOf(name); if (!nodeAt(id)) {
      const to = M().schema?.categories?.[name]?.area, src = app.S.source.id, was = M().area || '', move = to && was && was !== '*' && to !== was; if (!M().schema?.categories?.[name]) return app.refuse(`There is no ${name} in this model`); if (app.S.busy) return app.refuse(WAIT);
      if (move) shows.set(src, to); if (!await load([name])) { if (move && shows.get(src) === to) shows.set(src, was); return false; } if (!here()) return false; if (!nodeAt(id)) return app.refuse(`There is no ${name} in this model`); app.enter(ROOM, wall()); if (to && M().area && M().area !== '*') told(); }
    if (!app.S.doc.nodes.has(id)) { const doc = app.S.doc, spots = new Map(doc.pos), token = app.history.commit(isWhole(doc, M().model) ? doc : docOf(M().model, new Set([...doc.nodes.keys(), id]), spots, doc.layout), `adding ${name}`, app.S.sel); await place([id], token); }
    app.setSel({ nodes: new Set([id]), edges: new Set(), last: { kind: 'node', id } }); app.space.centre(app.indexes([id])); app.view.pulse(app.indexes([id])); return true;
  },
  /** Opens what categories link to. From the wall only that part steps forward; there, it adds to what is shown. */
  async 'model.expand'({ ids }) {
    const model = M().model; if (!model) return app.refuse(WAIT); const list = (ids || [...app.S.sel.nodes]).filter(id => model.nodes.has(id)); if (!list.length) return app.refuse('Select a category first'); const doc = app.S.doc, onWall = doc.layout.name === 'wall', near = around(model, list), who = list.length === 1 ? nameOf(list[0]) : plural(list.length, 'category', 'categories');
    if (near.size === list.length) return app.refuse(list.some(id => awayOf(M(), model.nodes.get(id)).length) ? `The links of ${who} go to other products. Its card lists them.` : `${who} ${list.length === 1 ? 'links' : 'link'} to no other category`); const want = onWall ? near : new Set([...doc.nodes.keys(), ...near]), fresh = [...want].filter(id => onWall || !doc.nodes.has(id)); if (!fresh.length) return app.refuse(`Everything ${who} links to is here`);
    const from = new Map(doc.pos); for (const id of fresh) if (!onWall) from.set(id, doc.pos.get(list.find(x => model.near.get(x).has(id))) || [0, 0, 0]); const token = app.history.commit(docOf(model, want, from, onWall ? { name: 'radial', root: list[0] } : { ...doc.layout }), `opening ${who}`, app.S.sel);
    app.setSel({ nodes: new Set(list), edges: new Set(), last: { kind: 'node', id: list[0] } }); await place(doc.layout.name === 'force' ? fresh : null, token); if (here()) app.say({ text: onWall ? `${who} and the ${num(near.size - list.length)} it links to` : `Added ${plural(fresh.length, 'category', 'categories')}`, ms: 2500 }); return true;
  },
  'model.whole'() { if (!M().model) return app.refuse(WAIT); if (app.S.doc.layout.name === 'wall') { app.space.fit(); return true; } app.history.commit(wall(), 'showing the whole model', app.S.sel); app.space.fit(false); const at = app.indexes(app.S.sel.nodes); if (at.length) app.space.centre(at); return true; },
  async 'model.layout'({ name }) { if (!M().model) return app.refuse(WAIT); const doc = app.S.doc, root = [...app.S.sel.nodes][0] ?? doc.layout.root ?? null, token = app.history.commit({ ...doc, layout: { ...doc.layout, name, root } }, 'changing the layout', app.S.sel); await place(null, token); return true; },
  'model.remove'({ ids }) { const doc = app.S.doc, gone = new Set(ids), left = new Set([...doc.nodes.keys()].filter(id => !gone.has(id))); if (doc.layout.name === 'wall') return app.refuse('The wall always shows the whole model'); if (!left.size) return commands['model.whole'](); app.history.commit(docOf(M().model, left, doc.pos, doc.layout), `putting ${ids.length === 1 ? nameOf(ids[0]) : plural(ids.length, 'category', 'categories')} away`, app.S.sel); return true; },
};
/** Finds places: for the new ones only, or for all of them. */
async function place(only, token = null) { const doc = app.S.doc; if (doc.layout.name === 'wall') return; const r = await app.arrange({ name: doc.layout.name, root: doc.layout.root, orientation: doc.layout.orientation, live: !only, fit: true, only: only ? new Set(only) : null }); if (r.ok && r.pos.size) app.positions(token, r.pos); }

// ---------- the bar and the keys ------------------------------------------------------------
const top = {
  name: 'model-top', slot: 'top', room: ROOM, look: 'bar', size: m => [(m.S.sources || []).length > 1 ? 67 : 59, 4.8],
  layout(l, m) {
    const y = 0.7, s = 3.4, h = m.history, d = m.data.datamodel || {}, n = m.G.doc.nodes.size, all = d.model?.nodes.size || n; l.box(0.7, 0.75, 14.6, 3.3, { r: 0.35, fill: l.C.tealFill }); l.glyph('ArrowLeft', 2.2, 2.4, 1.8, '#ffffff'); l.put('Back to your graph', 3.6, 2.4, { color: '#ffffff', weight: 500, size: T.label, w: 11.4 }); l.zone('back', 0.7, 0.4, 14.6, 4, { do: cmd('model.close') });
    l.iconKey({ bar: true, id: 'undo', icon: 'ArrowLeft', tip: 'Undo', off: h?.canUndo ? null : 'Nothing to undo', do: cmd('undo') }, 15.8, y, s); l.iconKey({ bar: true, id: 'redo', icon: 'ArrowRight', tip: 'Redo', off: h?.canRedo ? null : 'Nothing to redo', do: cmd('redo') }, 15.8 + s, y, s);
    l.put(areaOf(m, d.area)?.label || 'Data model', 23.4, 1.65, { color: BAR.text, weight: 600, w: 15 }); const part = areaOf(m, d.area); l.put(n === all ? part && part.have != null ? `${num(part.have)} of ${num(part.total)} in your data` : `${num(all)} categories · ${num(d.model?.types || 0)} types` : `${num(n)} of ${num(all)} categories`, 23.4, 3.35, { color: BAR.muted, size: T.small, w: 18 });
    const fx = (m.S.sources || []).length > 1 ? sourceKeys(l, m, 38.4) + 0.6 : 41.6, fw = l.pw - 0.7 - fx; l.box(fx, 0.65, fw, 3.5, { r: 0.35, fill: '#ffffff' }); l.put(fw < 13 ? 'Find' : 'Find a category', fx + 0.9, 2.4, { color: '#757575', w: fw - 3.7 }); l.glyph('Magnify', fx + fw - 1.7, 2.4, 1.9, '#757575'); l.zone('search', fx, 0.65, fw, 3.5, { do: cmd('model.find'), tip: 'Find a category' });
  },
};
const KEYS = [['areas', 'Products', 'FolderOpenOutline', cmd('model.areas')], null, ['wall', 'Around you', 'Earth', cmd('model.whole')], ['force', 'Web', 'GraphOutline'], ['radial', 'Star', 'Star'], ['hierarchical', 'Tree', 'SitemapOutline'], null, ['open', 'Open links', 'ArrowExpandAll', cmd('model.expand')], ['add', 'Add', 'PlusBoxMultipleOutline', cmd('tool', { name: 'add' })], ['fit', 'Fit', 'CrosshairsGps', cmd('fit')], null, ['close', 'Close', 'Close', cmd('close')], ['exit', 'Exit VR', 'Home', cmd('exit')]];
const keyW = t => Math.max(3.6, Math.ceil(measure(t, Math.round(T.small * 36), 400) / 3.6 + 3) / 10), DOCK = 5.2;
const dock = {
  name: 'model-dock', slot: 'toolbar', room: ROOM, look: 'bar', pad: 0.4, typing: 'hide', size: [KEYS.reduce((a, k) => a + (k ? keyW(k[1]) : 0.4), 0.8), DOCK],
  layout(l, m) {
    const now = m.G.doc.layout.name; let x = l.x; for (const k of KEYS) {
      if (!k) { l.box(x + 0.18, 1.1, 0.05, DOCK - 2.2, { r: 0, fill: BAR.line }); x += 0.4; continue; } const [id, label, icon, does] = k, w = keyW(label), on = id === now || id === 'add' && m.S.mode.tool === 'add', off = id === 'open' && !m.sel.nodes.size ? 'Select a category first' : id === 'areas' && !(m.data.datamodel?.known || m.S.schema?.known || m.S.source?.known) ? 'There is no schema of this source in the explorer' : null, ink = off ? BAR.off : on ? '#ffffff' : BAR.text;
      if (on) l.box(x + 0.1, 0.55, w - 0.2, DOCK - 1.1, { r: 0.4, fill: l.C.tealFill }); l.glyph(icon, x + w / 2, 1.95, 1.9, ink); l.put(m.data.kind === 'mouse' && id === 'exit' ? '2D page' : label, x + w / 2, 3.75, { size: T.small, color: ink, align: 'center', w: w - 0.1 }); l.zone(id, x, 0.4, w, DOCK - 0.8, { off, do: does || cmd('model.layout', { name: id }) }); x += w;
    }
  },
};

// ---------- the card -------------------------------------------------------------------------
/** A Wiz schema says which types are linked, not in which direction. */
const twoWay = m => m.data.datamodel?.known?.directed === false, wayOf = (m, k) => (twoWay(m) ? 'SwapHorizontal' : k.out ? 'ArrowRight' : 'ArrowLeft');
const go = n => cmd('model.go', { name: n.category });
/** Links to other products, which are not in this room now. */
const awayOf = (d, n) => (d.model.area ? (d.schema.links || []).filter(x => x.source !== x.target && (x.source === n.category && !d.model.nodes.has(idOf(x.target)) || x.target === n.category && !d.model.nodes.has(idOf(x.source)))).map(x => ({ out: x.source === n.category, type: x.type, name: x.source === n.category ? x.target : x.source })) : []);
function category(l, m, n) {
  const s = l.state, look = m.style.cat(n.category), model = m.data.datamodel.model, links = linksOf(model, n.id), away = awayOf(m.data.datamodel, n), props = Object.entries(n.fields).sort(([a], [b]) => (a < b ? -1 : 1)), more = [...(model.near.get(n.id) || [])].filter(id => !m.G.doc.nodes.has(id)).length, wall = m.G.doc.layout.name === 'wall';
  l.chip(n.category, l.x, l.y + 0.1, { color: look.color, icon: m.style.node(n).icon, max: l.w - 4 }); l.y += 2.6; l.put(n.count == null ? 'Count not known' : n.count ? `${num(n.count)} in your data` : 'Not in your data', l.x, l.y + 0.7, { weight: 600, w: l.w }); l.y += 1.9; if (n.about) l.hint(n.about, { lines: 3 }); if (n.shared?.length) l.hint(`Shared by ${n.shared.join(', ')}`, { lines: 3 }); l.hint(`Labels: ${n.labels.join(', ')}`, { lines: 3 });
  l.buttons([{ id: 'expand', label: wall ? 'Open its links' : more ? `Open ${num(more)} more` : 'All links are here', icon: 'ArrowExpandAll', tone: 'primary', off: !links.length ? away.length ? 'Its links go to other products. The list below has them.' : 'It links to no other category' : !wall && !more ? 'Everything it links to is here' : null, do: cmd('model.expand', { ids: [n.id] }) }, { id: 'near', icon: 'CrosshairsGps', label: 'Bring here', do: go(n) }]); l.gap(0.2);
  l.tabs('tab', [{ id: 'links', label: `Links (${num(links.length + n.loops.length + away.length)})` }, { id: 'props', label: `Properties (${num(props.length)})` }], s.tab, t => { s.tab = t; });
  l.scroll(n.id + s.tab, b => {
    if (s.tab === 'links') { b.list(links, 4, k => { const o = model.nodes.get(k.other); b.row({ id: `link/${k.id}`, label: o.category, sub: k.type, icon: wayOf(m, k), color: b.C.muted, medal: m.style.node(o), do: go(o) }); }); for (const t of n.loops) b.hint(`${t} to another ${n.category}`, { lines: 2 }); if (away.length) { b.caption('In other products'); b.list(away, 4, k => { const c = m.data.datamodel.schema.categories[k.name]; b.row({ id: `away/${k.type}/${k.out}/${k.name}`, label: k.name, sub: `${k.type} · ${areaOf(m, c?.area)?.label || 'Other'}`, icon: wayOf(m, k), color: b.C.muted, medal: m.style.node({ kind: 'node', category: k.name, labels: [k.name], props: {} }), do: cmd('model.go', { name: k.name }) }); }); } if (!links.length && !n.loops.length && !away.length) b.empty('No relationships'); }
    else { for (const [k, t] of props) { b.put(k, b.x + 0.2, b.y + 1.1, { size: T.label, w: b.w - 5 }); b.put(t, b.x + b.w - 0.2, b.y + 1.1, { size: T.small, color: b.C.muted, align: 'right', w: 4.4 }); b.box(b.x, b.y + 2.15, b.w, 0.05, { r: 0, fill: b.C.line }); b.y += 2.2; } if (!props.length) b.empty('No properties'); }
  });
}
function relation(l, m, e) {
  l.hint('Relationship'); l.text(e.type, { size: 1.5, weight: 600, lines: 3 }); l.gap(0.5); const model = m.data.datamodel.model; for (const [w, id] of [['From', e.source], ['To', e.target]]) { const n = model.nodes.get(id); l.caption(twoWay(m) ? w === 'From' ? 'Between' : 'And' : w); l.row({ id: `end/${w}`, label: n.category, sub: n.count == null ? undefined : `${num(n.count)} in your data`, medal: m.style.node(n), do: go(n) }); }
}
/** What the card is about. Only what the model holds: a selection of the graph or of the source before this one is not for it. */
const subject = m => {
  const model = m.data.datamodel?.model, doc = m.G.doc; if (!model) return null; const held = [...m.sel.nodes].filter(id => model.nodes.has(id) && doc.nodes.has(id)).map(id => doc.nodes.get(id));
  if (held.length) return held.length > 1 ? { many: held } : { node: held[0] }; const e = m.sel.edges.size && doc.raw.get([...m.sel.edges][0]); return e && model.nodes.has(e.source) && model.nodes.has(e.target) ? { edge: e } : null;
};
const card = {
  name: 'model-card', slot: 'left', room: ROOM, size: [27, 40], show: m => !!subject(m), closeWith: cmd('select.clear'), state: () => ({ tab: 'links' }),
  layout(l, m) {
    const it = subject(m); if (!it) return; l.iconKey({ id: 'close', icon: 'Close', tip: 'Close', do: cmd('select.clear') }, l.x + l.w - 3, l.y - 0.3, 3.1); if (it.node) return category(l, m, it.node); if (it.edge) return relation(l, m, it.edge);
    l.text(plural(it.many.length, 'category', 'categories'), { size: 1.5, weight: 600 }); l.gap(0.4); l.buttons([{ id: 'expand', label: 'Open their links', icon: 'ArrowExpandAll', tone: 'primary', do: cmd('model.expand', { ids: it.many.map(n => n.id) }) }]); l.scroll('many', b => b.list(it.many, 4, n => b.row({ id: 'to/' + n.id, label: n.category, sub: n.count == null ? undefined : `${num(n.count)} in your data`, medal: m.style.node(n), do: go(n) })));
  },
};

// ---------- finding one ------------------------------------------------------------------------
/** Those whose name begins with the words, then those that hold them, then labels and properties. */
export function findCategories(schema, q) {
  const t = q.trim().toLowerCase(), all = Object.entries(schema?.categories || {}), by = (a, b) => (b[1].count || 0) - (a[1].count || 0) || (a[0] < b[0] ? -1 : 1); if (!t) return all.sort(by).map(([name, v]) => ({ name, v }));
  const out = [[], [], [], []]; for (const [name, v] of all) { const low = name.toLowerCase(), prop = Object.keys(v.props || {}).find(p => p.toLowerCase().includes(t)); if (low.startsWith(t)) out[0].push([name, v]); else if (low.includes(t)) out[1].push([name, v]); else if ((v.labels || []).some(x => x.toLowerCase().includes(t))) out[2].push([name, v]); else if (prop) out[3].push([name, v, prop]); }
  return out.flatMap(l => l.sort(by)).map(([name, v, prop]) => ({ name, v, prop }));
}
const find = {
  name: 'model-find', slot: 'search', room: ROOM, title: 'Find a category', icon: 'Magnify', size: [44, 31], fresh: true, state: () => ({}),
  layout(l, m) {
    const schema = m.data.datamodel?.schema; l.search('q', { placeholder: 'A category, a label or a property', enter: t => { const f = findCategories(schema, t)[0]; return f ? cmd('model.go', { name: f.name }) : null; } }); const q = l.value('q'), hits = findCategories(schema, q), low = q.trim().toLowerCase();
    l.scroll('list' + low, b => { if (!hits.length) return void b.empty('No match'); b.list(hits, 4, ({ name, v, prop }) => b.row({ id: 'cat/' + name, label: mark(name, low), sub: prop ? `Property ${prop}` : (v.labels || []).filter(x => x !== name).join(', ') || undefined, right: v.count == null ? undefined : num(v.count), medal: m.style.node({ kind: 'node', category: name, labels: v.labels || [name], props: {} }), do: cmd('model.go', { name }) })); });
  },
};

const areas = {
  name: 'model-areas', slot: 'search', room: ROOM, title: 'What to show', icon: 'FolderOpenOutline', size: [44, 31], fresh: true,
  layout(l, m) {
    const d = m.data.datamodel || {}, k = d.known; if (!k?.areas) return void l.empty('Reading the schema…'); const now = d.area || '', of = a => (a.have == null ? num(a.total) : `${num(a.have)} of ${num(a.total)}`), all = m.S.schema?.categories;
    l.hint(`${k.name} ${k.version}. ${k.have == null ? '' : 'The numbers say how many of the categories your data holds.'}`, { lines: 2 }); const rows = [...(m.S.source?.kind === 'graphql' ? [] : [{ id: '', label: 'What your data holds', n: num(Object.keys(all || {}).length) }]), { id: '*', label: `All of ${k.name}`, sub: 'Those with the most links', n: of(k) }, ...k.areas.map(a => ({ id: a.id, label: a.label, n: of(a) }))];
    l.scroll('areas', b => b.list(rows, rows.some(x => x.sub) ? 4 : 3, a => b.row({ id: 'area/' + a.id, label: a.label, sub: a.sub, right: a.n, bold: a.id === now, icon: a.id === now ? 'Check' : 'FolderOutline', do: cmd('model.area', { id: a.id }) })));
  },
};

/** The line about the saved model, for the menu of the room. */
export const aboutModel = m => { const item = cacheItem(m.data.cache, 'model'); return `Whole graph: ${wholeGraph(m.S.status)}. ${item ? cacheText(m.data.cache, item) : ''}`.trim(); };
const about = {
  name: 'model-about', slot: 'dialog', title: 'About this data model', icon: 'DatabaseOutline', size: [38, 'auto'],
  layout(l, m) { const d = m.data.datamodel || {}, item = cacheItem(m.data.cache, 'model'); l.text(`${num(d.model?.total || 0)} node categories and ${num(d.model?.types || 0)} relationship types.`); l.gap(0.4); l.hint(aboutModel(m), { lines: 6 }); l.gap(0.4); l.hint('Counts are of your data. Nothing of it is on the canvas here, and your graph is as you left it.', { lines: 3 }); l.buttons([{ id: 'refresh', label: 'Refresh', icon: 'Refresh', off: gate(m, 'cacheRefresh') || (item?.rebuilding ? 'Refreshing' : null), do: cmd('cache.refresh', { what: 'model' }) }]); },
};

export default [{ ...top, commands, start(a) { app = a; } }, dock, card, find, areas, about];
