"""A power is a lens on top of the graph, no lock. While each of them runs: a press on a node shows its attributes, its menu opens, a
link can be read, and the graph can grow. The power is still there afterwards."""
import run_vr_desk_tests as D
from run_vr2_tests import LEFT, RIGHT, aim_link, aim_node, check, expect, rest_hands

CARD = "__vr.ui.panel('selection')?.visible"
NAMES = "import('/vr/powers.js').then(m => m.SKILLS.filter(p => m.canUse(p, 'graph')).map(p => p.name))"
OWN = ("city",)  # what stands there is no longer the graph


def begin(pg, name):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    D.js(pg, "__vr.setSel(null)")
    D.js(pg, "__vr.ui.closeMenu()")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name=name)
    pg.wait_for_function("n => __vr.S.power === n", arg=name, timeout=8000)
    still(pg)


def still(pg):
    """Until nothing glides any more: some of them take the graph apart first."""
    pg.wait_for_timeout(1200)
    pg.wait_for_function("(() => { const p = __vr.S.pos, w = window, s = w.wasAt && w.wasAt.length === p.length ? Math.max(...p.map((x, i) => Math.abs(x - w.wasAt[i]))) : 1; w.wasAt = p.slice(); return s < 1e-4; })()", timeout=6000) if D.js(pg, "__vr.S.power") != "blueprint" else None  # its nodes sway


def node(pg):
    """One that is in reach of the ray, where the power has put it."""
    return D.js(pg, "o => __vr.pickable(o).find(i => __vr.S.G.nodes[i].kind === 'node' && !__vr.S.G.nodes[i].guest) ?? -1", RIGHT)


def lens(b, url, hand):
    pg = D.page(b, url, hand=hand, writes=True)
    who = "hand" if hand else "controller"
    for name in D.js(pg, NAMES):
        def one():
            begin(pg, name)
            if name in OWN:
                return "it has things of its own to press"
            did = []
            i = node(pg)
            expect(i >= 0, "no node can be pointed at")
            want = D.js(pg, "i => __vr.S.G.nodes[i].id", i)
            aim_node(pg, i)
            if hand and name == "web":  # there the pinch is a shot, however long it is held
                D.js(pg, "trigger('right', 1)")
                pg.wait_for_timeout(1100)
                D.js(pg, "trigger('right', 0)")
                expect(not D.js(pg, "__vr.ui.menuOpen()"), "a shot opens a menu")
            elif hand:  # a pinch that is held
                for j in D.js(pg, "o => __vr.pickable(o).filter(i => __vr.S.G.nodes[i].kind === 'node')", RIGHT)[::3][:12]:  # the bar of the walk may hang before one
                    aim_node(pg, j)
                    D.js(pg, "trigger('right', 1)")
                    pg.wait_for_timeout(1100)
                    D.js(pg, "trigger('right', 0)")
                    if D.js(pg, "__vr.ui.menuOpen()"):
                        break
                    pg.wait_for_timeout(300)
                expect(D.js(pg, "__vr.ui.menuOpen()"), "a pinch that is held opens no menu")
            else:
                D.T.tap_key(pg, "right", "a")
                pg.wait_for_function("__vr.ui.menuOpen()", timeout=3000)
            expect((D.js(pg, "__vr.sel().nodes.length") == 1 or hand and name == "web") and D.js(pg, "__vr.S.power") == name, "the menu ends it")
            did.append("menu")
            D.js(pg, "__vr.ui.closeMenu()")
            D.js(pg, "__vr.setSel(null)")
            still(pg)
            i = node(pg)
            expect(i >= 0, "no node can be pointed at")
            want = D.js(pg, "i => __vr.S.G.nodes[i].id", i)
            for i in D.js(pg, "o => __vr.pickable(o).filter(i => __vr.S.G.nodes[i].kind === 'node')", RIGHT)[::3][:12]:  # what the power draws may hang before one
                want = D.js(pg, "i => __vr.S.G.nodes[i].id", i)
                aim_node(pg, i)
                D.T.pull(pg)
                pg.wait_for_timeout(500)
                if D.js(pg, "__vr.S.sel.nodes.size"):
                    break
            now = {"sel": D.js(pg, "[...__vr.S.sel.nodes]"), "card": D.js(pg, CARD), "power": D.js(pg, "__vr.S.power")}
            expect(now["power"] == name and now["card"] and now["sel"], f"a press shows no attributes: {now}, wanted {want}")
            expect(not D.js(pg, "__vr.ui.menuOpen()"), "a press covers what the power shows with a menu")
            did.append("attributes" if now["sel"] == [want] else "attributes of the one in front")
            D.shot(pg, f"onlens-{name}-{who}")
            rest_hands(pg)
            D.js(pg, "__vr.ui.closeMenu()")
            n = D.js(pg, "__vr.history.doc.nodes.size")
            more = D.js(pg, "__vr.S.G.nodes.find((n, i) => n.kind === 'node' && !n.guest && __vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] < 20 && !__vr.S.G.hidden[i])?.id")
            if more:
                D.run(pg, "expand.default", id=more)
                pg.wait_for_function("([n, p]) => __vr.history.doc.nodes.size > n && !__vr.S.busy && __vr.S.power === p", arg=[n, name], timeout=9000)
                did.append("grows")
                D.js(pg, "__vr.run({ cmd: 'history.jump', args: { steps: -1 } })")
                pg.wait_for_timeout(700)
                expect(D.js(pg, "__vr.S.power") == name, "a step back ends it")
            D.run(pg, "power")
            pg.wait_for_function("!__vr.S.power")
            return ", ".join(did)
        check(f"lens: the graph works under {name} by {who}", one, pg)
    D.quiet(pg)
    pg.context.close()


