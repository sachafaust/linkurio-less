"""Headless tests for the VR explorer (static/vr-next.html): flat, on an emulated Quest 2, and with the
full-screen emulator page. Same needs as run_vr_tests.py: the running fixture Neo4j, Playwright's Chromium, and
IWER 2.10.0 in .cache/test-deps/ (`tools/quest.py --emulate` fetches it, or see the top of run_vr_tests.py).

    .venv/bin/python tests/run_vr2_tests.py            every check
    .venv/bin/python tests/run_vr2_tests.py layouts    only the groups whose name contains "layouts"

This proves logic and picture, not frame rate or comfort. Those need the real headset.
Captures go to tests/screenshots/vr2-*.png (gitignored).
"""
import hashlib
import os
import re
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
sys.path.insert(0, str(ROOT / "tools"))
import quest  # noqa: E402

IWER = ROOT / ".cache" / "test-deps" / "iwer-2.10.0.min.js"
IWER_SHA256 = "fa686037e908e1434cb24db9d9a1facf56018f0f2e3acab8438dd0779786c1f7"
SHOTS = ROOT / "tests" / "screenshots"
RESULTS = []
SETUP = """
delete Navigator.prototype.xr;
window.dev = new IWER.XRDevice(IWER.metaQuest2); dev.installRuntime();
"""
RIGHT, LEFT = [0.22, 1.3, -0.3], [-0.22, 1.3, -0.3]
# Aim an emulated controller or hand at a world point, from where it is.
AIM = """
window.input = side => dev.primaryInputMode === 'hand' ? dev.hands[side] : dev.controllers[side];
window.aim = (side, x, y, z) => {
  const o = input(side), p = o.position, d = [x - p.x, y - p.y, z - p.z], n = Math.hypot(...d);
  const yaw = Math.atan2(-d[0], -d[2]), pitch = Math.asin(d[1] / n);
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  o.quaternion.set(cy * sp, sy * cp, -sy * sp, cy * cp);
};
window.trigger = (side, v) => dev.primaryInputMode === 'hand' ? dev.hands[side].updatePinchValue(v) : dev.controllers[side].updateButtonValue('trigger', v);
window.nodeWorld = i => { const T = window.__vr.world(i); return [T.x, T.y, T.z]; };
window.at = i => Array.from(__vr.S.pos.slice(i * 3, i * 3 + 3));
window.gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
"""


def check(name, fn, pg=None):
    t0 = time.time()
    try:
        detail = fn()
        RESULTS.append((name, True))
        print(f"PASS {name}: {detail} ({time.time() - t0:.1f}s)", flush=True)
    except Exception as e:  # noqa: BLE001
        RESULTS.append((name, False))
        print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
        traceback.print_exc(limit=3)
        if pg:  # nothing stays held for the next check
            pg.evaluate("if (window.dev) for (const s of ['left', 'right']) { trigger(s, 0); dev.controllers[s].updateButtonValue('squeeze', 0); dev.controllers[s].updateAxes('thumbstick', 0, 0); }")


def expect(cond, msg):
    if not cond:
        raise AssertionError(msg)


