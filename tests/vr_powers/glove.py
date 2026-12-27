"""What is worn on the wrist (static/vr/glove.js, put on by static/vr/wear.js), in the app as it is: the cuff, the menu that unfolds
out of it, its models, the pockets, the way out of a power, and what is left when it cannot be drawn."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers import wrist as W

js, run = D.js, D.run
GRAPH, MODEL = ("layers", "force", "radial", "hierarchical", "families", "sphere"), ("layers", "force", "radial", "hierarchical", "families", "wall")
NAME = "__vr.S.doc.layout.name"
HELP = """() => { window.G = () => __vr.wear.state(); window.B = () => __vr.wear.board;
  /** Where the tip of the right index finger is to go: out from the middle of a control, in metres. */
  window.tipTo = async (id, from, to, n = 20) => { const { Vector3 } = await import('three'), o = input('right'), p = __vr.ui.panel('wrist'), c = __vr.buttonAt('wrist', id).toArray(), out = new Vector3(0, 0, 1).transformDirection(p.mesh.matrixWorld), s = C().touchAt(1), at = [o.position.x, o.position.y, o.position.z], off = s.map((v, i) => v - at[i]);
    for (let k = 0; k <= n; k++) { const d = from + (to - from) * k / n; o.position.set(...[0, 1, 2].map(i => c[i] + out.getComponent(i) * d - off[i])); await new Promise(r => setTimeout(r, 16)); } }; }"""


def start(b, url, hand=False, theme=None, **kw):
    pg = D.page(b, url, hand=hand, **kw)
    js(pg, W.SETUP)
    js(pg, HELP)
    js(pg, "pose(dev, 0, -15, 0)")
    if theme:
        run(pg, "theme")
    W.down_ready(pg)
    return pg


def shot(pg, name, wait=250):
    pg.wait_for_timeout(wait)
    pg.screenshot(path=str(D.T.SHOTS / f"glove-{name}.png"))


def rest(pg, at=(-0.13, 1.28, -0.42), yaw=-8, pitch=-12, roll=0):
    """The arm in front of the wearer, as in work: the back of the hand is up, and nothing is open."""
    js(pg, "([p, a]) => { input('left').position.set(...p); pose(input('left'), ...a); }", [list(at), [yaw, pitch, roll]])
    pg.wait_for_timeout(300)


def model(pg, on=True):
    run(pg, "model.open" if on else "model.close")
    pg.wait_for_function(f"__vr.S.room === '{'model' if on else 'graph'}' && !__vr.S.busy", timeout=60000)
    D.settle(pg)


def ready_finger(pg):
    js(pg, "(() => { const o = dev.hands.right; o.position.set(0.25, 1.35, -0.2); pose(o, 0, 0); })()")
    pg.wait_for_timeout(200)


def unpainted(pg):
    """The panel under the glove has no picture of its own: none was painted, and no texture of its size is there."""
    p = js(pg, "(() => { const p = __vr.ui.panel('wrist'); return { n: p.uploads, w: p.surface?.canvas.width ?? 1, seen: p.mesh.material.visible, covered: p.covered }; })()")
    expect(p == {"n": 0, "w": 1, "seen": False, "covered": True}, p)


def faces(b, url, hand, theme=None):
    who = ("hand" if hand else "controller") + ("-light" if theme else "")
    pg = start(b, url, hand, theme)

    def worn():
        rest(pg)
        s = js(pg, "G()")
        shot(pg, f"closed-{who}")
        expect(s["worn"] and s["open"] == 0 and s["draws"] <= 3 and s["bare"] == hand, s)
        b_ = js(pg, "({ ...B(), n: __vr.S.G.counts.nodes })")
        expect(b_["count"] == str(b_["n"]) and b_["unit"] == "nodes", b_)
        return f"{b_['count']} {b_['unit']}, {s['draws']} draw call, {s['tris']:.0f} triangles"
    check(f"glove: the cuff is there before anything is turned, {who}", worn, pg)

    def cue():
        pg.wait_for_function("G().hint", timeout=12000)
        shot(pg, f"hint-{who}", 60)
        pg.wait_for_function("!G().hint", timeout=9000)
        expect(not js(pg, "__vr.store.prefs().knowsWrist"), "it counts as opened")
        W.look(pg)
        expect(js(pg, "__vr.store.prefs().knowsWrist"), "it was not kept that it was opened")
        W.down(pg)
        rest(pg)
        pg.wait_for_timeout(5500)
        expect(not js(pg, "G().hint"), "it goes on teaching")
        return "in turns with the readout, until it was opened once"
    if hand and not theme:
        check("glove: the cue for who has never opened it", cue, pg)

    def opens():
        js(pg, "(() => { const g = __vr.wear.glove, u = g.update; g.update = (s, p, dt) => u(s, p, window.slow && s.on ? Math.min(dt, G().open < 0.24 ? 0.02 : 0) : dt); window.slow = true; })()")
        js(pg, "watchPose()")
        pg.wait_for_function("W().on && G().open > 0.23", timeout=8000)
        shot(pg, f"opening-{who}", 60)
        js(pg, "window.slow = false")
        W.look(pg)
        s = js(pg, "G()")
        shot(pg, f"open-{who}")
        expect(s["open"] == 1 and s["draws"] <= 2 + 8, s)
        unpainted(pg)
        return f"{s['draws']} draw calls, {s['tris']:.0f} triangles; the panel under it is not painted"
    check(f"glove: a turn of the wrist unfolds it, {who}", opens, pg)

    def lifts():
        W.point(pg, "layout/layers")
        pg.wait_for_function("G().hot === 'layout/layers' && G().parts['layout/layers'][0] > 0.007", timeout=5000)
        shot(pg, f"lifted-{who}")
        up = js(pg, "G().uploads")
        if not hand:  # the motor of the controller that points, in place of the emulated one
            js(pg, "(() => { window.pulses = []; const pad = dev.activeInputs.find(q => q.inputSource.handedness === 'right').inputSource.gamepad; Object.defineProperty(pad, 'hapticActuators', { configurable: true, value: [{ pulse(p, ms) { pulses.push([p, ms]); return Promise.resolve(true); } }] }); })()")
        W.point(pg, "layout/families")
        pg.wait_for_function("G().hot === 'layout/families'", timeout=5000)
        pg.wait_for_timeout(200)
        expect(hand or js(pg, "pulses.length") == 1, "the models are not ticked off one by one")
        s = js(pg, "G()")
        expect(s["uploads"] == up, "pointing painted a picture")
        expect(s["parts"]["layout/layers"][0] < 0.002, s["parts"])
        js(pg, "trigger('right', 1)")
        pg.wait_for_function("G().parts['layout/families'][0] < 0", timeout=5000)
        js(pg, "trigger('right', 0)")
        pg.wait_for_function(f"{NAME} === 'families'", timeout=8000)
        D.settle(pg)
        shot(pg, f"chosen-{who}")
        run(pg, "undo")
        D.settle(pg)
        return "it lifts, goes down under a press, and is chosen"
    check(f"glove: a model comes to the ray, {who}", lifts, pg)

    def six(names, room, touch):
        def go():
            if touch:
                ready_finger(pg)
            W.look(pg)
            n = js(pg, "__vr.app.history.list().at")
            for k in names:
                if touch:
                    js(pg, "async k => { await tipTo(k, 0.1, -0.012); await tipTo(k, -0.012, 0.1, 10); }", "layout/" + k)
                else:
                    W.key(pg, "layout/" + k)
                pg.wait_for_function(f"k => {NAME} === k", arg=k, timeout=8000)
                D.settle(pg)
                pg.wait_for_function("!__vr.S.looking", timeout=20000)
                pg.wait_for_timeout(120)
                lit = js(pg, "B().looks.filter(q => q.on).map(q => q.id)")
                expect(lit == [k] and js(pg, "G().open") == 1, (k, lit, js(pg, "G().open")))
            shot(pg, f"six-{room}-{'touch' if touch else 'ray'}-{who}")
            if touch:
                js(pg, "async () => { await tipTo('key/0', 0.1, -0.012); await tipTo('key/0', -0.012, 0.1, 10); }")
            else:
                W.key(pg, "key/0")
            pg.wait_for_function(f"k => {NAME} === k", arg=names[-2], timeout=8000)
            D.settle(pg)
            expect(js(pg, "__vr.app.history.list().at") == n + 5, "more than one step for a layout")
            unpainted(pg)
            W.down(pg)
            return "all six in one opening, and Undo below them"
        return go
    if not theme:
        check(f"glove: the six layouts of the graph by ray, {who}", six(GRAPH, "graph", False), pg)
        if hand:
            check("glove: the six layouts of the graph by fingertip", six(GRAPH, "graph", True), pg)
        W.down_ready(pg)
        model(pg)
        check(f"glove: the six layouts of the data model by ray, {who}", six(MODEL, "model", False), pg)
        if hand:
            check("glove: the six layouts of the data model by fingertip", six(MODEL, "model", True), pg)
        rest(pg)
        shot(pg, f"model-closed-{who}")
        model(pg, False)

    def kept():
        W.down(pg)  # an open menu keeps its shape: the pockets join it when it opens next
        ids = js(pg, "__vr.S.G.nodes.filter(n => n.kind === 'node').slice(0, 2).map(n => n.id)")
        for i in ids:
            run(pg, "pocket.put", id=i)
        rest(pg)
        shot(pg, f"closed-pocket-{who}", 500)
        W.look(pg)
        expect(js(pg, "B().pockets.filter(Boolean).length") == 2 and "path" in js(pg, "G().parts"), js(pg, "B()"))
        W.point(pg, "pocket/0")
        shot(pg, f"pockets-{who}")
        W.key(pg, "pocket/1")
        pg.wait_for_function("id => __vr.S.sel.nodes.has(id)", arg=ids[1], timeout=8000)
        D.settle(pg)
        W.down(pg)
        rest(pg)
        expect(js(pg, "B().selected") == "1", js(pg, "B().selected"))
        shot(pg, f"selected-{who}", 400)
        run(pg, "select.clear")
        for i in (0, 1):
            run(pg, "pocket.empty", i=i)
        return "two kept nodes, and a press goes to one"
    check(f"glove: the pockets, {who}", kept, pg)

    def power():
        W.down(pg)
        run(pg, "power", name="shockwave")
        pg.wait_for_function("__vr.S.power === 'shockwave'")
        rest(pg)
        shot(pg, f"power-closed-{who}")
        W.look(pg)
        shot(pg, f"power-{who}")
        W.key(pg, "exit")
        pg.wait_for_function("!__vr.S.power", timeout=8000)
        W.down(pg)
        run(pg, "power", name="time")
        pg.wait_for_function("__vr.S.power === 'time'")
        W.look(pg)
        shot(pg, f"power-tools-{who}", 500)
        expect(js(pg, "B().power.tools.length") >= 1, js(pg, "B().power"))
        W.key(pg, "exit")
        pg.wait_for_function("!__vr.S.power", timeout=8000)
        W.down(pg)
        unpainted(pg)
        D.quiet(pg)
        return "Exit ends it, with and without keys of its own"
    check(f"glove: the way out of a running power, {who}", power, pg)
    pg.context.close()


def check_glove_controller(b, url):
    faces(b, url, False)


def check_glove_hand(b, url):
    faces(b, url, True)


def check_glove_light_controller(b, url):
    faces(b, url, False, "light")


def check_glove_light_hand(b, url):
    faces(b, url, True, "light")


def check_glove_states(b, url):
    """What the readout and the menu do when something else is the case, by bare hand."""
    pg = start(b, url, True)

    def lost():
        js(pg, "(() => { const s = __vr.S; window.was = s.online; s.online = false; s.down = 'The Mac does not answer'; __vr.app.touch(); })()")
        rest(pg)
        shot(pg, "lost", 500)
        expect(js(pg, "B().connected") is False, "it does not say so")
        W.look(pg)
        shot(pg, "lost-open", 400)
        js(pg, "(() => { __vr.S.online = true; __vr.S.down = ''; __vr.app.touch(); })()")
        W.down(pg)
        return "it says that the connection is lost"
    check("glove: no connection", lost, pg)

    def finger():
        W.look(pg)
        ready_finger(pg)
        js(pg, "tipTo('layout/hierarchical', 0.12, 0.03)")
        pg.wait_for_function("G().hot === 'layout/hierarchical' && G().parts['layout/hierarchical'][0] > 0.004", timeout=5000)
        shot(pg, "finger")
        js(pg, "tipTo('layout/hierarchical', 0.03, 0.008)")
        pg.wait_for_timeout(200)
        low = js(pg, "G().parts['layout/hierarchical'][0]")
        js(pg, "tipTo('layout/hierarchical', 0.008, 0.09)")
        W.down(pg)
        expect(low < 0.002, f"it stands {low * 1000:.0f} mm out, through the finger")
        return "it comes to meet the finger, and gives way before it"
    check("glove: a model and a fingertip", finger, pg)

    def pocket():
        i = W.target(pg)
        W.fetch(pg, i, True)
        js(pg, "(() => { input('left').position.set(-0.2, 1.2, -0.35); pose(input('left'), 0, 0); })()")
        pg.wait_for_function("W().on && W().held && __vr.app.data.wrist.holding", timeout=8000)
        pg.wait_for_timeout(400)
        W.point(pg, "pocket/1")
        pg.wait_for_function("__vr.app.data.wrist.target === 1 && B().target === 1", timeout=5000)
        shot(pg, "pocket-target")
        js(pg, "trigger('right', 0)")
        pg.wait_for_function("!!C().pockets.list[1] && !!B().pockets[1]", timeout=5000)
        W.down(pg)
        run(pg, "pocket.empty", i=1)
        return "the socket lights up, and takes it"
    check("glove: a node goes into a socket", pocket, pg)

    def drops():
        rest(pg)
        js(pg, "(() => { const h = __vr.app.powers && dev.hands.left; h.connected = false; })()")
        pg.wait_for_function("!G().worn", timeout=4000)
        js(pg, "(() => { dev.hands.left.connected = true; })()")
        pg.wait_for_function("G().worn", timeout=6000)
        rest(pg)
        W.look(pg)  # and a few frames without it, while the menu is open, take nothing away
        js(pg, "(() => { const g = __vr.wear.glove, u = g.update; window.blind = 0; g.update = (s, p, dt) => { if (window.blind > 0) { window.blind -= dt; s.seen = false; } u(s, p, dt); }; window.blind = 0.15; })()")
        pg.wait_for_timeout(100)
        soon = js(pg, "[G().worn, G().open]")
        pg.wait_for_timeout(300)
        after = js(pg, "[G().worn, G().open]")
        W.down(pg)
        expect(soon == [True, 1] and after == [True, 1], (soon, after))
        return "gone with the hand, back with the hand, and no blink for a few lost frames"
    check("glove: tracking is lost and comes back", drops, pg)

    def again():
        cdp = pg.context.new_cdp_session(pg)

        def held():
            cdp.send("HeapProfiler.collectGarbage")
            pg.wait_for_timeout(150)
            cdp.send("HeapProfiler.collectGarbage")
            m = js(pg, "({ ...G().memory, builds: G().builds, uploads: G().uploads })")
            return m, cdp.send("Runtime.getHeapUsage")["usedSize"] / 1e6
        for _ in range(4):
            W.look(pg)
            W.down(pg)
        (a, heap0) = held()
        n = js(pg, """async () => { const wait = async f => { for (let i = 0; i < 400 && !f(); i++) await new Promise(r => setTimeout(r, 12)); return f(); }; let n = 0; await watchPose(); const o = input('left'), q = { x: o.quaternion.x, y: o.quaternion.y, z: o.quaternion.z, w: o.quaternion.w }, p = [o.position.x, o.position.y, o.position.z];
          for (let i = 0; i < 50; i++) { o.position.set(...p); o.quaternion.set(q.x, q.y, q.z, q.w); if (await wait(() => G().open === 1)) n++; armDown(); await wait(() => G().open === 0); await new Promise(r => setTimeout(r, 60)); } return n; }""")
        (z, heap1) = held()
        expect(n >= 50, f"it opened {n} times")
        expect(a == z, f"something was built, painted or kept: {a} {z}")
        expect(heap1 - heap0 < 3, f"the memory of the page grew from {heap0:.1f} to {heap1:.1f} MB")
        return f"{n} openings: {heap0:.1f} MB before, {heap1:.1f} MB after; {z}"
    check("glove: fifty openings leave nothing behind", again, pg)

    def still():
        run(pg, "pref", key="reduceMotion", value=True)
        js(pg, "(() => { const g = __vr.wear.glove, u = g.update; window.part = 0; g.update = (s, p, dt) => { u(s, p, dt); const k = G().open; if (k > 0 && k < 1) window.part++; }; })()")
        W.look(pg)
        W.point(pg, "layout/layers")
        pg.wait_for_function("G().hot === 'layout/layers'")
        pg.wait_for_timeout(100)
        a = js(pg, "G().parts['layout/layers']")
        pg.wait_for_timeout(300)
        z = js(pg, "G().parts['layout/layers']")
        W.down(pg)
        run(pg, "pref", key="reduceMotion", value=False)
        expect(js(pg, "window.part") == 0, "it was seen half open")
        expect(a == z and a[0] > 0.007, (a, z))
        return "there at once, and no sway"
    check("glove: without motion", still, pg)

    def cost():
        js(pg, "(() => { const w = __vr.wear, f = w.frame; window.times = []; w.frame = dt => { const t = performance.now(); f(dt); window.times.push(performance.now() - t); }; })()")
        mean = "(() => { const t = [...times].sort((a, b) => a - b); return [t.reduce((a, b) => a + b, 0) / t.length, t[Math.floor(t.length * 0.95)], t.length]; })()"
        draws = """async () => { const f = () => new Promise(r => setTimeout(r, 250)), out = []; for (const on of [true, false]) { for (const p of __vr.wear.parts()) p.traverse(m => { if (m.isMesh) m.material.visible = on; }); await f(); out.push(__vr.stats.draws); } for (const p of __vr.wear.parts()) p.traverse(m => { if (m.isMesh) m.material.visible = true; }); return out; }"""
        W.look(pg)
        W.point(pg, "layout/layers")
        n = js(pg, "times.length = 0, G().uploads")
        pg.wait_for_timeout(2500)
        open_ = js(pg, mean)
        expect(js(pg, "G().uploads") == n, "it paints while nothing changes")
        d = js(pg, draws)
        W.down(pg)
        rest(pg)
        js(pg, "times.length = 0")
        pg.wait_for_timeout(1500)
        shut, d0 = js(pg, mean), js(pg, draws)
        expect(open_[0] < 0.3 and shut[0] < 0.3, (open_, shut))
        D.quiet(pg)
        return f"all of wear.js: open {open_[0]:.3f} ms a frame (95%: {open_[1]:.3f}, {open_[2]} frames), folded {shut[0]:.3f} ms; draw calls of the room, both eyes, with and without: open {d}, folded {d0}"
    check("glove: what it costs", cost, pg)
    pg.context.close()


def check_glove_left(b, url):
    for hand in (False, True):
        who = "hand" if hand else "controller"
        pg = start(b, url, hand)

        def other():
            run(pg, "pref", key="mainHand", value="left")
            js(pg, "() => { input('left').position.set(-0.3, 0.95, -0.15); pose(input('left'), 0, 0); input('right').position.set(0.13, 1.28, -0.42); pose(input('right'), 8, -12, 0); }")
            shot(pg, f"right-closed-{who}", 500)
            s = js(pg, "G()")
            expect(s["worn"] and s["open"] == 0 and s["bare"] == hand and js(pg, "C().pose.hand") == "right", s)
            js(pg, """async () => { const { Quaternion, Matrix4, Vector3 } = await import('three'), o = input('right'), p = C().pose; o.position.set(0.05, 1.3, -0.38); if (dev.primaryInputMode !== 'hand') return pose(o, 85, 5, 50);
              const frame = (z, y) => { const a = new Vector3(...z).negate().normalize(), b = new Vector3(...y).addScaledVector(a, -a.dot(new Vector3(...y))).normalize(); return new Matrix4().makeBasis(new Vector3().crossVectors(b, a), b, a); }; pose(o, 0, 0, 0); await new Promise(r => setTimeout(r, 300)); const q = new Quaternion().setFromRotationMatrix(frame([-1, 0.05, -0.1], [-0.1, 0.75, 0.65]).multiply(frame(p.along, p.back).invert())); o.quaternion.set(q.x, q.y, q.z, q.w); }""")
            pg.wait_for_function("W().on && W().held && G().open === 1", timeout=8000)
            pg.wait_for_timeout(300)
            js(pg, "async () => { input('left').position.set(-0.25, 1.3, -0.2); await new Promise(r => setTimeout(r, 100)); aim('left', ...__vr.buttonAt('wrist', 'layout/hierarchical')); await new Promise(r => setTimeout(r, 200)); }")
            shot(pg, f"right-open-{who}")
            js(pg, "async () => { trigger('left', 1); await new Promise(r => setTimeout(r, 90)); trigger('left', 0); }")
            pg.wait_for_function(f"{NAME} === 'hierarchical'", timeout=8000)
            D.settle(pg)
            return "worn on the right arm, chosen by the left hand"
        check(f"glove: a left-handed wearer, {who}", other, pg)
        pg.context.close()


def check_glove_labels(b, url):
    """The words beside the controls of the hand that wears it are not under the cuff, and the open menu is not over the readout."""
    for hand in (False, True):
        who = "hand" if hand else "controller"
        pg = start(b, url, hand)
        # Both in the picture of one eye: the corners of each tag, and the solids of the cuff.
        LAID = """async () => { const { Vector3 } = await import('three'), T = __vr.labels.state().find(s => s?.hand === 'left'), eye = new Vector3().copy(__vr.app.head.pos), q = __vr.app.head.q.clone().invert(), flat = v => { v.sub(eye).applyQuaternion(q); return [v.x / -v.z, v.y / -v.z]; };
          const box = pts => ({ l: Math.min(...pts.map(p => p[0])), r: Math.max(...pts.map(p => p[0])), b: Math.min(...pts.map(p => p[1])), t: Math.max(...pts.map(p => p[1])) }), body = __vr.wear.parts()[0].children[0], w = body.geometry.attributes.position, spots = []; for (let i = 0; i < w.count; i += 3) spots.push(flat(new Vector3().fromBufferAttribute(w, i).applyMatrix4(body.matrixWorld)));
          const p = T.mesh.geometry.attributes.position, tags = T.tags.map((t, i) => ({ control: t.control, ...box([0, 1, 2, 3].map(k => flat(new Vector3().fromBufferAttribute(p, i * 4 + k).applyMatrix4(T.mesh.matrixWorld)))) }));
          return { shown: T.shown, tags: tags.map(t => ({ control: t.control, hit: spots.filter(([x, y]) => x > t.l && x < t.r && y > t.b && y < t.t).length })), all: spots.length }; }"""

        def clear():
            seen = {}
            for name, args in {"work": ((-0.13, 1.28, -0.42), -8, -12, 0), "level": ((-0.16, 1.32, -0.4), 0, 0, 0), "up": ((-0.1, 1.3, -0.4), -10, 30, 0), "side": ((-0.12, 1.3, -0.38), -40, -5, 0)}.items():
                rest(pg, *args)
                js(pg, "__vr.labels.flash(undefined, 4000)")
                pg.wait_for_timeout(400)
                got = js(pg, LAID)
                shot(pg, f"labels-{name}-{who}", 50)
                expect(got["shown"] and got["tags"], got)
                seen[name] = {t["control"]: t["hit"] for t in got["tags"] if t["hit"]}
            expect(not any(seen.values()), seen)
            return "in four poses of the arm no word is under it"
        check(f"glove: the hints beside the hand, {who}", clear, pg)

        def readout():
            W.look(pg)
            js(pg, "pose(input('right'), 0, -60)")
            pg.wait_for_timeout(300)
            got = js(pg, """async () => { const { Vector3 } = await import('three'), eye = new Vector3().copy(__vr.app.head.pos), q = __vr.app.head.q.clone().invert(), flat = v => { v.sub(eye).applyQuaternion(q); return [v.x / -v.z, v.y / -v.z]; }, [worn, menu] = __vr.wear.parts(), b = B(), M = 0.5 * Math.PI / 180;
              const foot = [-0.5, 0, 0.5].map(x => flat(new Vector3(x * b.w * M * 0.98, -b.h / 2 * M, 0).applyMatrix4(menu.matrix))[1]), top = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 2 * Math.PI, r = 0.026, W = 24 * Math.PI / 180, y = 0.006, z = Math.cos(a) * r; return flat(new Vector3(Math.sin(a) * r, 0.035 + y * Math.cos(W) - z * Math.sin(W), 0.013 + y * Math.sin(W) + z * Math.cos(W)).applyMatrix4(worn.matrix))[1]; });
              return { foot: Math.min(...foot), top: Math.max(...top) }; }""")
            shot(pg, f"readout-{who}", 50)
            expect(got["foot"] > got["top"] - 0.002, got)
            W.down(pg)
            D.quiet(pg)
            return f"{(got['foot'] - got['top']) * 57.3:.1f} degrees between them"
        check(f"glove: the open menu leaves the readout free, {who}", readout, pg)
        pg.context.close()


def check_glove_off(b, url):
    """Without the cuff the display is the panel it was: by choice, and when glove.js cannot come or breaks."""
    pg = start(b, url)
    plain = "(() => { const p = __vr.ui.panel('wrist'); return { covered: p.covered, seen: p.mesh.visible && p.mesh.material.visible, w: p.surface.canvas.width, uploads: p.uploads }; })()"

    def usable(pg, name):
        W.look(pg)
        p = js(pg, plain)
        shot(pg, name)
        expect(not p["covered"] and p["seen"] and p["w"] == 864 and p["uploads"] > 0, p)
        k = "layers" if js(pg, NAME) != "layers" else "families"
        W.key(pg, "layout/" + k)
        expect(js(pg, NAME) == k, js(pg, NAME))
        D.settle(pg)
        W.down(pg)

    def chosen():
        D.dialog(pg, "settings")
        shot(pg, "settings", 400)
        D.press(pg, "settings", "wrist/flat")
        D.settle(pg)
        D.press(pg, "settings", "close")
        D.wait_open(pg, "settings", False)
        rest(pg)
        pg.wait_for_function("!G().worn", timeout=3000)
        W.down_ready(pg)
        usable(pg, "plain")
        D.dialog(pg, "settings")
        D.press(pg, "settings", "wrist/off")
        D.press(pg, "settings", "close")
        D.wait_open(pg, "settings", False)
        rest(pg)
        pg.wait_for_timeout(500)
        off = js(pg, "[G().worn, __vr.store.prefs().wrist]")
        js(pg, "watchPose()")
        pg.wait_for_timeout(700)
        expect(off == [False, False] and not js(pg, "W().on"), off)
        D.dialog(pg, "settings")
        D.press(pg, "settings", "wrist/cuff")
        D.press(pg, "settings", "close")
        D.wait_open(pg, "settings", False)
        rest(pg)
        pg.wait_for_function("G().worn", timeout=3000)
        W.look(pg)
        expect(js(pg, "G().open") == 1 and js(pg, "G().covered"), js(pg, "G()"))
        W.down(pg)
        D.quiet(pg)
        return "Plain shows the panel, Off shows nothing, Cuff brings it back"
    check("glove: Settings has the cuff, the plain panel, and neither", chosen, pg)

    def breaks():
        W.look(pg)
        js(pg, "(() => { __vr.wear.glove.update = () => { throw new Error('made by the test'); }; })()")
        pg.wait_for_function("!__vr.wear.glove && __vr.ui.panel('wrist').uploads > 0 && __vr.ui.panel('wrist').mesh.material.visible", timeout=5000)
        expect(js(pg, "W().on && __vr.wear.why") == "made by the test", js(pg, "__vr.wear.why"))
        shot(pg, "broken", 400)
        W.down(pg)
        usable(pg, "broken-again")
        D.quiet(pg)
        return "it breaks while it is open, and the panel stands in its place"
    check("glove: it throws", breaks, pg)
    pg.context.close()

    def missing(how):
        def before(pg):
            if how == "absent":
                pg.route("**/vr/glove.js", lambda r: r.abort())
            else:  # a GPU that refuses the shader: nothing throws
                src = (D.T.ROOT / "static/vr/glove.js").read_text()
                expect(src.count("void main() { int k = int(part.x + 0.5);") == 1, "the shader has changed")
                pg.route("**/vr/glove.js", lambda r: r.fulfill(body=src.replace("void main() { int k = int(part.x + 0.5);", "void main() { int k = nothing;"), content_type="text/javascript"))
        pg = start(b, url, more=before)

        def go():
            pg.wait_for_function("!!__vr.wear.why", timeout=8000)
            usable(pg, how)
            return js(pg, "__vr.wear.why")
        check(f"glove: the panel shows when it is {how}", go, pg)
        pg.context.close()
    missing("absent")
    missing("refused")


def check_glove_photo(b, url):
    """A screenshot leaves the cuff out as it does the hands, and has it in the picture of everything."""
    pg = start(b, url, True)

    def go():
        W.look(pg)
        LOOK = """async () => { const P = __vr.wear.parts(), cyan = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; }, m = P[1].children[1].material.uniforms.T.value.map(t => t.clone());
          const g = __vr.wear.glove, u = g.update; g.update = (s, p, dt) => { u(s, p, dt); for (const t of P[1].children[1].material.uniforms.T.value) t.set('#ff00ff'); }; await new Promise(r => setTimeout(r, 100)); const s = await __vr.app.shoot(); g.update = u; return { graph: cyan(s.graph), all: cyan(s.all), worn: G().worn, open: G().open }; }"""
        got = js(pg, LOOK)
        expect(got["all"] > 200 and got["graph"] == 0 and got["worn"] and got["open"] == 1, got)
        W.down(pg)
        D.quiet(pg)
        return got
    check("glove: a screenshot", go, pg)
    pg.context.close()
