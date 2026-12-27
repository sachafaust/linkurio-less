#!/usr/bin/env python3
"""The data schema as a web, a star and a tree: each stands round the wearer, goes away, comes closer, and lets single categories out, for both sources.

    .venv/bin/python tests/run_vr_model_views_tests.py [part of a group name]

Same needs as run_vr2_tests.py. No Wiz tenant is asked.
"""
import json
import os
import sys

import run_vr2_tests as T
import run_vr_desk_tests as D
from run_vr2_tests import check, enter, expect, new_page, ready, run, settle
from run_vr_desk_tests import js, press, push

VIEWS = ("layers", "families", "force", "radial", "hierarchical")
ROUND = """() => { const p = __vr.S.rest, n = p.length / 3, r = [], az = []; for (let i = 0; i < n; i++) { r.push(Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); az.push(Math.atan2(p[i * 3], -p[i * 3 + 2]) * 57.3); }
  let least = 99; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]));
  return { n, near: Math.min(...r), far: Math.max(...r), wide: Math.max(...az) - Math.min(...az), least, inside: __vr.space.inside, layout: __vr.S.doc.layout.name }; }"""
OF = "i => { " + D.DRAWN + " const w = drawn(i); return Math.hypot(w.x, w.y - 1.6, w.z); }"      # how far this one is from the eyes
WHERE = "id => { const i = __vr.S.G.index.get(id), p = __vr.S.rest; return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }"


def opened(b, url, hand=False):
    pg = new_page(b, url + "?scene=homer&layout=force")
    pg.writes = False
    ready(pg)
    if hand:
        js(pg, "dev.primaryInputMode = 'hand'")
    enter(pg)
    run(pg, "model.open")
    settle(pg)
    return pg


def views(b, url, hand=False):
    who = "hand" if hand else "controller"
    pg = opened(b, url, hand)
    run(pg, "pref", key="start", value="near")      # what the hands do is measured from the inside
    for source in ("neo4j", "wiz"):
        if source == "wiz":
            run(pg, "source.switch", id="wiz")
            pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
            settle(pg)
        for name in VIEWS:
            def one():
                n = js(pg, "__vr.S.nodes.length")
                D.view(pg, name)
                settle(pg)
                pg.wait_for_timeout(700)
                s = js(pg, ROUND)
                expect(s["layout"] == name and s["n"] == n and s["inside"] == 2, s)
                expect(s["near"] > 1.95 and s["wide"] > 90 and s["least"] > 0.03, s)
                D.shot(pg, f"round-{source}-{name}-{who}")
                start, out = js(pg, D.DIST), []
                for how in (["hand"] if hand else ["squeeze", "trigger"]):
                    for sides in (("right",), ("left", "right")):
                        run(pg, "fit")
                        settle(pg)
                        least = js(pg, D.DIST)
                        i = js(pg, "[...Array(__vr.S.nodes.length).keys()].filter(i => __vr.world(i).z < 0).sort((a, b) => { const f = i => { const w = __vr.world(i); return Math.abs(w.x / w.z) + Math.abs((w.y - 1.8) / w.z); }; return f(a) - f(b); })")
                        for k, side in enumerate(sides):      # wherever one grabs, a category or not
                            T.aim_node(pg, i[k * 5], side)
                        pg.wait_for_timeout(200)
                        held = js(pg, OF, i[0])
                        push(pg, how, -0.3, sides)
                        far = js(pg, D.DIST)
                        if len(sides) == 2:
                            D.shot(pg, f"round-{source}-{name}-{who}-far")
                        push(pg, how, 0.3, sides)
                        push(pg, how, 0.3, sides)
                        near = js(pg, D.DIST)
                        close = js(pg, OF, i[0])
                        expect(far > least * 1.5 and close < held * 0.9, (how, sides, least, far, near, held, close))
                        out.append(f"{far:.1f}/{near:.1f}")
                run(pg, "fit")
                settle(pg)
                return f"{n} categories over {s['wide']:.0f} degrees, from {start:.1f} m to {', '.join(out)} m"
            check(f"{source} {name}: round the wearer, away and closer by {who}", one, pg)

            def single():
                i = js(pg, "[...Array(__vr.S.nodes.length).keys()].filter(i => __vr.S.nodes[i].degree > 0 && __vr.world(i).z < 0).sort((a, b) => { const f = i => { const w = __vr.world(i); return Math.hypot(w.x / w.z, (w.y - 1.75) / w.z); }; return f(a) - f(b); })[0]")
                one_ = js(pg, "i => __vr.id(i)", i)
                home, others = js(pg, WHERE, one_), js(pg, "id => JSON.stringify([...__vr.S.doc.pos].filter(([k]) => k !== id))", one_)
                run(pg, "select.only", nodes=[one_])
                settle(pg)
                js(pg, "__vr.ui.closeMenu()")
                T.aim_node(pg, i, "right")
                pg.wait_for_timeout(250)
                push(pg, "hand" if hand else "trigger", 0.3)
                settle(pg)
                at = js(pg, WHERE, one_)
                gone = sum((a - b_) ** 2 for a, b_ in zip(at, home)) ** 0.5
                expect(gone > 0.3 and js(pg, "id => JSON.stringify([...__vr.S.doc.pos].filter(([k]) => k !== id))", one_) == others, (one_, gone))
                run(pg, "model.put", ids=[one_])
                settle(pg)
                back = js(pg, WHERE, one_)
                expect(sum((a - b_) ** 2 for a, b_ in zip(back, home)) ** 0.5 < 0.01, (home, back))
                run(pg, "select.clear")
                return f"{one_} came {gone:.1f} m out alone, and went back"
            check(f"{source} {name}: one category comes out by {who}", single, pg)
    pg.context.close()