def main():
    if not IWER.is_file():
        print(f"SKIP: {IWER.relative_to(ROOT)} is missing. The top of this file says how to fetch it.")
        return 2
    if hashlib.sha256(IWER.read_bytes()).hexdigest() != IWER_SHA256:
        print("FAIL: the IWER copy does not match its pinned hash")
        return 1
    SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-vr2-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
           "GX_CONFIG": str(folder / "gx.local.json"), "GX_CACHE_DIR": str(folder / "cache")}
    env.pop("GX_QUERIES", None)
    with open(folder / "server.log", "w") as log:  # quest.START skips a reverse DNS lookup that can take minutes
        srv = subprocess.Popen([sys.executable, "-c", quest.START, str(ROOT / "server.py")], env=env, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
    url = f"http://localhost:{port}/vr-next.html"
    try:
        for _ in range(120):
            try:
                urllib.request.urlopen(url, timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            gpu = ["--use-angle=metal", "--enable-gpu"] if sys.platform == "darwin" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            b = p.chromium.launch(headless=True, args=gpu)
            only = sys.argv[1:]
            for group in (headset, hands, look, flat, emulator, outage, parity):
                if not only or any(o in group.__name__ for o in only):
                    try:
                        group(b, url)
                    except Exception as e:  # noqa: BLE001
                        RESULTS.append((group.__name__, False))
                        print(f"FAIL {group.__name__} stopped: {e}", flush=True)
                        traceback.print_exc(limit=3)
            b.close()
    finally:
        srv.terminate()
        srv.wait(timeout=10)
    ok = sum(r[1] for r in RESULTS)
    print(f"\n{ok}/{len(RESULTS)} passed")
    return 0 if RESULTS and ok == len(RESULTS) else 1


# ---------- driving the page -----------------------------------------------------------
def new_page(b, url, xr=True, touch=False, before=None, size=(1440, 900)):
    ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=touch)
    if xr:
        ctx.add_init_script(IWER.read_text())
        ctx.add_init_script(SETUP)
    ctx.add_init_script(AIM)
    pg = ctx.new_page()
    pg.errors = []
    wait = pg.wait_for_function  # IWER replaces requestAnimationFrame, which Playwright polls on by default
    pg.wait_for_function = lambda js, **kw: wait(js, polling=60, **kw)
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.on("console", lambda m: pg.errors.append(m.text) if m.type == "error" else None)
    if before:
        before(pg)
    pg.goto(url)
    return pg


def settle(pg):
    pg.wait_for_function("!__vr.S.anim && !__vr.S.busy && !__vr.view.to && !__vr.sim.active", timeout=60000)
    pg.wait_for_timeout(300)


def ready(pg):
    pg.wait_for_function("window.__vr && __vr.ready && !__vr.S.busy", timeout=90000)
    settle(pg)


def shot(pg, name):
    pg.wait_for_timeout(350)
    pg.screenshot(path=str(SHOTS / f"vr2-{name}.png"))


def rest_hands(pg):
    pg.evaluate("([r,l]) => { for (const o of [dev.controllers, dev.hands]) { o.right.position.set(...r); o.left.position.set(...l); } aim('left', -0.9, 0.2, -0.8); }", [RIGHT, LEFT])


def enter(pg):
    pg.mouse.click(300, 300)  # anywhere on the picture, not on the button
    pg.wait_for_function("__vr.presenting", timeout=20000)
    rest_hands(pg)
    settle(pg)


def pull(pg, side="right", hold=180):
    pg.evaluate("s => trigger(s, 1)", side)
    pg.wait_for_timeout(hold)
    pg.evaluate("s => trigger(s, 0)", side)
    pg.wait_for_timeout(hold)


def press(pg, panel, bid, side="right"):
    pg.evaluate("([p,b]) => __vr.reveal(p,b)", [panel, bid])
    pg.wait_for_function("([p,b]) => __vr.buttonAt(p,b) && __vr.panels.find(x => x.name === p).mesh.visible || p === 'search' && __vr.buttonAt(p,b)", arg=[panel, bid], timeout=15000)
    pg.wait_for_timeout(200)
    pg.evaluate("([s,p,b]) => { const w = __vr.buttonAt(p,b); aim(s, w.x, w.y, w.z); }", [side, panel, bid])
    pg.wait_for_timeout(220)
    pull(pg, side)


def aim_node(pg, i, side="right"):
    pg.evaluate("([s,i]) => aim(s, ...nodeWorld(i))", [side, i])
    pg.wait_for_timeout(250)


def nodes(pg):
    return pg.evaluate("__vr.S.nodes.length")


def by(pg, js):
    """Index of the first node for which the expression over n and i is true."""
    return pg.evaluate(f"__vr.S.nodes.findIndex((n, i) => {js})")


def choose(pg, i):
    pg.evaluate("i => __vr.select(i, {face: true})", i)
    settle(pg)


def in_view(pg, i):
    """True when a node is drawn between the open panels, above the dock."""
    return pg.evaluate("""i => { const R = __vr.room(), T = __vr.ui.group, v = T.worldToLocal(__vr.world(i)), c = Math.cos(R.g), s = Math.sin(R.g), y = v.y * c - v.z * s, z = v.y * s + v.z * c;
      const a = v.x / -z, b = y / -z; return z < 0 && a > R.l - 0.02 && a < R.r + 0.02 && b > R.b - 0.02 && b < R.t + 0.02; }""", i)


def all_in_view(pg):
    return all(in_view(pg, i) for i in range(nodes(pg)) if not pg.evaluate("i => __vr.S.hidden[i]", i))


def free_node(pg, extra="true"):
    """A node the right controller can reach without anything in the way."""
    i = pg.evaluate("([o, js]) => { const ok = new Function('i', 'n', 'return ' + js); return __vr.pickable(o).find(i => ok(i, __vr.S.nodes[i])) ?? -1; }", [RIGHT, extra])
    expect(i >= 0, "no reachable node: " + extra)
    return i


def empty_spot(pg):
    """A world point in front of the wearer where the controller's ray hits nothing."""
    p = pg.evaluate("""async o => { const T = await import('three'); for (let y = 2.35; y < 2.9; y += 0.05) for (const x of [-0.3, 0, 0.3, 0.6, -0.6]) {
      const v = new T.Vector3(x, y, -1.5), from = new T.Vector3(...o); if (__vr.aimDepth(new T.Ray(from, v.clone().sub(from).normalize())) === null) return [x, y, -1.5]; } return null; }""", RIGHT)
    expect(p, "nothing empty to point at")
    return p


# ---------- on the emulated headset ----------------------------------------------------
def headset(b, url):
    pg = new_page(b, url)
    ready(pg)
    shot(pg, "01-landing")

    def first():
        n = pg.evaluate("({n:__vr.S.nodes.length, e:__vr.S.raw.length, sel:__vr.S.selected, enter:!document.querySelector('#start').hidden, panels:__vr.ui.group.visible})")
        expect(n == {"n": 164, "e": 327, "sel": -1, "enter": True, "panels": False}, n)
        return n
    check("the landing page already shows the AWS graph", first, pg)

    def go():
        enter(pg)
        shot(pg, "02-immersive")
        return "one press anywhere"
    check("one press anywhere enters VR", go, pg)

    def pick():
        i = free_node(pg)
        aim_node(pg, i)
        pull(pg)
        got = pg.evaluate("__vr.S.selected")
        expect(got == i, f"aimed at {i}, selected {got}")
        expect(pg.evaluate("__vr.buttonAt('inspector','focus') && __vr.buttonAt('ring','focus')"), "no inspector or ring")
        settle(pg)
        shot(pg, "03-selected")
        return pg.evaluate("__vr.S.nodes[__vr.S.selected].category")
    check("point and trigger selects that node and opens its inspector", pick, pg)

    def drag():
        i = free_node(pg, "__vr.S.adj[i].length >= 3 && __vr.S.adj[i].length < 12 && __vr.S.adj[i].some(x => __vr.S.adj[x[0]].length === 1)")
        aim_node(pg, i)
        before = pg.evaluate("i => ({p: at(i), all: Array.from(__vr.S.pos), sel: __vr.S.selected, undo: __vr.S.undo.length, yaw: __vr.view.yaw, near: __vr.S.adj[i].map(x => x[0])})", i)
        w = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(120)
        live = 0
        for k in range(1, 11):
            pg.evaluate("([x,y,z]) => aim('right', x, y, z)", [w[0] - 0.05 * k, w[1] + 0.02 * k, w[2]])
            pg.wait_for_timeout(50)
            if k == 9:
                live = pg.evaluate("([i,b]) => gap(at(i), b)", [i, before["p"]])
                shot(pg, "04-dragging")
        pg.evaluate("trigger('right', 0)")
        settle(pg)
        after = pg.evaluate("""([i, all, near]) => { const d = j => gap(at(j), all.slice(j * 3, j * 3 + 3)), far = __vr.S.nodes.map((_, j) => j).filter(j => j !== i && !near.includes(j)).map(d).sort((a, b) => a - b);
          return { d: d(i), near: near.map(d), far: far[Math.floor(far.length / 2)], pinned: __vr.sim.pinned[i], sel: __vr.S.selected, undo: __vr.S.undo.length, yaw: __vr.view.yaw }; }""", [i, before["all"], before["near"]])
        expect(live > 0.25 and after["d"] > 0.3, ("did not follow the hand", live, after))
        expect(max(after["near"]) > 0.08 and after["far"] < 0.02, ("neighbours should follow, the rest should not", after))
        expect(after["pinned"] == 1 and after["sel"] == i and after["yaw"] == before["yaw"], after)
        expect(after["undo"] == before["undo"] + 1, "one drag is one undo step")
        shot(pg, "05-dragged")
        press(pg, "dock", "undo")
        said = pg.evaluate("document.querySelector('#say').textContent")
        expect(said.startswith("Undid: moving "), said)
        settle(pg)
        back = pg.evaluate("([i,b]) => [gap(at(i), b), __vr.sim.pinned[i]]", [i, before["p"]])
        expect(back[0] < 0.001 and back[1] == 0, ("undo", back))
        return f"moved {after['d'] * 100:.0f} cm, its closest follower {max(after['near']) * 100:.0f} cm, a typical other node {after['far'] * 100:.1f} cm; undo puts it back"
    check("drag a node: it follows, neighbours come along, it stays pinned, undo", drag, pg)

    def push():
        i = free_node(pg)
        aim_node(pg, i)
        size = pg.evaluate("__vr.view.scale")
        w = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(120)
        for k in range(1, 9):  # the hand comes back 10 cm along its own ray
            pg.evaluate("([w,o,k]) => { const d = [0,1,2].map(q => o[q] - w[q]), n = Math.hypot(...d); dev.controllers.right.position.set(...o.map((v,q) => v + d[q] / n * 0.0125 * k)); aim('right', ...w); }", [w, RIGHT, k])
            pg.wait_for_timeout(45)
        near = pg.evaluate("i => __vr.world(i).distanceTo({ x: 0, y: 1.6, z: 0 })", i)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, -1)")
        pg.wait_for_timeout(500)
        far = pg.evaluate("i => __vr.world(i).distanceTo({ x: 0, y: 1.6, z: 0 })", i)
        scale = pg.evaluate("__vr.view.scale")
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0); trigger('right', 0)")
        rest_hands(pg)
        settle(pg)
        expect(far > near + 0.3 and abs(scale - size) < 1e-6, (near, far, scale))
        press(pg, "dock", "undo")
        settle(pg)
        return f"pulled to {near:.2f} m, stick pushed it to {far:.2f} m, the graph kept its size"
    check("a held node moves in depth with the hand and the stick", push, pg)

    def turn():
        spot = empty_spot(pg)
        pos = pg.evaluate("Array.from(__vr.S.pos)")
        pg.evaluate("p => aim('right', ...p)", spot)
        pg.wait_for_timeout(200)
        before = pg.evaluate("[__vr.view.yaw, __vr.S.selected]")
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(120)
        for k in range(8):
            pg.evaluate("k => dev.controllers.right.position.set(0.22 + k * 0.02, 1.3, -0.3)", k + 1)
            pg.wait_for_timeout(50)
        pg.evaluate("trigger('right', 0)")
        pg.wait_for_timeout(200)
        after = pg.evaluate("p => [__vr.view.yaw, __vr.S.selected, Math.max(...p.map((v, i) => Math.abs(v - __vr.S.pos[i]))), __vr.sim.pinned.reduce((a, b) => a + b, 0)]", pos)
        pg.evaluate("__vr.view.spin = 0")
        rest_hands(pg)
        expect(after[0] - before[0] > 0.4 and after[1] == before[1], (before, after))
        expect(after[2] == 0 and after[3] == 0, ("a node moved", after))
        return f"turned {after[0] - before[0]:.2f} rad, no node moved, selection kept"
    check("hold empty space and move: the graph turns, no node moves", turn, pg)

    def two():
        s0 = pg.evaluate("__vr.view.scale")
        for s, x in (("left", -0.1), ("right", 0.1)):
            pg.evaluate("([s,x]) => { dev.controllers[s].position.set(x,1.3,-0.3); aim(s, x, 1.55, -1.5); dev.controllers[s].updateButtonValue('squeeze',1); }", [s, x])
        pg.wait_for_timeout(200)
        for k in range(8):
            pg.evaluate("k => { dev.controllers.left.position.set(-0.1-k*0.01,1.3,-0.3); dev.controllers.right.position.set(0.1+k*0.01,1.3,-0.3); }", k + 1)
            pg.wait_for_timeout(50)
        pg.evaluate("for (const s of ['left','right']) dev.controllers[s].updateButtonValue('squeeze',0)")
        pg.wait_for_timeout(200)
        v = pg.evaluate("({s:__vr.view.scale, d:__vr.view.pos.length(), size:__vr.S.size})")
        expect(v["s"] > s0 * 1.3 and v["d"] >= v["size"] * v["s"] + 0.39, v)
        shot(pg, "06-larger")
        # one grip carries it
        p0 = pg.evaluate("__vr.view.pos.toArray()")
        rest_hands(pg)
        pg.evaluate("aim('right', 0, 1.5, -2); dev.controllers.right.updateButtonValue('squeeze',1)")
        pg.wait_for_timeout(150)
        for k in range(6):
            pg.evaluate("k => aim('right', -0.1 * k, 1.5, -2)", k + 1)
            pg.wait_for_timeout(50)
        pg.evaluate("dev.controllers.right.updateButtonValue('squeeze',0)")
        pg.wait_for_timeout(150)
        p1 = pg.evaluate("__vr.view.pos.toArray()")
        expect(p1[0] < p0[0] - 0.3, (p0, p1))
        rest_hands(pg)
        press(pg, "dock", "reset")
        settle(pg)
        expect(pg.evaluate("__vr.framed()") and all_in_view(pg), "Reset must show the whole graph")
        return v
    check("grips scale and carry the graph, it stays off the face, Reset undoes it", two, pg)

    def lost():
        i = free_node(pg)
        aim_node(pg, i)
        p0, w, u = pg.evaluate("i => at(i)", i), pg.evaluate("i => nodeWorld(i)", i), pg.evaluate("__vr.S.undo.length")
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(100)
        pg.evaluate("([x,y,z]) => aim('right', x - 0.3, y, z)", w)
        pg.wait_for_timeout(250)
        expect(pg.evaluate("([i,p]) => gap(at(i), p)", [i, p0]) > 0.15, "the drag did not start")
        pg.evaluate("dev.controllers.right.connected = false")
        pg.wait_for_timeout(200)
        pg.evaluate("dev.controllers.right.position.set(-0.5,1.6,-0.1); dev.controllers.right.connected = true")
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right', 0)")
        settle(pg)
        d = pg.evaluate("([i,p]) => [gap(at(i), p), __vr.sim.pinned[i], __vr.S.undo.length]", [i, p0])
        expect(d[0] < 0.005 and d[1] == 0 and d[2] == u, d)
        rest_hands(pg)
        spot = empty_spot(pg)  # the same while the graph is being turned
        pg.evaluate("p => { aim('right', ...p); }", spot)
        pg.wait_for_timeout(150)
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(100)
        pg.evaluate("dev.controllers.right.position.set(0.27,1.3,-0.3)")
        pg.wait_for_timeout(150)
        y0 = pg.evaluate("__vr.view.yaw")
        pg.evaluate("dev.controllers.right.connected = false")
        pg.wait_for_timeout(150)
        pg.evaluate("dev.controllers.right.position.set(-0.5,1.6,-0.1); dev.controllers.right.connected = true")
        pg.wait_for_timeout(250)
        pg.evaluate("trigger('right', 0)")
        pg.wait_for_timeout(200)
        y1 = pg.evaluate("__vr.view.yaw")
        rest_hands(pg)
        pg.evaluate("__vr.view.spin = 0")
        expect(abs(y1 - y0) < 0.5, (y0, y1))
        return "the node springs back, the graph is not flung"
    check("losing a controller calls the drag off", lost, pg)

    def link():
        choose(pg, by(pg, "n.category === 'AWSEC2Instance'"))
        k = pg.evaluate("o => __vr.S.links.findIndex((l, k) => l.edges[0].props && Object.keys(l.edges[0].props).length > 1 && __vr.linkAt(k, o))", RIGHT)
        expect(k >= 0, "no link can be reached")
        pg.evaluate("([k,o]) => { const p = __vr.linkAt(k, o); aim('right', p.x, p.y, p.z); }", [k, RIGHT])
        pg.wait_for_timeout(300)
        pull(pg)
        got = pg.evaluate("[__vr.S.link, __vr.S.selected]")
        expect(got == [k, -1], (k, got))
        keys = pg.evaluate("k => Object.keys(__vr.S.links[k].edges[0].props)", k)
        texts = pg.evaluate("__vr.panels.find(p => p.name === 'inspector').body.list.ops.filter(o => o[0] === 't').map(o => o[3])")
        expect(pg.evaluate("k => __vr.S.links[k].edges[0].type", k) in texts and all(x in texts for x in keys), (keys, texts))
        shot(pg, "07-link")
        ends = pg.evaluate("k => { const l = __vr.S.links[k]; return [l.a, l.b]; }", k)
        press(pg, "inspector", "target")
        settle(pg)
        expect(pg.evaluate("__vr.S.selected") in ends, "did not go to the end of the link")
        press(pg, "inspector", "back")
        settle(pg)
        expect(pg.evaluate("__vr.S.link") == k, "back did not return to the link")
        return f"attributes shown: {', '.join(keys)}"
    check("select a relationship, read its attributes, go to its end and back", link, pg)

    def walk():
        a = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, a)
        press(pg, "inspector", "tab:relationships")
        shot(pg, "08-relationships")
        b1 = pg.evaluate("a => __vr.S.adj[a].map(x => x[0]).find(j => __vr.S.adj[j].length > 1 && j !== 0)", a)
        press(pg, "inspector", f"node:{b1}")
        settle(pg)
        expect(pg.evaluate("__vr.S.selected") == b1, "did not walk")
        expect(in_view(pg, b1), "the node is behind a panel or out of view")
        stood = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        row = pg.evaluate("__vr.panels.find(p => p.name === 'inspector').body.list.buttons.find(b => b.id.startsWith('link:')).id")
        press(pg, "inspector", row)
        settle(pg)
        expect(pg.evaluate("__vr.S.link") == int(row.split(":")[1].split("#")[0]), "the chevron did not select the relationship")
        press(pg, "inspector", "back")
        settle(pg)
        again = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        expect(all(abs(p - q) < 0.01 for p, q in zip(stood, again)), ("Back must restore the view", stood, again))
        press(pg, "inspector", "back")
        settle(pg)
        expect(pg.evaluate("__vr.S.selected") == a, "back twice should return to the start")
        press(pg, "inspector", "tab:properties")
        return "node, neighbour, relationship, back, back"
    check("walk along relationships in the inspector and come back", walk, pg)

    def scroll():
        js = "__vr.panels.find(p => p.name === 'inspector').body.scroll"
        expect(pg.evaluate("__vr.panels.find(p => p.name === 'inspector').canScroll"), "nothing to scroll")
        pg.evaluate("() => { const p = __vr.panels.find(p => p.name === 'inspector'), v = p.mesh.localToWorld(p.at(p.pw / 2, p.ph * 0.8)); window.spot = [v.x, v.y, v.z]; aim('right', ...spot); }")
        pg.wait_for_timeout(250)
        sel = pg.evaluate("__vr.S.selected")
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(100)
        for k in range(1, 9):
            pg.evaluate("k => aim('right', spot[0], spot[1] + 0.03 * k, spot[2])", k)
            pg.wait_for_timeout(45)
        pg.evaluate("trigger('right', 0)")
        pg.wait_for_timeout(200)
        s1 = pg.evaluate(js)
        zoom = pg.evaluate("__vr.view.scale")
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 1)")
        pg.wait_for_timeout(400)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        pg.wait_for_timeout(100)
        s2 = pg.evaluate(js)
        expect(s1 > 100 and s2 > s1 and pg.evaluate("__vr.S.selected") == sel and pg.evaluate("__vr.view.scale") == zoom, (s1, s2))
        shot(pg, "09-scrolled")
        return f"dragged to {s1:.0f} px, stick to {s2:.0f} px"
    check("the inspector scrolls by dragging and by stick", scroll, pg)

    def layouts():
        base, out = pg.evaluate("Array.from(__vr.S.pos)"), {}
        for name in ("families", "radial", "layers", "sphere", "force"):
            press(pg, "dock", "layouts")
            if name == "families":
                shot(pg, "10-layout-menu")
            press(pg, "layouts", name)
            pg.wait_for_function("n => __vr.S.layout === n && !__vr.S.popover", arg=name, timeout=20000)
            settle(pg)
            r = pg.evaluate("""base => { const S = __vr.S, p = S.pos, n = S.nodes.length, d = []; let gap_ = 9, moved = 0; for (let i = 0; i < n; i++) { const [x, y, z] = at(i); d.push(Math.hypot(x / 1.5, y, z)); moved += gap(at(i), base.slice(i * 3, i * 3 + 3)) / n; for (let j = 0; j < i; j++) gap_ = Math.min(gap_, gap(at(i), at(j))); }
              d.sort((a, b) => a - b); return { ok: p.every(Number.isFinite), gap: gap_, r: d[Math.floor(n * 0.95)], moved }; }""", base)
            expect(r["ok"] and r["gap"] > 0.05 and 0.6 < r["r"] < 1.15 and r["moved"] > 0.05, (name, r))
            expect(all_in_view(pg), (name, "some nodes are out of view or behind a panel"))
            floors = pg.evaluate("__vr.S.floors && __vr.S.floors.map(f => f.label)")
            expect(bool(floors) == (name == "layers") and (not floors or len(floors) >= 3), (name, floors))
            shot(pg, f"11-layout-{name}")
            out[name] = f"{r['gap'] * 100:.0f} cm"
        for _ in range(5):
            press(pg, "dock", "undo")
            settle(pg)
        expect(pg.evaluate("b => Math.max(...b.map((v, i) => Math.abs(v - __vr.S.pos[i])))", base) < 0.001, "undo did not restore the first layout")
        return f"nearest pair {out}; five undos lead back"
    check("each layout arranges the graph without touching nodes", layouts, pg)

    def filters():
        press(pg, "dock", "filters")
        shot(pg, "12-filters")
        hid = "__vr.S.hidden.reduce((a, b) => a + b, 0)"
        press(pg, "filters", "family:network")
        n = pg.evaluate(hid)
        expect(n > 5, "no node was hidden")
        shot(pg, "13-filtered")
        gone = pg.evaluate("__vr.S.hidden.indexOf(1)")
        expect(pg.evaluate("async i => { const T = await import('three'), o = new T.Vector3(0, 1.6, 0), d = __vr.world(i).sub(o).normalize(); return __vr.graphView.pickNode(new T.Ray(o, d), 0.03); }", gone) != gone, "a hidden node can be picked")
        expect(pg.evaluate("__vr.panels.find(p => p.name === 'dock').list.ops.some(o => o[0] === 't' && String(o[3]).includes(' of 164 nodes'))"), "the dock does not say that nodes are hidden")
        press(pg, "filters", "ftab:categories")
        press(pg, "filters", "category:AWSDNSRecord")
        n2 = pg.evaluate(hid)
        links = pg.evaluate("__vr.S.links.length")
        t = pg.evaluate("() => { const m = {}; __vr.S.raw.forEach(e => m[e.type] = (m[e.type] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; }")
        pos, badge = pg.evaluate("Array.from(__vr.S.pos)"), pg.evaluate("__vr.S.nodes.map((_, i) => __vr.hidden(i))")
        press(pg, "filters", "ftab:types")
        press(pg, "filters", "type:" + t)
        fewer = pg.evaluate("__vr.S.links.length")
        expect(n2 > n and fewer < links, (n, n2, links, fewer))
        expect(pg.evaluate("p => Math.max(...p.map((v, i) => Math.abs(v - __vr.S.pos[i])))", pos) < 1e-6 and pg.evaluate("__vr.S.nodes.map((_, i) => __vr.hidden(i))") == badge, "a type filter moved nodes or changed counts")
        press(pg, "dock", "undo")
        settle(pg)
        expect(pg.evaluate("__vr.S.links.length") == links and pg.evaluate(hid) == n2, "undo of a filter")
        press(pg, "filters", "showall")
        expect(pg.evaluate(hid) == 0, "Show all left something hidden")
        press(pg, "filters", "ftab:families")
        press(pg, "filters", "only:family:network")
        expect(pg.evaluate("__vr.S.nodes.length - " + hid) == n, "Only must leave this family alone")
        shot(pg, "13-only")
        press(pg, "filters", "only:family:network")
        expect(pg.evaluate(hid) == 0, "a second Only brings the rest back")
        press(pg, "filters", "close")
        return f"family hid {n}, category {n2 - n} more, type {t} removed {links - fewer} lines, Show all"
    check("filters hide families, categories and types", filters, pg)

    def focus():
        i = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, i)
        press(pg, "ring", "focus")
        pg.wait_for_timeout(300)
        f = pg.evaluate("i => [__vr.S.focusOn, __vr.S.focus.size, new Set(__vr.S.adj[i].map(x => x[0])).size + 1]", i)
        expect(f[0] and f[1] == f[2], f)
        shot(pg, "14-focus")
        press(pg, "dock", "focus")
        expect(not pg.evaluate("__vr.S.focusOn"), "focus stayed on")
        return f"{f[1]} nodes in focus"
    check("focus from the ring, off from the dock", focus, pg)

    def route():
        a = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, a)
        press(pg, "ring", "path")
        expect(pg.evaluate("__vr.S.pathFrom") == a, "no start")
        t = free_node(pg, f"!__vr.S.adj[{a}].some(x => x[0] === i)")
        aim_node(pg, t)
        pull(pg)
        settle(pg)
        r = pg.evaluate("({route: __vr.S.route, links: [...(__vr.S.path || [])], ends: [...(__vr.S.path || [])].map(k => [__vr.S.links[k].a, __vr.S.links[k].b])})")
        expect(r["route"] and r["route"][0] == a and r["route"][-1] == t and len(r["links"]) == len(r["route"]) - 1, r)
        for k, (x, y) in enumerate(zip(r["route"], r["route"][1:])):
            expect(sorted([x, y]) == r["ends"][k], r)
        shot(pg, "15-path")
        press(pg, "inspector", "close")
        settle(pg)
        expect(pg.evaluate("__vr.S.route !== null && __vr.S.selected === -1"), "closing the inspector must keep the path")
        pg.evaluate("__vr.back()")
        settle(pg)
        expect(pg.evaluate("__vr.S.selected") == t, "Back after closing returns to the node")
        press(pg, "dock", "endpath")
        expect(pg.evaluate("__vr.S.route") is None, "End path")
        press(pg, "dock", "undo")
        settle(pg)
        expect(pg.evaluate("__vr.S.route") == r["route"], "Undo brings the path back")
        press(pg, "dock", "undo")
        settle(pg)
        expect(pg.evaluate("[__vr.S.route, __vr.S.pathFrom]") == [None, -1], "one Undo takes back the whole path")
        return f"{len(r['links'])} steps"
    check("path between two nodes", route, pg)

    def hiding():
        i = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, i)
        press(pg, "ring", "hide")
        expect(pg.evaluate("i => __vr.S.hidden[i] === 1 && __vr.S.selected === -1", i), "still there")
        shot(pg, "16-hidden")
        press(pg, "dock", "undo")
        settle(pg)
        expect(pg.evaluate("i => __vr.S.hidden[i] === 0 && __vr.S.selected === i", i), "undo did not bring it back")
        press(pg, "ring", "pin")
        expect(pg.evaluate("i => __vr.sim.pinned[i]", i) == 1, "not pinned")
        press(pg, "inspector", "pin")
        expect(pg.evaluate("i => __vr.sim.pinned[i]", i) == 0, "not unpinned")
        press(pg, "inspector", "center")
        settle(pg)
        w = pg.evaluate("i => nodeWorld(i)", i)
        expect(abs(w[0]) < 0.05 and abs(w[1] - 1.56) < 0.08, w)
        shot(pg, "17-centered")
        press(pg, "dock", "reset")
        settle(pg)
        return "hide, undo, pin, unpin, center"
    check("hide and undo, pin, center", hiding, pg)

    def grow():
        i = by(pg, "__vr.hidden(i) > 5")
        choose(pg, i)
        n0, a = nodes(pg), pg.evaluate("i => __vr.S.nodes[i].id", i)
        pos = pg.evaluate("Array.from(__vr.S.pos)")
        press(pg, "inspector", "expand")
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n0, timeout=20000)
        settle(pg)
        shot(pg, "18-expanded")
        n1 = nodes(pg)
        r = pg.evaluate("([i, n0]) => ({ same: __vr.S.nodes[i].id, near: Math.max(...__vr.S.nodes.slice(n0).map((_, k) => gap(at(n0 + k), at(i)))), ok: __vr.S.pos.every(Number.isFinite) })", [i, n0])
        expect(r["same"] == a and r["ok"] and r["near"] < 0.9, r)
        press(pg, "dock", "undo")
        settle(pg)
        expect(nodes(pg) == n0 and pg.evaluate("p => Math.max(...p.map((v, i) => Math.abs(v - __vr.S.pos[i])))", pos) < 0.001, "undo of expand")
        return f"{n0} -> {n1} -> {n0}"
    check("expand a node, then undo", grow, pg)

    def race():
        pg.route(re.compile("/api/expand"), lambda r: (time.sleep(1.2), r.continue_()))
        i = by(pg, "__vr.hidden(i) > 5")
        choose(pg, i)
        n0 = nodes(pg)
        press(pg, "inspector", "expand")
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 1)")
        pg.wait_for_timeout(150)
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 0)")
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n0, timeout=20000)
        settle(pg)
        pg.unroute(re.compile("/api/expand"))
        expect(pg.evaluate("__vr.S.pos.every(Number.isFinite)"), "positions became NaN")
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 1)")
        pg.wait_for_timeout(150)
        pg.evaluate("dev.controllers.right.updateButtonValue('b-button', 0)")
        settle(pg)
        expect(nodes(pg) == n0, "the B button should undo")
        press(pg, "dock", "search")
        expect(pg.evaluate("__vr.finderOpen()"), "search did not open")
        press(pg, "search", "close")
        expect(not pg.evaluate("__vr.finderOpen()"), "search did not close")
        return "undo during expand is refused, B undoes, search opens and closes"
    check("impatient presses", race, pg)

    def held():
        """What the other hand does while a node is held."""
        def grab():
            i = free_node(pg)
            aim_node(pg, i)
            w = pg.evaluate("i => nodeWorld(i)", i)
            pg.evaluate("trigger('right', 1)")
            pg.wait_for_timeout(120)
            pg.evaluate("([x,y,z]) => aim('right', x - 0.25, y, z)", w)
            pg.wait_for_timeout(200)
            expect(pg.evaluate("__vr.pointers().some(p => p.mode === 'drag')"), "no drag")

        def let_go():
            pg.evaluate("trigger('right', 0)")
            rest_hands(pg)
            settle(pg)
        press(pg, "dock", "filters")
        press(pg, "filters", "ftab:types")
        t = pg.evaluate("__vr.S.raw[0].type")
        n = pg.evaluate("__vr.S.undo.length")
        for act in ("type:" + t, "showall"):
            grab()
            pg.evaluate("id => { __vr.reveal('filters', id); __vr.panels.find(p => p.name === 'filters').buttons.find(b => b.id === id).act(); }", act)
            pg.wait_for_timeout(100)
            expect(not pg.evaluate("__vr.pointers().some(p => p.mode === 'drag')"), "a drag outlived the graph it belongs to")
            let_go()
            n += 1
            expect(pg.evaluate("[__vr.S.undo.length, __vr.sim.pinned.reduce((a, b) => a + b, 0)]") == [n, 0], (act, "undo or pins"))
        press(pg, "filters", "close")
        i = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, i)
        grab()
        pg.evaluate("__vr.panels.find(p => p.name === 'inspector').buttons.find(b => b.id === 'pin').act()")
        n = pg.evaluate("__vr.S.undo.length")
        pg.evaluate("dev.controllers.right.connected = false")
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right', 0); dev.controllers.right.connected = true")
        let_go()
        expect(pg.evaluate("i => [__vr.S.undo.length, __vr.S.undo.at(-1).label.startsWith('pinning'), __vr.sim.pinned[i]]", i) == [n - 1, True, 1], "the wrong undo entry was removed")
        press(pg, "dock", "undo")
        settle(pg)
        return "a filter, Show all, and a pin while the other hand holds a node"
    check("two hands at once leave no stale drag and no lost undo", held, pg)

    def face():
        near = "() => { let d = 9; const h = __vr.ui.group.getWorldPosition(__vr.world(0)); __vr.S.nodes.forEach((_, i) => { d = Math.min(d, __vr.world(i).distanceTo(h) - __vr.radius(i)); }); return d; }"
        steps = 0
        for _ in range(8):
            i = by(pg, "__vr.hidden(i) > 5")
            if i < 0:
                break
            choose(pg, i)
            n = nodes(pg)
            press(pg, "inspector", "expand")
            pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=20000)
            settle(pg)
            steps += 1
        shot(pg, "18-expanded-often")
        d0, big = pg.evaluate(near), nodes(pg)
        pg.evaluate("p => aim('right', ...p)", empty_spot(pg))
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, -1)")
        pg.wait_for_timeout(2500)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        d1, scale = pg.evaluate(near), pg.evaluate("__vr.view.scale")
        rest_hands(pg)
        expect(d0 > 0.35 and d1 > 0.05 and scale > 2, (d0, d1, scale))
        cost = pg.evaluate("[__vr.stats.draws, __vr.stats.tris]")
        expect(cost[0] <= 150 and cost[1] < 600000, cost)
        press(pg, "dock", "reset")
        for _ in range(steps):
            press(pg, "dock", "undo")
            settle(pg)
        return f"{big} nodes: nearest {d0:.2f} m, {d1:.2f} m at the largest scale; {cost}"
    check("after many expands the graph still stays out of the face", face, pg)

    def cost():
        out = {}
        for sc, n, e in (("homer", 50, 93), ("okta", 99, None), ("github", 66, 136), ("containers", 69, 225), ("keycloak", 149, 528), ("aws", 164, 327)):
            press(pg, "dock", "scenes")
            if sc == "homer":
                shot(pg, "19-scene-menu")
            press(pg, "scenes", sc)
            pg.wait_for_function("s => __vr.S.scene === s", arg=sc, timeout=30000)
            settle(pg)
            r = pg.evaluate("[__vr.S.nodes.length, __vr.S.raw.length, __vr.stats.draws, __vr.stats.tris]")
            expect(r[0] == n and (e is None or r[1] == e), (sc, r))
            expect(r[2] <= 150 and r[3] < 600000, (sc, r))
            out[sc] = r[2:]
            shot(pg, f"20-scene-{sc}")
        press(pg, "dock", "undo")
        settle(pg)
        expect(pg.evaluate("__vr.S.scene") == "keycloak", "undo of a scene")
        return out
    check("every scene loads whole, within the draw budget", cost, pg)

    def leave():
        n = nodes(pg)
        press(pg, "dock", "exit")
        pg.wait_for_function("!__vr.presenting", timeout=10000)
        pg.wait_for_timeout(400)
        shot(pg, "21-after-exit")
        expect(nodes(pg) == n, "lost the graph")
        enter(pg)
        expect(nodes(pg) == n, "lost the graph")
        return "graph kept"
    check("exit and step back in", leave, pg)
    check("no JavaScript errors in the headset", lambda: expect(not pg.errors, pg.errors[:4]) or "none")
    pg.context.close()


