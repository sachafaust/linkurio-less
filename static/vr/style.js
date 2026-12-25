// Colours, icons, sizes, widths and captions, by the rules of static/app.js (initStyles to edgeWidth).
// One mutable instance per page. version goes up with each change, so main knows when to derive again.
import { fmt, isDark } from './text.js';

export const CORAL = '#e07a5f';
export const GREY = { dark: { node: '#4a4d55', edge: '#3a3d45' }, light: { node: '#dedede', edge: '#e9e9e9' } };
export const PALETTE = ['#3b78bc', '#5c9bd6', '#1662dd', '#4fb8c9', '#389704', '#8bc34a', '#2e7d32', '#b5b000', '#f37805', '#f7ba75', '#ffb300', '#c62828', '#e57373', '#e377c2', '#caabde', '#9575cd', '#5e35b1', '#835543', '#bcaaa4', '#4a4a4a', '#9e9e9e', '#bdbdbd', '#24292f', '#17becf'];
export const SIZES = [50, 75, 100, 125, 150, 200, 300], WIDTHS = [1, 2, 3, 4, 6];
export const ICON_CHOICES = icons => Object.keys(icons || {}).filter(n => !/^(Menu|Arrow|Chevron|Close|Minus|Plus|Dots|Check|Sort|Refresh|Download|Content|Eye|Format|Palette|Resize|Selection|Select$)/.test(n));

const REV = 2, MIXED = '#9e9e9e', PLAIN = '#7a7a7a', MAX_WIDTH = 7;
const CORAL_EDGE = /TRUST|POLICY|IP_RULE|ALLOWED_BY|ASSUMED_ROLE|ASSUME_ROLE|STS_ASSUMEROLE/i;
const FAMILIES = [[/tag$/i, null], [/GuardDuty|Inspector|CVE|Finding|^Risk$/i, 'findings'], [/^GitHub|^ProgrammingLanguage/i, 'github'], [/^Okta/i, 'okta'], [/^GCP/i, 'gcp'], [/S3|RDS|KMS|Bucket/i, 'storage'],
  [/Vpc|Subnet|SecurityGroup|IpPermission|IpRange|Network/i, 'network'], [/User|Group|Role|Principal|Policy|AccessKey/i, 'identity'], [/Account|EC2|Lambda|LoadBalancer|InstanceProfile|KeyPair|Compute/i, 'compute']];

// ---------- typed colours -----------------------------------------------------------
const NAMES = Object.fromEntries((
  'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 '
  + 'cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 '
  + 'darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 '
  + 'deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 '
  + 'honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 '
  + 'lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 '
  + 'mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 '
  + 'orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 '
  + 'saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 '
  + 'violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32').match(/\S+ \S+/g).map(x => x.split(' ')));

