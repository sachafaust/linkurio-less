"""Parallel worlds: the walks run at once, a link and a node of the copy are taken out, the walks run again, and the canvas stays as it is."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, pull, rest_hands, tap_empty
from vr_powers.rules import THINGS, gone, start

ON = "__vr.powers.on.state()"


def over(pg):
    pg.wait_for_function(f"{ON}.ready && {ON}.over", timeout=30000)


def tap(pg, p):
    D.js(pg, "p => aim('right', ...p)", p)
    pg.wait_for_timeout(300)


def wear(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, things = D.js(pg, "hash()"), D.js(pg, THINGS)

    def begins():
        start(pg, "worlds")
        pg.wait_for_timeout(1600)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-worlds-1-{who}.png"))
        over(pg)
        D.shot(pg, f"worlds-2-{who}")
        s = D.js(pg, ON)
        expect(s["now"] == s["then"] and s["now"] > 0 and s["hint"] is not None and not s["cuts"], s)
        return f"{s['now']:.0%} of the walks arrive"
    check(f"worlds: both run at once, by {who}", begins, pg)

    def cuts():
        s = D.js(pg, ON)
        tap(pg, s["linkAt"])
        D.shot(pg, f"worlds-3-{who}")
        pull(pg)
        t = D.js(pg, ON)
        expect(t["pending"] and [c.get("k") for c in t["cuts"]] == [s["hint"]], t["cuts"])
        tap_empty(pg)
        rest_hands(pg)
        pg.wait_for_timeout(700)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-worlds-4-{who}.png"))
        over(pg)
        t = D.js(pg, ON)
        expect(not t["pending"] and t["then"] < s["now"] and t["now"] == s["now"], (s["now"], t["then"]))
        D.shot(pg, f"worlds-5-{who}")
        return D.said(pg)
    check(f"worlds: cut a link and run by {who}", cuts, pg)

    def node():
        s = D.js(pg, ON)
        k = D.js(pg, f"(() => {{ const s = {ON}; let best = 1, most = -1; for (let k = 1; k < s.ids.length - 1; k++) {{ const n = __vr.S.G.adj[s.ids[k]].length; if (n > most) {{ most = n; best = k; }} }} return best; }})()")
        tap(pg, s["nodeAt"][k])
        pull(pg)
        t = D.js(pg, ON)
        expect({"i": s["ids"][k]} in t["cuts"], (t["cuts"], s["ids"][k]))
        D.press(pg, "power", "snap")
        over(pg)
        t = D.js(pg, ON)
        expect(s["ids"][k] in t["quiet"], t["quiet"])
        rest_hands(pg)
        D.shot(pg, f"worlds-6-{who}")
        tap(pg, s["nodeAt"][0])
        pull(pg)
        expect(len(D.js(pg, ON)["cuts"]) == 2, "the start can be taken out")
        D.press(pg, "power", "undo")
        D.press(pg, "power", "undo")
        over(pg)
        t = D.js(pg, ON)
        expect(not t["cuts"] and t["then"] == t["now"], t)
        return "a node out, then both back"
    check(f"worlds: take a node out, undo, by {who}", node, pg)

    def other():
        s = D.js(pg, ON)
        D.press(pg, "power", "target")
        over(pg)
        t = D.js(pg, ON)
        expect(t["target"] != s["target"] and t["start"] == s["start"], t)
        rest_hands(pg)
        D.press(pg, "power", "snap")
        over(pg)
        D.shot(pg, f"worlds-7-{who}")
        D.run(pg, "power")
        gone(pg, before, things)
        D.quiet(pg)
        return "another target, one cut by the key"
    check(f"worlds: next target by {who}", other, pg)

    def chosen():
        D.js(pg, "__vr.setSel({ nodes: new Set(__vr.S.nodes.slice(20, 40).map(n => n.id)), edges: new Set(), last: null })")
        D.settle(pg)
        start(pg, "worlds")
        over(pg)
        D.shot(pg, f"worlds-8-{who}")
        w = D.js(pg, f"(() => {{ const s = {ON}, x = i => __vr.world(i).x; return [Math.max(...s.ids.map(x)), Math.min(...s.nodeAt.map(p => p[0]))]; }})()")
        expect(w[0] < w[1] and not D.js(pg, "__vr.sel().nodes.length"), ("the two worlds lie over each other", w))
        D.run(pg, "power")
        pg.wait_for_function("!__vr.S.power")
        expect(len(D.js(pg, "__vr.sel().nodes")) == 20, "the selection did not come back")
        D.run(pg, "select.clear")
        D.settle(pg)
        return "the card of the selection makes room, and comes back"
    check(f"worlds: with a selection by {who}", chosen, pg)
    pg.context.close()


def check_worlds(b, url):
    wear(b, url, False)


def check_worlds_hand(b, url):
    wear(b, url, True)


def check_worlds_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        D.run(pg, "power", name="worlds")
        over(pg)
        s = D.js(pg, "() => { const v = __vr.world(0).set(...__vr.powers.on.state().linkAt).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }")
        pg.mouse.move(*s)
        pg.wait_for_timeout(300)
        D.shot(pg, "worlds-flat")
        pg.mouse.click(*s)
        pg.wait_for_function(f"{ON}.cuts.length === 1")
        D.quiet(pg)
        return "a click cuts"
    check("worlds: by mouse", mouse, pg)
    pg.context.close()
