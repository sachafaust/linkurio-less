"""The seven powers in the data schema, where the wearer stands inside the wall: in Around you, Layers and Web, for Cartography and Wiz,
by controllers and by bare hands. After each of them the wall, its place, the layout, the selection and what was pulled out are as before."""
import run_vr_desk_tests as D
from run_vr2_tests import RIGHT, aim_node, check, expect, rest_hands, tap_key, tap_node

ON = "__vr.powers.on"
LAYOUTS = (("wall", "round"), ("layers", "layers"), ("force", "web"))
# All that has to be the same afterwards, as text: the document, where each type is drawn, the pose, the selection and the steps for Undo.
STOOD = """() => { const S = __vr.S, g = __vr.goal(), r = x => +x.toFixed(4); let off = 0; for (let i = 0; i < S.pos.length; i++) off = Math.max(off, Math.abs(S.pos[i] - S.rest[i]));
  return JSON.stringify({ doc: hash(), layout: S.doc.layout.name, room: S.room, inside: __vr.space.inside, loose: __vr.space.loose, home: off < 2e-3, pose: [g.yaw, g.pitch, g.scale, g.out, ...g.pos.toArray()].map(r), now: [__vr.view.yaw, __vr.view.pitch, __vr.view.roll, __vr.view.scale, __vr.view.out].map(r), sel: [...S.sel.nodes].sort(), steps: [__vr.history.canUndo, __vr.history.canRedo], drawn: { ...__vr.graphView.tally, version: 0 }, dim: (__vr.masks().dim || []).reduce((a, b) => a + (b ? 1 : 0), 0) }); }"""
# Types in front that this hand can point at, those with some links first.
FRONT = """from => __vr.pickable(from).filter(i => { const w = __vr.world(i); return w.z < -0.6 && Math.abs(w.x / w.z) < 0.55; }).slice(0, 60)"""
PAIR = """async () => { const { wayOf } = await import('/vr/powers/web.js'), G = __vr.S.G, f = """ + FRONT + """, L = f([-0.22, 1.3, -0.3]), R = f([0.22, 1.3, -0.3]); let best = null, most = -1;
  for (const a of L.slice(0, 40)) for (const b of R.slice(0, 40)) { if (a === b) continue; const w = wayOf(G, a, b); if (!w) continue; const n = w.curves.length, s = (n > 4 ? 0 : n) + gap(nodeWorld(a), nodeWorld(b)); if (s > most) { most = s; best = [a, b, n]; } } return best; }"""


def go(pg, name, **more):
    D.run(pg, "power", name=name, **more)
    pg.wait_for_function("n => __vr.S.power === n", arg=name)
    pg.wait_for_timeout(500)


def leave(pg, how="exit"):
    if how == "exit":
        D.press(pg, "power", "close")
    elif how == "key":
        tap_key(pg, "right", "b")
    else:
        D.run(pg, "power")
    pg.wait_for_function("!__vr.S.power")
    rest_hands(pg)
    D.js(pg, "() => { for (const s of ['left', 'right']) { trigger(s, 0); dev.controllers[s].updateButtonValue('squeeze', 0); dev.hands[s].poseId = 'default'; } }")
    D.settle(pg)
    pg.wait_for_timeout(500)


def words(pg):
    text = D.ops(pg, "power")
    expect(" node" not in text.replace("nodes in your data", "") and "canvas" not in text and "graph" not in text, text)
    return text


def busy_with(pg, i):
    """Of the types in front one with a few links."""
    return D.js(pg, "l => l.slice().sort((a, b) => { const f = i => { const n = (__vr.S.G.nodes[i].degree || 0); return n > 25 ? 0 : n; }; return f(b) - f(a); })[0]", i)


