#!/usr/bin/env python3
"""The switch between Neo4j and Wiz in VR, with the real server and the estate of tools/wiz_sample.py.

    .venv/bin/python tests/run_vr_sources_tests.py [part of a group name]

Same needs as run_vr2_tests.py: the running fixture Neo4j, Playwright's Chromium and the IWER file. No Wiz tenant is asked.
"""
import json
import os
import sys

import run_vr2_tests as T
from run_vr2_tests import check, enter, expect, new_page, press, ready, run, settle

quest = T.quest


def js(pg, code, arg=None):
    return pg.evaluate(code, arg)


STATE = "() => ({ source: __vr.S.source.id, room: __vr.S.room, n: __vr.S.nodes.length, links: __vr.S.doc.raw.size, busy: !!__vr.S.busy })"


def state(pg):
    return js(pg, STATE)


def at(pg, source, room="graph", least=1):
    pg.wait_for_function("([s, r, n]) => __vr.S.source.id === s && __vr.S.room === r && __vr.S.nodes.length >= n && !__vr.S.busy && !__vr.app.ops.running", arg=[source, room, least], timeout=40000)
    settle(pg)
    return state(pg)


def shot(pg, name):
    pg.screenshot(path=str(T.SHOTS / f"sources-{name}.png"))


def opened(b, url, query="?scene=homer", **kw):
    pg = new_page(b, url + query, **kw)
    pg.wrong, pg.asked = [], []
    pg.on("pageerror", lambda e: pg.wrong.append(str(e)))
    pg.on("request", lambda r: pg.asked.append((r.method, r.url)) if "/api/" in r.url else None)
    ready(pg)
    return pg


def switching(b, url):
    pg = opened(b, url)

    def graph():
        enter(pg)
        js(pg, "__vr.coach.run('stop')")
        settle(pg)
        first = state(pg)
        run(pg, "scene.open", id="github")
        settle(pg)
        mine = state(pg)
        expect(mine["n"] != first["n"], (first, mine))
        js(pg, "() => { __vr.setSel({ nodes: new Set([__vr.id(2)]), edges: new Set(), last: null }); }")
        sel = js(pg, "__vr.sel().nodes")
        press(pg, "top", "source/wiz")
        wiz = at(pg, "wiz", least=10)
        kinds = js(pg, "[...new Set(__vr.S.nodes.map(n => n.category))]")
        expect("VIRTUAL_MACHINE" in kinds and not any(k.startswith(("AWS", "GitHub")) for k in kinds) and wiz["links"] > 10, (wiz, kinds))
        expect(not js(pg, "__vr.history.canUndo"), "undo would leave Wiz")
        shot(pg, "wiz-graph")
        run(pg, "view.new")
        settle(pg)
        press(pg, "top", "source/neo4j")
        back = at(pg, "neo4j")
        expect(back == mine and js(pg, "__vr.sel().nodes") == sel, (back, mine))
        run(pg, "undo")
        settle(pg)
        expect(state(pg)["n"] == first["n"], "undo is lost")
        press(pg, "top", "source/wiz")
        expect(at(pg, "wiz", least=0)["n"] == 0, "New is not kept")
        run(pg, "scene.open", id="wiz-open")
        got = at(pg, "wiz", least=5)
        wrote = [u for m, u in pg.asked if m != "GET" and any(x in u for x in ("/api/source", "/api/cache", "/api/budget", "/api/queries"))]
        expect(not wrote and not pg.wrong, (wrote, pg.wrong))
        return f"{mine['n']} and {wiz['n']} nodes, each with its own undo and selection; Open security groups has {got['n']}"
    check("the switch in the bar: each source keeps its graph", graph)

    def model():
        press(pg, "top", "model")
        wiz = at(pg, "wiz", "model", 50)
        shot(pg, "wiz-model")
        links = js(pg, "__vr.app.data.datamodel.model.links.length")
        expect(links > 100, links)
        press(pg, "model-top", "source/neo4j")
        neo = at(pg, "neo4j", "model", 300)
        press(pg, "model-top", "source/wiz")
        expect(at(pg, "wiz", "model", 50)["n"] == wiz["n"], state(pg))
        run(pg, "model.go", name="BUCKET")
        settle(pg)
        expect(js(pg, "__vr.sel().nodes") == ["model:BUCKET"], js(pg, "__vr.sel()"))
        press(pg, "model-top", "source/neo4j")
        expect(at(pg, "neo4j", "model", 300)["n"] == neo["n"] and not js(pg, "__vr.sel().nodes"), state(pg))
        press(pg, "model-top", "back")
        settle(pg)
        got = js(pg, "[__vr.S.room, __vr.S.source.id, __vr.S.nodes.every(n => !n.id.startsWith('model:'))]")
        expect(got == ["graph", "neo4j", True] and state(pg)["n"] > 5 and not pg.wrong, (got, pg.wrong))
        return f"{wiz['n']} and {neo['n']} categories around the wearer, without leaving the room"
    check("the switch in the data model stays in the data model", model)

    def reads():
        press(pg, "top", "source/wiz")
        at(pg, "wiz", least=0)
        run(pg, "view.new")
        settle(pg)
        hit = js(pg, "async () => (await __vr.app.api('/api/search?q=prod-bastion')).nodes.find(n => n.category === 'VIRTUAL_MACHINE')")
        js(pg, "n => __vr.run({ cmd: 'search.pick', args: { kind: 'node', item: n } })", hit)
        settle(pg)
        run(pg, "expand.default", id=hit["id"])
        settle(pg)
        got = state(pg)
        expect(got["n"] >= 6, got)
        return f"search and expand answer from Wiz: {got['n']} nodes"
    check("search and expand ask the source on show", reads)
    pg.context.close()


