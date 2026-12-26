"""The quick wheel, with the real inputs: hold still on empty space, move towards a slice, let go."""
import math

import run_vr_desk_tests as D
from run_vr2_tests import check, close, empty_spot, expect

WHEEL = "__vr.wheel.state()"
SIDE = {"right": 0, "left": 1}


def hold(pg, side="right", ms=850, at=None):
    D.aim(pg, at or empty_spot(pg, side), side)
    pg.wait_for_timeout(250)
    D.js(pg, "s => trigger(s, 1)", side)
    pg.wait_for_timeout(ms)


def let_go(pg, side="right"):
    D.js(pg, "s => trigger(s, 0)", side)
    pg.wait_for_timeout(200)


def point(pg, dx, dy, side="right", wait=150):
    """Turns the hand so that its ray goes that many degrees to the right and up from the middle of the wheel."""
    k = 0.8 * math.pi / 180
    D.aim(pg, D.js(pg, "([x, y]) => { const g = __vr.wheel.parts()[0], v = g.position.clone().set(x, y, 0).applyQuaternion(g.quaternion); return v.add(g.position).toArray(); }", [dx * k, dy * k]), side)
    pg.wait_for_timeout(wait)


def opened(pg):
    pg.wait_for_function("__vr.wheel.state().open && __vr.wheel.state().alpha === 1")


def use(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"

    def aims():
        hold(pg, ms=430)
        D.shot(pg, f"wheel-fill-{who}") if not hand else None
        opened(pg)
        D.shot(pg, f"wheel-open-{who}")
        s = D.js(pg, WHEEL)
        expect(s["labels"] == ["Search", "Undo", "Layouts", "Filters", "Focus", "Reset view", "Data model", "Settings"] and s["at"] == -1, s)
        ups, seen = s["uploads"], []
        for k in range(8):
            a = math.radians(k * 45)
            point(pg, 9 * math.sin(a), 9 * math.cos(a))
            seen.append(D.js(pg, WHEEL)["at"])
        expect(seen == list(range(8)), seen)
        point(pg, 9, 0)
        D.shot(pg, f"wheel-lit-{who}")
        point(pg, 7, 7)
        D.shot(pg, f"wheel-off-{who}")
        expect(D.js(pg, WHEEL)["uploads"] == ups, "aiming uploads a texture")
        point(pg, 9, 0)
        let_go(pg)
        pg.wait_for_function("__vr.ui.isOpen('layout')")
        D.shot(pg, f"wheel-ran-{who}")
        D.run(pg, "panel", name="layout")
        D.settle(pg)
        return f"eight directions, eight slices, {ups} paint"
    check(f"wheel by {who}: each direction is its slice, letting go runs it", aims, pg)

    def cancel():
        ran, before = D.js(pg, "__vr.ran.length"), D.js(pg, "hash()")
        hold(pg)
        point(pg, 9, 0)
        point(pg, 0.5, 0)
        let_go(pg)
        expect(D.js(pg, "__vr.ran.length") == ran and not D.js(pg, WHEEL)["open"], ("the middle ran something", D.js(pg, "__vr.ran.slice(-4)")))
        hold(pg)
        point(pg, 7, 7)
        let_go(pg)
        expect(D.js(pg, "__vr.ran.length") == ran and D.said(pg) == "Nothing to undo", D.said(pg))
        expect(D.js(pg, "hash()") == before, "the graph changed")
        return "the middle cancels, a pale slice says why"
    check(f"wheel by {who}: cancel, and what cannot be used", cancel, pg)

    def flick():
        hold(pg, ms=0)
        pg.wait_for_function("__vr.wheel.state().open")
        point(pg, -7, 7, wait=30)
        let_go(pg)
        D.wait_open(pg, "settings")
        D.press(pg, "settings", "close")
        D.wait_open(pg, "settings", False)
        return "one quick move opened Settings"
    check(f"wheel by {who}: a flick", flick, pg)

    def both():
        s0 = D.js(pg, "__vr.view.scale")
        spot = empty_spot(pg, "left")
        D.aim(pg, spot, "left")
        hold(pg)
        opened(pg)
        D.js(pg, "trigger('left', 1)")
        pg.wait_for_timeout(200)
        expect(not D.js(pg, WHEEL)["open"], "the wheel stays")
        if hand:
            for k in range(1, 12):
                D.js(pg, "k => { dev.hands.right.position.set(0.22 + k * 0.015, 1.3, -0.3); dev.hands.left.position.set(-0.22 - k * 0.015, 1.3, -0.3); }", k)
                pg.wait_for_timeout(30)
            expect(D.js(pg, "__vr.view.scale") > s0 * 1.2, (s0, D.js(pg, "__vr.view.scale")))
        let_go(pg, "left")
        let_go(pg)
        D.T.rest_hands(pg)
        D.T.clear(pg)
        return "the other hand puts it away" + (", and both zoom" if hand else "")
    check(f"wheel by {who}: the other hand", both, pg)

    def places():
        sel = D.free_node(pg)
        D.T.tap_node(pg, sel)
        pg.wait_for_timeout(300)
        D.js(pg, "__vr.ui.closeMenu()")
        n = D.js(pg, "__vr.sel().nodes.length")
        hold(pg, "left")
        opened(pg)
        let_go(pg, "left")
        expect(D.js(pg, "__vr.sel().nodes.length") == n == 1, "the selection went")
        D.run(pg, "pref", key="wheel", value=False)
        hold(pg)
        expect(not D.js(pg, WHEEL)["open"], "it is off, and opens")
        let_go(pg)
        D.run(pg, "pref", key="wheel", value=True)
        D.run(pg, "power", name="shockwave")
        hold(pg)
        expect(not D.js(pg, WHEEL)["open"], ("it opens over a power", D.js(pg, "__vr.S.power"), D.js(pg, "__vr.powers.name"), D.js(pg, WHEEL)))
        let_go(pg)
        D.run(pg, "power")
        D.settle(pg)
        D.quiet(pg)
        return "left hand too, the selection stays; not when it is off, nor in a power"
    check(f"wheel by {who}: where it opens", places, pg)

    def model():
        D.run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy")
        D.settle(pg)
        pose = D.js(pg, "[__vr.view.yaw, __vr.view.pitch]")
        hold(pg)
        opened(pg)
        D.shot(pg, f"wheel-model-{who}")
        s = D.js(pg, WHEEL)
        expect(s["labels"] == ["Find", "Undo", "By module", "Show", "Open links", "Around you", "Graph", "Settings"], s)
        point(pg, -9, 0)
        let_go(pg)
        pg.wait_for_function("__vr.S.room === 'graph'")
        D.settle(pg)
        expect(close(pose, [0, 0], 0.3), pose)
        D.quiet(pg)
        return "the same places, the words of that room, and back"
    check(f"wheel by {who}: in the data model", model, pg)
    pg.context.close()


def check_controller(b, url):
    use(b, url, False)


def check_hand(b, url):
    use(b, url, True)


def check_theme(b, url):
    pg = D.page(b, url)

    def light():
        D.run(pg, "theme")
        D.settle(pg)
        hold(pg)
        opened(pg)
        point(pg, 0, -9)
        D.shot(pg, "wheel-light")
        D.js(pg, "key('right', 'b', 1)")
        pg.wait_for_timeout(200)
        expect(not D.js(pg, WHEEL)["open"], "B leaves it open")
        D.js(pg, "key('right', 'b', 0)")
        let_go(pg)
        D.run(pg, "theme")
        return "light, and B closes it"
    check("wheel: the light theme, and B", light, pg)
    pg.context.close()