def globe(pg, hand, tag):
    go(pg, "globe")
    pg.wait_for_timeout(1500)
    g = D.js(pg, "() => { const g = __vr.powers.on, h = __vr.app.head.pos, at = g.now.at.clone(); __vr.view.pos && at.copy(__vr.world(0)).multiplyScalar(0); for (let i = 0; i < __vr.S.nodes.length; i++) at.addScaledVector(__vr.world(i), 1 / __vr.S.nodes.length); let far = 0, near = 9; for (let i = 0; i < __vr.S.nodes.length; i++) { const w = __vr.world(i); far = Math.max(far, w.distanceTo(at)); near = Math.min(near, w.distanceTo(h)); } return { r: g.now.r, far, near, inside: __vr.space.inside, n: __vr.graphView.tally.nodes, all: __vr.S.nodes.length }; }")
    expect(g["far"] < 0.24 and g["near"] > 0.35 and g["inside"] == 0 and g["n"] == g["all"], g)
    D.shot(pg, f"schema-globe-{tag}")
    hold = "([x, y, z]) => { for (const [s, k] of [['right', 1], ['left', -1]]) { input(s).position.set(k * x, y, z); if (dev.primaryInputMode === 'hand') input(s).quaternion.set(0, 0, -k * Math.SQRT1_2, Math.SQRT1_2); } }"
    D.js(pg, hold, [0.17, 1.42, -0.45])
    if not hand:
        D.js(pg, "() => ['left', 'right'].forEach(s => dev.controllers[s].updateButtonValue('squeeze', 1))")
    pg.wait_for_timeout(1400)
    expect(D.js(pg, ON + ".held") == 2, "it is not held")
    D.js(pg, hold, [0.26, 1.42, -0.5])
    pg.wait_for_timeout(700)
    D.shot(pg, f"schema-globe-held-{tag}")
    for k in range(1, 9):
        D.js(pg, hold, [0.26 + 0.05 * k, 1.42, -0.45])
        pg.wait_for_timeout(50)
    pg.wait_for_timeout(400)
    D.js(pg, "() => ['left', 'right'].forEach(s => dev.controllers[s].updateButtonValue('squeeze', 0))")
    if hand:  # the arms drop, palms to each other all the way, as they do
        for k in range(12):
            D.js(pg, "k => { for (const [s, m] of [['right', 1], ['left', -1]]) { const p = dev.hands[s].position; p.set(m * (0.66 - k * 0.035), 1.42 - k * 0.05, -0.4); } }", k)
            pg.wait_for_timeout(28)
    else:
        rest_hands(pg)
    if not D.js(pg, ON + ".inside"):
        big = D.js(pg, ON + ".now.r")
        expect(big > 0.6, ("open arms do not spread it", big))
        D.shot(pg, f"schema-globe-spread-{tag}")
        expect(D.js(pg, ON + ".now.r") > 0.6, "hands that rest make it small again")
        D.run(pg, "power.key", id="inside")
        rest_hands(pg)
    pg.wait_for_function(ON + ".inside")
    pg.wait_for_timeout(1800)
    r = D.js(pg, "() => { const h = __vr.app.head.pos; let near = 9, far = 0; for (let i = 0; i < __vr.S.nodes.length; i++) { const d = __vr.world(i).distanceTo(h); near = Math.min(near, d); far = Math.max(far, d); } return [near, far]; }")
    expect(r[0] > 0.45, ("round the wearer", r))
    D.shot(pg, f"schema-globe-round-{tag}")
    return f"{g['r'] * 200:.0f} cm, then round again {r[0]:.1f} to {r[1]:.1f} m. {words(pg)[:60]}"


def shockwave(pg, hand, tag):
    go(pg, "shockwave")
    i = busy_with(pg, D.js(pg, FRONT, RIGHT))
    tap_node(pg, i)
    pg.wait_for_function(f"{ON}.wave?.done >= 1")
    pg.screenshot(path=str(D.T.SHOTS / f"desk-schema-wave-1-{tag}.png"))
    pg.wait_for_function(f"{ON}.wave.done >= 2 || {ON}.wave.over")
    rest_hands(pg)
    pg.wait_for_timeout(200)
    pg.screenshot(path=str(D.T.SHOTS / f"desk-schema-wave-2-{tag}.png"))
    pg.wait_for_function(f"{ON}.wave.over", timeout=40000)
    w = D.js(pg, f"(({{ start, done, max, counts, all }}) => ({{ start, done, max, counts, all }}))({ON}.wave)")
    want = D.js(pg, "async i => { const m = await import('/vr/powers.js'), d = m.hops(m.nearOf(__vr.S.G), [i]), n = []; for (const x of d) if (x >= 0) n[x] = (n[x] || 0) + 1; return n; }", i)
    expect(w["start"] == i and w["counts"] == want and w["done"] == w["max"], (w, want))
    said = D.said(pg)
    expect("in the schema" in said and "node" not in said, said)
    D.shot(pg, f"schema-wave-3-{tag}")
    return said + " | " + words(pg)[:80]


