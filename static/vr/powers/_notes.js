// Words beside things in the graph that never lie on each other: each looks for a free spot round what it is about, and a thin line leads
// back to it when that spot is not next to it. Used by the gravity well, the river and the ghost links. Not a power.
import { strips } from './_fx.js';
import { createFacing, createTag } from './_tag.js';
import { isHolder } from './_facts.js';

/** An account, a project: it holds nearly everything, so a way over it says nothing. A subscription to a topic is none. */
export const isAccount = n => isHolder(n) && !/(Event|Topic)Subscription$/i.test(n.category || '');
export const hexRgb = hex => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

const WAYS = [[0, -1], [0, 1], [1, 0], [-1, 0], [0.9, -1], [-0.9, -1], [0.9, 1], [-0.9, 1]], REACHES = [1, 1.9, 3, 4.4];
/**
 * Finds a spot for each box: pure. list: [{ x, y: what it is about, hw, hh: half its size, gap, centre, want: the side it would like [x, y] }], all in tangents of the view; dots: other points that are better left free [[x, y]];
 * R: { l, r, b, t }. was: where they stood, a spot that is still free is kept. Gives [[dx, dy]] from each point, or null when there is no room.
 */
export function spots(list, dots = [], R = null, was = []) {
  const taken = [], out = [];
  list.forEach((q, n) => {
    let best = null, least = 1e9; const tries = [];
    if (was[n]) tries.push([...was[n], -0.03]); if (q.centre) tries.push([0, 0, 0]); if (q.want) tries.push([q.want[0] * (q.hw + q.gap), q.want[1] * (q.hh + q.gap), -0.04]); for (const k of REACHES) for (const [x, y] of WAYS) tries.push([x * (q.hw + q.gap) * (x && y ? 0.9 : 1) * (y ? k ** 0.5 : k), y * (q.hh + q.gap) * k, k * 0.012 + (y > 0 ? 0.002 : 0) + (x ? 0.003 : 0)]);
    for (const [dx, dy, cost] of tries) {
      const x = q.x + dx, y = q.y + dy; let c = cost + Math.hypot(dx, dy) * 0.25; if (R && (x - q.hw < R.l || x + q.hw > R.r || y - q.hh < R.b || y + q.hh > R.t)) c += 1;
      for (const [tx, ty, hw, hh] of taken) { const ox = hw + q.hw + 0.006 - Math.abs(tx - x), oy = hh + q.hh + 0.005 - Math.abs(ty - y); if (ox > 0 && oy > 0) c += 3 + Math.min(ox, oy); }
      for (const o of list) if (o !== q && Math.abs(o.x - x) < q.hw + 0.01 && Math.abs(o.y - y) < q.hh + 0.01) c += 0.12; for (const [px, py] of dots) if (Math.abs(px - x) < q.hw && Math.abs(py - y) < q.hh) c += 0.02; if (c < least) { least = c; best = [dx, dy]; }
    }
    if (least >= 3) { out.push(null); return; } taken.push([q.x + best[0], q.y + best[1], q.hw, q.hh]); out.push(best);
  });
  return out;
}

export function createNotes(kit, { deg = 2.1, most = 12, color = null } = {}) {
  const { THREE } = kit, face = createFacing(kit), lines = strips(THREE, kit.graph, most, kit.head.pos, 5), v = new THREE.Vector3(), q = new THREE.Vector3(), from = [0, 0, 0], to = [0, 0, 0]; let list = [], since = 9, early = 0, shown = 0, near = null;
  /** Where a place of the graph is in the view, as tangents. */
  function see(p) { const g = R.g, c = Math.cos(g), s = Math.sin(g); q.copy(p).applyMatrix4(kit.graph.matrixWorld); kit.rig.worldToLocal(q); const y = q.y * c - q.z * s, z = Math.min(-0.05, q.y * s + q.z * c); return [q.x / -z, y / -z]; }
  let R = kit.space.room();
  function arrange() {
    R = kit.space.room(); const box = { l: R.l, r: R.r, b: R.b + 0.1, t: R.t }, on = list.filter(t => t.at(v) !== false), at = on.map(t => { t.at(v); const [x, y] = see(v); return { x, y, hw: t.tag.half[0], hh: t.tag.half[1], gap: (t.gap ?? 0.03) / Math.max(0.3, face.at(v)) + 0.006, centre: t.centre, want: t.want }; });
    const dots = near ? near().map(p => see(p)) : [], got = spots(at, dots, box, on.map(t => t.spot)); on.forEach((t, i) => { t.spot = got[i]; });
  }
  return {
    face, see, get count() { return list.filter(t => t.spot).length; }, texts: () => list.filter(t => t.spot && t.tag.mesh.visible).map(t => t.text),
    /** items: [{ key, text, edge, at(out): its place in the graph or false, gap: how far it keeps from there, centre: may lie on it, want: the side it would like }], the first ones choose first. */
    set(items) {
      const old = new Map(list.map(t => [t.key + '\n' + t.text + '\n' + t.edge, t])); list = items.slice(0, most).map(x => { const k = x.key + '\n' + x.text + '\n' + x.edge, t = old.get(k); old.delete(k); if (t) return Object.assign(t, x); const tag = createTag(kit, x.text, { edge: x.edge, deg: x.deg || deg }); tag.mesh.visible = false; tag.mesh.material.opacity = 0; return { ...x, tag, spot: null, dx: null, dy: 0 }; });
      for (const t of old.values()) t.tag.dispose(); since = 9; early = 3;
    },
    /** Places that the words had better not cover: a function that gives Vector3s. */
    avoid(f) { near = f; },
    /** moving: what they are about moves, so they look for a better spot a little more often. */
    frame(dt, moving = false) {
      since += dt; face.update(); if (since > (early > 0 ? 0.3 : moving ? 0.5 : 1.5)) { since = 0; early--; // new words look again soon: what they are about has just started to move
        arrange(); } const still = kit.prefs.reduceMotion, k = still ? 1 : 1 - Math.exp(-dt * 9); shown = 0; lines.begin();
      for (const t of list) {
        const ok = t.spot && t.at(v) !== false; t.tag.mesh.visible = !!ok; if (!ok) continue; if (t.dx === null) { t.dx = t.spot[0]; t.dy = t.spot[1]; } t.dx += (t.spot[0] - t.dx) * k; t.dy += (t.spot[1] - t.dy) * k; const m = t.tag.mesh.material; m.opacity = Math.min(1, m.opacity + (still ? 1 : dt * 5));
        const d = face.at(v); v.toArray(from); v.addScaledVector(face.r, t.dx * d).addScaledVector(face.u, t.dy * d); if (Math.abs(t.dx) > t.tag.half[0] + 0.045 || Math.abs(t.dy) > t.tag.half[1] + 0.045) { v.toArray(to); lines.add(from, to, hexRgb(t.edge || color || '#2dd4bf'), 0.0012, 0.55 * m.opacity); } t.tag.place(face, v); shown++;
      }
      lines.end();
    },
    dispose() { for (const t of list) t.tag.dispose(); list = []; lines.mesh.removeFromParent(); lines.mesh.geometry.dispose(); lines.mesh.material.dispose(); },
  };
}
