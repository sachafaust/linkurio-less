"""The snow globe: held by the grips and by bare hands, stood in, set down, taken again and put away. Real inputs of the emulated headset."""
import math

import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_key

NOW = "(() => { const g = __vr.powers.on; return { inside: g.inside, held: g.held, r: g.now.r, at: g.now.at.toArray(), q: g.now.q.toArray(), n: g.now.mid.toArray() }; })()"


def hold(pg, x, y=1.42, z=-0.42, turn=0.0):
    """Both controllers at the sides of the globe, `turn` radians round the line of sight."""
    D.js(pg, "([x, y, z, t]) => { for (const [s, k] of [['right', 1], ['left', -1]]) dev.controllers[s].position.set(k * x * Math.cos(t), y + k * x * Math.sin(t), z); }", [x, y, z, turn])


def grips(pg, on, sides=("left", "right")):
    D.js(pg, "([v, l]) => l.forEach(s => dev.controllers[s].updateButtonValue('squeeze', v))", [1 if on else 0, list(sides)])


def palms(pg, x, y=1.45, z=-0.42):
    """Bare hands held up, fingers to the sky, palms to each other."""
    D.js(pg, "([x, y, z]) => { for (const [s, k] of [['right', 1], ['left', -1]]) { dev.hands[s].position.set(k * x, y, z); dev.hands[s].quaternion.set(0, 0, -k * Math.SQRT1_2, Math.SQRT1_2); } }", [x, y, z])


def start(pg):
    D.press(pg, "strip", "powers")
    D.wait_open(pg, "powers")
    D.press(pg, "powers", "power/globe")
    pg.wait_for_function("__vr.S.power === 'globe'")
    pg.wait_for_timeout(1300)


def key(pg, k):
    """Its keys are on the wrist: no bar stands in the way of the globe."""
    expect(not D.js(pg, "__vr.ui.panel('power').mesh.visible || __vr.ui.panel('top').mesh.visible"), "a bar stands behind the globe")
    D.run(pg, "power.key", id=k)


def put_down(pg, n):
    key(pg, "down")
    pg.wait_for_function("n => __vr.app.things.length === n && !__vr.S.power", arg=n)
    D.settle(pg)


def point_at(pg, k, side="right"):
    pg.wait_for_timeout(900)  # it flies to its place
    D.js(pg, "([k, s]) => { const v = new __vr.view.pos.constructor(); __vr.app.things[k].group.getWorldPosition(v); aim(s, v.x, v.y, v.z); }", [k, side])
    pg.wait_for_timeout(350)


