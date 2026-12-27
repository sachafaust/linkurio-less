"""The settings board and what is behind it: every setting is changed with the real inputs and must show at once."""
import run_vr_desk_tests as D
from run_vr2_tests import check, empty_spot, expect
from vr_powers import wheel as W

PREF = "k => __vr.store.prefs()[k]"
PLACES = """() => { const f = n => { const p = __vr.ui.panel(n); return p.visible && p.pw ? { ...p.where, half: p.ph / 36 * p.where.fit / 2, wide: p.pw / 36 * p.where.fit / 2 } : null; }; return { top: f('top'), strip: f('strip'), settings: f('settings'), toolbar: f('toolbar'), zoom: f('zoom') }; }"""


def near(a, b, by):
    return abs(a - b) <= by


def pref(pg, key):
    return D.js(pg, PREF, key)


def board(pg):
    D.dialog(pg, "settings")
    D.settle(pg)


def leave(pg):
    D.press(pg, "settings", "close")
    D.wait_open(pg, "settings", False)
    D.settle(pg)


def slide(pg, key, start, end, side="right"):
    """Takes the handle of a setting and moves it, both as parts of its row."""
    at = "([id, k]) => { const p = __vr.ui.panel('settings'), z = p.zone(id), v = p.at(z.x + z.w * k, z.y + z.h * 0.7).applyMatrix4(p.mesh.matrixWorld); return v.toArray(); }"
    D.aim(pg, D.js(pg, at, [key, start]), side)
    pg.wait_for_timeout(200)
    D.js(pg, "s => trigger(s, 1)", side)
    pg.wait_for_timeout(120)
    for i in range(1, 7):
        D.aim(pg, D.js(pg, at, [key, start + (end - start) * i / 6]), side)
        pg.wait_for_timeout(60)
    held = pref(pg, key)
    D.js(pg, "s => trigger(s, 0)", side)
    pg.wait_for_timeout(200)
    return held


