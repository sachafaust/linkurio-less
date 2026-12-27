"""Headless tests for the VR explorer (static/vr-next.html): flat, on an emulated Quest 2, and with the
full-screen emulator page. Same needs as run_vr_tests.py: the running fixture Neo4j, Playwright's Chromium, and
IWER 2.10.0 in .cache/test-deps/ (`tools/quest.py --emulate` fetches it, or see the top of run_vr_tests.py).

    .venv/bin/python tests/run_vr2_tests.py            every check
    .venv/bin/python tests/run_vr2_tests.py layouts    only the groups whose name contains "layouts"

This proves logic and picture, not frame rate or comfort. Those need the real headset.
Captures go to tests/screenshots/vr2-*.png (gitignored).
"""
import hashlib
import json
import math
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
window.key = (side, k, v) => dev.controllers[side].updateButtonValue(k + '-button', v);
window.hash = () => { const d = __vr.S.doc; return JSON.stringify([[...d.nodes.keys()].sort(), [...d.raw.keys()].sort(), [...d.pins].sort(), [...d.pos].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([i, p]) => [i, p.map(v => +v.toFixed(5))]), [...d.hubs.keys()].sort()]); };
window.gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
"""


def check(name, fn, pg=None):
    t0 = time.time()
    old = len(getattr(pg, "errors", []))
    try:
        detail = fn()
        new = [e for e in getattr(pg, "errors", [])[old:] if e.startswith("thrown: ")]
        expect(not new, new[:3])
        RESULTS.append((name, True))
        print(f"PASS {name}: {detail} ({time.time() - t0:.1f}s)", flush=True)
    except Exception as e:  # noqa: BLE001
        RESULTS.append((name, False))
        print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
        traceback.print_exc(limit=3)
        if pg:  # nothing stays held for the next check
            pg.evaluate("if (window.dev) for (const s of ['left', 'right']) { trigger(s, 0); dev.controllers[s].updateButtonValue('squeeze', 0); dev.controllers[s].updateAxes('thumbstick', 0, 0); for (const k of s === 'left' ? ['x', 'y'] : ['a', 'b']) dev.controllers[s].updateButtonValue(k + '-button', 0); }")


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
            for group in GROUPS:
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
IDLE = "window.__vr && __vr.idle()"


START = None  # how far away the graph stands at first, a name in START of space.js. None: what everybody gets. This file and the parity rows measure hands, menus and loops on a graph within reach, so they set 'near'; run_vr_start_tests.py and run_vr_model_views_tests.py measure the distances


def new_page(b, url, xr=True, touch=False, before=None, size=(1440, 900), prefs=None):
    ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, has_touch=touch)
    if xr:
        ctx.add_init_script(IWER.read_text())
        ctx.add_init_script(SETUP)
    ctx.add_init_script(AIM)
    if START:
        ctx.add_init_script("try { if (!localStorage.getItem('gx:vr:prefs')) localStorage.setItem('gx:vr:prefs', JSON.stringify({ start: '%s' })); } catch { /* storage is off */ }" % START)
    pg = ctx.new_page()
    pg.errors, pg.sent = [], []
    wait = pg.wait_for_function  # IWER replaces requestAnimationFrame, which Playwright polls on by default
    pg.wait_for_function = lambda js, **kw: wait(js, polling=60, **kw)
    pg.on("pageerror", lambda e: pg.errors.append("thrown: " + str(e)))
    pg.on("console", lambda m: pg.errors.append(m.text) if m.type == "error" else None)
    pg.on("request", lambda r: pg.sent.append((r.method, r.url, r.post_data)))
    if before:
        before(pg)
    pg.goto(url)
    return pg


def settle(pg):
    try:
        pg.wait_for_function(IDLE, timeout=60000)
    except Exception as e:  # noqa: BLE001
        why = pg.evaluate("() => { const v = window.__vr; if (!v) return 'no page'; const S = v.S, out = { ready: v.ready, moving: S.moving, busy: S.busy?.label, to: !!v.view.to, sim: v.sim.active, gestures: v.gestures.size, chip: S.chip?.kind, dialog: v.ui.dialog(), menu: v.ui.menuOpen(), hidden: document.hidden, said: v.said, scale: v.view.scale, goal: v.goal().scale }; return JSON.stringify(out); }")
        raise AssertionError(f"never at rest: {why}") from e
    pg.wait_for_timeout(560)  # the graph moves over for a panel 450 ms after a press
    pg.wait_for_function(IDLE, timeout=60000)
    expect(pg.evaluate("[...__vr.S.pos, __vr.view.scale, __vr.view.yaw, __vr.view.pos.x, __vr.view.pos.y, __vr.view.pos.z].every(Number.isFinite)"), "a place in the graph is not a number")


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
    pg.evaluate("__vr.coach.run('stop')")  # the lessons have a test of their own
    pg.wait_for_timeout(250)  # the graph takes the room that the lesson had
    settle(pg)


def pull(pg, side="right", hold=120):
    pg.evaluate("s => trigger(s, 1)", side)
    pg.wait_for_timeout(hold)
    pg.evaluate("s => trigger(s, 0)", side)
    pg.wait_for_timeout(hold)


def tap_key(pg, side, k, hold=120):
    pg.evaluate("([s,k]) => key(s,k,1)", [side, k])
    pg.wait_for_timeout(hold)
    pg.evaluate("([s,k]) => key(s,k,0)", [side, k])
    pg.wait_for_timeout(200)


def press(pg, panel, bid, side="right"):
    pg.evaluate("([p,b]) => __vr.reveal(p,b)", [panel, bid])
    pg.wait_for_function("([p,b]) => __vr.buttonAt(p,b)", arg=[panel, bid], timeout=15000)
    pg.wait_for_timeout(200)
    pg.evaluate("([s,p,b]) => { const w = __vr.buttonAt(p,b); aim(s, w.x, w.y, w.z); }", [side, panel, bid])
    pg.wait_for_timeout(220)
    pull(pg, side)
    pg.wait_for_timeout(150)


def aim_node(pg, i, side="right"):
    pg.evaluate("([s,i]) => aim(s, ...nodeWorld(i))", [side, i])
    pg.wait_for_timeout(250)


def tap_node(pg, i, side="right"):
    aim_node(pg, i, side)
    pull(pg, side)


def nodes(pg):
    return pg.evaluate("__vr.S.nodes.length")


def sel(pg):
    return pg.evaluate("__vr.sel()")


def count(pg):
    s = sel(pg)
    return len(s["nodes"]) + len(s["edges"])


def nid(pg, i):
    return pg.evaluate("i => __vr.id(i)", i)


def run(pg, cmd, **args):
    return pg.evaluate("([cmd, args]) => __vr.run({cmd, args})", [cmd, args])


def clear(pg):
    """Nothing selected, no tool, no menu, the whole graph in view."""
    pg.evaluate("async () => { __vr.ui.closeMenu(); await __vr.run({cmd:'tool',args:{name:'point'}}); await __vr.run({cmd:'peel',args:{depth:null}}); __vr.setSel(null); await __vr.run({cmd:'fit'}); }")
    settle(pg)


def in_view(pg, i):
    """True when a node is drawn between the open panels, above the tool strip."""
    return pg.evaluate("""i => { const R = __vr.room(), T = __vr.ui.group.parent, v = T.worldToLocal(__vr.world(i)), c = Math.cos(R.g), s = Math.sin(R.g), y = v.y * c - v.z * s, z = v.y * s + v.z * c;
      const a = v.x / -z, b = y / -z; return z < 0 && a > R.l - 0.03 && a < R.r + 0.03 && b > R.b - 0.03 && b < R.t + 0.03; }""", i)


def out_of_view(pg):
    return [i for i in range(nodes(pg)) if not in_view(pg, i)]


def free_nodes(pg, k=1, extra="true", side="right"):
    """Nodes this controller can reach with nothing in the way."""
    out = pg.evaluate("([o, js, k]) => { const ok = new Function('i', 'n', 'return ' + js); return __vr.pickable(o).filter(i => ok(i, __vr.S.nodes[i])).slice(0, k); }", [RIGHT if side == "right" else LEFT, extra, k])
    expect(len(out) == k, f"only {len(out)} of {k} reachable nodes: {extra}")
    return out


def free_node(pg, extra="true"):
    return free_nodes(pg, 1, extra)[0]


def aim_link(pg, side="right"):
    """Points at a link that can be reached and gives its key and ids."""
    k = pg.evaluate("([s, o]) => { for (let k = 0; k < __vr.S.G.curves.length; k++) { const w = __vr.linkAt(k, o); if (w) { aim(s, w.x, w.y, w.z); const c = __vr.S.G.curves[k]; return { key: c.key, ids: c.ids, ends: [__vr.id(c.a), __vr.id(c.b)] }; } } return null; }", [side, RIGHT if side == "right" else LEFT])
    expect(k, "no link to point at")
    pg.wait_for_timeout(250)
    return k


def empty_spot(pg, side="right"):
    """A world point in front of the wearer where the controller's ray hits nothing."""
    p = pg.evaluate("""async o => { const T = await import('three'); for (const y of [2.6, 2.75, 2.9, 1.9, 1.5, 1.2]) for (const x of [0, 0.3, -0.3, 0.6, -0.6, 1.3, -1.3]) {
      const v = new T.Vector3(x, y, -1.5), from = new T.Vector3(...o); if (__vr.target(new T.Ray(from, v.clone().sub(from).normalize())).key === '') return [x, y, -1.5]; } return null; }""", RIGHT if side == "right" else LEFT)
    expect(p, "nothing empty to point at")
    return p


def aim(pg, p, side="right"):
    pg.evaluate("([s,p]) => aim(s, ...p)", [side, list(p)])


def tap_empty(pg, side="right"):
    aim(pg, empty_spot(pg, side), side)
    pg.wait_for_timeout(200)
    pull(pg, side)


def sweep(pg, points, side="right", steps=10, wait=16):
    """Moves the ray of a pressed controller through world points."""
    for p, q in zip(points, points[1:]):
        for k in range(1, steps + 1):
            aim(pg, [p[c] + (q[c] - p[c]) * k / steps for c in range(3)], side)
            pg.wait_for_timeout(wait)


def loop_around(pg, margin=0.12):
    """World corners of a loop round the whole graph, on a plane through its middle, first corner repeated."""
    return pg.evaluate("""m => { let a = [1e9,1e9], b = [-1e9,-1e9], z = 0, n = __vr.S.nodes.length; for (let i = 0; i < n; i++) { const w = __vr.world(i); const k = 1.7 / -w.z; a = [Math.min(a[0], w.x*k), Math.min(a[1], 1.6+(w.y-1.6)*k)]; b = [Math.max(b[0], w.x*k), Math.max(b[1], 1.6+(w.y-1.6)*k)]; }
      return [[a[0]-m,b[1]+m,-1.7],[b[0]+m,b[1]+m,-1.7],[b[0]+m,a[1]-m,-1.7],[a[0]-m,a[1]-m,-1.7],[a[0]-m,b[1]+m-0.02,-1.7]]; }""", margin)


def close(a, b, tol):
    return all(abs(x - y) <= tol for x, y in zip(a, b))


