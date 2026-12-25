"""What a newcomer meets first on the headset page: the opening graph, the eight steps, the first presses, and a route in view.

    .venv/bin/python tests/run_vr_start_tests.py [group ...]        groups: opening, lessons, lessons_hand, presses, trigger, trigger_hand, routes, room

Emulated Quest 2 (IWER) in headless Chromium, on a server of its own and the fixture snapshot. See run_vr2_tests.py.
"""
import math
import sys

import run_vr2_tests as T
from run_vr2_tests import (LEFT, RIGHT, aim, aim_node, check, empty_spot, enter, expect, free_node, free_nodes, new_page, nid, nodes, press, pull, ready,
                           rest_hands, run, sel, settle, sweep, tap_key, tap_node)


def js(pg, code, arg=None):
    return pg.evaluate(code, arg) if arg is not None else pg.evaluate(code)


def shot(pg, name):
    pg.wait_for_timeout(350)
    pg.screenshot(path=str(T.SHOTS / f"start-{name}.png"))


def shown(pg, name):
    return js(pg, "n => !!__vr.ui.panel(n)?.visible", name)


def into(pg):
    """Into the headset as she does it: one press on Step inside, and nothing after it."""
    pg.mouse.click(300, 300)
    pg.wait_for_function("__vr.presenting", timeout=20000)
    rest_hands(pg)
    settle(pg)


