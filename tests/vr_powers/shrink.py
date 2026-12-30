"""Shrink wrap: the fist, the grip and the key squeeze the skin, what falls off, the keys, and nothing is left behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect, tap_node

ST = "__vr.powers.on.state()"
REST = "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"


KIDS = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g; o.traverse(x => { if (x.name === 'nodes') g = x.parent; }); return g.children.length; })()"  # what hangs in the graph
was = {}


def start(pg, name="shrink"):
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


def squeezed(pg):
    """What was not used has fallen, lies below what was used, and the skin is tight."""
    pg.wait_for_function(f"{ST}.k > 0.95 && {ST}.landed", timeout=15000)
    s = D.js(pg, ST)
    y = D.js(pg, "s => [Math.min(...s.usedNodes.map(i => nodeWorld(i)[1])), Math.max(...s.goNodes.map(i => nodeWorld(i)[1]))]", s)
    expect(s["fallen"] == s["go"] and y[0] > y[1] and f"{s['go']} can go" in s["tags"], (s, y))
    return s


def loose(pg):
    pg.wait_for_function(f"Math.abs({ST}.k) < 0.05 && !{ST}.fallen", timeout=15000)


def check_shrink(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def grip():
        start(pg)
        pg.wait_for_timeout(1500)
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        expect(s["made"] and s["all"] > 10 and s["used"] + s["go"] == s["all"] and "Made-up sample" in s["tags"] and "Made-up sample" in text and "For example" in text, (s, text))
        D.shot(pg, "shrink-loose")
        D.T.rest_hands(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        pg.wait_for_function(f"{ST}.held && {ST}.k > 0.4")
        D.shot(pg, "shrink-half")
        squeezed(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_function(f"!{ST}.held && {ST}.tight")
        s = squeezed(pg)
        D.shot(pg, "shrink-tight")
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
        loose(pg)
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_timeout(300)
        expect(not D.js(pg, ST)["tight"], "it closed again")
        return f"has {s['all']}, used {s['used']}, {s['go']} fall off, and come back"
    check("shrink: the grip squeezes and loosens", grip, pg)

    def keys():
        D.press(pg, "power", "squeeze", "left")
        s = squeezed(pg)
        tap_node(pg, s["usedNodes"][0])
        expect("For example" in D.said(pg) and "was used" in D.said(pg), D.said(pg))
        D.press(pg, "power", "next", "left")
        pg.wait_for_function(f"w => {ST}.who !== w && {ST}.grow === 1", arg=s["who"])
        D.shot(pg, "shrink-next")
        go = len(D.js(pg, ST)["goNodes"])
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        expect(len(D.js(pg, "__vr.sel().nodes")) == go and "made-up" in D.said(pg), D.said(pg))
        D.T.clear(pg)
        over(pg, before)
        return f"Squeeze, a press on a node, Next identity, Select what can go ({go})"
    check("shrink: the keys", keys, pg)

    def real():
        D.js(pg, "() => __vr.app.ops.runQuery(\"MATCH (a:AWSPrincipal)-[r]->(b) WHERE a.id = 'arn:aws:iam::1234:user/user1' RETURN a, r, b\")")
        pg.wait_for_timeout(2500)
        D.settle(pg)
        was = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(1300)
        D.press(pg, "power", "squeeze", "left")
        pg.wait_for_function(f"{ST}.k > 0.95 && {ST}.landed", timeout=15000)
        s = D.js(pg, ST)
        text = D.ops(pg, "power")
        D.shot(pg, "shrink-real")
        expect(not s["made"] and "Made-up sample" not in s["tags"] and "ade-up" not in text and "not known" in text, (s, text))
        D.run(pg, "close")
        over(pg, was)
        return text[:90]
    check("shrink: last-used times when the canvas has them", real, pg)
    pg.context.close()


def check_shrink_hands(b, url):
    pg = D.page(b, url, hand=True)

    def fist():
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(1200)
        D.js(pg, "dev.hands.right.poseId = 'point'")
        pg.wait_for_timeout(600)
        expect(not D.js(pg, ST)["held"], "a hand that points at a key squeezes")
        D.js(pg, "dev.hands.right.poseId = 'default'")
        pg.wait_for_timeout(200)
        D.js(pg, "dev.hands.right.poseId = 'fist'")
        pg.wait_for_function(f"{ST}.held")
        s = squeezed(pg)
        D.shot(pg, "shrink-fist")
        D.js(pg, "async () => { const h = dev.hands.right; h.connected = false; await new Promise(r => setTimeout(r, 60)); h.connected = true; }")
        pg.wait_for_timeout(700)
        expect(D.js(pg, ST)["k"] > 0.9, "a hand that is lost for a moment loosens the skin")
        D.js(pg, "dev.hands.right.poseId = 'default'")
        pg.wait_for_function(f"!{ST}.held && {ST}.tight")
        tap_node(pg, s["who"])
        loose(pg)
        D.press(pg, "power", "close", "left")
        over(pg, before)
        return f"{s['go']} fall off, a pinch on the identity loosens it"
    check("shrink: bare hands", fist, pg)
    pg.context.close()


def check_shrink_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        pg.wait_for_timeout(1300)
        at = D.js(pg, f"() => {{ const v = __vr.world({ST}.who).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }}")
        pg.mouse.move(*at)
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        squeezed(pg)
        D.shot(pg, "shrink-mouse")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.quiet(pg)
        return "a click on the identity squeezes"
    check("shrink: the mouse", mouse, pg)
    pg.context.close()


def check_shrink_still(b, url):
    pg = D.page(b, url)

    def still():
        D.run(pg, "pref", key="reduceMotion", value=True)
        before = D.js(pg, "hash()")
        start(pg)
        pg.wait_for_timeout(300)
        expect(D.js(pg, ST)["grow"] == 1, "it grows")
        D.press(pg, "power", "squeeze", "left")
        pg.wait_for_timeout(150)
        s = D.js(pg, ST)
        expect(s["k"] == 1 and s["landed"], s)
        D.run(pg, "close")
        over(pg, before)
        return "tight at once"
    check("shrink: reduced motion", still, pg)
    pg.context.close()
