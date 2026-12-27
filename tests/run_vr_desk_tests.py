"""End-to-end tests for the panels that hold work rather than the picture (Queries, Code a query, Data schema, Views, Export, Budget,
Status, Diagnostics, Landing, Commands, Settings, Connection) on static/vr-next.html with real data, by controller and by hand.
Same needs as run_vr2_tests.py, whose helpers it uses.

    .venv/bin/python tests/run_vr_desk_tests.py            every check
    .venv/bin/python tests/run_vr_desk_tests.py cypher     only the groups whose name contains "cypher"

The group "writes" turns the capability flag on. It writes to this run's own temporary files, and
the switch of the data source is answered by the test. run_vr_sources_tests.py has the real one.
"""
import json
import os
import re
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
from run_vr2_tests import aim, check, enter, expect, free_node, nid, nodes, press, pull, ready, run, settle  # noqa: E402


def view(pg, name):
    """Another picture of the data schema, from the Layout menu in its bar."""
    press(pg, "model-dock", "layout")
    pg.wait_for_timeout(250)
    press(pg, "model-layouts", f"layout/{name}")


def js(pg, code, arg=None):
    return pg.evaluate(code, arg) if arg is not None else pg.evaluate(code)


def writable(pg):
    """The page with its capability flag on. The gate of tools/quest.py would refuse what it then sends."""
    src = (T.ROOT / "static/vr/main.js").read_text()
    expect(src.count("const HEADSET_WRITES = params.get('changes') === '1'") == 1, "the capability flag has moved")
    src = src.replace("const HEADSET_WRITES = params.get('changes') === '1'", "const HEADSET_WRITES = true")
    pg.route("**/vr/main.js", lambda r: r.fulfill(body=src, content_type="text/javascript"))


def page(b, url, scene="aws", hand=False, writes=False, more=None, into=True, **kw):
    def before(pg):
        if writes:
            writable(pg)
        if more:
            more(pg)
    pg = T.new_page(b, url + (f"?scene={scene}&layout=force" if scene else ""), before=before, **kw)
    pg.writes = writes
    ready(pg)
    if hand:
        js(pg, "dev.primaryInputMode = 'hand'")
    if into:
        enter(pg)
    return pg


def shot(pg, name):
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(T.SHOTS / f"desk-{name}.png"))


def ops(pg, panel):
    """What a panel shows: its texts, in one string."""
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.ops, ...(p.window?.used ? p.window.list.ops : [])].filter(o => o[0] === 't').map(o => typeof o[3] === 'string' ? o[3] : JSON.stringify(o[3])).join(' | '); }", panel)


def ids(pg, panel):
    if panel == "status":  # it is folded until it is pointed at
        js(pg, "__vr.ui.unfold('about', 6000)")
    return js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])].map(z => z.id); }", panel)


def zone(pg, panel, bid):
    return js(pg, "([n, b]) => { const p = __vr.ui.panel(n), z = p.zone(b); return z && { off: z.off || null, tip: z.tip || null, h: z.h }; }", [panel, bid])


def said(pg):
    return js(pg, "__vr.said")


def state(pg, panel):
    return js(pg, "n => { const s = __vr.ui.panel(n).state; return JSON.parse(JSON.stringify(s, (k, v) => k === 'shot' || k === 'moves' ? undefined : v)); }", panel)


def wait_open(pg, panel, on=True):
    pg.wait_for_function("([p, on]) => !!__vr.ui.isOpen(p) === on", arg=[panel, on], timeout=15000)
    settle(pg)


def dialog(pg, name, **args):
    run(pg, "dialog", name=name, args=args)
    wait_open(pg, name)


def write(pg, panel, name, text):
    """Focuses a field with the ray and types: a few keys by ray, the rest through the same entrance."""
    press(pg, panel, name)
    pg.wait_for_function("__vr.typing()")
    pg.wait_for_timeout(500)  # the keyboard comes up
    js(pg, "([p, f]) => { __vr.ui.key({ t: 'clear' }); }", [panel, name])
    for k, ch in enumerate(text):
        pg.wait_for_timeout(30)
        if k < 3 and js(pg, "k => !!__vr.buttonAt('keyboard', k)", "k" + ch):
            press(pg, "keyboard", "k" + ch)
        else:
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
    got = js(pg, "([p, f]) => __vr.ui.field(p, f)", [panel, name])
    expect(got == text, f"typed {got!r}")


def quiet(pg, refused=0):
    """Nothing in the console, but what the browser says about answers the test itself wanted to fail."""
    if not getattr(pg, "writes", False):  # tools/quest.py lets nothing else through to the server
        asked = {(m, "/" + u.split("/", 3)[3]) for m, u, _ in pg.sent if "/api/" in u}
        far = [a for a in asked if not (a[0] == "GET" and re.match(r"/api/(status|sources|schema|cache|styles|queries|search)(\?|$)", a[1]) and "refresh" not in a[1] or a[0] == "POST" and re.fullmatch(r"/api/(cypher|expand|neighbors|nodes|edges-between)", a[1].split("?")[0]))]  # quest.py too looks at the path only
        expect(not far, f"the read-only gate would refuse {far}")
    bad = [e for e in pg.errors if "403 (Forbidden)" not in e]
    expect(not bad and len(pg.errors) - len(bad) <= refused, pg.errors[:3])


def readable(pg, panel):
    """No text under T.small and no control under 3 degrees."""
    low = js(pg, "n => { const p = __vr.ui.panel(n); return [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])].filter(z => z.h < 3 * 36 - 1 && z.do).map(z => [z.id, z.h]); }", panel)
    expect(not low, f"{panel}: low controls {low[:4]}")


# ---------- checks ----------------------------------------------------------------------
def queries(b, url, hand=False):
    pg = page(b, url, hand=hand)
    who, side = ("hand" if hand else "controller"), "left"

    def lists():
        press(pg, "toolbar", "queries")
        wait_open(pg, "queries")
        shot(pg, f"queries-{who}")
        text, have = ops(pg, "queries"), js(pg, "__vr.S.queries.map(q => q.name)")
        expect("Read-only Cypher." in text and "built-in" in text and "Focus the last query" in text, text[:300])
        expect(js(pg, "__vr.S.queries.every(q => __vr.ui.panel('queries').window.list.zones.some(z => z.id === 'run/' + q.id) || __vr.ui.panel('queries').canScroll)"), "rows are missing")
        readable(pg, "queries")
        return f"{len(have)} saved queries, intro, switch, search, footer"
    check(f"P-94 P-124 queries panel by {who}", lists, pg)

    def runs():
        q = js(pg, "__vr.S.queries[1]")
        n0 = nodes(pg)
        press(pg, "queries", "run/" + q["id"])
        settle(pg)
        expect(nodes(pg) != n0 or "already on the canvas" in said(pg), said(pg))
        first = said(pg)
        press(pg, "queries", "focus")
        settle(pg)
        a = js(pg, "!!__vr.S.doc.result.on")
        press(pg, "queries", "focus")
        settle(pg)
        expect(js(pg, "!!__vr.S.doc.result.on") != a, "the switch did nothing")
        return first
    check(f"P-94 P-124 a press runs a query, and the Focus switch by {who}", runs, pg)

    def menu():
        q = js(pg, "__vr.S.queries[1]")
        press(pg, "queries", "more/" + q["id"])
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        shot(pg, f"queries-menu-{who}")
        z = {i: zone(pg, "menu", i) for i in ("run", "edit", "duplicate", "delete")}
        expect(all(z.values()) and not z["run"]["off"] and z["duplicate"]["off"] and z["delete"]["off"], z)
        press(pg, "menu", "edit")
        wait_open(pg, "query-edit")
        shot(pg, f"query-edit-{who}")
        text = ops(pg, "query-edit")
        expect(js(pg, "__vr.ui.field('query-edit', 'body')") == q["cypher"] and "hides the built-in" in text and zone(pg, "query-edit", "save")["off"], text[:300])
        readable(pg, "query-edit")
        press(pg, "query-edit", "preview")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=60000)
        settle(pg)
        shot(pg, f"query-preview-{who}")
        out = js(pg, "(({ ok, nodes, edges, total }) => ({ ok, nodes, edges, total }))(__vr.app.data.tryout)")
        expect(out["ok"] and out["nodes"] > 0 and f"{out['nodes']} nodes" in ops(pg, "query-edit").replace(",", ""), (out, ops(pg, "query-edit")[:300]))
        press(pg, "query-edit", "cancel")
        wait_open(pg, "query-edit", False)
        return f"Edit a copy, preview {out}, Save off: {zone(pg, 'queries', 'more/' + q['id']) and z['delete']['off'][:40]}"
    check(f"P-98 P-122 row menu, editor and preview by {who}", menu, pg)

    def search():
        write(pg, "queries", "q", "storage")
        js(pg, "__vr.ui.key({ t: 'enter' })")
        settle(pg)
        want = js(pg, "__vr.S.queries.filter(q => [q.name, q.description, ...(q.tags || [])].join(' ').toLowerCase().includes('storage')).length")
        got = len([i for i in ids(pg, "queries") if i.startswith("run/")])
        expect(0 < want == got, (want, got))
        shot(pg, f"queries-search-{who}")
        return f"{got} of {js(pg, '__vr.S.queries.length')} match"
    check(f"P-124 search over name, text and tags by {who}", search, pg)

    def discard():
        press(pg, "queries", "new")
        wait_open(pg, "query-edit")
        write(pg, "query-edit", "name", "abc")
        press(pg, "query-edit", "description")
        settle(pg)
        expect(js(pg, "__vr.ui.field('query-edit', 'name')") == "abc", "the text went when the field was left")
        press(pg, "query-edit", "cancel")
        wait_open(pg, "confirm")
        shot(pg, f"query-discard-{who}")
        expect("Discard the unsaved changes to this query?" in ops(pg, "confirm"), ops(pg, "confirm"))
        press(pg, "confirm", "ok")
        wait_open(pg, "query-edit", False)
        quiet(pg)
        return "asks before it throws the text away"
    check(f"P-98 New query keeps unsaved text by {who}", discard, pg)
    pg.context.close()


def queries_hand(b, url):
    queries(b, url, True)


