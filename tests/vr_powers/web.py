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


def check_web_nothing(b, url):
    pg = D.page(b, url)

    def no_way():
        ids = D.js(pg, "() => { const i = __vr.pickable([0.22, 1.3, -0.3]).find(i => __vr.S.G.adj[i].length === 1 && __vr.S.G.nodes[i].kind === 'node'), k = __vr.S.G.adj[i][0].to; return { leaf: i, type: __vr.S.G.curves.find(c => c.a === i || c.b === i).type }; }")
        D.js(pg, "t => { window.__types = t; }", ids["type"])
        start(pg)
        D.js(pg, "i => { const G = __vr.S.G; G.curves.forEach((c, k) => { if (c.a === i || c.b === i) G.curveHidden[k] = 1; }); }", ids["leaf"])  # as if the type of its only link were switched off
        tap_node(pg, ids["leaf"])
        pg.wait_for_timeout(400)
        other = D.js(pg, "i => __vr.pickable([0.22, 1.3, -0.3]).find(k => k !== i && __vr.S.G.nodes[k].kind === 'node')", ids["leaf"])
        tap_node(pg, other)
        pg.wait_for_function(f"{WEB}.phase === 'none'")
        D.shot(pg, "web-none")
        expect("No way on your canvas" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.press(pg, "power", "ask")
        pg.wait_for_function("!__vr.S.power && __vr.ui.panel('path').visible")
        D.settle(pg)
        D.shot(pg, "web-asked")
        return "says so, and hands over to the Path panel"
    check("web: no way on the canvas", no_way, pg)
    pg.context.close()
