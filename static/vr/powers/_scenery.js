// Helpers for the skills that build something in front of the wearer (tower, garbage, board): places by where they are seen, a panel
// with a few lines of text, and which links lead somewhere. Not a power.
import { isFinding, isHolder } from './_facts.js';
import { nearOf } from './_ways.js';

const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
/** A holder by its name that holds nothing: a subscription to messages is no cloud subscription. */
const MESSAGES = /(SNS|SQS|Event|Topic|PubSub|Webhook|Alarm)\w*Subscription$/i;
export const holdsOthers = n => isHolder(n) && !MESSAGES.test(n?.category || '');
/** One member speaks for a closed group. */
export const factsOf = (G, n) => (n?.kind === 'group' ? G.doc?.nodes.get(n.members?.[0]) || n : n);
/** The links that lead somewhere. That an account holds a thing is no way from it to all the others in there: else everything would be two links from everything. And that two machines have the same weakness does not link them. Wiz calls every link "related". */
export function waysOf(G) {
  const hub = i => G.nodes[i].kind === 'hub', holds = G.nodes.map(n => holdsOthers(factsOf(G, n))), gone = i => G.grey?.[i] || hub(i) || isFinding(G.nodes[i]);
  return nearOf(G, { has: k => { const c = G.curves[k]; return gone(c.a) || gone(c.b) || !!G.curveGrey?.[k] || (holds[c.a] || holds[c.b]) && /^(RESOURCE|CONTAINS|HAS_RESOURCE|RELATED)$/i.test(c.type || ''); } });
}

/** Where things are seen from the head as it is now. x, y: tangents to the right and up from level, d: metres ahead. */
export function createStage(kit) {
  const { THREE } = kit, head = kit.head.pos.clone(), f = new THREE.Vector3(), v = new THREE.Vector3(); kit.rig.updateWorldMatrix(true, false); f.set(0, 0, -1).transformDirection(kit.rig.matrixWorld).setY(0).normalize(); // straight on from the panels, wherever the graph was carried to
  const r = new THREE.Vector3(-f.z, 0, f.x), R = kit.space.room(), level = t => Math.tan(Math.atan(t) - R.g);
  return { head, f, r, up: new THREE.Vector3(0, 1, 0), /** What is free of panels, as tangents from level. */ room: { l: R.l, r: R.r, b: level(R.b), t: level(R.t) },
    world: (x, y, d, out = new THREE.Vector3()) => out.copy(head).addScaledVector(f, d).addScaledVector(r, x * d).setY(head.y + y * d),
    /** The same in the space of the graph. */ graph(x, y, d, out = new THREE.Vector3()) { this.world(x, y, d, v); return kit.inGraph(v, out); } };
}

/** True as long as the graph or the panels still move to their places, so that what was built for them is built again. */
export function createSettle(kit) { const was = new kit.THREE.Matrix4(), key = () => { const R = kit.space.room(); return `${R.l.toFixed(3)} ${R.r.toFixed(3)} ${R.b.toFixed(3)} ${R.t.toFixed(3)}`; }; let room = ''; return { set() { was.copy(kit.graph.matrixWorld); room = key(); }, moved: () => !was.equals(kit.graph.matrixWorld) || room !== key() }; }

/** The selection opens a panel that takes half of the view. It goes away while a skill runs, and comes back with what this gives. */
export function putAway(kit) { const sel = kit.S.sel; if (!sel.nodes.size && !sel.edges.size) return () => {}; kit.app.setSel(null, 'restore'); return () => { if (!kit.S.sel.nodes.size && !kit.S.sel.edges.size) kit.app.setSel(sel, 'restore'); /* what was selected in between stays */ }; }

/** The free part of the view without that panel, before it is gone. Nothing when nothing is selected. */
export const withoutCard = kit => (kit.S.sel.nodes.size || kit.S.sel.edges.size ? { ...kit.ui.free(), left: -45 } : undefined);

/** The same with the middle left out: names that begin alike differ at the end. */
export const cutMiddle = (g, s, w) => { s = String(s ?? ''); if (g.measureText(s).width <= w) return s; let k = s.length; while (k > 4 && g.measureText(s.slice(0, Math.ceil(k / 2)) + '…' + s.slice(-Math.floor(k / 2))).width > w) k--; return s.slice(0, Math.ceil(k / 2)) + '…' + s.slice(-Math.floor(k / 2)); };
export const cut = (g, s, w) => { s = String(s ?? ''); if (g.measureText(s).width <= w) return s; let a = [...s]; while (a.length > 1 && g.measureText(a.join('') + '…').width > w) a.pop(); return a.join('').trimEnd() + '…'; };
/** A flat picture made of text: draw(g, w, h, font) paints it, again only when it is told to. It stands in `parent`, one unit wide per `px` pixels times scale. */
export function createSheet(kit, parent, w, h, order = 7) {
  const { THREE } = kit, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w / h, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide })); mesh.renderOrder = order; mesh.frustumCulled = false; mesh.raycast = () => {}; parent.add(mesh);
  return { mesh, draw(fn) { g.clearRect(0, 0, w, h); g.textBaseline = 'middle'; g.textAlign = 'left'; fn(g, w, h, (px, weight = 500) => `${weight} ${px}px ${FONT}`); map.needsUpdate = true; }, dispose() { mesh.removeFromParent(); map.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); } };
}
/** The point and the distance where a ray meets a plane, or null. */
export function meet(o, d, at, n) { const k = d[0] * n.x + d[1] * n.y + d[2] * n.z; if (Math.abs(k) < 1e-4) return null; const t = ((at.x - o[0]) * n.x + (at.y - o[1]) * n.y + (at.z - o[2]) * n.z) / k; return t > 0 && t < 12 ? [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] : null; }
