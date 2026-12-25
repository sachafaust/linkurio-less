"""Headless tests for the VR page (static/vr.html) on an emulated Quest 2.

Needs the running fixture Neo4j, like run_ui_tests.py, and Playwright's Chromium. The headset is
emulated by IWER 2.10.0 (MIT), which is not in the repo. Fetch it once into the gitignored cache:

    npm pack iwer@2.10.0 && tar xzf iwer-2.10.0.tgz
    mkdir -p .cache/test-deps && cp package/build/iwer.min.js .cache/test-deps/iwer-2.10.0.min.js

This proves logic and picture, not frame rate or comfort. Those need the real headset.
Captures go to tests/screenshots/ (gitignored).
"""
import hashlib
import os
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
IWER = ROOT / ".cache" / "test-deps" / "iwer-2.10.0.min.js"
IWER_SHA256 = "fa686037e908e1434cb24db9d9a1facf56018f0f2e3acab8438dd0779786c1f7"
SHOTS = ROOT / "tests" / "screenshots"
RESULTS = []
SETUP = """
delete Navigator.prototype.xr;
window.dev = new IWER.XRDevice(IWER.metaQuest2); dev.installRuntime();
"""
# Aim an emulated controller or hand at a world point, from a fixed place beside the head.
AIM = """
window.aim = (side, x, y, z) => {
  const o = dev.primaryInputMode === 'hand' ? dev.hands[side] : dev.controllers[side];
  const p = o.position, d = [x - p.x, y - p.y, z - p.z], n = Math.hypot(...d);
  const yaw = Math.atan2(-d[0], -d[2]), pitch = Math.asin(d[1] / n);
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  o.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
};
window.nodeWorld = i => { const T = window.__vr.world(i); return [T.x, T.y, T.z]; };
"""


