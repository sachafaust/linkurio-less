// Director's frame: the space between the hands is a window, and what is seen through it from the eyes shows another layer of the
// data. Only colours change, and only inside. A picture of what the window shows goes the way of every screenshot (panels/shot.js).
import { fmt } from '../text.js';
import { groupsOf, hasModules, inSchema } from './_schema.js';

/** In the data schema: what your data holds, which part of the source reads a type, its family, and how many links it has. */
export const SCHEMA_LAYERS = [{ id: 'data', label: 'What your data holds' }, { id: 'module', label: 'Module' }, { id: 'category', label: 'Family' }, { id: 'links', label: 'Links' }], COUNTS = [[1, '1 to 9', '#4f8fe0'], [10, '10 to 99', '#45c1b8'], [100, '100 to 999', '#f3bd4d'], [1000, '1,000 or more', '#ef6a4a']];
export const LAYERS = [{ id: 'exposure', label: 'Open to the internet' }, { id: 'owner', label: 'Owner' }, { id: 'category', label: 'Category' }, { id: 'links', label: 'Links' }];
const OPEN = '#ef5350', SHUT = '#43b581', PLACES = ['#5aa9f0', '#ffb454', '#c58af9', '#4dd0b1', '#f2789f', '#b7d14b', '#e8845a', '#8fa3ff'], HEAT = [[1, '1 link', '#4f8fe0'], [2, '2 to 4', '#45c1b8'], [5, '5 to 14', '#f3bd4d'], [15, '15 or more', '#ef6a4a']];

