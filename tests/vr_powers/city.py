"""Asset city: the model on the table, growing it, going inside a building, its rooms and doors, and the way out."""
import run_vr_desk_tests as D
from run_vr2_tests import LEFT, RIGHT, check, expect, pull

ST = "__vr.powers.on.state()"
COUNT = "() => { let r = __vr.ui.group; while (r.parent) r = r.parent; let n = 0; r.traverse(o => { if (o.isMesh && ['city'].includes(o.parent?.name) || o.name === 'city') n++; }); return [r.children.length, n]; }"
SQUEEZE = "([s, v]) => dev.controllers[s].updateButtonValue('squeeze', v)"


def start(pg):
    D.run(pg, "power", name="city")
    pg.wait_for_function("__vr.S.power === 'city'")


def still(pg):
    """Nothing flies, and what follows a hand has caught up."""
    pg.wait_for_function("(s => !s.flying && s.grow >= 1.5 && s.stage >= 1)(__vr.powers.on.state())", timeout=20000)
    pg.wait_for_timeout(450)


def st(pg):
    return D.js(pg, ST)


def at(pg, p, side="right"):
    D.aim(pg, p, side)
    pg.wait_for_timeout(300)


def free(pg, side="right", js="true"):
    """A building with links that the ray of this hand meets first, not behind the keys."""
    i = D.js(pg, "([o, js]) => { const ok = new Function('n', 'i', 'return ' + js), s = __vr.powers.on.state(); return __vr.S.nodes.find((n, i) => s.where(n.id) && ok(n, i) && __vr.S.G.adj[i].length > 1 && s.met(n.id)(o))?.id || null; }", [RIGHT if side == "right" else LEFT, js])
    expect(i, "no building to point at")
    return i


def point(pg, i, side="right"):
    at(pg, D.js(pg, f"i => {ST}.where(i)", i), side)


def spot(pg, k, side="right"):
    """Points at a room (0 to 8) or a door (9 and up)."""
    at(pg, D.js(pg, f"k => {ST}.spot(k)", k), side)


def go_in(pg, i):
    point(pg, i)
    expect(st(pg)["hot"] == i, (i, st(pg)["hot"]))
    pull(pg)
    pg.wait_for_function(f"{ST}.inside")
    still(pg)


def end(pg, before, count):
    D.press(pg, "power", "close", "left")
    pg.wait_for_function("!__vr.S.power")
    D.settle(pg)
    now = D.js(pg, COUNT)
    expect(now == count, ("something is left in the scene", count, now))
    expect(D.js(pg, "hash()") == before, "the document changed")
    expect(D.js(pg, "!!__vr.pickable().length"), "the graph did not come back")
    D.quiet(pg)


