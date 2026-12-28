"""Tests for tools/quest.py and static/vr/emulate.js. No headset, Docker, Neo4j, or network is used.

    .venv/bin/python tests/test_quest.py

adb is a fake. The emulator is tried on a small page of its own in headless Chromium. That part is skipped
when .cache/test-deps/ has no IWER; `python tools/quest.py --emulate` fetches it.
"""
import contextlib
import hashlib
import http.client
import io
import json
import mimetypes
import os
import signal
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import quest  # noqa: E402

quest.notify = lambda message: None   # no desktop notifications from a test

FAKE_ADB = """#!%s
import json, os, sys
f = os.environ["FAKE_ADB"]; s = json.load(open(f)); a = sys.argv[1:]
s["calls"].append(a)
if a[0] == "-s": a = a[2:]
out, code = "", 0
if a[0] == "devices": out = "List of devices attached\\n" + "\\n".join(s["rows"])
elif a[:2] == ["reverse", "--list"]: out = "\\n".join("UsbFfs " + r for r in s["reverse"])
elif a[:2] == ["reverse", "--remove"]: s["reverse"] = [r for r in s["reverse"] if not r.startswith(a[2] + " ")]
elif a[0] == "reverse": s["reverse"].append(a[-2] + " " + a[-1])
elif a[1:3] == ["getprop", "sys.boot_completed"]: out = s["boot"]
elif a[1:3] == ["dumpsys", "power"]: out = "  mWakefulness=" + s["wake"]
elif a[1:3] == ["am", "start"]:
    if s["am_error"] and "com.oculus.browser" in a: out = "Error: Activity not started"
json.dump(s, open(f, "w")); print(out); sys.exit(code)
""" % sys.executable


class Adb(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="gx-quest-"))
        exe = self.dir / "adb"
        exe.write_text(FAKE_ADB)
        exe.chmod(0o755)
        self.file = self.dir / "state.json"
        os.environ["FAKE_ADB"] = str(self.file)
        self.put(rows=["QUEST device usb:1 model:Quest_2"], reverse=[], boot="1", wake="Awake", am_error=False, calls=[])
        self.h = quest.Headset(str(exe), None, 5555)

    def put(self, **kw):
        s = json.loads(self.file.read_text()) if self.file.exists() else {}
        self.file.write_text(json.dumps({**s, **kw}))

    def get(self, key):
        return json.loads(self.file.read_text())[key]

    def test_states(self):
        for row, want in (("QUEST unauthorized usb:1", "unauthorized"), ("QUEST offline usb:1", "offline"),
                          ("QUEST device usb:1 model:Quest_2", "awake")):
            self.put(rows=[row])
            self.assertEqual(self.h.state(), want)
        self.put(wake="Asleep")
        self.assertEqual(self.h.state(), "asleep")
        self.put(boot="")
        self.assertEqual(self.h.state(), "booting")
        self.put(rows=[])
        self.assertEqual(self.h.state(), "absent")

    def test_a_phone_beside_the_headset_is_ignored(self):
        self.put(rows=["PHONE device usb:2 model:Pixel_9", "QUEST device usb:1 model:Quest_2"])
        self.assertEqual(self.h.state(), "awake")
        self.assertEqual(self.h.serial, "QUEST")
        self.put(rows=["A device usb:2 model:Pixel_9", "B device usb:3 model:Pixel_8"])
        self.assertEqual(self.h.state(), "absent")
        self.put(rows=["A device usb:2 model:Quest_2", "B device usb:3 model:Quest_3"])
        self.assertEqual(self.h.state(), "several")

    def test_mapping_comes_back_after_a_replug(self):
        self.h.state()
        self.assertTrue(self.h.link())
        self.assertEqual(self.get("reverse"), ["tcp:8744 tcp:5555"])
        self.put(rows=[], reverse=[])
        self.h.state()
        self.put(rows=["QUEST device usb:1 model:Quest_2"])
        self.h.state()
        self.assertTrue(self.h.link())
        self.assertEqual(self.get("reverse"), ["tcp:8744 tcp:5555"])
        self.h.unlink()
        self.assertEqual(self.get("reverse"), [])

    def test_a_foreign_mapping_is_kept(self):
        self.put(reverse=["tcp:8744 tcp:9999"])
        self.h.state()
        self.assertFalse(self.h.link())
        self.h.unlink()
        self.assertEqual(self.get("reverse"), ["tcp:8744 tcp:9999"])

    def test_our_own_stale_mapping_is_replaced(self):
        note = self.dir / "gate-port"
        note.write_text("4444")
        self.h.note = note
        self.put(reverse=["tcp:8744 tcp:4444"])
        self.h.state()
        self.assertTrue(self.h.link())
        self.assertEqual(self.get("reverse"), ["tcp:8744 tcp:5555"])
        self.assertEqual(note.read_text(), "5555")

    def test_open_falls_back_to_the_system_link(self):
        self.h.state()
        self.put(am_error=True)
        self.assertTrue(self.h.open_page())
        self.assertIn("systemux://browser", self.get("calls")[-1])
        self.assertIn("http://localhost:8744/vr-next.html?quest=1", self.get("calls")[-1])


