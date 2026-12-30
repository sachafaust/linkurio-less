"""The attack tower: four floors, the climb that lights up, a hand that lifts it, a press on a node, and its keys."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_node

ST = "__vr.powers.on.state()"
LEFTOVERS = "() => { let r = __vr.ui.group, n = -1; while (r.parent) r = r.parent; r.traverse(o => { if (o.name === 'nodes') n = o.parent.children.length; }); return n; }"  # what hangs in the graph


def start(pg, name="tower"):
    D.run(pg, "power", name=name)
    pg.wait_for_function(f"__vr.S.power === '{name}'")


def home(pg):
    pg.wait_for_function("!__vr.S.moving && !__vr.view.to", timeout=20000)
    expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"), "not all are home")


def top(pg):
    pg.wait_for_function(f"(() => {{ const s = {ST}; return s.climb && s.at === s.climb.length - 1; }})()", timeout=20000)


def raise_hand(pg, by, hand=False, side="right"):
    D.js(pg, """async ([s, by, bare]) => { const o = bare ? dev.hands[s] : dev.controllers[s], y = o.position.y; if (bare) o.poseId = 'fist'; else o.updateButtonValue('squeeze', 1);
      await new Promise(r => setTimeout(r, 400)); for (let i = 1; i <= 30; i++) { o.position.y = y + by * i / 30; await new Promise(r => setTimeout(r, 25)); } }""", [side, by, hand])


def let_go(pg, hand=False, side="right"):
    D.js(pg, "([s, bare]) => { if (bare) dev.hands[s].poseId = 'default'; else dev.controllers[s].updateButtonValue('squeeze', 0); }", [side, hand])
    pg.wait_for_timeout(300)


def check_tower(b, url):
    pg = D.page(b, url)
    before, meshes = D.js(pg, "hash()"), D.js(pg, LEFTOVERS)

    def floors():
        start(pg)
        pg.wait_for_timeout(900)
        pg.screenshot(path=str(D.T.SHOTS / "desk-tower-rise.png"))
        top(pg)
        pg.wait_for_function("!__vr.S.moving", timeout=20000)
        D.shot(pg, "tower-top")
        s = D.js(pg, ST)
        y = D.js(pg, "f => [0, 1, 2, 3].map(k => { const l = f.map((x, i) => x === k ? nodeWorld(i)[1] : null).filter(v => v !== null); return [Math.min(...l), Math.max(...l)]; })", s["floors"])
        expect(all(y[k][1] < y[k + 1][0] + 0.02 for k in range(3)), ("floors run into each other", y))
        expect(s["floors"][s["climb"][0]] == 0 and s["floors"][s["climb"][-1]] == 3, s["climb"])
        expect("steps up to" in D.ops(pg, "power") and "on your canvas" in D.ops(pg, "power"), D.ops(pg, "power"))
        return f"{s['counts']} on the floors, {s['climbs']} climbs, the first in {len(s['climb']) - 1} steps"
    check("tower: four floors and a climb", floors, pg)

    def lifts():
        D.press(pg, "power", "next", "left")
        top(pg)
        D.T.rest_hands(pg)
        raise_hand(pg, 0.17)
        pg.wait_for_timeout(300)
        s = D.js(pg, ST)
        expect(s["held"] and s["held"]["up"] and 0.5 < s["at"] < len(s["climb"]) - 1, s)
        expect(D.js(pg, "__vr.gestures.size") == 0, "the grip carries the graph too")
        D.shot(pg, "tower-lift")
        raise_hand(pg, 0.4)
        top(pg)
        let_go(pg)
        s = D.js(pg, ST)
        expect(not s["held"] and s["at"] == len(s["climb"]) - 1, s)
        D.shot(pg, "tower-next")
        return f"a grip that goes up lifts it {len(s['climb']) - 1} steps"
    check("tower: a hand lifts the climb", lifts, pg)

    def keys():
        D.T.rest_hands(pg)
        D.press(pg, "power", "up", "left")
        D.press(pg, "power", "up", "left")
        pg.wait_for_function(f"{ST}.at === 1", timeout=8000)
        D.shot(pg, "tower-step")
        expect("Step 1 of" in D.ops(pg, "power"), D.ops(pg, "power"))
        s = D.js(pg, ST)
        i = D.js(pg, "([o, f]) => __vr.pickable(o).find(i => f[i] === 1 && __vr.S.nodes[i].category === 'AWSEC2KeyPair') ?? -1", [D.T.RIGHT, s["floors"]])
        expect(i >= 0, "the key pair cannot be pointed at")
        tap_node(pg, i)
        pg.wait_for_function(f"i => {ST}.own && {ST}.climb[0] === i", arg=i)
        top(pg)
        D.shot(pg, "tower-pressed")
        climb = D.js(pg, ST)["climb"]
        D.press(pg, "power", "select", "left")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == len(climb), "the climb is not selected")
        home(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        expect(D.js(pg, LEFTOVERS) == meshes, ("something is left in the scene", meshes, D.js(pg, LEFTOVERS)))
        start(pg)  # with a selection: the climb starts there
        pg.wait_for_function(f"{ST}.own")
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return f"step by step, from a pressed key in {len(climb) - 1} steps, and selected"
    check("tower: the keys and a press on a node", keys, pg)
    pg.context.close()


def check_tower_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        start(pg)
        top(pg)
        D.T.rest_hands(pg)
        D.js(pg, "async () => { const o = dev.hands.right; o.poseId = 'point'; await new Promise(r => setTimeout(r, 300)); for (let i = 0; i < 20; i++) { o.position.y += 0.006; await new Promise(r => setTimeout(r, 20)); } }")
        s = D.js(pg, ST)
        expect(not s["held"] and s["at"] == len(s["climb"]) - 1, ("a hand that points lifts the climb", s["at"]))
        D.T.rest_hands(pg)
        raise_hand(pg, 0.16, True)
        pg.wait_for_function(f"{ST}.held?.up", timeout=5000)
        D.shot(pg, "tower-fist")
        pg.wait_for_function("!__vr.powers.uses(1)", timeout=3000)  # held still, it may be the wrist that is turned for the way out
        raise_hand(pg, 0.3, True)
        top(pg)
        let_go(pg, True)
        D.T.rest_hands(pg)
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return "a fist that goes up lifts the climb"
    check("tower: bare hands", fist, pg)
    pg.context.close()


def check_tower_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        top(pg)
        pg.wait_for_function("!__vr.S.moving", timeout=20000)
        D.shot(pg, "tower-mouse")
        i = D.js(pg, f"(() => {{ const s = {ST}; return __vr.pickable().find(i => s.floors[i] === 1 && __vr.S.nodes[i].category === 'AWSEC2KeyPair') ?? -1; }})()")
        expect(i >= 0, "the key pair cannot be clicked")
        p = D.js(pg, "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", i)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        pg.wait_for_function(f"{ST}.own", timeout=5000)
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return "a click climbs from a node"
    check("tower: the mouse", mouse, pg)
    pg.context.close()
