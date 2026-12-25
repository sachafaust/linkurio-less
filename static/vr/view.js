// The picture of the VR explorer: nodes, links, labels and the place they stand in.
// Positions live in one small float texture. Nodes, links and labels read it in their vertex
// shaders, so moving the graph or dragging a node uploads 600 texels and rebuilds nothing.
// Icons, letters and digits share one distance-field atlas, so they stay sharp at any distance.
// Colors are handled as plain sRGB from end to end, like the canvas of the 2D page.
import * as THREE from 'three';

const FONT = 'GXRoboto, Roboto, system-ui, sans-serif';
const DEG = Math.PI / 180, R95 = 0.85;
const rgb = hex => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const luma = c => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
const CREAM = rgb('#f3ead7'), CORAL = rgb('#e07a5f'), WHITE = [1, 1, 1];
const THEMES = {
  dark: { dark: 1, bg: '#262a31', zenith: '#121418', floor: '#17191d', grid: '#4d535e', accent: '#2dd4bf', card: '#2a2d34', text: '#f0f0f0', muted: '#a9adb6', link: '#9299a5', bright: '#dfe2e6', line: '#4a4f59', coral: '#ee8a6e', fog: 0.5 },
  light: { dark: 0, bg: '#f1f1ef', zenith: '#e3e7e9', floor: '#e6e6e3', grid: '#bcbfc1', accent: '#148f8a', card: '#ffffff', text: '#303030', muted: '#6b6b6b', link: '#8d9196', bright: '#53575c', line: '#d4d4d4', coral: '#d9674a', fog: 0.45 },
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
    const s = ICON + PAD * 2; return this.add('i' + name, s, s, g => { g.translate(PAD, PAD); g.scale(ICON / 24, ICON / 24); g.fill(new Path2D(this.icons[name])); });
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
const FRONT = 0.6; // metres of the graph
const COMMON = /* glsl */`
#define FRONT ${FRONT.toFixed(2)}
uniform highp sampler2D uPos; uniform vec3 uHead; uniform vec3 uFog, uGaze; uniform float uTime;
vec4 nodeAt(float i) { return texelFetch(uPos, ivec2(int(i + 0.5), 0), 0); }
float fogAt(vec3 p) { return smoothstep(uFog.x, uFog.y, distance(p, uHead)) * uFog.z; }
float nearer(vec3 p, float s) { vec4 c = projectionMatrix * viewMatrix * vec4(p + normalize(uHead - p) * min(FRONT * s, distance(p, uHead) * 0.5), 1.); return c.z / c.w; }
// Right and up of a card at p that faces the head and stays level with the horizon.
void facing(vec3 p, out vec3 r, out vec3 u, out vec3 f) {
  f = normalize(uHead - p); vec3 s = cross(vec3(0., 1., 0.), f); float l = length(s);
  r = l > 0.02 ? s / l : vec3(1., 0., 0.); u = cross(f, r);
}`;
const NODE_VS = /* glsl */`${COMMON}
attribute float part; attribute float aIndex; attribute vec3 aColor; attribute vec4 aIcon; attribute vec4 aState; attribute float aInk;
varying vec2 vQ; varying vec3 vColor; varying vec4 vIcon; varying float vPart, vDim, vNum, vInk, vHot;
void main() {
  vec4 n = nodeAt(aIndex); float s = length(modelMatrix[0].xyz), r = n.w * s * (1. + 0.14 * aState.y);
  vec3 c = (modelMatrix * vec4(n.xyz, 1.)).xyz, x, y, f; facing(c, x, y, f);
  vQ = position.xy; vPart = part; vColor = aColor; vIcon = aIcon; vNum = aState.z; vInk = aInk; vHot = aState.y;
  vec3 q = position;
  if (part > 1.5) { q = vec3(0.74, -0.74, 0.3) + vec3(q.xy * 0.36, 0.); if (mod(aState.w, 2.) < 0.5) r = 0.; }
  else if (part > 0.5) { q = vec3(0.76, 0.76, 0.3) + vec3(q.xy * (aState.z > 99.5 ? 0.52 : 0.44), 0.); if (aState.z < 0.5) r = 0.; }
  if (n.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = c + (x * q.x + y * q.y + f * q.z) * r;
  vDim = 1. - (1. - aState.x) * (1. - fogAt(c) * (aState.w > 1.5 ? 0.25 : 1.)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  if (aState.w > 3.5) gl_Position.z = nearer(p, s) * gl_Position.w; // what was asked for shows in front of its crowd
}`;
const NODE_FS = /* glsl */`
uniform sampler2D uAtlas; uniform vec3 uBg, uCream; uniform vec4 uDigit[11]; uniform vec4 uPin; uniform vec2 uCell;
varying vec2 vQ; varying vec3 vColor; varying vec4 vIcon; varying float vPart, vDim, vNum, vInk, vHot;
float ink(vec4 r, vec2 t, vec2 dx, vec2 dy) { // t runs 0..1 over the cell
  if (t.x < 0. || t.y < 0. || t.x > 1. || t.y > 1.) return 0.;
  vec2 k = r.zw - r.xy; float d = textureGrad(uAtlas, r.xy + t * k, dx * k, dy * k).r;
  float w = clamp(length(vec2(dx.x, dy.y) * abs(k) * vec2(${AW}., ${AH}.)) * ${(0.5 / (2 * PAD) * 1.1).toFixed(5)}, 0.012, 0.3);
  return smoothstep(0.5 - w, 0.5 + w, d);
}
void main() {
  float d = length(vQ), aa = fwidth(d); vec3 L = vec3(-0.34, 0.66, 0.67), col; vec2 dir = vQ / max(d, 1e-4);
  vec3 inkCol = vInk > 0.5 ? vec3(0.17) : vec3(1.);
  if (vPart < 0.5) {
    float s = clamp((d - 0.93) / 0.07, -1., 1.);
    vec3 nd = normalize(vec3(vQ * 0.92, 1. - 0.34 * d * d)), nr = normalize(vec3(dir * s * 1.1, 1.));
    float lit = dot(nd, L), rl = dot(nr, L);
    vec3 body = vColor * (0.56 + 0.56 * max(lit, 0.)); // satin body, darker toward the lower right
    body += vec3(1.) * (0.16 * smoothstep(0.55, 1., lit) + 0.30 * pow(max(lit, 0.), 60.));
    body *= 1. - 0.32 * smoothstep(0.66, 0.88, d);     // the bowl sinks under the rim
    vec2 t = vQ * 0.735 + 0.5, dx = dFdx(t), dy = dFdy(t);
    body = mix(body, body * 0.55, ink(vIcon, t + vec2(-0.018, 0.026), dx, dy) * (1. - vInk));
    body = mix(body, inkCol, ink(vIcon, t, dx, dy));
    vec3 rim = uCream * (0.76 + 0.34 * max(rl, 0.)) + 0.10 * pow(max(rl, 0.), 24.);
    rim = mix(rim, vec3(1.), vHot * 0.5);
    col = mix(body, rim, smoothstep(0.875 - aa, 0.875 + aa, d));
  } else {
    float edge = smoothstep(0.80 - aa, 0.80 + aa, d); vec2 dqx = dFdx(vQ), dqy = dFdy(vQ);
    col = vColor * (0.86 + 0.16 * vQ.y);
    if (vPart > 1.5) { vec2 t = vQ * 0.62 + 0.5; col = mix(vec3(0.14, 0.16, 0.18), vec3(1.), ink(uPin, t, dqx * 0.62, dqy * 0.62)); }
    else {
      float n = min(vNum, 999.), k = n > 99.5 ? 3. : n > 9.5 ? 2. : 1., em = k > 2.5 ? 0.86 : k > 1.5 ? 1.02 : 1.24, adv = 0.565 * em;
      float at = vQ.x / adv + k * 0.5, i = clamp(floor(at), 0., k - 1.), p = k - 1. - i;
      float digit = mod(floor(n / (p < 0.5 ? 1. : p < 1.5 ? 10. : 100.) + 0.001), 10.);
      vec2 size = uCell * em, t = vec2((at - i - 0.5) * adv / size.x + 0.5, vQ.y / size.y + 0.5 - 0.02), g = 1. / size;
      col = mix(col, inkCol, ink(uDigit[int(digit + 0.5)], t, dqx * g, dqy * g));
    }
    col = mix(col, uCream, edge);
  }
  gl_FragColor = vec4(mix(col, uBg, vDim), 1.);
}`;
const LINK_VS = /* glsl */`${COMMON}
attribute float part; attribute vec4 aEnds; attribute vec3 aColor; attribute vec4 aFx;
varying vec3 vColor, vN, vP; varying float vDim, vAt, vLen, vFlow, vHead;
void main() {
  vec4 A = nodeAt(aEnds.x), B = nodeAt(aEnds.y); float s = length(modelMatrix[0].xyz);
  vec3 a = (modelMatrix * vec4(A.xyz, 1.)).xyz, b = (modelMatrix * vec4(B.xyz, 1.)).xyz, d = b - a; float len = length(d); d /= max(len, 1e-5);
  float ra = (A.w * 1.04 + 0.0012) * s, rb = (B.w * 1.04 + 0.0012) * s, room = len - ra - rb;
  gl_Position = vec4(2., 2., 2., 1.); if (A.w <= 0. || B.w <= 0. || room < 0.0015 * s || (part > 0.5 && part < 1.5 && aEnds.z < 0.5) || (part > 1.5 && aEnds.w < 0.5)) return;
  vec3 e = abs(d.y) < 0.95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), x = normalize(cross(e, d)), y = cross(d, x);
  float w = 0.0018 * aFx.y * s, h = min((0.0125 + 0.0045 * aFx.y) * s, room * 0.42), cone = min(h * 0.40, 0.0085 * s);
  vec3 q = position, p, n = x * q.x + y * q.y;
  if (part < 0.5) {
    float t0 = ra + (aEnds.w > 0.5 ? h * 0.9 : 0.), t1 = len - rb - (aEnds.z > 0.5 ? h * 0.9 : 0.), t = mix(t0, t1, q.z);
    p = a + d * t; w = max(w, distance(p, uHead) * 0.00052); p += n * w; vAt = t; vHead = 0.;
  } else {
    vec3 tip = part < 1.5 ? b - d * rb : a + d * ra, back = part < 1.5 ? -d : d; cone = max(cone, w * 2.1);
    p = tip + back * q.z * h + n * cone; vAt = part < 1.5 ? len - rb - q.z * h : ra + q.z * h; n = normalize(n - back * 0.4); vHead = 1.;
    if (length(q.xy) < 0.01 && q.z > 0.5) n = back;
  }
  vAt /= s; vLen = len / s; vFlow = aFx.z * (aEnds.z > 0.5 && aEnds.w > 0.5 ? 2. : aEnds.w > 0.5 ? -1. : 1.);
  vN = n; vP = p; vColor = aColor; vDim = 1. - (1. - aFx.x) * (1. - fogAt(p) * (1. - 0.6 * min(1., aFx.z)));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  // Faded links are tested as if they lay further back, so they do not scratch the faces of the nodes behind them.
  vec4 c = projectionMatrix * viewMatrix * vec4(p + normalize(p - uHead) * (aFx.x * 0.8 + 0.15 * step(0.01, aFx.x)) * s, 1.); gl_Position.z = c.z / c.w * gl_Position.w;
}`;
const LINK_FS = /* glsl */`
uniform vec3 uBg, uHead, uPulse; uniform float uTime;
varying vec3 vColor, vN, vP; varying float vDim, vAt, vLen, vFlow, vHead;
void main() {
  vec3 n = normalize(vN), v = normalize(uHead - vP); float f = max(dot(n, v), 0.);
  vec3 col = vColor * (0.62 + 0.30 * f + 0.20 * max(n.y, 0.));
  if (vFlow != 0.) { // comets that run to the target, or from the middle to both ends
    float t = vFlow > 1.5 ? abs(vAt - vLen * 0.5) : vFlow < 0. ? vLen - vAt : vAt;
    float k = fract(t / 0.13 - uTime * 0.95), g = pow(k, 3.5) * smoothstep(1., 0.95, k);
    col = mix(col, uPulse, g * 0.92 * (1. - vHead * 0.5));
  }
  gl_FragColor = vec4(mix(col, uBg, vDim), 1.);
}`;
const RING_VS = /* glsl */`${COMMON}
attribute float aIndex; attribute vec4 aColor; attribute vec2 aSpan; varying vec4 vColor; varying float vS, vFog;
void main() {
  vec4 n = nodeAt(aIndex); vec3 c = (modelMatrix * vec4(n.xyz, 1.)).xyz, x, y, f; facing(c, x, y, f);
  float k = aColor.a > 1.5 ? 0.012 * sin(uTime * 3.) : 0., s = length(modelMatrix[0].xyz), px = distance(c, uHead) * 0.0011;
  float r0 = n.w * s * (aSpan.x + k), r1 = max(r0 + px, n.w * s * (aSpan.y + k)), r = mix(r0, r1, position.z);
  vColor = aColor; vS = position.z; vFog = fogAt(c) * 0.5; gl_Position = projectionMatrix * viewMatrix * vec4(c + (x * position.x + y * position.y) * r, 1.);
  gl_Position.z = nearer(c + (x * position.x + y * position.y) * r, s) * gl_Position.w;
  if (n.w <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const RING_FS = /* glsl */`uniform vec3 uBg; varying vec4 vColor; varying float vS, vFog;
void main() { gl_FragColor = vec4(mix(vColor.rgb * (0.86 + 0.2 * (1. - abs(vS * 2. - 1.))), uBg, vFog), 1.); }`;
// One mesh draws every label: halo, plates and letters, far labels first.
const TEXT_VS = /* glsl */`${COMMON}
attribute vec4 aAnchor, aRect, aUv, aColor, aMisc; varying vec2 vUv, vQ, vHalf; varying vec4 vColor; varying float vKind, vCorner;
void main() {
  vec4 A = nodeAt(aAnchor.x); float s = length(modelMatrix[0].xyz); vec3 p = A.xyz; float drop = A.w * s, near = drop + 0.03; bool gone = A.w <= 0.;
  if (aAnchor.y > -0.5) { vec4 B = nodeAt(aAnchor.y); p = mix(A.xyz, B.xyz, aAnchor.z); drop = 0.; near = 0.02; gone = gone || B.w <= 0.; }
  p = (modelMatrix * vec4(p, 1.)).xyz; vec3 x, y, f; facing(p, x, y, f); float dist = distance(p, uHead);
  { // neighbours lie in one plane, so rows of text stay level
    float k = 0.85 * smoothstep(0.55, 0.85, dot(f, uGaze)); vec3 g = normalize(mix(f, uGaze, k)), r = cross(vec3(0., 1., 0.), g); if (length(r) > 0.02) { x = normalize(r); y = cross(g, x); }
  }
  float h = aMisc.y * dist; vec2 q = position.xy; vKind = aMisc.x; vCorner = aMisc.w; vHalf = aRect.zw * 0.5; vQ = q * aRect.zw;
  vUv = mix(aUv.xy, aUv.zw, q + 0.5); vColor = aColor; vColor.a *= clamp((uTime - aMisc.z) * 6., 0., 1.);
  vec3 w;
  if (aMisc.x > 4.5) { w = p + (x * q.x + y * q.y) * aRect.z * A.w * s; vQ = q; }
  else if (aMisc.x > 3.5) { w = p + (x * q.x + y * q.y) * aRect.z * A.w * s - f * A.w * s * 0.5; vQ = q; }
  else {
    vec2 o = (aRect.xy + q * aRect.zw) * h - vec2(0., drop * 1.12); near = min(near + abs(aAnchor.w), dist * 0.6);
    w = p + (x * o.x + y * o.y); w = uHead + (w - uHead) * (1. - near / dist);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
  if (aMisc.x < 3.5 || aMisc.x > 4.5) { // only the depth test sees text a little nearer, so thin links do not cut through it; panels still cover it
    vec4 c = projectionMatrix * viewMatrix * vec4(w + f * min(aAnchor.w < 0. ? 0.6 : 0.40, dist * 0.45), 1.); gl_Position.z = c.z / c.w * gl_Position.w;
  }
  if (gone) gl_Position = vec4(2., 2., 2., 1.);
}`;
const TEXT_FS = /* glsl */`uniform sampler2D uAtlas; varying vec2 vUv, vQ, vHalf; varying vec4 vColor; varying float vKind, vCorner;
void main() {
  float a;
  if (vKind > 4.5) { float d = length(vQ) * 2., w = fwidth(d); a = smoothstep(0.87 - w, 0.87, d) * (1. - smoothstep(0.98 - w, 0.98, d)); }
  else if (vKind > 3.5) { float d = length(vQ) * 2.; a = pow(max(0., 1. - d), 1.6); }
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
function build(verts, tris, base = new THREE.InstancedBufferGeometry()) { // verts: [x, y, z, part]
  base.setAttribute('position', new THREE.Float32BufferAttribute(verts.flatMap(v => v.slice(0, 3)), 3)); base.setAttribute('part', new THREE.Float32BufferAttribute(verts.map(v => v[3] || 0), 1)); base.setIndex(tris); base.instanceCount = 0; return base;
}
function disc(verts, tris, part, seg, rings) { // rings: [radius, z] from the centre out
  const c = verts.length; verts.push([0, 0, rings[0][1], part]);
  rings.slice(1).forEach(([r, z], k) => { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; verts.push([Math.cos(a) * r, Math.sin(a) * r, z, part]); const p = c + 1 + k * seg + i, q = c + 1 + k * seg + (i + 1) % seg; if (!k) tris.push(c, p, q); else tris.push(p - seg, p, q, p - seg, q, q - seg); } });
}
function nodeGeometry() { const v = [], t = []; disc(v, t, 0, 28, [[0, 0.5], [0.5, 0.4], [0.86, 0.16], [0.94, 0.22], [1, 0.1]]); disc(v, t, 1, 16, [[0, 0], [1, 0]]); disc(v, t, 2, 16, [[0, 0], [1, 0]]); return build(v, t); }
function linkGeometry() {
  const v = [], t = [], N = 6, at = (i, z, p) => { const a = i / N * Math.PI * 2; return [Math.cos(a), Math.sin(a), z, p]; };
  for (let i = 0; i < N; i++) { v.push(at(i, 0, 0), at(i, 1, 0)); const a = i * 2, b = (i + 1) % N * 2; t.push(a, b, a + 1, b, b + 1, a + 1); }
  for (const p of [1, 2]) { const o = v.length; v.push([0, 0, 1, p]); for (let i = 0; i < N; i++) { const a = at(i, 1, p); v.push([a[0] * 0.001, a[1] * 0.001, 0, p], a); const x = o + 1 + i * 2, y = o + 1 + (i + 1) % N * 2; t.push(x, y + 1, x + 1, o, x + 1, y + 1); } }
  return build(v, t);
}
function ringGeometry() { const v = [], t = [], N = 48; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), p = i * 2, q = (i + 1) % N * 2; v.push([x, y, 0], [x, y, 1]); t.push(p, p + 1, q + 1, p, q + 1, q); } return build(v, t); }