def blade(pg, hand, tag):
    go(pg, "blade")
    drawn = D.js(pg, "__vr.graphView.tally.links")
    sweep = """async ([hand, a, z]) => { const wait = ms => new Promise(r => setTimeout(r, ms)), o = input('right'); if (hand) o.poseId = 'fist'; aim('right', ...a); await wait(1500);
      const t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / 230); aim('right', ...a.map((v, i) => v + (z[i] - v) * k)); if (k === 1) break; await wait(6); } await wait(120); }"""
    for _ in range(4):  # a slow machine shows too few places of a hand to call it a swing
        D.js(pg, sweep, [hand, [-1.0, 1.5, -1.6], [1.0, 1.75, -1.6]])
        if D.js(pg, f"{ON}.state().cut.length") > 3:
            break
    pg.screenshot(path=str(D.T.SHOTS / f"desk-schema-blade-{tag}.png"))
    pg.wait_for_timeout(700)
    s = D.js(pg, f"(s => ({{ cut: s.cut.length, lost: s.lost.length }}))({ON}.state())")
    expect(s["cut"] > 3, s)
    D.shot(pg, f"schema-blade-cut-{tag}")
    text = words(pg)
    expect("Only in the picture" in text and D.js(pg, "__vr.graphView.tally.links") == drawn - s["cut"], text)
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'default'")
    rest_hands(pg)
    while D.js(pg, f"{ON}.state().cut.length"):
        D.press(pg, "power", "mend")
        pg.wait_for_timeout(200)
    D.press(pg, "power", "types")
    for y in (0, 0.1, 0.2, 0.3):
        D.js(pg, sweep, [hand, [-0.9, 1.45 + y, -1.6], [0.9, 1.6 + y, -1.6]])
        if D.js(pg, f"{ON}.state().struck.length"):
            break
    pg.wait_for_timeout(700)
    t = D.js(pg, f"(s => ({{ cut: s.cut.length, struck: s.struck.length, lost: s.lost.length }}))({ON}.state())")
    expect(t["struck"] >= 1, t)
    D.shot(pg, f"schema-blade-types-{tag}")
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'default'")
    rest_hands(pg)
    return f"{s}, then {t}: {words(pg)[:90]}"


def web(pg, hand, tag):
    go(pg, "web")
    a, z, n = D.js(pg, PAIR)
    tap_node(pg, a, "left")
    pg.wait_for_function(f"{ON}.web.shots.length === 1")
    pg.wait_for_timeout(300)
    tap_node(pg, z, "right")
    pg.wait_for_function(f"{ON}.web.phase === 'route'")
    rest_hands(pg)
    pg.wait_for_timeout(1000)
    D.shot(pg, f"schema-web-{tag}")
    text = words(pg)
    expect(f"Route: {n} link" in text, (text, n))
    out, near = [[-0.2, 1.35, -0.55], [0.2, 1.35, -0.55]], [[-0.36, 1.4, -0.32], [0.36, 1.4, -0.32]]
    D.js(pg, "p => ['left', 'right'].forEach((s, i) => { input(s).position.set(...p[i]); aim(s, p[i][0] * 6, 2.9, -2); })", out)
    pg.wait_for_timeout(250)
    D.js(pg, "h => ['left', 'right'].forEach(s => h ? trigger(s, 1) : dev.controllers[s].updateButtonValue('squeeze', 1))", hand)
    pg.wait_for_function(f"{ON}.web.reel")
    D.js(pg, "([from, to]) => new Promise(done => { const t0 = performance.now(), t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 700); ['left', 'right'].forEach((s, n) => input(s).position.set(...from[n].map((x, i) => x + (to[n][i] - x) * k))); if (k >= 1) { clearInterval(t); done(); } }, 8); })", [out, near])
    pg.wait_for_function(f"{ON}.web.rope?.k === 1")
    pg.wait_for_timeout(700)
    far = D.js(pg, f"{ON}.web.way.nodes.map(i => gap(nodeWorld(i), [0, 1.6, 0]))")
    expect(min(far) > 0.35 and max(far) < 1.3, far)
    D.js(pg, "h => ['left', 'right'].forEach(s => h ? trigger(s, 0) : dev.controllers[s].updateButtonValue('squeeze', 0))", hand)
    rest_hands(pg)
    D.shot(pg, f"schema-web-reeled-{tag}")
    return text[:110]