def cypher(b, url, hand=False):
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")

    def opens():
        press(pg, "toolbar", "queries")
        wait_open(pg, "queries")
        press(pg, "queries", "code")
        wait_open(pg, "cypher")
        shot(pg, f"cypher-{who}")
        expect("AWSS3Bucket" in js(pg, "__vr.ui.field('cypher', 'text')") and "READ transaction" in ops(pg, "cypher"), ops(pg, "cypher")[:200])
        readable(pg, "cypher")
        press(pg, "cypher", "preview")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=60000)
        settle(pg)
        shot(pg, f"cypher-preview-{who}")
        out = js(pg, "(({ ok, nodes, edges, total, rows, columns, message }) => ({ ok, nodes, edges, total, rows: rows?.length, columns, message }))(__vr.app.data.tryout)")
        expect(out["ok"] and sorted(out["columns"]) == ["a", "b", "r"] and out["rows"] == min(20, out["total"]), out)
        return out
    check(f"P-95 P-123 Code a query, preview by {who}", opens, pg)

    def writes():
        write(pg, "cypher", "text", "MATCH (n) DELETE n")
        press(pg, "cypher", "preview")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=60000)
        settle(pg)
        out = js(pg, "__vr.app.data.tryout")
        shot(pg, f"cypher-refused-{who}")
        expect(not out["ok"] and out["message"] in ops(pg, "cypher") or out["message"][:30] in ops(pg, "cypher"), out)
        n = nodes(pg)
        press(pg, "cypher", "add")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=60000)
        settle(pg)
        expect(js(pg, "__vr.ui.isOpen('cypher')") and nodes(pg) == n, "a refused statement closed the window")
        return out["message"][:80]
    check(f"P-95 a write is refused in the window by {who}", writes, pg)

    def insert():
        write(pg, "cypher", "text", "MATCH (a")
        press(pg, "cypher", "insert/label")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        shot(pg, f"cypher-names-{who}")
        press(pg, "menu", "filter")
        for ch in "s3bucket":
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
        settle(pg)
        z = [i for i in ids(pg, "menu") if i == "AWSS3Bucket" or i.endswith("/AWSS3Bucket")]
        expect(z, ids(pg, "menu")[:8])
        press(pg, "menu", z[0])
        settle(pg)
        got = js(pg, "__vr.ui.field('cypher', 'text')")
        expect(re.search(r"\(a:\s*`?AWSS3Bucket", got), got)
        return got
    check(f"P-95 a name from the data schema by {who}", insert, pg)

    def adds():
        write(pg, "cypher", "text", "MATCH (a:GitHubRepository) RETURN a LIMIT 4")
        n, was = nodes(pg), js(pg, "Object.fromEntries([...__vr.S.doc.pos].map(([k, p]) => [k, [...p]]))")
        press(pg, "cypher", "add")
        wait_open(pg, "cypher", False)
        expect(nodes(pg) > n and js(pg, "!!__vr.S.doc.result.on") and any("/api/edges-between" in r[1] for r in pg.sent), said(pg))
        expect(js(pg, "ids => Object.entries(ids).some(([i, p]) => { const q = __vr.S.doc.pos.get(i); return q && Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 1e-3; })", was) and not T.out_of_view(pg)[4:], "no layout, or not fitted")
        shot(pg, f"cypher-added-{who}")
        quiet(pg, 2)  # the write that was refused twice
        return f"{n} to {nodes(pg)} nodes: {said(pg)}"
    check(f"P-95 Add to visualization by {who}", adds, pg)

    def selection():
        T.clear(pg)
        i = free_node(pg)
        T.tap_node(pg, i)
        settle(pg)
        text = js(pg, "async () => { const m = await import(new URL('./vr/menus.js', location.href)), walk = a => a.flatMap(i => [i, ...walk(Array.isArray(i.sub) ? i.sub : [])]), id = __vr.sel().nodes[0]; return walk(m.menu('node', __vr.model().env, { on: 'node', id, ids: [id] })).find(i => i.id === 'cypher').run; }")
        run(pg, text["cmd"], **text["args"])
        wait_open(pg, "cypher")
        got = js(pg, "__vr.ui.field('cypher', 'text')")
        expect(got == text["args"]["text"] and "elementId(n) IN" in got, got)
        press(pg, "cypher", "close")
        settle(pg)
        return got.split("\\n")[0][:60]
    check(f"P-96 Cypher for this selection by {who}", selection, pg)
    pg.context.close()


def cypher_hand(b, url):
    cypher(b, url, True)


def model(b, url, hand=False):
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")
    before, draft = js(pg, "hash()"), "JSON.stringify([...Array(localStorage.length).keys()].map(i => localStorage.key(i)).filter(k => /draft|view/i.test(k)).sort().map(k => (localStorage.getItem(k) || '').includes('model:')))"
    room, layout, cat = "__vr.S.room", "__vr.S.doc.layout.name", lambda extra="true": js(pg, "([o, js]) => { const ok = new Function('n', 'i', 'return ' + js); return __vr.pickable(o).find(i => ok(__vr.S.nodes[i], i)) ?? null; }", [T.RIGHT, extra])
    pick = lambda: (T.sel(pg)["nodes"] + [None])[0]
    world = lambda i: js(pg, "i => __vr.world(i).toArray()", i)

    def twice(i):
        T.aim_node(pg, i)
        pull(pg, hold=60)
        pull(pg, hold=60)
        settle(pg)

    def opens():
        press(pg, "top", "menu")
        settle(pg)
        press(pg, "menu", "data-model")
        pg.wait_for_function("__vr.S.room === 'model'", timeout=60000)
        settle(pg)
        shot(pg, f"model-{who}")
        expect(js(pg, "async () => { const s = await (await fetch('/api/schema')).json(); const all = await (await fetch('/api/schema?known=1')).json(), here = new Set(__vr.S.nodes.map(n => n.category)); return Object.keys(all.categories).length === here.size && Object.keys(s.categories).every(c => here.has(c)); }"), "categories differ from the whole schema")
        close = js(pg, "Math.min(...__vr.S.nodes.map((_, i) => { const w = __vr.world(i); return Math.hypot(w.x, w.y - 1.6, w.z); }))")
        expect(3.8 < close < 4.4, f"at first the nearest category is {close:.2f} m away")
        run(pg, "fit")      # and Fit shows all of it
        settle(pg)
        whole = js(pg, "__vr.S.nodes.filter((n, i) => { const w = __vr.world(i); return w.z < 0 && Math.abs(w.x / w.z) < 0.9; }).length")
        expect(whole == nodes(pg), f"after Fit {whole} of {nodes(pg)} in one view")
        run(pg, "pref", key="start", value="near")      # and all round the wearer for who wants it so
        settle(pg)
        far = js(pg, "(() => { const out = __vr.S.nodes.map((n, i) => { const w = __vr.world(i); return [Math.abs(Math.hypot(w.x, w.y - 1.6, w.z) - 2), Math.atan2(w.x, -w.z) * 180 / Math.PI]; }); return [Math.max(...out.map(o => o[0])), Math.min(...out.map(o => o[1])), Math.max(...out.map(o => o[1]))]; })()")
        expect(far[0] < 0.05 and far[1] < -80 and far[2] > 80, f"not all around: {far}")
        for p in ("model-top", "model-dock"):
            readable(pg, p)
        expect(js(pg, "['top', 'toolbar', 'landing', 'status'].every(p => !__vr.ui.panel(p)?.visible)"), "a panel of the graph still shows")
        return f"{nodes(pg)} categories, from {far[1]:.0f} to {far[2]:.0f} degrees"
    check(f"P-101 the data schema by {who}", opens, pg)

    def card():
        i = cat("n.degree > 3")
        w = world(i)
        T.tap_node(pg, i)
        settle(pg)
        expect(pick() == nid(pg, i), pick())
        small = state(pg, "model-card")
        expect("in your data" in ops(pg, "model-card").lower(), ops(pg, "model-card"))
        js(pg, "__vr.ui.closeMenu()")
        press(pg, "model-card", "more")
        settle(pg)
        text = ops(pg, "model-card")
        expect("in your data" in text.lower() and "LINKS (" in text.upper() and "Labels:" in text, text[:300])
        readable(pg, "model-card")
        shot(pg, f"model-card-{who}")
        js(pg, "__vr.ui.closeMenu()")
        press(pg, "model-card", "tab/props")
        settle(pg)
        expect("| str |" in ops(pg, "model-card") or "No properties" in ops(pg, "model-card"), ops(pg, "model-card")[:300])
        press(pg, "model-card", "tab/links")
        settle(pg)
        link = next(z for z in ids(pg, "model-card") if z.startswith("link/"))
        was = pick()
        press(pg, "model-card", link)
        settle(pg)
        expect(pick() != was and in_front(pick()), (was, pick()))
        return f"{was} to {pick()}"

    def in_front(cid):
        return js(pg, "c => { const w = __vr.world(__vr.index(c)); return w.z < 0 && Math.abs(Math.atan2(w.x, -w.z)) < 0.6; }", cid)
    check(f"P-101 properties and relationships of a category by {who}", card, pg)

    def finds():
        T.clear(pg)
        press(pg, "model-top", "search")
        settle(pg)
        for ch in "bucket":
            js(pg, "c => __vr.ui.key({ t: 'char', ch: c })", ch)
        settle(pg)
        rows = [z for z in ids(pg, "model-find") if z.startswith("cat/")]
        expect(rows and "bucket" in rows[0].lower(), rows[:4])
        press(pg, "model-find", rows[0])
        settle(pg)
        got = pick()
        expect(got == "model:" + rows[0][4:] and in_front(got), (rows[0], got))
        T.clear(pg)
        i = cat()
        T.aim_node(pg, i)
        w, k = world(i), js(pg, "__vr.app.space.nearness() / __vr.app.space.pose.out")
        if hand:
            run(pg, "zoom", by=1.6)
        else:
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, -1)")
            pg.wait_for_timeout(500)
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        settle(pg)
        expect(js(pg, "__vr.app.space.nearness() / __vr.app.space.pose.out") > k * 1.2, "no zoom")
        if not hand:
            import math
            ways_ = [(p[0], p[1] - 1.6, p[2]) for p in (w, world(i))]
            size = [math.sqrt(sum(c * c for c in p)) for p in ways_]
            d = math.degrees(math.acos(min(1, sum(a * c for a, c in zip(*ways_)) / size[0] / size[1])))
            expect(d < 1.5 and size[1] < size[0] * 0.95, f"the spot under the ray went {d:.1f} degrees aside, {size}")
        shot(pg, f"model-near-{who}")
        return f"{got}, then {js(pg, '__vr.app.space.nearness()'):.1f} times nearer"
    check(f"P-101 find a category and zoom by {who}", finds, pg)

    def turns():
        T.clear(pg)
        yaw = js(pg, "__vr.view.yaw")
        spot = T.empty_spot(pg)
        aim(pg, spot)
        pg.wait_for_timeout(300)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(100)
        T.sweep(pg, [spot, [spot[0] + 0.7, spot[1], spot[2]]], steps=14, wait=25)
        js(pg, "trigger('right', 0)")
        settle(pg)
        dragged = js(pg, "__vr.view.yaw") - yaw
        expect(abs(dragged) > 0.1, f"a drag turned it {dragged:.2f}")
        if not hand:
            aim(pg, T.empty_spot(pg))
            pg.wait_for_timeout(300)
            yaw = js(pg, "__vr.view.yaw")
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 1, 0)")
            pg.wait_for_timeout(500)
            js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
            settle(pg)
            expect(abs(js(pg, "__vr.view.yaw") - yaw) > 0.3, "the stick did not turn it")
        T.clear(pg)
        # who looks to the right and presses there gets the card there, and the category stays where it was
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        js(pg, "dev.quaternion.set(0, -Math.SQRT1_2, 0, Math.SQRT1_2)")
        pg.wait_for_timeout(400)
        i = js(pg, "[...Array(__vr.S.nodes.length).keys()].filter(i => { const w = __vr.world(i); return w.x > 1.5 && Math.abs(w.y - 1.6) < 0.4; }).sort((a, b) => Math.abs(__vr.world(a).z) - Math.abs(__vr.world(b).z))[0]")
        w = world(i)
        T.aim_node(pg, i)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(120)
        js(pg, "trigger('right', 0)")
        js(pg, "new Promise(r => { const t = setInterval(() => { if (__vr.S.sel.nodes.size) { clearInterval(t); r(); } }, 2); })")
        d = sum((a - c) ** 2 for a, c in zip(w, world(i))) ** 0.5
        settle(pg)
        bar = js(pg, "(() => { const a = __vr.buttonAt('model-top', 'back'), b = __vr.buttonAt('model-top', 'search'); return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]; })()")  # the middle of the bar: its ends move with its width
        shot(pg, f"model-side-{who}")
        js(pg, "dev.quaternion.set(0, 0, 0, 1)")
        pg.wait_for_timeout(300)
        run(pg, "select.clear")
        js(pg, "__vr.ui.closeMenu()")
        expect(d < 0.05, f"the pressed category jumped {d:.2f} m")
        expect(bar[0] > 0.8, f"the panels did not come along: {bar}")
        return f"drag {dragged:.2f}, pressed to the side: moved {d * 100:.1f} cm"
    check(f"P-101 turn the wall by {who}", turns, pg)

    def expands():
        js(pg, "() => { __vr.app.enter('graph'); }")
        settle(pg)
        run(pg, "model.open")
        settle(pg)
        i = cat("n.degree > 3 && n.degree < 20")  # the panels still stand to the side, so they come along with the first of the two presses
        first = nid(pg, i)
        twice(i)
        n = nodes(pg)
        expect(js(pg, layout) == "radial" and 2 < n < 60 and pick() == first, (js(pg, layout), n, pick()))
        shot(pg, f"model-star-{who}")
        j = cat(f"n.id !== '{first}' && __vr.S.G.badge[i] > 0")
        expect(j is not None, "nothing left to open")
        twice(j)
        more = nodes(pg)
        gap = js(pg, "(() => { let m = 9; const p = __vr.S.nodes.map((n, i) => at(i)); for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) m = Math.min(m, gap(p[i], p[j])); return m; })()")
        expect(more > n and gap > 0.06, (n, more, gap))
        shot(pg, f"model-more-{who}")
        for name in ("force", "hierarchical", "radial"):
            view(pg, name)
            settle(pg)
            expect(js(pg, layout) == name and nodes(pg) == more, (name, js(pg, layout)))
        for _ in range(4):
            press(pg, "model-top", "undo")
            settle(pg)
        expect(nodes(pg) == n, ("undo", nodes(pg), n))
        view(pg, "wall")
        settle(pg)
        press(pg, "model-top", "undo")
        settle(pg)
        expect(js(pg, layout) == "radial" and nodes(pg) == n and js(pg, "__vr.linksOff.reduce((a, b) => a + b, 0)") == 0, "links missing after undo")
        view(pg, "wall")
        settle(pg)
        expect(js(pg, layout) == "wall" and nodes(pg) > 100, js(pg, layout))
        return f"{first}: {n}, then {more} categories"
    check(f"P-101 open what a category links to by {who}", expands, pg)

    def safe():
        for cmd, args in (("remove", {}), ("layout", {"name": "force"}), ("query.run", {"id": "x"}), ("view.new", {}), ("view.save", {"name": "x"}), ("path", {}), ("tool", {"name": "lasso"}), ("expand.pick", {})):
            run(pg, cmd, **args)
            settle(pg)
            expect(js(pg, room) == "model" and nodes(pg) > 100, f"{cmd} did something")
        pg.wait_for_timeout(1500)
        expect("true" not in js(pg, draft), "the data schema was saved as the graph")
        press(pg, "model-top", "back")
        settle(pg)
        expect(js(pg, room) == "graph" and js(pg, "hash()") == before, "the graph on the canvas changed")
        expect(js(pg, "__vr.ui.panel('top').visible && !__vr.ui.panel('model-top').visible"), "the panels did not change back")
        pg.wait_for_timeout(1500)
        expect("true" not in js(pg, draft), "the data schema was saved as the graph")
        quiet(pg)
        return "same graph as before"
    check(f"P-101 the graph waits unchanged by {who}", safe, pg)
    pg.context.close()


