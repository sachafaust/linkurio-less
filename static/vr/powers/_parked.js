// Globes that were set down: a small still copy of a graph beside the dock, in both rooms. It holds the document it shows, so it can
// be picked up again when something else is on the canvas. Two at the most.
import { lookOf, rgb, sign } from './_draw.js';

const DEG = Math.PI / 180, MOST = 2, RADIUS = 0.084, DIST = 0.95, SPOTS = [[48, -24], [48, -6]], FLAT = [[36, -13], [36, 2]]; // degrees to the right and up. To the right of the dock, past the panels at the side
let next = 1; const list = [];
export const parked = () => list;

/** How many nodes only the one document holds, only the other, and both. */
export function compare(a, b) { let both = 0; for (const id of a.nodes.keys()) if (b.nodes.has(id)) both++; return { a: a.nodes.size - both, b: b.nodes.size - both, both }; }
const same = (a, b, eq) => a.size === b.size && [...a].every(([k, v]) => b.has(k) && eq(v, b.get(k)));
/** The same nodes and links at the same places. What a document learns by itself, like the degree of a node, does not count. */
export const sameGraph = (a, b) => a === b || same(a.nodes, b.nodes, () => true) && same(a.raw, b.raw, () => true) && same(a.hubs, b.hubs, () => true) && same(a.pos, b.pos, (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 1e-5));

function picture(kit, { c, r }) { // one draw for the links, one for the glass and the nodes
  const { THREE } = kit, G = kit.S.G, rest = kit.S.rest, C = lookOf(kit), group = new THREE.Group(), line = [], at = i => [0, 1, 2].map(q => (rest[i * 3 + q] - c[q]) / r); G.curves.forEach((e, k) => { if (!G.curveHidden[k] && e.a !== e.b) line.push(...at(e.a), ...at(e.b)); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); const links = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: C.link, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false, fog: false })); links.renderOrder = 3;
  const ids = [], p = [0, 0, 0, 1.12], col = [...rgb(C.accent)]; G.nodes.forEach((n, i) => { if (G.hidden[i]) return; ids.push(n.id); p.push(...at(i), Math.min(0.075, 0.75 / Math.sqrt(G.nodes.length)) * (1 + Math.min(1, Math.log10(1 + (G.adj[i]?.length || 0)) * 0.6))); col.push(...rgb(kit.style.node(n).color)); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(p), 4)); const color = new THREE.InstancedBufferAttribute(new Float32Array(col), 3); g.setAttribute('aColor', color); g.instanceCount = ids.length + 1;
  const discs = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { hot: { value: 0 } },
    vertexShader: 'attribute vec4 aAt; attribute vec3 aColor; varying vec2 q; varying vec3 vC; varying float vGlass; void main() { q = position.xy; vC = aColor; vGlass = float(gl_InstanceID == 0); vec4 p = viewMatrix * modelMatrix * vec4(aAt.xyz, 1.); p.xy += q * aAt.w * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float hot; varying vec2 q; varying vec3 vC; varying float vGlass; void main() { float d = length(q), w = fwidth(d); if (d > 1.) discard; if (vGlass > 0.5) { float rim = smoothstep(0.86, 0.97, d) * (1. - smoothstep(1. - w * 1.5, 1., d)); gl_FragColor = vec4(mix(vec3(0.05, 0.07, 0.08), vC, max(rim, hot * 0.25)), max(0.34, rim * (0.55 + 0.45 * hot)) * (1. - smoothstep(1. - w * 1.5, 1., d))); return; } gl_FragColor = vec4(mix(vC, vec3(0.95, 0.92, 0.84), smoothstep(0.72, 0.8, d) * 0.8), 1. - smoothstep(1. - w, 1., d)); }' }));
  discs.renderOrder = 4; for (const m of [links, discs]) { m.frustumCulled = false; m.raycast = () => {}; group.add(m); } return { group, links, discs, color, ids, own: Float32Array.from(col) };
}
/** What the graph on the canvas is called: the saved title, the scene it came from, or its most connected node. */
function nameNow(kit) {
  const { app, S } = kit, v = app.store.view; if (v.title) return v.title; let best = null; for (const n of S.G.nodes) if (!best || (n.degree || 0) > (best.degree || 0)) best = n; const scene = app.data.scenes.find(s => s.id === S.scene); return scene?.label || (best ? kit.nameOf(best.id) : 'Graph');
}

