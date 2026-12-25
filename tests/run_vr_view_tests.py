"""view.js and sim.js alone, in a browser: the real scenes of the fixture database, a graph with every special case, and
2,000 nodes with 5,000 links. No headset and no page around them; main.js is not loaded.

    .venv/bin/python tests/run_vr_view_tests.py [part of a test name]

Needs what run_vr2_tests.py needs, but not IWER. Captures go to tests/screenshots/view-*.png (gitignored).
Triangles and draw calls are what three.js counted. Times are those of this computer, not of a Quest 2.
"""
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
sys.path.insert(0, str(ROOT / "tools"))
import quest  # noqa: E402

SHOTS = ROOT / "tests" / "screenshots"
RESULTS = []
PAGE = """<!doctype html><meta charset="utf-8"><style>@font-face{font-family:GXRoboto;src:url(/fonts/Roboto.ttf);font-weight:100 900}body{margin:0;overflow:hidden}</style>
<script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script><script src="/icons.js"></script><canvas id="c"></canvas>
<script type="module">
import * as THREE from 'three';
import { createView, guessIcon } from '/vr/view.js';
import { createSim, chase } from '/vr/sim.js';
import * as D from '/vr/doc.js';
import * as Q from '/vr/select.js';
import { createStyle } from '/vr/style.js';
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#c'), antialias: true, preserveDrawingBuffer: true }); renderer.setSize(innerWidth, innerHeight); renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 60), graph = new THREE.Group(); camera.position.set(0, 1.5, 0); graph.position.set(0, 1.5, -1.8); scene.add(graph, camera);
const view = createView({ scene, graph }), sim = createSim(), get = p => fetch(p).then(r => r.json()), post = (p, b) => fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
const [cfg, schema] = await Promise.all([get('/api/styles'), get('/api/schema')]);
const X = window.X = { THREE, D, Q, view, sim, graph, camera, renderer, chase, style: createStyle({ cfg, schema, icons: window.ICONS, guessIcon }), doc: D.emptyDoc(), G: null, pos: null, extra: {}, sel: Q.EMPTY, hover: null, path: null, always: false, budget: { nodes: 2000, edges: 5000 } };
X.show = () => { const st = X.style; st.setRanges(X.doc.nodes.values()); const G = X.G = D.derive(X.doc, { look: st }); X.pos = G.pos.slice(); view.setGraph({ nodes: G.nodes, curves: G.curves, pairs: G.pairs, groups: G.groups, look: d => st.node(d), caption: d => st.nodeCaption(d), always: X.always }); view.setPositions(X.pos); X.mark(); };
X.mark = () => { const G = X.G; X.state = { ...Q.masks(G, { sel: X.sel, hover: X.hoverT || null, result: X.doc.result, path: X.path }), grey: G.grey, curveGrey: G.curveGrey, hidden: G.hidden, curveHidden: G.curveHidden, pinned: G.pinned, badge: G.badge, peel: null, hover: null, path: null, selFrames: null, ...X.extra }; view.setState(X.state); };
X.job = () => ({ n: X.G.nodes.length, links: X.G.pairs, pos: X.G.pos, pinned: X.G.pinned, hidden: X.G.hidden, radius: Float32Array.from(X.G.nodes, (_, i) => view.baseRadius(i)), categories: Int32Array.from(X.G.nodes, (d => { const m = new Map(); return x => { if (!m.has(x.category)) m.set(x.category, m.size); return m.get(x.category); }; })()), degree: X.G.nodes.map(d => d.degree || 0) });
X.arrange = async (name, o = {}) => { sim.load(X.job()); const p = await sim.layout(name, o); X.doc = D.setPositions(X.doc, new Map(X.G.nodes.map((d, i) => [d.id, [...p.slice(i * 3, i * 3 + 3)]]))); X.show(); X.fit(); };
X.fit = () => { let r = 0.1; for (let i = 0; i < X.pos.length; i += 3) r = Math.max(r, Math.abs(X.pos[i]) / 1.55, Math.abs(X.pos[i + 1])); graph.scale.setScalar(Math.min(1.6, 0.86 / r)); graph.updateMatrixWorld(true); };
X.load = g => { X.doc = D.merge(D.emptyDoc(), g, { budget: X.budget }).doc; X.sel = Q.EMPTY; X.path = null; X.extra = {}; X.hoverT = null; };
X.cypher = q => post('/api/cypher', { query: q, limit: 1000 });
X.frames = (k = 60) => { const dt = 1 / 72; for (let i = 0; i < k; i++) view.update(dt, { headPos: camera.position, headQuat: camera.quaternion, graphMoving: false }); renderer.info.reset(); renderer.render(scene, camera); return { draws: renderer.info.render.calls, tris: renderer.info.render.triangles, ...view.stats() }; };
X.ray = (to, from = camera.position) => new THREE.Ray(from.clone(), to.clone().sub(from).normalize());
X.nodeAt = i => new THREE.Vector3().fromArray(X.pos, i * 3).applyMatrix4(graph.matrixWorld);
X.pixel = (p, n = 1) => { renderer.render(scene, camera); const gl = renderer.getContext(), v = p.clone().project(camera), r = renderer.getPixelRatio(), b = new Uint8Array(4 * n * n); gl.readPixels(Math.round((v.x + 1) / 2 * innerWidth * r - n / 2), Math.round((v.y + 1) / 2 * innerHeight * r - n / 2), n, n, gl.RGBA, gl.UNSIGNED_BYTE, b); let s = [0, 0, 0]; for (let i = 0; i < n * n; i++) for (let q = 0; q < 3; q++) s[q] += b[i * 4 + q] / n / n; return s; };
await document.fonts.load('500 52px GXRoboto'); X.ready = true;
</script>"""
TAIL = " UNWIND ns AS x MATCH (x)-[r]->(y) WHERE y IN ns RETURN x, r, y"


