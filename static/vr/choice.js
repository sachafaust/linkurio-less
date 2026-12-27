// Choosing a layout, in both rooms. One choice is one undo step, and the newest choice wins: one that is still working when the next
// comes is taken out of the history first, or Undo would stop at a step with the new name and the old places. So is one that fails.
const BOUNCE = 600; // ms: a finger at the edge of tracking presses the same picture twice
const near = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
/** The same picture: nothing for Undo to take back. */
export const samePicture = (a, b) => ['name', 'orientation', 'root'].every(k => (a.layout[k] ?? null) === (b.layout[k] ?? null)) && a.pos.size === b.pos.size && [...a.pos].every(([id, p]) => near(p, b.pos.get(id)));

/** env: { history, sel(), show(id or null), clock() }. show says which one is working. */
export function createChoice({ history, sel, show = () => {}, clock = () => performance.now() }) {
  let now = null, last = { key: null, t: -1e9 };
  /** Out of the history, or where a later step stands on it, back to what was before it. */
  const forget = c => { if (!history.drop(c.token)) history.amend(c.token, d => (d === c.doc ? c.was : d)); };
  const api = {
    /** The one that is working, or null. */
    get working() { return now?.id ?? null; },
    /** True for a second press of the same choice right after the first. */
    bounced(key) { const t = clock(), again = last.key === key && t - last.t < BOUNCE; if (!again) last = { key, t }; return again; },
    /** Takes back the one that is still working. */
    end() { const c = now; if (!c) return false; now = null; forget(c); show(null); return true; },
    /** to(doc) gives the document with the new name. work(token) finds the places, puts them into that step, and gives false when it could not. */
    async make(id, label, to, work) {
      api.end(); const was = history.doc, next = to(was), token = history.commit(next === was ? { ...was } : next, label, sel()), me = now = { id, token, was, doc: history.doc }; show(id);
      let ok = false; try { ok = await work(token); } finally { if (!ok && now === me) { now = null; forget(me); show(null); } }
      if (now !== me) return false; now = null; if (samePicture(was, history.doc)) history.drop(token); show(null); return true;
    },
  };
  return api;
}
