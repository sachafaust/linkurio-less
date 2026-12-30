"""Fault lines: the first crack, both hands apart and together, the keys, one piece, and nothing left behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands, tap_node

ST = "(() => { const { first, ...s } = __vr.powers.on.state(); return s; })()"
KIDS = "(() => { let r = __vr.ui.group; while (r.parent) r = r.parent; let g = null; r.traverse(o => { if (o.name === 'nodes') g = o.parent; }); return [r.children.length, g.children.length]; })()"
GRIP = "([how, v]) => { for (const s of ['left', 'right']) { if (how === 'pinch') dev.hands[s].updatePinchValue(v); else if (how === 'fist') dev.hands[s].poseId = v ? 'fist' : 'default'; else dev.controllers[s].updateButtonValue('squeeze', v); } }"
WIDE = "async ([a, z]) => { for (let i = 0; i <= 40; i++) { const d = a + (z - a) * i / 40; input('left').position.set(-d / 2, 1.3, -0.4); input('right').position.set(d / 2, 1.3, -0.4); await new Promise(r => setTimeout(r, 16)); } }"


def start(pg):
    rest_hands(pg)
    D.run(pg, "power", name="faults")
    pg.wait_for_function("__vr.S.power === 'faults'")


def rests(pg):
    pg.wait_for_function("(() => { const s = __vr.powers.on.state(); return s.ready && !s.busy && !__vr.S.moving; })()", timeout=20000)
    pg.wait_for_timeout(700)


def back(pg):
    pg.wait_for_function("Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3", timeout=15000)


def faults(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, kids = D.js(pg, "hash()"), D.js(pg, KIDS)

    def opens():
        start(pg)
        pg.wait_for_function("__vr.powers.on.state().level === 1", timeout=8000)
        rests(pg)
        D.shot(pg, f"faults-1-{who}")
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        expect(len(s["pieces"]) > 1 and f"{len(s['pieces'])} pieces" in text and "canvas" in text, (s, text))
        return f"{s['sizes']}, {text[:60]}"
    check(f"faults: a first crack at once, {who}", opens, pg)

    def pulls(how):
        def go():
            a = D.js(pg, ST)
            D.js(pg, WIDE, [0.3, 0.3])
            D.js(pg, GRIP, [how, 1])
            pg.wait_for_function("__vr.powers.on.state().held", timeout=5000)
            where = D.js(pg, "[__vr.view.scale, __vr.view.yaw]")
            D.js(pg, WIDE, [0.3, 0.62])
            pg.wait_for_timeout(700)
            pg.screenshot(path=str(D.T.SHOTS / f"desk-faults-2-{how}.png"))
            z = D.js(pg, ST)
            expect(z["level"] > a["level"] and len(z["pieces"]) > len(a["pieces"]), (a, z))
            expect(D.js(pg, "[__vr.view.scale, __vr.view.yaw]") == where, "the graph is scaled too")
            D.js(pg, WIDE, [0.62, 0.08])
            pg.wait_for_timeout(200)
            D.js(pg, GRIP, [how, 0])
            pg.wait_for_function("__vr.powers.on.state().level === 0", timeout=5000)
            back(pg)
            D.shot(pg, f"faults-3-{how}")
            return f"{len(a['pieces'])} to {len(z['pieces'])} pieces, and healed"
        return go
    for how in (["pinch", "fist"] if hand else ["squeeze"]):
        check(f"faults: pull apart and push together, {how}", pulls(how), pg)

    def low():
        """Closed hands whose rays happen to end on the bar take hold too."""
        rest_hands(pg)
        a = D.js(pg, ST)["level"]
        D.js(pg, WIDE, [0.2, 0.2])
        D.js(pg, "() => { const w = __vr.buttonAt('power', 'more'); for (const s of ['left', 'right']) aim(s, w.x, w.y, w.z); }")
        pg.wait_for_timeout(200)
        D.js(pg, GRIP, ["fist", 1])
        pg.wait_for_function("__vr.powers.on.state().held", timeout=5000)
        D.js(pg, WIDE, [0.2, 0.42])
        z = D.js(pg, ST)["level"]
        D.js(pg, GRIP, ["fist", 0])
        expect(z > a, (a, z))
        rest_hands(pg)
        D.press(pg, "power", "whole", "left")
        pg.wait_for_function("__vr.powers.on.state().level === 0", timeout=5000)
        back(pg)
        return f"{a} to {z}"
    if hand:
        check("faults: fists that point at the bar", low, pg)

    def keys():
        rest_hands(pg)
        seen = []
        for k in range(D.js(pg, ST)["most"]):
            D.press(pg, "power", "more", "left")
            rests(pg)
            seen.append(len(D.js(pg, ST)["pieces"]))
            D.shot(pg, f"faults-level{k + 1}-{who}")
        expect(seen == sorted(seen) and len(set(seen)) == len(seen), seen)
        D.press(pg, "power", "less", "left")
        rests(pg)
        expect(len(D.js(pg, ST)["pieces"]) == seen[-2], seen)
        D.press(pg, "power", "whole", "left")
        rests(pg)
        back(pg)
        D.press(pg, "power", "more", "left")
        rests(pg)
        i = D.js(pg, "__vr.pickable([0.22, 1.3, -0.3])[0]")
        tap_node(pg, i)
        s = D.js(pg, ST)
        expect(s["focus"] >= 0, s)
        D.shot(pg, f"faults-one-{who}")
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == s["pieces"][s["focus"]], s)
        D.run(pg, "select.clear")
        expect(D.js(pg, "hash()") == before, "the graph changed")
        expect(D.js(pg, KIDS) == kids, "something is left in the scene")
        D.quiet(pg)
        return f"{seen} pieces, one of them kept"
    check(f"faults: the keys, {who}", keys, pg)
    pg.context.close()


def check_faults(b, url):
    faults(b, url, False)


def check_faults_hand(b, url):
    faults(b, url, True)


def check_faults_flat(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        D.run(pg, "power", name="faults")
        pg.wait_for_function("__vr.powers.on?.state().level === 1", timeout=8000)
        rests(pg)
        pg.mouse.move(720, 300)
        for _ in range(4):
            pg.mouse.wheel(0, -240)
            pg.wait_for_timeout(60)
        rests(pg)
        n = D.js(pg, ST)["level"]
        expect(n > 1, n)
        D.shot(pg, "faults-flat")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.quiet(pg)
        return f"the wheel cracks it to {n}"
    check("faults: by mouse", mouse, pg)
    pg.context.close()
