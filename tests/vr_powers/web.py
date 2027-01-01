"""Web shooter: two threads, the route they jump onto, reeling it in with both hands or a key, and handing it to the Path panel."""
import run_vr_desk_tests as D
from run_vr2_tests import aim, aim_node, check, expect, rest_hands, tap_node

WEB = "__vr.powers.on.web"
# Two nodes that both hands can reach, with a way of three to five links that is not through a hub.
ENDS = """async () => { const { wayOf } = await import('/vr/powers/web.js'), G = __vr.S.G, L = __vr.pickable([-0.22, 1.3, -0.3]), R = __vr.pickable([0.22, 1.3, -0.3]), both = L.filter(i => R.includes(i) && G.nodes[i].kind === 'node').slice(0, 60); let best = null, most = -1;
  for (const a of both) for (const b of both) { if (a >= b) continue; const w = wayOf(G, a, b); if (!w || w.only.length) continue; const n = w.curves.length, s = (n > 5 ? 5 - n : n) + gap(nodeWorld(a), nodeWorld(b)); if (s > most) { most = s; best = [a, b, n]; } } if (nodeWorld(best[0])[0] > nodeWorld(best[1])[0]) [best[0], best[1]] = [best[1], best[0]]; return best; }"""
GLIDE = """([from, to, ms]) => new Promise(done => { const t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); ['left', 'right'].forEach((s, n) => input(s).position.set(...from[n].map((x, i) => x + (to[n][i] - x) * k))); if (k >= 1) { clearInterval(t); done(); } }, 8); })"""
OUT, IN = [[-0.2, 1.35, -0.55], [0.2, 1.35, -0.55]], [[-0.36, 1.4, -0.32], [0.36, 1.4, -0.32]]


def start(pg):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name="web")
    pg.wait_for_function("__vr.S.power === 'web'")
    pg.wait_for_timeout(300)


def snap(pg, name):
    pg.screenshot(path=str(D.T.SHOTS / f"desk-{name}.png"))