def pages(b, url):
    def two():
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        x, y = ctx.new_page(), ctx.new_page()
        for q, scene in ((x, "homer"), (y, "github")):
            wait = q.wait_for_function
            q.wait_for_function = lambda js_, wait=wait, **kw: wait(js_, polling=60, **kw)
            q.goto(f"{url}?scene={scene}")
            ready(q)
        x.evaluate("__vr.run({ cmd: 'source.switch', args: { id: 'wiz' } })")
        x.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.nodes.length > 5 && !__vr.S.busy", timeout=40000)
        here = y.evaluate("async () => [__vr.S.source.id, (await __vr.app.api('/api/search?q=AWSID')).nodes.length > 0]")
        there = x.evaluate("async () => (await __vr.app.api('/api/search?q=AWSID')).nodes.length")
        expect(here == ["neo4j", True] and there == 0, (here, there))
        ctx.close()
        return "one page on Wiz, the other still on Neo4j"
    check("two open pages stay on their own source", two)

    def again():
        pg = opened(b, url, "", xr=True)
        pg.wait_for_function("!document.querySelector('#sources').hidden")
        names = pg.locator("#sources button").all_inner_texts()
        neo = state(pg)["n"]
        pg.locator("#sources button").nth(1).click()
        wiz = at(pg, "wiz", least=10)
        expect(pg.locator("#sources button[aria-pressed=true]").inner_text() == names[1], names)
        shot(pg, "start")
        run(pg, "view.save", title="My Wiz view")
        pg.wait_for_timeout(1800)
        pg.reload()
        ready(pg)
        expect(state(pg)["source"] == "wiz" and state(pg)["n"] == wiz["n"], (state(pg), wiz))
        pg.locator("#sources button").nth(0).click()
        expect(at(pg, "neo4j")["n"] == neo, "the graph of the other source is gone after the page loaded again")
        saved = js(pg, "__vr.store.views()[0]?.id || (__vr.store.save({ doc: __vr.S.doc, source: __vr.S.source }, { title: 'x' }), __vr.store.views()[0].id)")
        source = js(pg, "id => __vr.store.sourceOf(id)", saved)
        run(pg, "source.switch", id="neo4j" if source == "wiz" else "wiz")
        settle(pg)
        run(pg, "view.open", id=saved)
        settle(pg)
        expect(state(pg)["source"] == source and not pg.wrong, (state(pg), source, pg.wrong))
        pg.context.close()
        return f"{names}: a page that loads again opens on Wiz, the other graph is kept, and a saved view brings its source"
    check("the start screen has the switch, and a new load keeps both", again)

    def down():
        pg = opened(b, url)
        was = state(pg)
        pg.route("**/api/status?on=wiz", lambda r: r.fulfill(json={"error": "token expired", "source": {"id": "wiz"}}))
        ok = run(pg, "source.switch", id="wiz")
        expect(not ok and state(pg) == was and "token expired" in js(pg, "__vr.said"), (ok, state(pg), js(pg, "__vr.said")))
        pg.unroute("**/api/status?on=wiz")
        pg.route("**/api/graphql*", lambda r: r.fulfill(status=500, content_type="application/json", body=json.dumps({"error": "no answer from Wiz"})))
        run(pg, "source.switch", id="wiz")
        settle(pg)
        expect(state(pg)["source"] == "wiz" and "no answer from Wiz" in js(pg, "__vr.said"), js(pg, "__vr.said"))
        run(pg, "source.switch", id="neo4j")
        settle(pg)
        expect(state(pg)["n"] == was["n"], state(pg))
        pg.context.close()
        return "it says why, and the graph stays"
    check("Wiz does not answer", down)


def go(pg, source, least=0):
    run(pg, "source.switch", id=source)
    return at(pg, source, least=least)


