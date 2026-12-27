"""End-to-end tests for the panels that shape the picture (Filters, Design, Layout, Node and Edge grouping, Minimap) and for the
legend, on static/vr-next.html with real data, by controller and by hand. Same needs as run_vr2_tests.py, whose helpers it uses.

    .venv/bin/python tests/run_vr_shape_tests.py            every check
    .venv/bin/python tests/run_vr_shape_tests.py design     only the groups whose name contains "design"
"""
import os
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_vr2_tests as T  # noqa: E402
from run_vr2_tests import aim, aim_node, check, clear, enter, expect, free_node, nid, press, pull, ready, run, sel, settle, tap_key, tap_node  # noqa: E402

SNAP = "() => Object.fromEntries([...__vr.S.doc.pos].map(([k, p]) => [k, [...p]]))"


def page(b, url, scene="aws", hand=False, **kw):
    pg = T.new_page(b, f"{url}?scene={scene}&layout=force", **kw)
    ready(pg)
    if hand:
        pg.evaluate("dev.primaryInputMode = 'hand'")
    enter(pg)
    return pg


def shot(pg, name):
    pg.wait_for_timeout(350)
    pg.screenshot(path=str(T.SHOTS / f"shape-{name}.png"))


def js(pg, code, arg=None):
    return pg.evaluate(code, arg) if arg is not None else pg.evaluate(code)


def open_panel(pg, name):
    if js(pg, "__vr.S.panel") != name:
        press(pg, "toolbar", name)
    pg.wait_for_function(f"__vr.S.panel === '{name}'")
    settle(pg)


def close_panel(pg):
    if js(pg, "__vr.S.panel"):
        press(pg, js(pg, "__vr.S.panel"), "close")
    settle(pg)


def controls(pg, panel):
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])].map(z => z.id); }", panel)


def texts(pg, panel):
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.ops, ...(p.window?.used ? p.window.list.ops : [])].filter(o => o[0] === 't').map(o => o[3]); }", panel)


def field(pg, panel, name, text):
    """Types into a field with the drawn keyboard and presses Enter."""
    press(pg, panel, name)
    pg.wait_for_function("__vr.typing()")
    # Clear and Enter lie beside the emulated right hand: aimed there, its palm would face the head, which input.js takes for a rest
    side = "left" if js(pg, "dev.primaryInputMode") == "hand" else "right"
    press(pg, "keyboard", "clear", side)
    for ch in text:
        key = "k" + ch
        pg.wait_for_timeout(60)
        if js(pg, "k => !!__vr.buttonAt('keyboard', k)", key):
            press(pg, "keyboard", key)
        else:
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
    got = js(pg, "([p, f]) => __vr.ui.field(p, f)", [panel, name])
    expect(got == text, ("typed", got, "for", text))
    press(pg, "keyboard", "enter", side)
    pg.wait_for_function("!__vr.typing()", timeout=5000)
    settle(pg)


def seek(pg, name):
    """Narrows the long lists of Design. Its first check types into the same field by hand or controller."""
    js(pg, "n => { __vr.app.ui.setField('design', 'find', n); __vr.app.ui.refresh(); }", name)
    settle(pg)


def first(xs, msg):
    expect(xs, msg)
    return xs[0]


# ---------- checks ----------------------------------------------------------------------
def reach(pg, panel, control):
    js(pg, "([p, c]) => __vr.reveal(p, c)", [panel, control])
    pg.wait_for_timeout(120)
    w = js(pg, "([p, c]) => { const w = __vr.buttonAt(p, c); return w && [w.x, w.y, w.z]; }", [panel, control])
    expect(w, f"{panel} does not show {control}")
    return w


def pick_option(pg, panel, control, option):
    """Opens a list box and presses one of its rows."""
    press(pg, panel, control)
    pg.wait_for_function("!!__vr.ui.menuOpen()")
    press(pg, "menu", option)
    settle(pg)


def no_errors(pg):
    expect(not pg.errors, pg.errors[:3])


GREY = "() => __vr.S.G.nodes.filter((n, i) => __vr.S.G.grey[i]).map(n => n.id).sort()"