# ---------- on the emulated headset ----------------------------------------------------
def headset(b, url):
    pg = new_page(b, url + "?scene=aws&layout=force")
    ready(pg)

    def first():
        shot(pg, "01-start")
        expect(pg.locator("#start").is_visible() and not pg.evaluate("__vr.ui.group.visible"), "the start card is missing")
        return pg.locator("#status").inner_text()
    check("start card before VR", first, pg)

    def go():
        enter(pg)
        shot(pg, "02-headset")
        out = out_of_view(pg)
        expect(nodes(pg) == 164 and len(out) <= 3, (nodes(pg), len(out)))
        names = pg.evaluate("__vr.panels.filter(p => p.visible).map(p => p.name)")
        expect({"top", "toolbar", "strip", "zoom", "status", "legend"} <= set(names), names)
        return f"164 nodes, {len(out)} outside the free window, panels {len(names)}"
    check("enters VR: graph in the free window, panels up", go, pg)

    def pick():
        a, c, d = free_nodes(pg, 3)
        run(pg, "select.only", nodes=[nid(pg, a), nid(pg, c), nid(pg, d)])
        clear(pg)
        a, c, d = free_nodes(pg, 3)
        tap_node(pg, a)
        expect(sel(pg) == {"nodes": [nid(pg, a)], "edges": []}, sel(pg))
        cat = pg.evaluate("i => __vr.S.nodes[i].category", a)
        settle(pg)
        c = free_node(pg)
        tap_node(pg, c, "right")
        expect(sel(pg)["nodes"] == [nid(pg, c)], "a tap did not replace the selection")
        shot(pg, "03-selected")
        return f"{cat}, then another"
    check("P-03 a tap selects only that node", pick, pg)

    def link():
        clear(pg)
        k = aim_link(pg)
        pull(pg)
        expect(sel(pg)["edges"] == k["ids"] and not sel(pg)["nodes"], sel(pg))
        return "one relationship"
    check("P-61 a relationship is hit directly and selects its own id", link, pg)

    def empties():
        clear(pg)
        ids = [nid(pg, i) for i in free_nodes(pg, 3)]
        run(pg, "select.only", nodes=ids)
        at = pg.evaluate("__vr.history.list().at")
        pg.evaluate("key('right','a',1)")
        tap_empty(pg)
        kept = count(pg)
        pg.evaluate("key('right','a',0)")
        pg.wait_for_timeout(200)
        tap_empty(pg)
        expect(kept == 3 and count(pg) == 0 and pg.evaluate("__vr.said") == "Cleared 3" and pg.evaluate("__vr.history.list().at") == at, (kept, count(pg), pg.evaluate("__vr.said")))
        run(pg, "select.restore")
        expect(count(pg) == 3, "Restore")
        run(pg, "tool", name="add")
        tap_empty(pg)
        expect(count(pg) == 3, "Add on, tap on empty cleared")
        run(pg, "tool", name="point")
        return "clears, restores, and does nothing with A held or Add on"
    check("P-04 a tap on empty space", empties, pg)

    def toggles():
        clear(pg)
        a, c = free_nodes(pg, 2, "nodeWorld(i)[0] < 0.05")
        tap_node(pg, a)
        settle(pg)  # the graph moves over for the selection panel
        pg.evaluate("key('right','a',1)")
        pg.wait_for_timeout(100)
        tap_node(pg, c)
        k = aim_link(pg)
        pull(pg)
        three = sel(pg)
        aim_node(pg, c)
        pg.evaluate("trigger('right',1)")   # five degrees of drift must not move the node
        p0 = pg.evaluate("i => nodeWorld(i)", c)
        sweep(pg, [p0, [p0[0] + 0.12, p0[1], p0[2]]])
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(150)
        pg.evaluate("key('right','a',0)")
        pg.wait_for_timeout(200)
        expect(len(three["nodes"]) == 2 and three["edges"] == k["ids"], three)
        expect(sel(pg) == {"nodes": [nid(pg, a)], "edges": k["ids"]}, sel(pg))
        expect(close(pg.evaluate("i => nodeWorld(i)", c), p0, 1e-4) and not pg.evaluate("__vr.ui.menuOpen()"), "the node moved, or a menu opened")
        return "two nodes and a link; again takes one out; drift moves nothing"
    check("P-05 A held and tap toggles, links too", toggles, pg)

    def grows():
        clear(pg)
        i = free_node(pg, "__vr.S.G.adj[i].length > 0 && __vr.S.G.adj[i].length < 12")
        want = pg.evaluate("""i => { const A = __vr.S.G.adj, step = s => new Set([...s, ...[...s].flatMap(j => A[j].map(x => x.to))]); const one = step(new Set([i])); return [one.size, step(one).size]; }""", i)
        pg.evaluate("key('right','b',1)")
        tap_node(pg, i)
        one = count(pg)
        tap_node(pg, i)
        two = count(pg)
        settle(pg)  # the graph moves over for the selection panel
        aim_link(pg)
        pull(pg)
        three = sel(pg)
        pg.evaluate("key('right','b',0)")
        pg.wait_for_timeout(200)
        expect([one, two] == want and len(three["edges"]) == 1 and len(three["nodes"]) == two, (one, two, want))
        return f"1 to {one} to {two}, a link adds one"
    check("P-06 B held and tap adds the neighbours, and again", grows, pg)

    def drag():
        clear(pg)
        a, c, d, e = free_nodes(pg, 4)
        run(pg, "select.only", nodes=[nid(pg, a), nid(pg, c), nid(pg, d)])
        settle(pg)
        a = pg.evaluate("([o,l]) => __vr.pickable && l.find(i => { const w = nodeWorld(i); return true; })", [RIGHT, [a, c, d]])
        before = pg.evaluate("Array.from(__vr.S.pos)")
        three = [a, c, d]
        aim_node(pg, a)
        p0 = pg.evaluate("i => nodeWorld(i)", a)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(100)
        sweep(pg, [p0, [p0[0] - 0.25, p0[1] + 0.12, p0[2]]])
        pg.wait_for_timeout(300)
        shot(pg, "04-dragging")
        pg.evaluate("trigger('right',0)")
        settle(pg)
        after = pg.evaluate("Array.from(__vr.S.pos)")
        moved = [i for i in range(nodes(pg)) if any(abs(after[i * 3 + c2] - before[i * 3 + c2]) > 1e-5 for c2 in range(3))]
        expect(sorted(moved) == sorted(three), ("moved", moved, three))
        scale = pg.evaluate("__vr.view.scale")
        shift = [[(after[i * 3 + x] - before[i * 3 + x]) * scale for x in range(3)] for i in three]
        expect(all(close(shift[0], s, 0.001) for s in shift) and max(map(abs, shift[0])) > 0.05, shift)
        expect(len(sel(pg)["nodes"]) == 3 and not pg.evaluate("[...__vr.S.doc.pins].length"), "selection or pins changed")
        run(pg, "undo")
        settle(pg)
        expect(max(abs(x - y) for x, y in zip(pg.evaluate("Array.from(__vr.S.pos)"), before)) < 1e-4, "undo did not restore")
        i = free_node(pg)
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        sweep(pg, [p0, [p0[0] + 0.2, p0[1], p0[2]]])
        pg.evaluate("trigger('right',0)")
        settle(pg)
        expect(len(sel(pg)["nodes"]) == 3, "dragging an unselected node changed the selection")
        run(pg, "undo")
        settle(pg)
        return "three keep their distances, nobody else moves, one undo step"
    check("P-08 P-10 dragging moves the selection and nothing else, no pin", drag, pg)

    def pin():
        clear(pg)
        run(pg, "pref", key="pinOnDrag", value=True)
        i = free_node(pg)
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        sweep(pg, [p0, [p0[0] + 0.2, p0[1], p0[2]]])
        pg.evaluate("trigger('right',0)")
        settle(pg)
        pins = pg.evaluate("[...__vr.S.doc.pins]")
        run(pg, "pref", key="pinOnDrag", value=False)
        run(pg, "undo")
        settle(pg)
        expect(pins == [nid(pg, i)] and pg.evaluate("__vr.S.doc.pins.size") == 0, pins)
        return "only the grabbed node"
    check("P-10 pin on drag", pin, pg)

    def cancels():
        clear(pg)
        i = free_node(pg)
        h0 = pg.evaluate("hash()")
        for how in ("lost", "close"):
            aim_node(pg, i)
            p0 = pg.evaluate("i => nodeWorld(i)", i)
            pg.evaluate("trigger('right',1)")
            sweep(pg, [p0, [p0[0] + 0.25, p0[1], p0[2]]])
            if how == "lost":
                pg.evaluate("dev.controllers.right.connected = false")
                pg.wait_for_timeout(700)
                pg.evaluate("trigger('right',0); dev.controllers.right.connected = true")
                pg.wait_for_timeout(400)
            else:
                tap_key(pg, "right", "b")
                pg.evaluate("trigger('right',0)")
            settle(pg)
            expect(pg.evaluate("hash()") == h0, how + " changed the graph")
            expect(close(pg.evaluate("i => nodeWorld(i)", i), p0, 0.004), (how, "the node did not spring back"))
        return "tracking lost and B: it springs back, no undo step"
    check("negative: a drag that is lost or closed changes nothing", cancels, pg)

    def turns():
        clear(pg)
        q = empty_spot(pg)
        s0 = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        aim(pg, q)
        pg.wait_for_timeout(150)
        pg.evaluate("trigger('right',1)")
        for k in range(1, 13):
            pg.evaluate("k => { const p = dev.controllers.right.position; p.set(0.22 + k * 0.01, 1.3, -0.3); }", k)
            pg.wait_for_timeout(16)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        s1 = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        rest_hands(pg)
        expect(abs(s1[0] - s0[0]) > 0.3 and close(s1[1:], s0[1:], 1e-4), (s0, s1))
        clear(pg)
        s0 = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        before = pg.evaluate("Array.from(__vr.S.pos)")
        aim_link(pg)
        pg.evaluate("dev.controllers.right.updateButtonValue('squeeze', 1)")
        for k in range(1, 13):
            pg.evaluate("k => { const p = dev.controllers.right.position; p.set(0.22 - k * 0.01, 1.3, -0.3); }", k)
            pg.wait_for_timeout(16)
        pg.evaluate("dev.controllers.right.updateButtonValue('squeeze', 0)")
        pg.wait_for_timeout(300)
        s1 = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        rest_hands(pg)
        expect(s1[2] < s0[2] - 0.05 and close(s1[:2], s0[:2], 1e-3) and pg.evaluate("Array.from(__vr.S.pos)") == before, (s0, s1))
        return "trigger on empty turns, grip carries, no node moves"
    check("P-11 turning and carrying the graph", turns, pg)

    def sticks():
        clear(pg)
        i = free_node(pg)
        aim_node(pg, i)
        w0, s0 = pg.evaluate("i => [nodeWorld(i), __vr.view.scale]", i)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, -1)")
        pg.wait_for_function("s => __vr.view.scale > s * 1.9", arg=s0, timeout=8000)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        pg.wait_for_timeout(200)
        w1 = pg.evaluate("i => nodeWorld(i)", i)
        expect(sum((x - y) ** 2 for x, y in zip(w0, w1)) ** 0.5 < 0.02, (w0, w1))
        y0 = pg.evaluate("__vr.view.yaw")
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 1, 0)")
        pg.wait_for_timeout(500)
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        x0 = pg.evaluate("__vr.view.pos.x")
        expect(abs(pg.evaluate("__vr.view.yaw") - y0) > 0.3, "no turn")
        pg.evaluate("dev.controllers.left.updateAxes('thumbstick', 1, 0)")
        pg.wait_for_timeout(400)
        pg.evaluate("dev.controllers.left.updateAxes('thumbstick', 0, 0)")
        expect(abs(pg.evaluate("__vr.view.pos.x") - x0) > 0.08, "no pan")
        clear(pg)
        s0 = pg.evaluate("__vr.view.scale")
        press(pg, "zoom", "zoom-in")
        settle(pg)
        k = pg.evaluate("__vr.view.scale") / s0
        expect(abs(k - 1.35) < 0.02, k)
        return f"the pointed node stays put in a 2x zoom; turn; pan; button x{k:.2f}"
    check("P-12 P-20 the sticks and the zoom button", sticks, pg)

    def frames():
        clear(pg)
        i = free_node(pg)
        tap_node(pg, i)
        settle(pg)
        run(pg, "locate")
        settle(pg)
        s1 = pg.evaluate("__vr.view.scale")
        run(pg, "fit")
        settle(pg)
        s2 = pg.evaluate("__vr.view.scale")
        expect(s1 > s2 * 1.2 and len(out_of_view(pg)) <= 3, (s1, s2, len(out_of_view(pg))))
        pg.evaluate("dev.controllers.right.updateButtonValue('thumbstick', 1)")
        pg.wait_for_timeout(100)
        pg.evaluate("dev.controllers.right.updateButtonValue('thumbstick', 0)")
        settle(pg)
        near = pg.evaluate("__vr.view.scale")
        pg.evaluate("dev.controllers.right.updateButtonValue('thumbstick', 1)")
        pg.wait_for_timeout(100)
        pg.evaluate("dev.controllers.right.updateButtonValue('thumbstick', 0)")
        settle(pg)
        back = pg.evaluate("__vr.view.scale")
        expect(near > s2 * 1.2 and abs(back - s2) < 0.05 * s2, (near, back, s2))
        return "Fit shows all, Locate the node, a second click goes back"
    check("P-21 Fit and Locate", frames, pg)

    def menus():
        clear(pg)
        a, c, d = free_nodes(pg, 3, "nodeWorld(i)[0] < 0.05")  # when the selection panel opens the graph moves right, and a node may end behind the toolbar for the hand
        run(pg, "select.only", nodes=[nid(pg, c), nid(pg, d)])
        settle(pg)
        aim_node(pg, a)
        tap_key(pg, "right", "a")
        expect(pg.evaluate("__vr.S.mode.menu.kind") == "node" and sel(pg)["nodes"] == [nid(pg, a)], (pg.evaluate("__vr.S.mode.menu"), sel(pg)))
        shot(pg, "05-menu")
        pg.wait_for_timeout(200)
        tap_key(pg, "right", "b")
        expect(not pg.evaluate("__vr.ui.menuOpen()") and count(pg) == 1, "Close closed more than the menu")
        run(pg, "select.only", nodes=[nid(pg, a), nid(pg, c)])
        settle(pg)
        aim_node(pg, a)
        tap_key(pg, "right", "a")
        expect(len(sel(pg)["nodes"]) == 2 and pg.evaluate("__vr.ui.menuOpen()"), "the selection was not kept")
        tap_empty(pg)
        expect(not pg.evaluate("__vr.ui.menuOpen()") and count(pg) == 2, "a tap outside must only close the menu")
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(200)
        tap_key(pg, "right", "a")
        expect(pg.evaluate("__vr.S.mode.menu.kind") == "background", "background menu")
        run(pg, "close")
        k = aim_link(pg)
        tap_key(pg, "right", "a")
        expect(pg.evaluate("__vr.S.mode.menu.kind") == "edge" and sel(pg)["edges"] == k["ids"], "edge menu")
        run(pg, "close")
        i = free_node(pg)
        aim_node(pg, i)
        pg.evaluate("key('right','a',1)")
        pg.wait_for_timeout(1000)
        pg.evaluate("key('right','a',0)")
        pg.wait_for_timeout(200)
        expect(not pg.evaluate("__vr.ui.menuOpen()"), "A held for a second opened a menu")
        return "node, kept selection, background, edge, tap outside, A held long"
    check("P-13 P-14 P-36 menus by A", menus, pg)

    def other_ray():
        clear(pg)
        a = free_node(pg)
        aim_node(pg, a)
        c = pg.evaluate("([o, a]) => __vr.pickable(o).find(i => i !== a)", [LEFT, a])
        aim_node(pg, c, "left")
        pull(pg, "left")
        tap_key(pg, "right", "a")
        expect(sel(pg)["nodes"] == [nid(pg, a)], "the menu took the wrong ray")
        run(pg, "close")
        clear(pg)
        c = pg.evaluate("o => __vr.pickable(o)[0]", LEFT)
        aim_node(pg, c, "left")
        pg.evaluate("trigger('left',1)")
        pg.wait_for_timeout(900)
        opened = pg.evaluate("__vr.ui.menuOpen()")
        pg.evaluate("trigger('left',0)")
        pg.wait_for_timeout(300)
        expect(opened and pg.evaluate("__vr.ui.menuOpen()") and sel(pg)["nodes"] == [nid(pg, c)], "hold with the off hand")
        run(pg, "close")
        rest_hands(pg)
        return "A uses its own ray; the off trigger held opens the menu, which stays"
    check("negative: the menu belongs to the ray of its button", other_ray, pg)

    def lassos():
        clear(pg)
        ring = loop_around(pg)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        pg.evaluate("key('right','a',1)")
        pg.wait_for_timeout(100)
        pg.evaluate("trigger('right',1)")
        sweep(pg, ring[:3])
        pg.evaluate("key('right','a',0)")       # letting go of A in the middle does not end the stroke
        sweep(pg, ring[2:])
        shot(pg, "06-lasso")
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        got = len(sel(pg)["nodes"])
        expect(got == nodes(pg) and pg.evaluate("__vr.S.chip.kind") == "loop", (got, pg.evaluate("__vr.said")))
        shot(pg, "07-loop-chip")
        press(pg, "chip", "other")
        expect(len(sel(pg)["edges"]) > 300 and not sel(pg)["nodes"], (len(sel(pg)["edges"])))
        run(pg, "select.clear")
        run(pg, "tool", name="edge-lasso")
        settle(pg)
        ring = loop_around(pg)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right',1)")
        sweep(pg, ring)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        n = len(sel(pg)["edges"])
        expect(n == pg.evaluate("__vr.S.doc.raw.size") and pg.evaluate("__vr.S.mode.tool") == "point", (n, pg.evaluate("__vr.S.mode.tool")))
        return f"A + drag: {got} nodes; links instead; Edge lasso: {n} links; it disarms"
    check("P-15 P-16 P-17 node and edge lasso, the loop chip", lassos, pg)

    def lasso_part():
        clear(pg)
        a, c = free_nodes(pg, 2)
        run(pg, "select.only", nodes=[nid(pg, a)])
        settle(pg)
        w = pg.evaluate("""async i => { const T = await import('three'), eye = new T.Vector3(0, dev.position.y, 0), mid = __vr.ui.group.parent.localToWorld(__vr.view.pos.clone()), n = mid.clone().sub(eye).normalize();
          const d = __vr.world(i).sub(eye); return eye.addScaledVector(d, mid.sub(new T.Vector3(0, dev.position.y, 0)).dot(n) / d.dot(n)).toArray(); }""", c)  # where the eye sees it on the drawing plane
        r = 0.05
        ring = [[w[0] + r * x, w[1] + r * y, w[2]] for x, y in ((-1, 1), (1, 1), (1, -1), (-1, -1), (-1, 0.8))]
        run(pg, "tool", name="lasso")
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right',1)")
        sweep(pg, ring)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        got = set(sel(pg)["nodes"])
        expect(nid(pg, c) in got and len(got) < 40, (len(got), pg.evaluate("[__vr.said, __vr.S.mode.tool, __vr.hovers()]"), ring))
        press(pg, "chip", "add")
        expect(set(sel(pg)["nodes"]) == got | {nid(pg, a)}, "Add to selection")
        return f"{len(got)} nodes, then added to the one before"
    check("P-17 a small loop from the strip, then Add to selection", lasso_part, pg)

    def brush():
        clear(pg)
        run(pg, "tool", name="brush")
        settle(pg)  # the graph makes room for the chip
        i = free_node(pg)
        at = pg.evaluate("__vr.history.list().at")
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        sweep(pg, [p0, [p0[0] + 0.15, p0[1] + 0.05, p0[2]]])
        shot(pg, "08-brush")
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(200)
        n = count(pg)
        expect(n >= 1 and nid(pg, i) in sel(pg)["nodes"], n)
        settle(pg)  # the graph moves over for the selection panel
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(150)
        sweep(pg, [p0, [p0[0] + 0.02, p0[1], p0[2]]])
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(200)
        expect(nid(pg, i) not in sel(pg)["nodes"], "a stroke that starts on a selected node must erase")
        r0 = pg.evaluate("__vr.S.chip.radius")
        press(pg, "chip", "more")
        expect(pg.evaluate("__vr.S.chip.radius") > r0 and pg.evaluate("__vr.history.list().at") == at, "radius")
        tap_key(pg, "right", "b")
        expect(pg.evaluate("__vr.S.mode.tool") == "point", "B did not end the brush")
        return f"{n} painted, one erased, wider"
    check("brush: paints, erases, changes its size", brush, pg)

    def peel():
        clear(pg)
        press(pg, "strip", "peel")
        settle(pg)
        c0 = pg.evaluate("__vr.S.chip.count")
        run(pg, "peel", depth=pg.evaluate("__vr.view.pos.length()"))
        c1 = pg.evaluate("__vr.S.chip.count")
        shot(pg, "09-peel")
        behind = pg.evaluate("[...__vr.S.mode.peel.mask].findIndex(v => v)")
        aim_node(pg, behind)
        key = pg.evaluate("__vr.hovers().find(h => h.src === 0 || h.src === 1)?.key")
        expect(c1 > c0 and key != "node/" + nid(pg, behind), (c0, c1, key))
        tap_key(pg, "right", "b")
        expect(pg.evaluate("__vr.S.mode.peel") is None, "B did not end it")
        return f"{c1} in front hidden and not hit"
    check("peel: nearer nodes go away and cannot be hit", peel, pg)

    def tidy_history():
        clear(pg)
        h0, at = pg.evaluate("[hash(), __vr.history.list().at]")
        for i in free_nodes(pg, 3):
            run(pg, "pin", ids=[nid(pg, i)], on=True)
        h3 = pg.evaluate("hash()")
        for _ in range(3):
            tap_key(pg, "left", "x")
        pg.wait_for_timeout(300)
        expect(pg.evaluate("hash()") == h0, "X three times")
        for _ in range(3):
            tap_key(pg, "left", "y")
        expect(pg.evaluate("hash()") == h3, "Y three times")
        pg.evaluate("key('left','x',1)")
        pg.wait_for_timeout(550)
        for k in range(1, 22):
            pg.evaluate("k => dev.controllers.left.position.set(-0.22 - k * 0.005, 1.3, -0.3)", k)
            pg.wait_for_timeout(16)
        pg.wait_for_timeout(150)
        shot(pg, "10-history")
        steps = pg.evaluate("__vr.S.past.steps")
        pg.evaluate("key('left','x',0)")
        settle(pg)
        rest_hands(pg)
        expect(steps == -2 and pg.evaluate("__vr.history.list().at") == at + 1, (steps, pg.evaluate("__vr.history.list()")))
        run(pg, "history.jump", steps=-1)
        expect(pg.evaluate("hash()") == h0, "jump")
        pg.evaluate("dev.controllers.right.connected = false")
        run(pg, "pin", ids=[nid(pg, 0)], on=True)
        pg.wait_for_timeout(1200)
        tap_key(pg, "left", "x")
        lone = pg.evaluate("hash()")
        pg.evaluate("dev.controllers.right.connected = true")
        pg.wait_for_timeout(400)
        rest_hands(pg)
        expect(lone == h0, "X without the right controller")
        return "X and Y, X held and moved goes two back, X works without the right controller"
    check("P-26 undo, redo and the history strip", tidy_history, pg)

    def panels_own():
        clear(pg)
        p = pg.evaluate("(w => [w.x, w.y, w.z])(__vr.buttonAt('strip', 'add'))")
        q = empty_spot(pg)
        aim(pg, q)
        pg.wait_for_timeout(200)
        ran = pg.evaluate("__vr.ran.length")
        pg.evaluate("trigger('right',1)")
        sweep(pg, [q, p], steps=30)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        expect(pg.evaluate("__vr.ran.length") == ran and pg.evaluate("__vr.S.mode.tool") == "point", pg.evaluate("__vr.ran.slice(-2)"))
        clear(pg)
        i = free_node(pg)
        aim_node(pg, i)
        s0 = pg.evaluate("__vr.view.scale")
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, -0.6)")
        pg.wait_for_timeout(200)
        aim(pg, p)
        s1 = pg.evaluate("__vr.view.scale")
        pg.wait_for_timeout(300)
        s2 = pg.evaluate("__vr.view.scale")
        pg.evaluate("dev.controllers.right.updateAxes('thumbstick', 0, 0)")
        expect(s2 > s1 > s0, (s0, s1, s2))
        return "a drag over a panel presses nothing, a held stick keeps zooming"
    check("negative: a press and a stick keep their owner", panels_own, pg)

    def esc():
        clear(pg)
        i = free_node(pg)
        run(pg, "select.only", nodes=[nid(pg, i)])
        run(pg, "peel", depth=0.5)
        run(pg, "tool", name="add")
        seen = []
        for _ in range(4):
            aim(pg, empty_spot(pg))
            pg.wait_for_timeout(120)
            tap_key(pg, "right", "b")
            seen.append(pg.evaluate("[__vr.S.mode.tool, !!__vr.S.mode.peel, __vr.sel().nodes.length]"))
        expect(seen == [["point", True, 1], ["point", False, 1], ["point", False, 0], ["point", False, 0]], seen)
        return "tool, peel, selection, nothing"
    check("P-28 B closes one thing at a time", esc, pg)

    def cost():
        clear(pg)
        pg.wait_for_timeout(400)
        d = pg.evaluate("[__vr.stats.draws, __vr.stats.tris, +__vr.stats.jsMs.toFixed(2)]")
        i = free_node(pg)
        aim_node(pg, i)
        tap_key(pg, "right", "a")
        pg.wait_for_timeout(300)
        m = pg.evaluate("[__vr.stats.draws, __vr.stats.tris]")
        run(pg, "close")
        expect(max(d[0], m[0]) <= 150 and max(d[1], m[1]) < 600000, (d, m))
        return f"{d[0]} draw calls, {d[1]} triangles, {d[2]} ms; {m[0]} calls with a menu"
    check("cost: draw calls and triangles for both eyes", cost, pg)

    def leave():
        run(pg, "exit")
        pg.wait_for_function("!__vr.presenting", timeout=10000)
        pg.wait_for_timeout(400)
        expect(pg.locator("#start").is_visible(), "no way back in")
        n = nodes(pg)
        pg.reload()
        ready(pg)
        expect(not pg.errors, pg.errors[:3])
        return f"{n} nodes, back on the start card, no error"
    check("Exit VR", leave, pg)
    pg.context.close()