def model_late(b, url):
    """What comes late, or from the side: nothing of the graph lands in the data schema, and no panel opens out of sight."""
    pg = page(b, url)
    slow = {"schema": 0, "cypher": 0}

    def hold(name):
        def go(r):
            time.sleep(slow[name])
            r.continue_()
        return go
    pg.route("**/api/schema*", hold("schema"))
    pg.route("**/api/cypher", hold("cypher"))

    def late():
        slow.update(schema=0.6, cypher=1.8)
        js(pg, "() => { __vr.app.data.datamodel = null; window.opened = __vr.run({ cmd: 'model.open' }); }")
        pg.wait_for_timeout(100)
        js(pg, "() => { __vr.app.setBusy(null); window.scene = __vr.run({ cmd: 'scene.open', args: { id: 'okta' } }); }")
        pg.wait_for_timeout(1200)
        expect(js(pg, "__vr.S.room") == "graph", "the room opened while a scene was loading")
        js(pg, "Promise.all([window.scene, window.opened])")
        pg.wait_for_function("__vr.S.room === 'model'", timeout=20000)
        slow.update(schema=0, cypher=0)
        settle(pg)
        expect(js(pg, "__vr.S.nodes.every(n => n.id.startsWith('model:'))"), "nodes of the graph in the data schema")
        run(pg, "model.close")
        settle(pg)
        expect(js(pg, "__vr.S.nodes.length > 5 && __vr.S.nodes.every(n => !n.id.startsWith('model:'))"), "the scene is not on the canvas")
        return f"{nodes(pg)} nodes of the scene on the canvas"
    check("P-101 a scene that loads meanwhile goes to the graph", late, pg)

    def toast():
        gone = free_node(pg)
        run(pg, "remove", items={"nodes": [nid(pg, gone)]})
        settle(pg)
        before = js(pg, "hash()")
        run(pg, "model.open")
        settle(pg)
        run(pg, "pin", ids=["model:AWSRole"], on=True)
        run(pg, "model.close")
        expect(not js(pg, "!!__vr.ui.panel('toast')?.visible"), "the message of the other room stays")
        settle(pg)
        expect(js(pg, "hash()") == before, "the graph changed")
    check("P-101 no message crosses from one room to the other", toast, pg)

    def side():
        run(pg, "model.open")
        settle(pg)
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        run(pg, "select.clear")
        js(pg, "dev.quaternion.set(0, -Math.SQRT1_2, 0, Math.SQRT1_2)")
        pg.wait_for_timeout(400)
        i = js(pg, "[...Array(__vr.S.nodes.length).keys()].filter(i => { const w = __vr.world(i); return w.x > 1.5 && Math.abs(w.y - 1.6) < 0.4; }).sort((a, b) => Math.abs(__vr.world(a).z) - Math.abs(__vr.world(b).z))[0]")
        T.aim_node(pg, i)
        was = js(pg, "__vr.S.nodes.map((n, i) => __vr.world(i).toArray())")
        T.tap_key(pg, "right", "a", 80)
        settle(pg)
        far = js(pg, "w => Math.max(...w.map((p, i) => gap(p, __vr.world(i).toArray())))", was)
        at = js(pg, "(() => { const w = __vr.buttonAt('menu', 'bring'); return w && [w.x, w.y, w.z]; })()")
        expect(at and at[0] > 0.8, f"the menu is not where the wearer looks: {at}")
        js(pg, "__vr.ui.closeMenu()")
        run(pg, "select.clear")
        js(pg, "dev.quaternion.set(0, 0, 0, 1)")
        pg.wait_for_timeout(300)
        T.tap_key(pg, "left", "y", 900)
        settle(pg)
        at = js(pg, "(() => { const w = __vr.buttonAt('model-find', 'close') || __vr.buttonAt('model-find', 'q'); return w && [w.x, w.y, w.z]; })()")
        expect(js(pg, "__vr.ui.isOpen('model-find')") and at and at[2] < -0.5, f"the finder is not where the wearer looks: {at}")
        run(pg, "panel.close", name="model-find")
        js(pg, "__vr.ui.close('model-find')")
        settle(pg)
        quiet(pg)
        return f"menu at the side; the wall righted itself by {far * 100:.0f} cm at most"
    check("P-101 menu and finder open where the wearer looks", side, pg)

    def lasso():
        T.clear(pg)
        js(pg, "dev.position.set(0, 1.52, 0.08)")
        pg.wait_for_timeout(400)
        js(pg, "key('right', 'a', 1)")
        pg.wait_for_timeout(300)
        loop = [[-0.3, 1.95, -1.7], [0.3, 1.95, -1.7], [0.3, 1.5, -1.7], [-0.3, 1.5, -1.7], [-0.3, 1.93, -1.7]]
        aim(pg, loop[0])
        pg.wait_for_timeout(150)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(80)
        T.sweep(pg, loop)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(100)
        js(pg, "key('right', 'a', 0)")
        settle(pg)
        js(pg, "dev.position.set(0, 1.6, 0)")
        n = len(T.sel(pg)["nodes"])
        expect(n > 5, f"{n} in the loop")
        return f"{n} categories in the loop, with the head 8 cm lower and back"
    check("P-101 a loop around categories", lasso, pg)
    pg.context.close()


def model_mode(b, url):
    """The two ways into the mode that need no menu."""
    pg = page(b, url, into=False)

    def start():
        shot(pg, "start-card")
        pg.click("#enter-model")
        pg.wait_for_function("__vr.presenting && __vr.S.room === 'model'", timeout=60000)
        T.rest_hands(pg)
        settle(pg)
        expect(not js(pg, "__vr.coach.active"), "the lesson about the graph runs behind the data schema")
        expect(js(pg, "__vr.S.doc.layout.name") == "wall" and nodes(pg) > 100, nodes(pg))
        return f"one press, in VR among {nodes(pg)} categories"
    check("P-101 the data schema from the start screen", start, pg)

    def key():
        press(pg, "model-top", "back")
        pg.wait_for_function("__vr.coach.active", timeout=10000)  # a first session: the lesson comes with the graph
        js(pg, "__vr.coach.run('stop')")
        settle(pg)
        shot(pg, "graph-with-key")
        press(pg, "top", "model")
        pg.wait_for_function("__vr.S.room === 'model'", timeout=60000)
        settle(pg)
        quiet(pg)
        return "the key in the bar opens it"
    check("P-101 the data schema from the bar", key, pg)
    pg.context.close()


HOLD = """([s, how, on]) => { if (how === 'hand') dev.hands[s].updatePinchValue(on); else dev.controllers[s].updateButtonValue(how, on); }"""
MOVE = """([s, how, dx, dy, dz]) => { const p = (how === 'hand' ? dev.hands : dev.controllers)[s].position; p.set(p.x + dx, p.y + dy, p.z + dz); }"""
DRAWN = """const t = __vr.world(0).clone(), drawn = i => __vr.app.view.badgePoint(i, t).clone();"""      # where the picture has it, not where it was worked out
DIST = "() => { " + DRAWN + """ const g = __vr.S.nodes.map((_, i) => drawn(i)).filter(w => w.z < 0).map(w => [Math.abs(w.x / -w.z), Math.hypot(w.x, w.y - 1.6, w.z)]).sort((a, b) => a[0] - b[0]).slice(0, 12).map(x => x[1]); return g.reduce((a, b) => a + b, 0) / g.length; }"""


def push(pg, how, by, sides=("right",), steps=16):
    """Takes hold of the wall, moves the hands forward (by < 0) or back, and lets go."""
    for s in sides:
        js(pg, HOLD, [s, how, 1])
    pg.wait_for_timeout(120)
    for _ in range(steps):
        for s in sides:
            js(pg, MOVE, [s, how, 0, 0, by / steps])
        pg.wait_for_timeout(20)
    for s in sides:
        js(pg, HOLD, [s, how, 0])
    settle(pg)
    for s in sides:
        js(pg, MOVE, [s, how, 0, 0, -by])