def web(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before = D.js(pg, "hash()")

    def shoot():
        start(pg)
        a, z, n = D.js(pg, ENDS)
        aim_node(pg, a, "left")
        D.js(pg, "trigger('left', 1)")
        pg.wait_for_function(f"{WEB}.shots.length === 1")
        snap(pg, f"web-0-{who}")
        pg.wait_for_timeout(300)
        D.js(pg, "trigger('left', 0)")
        pg.wait_for_timeout(700)
        snap(pg, f"web-1-{who}")
        tap_node(pg, a, "left")
        expect(D.js(pg, f"{WEB}.shots.length") == 1 and "second node" in D.said(pg), D.said(pg))
        aim_node(pg, z, "right")
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_function(f"{WEB}.shots.length === 2")
        pg.wait_for_function(f"{WEB}.phase === 'snap'")
        pg.wait_for_timeout(200)
        snap(pg, f"web-2-{who}")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{WEB}.phase === 'route'")
        pg.wait_for_timeout(900)
        D.shot(pg, f"web-3-{who}")
        way = D.js(pg, f"{WEB}.way")
        expect(way["nodes"][0] == a and way["nodes"][-1] == z and len(way["curves"]) == n, (way, n))
        ok = D.js(pg, "w => w.curves.every((k, i) => { const c = __vr.S.G.curves[k], p = [c.a, c.b]; return p.includes(w.nodes[i]) && p.includes(w.nodes[i + 1]); })", way)
        bar = D.ops(pg, "power")
        expect(ok and f"Route: {n} links" in bar, bar)
        return bar
    check(f"web: two threads find the route by {who}", shoot, pg)

    def comes():
        pg.wait_for_function(f"{WEB}.rope?.k === 1", timeout=4000)
        pg.wait_for_timeout(900)
        D.shot(pg, f"web-comes-{who}")
        D.press(pg, "power", "here")
        pg.wait_for_function(f"!{WEB}.rope")
        pg.wait_for_timeout(1500)
        expect(not D.js(pg, f"{WEB}.rope"), "it came back after it was let go")
        return "the route comes to the wearer by itself, and stays away once let go"
    check(f"web: the route comes near by {who}", comes, pg)

    def reel():
        n = D.js(pg, f"{WEB}.way.nodes.length")
        yaw = D.js(pg, "[__vr.view.yaw, __vr.view.scale]")
        D.js(pg, "p => ['left', 'right'].forEach((s, i) => { input(s).position.set(...p[i]); aim(s, p[i][0] * 6, 2.9, -2); })", OUT)
        pg.wait_for_timeout(250)
        D.js(pg, "h => ['left', 'right'].forEach(s => h ? trigger(s, 1) : dev.controllers[s].updateButtonValue('squeeze', 1))", hand)
        pg.wait_for_function(f"{WEB}.reel")
        D.js(pg, GLIDE, [OUT, IN, 700])
        pg.wait_for_function(f"{WEB}.rope?.k === 1")
        pg.wait_for_timeout(700)
        snap(pg, f"web-4-{who}")
        far = D.js(pg, f"{WEB}.way.nodes.map(i => gap(nodeWorld(i), [0, 1.6, 0]))")
        at = D.js(pg, f"{WEB}.way.nodes.map(i => nodeWorld(i))")
        expect(len(far) == n and all(0.45 <= d <= 1.1 for d in far), far)
        steps = [at[i + 1][0] - at[i][0] for i in range(n - 1)]
        expect(all(s > 0 for s in steps) and max(steps) - min(steps) < 0.03, steps)
        D.js(pg, "h => ['left', 'right'].forEach(s => h ? trigger(s, 0) : dev.controllers[s].updateButtonValue('squeeze', 0))", hand)
        pg.wait_for_timeout(500)
        rest_hands(pg)
        pg.wait_for_timeout(700)
        D.shot(pg, f"web-5-{who}")
        now = D.js(pg, f"{WEB}.way.nodes.map(i => nodeWorld(i))")
        expect(all(sum((p - q) ** 2 for p, q in zip(x, y)) < 4e-4 for x, y in zip(at, now)), "it did not stay where it was let go")
        expect(all(abs(p - q) < 0.02 for p, q in zip(yaw, D.js(pg, "[__vr.view.yaw, __vr.view.scale]"))), "the graph turned or grew too")
        expect(D.js(pg, f"{WEB}.shots.length === 2 && {WEB}.phase === 'route'"), "letting go shot a thread")
        if not hand:  # the graph turns behind it
            aim(pg, [0.2, 3, -1.5])
            pg.wait_for_timeout(200)
            D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 1, 0)")
            pg.wait_for_timeout(500)
            D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
            pg.wait_for_timeout(300)
            now = D.js(pg, f"{WEB}.way.nodes.map(i => nodeWorld(i))")
            expect(abs(D.js(pg, "__vr.view.yaw") - yaw[0]) > 0.2 and all(sum((p - q) ** 2 for p, q in zip(x, y)) < 4e-4 for x, y in zip(at, now)), "the rope went along with the graph, or the graph did not turn")
        return f"{n} nodes, {min(far):.2f} to {max(far):.2f} m away"
    check(f"web: both hands reel the route in by {who}", reel, pg)

    def key():
        D.press(pg, "power", "here")
        pg.wait_for_function(f"!{WEB}.rope")
        D.press(pg, "power", "here")
        pg.wait_for_function(f"{WEB}.rope")
        pg.wait_for_timeout(1200)
        D.shot(pg, f"web-6-{who}")
        D.press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power && __vr.S.path?.route")
        D.settle(pg)
        D.shot(pg, f"web-7-{who}")
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.run(pg, "path.end")
        return "let go, pulled here by a key, kept as path"
    check(f"web: the keys by {who}", key, pg)

    def again():
        start(pg)
        a, z, n = D.js(pg, ENDS)
        tap_node(pg, a)
        pg.wait_for_timeout(400)
        tap_node(pg, z)
        pg.wait_for_function(f"{WEB}.phase === 'route'")
        expect(len(D.js(pg, f"{WEB}.way.curves")) == n, "another route")
        D.press(pg, "power", "new")
        pg.wait_for_function(f"{WEB}.phase === 'aim' && !{WEB}.shots.length")
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and D.js(pg, "__vr.S.moving") is False, "it left something behind")
        D.quiet(pg)
        return "two in a row from one hand, new threads, close"
    check(f"web: both threads from one {who}", again, pg)
    pg.context.close()