def hole(pg, hand, tag):
    go(pg, "hole")
    i = D.js(pg, FRONT, RIGHT)[3]
    aim_node(pg, i)
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'fist'")
    else:
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)")
    pg.wait_for_function(f"{ON}.state().there && {ON}.state().size > 0.95", timeout=20000)
    D.js(pg, "input('right').position.set(0.15, 1.35, -0.45)")
    pg.wait_for_timeout(1300)
    s = D.js(pg, f"""() => {{ const s = {ON}.state(), T = s.on.map(nodeWorld), h = __vr.app.head.pos; let far = 0, face = 9; T.forEach(p => {{ far = Math.max(far, gap(p, s.at)); face = Math.min(face, gap(p, [h.x, h.y, h.z])); }}); return {{ kind: s.kind, n: s.on.length, far, face, wide: s.wide, want: __vr.S.nodes.filter(n => n.area === s.kind).length, area: __vr.S.nodes[{i}].area }}; }}""")
    expect(s["kind"] == s["area"] and s["n"] == s["want"] and s["face"] > 0.3 and s["far"] < s["wide"] + 0.08, s)
    text = words(pg)
    D.shot(pg, f"schema-hole-{tag}")
    if hand:
        D.js(pg, "dev.hands.right.poseId = 'open'")
    else:
        D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 0)")
    pg.wait_for_function(f"!{ON}.state().held", timeout=10000)
    D.js(pg, "dev.hands.right.poseId = 'default'")
    rest_hands(pg)
    pg.wait_for_function(f"!{ON}.state().busy", timeout=20000)
    return f"{s['n']} together, {s['far'] * 100:.0f} cm round the hand: {text[:80]}"


def lens(pg, hand, tag):
    go(pg, "lens")
    D.js(pg, "([r, l]) => { const h = __vr.app.head.pos; for (const [s, p] of [['right', r], ['left', l]]) { input(s).position.set(h.x + p[0], h.y + p[1], h.z - p[2]); aim(s, h.x + p[0] * 4, h.y + p[1] * 4 + 0.6, h.z - 3); } }", [[0.19, 0.1, 0.45], [-0.19, -0.12, 0.45]])
    pg.wait_for_timeout(800)
    out = []
    for _ in range(4):
        name = D.js(pg, ON + ".layer")
        if name in out:
            break
        out.append(name)
        words(pg)
        D.shot(pg, f"schema-lens-{name}-{tag}")
        D.js(pg, "() => __vr.powers.bar().keys.find(k => k.tip?.startsWith('Next')).do()")
        pg.wait_for_timeout(400)
    want = ["data", "module", "category", "links"] if "neo4j" in tag else ["module", "category", "links"]
    expect(out == want and D.js(pg, ON + ".seen.n") > 5, (out, want))
    return ", ".join(out)