class Opening(unittest.TestCase):
    def test_retries_until_seen_then_stops(self):
        o = quest.Opener()
        opened = [t for t in range(1000, 1200, 2) if o.due(t, {})]
        self.assertEqual(opened, [1000, 1012, 1030, 1060])
        o.sleep()
        self.assertTrue(o.due(2000, {}))
        self.assertFalse(o.due(2012, {"at": 2011, "visible": True}))
        self.assertFalse(any(o.due(t, {"at": 2011, "visible": False}) for t in range(2014, 2200, 2)), "a closed page came back")

    def test_a_page_that_is_still_open_is_not_opened_twice(self):
        o = quest.Opener()
        self.assertFalse(o.due(1000, {"at": 500, "visible": False}))
        self.assertFalse(any(o.due(t, {"at": 1003, "visible": True}) for t in range(1004, 1100, 2)))


class Upstream(BaseHTTPRequestHandler):
    hits = []

    def log_message(self, *_):
        pass

    def do_GET(self):
        Upstream.hits.append((self.command, self.path, self.headers.get("Host")))
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        part = self.headers.get("Range")  # the page files and films: a part of one is asked for and answered through the gate
        self.send_response(206 if part else 200)
        if part:
            self.send_header("Content-Range", part.replace("=", " ") + "/9")
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"{}")

    do_POST = do_PUT = do_DELETE = do_GET


