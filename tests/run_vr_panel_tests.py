"""Headless tests for the panel system of the VR explorer (static/vr/ui.js, static/vr/panels/) on its harness page,
static/vr-panels.html. Made-up data, so neither Neo4j nor server.py is needed: a small static server is started here.

    .venv/bin/python tests/run_vr_panel_tests.py            every check
    .venv/bin/python tests/run_vr_panel_tests.py menu       only the checks whose name contains "menu"

This proves logic and picture. Legibility and comfort need the headset. Captures: tests/screenshots/vr-panel-*.png.
"""
import functools
import http.server
import sys
import threading
import time
import traceback
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "tests" / "screenshots"
# Speaks to the panels as main.js does: intents of input.js, aimed at a control.
HELP = """
window.ui = __panel.ui; window.S = __panel.sample; window.P = n => ui.panel(n);
window.HEAD = [0, 1.6, 0];
window.aim = (name, id, from = HEAD) => { const w = ui.buttonWorld(name, id); if (!w) throw new Error('not shown: ' + name + '/' + id); const d = w.map((v, i) => v - from[i]), n = Math.hypot(...d); return { o: from, d: d.map(v => v / n) }; };
window.hitOf = ray => { const h = ui.hit(ray); return h ? { ...ui.target(h), dist: h.dist, point: [...h.point] } : null; };
window.tap = (name, id, more = {}) => { ui.update(0.05); const hit = hitOf(aim(name, id)); return ui.handle({ type: 'tap', hit, src: 0, kind: 'controller', count: 1, via: 'ray', ...more }); };
window.paint = (n = 12) => { for (let i = 0; i < n; i++) ui.update(0.05); };
window.cmds = () => S.log.filter(e => e.cmd).map(e => e.cmd);
window.type = text => { for (const ch of text) tap('keyboard', ch === ' ' ? 'space' : 'k' + ch); };
0; // Playwright calls what a string gives when that is a function
"""
RESULTS = []


def expect(cond, msg):
    if not cond:
        raise AssertionError(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "static")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}/vr-panels.html?"
    with sync_playwright() as p:
        gpu = ["--use-angle=metal", "--enable-gpu"] if sys.platform == "darwin" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        b = p.chromium.launch(args=gpu)

        def page(query):
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.errors = []
            pg.on("pageerror", lambda e: pg.errors.append(str(e)))
            pg.on("console", lambda m: pg.errors.append(m.text) if m.type == "error" else None)
            pg.goto(base + query)
            pg.wait_for_function("window.__panel?.ready", polling=100)
            pg.wait_for_timeout(500)
            pg.evaluate(HELP)
            return pg

        for name, fn in [(k[5:], v) for k, v in globals().items() if k.startswith("test_")]:
            if len(sys.argv) > 1 and not any(a in name for a in sys.argv[1:]):
                continue
            t0, pages = time.time(), []

            def one(query):
                pages.append(page(query))
                return pages[-1]

            try:
                detail = fn(one)
                for pg in pages:
                    expect(not pg.errors, f"page errors: {pg.errors[:3]}")
                RESULTS.append(True)
                print(f"PASS {name}: {detail or 'ok'} ({time.time() - t0:.1f}s)", flush=True)
            except Exception as e:  # noqa: BLE001
                RESULTS.append(False)
                print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
                traceback.print_exc(limit=2)
            for pg in pages:
                pg.close()
        b.close()
    srv.shutdown()
    print(f"\n{sum(RESULTS)}/{len(RESULTS)} passed")
    return 0 if RESULTS and all(RESULTS) else 1


def shot(pg, name):
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(SHOTS / f"vr-panel-{name}.png"))


def press(pg, panel, control):
    x, y = pg.evaluate("([p, c]) => __panel.screen(p, c)", [panel, control])
    pg.mouse.move(x, y)
    pg.wait_for_timeout(60)
    pg.mouse.down()
    pg.wait_for_timeout(40)
    pg.mouse.up()
    pg.wait_for_timeout(120)