def check(name, fn):
    t0 = time.time()
    try:
        detail = fn()
        RESULTS.append((name, True))
        print(f"PASS {name}: {detail} ({time.time() - t0:.1f}s)", flush=True)
    except Exception as e:  # noqa: BLE001
        RESULTS.append((name, False))
        print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
        traceback.print_exc(limit=2)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    if not IWER.is_file():
        print(f"SKIP: {IWER.relative_to(ROOT)} is missing. The top of this file says how to fetch it.")
        return 2
    if hashlib.sha256(IWER.read_bytes()).hexdigest() != IWER_SHA256:
        print("FAIL: the IWER copy does not match its pinned hash")
        return 1
    SHOTS.mkdir(parents=True, exist_ok=True)
    folder, port = Path(tempfile.mkdtemp(prefix="gx-vr-")), free_port()
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
           "GX_CONFIG": str(folder / "gx.local.json"), "GX_CACHE_DIR": str(folder / "cache")}
    env.pop("GX_QUERIES", None)
    log = open(folder / "server.log", "w")
    srv = subprocess.Popen([sys.executable, str(ROOT / "server.py")], env=env, stdout=log, stderr=subprocess.STDOUT)
    url = f"http://localhost:{port}/vr.html"
    try:
        for _ in range(60):  # a slow reverse DNS lookup of 127.0.0.1 can hold the server back for 40 s
            try:
                urllib.request.urlopen(url, timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            run(b, url)
            b.close()
    finally:
        srv.terminate()
        srv.wait(timeout=10)
    ok = sum(r[1] for r in RESULTS)
    print(f"\n{ok}/{len(RESULTS)} passed")
    return 0 if ok == len(RESULTS) else 1


def new_page(b, url, xr=True, touch=False, block=None):
    ctx = b.new_context(viewport={"width": 1280, "height": 670}, has_touch=touch)
    if xr:
        ctx.add_init_script(IWER.read_text())
        ctx.add_init_script(SETUP)
    ctx.add_init_script(AIM)
    pg = ctx.new_page()
    pg.errors = []
    # IWER replaces requestAnimationFrame, which Playwright polls on by default.
    wait = pg.wait_for_function
    pg.wait_for_function = lambda js, **kw: wait(js, polling=100, **kw)
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.on("console", lambda m: pg.errors.append(m.text) if m.type == "error" else None)
    if block:
        block(pg)
    pg.goto(url)
    return pg


def ready(pg):
    pg.wait_for_function("window.__vr.ready && !window.__vr.S.busy", timeout=60000)
    settle(pg)


def settle(pg):
    pg.wait_for_function("!window.__vr.S.anim && !window.__vr.S.busy && window.__vr.view.yawTo === null", timeout=60000)
    pg.wait_for_timeout(350)


def pull(pg, side="right", hold=250):
    """One click: trigger for a controller, pinch for a hand."""
    js = "([s,v]) => dev.primaryInputMode === 'hand' ? dev.hands[s].updatePinchValue(v) : dev.controllers[s].updateButtonValue('trigger', v)"
    pg.evaluate(js, [side, 1]); pg.wait_for_timeout(hold)
    pg.evaluate(js, [side, 0]); pg.wait_for_timeout(hold)


def aim_button(pg, panel, bid, side="right"):
    pg.wait_for_function("([p,b]) => window.__vr.buttonAt(p,b)", arg=[panel, bid], timeout=15000)
    pg.evaluate("([s,p,b]) => { const w = window.__vr.buttonAt(p,b); aim(s, w.x, w.y, w.z); }", [side, panel, bid])
    pg.wait_for_timeout(300)


def press(pg, panel, bid, side="right"):
    aim_button(pg, panel, bid, side)
    pull(pg, side)


def nodes(pg):
    return pg.evaluate("window.__vr.S.nodes.length")


def expect(cond, msg):
    if not cond:
        raise AssertionError(msg)


def run(b, url):
    pg = new_page(b, url)
    ready(pg)
    pg.screenshot(path=str(SHOTS / "vr-01-flat.png"))

    def first():
        n = pg.evaluate("({n:__vr.S.nodes.length, e:__vr.S.raw.length, sel:__vr.S.nodes[__vr.S.selected].props.id, enter:!document.querySelector('#enter').hidden})")
        expect(n == {"n": 164, "e": 327, "sel": "000000000000", "enter": True}, n)
        return n
    check("the flat page already shows the AWS graph", first)

    def finite():
        r = pg.evaluate("""() => { const S = __vr.S, p = S.pos; let gap = 9; for (let i=0;i<S.nodes.length;i++) for (let j=0;j<i;j++) gap = Math.min(gap, Math.hypot(p[i*3]-p[j*3],p[i*3+1]-p[j*3+1],p[i*3+2]-p[j*3+2]));
          return {ok: p.every(Number.isFinite), gap}; }""")
        expect(r["ok"] and r["gap"] > 0.012, r)
        return f"nearest pair {r['gap'] * 100:.1f} cm"
    check("layout is finite and nodes do not touch", finite)

    def enter():
        pg.mouse.click(400, 300)  # anywhere on the picture, not on the button
        pg.wait_for_function("window.__vr.presenting", timeout=20000)
        pg.evaluate("dev.controllers.right.position.set(0.2, 1.3, -0.3); dev.controllers.left.position.set(-0.2, 1.3, -0.3)")
        settle(pg); pg.wait_for_timeout(800)
        pg.screenshot(path=str(SHOTS / "vr-02-immersive.png"))
        return "one press anywhere"
    check("one press anywhere enters VR", enter)

    def pick():
        i = pg.evaluate("__vr.pickable()")
        pg.evaluate("i => aim('right', ...nodeWorld(i))", i); pg.wait_for_timeout(400)
        pull(pg)
        got = pg.evaluate("__vr.S.selected")
        expect(got == i, f"aimed at {i}, selected {got}")
        pg.screenshot(path=str(SHOTS / "vr-03-selected.png"))
        return pg.evaluate("__vr.S.nodes[__vr.S.selected].category")
    check("controller: point and trigger selects that node", pick)

    def drag():
        before = pg.evaluate("[__vr.view.yaw, __vr.S.selected]")
        pg.evaluate("dev.controllers.right.quaternion.set(0,0,0,1); aim('right', 0, 1.55, -1.5)"); pg.wait_for_timeout(200)
        pg.evaluate("dev.controllers.right.updateButtonValue('trigger',1)"); pg.wait_for_timeout(200)
        for k in range(8):
            pg.evaluate("k => dev.controllers.right.position.set(0.2 + k*0.02, 1.3, -0.3)", k + 1); pg.wait_for_timeout(60)
        pg.evaluate("dev.controllers.right.updateButtonValue('trigger',0)"); pg.wait_for_timeout(300)
        after = pg.evaluate("[__vr.view.yaw, __vr.S.selected]")
        pg.evaluate("dev.controllers.right.position.set(0.2, 1.3, -0.3); __vr.view.spin = 0")
        expect(after[0] - before[0] > 0.4 and after[1] == before[1], (before, after))
        return f"turned {after[0] - before[0]:.2f} rad, selection kept"
    check("hold and move turns the graph and is not a click", drag)

    def two():
        s0 = pg.evaluate("__vr.view.scale")
        for s, x in (("left", -0.1), ("right", 0.1)):
            pg.evaluate("([s,x]) => { dev.controllers[s].position.set(x,1.3,-0.3); aim(s, x, 1.55, -1.5); }", [s, x])
        pg.wait_for_timeout(200)
        for s in ("left", "right"):
            pg.evaluate("s => dev.controllers[s].updateButtonValue('squeeze',1)", s)
        pg.wait_for_timeout(200)
        for k in range(8):
            pg.evaluate("k => { dev.controllers.left.position.set(-0.1-k*0.01,1.3,-0.3); dev.controllers.right.position.set(0.1+k*0.01,1.3,-0.3); }", k + 1); pg.wait_for_timeout(60)
        for s in ("left", "right"):
            pg.evaluate("s => dev.controllers[s].updateButtonValue('squeeze',0)", s)
        pg.wait_for_timeout(200)
        v = pg.evaluate("({s:__vr.view.scale, d:__vr.view.pos.length()})")
        expect(v["s"] > s0 * 1.3 and v["d"] >= 0.5 * v["s"] + 0.39, v)
        return v
    check("two hands scale the graph and it stays off the face", two)

    def lost():
        pg.evaluate("aim('right', 0, 1.55, -1.5); dev.controllers.right.updateButtonValue('trigger',1)"); pg.wait_for_timeout(150)
        pg.evaluate("dev.controllers.right.position.set(0.25,1.3,-0.3)"); pg.wait_for_timeout(150)
        y0 = pg.evaluate("__vr.view.yaw")
        pg.evaluate("dev.controllers.right.connected = false"); pg.wait_for_timeout(200)
        pg.evaluate("dev.controllers.right.position.set(-0.5,1.6,-0.1); dev.controllers.right.connected = true"); pg.wait_for_timeout(300)
        pg.evaluate("dev.controllers.right.updateButtonValue('trigger',0)"); pg.wait_for_timeout(200)
        y1 = pg.evaluate("__vr.view.yaw"); pg.evaluate("dev.controllers.right.position.set(0.2,1.3,-0.3); __vr.view.spin=0")
        expect(abs(y1 - y0) < 0.5, (y0, y1))
        return f"moved {y1 - y0:.3f} rad"
    check("losing a controller mid-grab does not fling the graph", lost)

    def panels():
        press(pg, "dock", "Reset view"); settle(pg)
        expect(abs(pg.evaluate("__vr.view.scale") - 1) < 1e-6, "not reset")
        press(pg, "dock", "okta"); settle(pg)
        expect(pg.evaluate("__vr.S.scene") == "okta" and nodes(pg) == 99, nodes(pg))
        press(pg, "dock", "Undo"); settle(pg)
        expect(pg.evaluate("__vr.S.scene") == "aws" and nodes(pg) == 164, nodes(pg))
        return "reset, scene, undo"
    check("dock buttons work", panels)

    def grow():
        i = pg.evaluate("__vr.S.nodes.findIndex((n,i) => __vr.hidden(i) > 5)")
        pg.evaluate("i => { if (__vr.S.selected !== i) __vr.select(i); }", i); pg.wait_for_timeout(300)
        n0, a = nodes(pg), pg.evaluate("i => __vr.S.nodes[i].id", i)
        press(pg, "info", "expand"); pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n0, timeout=20000); settle(pg)
        pg.screenshot(path=str(SHOTS / "vr-04-expanded.png"))
        n1 = nodes(pg); expect(pg.evaluate("i => __vr.S.nodes[i].id", i) == a, "order changed")
        press(pg, "dock", "Undo"); settle(pg); expect(nodes(pg) == n0, nodes(pg))
        return f"{n0} -> {n1} -> {n0}"
    check("expand from the details panel, then undo", grow)

    def race():
        import re as _re
        pg.route(_re.compile("/api/expand"), lambda r: (time.sleep(1.5), r.continue_()))
        i = pg.evaluate("__vr.S.nodes.findIndex((n,i) => __vr.hidden(i) > 5)")
        pg.evaluate("i => { if (__vr.S.selected !== i) __vr.select(i); }", i); pg.wait_for_timeout(300)
        n0 = nodes(pg); press(pg, "info", "expand")
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 1)"); pg.wait_for_timeout(150)
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 0)")
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n0, timeout=20000); settle(pg); pg.unroute(_re.compile("/api/expand"))
        expect(pg.evaluate("__vr.S.shown.every(Number.isFinite)"), "positions became NaN")
        press(pg, "dock", "Undo"); settle(pg); expect(nodes(pg) == n0, nodes(pg))
        press(pg, "dock", "Search"); press(pg, "dock", "github"); settle(pg)
        expect(not pg.evaluate("__vr.finderOpen()") and nodes(pg) == 66, "search stayed open"); press(pg, "dock", "Undo"); settle(pg)
        return "undo during expand is safe, a scene closes search"
    check("impatient presses", race)

    def hands():
        pg.evaluate("dev.primaryInputMode = 'hand'; dev.hands.right.position.set(0.2,1.3,-0.3); dev.hands.left.position.set(-0.2,1.3,-0.3)"); pg.wait_for_timeout(600)
        press(pg, "dock", "Search"); pg.wait_for_function("__vr.finderOpen()", timeout=5000)
        for ch in "homer":
            press(pg, "finder", "k" + ch)
        pg.wait_for_function("__vr.buttonAt('finder','r0')", timeout=15000); pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "vr-05-search-hands.png"))
        press(pg, "finder", "r0"); pg.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000); settle(pg)
        pg.screenshot(path=str(SHOTS / "vr-06-search-result.png"))
        return pg.evaluate("[__vr.S.nodes[__vr.S.selected].category, __vr.S.nodes.length]")
    check("hands: pinch types a search and opens a result", hands)

    def handpick():
        press(pg, "dock", "homer"); settle(pg); i = pg.evaluate("__vr.pickable()")
        pg.evaluate("i => aim('right', ...nodeWorld(i))", i); pg.wait_for_timeout(500); pull(pg)
        expect(pg.evaluate("__vr.S.selected") == i, "wrong node")
        return "pinch selects"
    check("hands: pinch selects a node", handpick)

    def cost():
        out = {}
        for sc, n, e in (("homer", 50, 93), ("github", 66, 136), ("containers", 69, 225), ("keycloak", 149, 528), ("aws", 164, 327)):
            press(pg, "dock", sc) if pg.evaluate("__vr.S.scene") != sc else None
            pg.wait_for_function("s => __vr.S.scene === s", arg=sc, timeout=20000); settle(pg)
            got = pg.evaluate("[__vr.S.nodes.length, __vr.S.raw.length, __vr.stats.draws, __vr.stats.tris]")
            expect(got[:2] == [n, e], (sc, got)); expect(got[2] <= 130 and got[3] < 500000, (sc, got)); out[sc] = got[2:]
            pg.screenshot(path=str(SHOTS / f"vr-scene-{sc}.png"))
        return out
    check("every scene loads whole, within the draw budget", cost)

    def leave():
        pg.evaluate("dev.primaryInputMode = 'controller'"); pg.wait_for_timeout(400)
        n = nodes(pg); press(pg, "dock", "Exit VR"); pg.wait_for_function("!__vr.presenting", timeout=10000); pg.wait_for_timeout(600)
        pg.screenshot(path=str(SHOTS / "vr-07-after-exit.png")); expect(nodes(pg) == n, "lost the graph")
        pg.mouse.click(400, 300); pg.wait_for_function("__vr.presenting", timeout=20000); settle(pg); expect(nodes(pg) == n, "lost the graph")
        return "graph kept"
    check("exit and step back in", leave)
    check("no JavaScript errors", lambda: expect(not pg.errors, pg.errors[:4]) or "none")
    pg.context.close()

    def flat():
        q = new_page(b, url, xr=False, touch=True); q.evaluate("Object.defineProperty(navigator,'xr',{value:undefined})"); ready(q)
        y = q.evaluate("__vr.view.yaw"); q.mouse.move(500, 300); q.mouse.down(); q.mouse.move(620, 300, steps=5); q.mouse.up()
        expect(q.evaluate("__vr.view.yaw") > y + 0.3, "no orbit"); q.wait_for_timeout(300); q.screenshot(path=str(SHOTS / "vr-08-no-headset.png"))
        q.get_by_role("button", name="Keycloak").tap(); q.wait_for_function("__vr.S.scene === 'keycloak'", timeout=20000); expect(not q.errors, q.errors[:3])
        q.context.close(); return "drag orbits, buttons work by touch"
    check("flat fallback without a headset", flat)

    def outage():
        state = {"down": True}

        def block(pg_):
            pg_.route("**/api/cypher", lambda r: r.abort() if state["down"] else r.continue_())
        q = new_page(b, url, block=block); q.wait_for_function("document.querySelector('#status').textContent.includes('Neo4j')", timeout=20000)
        state["down"] = False; ready(q); expect(nodes(q) == 164, nodes(q)); q.context.close(); return "says Neo4j, then recovers by itself"
    check("Neo4j down at start", outage)

    def parity():
        q = new_page(b, url, xr=False); ready(q)
        mine = q.evaluate("__vr.S.nodes.map(n => [n, __vr.style(n)])"); q.goto(url.replace("vr.html", "")); q.wait_for_function("S.ready", timeout=60000)
        bad = q.evaluate("""list => list.filter(([n, s]) => { const d = {category:n.category, props:n.props}; const c = nodeCaption(d);
          return nodeColor(d).toLowerCase() !== s.color.toLowerCase() || (c !== n.category && !c.endsWith('…') && c !== s.caption); }).map(([n,s]) => [n.category, s])""", mine)
        q.context.close(); expect(not bad, bad[:4]); return f"{len(mine)} nodes"
    check("colors and captions match the 2D page", parity)


if __name__ == "__main__":
    sys.exit(main())