class GateTest(unittest.TestCase):
    kind = quest.Gate

    @classmethod
    def setUpClass(cls):
        cls.up, cls.gate = quest.LocalServer(("127.0.0.1", 0), Upstream), quest.LocalServer(("127.0.0.1", 0), cls.kind)
        cls.kind.upstream = cls.up.server_port
        for s in (cls.up, cls.gate):
            threading.Thread(target=s.serve_forever, daemon=True).start()

    def send(self, method, path, body=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.gate.server_port, timeout=5)
        c.request(method, path, body, {"Host": "localhost:8744", "Content-Type": "application/json", **headers})
        r = c.getresponse()
        r.read()
        c.close()
        return r.status

    def test_reads_pass(self):
        for m, p in (("GET", "/vr.html?quest=1"), ("GET", "/"), ("GET", "/vendor/three.core.js"), ("GET", "/api/styles"),
                     ("GET", "/api/search?q=a%20b"), ("POST", "/api/cypher"), ("POST", "/api/expand"),
                     ("GET", "/api/status?on=wiz"), ("POST", "/api/graphql?on=wiz"), ("POST", "/api/expand?on=wiz")):
            self.assertEqual(self.send(m, p, "{}" if m == "POST" else None), 200, p)
        self.assertEqual(Upstream.hits[-1][2], "localhost:8744")

    def test_a_film_comes_in_parts(self):
        c = http.client.HTTPConnection("127.0.0.1", self.gate.server_port, timeout=5)
        c.request("GET", "/media/vr-demo.mp4", headers={"Host": "localhost:8744", "Range": "bytes=2-3"})
        r = c.getresponse()
        self.assertEqual((r.status, r.getheader("Content-Range"), r.read()), (206, "bytes 2-3/9", b"{}"))
        c.close()
        self.assertEqual(self.send("GET", "/media/vr-demo.mp4"), 200)

    def test_writes_and_settings_are_refused(self):
        before = len(Upstream.hits)
        for m, p in (("POST", "/api/connection"), ("GET", "/api/connection"), ("POST", "/api/connection/test"), ("POST", "/api/source"),
                     ("POST", "/api/budget"), ("POST", "/api/budget/refine"), ("POST", "/api/cache/clear"), ("POST", "/api/cache/refresh"),
                     ("POST", "/api/queries"), ("PUT", "/api/queries/x"), ("DELETE", "/api/queries/x"), ("GET", "/api/diagnostics"),
                     ("GET", "/api/schema?refresh=1"), ("GET", "/api/schema?on=wiz&refresh=1"), ("POST", "/api/source?on=wiz"), ("GET", "/../.env"), ("GET", "/%2e%2e/.env"), ("GET", "/api/connection/x.js"),
                     ("GET", "//api/connection.js"), ("PATCH", "/api/cypher")):
            self.assertEqual(self.send(m, p, "{}" if m != "GET" else None), 403, (m, p))
        self.assertEqual(self.send("GET", "/api/styles", Host="evil.example"), 403)
        self.assertEqual(self.send("POST", "/quest/ping", "{}", Origin="http://evil.example"), 403)
        self.assertEqual(len(Upstream.hits), before, "a refused request reached the server")

    def test_changes_need_the_flag_and_never_reach_the_connection(self):
        opened = [("POST", "/api/source"), ("POST", "/api/budget"), ("POST", "/api/budget/refine"), ("POST", "/api/budget/suggest"),
                  ("POST", "/api/cache/clear"), ("POST", "/api/cache/refresh"), ("GET", "/api/diagnostics"),
                  ("POST", "/api/queries"), ("PUT", "/api/queries/x"), ("DELETE", "/api/queries/x"), ("POST", "/api/queries/validate"),
                  ("POST", "/api/queries/import"), ("POST", "/api/queries/restore-builtins")]
        shut = [("GET", "/api/connection"), ("POST", "/api/connection"), ("POST", "/api/connection/test"), ("PUT", "/api/connection"),
                ("DELETE", "/api/connection"), ("GET", "/../.env"), ("GET", "/%2e%2e/.env"), ("PUT", "/api/queries/../connection"),
                ("DELETE", "/api/queries/"), ("DELETE", "/api/queries/a/b"), ("PUT", "/api/budget"), ("PATCH", "/api/queries/x"),
                ("POST", "/api/anything"), ("POST", "//api/connection")]
        body = lambda m: "{}" if m != "GET" else None  # noqa: E731
        for m, p in opened:
            self.assertEqual(self.send(m, p, body(m)), 403, (m, p, "without the flag"))
        with mock.patch.object(self.kind, "changes", True):
            for m, p in opened:
                self.assertEqual(self.send(m, p, body(m)), 200, (m, p))
            before = len(Upstream.hits)
            for m, p in shut:
                self.assertEqual(self.send(m, p, body(m)), 403, (m, p))
            self.assertEqual(self.send("DELETE", "/api/queries/x", "{}", Host="evil.example"), 403)
            self.assertEqual(len(Upstream.hits), before, "a refused request reached the server")
        self.assertFalse(quest.Gate.changes)

    def test_ping_is_kept(self):
        self.assertEqual(self.send("POST", "/quest/ping", '{"visible": true, "nodes": 3}', Origin="http://localhost:8744"), 200)
        self.assertEqual(self.kind.seen["nodes"], 3)

    def test_a_screenshot_goes_to_a_folder_and_nothing_else_does(self):
        png, home = b"\x89PNG\r\n\x1a\n" + b"x" * (quest.BODY_LIMIT + 10), "http://localhost:8744"
        with tempfile.TemporaryDirectory() as d, mock.patch.object(self.kind, "shots", Path(d) / "a" / "b"):
            sent = {"Content-Type": "image/png", "Origin": home}
            self.assertEqual([self.send("POST", "/quest/shot", png, **sent) for _ in range(2)], [200, 200])
            kept = list((Path(d) / "a" / "b").iterdir())
            self.assertEqual(len(kept), 2, "the second one took the place of the first")
            self.assertTrue(all(f.read_bytes() == png and f.name.startswith("screenshot-") for f in kept))
            for body, headers, code in ((b"<html>", sent, 400), (png, {**sent, "Content-Type": "text/html"}, 400), (png, {"Content-Type": "image/png"}, 403),
                                        (png, {**sent, "Origin": "http://evil.example"}, 403)):
                self.assertEqual(self.send("POST", "/quest/shot", body[:2000], **headers), code)
            self.assertEqual(self.send("POST", "/quest/shot/../../x.png", b"x", **sent), 403)
            with mock.patch.object(quest, "SHOTS_KEPT", 2):
                self.assertEqual(self.send("POST", "/quest/shot", png, **sent), 507)
            self.assertEqual(len(list((Path(d) / "a" / "b").iterdir())), 2)

    def test_the_version_follows_the_files_of_the_page(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "vr").mkdir()
            (root / "vr-next.html").write_text("a")
            (root / "vr" / "main.js").write_text("b")
            first = quest.page_version(root)
            self.assertEqual(first, quest.page_version(root))
            (root / "vr" / "main.js").write_text("c")
            self.assertNotEqual(first, quest.page_version(root))
            (root / "vr-next.html").unlink()
            self.assertTrue(quest.page_version(root))
        self.assertRegex(quest.page_version(), r"^[0-9a-f]{16}$")

    def test_emulator_files_stay_off_a_real_headset(self):
        before = len(Upstream.hits)
        self.send("GET", "/emulator/iwer.min.js")
        self.assertEqual(len(Upstream.hits), before + 1, "the headset gate served the emulator by itself")


