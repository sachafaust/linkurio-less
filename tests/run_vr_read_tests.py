"""End-to-end tests for the panels that read the graph: the selection panel (node, edge, edge group, group, hub, several), its
tables, the search, the advanced search and Selective expand. static/vr-next.html with real data, by controller and by hand.
Same needs as run_vr2_tests.py, whose helpers it uses.

    .venv/bin/python tests/run_vr_read_tests.py             every check
    .venv/bin/python tests/run_vr_read_tests.py search      only the groups whose name contains "search"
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
from run_vr2_tests import aim, aim_node, check, clear, enter, expect, free_node, free_nodes, nid, nodes, press, pull, ready, rest_hands, run, sel, settle, tap_key, tap_node  # noqa: E402


def page(b, url, scene="aws", hand=False, before=None, **kw):
    pg = T.new_page(b, f"{url}?scene={scene}&layout=force", before=before, **kw)
    ready(pg)
    if hand:
        pg.evaluate("dev.primaryInputMode = 'hand'")
    enter(pg)
    return pg


def shot(pg, name):
    pg.wait_for_timeout(350)
    pg.screenshot(path=str(T.SHOTS / f"read-{name}.png"))


def js(pg, code, arg=None):
    return pg.evaluate(code, arg) if arg is not None else pg.evaluate(code)


def controls(pg, panel):
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])].map(z => z.id); }", panel)


def texts(pg, panel):
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.ops, ...(p.window?.used ? p.window.list.ops : [])].filter(o => o[0] === 't').map(o => o[3]); }", panel)


def field(pg, panel, name, text):
    """Types into a field with the drawn keyboard and presses Enter."""
    press(pg, panel, name)
    pg.wait_for_function("__vr.typing()")
    for _ in range(js(pg, "([p, f]) => __vr.ui.field(p, f).length", [panel, name])):
        js(pg, "__vr.ui.key({ t: 'backspace' })")
    for ch in text:
        k = "k" + ch
        pg.wait_for_timeout(60)
        if js(pg, "k => !!__vr.buttonAt('keyboard', k)", k):
            key(pg, k)
        else:
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
    key(pg, "enter")
    pg.wait_for_function("!__vr.typing()")
    settle(pg)


def first(xs, msg):
    expect(xs, msg)
    return xs[0]


def key(pg, k):
    """A key of the drawn keyboard: the trigger for a controller, a fingertip through the key for a hand."""
    if js(pg, "dev.primaryInputMode") != "hand":
        return press(pg, "keyboard", k)
    pg.wait_for_function("k => __vr.buttonAt('keyboard', k)", arg=k, timeout=15000)
    js(pg, """() => { if (!window.tips) { window.tips = {}; const f = __vr.ui.poke; __vr.ui.poke = (s, t) => { tips[s] = [...t]; return f(s, t); }; }
      const h = dev.hands.right; h.position.set(0.22, 1.3, -0.2); h.quaternion.set(0, 0, 0, 1); }""")
    pg.wait_for_timeout(200)
    slot = js(pg, "() => Object.entries(tips).sort((a, b) => b[1][0] - a[1][0])[0][0]")
    for d in (0.05, 0.04, 0.03, 0.02, 0.01, 0.003, -0.004, -0.01, -0.012, 0.0, 0.02, 0.04, 0.06):  # metres in front of the key
        js(pg, """([slot, k, d]) => { const w = __vr.buttonAt('keyboard', k) || window.keyWas; window.keyWas = w; const e = [0 - w.x, 1.6 - w.y, 0 - w.z], n = Math.hypot(...e), p = dev.hands.right.position, t = tips[slot];
          p.set(p.x + w.x + e[0] / n * d - t[0], p.y + w.y + e[1] / n * d - t[1], p.z + w.z + e[2] / n * d - t[2]); }""", [slot, k, d])
        pg.wait_for_timeout(60)
    rest_hands(pg)
    pg.wait_for_timeout(150)


# ---------- checks ----------------------------------------------------------------------
def only(pg, nodes=(), edges=()):
    run(pg, "select.only", nodes=list(nodes), edges=list(edges))
    settle(pg)


def ids_of(pg, js_filter, k=1):
    out = js(pg, "([f, k]) => { const ok = new Function('n', 'return ' + f); return [...__vr.S.doc.nodes.values()].filter(ok).slice(0, k).map(n => n.id); }", [js_filter, k])
    expect(len(out) == k, f"only {len(out)} of {k}: {js_filter}")
    return out


def state(pg, panel="selection"):
    return js(pg, "n => __vr.ui.panel(n).state", panel)


def visible(pg, panel):
    return js(pg, "n => !!__vr.ui.panel(n)?.visible", panel)


def menu_rows(pg):
    pg.wait_for_function("__vr.ui.panel('menu')?.visible")
    pg.wait_for_timeout(200)
    return controls(pg, "menu")


def positions(pg):
    return js(pg, "Object.fromEntries([...__vr.S.doc.pos].map(([k, p]) => [k, [...p]]))")


def panel_text(pg, panel="selection"):
    return "\n".join(str(t) for t in texts(pg, panel))


def selection_node(b, url, hand=False):
    pg = page(b, url, hand=hand)
    tag = " by hand" if hand else ""

    def opens():
        expect(not visible(pg, "selection"), "open with nothing selected")
        i = free_node(pg, "n.kind === 'node' && Object.keys(n.props).length > 3")
        tap_node(pg, i)
        settle(pg)
        expect(visible(pg, "selection"), "the panel stays away")
        n = js(pg, "i => __vr.S.nodes[i]", i)
        t = panel_text(pg)
        solid = "".join(t.split())  # long names and ids run over two lines
        expect("".join(js(pg, "i => __vr.app.style.nodeCaption(__vr.S.nodes[i])", i).split()) in solid and "#" + n["id"].split(":")[-1] in t and n["category"].upper() in t and "100%" in t, t)
        shot(pg, "node" + ("-hand" if hand else ""))
        return n["category"]
    check("P-75 P-76 a pressed node opens its panel" + tag, opens, pg)

    def order():
        i = ids_of(pg, "n.category === 'AWSRole'")[0]
        only(pg, [i])
        got = js(pg, """async id => { const { sections } = await import('/vr/text.js'), n = __vr.S.doc.nodes.get(id), rel = {}; for (const e of __vr.S.doc.raw.values()) if (e.source === id || e.target === id) rel[e.type] = (rel[e.type] || 0) + 1;
          return sections(n, { rel }).sections.map(s => s.title); }""", i)
        t = texts(pg, "selection")
        at = [t.index(x) for x in got if x in t]
        expect(len(at) == len(got) and at == sorted(at) and got[0] == "Identity", (got, at))
        return got
    check("P-76 groups in 2D order" + tag, order, pg)

    def copy():
        press(pg, "selection", "copy/arn")
        n = js(pg, "__vr.S.doc.nodes.get(__vr.sel().nodes[0])")
        expect(js(pg, "__vr.store.text()") == n["props"]["arn"], js(pg, "__vr.store.text()"))
        expect(js(pg, "__vr.said") == "Copied the value", js(pg, "__vr.said"))
        press(pg, "selection", "copy-id")
        expect(js(pg, "__vr.store.text()") == n["id"], "id not copied")
        press(pg, "selection", "q")
        pg.wait_for_function("__vr.typing()")
        key(pg, "paste")
        expect(js(pg, "__vr.ui.field('selection', 'q')") == n["id"], js(pg, "__vr.ui.field('selection', 'q')"))
        js(pg, "() => { __vr.ui.blur(); __vr.ui.setField('selection', 'q', ''); }")
        settle(pg)
        return "value, id, Paste key"
    check("P-79 copy value and id, then the Paste key" + tag, copy, pg)

    def search():
        a, c = ids_of(pg, "n.category === 'AWSRole' && n.props.arn", 2)
        only(pg, [a])
        field(pg, "selection", "q", "arn")
        z = [x for x in controls(pg, "selection") if x.startswith("prop/")]
        expect(z and all(js(pg, "([id, k]) => (k + JSON.stringify(__vr.S.doc.nodes.get(id).props[k])).toLowerCase().includes('arn')", [a, x[5:]]) for x in z), z)
        only(pg, [c])
        expect(js(pg, "__vr.ui.field('selection', 'q')") == "arn", "the term is gone")
        z2 = [x for x in controls(pg, "selection") if x.startswith("prop/")]
        expect(z2 and "prop/firstseen" not in z2, z2)
        js(pg, "__vr.ui.setField('selection', 'q', '')")
        settle(pg)
        return f"{len(z)} and {len(z2)} rows"
    check("P-78 property search stays for the next node" + tag, search, pg)

    def walk():
        run(pg, "fit")
        a, c, d = free_nodes(pg, 3, "n.kind !== 'group'")
        ids = [nid(pg, x) for x in (a, c, d)]
        only(pg, [ids[0]])
        run(pg, "centre", ids=[ids[0]])
        settle(pg)
        cam = js(pg, "() => { const g = __vr.app.space.goal(); return [g.yaw, g.pitch, g.scale]; }")
        for x in ids[1:]:
            run(pg, "goto", id=x, kind="node")
            settle(pg)
        press(pg, "selection", "back")
        settle(pg)
        press(pg, "selection", "back")
        settle(pg)
        expect(sel(pg)["nodes"] == [ids[0]], "not back at the first")
        now = js(pg, "() => { const g = __vr.app.space.goal(); return [g.yaw, g.pitch, g.scale]; }")
        expect(T.close(cam, now, 0.03), (cam, now))
        press(pg, "selection", "forward")
        settle(pg)
        expect(sel(pg)["nodes"] == [ids[1]], "forward failed")
        return "two back, one forward"
    check("P-134 walk back and forward" + tag, walk, pg)
    if hand:
        expect(not pg.errors, pg.errors)
        pg.context.close()
        return

    def strip():
        only(pg, ids_of(pg, "n.category === 'AWSRole'"))
        z = [x for x in controls(pg, "selection") if x in ("close", "locate", "expand", "remove", "export", "more")]
        expect(z == ["close", "locate", "expand", "remove", "export", "more"], z)
        press(pg, "selection", "expand")
        pg.wait_for_function("__vr.ui.panel('menu1')?.visible || __vr.ui.panel('menu')?.visible")
        settle(pg)
        pg.wait_for_timeout(800)
        shot(pg, "strip-expand")
        t = js(pg, "() => ['menu', 'menu1'].flatMap(n => { const p = __vr.ui.panel(n); return p?.visible ? [...p.list.ops, ...(p.window?.used ? p.window.list.ops : [])].filter(o => o[0] === 't').map(o => o[3]) : []; })")
        js(pg, "__vr.ui.closeMenu()")
        press(pg, "selection", "more")
        more = menu_rows(pg)
        expect(len(more) > 4, more)
        shot(pg, "strip-more")
        js(pg, "__vr.ui.closeMenu()")
        cam = js(pg, "__vr.app.space.goal().scale")
        press(pg, "selection", "locate")
        settle(pg)
        expect(js(pg, "__vr.app.space.goal().scale") != cam, "Locate did nothing")
        run(pg, "fit")
        n = nodes(pg)
        press(pg, "selection", "remove")
        settle(pg)
        expect(nodes(pg) == n - 1, (n, nodes(pg)))
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, "undo")
        return t[:6]
    check("P-37 six buttons in 2D order, each works", strip, pg)

    def empties():
        i = js(pg, "() => { for (const n of __vr.S.doc.nodes.values()) if (Object.values(n.props || {}).some(v => v === '' || v === null || Array.isArray(v) && !v.length)) return n.id; }")
        if not i:
            i = ids_of(pg, "n.category === 'AWSRole'")[0]
            js(pg, """async id => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, [{ id, props: { ...d.nodes.get(id)?.props, nothing: '' } }])); }""", i)
        long = "word " * 60
        js(pg, """async ([id, long]) => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, [{ id, props: { ...d.nodes.get(id)?.props, longtext: long, document: { alpha: { beta: [1, 2] }, gamma: true } } }])); }""", [i, long])
        only(pg, [i])
        n = len(controls(pg, "selection"))
        expect("empty" in controls(pg, "selection") and "more/longtext" in controls(pg, "selection"), controls(pg, "selection"))
        press(pg, "selection", "empty")
        expect(len(controls(pg, "selection")) >= n and "Hide empty properties" in panel_text(pg), "no empties")
        press(pg, "selection", "more/longtext")
        expect("more/longtext" not in controls(pg, "selection"), "still short")
        js(pg, "__vr.reveal('selection', 'prop/document')")
        shot(pg, "nested")
        t = panel_text(pg)
        expect("alpha" in t and "beta" in t and "gamma" in t, t)
        press(pg, "selection", "empty")
        return "empties, 300 characters, nested"
    check("P-77 empty properties, Show more, nested values", empties, pg)

    def links():
        i = ids_of(pg, "n.category === 'AWSRole'")[0]
        js(pg, """async id => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, [{ id, props: { ...d.nodes.get(id)?.props, web: 'https://example.invalid/page', bad: 'https://user:pw@example.invalid/' } }])); }""", i)
        only(pg, [i])
        press(pg, "selection", "prop/bad")
        rows = menu_rows(pg)
        expect("copy" in rows and "save-link" not in rows, rows)
        js(pg, "__vr.ui.closeMenu()")
        press(pg, "selection", "prop/web")
        rows = menu_rows(pg)
        expect({"copy", "save-link", "open-link", "search", "select"} <= set(rows), rows)
        shot(pg, "value-menu")
        press(pg, "menu", "save-link")
        expect(js(pg, "__vr.store.links().map(l => l.url)") == ["https://example.invalid/page"], js(pg, "__vr.store.links()"))
        return "saved; a link with a password stays text"
    check("P-80 save a web link", links, pg)

    def values():
        i = ids_of(pg, "n.category === 'AWSRole' && n.props._module_name")[0]
        only(pg, [i])
        n = js(pg, "id => { const v = __vr.S.doc.nodes.get(id).props._module_name; return [...__vr.S.doc.nodes.values()].filter(n => n.category === 'AWSRole' && n.props._module_name === v).length; }", i)
        if "prop/_module_name" not in controls(pg, "selection"):
            press(pg, "selection", next(x for x in controls(pg, "selection") if x.startswith("fold/")))
        press(pg, "selection", "prop/_module_name")
        menu_rows(pg)
        press(pg, "menu", "select")
        settle(pg)
        expect(len(sel(pg)["nodes"]) == n, (n, len(sel(pg)["nodes"])))
        return f"{n} selected"
    check("VR only: select all with this value", values, pg)

    def neo():
        only(pg, ids_of(pg, "n.category === 'AWSRole'"))
        z = js(pg, "() => __vr.ui.panel('selection').list.zones.filter(z => ['neo4j', 'cypher'].includes(z.id)).map(z => [z.id, z.off || null])")
        expect(z[0][0] == "neo4j" and "cannot reach" in z[0][1] and z[1][0] == "cypher", z)
        return z[1]
    check("P-81 Open in Neo4j is there, off, with its reason", neo, pg)

    def swatch():
        off = js(pg, "() => __vr.ui.panel('selection').list.zones.find(z => z.id === 'design').off || null")
        expect(not off, off)
        press(pg, "selection", "design")
        settle(pg)
        expect(js(pg, "__vr.S.panel") == "design" and js(pg, "__vr.ui.panel('design').state.at") == "AWSRole", js(pg, "[__vr.S.panel, __vr.ui.panel('design').state.at]"))
        shot(pg, "design")
        press(pg, "selection", "design")
        settle(pg)
        expect(visible(pg, "design"), "a second press closed it")
        run(pg, "panel", name="design")
        return "Design at AWSRole"
    check("P-128 the swatch opens Design", swatch, pg)

    def closing():
        press(pg, "selection", "close")
        settle(pg)
        expect(not visible(pg, "selection") and visible(pg, "selection-tab"), "no tab")
        only(pg, ids_of(pg, "n.category !== 'AWSRole'"))
        expect(not visible(pg, "selection"), "a new selection opened it")
        shot(pg, "closed")
        pg.wait_for_timeout(600)
        pg.reload()
        ready(pg)
        enter(pg)
        only(pg, ids_of(pg, "n.category === 'AWSRole'"))
        expect(not visible(pg, "selection") and visible(pg, "selection-tab"), "forgotten after a reload")
        press(pg, "selection-tab", "open")
        settle(pg)
        expect(visible(pg, "selection") and not visible(pg, "selection-tab"), "the tab did not open it")
        return "closed over a new selection and a reload"
    check("P-75 closed stays closed, the tab opens it", closing, pg)

    def leave():
        i = ids_of(pg, "n.category === 'AWSRole'")[0]
        js(pg, """async id => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, [{ id, props: { ...d.nodes.get(id)?.props, web: 'https://example.invalid/two' } }])); }""", i)
        only(pg, [i])
        press(pg, "selection", "prop/web")
        menu_rows(pg)
        press(pg, "menu", "open-link")
        pg.wait_for_function("!__vr.presenting", timeout=10000)
        pg.wait_for_selector("#keep a[href='https://example.invalid/two']", timeout=5000)
        return "the session ended, the link is on the page"
    check("P-80 open now leaves VR and shows the link", leave, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def selection_hand(b, url):
    selection_node(b, url, hand=True)


def selection_edges(b, url):
    pg = page(b, url)

    def edge():
        k = T.aim_link(pg)
        pull(pg)
        settle(pg)
        e = js(pg, "id => __vr.S.doc.raw.get(id)", sel(pg)["edges"][0])
        t = panel_text(pg)
        expect(e["type"] in t and "source" in t and "target" in t, t)
        shot(pg, "edge")
        press(pg, "selection", "end/target")
        settle(pg)
        expect(sel(pg) == {"nodes": [e["target"]], "edges": []}, sel(pg))
        return k["key"][:40]
    check("P-83 a pressed link: type, ends as links", edge, pg)

    def rel():
        i = ids_of(pg, "n.category === 'AWSAccount'")[0]
        only(pg, [i])
        press(pg, "selection", "tab/rel")
        z = [x for x in controls(pg, "selection") if x.startswith("to/")]
        total = js(pg, "id => [...__vr.S.doc.raw.values()].filter(e => e.source === id || e.target === id).length", i)
        expect(z and len(z) < total, (len(z), total))
        shot(pg, "links")
        e = js(pg, "id => __vr.S.doc.raw.get(id)", z[1][3:])
        press(pg, "selection", z[1])
        settle(pg)
        expect(sel(pg)["nodes"] == [e["source"] if e["target"] == i else e["target"]], "the other end is not selected")
        press(pg, "selection", "tab/props")
        return f"{len(z)} of {total} rows laid out"
    check("relationships of a hub: rows, press walks along", rel, pg)

    def merged():
        ty = js(pg, """async () => { const { patchNodes } = await import('/vr/doc.js'); const m = new Map(); for (const e of __vr.S.doc.raw.values()) { const k = [e.source, e.target].sort().join('|') + e.type; m.set(k, [...(m.get(k) || []), e]); } return [...m.values()].sort((a, b) => b.length - a.length)[0].map(e => [e.id, e.type, e.source, e.target]); }""")
        # two copies of one relationship with numbers, so that there is something to add up
        js(pg, """([id]) => { const e = __vr.S.doc.raw.get(id), put = (n, x) => ({ ...e, id: 'made' + n, props: { weight: x, score: x / 2, firstseen: 1, lastupdated: 2, name: 'x' } }); __vr.app.history.facts(d => { const raw = new Map(d.raw); raw.set('made1', put(1, 3)); raw.set('made2', put(2, 6)); return { ...d, raw }; }); }""", ty[0])
        run(pg, "edgegroup", type=ty[0][1], on=True)
        settle(pg)
        k = js(pg, "() => __vr.S.G.curves.find(c => c.ids.includes('made1')).ids")
        only(pg, edges=k)
        t = panel_text(pg)
        for x in (f"{ty[0][1]} ({len(k)})", f"{len(k)} grouped edges", "weight (2)", "score (2)", "Sum", "9", "4.50", "3", "6", "2.25"):
            expect(x in t, (x, t))
        expect("firstseen" not in t and "lastupdated" not in t, t)
        shot(pg, "edgegroup")
        press(pg, "selection", "ungroup")
        settle(pg)
        expect(not js(pg, "t => __vr.S.doc.edgeGroups.has(t)", ty[0][1]), "still grouped")
        return f"{len(k)} edges, two numbers"
    check("P-62 merged edges: sum, average, min, max", merged, pg)

    def group():
        cat, prop = js(pg, "() => { const m = new Map(); for (const n of __vr.S.doc.nodes.values()) for (const [k, v] of Object.entries(n.props || {})) if (typeof v === 'string' && v) { const key = JSON.stringify([n.category, k, v]); m.set(key, (m.get(key) || 0) + 1); } return JSON.parse([...m].filter(([, n]) => n > 2 && n < 12)[0][0]).slice(0, 2); }")
        run(pg, "group.rule", rule={"id": "t", "title": "Made", "prop": prop, "categories": [cat]})
        settle(pg)
        g = js(pg, "() => { const g = __vr.S.G.groups[0]; return { id: g.id, members: g.members, caption: g.caption }; }")
        only(pg, [g["id"]])
        t = panel_text(pg)
        expect(g["caption"] in t and f"x{len(g['members'])}" in t, t)
        shot(pg, "group")
        z = [x for x in controls(pg, "selection") if x.startswith("member/")]
        expect(len(z) > 1, z)
        press(pg, "selection", z[1])
        settle(pg)
        expect(sel(pg)["nodes"] == [z[1][7:]], (sel(pg), z[1]))
        expect(js(pg, "id => __vr.S.G.index.has(id)", z[1][7:]), "the member is not reached")
        return f"{len(g['members'])} members"
    check("P-84 collapsed group: a member is reached", group, pg)

    def open_group():
        g = js(pg, "() => { const g = __vr.S.G.groups[0]; return { id: g.id, open: g.open, members: g.members }; }")
        expect(g["open"], "the group is closed")
        shown = js(pg, "id => __vr.S.G.index.has(id)", g["id"])
        run(pg, "select.only", nodes=[g["id"]])
        settle(pg)
        z = [x for x in controls(pg, "selection") if x.startswith("member/")]
        shot(pg, "group-open")
        expect(z, f"no member list for an open group (in the graph: {shown}, selected: {sel(pg)})")
        press(pg, "selection", z[-1])
        settle(pg)
        expect(sel(pg)["nodes"] == [z[-1][7:]], sel(pg))
        return f"{len(g['members'])} members"
    check("P-58 open group: the panel lists members, a press goes there", open_group, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def partial(b, url):
    calls = []

    def before(pg):
        def answer(route):
            calls.append(route.request.post_data_json)
            if len(calls) == 1:
                return route.fulfill(status=502, json={"error": "made up failure"})
            i = calls[-1]["ids"][0]
            route.fulfill(json={"nodes": [{"id": i, "category": "AWSRole", "labels": ["AWSRole"], "props": {"name": "read later", "id": "x"}, "partial": False}]})
        pg.route("**/api/nodes", answer)
    pg = page(b, url, before=before)
    pg.errors.clear()

    def reads():
        i, = ids_of(pg, "n.category === 'AWSRole'")
        calls.clear()
        js(pg, """async id => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, [{ id, partial: true, props: { name: 'half' } }])); }""", i)
        run(pg, "select.only", nodes=[i])
        pg.wait_for_function("__vr.ops.propsState(__vr.sel().nodes[0])?.error", timeout=10000)
        settle(pg)
        expect("Could not read the properties" in panel_text(pg), panel_text(pg))
        shot(pg, "partial-error")
        pg.wait_for_timeout(500)
        expect(len(calls) == 1, f"{len(calls)} reads before Retry")
        z = [x for x in controls(pg, "selection") if "etry" in x or "note" in x]
        expect(z, controls(pg, "selection"))
        press(pg, "selection", z[0])
        pg.wait_for_function("id => !__vr.S.doc.nodes.get(id).partial", arg=i, timeout=10000)
        settle(pg)
        expect("read later" in panel_text(pg) and len(calls) == 2, (len(calls), panel_text(pg)))
        return "one read, error, Retry, values"
    check("P-82 a partial node is read once, Retry reads again", reads, pg)
    pg.context.close()


def tables(b, url):
    pg = page(b, url)

    def many():
        ids = ids_of(pg, "true", 60)
        edges = js(pg, "[...__vr.S.doc.raw.keys()].slice(0, 30)")
        only(pg, ids, edges)
        t = panel_text(pg)
        expect("Selection Information" in t and "60 NODES" in t and "30 EDGES" in t, t)
        shot(pg, "many")
        z = [x for x in controls(pg, "selection") if x.startswith("jump/")]
        press(pg, "selection", "chips")
        all_ = [x for x in menu_rows(pg) if x.startswith("jump/")]
        shot(pg, "many-chips")
        expect(len(all_) > len(z) > 0, (len(z), len(all_)))
        press(pg, "menu", all_[len(all_) // 2])
        pg.wait_for_timeout(300)
        w = js(pg, "key => { const p = __vr.ui.panel('selection'); return [p.window.scroll, p.state.marks.get(key)]; }", all_[len(all_) // 2][5:])
        expect(w[0] > 0, w)
        return f"{len(all_)} tables, jumped to {w}"
    check("P-85 several: counts, jump chips", many, pg)

    def pages():
        cat = js(pg, "() => { const m = {}; for (const n of __vr.S.doc.nodes.values()) m[n.category] = (m[n.category] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1])[0]; }")
        ids = ids_of(pg, f"n.category === '{cat[0]}'", cat[1])
        extra = 0
        if cat[1] < 12:
            ids = js(pg, "c => { const src = [...__vr.S.doc.nodes.values()].find(n => n.category === c), out = []; __vr.app.history.facts(d => { const nodes = new Map(d.nodes), pos = new Map(d.pos); for (let i = 0; i < 12; i++) { const id = 'made' + i; nodes.set(id, { ...src, id, props: { name: 'made ' + i, size: [100, 9, 25, 3, 1000, 7, 8, 11, 12, 13, 14, 2][i] } }); pos.set(id, [i / 10, 0.3, 0]); out.push(id); } return { ...d, nodes, pos }; }); return out; }", cat[0])
            extra = 12
        else:
            js(pg, """async ids => { const { patchNodes } = await import('/vr/doc.js'); __vr.app.history.facts(d => patchNodes(d, ids.map((id, i) => ({ id, props: { size: [100, 9, 25, 3, 1000][i % 5] + i } })))); }""", ids)
        only(pg, ids)
        key = "n:" + cat[0]
        rows = lambda: [x for x in controls(pg, "selection") if x.startswith(key + "/row/")]  # noqa: E731
        expect(len(rows()) == 10, len(rows()))
        for _ in range(8):
            if f"{key}/col/p:size" in controls(pg, "selection"):
                break
            press(pg, "selection", f"{key}/col>")
        press(pg, "selection", f"{key}/col/p:size")
        get = "ids => ids.map(id => __vr.S.doc.nodes.get(id).props.size)"
        v = js(pg, get, [r.split("/row/")[1] for r in rows()])
        expect(v == sorted(v) and len(v) == 10, v)
        shot(pg, "table-sorted")
        press(pg, "selection", f"{key}/>")
        expect(1 <= len(rows()) <= 10, len(rows()))
        w = js(pg, get, [r.split("/row/")[1] for r in rows()])
        expect(min(w) >= max(v), (v, w))
        press(pg, "selection", f"{key}/<")
        r = rows()[0].split("/row/")[1]
        js(pg, "() => { window.pulses = []; const v = __vr.app.view, f = v.pulse.bind(v); v.pulse = a => { pulses.push([...a]); f(a); }; }")
        press(pg, "selection", rows()[0])
        expect(js(pg, "id => pulses.length && pulses.at(-1).includes(__vr.index(id))", r), "no pulse")
        pg.wait_for_timeout(700)
        cam = js(pg, "() => JSON.stringify(__vr.app.space.camera())")
        press(pg, "selection", rows()[0])
        js(pg, "() => trigger('right', 1)")
        pg.wait_for_timeout(60)
        js(pg, "() => trigger('right', 0)")
        settle(pg)
        moved = js(pg, "() => JSON.stringify(__vr.app.space.camera())") != cam
        expect(len(sel(pg)["nodes"]) == len(ids), "the selection changed")
        expect(moved, "a double press did not centre")
        return f"{len(ids)} rows of {cat[0]}{' (made up)' if extra else ''}: numbers sorted, page 2, pulse, centre"
    check("P-85 table: numeric sort, pager, pulse, centre", pages, pg)

    def narrow():
        ids = ids_of(pg, "true", 60)
        only(pg, ids)
        n = js(pg, "() => __vr.ui.panel('selection').window.height")
        field(pg, "selection", "q", "role")
        k = js(pg, "() => __vr.ui.panel('selection').window.height")
        expect(k < n, (n, k))
        js(pg, "() => { __vr.ui.setField('selection', 'q', ''); }")
        settle(pg)
        key = js(pg, "() => [...__vr.ui.panel('selection').state.marks.keys()][0]")
        press(pg, "selection", "wide/" + key)
        settle(pg)
        expect(js(pg, "__vr.ui.dialog()") == "table", "no dialog")
        shot(pg, "table-wide")
        z = [x for x in controls(pg, "table") if x.startswith("wide/row/")]
        press(pg, "table", z[0])
        settle(pg)
        expect(js(pg, "__vr.ui.dialog()") is None and sel(pg)["nodes"] == [z[0].split("/row/")[1]], sel(pg))
        return f"{n} to {k} pixels; wide table"
    check("P-85 the search narrows the tables; the wide table", narrow, pg)

    def stick():
        ids = ids_of(pg, "n.category === 'AWSRole'", 2)
        only(pg, ids)
        w = js(pg, "() => { const w = __vr.buttonAt('selection', 'n:AWSRole/col/#'); return [w.x, w.y, w.z]; }")
        aim(pg, w)
        pg.wait_for_timeout(250)
        a = [x for x in controls(pg, "selection") if x.startswith("n:AWSRole/col/")]
        js(pg, "dev.controllers.right.updateAxes('thumbstick', 1, 0)")
        pg.wait_for_timeout(200)
        js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        pg.wait_for_timeout(200)
        c = [x for x in controls(pg, "selection") if x.startswith("n:AWSRole/col/")]
        expect(a != c and a[0] == c[0], (a, c))
        return f"{a[1:]} to {c[1:]}"
    check("P-85 the stick pages the columns", stick, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def paths(b, url, hand=False):
    pg = page(b, url, hand=hand)
    tag = " by hand" if hand else ""
    P = "__vr.app.data.path"
    # a made-up piece of graph with a known answer: a-b-c-d without a hub, a-hub-d with one, and an end nobody reaches
    js(pg, """() => { const src = [...__vr.S.doc.nodes.values()].find(n => n.category === 'AWSRole'), H = __vr.app.history;
      const at = { pa: [-0.5, 0.35, 0.3], pb: [-0.2, 0.55, 0.3], pc: [0.15, 0.55, 0.3], pd: [0.45, 0.35, 0.3], phub: [0, 0.1, 0.3], palone: [0.5, -0.3, 0.3] }, E = (id, source, target, type, props = {}) => [id, { id, source, target, type, props: { ...props, firstseen: 1700000000 } }];
      H.facts(d => { const nodes = new Map(d.nodes), pos = new Map(d.pos), raw = new Map(d.raw); for (const [id, p] of Object.entries(at)) { nodes.set(id, { ...src, id, degree: id === 'phub' ? 80 : 3, props: { name: 'made ' + id, region: 'eu-west-1', arn: 'made:' + id } }); pos.set(id, p); }
        for (const [k, e] of [E('e1', 'pa', 'pb', 'CAN_ASSUME', { via: 'trust' }), E('e2', 'pc', 'pb', 'READS'), E('e2b', 'pc', 'pb', 'READS'), E('e3', 'pc', 'pd', 'WRITES'), E('h1', 'phub', 'pa', 'RESOURCE'), E('h2', 'phub', 'pd', 'RESOURCE')]) raw.set(k, e); return { ...d, nodes, pos, raw }; }); }""")
    settle(pg)
    rows = lambda: [x for x in controls(pg, "path") if x.startswith("row/")]  # noqa: E731
    route = lambda: js(pg, f"() => {{ const p = {P}; return p && (p.routes[p.at] || null); }}")  # noqa: E731

    def two():
        only(pg, ["pa", "pd"])
        press(pg, "selection", "path")
        settle(pg)
        expect(visible(pg, "path") and not visible(pg, "selection"), "the Path panel is not in its place")
        expect(route() == ["pa", "pb", "pc", "pd"], route())
        expect(js(pg, "!__vr.app.captured"), "still picking")
        shot(pg, "path" + ("-hand" if hand else ""))
        return "at once"
    check("P-136 two selected nodes, Find path" + tag, two, pg)

    def listed():
        t = texts(pg, "path")
        want = ["1 made pa", "↓ CAN_ASSUME", "2 made pb", "↑ READS", "× 2", "3 made pc", "↓ WRITES", "4 made pd"]
        at = [t.index(x) for x in want if x in t]
        expect(len(at) == len(want), (want, t))
        rank = {x: t.index(x) for x in want if x != "× 2"}
        expect(list(rank.values()) == sorted(rank.values()), rank)
        expect("via: trust" in t and any("eu-west-1" in str(x) for x in t), t)
        expect(js(pg, "() => __vr.masks().pathCurves.reduce((a, b) => a + b, 0)") >= 3, "links are not marked")
        return want
    check("P-138 rows in order, type, direction, parallel count" + tag, listed, pg)

    if not hand:
        def seen():
            run(pg, "path.find", **{"from": "pa", "to": "pd"})
            settle(pg)
            pg.wait_for_timeout(600)
            shot(pg, "path-space")
            lab = js(pg, "() => __vr.graphView.labels().filter(l => l.node >= 0).map(l => [__vr.id(l.node), l.text])")
            got = {k: v for k, v in lab if k in ("pa", "pb", "pc", "pd")}
            expect(got == {"pa": "1 From · made pa", "pb": "2 · made pb", "pc": "3 · made pc", "pd": "4 To · made pd"}, got)
            links_ = js(pg, "() => __vr.graphView.labels().filter(l => l.link >= 0).map(l => l.text)")
            expect({"CAN_ASSUME", "WRITES"} <= set(links_), links_)
            out = [i for i in js(pg, "() => ['pa', 'pb', 'pc', 'pd'].map(id => __vr.index(id))") if not js(pg, "i => { const R = __vr.room(), v = __vr.ui.group.parent.worldToLocal(__vr.world(i)), a = v.x / -v.z; return a > R.l + 0.07 && a < R.r - 0.07; }", i) or not T.in_view(pg, i)]  # 4 degrees for half a caption
            expect(not out, f"behind a panel: {out}")
            expect(js(pg, "() => __vr.stats.draws") < 150 and js(pg, "() => __vr.stats.tris") < 600000, js(pg, "__vr.stats"))
            return f"{got}, {js(pg, '() => __vr.stats.draws')} draw calls"
        check("P-145 numbers and captions of the route, clear of the panels", seen, pg)

    def opened():
        press(pg, "path", "row/0")
        settle(pg)
        expect(js(pg, f"{P}.open") == "pa" and sel(pg)["nodes"] == ["pa"], (js(pg, f"{P}.open"), sel(pg)))
        z = [x for x in controls(pg, "path") if x.startswith("prop/")]
        same = js(pg, "async () => { const { sections } = await import('/vr/text.js'), n = __vr.S.doc.nodes.get('pa'); return sections(n, { rel: {}, showEmpty: false, query: '' }).sections.filter(s => s.id !== 'relationships' && !s.folded).flatMap(s => s.rows.map(r => 'prop/' + r.key)); }")
        expect(z and set(same) == set(z), (z, same))
        shot(pg, "path-open" + ("-hand" if hand else ""))
        press(pg, "path", "row/1")
        settle(pg)
        z = [x for x in controls(pg, "path") if x.startswith("prop/")]
        expect(z == ["prop/firstseen", "prop/via"] or set(z) == {"prop/via", "prop/firstseen"}, z)
        expect(js(pg, f"{P}.open") == "step/0" and sel(pg)["edges"] == ["e1"] and route(), sel(pg))
        press(pg, "path", "step/>")
        settle(pg)
        expect(sel(pg)["nodes"] == ["pb"], sel(pg))
        press(pg, "path", "row/2")
        settle(pg)
        return "node and relationship, one open at a time, stepped on"
    check("P-139 a row opens to all properties, the path stays" + tag, opened, pg)

    def slots():
        press(pg, "path", "close")
        settle(pg)
        expect(not visible(pg, "path") and js(pg, "__vr.S.path === null"), "Close path")
        only(pg, ["pa"])
        press(pg, "selection", "path")
        settle(pg)
        expect("Point at a node, or search" in panel_text(pg, "path") and js(pg, f"{P}.picking") == "to", panel_text(pg, "path"))
        run(pg, "fit")
        settle(pg)
        i = free_node(pg, "n.id !== 'pa' && n.category !== 'x' && __vr.S.doc.nodes.has(n.id)")
        aim_node(pg, i)
        shot(pg, "path-slots" + ("-hand" if hand else ""))
        pull(pg)
        settle(pg)
        expect(js(pg, f"{P}.to.id") == nid(pg, i), "To is not what was pressed")
        press(pg, "path", "clear/to")
        settle(pg)
        expect(js(pg, f"{P}.picking") == "to" and js(pg, f"{P}.to") is None, "not cleared")
        press(pg, "path", "q")
        pg.wait_for_function("__vr.typing()")
        for ch in "admin":
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
        pg.wait_for_function("__vr.app.data.pathSearch?.items?.length", timeout=15000)
        settle(pg)
        one = [x for x in controls(pg, "path") if x.startswith("pick/")][0]
        press(pg, "path", one)
        settle(pg)
        expect(js(pg, f"{P}.to.id") == one[5:], "the search did not fill To")
        js(pg, "() => { __vr.run({ cmd: 'path.fill', args: { side: 'to', node: __vr.S.doc.nodes.get('pd') } }); }")
        settle(pg)
        press(pg, "path", "swap")
        settle(pg)
        expect(route() == ["pd", "pc", "pb", "pa"] and "↑ WRITES" in texts(pg, "path"), (route(), texts(pg, "path")))
        press(pg, "path", "slot/to")
        settle(pg)
        expect(js(pg, f"{P}.picking") == "to", "To cannot be replaced")
        press(pg, "path", "close")
        settle(pg)
        expect(js(pg, "__vr.app.data.path === null && !__vr.app.captured"), "still picking after Close")
        return "press, clear, search, swap, replace, cancel"
    check("P-137 the slots" + tag, slots, pg)

    def expands():
        run(pg, "path.find", **{"from": "pa", "to": "pd"})
        settle(pg)
        real = ids_of(pg, "n.category === 'AWSRole' && !n.id.startsWith('p')")[0]
        # a route that ends in a real node with neighbours that are not on the canvas
        far = js(pg, "async () => { const { hiddenCount } = await import('/vr/doc.js'); return [...__vr.S.doc.nodes.keys()].filter(id => id.includes(':')).map(id => [hiddenCount(__vr.S.doc, id), id]).filter(x => x[0] > 0 && x[0] < 30).sort((a, b) => a[0] - b[0])[0]; }")
        expect(far, f"no node with hidden neighbours, {real}")
        js(pg, "id => __vr.app.history.facts(d => { const raw = new Map(d.raw); raw.set('x1', { id: 'x1', source: 'pd', target: id, type: 'MADE', props: {} }); return { ...d, raw }; })", far[1])
        run(pg, "path.find", **{"from": "pc", "to": far[1]})
        settle(pg)
        r = route()
        expect(r and r[-1] == far[1], r)
        n, had = nodes(pg), js(pg, "[...__vr.S.doc.nodes.keys()]")
        press(pg, "path", "expand/" + far[1])
        settle(pg)
        pg.wait_for_function("!__vr.S.busy", timeout=30000)
        settle(pg)
        expect(nodes(pg) > n and route() == r and visible(pg, "path"), (n, nodes(pg), route()))
        dims = js(pg, "old => { const M = __vr.masks(); return [...__vr.S.doc.nodes.keys()].filter(id => !old.includes(id)).map(id => M.dim[__vr.index(id)]); }", had)
        expect(dims and not any(dims), dims)
        shot(pg, "path-expanded" + ("-hand" if hand else ""))
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n and route() == r and visible(pg, "path"), (nodes(pg), n, route()))
        i = js(pg, "id => __vr.index(id)", far[1])
        run(pg, "centre", ids=[far[1]])
        settle(pg)
        aim_node(pg, i)
        pull(pg, hold=60)
        pull(pg, hold=60)
        pg.wait_for_timeout(300)
        settle(pg)
        pg.wait_for_function("!__vr.S.busy", timeout=30000)
        settle(pg)
        expect(nodes(pg) > n and route() == r and visible(pg, "path"), ("double tap", n, nodes(pg), route()))
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n and route() == r, "undo of the double tap")
        return f"{n} nodes and {far[0]} hidden; row and double tap"
    check("P-140 expanding keeps the path, undo takes only the new" + tag, expands, pg)
    if hand:
        expect(not pg.errors, pg.errors)
        pg.context.close()
        return

    def hubs():
        run(pg, "path.find", **{"from": "pa", "to": "pd"})
        settle(pg)
        expect(route() == ["pa", "pb", "pc", "pd"], route())
        press(pg, "path", "avoid")
        settle(pg)
        r = js(pg, f"{P}.routes")
        expect(r[0] == ["pa", "pb", "pc", "pd"] and ["pa", "phub", "pd"] in r, r)
        press(pg, "path", "avoid")
        settle(pg)
        js(pg, "() => __vr.app.history.facts(d => { const raw = new Map(d.raw); raw.delete('e3'); return { ...d, raw }; })")
        run(pg, "path.find", **{"from": "pa", "to": "pd"})
        settle(pg)
        t = panel_text(pg, "path")
        expect(route() == ["pa", "phub", "pd"] and "Only connected through made phub" in t.replace("\n", " "), (route(), t))
        shot(pg, "path-hub")
        js(pg, "() => __vr.app.history.facts(d => { const raw = new Map(d.raw); raw.set('e3', { id: 'e3', source: 'pc', target: 'pd', type: 'WRITES', props: {} }); return { ...d, raw }; })")
        return "3 steps win over 2; the hub-only case says so"
    check("P-141 Avoid hubs", hubs, pg)

    def several():
        run(pg, "path.find", **{"from": "pa", "to": "pd"})
        settle(pg)
        press(pg, "path", "avoid")
        settle(pg)
        a = route()
        expect("Route 1 of" in panel_text(pg, "path"), panel_text(pg, "path"))
        press(pg, "path", "route/>")
        settle(pg)
        c = route()
        expect(c != a and "Route 2 of" in panel_text(pg, "path"), (a, c))
        press(pg, "path", "route/<")
        settle(pg)
        expect(route() == a, route())
        press(pg, "path", "avoid")
        return f"{a} and {c}"
    check("P-143 stepping through the routes", several, pg)

    def straight():
        run(pg, "path.find", **{"from": "pa", "to": "pd"})
        settle(pg)
        was = positions(pg)
        press(pg, "path", "straighten")
        settle(pg)
        now = positions(pg)
        y = [now[k][1] for k in ("pa", "pb", "pc", "pd")]
        expect(max(y) - min(y) < 1e-6 and visible(pg, "path"), y)
        shot(pg, "path-straight")
        run(pg, "undo")
        settle(pg)
        expect(all(T.close(was[k], positions(pg)[k], 1e-6) for k in ("pa", "pb", "pc", "pd")), "one undo does not put it back")
        return "a level line, one undo"
    check("Straighten is one undo step", straight, pg)

    def nothing():
        pg.sent.clear()
        run(pg, "path.find", **{"from": "pa", "to": "palone"})
        settle(pg)
        t = panel_text(pg, "path").replace("\n", " ")
        expect("No path" in t and "in the database" in t and {"avoid", "again", "expand/pa", "expand/palone"} <= set(controls(pg, "path")) and "database" not in controls(pg, "path"), (t, controls(pg, "path")))
        shot(pg, "path-none")
        js(pg, "() => __vr.app.history.facts(d => { const raw = new Map(d.raw); raw.set('late', { id: 'late', source: 'pd', target: 'palone', type: 'LATE', props: {} }); return { ...d, raw }; })")
        press(pg, "path", "again")
        settle(pg)
        expect(route() and route()[-1] == "palone", route())
        return "said, with next steps"
    check("P-144 nothing found", nothing, pg)

    def closes():
        tap_key(pg, "right", "b")
        settle(pg)
        expect(not visible(pg, "path") and js(pg, "__vr.S.path === null"), "B does not close the path")
        return "B closes it"
    check("Path: B closes it", closes, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def paths_hand(b, url):
    paths(b, url, hand=True)


def paths_database(b, url):
    pg = page(b, url)

    def far():
        import json
        ids = js(pg, "() => __vr.app.api('/api/search?type=edge&limit=200&q=MEMBER_OF').then(r => { const all = r.edges.filter(e => !__vr.S.doc.nodes.has(e.source) && !__vr.S.doc.nodes.has(e.target)); for (const a of all) for (const b of all) if (a.target === b.target && a.source !== b.source) return [a.sourceNode, b.sourceNode]; return null; })")
        expect(ids, "no pair in the database")
        n, steps = nodes(pg), js(pg, "() => __vr.app.history.list().at")
        pg.sent.clear()
        js(pg, "() => { __vr.run({ cmd: 'path.find' }); }")
        settle(pg)
        js(pg, "async ([a, b]) => { await __vr.run({ cmd: 'path.fill', args: { side: 'from', node: a } }); await __vr.run({ cmd: 'path.fill', args: { side: 'to', node: b } }); }", ids)
        pg.wait_for_function("__vr.app.data.path && !__vr.app.data.path.busy && !__vr.S.busy", timeout=60000)
        settle(pg)
        r = js(pg, "() => __vr.app.data.path?.routes")
        q = [json.loads(d) for _, u, d in pg.sent if u.endswith("/api/cypher")]
        expect(r and 2 <= len(r[0]) <= 7 and len(r) <= 5, (r, q and q[0]["query"], js(pg, "() => __vr.app.data.path?.error")))
        expect(q and all("{1,6}" in x["query"] and "LIMIT 5" in x["query"] for x in q), q)
        at = js(pg, "() => __vr.app.history.list().at")
        expect(nodes(pg) > n and at == steps + 1, (n, nodes(pg), steps, at))
        shot(pg, "path-database")
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, (n, nodes(pg)))
        return f"{len(r)} routes, first of {len(r[0]) - 1} relationships, one undo step"
    check("P-142 a target off the canvas is found in the database", far, pg)

    def wiz():
        a, c = ids_of(pg, "n.category === 'AWSRole'", 2)
        js(pg, "() => { window.was = __vr.S.source; __vr.S.source = { ...was, kind: 'graphql', id: 'made' }; }")
        run(pg, "path.find", **{"from": a, "to": c})
        settle(pg)
        off = js(pg, "() => { const p = __vr.ui.panel('path'); return p.window.list.zones.find(z => z.id === 'database').off; }")
        js(pg, "() => { __vr.S.source = was; }")
        run(pg, "path.end")
        expect("Neo4j" in (off or ""), off)
        return off
    check("P-142 off with its reason on another source", wiz, pg)

    def menus():
        a, c = ids_of(pg, "n.category === 'AWSRole'", 2)
        only(pg, [a, c])
        press(pg, "selection", "more")
        z = menu_rows(pg)
        expect("path-two" in z, z)
        js(pg, "__vr.reveal('menu', 'path-two')")
        press(pg, "menu", "path-two")
        settle(pg)
        expect(visible(pg, "path") and js(pg, "() => [__vr.app.data.path.from.id, __vr.app.data.path.to.id]") == [a, c], "the menu did not open it")
        run(pg, "path.end")
        return "node menu"
    check("P-136 from the node menu", menus, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def light(b, url):
    pg = page(b, url)

    def go():
        run(pg, "theme")
        only(pg, ids_of(pg, "n.category === 'AWSRole'"))
        shot(pg, "light-node")
        only(pg, ids_of(pg, "true", 40))
        shot(pg, "light-many")
        d = js(pg, "() => __vr.app.view && __vr.renderer ? __vr.renderer.info.render : __vr.stats || null")
        run(pg, "search.this", text="admin")
        settle(pg)
        shot(pg, "light-search")
        return d
    check("light theme pictures", go, pg)
    pg.context.close()


def search(b, url, hand=False):
    pg = page(b, url, hand=hand)
    tag = " by hand" if hand else ""
    rows = lambda: [x for x in controls(pg, "search") if x.startswith("r/")]  # noqa: E731

    def opened():
        press(pg, "top", "search")
        pg.wait_for_function("__vr.typing()")
        expect("Type to search every node by its properties." in panel_text(pg, "search"), panel_text(pg, "search"))

    def found():
        opened()
        pg.sent.clear()
        for ch in "awsid":
            key(pg, "k" + ch)
        pg.wait_for_function("__vr.data?.search?.items?.length || __vr.app.data.search?.items?.length", timeout=15000)
        settle(pg)
        q = [u for _, u, _ in pg.sent if "/api/search" in u]
        expect(q and "limit=25" in q[-1] and "type=node" in q[-1], q)
        cats = js(pg, "() => new Set(__vr.app.data.search.items.map(n => n.category)).size")
        expect(rows() and cats >= 1, rows())
        shot(pg, "search" + ("-hand" if hand else ""))
        return f"{len(rows())} rows, {cats} groups, {len(q)} requests"
    check("P-71 AWSID gives grouped rows" + tag, found, pg)

    def add():
        run(pg, "search.this", text="admin")
        settle(pg)
        fresh = js(pg, "() => __vr.app.data.search.items.find(n => !__vr.S.doc.nodes.has(n.id))?.id")
        expect(fresh, "every result is on the canvas")
        n, was = nodes(pg), positions(pg)
        pg.sent.clear()
        press(pg, "search", "r/" + fresh)
        settle(pg)
        now = positions(pg)
        expect(nodes(pg) == n + 1 and sel(pg)["nodes"] == [fresh], (n, nodes(pg), sel(pg)))
        far = [k for k in was if not T.close(was[k], now[k], 1e-6)]
        expect(not far, f"{len(far)} nodes moved")
        expect(any("/api/edges-between" in u for _, u, _ in pg.sent), "no edges-between")
        expect(not visible(pg, "search") and "admin" in [x.lower() for x in js(pg, "__vr.store.searches()")], js(pg, "__vr.store.searches()"))
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, "undo")
        return f"{n} + 1, none moved, undone"
    check("P-72 a pick adds, selects, no layout, undo" + tag, add, pg)

    def enter_key():
        run(pg, "search")
        js(pg, "__vr.ui.setField('search', 'q', '')")
        pg.wait_for_function("__vr.typing()")
        for ch in "admin":
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
        key(pg, "enter")
        pg.wait_for_function("!__vr.ui.isOpen('search')", timeout=15000)
        settle(pg)
        one = js(pg, "() => { const m = new Map(); for (const n of __vr.app.data.search.items) m.set(n.category, [...(m.get(n.category) || []), n.id]); return [...m.values()][0][0]; }")
        expect(sel(pg)["nodes"] == [one], (sel(pg), one))
        run(pg, "undo")
        settle(pg)
        return "the first result"
    check("P-129 Enter takes the first result" + tag, enter_key, pg)
    if hand:
        expect(not pg.errors, pg.errors)
        pg.context.close()
        return

    def arrows():
        run(pg, "search.this", text="admin")
        settle(pg)
        js(pg, "() => { __vr.ui.key({ t: 'down' }); __vr.ui.key({ t: 'down' }); __vr.ui.key({ t: 'down' }); }")
        settle(pg)
        expect(state(pg, "search")["active"] == 2, state(pg, "search"))
        shot(pg, "search-active")
        want = rows()[2][2:]
        js(pg, "__vr.ui.key({ t: 'enter' })")
        pg.wait_for_function("!__vr.ui.isOpen('search')", timeout=15000)
        settle(pg)
        expect(sel(pg)["nodes"] == [want], (sel(pg), want))
        run(pg, "undo")
        settle(pg)
        return "the third"
    check("P-129 arrows mark a row, Enter takes it", arrows, pg)

    def edge():
        run(pg, "search")
        js(pg, "() => { __vr.ui.setField('search', 'q', ''); }")
        press(pg, "search", "kind/edge")
        run(pg, "search.find", q="MEMBER_OF", kind="edge")
        js(pg, "() => { __vr.ui.setField('search', 'q', 'MEMBER_OF'); }")
        settle(pg)
        e = js(pg, "() => { const x = __vr.app.data.search.items.find(e => !__vr.S.doc.raw.has(e.id)); return x && { id: x.id, source: x.source, target: x.target, type: x.type }; }")
        expect(e, "no new edge")
        shot(pg, "search-edges")
        press(pg, "search", "r/" + e["id"])
        settle(pg)
        expect(js(pg, "e => __vr.S.doc.nodes.has(e.source) && __vr.S.doc.nodes.has(e.target) && __vr.S.doc.raw.has(e.id)", e) and e["id"] in sel(pg)["edges"], sel(pg))
        run(pg, "undo")
        settle(pg)
        return e["type"]
    check("P-73 an edge comes with both ends, selected", edge, pg)

    def local():
        run(pg, "search")
        press(pg, "search", "kind/node")
        press(pg, "search", "scope/local")
        pg.sent.clear()
        js(pg, "() => { __vr.ui.setField('search', 'q', 'role'); }")
        run(pg, "search.find", q="role", kind="node", scope="local")
        settle(pg)
        expect(not [u for _, u, _ in pg.sent if "/api/search" in u], "it asked the server")
        ok = js(pg, "() => __vr.app.data.search.items.length && __vr.app.data.search.items.length <= 30 && __vr.app.data.search.items.every(n => __vr.S.doc.nodes.has(n.id))")
        expect(ok, "not local")
        shot(pg, "search-local")
        press(pg, "search", rows()[0])
        settle(pg)
        run(pg, "search")  # a node that locate brought near can stand in front of the bar
        press(pg, "search", "scope/all")
        js(pg, "() => { __vr.ui.setField('search', 'q', ''); }")
        run(pg, "panel.close", name="search")
        return "at most 30, all on the canvas"
    check("P-71 Local searches the canvas only", local, pg)

    def stale():
        js(pg, """async () => { const app = __vr.app, was = app.api; let first; window.late = new Promise(r => { first = r; }); app.api = (u, ...r) => u.includes('q=slow') ? late.then(() => ({ nodes: [{ id: 'old', category: 'X', labels: ['X'], props: {} }] })) : was(u, ...r);
          const a = __vr.run({ cmd: 'search.find', args: { q: 'slow' } }); await __vr.run({ cmd: 'search.find', args: { q: 'admin' } }); first(); await a; app.api = was; }""")
        d = js(pg, "() => [__vr.app.data.search.q, __vr.app.data.search.items.some(n => n.id === 'old')]")
        expect(d == ["admin", False], d)
        return "the late answer is dropped"
    check("P-71 a stale answer is dropped", stale, pg)

    def pulled():
        run(pg, "search.this", text="admin")
        settle(pg)
        js(pg, "__vr.ui.blur()")
        settle(pg)
        fresh = js(pg, "() => __vr.app.data.search.items.find(n => !__vr.S.doc.nodes.has(n.id)).id")
        js(pg, "id => __vr.reveal('search', 'r/' + id)", fresh)
        pg.wait_for_timeout(300)
        n = nodes(pg)
        js(pg, "id => { const w = __vr.buttonAt('search', 'r/' + id); aim('right', w.x, w.y, w.z); }", fresh)
        pg.wait_for_timeout(250)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(250)
        for _ in range(10):  # 12 cm toward the head
            js(pg, "() => { const p = dev.controllers.right.position, e = [-p.x, 1.6 - p.y, -p.z], n = Math.hypot(...e); p.set(p.x + e[0] / n * 0.012, p.y + e[1] / n * 0.012, p.z + e[2] / n * 0.012); }")
            pg.wait_for_timeout(25)
        js(pg, "trigger('right', 0)")
        settle(pg)
        rest_hands(pg)
        expect(nodes(pg) == n + 1 and fresh in js(pg, "[...__vr.S.doc.nodes.keys()]"), (n, nodes(pg)))
        run(pg, "undo")
        settle(pg)
        return "pulled out of the list"
    check("P-72 a row pulled out of the list adds it", pulled, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def search_hand(b, url):
    search(b, url, hand=True)


def advanced(b, url, hand=False):
    pg = page(b, url, hand=hand)
    tag = " by hand" if hand else ""

    def opened():
        press(pg, "top", "search")
        pg.wait_for_function("__vr.typing()")
        press(pg, "search", "advanced")
        settle(pg)
        expect(js(pg, "__vr.ui.dialog()") == "advsearch" and not visible(pg, "search"), js(pg, "__vr.ui.dialog()"))
        expect("Type a name, or choose an entity type." in panel_text(pg, "advsearch"), panel_text(pg, "advsearch"))
        return "the hint of 2D"
    check("P-74 Advanced opens from the search" + tag, opened, pg)

    def ask():
        press(pg, "advsearch", "category")
        menu_rows(pg)
        press(pg, "menu", "AWSRole")
        settle(pg)
        pg.sent.clear()
        field(pg, "advsearch", "q", "a")
        u = [u for _, u, _ in pg.sent if "/api/search" in u][-1]
        q = dict(p.split("=", 1) for p in u.split("?")[1].split("&"))
        expect(q == {"q": "a", "type": "node", "limit": "20", "offset": "0", "category": "AWSRole", "prop": "", "value": "", "fuzzy": "0"}, q)
        shot(pg, "adv" + ("-hand" if hand else ""))
        press(pg, "advsearch", "next")
        settle(pg)
        u = [u for _, u, _ in pg.sent if "/api/search" in u][-1]
        expect("offset=20" in u and "page 2" in panel_text(pg, "advsearch"), u)
        press(pg, "advsearch", "previous")
        settle(pg)
        return u.split("?")[1]
    check("P-74 query string, pages of 20" + tag, ask, pg)

    def add():
        fresh = js(pg, "() => __vr.app.data.adv.items.filter(n => !__vr.S.doc.nodes.has(n.id)).map(n => n.id)")
        expect(len(fresh) > 1, fresh)
        for x in fresh[:2]:
            press(pg, "advsearch", "r/" + x)
        n, was = nodes(pg), positions(pg)
        pg.sent.clear()
        press(pg, "advsearch", "add")
        settle(pg)
        pg.wait_for_function("!__vr.S.busy")
        settle(pg)
        now = positions(pg)
        expect(nodes(pg) == n + 2 and js(pg, "__vr.ui.dialog()") is None, (n, nodes(pg)))
        expect(any("/api/edges-between" in u for _, u, _ in pg.sent), "no edges-between")
        expect(sum(not T.close(was[k], now[k], 1e-4) for k in was) > len(was) / 2, "no layout")
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, "undo")
        return f"{n} + 2, laid out, one undo"
    check("P-74 Add selected: edges, layout, one undo" + tag, add, pg)
    if hand:
        expect(not pg.errors, pg.errors)
        pg.context.close()
        return

    def all_():
        run(pg, "search.advanced", q="role", kind="node")
        settle(pg)
        z = js(pg, "() => __vr.ui.panel('advsearch').list.zones.find(z => z.id === 'all').tip")
        want = js(pg, "() => __vr.app.data.adv.items.map(n => n.id)")
        expect(len(want) == 20, len(want))
        press(pg, "advsearch", "all")
        settle(pg)
        pg.wait_for_function("!__vr.S.busy")
        expect(z == "Adds this page" and all(js(pg, "ids => ids.map(id => __vr.S.doc.nodes.has(id))", want)), z)
        run(pg, "undo")
        settle(pg)
        return f"{len(want)} added"
    check("P-74 Add all adds this page", all_, pg)

    def exact():
        run(pg, "search.advanced", q="", kind="node")
        settle(pg)
        press(pg, "advsearch", "category")
        menu_rows(pg)
        press(pg, "menu", "AWSRole")
        press(pg, "advsearch", "prop")
        menu_rows(pg)
        press(pg, "menu", "name")
        js(pg, "() => { __vr.ui.setField('advsearch', 'value', 'admin'); }")
        pg.sent.clear()
        press(pg, "advsearch", "fuzzy")
        settle(pg)
        u = [u for _, u, _ in pg.sent if "/api/search" in u][-1]
        expect("prop=name" in u and "value=admin" in u and "fuzzy=1" in u, u)
        names = js(pg, "() => __vr.app.data.adv.items.map(n => n.props.name.toLowerCase())")
        expect(names and set(names) == {"admin"}, names)
        press(pg, "advsearch", "kind/edge")
        settle(pg)
        shot(pg, "adv-edges")
        js(pg, "__vr.ui.close('advsearch')")
        return f"{len(names)} with name = admin"
    check("P-74 property, exact value, fuzzy, edges", exact, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def advanced_hand(b, url):
    advanced(b, url, hand=True)


def expanding(b, url):
    pg = page(b, url)

    def go():
        i = js(pg, "async () => { const { hiddenCount } = await import('/vr/doc.js'); return [...__vr.S.doc.nodes.keys()].map(id => [hiddenCount(__vr.S.doc, id), id]).sort((a, b) => b[0] - a[0])[0][1]; }")
        only(pg, [i])
        pg.evaluate("id => { __vr.run({ cmd: 'expand.more', args: { ids: [id] } }); }", i)
        pg.wait_for_function("__vr.ui.dialog() === 'selective-expand'", timeout=20000)
        settle(pg)
        shot(pg, "expand")
        z = controls(pg, "selective-expand")
        on = [x for x in z if x.startswith("type/") and not x.endswith("/")]
        expect(on, z)
        press(pg, "selective-expand", on[0])
        press(pg, "selective-expand", "order")
        menu_rows(pg)
        press(pg, "menu", "most")
        pg.sent.clear()
        press(pg, "selective-expand", "expand")
        settle(pg)
        pg.wait_for_function("!__vr.S.busy", timeout=30000)
        import json
        body = [json.loads(d) for _, u, d in pg.sent if u.endswith("/api/expand")][0]
        _, c, t = on[0].split("/", 2)
        expect(body["categories"] == [c] and body["types"] == [t] and body["order"] == "most" and body["limit"] > 0, {k: body.get(k) for k in ("categories", "types", "limit", "order")})
        run(pg, "undo")
        settle(pg)
        return {k: body[k] for k in ("categories", "types", "limit", "order")}
    check("P-43 selective expand sends categories, types, limit, order", go, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


GROUPS = [selection_node, selection_hand, selection_edges, partial, tables, light, search, search_hand, advanced, advanced_hand, expanding, paths, paths_hand, paths_database]


def main():
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-read-"))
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
