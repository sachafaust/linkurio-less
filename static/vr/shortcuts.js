// The shortcuts one can put on the quick wheel and on the wrist. One name for each, and what it does in either room, so that a key
// keeps its place when the room changes.
const cmd = (name, args) => (args ? { cmd: name, args } : { cmd: name });
const both = (label, icon, run) => ({ graph: { label, icon, run }, model: { label, icon, run } }), split = (a, b) => ({ graph: a, model: b }), one = (label, icon, run) => ({ graph: { label, icon, run }, model: null });
export const SHORTCUTS = {
  search: split({ label: 'Search', icon: 'Magnify', run: cmd('search') }, { label: 'Find', icon: 'Magnify', run: cmd('model.find') }),
  undo: both('Undo', 'ArrowLeft', cmd('undo')), redo: both('Redo', 'ArrowRight', cmd('redo')),
  layouts: split({ label: 'Layouts', icon: 'SitemapOutline', run: cmd('panel', { name: 'layout' }) }, { label: 'Layouts', icon: 'SitemapOutline', run: cmd('model.layouts') }),
  filters: split({ label: 'Filters', icon: 'FilterVariant', run: cmd('panel', { name: 'filters' }) }, { label: 'Show', icon: 'Eye', run: cmd('model.areas') }),
  focus: split({ label: 'Focus', icon: 'CrosshairsGps', run: cmd('focus.toggle') }, { label: 'Open links', icon: 'ArrowExpandAll', run: cmd('model.expand') }),
  home: split({ label: 'Reset view', icon: 'Home', run: cmd('fit') }, { label: 'Fit', icon: 'CrosshairsGps', run: cmd('fit') }),
  model: split({ label: 'Data schema', icon: 'DatabaseOutline', run: cmd('model.open') }, { label: 'Graph', icon: 'GraphOutline', run: cmd('model.close') }),
  settings: both('Settings', 'Cog', cmd('dialog', { name: 'settings' })), powers: both('Powers', 'AutoFix', cmd('dialog', { name: 'powers' })), photo: both('Photo', 'Camera', cmd('shot.take')),
  expand: one('Expand', 'ArrowExpandAll', cmd('expand.selection')), pin: one('Pin', 'PinOutline', cmd('pin')), lasso: one('Lasso', 'Lasso', cmd('tool', { name: 'lasso' })), brush: one('Brush', 'Brush', cmd('tool', { name: 'brush' })), add: both('Add', 'PlusBoxMultipleOutline', cmd('tool', { name: 'add' })),
  minimap: one('Minimap', 'MapOutline', cmd('minimap')), cypher: one('Cypher', 'CodeBracesBox', cmd('cypher.open')), theme: both('Theme', 'ThemeLightDark', cmd('theme')), help: both('Help', 'HelpCircleOutline', cmd('help')),
};
const ASKS = new Set(['search', 'expand.selection', 'cypher.open']); // these need the server
/** What a shortcut is in this room: { name, label, icon, run, off }. off: why it cannot be used now. m: the model of the panels. */
export function shortcut(name, m) {
  const room = m.S.room === 'model' ? 'model' : 'graph', s = SHORTCUTS[name]?.[room]; if (!s) { const g = SHORTCUTS[name]?.graph; return { name, label: g?.label || 'Empty', icon: g?.icon || 'Close', run: null, off: g ? 'That works on your graph' : 'Choose one in Settings' }; }
  const h = m.history, own = !!m.S.power /* it may have steps of its own, and says itself when there are none */, off = name === 'undo' && !h?.canUndo && !own ? 'Nothing to undo' : name === 'redo' && !h?.canRedo && !own ? 'Nothing to redo' : ['expand', 'pin'].includes(name) && !m.sel.nodes.size ? 'Select a node first' : m.S.online === false && s.run && ASKS.has(s.run.cmd) ? m.S.down || 'Not connected' : null;
  return { name, label: s.label, icon: s.icon, run: s.run, off };
}