def check_lens(b, url):
    lens(b, url, False)


def check_lens_hand(b, url):
    lens(b, url, True)


def check_lens_link(b, url):
    """A link is read as ever: its type and what it holds."""
    pg = D.page(b, url)

    def link():
        out = []
        for name in ("web", "shockwave", "scent", "gravity", "night", "blueprint"):
            begin(pg, name)
            k = aim_link(pg)
            D.T.pull(pg)
            pg.wait_for_timeout(300)
            got = D.js(pg, "[...__vr.S.sel.edges].length")
            expect(got >= 1 and D.js(pg, CARD) and D.js(pg, "__vr.S.power") == name, f"{name}: a link cannot be read: {k} {got}")
            out.append(name)
            D.shot(pg, f"onlens-link-{name}")
        return ", ".join(out)
    check("lens: a link can be read", link, pg)
    pg.context.close()


def check_lens_edges(b, url):
    """Where the graph and a power could get into each other's way."""
    pg = D.page(b, url, writes=True)

    def close():
        begin(pg, "faults")
        more = D.js(pg, "__vr.S.G.nodes.find((n, i) => n.kind === 'node' && __vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] < 20 && !__vr.S.G.hidden[i]).id")
        D.js(pg, "id => { __vr.run({ cmd: 'expand.default', args: { id } }); }", more)
        pg.wait_for_function("!__vr.S.power", timeout=8000)
        D.run(pg, "close")
        pg.wait_for_function("!__vr.S.busy", timeout=8000)
        pg.wait_for_timeout(600)
        expect(not D.js(pg, "__vr.S.power"), "it came back after it was closed")
        D.run(pg, "undo")
        D.settle(pg)
        return "closed while the graph is laid out, it stays away"
    check("lens: a power that is closed stays closed", close, pg)

    def pins():
        n = D.js(pg, "__vr.history.list().at")
        for i in (3, 4, 5):
            D.run(pg, "hide", ids=[D.js(pg, "i => __vr.id(i)", i)])
        begin(pg, "time")
        if D.js(pg, "__vr.powers.on.cloud"):
            D.press(pg, "power", "cloud")
        D.js(pg, "__vr.powers.undo()")
        D.js(pg, "__vr.powers.undo()")
        expect(D.js(pg, "__vr.powers.on.back") == 2, "the ring does not turn")
        D.run(pg, "pin", ids=[D.js(pg, "__vr.id(8)")])
        pg.wait_for_timeout(400)
        expect(D.js(pg, "__vr.powers.on.back") == 0, "the ring still counts from before the pin")
        D.run(pg, "power")
        D.js(pg, "n => __vr.run({ cmd: 'history.jump', args: { steps: n - __vr.history.list().at } })", n)
        return "a pin is a step like any other"
    check("lens: the ring of time follows a new step", pins, pg)
    D.quiet(pg)
    pg.context.close()


def check_schema_lens(b, url):
    """The same in the data schema: a type is read, its menu opens, and the wall is as before afterwards."""
    for hand in (False, True):
        pg = D.page(b, url, hand=hand)
        who = "hand" if hand else "controller"
        D.run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy && !__vr.S.looking", timeout=30000)
        D.settle(pg)
        for name in D.js(pg, "import('/vr/powers.js').then(m => m.SKILLS.filter(p => m.canUse(p, 'model')).map(p => p.name))"):
            def one():
                D.js(pg, "__vr.setSel(null)")
                before = D.js(pg, "hash()")
                rest_hands(pg)
                D.run(pg, "power", name=name)
                pg.wait_for_function("n => __vr.S.power === n", arg=name, timeout=8000)
                still(pg)
                i = D.js(pg, "o => __vr.pickable(o)[0] ?? -1", RIGHT)
                expect(i >= 0, "no type can be pointed at")
                aim_node(pg, i)
                if not hand:
                    D.T.tap_key(pg, "right", "a")
                    pg.wait_for_function("__vr.ui.menuOpen()", timeout=3000)
                    D.js(pg, "__vr.ui.closeMenu()")
                    D.js(pg, "__vr.setSel(null)")
                    still(pg)
                    i = D.js(pg, "o => __vr.pickable(o)[0] ?? -1", RIGHT)
                    aim_node(pg, i)
                D.T.pull(pg)
                pg.wait_for_timeout(500)
                now = {"sel": D.js(pg, "[...__vr.S.sel.nodes]"), "power": D.js(pg, "__vr.S.power"), "cards": D.js(pg, "__vr.ui.list?.filter(p => p.visible).map(p => p.name) || []")}
                expect(now["power"] == name and now["sel"] and D.js(pg, "__vr.ui.panel('model-card').visible"), f"a type cannot be read: {now}")
                D.shot(pg, f"onlens-schema-{name}-{who}")
                D.js(pg, "__vr.ui.closeMenu()")
                D.run(pg, "power")
                pg.wait_for_function("!__vr.S.power")
                D.settle(pg)
                expect(D.js(pg, "hash()") == before and not D.js(pg, "__vr.S.sel.nodes.size"), "it left something behind")
                return "read"
            check(f"lens: the data schema works under {name} by {who}", one, pg)
        D.quiet(pg)
        pg.context.close()
