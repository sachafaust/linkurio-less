"""The way out of a power: from the most awkward state of each one, with controllers and with bare hands, in one step, wherever the
wearer looks. And that nobody gets out without wanting to."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands
from vr_powers import blade as Bl, globe as Gl, hole as Ho, time as Ti, web as We

VIEW = "() => { const g = __vr.goal(); return [g.yaw, g.pitch, g.scale, g.pos.x, g.pos.y, g.pos.z]; }"
# How far the Exit is from the middle of the view, in degrees to the side and up, how far away in metres, and what covers it.
SEEN = """async () => { const T = await import('three'), p = __vr.ui.panel('exit'), h = __vr.app.head, v = p.mesh.getWorldPosition(new T.Vector3()).sub(h.pos), far = v.length(), l = v.clone().applyQuaternion(h.q.clone().invert());
  return { on: p.visible && p.mesh.visible, side: Math.atan2(l.x, -l.z) * 57.3, up: Math.asin(l.y / far) * 57.3, far, hit: __vr.ui.hit({ o: h.pos.toArray(), d: v.divideScalar(far).toArray() })?.panel.name, wide: p.pw / 36, high: p.ph / 36 }; }"""


def plain(b, url, **kw):
    """The large Exit in front of the wearer is for who wears no display on the wrist. With one, it stays away."""
    pg = D.page(b, url, **kw)
    D.run(pg, "power", name="web")
    pg.wait_for_function("__vr.S.power === 'web'")
    pg.wait_for_timeout(400)
    expect(not D.js(pg, "__vr.ui.panel('exit').visible"), "Exit hangs in view although the wrist has it")
    D.run(pg, "power")
    pg.wait_for_function("!__vr.S.power")
    D.run(pg, "pref", key="wrist", value=False)
    D.settle(pg)
    return pg


def shot(pg, name):
    pg.screenshot(path=str(D.T.SHOTS / f"power-exit-{name}.png"))


def seen(pg, most=20):
    """It is there, in view, large, near enough to touch, and in front of everything."""
    s = D.js(pg, SEEN)
    expect(s["on"] and s["hit"] == "exit" and abs(s["side"]) < most and 4 < s["up"] < 40 and 0.45 < s["far"] < 0.75 and s["wide"] >= 15 and s["high"] >= 5, s)
    return s


def both(pg, hand, on):
    D.js(pg, "([h, v]) => ['left', 'right'].forEach(s => h ? trigger(s, v) : dev.controllers[s].updateButtonValue('squeeze', v))", [hand, 1 if on else 0])


# ---------- each power in its most awkward state ----------
def globe_held(pg, hand):
    D.run(pg, "power", name="globe")
    pg.wait_for_timeout(700)
    if hand:
        Gl.palms(pg, 0.17)
    else:
        Gl.hold(pg, 0.2)
        Gl.grips(pg, True)
    pg.wait_for_function("__vr.powers.on.held === 2", timeout=8000)
    pg.wait_for_timeout(500)
    expect(not D.js(pg, "__vr.ui.panel('power').mesh.visible"), "the bar shines through the glass")


def globe_inside(pg, hand):
    globe_held(pg, hand)
    for i in range(20):
        Gl.palms(pg, 0.17 + i * 0.014) if hand else Gl.hold(pg, 0.2 + i * 0.012)
        pg.wait_for_timeout(40)
    pg.wait_for_function("__vr.powers.on.inside", timeout=8000)
    pg.wait_for_timeout(1500)
    D.js(pg, "dev.quaternion.set(0, Math.sin(1.2), 0, Math.cos(1.2))")  # and turned round: the dock is behind the wearer now
    pg.wait_for_timeout(900)


def time_held(pg, hand):
    Ti.begin(pg)
    D.js(pg, "() => { handTo('right', ringAt(20)); aim('right', 0, 1.5, -2); }")
    pg.wait_for_timeout(200)
    D.js(pg, "trigger('right', 1)")
    pg.wait_for_function("__vr.powers.on.ring().held")
    Ti.round_(pg, "right", 20, 60)
    expect(D.js(pg, "__vr.powers.on.back") > 0, "it is not in the past")


def web_reeled(pg, hand):
    We.start(pg)
    a, z, _ = D.js(pg, We.ENDS)
    for i in (a, z):
        D.T.tap_node(pg, i)
        pg.wait_for_timeout(400)
    pg.wait_for_function(f"{We.WEB}.phase === 'route'")
    pg.wait_for_timeout(500)
    D.js(pg, "p => ['left', 'right'].forEach((s, i) => { input(s).position.set(...p[i]); aim(s, p[i][0] * 6, 2.9, -2); })", We.OUT)
    pg.wait_for_timeout(250)
    both(pg, hand, True)
    pg.wait_for_function(f"{We.WEB}.reel")
    D.js(pg, We.GLIDE, [We.OUT, We.IN, 700])
    pg.wait_for_function(f"{We.WEB}.rope?.k === 1")


def hole_closed(pg, hand):
    Ho.start(pg)
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'open'")
    D.T.aim_node(pg, Ho.one(pg, "AWSDNSRecord"))
    pg.wait_for_timeout(300)
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'fist'")
    else:
        D.js(pg, Ho.GRIP, ["right", 1])
    pg.wait_for_function("__vr.powers.on.state().held && __vr.powers.on.state().there")


def blade_swung(pg, hand):
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'open'")
    Bl.start(pg)
    pg.wait_for_timeout(500)
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function("__vr.powers.on.state().lit")
    a, z, _ = Bl.middle(pg)
    D.js(pg, "([s, a, z]) => { window.swung = (" + Bl.SWING + ")([s, a, z, 130, false]); }", ["right", a, z])
    D.js(pg, "swung")
    expect(D.js(pg, "__vr.powers.on.state().cut.length") > 3, "nothing is cut")


def lens_framed(pg, hand):
    D.run(pg, "power", name="lens")
    pg.wait_for_timeout(400)
    D.js(pg, "([r, l]) => { const h = __vr.app.head.pos; for (const [s, p] of [['right', r], ['left', l]]) { input(s).position.set(h.x + p[0], h.y + p[1], h.z - p[2]); aim(s, h.x + p[0] * 4, h.y + p[1] * 4 + 0.6, h.z - 3); } }", [[0.17, 0.12, 0.45], [-0.19, -0.1, 0.45]])
    pg.wait_for_function("__vr.powers.on.both")


def wave_on(pg, hand):
    D.run(pg, "power", name="shockwave")
    pg.wait_for_timeout(300)
    D.T.tap_node(pg, D.T.free_node(pg))
    pg.wait_for_function("__vr.powers.on.wave")


STATES = [("globe held", globe_held), ("globe from inside, turned round", globe_inside), ("time dial held", time_held), ("web reeled in", web_reeled), ("hole closed", hole_closed), ("blade swung", blade_swung), ("lens framed", lens_framed), ("wave on its way", wave_on)]


# ---------- the ways out ----------
def by_exit(pg, hand):
    """Point at Exit and press, with what is held still held by the other hand. A bare hand has to open first, that is part of pressing."""
    if hand:
        D.js(pg, """async () => { const o = dev.hands.right.position, a = [o.x, o.y, o.z], b = [0.22, 1.3, -0.3]; trigger('right', 0); dev.hands.right.poseId = 'default';
          for (const t0 = performance.now();;) { const k = Math.min(1, (performance.now() - t0) / 400); o.set(...a.map((v, i) => v + (b[i] - v) * k)); if (k === 1) break; await new Promise(r => setTimeout(r, 8)); } }""")  # as a hand moves: a jump down would be a throw for the black hole
        pg.wait_for_timeout(120)
    D.js(pg, "() => { const w = __vr.buttonAt('exit', 'exit'); aim('right', w.x, w.y, w.z); }")
    pg.wait_for_timeout(200)
    if not hand:
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(60)
    D.pull(pg)


def by_finger(pg, hand):
    """The tip of the index finger goes through it from the front."""
    D.js(pg, """async () => { const T = await import('three'), o = dev.hands.right, p = __vr.ui.panel('exit').mesh.getWorldPosition(new T.Vector3()), h = __vr.app.head.pos, way = p.clone().sub(h).normalize(), wait = ms => new Promise(r => setTimeout(r, ms));
      trigger('right', 0); o.poseId = 'point'; const start = p.clone().addScaledVector(way, -0.1); o.position.set(start.x, start.y - 0.05, start.z + 0.1); aim('right', p.x, p.y, p.z); await wait(200);
      const tip = () => new T.Vector3(...__vr.tips('right')), move = v => o.position.set(o.position.x + v.x, o.position.y + v.y, o.position.z + v.z); move(p.clone().addScaledVector(way, -0.05).sub(tip())); await wait(200); for (let i = 0; i < 16; i++) { move(way.clone().multiplyScalar(0.005)); await wait(20); } }""")


def by_button(side, key):
    def out(pg, hand):
        D.js(pg, "([s, k]) => key(s, k, 1)", [side, key])
        pg.wait_for_timeout(100)
        out.held = not D.js(pg, "__vr.S.power")
        D.js(pg, "([s, k]) => key(s, k, 0)", [side, key])
        expect(out.held, f"{key} does not end it at once")
    return out


def let_go(pg, hand):
    D.js(pg, "dev.quaternion.set(0, 0, 0, 1)")
    if hand:
        D.js(pg, "() => { for (const s of ['left', 'right']) { trigger(s, 0); dev.hands[s].poseId = 'default'; dev.hands[s].quaternion.set(0, 0, 0, 1); } }")
    else:
        D.js(pg, "() => { for (const s of ['left', 'right']) { trigger(s, 0); dev.controllers[s].updateButtonValue('squeeze', 0); } }")
    rest_hands(pg)
    D.settle(pg)


def gets_out(b, url, hand):
    pg, who = plain(b, url, hand=hand), "hand" if hand else "controller"
    ways = [("Exit", by_exit), ("a finger on Exit", by_finger)] if hand else [("Exit", by_exit), ("B", by_button("right", "b")), ("Y", by_button("left", "y"))]
    before, view = D.js(pg, "hash()"), D.js(pg, VIEW)

    for name, into in STATES:
        def one():
            for k, (way, out) in enumerate(ways):
                into(pg, hand)
                s = seen(pg)
                if k == 0:
                    shot(pg, f"{name.split(',')[0].replace(' ', '-')}-{who}")
                out(pg, hand)
                pg.wait_for_function("!__vr.S.power", timeout=3000)
                pg.wait_for_timeout(250)
                expect(not D.js(pg, "__vr.ui.panel('exit').visible") and D.js(pg, "__vr.ui.panel('strip').visible"), "Exit stays, or the dock does not come back")
                let_go(pg, hand)
                now = D.js(pg, VIEW)
                left = {"changed": D.js(pg, "hash()") != before, "selected": D.js(pg, "__vr.sel().nodes.length"), "held": D.js(pg, "[...__vr.gestures.values()].map(g => g.verb || g.i?.verb || '?')")}
                expect(not any(left.values()), f"{way}: it left something behind: {left} {D.js(pg, '__vr.history.list().labels')}")
                expect(max(abs(x - y) for x, y in zip(view, now)) < 0.02, f"{way}: the graph stands elsewhere: {view} {now}")
                expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3 && !__vr.masks().peel && ![...__vr.masks().curveHidden].some((v, i) => v && !__vr.S.G.curveHidden[i])"), f"{way}: a node or a link is not where it was")
            return f"{', '.join(w for w, _ in ways)}: {s['side']:.0f}° to the side, {s['up']:.0f}° up"
        check(f"way out by {who}: {name}", one, pg)
        if D.js(pg, "__vr.S.power"):  # after a failure the next one begins clean
            D.run(pg, "power")
        let_go(pg, hand)
    check(f"way out by {who}: nothing in the console", lambda: D.quiet(pg), pg)
    pg.context.close()


def check_out(b, url):
    gets_out(b, url, False)


def check_out_hand(b, url):
    gets_out(b, url, True)


def check_view(b, url):
    pg = plain(b, url)

    def follows():
        D.run(pg, "power", name="globe")
        pg.wait_for_timeout(800)
        out = {}
        for name, yaw, pitch in (("a glance to the side", 0.2, 0), ("round to the left", 1.4, 0), ("behind", 3.0, -0.2), ("down at the hands", 3.0, -0.75), ("up", 2.0, 0.4), ("back", 0, 0)):
            was = D.js(pg, "__vr.app.exit.at.slice()")
            D.js(pg, "([y, p]) => { const c = Math.cos, s = Math.sin; dev.quaternion.set(s(p / 2) * c(y / 2), c(p / 2) * s(y / 2), -s(p / 2) * s(y / 2), c(p / 2) * c(y / 2)); }", [yaw, pitch])
            pg.wait_for_timeout(1000)
            s = seen(pg)
            moved = D.js(pg, "p => gap(p, __vr.app.exit.at)", was)
            expect((moved < 1e-6) == (name == "a glance to the side"), (name, moved))
            out[name] = (round(s["side"]), round(s["up"]))
        D.js(pg, "dev.position.set(0.7, 1.35, 0.4)")  # a step aside, and sitting down
        pg.wait_for_timeout(1200)
        seen(pg)
        D.js(pg, "dev.position.set(0, 1.6, 0)")
        pg.wait_for_timeout(1000)
        D.js(pg, "() => { const w = __vr.buttonAt('exit', 'exit'); aim('right', w.x, w.y, w.z); }")  # pointed at, it holds still
        pg.wait_for_timeout(200)
        was = D.js(pg, "__vr.app.exit.at.slice()")
        D.js(pg, "dev.quaternion.set(0, Math.sin(0.25), 0, Math.cos(0.25))")
        pg.wait_for_timeout(700)
        expect(D.js(pg, "p => gap(p, __vr.app.exit.at)", was) < 1e-6, "it runs away from the ray")
        D.js(pg, "dev.quaternion.set(0, 0, 0, 1)")
        D.run(pg, "power")
        D.settle(pg)
        return out
    check("Exit: it comes after the wearer who turns, and holds still for one who glances or points", follows, pg)

    def says():
        out = {}
        for n in D.js(pg, "import('/vr/powers.js').then(m => m.POWERS.map(p => p.name))"):
            D.run(pg, "power", name=n)
            pg.wait_for_timeout(500)
            text = D.ops(pg, "toast")
            expect("Exit ends it" in text.replace(" | ", " ") and "…" not in text, text)
            out[n] = len(text)
        D.run(pg, "power")
        D.settle(pg)
        return out
    check("Exit: every power says at the start how it ends, and all of it is in view", says, pg)

    def dialog():
        D.run(pg, "power", name="blade")
        D.dialog(pg, "settings")
        expect(not D.js(pg, "__vr.ui.panel('exit').visible"), "Exit stands in a dialog")
        D.shot(pg, "power-exit-settings")
        for want in ("sword", "pointer"):
            D.press(pg, "settings", f"blade/{want}")
            expect(D.js(pg, "__vr.store.prefs().blade") == want, want)
        D.T.tap_key(pg, "right", "b")
        D.wait_open(pg, "settings", False)
        expect(D.js(pg, "__vr.S.power") == "blade", "B closed the dialog and the power at once")
        D.T.tap_key(pg, "right", "b")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return "B closes a dialog first, and then the power"
    check("Exit: a dialog over a power, and the setting of the blade", dialog, pg)
    pg.context.close()


def check_wanted(b, url):
    pg = plain(b, url, hand=True)

    def stays():
        D.js(pg, "dev.hands.right.poseId = 'open'")
        Bl.start(pg)
        pg.wait_for_timeout(500)
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function("__vr.powers.on.state().lit")
        D.js(pg, "() => { const w = __vr.buttonAt('exit', 'exit'); aim('right', w.x, w.y, w.z); }")
        pg.wait_for_timeout(300)
        D.js(pg, "async () => { trigger('right', 1); await new Promise(r => setTimeout(r, 50)); trigger('right', 0); }")  # what the headset makes of a fist
        pg.wait_for_timeout(300)
        expect(D.js(pg, "__vr.S.power") == "blade", "a fist that counts as a pinch ended it")
        w = D.js(pg, "(() => { const w = __vr.buttonAt('exit', 'exit'); return [w.x, w.y, w.z]; })()")
        for ms in (120, 200, 350):  # swings through it, and the hand itself goes through its place
            D.js(pg, Bl.SWING, ["right", [w[0] - 0.6, w[1], w[2]], [w[0] + 0.6, w[1], w[2]], ms, False])
        D.js(pg, "async w => { const o = dev.hands.right; o.poseId = 'point'; for (let k = 0; k <= 12; k++) { o.position.set(w[0], w[1] - 0.05, w[2] + 0.35 - k * 0.04); await new Promise(r => setTimeout(r, 12)); } }", w)
        pg.wait_for_timeout(300)
        expect(D.js(pg, "__vr.S.power") == "blade", "a hand on its way through ended it")
        D.run(pg, "power")
        let_go(pg, True)
        return "a fist, a swing and a hand on its way through do not end it"
    check("Exit by hand: nobody gets out without wanting to", stays, pg)

    def calm():
        out = {}
        D.run(pg, "power", name="globe")
        pg.wait_for_timeout(700)
        for i in range(24):  # hands that pass each other
            Gl.palms(pg, 0.3 - i * 0.008, y=1.3 + i * 0.012)
            pg.wait_for_timeout(25)
            expect(D.js(pg, "__vr.powers.on.held") == 0, f"it was taken in passing, at step {i}")
        Gl.palms(pg, 0.17)
        t0 = D.js(pg, "performance.now()")
        pg.wait_for_function("__vr.powers.on.held === 2")
        out["taken after ms"] = round(D.js(pg, "performance.now()") - t0)
        pg.wait_for_timeout(300)
        for i in range(10):  # the arms open quickly, and the hands go down
            Gl.palms(pg, 0.17 + i * 0.035, y=1.45 - i * 0.02)
            pg.wait_for_timeout(20)
        D.js(pg, "dev.hands.left.quaternion.set(0, 0, 0, 1); dev.hands.right.quaternion.set(0, 0, 0, 1)")
        pg.wait_for_timeout(200)
        expect(D.js(pg, "[__vr.powers.on.held, __vr.powers.on.inside]") == [0, False], "letting go went inside")
        Gl.palms(pg, 0.17)  # and at once back
        pg.wait_for_timeout(600)
        expect(D.js(pg, "__vr.powers.on.held") == 0, "it was taken again right after letting go")
        pg.wait_for_function("__vr.powers.on.held === 2", timeout=6000)
        D.run(pg, "power")
        let_go(pg, True)
        D.quiet(pg)
        return out
    check("globe by hand: taken on purpose, let go at once", calm, pg)
    pg.context.close()