def check_web(b, url):
    web(b, url, False)


def check_web_hand(b, url):
    web(b, url, True)


# A way of two links whose middle is no hub, between two nodes that can be pointed at.
BETWEEN = """async () => { const { wayOf } = await import('/vr/powers/web.js'), G = __vr.S.G, P = __vr.pickable([0.22, 1.3, -0.3]).filter(i => G.nodes[i].kind === 'node').slice(0, 90);
  for (const a of P) for (const b of P) { if (a >= b) continue; const w = wayOf(G, a, b); if (!w || w.only.length || w.nodes.length !== 3) continue; const m = w.nodes[1]; if (G.adj[a].some(x => x.to === b)) continue;
    G.hidden[m] = 1; const other = wayOf(G, a, b); G.hidden[m] = 0; if (!other) return { a: G.nodes[a].id, b: G.nodes[b].id, m: G.nodes[m].id, type: G.curves[w.curves[0]].type }; } return null; }"""
AT = "id => __vr.S.G.index.get(id)"


def shoot_two(pg, p):
    for i in (p["a"], p["b"]):
        tap_node(pg, D.js(pg, AT, i))
        pg.wait_for_timeout(450)


def ready(b, url, hand=False, wiz=False):
    pg = D.page(b, url, hand=hand)
    if wiz:
        pg.wait_for_function("(__vr.S.sources || []).length > 1", timeout=20000)
        D.js(pg, "void __vr.run({ cmd: 'source.switch', args: { id: 'wiz' } })")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.nodes.length > 5 && !__vr.S.busy", timeout=40000)
        pg.wait_for_function("!__vr.S.moving", timeout=20000)
        rest_hands(pg)
    D.settle(pg)
    return pg


def brought(pg, p, name, fresh, hidden):
    """The way through p.m is shown though the canvas does not show it, and nothing of it stays."""
    before = D.js(pg, "hash()")
    n0 = D.js(pg, "__vr.S.G.nodes.length")
    start(pg)
    shoot_two(pg, p)
    pg.wait_for_function(f"['route', 'none'].includes({WEB}.phase)", timeout=45000)
    w = D.js(pg, WEB)
    expect(w["phase"] == "route" and w["brought"], (w["phase"], D.ops(pg, "power")))
    expect((w["brought"]["fresh"], w["brought"]["hidden"]) == (fresh, hidden), w["brought"])
    ids = D.js(pg, f"{WEB}.way.nodes.map(i => __vr.S.G.nodes[i].id)")
    expect(ids[0] == p["a"] and ids[-1] == p["b"], ids)
    expect(D.js(pg, f"{WEB}.way.nodes.every(i => !__vr.S.G.hidden[i] && !__vr.S.G.grey[i]) && {WEB}.way.curves.every(k => !__vr.S.G.curveHidden[k])"), "part of the route is not drawn")
    pg.wait_for_function(f"{WEB}.rope?.k === 1", timeout=4000)
    pg.wait_for_timeout(1300)
    D.shot(pg, f"web-brought-{name}")
    far = D.js(pg, f"{WEB}.way.nodes.map(i => gap(nodeWorld(i), [0, 1.6, 0]))")
    expect(all(d < 1.2 for d in far), far)
    expect(D.js(pg, "hash()") == before, "the canvas changed")
    bar = D.ops(pg, "power")
    D.press(pg, "power", "close")
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    expect(D.js(pg, "hash()") == before and D.js(pg, "__vr.S.G.nodes.length") == n0, "a guest stayed")
    return bar


