"""Blast doors: the first wall at once, a slam and a press for another, doors for one link and for a type, and leaving no trace."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, rest_hands, tap_node

NOW = "__vr.powers.on.state()"
MOVE = """({ side, from, to, speed }) => new Promise(done => { const o = input(side), far = gap(from, to); let at = null; o.position.set(...from);
  const t = setInterval(() => { const now = performance.now(); at ??= now; const k = Math.min(1, (now - at) / 1000 * speed / far); o.position.set(...from.map((x, i) => x + (to[i] - x) * k)); if (k >= 1) { clearInterval(t); done(); } }, 4); })"""
# What hangs in the world and in the graph. The panels are made when they are first seen, so they do not count.
LEFT_BEHIND = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g = null; o.traverse(x => { if (x.name === 'labels') g = x.parent; }); return o.children.length * 1000 + g.children.length; })()"
APART = f"(s => {{ const p = __vr.S.pos, d = s.dir, on = [[], []]; s.side.forEach((k, i) => {{ if (!__vr.S.G.hidden[i]) on[k].push(p[i * 3] * d[0] + p[i * 3 + 2] * d[2] - s.mid); }}); return Math.max(...on[0]) < 0 && Math.min(...on[1]) > 0 || Math.max(...on[1]) < 0 && Math.min(...on[0]) > 0; }})({NOW})"


def start(pg):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name="doors")
    pg.wait_for_function("__vr.S.power === 'doors'")


def doors(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), D.js(pg, LEFT_BEHIND)

    def first():
        start(pg)
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-doors-0-{who}.png"))
        pg.wait_for_function(f"{NOW}.landed")
        pg.wait_for_timeout(1500)
        D.shot(pg, f"doors-1-{who}")
        s = D.js(pg, NOW)
        text = D.ops(pg, "power")
        expect(s["wall"]["cross"] > 0 and min(s["wall"]["size"], s["wall"]["rest"]) >= 5 and f"This wall stops {s['wall']['cross']} link" in text, (s["wall"], text))
        expect(D.js(pg, APART), "a node stands on the wrong side")
        return text
    check(f"doors: the first wall drops at once, by {who}", first, pg)

    def cuts():
        s = D.js(pg, NOW)
        w = s["at"][0]
        D.js(pg, "w => aim('right', ...w)", w)
        pg.wait_for_timeout(250)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(150)
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{NOW}.doors.length === 1", timeout=8000)
        rest_hands(pg)
        expect("1 has a door" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.press(pg, "power", "type")
        pg.wait_for_function(f"{NOW}.doors.length > 1")
        pg.wait_for_timeout(300)
        D.shot(pg, f"doors-2-{who}")
        return D.ops(pg, "power")
    check(f"doors: a door for one link and for a type, by {who}", cuts, pg)

    def slams():
        was = D.js(pg, f"{NOW}.wall")
        if hand:
            D.js(pg, "() => { dev.hands.right.poseId = 'fist'; }")
        else:
            D.js(pg, "() => dev.controllers.right.updateButtonValue('squeeze', 1)")
        D.js(pg, "() => { input('right').position.set(0.2, 1.6, -0.45); aim('right', 0.2, 1.6, -2); }")
        pg.wait_for_timeout(400)
        yaw = D.js(pg, "[__vr.view.yaw, __vr.view.scale]")
        D.js(pg, MOVE, {"side": "right", "from": [0.2, 1.6, -0.45], "to": [0.2, 1.15, -0.45], "speed": 2.4})
        pg.wait_for_function("k => { const w = __vr.powers.on.state().wall; return w.by + w.key !== k; }", arg=was["by"] + was["key"], timeout=8000)
        if hand:
            D.js(pg, "() => { dev.hands.right.poseId = 'default'; }")
        else:
            D.js(pg, "() => dev.controllers.right.updateButtonValue('squeeze', 0)")
        D.js(pg, "r => input('right').position.set(...r)", RIGHT)
        rest_hands(pg)
        pg.wait_for_timeout(1800)
        D.shot(pg, f"doors-3-{who}")
        expect(D.js(pg, APART) and yaw == D.js(pg, "[__vr.view.yaw, __vr.view.scale]"), "the graph turned, or a node stands on the wrong side")
        return D.ops(pg, "power")
    check(f"doors: a slam brings another wall, by {who}", slams, pg)

    def ends():
        was = D.js(pg, f"{NOW}.wall")
        D.press(pg, "power", "other")
        pg.wait_for_function("k => { const w = __vr.powers.on.state().wall; return w.by + w.key !== k; }", arg=was["by"] + was["key"])
        pg.wait_for_timeout(1500)
        D.shot(pg, f"doors-4-{who}")
        i = D.js(pg, f"(s => __vr.pickable([0.22, 1.3, -0.3]).find(i => !s.side[i] && !/Account/.test(__vr.S.G.nodes[i].category)) ?? -1)({NOW})")
        was = D.js(pg, f"{NOW}.wall")
        if i >= 0:
            tap_node(pg, i)
            pg.wait_for_timeout(1500)
            now = D.js(pg, NOW)
            expect(now["wall"] != was or now["doors"], "a press on a node did nothing")
        D.press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        got = len(D.js(pg, "__vr.sel().nodes"))
        expect(got > 1 and D.js(pg, "hash()") == before, got)
        D.run(pg, "select.clear")
        start(pg)
        pg.wait_for_timeout(600)
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and D.js(pg, LEFT_BEHIND) == count and D.js(pg, "__vr.S.pos.every((x, i) => Math.abs(x - __vr.S.rest[i]) < 1e-3)"), "it left something behind")
        D.quiet(pg)
        return f"another wall, a press on a node, {got} selected, nothing left behind"
    check(f"doors: the keys by {who}", ends, pg)
    pg.context.close()


def check_doors(b, url):
    doors(b, url, False)


def check_doors_hand(b, url):
    doors(b, url, True)


def check_doors_flat(b, url):
    """The mouse, on a plain screen, and with less motion."""
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        before = D.js(pg, "hash()")
        D.run(pg, "pref", key="reduceMotion", value=True)
        D.run(pg, "power", name="doors")
        pg.wait_for_function("__vr.S.power === 'doors'")
        pg.wait_for_timeout(1200)
        w = D.js(pg, "__vr.powers.on.state().at[0]")
        p = D.js(pg, "w => { const v = __vr.camera.position.clone().set(...w).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", w)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("__vr.powers.on.state().doors.length === 1", timeout=8000)
        D.shot(pg, "doors-flat")
        D.run(pg, "power")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.quiet(pg)
        return "a click does it, at once"
    check("doors: by mouse, with less motion", mouse, pg)
    pg.context.close()