def check_globe(b, url):
    pg = D.page(b, url)
    st = {}

    def shrinks():
        st["hash"] = D.js(pg, "hash()")
        start(pg)
        g = D.js(pg, NOW)
        far = math.dist(g["at"], [0, 0, 0])
        expect(abs(g["r"] - 0.12) < 0.02 and 0.4 < far < 0.75, g)
        pose = D.js(pg, "[__vr.view.scale, Math.max(...__vr.view.pos.toArray().map(Math.abs))]")
        expect(pose[0] < 0.2, pose)
        D.shot(pg, "globe-chest")
        return f"{g['r'] * 200:.0f} cm across, {far * 100:.0f} cm from the eyes"
    check("globe: the graph shrinks to a globe in front of the chest", shrinks, pg)

    def between():
        hold(pg, 0.18)
        grips(pg, True)
        pg.wait_for_timeout(900)
        a = D.js(pg, NOW)
        expect(a["held"] == 2 and abs(a["at"][0]) < 0.05, a)
        for i in range(1, 9):
            hold(pg, 0.24, turn=i * 0.08)
            pg.wait_for_timeout(50)
        pg.wait_for_timeout(500)
        z = D.js(pg, NOW)
        dot = abs(sum(p * q for p, q in zip(a["q"], z["q"])))
        angle = 2 * math.acos(min(1, dot))
        expect(z["r"] > a["r"] + 0.03, (a["r"], z["r"]))
        expect(abs(angle - 0.64) < 0.12, f"turned {angle:.2f} rad")
        D.shot(pg, "globe-held")
        return f"radius {a['r']:.2f} to {z['r']:.2f} m, turned {math.degrees(angle):.0f} degrees with the hands"
    check("globe: both grips hold it, size and turn follow the hands", between, pg)

    def opens():
        sizes = []
        for i in range(30):
            hold(pg, 0.2 + i * 0.013)
            pg.wait_for_timeout(50)
            sizes.append(D.js(pg, NOW)["r"])
        pg.wait_for_timeout(500)
        big = D.js(pg, NOW)
        expect(big["r"] > 1.2 and not big["inside"], big)
        expect(all(q - p < 0.16 for p, q in zip(sizes, sizes[1:])), ("it jumps", sizes))
        gap = D.js(pg, "(() => { let near = 9; const h = __vr.app.head.pos; __vr.S.G.nodes.forEach((n, i) => { const p = nodeWorld(i); near = Math.min(near, Math.hypot(p[0] - h.x, p[1] - h.y, p[2] - h.z)); }); return near; })()")
        expect(gap > 0.4, ("it is in the face", gap))
        D.shot(pg, "globe-spread")
        for i in range(30):
            hold(pg, 0.577 - i * 0.0185)
            pg.wait_for_timeout(50)
        pg.wait_for_timeout(500)
        tiny = D.js(pg, NOW)
        expect(tiny["held"] == 2 and tiny["r"] < 0.03, tiny)
        D.shot(pg, "globe-marble")
        grips(pg, False)
        pg.wait_for_timeout(300)
        expect(D.js(pg, NOW)["r"] < 0.03, "the marble grows when it is let go")
        hold(pg, 0.16)
        grips(pg, True)
        pg.wait_for_timeout(900)
        grips(pg, False)
        expect(0.09 < D.js(pg, NOW)["r"] < 0.16, D.js(pg, NOW))
        key(pg, "inside")
        pg.wait_for_function("__vr.powers.on.inside")
        pg.wait_for_timeout(3200)
        near = D.js(pg, "(() => { const h = new __vr.view.pos.constructor(0, 1.6, 0), d = __vr.S.G.nodes.map((n, i) => nodeWorld(i)).map(p => [Math.hypot(p[0] - h.x, p[1] - h.y, p[2] - h.z), Math.atan2(p[0], -p[2])]); return { least: Math.min(...d.map(x => x[0])), sides: [0, 1, 2, 3].map(q => d.filter(x => Math.floor((x[1] + Math.PI) / (Math.PI / 2)) % 4 === q).length) }; })()")
        expect(near["least"] >= 1.15 and min(near["sides"]) > 10, near)
        D.shot(pg, "globe-inside")
        hold(pg, 0.42)
        grips(pg, True)
        pg.wait_for_timeout(200)
        for i in range(20):
            hold(pg, 0.42 - i * 0.014)
            pg.wait_for_timeout(50)
        pg.wait_for_function("!__vr.powers.on.inside")
        pg.wait_for_timeout(1200)
        grips(pg, False)
        expect(D.js(pg, NOW)["r"] < 0.34, D.js(pg, NOW))
        return f"{big['r'] * 200:.0f} cm across with open arms, {tiny['r'] * 200:.0f} cm with the hands together, nearest node inside {near['least']:.2f} m"
    check("globe: it spreads with the arms, down to a marble, and Inside goes in", opens, pg)

    def one():
        pg.wait_for_timeout(400)
        a = D.js(pg, NOW)
        D.js(pg, "p => dev.controllers.right.position.set(p[0] + .12, 1.6 + p[1], p[2])", a["at"])
        pg.wait_for_timeout(150)
        grips(pg, True, ["right"])
        pg.wait_for_timeout(400)
        b0 = D.js(pg, NOW)
        expect(b0["held"] == 1, b0)
        D.js(pg, "p => dev.controllers.right.position.set(p[0] - .13, 1.6 + p[1], p[2])", a["at"])
        pg.wait_for_timeout(700)
        z = D.js(pg, NOW)
        grips(pg, False)
        expect(abs(b0["at"][0] - z["at"][0] - 0.25) < 0.08, (b0["at"], z["at"]))
        return "it moves with one grip"
    check("globe: one grip carries it", one, pg)

    def down():
        put_down(pg, 1)
        expect(D.js(pg, "hash()") == st["hash"], "the graph changed")
        D.run(pg, "scene.open", id="homer")
        D.settle(pg)
        st["homer"] = D.js(pg, "hash()")
        start(pg)
        put_down(pg, 2)
        point_at(pg, 0)
        expect(D.js(pg, "__vr.app.things[0].hot"), "pointing does not light it")
        D.shot(pg, "globe-two")
        D.run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy")
        D.settle(pg)
        expect(D.js(pg, "__vr.app.things.length === 2 && __vr.app.things.every(t => t.group.visible)"), "they are gone in the data schema")
        D.shot(pg, "globe-model")
        return D.js(pg, "__vr.app.things.map(t => t.name + ' ' + t.nodes)")
    check("globe: two set down, in both rooms", down, pg)

    def takes():
        point_at(pg, 0)
        D.pull(pg)
        pg.wait_for_function("__vr.S.power === 'globe' && __vr.S.room === 'graph'", timeout=30000)
        pg.wait_for_timeout(1200)
        expect(D.js(pg, "hash()") == st["hash"], "not the graph that was set down")
        expect(D.js(pg, "__vr.app.things.length") == 1, "it is still parked")
        key(pg, "close")
        D.settle(pg)
        D.run(pg, "undo")
        D.settle(pg)
        expect(D.js(pg, "hash()") == st["homer"], "Undo does not bring the other back")
        return "from the data schema back to the graph, and Undo"
    check("globe: the trigger picks one up", takes, pg)

    def gone():
        before = D.js(pg, "hash()")
        point_at(pg, 0)
        tap_key(pg, "right", "a")
        pg.wait_for_function("__vr.app.things.length === 0")
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.quiet(pg)
        return "A puts it away"
    check("globe: put away", gone, pg)

    def third():
        for id_ in ("aws", "homer", "aws"):
            D.run(pg, "scene.open", id=id_)
            D.settle(pg)
            D.run(pg, "power", name="globe")
            pg.wait_for_timeout(500)
            D.run(pg, "power.key", id="down")
            pg.wait_for_timeout(500)
        expect(D.js(pg, "__vr.app.things.length") == 2, "the same graph stands there twice, or one is missing")
        return "never more than two, and no graph twice"
    check("globe: a third", third, pg)
    pg.context.close()


