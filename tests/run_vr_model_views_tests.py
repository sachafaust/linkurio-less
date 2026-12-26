#!/usr/bin/env python3
"""The data model as a web, a star and a tree: each stands round the wearer, goes away, comes closer, and lets single categories out, for both sources.

    .venv/bin/python tests/run_vr_model_views_tests.py [part of a group name]

Same needs as run_vr2_tests.py. No Wiz tenant is asked.
"""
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


T.GROUPS = [views, views_hand, part]
if __name__ == "__main__":
    os.environ.update({"NEO4J_LABEL": "Cartography", **T.quest.serve_wiz_sample()})
    sys.exit(T.main())
