"""Dominoes: rows of findings, or of open risks where there are none. Pushed by a finger, a controller, a press, a key and the mouse."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, check, expect, rest_hands, tap_node

ROW = "__vr.powers.on.state()"
MOVE = """({ from, to, ms }) => new Promise(done => { const t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); input('right').position.set(...from.map((x, i) => x + (to[i] - x) * k)); if (k >= 1) { clearInterval(t); done(); } }, 8); })"""
# What hangs in the world and in the graph. The panels are made when they are first seen, so they do not count.
LEFT_BEHIND = "(() => { let o = __vr.camera; while (o.parent) o = o.parent; let g = null; o.traverse(x => { if (x.name === 'labels') g = x.parent; }); return o.children.length * 1000 + g.children.length; })()"
# Findings, made up: an image with many, a package, a role, and some that hang on nothing.
MADE_UP = {"nodes": [], "edges": [], "truncated": False}


def _node(i, category, **props):
    MADE_UP["nodes"].append({"id": i, "labels": [category], "category": category, "properties": {"name": i, **props}, "props": {"name": i, **props}, "degree": 2})


def _link(a, b, kind="AFFECTS"):
    MADE_UP["edges"].append({"id": f"{a}>{b}", "source": a, "target": b, "start": a, "end": b, "type": kind, "props": {}, "properties": {}})


_node("base-image", "ECRImage"), _node("web-role", "AWSRole"), _node("libssl", "Package"), _node("app", "ECSService")
_link("app", "base-image", "RUNS"), _link("app", "web-role", "HAS_ROLE")
for _k in range(14):
    _node(f"f{_k}", "TrivyImageFinding", cve_id=f"CVE-0000-{1000 + _k}"), _link(f"f{_k}", "base-image")
for _k in range(6):
    _node(f"r{_k}", "AWSInspectorFinding", title=f"Too wide {_k}"), _link(f"r{_k}", "web-role")
for _k in range(4):
    _node(f"p{_k}", "TrivyImageFinding", cve_id=f"CVE-0001-{1000 + _k}"), _link(f"p{_k}", "libssl")
for _k in range(3):
    _node(f"s{_k}", "SemgrepSASTFinding", rule_id="no-eval")


def start(pg):
    if D.js(pg, "__vr.S.power"):
        D.run(pg, "power")
    rest_hands(pg)
    D.settle(pg)
    D.run(pg, "power", name="dominoes")
    pg.wait_for_function("__vr.S.power === 'dominoes'")
    pg.wait_for_timeout(900)


def dominoes(b, url, hand):
    pg = D.page(b, url, hand=hand)
    who = "hand" if hand else "controller"
    before, count = D.js(pg, "hash()"), D.js(pg, LEFT_BEHIND)

    def begins():
        start(pg)
        s = D.js(pg, ROW)
        D.shot(pg, f"dominoes-0-{who}")
        expect(not s["real"] and s["all"] > 3 and len(s["rows"]) > 1 and "open risk" in D.ops(pg, "power"), D.ops(pg, "power"))
        size = [len(r["tiles"]) for r in s["rows"]]
        expect(size == sorted(size, reverse=True) and sum(size) == s["all"], size)
        return D.ops(pg, "power")
    check(f"dominoes: rows of open risks stand at once by {who}", begins, pg)

    def pushes():
        s = D.js(pg, ROW)
        at, way = s["at"][s["now"]], s["run"]
        far = D.js(pg, "p => Math.hypot(p[0] - __vr.app.head.pos.x, p[2] - __vr.app.head.pos.z)", at)
        expect(0.4 < far < 0.68, f"the first tile stands {far:.2f} m away, out of reach of a finger")
        off = [0, -0.02, 0.0] if not hand else [0, 0, 0]
        a = [at[k] - way[k] * 0.32 + off[k] for k in range(3)]
        D.js(pg, "([p, w]) => { input('right').position.set(...p); aim('right', p[0] + w[0], p[1] + w[1], p[2] + w[2]); }", [a, way])
        pg.wait_for_timeout(300)
        expect(not D.js(pg, f"{ROW}.rows[0].on"), "it fell before anyone touched it")
        D.js(pg, MOVE, {"from": a, "to": [at[k] + way[k] * 0.02 + off[k] for k in range(3)], "ms": 500})
        pg.wait_for_function(f"{ROW}.rows[0].on > 0", timeout=8000)
        pg.wait_for_timeout(120)
        pg.screenshot(path=str(D.T.SHOTS / f"desk-dominoes-1-{who}.png"))
        pg.wait_for_function(f"{ROW}.rows[0].still && {ROW}.rows[0].on === {ROW}.rows[0].n", timeout=15000)
        D.js(pg, "r => input('right').position.set(...r)", RIGHT)
        rest_hands(pg)
        pg.wait_for_timeout(500)
        D.shot(pg, f"dominoes-2-{who}")
        text = D.ops(pg, "power")
        expect(f"1 fix closes {len(s['rows'][0]['tiles'])} of {s['all']} open risks" in text, text)
        return text
    check(f"dominoes: a push by {who}", pushes, pg)

    def keys():
        D.press(pg, "power", "next")
        pg.wait_for_function(f"{ROW}.now === 1")
        D.press(pg, "power", "push")
        pg.wait_for_function(f"{ROW}.rows[1].on === {ROW}.rows[1].n && {ROW}.rows[1].still", timeout=15000)
        expect("2 fixes close" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.shot(pg, f"dominoes-3-{who}")
        D.press(pg, "power", "push")
        pg.wait_for_function(f"{ROW}.rows[1].on === 0")
        want = D.js(pg, f"(s => {{ const r = s.rows[1]; return new Set([...r.tiles, ...(r.root < 0 ? [] : [r.root])]).size; }})({ROW})")
        i = D.js(pg, f"{ROW}.rows[1].tiles[0]")
        D.press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        got = len(D.js(pg, "__vr.sel().nodes"))
        expect(got == want, (got, want))
        D.run(pg, "select.clear")
        start(pg)
        if D.js(pg, "i => __vr.pickable([0.22, 1.3, -0.3]).includes(i)", i):
            tap_node(pg, i)
            pg.wait_for_function(f"{ROW}.rows.some(r => r.on && r.still)", timeout=8000)  # the words of the bar change until then, and Exit moves with them
            pg.wait_for_timeout(400)
        D.press(pg, "power", "close")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and D.js(pg, LEFT_BEHIND) == count, (count, D.js(pg, LEFT_BEHIND)))
        D.quiet(pg)
        return f"next, push, stand up, {got} selected, nothing left behind"
    check(f"dominoes: the keys by {who}", keys, pg)
    pg.context.close()


def check_dominoes(b, url):
    dominoes(b, url, False)


def check_dominoes_hand(b, url):
    dominoes(b, url, True)


def check_dominoes_findings(b, url):
    """Findings that hang on an image, a role and a package, made up for this test."""
    pg = D.page(b, url, more=lambda p: p.route("**/api/cypher", lambda r: r.fulfill(json=MADE_UP)))

    def rows():
        start(pg)
        s = D.js(pg, ROW)
        D.shot(pg, "dominoes-findings-0")
        expect(s["real"] and [len(r["tiles"]) for r in s["rows"]] == [14, 6, 4, 3] and "One fix closes 14 findings" in D.ops(pg, "power"), D.ops(pg, "power"))
        w = s["at"][0]
        D.js(pg, "w => aim('right', ...w)", w)
        pg.wait_for_timeout(200)
        D.js(pg, "trigger('right', 1)")
        pg.wait_for_function(f"{ROW}.rows[0].on > 6", timeout=8000)
        pg.screenshot(path=str(D.T.SHOTS / "desk-dominoes-findings-1.png"))
        D.js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{ROW}.rows[0].still", timeout=15000)
        rest_hands(pg)
        D.shot(pg, "dominoes-findings-2")
        D.quiet(pg)
        return D.ops(pg, "power")
    check("dominoes: findings, by the trigger", rows, pg)
    pg.context.close()


def check_dominoes_flat(b, url):
    """The mouse, on a plain screen, and with less motion."""
    pg = D.page(b, url, into=False, xr=False)

    def mouse():
        if D.js(pg, "!document.querySelector('#explore').hidden && !!document.querySelector('#explore').offsetParent"):
            pg.click("#explore")
        D.settle(pg)
        before = D.js(pg, "hash()")
        D.run(pg, "pref", key="reduceMotion", value=True)
        D.run(pg, "power", name="dominoes")
        pg.wait_for_function("__vr.S.power === 'dominoes'")
        pg.wait_for_timeout(1200)
        w = D.js(pg, "__vr.powers.on.state().at[0]")
        p = D.js(pg, "w => { const v = __vr.camera.position.clone().set(...w).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }", w)
        pg.mouse.move(*p)
        pg.wait_for_timeout(200)
        pg.mouse.click(*p)
        pg.wait_for_function("__vr.powers.on.state().rows[0].on === __vr.powers.on.state().rows[0].n", timeout=8000)
        D.shot(pg, "dominoes-flat")
        D.run(pg, "power")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the graph changed")
        D.quiet(pg)
        return "a click does it, at once"
    check("dominoes: by mouse, with less motion", mouse, pg)
    pg.context.close()