SIZES = """() => { const T = __vr.ui.group.parent, a = [], e = [], d = [], q = (l, k) => l.sort((x, y) => x - y)[Math.round((l.length - 1) * k)]; __vr.S.G.nodes.forEach((n, i) => { if (__vr.S.G.hidden[i]) return; const w = T.worldToLocal(__vr.world(i)), r = w.length(); a.push(Math.atan2(w.x, -w.z) * 57.3); e.push(Math.asin(w.y / r) * 57.3); d.push(2 * 57.3 * Math.asin(Math.min(1, __vr.radius(i) / r))); });
  return { width: q(a, 1) - q(a, 0), top: q(e, 1), bottom: q(e, 0), node: q(d, 0.5) }; }"""


def look(b, url):
    """The graph is what one sees: its size, what a panel does to it, and the small folded panels."""
    for scene in ("aws", "homer", "okta", "github", "keycloak", "containers"):
        pg = new_page(b, url + f"?scene={scene}&layout=force", size=(1200, 1200))
        ready(pg)
        enter(pg)

        def big():
            m = pg.evaluate(SIZES)
            expect(m["width"] >= 62 and m["node"] >= 2.2, m)
            expect(m["bottom"] > -22, f"behind the dock: {m}")
            low = pg.evaluate("""() => { const e = []; for (const p of __vr.ui.panels) if (p.visible) for (const j of [0, 1]) { const v = p.at(p.pw / 2, p.ph * j).applyMatrix4(p.mesh.matrix); e.push(Math.asin(v.y / v.length()) * 57.3); } return [Math.min(...e), Math.max(...e)]; }""")
            expect(low[0] > -35 and low[1] < 20, ("panels out of the comfortable range", low))
            return f"{m['width']:.0f} degrees wide, median node {m['node']:.2f} degrees"
        check(f"look: the {scene} graph fills the view", big, pg)
        if scene != "aws":
            pg.context.close()
            continue

        def aside():
            m = pg.evaluate(SIZES)
            tap_node(pg, free_node(pg))
            settle(pg)
            expect(pg.evaluate("__vr.ui.menuOpen()?.kind") == "node", "no menu")
            p0 = pg.evaluate("() => __vr.space.pose.pos.toArray()")
            pg.wait_for_timeout(600)
            expect(pg.evaluate("() => __vr.space.pose.pos.toArray()") == p0, "the graph left its menu behind")
            run(pg, "close")  # the menu of the node; the graph waits for it
            settle(pg)
            k = pg.evaluate(SIZES)
            expect(k["node"] > m["node"] * 0.78, (m, k))
            expect(pg.evaluate("() => { const f = __vr.ui.free(), T = __vr.ui.group.parent; return f.left > -30 && __vr.S.G.nodes.every((n, i) => { const w = T.worldToLocal(__vr.world(i)); return Math.atan2(w.x, -w.z) * 57.3 > f.left; }); }"), "nodes behind the panel")
            clear(pg)
            settle(pg)
            return f"node {m['node']:.2f} to {k['node']:.2f} degrees, none behind the panel"
        check("look: a panel moves the graph aside at nearly its size", aside, pg)

        def still():
            pose = "() => [__vr.space.pose.scale, ...__vr.space.pose.pos.toArray()]"
            press(pg, "strip", "add")
            a, c = free_nodes(pg, 2)
            p0 = pg.evaluate(pose)
            tap_node(pg, a)
            pg.wait_for_timeout(1800)
            expect(pg.evaluate(pose) == p0, "it moved while a tool was active")
            tap_node(pg, c)
            expect(len(sel(pg)["nodes"]) == 2, sel(pg))
            run(pg, "tool", name="point")
            settle(pg)
            expect(pg.evaluate(pose) != p0, "it never moved aside")
            clear(pg)
            settle(pg)
            return "stays with a tool, moves after it"
        check("look: the graph stands still while more presses are likely", still, pg)

        def folds():
            aim(pg, empty_spot(pg))
            pg.wait_for_function("__vr.ui.folded('legend') && __vr.ui.folded('status') && __vr.ui.folded('zoom')", timeout=15000)
            free = pg.evaluate("__vr.ui.free()")
            for name, bid, grip in (("legend", "family/compute", "open"), ("zoom", "fit", "zoom-in")):
                expect(not pg.evaluate("([p, b]) => !!__vr.buttonAt(p, b)", [name, bid]), "open before it was pointed at")
                w = pg.evaluate("([p, b]) => { const w = __vr.buttonAt(p, b); return [w.x, w.y, w.z]; }", [name, grip])
                aim(pg, w)
                pg.wait_for_function("([p, b]) => !!__vr.buttonAt(p, b)", arg=[name, bid], timeout=5000)
                expect(pg.evaluate("__vr.ui.free()") == free, "a fold takes room from the graph")
                if name == "zoom":  # what the ray points at is still there after it opened, and does what it says
                    pg.wait_for_timeout(700)
                    now = pg.evaluate("p => { const w = __vr.buttonAt(p, 'zoom-in'); return [w.x, w.y, w.z]; }", name)
                    expect(math.dist(w, now) < 0.004 and pg.evaluate("__vr.hovers()")[0]["key"].endswith("zoom-in"), (w, now, pg.evaluate("__vr.hovers()")))
                    was = pg.evaluate("__vr.view.scale")
                    pg.evaluate("trigger('right', 1)")
                    pg.wait_for_timeout(120)
                    pg.evaluate("trigger('right', 0)")
                    pg.wait_for_function("s => __vr.space.goal().scale > s * 1.2", arg=was, timeout=5000)
                    run(pg, "fit")
                    settle(pg)
                shot(pg, f"look-fold-{name}")
                aim(pg, empty_spot(pg))
                pg.wait_for_function("p => __vr.ui.folded(p)", arg=name, timeout=5000)
            return "legend and zoom open on pointing and close after it"
        check("look: folded panels", folds, pg)
        pg.context.close()