// ---------- the view ---------------------------------------------------------------------------
export function createView({ scene, graph, maxNodes = 600, maxLinks = 1500, icons = window.ICONS }) {
  const atlas = new Atlas(icons), MAXG = 6000, MAXR = 128;
  const posData = new Float32Array(maxNodes * 4), posTex = new THREE.DataTexture(posData, maxNodes, 1, THREE.RGBAFormat, THREE.FloatType);
  posTex.needsUpdate = true;
  const u = { uPos: { value: posTex }, uAtlas: { value: atlas.tex }, uHead: { value: new THREE.Vector3(0, 1.5, 0) }, uFog: { value: new THREE.Vector3(1, 3, 0.6) }, uGaze: { value: new THREE.Vector3(0, 0, 1) }, uTime: { value: 0 }, uDark: { value: 1 },
    uCream: { value: new THREE.Vector3(...CREAM) }, uDigit: { value: Array.from({ length: 11 }, () => new THREE.Vector4()) }, uPin: { value: new THREE.Vector4() }, uCell: { value: new THREE.Vector2(1, 1) } };
  for (const k of ['uBg', 'uZenith', 'uFloor', 'uGrid', 'uAccent', 'uPulse']) u[k] = { value: new THREE.Vector3() };
  const material = (vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, toneMapped: false, ...extra });
  const attr = (geo, name, max, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const add = (geo, mat, order, parent, name) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.name = name; m.raycast = () => {}; parent.add(m); return m; };
  const ng = nodeGeometry(), lg = linkGeometry(), rg = ringGeometry(), tg = new THREE.InstancedBufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); tg.setIndex([0, 1, 2, 0, 2, 3]); tg.instanceCount = 0;
  const N = { index: attr(ng, 'aIndex', maxNodes, 1), color: attr(ng, 'aColor', maxNodes, 3), icon: attr(ng, 'aIcon', maxNodes, 4), state: attr(ng, 'aState', maxNodes, 4), ink: attr(ng, 'aInk', maxNodes, 1) };
  const L = { ends: attr(lg, 'aEnds', maxLinks, 4), color: attr(lg, 'aColor', maxLinks, 3), fx: attr(lg, 'aFx', maxLinks, 4) };
  const Q = { index: attr(rg, 'aIndex', MAXR, 1), color: attr(rg, 'aColor', MAXR, 4), span: attr(rg, 'aSpan', MAXR, 2) };
  const T = { anchor: attr(tg, 'aAnchor', MAXG, 4), rect: attr(tg, 'aRect', MAXG, 4), uv: attr(tg, 'aUv', MAXG, 4), color: attr(tg, 'aColor', MAXG, 4), misc: attr(tg, 'aMisc', MAXG, 4) };
  for (let i = 0; i < maxNodes; i++) N.index.array[i] = i;
  const meshes = [add(ng, material(NODE_VS, NODE_FS), 0, graph, 'nodes'), add(rg, material(RING_VS, RING_FS, { side: THREE.DoubleSide }), 0, graph, 'rings'), add(lg, material(LINK_VS, LINK_FS, { side: THREE.DoubleSide }), 1, graph, 'links'),
    add(tg, material(TEXT_VS, TEXT_FS, { transparent: true, depthWrite: false }), 3, graph, 'labels'),
    add(new THREE.BoxGeometry(2, 2, 2), material(SKY_VS, SKY_FS, { side: THREE.BackSide, depthWrite: false }), 9, scene, 'place')];

  { // a still, far field of points: something to stand in that never moves with the graph
    const K = 520, p = new Float32Array(K * 3), z = new Float32Array(K); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < K; i++) { const a = rnd() * Math.PI * 2, y = 0.03 + 0.95 * rnd() ** 1.5, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); z[i] = rnd() ** 4; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(z, 1));
    const d = new THREE.Points(g, material(DUST_VS, DUST_FS, { transparent: true, depthWrite: false })); d.frustumCulled = false; d.renderOrder = -5; d.name = 'dust'; d.raycast = () => {}; scene.add(d); meshes.push(d);
  }
  // The Layers layout stands on named plates, one faint ellipse per floor with its name at the left end.
  const slab = new THREE.Group(), PLATE_F = `uniform vec3 tint; uniform float fill; varying vec2 q; void main() { float d = length(q), w = fwidth(d); if (d > 1.) discard; float rim = smoothstep(0.985 - w, 0.985, d) * (1. - smoothstep(1. - w, 1., d)); gl_FragColor = vec4(tint, max(fill * (0.35 + 0.65 * d * d), rim * 0.8)); }`;
  slab.name = 'floors'; slab.visible = false; graph.add(slab); let floors = [];
  function setFloors(list, tilt = 0) { // [{ y, rx, rz, color, label }], or null
    for (const f of floors) for (const x of [f.plate, f.tag]) { x.removeFromParent(); x.geometry.dispose(); x.material.map?.dispose(); x.material.dispose(); }
    slab.rotation.x = tilt; slab.visible = !!list?.length;
    floors = (list || []).map(f => {
      const c = nodeColor(f.color), plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { tint: { value: new THREE.Vector3(...c) }, fill: { value: theme.dark ? 0.13 : 0.10 } },
        vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: PLATE_F }));
      plate.rotation.x = -Math.PI / 2; plate.scale.set(f.rx, f.rz, 1); plate.position.y = f.y; plate.renderOrder = 2;
      const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = `600 44px ${FONT}`; g.font = font; const tw = Math.ceil(g.measureText(f.label).width); cv.width = tw + 72; cv.height = 68;
      g.font = font; g.beginPath(); g.roundRect(2, 2, cv.width - 4, 64, 32); g.fillStyle = theme.card; g.fill(); g.strokeStyle = theme.line; g.lineWidth = 3; g.stroke(); g.beginPath(); g.arc(34, 34, 12, 0, 7); g.fillStyle = f.color; g.fill(); g.strokeStyle = '#f3ead7'; g.stroke(); g.fillStyle = theme.text; g.fillText(f.label, 56, 49);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const tag = new THREE.Mesh(new THREE.PlaneGeometry(cv.width / 68, 1).translate(-cv.width / 136, 0, 0), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })); tag.renderOrder = 3;
      for (const x of [plate, tag]) { x.frustumCulled = false; x.raycast = () => {}; slab.add(x); } return { ...f, plate, tag };
    });
  }
  function placeFloors() { // the names stay at the left end of their plates and face the head, however the graph is turned
    if (!slab.visible) return; slab.updateWorldMatrix(true, false); const s = v2.setFromMatrixScale(slab.matrixWorld).x; m1.copy(slab.matrixWorld).invert();
    v3.set(-1, 0, 0).applyQuaternion(eye).transformDirection(m1).setY(0).normalize(); slab.getWorldQuaternion(q1).invert();
    for (const f of floors) { const r = 1 / Math.hypot(v3.x / f.rx, v3.z / f.rz); f.tag.position.set(v3.x * r, f.y, v3.z * r); const d = v1.copy(f.tag.position).applyMatrix4(slab.matrixWorld).distanceTo(head); f.tag.scale.setScalar(1.75 * DEG * d / s); f.tag.quaternion.copy(q1).multiply(eye); }
  }
  let theme = THEMES.dark, C = {}, nodes = [], links = [], n = 0, m = 0, style = null, caption = null, adj = [], names = [], fontOk = false, budget = 28;
  let state = { selectedNode: -1, selectedLink: -1, hoverNode: -1, hoverLink: -1, focus: null, hidden: null, pinned: null, path: null }, stamp = '';
  const pos = new Float32Array(maxNodes * 3), base = new Float32Array(maxNodes), goal = new Float32Array(maxNodes), rad = new Float32Array(maxNodes), hid = new Uint8Array(maxNodes);
  const nDim = new Float32Array(maxNodes), nHot = new Float32Array(maxNodes), lDim = new Float32Array(maxLinks), lWide = new Float32Array(maxLinks), lCol = new Float32Array(maxLinks * 3);
  let easing = false, sizing = false, still = 1e9, posSeen = false, dirty = true, labelT = 0, shown = [], clock = 0, ms = 0, glyphs = 0;
  const head = new THREE.Vector3(0, 1.5, 0), eye = new THREE.Quaternion(), lastHead = new THREE.Vector3(), lastEye = new THREE.Quaternion();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), localRay = new THREE.Ray();

  function setTheme(name) {
    theme = THEMES[name] || THEMES.dark; C = Object.fromEntries(Object.entries(theme).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, rgb(v)]));
    for (const [k, c] of [['uBg', C.bg], ['uZenith', C.zenith], ['uFloor', C.floor], ['uGrid', C.grid], ['uAccent', C.accent], ['uPulse', theme.dark ? WHITE : rgb('#0b4f4c')]]) u[k].value.set(...c);
    u.uDark.value = theme.dark; if (n) paintNodes(); retarget(true); dirty = true; shown = []; if (floors.length) setFloors(floors.map(({ y, rx, rz, color, label }) => ({ y, rx, rz, color, label })), slab.rotation.x);
  }
  function warm() { // letters every label may need, so no texture upload happens while the graph moves
    const ready = !document.fonts || document.fonts.check(`500 ${FS}px GXRoboto`);
    if (ready !== fontOk) { if (atlas.cells.size) atlas.reset(); fontOk = ready; }
    if (!ready) document.fonts.load(`500 ${FS}px GXRoboto`).then(f => { if (f.length && !fontOk) { warm(); if (n) paintNodes(); shown = []; dirty = true; } }).catch(() => {});
    for (let i = 32; i < 127; i++) atlas.glyph(String.fromCharCode(i)); atlas.glyph('…'); atlas.glyph('·');
    for (let i = 0; i < 10; i++) u.uDigit.value[i].set(...atlas.glyph(String(i)).uv); const d = atlas.glyph('0'); u.uCell.value.set(d.w, d.h);
    if (icons?.Pin) u.uPin.value.set(...atlas.icon('Pin').uv);
  }
  function nodeColor(hex) { // navy and black categories lift a little on the dark page
    const c = rgb(hex); return theme.dark && luma(c) < 0.28 ? mix(c, WHITE, 0.16) : c;
  }
  function paintNodes() {
    for (let i = 0; i < n; i++) {
      const st = style(nodes[i]) || {}, name = icons?.[st.icon] ? st.icon : guessIcon(nodes[i], icons), c = nodeColor(st.color || '#7f7f7f');
      const cell = name ? atlas.icon(name) : atlas.letter(String(st.letter || nodes[i].category || '?')[0].toUpperCase());
      N.color.array.set(c, i * 3); if (cell) N.icon.array.set(cell.uv, i * 4); N.ink.array[i] = luma(rgb(st.color || '#7f7f7f')) > 0.67 ? 1 : 0;
    }
    N.color.needsUpdate = N.icon.needsUpdate = N.ink.needsUpdate = true;
  }
  function splitType(t) { // MEMBER_OF_EC2_SECURITY_GROUP takes two lines, or it would be wider than most links are long
    if (t.length < 17) return [t]; let at = -1; for (let i = 0; i < t.length; i++) if (t[i] === '_' && (at < 0 || Math.abs(i - t.length / 2) < Math.abs(at - t.length / 2))) at = i; return at < 0 ? [t] : [t.slice(0, at + 1), t.slice(at + 1)];
  }
  const clipName = s => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); const a = [...s]; if (a.length <= 26) return s; return /[/:]/.test(s) ? a.slice(0, 9).join('') + '…' + a.slice(-15).join('') : a.slice(0, 25).join('').trimEnd() + '…'; };

  function setGraph(g) {
    const before = new Map(nodes.map((x, i) => [x.id, i])), oldRad = rad.slice(), oldPos = pos.slice(), oldDim = nDim.slice(); warm();
    nodes = g.nodes.slice(0, maxNodes); links = g.links.slice(0, maxLinks); n = nodes.length; m = links.length; style = g.style || (() => ({})); caption = g.caption || (x => x.category);
    adj = nodes.map(() => []); const seen = new Uint32Array(n);
    links.forEach((l, k) => {
      if (l.a >= n || l.b >= n) { L.ends.array.set([0, 0, 0, 0], k * 4); return; }
      adj[l.a].push([l.b, k]); adj[l.b].push([l.a, k]); const e = l.edges?.length || 1; seen[l.a] += e; seen[l.b] += e;
      L.ends.array.set([l.a, l.b, l.forward ? 1 : 0, l.back ? 1 : 0], k * 4); lDim[k] = 1; lWide[k] = 1;
    });
    for (let i = 0; i < n; i++) {
      const deg = nodes[i].degree || adj[i].length, was = before.get(nodes[i].id); base[i] = 0.041 + 0.0135 * Math.log10(1 + deg);
      goal[i] = rad[i] = was === undefined ? base[i] : oldRad[was]; if (was !== undefined) pos.set(oldPos.subarray(was * 3, was * 3 + 3), i * 3);
      nDim[i] = was === undefined ? 0 : oldDim[was]; nHot[i] = 0; N.state.array[i * 4 + 2] = g.badge ? g.badge(i) : Math.max(0, (nodes[i].degree || 0) - seen[i]); // a filtered link is loaded, so only the caller knows what is hidden
    }
    names = nodes.map(x => clipName(caption(x))); for (const s of names) atlas.line(s);
    const types = new Set(links.flatMap(l => (l.edges || []).map(e => e.type))); for (const t of types) atlas.line(String(t));
    paintNodes(); L.ends.needsUpdate = true; ng.instanceCount = n; lg.instanceCount = m; stamp = ''; shown = []; dirty = true; still = 0; posSeen = true;
    state = { ...state, selectedNode: state.selectedNode < n ? state.selectedNode : -1, selectedLink: state.selectedLink < m ? state.selectedLink : -1, hoverNode: -1, hoverLink: -1 }; upload(); retarget(true);
  }
  function upload() { for (let i = 0; i < n; i++) { const q = i * 4, p = i * 3; posData[q] = pos[p]; posData[q + 1] = pos[p + 1]; posData[q + 2] = pos[p + 2]; posData[q + 3] = hid[i] ? 0 : rad[i]; } posTex.needsUpdate = true; }
  function setPositions(p) { pos.set(p.length > n * 3 ? p.subarray(0, n * 3) : p); upload(); still = 0; posSeen = true; dirty = true; }
  function fitSizes() { // no node may touch its nearest neighbour, whatever its degree
    for (let i = 0; i < n; i++) {
      let g = Infinity; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      for (let j = 0; j < n; j++) if (j !== i && !hid[j]) { const a = pos[j * 3] - x, b = pos[j * 3 + 1] - y, c = pos[j * 3 + 2] - z, d = a * a + b * b + c * c; if (d < g) g = d; }
      goal[i] = Math.max(0.012, Math.min(base[i], Math.sqrt(g) * 0.46));
    }
    sizing = true;
  }

  function setState(s) {
    const next = { ...state, ...s }, sum = a => { if (!a) return 0; let h = 0; for (let i = 0; i < n; i++) h = (h * 31 + (a[i] ? i + 1 : 0)) | 0; return h; }, setSum = x => { if (!x) return '-'; let h = 0; for (const i of x) h = (h + (i + 1) * 2654435761) | 0; return x.size + ':' + h; };
    const key = [next.selectedNode, next.selectedLink, next.hoverNode, next.hoverLink, sum(next.hidden), sum(next.pinned), setSum(next.focus), setSum(next.path)].join('|');
    state = next; if (key === stamp) return; stamp = key; let moved = false;
    for (let i = 0; i < n; i++) { const h = next.hidden?.[i] ? 1 : 0; if (h !== hid[i]) { hid[i] = h; moved = true; } } if (moved) { upload(); still = 0; posSeen = true; }
    retarget(false); dirty = true; labelT = 1;
  }
  // Where every node and link wants to be: how faded, how wide, which color.
  let wantDim = new Float32Array(maxNodes), wantHot = new Float32Array(maxNodes), wantL = new Float32Array(maxLinks), wantW = new Float32Array(maxLinks);
  function retarget(now) {
    if (!n) { rg.instanceCount = 0; return; } const { selectedNode: sel, selectedLink: sl, hoverNode: hn, hoverLink: hl, focus, path, pinned } = state, onPath = new Set(), near = new Set();
    if (path?.size) for (const k of path) if (links[k]) { onPath.add(links[k].a); onPath.add(links[k].b); }
    if (sel >= 0 && adj[sel]) { near.add(sel); for (const [o] of adj[sel]) near.add(o); } if (sl >= 0 && links[sl]) { near.add(links[sl].a); near.add(links[sl].b); }
    const away = sel >= 0 ? !onPath.has(sel) : sl >= 0 && !path?.has(sl), onlyPath = onPath.size > 0 && !away; // someone who has walked on sees the graph again; the path stays marked
    for (let i = 0; i < n; i++) {
      wantDim[i] = i === sel || i === hn ? 0 : focus && !focus.has(i) ? 0.84 : onlyPath ? (onPath.has(i) ? 0 : 0.7) : onPath.has(i) ? 0 : near.size && !near.has(i) ? 0.26 : 0;
      wantHot[i] = i === hn ? 1 : 0; N.state.array[i * 4 + 3] = (pinned?.[i] ? 1 : 0) + (i === sel || i === hn || onPath.has(i) || (links[sl] && (links[sl].a === i || links[sl].b === i)) ? 2 : 0) + (i === sel || onPath.has(i) || focus?.has(i) || (links[sl] && (links[sl].a === i || links[sl].b === i)) ? 4 : 0); // 2 keeps it out of the haze, 4 draws it in front
    }
    links.forEach((l, k) => {
      const hot = path?.has(k), mine = l.a === sel || l.b === sel, over = l.a === hn || l.b === hn, coral = l.coral, c = coral ? C.coral : ownColor(l.color);
      let col = c, dim = coral ? 0 : 0.12, w = 1, flow = 0;
      if (k === sl) { col = C.accent; dim = 0; w = 2.3; flow = 1; }
      else if (hot) { col = C.accent; dim = 0; w = 2; flow = 1; }
      else if (k === hl) { col = coral ? C.coral : C.bright; dim = 0; w = 2.1; flow = 1; }
      else if (focus && !(focus.has(l.a) && focus.has(l.b))) dim = 0.88;
      else if (onlyPath) dim = 0.8;
      else if (mine) { const many = near.size > 40; col = coral ? C.coral : mix(c, C.bright, many ? 0.3 : 0.75); dim = 0; w = many ? 1.15 : 1.45; }
      else if (over) { col = coral ? C.coral : mix(c, C.bright, 0.6); dim = 0; w = 1.35; }
      else if (near.size) dim = coral ? 0.45 : 0.58;
      wantL[k] = dim; wantW[k] = w; L.fx.array[k * 4 + 2] = flow; lCol.set(col, k * 3);
    });
    L.color.array.set(lCol.subarray(0, m * 3)); L.color.needsUpdate = true; if (now) { lWide.set(wantW); lDim.set(wantL); }
    let r = 0; const ring = (i, c, a, x, y) => { if (r < MAXR && i >= 0 && i < n) { Q.index.array[r] = i; Q.color.array.set([...c, a], r * 4); Q.span.array.set([x, y], r * 2); r++; } };
    ring(sel, C.accent, 2, 1.13, 1.29); if (hn !== sel) ring(hn, C.text, 1, 1.2, 1.29); if (sl >= 0 && links[sl]) for (const i of [links[sl].a, links[sl].b]) if (i !== sel) ring(i, C.accent, 1, 1.1, 1.2);
    for (const i of onPath) if (i !== sel) ring(i, C.accent, 1, 1.1, 1.2);
    rg.instanceCount = r; for (const a of Object.values(Q)) a.needsUpdate = true; easing = true; ease(now ? 1 : 0);
  }
  function ownColor(hex) { const c = rgb(hex || '#7a7a7a'); return Math.max(...c) - Math.min(...c) < 0.06 ? C.link : theme.dark && luma(c) < 0.3 ? mix(c, WHITE, 0.25) : c; }
  function ease(k) {
    let left = 0; const go = (a, w, i) => { const d = w[i] - a[i]; if (Math.abs(d) < 0.004) a[i] = w[i]; else { a[i] += d * k; left++; } };
    for (let i = 0; i < n; i++) { go(nDim, wantDim, i); go(nHot, wantHot, i); N.state.array[i * 4] = nDim[i]; N.state.array[i * 4 + 1] = nHot[i]; }
    for (let i = 0; i < m; i++) { go(lDim, wantL, i); go(lWide, wantW, i); L.fx.array[i * 4] = lDim[i]; L.fx.array[i * 4 + 1] = lWide[i]; }
    N.state.needsUpdate = L.fx.needsUpdate = true; easing = left > 0;
  }

  // ---------- picking, in graph space so a scaled graph needs no special case ----------
  function toLocal(ray) { localRay.copy(ray).applyMatrix4(m1.copy(graph.matrixWorld).invert()); return localRay; }
  function pickNode(ray, coneRad = 1.5 * DEG, sticky = -1) {
    if (!graph.visible) return -1; const { origin: o, direction: d } = toLocal(ray); let best = -1, score = 1;
    for (let i = 0; i < n; i++) {
      if (hid[i]) continue; const x = pos[i * 3] - o.x, y = pos[i * 3 + 1] - o.y, z = pos[i * 3 + 2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t <= 0) continue;
      const len = Math.sqrt(x * x + y * y + z * z), ang = Math.acos(Math.min(1, t / len)), size = Math.asin(Math.min(1, rad[i] / len));
      const s = ang <= size ? -100 + len - (N.state.array[i * 4 + 3] >= 4 ? FRONT : 0) : ang / Math.max(size, coneRad) * (i === sticky ? 0.7 : 1); if (s < score) { score = s; best = i; }
    }
    return best;
  }
  function pickLink(ray, coneRad = 1 * DEG) {
    let best = -1, score = 1, T0 = 0, U0 = 0; pickLink.lastT = api.lastT = 0; if (!graph.visible) return -1; const { origin: o, direction: d } = toLocal(ray);
    for (let k = 0; k < m; k++) {
      const { a, b } = links[k]; if (a >= n || b >= n || hid[a] || hid[b]) continue;
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2]; let ex = pos[b * 3] - ax, ey = pos[b * 3 + 1] - ay, ez = pos[b * 3 + 2] - az; const len = Math.sqrt(ex * ex + ey * ey + ez * ez); if (len < rad[a] + rad[b]) continue;
      ex /= len; ey /= len; ez /= len; const wx = ax - o.x, wy = ay - o.y, wz = az - o.z, ed = ex * d.x + ey * d.y + ez * d.z, we = wx * ex + wy * ey + wz * ez, wd = wx * d.x + wy * d.y + wz * d.z, q = 1 - ed * ed;
      let s = q < 1e-6 ? len / 2 : (ed * wd - we) / q; s = Math.max(rad[a], Math.min(len - rad[b], s)); const t = wd + s * ed; if (t <= 0.02) continue;
      const g = Math.hypot(wx + ex * s - d.x * t, wy + ey * s - d.y * t, wz + ez * s - d.z * t) / t; if (g > coneRad) continue;
      const v = g / coneRad * (k === state.hoverLink || k === state.selectedLink ? 0.7 : wantL[k] > 0.4 ? 1.8 : 1) + t * 0.05; if (v < score) { score = v; best = k; T0 = t; U0 = s / len; }
    }
    if (best >= 0) { // lastT is metres along the world ray, lastU is 0 at link.a and 1 at link.b
      v1.copy(d).multiplyScalar(T0).add(o).applyMatrix4(graph.matrixWorld); pickLink.lastT = api.lastT = v1.distanceTo(ray.origin); pickLink.lastU = api.lastU = U0;
    }
    return best;
  }

  // ---------- labels ----------------------------------------------------------------------
  const EM = 1.12 * DEG, EM_LINK = 0.92 * DEG;
  const scr = new Float32Array(maxNodes * 4); // x, y, angular radius, distance, as seen from the head
  function chooseLabels() {
    const { selectedNode: sel, selectedLink: sl, hoverNode: hn, hoverLink: hl, focus, path } = state, near = new Set(sel >= 0 && adj[sel] ? [sel, ...adj[sel].map(x => x[0])] : []), scale = v2.setFromMatrixScale(graph.matrixWorld).x; q1.copy(eye).invert();
    for (let i = 0; i < n; i++) {
      v1.fromArray(pos, i * 3).applyMatrix4(graph.matrixWorld).sub(head).applyQuaternion(q1); const z = -v1.z, q = i * 4;
      if (hid[i] || z < 0.05) { scr[q + 3] = -1; continue; } scr[q] = v1.x / z; scr[q + 1] = v1.y / z; scr[q + 2] = rad[i] * scale / z; scr[q + 3] = v1.length();
    }
    const had = new Set(shown.map(l => l.key)), hadNode = new Set(shown.map(l => l.i)), boxes = [], out = [], typeCount = new Map(), cap = budget + (sel >= 0 ? 10 : 0);
    const clear = b => !boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    // Nodes under a box: -1 when it may not go there, else how far it must come forward to pass in front of them.
    const room = (b, d, self, strict) => {
      let pull = 0;
      for (let i = 0; i < n; i++) {
        const q = i * 4, z = scr[q + 3]; if (z < 0 || i === self) continue; const r = scr[q + 2] * (i === sel ? 1.3 : 1), x = scr[q], y = scr[q + 1], k = 0.95 * r; if (x + k < b[0] || x - k > b[2] || y + k < b[1] || y - k > b[3]) continue;
        if (!strict && i !== sel && near.has(i) && (x + r * 0.55 < b[0] || x - r * 0.55 > b[2] || y + r * 0.55 < b[1] || y - r * 0.55 > b[3])) { pull = Math.max(pull, d - z + r * z * 1.3); continue; }
        if (strict && z < d + 0.10 * scale && nDim[i] < 0.6) return -1; if (!strict && near.has(i)) return -1; pull = Math.max(pull, d - z + r * z * 1.3);
      }
      return Math.ceil(pull * 12) / 12;
    };
    const ahead = (b, d, self) => { // how far a label that must be read comes forward to pass in front of every node it crosses
      let pull = 0; for (let i = 0; i < n; i++) { const q = i * 4, z = scr[q + 3], r = scr[q + 2], x = scr[q], y = scr[q + 1]; if (z < 0 || i === self || x + r < b[0] || x - r > b[2] || y + r < b[1] || y - r > b[3]) continue; pull = Math.max(pull, d - z + r * z * 1.3); }
      return Math.ceil(pull * 12) / 12;
    };
    const nodeLabel = (i, force) => {
      const q = i * 4, d = scr[q + 3]; if (d < 0 || out.length >= cap && !force) return; const x = scr[q], y = scr[q + 1], r = scr[q + 2]; if (!force && (Math.abs(x) > 1.25 || Math.abs(y) > 1.1)) return;
      const line = atlas.line(names[i]), card = force, sub = card ? atlas.line(clipName(nodes[i].category)) : null, h = card ? 2.45 : 1.15, w = Math.max(line.w, sub ? sub.w * 0.78 : 0) + (card ? 1.1 : 0.2), foot = y - r * (card ? 1.42 : 1.16);
      const e = EM * Math.sqrt(1 + x * x + y * y), b = [x - w / 2 * e, foot - h * e, x + w / 2 * e, foot]; let up = 0;
      if (i === hn && sel >= 0 && i !== sel && scr[sel * 4 + 3] > 0) { // a hover card steps above its node when it would cover the selected one
        const s = sel * 4, k = scr[s + 2] * 1.3; if (b[0] < scr[s] + k && b[2] > scr[s] - k && b[1] < scr[s + 1] + k && b[3] > scr[s + 1] - k - 3 * e) { up = 1; b[1] = y + r * 1.42; b[3] = b[1] + h * e; }
      }
      if (!force && !clear(b)) return; const pull = force ? ahead(b, d, i) : room(b, d, i, !near.has(i)); if (pull < 0) return; boxes.push(b); out.push({ key: `n${i}${card ? 'c' + (i === sel ? 's' : '') + (up ? 'u' : '') : ''}/${pull}`, pull, i, d, line, sub, w, h, card, up, top: up ? -(r * 2.54 / e + h + 0.1) : r * 0.3 / e });
    };
    const linkLabel = (k, force) => {
      const l = links[k]; if (!l || hid[l.a] || hid[l.b] || l.a >= n || l.b >= n) return false; const A = l.a * 4, B = l.b * 4; if (scr[A + 3] < 0 || scr[B + 3] < 0) return false;
      const types = [...new Set((l.edges || []).map(e => String(e.type)))], text = (types[0] || '').slice(0, 44); if (!text || !force && (typeCount.get(text) || 0) >= 3) return false;
      const parts = splitType(text), more = types.length > 1 ? ` +${types.length - 1}` : '', lines = parts.map((t, i) => atlas.line(i === parts.length - 1 ? t + more : t)), w = Math.max(...lines.map(q => q.w)) + 0.9, h = 0.5 + 1.1 * lines.length;
      const far = l.a === sel ? 1 : l.b === sel ? -1 : 0, tries = force ? [0.5] : [0.56, 0.66, 0.46, 0.76];
      for (let t of tries) {
        if (far < 0) t = 1 - t; const d = scr[A + 3] + (scr[B + 3] - scr[A + 3]) * t;
        v1.fromArray(pos, l.a * 3).lerp(v3.fromArray(pos, l.b * 3), t).applyMatrix4(graph.matrixWorld).sub(head).applyQuaternion(q1); const x = v1.x / -v1.z, y = v1.y / -v1.z, e = EM_LINK * Math.sqrt(1 + x * x + y * y), b = [x - w / 2 * e, y - h / 2 * e, x + w / 2 * e, y + h / 2 * e];
        if (!force && (Math.hypot(scr[A] - scr[B], scr[A + 1] - scr[B + 1]) < scr[A + 2] + scr[B + 2] + 0.03 || !clear(b))) continue; const pull = force ? ahead(b, d, -1) : room(b, d, -1, false); if (pull < 0) continue;
        boxes.push(b); out.push({ key: `l${k}${force ? 'c' : ''}@${t}/${pull}`, pull, link: k, t, d, lines, w, h, card: force, coral: l.coral }); typeCount.set(text, (typeCount.get(text) || 0) + 1); return true;
      }
      return false;
    };
    if (hn >= 0 && hn !== sel) nodeLabel(hn, true); if (sel >= 0) nodeLabel(sel, true);
    if (sl >= 0) linkLabel(sl, true); if (hl >= 0 && hl !== sl) linkLabel(hl, true);
    if (sl >= 0 && links[sl]) { nodeLabel(links[sl].a); nodeLabel(links[sl].b); }
    const rank = i => (base[i] - 0.0405) * 30 + rad[i] * scale / Math.max(0.3, scr[i * 4 + 3]) * 12 + (hadNode.has(i) ? 0.35 : 0) - 0.25 * Math.hypot(scr[i * 4], scr[i * 4 + 1]), by = list => list.sort((a, b) => rank(b) - rank(a)), usable = i => !focus || focus.has(i);
    if (path?.size) for (const k of path) if (links[k]) { nodeLabel(links[k].a); nodeLabel(links[k].b); if (path.size < 8) linkLabel(k); }
    const rest = i => i !== sel && i !== hn && usable(i) && scr[i * 4 + 3] > 0;
    if (sel >= 0 && adj[sel]) {
      const mine = by(adj[sel].map(x => x[0]).filter(rest)), via = new Map(adj[sel]); let k = 0; const few = mine.length <= 14;
      mine.slice(0, 60).forEach((i, r) => { nodeLabel(i); if (k < 12 && (few || r < 24) && via.get(i) !== sl && via.get(i) !== hl && linkLabel(via.get(i))) k++; });
    }
    if (!path?.size) by(Array.from({ length: n }, (_, i) => i).filter(i => rest(i) && nDim[i] < 0.6)).slice(0, 140).forEach(i => { if (!out.some(l => l.i === i)) nodeLabel(i); });
    if (out.length !== shown.length || out.some(l => !had.has(l.key))) writeLabels(out);
  }
  function writeLabels(list) {
    const born = new Map(shown.map(l => [l.key, l.born])); list.forEach(l => { l.born = born.get(l.key) ?? clock; }); shown = list; let g = 0;
    const put = (l, kind, x, y, w, h, uv, c, a, em, corner = 0) => { if (g >= MAXG) return; const q = g * 4, w4 = l.card ? -0.001 - (l.pull || 0) : l.pull || 0, e = l.link === undefined ? null : links[l.link]; T.anchor.array.set(e ? [e.a, e.b, l.t, w4] : [l.i, -1, 0, w4], q); T.rect.array.set([x, y, w, h], q); T.uv.array.set(uv, q); T.color.array.set([c[0], c[1], c[2], a], q); T.misc.array.set([kind, em, l.born, corner], q); g++; }, Z4 = [0, 0, 0, 0];
    const write = (l, line, x, y, k, c, em, halo) => { for (const [cell, at] of line.chars) put(l, halo ? 1 : 0, x + (at + (cell.w - 2 / FS) / 2 - PAD / FS) * k, y, cell.w * k, cell.h * k, cell.uv, c, halo ? 0.9 : 1, em); };
    const { selectedNode: sel, selectedLink: sl } = state; if (sel >= 0) { put({ i: sel, born: -9 }, 4, 0, 0, 5.2, 5.2, Z4, C.accent, theme.dark ? 0.42 : 0.34, 0); put({ i: sel, born: -9, card: 1 }, 5, 0, 0, 2.6, 2.6, Z4, C.accent, 0.55, 0); }
    for (const l of list.slice().sort((a, b) => (a.card ? 1 : 0) - (b.card ? 1 : 0) || b.d - a.d)) {
      if (l.link !== undefined) {
        const on = l.link === sl, edge = on ? C.accent : l.coral ? C.coral : C.line; put(l, 2, 0, 0, l.w + 0.16, l.h + 0.16, Z4, edge, 1, EM_LINK, 0.44); put(l, 2, 0, 0, l.w, l.h, Z4, C.card, 1, EM_LINK, 0.36);
        l.lines.forEach((q, i) => write(l, q, -q.w / 2, ((l.lines.length - 1) / 2 - i) * 1.1, 1, on ? C.accent : l.coral ? mix(C.coral, C.text, 0.15) : l.card ? C.text : C.muted, EM_LINK)); continue;
      }
      if (l.card) {
        const y0 = -l.top - l.h / 2 - 0.1; put(l, 2, 0, y0, l.w + 0.16, l.h + 0.16, Z4, l.i === sel ? C.accent : C.line, 1, EM, 0.46); put(l, 2, 0, y0, l.w, l.h, Z4, C.card, 1, EM, 0.38);
        write(l, l.line, -l.line.w / 2, y0 + 0.42, 1, C.text, EM); write(l, l.sub, -l.sub.w * 0.39, y0 - 0.62, 0.78, C.muted, EM); continue;
      }
      write(l, l.line, -l.line.w / 2, -0.62, 1, C.bg, EM, true); write(l, l.line, -l.line.w / 2, -0.62, 1, C.text, EM);
    }
    glyphs = tg.instanceCount = g; for (const a of Object.values(T)) { a.clearUpdateRanges(); a.addUpdateRange(0, g * 4); a.needsUpdate = true; }
  }

  function update(dt, { headPos, headQuat, graphMoving = false } = {}) {
    const t0 = performance.now(); if (headPos) head.copy(headPos); if (headQuat) eye.copy(headQuat); clock += dt; u.uTime.value = clock; u.uHead.value.copy(head); still += dt;
    v1.setFromMatrixPosition(graph.matrixWorld); const D = v1.distanceTo(head), R = R95 * v2.setFromMatrixScale(graph.matrixWorld).x; u.uFog.value.set(Math.max(0.2, D - R * 0.1), D + R * 1.7, theme.fog);
    if (posSeen && still > 0.12) { posSeen = false; fitSizes(); }
    if (sizing) { let left = 0; const k = Math.min(1, dt * 9); for (let i = 0; i < n; i++) { const d = goal[i] - rad[i]; if (Math.abs(d) < 1e-5) rad[i] = goal[i]; else { rad[i] += d * k; left++; } } upload(); sizing = left > 0; dirty = true; }
    if (easing) ease(Math.min(1, dt * 10)); placeFloors();
    labelT += dt; const turned = head.distanceToSquared(lastHead) > 4e-4 || eye.angleTo(lastEye) > 0.05;
    if (n && (dirty || turned || graphMoving) && labelT > (graphMoving || still < 0.1 ? 0.22 : 0.09)) { labelT = 0; dirty = false; lastHead.copy(head); lastEye.copy(eye); chooseLabels(); }
    ms = ms * 0.95 + (performance.now() - t0) * 0.05;
  }
  function stats() {
    const tri = g => !g.index ? 0 : g.index.count / 3 * (g.instanceCount === Infinity || g.instanceCount === undefined ? 1 : g.instanceCount);
    return { nodes: n, links: m, labels: shown.length, glyphs, draws: meshes.filter(x => x.visible).length, trisPerEye: meshes.reduce((s, x) => s + tri(x.geometry), 0), updateMs: ms };
  }
  const api = { setTheme, setFloors, setGraph, setPositions, setState, radius: i => rad[i] || 0, pickNode, pickLink, lastT: 0, lastU: 0.5, update, labelBudget: k => { budget = Math.max(0, k | 0); dirty = true; }, stats,
    labels: () => shown.map(l => ({ node: l.i ?? -1, link: l.link ?? -1, card: !!l.card })), dispose: () => { for (const x of meshes) { x.removeFromParent(); x.geometry.dispose(); x.material.dispose(); } posTex.dispose(); atlas.tex.dispose(); } };
  setTheme('dark'); return api;
}
