// The picture of the VR explorer: nodes, links, labels and the place they stand in.
// Positions live in one small float texture. Nodes, links and labels read it in their vertex shaders, so moving the
// graph or dragging a node uploads one texel per node and rebuilds nothing. Looks and states lie in tables beside it.
// Selection is a halo, Focus a dim and a filter a grey: three states of a node that can show together.
// Icons, letters and digits share one distance-field atlas, so they stay sharp at any distance.
// Colors are handled as plain sRGB from end to end, like the canvas of the 2D page.
import { bend as bendWall } from './schema.js';
import * as THREE from 'three';
import { near } from './sim.js';
import { drawIcon as inkIcon } from './ink.js';

const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
const DEG = Math.PI / 180, R95 = 0.85;
const rgb = hex => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const luma = c => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
const CREAM = rgb('#f3ead7'), CORAL = rgb('#e07a5f'), WHITE = [1, 1, 1];
const THEMES = {
  dark: { dark: 1, bg: '#262a31', zenith: '#121418', floor: '#17191d', grid: '#4d535e', accent: '#2dd4bf', card: '#2a2d34', text: '#f0f0f0', muted: '#a9adb6', link: '#9299a5', bright: '#dfe2e6', line: '#4a4f59', coral: '#ee8a6e', halo: '#8bd9ce', greyNode: '#4a4d55', greyLink: '#3f434c', fog: 0.5 },
  light: { dark: 0, bg: '#f1f1ef', zenith: '#e3e7e9', floor: '#e6e6e3', grid: '#bcbfc1', accent: '#148f8a', card: '#ffffff', text: '#303030', muted: '#6b6b6b', link: '#8d9196', bright: '#53575c', line: '#d4d4d4', coral: '#d9674a', halo: '#7cc3bd', greyNode: '#d2d2d2', greyLink: '#dcdcdc', fog: 0.45 },
};
// Categories the style sheet gives no icon. First match wins; every name is in icons.js.
const GUESS = [
  [/github.*(org)|^github$/i, 'Github'], [/branch/i, 'SourceBranch'], [/repositor(y|ies)$|^repo/i, 'SourceRepository'], [/dependenc|package|library|manifest/i, 'CodeBracesBox'], [/workflow|action|pipeline|build/i, 'PlayOutline'],
  [/cve|vulnerab|finding|threat|risk|alert/i, 'AlertCircleOutline'], [/layer/i, 'PlusBoxMultipleOutline'], [/image|snapshot|ami$/i, 'ImageOutline'], [/reservation/i, 'BriefcaseOutline'], [/volume|disk|ebs|storage/i, 'DatabaseOutline'],
  [/interface|eni$|nic$/i, 'Ethernet'], [/security_?group|firewall|nacl|accesscontrol|shield|guard|inspector|waf/i, 'ShieldOutline'], [/permission|rule/i, 'Wall'], [/subnet/i, 'IpNetworkOutline'], [/vpc|network|peering|route|gateway|endpoint/i, 'Lan'],
  [/(^|_)ip|ip(address|range|v4|v6)?$|elasticip/i, 'IpOutline'], [/dns|domain|zone|website|url/i, 'Web'], [/certificate|acm|scope|consent/i, 'FileDocumentOutline'], [/secret|password|vault|mfa|factor/i, 'LockOutline'], [/key|token|credential/i, 'Key'],
  [/statement/i, 'FormatListBulleted'], [/polic|document/i, 'FileDocumentOutline'], [/role|profile/i, 'BadgeAccountHorizontalOutline'], [/principal|serviceaccount|identityprovider|saml|oidc/i, 'ShieldKeyOutline'],
  [/team|group/i, 'AccountGroup'], [/user|person|human|member|identity|contact/i, 'Account'], [/organi[sz]ation|tenant|company|realm/i, 'Domain'], [/account|subscription/i, 'CardAccountDetailsOutline'], [/project|folder/i, 'FolderOutline'],
  [/kube|cluster|namespace|eks|gke|ecs/i, 'HexagonMultipleOutline'], [/container|pod|docker|registry/i, 'Cube'], [/lambda|function/i, 'Lambda'], [/loadbalancer|listener|targetgroup|balanc/i, 'ScaleBalance'], [/bucket|s3/i, 'BucketOutline'],
  [/database|rds|dynamo|table|sql|redshift|cache|elasticsearch/i, 'Database'], [/instance|server|machine|host|vm$|autoscal|launch/i, 'Server'], [/tag|label/i, 'TagOutline'], [/app|client|service/i, 'ApplicationOutline'],
  [/language|code|script/i, 'CodeTags'], [/region|location|country/i, 'MapOutline'], [/mail/i, 'EmailOutline'], [/phone|device/i, 'Phone'], [/patch|config|setting/i, 'Cog'], [/time|log|event|trail/i, 'ClockOutline'], [/information|metadata/i, 'FileOutline'], [/cloud|gcp|aws/i, 'CloudOutline'],
];
export function guessIcon(node, icons) {
  for (const s of [node.category, ...(node.labels || [])]) for (const [re, name] of GUESS) if (s && re.test(s) && icons?.[name]) return name;
  return null;
}

// ---------- distance-field atlas -------------------------------------------------------
const FS = 52, PAD = 8, ICON = 96, AW = 2048, AH = 1024;
class Atlas {
  constructor(icons) {
    this.icons = icons || {}; this.data = new Uint8Array(AW * AH);
    this.tex = new THREE.DataTexture(this.data, AW, AH, THREE.RedFormat, THREE.UnsignedByteType);
    Object.assign(this.tex, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, unpackAlignment: 1 });
    this.c = document.createElement('canvas'); this.c.width = this.c.height = 160; this.g = this.c.getContext('2d', { willReadFrequently: true }); this.reset();
  }
  reset() { this.data.fill(0); this.cells = new Map(); this.widths = new Map(); this.x = this.y = this.row = 0; this.tex.needsUpdate = true; this.epoch = (this.epoch || 0) + 1; }
  add(key, w, h, paint) {
    const old = this.cells.get(key); if (old) return old;
    if (this.x + w > AW) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h > AH) { return this.cells.get('g?') || null; }
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; paint(g);
    const src = g.getImageData(0, 0, w, h).data, out = distance(src, w, h);
    for (let r = 0; r < h; r++) this.data.set(out.subarray(r * w, r * w + w), (this.y + r) * AW + this.x);
    const cell = { uv: [this.x / AW, (this.y + h) / AH, (this.x + w) / AW, this.y / AH], w: w / FS, h: h / FS }; // v0 is the bottom edge
    this.x += w; this.row = Math.max(this.row, h); this.cells.set(key, cell); this.tex.needsUpdate = true; return cell;
  }
  glyph(ch) {
    this.g.font = `500 ${FS}px ${FONT}`; const w = Math.min(150, Math.ceil(this.g.measureText(ch).width) + PAD * 2 + 2), h = Math.ceil(FS * 1.24) + PAD * 2;
    return this.add('g' + ch, w, h, g => { g.font = `500 ${FS}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(ch, PAD + 1, PAD + FS * 0.96); });
  }
  icon(name) {
    const s = ICON + PAD * 2; return this.add('i' + name, s, s, g => { g.translate(PAD, PAD); g.scale(ICON / 24, ICON / 24); inkIcon(g, this.icons[name]); });
  }
  letter(ch) {
    const s = ICON + PAD * 2; return this.add('l' + ch, s, s, g => { g.font = `600 84px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(ch, s / 2, s / 2 + 30); });
  }
  // Pen positions in em. Prefix widths keep the kerning of the font.
  line(text) {
    let l = this.widths.get(text); if (l) return l; const g = this.g; g.font = `500 ${FS}px ${FONT}`; l = { chars: [], w: g.measureText(text).width / FS }; let pre = '';
    for (const ch of text) { pre += ch; if (ch.trim()) { const c = this.glyph(ch); if (c) l.chars.push([c, (g.measureText(pre).width - g.measureText(ch).width) / FS]); } }
    if (this.widths.size > 4000) this.widths.clear(); this.widths.set(text, l); return l;
  }
}
const INF = 1e12, F = new Float64Array(200), Z = new Float64Array(201), V = new Uint16Array(200);
function edt1(a, off, step, n) {
  V[0] = 0; Z[0] = -INF; Z[1] = INF; F[0] = a[off];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    F[q] = a[off + q * step]; do { const r = V[k]; s = (F[q] - F[r] + q * q - r * r) / (q - r) / 2; } while (s <= Z[k] && --k > -1);
    k++; V[k] = q; Z[k] = s; Z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) { while (Z[k + 1] < q) k++; const r = V[k]; a[off + q * step] = F[r] + (q - r) * (q - r); }
}
function distance(rgba, w, h) {
  const n = w * h, o = new Float64Array(n), i = new Float64Array(n), out = new Uint8Array(n);
  for (let p = 0; p < n; p++) { const a = rgba[p * 4 + 3] / 255, d = 0.5 - a; o[p] = a >= 1 ? 0 : a <= 0 ? INF : Math.max(0, d) ** 2; i[p] = a >= 1 ? INF : a <= 0 ? 0 : Math.max(0, -d) ** 2; }
  for (const g of [o, i]) { for (let x = 0; x < w; x++) edt1(g, x, w, h); for (let y = 0; y < h; y++) edt1(g, y * w, 1, w); }
  for (let p = 0; p < n; p++) out[p] = Math.max(0, Math.min(255, Math.round(255 * (0.5 - (Math.sqrt(o[p]) - Math.sqrt(i[p])) / (2 * PAD)))));
  return out;
}