// What Cartography writes about reach from the internet (data/schemas/cartography.json), and the few names Wiz has for it.
const FLAGS = ['exposed_internet', 'is_publicly_exposed', 'publicly_accessible', 'anonymous_access', 'acl_public', '_ont_public', 'is_public', 'ispublic', 'public', 'endpoint_public_access', 'control_plane_public_access', '_ont_control_plane_public_access', 'api_server_public_access', 'public_access_enabled', 'openToAllInternet', 'isPublic', 'internetExposure', 'accessibleFrom.internet', 'accessibleFrom_internet', 'publiclyAccessible', 'publicEndpoint', 'riskFactor_has_internet_exposure', 'riskFactor_has_public_read_access', 'riskFactor_has_public_data_access'];
const WORDS = [['scheme', /^internet[-_]facing$/i, /^internal$/i], ['_ont_scheme', /^internet[-_]facing$/i, /^internal$/i], ['load_balancing_scheme', /^external/i, /^internal/i], ['public_network_access', /^enabled$/i, /^(disabled|securedbyperimeter)$/i], ['publicnetworkaccess', /^enabled$/i, /^(disabled|securedbyperimeter)$/i], ['direct_internet_access', /^enabled$/i, /^disabled$/i], ['public_access', /^(container|blob|true)$/i, /^(none|false)$/i]];
const ADDRESSES = ['_ont_public_ip_address', 'publicipaddress', 'public_ip_address', 'public_ip', 'public_ips'];
/** Whether the properties of a node say it can be reached from the internet: true, false, or null when no field says anything. */
export function exposure(props) {
  let no = false; const p = props || {}; for (const k of FLAGS) { const v = p[k]; if (v === true || v === 'true' || v === 'True') return true; if (v === false || v === 'false' || v === 'False') no = true; }
  for (const [k, yes, not] of WORDS) { const v = p[k]; if (v == null) continue; if (yes.test(v)) return true; if (not.test(v)) no = true; }
  for (const k of ADDRESSES) { const v = p[k]; if (Array.isArray(v) ? v.length : v) return true; } if (p.no_modeled_internet_path === true) no = true; return no ? false : null;
}
const HOLDER = /^(AWSAccount|GCPProject|AzureSubscription|.*(Organization|(?<!Event|Topic)Subscription|Tenant|Realm|Workspace))$/i, holds = n => n.kind === 'node' && (HOLDER.test(n.category) || (n.labels || []).includes('Tenant'));
const OWNER = ['accountid', 'account_id', 'aws_account_id', 'project_id', 'projectid', 'subscription_id', 'subscriptionId'];
/** The account, project or organisation of each node, as [key, name] or null: itself, what its fields say, or the one it is linked to. */
export function owners(G, nameOf = id => id) {
  const byId = new Map(); G.nodes.forEach(n => { if (holds(n)) for (const v of [n.props?.id, n.props?.accountid, n.props?.projectid]) if (v != null) byId.set(String(v), n); }); const name = v => (byId.has(v) ? nameOf(byId.get(v).id) : v);
  const said = n => { const p = n.props || {}; for (const k of OWNER) if (p[k] != null && p[k] !== '') return String(p[k]); for (const k of ['ownerid', 'owner_id']) if (/^\d{12}$/.test(String(p[k] ?? ''))) return String(p[k]); return null; };
  return G.nodes.map((n, i) => {
    if (holds(n)) { const v = String(n.props?.id ?? n.id); return [v, nameOf(n.id)]; } const list = n.kind === 'group' ? n.members.map(id => G.doc.nodes.get(id)).filter(Boolean) : [n], v = list.map(said); if (v[0] && v.every(x => x === v[0])) return [v[0], name(v[0])];
    const at = G.adj[i].map(a => G.nodes[a.to]).filter(holds); if (!at.length) return null; const best = at.find(x => /^(AWSAccount|GCPProject|AzureSubscription)$/.test(x.category)) || at[0]; return [String(best.props?.id ?? best.id), nameOf(best.id)];
  });
}
/** What a layer says: { of: the key of each node or -1, keys: [{ label, color }] }. */
export function readLayer(id, G, { style, nameOf, groups = null } = {}) {
  const n = G.nodes.length, of = new Int16Array(n).fill(-1);
  if (id === 'data') { G.nodes.forEach((d, i) => { for (let h = COUNTS.length - 1; h >= 0; h--) if (d.count >= COUNTS[h][0]) { of[i] = h; break; } }); return { of, keys: COUNTS.map(([, label, color]) => ({ label, color })) }; }
  if (id === 'exposure') { G.nodes.forEach((d, i) => { const all = (d.kind === 'group' ? d.members.map(m => G.doc.nodes.get(m)) : [d]).map(x => exposure(x?.props)), v = all.includes(true) ? true : all.includes(false) ? false : null; if (v !== null) of[i] = v ? 0 : 1; }); return { of, keys: [{ label: 'Open', color: OPEN }, { label: 'Not open', color: SHUT }] }; }
  if (id === 'links') { const k = new Int32Array(n); G.curves.forEach((c, j) => { if (G.curveHidden[j]) return; k[c.a] += c.count; if (c.b !== c.a) k[c.b] += c.count; }); for (let i = 0; i < n; i++) for (let h = HEAT.length - 1; h >= 0; h--) if (k[i] >= HEAT[h][0]) { of[i] = h; break; } return { of, keys: HEAT.map(([, label, color]) => ({ label, color })) }; }
  const say = id === 'module' ? G.nodes.map(d => { const k = groups.key(d); return [k, groups.label(k)]; }) : id === 'owner' ? owners(G, nameOf) : G.nodes.map(d => { const f = d.kind === 'group' && d.mixed ? null : style.familyOf(d.category); return f ? [f, f] : null; }), sum = new Map(); for (const s of say) if (s) { const x = sum.get(s[0]); if (x) x.n++; else sum.set(s[0], { n: 1, label: s[1] }); }
  const order = [...sum].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)), at = new Map(order.map(([k], i) => [k, i])), fam = id === 'category' ? new Map(style.families(G).map(f => [f.id, f])) : null; say.forEach((s, i) => { if (s) of[i] = at.get(s[0]); });
  return { of, keys: order.map(([k, x], i) => ({ label: fmt(fam?.get(k)?.label || x.label), color: fam?.get(k)?.color || PLACES[i % PLACES.length] })) };
}

/** The window that holds these points of its plane, [[x, y]]: never flat, for hands held level at both sides, and never tiny. */
export function boxOf(points) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = Math.max(x1 - x0, (y1 - y0) * 0.7, 0.12), h = Math.max(y1 - y0, (x1 - x0) * 0.62, 0.08); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h };
}
/** Tells a quick tilt of the frame from one that is only held at an angle or made larger: true once for each tilt. The first moment, while the hands still come up, does not count. */
export function createTilt(limit = 25 * Math.PI / 180) {
  let rest = null, armed = true, since = 0, age = 0; const off = a => { let d = (a - rest) % Math.PI; if (d > Math.PI / 2) d -= Math.PI; if (d < -Math.PI / 2) d += Math.PI; return d; }; // a line has no direction, so either hand may be the higher one
  return { reset() { rest = null; armed = true; since = age = 0; }, step(a, dt) {
    age += dt; if (rest === null || age < 0.6) { rest = a; return false; } const d = off(a); if (armed) { if (Math.abs(d) > limit) { armed = false; since = 0; return true; } rest += Math.sign(d) * Math.min(Math.abs(d), dt * 0.35); return false; } // what is held slowly becomes level
    since += dt; if (Math.abs(d) < limit * 0.45) armed = true; else if (since > 1.5) { rest = a; armed = true; } return false;
  } };
}

