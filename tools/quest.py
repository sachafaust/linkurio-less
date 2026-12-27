#!/usr/bin/env python3
"""Put the explorer on a Meta Quest that is plugged into this Mac.

    .venv/bin/python tools/quest.py            # keep running; open the page when the headset wakes
    .venv/bin/python tools/quest.py --once     # exit after the page is on screen
    .venv/bin/python tools/quest.py --emulate  # no headset: an emulated Quest 2 in Chrome, mouse and keyboard

The headset needs Developer Mode and "Allow USB debugging". The page then opens at
http://localhost:8744/vr-next.html in Quest Browser, and one trigger press or pinch enters VR.

How it is wired:
  Quest Browser -> adb reverse -> a small gate in this process -> its own server.py -> Neo4j
Everything on this machine listens on 127.0.0.1. The gate passes only the page files and the
read endpoints, so nothing on the headset can change .env, the budget, the cache, or saved queries.
The server it starts keeps its settings in .run/quest/, apart from your own gx.local.json.

If the local gx-neo4j container is stopped, this starts it. It never creates, wipes, or seeds one.
The page also gets a Wiz source to switch to: the connection you saved on this machine, or, when there is
none, the made-up estate of tools/wiz_sample.py, which this process serves. --no-wiz leaves it out.
It keeps the Mac from idle sleep while it runs. Ctrl+C undoes the port mapping and
stops what this process started. The adb daemon stays, as it does after any adb command.

--emulate never calls adb. It has its own explorer, gate, and folder (.run/quest-emulator/), so it runs
beside a launcher that serves a real headset. The emulated headset is IWER, the runtime behind Meta's
Immersive Web Emulator. It is fetched once from the npm registry into .cache/test-deps/ and checked
against a pinned hash on every start. It opens in a Chrome window with a profile of its own, so no
extension and no open tab is touched.
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import http.client
import io
import json
import os
import shutil
import signal
import socket
import socketserver
import subprocess
import sys
import tarfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent.parent
RUN = ROOT / ".run" / "quest"
PAGE_PORT = 8744            # the port on the headset. The gate's port on this machine may differ.
PAGE = "/vr-next.html?quest=1"
CHANGES = "&changes=1"      # tells the page to offer what --allow-changes lets through. The gate decides
CONTAINER = "gx-neo4j"
BODY_LIMIT = 1024 * 1024
SHOT_LIMIT = 24 * 1024 * 1024   # a screenshot of 1920 pixels is 1 to 4 MB
SHOTS = Path.home() / "Pictures" / "Linkurio-Less"
SHOTS_KEPT = 1000            # a page that goes wrong cannot fill the disk
STATIC_SUFFIXES = (".html", ".js", ".css", ".png", ".jpg", ".ttf", ".mp4")
READ_GET = {"/api/status", "/api/sources", "/api/schema", "/api/cache", "/api/styles", "/api/queries", "/api/search"}
READ_POST = {"/api/cypher", "/api/graphql", "/api/expand", "/api/neighbors", "/api/nodes", "/api/edges-between"}
# Only with --allow-changes. /api/connection is in no list: addresses and passwords are typed on this machine.
CHANGE_GET = {"/api/diagnostics"}
CHANGE_POST = {"/api/source", "/api/cache/refresh", "/api/cache/clear", "/api/budget", "/api/budget/suggest", "/api/budget/refine",
               "/api/queries", "/api/queries/validate", "/api/queries/import", "/api/queries/restore-builtins"}
QUERY = "/api/queries/"
# Python's HTTPServer looks up the name of 127.0.0.1 before it listens. On some networks that takes minutes.
START = ("import runpy, socket, sys; socket.getfqdn = lambda name='': name or 'localhost'; "
         "sys.argv = sys.argv[1:]; sys.path.insert(0, sys.argv[0].rpartition('/')[0]); runpy.run_path(sys.argv[0], run_name='__main__')")
EMU_RUN = ROOT / ".run" / "quest-emulator"
EMU_PORT = 8745             # another free port is used when this one is taken
EMU_CACHE = ROOT / ".cache" / "test-deps"
PACKAGE_LIMIT = 8 * 1024 * 1024
# path under /emulator/ -> package file, the file in it, the name in the cache, and the sha256 of both
EMU_FILES = {
    "iwer.min.js": {
        "url": "https://registry.npmjs.org/iwer/-/iwer-2.10.0.tgz", "member": "package/build/iwer.min.js", "cache": "iwer-2.10.0.min.js",
        "tgz": "2715c7156d1c250f66f4ced672f269943a3cb4be20cfdcc2ba43ad1c89939fc3",
        "sha256": "fa686037e908e1434cb24db9d9a1facf56018f0f2e3acab8438dd0779786c1f7"},
    "iwer-devui.min.js": {
        "url": "https://registry.npmjs.org/@iwer/devui/-/devui-2.10.0.tgz", "member": "package/build/iwer-devui.min.js", "cache": "iwer-devui-2.10.0.min.js",
        "tgz": "30c6b3cb95d59e98edfb8a0af2e9297afe4a5057c9c2b21d98ea34c208d83ef4",
        "sha256": "17bb7650b16ec0d8ee230623a5bc967682e1c9cb990f26f3f8f4a30b74b42452"},
}
OPEN_RETRIES = (0, 12, 30, 60)   # seconds after waking. A panel opened too early can be lost behind the shell.


def say(message):
    print(time.strftime("[%H:%M:%S] ") + message, flush=True)


def find(name, *places):
    """A tool on PATH, or where it usually lives when PATH is short."""
    return shutil.which(name) or next((p for p in places if os.access(p, os.X_OK)), None)


def allowed(method, target, changes=False):
    """True when the headset may send this request. changes: the wearer may also change queries and settings here."""
    u = urlsplit(target)
    if u.netloc or ".." in u.path or "%" in u.path or "\\" in u.path:
        return False
    if changes and (method == "GET" and u.path in CHANGE_GET or method == "POST" and u.path in CHANGE_POST):
        return True
    if changes and method in ("PUT", "DELETE"):
        return u.path.startswith(QUERY) and len(u.path) > len(QUERY) and "/" not in u.path[len(QUERY):]
    if method == "GET":
        if u.path in READ_GET:
            return "refresh" not in parse_qs(u.query, keep_blank_values=True)
        return u.path == "/" or (not u.path.startswith("/api") and u.path.endswith(STATIC_SUFFIXES))
    return method == "POST" and u.path in READ_POST


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        # HTTPServer looks up the name of 127.0.0.1 here, which can take 30 s on some networks.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


def page_version(root=None):
    """Changes when a file of the VR page does. An open page that sees a new one twice loads again. None when a file goes away while it is read."""
    root = Path(root or ROOT / "static")
    try:
        files = [root / "vr-next.html", *sorted((root / "vr").rglob("*"))]
        marks = [(f.relative_to(root).as_posix(), hashlib.sha256(f.read_bytes()).hexdigest()) for f in files if f.is_file()]
    except OSError:
        return None
    return hashlib.sha256(json.dumps(marks).encode()).hexdigest()[:16]


def keep_shot(folder, data, now=None):
    """Writes a screenshot under a name of our own and gives that name. None: the folder is full, or it cannot be written."""
    folder, stem = Path(folder), time.strftime("screenshot-%Y-%m-%d-%H-%M-%S", time.localtime(now))
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if sum(1 for _ in folder.glob("screenshot-*.png")) >= SHOTS_KEPT:
            return None
        for n in range(1, 100):
            path = folder / f"{stem}{'' if n == 1 else f'-{n}'}.png"
            try:
                with open(path, "xb") as f:      # never over one that is there
                    f.write(data)
                return path.name
            except FileExistsError:
                continue
    except OSError:
        return None
    return None


class Gate(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    upstream = None      # port of our server.py
    seen = {}            # the last ping from the page
    changes = False      # --allow-changes
    shots = SHOTS        # where screenshots go

    def log_message(self, *_):
        pass

    def answer(self, code, body, ctype="application/json", extra=()):
        self.send_response(code)
        for name, value in extra:
            self.send_header(name, value)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def refuse(self, code, message):
        self.close_connection = True
        self.answer(code, json.dumps({"error": message}).encode())

    def own(self):
        """Answer a request that this process serves itself. True when it did."""
        return False

    def deliver(self, code, data, ctype, extra=()):
        self.answer(code, data, ctype, extra)

    def handle_any(self):
        host = (self.headers.get("Host") or "").lower()
        if host.rsplit(":", 1)[0] not in ("localhost", "127.0.0.1"):
            return self.refuse(403, "This address is not allowed.")
        raw, shot = self.headers.get("Content-Length") or "0", self.command == "POST" and self.path == "/quest/shot"
        if shot and urlsplit(self.headers.get("Origin") or "").netloc.lower() != host:
            return self.refuse(403, "A request from another site is refused.")
        if self.headers.get("Transfer-Encoding") or not raw.isdigit() or int(raw) > (SHOT_LIMIT if shot else BODY_LIMIT):
            return self.refuse(413, "The request body is not accepted.")
        body = self.rfile.read(int(raw))
        if self.command == "POST" and self.path == "/quest/ping":
            origin = self.headers.get("Origin")
            if origin and urlsplit(origin).netloc.lower() != host:
                return self.refuse(403, "A request from another site is refused.")
            try:
                ping = json.loads(body)
            except ValueError:
                return self.refuse(400, "Not JSON.")
            if isinstance(ping, dict):
                type(self).seen = {**ping, "at": time.time()}
            return self.answer(200, json.dumps({"version": page_version()}).encode())
        if shot:
            if self.headers.get("Content-Type") != "image/png" or not body.startswith(b"\x89PNG\r\n\x1a\n"):
                return self.refuse(400, "Not a picture.")
            name = keep_shot(self.shots, body)
            if not name:
                return self.refuse(507, f"The picture could not be written to {'/'.join(Path(self.shots).parts[-2:])}.")
            say(f"Screenshot: {self.shots}/{name}")
            return self.answer(200, json.dumps({"name": name, "folder": "/".join(Path(self.shots).parts[-2:])}).encode())
        if self.own():
            return None
        if not allowed(self.command, self.path, self.changes):
            return self.refuse(403, "The headset can only read.")
        conn = http.client.HTTPConnection("127.0.0.1", self.upstream, timeout=90)
        try:
            keep = {k: v for k in ("Host", "Origin", "Content-Type", "Range") if (v := self.headers.get(k))}
            conn.request(self.command, self.path, body=None if self.command == "GET" else body, headers=keep)
            r = conn.getresponse()
            data = r.read()
            code, ctype = r.status, r.getheader("Content-Type") or "application/octet-stream"
            extra = [(k, v) for k in ("Accept-Ranges", "Content-Range") if (v := r.getheader(k))]
        except OSError:
            return self.refuse(502, "The explorer is starting.")
        finally:
            conn.close()
        self.deliver(code, data, ctype, extra)

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = handle_any


class EmulatorGate(Gate):
    """The same gate, plus the emulator's own files. A real headset never gets these."""
    seen = {}
    files = {}           # path under /emulator/ -> bytes that matched their pinned hash

    def own(self):
        path = urlsplit(self.path).path
        if self.command != "GET" or not path.startswith("/emulator/"):
            return False
        data = self.files.get(path[len("/emulator/"):])
        if data is None:
            self.refuse(404, "The emulator does not have this file.")
        else:
            self.answer(200, data, "text/javascript; charset=utf-8")
        return True

    def deliver(self, code, data, ctype, extra=()):
        """A VR page that does not load the emulator by itself gets it here."""
        u = urlsplit(self.path)
        if code == 200 and u.path.endswith(".html") and "emulate" in parse_qs(u.query, keep_blank_values=True) and b"emulate.js" not in data:
            data = data.replace(b'<script type="module"', b'<script src="/emulator/iwer.min.js"></script>\n'
                                b'<script type="module" src="/vr/emulate.js"></script>\n<script type="module"', 1)
        self.answer(code, data, ctype, extra)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def port_open(host, port):
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex((host, port)) == 0