def check_web_brought(b, url):
    for hand in (False, True):
        who = "hand" if hand else "controller"
        pg = ready(b, url, hand)
        p = D.js(pg, BETWEEN)

        def hidden():
            D.run(pg, "hide", ids=[p["m"]])
            D.settle(pg)
            out = brought(pg, p, f"hidden-{who}", 0, 1)
            expect(D.js(pg, "id => __vr.S.G.hidden[__vr.S.G.index.get(id)]", p["m"]) == 1, "it is no longer hidden")
            D.run(pg, "undo")
            D.settle(pg)
            return out
        check(f"web: a way through a hidden node by {who}", hidden, pg)

        def data():
            D.run(pg, "remove", items={"nodes": [p["m"]], "edges": []})
            D.settle(pg)
            expect(D.js(pg, AT, p["m"]) is None, "it is still there")
            out = brought(pg, p, f"data-{who}", 1, 0)
            expect(D.js(pg, AT, p["m"]) is None, "it stayed on the canvas")
            return out
        check(f"web: a way that only the data knows by {who}", data, pg)

        def read():
            start(pg)
            shoot_two(pg, p)
            pg.wait_for_function(f"{WEB}.phase === 'route'", timeout=45000)
            pg.wait_for_timeout(2200)
            before = D.js(pg, "hash()")
            tap_node(pg, D.js(pg, "id => __vr.S.G.index.get(id)", p["m"]), "right")
            pg.wait_for_timeout(500)
            expect(D.js(pg, "[...__vr.S.sel.nodes]") == [p["m"]] and D.js(pg, "__vr.ui.panel('selection').visible") and D.js(pg, f"{WEB}.phase") == "route", "it cannot be read")
            D.shot(pg, f"web-read-{who}")
            for cmd, args in (("copy", {}), ("hide", {"ids": [p["m"]]}), ("pin", {"ids": [p["m"]]}), ("expand.default", {"id": p["m"]}), ("remove", {})):
                expect(D.run(pg, cmd, **args) is False and "Keep as path" in D.said(pg), f"{cmd}: {D.said(pg)}")
            names = D.js(pg, "import('/vr/store.js').then(m => m.exportGraph(__vr.S.G, null, __vr.app.style).nodes.map(n => n.id))")
            expect(p["m"] not in names and D.js(pg, "hash()") == before, "it is exported, or changed the canvas")
            D.js(pg, "__vr.ui.closeMenu()")
            D.run(pg, "power")
            pg.wait_for_function("!__vr.S.power")
            return "its attributes, and what does not work says why"
        check(f"web: what was brought can be read by {who}", read, pg)

        def keep():
            start(pg)
            shoot_two(pg, p)
            pg.wait_for_function(f"{WEB}.phase === 'route'", timeout=45000)
            D.press(pg, "power", "keep")
            pg.wait_for_function("!__vr.S.power && __vr.S.path?.route", timeout=20000)
            D.settle(pg)
            D.shot(pg, f"web-brought-kept-{who}")
            expect(D.js(pg, "id => __vr.S.doc.nodes.has(id) && !__vr.S.doc.nodes.get(id).guest", p["m"]), "it was not kept")
            return "kept on the canvas, open as path"
        check(f"web: what was brought can be kept by {who}", keep, pg)
        pg.context.close()


