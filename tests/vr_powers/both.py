"""What crosses: the wrist offers the seven powers in the graph and in the data schema of both sources, a window that only offers something locks
neither the wrists nor the bars, and the glove, the bar and the picture count the same."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers.wrist import down, down_right, key, look, look_right, shot, start
from vr_powers.wrist_looks import model

js, run = D.js, D.run
COUNTS = """() => { const b = __vr.wear.board, t = __vr.graphView.tally, d = __vr.app.data, f = d.datamodel.full;
  return { glove: b.count, unit: b.unit, nodes: t.nodes, links: t.links, said: d.drawn(), all: f, shown: __vr.S.nodes.length }; }"""


def powers(pg, where, tag):
    names = js(pg, "__vr.wear.board.powers.map(p => p.id)")
    expect(len(names) == 7, names)
    for n in names:
        look(pg)
        off = js(pg, "__vr.wear.board.powers.filter(p => p.off).map(p => p.id)")
        expect(not off, f"{where}: {off} cannot be used")
        if n == names[0]:
            shot(pg, f"both-{tag}")
        key(pg, "start/" + n)
        pg.wait_for_function("n => __vr.S.power === n", arg=n, timeout=8000)
        down(pg)
        look(pg)
        key(pg, "exit")
        pg.wait_for_function("!__vr.S.power", timeout=8000)
        down(pg)
        D.settle(pg)
    D.quiet(pg)
    return f"{len(names)} powers started and ended from the wrist"


def use(b, url, hand):
    who = "hand" if hand else "controller"
    pg = start(b, url, hand)
    check(f"both rooms: powers from the wrist in the graph, by {who}", lambda: powers(pg, "graph", f"graph-{who}"), pg)
    model(pg)
    for source in ("neo4j", "wiz"):
        if source == "wiz":
            run(pg, "source.switch", id="wiz")
            pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.room === 'model' && __vr.S.nodes.length > 100 && !__vr.S.busy", timeout=40000)
            D.settle(pg)
        check(f"both rooms: powers from the wrist in the schema of {source}, by {who}", lambda: powers(pg, source, f"{source}-{who}"), pg)

        def counts():
            for name in ("wall", "layers", "force"):
                run(pg, "model.layout", name=name)
                D.settle(pg)
                pg.wait_for_timeout(600)
                c = js(pg, COUNTS)
                expect(c["glove"] == f"{c['nodes']:,}" and c["unit"] == "types" and c["nodes"] == c["shown"] == c["all"]["types"], (name, c))
                expect(c["links"] == c["all"]["links"] == c["said"]["links"] and c["said"]["nodes"] == c["nodes"], (name, c))
                # while the picture changes the bar never says that something is missing
            low = js(pg, """async () => { const all = __vr.app.data.datamodel.full, bad = []; let n = 0; __vr.run({ cmd: 'model.layout', args: { name: 'layers' } }); const t = performance.now(); let folded = false;
              while (performance.now() - t < 9000) { const d = __vr.app.data.drawn(); n++; if (d.links < all.links || d.nodes < all.types) bad.push([d.nodes, d.links]); if (__vr.folding()) folded = true; else if (folded) break; await new Promise(r => setTimeout(r, 15)); } return { n, folded, bad: bad.slice(0, 5) }; }""")
            expect(low["folded"] and not low["bad"], low)
            D.settle(pg)
            return f"{c['glove']} types and {c['links']:,} links on the glove, in the bar and in the picture"
        check(f"both rooms: the counts of {source} agree, by {who}", counts, pg)

    def beside():
        D.dialog(pg, "powers")
        D.settle(pg)
        expect(js(pg, "__vr.ui.dialog()") == "powers", "the window did not open")
        look_right(pg)
        down_right(pg)
        look(pg)
        shot(pg, f"both-beside-{who}")
        key(pg, "start/shockwave")
        pg.wait_for_function("__vr.S.power === 'shockwave' && !__vr.ui.dialog()", timeout=8000)
        down(pg)
        run(pg, "power")
        D.settle(pg)
        D.dialog(pg, "powers")
        D.settle(pg)
        D.press(pg, "powers", "power/lens")
        pg.wait_for_function("__vr.S.power === 'lens'", timeout=8000)
        run(pg, "power")
        D.settle(pg)
        D.quiet(pg)
        return "both wrists open beside the list of powers, and either starts one"
    check(f"both rooms: the wrists work beside the list of powers, by {who}", beside, pg)

    def fold():
        run(pg, "model.layout", name="force")
        D.settle(pg)
        js(pg, """async () => { __vr.run({ cmd: 'model.layout', args: { name: 'layers' } }); while (!__vr.folding()) await new Promise(r => setTimeout(r, 5)); __vr.run({ cmd: 'power', args: { name: 'globe' } }); }""")
        pg.wait_for_function("__vr.S.power === 'globe'", timeout=8000)
        expect(js(pg, "!__vr.folding()"), "the shelves still unfold under the power")
        pg.wait_for_timeout(1200)
        shot(pg, f"both-globe-layers-{who}")
        run(pg, "power")
        D.settle(pg)
        expect(js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i])))") < 0.01, "not at rest")
        D.quiet(pg)
        return "it is taken as a globe and goes back on its shelves"
    check(f"both rooms: a power that starts while the shelves unfold, by {who}", fold, pg)
    pg.context.close()


def check_schema_both(b, url):
    use(b, url, False)


def check_schema_both_hand(b, url):
    use(b, url, True)