def check_city(b, url):
    pg = D.page(b, url)
    before, count = D.js(pg, "hash()"), D.js(pg, COUNT)

    def first():
        start(pg)
        still(pg)
        D.shot(pg, "city-start")
        s = st(pg)
        expect(s["buildings"] == D.nodes(pg) and s["districts"] > 2 and s["links"] > 0 and s["focus"], s)
        i = free(pg, js="n.category === 'AWSEC2Instance'")
        point(pg, i)
        s = st(pg)
        expect(s["hot"] == i == s["focus"], (i, s["hot"], s["focus"]))
        D.shot(pg, "city-point")
        return f"{s['buildings']} buildings in {s['districts']} districts, a ray finds one"
    check("city: it stands before the wearer, and a ray finds a building", first, pg)

    def inside():
        i = free(pg, js="n.category === 'AWSEC2Instance'")
        was = st(pg)
        go_in(pg, i)
        s = st(pg)
        expect(s["inside"] == i and len(s["rooms"]) == 9 and s["doors"], s)
        said = dict(s["rooms"])
        expect(said["lobby"] == "Open to the internet" and said["keys"] == "Nothing known", said)
        D.shot(pg, "city-inside")
        spot(pg, 8)
        expect(st(pg)["room"] == 8, st(pg)["room"])
        pull(pg)
        expect(st(pg)["open"] == "mail", st(pg)["open"])
        D.shot(pg, "city-mail")
        pull(pg)
        expect(st(pg)["open"] is None, "the card did not close")
        door = s["doors"][0]
        spot(pg, 9)
        D.shot(pg, "city-door")
        pull(pg)
        pg.wait_for_function(f"d => {ST}.inside === d", arg=door)
        still(pg)
        expect(st(pg)["doors"][0] == i, "the first door does not lead back")
        D.shot(pg, "city-next")
        D.press(pg, "power", "next")
        still(pg)
        expect(st(pg)["inside"] not in (door, None), st(pg)["inside"])
        D.press(pg, "power", "select")
        kept = st(pg)["inside"]
        expect(st(pg)["kept"] == kept and not D.T.sel(pg)["nodes"], "a card opens in front of the city")
        D.press(pg, "power", "street")
        pg.wait_for_function(f"!{ST}.inside")
        still(pg)
        now = st(pg)
        expect(D.T.close(now["at"], was["at"], 0.02) and abs(now["scale"] - was["scale"]) < 1e-3, (was["at"], now["at"]))
        return f"nine rooms, a card, {len(s['doors'])} doors, the next building and back to the same place"
    check("city: rooms, doors, and back to the street", inside, pg)

    def grows():
        D.T.rest_hands(pg)
        a = st(pg)
        D.press(pg, "power", "next")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-district")
        one = st(pg)
        expect(one["scale"] > 2 * a["scale"] and one["hood"] == 0, one["scale"])
        D.press(pg, "power", "street")
        still(pg)
        expect(D.T.close(st(pg)["at"], a["at"], 0.03), (a["at"], st(pg)["at"]))
        D.press(pg, "power", "street")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-street")
        s = st(pg)
        expect(abs(s["scale"] - 3) < 0.05 and abs(s["at"][1] - 0.03) < 0.05, (s["scale"], s["at"]))
        D.press(pg, "power", "street")
        still(pg)
        i = free(pg)
        point(pg, i)
        D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, -1)")
        pg.wait_for_timeout(700)
        D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        still(pg)
        z = st(pg)
        expect(z["scale"] > 1.8 * a["scale"], (a["scale"], z["scale"]))
        D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 1, 0)")
        pg.wait_for_timeout(400)
        D.js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        still(pg)
        expect(abs(st(pg)["yaw"] - z["yaw"]) > 0.15, "the stick does not turn it")
        D.press(pg, "power", "street")
        still(pg)
        return f"{a['scale']:.3f} m for a plot, a district at {one['scale']:.2f}, the street at {s['scale']:.1f}"
    check("city: it grows by the keys and by the stick", grows, pg)

    def drags():
        a = st(pg)
        p = D.js(pg, f"i => {ST}.where(i)", free(pg))
        at(pg, p)
        D.js(pg, "trigger('right', 1)")
        D.T.sweep(pg, [p, [p[0] + 0.25, p[1], p[2]]])
        D.js(pg, "trigger('right', 0)")
        still(pg)
        z = st(pg)
        expect(0.12 < z["at"][0] - a["at"][0] < 0.45 and not z["inside"] and abs(z["scale"] - a["scale"]) < 1e-4, (a["at"], z["at"], z["inside"]))
        for s in ("left", "right"):
            D.js(pg, SQUEEZE, [s, 1])
        D.js(pg, "async () => { const l = dev.controllers.left.position, r = dev.controllers.right.position, a = l.x, b = r.x; for (let k = 1; k <= 25; k++) { l.x = a - k * 0.008; r.x = b + k * 0.008; await new Promise(q => setTimeout(q, 16)); } }")
        pg.wait_for_timeout(300)
        for s in ("left", "right"):
            D.js(pg, SQUEEZE, [s, 0])
        still(pg)
        big = st(pg)
        expect(big["scale"] > 1.2 * z["scale"] and not big["grab"], (z["scale"], big["scale"]))
        D.T.rest_hands(pg)
        D.press(pg, "power", "street")
        still(pg)
        kept = st(pg)["kept"]
        end(pg, before, count)
        expect(D.T.sel(pg)["nodes"] == [kept], D.T.sel(pg))
        return f"a drag moves it {z['at'][0] - a['at'][0]:.2f} m, two hands make it {big['scale'] / z['scale']:.1f} times as large"
    check("city: a drag moves it, both hands make it grow, and nothing stays behind", drags, pg)

    def lights():
        D.run(pg, "theme")
        pg.wait_for_function("__vr.theme() === 'light'")
        # the fixture has no findings: some records are called findings here, in the page only
        n = D.js(pg, "() => { let k = 0; for (const n of __vr.S.G.nodes) if (n.category === 'AWSDNSRecord' && k++ < 6) { Object.defineProperty(n, 'was', { value: [n.category, n.labels], enumerable: false, configurable: true }); n.category = 'CVE'; n.labels = ['CVE']; } return k; }")
        expect(n, "no records")
        start(pg)
        still(pg)
        D.shot(pg, "city-light")
        s = st(pg)
        expect(0 < s["lamps"] and s["buildings"] < D.nodes(pg), s)
        expect("open finding" in D.ops(pg, "power"), D.ops(pg, "power"))
        D.press(pg, "power", "next")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-light-district")
        go_in(pg, free(pg))
        D.shot(pg, "city-light-inside")
        D.js(pg, "() => { for (const n of __vr.S.G.nodes) if (n.was) { [n.category, n.labels] = n.was; delete n.was; } }")
        end(pg, before, count)
        D.run(pg, "theme")
        return f"{s['lamps']} red lights"
    check("city: light theme, and findings are red lights", lights, pg)
    pg.context.close()


