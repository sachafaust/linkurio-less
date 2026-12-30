"""What happens to a power when something else comes in between: a command that places the graph, a node that is hidden, another
theme, or VR itself. And what is left of a power that is gone."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

POSE = "[__vr.view.scale, ...__vr.view.pos.toArray(), __vr.view.roll]"
BUSY = "(() => { const G = __vr.S.G; return G.nodes.map((_, i) => i).filter(i => !G.hidden[i]).sort((a, b) => G.badge[a] - G.badge[b] || G.adj[b].length - G.adj[a].length)[0]; })()"


def small(pg):
    D.run(pg, "power", name="globe")
    pg.wait_for_function("__vr.S.power === 'globe'")
    pg.wait_for_timeout(1300)


def check_across(b, url):
    pg = D.page(b, url)

    def placed():
        small(pg)
        was = D.js(pg, POSE)
        for cmd, args in (("fit", {}), ("locate", {}), ("centre", {"ids": [D.js(pg, "__vr.id(0)")]})):
            D.run(pg, cmd, **args)
            pg.wait_for_timeout(500)
            now = D.js(pg, POSE)
            expect(max(abs(x - y) for x, y in zip(was, now)) < 0.05, f"{cmd}: {was} to {now}")
        return "Fit, Locate and Center leave the graph as large"
    check("across: the globe keeps its size", placed, pg)

    def theme():
        for _ in range(2):  # there and back
            D.run(pg, "theme")
            pg.wait_for_timeout(600)
            expect(D.js(pg, "__vr.S.power") == "globe" and D.js(pg, POSE)[0] < 0.2, "the theme ends it, or the graph is large again")
        D.run(pg, "power")
        D.settle(pg)
        D.quiet(pg)
        return "it goes on in the other colors"
    check("across: the globe in the other theme", theme, pg)

    def unknown():
        D.run(pg, "power", name="zip")
        pg.wait_for_timeout(300)
        expect(not D.js(pg, "__vr.S.power"), "it runs")
        D.run(pg, "power", name="blade")
        expect(D.js(pg, "__vr.S.power") == "blade", "no power starts after it")
        D.run(pg, "power")
        D.settle(pg)
        D.quiet(pg)
        return "a command that names a power that is gone only says so"
    check("across: a power that is gone", unknown, pg)

    def hidden():
        ends = {}
        for name in ("globe", "shockwave", "web", "hole", "blade"):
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
        expect(ends == {"globe": False, "shockwave": True, "web": True, "hole": True, "blade": False}, ends)
        D.quiet(pg)
        return "what counted the hidden node ends, the globe and the blade count again"
    check("across: a node is hidden under a power", hidden, pg)

    pg.context.close()


def check_across_page(b, url):
    pg = D.page(b, url, into=False)

    def into():
        D.js(pg, "document.querySelector('#explore').click()")
        D.run(pg, "power", name="globe")
        pg.wait_for_timeout(1200)
        expect(D.js(pg, "__vr.S.power") == "globe", "it does not start on the page")
        D.js(pg, "__vr.enterVR()")
        pg.wait_for_function("__vr.presenting", timeout=20000)
        pg.wait_for_timeout(1500)
        expect(not D.js(pg, "__vr.S.power") and D.js(pg, POSE)[0] < 2 and not D.js(pg, "__vr.space.loose"), D.js(pg, POSE))
        D.quiet(pg)
        return "it ends, and the graph stands in front"
    check("across: into VR while a power runs on the page", into, pg)
    pg.context.close()


def check_across_selected(b, url):
    """With a selection its panel takes a third of the view. It goes away while a skill of the hunter runs, and comes back."""
    pg = D.page(b, url)

    def away():
        D.js(pg, "__vr.setSel({ nodes: new Set([__vr.id(5)]), edges: new Set(), last: { on: 'node', id: __vr.id(5) } })")
        D.settle(pg)
        for name in ("scent", "night", "walk"):
            D.run(pg, "power", name=name)
            pg.wait_for_function("n => __vr.S.power === n", arg=name)
            pg.wait_for_timeout(500)
            expect(not D.js(pg, "__vr.sel().nodes.length"), f"{name}: the selection still has its panel")
            D.run(pg, "power")
            D.settle(pg)
            expect(D.js(pg, "__vr.sel().nodes.length") == 1, f"{name}: the selection is gone")
        D.quiet(pg)
        return "scent, night and walk"
    check("across: the panel of the selection makes room", away, pg)
    pg.context.close()
