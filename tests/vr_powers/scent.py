"""Follow the scent: trails to all that shares a trace, going on from an end, back, holding a node up, and the trail as a selection."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, press, rest_hands, tap_node

ST = "__vr.powers.on.state()"
HOME = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"


def st(pg):
    return D.js(pg, ST)


def still(pg):
    pg.wait_for_function("__vr.powers.on.state().age > 1.6 && !__vr.S.moving", timeout=15000)


def scent(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"
    before = D.js(pg, "hash()")

    def begins():
        D.run(pg, "power", name="scent")
        pg.wait_for_function("__vr.S.power === 'scent'")
        still(pg)
        D.shot(pg, f"scent-0-{who}")
        s = st(pg)
        expect(len(s["ends"]) >= 2 and s["trails"] >= len(s["ends"]) and s["why"], s)
        # what the first trail says is true
        g = next(g for g in s["groups"] if g["kind"] != "near")
        ok = D.js(pg, "([v, l]) => l.every(i => JSON.stringify(__vr.S.nodes[i].props).toLowerCase().includes(v.toLowerCase()))", [g["value"], [s["src"], *g["to"]]])
        expect(ok, g)
        w = D.js(pg, "() => { const s = __vr.powers.on.state(), W = [s.src, ...s.ends].map(nodeWorld); let near = 9, face = 9; W.forEach((p, i) => { face = Math.min(face, gap(p, [0, 1.6, 0])); for (let j = 0; j < i; j++) near = Math.min(near, gap(p, W[j])); }); return { near, face }; }")
        expect(w["near"] > 0.12 and w["face"] > 0.8, w)
        return f"{len(s['ends'])} ends, {[g['label'] for g in s['groups']]}"
    check(f"scent: trails at once, {who}", begins, pg)

    def pivots():
        a = st(pg)
        i = D.js(pg, "l => __vr.pickable().find(i => l.includes(i)) ?? -1", a["ends"])
        expect(i >= 0, "no end can be pointed at")
        tap_node(pg, i)
        pg.wait_for_function("i => __vr.powers.on.state().src === i", arg=i)
        rest_hands(pg)
        still(pg)
        D.shot(pg, f"scent-1-{who}")
        s = st(pg)
        expect(s["path"] == [a["src"]] and "Step 2" in D.ops(pg, "power"), (s["path"], D.ops(pg, "power")))
        n = s["next"]
        press(pg, "power", "follow")
        pg.wait_for_function("i => __vr.powers.on.state().src === i", arg=n)
        rest_hands(pg)
        still(pg)
        D.shot(pg, f"scent-2-{who}")
        expect(len(st(pg)["path"]) == 2, st(pg)["path"])
        press(pg, "power", "back")
        press(pg, "power", "back")
        pg.wait_for_function("i => __vr.powers.on.state().src === i", arg=a["src"])
        expect(D.zone(pg, "power", "power/back") is None or D.zone(pg, "power", "power/back")["off"], "Back leads before the start")
        return "an end, the strongest trail, and two steps back"
    check(f"scent: goes on from an end, {who}", pivots, pg)

    def lifts():
        still(pg)
        o = "hands" if hand else "controllers"
        i = st(pg)["src"]
        rest_hands(pg)
        D.js(pg, "([s, i]) => aim(s, ...nodeWorld(i))", ["right", i])
        pg.wait_for_timeout(300)
        D.js(pg, "() => dev.hands.right.updatePinchValue(1)" if hand else "trigger('right', 1)")
        pg.wait_for_timeout(200)
        w = D.js(pg, "i => nodeWorld(i)", i)
        for k in range(1, 9):
            D.js(pg, "p => aim('right', ...p)", [w[0] + 0.05 * k, w[1] + 0.05 * k, w[2]])
            pg.wait_for_timeout(50)
        pg.wait_for_function("__vr.powers.on.state().lifted", timeout=4000)
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-scent-lift-{who}.png"))
        z = D.js(pg, "i => nodeWorld(i)", i)
        expect(sum((x - y) ** 2 for x, y in zip(w, z)) ** 0.5 > 0.15, (w, z, o))
        D.js(pg, "() => dev.hands.right.updatePinchValue(0)" if hand else "trigger('right', 0)")
        pg.wait_for_function("!__vr.powers.on.state().lifted", timeout=4000)
        return "the node comes along with the hand"
    check(f"scent: a node held up, {who}", lifts, pg)

    def keeps():
        rest_hands(pg)
        want = len(st(pg)["ends"]) + 1 + len(st(pg)["path"])
        press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        expect(len(D.js(pg, "__vr.sel().nodes")) == want, "another selection")
        # it starts at the selection
        i = D.js(pg, "__vr.pickable()[0]")
        D.run(pg, "select.only", nodes=[D.js(pg, "i => __vr.S.nodes[i].id", i)])
        D.run(pg, "power", name="scent")
        pg.wait_for_function("__vr.S.power === 'scent'")
        expect(st(pg)["src"] == i, "it does not start at the selection")
        D.run(pg, "power")
        D.run(pg, "select.clear")
        pg.wait_for_function(HOME, timeout=8000)
        expect(D.js(pg, "hash()") == before, "the canvas changed")
        D.quiet(pg)
        return f"{want} nodes"
    check(f"scent: the trail as a selection, {who}", keeps, pg)
    pg.context.close()


def check_scent(b, url):
    scent(b, url, False)


def check_scent_hand(b, url):
    scent(b, url, True)


def check_scent_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        D.run(pg, "power", name="scent")
        pg.wait_for_function("__vr.S.power === 'scent'")
        still(pg)
        i = D.js(pg, "() => { const l = __vr.powers.on.state().ends; return __vr.pickable().find(i => l.includes(i)); }")
        p = D.js(pg, "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", i)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("i => __vr.powers.on.state().src === i", arg=i)
        still(pg)
        D.shot(pg, "scent-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "a click on an end"
    check("scent: the mouse", mouse, pg)
    pg.context.close()