const DEG = Math.PI / 180, PINCH = 0.02, APART = 0.04, SHOT = 300, TAB = [1024, 250], num = n => n.toLocaleString('en-US');
export default {
  name: 'lens', label: 'Director’s frame', icon: 'Select', line: 'Look at another layer through a frame between your hands.',
  how: { controller: 'Hold both controllers up at two corners, and look at the graph between them', hand: 'Hold up both hands like a film director, and look at the graph between them', mouse: 'Move the frame over the graph, and change the layer with the key below' },
  schema: { line: 'See through a frame what your data holds, or which module reads a type.', needs: kit => (kit.S.G.nodes.length ? null : 'There is nothing on the wall yet'),
    how: { controller: 'Hold both controllers up at two corners, and look at the wall between them. Tilt them for another layer', hand: 'Hold up both hands like a film director, and look at the wall between them. Tilt them for another layer', mouse: 'Move the frame over the wall, and change the layer with the key below' } },
  needs: kit => (kit.S.G.nodes.length ? null : 'There is nothing on the canvas yet'),
  start(kit) {
    const wall = inSchema(kit), layers = !wall ? LAYERS : SCHEMA_LAYERS.filter(l => (l.id !== 'data' || kit.S.G.nodes.some(n => n.count != null)) && (l.id !== 'module' || hasModules(kit))), groups = wall ? groupsOf(kit, 'module') : null, thing = wall ? 'type' : 'node'; let cutDim = null; // links of a type that the frame puts out
    const { THREE, S } = kit, group = new THREE.Group(), accent = kit.theme === 'dark' ? 0x2dd4bf : 0x148f8a, made = [], mat = (color, opacity, more = {}) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...more });
    const add = (m, order) => { m.renderOrder = order; m.frustumCulled = false; made.push(m); group.add(m); return m; }, plane = new THREE.PlaneGeometry(1, 1);
    const glass = add(new THREE.Mesh(plane, mat(accent, 0.045)), 5), edge = add(new THREE.InstancedMesh(plane, mat(accent, 0.35), 4), 6), corners = add(new THREE.InstancedMesh(plane, mat(accent, 1), 8), 7);
    const cv = Object.assign(document.createElement('canvas'), { width: TAB[0], height: TAB[1] }), g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const tab = add(new THREE.Mesh(plane, mat(0xffffff, 1, { map })), 7); group.visible = false; kit.scene.add(group);

    const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), frame = { at: v(), right: v(1), up: v(0, 1), back: v(0, 0, 1), w: 0.4, h: 0.28 }, want = { at: v(), w: 0.4, h: 0.28 }, a = v(), b = v(), c = v(), d = v(), p = v(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), pts = [v(), v(), v(), v()], still = [], pulls = new Map();
    let G = null, style = 0, at = 0, layer = null, inside = null, tint = null, dim = null, seen = { n: 0, says: 0, keys: [] }, both = false, first = true, next = 0, drawn = '', told = '', keptAt = 0, taken = null, busy = false, fired = false; const tilt = createTilt();

    const face = () => { frame.back.subVectors(kit.head.pos, frame.at).normalize(); frame.right.crossVectors(p.set(0, 1, 0), frame.back); if (frame.right.lengthSq() < 1e-4) frame.right.set(1, 0, 0); frame.right.normalize(); frame.up.crossVectors(frame.back, frame.right); };
    /** The hands, when both are held up in front of the eyes. */
    function hands() {
      const two = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked); if (two.length < 2 || !kit.palm(two[0], a) || !kit.palm(two[1], b)) return null; const gap = a.distanceTo(b), low = kit.head.pos.y - (both ? 0.36 : 0.26); if (a.y < low || b.y < low || gap < 0.14 || gap > 1.1) return null;
      c.addVectors(a, b).multiplyScalar(0.5).sub(kit.head.pos); return c.length() < 0.15 || c.angleTo(d.set(0, 0, -1).applyQuaternion(kit.head.q)) > (both ? 50 : 38) * DEG ? null : two;
    }
    const looksAt = (x, y) => { d.set(0, 0, -1).applyQuaternion(kit.head.q); return c.subVectors(x, kit.head.pos).angleTo(d) < p.subVectors(y, kit.head.pos).angleTo(d); }; // nearer to x than to y
    const closed = s => { if (s.kind === 'hand' && kit.hands.joint(s.id, 'thumb-tip', c) && kit.hands.joint(s.id, 'index-finger-tip', d)) { const k = c.distanceTo(d); return k < PINCH ? true : k > APART ? false : null; } return !!s.buttons?.[0]?.pressed; };
    function place(dt, t) {
      const two = hands(), was = both; both = !!two; if (both !== was) { tilt.reset(); still.length = 0; kit.repaint(); }
      if (two) {
        let k = 0, closing = false; for (const s of two) { if (s.kind === 'hand' && kit.hands.joint(s.id, 'thumb-tip', pts[k]) && kit.hands.joint(s.id, 'index-finger-tip', pts[k + 1])) { if (pts[k].distanceTo(pts[k + 1]) < 0.055) closing = true; k += 2; } else kit.palm(s, pts[k++]); }
        if (!closing) { // a closing pinch would shrink the window it is to take a picture of
          p.set(0, 0, 0); for (let i = 0; i < k; i++) p.add(pts[i]); want.at.copy(p.multiplyScalar(1 / k)); const from = frame.at.clone(); frame.at.copy(want.at); face(); const box = boxOf(pts.slice(0, k).map(x => { c.subVectors(x, want.at); return [c.dot(frame.right), c.dot(frame.up)]; }));
          c.subVectors(a, b); const roll = Math.atan2(c.dot(frame.up), c.dot(frame.right)); want.at.addScaledVector(frame.right, box.x).addScaledVector(frame.up, box.y); want.w = box.w; want.h = box.h; frame.at.copy(from); if (tilt.step(roll, dt)) flip(1, two[0].id);
        }
      } else {
        const list = kit.sources(), s = list.find(x => x.tracked && x.hand === kit.prefs.mainHand) || list.find(x => x.tracked); if (s && s.hit?.on !== 'panel') { c.fromArray(s.ray.o); d.fromArray(s.ray.d); want.at.copy(c).addScaledVector(d, 1.8).sub(kit.head.pos).setLength(0.6).add(kit.head.pos); } else if (first) want.at.set(0, 0, -0.6).applyQuaternion(kit.head.q).add(kit.head.pos); want.w = 0.4; want.h = 0.28; // while a hand points at a panel the frame waits where it was
      }
      const k = first || kit.prefs.reduceMotion ? 1 : 1 - Math.exp(-dt * (both ? 26 : 14)); first = false; frame.at.lerp(want.at, k); frame.w += (want.w - frame.w) * k; frame.h += (want.h - frame.h) * k; face();
      if (t - keptAt > 150) { keptAt = t; still.push(copy()); if (still.length > 3) still.shift(); }
    }
    const copy = () => ({ at: frame.at.clone(), right: frame.right.clone(), up: frame.up.clone(), w: frame.w, h: frame.h });

    function flip(by, src) { at = (at + by + layers.length) % layers.length; layer = null; next = 0; kit.cue('hop', { src, hit: null }); }
    /** Which nodes are seen through the window, and what the layer says about them. */
    function sees(now) {
      if (now < next) return; next = now + 85; if (G !== S.G || style !== kit.style.version) { G = S.G; style = kit.style.version; layer = null; }
      const fresh = !layer; if (fresh) { layer = readLayer(layers[at].id, G, { style: kit.style, nameOf: kit.nameOf, groups }); } const n = G.nodes.length, D = c.subVectors(kit.head.pos, frame.at).dot(frame.back), x0 = -c.dot(frame.right), y0 = -c.dot(frame.up), was = inside, now2 = new Uint8Array(n); let changed = fresh || was?.length !== n;
      for (let i = 0; i < n; i++) { if (!G.hidden[i]) { kit.worldOf(i, d).sub(kit.head.pos); const z = -d.dot(frame.back); if (z > 0.05) { const k = D / z; now2[i] = Math.abs(d.dot(frame.right) * k - x0) < frame.w / 2 && Math.abs(d.dot(frame.up) * k - y0) < frame.h / 2 ? 1 : 0; } } if (!changed && now2[i] !== was[i]) changed = true; }
      if (!changed) return; inside = now2; tint = new Array(n).fill(null); dim = new Uint8Array(n); const sum = layer.keys.map(() => 0); let all = 0, says = 0;
      for (let i = 0; i < n; i++) if (inside[i]) { all++; const k = layer.of[i]; if (k < 0) dim[i] = 1; else { says++; sum[k]++; tint[i] = layer.keys[k].color; } }
      cutDim = wall && says < all ? Uint8Array.from(G.curves, x => (dim[x.a] || dim[x.b] ? 1 : 0)) : null;
      const keys = layer.keys.map((k, i) => ({ ...k, n: sum[i] })).filter(k => k.n); if (!['links', 'exposure', 'data'].includes(layers[at].id)) keys.sort((x, y) => y.n - x.n); seen = { n: all, says, keys }; kit.tint(tint); kit.repaint(); drawTab(); const b2 = JSON.stringify(words()); if (b2 !== told) { told = b2; kit.touch(); }
    }
    const words = () => { const { n, says } = seen, nodes = `${num(n)} ${thing}${n === 1 ? '' : 's'}`, id = layers[at].id; return !n ? 'Nothing in the frame' : id === 'data' ? `${num(says)} of ${nodes}` : id === 'exposure' ? `${num(open())} of ${nodes} say${open() === 1 ? 's' : ''} so` : says < n ? `${num(says)} of ${nodes} ${id === 'links' ? 'linked' : 'have one'}` : nodes; }, open = () => seen.keys.find(k => k.color === OPEN)?.n || 0;
    function drawTab() {
      const [W, H] = TAB, text = words(), key = at + text + seen.keys.slice(0, 5).map(k => k.label + k.n).join(); if (key === drawn) return; drawn = key; const dark = kit.theme === 'dark', ink = dark ? '#eef2f5' : '#303030', soft = dark ? '#aab4bf' : '#5d6670'; g.clearRect(0, 0, W, H); g.textBaseline = 'middle';
      const list = seen.keys.slice(0, 4), more = seen.keys.length - list.length, top = list.length > 2 ? 0 : 60, text2 = (t, room) => { while (t.length > 3 && g.measureText(t).width > room) t = t.replace(/…$/, '').slice(0, -1).trimEnd() + '…'; return t; }; // two names a row. With one row the plate is lower, and stands as near to the frame
      g.beginPath(); g.roundRect(3, top + 3, W - 6, H - top - 6, 34); g.fillStyle = dark ? 'rgba(17,21,26,0.94)' : 'rgba(255,255,255,0.96)'; g.fill(); g.lineWidth = 4; g.strokeStyle = dark ? '#2dd4bf' : '#148f8a'; g.stroke(); const font = (w, px) => { g.font = `${w} ${px}px GXRoboto, Roboto, sans-serif`; };
      g.textAlign = 'left'; g.fillStyle = ink; font(600, 56); g.fillText(layers[at].label, 34, top + 58); g.textAlign = 'right'; g.fillStyle = soft; font(400, 40); g.fillText(more > 0 ? `${text}, +${more} more` : text, W - 34, top + 60); g.textAlign = 'left'; font(500, 44);
      if (!list.length) { g.fillStyle = soft; g.fillText(seen.n ? layers[at].id === 'data' ? 'Your data has none of these types' : `None of these ${thing}s says anything about it` : `Move the frame over some ${thing}s`, 34, top + 137); }
      list.forEach((k, i) => { const x = 34 + (i % 2) * 485, y = top + 137 + (i >> 1) * 60, count = num(k.n), name = text2(k.label, 400 - g.measureText(count).width); g.fillStyle = k.color; g.beginPath(); g.arc(x + 15, y - 2, 15, 0, 7); g.fill(); g.fillStyle = ink; g.fillText(name, x + 44, y); g.fillStyle = soft; g.fillText(count, x + 58 + g.measureText(name).width, y); }); map.needsUpdate = true;
    }
    function draw() {
      const k = frame.at.distanceTo(kit.head.pos) / 0.6, { w, h } = frame, t = 0.0045 * k, l = Math.min(0.05 * k, w * 0.3, h * 0.3), put = (m, i, x, y, sx, sy) => m.setMatrixAt(i, m4.compose(p.set(x, y, 0), q.identity(), c.set(sx, sy, 1))); let i = 0;
      group.position.copy(frame.at); group.quaternion.setFromRotationMatrix(m4.makeBasis(frame.right, frame.up, frame.back)); glass.scale.set(w, h, 1);
      for (const x of [-1, 1]) for (const y of [-1, 1]) { put(corners, i++, x * (w / 2 - l / 2 + t / 2), y * h / 2, l + t, t); put(corners, i++, x * w / 2, y * (h / 2 - l / 2 + t / 2), t, l + t); } const e = t * 0.22; put(edge, 0, 0, h / 2, w, e); put(edge, 1, 0, -h / 2, w, e); put(edge, 2, w / 2, 0, e, h); put(edge, 3, -w / 2, 0, e, h);
      corners.instanceMatrix.needsUpdate = edge.instanceMatrix.needsUpdate = true; const tw = 0.3 * k, th = tw * TAB[1] / TAB[0]; tab.scale.set(tw, th, 1); tab.position.set(0, h / 2 + th / 2 + 0.012 * k, 0);
    }
    /** Both triggers, or both pinches, at the same moment. */
    function shutter(t) {
      const list = kit.sources().filter(s => s.kind !== 'mouse' && s.tracked); for (const s of list) { const on = closed(s), was = pulls.get(s.id) || { on: true, at: -1e9 }; if (on !== null && on !== was.on) pulls.set(s.id, { on, at: on ? t : -1e9 }); else if (!pulls.has(s.id)) pulls.set(s.id, was); }
      if (fired) { if (list.every(s => closed(s) === false)) fired = false; return; } if (list.length < 2 || !list.every(s => pulls.get(s.id).on) || Math.abs(pulls.get(list[0].id).at - pulls.get(list[1].id).at) > SHOT || t - pulls.get(list[0].id).at > SHOT * 2) return;
      fired = true; taken = list.some(s => s.kind === 'hand') && still.length ? still[0] : copy(); busy = true; void kit.run({ cmd: 'shot.take', args: { frame: true, now: true } });
    }
    return {
      hide: [group], get layer() { return layers[at].id; }, get seen() { return seen; }, get both() { return both; }, /** One hand of a frame has its back to the eyes, as in a look at a watch. Who looks at the frame has no eye for the wrist. */ uses: id => both && kit.palm({ id }, a) && looksAt(frame.at, a), get inside() { return inside; }, window: copy,
      /** For the camera: the window that was held when the picture was asked for, or the one of now. */
      through() { const w = taken || copy(); taken = null; return w; },
      intent(i) {
        if (i.type === 'stick' && i.verb === 'turn' && i.role === 'tool') { if (i.phase === 'start') flip(i.x < 0 ? -1 : 1, i.src); return true; }
        return i.type === 'drag' && ['turn', 'both'].includes(i.verb) && i.via !== 'poke' && (both || fired) && i.kind !== 'mouse'; // the triggers belong to the picture while both hands hold the frame
      },
      frame(dt, t) {
        const shut = !!kit.ui.dialog(); if (shut) { busy = false; group.visible = false; return; } group.visible = true; shutter(t); if (!busy) place(dt, t); else if (t - (pulls.values().next().value?.at || 0) > 3000) busy = false; draw(); if (!busy) sees(t);
      },
      paint(M) { if (both) { M.hover.node = M.hover.curve = M.hover.frame = -1; if (!S.sel.nodes.size && !S.sel.edges.size) M.halo = M.haloCurves = null; } /* the rays of two raised hands point at nothing that is meant */ if (!dim || dim.length !== S.G.nodes.length) return; const was = M.dim; M.dim = was ? was.map((x, i) => (inside[i] ? dim[i] : x)) : dim; if (cutDim) { const w = M.dimCurves; M.dimCurves = w ? cutDim.map((x, k) => x || w[k]) : cutDim; } },
      bar: () => ({ text: `${layers[at].label}: ${words()}`, sub: kit.kind() === 'mouse' ? wall ? layers[at].id === 'data' ? 'What your data has none of goes dark' : 'What is in the frame on the wall' : 'What is in the frame on your canvas' : `Tilt it for another layer. Both ${kit.kind() === 'hand' ? 'pinches' : 'triggers'} take a picture`, keys: [
        { id: 'layer', label: 'Next layer', icon: 'PaletteOutline', tip: `Next: ${layers[(at + 1) % layers.length].label}`, do: () => flip(1) }, { id: 'shot', label: 'Take a picture', icon: 'Camera', tip: 'A picture of what is seen through the frame', do: () => { taken = null; void kit.run({ cmd: 'shot.take', args: { frame: true } }); } }] }),
      changed() { layer = null; next = 0; return kit.S.G.nodes.length > 0; },
      stop() { made.forEach(m => { m.material.dispose(); m.dispose?.(); }); plane.dispose(); map.dispose(); group.removeFromParent(); },
    };
  },
};