def wall(b, url, hand=False):
    """The wall of the data schema comes closer and goes away: by grabbing it, with both hands, the stick, the keys and the wheel."""
    pg = page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    run(pg, "model.open")
    run(pg, "pref", key="start", value="near")      # what the hands do is measured from the inside
    settle(pg)
    seen = "() => { " + DRAWN + """ return __vr.S.nodes.filter((_, i) => { const w = drawn(i); return w.z < 0 && Math.abs(w.x / w.z) < 0.9 && Math.abs((w.y - 1.6) / w.z) < 0.8; }).length; }"""

    def away():
        n = nodes(pg)
        start, few = js(pg, DIST), js(pg, seen)
        out = []
        for how in (["hand"] if hand else ["squeeze", "trigger"]):
            for sides in (("right",), ("left", "right")):
                for what in ("empty", "node"):
                    run(pg, "fit")
                    settle(pg)
                    if what == "empty":
                        for s in sides:
                            aim(pg, T.empty_spot(pg, s), s)
                    else:      # a category under each ray: the wall goes, not the category
                        i = js(pg, "[...Array(__vr.S.nodes.length).keys()].filter(i => __vr.world(i).z < 0).sort((a, b) => { const f = i => { const w = __vr.world(i); return Math.abs(w.x / w.z) + Math.abs((w.y - 1.6) / w.z); }; return f(a) - f(b); })")
                        for k, s in enumerate(sides):
                            T.aim_node(pg, i[k * 3], s)
                    pg.wait_for_timeout(200)
                    before = js(pg, "JSON.stringify([...__vr.S.doc.pos])")
                    push(pg, how, -0.3, sides)
                    far = js(pg, DIST)
                    many = js(pg, seen)
                    if len(sides) == 2 and what == "empty":
                        shot(pg, f"wall-far-{how}")
                    push(pg, how, 0.3, sides)
                    back = js(pg, DIST)
                    push(pg, how, 0.3, sides)
                    near = js(pg, DIST)
                    if len(sides) == 1 and what == "empty":
                        shot(pg, f"wall-near-{how}")
                    out.append((how, len(sides), what, round(far, 2), round(back, 2), round(near, 2), many))
                    expect(far > start * 1.6 and many > few * 1.15, (out[-1], start, few))
                    expect(near < start * 0.85 and near < back, (out[-1], start))
                    expect(js(pg, "JSON.stringify([...__vr.S.doc.pos])") == before and nodes(pg) == n, "the push moved a category")
        return f"from {start:.1f} m with {few} in view: " + ", ".join(f"{h} x{k} on {w} {f}/{b_}/{c} m, {m} in view" for h, k, w, f, b_, c, m in out)
    check(f"the wall goes away and comes closer by {who}", away, pg)

    def all_of_it():
        run(pg, "fit")
        settle(pg)
        js(pg, "__vr.ui.closeMenu()")
        for _ in range(14):
            run(pg, "zoom", by=0.8)
        settle(pg)
        n, many = nodes(pg), js(pg, seen)
        shot(pg, f"wall-out-{who}")
        expect(many == n, f"{many} of {n} in view at the end")
        i = js(pg, "__vr.S.G.index.get('model:AWSRole')")
        T.aim_node(pg, i)
        pull(pg, "right") if not hand else pull(pg, "right")
        settle(pg)
        expect(js(pg, "[...__vr.S.sel.nodes][0]") == "model:AWSRole", js(pg, "[...__vr.S.sel.nodes]"))
        js(pg, "__vr.ui.closeMenu()")
        for _ in range(26):
            run(pg, "zoom", by=1.25)
        settle(pg)
        least = js(pg, "Math.min(...__vr.S.nodes.map((_, i) => { const w = __vr.world(i); return Math.hypot(w.x, w.y - 1.6, w.z); }))")
        shot(pg, f"wall-in-{who}")
        expect(least > 0.95, f"a category came as near as {least:.2f} m")
        run(pg, "select.clear")
        run(pg, "model.whole")
        settle(pg)
        expect(abs(js(pg, DIST) - 2) < 0.05, js(pg, DIST))
        run(pg, "model.close")
        settle(pg)
        quiet(pg)
        return f"all {n} in one view, a press there still finds its category; nearest {least:.2f} m; Around you puts it back"
    check(f"the wall from one end to the other by {who}", all_of_it, pg)

    # how far the wall is in the direction (x, z), and how large it was made
    far = """([x, z]) => { const s = __vr.app.space, p = s.pose, l = Math.hypot(x, z), b = (p.pos.x * x + p.pos.z * z) / l, r = s.inside * p.scale * p.out; return b + Math.sqrt(b * b - p.pos.lengthSq() + r * r); }"""
    put = """([s, how, x, y, z, deg]) => { const h = (how === 'hand' ? dev.hands : dev.controllers)[s], a = -deg * Math.PI / 360; h.position.set(x, y, z); h.quaternion.set(0, Math.sin(a), 0, Math.cos(a)); }"""
    look = "deg => { const a = -deg * Math.PI / 360; dev.quaternion.set(0, Math.sin(a), 0, Math.cos(a)); }"
    pose = "(() => { const p = __vr.app.space.pose; return { out: p.out, scale: p.scale, yaw: p.yaw, off: p.pos.length() }; })()"

    def fresh():
        js(pg, look, 0)
        for s in ("left", "right"):
            js(pg, put, [s, "hand" if hand else "squeeze", -0.2 if s == "left" else 0.2, 1.35, -0.4, 0])
        if js(pg, "__vr.S.room") != "model":
            run(pg, "model.open")
        run(pg, "select.clear")
        run(pg, "fit")
        settle(pg)

    def at_angle(s, how, deg, reach):
        """The hand at this angle round the shoulder, pointing outward."""
        import math
        a, side = math.radians(deg), -0.18 if s == "left" else 0.18
        js(pg, put, [s, how, side + math.sin(a) * reach, 1.4, -math.cos(a) * reach, deg])

    def go_round(s, how, a, b_, reach=0.5, steps=24):
        for k in range(steps + 1):
            at_angle(s, how, a + (b_ - a) * k / steps, reach)
            pg.wait_for_timeout(18)

    ways = ["hand"] if hand else ["squeeze", "trigger"]

    def swing():
        out = []
        for how in ways:
            fresh()
            at_angle("right", how, 0, 0.5)
            pg.wait_for_timeout(150)
            js(pg, HOLD, ["right", how, 1])
            pg.wait_for_timeout(100)
            yaw = js(pg, pose)["yaw"]
            go_round("right", how, 0, 60)
            got = js(pg, pose)
            js(pg, HOLD, ["right", how, 0])
            settle(pg)
            out.append((how, round(abs(got["yaw"] - yaw), 2), round(got["off"], 3), round(got["out"], 3)))
            expect(abs(got["yaw"] - yaw) > 0.7 and got["off"] < 0.12 and got["scale"] == 1 and got["out"] < 1.06, out[-1])
        return f"a swing of 60 degrees turns it and leaves the distance: {out}"
    check(f"turning the wall does not move it closer by {who}", swing, pg)

    def other_side():
        out = []
        js(pg, "() => { const s = __vr.app.space, f = s.follow; window.turnedBy = 0; s.follow = by => { window.turnedBy += by; return f(by); }; }")      # the space of the wearer turns with them
        for how in ways:
            fresh()
            at_angle("right", how, 0, 0.6)
            pg.wait_for_timeout(150)
            js(pg, HOLD, ["right", how, 1])
            pg.wait_for_timeout(80)
            for k in range(16):
                at_angle("right", how, 0, 0.6 - 0.02 * k)
                pg.wait_for_timeout(18)
            js(pg, HOLD, ["right", how, 0])
            settle(pg)
            close = js(pg, pose)
            expect(close["off"] > 0.4, close)
            for deg in (90, 180):
                js(pg, look, deg)
                at_angle("right", how, deg, 0.3)
                pg.wait_for_timeout(300)
                js(pg, HOLD, ["right", how, 1])
                pg.wait_for_timeout(100)
                seen_, last = [], None
                for k in range(16):
                    at_angle("right", how, deg, 0.3 + 0.018 * k)
                    pg.wait_for_timeout(18)
                    d = js(pg, "deg => { const a = deg * Math.PI / 180 + window.turnedBy; return (" + far + ")([Math.sin(a), -Math.cos(a)]); }", deg)
                    seen_.append(round(d, 2))
                js(pg, HOLD, ["right", how, 0])
                settle(pg)
                expect(all(b_ >= a - 0.03 for a, b_ in zip(seen_, seen_[1:])) and seen_[-1] > seen_[0] * 1.2, (how, deg, seen_))
                out.append(f"{how} at {deg}: {seen_[0]} to {seen_[-1]} m")
        js(pg, look, 0)
        return ", ".join(out)
    check(f"a push never brings the wall nearer by {who}", other_side, pg)

    def one_goes():
        out = []
        for how in ways:
            fresh()
            for s in ("left", "right"):
                js(pg, HOLD, [s, how, 1])
            pg.wait_for_timeout(100)

            def forward(sides, n=8):
                for _ in range(n):
                    for s in sides:
                        js(pg, MOVE, [s, how, 0, 0, -0.018])
                    pg.wait_for_timeout(20)
            forward(("left", "right"))
            a = js(pg, pose)["out"]
            js(pg, HOLD, ["left", how, 0])
            pg.wait_for_timeout(120)
            forward(("right",))
            c = js(pg, pose)["out"]
            js(pg, HOLD, ["right", how, 0])
            settle(pg)
            expect(a > 1.2 and c > a * 1.2, (how, a, c))
            out.append(f"{how} {a:.2f} to {c:.2f}")
        if not hand:
            fresh()
            js(pg, HOLD, ["left", "squeeze", 1])
            js(pg, MOVE, ["left", "squeeze", 0, 0, -0.02])
            pg.wait_for_timeout(60)
            js(pg, HOLD, ["right", "trigger", 1])
            for _ in range(8):
                for s in ("left", "right"):
                    js(pg, MOVE, [s, "squeeze", 0, 0, -0.018])
                pg.wait_for_timeout(20)
            mixed = js(pg, pose)["out"]
            for s, how in (("left", "squeeze"), ("right", "trigger")):
                js(pg, HOLD, [s, how, 0])
            settle(pg)
            expect(1.2 < mixed < 2.2, f"a grip and a trigger: {mixed}")
            out.append(f"grip and trigger {mixed:.2f}")
        return "after one hand let go the other went on: " + ", ".join(out)
    check(f"one of two hands lets go of the wall by {who}", one_goes, pg)

    def around():
        fresh()
        for _ in range(14):
            run(pg, "zoom", by=0.8)
        settle(pg)
        far_ = js(pg, pose)["out"]
        bearing = "(() => { const w = __vr.world(0); return Math.atan2(w.x, -w.z); })()"
        for deg in (90, 150):      # a look to the side and a press there leaves it where it is
            js(pg, look, deg)
            at_angle("right", "hand" if hand else "trigger", deg, 0.4)
            pg.wait_for_timeout(250)
            a = js(pg, bearing)
            pull(pg, "right")
            pg.wait_for_timeout(200)
            expect(abs(js(pg, bearing) - a) < 0.02, f"it jumped by {js(pg, bearing) - a:.2f} at {deg}")
        js(pg, look, 0)
        at_angle("right", "hand" if hand else "trigger", 0, 0.4)
        pg.wait_for_timeout(250)
        pull(pg, "right")
        settle(pg)
        js(pg, "__vr.ui.closeMenu()")
        run(pg, "model.expand", ids=["model:AWSRole"])
        settle(pg)
        expect(js(pg, "__vr.S.doc.layout.name") == "radial" and js(pg, pose)["out"] == 1, js(pg, pose))
        run(pg, "undo")
        settle(pg)
        expect(js(pg, pose)["out"] == far_, (far_, js(pg, pose)))
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        i = js(pg, "__vr.S.G.index.get('model:AWSRole')")
        d = js(pg, "i => { const w = __vr.world(i); return Math.hypot(w.x, w.y - 1.6, w.z); }", i)
        shot(pg, f"wall-found-{who}")
        expect(d < 2.3, f"what was looked for is still {d:.1f} m away")
        run(pg, "model.close")
        settle(pg)
        expect(js(pg, pose)["out"] == 1 and not js(pg, "__vr.app.space.inside"), "the graph stands bent")
        quiet(pg)
        return f"kept at {far_} times, found at {d:.1f} m"
    check(f"looking round, opening and finding on a far wall by {who}", around, pg)
    pg.context.close()


