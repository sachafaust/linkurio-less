// The status bar at the lower left, and what its chips stand for: the save state, the working set, the connection, the
// age of the saved data schema, and the data source. Refreshing and switching go through the capability flag.
import { sourceMenu, statusChips, statusPanel } from './_frame.js';
import { gate } from './_kit.js';
import { cacheItem, cacheText, chipText, connectionText, failed, readCache, send } from './_server.js';

const cmd = (name, args) => ({ cmd: name, args }), sleep = ms => new Promise(r => setTimeout(r, ms)); let watching = false;

export function chips(m) {
  const list = statusChips(m).filter(c => c.id !== 'cache'), { S } = m, item = cacheItem(m.data.cache), conn = list.find(c => c.id === 'conn'), save = list.find(c => c.id === 'save'), off = gate(m, 'cacheRefresh');
  if (save?.do.cmd === 'view.save') Object.assign(save, { do: cmd('view.save', { quick: true }), tip: 'Save this visualization in the headset' }); else if (save) save.tip = S.view.autosave ? 'Each change is saved. Press to switch auto-save off' : 'Changes are not saved. Press to switch auto-save on';
  if (conn && S.online !== false && S.status) conn.tip = connectionText(S.status);
  if (item?.cached) list.push({ id: 'cache', text: chipText(m.data.cache, item), tip: `${cacheText(m.data.cache, item)} ${off || 'Press to refresh it.'}`, off, do: cmd('cache.refresh', { what: 'schema' }) });
  if ((S.sources || []).length > 1) list.push({ id: 'source', text: `${S.source?.label || 'Data source'} ▾`, tip: 'Data source', do: () => ({ menu: sourceMenu(m), title: 'Data source' }) }); return list;
}
export { sourceMenu };

/** While a rebuild runs: ask each second, then read the new model and say so. */
async function watch(app, names = []) {
  names.forEach(n => watch.names.add(n)); if (watching) return; watching = true;
  try {
    for (;;) { await sleep(1000); const c = await readCache(app), items = c?.view.items || []; for (const i of items) if (i.rebuilding) watch.names.add(i.what); if (c && !items.some(i => i.rebuilding)) break; }
    const done = (app.data.cache.view.items || []).filter(i => watch.names.has(i.what)), bad = done.find(i => i.error); watch.names.clear(); if (bad) { app.say({ text: `${bad.label || 'Schema'} refresh failed: ${failed(bad.error)}`, ms: 5000, error: true }); return; }
    app.S.schema = await app.api('/api/schema', null, { ms: 120000 }); if (app.S.room === 'model') await app.run({ cmd: 'model.reload' }); app.touch(); app.say(done.length === 1 ? `${done[0].label || 'Schema'} refreshed` : 'Schema refreshed');
  } catch (e) { app.say({ text: `Could not refresh the data schema: ${failed(e)}`, ms: 4000, error: true }); } finally { watching = false; }
}
watch.names = new Set();

export default {
  name: 'status', slot: 'status', ...statusPanel(chips),
  async start(app) {
    setInterval(() => { if (app.data.cache) app.touch(); }, 30000); while (!app.S.ready) await sleep(500);
    for (let k = 0; k < 60; k++) { const c = await readCache(app), i = cacheItem(c); if (i?.cached && !i.rebuilding) break; await sleep(k < 10 ? 1500 : 4000); } // the first read of the model can take a minute
    setInterval(() => { if (app.S.online && !document.hidden) void readCache(app); }, 300000);
  },
  commands: {
    'view.autosave'(a, app) { if (!app.store.view.saved) return app.refuse('Save this visualization first'); app.store.setAutosave(!app.store.view.autosave); app.say(app.store.view.autosave ? 'Auto-save ON' : 'Auto-save OFF: modifications are not saved'); return true; },
    async 'cache.refresh'(a, app) { if (!app.gate.cacheRefresh.ok) return app.refuse(app.gate.cacheRefresh.reason); const r = await send(app, 'POST', '/api/cache/refresh', { what: a.what || 'all' }); app.data.cache = { view: r.cache, at: Date.now() }; app.say('Refreshing the data schema in the background'); void watch(app, r.started); return true; },
    async 'cache.clear'(a, app) { if (!app.gate.cacheRefresh.ok) return app.refuse(app.gate.cacheRefresh.reason); const r = await send(app, 'POST', '/api/cache/clear', {}); app.data.cache = { view: r.cache, at: Date.now() }; app.say({ text: 'Cleared the schema cache. The next read rebuilds it.', ms: 3500 }); return true; },
    /** Goes to another source and back. Nothing is lost: main.js keeps the graph of each. In the data schema it shows the model of the new one. bare: a saved view opens there next, so no scene. */
    async 'source.switch'(a, app) {
      const { S } = app, to = (S.sources || []).find(s => s.id === a.id); if (a.id === S.source?.id) return true; if (!to) return app.refuse('This source is not here any more'); if (S.busy || app.ops.running) return app.refuse('Still loading. Try again in a moment.');
      app.setBusy(`Going to ${to.label}…`); try {
        const st = await app.api(`/api/status?on=${encodeURIComponent(a.id)}`, null, { ms: 30000 }); if (st.error) return app.refuse(`${to.label}: ${failed(st.error)}`); app.ui.close('search'); app.takeSource(st); if (a.bare) app.begin();
        if (!S.queries.length) S.queries = await app.readQueries();
        if (!S.schema) { const read = app.api('/api/schema', null, { ms: 120000 }).then(s => { if (S.source.id !== a.id) return; S.schema = s; app.useStyle(); app.rebuild(); }, () => {}); await Promise.race([read, sleep(2500)]); } void readCache(app);
      } catch (e) { return app.refuse(`${to.label}: ${failed(e)}`); } finally { app.setBusy(null); }
      if (S.room === 'model') return app.run({ cmd: 'model.swap' }); if (!a.bare) await app.firstScene(); return true;
    },
  },
};