def flat(pg, side, x, y=1.2, z=-0.45, up=True):
    """An open hand, or a controller lying in one, with the palm to the ceiling."""
    D.js(pg, "([s, x, y, z, up]) => { const o = dev.primaryInputMode === 'hand' ? dev.hands[s] : dev.controllers[s], k = s === 'right' ? 1 : -1; o.position.set(x, y, z); if (dev.primaryInputMode !== 'hand') { if (up) o.quaternion.set(0, 0, k * Math.SQRT1_2 * -1, Math.SQRT1_2); else o.quaternion.set(0, 0, 0, 1); } else if (up) o.quaternion.set(0, 0, 1, 0); else o.quaternion.set(0, 0, 0, 1); }", [side, x, y, z, up])


SITS = "(() => { const g = __vr.powers.on, p = g.lies; return { held: g.held, r: g.now.r, up: g.now.at.y - p[1], side: Math.hypot(g.now.at.x - p[0], g.now.at.z - p[2]) }; })()"


def lies(b, url, hand):
    """The globe sits on an open hand held under it, goes along with it, and stays in reach when it is let go."""
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"

    def one():
        D.run(pg, "power", name="globe")
        pg.wait_for_timeout(1200)
        flat(pg, "left", -0.35, 0.9, -0.2, up=False)
        flat(pg, "right", 0.12)
        pg.wait_for_function("__vr.powers.on.held === 1")
        pg.wait_for_timeout(1200)
        a = D.js(pg, SITS)
        expect(a["r"] <= 0.165 and abs(a["up"] - a["r"] - 0.03) < 0.02 and a["side"] < 0.05, a)
        D.shot(pg, f"globe-lies-{who}")
        flat(pg, "right", -0.1, 1.35, -0.5)
        pg.wait_for_timeout(1200)
        z = D.js(pg, SITS)
        expect(z["held"] == 1 and abs(z["up"] - z["r"] - 0.03) < 0.02 and z["side"] < 0.05, ("it stays behind", z))
        flat(pg, "right", -0.1, 1.35, -0.5, up=False)
        pg.wait_for_function("__vr.powers.on.held === 0")
        flat(pg, "right", -0.1, 1.25, -0.5)
        pg.wait_for_function("__vr.powers.on.held === 1")  # at once: it never hangs there out of reach
        return f"{a['r'] * 200:.0f} cm across, {a['up'] * 100:.0f} cm above the palm"
    check(f"globe by {who}: it sits on an open hand", one, pg)

    def spins():
        yaw = "(() => { const q = __vr.powers.on.now.q; return 2 * Math.atan2(q.y, q.w); })()"
        stroke = "async ([s, y0]) => { const o = dev.primaryInputMode === 'hand' ? dev.hands[s] : dev.controllers[s], g = __vr.powers.on, c = __vr.app.rigged ? __vr.app.rigged(g.now.at) : g.now.at; for (let i = 0; i <= 14; i++) { o.position.set(c.x - 0.14 + i * 0.02, 1.6 + c.y + y0, c.z + g.now.r + 0.02); await new Promise(r => requestAnimationFrame(r)); } o.position.set(0.5, 1.0, -0.1); }"
        flat(pg, "right", -0.05, 1.2, -0.5)
        pg.wait_for_timeout(900)
        still = D.js(pg, yaw)
        pg.wait_for_timeout(400)
        expect(abs(D.js(pg, yaw) - still) < 0.02, "it does not lie still")
        D.js(pg, stroke, ["left", 0.0])
        pg.wait_for_timeout(150)
        w = []
        for _ in range(6):
            w.append(D.js(pg, yaw))
            pg.wait_for_timeout(150)
        turned = sum(abs(math.remainder(q - p, 2 * math.pi)) for p, q in zip(w, w[1:]))
        z = D.js(pg, SITS)
        expect(turned > 0.6 and z["held"] == 1 and z["side"] < 0.05, (turned, z, w))
        return f"one stroke, and it goes on for {math.degrees(turned):.0f} degrees in 0.75 s on the hand"
    check(f"globe by {who}: a stroke of the other hand spins it on the open one", spins, pg)

    def alone():
        """The other hand is open too, near it or right above it, and the globe stays where it lies."""
        flat(pg, "right", 0.1)
        pg.wait_for_function("__vr.powers.on.held === 1")
        pg.wait_for_timeout(900)
        for where, x, y, up in (("beside it, palm up", -0.3, 1.2, True), ("above it, palm down", 0.1, 1.58, False), ("beside it, palm down", -0.2, 1.3, False)):
            flat(pg, "left", x, y, up=up)
            pg.wait_for_timeout(1300)  # held still for much longer than two hands need to take it
            z = D.js(pg, SITS)
            expect(z["held"] == 1 and z["side"] < 0.05 and abs(z["up"] - z["r"] - 0.03) < 0.02, (where, z))
        return "the other hand rests beside it and above it"
    check(f"globe by {who}: one hand is enough, whatever the other does", alone, pg)

    if hand:
        def over():
            """From between two hands onto one of them, and back."""
            flat(pg, "right", 0.5, 0.9, -0.1, up=False)
            flat(pg, "left", -0.5, 0.9, -0.1, up=False)
            pg.wait_for_function("__vr.powers.on.held === 0")
            pg.wait_for_timeout(700)
            palms(pg, 0.15)
            pg.wait_for_function("__vr.powers.on.held === 2")
            pg.wait_for_timeout(500)
            flat(pg, "right", 0.1, 1.3)
            pg.wait_for_function("__vr.powers.on.held === 1 && !!__vr.powers.on.lies", timeout=3000)
            pg.wait_for_timeout(900)
            z = D.js(pg, SITS)
            expect(z["side"] < 0.05, z)
            palms(pg, 0.15)
            pg.wait_for_function("__vr.powers.on.held === 2 && !__vr.powers.on.lies", timeout=3000)
            return "turn a palm up and it settles there, turn both to each other and they hold it"
        check("globe by hand: from two hands onto one and back", over, pg)

    def two():
        flat(pg, "left", -0.12)
        flat(pg, "right", 0.12)
        pg.wait_for_function("__vr.powers.on.held === 2")
        pg.wait_for_timeout(1200)
        a = D.js(pg, SITS)
        expect(0.05 < a["up"] < a["r"] + 0.05 and a["side"] < 0.05, a)
        D.shot(pg, f"globe-lies-two-{who}")
        D.run(pg, "power")
        D.quiet(pg)
        return f"{a['up'] * 100:.0f} cm above both palms"
    check(f"globe by {who}: it sits on both hands", two, pg)
    pg.context.close()


