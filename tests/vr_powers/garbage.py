"""The garbage file: the heap, digging in it by grip, by a wave, by a drag and by the key, and a file that is pulled out."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

ST = "__vr.powers.on.state()"
IN_GRAPH = "() => { let r = __vr.ui.group, n = -1; while (r.parent) r = r.parent; r.traverse(o => { if (o.name === 'nodes') n = o.parent.children.length; }); return n; }"


def start(pg):
    D.run(pg, "power", name="garbage")
    pg.wait_for_function("__vr.S.power === 'garbage'")


def lies(pg):
    """The heap has come down."""
    pg.wait_for_function(f"{ST}.clock > 2.4", timeout=20000)


def home(pg):
    pg.wait_for_function("!__vr.S.moving && !__vr.view.to", timeout=20000)
    expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"), "not all are home")


def sweep(pg, side="right", times=3, wait=22):
    D.js(pg, """async ([s, n, w]) => { for (let k = 0; k < n; k++) for (let i = 0; i <= 14; i++) { const p = __vr.powers.on.at((i / 14 - 0.5) * 1.0 * (k % 2 ? -1 : 1), 0.10); aim(s, ...p); await new Promise(r => setTimeout(r, w)); } }""", [side, times, wait])


def aim_heap(pg, i, side="right"):
    D.js(pg, "([s, i]) => aim(s, ...nodeWorld(i))", [side, i])
    pg.wait_for_timeout(250)


def check_garbage(b, url):
    pg = D.page(b, url)
    before, meshes = D.js(pg, "hash()"), D.js(pg, IN_GRAPH)

    def digs():
        start(pg)
        pg.wait_for_timeout(700)
        pg.screenshot(path=str(D.T.SHOTS / "desk-garbage-falls.png"))
        lies(pg)
        D.shot(pg, "garbage-heap")
        s = D.js(pg, ST)
        expect(len(s["heap"]) > 10 and s["green"] and not s["found"], s)
        expect("look like trash" in D.ops(pg, "power"), D.ops(pg, "power"))
        near = D.js(pg, f"Math.min(...{ST}.heap.map(i => gap(nodeWorld(i), __vr.S.head || [0, 1.6, 0])))")
        expect(near > 0.6, ("too near", near))
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        sweep(pg, times=2)
        pg.screenshot(path=str(D.T.SHOTS / "desk-garbage-dig.png"))
        sweep(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        z = D.js(pg, ST)
        expect(z["shift"] > 0.3 and z["best"] in z["found"] and z["worm"], ("nothing was dug out", z["shift"], z["found"], z["best"]))
        expect(D.js(pg, "__vr.gestures.size") == 0, "the grip carries the graph too")
        pg.wait_for_timeout(1500)
        D.shot(pg, "garbage-worm")
        return f"{s['all']} in the heap, {len(s['green'])} green, {len(z['found'])} dug out by a grip"
    check("garbage: a heap, and a grip that digs", digs, pg)

    def pulls():
        D.T.rest_hands(pg)
        s = D.js(pg, ST)
        aim_heap(pg, s["best"])
        D.pull(pg)
        pg.wait_for_function(f"{ST}.out === {s['best']}")
        pg.wait_for_timeout(1300)
        D.shot(pg, "garbage-out")
        z = D.js(pg, ST)
        expect(z["why"] and z["to"], z)
        expect("still reaches" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.T.tap_empty(pg)
        pg.wait_for_function(f"{ST}.out === -1")
        for _ in range(2):
            D.press(pg, "power", "dig", "left")
            pg.wait_for_timeout(300)
        n = len(D.js(pg, ST)["found"])
        expect(n >= min(len(s["found"]) + 2, len(s["green"])), (n, s["found"]))
        D.press(pg, "power", "pull", "left")
        pg.wait_for_function(f"{ST}.out >= 0")
        pg.wait_for_timeout(300)
        one = D.js(pg, ST)["out"]
        D.press(pg, "power", "pull", "left")
        pg.wait_for_function(f"o => {ST}.out >= 0 && {ST}.out !== o", arg=one)
        pg.wait_for_timeout(1200)
        D.shot(pg, "garbage-second")
        D.press(pg, "power", "select", "left")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == len(s["green"]), "the glowing ones are not selected")
        home(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        expect(D.js(pg, IN_GRAPH) == meshes, ("something is left in the graph", meshes))
        D.quiet(pg)
        return f"pulled out: {z['why']}, reaches {len(z['to'])}; {n} found with the key"
    check("garbage: a file pulled out, and the keys", pulls, pg)
    pg.context.close()


def check_garbage_hands(b, url):
    pg = D.page(b, url, hand=True)

    def waves():
        start(pg)
        lies(pg)
        D.js(pg, "dev.hands.right.poseId = 'open'")
        sweep(pg, times=4, wait=16)
        s = D.js(pg, ST)
        expect(s["shift"] > 0.2 and s["found"], ("a wave does not dig", s["shift"], s["found"]))
        D.shot(pg, "garbage-hand")
        D.js(pg, "dev.hands.right.poseId = 'default'")
        pg.wait_for_timeout(700)
        aim_heap(pg, s["found"][0])
        D.pull(pg)
        pg.wait_for_function(f"{ST}.out >= 0")
        D.T.tap_empty(pg)
        pg.wait_for_function(f"{ST}.out === -1")
        one = D.js(pg, f"(() => {{ const s = {ST}; return __vr.pickable({D.T.RIGHT}).find(i => s.green.includes(i) && !s.found.includes(i)) ?? -1; }})()")
        if one >= 0:  # the hand moves while it pinches
            aim_heap(pg, one)
            D.js(pg, "async () => { trigger('right', 1); await new Promise(r => setTimeout(r, 120)); for (let i = 0; i < 10; i++) { dev.hands.right.position.x += 0.004; await new Promise(r => setTimeout(r, 15)); } trigger('right', 0); }")
            pg.wait_for_function(f"{ST}.out >= 0", timeout=5000)
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return f"{len(s['found'])} found by waving"
    check("garbage: bare hands", waves, pg)
    pg.context.close()


def check_garbage_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        lies(pg)
        to = "([x, y]) => { const p = __vr.powers.on.at(x, y), v = __vr.world(0).set(...p).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"
        a, z = D.js(pg, to, [-0.4, 0.1]), D.js(pg, to, [0.4, 0.1])
        pg.mouse.move(*a)
        pg.wait_for_timeout(100)
        pg.mouse.down()
        for k in range(1, 25):
            pg.mouse.move(a[0] + (z[0] - a[0]) * k / 24, a[1] + (z[1] - a[1]) * k / 24)
            pg.wait_for_timeout(25)
        pg.mouse.up()
        s = D.js(pg, ST)
        expect(s["shift"] > 0.1 and s["found"], ("a drag does not dig", s["shift"]))
        pg.wait_for_timeout(1200)
        p = D.js(pg, "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", s["found"][0])
        pg.mouse.move(*p)
        pg.wait_for_timeout(150)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        pg.wait_for_function(f"{ST}.out >= 0", timeout=5000)
        pg.wait_for_timeout(1200)
        D.shot(pg, "garbage-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return "a drag digs, a click pulls out"
    check("garbage: the mouse", mouse, pg)
    pg.context.close()
