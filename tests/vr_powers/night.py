"""Night vision: dark at once, three states, the layers, a hand at the brow, who watches a node, and the dark as a selection."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, press, rest_hands, tap_node

ST = "__vr.powers.on.state()"


def st(pg):
    return D.js(pg, ST)


def brow(pg, hand):
    """A hand goes up to the brow and down again."""
    o = "hands" if hand else "controllers"
    D.js(pg, "o => dev[o].left.position.set(-0.06, 1.62, -0.15)", o)
    pg.wait_for_timeout(500)
    rest_hands(pg)
    pg.wait_for_timeout(700)


def night(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"
    before = D.js(pg, "hash()")

    def dark():
        D.run(pg, "power", name="night")
        pg.wait_for_function("__vr.S.power === 'night' && __vr.powers.on.state().k === 1")
        pg.wait_for_timeout(1500)
        s = st(pg)
        D.shot(pg, f"night-0-{who}")
        t = s["tally"]
        expect(t["lit"] and t["unknown"] and s["areas"] and str(len(s["areas"][0])) in s["tags"][0], (t, s["tags"]))
        expect(all(s["of"][i] in (0, 1) for a in s["areas"] for i in a), "a node that is watched is in a dark area")
        press(pg, "power", "layer")
        rest_hands(pg)
        pg.wait_for_timeout(1500)
        z = st(pg)
        D.shot(pg, f"night-logs-{who}")
        # what is called dark says so itself
        bad = D.js(pg, "() => { const s = __vr.powers.on.state(); return s.of.map((x, i) => [x, i]).filter(([x, i]) => x === 0 && !/false|disabled|none/i.test(JSON.stringify(__vr.S.nodes[i].props))).length; }")
        expect(z["layer"] == "logs" and z["tally"]["dark"] >= 1 and bad == 0, (z["tally"], bad))
        press(pg, "power", "layer")
        press(pg, "power", "layer")
        expect(st(pg)["layer"] == "both", st(pg)["layer"])
        return f"{t}, {s['tags']}; logs {z['tally']}"
    check(f"night: dark at once, and the layers, {who}", dark, pg)

    def lights():
        rest_hands(pg)
        brow(pg, hand)
        expect(not st(pg)["on"], "the hand at the brow does nothing")
        pg.wait_for_function("__vr.powers.on.state().k === 0")
        expect(not D.js(pg, "!!__vr.masks().dim?.some(x => x)"), "still dim with the lights on")
        brow(pg, hand)
        expect(st(pg)["on"], "the second time does nothing")
        press(pg, "power", "lights")
        expect(not st(pg)["on"], "the key does nothing")
        press(pg, "power", "lights")
        pg.wait_for_function("__vr.powers.on.state().k === 1")
        return "on and out by a hand at the brow and by the key"
    check(f"night: lights, {who}", lights, pg)

    def asks():
        out = []
        for want, word in ((3, "watched"), (1, "not known")):
            rest_hands(pg)
            i = D.js(pg, "s => __vr.pickable().find(i => __vr.powers.on.state().of[i] === s) ?? -1", want)
            expect(i >= 0, f"no node of the state {want} to press")
            tap_node(pg, i)
            pg.wait_for_function("i => __vr.powers.on.state().asked === i", arg=i)
            text = D.ops(pg, "power")
            expect(word in text and st(pg)["why"][i][:20] in text, text)
            out.append(text.split(" | Show")[0])
        rest_hands(pg)
        D.shot(pg, f"night-asked-{who}")
        return "; ".join(out)
    check(f"night: who watches this node, {who}", asks, pg)

    def selects():
        t = st(pg)["tally"]
        press(pg, "power", "select")
        pg.wait_for_function("!__vr.S.power")
        expect(len(D.js(pg, "__vr.sel().nodes")) == t["dark"] + t["unknown"], "another selection")
        D.run(pg, "select.clear")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the canvas changed")
        D.shot(pg, f"night-after-{who}")
        D.quiet(pg)
        return f"{t['dark'] + t['unknown']} nodes"
    check(f"night: the dark ones as a selection, {who}", selects, pg)
    pg.context.close()


def check_night(b, url):
    night(b, url, False)


def check_night_hand(b, url):
    night(b, url, True)


def check_night_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        D.run(pg, "power", name="night")
        pg.wait_for_function("__vr.S.power === 'night' && __vr.powers.on.state().k === 1")
        i = D.js(pg, "() => __vr.pickable().find(i => __vr.powers.on.state().of[i] === 1)")
        p = D.js(pg, "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", i)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("i => __vr.powers.on.state().asked === i", arg=i)
        pg.wait_for_timeout(1200)
        D.shot(pg, "night-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "a click on a node"
    check("night: the mouse", mouse, pg)
    pg.context.close()
