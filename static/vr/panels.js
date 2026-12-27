// Every panel file the VR page loads. A new panel: write panels/<name>.js, import it here, add it to PANELS.
// What a menu or a button names and is not registered shows "Not in VR yet": see missing().
import chips from './panels/chips.js';
import commands from './panels/commands.js';
import expand from './panels/expand.js';
import help from './panels/help.js';
import landing from './panels/landing.js';
import search from './panels/search.js';
import queries from './panels/queries.js';
import cypher from './panels/cypher.js';
import datamodel from './panels/datamodel.js';
import views from './panels/views.js';
import exporting from './panels/export.js';
import shot from './panels/shot.js';
import budget from './panels/budget.js';
import status from './panels/status.js';
import diagnostics from './panels/diagnostics.js';
import settings from './panels/settings.js';
import connection from './panels/connection.js';
import selection from './panels/selection.js';
import table from './panels/table.js';
import advsearch from './panels/advsearch.js';
import path from './panels/path.js';
import filters from './panels/filters.js';
import design from './panels/design.js';
import layout from './panels/layout.js';
import groups from './panels/groups.js';
import minimap from './panels/minimap.js';
import { card as fetched, display as wrist, kit } from './panels/wrist.js';
import { bar as powerBar, exit, picker as powers } from './panels/powers.js';

export const PANELS = [chips, commands, expand, help, landing, search, queries, cypher, datamodel, views, exporting, shot, budget, status, diagnostics, settings, connection,
  selection, table, advsearch, path, filters, design, layout, groups, minimap, powers, powerBar, exit, wrist, kit, fetched].flat();

// Names that menus.js, _frame.js and the panels use for panels and dialogs, and commands that wait for one of them.
const TOOLS = ['filters', 'design', 'layout', 'nodegroup', 'edgegroup', 'queries'], DIALOGS = ['connection', 'diagnostics', 'budget', 'selective-expand', 'hub-filter', 'canvas-full'];
const NEEDS = { 'cypher.open': 'cypher', 'export.data': 'export', 'export.image': 'export', 'view.open': 'views', 'view.saveAs': 'save-as', minimap: 'minimap', search: 'search', commands: 'commands', help: 'help', 'link.open': 'links', 'rule.add': 'nodegroup', 'rule.delete': 'nodegroup' };
/** For env.missing of menus.js: 'panel/<name>', 'dialog/<name>' and command names. has(name): is that panel registered? */
export function missing(has) {
  const out = new Set(); for (const n of TOOLS) if (!has(n)) out.add('panel/' + n); for (const n of DIALOGS) if (!has(n)) out.add('dialog/' + n);
  for (const [cmd, panel] of Object.entries(NEEDS)) if (!has(panel)) out.add(cmd); return out;
}