def opening(b, url):
    ctx = {}

    def first():
        pg = ctx["pg"] = new_page(b, url)
        ready(pg)
        n = nodes(pg)
        expect(n >= 100, n)
        out = js(pg, "() => { const c = document.querySelector('canvas').getBoundingClientRect(); return [c.width, c.height, innerWidth, innerHeight]; }")
        expect(out[0] == out[2] and out[1] == out[3], out)
        shot(pg, "flat")
        into(pg)
        expect(nodes(pg) == n and not shown(pg, "landing"), (nodes(pg), "the card for an empty canvas is there"))
        shot(pg, "headset")
        return f"{n} nodes on the page and in the headset, one press"
    check("opening: a graph is there before and after Step inside", first)
    pg = ctx.get("pg")
    if not pg:
        return

    def lesson_on_it():
        expect(shown(pg, "coach"), "no lesson at the first start")
        box = js(pg, "() => { const p = __vr.ui.panel('coach'), w = p.where; return [w.az - p.pw / 72 * w.fit, w.az + p.pw / 72 * w.fit, w.el - p.ph / 72 * w.fit, w.el + p.ph / 72 * w.fit]; }")
        expect(box[0] > -41 and box[1] < 41 and box[2] > -20 and box[3] < 22, ("the card runs out of view", box))
        under = js(pg, "() => { let k = 0; for (let i = 0; i < __vr.S.nodes.length; i++) { const w = __vr.world(i), az = Math.atan2(w.x, -w.z) * 57.3, el = Math.atan2(w.y - 1.6, Math.hypot(w.x, w.z)) * 57.3, p = __vr.ui.panel('coach'), q = p.where; if (Math.abs(az - q.az) < p.pw / 72 && Math.abs(el - q.el) < p.ph / 72) k++; } return k; }")
        expect(under <= nodes(pg) * 0.05, f"{under} nodes behind the lesson")
        wide = js(pg, "() => { let a = 99, b = -99; for (let i = 0; i < __vr.S.nodes.length; i++) { const w = __vr.world(i), az = Math.atan2(w.x, -w.z) * 57.3; a = Math.min(a, az); b = Math.max(b, az); } return b - a; }")
        expect(wide > 40, f"the graph has shrunk to {wide:.0f} degrees")
        return f"card {[round(x, 1) for x in box]}, {under} nodes behind it, graph {wide:.0f} degrees wide"
    check("opening: the lesson stands beside the graph, all of it in view", lesson_on_it, pg)

    def again():
        js(pg, "__vr.coach.run('stop')")
        js(pg, "__vr.store.flush?.()")
        pg.wait_for_timeout(1500)
        pg.reload()
        ready(pg)
        n = nodes(pg)
        expect(n >= 100, n)
        into(pg)
        expect(nodes(pg) == n, nodes(pg))
        return f"{n} nodes"
    check("opening: again after a reload", again, pg)

    def back():
        i = free_node(pg, "n.category !== 'AWSAccount'")
        gone = nid(pg, i)
        run(pg, "select.only", nodes=[gone])
        run(pg, "remove")
        settle(pg)
        n = nodes(pg)
        pg.wait_for_timeout(1500)
        pg.reload()
        ready(pg)
        expect(js(pg, "id => !__vr.S.doc.nodes.has(id)", gone) and nodes(pg) == n, (nodes(pg), n, "the last graph did not come back"))
        return f"the last graph, {n} nodes, without the one that was removed"
    check("opening: the last graph comes back as it was left", back, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()

    def slow():
        hold = {"down": True}

        def gate(pg):
            pg.route("**/api/status", lambda r: r.abort() if hold["down"] else r.continue_())
        pg = new_page(b, url, before=gate)
        pg.wait_for_function("window.__vr && __vr.S.down", timeout=30000)
        words = js(pg, "() => document.body.innerText + ' ' + __vr.S.down")
        expect("Neo4j is not answering" in words or "Reconnecting" in words, words[:300])
        shot(pg, "waiting")
        expect(nodes(pg) == 0, nodes(pg))
        hold["down"] = False
        ready(pg)
        expect(nodes(pg) >= 100, nodes(pg))
        into(pg)
        expect(nodes(pg) >= 100, nodes(pg))
        pg.context.close()
        return "says why it waits, then loads by itself"
    check("opening: a server that comes late", slow)

    def empty():
        pg = new_page(b, url + "?scene=none")
        ready(pg)
        enter(pg)
        expect(nodes(pg) == 0 and shown(pg, "landing"), "no card on an empty canvas")
        T.press(pg, "landing", "scene/homer")
        settle(pg)
        expect(nodes(pg) == 50 and not shown(pg, "landing"), nodes(pg))
        run(pg, "view.new")
        settle(pg)
        expect(nodes(pg) == 0 and shown(pg, "landing"), "New leaves no card")
        expect(not pg.errors, pg.errors)
        pg.context.close()
        return "the card only then, a starter scene from it"
    check("opening: ?scene=none and New give the empty canvas", empty)


# ---------- the eight steps ---------------------------------------------------------------------
def teach(b, url, hand=False):
    pg = new_page(b, url)
    ready(pg)
    if hand:
        js(pg, "dev.primaryInputMode = 'hand'")
    into(pg)
    tag = " by hand" if hand else ""
    done = []

    def step():
        return js(pg, "() => { const p = __vr.ui.panel('coach'); return p?.visible ? p.list.ops.filter(o => o[0] === 't').map(o => o[3]).join(' ') : ''; }")

    def ring():
        """What the lesson asks for, done with the emulated hands. Nothing else is called."""
        expect("Select a node" in step(), step())
        tap_node(pg, free_node(pg))
        pg.wait_for_timeout(400)
        expect("Turn the graph" in step(), step())
        done.append("select")
        settle(pg)
        p = empty_spot(pg)
        aim(pg, p)
        pg.wait_for_timeout(1200)
        yaw = js(pg, "__vr.view.yaw")
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(80)
        o = js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }")
        for k in range(16):
            js(pg, "([x, y, z]) => input('right').position.set(x, y, z)", [o[0] - 0.012 * k, o[1], o[2]])
            aim(pg, [p[0] - 0.09 * k, p[1], p[2]])
            pg.wait_for_timeout(16)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(400)
        js(pg, "([x, y, z]) => input('right').position.set(x, y, z)", o)
        expect(abs(js(pg, "__vr.view.yaw") - yaw) > 0.05 and "Load its neighbors" in step(), step())
        done.append("turn")
        settle(pg)
        n = nodes(pg)
        i = free_node(pg, "__vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] < 30")
        aim_node(pg, i)
        pull(pg, hold=90)
        pull(pg, hold=90)
        settle(pg)
        expect(nodes(pg) > n and "Choose what to load" in step(), (nodes(pg), n, step()))
        done.append("expand")
        n = nodes(pg)
        w = js(pg, """async () => { const T = await import('three'), o = input('right').position, v = new T.Vector3(), ok = new Set(__vr.pickable([o.x, o.y, o.z]));
          for (let i = 0; i < __vr.S.nodes.length; i++) { if (!(__vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] < 40)) continue; v.copy(__vr.graphView.badgePoint(i));
            if (ok.has(i)) return [i, v.x, v.y, v.z]; } return null; }""")
        expect(w, "no number can be reached")
        aim_node(pg, w[0])
        aim(pg, w[1:])
        pg.wait_for_timeout(400)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(700)
        o = js(pg, "() => { const p = input('right').position; return [p.x, p.y, p.z]; }")
        for k in range(1, 14):  # pulled up and to the side, until one category is lit
            aim(pg, [w[1] + 0.018 * k, w[2] + 0.018 * k, w[3]])
            pg.wait_for_timeout(40)
        pg.wait_for_timeout(500)
        shot(pg, "lesson-pull" + ("-hand" if hand else ""))
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(500)
        settle(pg)
        expect("Open a menu" in step(), step())
        done.append("badge")
        i = free_node(pg)
        aim_node(pg, i)
        if hand:
            js(pg, "trigger('right', 1)")
            pg.wait_for_timeout(1100)
            js(pg, "trigger('right', 0)")
        else:
            tap_key(pg, "right", "a")
        pg.wait_for_timeout(400)
        expect(js(pg, "!!__vr.ui.menuOpen()"), "no menu")
        done.append("menu")
        run(pg, "close")
        settle(pg)
        pg.wait_for_timeout(300)
        expect("Select a second node" in step(), step())
        a, c = free_nodes(pg, 2, "!__vr.S.sel?.nodes?.has?.(n.id)")
        tap_node(pg, a)
        settle(pg)
        pg.wait_for_timeout(300)
        c = next(x for x in free_nodes(pg, 3) if x != a)
        if hand:
            e = empty_spot(pg, "left")
            aim(pg, e, "left")
            js(pg, "trigger('left', 1)")
            pg.wait_for_timeout(500)
            tap_node(pg, c)
            js(pg, "trigger('left', 0)")
        else:
            aim_node(pg, c)
            js(pg, "key('right', 'a', 1)")
            pg.wait_for_timeout(120)
            pull(pg)
            js(pg, "key('right', 'a', 0)")
        pg.wait_for_timeout(500)
        expect(len(sel(pg)["nodes"]) == 2 and "Draw a loop" in step(), (sel(pg), step()))
        done.append("add")
        if hand:
            press(pg, "strip", "lasso")
        pts = T.loop_around(pg)
        aim(pg, pts[0])
        pg.wait_for_timeout(250)
        if not hand:
            js(pg, "key('right', 'a', 1)")
            pg.wait_for_timeout(120)
        js(pg, "trigger('right', 1)")
        pg.wait_for_timeout(80)
        sweep(pg, pts, steps=14)
        js(pg, "trigger('right', 0)")
        pg.wait_for_timeout(100)
        if not hand:
            js(pg, "key('right', 'a', 0)")
        pg.wait_for_timeout(500)
        expect("Take it back" in step(), step())
        done.append("lasso")
        if hand:
            settle(pg)
            press(pg, "top", "undo")
        else:
            tap_key(pg, "left", "x")
        pg.wait_for_timeout(600)
        settle(pg)
        done.append("undo")
        expect(not shown(pg, "coach") and js(pg, "__vr.prefs?.().coached ?? __vr.S.prefs.coached") is True, step())
        return f"{len(done)}/8: {', '.join(done)}"

    try:
        check("lessons: all eight steps can be done as they are written" + tag, ring, pg)
    finally:
        print("   ", done, js(pg, "__vr.said"))
    expect(not pg.errors, pg.errors)
    pg.context.close()