def filters(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = page(b, url, hand=hand)

    def category():
        open_panel(pg, "filters")
        c = js(pg, "() => { const n = {}; for (const x of __vr.S.doc.nodes.values()) n[x.category] = (n[x.category] || 0) + 1; return Object.keys(n).filter(k => n[k] > 3 && n[k] < 20).sort()[0]; }")
        want = js(pg, "c => [...__vr.S.doc.nodes.values()].filter(n => n.category === c).map(n => n.id).sort()", c)
        dots = lambda: js(pg, "() => __vr.ui.panel('toolbar').list.ops.length")  # noqa: E731
        before, no_dot = js(pg, SNAP), dots()
        press(pg, "filters", "show/" + c)
        settle(pg)
        expect(js(pg, GREY) == want, (len(js(pg, GREY)), len(want)))
        expect(js(pg, "() => __vr.S.G.nodes.every((n, i) => !__vr.S.G.grey[i] || __vr.S.G.badge[i] === -1)"), "a greyed node has a badge")
        expect(js(pg, SNAP) == before and dots() > no_dot, "nodes moved, or no dot on the toolbar")
        shot(pg, f"filters-category-{who}")
        press(pg, "filters", "select/" + c)
        expect(sorted(sel(pg)["nodes"]) == want, "Select all")
        press(pg, "filters", "applied/0")
        expect(js(pg, GREY) == [] and dots() == no_dot, "the chip's x")
        clear(pg)
        return f"{len(want)} {c} grey, selected, and back by the chip"
    check(f"P-51 P-53 P-54 category, {who}", category, pg)

    def value():
        f = js(pg, """() => { const D = __vr.S.doc, by = {}; for (const n of D.nodes.values()) (by[n.category] ||= []).push(n);
          for (const [c, ns] of Object.entries(by).sort()) if (ns.length > 3) for (const p of [...new Set(ns.flatMap(n => Object.keys(n.props)))].sort()) { const got = ns.filter(n => p in n.props); if (got.length < ns.length && got.length && got.every(n => typeof n.props[p] === 'string')) return { c, p, v: got[0].props[p] }; } return null; }""")
        expect(f, "no category with a missing value")
        press(pg, "filters", "cat/" + f["c"])
        press(pg, "filters", f"prop/{f['c']}/{f['p']}")
        expect("Missing values" in texts(pg, "filters"), "no row for missing values")
        press(pg, "filters", f"show/{f['c']}/{f['p']}/{f['v']}")
        settle(pg)
        a = js(pg, GREY)
        expect(a == js(pg, "f => [...__vr.S.doc.nodes.values()].filter(n => n.category === f.c && n.props[f.p] === f.v).map(n => n.id).sort()", f) and a, a)
        shot(pg, f"filters-value-{who}")
        press(pg, "filters", first([c for c in controls(pg, "filters") if c.startswith(f"show/{f['c']}/{f['p']}/∅")], "no switch for missing values"))
        both = js(pg, GREY)
        expect(both == js(pg, "f => [...__vr.S.doc.nodes.values()].filter(n => n.category === f.c && (n.props[f.p] === f.v || n.props[f.p] === undefined)).map(n => n.id).sort()", f) and len(both) > len(a), "missing values")
        press(pg, "filters", "reset")
        press(pg, "filters", "cat/" + f["c"])
        expect(js(pg, GREY) == [], "Reset Filters")
        return f"{f['c']}.{f['p']}: {len(a)} by value, {len(both)} with the missing ones"
    check(f"P-51 P-53 a value, missing values, reset, {who}", value, pg)

    def number():
        f = js(pg, """() => { const by = {}; for (const n of __vr.S.doc.nodes.values()) (by[n.category] ||= []).push(n); let best = null;
          for (const [c, ns] of Object.entries(by).sort()) for (const p of new Set(ns.flatMap(n => Object.keys(n.props)))) { const vs = ns.map(n => n.props[p]).filter(v => v !== undefined && v !== null); if (!vs.length || vs.some(v => typeof v !== 'number')) continue; const d = new Set(vs).size; if (d > 1 && (!best || d > best.d)) best = { c, p, d, min: Math.min(...vs), max: Math.max(...vs) }; } return best; }""")
        expect(f, "no number to filter by")
        key = f"range/{f['c']}/{f['p']}"
        press(pg, "filters", "cat/" + f["c"])
        press(pg, "filters", f"prop/{f['c']}/{f['p']}")
        now = lambda: js(pg, "f => { const b = __vr.S.doc.filters.nums.get(f.c)?.get(f.p); return b ? [b.min, b.max] : null; }", f)  # noqa: E731
        grey = "f => [...__vr.S.doc.nodes.values()].filter(n => { const b = __vr.S.doc.filters.nums.get(f.c)?.get(f.p), v = n.props[f.p]; return b && n.category === f.c && typeof v === 'number' && (b.min !== null && v < b.min || b.max !== null && v > b.max); }).map(n => n.id).sort()"
        hi, lo = reach(pg, "filters", key + "/hi"), reach(pg, "filters", key + "/lo")
        steps = js(pg, "() => __vr.S.doc && __vr.history.list().at")
        aim(pg, lo)
        pg.wait_for_timeout(250)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(120)
        T.sweep(pg, [lo, [(lo[k] + hi[k]) / 2 for k in range(3)]], steps=20)
        shot(pg, f"filters-range-{who}")
        js(pg, "trigger('right', 0)")
        settle(pg)
        half = now()
        third = (f["max"] - f["min"]) * 0.12
        expect(half and half[1] is None and abs(half[0] - (f["min"] + f["max"]) / 2) < third, (half, f))
        expect(js(pg, GREY) == js(pg, grey, f) and js(pg, "() => __vr.history.list().at") == steps + 1, "greyed nodes, or more than one step for one drag")
        if not hand:
            w = reach(pg, "filters", key + "/lo")
            aim(pg, w)
            pg.wait_for_timeout(250)
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 1, 0)")
            pg.wait_for_timeout(120)
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
            settle(pg)
            by = now()[0] - half[0]
            expect(abs(by - (f["max"] - f["min"]) / 16) < 1e-6 * max(1, abs(f["max"])), ("a stick step is one bin", by))
        typed = f["min"] + (f["max"] - f["min"]) * 0.371
        text = f"{typed:.3f}"
        field(pg, "filters", key + "/min", text)
        # compared in the page: a double loses its last digits on the way to Python
        expect(js(pg, "([f, t]) => __vr.S.doc.filters.nums.get(f.c).get(f.p).min === Number(t)", [f, text]), (now(), text))
        expect(js(pg, GREY) == js(pg, grey, f), "greyed nodes of the typed number")
        expect(any("valid ·" in t for t in texts(pg, "filters")), "valid and missing counts")
        n = len(js(pg, GREY))
        press(pg, "filters", "reset")
        press(pg, "filters", "cat/" + f["c"])
        return f"{f['c']}.{f['p']}: dragged to {half[0]:.4g}, typed {text} exactly, {n} grey"
    check(f"P-52 numbers, {who}", number, pg)

    def gone():
        press(pg, "filters", "tab/edges")
        t = js(pg, "() => { const n = {}; for (const e of __vr.S.doc.raw.values()) n[e.type] = (n[e.type] || 0) + 1; return Object.entries(n).filter(([, c]) => c > 1 && c < 12).map(x => x[0]).sort()[0]; }")
        press(pg, "filters", "show/" + t)
        ids = js(pg, "t => [...__vr.S.doc.raw.values()].filter(e => e.type === t).map(e => e.id).sort()", t)
        grey = js(pg, "() => __vr.S.G.curves.flatMap((c, i) => __vr.S.G.curveGrey[i] ? c.ids : []).sort()")
        expect(grey == ids, (len(grey), len(ids)))
        press(pg, "filters", "select/" + t)
        expect(sorted(sel(pg)["edges"]) == ids, "Select all")
        press(pg, "filters", "hide")
        settle(pg)
        expect(js(pg, "() => __vr.S.G.curves.every((c, i) => !__vr.S.G.curveGrey[i] || __vr.S.G.curveHidden[i])"), "Hide filtered items")
        press(pg, "filters", "hide")
        size = js(pg, "__vr.S.doc.raw.size")
        press(pg, "filters", "remove-filtered")
        settle(pg)
        expect(js(pg, "__vr.S.doc.raw.size") == size - len(ids), "Remove filtered")
        tap_key(pg, "left", "x") if not hand else press(pg, "top", "undo")
        settle(pg)
        expect(js(pg, "__vr.S.doc.raw.size") == size, "undo")
        press(pg, "filters", "reset")
        press(pg, "filters", "help")
        pg.wait_for_function("__vr.ui.dialog() === 'help'")
        no_errors(pg)
        return f"{len(ids)} {t}: grey, selected, hidden, removed, undone"
    check(f"P-51 P-54 P-55 relationship types, {who}", gone, pg)
    pg.context.close()


