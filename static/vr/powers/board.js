// Evidence board: nodes hang on a board of cork as cards. A solid string says that two of them are linked on the canvas, a dashed one is
// the wearer's guess. Each card is proven, open or ruled out, and only the wearer says which. The board stays in this browser, so it is
// there again when it is opened the next time.
import { bareFist, short, strips } from './_fx.js';
import { isFinding, severity } from './_facts.js';
import { nearOf } from './_ways.js';
import { createSettle, createSheet, createStage, cut, cutMiddle, factsOf, holdsOthers, meet, putAway } from './_scenery.js';
import { climbFrom, towerOf } from './tower.js';

export const MOST = 12, STATES = ['open', 'proven', 'out'], WORDS = { open: 'Open', proven: 'Proven', out: 'Ruled out' }, STORE = 'gx:vr:board';
const WIDE = 1.62, HIGH = 1.08, CW = 0.47, CH = 0.177, FAR = 1.5, COLS = [-0.525, 0, 0.525], ROWS = [0.41, 0.18, -0.05, -0.28], ORDER = [3, 4, 5, 6, 7, 8, 0, 1, 2, 9, 10, 11], PIECES = 12; // metres. The middle rows fill first
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, same = (g, a, b) => g[0] === a && g[1] === b || g[0] === b && g[1] === a, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let kept = null; // the board of this session, also when the browser keeps nothing

// ---------- pure ----------------------------------------------------------------------------
/** The node that is linked to the most of these: { i, links }, or null. An account is linked to everything and says nothing. */
export function suggest(G, on) {
  const near = nearOf(G), has = new Set(on), ties = new Map(); for (const a of has) for (const t of new Set(near[a].map(x => x.to))) if (!has.has(t) && G.nodes[t].kind !== 'hub' && !G.grey?.[t]) ties.set(t, (ties.get(t) || 0) + 1);
  let best = null, least = 1e9; for (const [i, links] of ties) { if (holdsOthers(factsOf(G, G.nodes[i]))) continue; const d = near[i].length; if (!best || links > best.links || links === best.links && (d < least || d === least && i < best.i)) { best = { i, links }; least = d; } } return best;
}
/** What hangs there first: { ids: indexes, why }. The selection, else the worst finding and what it is about, else the shortest way from what is open to what would hurt. */
export function firstCards(G, sel = [], most = 6) {
  const near = nearOf(G), shown = i => i !== undefined && i >= 0 && !G.hidden[i] && !G.grey?.[i] && G.nodes[i].kind !== 'hub', around = i => [i, ...[...new Set(near[i].map(t => t.to))].filter(t => shown(t) && !holdsOthers(factsOf(G, G.nodes[t]))).sort((a, b) => near[a].length - near[b].length || a - b)].slice(0, most);
  const own = sel.filter(shown); if (own.length === 1) return { ids: around(own[0]), why: 'What you selected, and what it touches' }; if (own.length) return { ids: own.slice(0, MOST), why: own.length > MOST ? `The first ${MOST} of your selection` : 'Your selection' };
  let worst = -1, high = -1; G.nodes.forEach((n, i) => { const f = factsOf(G, n); if (!shown(i) || !isFinding(f) || !near[i].length) return; const s = severity(f) ?? 0.5; if (s > high) { high = s; worst = i; } }); if (worst >= 0) return { ids: around(worst), why: 'The worst finding, and what it touches' };
  const T = towerOf(G), ways = T.climbs.map(i => climbFrom(T, i)).filter(w => w.length <= most), way = ways.find(w => w.length > 3) || ways.find(w => w.length > 2) || ways[0]; if (way) { const ids = [...way]; for (const i of way) for (const t of around(i)) if (ids.length < 5 && !ids.includes(t)) ids.push(t); return { ids, why: T.low ? 'A short way up to what would hurt' : 'A short way in, up to what would hurt' }; }
  let busy = -1; near.forEach((l, i) => { if (shown(i) && !holdsOthers(factsOf(G, G.nodes[i])) && (busy < 0 || l.length > near[busy].length)) busy = i; }); return { ids: busy < 0 ? [] : around(busy), why: 'The busiest node, and what it touches' };
}
/** Pairs of cards that are linked on the canvas. */
export function tiesOf(G, on) { const at = new Map(on.map((i, k) => [i, k])), seen = new Set(), out = []; G.curves.forEach((c, k) => { const a = at.get(c.a), b = at.get(c.b); if (a === undefined || b === undefined || a === b || G.curveHidden?.[k]) return; const key = Math.min(a, b) * 64 + Math.max(a, b); if (!seen.has(key)) { seen.add(key); out.push([Math.min(a, b), Math.max(a, b)]); } }); return out; }
/** What is written down, and what of it is good when it is read. */
export const pack = (source, cards, guesses) => JSON.stringify({ v: 1, source, cards: cards.map(c => ({ id: c.id, state: c.state, x: +c.x.toFixed(3), y: +c.y.toFixed(3) })), guesses });
export function unpack(text, source) { try { const o = typeof text === 'string' ? JSON.parse(text) : null; if (o?.v !== 1 || o.source !== source || !Array.isArray(o.cards)) return null; const cards = o.cards.filter(c => c && typeof c.id === 'string' && STATES.includes(c.state) && Number.isFinite(c.x) && Number.isFinite(c.y)).slice(0, MOST), ids = new Set(cards.map(c => c.id)); return { cards, guesses: (Array.isArray(o.guesses) ? o.guesses : []).filter(g => Array.isArray(g) && ids.has(g[0]) && ids.has(g[1]) && g[0] !== g[1]) }; } catch { return null; } }
/** The first free place on the board, [x, y], or null when it is full. */
export function freeSpot(cards) { for (const k of ORDER) { const x = COLS[k % 3] + (k * 7 % 5 - 2) * 0.012, y = ROWS[Math.floor(k / 3)] + (k * 5 % 3 - 1) * 0.014; if (!cards.some(c => Math.abs(c.x - x) < CW * 0.8 && Math.abs(c.y - y) < CH * 0.95)) return [x, y]; } return null; }

