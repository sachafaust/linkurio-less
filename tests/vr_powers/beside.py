"""The bars stay alive while a window is open that only offers something, in the graph and in the data schema."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect


def use(b, url, hand):
    pg, who = D.page(b, url, hand=hand), "hand" if hand else "controller"

    def bars():
        D.run(pg, "model.open")
        D.settle(pg)
        D.dialog(pg, "powers")
        D.settle(pg)
        D.press(pg, "model-dock", "fit")
        expect(D.js(pg, "__vr.ui.dialog()") == "powers", "Fit closed the window")
        D.press(pg, "model-dock", "shot")
        pg.wait_for_function("__vr.ui.dialog() === 'shot'", timeout=15000)
        D.press(pg, "shot", "close")
        pg.wait_for_timeout(300)
        expect(D.js(pg, "__vr.ui.dialog()") == "powers", "the window did not wait for the picture")
        D.press(pg, "model-dock", "layout")
        pg.wait_for_function("__vr.ui.dialog() === null", timeout=5000)
        D.wait_open(pg, "model-layouts")
        D.run(pg, "model.close")
        D.settle(pg)
        D.press(pg, "strip", "powers")
        pg.wait_for_function("__vr.ui.dialog() === 'powers'", timeout=5000)
        D.press(pg, "strip", "powers")
        pg.wait_for_function("__vr.ui.dialog() === null", timeout=5000)
        D.quiet(pg)
        return "Fit and the camera keep the window, Layout takes its place, and its own key closes it"
    check(f"bars beside a window by {who}", bars, pg)
    pg.context.close()


def check_controller(b, url):
    use(b, url, False)


def check_hand(b, url):
    use(b, url, True)
