"""The time dial: cloud time and the wearer's own steps, turned by wrist, by going round the ring, by stick and by a pinch."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

ON = "__vr.powers.on"
HELP = """
window.ringAt = (deg, r = 1) => { const T = __vr.powers.on.ring(), h = __vr.app.head.pos, c = T.at, n = [h.x - c[0], h.y - c[1], h.z - c[2]], l = Math.hypot(...n), z = n.map(v => v / l), k = Math.hypot(z[2], z[0]), x = [z[2] / k, 0, -z[0] / k], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], a = deg * Math.PI / 180;
  return c.map((v, i) => v + (x[i] * Math.cos(a) + y[i] * Math.sin(a)) * T.radius * r); };
window.handTo = (side, p) => input(side).position.set(...p);
window.roll = (side, deg) => { const T = __vr.powers.on.ring(), h = __vr.app.head.pos, c = T.at, n = [h.x - c[0], h.y - c[1], h.z - c[2]], l = Math.hypot(...n), a = deg * Math.PI / 360, s = Math.sin(a) / l, q = input(side).quaternion, [x, y, z, w] = [n[0] * s, n[1] * s, n[2] * s, Math.cos(a)];
  const b = [q.x, q.y, q.z, q.w]; q.set(w * b[0] + x * b[3] + y * b[2] - z * b[1], w * b[1] - x * b[2] + y * b[3] + z * b[0], w * b[2] + x * b[1] - y * b[0] + z * b[3], w * b[3] - x * b[0] - y * b[1] - z * b[2]); };
"""


def begin(pg):
    D.js(pg, "() => {" + HELP + "}")
    D.run(pg, "power", name="time")
    pg.wait_for_function("__vr.S.power === 'time'")
    pg.wait_for_timeout(700)


def back(pg):
    return D.js(pg, ON + ".back")


def round_(pg, side, a, b, n=12):
    """Moves the hand round the ring from one angle to another."""
    for i in range(1, n + 1):
        D.js(pg, "([s, d]) => handTo(s, ringAt(d))", [side, a + (b - a) * i / n])
        pg.wait_for_timeout(45)


def rest(pg):
    D.js(pg, "() => { input('right').position.set(0.22, 1.3, -0.3); input('left').position.set(-0.22, 1.3, -0.3); aim('right', 0.3, 1.0, -1); aim('left', -0.9, 0.2, -0.8); }")


def shots(pg, name):
    pg.wait_for_timeout(500)
    D.shot(pg, "power-time-" + name)


def add_steps(pg):
    """A few steps of one's own: more nodes, one moved, one removed."""
    D.js(pg, """async () => { const S = __vr.S, wide = () => S.nodes.map((n, i) => [__vr.G().badge[i], n]).filter(x => x[0] > 0 && x[0] < 40).sort((a, b) => b[0] - a[0]).map(x => x[1].id);
      for (let k = 0; k < 3; k++) { const id = wide()[k]; if (id) await __vr.run({ cmd: 'expand.default', args: { id } }); } }""")
    D.settle(pg)
    D.js(pg, "async () => { const ids = __vr.S.nodes.slice(5, 9).map(n => n.id), pos = new Map(ids.map(id => { const p = __vr.S.doc.pos.get(id); return [id, [p[0] + 0.2, p[1] + 0.25, p[2]]]; })); await __vr.ops.move(ids, pos, {}); }")
    D.settle(pg)
    D.run(pg, "remove", items={"nodes": [D.js(pg, "__vr.S.nodes[20].id"), D.js(pg, "__vr.S.nodes[21].id")], "edges": []})
    D.settle(pg)