# ---------- the curve ----------------------------------------------------------------------
def test_every_control_is_hit_where_it_is_drawn(page):
    n = 0
    for q in ("frame=1&panel=_example", "frame=1&panel=_example&low=1&mirror=1", "frame=1&panel=_example&stage=screen", "frame=1&panel=_example&stage=eyes", "panel=_gallery"):
        r = page(q).evaluate("""() => { paint(30); const bad = []; let n = 0; for (const p of ui.panels) { if (!p.visible) continue; for (const z of [...p.list.zones, ...(p.window?.used ? p.window.list.zones : [])]) {
          if (z.move || !p.boxOf(z)) continue; for (const from of [HEAD, [0.25, 1.25, -0.2], [-0.25, 1.3, -0.25]]) { const h = ui.hit(aim(p.name, z.id, from)); n++; if (h?.panel !== p || !h.zone) { bad.push([p.name, z.id, h?.panel.name, h?.zone?.id]); continue; } const b = p.boxOf(z), dx = Math.abs(h.x - b[0] - b[2] / 2), dy = Math.abs(h.y - b[1] - b[3] / 2); if (dx > 2 || dy > 2) bad.push([p.name, z.id, dx, dy]); } } } return { n, bad }; }""")
        expect(not r["bad"], f"{q}: {r['bad'][:5]}")
        n += r["n"]
    return f"{n} rays"


def test_no_two_panels_of_the_workspace_overlap(page):
    for q in ("", "&low=1", "&mirror=1", "&low=1&mirror=1"):
        pg = page("frame=1&panel=_example" + q)
        r = pg.evaluate("""() => { ui.register({ name: 'selection', slot: 'left', size: [28, 40], title: 'Selection', layout(l) { l.text('x'); } }); ui.register({ name: 'minimap', slot: 'minimap', size: [10, 6.6], layout(l) { l.text('m'); } }); ui.toast({ text: 'Removed 12 filtered nodes', action: { label: 'Undo', run: { cmd: 'undo' } } }); paint(30);
          const deg = 180 / Math.PI, box = p => { const a = [], e = []; for (let i = 0; i <= 8; i++) for (const j of [0, 0.25, 0.5, 0.75, 1]) { const v = p.at(p.pw * i / 8, p.ph * j).applyMatrix4(p.mesh.matrix); a.push(Math.atan2(v.x, -v.z) * deg); e.push(Math.asin(v.y / v.length()) * deg); } return [Math.min(...a), Math.max(...a), Math.min(...e), Math.max(...e)]; };
          const all = ui.panels.filter(p => p.visible).map(p => [p.name, box(p)]), bad = []; for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) { const [n, a] = all[i], [m, b] = all[k], x = Math.min(a[1], b[1]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[2], b[2]); if (x > 0.3 && y > 0.3) bad.push([n, m, x.toFixed(1), y.toFixed(1)]); } return { bad, all: all.map(([n, b]) => n + ' ' + b.map(v => v.toFixed(0)).join(',')), free: ui.free(), draws: ui.stats().draws }; }""")
        shot(pg, "workspace" + q.replace("&", "-").replace("=1", ""))
        expect(not r["bad"], f"{q or 'high'}: {r['bad']}\n{r['all']}")
        expect(r["free"]["left"] < -15 and r["free"]["right"] > 12, r["free"])
    return f"4 layouts, {r['draws']} draw calls for one eye"


# ---------- presses --------------------------------------------------------------------------
def test_mouse_through_input_js(page):
    pg = page("panel=_example&low=1")
    press(pg, "_example", "show/AWSEC2Instance")
    expect(pg.evaluate("S.history.doc.filters.cats.has('AWSEC2Instance')"), "the switch did not send its command")
    press(pg, "_example", "cat/AWSEC2KeyPair")
    expect(pg.evaluate("P('_example').state.open.has('AWSEC2KeyPair')"), "the row did not open")
    press(pg, "_example", "tab/edges")
    expect(pg.evaluate("P('_example').state.tab") == "edges", "the tab did not change")
    shot(pg, "example")


