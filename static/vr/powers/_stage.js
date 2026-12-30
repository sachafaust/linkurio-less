// What the skills share that can run on a made-up sample: a fixed random, who to start with, and words in space that keep off each other.
// Not a skill. The words stand in the space of the graph, like those of _tag.js, and are laid out in the view the wearer has of it.
import { isIdentity, moment } from './_facts.js';
import { createFacing, createTag } from './_tag.js';

export const SAMPLE = 'Made-up sample';
export const plural = (n, w, more = `${w}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? w : more}`;
/** The first moment under these names, in ms, or null. A time without a zone is UTC, as the sources write it, and not the hour of the headset. */
export const timeIn = (p, keys) => { for (const k of keys) { const v = p?.[k], t = moment(typeof v === 'string' && /T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(v) ? `${v}Z` : v); if (t !== null) return t; } return null; };
export const gone = (G, i) => !!(G.hidden[i] || G.grey?.[i]);
/** Random numbers that are the same each time for the same text, so that a sample does not change under the wearer. */
export function seeded(text) { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; let t = Math.imul(h ^ (h >>> 13), 3266489909); t ^= t >>> 16; return (t >>> 0) / 4294967296; }; }
/** Who can be asked about: the selected node first, then users, roles and the like, those with the most links first. rest: when there are none, any node with links. */
export function actors(G, near, sel = null, rest = true) {
  const ok = i => !gone(G, i) && G.nodes[i].kind === 'node' && near[i].length > 0, by = (a, b) => near[b].length - near[a].length || a - b, all = [...G.nodes.keys()].filter(ok); let list = all.filter(i => isIdentity(G.nodes[i])).sort(by); if (!list.length && rest) list = all.sort(by).slice(0, 12);
  const first = [...(sel?.nodes || [])].map(id => G.index.get(id)).filter(i => i !== undefined && ok(i)); return [...new Set([...first, ...list])];
}

