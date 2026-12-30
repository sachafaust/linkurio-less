"""The onion: shells by core number, peeling with a pull, a press and the keys, putting back, the core as a selection."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, press, rest_hands, tap_node

ST = "__vr.powers.on.state()"
HOME = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"


def st(pg):
    return D.js(pg, ST)


def start(pg):
    D.run(pg, "power", name="onion")
    pg.wait_for_function("__vr.S.power === 'onion'")
    pg.wait_for_timeout(1600)


def off(pg, n):
    pg.wait_for_function("n => { const s = __vr.powers.on.state(); return s.off === n && s.hidden; }", arg=n, timeout=15000)
    pg.wait_for_timeout(700)


def pull(pg, hand, far=0.2, name=None):
    """Closes the right hand and moves it to the side."""
    o = "hands" if hand else "controllers"
    D.js(pg, "o => { dev[o].right.position.set(0.15, 1.35, -0.35); aim('right', 0, 1.5, -3); }", o)
    pg.wait_for_timeout(250)
    D.js(pg, "() => dev.hands.right.updatePinchValue(1)" if hand else "() => dev.controllers.right.updateButtonValue('squeeze', 1)")
    pg.wait_for_timeout(250)
    for k in range(1, 9):
        D.js(pg, "([o, x]) => { dev[o].right.position.set(0.15 + x, 1.35, -0.35); }", [o, far * k / 8])
        pg.wait_for_timeout(40)
    pg.wait_for_timeout(250)
    if name:
        pg.screenshot(path=str(D.T.SHOTS / f"desk-{name}.png"))
    D.js(pg, "() => dev.hands.right.updatePinchValue(0)" if hand else "() => dev.controllers.right.updateButtonValue('squeeze', 0)")
    pg.wait_for_timeout(200)


def onion(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"
    before = D.js(pg, "hash()")

    def shells():
        start(pg)
        s = st(pg)
        D.shot(pg, f"onion-0-{who}")
        expect(len(s["layers"]) > 2 and s["off"] == 0 and sum(x["n"] for x in s["layers"]) == D.js(pg, "__vr.S.nodes.length"), s["layers"])
        far = D.js(pg, "() => { const s = __vr.powers.on.state(), p = __vr.S.pos, sum = s.layers.map(() => 0); s.at.forEach((j, i) => { sum[j] += Math.hypot(...[0, 1, 2].map(c => p[i * 3 + c] - s.mid[c])); }); return sum.map((x, j) => x / s.layers[j].n); }")
        expect(all(a > b for a, b in zip(far, far[1:])), ("the shells are not one in the other", far))
        near = D.js(pg, "Math.min(...__vr.S.nodes.map((n, i) => gap(nodeWorld(i), [0, 1.6, 0])))")
        expect(near > 0.5, f"a node {near:.2f} m from the face")
        return ", ".join(f"{x['n']} with {x['k']}" for x in s["layers"])
    check(f"onion: shells by core number, {who}", shells, pg)

    def pulls():
        pull(pg, hand, far=0.07)
        expect(st(pg)["off"] == 0, "a short pull took a layer off")
        yaw = D.js(pg, "__vr.view.yaw")
        if hand:  # the other hand rests as a loose fist
            D.js(pg, "dev.hands.left.poseId = 'fist'")
        pull(pg, hand, name=f"onion-1-{who}")
        off(pg, 1)
        expect(abs(D.js(pg, "__vr.view.yaw") - yaw) < 0.02, "the pull turned the graph too")
        if hand:
            D.js(pg, "dev.hands.left.poseId = 'default'")
        s = st(pg)
        shown = D.js(pg, "__vr.masks().hidden.reduce((a, x) => a + (x ? 0 : 1), 0)")
        expect(shown == sum(x["n"] for x in s["layers"][1:]), (shown, s["layers"]))
        expect(f"{shown} of" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.shot(pg, f"onion-2-{who}")
        rest_hands(pg)
        i = D.js(pg, "() => { const s = __vr.powers.on.state(); return __vr.pickable().find(i => s.at[i] === 1) ?? -1; }")
        expect(i >= 0, "no node of the outer shell to press")
        tap_node(pg, i)
        off(pg, 2)
        return D.ops(pg, "power")
    check(f"onion: a pull and a press take a layer off, {who}", pulls, pg)

    def core():
        press(pg, "power", "back")
        off(pg, 1)
        n = len(st(pg)["layers"])
        for k in range(1, n - 1):
            press(pg, "power", "peel")
            off(pg, k + 1)
        rest_hands(pg)
        D.shot(pg, f"onion-core-{who}")
        text = D.ops(pg, "power")
        expect("core of your canvas" in text, text)
        want = st(pg)["layers"][-1]["n"]
        press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        expect(len(D.js(pg, "__vr.sel().nodes")) == want, "another selection")
        D.run(pg, "select.clear")
        D.settle(pg)
        pg.wait_for_function(HOME, timeout=8000)
        expect(D.js(pg, "hash()") == before, "the canvas changed")
        expect(not D.js(pg, "!!__vr.masks().hidden?.some(x => x)"), "nodes stay hidden")
        D.quiet(pg)
        return text
    check(f"onion: the core, and home again, {who}", core, pg)
    pg.context.close()


def check_onion(b, url):
    onion(b, url, False)


def check_onion_hand(b, url):
    onion(b, url, True)


def check_onion_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        p = D.js(pg, "() => { const s = __vr.powers.on.state(), i = __vr.pickable().find(i => s.at[i] === 0), v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }")
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        off(pg, 1)
        D.shot(pg, "onion-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "a click on the outer layer"
    check("onion: the mouse", mouse, pg)
    pg.context.close()