// ---------- shaders ----------------------------------------------------------------------
// Everything about a node or a link lies in a texture, one row of texels per property. The meshes carry only the number of
// the node or link they draw, so a shape for near and one for far share the data, and changing between them costs nothing.
const FRONT = 0.6; // metres of the graph
const W = 1024;    // texels in a row
const COMMON = /* glsl */`
uniform highp sampler2D uPos, uNode, uState, uLink, uFx; uniform vec3 uHead, uFog, uGaze; uniform float uTime, uVeil, uFront, uRound; uniform vec3 uShelf;
vec4 nodeAt(float i) { int k = int(i + 0.5); return texelFetch(uPos, ivec2(k % ${W}, k / ${W}), 0); }
vec4 pick(highp sampler2D t, float i, int row) { int k = int(i + 0.5); return texelFetch(t, ivec2(k % ${W}, k / ${W} * 2 + row), 0); }
vec4 linkFx(float i) { int k = int(i + 0.5); return texelFetch(uFx, ivec2(k % ${W}, k / ${W}), 0); }
float fogAt(vec3 p) { return smoothstep(uFog.x, uFog.y, distance(p, uHead)) * uFog.z; }
float nearer(vec3 p, float s) { vec4 c = projectionMatrix * viewMatrix * vec4(p + normalize(uHead - p) * min(uFront * s, distance(p, uHead) * 0.5), 1.); return c.z / c.w; }
// Right and up of a card at p that faces the head and stays level with the horizon.
void facing(vec3 p, out vec3 r, out vec3 u, out vec3 f) {
  f = normalize(uHead - p); vec3 s = cross(vec3(0., 1., 0.), f); float l = length(s);
  r = l > 0.02 ? s / l : vec3(1., 0., 0.); u = cross(f, r);
}`;
// The line of one relationship, in the world. t runs from 0 at the middle of the source to 1 at the middle of the target.
// Parallel relationships fan out in the plane that faces the head, so none hides behind another. curve() in the page below
// computes the same line for the pointer.
const FAN = 0.045, FAN_MOST = 0.8, LOOP_IN = 0.55, LOOP_R = 0.72, LOOP_STEP = 0.34; // metres; share of the length; the rest in radii of the node
// In the data schema, which stands all the way round the wearer, a long link goes along the wall and a little behind it. A straight one
// would run across the room, and through the face when its ends lie opposite each other.
const ARC = Math.cos(14 * DEG), ARC_DEEP = 0.045, ARC_BOW = 0.17, ARC_MOST = 0.42, ARC_MID = 0.12; // from which angle on; how far behind, in shares of the radius; how far it bows out, in shares of its length and at most, in radians. Above ARC_MID it bows up and below it down, so the long ones leave the middle of the wall to the types and their names
const BUNDLE = 0.86, LIE = 0.018; // how much of the way to its cable a link goes; radians that one along a shelf rises
const PATH = /* glsl */`
vec3 gA, gB, gC, gX, gY, gP, gQ; vec2 gBow; float gR, gLen, gRa, gRb, gDeep; bool gLoop, gGone, gArc, gCable;
vec3 polar(vec3 p) { float r = length(p); return vec3(atan(p.x, -p.z), asin(clamp(p.y / r, -1., 1.)), r); }
vec3 along(float t) {
  if (gArc) { vec3 p = mix(gP, gQ, t); float m = 2. * t - 1., k = 1. - m * m, c; if (gCable) k = 1. - (1. - k) * (1. - k); p.xy += gBow * k; p.z += gDeep * k; c = cos(p.y); return (modelMatrix * vec4(vec3(sin(p.x) * c, sin(p.y), -cos(p.x) * c) * p.z, 1.)).xyz; }
  if (gLoop) { float a = 6.2831853 * t; return gC + (gX * cos(a) + gY * sin(a)) * gR; }
  float u = 1. - t; return gA * u * u + gC * 2. * u * t + gB * t * t;
}
// fx.w: 1 for a dashed line, and with shelves 2 for a link that stays on its shelf, 4 for one that goes to another. Those run behind the
// shelves, side by side as cables do, and come to the front when they are lit. uShelf: how far out in front and behind, and from one cable to the next.
void line(vec4 e, float s, vec4 fx) {
  float shelf = floor(fx.w * 0.5 + 0.1), hide = smoothstep(0.2, 0.55, fx.x); gCable = shelf > 1.5;
  vec4 A = nodeAt(e.x), B = nodeAt(e.y); gA = (modelMatrix * vec4(A.xyz, 1.)).xyz; gB = (modelMatrix * vec4(B.xyz, 1.)).xyz;
  gRa = (A.w * 1.04 + 0.0012) * s; gRb = (B.w * 1.04 + 0.0012) * s; gLoop = e.x == e.y; gGone = A.w <= 0. || B.w <= 0.;
  gArc = uRound > 0.5 && !gLoop && (gCable || dot(A.xyz, B.xyz) < ${ARC.toFixed(5)} * length(A.xyz) * length(B.xyz));
  if (gArc) {
    gP = polar(A.xyz); gQ = polar(B.xyz); vec2 d = gQ.xy - gP.xy; float l = max(length(d), 1e-4), r = (gP.z + gQ.z) * 0.5; gDeep = min(${ARC_DEEP.toFixed(3)}, l * 0.05) * r;
    gBow = vec2(-d.y, d.x) / l * ((d.x < 0. ? -1. : 1.) * (gP.y + gQ.y < ${(2 * ARC_MID).toFixed(2)} ? -0.7 : 1.) * min(${ARC_MOST.toFixed(2)}, ${ARC_BOW.toFixed(2)} * l) + e.z * min(${FAN.toFixed(3)} / r, ${FAN_MOST.toFixed(1)} * l / max(1., e.w - 1.)));
    if (gCable) { float m = (gP.x + gQ.x) * 0.5; gBow = vec2(((floor(m / uShelf.z + 0.5)) * uShelf.z - m) * ${BUNDLE.toFixed(2)} * hide + e.z * 0.008, 0.); gDeep = mix(uShelf.x, uShelf.y, hide) - r; }
    else if (shelf > 0.5) { gBow = vec2(0., min(${LIE.toFixed(3)}, 0.08 * l) + e.z * 0.006); gDeep = 0.; }
    gLen = length(vec2(d.x * cos((gP.y + gQ.y) * 0.5), d.y)) * r * s;
  } else if (gLoop) {
    vec3 x, y, f; facing(gA, x, y, f); vec3 o = (y - x) * 0.70710678; gR = gRa * (${LOOP_R.toFixed(2)} + ${LOOP_STEP.toFixed(2)} * e.z);
    gC = gA + o * (gRa * ${LOOP_IN.toFixed(2)} + gR); gX = -o; gY = (x + y) * 0.70710678; gLen = 6.2831853 * gR;
  } else {
    vec3 d = gB - gA, side = cross(d, uHead - (gA + gB) * 0.5); float len = length(d), l = length(side), gap = min(${FAN.toFixed(3)} * s, ${FAN_MOST.toFixed(1)} * len / max(1., e.w - 1.));
    gC = (gA + gB) * 0.5 + (l > 1e-6 ? side / l : vec3(0.)) * e.z * gap * 2.; if (gCable) { vec3 back = gC - uHead; back.y = 0.; gC += normalize(back + 1e-5) * uShelf.y * s * hide; } gLen = (2. * len + distance(gA, gC) + distance(gC, gB)) / 3.; gGone = gGone || len - gRa - gRb < 0.0015 * s;
  }
}
// Where the line leaves a ball of radius r round its source (or, from the other end, its target).
float leave(float r, bool end) {
  if (gArc) { float a = min(0.5, r / max(gLen, 1e-5)); return end ? 1. - a : a; }
  if (gLoop) { float D = gRa * ${LOOP_IN.toFixed(2)} + gR, a = acos(clamp((D * D + gR * gR - r * r) / (2. * D * gR), -1., 1.)) / 6.2831853; return end ? 1. - a : a; }
  vec3 c = end ? gB : gA; float t = min(0.5, r / max(gLen, 1e-5)); for (int k = 0; k < 3; k++) t = min(0.5, t * r / max(distance(along(end ? 1. - t : t), c), 1e-5)); return end ? 1. - t : t;
}`;
const NODE_VS = /* glsl */`${COMMON}
attribute float part, aIndex;
varying vec2 vQ; varying vec3 vColor, vRing; varying vec4 vIcon; varying float vPart, vDim, vNum, vInk, vHot, vGrey, vEdge, vGap, vMark, vExt;
uniform vec3 uAccent, uCoral, uHalo, uText;
void main() {
  vec4 n = nodeAt(aIndex), look = pick(uNode, aIndex, 0), st = pick(uState, aIndex, 0), more = pick(uState, aIndex, 1);
  float s = length(modelMatrix[0].xyz), r = n.w * s * (1. + 0.14 * st.w), kind = floor(more.w + 0.5), flags = more.y;
  vec3 c = (modelMatrix * vec4(n.xyz, 1.)).xyz, x, y, f; facing(c, x, y, f); float dist = distance(c, uHead);
  vQ = position.xy; vPart = part; vColor = look.rgb; vIcon = pick(uNode, aIndex, 1); vInk = mod(look.a, 2.); vMark = floor(look.a * 0.5); vHot = st.w; vGrey = st.y; vNum = more.x; vExt = 0.;
  // The ring round a node: 1 neighbourhood, 2 under the pointer, 3 on the path, 4 selected.
  float wide = kind > 3.5 ? 0.30 : kind > 2.5 ? 0.24 : kind > 1.5 ? 0.20 : 0.17; vGap = kind > 3.5 ? 1.09 : kind > 1.5 ? 1.06 : 1.02; vRing = kind > 3.5 || kind > 2.5 && kind < 3.5 ? uAccent : kind > 1.5 ? uText : uHalo;
  vEdge = 1. + wide * more.z; vec3 q = position;
  if (part > 0.5) { // the pin mark at the lower right, or the number at the upper right, wide enough for its digits
    float b = max(part > 1.5 ? 0.36 : 0.44, min(0.60, 0.0088 * dist / max(r, 1e-5))) * (1. + 0.12 * st.w), v = abs(more.x), k = (v > 999.5 && more.x > 0. ? 3. : v > 999.5 ? 4. : v > 99.5 ? 3. : v > 9.5 ? 2. : 1.) + (more.x < 0. || v > 999.5 ? 1. : 0.);
    bool off = part > 1.5 ? mod(flags, 2.) < 0.5 : v < 0.5; if (off || st.y > 0.5) r = 0.;
    if (part < 1.5) { vExt = max(0., k * 0.565 * (k > 1.5 ? 1.02 : 1.24) * 0.5 - 0.70); q.x += sign(q.x) * vExt; vQ = q.xy; }
    q = vec3(0.76, part > 1.5 ? -0.74 : 0.76, 0.3) + vec3(q.xy * b + vec2(vExt * b * 0.9, 0.), 0.);
  } else { vQ *= vEdge; q.xy *= vEdge; }
  if (n.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = c + (x * q.x + y * q.y + f * q.z) * r; float hazy = 1. - fogAt(c) * (mod(flags, 4.) > 1.5 ? 0.25 : 1.);
  vDim = 1. - (1. - st.x) * hazy * (1. - uVeil); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  if (flags > 3.5) gl_Position.z = nearer(p, s) * gl_Position.w; // what was asked for shows in front of its crowd
}`;
const NODE_FS = /* glsl */`
uniform sampler2D uAtlas; uniform vec3 uBg, uCream, uGreyNode; uniform vec4 uDigit[12]; uniform vec4 uPin; uniform vec2 uCell;
varying vec2 vQ; varying vec3 vColor, vRing; varying vec4 vIcon; varying float vPart, vDim, vNum, vInk, vHot, vGrey, vEdge, vGap, vMark, vExt;
float ink(vec4 r, vec2 t, vec2 dx, vec2 dy) { // t runs 0..1 over the cell
  if (t.x < 0. || t.y < 0. || t.x > 1. || t.y > 1.) return 0.;
  vec2 k = r.zw - r.xy; float d = textureGrad(uAtlas, r.xy + t * k, dx * k, dy * k).r;
  float w = clamp(length(vec2(dx.x, dy.y) * abs(k) * vec2(${AW}., ${AH}.)) * ${(0.5 / (2 * PAD) * 1.1).toFixed(5)}, 0.012, 0.3);
  return smoothstep(0.5 - w, 0.5 + w, d);
}
void main() {
  vec3 col, inkCol = vInk > 0.5 ? vec3(0.17) : vec3(1.); float fade = vDim;
  if (vPart < 0.5) {
    float d = length(vQ), aa = fwidth(d); vec3 L = vec3(-0.34, 0.66, 0.67); vec2 dir = vQ / max(d, 1e-4); float in1 = min(d, 1.);
    float s = clamp((in1 - 0.93) / 0.07, -1., 1.);
    vec3 nd = normalize(vec3(dir * in1 * 0.92, 1. - 0.34 * in1 * in1)), nr = normalize(vec3(dir * s * 1.1, 1.));
    float lit = dot(nd, L), rl = dot(nr, L);
    vec3 body = mix(vColor, uGreyNode, vGrey) * (0.56 + 0.56 * max(lit, 0.)); // satin body, darker toward the lower right
    body += vec3(1.) * (0.16 * smoothstep(0.55, 1., lit) + 0.30 * pow(max(lit, 0.), 60.)) * (1. - 0.8 * vGrey);
    body *= 1. - 0.32 * smoothstep(0.66, 0.88, d);     // the bowl sinks under the rim
    vec2 t = vQ * 0.735 + 0.5, dx = dFdx(t), dy = dFdy(t);
    body = mix(body, body * 0.55, ink(vIcon, t + vec2(-0.018, 0.026), dx, dy) * (1. - vInk) * (1. - vGrey));
    body = mix(body, inkCol, ink(vIcon, t, dx, dy) * (1. - vGrey)); // a filtered node has no icon
    vec3 rim = uCream * (0.76 + 0.34 * max(rl, 0.)) + 0.10 * pow(max(rl, 0.), 24.); rim = mix(rim, uGreyNode * 1.22, vGrey * 0.75);
    rim = mix(rim, vec3(1.), vHot * 0.5); float from = vMark > 1.5 ? 0.80 : 0.875, on = 1.;
    if (vMark > 1.5) rim = mix(rim, rim * 0.42, smoothstep(0.885 - aa, 0.885, d) * (1. - smoothstep(0.925, 0.925 + aa, d))); // two rings: a group of nodes
    else if (vMark > 0.5) { float a = atan(vQ.y, vQ.x) * 1.9098593, w = fwidth(a); if (w > 1.) w = 0.05; float k = abs(fract(a) - 0.5); on = smoothstep(0.29 + w, 0.29 - w, k); from = 0.86; } // broken ring: nodes that are not on the canvas
    float edge = smoothstep(from - aa, from + aa, d); col = mix(body, mix(body * 0.55, rim, on), edge); fade = vDim * (1. - 0.30 * edge); // a node out of focus keeps its outline
    if (d > 1. - aa) {
      vec3 band = mix(uBg, vRing, smoothstep(vGap - aa, vGap + aa, d)); float hide = smoothstep(1. - aa, 1. + aa, d);
      col = mix(mix(col, uBg, fade), band, hide); fade = 0.;
    }
  } else {
    vec2 e = vec2(max(abs(vQ.x) - vExt, 0.), vQ.y); float d = length(e), aa = fwidth(d), edge = smoothstep(0.80 - aa, 0.80 + aa, d); vec2 dqx = dFdx(vQ), dqy = dFdy(vQ);
    col = vColor * (0.86 + 0.16 * vQ.y);
    if (vPart > 1.5) { vec2 t = vQ * 0.62 + 0.5; col = mix(vec3(0.14, 0.16, 0.18), vec3(1.), ink(uPin, t, dqx * 0.62, dqy * 0.62)); }
    else { // 12, 999+ or x12
      if (vNum < 0.) { col = vec3(0.30, 0.31, 0.34) * (0.9 + 0.16 * vQ.y); inkCol = vec3(1.); }
      float v = abs(vNum), n = vNum > 999.5 ? 999. : v, k = n > 999.5 ? 4. : n > 99.5 ? 3. : n > 9.5 ? 2. : 1., cross_ = vNum < 0. ? 1. : 0., all = k + (cross_ > 0.5 || vNum > 999.5 ? 1. : 0.), em = all > 1.5 ? 1.02 : 1.24, adv = 0.565 * em;
      float at = vQ.x / adv + all * 0.5, i = clamp(floor(at), 0., all - 1.), p = k - 1. - (i - cross_); int g = p > k - 0.5 ? 11 : p < -0.5 ? 10 : int(mod(floor(n / pow(10., p) + 0.001), 10.) + 0.5);
      vec2 size = uCell * em, t = vec2((at - i - 0.5) * adv / size.x + 0.5, vQ.y / size.y + 0.5 - 0.02), h = 1. / size;
      col = mix(col, inkCol, ink(uDigit[g], t, dqx * h, dqy * h));
    }
    col = mix(col, uCream, edge);
  }
  gl_FragColor = vec4(mix(col, uBg, fade), 1.);
}`;
const TUBE = 0.0018; // metres: half the width of a link of width 1
const LINK_VS = /* glsl */`${COMMON}${PATH}
uniform float uPlain; attribute float part, aIndex; attribute vec2 aDash;
varying vec3 vColor, vN, vP; varying float vDim, vAt, vLen, vFlow, vHead;
void main() {
  vec4 e = pick(uLink, aIndex, 0), look = pick(uLink, aIndex, 1), fx = linkFx(aIndex); float s = length(modelMatrix[0].xyz);
  gl_Position = vec4(2., 2., 2., 1.); line(e, s, fx); if (gGone || uPlain > 0.5 && part > 0.5 || mod(fx.w, 2.) > 0.5 && aDash.x > 0.5) return; // every other piece of a dashed line is left out
  float w1 = look.a * fx.y, w = ${TUBE} * w1 * s, room = gLoop ? gLen * 0.5 : gLen - gRa - gRb, h = min((0.0125 + 0.0045 * w1) * s, room * 0.42) * (1. - uPlain);
  float t0 = leave(gRa, false), t1 = leave(gRb, true), t2 = gLoop ? t1 - h / gLen : leave(gRb + h, true); vec3 q = position, p, n;
  if (part < 0.5) {
    float t = mix(t0, mix(t2, t1, 0.12), q.z); p = along(t); vec3 d = normalize(along(min(1., t + 0.01)) - along(max(0., t - 0.01))), f = normalize(uHead - p), side = cross(d, f); side /= max(length(side), 1e-4);
    w = max(w, distance(p, uHead) * 0.00052); p += side * q.x * w; n = side * q.x; vAt = t * gLen; vHead = 0.; vP = f;
  } else {
    vec3 tip = along(t1), base = along(t2), d = normalize(tip - base), f = normalize(uHead - base); float cone = max(min(h * 0.40, 0.0085 * s), w * 2.1);
    vec3 a = cross(d, f); a /= max(length(a), 1e-4); vec3 b = cross(a, d); // f is the side of the cone toward the head
    p = mix(base, tip, q.z) + (a * q.x + b * q.y) * cone; n = part > 1.5 ? b : normalize(a * q.x + b * q.y + d * 0.4); if (part < 1.5 && q.z < 0.5 && aDash.y > 0.5) n = -d; vAt = mix(t2, t1, q.z) * gLen; vHead = 1.; vP = f;
  }
  vAt /= s; vLen = gLen / s; vFlow = fx.z; vN = n; vColor = look.rgb; vDim = 1. - (1. - fx.x) * (1. - fogAt(p) * (1. - 0.6 * min(1., fx.z))) * (1. - uVeil);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  // Faded links are tested as if they lay further back, so they do not scratch the faces of the nodes behind them.
  vec4 c = projectionMatrix * viewMatrix * vec4(p + normalize(p - uHead) * (fx.w > 1.5 ? 0. : fx.x * 0.8 + 0.15 * step(0.01, fx.x)) * s, 1.); gl_Position.z = c.z / c.w * gl_Position.w;
}`;
const LINK_FS = /* glsl */`
uniform vec3 uBg, uPulse; uniform float uTime;
varying vec3 vColor, vN, vP; varying float vDim, vAt, vLen, vFlow, vHead;
void main() { // vN is the side of the flat strip; it is lit as the round tube it stands for
  vec3 v = normalize(vP); float x = min(1., length(vN)); vec3 n = vHead > 0.5 ? normalize(vN) : normalize(vN + v * sqrt(max(0., 1. - x * x)));
  vec3 col = vColor * (0.62 + 0.30 * max(dot(n, v), 0.) + 0.20 * max(n.y, 0.));
  if (vFlow != 0.) { float k = fract(vAt / 0.13 - uTime * 0.95), g = pow(k, 3.5) * smoothstep(1., 0.95, k); col = mix(col, uPulse, g * 0.92 * (1. - vHead * 0.5)); } // comets that run to the target
  gl_FragColor = vec4(mix(col, uBg, vDim), 1.);
}`;
// What Peel took out of the way: thin outlines.
const RING_VS = /* glsl */`${COMMON}
attribute float aIndex; varying float vFog;
void main() {
  vec4 n = nodeAt(aIndex); vec3 c = (modelMatrix * vec4(n.xyz, 1.)).xyz, x, y, f; facing(c, x, y, f); float s = length(modelMatrix[0].xyz), r = n.w * s - position.z * max(n.w * s * 0.07, distance(c, uHead) * 0.0009);
  vFog = 1. - (1. - fogAt(c)) * (1. - uVeil); gl_Position = projectionMatrix * viewMatrix * vec4(c + (x * position.x + y * position.y) * r, 1.); if (n.w <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const RING_FS = /* glsl */`uniform vec3 uBg, uLine; varying float vFog; void main() { gl_FragColor = vec4(mix(uLine, uBg, vFog), 1.); }`;
// Open groups: a rounded card round the members, as the box of the 2D page. It turns toward the head.
const FRAME_VS = /* glsl */`uniform vec3 uHead; attribute vec3 aMid, aRight, aUp; attribute vec4 aColor; varying vec2 vQ, vHalf; varying vec4 vColor; varying float vS;
void main() { vS = length(modelMatrix[0].xyz); vHalf = vec2(length(aRight), length(aUp)); vQ = position.xy * vHalf; vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(aMid + aRight * position.x + aUp * position.y, 1.); if (vHalf.x <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`;
const FRAME_FS = /* glsl */`uniform float uVeil; varying vec2 vQ, vHalf; varying vec4 vColor; varying float vS;
void main() { vec2 q = abs(vQ) - vHalf + ${(0.033).toFixed(3)}; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - ${(0.033).toFixed(3)}, w = fwidth(d), b = max(0.0022 * vColor.a, w * 1.3);
  float in_ = 1. - smoothstep(-w, 0., d), rim = in_ * smoothstep(-b - w, -b, d); if (in_ < 0.01) discard; gl_FragColor = vec4(vColor.rgb, mix(0.055 + 0.03 * (vColor.a - 1.), min(1., 0.45 + 0.3 * vColor.a), rim) * in_ * (1. - uVeil)); }`;
// The line a lasso leaves, and the strands of a badge pull. In the world, over everything but the panels.
const STROKE_VS = /* glsl */`uniform vec3 uHead; attribute vec3 aFrom, aTo; attribute vec4 aColor; varying vec4 vColor; varying float vX;
void main() { vec3 p = mix(aFrom, aTo, position.x + 0.5), d = aTo - aFrom, f = uHead - p; float l = length(d), w = length(f) * aColor.a; d = l > 1e-6 ? d / l : vec3(1., 0., 0.); vec3 s = cross(d, f); s /= max(length(s), 1e-5);
  p += s * position.y * 2. * w + d * position.x * w; vColor = aColor; vX = position.y * 2.; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const STROKE_FS = /* glsl */`varying vec4 vColor; varying float vX; void main() { float x = abs(vX), w = fwidth(vX); gl_FragColor = vec4(vColor.rgb, 1. - smoothstep(1. - w * 1.5, 1., x)); }`;
const BALL_VS = /* glsl */`varying vec3 vN, vV; void main() { vec4 p = modelMatrix * vec4(position, 1.); vN = mat3(modelMatrix) * normal; vV = cameraPosition - p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;
const BALL_FS = /* glsl */`uniform vec3 tint; varying vec3 vN, vV; void main() { float e = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(tint, 0.07 + 0.75 * pow(e, 3.)); }`;
// One mesh draws every label: halo, plates and letters, far labels first.
const TEXT_VS = /* glsl */`${COMMON}${PATH}
attribute vec4 aAnchor, aRect, aUv, aColor, aMisc; varying vec2 vUv, vQ, vHalf; varying vec4 vColor; varying float vKind, vCorner;
void main() { // aAnchor: node or link, 1 for a link, place on the link, how far to come forward (negative: a card)
  float s = length(modelMatrix[0].xyz), drop = 0., near = 0.02, wide = 0.; vec3 p; bool gone;
  if (aAnchor.y > 0.5) { line(pick(uLink, aAnchor.x, 0), s, linkFx(aAnchor.x)); p = along(aAnchor.z); gone = gGone; }
  else { vec4 A = nodeAt(aAnchor.x); p = (modelMatrix * vec4(A.xyz, 1.)).xyz; wide = A.w * s; drop = aAnchor.y < -0.5 ? 0. : wide; near = drop + 0.03; gone = A.w <= 0.; }
  vec3 x, y, f; facing(p, x, y, f); float dist = distance(p, uHead);
  { // neighbours lie in one plane, so rows of text stay level
    float k = 0.85 * smoothstep(0.55, 0.85, dot(f, uGaze)); vec3 g = normalize(mix(f, uGaze, k)), r = cross(vec3(0., 1., 0.), g); if (length(r) > 0.02) { x = normalize(r); y = cross(g, x); }
  }
  float h = aMisc.y * dist; vec2 q = position.xy; vKind = aMisc.x; vCorner = aMisc.w; vHalf = aRect.zw * 0.5; vQ = q * aRect.zw;
  vUv = mix(aUv.xy, aUv.zw, q + 0.5); vColor = aColor; vColor.a *= clamp((uTime - aMisc.z) * 6., 0., 1.) * (1. - uVeil);
  vec3 w;
  if (aMisc.x > 3.5) { w = p + (x * q.x + y * q.y) * aRect.z * wide - f * wide * 0.5; vQ = q; }
  else {
    vec2 o = (aRect.xy + q * aRect.zw) * h - vec2(0., drop * 1.12); near = min(near + abs(aAnchor.w), dist * 0.6);
    w = p + (x * o.x + y * o.y); w = uHead + (w - uHead) * (1. - near / dist);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
  if (aMisc.x < 3.5) { // only the depth test sees text a little nearer, so thin links do not cut through it; panels still cover it
    vec4 c = projectionMatrix * viewMatrix * vec4(w + f * min(aAnchor.w < 0. ? 0.6 : 0.40, dist * 0.45), 1.); gl_Position.z = c.z / c.w * gl_Position.w;
  }
  if (gone) gl_Position = vec4(2., 2., 2., 1.);
}`;
const TEXT_FS = /* glsl */`uniform sampler2D uAtlas; varying vec2 vUv, vQ, vHalf; varying vec4 vColor; varying float vKind, vCorner;
void main() {
  float a;
  if (vKind > 3.5) { float d = length(vQ) * 2.; a = pow(max(0., 1. - d), 1.6); }
  else if (vKind > 1.5) { vec2 q = abs(vQ) - vHalf + vCorner; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - vCorner, w = fwidth(d); a = 1. - smoothstep(-w, w * 0.2, d); }
  else {
    float d = texture2D(uAtlas, vUv).r, w = clamp(fwidth(d) * 0.75, 0.01, 0.3);
    a = vKind > 0.5 ? smoothstep(0.06, 0.40, d) : smoothstep(0.485 - w, 0.485 + w, d);
  }
  if (a < 0.004) discard; gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;
// Sky and floor in one box around the head. The floor is computed, not drawn, so nothing overlaps.
const SKY_VS = /* glsl */`varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }`;
const SKY_FS = /* glsl */`uniform vec3 uBg, uZenith, uFloor, uGrid, uAccent; uniform float uDark; varying vec3 vD;
float line(float x, float w, float a) { return smoothstep(w * 0.5 + a, w * 0.5 - a * 0.5, abs(x)); }
void main() {
  vec3 d = normalize(vD), col; float up = d.y;
  if (up >= 0.) {
    col = mix(uBg, uZenith, smoothstep(0., 0.85, up));
    col += mix(vec3(0.012), uAccent * 0.028, uDark) * exp(-up * 14.);
  } else {
    vec2 p = cameraPosition.xz + d.xz * (max(cameraPosition.y, 0.2) / -up); float r = length(p), a = 0.75 * fwidth(r) + 1e-4, far = exp(-r * 0.20);
    vec2 g = abs(fract(p * 2. - 0.5) - 0.5) * 0.5, m = abs(fract(p * 0.5 - 0.5) - 0.5) * 2., w = fwidth(p) * 0.75 + 1e-4;
    float fine = max(line(g.x, 0.003, w.x), line(g.y, 0.003, w.y)) * exp(-r * 0.55) * min(1., 0.012 / max(w.x, w.y)), wide = max(line(m.x, 0.008, w.x), line(m.y, 0.008, w.y)) * min(1., 0.05 / max(w.x, w.y));
    col = mix(uBg + mix(vec3(0.012), uAccent * 0.028, uDark), uFloor, far * smoothstep(0., 0.10, -up));
    float edge = smoothstep(0.004, 0.03, -up); // derivatives jump at the horizon
    col = mix(col, uGrid, (0.55 * fine + 0.75 * wide * far) * edge);
    float ring = line(r - 1.15, 0.014, a) + 0.45 * line(r - 1.21, 0.005, a) + 0.5 * line(r - 3., 0.012, a) * min(1., 0.02 / a);
    float ang = atan(p.y, p.x) * 36. / 6.2831853, tick = line((fract(ang) - 0.5) * 0.2, 0.008, fwidth(p.x) + fwidth(p.y)) * step(1.24, r) * step(r, 1.29);
    col = mix(col, uAccent, min(1., 0.75 * ring + 0.5 * tick) * edge); col += uAccent * 0.025 * uDark * smoothstep(1.15, 0., r);
  }
  col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 200.; // no bands in the gradient
  gl_FragColor = vec4(col, 1.);
}`;

const DUST_VS = /* glsl */`attribute float aSize; varying float vA; void main() { vec4 p = projectionMatrix * viewMatrix * vec4(position * 20. + cameraPosition, 1.); gl_Position = vec4(p.xy, p.w * 0.9999, p.w); gl_PointSize = 2.2 + 3.2 * aSize; vA = 0.16 + 0.5 * aSize; }`;
const DUST_FS = /* glsl */`uniform vec3 uGrid, uAccent; uniform float uDark; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(mix(uGrid, mix(uAccent, vec3(1.), 0.6), uDark), vA * (0.5 + 0.5 * uDark) * (1. - d * d)); }`;

// ---------- geometry -------------------------------------------------------------------------
function build(verts, tris, base = new THREE.InstancedBufferGeometry()) { // verts: [x, y, z, part, dash, flat]
  base.setAttribute('position', new THREE.Float32BufferAttribute(verts.flatMap(v => v.slice(0, 3)), 3)); base.setAttribute('part', new THREE.Float32BufferAttribute(verts.map(v => v[3] || 0), 1));
  if (verts.some(v => v.length > 4)) base.setAttribute('aDash', new THREE.Float32BufferAttribute(verts.flatMap(v => [v[4] || 0, v[5] || 0]), 2)); base.setIndex(tris); base.instanceCount = 0; return base;
}
function disc(verts, tris, part, seg, rings) { // rings: [radius, z] from the centre out. No corner lies on the middle line, so a badge can be drawn out to a pill
  const c = verts.length; verts.push([0, 0, rings[0][1], part]);
  rings.slice(1).forEach(([r, z], k) => { for (let i = 0; i < seg; i++) { const a = (i + 0.5) / seg * Math.PI * 2; verts.push([Math.cos(a) * r, Math.sin(a) * r, z, part]); const p = c + 1 + k * seg + i, q = c + 1 + k * seg + (i + 1) % seg; if (!k) tris.push(c, p, q); else tris.push(p - seg, p, q, p - seg, q, q - seg); } });
}
function nodeGeometry() { const v = [], t = []; disc(v, t, 0, 28, [[0, 0.5], [0.5, 0.4], [0.86, 0.16], [0.94, 0.22], [1, 0.1]]); disc(v, t, 1, 16, [[0, 0], [1, 0]]); disc(v, t, 2, 16, [[0, 0], [1, 0]]); return build(v, t); } // 228 triangles
function farNodeGeometry() { const v = [], t = []; disc(v, t, 0, 20, [[0, 0.5], [1.01, 0.1]]); disc(v, t, 1, 12, [[0, 0], [1.02, 0]]); disc(v, t, 2, 12, [[0, 0], [1.02, 0]]); return build(v, t); } // 44
// A strip that faces the head and is lit like a tube, cut in pieces so that it can bend, and one arrow at the target.
function linkGeometry(pieces, sides) {
  const v = [], t = []; for (let i = 0; i < pieces; i++) { const o = v.length, d = i % 2; v.push([-1, 0, i / pieces, 0, d], [1, 0, i / pieces, 0, d], [1, 0, (i + 1) / pieces, 0, d], [-1, 0, (i + 1) / pieces, 0, d]); t.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  if (!sides) { const o = v.length; v.push([-1, 0, 0, 2, 0], [1, 0, 0, 2, 0], [0, 0, 1, 2, 0]); t.push(o, o + 1, o + 2); return build(v, t); }
  const c = v.length; v.push([0, 0, 0, 1, 0, 1]); for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), n = (i + 1) % sides * 3; v.push([x, y, 0, 1, 0, 0], [x * 0.001, y * 0.001, 1, 1, 0, 0], [x, y, 0, 1, 0, 1]); const o = c + 1 + i * 3; t.push(o, c + 1 + n, o + 1, c, o + 2, c + 3 + n); }
  return build(v, t);
}
/** The strip of an arc: its pieces share their corners, because there are many of them. */
function arcGeometry(pieces) { const v = [], t = []; for (let i = 0; i <= pieces; i++) { v.push([-1, 0, i / pieces, 0, 0], [1, 0, i / pieces, 0, 0]); if (i) { const o = i * 2; t.push(o - 2, o - 1, o + 1, o - 2, o + 1, o); } } const o = v.length; v.push([-1, 0, 0, 2, 0], [1, 0, 0, 2, 0], [0, 0, 1, 2, 0]); t.push(o, o + 1, o + 2); return build(v, t); }
function ringGeometry() { const v = [], t = [], N = 24; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), p = i * 2, q = (i + 1) % N * 2; v.push([x, y, 0], [x, y, 1]); t.push(p, p + 1, q + 1, p, q + 1, q); } return build(v, t); }
function quadGeometry(half) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-half, -half, 0, half, -half, 0, half, half, 0, -half, half, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; return g; }

// ---------- the view ---------------------------------------------------------------------------
const NEAR_NODES = 150, ALL_NODES = 300, NEAR_LINKS = 1200, ALL_LINKS = 1500; // full shapes for the nearest; for all of a small graph
const FRAMES = 96, SEGMENTS = 1600, BASE_RADIUS = 0.0305, GROW = 1.9; // GROW: the most the common factor makes of the base size
/**
 * setGraph({ nodes, curves, pairs, groups, look, caption, always, plain, round }): plain draws links without arrows; round is for what stands round the wearer: long links go along the wall, no node touches another, and every name has a turn; nodes, curves and groups of derive(); look(node) is a
 *   NodeLook of style.js; always shows link captions within the label budget. pairs is only drawn by the minimap.
 * setState({ selNodes, halo, dim, selCurves, haloCurves, dimCurves, pathCurves, grey, curveGrey, hidden, curveHidden, pinned,
 *   badge, peel, hover: { node, curve, frame }, path, selFrames }): masks with one byte per node or curve, any of them left out
 *   or null. hover holds indexes, -1 for none. path marks the nodes of a shortest path; selFrames has one byte per group.
 *   Give a new array when a mask changes; only pinned and peel are read again each time.
 */
export function createView({ scene, graph, maxNodes = 4096, maxLinks = 8000, icons = window.ICONS }) {
  const atlas = new Atlas(icons), MAXG = 6000, SLOTS = maxNodes + FRAMES; // behind the nodes: the places of the names of open groups
  const table = (count, rows) => { const h = Math.ceil(count / W) * rows, data = new Float32Array(W * h * 4), tex = new THREE.DataTexture(data, W, h, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; return { data, tex }; };
  const cell = (i, row) => ((Math.floor(i / W) * 2 + row) * W + i % W) * 4; // where a property of node or link i starts in a table of two rows
  const P = table(SLOTS, 1), NT = table(maxNodes, 2), ST = table(maxNodes, 2), LT = table(maxLinks, 2), FT = table(maxLinks, 1), posData = P.data;
  const val = (v = new THREE.Vector3()) => ({ value: v });
  const u = { uPos: val(P.tex), uNode: val(NT.tex), uState: val(ST.tex), uLink: val(LT.tex), uFx: val(FT.tex), uAtlas: val(atlas.tex), uHead: val(new THREE.Vector3(0, 1.5, 0)), uFront: val(FRONT), uFog: val(new THREE.Vector3(1, 3, 0.6)), uGaze: val(new THREE.Vector3(0, 0, 1)), uTime: val(0), uVeil: val(0), uPlain: val(0), uRound: val(0), uShelf: val(new THREE.Vector3(1, 1, 1)), uDark: val(1),
    uCream: val(new THREE.Vector3(...CREAM)), uDigit: val(Array.from({ length: 12 }, () => new THREE.Vector4())), uPin: val(new THREE.Vector4()), uCell: val(new THREE.Vector2(1, 1)) };
  for (const k of ['uBg', 'uZenith', 'uFloor', 'uGrid', 'uAccent', 'uPulse', 'uCoral', 'uHalo', 'uText', 'uLine', 'uGreyNode']) u[k] = val();
  const material = (vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, toneMapped: false, ...extra });
  const attr = (geo, name, max, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const add = (geo, mat, order, parent, name) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.name = name; m.raycast = () => {}; parent.add(m); return m; };
  const soft = { transparent: true, depthWrite: false }, both = { side: THREE.DoubleSide };
  const drawn = (geo, max, name, order, mat) => ({ geo, index: attr(geo, 'aIndex', max, 1), mesh: add(geo, mat, order, graph, name), k: 0 });
  const nodeMat = material(NODE_VS, NODE_FS), linkMat = material(LINK_VS, LINK_FS, both);
  const D = {
    node: drawn(nodeGeometry(), maxNodes, 'nodes', 0, nodeMat), farNode: drawn(farNodeGeometry(), maxNodes, 'nodes-far', 0, nodeMat),
    line: drawn(linkGeometry(1, 8), maxLinks, 'links', 1, linkMat), farLine: drawn(linkGeometry(1, 0), maxLinks, 'links-far', 1, linkMat),
    bent: drawn(linkGeometry(17, 8), maxLinks, 'curves', 1, linkMat), farBent: drawn(linkGeometry(6, 0), maxLinks, 'curves-far', 1, linkMat),
    arc: drawn(arcGeometry(9), maxLinks, 'arcs', 1, linkMat), longArc: drawn(arcGeometry(26), maxLinks, 'arcs-long', 1, linkMat),
    peeled: drawn(ringGeometry(), maxNodes, 'peeled', 1, material(RING_VS, RING_FS, both)),
  };
  const tg = quadGeometry(0.5), T = { anchor: attr(tg, 'aAnchor', MAXG, 4), rect: attr(tg, 'aRect', MAXG, 4), uv: attr(tg, 'aUv', MAXG, 4), color: attr(tg, 'aColor', MAXG, 4), misc: attr(tg, 'aMisc', MAXG, 4) }, texts = Object.values(T);
  const gg = quadGeometry(1), B = { mid: attr(gg, 'aMid', FRAMES, 3), right: attr(gg, 'aRight', FRAMES, 3), up: attr(gg, 'aUp', FRAMES, 3), color: attr(gg, 'aColor', FRAMES, 4) }, boxes = Object.values(B);
  const sg = quadGeometry(0.5), K = { from: attr(sg, 'aFrom', SEGMENTS, 3), to: attr(sg, 'aTo', SEGMENTS, 3), color: attr(sg, 'aColor', SEGMENTS, 4) }, strokes = Object.values(K);
  const labelMesh = add(tg, material(TEXT_VS, TEXT_FS, soft), 3, graph, 'labels'), frameMesh = add(gg, material(FRAME_VS, FRAME_FS, { ...soft, ...both }), 2, graph, 'frames');
  const strokeMesh = add(sg, material(STROKE_VS, STROKE_FS, { ...soft, ...both, depthTest: false }), 6, scene, 'stroke'), ballMesh = add(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ uniforms: { tint: val() }, vertexShader: BALL_VS, fragmentShader: BALL_FS, toneMapped: false, ...soft }), 6, scene, 'brush');
  const meshes = [...Object.values(D).map(d => d.mesh), labelMesh, frameMesh, strokeMesh, ballMesh, add(new THREE.BoxGeometry(2, 2, 2), material(SKY_VS, SKY_FS, { side: THREE.BackSide, depthWrite: false }), 9, scene, 'place')];
  strokeMesh.visible = ballMesh.visible = frameMesh.visible = false;

  { // a still, far field of points: something to stand in that never moves with the graph
    const K = 520, p = new Float32Array(K * 3), z = new Float32Array(K); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < K; i++) { const a = rnd() * Math.PI * 2, y = 0.03 + 0.95 * rnd() ** 1.5, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); z[i] = rnd() ** 4; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(z, 1));
    const d = new THREE.Points(g, material(DUST_VS, DUST_FS, { transparent: true, depthWrite: false })); d.frustumCulled = false; d.renderOrder = -5; d.name = 'dust'; d.raycast = () => {}; scene.add(d); meshes.push(d);
  }
  // The Layers layout stands on solid shelves, one above the other, with a clear gap between them. All of them are one draw, and each has its name at its front edge.
  const slab = new THREE.Group(), THICK = 0.034, ROUND = 0.16, CORNER = 8, folded = Array.from({ length: 16 }, () => 1); slab.name = 'floors'; slab.visible = false; graph.add(slab); let floors = [], planks = null, litFloor = -1;
  const PLANK_V = 'attribute vec3 tone; attribute float floor_; uniform float fold[16]; uniform float hot; varying vec3 c; void main() { int k = int(floor_ + .5); float e = fold[k]; c = mix(tone, vec3(1.), abs(floor_ - hot) < .5 ? .22 : 0.); gl_Position = e < .02 ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(position * e, 1.); }', uAway = { value: 0 }, PLANK_F = 'uniform vec3 uBg; uniform float uVeil, uAway; varying vec3 c; void main() { gl_FragColor = vec4(mix(c, uBg, max(uVeil, uAway)), 1.); }';
  /** The edge of a shelf: a rectangle with round corners, counted round from its right side. */
  const edgeOf = (rx, rz, less = 0) => { const R = Math.min(ROUND, rx * 0.5, rz * 0.5), out = []; for (const [sx, sz, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= CORNER; i++) { const a = (from + i / CORNER) * Math.PI / 2; out.push([sx * (rx - R) + Math.cos(a) * (R - less), sz * (rz - R) + Math.sin(a) * (R - less)]); } return out; };
  function setFloors(list, tilt = 0) { // [{ y, rx, rz, color, label }], or null
    for (const f of floors) { f.tag.removeFromParent(); f.tag.geometry.dispose(); f.tag.material.map?.dispose(); f.tag.material.dispose(); } if (planks) { planks.removeFromParent(); planks.geometry.dispose(); planks.material.dispose(); planks = null; }
    slab.rotation.x = tilt; slab.visible = !!list?.length; litFloor = -1; folded.fill(1); const p = [], tone = [], of = [], index = []; floors = (list || []).slice(0, 16).map((f, k) => {
      f = { ...f, z: -f.y * Math.tan(tilt) }; const own = nodeColor(f.color), at = (w, x = 0) => mix(mix(C.bg, own, w), WHITE, x), put = (x, y, z, c) => { p.push(x, y, z + f.z); tone.push(...c); of.push(k); return of.length - 1; };
      const rim = edgeOf(f.rx, f.rz), inner = edgeOf(f.rx, f.rz, 0.014), n = rim.length, top = f.y, low = f.y - THICK, mid = put(0, top, 0, at(0.3)), a = inner.map(([x, z]) => put(x, top, z, at(0.42 + 0.14 * z / f.rz))), b = inner.map(([x, z]) => put(x, top, z, at(1, 0.2))), c = rim.map(([x, z]) => put(x, top, z, at(1, 0.2))), d = rim.map(([x, z]) => put(x, low, z, at(0.8))), e = rim.map(([x, z]) => put(x, low, z, at(0.2))), under = put(0, low, 0, at(0.12));
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; index.push(mid, a[j], a[i], b[i], b[j], c[i], b[j], c[j], c[i], c[i], c[j], d[i], c[j], d[j], d[i], under, e[i], e[j]); }
      const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = `600 48px ${FONT}`; g.font = font; const tw = Math.ceil(g.measureText(f.label).width); cv.width = tw + 40; cv.height = 68;
      g.font = font; g.beginPath(); g.roundRect(2, 2, cv.width - 4, 64, 14); g.fillStyle = theme.card; g.fill(); g.strokeStyle = f.color; g.lineWidth = 5; g.stroke(); g.fillStyle = theme.text; g.fillText(f.label, 20, 51);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const tag = new THREE.Mesh(new THREE.PlaneGeometry(cv.width / 68, 1).translate(cv.width / 136, -0.5, 0), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); tag.renderOrder = 5; tag.frustumCulled = false; tag.raycast = () => {}; slab.add(tag); return { ...f, tag, wide: cv.width / 68 };
    });
    if (!floors.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3)); g.setAttribute('floor_', new THREE.Float32BufferAttribute(of, 1)); g.setIndex(index);
    planks = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { fold: { value: folded }, hot: { value: -1 }, uBg: u.uBg, uVeil: u.uVeil, uAway }, vertexShader: PLANK_V, fragmentShader: PLANK_F, side: THREE.DoubleSide, toneMapped: false })); planks.name = 'shelves'; planks.renderOrder = -1; planks.frustumCulled = false; planks.raycast = () => {}; slab.add(planks);
  }
  function placeFloors() { // the names hang from the front edge, wherever that is as the graph is turned, and face the head
    if (!slab.visible) return; slab.updateWorldMatrix(true, false); const s = v2.setFromMatrixScale(slab.matrixWorld).x; m1.copy(slab.matrixWorld).invert(); slab.getWorldQuaternion(q1).invert(); const lift = BASE_RADIUS * shrink * 1.15; planks.position.y = -lift; // what stands on a shelf is not cut by it
    floors.forEach((f, k) => {
      v1.copy(head).applyMatrix4(m1).sub(v2.set(0, f.y, f.z)).setY(0).normalize(); const fx = v1.x, fz = v1.z, a = fx - fz * 0.9, b = fz + fx * 0.9, r = 1 / Math.max(Math.abs(a), Math.abs(b)), x = a * r * f.rx, z = b * r * f.rz; // the corner at the front on the left
      const e = folded[k]; f.tag.visible = e > 0.6; f.tag.position.set(x * e, (f.y - THICK * 0.4 - lift) * e, (z + f.z) * e); const d = v1.copy(f.tag.position).applyMatrix4(slab.matrixWorld).distanceTo(head); f.size = 2 * DEG * d / s * Math.min(1, e * 2.5 - 1.5); f.tag.scale.setScalar(Math.max(1e-3, f.size)); f.tag.quaternion.copy(q1).multiply(eye);
    });
  }
  /** The shelf whose name a ray meets, or -1. */
  function pickFloor(ray) {
    if (!slab.visible || !graph.visible) return -1; let best = -1, near_ = Infinity; floors.forEach((f, k) => { if (!f.tag.visible) return; f.tag.updateWorldMatrix(true, false); m1.copy(f.tag.matrixWorld).invert(); localRay.copy(ray).applyMatrix4(m1); const t = -localRay.origin.z / localRay.direction.z; if (!(t > 0) || t > near_) return; const x = localRay.origin.x + localRay.direction.x * t, y = localRay.origin.y + localRay.direction.y * t; if (x >= -0.1 && x <= f.wide + 0.1 && y <= 0.1 && y >= -1.1) { best = k; near_ = t; } }); return best;
  }
  /** The middle of each name, in the world. */ const floorPoints = () => floors.map(f => { f.tag.updateWorldMatrix(true, false); return new THREE.Vector3(f.wide / 2, -0.5, 0).applyMatrix4(f.tag.matrixWorld); });
  function lightFloor(k) { if (planks && k !== litFloor) planks.material.uniforms.hot.value = litFloor = k; }
  /** How far each shelf is unfolded. */
  function foldFloors(list) { for (let k = 0; k < 16; k++) folded[k] = list?.[k] ?? 1; }
  let theme = THEMES.dark, C = {}, nodes = [], curves = [], pairs = [], groups = [], n = 0, m = 0, look = null, always = false, names = [], subs = [], colors = [], fontOk = false, budget = 28, structure = 0;
  const EMPTY = { selNodes: null, halo: null, dim: null, selCurves: null, haloCurves: null, dimCurves: null, pathCurves: null, grey: null, curveGrey: null, hidden: null, curveHidden: null, pinned: null, badge: null, peel: null, path: null, tags: null, selFrames: null, alone: null }, KEYS = Object.keys(EMPTY);
  let state = { ...EMPTY }, hoverNode = -1, hoverCurve = -1, hoverFrame = -1, sums = 0, picked = [], pickedCurves = [], tagged = [];
  const pos = new Float32Array(maxNodes * 3), base = new Float32Array(maxNodes), rad = new Float32Array(maxNodes), off = new Uint8Array(maxNodes), offLink = new Uint8Array(maxLinks); // off: hidden 1, peeled 2
  const f32 = k => new Float32Array(k), nDim = f32(maxNodes), nHot = f32(maxNodes), nGrey = f32(maxNodes), nRing = f32(maxNodes), lDim = f32(maxLinks), lWide = f32(maxLinks), wDim = f32(maxNodes), wHot = f32(maxNodes), wGrey = f32(maxNodes), wRing = f32(maxNodes), wL = f32(maxLinks), wW = f32(maxLinks);
  let round = false, arcs = new Uint8Array(maxLinks), polarOld = true; const polars = new Float32Array(maxNodes * 3), signs = []; let shelves = null, shelfPlace = null; const shelf = new Uint8Array(maxLinks); // shelf: 1 for a link that stays on its shelf of Layers, 2 for one that goes to another // arcs: 0 straight, else how long: 1 for each 60 degrees
  let easing = false, shrink = 1, wantShrink = 1, sizing = false, still = 1e9, posSeen = false, dirty = true, detail = true, framesDirty = true, labelT = 0, detailT = 0, shown = [], clock = 0, ms = 0, glyphs = 0, frames = [], pulses = [], cut_ = 0;
  const head = new THREE.Vector3(0, 1.5, 0), headL = new THREE.Vector3(), eye = new THREE.Quaternion(), lastHead = new THREE.Vector3(), lastEye = new THREE.Quaternion();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), localRay = new THREE.Ray(), upL = new THREE.Vector3(0, 1, 0);

  function setTheme(name) {
    theme = THEMES[name] || THEMES.dark; C = Object.fromEntries(Object.entries(theme).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, rgb(v)]));
    for (const [k, c] of [['uBg', C.bg], ['uZenith', C.zenith], ['uFloor', C.floor], ['uGrid', C.grid], ['uAccent', C.accent], ['uPulse', theme.dark ? WHITE : rgb('#0b4f4c')], ['uCoral', C.coral], ['uHalo', C.halo], ['uText', C.text], ['uLine', C.muted], ['uGreyNode', C.greyNode]]) u[k].value.set(...c);
    u.uDark.value = theme.dark; if (n) paintNodes(); retarget(true); dirty = framesDirty = true; shown = []; if (floors.length) setFloors(floors.map(({ y, rx, rz, color, label }) => ({ y, rx, rz, color, label })), slab.rotation.x);
  }
  function warm() { // letters every label may need, so no texture upload happens while the graph moves
    const ready = !document.fonts || document.fonts.check(`500 ${FS}px GXRoboto`);
    if (ready !== fontOk) { if (atlas.cells.size) atlas.reset(); fontOk = ready; }
    if (!ready) document.fonts.load(`500 ${FS}px GXRoboto`).then(f => { if (f.length && !fontOk) { warm(); if (n) paintNodes(); shown = []; dirty = true; } }).catch(() => {});
    for (let i = 32; i < 127; i++) atlas.glyph(String.fromCharCode(i)); for (const c of '…·×~') atlas.glyph(c);
    [...'0123456789+x'].forEach((c, i) => u.uDigit.value[i].set(...digit(c))); const d = atlas.glyph('0'); u.uCell.value.set(d.w, d.h);
    if (icons?.Pin) u.uPin.value.set(...atlas.icon('Pin').uv);
  }
  function digit(ch) { // the badge draws all its characters in cells as wide as that of 0
    const c = atlas.glyph(ch), w = atlas.glyph('0').w, [a, b, e, f] = c.uv, k = (e - a) * (w / c.w - 1) / 2; return [a - k, b, e + k, f];
  }
  function nodeColor(hex) { // navy and black categories lift a little on the dark page
    const c = rgb(hex); return theme.dark && luma(c) < 0.28 ? mix(c, WHITE, 0.16) : c;
  }
  function paintNodes() {
    colors = nodes.map((d, i) => {
      const st = look(d) || {}, name = st.icon && icons?.[st.icon] ? st.icon : null, c = nodeColor(st.color || '#7f7f7f'), at = cell(i, 0), to = cell(i, 1);
      const art = name ? atlas.icon(name) : atlas.letter(String(st.letter || d.category || '?')[0].toUpperCase());
      NT.data.set(c, at); NT.data[at + 3] = (st.ink === '#303030' ? 1 : 0) + (d.kind === 'group' ? 4 : st.ring === 'dashed' ? 2 : 0); if (art) NT.data.set(art.uv, to);
      base[i] = BASE_RADIUS * Math.max(0.2, st.size || 1); return st.color || '#7f7f7f';
    });
    NT.tex.needsUpdate = true;
  }
  /** Other colours for a while: one hex colour or null for each node. null: their own. */
  let tinted = false; function tint(list) { if (!list && !tinted) return; tinted = !!list; for (let i = 0; i < n; i++) NT.data.set(nodeColor(list?.[i] || colors[i] || '#7f7f7f'), cell(i, 0)); NT.tex.needsUpdate = true; }
  function clip(s, k = 26) { s = String(s ?? '').replace(/\s+/g, ' ').trim(); const a = [...s]; if (a.length <= k) return s; return /[/:×]/.test(s) ? a.slice(0, k - 17).join('') + '…' + a.slice(-15).join('') : a.slice(0, k - 1).join('').trimEnd() + '…'; }
  function splitType(t) { // MEMBER_OF_EC2_SECURITY_GROUP takes two lines, or it would be wider than most links are long
    if (t.length < 17) return [t]; let at = -1; for (let i = 0; i < t.length; i++) if (t[i] === '_' && (at < 0 || Math.abs(i - t.length / 2) < Math.abs(at - t.length / 2))) at = i; return at < 0 ? [t] : [t.slice(0, at + 1), t.slice(at + 1)];
  }

  function setGraph(g) {
    const before = new Map(nodes.map((x, i) => [x.id, i])), links = new Map(curves.map((c, k) => [c.key, k])), old = { pos: pos.slice(0, n * 3), rad: rad.slice(0, n), dim: nDim.slice(0, n), grey: nGrey.slice(0, n), ring: nRing.slice(0, n), lDim: lDim.slice(0, m), lWide: lWide.slice(0, m) }; warm();
    nodes = g.nodes.slice(0, maxNodes); n = nodes.length; curves = g.curves.slice(0, maxLinks); m = curves.length; cut_ = g.nodes.length - n + g.curves.length - m; pairs = g.pairs || []; groups = g.groups || []; look = g.look || (() => ({})); always = !!g.always; round = !!g.round; u.uRound.value = round ? 1 : 0; u.uPlain.value = g.plain ? 1 : 0; structure++;
    const caption = g.caption || (d => d.caption || d.category); names = nodes.map(d => clip(caption(d), round ? 44 : 26)); subs = nodes.map(d => d.kind === 'group' ? `${d.count} nodes${d.mixed ? ', mixed' : ''}` : d.kind === 'hub' ? 'Not on the canvas' : clip(d.category));
    paintNodes(); for (const s of names) atlas.line(s); for (const c of curves) if (c.label) atlas.line(c.label);
    for (let i = 0; i < n; i++) {
      const was = before.get(nodes[i].id); rad[i] = was === undefined ? base[i] * shrink : old.rad[was]; nHot[i] = 0; nDim[i] = was === undefined ? 0 : old.dim[was]; nGrey[i] = was === undefined ? 0 : old.grey[was]; nRing[i] = was === undefined ? 0 : old.ring[was]; if (was !== undefined) for (let q = 0; q < 3; q++) pos[i * 3 + q] = old.pos[was * 3 + q];
    }
    for (let k = 0; k < m; k++) {
      const c = curves[k], at = cell(k, 0), was = links.get(c.key); LT.data[at] = c.a; LT.data[at + 1] = c.b; LT.data[at + 2] = bend(c); LT.data[at + 3] = c.slots || 1;
      lDim[k] = was === undefined ? 1 : old.lDim[was]; lWide[k] = was === undefined ? 1 : old.lWide[was]; // new links come out of the haze
    }
    tagged = []; curves.forEach((c, k) => { if (c.labelAlways && c.label) tagged.push(k); });
    shelves = null; shelf.fill(0); polarOld = true; arcs.fill(0); LT.tex.needsUpdate = true; state = { ...EMPTY }; sums = 0; hoverNode = hoverCurve = hoverFrame = -1; picked = []; pickedCurves = []; off.fill(0); offLink.fill(0); pulses = [];
    frames = groups.map((x, i) => ({ x, i, members: [], slot: -1, w: 0, on: false, name: clip(x.caption, 34) })).filter(f => f.x.open).slice(0, FRAMES);
    const index = new Map(nodes.map((d, i) => [d.id, i])); frames.forEach((f, k) => { f.slot = k; f.members = f.x.members.map(id => index.get(id)).filter(i => i !== undefined); atlas.line(`${f.name}  ×${f.x.count}`); }); frameMesh.visible = frames.length > 0; gg.instanceCount = frames.length;
    shown = []; tg.instanceCount = 0; labelT = 1; still = 0; posSeen = dirty = detail = framesDirty = sizing = true; upload(); retarget(false);
  }
  /** The shelves of Layers. of: the number of its shelf for each node, -1 for none, or null. front, back: how far out a link to another shelf runs in front when it is lit, and behind; for a graph that stands in front of the wearer only back counts, in metres. */
  function setShelves(of, front = 0, back = 0) {
    if (!of && !shelves) return; shelves = of; shelfPlace = [front, back]; placeShelves(); for (let k = 0; k < m; k++) { const c = curves[k], a = of?.[c.a] ?? -1, b = of?.[c.b] ?? -1; shelf[k] = a < 0 || b < 0 || c.a === c.b ? 0 : a === b ? 1 : 2; } detail = dirty = true; retarget(false);
  }
  let areas = null; /** Which district of the wall each node stands in. A link from one to another is only hinted at until somebody asks for it: hundreds of them would cover the names. */
  function setAreas(of) { if (!of && !areas) return; areas = of; retarget(false); }
  const placeShelves = () => { if (shelfPlace) u.uShelf.value.set(shelfPlace[0] * farther, shelfPlace[1] * (round ? farther : 1), 13 * DEG / farther); };
  /** The signed place of a curve in its fan, or its number among the loops of its node. Seen from the lower index, so opposite directions part. */
  function bend(c) { return c.loop || c.a === c.b ? c.slot || 0 : (c.slot - (c.slots - 1) / 2) * (c.a < c.b ? 1 : -1) || 0; }
  function upload() { for (let i = 0; i < n; i++) { const q = i * 4, p = i * 3; posData[q] = pos[p]; posData[q + 1] = pos[p + 1]; posData[q + 2] = pos[p + 2]; posData[q + 3] = off[i] & 1 ? 0 : rad[i]; } P.tex.needsUpdate = true; }
  function setPositions(p) { const k = Math.min(p.length, n * 3); for (let q = 0; q < k; q++) pos[q] = p[q]; if (farther !== 1) for (let q = 0; q + 2 < k; q += 3) bendWall(pos, q, farther); polarOld = true; upload(); still = 0; posSeen = dirty = framesDirty = true; }
  const roomOf = new Float32Array(maxNodes).fill(9); // round the wearer: how large each node may be before it touches another, or a link between two would be nowhere
  /** The most a type may grow: further away there is more room above and below it. */ const grow = () => (round ? GROW * Math.min(1.45, Math.sqrt(farther)) : GROW);
  function crowding() { // one factor for all nodes, so that sizes keep their meaning: as large as it goes while hardly any two touch
    const GROW = grow(); roomOf.fill(9); if (n < 2) return GROW; const room = new Float32Array(n).fill(GROW); let most = 0; for (let i = 0; i < n; i++) most = Math.max(most, base[i]);
    near(pos, n, most * 2.2 * GROW, (i, j) => { if (off[i] & 1 || off[j] & 1) return; const p = i * 3, q = j * 3, d = Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]) * 0.86 / (base[i] + base[j]); if (d < room[i]) room[i] = d; if (d < room[j]) room[j] = d; });
    if (round) roomOf.set(room); return Math.max(0.35, Math.min(GROW, room.sort()[Math.min(n - 1, Math.max(2, Math.floor(n * 0.08)))])); // two nodes put on top of each other do not make all others small
  }

  function sumOf(a, sum) { if (a) for (let i = 0; i < n; i++) if (a[i]) sum = sum * 31 + i + 1 | 0; return sum; }
  // Called every frame. Does nothing while nothing changed: every mask is compared by identity, and the two that are written in place by their sum.
  function setState(s) {
    let changed = false; for (const k of KEYS) if (k in s && (s[k] || null) !== state[k]) { state[k] = s[k] || null; changed = true; }
    const h = s.hover; if (h !== undefined) { const a = h?.node ?? -1, b = h?.curve ?? -1, c = h?.frame ?? -1; if (a !== hoverNode || b !== hoverCurve || c !== hoverFrame) { hoverNode = a < n ? a : -1; hoverCurve = b < m ? b : -1; hoverFrame = c; changed = framesDirty = true; } }
    const sum = sumOf(state.pinned, 7) * 31 + sumOf(state.peel, 11) | 0; if (sum !== sums) { sums = sum; changed = true; }
    if (!changed) return; let moved = false;
    for (let i = 0; i < n; i++) { const v = (state.hidden?.[i] ? 1 : 0) | (state.peel?.[i] ? 2 : 0); if (v !== off[i]) { off[i] = v; moved = true; } }
    for (let k = 0; k < m; k++) { const c = curves[k], v = state.curveHidden?.[k] || off[c.a] || off[c.b] ? 1 : 0; if (v !== offLink[k]) { offLink[k] = v; detail = true; } }
    if (moved) { upload(); detail = framesDirty = true; } retarget(false); dirty = framesDirty = true; labelT = 1;
  }
  /** Where every node and link wants to be: how faded, how wide, which ring, which color. */
  function retarget(now) {
    const { selNodes, halo, dim, selCurves, haloCurves, dimCurves, pathCurves, grey, curveGrey, pinned, badge, path, alone } = state; picked = []; pickedCurves = []; let dull = 0; u.uFront.value = path ? 5 : FRONT; /* nothing hides a node of a route */ uAway.value = alone ? 0.86 : 0;
    for (let i = 0; i < n; i++) { if (selNodes?.[i] && !off[i]) picked.push(i); if (dim?.[i]) dull++; }
    const few = picked.length <= 40, focus = dull > 0 && n - dull < n * 0.5;
    for (let i = 0; i < n; i++) {
      const sel = selNodes?.[i], hot = i === hoverNode, on = path?.[i], ring = sel ? 4 : hot ? 2 : on ? 3 : halo?.[i] ? 1 : 0, at = cell(i, 1);
      wDim[i] = dim?.[i] && !sel ? (alone ? 0.96 : path ? 0.88 : 0.8) : 0; /* alone: a route that nothing else may compete with */ wHot[i] = hot ? 1 : 0; wGrey[i] = grey?.[i] ? 1 : 0; wRing[i] = ring ? 1 : 0;
      ST.data[at] = badge ? Math.max(0, badge[i]) : 0; if (nodes[i].kind === 'group') ST.data[at] = -nodes[i].count; if (ring) ST.data[at + 3] = ring;
      ST.data[at + 1] = (pinned?.[i] && !grey?.[i] ? 1 : 0) + (ring ? 2 : 0) + (hot || on || sel && few || focus && !dim[i] ? 4 : 0); // 2 keeps it out of the haze, 4 draws it in front
    }
    const thin = m > 2200 ? 0.54 : 0.44, many = haloCurves ? haloCurves.reduce((a, b) => a + b, 0) > 40 : false;
    for (let k = 0; k < m; k++) {
      const c = curves[k], sel = selCurves?.[k], hot = k === hoverCurve, route = path && path[c.a] && path[c.b] && pathCurves?.[k], own = c.coral ? C.coral : linkColor(c.color); if (sel && !offLink[k]) pickedCurves.push(k);
      let col = own, d = c.coral ? 0 : 0.12, w = 1, flow = 0;
      if (curveGrey?.[k]) { col = C.greyLink; d = 0; } else if (pathCurves?.[k]) { col = route ? C.accent : C.coral; d = 0; w = route ? 1.9 : 1.3; flow = route ? 1 : 0; }
      if (haloCurves?.[k] && !curveGrey?.[k]) { if (!pathCurves?.[k]) col = c.coral ? C.coral : mix(own, C.bright, many ? 0.35 : 0.7); d = 0; w = Math.max(w, many ? 1.15 : 1.35); }
      if (dimCurves?.[k]) d = haloCurves?.[k] ? 0.66 : 0.86; if (hot) { const beside = path && !pathCurves?.[k]; col = c.coral ? C.coral : beside ? mix(own, C.bright, 0.4) : C.bright; d = beside ? 0.3 : 0; w = beside ? 1.2 : 1.8; flow = beside ? 0 : 1; } /* next to a route nothing is brighter than the route */ if (sel) { col = C.accent; d = 0; w = 1.9; flow = 1; }
      else if (shelf[k] && !hot && !haloCurves?.[k] && !pathCurves?.[k]) { d = Math.max(d, shelf[k] > 1 ? 0.72 : 0.42); w = Math.min(w, shelf[k] > 1 ? 0.6 : 0.8); } // the shelves are what one sees first
      else if (arcs[k] && !hot && !haloCurves?.[k] && !pathCurves?.[k] ) { const apart = areas && areas[c.a] !== areas[c.b]; d = Math.max(d, apart ? 0.86 : thin + (areas ? 0.1 : 0) + 0.03 * Math.min(4, arcs[k])); w = Math.min(w, apart ? 0.45 : areas ? 0.6 : 0.7); } // a long one is there, and does not cover the rest
      wL[k] = d; wW[k] = w / Math.max(1, Math.sqrt((c.width || 1) / 1.5)); FT.data[k * 4 + 2] = flow; FT.data[k * 4 + 3] = (c.dashed ? 1 : 0) + shelf[k] * 2; const at = cell(k, 1); LT.data[at] = col[0]; LT.data[at + 1] = col[1]; LT.data[at + 2] = col[2]; LT.data[at + 3] = c.width || 1;
    }
    LT.tex.needsUpdate = true; if (now) { lWide.set(wW); lDim.set(wL); } easing = true; ease(now ? 1 : 0);
  }
  function linkColor(hex) { const c = rgb(hex || '#7a7a7a'); return Math.max(...c) - Math.min(...c) < 0.06 ? C.link : theme.dark && luma(c) < 0.3 ? mix(c, WHITE, 0.25) : c; }
  let left = 0; function go(a, w, i, k) { const d = w[i] - a[i]; if (d < 0.004 && d > -0.004) a[i] = w[i]; else { a[i] += d * k; left++; } }
  function ease(k) {
    left = 0; const S = ST.data, F_ = FT.data;
    for (let i = 0; i < n; i++) { go(nDim, wDim, i, k); go(nHot, wHot, i, k); go(nGrey, wGrey, i, k); go(nRing, wRing, i, k); const at = cell(i, 0); S[at] = nDim[i]; S[at + 1] = nGrey[i]; S[at + 3] = nHot[i]; const to = at + W * 4; S[to + 2] = nRing[i]; }
    for (let i = 0; i < m; i++) { go(lDim, wL, i, k); go(lWide, wW, i, k); F_[i * 4] = lDim[i]; F_[i * 4 + 1] = lWide[i]; }
    ST.tex.needsUpdate = FT.tex.needsUpdate = true; easing = left > 0;
  }

  // ---------- which shape for which node and link ----------
  const far = f32(Math.max(maxNodes, maxLinks)), sorted = f32(Math.max(maxNodes, maxLinks)), put = (d, i) => { d.index.array[d.k++] = i; };
  function limit(k, all, some) { if (k <= all) return Infinity; const a = sorted.subarray(0, k); a.sort(); return a[some - 1]; } // k distances are in sorted
  function chooseDetail() {
    detail = false; let k = 0; for (const key in D) D[key].k = 0; graph.updateWorldMatrix(true, false); headL.copy(head).applyMatrix4(m1.copy(graph.matrixWorld).invert());
    const gap = i => { const x = pos[i * 3] - headL.x, y = pos[i * 3 + 1] - headL.y, z = pos[i * 3 + 2] - headL.z; return x * x + y * y + z * z; };
    for (let i = 0; i < n; i++) if (!off[i]) sorted[k++] = far[i] = gap(i); const nodeCut = limit(k, ALL_NODES, NEAR_NODES);
    for (let i = 0; i < n; i++) if (off[i] === 2) put(D.peeled, i); else if (!off[i]) put(far[i] <= nodeCut ? D.node : D.farNode, i);
    if (round) spans(); tally.nodes = tally.links = tally.loops = tally.merged = 0; for (let i = 0; i < n; i++) if (!off[i] && rad[i] > 0) tally.nodes++;
    for (let i = 0; i < n; i++) far[i] = gap(i); k = 0; for (let j = 0; j < m; j++) if (!offLink[j]) sorted[k++] = far[curves[j].a] + far[curves[j].b]; const linkCut = limit(k, ALL_LINKS, NEAR_LINKS);
    for (let j = 0; j < m; j++) { if (offLink[j]) continue; const c = curves[j]; count(c); if (arcs[j]) { put(arcs[j] > 1 ? D.longArc : D.arc, j); continue; } const close = far[c.a] + far[c.b] <= linkCut, straight = LT.data[cell(j, 0) + 2] === 0 && c.a !== c.b && !c.dashed && shelf[j] < 2; put(straight ? close ? D.line : D.farLine : close || c.dashed || c.a === c.b ? D.bent : D.farBent, j); }
    for (const key in D) { const d = D[key]; d.geo.instanceCount = d.k; d.mesh.visible = d.k > 0; d.index.clearUpdateRanges(); d.index.addUpdateRange(0, d.k); d.index.needsUpdate = true; }
    const says = `${tally.nodes}/${tally.links}/${tally.loops}/${tally.merged}`; if (says !== told_) { told_ = says; tally.version++; }
  }
  /** What the picture really shows: a node or a link that is hidden, that did not fit in, or that lies between two nodes that touch is not in it. */
  const tally = { nodes: 0, links: 0, loops: 0, merged: 0, version: 0 }; let told_ = '';
  function count(c) {
    if (c.a === c.b) tally.loops += c.ids?.length || 1; else { const a = c.a * 3, b = c.b * 3, x = pos[a] - pos[b], y = pos[a + 1] - pos[b + 1], z = pos[a + 2] - pos[b + 2]; if (Math.sqrt(x * x + y * y + z * z) < (rad[c.a] + rad[c.b]) * 1.04 + 0.0039) return; }
    const k = c.ids?.length || 1; tally.links += k; if (k > 1) tally.merged += k;
  }
  function polarNow() { if (!polarOld) return; polarOld = false; for (let i = 0; i < n * 3; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2], r = Math.sqrt(x * x + y * y + z * z) || 1e-6; polars[i] = Math.atan2(x, -z); polars[i + 1] = Math.asin(Math.max(-1, Math.min(1, y / r))); polars[i + 2] = r; } }
  /** Which links go along the wall, and how long they are. The shader decides the same way. */
  function spans() {
    let other = false; polarNow(); for (let k = 0; k < m; k++) {
      const c = curves[k], a = c.a * 3, b = c.b * 3; let v = 0; if (a !== b && (shelf[k] > 1 || pos[a] * pos[b] + pos[a + 1] * pos[b + 1] + pos[a + 2] * pos[b + 2] < ARC * polars[a + 2] * polars[b + 2])) v = 1 + Math.min(4, Math.floor(Math.hypot(polars[a] - polars[b], polars[a + 1] - polars[b + 1]) / (60 * DEG)));
      if (v !== arcs[k]) { arcs[k] = v; other = true; }
    } if (other) retarget(false);
  }

  // ---------- the line of a link, as the shader draws it, in graph space ----------
  const line = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, cx: 0, cy: 0, cz: 0, loop: false, R: 0, xx: 0, xy: 0, xz: 0, yx: 0, yy: 0, yz: 0, arc: false, cable: false, p: 0, q: 0, bx_: 0, by_: 0, deep: 0 };
  function aim(k) { // false when it is too short to be drawn
    const c = curves[k], a = c.a * 3, b = c.b * 3, L = line, off_ = LT.data[cell(k, 0) + 2]; L.ax = pos[a]; L.ay = pos[a + 1]; L.az = pos[a + 2]; L.bx = pos[b]; L.by = pos[b + 1]; L.bz = pos[b + 2]; L.loop = c.a === c.b; L.arc = arcs[k] > 0; L.cable = shelf[k] > 1; const h_ = Math.max(0, Math.min(1, (lDim[k] - 0.2) / 0.35)), hide = h_ * h_ * (3 - 2 * h_);
    if (L.arc) {
      polarNow(); L.p = a; L.q = b; const dx = polars[b] - polars[a], dy = polars[b + 1] - polars[a + 1], l = Math.max(1e-4, Math.hypot(dx, dy)), r = (polars[a + 2] + polars[b + 2]) / 2, w = (dx < 0 ? -1 : 1) * (polars[a + 1] + polars[b + 1] < 2 * ARC_MID ? -0.7 : 1) * Math.min(ARC_MOST, ARC_BOW * l) + off_ * Math.min(FAN / r, FAN_MOST * l / Math.max(1, c.slots - 1)); L.bx_ = -dy / l * w; L.by_ = dx / l * w; L.deep = Math.min(ARC_DEEP, l * 0.05) * r;
      if (L.cable) { const S = u.uShelf.value, m_ = (polars[a] + polars[b]) / 2; L.bx_ = (Math.round(m_ / S.z) * S.z - m_) * BUNDLE * hide + off_ * 0.008; L.by_ = 0; L.deep = S.x + (S.y - S.x) * hide - r; } else if (shelf[k]) { L.bx_ = 0; L.by_ = Math.min(LIE, 0.08 * l) + off_ * 0.006; L.deep = 0; } return true;
    }
    if (L.loop) {
      const f = v1.set(headL.x - L.ax, headL.y - L.ay, headL.z - L.az).normalize(), r = v2.crossVectors(upL, f); if (r.length() < 0.02) r.set(1, 0, 0).transformDirection(m1); r.normalize(); const up = v3.crossVectors(f, r), h = Math.SQRT1_2, ra = rad[c.a] * 1.04 + 0.0012;
      L.R = ra * (LOOP_R + LOOP_STEP * off_); const D_ = ra * LOOP_IN + L.R, ox = (up.x - r.x) * h, oy = (up.y - r.y) * h, oz = (up.z - r.z) * h; L.cx = L.ax + ox * D_; L.cy = L.ay + oy * D_; L.cz = L.az + oz * D_; L.xx = -ox; L.xy = -oy; L.xz = -oz; L.yx = (r.x + up.x) * h; L.yy = (r.y + up.y) * h; L.yz = (r.z + up.z) * h; return true;
    }
    const dx = L.bx - L.ax, dy = L.by - L.ay, dz = L.bz - L.az, len = Math.sqrt(dx * dx + dy * dy + dz * dz), mx = (L.ax + L.bx) / 2, my = (L.ay + L.by) / 2, mz = (L.az + L.bz) / 2; L.cx = mx; L.cy = my; L.cz = mz; if (len < rad[c.a] + rad[c.b] + 0.003) return false; if (L.cable) { v1.set(mx - headL.x, my - headL.y, mz - headL.z).addScaledVector(upL, -((mx - headL.x) * upL.x + (my - headL.y) * upL.y + (mz - headL.z) * upL.z)).normalize().multiplyScalar(u.uShelf.value.y * hide); L.cx += v1.x; L.cy += v1.y; L.cz += v1.z; } if (!off_) return true;
    const hx = headL.x - mx, hy = headL.y - my, hz = headL.z - mz, sx = dy * hz - dz * hy, sy = dz * hx - dx * hz, sz = dx * hy - dy * hx, l = Math.sqrt(sx * sx + sy * sy + sz * sz); if (l < 1e-6) return true;
    const w = off_ * Math.min(FAN, FAN_MOST * len / Math.max(1, c.slots - 1)) * 2 / l; L.cx += sx * w; L.cy += sy * w; L.cz += sz * w; return true;
  }
  function pointAt(t, out) {
    const L = line; if (L.arc) { let k = 4 * t * (1 - t); if (L.cable) k = 1 - (1 - k) * (1 - k); const az = polars[L.p] + (polars[L.q] - polars[L.p]) * t + L.bx_ * k, el = polars[L.p + 1] + (polars[L.q + 1] - polars[L.p + 1]) * t + L.by_ * k, r = polars[L.p + 2] + (polars[L.q + 2] - polars[L.p + 2]) * t + L.deep * k, c = Math.cos(el) * r; return out.set(Math.sin(az) * c, Math.sin(el) * r, -Math.cos(az) * c); }
    if (L.loop) { const a = t * Math.PI * 2, c = Math.cos(a) * L.R, s = Math.sin(a) * L.R; return out.set(L.cx + L.xx * c + L.yx * s, L.cy + L.xy * c + L.yy * s, L.cz + L.xz * c + L.yz * s); }
    const w = 1 - t, p = w * w, q = 2 * w * t, r = t * t; return out.set(L.ax * p + L.cx * q + L.bx * r, L.ay * p + L.cy * q + L.by * r, L.az * p + L.cz * q + L.bz * r);
  }
  function local() { graph.updateWorldMatrix(true, false); m1.copy(graph.matrixWorld).invert(); headL.copy(head).applyMatrix4(m1); upL.set(0, 1, 0).transformDirection(m1); }
  /** A point on link k in the world: 0.5 is its middle, where its caption stands. */
  function linkPoint(k, t = 0.5, out = new THREE.Vector3()) { if (!curves[k]) return null; local(); aim(k); return pointAt(t, out).applyMatrix4(graph.matrixWorld); }

  /** The lines of these links as the picture has them, in the space of the graph: `many` + 1 points for each, one after the other in out. */
  function linkPaths(list, many, out) { local(); let o = 0; for (const k of list) { aim(k); for (let i = 0; i <= many; i++, o += 3) { pointAt(i / many, v3); out[o] = v3.x; out[o + 1] = v3.y; out[o + 2] = v3.z; } } return out; }

  // ---------- picking, in graph space so a scaled graph needs no special case ----------
  function toLocal(ray) { local(); localRay.copy(ray).applyMatrix4(m1); return localRay; }
  function pickNode(ray, coneRad = 1.5 * DEG, sticky = -1) {
    if (!graph.visible) return -1; const { origin: o, direction: d } = toLocal(ray), wide = Math.tan(coneRad); let best = -1, score = 1;
    for (let i = 0; i < n; i++) {
      if (off[i]) continue; const x = pos[i * 3] - o.x, y = pos[i * 3 + 1] - o.y, z = pos[i * 3 + 2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t <= 0) continue;
      const l2 = x * x + y * y + z * z, reach = Math.max(rad[i] * 1.5, t * wide * 1.5); if (l2 - t * t > reach * reach) continue;
      const len = Math.sqrt(l2), ang = Math.acos(Math.min(1, t / len)), size = Math.asin(Math.min(1, rad[i] / len));
      const s = ang <= size ? -100 + len - (ST.data[cell(i, 1) + 1] >= 4 ? u.uFront.value : 0) : ang / Math.max(size + coneRad * 0.4, coneRad) * (i === sticky ? 0.7 : 1); if (s < score) { score = s; best = i; }
    }
    return best;
  }
  const PIECES = 10;
  function pickLink(ray, coneRad = 1 * DEG) { // the curve nearest to the ray. lastT: metres along it; lastU: 0 at the source, 1 at the target
    let best = -1, score = 1, T0 = 0, U0 = 0; api.lastT = 0; if (!graph.visible) return -1; const { origin: o, direction: d } = toLocal(ray), wide = Math.tan(coneRad);
    const seen = new Map(), onWall = r => { const key = Math.round(r * 12); let h = seen.get(key); if (h === undefined) { const b = o.x * d.x + o.y * d.y + o.z * d.z, q = b * b - (o.x * o.x + o.y * o.y + o.z * o.z) + r * r, t = q > 0 ? -b + Math.sqrt(q) : -1; h = null; if (t > 0) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; h = [Math.atan2(x, -z), Math.asin(Math.max(-1, Math.min(1, y / r)))]; } seen.set(key, h); } return h; };
    for (let k = 0; k < m; k++) {
      if (offLink[k]) continue; const c = curves[k], a = c.a * 3, b = c.b * 3, L = line, arc = arcs[k] > 0; let at = 0;
      if (arc) { // where the ray meets the wall says which piece of it could be the one. A faint one must be met more exactly, or there would be no empty place left to press
        polarNow(); const lit = k === hoverCurve || state.selCurves?.[k] || state.haloCurves?.[k] || state.pathCurves?.[k]; if (!lit && (state.dimCurves?.[k] || shelf[k] > 1)) continue; const h = onWall((polars[a + 2] + polars[b + 2]) / 2); if (!h) continue;
        const dx = polars[b] - polars[a], dy = polars[b + 1] - polars[a + 1], hx = h[0] - polars[a], hy = h[1] - polars[a + 1], l2 = dx * dx + dy * dy || 1e-9, u_ = shelf[k] > 1 && Math.abs(dy) > 0.02 ? Math.max(0, Math.min(1, hy / dy)) : Math.max(0, Math.min(1, (hx * dx + hy * dy) / l2)), miss = Math.abs(hx * dy - hy * dx) / Math.sqrt(l2); if (miss > ARC_MOST + 0.15) continue; aim(k);
        let w = 4 * u_ * (1 - u_); if (L.cable) w = 1 - (1 - w) * (1 - w); const ex = hx - dx * u_ - L.bx_ * w, ey = hy - dy * u_ - L.by_ * w; if (ex * ex + ey * ey > (wide * 2 + 0.05) ** 2) continue; at = Math.max(0.03, Math.min(0.97, u_));
      } else { // far from the ray: most of them
        const mx = (pos[a] + pos[b]) / 2 - o.x, my = (pos[a + 1] + pos[b + 1]) / 2 - o.y, mz = (pos[a + 2] + pos[b + 2]) / 2 - o.z, ex = pos[b] - pos[a], ey = pos[b + 1] - pos[a + 1], ez = pos[b + 2] - pos[a + 2], half = Math.sqrt(ex * ex + ey * ey + ez * ez) / 2, t = mx * d.x + my * d.y + mz * d.z, r = half * 1.3 + (c.a === c.b ? 0.25 : 0.03) + Math.max(0, t) * wide; if (mx * mx + my * my + mz * mz - t * t > r * r) continue;
      }
      if (!arc && !aim(k)) continue; const cone = arc && !(k === hoverCurve || state.selCurves?.[k] || state.haloCurves?.[k]) ? wide * 0.35 : wide, straight = arc || !L.loop && !L.cable && LT.data[cell(k, 0) + 2] === 0, parts = straight ? 1 : PIECES, thick = TUBE * (c.width || 1), len = L.loop ? 1 : Math.hypot(L.bx - L.ax, L.by - L.ay, L.bz - L.az), from = arc ? Math.max(0, at - 0.03) : L.loop ? 0.12 : rad[c.a] / len, to = arc ? at + 0.03 : L.loop ? 0.88 : 1 - rad[c.b] / len;
      pointAt(from, v1); for (let q = 1; q <= parts; q++) {
        const u0 = from + (to - from) * (q - 1) / parts, u1 = from + (to - from) * q / parts; pointAt(u1, v2);
        let ex = v2.x - v1.x, ey = v2.y - v1.y, ez = v2.z - v1.z; const l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9; ex /= l; ey /= l; ez /= l; const wx = v1.x - o.x, wy = v1.y - o.y, wz = v1.z - o.z, ed = ex * d.x + ey * d.y + ez * d.z, we = wx * ex + wy * ey + wz * ez, wd = wx * d.x + wy * d.y + wz * d.z, q2 = 1 - ed * ed;
        const s = Math.max(0, Math.min(l, q2 < 1e-6 ? l / 2 : (ed * wd - we) / q2)), t = wd + s * ed; v1.copy(v2); if (t <= 0.02) continue;
        const g = Math.max(0, Math.hypot(wx + ex * s - d.x * t, wy + ey * s - d.y * t, wz + ez * s - d.z * t) - thick) / t; if (g > cone) continue;
        const v = g / cone * (k === hoverCurve || state.selCurves?.[k] ? 0.8 : wL[k] > 0.4 ? 1.8 : 1) + t * 0.05; if (v < score) { score = v; best = k; T0 = t; U0 = u0 + (u1 - u0) * s / l; }
      }
    }
    if (best >= 0) { api.lastT = v1.copy(d).multiplyScalar(T0).add(o).applyMatrix4(graph.matrixWorld).distanceTo(ray.origin); api.lastU = U0; }
    return best;
  }
  /** The number at the upper right of a node, in the world. */
  function badgePoint(i, out = new THREE.Vector3()) {
    local(); out.fromArray(pos, i * 3); const f = v1.copy(headL).sub(out).normalize(), r = v2.crossVectors(upL, f); if (r.length() < 0.02) r.set(1, 0, 0).transformDirection(m1); r.normalize(); const up = v3.crossVectors(f, r), k = rad[i]; return out.addScaledVector(r, k * 0.8).addScaledVector(up, k * 0.76).addScaledVector(f, k * 0.3).applyMatrix4(graph.matrixWorld);
  }
  /** The badge of the hovered or a selected node: only those two can be pulled. coneRad is half of 2.5 degrees. Index of the node, or -1. */
  function pickBadge(ray, coneRad = 1.25 * DEG) {
    if (!graph.visible) return -1; let best = -1, least = coneRad; const test = i => { if (i < 0 || off[i] || state.grey?.[i] || !(ST.data[cell(i, 1)] > 0)) return; badgePoint(i, badgeAt); const t = badgeAt.sub(ray.origin).dot(ray.direction), a = t > 0 ? Math.acos(Math.min(1, t / badgeAt.length())) : 9; if (a < least) { least = a; best = i; } };
    test(hoverNode); for (let k = 0; k < picked.length && k < 40; k++) if (picked[k] !== hoverNode) test(picked[k]); return best;
  }
  const badgeAt = new THREE.Vector3();

  // ---------- open groups ----------
  const PAD = 0.042, basis = { r: new THREE.Vector3(), u: new THREE.Vector3(), f: new THREE.Vector3(), c: new THREE.Vector3() };
  function placeFrames() { // each turns toward the head, stands at the middle of its members and is as large as they need
    framesDirty = false; if (!frames.length) return; local(); const s = v2.setFromMatrixScale(graph.matrixWorld).x;
    for (const F0 of frames) {
      const { r, u: up, f, c } = basis, k = F0.slot; let q = 0; c.set(0, 0, 0); for (const i of F0.members) if (!off[i]) { c.x += pos[i * 3]; c.y += pos[i * 3 + 1]; c.z += pos[i * 3 + 2]; q++; }
      F0.on = q > 0; const slot = (maxNodes + k) * 4; if (!q) { B.right.setXYZ(k, 0, 0, 0); posData[slot + 3] = 0; continue; } c.divideScalar(q);
      f.copy(headL).sub(c).normalize(); r.crossVectors(upL, f); if (r.length() < 0.02) r.set(1, 0, 0).transformDirection(m1); r.normalize(); up.crossVectors(f, r); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const i of F0.members) { if (off[i]) continue; v1.fromArray(pos, i * 3).sub(c); const x = v1.dot(r), y = v1.dot(up), R = rad[i]; x0 = Math.min(x0, x - R); x1 = Math.max(x1, x + R); y0 = Math.min(y0, y - R - 0.037); y1 = Math.max(y1, y + R); }
      x0 -= PAD; x1 += PAD; y0 -= PAD; y1 += PAD; c.addScaledVector(r, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2); const w = (x1 - x0) / 2, h = (y1 - y0) / 2, sel = state.selFrames?.[F0.i], hot = hoverFrame === F0.i, col = sel ? C.accent : hot ? C.text : C.muted;
      B.mid.setXYZ(k, c.x, c.y, c.z); B.right.setXYZ(k, r.x * w, r.y * w, r.z * w); B.up.setXYZ(k, up.x * h, up.y * h, up.z * h); B.color.setXYZW(k, col[0], col[1], col[2], sel ? 2 : hot ? 1.6 : 1);
      posData[slot] = c.x + up.x * h; posData[slot + 1] = c.y + up.y * h; posData[slot + 2] = c.z + up.z * h; posData[slot + 3] = 0.001;
    }
    P.tex.needsUpdate = true; for (const a of boxes) a.needsUpdate = true;
  }
  /** The edge or the name of an open group: its place in groups, or -1. lastT as for a link. */
  function pickFrame(ray, coneRad = 1 * DEG) {
    if (!graph.visible || !frames.length) return -1; if (framesDirty) placeFrames(); const { origin: o, direction: d } = toLocal(ray), scale = v3.setFromMatrixScale(graph.matrixWorld).x; let best = -1, T0 = Infinity;
    for (const F0 of frames) {
      if (!F0.on) continue; const k = F0.slot; basis.c.fromBufferAttribute(B.mid, k); basis.r.fromBufferAttribute(B.right, k); basis.u.fromBufferAttribute(B.up, k); const w = basis.r.length(), h = basis.u.length(); basis.r.divideScalar(w); basis.u.divideScalar(h); basis.f.crossVectors(basis.r, basis.u);
      const t = basis.c.sub(o).dot(basis.f) / d.dot(basis.f); if (!(t > 0.02) || t >= T0) continue; v1.copy(d).multiplyScalar(t).sub(basis.c); const x = v1.dot(basis.r), y = v1.dot(basis.u), tol = Math.max(0.006, t * coneRad), dx = Math.abs(x) - w, dy = Math.abs(y) - h, em = EM * t;
      const edge = Math.abs(Math.max(dx, dy)) < tol && dx < tol && dy < tol, name = Math.abs(x) < F0.w / 2 * em + tol && y > h - tol && y < h + 1.7 * em + tol; if (edge || name) { best = F0.i; T0 = t; }
    }
    if (best >= 0) api.lastT = T0 * scale; return best;
  }

  // ---------- strokes, strands, brush. Points are [x, y, z] in the world ----------
  let segments = 0; const segment = (a, b, c, w) => { if (segments >= SEGMENTS) return; const k = segments++; K.from.setXYZ(k, a[0], a[1], a[2]); K.to.setXYZ(k, b[0], b[1], b[2]); K.color.setXYZW(k, c[0], c[1], c[2], w); };
  function flush() { strokeMesh.visible = segments > 0; sg.instanceCount = segments; for (const a of strokes) { a.clearUpdateRanges(); a.addUpdateRange(0, segments * a.itemSize); a.needsUpdate = true; } }
  /** The outline of a lasso, or null. A thin line back to the start shows how the loop will close. */
  function setStroke(points, { closed = false, edge = false } = {}) {
    segments = 0; const k = points?.length || 0, c = edge ? C.coral : C.accent, skip = Math.max(1, Math.ceil(k / (SEGMENTS - 40)));
    for (let i = skip; i < k; i += skip) segment(points[i - skip], points[i], c, 0.0022); if (k > 2) { const a = points[k - 1], b = points[0]; if (closed) segment(a, b, c, 0.0022); else { const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), q = Math.min(36, Math.ceil(l / 0.05)); for (let i = 0; i < q; i++) { const at = t => [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t); segment(at(i / q), at((i + 0.5) / q), c, 0.0012); } } } flush();
  }
  /** The strands of a badge pull: [{ from, to, on }], or null. */
  function setStrands(list) { segments = 0; for (const s of list || []) segment(s.from, s.to, s.on ? C.accent : C.muted, s.on ? 0.004 : 0.0018); flush(); }
  /** The ball of the brush: { point, radius, erase }, or null. */
  function setBrush(b) { ballMesh.visible = !!b; if (!b) return; ballMesh.position.set(...b.point); ballMesh.scale.setScalar(b.radius); ballMesh.material.uniforms.tint.value.set(...(b.erase ? C.coral : C.accent)); }

  // ---------- minimap ----------
  /**
   * The whole graph as seen from the head, for a small map: { version, n, xy, color, show, pairs, box, at }. xy: two numbers per node,
   * -1..1 across the longer side, y up. color: '#rrggbb' per node. show: 0 for nodes that are not drawn, 2 for greyed ones. pairs: [{ a, b }].
   * box: { x, y, w, h }, middle and half sizes of what fills the view. at(x, y): the graph-local point behind a spot of the map.
   * The same arrays are used again by the next call.
   */
  const mini = { version: 0, n: 0, xy: f32(maxNodes * 2), color: [], show: new Uint8Array(maxNodes), pairs: [], box: { x: 0, y: 0, w: 1, h: 1 }, at: null }, flat = { o: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3(), x: 0, y: 0, s: 1 };
  mini.at = (x, y) => { const p = v1.copy(flat.o).addScaledVector(flat.r, x * flat.s + flat.x).addScaledVector(flat.u, y * flat.s + flat.y); return [p.x, p.y, p.z]; };
  function minimap({ halfWidth = 32 * DEG, halfHeight = 26 * DEG } = {}) {
    local(); const { o, r, u: up } = flat, f = v3; let k = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; o.set(0, 0, 0); for (let i = 0; i < n; i++) if (!(off[i] & 1)) { o.x += pos[i * 3]; o.y += pos[i * 3 + 1]; o.z += pos[i * 3 + 2]; k++; } if (k) o.divideScalar(k);
    f.copy(headL).sub(o); if (f.length() < 1e-4) f.set(0, 0, 1); f.normalize(); r.crossVectors(upL, f); if (r.length() < 0.02) r.set(1, 0, 0); r.normalize(); up.crossVectors(f, r);
    for (let i = 0; i < n; i++) { const x = pos[i * 3] - o.x, y = pos[i * 3 + 1] - o.y, z = pos[i * 3 + 2] - o.z, a = x * r.x + y * r.y + z * r.z, b = x * up.x + y * up.y + z * up.z; mini.xy[i * 2] = a; mini.xy[i * 2 + 1] = b; mini.show[i] = off[i] & 1 ? 0 : state.grey?.[i] ? 2 : 1; if (off[i] & 1) continue; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
    if (!k) { x0 = y0 = -1; x1 = y1 = 1; } flat.x = (x0 + x1) / 2; flat.y = (y0 + y1) / 2; const s = flat.s = Math.max((x1 - x0) / 2, (y1 - y0) / 2, 0.05) * 1.06; for (let i = 0; i < n; i++) { mini.xy[i * 2] = (mini.xy[i * 2] - flat.x) / s; mini.xy[i * 2 + 1] = (mini.xy[i * 2 + 1] - flat.y) / s; }
    const g = v1.set(0, 0, -1).applyQuaternion(eye).transformDirection(m1), depth = v2.copy(headL).sub(o).dot(f), t = depth / Math.max(0.15, -g.dot(f)); v2.copy(headL).addScaledVector(g, t).sub(o); // where the gaze meets the plane through the middle of the graph
    mini.box.x = (v2.dot(r) - flat.x) / s; mini.box.y = (v2.dot(up) - flat.y) / s; mini.box.w = Math.tan(halfWidth) * Math.abs(depth) / s; mini.box.h = Math.tan(halfHeight) * Math.abs(depth) / s; mini.version = structure; mini.n = n; mini.color = colors; mini.pairs = pairs; return mini;
  }

  // ---------- labels ----------------------------------------------------------------------
  let EM = 1.12 * DEG, EM_LINK = 0.92 * DEG; const CARDS = 6, SMALL = 0.8, ROUTE = 1.35; // Settings scale both
  const scr = f32(maxNodes * 4), rank = f32(maxNodes); // x, y, angular radius, distance, as seen from the head
  // Nodes by where they stand in the view, so a label is only tested against those around it.
  const GX = 30, GY = 26, GS = 0.11, first = new Int32Array(GX * GY), next = new Int32Array(maxNodes), column = x => Math.max(0, Math.min(GX - 1, Math.floor(x / GS + GX / 2))), row = y => Math.max(0, Math.min(GY - 1, Math.floor(y / GS + GY / 2))); const cells = Array.from({ length: GX * GY }, () => []); let widest = 0;
  // A caption faces the head, so away from the middle of the view it is seen at a slant and wider, as the shader turns it. b[4] of a box: its rise for each unit to the right.
  const slant = { wide: 1, rise: 0 }, up_ = new THREE.Vector3(), g_v = new THREE.Vector3(), r_v = new THREE.Vector3();
  function slantAt(x, y) { const L = Math.hypot(x, y, 1), s = Math.max(0, Math.min(1, (1 / L - 0.55) / 0.3)), k = 0.85 * s * s * (3 - 2 * s), a = (1 - k) / L; r_v.crossVectors(up_, g_v.set(-x * a, -y * a, a + k)); const l = r_v.length(); if (l < 0.02) { slant.wide = 1; slant.rise = 0; return; } r_v.divideScalar(l); const dx = r_v.x + x * r_v.z; slant.wide = Math.max(0.3, dx); slant.rise = dx > 0.05 ? (r_v.y + y * r_v.z) / dx : 0; }
  const lean = (b, x) => (b[4] ? b[4] * (Math.max(b[0], Math.min(b[2], x)) - (b[0] + b[2]) / 2) : 0), leans = b => (b[4] ? Math.abs(b[4]) * (b[2] - b[0]) / 2 : 0);
  function around(b, visit) { const s = widest + leans(b), x1 = column(b[2] + widest), y0 = row(b[1] - s), y1 = row(b[3] + s); for (let x = column(b[0] - widest); x <= x1; x++) for (let y = y0; y <= y1; y++) for (let i = first[y * GX + x]; i >= 0; i = next[i]) if (visit(i) === false) return; }
  function project(p) { const d = p.applyMatrix4(graph.matrixWorld).sub(head).applyQuaternion(q1), z = -d.z; if (z < 0.05) return null; return [d.x / z, d.y / z, d.length()]; }
  function chooseLabels() {
    local(); q1.copy(eye).invert(); const scale = v2.setFromMatrixScale(graph.matrixWorld).x, { halo, pathCurves, path, tags, grey, curveGrey, selNodes, selCurves } = state; first.fill(-1); widest = 0;
    for (let i = 0; i < n; i++) {
      const q = i * 4; if (off[i]) { scr[q + 3] = -1; continue; } v1.fromArray(pos, i * 3).applyMatrix4(graph.matrixWorld).sub(head).applyQuaternion(q1); const z = -v1.z; if (z < 0.05) { scr[q + 3] = -1; continue; }
      const x = scr[q] = v1.x / z, y = scr[q + 1] = v1.y / z, r = scr[q + 2] = rad[i] * scale / z; scr[q + 3] = v1.length(); if (x < -1.8 || x > 1.8 || y < -1.6 || y > 1.6) continue; if (r > widest) widest = Math.min(0.5, r); const c = row(y) * GX + column(x); next[i] = first[c]; first[c] = i;
    }
    widest *= 1.3; const had = new Set(shown.map(l => l.key)), hadNode = new Set(shown.map(l => l.i)), out = [], named = new Set(), told = new Set(), typeCount = new Map(), cap = budget + (picked.length ? 10 : 0), one = picked.length + pickedCurves.length === 1;
    for (const l of cells) l.length = 0; // the boxes that are taken, by where they are in the view, as there can be hundreds
    up_.set(0, 1, 0).applyQuaternion(q1); const over = (b, m, f) => { const s = m + leans(b), x1 = column(b[2] + m), y0 = row(b[1] - s), y1 = row(b[3] + s); for (let x = column(b[0] - m); x <= x1; x++) for (let y = y0; y <= y1; y++) if (f(cells[y * GX + x])) return true; return false; };
    const taken = { push: b => { over(b, 0, l => void l.push(b)); } }, clear = (b, m = 0) => !over(b, m, l => { for (const o of l) if (b[0] - m < o[2] && b[2] + m > o[0]) { const x = (Math.max(b[0], o[0]) + Math.min(b[2], o[2])) / 2, d = lean(b, x) - lean(o, x); if (b[1] + d - m * 0.4 < o[3] && b[3] + d + m * 0.4 > o[1]) return true; } return false; });
    for (const o of signs) { const at = o.visible && project(v1.copy(o.position)); if (at) { const g = o.geometry.parameters, half = side => project(v1.set(side * g.width / 2 * o.scale.x, 0, 0).applyQuaternion(o.quaternion).add(o.position)), a = half(-1), c = half(1), h = g.height * o.scale.x * scale / at[2] / 2 * Math.hypot(at[0], at[1], 1); if (a && c && c[0] > a[0]) taken.push([a[0], at[1] - h, c[0], at[1] + h, (c[1] - a[1]) / (c[0] - a[0])]); } } // the names of the districts were there first
    // Nodes under a box: -1 when it may not go there, else how far it must come forward to pass in front of them.
    const room = (b, d, self, strict) => {
      let pull = 0;
      around(b, i => {
        if (i === self) return; const q = i * 4, z = scr[q + 3], r = scr[q + 2] * (selNodes?.[i] ? 1.3 : 1), x = scr[q], y = scr[q + 1] - lean(b, x), k = 0.95 * r; if (x + k < b[0] || x - k > b[2] || y + k < b[1] || y - k > b[3]) return;
        const near = halo?.[i] || selNodes?.[i], graze = x + r * 0.55 < b[0] || x - r * 0.55 > b[2] || y + r * 0.55 < b[1] || y - r * 0.55 > b[3];
        if (strict ? !graze : near && !graze) { pull = -1; return false; } pull = Math.max(pull, d - z + r * z * 1.3);
      });
      return pull < 0 ? -1 : Math.ceil(pull * 12) / 12;
    };
    const ahead = (b, d, self) => { // how far a label that must be read comes forward to pass in front of every node it crosses
      let pull = 0; around(b, i => { if (i === self) return; const q = i * 4, z = scr[q + 3], r = scr[q + 2], x = scr[q], y = scr[q + 1] - lean(b, x); if (x + r < b[0] || x - r > b[2] || y + r < b[1] || y - r > b[3]) return; pull = Math.max(pull, d - z + r * z * 1.3); });
      return Math.ceil(pull * 12) / 12;
    };
    const nodeLabel = (i, card, small = 1) => {
      if (grey?.[i] && !card || named.has(i) || !names[i]) return; const q = i * 4, d = scr[q + 3]; const must = !!tags?.[i], name = tags?.[i] ? `${tags[i]} ${names[i]}` : names[i]; if (d < 0 || out.length >= cap && !card && !must) return; const said = names[i].length > 24 ? names[i].slice(0, 14) : names[i]; if (!round && !card && !must && !selNodes?.[i] && !halo?.[i] && told.has(said)) return; /* the same name or hash again tells nothing */ const x = scr[q], y = scr[q + 1], r = scr[q + 2], sel = selNodes?.[i]; if (!card && (Math.abs(x) > 1.25 || Math.abs(y) > 1.1)) return;
      const line = atlas.line(name), sub = card ? atlas.line((i === hoverNode || nodes[i].fields) && api.about?.(i) || subs[i]) : null, h = card ? 2.45 : 1.15, w = Math.max(line.w, sub ? sub.w * 0.78 : 0) + (card ? 1.1 : 0.2), foot = y - r * (sel ? 1.42 : card ? 1.34 : halo?.[i] ? 1.28 : 1.16);
      const e = EM * small * Math.sqrt(1 + x * x + y * y), ew = round ? (slantAt(x, y), e * slant.wide) : e, b = [x - w / 2 * ew, foot - h * e, x + w / 2 * ew, foot, round ? slant.rise : 0]; let up = 0; if (!card && !must && (b[0] < walls[0] || b[2] > walls[1])) return;
      if (card && i === hoverNode && !sel) for (const s of picked) { // a hover card steps above its node when it would cover a selected one
        const a = s * 4, k = scr[a + 2] * 1.3; if (scr[a + 3] > 0 && b[0] < scr[a] + k && b[2] > scr[a] - k && b[1] < scr[a + 1] + k && b[3] > scr[a + 1] - k - 3 * e) { up = 1; b[1] = y + r * 1.42; b[3] = b[1] + h * e; break; }
      }
      if (must && !card && !clear(b)) { const was = [b[1], b[3]]; b[1] = y + r * 1.42; b[3] = b[1] + h * e; if (clear(b)) up = 1; else [b[1], b[3]] = was; } const asked = halo?.[i] || sel; let pull = card || must ? ahead(b, d, i) : clear(b, 0.7 * e) ? room(b, d, i, !asked) : -1;
      if (pull < 0 && !up) { const was = [b[1], b[3]]; b[1] = y + r * (sel ? 1.42 : 1.16); b[3] = b[1] + h * e; if (clear(b, 0.7 * e)) pull = room(b, d, i, !asked); if (pull < 0) [b[1], b[3]] = was; else up = 1; } if (pull < 0) { if (round && !card && small === 1) nodeLabel(i, card, SMALL); return; } taken.push(b); named.add(i); told.add(said);
      out.push({ key: `n${i}${card ? 'c' : ''}${sel ? 's' : ''}${up ? 'u' : ''}${must ? tags[i] : ''}${small < 1 ? '-' : ''}/${pull}`, small, text: name, pull, i, d, line, sub, w, h, card, sel, top: up ? -((b[1] - y + r * 1.12) / e + h) : (foot - y + r * 1.12) / -e });
    };
    const linkLabel = (k, card) => {
      const c = curves[k]; if (!c?.label || offLink[k] || curveGrey?.[k] && !card || out.length >= cap + 12 && !card || !card && !pathCurves?.[k] && (typeCount.get(c.label) || 0) >= 6 || out.some(l => l.link === k)) return; const a = c.a * 4, b4 = c.b * 4; if (scr[a + 3] < 0 && scr[b4 + 3] < 0 || !aim(k)) return;
      const text = c.label.length > 48 ? c.label.slice(0, 46) + '…' : c.label, lines = splitType(text).map(t => atlas.line(t)), w = Math.max(...lines.map(q => q.w)) + 0.9, h = 0.5 + 1.1 * lines.length;
      for (const t of card || c.a === c.b ? [0.5] : [0.5, 0.6, 0.4, 0.7, 0.3]) {
        const at = project(pointAt(t, v1)); if (!at) continue; const [x, y, d] = at, small = state.alone && pathCurves?.[k] ? ROUTE : 1, e = EM_LINK * small * Math.sqrt(1 + x * x + y * y), b = [x - w / 2 * e, y - h / 2 * e, x + w / 2 * e, y + h / 2 * e]; if (Math.abs(x) > 1.4 || Math.abs(y) > 1.2) continue;
        if (!card && (c.a !== c.b && Math.hypot(scr[a] - scr[b4], scr[a + 1] - scr[b4 + 1]) < scr[a + 2] + scr[b4 + 2] + 0.03 || !clear(b))) continue; const pull = card || small > 1 ? ahead(b, d, -1) : room(b, d, -1, false); if (pull < 0) continue;
        taken.push(b); out.push({ key: `l${k}${card ? 'c' : ''}${selCurves?.[k] ? 's' : ''}@${t}/${pull}`, text, pull, small, link: k, t, d, lines, w, h, card, sel: selCurves?.[k], coral: c.coral }); typeCount.set(c.label, (typeCount.get(c.label) || 0) + 1); return;
      }
    };
    if (hoverNode >= 0 && !(selNodes?.[hoverNode])) nodeLabel(hoverNode, true); if (picked.length <= CARDS) for (const i of picked) nodeLabel(i, true); else if (hoverNode >= 0) nodeLabel(hoverNode, true);
    if (pickedCurves.length <= CARDS) for (const k of pickedCurves) linkLabel(k, true); if (hoverCurve >= 0) linkLabel(hoverCurve, true); for (const k of pickedCurves) { if (out.length > cap) break; linkLabel(k); }
    if (one && pickedCurves.length) { nodeLabel(curves[pickedCurves[0]].a); nodeLabel(curves[pickedCurves[0]].b); }
    if (tags) { for (let i = 0; i < n; i++) if (tags[i]) nodeLabel(i, false, state.alone ? ROUTE : 1); for (let k = 0; k < m; k++) if (pathCurves?.[k]) linkLabel(k); }
    for (const F0 of frames) if (F0.on) { const at = project(v1.fromArray(posData, (maxNodes + F0.slot) * 4)); if (!at) continue; const line = atlas.line(`${F0.name}  ×${F0.x.count}`), sel = state.selFrames?.[F0.i]; F0.w = line.w + 0.9; const e = EM * Math.sqrt(1 + at[0] ** 2 + at[1] ** 2); taken.push([at[0] - F0.w / 2 * e, at[1], at[0] + F0.w / 2 * e, at[1] + 1.7 * e]); out.push({ key: `f${F0.i}${sel ? 's' : ''}${hoverFrame === F0.i ? 'h' : ''}`, text: F0.x.caption, pull: 0, frame: F0.i, i: maxNodes + F0.slot, d: at[2], line, w: F0.w, h: 1.5, sel, hot: hoverFrame === F0.i }); }
    let pool = 0; for (let i = 0; i < n; i++) { const q = i * 4; rank[i] = -1e9; if (scr[q + 3] < 0 || grey?.[i] || wDim[i] > 0.6 || Math.abs(scr[q]) > 1.25 || Math.abs(scr[q + 1]) > 1.1) continue; rank[i] = (base[i] / BASE_RADIUS - 1) * 0.5 + Math.min(1.5, Math.log10(1 + (nodes[i].degree || 0)) * 0.42) + scr[q + 2] * 12 + (hadNode.has(i) ? 0.35 : 0) - 0.25 * Math.hypot(scr[q], scr[q + 1]) + (selNodes?.[i] ? 9 : path?.[i] ? 7 : halo?.[i] ? 4 : 0); sorted[pool++] = rank[i]; }
    const most = round ? 600 : 160, cut = pool > most ? sorted.subarray(0, pool).sort()[pool - most] : -1e8, best = []; for (let i = 0; i < n; i++) if (rank[i] >= cut && best.length < most + 40) best.push(i); best.sort((a, b) => rank[b] - rank[a]);
    let k = 0; for (; k < best.length && rank[best[k]] > 3; k++) nodeLabel(best[k]); // those that were asked for, then what the captions of merged links leave free, then the rest
    for (let j = 0; j < tagged.length && j < 400; j++) linkLabel(tagged[j]); for (; k < best.length; k++) nodeLabel(best[k]);
    if (always) for (let j = 0; j < m && out.length < cap + 12; j++) if (haloed(j)) linkLabel(j); if (always) for (let j = 0; j < m && j < 600 && out.length < cap + 12; j++) linkLabel(j);
    if (out.length !== shown.length || out.some(l => !had.has(l.key))) writeLabels(out);
    function haloed(j) { return state.haloCurves?.[j] || pathCurves?.[j]; }
  }
  const Z4 = [0, 0, 0, 0]; let g_ = 0;
  function quad(l, kind, x, y, w, h, uv, c, a, em, corner) {
    if (g_ >= MAXG) return; const q = g_++ * 4, A = T.anchor.array, R = T.rect.array, U = T.uv.array, O = T.color.array, M = T.misc.array, isLink = l.link !== undefined;
    A[q] = isLink ? l.link : l.i; A[q + 1] = isLink ? 1 : l.frame !== undefined ? -1 : 0; A[q + 2] = isLink ? l.t : 0; A[q + 3] = l.card ? -0.001 - (l.pull || 0) : l.pull || 0; R[q] = x; R[q + 1] = y; R[q + 2] = w; R[q + 3] = h; U[q] = uv[0]; U[q + 1] = uv[1]; U[q + 2] = uv[2]; U[q + 3] = uv[3]; O[q] = c[0]; O[q + 1] = c[1]; O[q + 2] = c[2]; O[q + 3] = a; M[q] = kind; M[q + 1] = em; M[q + 2] = l.born; M[q + 3] = corner;
  }
  function letters(l, line, x, y, k, c, em, halo) { for (const [cell_, at] of line.chars) quad(l, halo ? 1 : 0, x + (at + (cell_.w - 2 / FS) / 2 - 8 / FS) * k, y, cell_.w * k, cell_.h * k, cell_.uv, c, halo ? 0.9 : 1, em, 0); }
  function plate(l, y, w, h, edge, em, corner) { quad(l, 2, 0, y, w + 0.16, h + 0.16, Z4, edge, 1, em, corner + 0.08); quad(l, 2, 0, y, w, h, Z4, C.card, 1, em, corner); }
  function writeLabels(list) {
    const born = new Map(shown.map(l => [l.key, l.born])); for (const l of list) { l.born = born.get(l.key) ?? clock; if (shelves && round) l.pull = Math.max(l.pull, 0.45 * farther); /* in front of the board of the shelf above */ } shown = list; g_ = 0;
    if (picked.length <= CARDS) for (const i of picked) quad({ i, born: -9 }, 4, 0, 0, 5.2, 5.2, Z4, C.accent, theme.dark ? 0.42 : 0.34, 0, 0); // a glow behind what is selected
    for (const l of list.slice().sort((a, b) => (a.card ? 1 : 0) - (b.card ? 1 : 0) || b.d - a.d)) {
      if (l.link !== undefined) {
        plate(l, 0, l.w, l.h, l.sel ? C.accent : l.coral ? C.coral : C.line, EM_LINK * (l.small || 1), 0.36); const c = l.sel ? C.accent : l.coral ? mix(C.coral, C.text, 0.15) : l.card ? C.text : C.muted;
        l.lines.forEach((q, i) => letters(l, q, -q.w / 2, ((l.lines.length - 1) / 2 - i) * 1.1, 1, c, EM_LINK * (l.small || 1), false));
      } else if (l.frame !== undefined) { plate(l, 0.95, l.w, l.h, l.sel ? C.accent : l.hot ? C.text : C.line, EM, 0.38); letters(l, l.line, -l.line.w / 2, 0.95, 1, l.sel ? C.accent : C.text, EM, false); }
      else if (l.card) {
        const y = -l.top - l.h / 2 - 0.1; plate(l, y, l.w, l.h, l.sel ? C.accent : C.line, EM, 0.38); letters(l, l.line, -l.line.w / 2, y + 0.42, 1, C.text, EM, false); letters(l, l.sub, -l.sub.w * 0.39, y - 0.62, 0.78, C.muted, EM, false);
      } else { const em = EM * (l.small || 1); if (round) quad(l, 2, 0, -0.55 - l.top, l.line.w + 0.5, 1.18, Z4, C.bg, 0.72, em, 0.4); /* one plate instead of a halo for each letter: half the work, and links do not run through the name */ else letters(l, l.line, -l.line.w / 2, -0.55 - l.top, 1, C.bg, em, true); letters(l, l.line, -l.line.w / 2, -0.55 - l.top, 1, l.sel ? C.accent : C.text, em, false); }
    }
    glyphs = tg.instanceCount = g_; for (const a of texts) { a.clearUpdateRanges(); a.addUpdateRange(0, g_ * 4); a.needsUpdate = true; }
  }

  let farther = 1; // how much further away the wall of the data schema stands than it was laid out
  let walls = [-9, 9]; // tangents at which the panels at the sides begin: no caption runs in behind them
  function update(dt, { headPos, headQuat, graphMoving = false, edges, inside = false } = {}) {
    if (edges && (Math.abs(edges[0] - walls[0]) > 0.02 || Math.abs(edges[1] - walls[1]) > 0.02)) { walls = [...edges]; dirty = true; }
    const t0 = performance.now(); if (headPos) head.copy(headPos); if (headQuat) eye.copy(headQuat); clock += dt; u.uTime.value = clock; u.uHead.value.copy(head); u.uGaze.value.set(0, 0, 1).applyQuaternion(eye); still += dt;
    v1.setFromMatrixPosition(graph.matrixWorld); const D_ = v1.distanceTo(head), R = R95 * Math.max(1, Math.cbrt(n / 700)) * v2.setFromMatrixScale(graph.matrixWorld).x; u.uFog.value.set(Math.max(0.2, D_ - R * 0.1), D_ + R * 1.7, theme.fog); if (inside) u.uFog.value.set(40, 60, 0);
    if (posSeen && still > 0.12) { posSeen = false; detail = true; const k = crowding(); if (Math.abs(k - wantShrink) > 0.06 || k === grow()) wantShrink = k; sizing = true; }
    if (sizing) { left = 0; const k = Math.min(1, dt * 9); shrink = wantShrink; for (let i = 0; i < n; i++) { const to = base[i] * Math.min(shrink, roomOf[i]), d = to - rad[i]; if (Math.abs(d) < 1e-5) rad[i] = to; else { rad[i] += d * k; left++; } } upload(); sizing = left > 0; if (!sizing) detail = true; dirty = framesDirty = true; }
    if (easing) ease(Math.min(1, dt * 10)); if (pulses.length) beat(); placeFloors();
    labelT += dt; detailT += dt; const turned = head.distanceToSquared(lastHead) > 4e-4 || eye.angleTo(lastEye) > 0.05, stir = turned || graphMoving || still < 0.1;
    if (detail || detailT > 0.4 && stir && (n > ALL_NODES || m > ALL_LINKS)) { detailT = 0; chooseDetail(); }
    if (frames.length && (framesDirty || turned || graphMoving || head.distanceToSquared(frameHead) > 1e-6)) { frameHead.copy(head); placeFrames(); }
    if (n && (dirty || turned || graphMoving) && labelT > (graphMoving || still < 0.1 ? 0.22 : 0.09)) { labelT = 0; dirty = false; lastHead.copy(head); lastEye.copy(eye); chooseLabels(); }
    ms = ms * 0.95 + (performance.now() - t0) * 0.05;
  }
  const frameHead = new THREE.Vector3();
  /** Shows where these nodes are: they swell three times within a second or so. */
  function pulse(list) { pulses = [...list].filter(i => i >= 0 && i < n).map(i => ({ i, t: clock })); }
  function beat() { pulses = pulses.filter(p => { const t = clock - p.t, on = t < 1.35; nHot[p.i] = on ? 2.6 * Math.abs(Math.sin(t / 0.45 * Math.PI)) : wHot[p.i]; ST.data[cell(p.i, 0) + 3] = nHot[p.i]; return on; }); ST.tex.needsUpdate = true; }
  function stats() {
    const tri = g => !g.index ? g.attributes.position.count / 3 : g.index.count / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1), on = x => x.visible;
    return { nodes: n, links: m, cut: cut_, near: D.node.k, labels: shown.length, glyphs, shrink, draws: meshes.filter(on).length, trisPerEye: meshes.filter(x => on(x) && !x.isPoints).reduce((s, x) => s + tri(x.geometry), 0), updateMs: ms };
  }
  const api = { /** What is drawn: { nodes, links, loops, merged, version }. links has the loops in it, and every link that a merged line stands for. */ tally, /** Names that stand in the room already: meshes with a plane. No caption goes over them. */ setSigns: list => { signs.length = 0; signs.push(...list); dirty = true; }, setTheme, setFloors, pickFloor, lightFloor, floorPoints, foldFloors, setGraph, setPositions, /** For the next setPositions(). */ setFar: k => { farther = k; placeShelves(); }, setShelves, setAreas, setState, setStroke, setStrands, setBrush, pulse, minimap, tint,
    /** How large the captions are, 1 = as made. */ labelSize: k => { if (EM === 1.12 * DEG * k) return; EM = 1.12 * DEG * k; EM_LINK = 0.92 * DEG * k; shown = []; dirty = true; },
    /** 0..1: fades the graph behind a dialog. */ setVeil: k => { u.uVeil.value = Math.max(0, Math.min(1, k)); },
    /** Metres in the graph: as drawn now, and before the common factor. */ radius: i => rad[i] || 0, baseRadius: i => base[i] || 0,
    pickNode, pickLink, pickBadge, pickFrame, badgePoint, linkPoint, linkPaths, /** True: this link goes along the wall. */ isArc: k => arcs[k] > 0, lastT: 0, lastU: 0.5, update, /** How a link is meant to look: how far it is dimmed, and its width. */ linkLook: k => ({ dim: wL[k], wide: wW[k] }), labelBudget: k => { budget = Math.max(0, k | 0); dirty = true; }, stats,
    labels: () => shown.map(l => ({ node: l.link === undefined && l.frame === undefined ? l.i : -1, link: l.link ?? -1, frame: l.frame ?? -1, card: !!l.card, text: l.text })), dispose: () => { for (const x of meshes) { x.removeFromParent(); x.geometry.dispose(); x.material.dispose(); } setFloors(null); for (const t of [P, NT, ST, LT, FT]) t.tex.dispose(); atlas.tex.dispose(); } };
  setTheme('dark'); return api;
}
