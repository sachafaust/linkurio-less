"""What happens to a power when something else comes in between: a command that places the graph, a node that is hidden, another
theme, or VR itself."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

POSE = "[__vr.view.scale, ...__vr.view.pos.toArray(), __vr.view.roll]"
BUSY = "(() => { const G = __vr.S.G; return G.nodes.map((_, i) => i).filter(i => !G.hidden[i]).sort((a, b) => G.badge[a] - G.badge[b] || G.adj[b].length - G.adj[a].length)[0]; })()"


def afloat(pg):
    D.run(pg, "power", name="zip")
    pg.wait_for_function("__vr.powers.on?.signs?.length > 0", timeout=20000)
    pg.wait_for_timeout(900)


def check_across(b, url):
    pg = D.page(b, url)

    def placed():
        afloat(pg)
        was = D.js(pg, POSE)
        for cmd, args in (("fit", {}), ("locate", {}), ("centre", {"ids": [D.js(pg, "__vr.id(0)")]})):
            D.run(pg, cmd, **args)
            pg.wait_for_timeout(500)
            now = D.js(pg, POSE)
            expect(max(abs(x - y) for x, y in zip(was, now)) < 0.05, f"{cmd}: {was} to {now}")
        return "Fit, Locate and Center leave the graph as large"
    check("across: the zip line keeps its size", placed, pg)

    def theme():
        here = D.js(pg, "__vr.powers.on.here")
        for _ in range(2):  # there and back
            D.js(pg, "(() => { window.was = __vr.powers.on; })()")
            D.run(pg, "theme")
            pg.wait_for_function("h => __vr.S.power === 'zip' && __vr.powers.on !== was && __vr.powers.on.here === h", arg=here, timeout=8000)
        D.run(pg, "power")
        D.settle(pg)
        D.quiet(pg)
        return "built again in the other colors, at the same node"
    check("across: the zip line in the other theme", theme, pg)

    def hidden():
        ends = {}
        for name in ("globe", "shockwave", "web", "hole", "zip", "blade"):
            D.run(pg, "power", name=name)
            pg.wait_for_timeout(700)
            D.run(pg, "hide", ids=[D.js(pg, f"__vr.id({BUSY})")])
            pg.wait_for_timeout(300)
            ends[name] = not D.js(pg, "__vr.S.power")
            if not ends[name]:
                expect(name != "globe" or D.js(pg, "__vr.powers.bar().text").startswith("163 "), D.js(pg, "__vr.powers.bar().text"))
                D.run(pg, "power")
            D.run(pg, "undo")
            D.settle(pg)
        expect(ends == {"globe": False, "shockwave": True, "web": True, "hole": True, "zip": True, "blade": False}, ends)
        D.quiet(pg)
        return "what counted the hidden node ends, the globe and the blade count again"
    check("across: a node is hidden under a power", hidden, pg)

    def still():
        D.run(pg, "pref", key="reduceMotion", value=True)
        afloat(pg)
        for _ in range(3):  # to the edge of the graph, where all links can be behind the wearer
            D.js(pg, "(() => { const p = __vr.powers.on, s = p.signs.sort((a, b) => b.at[1] - a.at[1])[0]; aim('right', ...s.at); })()")
            pg.wait_for_timeout(400)
            D.js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(80)
            D.js(pg, "trigger('right', 0)")
            pg.wait_for_timeout(1300)
            sub = D.js(pg, "__vr.powers.bar().sub")
            expect("behind" not in sub and D.js(pg, "__vr.powers.on.signs.length") > 0, sub)
        D.run(pg, "power")
        D.run(pg, "pref", key="reduceMotion", value=False)
        return "without motion too, the way on is in front"
    check("across: the zip line with reduced motion", still, pg)
    pg.context.close()


def check_across_page(b, url):
    pg = D.page(b, url, into=False)

    def into():
        D.js(pg, "document.querySelector('#explore').click()")
        D.run(pg, "power", name="zip")
        pg.wait_for_timeout(1200)
        expect(D.js(pg, "__vr.S.power") == "zip", "it does not start on the page")
        D.js(pg, "__vr.enterVR()")
        pg.wait_for_function("__vr.presenting", timeout=20000)
        pg.wait_for_timeout(1500)
        expect(not D.js(pg, "__vr.S.power") and D.js(pg, POSE)[0] < 2 and not D.js(pg, "__vr.space.loose"), D.js(pg, POSE))
        D.quiet(pg)
        return "it ends, and the graph stands in front"
    check("across: into VR while a power runs on the page", into, pg)
    pg.context.close()
