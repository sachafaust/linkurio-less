"""The light blade: swings and drawn cuts by controller, by bare hand and by mouse, and that the graph never changes."""
import math

import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_key, tap_node

ST = "__vr.powers.on.state()"
# Brings the hand to one place without haste, and then to another in the time of `ms`.
SWING = """async ([side, from, to, ms, hold]) => { const go = async (a, b, ms) => { const t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); aim(side, ...a.map((v, i) => v + (b[i] - v) * k)); if (k === 1) break; await new Promise(r => setTimeout(r, 8)); } };
  const S = __vr.powers.on.state(), o = input(side).position; if (S.lit) { const n = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1], S.b[2] - S.a[2]); await go([o.x, o.y, o.z].map((v, i) => v + (S.b[i] - S.a[i]) / n * 1.6), from, 1300); } else aim(side, ...from); await new Promise(r => setTimeout(r, 350)); if (hold) { trigger(side, 1); await new Promise(r => setTimeout(r, 80)); }
  await go(from, to, ms); if (hold) { await new Promise(r => setTimeout(r, 60)); trigger(side, 0); await new Promise(r => setTimeout(r, 120)); } }"""


def start(pg):
    D.run(pg, "power", name="blade")
    pg.wait_for_function("__vr.S.power === 'blade' && __vr.powers.on.state().chosen >= 0")


def middle(pg, side="right"):
    """Two points left and right of the middle of the graph, at its depth."""
    return D.js(pg, "() => { const c = __vr.graphView, g = __vr.view, m = [g.pos.x, 1.5 + g.pos.y, g.pos.z]; return [[m[0] - 0.85, m[1] - 0.05, m[2]], [m[0] + 0.85, m[1] + 0.1, m[2]], m]; }")


# How far the blade is off the pointer in degrees and off its line in millimetres, on every frame while `move` runs: the most of each.
OFF = """async ([side, move]) => { const S = () => __vr.powers.on.state(), hyp = Math.hypot, out = { deg: 0, mm: 0, step: 0, turn: 0, n: 0, cut: 0 }; let go = true, was = null;
  const look = () => { const s = S(); if (s.lit && s.side === side) { const d = s.b.map((v, i) => v - s.a[i]), l = hyp(...d), r = s.ray, w = s.a.map((v, i) => v - r.o[i]), t = w.reduce((n, v, i) => n + v * r.d[i], 0), dot = d.reduce((n, v, i) => n + v / l * r.d[i], 0);
      out.n++; out.deg = Math.max(out.deg, Math.acos(Math.min(1, dot)) * 57.2958); out.mm = Math.max(out.mm, hyp(...w.map((v, i) => v - r.d[i] * t)) * 1000);
      if (was) out.step = Math.max(out.step, Math.acos(Math.min(1, d.reduce((n, v, i) => n + v / l * was[i], 0))) * 57.2958); was = d.map(v => v / l); } if (go) requestAnimationFrame(look); };
  requestAnimationFrame(look); const wait = ms => new Promise(r => setTimeout(r, ms)), o = input(side);
  if (move === 'still') await wait(500);
  if (move === 'swing') { const t0 = performance.now(); for (;;) { const k = (performance.now() - t0) / 260; if (k > 1) break; aim(side, -1.6 + 3.2 * k, 1.2 + 0.5 * k, -1.9); await wait(4); } await wait(200); }
  if (move === 'pinch') for (let i = 0; i < 3; i++) { trigger(side, 1); await wait(160); trigger(side, 0); await wait(160); }
  if (move === 'fist') for (const p of ['fist', 'open', 'fist']) { o.poseId = p; await wait(250); }
  go = false; await wait(40); return out; }"""


def in_line(pg, side, move, most=0.6, mm=6):
    s = D.js(pg, OFF, [side, move])
    expect(s["n"] > 3 and s["deg"] < most and s["mm"] < mm, f"{side}, {move}: {s}")
    if move != "swing":
        expect(s["step"] < 0.6, f"{side}, {move}: it jumps {s}")
    return f"{side} {move} {s['deg']:.2f}° {s['mm']:.0f} mm"