def check_city_hands(b, url):
    pg = D.page(b, url, hand=True)

    def pinch():
        before, count = D.js(pg, "hash()"), D.js(pg, COUNT)
        start(pg)
        still(pg)
        i = free(pg)
        go_in(pg, i)
        D.shot(pg, "city-hand")
        D.press(pg, "power", "street", "left")
        pg.wait_for_function(f"!{ST}.inside")
        a = st(pg)
        D.T.rest_hands(pg)
        still(pg)
        for s in ("right", "left"):
            D.js(pg, "s => trigger(s, 1)", s)
            pg.wait_for_timeout(150)
        D.js(pg, "async () => { const l = dev.hands.left.position, r = dev.hands.right.position, a = l.x, b = r.x; for (let k = 1; k <= 25; k++) { l.x = a - k * 0.008; r.x = b + k * 0.008; await new Promise(q => setTimeout(q, 16)); } }")
        pg.wait_for_timeout(300)
        for s in ("right", "left"):
            D.js(pg, "s => trigger(s, 0)", s)
        still(pg)
        z = st(pg)
        expect(z["scale"] > 1.2 * a["scale"], (a["scale"], z["scale"]))
        D.T.rest_hands(pg)
        end(pg, before, count)
        return f"a pinch goes inside, two pinches make it {z['scale'] / a['scale']:.1f} times as large"
    check("city: bare hands", pinch, pg)
    pg.context.close()


def check_city_lean(b, url):
    pg = D.page(b, url)

    def lean():
        start(pg)
        still(pg)
        i = free(pg)
        point(pg, i)
        p = D.js(pg, f"i => {ST}.where(i)", i)
        D.js(pg, "async p => { const h = dev.position, a = [h.x, h.y, h.z]; for (let k = 1; k <= 40; k++) { const t = k / 40 * 0.82; h.set(a[0] + (p[0] - a[0]) * t, a[1] + (p[1] + 0.1 - a[1]) * t, a[2] + (p[2] - a[2]) * t); await new Promise(q => setTimeout(q, 16)); } }", p)
        pg.wait_for_function(f"{ST}.inside", timeout=6000)
        return "the head goes into the building, and the wearer is inside"
    check("city: leaning in", lean, pg)
    pg.context.close()


def check_city_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        before = D.js(pg, "hash()")
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        still(pg)
        D.shot(pg, "city-flat")
        flat = "async i => { const T = await import('three'), v = new T.Vector3(...__vr.powers.on.state().where(i)).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"
        i = D.js(pg, f"() => {{ const s = {ST}, o = [__vr.camera.position.x, __vr.camera.position.y, __vr.camera.position.z]; return __vr.S.nodes.find((n, i) => s.where(n.id) && __vr.S.G.adj[i].length > 2 && s.met(n.id)(o)).id; }}")
        a = st(pg)
        pg.mouse.move(*D.js(pg, flat, i))
        pg.wait_for_timeout(250)
        expect(st(pg)["hot"] == i, (i, st(pg)["hot"]))
        pg.mouse.wheel(0, -300)
        still(pg)
        expect(st(pg)["scale"] > a["scale"] * 1.2, "the wheel does not make it grow")
        pg.mouse.wheel(0, 300)
        still(pg)
        pg.mouse.move(*D.js(pg, flat, i))
        pg.wait_for_timeout(200)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        pg.wait_for_function(f"{ST}.inside")
        still(pg)
        D.shot(pg, "city-flat-inside")
        pg.mouse.move(700, 300)
        pg.mouse.down()
        pg.mouse.move(400, 300, steps=10)
        pg.mouse.up()
        pg.wait_for_timeout(200)
        D.shot(pg, "city-flat-turned")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return "a click goes inside, the wheel makes it grow, Esc ends it"
    check("city: the mouse", mouse, pg)
    pg.context.close()