class EmulatorGateTest(GateTest):
    """The emulator's gate passes and refuses exactly what the headset's gate does, plus /emulator/."""
    kind = quest.EmulatorGate

    def test_emulator_files_stay_off_a_real_headset(self):
        before = len(Upstream.hits)
        with mock.patch.object(quest.EmulatorGate, "files", {"iwer.min.js": b"1"}):
            self.assertEqual(self.send("GET", "/emulator/iwer.min.js"), 200)
            for p in ("/emulator/", "/emulator/x.js", "/emulator/../server.py", "/emulator/iwer.min.js/x"):
                self.assertEqual(self.send("GET", p), 404, p)
            self.assertEqual(self.send("POST", "/emulator/iwer.min.js", "{}"), 403)
            self.assertEqual(self.send("GET", "/emulator/iwer.min.js", Host="evil.example"), 403)
        self.assertEqual(len(Upstream.hits), before)

    def test_the_two_gates_share_nothing(self):
        self.assertIsNot(quest.Gate.seen, quest.EmulatorGate.seen)
        with mock.patch.object(quest.Gate, "seen", {}):
            self.send("POST", "/quest/ping", '{"nodes": 9}')
            self.assertEqual(quest.Gate.seen, {})


def package(name, data, kind=tarfile.REGTYPE):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        m = tarfile.TarInfo(name)
        m.type, m.size, m.linkname = kind, len(data) if kind == tarfile.REGTYPE else 0, "/etc/hosts"
        tar.addfile(m, io.BytesIO(data))
    return buf.getvalue()