def wall_hand(b, url):
    wall(b, url, True)


def wall_parts(b, url, hand=False):
    """One category comes out of the wall alone, its card stands aside and moves, and every category of the schema is there."""
    pg = page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    run(pg, "model.open")
    settle(pg)
    how = "hand" if hand else "trigger"
    home = "id => { const a = __vr.S.doc.pos.get(id), b = __vr.app.data.datamodel.pos.get(id); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }"
    others = "id => __vr.S.nodes.filter(n => n.id !== id).every(n => { const a = __vr.S.doc.pos.get(n.id), b = __vr.app.data.datamodel.pos.get(n.id); return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; })"
    away = "id => { const w = __vr.world(__vr.index(id)), h = dev.position; return Math.hypot(w.x - h.x, w.y - h.y, w.z - h.z); }"
    pose = "JSON.stringify([__vr.view.yaw, __vr.view.pitch, __vr.view.out, __vr.view.scale, __vr.view.pos.toArray()])"

    def whole():
        got = js(pg, """async () => { const s = await (await fetch('/api/schema?known=1')).json(), m = __vr.app.data.datamodel.model, pair = (a, t, b) => JSON.stringify([a, t, b]), have = new Set(m.links.map(l => pair(m.nodes.get(l.source).category, l.type, m.nodes.get(l.target).category)));
          for (const n of m.nodes.values()) for (const t of n.loops) have.add(pair(n.category, t, n.category)); const doc = __vr.S.doc; return { cats: Object.keys(s.categories).filter(c => !doc.nodes.has('model:' + c)), links: s.links.filter(l => !have.has(pair(l.source, l.type, l.target))).length, n: Object.keys(s.categories).length, l: s.links.length, drawn: doc.raw.size, own: m.links.length + m.selfs.length, view: __vr.graphView.cut?.() ?? 0 }; }""")
        expect(not got["cats"] and not got["links"] and got["n"] > 1080 and got["l"] > 2800 and got["drawn"] == got["own"], got)
        near = js(pg, "(() => { let m = 9; const p = __vr.S.nodes.map((_, i) => __vr.world(i)); for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) m = Math.min(m, p[i].distanceTo(p[j])); return m; })()")
        expect(near > 0.04, f"two categories {near:.3f} m apart")
        shot(pg, f"whole-{who}")
        return f"{got['n']} categories and {got['l']} links, nearest two {near * 100:.0f} cm apart"
    check(f"the whole schema is on the wall by {who}", whole, pg)

    def out():
        name = "model:AWSRole"
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        run(pg, "select.clear")
        settle(pg)
        i, was, d0 = js(pg, "id => __vr.index(id)", name), js(pg, pose), js(pg, away, name)
        T.aim_node(pg, i)
        pull(pg, "right")
        settle(pg)
        expect(js(pg, "[...__vr.S.sel.nodes]") == [name], "not selected")
        expect(js(pg, pose) == was, "a press moved the wall")
        shot(pg, f"out-selected-{who}")
        T.aim_node(pg, i)
        push(pg, how, 0.25)
        d1 = js(pg, away, name)
        shot(pg, f"out-{who}")
        expect(d1 < d0 * 0.65 and d1 > 0.4, (d0, d1))
        expect(js(pg, others, name) and js(pg, pose) == was, "something else moved")
        # again, without selecting it first
        run(pg, "select.clear")
        settle(pg)
        T.aim_node(pg, i)
        push(pg, how, -0.12)
        d2 = js(pg, away, name)
        expect(d2 > d1 * 1.15 and js(pg, others, name), (d1, d2))
        # the wall goes, and what is out keeps clear of the face
        for _ in range(8):
            run(pg, "zoom", by=1.4)
        settle(pg)
        expect(js(pg, away, name) > 0.4, js(pg, away, name))
        for _ in range(16):
            run(pg, "zoom", by=0.75)
        settle(pg)
        far = js(pg, away, name)
        T.aim_node(pg, i)
        push(pg, how, 0.2)
        expect(js(pg, away, name) < far * 0.8, ("far wall", far, js(pg, away, name)))
        shot(pg, f"out-far-{who}")
        press(pg, "model-top", "undo")
        settle(pg)
        expect(abs(js(pg, away, name) - far) < 0.05, "undo")
        run(pg, "model.whole")
        settle(pg)
        expect(js(pg, home, name) == 0, "Around you did not put it back")
        # and by a button
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        press(pg, "model-card", "pull")
        settle(pg)
        expect(js(pg, home, name) > 0.5, "the button did not pull it out")
        press(pg, "model-card", "put")
        settle(pg)
        expect(js(pg, home, name) == 0, "the button did not put it back")
        return f"{d0:.2f} m, pulled to {d1:.2f}, pushed to {d2:.2f}; nothing else moved"
    check(f"one category comes out of the wall by {who}", out, pg)

    def stays():
        """What is out stays out and in front, whatever the wall does. A small slip goes home."""
        name, far = "model:AWSRole", "model:SnowflakeDatabase"
        front = "id => { const w = __vr.world(__vr.index(id)), h = dev.position, d = Math.hypot(w.x - h.x, w.y - h.y, w.z - h.z); return [d, Math.abs(Math.atan2(w.x - h.x, -(w.z - h.z))) * 180 / Math.PI]; }"
        run(pg, "model.whole")
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        T.aim_node(pg, js(pg, "id => __vr.index(id)", name))
        push(pg, how, 0.02)
        settle(pg)
        pg.wait_for_timeout(600)
        slip = js(pg, "id => { const p = __vr.S.pos, i = __vr.index(id) * 3, h = __vr.app.data.datamodel.pos.get(id), d = __vr.S.doc.pos.get(id); return [Math.hypot(p[i] - d[0], p[i + 1] - d[1], p[i + 2] - d[2]), Math.hypot(d[0] - h[0], d[1] - h[1], d[2] - h[2])]; }", name)
        expect(slip[0] < 0.005, f"it hangs {slip[0]:.3f} m beside its place")
        # two selected: only the one that is held comes
        js(pg, "ids => __vr.setSel({ nodes: new Set(ids), edges: new Set(), last: null })", [name, far])
        settle(pg)
        js(pg, "() => __vr.ui.closeMenu()")
        T.aim_node(pg, js(pg, "id => __vr.index(id)", name))
        push(pg, how, 0.25)
        expect(js(pg, home, name) > 0.4 and js(pg, home, far) == 0, (js(pg, home, name), js(pg, home, far)))
        a = js(pg, front, name)
        for _ in range(16):
            run(pg, "zoom", by=0.75)
        settle(pg)
        c = js(pg, front, name)
        expect(abs(c[1] - a[1]) < 25, ("it went to the side as the wall went away", a, c))
        for _ in range(26):
            run(pg, "zoom", by=1.4)
        settle(pg)
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        c = js(pg, front, name)
        expect(c[0] > 0.4 and c[1] < 45, ("not in front after Bring here", c))
        press(pg, "model-dock", "module")
        settle(pg)
        expect(js(pg, home, name) > 0.3, "By module put it back")
        run(pg, "model.area", id="aws")
        settle(pg)
        expect(js(pg, "__vr.app.data.datamodel.districts.length") > 5, "one module has no parts")
        expect(js(pg, "__vr.ui.panel('model-dock').list.zones.find(z => z.id === 'module').off"), "By module is offered for one module")
        run(pg, "model.area", id="*")
        settle(pg)
        press(pg, "model-dock", "module")
        settle(pg)
        for _ in range(16):
            run(pg, "zoom", by=0.75)
        settle(pg)
        out = js(pg, "__vr.view.out")
        expect(out > 3.5, f"the whole wall goes only {out:.2f} times as far after one module")
        run(pg, "model.whole")
        settle(pg)
        expect(js(pg, home, name) == 0, "Around you did not put it back")
        run(pg, "select.clear")
        return f"in front at {c[0]:.2f} m; the wall goes {out:.2f} times as far"
    check(f"what is out stays in front by {who}", stays, pg)

    def card():
        run(pg, "fit")
        run(pg, "model.go", name="AWSRole")
        settle(pg)
        js(pg, "__vr.ui.closeMenu()")
        at = lambda: js(pg, "(() => { const p = __vr.ui.panel('model-card'), u = p.m * p.where.fit / p.where.dist * 180 / Math.PI / 2, k = p.pw * u, h = p.ph * u; return { az: p.where.az, el: p.where.el, top: p.where.el + h, bottom: p.where.el - h, right: p.where.az + k }; })()")
        a = at()
        expect(a["top"] < -5 and a["right"] < -8, f"the card stands in the view: {a}")
        spot = js(pg, "__vr.buttonAt('model-card', 'grab').toArray()")
        # its middle may be a button: hold it by the upper edge
        spot = js(pg, "() => { const p = __vr.ui.edge('model-card', 0, 0.93), v = p.applyMatrix4(__vr.ui.group.matrixWorld); return v.toArray(); }")
        aim(pg, spot)
        pg.wait_for_timeout(200)
        js(pg, HOLD, ["right", how, 1])
        pg.wait_for_timeout(120)
        T.sweep(pg, [spot, [spot[0] - 0.25, spot[1] + 0.35, spot[2]]], steps=16, wait=25)
        js(pg, HOLD, ["right", how, 0])
        settle(pg)
        c = at()
        expect(c["el"] > a["el"] + 6 and c["az"] < a["az"] - 2, ("not moved", a, c))
        shot(pg, f"card-moved-{who}")
        press(pg, "model-card", "more")
        settle(pg)
        d = at()
        expect(d["top"] > c["top"] - 0.5 and d["bottom"] > -19.5 and d["top"] - d["bottom"] > 20, ("it grew over the bars, or down from its upper edge", c, d))
        run(pg, "model.go", name="S3Bucket")
        settle(pg)
        e = at()
        expect(abs(e["az"] - d["az"]) < 0.1 and abs(e["el"] - d["el"]) < 0.1, "the next card did not come where the last one was put")
        press(pg, "model-card", "less")
        settle(pg)
        f = at()
        expect(abs(f["top"] - c["top"]) < 0.6, ("Make it small did not bring it back to where it was put", c, f))
        js(pg, "__vr.ui.panelsBack()")
        run(pg, "select.clear")
        return f"it stands from {a['bottom']:.0f} to {a['top']:.0f} degrees, dragged to {c['el']:.0f}, and the next one came there"
    check(f"the card of a category stands aside and moves by {who}", card, pg)

    def modules():
        run(pg, "model.whole")
        press(pg, "model-dock", "module")
        settle(pg)
        got = js(pg, """async () => { const s = await (await fetch('/api/schema?known=1')).json(), d = __vr.app.data.datamodel, box = new Map(d.districts.map(x => [x.id, x])), wrong = []; for (const n of __vr.S.nodes) { const p = __vr.S.doc.pos.get(n.id), b = box.get('module:' + s.categories[n.category].area), az = Math.atan2(p[0], -p[2]) * 180 / Math.PI, el = Math.asin(p[1] / 2) * 180 / Math.PI; if (!b || az < b.x - 0.1 || az > b.x + b.w + 0.1 || el < b.y - 0.1 || el > b.y + b.h + 0.1) wrong.push(n.category); } return { wrong, n: d.districts.length, areas: s.known.areas.length, nodes: __vr.S.nodes.length, names: d.districts.slice(0, 4).map(x => x.label) }; }""")
        expect(not got["wrong"] and got["n"] == got["areas"] > 60 and got["nodes"] > 1080, got)
        shot(pg, f"modules-{who}")
        for _ in range(16):
            run(pg, "zoom", by=0.75)
        settle(pg)
        shot(pg, f"modules-far-{who}")
        press(pg, "model-dock", "module")
        settle(pg)
        expect(js(pg, "__vr.app.data.datamodel.districts.every(d => !d.id.startsWith('module:'))"), "not back to names")
        run(pg, "model.area", id="")
        settle(pg)
        few = nodes(pg)
        expect(js(pg, "__vr.S.nodes.every(n => n.count !== 0)") and 100 < few < 600, few)
        run(pg, "model.area", id="*")
        settle(pg)
        return f"{got['n']} modules, each category in its own; {few} categories are in the data"
    check(f"the wall by module by {who}", modules, pg)

    if not hand:
        def left():
            say = js(pg, "() => { const c = { tool: 'point', wall: true, room: 'model', selection: 0, ready: true, blocked: null }; return [0, 1].map(i => __vr.input.describe(c, i).map(t => [t.control, t.label, t.off])); }")
            run(pg, "help")
            settle(pg)
            shot(pg, "help-wall")
            text = ops(pg, "help")
            js(pg, "__vr.ui.close('help')")
            settle(pg)
            js(pg, "__vr.app.space.turn(0.6, 0.2)")
            settle(pg)
            js(pg, "dev.controllers.left.updateButtonValue('thumbstick', 1)")
            pg.wait_for_timeout(100)
            js(pg, "dev.controllers.left.updateButtonValue('thumbstick', 0)")
            settle(pg)
            expect(abs(js(pg, "__vr.view.yaw")) < 0.01, "the left stick click did not straighten it")
            aim(pg, T.empty_spot(pg, "left"), "left")
            js(pg, "dev.controllers.left.updateAxes('thumbstick', 1, 0)")
            pg.wait_for_timeout(400)
            js(pg, "dev.controllers.left.updateAxes('thumbstick', 0, 0)")
            settle(pg)
            expect(abs(js(pg, "__vr.view.yaw")) > 0.1, "the left stick did not turn it")
            expect("Pull" in text or "pull" in text, text[:300])
            quiet(pg)
            return str(say)
        check("what the left hand does", left, pg)
    pg.context.close()