def use(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"

    def all_in_view():
        board(pg)
        D.shot(pg, f"settings-{who}")
        D.readable(pg, "settings")
        expect(D.js(pg, "!__vr.ui.panel('settings').canScroll"), "it scrolls")
        for key in ("single", "wheel", "fetch", "pinOnDrag", "follow", "incremental", "hideFiltered", "minimap", "reduceMotion", "snapTurn", "sound", "haptics", "mirror"):
            was = pref(pg, key)
            for want in (not was, was):
                D.press(pg, "settings", key)
                D.settle(pg)
                expect(pref(pg, key) == want, (key, want))
        for which, want in (("flat", [True, False]), ("off", [False, False]), ("cuff", [True, True])):
            D.press(pg, "settings", "wrist/" + which)
            D.settle(pg)
            expect([pref(pg, "wrist"), pref(pg, "cuff")] == want, (which, pref(pg, "wrist"), pref(pg, "cuff")))
        leave(pg)
        return "thirteen switches, on and off, and what is on the wrist"
    check(f"settings by {who}: every switch", all_in_view, pg)

    def numbers():
        board(pg)
        seen = {}
        for key, most in (("turnSpeed", 2.5), ("moveSpeed", 2.5), ("holdMs", 1200), ("labelSize", 1.6), ("volume", 2), ("panelSee", 0.7)):
            made = pref(pg, key)
            D.press(pg, "settings", key + "/+")
            expect(pref(pg, key) > made, key)
            D.press(pg, "settings", key + "/made")
            expect(pref(pg, key) == made, key)
            held = slide(pg, key, 0.4, 1)
            expect(held == most and pref(pg, key) == most, (key, held, pref(pg, key)))
            seen[key] = held
            if key == "panelSee":
                D.settle(pg)
                D.shot(pg, f"settings-changed-{who}")
            D.press(pg, "settings", key + "/made")
            expect(pref(pg, key) == made, key)
        leave(pg)
        return seen
    check(f"settings by {who}: plus, the handle, and back", numbers, pg)

    def panels():
        board(pg)
        was, was_ = D.js(pg, PLACES), D.js(pg, '__vr.store.prefs()')
        for key, end in (("panelHeight", 1), ("panelSize", 1), ("panelDist", 1), ("panelSee", 0.86)):
            held = slide(pg, key, 0.5 if key != "panelSee" else 0.1, end)
            expect(held != was_[key], (key, held))
        D.settle(pg)
        now = D.js(pg, PLACES)
        for k in ("az", "el", "dist", "fit"):
            expect(near(now["settings"][k], was["settings"][k], 0.001), "the board itself moved")
        expect(near(now["strip"]["el"], was["strip"]["el"] * 1.25 + 10, 0.2) and near(now["strip"]["dist"], was["strip"]["dist"] * 1.3, 0.01) and near(now["strip"]["fit"], was["strip"]["fit"] * 1.25, 0.01), (was["strip"], now["strip"]))
        leave(pg)
        D.shot(pg, f"panels-large-{who}")
        D.press(pg, "toolbar", "filters")
        D.wait_open(pg, "filters")
        D.settle(pg)
        D.shot(pg, f"panels-large-open-{who}")
        D.press(pg, "toolbar", "filters")
        D.settle(pg)
        D.press(pg, "top", "menu")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        D.settle(pg)
        D.shot(pg, f"panels-large-menu-{who}")
        D.press(pg, "menu", "settings")
        D.wait_open(pg, "settings")
        D.settle(pg)
        for key in ("panelHeight", "panelSize", "panelDist"):
            slide(pg, key, 0.5, 0)
        leave(pg)
        D.shot(pg, f"panels-small-{who}")
        D.press(pg, "top", "menu")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        D.settle(pg)
        D.press(pg, "menu", "settings")
        D.wait_open(pg, "settings")
        D.settle(pg)
        D.press(pg, "settings", "made")
        D.wait_open(pg, "confirm")
        D.settle(pg)
        D.press(pg, "confirm", "ok")
        D.settle(pg)
        expect(D.js(pg, "JSON.stringify(__vr.store.madePrefs()) === JSON.stringify(Object.fromEntries(Object.keys(__vr.store.madePrefs()).map(k => [k, __vr.store.prefs()[k]])))"), D.js(pg, "__vr.store.prefs()"))
        leave(pg)
        end = D.js(pg, PLACES)
        expect(near(end["strip"]["fit"], 1, 0.001) and near(end["top"]["dist"], 1.02, 0.001), end)
        return "largest and smallest, and the way back from both"
    check(f"settings by {who}: the panels at their extremes", panels, pg)

    def choose():
        board(pg)
        D.press(pg, "settings", "wheelKeys")
        D.settle(pg)
        D.shot(pg, f"settings-wheel-{who}")
        D.readable(pg, "settings")
        D.press(pg, "settings", "slot/2")
        D.press(pg, "settings", "use/help")
        D.press(pg, "settings", "slot/0")
        D.press(pg, "settings", "use/undo")
        D.settle(pg)
        expect(pref(pg, "wheelKeys") == ["undo", "search", "help", "filters", "focus", "home", "model", "settings"], pref(pg, "wheelKeys"))
        D.press(pg, "settings", "all")
        D.press(pg, "settings", "wristKeys")
        D.settle(pg)
        D.shot(pg, f"settings-wrist-{who}")
        D.press(pg, "settings", "slot/3")
        D.press(pg, "settings", "use/photo")
        expect(pref(pg, "wristKeys") == ["undo", "filters", "powers", "photo"], pref(pg, "wristKeys"))
        leave(pg)
        W.hold(pg)
        W.opened(pg)
        expect(D.js(pg, W.WHEEL)["labels"][:3] == ["Undo", "Search", "Help"], D.js(pg, W.WHEEL))
        W.point(pg, 9, 0)
        W.let_go(pg)
        D.wait_open(pg, "help")
        D.press(pg, "help", "close")
        D.settle(pg)
        board(pg)
        D.press(pg, "settings", "wheelKeys")
        D.press(pg, "settings", "list-made")
        expect(pref(pg, "wheelKeys")[0] == "search", pref(pg, "wheelKeys"))
        leave(pg)
        return "two places, one swap, and the wheel shows it"
    check(f"settings by {who}: what the wheel and the wrist hold", choose, pg)
    pg.context.close()


def check_controller(b, url):
    use(b, url, False)


def check_hand(b, url):
    use(b, url, True)


def check_stick(b, url):
    pg = D.page(b, url)

    def turn(value, ms=400):
        y0 = D.js(pg, "__vr.space.goal().yaw")
        D.js(pg, "x => dev.controllers.right.updateAxes('thumbstick', x, 0)", value)
        pg.wait_for_timeout(ms)
        D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        pg.wait_for_timeout(500)
        return abs(D.js(pg, "__vr.space.goal().yaw") - y0)

    def speeds():
        D.aim(pg, empty_spot(pg))
        a = turn(1)
        D.run(pg, "pref", key="turnSpeed", value=2.5)
        b_ = turn(1)
        D.run(pg, "pref", key="turnSpeed", value=1)
        expect(a > 0.05 and 1.7 < b_ / a < 3.6, (a, b_))
        D.run(pg, "pref", key="snapTurn", value=True)
        steps = [round(turn(v, ms) * 57.2958, 1) for v, ms in ((1, 300), (-1, 900), (0.4, 300))]
        D.run(pg, "pref", key="reduceMotion", value=True)
        steps.append(round(turn(1) * 57.2958, 1))
        D.run(pg, "pref", key="reduceMotion", value=False)
        D.run(pg, "pref", key="snapTurn", value=False)
        expect(steps == [30, 30, 0, 30], steps)
        return f"x{b_ / a:.1f} at the most, steps of {steps}"
    check("settings: turn speed and turning in steps", speeds, pg)

    def hold():
        D.run(pg, "pref", key="holdMs", value=300)
        W.hold(pg, ms=500)
        expect(D.js(pg, W.WHEEL)["open"], "0.3 s is not enough")
        W.point(pg, 0, 0)
        W.let_go(pg)
        D.run(pg, "pref", key="holdMs", value=1200)
        W.hold(pg, ms=800)
        expect(not D.js(pg, W.WHEEL)["open"], "0.8 s of 1.2 s opened it")
        W.let_go(pg)
        D.run(pg, "pref", key="holdMs", value=600)
        return "0.3 s and 1.2 s"
    check("settings: hold time", hold, pg)

    def rooms():
        D.run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy")
        D.settle(pg)
        W.hold(pg)
        W.opened(pg)
        W.point(pg, -7, 7)
        W.let_go(pg)
        D.wait_open(pg, "settings")
        D.settle(pg)
        D.shot(pg, "settings-model")
        for key in ("hideFiltered", "snapTurn"):
            D.press(pg, "settings", key)
            D.settle(pg)
        expect(D.js(pg, "__vr.S.room") == "model" and pref(pg, "snapTurn"), "the room")
        leave(pg)
        D.aim(pg, empty_spot(pg))
        step = round(turn(1) * 57.2958, 1)
        expect(step == 30, step)
        D.run(pg, "pref", key="snapTurn", value=False)
        D.run(pg, "pref", key="hideFiltered", value=False)
        D.run(pg, "model.close")
        D.settle(pg)
        D.run(pg, "theme")
        board(pg)
        D.shot(pg, "settings-light")
        leave(pg)
        D.run(pg, "theme")
        D.quiet(pg)
        return "from the wheel in the data model; steps on the wall too"
    check("settings: in both rooms", rooms, pg)
    pg.context.close()