def hands(b, url):
    pg = new_page(b, url)
    ready(pg)
    enter(pg)

    def pick():
        pg.evaluate("dev.primaryInputMode = 'hand'")
        rest_hands(pg)
        pg.wait_for_timeout(700)
        i = free_node(pg)
        aim_node(pg, i)
        shot(pg, "22-hands")
        pull(pg)
        expect(pg.evaluate("__vr.S.selected") == i, "wrong node")
        return "pinch selects"
    check("hands: pinch selects a node", pick, pg)

    def drag():
        settle(pg)
        i = free_node(pg)
        aim_node(pg, i)
        p0, w = pg.evaluate("i => at(i)", i), pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right', 1)")
        pg.wait_for_timeout(150)
        for k in range(1, 9):
            pg.evaluate("([x,y,z]) => aim('right', x, y, z)", [w[0] - 0.06 * k, w[1], w[2]])
            pg.wait_for_timeout(45)
        pg.evaluate("trigger('right', 0)")
        settle(pg)
        r = pg.evaluate("([i,p]) => [gap(at(i), p), __vr.sim.pinned[i]]", [i, p0])
        expect(r[0] > 0.2 and r[1] == 1, r)
        return f"moved {r[0] * 100:.0f} cm and pinned"
    check("hands: pinch and move drags a node", drag, pg)

    def find():
        press(pg, "dock", "search")
        pg.wait_for_function("__vr.finderOpen()", timeout=5000)
        for ch in "homer":
            press(pg, "search", "k" + ch)
        pg.wait_for_function("__vr.buttonAt('search','r0')", timeout=15000)
        shot(pg, "23-search")
        press(pg, "search", "r0")
        pg.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        settle(pg)
        shot(pg, "24-search-result")
        return pg.evaluate("[__vr.S.nodes[__vr.S.selected].category, __vr.S.nodes.length]")
    check("hands: pinch types a search and opens a result", find, pg)
    check("no JavaScript errors with hands", lambda: expect(not pg.errors, pg.errors[:4]) or "none")
    pg.context.close()


