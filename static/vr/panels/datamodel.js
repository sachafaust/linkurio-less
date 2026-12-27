// "Understand your data model", in the room of its own that schema.js lays out: the bar and the keys of that room, the card of
// a category or a relationship, the list to find one, and what the room does. The 2D page shows the same model in a window.
// All of the schema that ships with the explorer (data/schemas/), one module of it, or only what the data holds. Grey means that the data has none.
// Everything here reads /api/schema only. The graph on the canvas waits, as it was, in its own history.
import { mark } from '../text.js';
import { setPositions } from '../doc.js';
import { around, besideOf, docOf, fullOf, held, idOf, isWhole, linksOf, only, readModel, roundOf, shownLines, wallOf } from '../schema.js';
import { modeKeys, sourceKey } from './_frame.js';
import { BAR, T, gate, measure, num, plural } from './_kit.js';
import { iconOfLook, lookCells, nameOfLook, ROOTED } from './_looks.js';
import { cacheItem, cacheText, failed, readCache, wholeGraph } from './_server.js';

const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name }), ROOM = 'model', sleep = ms => new Promise(r => setTimeout(r, ms));
let app = null, asked = 0, reading = null;
const WAIT = 'Still loading. Try again in a moment.';
const M = () => app.data.datamodel || {}, here = () => app.S.room === ROOM, nodeAt = id => M().model?.nodes.get(id) || null;
const keyOf = s => JSON.stringify([Object.entries(s.categories || {}).map(([c, v]) => [c, v.count, Object.keys(v.props || {}).length]), (s.links || []).length, app.style.version]);

const MOST = { nodes: 4000, edges: 8000 }; // what the view can draw. The canvas budget is for the graph; here nothing may be missing
/** What the room shows of each source: '' what its data holds, '*' the whole schema, or one module of it. At first the whole schema, unless the data has nothing to do with it. */
const shows = new Map(), sorts = new Map(), byNow = () => sorts.get(app.S.source?.id) || 'name', whole = k => !!k && (k.have == null || k.have > 0 || !Object.keys(app.S.schema?.categories || {}).length), knownOf = () => M().known || app.S.schema?.known || app.S.source?.known || null, areaNow = () => shows.get(app.S.source?.id) ?? (whole(app.S.source?.kind === 'graphql' ? app.S.schema?.known || app.S.source?.known : app.S.schema?.known) ? '*' : ''), areaOf = (m, id) => m.data.datamodel?.known?.areas?.find(a => a.id === id);
/** Lays the wall out, a few milliseconds at a time, so the headset keeps its rate. */
async function build(schema, first, mine, area, by) {
  const model = readModel(schema, MOST, first), modules = by === 'module' && (!area || area === '*') && schema.known?.areas ? new Map(schema.known.areas.map(a => [a.id, a.label])) : null, fams = new Map((app.S.cfg?.families || []).map(f => [f.id, f])), color = c => app.style.cat(c).color;
  model.area = area && area !== '*' ? area : null; model.part = area !== '*' && !!schema.known; const steps = wallOf(model, c => { const id = app.style.familyOf(c), f = fams.get(id); return id ? { id, label: f?.label || id, color: f?.color || color(c) } : null; }, color, modules); let r = steps.next(), t = performance.now();
  while (!r.done) { if (performance.now() - t > 4 && !document.hidden) { await sleep(8); if (mine !== asked) return null; t = performance.now(); } r = steps.next(); } return { model, ...r.value };
}
/** Reads the model of the source. Gives false when it cannot be had, and says why. */
async function load(first = []) {
  const mine = ++asked, d = M(), src = app.S.source?.id, area = areaNow(), by = byNow(), gql = app.S.source?.kind === 'graphql', full = !!area || !gql && !!knownOf(); let busy = null; if (!d.model || (d.area || '') !== area || d.by !== by) { app.setBusy('Reading the data model…'); reading = busy = app.S.busy; } const slow = setTimeout(() => { if (mine === asked && !d.model) app.say({ text: 'A large database can take a minute. Your Mac keeps the result.', ms: 8000 }); }, 3000);
  try {
    const schema = await app.api(full ? '/api/schema?known=1' : gql ? '/api/schema?full=1' : '/api/schema', null, { ms: 120000 }); if (mine !== asked || src !== app.S.source?.id) return false; if (!gql && !full) { app.S.schema = schema; if (schema.known) return load(first); } void readCache(app); const has = held(schema);
    if (area ? !schema.known || area !== '*' && !schema.known.areas.some(a => a.id === area) : schema.known && !gql && !Object.keys(has.categories).length) { if (shows.get(src) === area || !area) { if (area) shows.set(src, ''); else shows.set(src, '*'); return load(first); } } // another database now, or an empty one
    const part = area && area !== '*' ? only(schema, area) : full && !area ? has : schema, key = `${area}|${by}|${keyOf(part)}`;
    if (!d.model || d.key !== key || first.length || d.src !== src) { const got = await build(part, first, mine, area, by); if (!got || src !== app.S.source?.id) return false; await app.warm?.(got.districts); if (mine !== asked || src !== app.S.source?.id) return false; kept = stillOut(); app.data.datamodel = { ...got, schema, full: fullOf(schema), key, src, area, by, known: schema.known || null }; } else { kept = stillOut(); const k = schema.known || null, old = d.known; Object.assign(app.data.datamodel, { schema, full: fullOf(schema), known: k && !k.areas && old?.areas && k.have === old.have && k.version === old.version ? old : k }); } return true;
  } catch (e) { if (mine === asked) app.say({ text: failed(e), ms: 6000, error: true, cue: 'refused' }); return false; } finally { clearTimeout(slow); if (busy && app.S.busy === busy) app.setBusy(null); }
}
const wall = () => docOf(M().model, null, M().pos, { name: 'wall' });
/** The new wall after a change of what it shows. What the wearer pulled out stays out. */
let kept = new Map(); const wallNow = () => docOf(M().model, null, new Map([...M().pos, ...[...kept].filter(([id]) => M().model.nodes.has(id))]), { name: 'wall' }), stillOut = () => new Map(here() && onTheWall() && M().src === app.S.source.id ? moved().map(id => [id, app.S.doc.pos.get(id)]) : []);
const nameOf = id => nodeAt(id)?.category || 'a category';

