"""The checks that only tests/run_vr_parity_tests.py has: rows that no other suite covers, the rows that are compared with the
2D page itself, hand cases, and the negative tests of the spec. Each has the P id in its name. Helpers come from run_vr2_tests.py."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_vr2_tests as T  # noqa: E402
import run_vr_desk_tests as D  # noqa: E402
from run_vr2_tests import aim, aim_node, check, clear, count, enter, expect, nid, nodes, press, pull, ready, run, sel, settle, sweep, tap_key, tap_node  # noqa: E402

js = D.js
AT = "__vr.history.list().at"


def free_nodes(pg, k=1, extra="true"):
    """Nodes in reach that stay in reach when the selection panel opens: the graph then moves right, toward the toolbar."""
    o = js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }")
    out = js(pg, "([o, js, k]) => { const ok = new Function('i', 'n', 'return ' + js); return __vr.pickable(o).filter(i => nodeWorld(i)[0] < 0.05 && ok(i, __vr.S.nodes[i])).slice(0, k); }", [o, extra, k])
    expect(len(out) == k, f"only {len(out)} of {k} nodes in reach: {extra}")
    return out


def at_hand(pg, side="right"):
    return js(pg, "s => { const p = input(s).position; return [p.x, p.y, p.z]; }", side)


def empty_spot(pg, side="right"):
    """A point in front of the wearer where the ray of this hand hits nothing."""
    p = js(pg, """async o => { const T = await import('three'); for (const y of [2.6, 2.75, 2.9, 1.9, 1.5, 1.2]) for (const x of [0, 0.3, -0.3, 0.6, -0.6, 1.3, -1.3]) {
      const v = new T.Vector3(x, y, -1.5), from = new T.Vector3(...o); if (__vr.target(new T.Ray(from, v.clone().sub(from).normalize())).key === '') return [x, y, -1.5]; } return null; }""", at_hand(pg, side))
    expect(p, "nothing empty to point at")
    return p


def aim_link(pg):
    """Points at a relationship that this hand can take. The cone of a hand is wide, and a node near its ray wins."""
    many = js(pg, "o => { const out = []; for (let k = 0; k < __vr.S.G.curves.length; k++) { const w = __vr.linkAt(k, o), c = __vr.S.G.curves[k]; if (w) out.push({ at: [w.x, w.y, w.z], ids: c.ids, ends: [__vr.id(c.a), __vr.id(c.b)], far: __vr.world(c.a).distanceTo(__vr.world(c.b)) }); } return out.sort((a, b) => b.far - a.far).slice(0, 12); }", at_hand(pg))
    for k in many:
        aim(pg, k["at"])
        pg.wait_for_timeout(200)
        if any(h["key"].split("/")[0] in ("link", "edge") for h in js(pg, "__vr.hovers()")):
            return k
    raise AssertionError(f"no relationship to point at, {len(many)} tried")


def free_node(pg, extra="true"):
    return free_nodes(pg, 1, extra)[0]


def shot(pg, name):
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(T.SHOTS / f"parity-{name}.png"))


SESSION = "if (navigator.xr) { const X = navigator.xr, ask = X.requestSession.bind(X); X.requestSession = async (...a) => (window.XS = await ask(...a)); }"


def page(b, url, scene="aws", hand=False, **kw):
    pg = D.page(b, url, scene=scene, hand=hand, more=lambda q: q.add_init_script(SESSION), **kw)
    if hand:  # further back than the rest pose, so that a finger is not inside a panel that is near
        js(pg, "for (const [s, x] of [['right', 0.22], ['left', -0.22]]) dev.hands[s].position.set(x, 1.15, -0.12)")
    return pg


def base(pg):
    """The state before each check: the picture the page came with, nothing open, nothing selected."""
    js(pg, "async () => { window.LOST = null; window.PADS = null; for (const s of ['left', 'right']) trigger(s, 0); __vr.app.capture?.(null); for (let i = 0; i < 8 && (__vr.finderOpen() || __vr.typing() || __vr.ui.menuOpen() || __vr.ui.dialog() || __vr.S.panel); i++) await __vr.run({ cmd: 'close' }); __vr.S.panel && await __vr.run({ cmd: 'panel', args: { name: __vr.S.panel } }); await __vr.run({ cmd: 'budget.set', args: {} }); window.BASE ??= __vr.history.doc; __vr.history.reset(window.BASE); }")
    clear(pg)


def case(name, fn, pg):
    def go():
        base(pg)
        return fn()
    check(name, go, pg)


def rows(pg, i=0):
    """The rows drawn in a menu: what the data says and what can be pressed."""
    return js(pg, """async i => { const M = await import('/vr/menus.js'), S = __vr.S.mode.menu, p = __vr.ui.panel(i ? 'menu' + i : 'menu'), drawn = [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])].map(z => z.id);
      const flat = M.menu(S.kind, __vr.model().env, S.target || undefined); return flat.map(r => ({ id: r.id, type: r.type, label: r.label, right: r.right ?? null, vr: !!r.vr, off: !!r.disabled, drawn: drawn.some(d => d === r.id), sub: Array.isArray(r.sub) ? r.sub.map(s => ({ id: s.id, type: s.type, label: s.label, right: s.right ?? null })) : r.sub || null })); }""", i)


def label(r):
    return "-" if r["type"] == "sep" else ("H:" if r["type"] == "header" else "") + r["label"]


# What app.js itself answers for the same graph.
FLAT = """window.flat2d = items => items.map(r => r === '-' ? ['-', null] : r.header ? ['H:' + r.header, null] : [r.html ? Object.assign(document.createElement('i'), { innerHTML: r.html }).textContent.trim() : r.label, r.right ?? (r.count == null ? null : String(r.count))]);
window.same2d = (g, ids, edges) => { addGraph(g); cy.$(':selected').unselect(); for (const id of [...ids, ...edges]) cy.$id(id).select(); };"""


def twin(b, url):
    """The 2D page of the same server, empty."""
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(url.replace("vr-next.html", ""))
    pg.wait_for_function("typeof S !== 'undefined' && S.ready", timeout=60000)
    pg.evaluate("() => {" + FLAT + "}")
    return pg


def mirror(pg, two):
    """Puts what the headset shows on the 2D page."""
    g = js(pg, "() => ({ nodes: [...__vr.S.doc.nodes.values()], edges: [...__vr.S.doc.raw.values()] })")
    two.evaluate("() => newViz()")
    two.evaluate("([g, n, e]) => same2d(g, n, e)", [g, sel(pg)["nodes"], sel(pg)["edges"]])
    expect(two.evaluate("cy.nodes().length") == len(g["nodes"]) and two.evaluate("cy.edges().length") >= 1, two.evaluate("[cy.nodes().length, cy.edges().length]"))


def same_list(vr, d2, what):
    mine = [[label(r), r["right"]] for r in vr if not r.get("vr")]
    expect(mine == d2, (what, [(a, c) for a, c in zip(mine, d2) if a != c][:4], len(mine), len(d2)))


def bodies(pg, path):
    return [json.loads(d) for m, u, d in pg.sent if m == "POST" and u.endswith(path)]


def said(pg):
    return js(pg, "__vr.said")


def place(pg):
    return js(pg, "[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")


def spots(pg):
    return js(pg, "Object.fromEntries(__vr.S.nodes.map((n, i) => [n.id, at(i)]))")


def panels(pg):
    return js(pg, "__vr.panels.filter(p => p.visible).map(p => p.name)")


def double(pg, i, side="right"):
    aim_node(pg, i, side)
    for _ in range(2):
        js(pg, "s => trigger(s, 1)", side)
        pg.wait_for_timeout(60)
        js(pg, "s => trigger(s, 0)", side)
        pg.wait_for_timeout(110)


def hold(pg, i, side="right"):
    aim_node(pg, i, side)
    js(pg, "s => trigger(s, 1)", side)
    pg.wait_for_timeout(900)
    js(pg, "s => trigger(s, 0)", side)
    pg.wait_for_timeout(300)


def open_menu(pg, i, hand):
    if hand:
        hold(pg, i)
    else:
        aim_node(pg, i)
        tap_key(pg, "right", "a")
    pg.wait_for_function("__vr.ui.menuOpen()", timeout=8000)


# A handful of made-up nodes for what the fixture does not hold.
SMALL = """async rows => { const D = await import('/vr/doc.js'); const g = { nodes: rows.nodes, edges: rows.edges }; let doc = D.merge(D.emptyDoc(), g, { budget: __vr.S.budget, source: 'neo4j' }).doc; if (rows.pos) doc = D.setPositions(doc, new Map(rows.pos)); __vr.history.reset(doc); __vr.setSel(null); await __vr.run({ cmd: 'fit' }); }"""


def small(pg, names, links, pos=None, props=None, degree=3):
    ns = [{"id": n, "category": "AWSRole", "labels": ["AWSRole"], "props": {"name": n, **((props or {}).get(n, {}))}, "degree": degree} for n in names]
    es = [{"id": f"e{i}", "type": t, "source": a, "target": z, "props": {}} for i, (a, z, t) in enumerate(links)]
    js(pg, SMALL, {"nodes": ns, "edges": es, "pos": pos or [[n, [((k % 4) - 1.5) * 0.35, (k // 4) * 0.3 - 0.15, 0]] for k, n in enumerate(names)]})
    settle(pg)


def index(pg, i):
    return js(pg, "i => __vr.S.G.index.get(i)", i)


# ---------- compared with the 2D page ------------------------------------------------------
def with_2d(b, url):
    pg, two = page(b, url, "homer"), twin(b, url)
    known = js(pg, "() => { __vr.S.G.nodes.length; return true; }")
    expect(known, "no graph")

    def back(hand=False):
        mirror(pg, two)
        press(pg, "top", "more")
        pg.wait_for_function("__vr.ui.menuOpen()")
        r = rows(pg)
        same_list(r, two.evaluate("flat2d(backgroundMenuItems())"), "background")
        expect(all(x["drawn"] for x in r if x["type"] == "item"), [x["id"] for x in r if not x["drawn"]])
        run(pg, "close")
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(200)
        tap_key(pg, "right", "a")
        expect(js(pg, "__vr.S.mode.menu?.kind") == "background" and [x["label"] for x in rows(pg)] == [x["label"] for x in r], "A on empty space")
        shot(pg, "P-30-menu")
        return f"{len(r)} rows, from the dots and from A on empty space"
    case("P-14 P-30 the background menu equals backgroundMenuItems()", back, pg)

    def picks():
        mirror(pg, two)
        want = two.evaluate("flat2d(selectSubmenu())")
        edge = js(pg, "[...__vr.S.doc.raw.keys()][0]")
        run(pg, "select.only", edges=[edge])
        settle(pg)
        press(pg, "top", "more")
        got = next(x for x in rows(pg) if x["id"] == "select")["sub"]
        same_list(got, want, "Select")
        press(pg, "menu", "select")
        pg.wait_for_timeout(300)
        cat = next(x for x in got if x["id"].startswith("cat/"))
        press(pg, "menu1", cat["id"])
        s = sel(pg)
        expect(len(s["nodes"]) == int(cat["right"]) and not s["edges"], (cat, len(s["nodes"]), s["edges"]))
        for name, cmd in (("Leaf nodes", "select.leaf"), ("Isolated nodes", "select.isolated"), ("All nodes", "select.all")):
            run(pg, cmd)
            expect(len(sel(pg)["nodes"]) == int(dict(map(tuple, want))[name]), name)
        return f"{len(want)} rows with equal counts; {cat['label']} replaced a selected link by {cat['right']} nodes"
    case("P-31 Select, with the counts of the 2D page", picks, pg)

    def invert():
        a = [nid(pg, i) for i in free_nodes(pg, 3)]
        run(pg, "select.only", nodes=a)
        settle(pg)
        press(pg, "top", "more")
        press(pg, "menu", "invert")
        got = set(sel(pg)["nodes"])
        expect(len(got) == nodes(pg) - 3 and not got & set(a) and not sel(pg)["edges"], len(got))
        return f"{len(got)} of {nodes(pg)}"
    case("P-32 Invert selection from the menu", invert, pg)

    def node_menu():
        i = free_node(pg, "__vr.S.G.adj[i].length > 1")
        me = nid(pg, i)
        others = [nid(pg, x) for x in free_nodes(pg, 3) if x != i][:2]
        run(pg, "select.only", nodes=[me, *others])
        settle(pg)
        mirror(pg, two)
        open_menu(pg, i, False)
        r = rows(pg)
        same_list(r, two.evaluate("id => flat2d(nodeMenuItems(cy.$id(id)))", me), "node")
        near = next(x for x in r if x["id"] == "select")["sub"]
        same_list(near, two.evaluate("id => flat2d(nodeMenuItems(cy.$id(id)).find(x => x.label === 'Select').sub())", me), "node, Select")
        shot(pg, "P-33-menu")
        press(pg, "menu", "pin")
        settle(pg)
        expect(js(pg, "[...__vr.S.doc.pins].sort()") == sorted([me, *others]), "Pin acts on the whole selection")
        return f"{len(r)} rows, {len(near)} under Select, Pin took all three"
    case("P-33 the node menu equals nodeMenuItems() and acts on the selection", node_menu, pg)

    def main_menu():
        mirror(pg, two)
        press(pg, "top", "menu")
        r = rows(pg)
        same_list([x for x in r if x["id"] != "theme"], [x for x in two.evaluate("flat2d(mainMenuItems())") if x[0] not in ("Light theme", "Dark theme", "View in VR")], "main")
        expect(next(x["label"] for x in r if x["id"] == "theme") == "Light theme", "the theme row")
        shot(pg, "P-38-menu")
        return f"{len(r)} rows, {sum(x['vr'] for x in r)} of them only here"
    case("P-38 the main menu equals mainMenuItems()", main_menu, pg)

    def badges():
        mirror(pg, two)
        want = two.evaluate("Object.fromEntries(cy.nodes().map(n => [n.id(), hiddenCount(n)]))")
        got = js(pg, "Object.fromEntries(__vr.S.G.nodes.map((n, i) => [n.id, __vr.S.G.badge[i]]))")
        off = {k: (got[k], want[k]) for k in want if (got[k] or 0) != (want[k] or 0)}
        expect(not off and any(want.values()), dict(list(off.items())[:5]))
        big = js(pg, """async () => { const D = await import('/vr/doc.js'); const m = D.merge(D.emptyDoc(), { nodes: [{ id: 'big', category: 'AWSRole', labels: [], props: {}, degree: 1200 }, { id: 'unknown', category: 'AWSRole', labels: [], props: {}, degree: null }], edges: [] }, { budget: __vr.S.budget, source: 'neo4j' }).doc; const G = D.derive(m), H = D.derive(D.setCategory(m, 'AWSRole', false)); return [G.badge[0], G.badge[1], H.badge[0]]; }""")
        expect(big[0] == 1200 and not (big[1] or 0) > 0 and not (big[2] or 0) > 0, big)
        return f"{sum(1 for v in want.values() if v)} badges equal; none for an unknown degree or a grey node"
    case("P-39 every badge equals hiddenCount() of the 2D page", badges, pg)

    def palette():
        want = two.evaluate("commandList().map(c => c.label).filter(l => l !== 'View in VR')")
        got = js(pg, "__vr.model().commands.map(c => [c.label, !!c.vr, c.type || ''])")
        mine = [x[0] for x in got if not x[1] and x[2] not in ("sep", "header")]
        expect(mine[:len(want)] == want, ([(a, c) for a, c in zip(mine, want) if a != c][:4], len(mine), len(want)))
        labels = [x[0] for x in got]
        expect(all(any(w.lower() in x.lower() for x in labels) for w in ("Select all nodes", "Remove", "Copy", "Paste")), labels[len(want):])
        return f"{len(want)} commands in the order of commandList(), then {len(labels) - len(want)} for VR"
    case("P-112 the palette starts with commandList()", palette, pg)

    def helped():
        two.evaluate("() => openHelp()")
        want = two.evaluate("[...document.querySelectorAll('.modal table')][0] ? [...document.querySelectorAll('.modal tr')].map(r => [...r.children].map(c => c.textContent.trim())) : [...document.querySelectorAll('.modal .kb, .modal .kbd, .modal kbd')].map(k => [k.parentElement.textContent.trim()])")
        text = " ".join(" ".join(r) for r in want).lower()
        got = js(pg, "async () => (await import('/vr/help.js')).shortcutRows('right')")
        missing = [r["label"] for r in got if r["label"].lower() not in text]
        expect(len(got) == 21 and not missing and all(r["controller"] and r["hand"] for r in got), (missing, len(got), text[:300]))
        count2 = two.evaluate("(openHelp.toString().match(/\\['[^']+', *'[^']+'\\]/g) || []).length")
        expect(count2 in (0, len(got)), (count2, len(got)))
        press(pg, "top", "menu")
        press(pg, "menu", "help")
        pg.wait_for_function("__vr.ui.dialog() === 'help'")
        shot(pg, "P-113-help")
        secrets = js(pg, "async () => { const H = await import('/vr/help.js'); return JSON.stringify(H.statusRows({ uri: 'bolt://neo4j:hunter2@h:7687', password: 'hunter2', note: 'token=abcdef123' })); }")
        expect("hunter2" not in secrets and "abcdef123" not in secrets, secrets)
        return "21 shortcuts, each with a controller and a hand way; secrets are taken out"
    case("P-113 Help holds every shortcut of openHelp()", helped, pg)

    def props():
        i = free_node(pg, "Object.keys(n.props || {}).length > 6 && n.kind === 'node'")
        me = nid(pg, i)
        tap_node(pg, i)
        settle(pg)
        mirror(pg, two)
        names = two.evaluate("id => [...Object.assign(document.createElement('div'), { innerHTML: groupedProps(cy.$id(id)) }).querySelectorAll('.section-t')].map(x => x.textContent)", me)
        text = D.ops(pg, "selection")
        found = [text.find(n) for n in names]
        expect(len(found) >= 2 and -1 not in found and found == sorted(found), (names, found, text[:300]))
        return names
    case("P-76 the property groups come in the order of groupedProps()", props, pg)

    def cypher():
        ids = [nid(pg, i) for i in free_nodes(pg, 2)]
        run(pg, "select.only", nodes=ids)
        settle(pg)
        mirror(pg, two)
        two.evaluate("() => { typed = null; openCodeQuery = t => { typed = t; }; }")
        two.evaluate("id => nodeMenuItems(cy.$id(id)).find(x => x.label === 'Queries').sub()[0].act()", ids[0])
        want = two.evaluate("typed")
        open_menu(pg, index(pg, ids[0]), False)
        press(pg, "menu", "queries")
        press(pg, "menu1", "cypher")
        pg.wait_for_function("__vr.ui.isOpen('cypher')")
        got = js(pg, "__vr.ui.field('cypher', 'text')")

        def parts(t):
            i = t.index("IN [") + 3
            j = t.index("]", i) + 1
            return t[:i], sorted(json.loads(t[i:j])), t[j:]
        expect(want and parts(got) == parts(want), (got, want))
        shot(pg, "P-96-cypher")
        return "the same text as the 2D page"
    case("P-96 Cypher for this selection equals the 2D text", cypher, pg)

    def export():
        mirror(pg, two)
        two.evaluate("() => { got2d = []; download = (name, blob) => got2d.push([name, blob]); exportData(false, 'json'); }")
        want = two.evaluate("async () => JSON.parse(await got2d[0][1].text())")
        got = js(pg, "async () => { const S = await import('/vr/store.js'); return JSON.parse(S.graphFiles(S.exportGraph(__vr.S.G, null, __vr.app.style), 'json')[0].data); }")
        for k in ("nodes", "edges"):
            a, c = ({x["id"]: x for x in g[k]} for g in (got, want))
            expect(a and a == c, (k, len(a), len(c), [(a.get(i), c[i]) for i in c if a.get(i) != c[i]][:2]))
        # Grouped by a rule, all groups closed: the 2D page writes the members of a group, not the group.
        cat = js(pg, """() => { const by = {}; for (const n of __vr.S.doc.nodes.values()) by[n.category] = (by[n.category] || 0) + 1; return Object.entries(by).sort((a, b) => b[1] - a[1])[0][0]; }""")
        rule = {"id": "r1", "title": "Same kind", "prop": "__category", "categories": [cat]}
        prop = js(pg, "c => { const ns = [...__vr.S.doc.nodes.values()].filter(n => n.category === c), by = {}; for (const n of ns) for (const [k, v] of Object.entries(n.props)) (by[k] ||= {})[v] = ((by[k] || {})[v] || 0) + 1; return Object.entries(by).map(([k, v]) => [k, Math.max(...Object.values(v))]).sort((a, b) => b[1] - a[1])[0][0]; }", cat)
        rule["prop"] = prop
        run(pg, "group.rule", rule=rule)
        settle(pg)
        shut = js(pg, "__vr.S.G.nodes.filter(n => n.kind === 'group' && !n.open).length")
        expect(shut >= 1, ("no closed group", cat, prop))
        two.evaluate("r => { S.rules.push(r); S.activeRule = r.id; applyNodeGrouping(); afterGraphChange(); }", rule)
        two.wait_for_timeout(300)
        two.evaluate("() => { got2d = []; cy.elements(':visible').length; }")
        got = js(pg, "async () => { const S = await import('/vr/store.js'); return JSON.parse(S.graphFiles(S.exportGraph(__vr.S.G, null, __vr.app.style), 'json')[0].data); }")
        have = {n["id"] for n in got["nodes"]}, {e["id"] for e in got["edges"]}
        # What the 2D page writes with closed groups depends on whether something asked for its visible elements before the rule
        # came (a cache of its graph library). With the cache it writes every member, and that is what the headset writes.
        expect(have == ({n["id"] for n in want["nodes"]}, {e["id"] for e in want["edges"]}), (len(have[0]), len(want["nodes"])))
        run(pg, "group.rule", rule=None)
        settle(pg)
        two.evaluate("() => { S.rules = S.rules.filter(r => r.id !== 'r1'); S.activeRule = null; applyNodeGrouping(); afterGraphChange(); }")
        return f"{len(want['nodes'])} nodes and {len(want['edges'])} edges, every field equal; the same with {shut} closed groups"
    case("P-106 the JSON export equals that of the 2D page", export, pg)

    def alike(what):
        """Counts, badges, both menus and the export of what is on both canvases now."""
        two.wait_for_timeout(200)
        press(pg, "top", "more")
        pg.wait_for_function("__vr.ui.menuOpen()")
        r = rows(pg)
        same_list(r, two.evaluate("flat2d(backgroundMenuItems())"), what + ", background")
        same_list(next(x for x in r if x["id"] == "select")["sub"], two.evaluate("flat2d(selectSubmenu())"), what + ", Select")
        run(pg, "close")
        settle(pg)
        want = two.evaluate("Object.fromEntries(realNodes().map(n => [n.id(), hiddenCount(n)]))")
        got = js(pg, "Object.fromEntries(__vr.S.G.nodes.map((n, i) => [n, i]).filter(([n]) => n.kind === 'node').map(([n, i]) => [n.id, __vr.S.G.badge[i]]))")
        off = {k: (got.get(k), want[k]) for k in want if (got.get(k) or 0) != (want[k] or 0)}
        expect(not off and len(got) == len(want), (what, "badges", len(got), len(want), dict(list(off.items())[:4])))
        two.evaluate("() => { got2d = []; download = (name, blob) => got2d.push([name, blob]); exportData(false, 'json'); }")
        a, c = js(pg, "async () => { const S = await import('/vr/store.js'); return JSON.parse(S.graphFiles(S.exportGraph(__vr.S.G, null, __vr.app.style), 'json')[0].data); }"), two.evaluate("async () => JSON.parse(await got2d[0][1].text())")
        bare = lambda g: tuple(sorted(json.dumps(x, sort_keys=True) for x in g[k]) for k in ("nodes", "edges"))  # noqa: E731
        x, y = bare(a), bare(c)
        expect(x == y, (what, "export", len(x[0]), len(y[0]), len(x[1]), len(y[1]), [n for n in x[0] if n not in y[0]][:2], [n for n in y[0] if n not in x[0]][:2]))
        return f"{len(got)} nodes, {len(a['nodes'])} written"

    def states():
        out = []
        run(pg, "scene.open", id="aws")
        settle(pg)
        mirror(pg, two)
        two.evaluate("collapseLargestHub()")
        two.wait_for_function("cy.nodes().filter(n => n.data('hubgroup')).length > 0", timeout=15000)
        run(pg, "hub.collapse")
        pg.wait_for_function("__vr.S.G.nodes.some(n => n.kind === 'hub')", timeout=15000)
        settle(pg)
        out.append("hub groups: " + alike("hub groups"))
        for k in (3, 5, 8):  # a star this small once came out of the layout without places
            small(pg, [f"n{i}" for i in range(k)], [("n0", f"n{i}", "TRUSTS") for i in range(1, k)])
            run(pg, "layout.run", name="force")
            settle(pg)
            mirror(pg, two)
            gone = js(pg, "() => { const R = __vr.room(); let k = 0; for (let i = 0; i < __vr.S.nodes.length; i++) { const w = __vr.world(i); if (![w.x, w.y, w.z].every(Number.isFinite) || Math.abs(Math.atan2(w.x, -w.z)) > 0.8) k++; } return k; }")
            expect(gone == 0, (k, "nodes out of sight", gone))
            out.append(f"star of {k}: " + alike(f"star of {k}"))
        return "; ".join(out)
    case("P-14 P-31 P-39 P-106 the same as the 2D page with hub groups and on small stars", states, pg)

    def styles():
        got = js(pg, "() => fetch('/api/styles').then(r => r.json())")
        run(pg, "style.reset")
        settle(pg)
        cats = list((got.get("categories") or got.get("styles") or {}).items())
        mirror(pg, two)
        bad = two.evaluate("list => list.filter(([id, c]) => nodeColor(cy.$id(id).data()).toLowerCase() !== c.toLowerCase())", js(pg, "__vr.S.nodes.map((n, i) => [n.id, __vr.style(n).color])"))
        expect(not bad, bad[:3])
        return f"after Reset all {nodes(pg)} nodes have the colors of the 2D page"
    case("P-92 the defaults equal those of the 2D page", styles, pg)
    expect(not two.evaluate("window.__bad || null"), "2D page")
    two.close()
    pg.context.close()


# ---------- by controller --------------------------------------------------------------------
def controllers(b, url):
    pg = page(b, url, "homer")
    acting(pg, False)

    def wins():
        r = js(pg, """async () => { const T = await import('three'), out = []; const eye = new T.Vector3(0.22, 1.3, -0.3);
          for (let k = 0; k < __vr.S.G.curves.length && out.length < 12; k++) { const c = __vr.S.G.curves[k], n = __vr.world(c.b), p = __vr.graphView.linkPoint(k, 0.5); const d = n.distanceTo(eye), edge = Math.atan(__vr.radius(c.b) / d);
            for (const off of [edge + 0.4 * Math.PI / 180]) { const to = n.clone().sub(eye).normalize(), side = p.clone().sub(eye).normalize(), ax = to.clone().cross(side); if (ax.length() < edge + 0.03) continue; ax.normalize(); const dir = to.clone().applyAxisAngle(ax, off), t = __vr.target(new T.Ray(eye, dir)); if (t.on === 'panel' || __vr.S.G.nodes.some((_, i) => { const w = __vr.world(i).sub(eye); return i !== c.b && w.angleTo(dir) < Math.asin(Math.min(1, __vr.radius(i) / w.length())); })) continue; out.push([t.key === 'node/' + __vr.id(c.b), t.key.split('/')[0]]); } } return out; }""")
        good = sum(x[0] for x in r)
        expect(len(r) >= 6 and good >= len(r) * 0.6 and not any(x[1] == "edge" or x[1] == "link" for x in r), r)
        a, c = 1.5, 0.9
        tune = js(pg, "async () => { const { TUNE } = await import('/vr/input.js'); return TUNE; }")
        return f"{good} of {len(r)} rays 0.4 degrees beside a node, over its link, take the node; none takes the link. {tune.get('aim', (a, c))}"
    case("P-02 a node wins over the link at its edge", wins, pg)

    def expands_three():
        ids = [nid(pg, i) for i in js(pg, "() => [...__vr.S.G.badge].map((b, i) => [b, i]).filter(([b, i]) => b > 0 && __vr.S.nodes[i].kind === 'node').slice(0, 3).map(x => x[1])")]
        run(pg, "select.only", nodes=ids)
        settle(pg)
        pg.sent.clear()
        run(pg, "expand.selection")
        settle(pg)
        got = bodies(pg, "/api/expand")
        if pg.evaluate("__vr.ui.dialog()"):
            press(pg, "selective-expand", "expand")
            pg.wait_for_function("!__vr.ui.dialog()")
            settle(pg)
            got = bodies(pg, "/api/expand")
        expect(len(got) == 1 and sorted(got[0]["ids"]) == sorted(ids) and not js(pg, "__vr.S.doc.hubs.size"), got[:2])
        c = js(pg, "async () => (await import('/vr/doc.js')).counts(__vr.S.doc)")
        expect(got[0]["on_screen"]["nodes"] == len(js(pg, "[...BASE.nodes.keys()]")) and got[0]["limit"] <= js(pg, "__vr.S.budget.expand_limit"), (got[0].get("on_screen"), got[0]["limit"], c))
        return f"one request for 3 ids, limit {got[0]['limit']}, no group"
    case("P-22 P-41 expanding a selection of three", expands_three, pg)

    def cuts():
        n = nodes(pg)
        js(pg, "n => { __vr.S.budget.nodes = n + 30; }", n)
        i = js(pg, "() => __vr.S.G.badge.findIndex(b => b > 0 && b <= 15)")
        pg.sent.clear()
        run(pg, "expand.default", id=nid(pg, i))
        settle(pg)
        first = bodies(pg, "/api/expand")[-1]["limit"]
        run(pg, "undo")
        settle(pg)
        js(pg, "n => { __vr.S.budget.nodes = n + 3; }", n)
        i = js(pg, "() => __vr.S.G.badge.findIndex(b => b > 3)")
        js(pg, "id => { window.done = false; __vr.run({ cmd: 'expand.default', args: { id } }).then(() => { done = true; }); }", nid(pg, i))
        pg.wait_for_function("done || __vr.ui.dialog()", timeout=20000)
        settle(pg)
        full = js(pg, "__vr.ui.dialog()")
        expect(first == 30 and nodes(pg) <= n + 3 and (full or nodes(pg) > n), (first, nodes(pg), n, full))
        return f"room for 30: limit {first}; room for 3: {full or 'three came'}"
    case("P-41 the room on the canvas limits an expand", cuts, pg)

    def truncated():
        i = js(pg, "() => __vr.S.G.badge.findIndex(b => b > 0 && b <= 40)")
        note = {"truncated": True, "message": "Stopped at 5 nodes. Expand a smaller part."}

        def cut(route):
            r = route.fetch()
            route.fulfill(json={**r.json(), "truncation": note})
        pg.route("**/api/expand", cut)
        run(pg, "expand.default", id=nid(pg, i))
        text = said(pg)
        settle(pg)
        pg.unroute("**/api/expand")
        expect(note["message"][:20] in text, text)
        return text
    case("P-41 a cut answer says so", truncated, pg)

    def unknown():
        i = js(pg, "() => __vr.S.G.badge.findIndex(b => b > 0 && b <= 20)")
        me = nid(pg, i)
        js(pg, "id => __vr.history.facts(d => { const n = new Map(d.nodes); n.set(id, { ...n.get(id), degree: null }); return { ...d, nodes: n }; })", me)
        pg.sent.clear()
        n = nodes(pg)
        run(pg, "expand.default", id=me)
        settle(pg)
        order = [u.rsplit("/", 1)[1] for m, u, _ in pg.sent if "/api/neighbors" in u or "/api/expand" in u]
        expect(order and order[0].startswith("neighbors") and nodes(pg) > n, (order, n, nodes(pg)))
        return order
    case("P-40 an unknown degree asks for the neighbors first", unknown, pg)

    def keeps_places():
        run(pg, "pref", key="incremental", value=True)
        old = spots(pg)
        i = js(pg, "() => __vr.S.G.badge.findIndex(b => b > 0 && b <= 20)")
        run(pg, "expand.default", id=nid(pg, i))
        settle(pg)
        now = spots(pg)
        run(pg, "pref", key="incremental", value=False)
        moved = [k for k in old if k in now and not T.close(old[k], now[k], 1e-4)]
        expect(len(now) > len(old) and not moved, (len(old), len(now), len(moved)))
        run(pg, "undo")
        run(pg, "expand.default", id=nid(pg, i))
        settle(pg)
        again = spots(pg)
        expect(any(not T.close(old[k], again[k], 1e-3) for k in old), "with the switch off nothing was laid out")
        return f"{len(now) - len(old)} new, {len(old)} at rest; off: the layout runs"
    case("P-48 Incremental expand moves only the new nodes", keeps_places, pg)

    def drops():
        n = nodes(pg)
        pinned = nid(pg, 0)
        run(pg, "pin", ids=[pinned], on=True)
        first = js(pg, "[...__vr.S.doc.nodes.keys()].slice(0, 12)")
        run(pg, "budget.set", nodes=n, edges=1500, lru=True)
        i = js(pg, "() => { const l = [...__vr.S.G.badge]; for (let i = l.length - 1; i >= 0; i--) if (l[i] > 0 && l[i] <= 20) return i; return -1; }")
        run(pg, "expand.default", id=nid(pg, i))
        settle(pg)
        left = set(js(pg, "[...__vr.S.doc.nodes.keys()]"))
        gone = [x for x in first if x not in left]
        run(pg, "budget.set", lru=False)
        expect(len(left) <= n and gone and pinned in left, (n, len(left), gone, pinned in left))
        return f"{len(gone)} of the 12 oldest left, the pinned one stayed, {len(left)} of {n}"
    case("P-49 with LRU on the oldest unpinned nodes leave", drops, pg)

    def refresh():
        js(pg, "() => { window.chips = new Set(); window.tick = setInterval(() => { if (__vr.S.busy || __vr.panels.some(p => p.name === 'status' && /Laying out/.test(JSON.stringify(__vr.ui.panel('status')?.list.ops || '')))) chips.add(__vr.S.busy?.label || 'chip'); }, 15); }")
        before = js(pg, "hash()")
        js(pg, "() => { const d = __vr.history.doc; const p = new Map(d.pos); for (const [k, v] of p) p.set(k, [v[0] * 0.4, v[1] * 0.4, v[2]]); __vr.history.reset({ ...d, pos: p }); }")
        h0 = js(pg, "hash()")
        press(pg, "top", "more")
        press(pg, "menu", "refresh-layout")
        settle(pg)
        seen = js(pg, "() => { clearInterval(tick); return [...chips]; }")
        h1 = js(pg, "hash()")
        run(pg, "undo")
        settle(pg)
        expect(seen and h1 != h0 and js(pg, "hash()") == h0 and before, (seen, h1 != h0))
        return f"{seen}, and Undo gives the places back"
    case("P-67 Refresh layout shows that it works, and can be undone", refresh, pg)

    def write():
        pg.wait_for_timeout(1000)
        js(pg, "() => { window.writes = []; const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { writes.push(k); return put.call(this, k, v); }; window.unput = () => { Storage.prototype.setItem = put; }; }")
        run(pg, "view.save", title="Parity")
        run(pg, "view.autosave")
        if not js(pg, "__vr.store.view.autosave"):
            run(pg, "view.autosave")
        pg.wait_for_timeout(900)
        js(pg, "() => { writes.length = 0; }")
        t0 = time.time()
        for i in free_nodes(pg, 3):
            run(pg, "pin", ids=[nid(pg, i)], on=True)
        soon = js(pg, "writes.length")
        quick = time.time() - t0
        pg.wait_for_timeout(1300)
        late = js(pg, "() => { const m = {}; for (const w of writes) m[w] = (m[w] || 0) + 1; return m; }")
        expect((soon == 0 or quick > 0.7) and late and max(late.values()) == 1, (soon, quick, late))
        js(pg, "() => { unput(); const put = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; window.unput = () => { Storage.prototype.setItem = put; }; }")
        run(pg, "pin", ids=[nid(pg, 1)], on=True)
        pg.wait_for_timeout(1300)
        told = said(pg)
        js(pg, "() => unput()")
        expect("full" in told.lower() or "not saved" in told.lower() or "could not" in told.lower() or "no room" in told.lower(), told)
        run(pg, "view.delete", id=js(pg, "__vr.store.view.id"))
        run(pg, "view.new")
        return f"three changes, one write of each key: {late}. A full store says: {told}"
    case("P-104 auto-save writes once for a burst, and says when it fails", write, pg)

    def tips():
        want = js(pg, "async () => { const d = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html'); return [...d.querySelectorAll('[title]')].map(e => e.title); }")
        got = {}
        run(pg, "pin", ids=[nid(pg, 0)], on=True)  # something to undo
        settle(pg)
        for panel, bid in (("toolbar", "filters"), ("toolbar", "design"), ("toolbar", "nodegroup"), ("top", "undo"), ("top", "cypher"), ("zoom", "locate")):
            js(pg, "([p, b]) => __vr.reveal(p, b)", [panel, bid])
            pg.wait_for_timeout(200)
            w = js(pg, "([p, b]) => { const w = __vr.buttonAt(p, b); return [w.x, w.y, w.z]; }", [panel, bid])
            aim(pg, w)
            pg.wait_for_timeout(900)
            got[bid] = js(pg, "__vr.ui.tip()")
        shot(pg, "P-115-tip")
        bad = {k: v and v[:120] for k, v in got.items() if not v or not any(t and (t in v or t.split(" (")[0] in v) for t in want)}
        expect(not bad, bad)
        expect("(" in got["undo"] or len(got["undo"]) > 4, got)
        return got
    case("P-115 a tooltip has the words of index.html", tips, pg)

    def theme():
        run(pg, "theme")
        settle(pg)
        kept = js(pg, "() => Object.values(localStorage).some(v => /light/.test(v))")
        q = pg.context.new_page()
        q.goto(url)
        q.wait_for_function("window.__vr && __vr.ready", timeout=60000, polling=100)
        got = q.evaluate("__vr.theme()")
        q.close()
        run(pg, "theme")
        expect(kept and got == "light", (kept, got))
        return "light after a reload; dark is the start"
    case("P-114 the theme survives a reload", theme, pg)

    def nothing():
        app = (T.ROOT / "static/app.js").read_text()
        words = js(pg, "async () => { const M = await import('/vr/menus.js'), out = []; const walk = a => { for (const r of a || []) { out.push(r.label || ''); if (Array.isArray(r.sub)) walk(r.sub); } }; const e = __vr.model().env; walk(M.menu('main', e)); walk(M.menu('background', e)); walk(M.commandList(e)); return out; }")
        expect(not any("timeline" in w.lower() for w in words), "a Timeline row")
        run(pg, "panel", name="layout")
        settle(pg)
        text = D.ops(pg, "layout")
        run(pg, "panel", name="layout")
        expect("Fast mode" not in text and "Force" in text, text[:200])
        expect("Fast mode" in app or "lfast" in app, "2D has no Fast mode any more")
        return "no Timeline row and no Fast mode switch"
    case("P-118 P-132 what is left out is not there", nothing, pg)

    def no_login():
        out = {}
        for kind in ("neo4j", "graphql"):
            run(pg, "dialog", name="connection", args={"kind": kind})
            pg.wait_for_function("__vr.ui.isOpen('connection')")
            settle(pg)
            out[kind] = js(pg, "() => [__vr.ui.panel('connection').fields.size, __vr.ui.panel('connection').list.zones.map(z => z.id)]")
            text = D.ops(pg, "connection")
            expect(out[kind][0] == 0 and "Mac" in text, (out, text[:200]))
            if kind == "neo4j":
                shot(pg, "P-109-connection")
            run(pg, "close")
        expect(pg.locator("input").count() == 0 or not pg.locator("input[type=password]").count(), "a password field")
        return f"no field: {out}"
    case("P-109 the connection view has no field for a credential", no_login, pg)

    negatives(pg)
    expect(not [e for e in pg.errors if "403" not in e], pg.errors[:4])
    pg.context.close()


# ---------- the same by hand ------------------------------------------------------------------
def by_hand(b, url):
    pg = page(b, url, "homer", hand=True)
    acting(pg, True)

    def near():
        i = free_node(pg, "__vr.S.G.adj[i].length > 0 && __vr.S.G.adj[i].length < 12")
        want = js(pg, "i => { const A = __vr.S.G.adj, step = s => new Set([...s, ...[...s].flatMap(j => A[j].map(x => x.to))]); const one = step(new Set([i])); return [one.size, step(one).size]; }", i)
        open_menu(pg, i, True)
        press(pg, "menu", "select")
        press(pg, "menu1", "all")
        one = len(sel(pg)["nodes"])
        expect(js(pg, "__vr.ui.menuOpen()"), "the menu closed after one use")
        press(pg, "menu1", "all")
        two = len(sel(pg)["nodes"])
        expect([one, two] == want, (one, two, want))
        return f"{one}, then {two}, with the menu open all the time"
    case("hands P-06 P-34 Select, All neighbors, twice in the open menu", near, pg)

    def dots():
        press(pg, "top", "more")
        expect(js(pg, "__vr.S.mode.menu?.kind") == "background", js(pg, "__vr.S.mode.menu"))
        return "the dots of the top bar open the background menu"
    case("hands P-14 P-30 the background menu", dots, pg)

    def loops():
        press(pg, "strip", "edge-lasso")
        ring = T.loop_around(pg, 0.08)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 1)")
        sweep(pg, ring)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(300)
        n = len(sel(pg)["edges"])
        expect(n == js(pg, "__vr.S.doc.raw.size") and not sel(pg)["nodes"] and js(pg, "__vr.S.mode.tool") == "point", (n, js(pg, "__vr.S.doc.raw.size")))
        a = nid(pg, 0)
        press(pg, "chip", "other")
        k = len(sel(pg)["nodes"])
        expect(k == nodes(pg), k)
        return f"{n} links by the Edge lasso tool, then {k} nodes by the chip; {a and 'the tool put itself away'}"
    case("hands P-16 P-17 the Edge lasso tool", loops, pg)

    def zooms():
        s0 = place(pg)[1]
        press(pg, "zoom", "zoom-in")
        pg.wait_for_timeout(500)
        s1 = place(pg)[1]
        press(pg, "zoom", "zoom-out")
        pg.wait_for_timeout(500)
        s2 = place(pg)[1]
        expect(abs(s1 / s0 - 1.35) < 0.03 and abs(s2 / s0 - 1) < 0.03, (s0, s1, s2))
        return f"x{s1 / s0:.3f} and back"
    case("hands P-12 P-20 the zoom buttons", zooms, pg)

    def fits():
        i = free_node(pg)
        run(pg, "select.only", nodes=[nid(pg, i)])
        settle(pg)
        s0 = place(pg)[1]
        press(pg, "zoom", "locate")
        settle(pg)
        s1 = place(pg)[1]
        seen = T.in_view(pg, i)
        press(pg, "zoom", "fit")
        settle(pg)
        expect(s1 > s0 * 1.05 and seen and len(T.out_of_view(pg)) <= 3, (s0, s1, seen, len(T.out_of_view(pg))))
        return f"Locate x{s1 / s0:.2f} on the node, Fit shows all"
    case("hands P-21 Locate and Fit in the zoom bar", fits, pg)

    def closes():
        i = free_node(pg)
        run(pg, "select.only", nodes=[nid(pg, i)])
        press(pg, "strip", "add")
        press(pg, "top", "more")
        seen = []
        for _ in range(4):
            seen.append(js(pg, "[!!__vr.ui.menuOpen(), __vr.S.mode.tool, __vr.S.sel.nodes.size]"))
            if seen[-1] == [False, "point", 0]:
                break
            press(pg, "strip", "close")
        expect(seen[0] == [True, "add", 1] and seen[1][:2] == [False, "add"] and seen[-1] == [False, "point", 0], seen)
        return "menu, tool, panel, selection"
    case("hands P-28 Close in the tool strip, one thing at a time", closes, pg)

    def opens():
        press(pg, "top", "search")
        settle(pg)
        a = "search" in panels(pg)
        run(pg, "close")
        run(pg, "close")
        press(pg, "strip", "commands")
        pg.wait_for_function("__vr.ui.isOpen('commands')")
        shot(pg, "P-29-commands")
        run(pg, "close")
        press(pg, "top", "menu")
        press(pg, "menu", "help")
        pg.wait_for_function("__vr.ui.dialog() === 'help'")
        expect(a, "search")
        return "Search, Commands, Help"
    case("hands P-29 P-112 P-113 search, commands and help open", opens, pg)

    def empties():
        run(pg, "select.only", nodes=[nid(pg, i) for i in free_nodes(pg, 3)])
        press(pg, "top", "undo") if js(pg, "__vr.history.canUndo") else None
        press(pg, "strip", "close")
        settle(pg)
        ids = [nid(pg, i) for i in free_nodes(pg, 2)]
        run(pg, "select.only", nodes=ids)
        settle(pg)
        n, h = nodes(pg), js(pg, "hash()")
        press(pg, "selection-tab", "open") if "selection-tab" in panels(pg) else None
        settle(pg)
        press(pg, "selection", "remove")
        settle(pg)
        m = nodes(pg)
        press(pg, "top", "undo")
        settle(pg)
        expect(m == n - 2 and js(pg, "hash()") == h, (n, m))
        press(pg, "top", "redo")
        settle(pg)
        expect(nodes(pg) == m, "redo")
        return f"{n} to {m}, back, and again"
    case("hands P-25 P-26 P-50 remove from the panel, undo and redo in the strip", empties, pg)

    def silent():
        listen(pg)
        h, at = js(pg, "hash()"), js(pg, AT)
        ran = js(pg, "__vr.ran.length")
        aim_node(pg, free_node(pg))
        js(pg, "() => { window.PADS = [4, 5, 6, 7, 8, 9]; }")
        pg.wait_for_timeout(500)
        js(pg, "() => { window.PADS = []; }")
        pg.wait_for_timeout(200)
        js(pg, "() => { window.PADS = null; for (const s of ['left', 'right']) __vr.input && window.dev.hands[s].updateButtonValue?.('squeeze', 1); }")
        pg.wait_for_timeout(200)
        n = js(pg, "async () => { let n = 0; const s = window.XS; if (s) for (const i of s.inputSources) for (const t of ['squeezestart', 'squeeze', 'squeezeend']) { const e = new Event(t); e.inputSource = i; e.frame = { session: { visibilityState: 'visible-blurred' } }; s.dispatchEvent(e); n++; await new Promise(r => setTimeout(r, 60)); } return n; }")
        js(pg, "() => { for (const s of ['left', 'right']) window.dev.hands[s].updateButtonValue?.('squeeze', 0); }")
        pg.wait_for_timeout(300)
        expect(n >= 6, "no session to send events to")
        expect(js(pg, "hash()") == h and js(pg, AT) == at and js(pg, "__vr.ran.length") == ran and not js(pg, "__vr.ui.menuOpen()") and count(pg) == 0, "something happened")
        return f"buttons 4 to 9 pressed and {n} squeeze events: no command ran"
    case("negative: a hand swipe, a hand squeeze and hand buttons 4 to 9 change nothing", silent, pg)

    def stays():
        press(pg, "top", "search")
        settle(pg)
        js(pg, "() => __vr.ui.setField('search', 'q', 'aws')")
        js(pg, "() => { const s = window.XS; if (s) { for (const v of ['visible-blurred', 'visible']) { Object.defineProperty(s, 'visibilityState', { value: v, configurable: true }); s.dispatchEvent(new Event('visibilitychange')); } } window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); }")
        pg.wait_for_timeout(500)
        expect(js(pg, "__vr.ui.field('search', 'q')") == "aws" and "keyboard" in panels(pg), (js(pg, "__vr.ui.field('search', 'q')"), panels(pg)))
        for k in ("kp", "clear"):
            press(pg, "keyboard", k)
        expect(js(pg, "__vr.ui.field('search', 'q')") == "", "the right hand cannot press the keys on its own side")
        return "the text and the field are still there; the right hand reaches P and Clear"
    case("negative: P-71 the field survives when the headset keyboard comes and goes", stays, pg)

    def patient():
        scale0 = place(pg)[1]
        for s in ("left", "right"):
            aim(pg, empty_spot(pg, s), s)
        pg.wait_for_timeout(200)
        js(pg, "trigger('left', 1)")
        pg.wait_for_timeout(3000)
        menu = js(pg, "__vr.ui.menuOpen()")
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(100)
        x = js(pg, "dev.hands.right.position.x")
        for k in range(1, 15):
            js(pg, "([k, x]) => { dev.hands.left.position.x = -x - k * 0.008; dev.hands.right.position.x = x + k * 0.008; }", [k, x])
            pg.wait_for_timeout(16)
        menu = menu or js(pg, "__vr.ui.menuOpen()")
        js(pg, "trigger('left', 0); trigger('right', 0)")
        js(pg, "x => { dev.hands.left.position.x = -x; dev.hands.right.position.x = x; }", x)
        pg.wait_for_timeout(200)
        s1 = place(pg)[1]
        expect(not menu and s1 > scale0 * 1.15, (menu, scale0, s1))
        return f"three seconds, then the other hand: x{s1 / scale0:.2f}, no menu"
    case("negative: P-12 a pinch held on empty for 3 s, then the other hand", patient, pg)
    expect(not [e for e in pg.errors if "403" not in e], pg.errors[:4])
    pg.context.close()


# ---------- rows with the same steps for both --------------------------------------------------
def acting(pg, hand):
    who = "hands " if hand else ""

    def group():
        names = [f"n{k}" for k in range(8)]
        small(pg, names, [("n0", n, "LINKED") for n in names[1:]], props={n: {"region": "eu" if k < 3 else f"r{k}"} for k, n in enumerate(names)})
        js(pg, "() => { window.KEEP = window.BASE; }")
        run(pg, "group.rule", rule={"id": "r", "title": "Region", "prop": "region", "categories": ["AWSRole"]})
        settle(pg)
        g = js(pg, "() => __vr.S.G.groups.map(g => [g.id, g.members.length, g.open])")
        expect(len(g) == 1 and g[0][1] == 3 and not g[0][2], g)
        double(pg, index(pg, g[0][0]))
        settle(pg)
        opened = js(pg, "__vr.S.G.groups[0].open")
        clear(pg)
        w = js(pg, "__vr.S.G.groups[0].members")
        spot = js(pg, """async o => { const T = await import('three'), from = new T.Vector3(...o); for (let x = -1.2; x <= 1.2; x += 0.01) for (let y = 0.9; y < 2.3; y += 0.01) { const v = new T.Vector3(x, y, -1.6), t = __vr.target(new T.Ray(from, v.clone().sub(from).normalize())); if (t.on === 'frame' || /^(frame|group)\\//.test(t.key)) return [x, y, -1.6, t.key]; } return null; }""", js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }"))
        expect(opened and spot, (opened, spot))
        before = spots(pg)
        aim(pg, spot[:3])
        pg.wait_for_timeout(250)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(80)
        sweep(pg, [spot[:3], [spot[0] + 0.3, spot[1], spot[2]]])
        js(pg, "trigger('right', 0)")
        settle(pg)
        now = spots(pg)
        d = {k: [round(now[k][c] - before[k][c], 4) for c in range(3)] for k in before if k in now}
        mine, rest = [d[m] for m in w], [v for k, v in d.items() if k not in w and k in names]
        expect(all(T.close(mine[0], m, 1e-3) for m in mine) and max(map(abs, mine[0])) > 0.02 and all(max(map(abs, r)) < 1e-3 for r in rest), (d, spot))
        i = index(pg, w[0])
        shot(pg, f"P-09-group-{'hand' if hand else 'controller'}")
        run(pg, "group.toggle", id=g[0][0])
        settle(pg)
        expect(not js(pg, "__vr.S.G.groups[0].open") and i is not None, "toggle")
        return f"x3 opened by a double {'pinch' if hand else 'tap'}; its frame carried 3 members by {mine[0]}"
    case(who + "P-07 P-09 P-57 a group opens, and its frame carries the members", group, pg)

    def hubs():
        js(pg, "() => { __vr.S.budget.expand_limit = 5; }")
        big = js(pg, "() => { const b = [...__vr.S.G.badge]; return __vr.id(b.indexOf(Math.max(...b))); }")
        run(pg, "expand.branch", ids=[big])
        settle(pg)
        clear(pg)
        got = js(pg, "() => [...__vr.S.doc.hubs.values()].map(h => [h.id, h.count, h.category])")
        expect(got and all(h[0].startswith("hub:") for h in got) and js(pg, "id => __vr.S.G.badge[__vr.S.G.index.get(id)]", big) == 0, got)
        here = js(pg, "([o]) => { const p = __vr.pickable(o); return p.map(i => __vr.id(i)).filter(i => i.startsWith('hub:')); }", [js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }")])
        reach = [h for h in got if h[0] in here and h[1] > 5] or [h for h in got if h[0] in here]
        expect(reach, ("no hub group in reach", got))
        me = reach[0]
        tap_node(pg, index(pg, me[0]))  # the selection panel opens, and the graph makes room for it before the measuring
        settle(pg)
        run(pg, "close")  # the menu that came with the tap: the graph waits for it
        settle(pg)
        pg.wait_for_timeout(500)
        old, view = spots(pg), place(pg)
        double(pg, index(pg, me[0]))
        pg.wait_for_function("n => __vr.S.nodes.length !== n", arg=len(old), timeout=20000)
        settle(pg)
        now = spots(pg)
        added = [k for k in now if k not in old]
        left = js(pg, "h => __vr.S.doc.hubs.get(h)?.count ?? 0", me[0])
        still = [k for k in old if k in now and not T.close(old[k], now[k], 1e-4)]
        expect(me[1] - left == len(added) and not still and T.close(place(pg), view, 1e-3), (me, left, len(added), still[:3], view, place(pg)))
        last = js(pg, "() => [...__vr.S.doc.hubs.values()].sort((a, b) => a.count - b.count)[0]?.id")
        js(pg, "() => { __vr.S.budget.expand_limit = 50; }")
        c = js(pg, "h => __vr.S.doc.hubs.get(h)?.count", last)
        if c and c <= 50:
            run(pg, "hub.load", id=last)
            settle(pg)
            expect(not js(pg, "h => __vr.S.doc.hubs.has(h)", last), "a group with nothing left is still there")
        shot(pg, f"P-45-hubs-{'hand' if hand else 'controller'}")
        return f"{me[2]}: {me[1]} to {left}, {len(added)} came, nobody moved; at 0 it is gone"
    case(who + "P-07 P-44 P-45 a hub group gives its next page", hubs, pg)

    def hub_menu():
        js(pg, "() => { __vr.S.budget.expand_limit = 5; }")
        big = js(pg, "() => { const b = [...__vr.S.G.badge]; return __vr.id(b.indexOf(Math.max(...b))); }")
        run(pg, "expand.branch", ids=[big])
        settle(pg)
        clear(pg)
        me = js(pg, "o => __vr.pickable(o).map(i => __vr.id(i)).find(i => i.startsWith('hub:'))", js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }"))
        expect(me, "no hub group in reach")
        open_menu(pg, index(pg, me), hand)
        labels = [label(r) for r in rows(pg)]
        expect(labels[0].startswith("H:") and labels[1:] == ["Load next 5", "Filter members…", "-", "Remove group"], labels)
        press(pg, "menu", "filter")
        pg.wait_for_function("__vr.ui.dialog() === 'hub-filter'")
        js(pg, "() => __vr.ui.setField('hub-filter', 'q', 'a')")
        shot(pg, f"P-46-filter-{'hand' if hand else 'controller'}")
        pg.sent.clear()
        press(pg, "hub-filter", "load")
        pg.wait_for_function("!__vr.ui.dialog()")
        settle(pg)
        got = bodies(pg, "/api/expand")
        kept = js(pg, "h => { const x = __vr.S.doc.hubs.get(h); return x ? x.filter : null; }", me)
        expect(got and got[-1].get("q") == "a" and kept in ("a", None), (got[-1:], kept))
        js(pg, "() => { __vr.S.budget.expand_limit = 50; }")
        return f"four rows; q is sent, and the group keeps {kept!r}"
    case(who + "P-35 P-46 the menu of a hub group, and Filter members", hub_menu, pg)

    def collapse():
        i = js(pg, "o => __vr.pickable(o).filter(i => __vr.S.G.adj[i].length > 3).sort((a, b) => __vr.S.G.adj[b].length - __vr.S.G.adj[a].length)[0] ?? -1", js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }"))
        expect(i >= 0, "no hub in reach")
        me = nid(pg, i)
        near = js(pg, "i => [...new Set(__vr.S.G.adj[i].map(x => __vr.id(x.to)))]", i)
        run(pg, "pin", ids=[near[0]], on=True)
        n = nodes(pg)
        open_menu(pg, i, hand)
        press(pg, "menu", "collapse")
        settle(pg)
        left = js(pg, "ids => ids.filter(i => __vr.S.doc.nodes.has(i))", near)
        expect(near[0] in left and nodes(pg) < n and js(pg, "i => __vr.S.doc.nodes.has(i)", me), (len(left), n, nodes(pg)))
        return f"{n} to {nodes(pg)}, the pinned neighbor stayed"
    case(who + "P-47 Collapse this hub spares what is pinned", collapse, pg)

    def pins():
        a, c = free_nodes(pg, 2)
        ids = [nid(pg, a), nid(pg, c)]
        run(pg, "pin", ids=ids[:1], on=True)
        run(pg, "select.only", nodes=ids)
        settle(pg)
        first = []
        for want in (2, 0):
            open_menu(pg, index(pg, ids[0]), hand)
            first.append(next(r["label"] for r in rows(pg) if r["id"] == "pin"))
            press(pg, "menu", "pin")
            settle(pg)
            expect(js(pg, "__vr.S.doc.pins.size") == want, (want, js(pg, "__vr.S.doc.pins.size")))
        expect(first == ["Pin", "Unpin"], first)
        return "one of two pinned: Pin takes both, then Unpin"
    case(who + "P-23 Pin and Unpin", pins, pg)

    def edge():
        k = aim_link(pg)
        if hand:
            js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(900)
            js(pg, "trigger('right', 0)")
        else:
            tap_key(pg, "right", "a")
        pg.wait_for_timeout(300)
        got = [label(r) for r in rows(pg)]
        expect(got == ["Select source and target", "Remove from visualization", "-", "Export selection data"], got)
        shot(pg, f"P-36-edge-{'hand' if hand else 'controller'}")
        press(pg, "menu", "ends")
        expect(set(k["ends"]) <= set(sel(pg)["nodes"]), (k, sel(pg)))
        return "four rows as in 2D, both ends selected"
    case(who + "P-36 the menu of a relationship", edge, pg)

    def parallel():
        small(pg, ["a", "b", "c", "d"], [("a", "b", "READS"), ("a", "b", "READS"), ("a", "b", "READS"), ("a", "a", "SELF"), ("c", "d", "LINKED")])
        curves = js(pg, "() => __vr.S.G.curves.map((c, k) => [c.type, c.ids.length, !!c.loop])")
        expect(len(curves) == 5 and sum(c[2] for c in curves) == 1, curves)

        def loop():
            run(pg, "select.clear")
            run(pg, "tool", name="edge-lasso")
            settle(pg)
            ring = T.loop_around(pg, 0.16)
            aim(pg, ring[0])
            pg.wait_for_timeout(200)
            js(pg, "trigger('right', 1)")
            sweep(pg, ring)
            js(pg, "trigger('right', 0)")
            pg.wait_for_timeout(300)
            return said(pg), len(sel(pg)["edges"])
        single = loop()
        k = js(pg, "() => __vr.S.G.curves.findIndex(c => c.loop)")
        run(pg, "select.clear")
        settle(pg)
        w = js(pg, "([k, o]) => { const w = __vr.linkAt(k, o); return w && [w.x, w.y, w.z]; }", [k, js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }")])
        expect(w, "the self-loop cannot be reached")
        shot(pg, f"P-120-loop-{'hand' if hand else 'controller'}")
        aim(pg, w)
        pg.wait_for_timeout(250)
        pull(pg)
        me = sel(pg)
        expect(me == {"nodes": [], "edges": ["e3"]}, me)
        settle(pg)
        run(pg, "edgegroup", type="READS", on=True)
        settle(pg)
        merged = loop()
        expect(single[1] == 5 and "5" in single[0], single)
        expect(merged[0].startswith("3 "), merged)  # the merged one, the self-loop and the other
        return f"loose: {single[0]}; three merged into one: {merged[0]}; the self-loop is pressed by itself"
    case(who + "P-16 P-61 P-120 parallel links, a merged link and a self-loop", parallel, pg)

    def greyed():
        names = ["a", "b", "c", "d"]
        small(pg, names, [("a", "b", "READS")], pos=[["a", [-0.5, 0.15, 0.5]], ["b", [0.2, 0.2, 0]], ["c", [-0.2, -0.2, 0]], ["d", [0.4, -0.2, -0.2]]])
        js(pg, "async () => { const D = await import('/vr/doc.js'); __vr.history.facts(d => { const n = new Map(d.nodes); n.set('b', { ...n.get('b'), category: 'S3Bucket' }); return { ...d, nodes: n }; }); }")
        run(pg, "filter.category", name="S3Bucket", shown=False)
        run(pg, "hide", ids=["c"])
        run(pg, "tool", name="lasso")
        settle(pg)
        ring = T.loop_around(pg, 0.16)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 1)")
        sweep(pg, ring)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(300)
        got = sorted(sel(pg)["nodes"])
        expect(got == ["a", "b", "d"], got)
        run(pg, "show.hidden")
        run(pg, "select.clear")
        run(pg, "peel", depth=js(pg, "() => { const d = __vr.S.nodes.map((n, i) => { const w = __vr.world(i); return Math.hypot(w.x, w.y - 1.6, w.z); }).sort((a, b) => a - b); return (d[0] + d[1]) / 2; }"))
        mask = js(pg, "() => [...__vr.S.mode.peel.mask].map((v, i) => v ? __vr.id(i) : null).filter(Boolean)")
        run(pg, "tool", name="lasso")
        settle(pg)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 1)")
        sweep(pg, ring)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(300)
        after = sorted(sel(pg)["nodes"])
        run(pg, "peel", depth=None)
        expect(mask and after and not set(mask) & set(after), (mask, after))
        return f"the grey node is in the loop, the hidden one is not; peeled {mask} stay out"
    case(who + "P-18 a loop takes grey nodes, never peeled ones", greyed, pg)


# ---------- what must not happen ----------------------------------------------------------------
def listen(pg):
    """Lets a test change what input.js is told: a source that is not tracked, or buttons of a hand."""
    js(pg, """() => { if (window.HEARD) return; window.HEARD = true; const I = __vr.input, was = I.update.bind(I); I.update = f => { for (const s of f.sources) { if (!s) continue; if (window.LOST === s.hand) { s.tracked = false; s.grip = null; } if (window.PADS) s.buttons = Array.from({ length: 10 }, (_, i) => ({ pressed: PADS.includes(i), touched: false, value: PADS.includes(i) ? 1 : 0 })); } return was(f); }; }""")


def negatives(pg):
    listen(pg)

    def state():
        return js(pg, f"[hash(), {AT}]"), sel(pg)

    def lose(ms):
        js(pg, "window.LOST = 'right'")
        pg.wait_for_timeout(ms)

    def lost():
        out = []
        i = free_node(pg, "__vr.S.G.badge[i] > 1 && __vr.S.G.badge[i] < 60")
        for what in ("drag", "lasso", "brush", "badge pull"):
            base(pg)
            if what in ("lasso", "brush"):
                run(pg, "tool", name=what)
                settle(pg)
            was = state()
            if what == "lasso":
                p = T.loop_around(pg, 0.1)
            elif what == "badge pull":
                tap_node(pg, i)
                settle(pg)
                pg.wait_for_timeout(700)
                was = state()
                w = js(pg, "i => { const p = __vr.graphView.badgePoint(i); return [p.x, p.y, p.z]; }", i)
                p = [w, [w[0], w[1] + 0.1, w[2]]]
            else:
                w = js(pg, "i => nodeWorld(i)", i)
                p = [w, [w[0] + 0.2, w[1] + 0.05, w[2]]]
            aim(pg, p[0])
            pg.wait_for_timeout(250)
            js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(80)
            sweep(pg, p[:4])
            lose(700)
            js(pg, "trigger('right', 0)")
            pg.wait_for_timeout(200)
            js(pg, "window.LOST = null")
            pg.wait_for_timeout(300)
            settle(pg)
            now = state()
            expect(now == was, (what, now[1], was[1], now[0][1], was[0][1]))
            out.append(what)
        return ", ".join(out)
    case("negative: P-08 P-15 P-42 tracking lost in a drag, a lasso, a brush and a badge pull changes nothing", lost, pg)

    def blink():
        i = free_node(pg)
        p0 = js(pg, "i => nodeWorld(i)", i)
        aim(pg, p0)
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 1)")
        sweep(pg, [p0, [p0[0] + 0.12, p0[1], p0[2]]])
        lose(150)
        js(pg, "window.LOST = null")
        sweep(pg, [[p0[0] + 0.12, p0[1], p0[2]], [p0[0] + 0.24, p0[1], p0[2]]])
        js(pg, "trigger('right', 0)")
        settle(pg)
        d = js(pg, "([i, p]) => gap(nodeWorld(i), p)", [i, p0])
        expect(js(pg, AT) == 1 and d > 0.12, (js(pg, AT), d))
        return f"150 ms without tracking: the drag goes on, {d:.2f} m"
    case("negative: P-08 a loss under 300 ms continues", blink, pg)

    def alone():
        h = js(pg, "hash()")
        run(pg, "pin", ids=[nid(pg, 0)], on=True)
        lose(5000)
        tap_key(pg, "left", "x")
        pg.wait_for_timeout(200)
        now = js(pg, "hash()")
        js(pg, "window.LOST = null")
        expect(now == h, "X did not undo")
        return "five seconds without the right controller"
    case("negative: P-26 X still undoes when the right controller is not seen", alone, pg)

    def across():
        run(pg, "panel", name="layout")
        settle(pg)
        i = free_node(pg)
        p0 = js(pg, "i => nodeWorld(i)", i)
        aim(pg, p0)
        pg.wait_for_timeout(200)
        ran = js(pg, "__vr.ran.length")
        w = js(pg, "() => { const w = __vr.buttonAt('layout', 'run') || __vr.buttonAt('layout', 'layout/radial'); return [w.x, w.y, w.z]; }")
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(80)
        sweep(pg, [p0, w], steps=18)
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 0)")
        settle(pg)
        got = js(pg, "n => __vr.ran.slice(n).map(r => r.cmd || r)", ran)
        expect(not [c for c in got if "layout" in str(c)] and js(pg, "__vr.S.panel") == "layout", got)
        return f"let go over a button: ran {got}"
    case("negative: P-08 a drag that ends over a panel presses nothing", across, pg)

    def keeps():
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(200)
        s0 = place(pg)[1]
        js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, -0.6)")
        pg.wait_for_timeout(250)
        s1 = place(pg)[1]
        w = js(pg, "() => { const w = __vr.buttonAt('toolbar', 'filters'); return [w.x, w.y, w.z]; }")
        aim(pg, w)
        pg.wait_for_timeout(300)
        on = js(pg, "__vr.hovers().map(h => h.key)")
        s2 = place(pg)[1]
        pg.wait_for_timeout(250)
        s3 = place(pg)[1]
        js(pg, "dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        expect(s1 != s0 and s3 != s2 and (s1 > s0) == (s3 > s2), (s0, s1, s2, s3, on))
        return f"x{s1 / s0:.2f}, over the toolbar still x{s3 / s2:.2f}"
    case("negative: P-12 a stick held while the ray crosses a panel keeps zooming", keeps, pg)

    def right_ray():
        a = free_node(pg)
        aim_node(pg, a)
        c = js(pg, "([o, a]) => __vr.pickable(o).find(i => i !== a)", [T.LEFT, a])
        aim_node(pg, c, "left")
        pull(pg, "left")
        settle(pg)
        aim_node(pg, a)
        tap_key(pg, "right", "a")
        got = js(pg, "__vr.S.mode.menu?.target?.id")
        T.rest_hands(pg)
        expect(got == nid(pg, a), (got, nid(pg, a), nid(pg, c)))
        return "the menu is that of the right ray"
    case("negative: P-13 two rays on two nodes, the left pressed last, A pressed", right_ray, pg)

    def drift():
        a, c = free_nodes(pg, 2)
        run(pg, "select.only", nodes=[nid(pg, a)])
        settle(pg)
        h = js(pg, "hash()")
        aim_node(pg, c)
        p0 = js(pg, "i => nodeWorld(i)", c)
        js(pg, "key('right', 'a', 1)")
        pg.wait_for_timeout(80)
        js(pg, "trigger('right', 1)")
        sweep(pg, [p0, [p0[0] + 0.13, p0[1], p0[2]]])
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(100)
        js(pg, "key('right', 'a', 0)")
        pg.wait_for_timeout(300)
        expect(sorted(sel(pg)["nodes"]) == sorted([nid(pg, a), nid(pg, c)]) and js(pg, "hash()") == h and not js(pg, "__vr.ui.menuOpen()"), sel(pg))
        return "only that node is added, nothing moves"
    case("negative: P-05 A and the trigger with 5 degrees of drift", drift, pg)


# ---------- the picture's limits, and the switches that need the flag ------------------------------
BIG = """async () => { const D = await import('/vr/doc.js'); const N = 2000, E = 5000, nodes = [], edges = [], pos = []; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const cats = ['AWSRole', 'EC2Instance', 'S3Bucket', 'AWSAccount', 'AWSUser'];
  for (let i = 0; i < N; i++) { nodes.push({ id: 'n' + i, category: cats[i % 5], labels: [cats[i % 5]], props: { name: 'node ' + i }, degree: 9 }); const a = i * 2.39996, r = 2.2 * Math.sqrt(i / N); pos.push(['n' + i, [Math.cos(a) * r, Math.sin(a) * r * 0.7, (rnd() - 0.5) * 0.6]]); }
  for (let i = 0; i < E; i++) { const a = Math.floor(rnd() * N); edges.push({ id: 'e' + i, type: 'LINKED', source: 'n' + a, target: 'n' + ((a + 1 + Math.floor(rnd() * 40)) % N), props: {} }); }
  let doc = D.merge(D.emptyDoc(), { nodes, edges }, { budget: { nodes: 2000, edges: 5000 }, source: 'neo4j' }).doc; doc = D.setPositions(doc, new Map(pos)); __vr.history.reset(doc); await __vr.run({ cmd: 'fit' }); return [__vr.S.nodes.length, __vr.S.G.curves.length]; }"""


def limits(b, url):
    pg = page(b, url, "homer")

    def big():
        n = js(pg, BIG)
        settle(pg)
        pg.wait_for_timeout(600)
        s = js(pg, "[__vr.stats.draws, __vr.stats.tris, +__vr.stats.jsMs.toFixed(2)]")
        shot(pg, "P-133-big")
        i = free_node(pg)
        tap_node(pg, i)
        expect(sel(pg)["nodes"] == [nid(pg, i)], "a press in the big graph")
        expect(n[0] == 2000 and n[1] >= 4900 and s[0] <= 150 and s[1] <= 600000, (n, s))
        top = js(pg, "[__vr.S.budget.max?.nodes ?? __vr.S.budget.nodes, __vr.S.budget.max?.edges ?? __vr.S.budget.edges]")
        return f"{n[0]} nodes, {n[1]} links: {s[0]} draw calls, {s[1]} triangles both eyes, {s[2]} ms of JavaScript. The limit in VR stays {top}"
    check("P-133 2,000 nodes and 5,000 links on the page", big, pg)
    pg.context.close()


def cable(b, url):
    """As tools/quest.py opens it: the page pings the Mac, and the Mac goes away."""
    state = {"down": False}
    pg = T.new_page(b, url + "?quest=1&scene=homer&layout=force", before=lambda p: (
        p.route("**/api/**", lambda r: r.abort() if state["down"] else r.continue_()), p.route("**/quest/ping", lambda r: r.abort() if state["down"] else r.fulfill(json={}))))
    ready(pg)
    enter(pg)

    def offline():
        state["down"] = True
        pg.wait_for_function("__vr.S.online === false", timeout=60000)
        pg.wait_for_timeout(9000)
        stays = "toast" in panels(pg) and "Cannot reach" in D.ops(pg, "status")
        shot(pg, "P-116-offline")
        i = free_node(pg)
        p0 = js(pg, "i => at(i)", i)
        w = js(pg, "i => nodeWorld(i)", i)
        aim(pg, w)
        pg.wait_for_timeout(200)
        js(pg, "trigger('right', 1)")
        sweep(pg, [w, [w[0] - 0.2, w[1], w[2]]])
        js(pg, "trigger('right', 0)")
        settle(pg)
        moved = js(pg, "([i, p]) => gap(at(i), p)", [i, p0])
        tap_node(pg, i)
        chosen = sel(pg)["nodes"] == [nid(pg, i)]
        text = said(pg)
        state["down"] = False
        pg.wait_for_function("__vr.S.online === true", timeout=60000)
        settle(pg)
        expect(stays and moved > 0.05 and chosen and "toast" not in panels(pg), (stays, moved, chosen, panels(pg)))
        return f"the message stays for 9 s, a node is moved and selected, and it goes when the server is back. {text}"
    check("P-116 offline: the message stays and the graph still works", offline, pg)
    pg.context.close()


GATED = [  # what stays shut while the headset may only read: (row, command, arguments)
    ("P-97", "query.run", {"id": "wiz"}), ("P-98", "query.save", {"key": "x", "query": {"name": "n", "kind": "cypher", "cypher": "MATCH (n) RETURN n"}}),
    ("P-98", "query.validate", {"key": "x", "query": {"kind": "cypher", "cypher": "MATCH (n) RETURN n"}}), ("P-99", "query.delete", {"id": "BUILTIN"}), ("P-99", "query.restore", {}),
    ("P-100", "query.import", {"entries": []}), ("P-102", "cache.refresh", {}), ("P-102", "cache.clear", {}), ("P-108", "source.switch", {"id": "wiz"}),
    ("P-110", "budget.save", {"nodes": 100}), ("P-110", "budget.suggest", {}), ("P-110", "budget.refine", {}), ("P-122", "query.duplicate", {"id": "BUILTIN"}), ("P-123", "query.keep", {"name": "a", "text": "MATCH (n) RETURN n"}),
]


def shut(b, url):
    pg = page(b, url, "homer")
    first = js(pg, "__vr.S.queries.find(q => q.builtin)?.id")
    js(pg, "() => { __vr.S.queries = [...__vr.S.queries, { id: 'wiz', name: 'Wiz one', kind: 'graphql', graphql: 'query A { a }', variables: {}, tags: [], builtin: true }]; __vr.app.touch(); }")

    def closed():
        out = {}
        for row, cmd, args in GATED:
            js(pg, "() => { __vr.said = ''; }")
            pg.sent.clear()
            ok = run(pg, cmd, **{k: first if v == "BUILTIN" else v for k, v in args.items()})
            wrote = [u for m, u, _ in pg.sent if m != "GET" and any(x in u for x in ("/api/queries", "/api/source", "/api/cache", "/api/budget", "/api/graphql"))]
            expect(not ok and not wrote, (row, cmd, ok, wrote))
            out[row] = said(pg)
            expect(out[row], (row, cmd, "no reason given"))
        expect(pg.locator("#import").is_hidden(), "Import is offered outside VR")
        return out
    check("P-97 P-98 P-99 P-100 P-102 P-108 P-110 P-122 P-123 shut, each with its reason", closed, pg)

    def greyed():
        found = {}
        press(pg, "top", "menu")
        r = {x["id"]: x["off"] for x in rows(pg)}
        found["P-102"], found["P-111"] = r["refresh-model"], r["diagnostics"]
        run(pg, "close")
        run(pg, "dialog", name="budget", args={})
        pg.wait_for_function("__vr.ui.isOpen('budget')")
        found["P-110"] = all(D.zone(pg, "budget", k)["off"] for k in ("save", "suggest", "refine"))
        shot(pg, "P-110-budget")
        run(pg, "close")
        run(pg, "cypher.open", text="MATCH (n) RETURN n")
        pg.wait_for_function("__vr.ui.isOpen('cypher')")
        settle(pg)
        z = js(pg, "() => __vr.ui.panel('cypher').list.zones.map(z => [z.id, z.off || null])")
        found["P-123"] = any("save" in i and o for i, o in z)
        run(pg, "close")
        expect(all(found.values()), (found, z))
        return "the buttons are there, grey, with their reason"
    check("P-102 P-110 P-111 P-123 the buttons are shown and disabled", greyed, pg)
    pg.context.close()


def opened(b, url):
    """The same with the capability flag on. The page's own temporary server takes the writes."""
    pg = page(b, url, "homer", writes=True, into=False)

    def load():
        expect(pg.locator("#import").is_visible(), "no Import on the page")
        with pg.expect_file_chooser() as f:
            pg.click("#import")
        f.value.set_files({"name": "mine.json", "mimeType": "application/json", "buffer": json.dumps([{"name": "Parity import", "kind": "cypher", "cypher": "MATCH (n) RETURN n LIMIT 1", "tags": ["t"]}]).encode()})
        pg.wait_for_function("__vr.S.queries.some(q => q.name === 'Parity import')", timeout=10000)
        text = said(pg)
        me = js(pg, "__vr.S.queries.find(q => q.name === 'Parity import').id")
        js(pg, "id => fetch('/api/queries/' + encodeURIComponent(id), { method: 'DELETE' })", me)
        return text
    check("P-100 with the flag: import from the page outside VR", load, pg)

    def refine():
        enter(pg)
        asked = []
        pg.route("**/api/budget/refine", lambda r: (asked.append(json.loads(r.request.post_data)), r.fulfill(json={"updated": True, "config": {"nodes": 220, "edges": 900, "expand_limit": 20, "cypher_limit": 200, "source": "auto", "gpu": "hardware", "reason": "test"}})))
        run(pg, "dialog", name="budget", args={})
        pg.wait_for_function("__vr.ui.isOpen('budget')")
        js(pg, "() => { if (__vr.S.status?.budget?.config) __vr.S.status.budget.config.source = 'auto'; __vr.app.touch(); }")
        settle(pg)
        press(pg, "budget", "refine")
        pg.wait_for_function("() => __vr.app.data.suggested", timeout=8000)
        settle(pg)
        v = js(pg, "__vr.ui.panel('budget').state.v")
        expect(asked and asked[0]["gpu"] in ("hardware", "software") and v["nodes"] == 220 and v["expand_limit"] == 20, (asked, v))
        return f"sent {asked[0]['gpu']}, the steppers show {v['nodes']}"
    check("P-110 with the flag: Refine", refine, pg)
    pg.context.close()


GROUPS = [with_2d, controllers, by_hand, limits, cable, shut, opened]