def expand(b, url):
    """Everything that asks the server for more, and what comes back."""
    pg = new_page(b, url + "?scene=homer&layout=force")
    ready(pg)
    enter(pg)

    def bodies(path):
        return [json.loads(d) for m, u, d in pg.sent if m == "POST" and u.endswith(path)]

    def double():
        clear(pg)
        i = free_node(pg, "__vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] <= 20")
        n, who, h0 = nodes(pg), nid(pg, i), pg.evaluate("hash()")
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(60)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(150)
        still = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(60)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=20000)
        settle(pg)
        shot(pg, "20-expanded")
        m = nodes(pg)
        expect(close(p0, still, 1e-4), "the graph moved after the first tap")
        expect(who in sel(pg)["nodes"], ("selection", sel(pg)))
        body = bodies("/api/expand")[-1]
        expect(body["ids"] == [who] if "ids" in body else True, body)
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n and pg.evaluate("hash()") == h0, "undo")
        run(pg, "redo")
        settle(pg)
        expect(nodes(pg) == m, "redo")
        return f"{n} to {m} nodes, one undo step"
    check("P-07 P-48 a double tap expands", double, pg)

    def nothing_left():
        clear(pg)
        i = pg.evaluate("o => __vr.pickable(o).find(i => __vr.S.G.badge[i] === 0 && __vr.S.nodes[i].kind === 'node') ?? -1", RIGHT)
        expect(i >= 0, "no complete node")
        at = pg.evaluate("__vr.history.list().at")
        run(pg, "expand.default", id=nid(pg, i))
        expect(pg.evaluate("__vr.said") == "All neighbors are already displayed" and pg.evaluate("__vr.history.list().at") == at, pg.evaluate("__vr.said"))
        return "says so, no undo step"
    check("P-40 a node with nothing hidden", nothing_left, pg)

    def badge():
        clear(pg)
        i = free_node(pg, "__vr.S.G.badge[i] > 1 && __vr.S.G.badge[i] < 60")
        n = nodes(pg)
        tap_node(pg, i)
        settle(pg)
        pg.wait_for_timeout(900)
        w = pg.evaluate("i => { const p = __vr.graphView.badgePoint(i); return [p.x, p.y, p.z]; }", i)
        aim(pg, w)
        pg.wait_for_timeout(250)
        on = pg.evaluate("__vr.hovers().map(h => h.key)")
        expect("badge/" + nid(pg, i) in on, ("the badge is not hit", on))
        pg.evaluate("trigger('right',1)")
        sweep(pg, [w, [w[0], w[1] + 0.08, w[2]]], steps=6)
        shot(pg, "21-badge-pull-start")
        up = pg.evaluate("() => { const g = [...__vr.gestures.values()].find(g => g.pull); return g && g.pull.strands().length ? g.pull.strands()[0].tip : null; }")
        expect(up, "no strands")
        sweep(pg, [[w[0], w[1] + 0.08, w[2]], up], steps=10)
        pg.wait_for_timeout(200)
        shot(pg, "22-badge-fan")
        chip = pg.evaluate("__vr.S.chip")
        pg.evaluate("trigger('right',0)")
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=20000)
        settle(pg)
        expect(chip["kind"] == "pull" and chip["label"] == "All", chip)
        run(pg, "undo")
        settle(pg)
        return f"{n} to more by the strand All"
    check("P-42 pulling the badge to a strand", badge, pg)

    def branches():
        out = []
        cap = pg.evaluate("__vr.S.budget.expand_limit")
        hub = pg.evaluate("n => { const i = __vr.S.G.badge.findIndex(b => b > n); return i < 0 ? null : __vr.id(i); }", cap)
        if not hub:
            pg.evaluate("__vr.S.budget.expand_limit = 5")
            hub = pg.evaluate("() => { const i = __vr.S.G.badge.findIndex(b => b > 5); return i < 0 ? null : __vr.id(i); }")
        expect(hub, "no node over the limit")
        n, h0 = nodes(pg), pg.evaluate("hash()")
        run(pg, "expand.branch", ids=[hub])
        settle(pg)
        hubs = pg.evaluate("[...__vr.S.doc.hubs.keys()]")
        expect(hubs and all(h.startswith("hub:") for h in hubs) and nodes(pg) - n == len(hubs), (n, nodes(pg), hubs))
        out.append(f"{len(hubs)} hub groups")
        shot(pg, "23-hub-groups")
        view = pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]")
        old = pg.evaluate("Object.fromEntries(__vr.S.nodes.map((n, i) => [n.id, at(i)]))")
        left = pg.evaluate("h => __vr.S.doc.hubs.get(h).count ?? __vr.S.doc.hubs.get(h).remaining", hubs[0])
        k = nodes(pg)
        run(pg, "expand.default", id=hubs[0])
        settle(pg)
        now = pg.evaluate("Object.fromEntries(__vr.S.nodes.map((n, i) => [n.id, at(i)]))")
        expect(all(close(now[x], old[x], 1e-4) for x in old if x in now) and close(pg.evaluate("[__vr.view.yaw, __vr.view.scale, ...__vr.view.pos.toArray()]"), view, 1e-3), "old positions or the view changed")
        out.append(f"a page of {left}: {nodes(pg) - k} more")
        two = pg.evaluate("() => __vr.S.G.badge.reduce ? [...__vr.S.G.badge].map((b, i) => [b, i]).filter(([b, i]) => b > 0 && __vr.S.nodes[i].kind === 'node').sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, i]) => __vr.id(i)) : []")
        pg.evaluate("ids => { __vr.run({cmd: 'expand.more', args: {ids}}); }", two)
        pg.wait_for_function("__vr.ui.dialog() === 'selective-expand'", timeout=15000)
        shot(pg, "24-selective-expand")
        ncalls = len(bodies("/api/expand"))
        press(pg, "selective-expand", "expand")
        pg.wait_for_function("!__vr.ui.dialog()", timeout=8000)
        settle(pg)
        body = bodies("/api/expand")[-1]
        expect(len(bodies("/api/expand")) == ncalls + 1 and sorted(body["ids"]) == sorted(two) and body.get("categories") and body.get("limit") and body.get("order"), body)
        out.append("selective expand sends categories, limit, order")
        while pg.evaluate("__vr.history.canUndo") and pg.evaluate("hash()") != h0:
            run(pg, "undo")
        settle(pg)
        return "; ".join(out)
    check("P-42 P-43 P-44 P-45 the branches of expand", branches, pg)

    def removes():
        clear(pg)
        n, h0 = nodes(pg), pg.evaluate("hash()")
        ids = [nid(pg, i) for i in free_nodes(pg, 2)]
        run(pg, "select.only", nodes=ids)
        run(pg, "remove")
        settle(pg)
        expect(nodes(pg) == n - 2 and count(pg) == 0, nodes(pg))
        shot(pg, "25-removed")
        run(pg, "undo")
        settle(pg)
        expect(pg.evaluate("hash()") == h0 and sorted(sel(pg)["nodes"]) == sorted(ids), "undo gives nodes, places and selection")
        return "two nodes and their links, and back"
    check("P-25 P-50 remove", removes, pg)

    def copies():
        clear(pg)
        ids = [nid(pg, i) for i in free_nodes(pg, 3)]
        run(pg, "select.only", nodes=ids)
        run(pg, "copy")
        run(pg, "view.new")
        settle(pg)
        shot(pg, "26-landing")
        expect(nodes(pg) == 0 and pg.evaluate("__vr.panels.find(p => p.name === 'landing').visible"), "no landing card on an empty canvas")
        run(pg, "paste")
        settle(pg)
        expect(sorted(pg.evaluate("__vr.S.nodes.map(n => n.id)")) == sorted(ids), "paste")
        run(pg, "scene.open", id="homer")
        settle(pg)
        return "three nodes on an empty canvas"
    check("P-27 P-103 P-119 copy, New, paste", copies, pg)

    def categories():
        clear(pg)
        cat, k = pg.evaluate("() => { const m = {}; for (const n of __vr.S.nodes) m[n.category] = (m[n.category] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1])[0]; }")
        run(pg, "select.category", name=cat)
        expect(len(sel(pg)["nodes"]) == k, (cat, k, count(pg)))
        run(pg, "select.invert")
        expect(len(sel(pg)["nodes"]) == nodes(pg) - k, "invert")
        edge = pg.evaluate("[...__vr.S.doc.raw.keys()][0]")
        run(pg, "select.only", edges=[edge])
        run(pg, "select.addAll")
        expect(len(sel(pg)["nodes"]) == nodes(pg) and sel(pg)["edges"] == [edge], "Ctrl A keeps edges")
        run(pg, "select.all")
        expect(not sel(pg)["edges"], "All replaces")
        run(pg, "filter.category", name=cat, shown=False)
        settle(pg)
        grey = pg.evaluate("[...__vr.S.G.grey].filter(Boolean).length")
        shot(pg, "27-filtered")
        n = nodes(pg)
        run(pg, "remove.filtered")
        settle(pg)
        expect(grey == k and nodes(pg) == n - k, (grey, k, nodes(pg)))
        run(pg, "undo")
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, "undo")
        return f"{cat}: {k}"
    check("P-24 P-31 P-32 P-51 P-55 selecting and filtering by category", categories, pg)

    def layouts():
        clear(pg)
        out = []
        for name in ("hierarchical", "radial", "force"):
            ok = run(pg, "layout.set", name=name)
            settle(pg)
            expect(ok and pg.evaluate("__vr.S.doc.layout.name") == name and len(out_of_view(pg)) <= 2, (name, pg.evaluate("__vr.S.doc.layout"), out_of_view(pg)))
            shot(pg, "28-layout-" + name)
            out.append(name)
        return ", ".join(out)
    check("P-63 P-64 P-65 layouts run and fit", layouts, pg)

    def route():
        clear(pg)
        a, c = pg.evaluate("() => { const A = __vr.S.G.adj, d = new Map([[0, 0]]), q = [0]; for (const i of q) for (const x of A[i]) if (!d.has(x.to)) { d.set(x.to, d.get(i) + 1); q.push(x.to); } const far = [...d].sort((a, b) => b[1] - a[1])[0][0]; return [__vr.id(0), __vr.id(far)]; }")
        run(pg, "path.find", **{"from": a, "to": c})
        p = pg.evaluate("__vr.S.path")
        shot(pg, "29-path")
        expect(p["route"][0] == a and p["route"][-1] == c, p)
        run(pg, "path.end")
        return f"{len(p['route']) - 1} steps, at once"
    check("path between two nodes, with no mode in between", route, pg)

    def busy():
        clear(pg)
        pg.route("**/api/expand", lambda r: (time.sleep(1.2), r.continue_()))
        i = pg.evaluate("__vr.S.G.badge.findIndex(b => b > 0 && b <= 20)")
        pg.evaluate("id => { window.late = __vr.run({cmd:'expand.default', args:{id}}); }", nid(pg, i))
        pg.wait_for_timeout(200)
        n = nodes(pg)
        ok = run(pg, "undo")
        said = pg.evaluate("__vr.said")
        pg.evaluate("window.late")
        settle(pg)
        pg.unroute("**/api/expand")
        expect(ok is False and "Still loading" in said and nodes(pg) >= n, (ok, said))
        run(pg, "undo")
        settle(pg)
        expect(not pg.errors, pg.errors[:3])
        return "undo waits for the answer"
    check("undo while something is loading", busy, pg)
    pg.context.close()


