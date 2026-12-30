"""Rule finder: it starts with a group and its rule, nodes are picked by a press, the gates say what they share, and it leaves nothing behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, rest_hands, tap_node

ON = "__vr.powers.on.state()"
# What hangs in the graph.
THINGS = "(() => { let o = __vr.wear.parts()[0], g = null; while (o.parent) o = o.parent; o.traverse(x => { if (x.name === 'nodes') g = x.parent; }); return g.children.length; })()"
REST = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i])))"


def start(pg, name="rules"):
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name=name)
    pg.wait_for_function(f"__vr.S.power === '{name}'")


def gone(pg, before, things):
    """All is as it was before."""
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    expect(D.js(pg, "hash()") == before, "the canvas changed")
    expect(D.js(pg, REST) < 1e-4, "nodes are not back in their place")
    expect(D.js(pg, THINGS) == things, f"{D.js(pg, THINGS)} things in the graph, {things} before")


def alike(pg, k=3):
    """Nodes of one type that the right hand can reach now, on a type that has more of them than that."""
    out = D.js(pg, """k => { const G = __vr.S.G, by = new Map(), all = new Map(); for (const n of G.nodes) all.set(n.category, (all.get(n.category) || 0) + 1); const p = input('right').position; for (const i of __vr.pickable([p.x, p.y, p.z])) { const c = G.nodes[i].category; by.set(c, [...(by.get(c) || []), i]); }
      return [...by].filter(([c, l]) => l.length >= k && all.get(c) > k).sort((a, b) => all.get(a[0]) - all.get(b[0]))[0]?.[1].slice(0, k); }""", k)
    expect(out, "no nodes of one type within reach")
    return out


def wear(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, things = D.js(pg, "hash()"), D.js(pg, THINGS)

    def begins():
        start(pg)
        s = D.js(pg, ON)
        expect(s["auto"] and len(s["picked"]) > 1 and s["rules"], s)
        pg.wait_for_timeout(2300)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-rules-1-{who}.png"))
        pg.wait_for_function(f"{ON}.over", timeout=30000)
        D.shot(pg, f"rules-2-{who}")
        s = D.js(pg, ON)
        expect(len(s["through"]) == s["rules"][0]["left"][-1] and s["rules"][0]["text"] in D.said(pg), (s, D.said(pg)))
        return D.said(pg)
    check(f"rules: something to see at once, by {who}", begins, pg)

    def picks():
        i = D.T.free_node(pg)
        tap_node(pg, i)  # the first one takes the place of the example
        expect(D.js(pg, ON)["picked"] == [i], (D.js(pg, ON)["picked"], i))
        D.press(pg, "power", "clear")
        pg.wait_for_function(f"!{ON}.picked.length")
        pg.wait_for_timeout(1500)
        ids = alike(pg)
        for i in ids:
            tap_node(pg, i)
        got = D.js(pg, ON)
        expect(sorted(got["picked"]) == sorted(ids), (got["picked"], ids))
        D.shot(pg, f"rules-3-{who}")
        rest_hands(pg)
        pg.wait_for_function(f"{ON}.over", timeout=30000)
        D.shot(pg, f"rules-4-{who}")
        s = D.js(pg, ON)
        expect(s["auto"] is None and set(ids) <= set(s["through"] + ids) and s["rules"][0]["hit"] >= 2, s)
        text = s["rules"][0]["text"]
        if len(s["rules"]) > 1:
            D.press(pg, "power", "next")
            expect(D.js(pg, ON)["which"] == 1, "no other rule")
            pg.wait_for_function(f"{ON}.over", timeout=30000)
            D.shot(pg, f"rules-5-{who}")
        return f"{text}: {s['tags'][-1]}"
    check(f"rules: pick a few by {who}", picks, pg)

    def hides():
        D.run(pg, "power")
        start(pg)
        pg.wait_for_function(f"{ON}.over", timeout=30000)
        i = D.js(pg, ON)["through"][0]
        D.js(pg, "i => __vr.run({ cmd: 'hide', args: { ids: [__vr.id(i)] } })", i)
        pg.wait_for_function(f"!{ON}.over", timeout=3000)
        pg.wait_for_function(f"{ON}.over", timeout=30000)
        s = D.js(pg, ON)
        expect(i not in s["picked"] and i not in s["through"] and len(s["through"]) == s["rules"][0]["left"][-1], s)
        D.js(pg, "void __vr.run({ cmd: 'undo' })")
        pg.wait_for_function(f"{ON}.over && {ON}.picked.includes({i})", timeout=30000)
        return "another rule while one is hidden, and the old one after Undo"
    check(f"rules: something is hidden meanwhile, {who}", hides, pg)

    def keeps():
        s = D.js(pg, ON)
        D.press(pg, "power", "keep")
        gone(pg, before, things)
        expect(len(D.js(pg, "__vr.sel().nodes")) == len(s["through"]), s["through"])
        start(pg)  # with a selection it asks about that
        s2 = D.js(pg, ON)
        expect(s2["auto"] is None and sorted(s2["picked"]) == sorted(s["through"]), s2)
        D.run(pg, "power")
        D.run(pg, "select.clear")
        gone(pg, before, things)
        D.quiet(pg)
        return f"{len(s['through'])} selected"
    check(f"rules: keep as selection by {who}", keeps, pg)
    pg.context.close()


def check_rules(b, url):
    wear(b, url, False)


def check_rules_hand(b, url):
    wear(b, url, True)


def check_rules_flat(b, url):
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        D.run(pg, "power", name="rules")
        pg.wait_for_function(f"{ON}.over", timeout=30000)
        D.shot(pg, "rules-flat")
        D.js(pg, "__vr.run({ cmd: 'power.key', args: { id: 'clear' } })")
        pg.wait_for_timeout(1500)
        p = D.js(pg, """() => { const i = __vr.pickable()[0], w = __vr.world(i).project(__vr.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight, i]; }""")
        pg.mouse.move(p[0], p[1])
        pg.wait_for_timeout(200)
        pg.mouse.click(p[0], p[1])
        pg.wait_for_function(f"{ON}.picked.length === 1")
        expect(D.js(pg, ON)["picked"] == [p[2]], "another node")
        D.quiet(pg)
        return "a click picks"
    check("rules: by mouse", mouse, pg)
    pg.context.close()
