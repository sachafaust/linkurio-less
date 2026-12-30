// The inside of a building of the asset city: what is in its nine rooms, the doors to the buildings next to it, and how all that is
// drawn round the wearer. The first half is pure: it reads a node and its links, and says "Nothing known" where the data is silent.
import { isAdmin, isData, isFinding, isHolder, isIdentity, isKey, isTemp, exposure, lastUsed, logged, madeAt, severity } from './_facts.js';
import { lookOf, rgb, ribbons } from './_draw.js';
import { drawIcon } from '../ink.js';

const DAY = 864e5, words = n => [n?.category, ...(n?.labels || [])].filter(Boolean), is = re => n => words(n).some(w => re.test(w));
const s_ = (n, w, more = w + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? w : more}`;
export const isPolicy = is(/(Policy|PolicyStatement|PolicyDocument|PolicyVersion|S3Acl|Permission|PermissionSet|RoleBinding)$/i);
export const isStore = n => isData(n) || is(/(BlockStorage|Volume|FileStorage|ObjectStorage|FilesystemSnapshot|Image|Repository)$/i)(n);
export const isLock = n => isKey(n) || is(/(KMSKey|KMSAlias|KeyVault|SecretsManager\w*)$/i)(n);
const REACHES = /ASSUME|CAN_|ACCESS|READ|WRITE|ADMIN|LOGIN|PASS_ROLE|MEMBER_AWS_GROUP|MEMBER_OF_GROUP|ALLOW|TRUST/;
/** A closed group speaks for all that is in it. */
export const partsOf = (n, G) => (n?.kind === 'group' ? n.members.map(id => G.doc?.nodes.get(id)).filter(Boolean) : [n]);
export function openOf(n, G) { const all = partsOf(n, G).map(x => exposure(x.props)); return all.includes(true) ? true : all.includes(false) ? false : null; }

const IN_USE = /^(running|active|in-use|inuse|available|ok|healthy|enabled|online|issued|connected)$/i, IDLE = /^(stopped|stopping|terminated|inactive|disabled|suspended|deleted|offline|expired|shutting-down)$/i, STATES = ['state', '_ont_state', 'status', 'instance_state', 'dbinstancestatus', 'db_instance_status'];
/** Whether it is used: { on: true, false or null, why }. now: the newest moment on the canvas. */
export function useOf(n, now) {
  const t = lastUsed(n); if (t !== null) { const d = Math.max(0, Math.round((now - t) / DAY)); return { on: d <= 90, why: d ? `last used ${s_(d, 'day')} ago` : 'used the last day we know of' }; }
  for (const k of STATES) { const v = n.props?.[k]; if (typeof v !== 'string') continue; if (IDLE.test(v)) return { on: false, why: v.toLowerCase() }; if (IN_USE.test(v)) return { on: true, why: v.toLowerCase() }; } return { on: null, why: 'use not known' };
}
export const ageText = (t, now) => { const d = Math.max(0, Math.round((now - t) / DAY)); return d < 60 ? s_(d, 'day') : d < 730 ? s_(Math.round(d / 30.4), 'month') : s_(Math.round(d / 365), 'year'); };
const say = k => k.replace(/^_ont_/, '').replace(/_dt$/, '').replace(/_/g, ' '), show = v => (Array.isArray(v) ? v.join(', ') : v === true ? 'yes' : v === false ? 'no' : String(v));
const FIRST = ['state', 'status', 'instancetype', 'type', '_ont_type', 'runtime', 'engine', 'engineversion', 'engine_version', 'version', 'platform', 'architecture', 'memory', 'handler', 'port', 'protocol', 'scheme', 'dnsname', 'default_encryption', 'encrypted', 'storageencrypted', 'versioning_status', 'multiaz', 'monitoringstate', 'path', 'description'], SKIP = /^_|^id$|arn$|firstseen|lastupdated|unix$|_dt$|^name$|^region$|accountid|account_id|creat|launchtime|url$|^exposed_internet|^anonymous/i;
/** The settings worth a line: known ones first, then what is short enough to read. */
export function settings(p, most = 10) {
  const ok = k => p[k] != null && p[k] !== '' && typeof p[k] !== 'object' || Array.isArray(p[k]) && p[k].length > 0, keys = FIRST.filter(ok), more = Object.keys(p).filter(k => !keys.includes(k) && !SKIP.test(k) && ok(k) && show(p[k]).length < 60).sort(), said = new Set();
  return [...keys, ...more].filter(k => { const w = say(k), v = show(p[k]); if (said.has(w) || v.length > 3 && said.has(v)) return false; said.add(w).add(v); return true; }).slice(0, most).map(k => `${say(k)}: ${show(p[k])}`);
}
const LEVEL = ['info', 'low', 'medium', 'high', 'critical'];

/** What is linked to node i on the canvas, one entry for each node, the best connected first: [{ to, n, type, out, count, links }]. */
export function linked(G, i, near) {
  const m = new Map(); for (const { to, k } of near[i]) { const c = G.curves[k], e = m.get(to) || { to, n: G.nodes[to], type: c.type || '', out: c.a === i, count: 0, links: near[to].length }; e.count += c.count || 1; m.set(to, e); }
  return [...m.values()].filter(e => e.n.kind !== 'hub').sort((a, b) => b.links - a.links || a.to - b.to);
}
export const ROOMS = [['roof', 'Roof', 'Domain', '#c9a26a'], ['archive', 'Archive', 'Database', '#c566a3'], ['control', 'Control room', 'AccountGroup', '#3f9fb3'], ['vault', 'Vault', 'LockOutline', '#ec7a30'], ['keys', 'Key room', 'Key', '#8a62e0'], ['server', 'Server room', 'Server', '#36a35c'], ['basement', 'Basement', 'AlertCircleOutline', '#d8483f'], ['lobby', 'Lobby', 'Home', '#d8703f'], ['mail', 'Mail room', 'SwapHorizontal', '#3fb0b8']];
/**
 * The nine rooms of node i: [{ id, title, icon, color, say, more, bad }], in three rows from the roof down. say: the answer. more: lines
 * that prove it. known: false when the data says nothing. env: { near, nameOf, now, findings: indexes of what is wrong with it, owner: name or null }
 */
export function roomsOf(G, i, { near, nameOf, now, findings = [], owner = null }) {
  const n = G.nodes[i], p = n.kind === 'group' ? {} : n.props || {}, all = linked(G, i, near), name = e => nameOf(e.n.id), line = e => `${name(e)} (${e.n.category})`, rest = all.filter(e => !isFinding(e.n)), pick = f => rest.filter(f), out = {};
  const put = (id, text, more = [], bad = false) => { out[id] = { say: text, more, bad, known: true }; };

  const open = openOf(n, G), why = Object.keys(p).filter(k => exposure({ [k]: p[k] }) === true).filter((k, j, l) => l.findIndex(q => show(p[q]) === show(p[k])) === j).map(k => `${say(k)}: ${show(p[k])}`), front = pick(e => openOf(e.n, G) === true);
  if (open === true) put('lobby', 'Open to the internet', why.length ? why : ['Something in this group is open'], true); else if (front.length) put('lobby', `${open === false ? 'Not open itself, but' : 'Linked to'} ${s_(front.length, 'open neighbor')}`, front.map(line)); else if (open === false) put('lobby', 'Not open to the internet', ['Its settings say so']);

  const inn = rest.filter(e => !e.out), to = rest.filter(e => e.out); if (rest.length) put('mail', `${s_(inn.length, 'link')} in, ${to.length} out`, rest.map(e => `${e.out ? 'to' : 'from'} ${name(e)} · ${e.type.toLowerCase().replace(/_/g, ' ')}`));

  const data = pick(e => isStore(e.n)), own = isStore(n), enc = Object.keys(p).find(k => /encrypt/i.test(k) && typeof p[k] === 'boolean'); if (own) put('archive', enc ? `Holds data, ${p[enc] ? 'encrypted' : 'not encrypted'}` : 'This is where data lives', [...Object.keys(p).filter(k => /encrypt|version|size|storage|backup|retention|logging_enabled/i.test(k) && p[k] !== '' && p[k] != null && typeof p[k] !== 'object').slice(0, 5).map(k => `${say(k)}: ${show(p[k])}`), ...data.map(line)], enc && !p[enc]);
  else if (data.length) put('archive', `${s_(data.length, 'data store')} linked`, data.map(line));

  const locks = pick(e => isLock(e.n)); if (locks.length) put('vault', `${s_(locks.length, 'key or secret', 'keys and secrets')}`, locks.map(line)); else if (isLock(n)) put('vault', 'This is a key or a secret itself', []);

  const who = pick(e => !e.out && isIdentity(e.n) && !isHolder(e.n)), rules = isHolder(n) ? [] : pick(e => isPolicy(e.n)); if (who.length || rules.length) put('control', [who.length && s_(who.length, 'identity', 'identities'), rules.length && s_(rules.length, 'policy', 'policies')].filter(Boolean).join(', '), [...who, ...rules].map(e => line(e) + (isAdmin(e.n) ? ', admin' : '')), who.some(e => isAdmin(e.n)));

  const doors = pick(e => !isPolicy(e.n) && !isHolder(e.n) && (isLock(n) || !isHolder(n) && e.out && (REACHES.test(e.type) || isIdentity(e.n) && !/RESOURCE|CONTAINS/.test(e.type)))); if (doors.length) put('keys', `Opens ${s_(doors.length, 'other asset')}`, doors.map(line)); else if (isAdmin(n) && isIdentity(n)) put('keys', 'Admin: opens nearly everything', ['Its name or settings say admin'], true);

  const set = settings(p); if (n.kind === 'group') put('server', `A group of ${s_(n.members.length, 'asset')}`, n.members.map(id => nameOf(id))); else if (set.length) put('server', set[0], set.slice(1));

  const weak = [...findings].sort((a, b) => (severity(G.nodes[b]) ?? -1) - (severity(G.nodes[a]) ?? -1)).map(f => `${nameOf(G.nodes[f].id)}${severity(G.nodes[f]) === null ? '' : `, ${LEVEL[severity(G.nodes[f])]}`}`), soft = [open === true && 'Open to the internet', isAdmin(n) && 'May do nearly everything', logged(n) === false && 'Nothing writes down what happens here', enc && !p[enc] && 'Not encrypted', isTemp(n) && 'Its name says it is for a short time'].filter(Boolean);
  if (weak.length) put('basement', `${s_(weak.length, 'open finding')}${soft.length ? `, ${s_(soft.length, 'weak spot')}` : ''}`, [...weak, ...soft], true); else if (soft.length) put('basement', s_(soft.length, 'weak spot'), [...soft, 'No finding is linked on your canvas'], true);

  const made = madeAt(n), region = ['region', '_ont_region', '_ont_location', 'location', 'zone', 'availabilityzone'].map(k => p[k]).find(v => typeof v === 'string' && v), use = useOf(n, now), roof = [owner && `Account: ${owner}`, region && `Region: ${region}`, made !== null && `Made ${new Date(made).toISOString().slice(0, 10)}, ${ageText(made, now)} old`, use.on !== null && `Use: ${use.why}`].filter(Boolean); if (roof.length) put('roof', roof[0], roof.slice(1));
  return ROOMS.map(([id, title, icon, color]) => ({ id, title, icon, color, ...(out[id] || { say: 'Nothing known', more: [], bad: false, known: false }) }));
}
/** The buildings one can walk to from here, at most `most`: the one the wearer came from, then the best connected. Findings are no buildings, and accounts come last. */
export function doorsOf(G, i, near, from = -1, most = 6) {
  const l = linked(G, i, near).filter(e => !isFinding(e.n)); return [...l.filter(e => e.to === from), ...l.filter(e => e.to !== from && !isHolder(e.n)), ...l.filter(e => e.to !== from && isHolder(e.n))].slice(0, most);
}
/** Three short facts, the ones that matter most first. */
export function factsOf(G, i, { near, now, findings = [], owner = null }) {
  const n = G.nodes[i], open = openOf(n, G), use = useOf(n, now), l = near[i].length; return [findings.length && s_(findings.length, 'open finding'), open === true && 'Open to the internet', `${s_(l, 'link')} on your canvas`, use.on !== null && use.why[0].toUpperCase() + use.why.slice(1), owner && `In ${owner}`, open === false && 'Not open to the internet', use.on === null && 'Use not known'].filter(Boolean).slice(0, 3);
}

// ---------- how it is drawn ----------
const FONT = 'GXRoboto, Roboto, system-ui, sans-serif', AW = 2048, AH = 1344, CW = AW / 3, CH = 320, DH = 384, DW = AW / 6;
export const cut = (g, s, w) => { s = String(s ?? ''); if (g.measureText(s).width <= w) return s; let a = 1, b = s.length; while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(s.slice(0, m) + '…').width <= w) a = m; else b = m - 1; } return s.slice(0, a).trimEnd() + '…'; };
/** A card with a title, a coloured second line and more lines below, seen `wide` degrees across. depthTest is off: it is there to be read. */
export function card(kit, { w = 720, h = 330, wide = 17, order = 8 } = {}) {
  const { THREE } = kit, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = w; cv.height = h; const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; let key = '';
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); m.renderOrder = order; m.frustumCulled = false; m.visible = false; m.raycast = () => {}; let high = h;
  return { mesh: m, get tall() { return wide * high / w; }, wide,
    set({ title, sub, lines = [], foot = '', color, big = 50 }) {
      const now = JSON.stringify([title, sub, lines, foot, color, kit.theme]); if (now === key) return; key = now; const C = lookOf(kit), step = big * 0.92, x = 38; high = Math.min(h, Math.round(big * 1.75 + big * 0.95 + lines.length * step + (foot ? step : 0) + big * 0.45)); g.clearRect(0, 0, w, h); g.beginPath(); g.roundRect(4, 4, w - 8, high - 8, 30); g.fillStyle = C.card; g.globalAlpha = 0.95; g.fill(); g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = 5; g.stroke();
      g.textBaseline = 'alphabetic'; let y = big * 1.35; g.font = `600 ${big}px ${FONT}`; g.fillStyle = C.text; g.fillText(cut(g, title, w - 2 * x), x, y); y += big * 0.92; g.font = `500 ${big * 0.74}px ${FONT}`; g.fillStyle = color; g.beginPath(); g.arc(x + 12, y - big * 0.25, 12, 0, 7); g.fill(); g.fillStyle = C.muted; g.fillText(cut(g, sub, w - 2 * x - 38), x + 38, y); y += step; g.fillStyle = C.text;
      for (const l of lines) { g.fillText(cut(g, l, w - 2 * x), x, y); y += step; } if (foot) { g.fillStyle = C.accent; g.fillText(cut(g, foot, w - 2 * x), x, y); } map.repeat.y = high / h; map.offset.y = 1 - high / h; map.needsUpdate = true;
    },
    stand(p, head, k = 1) { m.position.copy(p); m.lookAt(head); const d = p.distanceTo(head) * Math.PI / 180 * k; m.scale.set(wide * d, wide * d * high / w, 1); }, dispose() { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); map.dispose(); } };
}

const VS = 'attribute vec4 aHow; attribute vec3 aColor; varying vec2 vUv; varying vec4 vHow; varying vec3 vC; void main() { vUv = uv; vHow = aHow; vC = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'; // aHow: 1 when it has a picture, light, which room or door, -
const FS = `uniform sampler2D map; uniform float hot, show, dark; uniform vec3 paper; varying vec2 vUv; varying vec4 vHow; varying vec3 vC;
void main() { float on = 1. - step(0.5, abs(vHow.z - hot)); vec3 wall = mix(paper, vC, (dark > 0.5 ? 0.40 : 0.34) * vHow.y + 0.26 * on); vec4 t = texture2D(map, vUv); vec3 c = vHow.x > 0.5 ? wall * (1. - t.a) + t.rgb : wall; gl_FragColor = vec4(c, show); }`;
const R = 2.9, COL = 28 * Math.PI / 180, ROW = 0.68, TOP = [1.04, 0.36, -0.32], DOORS = [54, -54, 73, -73, 92, -92].map(a => a * Math.PI / 180); // metres and angles: a wall of three by three, bent round the wearer, and doors at its two ends

/** The rooms round the wearer. put() paints a building, hit() says what a ray meets: 0 to 8 a room, 9 and up a door, -1 nothing. */
export function createRooms(kit) {
  const { THREE } = kit, group = new THREE.Group(), cv = document.createElement('canvas'), g = cv.getContext('2d'), paths = new Map(); cv.width = AW; cv.height = AH; const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.NoColorSpace; map.premultiplyAlpha = true; map.anisotropy = 4;
  const mat = new THREE.ShaderMaterial({ transparent: true, toneMapped: false, side: THREE.DoubleSide, uniforms: { map: { value: map }, hot: { value: -1 }, show: { value: 1 }, dark: { value: 1 }, paper: { value: new THREE.Vector3() } }, vertexShader: VS, fragmentShader: FS }), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat), line = ribbons(kit, 260, { order: 1, least: 0.0011 }); mesh.frustumCulled = false; mesh.raycast = () => {}; group.add(mesh, line.mesh); group.visible = false; kit.scene.add(group);
  const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), spots = [], best = { k: -1, t: 0 }; let rooms = [], doors = [];
  const paint = () => {
    const C = lookOf(kit), dark = kit.theme !== 'light'; g.clearRect(0, 0, AW, AH); g.textBaseline = 'alphabetic';
    rooms.forEach((r, k) => {
      const x = (k % 3) * CW, y = Math.floor(k / 3) * CH, w = CW - 60; g.globalAlpha = r.known ? 1 : 0.55; g.fillStyle = r.color; g.beginPath(); g.arc(x + 72, y + 64, 40, 0, 7); g.fill(); g.strokeStyle = dark ? '#f3ead7' : '#ffffff'; g.lineWidth = 4; g.stroke();
      const d_ = window.ICONS?.[r.icon]; if (d_) { g.save(); g.translate(x + 72 - 27, y + 64 - 27); g.scale(2.25, 2.25); g.fillStyle = '#ffffff'; drawIcon(g, d_, paths); g.restore(); }
      g.fillStyle = C.text; g.font = `600 58px ${FONT}`; g.fillText(cut(g, r.title, w - 110), x + 136, y + 84); g.font = `600 42px ${FONT}`; g.fillStyle = r.known ? r.bad ? dark ? '#ff9a8c' : '#b3261e' : C.text : C.muted; g.fillText(cut(g, r.say, w), x + 30, y + 156); g.fillStyle = C.muted; g.font = `500 36px ${FONT}`;
      const three = r.more.length > 3 ? [...r.more.slice(0, 2), `and ${r.more.length - 2} more`] : r.more; three.forEach((l, j) => g.fillText(cut(g, l, w), x + 30, y + 204 + j * 46)); g.globalAlpha = 1;
    });
    doors.forEach((e, k) => { const x = k * DW, y = CH * 3, w = DW - 32; g.fillStyle = C.card; g.globalAlpha = 0.92; g.beginPath(); g.roundRect(x + 6, y + 8, DW - 12, DH - 16, 18); g.fill(); g.globalAlpha = 1; g.strokeStyle = e.color; g.lineWidth = 5; g.stroke(); g.fillStyle = C.text; g.font = `600 40px ${FONT}`; wrap(e.name, w, 3).forEach((l, j) => g.fillText(l, x + 18, y + 62 + j * 46)); g.font = `500 32px ${FONT}`; g.fillStyle = C.muted; wrap(e.kind, w, 2).forEach((l, j) => g.fillText(l, x + 18, y + 218 + j * 38)); g.fillStyle = C.accent; wrap(e.how, w, 2).forEach((l, j) => g.fillText(l, x + 18, y + 306 + j * 38)); }); map.needsUpdate = true;
    mat.uniforms.dark.value = dark ? 1 : 0; mat.uniforms.paper.value.fromArray(rgb(dark ? '#10151d' : '#fbfaf7'));
  };
  /** Names have no spaces, so a line may end anywhere. */
  const wrap = (s, w, most) => { const out = []; s = String(s); while (s && out.length < most) { if (out.length === most - 1 || g.measureText(s).width <= w) { out.push(cut(g, s, w)); break; } let k = s.length; while (k > 1 && g.measureText(s.slice(0, k)).width > w) k--; const at = Math.max(s.lastIndexOf(' ', k), s.lastIndexOf('-', k - 1) + 1, s.lastIndexOf('_', k - 1) + 1); if (at > k * 0.45) k = at; out.push(s.slice(0, k).trim()); s = s.slice(k).trim(); } return out; };
  /** Four corners in the room: at angle a, x to the right, y up from the eyes, z deeper into the wall. */
  const at = (a, x, y, z) => [Math.sin(a) * (R + z) + Math.cos(a) * x, y, -Math.cos(a) * (R + z) + Math.sin(a) * x];
  function build(color) {
    const pos = [], uv = [], how = [], col = [], ix = [], quad = (P, U, H, c) => { const b = pos.length / 3; P.forEach((p, i) => { pos.push(...p); uv.push(...(U ? U[i] : [0, 0])); how.push(U ? 1 : 0, H[i % H.length], H.room, 0); col.push(...c); }); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    spots.length = 0; line.clear(); const L = (p, q, c, a, w) => line.add(...p, ...q, c, a, w), lit = (a, b, room) => Object.assign([a, a, b, b], { room }), deep = 0.42;
    rooms.forEach((r, k) => {
      const a = (k % 3 - 1) * COL, y = TOP[Math.floor(k / 3)], w = R * Math.tan(COL / 2) - 0.03, h = ROW / 2 - 0.03, W = w * 0.87, H = h * 0.9, c = rgb(r.color), F = [at(a, -w, y - h, 0), at(a, w, y - h, 0), at(a, w, y + h, 0), at(a, -w, y + h, 0)], yb = y * (R + deep) / R, B = [at(a, -W, yb - H, deep), at(a, W, yb - H, deep), at(a, W, yb + H, deep), at(a, -W, yb + H, deep)], u = (k % 3) / 3, v = 1 - (Math.floor(k / 3) + 1) * CH / AH, on = r.known ? 1 : 0.4;
      quad(B, [[u, v], [u + 1 / 3, v], [u + 1 / 3, v + CH / AH], [u, v + CH / AH]], lit(0.22 * on, 0.22 * on, k), c); for (let q = 0; q < 4; q++) { const n = (q + 1) % 4; quad([F[q], F[n], B[n], B[q]], null, lit((q === 2 ? 0.75 : q === 0 ? 1.25 : 1) * on, 0.45 * on, k), c); L(F[q], F[n], c, 0.95 * on, 0.004); L(B[q], B[n], c, 0.75 * on, 0.0025); L(F[q], B[q], c, 0.55 * on, 0.0025); }
      spots.push({ a, x: w, y0: y - h, y1: y + h });
    });
    const own = rgb(color), y0 = TOP[2] - ROW / 2 - 0.05, y1 = TOP[0] + ROW / 2 + 0.05, w = R * Math.tan(COL / 2); for (const y of [y0, y1]) for (let c = -1; c < 2; c++) L(at(c * COL, -w, y, -0.02), at(c * COL, w, y, -0.02), own, 1, 0.012); for (const s of [-1, 1]) { L(at(s * COL, s * w, y0, -0.02), at(s * COL, s * w, y1, -0.02), own, 1, 0.012); L(at(s * COL, s * w, y1, -0.02), at(s * COL, s * w * 0.9, y1 + 0.16, 0.1), own, 1, 0.008); L(at(s * COL, s * w * 0.9, y1 + 0.16, 0.1), at(0, s * w, y1 + 0.16, 0.1), own, 1, 0.008); } L(at(0, -w, y1 + 0.16, 0.1), at(0, w, y1 + 0.16, 0.1), own, 1, 0.008);
    const low = -1.3; doors.forEach((q, k) => { // a door as high as a man, the name on it at the height of the eyes
      const a = DOORS[k], w = 0.40, top = 0.52, c = rgb(q.color), F = [at(a, -w, low, 0), at(a, w, low, 0), at(a, w, top, 0), at(a, -w, top, 0)], v = 0; quad(F, null, lit(0.5, 0.9, 9 + k), c); const U = k / 6, m = 0.035, y2 = top - 0.05, h = (2 * w - 2 * m) * DH / DW; quad([at(a, -w + m, y2 - h, -0.015), at(a, w - m, y2 - h, -0.015), at(a, w - m, y2, -0.015), at(a, -w + m, y2, -0.015)], [[U, v], [U + 1 / 6, v], [U + 1 / 6, v + DH / AH], [U, v + DH / AH]], lit(0.6, 0.6, 9 + k), c);
      for (let i = 0; i < 4; i++) L(F[i], F[(i + 1) % 4], c, 1, 0.007); for (const s of [-1, 1]) L(at(a, s * (w + 0.06), low, 0.03), at(a, s * (w + 0.06), top + 0.07, 0.03), c, 0.45, 0.004); L(at(a, -w - 0.06, top + 0.07, 0.03), at(a, w + 0.06, top + 0.07, 0.03), c, 0.45, 0.004); L(at(a, w * 0.62, (low + y2 - h) / 2 - 0.05, -0.03), at(a, w * 0.62, (low + y2 - h) / 2 + 0.05, -0.03), own, 1, 0.01); spots.push({ a, x: w, y0: low, y1: top });
    });
    const geo = mesh.geometry; geo.dispose(); const f = mesh.geometry = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); f.setAttribute('aHow', new THREE.Float32BufferAttribute(how, 4)); f.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3)); f.setIndex(ix); line.done();
  }
  return { group, get rooms() { return rooms; }, get doors() { return doors; },
    put(list, ways, color) { rooms = list; doors = ways; build(color); paint(); }, repaint: paint, set hot(k) { mat.uniforms.hot.value = k; }, set show(v) { mat.uniforms.show.value = v; line.power = v; mat.depthWrite = v > 0.99; },
    /** What the ray { o, d } of the world meets, and how far away. */
    hit(ray) { inv.copy(group.matrixWorld).invert(); o.fromArray(ray.o).applyMatrix4(inv); d.fromArray(ray.d).transformDirection(inv); best.k = -1; best.t = 99; for (let k = 0; k < spots.length; k++) { const s = spots[k], sn = Math.sin(s.a), cs = Math.cos(s.a), dn = d.x * sn - d.z * cs; if (dn < 0.05) continue; const t = (R - (o.x * sn - o.z * cs)) / dn; if (t < 0.05 || t > best.t) continue; const x = (o.x + d.x * t) * cs + (o.z + d.z * t) * sn, y = o.y + d.y * t; if (Math.abs(x) <= s.x && y >= s.y0 && y <= s.y1) { best.k = k; best.t = t; } } return best; },
    /** The middle of a room or a door in the world. */
    middle(k, out) { const s = spots[k]; return s ? group.localToWorld(out.set(...at(s.a, 0, (s.y0 + s.y1) / 2, 0))) : null; }, get high() { return TOP[0] + ROW / 2 + 0.05; },
    dispose() { group.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); map.dispose(); line.dispose(); } };
}