def test_drag_on_rows_scrolls_and_presses_nothing(page):
    pg = page("panel=_example")
    x, y = pg.evaluate("__panel.screen('_example', 'cat/AWSEC2SecurityGroup')")
    n = pg.evaluate("S.log.length")
    pg.mouse.move(x, y)
    pg.wait_for_timeout(50)
    pg.mouse.down()
    pg.mouse.move(x, y - 160, steps=12)
    pg.wait_for_timeout(80)
    pg.mouse.up()
    pg.wait_for_timeout(80)
    r = pg.evaluate("({ y: P('_example').window.scroll, n: S.log.length, open: P('_example').state.open.size })")
    expect(r["y"] > 60 and r["n"] == n and r["open"] == 0, r)
    return f"{r['y']:.0f} px"


def test_a_disabled_control_says_why(page):
    pg = page("panel=_example")
    r = pg.evaluate("(() => { const n = S.log.length, r = tap('_example', 'save'); return { r, n: S.log.length - n, tip: ui.group.getObjectByName('ui-tip')?.visible }; })()")
    expect(r["r"]["did"] == "refused" and "Mac" in r["r"]["refused"] and r["n"] == 0 and r["tip"], r)
    shot(pg, "refused")


def test_resting_on_a_button_shows_its_tooltip(page):
    pg = page("frame=1")
    r = pg.evaluate("(() => { paint(); const i = { hit: hitOf(aim('toolbar', 'filters')), src: 0, kind: 'controller' }, tip = () => !!ui.group.getObjectByName('ui-tip')?.visible; const a = tip(); ui.handle({ ...i, type: 'hover' }); const b = tip(); ui.handle({ ...i, type: 'dwell' }); return [a, b, tip()]; })()")
    pg.wait_for_timeout(200)
    shot(pg, "tooltip")
    r.append(pg.evaluate("(() => { ui.handle({ type: 'hover', hit: hitOf((ui.unfold('zoom', 5000), aim('zoom', 'fit'))), src: 0, kind: 'controller' }); return !!ui.group.getObjectByName('ui-tip')?.visible; })()"))
    expect(r == [False, False, True, False], r)


def test_hold_repeats_and_the_tap_after_it_does_not_count(page):
    pg = page("frame=1")
    r = pg.evaluate("(() => { const hit = hitOf((ui.unfold('zoom', 5000), aim('zoom', 'zoom-in'))), i = { hit, src: 0, kind: 'controller' }; for (let n = 1; n <= 3; n++) ui.handle({ ...i, type: 'repeat', n }); ui.handle({ ...i, type: 'tap', count: 1, repeated: 3 }); const a = cmds().filter(c => c === 'zoom').length; ui.handle({ ...i, type: 'repeat', n: 1, hit: hitOf((ui.unfold('zoom', 5000), aim('zoom', 'fit'))) }); return [a, cmds().filter(c => c === 'fit').length]; })()")
    expect(r == [3, 0], r)


def test_range_handle_gives_one_command(page):
    pg = page("panel=_example")
    pg.evaluate("P('_example').state.open.add('AWSEC2Instance'); ui.refresh(); paint(); ui.reveal('_example', 'range/AWSEC2Instance/cpus/lo'); paint()")
    pg.wait_for_timeout(200)
    x, y = pg.evaluate("__panel.screen('_example', 'range/AWSEC2Instance/cpus/lo')")
    pg.mouse.move(x, y)
    pg.wait_for_timeout(60)
    pg.mouse.down()
    pg.mouse.move(x + 120, y, steps=10)
    pg.wait_for_timeout(80)
    mid = pg.evaluate("cmds().filter(c => c === 'filter.range').length")
    shot(pg, "range")
    pg.mouse.up()
    pg.wait_for_timeout(150)
    r = pg.evaluate("({ n: cmds().filter(c => c === 'filter.range').length, r: S.history.doc.filters.nums.get('AWSEC2Instance')?.get('cpus') })")
    expect(mid == 0 and r["n"] == 1 and r["r"]["min"] > 1 and r["r"]["max"] is None, (mid, r))
    pg.evaluate("ui.handle({ type: 'stick', verb: 'columns', phase: 'start', x: 1, y: 0, hit: hitOf(aim('_example', 'range/AWSEC2Instance/cpus/lo')), src: 0, kind: 'controller' })")
    pg.wait_for_timeout(100)
    now = pg.evaluate("S.history.doc.filters.nums.get('AWSEC2Instance').get('cpus').min")
    expect(abs(now - r["r"]["min"] - 31 / 16) < 0.01, f"one bin is {31 / 16}, it moved {now - r['r']['min']}")
    return f"min {r['r']['min']:.2f}, then one bin more"