def keep(b, url):
    """Saved views, the draft, the palette, search and help."""
    pg = new_page(b, url + "?scene=homer&layout=force")
    ready(pg)
    enter(pg)

    def palette():
        clear(pg)
        pg.evaluate("key('left','y',1)")
        pg.wait_for_timeout(700)
        pg.evaluate("key('left','y',0)")
        pg.wait_for_timeout(500)
        expect(pg.evaluate("__vr.ui.isOpen('commands')"), "Y held did not open the commands")
        shot(pg, "60-commands")
        rows = pg.evaluate("__vr.model().commands.map((c, i) => [c.label, i, !!c.disabled])")
        k = next(i for label, i, _ in rows if label == "Select all nodes")
        press(pg, "commands", f"cmd/{k}")
        settle(pg)
        expect(len(sel(pg)["nodes"]) == nodes(pg) and not pg.evaluate("__vr.ui.isOpen('commands')"), count(pg))
        return f"{len(rows)} commands, one pressed"
    check("P-29 P-112 the command palette", palette, pg)

    def search():
        clear(pg)
        press(pg, "top", "search")
        expect(pg.evaluate("__vr.typing()"), "the search field is not open")
        for ch in "awsid":
            press(pg, "keyboard", "k" + ch)
        pg.wait_for_function("__vr.model().data.search && !__vr.model().data.search.busy && __vr.model().data.search.items.length", timeout=15000)
        shot(pg, "61-search")
        n, before = nodes(pg), pg.evaluate("Object.fromEntries(__vr.S.nodes.map((n, i) => [n.id, at(i)]))")
        new = pg.evaluate("__vr.model().data.search.items.find(n => !__vr.S.doc.nodes.has(n.id))?.id")
        expect(new, "every result is on the canvas")
        press(pg, "search", "r/" + new)
        pg.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        settle(pg)
        now = pg.evaluate("Object.fromEntries(__vr.S.nodes.map((n, i) => [n.id, at(i)]))")
        expect(nodes(pg) == n + 1 and sel(pg)["nodes"] == [new] and all(close(now[x], before[x], 1e-4) for x in before), (n, nodes(pg)))
        run(pg, "undo")
        settle(pg)
        expect(nodes(pg) == n, "undo")
        return "typed on the drawn keyboard, one node added, nothing else moved"
    check("P-71 P-72 search and pick", search, pg)

    def saved():
        clear(pg)
        run(pg, "pin", ids=[nid(pg, 0)], on=True)
        run(pg, "filter.category", name=pg.evaluate("__vr.S.nodes[1].category"), shown=False)
        settle(pg)
        h, grey = pg.evaluate("[hash(), [...__vr.S.G.grey].filter(Boolean).length]")
        press(pg, "status", "save")
        expect(pg.evaluate("__vr.S.view.saved"), pg.evaluate("__vr.said"))
        vid = pg.evaluate("__vr.store.views()[0].id")
        run(pg, "view.new")
        run(pg, "view.open", id=vid)
        settle(pg)
        expect(pg.evaluate("[hash(), [...__vr.S.G.grey].filter(Boolean).length]") == [h, grey], "the view came back different")
        pg.goto(url + "?viz=" + vid)
        ready(pg)
        expect(pg.evaluate("[hash(), [...__vr.S.G.grey].filter(Boolean).length]") == [h, grey], "?viz")
        return "nodes, places, pins and filters, also by ?viz="
    check("P-103 P-105 P-126 save, New, Open", saved, pg)

    def draft():
        run(pg, "view.new")
        run(pg, "scene.open", id="keycloak")
        settle(pg)
        run(pg, "pin", ids=[nid(pg, 0)], on=True)
        h = pg.evaluate("hash()")
        pg.wait_for_timeout(1200)
        pg.goto(url)
        ready(pg)
        expect(pg.evaluate("hash()") == h, (nodes(pg), "the graph did not come back"))
        return f"{nodes(pg)} nodes back after the page closed"
    check("P-135 the recovery draft", draft, pg)

    def kept():
        expect(pg.locator("#keep").is_hidden(), "an empty list is shown")
        expect(run(pg, "query.export") is False, "nothing of one's own, but a file")
        pg.evaluate("__vr.S.queries.push({ id: 'u1', name: 'Mine', kind: 'cypher', cypher: 'MATCH (n) RETURN n', builtin: false, editable: true })")
        run(pg, "query.export")
        run(pg, "link.save", url="https://example.com/a", label="A page")
        run(pg, "link.save", url="javascript:alert(1)", label="bad")
        pg.wait_for_timeout(300)
        shot(pg, "65-kept")
        got = pg.evaluate("[...document.querySelectorAll('#keep a')].map(a => [a.textContent, a.protocol, a.download])")
        expect(len(got) == 2 and got[0][1] == "blob:" and got[0][2] and got[1][:2] == ["A page", "https:"], got)
        pg.evaluate("__vr.store.removeLink('https://example.com/a')")
        return "one file, one link, no script address"
    check("P-80 P-100 downloads and links wait on the page", kept, pg)

    def helps():
        enter(pg)
        run(pg, "help")
        pg.wait_for_timeout(300)
        shot(pg, "62-help")
        expect(pg.evaluate("__vr.ui.dialog()") == "help", "no help")
        run(pg, "close")
        pg.wait_for_timeout(200)
        expect(pg.evaluate("__vr.ui.dialog()") is None, "Close left it open")
        run(pg, "help.coach", do="start")
        pg.wait_for_timeout(400)
        shot(pg, "63-coach")
        expect(pg.evaluate("__vr.panels.find(p => p.name === 'coach').visible"), "no lesson card")
        run(pg, "help.coach", do="stop")
        for cmd, args in (("cache.refresh", {}), ("query.edit", {}), ("nonsense", {})):
            expect(run(pg, cmd, **args) is False, cmd)
        run(pg, "theme")
        settle(pg)
        shot(pg, "64-light")
        expect(pg.evaluate("__vr.theme()") == "light", "theme")
        run(pg, "theme")
        expect(not pg.errors, pg.errors[:3])
        return "help, the lessons, refused writes, light theme"
    check("P-113 P-114 help, lessons, theme, and what the gate refuses", helps, pg)
    pg.context.close()


