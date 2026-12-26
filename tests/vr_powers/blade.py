"""The light blade: swings and drawn cuts by controller, by bare hand and by mouse, and that the graph never changes."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_key, tap_node

ST = "__vr.powers.on.state()"
# Brings the hand to one place without haste, and then to another in the time of `ms`.
SWING = """async ([side, from, to, ms, hold]) => { const go = async (a, b, ms) => { const t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); aim(side, ...a.map((v, i) => v + (b[i] - v) * k)); if (k === 1) break; await new Promise(r => setTimeout(r, 8)); } };
  const S = __vr.powers.on.state(), o = input(side).position; if (S.lit) { const n = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1], S.b[2] - S.a[2]); await go([o.x, o.y, o.z].map((v, i) => v + (S.b[i] - S.a[i]) / n * 1.6), from, 1300); } else aim(side, ...from); await new Promise(r => setTimeout(r, 350)); if (hold) { trigger(side, 1); await new Promise(r => setTimeout(r, 80)); }
  await go(from, to, ms); if (hold) { await new Promise(r => setTimeout(r, 60)); trigger(side, 0); await new Promise(r => setTimeout(r, 120)); } }"""


def start(pg):
    D.run(pg, "power", name="blade")
    pg.wait_for_function("__vr.S.power === 'blade' && __vr.powers.on.state().chosen >= 0")


def middle(pg, side="right"):
    """Two points left and right of the middle of the graph, at its depth."""
    return D.js(pg, "() => { const c = __vr.graphView, g = __vr.view, m = [g.pos.x, 1.5 + g.pos.y, g.pos.z]; return [[m[0] - 0.85, m[1] - 0.05, m[2]], [m[0] + 0.85, m[1] + 0.1, m[2]], m]; }")


def through(pg, p, side="right"):
    """Where to aim the emulated hand, so that the blade out of its fist goes through p. A fist points where the hand does, not where its ray does."""
    q = list(p)
    for _ in range(6):
        D.T.aim(pg, q, side)
        pg.wait_for_timeout(350)
        s = D.js(pg, ST)
        k = (p[2] - s["a"][2]) / (s["b"][2] - s["a"][2])
        at = [s["a"][c] + (s["b"][c] - s["a"][c]) * k for c in range(3)]
        q = [q[c] + (p[c] - at[c]) * 0.8 for c in range(2)] + [p[2]]
    return q


def check_blade(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def swings():
        start(pg)
        a, z, m = middle(pg)
        pg.wait_for_timeout(500)
        D.shot(pg, "blade-rest")
        D.js(pg, SWING, ["right", a, m, 2500, False])  # slowly: a look, not a swing
        expect(not D.js(pg, ST)["cut"], "a slow turn cuts")
        D.js(pg, "([s, a, z]) => { window.swung = (" + SWING + ")([s, a, z, 200, false]); }", ["right", a, z])
        pg.wait_for_timeout(1300 + 350 + 140)
        pg.screenshot(path=str(D.T.SHOTS / "desk-blade-swing.png"))
        D.js(pg, "swung")
        pg.wait_for_timeout(900)
        s = D.js(pg, ST)
        expect(len(s["cut"]) > 3 and s["lost"], (len(s["cut"]), len(s["lost"])))
        text = D.ops(pg, "power")
        expect(f"{len(s['cut'])} links cut" in text and "on your canvas" in text, text)
        hid = D.js(pg, "() => { const c = new Set(__vr.powers.on.state().cut); return __vr.S.G.curves.every((x, k) => !c.has(x.key) || __vr.masks().curveHidden[k]) && __vr.powers.on.state().lost.every(i => __vr.masks().dim[i]); }")
        expect(hid, "a cut link is drawn, or a lost node is not dark")
        D.shot(pg, "blade-cut")
        n = len(s["cut"])
        tap_key(pg, "left", "x")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        expect(not D.js(pg, ST)["lost"], "still lost after Mend")
        tap_key(pg, "left", "y")
        pg.wait_for_function("n => __vr.powers.on.state().cut.length === n", arg=n)
        expect(D.js(pg, "hash()") == before, "the document changed")
        return f"{n} links in one swing, {len(s['lost'])} nodes lost, X and Y take it back and forth"
    check("blade: a swing cuts, a slow turn does not", swings, pg)

    def draws():
        D.press(pg, "power", "mend")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        a, z, m = middle(pg)
        D.js(pg, SWING, ["right", [m[0], m[1] + 0.9, m[2]], [m[0], m[1] - 0.45, m[2]], 1800, True])  # slow, with the trigger held
        s = D.js(pg, ST)
        expect(s["cut"] and not s["dragging"], s)
        D.js(pg, SWING, ["right", a, [m[0] - 0.4, m[1], m[2]], 1500, True])
        t = D.js(pg, ST)
        pg.wait_for_timeout(700)
        D.press(pg, "power", "mend")
        expect(len(D.js(pg, ST)["cut"]) == len(s["cut"]) < len(t["cut"]), "Mend takes back one stroke")
        return f"{len(s['cut'])} links by a slow stroke, Mend takes the last stroke only"
    check("blade: the trigger draws a cut", draws, pg)

    def chooses():
        for _ in range(4):
            D.press(pg, "power", "mend")
        was = D.js(pg, ST)["chosen"]
        i = D.T.free_node(pg, f"i !== {was} && __vr.S.G.adj[i].length > 1")
        tap_node(pg, i)
        s = D.js(pg, ST)
        expect(s["chosen"] == i and not s["cut"], s)
        expect(not D.T.sel(pg)["nodes"], "a press selected the node")
        name = D.js(pg, "i => __vr.style(__vr.S.nodes[i]).caption", i)
        expect(name[:5] in D.ops(pg, "power"), D.ops(pg, "power"))
        return "a press on a node chooses it"
    check("blade: the chosen node", chooses, pg)

    def keeps():
        a, z, m = middle(pg)
        D.js(pg, SWING, ["right", a, z, 200, False])
        pg.wait_for_timeout(900)
        lost = D.js(pg, "__vr.powers.on.state().lost.map(i => __vr.id(i))")
        expect(lost, "nobody is lost")
        D.press(pg, "power", "pick")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(sorted(D.T.sel(pg)["nodes"]) == sorted(lost), "another selection")
        expect(not D.js(pg, "[...__vr.masks().curveHidden].some((v, k) => v && !__vr.S.G.curveHidden[k])") and D.js(pg, "hash()") == before, "something of it stayed")
        D.shot(pg, "blade-kept")
        D.quiet(pg)
        return f"the {len(lost)} lost nodes are the selection, and every link is back"
    check("blade: Select the lost ones", keeps, pg)
    pg.context.close()


def check_blade_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(400)
        D.js(pg, "dev.hands.right.poseId = 'open'")
        pg.wait_for_timeout(700)
        expect(not D.js(pg, ST)["lit"], "an open hand holds a blade")
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function("__vr.powers.on.state().lit")
        pg.wait_for_timeout(500)
        D.shot(pg, "blade-fist")
        a, z, m = middle(pg)
        z, a = through(pg, z), through(pg, a)
        while D.js(pg, ST)["cut"]:  # looking for the place moved it in jumps
            D.run(pg, "undo")
        D.js(pg, SWING, ["right", a, z, 200, False])
        pg.wait_for_timeout(700)
        n = len(D.js(pg, ST)["cut"])
        expect(n > 3, n)
        D.shot(pg, "blade-fist-cut")
        D.js(pg, "dev.hands.right.poseId = 'default'")
        D.js(pg, SWING, ["right", [m[0], m[1] + 0.9, m[2]], [m[0], m[1] - 0.4, m[2]], 1500, True])
        more = len(D.js(pg, ST)["cut"])
        expect(more > n, "a pinch draws no cut")
        D.press(pg, "power", "mend")
        expect(len(D.js(pg, ST)["cut"]) == n, "Mend")
        D.press(pg, "power", "close")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{n} links by a fist, {more - n} by a pinch"
    check("blade: bare hands", fist, pg)
    pg.context.close()


def check_blade_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        before = D.js(pg, "hash()")
        start(pg)
        pg.mouse.move(400, 300)
        pg.mouse.down()
        pg.mouse.move(1000, 480, steps=12)
        D.shot(pg, "blade-mouse")
        pg.mouse.up()
        n = len(D.js(pg, ST)["cut"])
        expect(n, "the mouse cuts nothing")
        pg.keyboard.press("Control+z")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{n} links"
    check("blade: the mouse", mouse, pg)
    pg.context.close()