def views_hand(b, url):
    views(b, url, hand=True)


SEEN = """() => { const h = dev.position, G = __vr.S.G; let x0 = 9, x1 = -9, y0 = 9, y1 = -9, near = 99; for (let i = 0; i < G.nodes.length; i++) { if (G.hidden[i]) continue; const w = __vr.world(i), x = w.x - h.x, y = w.y - h.y, z = w.z - h.z, a = Math.atan2(x, -z), e = Math.atan2(y, Math.hypot(x, z)); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, e); y1 = Math.max(y1, e); near = Math.min(near, Math.hypot(x, y, z)); }
  return { wide: (x1 - x0) * 57.3, high: (y1 - y0) * 57.3, low: y0 * 57.3, near, out: __vr.space.pose.out, far: __vr.space.pose.pos.length() }; }"""
LIT = "() => { const V = __vr.graphView; let n = 0; __vr.S.G.curves.forEach((_, k) => { if (V.linkLook(k).dim < 0.1) n++; }); return n; }"


def distance(b, url):
    """How far away the graph and the data schema stand when they show, and that nothing but the wearer brings them nearer."""
    for scene in ("homer", "aws"):
        pg = new_page(b, url + f"?scene={scene}&layout=force")
        pg.writes = False
        ready(pg)
        enter(pg)
        settle(pg)

        def graph():
            out = []

            def look(what):
                settle(pg)
                pg.wait_for_timeout(300)
                g = js(pg, SEEN)
                expect(g["near"] >= 1.2 and g["wide"] < 72 and g["high"] < 40, (what, g))
                out.append(f"{what} {g['wide']:.0f} x {g['high']:.0f} from {g['near']:.2f} m")
            look("on entering")
            for name in ("layers", "sphere", "families", "hierarchical", "radial", "force"):
                run(pg, "layout.pick", name=name)
                look(name)
            run(pg, "zoom", by=1.8)
            run(pg, "fit")
            look("Fit")
            run(pg, "zoom", by=1.8)
            press(pg, "zoom", "fit") if js(pg, "!!__vr.ui.panel('zoom')") else run(pg, "fit")
            look("Reset view")
            return ", ".join(out)
        check(f"the graph {scene} has room round it and nothing in the face", graph, pg)

        def choice():
            got = []
            for v in ("near", "normal", "far"):
                run(pg, "pref", key="start", value=v)
                settle(pg)
                pg.wait_for_timeout(300)
                got.append(js(pg, SEEN))
            expect(got[0]["wide"] > got[1]["wide"] * 1.15 > got[2]["wide"] * 1.3, got)
            run(pg, "pref", key="start", value="normal")
            return " / ".join(f"{g['wide']:.0f} degrees from {g['near']:.2f} m" for g in got)
        check(f"Start distance counts at once in {scene}", choice, pg)
        pg.context.close()
    pg = opened(b, url)

    def schema():
        out = []
        for source in ("neo4j", "wiz"):
            if source == "wiz":
                run(pg, "zoom", by=3)
                run(pg, "source.switch", id="wiz")
                pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
                settle(pg)
            for name in (None, *VIEWS):
                if name:
                    run(pg, "zoom", by=3)
                    D.view(pg, name)
                settle(pg)
                pg.wait_for_timeout(1500)
                s = js(pg, SEEN)
                expect(3.8 < s["near"] < 5.6 and s["high"] < 72 and (name in ("layers", "radial", "hierarchical", "force", "families") or s["wide"] > 170), (source, name, s))
                D.shot(pg, f"start-{source}-{name or 'first'}")
                run(pg, "fit")
                settle(pg)
                f = js(pg, SEEN)
                expect(f["wide"] < 82 and f["high"] < 52 and f["near"] > 2.5 and f["low"] > -17, (source, name, f))
                out.append(f"{source} {name or 'at first'} {s['wide']:.0f} x {s['high']:.0f} from {s['near']:.1f} m, Fit {f['wide']:.0f} x {f['high']:.0f} from {f['near']:.1f} m")
        run(pg, "pref", key="start", value="far")
        settle(pg)
        far = js(pg, SEEN)
        expect(far["wide"] < 70, far)
        run(pg, "pref", key="start", value="normal")
        settle(pg)
        T.aim_node(pg, js(pg, "__vr.S.nodes.findIndex((_, i) => { const w = __vr.world(i); return Math.abs(w.x / w.z) < 0.1; })"), "right")
        pg.wait_for_timeout(200)
        push(pg, "squeeze", 0.35)
        inside = js(pg, SEEN)["near"]
        expect(inside < 2.1, inside)
        pg.wait_for_timeout(500)
        expect(abs(js(pg, SEEN)["near"] - inside) < 0.02, "it went back by itself")
        return ", ".join(out) + f"; one pull comes to {inside:.1f} m"
    check("the schema stands round the wearer and at least 4 m away at first, Fit shows all of it, and one pull goes inside", schema, pg)
    pg.context.close()


