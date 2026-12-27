"""Shockwave: a press, a real punch and a thrust, the count of each hop, stopping it, and what it leaves. By controller and by bare hand."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, rest_hands, tap_empty, tap_node

WAVE = "__vr.powers.on.wave"
# A leaf with a few hops behind it: the wave is seen to run.
FAR = """() => import('/vr/powers.js').then(m => { const G = __vr.S.G, near = m.nearOf(G); let best = -1, most = -1; for (const i of __vr.pickable([0.22, 1.3, -0.3])) { const d = m.hops(near, [i]), top = Math.max(...d); const s = top * 10 + Math.min(9, near[i].length); if (near[i].length > 1 && s > most) { most = s; best = i; } } return best; })"""
# Moves a hand or controller in a straight line at a steady speed, one step per frame: { side, from, to, speed in m/s, aim }.
MOVE = """({ side, from, to, speed, aimAt }) => new Promise(done => { const o = input(side), far = gap(from, to); let at = null, last = performance.now(); o.position.set(...from); if (aimAt) aim(side, ...aimAt);
  const t = setInterval(() => { const now = performance.now(); at ??= now; const k = Math.min(1, (now - at) / 1000 * speed / far); o.position.set(...from.map((x, i) => x + (to[i] - x) * k)); if (k >= 1) { clearInterval(t); done(); } }, 4); })"""


def start(pg):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name="shockwave")
    pg.wait_for_function("__vr.S.power === 'shockwave'")
    pg.wait_for_timeout(300)


def over(pg):
    pg.wait_for_function(f"{WAVE} && {WAVE}.over", timeout=30000)


def punch(pg, i, side="right", far=False):
    """Goes at a node. far: from the shoulder, without coming near it."""
    w = D.js(pg, "i => nodeWorld(i)", i)
    head = [0, 1.6, 0]
    d = [w[k] - head[k] for k in range(3)]
    n = sum(x * x for x in d) ** 0.5
    a, b = ([0.2, 1.3, -0.2], None) if far else ([w[k] - d[k] / n * 0.55 for k in range(3)], [w[k] - d[k] / n * 0.02 for k in range(3)])
    if far:
        e = [w[k] - a[k] for k in range(3)]
        m = sum(x * x for x in e) ** 0.5
        b = [a[k] + e[k] / m * 0.45 for k in range(3)]
    D.js(pg, "([s, p, w]) => { input(s).position.set(...p); aim(s, ...w); }", [side, a, w])
    pg.wait_for_timeout(350)
    expect(not D.js(pg, WAVE), "a hand that is only found elsewhere hit something")
    D.js(pg, MOVE, {"side": side, "from": a, "to": b, "speed": 2.6})
    pg.wait_for_timeout(120)
    return a, b


def wave(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before = D.js(pg, "hash()")

    def press():
        start(pg)
        D.shot(pg, f"wave-0-{who}")
        i = D.js(pg, FAR)
        tap_node(pg, i)
        pg.wait_for_function(f"{WAVE}?.done >= 1")
        rest_hands(pg)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-wave-1-{who}.png"))
        pg.wait_for_function(f"{WAVE}.done >= 2")
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-wave-2-{who}.png"))
        over(pg)
        w = D.js(pg, f"(({{ start, done, max, counts, all }}) => ({{ start, done, max, counts, all }}))({WAVE})")
        want = D.js(pg, "async i => { const m = await import('/vr/powers.js'), d = m.hops(m.nearOf(__vr.S.G), [i]), n = []; for (const x of d) if (x >= 0) n[x] = (n[x] || 0) + 1; return n; }", i)
        expect(w["start"] == i and w["done"] == w["max"] and w["counts"] == want, (w, want))
        text = D.said(pg)
        expect("on your canvas" in text and str(sum(want[1:])) in text and f"in {w['max']} hop" in text, text)
        D.shot(pg, f"wave-3-{who}")
        lit = D.js(pg, "__vr.masks().dim.reduce((a, b) => a + (b ? 0 : 1), 0)")
        expect(lit == sum(want), (lit, want))
        return text
    check(f"shockwave: a press on a node by {who}", press, pg)

    def stops():
        D.press(pg, "power", "again")
        pg.wait_for_function(f"{WAVE}.done === 1 && !{WAVE}.over")
        if hand:  # the open hand of the emulator, held up with the palm away
            D.js(pg, "() => { const h = dev.hands.left; h.position.set(-0.2, 1.42, -0.45); h.quaternion.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2); }")
        else:
            tap_empty(pg, "left")
        over(pg)
        w = D.js(pg, f"(({{ done, max, at }}) => ({{ done, max, n: at.reduce((a, d) => a + (d >= 0 && d <= __vr.powers.on.wave.done ? 1 : 0), 0) }}))({WAVE})")
        expect(1 <= w["done"] < w["max"], w)
        pg.wait_for_timeout(300)
        D.shot(pg, f"wave-stopped-{who}")
        rest_hands(pg)
        D.press(pg, "power", "more")
        pg.wait_for_function(f"{WAVE}.done === {w['done'] + 1} && {WAVE}.over")
        return f"stopped after {w['done']} of {w['max']} hops, then one more"
    check(f"shockwave: stop it, one more hop, by {who}", stops, pg)

    def keep():
        n = D.js(pg, f"{WAVE}.at.reduce((a, d) => a + (d >= 0 && d <= {WAVE}.done ? 1 : 0), 0)")
        D.press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        got = len(D.js(pg, "__vr.sel().nodes"))
        expect(got == n and D.js(pg, "hash()") == before, (got, n))
        D.run(pg, "select.clear")
        return f"{got} nodes selected, the graph as before"
    check(f"shockwave: keep as selection by {who}", keep, pg)

    def fists():
        start(pg)
        if hand:
            D.js(pg, "() => { dev.hands.right.poseId = 'fist'; }")
            pg.wait_for_timeout(200)
        i = D.js(pg, FAR)
        way = punch(pg, i)
        pg.wait_for_function(WAVE, timeout=8000)
        hit = D.js(pg, f"{WAVE}.start")
        # The first node that the fist meets, which may stand before the one that it goes at.
        d = D.js(pg, "([a, b, i]) => { const p = nodeWorld(i), d = b.map((v, k) => v - a[k]), t = Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0))); return gap(p, a.map((v, k) => v + d[k] * t)); }", [*way, hit])
        expect(d < 0.2, f"it hit a node {d:.2f} m beside its way")
        pg.wait_for_timeout(500)
        D.shot(pg, f"wave-punch-{who}")
        over(pg)
        D.js(pg, "([r]) => { input('right').position.set(...r); }", [RIGHT])
        start(pg)
        punch(pg, i, far=True)
        pg.wait_for_function(WAVE, timeout=8000)
        expect(D.js(pg, f"{WAVE}.start") == i, "the thrust hit another node")
        if hand:
            D.js(pg, "() => { dev.hands.right.poseId = 'default'; }")
        start(pg)
        D.js(pg, MOVE, {"side": "right", "from": [0.2, 1.3, -0.2], "to": [0.25, 1.35, -0.6], "speed": 0.5})
        expect(not D.js(pg, WAVE), "a slow hand hit something")
        D.run(pg, "power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.quiet(pg)
        return "a punch that arrives, a thrust from afar, and nothing for a slow hand"
    check(f"shockwave: real punches by {who}", fists, pg)
    pg.context.close()


def check_shockwave(b, url):
    wave(b, url, False)


def check_shockwave_hand(b, url):
    wave(b, url, True)


def check_shockwave_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        D.run(pg, "power", name="shockwave")
        pg.wait_for_timeout(300)
        p = D.js(pg, """() => { const i = __vr.pickable()[0], w = __vr.world(i).project(__vr.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight, i]; }""")
        pg.mouse.move(p[0], p[1])
        pg.wait_for_timeout(200)
        pg.mouse.click(p[0], p[1])
        over(pg)
        D.shot(pg, "wave-flat")
        expect(D.js(pg, f"{WAVE}.start") == p[2], "another node")
        D.quiet(pg)
        return D.said(pg)
    check("shockwave: by mouse", mouse, pg)
    pg.context.close()