def wall_parts_hand(b, url):
    wall_parts(b, url, True)


def model_hand(b, url):
    model(b, url, True)


def views(b, url, hand=False):
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")

    def saves():
        press(pg, "status", "save")
        settle(pg)
        expect(js(pg, "__vr.S.view.saved") and "Saved as" in said(pg), said(pg))
        press(pg, "status", "save")
        settle(pg)
        a = said(pg)
        press(pg, "status", "save")
        settle(pg)
        expect(a == "Auto-save OFF: modifications are not saved" and said(pg) == "Auto-save ON", (a, said(pg)))
        run(pg, "view.saveAs")
        wait_open(pg, "save-as")
        shot(pg, f"save-as-{who}")
        expect("Saved in this browser only (localStorage). Nothing is shared." in ops(pg, "save-as") and js(pg, "__vr.ui.field('save-as', 'name')").endswith("(copy)"), ops(pg, "save-as"))
        write(pg, "save-as", "name", "desk two")
        press(pg, "save-as", "save")
        wait_open(pg, "save-as", False)
        expect(js(pg, "__vr.S.view.title") == "desk two" and js(pg, "__vr.store.views().length") == 2, js(pg, "__vr.store.views()"))
        return said(pg)
    check(f"P-103 P-126 save, name, auto-save by {who}", saves, pg)

    def opens():
        n = nodes(pg)
        run(pg, "view.new")
        settle(pg)
        run(pg, "view.open")
        wait_open(pg, "views")
        shot(pg, f"views-{who}")
        vid = js(pg, "__vr.store.views().find(v => v.title === 'desk two').id")
        press(pg, "views", "open/" + vid)
        wait_open(pg, "views", False)
        expect(nodes(pg) == n, (nodes(pg), n))
        run(pg, "view.open")
        wait_open(pg, "views")
        old = js(pg, "__vr.store.views().find(v => v.title !== 'desk two').id")
        press(pg, "views", "delete/" + old)
        wait_open(pg, "confirm")
        press(pg, "confirm", "ok")
        settle(pg)
        expect(js(pg, "__vr.store.views().length") == 1 and js(pg, "__vr.ui.isOpen('views')"), "not deleted, or the list closed")
        press(pg, "views", "close")
        settle(pg)
        quiet(pg)
        return f"opened {n} nodes, deleted the other after a question"
    check(f"P-103 open and delete by {who}", opens, pg)
    pg.context.close()


def views_hand(b, url):
    views(b, url, True)


def export(b, url, hand=False):
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")

    def files():
        return js(pg, "__vr.store.queue().map(f => ({ id: f.id, name: f.name, type: f.type }))")

    def data():
        run(pg, "export.data")
        wait_open(pg, "export")
        shot(pg, f"export-{who}")
        expect(zone(pg, "export", "what/selected")["off"] == "Nothing selected", ids(pg, "export"))
        press(pg, "export", "download")
        wait_open(pg, "export", False)
        expect(sorted(f["name"] for f in files()) and len(files()) == 2, files())
        first = said(pg)
        expect("Exported 164 nodes" in first, first)
        i = free_node(pg)
        T.tap_node(pg, i)
        settle(pg)
        run(pg, "export.data", selected=True)
        wait_open(pg, "export")
        press(pg, "export", "format")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        press(pg, "menu", next(x for x in ids(pg, "menu") if "json" in x))
        press(pg, "export", "download")
        wait_open(pg, "export", False)
        f = next(f for f in files() if f["name"].endswith(".json"))
        body = js(pg, "async id => JSON.parse(await (await fetch(__vr.store.exportUrl(id))).text())", f["id"])
        expect(len(body["nodes"]) == 1, {k: len(v) for k, v in body.items() if isinstance(v, list)})
        T.clear(pg)
        return f"{first} | {[x['name'] for x in files()]}"
    check(f"P-106 Export data, all and selected, CSV and JSON by {who}", data, pg)

    def image():
        run(pg, "export.image")
        wait_open(pg, "export-image")
        shot(pg, f"export-image-{who}")
        out, looks = [], []
        for area, scale, bg in (("full", 2, True), ("view", 1, False)):
            if area == "view":
                run(pg, "export.image")
                wait_open(pg, "export-image")
                press(pg, "export-image", "area")
                pg.wait_for_function("!!__vr.ui.menuOpen()")
                press(pg, "menu", next(x for x in ids(pg, "menu") if x.endswith("view")))
                press(pg, "export-image", next(x for x in ids(pg, "export-image") if x.startswith("size") and x.endswith("1")))
                press(pg, "export-image", "background")
                settle(pg)
                shot(pg, f"export-view-{who}")
            looks.append(js(pg, "JSON.stringify(__vr.ui.panel('export-image').list.ops.filter(o => o[0] === 'c').map(o => o.filter(v => typeof v !== 'function')))"))
            press(pg, "export-image", "export")
            wait_open(pg, "export-image", False)
            pg.wait_for_function("__vr.store.queue().some(f => f.type === 'image/png')")
            got = js(pg, """async () => { const all = __vr.store.queue().filter(f => f.type === 'image/png'), f = all.reduce((a, b) => (b.name > a.name ? b : a)), b = await (await fetch(__vr.store.exportUrl(f.id))).blob(), m = await createImageBitmap(b), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d'); g.drawImage(m, 0, 0); const d = g.getImageData(0, 0, m.width, m.height).data; let ink = 0; for (let i = 0; i < d.length; i += 400) ink += d[i + 3] && (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) ? 1 : 0;
              const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { name: f.name, w: m.width, h: m.height, corner: d[3], ink, data: btoa(s) }; }""")
            import base64
            (T.SHOTS / f"desk-png-{area}-{who}.png").write_bytes(base64.b64decode(got.pop("data")))
            expect(got["ink"] > 50 and got["corner"] == (255 if bg else 0) and re.fullmatch(r"graph-\d+\.png", got["name"]), got)
            out.append(got)
            if area == "full":  # every node, relationship and arrow of the graph is on it, where it belongs and in its colour
                miss = js(pg, """async () => { const P = await import('/vr/panels/_picture.js'), all = __vr.store.queue().filter(f => f.type === 'image/png'), f = all.reduce((a, b) => (b.name > a.name ? b : a)), m = await createImageBitmap(await (await fetch(__vr.store.exportUrl(f.id))).blob()), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d'); g.drawImage(m, 0, 0);
                  const s = P.photograph(__vr.app).whole, k = P.sizeOf(s, 2).k, D = g.getImageData(0, 0, m.width, m.height).data, px = (x, y) => { const q = (Math.round(y * k) * m.width + Math.round(x * k)) * 4; return [D[q], D[q + 1], D[q + 2]]; }, bg = [D[0], D[1], D[2]], far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
                  const near = (x, y, r = 2) => { let best = 0; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) best = Math.max(best, far(px(x + a / k, y + b / k), bg)); return best; }, tip = c => { const t = c.pts[10], b = c.pts[9], d = Math.hypot(t[0] - b[0], t[1] - b[1]) || 1, e = c.end + 3 * c.k; return [t[0] - (t[0] - b[0]) / d * e, t[1] - (t[1] - b[1]) / d * e]; };
                  const nodes = s.nodes.filter((n, i) => !n.dim && !n.grey && ![0, 1, 2, 3, 4, 5, 6, 7].some(q => far(px(n.x + Math.cos(q * 0.785) * n.r * 0.76, n.y + Math.sin(q * 0.785) * n.r * 0.76), rgb(n.color)) < 40)).length;
                  const plain = s.curves.filter(c => !c.dim && !c.grey && !c.loop), mid = plain.filter(c => !c.dashed && near(c.pts[5][0], c.pts[5][1]) < 25).length, tips = plain.filter(c => near(...tip(c)) < 25).length, names = s.nodes.filter(n => n.caption && !n.grey).length;
                  let words = 0; for (const n of s.nodes) if (n.caption && !n.grey) { let ink = 0; for (let x = -20; x <= 20; x += 0.5) for (let y = 5; y <= 14; y += 1) if (far(px(n.x + x, n.y + n.r + y), bg) > 200) ink++; if (ink > 12) words++; }
                  return { of: [s.nodes.length, __vr.S.G.nodes.filter((_, i) => !__vr.S.G.hidden[i]).length, plain.length], nodes, mid, tips, words, names }; }""")
                expect(miss["of"][0] == miss["of"][1] and miss["of"][2] > 0 and miss["nodes"] <= miss["of"][0] * 0.03 and miss["mid"] <= miss["of"][2] * 0.02 and miss["tips"] <= miss["of"][2] * 0.02 and miss["words"] > miss["names"] * 0.4, miss)
                got["missing"] = miss
        expect(out[1]["w"] == 1440 and looks[0] != looks[1] and len(looks[0]) > 4, (looks, out))
        quiet(pg)
        return out
    check(f"P-107 Export image, whole and view by {who}", image, pg)

    if not hand:
        def kept():
            js(pg, "() => dev.activeSession?.end?.()")
            pg.wait_for_function("!__vr.presenting", timeout=15000)
            pg.wait_for_function("!document.querySelector('#start').hidden", timeout=15000)
            shot(pg, "ready-to-download")
            names = pg.locator("a[download]").all_inner_texts()
            expect(len(names) >= 5, names)
            with pg.expect_download() as d:
                js(pg, "document.querySelector('a[download]').click()")  # a Playwright click waits for the animation frames that IWER took
            return f"{len(names)} files listed, downloaded {d.value.suggested_filename}"
        check("P-106 P-107 files wait on the landing page", kept, pg)
    pg.context.close()


