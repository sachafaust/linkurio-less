"""The evidence board: what hangs there first, judging, pinning, guessing with a string, Suggest, Keep, Clear and Undo."""
import run_vr_desk_tests as D
from run_vr2_tests import check, expect

ST = "__vr.powers.on.state()"
IN_RIG = "() => { let r = __vr.ui.group, n = -1; while (r.parent) r = r.parent; r.traverse(o => { if (o.name === 'nodes') n = o.parent.children.length; }); return n; }"


def start(pg):
    D.run(pg, "power", name="board")
    pg.wait_for_function("__vr.S.power === 'board'")
    pg.wait_for_function(f"{ST}.clock > 1.8 && {ST}.still && !__vr.S.moving", timeout=20000)


def home(pg):
    pg.wait_for_function("!__vr.S.moving && !__vr.view.to", timeout=20000)
    expect(D.js(pg, "Math.max(...__vr.S.pos.map((v, i) => Math.abs(v - __vr.S.rest[i]))) < 2e-3"), "not all are home")


def tap(pg, p, side="right"):
    D.js(pg, "([s, p]) => aim(s, ...p)", [side, p])
    pg.wait_for_timeout(200)
    D.pull(pg, side)
    pg.wait_for_timeout(150)


def drag(pg, a, b, side="right"):
    D.js(pg, "([s, p]) => aim(s, ...p)", [side, a])
    pg.wait_for_timeout(200)
    D.js(pg, "s => trigger(s, 1)", side)
    pg.wait_for_timeout(180)
    for k in range(1, 19):
        D.js(pg, "([s, p]) => aim(s, ...p)", [side, [a[c] + (b[c] - a[c]) * k / 18 for c in range(3)]])
        pg.wait_for_timeout(22)
    pg.wait_for_timeout(120)


def drop(pg, side="right"):
    D.js(pg, "s => trigger(s, 0)", side)
    pg.wait_for_timeout(350)


def spot(pg, k=0, dy=-0.03):
    return D.js(pg, "([k, dy]) => { const c = __vr.powers.on.state().cards[k]; return __vr.powers.on.at(c.x, c.y + dy); }", [k, dy])


def loose_pair(pg):
    """Two cards without a link between them."""
    s = D.js(pg, ST)
    tied = {frozenset(t) for t in s["ties"]}
    for a in s["cards"]:
        for b in s["cards"]:
            if a["id"] < b["id"] and frozenset([a["id"], b["id"]]) not in tied:
                return a["id"], b["id"]
    raise AssertionError("all of them are linked")


def free(pg, side="right"):
    i = D.js(pg, "o => { const on = new Set(__vr.powers.on.state().cards.map(c => c.i)); return __vr.pickable(o).find(i => !on.has(i)) ?? -1; }", D.T.RIGHT)
    expect(i >= 0, "no other node can be pointed at")
    return i