def check_web_filtered(b, url):
    pg = ready(b, url)
    p = D.js(pg, BETWEEN)

    def away():
        D.run(pg, "remove", items={"nodes": [p["m"]], "edges": []})
        D.settle(pg)
        before, n0 = D.js(pg, "hash()"), D.js(pg, "__vr.S.G.nodes.length")
        for how in ("new", "undo", "end"):
            start(pg)
            shoot_two(pg, p)
            pg.wait_for_function(f"{WEB}.phase === 'route'", timeout=45000)
            if how == "new":
                D.press(pg, "power", "new")
                pg.wait_for_function(f"{WEB}.phase === 'aim' && !{WEB}.brought")
                expect(D.js(pg, "__vr.S.G.nodes.length") == n0, "new threads left a guest")
                shoot_two(pg, p)  # and the same again
                pg.wait_for_function(f"{WEB}.phase === 'route'", timeout=45000)
            if how == "end":
                D.run(pg, "model.open")
                pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy", timeout=60000)
                D.run(pg, "model.close")
                pg.wait_for_function("__vr.S.room === 'graph'")
            elif D.js(pg, "__vr.S.power"):
                D.run(pg, "power")
            pg.wait_for_function("!__vr.S.power")
            D.settle(pg)
            expect(D.js(pg, "hash()") == before and D.js(pg, "__vr.S.G.nodes.length") == n0, f"{how}: a guest stayed")
        return "new threads, exit, and the other room: no guest stays"
    check("web: guests leave on every way out", away, pg)

    def refused():
        pg.route("**/api/cypher", lambda r: r.abort())
        start(pg)
        shoot_two(pg, p)
        pg.wait_for_function(f"{WEB}.phase === 'none'", timeout=20000)
        D.shot(pg, "web-refused")
        expect("did not answer" in D.ops(pg, "power"), D.ops(pg, "power"))
        pg.unroute("**/api/cypher")
        D.press(pg, "power", "ask")
        pg.wait_for_function(f"{WEB}.phase === 'route'", timeout=45000)
        D.run(pg, "power")
        return "says so, and tries again"
    check("web: the data does not answer", refused, pg)
    pg.context.close()


def check_schema_web_wiz(b, url):
    pg = ready(b, url, wiz=True)

    def wiz():
        p = D.js(pg, BETWEEN)
        expect(p, "no such way on the Wiz canvas")
        D.run(pg, "remove", items={"nodes": [p["m"]], "edges": []})
        D.settle(pg)
        out = brought(pg, p, "wiz", 1, 0)
        expect(not pg.errors, pg.errors[:3])
        return out
    check("web: a way that only Wiz knows", wiz, pg)
    pg.context.close()


def check_web_nothing(b, url):
    pg = D.page(b, url)

    def no_way():
        pg.route("**/api/cypher", lambda r: r.fulfill(json={"nodes": [], "edges": [], "rows": [], "columns": []}))
        ids = D.js(pg, "() => { const G = __vr.S.G, P = __vr.pickable([0.22, 1.3, -0.3]).filter(k => G.nodes[k].kind === 'node'), i = P.find(i => G.adj[i].length === 1); return [i, P.find(k => k !== i)].map(k => G.nodes[k].id); }")
        n = D.js(pg, "id => { const G = __vr.S.G; return G.nodes[G.adj[G.index.get(id)][0].to].id; }", ids[0])
        if n == ids[1]:
            ids[1] = D.js(pg, "ids => { const G = __vr.S.G; return G.nodes[__vr.pickable([0.22, 1.3, -0.3]).find(k => G.nodes[k].kind === 'node' && !ids.includes(G.nodes[k].id))].id; }", ids)
        D.run(pg, "remove", items={"nodes": [n], "edges": []})
        D.settle(pg)
        start(pg)
        shoot_two(pg, {"a": ids[0], "b": ids[1]})
        pg.wait_for_function(f"{WEB}.phase === 'none'", timeout=20000)
        pg.wait_for_timeout(1200)
        D.shot(pg, "web-none")
        bar = D.ops(pg, "power")
        expect("No way between them" in bar and "Not in your data" in bar, bar)
        return bar
    check("web: no way at all", no_way, pg)
    pg.context.close()