def check_blade(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def swings():
        start(pg)
        a, z, m = middle(pg)
        pg.wait_for_timeout(500)
        D.shot(pg, "blade-rest")
        D.js(pg, SWING, ["right", a, m, 2500, False])  # slowly: a look, not a swing
        expect(not D.js(pg, ST)["cut"], "a slow turn cuts")
        D.js(pg, "([s, a, z]) => { window.swung = (" + SWING + ")([s, a, z, 130, false]); }", ["right", a, z])
        pg.wait_for_timeout(1300 + 350 + 140)
        pg.screenshot(path=str(D.T.SHOTS / "desk-blade-swing.png"))
        D.js(pg, "swung")
        pg.wait_for_timeout(900)
        s = D.js(pg, ST)
        expect(len(s["cut"]) > 3 and s["lost"], (len(s["cut"]), len(s["lost"])))
        text = D.ops(pg, "power")
        expect(f"{len(s['cut'])} links cut" in text and "on your canvas" in text, text)
        hid = D.js(pg, "() => { const c = new Set(__vr.powers.on.state().cut); return __vr.S.G.curves.every((x, k) => !c.has(x.key) || __vr.masks().curveHidden[k]) && __vr.powers.on.state().lost.every(i => __vr.masks().dim[i]); }")
        expect(hid, "a cut link is drawn, or a lost node is not dark")
        D.shot(pg, "blade-cut")
        n = len(s["cut"])
        tap_key(pg, "left", "x")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        expect(not D.js(pg, ST)["lost"], "still lost after Mend")
        tap_key(pg, "left", "y")
        pg.wait_for_function("n => __vr.powers.on.state().cut.length === n", arg=n)
        expect(D.js(pg, "hash()") == before, "the document changed")
        return f"{n} links in one swing, {len(s['lost'])} nodes lost, X and Y take it back and forth"
    check("blade: a swing cuts, a slow turn does not", swings, pg)

    def draws():
        D.press(pg, "power", "mend")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        a, z, m = middle(pg)
        D.js(pg, SWING, ["right", [m[0], m[1] + 0.9, m[2]], [m[0], m[1] - 0.45, m[2]], 1800, True])  # slow, with the trigger held
        s = D.js(pg, ST)
        expect(s["cut"] and not s["dragging"], s)
        D.js(pg, SWING, ["right", a, [m[0] - 0.4, m[1], m[2]], 1500, True])
        t = D.js(pg, ST)
        pg.wait_for_timeout(700)
        D.press(pg, "power", "mend")
        expect(len(D.js(pg, ST)["cut"]) == len(s["cut"]) < len(t["cut"]), "Mend takes back one stroke")
        return f"{len(s['cut'])} links by a slow stroke, Mend takes the last stroke only"
    check("blade: the trigger draws a cut", draws, pg)

    def chooses():
        for _ in range(4):
            D.press(pg, "power", "mend")
        was = D.js(pg, ST)["chosen"]
        i = D.T.free_node(pg, f"i !== {was} && __vr.S.G.adj[i].length > 1")
        tap_node(pg, i)
        s = D.js(pg, ST)
        expect(s["chosen"] == i and not s["cut"], s)
        expect(D.T.sel(pg)["nodes"] == [D.T.nid(pg, i)], "its attributes are not there")
        name = D.js(pg, "i => __vr.style(__vr.S.nodes[i]).caption", i)
        expect(name[:5] in D.ops(pg, "power"), D.ops(pg, "power"))
        return "a press on a node chooses it"
    check("blade: the chosen node", chooses, pg)

    def keeps():
        a, z, m = middle(pg)
        D.js(pg, SWING, ["right", a, z, 130, False])
        pg.wait_for_timeout(900)
        lost = D.js(pg, "__vr.powers.on.state().lost.map(i => __vr.id(i))")
        expect(lost, "nobody is lost")
        D.press(pg, "power", "pick")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(sorted(D.T.sel(pg)["nodes"]) == sorted(lost), "another selection")
        expect(not D.js(pg, "[...__vr.masks().curveHidden].some((v, k) => v && !__vr.S.G.curveHidden[k])") and D.js(pg, "hash()") == before, "something of it stayed")
        D.shot(pg, "blade-kept")
        D.quiet(pg)
        return f"the {len(lost)} lost nodes are the selection, and every link is back"
    check("blade: Select the lost ones", keeps, pg)
    pg.context.close()


def check_blade_line(b, url):
    pg = D.page(b, url)

    def beam():
        out = []
        start(pg)
        for side in ("right", "left"):
            D.run(pg, "pref", key="mainHand", value=side)
            D.js(pg, "s => aim(s, 0.1, 1.9, -1.9)", side)
            pg.wait_for_timeout(500)
            out += [in_line(pg, side, m, 0.3, 2) for m in ("still", "swing", "pinch")]
            s = D.js(pg, ST)
            expect(math.dist(s["a"], s["grip"]["p"]) < 0.15, "it does not start in the hand")
            D.shot(pg, f"blade-line-{side}")
        D.run(pg, "pref", key="mainHand", value="right")
        pg.wait_for_timeout(300)
        return ", ".join(out)
    check("blade: by controller it is the beam", beam, pg)

    def sword():
        D.run(pg, "pref", key="blade", value="sword")
        out = []
        for turn in (0.0, 0.6):
            D.js(pg, "t => dev.controllers.right.quaternion.set(Math.sin(t / 2), 0, 0, Math.cos(t / 2))", turn)
            pg.wait_for_timeout(400)
            v = D.js(pg, "() => { const s = __vr.powers.on.state(), V = __vr.view.pos.constructor, q = s.grip.q, z = new V(0, 0, -1).applyQuaternion(new __vr.camera.quaternion.constructor(...q)), d = new V(...s.b).sub(new V(...s.a)).normalize(), r = new V(...s.ray.d); return [d.angleTo(z) * 57.3, d.angleTo(r) * 57.3]; }")
            expect(v[0] < 0.3 and v[1] > 20, v)
            out.append(round(v[1]))
        D.shot(pg, "blade-sword")
        D.run(pg, "pref", key="blade", value="pointer")
        pg.wait_for_timeout(300)
        in_line(pg, "right", "still", 0.3, 2)
        D.quiet(pg)
        return f"it stands on the handle, {out[0]} degrees above the beam, and the setting works at once"
    check("blade: like a sword", sword, pg)
    pg.context.close()


def check_blade_line_hand(b, url):
    pg = D.page(b, url, hand=True)

    def line():
        out = []
        for side in ("right", "left"):
            D.run(pg, "pref", key="mainHand", value=side)
            D.js(pg, "s => { dev.hands[s].poseId = 'open'; aim(s, 0.1, 1.7, -1.9); }", side)
            start(pg)
            pg.wait_for_timeout(1200)  # it learns the line while the hand is open
            D.js(pg, "s => { dev.hands[s].poseId = 'fist'; }", side)
            pg.wait_for_function("s => __vr.powers.on.state().lit && __vr.powers.on.state().side === s", arg=side)
            out += [in_line(pg, side, m) for m in ("still", "swing", "fist", "pinch", "still")]
            D.shot(pg, f"blade-line-hand-{side}")
            D.run(pg, "power")
            D.js(pg, "s => { dev.hands[s].poseId = 'default'; }", side)
            D.settle(pg)
        D.quiet(pg)
        return ", ".join(out)
    check("blade by hand: it lies on the line of the pointer, in both hands", line, pg)
    pg.context.close()


def check_blade_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(400)
        D.js(pg, "dev.hands.right.poseId = 'open'")
        pg.wait_for_timeout(700)
        expect(not D.js(pg, ST)["lit"], "an open hand holds a blade")
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function("__vr.powers.on.state().lit")
        pg.wait_for_timeout(500)
        D.shot(pg, "blade-fist")
        a, z, m = middle(pg)
        D.js(pg, SWING, ["right", a, z, 130, False])
        pg.wait_for_timeout(700)
        n = len(D.js(pg, ST)["cut"])
        expect(n > 3, n)
        D.shot(pg, "blade-fist-cut")
        D.js(pg, "dev.hands.right.poseId = 'default'")
        D.js(pg, SWING, ["right", [m[0], m[1] + 0.9, m[2]], [m[0], m[1] - 0.4, m[2]], 1500, True])
        more = len(D.js(pg, ST)["cut"])
        expect(more > n, "a pinch draws no cut")
        D.press(pg, "power", "mend")
        expect(len(D.js(pg, ST)["cut"]) == n, "Mend")
        D.press(pg, "power", "close")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{n} links by a fist, {more - n} by a pinch"
    check("blade: bare hands", fist, pg)
    pg.context.close()


def check_blade_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        before = D.js(pg, "hash()")
        start(pg)
        pg.mouse.move(400, 300)
        pg.mouse.down()
        pg.mouse.move(1000, 480, steps=12)
        D.shot(pg, "blade-mouse")
        pg.mouse.up()
        n = len(D.js(pg, ST)["cut"])
        expect(n, "the mouse cuts nothing")
        pg.keyboard.press("Control+z")
        pg.wait_for_function("!__vr.powers.on.state().cut.length")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{n} links"
    check("blade: the mouse", mouse, pg)
    pg.context.close()