/** What to say when a model shows. All of it, or what the limit left out. */
function told(name = '') {
  const { model, known: k, area } = M(), own = k && area === '*' ? model.total - k.total : 0, who = name ? `${name}: ` : '', all = `${plural(model.total, 'type')} and ${plural(model.links.length + model.selfs.length, 'link')}`, lone = M().full.lone.length, hint = !toldPull && app.space.first > 1.05 ? ' Grab it and pull to come inside.' : ''; if (hint) toldPull = true;
  const part = M().area && M().area !== '*' && M().known.areas.find(a => a.id === M().area);
  if (part) return app.say({ ms: 7000, text: `${part.label}: ${plural(part.total, 'type')} of ${num(M().full.types)}${part.have == null ? '' : part.have === part.total ? ', all in your data' : `, ${num(part.have)} in your data. The grey ones are not`}.` });
  app.say({ ms: 9000, text: model.left ? `${who}${name ? 'the' : 'The'} ${num(model.nodes.size)} categories with the most links, of ${num(model.total)}. Find lists them all.`
    : area === '*' && k ? `${name || `All of ${k.name}${k.version ? ` ${k.version}` : ''}${own > 0 ? `, and ${num(own)} of your own` : ''}`}: ${all}.${k.have == null || k.have === k.total ? '' : k.have ? ` Your data holds ${num(heldOf(model))}; the others are grey.` : ' Your data holds none of them yet, so all are grey.'}${lone > 9 && !hint ? ` ${num(lone)} have no link in the schema: their ring is broken.` : ''}${hint}` : `${who || 'What your data holds: '}${all}.${hint}` });
}
const heldOf = model => [...model.nodes.values()].filter(n => n.count !== 0).length;
/** The first time in the headset the controllers say what they do here, the left one too. */
let shownControls = false; function controls() { if (shownControls || !app.inVr()) return; shownControls = true; app.showControls(14000); }
/** Where everything belongs in the picture that shows: on the wall, or where the layout put it. */
const homeOf = (d = app.S.doc) => (d.layout.name === 'wall' ? M().pos : d.layout.home) || null, onTheWall = () => app.S.doc.layout.name === 'wall';
const moved = () => { const d = app.S.doc, at = homeOf(d); return !at ? [] : [...d.nodes.keys()].filter(id => { const a = d.pos.get(id), b = at.get(id); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.02; }); };
const names = ids => (ids.length === 1 ? nameOf(ids[0]) : plural(ids.length, 'category', 'categories'));
let toldMove = false, toldPull = false;
const commands = {
  async 'model.open'({ at } = {}) {
    if (here()) return at ? commands['model.go']({ name: at }) : true; if (app.S.busy || app.ops.running) return app.refuse(WAIT); app.ui.close('search'); app.ui.close('commands');
    if (!await load(at ? [at] : [])) return false; if (!M().model.nodes.size) return app.refuse('This source has no categories yet'); for (const src = app.S.source?.id, t = performance.now(); app.S.busy || app.ops.running;) { await sleep(120); if (src !== app.S.source?.id || !M().model) return false; if (performance.now() - t > 60000) return app.refuse('The data model is ready. Open it when the graph has loaded.'); } if (here()) return false; app.enter(ROOM, wall()); if (at) return commands['model.go']({ name: at }); // never into the middle of other work
    told(); controls(); return true;
  },
  /** The wearer let go of categories that they pulled along. Nearly back in its place means in its place. */
  'model.moved'({ ids, pos }) {
    if (!here()) return false; const at = homeOf(), to = new Map([...pos].map(([id, p]) => { const h = at?.get(id); return [id, h && Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2]) < 0.12 ? h : p]; })); const list = app.history.commit(setPositions(app.S.doc, to), `moving ${names(ids)}`, app.S.sel);
    if (!list || !moved().length) app.rebuild(); else if (!toldMove) { toldMove = true; app.say({ text: onTheWall() ? 'It stays where you put it. Drag it again at any time. Around you puts everything back.' : 'It stays where you put it. Its menu puts it back.', ms: 7000 }); } return true;
  },
  /** Brings categories out of the wall, to about an arm's length and a half. */
  'model.pull'({ ids } = {}) {
    settle(); const list = (ids || [...app.S.sel.nodes]).filter(id => app.S.doc.pos.has(id)); if (!list.length) return app.refuse('Select a category first');
    app.history.commit(setPositions(app.S.doc, new Map(list.map(id => { const p = app.S.doc.pos.get(id), k = 1.1 / (Math.hypot(...p) || 1); return [id, p.map(x => x * k)]; }))), `pulling ${names(list)} out`, app.S.sel); app.space.settle(app.indexes(list), { face: true }); return true;
  },
  'model.put'({ ids } = {}) {
    settle(); const home = homeOf(), out = moved(), list = ids ? out.filter(id => ids.includes(id)) : out; if (!list.length) return app.refuse('Everything is in its place'); app.history.commit(setPositions(app.S.doc, new Map(list.map(id => [id, home.get(id)]))), `putting ${names(list)} back`, app.S.sel);
    app.say({ text: `Put ${names(list)} back`, ms: 5000, action: { label: 'Undo', run: { cmd: 'undo' } } }); return true;
  },
  /** By the first word of the names, or by the module of the source that reads them. */
  async 'model.sort'({ by }) {
    if (!here()) return false; if (app.S.busy) return app.refuse(WAIT); const src = app.S.source.id, was = byNow(), sel = [...app.S.sel.nodes]; if (by === 'module' && !knownOf()) return app.refuse('There is no schema of this source in the explorer'); if (by === 'module' && M().area && M().area !== '*') return app.refuse('One module is on show. Show has all of them'); if (by === was) return commands['model.whole'](); sorts.set(src, by);
    if (!await load()) { if (sorts.get(src) === by) sorts.set(src, was); return false; } if (!here() || src !== app.S.source.id) return false; app.enter(ROOM, wallNow()); app.setSel({ nodes: new Set(sel), edges: new Set(), last: null });
    app.say({ text: by === 'module' ? `One field for each of the ${num(M().districts.length)} modules of ${M().known?.name || 'this source'}` : 'Grouped by the names of the categories', ms: 5000 }); return true;
  },
  'model.close'() { app.ui.close('model-find'); asked++; if (reading && app.S.busy === reading) app.setBusy(null); return app.enter('graph'); },
  /** After a refresh the room shows the new model, on the wall. */
  async 'model.reload'() { if (!here()) return true; const was = [...app.S.sel.nodes], key = M().key; if (!await load() || !here()) return false; if (M().key === key) { app.touch(); return true; } app.enter(ROOM, wallNow()); app.setSel({ nodes: new Set(was), edges: new Set(), last: null }); return true; },
  /** Another source: its model takes the place of this one. Without one, the graph of that source shows. */
  async 'model.swap'() { app.ui.close('model-find'); app.ui.close('model-about'); const src = app.S.source.id, ok = await load(); if (!here() || src !== app.S.source.id) return false; if (!ok) { app.enter('graph'); return false; } if (!M().model.nodes.size) { app.enter('graph'); return app.refuse(`${app.S.source.label} has no categories yet`); } app.enter(ROOM, wall()); told(app.S.source.label); return true; },
  /** The list of products. The first time it asks for the whole schema. */
  'model.layouts'() { app.ui.closeMenu(); app.ui.open('model-layouts'); app.touch(); return true; },
  async 'model.areas'() {
    if (!knownOf()) return app.refuse('There is no schema of this source in the explorer'); if (!M().model || app.S.busy) return app.refuse(WAIT); app.ui.closeMenu(); app.ui.close('model-find'); const src = app.S.source.id;
    if (!M().known?.areas) { app.setBusy('Reading the schema…'); try { const s = await app.api('/api/schema?known=1', null, { ms: 60000 }); if (src !== app.S.source.id || !M().model) return false; M().known = s.known; } catch (e) { return app.refuse(failed(e)); } finally { app.setBusy(null); } } if (!here()) return false;
    app.ui.open('model-areas'); app.touch(); return true;
  },
  /** Shows one product of the schema, all of it, or what the data holds. */
  async 'model.area'({ id = '' }) {
    if (!here()) return false; if (app.S.busy) return app.refuse(WAIT); const src = app.S.source.id, was = areaNow(), areas = M().known; app.ui.close('model-areas'); shows.set(src, id); const ok = await load(); if (src !== app.S.source.id) return false;
    if (!ok) { if (shows.get(src) === id) shows.set(src, was); return false; } if (!here()) return false; if (!M().model.nodes.size) { shows.set(src, was); await load(); return app.refuse('There is nothing to show for it'); } M().known ||= areas; app.enter(ROOM, wallNow()); told(); return true;
  },
  /** What the picture shows of the schema, and what it leaves out. */
  'model.shown'() { if (!here() || !M().model) return app.refuse(WAIT); app.ui.closeMenu(); app.ui.toggle('model-shown'); app.touch(); return true; },
  /** Everything: the whole schema of the source, also what the data does not hold, with every link. */
  async 'model.all'() {
    if (!here()) return false; app.ui.close('model-shown'); if (knownOf() && areaNow() !== '*' && !await commands['model.area']({ id: '*' })) return false; if (!isWhole(app.S.doc, M().model)) commands['model.whole'](); return true;
  },
  'model.find'() { app.ui.closeMenu(); app.ui.open('model-find'); app.ui.focus('model-find', 'q'); app.touch(); return true; },
  /** Goes to a category by name. One that the limit left out comes in with what it links to. */
  async 'model.go'({ name }) {
    if (!M().model) return app.refuse(WAIT);    app.ui.close('model-find'); const id = idOf(name); if (!nodeAt(id)) {
      const to = M().schema?.categories?.[name]?.area, src = app.S.source.id, was = M().area || '', move = to && was !== '*' && to !== was, next = was ? to : '*'; if (!M().schema?.categories?.[name]) return app.refuse(`There is no ${name} in this model`); if (app.S.busy) return app.refuse(WAIT);
      if (move) shows.set(src, next); if (!await load([name])) { if (move && shows.get(src) === next) shows.set(src, was); return false; } if (!here()) return false; if (!nodeAt(id)) return app.refuse(`There is no ${name} in this model`); app.enter(ROOM, wallNow()); if (to && M().area && M().area !== '*') told(); }
    if (!app.S.doc.nodes.has(id)) { const doc = app.S.doc, spots = new Map(doc.pos), token = app.history.commit(isWhole(doc, M().model) ? doc : docOf(M().model, new Set([...doc.nodes.keys(), id]), spots, doc.layout), `adding ${name}`, app.S.sel); await place([id], token); }
    app.setSel({ nodes: new Set([id]), edges: new Set(), last: { kind: 'node', id } }); app.space.centre(app.indexes([id])); app.view.pulse(app.indexes([id])); return true;
  },
  /** Opens what categories link to. From the wall only that part steps forward; there, it adds to what is shown. */
  async 'model.expand'({ ids }) {
    settle(); const model = M().model; if (!model) return app.refuse(WAIT); const list = (ids || [...app.S.sel.nodes]).filter(id => model.nodes.has(id)); if (!list.length) return app.refuse('Select a category first'); const doc = app.S.doc, onWall = doc.layout.name === 'wall', near = around(model, list), who = list.length === 1 ? nameOf(list[0]) : plural(list.length, 'category', 'categories');
    if (near.size === list.length) return app.refuse(list.some(id => awayOf(M(), model.nodes.get(id)).length) ? `The links of ${who} go to categories that are not shown. Its card lists them.` : `${who} ${list.length === 1 ? 'links' : 'link'} to no other category`); const want = onWall ? near : new Set([...doc.nodes.keys(), ...near]), fresh = [...want].filter(id => onWall || !doc.nodes.has(id)); if (!fresh.length) return app.refuse(`Everything ${who} links to is here`);
    const from = new Map(doc.pos); for (const id of fresh) if (!onWall) from.set(id, doc.pos.get(list.find(x => model.near.get(x).has(id))) || [0, 0, 0]); const token = app.history.commit(docOf(model, want, from, onWall ? { name: 'radial', root: list[0], home: null } : { ...doc.layout }), `opening ${who}`, app.S.sel);
    app.setSel({ nodes: new Set(list), edges: new Set(), last: { kind: 'node', id: list[0] } }); await place(['force', 'families'].includes(doc.layout.name) ? fresh : null, token); if (here()) app.say({ text: onWall ? `${who} and the ${num(near.size - list.length)} it links to` : `Added ${plural(fresh.length, 'category', 'categories')}`, ms: 2500 }); return true;
  },
  /** The wall, or on the wall: what was pulled out goes back. */
  'model.whole'() { if (!M().model) return app.refuse(WAIT); const { choice } = app.ops; if (choice.bounced('wall')) return true; if (settle() && onTheWall()) return true; if (app.S.doc.layout.name === 'wall') { app.space.fit(); if (moved().length) commands['model.put'](); return true; } app.history.commit(wall(), `the ${nameOfLook('wall')} layout`, app.S.sel); app.space.fit(false); const at = app.indexes(app.S.sel.nodes); if (at.length) app.space.centre(at); return true; },
  /** Another picture. The one that shows already: from another category if that is selected now, else what was pulled out goes back, else all of it comes into view. */
  async 'model.layout'({ name }) {
    if (name === 'wall') return commands['model.whole'](); if (!M().model) return app.refuse(WAIT); const { choice } = app.ops; if (choice.bounced(name) || choice.working === name) return true; settle();
    const { layout, nodes } = app.S.doc, picked = [...app.S.sel.nodes].find(id => nodes.has(id)) ?? null, root = ROOTED.includes(name) ? picked ?? layout.root ?? null : layout.root ?? null;
    if (name === layout.name && root === (layout.root ?? null)) { if (moved().length) return commands['model.put'](); app.space.fit(); return true; }
    return choice.make(name, `the ${nameOfLook(name)} layout`, d => ({ ...d, layout: { ...d.layout, name, root, home: null, bands: null } }), token => place(null, token));
  },
  async 'model.remove'({ ids }) { settle(); const doc = app.S.doc, gone = new Set(ids), left = new Set([...doc.nodes.keys()].filter(id => !gone.has(id))); if (doc.layout.name === 'wall') return app.refuse('The wall always shows the whole model'); if (!left.size) return commands['model.whole'](); const token = app.history.commit(docOf(M().model, left, doc.pos, doc.layout), `putting ${ids.length === 1 ? nameOf(ids[0]) : plural(ids.length, 'category', 'categories')} away`, app.S.sel); if (doc.layout.name === 'layers') await place(null, token); return true; },
};
/** A layout that is still on its way is let go of, before anything else changes the picture. */
function settle() { if (!app.ops.choice.working) return false; app.halt(); return app.ops.choice.end(); }
/** Finds places: for the new ones only, or for all of them. False: it did not get there. */
async function place(only, token = null) {
  const doc = app.S.doc, { name, root, orientation, home, wide } = doc.layout; if (name === 'wall') return true;
  if (only && home) { const pos = besideOf(doc.pos, [...only], M().model.near); app.positions(token, pos, { home: new Map([...home, ...pos]), ...(name === 'layers' && { bands: null }) }); app.space.settle(app.indexes(app.S.sel.nodes)); return true; }
  let round = null; const r = await app.arrange({ name, root, orientation, live: false, fit: true, shape: (at, floors) => (round = roundOf(at, name, floors)).at }); if (r.ok && r.pos.size) app.positions(token, r.pos, { home: r.pos, wide: round?.wide ?? wide, bands: round?.bands || null }); return !!r.ok;
}

