"""The six layouts on the wrist and the way out of a power, with controllers and with bare hands, in both rooms."""
import base64

import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers.wrist import down, key, look, point, shot, start

js, run = D.js, D.run
GRAPH, MODEL = ("sphere", "layers", "radial", "hierarchical", "families", "force"), ("layers", "force", "radial", "hierarchical", "families", "wall")
NAME, STEPS = "__vr.S.doc.layout.name", "__vr.app.history.list().at"
POS = "() => { const G = __vr.S.G, s = __vr.S.rest || __vr.S.pos; return Array.from(s.slice(0, G.nodes.length * 3)).map(v => +v.toFixed(3)); }"


def close_up(pg, name, theme=True):
    """The display by itself, dark and light, as the panel is painted."""
    for t in ("dark", "light") if theme else ("dark",):
        js(pg, "t => (document.body.classList.contains('light') ? 'light' : 'dark') === t || __vr.run({ cmd: 'theme' })", t)
        pg.wait_for_timeout(350)
        url = js(pg, "() => { const c = __vr.ui.panel('wrist').surface?.canvas; return c?.toDataURL ? c.toDataURL() : null; }")
        if url:
            (D.T.SHOTS / f"wrist-face-{name}-{t}.png").write_bytes(base64.b64decode(url.split(",")[1]))


def model(pg, on=True):
    run(pg, "model.open" if on else "model.close")
    pg.wait_for_function(f"__vr.S.room === '{'model' if on else 'graph'}' && !__vr.S.busy", timeout=60000)
    D.settle(pg)


def looks(b, url, hand):
    who = "hand" if hand else "controller"
    pg = start(b, url, hand)

    def all_six(names, room):
        def go():
            look(pg)
            n = js(pg, STEPS)
            for k in names:
                key(pg, "layout/" + k)
                expect(js(pg, NAME) == k, f"{k} does not light at once: {js(pg, NAME)}")
                D.settle(pg)
                pg.wait_for_function("!__vr.S.looking", timeout=20000)
                expect(js(pg, NAME) == k and js(pg, "W().on"), (k, js(pg, NAME), js(pg, "W()")))
            expect(js(pg, STEPS) == n + 6, (n, js(pg, STEPS)))
            shot(pg, f"looks-{room}-{who}")
            was = js(pg, POS)
            key(pg, "key/0")
            D.settle(pg)
            expect(js(pg, NAME) == names[-2] and js(pg, POS) != was, "Undo did not bring the picture before")
            down(pg)
            return "six in one opening, one step each, Undo below"
        return go
    check(f"wrist: all six layouts of the graph, by {who}", all_six(GRAPH, "graph"), pg)
    model(pg)
    check(f"wrist: all six layouts of the data model, by {who}", all_six(MODEL, "model"), pg)
    model(pg, False)

    def early():
        was = js(pg, NAME)
        look(pg)
        point(pg, "layout/layers")  # and the ray stays there while the wrist goes and comes back
        spot = js(pg, "(() => { const v = __vr.buttonAt('wrist', 'layout/layers'); return [...v]; })()")
        down(pg)
        js(pg, "a => aim('right', ...a)", spot)
        got = js(pg, """async () => { const p = __vr.ui.panel('wrist'), n = __vr.ran.length, frame = () => new Promise(ok => setTimeout(ok, 4)); await watchPose(); while (!p.visible) await frame(); for (let k = 0; k < 60 && !__vr.hovers().some(h => /wrist/.test(h.key)); k++) await frame();
          trigger('right', 1); const at = performance.now() - p.since; await new Promise(ok => setTimeout(ok, 70)); trigger('right', 0); await new Promise(ok => setTimeout(ok, 250)); return [at, __vr.ran.slice(n).map(r => r.cmd || r), __vr.said]; }""")
        expect(got[0] < 200 and not got[1] and js(pg, NAME) == was, got)
        pg.wait_for_function("W().held")
        pg.wait_for_timeout(300)
        key(pg, "layout/layers")
        expect(js(pg, NAME) == "layers", js(pg, NAME))
        D.settle(pg)
        down(pg)
        return f"a press after {got[0]:.0f} ms did nothing"
    check(f"wrist: a press as it opens does nothing, by {who}", early, pg)

    def working():
        look(pg)
        n, was, name = js(pg, STEPS), js(pg, POS), js(pg, NAME)
        js(pg, "() => { const run = __vr.sim.layout; window.slow = run; __vr.sim.layout = async (...a) => { const r = await run(...a); if (r) await new Promise(ok => setTimeout(ok, 1500)); return r; }; }")
        key(pg, "layout/families")
        pg.wait_for_timeout(200)
        expect(js(pg, "__vr.S.looking") == "families", js(pg, "__vr.S.looking"))
        close_up(pg, f"working-{who}", False)
        shot(pg, f"working-{who}")
        key(pg, "key/0")
        pg.wait_for_timeout(300)
        expect(js(pg, "__vr.S.looking") is None and js(pg, NAME) == name and js(pg, STEPS) == n, (js(pg, "__vr.S.looking"), js(pg, NAME), js(pg, STEPS), n))
        pg.wait_for_timeout(1700)
        D.settle(pg)
        expect(js(pg, POS) == was and js(pg, STEPS) == n and not js(pg, "__vr.app.history.canRedo"), "it came back")
        key(pg, "layout/sphere")
        pg.wait_for_timeout(200)
        key(pg, "layout/families")
        js(pg, "() => { __vr.sim.layout = window.slow; }")
        pg.wait_for_function("!__vr.S.looking", timeout=20000)
        D.settle(pg)
        expect(js(pg, STEPS) == n + 1 and js(pg, NAME) == "families", (js(pg, STEPS), n, js(pg, NAME)))
        down(pg)
        D.quiet(pg)
        return "Undo ends it and nothing is left; of two quick choices the second counts, in one step"
    check(f"wrist: Undo and another choice while one works, by {who}", working, pg)
    pg.context.close()