def graph(b, url):
    """What the graph shows and holds: halos, focus, groups, limits, the first seconds."""
    pg = new_page(b, url + "?scene=aws&layout=force")
    ready(pg)
    enter(pg)

    def halos():
        clear(pg)
        i = free_node(pg, "__vr.S.G.adj[i].length > 0 && __vr.S.G.adj[i].length < 12")
        aim_node(pg, i)
        near = "i => { const m = __vr.masks(); return [[...(m.halo || [])].map((v, j) => v ? j : -1).filter(j => j >= 0), [...new Set([i, ...__vr.S.G.adj[i].map(x => x.to)])].sort((a, b) => a - b), !!m.dim && [...m.dim].some(Boolean)]; }"
        got, want, dull = pg.evaluate(near, i)
        expect(got == want and not dull, (got, want, dull))
        run(pg, "select.only", nodes=[nid(pg, i)])
        pg.wait_for_timeout(200)
        j = free_node(pg, f"i !== {i}")
        aim_node(pg, j)
        got, want, dull = pg.evaluate(near, i)
        expect(got == want and not dull, ("with a selection", got, want, dull))
        shot(pg, "90-halo")
        return f"{len(want)} nodes, nothing dims, and a selection keeps it"
    check("P-01 P-19 the halo is the neighbourhood", halos, pg)

    def grips():
        clear(pg)
        for s in ("left", "right"):
            aim(pg, empty_spot(pg, s), s)
        s0 = pg.evaluate("__vr.view.scale")
        pg.evaluate("for (const s of ['left', 'right']) dev.controllers[s].updateButtonValue('squeeze', 1)")
        pg.wait_for_timeout(100)
        for k in range(1, 16):
            pg.evaluate("k => { dev.controllers.left.position.x = -0.22 - k * 0.008; dev.controllers.right.position.x = 0.22 + k * 0.008; }", k)
            pg.wait_for_timeout(16)
        s1 = pg.evaluate("__vr.view.scale")
        pg.evaluate("for (const s of ['left', 'right']) dev.controllers[s].updateButtonValue('squeeze', 0)")
        pg.wait_for_timeout(150)
        rest_hands(pg)
        expect(s1 > s0 * 1.2, (s0, s1))
        return f"x{s1 / s0:.2f}"
    check("P-12 both grips scale the graph", grips, pg)

    def focus():
        clear(pg)
        run(pg, "scene.open", id="homer")
        settle(pg)
        run(pg, "focus.toggle")
        none = pg.evaluate("__vr.said")
        ok = run(pg, "cypher.add", text="MATCH (a:AWSAccount {id:'000000000000'})-[r:RESOURCE]->(i:EC2Instance) RETURN a, r, i LIMIT 5")
        settle(pg)
        dull = pg.evaluate("[...(__vr.masks().dim || [])].filter(Boolean).length")
        shot(pg, "91-focus")
        expect(ok and pg.evaluate("__vr.S.doc.result.ids ? true : !!__vr.S.doc.result") and 0 < dull < nodes(pg), (ok, dull, nodes(pg)))
        press(pg, "top", "focus")
        off = pg.evaluate("[...(__vr.masks().dim || [])].filter(Boolean).length")
        refused = run(pg, "cypher.add", text="CREATE (n) RETURN n")
        said = pg.evaluate("__vr.said")
        pg.errors = [e for e in pg.errors if "403" not in e]  # the browser reports the refused write
        expect(off == 0 and "Added" not in said and none, (off, refused, said))
        return f"{dull} dimmed; without a result: {none}; a write: {said}"
    check("P-68 P-95 focus on a query's result", focus, pg)

    def groups():
        clear(pg)
        run(pg, "scene.open", id="aws")
        settle(pg)
        rule = pg.evaluate("""() => { const m = {}; for (const n of __vr.S.nodes) for (const [p, v] of Object.entries(n.props || {})) if (typeof v === 'string') { const k = n.category + '\\u0000' + p + '\\u0000' + v; m[k] = (m[k] || 0) + 1; }
          const [k] = Object.entries(m).filter(([, c]) => c >= 3 && c < 12).sort((a, b) => b[1] - a[1])[0]; const [cat, prop] = k.split('\\u0000'); return { id: 't', title: 'Test', prop, categories: [cat] }; }""")
        n, h0 = nodes(pg), pg.evaluate("hash()")
        run(pg, "group.rule", rule=rule)
        settle(pg)
        gs = pg.evaluate("__vr.S.G.groups.map(g => [g.id, g.members.length, g.open])")
        expect(gs and all(g[1] >= 2 and not g[2] for g in gs) and nodes(pg) == n - sum(g[1] - 1 for g in gs), (rule, gs, n, nodes(pg)))
        shot(pg, "92-groups")
        gid, k = gs[0][0], gs[0][1]
        run(pg, "expand.default", id=gid)
        settle(pg)
        shot(pg, "93-open-group")
        expect(pg.evaluate("g => __vr.S.G.groups.find(x => x.id === g).open", gid), "a double tap did not open it")
        run(pg, "groups.all", open=False)
        settle(pg)
        expect(not any(pg.evaluate("__vr.S.G.groups.map(g => g.open)")), "collapse all")
        run(pg, "group.rule", rule=None)
        settle(pg)
        expect(nodes(pg) == n, "no rule")
        run(pg, "edgegroup", type=pg.evaluate("[...__vr.S.doc.raw.values()][0].type"), on=True)
        settle(pg)
        pg.errors = [e for e in pg.errors if "403" not in e]
        expect(not pg.errors, pg.errors[:3])
        return f"{len(gs)} groups by {rule['categories'][0]}.{rule['prop']}, one opened with {k} members"
    check("P-56 P-57 P-59 property groups", groups, pg)

    def full():
        run(pg, "scene.open", id="homer")
        clear(pg)
        n = nodes(pg)
        pg.evaluate("n => { __vr.S.budget.nodes = n; }", n)
        i = pg.evaluate("__vr.S.G.badge.findIndex(b => b > 0)")
        pg.evaluate("id => { __vr.run({cmd: 'expand.default', args: {id}}); }", nid(pg, i))
        pg.wait_for_function("__vr.ui.dialog() === 'canvas-full'", timeout=15000)
        shot(pg, "94-canvas-full")
        expect(nodes(pg) == n, "went over the budget")
        press(pg, "canvas-full", "close")
        settle(pg)
        expect(not pg.evaluate("__vr.ui.dialog()") and nodes(pg) == n, "close")
        pg.evaluate("__vr.run({cmd: 'budget.set', args: {}})")
        settle(pg)
        expect(pg.evaluate("[__vr.S.budget.nodes, __vr.S.budget.edges]") == [600, 1500], pg.evaluate("__vr.S.budget"))
        return "says so, adds nothing"
    check("P-49 the canvas is full", full, pg)

    def slots():
        clear(pg)
        pg.evaluate("window.caught = []; __vr.app.capture(id => { caught.push(id); }); 0")
        i = free_node(pg)
        tap_node(pg, i)
        pg.wait_for_timeout(500)
        got = pg.evaluate("caught")
        pg.evaluate("__vr.app.capture(null)")
        tap_node(pg, i)
        expect(got == [nid(pg, i)] and sel(pg)["nodes"] == got, (got, sel(pg)))
        return "a panel may take the next press"
    check("a press on a node can go to a panel's slot", slots, pg)

    def early():
        q = new_page(b, url, before=lambda p: p.route("**/api/status", lambda r: (time.sleep(2.5), r.continue_())))
        q.wait_for_function("window.__vr && __vr.S.phase === 'start'", timeout=20000)
        ok = run(q, "view.new")
        said = q.evaluate("__vr.said")
        ready(q)
        empty = nodes(q)  # the opening graph came by itself
        q.context.close()
        expect(ok is False and said == "Initializing…" and empty >= 100 and not q.errors, (ok, said, q.errors[:3]))
        return "refused with Initializing…"
    check("P-130 before the data is there", early, pg)
    pg.context.close()