def filters_hand(b, url):
    filters(b, url, hand=True)


COLOR = "c => __vr.S.G.nodes.filter(n => n.category === c && n.kind === 'node').map(n => __vr.style(n).color)"


def design(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = page(b, url, hand=hand)
    cats = js(pg, "() => { const n = {}; for (const x of __vr.S.doc.nodes.values()) n[x.category] = (n[x.category] || 0) + 1; return n; }")
    big = first([c for c in sorted(cats) if 3 < cats[c] < 20], "no category")
    was = js(pg, COLOR, big)[0]

    def color():
        open_panel(pg, "design")
        shown = js(pg, "() => __vr.app.style.categories(__vr.S.G)")
        expect(set(shown[:len(cats)]) == set(cats) and len(shown) > len(cats), "those on the canvas come first")
        field(pg, "design", "find", big.lower()[:12])
        press(pg, "design", "color/" + big)
        expect(len([c for c in controls(pg, "design") if c.startswith("pick/#")]) == 24, "24 swatches")
        press(pg, "design", "pick/#c62828")
        settle(pg)
        expect(set(js(pg, COLOR, big)) == {"#c62828"}, js(pg, COLOR, big)[:2])
        shot(pg, f"design-color-{who}")
        field(pg, "design", "pick/typed", "teal")
        expect(set(js(pg, COLOR, big)) == {"#008080"}, ("a typed name", js(pg, COLOR, big)[:2]))
        field(pg, "design", "pick/typed", "nocolor")
        said = js(pg, "__vr.said")
        expect(set(js(pg, COLOR, big)) == {"#008080"} and "not a color" in said, said)
        press(pg, "design", "pick/reset")
        base = js(pg, "c => __vr.S.cfg.categories?.[c]?.color?.toLowerCase() || '#9e9e9e'", big)  # as in 2D
        expect({c.lower() for c in js(pg, COLOR, big)} == {base}, ("Reset", base, js(pg, COLOR, big)[:2]))
        press(pg, "design", "pick/#c62828")
        press(pg, "design", "color/" + big)
        return f"{big}: swatch, typed, refused, reset"
    check(f"P-86 P-92 node color, {who}", color, pg)

    def icon():
        press(pg, "design", "icon/" + big)
        names = js(pg, """async () => { const names = Object.keys(window.ICONS).filter(n => !/^(Menu|Arrow|Chevron|Close|Minus|Plus|Dots|Check|Sort|Refresh|Download|Content|Eye|Format|Palette|Resize|Selection|Select$)/.test(n)); return names; }""")
        got = [c[6:] for c in controls(pg, "design") if c.startswith("glyph/")]
        expect(got == ["none", *names], (len(got), len(names)))
        press(pg, "design", "glyph/Rocket")
        expect(js(pg, "c => __vr.app.style.cat(c).icon", big) == "Rocket", "the icon")
        shot(pg, f"design-icons-{who}")
        press(pg, "design", "glyph/none")
        expect(js(pg, "c => __vr.app.style.node(__vr.S.G.nodes.find(n => n.category === c)).icon", big) is None, "No icon")
        press(pg, "design", "glyph/Rocket")
        press(pg, "design", "icon/" + big)
        return f"{len(names)} icons and none"
    check(f"P-88 icons, {who}", icon, pg)

    def size():
        i = js(pg, "c => __vr.S.G.nodes.findIndex(n => n.category === c)", big)
        r0 = js(pg, "i => __vr.graphView.baseRadius(i)", i)
        press(pg, "design", "size/" + big)
        press(pg, "design", "percent/200")
        settle(pg)
        r1 = js(pg, "i => __vr.graphView.baseRadius(i)", i)
        expect(abs(r1 / r0 - 2) < 1e-3, (r0, r1))
        shot(pg, f"design-size-{who}")
        press(pg, "design", "percent/100")
        press(pg, "design", "size/" + big)
        seek(pg, "")
        f = js(pg, """() => { const by = {}, S = __vr.S.schema.categories; for (const n of __vr.S.doc.nodes.values()) (by[n.category] ||= []).push(n);
          for (const [c, ns] of Object.entries(by).sort()) for (const [p, t] of Object.entries(S[c]?.props || {})) if (t === 'int' || t === 'float') { const v = new Set(ns.map(n => n.props[p]).filter(x => typeof x === 'number')); if (v.size > 1) return { c, p }; } return null; }""")
        expect(f, "no number in the data schema")
        seek(pg, f["c"])
        press(pg, "design", "size/" + f["c"])
        pick_option(pg, "design", "size/prop", f["p"])
        for scale, fn in (("linear", "(v, a, z) => 0.6 + 2.4 * (v - a) / (z - a)"), ("log", "(v, a, z) => 0.6 + 2.4 * Math.log1p(v - a) / Math.log1p(z - a)")):
            press(pg, "design", "size/scale/" + scale)
            settle(pg)
            bad = js(pg, "([f, src]) => { const G = __vr.S.G, at = eval(src), ns = G.nodes.filter(n => n.category === f.c && typeof n.props[f.p] === 'number'), vs = ns.map(n => n.props[f.p]), a = Math.min(...vs), z = Math.max(...vs); return ns.map(n => [__vr.graphView.baseRadius(G.index.get(n.id)) / 0.0305, at(n.props[f.p], a, z)]).filter(([x, y]) => Math.abs(x - y) > 1e-3); }", [f, fn])
            expect(not bad, (scale, bad[:3]))
        expect(any(t.startswith("↗") for t in texts(pg, "design")), "the row does not name the property")
        pick_option(pg, "design", "size/prop", "")
        press(pg, "design", "size/" + f["c"])
        return f"x{r1 / r0:.2f}; {f['c']} by {f['p']}, linear and log"
    check(f"P-89 node size, {who}", size, pg)

    def by_value():
        f = js(pg, """() => { const by = {}, S = __vr.S.schema.categories; for (const n of __vr.S.doc.nodes.values()) (by[n.category] ||= []).push(n);
          for (const [c, ns] of Object.entries(by).sort()) for (const p of Object.keys(S[c]?.props || {}).sort()) { const v = [...new Set(ns.map(n => n.props[p]).filter(x => typeof x === 'string' && x && !x.includes('\\n')))]; if (v.length > 1 && v.length < 9) return { c, p, v: v.sort()[0] }; } return null; }""")
        seek(pg, f["c"])
        press(pg, "design", "cat/" + f["c"])
        press(pg, "design", f"prop/{f['c']}/{f['p']}")
        press(pg, "design", f"value/{f['c']}/{f['p']}/{f['v']}")
        press(pg, "design", "pick/#389704")
        settle(pg)
        bad = js(pg, "f => __vr.S.G.nodes.filter(n => n.category === f.c && (__vr.style(n).color === '#389704') !== (n.props[f.p] === f.v)).length", f)
        expect(bad == 0, bad)
        shot(pg, f"design-value-{who}")
        press(pg, "design", "pick/reset")
        expect("#389704" not in js(pg, COLOR, f["c"]), "Reset")
        press(pg, "design", "cat/" + f["c"])
        return f"{f['c']}.{f['p']} = {f['v'][:20]}"
    check(f"P-87 color by value, {who}", by_value, pg)

    def edges():
        press(pg, "design", "sub/edges")
        t = js(pg, "() => [...new Set([...__vr.S.doc.raw.values()].map(e => e.type))].sort()[0]")
        seek(pg, t)
        press(pg, "design", "color/" + t)
        press(pg, "design", "pick/#1662dd")
        press(pg, "design", "color/" + t)
        press(pg, "design", "width/" + t)
        press(pg, "design", "px/4")
        settle(pg)
        got = js(pg, "t => __vr.S.G.curves.filter(c => c.type === t).map(c => [c.color, c.width])", t)
        expect(got and all(g == ["#1662dd", 4] for g in got), got[:3])
        shot(pg, f"design-edges-{who}")
        press(pg, "design", "width/" + t)
        n = js(pg, "() => { for (const t of [...new Set([...__vr.S.doc.raw.values()].map(e => e.type))].sort()) for (const e of __vr.S.doc.raw.values()) if (e.type === t) for (const [k, v] of Object.entries(e.props)) if (typeof v === 'number') return { t, k }; return null; }")
        most = None
        if n:
            seek(pg, n["t"])
            press(pg, "design", "width/" + n["t"])
            pick_option(pg, "design", "width/prop", n["k"])
            most = js(pg, "t => { const w = __vr.S.G.curves.filter(c => c.type === t).map(c => c.width); return [Math.min(...w), Math.max(...w)]; }", n["t"])
            expect(1 < most[1] <= 7, most)
            press(pg, "design", "px/1")
            press(pg, "design", "width/" + n["t"])
        return f"{t}: color and 4px; width by {n and n['k']}: {most}"
    check(f"P-90 edge color and width, {who}", edges, pg)

    def captions():
        seek(pg, "")
        press(pg, "design", "tab/captions")
        press(pg, "design", "always")
        expect(js(pg, "__vr.app.style.always"), "Always show edge captions")
        settle(pg)
        shot(pg, f"design-always-{who}")
        press(pg, "design", "always")
        press(pg, "design", "sub/nodes")
        f = js(pg, """() => { const S = __vr.S.schema.categories; for (const n of __vr.S.doc.nodes.values()) { const ps = Object.keys(S[n.category]?.props || {}).filter(p => typeof n.props[p] === 'string' && n.props[p].length && n.props[p].length < 18 && !(__vr.app.style.cat(n.category).caption || []).includes(p)); if (ps.length > 1) return { id: n.id, c: n.category, a: ps[0], b: ps[1], va: n.props[ps[0]], vb: n.props[ps[1]] }; } return null; }""")
        expect(f, "no two short texts")
        cap = lambda: js(pg, "id => __vr.style(__vr.S.doc.nodes.get(id)).caption", f["id"])  # noqa: E731
        seek(pg, f["c"])
        press(pg, "design", "cat/" + f["c"])
        for p in js(pg, "c => __vr.app.style.cat(c).caption || []", f["c"]):
            press(pg, "design", f"drop/{f['c']}/{p}")
        expect("No caption property: using defaults" in texts(pg, "design"), "the text for defaults")
        for p in ("a", "b"):
            press(pg, "design", f"caption/{f['c']}/{f[p]}")
        expect(cap() == f"{f['va']} - {f['vb']}", (cap(), f))
        press(pg, "design", f"earlier/{f['c']}/{f['b']}")
        expect(cap() == f"{f['vb']} - {f['va']}", ("moved", cap()))
        shot(pg, f"design-captions-{who}")
        press(pg, "design", f"drop/{f['c']}/{f['b']}")
        expect(cap() == f["va"], ("removed", cap()))
        return f"{f['va']} - {f['vb']}, turned round, one dropped"
    check(f"P-70 P-91 captions, {who}", captions, pg)

    def kept():
        js(pg, "__vr.store.flush()")
        pg.reload()
        ready(pg)
        expect(set(js(pg, COLOR, big)) == {"#c62828"} and js(pg, "c => __vr.app.style.cat(c).icon", big) == "Rocket", "styles after a reload")
        if hand:
            js(pg, "dev.primaryInputMode = 'hand'")
        enter(pg)
        run(pg, "design.at", category=big)
        settle(pg)
        expect(js(pg, "__vr.S.panel") == "design" and js(pg, "c => !!__vr.buttonAt('design', 'cat/' + c)", big), "design.at with the panel closed")
        other = first([c for c in sorted(cats, reverse=True) if c != big], "")
        run(pg, "design.at", category=other)
        expect(js(pg, "__vr.S.panel") == "design" and js(pg, "c => !!__vr.buttonAt('design', 'cat/' + c)", other), "design.at with the panel open")
        press(pg, "design", "gear")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        pg.wait_for_timeout(300)
        labels = [t for t in texts(pg, "menu")]
        expect([t for t in labels if t.endswith("…") or t.startswith("Reset")] == ["Neo4j connection…", "Wiz connection…", "Diagnostics…", "Canvas budget…", "Reset styles to default"], labels)
        shot(pg, f"design-gear-{who}")
        press(pg, "menu", "reset-styles")
        settle(pg)
        expect(set(js(pg, COLOR, big)) == {was} and js(pg, "__vr.said") == "Styles reset to defaults", (js(pg, "__vr.said"), was))
        pg.reload()
        ready(pg)
        expect(set(js(pg, COLOR, big)) == {was}, "defaults after a reload")
        no_errors(pg)
        return "kept, reset, and the gear's five rows"
    check(f"P-86 P-92 P-127 P-128 reload, gear, reset, {who}", kept, pg)
    pg.context.close()


def design_hand(b, url):
    design(b, url, hand=True)


def layout(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = page(b, url, scene="homer", hand=hand)

    def cards():
        open_panel(pg, "layout")
        before, steps = js(pg, SNAP), js(pg, "__vr.app.history.list().at")
        press(pg, "layout", "layout/hierarchical")
        settle(pg)
        expect(js(pg, "__vr.S.doc.layout.name") == "hierarchical" and js(pg, SNAP) != before and js(pg, "__vr.app.history.list().at") == steps + 1, "a picture is not laid out in one step")
        shot(pg, f"layout-card-{who}")
        js(pg, "__vr.setSel(null)")
        pg.wait_for_timeout(200)
        saved = js(pg, "__vr.S.doc.layout.root")
        press(pg, "layout", "set-root")
        expect(js(pg, "__vr.S.doc.layout.root") == saved, "a root without a selection")
        i = free_node(pg, "n.kind === 'node' && n.id !== __vr.S.doc.layout.root")
        root = nid(pg, i)
        tap_node(pg, i)
        settle(pg)
        press(pg, "layout", "set-root")
        expect(js(pg, "__vr.S.doc.layout.root") == root, "Set the selected node as the root node")
        up = {"TB": (1, -1), "BT": (1, 1), "LR": (0, 1), "RL": (0, -1)}
        for side, (axis, sign) in up.items():
            if side != "TB":
                pick_option(pg, "layout", "side", side)
            settle(pg)
            bad = js(pg, """([root, axis, sign]) => { const G = __vr.S.G, P = __vr.S.rest, d = new Map([[G.index.get(root), 0]]), q = [G.index.get(root)]; for (let h = 0; h < q.length; h++) for (const a of G.adj[q[h]]) if (!d.has(a.to)) { d.set(a.to, d.get(q[h]) + 1); q.push(a.to); }
              const by = []; for (const [i, k] of d) (by[k] ||= []).push(P[i * 3 + axis] * sign); return by.slice(1).filter((l, k) => Math.min(...l) <= Math.max(...by[k])).length; }""", [root, axis, sign])
            expect(bad == 0, (side, "layers overlap", bad))
        expect(js(pg, "__vr.S.doc.layout.root") == root, "the root after a run")
        shot(pg, f"layout-hierarchical-{who}")
        press(pg, "layout", "layout/radial")
        settle(pg)
        far = js(pg, """root => { const G = __vr.S.G, P = __vr.S.rest, r = G.index.get(root), d = new Map([[r, 0]]), q = [r]; for (let h = 0; h < q.length; h++) for (const a of G.adj[q[h]]) if (!d.has(a.to)) { d.set(a.to, d.get(q[h]) + 1); q.push(a.to); }
          const by = []; for (const [i, k] of d) (by[k] ||= []).push(Math.hypot(P[i * 3] - P[r * 3], P[i * 3 + 1] - P[r * 3 + 1], P[i * 3 + 2] - P[r * 3 + 2])); return by.map(l => l.reduce((a, b) => a + b, 0) / l.length); }""", root)
        expect(all(x < y for x, y in zip(far, far[1:])), far)
        press(pg, "layout", "root")
        settle(pg)
        expect(sel(pg)["nodes"] == [root], "a press on the root goes there")
        return f"four directions over {len(far)} layers, then radial {[round(x, 2) for x in far]}"
    check(f"P-64 P-65 P-66 layouts, {who}", cards, pg)

    def force():
        clear(pg)
        pin = nid(pg, free_node(pg, "n.kind === 'node'"))
        run(pg, "pin", ids=[pin], on=True)
        settle(pg)
        p0, before = js(pg, "id => __vr.S.doc.pos.get(id)", pin), js(pg, SNAP)
        js(pg, "() => { window.steps = new Set(); window.chips = new Set(); window.spy = setInterval(() => { steps.add(Array.from(__vr.S.pos.slice(0, 6)).map(v => v.toFixed(4)).join()); if (__vr.S.busy) chips.add(__vr.S.busy.label); }, 15); }")
        press(pg, "layout", "layout/force")
        settle(pg)
        steps, chips = js(pg, "() => { clearInterval(spy); return [steps.size, [...chips]]; }")
        moved = max(abs(a - b) for a, b in zip(js(pg, "id => __vr.S.doc.pos.get(id)", pin), p0))
        expect(steps >= 5 and moved == 0 and any("Laying out" in c for c in chips), (steps, moved, chips))
        press(pg, "top", "undo")
        settle(pg)
        expect(js(pg, SNAP) == before, "undo")
        run(pg, "pin", ids=[pin], on=False)
        look = """async () => { const { TILT } = await import('/vr/sim.js'), { G, rest: P } = __vr.S, n = G.nodes.length, at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          let own = [0, 0], other = [0, 0]; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const s = G.nodes[i].category === G.nodes[j].category ? own : other; s[0] += gap(at(i), at(j)); s[1]++; }
          const xs = [...Array(n).keys()].map(at), mid = [0, 1, 2].map(c => (Math.min(...xs.map(p => p[c])) + Math.max(...xs.map(p => p[c]))) / 2);
          const r = xs.map(p => [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]), half = [0, 1, 2].map(c => Math.max(...r.map(p => Math.abs(p[c])))), on = r.map(p => Math.hypot(p[0] / half[0], p[1] / half[1], p[2] / half[2])).sort((a, b) => a - b);
          return { ratio: own[0] / own[1] / (other[0] / other[1]), floors: Math.min(...[1, -1].map(q => new Set(xs.map(p => Math.round((p[1] * Math.cos(TILT) + q * p[2] * Math.sin(TILT)) * 25))).size)), n, shell: [on[Math.floor(n * 0.1)], on[n - 1]], P: Array.from(P) }; }"""
        last, seen = js(pg, look), {}
        for k in ("families", "layers", "sphere"):
            press(pg, "layout", "layout/" + k)
            settle(pg)
            expect(js(pg, "__vr.S.doc.layout.name") == k, k)
            now = js(pg, look)
            moved = sum(1 for i in range(0, len(now["P"]), 3) if max(abs(now["P"][i + c] - last["P"][i + c]) for c in range(3)) > 0.01)
            expect(moved > now["n"] * 0.8, (k, "hardly anything moved", moved, now["n"]))
            last, seen[k] = now, {x: y for x, y in now.items() if x != "P"}
        expect(seen["families"]["ratio"] < 0.7, ("a family is not together", seen))
        expect(seen["layers"]["floors"] < seen["layers"]["n"] / 3, ("no floors", seen))
        expect(seen["sphere"]["shell"][0] > 0.8 and seen["sphere"]["shell"][1] < 1.2, ("not on a sphere", seen))
        shot(pg, f"layout-extra-{who}")
        return f"{steps} steps seen, the pinned node stayed, one undo; Families, Layers and Sphere run"
    check(f"P-63 P-67 force and the extras, {who}", force, pg)

    def prefs():
        for key in ("pinOnDrag", "incremental", "follow"):
            press(pg, "layout", "pref/" + key)
            expect(js(pg, "k => __vr.store.prefs()[k]", key) is True, key)
            press(pg, "layout", "pref/" + key)
            expect(js(pg, "k => __vr.store.prefs()[k]", key) is False, key)
        out = []
        for on in (False, True):
            if on:
                press(pg, "layout", "pref/pinOnDrag")
                expect(js(pg, "__vr.store.prefs().pinOnDrag") is True, "the switch did not take")
            run(pg, "layout.set", name="force")
            settle(pg)  # a node that still glides is not where the ray goes
            clear(pg)
            i = free_node(pg, "n.kind === 'node'")
            nodeid = nid(pg, i)
            aim_node(pg, i)
            w = js(pg, "i => nodeWorld(i)", i)
            js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(120)
            T.sweep(pg, [w, [w[0] - 0.24, w[1] + 0.32, w[2]]], steps=16)  # a pinch drags after 4 degrees, and the graph stands 3 m away
            js(pg, "trigger('right', 0)")
            settle(pg)
            after = js(pg, "i => nodeWorld(i)", i)
            expect(max(abs(p - q) for p, q in zip(after, w)) > 0.08, ("the drag did not move it", w, after))
            out.append(js(pg, "id => [...__vr.S.doc.pins].join() === (__vr.S.doc.pins.size ? id : '') && __vr.S.doc.pins.size", nodeid))
        press(pg, "layout", "pref/pinOnDrag")
        expect(out == [0, 1], out)
        no_errors(pg)
        return "three switches; a drag pins only with the first one on"
    check(f"P-10 P-48 preferences, {who}", prefs, pg)
    pg.context.close()


def layout_hand(b, url):
    layout(b, url, hand=True)


def groups(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = page(b, url, hand=hand)

    def create():
        open_panel(pg, "nodegroup")
        n = T.nodes(pg)
        press(pg, "nodegroup", "create")
        pg.wait_for_function("__vr.ui.dialog() === 'grouping-rule'")
        pg.wait_for_timeout(400)
        have = js(pg, "() => Object.entries(__vr.S.schema.categories).filter(([, c]) => 'region' in c.props).map(x => x[0]).sort()")
        got = [c[4:] for c in controls(pg, "grouping-rule") if c.startswith("cat/")]
        expect(got == have[:len(got)] and got and js(pg, "__vr.ui.field('grouping-rule', 'title')") == "Region", (got[:3], have[:3]))
        shot(pg, f"groups-dialog-{who}")
        press(pg, "grouping-rule", "all")
        press(pg, "grouping-rule", "ok")
        expect(js(pg, "__vr.ui.dialog()") == "grouping-rule", "a rule without categories")
        press(pg, "grouping-rule", "all")
        press(pg, "grouping-rule", "ok")
        settle(pg)
        r = js(pg, "() => __vr.store.rules()")
        expect(len(r) == 1 and r[0]["prop"] == "region" and r[0]["categories"] == have and not js(pg, "__vr.S.doc.rule"), r)
        press(pg, "nodegroup", "rule/" + r[0]["id"])
        settle(pg)
        gs = js(pg, "() => __vr.S.G.groups.map(g => [g.id, g.members.length, g.open, g.value])")
        want = js(pg, "r => { const m = {}; for (const n of __vr.S.doc.nodes.values()) if (r.categories.includes(n.category) && n.props.region) m[n.props.region] = (m[n.props.region] || 0) + 1; return Object.entries(m).filter(([, c]) => c > 1).length; }", r[0])
        expect(gs and len(gs) == want and all(g[1] >= 2 and not g[2] for g in gs) and T.nodes(pg) == n - sum(g[1] - 1 for g in gs), (gs, want))
        shot(pg, f"groups-on-{who}")
        return f"{len(have)} categories with a region, {len(gs)} groups, hidden members {sum(g[1] for g in gs)}"
    check(f"P-56 P-57 a new rule, {who}", create, pg)

    def members():
        g = js(pg, "() => { const g = __vr.S.G.groups[0]; return { id: g.id, members: g.members }; }")
        press(pg, "nodegroup", "group/" + g["id"])
        rows = [c[7:] for c in controls(pg, "nodegroup") if c.startswith("member/")]
        expect(rows and rows == g["members"][:len(rows)], (rows[:2], g["members"][:2]))
        press(pg, "nodegroup", "toggle/" + g["id"])
        settle(pg)
        expect(js(pg, "id => __vr.S.G.groups.find(g => g.id === id).open", g["id"]), "Expand group")
        press(pg, "nodegroup", "member/" + g["members"][1])
        settle(pg)
        expect(sel(pg)["nodes"] == [g["members"][1]] and T.in_view(pg, js(pg, "id => __vr.index(id)", g["members"][1])), "the member is not selected and in view")
        shot(pg, f"groups-member-{who}")
        press(pg, "nodegroup", "collapse-all")
        settle(pg)
        expect(not any(js(pg, "() => __vr.S.G.groups.map(g => g.open)")), "Collapse all")
        press(pg, "nodegroup", "expand-all")
        settle(pg)
        expect(all(js(pg, "() => __vr.S.G.groups.map(g => g.open)")), "Expand all")
        return f"{len(g['members'])} members listed"
    check(f"P-58 P-59 members, {who}", members, pg)

    def drop():
        js(pg, "__vr.store.flush()")
        pg.reload()
        ready(pg)
        r = js(pg, "() => __vr.store.rules()")
        expect(len(r) == 1 and r[0]["prop"] == "region", ("the rule after a reload", r))
        if hand:
            js(pg, "dev.primaryInputMode = 'hand'")
        enter(pg)
        open_panel(pg, "nodegroup")
        press(pg, "nodegroup", "rule/" + r[0]["id"])  # ?scene= opens the scene anew, without a rule
        settle(pg)
        expect(js(pg, "() => __vr.S.G.groups.length"), "the kept rule does not group")
        press(pg, "nodegroup", "delete/" + r[0]["id"])
        settle(pg)
        expect(js(pg, "() => __vr.store.rules().length") == 0 and not js(pg, "() => __vr.S.G.groups.length"), "Delete did not ungroup")
        return "kept over a reload, and deleting the active rule ungroups"
    check(f"P-125 delete a rule, {who}", drop, pg)

    def edges():
        js(pg, """async () => { const D = await import('/vr/doc.js'), e = [...__vr.S.doc.raw.values()].find(e => e.source !== e.target), more = [1, 2, 3].map(i => ({ id: 'x' + i, type: 'SHAPE_TEST', source: e.source, target: e.target, props: {} }));
          more.push({ id: 'x4', type: 'SHAPE_TEST', source: e.target, target: e.source, props: {} }, { id: 'x5', type: 'SHAPE_LOOP', source: e.source, target: e.source, props: {} }, { id: 'x6', type: 'related (via unselected)', source: e.source, target: e.target, props: {} });
          __vr.history.commit(D.merge(__vr.S.doc, { nodes: [], edges: more }, { budget: __vr.S.budget }).doc, 'test edges'); }""")
        settle(pg)
        curves = "() => __vr.S.G.curves.filter(c => c.ids[0][0] === 'x').map(c => [c.ids.join(), c.type, c.label, c.labelAlways, c.loop, c.dashed])"
        got = js(pg, curves)
        expect(len(got) == 6 and [c[4] for c in got].count(True) == 1 and [c[5] for c in got].count(True) == 1, got)
        open_panel(pg, "edgegroup")
        press(pg, "edgegroup", "group/SHAPE_TEST")
        settle(pg)
        got = js(pg, curves)
        expect(["x1,x2,x3", "SHAPE_TEST", "SHAPE_TEST (3)", True, False, False] in got and len(got) == 4, got)
        shot(pg, f"edge-groups-{who}")
        press(pg, "edgegroup", "group/SHAPE_TEST")
        settle(pg)
        expect(len(js(pg, curves)) == 6, "switched off")
        press(pg, "edgegroup", "close")
        expect(js(pg, "__vr.S.panel") is None, "the close button")
        no_errors(pg)
        return "3 become one with (3); the other direction, the loop and the dashed one stay"
    check(f"P-60 P-120 edge grouping, {who}", edges, pg)
    pg.context.close()


def marks(b, url):
    """What the panels cannot show: how links and nodes look on real data."""
    pg = page(b, url)

    def links():
        got = js(pg, """() => { const re = /TRUST|POLICY|IP_RULE|ALLOWED_BY|ASSUMED_ROLE|ASSUME_ROLE|STS_ASSUMEROLE/i, C = __vr.S.G.curves.filter(c => c.kind !== 'hub'); return [C.filter(c => re.test(c.type)).map(c => c.color), C.filter(c => !re.test(c.type)).map(c => c.color)]; }""")
        expect(got[0] and set(got[0]) == {"#e07a5f"} and "#e07a5f" not in got[1], [sorted(set(x)) for x in got])
        t = js(pg, "() => __vr.S.G.curves.find(c => c.color === '#e07a5f').type")
        run(pg, "style.edge", type=t, patch={"color": "#1662dd"})
        settle(pg)
        expect(js(pg, "t => __vr.S.G.curves.filter(c => c.type === t).every(c => c.color === '#1662dd')", t), "a color of its own wins")
        shot(pg, "marks-links")
        return f"{len(got[0])} coral links; {t} restyled"
    check("P-120 coral links on real data", links, pg)

    def nodes_():
        i = free_node(pg, "n.kind === 'node'")
        run(pg, "pin", ids=[nid(pg, i)], on=True)
        settle(pg)
        expect(js(pg, "() => [...__vr.S.doc.pins].length") == 1, "pin")
        r = js(pg, "() => { const cats = [...new Set([...__vr.S.doc.nodes.values()].filter(n => n.props.region).map(n => n.category))]; return { id: 'm', title: 'M', prop: 'region', categories: cats }; }")
        run(pg, "group.rule", rule=r)
        settle(pg)
        mixed = js(pg, "() => __vr.S.G.groups.filter(g => g.mixed).map(g => __vr.style(__vr.S.G.nodes.find(n => n.id === g.id)).color)")
        expect(mixed and set(mixed) == {"#9e9e9e"}, mixed)
        open_panel(pg, "nodegroup")
        expect("MIXED" in texts(pg, "nodegroup"), "MIXED in the list")
        shot(pg, "marks-nodes")
        no_errors(pg)
        return f"one pin, {len(mixed)} grey mixed groups"
    check("P-121 pin and mixed groups on real data", nodes_, pg)
    pg.context.close()


def groups_hand(b, url):
    groups(b, url, hand=True)


def minimap(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = page(b, url, hand=hand)
    up = "() => __vr.ui.panel('minimap').visible"

    def spot():
        expect(not js(pg, up), "it is off by default")
        if hand:
            press(pg, "zoom", "minimap")
        else:
            js(pg, "dev.controllers.left.updateButtonValue('thumbstick', 1)")
            pg.wait_for_timeout(120)
            js(pg, "dev.controllers.left.updateButtonValue('thumbstick', 0)")
        pg.wait_for_function("__vr.S.prefs.minimap")
        settle(pg)
        v0 = js(pg, "__vr.app.data.minimap.version")
        expect(js(pg, up) and v0 > 0, "not shown")
        pg.wait_for_timeout(600)
        v1 = js(pg, "__vr.app.data.minimap.version")
        expect(v1 <= v0 + 1, ("it repaints while nothing moves", v0, v1))
        shot(pg, f"minimap-{who}")
        # the node that is farthest to one side: press the map where it is drawn
        i = js(pg, "() => { const d = __vr.app.data.minimap.map; let b = 0; for (let i = 0; i < d.n; i++) if (d.show[i] && d.xy[i * 2] < d.xy[b * 2]) b = i; return b; }")
        s0 = js(pg, "() => ({ yaw: __vr.goal().yaw, scale: __vr.goal().scale })")
        w = js(pg, """i => { const p = __vr.ui.panel('minimap'), z = p.zone('map'), m = __vr.app.data.minimap, x = z.x + z.w / 2 + m.map.xy[i * 2] * m.k, y = z.y + z.h / 2 - m.map.xy[i * 2 + 1] * m.k, v = p.at(x, y).applyMatrix4(p.mesh.matrixWorld); return [v.x, v.y, v.z]; }""", i)
        aim(pg, w)
        pg.wait_for_timeout(250)
        pull(pg)
        settle(pg)
        off = js(pg, """i => { const R = __vr.room(), T = __vr.ui.group.parent, v = T.worldToLocal(__vr.world(i)), c = Math.cos(R.g), s = Math.sin(R.g), y = v.y * c - v.z * s, z = v.y * s + v.z * c; return [v.x / -z - (R.l + R.r) / 2, y / -z - (R.t + R.b) / 2]; }""", i)
        s1 = js(pg, "() => ({ yaw: __vr.goal().yaw, scale: __vr.goal().scale })")
        expect(max(map(abs, off)) < 0.04 and s0 == s1, (off, s0, s1))
        shot(pg, f"minimap-pressed-{who}")
        v2 = js(pg, "__vr.app.data.minimap.version")
        js(pg, "dev.quaternion.set(0, 0.17, 0, 0.985)")
        pg.wait_for_timeout(500)
        expect(js(pg, "__vr.app.data.minimap.version") > v2, "the frame does not follow the head")
        js(pg, "dev.quaternion.set(0, 0, 0, 1)")
        run(pg, "fit")
        settle(pg)
        press(pg, "zoom", "minimap")
        expect(not js(pg, up), "off again")
        no_errors(pg)
        return f"the spot ends {max(map(abs, off)):.3f} from the middle of the free view"
    check(f"P-69 minimap, {who}", spot, pg)

    def legend():
        clear(pg)
        fam = js(pg, "() => __vr.app.style.families(__vr.S.G).map(f => [f.id, f.label, f.color, f.count])")
        T.aim(pg, T.empty_spot(pg))
        pg.wait_for_function("__vr.ui.folded('legend')", timeout=15000)
        expect(not any(f[1] in texts(pg, "legend") for f in fam), "folded it shows only the colours")
        js(pg, "id => __vr.reveal('legend', id)", "family/" + fam[0][0])
        t = texts(pg, "legend")
        expect(fam and all(f[1] in t for f in fam), (fam, t))
        want = js(pg, "f => [...__vr.S.doc.nodes.values()].filter(n => __vr.app.style.familyOf(n.category) === f).map(n => n.id).sort()", fam[0][0])
        press(pg, "legend", "family/" + fam[0][0])
        settle(pg)
        expect(js(pg, GREY) == want and len(want) == fam[0][3], "a press greys the family")
        shot(pg, f"legend-{who}")
        press(pg, "legend", "family/" + fam[0][0])
        expect(js(pg, GREY) == [], "and back")
        return ", ".join(f[1] for f in fam)
    check(f"P-93 legend, {who}", legend, pg)

    def cost():
        out = {}
        for name in ("filters", "design", "layout", "nodegroup", "edgegroup"):
            run(pg, "panel", name=name)
            settle(pg)
            out[name] = js(pg, "async n => { const t = performance.now(); for (let i = 0; i < 20; i++) __vr.ui.panel(n).relayout(); const ms = (performance.now() - t) / 20, u = __vr.ui.panel(n).uploads; await new Promise(r => setTimeout(r, 500)); return [Math.round(ms * 100) / 100, __vr.ui.panel(n).uploads - u, __vr.stats.draws]; }", name)
        expect(all(v[1] == 0 and v[2] < 150 for v in out.values()), out)
        return out
    check(f"cost: ms per layout, uploads at rest, draw calls, {who}", cost, pg)
    pg.context.close()


def minimap_hand(b, url):
    minimap(b, url, hand=True)


def light(b, url):
    pg = page(b, url)

    def themes():
        run(pg, "theme")
        for n in ("filters", "design", "layout"):
            open_panel(pg, n)
            shot(pg, f"light-{n}")
        press(pg, "design" if js(pg, "__vr.S.panel") == "design" else "layout", "close")
        no_errors(pg)
        return "captures"
    check("P-114 light theme", themes, pg)
    pg.context.close()


GROUPS = [marks, filters, filters_hand, design, design_hand, layout, layout_hand, groups, groups_hand, minimap, minimap_hand, light]


def main():
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-shape-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
           "GX_CONFIG": str(folder / "gx.local.json"), "GX_CACHE_DIR": str(folder / "cache")}
    env.pop("GX_QUERIES", None)
    with open(folder / "server.log", "w") as log:
        srv = subprocess.Popen([sys.executable, "-c", T.quest.START, str(T.ROOT / "server.py")], env=env, cwd=T.ROOT, stdout=log, stderr=subprocess.STDOUT)
    url = f"http://localhost:{port}/vr-next.html"
    try:
        for _ in range(120):
            try:
                urllib.request.urlopen(url, timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            gpu = ["--use-angle=metal", "--enable-gpu"] if sys.platform == "darwin" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            b = p.chromium.launch(headless=True, args=gpu)
            for g in GROUPS:
                if len(sys.argv) < 2 or any(o in g.__name__ for o in sys.argv[1:]):
                    try:
                        g(b, url)
                    except Exception as e:  # noqa: BLE001
                        T.RESULTS.append((g.__name__, False))
                        print(f"FAIL {g.__name__} stopped: {e}", flush=True)
                        traceback.print_exc(limit=4)
            b.close()
    finally:
        srv.terminate()
        srv.wait(timeout=10)
    ok = sum(r[1] for r in T.RESULTS)
    print(f"\n{ok}/{len(T.RESULTS)} passed")
    return 0 if T.RESULTS and ok == len(T.RESULTS) else 1


if __name__ == "__main__":
    sys.exit(main())