/** Leaves a copy of the graph on the canvas. from: { at, r, q } of the globe, in the rig, so that the copy starts where the globe is. */
export function setDown(kit, ball, from) {
  const { THREE, app, S } = kit, pic = picture(kit, ball), doc = kit.history().doc, tag = sign(kit, { high: 3.5, order: 5 }), { group } = pic, to = new THREE.Vector3(), w = new THREE.Vector3(), was = list.find(p => sameGraph(p.doc, doc)); if (was) away(was); while (list.length >= MOST) away(list[0]);
  group.position.copy(from.at); group.scale.setScalar(from.r); group.quaternion.copy(from.q); kit.rig.add(group, tag.mesh); let mark = null, told = '', diff = null;
  const t = { kit, id: `globe-${next++}`, group, get radius() { return group.scale.x; }, hot: false, name: nameNow(kit), doc, source: S.source?.id, scene: S.scene, nodes: pic.ids.length, label: 'Pick up',
    press: () => void pickUp(kit, t), menu() { away(t); kit.cue('remove'); kit.say(`${t.name} is put away. Your graph did not change.`); }, hide: [group, tag.mesh],
    frame(dt) { // every frame, in both rooms, also when no power runs
      const [az, el] = (kit.flat() ? FLAT : SPOTS)[list.indexOf(t)] || SPOTS[0], a = az * DEG, e = el * DEG, k = kit.prefs.reduceMotion ? 1 : 1 - Math.exp(-dt * 6), show = kit.ui.group.visible && !kit.ui.dialog(); to.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(DIST);
      group.visible = tag.mesh.visible = show; if (!show) return; group.position.lerp(to, k); group.scale.setScalar(group.scale.x + (RADIUS * (t.hot ? 1.14 : 1) - group.scale.x) * Math.min(1, k * 1.6)); pic.discs.material.uniforms.hot.value += ((t.hot ? 1 : 0) - pic.discs.material.uniforms.hot.value) * Math.min(1, dt * 12);
      const other = list.find(p => p !== t); if (told !== (other?.id || '')) { told = other?.id || ''; diff = other ? compare(doc, other.doc) : null; } const bare = kit.kind() === 'hand', only = diff ? (diff.a ? `${diff.a} only here` : diff.b ? 'all in the other too' : 'same nodes in both') : '';
      tag.set({ title: t.name, sub: `${t.nodes} node${t.nodes === 1 ? '' : 's'}${only ? ` · ${only}` : ''}`, more: kit.flat() ? 'Click: pick up' : bare ? 'Pinch: take. Hold: away' : `Press: take. ${kit.prefs.mainHand === 'left' ? 'X' : 'A'}: put away` }); tag.hot(t.hot);
      kit.rig.localToWorld(w.set(0, -(group.scale.x + 0.04), 0).add(group.position)); tag.stand(w, kit.head.pos);
      const want = other && (t.hot || other.hot) ? other.id : ''; if (want !== mark) { mark = want; pic.ids.forEach((id, i) => { const dim = want && other.doc.nodes.has(id) ? 0.22 : 1; for (let q = 0; q < 3; q++) pic.color.array[i * 3 + 3 + q] = pic.own[i * 3 + 3 + q] * dim; }); pic.color.needsUpdate = true; } // what only one of them holds stays bright in both
    },
    dispose() { group.removeFromParent(); for (const m of [pic.links, pic.discs]) { m.geometry.dispose(); m.material.dispose(); } tag.dispose(); } };
  list.push(t); app.things.push(t); return t;
}
export function away(t) { const i = list.indexOf(t), k = t.kit.app.things.indexOf(t); if (i >= 0) list.splice(i, 1); if (k >= 0) t.kit.app.things.splice(k, 1); t.dispose(); }

let taking = false;
/** Back into the hands. When it is not what is on the canvas it comes there first, as a step that Undo takes back. */
export async function pickUp(kit, t) {
  const { app, S } = kit; if (taking || !list.includes(t)) return false; if (app.ops.running || S.busy) return kit.refuse('Still loading. Try again in a moment.'); taking = true;
  try {
    if (S.room !== 'graph') await app.run({ cmd: 'model.close' }); if (t.source !== S.source?.id && !await app.run({ cmd: 'source.switch', args: { id: t.source, bare: true } })) return false; if (S.room !== 'graph') return false;
    if (!sameGraph(kit.history().doc, t.doc)) { app.store.flush(); await app.ops.replace(t.doc, { undoable: true, label: 'picking up a globe', camera: {} }); S.scene = t.scene; if (app.store.view.id) app.store.newView(S.source?.id); }
    const { position: at, scale, quaternion: q } = t.group, from = { at: at.clone(), r: scale.x, q: q.clone() }; away(t); return await app.run({ cmd: 'power', args: { name: 'globe', again: true, from } });
  } finally { taking = false; }
}