def hands(b, url):
    pg = new_page(b, url + "?scene=homer&layout=force")
    ready(pg)
    pg.evaluate("dev.primaryInputMode = 'hand'")
    enter(pg)

    def pick():
        settle(pg)
        shot(pg, "70-hands")
        i = free_node(pg)
        tap_node(pg, i)
        expect(sel(pg)["nodes"] == [nid(pg, i)] and pg.evaluate("__vr.model().data.kind") == "hand", sel(pg))
        settle(pg)
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(250)
        pull(pg)
        expect(count(pg) == 0, "a pinch on empty did not clear")
        return "pinch selects, pinch on empty clears"
    check("hands P-03 P-04 pinch", pick, pg)

    def drag():
        clear(pg)
        i = free_node(pg)
        before = pg.evaluate("Array.from(__vr.S.pos)")
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(80)
        sweep(pg, [p0, [p0[0] - 0.25, p0[1], p0[2]]])
        pg.evaluate("trigger('right',0)")
        settle(pg)
        after = pg.evaluate("Array.from(__vr.S.pos)")
        moved = [j for j in range(nodes(pg)) if any(abs(after[j * 3 + c] - before[j * 3 + c]) > 1e-5 for c in range(3))]
        expect(moved == [i], moved)
        run(pg, "undo")
        settle(pg)
        return "only that node"
    check("hands P-08 pinch and drag", drag, pg)

    def hold():
        clear(pg)
        i = free_node(pg)
        aim_node(pg, i)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(420)
        shot(pg, "71-hold-ring")
        pg.wait_for_timeout(500)
        opened = pg.evaluate("__vr.ui.menuOpen()")
        ran = pg.evaluate("__vr.ran.length")
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        expect(opened and pg.evaluate("__vr.ui.menuOpen()") and pg.evaluate("__vr.ran.length") == ran, "the menu must stay and nothing may run")
        shot(pg, "72-hand-menu")
        run(pg, "close")
        aim(pg, empty_spot(pg))
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right',1)")
        pg.wait_for_timeout(1000)
        expect(not pg.evaluate("__vr.ui.menuOpen()"), "a pinch held on empty opened a menu")
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(200)
        return "a held pinch on a node, never on empty"
    check("hands P-13 a held pinch opens the menu", hold, pg)

    def ctrl():
        clear(pg)
        a, c = free_nodes(pg, 2)
        tap_node(pg, a)
        settle(pg)
        c = free_node(pg)
        aim(pg, empty_spot(pg, "left"), "left")
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('left',1)")
        pg.wait_for_timeout(3000)
        yaw = pg.evaluate("__vr.view.yaw")
        tap_node(pg, c)
        both = sel(pg)
        tap_node(pg, c)
        one = sel(pg)
        pg.evaluate("trigger('left',0)")
        pg.wait_for_timeout(200)
        rest_hands(pg)
        expect(len(both["nodes"]) == 2 and one["nodes"] == [nid(pg, a)] and not pg.evaluate("__vr.ui.menuOpen()") and abs(pg.evaluate("__vr.view.yaw") - yaw) < 1e-3, (both, one))
        return "after three seconds of holding: adds, takes out, no menu, no turn"
    check("hands P-05 the off hand holds a pinch, the other toggles", ctrl, pg)

    def two():
        clear(pg)
        s0 = pg.evaluate("__vr.view.scale")
        for s in ("left", "right"):
            aim(pg, empty_spot(pg, s), s)
        pg.wait_for_timeout(250)
        pg.evaluate("trigger('left',1); trigger('right',1)")
        pg.wait_for_timeout(120)
        for k in range(1, 16):
            pg.evaluate("k => { dev.hands.left.position.x = -0.22 - k * 0.008; dev.hands.right.position.x = 0.22 + k * 0.008; }", k)
            pg.wait_for_timeout(16)
        pg.evaluate("trigger('left',0); trigger('right',0)")
        pg.wait_for_timeout(200)
        rest_hands(pg)
        s1 = pg.evaluate("__vr.view.scale")
        expect(s1 > s0 * 1.2 and count(pg) == 0, (s0, s1))
        return f"x{s1 / s0:.2f}"
    check("hands P-12 both pinch empty and pull apart", two, pg)

    def handle():
        clear(pg)
        w = pg.evaluate("async () => { const T = await import('three'), p = new T.Vector3(); __vr.ui.group.parent.children.find(o => o.geometry?.type === 'CapsuleGeometry' && o.visible)?.getWorldPosition(p); return [p.x, p.y, p.z]; }")
        aim(pg, w)
        pg.wait_for_timeout(250)
        expect("handle/graph" in pg.evaluate("__vr.hovers().map(h => h.key)"), (w, pg.evaluate("__vr.hovers()")))
        a = pg.evaluate("[__vr.view.scale, __vr.view.yaw, __vr.view.pos.x]")
        pg.evaluate("trigger('right',1)")
        sweep(pg, [w, [w[0] - 0.3, w[1], w[2]]])
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(200)
        c = pg.evaluate("[__vr.view.scale, __vr.view.yaw, __vr.view.pos.x]")
        expect(c[2] < a[2] - 0.1 and close(a[:2], c[:2], 1e-3), (a, c))
        return "the cream bar carries the graph"
    check("hands P-11 the move handle", handle, pg)

    def tools():
        clear(pg)
        press(pg, "strip", "add")
        a, c = free_nodes(pg, 2)
        tap_node(pg, a)
        tap_node(pg, c)
        expect(len(sel(pg)["nodes"]) == 2, sel(pg))
        press(pg, "strip", "close")
        expect(pg.evaluate("__vr.S.mode.tool") == "point" and len(sel(pg)["nodes"]) == 2, "Close ends Add first")
        settle(pg)
        press(pg, "strip", "lasso")
        ring = loop_around(pg, 0.08)
        aim(pg, ring[0])
        pg.wait_for_timeout(200)
        pg.evaluate("trigger('right',1)")
        sweep(pg, ring)
        pg.evaluate("trigger('right',0)")
        pg.wait_for_timeout(300)
        expect(len(sel(pg)["nodes"]) == nodes(pg), (count(pg), nodes(pg)))
        run(pg, "pin", ids=[nid(pg, a)], on=True)
        press(pg, "top", "undo")
        expect(pg.evaluate("__vr.S.doc.pins.size") == 0, "Undo in the strip")
        return "Add, Close, Lasso, Undo from the strip"
    check("hands P-05 P-15 P-26 the tool strip", tools, pg)

    def quiet():
        clear(pg)
        h = pg.evaluate("hash()")
        pg.evaluate("""() => { const s = dev.activeSession || null; const t = __vr.S; for (const side of ['left', 'right']) { const g = dev.hands[side]; try { g.updateButtonValue?.('squeeze', 1); g.updateButtonValue?.('squeeze', 0); } catch {} } }""")
        i = free_node(pg)
        aim_node(pg, i)
        p0 = pg.evaluate("i => nodeWorld(i)", i)
        pg.evaluate("trigger('right',1)")
        sweep(pg, [p0, [p0[0] + 0.25, p0[1], p0[2]]])
        pg.evaluate("dev.hands.right.connected = false")
        pg.wait_for_timeout(700)
        pg.evaluate("trigger('right',0); dev.hands.right.connected = true")
        settle(pg)
        expect(pg.evaluate("hash()") == h and not pg.errors, pg.errors[:3])
        shot(pg, "73-hands-end")
        return "a hand that is lost in a drag changes nothing"
    check("negative: hands, tracking lost", quiet, pg)
    pg.context.close()


def flat(b, url):
    def page(query="?scene=homer&layout=force", **kw):
        q = new_page(b, url + query, xr=False, **kw)
        ready(q)
        return q
    q = page()
    to_px = """([kind, a, b]) => { const w = kind === 'node' ? __vr.world(a) : kind === 'link' ? __vr.linkAt(a) : __vr.buttonAt(a, b); if (!w) return null; const v = w.clone().project(__vr.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }"""

    def click(kind, a, bid=None, **kw):
        if kind == "button":
            q.evaluate("([p,b]) => __vr.reveal(p,b)", [a, bid])
            q.wait_for_timeout(150)
        xy = q.evaluate(to_px, [kind, a, bid])
        expect(xy and 0 < xy[0] < 1440 and 0 < xy[1] < 900, (kind, a, bid, "is not on the screen", xy))
        q.mouse.move(*xy)
        q.wait_for_timeout(120)
        q.mouse.down(**kw)
        q.wait_for_timeout(40)
        q.mouse.up(**kw)
        q.wait_for_timeout(250)

    def drag(x0, y0, x1, y1):
        q.mouse.move(x0, y0)
        q.wait_for_timeout(120)
        q.mouse.down()
        q.mouse.move(x1, y1, steps=8)
        q.wait_for_timeout(120)
        q.mouse.up()

    def mouse():
        shot(q, "30-flat")
        i = q.evaluate("__vr.pickable()[2]")
        click("node", i)
        expect(sel(q)["nodes"] == [nid(q, i)], "click did not select")
        settle(q)
        j = q.evaluate("__vr.pickable()[1]")
        q.keyboard.down("Control")
        click("node", j)
        q.keyboard.up("Control")
        expect(len(sel(q)["nodes"]) == 2, "Ctrl click")
        clear(q)
        j = q.evaluate("__vr.pickable()[1]")
        p0, xy = q.evaluate("i => at(i)", j), q.evaluate(to_px, ["node", j, None])
        drag(*xy, xy[0] - 140, xy[1] + 40)
        settle(q)
        d = q.evaluate("([i,p]) => [gap(at(i), p), __vr.S.doc.pins.size]", [j, p0])
        expect(d[0] > 0.1 and d[1] == 0, d)
        q.keyboard.press("Control+z")
        settle(q)
        expect(q.evaluate("([i,p]) => gap(at(i), p)", [j, p0]) < 0.001, "Control Z")
        y = q.evaluate("__vr.view.yaw")
        drag(60, 300, 180, 300)
        expect(abs(q.evaluate("__vr.view.yaw") - y) > 0.3, "no orbit")
        clear(q)
        s = q.evaluate("__vr.view.scale")
        q.mouse.move(60, 300)
        q.mouse.wheel(0, -300)
        q.wait_for_timeout(150)
        expect(q.evaluate("__vr.view.scale") > s, "no zoom")
        clear(q)
        return "click, Ctrl click, drag, Control Z, orbit, wheel"
    check("flat: the mouse does what it does in the 2D page", mouse)

    def lasso_and_menu():
        q.keyboard.down("Control")
        box = q.evaluate("() => { let a = [1e9,1e9], b = [-1e9,-1e9]; for (let i = 0; i < __vr.S.nodes.length; i++) { const v = __vr.world(i).project(__vr.camera), x = (v.x+1)/2*innerWidth, y = (1-v.y)/2*innerHeight; a = [Math.min(a[0],x),Math.min(a[1],y)]; b = [Math.max(b[0],x),Math.max(b[1],y)]; } return [...a, ...b]; }")
        x0, y0, x1, y1 = box[0] - 20, box[1] - 10, box[2] + 15, box[3] + 15
        q.mouse.move(x0, y0)
        q.wait_for_timeout(150)
        q.mouse.down()
        for x, y in ((x1, y0), (x1, y1), (x0, y1), (x0, y0 + 8)):
            q.mouse.move(x, y, steps=12)
        q.wait_for_timeout(100)
        shot(q, "31-flat-lasso")
        q.mouse.up()
        q.keyboard.up("Control")
        q.wait_for_timeout(200)
        expect(len(sel(q)["nodes"]) > nodes(q) * 0.9, (count(q), nodes(q)))
        clear(q)
        i = q.evaluate("__vr.pickable()[0]")
        click("node", i, button="right")
        expect(q.evaluate("__vr.S.mode.menu?.kind") == "node", "right click")
        shot(q, "32-flat-menu")
        q.keyboard.press("Escape")
        expect(not q.evaluate("__vr.ui.menuOpen()") and count(q) == 1, "Escape")
        q.keyboard.press("Escape")
        expect(count(q) == 0, "Escape clears")
        return "Ctrl drag, right click, Escape twice"
    check("flat: lasso and menu", lasso_and_menu)

    def keys():
        clear(q)
        k = q.evaluate("__vr.S.G.curves.findIndex((l, k) => __vr.linkAt(k))")
        click("link", k)
        expect(len(sel(q)["edges"]) >= 1, "link not selected")
        q.keyboard.press("/")
        q.keyboard.type("awsid")
        q.wait_for_function("__vr.model().data.search?.items.length && !__vr.model().data.search.busy && __vr.model().data.search.q === 'awsid'", timeout=15000)
        shot(q, "33-flat-search")
        q.keyboard.press("Enter")
        q.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        settle(q)
        q.keyboard.press("Control+k")
        q.wait_for_timeout(300)
        q.keyboard.type("fit")
        q.keyboard.press("Escape")
        q.keyboard.press("Escape")
        q.keyboard.press("Escape")
        q.keyboard.press("Control+a")
        expect(len(sel(q)["nodes"]) == nodes(q) and not q.errors, (count(q), q.errors[:3]))
        return "link, typed search and Enter, palette, Control A"
    check("flat: the keyboard", keys)
    q.context.close()

    def landing():
        t = page("?scene=none")
        shot(t, "35-flat-start")
        t.evaluate("([p,b]) => __vr.reveal(p,b)", ["landing", "scene/keycloak"])
        t.wait_for_timeout(200)
        t.mouse.move(*t.evaluate(to_px, ["button", "landing", "scene/keycloak"]))
        t.wait_for_timeout(150)
        t.mouse.down()
        t.wait_for_timeout(40)
        t.mouse.up()
        t.wait_for_function("__vr.S.nodes.length > 5", timeout=20000)
        settle(t)
        expect(not t.evaluate("__vr.panels.find(p => p.name === 'landing').visible") and not t.errors, t.errors[:3])
        t.context.close()
        return "a starter scene from the card"
    check("P-119 P-131 the landing card", landing)

    def touch():
        t = page(touch=True)
        i = t.evaluate("__vr.pickable()[2]")
        t.touchscreen.tap(*t.evaluate(to_px, ["node", i, None]))
        t.wait_for_timeout(400)
        expect(sel(t)["nodes"] == [nid(t, i)], "tap did not select")
        t.touchscreen.tap(*t.evaluate(to_px, ["button", "strip", "add"]))
        t.wait_for_timeout(400)
        expect(t.evaluate("__vr.S.mode.tool") == "add" and not t.errors, t.errors[:3])
        t.context.close()
        return "tap selects and presses"
    check("flat: touch", touch)