# ---------- text ---------------------------------------------------------------------------------
def test_typing_on_the_drawn_keys(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("""() => { paint(); tap('_example', 'q'); paint(); const shown = ui.panels.filter(p => p.visible).map(p => p.name); type('ec2'); const a = ui.field('_example', 'q'); tap('keyboard', 'shift'); paint(); type('k'); type('e'); const b = ui.field('_example', 'q'); tap('keyboard', 'left'); tap('keyboard', 'back'); const c = ui.field('_example', 'q'); tap('_example', 'q/clear'); const d = ui.field('_example', 'q'); type('role'); paint(); return { shown, a, b, c, d, rows: P('_example').window.list.zones.filter(z => z.id.startsWith('cat/')).map(z => z.id), typing: ui.typing() }; }""")
    expect([r["a"], r["b"], r["c"], r["d"]] == ["ec2", "ec2Ke", "ec2e", ""], r)
    expect(r["rows"] == ["cat/AWSRole"] and r["typing"]["field"] == "_example/q", r)
    expect("keyboard" in r["shown"] and "echo" in r["shown"] and not {"strip", "status", "zoom", "legend"} & set(r["shown"]), f"the bottom row makes room: {r['shown']}")
    shot(pg, "typing")
    r = pg.evaluate("[tap('keyboard', 'close').did, ui.typing(), P('strip').visible, ui.field('_example', 'q')]")
    expect(r == ["pressed", None, True, "role"], r)


def test_number_field_and_caret(page):
    pg = page("panel=_gallery")
    r = pg.evaluate("""() => { const p = P('_gallery'); p.state.tab = 'input'; ui.refresh(); paint(); ui.reveal('_gallery', 'limit'); paint(); tap('_gallery', 'limit'); paint(); const rows = P('keyboard').list.zones.length; tap('keyboard', 'clear'); type('137'); const before = p.state.n; tap('keyboard', 'enter'); const n = p.state.n;
      tap('_gallery', 'limit'); tap('keyboard', 'clear'); type('9999'); tap('keyboard', 'close'); const top = p.state.n; ui.reveal('_gallery', 'query'); paint(); const z = p.zone('query'), r = z.do({ x: 0, y: 0.25, count: 1 }); ui.focus('_gallery', 'query'); const hit = hitOf(aim('_gallery', 'query')); ui.handle({ type: 'tap', hit: { ...hit, point: P('_gallery').at(p.boxOf(z)[0] + 30, p.boxOf(z)[1] + 100).applyMatrix4(p.mesh.matrix).applyMatrix4(ui.group.matrixWorld).toArray() }, src: 0, kind: 'controller', count: 1 }); ui.key({ t: 'token', text: 'OPTIONAL' }); return { rows, before, n, top, text: ui.field('_gallery', 'query') }; }""")
    expect(r["before"] == 50 and r["n"] == 137 and r["top"] == 500, r)
    expect("\nOPTIONAL WHERE" in r["text"], f"the caret goes where the press was: {r['text']!r}")
    shot(pg, "editor")


def test_change_waits_and_enter_does_not(page):
    pg = page("panel=_gallery")
    r = pg.evaluate("""async () => { const p = P('_gallery'); p.state.tab = 'input'; ui.refresh(); paint(); ui.focus('_gallery', 'q'); p.state.last = '-'; __panel.gl.setAnimationLoop(null); ui.key({ t: 'char', ch: 'a' }); ui.key({ t: 'char', ch: 'b' }); const a = p.state.last; ui.update(0.1); const b = p.state.last; ui.update(0.1); const c = p.state.last; ui.key({ t: 'char', ch: 'c' }); ui.key({ t: 'enter' }); return [a, b, c, p.state.last]; }""")
    expect(r == ["-", "-", "ab", "abc"], r)


# ---------- menus --------------------------------------------------------------------------------
def test_menu_opens_beside_its_target_and_only_closes_on_a_press_outside(page):
    pg = page("frame=1")
    for at in ([-1.2, 1.7, -0.6], [0.1, 1.6, -1.4], [1.1, 1.0, -0.8], [0, 2.4, -1]):
        r = pg.evaluate("at => { S.openMenu('node', { at }); paint(); const p = P('menu'), w = p.where, h = p.ph / 36; return [w.az - p.pw / 72, w.az + p.pw / 72, w.el - h / 2, w.el + h / 2]; }", at)
        expect(r[0] >= -38.1 and r[1] <= 38.1 and r[2] >= -25.6 and r[3] <= 18.6, f"{at}: {r}")
    r = pg.evaluate("(() => { ui.unfold('zoom', 5000); const n = S.log.length; const a = tap('zoom', 'fit'); return [a.did, S.log.length - n, ui.menuOpen()]; })()")
    expect(r == ["closed", 0, None], r)


def test_menu_submenu_loads_keeps_and_runs(page):
    pg = page("frame=1")
    r = pg.evaluate("""async () => { S.openMenu('node', { at: [0, 1.6, -1.4] }); paint(); let load = null; const was = S.sub; tap('menu', 'expand'); paint(); const wait = P('menu1').list.body.zones.map(z => [z.id, !!z.off]); await new Promise(r => setTimeout(r, 200)); paint(); const rows = P('menu1').list.body.zones.map(z => z.id), path = ui.menuOpen().path; ui.closeMenu(); const late = ui.setSub(['expand'], [{ id: 'x', type: 'item', label: 'x' }]);
      S.openMenu('node', { at: [0, 1.6, -1.4] }); paint(); tap('menu', 'select'); paint(); const before = S.sel.nodes.size; tap('menu1', 'all'); await new Promise(r => setTimeout(r, 50)); return { wait, rows, path, late, kept: ui.menuOpen()?.path, grew: S.sel.nodes.size > before }; }""")
    expect(r["wait"] == [["wait", True]] and r["rows"][0] == "all" and r["path"] == ["expand"] and r["late"] is False, r)
    expect(r["kept"] == ["select"] and r["grew"], f"a keep row leaves the menu open: {r}")
    shot(pg, "submenu")
    r = pg.evaluate("(() => { const n = S.history.doc.nodes.size, i = { type: 'menu-run', hit: hitOf(aim('menu', 'remove')), src: 0, kind: 'hand' }; const a = ui.handle(i); const same = S.history.doc.nodes.size === n && !!ui.menuOpen(); ui.handle({ ...i, hit: hitOf(aim('menu', 'pin')) }); return [a.did, same, ui.menuOpen(), S.history.doc.pins.size > 0]; })()")
    expect(r == ["nothing", True, None, True], f"what removes never runs from a release: {r}")


def test_list_box_opens_a_filtered_menu(page):
    pg = page("panel=_gallery")
    r = pg.evaluate("""() => { const p = P('_gallery'); p.state.tab = 'input'; ui.refresh(); paint(); ui.reveal('_gallery', 'select'); paint(); tap('_gallery', 'select'); paint(); tap('menu', 'filter'); paint(); type('17'); paint(); const rows = P('menu').list.body.zones.map(z => z.id); return { rows }; }""")
    shot(pg, "listbox")
    r["pick"] = pg.evaluate("(tap('menu', 'property_17'), paint(), [P('_gallery').state.pick, ui.menuOpen(), ui.typing()])")
    expect(r["rows"] == ["property_17"] and r["pick"] == ["property_17", None, None], r)


# ---------- dialogs and toasts ---------------------------------------------------------------------
def test_dialogs_answer_ask_first_and_deafen_the_rest(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("""async () => { ui.register({ name: 'limit', slot: 'dialog', title: 'Limit', size: [30, 'auto'], state: a => ({ n: a.n }), layout(l) { l.stepper('n', { label: 'Limit', value: l.state.n, max: 9, pick: v => { l.state.n = v; l.state.dirty = true; } }); l.footer(3.2, () => l.buttons([{ id: 'ok', label: 'OK', do: () => ({ answer: { n: l.state.n } }) }])); } });
      const a = ui.ask('limit', { n: 4 }); paint(); tap('limit', 'n/+'); paint(); const side = ui.hit(aim('zoom', 'zoom-in')); const deaf = [side.panel.name, side.zone, P('_example').visible]; tap('limit', 'ok'); const one = await a; const b = ui.ask('limit', { n: 1 }); paint(); const fresh = P('limit').state.n; tap('limit', 'close'); const two = await b;
      const c = ui.ask('limit', { n: 1 }); paint(); tap('limit', 'n/+'); tap('limit', 'close'); await 0; paint(); const asked = ui.dialog(); tap('confirm', 'cancel'); await new Promise(r => setTimeout(r, 20)); const still = ui.dialog(); paint(); ui.closeOne(); await 0; paint(); tap('confirm', 'ok'); return { deaf, one, fresh, two, asked, still, three: await c, end: ui.dialog() }; }""")
    expect(r["deaf"] == ["zoom", None, False] and r["one"] == {"n": 5} and r["fresh"] == 1 and r["two"] is None, r)
    expect(r["asked"] == "confirm" and r["still"] == "limit" and r["three"] is None and r["end"] is None, r)


def test_the_bars_work_beside_a_dialog_that_only_offers_something(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("""async () => { const out = {}, hear = n => { const h = ui.hit(aim(...n)); return h?.zone?.id ?? null; }; const open = async n => { ui.ask(n, {}); await 0; paint(); };
      ui.register({ name: 'powers', slot: 'dialog', beside: true, title: 'Offers', size: [30, 10], layout() {} });
      await open('powers'); out.zoom = hear(['zoom', 'zoom-in']); tap('zoom', 'zoom-in'); paint(); out.stays = ui.dialog(); out.shot = hear(['top', 'shot']);
      tap('strip', 'powers'); await 0; paint(); out.toggles = ui.dialog(); await open('powers'); tap('toolbar', 'layout'); await 0; paint(); out.goes = ui.dialog();
      ui.register({ name: 'asks', slot: 'dialog', title: 'Asks', size: [30, 10], layout() {} }); await open('asks'); out.asks = hear(['zoom', 'zoom-in']); return out; }""")
    expect(r == {"zoom": "zoom-in", "stays": "powers", "shot": "shot", "toggles": None, "goes": None, "asks": None}, r)


def test_toast_with_undo(page):
    pg = page("frame=1")
    r = pg.evaluate("""async () => { await S.run({ cmd: 'remove' }); const n = S.history.doc.nodes.size; ui.toast({ text: 'Removed 1 node', action: { label: 'Undo', run: { cmd: 'undo' } } }); paint(); tap('toast', 'action'); await new Promise(r => setTimeout(r, 50)); ui.refresh(); const back = S.history.doc.nodes.size - n, gone = !P('toast').visible; ui.toast('Copied', 200); const on = P('toast').visible; paint(6); return { back, gone, on, off: !P('toast').visible }; }""")
    expect(r == {"back": 1, "gone": True, "on": True, "off": True}, r)


def test_close_goes_one_step_at_a_time(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("(() => { ui.focus('_example', 'q'); S.openMenu('main', { at: [0, 1.6, -1] }); const out = []; for (let i = 0; i < 4; i++) out.push(ui.closeOne()); return out; })()")
    expect(r == ["menu", "typing", None, None], r)
    expect(pg.evaluate("ui.closeOne(P('_example')) && !ui.isOpen('_example') && cmds().pop() === 'panel'"), "B on a tool panel closes it")


# ---------- moving, poking, tabs by stick --------------------------------------------------------------
def test_grip_moves_a_panel_and_it_faces_the_wearer(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("""() => { paint(); const from = aim('_example', 'title', [0.2, 1.3, -0.2]), hit = hitOf(from), i = { type: 'drag', verb: 'panel', id: 1, src: 0, kind: 'controller', via: 'ray', hit, from, reach: [0, 0, 0] }; ui.handle({ ...i, phase: 'start', ray: from }); const w0 = { ...P('_example').where }; const yaw = (d, a) => [d[0] * Math.cos(a) + d[2] * Math.sin(a), d[1], -d[0] * Math.sin(a) + d[2] * Math.cos(a)]; ui.handle({ ...i, phase: 'move', ray: { o: from.o, d: yaw(from.d, 0.6) } }); ui.handle({ ...i, phase: 'end', ray: { o: from.o, d: yaw(from.d, 0.6) } }); paint();
      const p = P('_example'), w1 = { ...p.where }, n = [0, 0, 1], q = p.mesh.quaternion, v = p.mesh.position.clone().normalize().negate(), f = p.mesh.position.clone().set(0, 0, 1).applyQuaternion(q); const facing = f.dot(v); const still = hitOf(aim('_example', 'tab/edges'))?.control; ui.panelsBack(); return { w0, w1, facing, still, back: p.where }; }""")
    expect(abs(r["w1"]["az"] - r["w0"]["az"]) > 15 and r["facing"] > 0.999 and r["still"] == "tab/edges", r)
    expect(abs(r["back"]["az"] - r["w0"]["az"]) < 0.01, r)
    return f"{r['w0']['az']:.0f} to {r['w1']['az']:.0f} degrees"


def test_poke_types_and_a_ray_far_away_does_not(page):
    pg = page("frame=1&panel=_example&hands=1")
    r = pg.evaluate("""async () => { __panel.gl.setAnimationLoop(null); const { createInput } = await import('/vr/input.js'), input = createInput(); ui.focus('_example', 'q'); paint(20); const p = P('keyboard'), EMPTY = { on: 'empty', key: 'empty', id: null, ids: [], kind: null, panel: null, control: null, drag: 'none', off: false, dist: 0, point: [0, 0, 0] }; let t = performance.now();
      const spot = (id, depth) => { const b = p.boxOf(p.zone(id)); return p.at(b[0] + b[2] / 2, b[1] + b[3] / 2, -depth).applyMatrix4(p.mesh.matrix).applyMatrix4(ui.group.matrixWorld).toArray(); };
      const step = tip => { t += 14; const poke = ui.poke(0, tip); for (const i of input.update({ t, dt: 0.014, head: { p: HEAD, q: [0, 0, 0, 1] }, ctx: { typing: true, dialog: false, menu: false, tool: 'point', peel: false, selection: 0, path: false, busy: false, ready: true, blocked: 'graph' }, sources: [{ id: 0, hand: 'right', kind: 'hand', profile: 'generic-hand', tracked: true, ray: { o: tip, d: [0, 0, 1] }, grip: { p: tip, q: [0, 0, 0, 1] }, buttons: [], axes: [], joints: { pinch: tip, indexTip: tip, palm: [0, -1, 0] }, hit: EMPTY, near: null, poke }] })) ui.handle(i); };
      for (const k of ['kr', 'ko', 'kl', 'ke']) { for (let d = -0.04; d <= 0.012; d += 0.004) step(spot(k, d)); for (let d = 0.012; d >= -0.04; d -= 0.004) step(spot(k, d)); } const b = p.boxOf(p.zone('ka')), pitch = b[2] * p.m * 1000; ui.blur(); return { text: ui.field('_example', 'q'), pitch, dist: p.R, far: ui.poke(1, ui.buttonWorld('_example', 'tab/edges')) }; }""")
    expect(r["text"] == "role" and abs(r["pitch"] - 34) < 0.6 and r["dist"] == 0.45 and r["far"] is None, r)
    return f"keys {r['pitch']:.1f} mm apart"


def test_stick_pages_tabs_and_columns(page):
    pg = page("panel=_gallery")
    r = pg.evaluate("""() => { const p = P('_gallery'), go = (id, x) => { const i = { type: 'stick', verb: 'columns', x, y: 0, hit: hitOf(aim('_gallery', id)), src: 0, kind: 'controller' }; ui.handle({ ...i, phase: 'start' }); ui.handle({ ...i, phase: 'move', dt: 0.01 }); ui.handle({ ...i, phase: 'end', x: 0 }); paint(); }; go('tab/rows', 1); const a = p.state.tab; p.state.tab = 'table'; ui.refresh(); paint(); go('t/row/r1', 1); const from = p.state.t.from; p.scrollBy(900); paint(); const top = p.window.scroll; const i = { type: 'stick', verb: 'scroll', phase: 'move', x: 0, y: 1, dt: 0.1, hit: hitOf(aim('_gallery', 'tab/grid')), src: 0, kind: 'controller' }; ui.handle(i); return { a, from, by: p.window.scroll - top }; }""")
    expect(r["a"] == "input" and r["from"] > 0 and r["by"] > 20, r)


def test_long_list_scrolls_to_its_end(page):
    pg = page("panel=_gallery")
    r = pg.evaluate("(() => { const p = P('_gallery'); p.state.tab = 'table'; ui.refresh(); paint(); p.scrollBy(1e9); paint(); tap('_gallery', 'long/4999'); return [p.state.last, p.window.list.zones.length]; })()")
    expect(r[0] == "row 4999" and r[1] < 60, r)
    shot(pg, "long-list")


def test_pointing_and_an_equal_refresh_upload_nothing(page):
    pg = page("frame=1&panel=_example&low=1")
    r = pg.evaluate("""() => { paint(40); const n = ui.stats().uploads; for (const id of ['tab/nodes', 'show/AWSRole', 'cat/AWSAccount']) { const hit = hitOf(aim('_example', id)); ui.handle({ type: 'hover', hit, src: 0, kind: 'controller' }); ui.handle({ type: 'dwell', hit, src: 0, kind: 'controller' }); paint(); } S.run({ cmd: 'nothing' }); ui.refresh(S.model()); paint(10); const same = ui.stats().uploads - n; const t = performance.now(); for (let i = 0; i < 50; i++) ui.refresh(S.model()); const layout = (performance.now() - t) / 50; const ray = aim('_example', 'tab/edges'), into = {}; const u = performance.now(); for (let i = 0; i < 20000; i++) ui.hit(ray, into); return { same, layout, hit: (performance.now() - u) / 20000, stats: ui.stats() }; }""")
    expect(r["same"] == 0 and r["layout"] < 12 and r["hit"] < 0.05, r)
    return f"refresh {r['layout']:.2f} ms, hit test {r['hit'] * 1000:.1f} µs, {r['stats']['draws']} draw calls"


def test_light_theme_and_the_flat_stage(page):
    pg = page("frame=1&panel=_example&theme=light&stage=screen")
    pg.evaluate("S.openMenu('main', { at: [-0.5, 1.9, -1] }); paint()")
    shot(pg, "light-screen")
    expect(pg.evaluate("P('menu').list.C.card") == "#ffffff", "the menu is light too")


if __name__ == "__main__":
    sys.exit(main())