def check_board(b, url):
    pg = D.page(b, url)
    before, meshes = D.js(pg, "hash()"), D.js(pg, IN_RIG)

    def first():
        start(pg)
        D.shot(pg, "board-start")
        s = D.js(pg, ST)
        expect(len(s["cards"]) >= 3 and s["ties"] and all(c["state"] == "open" for c in s["cards"]), s)
        near = D.js(pg, "Math.min(...__vr.powers.on.state().cards.map(c => gap(__vr.powers.on.at(c.x, c.y), __vr.S.head || [0, 1.6, 0])))")
        expect(near > 0.8, ("too near", near))
        tap(pg, spot(pg, 0))
        tap(pg, spot(pg, 1))
        tap(pg, spot(pg, 1))
        s = D.js(pg, ST)
        expect([c["state"] for c in s["cards"][:2]] == ["proven", "out"], s["cards"][:2])
        expect("1 proven" in D.ops(pg, "power") and "1 ruled out" in D.ops(pg, "power"), D.ops(pg, "power"))
        return f"{len(s['cards'])} cards, {len(s['ties'])} strings, two of them judged"
    check("board: it starts with cards, and a press judges them", first, pg)

    def strings():
        a, b_ = loose_pair(pg)
        at = "id => __vr.powers.on.pinAt(id)"
        drag(pg, D.js(pg, at, a), D.js(pg, at, b_))
        D.shot(pg, "board-string")
        drop(pg)
        expect(len(D.js(pg, ST)["guesses"]) == 1, "no guess from pin to pin")
        n = len(D.js(pg, ST)["cards"])
        i = free(pg)
        p = D.js(pg, "nodeWorld(%d)" % i)
        drag(pg, p, D.js(pg, "__vr.powers.on.at(0, 0.38)"))
        D.shot(pg, "board-carry")
        drop(pg)
        expect(len(D.js(pg, ST)["cards"]) == n + 1, "the node does not hang on the board")
        D.T.tap_node(pg, free(pg))
        pg.wait_for_timeout(900)
        s = D.js(pg, ST)
        expect(len(s["cards"]) == n + 2, "a press on a node does not pin it")
        D.press(pg, "power", "suggest", "left")
        pg.wait_for_timeout(1200)
        D.shot(pg, "board-suggest")
        z = D.js(pg, ST)
        expect(len(z["cards"]) == n + 3 and len(z["ties"]) > len(s["ties"]), (len(z["cards"]), z["ties"]))
        D.js(pg, "__vr.run({ cmd: 'undo' })")
        pg.wait_for_timeout(300)
        expect(len(D.js(pg, ST)["cards"]) == n + 2 and D.js(pg, "__vr.S.power") == "board", "Undo does not take the card off")
        expect(D.js(pg, "hash()") == before, "the document changed")
        drag(pg, spot(pg, n + 1), [-1.2, 2.6, -1.6])  # off the board
        drop(pg)
        expect(len(D.js(pg, ST)["cards"]) == n + 1, "the card is still there")
        return "a guess from pin to pin, a node dragged, a node pressed, one suggested, one thrown away"
    check("board: strings, nodes and Suggest", strings, pg)

    def stays():
        s = D.js(pg, ST)
        D.T.rest_hands(pg)
        D.press(pg, "power", "keep", "left")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        expect(len(D.js(pg, "__vr.sel().nodes")) == len(s["cards"]), "the pinned nodes are not selected")
        home(pg)
        expect(D.js(pg, IN_RIG) == meshes, "something is left in the graph")
        start(pg)
        z = D.js(pg, ST)
        expect([(c["id"], c["state"]) for c in z["cards"]] == [(c["id"], c["state"]) for c in s["cards"]] and z["guesses"] == s["guesses"], "the board is not as it was")
        D.shot(pg, "board-again")
        D.press(pg, "power", "clear", "left")
        pg.wait_for_timeout(300)
        expect(not D.js(pg, ST)["cards"] and not D.js(pg, "localStorage.getItem('gx:vr:board')"), "it is not empty")
        D.shot(pg, "board-empty")
        D.js(pg, "__vr.run({ cmd: 'undo' })")
        pg.wait_for_timeout(300)
        expect(len(D.js(pg, ST)["cards"]) == len(s["cards"]), "Undo does not bring them back")
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        home(pg)
        expect(D.js(pg, "hash()") == before, "the document changed")
        D.quiet(pg)
        return f"{len(s['cards'])} cards are there again"
    check("board: Keep, Clear and Undo", stays, pg)
    pg.context.close()


def check_board_hands(b, url):
    pg = D.page(b, url, hand=True)

    def pinches():
        start(pg)
        tap(pg, spot(pg, 0))
        expect(D.js(pg, ST)["cards"][0]["state"] == "proven", "a pinch does not judge")
        a, b_ = loose_pair(pg)
        at = "id => __vr.powers.on.pinAt(id)"
        tap(pg, D.js(pg, at, a))
        expect(D.js(pg, ST)["arm"] == a, "the pin does not wait")
        tap(pg, D.js(pg, at, b_))
        expect(len(D.js(pg, ST)["guesses"]) == 1, "two pinches make no guess")
        n = len(D.js(pg, ST)["cards"])
        drag(pg, D.js(pg, "nodeWorld(%d)" % free(pg)), D.js(pg, "__vr.powers.on.at(0, 0.38)"))
        drop(pg)
        pg.wait_for_timeout(700)
        D.shot(pg, "board-hand")
        expect(len(D.js(pg, ST)["cards"]) == n + 1, "a node cannot be carried there")
        D.T.rest_hands(pg)
        D.press(pg, "power", "close", "left")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return "judged, guessed and pinned with pinches"
    check("board: bare hands", pinches, pg)
    pg.context.close()


def check_board_mouse(b, url):
    pg = D.page(b, url, into=False)

    def mouse():
        D.js(pg, "document.querySelector('#explore').click()")
        D.settle(pg)
        start(pg)
        D.shot(pg, "board-mouse")
        to = "p => { const v = __vr.world(0).set(...p).project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"
        p = D.js(pg, to, spot(pg, 0))
        pg.mouse.move(*p)
        pg.wait_for_timeout(150)
        pg.mouse.down()
        pg.wait_for_timeout(60)
        pg.mouse.up()
        pg.wait_for_function(f"{ST}.cards[0].state === 'proven'", timeout=5000)
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.S.power")
        D.settle(pg)
        home(pg)
        D.quiet(pg)
        return "a click judges a card"
    check("board: the mouse", mouse, pg)
    pg.context.close()