def ring(pg, hand, tag):
    go(pg, "time")
    all_ = D.js(pg, "__vr.S.nodes.length")
    text = words(pg)
    expect(D.js(pg, ON + ".back") == 0 and "All " in text, text)
    i = busy_with(pg, D.js(pg, f"from => ({FRONT})(from).filter(i => __vr.world(i).x < 0.1)", RIGHT))  # the ring stands on the right
    tap_node(pg, i)
    pg.wait_for_function("i => __vr.powers.on.grown.seed === i && __vr.powers.on.now.n === 1", arg=i)
    D.shot(pg, f"schema-ring-start-{tag}")
    grown = D.js(pg, ON + ".grown")
    want = D.js(pg, "async i => { const m = await import('/vr/powers.js'), d = m.hops(m.nearOf(__vr.S.G), [i]), n = []; let none = 0; for (const x of d) if (x >= 0) n[x] = (n[x] || 0) + 1; else none++; return none ? [...n, none] : n; }", i)
    expect(grown["steps"] == want and sum(want) == all_, (grown, want))
    D.js(pg, "s => { const T = __vr.powers.on.ring(), p = T.at; input(s).position.set(p[0] + T.radius, p[1], p[2] + 0.03); }", "right")
    pg.wait_for_timeout(300)
    D.js(pg, "trigger('right', 1)")
    pg.wait_for_timeout(300)
    expect(D.js(pg, ON + ".ring().held"), "the ring is not held")
    for k in range(1, 21):
        D.js(pg, "([k]) => { const T = __vr.powers.on.ring(), a = -k * Math.PI / 180, p = T.at; input('right').position.set(p[0] + Math.cos(a) * T.radius, p[1] + Math.sin(a) * T.radius, p[2] + 0.03); }", [k * 1.6])
        pg.wait_for_timeout(35)
    pg.wait_for_timeout(300)
    n = D.js(pg, ON + ".now.n")
    D.js(pg, "trigger('right', 0)")
    expect(1 < n <= all_, f"turning to the right shows {n}")
    pg.wait_for_timeout(500)
    ghosts = D.js(pg, "__vr.masks().peel.reduce((a, b) => a + b, 0)")
    n = D.js(pg, ON + ".now.n")
    expect(ghosts == all_ - n, (ghosts, all_, n))
    text = words(pg)
    D.shot(pg, f"schema-ring-{tag}")
    counts = D.zone(pg, "power", "data")
    if "neo4j" in tag:
        D.press(pg, "power", "data")
        D.press(pg, "power", "one")
        pg.wait_for_timeout(700)
        expect("in your data" in words(pg), words(pg))
        D.shot(pg, f"schema-ring-data-{tag}")
    else:
        expect(counts["off"], "Wiz has no numbers, and the key is not off")
    return f"steps {want}: {text[:90]}"


DRIVE = {"globe": globe, "shockwave": shockwave, "blade": blade, "web": web, "hole": hole, "lens": lens, "time": ring}