def check_looks(b, url):
    looks(b, url, False)


def check_looks_hand(b, url):
    looks(b, url, True)


def check_faces(b, url):
    """Pictures of every state, and nothing is painted while the ray goes over the pictures."""
    pg = start(b, url)

    def faces():
        look(pg)
        close_up(pg, "graph")
        n = js(pg, "__vr.ui.panel('wrist').surface.tex.version")
        for k in GRAPH:
            point(pg, "layout/" + k)
        now = js(pg, "__vr.ui.panel('wrist').surface.tex.version")
        expect(now == n, f"painted {now - n} times")
        shot(pg, "face-hover")
        down(pg)
        ids = js(pg, "__vr.S.G.nodes.filter(n => n.kind === 'node').slice(0, 3).map(n => n.id)")
        for i in ids[:2]:
            run(pg, "pocket.put", id=i)
        look(pg)
        close_up(pg, "pockets")
        shot(pg, "face-pockets")
        run(pg, "pocket.put", id=ids[2])
        key(pg, "path")
        close_up(pg, "choose", False)
        key(pg, "path")
        down(pg)
        model(pg)
        look(pg)
        close_up(pg, "model")
        shot(pg, "face-model")
        down(pg)
        run(pg, "model.layouts")
        D.wait_open(pg, "model-layouts")
        D.settle(pg)
        shot(pg, "panel-model")
        D.press(pg, "model-layouts", "layout/layers")
        D.settle(pg)
        expect(js(pg, NAME) == "layers" and not js(pg, "__vr.ui.isOpen('model-layouts')"), "the list stays, or no layout")
        shot(pg, "panel-model-after")
        model(pg, False)
        run(pg, "layout.pick", name="hierarchical")
        D.settle(pg)
        run(pg, "panel", name="layout")
        D.wait_open(pg, "layout")
        D.settle(pg)
        shot(pg, "panel-graph")
        run(pg, "panel", name="layout")
        D.quiet(pg)
        return "nothing is painted for pointing"
    check("wrist: its faces, dark and light", faces, pg)
    pg.context.close()


