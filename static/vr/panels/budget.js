// Canvas budget: how much the canvas may hold. The numbers count here at once, until the page closes. Keeping them writes
// gx.local.json on the Mac, which the 2D page reads too, so that goes through the capability flag.
import { gate, num } from './_kit.js';
import { send } from './_server.js';

const cmd = (name, args) => ({ cmd: name, args }), KEYS = ['nodes', 'edges', 'expand_limit', 'cypher_limit'];
const ROWS = [['nodes', 'Nodes', 50], ['edges', 'Edges', 100], ['expand_limit', 'Neighbors per expand', 5], ['cypher_limit', 'Rows per query', 50]];
const within = (v, b) => Object.fromEntries(KEYS.map(k => [k, Math.max(1, Math.min(b.max[k], Math.round(Number(v?.[k])) || b[k]))]));

// detectGpu() of app.js.
function machine() {
  let renderer = ''; try { const gl = document.createElement('canvas').getContext('webgl'), x = gl?.getExtension('WEBGL_debug_renderer_info'); renderer = gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '') : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* unknown, then */ }
  return { gpu: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) ? 'software' : renderer ? 'hardware' : 'unknown', renderer, cpu: navigator.hardwareConcurrency || 0, device_memory_gb: navigator.deviceMemory || 0 };
}

export default {
  name: 'budget', slot: 'dialog', title: 'Canvas budget', icon: 'Cog', size: [44, 'auto'], state: () => ({ v: null, reason: null }),
  layout(l, m) {
    const b = m.S.budget, s = l.state, off = gate(m, 'saveBudget'), file = m.S.status?.budget?.config_file || 'gx.local.json', got = m.data.suggested; if (!b?.max) { l.empty('Initializing…', { busy: true }); return; }
    const v = s.v || (s.v = { ...within(b, b), lru: b.lru }); if (got && got !== s.got && s.asked) { Object.assign(v, within(got, b)); s.got = got; s.reason = got.reason; }
    l.text(`How much of the graph this canvas may hold. ${b.by === 'vr' ? 'The headset sets the limit' : 'This server accepts up to'}: ${num(b.max.nodes)} nodes and ${num(b.max.edges)} edges. The rest of the graph stays on the source.`, { lines: 4 }); if (s.reason || (b.reason && b.by !== 'vr')) l.hint(s.reason || b.reason, { lines: 3 });
    for (const [k, label, step] of ROWS) l.stepper(k, { label: `${label}, up to ${num(b.max[k])}`, value: v[k], min: 1, max: b.max[k], step, pick: n => { v[k] = n; } });
    l.check('lru', 'When full, drop the oldest nodes that are not pinned', v.lru, on => { v.lru = on; }); if (off) l.hint(`"Use now" counts until this page closes. To keep the numbers, set them on the Mac: ${file}.`, { lines: 2 }); else l.hint(`Save writes ${file} on the Mac. The 2D page uses the same file.`, { lines: 2 }); l.gap(0.3);
    const y = l.y; l.buttons([{ id: 'suggest', label: 'Suggest', tip: 'Suggest for this machine', off, do: () => { s.asked = true; return cmd('budget.suggest'); } }, { id: 'refine', label: 'Refine', tip: 'Refine the automatic numbers with the graphics of this headset', off: off || (m.S.status?.budget?.config?.source === 'auto' ? null : 'The numbers were set by hand'), do: () => { s.asked = true; return cmd('budget.refine'); } }]); l.y = y;
    l.buttons([{ id: 'cancel', label: 'Cancel', do: { close: true } }, { id: 'save', label: 'Save', off, do: () => cmd('budget.save', { ...v, reason: s.reason || '' }) }, { id: 'apply', label: 'Use now', tone: 'primary', do: () => [{ answer: true }, cmd('budget.set', { ...v })] }], { align: 'right' });
  },
  commands: {
    async 'budget.suggest'(a, app) { if (!app.gate.saveBudget.ok) return app.refuse(app.gate.saveBudget.reason); app.data.suggested = { ...await send(app, 'POST', '/api/budget/suggest', machine()) }; app.touch(); return true; },
    /** What the 2D page does by itself at its first start. Here a press asks for it: the file belongs to the Mac, and this machine is the headset. */
    async 'budget.refine'(a, app) { if (!app.gate.saveBudget.ok) return app.refuse(app.gate.saveBudget.reason); const r = await send(app, 'POST', '/api/budget/refine', machine()); if (r.config) { app.data.suggested = { ...r.config }; if (app.S.status?.budget) app.S.status.budget.config = r.config; } app.touch(); app.say(r.updated ? 'The numbers were refined for this headset' : 'The numbers already fit this headset'); return true; },
    async 'budget.save'(a, app) { if (!app.gate.saveBudget.ok) return app.refuse(app.gate.saveBudget.reason); const r = await send(app, 'POST', '/api/budget', a); if (app.S.status?.budget && r.config) app.S.status.budget.config = r.config; app.ui.close('budget'); await app.run(cmd('budget.set', { ...a })); app.say(`Canvas budget: ${num(app.S.budget.nodes)} nodes, ${num(app.S.budget.edges)} edges`); return true; },
  },
};