def room(b, url, source, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"
    D.run(pg, "model.open")
    D.settle(pg)
    if source == "wiz":
        D.run(pg, "source.switch", id="wiz")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
        D.settle(pg)
    for n, (layout, label) in enumerate(LAYOUTS):
        def stand():
            D.run(pg, "select.clear")
            D.view(pg, layout)
            D.settle(pg)
            pg.wait_for_timeout(700)
            D.run(pg, "zoom", by=0.88)  # not where it was laid out, so that a place that is only looked up again is found out
            D.settle(pg)
            i = D.js(pg, FRONT, RIGHT)[0]
            aim_node(pg, i)
            D.push(pg, "hand" if hand else "trigger", 0.2)  # one type is out
            D.run(pg, "select.only", nodes=[D.js(pg, "i => __vr.id(i)", i)])
            D.settle(pg)
            rest_hands(pg)
            pg.wait_for_timeout(500)
            s = D.js(pg, "({ n: __vr.S.nodes.length, l: __vr.S.links.length, layout: __vr.S.doc.layout.name })")
            expect(s["layout"] == layout and s["n"] > (1000 if source == "neo4j" else 250), s)
            return f"{s['n']} types, {s['l']} links"
        check(f"schema: {source} {label} by {who}, a type pulled out", stand, pg)
        for k, (name, drive) in enumerate(DRIVE.items()):
            def one():
                before = D.js(pg, STOOD)
                text = drive(pg, hand, f"{source}-{label}-{who}")
                leave(pg, ("exit", "key", "close")[(n + k) % 3] if not hand else ("exit", "close")[(n + k) % 2])
                after = D.js(pg, STOOD)
                expect(before == after, f"\n  before {before[-560:]}\n  after  {after[-560:]}")
                return text
            check(f"schema: {name}, {source} {label} by {who}", one, pg)
            if D.js(pg, "__vr.S.power"):  # a power that failed must not take the next ones with it
                leave(pg, "close")
    expect(not pg.errors, pg.errors[:3])
    pg.context.close()


COST = "() => new Promise(done => setTimeout(() => done([+__vr.stats.jsMs.toFixed(2), __vr.stats.draws]), 1200))"  # script and drawing calls of a frame, a running mean


def check_schema_cost(b, url):
    """What a frame costs while each power runs on the whole of Cartography, and that the words and the way in are those of the schema."""
    pg = D.page(b, url)
    D.run(pg, "model.open")
    D.settle(pg)

    def way_in():
        D.press(pg, "model-dock", "powers")
        D.wait_open(pg, "powers")
        text, off = D.ops(pg, "powers"), D.js(pg, "__vr.ui.panel('powers').list.zones.filter(z => z.off).map(z => z.id)")
        expect("Growth ring" in text and "canvas" not in text and not [o for o in off if o.startswith("power/")], (text, off))
        D.shot(pg, "schema-list")
        D.press(pg, "powers", "power/shockwave")
        pg.wait_for_function("__vr.S.power === 'shockwave'")
        leave(pg)
        return "seven powers in the lower bar"
    check("schema: the list of powers", way_in, pg)

    def cost():
        rest = D.js(pg, COST)
        out = [f"none {rest[0]} ms, {rest[1]} draws"]
        i = busy_with(pg, D.js(pg, FRONT, RIGHT))
        for name in DRIVE:
            go(pg, name)
            if name in ("shockwave", "hole"):
                tap_node(pg, i) if name == "shockwave" else (aim_node(pg, i), D.js(pg, "dev.controllers.right.updateButtonValue('squeeze', 1)"))
            if name == "time":
                D.js(pg, "() => __vr.powers.bar().keys.find(k => k.id === 'play').do()")
            c = D.js(pg, "() => new Promise(done => { let most = 0; const t0 = performance.now(), look = () => { most = Math.max(most, __vr.stats.jsMs); if (performance.now() - t0 < 2500) setTimeout(look, 20); else done([+__vr.stats.jsMs.toFixed(2), +most.toFixed(2), __vr.stats.draws]); }; look(); })")
            out.append(f"{name} {c[0]} (most {c[1]}), {c[2]} draws")
            expect(c[1] < 8 and c[2] < rest[1] + 20, (name, c, rest))
            leave(pg, "close")
        return "; ".join(out)
    check("schema: the cost of a frame at 1,107 types and 2,971 links", cost, pg)

    def keeps():
        """What was asked to be kept is the selection afterwards, not the one from before."""
        D.run(pg, "select.only", nodes=[D.js(pg, "__vr.id(0)")])
        go(pg, "shockwave")
        i = busy_with(pg, D.js(pg, FRONT, RIGHT))
        tap_node(pg, i)
        pg.wait_for_function(f"{ON}.wave?.over", timeout=40000)
        D.press(pg, "power", "keep")
        pg.wait_for_function("!__vr.S.power")
        n = D.js(pg, "__vr.S.sel.nodes.size")
        expect(n > 100, n)
        go(pg, "blade")
        D.run(pg, "undo")
        expect(D.js(pg, "__vr.S.power") == "blade", "Undo went through to the schema")
        leave(pg, "close")
        expect(D.js(pg, "__vr.S.sel.nodes.size") == n, "another selection came back")
        go(pg, "globe")
        D.run(pg, "model.whole")  # the wall changes: the power goes with it, and comes back on the new one
        pg.wait_for_function("__vr.S.power === 'globe' && !__vr.S.busy", timeout=15000)
        pg.wait_for_timeout(800)
        s = D.js(pg, "[__vr.space.inside, __vr.space.loose]")
        expect(not s[0] and s[1], s)
        D.run(pg, "model.close")
        pg.wait_for_function("__vr.S.room === 'graph' && !__vr.S.busy")
        s = D.js(pg, "[__vr.S.power, __vr.space.inside, __vr.space.loose, __vr.view.roll]")
        expect(not s[0] and not s[1] and not s[2] and not s[3], s)
        return f"{n} kept; the globe comes back on a new wall, and the way back to the graph ends it"
    check("schema: what is kept, and what ends a power", keeps, pg)
    pg.context.close()


def check_schema(b, url):
    room(b, url, "neo4j", False)


def check_schema_hand(b, url):
    room(b, url, "neo4j", True)


def check_schema_wiz(b, url):
    room(b, url, "wiz", False)


def check_schema_wiz_hand(b, url):
    room(b, url, "wiz", True)
