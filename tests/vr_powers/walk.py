"""The ghost walk: it plays by itself, the wrist and the line wind the time, the keys, real times, and nothing is left behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_node

ST = "__vr.powers.on.state()"
REST = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"


KIDS = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g; o.traverse(x => { if (x.name === 'nodes') g = x.parent; }); return g.children.length; })()"  # what hangs in the graph
was = {}


def start(pg, name="walk"):
    was["kids"] = D.js(pg, KIDS)
    D.run(pg, "power", name=name)
    pg.wait_for_function("n => __vr.S.power === n", arg=name)


def turn(pg, side, by, hand=False):
    """The hand turns about its own length, to the right when by is positive."""
    D.js(pg, """async ([s, by, h]) => { const c = (h ? dev.hands : dev.controllers)[s], T = await import('three'), q0 = new T.Quaternion(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w);
      for (let i = 1; i <= 24; i++) { const q = q0.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -by * i / 24)); c.quaternion.set(q.x, q.y, q.z, q.w); await new Promise(r => setTimeout(r, 18)); } }""", [side, by, hand])


def over(pg, before):
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    pg.wait_for_function(REST, timeout=8000)
    expect(D.js(pg, "hash()") == before, "the document changed")
    expect(D.js(pg, KIDS) == was["kids"], "something is left in the graph")
    D.quiet(pg)


def check_walk(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def plays():
        start(pg)
        pg.wait_for_timeout(900)
        s = D.js(pg, ST)
        expect(s["made"] and s["play"] and len(s["steps"]) >= 4 and s["prints"] > 10, s)
        expect("Made-up sample" in s["tags"] and "Made-up sample" in D.ops(pg, "power"), (s["tags"], D.ops(pg, "power")))
        a = s["ghost"]
        pg.wait_for_function(f"{ST}.stop >= 2", timeout=20000)
        D.shot(pg, "walk-middle")
        z = D.js(pg, ST)["ghost"]
        expect(sum((p - q) ** 2 for p, q in zip(a, z)) ** 0.5 > 0.2, "it stands still")
        pg.wait_for_function(f"!{ST}.play", timeout=30000)
        D.shot(pg, "walk-end")
        s = D.js(pg, ST)
        expect("unusual" in D.ops(pg, "power") and s["next"] and "Could go next" in s["tags"], (D.ops(pg, "power"), s["tags"]))
        return f"{len(s['steps'])} steps, {s['prints']} footprints"
    check("walk: it plays at once, on a sample that says so", plays, pg)

    def wrist():
        D.T.rest_hands(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        pg.wait_for_function(f"{ST}.held")
        a = D.js(pg, ST)["p"]
        turn(pg, "right", -1.6)
        z = D.js(pg, ST)["p"]
        expect(z < a - 1, (a, z))
        turn(pg, "right", 0.8)
        y = D.js(pg, ST)["p"]
        expect(y > z + 0.4, (z, y))
        D.shot(pg, "walk-wrist")
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_function(f"!{ST}.held")
        D.js(pg, "dev.controllers.right.quaternion.set(0, 0, 0, 1)")
        return f"from {a:.1f} back to {z:.1f} and on to {y:.1f}"
    check("walk: the wrist winds the time", wrist, pg)

    def keys():
        k = D.js(pg, ST)
        tap_node(pg, k["steps"][1]["to"])
        pg.wait_for_function(f"{ST}.stop === 1 && !{ST}.play")
        D.press(pg, "power", "step", "left")
        pg.wait_for_function(f"{ST}.stop === 2", timeout=8000)
        D.press(pg, "power", "other", "left")
        pg.wait_for_function(f"w => {ST}.who !== w", arg=k["who"])
        D.press(pg, "power", "play", "left")
        pg.wait_for_function(f"!{ST}.play")
        # the line of time: pressed near its end
        p = D.js(pg, ST)["bar"][2]
        D.js(pg, "p => aim('right', ...p)", p)
        pg.wait_for_timeout(200)
        D.T.pull(pg)
        expect(D.js(pg, f"{ST}.p") > len(D.js(pg, ST)["steps"]) - 1.6, D.js(pg, ST)["p"])
        D.run(pg, "close")
        over(pg, before)
        return "a press on a stop, Step, Another identity, Pause, the line"
    check("walk: the keys and the line of time", keys, pg)

    def real():
        D.js(pg, "() => __vr.app.ops.runQuery('MATCH (a)-[r:ASSUMED_ROLE]->(b) RETURN a, r, b')")
        pg.wait_for_function("__vr.S.G.curves.some(c => c.type === 'ASSUMED_ROLE')", timeout=15000)
        D.settle(pg)
        was = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_function(f"!{ST}.play", timeout=30000)
        s = D.js(pg, ST)
        D.shot(pg, "walk-real")
        text = D.ops(pg, "power")
        expect(not s["made"] and "Made-up sample" not in s["tags"] and "Made-up" not in text and "2 steps in 8 hours" in text, (s, text))
        D.run(pg, "close")
        over(pg, was)
        return text[:90]
    check("walk: real times when the canvas has them", real, pg)
    pg.context.close()


def check_walk_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_function(f"{ST}.stop >= 2", timeout=20000)
        D.js(pg, "dev.hands.right.poseId = 'point'")
        pg.wait_for_timeout(400)
        expect(not D.js(pg, ST)["held"], "a hand that points winds the time")
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function(f"{ST}.held")
        a = D.js(pg, ST)["p"]
        turn(pg, "right", -1.2, True)
        z = D.js(pg, ST)["p"]
        D.shot(pg, "walk-fist")
        expect(z < a - 0.7, (a, z))
        D.js(pg, "dev.hands.right.poseId = 'default'")
        pg.wait_for_function(f"!{ST}.held")
        D.js(pg, "dev.hands.right.quaternion.set(0, 0, 0, 1)")
        tap_node(pg, D.js(pg, ST)["steps"][0]["to"])
        pg.wait_for_function(f"{ST}.stop === 0")
        gone = D.js(pg, ST)["steps"][1]["to"]
        D.run(pg, "hide", ids=[D.T.nid(pg, gone)])  # nobody walks over a node that is hidden
        pg.wait_for_function("__vr.S.G.hidden.some(Boolean)")
        pg.wait_for_timeout(300)
        expect(not D.js(pg, "__vr.S.power") or all(e["to"] != gone for e in D.js(pg, ST)["steps"]), "it walks over a hidden node")
        D.run(pg, "undo")
        pg.wait_for_timeout(300)
        if not D.js(pg, "__vr.S.power"):
            start(pg)
        D.press(pg, "power", "close", "left")
        over(pg, before)
        return f"from {a:.1f} back to {z:.1f} by a turned fist"
    check("walk: bare hands", fist, pg)
    pg.context.close()


def check_walk_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        pg.wait_for_timeout(700)
        at = D.js(pg, f"() => {ST}.bar.map(p => {{ const v = new (__vr.world(0).constructor)(...p).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }})")
        pg.mouse.move(*at[0])
        pg.wait_for_timeout(150)
        pg.mouse.down()
        pg.mouse.move(*at[1], steps=6)
        pg.wait_for_timeout(100)
        pg.mouse.move(*at[2], steps=6)
        pg.wait_for_timeout(100)
        s = D.js(pg, ST)
        expect(s["p"] > len(s["steps"]) - 1.2 and not s["play"], s["p"])
        pg.mouse.up()
        D.shot(pg, "walk-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.quiet(pg)
        return "the line of time follows the mouse"
    check("walk: the mouse", mouse, pg)
    pg.context.close()


def check_walk_still(b, url):
    pg = D.page(b, url)

    def still():
        D.run(pg, "pref", key="reduceMotion", value=True)
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(300)
        s = D.js(pg, ST)
        expect(not s["play"] and s["stop"] == len(s["steps"]) - 1, s)
        D.press(pg, "power", "play", "left")
        pg.wait_for_timeout(300)
        expect(D.js(pg, ST)["stop"] == len(s["steps"]) - 1, "it walks")
        D.run(pg, "close")
        over(pg, before)
        return "the whole way is there at once"
    check("walk: reduced motion", still, pg)
    pg.context.close()
