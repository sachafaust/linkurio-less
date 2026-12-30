// How an icon is drawn. Most icons are shapes that are filled (icons.js). Those of the skills are lines: their path begins with '~'.
// Importing this file adds them to window.ICONS, so every painter finds them by name.
export const LINES = {
  SkillRules: '~M4 5h16l-6 7v7l-4-2v-5z',
  SkillFaults: '~M10 4L4 7v10l6 3l-2-6l3-3zM14 4l6 3v10l-6 3l1-5l-2-4z',
  SkillGravity: '~M3 6c5 0 6 3 7 8M21 6c-5 0-6 3-7 8M9 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  SkillRiver: '~M3 7q4.5 -4 9 0t9 0M3 12q4.5 -4 9 0t9 0M3 17q4.5 -4 9 0t9 0',
  SkillRain: '~M4 20h16M6 17v-3M10 17V9M14 17v-5M18 17v-1M14 4v3M18 7v3',
  SkillGhosts: '~M2.8 17a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0M16.8 7a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0M7.5 15.5l2 -1.5M11.5 12.5l2 -1.5M15 10l1.5 -1',
  SkillMotif: '~M9.8 5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0M2.8 17a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0M16.8 17a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0M11 7L6 15M13 7l5 8M7.5 17h9',
  SkillWorlds: '~M3 12a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0M10 12a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0',
  SkillShape: '~M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 9h6v6h-6zM10 12h3',
  SkillOnion: '~M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 7a5 5 0 1 0 5 5M12 3a9 9 0 1 0 9 9',
  SkillScent: '~M6 20c-4-6 4-8 0-15M12 20c-4-6 4-8 0-15M18 20c-4-6 4-8 0-15',
  SkillNight: '~M3 12q9-10 18 0q-9 10-18 0M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M4 20L20 4',
  SkillTower: '~M7 4h10l2 4H5zM6 11h12l2 3H4zM5 17h14l2 3H3z',
  SkillGarbage: '~M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  SkillBoard: '~M4 5h16v14H4zM8 9h3v3H8zM14 12h3v3h-3zM11 10.5l3 3',
  SkillWalk: '~M8 4a2.2 3.5 0 1 0 .1 0M7 14h3v3H7zM16 8a2.2 3.5 0 1 0 .1 0M15 18h3v3h-3z',
  SkillDominoes: '~M4 19l5-13l3 1l-5 13zM11 19l3-14l3 .5l-3 14M19 5v15',
  SkillDoors: '~M12 3v18M3 12h5M16 12h5M12 3l5 2v14l-5 2',
  SkillTripwires: '~M3 12h18M7 5v14M17 5v14M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0',
  SkillCity: '~M3 20h18M5 20V9h5v11M12 20V4h6v16M7.5 12v.1M7.5 16v.1M15 8v.1M15 12v.1M15 16v.1',
  SkillShrink: '~M3 12h5M5.5 9l3 3l-3 3M21 12h-5M18.5 9l-3 3l3 3M9.8 12a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0',
  SkillBlueprint: '~M4 5h16v14H4zM4 10h16M10 10v9M15 5v5',
  SkillMore: '~M5 5l7 7l-7 7M12 5l7 7l-7 7',
  SkillFewer: '~M19 5l-7 7l7 7M12 5l-7 7l7 7',
  SkillAll: '~M5 5h.1M12 5h.1M19 5h.1M5 12h.1M12 12h.1M19 12h.1M5 19h.1M12 19h.1M19 19h.1',
  PinTack: '~M9 4h6l-1 7 3 3H7l3-3zM12 14v6',
};
if (globalThis.window?.ICONS) Object.assign(window.ICONS, LINES);
/** Paints the path d of an icon into its box of 24 by 24, in the color the canvas is set to. paths: a Map that keeps what was read. */
export function drawIcon(g, d, paths = null) {
  let p = paths?.get(d); if (!p) { p = new Path2D(d[0] === '~' ? d.slice(1) : d); paths?.set(d, p); } if (d[0] !== '~') { g.fill(p); return; }
  g.save(); g.strokeStyle = g.fillStyle; g.lineWidth = 1.9; g.lineCap = g.lineJoin = 'round'; g.stroke(p); g.restore();
}
/** The lines of such an icon as points, for a model of it: [[x, y], ...] for each line, about the middle, y up. Needs a page. */
export function linesOf(d, step = 1.6) {
  if (!globalThis.document?.createElementNS) return [];
  return d.replace(/^~/, '').split(/(?=M)/).map(s => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', s); const l = p.getTotalLength(), n = Math.max(1, Math.ceil(l / step)); return Array.from({ length: n + 1 }, (_, i) => { const q = p.getPointAtLength(l * i / n); return [q.x - 12, 12 - q.y]; }); });
}