# ---------- looks, flat, emulator --------------------------------------------------------
def look(b, url):
    pg = new_page(b, url, size=(1600, 800))
    ready(pg)
    enter(pg)

    def themes():
        choose(pg, by(pg, "n.category === 'AWSEC2Instance'"))
        expect(pg.evaluate("__vr.theme()") == "dark", "dark is the default")
        press(pg, "dock", "filters")
        shot(pg, "25-dark")
        press(pg, "dock", "theme")
        pg.wait_for_timeout(500)
        shot(pg, "26-light")
        expect(pg.evaluate("__vr.theme()") == "light" and pg.evaluate("localStorage.getItem('gx:vr:theme')") == "light", "theme not kept")
        expect(pg.evaluate("localStorage.getItem('gx:theme')") is None, "the 2D page's theme must not change")
        pg.evaluate("dev.stereoEnabled = true")
        pg.wait_for_timeout(300)
        shot(pg, "27-light-stereo")
        press(pg, "dock", "theme")
        pg.wait_for_timeout(500)
        shot(pg, "28-dark-stereo")
        r = pg.evaluate("[__vr.stats.draws, __vr.stats.tris]")
        expect(r[0] <= 150 and r[1] < 600000, r)
        return f"both eyes: {r[0]} draw calls, {r[1]} triangles"
    check("both themes, and the budget with both eyes and every panel", themes, pg)
    check("no JavaScript errors in both themes", lambda: expect(not pg.errors, pg.errors[:4]) or "none")
    pg.context.close()


