"""River: water at once, a drag from node to node, two presses, the keys, and that all goes home."""
import importlib.util
from pathlib import Path

import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, rest_hands, tap_node

_s = importlib.util.spec_from_file_location("gravity_help", Path(__file__).with_name("gravity.py"))
H = importlib.util.module_from_spec(_s)
_s.loader.exec_module(H)
ST = "__vr.powers.on.state()"
# Two nodes that can be pointed at and have at least two ways between them. Not close together: a small movement is a press.
PAIR = """async o => { const m = await import('/vr/powers/river.js'), G = __vr.S.G, net = m.netOf(G), st = __vr.powers.on.state(), see = __vr.pickable(o).filter(i => net.at[i].length > 1 && G.nodes[i].category !== 'AWSAccount').slice(0, 60), dir = i => { const w = nodeWorld(i).map((x, k) => x - o[k]), l = Math.hypot(...w); return w.map(x => x / l); }, apart = (a, b) => { const p = dir(a), q = dir(b); return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.985; };
  for (const a of see) for (const b of see) if (a !== b && a !== st.s && b !== st.t && a !== st.t && b !== st.s && apart(a, b)) { const r = m.flowOf(net, a, b); if (r.value >= 2) return [a, b, r.value]; } return null; }"""


def flowing(pg):
    pg.wait_for_function(f"{ST}.fill > 1.2 && !__vr.S.moving", timeout=20000)
    pg.wait_for_timeout(300)


def river(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), H.things(pg, "river")

    def begins():
        H.start(pg, "river")
        pg.wait_for_timeout(1100)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-river-0-{who}.png"))
        flowing(pg)
        D.shot(pg, f"river-1-{who}")
        s = D.js(pg, ST)
        expect(s["value"] == s["links"] == len(s["cut"]) and s["value"] >= 2 and len(s["notes"]) == 3, s)
        expect(f"Block these {s['links']}" in D.ops(pg, "power"), D.ops(pg, "power"))
        more = D.js(pg, "async () => { const m = await import('/vr/powers/river.js'), s = __vr.powers.on.state(); return m.flowOf(m.netOf(__vr.S.G, true), s.s, s.t).value; }")
        expect(s["round"] == (more > s["value"]) and s["round"] == ("not counting ways over accounts" in D.ops(pg, "power")), (more, s, D.ops(pg, "power")))
        return f"{s['value']} at the narrowest point, {len(s['nodes'])} nodes on the way"
    check(f"river: something to see at once, by {who}", begins, pg)

    def drags():
        a, z, value = D.js(pg, PAIR, RIGHT)
        D.T.aim_node(pg, a)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(200)
        D.js(pg, "i => aim('right', ...nodeWorld(i))", z)
        pg.wait_for_function(f"{ST}.held?.over === {z}", timeout=5000)
        D.shot(pg, f"river-drag-{who}")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{ST}.s === {a} && {ST}.t === {z}", timeout=5000)
        rest_hands(pg)
        flowing(pg)
        s = D.js(pg, ST)
        expect(s["value"] == value and not s["held"], s)
        D.shot(pg, f"river-2-{who}")
        return f"{value} from one node to the other"
    check(f"river: drag from node to node by {who}", drags, pg)

    def presses():
        a, z, value = D.js(pg, PAIR, RIGHT)
        tap_node(pg, a)
        pg.wait_for_function(f"{ST}.s === {a} && {ST}.next === 'to'")
        flowing(pg)
        if not D.js(pg, "([i, o]) => __vr.pickable(o).includes(i)", [z, RIGHT]):
            z = D.js(pg, "async ([a, o]) => __vr.pickable(o).find(i => i !== a && i !== __vr.powers.on.state().t && __vr.S.G.nodes[i].category !== 'AWSAccount')", [a, RIGHT])
        tap_node(pg, z)
        pg.wait_for_function(f"{ST}.t === {z}")
        rest_hands(pg)
        flowing(pg)
        D.press(pg, "power", "swap")
        s = D.js(pg, ST)
        expect(s["s"] == z and s["t"] == a, s)
        return "one press each, and turned round"
    check(f"river: two presses and Swap by {who}", presses, pg)

    def keys():
        D.run(pg, "power")
        D.settle(pg)
        H.start(pg, "river")
        flowing(pg)
        D.press(pg, "power", "block")
        pg.wait_for_function(f"{ST}.dry > 1.1")
        D.shot(pg, f"river-3-{who}")
        expect("Nothing gets through" in D.js(pg, ST)["notes"], D.js(pg, ST))
        D.press(pg, "power", "block")
        expect(not D.js(pg, ST)["blocked"], "still blocked")
        cut = D.js(pg, ST)["cut"]
        D.press(pg, "power", "pick")
        H.gone(pg, before, count)
        expect(sorted(D.js(pg, "__vr.sel().edges")) == sorted(cut), "not the links of the cut")
        D.run(pg, "select.clear")
        D.quiet(pg)
        return f"blocked, runs again, {len(cut)} links selected"
    check(f"river: the keys by {who}", keys, pg)
    pg.context.close()


def check_river(b, url):
    river(b, url, False)


def check_river_hand(b, url):
    river(b, url, True)


def check_river_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        H.start(pg, "river")
        flowing(pg)
        a, z, _ = D.js(pg, PAIR, [0, 1.6, 0])
        at = "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"
        pg.mouse.move(*D.js(pg, at, a))
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.mouse.move(*D.js(pg, at, z), steps=12)
        pg.wait_for_timeout(300)
        pg.mouse.up()
        pg.wait_for_function(f"{ST}.s === {a} && {ST}.t === {z}", timeout=5000)
        flowing(pg)
        D.shot(pg, "river-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "dragged from node to node"
    check("river: the mouse", mouse, pg)
    pg.context.close()