def around(match, hops):
    return f"MATCH {match}-[*0..{hops}]-(n) WITH collect(DISTINCT n) AS ns" + TAIL


SCENES = {
    "aws": around("(a:AWSAccount {id:'000000000000'})", 2),
    "homer": around("(u:User {id:'hjsimpson@simpson.corp'})", 2),
    "okta": around("(o:OktaOrganization {id:'test-okta-org-id'})", 2),
    "github": around("(g:GitHubOrganization {username:'simpsoncorp'})", 2),
    "keycloak": around("(k:KeycloakRealm {name:'simpson-corp'})", 1),
    "containers": "MATCH (l:GCPArtifactRegistryImageLayer {id:'sha256:test-gar-supply-chain-project-shared'})-[*0..1]-(n) WITH collect(DISTINCT n) AS core UNWIND core AS c OPTIONAL MATCH (c)--(ri:GCPArtifactRegistryRepositoryImage) WITH core, collect(DISTINCT ri) AS ris WITH core + ris AS ns" + TAIL,
}
# Every special case side by side: parallel, opposite, dashed, merged, coral, loops, a hub group, badges, sizes, pins, greys.
SPECIAL = """() => {
  const N = (id, category, degree, x, y, props = {}) => ({ id, category, labels: [category], props: { id, name: id, ...props }, degree, x, y }), E = (id, type, source, target) => ({ id, type, source, target, props: {} });
  const nodes = [N('account', 'AWSAccount', 1207, -1.0, 0.35), N('role', 'AWSRole', 30, -0.1, 0.35), N('bucket', 'S3Bucket', 9, 0.75, 0.35), N('policy', 'AWSPolicy', 2, -1.0, -0.35), N('self', 'EC2Instance', 4, -0.45, -0.35), N('twice', 'EC2Instance', 102, 0.1, -0.35), N('grey', 'EC2SecurityGroup', 14, 0.65, -0.35), N('partial', 'AWSUser', null, 1.15, 0.0), N('g1', 'AWSVpc', 1, 1.0, -0.6), N('g2', 'AWSVpc', 1, 1.3, -0.5)];
  const edges = [E('p1', 'RESOURCE', 'account', 'role'), E('p2', 'RESOURCE', 'account', 'role'), E('p3', 'ADMIN', 'role', 'account'), E('p4', 'MEMBER_OF_AWS_GROUP', 'account', 'role'), E('p5', 'STS_ASSUMEROLE_ALLOW', 'role', 'account'), E('d', 'related (via unselected)', 'role', 'bucket'), E('q', 'POLICY', 'account', 'policy'), E('l1', 'CALLS', 'self', 'self'), E('l2', 'CALLS', 'twice', 'twice'), E('l3', 'ASSUMES', 'twice', 'twice'), E('m1', 'CAN_READ', 'policy', 'self'), E('m2', 'CAN_READ', 'policy', 'self'), E('m3', 'CAN_READ', 'policy', 'self'), E('s', 'MEMBER_OF', 'twice', 'grey'), E('u', 'OWNS', 'bucket', 'partial')];
  X.load({ nodes, edges }); let d = X.D.setPositions(X.doc, new Map(nodes.map(n => [n.id, [n.x, n.y, 0]]))); d = X.D.setPins(d, ['bucket', 'policy'], true); d = X.D.setEdgeGroup(d, 'CAN_READ', true); d = X.D.setCategory(d, 'EC2SecurityGroup', false);
  d = X.D.addHubs(d, 'bucket', [['AWSUser', 'CAN_READ', 1234]], true).doc; d = X.D.setPositions(d, new Map([['hub:bucket:AWSUser:CAN_READ', [1.15, 0.6, 0]]])); X.doc = d; X.graph.scale.setScalar(0.95); X.graph.updateMatrixWorld(true); X.show(); return X.frames(90);
}"""
BIG = """async () => {
  let seed = 7; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, cats = ['AWSAccount', 'AWSRole', 'S3Bucket', 'AWSPolicy', 'EC2Instance', 'AWSUser', 'AWSVpc', 'EC2SecurityGroup'], n = 2000, m = 5000;
  const nodes = Array.from({ length: n }, (_, i) => ({ id: 'n' + i, category: cats[i % 8], labels: [cats[i % 8]], props: { name: 'node-' + i }, degree: 3 + i % 40 })), edges = [];
  for (let i = 1; i < n; i++) edges.push([i, Math.floor(r() ** 2.5 * i)]); while (edges.length < m) { const a = Math.floor(r() ** 2 * n), b = Math.floor(r() * n); edges.push([a, b]); }
  X.load({ nodes, edges: edges.map(([a, b], i) => ({ id: 'e' + i, type: i % 9 ? 'LINKED' : 'POLICY', source: 'n' + a, target: 'n' + b, props: {} })) }); X.show(); const t = performance.now(); await X.arrange('force'); return performance.now() - t;
}"""


