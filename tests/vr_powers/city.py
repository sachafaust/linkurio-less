"""Asset city: the model on the table, growing it, going inside a building, its rooms and doors, and the way out."""
import run_vr_desk_tests as D
from run_vr2_tests import LEFT, RIGHT, check, expect, pull

ST = "__vr.powers.on.state()"


def start(pg):
    D.run(pg, "power", name="city")
    pg.wait_for_function("__vr.S.power === 'city'")


def still(pg):
    pg.wait_for_function("(s => !s.flying && s.grow >= 1.5 && s.stage >= 1)(__vr.powers.on.state())", timeout=20000)
    pg.wait_for_timeout(350)


def at(pg, p, side="right"):
    D.aim(pg, p, side)
    pg.wait_for_timeout(300)


def free(pg, side="right", js="true"):
    """A building that a ray of this hand meets first, with links to walk on."""
    i = D.js(pg, "([o, js]) => { const ok = new Function('n', 'i', 'return ' + js), s = __vr.powers.on.state(); return __vr.S.nodes.find((n, i) => s.where(n.id) && ok(n, i) && __vr.S.G.adj[i].length > 1 && s.met(n.id)(o))?.id || null; }", [RIGHT if side == "right" else LEFT, js])
    expect(i, "no building to point at")
    return i


def scene(pg):
    return D.js(pg, "() => { const g = __vr.view ? __vr.powers : null; let r = __vr.ui.group; while (r.parent) r = r.parent; let n = 0; r.traverse(() => n++); return n; }")


def check_city(b, url):
    pg = D.page(b, url)
    before = D.js(pg, "hash()")

    def first():
        start(pg)
        still(pg)
        D.shot(pg, "city-start")
        s = D.js(pg, ST)
        expect(s["buildings"] > 100 and s["districts"] > 2 and s["links"] > 0, s)
        i = free(pg, js="n.category === 'AWSEC2Instance'")
        at(pg, D.js(pg, f"i => {ST}.where(i)", i))
        s = D.js(pg, ST)
        expect(s["hot"] == i == s["focus"], (i, s["hot"], s["focus"]))
        D.shot(pg, "city-point")
        pull(pg)
        pg.wait_for_timeout(150)
        pg.screenshot(path=str(D.T.SHOTS / "desk-city-going.png"))
        pg.wait_for_function(f"{ST}.inside")
        still(pg)
        D.shot(pg, "city-inside")
        s = D.js(pg, ST)
        D.js(pg, "([p]) => aim('right', ...p)", [D.js(pg, ST.replace("state()", "state().spot(8)"))])
        pg.wait_for_timeout(300)
        pull(pg)
        D.shot(pg, "city-mail")
        pull(pg)
        D.press(pg, "power", "street")
        pg.wait_for_timeout(700)
        D.shot(pg, "city-back")
        D.press(pg, "power", "next")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-district")
        D.press(pg, "power", "street")
        still(pg)
        D.press(pg, "power", "street")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-street")
        return f"{s['buildings']} buildings"
    check("city: it stands on the table, and a press goes inside", first, pg)
    pg.context.close()
