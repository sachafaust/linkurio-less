"""Ghost links: ghosts at once, why one is there, the dial by wrist, stick and keys, the odd links, and that all goes home."""
import importlib.util
from pathlib import Path

import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands

_s = importlib.util.spec_from_file_location("gravity_help", Path(__file__).with_name("gravity.py"))
H = importlib.util.module_from_spec(_s)
_s.loader.exec_module(H)
ST = "__vr.powers.on.state()"
AWAY = "() => { const p = input('right').position; p.set(0.3, 1.4, -0.45); aim('right', 0.1, 3, -2); }"  # the hand in view, pointing at nothing


def there(pg):
    pg.wait_for_function(f"{ST}.seen > 0 && !__vr.S.moving", timeout=20000)
    pg.wait_for_timeout(700)


def asks(pg, who):
    """Points at the top of an arc and presses."""
    c = D.js(pg, f"{ST}.crowns[0]")
    D.js(pg, "c => aim('right', ...c)", c)
    pg.wait_for_timeout(300)
    D.js(pg, "trigger('right', 1)")
    pg.wait_for_timeout(100)
    D.js(pg, "trigger('right', 0)")
    pg.wait_for_function(f"{ST}.focus", timeout=5000)
    rest_hands(pg)
    there(pg)


def ghosts(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), H.things(pg, "ghosts")

    def begins():
        H.start(pg, "ghosts")
        there(pg)
        D.shot(pg, f"ghosts-0-{who}")
        s = D.js(pg, ST)
        n = len(s["ghosts"])
        expect(n >= 5 and s["odd"] and all(g["p"] >= s["level"] - 1e-6 for g in s["ghosts"]), s)
        expect(f"{n} links may be missing" in D.ops(pg, "power"), D.ops(pg, "power"))
        expect(D.js(pg, f"{ST}.ghosts.every(g => !__vr.S.G.curves.some(c => (c.a === g.a && c.b === g.b) || (c.a === g.b && c.b === g.a)))"), "a ghost where a link is")
        return f"{n} ghosts above {s['level']:.2f}"
    check(f"ghosts: something to see at once, by {who}", begins, pg)

    def explains():
        asks(pg, who)
        D.shot(pg, f"ghosts-1-{who}")
        text = D.said(pg)
        expect("neighbors" in text and " of " in text, text)
        expect("match, but no link" in D.ops(pg, "power"), D.ops(pg, "power"))
        return text
    check(f"ghosts: press one and it says why, by {who}", explains, pg)

    def dial():
        a = D.js(pg, ST)["level"]
        D.js(pg, AWAY)
        pg.wait_for_timeout(300)
        D.js(pg, "() => { if (dev.hands && __vr.S && %s) dev.hands.right.poseId = 'fist'; else dev.controllers.right.updateButtonValue('squeeze', 1); }" % ("true" if hand else "false"))
        pg.wait_for_function(f"{ST}.holder !== null", timeout=5000)
        pg.wait_for_function(f"__vr.powers.uses({ST}.holder)", timeout=3000)
        D.js(pg, H.TWIST, ["right", 0.95])
        pg.wait_for_timeout(300)
        t = D.js(pg, ST)
        D.shot(pg, f"ghosts-2-{who}")
        expect(abs(t["level"] - a) > 0.04 and t["dial"], ("the wrist does not turn it", a, t["level"]))
        D.js(pg, "() => { if (%s) dev.hands.right.poseId = 'default'; else dev.controllers.right.updateButtonValue('squeeze', 0); }" % ("true" if hand else "false"))
        pg.wait_for_function(f"{ST}.holder === null", timeout=5000)
        rest_hands(pg)
        pg.wait_for_function(f"!{ST}.dial", timeout=5000)
        return f"from {a:.2f} to {t['level']:.2f}"
    check(f"ghosts: the dial round the fist by {who}", dial, pg)

    def passing():
        """A relaxed hand looks like a fist. On its way it turns nothing."""
        a = D.js(pg, ST)["level"]
        D.js(pg, """async () => { const h = dev.hands.right, way = [[.28, .95, -.12, -1], [.3, 1.15, -.3, -.2], [.12, 1.25, -.4, .1], [.3, 1, -.2, -.8]]; h.poseId = 'fist';
          for (let k = 1; k < way.length; k++) for (let i = 0; i <= 40; i++) { const m = way[k].map((x, c) => way[k - 1][c] + (x - way[k - 1][c]) * i / 40), r = .3 * Math.sin((k + i / 40) * 2); h.position.set(m[0], m[1], m[2]); h.quaternion.set(Math.sin(m[3] / 2) * Math.cos(r), Math.sin(m[3] / 2) * Math.sin(r), Math.cos(m[3] / 2) * Math.sin(r), Math.cos(m[3] / 2) * Math.cos(r)); await new Promise(r => setTimeout(r, 14)); } h.poseId = 'default'; h.quaternion.set(0, 0, 0, 1); }""")
        expect(D.js(pg, ST)["level"] == a, "a hand on its way turned the dial")
        rest_hands(pg)
        pg.wait_for_function(f"!{ST}.dial", timeout=5000)
        return "the dial stays"
    if hand:
        check("ghosts: a loose fist on its way turns nothing", passing, pg)

    def keys():
        D.run(pg, "power")
        D.settle(pg)
        H.start(pg, "ghosts")
        there(pg)
        a = D.js(pg, ST)
        D.press(pg, "power", "more")
        D.press(pg, "power", "more")
        m = D.js(pg, ST)
        expect(len(m["ghosts"]) > len(a["ghosts"]) and m["level"] < a["level"], (a["level"], m["level"]))
        there(pg)
        D.shot(pg, f"ghosts-3-{who}")
        D.press(pg, "power", "fewer")
        expect(D.js(pg, ST)["level"] > m["level"], "Fewer does nothing")
        D.press(pg, "power", "odd")
        there(pg)
        D.shot(pg, f"ghosts-4-{who}")
        s = D.js(pg, ST)
        expect(s["mode"] == "odd" and "look" in D.ops(pg, "power") and all(t.startswith("Only") for t in s["notes"]), s)
        D.press(pg, "power", "close")
        H.gone(pg, before, count)
        D.quiet(pg)
        return f"{len(a['ghosts'])}, then {len(m['ghosts'])}, and {len(s['odd'])} odd ones"
    check(f"ghosts: the keys by {who}", keys, pg)
    pg.context.close()


def check_ghosts(b, url):
    ghosts(b, url, False)


def check_ghosts_hand(b, url):
    ghosts(b, url, True)


def check_ghosts_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        H.start(pg, "ghosts")
        there(pg)
        D.shot(pg, "ghosts-mouse-0")
        x, y = D.js(pg, "c => { const v = __vr.world(0).set(...c).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", D.js(pg, f"{ST}.crowns[0]"))
        pg.mouse.move(x, y)
        pg.wait_for_timeout(200)
        pg.mouse.click(x, y)
        pg.wait_for_function(f"{ST}.focus", timeout=5000)
        there(pg)
        D.shot(pg, "ghosts-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
        if D.js(pg, "__vr.S.power"):
            pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "clicked an arc"
    check("ghosts: the mouse", mouse, pg)
    pg.context.close()