def emulator(b, url):
    files = quest.emulator_files()

    def serve(pg):
        pg.route("**/emulator/*", lambda r: r.fulfill(body=files[r.request.url.rsplit("/", 1)[1]], content_type="text/javascript"))
    pg = new_page(b, url + "?emulate=1&scene=homer&layout=force", xr=False, before=serve, size=(1600, 900))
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
        run(pg, "help.coach", do="stop")
        settle(pg)  # the graph moves over to where the card was
        pg.mouse.move(760, 330)
        shot(pg, "41-emulator")
        edge = [where("__vr.buttonAt('strip', a)", x) for x in ("point", "exit")]
        expect(all(0 < x < 1600 and 0 < y < 900 for x, y in edge), ("the tool strip is cut off", edge))
        return "Enter starts the session, the tool strip is in view"
    check("emulator: starts full screen from the keyboard", go)

    def play():
        hit = tried = 0
        miss = []
        for i in pg.evaluate("__vr.pickable().slice(0, 40).filter((_, k) => k % 5 === 0)"):
            if pg.evaluate("i => __vr.pickable().includes(i)", i):
                tried += 1
                click(where("__vr.world(a)", i))
                settle(pg)
                got = sel(pg)["nodes"]
                hit += got == [nid(pg, i)]
                if got != [nid(pg, i)]:
                    miss.append((nid(pg, i), got, pg.evaluate("__vr.hovers()"), pg.evaluate("a => __vr.world(a).toArray()", i)))
        expect(tried >= 4 and hit == tried, f"{hit} of {tried} clicks selected the node under the mouse: {miss}")
        clear(pg)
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
        settle(pg)
        d = pg.evaluate("([i,p]) => gap(at(i), p)", [i, p0])
        expect(d > 0.1, d)
        expect(abs(off[0] - xy[0] + 180) < 60 and abs(off[1] - xy[1] + 60) < 60, ("the node is not under the mouse", off, xy))
        click(where("__vr.buttonAt('top', a)", "undo"))
        settle(pg)
        expect(pg.evaluate("([i,p]) => gap(at(i), p)", [i, p0]) < 1e-3, "Undo in the strip")
        click(where("__vr.buttonAt('top', a)", "search"))
        pg.keyboard.type("awsid", delay=30)
        pg.wait_for_function("__vr.model().data.search?.q === 'awsid' && __vr.model().data.search.items.length", timeout=15000)
        shot(pg, "44-emulator-search")
        pg.keyboard.press("Enter")
        pg.wait_for_function("!__vr.finderOpen() && !__vr.S.busy", timeout=20000)
        settle(pg)
        return f"{hit} of {tried} clicks exact, drag, undo, typed search"
    check("emulator: the mouse selects, drags and presses", play)

    def sweep():
        run(pg, "scene.open", id="aws")
        clear(pg)
        total, bad = 0, []
        for j in range(nodes(pg)):  # every node the eye sees must take the pointer, whatever is between it and the hand
            xy = [round(v) for v in where("__vr.world(a)", j)]  # a mouse event has whole pixels, and half a pixel decides at the edge of a node
            if not (4 < xy[0] < 1596 and 4 < xy[1] < 896):
                continue
            pg.mouse.move(*xy)
            pg.wait_for_timeout(150)
            eye = pg.evaluate("""async xy => { const T = await import('three'), d = __emulate.device, c = new T.PerspectiveCamera(d.fovy * 180 / Math.PI, innerWidth / innerHeight, .1, 60); c.position.copy(d.position); c.quaternion.copy(d.quaternion); c.updateMatrixWorld();
              const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(xy[0] / innerWidth * 2 - 1, 1 - xy[1] / innerHeight * 2), c); return __vr.target(r.ray).key; }""", xy)
            got = pg.evaluate("__vr.hovers().filter(h => h.key !== 'empty').map(h => h.key)")
            if eye == "node/" + nid(pg, j):
                total += 1
                if eye not in got:
                    bad.append((j, xy, got))
        expect(total > 90 and not bad, (total, bad[:6], len(bad)))
        return f"{total} nodes in sight, each takes the pointer"
    check("emulator: what the eye sees is what a press hits", sweep)

    def both_hands():
        out = []
        for x0, x1, y in ((600, 330, 250), (1000, 1300, 540)):
            clear(pg)
            settle(pg)
            pg.mouse.move(x0, y)
            pg.wait_for_timeout(300)
            s0, y0 = pg.evaluate("[__vr.view.scale, __vr.view.yaw]")
            pg.keyboard.down("Space")
            pg.wait_for_timeout(200)
            pg.mouse.move(x1, y, steps=12)
            pg.wait_for_timeout(250)
            s1, y1 = pg.evaluate("[__vr.view.scale, __vr.view.yaw]")
            pg.keyboard.up("Space")
            pg.wait_for_timeout(200)
            expect(s1 > s0 * 1.15 and abs(y1 - y0) < 0.02, (x0, s0, s1, y0, y1))
            out.append(round(s1 / s0, 2))
        clear(pg)
        settle(pg)
        return f"outward enlarges {out} times, no turn"
    check("emulator: Space and outward enlarges from either side", both_hands)

    def twice():
        run(pg, "scene.open", id="homer")
        clear(pg)
        i = pg.evaluate("__vr.pickable().find(i => __vr.S.G.badge[i] > 0 && __vr.S.G.badge[i] < 30)")
        expect(i is not None, "no node to expand")
        n, who = nodes(pg), nid(pg, i)
        pg.mouse.move(*where("__vr.world(a)", i))
        pg.wait_for_timeout(350)
        pg.mouse.dblclick(*where("__vr.world(a)", i), delay=50)
        pg.wait_for_function("n => __vr.S.nodes.length > n", arg=n, timeout=20000)
        settle(pg)
        expect(who in sel(pg)["nodes"], "wrong node")
        shot(pg, "47-emulator-expanded")
        m = nodes(pg)
        pg.keyboard.press("z")
        settle(pg)
        expect(nodes(pg) == n, "Z did not undo")
        return f"{n} to {m} nodes, Z takes it back"
    check("emulator: a double click expands the node", twice)

    def buttons():
        clear(pg)
        i = pg.evaluate("__vr.pickable()[0]")
        pg.mouse.move(*where("__vr.world(a)", i))
        pg.wait_for_timeout(350)
        pg.keyboard.press("1", delay=80)
        pg.wait_for_timeout(400)
        shot(pg, "48-emulator-menu")
        expect(pg.evaluate("__vr.S.mode.menu?.kind") == "node", "A did not open the menu")
        pg.keyboard.press("2", delay=80)
        pg.wait_for_timeout(300)
        expect(not pg.evaluate("__vr.ui.menuOpen()"), "B did not close it")
        return "1 opens the menu, 2 closes it"
    check("emulator: the face buttons", buttons)

    def modes():
        pg.keyboard.press("f")
        pg.wait_for_timeout(700)
        shot(pg, "45-emulator-hands")
        clear(pg)
        i = pg.evaluate("__vr.pickable()[2]")
        click(where("__vr.world(a)", i))
        expect(sel(pg)["nodes"] == [nid(pg, i)], "pinch missed")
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
    def starts():
        state = {"down": True}
        q = new_page(b, url + "?scene=aws", before=lambda p: p.route("**/api/status", lambda r: r.abort() if state["down"] else r.continue_()))
        q.wait_for_function("document.querySelector('#status').textContent.includes('Neo4j')", timeout=20000)
        shot(q, "50-outage")
        state["down"] = False
        ready(q)
        expect(nodes(q) == 164 and "Neo4j" not in q.evaluate("document.querySelector('#status').textContent"), nodes(q))
        q.context.close()
        return "says Neo4j, then recovers by itself"
    check("Neo4j down at start", starts)

    def pings():
        got = []
        q = new_page(b, url + "?quest=1&scene=homer", before=lambda p: p.route("**/quest/ping", lambda r: (got.append(json.loads(r.request.post_data)), r.fulfill(json={}))))
        ready(q)
        q.wait_for_timeout(3300)
        q.context.close()
        last = got[-1]
        expect(last["ready"] is True and last["visible"] is True and last["presenting"] is False and last["error"] is None and last["nodes"] == 50 and {"xr", "stats"} <= set(last), last)
        return f"{len(got)} pings, the last one ready with {last['nodes']} nodes"
    check("?quest=1 tells tools/quest.py that it is on screen", pings)

    def newer():
        now, loads = {"version": "one"}, []
        q = new_page(b, url + "?quest=1&scene=homer", before=lambda p: (p.route("**/quest/ping", lambda r: r.fulfill(json=dict(now))), p.on("load", lambda _: loads.append(1))))
        ready(q)
        enter(q)
        q.wait_for_timeout(3300)
        now["version"] = "two"
        q.wait_for_timeout(6500)
        expect(len(loads) == 1 and q.evaluate("__vr.presenting"), "the page loaded again while it was worn")
        q.evaluate("() => { __vr.run({ cmd: 'exit' }); }")
        q.wait_for_function("window.__vr && !__vr.presenting")
        for _ in range(60):
            if len(loads) > 1:
                break
            q.wait_for_timeout(200)
        ready(q)
        q.wait_for_timeout(6500)
        expect(len(loads) == 2 and nodes(q) == 50, (len(loads), nodes(q)))
        q.context.close()
        return "loads the new files after VR, once, with the graph kept"
    check("a page that stays open takes a new version", newer)

    def careful():
        now, loads = {"version": "one"}, []
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        def tab(scene):
            q = ctx.new_page()
            wait = q.wait_for_function
            q.wait_for_function = lambda js, **kw: wait(js, polling=60, **kw)
            q.route("**/quest/ping", lambda r: r.fulfill(json=dict(now)))
            q.on("load", lambda _: loads.append(scene))
            q.goto(url + "?quest=1&scene=" + scene)
            ready(q)
            return q
        a, c = tab("homer"), tab("okta")
        a.evaluate("() => { __vr.store.addExport({ name: 'x.json', data: new Blob(['{}']), type: 'application/json' }); __vr.app.touch(); }")
        na, nc = nodes(a), nodes(c)
        expect(na != nc and a.evaluate("__vr.store.queue().length") == 1, (na, nc))
        now["version"] = "two"
        for _ in range(90):
            if loads.count("okta") > 1:
                break
            c.wait_for_timeout(200)
        a.wait_for_timeout(4000)
        expect(loads.count("okta") == 2 and loads.count("homer") == 1, ("a waiting file is lost", loads))
        ready(c)
        expect(nodes(c) == nc, (nodes(c), nc))
        a.bring_to_front()
        a.click("#keep button")
        a.wait_for_function("window.__vr && __vr.said === 'The new version is here, with your graph'", timeout=30000)
        ready(a)
        expect(nodes(a) == na, ("the graph of the other tab", nodes(a), na))
        ctx.close()
        return f"{na} and {nc} nodes stay in their own tabs, and a waiting file is kept until asked"
    check("a new version loses nothing", careful)

    def explore():
        q = new_page(b, url + "?scene=homer")
        ready(q)
        q.click("#explore")
        q.wait_for_function("document.querySelector('#start').hidden", timeout=5000)
        q.context.close()
        return "the start card goes away"
    check("Explore on this screen", explore)

    def alone():
        q = new_page(b, url + "?emulate=1&scene=aws", xr=False)
        q.wait_for_function("window.__vr && __vr.ready", timeout=60000)
        expect("--emulate" in q.locator("#why").inner_text() and nodes(q) == 164, "no explanation")
        q.context.close()
        return "the page says how to start it, and still shows the graph"
    check("the emulator address on an ordinary server", alone)

    def retry():
        q = new_page(b, url + "?scene=homer")
        ready(q)
        q.evaluate("() => { const f = XRSession.prototype.requestReferenceSpace; XRSession.prototype.requestReferenceSpace = function () { XRSession.prototype.requestReferenceSpace = f; return Promise.reject(new Error('no floor')); }; }")
        first = q.evaluate("enterVR()")
        q.wait_for_timeout(400)
        second = q.evaluate("enterVR()")
        q.context.close()
        expect(first is False and second is True, (first, second))
        return "the second try works"
    check("a session that three.js could not take is closed again", retry)


    def offline():
        q = new_page(b, url + "?scene=homer&layout=force")
        ready(q)
        enter(q)
        q.route("**/api/**", lambda r: r.abort())
        clear(q)
        i = q.evaluate("__vr.S.G.badge.findIndex(b => b > 0)")
        n = nodes(q)
        run(q, "expand.default", id=nid(q, i))
        said = q.evaluate("__vr.said")
        i = free_node(q)
        tap_node(q, i)
        ok = sel(q)["nodes"] == [nid(q, i)] and nodes(q) == n
        q.context.close()
        expect(ok and "Mac" in said, said)
        return f"\"{said}\", and selecting still works"
    check("P-116 the server goes away in VR", offline)


def parity(b, url):
    def run():
        q = new_page(b, url + "?scene=aws", xr=False)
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


GROUPS = (headset, look, graph, expand, keep, hands, flat, emulator, outage, parity)

if __name__ == "__main__":
    START = "near"
    sys.exit(main())