def flat(b, url):
    def page(**kw):
        q = new_page(b, url, xr=False, **kw)
        ready(q)
        return q

    q = page()
    to_px = """([kind, a, b]) => { const w = kind === 'node' ? __vr.world(a) : kind === 'link' ? __vr.linkAt(a) : __vr.buttonAt(a, b); if (!w) return null; const v = w.clone().project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"""

    def click(kind, a, bid=None):
        if kind == "button":
            q.evaluate("([p,b]) => __vr.reveal(p,b)", [a, bid])
            q.wait_for_timeout(150)
        xy = q.evaluate(to_px, [kind, a, bid])
        expect(xy and 0 < xy[0] < 1440 and 0 < xy[1] < 900, (kind, a, bid, "is not on the screen", xy))
        q.mouse.move(*xy)
        q.wait_for_timeout(120)
        q.mouse.down()
        q.wait_for_timeout(40)
        q.mouse.up()
        q.wait_for_timeout(250)

    def mouse():
        shot(q, "30-flat")
        i = q.evaluate("__vr.pickable()[2]")
        click("node", i)
        expect(q.evaluate("__vr.S.selected") == i, "click did not select")
        settle(q)
        j = q.evaluate("__vr.pickable()[1]")
        p0, xy = q.evaluate("i => at(i)", j), q.evaluate(to_px, ["node", j, None])
        q.mouse.move(*xy)
        q.wait_for_timeout(100)
        q.mouse.down()
        q.mouse.move(xy[0] - 140, xy[1] + 40, steps=8)
        q.wait_for_timeout(150)
        shot(q, "31-flat-dragging")
        q.mouse.up()
        settle(q)
        d = q.evaluate("([i,p]) => [gap(at(i), p), __vr.sim.pinned[i]]", [j, p0])
        expect(d[0] > 0.15 and d[1] == 1, d)
        y = q.evaluate("__vr.view.yaw")
        q.mouse.move(200, 200)
        q.wait_for_timeout(100)
        q.mouse.down()
        q.mouse.move(320, 200, steps=5)
        q.mouse.up()
        expect(q.evaluate("__vr.view.yaw") > y + 0.3, "no orbit")
        q.evaluate("__vr.view.spin = 0")
        s = q.evaluate("__vr.view.scale")
        q.mouse.wheel(0, -300)
        q.wait_for_timeout(150)
        expect(q.evaluate("__vr.view.scale") > s, "no zoom")
        q.keyboard.press("Control+z")
        settle(q)
        expect(q.evaluate("([i,p]) => gap(at(i), p)", [j, p0]) < 0.001, "Control Z")
        return "click, drag a node, orbit, zoom, Control Z"
    check("flat: the mouse does what a controller does", mouse)

    def keys():
        click("button", "dock", "reset")
        settle(q)
        k = q.evaluate("__vr.S.links.findIndex((l, k) => __vr.linkAt(k))")
        click("link", k)
        expect(q.evaluate("__vr.S.link") == k, "link not selected")
        shot(q, "32-flat-link")
        q.keyboard.press("/")
        q.keyboard.type("homer")
        q.wait_for_function("__vr.buttonAt('search','r0')", timeout=15000)
        shot(q, "33-flat-search")
        q.keyboard.press("Enter")
        q.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        settle(q)
        click("button", "dock", "scenes")
        click("button", "scenes", "keycloak")
        q.wait_for_function("__vr.S.scene === 'keycloak'", timeout=20000)
        settle(q)
        expect(not q.errors, q.errors[:3])
        return "link, typed search, scene menu"
    check("flat: links, keyboard search and menus", keys)
    q.context.close()

    def touch():
        t = page(touch=True)
        i = t.evaluate("__vr.pickable()[2]")
        t.touchscreen.tap(*t.evaluate(to_px, ["node", i, None]))
        t.wait_for_timeout(300)
        expect(t.evaluate("__vr.S.selected") == i, "tap did not select")
        t.touchscreen.tap(*t.evaluate(to_px, ["button", "dock", "theme"]))
        t.wait_for_timeout(500)
        expect(t.evaluate("__vr.theme()") == "light" and not t.errors, t.errors[:3])
        shot(t, "34-flat-light")
        t.context.close()
        return "tap selects and presses"
    check("flat: touch", touch)


