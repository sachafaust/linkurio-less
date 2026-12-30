"""Data rain: the columns, picking one and several, the next property, flying home lit, and keeping them. By controller, bare hand and mouse."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, aim, check, expect, pull, rest_hands

ON = "__vr.powers.on"
ST = "(({ axis, axes, bins, range, out, down, falling, far }) => ({ axis, axes, bins, range, out, down, falling, far }))(__vr.powers.on.state())"
KIDS = "(() => { let r = __vr.ui.group; while (r.parent) r = r.parent; let g = null; r.traverse(o => { if (o.name === 'nodes') g = o.parent; }); return [r.children.length, g.children.length]; })()"  # what stands in the scene and in the graph
THROW = """([side, way]) => new Promise(done => { const p = input(side).position, y = p.y, t0 = performance.now(); const t = setInterval(() => { const k = (performance.now() - t0) / 1000; p.y = y + way * 2.4 * Math.min(k, 0.18); if (k > 0.2) { clearInterval(t); done(); } }, 5); })"""

LOWER = """([side, by]) => new Promise(done => { const p = input(side).position, y = p.y, t0 = performance.now(); const t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 500); p.y = y + by * k * k * (3 - 2 * k); if (k >= 1) { clearInterval(t); setTimeout(done, 100); } }, 5); })"""


def start(pg):
    rest_hands(pg)
    D.run(pg, "power", name="rain")
    pg.wait_for_function("__vr.S.power === 'rain'")


def lands(pg):
    pg.wait_for_function("(() => { const s = __vr.powers.on.state(); return s.down && !s.falling && s.far < 0.01; })()", timeout=30000)
    pg.wait_for_timeout(200)


def back(pg):
    pg.wait_for_function("Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3", timeout=15000)


def middle(pg, k):
    return D.js(pg, "k => __vr.powers.on.state().middle(k)", k)


def rain(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, kids = D.js(pg, "hash()"), D.js(pg, KIDS)

    def falls():
        start(pg)
        pg.wait_for_timeout(900)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-rain-1-{who}.png"))
        lands(pg)
        D.shot(pg, f"rain-2-{who}")
        s = D.js(pg, ST)
        n = D.js(pg, "__vr.S.G.nodes.filter((d, i) => !__vr.S.G.hidden[i] && d.kind !== 'hub').length")
        expect(s["axis"] == "links" and sum(x["n"] for x in s["bins"]) == n and s["out"], s)
        text = D.ops(pg, "power")
        expect(("far above the rest" in text or "far out" in text) and "on your canvas" in text.lower(), text)
        return f"{n} nodes in {len(s['bins'])} columns, {len(s['out'])} far out"
    check(f"rain: starts at once with the links, {who}", falls, pg)

    def picks():
        aim(pg, middle(pg, 1))
        pg.wait_for_timeout(250)
        pull(pg)
        s = D.js(pg, ST)
        expect(s["range"] == [1, 1], s["range"])
        aim(pg, middle(pg, 2))
        pg.wait_for_timeout(200)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(150)
        for k in range(1, 13):
            a, z = middle(pg, 2), middle(pg, 4)
            aim(pg, [a[c] + (z[c] - a[c]) * k / 12 for c in range(3)])
            pg.wait_for_timeout(30)
        pg.wait_for_timeout(150)
        D.shot(pg, f"rain-3-{who}")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(150)
        s = D.js(pg, ST)
        expect(s["range"] == [2, 4], s["range"])
        want = sum(x["n"] for x in s["bins"][2:5])
        expect(f"{want} nodes, " in D.ops(pg, "power"), D.ops(pg, "power"))
        lit = D.js(pg, "__vr.masks().halo.reduce((a, b) => a + (b ? 1 : 0), 0)")
        expect(lit == want, (lit, want))
        D.press(pg, "power", "home", "left")
        back(pg)
        D.shot(pg, f"rain-4-{who}")
        expect(D.js(pg, "__vr.masks().halo.reduce((a, b) => a + (b ? 1 : 0), 0)") == want, "they do not stay lit")
        D.press(pg, "power", "home", "left")
        lands(pg)
        return f"one column, then {want} nodes in three, home and back"
    check(f"rain: pick columns by {who}", picks, pg)

    def throws():
        rest_hands(pg)
        if hand:
            D.js(pg, "dev.hands.right.poseId = 'fist'")
        else:
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        pg.wait_for_timeout(400)
        expect(not D.js(pg, "[0, 1].some(i => __vr.powers.uses(i))"), "a closed hand that rests cannot turn its wrist to the way out")
        D.js(pg, LOWER, ["right", -0.45])  # an arm that is only lowered and raised
        D.js(pg, LOWER, ["right", 0.45])
        expect(D.js(pg, "(s => s.axis === 'links' && s.down)(__vr.powers.on.state())"), "an arm that is only lowered throws them")
        D.js(pg, THROW, ["right", -1])
        pg.wait_for_function("__vr.powers.on.state().axis !== 'links'", timeout=4000)
        lands(pg)
        a = D.js(pg, ST)["axis"]
        D.js(pg, "([r]) => input('right').position.set(...r)", [RIGHT])
        pg.wait_for_timeout(1000)
        D.js(pg, THROW, ["right", 1])
        pg.wait_for_function("!__vr.powers.on.state().down", timeout=4000)
        if hand:
            D.js(pg, "dev.hands.right.poseId = 'default'")
        else:
            D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        back(pg)
        D.press(pg, "power", "home", "left")
        lands(pg)
        return f"down: {a}, up: home"
    check(f"rain: a closed hand throws them down and up, {who}", throws, pg)

    def others():
        seen = []
        for _ in D.js(pg, ST)["axes"]:
            D.press(pg, "power", "next", "left")
            lands(pg)
            s = D.js(pg, ST)
            seen.append(s["axis"])
            D.shot(pg, f"rain-by-{s['axis'].replace(':', '-')}-{who}")
        expect(sorted(set(seen)) == sorted(D.js(pg, ST)["axes"]), seen)
        aim(pg, middle(pg, 0))
        pg.wait_for_timeout(250)
        pull(pg)
        n = D.js(pg, "__vr.masks().halo.reduce((a, b) => a + (b ? 1 : 0), 0)")
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == n and n, n)
        D.run(pg, "select.clear")
        expect(D.js(pg, "hash()") == before, "the graph changed")
        expect(D.js(pg, KIDS) == kids, ("something is left in the scene", D.js(pg, KIDS), kids))
        D.quiet(pg)
        return ", ".join(seen)
    check(f"rain: every property, and keep, by {who}", others, pg)
    pg.context.close()


def check_rain(b, url):
    rain(b, url, False)


def check_rain_hand(b, url):
    rain(b, url, True)


def check_rain_flat(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        D.run(pg, "power", name="rain")
        lands(pg)
        p = D.js(pg, "async () => { const T = await import('three'), v = new T.Vector3(...__vr.powers.on.state().middle(1)).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }")
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("__vr.powers.on.state().range?.[0] === 1")
        D.shot(pg, "rain-flat")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        back(pg)
        D.quiet(pg)
        return "a click picks a column"
    check("rain: by mouse", mouse, pg)
    pg.context.close()
