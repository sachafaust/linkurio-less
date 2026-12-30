"""Every skill once, straight after each other, as somebody does who tries them all: it shows something by itself, says what it found, ends, and leaves nothing behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

LEFT = "() => { let n = 0; __vr.graphView; const root = __vr.hands.slots[0].grip; let s = root; while (s.parent) s = s.parent; s.traverse(() => n++); return n; }"


def round_(b, url, hand, wiz=False):
    who = "Wiz" if wiz else "hand" if hand else "controller"
    pg = D.page(b, url, hand=hand)
    if wiz:
        pg.wait_for_function("(__vr.S.sources || []).length > 1", timeout=20000)
        D.js(pg, "void __vr.run({ cmd: 'source.switch', args: { id: 'wiz' } })")
        pg.wait_for_function("__vr.S.source.id === 'wiz' && __vr.S.nodes.length > 5 && !__vr.S.busy", timeout=40000)
        D.settle(pg)
        pg.wait_for_function("!__vr.S.moving", timeout=20000)
    quiet = (lambda pg: expect(not pg.errors, pg.errors[:3])) if wiz else D.quiet  # D.quiet does not know the request that loads the Wiz graph
    names = D.js(pg, "import('/vr/powers.js').then(m => m.SKILLS.slice(7).map(p => p.name))")
    before = D.js(pg, "hash()")

    def one(name):
        def go():
            n0 = D.js(pg, LEFT)
            quiet(pg)
            D.run(pg, "power", name=name)
            if wiz:  # a small canvas may lack what a skill needs. Then it says so
                pg.wait_for_timeout(500)
                if not D.js(pg, "__vr.S.power"):
                    why = D.said(pg)
                    expect(why, "it did not start and said nothing")
                    return f"not here: {why}"
            pg.wait_for_function("n => __vr.S.power === n", arg=name, timeout=8000)
            pg.wait_for_timeout(1200)
            pg.screenshot(path=str(D.T.SHOTS / f"tour-{name}-a-{who}.png"))
            pg.wait_for_timeout(3500)
            pg.screenshot(path=str(D.T.SHOTS / f"tour-{name}-b-{who}.png"))
            bar = D.js(pg, "(() => { const b = __vr.powers.bar(); return { text: b.text, sub: b.sub, keys: (b.keys || []).map(k => k.label.trim() + (k.off ? ' (off)' : '')) }; })()")
            expect(bar["text"] and bar["sub"], bar)
            ms = D.js(pg, "async () => { const t = []; let a = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); t.push(n - a); a = n; } return Math.round(t.sort((x, y) => x - y)[20]); }")
            D.run(pg, "power")
            pg.wait_for_function("!__vr.S.power", timeout=5000)
            D.settle(pg)
            pg.wait_for_function("!__vr.S.moving", timeout=8000)
            expect(D.js(pg, "hash()") == before, "the canvas changed")
            n1 = D.js(pg, LEFT)
            expect(n1 <= n0 + 1, f"{n1 - n0} things are left in the room")
            quiet(pg)
            return f"{bar['text']} | {bar['sub']} | {', '.join(bar['keys'])} | {ms} ms a frame"
        return go
    for n in names:
        check(f"tour, {who}: {n}", one(n), pg)
    pg.context.close()


def check_tour(b, url):
    round_(b, url, False)


def check_tour_hand(b, url):
    round_(b, url, True)


def check_schema_tour_wiz(b, url):
    """Under the name check_schema the server has two sources, and Wiz is the made-up sample."""
    round_(b, url, False, wiz=True)