def check_globe_lies(b, url):
    lies(b, url, False)
    lies(b, url, True)


def check_globe_hand(b, url):
    pg = D.page(b, url, hand=True)

    def held():
        D.run(pg, "power", name="globe")
        pg.wait_for_timeout(900)
        palms(pg, 0.17)
        pg.wait_for_function("__vr.powers.on.held === 2")  # held still for a moment
        pg.wait_for_timeout(500)
        a = D.js(pg, NOW)
        expect(a["held"] == 2, a)
        expect(D.js(pg, "[0, 1].every(i => __vr.powers.uses(i))"), "a turn of the globe could open the display on the wrist")
        D.shot(pg, "globe-palms")
        for i in range(24):
            palms(pg, 0.17 + i * 0.016)
            pg.wait_for_timeout(50)
        pg.wait_for_timeout(400)
        big = D.js(pg, NOW)
        expect(big["held"] == 2 and big["r"] > 1, big)
        D.shot(pg, "globe-palms-spread")
        for i in range(32):
            palms(pg, 0.538 - i * 0.0165)
            pg.wait_for_timeout(50)
        pg.wait_for_timeout(500)
        tiny = D.js(pg, NOW)
        expect(tiny["held"] == 2 and tiny["r"] < 0.07, tiny)
        return f"radius {a['r']:.2f}, {big['r']:.2f} with open arms, {tiny['r']:.2f} m with the hands together"
    check("globe by hand: two palms", held, pg)

    def pinch():
        D.js(pg, "dev.hands.left.position.set(-.3, 1.0, -.2); dev.hands.left.quaternion.set(0, 0, 0, 1); dev.hands.right.quaternion.set(0, 0, 0, 1)")
        pg.wait_for_timeout(900)
        D.js(pg, "p => dev.hands.right.position.set(p[0] + .06, 1.6 + p[1], p[2] + .1)", D.js(pg, NOW)["at"])
        pg.wait_for_timeout(300)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(400)
        a = D.js(pg, NOW)
        expect(a["held"] == 1, a)
        expect(not D.js(pg, "[0, 1].some(i => __vr.powers.uses(i))"), "the wrist stays shut with one hand on the globe")
        D.js(pg, "(() => { const p = dev.hands.right.position; p.set(p.x - .2, p.y, p.z); })()")
        pg.wait_for_timeout(700)
        z = D.js(pg, NOW)
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(300)
        expect(a["at"][0] - z["at"][0] > 0.12 and D.js(pg, NOW)["held"] == 0, (a["at"], z["at"]))
        return "a pinch near it carries it"
    check("globe by hand: one pinch", pinch, pg)

    def parks():
        before = D.js(pg, "hash()")
        D.js(pg, "dev.hands.right.position.set(.25, 1.3, -.3)")  # out of the globe, as one does to reach for the bar
        put_down(pg, 1)
        point_at(pg, 0)
        D.pull(pg)
        pg.wait_for_function("__vr.S.power === 'globe' && !__vr.app.things.length")
        pg.wait_for_timeout(900)
        put_down(pg, 1)
        point_at(pg, 0)
        D.pull(pg, hold=900)
        pg.wait_for_function("!__vr.app.things.length")
        expect(not D.js(pg, "__vr.S.power") and D.js(pg, "hash()") == before, "holding took it instead")
        D.quiet(pg)
        return "a pinch takes it, a long pinch puts it away"
    check("globe by hand: set down, take, put away", parks, pg)
    pg.context.close()