// ---------- the bar and the keys ------------------------------------------------------------
const top = {
  name: 'model-top', slot: 'top', room: ROOM, look: 'bar', size: [73, 4.8],
  layout(l, m) {
    const y = 0.7, s = 3.4, h = m.history, d = m.data.datamodel || {}, n = m.G.doc.nodes.size, all = d.model?.nodes.size || n, x = modeKeys(l, m, 0.7) + 0.4;
    l.iconKey({ bar: true, id: 'undo', icon: 'ArrowLeft', tip: 'Undo', off: h?.canUndo ? null : 'Nothing to undo', do: cmd('undo') }, x, y, s); l.iconKey({ bar: true, id: 'redo', icon: 'ArrowRight', tip: 'Redo', off: h?.canRedo ? null : 'Nothing to redo', do: cmd('redo') }, x + s, y, s);
    const tx = x + 2 * s + 0.6, part = areaOf(m, d.area) || (d.area === '*' ? d.known : null), lines = m.G.nodes.length && d.full ? shownLines(m.data.drawn?.() || { nodes: n, links: m.G.counts.shownCurves }, d.full) : ['', ''], least = lines[0].startsWith('All ') && lines[1].startsWith('All '), sub = least ? `${lines[0]} and ${lines[1].slice(4)}` : lines.join(', '), sx = tx + Math.max(13, Math.ceil(measure(sub, Math.round(T.small * 36), 400) / 36 + 3.2));
    l.put(d.area === '*' ? 'The whole schema' : part?.label || (d.known ? 'What your data holds' : 'Data model'), tx, 1.65, { color: BAR.text, weight: 600, w: sx - tx - 2.6 }); l.put(sub, tx, 3.35, { color: least ? BAR.muted : '#f3c46a', size: T.small, w: sx - tx - 2.4 }); l.glyph('MenuDown', sx - 1.6, 2.4, 1.6, BAR.muted); l.zone('shown', tx - 0.4, 0.4, sx - tx, 4, { do: cmd('model.shown'), tip: 'What is on show, and what is not' });
    const fx = (m.S.sources || []).length > 1 ? sourceKey(l, m, sx + 0.3) + 0.6 : sx + 0.3, fw = l.pw - 0.7 - fx; l.box(fx, 0.65, fw, 3.5, { r: 0.35, fill: '#ffffff' }); l.put(fw < 13 ? 'Find' : 'Find a category', fx + 0.9, 2.4, { color: '#757575', w: fw - 3.7 }); l.glyph('Magnify', fx + fw - 1.7, 2.4, 1.9, '#757575'); l.zone('search', fx, 0.65, fw, 3.5, { do: cmd('model.find'), tip: 'Find a category' });
  },
};
const KEYS = [['areas', 'Show', 'Eye', cmd('model.areas')], ['module', 'By module', 'FolderOpenOutline'], null, ['layout', 'Layout', 'Earth', cmd('model.layouts')], null, ['open', 'Open links', 'ArrowExpandAll', cmd('model.expand')], ['add', 'Add', 'PlusBoxMultipleOutline', cmd('tool', { name: 'add' })], ['powers', 'Powers', 'AutoFix', cmd('dialog', { name: 'powers' })], ['fit', 'Fit', 'CrosshairsGps', cmd('fit')], null, ['shot', 'Photo', 'Camera', cmd('shot.take')], ['controls', 'Controls', 'HelpCircleOutline', cmd('help')], ['close', 'Close', 'Close', cmd('close')], ['exit', 'Exit VR', 'Home', cmd('exit')]];
const TIPS = { areas: 'What to show: the whole schema, one module, or what your data holds', module: 'One field for each module of the source, or by name', layout: 'Around you, layers, a web, a star, a tree or families', powers: 'Seven ways to look at the schema with your hands', controls: 'What each hand and button does here', shot: 'Take a screenshot. It counts to three first' };
const keyW = t => Math.max(3.6, Math.ceil(measure(t, Math.round(T.small * 36), 400) / 3.6 + 3) / 10), DOCK = 5.2;
const dock = {
  name: 'model-dock', slot: 'toolbar', room: ROOM, look: 'bar', pad: 0.4, typing: 'hide', size: [KEYS.reduce((a, k) => a + (k ? keyW(k[1]) : 0.4), 0.8), DOCK],
  layout(l, m) {
    const now = m.G.doc.layout.name, by = m.data.datamodel?.by, known = !!(m.data.datamodel?.known || m.S.schema?.known || m.S.source?.known); let x = l.x; for (const k of KEYS) {
      if (!k) { l.box(x + 0.18, 1.1, 0.05, DOCK - 2.2, { r: 0, fill: BAR.line }); x += 0.4; continue; } const [id, label, glyph, does] = k, icon = id === 'layout' ? iconOfLook(now) : glyph, w = keyW(label), on = id === 'module' && by === 'module' || id === 'add' && m.S.mode.tool === 'add', off = id === 'open' && !m.sel.nodes.size ? 'Select a category first' : id === 'module' && m.data.datamodel?.area && m.data.datamodel.area !== '*' ? 'One module is on show. Show has all of them' : (id === 'areas' || id === 'module') && !known ? 'There is no schema of this source in the explorer' : null, ink = off ? BAR.off : on ? '#ffffff' : BAR.text;
      if (on) l.box(x + 0.1, 0.55, w - 0.2, DOCK - 1.1, { r: 0.4, fill: l.C.tealFill }); l.glyph(icon, x + w / 2, 1.95, 1.9, ink); l.put(m.data.kind === 'mouse' && id === 'exit' ? '2D page' : label, x + w / 2, 3.75, { size: T.small, color: ink, align: 'center', w: w - 0.1 }); l.zone(id, x, 0.4, w, DOCK - 0.8, { off, tip: TIPS[id], do: id === 'module' ? cmd('model.sort', { by: by === 'module' ? 'name' : 'module' }) : does || cmd('model.layout', { name: id }) }); x += w;
    }
  },
};