def wiz_env(changes=False):
    """What server.py needs for its Wiz source. {} when it finds the connection by itself, None when there is no connection."""
    sys.path.insert(0, str(ROOT))
    from graphql_source import load_graphql_env, sources_from_config
    load_graphql_env()
    if (os.environ.get("GRAPHQL_ENDPOINT") or "").strip():
        return {}
    try:
        saved = sources_from_config(json.loads(Path(os.environ.get("GX_CONFIG") or ROOT / "gx.local.json").read_text(encoding="utf-8")))
    except (OSError, ValueError):
        saved = []
    first = next((s for s in saved if s.get("adapter") == "wiz"), None)
    if not first:
        return None
    if changes:      # the server reads that file itself
        return {}
    return {"GRAPHQL_" + k.upper(): str(first[k]) for k in ("endpoint", "id", "label", "adapter", "token_env", "project_id") if first.get(k)}


def serve_wiz_sample():
    """Starts the made-up estate on this machine and gives its settings for server.py."""
    sys.path.insert(0, str(ROOT / "tools"))
    import wiz_sample
    # The same port each time, so that the server finds the data schema it saved.
    server = LocalServer(("127.0.0.1", 0 if port_open("127.0.0.1", wiz_sample.PORT) else wiz_sample.PORT), wiz_sample.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return wiz_sample.env(server.server_port)


class Explorer:
    """Our own server.py, checked against the sample data."""
    wiz = True           # --no-wiz
    wiz_settings = None

    def __init__(self, any_data, run=RUN, gate=Gate):
        self.any_data, self.proc, self.port, self.starts, self.log = any_data, None, free_port(), 0, None
        self.run_dir, self.gate = run, gate
        self.healthy, self.next_check = False, 0

    def neo4j_up(self):
        """Start the stopped sample container when Neo4j is the local one. Never create or change data."""
        sys.path.insert(0, str(ROOT))
        from neo4j_env import load_credential_env
        load_credential_env()
        u = urlsplit(os.environ.get("NEO4J_URI") or "bolt://127.0.0.1:7687")
        host, port = u.hostname or "127.0.0.1", u.port or 7687
        if host not in ("127.0.0.1", "localhost", "::1") or port_open("127.0.0.1", port):
            return True
        docker = find("docker", "/usr/local/bin/docker", "/opt/homebrew/bin/docker", os.path.expanduser("~/.docker/bin/docker"))
        if not docker:
            say("Neo4j is not running and Docker was not found.")
            return False
        run = lambda *a, t=30: subprocess.run([docker, *a], capture_output=True, text=True, timeout=t)  # noqa: E731
        try:
            if run("info").returncode:
                say("Starting Docker Desktop…")
                run("desktop", "start", "--timeout", "120", t=150)
                if run("info").returncode:
                    say("Docker is not running. Open Docker Desktop.")
                    return False
            if run("inspect", CONTAINER).returncode:
                say(f"There is no {CONTAINER} container. Run `python3 run_local.py` once to create it with the sample data.")
                return False
            say(f"Starting {CONTAINER}…")
            run("start", CONTAINER, t=60)
        except subprocess.TimeoutExpired:
            say("Docker did not answer in time.")
            return False
        for _ in range(60):
            if port_open("127.0.0.1", port):
                return True
            time.sleep(2)
        return False

    @staticmethod
    def neo4j_listening():
        u = urlsplit(os.environ.get("NEO4J_URI") or "bolt://127.0.0.1:7687")
        return u.hostname not in ("127.0.0.1", "localhost", None) or port_open("127.0.0.1", u.port or 7687)

    def start(self):
        self.run_dir.mkdir(parents=True, exist_ok=True)
        self.log = open(self.run_dir / "server.log", "w", encoding="utf-8")
        env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(self.port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
               "GX_CONFIG": str(self.run_dir / "gx.local.json"), "GX_CACHE_DIR": str(self.run_dir / "cache")}
        env.pop("GX_QUERIES", None)
        env.setdefault("NEO4J_LABEL", "Cartography")
        env.update(self.wiz_source())
        if self.gate.changes:  # the same queries, settings and cache as the 2D explorer
            env.pop("GX_CONFIG"), env.pop("GX_CACHE_DIR")
            env.update({k: os.environ[k] for k in ("GX_CONFIG", "GX_CACHE_DIR", "GX_QUERIES") if k in os.environ})
        self.starts += 1
        # Its own session, so Ctrl+C reaches this process first.
        self.proc = subprocess.Popen([sys.executable, "-c", START, str(ROOT / "server.py")], env=env, cwd=ROOT,
                                     stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True)
        self.gate.upstream = self.port

    def wiz_source(self):
        if not self.wiz:
            return {"GX_NO_GRAPHQL": "1"}
        if self.wiz_settings is None:
            found = wiz_env(self.gate.changes)
            if found is None:
                say("There is no Wiz connection on this machine, so Wiz shows placeholder data, which is made up.")
            else:
                say("The page can switch to the connection saved on this machine.")
            self.wiz_settings = serve_wiz_sample() if found is None else found
        return self.wiz_settings

    def ask(self, query):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=75)
        try:
            conn.request("POST", "/api/cypher", json.dumps({"query": query}), {"Content-Type": "application/json"})
            return json.loads(conn.getresponse().read())
        finally:
            conn.close()

    def alive(self):
        return self.proc is not None and self.proc.poll() is None

    def ready(self):
        """True when the server answers with the sample graph."""
        for _ in range(120):
            if not self.alive():
                return False
            if port_open("127.0.0.1", self.port):
                break
            time.sleep(1)
        try:
            r = self.ask("MATCH (a:AWSAccount {id:'000000000000'}) RETURN a")
        except (OSError, ValueError, http.client.HTTPException):
            return False
        if r.get("error"):
            say("Neo4j does not answer yet.")
            return False
        if not r.get("nodes") and not self.any_data:
            sys.exit("This Neo4j does not hold the sample data, so it stays off the headset. --any-data opens it anyway.")
        return True

    def tend(self):
        """Start, check, and restart the server. True while it answers with the graph."""
        now = time.time()
        if self.healthy and now >= self.next_check:  # Docker can be stopped, or restarted by an update, hours later
            self.healthy, self.next_check = self.neo4j_listening(), now + 15
            if not self.healthy:
                say("Neo4j stopped.")
                self.next_check = now
        if not self.alive() or (not self.healthy and now >= self.next_check):
            self.healthy = False
            if self.neo4j_up():
                if not self.alive():
                    if self.starts >= 5:
                        sys.exit(f"The explorer keeps stopping. See {self.run_dir / 'server.log'}")
                    say("Starting the explorer…")
                    self.start()
                self.healthy = self.ready()
                if self.healthy:
                    say("The explorer is up with the sample graph.")
            self.next_check = time.time() + 10
        return self.healthy

    def stop(self):
        if self.alive():
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()


