"""Blueprint: the sheet comes and lies down, what nobody planned rises, the grip, the fist, the ray and the keys slide it, and nothing is left behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_node

ST = "__vr.powers.on.state()"
REST = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"


KIDS = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g; o.traverse(x => { if (x.name === 'nodes') g = x.parent; }); return g.children.length; })()"  # what hangs in the graph
was = {}


def start(pg, name="blueprint"):
    was["kids"] = D.js(pg, KIDS)
    D.run(pg, "power", name=name)
    pg.wait_for_function("n => __vr.S.power === n", arg=name)


def over(pg, before):
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    pg.wait_for_function(REST, timeout=8000)
    expect(D.js(pg, "hash()") == before, "the document changed")
    expect(D.js(pg, KIDS) == was["kids"], "something is left in the graph")
    D.quiet(pg)


def lies(pg):
    pg.wait_for_function(f"{ST}.landed && {ST}.up > 0.95 && Math.hypot(...{ST}.slide) < 0.02", timeout=15000)


def check_blueprint(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def grip():
        start(pg)
        lies(pg)
        pg.wait_for_timeout(500)
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        n = len(s["strays"])
        expect(s["made"] and n > 1 and s["missing"] and {"Made-up sample", f"Not in the plan: {n}", f"{s['planned']} as planned"} <= set(s["tags"]) and "Made-up sample" in text and "For example" in text, (s, text))
        # what nobody planned stands nearer to the wearer than the sheet
        gap = D.js(pg, "s => { const h = [0, 1.6, 0], z = i => nodeWorld(i)[2]; return Math.min(...s.strays.map(z)) - z(s.first); }", s)
        expect(gap > 0.1, gap)
        D.shot(pg, "blueprint-over")
        D.T.rest_hands(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        pg.wait_for_function(f"{ST}.held === 'grip'")
        D.js(pg, "async () => { const p = dev.controllers.right.position, x = p.x; for (let i = 1; i <= 20; i++) { p.x = x + 0.2 * i / 20; await new Promise(r => setTimeout(r, 16)); } }")
        pg.wait_for_timeout(200)
        x = D.js(pg, ST)["slide"][0]
        expect(x > 0.35, x)
        D.shot(pg, "blueprint-aside")
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_function(f"!{ST}.held")
        pg.wait_for_timeout(300)
        expect(abs(D.js(pg, ST)["slide"][0] - x) < 0.05, "it does not stay where it was put")
        D.press(pg, "power", "slide", "left")
        lies(pg)
        return f"{n} of {s['planned'] + n} rise {gap:.2f} m, the grip slides the sheet by {x:.2f}"
    check("blueprint: it lies down by itself and the grip slides it", grip, pg)

    def keys():
        s = D.js(pg, ST)
        D.press(pg, "power", "only", "left")
        pg.wait_for_function(f"{ST}.only")
        D.shot(pg, "blueprint-only")
        tap_node(pg, s["strays"][0])
        expect("For example" in D.said(pg) and "not in the plan" in D.said(pg), D.said(pg))
        D.press(pg, "power", "slide", "left")
        pg.wait_for_function(f"{ST}.slide[0] > 1")
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        expect(sorted(D.js(pg, "__vr.sel().nodes.map(id => __vr.index(id))")) == sorted(s["strays"]) and "made-up" in D.said(pg), D.said(pg))
        D.T.clear(pg)
        over(pg, before)
        return "Only the unplanned, a press on one, Slide, Select"
    check("blueprint: the keys", keys, pg)

    def real():
        # The fixture has no such tags, so this page alone gets some, in its memory
        kind = D.js(pg, "() => { const L = __vr.S.G.nodes.filter(n => n.category === 'AWSEC2SecurityGroup'); L.slice(3).forEach(n => { n.props = { ...n.props, tags: { 'managed-by': 'terraform' } }; }); return L.length; }")
        start(pg)
        lies(pg)
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        D.shot(pg, "blueprint-real")
        expect(not s["made"] and len(s["strays"]) == 3 and s["planned"] == kind - 3 and s["open"] > 50 and not s["missing"] and "ade-up" not in text and "Made-up sample" not in s["tags"], (s, text))
        D.run(pg, "close")
        over(pg, before)
        return text[:90]
    check("blueprint: tags when the canvas has them", real, pg)
    pg.context.close()


def check_blueprint_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        lies(pg)
        D.js(pg, "dev.hands.right.poseId = 'point'")
        pg.wait_for_timeout(500)
        expect(not D.js(pg, ST)["held"], "a hand that points at a key takes the plan")
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function(f"{ST}.held")
        D.js(pg, "async () => { const p = dev.hands.right.position, x = p.x; for (let i = 1; i <= 20; i++) { p.x = x - 0.2 * i / 20; await new Promise(r => setTimeout(r, 16)); } }")
        pg.wait_for_timeout(200)
        x = D.js(pg, ST)["slide"][0]
        D.shot(pg, "blueprint-fist")
        expect(x < -0.35, x)
        D.js(pg, "async () => { const p = dev.hands.right.position, x = p.x; for (let i = 1; i <= 20; i++) { p.x = x + 0.17 * i / 20; await new Promise(r => setTimeout(r, 16)); } dev.hands.right.poseId = 'default'; }")
        pg.wait_for_function(f"!{ST}.held")
        lies(pg)  # near its place it snaps in
        tap_node(pg, D.js(pg, ST)["strays"][0])
        expect("not in the plan" in D.said(pg), D.said(pg))
        D.press(pg, "power", "close", "left")
        over(pg, before)
        return f"a fist slides it by {x:.2f}, and near its place it snaps in"
    check("blueprint: bare hands", fist, pg)
    pg.context.close()


def check_blueprint_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        lies(pg)
        at = D.js(pg, f"() => {{ const v = new (__vr.world(0).constructor)(...{ST}.corner).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }}")  # an empty outline: no node there
        pg.mouse.move(*at)
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.mouse.move(at[0] + 60, at[1], steps=5)
        pg.mouse.move(at[0] + 260, at[1], steps=10)
        pg.wait_for_timeout(150)
        s = D.js(pg, ST)
        expect(s["held"] == "ray" and s["slide"][0] > 0.4, s)
        D.shot(pg, "blueprint-mouse")
        pg.mouse.up()
        pg.wait_for_function(f"!{ST}.held")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.quiet(pg)
        return f"a drag slides it by {s['slide'][0]:.2f}"
    check("blueprint: the mouse", mouse, pg)
    pg.context.close()


def check_blueprint_still(b, url):
    pg = D.page(b, url)

    def still():
        D.run(pg, "pref", key="reduceMotion", value=True)
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(300)
        s = D.js(pg, ST)
        expect(s["up"] == 1 and s["slide"] == [0, 0], s)
        D.run(pg, "close")
        over(pg, before)
        D.js(pg, "() => __vr.app.ops.runQuery('MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 900')")
        pg.wait_for_function("__vr.S.G.nodes.length > 400", timeout=20000)
        D.settle(pg)
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(600)
        s = D.js(pg, ST)
        D.shot(pg, "blueprint-many")
        expect(s["drawn"] == 220 and s["planned"] > 300 and "Shows 220 of" in D.ops(pg, "power"), s)
        D.run(pg, "close")
        over(pg, before)
        return "the sheet lies there at once, and shows a part of a large canvas"
    check("blueprint: reduced motion", still, pg)
    pg.context.close()
