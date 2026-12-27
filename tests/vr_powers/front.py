"""An open menu on a wrist stands in front of everything: with the graph wrapped round the head, with nodes between the eyes and the
wrist, not one pixel of it may change. The same picture is taken with the graph and without it, and the two are compared."""
import io
import os

import run_vr_desk_tests as D
from run_vr2_tests import check, expect
from vr_powers import wrist as W

js, run = D.js, D.run
# What may be seen is chosen by layers, so the app does not notice. keep: every mesh of the menus and gloves whose name matches.
SHOW = """() => { const parts = __vr.wear.parts(), was = new Map(); let scene = parts[0].parent; while (scene.parent) scene = scene.parent; window.only = re => { scene.traverse(o => { if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return; if (!was.has(o)) was.set(o, o.layers.mask); o.layers.mask = !re || (o.name && new RegExp(re).test(o.name) && parts.includes(o)) || /^sky|^place/.test(o.name || '') ? was.get(o) : 0; }); }; }"""
FOUND = """a => { const p = __vr.ui.panel(a), eye = dev.position, m = p.mesh.matrixWorld.elements, at = [m[12], m[13], m[14]], cam = __vr.view, G = __vr.S.G; let n = 0; const { x, y, z } = eye, d = [at[0] - x, at[1] - y, at[2] - z], far = Math.hypot(...d);
  G.nodes.forEach((_, i) => { if (G.hidden[i]) return; const q = nodeWorld(i), e = [q[0] - x, q[1] - y, q[2] - z], l = Math.hypot(...e), c = (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / l / far; if (l < far && l > 0.06 && c > Math.cos(0.3)) n++; }); return n; }"""


def picture(pg):
    from PIL import Image
    pg.wait_for_timeout(120)
    return Image.open(io.BytesIO(pg.screenshot())).convert("RGB")


def compare(pg, panel, ground, name):
    """How many pixels of the menu, and of the glove under it, are not the same with the graph as without it."""
    from PIL import ImageChops, ImageFilter
    def only(p):
        js(pg, "p => window.only(p)", p)
        return picture(pg)
    every = only(None)
    every.save(D.T.SHOTS / f"power-front-{name}.png")
    empty, plate, alone = only("^nothing$"), only(ground), only("glove|menu|ground|models|words|cuff|haze|wipe")
    js(pg, "window.only(null)")
    grey = lambda a, b: max_of(ImageChops.difference(a, b))
    inside = grey(plate, empty).point(lambda v: 255 if v > 1 else 0).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MinFilter(9))
    if os.environ.get('GX_FRONT'):
        for n, q in (('empty', empty), ('plate', plate), ('alone', alone), ('inside', inside)):
            q.save(D.T.SHOTS / f"power-front-{name}-{n}.png")
    size = inside.histogram()[255]
    off = ImageChops.multiply(grey(every, alone), inside)
    bad = sum(off.histogram()[9:])
    hand = only(ground.replace("ground", "glove"))
    js(pg, "window.only(null)")
    worn = grey(hand, empty).point(lambda v: 255 if v > 24 else 0).filter(ImageFilter.MinFilter(5))
    lost = sum(ImageChops.multiply(grey(every, alone), worn).histogram()[60:]) / max(1, worn.histogram()[255])
    return size, bad, lost  # the sleeve fades away, so a little of the graph is seen at its end


def max_of(im):
    from PIL import ImageChops
    r, g, b = im.split()
    return ImageChops.lighter(ImageChops.lighter(r, g), b)


def wrap_graph(pg, panel):
    """Moves the graph so that a node stands halfway between the eyes and the menu, and takes the one that brings the most others along."""
    best = (0, None)
    for k in range(36):
        at = js(pg, """([a, k]) => { const v = __vr.view, G = __vr.S.G, i = Math.floor((k + 0.5) / 36 * G.nodes.length), q = nodeWorld(i), m = __vr.ui.panel(a).mesh.matrixWorld.elements, e = dev.position, to = [e.x * 0.45 + m[12] * 0.55, e.y * 0.45 + m[13] * 0.55, e.z * 0.45 + m[14] * 0.55];
          v.to = null; const p = [v.pos.x + to[0] - q[0], v.pos.y + to[1] - q[1], v.pos.z + to[2] - q[2]]; v.pos.set(...p); return p; }""", [panel, k])
        pg.wait_for_timeout(60)
        best = max(best, (js(pg, FOUND, panel), at), key=lambda q: q[0])
    expect(best[1], "no node could be brought before the menu")
    js(pg, "p => { const v = __vr.view; v.to = null; v.pos.set(...p); }", best[1])
    pg.wait_for_timeout(500)
    return best[0]


def menus(b, url, hand):
    who = "hand" if hand else "controller"
    pg = W.start(b, url, hand)
    run(pg, "pref", key="reduceMotion", value=True)  # nothing sways: the two pictures differ only by the graph
    pg.wait_for_function("!!__vr.wear.glove")
    js(pg, SHOW)

    def one(room, panel, ground, opens):
        def go():
            W.down(pg)
            opens()
            js(pg, "(s => { const o = input(s); o.position.set(s === 'right' ? 0.35 : -0.35, 0.8, 0.1); pose(o, 0, -80, 0); })('" + ("right" if panel == "wrist" else "left") + "')")
            n = wrap_graph(pg, panel)
            size, bad, lost = compare(pg, panel, ground, f"{room}-{panel}-{who}")
            expect(n > 0, "no node stands before the menu, so this shows nothing")
            expect(size > 20000, f"only {size} pixels of a menu")
            expect(bad == 0, f"{bad} of {size} pixels of the menu are not its own, behind {n} nodes")
            expect(lost < 0.12, f"{lost:.0%} of the glove is hidden")
            return f"{n} nodes nearer than the menu, {size} pixels, none of them changed; {lost:.1%} of the glove, at its faded end"
        return go
    left, right = lambda: W.look(pg), lambda: W.look_right(pg)
    check(f"front: the menu of the left wrist inside the graph, {who}", one("graph", "wrist", "^ground-shape", left), pg)
    check(f"front: the menu of the right wrist inside the graph, {who}", one("graph", "kit", "^ground-work", right), pg)
    W.down(pg)
    run(pg, "model.open")
    pg.wait_for_function("__vr.S.room === 'model' && !__vr.S.busy", timeout=60000)
    D.settle(pg)
    check(f"front: the menu of the left wrist inside the data schema, {who}", one("schema", "wrist", "^ground-shape", left), pg)
    check(f"front: the menu of the right wrist inside the data schema, {who}", one("schema", "kit", "^ground-work", right), pg)
    pg.context.close()


def check_front_controller(b, url):
    menus(b, url, False)


def check_front_hand(b, url):
    menus(b, url, True)