def check(name, fn):
    if sys.argv[1:] and not any(a in name for a in sys.argv[1:]):
        return
    try:
        detail = fn()
        RESULTS.append(True)
        print(f"PASS {name}: {detail}", flush=True)
    except Exception as e:  # noqa: BLE001
        RESULTS.append(False)
        print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
        traceback.print_exc(limit=2)


def expect(ok, msg):
    if not ok:
        raise AssertionError(msg)


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-view-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000", "GX_CONFIG": str(folder / "gx.local.json"), "GX_CACHE_DIR": str(folder / "cache")}
    env.pop("GX_QUERIES", None)
    srv = subprocess.Popen([sys.executable, "-c", quest.START, str(ROOT / "server.py")], env=env, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://localhost:{port}"
    try:
        for _ in range(120):
            try:
                urllib.request.urlopen(url + "/icons.js", timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        with sync_playwright() as p:
            gpu = ["--use-angle=metal", "--enable-gpu"] if sys.platform == "darwin" else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            b = p.chromium.launch(headless=True, args=gpu)
            pg = b.new_page(viewport={"width": 1500, "height": 950})
            pg.errors = []
            pg.on("pageerror", lambda e: pg.errors.append(str(e)))
            pg.on("console", lambda m: pg.errors.append(m.text) if m.type in ("error", "warning") else None)
            pg.route("**/view-test", lambda r: r.fulfill(content_type="text/html", body=PAGE))
            pg.goto(url + "/view-test")
            try:
                pg.wait_for_function("window.X && X.ready", timeout=60000, polling=100)
            except Exception:
                print("the test page did not start:", pg.errors[:6])
                raise
            suite(pg)
            b.close()
    finally:
        srv.terminate()
        srv.wait(timeout=10)
    print(f"\n{sum(RESULTS)}/{len(RESULTS)} passed")
    return 0 if RESULTS and all(RESULTS) else 1


def suite(pg):
    js = pg.evaluate

    def shot(name):
        pg.screenshot(path=str(SHOTS / f"view-{name}.png"))

    def scenes():
        out = []
        for name, cypher in SCENES.items():
            r = js("async q => { const g = await X.cypher(q); if (!g.nodes?.length) return { error: String(g.error).slice(0, 200) }; X.load(g); X.show(); await X.arrange('force'); X.frames(100); return X.frames(5); }", cypher)
            expect("error" not in r, (name, r))
            expect(r["cut"] == 0 and r["draws"] < 20 and 2 * r["tris"] < 250000, (name, r))
            shot(f"scene-{name}")
            out.append(f"{name} {r['nodes']}/{r['links']}: {r['draws']} draws, {2 * r['tris'] // 1000}k, {r['labels']} labels")
        return "; ".join(out)
    check("the six scenes", scenes)

    def layouts():
        js("async q => { X.load(await X.cypher(q)); X.show(); }", SCENES["aws"])
        for name, o in [("hierarchical", {"orientation": "TB"}), ("hierarchical", {"orientation": "LR"}), ("radial", {}), ("families", {}), ("layers", {}), ("sphere", {})]:
            js("async ([n, o]) => { await X.arrange(n, o); X.frames(120); }", [name, o])
            shot(f"layout-{name}{'-LR' if o.get('orientation') == 'LR' else ''}")
        return "drawn"
    check("layouts of the 2D page and the others", layouts)

    def streamed():
        js("async q => { X.load(await X.cypher(q)); X.show(); }", SCENES["aws"])
        r = js("async () => { X.sim.load(X.job()); let k = 0; const p = await X.sim.layout('force', { onStep: () => k++ }); return [k, p.length]; }")
        expect(r[0] >= 5, r)
        return f"{r[0]} pictures from the worker"
    check("P-63 force is streamed from the worker", streamed)

    def special():
        r = js(SPECIAL)
        shot("special")
        expect(r["links"] == 14, r)
        js("() => X.view.setTheme('light')")
        js("X.frames(60)")
        shot("special-light")
        js("() => X.view.setTheme('dark')")
        js("X.frames(60)")
        return f"{r['links']} links, {r['draws']} draws"
    check("P-61, P-120, P-121 every special case is drawn", special)

    def hits():
        js(SPECIAL)
        bad = js("""() => { const { view, G, D } = X, bad = [], C = G.curves; for (const at of [0.35, 0.5, 0.65]) C.forEach((c, k) => { if (c.loop && at !== 0.5) return; const got = view.pickLink(X.ray(view.linkPoint(k, at)), 0.0175); if (got !== k) bad.push([c.type, at, got >= 0 ? C[got].type : got]); });
          const pts = C.filter(c => c.pair === 0).map(c => view.linkPoint(C.indexOf(c))); for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) if (pts[i].distanceTo(pts[j]) < 0.02) bad.push(['too close', i, j]); return bad; }""")
        expect(not bad, bad)
        js("() => { X.camera.position.set(1.1, 1.9, -0.6); X.camera.lookAt(0, 1.5, -1.8); X.frames(20); }")
        bad = js("() => { const { view, G } = X; return G.curves.map((c, k) => [k, view.pickLink(X.ray(view.linkPoint(k)), 0.0175)]).filter(([a, b]) => a !== b).map(([a, b]) => [G.curves[a].type, b]); }")
        shot("special-side")
        js("() => { X.camera.position.set(0, 1.5, 0); X.camera.rotation.set(0, 0, 0); X.frames(20); }")
        expect(len(bad) <= 1, bad)  # from the side one may stand behind a node or another link
        return "each of 14 links is hit at three places, also from the side"
    check("P-61 every relationship can be hit", hits)

    def drawn_where_hit():
        js(SPECIAL)
        r = js("""() => { const { view, G, camera } = X, out = []; G.curves.forEach((c, k) => { if (c.dashed || G.curveGrey[k]) return; const p = view.linkPoint(k, c.loop ? 0.5 : 0.42), q = X.pixel(p, 3), bg = X.pixel(p.clone().add(new X.THREE.Vector3(0.012, 0.016, 0)), 3); X.view.labelBudget(0); const d = Math.max(...q.map((v, i) => Math.abs(v - bg[i]))); if (d < 14) out.push([c.type, c.slot, q.map(Math.round), bg.map(Math.round)]); }); return out; }""")
        expect(not r, r)
        return "the shader draws each curve where the pointer finds it"
    check("curves are drawn where they are hit", drawn_where_hit)

    def badges():
        js(SPECIAL)
        r = js("""() => { const { view, G } = X, at = id => G.index.get(id), out = {}; const ask = id => view.pickBadge(X.ray(view.badgePoint(at(id)))); out.idle = ask('role'); view.setState({ hover: { node: at('role') } }); out.hover = ask('role') === at('role'); out.other = ask('twice');
          X.sel = X.Q.only({ nodes: ['twice', 'partial'] }); X.mark(); out.sel = ask('twice') === at('twice'); out.unknown = ask('partial'); out.values = ['account', 'role', 'partial', 'grey'].map(id => G.badge[at(id)]); X.frames(60); return out; }""")
        expect(r["idle"] == -1 and r["hover"] and r["other"] == -1 and r["sel"] and r["unknown"] == -1, r)
        shot("special-selected")
        return r
    check("P-39 badges, and pickBadge on the hovered and the selected only", badges)

    def digits():
        # The drawn badge itself, compared pixel by pixel: over 999 every number looks the same, below that each its own.
        r = js("""() => { const { view, G, camera, THREE } = X, i = G.index.get('role'), gl = document.querySelector('#c').getContext('webgl2'); view.labelBudget(0); const w = view.badgePoint(i); camera.position.set(w.x, w.y, w.z + 0.16); camera.rotation.set(0, 0, 0); camera.updateMatrixWorld();
          const S = 220, shot = v => { const badge = Float32Array.from(G.badge); badge[i] = v; view.setState({ badge }); X.frames(30); X.pixel(w); const b = new Uint8Array(S * S * 4), c = gl.canvas; gl.readPixels((c.width - S) / 2, (c.height - S) / 2, S, S, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
          const off = (a, b) => { let k = 0; for (let q = 0; q < a.length; q += 4) if (Math.abs(a[q] - b[q]) + Math.abs(a[q + 1] - b[q + 1]) + Math.abs(a[q + 2] - b[q + 2]) > 60) k++; return k; };
          const p = Object.fromEntries([7, 12, 13, 999, 1000, 1200, 54321, 0].map(v => [v, shot(v)])); return { same: [off(p[1000], p[1200]), off(p[1200], p[54321])], other: [off(p[12], p[13]), off(p[7], p[12]), off(p[999], p[1000]), off(p[0], p[7])] }; }""")
        shot("badge")
        js("() => { X.camera.position.set(0, 1.5, 0); X.camera.rotation.set(0, 0, 0); X.mark(); X.frames(30); }")
        expect(max(r["same"]) <= 12 and min(r["other"]) > 60, r)
        return r
    check("P-39 the badge as it is drawn: 7, 12, 999 and 999+", digits)

    def states():
        js(SPECIAL)
        r = js("""() => { const { view, G, Q, D } = X, at = id => G.index.get(id), body = id => X.pixel(X.nodeAt(at(id)).add(new X.THREE.Vector3(-0.016, -0.012, 0)), 5), out = {}; view.labelBudget(0); X.frames(60); const ids = ['account', 'role', 'bucket', 'self', 'grey'], plain = ids.map(body);
          X.sel = Q.only({ nodes: ['role'] }); X.mark(); X.frames(60); out.selection = ids.map((id, i) => Math.max(...body(id).map((v, q) => Math.abs(v - plain[i][q]))));
          X.doc = D.setFocus(D.setQueryResult(X.doc, { nodes: ['account'], edges: [] }, true), 'query'); X.show(); X.frames(60); out.focus = ids.map((id, i) => body(id).reduce((s, v, q) => s + Math.abs(v - plain[i][q]), 0)); return out; }""")
        shot("three-states")
        expect(max(r["selection"]) < 12, ("selecting changed a node", r))  # nothing dims
        f = r["focus"]
        expect(f[0] < 40 and f[1] < 40 and f[2] > 60 and f[3] > 60, ("focus", r))  # account in the result, role selected, the rest dim
        return r
    check("P-19 halo, dim and grey are separate", states)

    def groups():
        js("""() => { const nodes = Array.from({ length: 24 }, (_, i) => ({ id: 'n' + i, category: i % 3 ? 'EC2Instance' : 'S3Bucket', labels: [], props: { name: 'n' + i, region: i < 8 ? 'us-east-1' : i < 14 ? 'eu-west-1' : i < 17 ? 'ap-south-1' : null }, degree: 1 }));
          X.load({ nodes, edges: nodes.slice(1).map((n, i) => ({ id: 'e' + i, type: 'LINKED', source: 'n0', target: n.id, props: {} })) }); X.doc = X.D.setPositions(X.doc, new Map(nodes.map((n, i) => { const g = i < 8 ? [-0.8, 0.2] : i < 14 ? [0.1, 0.35] : i < 17 ? [0.9, 0.2] : [0, -0.6]; return [n.id, [g[0] + (i % 3) * 0.17 - 0.17, g[1] + (Math.floor(i / 3) % 3) * 0.17 - 0.17, (i % 2) * 0.12]]; })));
          X.doc = X.D.setRule(X.doc, { id: 'r', title: 'Region', prop: 'region', categories: ['EC2Instance', 'S3Bucket'] }); X.show(); const g = X.G.groups; X.doc = X.D.toggleGroup(X.D.toggleGroup(X.doc, g[0].id), g[1].id); X.extra = { selFrames: Uint8Array.from([0, 1, 0]) }; X.show(); X.frames(80); }""")
        shot("groups")
        r = js("""() => { const { view, G, camera } = X, hit = (dx, dy) => { const o = camera.position.clone(); return view.pickFrame(new X.THREE.Ray(o, new X.THREE.Vector3(dx, dy, -1).normalize())); }, seen = {}; let inside = 0; for (let x = -0.9; x < 0.9; x += 0.01) for (let y = -0.7; y < 0.7; y += 0.01) { const k = hit(x, y); if (k >= 0) seen[k] = (seen[k] || 0) + 1; }
          const mid = X.nodeAt(G.index.get('n1')).clone(); mid.x += 0.08; mid.y += 0.08; return { seen, middle: view.pickFrame(X.ray(mid)), labels: view.labels().filter(l => l.frame >= 0).map(l => l.text), open: G.groups.map(g => g.open) }; }""")
        expect(set(r["seen"]) == {"0", "1"} and r["middle"] == -1 and len(r["labels"]) == 2, r)
        return r
    check("P-09, P-57 frames of open groups, collapsed ones with xN", groups)

    def tools():
        js(SPECIAL)
        js("() => { const p = []; for (let a = 0; a < 5.4; a += 0.06) p.push([Math.cos(a) * 0.6 - 0.3, 1.5 + Math.sin(a) * 0.45, -1.8]); X.view.setStroke(p); X.view.setBrush({ point: [0.75, 1.75, -1.7], radius: 0.16 }); X.view.setState({ peel: Uint8Array.from(X.G.nodes, d => d.id === 'self' || d.id === 'policy' ? 1 : 0) }); X.frames(60); }")
        shot("stroke-brush-peel")
        r = js("() => { const { view, G } = X, i = G.index.get('self'), out = [view.pickNode(X.ray(X.nodeAt(i)), 0.02) === i, view.pickLink(X.ray(view.linkPoint(G.curves.findIndex(c => c.kind === 'merged'))), 0.004)]; view.setStroke(null); view.setBrush(null); view.setStrands([{ from: [0, 1.5, -1.5], to: [0.2, 1.7, -1.5], on: true }]); const on = view.stats().draws; view.setStrands(null); return [...out, on - view.stats().draws]; }")
        expect(r == [False, -1, 1], r)
        return "drawn; what is peeled cannot be hit"
    check("P-15 to P-18 stroke, brush and peel", tools)

    def sizes():
        js(SPECIAL)
        r = js("""() => { const { view, style } = X, a = X.G.index.get('account'), b = X.G.index.get('role'), was = view.radius(a), out = {}; style.setCat('AWSRole', { size: 200 }); X.show(); X.frames(120); out.ratio = view.radius(b) / view.radius(a); out.base = view.baseRadius(a); style.setCat('AWSRole', { size: 100 });
          X.doc = X.D.setPositions(X.doc, new Map([['role', X.doc.pos.get('account')]])); X.show(); X.frames(120); out.onTop = view.radius(a) / was; return out; }""")
        expect(abs(r["ratio"] - 2) < 1e-3 and abs(r["base"] - 0.0305) < 1e-6 and r["onTop"] > 0.99, r)
        return r
    check("P-89 sizes keep their ratio", sizes)

    def minimap():
        js("async q => { X.load(await X.cypher(q)); X.show(); await X.arrange('force'); X.frames(20); }", SCENES["aws"])
        r = js("""() => { const { view, G } = X, m = view.minimap(), i = 20, p = m.at(m.xy[i * 2], m.xy[i * 2 + 1]), w = new X.THREE.Vector3(...p).applyMatrix4(X.graph.matrixWorld), a = X.nodeAt(i).project(X.camera), b = w.project(X.camera); let out = 0; for (let k = 0; k < m.n * 2; k++) out = Math.max(out, Math.abs(m.xy[k])); return { n: m.n === G.nodes.length, out, box: m.box, off: Math.hypot(a.x - b.x, a.y - b.y), again: view.minimap() === m }; }""")
        expect(r["n"] and r["out"] <= 1 and abs(r["box"]["x"]) < 0.4 and r["off"] < 0.12 and r["again"], r)
        return r
    check("P-69 minimap data", minimap)

    def captions():
        js(SPECIAL)
        r = js("""() => { const t = () => X.view.labels().filter(l => l.link >= 0).map(l => l.text), out = {}; X.view.labelBudget(28); X.frames(40); out.idle = t(); X.sel = X.Q.only({ edges: ['p1'] }); X.mark(); X.frames(40); out.one = t(); X.sel = X.Q.EMPTY; X.always = true; X.show(); X.frames(40); out.always = t().length; X.always = false; return out; }""")
        expect(r["idle"] == ["CAN_READ (3)"] and sorted(r["one"]) == ["CAN_READ (3)", "RESOURCE"] and r["always"] > 6, r)
        return r
    check("P-70 captions: merged always, selected, or all", captions)

    def big():
        ms = js(BIG)
        r = js("() => { X.frames(150); return X.frames(5); }")
        shot("big")
        bent = js("() => { const k = X.G.curves.filter(c => c.slots > 1).length; return k; }")
        t = js("""async () => { const { view } = X, out = {}, run = (name, k, f) => { const a = []; for (let i = 0; i < k; i++) { const t = performance.now(); f(i); a.push(performance.now() - t); } a.sort((x, y) => x - y); out[name] = [a[k >> 1], a[k - 1]].map(v => +v.toFixed(2)); }, H = { headPos: X.camera.position, headQuat: X.camera.quaternion };
          run('update, still', 200, () => view.update(1 / 72, H)); run('update, turning', 200, i => { X.graph.rotation.y = i * 0.004; X.graph.updateMatrixWorld(true); view.update(1 / 72, { ...H, graphMoving: true }); }); X.graph.rotation.y = 0; X.graph.updateMatrixWorld(true);
          run('setPositions', 200, i => { X.pos[0] += 1e-4; view.setPositions(X.pos); }); run('setState, same', 200, () => view.setState(X.state)); run('setState, new', 60, i => { X.sel = X.Q.only({ nodes: ['n' + i] }); X.mark(); });
          const ray = i => X.ray(X.nodeAt(i * 7)); run('pickNode', 200, i => view.pickNode(ray(i), 0.026)); run('pickLink', 200, i => view.pickLink(ray(i), 0.0175)); run('setGraph', 12, () => X.show()); return out; }""")
        expect(r["cut"] == 0 and 2 * r["tris"] < 450000 and r["draws"] < 20, r)
        worst = js("() => { const G = X.G; X.sel = X.Q.EMPTY; const nodes = [...X.doc.nodes.values()], edges = []; for (let i = 0; i < 1000; i++) for (let k = 0; k < 5; k++) edges.push({ id: 'w' + i + '-' + k, type: 'T' + k, source: 'n' + i, target: 'n' + (i + 1000), props: {} }); const pos = X.doc.pos; X.load({ nodes, edges }); X.doc = X.D.setPositions(X.doc, pos); X.show(); X.frames(150); return X.frames(5); }")
        expect(worst["links"] == 5000 and 2 * worst["tris"] < 520000, worst)
        return f"{r['nodes']}/{r['links']} ({bent} bent), laid out in {ms:.0f} ms, both eyes {2 * r['tris'] // 1000}k triangles, {r['draws']} draws an eye; all 5,000 curved: {2 * worst['tris'] // 1000}k. ms, median and worst: {t}"
    check("P-133 2,000 nodes and 5,000 links", big)
    check("no errors or warnings", lambda: expect(not pg.errors, pg.errors[:5]) or "none")


if __name__ == "__main__":
    sys.exit(main())