def emulator(b, url):
    files = quest.emulator_files()

    def serve(pg):
        pg.route("**/emulator/*", lambda r: r.fulfill(body=files[r.request.url.rsplit("/", 1)[1]], content_type="text/javascript"))
    pg = new_page(b, url + "?emulate=1", xr=False, before=serve, size=(1600, 900))
    ready(pg)
    to_px = """async w => { const T = await import('three'), d = __emulate.device, c = new T.PerspectiveCamera(d.fovy * 180 / Math.PI, innerWidth / innerHeight, .1, 60); c.position.copy(d.position); c.quaternion.copy(d.quaternion); c.updateMatrixWorld(); const v = new T.Vector3(...w).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"""

    def where(js, arg=None):
        return pg.evaluate(to_px, pg.evaluate(f"a => {{ const w = {js}; return [w.x, w.y, w.z]; }}", arg))

    def click(xy):
        pg.mouse.move(*xy)
        pg.wait_for_timeout(350)
        pg.mouse.down()
        pg.wait_for_timeout(80)
        pg.mouse.up()
        pg.wait_for_timeout(350)

    def go():
        shot(pg, "40-emulator-start")
        pg.keyboard.press("Enter")
        pg.wait_for_function("__vr.presenting", timeout=20000)
        settle(pg)
        pg.mouse.move(760, 330)
        shot(pg, "41-emulator")
        edge = [where("__vr.buttonAt('dock', a)", x) for x in ("scenes", "exit")]
        expect(all(0 < x < 1600 and 0 < y < 900 for x, y in edge), ("the dock is cut off", edge))
        return "Enter starts the session, the dock is in view"
    check("emulator: starts full screen from the keyboard", go)

    def play():
        hit = tried = 0
        for i in pg.evaluate("__vr.pickable().slice(0, 40).filter((_, k) => k % 5 === 0)"):
            if pg.evaluate("i => __vr.pickable().includes(i)", i):
                tried += 1
                click(where("__vr.world(a)", i))
                settle(pg)
                hit += pg.evaluate("__vr.S.selected") == i
        expect(tried >= 4 and hit == tried, f"{hit} of {tried} clicks selected the node under the mouse")
        i = pg.evaluate("__vr.pickable()[0]")
        p0, xy = pg.evaluate("i => at(i)", i), where("__vr.world(a)", i)
        pg.mouse.move(*xy)
        pg.wait_for_timeout(400)
        pg.mouse.down()
        pg.wait_for_timeout(120)
        pg.mouse.move(xy[0] - 180, xy[1] - 60, steps=12)
        pg.wait_for_timeout(300)
        shot(pg, "42-emulator-dragging")
        off = where("__vr.world(a)", i)
        pg.mouse.up()
        pg.wait_for_timeout(200)
        settle(pg)
        d = pg.evaluate("([i,p]) => [gap(at(i), p), __vr.sim.pinned[i]]", [i, p0])
        expect(d[0] > 0.15 and d[1] == 1, d)
        expect(abs(off[0] - xy[0] + 180) < 60 and abs(off[1] - xy[1] + 60) < 60, ("the node is not under the mouse", off, xy))
        click(where("__vr.buttonAt('dock', a)", "layouts"))
        click(where("__vr.buttonAt('layouts', a)", "families"))
        pg.wait_for_function("__vr.S.layout === 'families'", timeout=20000)
        settle(pg)
        shot(pg, "43-emulator-families")
        click(where("__vr.buttonAt('dock', a)", "search"))
        pg.keyboard.type("homer", delay=30)
        pg.wait_for_function("__vr.buttonAt('search','r0')", timeout=15000)
        shot(pg, "44-emulator-search")
        pg.keyboard.press("Enter")
        pg.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        click(where("__vr.buttonAt('dock', a)", "search"))
        expect(pg.evaluate("__vr.finderOpen()") and pg.evaluate("__vr.panels.find(p => p.name === 'search').buttons.filter(b => /^r[0-9]/.test(b.id)).length") == 0, "the old search text is still there")
        pg.keyboard.press("Escape")
        pg.wait_for_function("!__vr.finderOpen()", timeout=5000)
        return f"{hit} of {tried} clicks exact, drag, layout, typed search"
    check("emulator: the mouse selects, drags and presses", play)

    def sweep():
        click(where("__vr.buttonAt('dock', a)", "scenes"))
        click(where("__vr.buttonAt('scenes', a)", "aws"))
        pg.wait_for_function("__vr.S.scene === 'aws'", timeout=20000)
        settle(pg)
        i = by(pg, "n.category === 'AWSEC2Instance'")
        choose(pg, i)
        total, bad = 0, []
        for j in range(nodes(pg)):  # every node the eye sees must take the pointer, whatever is between it and the hand
            xy = [round(v) for v in where("__vr.world(a)", j)]  # a mouse event has whole pixels, and half a pixel decides at the edge of a node
            if not (4 < xy[0] < 1596 and 4 < xy[1] < 896):
                continue
            pg.mouse.move(*xy)
            pg.wait_for_timeout(150)
            eye = pg.evaluate("""async xy => { const T = await import('three'), d = __emulate.device, c = new T.PerspectiveCamera(d.fovy * 180 / Math.PI, innerWidth / innerHeight, .1, 60); c.position.copy(d.position); c.quaternion.copy(d.quaternion); c.updateMatrixWorld();
              const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(xy[0] / innerWidth * 2 - 1, 1 - xy[1] / innerHeight * 2), c); return __vr.target(r.ray).key; }""", xy)
            got = pg.evaluate("(p => !p ? '' : p.panel ? p.panel + '/' + (p.button || '') : p.node >= 0 ? 'node ' + p.node : 'link ' + p.link)(__vr.pointers().find((p, k) => k < 2 && p.live && (p.panel || p.node >= 0 || p.link >= 0)))")
            if eye == f"node {j}":
                total += 1
                if got != eye:
                    bad.append((j, xy, got))
        expect(total > 90 and not bad, (total, bad[:6], len(bad)))
        return f"{total} nodes in sight, each takes the pointer"
    check("emulator: what the eye sees is what a press hits", sweep)

    def both_hands():
        out = []
        for x0, x1 in ((700, 400), (1000, 1300)):
            click(where("__vr.buttonAt('dock', a)", "reset"))
            settle(pg)
            pg.mouse.move(x0, 200)
            pg.wait_for_timeout(300)
            s0, y0 = pg.evaluate("[__vr.view.scale, __vr.view.yaw]")
            pg.keyboard.down("Space")
            pg.wait_for_timeout(200)
            pg.mouse.move(x1, 200, steps=12)
            pg.wait_for_timeout(250)
            s1, y1 = pg.evaluate("[__vr.view.scale, __vr.view.yaw]")
            pg.keyboard.up("Space")
            pg.wait_for_timeout(200)
            expect(s1 > s0 * 1.15 and abs(y1 - y0) < 0.02, (x0, s0, s1, y0, y1))
            out.append(round(s1 / s0, 2))
        click(where("__vr.buttonAt('dock', a)", "reset"))
        settle(pg)
        return f"outward enlarges {out} times, no turn"
    check("emulator: Space and outward enlarges from either side", both_hands)

    def twice():
        i = pg.evaluate("__vr.pickable().find(i => __vr.hidden(i) > 0)")
        expect(i is not None, "no node to expand")
        n = nodes(pg)
        pg.mouse.move(*where("__vr.world(a)", i))
        pg.wait_for_timeout(350)
        pg.mouse.dblclick(*where("__vr.world(a)", i), delay=50)
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=20000)
        settle(pg)
        expect(pg.evaluate("__vr.S.selected") == i and in_view(pg, i), "wrong node")
        shot(pg, "47-emulator-expanded")
        pg.keyboard.press("z")
        settle(pg)
        return f"{n} nodes and more"
    check("emulator: a double click expands the node, though the graph moves over", twice)

    def modes():
        pg.keyboard.press("f")
        pg.wait_for_timeout(700)
        shot(pg, "45-emulator-hands")
        i = pg.evaluate("__vr.pickable()[4]")
        click(where("__vr.world(a)", i))
        expect(pg.evaluate("__vr.S.selected") == i, "pinch missed")
        pg.keyboard.press("f")
        pg.keyboard.press("v")
        pg.wait_for_timeout(700)
        shot(pg, "46-emulator-both-eyes")
        pg.keyboard.press("v")
        pg.wait_for_timeout(300)
        expect(not pg.errors, pg.errors[:3])
        return "hands and both eyes"
    check("emulator: hands and both eyes", modes)
    pg.context.close()