def export_hand(b, url):
    export(b, url, True)


def photo(b, url, hand=False):
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")
    LOOK = """async what => { const T = await import('/vendor/three.module.js'), C = await import('/vr/camera.js'), s = __vr.ui.panel('shot').args.shots, c = s[what], g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, h = __vr.app.head, e = new T.PerspectiveCamera(C.FOV, c.width / c.height, 0.05, 60); e.position.copy(h.pos); C.level(h.q, e.quaternion); e.updateMatrixWorld(true); e.updateProjectionMatrix();
      let on = 0, right = 0; __vr.S.G.nodes.forEach((n, i) => { if (__vr.S.G.hidden[i]) return; const p = new T.Vector3(...__vr.world(i)).project(e), x = Math.round((p.x + 1) / 2 * c.width), y = Math.round((1 - p.y) / 2 * c.height); if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95 || p.z > 1) return; on++; const want = [1, 3, 5].map(k => parseInt(__vr.style(n).color.slice(k, k + 2), 16)); let best = 999; for (let a = -14; a <= 14; a += 2) for (let b = -14; b <= 14; b += 2) { const q = ((y + b) * c.width + x + a) * 4; best = Math.min(best, Math.abs(d[q] - want[0]) + Math.abs(d[q + 1] - want[1]) + Math.abs(d[q + 2] - want[2])); } if (best < 60) right++; });
      let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) clear++; return { w: c.width, h: c.height, on, right, clear }; }"""

    def keep(name):
        import base64
        got = js(pg, """async () => { const f = __vr.store.queue().filter(f => /^screenshot-/.test(f.name)).pop(), b = await (await fetch(__vr.store.exportUrl(f.id))).blob(), u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { name: f.name, note: f.note, data: btoa(s) }; }""")
        (T.SHOTS / f"desk-photo-{name}-{who}.png").write_bytes(base64.b64decode(got.pop("data")))
        return got

    def takes(room):
        press(pg, "top" if room == "graph" else "model-dock", "shot")
        pg.wait_for_function("/ 2$/.test(__vr.said)")
        wait_open(pg, "shot")
        settle(pg)
        shot(pg, f"photo-{room}-{who}")
        bare, both = js(pg, LOOK, "graph"), js(pg, LOOK, "all")
        expect((bare["w"], bare["h"]) == (1920, 1080) and not bare["clear"] and not both["clear"], (bare, both))
        expect(bare["on"] > 20 and bare["right"] > bare["on"] * (0.8 if room == "graph" else 0.5), (bare, both))
        differ = js(pg, """() => { const s = __vr.ui.panel('shot').args.shots, [a, b] = ['graph', 'all'].map(k => s[k].getContext('2d').getImageData(0, 0, 1920, 1080).data); let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n / (a.length / 4); }""")
        expect(0.01 < differ < 0.9, differ)
        press(pg, "shot", "save")
        wait_open(pg, "shot", False)
        pg.wait_for_function("__vr.store.queue().some(f => /^screenshot-/.test(f.name))")
        one = keep(room)
        expect(one["note"] == "1920 × 1080" and re.fullmatch(r"screenshot-[\d-]+\.png", one["name"]), one)
        press(pg, "top" if room == "graph" else "model-dock", "shot")
        wait_open(pg, "shot")
        press(pg, "shot", next(x for x in ids(pg, "shot") if x.startswith("what") and x.endswith("all")))
        settle(pg)
        press(pg, "shot", "save")
        wait_open(pg, "shot", False)
        pg.wait_for_function("n => __vr.store.queue().filter(f => /^screenshot-/.test(f.name)).length >= n", arg=2 if room == "graph" else 4)
        keep(room + "-all")
        quiet(pg)
        return f"{bare}, {differ:.0%} of it is panels and hands"
    check(f"VR a screenshot of the graph by {who}", lambda: takes("graph"), pg)

    def stops():
        n = js(pg, "__vr.store.queue().length")
        press(pg, "top", "shot")
        press(pg, "top", "shot")
        pg.wait_for_function("__vr.said === 'No picture taken'")
        pg.wait_for_timeout(3600)
        expect(not js(pg, "!!__vr.ui.dialog()"), "a picture came all the same")
        press(pg, "top", "shot")
        wait_open(pg, "shot")
        press(pg, "shot", "discard")
        wait_open(pg, "shot", False)
        expect(js(pg, "__vr.store.queue().length") == n, "it was kept")
        back = js(pg, "({ ui: __vr.ui.group.visible, xr: __vr.presenting })")
        expect(back["ui"] and back["xr"], back)
        quiet(pg)
        return "the second press stops it, Discard keeps nothing"
    def tilted():
        got = js(pg, """async () => { const T = await import('/vendor/three.module.js'), { level } = await import('/vr/camera.js'), dir = q => new T.Vector3(0, 0, -1).applyQuaternion(q); return [[-0.3, 0.7, 0.5], [0.4, -2.9, -0.8], [0, 0, 1.2]].map(([x, y, z]) => { const q = new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ')), l = level(q); return [dir(q).distanceTo(dir(l)), Math.abs(new T.Vector3(1, 0, 0).applyQuaternion(l).y)]; }); }""")
        expect(all(max(p) < 1e-6 for p in got), got)
        return "same spot, level horizon"
    check(f"VR a tilted head gives a level screenshot by {who}", tilted, pg)
    check(f"VR stopping and discarding a screenshot by {who}", stops, pg)

    def in_model():
        run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy")
        settle(pg)
        return takes("model")
    check(f"VR a screenshot of the data schema by {who}", in_model, pg)
    pg.context.close()


def photo_hand(b, url):
    photo(b, url, hand=True)


def desk(b, url, hand=False):
    """Budget, status, connection, settings, diagnostics, landing, commands."""
    pg, who = page(b, url, hand=hand), ("hand" if hand else "controller")

    def budget():
        press(pg, "status", next(i for i in ids(pg, "status") if "budget" in i or "canvas" in i))
        wait_open(pg, "budget")
        shot(pg, f"budget-{who}")
        text = ops(pg, "budget")
        expect(all(w in text for w in ("Nodes", "Edges", "Neighbors per expand", "Rows per query", "drop the oldest nodes")), text)
        expect(zone(pg, "budget", "save")["off"] and zone(pg, "budget", "suggest")["off"], "Save is not off")
        readable(pg, "budget")
        n = js(pg, "__vr.S.budget.nodes")
        press(pg, "budget", next(i for i in ids(pg, "budget") if i.startswith("nodes") and re.search(r"(-|less|down|minus)$", i)))
        press(pg, "budget", "apply")
        wait_open(pg, "budget", False)
        expect(js(pg, "__vr.S.budget.nodes") == n - 50, (n, js(pg, "__vr.S.budget.nodes")))
        return f"{n} to {n - 50}"
    check(f"P-110 canvas budget by {who}", budget, pg)

    def status():
        pg.wait_for_function("!!__vr.app.data.cache", timeout=20000)
        settle(pg)
        got = ids(pg, "status")
        expect({"cache", "conn", "save"} <= set(got), got)
        z = zone(pg, "status", "cache")
        expect("cached" in z["tip"] and z["off"], z)
        w = js(pg, "(() => { const w = __vr.buttonAt('status', 'cache'); return [w.x, w.y, w.z]; })()")
        aim(pg, w)
        pg.wait_for_timeout(900)
        shot(pg, f"status-{who}")
        press(pg, "status", "conn")
        wait_open(pg, "connection")
        shot(pg, f"connection-{who}")
        text = ops(pg, "connection")
        expect("Read-only" in text and "never typed in the headset" in text and "6,939" in text, text)
        expect(not js(pg, "[...__vr.ui.panel('connection').fields.keys()]"), "a form is drawn")
        press(pg, "connection", "close")
        wait_open(pg, "connection", False)
        return z["tip"][:100]
    check(f"P-102 P-109 status bar and connection by {who}", status, pg)

    def diagnostics():
        dialog(pg, "diagnostics")
        shot(pg, f"diagnostics-{who}")
        expect("Secrets are removed" in ops(pg, "diagnostics") and zone(pg, "diagnostics", "refresh")["off"] and zone(pg, "diagnostics", "clear")["off"], ops(pg, "diagnostics"))
        press(pg, "diagnostics", "close")
        wait_open(pg, "diagnostics", False)
        expect(not [r for r in pg.sent if "/api/diagnostics" in r[1]], "asked the server")
        return "off, with the reason"
    check(f"P-111 diagnostics by {who}", diagnostics, pg)

    def settings():
        dialog(pg, "settings")
        shot(pg, f"settings-{who}")
        readable(pg, "settings")
        for key in ("sound", "haptics", "reduceMotion", "mirror"):
            was = js(pg, "k => !!__vr.store.prefs()[k]", key)
            press(pg, "settings", key)
            settle(pg)
            expect(js(pg, "k => !!__vr.store.prefs()[k]", key) != was, key)
            press(pg, "settings", key)
            settle(pg)
        press(pg, "settings", next(i for i in ids(pg, "settings") if i.startswith("mainHand") and i.endswith("left")))
        settle(pg)
        expect(js(pg, "__vr.store.prefs().mainHand") == "left", js(pg, "__vr.store.prefs()"))
        press(pg, "settings", next(i for i in ids(pg, "settings") if i.startswith("mainHand") and i.endswith("right")))
        settle(pg)
        press(pg, "settings", "close")
        wait_open(pg, "settings", False)
        return "every switch turns and turns back"
    check(f"Settings (VR only) by {who}", settings, pg)

    def commands():
        run(pg, "commands")
        wait_open(pg, "commands")
        shot(pg, f"commands-{who}")
        write(pg, "commands", "q", "bucket")
        pg.wait_for_function("__vr.app.data.search?.q === 'bucket' && !__vr.app.data.search.busy", timeout=20000)
        settle(pg)
        shot(pg, f"commands-found-{who}")
        text = ops(pg, "commands")
        expect("COMMANDS" in text.upper().split("|", 1)[1] and "NODES" in text, text[:300])
        z = next(i for i in ids(pg, "commands") if i.startswith("node/"))
        press(pg, "commands", z)
        wait_open(pg, "commands", False)
        expect(js(pg, "__vr.sel().nodes.length") == 1, js(pg, "__vr.sel()"))
        return z[:40]
    check(f"P-29 P-112 command palette by {who}", commands, pg)

    def landing():
        T.clear(pg)
        run(pg, "view.new")
        settle(pg)
        pg.wait_for_function("!!__vr.ui.panel('landing').visible", timeout=15000)
        shot(pg, f"landing-{who}")
        text = ops(pg, "landing")
        expect(all(w in text for w in ("Read-only Neo4j", "6,939", "11,054", "Relationships", "Search", "Queries", "Cypher", "Data schema", "NEO4J CONNECTION", "ADD WIZ", "DIAGNOSTICS", "HELP")), text)
        press(pg, "landing", "cypher")
        wait_open(pg, "cypher")
        press(pg, "cypher", "close")
        settle(pg)
        press(pg, "landing", "data-model")
        pg.wait_for_function("__vr.S.room === 'model'", timeout=60000)
        settle(pg)
        press(pg, "model-top", "back")
        settle(pg)
        press(pg, "landing", "neo4j")
        wait_open(pg, "connection")
        press(pg, "connection", "close")
        settle(pg)
        quiet(pg)
        return "stats, four tiles, links"
    check(f"P-119 P-131 landing by {who}", landing, pg)
    pg.context.close()