const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export default {
  name: 'board', label: 'Evidence board', icon: 'SkillBoard', line: 'What is proven, open or ruled out?', rooms: ['graph'],
  how: { controller: 'Pull the trigger at a card to judge it, or at a node to pin it. Drag from a red pin to another one for a guess.', hand: 'Pinch a card to judge it, or a node to pin it. Drag from a red pin to another one for a guess.', mouse: 'Click a card to judge it, or a node to pin it. Drag from a red pin to another one for a guess.' },
  needs: kit => (kit.S.G.nodes.some((n, i) => !kit.S.G.hidden[i] && n.kind !== 'hub') ? null : 'There are no nodes on your canvas yet'),
  start(kit) {
    const { THREE, S, graph } = kit, V = () => new THREE.Vector3(), v = V(), w = V(), n = V(), still = () => !!kit.prefs.reduceMotion, light = kit.theme === 'light', INK = light ? { card: '#ffffff', text: '#2c2c2c', soft: '#676767', open: '#b86e00', proven: '#0f857f', out: '#83878d', cork: '#d9bd92', dot: '#a9854f', frame: '#8d6a3c', board: '#4a3a22' } : { card: '#171c22', text: '#f2f2f2', soft: '#a9adb6', open: '#ffb454', proven: '#2dd4bf', out: '#8b929c', cork: '#33281b', dot: '#5c4730', frame: '#80674b', board: '#d6c3a5' }, RED = hex(light ? '#d23c30' : '#ff6b5e'), SIGN = { open: '?', proven: '✓', out: '×' };
    let G = S.G, cards = [], guesses = [], ties = [], away = [], P = null, clock = 0, dirty = true, why = '', arm = null, over = null, touched = false; const holds = new Map(), pressedAt = new Map(), steps = [], group = new THREE.Group(), settle = createSettle(kit); // holds: what each source drags: { what: 'card' | 'string' | 'node', card, id, at }. arm: a pin that waits for the second one
    const source = () => S.source?.id || '', index = id => G.index.get(id) ?? G.index.get(G.groupOf?.get(id)), name = id => kit.nameOf(id) || G.nodes[index(id)]?.category || 'this node', on = c => index(c.id) !== undefined && !G.hidden[index(c.id)];
    kit.rig.add(group); const board = createSheet(kit, group, 1240, Math.round(1240 * HIGH / WIDE), 5), strings = strips(THREE, group, 900, kit.head.pos, 6), marks = strips(THREE, group, 40, kit.head.pos, 9); board.mesh.scale.setScalar(HIGH); board.mesh.material.depthTest = true;
    board.draw((g, W, H, font) => { g.beginPath(); g.roundRect(8, 8, W - 16, H - 16, 26); g.fillStyle = INK.cork; g.globalAlpha = 0.96; g.fill(); g.globalAlpha = 0.35; g.fillStyle = INK.dot; for (let k = 0; k < 1500; k++) { const a = Math.sin(k * 12.9898) * 43758.5453, b = Math.sin(k * 78.233) * 12543.123; g.beginPath(); g.arc(20 + (a - Math.floor(a)) * (W - 40), 20 + (b - Math.floor(b)) * (H - 40), 1 + k % 3, 0, 7); g.fill(); } g.globalAlpha = 1; g.beginPath(); g.roundRect(10, 10, W - 20, H - 20, 26); g.lineWidth = 14; g.strokeStyle = INK.frame; g.stroke();
      const y = H - 42; let x = 46; g.font = font(32, 600); for (const s of ['proven', 'open', 'out']) { g.fillStyle = INK[s]; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.fillStyle = light ? '#fff' : '#14171b'; g.textAlign = 'center'; g.fillText(SIGN[s], x, y + 1); g.textAlign = 'left'; g.fillStyle = INK.board; g.fillText(WORDS[s], x + 26, y); x += 62 + g.measureText(WORDS[s]).width; }
      const red = light ? '#d23c30' : '#ff6b5e'; x = W - 700; for (const [t, dash] of [['Linked on the canvas', []], ['Your guess', [14, 10]]]) { g.strokeStyle = dash.length ? INK.open : red; g.lineWidth = 6; g.setLineDash(dash); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 58, y); g.stroke(); g.setLineDash([]); g.fillStyle = INK.board; g.fillText(t, x + 70, y); x += 100 + g.measureText(t).width; } });

    function build() {
      const st = createStage(kit), R = st.room, x = Math.min(0.26, R.r - WIDE / 2 / FAR + 0.02), y = clamp((R.b + R.t) / 2 + 0.02, R.b + HIGH / 2 / FAR + 0.09, R.t - HIGH / 2 / FAR - 0.01); st.world(x, y, FAR, v); kit.rig.worldToLocal(group.position.copy(v)); group.updateWorldMatrix(true, false); group.lookAt(w.copy(st.head).addScaledVector(st.r, x * FAR * 0.35).setY((v.y + st.head.y) / 2)); group.updateWorldMatrix(true, false);
      const l = x - WIDE / 2 / FAR, wide = l - R.l, mid = l - Math.min(0.34, wide / 2) - 0.03; P = S.rest.slice(); const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; graph.updateWorldMatrix(true, false); for (let i = 0; i < G.nodes.length; i++) if (!G.hidden[i]) for (let q = 0; q < 3; q++) { a[q] = Math.min(a[q], S.rest[i * 3 + q]); b[q] = Math.max(b[q], S.rest[i * 3 + q]); } // the graph makes room at the left
      const D = 2.9, size = kit.pose.to?.scale ?? kit.pose.scale, k = clamp(Math.min(0.72 * D / Math.max(0.1, (b[0] - a[0]) * size), 0.8 * D / Math.max(0.1, (b[1] - a[1]) * size)), 0.3, 1); st.graph(mid, y, D, w); for (let i = 0; i < G.nodes.length; i++) for (let q = 0; q < 3; q++) P[i * 3 + q] = (S.rest[i * 3 + q] - (a[q] + b[q]) / 2) * k + w.getComponent(q); settle.set(); dirty = true;
    }
    function paper(c) {
      c.sheet.draw((g, W, H, font) => { const col = INK[c.state], off = c.state === 'out', node = G.nodes[index(c.id)], tint = kit.style.cat?.(node?.category)?.color || '#7f7f7f'; g.globalAlpha = off ? 0.7 : 1; g.beginPath(); g.roundRect(5, 27, W - 10, H - 32, 20); g.fillStyle = INK.card; g.fill(); g.lineWidth = 6; g.strokeStyle = col; g.stroke(); g.beginPath(); g.arc(56, 96, 32, 0, 7); g.fillStyle = tint; g.fill(); g.lineWidth = 4; g.strokeStyle = '#f3ead7'; g.stroke();
        g.fillStyle = INK.text; g.font = font(54, 650); g.fillText(cutMiddle(g, name(c.id), W - 130), 106, 78); if (off) { g.fillStyle = INK.soft; g.fillRect(106, 78, Math.min(W - 130, g.measureText(cutMiddle(g, name(c.id), W - 130)).width), 4); } g.fillStyle = INK.soft; g.font = font(34); g.fillText(cut(g, node ? node.category || '' : 'Not on this canvas', W - 130), 106, 129); g.fillStyle = col; g.beginPath(); g.arc(122, 176, 18, 0, 7); g.fill(); g.fillStyle = light ? '#fff' : '#14171b'; g.font = font(28, 700); g.textAlign = 'center'; g.fillText(SIGN[c.state], 122, 178); g.textAlign = 'left'; g.fillStyle = col; g.font = font(40, 650); g.fillText(WORDS[c.state], 152, 178);
        g.globalAlpha = 1; g.beginPath(); g.arc(W / 2, 25, 17, 0, 7); g.fillStyle = light ? '#d23c30' : '#ff6b5e'; g.fill(); g.beginPath(); g.arc(W / 2 - 5, 19, 5, 0, 7); g.fillStyle = '#ffd6cf'; g.fill(); });
    }
    function hang(id, x, y, state = 'open', from = null, wait = 0) {
      const sheet = createSheet(kit, group, 600, 226, 7), c = { id, x, y, state, sheet, wait, at: from ? group.worldToLocal(from.clone()) : new THREE.Vector3(x, y, 0.02), tilt: (Math.sin(x * 37 + y * 91) * 0.028) }; sheet.mesh.material.depthTest = true; if (still()) c.at.set(x, y, 0.02); cards.push(c); paper(c); return c;
    }
    const nodeAt = id => { const i = index(id); return i === undefined ? null : graph.localToWorld(new THREE.Vector3().fromArray(S.pos, i * 3)); };
    function relate() { G = S.G; const live = cards.filter(on); ties = tiesOf(G, live.map(c => index(c.id))).map(([a, b]) => [live[a], live[b]]); dirty = true; kit.repaint(); kit.touch(); }
    function save() { touched = true; kept = pack(source(), [...cards, ...away], guesses); try { localStorage.setItem(STORE, kept); } catch { /* the browser keeps nothing: it lasts for this session */ } }
    const shot = () => ({ cards: cards.map(c => ({ id: c.id, x: c.x, y: c.y, state: c.state })), guesses: guesses.map(g => [...g]) }), before = () => { steps.push(shot()); if (steps.length > 40) steps.shift(); };
    function restore(o) { const old = new Map(cards.map(c => [c.id, c])); cards = []; for (const c of o.cards) { const h = old.get(c.id); if (h) { old.delete(c.id); const fresh = h.state !== c.state; Object.assign(h, { x: c.x, y: c.y, state: c.state }); cards.push(h); if (fresh) paper(h); } else hang(c.id, c.x, c.y, c.state, nodeAt(c.id)); } old.forEach(c => c.sheet.dispose()); guesses = o.guesses; arm = null; relate(); }

    // ---------- what one does with it
    function pin(id, src, p = null, from = null) {
      const i = index(id); if (i === undefined || G.nodes[i].kind === 'hub') return kit.refuse('Those nodes are not on your canvas', { src }); id = G.nodes[i].id; if (cards.some(c => c.id === id)) return kit.refuse(`${short(name(id), 30)} hangs there already`, { src }); const spot = p && cards.length < MOST ? p : freeSpot(cards); if (!spot || cards.length >= MOST) return kit.refuse(`The board is full: ${MOST} cards`, { src });
      before(); const c = hang(id, clamp(spot[0], -WIDE / 2 + CW / 2 + 0.02, WIDE / 2 - CW / 2 - 0.02), clamp(spot[1], -HIGH / 2 + CH / 2 + 0.09, HIGH / 2 - CH / 2 - 0.02), 'open', from || nodeAt(id)); kit.cue('catch', { src }); save(); relate(); return c;
    }
    function judge(c, src) { before(); c.state = STATES[(STATES.indexOf(c.state) + 1) % 3]; paper(c); kit.cue(c.state === 'proven' ? 'arrive' : 'notch', { src }); save(); relate(); }
    function unpin(c, src) { before(); cards.splice(cards.indexOf(c), 1); guesses = guesses.filter(g => !g.includes(c.id)); c.sheet.dispose(); kit.cue('remove', { src }); save(); relate(); kit.say({ text: `${short(name(c.id), 30)} is off the board`, ms: 4000 }); }
    function guess(a, b, src) {
      if (!a || !b || a === b) return; if (ties.some(t => t.includes(a) && t.includes(b))) { kit.say({ text: 'They are linked already, that is no guess', ms: 4000 }); return; } before(); const k = guesses.findIndex(g => same(g, a.id, b.id)); if (k >= 0) guesses.splice(k, 1); else guesses.push([a.id, b.id]); kit.cue(k >= 0 ? 'cut' : 'strand', { src }); save(); relate();
    }
    function more() { const left = nextBest(); if (!left) return kit.say({ text: 'Nothing else on your canvas is linked to these', ms: 5000 }); const id = G.nodes[left.i].id; if (pin(id)) kit.say({ text: `${short(name(id), 30)}: linked to ${left.links} of these cards`, ms: 5000 }); }
    /** Without those that were ruled out: they hang there already. */
    function nextBest() { const live = cards.filter(on), g = { ...G, grey: Uint8Array.from(G.nodes, (_, i) => (G.grey?.[i] || live.some(c => c.state === 'out' && index(c.id) === i) ? 1 : 0)) }; return suggest(g, live.filter(c => c.state !== 'out').map(c => index(c.id))); }
    function keep() { save(); const ids = cards.filter(on).map(c => G.nodes[index(c.id)].id); kit.stop('close'); kit.app.setSel({ nodes: new Set(ids), edges: new Set(), last: null }, 'replace'); kit.cue('select'); kit.say({ text: `The board is kept, and its ${plural(ids.length, 'node')} selected. Open it again to go on`, ms: 7000 }); }
    function clear() { before(); cards.forEach(c => c.sheet.dispose()); cards = []; guesses = []; away = []; arm = null; kept = null; try { localStorage.removeItem(STORE); } catch { /* nothing was kept */ } kit.cue('clear'); why = ''; relate(); }

    // ---------- hands
    /** Where the ray of a source meets the board, in its own metres, or null. */
    function place(s) { if (!s?.ray || s.kind !== 'mouse' && !s.tracked) return null; const m = meet(s.ray.o, s.ray.d, group.getWorldPosition(w), n.set(0, 0, 1).transformDirection(group.matrixWorld)); if (!m) return null; group.worldToLocal(v.fromArray(m)); return [v.x, v.y]; }
    const inside = (p, by = 0) => !!p && Math.abs(p[0]) < WIDE / 2 + by && Math.abs(p[1]) < HIGH / 2 + by, pinOf = p => { let best = null, least = 0.05; if (p) for (const c of cards) { const d = Math.hypot(c.x - p[0], c.y + CH / 2 - 0.018 - p[1]); if (d < least) { least = d; best = c; } } return best; }, cardOf = p => (p && [...cards].reverse().find(c => Math.abs(c.x - p[0]) < CW / 2 + 0.006 && Math.abs(c.y - p[1]) < CH / 2 + 0.006)) || null;
    const aimed = i => { const s = kit.source(i.src), p = place(s); if (i.hit?.on === 'panel' || !inside(p)) return null; const a = { p, pin: pinOf(p), card: cardOf(p) }; return !a.pin && !a.card && nodeId(i) != null ? null : a; }, nodeId = i => (['node', 'badge'].includes(i.hit?.on) ? i.hit.id : null); // a ray to a node beside the board may cross its empty edge on the way
    function drop(h, src, ok) {
      dirty = true; const s = kit.source(src), p = place(s) || h.at; if (h.what === 'string') { if (ok) guess(h.card, pinOf(p) || cardOf(p), src); } else if (h.what === 'card') { if (ok && !inside(p, 0.02)) { unpin(h.card, src); return; } if (ok && s?.kind === 'hand' && Math.hypot(h.card.x - h.x0, h.card.y - h.y0) < 0.07) { h.card.x = h.x0; h.card.y = h.y0; judge(h.card, src); return; } /* a bare hand moves while it pinches: that is still a press */ if (ok) { const [x, y] = [h.card.x, h.card.y]; h.card.x = h.x0; h.card.y = h.y0; before(); h.card.x = clamp(x, -WIDE / 2 + CW / 2 + 0.02, WIDE / 2 - CW / 2 - 0.02); h.card.y = clamp(y, -HIGH / 2 + CH / 2 + 0.09, HIGH / 2 - CH / 2 - 0.02); kit.cue('drop', { src }); save(); } else { h.card.x = h.x0; h.card.y = h.y0; } }
      else if (h.what === 'node') { const from = h.ghost ? group.localToWorld(h.ghost.at.clone()) : null; h.ghost?.sheet.dispose(); if (ok) pin(h.id, src, inside(p) && !cardOf(p) ? p : null, from); }
    }
    {
      const old = unpack(kept, source()) || unpack((() => { try { return localStorage.getItem(STORE); } catch { return null; } })(), source()), here = old?.cards.filter(c => index(c.id) !== undefined && !G.hidden[index(c.id)]) || [], sel = [...S.sel.nodes].map(id => index(id)).filter(i => i !== undefined); build();
      if (here.length) { away = old.cards.filter(c => !here.includes(c)); here.forEach((c, k) => hang(c.id, c.x, c.y, c.state, nodeAt(c.id), k * 0.05)); guesses = old.guesses; why = 'As you left it'; for (const i of sel) if (!cards.some(c => index(c.id) === i) && cards.length < MOST && G.nodes[i].kind !== 'hub' && !G.hidden[i]) { const p = freeSpot(cards); if (p) hang(G.nodes[i].id, p[0], p[1], 'open', nodeAt(G.nodes[i].id), 0.4); } }
      else { const first = firstCards(G, sel); why = first.why; first.ids.forEach((i, k) => { const p = freeSpot(cards); if (p) hang(G.nodes[i].id, p[0], p[1], 'open', nodeAt(G.nodes[i].id), 0.35 + k * 0.16); }); } relate(); kit.view.labelBudget(0);
    } const bring = putAway(kit);

    const a3 = [0, 0, 0], b3 = [0, 0, 0], sag = (ax, ay, bx, by, u, to) => { const d = Math.hypot(bx - ax, by - ay); to[0] = ax + (bx - ax) * u; to[1] = ay + (by - ay) * u - Math.sin(u * Math.PI) * Math.min(0.07, 0.02 + d * 0.06); to[2] = 0.006; return to; };
    function thread(ax, ay, bx, by, dashed, k, color = RED) { const m = dashed ? 14 : PIECES; for (let i = 0; i < m; i++) strings.add(sag(ax, ay, bx, by, i / m, a3), sag(ax, ay, bx, by, (i + (dashed ? 0.55 : 1)) / m, b3), color, dashed ? 0.0028 : 0.0038, k); }
    const top = c => c.at.y + CH / 2 - 0.018, faded = (a, b) => (a.state === 'out' || b.state === 'out' ? 0.22 : 0.95);

    return {
      get rate() { return still() ? 400 : 5; }, positions: () => P, hide: [], uses: id => holds.has(id),
      changed() { G = S.G; if (!G.nodes.some((_, i) => !G.hidden[i])) return false; build(); cards.forEach(paper); relate(); return true; },
      undo() { const o = steps.pop(); if (!o) return false; restore(o); save(); kit.cue('undo'); return true; },
      intent(i) {
        if (i.type === 'press') { pressedAt.set(i.src, aimed(i)); return false; }
        if (i.type === 'drag') {
          if (i.phase === 'start') {
            const s = kit.source(i.src); if (i.kind === 'hand' && s && bareFist(kit, s)) return false; if (i.verb === 'carry' || i.verb === 'both' || i.hit?.on === 'panel') return false; const a = pressedAt.has(i.src) ? pressedAt.get(i.src) : aimed(i), id = nodeId(i); /* where it was pressed counts: the ray has moved on */ if (a) { if (a.pin) holds.set(i.src, { what: 'string', card: a.pin, drag: i.id, at: a.p }); else if (a.card) holds.set(i.src, { what: 'card', card: a.card, drag: i.id, at: a.p, dx: a.card.x - a.p[0], dy: a.card.y - a.p[1], x0: a.card.x, y0: a.card.y }); else holds.set(i.src, { what: 'none', drag: i.id }); pressedAt.delete(i.src); arm = null; kit.cue('grab', i); return true; }
            if (!id) return false; const from = nodeAt(id); if (!from) return true; holds.set(i.src, { what: 'node', id, drag: i.id, at: null, from }); kit.cue('grab', i); return true;
          }
          const h = holds.get(i.src); if (!h || h.drag !== i.id) return false; if (i.phase !== 'move') { holds.delete(i.src); drop(h, i.src, i.phase === 'end'); } return true;
        }
        if (i.type !== 'tap') return false; const s = kit.source(i.src); if (i.kind === 'hand' && s && bareFist(kit, s)) return true; const a = aimed(i) || pressedAt.get(i.src); pressedAt.delete(i.src);
        if (a) { i.own = true; if (arm && (a.pin || a.card)) { const b = a.pin || a.card, f = arm; arm = null; dirty = true; if (b !== f) guess(f, b, i.src); kit.touch(); } else if (a.pin) { arm = a.pin; dirty = true; kit.cue('notch', i); kit.touch(); } else if (a.card) judge(a.card, i.src); return true; } if (arm) { arm = null; dirty = true; kit.touch(); }
        const id = nodeId(i); if (id != null) { pin(id, i.src); return true; } return false;
      },
      frame(dt) {
        clock += dt; graph.updateWorldMatrix(true, false); if (clock < 2.5 && settle.moved()) build(); marks.begin(); let hot = null;
        for (const s of kit.sources()) { const h = holds.get(s.id), p = place(s); if (h?.what === 'card' && p) { h.at = p; h.card.x = p[0] + h.dx; h.card.y = p[1] + h.dy; } else if (h?.what === 'string' && p) { h.at = p; dirty = true; } else if (h?.what === 'node') { const g = h.ghost ||= ghostOf(h); if (p) { h.at = p; const near = inside(p, 0.2) ? 1 : 0; if (near) v.set(p[0], p[1], 0.05); else group.worldToLocal(v.fromArray(s.ray.d).multiplyScalar(1.45).add(w.fromArray(s.ray.o))); g.at.lerp(v, still() ? 1 : 1 - Math.exp(-dt * 16)); g.sheet.mesh.position.copy(g.at); g.sheet.mesh.scale.setScalar(CH * 1.05); } }
          if (!h && s.hit?.on !== 'panel' && inside(p) && s.kind !== 'mouse') marks.add([p[0], p[1], 0.03], [p[0], p[1], 0.03], hex(INK.proven), 0.006, 0.9); if (!h && s.hit?.on !== 'panel' && inside(p)) { const q = pinOf(p), c = cardOf(p); if (q) { a3[0] = q.at.x; a3[1] = top(q); a3[2] = 0.03; marks.add(a3, a3, [1, 0.85, 0.8], 0.014, 1); } hot ||= q || c; } }
        if (hot !== over) { over = hot; kit.repaint(); } if (over && !cards.includes(over)) over = null;
        let moving = false; for (const c of cards) { const m = c.sheet.mesh, drag = [...holds.values()].some(h => h.card === c && h.what === 'card'); v.set(c.x, c.y, drag ? 0.06 : 0.02); if (clock > c.wait && c.at.distanceToSquared(v) > 1e-7) { c.at.lerp(v, still() ? 1 : 1 - Math.exp(-dt * (drag ? 22 : 7))); moving = true; } m.visible = clock > c.wait; m.position.copy(c.at); m.rotation.z = drag ? 0 : c.tilt; m.scale.setScalar(CH * (drag || c === over ? 1.05 : 1)); }
        if (over) { const at = nodeAt(over.id); if (at) { group.worldToLocal(at); marks.add([over.at.x - CW / 2, over.at.y, 0.02], at.toArray(), hex(INK.proven), 0.0022, 0.8); } } if (arm) { a3[0] = arm.at.x; a3[1] = top(arm); a3[2] = 0.03; marks.add(a3, a3, [1, 0.9, 0.85], 0.018, 0.7 + 0.3 * Math.sin(clock * 6)); } marks.end();
        if (!moving && !dirty) return; dirty = false; strings.begin(); const by = id => cards.find(c => c.id === id), ok = c => c && clock > c.wait && Math.abs(c.at.z) < 0.12; for (const [a, b] of ties) if (ok(a) && ok(b)) thread(a.at.x, top(a), b.at.x, top(b), false, faded(a, b)); for (const g of guesses) { const a = by(g[0]), b = by(g[1]); if (ok(a) && ok(b)) thread(a.at.x, top(a), b.at.x, top(b), true, faded(a, b), hex(INK.open)); } for (const h of holds.values()) if (h.what === 'string' && h.at) thread(h.card.at.x, top(h.card), h.at[0], h.at[1], true, 1, hex(INK.open)); strings.end(); if (cards.some(c => clock <= c.wait)) dirty = true;
      },
      paint(shown) {
        if (G !== S.G) return; const here = new Uint8Array(G.nodes.length), one = new Uint8Array(G.nodes.length); for (const c of cards) if (on(c) && c.state !== 'out') here[index(c.id)] = 1; if (over && on(over)) one[index(over.id)] = 1; shown.halo = here; shown.selNodes = one; shown.dim = Uint8Array.from(here, (x, i) => (cards.length && !x && !one[i] ? 1 : 0)); shown.selCurves = shown.pathCurves = shown.path = null; shown.haloCurves = Uint8Array.from(G.curves, c => (here[c.a] && here[c.b] ? 1 : 0)); shown.dimCurves = Uint8Array.from(shown.haloCurves, x => 1 - x);
      },
      bar() {
        const k = s => cards.filter(c => c.state === s).length, keys = [{ id: 'suggest', label: 'Suggest', icon: 'AutoFix', tip: 'Pin the node that is linked to the most of these cards', off: !cards.length ? 'Pin a node first' : cards.length >= MOST ? 'The board is full' : null, do: more }, { id: 'keep', label: 'Keep', icon: 'ContentSave', tip: 'Select the pinned nodes. The board is there when you open it again', off: cards.length ? null : 'Pin a node first', do: keep }, { id: 'clear', label: 'Clear', icon: 'TrashCanOutline', tip: 'Take all cards off. Undo brings them back', off: cards.length ? null : 'It is empty', do: clear }];
        if (arm) return { text: 'Now the second pin', sub: `A guess from ${short(name(arm.id), 28)}`, keys }; if (!cards.length) return { text: 'An empty board', sub: 'Press a node on your canvas to pin it', keys };
        const parts = [[k('proven'), 'proven'], [k('open'), 'open'], [k('out'), 'ruled out']].filter(p => p[0]).map(p => p.join(' ')).join(', '); return { text: k('open') === cards.length ? `${plural(cards.length, 'card')}, all open` : parts, sub: !touched && why ? why : `${plural(ties.length, 'link')} on your canvas, ${guesses.length === 1 ? '1 guess' : `${guesses.length} guesses`}`, keys };
      },
      state: () => ({ cards: cards.map(c => ({ id: c.id, i: index(c.id) ?? -1, state: c.state, x: c.x, y: c.y, at: c.at.toArray() })), guesses, ties: ties.map(([a, b]) => [a.id, b.id]), arm: arm?.id || null, away: away.length, clock, still: cards.every(c => Math.hypot(c.at.x - c.x, c.at.y - c.y) < 0.004) }),
      /** A place on the board, for the tests. */ at: (x, y) => group.localToWorld(new THREE.Vector3(x, y, 0)).toArray(), pinAt: id => { const c = cards.find(q => q.id === id); return group.localToWorld(new THREE.Vector3(c.x, c.y + CH / 2 - 0.018, 0)).toArray(); },
      stop() { bring(); kit.view.labelBudget(kit.captions()); cards.forEach(c => c.sheet.dispose()); holds.forEach(h => h.ghost?.sheet.dispose()); board.dispose(); for (const m of [strings.mesh, marks.mesh]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } group.removeFromParent(); },
    };
    function ghostOf(h) { const c = hang(h.id, 0, 0, 'open', h.from); cards.pop(); return c; }
  },
};