OPENING = """name => new Promise(done => { const s = [], t0 = performance.now(), low = (a, k) => { const p = __vr.S.pos, r = __vr.S.rest; let most = 0; for (let i = 0; i < r.length; i++) most = Math.max(most, Math.abs(p[i] - r[i])); return most; }; let began = 0;
  const tick = () => { const f = __vr.folding(); if (f) { began ||= performance.now(); s.push([...f]); } else if (began || performance.now() - t0 > 9000) return done({ steps: s.length, ms: performance.now() - began, first: s[0], half: s[s.length >> 1], off: low() }); requestAnimationFrame(tick); };
  __vr.run({ cmd: __vr.S.room === 'model' ? 'model.layout' : 'layout.pick', args: { name } }); tick(); })"""


def shelves(b, url):
    """Layers: solid shelves that open one after the other, and their names, which light and select what is on them."""
    for room in ("graph", "neo4j", "wiz"):
        if room == "graph":
            pg = new_page(b, url + "?scene=aws&layout=force")
            pg.writes = False
            ready(pg)
            enter(pg)
        elif room == "neo4j":
            pg = opened(b, url)
        else:
            run(pg, "source.switch", id="wiz")
            pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
        settle(pg)

        def opens():
            o = js(pg, OPENING, "layers")
            expect(o["steps"] > 5 and o["ms"] < 2500, o)
            h = o["half"]
            expect(h[-1] > h[0] and all(a <= c + 1e-6 for a, c in zip(h, h[1:])), o)
            settle(pg)
            expect(js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i])))") < 0.01, "not at rest")
            D.shot(pg, f"shelves-{room}")
            return f"{len(h)} shelves in {o['ms'] / 1000:.1f} s, half way {[round(x, 2) for x in h]}"
        check(f"{room}: the shelves unfold one after the other", opens, pg)

        def name():
            at = js(pg, "() => __vr.boardPoints()")
            expect(len(at) > 3, at)
            js(pg, "__vr.ui.closeMenu()")
            T.aim(pg, [0.25, 0, -0.6])      # it may rest on that very shelf from before
            pg.wait_for_timeout(700)
            expect(js(pg, "__vr.onBoard()") == -1, "a shelf is lit that nobody points at")
            before, free = js(pg, LIT), []
            for k in sorted(range(len(at)), key=lambda k: abs(k - len(at) // 2)):  # a node right behind a name takes the ray, so the first one that is free
                T.aim(pg, at[k])
                pg.wait_for_timeout(900)
                if js(pg, "__vr.onBoard()") == k:
                    free.append(k)
                    break
                expect(js(pg, "__vr.hovers().some(h => /^(node|link|badge)/.test(h.key))"), f"nothing is in front of shelf {k}, and it does not light")
            expect(free, "no name of a shelf can be pointed at")
            expect(js(pg, "__vr.onBoard()") == k, (k, js(pg, "__vr.onBoard()")))
            lit = js(pg, LIT)
            expect(lit > before, (before, lit))
            D.shot(pg, f"shelves-{room}-pointed")
            T.pull(pg, "right")
            settle(pg)
            want, got = js(pg, "k => __vr.shelf(k).sort()", k), js(pg, "[...__vr.S.sel.nodes].sort()")
            expect(want == got and got, (len(want), len(got)))
            D.shot(pg, f"shelves-{room}-chosen")
            run(pg, "select.clear")
            return f"{lit} links lit, {len(got)} selected"
        check(f"{room}: the name of a shelf lights its links and selects what is on it", name, pg)

        def still():
            run(pg, "model.layout" if room != "graph" else "layout.pick", name="force")
            settle(pg)
            run(pg, "pref", key="reduceMotion", value=True)
            js(pg, "() => { window.folded = 0; const f = () => { if (__vr.folding()) window.folded++; window.watch = requestAnimationFrame(f); }; f(); }")
            run(pg, "model.layout" if room != "graph" else "layout.pick", name="layers")
            settle(pg)
            js(pg, "cancelAnimationFrame(window.watch)")
            expect(js(pg, "window.folded") == 0, js(pg, "window.folded"))
            run(pg, "pref", key="reduceMotion", value=False)
        check(f"{room}: with Reduce motion they are there at once", still, pg)
        if room != "neo4j":
            pg.context.close()


def part(b, url):
    pg = opened(b, url)

    def opens():
        run(pg, "model.expand", ids=["model:AWSRole"])
        settle(pg)
        pg.wait_for_timeout(700)
        a = js(pg, ROUND)
        expect(a["layout"] == "radial" and a["inside"] == 2 and a["n"] < 80, a)
        D.shot(pg, "round-part-star")
        run(pg, "model.layout", name="force")
        settle(pg)
        before = js(pg, "() => [...__vr.S.doc.pos]")
        more = js(pg, "[...__vr.S.doc.nodes.keys()].find((id, i) => id !== 'model:AWSRole' && __vr.S.G.badge[i] > 0)")
        run(pg, "model.expand", ids=[more])
        settle(pg)
        pg.wait_for_timeout(700)
        b_, now = js(pg, ROUND), dict(js(pg, "() => [...__vr.S.doc.pos]"))
        expect(b_["n"] > a["n"] and all(now[k] == p for k, p in before), "what was there moved")
        expect(b_["least"] > 0.05, b_)
        D.shot(pg, "round-part-more")
        run(pg, "undo")
        settle(pg)
        expect(js(pg, ROUND)["n"] == a["n"], "undo")
        run(pg, "model.whole")
        settle(pg)
        s = js(pg, ROUND)
        expect(s["layout"] == "wall" and s["n"] > 1000, s)
        run(pg, "model.close")
        settle(pg)
        expect(js(pg, "__vr.space.inside") == 0, "the graph still stands round the wearer")
        return f"{a['n']}, then {b_['n']} categories"
    check("a part of the model, opened, stands round the wearer too", opens, pg)
    pg.context.close()


SCHEMA = """async () => { const s = await (await fetch('/api/schema?known=1&on=' + __vr.S.source.id)).json(), k = l => JSON.stringify([l.source, l.type, l.target]);
  return { types: Object.keys(s.categories).sort(), links: [...new Set(s.links.map(k))].sort() }; }"""
# What the meshes draw, by the numbers in their buffers, as far as each of them draws.
DRAWN = """() => { const G = __vr.S.G, V = __vr.graphView, rig = __vr.ui.group.parent, of = names => { const out = []; for (const n of names) { const m = rig.getObjectByName(n); if (m.visible) out.push(...m.geometry.attributes.aIndex.array.slice(0, m.geometry.instanceCount)); } return out; };
  const nodes = of(['nodes', 'nodes-far']), lines = of(['links', 'links-far', 'curves', 'curves-far', 'arcs', 'arcs-long']), name = i => G.nodes[i].category; let face = 9, faint = 0, short = [];
  for (const k of lines) { const c = G.curves[k]; faint = Math.max(faint, V.linkLook(k).dim); for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) { const p = V.linkPoint(k, t); face = Math.min(face, Math.hypot(p.x, p.y - 1.6, p.z)); } if (c.a !== c.b && __vr.world(c.a).distanceTo(__vr.world(c.b)) <= (__vr.radius(c.a) + __vr.radius(c.b)) * 1.04 + 0.002) short.push(name(c.a) + ' ' + name(c.b)); }
  return { types: nodes.filter(i => V.radius(i) > 0.004).map(name).sort(), links: lines.flatMap(k => G.curves[k].ids.map(id => id.slice(6))).sort(), twice: lines.length - new Set(lines).size, face, faint, short, tally: { ...V.tally }, names: V.labels().length }; }"""


def aim_up(pg):
    """The rays point at nothing, so nothing is lifted out by them."""
    for side in ("left", "right"):
        T.aim(pg, [0.3 if side == "right" else -0.3, 9, -0.5], side)
    pg.wait_for_timeout(500)


def number(n):
    return f"{n:,}"


def everything(b, url, hand=False):
    """Nothing of the schema is left out in any layout, and the bar says how much there is, counted from the picture."""
    who = "hand" if hand else "controller"
    pg = opened(b, url, hand)
    for source in ("neo4j", "wiz"):
        if source == "wiz":
            run(pg, "source.switch", id="wiz")
            pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
            settle(pg)
        all_ = js(pg, SCHEMA)
        says = f"All {number(len(all_['types']))} types and {number(len(all_['links']))} links"
        if source == "wiz":
            file = json.loads((T.ROOT / "data" / "schemas" / "wiz.json").read_text())
            check("wiz: the server gives all of the file", lambda: expect(all_["types"] == sorted(file["types"]) and sorted(map(json.loads, all_["links"])) == sorted(file["links"]), "the server left something out"), pg)
        for name in ("wall", *VIEWS):
            def one():
                run(pg, "model.whole") if name == "wall" else run(pg, "model.layout", name=name)
                aim_up(pg)  # a ray that rests on the name of a shelf lights that shelf and dims the others
                settle(pg)
                pg.wait_for_timeout(700)
                s = js(pg, DRAWN)
                expect(s["types"] == all_["types"], ("types", len(s["types"]), len(all_["types"]), sorted(set(all_["types"]) - set(s["types"]))[:5]))
                expect(s["links"] == all_["links"], ("links", len(s["links"]), len(all_["links"]), sorted(set(all_["links"]) - set(s["links"]))[:5]))
                expect(not s["twice"] and not s["short"], ("drawn twice, or between types that touch", s["twice"], s["short"][:5]))
                expect(s["faint"] < (0.88 if name == "wall" else 0.75) and s["face"] > 0.9, ("too faint to see, or through the face", s["faint"], s["face"]))
                expect(s["tally"]["nodes"] == len(all_["types"]) and s["tally"]["links"] == len(all_["links"]) and says in D.ops(pg, "model-top"), (s["tally"], D.ops(pg, "model-top"), says))
                D.shot(pg, f"all-{source}-{name}-{who}")
                return f"{says}, {s['names']} names in view"
            check(f"{source} {name}: every type and every link is drawn, by {who}", one, pg)

        def counted():
            js(pg, "() => { __vr.S.G.curveHidden[3] = 1; __vr.S.G.hidden[__vr.S.G.nodes.findIndex(n => n.lone)] = 1; __vr.app.redraw(); }")
            pg.wait_for_timeout(900)
            text = D.ops(pg, "model-top")
            expect(f"{number(len(all_['types']) - 1)} of {number(len(all_['types']))} types" in text and f"of {number(len(all_['links']))} links" in text and "All" not in text, text)
            js(pg, "() => { __vr.S.G.curveHidden[3] = 0; __vr.S.G.hidden.fill(0); __vr.app.redraw(); }")
            pg.wait_for_timeout(900)
            expect(says in D.ops(pg, "model-top"), D.ops(pg, "model-top"))
            return text
        check(f"{source}: the bar counts what is drawn, by {who}", counted, pg)

        def less():
            run(pg, "model.whole")
            settle(pg)
            press(pg, "model-top", "shown")
            settle(pg)
            text = D.ops(pg, "model-shown")
            expect("Nothing is left out" in text and "no link in the schema" in text.replace(" | ", " "), text)
            D.shot(pg, f"shown-{source}-{who}")
            press(pg, "model-shown", "close")
            settle(pg)
            out = []
            area = "aws" if source == "neo4j" else js(pg, "__vr.app.data.datamodel.known.areas[1].id")
            for what in (["area", "data", "part"] if source == "neo4j" else ["area", "part"]):
                run(pg, "model.expand", ids=[js(pg, "__vr.S.G.nodes.find(n => n.degree > 3 && n.degree < 20).id")]) if what == "part" else run(pg, "model.area", id=area if what == "area" else "")
                settle(pg)
                pg.wait_for_timeout(700)
                s, text = js(pg, DRAWN), D.ops(pg, "model-top")
                expect(len(s["types"]) < len(all_["types"]) and f"{number(len(s['types']))} of {number(len(all_['types']))} types, {number(len(s['links']))} of {number(len(all_['links']))} links" in text, (what, text))
                js(pg, "__vr.ui.closeMenu()")
                press(pg, "model-top", "shown")
                settle(pg)
                why = D.ops(pg, "model-shown").replace(" | ", " ")
                expect({"area": "One module is chosen", "data": "Only what your data holds", "part": "You opened a part"}[what] in why, why)
                D.shot(pg, f"shown-{source}-{what}-{who}")
                press(pg, "model-shown", "all")
                pg.wait_for_function("!__vr.S.busy", timeout=40000)
                settle(pg)
                pg.wait_for_timeout(700)
                expect(says in D.ops(pg, "model-top"), (what, D.ops(pg, "model-top")))
                run(pg, "select.clear")
                out.append(f"{what} {len(s['types'])}/{len(s['links'])}")
            return ", ".join(out)
        check(f"{source}: less is said, with why, and one key brings all of it, by {who}", less, pg)

        def lifts():
            run(pg, "model.whole")
            settle(pg)
            aim_up(pg)
            i = js(pg, "() => { const G = __vr.S.G, far = G.curves.filter(c => c.a !== c.b && __vr.world(c.a).distanceTo(__vr.world(c.b)) > 2)[0]; return [G.curves.indexOf(far), G.nodes[far.a].id]; }")
            before = js(pg, "k => __vr.graphView.linkLook(k)", i[0])
            run(pg, "select.only", nodes=[i[1]])
            settle(pg)
            after = js(pg, "k => __vr.graphView.linkLook(k)", i[0])
            expect(after["dim"] < before["dim"] and after["wide"] > before["wide"] * 1.3, (before, after))
            expect(js(pg, "__vr.graphView.tally.links") == len(all_["links"]), "a selection took links away")
            D.shot(pg, f"all-{source}-selected-{who}")
            run(pg, "select.clear")
            return f"dim {before['dim']:.2f} to {after['dim']:.2f}"
        check(f"{source}: a selection lifts its long links out and hides none, by {who}", lifts, pg)
    pg.context.close()


def everything_hand(b, url):
    everything(b, url, hand=True)


T.GROUPS = [everything, everything_hand, views, views_hand, part, distance, shelves]
if __name__ == "__main__":
    os.environ.update({"NEO4J_LABEL": "Cartography", **T.quest.serve_wiz_sample()})
    sys.exit(T.main())
