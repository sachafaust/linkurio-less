"""The display on the wrist, the flick that fetches a node, and the three pockets, with controllers and with bare hands."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

js, run = D.js, D.run
SETUP = """async () => {
  const { Quaternion, Euler, Matrix4, Vector3 } = await import('three'), E = Math.PI / 180, wait = ms => new Promise(r => setTimeout(r, ms));
  const set = (o, q) => o.quaternion.set(q.x, q.y, q.z, q.w), of = (yaw, pitch, roll = 0) => new Quaternion().setFromEuler(new Euler(pitch * E, yaw * E, roll * E, 'YXZ'));
  window.pose = (o, yaw, pitch, roll) => set(o, of(yaw, pitch, roll)); window.C = () => __vr.app.carry; window.W = () => { const c = C(), s = c.watch.state, p = __vr.ui.panel('wrist'); return { on: s.on, held: s.held, slot: c.slot, at: [...s.at], seen: p.visible }; };
  /** The left arm as one looks at a watch, and down again. A bare hand: turned until its back faces the eyes, whatever its joints are. */
  window.watchPose = async (at = [-0.05, 1.3, -0.38]) => {
    const o = input('left'); o.position.set(...at); if (dev.primaryInputMode !== 'hand') return pose(o, -85, 5, -50); pose(o, 0, 0, 0); await wait(300);
    const frame = (z, y) => { const a = new Vector3(...z).negate().normalize(), b = new Vector3(...y).addScaledVector(a, -a.dot(new Vector3(...y))).normalize(); return new Matrix4().makeBasis(new Vector3().crossVectors(b, a), b, a); }, p = C().pose;
    const have = frame(p.along, p.back), want = frame([1, 0.05, -0.1], [0.1, 0.75, 0.65]); set(o, new Quaternion().setFromRotationMatrix(want.multiply(have.invert())));
  };
  window.armDown = () => { const o = input('left'); o.position.set(-0.3, 0.9, -0.15); pose(o, 0, -55, 0); };
  /** Moves a hand smoothly: from and to are { yaw, pitch, at }. A sample each few ms, as tracking gives them. */
  window.sweep = async (side, from, to, ms) => { const o = input(side), t0 = performance.now(); for (;;) { const u = Math.min(1, (performance.now() - t0) / ms), k = u * u * (3 - 2 * u), m = n => from[n] + (to[n] - from[n]) * k; pose(o, m('yaw'), m('pitch')); if (from.at) o.position.set(...from.at.map((v, i) => v + (to.at[i] - v) * k)); if (u >= 1) return; await new Promise(r => setTimeout(r, 4)); } };
  window.aimed = side => { const q = input(side).quaternion, e = new Euler().setFromQuaternion(new Quaternion(q.x, q.y, q.z, q.w), 'YXZ'), p = input(side).position; return { yaw: e.y / E, pitch: e.x / E, at: [p.x, p.y, p.z] }; };
}"""
HOLD = "() => { const g = [...__vr.gestures.values()].find(g => g.verb === 'node'); return g ? { fetched: !!g.fetched, here: !!g.fetched?.here, id: g.id, at: g.fetched?.at } : null; }"


def start(b, url, hand=False):
    pg = D.page(b, url, hand=hand)
    js(pg, SETUP)
    js(pg, "pose(dev, 0, -15, 0)")
    return pg


def shot(pg, name):
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(D.T.SHOTS / f"power-wrist-{name}.png"))


def look(pg, on=True):
    js(pg, "watchPose()")
    pg.wait_for_function("W().on && W().held && W().seen", timeout=8000)
    pg.wait_for_timeout(300)


def look_right(pg):
    """The other wrist, the one of the hand that points: held across the body, its back to the eyes."""
    js(pg, "armDown()")
    js(pg, """async () => { const at = [0.05, 1.3, -0.38], { Quaternion, Matrix4, Vector3 } = await import('three'), o = input('right'); o.position.set(...at); if (dev.primaryInputMode !== 'hand') return pose(o, 85, 5, 50); pose(o, 0, 0, 0); await new Promise(r => setTimeout(r, 300));
      const { pose: p } = __vr.wear, frame = (z, y) => { const a = new Vector3(...z).negate().normalize(), b = new Vector3(...y).addScaledVector(a, -a.dot(new Vector3(...y))).normalize(); return new Matrix4().makeBasis(new Vector3().crossVectors(b, a), b, a); };
      const q = new Quaternion().setFromRotationMatrix(frame([-1, 0.05, -0.1], [-0.1, 0.75, 0.65]).multiply(frame(p.along, p.back).invert())); o.quaternion.set(q.x, q.y, q.z, q.w); }""")
    pg.wait_for_function("__vr.wear.watch.state.on && __vr.wear.watch.state.held && __vr.ui.panel('kit').visible", timeout=8000)
    pg.wait_for_timeout(500)


def down(pg):
    js(pg, "armDown()")
    js(pg, f"(() => {{ input('right').position.set(...{D.T.RIGHT}); pose(input('right'), 0, 35); }})()")
    pg.wait_for_function("!W().on", timeout=8000)
    pg.wait_for_timeout(200)  # the wrist has to be seen turned away before it opens again


def point(pg, bid):
    """Aims the right ray at a control of the display."""
    js(pg, "b => aim('right', ...__vr.buttonAt('wrist', b))", bid)
    pg.wait_for_timeout(150)


def key(pg, bid):
    point(pg, bid)
    D.pull(pg)


def key_right(pg, bid, press=True):
    """The same on the display of the hand that points: the other hand, the left one, presses there."""
    js(pg, "(() => { input('left').position.set(-0.22, 1.25, -0.2); })()")
    js(pg, "b => aim('left', ...__vr.buttonAt('kit', b))", bid)
    pg.wait_for_timeout(200)
    if press:
        D.pull(pg, "left")


def down_right(pg):
    """That hand points into the room again, and the other one is gone from in front of it."""
    js(pg, "armDown()")
    js(pg, f"(() => {{ input('right').position.set(...{D.T.RIGHT}); pose(input('right'), 0, 35); }})()")
    pg.wait_for_function("!__vr.wear.watch.state.on", timeout=8000)
    pg.wait_for_timeout(700)


def finger(pg, bid):
    """The tip of the right index finger goes through a control and back."""
    js(pg, "(() => { const o = dev.hands.right; o.position.set(0.25, 1.35, -0.2); pose(o, 0, 0); })()")
    pg.wait_for_timeout(200)
    js(pg, """async b => { const { Vector3 } = await import('three'), wait = ms => new Promise(r => setTimeout(r, ms)), o = input('right'), p = __vr.ui.panel('wrist'); const c = [...__vr.buttonAt('wrist', b)], n = new Vector3(0, 0, 1).transformDirection(p.mesh.matrixWorld);
          const s = __vr.app.carry.touchAt(1), off = [0, 1, 2].map(i => s[i] - [o.position.x, o.position.y, o.position.z][i]); for (let d = 0.06; d > -0.012; d -= 0.004) { o.position.set(...[c[0] + n.x * d, c[1] + n.y * d, c[2] + n.z * d].map((v, i) => v - off[i])); await wait(16); } for (let d = -0.012; d < 0.08; d += 0.006) { o.position.set(...[c[0] + n.x * d, c[1] + n.y * d, c[2] + n.z * d].map((v, i) => v - off[i])); await wait(16); } }""", bid)


def target(pg):
    """A node of the graph that the right ray meets first, not too near."""
    n = D.free_node(pg)
    return n if isinstance(n, int) else n[0]


def grab(pg, i):
    js(pg, "i => aim('right', ...nodeWorld(i))", i)
    pg.wait_for_timeout(200)
    js(pg, "trigger('right', 1)")
    pg.wait_for_timeout(120)


def flick(pg, hand=False):
    if hand:
        js(pg, "(async () => { const a = aimed('right'), d = dev.position; const v = [d.x - a.at[0], d.y - 0.25 - a.at[1], d.z - a.at[2]], n = Math.hypot(...v); await sweep('right', a, { ...a, at: a.at.map((x, i) => x + v[i] / n * 0.11) }, 190); })()")
    else:
        js(pg, "(async () => { const a = aimed('right'); await sweep('right', a, { ...a, pitch: a.pitch + 40 }, 170); })()")


def fetch(pg, i, hand=False):
    grab(pg, i)
    flick(pg, hand)
    pg.wait_for_function("(" + HOLD + ")()?.here", timeout=5000)


def display(b, url, hand):
    who = "hand" if hand else "controller"
    pg = start(b, url, hand)

    def opens():
        for yaw, pitch, roll in ((0, 0, 0), (0, -35, 0), (0, 25, 0), (-28, 5, 0), (30, 0, 20)):
            js(pg, "a => { input('left').position.set(-0.15, 1.3, -0.35); pose(input('left'), ...a); }", [yaw, pitch, roll])
            pg.wait_for_timeout(500)
            expect(not js(pg, "W().on"), f"normal pointing opened it: {yaw} {pitch} {roll}")
        look(pg)
        a = js(pg, "W()")
        shot(pg, f"open-{who}")
        width = js(pg, "(() => { const p = __vr.ui.panel('wrist'); return p.pw / 36; })()")
        expect(abs(width - 43.8) < 0.1, width)
        js(pg, "pose(input('right'), -5, 0)")
        point(pg, "undo")  # the other hand points: the arm may drop
        js(pg, "armDown()")
        pg.wait_for_timeout(1800)
        z = js(pg, "W()")
        expect(z["on"] and js(pg, "([a, b]) => gap(a, b)", [a["at"], z["at"]]) < 0.03, (a, z))
        down(pg)
        return f"{width:.0f} degrees wide, still while the arm rests, gone after"
    check(f"wrist: it opens for a look, holds still and goes, by {who}", opens, pg)

    def keys():
        run(pg, "pref", key="wristKeys", value=["help", "search", "home", "settings"])
        look_right(pg)
        key_right(pg, "key/3")
        pg.wait_for_function("__vr.ui.dialog() === 'settings'", timeout=8000)
        pg.wait_for_function("!__vr.wear.watch.state.on")
        run(pg, "close")
        pg.wait_for_function("!__vr.ui.dialog()")
        down(pg)
        i = target(pg)
        js(pg, "i => __vr.app.run({ cmd: 'pin', args: { ids: [__vr.S.G.nodes[i].id], on: true } })", i)
        pg.wait_for_function("__vr.S.doc.pins.size === 1")
        look(pg)
        key(pg, "undo")
        pg.wait_for_function("__vr.S.doc.pins.size === 0", timeout=8000)
        down(pg)
        look_right(pg)
        key_right(pg, "key/2")
        D.settle(pg)
        down_right(pg)
        look_right(pg)
        key_right(pg, "key/1")
        pg.wait_for_function("__vr.typing()", timeout=8000)
        run(pg, "close")
        pg.wait_for_timeout(300)
        js(pg, "__vr.ui.blur()")
        down_right(pg)
        run(pg, "pref", key="wristKeys", value=["search", "filters", "home", "photo"])
        return "Undo on the one wrist; Settings, Reset view and Search on the other"
    check(f"wrist: the four keys by the ray of a {who}", keys, pg)

    def touch():
        js(pg, "i => __vr.app.run({ cmd: 'pin', args: { ids: [__vr.S.G.nodes[i].id], on: true } })", target(pg))
        pg.wait_for_function("__vr.S.doc.pins.size === 1")
        look(pg)
        js(pg, "(() => { const o = dev.hands.right; o.position.set(0.25, 1.35, -0.2); pose(o, 0, 0); })()")
        pg.wait_for_timeout(200)
        finger(pg, "undo")
        pg.wait_for_function("__vr.S.doc.pins.size === 0", timeout=5000)
        expect(js(pg, "W().on"), "it went")
        for k in ("families", "layers"):
            finger(pg, "layout/" + k)
            expect(js(pg, "__vr.S.doc.layout.name") == k, js(pg, "__vr.S.doc.layout.name"))
            D.settle(pg)
        shot(pg, "touched")
        down(pg)
        run(pg, "power", name="globe")
        pg.wait_for_timeout(900)
        look(pg)
        finger(pg, "exit")
        pg.wait_for_function("!__vr.S.power", timeout=5000)
        down(pg)
        D.settle(pg)
        return "a finger pressed Undo, two layouts and Exit"
    if hand:
        check("wrist: a key by touch", touch, pg)

    def never():
        look(pg)
        run(pg, "dialog", name="settings")
        pg.wait_for_function("!W().on")
        run(pg, "close")
        pg.wait_for_timeout(700)
        expect(not js(pg, "W().on"), "it came back without a turn of the wrist")
        down(pg)
        run(pg, "pref", key="wrist", value=False)
        js(pg, "watchPose()")
        pg.wait_for_timeout(900)
        expect(not js(pg, "W().on"), "it is off in Settings")
        run(pg, "pref", key="wrist", value=True)
        down(pg)
        D.quiet(pg)
        return "not under a dialog, not when it is off"
    check(f"wrist: when it must not show, by {who}", never, pg)
    pg.context.close()


def check_display(b, url):
    display(b, url, False)


def check_display_hand(b, url):
    display(b, url, True)


def fetching(b, url, hand):
    who = "hand" if hand else "controller"
    pg = start(b, url, hand)

    def flies():
        down_ready(pg)
        i = target(pg)
        before = js(pg, "hash()")
        steps = js(pg, "__vr.history?.length ?? __vr.app.history.list().at")
        home, place = js(pg, "i => nodeWorld(i)", i), js(pg, "i => at(i)", i)
        fetch(pg, i, hand)
        pg.wait_for_timeout(100)
        g = js(pg, HOLD)
        far = js(pg, "([a, h]) => { const o = input('right').position; return [gap(a, [o.x, o.y, o.z]), gap(a, h)]; }", [g["at"], home])
        expect(far[0] < 0.55 and far[1] > 0.5, far)
        expect(js(pg, "__vr.ui.panel('fetched').visible"), "no card")
        shot(pg, f"fetched-{who}")
        js(pg, "(() => { const o = input('right'); o.position.set(0.35, 1.45, -0.3); pose(o, -20, 15); })()")
        pg.wait_for_timeout(300)
        js(pg, "trigger('right', 0)")
        D.settle(pg)
        expect(js(pg, "hash()") == before and js(pg, "__vr.app.history.list().at") == steps, "the document changed")
        back = js(pg, "([i, h]) => gap(at(i), h)", [i, place])  # the graph as a whole may have moved over for the detail panel
        expect(back < 0.01, f"{back:.2f} m from home")
        expect(js(pg, "i => __vr.S.sel.nodes.has(__vr.S.G.nodes[i].id)", i), "it is not selected")
        return f"{far[0] * 100:.0f} cm from the hand, then home again, still selected"
    check(f"fetch: a flick brings a node, by {who}", flies, pg)

    def calm():
        i = target(pg)
        n = js(pg, "__vr.app.history.list().at")
        grab(pg, i)
        js(pg, "(async () => { const a = aimed('right'); await sweep('right', a, { ...a, yaw: a.yaw + 25, pitch: a.pitch + 6 }, 420); await sweep('right', aimed('right'), { ...aimed('right'), pitch: aimed('right').pitch + 14 }, 600); })()")
        g = js(pg, HOLD)
        expect(g and not g["fetched"], g)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(100)
        told = D.said(pg)
        shot(pg, f"hint-{who}")
        D.settle(pg)
        expect('toldFetch' in js(pg, "JSON.stringify({ ...localStorage })") and 'hand' in (told or ''), f"no hint: {told}")
        expect(js(pg, "__vr.app.history.list().at") == n + 1, "the drag was not kept")
        run(pg, "undo")
        D.settle(pg)
        return f"a drag stays a drag ({told})"
    check(f"fetch: a normal drag is no flick, by {who}", calm, pg)

    def pocket():
        i = target(pg)
        nid = js(pg, "i => __vr.S.G.nodes[i].id", i)
        n = js(pg, "__vr.app.history.list().at")
        fetch(pg, i, hand)
        js(pg, "(() => { input('left').position.set(-0.2, 1.2, -0.35); pose(input('left'), 0, 0); })()")
        pg.wait_for_function("W().on && W().held && __vr.app.data.wrist.holding", timeout=8000)
        pg.wait_for_timeout(400)
        point(pg, "pocket/1")
        pg.wait_for_function("__vr.app.data.wrist.target === 1", timeout=5000)
        shot(pg, f"pocket-target-{who}")
        js(pg, "trigger('right', 0)")
        pg.wait_for_function("id => C().pockets.list[1]?.node.id === id", arg=nid, timeout=5000)
        D.settle(pg)
        expect(js(pg, "__vr.app.history.list().at") == n, "an undo step")
        down(pg)
        return "let go over the second pocket"
    check(f"pockets: a fetched node goes in, by {who}", pocket, pg)

    def near_wrist():
        run(pg, "select.clear")
        D.settle(pg)
        have = js(pg, "C().pockets.list[1].node.id")
        i = next(k for k in D.T.free_nodes(pg, 4) if js(pg, "k => __vr.S.G.nodes[k].id", k) != have)
        grab(pg, i)
        flick(pg, hand)
        pg.wait_for_function("(" + HOLD + ")()?.here", timeout=5000)
        nid = js(pg, HOLD)["id"]
        js(pg, "(() => { input('left').position.set(-0.2, 1.2, -0.35); pose(input('left'), 0, 0); })()")
        pg.wait_for_timeout(500)
        js(pg, "(() => { const w = C().pose.at, o = input('right'); o.position.set(w[0] + 0.05, w[1] + 0.02, w[2] + 0.03); pose(o, 60, -60); })()")
        pg.wait_for_function("__vr.app.data.wrist.target >= 0", timeout=5000)
        js(pg, "trigger('right', 0)")
        pg.wait_for_function("id => C().pockets.find(id, __vr.S.source.id) >= 0", arg=nid, timeout=5000)
        down(pg)
        return js(pg, "C().pockets.count")
    check(f"pockets: letting go at the wrist is enough, by {who}", near_wrist, pg)
    pg.context.close()


def down_ready(pg):
    js(pg, "armDown()")
    pg.wait_for_timeout(200)


def check_fetch(b, url):
    fetching(b, url, False)


def check_fetch_hand(b, url):
    fetching(b, url, True)


def check_pockets(b, url):
    pg = start(b, url)
    pick = "(() => { const G = __vr.S.G, c = G.nodes.filter((n, i) => n.kind === 'node' && !G.hidden[i] && n.labels.some(l => /EC2Instance|S3Bucket|AWSRole|RDSInstance/.test(l))); return c.slice(0, 4).map(n => n.id); })()"

    def by_menu():
        i = target(pg)
        nid = js(pg, "i => __vr.S.G.nodes[i].id", i)
        js(pg, "i => aim('right', ...nodeWorld(i))", i)
        pg.wait_for_timeout(200)
        D.T.tap_key(pg, "right", "a")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        shot(pg, "menu")
        D.press(pg, "menu", "pocket")
        pg.wait_for_function("id => C().pockets.list[0]?.node.id === id", arg=nid, timeout=5000)
        js(pg, "i => aim('right', ...nodeWorld(i))", i)
        pg.wait_for_timeout(300)
        D.T.tap_key(pg, "right", "a")
        pg.wait_for_function("!!__vr.ui.menuOpen()")
        shot(pg, "menu-kept")
        D.press(pg, "menu", "pocket")
        pg.wait_for_function("C().pockets.count === 0", timeout=5000)
        run(pg, "select.clear")
        D.settle(pg)
        return "Keep in a pocket, then Take out of the pocket"
    check("pockets: the menu of a node, without a flick", by_menu, pg)

    def paths():
        ids = js(pg, pick)
        for i in ids[:2]:
            run(pg, "pocket.put", id=i)
        look_right(pg)
        shot(pg, "two-pockets")
        key_right(pg, "path")
        pg.wait_for_function("!__vr.S.busy && __vr.ui.panel('path').visible && !!__vr.S.path?.route", timeout=60000)
        D.settle(pg)
        shot(pg, "path")
        got = js(pg, "(() => { const p = __vr.S.path; return p && { from: p.from, route: !!p.route }; })()")
        expect(got, "no path was looked for")
        run(pg, "path.end")
        down_right(pg)
        return got
    check("pockets: the path between two of them, in one press", paths, pg)

    def puts_back():
        a, c = js(pg, "C().pockets.list.slice(0, 2).map(p => p.node.id)")
        js(pg, "a => __vr.app.run({ cmd: 'remove', args: { items: { nodes: [a], edges: [] } } })", a)
        D.settle(pg)
        expect(not js(pg, "a => __vr.S.doc.nodes.has(a)", a), "it is still there")
        n = js(pg, "__vr.app.history.list().at")
        look_right(pg)
        key_right(pg, "pocket/0")
        pg.wait_for_function("a => __vr.S.doc.nodes.has(a)", arg=a, timeout=20000)
        D.settle(pg)
        expect(js(pg, "__vr.app.history.list().at") == n + 1, "not one step")
        down_right(pg)
        run(pg, "undo")
        D.settle(pg)
        look_right(pg)
        key_right(pg, "pocket/0", press=False)  # and now out of the display with a drag
        js(pg, "trigger('left', 1)")
        pg.wait_for_timeout(100)
        js(pg, "(async () => { const a = aimed('left'); await sweep('left', a, { yaw: 35, pitch: 10, at: [-0.25, 1.35, -0.35] }, 500); })()")
        pg.wait_for_timeout(200)
        expect(js(pg, "__vr.ui.panel('fetched').visible"), "no card at the hand")
        shot(pg, "pull-out")
        js(pg, "trigger('left', 0)")
        pg.wait_for_function("a => __vr.S.doc.nodes.has(a)", arg=a, timeout=20000)
        D.settle(pg)
        away = js(pg, "a => { const p = nodeWorld(__vr.S.G.index.get(a)), o = input('left').position; return gap(p, [o.x, o.y, o.z]); }", a)
        expect(js(pg, "__vr.app.history.list().at") == n + 1, "not one step")
        expect(js(pg, "C().pockets.count") == 2, "it left its pocket")
        down_right(pg)
        return f"press and pull; pulled out it hangs {away:.2f} m from the hand"
    check("pockets: a removed node comes back, by a press and by a pull", puts_back, pg)

    def three():
        ids = js(pg, pick)
        have = js(pg, "C().pockets.list.filter(Boolean).map(p => p.node.id)")
        run(pg, "pocket.put", id=next(i for i in ids if i not in have))
        look_right(pg)
        key_right(pg, "path")
        pg.wait_for_function("__vr.ui.panel('kit').state.choose")
        key_right(pg, "pocket/0")
        shot(pg, "choose-two")
        key_right(pg, "pocket/2")
        pg.wait_for_function("!__vr.S.busy && __vr.ui.panel('path').visible && !!__vr.S.path?.route", timeout=60000)
        D.settle(pg)
        run(pg, "path.end")
        down_right(pg)
        run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy", timeout=60000)
        D.settle(pg)
        expect(js(pg, "C().pockets.count") == 3, "the pockets were lost on the way")
        look(pg)
        shot(pg, "model")
        down_right(pg)
        run(pg, "pocket.empty", i=1)
        pg.wait_for_function("C().pockets.count === 2")
        run(pg, "model.close")
        D.settle(pg)
        js(pg, "(() => { C().pockets.put({ id: 'far', labels: ['Host'], category: 'Host', props: { name: 'far away' } }, { id: 'elsewhere', label: 'Another source' }); __vr.app.touch(); })()")
        look_right(pg)
        shot(pg, "other-source")
        off = js(pg, "__vr.ui.panel('kit').zone('pocket/1').off")
        expect("Another source" in off, off)
        down_right(pg)
        D.quiet(pg)
        return "three to choose from, kept in the data schema, another source is pale"
    check("pockets: three of them, the data schema and another source", three, pg)

    def stays():
        n = js(pg, "C().pockets.count")
        pg.reload()
        D.ready(pg)
        expect(js(pg, "__vr.app.carry.pockets.count") == n and not js(pg, "JSON.stringify({ ...localStorage }).includes('far away')"), "the page forgot them, or wrote them down")
        return f"{n} after a reload, only in this tab"
    check("pockets: they last as long as the tab", stays, pg)
    pg.context.close()


def check_model(b, url):
    pg = start(b, url)

    def wall():
        down_ready(pg)
        run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy", timeout=60000)
        D.settle(pg)
        i = target(pg)
        js(pg, "i => aim('right', ...nodeWorld(i))", i)
        pg.wait_for_timeout(200)
        D.pull(pg)  # a category comes out of the wall once it is selected
        D.settle(pg)
        home = js(pg, "i => nodeWorld(i)", i)
        fetch(pg, i)
        shot(pg, "model-fetched")
        js(pg, "trigger('right', 0)")
        D.settle(pg)
        back = js(pg, "([i, h]) => gap(nodeWorld(i), h)", [i, home])
        expect(back < 0.08, f"{back:.2f} m from its place")
        D.quiet(pg)
        return "a category comes, and goes back to its place on the wall"
    check("fetch: from the wall of the data schema", wall, pg)
    pg.context.close()


def check_corners(b, url):
    """The pockets beside the Add tool, one controller, and nodes that are not drawn."""
    pg = start(b, url)
    pick = "(() => { const G = __vr.S.G, c = [...__vr.S.doc.nodes.values()], a = c.find(n => n.category === 'AWSSNSTopic'); return [a.id, c.find(n => n.category !== a.category && n.category !== 'AWSAccount' && G.adj[G.index.get(n.id)].length > 2).id]; })()"
    drawn = "id => { const G = __vr.S.G, k = G.index.get(id); return k !== undefined && !G.hidden[k]; }"

    def adds():
        down_ready(pg)
        run(pg, "select.only", nodes=js(pg, pick))
        run(pg, "tool", name="add")
        D.settle(pg)
        i = target(pg)
        fetch(pg, i)
        nid = js(pg, HOLD)["id"]
        js(pg, "trigger('right', 0)")
        D.settle(pg)
        got = js(pg, "[...__vr.S.sel.nodes]")
        run(pg, "tool", name="point")
        run(pg, "select.clear")
        expect(len(got) == 3 and nid in got, f"{len(got)} selected")
        return "what was gathered stays, and the fetched node joins it"
    check("fetch: with the Add tool", adds, pg)

    def hidden():
        a, c = js(pg, pick)
        run(pg, "pocket.put", id=a)
        run(pg, "pocket.put", id=c)
        run(pg, "hide", ids=[a])
        D.settle(pg)
        n = js(pg, "__vr.history.list().at")
        js(pg, "() => __vr.run({ cmd: 'pocket.take', args: { i: 0, to: [0.5, 0.5, 0.5] } })")
        D.settle(pg)
        at = js(pg, "id => __vr.S.doc.pos.get(id)", a)
        expect(js(pg, drawn, a) and all(abs(x - 0.5) < 0.01 for x in at), f"it came back at {at}")
        expect(js(pg, "__vr.history.list().at") == n + 1, "not one step")
        run(pg, "undo")
        D.settle(pg)
        expect(not js(pg, drawn, a), "it is still drawn")
        run(pg, "pocket.path")
        pg.wait_for_function("!__vr.S.busy && !!__vr.S.path?.route", timeout=60000)
        expect(js(pg, drawn, a), "a path to a node that is not drawn")
        run(pg, "path.end")
        run(pg, "pref", key="hideFiltered", value=True)
        run(pg, "filter.category", name=js(pg, "id => __vr.S.doc.nodes.get(id).category", a), on=False)
        D.settle(pg)
        run(pg, "pocket.path")
        pg.wait_for_timeout(600)
        said, shown = D.said(pg), js(pg, "__vr.ui.panel('path').visible")
        run(pg, "path.end")
        run(pg, "undo")
        run(pg, "pref", key="hideFiltered", value=False)
        D.settle(pg)
        expect("filters hide" in said and not shown, said)
        return "pulled out it stands where it was let go; a path brings it back, or says that a filter hides it"
    check("pockets: a node that is hidden", hidden, pg)

    def one():
        js(pg, "(() => { dev.controllers.left.connected = false; })()")
        pg.wait_for_timeout(700)
        run(pg, "pocket.put", id=js(pg, "__vr.S.G.nodes.find(n => n.kind === 'node').id"))
        said = D.said(pg)
        js(pg, "(() => { dev.controllers.left.connected = true; })()")
        expect("both" in said, said)
        return said
    check("pockets: with one controller it says how to see them", one, pg)
    pg.context.close()