def check_city_changes(b, url):
    pg = D.page(b, url)

    def changes():
        before, count = D.js(pg, "hash()"), D.js(pg, COUNT)
        D.run(pg, "pref", key="reduceMotion", value=True)
        start(pg)
        pg.wait_for_timeout(200)
        s = st(pg)
        expect(s["grow"] >= 1 and not s["flying"], "it moves although it should not")
        i = free(pg)
        point(pg, i)
        pull(pg)
        expect(st(pg)["inside"] == i, "a press does not go inside at once")
        gone = st(pg)["doors"][0]
        n = s["buildings"]
        D.run(pg, "select.only", nodes=[gone])
        D.run(pg, "remove")
        pg.wait_for_function(f"n => {ST}.buildings < n", arg=n)
        expect(st(pg)["inside"] == i and gone not in st(pg)["doors"], "the door is still there")
        D.run(pg, "undo")
        pg.wait_for_function(f"n => {ST}.buildings === n", arg=n)
        expect(gone in st(pg)["doors"], "the door did not come back")
        D.press(pg, "power", "street")
        pg.wait_for_timeout(200)
        away = st(pg)["focus"]
        D.run(pg, "hide", ids=[away])  # the building that counts goes: another one takes its place, and the way to the street still works
        pg.wait_for_function(f"n => {ST}.buildings < n", arg=n)
        expect(st(pg)["focus"] not in (away, None), st(pg)["focus"])
        D.press(pg, "power", "street")
        pg.wait_for_timeout(300)
        expect(abs(st(pg)["scale"] - 3) < 0.05, st(pg)["scale"])
        D.run(pg, "undo")
        pg.wait_for_function(f"n => {ST}.buildings === n", arg=n)
        D.run(pg, "fit")
        D.press(pg, "power", "close", "left")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(D.js(pg, COUNT) == count and D.js(pg, "hash()") == before, "something is left")
        D.quiet(pg)
        return "without motion it is there at once; a node that goes takes its building and its door along, and Undo brings them back"
    check("city: reduced motion, and a canvas that changes", changes, pg)
    pg.context.close()


def check_city_large(b, url):
    pg = D.page(b, url)

    def large():
        """2,000 assets and 4,000 links, made up in the page: how much is drawn, and how long a frame thinks."""
        D.js(pg, """() => { const S = __vr.S, G = S.G, n = 2000, cats = [...new Set(G.nodes.map(d => d.category))]; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
          const nodes = Array.from({ length: n }, (_, i) => ({ kind: 'node', id: 'm' + i, labels: [cats[i % cats.length]], category: cats[i % cats.length], props: { name: 'made-up-' + i, account_id: 'account-' + Math.floor(rnd() ** 2 * 14) }, degree: 0 }));
          const curves = Array.from({ length: 4000 }, (_, k) => ({ key: 'c' + k, type: 'LINK', a: Math.floor(rnd() ** 3 * n), b: Math.floor(rnd() * n), ids: ['e' + k], count: 1 })), adj = nodes.map(() => []); curves.forEach((c, k) => { adj[c.a].push({ to: c.b, k }); adj[c.b].push({ to: c.a, k }); });
          const nameOf = __vr.app.nameOf; window.__keep = G; S.G = { ...G, nodes, curves, adj, index: new Map(nodes.map((d, i) => [d.id, i])), hidden: new Uint8Array(n), curveHidden: new Uint8Array(4000), grey: null }; void nameOf; }""")
        t = D.js(pg, "async () => { const t = performance.now(); await __vr.run({ cmd: 'power', args: { name: 'city' } }); return performance.now() - t; }")
        still(pg)
        D.shot(pg, "city-large")
        pg.wait_for_timeout(1500)
        s = D.js(pg, "() => ({ draws: __vr.stats.draws, tris: __vr.stats.tris, js: __vr.stats.jsMs, n: __vr.powers.on.state().buildings })")
        D.press(pg, "power", "street")
        still(pg)
        D.T.rest_hands(pg)
        D.shot(pg, "city-large-street")
        D.js(pg, "() => { __vr.powers.stop(); __vr.S.G = window.__keep; }")
        expect(s["n"] == 2000 and s["draws"] < 260 and s["tris"] < 400000, s)
        return f"{t:.0f} ms to start, {s['draws']} draws and {s['tris']} triangles for both eyes, {s['js']:.1f} ms of JS in a frame"
    check("city: 2,000 assets", large, pg)
    pg.context.close()