def outage(b, url):
    def run():
        state = {"down": True}
        q = new_page(b, url, before=lambda p: p.route("**/api/cypher", lambda r: r.abort() if state["down"] else r.continue_()))
        q.wait_for_function("document.querySelector('#status').textContent.includes('Neo4j')", timeout=20000)
        shot(q, "50-outage")
        state["down"] = False
        ready(q)
        expect(nodes(q) == 164 and "Neo4j" not in q.evaluate("document.querySelector('#status').textContent"), nodes(q))
        q.context.close()
        return "says Neo4j, then recovers by itself"
    check("Neo4j down at start", run)

    def alone():
        q = new_page(b, url + "?emulate=1", xr=False)
        q.wait_for_function("window.__vr && __vr.ready", timeout=60000)
        expect("--emulate" in q.locator("#why").inner_text() and nodes(q) == 164, "no explanation")
        q.context.close()
        return "the page says how to start it, and still shows the graph"
    check("the emulator address on an ordinary server", alone)

    def retry():
        q = new_page(b, url)
        ready(q)
        q.evaluate("() => { const f = XRSession.prototype.requestReferenceSpace; XRSession.prototype.requestReferenceSpace = function () { XRSession.prototype.requestReferenceSpace = f; return Promise.reject(new Error('no floor')); }; }")
        first = q.evaluate("enterVR()")
        q.wait_for_timeout(400)
        second = q.evaluate("enterVR()")
        q.context.close()
        expect(first is False and second is True, (first, second))
        return "the second try works"
    check("a session that three.js could not take is closed again", retry)


def parity(b, url):
    def run():
        q = new_page(b, url, xr=False)
        ready(q)
        mine = q.evaluate("__vr.S.nodes.map(n => [n, __vr.style(n)])")
        q.goto(url.replace("vr-next.html", ""))
        q.wait_for_function("S.ready", timeout=60000)
        bad = q.evaluate("""list => list.filter(([n, s]) => { const d = {category:n.category, props:n.props}; const c = nodeCaption(d);
          return nodeColor(d).toLowerCase() !== s.color.toLowerCase() || (c !== n.category && !c.endsWith('…') && c !== s.caption); }).map(([n,s]) => [n.category, s])""", mine)
        q.context.close()
        expect(not bad, bad[:4])
        return f"{len(mine)} nodes"
    check("colors and captions match the 2D page", run)


if __name__ == "__main__":
    sys.exit(main())