class Fetching(unittest.TestCase):
    def setUp(self):
        self.dir, self.urls = Path(tempfile.mkdtemp(prefix="gx-emu-")), []
        self.sha = lambda b: hashlib.sha256(b).hexdigest()

    def fetch(self, body, member="package/build/x.js", **pins):
        spec = {"url": "https://registry.example/x.tgz", "member": "package/build/x.js", "cache": "x.js", "tgz": self.sha(body), "sha256": self.sha(b"good"), **pins}

        def opener(url, timeout):
            self.urls.append(url)
            return contextlib.closing(io.BytesIO(body))
        with mock.patch.dict(quest.EMU_FILES, {"x.js": spec}), mock.patch.object(quest, "say"):
            return quest.fetch_emulator("x.js", self.dir / "deps", opener)

    def test_fetched_once_and_a_changed_copy_is_replaced(self):
        good = package("package/build/x.js", b"good")
        self.assertEqual(self.fetch(good), b"good")
        self.assertEqual(self.fetch(good), b"good")
        self.assertEqual(len(self.urls), 1)
        (self.dir / "deps" / "x.js").write_bytes(b"changed")
        self.assertEqual(self.fetch(good), b"good")
        self.assertEqual([len(self.urls), [p.name for p in (self.dir / "deps").iterdir()]], [2, ["x.js"]])

    def test_a_wrong_package_is_refused(self):
        good = package("package/build/x.js", b"good")
        for body, pins in ((good, {"tgz": "0" * 64}), (package("package/build/x.js", b"evil"), {}),
                           (package("package/build/x.js", b"", tarfile.SYMTYPE), {}), (package("../../x.js", b"good"), {})):
            with self.assertRaises((ValueError, KeyError)):
                self.fetch(body, **pins)
        self.assertFalse((self.dir / "deps").exists())

    def test_offline_says_how_to_fetch_by_hand(self):
        def offline(url, timeout):
            raise OSError("no network")
        with self.assertRaises(SystemExit) as e, mock.patch.object(quest, "say"):
            quest.emulator_files(self.dir / "none", offline)
        self.assertIn("npm pack iwer@2.10.0", str(e.exception))


