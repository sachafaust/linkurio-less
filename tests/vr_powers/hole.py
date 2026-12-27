"""The black hole: calling a kind by grip, by fist and by a press, letting go, keeping them, and Undo."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, tap_key, tap_node

ST = "__vr.powers.on.state()"
GRIP = "([s, v]) => dev.controllers[s].updateButtonValue('squeeze', v)"


def start(pg):
    D.run(pg, "power", name="hole")
    pg.wait_for_function("__vr.S.power === 'hole'")


def one(pg, kind, side="right"):
    i = D.js(pg, "([o, k]) => __vr.pickable(o).find(i => __vr.S.nodes[i].category === k) ?? -1", [RIGHT, kind])
    expect(i >= 0, f"no {kind} to point at")
    return i


def home(pg):
    pg.wait_for_function("!__vr.powers.on.state().busy && !__vr.view.to", timeout=20000)
    pg.wait_for_function("!__vr.S.moving", timeout=3000)  # nodes that land far below the graph need a little longer than the others
    expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"), "not all are home")


def round_it(pg, kind):
    """Those of the kind stand round the hole, apart from each other and away from the face. Gives their number."""
    pg.wait_for_function("__vr.powers.on.state().there && __vr.powers.on.state().size > 0.95", timeout=20000)
    pg.wait_for_timeout(300)
    s = D.js(pg, """k => { const s = __vr.powers.on.state(), T = s.on.map(nodeWorld), want = __vr.S.nodes.filter(n => n.category === k).length; let near = 9, far = 0, face = 9;
      T.forEach((p, i) => { far = Math.max(far, gap(p, s.at)); face = Math.min(face, gap(p, __vr.S.head || [0, 1.6, 0])); for (let j = 0; j < i; j++) near = Math.min(near, gap(p, T[j]) / (__vr.radius(s.on[i]) + __vr.radius(s.on[j]))); }); return { kind: s.kind, n: T.length, want, near, far, wide: s.wide, face }; }""", kind)
    expect(s["kind"] == kind and s["n"] == s["want"], s)
    expect(s["near"] > 0.95 and s["far"] < s["wide"] + 0.05 and s["face"] > 0.3, s)
    return s["n"]


def check_hole(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def grips():
        start(pg)
        D.T.aim_node(pg, one(pg, "AWSDNSRecord"))
        D.shot(pg, "hole-start")
        D.js(pg, GRIP, ["right", 1])
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(D.T.SHOTS / "desk-hole-in.png"))
        n = round_it(pg, "AWSDNSRecord")
        D.js(pg, "dev.controllers.right.position.set(0.2, 1.35, -0.45)")
        pg.wait_for_timeout(900)
        expect(D.js(pg, "__vr.gestures.size") == 0, "the grip carries the graph too")
        D.shot(pg, "hole-orbit")
        expect(f"{n} AWSDNSRecord" in D.ops(pg, "power"), D.ops(pg, "power"))
        # the other hand points at one of them, and a press selects it
        k = D.js(pg, "async o => { const T = await import('three'), f = new T.Vector3(...o); return __vr.powers.on.state().on.find(i => { const w = __vr.world(i); return __vr.target(new T.Ray(f, w.sub(f).normalize())).node === i; }) ?? -1; }", D.T.LEFT)
        expect(k >= 0, "none of them can be pointed at")
        for _ in range(8):  # they go round, so the ray follows
            D.js(pg, "i => aim('left', ...nodeWorld(i))", k)
            pg.wait_for_timeout(40)
        D.js(pg, "trigger('left', 1)")
        pg.wait_for_timeout(100)
        D.js(pg, "trigger('left', 0)")
        pg.wait_for_function("__vr.sel().nodes.length === 1")
        expect(D.js(pg, "__vr.S.nodes[__vr.index(__vr.sel().nodes[0])].category") == "AWSDNSRecord", "another node")
        D.shot(pg, "hole-named")
        a = D.js(pg, "__vr.powers.on.state().spin")
        D.js(pg, "async () => { const c = dev.controllers.right, q0 = c.quaternion.clone ? c.quaternion.clone() : null, T = await import('three'), b = new T.Quaternion(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w); for (let i = 1; i <= 20; i++) { const q = b.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), i * 0.05)); c.quaternion.set(q.x, q.y, q.z, q.w); await new Promise(r => setTimeout(r, 16)); } }")
        z = D.js(pg, "__vr.powers.on.state().spin")
        expect(abs(z - a) > 0.8, ("the wrist does not spin them", a, z))
        D.js(pg, GRIP, ["right", 0])
        home(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        return f"{n} come, go round apart from each other, spin from {a:.2f} to {z:.2f} with the wrist, and fly home"
    check("hole: the grip calls a kind and lets it go", grips, pg)

    def throws():
        D.T.rest_hands(pg)
        D.T.aim_node(pg, one(pg, "AWSDNSRecord"))
        D.js(pg, GRIP, ["right", 1])
        n = round_it(pg, "AWSDNSRecord")
        D.js(pg, "async g => { const p = dev.controllers.right.position, y = p.y, t0 = performance.now(); for (;;) { const t = (performance.now() - t0) / 1000; if (t > 0.2) break; p.y = y - 2.4 * t; await new Promise(r => setTimeout(r, 6)); } dev.controllers.right.updateButtonValue('squeeze', 0); }")
        pg.wait_for_timeout(300)
        home(pg)
        D.T.rest_hands(pg)
        pg.wait_for_timeout(900)
        D.shot(pg, "hole-thrown")
        s = D.js(pg, "() => { const ids = __vr.S.nodes.map((n, i) => i).filter(i => __vr.S.nodes[i].category === 'AWSDNSRecord'), W = ids.map(nodeWorld), rest = __vr.S.nodes.map((n, i) => i).filter(i => !ids.includes(i)).map(i => nodeWorld(i)[1]); return { top: Math.max(...W.map(p => p[1])), low: Math.min(...rest), wide: Math.max(...W.map(p => p[0])) - Math.min(...W.map(p => p[0])) }; }")
        expect(s["top"] < s["low"] and s["wide"] < 1.5, s)
        expect(D.js(pg, "hash()") != before, "nothing was kept")
        tap_key(pg, "left", "x")
        pg.wait_for_function("h => hash() === h", arg=before)
        expect(D.js(pg, "__vr.S.power") == "hole", "Undo ended the power")
        home(pg)
        return f"{n} land below the graph as one move, and Undo takes it back"
    check("hole: thrown down they stay as a group", throws, pg)

    def presses():
        D.T.rest_hands(pg)
        i = one(pg, "AWSEC2SecurityGroup")
        tap_node(pg, i)
        n = round_it(pg, "AWSEC2SecurityGroup")
        D.press(pg, "power", "next", "left")
        pg.wait_for_timeout(300)
        kind = D.js(pg, ST)["kind"]
        m = round_it(pg, kind)
        D.shot(pg, "hole-next")
        expect(kind != "AWSEC2SecurityGroup" and m <= n, (kind, m, n))
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("h => hash() !== h", arg=before)
        home(pg)
        D.shot(pg, "hole-kept")
        D.run(pg, "undo")
        pg.wait_for_function("h => hash() === h", arg=before)
        home(pg)
        tap_node(pg, one(pg, "AWSEC2SecurityGroup"))
        round_it(pg, "AWSEC2SecurityGroup")
        D.press(pg, "power", "home", "left")
        home(pg)
        D.press(pg, "power", "close")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"a press calls {n}, Next kind brings {m} {kind}, Keep and Undo"
    check("hole: without a grip, by a press and the keys", presses, pg)
    pg.context.close()


def check_hole_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        D.js(pg, "dev.hands.right.poseId = 'open'")
        D.T.aim_node(pg, one(pg, "AWSDNSRecord"))
        pg.wait_for_timeout(300)
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function("__vr.powers.on.state().held")
        n = round_it(pg, "AWSDNSRecord")
        D.shot(pg, "hole-fist")
        D.js(pg, "dev.hands.right.poseId = 'open'")
        pg.wait_for_function("!__vr.powers.on.state().held")
        home(pg)
        D.js(pg, "dev.hands.right.poseId = 'default'")
        tap_node(pg, one(pg, "AWSEC2SecurityGroup"))
        m = round_it(pg, "AWSEC2SecurityGroup")
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{n} by a fist, {m} by a pinch"
    check("hole: bare hands", fist, pg)
    pg.context.close()


def check_hole_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        p = D.js(pg, "async () => { const i = __vr.pickable().find(i => __vr.S.nodes[i].category === 'AWSDNSRecord'), v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }")
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        n = round_it(pg, "AWSDNSRecord")
        D.shot(pg, "hole-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return f"{n} by a click"
    check("hole: the mouse", mouse, pg)
    pg.context.close()