def saved(pg, view):
    return js(pg, "id => { const r = JSON.parse(localStorage.getItem('gx:vr:view:' + id)); return r && [r.source.id, r.doc.nodes.length]; }", view)


def cut(pg, n):
    """Takes n nodes off the canvas and writes what is left."""
    js(pg, "async n => { __vr.setSel({ nodes: new Set(__vr.S.nodes.slice(0, n).map(x => x.id)), edges: new Set(), last: null }); await __vr.run({ cmd: 'remove' }); __vr.store.flush(); }", n)
    settle(pg)


def work(b, url):
    """Nothing the user made may be lost, or land in the other source."""
    def after_new():
        pg = opened(b, url)
        go(pg, "wiz", 10)
        run(pg, "view.save", title="W")
        view = js(pg, "__vr.store.view.id")
        go(pg, "neo4j")
        go(pg, "wiz")
        cut(pg, 10)
        mine = saved(pg, view)
        run(pg, "view.new")
        settle(pg)
        go(pg, "neo4j")
        cut(pg, 1)
        pg.goto(url + "?scene=homer")
        ready(pg)
        go(pg, "wiz")
        expect(js(pg, "__vr.store.view.id") != view, "the old copy is back, tied to the saved view")
        cut(pg, 3)
        expect(saved(pg, view) == mine, (saved(pg, view), mine))
        # A copy that is older than its saved view gives way to it.
        run(pg, "view.open", id=view)
        settle(pg)
        old = js(pg, "() => { __vr.store.flush(); __vr.store.park('wiz'); const k = 'gx:vr:draft:wiz', d = JSON.parse(localStorage.getItem(k)); d.at = '2020-01-01T00:00:00.000Z'; d.doc.nodes = d.doc.nodes.slice(0, 2); localStorage.setItem(k, JSON.stringify(d)); return __vr.store.parked('wiz').doc.nodes.size; }")
        expect(old == mine[1], (old, mine))
        pg.context.close()
        return f"the saved view keeps its {mine[1]} nodes"
    check("an old copy never comes back over a saved view", after_new)

    def full():
        pg = opened(b, url)
        run(pg, "view.save", title="A")
        a = js(pg, "__vr.store.view.id")
        was = saved(pg, a)
        go(pg, "wiz", 10)
        run(pg, "view.save", title="W")
        js(pg, "() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'gx:vr:draft') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; }")
        cut(pg, 2)
        go(pg, "neo4j")
        js(pg, "() => dispatchEvent(new Event('pagehide'))")
        expect(saved(pg, a) == was, (saved(pg, a), was))
        pg.context.close()
        return f"view A is still {was}"
    check("full storage: a view never gets the graph of the other source", full)

    def deleted():
        pg = opened(b, url)
        run(pg, "view.save", title="A")
        a = js(pg, "__vr.store.view.id")
        go(pg, "wiz", 10)
        js(pg, "id => __vr.store.removeView(id)", a)
        go(pg, "neo4j")
        cut(pg, 1)
        expect(saved(pg, a) is None and not js(pg, "__vr.store.view.saved"), js(pg, "__vr.store.view"))
        pg.context.close()
        return "it stays deleted"
    check("a view deleted from the other source stays deleted", deleted)

    def reload():
        pg = opened(b, url, "")
        go(pg, "wiz", 10)
        go(pg, "neo4j")
        pg.reload()
        ready(pg)
        expect(state(pg)["source"] == "neo4j", state(pg))
        go(pg, "wiz", 10)
        cut(pg, 5)
        n = state(pg)["n"]
        pg.route("**/api/status?on=wiz", lambda r: r.fulfill(json={"error": "token expired", "source": {"id": "wiz"}}))
        pg.reload()
        ready(pg)
        settle(pg)
        got, text = state(pg), js(pg, "__vr.said")
        expect(got["source"] == "neo4j" and got["n"] > 5 and "does not answer" in text, (got, text))
        kinds = js(pg, "__vr.S.nodes.some(n => n.category === 'VIRTUAL_MACHINE')")
        expect(not kinds, "Wiz nodes in the other source")
        pg.unroute("**/api/status?on=wiz")
        pg.reload()
        ready(pg)
        settle(pg)
        expect(state(pg)["source"] == "wiz" and state(pg)["n"] == n, (state(pg), n))
        pg.context.close()
        return f"\"{text}\", and the {n} nodes are back when it does"
    check("a page opens on the source that was on show, and says when it cannot", reload)

    def late():
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        wait = pg.wait_for_function
        pg.wait_for_function = lambda code, **kw: wait(code, polling=60, **kw)
        held = []
        pg.route("**/api/schema*", lambda r: held.append(r) if "on=wiz" not in r.request.url and not held else r.continue_())
        pg.goto(url + "?scene=homer")
        ready(pg)
        go(pg, "wiz", 10)
        pg.wait_for_function("!!__vr.S.schema?.categories")
        held[0].continue_()
        pg.wait_for_timeout(1500)
        names = js(pg, "Object.keys(__vr.S.schema.categories)")
        expect("VIRTUAL_MACHINE" in names and not any(n.startswith("AWS") for n in names), names[:5])
        ctx.close()
        return "the late answer goes to its own source"
    check("a slow schema does not land in the other source", late)

    def lost():
        ctx = b.new_context()
        pg = ctx.new_page()
        n = []
        pg.route("**/vr/help.js", lambda r: (n.append(1), r.abort() if len(n) == 1 else r.continue_()))
        pg.goto(url)
        pg.wait_for_function("window.__vr && __vr.ready", polling=60, timeout=20000)
        ctx.close()
        return "the page loads again by itself"
    check("a file that is lost on the way", lost)


