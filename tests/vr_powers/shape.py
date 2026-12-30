"""Shape shift: by itself to the likeness, the hand that slides, lookalikes of a node, the loners, and nothing left behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands, tap_node

ST = "__vr.powers.on.state()"
KIDS = "(() => { let r = __vr.ui.group; while (r.parent) r = r.parent; let g = null; r.traverse(o => { if (o.name === 'nodes') g = o.parent; }); return [r.children.length, g.children.length]; })()"
LIFT = "async ([a, z]) => { const p = input('right').position; for (let i = 0; i <= 40; i++) { p.set(0.16, a + (z - a) * i / 40, -0.5); await new Promise(r => setTimeout(r, 16)); } }"


def start(pg):
    rest_hands(pg)
    D.run(pg, "power", name="shape")
    pg.wait_for_function("__vr.S.power === 'shape'")


def at(pg, t):
    pg.wait_for_function(f"(() => {{ const s = __vr.powers.on.state(); return s.ready && !s.sliding && Math.abs(s.t - {t}) < 0.02 && !__vr.S.moving; }})()", timeout=20000)
    pg.wait_for_timeout(200)


def back(pg):
    pg.wait_for_function("Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3", timeout=15000)


def shape(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, kids = D.js(pg, "hash()"), D.js(pg, KIDS)

    def opens():
        start(pg)
        pg.wait_for_function("__vr.powers.on.state().t > 0.45", timeout=15000)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-shape-1-{who}.png"))
        at(pg, 1)
        D.shot(pg, f"shape-2-{who}")
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        expect(s["lone"] and (s["hot"] >= 0 or "nothing else" in text) and "canvas" in text and any("nothing else" in x for x in s["signs"]), (s, text))
        return f"{len(s['groups'])} groups, {len(s['lone'])} loners, {s['signs']}"
    check(f"shape: goes to the likeness by itself, {who}", opens, pg)

    def slides():
        D.js(pg, LIFT, [1.3, 1.3])
        if hand:
            D.js(pg, "dev.hands.right.quaternion.set(0, 0, 1, 0)")
        else:
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        pg.wait_for_timeout(400)
        D.js(pg, LIFT, [1.3, 1.14])
        s = D.js(pg, ST)
        expect(s["held"] and 0.35 < s["t"] < 0.7, s)
        D.shot(pg, f"shape-3-{who}")
        D.js(pg, LIFT, [1.14, 0.95])
        expect(D.js(pg, ST)["t"] == 0, D.js(pg, ST))
        back(pg)
        D.js(pg, LIFT, [0.95, 1.3])
        expect(D.js(pg, ST)["t"] == 1, D.js(pg, ST))
        if hand:
            D.js(pg, "dev.hands.right.quaternion.set(0, 0, 0, 1)")
        else:
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_function("!__vr.powers.on.state().held")
        at(pg, 1)
        return f"{s['t']:.2f} on the way, 0 and 1 at the ends"
    check(f"shape: the hand slides, {who}", slides, pg)

    def alike():
        rest_hands(pg)
        i = D.js(pg, "(() => { const s = __vr.powers.on.state(), big = __vr.pickable([0.22, 1.3, -0.3]).filter(i => !s.lone.includes(i)); return big[0]; })()")
        D.T.aim_node(pg, i)
        pg.wait_for_function("i => __vr.powers.on.state().hot === i", arg=i)
        pg.wait_for_timeout(400)
        D.shot(pg, f"shape-4-{who}")
        tap_node(pg, i)
        s = D.js(pg, ST)
        expect(s["asked"] == i and len(s["near"]) == 3, s)
        text = D.ops(pg, "power")
        expect("%" in text and "% like " in text, text)
        D.press(pg, "power", "lone", "left")
        pg.wait_for_timeout(300)
        z = D.js(pg, ST)
        expect(z["asked"] == z["lone"][0], z)
        rest_hands(pg)
        D.shot(pg, f"shape-5-{who}")
        D.press(pg, "power", "side", "left")
        at(pg, 0)
        back(pg)
        D.shot(pg, f"shape-6-{who}")
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == 1 + len(z["near"]), z)
        D.run(pg, "select.clear")
        expect(D.js(pg, "hash()") == before, "the graph changed")
        expect(D.js(pg, KIDS) == kids, "something is left in the scene")
        D.quiet(pg)
        return text[:90]
    check(f"shape: lookalikes, a loner, by links again, keep, {who}", alike, pg)
    pg.context.close()


def check_shape(b, url):
    shape(b, url, False)


def check_shape_hand(b, url):
    shape(b, url, True)


def check_shape_flat(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        D.run(pg, "power", name="shape")
        pg.wait_for_function("__vr.powers.on?.state().ready")
        at(pg, 1)
        D.shot(pg, "shape-flat")
        pg.mouse.move(720, 60)
        for _ in range(5):
            pg.mouse.wheel(0, 240)
            pg.wait_for_timeout(40)
        at(pg, 0)
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.quiet(pg)
        return "the wheel slides it back"
    check("shape: by mouse", mouse, pg)
    pg.context.close()