def lessons(b, url):
    teach(b, url)


def lessons_hand(b, url):
    teach(b, url, True)


# ---------- the first presses ---------------------------------------------------------------------
LINE = "() => { const v = __vr.graphView, set = v.setStroke; window.LINE = null; v.setStroke = (p, ...a) => { window.LINE = p && p.map(x => [...x]); return set(p, ...a); }; }"


def presses(b, url):
    pg = new_page(b, url + "?scene=aws")
    ready(pg)
    enter(pg)

    def second():
        a = free_node(pg)
        tap_node(pg, a)
        c = next(x for x in free_nodes(pg, 4) if x != a)
        at = js(pg, "i => nodeWorld(i)", c)
        aim(pg, at)
        out = []
        for wait in (0, 250, 700, 900):  # the ray stays on the node: nothing may slide away under it
            pg.wait_for_timeout(wait)
            out.append(math.dist(js(pg, "i => nodeWorld(i)", c), at))
        expect(max(out) < 0.002, f"the graph moved {max(out) * 100:.1f} cm under the ray")
        pull(pg)
        expect(sel(pg)["nodes"] == [nid(pg, c)], (sel(pg), nid(pg, c)))
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "it stands still for as long as the ray rests on a node"
    check("a second press after a selection hits what it was aimed at", second, pg)

    def menus():
        for k in range(3):
            i = free_nodes(pg, 3)[k]
            aim_node(pg, i)
            tap_key(pg, "right", "a")
            pg.wait_for_function("__vr.ui.menuOpen()")
            under = js(pg, "() => __vr.hovers().map(h => h.key)")
            expect(not any(u.startswith("panel/menu") for u in under), ("the menu opened under the ray", under))
            n = nodes(pg)
            pull(pg)
            expect(nodes(pg) == n, "a press right after ran a row")
            js(pg, "__vr.ui.closeMenu()")
            settle(pg)
        fits = {}
        i = nid(pg, free_node(pg))
        for kind in ("main", "background", "node"):
            r = js(pg, """async ([kind, id]) => { const M = await import('/vr/menus.js'), items = M.menu(kind, __vr.model().env, kind === 'node' ? { id } : undefined); __vr.ui.openMenu({ items, at: [0.2, 1.5, -1] }); await new Promise(r => setTimeout(r, 300));
              const p = __vr.ui.panel('menu'), z = p.list.zones; return [items.filter(x => x.type === 'item').length, z.filter(q => q.y >= 0 && q.y + q.h <= p.ph && q.x + q.w <= p.pw).map(q => q.id), !!p.window?.used, items.filter(x => x.type === 'item').map(x => x.id)]; }""", [kind, i])
            js(pg, "__vr.ui.closeMenu()")
            expect(not r[2] and set(r[3]) <= set(r[1]), (kind, "needs scrolling", set(r[3]) - set(r[1])))
            fits[kind] = r[0]
        return f"never under the ray; every row in view: {fits}"
    check("menus open beside the ray and need no scrolling", menus, pg)

    def fresh():
        run(pg, "select.only", nodes=[nid(pg, free_node(pg))])
        settle(pg)
        press(pg, "selection", "expand")
        pg.wait_for_function("() => { const p = __vr.ui.panel('menu'); return p?.visible && p.list.body?.zones.some(z => z.id === 'all') || p?.list.zones.some(z => z.id === 'all'); }", timeout=10000)
        expect(not js(pg, "!!__vr.ui.panel('menu1')?.visible"), "a menu in front of the menu")
        off = js(pg, "async () => { const M = await import('/vr/menus.js'); return M.expandItems(['x'], { total: 0, categories: {} }, __vr.model().env)[0]; }")
        expect(off["disabled"] and off["reason"] == "All neighbors are already displayed", off)
        js(pg, "__vr.ui.closeMenu()")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "the categories at once; nothing to load is said on the row"
    check("Expand on the selection panel opens its categories", fresh, pg)

    def ends():
        run(pg, "tool", name="add")
        for i in free_nodes(pg, 2):
            tap_node(pg, i)
        expect(len(sel(pg)["nodes"]) == 2, sel(pg))
        run(pg, "pin")
        settle(pg)
        expect(js(pg, "__vr.S.mode.tool") == "point", "Add is still on after Pin")
        run(pg, "undo")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "Pin ends it"
    check("the Add tool ends with what is done to the selection", ends, pg)

    def line():
        js(pg, LINE)
        a = nid(pg, free_node(pg))
        out = []
        for main, other, at in (("right", "left", LEFT), ("left", "right", RIGHT)):
            run(pg, "pref", key="mainHand", value=main)
            run(pg, "path.from", id=a)
            settle(pg)
            for side in (other, main):
                i = next(x for x in free_nodes(pg, 6, side=side) if nid(pg, x) != a)
                for k in range(6):  # that hand moves, the other rests
                    aim(pg, [c + (0.05 if j == 0 else 0) * (5 - k) for j, c in enumerate(js(pg, "i => nodeWorld(i)", i))], side)
                    pg.wait_for_timeout(40)
                pg.wait_for_timeout(300)
                end, node = js(pg, "() => window.LINE && window.LINE[1]"), js(pg, "i => nodeWorld(i)", i)
                expect(end and math.dist(end, node) < 0.12, (main, side, end, node))
                out.append(f"{side} while {main} is the main hand")
            run(pg, "path.end") if js(pg, "() => !!__vr.app.data.path") else None
            pg.wait_for_timeout(150)
            expect(js(pg, "window.LINE") is None, "the line stays")
        run(pg, "pref", key="mainHand", value="right")
        return "; ".join(out)
    check("the guide line leads to what the pointing hand points at", line, pg)

    def leaves():
        a = nid(pg, free_node(pg))
        ways = {
            "Close": lambda: press(pg, "path", "close"), "B": lambda: tap_key(pg, "right", "b"), "close": lambda: run(pg, "close"),
            "another graph": lambda: run(pg, "scene.open", id="homer"), "New": lambda: run(pg, "view.new"),
        }
        for name, go in ways.items():
            if name in ("another graph", "New"):
                run(pg, "scene.open", id="aws")
                settle(pg)
            run(pg, "path.from", id=a)
            pg.wait_for_timeout(300)
            expect(shown(pg, "path") and js(pg, "!!window.LINE"), (name, "no line to begin with"))
            go()
            pg.wait_for_timeout(700)
            settle(pg)
            left = js(pg, "() => [window.LINE, !!__vr.S.path, !!__vr.app.data.path, !!__vr.app.captured, !!__vr.ui.panel('path')?.visible]")
            expect(left == [None, False, False, False, False], (name, left))
        run(pg, "scene.open", id="aws")
        settle(pg)
        return ", ".join(ways)
    check("whatever ends the path takes its line, marks and picking along", leaves, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


# ---------- a route in view ---------------------------------------------------------------------
FIND = """async () => { const P = await import('/vr/path.js'), S = __vr.S, at = P.links(S.doc.raw.values(), () => true), ids = [...S.doc.nodes.keys()], out = {};
  for (let i = 0; i < ids.length; i += 3) for (let j = i + 1; j < ids.length; j += 5) { const r = P.findRoutes(at, id => S.doc.nodes.get(id)?.degree || 0, ids[i], ids[j], { avoidHubs: true }), n = r.routes[0]?.length - 1; if (n > 0 && !r.only && !out[n]) out[n] = [ids[i], ids[j]]; } return out; }"""
SEEN = """() => { const R = __vr.room(), T = __vr.ui.group.parent, c = Math.cos(R.g), s = Math.sin(R.g), route = __vr.S.path.route, L = __vr.graphView.labels(), eye = __vr.ui.group.parent.localToWorld(new (__vr.world(0).constructor)(0, 0, 0));
  const at = route.map(id => { const i = __vr.index(id), v = T.worldToLocal(__vr.world(i)), y = v.y * c - v.z * s, z = v.y * s + v.z * c, a = v.x / -z, b = y / -z; return { i, a, b, in: z < 0 && a > R.l && a < R.r && b > R.b && b < R.t, text: L.find(l => l.node === i)?.text || null }; });
  let most = 0, on = new Set(at.map(x => x.i)); for (let i = 0; i < __vr.S.nodes.length; i++) if (!on.has(i)) { const d = __vr.world(i).distanceTo(eye); most = Math.max(most, 2 * Math.asin(Math.min(1, __vr.radius(i) / d)) * 57.3); }
  return { at, most, links: L.filter(l => l.link >= 0).map(l => l.text) }; }"""


def routes(b, url):
    pg = new_page(b, url + "?scene=aws")
    ready(pg)
    enter(pg)
    found = js(pg, FIND)

    def framed(n):
        def go():
            expect(str(n) in found, f"the scene has no route of {n}: {list(found)}")
            a, c = found[str(n)]
            before = js(pg, "hash()")
            run(pg, "path.find", **{"from": a, "to": c})
            settle(pg)
            pg.wait_for_timeout(600)
            settle(pg)
            r = js(pg, SEEN)
            shot(pg, f"route-{n}")
            expect(len(r["at"]) == n + 1 and all(x["in"] for x in r["at"]), [x for x in r["at"] if not x["in"]])
            expect(all(x["text"] and x["text"].startswith(str(k + 1)) for k, x in enumerate(r["at"])), [x["text"] for x in r["at"]])
            expect("From" in r["at"][0]["text"] and "To" in r["at"][-1]["text"], r["at"])
            for i, x in enumerate(r["at"]):
                for y in r["at"][i + 1:]:
                    expect(math.hypot((x["a"] - y["a"]) * 57.3, (x["b"] - y["b"]) * 57.3) > 3, ("two nodes of the route on one spot", x, y))
            expect(r["most"] < 7, f"a node beside the route is {r['most']:.1f} degrees wide")
            rows = js(pg, "() => { const p = __vr.ui.panel('path'), w = p.window, y0 = w.scroll, y1 = w.scroll + (w.h ?? w.ph); return w.list.zones.filter(z => /^row.\\d+$/.test(z.id) && z.y >= y0 - 1 && z.y + z.h <= y1 + 1).map(z => z.id); }")
            expect(len(rows) >= min(5, 2 * n + 1), ("too little of the route without scrolling", rows))
            expect(js(pg, "hash()") == before, "showing a route changed the document")
            return f"{n + 1} nodes in view with captions, others at most {r['most']:.1f} degrees, rows {len(rows)}"
        check(f"route: {n} relationship{'s' if n > 1 else ''}, ends and captions in the free view", go, pg)
    for n in (1, 2, 4, 6):
        framed(n)

    def steps():
        said = []
        for n in ("4", "6"):
            a, c = found[n]
            run(pg, "path.find", **{"from": a, "to": c})
            settle(pg)
            for k in range(2 * int(n) + 1):
                if k:
                    run(pg, "path.step", by=1)
                    settle(pg)
                out = [x for x in js(pg, SEEN)["at"] if not x["in"]]
                expect(not out, (n, "step", k, out))
            said.append(f"{2 * int(n) + 1} steps on {n}")
        run(pg, "path.end")
        settle(pg)
        return ", ".join(said) + ", every node of the route in view"
    check("route: stepping along it never loses a node", steps, pg)

    def grows():
        a, c = found["2"]
        run(pg, "path.find", **{"from": a, "to": c})
        settle(pg)
        ways = []
        for name, args in (("expand.default", lambda i: {"id": i}), ("expand.branch", lambda i: {"ids": [i]}), ("expand.selection", None)):
            i = js(pg, "() => { const G = __vr.S.G; const k = [...G.badge].findIndex((b, i) => b > 0 && b < 30 && __vr.S.path.route.includes(__vr.id(i))); return k < 0 ? [...G.badge].map((b, i) => [b, i]).filter(([b, i]) => b > 0 && b < 30 && G.nodes[i].kind === 'node').map(x => x[1])[0] : k; }")
            if i is None:
                break
            i = nid(pg, i)
            if args is None:
                run(pg, "select.only", nodes=[i])
            n = nodes(pg)
            run(pg, name, **(args(i) if args else {}))
            settle(pg)
            if js(pg, "__vr.ui.dialog()"):
                press(pg, "selective-expand", "expand")
                settle(pg)
            pg.wait_for_timeout(900)
            settle(pg)
            r = js(pg, SEEN)
            expect(nodes(pg) > n and all(x["in"] for x in r["at"]), (name, nodes(pg), n, [x for x in r["at"] if not x["in"]]))
            run(pg, "undo")
            pg.wait_for_timeout(900)
            settle(pg)
            r = js(pg, SEEN)
            expect(nodes(pg) == n and all(x["in"] for x in r["at"]), (name, "after undo", nodes(pg), n))
            ways.append(name)
        expect(len(ways) >= 2, ways)
        return f"in view after {', '.join(ways)} and after each undo"
    check("route: it stays in view while its nodes are expanded", grows, pg)

    def hover():
        a, c = found["4"]
        run(pg, "path.find", **{"from": a, "to": c})
        settle(pg)
        r = js(pg, """() => { const G = __vr.S.G, on = new Set(__vr.S.path.route.map(id => __vr.index(id))), M = __vr.masks(); const k = G.curves.findIndex((c, i) => !M.pathCurves[i] && !on.has(c.a) && !on.has(c.b)), p = G.curves.findIndex((c, i) => M.pathCurves[i]); return [k, p]; }""")
        w = js(pg, "async ([k, p]) => { __vr.graphView.setState({ ...__vr.masks(), hover: { node: -1, curve: k, frame: -1 } }); await new Promise(r => setTimeout(r, 400)); const out = __vr.graphView.linkLook ? [__vr.graphView.linkLook(k), __vr.graphView.linkLook(p)] : null; return out; }", r)
        expect(w and w[0]["wide"] < w[1]["wide"] and w[0]["dim"] > w[1]["dim"], w)
        return f"hovered {w[0]}, route {w[1]}"
    check("route: a link under the pointer is never brighter than the route", hover, pg)
    expect(not pg.errors, pg.errors)
    expect(js(pg, "__vr.stats.draws") < 150 and js(pg, "__vr.stats.tris") < 600000, js(pg, "__vr.stats"))
    pg.context.close()


def room(b, url):
    """A panel at each side: the graph moves between them, and nothing of either panel is out of reach."""
    pg = new_page(b, url + "?scene=aws")
    ready(pg)
    enter(pg)

    def both():
        run(pg, "select.only", nodes=[nid(pg, free_node(pg))])
        out = {}
        for name in ("filters", "design", "layout", "queries"):
            run(pg, "panel", name=name)
            settle(pg)
            pg.wait_for_timeout(600)
            settle(pg)
            r = js(pg, "n => ['selection', n].map(k => { const p = __vr.ui.panel(k), w = p.where; return [p.visible, w.az - p.pw / 72 * w.fit, w.az + p.pw / 72 * w.fit, w.el - p.ph / 72 * w.fit]; })", name)
            hid = T.out_of_view(pg)
            expect(all(x[0] and x[1] >= -40.6 and x[2] <= 40.6 and x[3] > -20 for x in r) and len(hid) <= 2, (name, r, hid))
            out[name] = len(hid)
            shot(pg, f"both-{name}")
            run(pg, "panel", name=name)
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return f"inside 40 degrees; nodes out of view {out}"
    check("two side panels leave the graph in view", both, pg)

    def dialogs():
        run(pg, "select.only", nodes=[nid(pg, free_node(pg))])
        run(pg, "panel", name="design")
        settle(pg)
        js(pg, "() => { __vr.run({ cmd: 'help' }); }")
        pg.wait_for_function("__vr.ui.dialog() === 'help'")
        pg.wait_for_timeout(200)
        expect(not shown(pg, "selection") and not shown(pg, "design"), "side panels cross the dialog")
        run(pg, "close")
        pg.wait_for_timeout(200)
        expect(shown(pg, "selection") and shown(pg, "design"), "they did not come back")
        run(pg, "panel", name="design")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "away while it is open, back after it"
    check("a dialog stands alone", dialogs, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def trigger(b, url, hand=False):
    """The main trigger on a node opens its menu beside it, with Expand open, as a right click and Expand do on the 2D page."""
    pg = new_page(b, url + "?scene=aws")
    ready(pg)
    if hand:
        js(pg, "dev.primaryInputMode = 'hand'")
    enter(pg)
    tag = " by hand" if hand else ""
    is_open = lambda: js(pg, "__vr.ui.menuOpen()")  # noqa: E731
    more = "n.kind === 'node' && __vr.S.G.badge[i] > 0"

    def beside():
        for k, i in enumerate(free_nodes(pg, 4)):
            tap_node(pg, i)
            m = is_open()
            expect(m and m["kind"] == "node" and m["path"] == ["expand"], m)
            expect(sel(pg)["nodes"] == [nid(pg, i)], sel(pg))
            pg.wait_for_function("!!__vr.buttonAt('menu1', 'all')")
            under = js(pg, "() => __vr.hovers().map(h => h.key)")
            expect(not any(u.startswith("panel/menu") for u in under), ("a menu stands under the ray", under))
            if k == 0:
                shot(pg, "trigger-menu")
            run(pg, "close")
            expect(not is_open(), "B leaves the menu open")
            js(pg, "__vr.setSel(null)")
            settle(pg)
        return "4 nodes, Expand open, nothing under the ray"
    check("the main trigger opens the menu of a node with Expand showing" + tag, beside, pg)

    def branch():
        i = free_node(pg, more)
        tap_node(pg, i)
        pg.wait_for_function("(p => [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])])(__vr.ui.panel('menu1')).some(z => z.id?.startsWith('cat/') && !z.off)")
        n, c = nodes(pg), js(pg, "(p => [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])])(__vr.ui.panel('menu1')).find(z => z.id?.startsWith('cat/') && !z.off).id")
        press(pg, "menu1", c)
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=15000)
        expect(not is_open(), "the menu stays after a choice")
        settle(pg)
        got = nodes(pg) - n
        run(pg, "undo")
        settle(pg)
        return f"{c}: {got} more nodes"
    check("one press in it loads one kind of neighbor" + tag, branch, pg)

    def double():
        i = free_node(pg, more)
        n = nodes(pg)
        aim_node(pg, i)
        pull(pg)
        pull(pg)
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=15000)
        expect(not is_open(), "the menu stays after a double tap")
        settle(pg)
        run(pg, "undo")
        settle(pg)
        return "still expands"
    check("a double tap still expands" + tag, double, pg)

    def light():
        js(pg, "__vr.setSel(null)")
        settle(pg)
        a = free_node(pg)
        tap_node(pg, a)
        pg.wait_for_timeout(800)
        c = next(x for x in free_nodes(pg, 6) if x != a)
        tap_node(pg, c)
        expect(sel(pg)["nodes"] == [nid(pg, c)] and is_open(), "one tap does not move on to another node")
        pg.wait_for_timeout(800)
        tap_node(pg, c)
        expect(not is_open() and sel(pg)["nodes"] == [nid(pg, c)], "a second tap does not put the menu away")
        pg.wait_for_timeout(800)
        tap_node(pg, c)
        expect(is_open(), "a third tap does not bring it back")
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(250)
        pull(pg)
        expect(not is_open() and not sel(pg)["nodes"], "one press on empty space does not clear")
        tap_node(pg, a)
        pg.wait_for_timeout(300)
        press(pg, "tools", "tool/lasso") if js(pg, "!!__vr.buttonAt('tools', 'tool/lasso')") else press(pg, "strip", js(pg, "__vr.ui.panel('strip').list.zones.find(z => /lasso/.test(z.id) && !/edge/.test(z.id)).id"))
        expect(js(pg, "__vr.S.mode.tool") == "lasso" and not is_open(), "a button needs two presses")
        js(pg, "() => { __vr.run({ cmd: 'tool:point' }); }")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "other node, same node, empty space, a button: one press each"
    check("the menu never costs an extra press" + tag, light, pg)

    def left():
        run(pg, "close")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        i = free_nodes(pg, 1, side="left")[0]
        tap_node(pg, i, "left")
        expect(sel(pg)["nodes"] == [nid(pg, i)] and not is_open(), "the other trigger opened a menu")
        spot = js(pg, "i => nodeWorld(i)", i)
        pg.wait_for_timeout(2600)  # the details are open beside the graph, and the ray still rests on the node
        gone = math.dist(js(pg, "i => nodeWorld(i)", i), spot)
        expect(gone < 0.002, f"the graph moved {gone * 100:.0f} cm under the ray")
        return "selects, no menu, and the graph stands still under it"
    check("the other trigger only selects" + tag, left, pg)

    def follows():
        a, c = free_nodes(pg, 2)
        tap_node(pg, a)
        expect(is_open(), "no menu")
        run(pg, "select.only", nodes=[nid(pg, c)])
        pg.wait_for_timeout(200)
        expect(not is_open(), "the menu of the last node stays when the selection moves on")
        js(pg, "__vr.setSel(null)")
        settle(pg)
        return "gone when another node is selected"
    check("the menu goes with its selection" + tag, follows, pg)

    def resting():
        hidden = "() => [...__vr.S.G.hidden].filter(Boolean).length + ':' + JSON.stringify(__vr.S.mode.filters ?? null) + ':' + __vr.S.nodes.length"
        was = js(pg, hidden)
        spot = js(pg, "() => { const p = __vr.ui.panel('legend') || __vr.ui.panel('status'), v = p.mesh.getWorldPosition(p.mesh.position.clone()); return [v.x, v.y, v.z]; }")
        aim(pg, spot)
        pg.wait_for_timeout(900)
        open_ = js(pg, "() => __vr.ui.panels.filter(p => p.visible).map(p => p.name)")
        n = len(js(pg, "() => __vr.ran || []"))
        pull(pg)
        ran = js(pg, "n => (__vr.ran || []).slice(n).map(r => r.cmd || r)", n)
        expect(not any("filter" in str(r) for r in ran) and js(pg, hidden) == was, (ran, open_))
        return f"nothing filtered; {ran}"
    check("a press on a chip that has just unfolded filters nothing" + tag, resting, pg)
    expect(not pg.errors, pg.errors)
    pg.context.close()


def trigger_hand(b, url):
    trigger(b, url, True)


T.GROUPS = (opening, lessons, lessons_hand, presses, trigger, trigger_hand, routes, room)
if __name__ == "__main__":
    sys.exit(T.main())
