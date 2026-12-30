"""Gravity well: it sags at once, a pull and a press, the second well, the wrist and the keys for its reach, and that all goes home."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, rest_hands, tap_node

ST = "__vr.powers.on.state()"
COUNT = "() => { let s = __vr.wheel.parts()[0]; while (s?.parent) s = s.parent; let n = 0; const go = x => { if (x.name === 'ui') return; n++; x.children.forEach(go); }; go(s); return n; }"  # the panels are made when they are shown first
PULL = """([side, dy]) => new Promise(done => { const p = input(side).position, y = p.y, t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 700); p.y = y + dy * k; if (k >= 1) { clearInterval(t); done(); } }, 8); })"""
TWIST = """([side, by]) => new Promise(done => { const c = input(side).quaternion, b = [c.x, c.y, c.z, c.w], t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 900), s = Math.sin(by * k / 2), w = Math.cos(by * k / 2), [x, y, z, q] = b;
  c.set(x * w + y * s, y * w - x * s, z * w + q * s, q * w - z * s); if (k >= 1) { clearInterval(t); done(); } }, 8); })"""


def start(pg, name="gravity"):
    D.run(pg, "power", name=name)
    pg.wait_for_function(f"__vr.S.power === '{name}'")


def things(pg, name="gravity"):
    """What is in the scene when the skill has been there once, with its bar."""
    start(pg, name)
    pg.wait_for_timeout(1500)
    D.run(pg, "power")
    D.settle(pg)
    pg.wait_for_timeout(500)
    return D.js(pg, COUNT)


def calm(pg):
    pg.wait_for_function(f"{ST}.asleep", timeout=20000)
    pg.wait_for_timeout(500)


def gone(pg, before, count):
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    pg.wait_for_function("!__vr.S.moving", timeout=5000)
    expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"), "not all are home")
    expect(D.js(pg, "hash()") == before, "the document changed")
    now = D.js(pg, COUNT)
    expect(now == count, f"{now - count} things are left in the scene")


def other(pg, side="right"):
    """A node with links that can be pointed at and pulls nothing yet."""
    i = D.js(pg, f"o => {{ const s = {ST}, G = __vr.S.G, n = G.nodes.map(() => 0); for (const c of G.curves) if (![G.nodes[c.a], G.nodes[c.b]].some(x => /Account$/.test(x.category))) {{ n[c.a]++; n[c.b]++; }} return __vr.pickable(o).filter(i => !s.wells.some(w => w.i === i) && !/Account$/.test(G.nodes[i].category)).sort((a, b) => n[b] - n[a])[0] ?? -1; }}", RIGHT)
    expect(i >= 0, "no node to point at")
    return i


def well(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), things(pg)

    def begins():
        start(pg)
        calm(pg)
        D.shot(pg, f"gravity-0-{who}")
        s = D.js(pg, ST)
        expect(len(s["wells"]) == 1 and 0.3 < s["wells"][0]["p"] < 0.9 and len(s["top"]) == 5 and len(s["notes"]) == 6, s)
        expect(all(a >= b - 1e-6 for a, b in zip(s["share"], s["share"][1:])) and s["depth"][0] > 0.2, s)
        return f"it sags by itself: {s['notes'][1]} weighs most"
    check(f"gravity: something to see at once, by {who}", begins, pg)

    def pulls():
        i = other(pg)
        D.T.aim_node(pg, i)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(150)
        D.js(pg, PULL, ["right", -0.16])
        pg.wait_for_function(f"{ST}.held === 1")
        pg.wait_for_timeout(500)
        s = D.js(pg, ST)
        expect(len(s["wells"]) == 1 and s["wells"][0]["i"] == i and s["wells"][0]["p"] > 0.35, s)
        deep = s["wells"][0]["p"]
        expect(D.js(pg, "__vr.powers.uses(0) || __vr.powers.uses(1)"), "the hand is not said to be busy")
        D.js(pg, TWIST, ["right", -0.45])
        pg.wait_for_timeout(200)
        expect(D.js(pg, ST)["level"] == s["level"], "a wrist that only turns along sets the reach")
        D.js(pg, TWIST, ["right", -0.95])
        pg.wait_for_timeout(200)
        t = D.js(pg, ST)
        expect(t["level"] != s["level"], ("the wrist does not set the reach", s["level"], t["level"]))
        D.shot(pg, f"gravity-1-{who}")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{ST}.held === 0")
        rest_hands(pg)
        calm(pg)
        expect(D.js(pg, ST)["wells"][0]["i"] == i, "it did not stay")
        return f"pulled down by {deep:.2f}, the wrist takes the reach from {s['level']} to {t['level']}"
    check(f"gravity: pull a node down by {who}", pulls, pg)

    def two():
        i = other(pg, "left")
        tap_node(pg, i)
        rest_hands(pg)
        calm(pg)
        s = D.js(pg, ST)
        expect(len(s["wells"]) == 2 and abs(s["wells"][0]["u"] - s["wells"][1]["u"]) > s["size"], s)
        for _ in range(2):
            if zone_off(pg, "more"):
                break
            D.press(pg, "power", "more")
        calm(pg)
        D.shot(pg, f"gravity-2-{who}")
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        expect("both" in text, text)
        D.js(pg, "i => __vr.run({ cmd: 'hide', args: { ids: [__vr.id(i)] } })", i)
        pg.wait_for_function(f"{ST}.wells.length === 1 && !{ST}.wells.some(w => w.i === {i})", timeout=5000)  # what is hidden pulls no more
        D.js(pg, "void __vr.run({ cmd: 'undo' })")
        pg.wait_for_function(f"!__vr.S.G.hidden[{i}]")
        D.press(pg, "power", "clear")
        calm(pg)
        expect(not D.js(pg, ST)["wells"], "a well is left")
        D.press(pg, "power", "close")
        gone(pg, before, count)
        D.quiet(pg)
        return f"{len(s['both'])} matter to both, then flat, then as before"
    check(f"gravity: two wells and the keys by {who}", two, pg)
    pg.context.close()


def zone_off(pg, key):
    return D.zone(pg, "power", key)["off"]


def check_gravity(b, url):
    well(b, url, False)


def check_gravity_hand(b, url):
    well(b, url, True)


def check_gravity_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        calm(pg)
        i = other(pg)
        x, y = D.js(pg, "i => { const v = __vr.world(i).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", i)
        pg.mouse.move(x, y)
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.mouse.move(x, y + 130, steps=12)
        pg.wait_for_timeout(500)
        p = D.js(pg, ST)["wells"][0]
        D.shot(pg, "gravity-mouse")
        pg.mouse.up()
        expect(p["i"] == i and p["p"] > 0.3, p)
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        D.quiet(pg)
        return f"dragged down by {p['p']:.2f}"
    check("gravity: the mouse", mouse, pg)
    pg.context.close()