/** '#rrggbb' for #rgb, #rrggbb, rgb() and the CSS names. null for anything else. */
export function parseColor(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map(c => c + c).join('')}`;
  if (Object.hasOwn(NAMES, s)) return `#${NAMES[s]}`;
  const m = /^rgb\(\s*([\d.]+%?)(?:\s*,\s*([\d.]+%?)\s*,\s*|\s+([\d.]+%?)\s+)([\d.]+%?)\s*\)$/.exec(s); if (!m) return null;
  const parts = [m[1], m[2] ?? m[3], m[4]].map(x => Math.round(Math.max(0, Math.min(255, x.endsWith('%') ? parseFloat(x) * 2.55 : Number(x)))));
  return parts.some(Number.isNaN) ? null : `#${parts.map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

// ---------- the instance ------------------------------------------------------------
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => (isObject(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const names = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : null);
const scaleOf = s => (s === 'log' ? 'log' : 'linear');
const positive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function createStyle({ cfg, schema = null, icons = {}, saved = null, guessIcon = null } = {}) {
  if (!cfg) throw new TypeError('style.js: cfg is missing');
  const palette = cfg.fallback_palette?.length ? cfg.fallback_palette : PALETTE, plain = cfg.edges?.default_color || PLAIN;
  // icon: undefined = nothing chosen, so it is guessed. null = the user chose "No icon".
  let cats = new Map(), edges = new Map(), always = false, version = 1, ranges = new Map(), guesses = new Map(), lastNodes = [];

  const familyRule = c => { const d = own(cfg.categories, c); return d && Object.hasOwn(d, 'family') ? d.family || null : FAMILIES.find(([re]) => re.test(String(c || '')))?.[1] || null; };
  const freshCat = (c, color) => { const d = own(cfg.categories, c); return { color, icon: d?.icon || undefined, size: 100, sizeRule: null, valueColors: {}, caption: names(d?.caption), family: familyRule(c) }; };
  const freshEdge = t => ({ color: own(cfg.edges?.colors, t) || plain, width: 1, widthRule: null, caption: ['type'] });
  const catAt = c => { let s = cats.get(c); if (!s) cats.set(c, s = freshCat(c, palette[cats.size % palette.length])); return s; };
  const edgeAt = t => { let s = edges.get(t); if (!s) edges.set(t, s = freshEdge(t)); return s; };

  /** Writes the usable parts of a patch. A colour that cannot be read leaves the old one. */
  function writeCat(category, p) {
    const s = catAt(category); if (!isObject(p)) return;
    if (p.color === null) s.color = own(cfg.categories, category)?.color || MIXED; else if (p.color !== undefined) s.color = parseColor(p.color) || s.color;
    if (Object.hasOwn(p, 'icon')) s.icon = p.icon === null ? null : p.icon && Object.hasOwn(icons || {}, p.icon) ? p.icon : undefined;
    if (positive(p.size)) s.size = p.size;
    if (p.sizeRule !== undefined) s.sizeRule = p.sizeRule?.prop ? { prop: String(p.sizeRule.prop), scale: scaleOf(p.sizeRule.scale) } : null;
    if (isObject(p.valueColors)) s.valueColors = Object.fromEntries(Object.entries(p.valueColors).filter(([, m]) => isObject(m)).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).map(([v, c]) => [v, parseColor(c)]).filter(([, c]) => c))]));
    if (p.caption !== undefined) s.caption = names(p.caption);
    if (p.family !== undefined) s.family = p.family || null;
  }
  function writeEdge(type, p) {
    const s = edgeAt(type); if (!isObject(p)) return;
    if (p.color === null) s.color = freshEdge(type).color; else if (p.color !== undefined) s.color = parseColor(p.color) || s.color;
    if (positive(p.width)) s.width = Math.min(MAX_WIDTH, p.width);
    if (p.widthRule !== undefined) s.widthRule = p.widthRule?.prop ? { prop: String(p.widthRule.prop), scale: scaleOf(p.widthRule.scale), max: positive(p.widthRule.max) ? p.widthRule.max : 1 } : null;
    if (p.caption !== undefined) s.caption = names(p.caption) || ['type'];
  }
  function init(from) {
    cats = new Map(); edges = new Map(); guesses = new Map(); let k = 0;
    for (const c of new Set([...Object.keys(cfg.categories || {}), ...Object.keys(schema?.categories || {})])) cats.set(c, freshCat(c, own(cfg.categories, c)?.color || palette[k++ % palette.length]));
    for (const t of Object.keys(schema?.types || {})) edgeAt(t);
    if (from?.rev !== REV) return;
    for (const [c, s] of Object.entries(from.cat || {})) writeCat(c, s);
    for (const [t, s] of Object.entries(from.edge || {})) writeEdge(t, s);
    always = !!from.edgeCaptionsAlways;
  }
  function measure() {
    const rules = [...cats].filter(([, s]) => s.sizeRule).map(([c, s]) => [c, s.sizeRule.prop]), to = new Map(); if (!rules.length) return to;
    const props = new Map(rules);
    for (const n of lastNodes) {
      const prop = props.get(n.category); if (prop === undefined) continue; const v = Number(n.props?.[prop]); if (Number.isNaN(v)) continue;
      const r = to.get(n.category); if (!r) to.set(n.category, { min: v, max: v }); else { if (v < r.min) r.min = v; if (v > r.max) r.max = v; }
    }
    return to;
  }
  function refresh() {
    const to = measure(), changed = to.size !== ranges.size || [...to].some(([c, r]) => ranges.get(c)?.min !== r.min || ranges.get(c)?.max !== r.max);
    ranges = to; return changed;
  }
  const changed = () => { refresh(); version++; };
  const copyCat = s => ({ ...s, icon: s.icon ?? null, sizeRule: s.sizeRule && { ...s.sizeRule }, valueColors: Object.fromEntries(Object.entries(s.valueColors).map(([k, m]) => [k, { ...m }])), caption: s.caption && [...s.caption] });
  const copyEdge = s => ({ ...s, widthRule: s.widthRule && { ...s.widthRule }, caption: [...s.caption] });

  function iconOf(d) {
    if (d.kind === 'group') return Object.hasOwn(icons || {}, 'SelectGroup') ? 'SelectGroup' : null;
    const s = catAt(d.category); if (s.icon !== undefined) return s.icon; if (!guessIcon) return null;
    if (!guesses.has(d.category)) guesses.set(d.category, guessIcon(d, icons) || null);
    return guesses.get(d.category);
  }
  const captionHost = (kind, name) => (kind === 'edge' ? edgeAt(name) : catAt(name));
  const onCanvas = (G, key) => new Set((key === 'category' ? [...G.doc.nodes.values()] : [...G.doc.raw.values()]).map(x => x[key]));

  const style = {
    get version() { return version; },
    get always() { return always; },
    cat: c => copyCat(catAt(c)),
    /** True when nobody chose the icon: the 2D page then draws none, this page picks one by the name of the category. */
    guessed: c => catAt(c).icon === undefined && !!guessIcon,
    edge: t => copyEdge(edgeAt(t)),
    familyOf: c => cats.get(c)?.family || familyRule(c),
    /** Families on the canvas for the legend, in the order they arrived. shown = at least one category of it is switched on. */
    families(G) {
      const known = new Map((cfg.families || []).map(f => [f.id, f])), out = new Map();
      for (const n of G.doc.nodes.values()) {
        const id = style.familyOf(n.category); if (!id) continue;
        let f = out.get(id); if (!f) out.set(id, f = { id, label: known.get(id)?.label || id, color: known.get(id)?.color || catAt(n.category).color, count: 0, shown: false });
        f.count++; if (!G.doc.filters.cats.has(n.category)) f.shown = true;
      }
      return [...out.values()];
    },

    node(d) {
      const color = style.nodeColor(d), group = d.kind === 'group';
      return { color, ink: isDark(color) ? '#ffffff' : '#303030', icon: iconOf(d), letter: (Array.from(String(d.category || '?'))[0] || '?').toUpperCase(), size: style.nodeSize(d), ring: d.kind === 'hub' ? 'dashed' : 'cream', mixed: group && !!d.mixed, count: group ? d.count : null };
    },
    nodeColor(d) {
      if (d.kind === 'group' && d.mixed) return MIXED;
      const s = catAt(d.category);
      if (d.kind !== 'group') for (const [prop, map] of Object.entries(s.valueColors)) { const v = fmt(d.props?.[prop]); if (Object.hasOwn(map, v)) return map[v]; }
      return s.color;
    },
    nodeCaption(d) {
      if (d.kind === 'group') return d.caption;
      if (d.kind === 'hub') return `${d.category}${d.type ? ` · ${d.type}` : ''} ×${d.approximate ? '~' : ''}${d.count.toLocaleString()}`;
      const s = catAt(d.category), chosen = s.caption?.length ? s.caption : null;
      let parts = (chosen || cfg.fallback_caption || []).map(k => fmt(d.props?.[k])).filter(Boolean); if (!chosen) parts = parts.slice(0, 1);
      const text = parts.join(' - ') || d.category; return text.length > 48 ? `${text.slice(0, 46)}…` : text;
    },
    subtitle(d) {
      if (d.kind === 'group' || d.kind === 'hub') return '';
      const text = fmt(d.props?.email) || fmt(d.props?.id); return text === style.nodeCaption(d) ? '' : text;
    },
    nodeSize(d) {
      if (d.kind === 'group') return 1.6;
      if (d.kind === 'hub') return 1.25 + Math.min(1, Math.log10(Math.max(1, d.count)) / 4);
      const s = catAt(d.category), rule = s.sizeRule;
      if (rule) {
        const v = Number(d.props?.[rule.prop]), r = ranges.get(d.category);
        if (!Number.isNaN(v) && r && r.max > r.min) { const t = rule.scale === 'log' ? Math.log1p(v - r.min) / Math.log1p(r.max - r.min) : (v - r.min) / (r.max - r.min); return 0.6 + 2.4 * Math.max(0, Math.min(1, t)); }
      }
      return s.size / 100;
    },

    edgeColor(e) {
      if (e.hub) return MIXED;
      const c = edgeAt(e.type).color.toLowerCase(); if (c !== plain.toLowerCase() && c !== PLAIN) return c;
      return CORAL_EDGE.test(e.type || '') ? CORAL : c;
    },
    edgeWidth(e) {
      if (e.merged) return Math.min(6, 1.5 + Math.log2(Math.max(1, e.count)));
      const s = edgeAt(e.type), rule = s.widthRule;
      if (rule) { const v = Number(e.props?.[rule.prop]); if (!Number.isNaN(v)) return 1 + Math.min(6, rule.scale === 'log' ? Math.log1p(Math.abs(v)) / 2 : Math.abs(v) / rule.max * 6); }
      return s.width;
    },
    edgeCaption(e) {
      if (e.hub) return ''; if (e.merged) return `${e.type} (${e.count})`;
      return edgeAt(e.type).caption.map(k => (k === 'type' ? e.type : fmt(e.props?.[k]))).filter(Boolean).join(' - ');
    },
    /** The ranges behind sizes by number. Call it with the nodes on the canvas after the document changed. */
    setRanges(nodes) { lastNodes = Array.from(nodes); const moved = refresh(); if (moved) version++; return moved; },

    setCat(category, patch) { writeCat(category, patch); changed(); },
    setValueColor(category, prop, value, color) {
      const s = catAt(category), to = color === null ? null : parseColor(color); if (color !== null && !to) return;
      const map = { ...own(s.valueColors, prop) }; if (to) map[value] = to; else delete map[value];
      s.valueColors = { ...s.valueColors, [prop]: map }; if (!Object.keys(map).length) delete s.valueColors[prop]; changed();
    },
    setEdge(type, patch) { writeEdge(type, patch); changed(); },
    setAlways(on) { if (always !== !!on) { always = !!on; version++; } },
    toggleCaption(kind, name, prop) { const s = captionHost(kind, name), list = s.caption || []; s.caption = list.includes(prop) ? list.filter(p => p !== prop) : [...list, prop]; version++; },
    moveCaption(kind, name, prop, by) {
      const s = captionHost(kind, name), list = [...(s.caption || [])], i = list.indexOf(prop), j = i + by; if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]]; s.caption = list; version++;
    },
    /** max is taken over every relationship given, whatever its type, as widthPop() does. */
    widthRuleFor(type, prop, scale, raws) {
      let max = 1; for (const e of raws) { const v = Math.abs(Number(e.props?.[prop])); if (v > max) max = v; }
      return { prop, scale: scaleOf(scale), max };
    },
    /** Back to /api/styles. "Always show edge captions" stays, as in 2D. */
    reset() { init(null); changed(); },
    /** What is stored. A category without a chosen icon has no icon key, so it is guessed again after a reload. */
    record() {
      return {
        rev: REV, edgeCaptionsAlways: always, edge: Object.fromEntries([...edges].map(([t, s]) => [t, copyEdge(s)])),
        cat: Object.fromEntries([...cats].map(([c, s]) => { const r = copyCat(s); if (s.icon === undefined) delete r.icon; return [c, r]; })),
      };
    },
    categories(G) { const here = onCanvas(G, 'category'); return [...new Set([...here, ...Object.keys(schema?.categories || {})])].sort((a, b) => here.has(b) - here.has(a) || a.localeCompare(b)); },
    types: G => [...new Set([...onCanvas(G, 'type'), ...Object.keys(schema?.types || {})])].sort(byText),
  };
  init(saved); return style;
}