def leaving(b, url, hand):
    who = "hand" if hand else "controller"
    pg = start(b, url, hand)

    def every():
        names = js(pg, "async () => (await import('/vr/powers.js')).POWERS.map(p => p.name)")
        was = js(pg, NAME)
        for name in names:
            run(pg, "power", name=name)
            pg.wait_for_function("n => __vr.S.power === n", arg=name)
            pg.wait_for_timeout(900)
            look(pg)
            n = js(pg, "__vr.ui.panel('wrist').list.zones.map(z => z.id)")
            expect("exit" in n and not any(z.startswith("layout") for z in n), n)
            shot(pg, f"exit-{name}-{who}")
            close_up(pg, f"power-{name}", name in ("globe", "blade"))
            key(pg, "exit")
            pg.wait_for_function("!__vr.S.power", timeout=5000)
            pg.wait_for_timeout(400)
            expect(js(pg, NAME) == was and not js(pg, "W().on"), (name, js(pg, NAME), js(pg, "W()")))
            down(pg)
            D.settle(pg)
        return ", ".join(names)
    check(f"wrist: Exit from every power, by {who}", every, pg)

    def gripped():
        for inside in (False, True):
            run(pg, "power", name="globe")
            pg.wait_for_function("__vr.S.power === 'globe'")
            pg.wait_for_timeout(1300)
            js(pg, "() => { for (const [s, k] of [['right', 1], ['left', -1]]) { dev.controllers[s].position.set(k * 0.14, 1.42, -0.42); dev.controllers[s].quaternion.set(0, 0, 0, 1); } }")
            js(pg, "['left', 'right'].forEach(s => dev.controllers[s].updateButtonValue('squeeze', 1))")
            pg.wait_for_timeout(500)
            expect(js(pg, "__vr.powers.on.held") == 2 or js(pg, "!!__vr.powers.on.held"), "it is not held")
            if inside:
                for x in (0.2, 0.3, 0.42, 0.55, 0.65):
                    js(pg, "x => { for (const [s, k] of [['right', 1], ['left', -1]]) dev.controllers[s].position.set(k * x, 1.42, -0.42); }", x)
                    pg.wait_for_timeout(150)
                pg.wait_for_timeout(500)
                st_in = js(pg, "__vr.powers.on.inside")
            js(pg, "dev.controllers.left.updateButtonValue('squeeze', 0)")  # the other hand still holds its grip
            pg.wait_for_timeout(150)
            look(pg)
            shot(pg, f"exit-held-{'inside' if inside else 'outside'}")
            key(pg, "exit")
            pg.wait_for_function("!__vr.S.power", timeout=5000)
            js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
            pg.wait_for_timeout(500)
            down(pg)
            D.settle(pg)
        D.quiet(pg)
        return f"held with one grip, and from the inside ({st_in})"
    if not hand:
        check("wrist: Exit while the globe is held", gripped, pg)
    pg.context.close()


def check_exit(b, url):
    leaving(b, url, False)


def check_exit_hand(b, url):
    leaving(b, url, True)


def check_without(b, url):
    """No display: the lower bar and its panels are the way."""
    pg = start(b, url)

    def bar():
        for how in ("off", "one"):
            if how == "off":
                run(pg, "pref", key="wrist", value=False)
            else:
                run(pg, "pref", key="wrist", value=True)
                js(pg, "(() => { dev.controllers.left.connected = false; })()")
                pg.wait_for_timeout(700)
            run(pg, "panel", name="layout")
            D.wait_open(pg, "layout")
            for k in ("families", "layers"):
                D.press(pg, "layout", "layout/" + k)
                D.settle(pg)
                expect(js(pg, NAME) == k, (how, k))
            expect(js(pg, "__vr.ui.isOpen('layout')"), "it closed")
            run(pg, "panel", name="layout")
            model(pg)
            D.view(pg, "families")
            D.settle(pg)
            expect(js(pg, NAME) == "families", how)
            model(pg, False)
        js(pg, "(() => { dev.controllers.left.connected = true; })()")
        D.quiet(pg)
        return "in both rooms, with the display off and with one controller"
    check("wrist: a layout without the display", bar, pg)
    pg.context.close()


def check_left(b, url):
    """Who points with the left hand wears the display on the right wrist."""
    pg = start(b, url)

    def other():
        run(pg, "pref", key="mainHand", value="left")
        js(pg, "(() => { const o = input('right'); o.position.set(0.05, 1.3, -0.38); pose(o, 85, 5, 50); const l = input('left'); l.position.set(-0.25, 1.3, -0.2); pose(l, 0, 30); })()")
        pg.wait_for_function("W().on && W().held && W().seen", timeout=8000)
        pg.wait_for_timeout(300)
        js(pg, "aim('left', ...__vr.buttonAt('wrist', 'layout/hierarchical'))")
        js(pg, "(async () => { await new Promise(ok => setTimeout(ok, 150)); trigger('left', 1); await new Promise(ok => setTimeout(ok, 80)); trigger('left', 0); })()")
        pg.wait_for_timeout(200)
        expect(js(pg, NAME) == "hierarchical", js(pg, NAME))
        D.settle(pg)
        shot(pg, "left-main")
        run(pg, "pref", key="mainHand", value="right")
        D.quiet(pg)
        return "on the right wrist, pressed by the left hand"
    check("wrist: with the left hand as the main hand", other, pg)
    pg.context.close()