const SLOTS = [[0, -1.25], [0, 1.25], [1, -0.9], [-1, -0.9], [1, 0.9], [-1, 0.9], [1.25, 0], [-1.25, 0], [0, -2.5], [0, 2.5], [0.8, -2.3], [-0.8, -2.3], [0.8, 2.3], [-0.8, 2.3], [0, -3.7], [0, 3.7]]; // half widths to the side, and heights up
/** Words with an id. Each stands beside its place, on the first side that is free. keep: nodes that no word may cover. */
export function createWords(kit) {
  const { THREE, S } = kit, face = createFacing(kit), v = new THREE.Vector3(), q = new THREE.Vector3(), m = new THREE.Matrix4(), list = []; let R = kit.space.room(), c = 1, s = 0, tick = 0, keep = [], fresh = true;
  const taken = Array.from({ length: 80 }, () => new Float32Array(4)); let many = 0; const box = (x, y, w, h) => { if (many < taken.length) taken[many++].set([x, y, w, h]); };
  const free = (x, y, w, h) => { for (let k = 0; k < many; k++) { const o = taken[k]; if (Math.abs(x - o[0]) < w + o[2] && Math.abs(y - o[1]) < h + o[3]) return false; } return true; };
  function see(p, t) { q.copy(p).applyMatrix4(kit.graph.matrixWorld); kit.rig.worldToLocal(q); const y = q.y * c - q.z * s, z = Math.min(-0.05, q.y * s + q.z * c); t.x = q.x / -z; t.y = y / -z; }
  const api = { face, get list() { return list; }, get room() { return R; }, keep(nodes) { keep = nodes; },
    /** A place of the view in the space of the graph: x and y as tangents, 0 the middle, and how far away. */
    spot(x, y, far, out) { const Y = y * far, Z = -far; out.set(x * far, Y * c + Z * s, -Y * s + Z * c); kit.rig.localToWorld(out); return out.applyMatrix4(m.copy(kit.graph.matrixWorld).invert()); },
    /** at: a function that writes the place into a Vector3, in the space of the graph. rank: low ones choose their side first. slot: its first choice. must: it is never left out. */
    set(id, text, { at, edge = '#2dd4bf', deg = 2.1, rank = 5, slot = 0, must = false, fixed = false } = {}) {
      let t = list.find(o => o.id === id); const key = `${text}|${edge}|${deg}|${kit.theme}`; if (t && t.key === key) { t.at = at; return t; }
      const was = t; if (t) { t.tag.dispose(); list.splice(list.indexOf(t), 1); } t = { id, key, text, at, rank, slot, must, fixed, tag: createTag(kit, text, { edge, deg }), p: new THREE.Vector3(), x: 0, y: 0, now: was ? was.now : -1, since: was ? 1 : 0, shown: was ? was.shown : 0 }; t.tag.mesh.material.opacity = 0; list.push(t); list.sort((a, b) => a.rank - b.rank); fresh = true; return t;
    },
    drop(id) { const k = list.findIndex(o => o.id === id); if (k >= 0) { list[k].tag.dispose(); list.splice(k, 1); fresh = true; } },
    /** Those whose id does not pass go. */
    only(pass) { for (let k = list.length; k--;) if (!pass(list[k].id)) { list[k].tag.dispose(); list.splice(k, 1); fresh = true; } },
    frame(dt) {
      if (tick++ % 12 === 0) { R = kit.space.room(); c = Math.cos(R.g); s = Math.sin(R.g); } face.update(); many = 0; for (const i of keep) { v.fromArray(S.pos, i * 3); see(v, face); const r = kit.view.radius(i) * kit.pose.scale / Math.max(0.3, kit.pose.pos.length()); box(face.x, face.y, r * 0.8, r * 0.8); }
      for (const t of list) {
        t.at(t.p); const d = face.at(t.p), [hw, hh] = t.tag.half; see(t.p, t); if (t.fixed) { t.now = 0; box(t.x, t.y, hw, hh); t.tag.place(face, t.p); } else {
          const fits = k => { const o = SLOTS[k], x = t.x + o[0] * (hw + 0.02), y = t.y + o[1] * hh * 2; return x - hw > R.l && x + hw < R.r && y - hh > R.b + 0.05 && y + hh < R.t + (t.must ? 0.06 : 0) && free(x, y, hw * 1.03, hh * 1.12); };
          let k = t.now >= 0 && fits(t.now) ? t.now : -1; if (k < 0 && fits(t.slot)) k = t.slot; for (let n = 0; k < 0 && n < SLOTS.length; n++) if (fits(n)) k = n; t.now = k; if (k < 0 && t.must) k = t.slot;
          if (k >= 0) { const o = SLOTS[k]; box(t.x + o[0] * (hw + 0.02), t.y + o[1] * hh * 2, hw, hh); t.p.addScaledVector(face.r, o[0] * (hw + 0.02) * d).addScaledVector(face.u, o[1] * hh * 2 * d); t.tag.place(face, t.p); }
          t.on = k >= 0; }
        t.shown += (((t.fixed || t.on) ? 1 : 0) - t.shown) * (kit.prefs.reduceMotion ? 1 : 1 - Math.exp(-dt * 10)); t.tag.mesh.material.opacity = t.shown; const see_ = t.shown > 0.02; if (t.tag.mesh.visible !== see_) { t.tag.mesh.visible = see_; fresh = true; }
      }
      if (fresh) { fresh = false; kit.view.setSigns(list.filter(t => t.tag.mesh.visible).map(t => t.tag.mesh)); } // the names of nodes go round them
    },
    /** The line that says this is not real. It stays in the view, above the graph or low beside it. */
    sample(on, x = 0, low = null) { if (!on) return api.drop('sample'); api.set('sample', SAMPLE, { edge: '#f2b84b', deg: 2.2, rank: -1, fixed: true, at: p => api.spot((R.l + R.r) / 2 + x, low === null ? R.t - 0.04 : R.b + low, Math.max(1, kit.pose.pos.length()), p) }); },
    dispose() { list.forEach(t => t.tag.dispose()); list.length = 0; kit.view.setSigns([]); } };
  return api;
}
