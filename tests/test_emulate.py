"""The emulated Quest 2 (static/vr/emulate.js) and the labels of static/vr/help.js, on tests/vr/harness.html.

Every control of the input map is worked with the mouse and the keyboard, and has to come out of static/vr/input.js as
the intent it stands for. No headset, Neo4j or network. Needs Playwright's Chromium and .cache/test-deps/ (fetched by
`python tools/quest.py --emulate`), and is skipped without them.

    .venv/bin/python -m unittest tests.test_emulate
"""
import mimetypes
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import quest  # noqa: E402

SHOTS = ROOT / "tests" / "screenshots"


class Pages(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = self.path.split("?")[0]
        f = ROOT / "tests" / "vr" / "harness.html" if path == "/harness.html" else ROOT / "static" / path.lstrip("/")
        body = f.read_bytes() if f.is_file() else b""
        self.send_response(200 if body else 404)
        self.send_header("Content-Type", mimetypes.guess_type(str(f))[0] or "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Emulated(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        kept = quest.EMU_CACHE / quest.EMU_FILES["iwer.min.js"]["cache"]
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            raise unittest.SkipTest("Playwright is not installed") from None
        if not kept.is_file():
            raise unittest.SkipTest(f"{kept.name} is not in the cache")
        kind = type("PageGate", (quest.EmulatorGate,), {"files": {"iwer.min.js": kept.read_bytes()}})
        up, gate = quest.LocalServer(("127.0.0.1", 0), Pages), quest.LocalServer(("127.0.0.1", 0), kind)
        kind.upstream = up.server_port
        for s in (up, gate):
            threading.Thread(target=s.serve_forever, daemon=True).start()
            cls.addClassCleanup(s.shutdown)
        cls.url = f"http://localhost:{gate.server_port}/harness.html?emulate=1"
        play = sync_playwright().start()
        cls.addClassCleanup(play.stop)
        gpu = ["--use-angle=metal", "--enable-gpu"] if sys.platform == "darwin" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        cls.browser = play.chromium.launch(headless=True, args=gpu)
        cls.addClassCleanup(cls.browser.close)
        SHOTS.mkdir(exist_ok=True)

    def start(self, extra="", size=(1440, 900)):
        self.pg = self.browser.new_page(viewport={"width": size[0], "height": size[1]})
        self.addCleanup(self.pg.close)
        self.errors = []
        self.pg.on("pageerror", lambda e: self.errors.append(str(e)))
        self.pg.on("console", lambda m: self.errors.append(m.text) if m.type in ("error", "warning") else None)
        self.pg.goto(self.url + extra)
        self.until("window.__vr?.ready && !document.querySelector('.emu-card .go').disabled")
        self.pg.keyboard.press("Enter")
        self.until("__vr.presenting && __vr.sources?.length === 2")
        self.over("empty")
        self.frames(12)
        self.clear()

    def tearDown(self):
        if hasattr(self, "pg"):
            self.assertEqual(self.errors, [])

    def until(self, js, arg=None):
        self.pg.wait_for_function(js, arg=arg, polling=100, timeout=15000)

    def frames(self, n=8):
        self.until("f => __emulate.state.frames >= f", self.pg.evaluate("__emulate.state.frames") + n)

    def clear(self):
        self.pg.evaluate("__vr.log.length = __vr.raw.length = 0")

    def over(self, name, dx=0, dy=0):
        if name == "empty":
            self.xy = (700, 200)
        else:
            self.xy = self.pg.evaluate("""async name => { const T = await import('three'), d = __emulate.device, c = new T.PerspectiveCamera(d.fovy * 180 / Math.PI, innerWidth / innerHeight, .1, 50);
              c.position.copy(d.position); c.quaternion.copy(d.quaternion); c.updateMatrixWorld(); const v = new T.Vector3(...__vr.at(name)).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }""", name)
        self.pg.mouse.move(self.xy[0] + dx, self.xy[1] + dy)
        self.frames()

    def drag(self, dx, dy=0):
        self.pg.mouse.move(self.xy[0] + dx, self.xy[1] + dy, steps=10)
        self.frames()

    def tap(self, key, ms=80):
        self.pg.keyboard.down(key)
        self.pg.wait_for_timeout(ms)
        self.pg.keyboard.up(key)
        self.frames()

    def said(self, kind, **want):
        """The intents of one type whose fields are as given."""
        return [i for i in self.pg.evaluate("__vr.log") if i["type"] == kind and all(i.get(k) == v for k, v in want.items())]

    def one(self, kind, **want):
        got = self.said(kind, **want)
        self.assertEqual(len(got), 1, (kind, want, [(i["type"], i.get("hand"), i.get("key"), i.get("verb"), i.get("phase")) for i in self.pg.evaluate("__vr.log") if i["type"] not in ("hover", "settle", "dwell")]))
        return got[0]

    # ---------- controllers
    def test_face_buttons_tap_and_hold(self):
        self.start()
        for key, hand, kind in (("1", "right", "menu"), ("2", "right", "close"), ("b", "right", "close"), ("3", "left", "undo"), ("x", "left", "undo"), ("4", "left", "redo"), ("y", "left", "redo"), ("5", "right", "locate"), ("6", "left", "minimap")):
            self.clear()
            self.tap(key)
            self.one(kind, hand=hand)
        self.clear()
        self.tap("4", 700)
        self.one("commands", hand="left")
        self.assertEqual(self.said("redo"), [])
        self.clear()
        self.pg.keyboard.down("3")
        self.pg.wait_for_timeout(600)
        self.pg.mouse.move(500, 200, steps=8)
        self.frames()
        self.pg.keyboard.up("3")
        self.frames()
        self.assertLess(self.one("history", phase="end")["steps"], 0)
        self.assertEqual(self.said("undo"), [])

    def test_trigger_taps_drags_and_modifiers(self):
        self.start()
        self.over("near")
        self.pg.mouse.click(*self.xy)
        self.frames(12)
        self.assertEqual(self.one("tap", key="node/near")["count"], 1)
        self.pg.wait_for_timeout(500)
        self.clear()
        self.pg.mouse.dblclick(*self.xy, delay=30)
        self.frames(16)
        self.assertEqual([i["count"] for i in self.said("tap", key="node/near")], [1, 2])
        self.pg.wait_for_timeout(500)
        for key, field in (("1", "add"), ("2", "near")):
            self.clear()
            self.pg.keyboard.down(key)
            self.pg.wait_for_timeout(120)
            self.pg.mouse.click(*self.xy)
            self.frames(12)
            self.pg.keyboard.up(key)
            self.frames()
            self.assertTrue(self.one("tap", key="node/near")[field])
            self.assertEqual(self.said("menu") + self.said("close"), [])
        for key, stroke in (("1", "node"), ("2", "edge")):
            self.over("empty")
            self.clear()
            self.pg.keyboard.down(key)
            self.pg.mouse.down()
            self.frames(12)
            self.drag(160, 60)
            self.pg.mouse.up()
            self.pg.keyboard.up(key)
            self.frames()
            self.assertEqual(self.one("drag", verb="stroke", phase="end")["stroke"], stroke)

    def test_light_squeeze_is_a_peek_and_no_press(self):
        self.start()
        self.over("near")
        self.clear()
        self.tap("p", 300)
        self.assertEqual([i["on"] for i in self.said("peek", key="node/near")], [True, False])
        self.assertEqual(self.pg.evaluate("__vr.raw"), [])

    def test_grips_one_the_other_and_both(self):
        self.start()

        def move(x):  # a grip counts when the hand moves
            self.pg.mouse.move(x, 330, steps=6)
            self.frames()
        move(760)
        self.clear()
        self.pg.keyboard.down("Shift")
        self.frames()
        self.pg.keyboard.up("Shift")
        self.frames()
        self.assertEqual(self.pg.evaluate("__vr.log.filter(i => i.type === 'drag').length"), 0, "a grip that does not move")
        self.clear()
        self.pg.keyboard.down("Shift")
        self.frames()
        move(900)
        self.pg.keyboard.up("Shift")
        self.frames()
        self.one("drag", verb="carry", phase="end", hand="right")
        move(760)
        self.clear()
        self.pg.mouse.down(button="right")
        self.frames()
        self.pg.keyboard.down("g")
        self.frames()
        move(900)
        self.pg.mouse.up(button="right")
        self.pg.keyboard.up("g")
        self.frames()
        self.one("drag", verb="both", phase="start")
        move(760)
        self.clear()
        self.pg.keyboard.down("Space")
        self.frames()
        move(1000)
        self.pg.keyboard.up("Space")
        self.frames()
        self.one("drag", verb="both", phase="start")

    def test_both_sticks_both_ways(self):
        self.start()
        for wheel, alt, verb, sign in ((-120, False, "zoom", ("y", -1)), (120, False, "zoom", ("y", 1)), (120, True, "turn", ("x", 1))):
            self.clear()
            if alt:
                self.pg.keyboard.down("Alt")
            self.pg.mouse.wheel(0, wheel)
            self.until("__emulate.state.wheel.every(v => !v)")
            self.frames()
            if alt:
                self.pg.keyboard.up("Alt")
            self.one("stick", verb=verb, phase="start", hand="right")
            self.one("stick", verb=verb, phase="end")
            self.assertTrue(all(i[sign[0]] * sign[1] > 0 for i in self.said("stick", phase="move")))
        for key, axis, sign in (("i", "y", -1), ("k", "y", 1), ("j", "x", -1), ("l", "x", 1)):
            self.clear()
            self.tap(key, 200)
            self.assertGreater(self.one("stick", verb="pan", phase="start", hand="left")[axis] * sign, 0)
            self.one("stick", verb="pan", phase="end")

    def test_the_mouse_takes_the_other_hand(self):
        self.start()
        self.pg.keyboard.press("Tab")
        self.over("mid")
        self.assertIn("left controller", self.pg.locator(".emu-now").inner_text())
        self.clear()
        self.pg.mouse.down()                                     # the off trigger, held still, opens a menu
        self.pg.wait_for_timeout(900)
        self.pg.mouse.up()
        self.frames()
        self.assertEqual(self.one("menu", key="node/mid")["hand"], "left")
        self.pg.keyboard.press("Tab")
        self.over("near")
        self.clear()
        self.pg.mouse.down()                                     # the right hand keeps its node while the left one turns the graph
        self.frames(12)
        self.drag(60)
        self.pg.keyboard.press("Tab")
        self.over("empty")
        self.pg.keyboard.down("Shift")
        self.frames()
        self.drag(120)
        self.assertEqual(self.said("drag", verb="node", phase="end"), [])
        self.pg.keyboard.up("Shift")
        self.pg.mouse.up()
        self.frames()
        self.one("drag", verb="carry", phase="end", hand="left")
        self.one("drag", verb="node", phase="end", hand="right")

    def test_tracking_loss_short_long_and_asleep(self):
        self.start()
        self.over("near")
        self.clear()
        self.pg.mouse.down()
        self.frames(12)
        self.drag(80)
        self.pg.evaluate("__emulate.setLost('right', true)")
        self.until("__vr.sources.find(s => s.hand === 'right').tracked === false")
        self.pg.evaluate("__emulate.setLost('right', false)")
        self.frames()
        self.assertEqual(self.said("drag", phase="cancel"), [])
        self.pg.keyboard.down("t")
        self.pg.wait_for_timeout(500)
        self.assertEqual(self.one("drag", verb="node", phase="cancel")["why"], "lost")
        self.assertIn("out of sight", self.pg.locator(".emu-now").inner_text())
        self.pg.keyboard.up("t")
        self.pg.mouse.up()
        self.frames()
        self.pg.keyboard.press("0")
        self.until("__vr.sources.length === 1")
        self.clear()
        self.tap("1")
        self.one("menu", hand="right")
        self.pg.keyboard.press("0")
        self.until("__vr.sources.length === 2")

    def test_the_system_menu_cancels_and_comes_back(self):
        self.start()
        self.over("near")
        self.clear()
        self.pg.mouse.down()
        self.frames(12)
        self.drag(80)
        self.pg.keyboard.press("m")
        self.until("__vr.raw.some(r => r[1] === 'visible-blurred')")
        self.frames()
        self.assertEqual(self.one("drag", verb="node", phase="cancel")["why"], "blur")
        self.pg.mouse.up()
        self.pg.keyboard.press("m")
        self.until("__vr.sources.length === 2")
        self.frames(12)
        self.clear()
        self.tap("3")
        self.one("undo")

    # ---------- bare hands
    def bare(self, extra=""):
        self.start(extra)
        self.pg.keyboard.press("f")
        self.until("__vr.sources.length === 2 && __vr.sources.every(s => s.kind === 'hand' && s.joints)")
        self.frames(20)
        self.clear()

    def test_swap_between_controllers_and_hands(self):
        self.start()
        self.pg.keyboard.press("f")
        self.until("__vr.sources.length === 2 && __vr.sources.every(s => s.kind === 'hand')")
        self.frames()
        self.assertEqual(len(self.said("source", event="swap")), 2)
        self.tap("1")
        self.assertIn("no buttons", self.pg.locator(".emu-bar").inner_text())
        self.pg.keyboard.press("f")
        self.until("__vr.sources.length === 2 && __vr.sources.every(s => s.kind === 'controller')")
        self.pg.evaluate("__emulate.setKind('left', 'hand')")
        self.until("__vr.sources.map(s => s.kind).sort().join() === 'controller,hand'")

    def test_pinch_double_pinch_and_hold(self):
        self.bare()
        self.over("near")
        self.pg.wait_for_timeout(200)
        self.pg.mouse.dblclick(*self.xy, delay=40)
        self.pg.wait_for_timeout(700)
        self.assertEqual([i["count"] for i in self.said("tap", key="node/near")], [1, 2])
        self.clear()
        self.pg.mouse.down()
        self.pg.wait_for_timeout(1000)
        self.pg.mouse.up()
        self.frames(12)
        self.one("menu", key="node/near")
        self.clear()
        self.pg.mouse.down()
        self.frames(14)
        self.drag(130)
        self.pg.mouse.up()
        self.frames(14)
        self.one("drag", verb="node", phase="end")

    def test_the_other_hand_holds_a_pinch(self):
        self.bare()
        self.over("near")
        self.pg.wait_for_timeout(200)
        self.pg.keyboard.down("c")
        self.pg.wait_for_timeout(900)
        self.assertEqual(self.said("menu"), [], "a pinch held on empty space opens no menu")
        self.pg.mouse.click(*self.xy)
        self.pg.wait_for_timeout(500)
        self.assertTrue(self.one("tap", key="node/near")["add"])
        self.over("empty")
        self.pg.wait_for_timeout(200)
        self.pg.mouse.down()
        self.frames(16)
        self.drag(150)
        self.pg.mouse.up()
        self.pg.keyboard.up("c")
        self.frames(14)
        self.one("drag", verb="both", phase="start")

    def test_reaching_out_to_pinch_and_to_poke(self):
        self.bare()
        self.pg.keyboard.press("n")
        self.over("near")
        self.pg.wait_for_timeout(300)
        self.pg.mouse.click(*self.xy)
        self.pg.wait_for_timeout(400)
        self.assertEqual(self.one("tap", key="node/near")["via"], "near")
        self.over("keys")
        self.pg.wait_for_timeout(400)
        self.clear()
        self.pg.mouse.click(*self.xy, delay=120)
        self.pg.wait_for_timeout(300)
        self.assertEqual(self.one("tap", key="panel/keys/a")["via"], "poke")
        self.assertEqual(self.pg.evaluate("__vr.raw"), [], "a poke is no pinch")
        self.clear()
        self.pg.keyboard.down("p")                               # a finger that rests on the panel and slides scrolls it
        self.pg.wait_for_timeout(300)
        self.drag(50, 20)
        self.pg.keyboard.up("p")
        self.frames(14)
        self.one("drag", verb="scroll", phase="end", via="poke")
        self.assertEqual(self.said("tap"), [])
        self.over("far")
        self.pg.wait_for_timeout(300)
        self.assertIn("Out of reach", self.pg.locator(".emu-now").inner_text())

    def test_swipes_only_with_the_probe(self):
        self.bare("&micro")
        for key, verb, by in (("j", "walk", -1), ("l", "walk", 1)):
            self.clear()
            self.tap(key)
            self.frames(12)
            self.assertEqual(self.one("step", hand="left")["by"], by)
            self.assertEqual(self.one("step")["verb"], verb)
        self.clear()
        self.tap("6")
        self.frames(12)
        self.one("commands", hand="left")
        self.clear()
        self.pg.mouse.wheel(0, -200)
        self.frames(16)
        self.assertGreater(self.one("step", verb="zoom")["by"], 1)

    # ---------- the card, typing, labels
    def test_the_card_lights_up_and_follows_the_hands(self):
        self.start()
        self.pg.keyboard.press("h")
        card = self.pg.locator(".emu-help")
        self.pg.keyboard.down("1")
        self.assertEqual(card.locator("kbd.lit").all_inner_texts(), ["1"])
        self.pg.keyboard.up("1")
        self.assertEqual(card.locator("kbd.lit").count(), 0)
        self.assertNotIn("reach out", card.inner_text())
        box = card.bounding_box()
        self.assertGreater(box["y"], 0)
        self.assertLessEqual(card.evaluate("e => e.scrollHeight - e.clientHeight"), 0, "the card is cut off")
        self.pg.keyboard.press("f")
        self.assertIn("reach out", card.inner_text())
        self.assertNotIn("grip", card.inner_text())
        self.assertLessEqual(card.evaluate("e => e.scrollHeight - e.clientHeight"), 0, "the card is cut off")

    def test_every_key_on_the_card_does_something(self):
        self.start()
        used = self.pg.evaluate("fetch('/vr/emulate.js').then(r => r.text())")
        codes = set(__import__("re").findall(r"\['[^']+'((?:, '(?:Key|Digit|Arrow)\w+')+)\]", used))
        for code in {c.strip(" '") for group in codes for c in group.split(",") if c.strip()}:
            self.assertGreater(used.count(f"'{code}'") + used.count(f"{code}:"), 1, code)

    def test_typing_goes_to_the_open_field(self):
        self.start()
        self.pg.evaluate("__vr.field = true")
        self.pg.keyboard.type("ax1")
        self.frames()
        self.assertEqual(self.pg.evaluate("__vr.typed"), "ax1")
        self.assertEqual(self.said("menu") + self.said("undo"), [])
        self.pg.keyboard.press("Escape")
        self.tap("3")
        self.one("undo")

    def labels(self):
        return self.pg.evaluate("__vr.labels.state().map(s => s && ({ hand: s.hand, shown: s.shown, key: s.key, uploads: s.uploads, held: s.tags.filter(t => t.held).map(t => t.control) }))")

    def test_labels_say_what_a_press_would_do(self):
        self.start()
        self.pg.keyboard.down("o")
        self.over("near")
        self.pg.wait_for_timeout(400)
        right = next(s for s in self.labels() if s["hand"] == "right")
        self.assertTrue(right["shown"])
        self.assertIn("trigger:Select, drag to move", right["key"])
        self.pg.keyboard.down("1")
        self.pg.wait_for_timeout(300)
        right = next(s for s in self.labels() if s["hand"] == "right")
        self.assertEqual(right["held"], ["primary"])
        self.assertIn("trigger:+ select", right["key"])
        self.pg.screenshot(path=str(SHOTS / "emu-labels.png"))
        self.pg.keyboard.up("1")
        self.pg.wait_for_timeout(300)
        before = self.labels()
        self.frames(40)
        self.assertEqual([s["uploads"] for s in self.labels()], [s["uploads"] for s in before], "a label is painted although nothing changed")
        shown = self.pg.evaluate("__vr.calls")
        self.pg.evaluate("__vr.labelOptions = { on: false }")
        self.pg.wait_for_timeout(400)
        self.assertEqual(shown - self.pg.evaluate("__vr.calls"), 4, "one draw call for each hand and eye")

    def test_labels_come_and_go(self):
        self.start()
        self.pg.evaluate("__vr.labelOptions = { firstSession: false }")
        self.pg.wait_for_timeout(500)
        self.assertEqual([s["shown"] for s in self.labels()], [False, False])
        self.pg.keyboard.down("2")                               # B held: its hand says what it adds
        self.pg.wait_for_timeout(400)
        self.assertEqual({s["hand"]: s["shown"] for s in self.labels()}, {"left": False, "right": True})
        self.pg.keyboard.up("2")
        self.pg.wait_for_timeout(500)
        self.assertEqual([s["shown"] for s in self.labels()], [False, False])
        self.pg.evaluate("() => { const h = __emulate.device; __vr.labelOptions = { firstSession: false, call: { control: 'primary', hand: 'left' } }; }")
        self.pg.wait_for_timeout(400)
        self.assertEqual({s["hand"]: s["shown"] for s in self.labels()}, {"left": True, "right": False})
        self.pg.evaluate("__vr.labelOptions = { firstSession: false, open: true }")
        self.pg.wait_for_timeout(400)
        self.assertEqual([s["shown"] for s in self.labels()], [True, True])
        self.pg.evaluate("__vr.labelOptions = { firstSession: false }")
        self.pg.keyboard.press("f")                              # a swap shows the new moves for two seconds
        self.until("__vr.sources.length === 2 && __vr.labels.state().every(s => s?.kind === 'hand' && s.shown)")
        self.pg.wait_for_timeout(2600)
        self.assertEqual([s["shown"] for s in self.labels()], [False, False])

    def test_labels_when_looked_at_and_in_the_first_two_minutes(self):
        self.start()
        got = self.pg.evaluate("""async () => { const T = await import('three'), scene = new T.Scene(), at = new T.Object3D(), out = []; scene.add(at);
          const l = __vr.help.createLabels({ scene, input: { describe: () => [{ control: 'trigger', label: 'Select', held: false, off: false }] } }), head = { pos: new T.Vector3(), quat: new T.Quaternion() };
          l.attach(0, { id: 0, kind: 'controller', hand: 'right', at }); let now = 1000;
          const look = (deg, m, firstSession = false, skip = 100) => { const a = deg * Math.PI / 180; at.position.set(Math.sin(a) * m, 0, -Math.cos(a) * m); at.updateMatrixWorld(); now += skip; l.update(0.5, { now, ctx: {}, head, firstSession }); out.push(l.state()[0].shown); };
          look(19, 0.4); look(24, 0.5); look(27, 0.4); look(24, 0.4); look(10, 0.5); look(10, 0.44);   // a little more is allowed once they are on
          look(60, 0.4, true); look(60, 0.4, true, 121000); look(60, 0.4); return out; }""")
        self.assertEqual(got, [True, True, False, False, False, True, True, False, False])


if __name__ == "__main__":
    unittest.main(verbosity=1)
