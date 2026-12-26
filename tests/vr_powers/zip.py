"""The zip line: the graph grown, the ride along a link by controller and by hand, the way back, the view from outside, and no motion when that is asked for."""
import math

import run_vr_desk_tests as D
from run_vr2_tests import check, expect

Z = "__vr.powers.on"
# every ride: how the wearer's place and the yaw of the graph changed from frame to frame
WATCH = "window.track = []; (function f() { const p = __vr.powers.on; if (p?.riding) track.push([performance.now(), ...__vr.view.pos.toArray(), __vr.view.yaw, __vr.view.pitch, __vr.view.scale]); if (!window.trackOff) setTimeout(f, 15); })()"


def start(pg):
    D.press(pg, "top", "powers")
    D.wait_open(pg, "powers")
    D.press(pg, "powers", "power/zip")
    pg.wait_for_function(f"__vr.S.power === 'zip' && {Z}.here >= 0")
    pg.wait_for_function(f"{Z}.signs.length > 0")
    pg.wait_for_timeout(1000)


def to_sign(pg, side="right"):
    """Points at the highest sign, which nothing covers. Gives the node it leads to."""
    to = D.js(pg, f"s => {{ const x = {Z}.signs.sort((a, b) => b.at[1] - a.at[1])[0]; aim(s, ...x.at); return x.to; }}", side)
    pg.wait_for_timeout(450)
    expect(D.js(pg, f"{Z}.aim") == to, f"the ray is on {to} but {D.js(pg, f'{Z}.aim')} is meant")
    return to


def arrive(pg, to):
    pg.wait_for_function(f"n => !{Z}.riding && {Z}.here === n", arg=to, timeout=20000)
    pg.wait_for_timeout(1300)


def check_zip(b, url):
    pg = D.page(b, url)
    st = {}

    def start():
        st["hash"] = D.js(pg, "hash()")
        start(pg)
        i = D.js(pg, "(() => { const p = __vr.powers.on, d = Array.from(p.field.deg), w = nodeWorld(p.here); return { here: p.here, most: Math.max(...d), deg: d[p.here], signs: p.signs.length, away: Math.hypot(w[0], w[2]), up: 1.6 - w[1], scale: __vr.view.scale, near: p.near(p.here), to: p.signs.map(s => s.to) }; })()")
        expect(i["deg"] == i["most"] and i["signs"] <= 8 and set(i["to"]) <= set(i["near"]), i)
        expect(0.7 < i["away"] < 1.4 and 0 < i["up"] < 0.6, i)
        st["here"] = i["here"]
        D.shot(pg, "zip-start")
        return f"{i['deg']} links, {i['signs']} signs, the node is {i['away']:.2f} m away and {i['up'] * 100:.0f} cm below the eyes"
    check("zip: it starts beside the busiest node", start, pg)

    def rides():
        to = to_sign(pg)
        D.js(pg, WATCH)
        D.pull(pg, hold=60)
        D.shot(pg, "zip-ride")
        arrive(pg, to)
        t = D.js(pg, "track")
        expect(len(t) > 5, "no ride")
        for k in (4, 5, 6):
            expect(max(x[k] for x in t) - min(x[k] for x in t) < 1e-6, f"the view turned or grew ({k})")
        a, z = t[0], t[-1]
        way = math.dist(a[1:4], z[1:4])
        off = max(abs((x[1] - a[1]) * (z[3] - a[3]) - (x[3] - a[3]) * (z[1] - a[1])) / max(way, 1e-6) for x in t)
        expect((z[0] - a[0]) < 4300 and off < 0.02, f"{z[0] - a[0]:.0f} ms, {off:.3f} m beside the line")
        near = D.js(pg, f"n => {{ const p = {Z}; return p.near(n).map(j => {{ const w = nodeWorld(j); return Math.abs(Math.atan2(w[0], -w[2])) * 57.3; }}); }}", to)
        expect(min(near) < 72, f"every link is behind the wearer: {near}")
        D.shot(pg, "zip-there")
        st["to"] = to
        return f"{way:.0f} m in {(z[0] - a[0]) / 1000:.1f} s, straight, without a turn"
    check("zip: the trigger on a sign rides to that node", rides, pg)

    def back():
        D.press(pg, "power", "back")
        arrive(pg, st["here"])
        expect(D.js(pg, "!!__vr.ui.panel('power').zone('back').off"), "Back is still offered at the first stop")
        return "to the first stop"
    check("zip: Back", back, pg)

    def leans():
        d = D.js(pg, f"(() => {{ const p = {Z}, w = p.signs[0].at, c = dev.controllers.right; aim('right', 0, 6, -1); return Math.atan2(w[0] - c.position.x, -(w[2] - c.position.z)); }})()")
        pg.wait_for_timeout(300)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(450)
        for _ in range(8):
            D.js(pg, "a => { const p = dev.controllers.right.position; p.set(p.x + Math.sin(a) * .025, p.y, p.z - Math.cos(a) * .025); }", d)
            pg.wait_for_timeout(40)
        pg.wait_for_function(f"{Z}.riding")
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"!{Z}.riding", timeout=20000)
        expect(D.js(pg, f"{Z}.here") in D.js(pg, f"n => {Z}.near(n)", st["here"]), "it went to a node without a link")
        return "holding the trigger and moving the hand that way"
    check("zip: leaning into a link", leans, pg)

    def above():
        D.press(pg, "power", "above")
        pg.wait_for_function(f"{Z}.above")
        pg.wait_for_timeout(700)
        expect(D.js(pg, "__vr.view.scale") < 0.2, "it is not a model")
        D.shot(pg, "zip-above")
        D.press(pg, "power", "down")
        pg.wait_for_function(f"!{Z}.above")
        pg.wait_for_timeout(700)
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == st["hash"], "the graph changed")
        D.quiet(pg)
        return "and down again, then closed without a trace"
    check("zip: from outside", above, pg)
    pg.context.close()


def check_zip_hand(b, url):
    pg = D.page(b, url, hand=True)

    def rides():
        start(pg)
        to = to_sign(pg)
        D.pull(pg, hold=90)
        arrive(pg, to)
        D.quiet(pg)
        return "a pinch on a sign rides there"
    check("zip by hand: a pinch", rides, pg)
    pg.context.close()


def check_zip_still(b, url):
    pg = D.page(b, url)

    def jumps():
        D.run(pg, "pref", key="reduceMotion", value=True)
        start(pg)
        D.js(pg, WATCH)
        to = to_sign(pg)
        D.pull(pg, hold=60)
        arrive(pg, to)
        expect(not D.js(pg, "track.length"), "it rode")
        return "a dark moment in place of the ride"
    check("zip: reduced motion", jumps, pg)
    pg.context.close()
