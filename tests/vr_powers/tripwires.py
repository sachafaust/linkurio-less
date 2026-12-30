"""Tripwires: routes and two wires at once, a wire stretched by both hands, by a press and by a key, and leaving no trace."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands

NOW = "__vr.powers.on.state()"
# What hangs in the world and in the graph. The panels are made when they are first seen, so they do not count.
LEFT_BEHIND = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g = null; o.traverse(x => { if (x.name === 'labels') g = x.parent; }); return o.children.length * 1000 + g.children.length; })()"
GLIDE = """([a, b, ms]) => new Promise(done => { const t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); aim('left', ...a); aim('right', ...a.map((x, i) => x + (b[i] - x) * k)); if (k >= 1) { clearInterval(t); done(); } }, 8); })"""


def start(pg):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name="tripwires")
    pg.wait_for_function("__vr.S.power === 'tripwires'")


def snap(pg, name):
    pg.screenshot(path=str(D.T.SHOTS / f"desk-{name}.png"))


def tripwires(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), D.js(pg, LEFT_BEHIND)

    def first():
        start(pg)
        pg.wait_for_timeout(1500)
        snap(pg, f"tripwires-0-{who}")
        s = D.js(pg, NOW)
        text = D.ops(pg, "power")
        n = len(s["routes"])
        expect(n > 1 and 1 <= len(s["wires"]) <= 2 and (f"{s['heard']} of {n} routes ring" in text or f"all {n}" in text), (s, text))
        pg.wait_for_function(f"{NOW}.done.every(x => x) && {NOW}.wires.some(w => w.rang)", timeout=20000)
        pg.wait_for_timeout(300)
        snap(pg, f"tripwires-1-{who}")
        return text
    check(f"tripwires: two wires and the runs at once, by {who}", first, pg)

    def stretches():
        D.press(pg, "power", "clear")
        pg.wait_for_function(f"!{NOW}.wires.length && {NOW}.heard === 0")
        a, z = D.js(pg, f"{NOW}.corner")
        turn = D.js(pg, "[__vr.view.yaw, __vr.view.scale]")
        D.js(pg, "([a, b]) => { aim('left', ...a); aim('right', a[0] + 0.02, a[1], a[2]); }", [a, z])
        pg.wait_for_timeout(300)
        D.js(pg, "() => { trigger('left', 1); trigger('right', 1); }")
        pg.wait_for_function(f"{NOW}.pull", timeout=8000)
        D.js(pg, GLIDE, [a, z, 700])
        pg.wait_for_timeout(150)
        snap(pg, f"tripwires-2-{who}")
        D.js(pg, "() => { trigger('left', 0); trigger('right', 0); }")
        pg.wait_for_function(f"{NOW}.wires.length === 1 && !{NOW}.pull", timeout=8000)
        rest_hands(pg)
        pg.wait_for_timeout(300)
        s = D.js(pg, NOW)
        expect(s["heard"] > 0 and turn == D.js(pg, "[__vr.view.yaw, __vr.view.scale]"), (s["heard"], turn))
        pg.wait_for_timeout(1500)
        D.shot(pg, f"tripwires-3-{who}")
        return D.ops(pg, "power")
    check(f"tripwires: both hands stretch a wire, by {who}", stretches, pg)

    def presses():
        D.press(pg, "power", "clear")
        k, w = D.js(pg, f"{NOW}.segs.sort((a, b) => b[1][1] - a[1][1])[0]")  # the highest one, clear of the panels
        D.js(pg, "w => aim('right', ...w)", w)
        pg.wait_for_timeout(250)
        D.T.pull(pg)
        pg.wait_for_function(f"{NOW}.wires.length === 1", timeout=8000)
        n = D.js(pg, f"{NOW}.heard")
        expect(n > 0, n)
        D.js(pg, "w => aim('right', ...w)", w)
        pg.wait_for_timeout(250)
        D.T.pull(pg)
        pg.wait_for_function(f"!{NOW}.wires.length", timeout=8000)
        rest_hands(pg)
        for _ in range(12):
            if D.js(pg, f"{NOW}.gap") < 0:
                break
            was = D.js(pg, f"{NOW}.heard")
            D.press(pg, "power", "suggest")
            pg.wait_for_function(f"{NOW}.heard > {was}")
        pg.wait_for_timeout(1200)
        D.shot(pg, f"tripwires-4-{who}")
        expect("routes that are shown ring" in D.ops(pg, "power") and "has more" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.press(pg, "power", "again")
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and D.js(pg, LEFT_BEHIND) == count and D.js(pg, "__vr.S.pos.every((x, i) => Math.abs(x - __vr.S.rest[i]) < 1e-3)"), "it left something behind")
        D.quiet(pg)
        return "a wire on a link and off again, suggested until every route rings, nothing left behind"
    check(f"tripwires: presses and keys by {who}", presses, pg)
    pg.context.close()


def check_tripwires(b, url):
    tripwires(b, url, False)


def check_tripwires_hand(b, url):
    tripwires(b, url, True)


def check_tripwires_flat(b, url):
    """The mouse, on a plain screen, and with less motion."""
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        before = D.js(pg, "hash()")
        D.run(pg, "pref", key="reduceMotion", value=True)
        D.run(pg, "power", name="tripwires")
        pg.wait_for_function("__vr.S.power === 'tripwires'")
        pg.wait_for_timeout(1200)
        w = D.js(pg, "__vr.powers.on.state().segs.sort((a, b) => b[1][1] - a[1][1])[0][1]")
        p = D.js(pg, "w => { const v = __vr.camera.position.clone().set(...w).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", w)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("__vr.powers.on.state().wires.length !== 2", timeout=8000)
        D.shot(pg, "tripwires-flat")
        D.run(pg, "power")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.quiet(pg)
        return "a click does it, at once"
    check("tripwires: by mouse, with less motion", mouse, pg)
    pg.context.close()