// ---------- the card -------------------------------------------------------------------------
/** A Wiz schema says which types are linked, not in which direction. */
const twoWay = m => m.data.datamodel?.known?.directed === false, wayOf = (m, k) => (twoWay(m) ? 'SwapHorizontal' : k.out ? 'ArrowRight' : 'ArrowLeft');
const go = n => cmd('model.go', { name: n.category });
/** Links to other products, which are not in this room now. */
const awayOf = (d, n) => (d.model.part ? (d.schema.links || []).filter(x => x.source !== x.target && (x.source === n.category && !d.model.nodes.has(idOf(x.target)) || x.target === n.category && !d.model.nodes.has(idOf(x.source)))).map(x => ({ out: x.source === n.category, type: x.type, name: x.source === n.category ? x.target : x.source })) : []);
function category(l, m, n) {
  const s = l.state, model = m.data.datamodel.model, links = linksOf(model, n.id), away = awayOf(m.data.datamodel, n), props = Object.entries(n.fields).sort(([a], [b]) => (a < b ? -1 : 1)), more = [...(model.near.get(n.id) || [])].filter(id => !m.G.doc.nodes.has(id)).length, wall = m.G.doc.layout.name === 'wall';
  const many = links.length + n.loops.length + away.length, at = m.G.doc.pos.get(n.id), h = homeOf(m.G.doc)?.get(n.id), out = at && h && Math.hypot(at[0] - h[0], at[1] - h[1], at[2] - h[2]) > 0.02; l.put([n.count == null ? 'Count not known' : n.count ? `${num(n.count)} in your data` : 'Not in your data', n.lone ? 'No link in the schema' : plural(many, 'link'), `${num(props.length)} properties`].join(' · '), l.x, l.y + 0.7, { size: T.label, w: l.w }); l.y += 1.9;
  if (!s.open) { l.gap(0.2); l.buttons([{ id: 'more', label: 'Details', icon: 'FormatListBulleted', tone: 'primary', do: () => { s.open = true; } }, { id: out ? 'put' : 'pull', label: out ? 'Put it back' : 'Pull it out', icon: out ? 'ArrowCollapseAll' : 'SelectionDrag', do: cmd(out ? 'model.put' : 'model.pull', { ids: [n.id] }) }]); return; } if (n.area && areaOf(m, n.area)) l.hint(`Module: ${areaOf(m, n.area).label}`); if (n.about) l.hint(n.about, { lines: 3 }); if (n.shared?.length) l.hint(`Shared by ${n.shared.join(', ')}`, { lines: 3 }); l.hint(`Labels: ${n.labels.join(', ')}`, { lines: 3 });
  l.buttons([{ id: 'expand', label: wall ? 'Open its links' : more ? `Open ${num(more)} more` : 'All links are here', icon: 'ArrowExpandAll', tone: 'primary', off: !links.length ? away.length ? 'Its links go to categories that are not shown. The list below has them.' : 'It links to no other category' : !wall && !more ? 'Everything it links to is here' : null, do: cmd('model.expand', { ids: [n.id] }) }, { id: 'near', icon: 'CrosshairsGps', label: 'Bring here', do: go(n) }]); l.gap(0.2);
  l.tabs('tab', [{ id: 'links', label: `Links (${num(links.length + n.loops.length + away.length)})` }, { id: 'props', label: `Properties (${num(props.length)})` }], s.tab, t => { s.tab = t; });
  l.scroll(n.id + s.tab, b => {
    if (s.tab === 'links') { b.list(links, 4, k => { const o = model.nodes.get(k.other); b.row({ id: `link/${k.id}`, label: o.category, sub: k.type, icon: wayOf(m, k), color: b.C.muted, medal: m.style.node(o), do: go(o) }); }); for (const t of n.loops) b.hint(`${t} to another ${n.category}`, { lines: 2 }); if (away.length) { b.caption(model.area ? 'In other modules' : 'Not in your data'); b.list(away, 4, k => { const c = m.data.datamodel.schema.categories[k.name]; b.row({ id: `away/${k.type}/${k.out}/${k.name}`, label: k.name, sub: `${k.type} · ${areaOf(m, c?.area)?.label || 'Other'}`, icon: wayOf(m, k), color: b.C.muted, medal: m.style.node({ kind: 'node', category: k.name, labels: [k.name], props: {} }), do: cmd('model.go', { name: k.name }) }); }); } if (!links.length && !n.loops.length && !away.length) b.empty(n.lone ? 'The schema names no link of this type' : 'No relationships'); }
    else { for (const [k, t] of props) { b.put(k, b.x + 0.2, b.y + 1.1, { size: T.label, w: b.w - 5 }); b.put(t, b.x + b.w - 0.2, b.y + 1.1, { size: T.small, color: b.C.muted, align: 'right', w: 4.4 }); b.box(b.x, b.y + 2.15, b.w, 0.05, { r: 0, fill: b.C.line }); b.y += 2.2; } if (!props.length) b.empty('No properties'); }
  });
}
function relation(l, m, e) {
  const y = l.y; l.within(l.x, l.w - 3.6, () => l.text(e.type, { size: 1.35, weight: 600, lines: 2 })); l.y = y + 4.2; const model = m.data.datamodel.model; for (const [w, id] of [['From', e.source], ['To', e.target]]) { const n = model.nodes.get(id); l.row({ id: `end/${w}`, label: n.category, right: twoWay(m) ? undefined : w, medal: m.style.node(n), do: go(n) }); }
}
/** What the card is about. Only what the model holds: a selection of the graph or of the source before this one is not for it. */
const subject = m => {
  const model = m.data.datamodel?.model, doc = m.G.doc; if (!model) return null; const held = [...m.sel.nodes].filter(id => model.nodes.has(id) && doc.nodes.has(id)).map(id => doc.nodes.get(id));
  if (held.length) return held.length > 1 ? { many: held } : { node: held[0] }; const e = m.sel.edges.size && doc.raw.get([...m.sel.edges][0]); return e && model.nodes.has(e.source) && model.nodes.has(e.target) ? { edge: e } : null;
};
const card = {
  // Small, and under the view, until its details are asked for. It can be dragged anywhere, by any part that is no button.
  name: 'model-card', slot: 'left', room: ROOM, grab: true, at: { bottom: -18.8, high: { bottom: -23.8 }, flat: { az: -42, bottom: -34 } }, size: (m, host) => { const it = subject(m); return [27, it?.edge ? 15.4 : host.state.open ? 34 : it?.node ? 10.6 : 8.6]; }, show: m => !!subject(m), closeWith: cmd('select.clear'), state: () => ({ tab: 'links', open: false }),
  layout(l, m) {
    const it = subject(m); if (!it) return; const s = l.state, y = l.y - 0.3; l.iconKey({ id: 'close', icon: 'Close', tip: 'Close', do: cmd('select.clear') }, l.x + l.w - 3, y, 3.1); if (s.open && !it.edge) l.iconKey({ id: 'less', icon: 'Minus', tip: 'Make it small', do: () => { s.open = false; } }, l.x + l.w - 6.1, y, 3.1);
    if (it.node) { l.chip(it.node.category, l.x, l.y + 0.1, { color: m.style.cat(it.node.category).color, icon: m.style.node(it.node).icon, max: l.w - (s.open ? 7 : 4) }); l.y += 2.9; } if (it.node) return category(l, m, it.node); if (it.edge) return relation(l, m, it.edge);
    l.put(plural(it.many.length, 'category', 'categories'), l.x, l.y + 1.2, { size: 1.5, weight: 600, w: l.w - 7 }); l.y += 2.9; if (!s.open) return void l.buttons([{ id: 'more', label: 'Details', icon: 'FormatListBulleted', tone: 'primary', do: () => { s.open = true; } }, { id: 'pull', label: 'Pull them out', icon: 'SelectionDrag', do: cmd('model.pull', { ids: it.many.map(n => n.id) }) }]);
    l.buttons([{ id: 'expand', label: 'Open their links', icon: 'ArrowExpandAll', tone: 'primary', do: cmd('model.expand', { ids: it.many.map(n => n.id) }) }]); l.scroll('many', b => b.list(it.many, 4, n => b.row({ id: 'to/' + n.id, label: n.category, sub: n.count == null ? undefined : `${num(n.count)} in your data`, medal: m.style.node(n), do: go(n) })));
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
  name: 'model-areas', slot: 'search', room: ROOM, title: 'What to show', icon: 'Eye', size: [44, 29.8], fresh: true,
  layout(l, m) {
    const d = m.data.datamodel || {}, k = d.known; if (!k?.areas) return void l.empty('Reading the schema…'); const now = d.area || '', of = a => (a.have == null ? num(a.total) : `${num(a.have)} of ${num(a.total)}`), n = Object.values(d.schema?.categories || {}).filter(v => v.count !== 0).length;
    l.segment('by', [{ id: 'name', label: 'Arrange by name' }, { id: 'module', label: 'Arrange by module' }], d.by || 'name', id => [{ close: true }, cmd('model.sort', { by: id })]); l.gap(0.3); l.hint(`${k.name} ${k.version}. ${k.have == null ? '' : 'The numbers say how many of the categories your data holds.'}`, { lines: 2 }); const rows = [{ id: '*', label: `All of ${k.name}`, n: of(k) }, ...(m.S.source?.kind === 'graphql' ? [] : [{ id: '', label: 'Only what your data holds', n: num(n) }]), ...k.areas.map(a => ({ id: a.id, label: a.label, n: of(a) }))];
    l.scroll('areas', b => b.list(rows, 3, a => b.row({ id: 'area/' + a.id, label: a.label, sub: a.sub, right: a.n, bold: a.id === now, icon: a.id === now ? 'Check' : 'FolderOutline', do: cmd('model.area', { id: a.id }) })));
  },
};

const layouts = {
  name: 'model-layouts', slot: 'search', room: ROOM, title: 'Layout', icon: 'Earth', size: [32, 'auto'],
  layout(l, m) { l.y = lookCells(l, m, l.x, l.y, l.w, 7, { gap: [0.5, 0.5], tips: true, run: c => [{ close: true }, c] }) - 0.1; },
};

/** The account of what is on show. The numbers are counted from the picture, not from the schema. */
const shownPanel = {
  name: 'model-shown', slot: 'search', room: ROOM, title: 'What is on show', icon: 'Eye', size: (m, host) => [44, host?.state?.list ? 33 : 'auto'], fresh: true, state: () => ({ list: false }),
  layout(l, m) {
    const d = m.data.datamodel || {}, k = d.known, s = l.state; if (!d.full) return void l.empty('Reading the schema…'); const on = m.data.drawn(), all = d.full, lines = shownLines(on, all), whole = on.nodes >= all.types && on.links >= all.links, who = k ? k.name : m.S.source?.label || 'this source';
    if (s.list) { l.buttons([{ id: 'less', label: 'Back', icon: 'ArrowLeft', do: () => { s.list = false; } }]); l.scroll('lone', b => b.list(all.lone, 4, c => b.row({ id: 'lone/' + c, label: c, medal: m.style.node({ kind: 'node', category: c, labels: [c], props: {} }), do: cmd('model.go', { name: c }) }))); return; }
    l.text(`${lines[0]}`, { weight: 600 }); l.text(`${lines[1]}${on.loops ? `, ${num(on.loops)} of them from a type to itself` : ''}`, { weight: 600 }); l.gap(0.3);
    for (const t of leftOut(d, m.G.doc)) l.hint(t, { lines: 4 }); if (whole) l.hint('Nothing is left out or put together. A thin line is a long link. Select a type to bring its links out.', { lines: 3 });
    l.hint(`${num(m.data.names())} names are in view. Every name that has room shows: pull the picture closer for more.`, { lines: 3 }); if (all.loose) l.hint(`${plural(all.loose, 'more link')} of the schema ${all.loose === 1 ? 'names' : 'name'} a type that is not in it, so ${all.loose === 1 ? 'it is' : 'they are'} not drawn.`, { lines: 3 });
    if (d.schema.sampled?.length) l.hint(`Your data has more than 200,000 of ${d.schema.sampled.slice(0, 3).join(', ')}${d.schema.sampled.length > 3 ? ` and ${num(d.schema.sampled.length - 3)} more` : ''}. Only that many of each were read, so a rare type or link of your own data could be missing.`, { lines: 4 });
    if (all.lone.length) { l.hint(`${plural(all.lone.length, 'type')} ${all.lone.length === 1 ? 'has' : 'have'} no link in the schema of ${who}${k?.id === 'wiz' ? ': neither the rules of Wiz nor the tenant it was read from named one' : k && k.have != null ? ', and none in your data' : ''}. The ring round ${all.lone.length === 1 ? 'it' : 'them'} is broken.`, { lines: 4 }); l.gap(0.3); }
    l.buttons([{ id: 'all', label: whole ? 'Everything is on show' : 'Show everything', icon: 'Eye', tone: 'primary', off: whole ? 'Everything is on show already' : null, do: cmd('model.all') }, ...(all.lone.length ? [{ id: 'lone', label: 'Types without a link', icon: 'FormatListBulleted', do: () => { s.list = true; } }] : [])]);
  },
};
/** Why less than everything is on show, one sentence for each reason. */
export function leftOut(d, doc) {
  const out = [], { model, full, area, known: k } = d; if (!model) return out; const names = new Set([...model.nodes.values()].map(n => n.category));
  if (area && area !== '*') { const away = new Set((d.schema.links || []).filter(x => names.has(x.source) !== names.has(x.target)).map(x => JSON.stringify([x.source, x.type, x.target]))).size; out.push(`One module is chosen: ${k?.areas?.find(a => a.id === area)?.label || area}. ${num(full.types - model.total)} types of other modules are left out${away ? `, and ${plural(away, 'link')} that go there` : ''}.`); }
  else if (model.total < full.types) out.push(`Only what your data holds is chosen. ${plural(full.types - model.total, 'type')} of the schema that your data has none of ${full.types - model.total === 1 ? 'is' : 'are'} left out, with their links.`);
  if (model.left) out.push(`${plural(model.left, 'type')} more than the headset can draw ${model.left === 1 ? 'is' : 'are'} left out: those with the fewest links.`); if (model.links.length + model.selfs.length > model.most) out.push(`The headset draws ${num(model.most)} links at most. The card of a type names all of its links.`);
  if (!isWhole(doc, model)) out.push(`You opened a part: ${plural(doc.nodes.size, 'type')} and the links between them.`); return out;
}

/** The line about the saved model, for the menu of the room. */
export const aboutModel = m => { const item = cacheItem(m.data.cache, 'model'); return `Whole graph: ${wholeGraph(m.S.status)}. ${item ? cacheText(m.data.cache, item) : ''}`.trim(); };
const about = {
  name: 'model-about', slot: 'dialog', beside: true, title: 'About this data model', icon: 'DatabaseOutline', size: [38, 'auto'],
  layout(l, m) { const d = m.data.datamodel || {}, item = cacheItem(m.data.cache, 'model'); l.text(`${num(d.model?.total || 0)} node categories and ${num(d.model?.types || 0)} relationship types.`); l.gap(0.4); l.hint(aboutModel(m), { lines: 6 }); l.gap(0.4); l.hint('Counts are of your data. Nothing of it is on the canvas here, and your graph is as you left it.', { lines: 3 }); l.buttons([{ id: 'refresh', label: 'Refresh', icon: 'Refresh', off: gate(m, 'cacheRefresh') || (item?.rebuilding ? 'Refreshing' : null), do: cmd('cache.refresh', { what: 'model' }) }]); },
};

export default [{ ...top, commands, start(a) { app = a; } }, dock, card, find, areas, layouts, shownPanel, about];
