"""What every power shares: the list, the bar in place of the dock, starting, ending, changing over, and leaving no trace."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect


def check_base(b, url):
    pg = D.page(b, url)

    def each():
        before = D.js(pg, "hash()")
        names = D.js(pg, "import('/vr/powers.js').then(m => m.POWERS.map(p => p.name))")
        D.press(pg, "strip", "powers")
        D.wait_open(pg, "powers")
        D.settle(pg)
        D.shot(pg, "power-list")
        D.press(pg, "powers", "power/" + names[0])
        pg.wait_for_function("n => __vr.S.power === n", arg=names[0])
        D.shot(pg, "power-bar")
        for n in names[1:]:  # from one straight to the next
            D.run(pg, "power", name=n)
            pg.wait_for_function("n => __vr.S.power === n", arg=n)
            pg.wait_for_timeout(300)
        expect(not D.js(pg, "__vr.ui.panel('strip').visible") and D.js(pg, "n => __vr.ui.panel('power').visible === (n !== 'globe')", names[-1]), "the dock")
        D.run(pg, "power")
        pg.wait_for_function("!__vr.S.power && __vr.ui.panel('strip').visible")
        D.settle(pg)
        expect(D.js(pg, "hash()") == before and not D.js(pg, "__vr.space.loose"), "the graph changed")
        D.quiet(pg)
        return f"{len(names)} powers, one after the other"
    check("powers: every one starts, hands over and ends without a trace", each, pg)

    def rooms():
        D.run(pg, "power", name="shockwave")
        D.run(pg, "model.open")
        pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy")
        expect(not D.js(pg, "__vr.S.power"), "it runs on in the data schema")
        D.run(pg, "model.close")
        D.settle(pg)
        return "going to the data schema ends it"
    check("powers: the data schema", rooms, pg)
    pg.context.close()


def check_empty(b, url):
    """A window that is opened on an empty canvas is the only one there: the card of the start does not hang in front of it."""
    pg = D.page(b, url)

    def alone():
        D.run(pg, "view.new")
        pg.wait_for_function("__vr.ui.panel('landing').visible")
        D.run(pg, "panel", name="queries")
        pg.wait_for_function("__vr.ui.panel('queries').visible && !__vr.ui.panel('landing').visible")
        D.shot(pg, "empty-queries")
        D.run(pg, "panel", name="queries")
        pg.wait_for_function("__vr.ui.panel('landing').visible && !__vr.ui.panel('queries').visible")
        return "the start card makes room for a window, and comes back"
    check("empty canvas: one window at a time", alone, pg)
    pg.context.close()