class Headset:
    def __init__(self, adb, serial, gate_port, note=None):
        self.adb, self.wanted, self.gate_port = adb, serial, gate_port
        self.serial, self.mapped, self.refused = None, False, False
        self.note = Path(note) if note else None   # the last gate port we mapped

    def run(self, *args, serial=True):
        cmd = [self.adb, *(["-s", self.serial] if serial else []), *args]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
            return r.returncode == 0, (r.stdout + r.stderr).strip()
        except subprocess.TimeoutExpired:
            return False, "timeout"

    def state(self):
        """absent, unauthorized, offline, several, booting, asleep, or awake."""
        _, out = self.run("devices", "-l", serial=False)
        rows = [line.split() for line in out.splitlines()[1:] if len(line.split()) > 1 and not line.startswith("*")]
        if self.wanted:
            rows = [r for r in rows if r[0] == self.wanted]
        quests = [r for r in rows if any(p.startswith("model:Quest") for p in r)]
        # Without --serial, a phone that happens to be charging here is not the headset.
        rows = quests or (rows if self.wanted else [r for r in rows if r[1] != "device"])
        if not rows:
            self.serial, self.mapped = None, False
            return "absent"
        if len(rows) > 1:
            return "several"
        if rows[0][1] != "device":
            self.mapped = False
            return "unauthorized" if rows[0][1] == "unauthorized" else "offline"
        self.serial = rows[0][0]
        if self.run("shell", "getprop", "sys.boot_completed")[1] != "1":
            return "booting"
        return "awake" if "mWakefulness=Awake" in self.run("shell", "dumpsys", "power")[1] else "asleep"

    def link(self):
        """Map the headset's localhost:8744 to the gate. Another program's mapping is left alone."""
        ours = f"tcp:{PAGE_PORT} tcp:{self.gate_port}"
        listed = self.run("reverse", "--list")[1]
        if ours in listed:
            self.mapped = True
            return True
        old = next((p[-1] for p in (line.split() for line in listed.splitlines()) if len(p) > 1 and p[-2] == f"tcp:{PAGE_PORT}"), None)
        if old and self.note and self.note.is_file() and old == f"tcp:{self.note.read_text().strip()}":
            self.run("reverse", "--remove", f"tcp:{PAGE_PORT}")   # left by an earlier run that was killed
        elif old:
            if not self.refused:
                self.refused = True
                message = f"Port {PAGE_PORT} on the headset is already mapped by something else. Remove it with: adb reverse --remove tcp:{PAGE_PORT}"
                say(message)
                notify(message)
            return False
        self.refused = False
        ok, out = self.run("reverse", "--no-rebind", f"tcp:{PAGE_PORT}", f"tcp:{self.gate_port}")
        self.mapped = ok
        if ok and self.note:
            self.note.write_text(str(self.gate_port))
        if not ok:
            say(f"adb reverse failed: {out}")
        return ok

    def open_page(self):
        url = f"http://localhost:{PAGE_PORT}{PAGE}"
        ok, out = self.run("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url, "com.oculus.browser")
        if ok and "Error" not in out:
            return True
        ok, out = self.run("shell", "am", "start", "-a", "android.intent.action.VIEW", "-n", "com.oculus.vrshell/.MainActivity",
                           "-d", "systemux://browser", "-e", "uri", url)
        if not ok or "Error" in out:
            say(f"Quest Browser did not open: {out[:200]}")
        return ok

    def unlink(self):
        if self.serial and self.mapped:
            self.run("reverse", "--remove", f"tcp:{PAGE_PORT}")


HELP = {
    "absent": "No headset on adb. Plug it in with a data cable, and turn on Developer Mode in the Meta Horizon phone app "
              "(headset > Headset Settings > Developer Mode). If it is on already, restart the headset.",
    "unauthorized": "Put the headset on and choose \"Always allow from this computer\".",
    "offline": "The headset is offline. Unplug the cable and plug it in again.",
    "several": "More than one Android device is connected. Name one with --serial.",
    "booting": "The headset is starting.",
    "asleep": "The headset is connected and asleep. The page opens when it wakes.",
    "awake": "The headset is awake.",
}


def notify(message):
    """Say it on the Mac too: the person who must act may not be looking at this terminal."""
    if sys.platform == "darwin":
        subprocess.run(["osascript", "-e", "on run a", "-e", 'display notification (item 1 of a) with title "Quest explorer"',
                        "-e", "end run", message], capture_output=True, check=False)


class Opener:
    """Opens the page once per wake, and again only while the page has not been on screen."""

    def __init__(self):
        self.woke, self.tries, self.done = None, 0, False

    def sleep(self):
        self.woke, self.tries, self.done = None, 0, False

    def due(self, now, ping):
        """True when the page should be opened now."""
        if self.woke is None:
            # A page that is still open pings within a few seconds of waking, so give it that chance.
            self.woke = now + (6 if ping.get("at") else 0)
        if ping.get("at", 0) >= self.woke - 6 and ping.get("visible"):
            self.done = True
        if self.done or self.tries >= len(OPEN_RETRIES) or now < self.woke + OPEN_RETRIES[self.tries]:
            return False
        self.tries += 1
        return True


# ---------- the emulated headset -----------------------------------------------------------

def verified(data, sha256):
    return hashlib.sha256(data).hexdigest() == sha256


def fetch_emulator(name, cache=EMU_CACHE, opener=urllib.request.urlopen):
    """The bytes of one emulator file. From the cache when its hash is right, else from the npm registry."""
    spec = EMU_FILES[name]
    kept = Path(cache) / spec["cache"]
    if kept.is_file() and verified(data := kept.read_bytes(), spec["sha256"]):
        return data
    say(f"Fetching {spec['url']}")
    with opener(spec["url"], timeout=60) as r:
        package = r.read(PACKAGE_LIMIT + 1)
    if len(package) > PACKAGE_LIMIT or not verified(package, spec["tgz"]):
        raise ValueError(f"{spec['url']} is not the pinned package")
    # Only the one named file is read, into memory. Nothing in the archive can choose a path.
    with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as tar:
        member = tar.getmember(spec["member"])
        if not member.isfile() or member.size > PACKAGE_LIMIT:
            raise ValueError(f"{spec['member']} is not a plain file")
        data = tar.extractfile(member).read()
    if not verified(data, spec["sha256"]):
        raise ValueError(f"{spec['member']} does not match its pinned hash")
    kept.parent.mkdir(parents=True, exist_ok=True)
    part = kept.with_name(f"{kept.name}.{os.getpid()}.tmp")
    part.write_bytes(data)
    part.replace(kept)
    return data


def emulator_files(cache=EMU_CACHE, opener=urllib.request.urlopen):
    """Every emulator file. The page works without the developer panel, but not without the runtime."""
    files = {}
    for name in EMU_FILES:
        try:
            files[name] = fetch_emulator(name, cache, opener)
        except (OSError, ValueError, KeyError, tarfile.TarError) as e:
            if name == "iwer.min.js":
                sys.exit(f"The headset emulator could not be fetched: {e}\n"
                         "By hand: npm pack iwer@2.10.0 && tar xzf iwer-2.10.0.tgz\n"
                         "         mkdir -p .cache/test-deps && cp package/build/iwer.min.js .cache/test-deps/iwer-2.10.0.min.js")
            say(f"The developer panel is not available: {e}")
    return files


def emulator_page(static=ROOT / "static"):
    return ("/vr-next.html" if (static / "vr-next.html").is_file() else "/vr.html") + "?emulate=1" + (CHANGES if EmulatorGate.changes else "")


def open_chrome(url, profile):
    """A Chrome window without tabs, on its own profile. Returns its process, or None when the default browser took the page."""
    chrome = os.environ.get("CHROME") or find("google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                                              os.path.expanduser("~/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"))
    if not chrome:
        import webbrowser
        say("Chrome was not found. Opening the default browser.")
        webbrowser.open(url)
        return None
    return subprocess.Popen([chrome, f"--app={url}", f"--user-data-dir={profile}", "--no-first-run", "--no-default-browser-check",
                             "--start-maximized"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def take_lock(run, message):
    run.mkdir(parents=True, exist_ok=True)
    lock = open(run / "lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        sys.exit(message)
    return lock


def stop_on_signals():
    def stop(*_):
        raise KeyboardInterrupt
    for sig in (signal.SIGTERM, signal.SIGHUP):
        if signal.getsignal(sig) is not signal.SIG_IGN:   # nohup must keep working
            signal.signal(sig, stop)


def ignore_signals():
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, signal.SIG_IGN)   # a second Ctrl+C must not leave server.py behind


def emulate(args):
    lock = take_lock(EMU_RUN, "tools/quest.py --emulate is already running.")
    stop_on_signals()
    gate = chrome = None
    explorer = Explorer(args.any_data, EMU_RUN, EmulatorGate)
    try:
        EmulatorGate.files = emulator_files()
        gate = LocalServer(("127.0.0.1", 0 if port_open("127.0.0.1", EMU_PORT) else EMU_PORT), EmulatorGate)
        threading.Thread(target=gate.serve_forever, daemon=True).start()
        url, opened = f"http://localhost:{gate.server_port}{emulator_page()}", False
        while True:
            if explorer.tend() and not opened:
                opened = True
                say(f"Emulated Quest 2: {url}")
                if not args.no_open:
                    chrome = open_chrome(url, EMU_RUN / "chrome")
                say("Press the button on the page to step inside. H shows the keys. Ctrl+C here stops it.")
            time.sleep(2)
    except KeyboardInterrupt:
        say("Stopping.")
    finally:
        ignore_signals()
        explorer.stop()
        if chrome is not None and chrome.poll() is None:
            chrome.terminate()
        if gate is not None:
            gate.shutdown()
        lock.close()
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--serial", help="the adb serial, when several devices are connected")
    ap.add_argument("--once", action="store_true", help="exit once the page is on screen")
    ap.add_argument("--any-data", action="store_true", help="also show a Neo4j that does not hold the sample graph")
    ap.add_argument("--no-wiz", action="store_true", help="show Neo4j only")
    ap.add_argument("--allow-changes", action="store_true",
                    help="let the headset save, edit and delete queries, refresh the cache, save the budget and read diagnostics")
    ap.add_argument("--emulate", action="store_true", help="no headset: open an emulated Quest 2 in Chrome")
    ap.add_argument("--no-open", action="store_true", help="with --emulate: print the address and open no window")
    args = ap.parse_args()
    Explorer.wiz = not args.no_wiz
    if args.allow_changes:
        global PAGE
        Gate.changes, PAGE = True, PAGE + CHANGES
        say("The headset may change saved queries and settings on this machine. Passwords and addresses stay here.")
    if args.emulate:
        if args.serial or args.once:
            ap.error("--emulate has no headset, so --serial and --once do not apply")
        return emulate(args)
    if args.no_open:
        ap.error("--no-open goes with --emulate")
    adb = os.environ.get("ADB") or find("adb", "/opt/homebrew/bin/adb", "/usr/local/bin/adb",
                                        os.path.expanduser("~/Library/Android/sdk/platform-tools/adb"))
    if not adb:
        sys.exit("adb is missing. On macOS: brew install --cask android-platform-tools")
    lock = take_lock(RUN, "tools/quest.py is already running.")   # held until this process ends
    stop_on_signals()
    gate = LocalServer(("127.0.0.1", 0), Gate)
    threading.Thread(target=gate.serve_forever, daemon=True).start()
    explorer, headset, opener = Explorer(args.any_data), Headset(adb, args.serial, gate.server_port, RUN / "gate-port"), Opener()
    say(f"Gate on http://127.0.0.1:{gate.server_port}{PAGE}")
    # -w ends it with this process. Overnight the headset may reboot, so one missed poll must not let the Mac sleep.
    awake = subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())]) if sys.platform == "darwin" else None
    last, shown = None, None
    try:
        while True:
            healthy = explorer.tend()
            state = headset.state()
            if state != last:
                say(HELP[state])
                if state in ("unauthorized", "several", "offline") or (state == "absent" and last is None):
                    notify(HELP[state])
                last = state
            if state in ("asleep", "awake"):
                linked = headset.link()
                if state == "asleep":
                    opener.sleep()
                elif linked and healthy and opener.due(time.time(), Gate.seen):
                    say("Opening the page on the headset.")
                    headset.open_page()
            else:
                opener.sleep()
            ping = Gate.seen if time.time() - Gate.seen.get("at", 0) < 10 else {}
            view = "in VR" if ping.get("presenting") else "on screen" if ping.get("visible") else "open, not visible" if ping else "closed"
            if view != shown:
                extra = f" ({ping.get('nodes')} nodes)" if ping else ""
                say(f"Page: {view}{extra}")
                shown = view
            if ping:
                (RUN / "last-ping.json").write_text(json.dumps(ping))
            if args.once and view in ("on screen", "in VR") and ping.get("ready"):
                return 0
            time.sleep(2)
    except KeyboardInterrupt:
        say("Stopping.")
    finally:
        ignore_signals()
        explorer.stop()
        headset.unlink()
        if awake is not None:
            awake.terminate()
        gate.shutdown()
        lock.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