def rooms(b, url):
    def picked():
        pg = opened(b, url)
        js(pg, "() => __vr.setSel({ nodes: new Set([__vr.id(0)]), edges: new Set(), last: null })")
        settle(pg)
        expect(run(pg, "model.open") and "all around you" in js(pg, "__vr.said"), js(pg, "__vr.said"))
        for to in ("wiz", "neo4j", "wiz"):
            js(pg, "() => __vr.setSel({ nodes: new Set(), edges: new Set([__vr.S.doc.raw.keys().next().value]), last: null })")
            settle(pg)
            run(pg, "source.switch", id=to)
            at(pg, to, "model", 50)
            expect("all around you" in js(pg, "__vr.said"), js(pg, "__vr.said"))
        run(pg, "model.close")
        settle(pg)
        expect(run(pg, "model.open", at="BUCKET") and js(pg, "__vr.sel().nodes") == ["model:BUCKET"], (js(pg, "__vr.sel()"), js(pg, "__vr.said")))
        expect(not pg.wrong, pg.wrong)
        pg.context.close()
        return "no error, and it goes straight to a category"
    check("the data model opens and changes with something selected", picked)

    def back():
        pg = opened(b, url)
        run(pg, "model.open")
        settle(pg)
        js(pg, "() => { const f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('full=1')) await new Promise(r => setTimeout(r, 4000)); return f(u, o); }; window.going = __vr.run({ cmd: 'source.switch', args: { id: 'wiz' } }); }")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && /data model/.test(__vr.S.busy?.label || '')")
        expect(js(pg, "__vr.S.nodes.length") == 0, "the old wall stands under the new name")
        for cmd, args in (("model.whole", {}), ("model.expand", {"ids": ["model:BUCKET"]}), ("model.go", {"name": "BUCKET"}), ("model.layout", {"name": "radial"})):
            run(pg, cmd, **args)
            expect("undefined" not in js(pg, "__vr.said"), (cmd, js(pg, "__vr.said")))
        run(pg, "model.close")
        n = at(pg, "wiz", least=10)["n"]
        js(pg, "window.going")
        pg.wait_for_timeout(4500)
        expect(state(pg)["room"] == "graph" and state(pg)["n"] == n and not pg.wrong, (state(pg), pg.wrong))
        pg.context.close()
        return f"the graph opens at once, with {n} nodes"
    check("back to the graph while the model of the new source loads", back)

    def quick():
        pg = opened(b, url)
        run(pg, "model.open")
        run(pg, "source.switch", id="wiz")
        run(pg, "source.switch", id="neo4j")
        settle(pg)
        js(pg, "() => { const f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('/api/schema')) await new Promise(r => setTimeout(r, 1200)); return f(u, o); }; window.one = __vr.run({ cmd: 'source.switch', args: { id: 'wiz' } }); }")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && !__vr.S.busy")
        js(pg, "() => { window.two = __vr.run({ cmd: 'source.switch', args: { id: 'neo4j' } }); }")
        js(pg, "Promise.all([window.one, window.two])")
        got = at(pg, "neo4j", "model", 300)
        pg.context.close()
        return f"still in the data model, {got['n']} categories"
    check("two quick switches in the data model stay there", quick)

    def start():
        pg = opened(b, url, "", xr=True)
        js(pg, "() => { const f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('/api/graphql')) await new Promise(r => setTimeout(r, 2500)); return f(u, o); }; }")
        pg.locator("#sources button").nth(1).click()
        pg.wait_for_function("__vr.S.source.id === 'wiz'")
        pg.click("#enter-model")
        got = at(pg, "wiz", "model", 50)
        pg.context.close()
        return f"{got['n']} categories once the source is there"
    check("Explore the data model waits for a source that still loads", start)


T.GROUPS = [switching, pages, work, rooms]
if __name__ == "__main__":
    os.environ.update({"NEO4J_LABEL": "Cartography", **quest.serve_wiz_sample()})
    sys.exit(T.main())
