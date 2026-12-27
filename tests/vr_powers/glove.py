"""What is worn on the wrist (static/vr/glove.js): the cuff, the menu that unfolds out of it, its models, and the way out of a power.
It is put on here as the top of glove.js says, over the panel 'wrist', so rays, triggers and fingers go the real way."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

js, run = D.js, D.run
WEAR = """async () => {
  const { createGlove, boardOf, boardPlan } = await import('/vr/glove.js'), { placeName, numbers } = await import('/vr/panels/wrist.js'), { shortcut } = await import('/vr/shortcuts.js'), { num } = await import('/vr/panels/_kit.js'), { WATCH } = await import('/vr/wrist.js'); WATCH.gap = 0.075; // clear of the cuff
  const { app, ui } = __vr, carry = app.carry, panel = ui.panel('wrist'); let scene = ui.group; while (scene.parent) scene = scene.parent;
  const LOOKS = [['sphere', 'Sphere'], ['layers', 'Layers'], ['force', 'Web'], ['radial', 'Star'], ['hierarchical', 'Tree'], ['families', 'Families']], KEYS = ['undo', 'filters', 'powers', 'home'], ids = LOOKS.map(l => l[0]), cmd = (n, args) => ({ cmd: n, ...(args && { args }) });
  const face = m => (m.data.wrist.holding ? 'pockets' : m.S.power ? 'power' : 'menu'), plan = m => boardPlan(face(m), { looks: ids });
  const act = (id, m) => { const [k, n] = id.split('/'); return k === 'layout' ? cmd('layout.set', { name: n }) : k === 'key' ? shortcut(KEYS[n], m).run : k === 'pocket' ? cmd('pocket.take', { i: +n }) : k === 'exit' ? cmd('power') : cmd('pocket.path'); };
  Object.assign(panel.def, { size: m => { const p = plan(m); return [p.w, p.h]; }, layout: (l, m) => { plan(m).zones.forEach((z, i) => { const g = z.id.startsWith('layout/') ? [i % 3 ? 0.25 : 0, i % 3 < 2 ? 0.25 : 0, i > 2 ? 0.2 : 0, i < 3 ? 0.2 : 0] : [0, 0, 0, 0]; l.zone(z.id, z.x - g[0], z.y - g[2], z.w + g[0] + g[1], z.h + g[2] + g[3], { do: act(z.id, m) }); }); l.zone('back', 0, 0, l.pw, l.ph, {}); } }); panel.painted = null;
  const ticks = [], g = window.G = createGlove({ scene, theme: __vr.theme(), icons: window.ICONS, reduceMotion: () => app.S.prefs.reduceMotion, tick: id => ticks.push(id), opened: () => { window.gloveOpened = (window.gloveOpened || 0) + 1; } }); g.ticks = ticks; for (const f of ['menu', 'power', 'pockets']) g.prepare(boardPlan(f, { looks: ids }));
  const what = m => { const [[count, unit]] = numbers(m), n = m.sel?.nodes.size || 0, on = m.G.doc.layout.name, key = k => { const s = shortcut(k, m); return { label: s.label, icon: s.icon, off: s.off }; }; return {
    place: placeName(m), connected: m.S.online !== false, busy: null, count, unit, selected: n ? num(n) : null, looks: LOOKS.map(([id, label]) => ({ id, label, on: id === on })), keys: KEYS.map(key), path: { label: 'Path', icon: 'VectorPolyline', off: carry.pockets.count < 2 },
    pockets: carry.pockets.list.map(p => { const s = p && m.style.node(p.node); return p && { label: m.style.nodeCaption(p.node), color: s.color, icon: s.icon, letter: s.letter, here: true }; }), holding: m.data.wrist.holding, target: m.data.wrist.target, replaces: m.data.wrist.replaces, power: m.S.power ? { label: 'Shockwave', icon: 'AutoFix', tools: [] } : null, ...window.more }; };
  const st = { seen: false, on: false, at: [0, 0, 0], eye: [0, 0, 0], head: [0, 1.6, 0], hot: null, tip: null, down: false, hint: false, board: null }, times = G.times = []; let was = '', last = 0, list = null;
  app.things.push({ id: 'glove', group: { visible: false }, radius: 0, hide: g.parts(), press() {}, menu() {}, frame(dt) {
    const m = ui.model || __vr.model(), now = performance.now(); if (now - last > 120 || panel.list !== list) { last = now; list = panel.list; const b = { ...boardOf(panel, face(m), { looks: ids }), ...what(m) }, k = JSON.stringify(b); if (k !== was) { was = k; st.board = b; } }
    const left = carry.pose.hand === 'left', o = input(left ? 'left' : 'right'), h = __vr.hovers().find(x => x.src !== carry.slot && x.key.startsWith('panel/wrist/')); st.seen = o.connected && !window.unseen; st.on = carry.watch.state.on; st.at = carry.watch.state.at; st.eye = carry.watch.state.eye; st.head[0] = dev.position.x; st.head[1] = dev.position.y; st.head[2] = dev.position.z; st.hot = h ? h.key.slice(12) || null : null; if (st.hot === 'back') st.hot = null; st.tip = window.tip === false ? null : carry.touchAt(left ? 1 : 0); st.hint = !!window.hinting; st.down = !!window.pressing;
    g.cover(panel); const t0 = performance.now(); g.update(st, carry.pose, dt); times.push(performance.now() - t0); if (times.length > 900) times.shift();
  } });
}"""


def start(b, url, hand=False, theme=None):
    import importlib.util
    from pathlib import Path
    spec = importlib.util.spec_from_file_location("wrist_poses", Path(__file__).with_name("wrist.py"))
    w = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(w)
    pg = w.start(b, url, hand)
    pg.w = w
    if theme:
        run(pg, "theme")
    js(pg, WEAR)
    js(pg, "__vr.coach?.stop?.()")
    w.down_ready(pg)
    return pg


def shot(pg, name, wait=250, clip=None):
    pg.wait_for_timeout(wait)
    pg.screenshot(path=str(D.T.SHOTS / f"glove-{name}.png"), **({"clip": clip} if clip else {}))


def rest(pg, at=(-0.13, 1.28, -0.42), yaw=-8, pitch=-12, roll=0):
    """The arm in front of the wearer, as in work: the back of the hand is up, and nothing is open."""
    js(pg, "([p, a]) => { input('left').position.set(...p); pose(input('left'), ...a); }", [list(at), [yaw, pitch, roll]])
    pg.wait_for_timeout(300)


def faces(b, url, hand, theme=None):
    who = ("hand" if hand else "controller") + ("-light" if theme else "")
    pg = start(b, url, hand, theme)

    def worn():
        rest(pg)
        s = js(pg, "G.state()")
        shot(pg, f"closed-{who}")
        expect(s["worn"] and s["open"] == 0 and s["draws"] <= 3 and s["bare"] == hand, s)
        run(pg, "pocket.put", id=js(pg, "__vr.S.G.nodes.find(n => n.kind === 'node').id"))
        pg.wait_for_timeout(500)
        shot(pg, f"closed-pocket-{who}")
        return f"{s['draws']} draw calls, {s['tris']:.0f} triangles"
    check(f"glove: the cuff is there before anything is turned, {who}", worn, pg)

    def opens():
        js(pg, "(() => { const u = G.update; window.half = 0; let n = 0; G.update = (s, p, dt) => u(s, p, window.slow && s.on ? Math.min(dt, G.state().open < 0.24 ? 0.02 : 0) : dt); window.slow = true; })()")
        js(pg, "watchPose()")
        pg.wait_for_function("W().on && G.state().open > 0.23", timeout=8000)
        shot(pg, f"opening-{who}", 60)
        js(pg, "window.slow = false")
        pg.w.look(pg)
        s = js(pg, "G.state()")
        shot(pg, f"open-{who}")
        expect(s["open"] == 1 and s["draws"] <= 2 + 8, s)
        return f"{s['draws']} draw calls, {s['tris']:.0f} triangles"
    check(f"glove: a turn of the wrist unfolds it, {who}", opens, pg)

    def lifts():
        pg.w.point(pg, "layout/layers")
        pg.wait_for_function("G.state().hot === 'layout/layers' && G.state().parts['layout/layers'][0] > 0.007", timeout=5000)
        shot(pg, f"lifted-{who}")
        expect(js(pg, "G.ticks.length") >= 1, "no tick")
        up = js(pg, "G.state().uploads")
        pg.w.point(pg, "layout/families")
        pg.wait_for_function("G.state().hot === 'layout/families'")
        pg.wait_for_timeout(200)
        s = js(pg, "G.state()")
        expect(s["uploads"] == up, "pointing painted a picture")
        expect(s["parts"]["layout/layers"][0] < 0.002, s["parts"])
        pg.w.key(pg, "layout/families")
        pg.wait_for_function("__vr.S.doc.layout.name === 'families'", timeout=8000)
        pg.wait_for_timeout(1500)
        shot(pg, f"chosen-{who}")
        return "it lifts, ticks once, and a press chooses it"
    check(f"glove: a model comes to the ray, {who}", lifts, pg)

    def power():
        pg.w.down(pg)
        run(pg, "power", name="shockwave")
        pg.wait_for_function("__vr.S.power === 'shockwave'")
        rest(pg)
        shot(pg, f"power-closed-{who}")
        pg.w.look(pg)
        shot(pg, f"power-{who}")
        pg.w.key(pg, "exit")
        pg.wait_for_function("!__vr.S.power", timeout=8000)
        pg.w.down(pg)
        expect(js(pg, "G.state().builds") == 3, "shapes were built on the way")
        return "Exit ends it"
    check(f"glove: the way out of a power, {who}", power, pg)
    pg.context.close()


def check_glove_states(b, url):
    """What the readout and the menu say when something else is the case, by bare hand."""
    pg = start(b, url, True)

    def cue():
        js(pg, "window.hinting = true")
        rest(pg)
        pg.wait_for_function("G.state().hint", timeout=9000)
        shot(pg, "hint")
        pg.wait_for_function("!G.state().hint", timeout=9000)
        expect(not js(pg, "window.gloveOpened"), "it counts as opened")
        pg.w.look(pg)
        pg.w.down(pg)
        expect(js(pg, "window.gloveOpened") == 1, "it did not say that it was opened")
        rest(pg)
        pg.wait_for_timeout(6000)
        expect(not js(pg, "G.state().hint"), "it goes on teaching")
        return "in turns with the readout, until it was opened once"
    check("glove: the cue for who has never opened it", cue, pg)

    def says():
        run(pg, "select.only", nodes=js(pg, "__vr.S.G.nodes.slice(3, 6).map(n => n.id)"))
        D.settle(pg)
        shot(pg, "selected", 500)
        run(pg, "select.clear")
        js(pg, "window.more = { connected: false }")
        shot(pg, "lost", 500)
        pg.w.look(pg)
        shot(pg, "lost-open", 400)
        js(pg, "window.more = null")
        pg.w.down(pg)
        return "selected nodes, and a lost connection"
    check("glove: the readout follows what is the case", says, pg)

    def finger():
        pg.w.look(pg)
        js(pg, "(() => { const o = dev.hands.right; o.position.set(0.25, 1.35, -0.2); pose(o, 0, 0); })()")
        pg.wait_for_timeout(200)
        go = """async ([id, from, to]) => { const { Vector3 } = await import('three'), wait = ms => new Promise(r => setTimeout(r, ms)), o = input('right'), p = __vr.ui.panel('wrist'), c = __vr.buttonAt('wrist', id).toArray(), n = new Vector3(0, 0, 1).transformDirection(p.mesh.matrixWorld), s = C().touchAt(1), off = s.map((v, i) => v - [o.position.x, o.position.y, o.position.z][i]);
          for (let k = 0; k <= 20; k++) { const d = from + (to - from) * k / 20; o.position.set(...[0, 1, 2].map(i => c[i] + n.getComponent(i) * d - off[i])); await wait(16); } }"""
        js(pg, go, ["layout/hierarchical", 0.12, 0.03])
        pg.wait_for_function("G.state().hot === 'layout/hierarchical' && G.state().parts['layout/hierarchical'][0] > 0.004", timeout=5000)
        shot(pg, "finger")
        js(pg, go, ["layout/hierarchical", 0.03, 0.008])
        pg.wait_for_timeout(200)
        low = js(pg, "G.state().parts['layout/hierarchical'][0]")
        js(pg, go, ["layout/hierarchical", 0.008, -0.012])
        js(pg, go, ["layout/hierarchical", -0.012, 0.09])
        pg.wait_for_function("__vr.S.doc.layout.name === 'hierarchical'", timeout=8000)
        expect(low < 0.002, f"it stands {low * 1000:.0f} mm out, through the finger")
        pg.w.down(pg)
        return "it comes to meet the finger, gives way before it, and is chosen"
    check("glove: a model by touch", finger, pg)

    def pocket():
        run(pg, "layout.set", name="force")
        D.settle(pg)
        i = pg.w.target(pg)
        pg.w.fetch(pg, i, True)
        js(pg, "(() => { input('left').position.set(-0.2, 1.2, -0.35); pose(input('left'), 0, 0); })()")
        pg.wait_for_function("W().on && W().held && __vr.app.data.wrist.holding", timeout=8000)
        pg.wait_for_timeout(400)
        pg.w.point(pg, "pocket/1")
        pg.wait_for_function("__vr.app.data.wrist.target === 1", timeout=5000)
        shot(pg, "pocket-target")
        js(pg, "trigger('right', 0)")
        pg.wait_for_function("!!C().pockets.list[1]", timeout=5000)
        pg.w.down(pg)
        return "the socket lights up, and takes it"
    check("glove: a node goes into a socket", pocket, pg)

    def cost():
        pg.w.look(pg)
        pg.w.point(pg, "layout/layers")
        n = js(pg, "G.times.length = 0, G.state().uploads")
        pg.wait_for_timeout(2500)
        open_ = js(pg, "(() => { const t = [...G.times].sort((a, b) => a - b); return [t.reduce((a, b) => a + b, 0) / t.length, t[Math.floor(t.length * 0.95)], t.length]; })()")
        expect(js(pg, "G.state().uploads") == n, "it paints while nothing changes")
        d = js(pg, "(async () => { const f = () => new Promise(r => setTimeout(r, 250)), out = {}; for (const [k, on] of [['with', true], ['without', false]]) { for (const p of __vr.app.things.find(t => t.id === 'glove').hide) p.scale.x = 1, p.traverse(m => { if (m.isMesh) m.material.visible = on; }); await f(); out[k] = __vr.stats.draws; } for (const p of __vr.app.things.find(t => t.id === 'glove').hide) p.traverse(m => { if (m.isMesh) m.material.visible = true; }); return out; })()")
        pg.w.down(pg)
        js(pg, "G.times.length = 0")
        pg.wait_for_timeout(1500)
        shut = js(pg, "G.times.reduce((a, b) => a + b, 0) / G.times.length")
        built = js(pg, "(() => { const t0 = performance.now(); for (let i = 0; i < 10; i++) G.setTheme(i % 2 ? 'dark' : 'light'); return (performance.now() - t0) / 10; })()")
        expect(open_[0] < 0.3 and shut < 0.3, (open_, shut))
        D.quiet(pg)
        return f"open {open_[0]:.3f} ms a frame (95%: {open_[1]:.3f}, {open_[2]} frames), folded {shut:.3f} ms; draw calls for the whole room, both eyes, {d}; to build it all anew {built:.1f} ms"
    check("glove: what it costs", cost, pg)
    pg.context.close()


def check_glove_edges(b, url):
    """What goes wrong first: the tracking drops, the wrist is turned again and again, nobody wants motion, and the other hand wears it."""
    pg = start(b, url, True)

    def drops():
        rest(pg)
        js(pg, "window.unseen = true")
        pg.wait_for_timeout(80)
        soon = js(pg, "G.state().worn")
        pg.wait_for_function("!G.state().worn", timeout=3000)
        js(pg, "window.unseen = false")
        pg.wait_for_function("G.state().worn", timeout=3000)
        expect(soon, "the cuff blinks when a few frames are lost")
        return "it waits a moment, then goes, and comes back"
    check("glove: the hand is lost for a moment", drops, pg)

    def again():
        pg.w.look(pg)
        pg.w.down(pg)
        pg.wait_for_timeout(500)
        was = js(pg, "[G.state().builds, G.state().uploads]")
        for _ in range(2):
            pg.w.look(pg)
            pg.w.down(pg)
        now = js(pg, "[G.state().builds, G.state().uploads]")
        expect(was == now, f"opening it built or painted again: {was} {now}")
        return "nothing is built and nothing is painted"
    check("glove: it is opened again and again", again, pg)

    def still():
        run(pg, "pref", key="reduceMotion", value=True)
        js(pg, "(() => { const u = G.update; window.part = 0; G.update = (s, p, dt) => { u(s, p, dt); const k = G.state().open; if (k > 0 && k < 1) window.part++; }; })()")
        pg.w.look(pg)
        pg.w.point(pg, "layout/layers")
        pg.wait_for_function("G.state().hot === 'layout/layers'")
        pg.wait_for_timeout(100)
        a = js(pg, "G.state().parts['layout/layers']")
        pg.wait_for_timeout(300)
        z = js(pg, "G.state().parts['layout/layers']")
        js(pg, "window.pressing = true")
        pg.wait_for_timeout(100)
        low = js(pg, "G.state().parts['layout/layers'][0]")
        js(pg, "window.pressing = false")
        pg.w.down(pg)
        run(pg, "pref", key="reduceMotion", value=False)
        expect(js(pg, "window.part") == 0, "it was seen half open")
        expect(a == z and a[0] > 0.007, (a, z))
        expect(low < 0, f"a press does not go down: {low}")
        return "there at once, no sway, and a press goes down"
    check("glove: without motion", still, pg)

    def rare():
        js(pg, "(() => { const u = G.update; let b = null; G.update = (s, p, dt) => { if (!window.rare || !s.board) return u(s, p, dt); if (b?.from !== s.board || b.rare !== window.rare) b = { ...s.board, ...window.rare, from: s.board, rare: window.rare }; const k = s.board; s.board = b; u(s, p, dt); s.board = k; }; })()")
        js(pg, """(async () => { const { boardPlan } = await import('/vr/glove.js'), ids = ['wall', 'layers', 'force', 'radial', 'hierarchical', 'families']; window.rare = { ...boardPlan('menu', { looks: ids }), place: 'Data model', count: '1,204', unit: 'categories', note: '1,204 of 2,310 categories', looks: ids.map((id, i) => ({ id, label: ['Around you', 'Layers', 'Web', 'Star', 'Tree', 'Families'][i], on: i === 0, off: i === 3 })) }; })()""")
        rest(pg)
        shot(pg, "model-closed")
        pg.w.look(pg)
        shot(pg, "model-open")
        js(pg, """(async () => { const { boardPlan } = await import('/vr/glove.js'), tools = ['a', 'b', 'c']; window.rare = { ...boardPlan('power', { tools }), power: { label: 'Time travel', icon: 'AutoFix', tools: [{ id: 'a', label: 'Play', icon: 'Play' }, { id: 'b', label: 'Newest first', icon: 'Filter', on: true }, { id: 'c', label: 'Undo', icon: 'Undo', off: true }] } }; })()""")
        shot(pg, "tools-open")
        js(pg, "window.rare = null")
        pg.w.down(pg)
        return "the data model with Around you, and a power with three keys"
    check("glove: the faces that are seldom seen", rare, pg)
    pg.context.close()
    for hand in (False, True):
        who = "hand" if hand else "controller"
        pg = start(b, url, hand)

        def other():
            run(pg, "pref", key="mainHand", value="left")
            js(pg, "([yaw, roll]) => { input('left').position.set(-0.3, 0.95, -0.15); pose(input('left'), 0, 0); input('right').position.set(0.13, 1.28, -0.42); pose(input('right'), 8, -12, 0); }", [0, 0])
            shot(pg, f"right-closed-{who}", 500)
            s = js(pg, "G.state()")
            expect(s["worn"] and s["open"] == 0 and s["bare"] == hand and js(pg, "C().pose.hand") == "right", s)
            js(pg, """async () => { const { Quaternion, Matrix4, Vector3 } = await import('three'), o = input('right'), p = C().pose; o.position.set(0.05, 1.3, -0.38); if (dev.primaryInputMode !== 'hand') return pose(o, 85, 5, 50);
              const frame = (z, y) => { const a = new Vector3(...z).negate().normalize(), b = new Vector3(...y).addScaledVector(a, -a.dot(new Vector3(...y))).normalize(); return new Matrix4().makeBasis(new Vector3().crossVectors(b, a), b, a); }; pose(o, 0, 0, 0); await new Promise(r => setTimeout(r, 300)); const q = new Quaternion().setFromRotationMatrix(frame([-1, 0.05, -0.1], [-0.1, 0.75, 0.65]).multiply(frame(p.along, p.back).invert())); o.quaternion.set(q.x, q.y, q.z, q.w); }""")
            pg.wait_for_function("W().on && G.state().open === 1", timeout=8000)
            shot(pg, f"right-open-{who}", 400)
            return "the same on the right arm"
        check(f"glove: a left-handed wearer, {who}", other, pg)
        pg.context.close()


def check_glove_controller(b, url):
    faces(b, url, False)


def check_glove_hand(b, url):
    faces(b, url, True)


def check_glove_light_controller(b, url):
    faces(b, url, False, "light")


def check_glove_light_hand(b, url):
    faces(b, url, True, "light")
