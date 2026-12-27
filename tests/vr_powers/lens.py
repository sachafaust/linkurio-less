"""The director's frame: between two controllers or hands, or in front of one; its layers, and the picture through it."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers import wrist

ON = "__vr.powers.on"
# right and left hand in front of the eyes, given in metres to the right, up and forward of the head
HOLD = "([r, l]) => { const h = __vr.app.head.pos; for (const [s, p] of [['right', r], ['left', l]]) { input(s).position.set(h.x + p[0], h.y + p[1], h.z - p[2]); aim(s, h.x + p[0] * 4, h.y + p[1] * 4 + 0.6, h.z - 3); } }"
AGREES = """() => { const on = __vr.powers.on, w = on.window(), h = __vr.app.head.pos, C = __vr.camera, dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z; let wrong = 0, n = 0;
  __vr.S.G.nodes.forEach((_, i) => { if (__vr.S.G.hidden[i]) return; const p = __vr.world(i), d = p.clone().sub(h), D0 = w.at.clone().sub(h), k = dot(D0, w.back || D0.clone().normalize()) / dot(d, w.back || D0.clone().normalize()), at = h.clone().addScaledVector(d, k).sub(w.at), x = Math.abs(dot(at, w.right)) - w.w / 2, y = Math.abs(dot(at, w.up)) - w.h / 2, is = x < 0 && y < 0; if (Math.abs(x) < 0.01 || Math.abs(y) < 0.01) return; if (is) n++; if (is !== !!on.inside[i]) wrong++; });
  const M = __vr.masks(); let dim = 0; for (let i = 0; i < on.inside.length; i++) if (!on.inside[i] && M.dim[i]) dim++; return { wrong, n, dim, seen: on.seen.n }; }"""


def hold(pg, r, l):
    D.js(pg, HOLD, [r, l])
    pg.wait_for_timeout(500)


def shots(pg, name):
    D.shot(pg, "power-lens-" + name)


def start(pg):
    D.run(pg, "power", name="lens")
    pg.wait_for_function("__vr.S.power === 'lens'")
    pg.wait_for_timeout(400)


def rest(pg):
    D.js(pg, "() => { input('right').position.set(0.22, 1.2, -0.3); input('left').position.set(-0.22, 1.2, -0.3); aim('right', 0.2, 1.6, -1.8); aim('left', -0.9, 0.2, -0.8); }")
    pg.wait_for_timeout(500)


def picture(pg, name):
    D.wait_open(pg, "shot")
    D.shot(pg, "power-lens-dialog-" + name)
    got = D.js(pg, "() => { const s = __vr.ui.panel('shot').args.shots, o = {}; for (const k in s) o[k] = [s[k].width, s[k].height]; return o; }")
    import base64
    for k in got:
        data = D.js(pg, "k => __vr.ui.panel('shot').args.shots[k].toDataURL('image/png')", k)
        (D.T.SHOTS / f"desk-power-lens-taken-{name}-{k}.png").write_bytes(base64.b64decode(data.split(",")[1]))
    return got


def frame(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"

    def one():
        before = D.js(pg, "hash()")
        rest(pg)
        start(pg)
        expect(not D.js(pg, ON + ".both"), "hands at rest count as a frame")
        a = D.js(pg, AGREES)
        expect(a["n"] > 5 and a["wrong"] == 0 and a["dim"] == 0, a)
        shots(pg, "one-" + who)
        D.js(pg, "aim('right', 1.2, 2.6, -1.4)")
        pg.wait_for_timeout(700)
        far = D.js(pg, ON + ".seen.n")
        expect(far < a["n"], (far, a))
        expect(D.js(pg, "hash()") == before, "the graph changed")
        return f"{a}, away from it {far}"
    check(f"lens: one {who} points the frame", one, pg)

    def two():
        first = None
        for r, l in (([0.17, 0.12, 0.45], [-0.19, -0.1, 0.45]), ([0.17, -0.1, 0.45], [-0.19, 0.12, 0.45])):
            hold(pg, r, l)
            expect(D.js(pg, ON + ".both"), "the hands do not make a frame")
            a, w = D.js(pg, AGREES), D.js(pg, "(w => [w.w, w.h])(%s.window())" % ON)
            expect(a["wrong"] == 0 and a["n"] > 3, a)
            if not hand:
                expect(abs(w[0] - 0.36) < 0.02 and abs(w[1] - 0.22) < 0.02, w)
            first = first or w
        for name in ("exposure", "owner", "category", "links"):
            for _ in range(5):
                if D.js(pg, ON + ".layer") == name:
                    break
                D.js(pg, ON + ".bar().keys[0].do()")
                pg.wait_for_timeout(300)
            expect(D.js(pg, ON + ".layer") == name, name)
            pg.wait_for_timeout(300)
            shots(pg, f"{name}-{who}")
        return f"window {first}"
    check(f"lens: two {who}s, any corners, four layers", two, pg)

    def tilt():
        hold(pg, [0.18, 0.0, 0.45], [-0.18, 0.0, 0.45])
        pg.wait_for_timeout(2500)
        w = D.js(pg, "(w => [w.w, w.h])(%s.window())" % ON)
        expect(w[1] > 0.15, w)
        was = D.js(pg, ON + ".layer")
        for k in (0.05, 0.1, 0.13, 0.13, 0.13, 0.1, 0.05, 0):  # over and back within a second
            D.js(pg, HOLD, [[0.17, k, 0.45], [-0.17, -k, 0.45]])
            pg.wait_for_timeout(60)
        pg.wait_for_timeout(400)
        now, order = D.js(pg, ON + ".layer"), ["exposure", "owner", "category", "links"]
        expect(order.index(now) == (order.index(was) + 1) % 4, (was, now))
        if not hand:
            D.js(pg, "dev.controllers.right.updateAxes('thumbstick', -1, 0)")
            pg.wait_for_timeout(600)
            D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
            pg.wait_for_timeout(200)
            expect(D.js(pg, ON + ".layer") == was, "the stick is not one step back")
        return f"{was} to {now} and no further"
    check(f"lens: a tilt changes the layer once by {who}", tilt, pg)

    def takes():
        hold(pg, [0.18, 0.12, 0.45], [-0.18, -0.12, 0.45])
        yaw = D.js(pg, "__vr.view.yaw")
        if hand:
            D.js(pg, "() => { for (const s of ['right', 'left']) trigger(s, 1); }")
        else:
            D.js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(100)
            D.js(pg, "trigger('left', 1)")
        pg.wait_for_function("__vr.ui.dialog() === 'shot'", timeout=20000)
        D.js(pg, "() => { for (const s of ['right', 'left']) trigger(s, 0); }")
        rest(pg)
        got = picture(pg, who)
        expect(set(got) == {"frame", "graph"} and max(got["frame"]) == 1600 and got["graph"] == [1920, 1080], got)
        n = D.js(pg, "__vr.store.queue().length")
        D.press(pg, "shot", "save")
        D.wait_open(pg, "shot", False)
        pg.wait_for_function("n => __vr.store.queue().length > n", arg=n)
        note = D.js(pg, "__vr.store.queue().at(-1).note")
        expect(note.startswith(str(got["frame"][0])), note)
        expect(D.js(pg, "__vr.S.power") == "lens" and D.js(pg, "__vr.view.yaw") == yaw, "the frame ended, or the graph turned")
        D.press(pg, "power", "shot")
        D.wait_open(pg, "shot")
        D.press(pg, "shot", "discard")
        D.wait_open(pg, "shot", False)
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(not D.js(pg, "(__vr.masks().dim || []).some?.(x => x)"), "something stays dim")
        D.quiet(pg)
        return got
    check(f"lens: a picture through the frame by {who}", takes, pg)
    pg.context.close()


def check_lens_controller(b, url):
    frame(b, url, False)


def check_lens_hand(b, url):
    frame(b, url, True)


# A frame of two L shapes, the left palm away from the face: the back of that hand is before the eyes, as when one looks at a watch.
CORNERS = """async () => { const { Quaternion, Matrix4, Vector3 } = await import('three'), o = input('left'); pose(o, 0, 0, 0); await new Promise(r => setTimeout(r, 300));
  const p = C().pose, turned = (z, y) => { const a = new Vector3(...z).negate().normalize(), b = new Vector3(...y).addScaledVector(a, -a.dot(new Vector3(...y))).normalize(); return new Matrix4().makeBasis(new Vector3().crossVectors(b, a), b, a); };
  const q = new Quaternion().setFromRotationMatrix(turned([1, 0.05, -0.15], [0.15, 0.1, 1]).multiply(turned(p.along, p.back).invert())); o.quaternion.set(q.x, q.y, q.z, q.w); o.position.set(-0.15, 1.5, -0.5); input('right').position.set(0.16, 1.68, -0.5); }"""


def check_lens_wrist(b, url):
    """The hands that make the frame do not open the display on the wrist, and a look at the wrist still does."""
    pg = D.page(b, url, hand=True)
    D.js(pg, wrist.SETUP)

    def corners():
        start(pg)
        D.js(pg, CORNERS)
        pg.wait_for_function(ON + ".both", timeout=5000)
        D.js(pg, "() => { window.opened = 0; window.held = 0; window.watching = setInterval(() => { opened += W().on; held += __vr.powers.on.both; }, 10); }")
        pg.wait_for_timeout(1500)
        got = D.js(pg, "() => { clearInterval(watching); return { opened, held, back: C().pose.back[2] }; }")
        expect(got["back"] > 0.8 and got["opened"] == 0 and got["held"] > 20 and D.js(pg, ON + ".both"), got)
        D.shot(pg, "power-lens-corners")
        D.js(pg, f"() => {{ pose(dev, 0, -15, 0); input('right').position.set(...{D.T.RIGHT}); }}")  # the frame is let go
        wrist.look(pg)
        expect(D.js(pg, "__vr.S.power") == "lens", "the frame has ended")
        wrist.down(pg)
        D.quiet(pg)
        return got
    check("lens: a frame of two bare hands keeps the wrist shut", corners, pg)
    pg.context.close()


def check_lens_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def moves():
        start(pg)
        pg.mouse.move(760, 380)
        pg.wait_for_timeout(700)
        n = D.js(pg, ON + ".seen.n")
        shots(pg, "flat")
        expect(n > 3, n)
        return f"{n} nodes under the mouse"
    check("lens: by mouse on the flat page", moves, pg)
    pg.context.close()