def desk_hand(b, url):
    desk(b, url, True)


def writes(b, url):
    """The same panels with the capability flag on, against this run's own query store, settings file and cache folder."""
    asked = []

    def more(pg):
        def switch(route):
            asked.append(route.request.url)
            st = json.loads(urllib.request.urlopen(url.replace("/vr-next.html", "/api/status")).read())
            two = [st["source"], {"id": "wiz", "kind": "graphql", "adapter": "wiz", "label": "Wiz"}]
            route.fulfill(json={**st, "source": two[1], "sources": two, "nodes": None, "edges": None})
        pg.route(re.compile(r"/api/(schema|queries|cache|styles).*[?&]on=wiz"), lambda r: r.fulfill(json={"categories": {}, "relationships": {}, "links": [], "queries": []}))
        pg.route("**/api/status?on=wiz", switch)
    pg = page(b, url, writes=True, more=more)

    def saves():
        press(pg, "toolbar", "queries")
        wait_open(pg, "queries")
        press(pg, "queries", "new")
        wait_open(pg, "query-edit")
        write(pg, "query-edit", "name", "desk")
        write(pg, "query-edit", "tags", "one, two")
        write(pg, "query-edit", "body", "MATCH (a:AWSS3Bucket) RETURN a LIMIT 3")
        press(pg, "query-edit", "validate")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=20000)
        settle(pg)
        fine = js(pg, "__vr.app.data.tryout")
        shot(pg, "writes-validate")
        expect(fine["ok"], fine)
        press(pg, "query-edit", "save")
        wait_open(pg, "query-edit", False)
        q = js(pg, "__vr.S.queries.find(q => q.name === 'desk')")
        expect(q and q["tags"] == ["one", "two"], q)
        shot(pg, "writes-saved")
        press(pg, "queries", "more/" + q["id"])
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        press(pg, "menu", "duplicate")
        pg.wait_for_function("__vr.S.queries.some(q => q.name === 'desk (copy)')")
        settle(pg)
        press(pg, "queries", "more/" + q["id"])
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        press(pg, "menu", "delete")
        wait_open(pg, "confirm")
        press(pg, "confirm", "ok")
        pg.wait_for_function("!__vr.S.queries.some(q => q.name === 'desk')")
        gone = said(pg)
        press(pg, "toast", js(pg, "__vr.ui.panel('toast').list.zones.find(z => z.do || z.id).id"))
        pg.wait_for_function("__vr.S.queries.some(q => q.name === 'desk')", timeout=8000)
        return f"{fine.get('fine') or fine}; {gone}; Undo brought it back"
    check("P-98 P-99 P-122 with the flag: validate, save, duplicate, delete, undo", saves, pg)

    def hides():
        q = js(pg, "__vr.S.queries.find(q => q.builtin)")
        n = js(pg, "__vr.S.queries.length")
        run(pg, "query.delete", id=q["id"]) if False else js(pg, "id => { __vr.run({ cmd: 'query.delete', args: { id } }); }", q["id"])
        wait_open(pg, "confirm")
        expect("Hide the built-in query" in ops(pg, "confirm"), ops(pg, "confirm"))
        press(pg, "confirm", "ok")
        pg.wait_for_function("n => __vr.S.queries.length === n - 1", arg=n)
        run(pg, "query.restore")
        expect(js(pg, "__vr.S.queries.length") == n and said(pg) == "Restored 1 built-in query", said(pg))
        run(pg, "query.import", entries=[{"name": "good", "kind": "cypher", "cypher": "MATCH (n) RETURN n LIMIT 1"}, {"name": "bad", "kind": "cypher", "cypher": "MATCH (n) DELETE n"}])
        wait_open(pg, "query-import")
        shot(pg, "writes-import")
        text = ops(pg, "query-import")
        expect("Imported 1. Skipped 1:" in text and "2. bad" in text, text)
        press(pg, "query-import", "ok")
        settle(pg)
        run(pg, "query.export")
        out = js(pg, "async () => JSON.parse(await (await fetch(__vr.store.exportUrl(__vr.store.queue().at(-1).id))).text())")
        expect(any(q["name"] == "good" for q in out) and not [k for q in out for k in q if k in ("id", "builtin", "replaces")], out)
        return text[:120]
    check("P-99 P-100 with the flag: hide, restore, import", hides, pg)

    def cache():
        press(pg, "status", "cache")
        pg.wait_for_function("/refreshed$/.test(__vr.said)", timeout=90000)
        a = said(pg)
        dialog(pg, "diagnostics")
        pg.wait_for_function("__vr.app.data.diagnostics?.entries || __vr.app.data.diagnostics?.error", timeout=15000)
        settle(pg)
        shot(pg, "writes-diagnostics")
        d = js(pg, "__vr.app.data.diagnostics")
        expect(d.get("entries") is not None and not d.get("error"), d)
        press(pg, "diagnostics", next(i for i in ids(pg, "diagnostics") if i.startswith("show") and i.endswith("server")) if any(i.endswith("server") for i in ids(pg, "diagnostics")) else "refresh")
        settle(pg)
        press(pg, "diagnostics", "close")
        settle(pg)
        return f"{a}; {len(d['entries'])} log entries"
    check("P-102 P-111 with the flag: refresh the model, read the log", cache, pg)

    def budget():
        dialog(pg, "budget")
        press(pg, "budget", "suggest")
        pg.wait_for_function("!!__vr.app.data.suggested")
        settle(pg)
        shot(pg, "writes-budget")
        press(pg, "budget", "save")
        wait_open(pg, "budget", False)
        expect(said(pg).startswith("Canvas budget: "), said(pg))
        return said(pg)
    check("P-110 with the flag: suggest and save", budget, pg)

    def source():
        js(pg, "() => { __vr.S.sources = [__vr.S.source, { id: 'wiz', kind: 'graphql', adapter: 'wiz', label: 'Wiz' }]; __vr.app.touch(); }")
        settle(pg)
        press(pg, "status", "source")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        shot(pg, "writes-source")
        press(pg, "menu", "source/wiz")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && !__vr.S.busy", timeout=20000)
        settle(pg)
        shot(pg, "writes-wiz")
        run(pg, "panel", name="queries")  # the card of the start makes room for a window that is open
        settle(pg)
        expect(nodes(pg) == 0 and asked and "Read-only Wiz" in ops(pg, "landing"), ops(pg, "landing")[:200])
        run(pg, "panel", name="queries")
        settle(pg)
        quiet(pg)
        return said(pg)
    check("P-108 P-117 with the flag, answered by the test: switch the source", source, pg)

    def wiz():
        two = {"nodes": [{"id": "w1", "category": "BUCKET", "labels": ["BUCKET"], "props": {"name": "wiz-one"}}, {"id": "w2", "category": "HOST", "labels": ["HOST"], "props": {"name": "wiz-two"}}], "edges": [], "truncation": None}
        pg.route("**/api/graphql*", lambda r: (asked.append(r.request.post_data), r.fulfill(json=two)))
        js(pg, "() => { __vr.S.queries = [{ id: 'g1', name: 'Wiz buckets', kind: 'graphql', graphql: 'query A { graphSearch { nodes { entities { id } } } }', variables: { a: 1 }, tags: ['wiz'], builtin: true }]; __vr.app.touch(); }")
        settle(pg)
        press(pg, "queries", "more/g1")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        press(pg, "menu", "edit")
        wait_open(pg, "query-edit")
        expect('"a": 1' in js(pg, "__vr.ui.field('query-edit', 'vars')"), "no variables")
        press(pg, "query-edit", "preview")
        pg.wait_for_function("__vr.app.data.tryout && !__vr.app.data.tryout.busy", timeout=20000)
        settle(pg)
        shot(pg, "writes-wiz-preview")
        expect(js(pg, "__vr.app.data.tryout.nodes") == 2 and nodes(pg) == 0, js(pg, "__vr.app.data.tryout"))
        press(pg, "query-edit", "cancel")
        wait_open(pg, "query-edit", False)
        press(pg, "queries", "run/g1")
        pg.wait_for_function("__vr.S.nodes.length === 2", timeout=20000)
        settle(pg)
        expect(not js(pg, "!!__vr.S.doc.result.on") and json.loads(asked[-1])["variables"] == {"a": 1} and "code" not in ids(pg, "queries"), asked[-1])
        shot(pg, "writes-wiz-run")
        return said(pg)
    check("P-97 P-117 with the flag, answered by the test: preview and run a Wiz document", wiz, pg)
    pg.context.close()


def startup(b, url):
    """A slow start, on the page without a headset, where the panels are up before the server has answered."""
    def slow(pg):
        def hold(route):
            pg.wait_for_timeout(6000)
            route.continue_()
        pg.route("**/api/status", hold, times=1)
    pg = T.new_page(b, url, xr=False, before=slow)

    def waits():
        pg.wait_for_function("window.__vr?.ui?.panel('landing')?.visible", timeout=30000)
        text = ops(pg, "landing")
        expect("Initializing…" in text and "The first time can take a minute" not in text, text)
        expect(not run(pg, "cypher.open") and said(pg) == "Initializing…", said(pg))
        run(pg, "dialog", name="budget", args={})
        pg.wait_for_function("__vr.ui.isOpen('budget')")
        js(pg, "__vr.ui.close('budget')")
        pg.wait_for_function("__vr.app.data.slow || __vr.S.ready", timeout=15000)
        pg.wait_for_timeout(200)
        late = ops(pg, "landing")
        shot(pg, "startup")
        expect("The first time can take a minute" in late, late)
        ready(pg)
        expect(nodes(pg) >= 100 and not js(pg, "!!__vr.ui.panel('landing')?.visible"), nodes(pg))
        run(pg, "view.new")
        settle(pg)
        expect("Queries" in ops(pg, "landing") and "Initializing…" not in ops(pg, "landing"), ops(pg, "landing"))
        return "Initializing, the note after 3 s, Cypher blocked, budget open, then the opening graph by itself"
    check("P-130 a slow start", waits, pg)
    pg.context.close()


GROUPS = [startup, queries, queries_hand, cypher, cypher_hand, model, model_hand, model_late, model_mode, wall, wall_hand, wall_parts, wall_parts_hand, views, views_hand, export, export_hand, photo, photo_hand, desk, desk_hand, writes]


def main():
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-desk-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
           "GX_CONFIG": str(folder / "gx.local.json"), "GX_QUERIES": str(folder / "gx.queries.json"), "GX_CACHE_DIR": str(folder / "cache")}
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
