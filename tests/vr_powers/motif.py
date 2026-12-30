"""Motif stamp: it starts with a common shape, one is traced by presses or in one stroke, a corner becomes any type, the stencil is thrown."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, aim_node, check, expect, rest_hands, tap_node
from vr_powers.rules import THINGS, gone, start

ON = "__vr.powers.on.state()"
# Three linked nodes that the right hand can reach where they stand now.
CHAIN = """async far => { const m = await import('/vr/powers.js'), G = __vr.S.G, near = m.nearOf(G), p = input('right').position, ok = new Set(__vr.pickable([p.x, p.y, p.z])), few = i => near[i].length < 30 && G.nodes[i].kind === 'node';
  for (const b of ok) if (few(b)) { const l = [...new Set(near[b].map(x => x.to))].filter(i => ok.has(i) && few(i)); for (const a of l) for (const c of l) if (a < c && G.nodes[a].category !== G.nodes[c].category) return [a, b, c]; } return null; }"""


def done(pg):
    pg.wait_for_function(f"{ON}.done", timeout=40000)


def wear(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, things = D.js(pg, "hash()"), D.js(pg, THINGS)

    def begins():
        start(pg, "motif")
        s = D.js(pg, ON)
        expect(s["auto"] and len(s["ids"]) == 3 and s["n"] > 1, s)
        pg.wait_for_timeout(700)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-motif-1-{who}.png"))
        done(pg)
        D.shot(pg, f"motif-2-{who}")
        s = D.js(pg, ON)
        expect(len(s["counts"]) == 40 and set(s["ids"]) <= set(s["lit"]), s)
        return D.said(pg)
    check(f"motif: a common shape is lit at once, by {who}", begins, pg)

    def any_type():
        n = D.js(pg, ON)["n"]
        p = D.js(pg, ON)["spots"][1]
        D.js(pg, "p => aim('right', ...p)", p)
        pg.wait_for_timeout(250)
        D.T.pull(pg)
        s = D.js(pg, ON)
        expect(s["any"] == [1] and s["n"] >= n, s)
        done(pg)
        D.shot(pg, f"motif-3-{who}")
        D.press(pg, "power", "any")
        expect(D.js(pg, ON)["any"] == [2], "the key turns the next corner")
        return f"{n} matches, {s['n']} with a corner of any type"
    check(f"motif: a corner of any type by {who}", any_type, pg)

    def traces():
        D.press(pg, "power", "new")
        expect(D.js(pg, ON)["ids"] == [], "something is still traced")
        pg.wait_for_timeout(400)
        ids = D.js(pg, CHAIN)
        expect(ids, "no chain within reach")
        tap_node(pg, ids[0])
        D.shot(pg, f"motif-4-{who}")
        tap_node(pg, ids[1])
        tap_node(pg, ids[2])
        expect(D.js(pg, ON)["ids"] == ids, (D.js(pg, ON)["ids"], ids))
        done(pg)
        one = D.js(pg, ON)["n"]
        # The same in one stroke. What the ray meets on the way may come along, if it is linked.
        D.press(pg, "power", "new")
        aim_node(pg, ids[0])
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(200)
        for i in ids[1:]:
            a, b_ = D.js(pg, "() => window.at_ || null"), D.js(pg, "i => nodeWorld(i)", i)
            old = a or D.js(pg, "i => nodeWorld(i)", ids[0])
            for k in range(1, 13):
                D.js(pg, "p => aim('right', ...p)", [old[c] + (b_[c] - old[c]) * k / 12 for c in range(3)])
                pg.wait_for_timeout(25)
            D.js(pg, "p => { window.at_ = p; }", b_)
            pg.wait_for_timeout(200)
        D.js(pg, "trigger('right', 0)")
        s = D.js(pg, ON)
        expect(len(s["ids"]) >= 3 and s["ids"][0] == ids[0] and s["n"], (s["ids"], ids))
        rest_hands(pg)
        done(pg)
        D.shot(pg, f"motif-5-{who}")
        return f"{one} matches, by presses and in one stroke"
    check(f"motif: trace a shape by {who}", traces, pg)

    def throws():
        c = D.js(pg, f"(() => {{ const s = {ON}.spots, n = s.length; return [0, 1, 2].map(k => s.reduce((a, p) => a + p[k] / n, 0)); }})()")
        rest_hands(pg)
        D.js(pg, "p => aim('right', ...p)", c)
        pg.wait_for_timeout(250)
        close = "dev.hands.right.poseId = 'fist'" if hand else "dev.controllers.right.updateButtonValue('squeeze', 1)"
        D.js(pg, f"() => {{ {close}; }}")
        pg.wait_for_function(f"{ON}.grab")
        for k in range(12):
            D.js(pg, "([x, y, z]) => { input('right').position.set(x, y, z); aim('right', 0.3, 1.8, -2); }", [RIGHT[0], RIGHT[1], RIGHT[2] - k * 0.012])
            pg.wait_for_timeout(30)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-motif-6-{who}.png"))
        D.js(pg, "() => { dev.hands.right.poseId = 'default'; }" if hand else "() => dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_function(f"{ON}.flying")
        pg.wait_for_function(f"!{ON}.flying && {ON}.done", timeout=20000)
        rest_hands(pg)
        return "taken, thrown, and lit again"
    check(f"motif: throw the stencil by {who}", throws, pg)

    def keeps():
        n = len(D.js(pg, ON)["lit"])
        D.press(pg, "power", "keep")
        gone(pg, before, things)
        expect(len(D.js(pg, "__vr.sel().nodes")) == n, n)
        D.run(pg, "select.clear")
        D.quiet(pg)
        return f"{n} nodes selected"
    check(f"motif: select all matches by {who}", keeps, pg)
    pg.context.close()


def check_motif(b, url):
    wear(b, url, False)


def check_motif_hand(b, url):
    wear(b, url, True)


def check_motif_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        D.run(pg, "power", name="motif")
        done(pg)
        D.shot(pg, "motif-flat")
        s = D.js(pg, "() => { const T = __vr.camera, s = __vr.powers.on.state().spots[0], v = __vr.world(0).set(...s).project(T); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }")
        pg.mouse.move(*s)
        pg.wait_for_timeout(200)
        pg.mouse.click(*s)
        pg.wait_for_function(f"{ON}.any.length === 1")
        D.quiet(pg)
        return "a click on a corner"
    check("motif: by mouse", mouse, pg)
    pg.context.close()
