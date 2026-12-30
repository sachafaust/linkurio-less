"""The menu of the left hand by discipline: tabs, the stick, a fingertip, the full list with its pins, and that the choice is remembered."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers import glove as Gl, wrist as W

js, run = D.js, D.run
IDS = ["powers", "science", "hunter", "engineer"]
ROW = "() => __vr.wear.board.powers.map(p => p.id)"
OPEN = "__vr.store.prefs().discipline"


def zones(pg):
    return js(pg, "() => Object.fromEntries(__vr.wear.board.zones.filter(z => /^(layout|undo)/.test(z.id)).map(z => [z.id, [z.x, z.y].map(Math.round)]))")


def tabs(b, url, hand):
    who = "hand" if hand else "controller"
    pg = Gl.start(b, url, hand)

    def each():
        W.look(pg)
        first = js(pg, ROW)
        expect(js(pg, OPEN) == "powers" and first == ["globe", "shockwave", "time", "blade", "web", "hole", "lens"], first)
        at = zones(pg)
        for d in IDS[1:] + IDS[:1]:
            W.key(pg, "tab/" + d)
            pg.wait_for_function("d => __vr.store.prefs().discipline === d && __vr.wear.board.tabs.find(t => t.on).id === d", arg=d)
            pg.wait_for_timeout(500)
            expect(zones(pg) == at, "a layout moved")
            Gl.shot(pg, f"tab-{d}-{who}", 500)
        W.key(pg, "tab/science")
        pg.wait_for_function("__vr.wear.board.powers.length === 7 && __vr.wear.board.powers[6].id === 'more'")
        return "four tabs, and nothing else moves"
    check(f"disciplines, {who}: the tabs", each, pg)

    def all_():
        W.key(pg, "start/more")
        pg.wait_for_function("__vr.wear.board.powers.at(-1).id === 'fewer'")
        expect(js(pg, ROW) == ["motif", "worlds", "shape", "onion", "fewer"], js(pg, ROW))
        pg.wait_for_timeout(500)
        Gl.shot(pg, f"tab-more-{who}", 500)
        W.key(pg, "start/fewer")
        pg.wait_for_function("__vr.wear.board.powers.at(-1).id === 'more'")
        W.key(pg, "start/more")
        pg.wait_for_function("__vr.wear.board.powers.at(-1).id === 'fewer'")
        W.key(pg, "tab/hunter")
        W.key(pg, "tab/science")
        pg.wait_for_function("__vr.wear.board.powers.at(-1).id === 'more'")
        W.down(pg)
        D.press(pg, "strip", "powers")
        D.wait_open(pg, "powers")
        D.settle(pg)
        D.shot(pg, f"disciplines-list-{who}")
        D.press(pg, "powers", "pin/onion")
        pg.wait_for_function("__vr.store.prefs().sciencePins.includes('onion')")
        expect(js(pg, "__vr.store.prefs().sciencePins") == ["faults", "gravity", "river", "rain", "ghosts", "onion"], js(pg, "__vr.store.prefs().sciencePins"))
        for d in ("hunter", "engineer", "powers"):
            D.press(pg, "powers", "tab/" + d)
            D.shot(pg, f"disciplines-list-{d}-{who}")
        D.press(pg, "powers", "tab/science")
        run(pg, "panel.close", name="powers")
        pg.wait_for_function("!__vr.ui.dialog()")
        W.look(pg)
        expect(js(pg, ROW) == ["faults", "gravity", "river", "rain", "ghosts", "onion", "more"], js(pg, ROW))
        W.down(pg)
        return "a pin puts it on the wrist, and the one chosen longest ago makes room"
    check(f"disciplines, {who}: the full list", all_, pg)

    def switch():
        W.look(pg)
        if hand:
            js(pg, """async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), o = dev.hands.right, J = (i, n) => { const v = new window.V3(); return __vr.hands.joint(i, n, v) ? v : null; };
              window.V3 = (await import('three')).Vector3; armDown(); await wait(500); input('left').position.set(-0.12, 1.25, -0.4); pose(input('left'), 0, 20, 0); await wait(400);
              const goal = J(0, 'ring-finger-tip'), tip = J(1, 'index-finger-tip'), off = tip.clone().sub(new V3(o.position.x, o.position.y, o.position.z));
              for (let d = 0.12; d >= 0.004; d -= 0.006) { o.position.set(goal.x - off.x, goal.y - off.y + d, goal.z - off.z); await wait(25); } await wait(250); }""")
            pg.wait_for_function(f"{OPEN} === 'hunter'", timeout=4000)
            pg.wait_for_function("W().on", timeout=4000)
            Gl.shot(pg, "tab-finger")
            return "a touched fingertip opens its discipline"
        for x, want in ((0.9, "hunter"), (0.9, "engineer"), (0.9, "powers"), (-0.9, "engineer")):
            js(pg, "x => dev.controllers.left.updateAxes('thumbstick', x, 0)", x)
            pg.wait_for_function("d => __vr.store.prefs().discipline === d", arg=want, timeout=4000)
            js(pg, "dev.controllers.left.updateAxes('thumbstick', 0, 0)")
            pg.wait_for_timeout(200)
        return "the stick goes from tab to tab, all the way round"
    check(f"disciplines, {who}: without pressing a tab", switch, pg)

    def plain():
        run(pg, "pref", key="cuff", value=False)
        W.down(pg) if js(pg, "W().on") else W.down_ready(pg)
        js(pg, "dev.hands.right.position.set(0.25, 1.2, -0.2)")
        pg.wait_for_timeout(3500)  # a touched finger holds the menu open for a moment
        W.look(pg)
        for d in ("science", "engineer"):
            W.key(pg, "tab/" + d)
            pg.wait_for_function("d => __vr.store.prefs().discipline === d", arg=d)
            pg.wait_for_timeout(400)
            if d == "science":
                W.key(pg, "start/more")
                pg.wait_for_timeout(400)
                Gl.shot(pg, f"tab-plain-more-{who}")
            Gl.shot(pg, f"tab-plain-{d}-{who}")
        return "the panel without the gloves has the same tabs"
    check(f"disciplines, {who}: the plain panel", plain, pg)
    def named():
        run(pg, "pref", key="cuff", value=True)
        run(pg, "commands")
        D.wait_open(pg, "commands")
        D.write(pg, "commands", "q", "data science")
        D.settle(pg)
        rows = [i for i in D.ids(pg, "commands") if i.startswith("cmd/")]
        expect(len(rows) >= 5, rows)
        D.shot(pg, f"disciplines-commands-{who}")
        D.write(pg, "commands", "q", "onion")
        D.settle(pg)
        rows = [i for i in D.ids(pg, "commands") if i.startswith("cmd/")]
        expect(len(rows) == 1, rows)
        D.press(pg, "commands", rows[0])
        pg.wait_for_function("__vr.S?.power === 'onion' || __vr.powers?.name === 'onion'", timeout=8000)
        return "a skill starts from the list of commands"
    check(f"disciplines, {who}: by name", named, pg)
    pg.context.close()


def check_disciplines(b, url):
    tabs(b, url, False)


def check_disciplines_hand(b, url):
    tabs(b, url, True)