class WizSource(unittest.TestCase):
    """A connection of this machine wins. Without one the page gets the sample, and nothing of a tenant goes with it."""

    def settle(self, folder, saved=None, **env):
        with mock.patch.dict(os.environ, {"GX_ENV": str(Path(folder) / "none.env"), "GX_CONFIG": str(Path(folder) / "gx.json"), **env}):
            for k in [k for k in os.environ if k.startswith("GRAPHQL_") and k not in env]:
                del os.environ[k]
            if saved:
                (Path(folder) / "gx.json").write_text(json.dumps(saved))
            return quest.wiz_env(), quest.wiz_env(changes=True)

    def test_which_connection(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(self.settle(d), (None, None))
            self.assertEqual(self.settle(d, GRAPHQL_ENDPOINT="https://api.example-region.app.wiz.io/graphql"), ({}, {}))
            mine = {"graphql": [{"id": "wiz", "label": "Mine", "endpoint": "https://api.example-region.app.wiz.io/graphql", "adapter": "wiz"}]}
            own, shared = self.settle(d, mine)
            other = {"id": "other", "label": "Other", "endpoint": "https://api.example.test/graphql", "adapter": "generic"}
            self.assertEqual(self.settle(d, {"graphql": [other, *mine["graphql"]]})[0]["GRAPHQL_LABEL"], "Mine")
            self.assertEqual(self.settle(d, {"graphql": [other]}), (None, None))
            self.assertEqual((own["GRAPHQL_LABEL"], own["GRAPHQL_ADAPTER"], shared), ("Mine", "wiz", {}))

    def test_no_wiz_means_none(self):
        sys.path.insert(0, str(ROOT))
        from graphql_source import resolve_graphql_sources
        e = quest.Explorer(False)
        e.wiz = False
        with mock.patch.dict(os.environ, {"GRAPHQL_ENDPOINT": "https://api.example-region.app.wiz.io/graphql", "GRAPHQL_ADAPTER": "wiz"}):
            self.assertEqual(len(resolve_graphql_sources({})), 1)
            os.environ.update(e.wiz_source())
            self.assertEqual(resolve_graphql_sources({}), [])

    def test_the_sample_answers_and_holds_together(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import wiz_sample as w
        links = w.model_links()
        self.assertEqual({x for a, _, b in links for x in (a, b)}, set(w.TYPES))
        self.assertEqual(len({(a, link) for a, link, _ in links}), len(links), "a GraphQL field has one type")
        seen, todo = set(), [next(iter(w.ESTATE.by_id))]
        while todo:
            if (x := todo.pop()) not in seen:
                seen.add(x)
                todo += [b for b, _ in w.ESTATE.near[x]]
        self.assertEqual(seen, set(w.ESTATE.by_id), "an entity stands alone")
        for q in json.loads((ROOT / "data" / "wiz-queries.json").read_text()):
            code, r = w.answer(q["graphql"], q["variables"])
            found = r["data"]["graphSearch"]
            self.assertTrue(code == 200 and 3 < found["totalCount"] < 20, q["id"])
        self.assertEqual(w.answer("query A { graphSearch(query: { type: [FIREWALL], select: true, relationships: [{ negate: true, with: { type: [VIRTUAL_NETWORK] } }] }) { totalCount } }", {})[1]["data"]["graphSearch"]["totalCount"], 0)
        for where, n in (({"cvssScore": {"GREATER_THAN": 9}}, 1), ({"severity": {"NOT_EQUALS": ["HIGH"]}}, 1)):
            self.assertEqual(len([p for p in w.paths({"type": ["CVE"], "select": True, "where": where}, list(w.ESTATE.by_id))]), n, where)
        self.assertEqual(len(list(w.paths({"type": ["VIRTUAL_MACHINE"], "select": True, "where": {"accessibleFrom_internet": {"EQUALS": True}}}, list(w.ESTATE.by_id)))), 6)
        with self.assertRaises(ValueError):
            list(w.paths({"type": ["CVE"], "where": {"name": {"SOUNDS_LIKE": "x"}}}, list(w.ESTATE.by_id)))
        styles = json.loads((ROOT / "data" / "cartography_styles.json").read_text())["categories"]
        self.assertFalse([t for t in w.TYPES if t not in styles])
        self.assertEqual((w.env(1)["GRAPHQL_TOKEN"], w.env(1)["GRAPHQL_ADAPTER"]), ("", "wiz"))


class Launching(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="gx-emu-"))

    def test_the_new_page_is_used_when_it_exists(self):
        self.assertEqual(quest.emulator_page(self.dir), "/vr.html?emulate=1")
        (self.dir / "vr-next.html").write_text("")
        self.assertEqual(quest.emulator_page(self.dir), "/vr-next.html?emulate=1")

    def test_emulate_uses_no_adb_and_cleans_up(self):
        """The real command, with a stand-in explorer, Chrome, and adb."""
        for name in ("chrome", "adb"):
            exe = self.dir / name
            exe.write_text(f"#!/bin/sh\necho \"$@\" > '{self.dir}/{name}.log'\nexec sleep 60\n")
            exe.chmod(0o755)
        code = f"""
import sys; sys.path.insert(0, {str(ROOT / "tools")!r})
import quest, pathlib
quest.EMU_RUN = pathlib.Path({str(self.dir)!r}) / "run"; quest.EMU_PORT = 0
quest.emulator_files = lambda: {{}}
quest.Explorer.tend = lambda self: True
quest.Explorer.stop = lambda self: print("explorer stopped", flush=True)
sys.argv = ["quest.py", "--emulate"]; sys.exit(quest.main())
"""
        env = {**os.environ, "CHROME": str(self.dir / "chrome"), "ADB": str(self.dir / "adb")}
        first = subprocess.Popen([sys.executable, "-c", code], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        try:
            for _ in range(100):
                if (self.dir / "chrome.log").exists() and (self.dir / "chrome.log").read_text():
                    break
                time.sleep(0.1)
            asked = (self.dir / "chrome.log").read_text()
            self.assertIn("--app=http://localhost:", asked)
            self.assertIn("?emulate=1", asked)
            self.assertIn(f"--user-data-dir={self.dir}/run/chrome", asked)
            second = subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True, timeout=20)
            self.assertIn("already running", second.stderr)
        finally:
            first.send_signal(signal.SIGTERM)
            out = first.communicate(timeout=20)[0]
        self.assertEqual(first.returncode, 0, out)
        self.assertIn("explorer stopped", out)
        self.assertFalse((self.dir / "adb.log").exists(), "adb was called")

    def test_options_that_do_not_fit_are_refused(self):
        for argv in (["--emulate", "--once"], ["--emulate", "--serial", "x"], ["--no-open"]):
            with mock.patch.object(sys, "argv", ["quest.py", *argv]), mock.patch.object(sys, "stderr", io.StringIO()), self.assertRaises(SystemExit) as e:
                quest.main()
            self.assertEqual(e.exception.code, 2)


# A page with a near node, a far node, and a panel. It writes down what the controller ray hits on each press.
HARNESS = """<!doctype html><style>html,body{margin:0;height:100%}</style><canvas></canvas><button id="enter">in</button>
<script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
const r = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas') }); r.xr.enabled = true; r.xr.setReferenceSpaceType('local-floor');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), log = [], ball = new THREE.SphereGeometry(0.03);
const add = (name, geometry, x, y, z) => { const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()); m.name = name; m.position.set(x, y, z); scene.add(m); return m; };
const nodes = [add('near', ball, -0.2, 1.7, -0.9), add('far', ball, 0.4, 1.8, -3), add('behind', ball, -0.1, 1.55, -2)];
const panel = add('panel', new THREE.PlaneGeometry(0.4, 0.3), 0.6, 1.4, -1.1), cast = new THREE.Raycaster();
const label = add('label', new THREE.PlaneGeometry(0.3, 0.1), 0.2, 1.71, -1); label.material.depthTest = false;
window.__vr = { ready: true, presenting: false, log, S: { nodes, links: [], radius: nodes.map(() => 0.03) }, world: i => nodes[i].getWorldPosition(new THREE.Vector3()), stick: 0,
  at: name => scene.getObjectByName(name).position.toArray() };
for (const i of [0, 1]) {
  const c = r.xr.getController(i); let source = null; scene.add(c); c.addEventListener('connected', e => { source = e.data; });
  c.addEventListener('selectstart', () => {
    cast.ray.origin.setFromMatrixPosition(c.matrixWorld); cast.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld);
    log.push([source.handedness, source.hand ? 'pinch' : 'trigger', cast.intersectObjects([...nodes, panel], false)[0]?.object.name || null]);
  });
  c.addEventListener('squeezestart', () => log.push([source.handedness, 'grip'])); c.addEventListener('selectend', () => log.push([source.handedness, 'up']));
}
r.setAnimationLoop(() => { for (const s of r.xr.getSession()?.inputSources || []) __vr.stick += s.gamepad?.axes[3] || 0; r.render(scene, camera); });
window.enterVR = async () => { const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
  s.addEventListener('end', () => { __vr.presenting = false; }); await r.xr.setSession(s); __vr.presenting = true; };
</script>"""


class StaticFiles(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = self.path.split("?")[0]
        f = ROOT / "static" / path.lstrip("/")
        body = HARNESS.encode() if path == "/harness.html" else f.read_bytes() if f.is_file() else b""
        self.send_response(200 if body else 404)
        self.send_header("Content-Type", mimetypes.guess_type(path)[0] or "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class EmulatorPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = quest.EMU_FILES["iwer.min.js"]
        kept = quest.EMU_CACHE / spec["cache"]
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            raise unittest.SkipTest("Playwright is not installed") from None
        if not kept.is_file() or not quest.verified(kept.read_bytes(), spec["sha256"]):
            raise unittest.SkipTest("IWER is not in .cache/test-deps")
        kind = type("PageGate", (quest.EmulatorGate,), {"files": {"iwer.min.js": kept.read_bytes()}})
        up, gate = quest.LocalServer(("127.0.0.1", 0), StaticFiles), quest.LocalServer(("127.0.0.1", 0), kind)
        kind.upstream = up.server_port
        for s in (up, gate):
            threading.Thread(target=s.serve_forever, daemon=True).start()
        cls.url = f"http://localhost:{gate.server_port}/harness.html"
        cls.play = sync_playwright().start()
        cls.addClassCleanup(cls.play.stop)
        cls.browser = cls.play.chromium.launch(headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.pg = self.browser.new_page(viewport={"width": 960, "height": 600}, device_scale_factor=2)
        self.addCleanup(self.pg.close)
        self.errors = []
        self.pg.on("pageerror", lambda e: self.errors.append(str(e)))

    def until(self, js, arg=None):
        self.pg.wait_for_function(js, arg=arg, polling=50, timeout=20000)

    def frames(self, n=6):
        self.until("f => __emulate.state.frames >= f", self.pg.evaluate("__emulate.state.frames") + n)

    def enter(self):
        self.pg.goto(self.url + "?emulate=1")
        self.until("window.__emulate && !document.querySelector('.emu-card .go').disabled")
        self.pg.locator(".emu-card .go").click()
        self.until("__vr.presenting && document.fullscreenElement")
        self.frames()

    def over(self, name):
        """Put the mouse where the thing is drawn. The projection here is separate from the one in emulate.js."""
        x, y = self.pg.evaluate("""async name => { const T = await import('three'), d = __emulate.device, a = innerWidth / innerHeight * (d.stereoEnabled ? .5 : 1);
          const c = new T.PerspectiveCamera(d.fovy * 180 / Math.PI, a, .1, 50); c.position.copy(d.position); c.quaternion.copy(d.quaternion); c.updateMatrixWorld();
          const v = new T.Vector3(...__vr.at(name)).project(c), half = d.stereoEnabled ? .5 : 1; return [(v.x + 1) / 2 * innerWidth * half, (1 - v.y) / 2 * innerHeight]; }""", name)
        self.pg.mouse.move(x, y)

    def click(self, name):
        self.pg.evaluate("__vr.log.length = 0")
        self.over(name)
        self.pg.mouse.down()          # down and up before the next frame: neither may be lost
        self.pg.mouse.up()
        self.until("__vr.log.some(l => l[1] === 'up')")
        return self.pg.evaluate("__vr.log[0]")

    def test_the_ray_lands_on_what_is_under_the_cursor(self):
        self.enter()
        for name in ("near", "far", "panel", "behind", "near"):
            self.assertEqual(self.click(name), ["right", "trigger", name])
        self.pg.keyboard.press("v")
        self.frames()
        self.assertEqual(self.click("near"), ["right", "trigger", "near"])
        self.pg.keyboard.press("v")
        self.pg.keyboard.press("f")
        self.frames()
        self.assertEqual(self.click("far"), ["right", "pinch", "far"])
        self.assertEqual(self.errors, [])

    def test_keys_wheel_and_leaving(self):
        self.enter()
        self.assertEqual(self.pg.evaluate("[__emulate.device.appCanvas.width, __emulate.device.appCanvas.height]"), [1920, 1200])
        self.pg.evaluate("document.exitFullscreen()")            # Escape: the session goes on in the window
        self.until("!document.fullscreenElement")
        self.pg.set_viewport_size({"width": 800, "height": 600})
        self.frames()
        self.assertEqual(self.pg.evaluate("[__emulate.device.appCanvas.width, __emulate.device.appCanvas.height]"), [1600, 1200])
        self.pg.mouse.move(400, 300)
        self.pg.keyboard.down("Shift")
        self.until("__vr.log.length === 1")
        self.pg.keyboard.up("Shift")
        self.frames()
        self.pg.keyboard.down("Space")
        self.until("__vr.log.length === 3")
        self.pg.keyboard.up("Space")
        self.assertEqual(sorted(self.pg.evaluate("__vr.log")), [["left", "grip"], ["right", "grip"], ["right", "grip"]])
        self.pg.mouse.wheel(0, 200)
        self.until("__vr.stick > 0 && __emulate.state.wheel[1] === 0")
        z = self.pg.evaluate("__emulate.device.position.z")
        self.pg.keyboard.down("w")
        self.until("z => __emulate.device.position.z < z - 0.05", z)
        self.pg.evaluate("dispatchEvent(new Event('blur'))")     # the key came up in another window
        self.assertEqual(self.pg.evaluate("__emulate.state.keys.size"), 0)
        self.pg.keyboard.press("h")
        self.assertTrue(self.pg.locator(".emu-help").is_visible())
        self.pg.evaluate("__emulate.state.session.end()")
        self.until("!__vr.presenting && !document.fullscreenElement")
        self.assertTrue(self.pg.locator(".emu-card").is_visible())
        self.assertEqual(self.errors, [])

    def test_the_page_without_the_parameter_is_untouched(self):
        self.pg.goto(self.url)
        self.until("window.__vr?.ready")
        self.assertFalse(self.pg.evaluate("'IWER' in window || '__emulate' in window"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