def dial(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"

    def cloud():
        before = D.js(pg, "hash()")
        begin(pg)
        expect(D.js(pg, ON + ".cloud") and back(pg) == 0, "it does not start in cloud time")
        shots(pg, "cloud-now-" + who)
        D.js(pg, "() => { handTo('right', ringAt(20)); aim('right', 0, 1.5, -2); }")
        pg.wait_for_timeout(200)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(300)
        expect(D.js(pg, ON + ".ring().held"), "not held")
        round_(pg, "right", 20, 60)
        pg.wait_for_timeout(200)
        n = back(pg)
        expect(2 <= n <= 3, f"40 degrees to the left went {n} steps back")
        got = D.js(pg, "({ n: %s.now.n, of: %s.now.of, ghost: __vr.masks().peel.reduce((a, b) => a + b, 0), yaw: __vr.view.yaw })" % (ON, ON))
        expect(0 < got["n"] < got["of"] and got["ghost"] == got["of"] - got["n"], got)
        shots(pg, "cloud-back-" + who)
        round_(pg, "right", 60, 10)
        pg.wait_for_timeout(200)
        expect(back(pg) == 0, f"to the right again: {back(pg)}")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(250)
        expect(not D.js(pg, ON + ".ring().held") and not D.js(pg, "__vr.masks().peel"), "it is still held, or something is still faint")
        rest(pg)
        text = D.js(pg, ON + ".bar()")
        expect("First seen by Cartography" in text["sub"] and "no date" in text["sub"], text["sub"])
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and not D.js(pg, "__vr.masks().peel"), "it left something behind")
        return f"{got}, {text['sub']}"
    check(f"time dial: cloud time, round the ring by {who}", cloud, pg)

    def own():
        add_steps(pg)
        before, l = D.js(pg, "hash()"), D.js(pg, "__vr.history.list()")
        expect(l["at"] >= 3, l)
        begin(pg)
        expect(not D.js(pg, ON + ".cloud"), "it does not start with the own steps")
        shots(pg, "own-now-" + who)
        D.js(pg, "() => { handTo('right', ringAt(0, 0.5)); aim('right', 0, 1.5, -2); }")
        pg.wait_for_timeout(200)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(250)
        for _ in range(12):  # only the wrist
            D.js(pg, "roll('right', 2.7)")
            pg.wait_for_timeout(45)
        pg.wait_for_timeout(200)
        n = back(pg)
        expect(n == 2, f"32 degrees of the wrist went {n} steps back")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(900)
        b2 = D.js(pg, ON + ".bar()")
        expect("removed since" in b2["sub"], b2["sub"])
        moved = D.js(pg, "() => { const p = %s.positions(); return p ? Math.max(...Array.from(p, (v, i) => Math.abs(v - __vr.S.pos[i]))) : -1; }" % ON)
        expect(0 <= moved < 0.01, f"the moved nodes are not where they stood: {moved}")
        rest(pg)
        shots(pg, "own-back-" + who)
        D.press(pg, "power", "back")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "__vr.history.list().at") == l["at"] - 2 and D.js(pg, "hash()") != before, "it did not go back")
        D.run(pg, "redo")
        D.run(pg, "redo")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "Redo does not bring it back")
        D.quiet(pg)
        return f"{l['labels']}, {b2['text']} {b2['sub']}"
    check(f"time dial: own steps by the wrist, and back to here by {who}", own, pg)

    if not hand:
        def more():
            begin(pg)
            D.press(pg, "power", "cloud")
            pg.wait_for_function(ON + ".cloud")
            rest(pg)
            pg.wait_for_timeout(300)
            for _ in range(2):
                D.js(pg, "dev.controllers.right.updateAxes('thumbstick', -1, 0)")
                pg.wait_for_timeout(150)
                D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
                pg.wait_for_timeout(150)
            expect(back(pg) == 2, f"two pushes of the stick: {back(pg)}")
            yaw = D.js(pg, "__vr.view.yaw")
            D.js(pg, "handTo('right', ringAt(90))")
            pg.wait_for_timeout(200)
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
            pg.wait_for_timeout(200)
            round_(pg, "right", 90, 60)
            expect(back(pg) == 0 and D.js(pg, "__vr.view.yaw") == yaw and not D.js(pg, "__vr.gestures.size"), f"squeezed: {back(pg)}")
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
            rest(pg)
            D.press(pg, "power", "play")
            pg.wait_for_function(ON + ".back > 2")
            pg.wait_for_timeout(6000)
            shots(pg, "play")
            pg.wait_for_function(ON + ".back === 0 && !%s.bar().keys[2].on" % ON, timeout=40000)
            D.T.tap_key(pg, "left", "x")
            expect(back(pg) == 1, "Undo is not one step back")
            D.js(pg, "() => { aim('right', ...ringAt(0, 0.6)); }")  # with the ray, from where the hand is
            pg.wait_for_timeout(200)
            D.js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(200)
            for d in range(0, 50, 5):
                D.js(pg, "d => aim('right', ...ringAt(d, 0.9))", d)
                pg.wait_for_timeout(45)
            far = back(pg)
            D.js(pg, "trigger('right', 0)")
            expect(far >= 2, f"by ray: {far}")
            rest(pg)
            D.press(pg, "power", "close")
            D.settle(pg)
            D.quiet(pg)
            return "stick, grip, play, Undo and the ray"
        check("time dial: stick, grip, play and ray", more, pg)
    pg.context.close()


def check_time_controller(b, url):
    dial(b, url, False)


def check_time_hand(b, url):
    dial(b, url, True)


def check_time_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def drags():
        D.run(pg, "power", name="time")
        pg.wait_for_timeout(900)
        D.js(pg, "() => {" + HELP + "}")
        spot = "d => { const p = __vr.camera.position.clone().set(...ringAt(d, 0.9)).project(__vr.camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }"
        pg.mouse.move(*D.js(pg, spot, 0))
        pg.wait_for_timeout(100)
        pg.mouse.down()
        for d in range(0, 50, 5):
            pg.mouse.move(*D.js(pg, spot, d))
            pg.wait_for_timeout(40)
        n = back(pg)
        shots(pg, "flat")
        pg.mouse.up()
        expect(n >= 2, n)
        return f"{n} steps back"
    check("time dial: by mouse on the flat page", drags, pg)
    pg.context.close()
