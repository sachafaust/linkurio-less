"""Every skill once, straight after each other, as somebody does who tries them all: it shows something by itself, says what it found, ends, and leaves nothing behind."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

LEFT = "() => { let n = 0; __vr.graphView; const root = __vr.hands.slots[0].grip; let s = root; while (s.parent) s = s.parent; s.traverse(() => n++); return n; }"


def round_(b, url, hand):
    who = "hand" if hand else "controller"
    pg = D.page(b, url, hand=hand)
    names = D.js(pg, "import('/vr/powers.js').then(m => m.SKILLS.slice(7).map(p => p.name))")
    before = D.js(pg, "hash()")

    def one(name):
        def go():
            n0 = D.js(pg, LEFT)
            D.run(pg, "power", name=name)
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
            D.quiet(pg)
            return f"{bar['text']} | {bar['sub']} | {', '.join(bar['keys'])} | {ms} ms a frame"
        return go
    for n in names:
        check(f"tour, {who}: {n}", one(n), pg)
    pg.context.close()


def check_tour(b, url):
    round_(b, url, False)


def check_tour_hand(b, url):
    round_(b, url, True)
