"""One result for each P row of the VR parity spec, on an emulated Quest 2 with the fixture data, by controller and by hand.

    .venv/bin/python tests/run_vr_parity_tests.py              everything, about half an hour
    .venv/bin/python tests/run_vr_parity_tests.py own          only the checks of tests/vr_parity_rows.py
    .venv/bin/python tests/run_vr_parity_tests.py own shut     only its groups whose name contains "shut"

ROWS names, for each row, the checks it needs. Some are in tests/vr_parity_rows.py, the others in the suites of the parts, which this
runs too. A row passes when every check it names ran and passed. A check that is gone, renamed or skipped fails its row.
EXCLUDED and SHUT say what the headset does not do and why. Their checks prove that it is absent, or refused with a reason.
Same needs as run_vr2_tests.py. Neo4j is only read. The result also goes to tests/screenshots/parity.json, which git ignores.
"""
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import run_vr2_tests as T  # noqa: E402

READ, SHAPE, DESK, MAIN, VIEW, OWN, NODE = "read", "shape", "desk", "vr2", "view", "own", "node"
SUITES = {OWN: [["own"]], MAIN: [["headset"], ["graph"], ["expand"], ["keep"], ["hands"], ["outage"], ["parity"]], READ: [[]], SHAPE: [[]], DESK: [[]], VIEW: [[]]}
FILES = {OWN: "run_vr_parity_tests.py", MAIN: "run_vr2_tests.py", READ: "run_vr_read_tests.py", SHAPE: "run_vr_shape_tests.py", DESK: "run_vr_desk_tests.py", VIEW: "run_vr_view_tests.py"}


def ch(suite, text, hand=None):
    """The same check by controller and by hand. `hand` is its other name when it does not just end in 'by hand'."""
    return [("C", suite, text), ("H", suite, hand or text)]


def both(text):
    return [("C", OWN, text), ("H", OWN, "hands " + text)]


def who(suite, text, sep=" by "):
    return [("C", suite, text + sep + "controller"), ("H", suite, text + sep + "hand")]


def read(text):
    return [("C", READ, text + ":"), ("H", READ, text + " by hand")]


ROWS = {
    "P-01": [("C", MAIN, "P-01 P-19 the halo")],
    "P-02": [("C", OWN, "P-02 a node wins"), ("CH", NODE, "P-02 aim cones")],
    "P-03": [("C", MAIN, "P-03 a tap selects only"), ("H", MAIN, "hands P-03 P-04 pinch")],
    "P-04": [("C", MAIN, "P-04 a tap on empty"), ("H", MAIN, "hands P-03 P-04 pinch")],
    "P-05": [("C", MAIN, "P-05 A held and tap"), ("H", MAIN, "hands P-05 the off hand"), ("H", MAIN, "hands P-05 P-15 P-26")],
    "P-06": [("C", MAIN, "P-06 B held and tap"), ("H", OWN, "hands P-06 P-34")],
    "P-07": [("C", MAIN, "P-07 P-48 a double tap"), *both("P-07 P-09 P-57"), *both("P-07 P-44 P-45")],
    "P-08": [("C", MAIN, "P-08 P-10 dragging"), ("H", MAIN, "hands P-08 pinch and drag")],
    "P-09": [*both("P-07 P-09 P-57"), ("C", VIEW, "P-09, P-57 frames")],
    "P-10": [("C", MAIN, "P-08 P-10 dragging"), ("C", MAIN, "P-10 pin on drag"), *who(SHAPE, "P-10 P-48 preferences", ", ")],
    "P-11": [("C", MAIN, "P-11 turning and carrying"), ("H", MAIN, "hands P-11 the move handle")],
    "P-12": [("C", MAIN, "P-12 P-20 the sticks"), ("C", MAIN, "P-12 both grips"), ("H", MAIN, "hands P-12 both pinch"), ("H", OWN, "hands P-12 P-20 the zoom")],
    "P-13": [("C", MAIN, "P-13 P-14 P-36 menus by A"), ("H", MAIN, "hands P-13 a held pinch")],
    "P-14": [("C", OWN, "P-14 P-30 the background menu"), ("H", OWN, "hands P-14 P-30")],
    "P-15": [("C", MAIN, "P-15 P-16 P-17 node and edge"), ("H", MAIN, "hands P-05 P-15 P-26")],
    "P-16": [("C", MAIN, "P-15 P-16 P-17 node and edge"), ("H", OWN, "hands P-16 P-17"), *both("P-16 P-61 P-120")],
    "P-17": [("C", MAIN, "P-17 a small loop"), ("H", OWN, "hands P-16 P-17")],
    "P-18": both("P-18 a loop takes grey"),
    "P-19": [("C", MAIN, "P-01 P-19 the halo"), ("C", VIEW, "P-19 halo, dim and grey")],
    "P-20": [("C", MAIN, "P-12 P-20 the sticks"), ("H", OWN, "hands P-12 P-20 the zoom"), ("H", MAIN, "hands P-11 the move handle")],
    "P-21": [("C", MAIN, "P-21 Fit and Locate"), ("H", OWN, "hands P-21")],
    "P-22": [("C", OWN, "P-22 P-41 expanding")],
    "P-23": both("P-23 Pin and Unpin"),
    "P-24": [("C", MAIN, "P-24 P-31 P-32")],
    "P-25": [("C", MAIN, "P-25 P-50 remove"), ("H", OWN, "hands P-25 P-26 P-50")],
    "P-26": [("C", MAIN, "P-26 undo, redo"), ("H", OWN, "hands P-25 P-26 P-50"), ("H", MAIN, "hands P-05 P-15 P-26")],
    "P-27": [("C", MAIN, "P-27 P-103 P-119 copy")],
    "P-28": [("C", MAIN, "P-28 B closes"), ("H", OWN, "hands P-28 Close")],
    "P-29": [("C", MAIN, "P-29 P-112 the command"), ("C", MAIN, "P-71 P-72 search"), ("C", OWN, "P-113 Help holds"), ("H", OWN, "hands P-29")],
    "P-30": [("C", OWN, "P-14 P-30 the background menu"), ("H", OWN, "hands P-14 P-30")],
    "P-31": [("C", OWN, "P-31 Select")],
    "P-32": [("C", OWN, "P-32 Invert")],
    "P-33": [("C", OWN, "P-33 the node menu")],
    "P-34": [("H", OWN, "hands P-06 P-34"), ("C", OWN, "P-33 the node menu")],
    "P-35": [*both("P-35 P-46"), ("C", NODE, "P-35")],
    "P-36": both("P-36 the menu of a relationship"),
    "P-37": [("C", READ, "P-37 six buttons")],
    "P-38": [("C", OWN, "P-38 the main menu")],
    "P-39": [("C", OWN, "P-39 every badge"), ("C", VIEW, "P-39 badges")],
    "P-40": [("C", MAIN, "P-40 a node with nothing"), ("C", OWN, "P-40 an unknown degree")],
    "P-41": [("C", OWN, "P-22 P-41 expanding"), ("C", OWN, "P-41 the room"), ("C", OWN, "P-41 a cut answer")],
    "P-42": [("C", MAIN, "P-42 pulling the badge"), ("C", MAIN, "P-42 P-43 P-44 P-45")],
    "P-43": [("C", READ, "P-43 selective expand"), ("C", MAIN, "P-42 P-43 P-44 P-45")],
    "P-44": [*both("P-07 P-44 P-45"), ("C", MAIN, "P-42 P-43 P-44 P-45")],
    "P-45": both("P-07 P-44 P-45"),
    "P-46": both("P-35 P-46"),
    "P-47": both("P-47 Collapse this hub"),
    "P-48": [("C", OWN, "P-48 Incremental"), *who(SHAPE, "P-10 P-48 preferences", ", ")],
    "P-49": [("C", MAIN, "P-49 the canvas is full"), ("C", OWN, "P-49 with LRU")],
    "P-50": [("C", MAIN, "P-25 P-50 remove"), ("H", OWN, "hands P-25 P-26 P-50")],
    "P-51": [*who(SHAPE, "P-51 P-53 P-54 category", ", "), *who(SHAPE, "P-51 P-53 a value, missing values, reset", ", "), *who(SHAPE, "P-51 P-54 P-55 relationship types", ", ")],
    "P-52": who(SHAPE, "P-52 numbers", ", "),
    "P-53": [*who(SHAPE, "P-51 P-53 P-54 category", ", "), *who(SHAPE, "P-51 P-53 a value, missing values, reset", ", ")],
    "P-54": [*who(SHAPE, "P-51 P-53 P-54 category", ", "), *who(SHAPE, "P-51 P-54 P-55 relationship types", ", ")],
    "P-55": who(SHAPE, "P-51 P-54 P-55 relationship types", ", "),
    "P-56": who(SHAPE, "P-56 P-57 a new rule", ", "),
    "P-57": [*who(SHAPE, "P-56 P-57 a new rule", ", "), *both("P-07 P-09 P-57")],
    "P-58": [*who(SHAPE, "P-58 P-59 members", ", "), ("C", READ, "P-58 open group")],
    "P-59": [*who(SHAPE, "P-58 P-59 members", ", "), ("C", MAIN, "P-56 P-57 P-59")],
    "P-60": who(SHAPE, "P-60 P-120 edge grouping", ", "),
    "P-61": [("C", VIEW, "P-61 every relationship"), *both("P-16 P-61 P-120")],
    "P-62": [("C", READ, "P-62 merged edges")],
    "P-63": [*who(SHAPE, "P-63 P-67 force and the extras", ", "), ("C", VIEW, "P-63 force is streamed")],
    "P-64": who(SHAPE, "P-64 P-65 P-66 layouts", ", "),
    "P-65": who(SHAPE, "P-64 P-65 P-66 layouts", ", "),
    "P-66": who(SHAPE, "P-64 P-65 P-66 layouts", ", "),
    "P-67": [("C", OWN, "P-67 Refresh layout"), *who(SHAPE, "P-63 P-67 force and the extras", ", ")],
    "P-68": [("C", MAIN, "P-68 P-95 focus"), ("C", VIEW, "P-19 halo, dim and grey")],
    "P-69": who(SHAPE, "P-69 minimap", ", "),
    "P-70": [*who(SHAPE, "P-70 P-91 captions", ", "), ("C", VIEW, "P-70 captions")],
    "P-71": [*read("P-71 AWSID gives grouped rows"), ("C", READ, "P-71 Local"), ("C", READ, "P-71 a stale answer")],
    "P-72": [("C", READ, "P-72 a pick adds"), ("C", READ, "P-72 a row pulled out")],
    "P-73": [("C", READ, "P-73 an edge comes")],
    "P-74": [*read("P-74 Advanced opens from the search"), ("C", READ, "P-74 query string"), ("C", READ, "P-74 Add selected"), ("C", READ, "P-74 Add all")],
    "P-75": [*read("P-75 P-76 a pressed node opens its panel"), ("C", READ, "P-75 closed stays closed")],
    "P-76": [*read("P-76 groups in 2D order"), ("C", OWN, "P-76 the property groups")],
    "P-77": [("C", READ, "P-77 empty properties")],
    "P-78": read("P-78 property search stays for the next node"),
    "P-79": read("P-79 copy value and id, then the Paste key"),
    "P-80": [("C", READ, "P-80 save a web link"), ("C", READ, "P-80 open now"), ("C", MAIN, "P-80 P-100 downloads")],
    "P-81": [("C", READ, "P-81 Open in Neo4j")],
    "P-82": [("C", READ, "P-82 a partial node")],
    "P-83": [("C", READ, "P-83 a pressed link")],
    "P-84": [("C", READ, "P-84 collapsed group")],
    "P-85": [("C", READ, "P-85 several"), ("C", READ, "P-85 table"), ("C", READ, "P-85 the search narrows"), ("C", READ, "P-85 the stick pages")],
    "P-86": [*who(SHAPE, "P-86 P-92 node color", ", "), *who(SHAPE, "P-86 P-92 P-127 P-128 reload, gear, reset", ", ")],
    "P-87": who(SHAPE, "P-87 color by value", ", "),
    "P-88": who(SHAPE, "P-88 icons", ", "),
    "P-89": [*who(SHAPE, "P-89 node size", ", "), ("C", VIEW, "P-89 sizes keep")],
    "P-90": who(SHAPE, "P-90 edge color and width", ", "),
    "P-91": who(SHAPE, "P-70 P-91 captions", ", "),
    "P-92": [*who(SHAPE, "P-86 P-92 P-127 P-128 reload, gear, reset", ", "), ("C", OWN, "P-92 the defaults")],
    "P-93": who(SHAPE, "P-93 legend", ", "),
    "P-94": [*who(DESK, "P-94 P-124 queries panel"), *who(DESK, "P-94 P-124 a press runs a query, and the Focus switch")],
    "P-95": [*who(DESK, "P-95 P-123 Code a query, preview"), *who(DESK, "P-95 a write is refused in the window"), *who(DESK, "P-95 Add to visualization"), ("C", MAIN, "P-68 P-95 focus")],
    "P-96": [*who(DESK, "P-96 Cypher for this selection"), ("C", OWN, "P-96 Cypher for this")],
    "P-97": [("C", DESK, "P-97 P-117 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-98": [*who(DESK, "P-98 New query keeps unsaved text"), ("C", DESK, "P-98 P-99 P-122 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-99": [("C", DESK, "P-98 P-99 P-122 with the flag"), ("C", DESK, "P-99 P-100 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-100": [("C", MAIN, "P-80 P-100 downloads"), ("C", DESK, "P-99 P-100 with the flag"), ("C", OWN, "P-100 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-101": [*who(DESK, "P-101 the data model"), *who(DESK, "P-101 find a category and zoom"), *who(DESK, "P-101 properties and relationships of a category"), *who(DESK, "P-101 open what a category links to"), *who(DESK, "P-101 the graph waits unchanged")],
    "P-102": [*who(DESK, "P-102 P-109 status bar and connection"), ("C", DESK, "P-102 P-111 with the flag"), ("C", OWN, "P-102 P-110 P-111 P-123 the buttons")],
    "P-103": [*who(DESK, "P-103 open and delete"), ("C", MAIN, "P-103 P-105 P-126 save"), ("C", MAIN, "P-27 P-103 P-119")],
    "P-104": [("C", OWN, "P-104 auto-save")],
    "P-105": [("C", MAIN, "P-103 P-105 P-126 save")],
    "P-106": [*who(DESK, "P-106 Export data, all and selected, CSV and JSON"), ("C", OWN, "P-106 the JSON export")],
    "P-107": who(DESK, "P-107 Export image, whole and view"),
    "P-108": [("C", DESK, "P-108 P-117 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-109": [("C", OWN, "P-109 the connection view"), *who(DESK, "P-102 P-109 status bar and connection")],
    "P-110": [*who(DESK, "P-110 canvas budget"), ("C", DESK, "P-110 with the flag"), ("C", OWN, "P-110 with the flag: Refine"), ("C", OWN, "P-102 P-110 P-111 P-123 the buttons")],
    "P-111": [("C", DESK, "P-102 P-111 with the flag"), ("C", OWN, "P-102 P-110 P-111 P-123 the buttons"), *who(DESK, "P-111 diagnostics")],
    "P-112": [("C", OWN, "P-112 the palette"), *who(DESK, "P-29 P-112 command palette")],
    "P-113": [("C", OWN, "P-113 Help holds"), ("H", OWN, "hands P-29 P-112 P-113")],
    "P-114": [("C", OWN, "P-114 the theme"), ("C", SHAPE, "P-114 light theme")],
    "P-115": [("C", OWN, "P-115 a tooltip")],
    "P-116": [("C", MAIN, "P-116 the server goes away"), ("C", OWN, "P-116 offline")],
    "P-117": [("C", DESK, "P-97 P-117 with the flag"), ("C", DESK, "P-108 P-117 with the flag")],
    "P-118": [("-", OWN, "P-118 P-132 what is left out")],
    "P-119": [*who(DESK, "P-119 P-131 landing"), ("C", MAIN, "P-27 P-103 P-119")],
    "P-120": [("C", VIEW, "P-61, P-120, P-121 every special"), ("C", SHAPE, "P-120 coral links"), *who(SHAPE, "P-60 P-120 edge grouping", ", "), *both("P-16 P-61 P-120")],
    "P-121": [("C", SHAPE, "P-121 pin and mixed"), ("C", VIEW, "P-61, P-120, P-121 every special")],
    "P-122": [("C", DESK, "P-98 P-99 P-122 with the flag"), ("C", OWN, "P-97 P-98 P-99")],
    "P-123": [("C", DESK, "P-95 P-123 Code a query"), ("C", OWN, "P-102 P-110 P-111 P-123 the buttons"), ("C", OWN, "P-97 P-98 P-99")],
    "P-124": [*who(DESK, "P-94 P-124 a press runs a query, and the Focus switch"), *who(DESK, "P-124 search over name, text and tags")],
    "P-125": who(SHAPE, "P-125 delete a rule", ", "),
    "P-126": [*who(DESK, "P-103 P-126 save, name, auto-save"), ("C", MAIN, "P-103 P-105 P-126 save")],
    "P-127": who(SHAPE, "P-86 P-92 P-127 P-128 reload, gear, reset", ", "),
    "P-128": [("C", READ, "P-128 the swatch opens Design")],
    "P-129": [*read("P-129 Enter takes the first result"), ("C", READ, "P-129 arrows")],
    "P-130": [("C", DESK, "P-130 a slow start"), ("C", MAIN, "P-130 before the data")],
    "P-131": who(DESK, "P-119 P-131 landing"),
    "P-132": [("-", OWN, "P-118 P-132 what is left out")],
    "P-133": [("C", OWN, "P-133 2,000 nodes"), ("C", VIEW, "P-133 2,000 nodes")],
    "P-134": read("P-134 walk back and forward"),
    "P-135": [("C", MAIN, "P-135 the recovery draft")],
    "P-136": [("C", READ, "P-136 two selected nodes"), ("C", READ, "P-136 from the node menu")],
    "P-137": read("P-137 the slots"),
    "P-138": [("C", READ, "P-138 rows in order")],
    "P-139": [("C", READ, "P-139 a row opens")],
    "P-140": [("C", READ, "P-140 expanding keeps")],
    "P-141": [("C", READ, "P-141 Avoid hubs")],
    "P-142": [("C", READ, "P-142 a target off the canvas"), ("C", READ, "P-142 off with its reason")],
    "P-143": [("C", READ, "P-143 stepping")],
    "P-144": [("C", READ, "P-144 nothing found")],
    "P-145": [("C", READ, "P-145 numbers and captions")],
}
EXCLUDED = {
    "P-81": "a headset cannot reach the Neo4j Browser on the Mac: shown, disabled, with its reason, and Cypher for this selection beside it",
    "P-109": "no credentials in the headset: a status view only",
    "P-118": "the Timeline cannot be reached in 2D either: nothing to port",
    "P-132": "Fast mode has no effect in 2D",
}
GATE = "the headset may only read. Built, tested with the flag on, and refused with a reason while it is off: "
SHUT = {
    "P-97": GATE + "running a Wiz document", "P-98": GATE + "Validate and Save (the editor and Preview work)", "P-99": GATE + "delete, Undo and restore",
    "P-100": GATE + "Import (Export works)", "P-102": GATE + "refresh and clear (the age is shown)", "P-108": GATE + "switching the source",
    "P-110": GATE + "Save, Suggest and Refine (Use now works)", "P-111": GATE + "Diagnostics", "P-122": GATE + "Duplicate, and Edit of a built-in query",
    "P-123": GATE + "Save in Code a query",
}
NEGATIVE = {
    "a hand swipe, squeeze or buttons 4 to 9 change nothing": [("H", OWN, "negative: a hand swipe"), ("H", NODE, "negative: hand buttons 4 to 9")],
    "tracking lost in a drag, lasso, brush or badge pull changes nothing": [("C", OWN, "negative: P-08 P-15 P-42"), ("C", MAIN, "negative: a drag that is lost"), ("H", MAIN, "negative: hands, tracking lost")],
    "a loss under 300 ms continues": [("C", OWN, "negative: P-08 a loss under")],
    "the right controller unseen for 5 s: X still undoes": [("C", OWN, "negative: P-26 X still"), ("C", NODE, "P-26 negative")],
    "a drag across a panel presses nothing": [("C", OWN, "negative: P-08 a drag that ends"), ("C", MAIN, "negative: a press and a stick")],
    "a stick held while the ray crosses a panel keeps zooming": [("C", OWN, "negative: P-12 a stick"), ("C", NODE, "P-12 negative")],
    "A released in a lasso does not end it": [("C", MAIN, "P-15 P-16 P-17 node and edge"), ("C", NODE, "P-15 negative")],
    "A held 1 s opens no menu": [("C", MAIN, "P-13 P-14 P-36 menus by A"), ("C", NODE, "P-15 negative")],
    "A and the trigger with 5 degrees of drift": [("C", OWN, "negative: P-05 A and"), ("C", NODE, "P-05 negative")],
    "rays on two nodes, A pressed: the menu of the right ray": [("C", OWN, "negative: P-13 two rays"), ("C", MAIN, "negative: the menu belongs")],
    "a pinch held on empty for 3 s, then the other hand": [("H", OWN, "negative: P-12 a pinch held"), ("H", MAIN, "hands P-05 the off hand")],
    "a pinch let go right after the menu opened": [("H", MAIN, "hands P-13 a held pinch")],
    "the headset keyboard opens: the field survives": [("H", OWN, "negative: P-71 the field")],
}
HEADSET = ["frame rate at the shipped limit (P-133) and at rest", "neck and arm comfort, how well text reads", "real hand tracking, and the pinch that Meta keeps for itself",
           "the system clipboard and the file picker of the Quest browser (P-79, P-100)", "a real Wiz source (P-82, P-97, P-108, P-117 are answered by the test)"]


def own(only):
    """The checks of vr_parity_rows.py, on a server of their own."""
    import vr_parity_rows as rows
    from playwright.sync_api import sync_playwright
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="gx-parity-"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "QUIET": "1", "CYPHER_ROW_LIMIT": "1000",
           "GX_CONFIG": str(folder / "gx.local.json"), "GX_QUERIES": str(folder / "gx.queries.json"), "GX_CACHE_DIR": str(folder / "cache")}
    with open(folder / "server.log", "w") as log:
        srv = subprocess.Popen([sys.executable, "-c", T.quest.START, str(T.ROOT / "server.py")], env=env, cwd=T.ROOT, stdout=log, stderr=subprocess.STDOUT)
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
            for g in rows.GROUPS:
                if not only or any(o in g.__name__ for o in only):
                    try:
                        g(b, url)
                    except Exception as e:  # noqa: BLE001
                        T.RESULTS.append((g.__name__, False))
                        print(f"FAIL {g.__name__} stopped: {e}", flush=True)
                        traceback.print_exc(limit=4)
            b.close()
    finally:
        srv.terminate()
        srv.wait(timeout=10)
    ok = sum(r[1] for r in T.RESULTS)
    print(f"\n{ok}/{len(T.RESULTS)} passed")
    return 0 if T.RESULTS and ok == len(T.RESULTS) else 1


def suite(job):
    """Runs one suite and gives its checks as [(suite, name and detail, passed)]."""
    name, args = job
    out = subprocess.run([sys.executable, str(HERE / FILES[name]), *args], cwd=T.ROOT, capture_output=True, text=True)
    got = [(name, m[2], m[1] == "PASS") for m in re.finditer(r"^(PASS|FAIL) (.*)$", out.stdout, re.M)]
    if not got:
        got = [(name, f"{FILES[name]} gave no result: {(out.stderr or out.stdout)[-300:]}", False)]
    print(f"{FILES[name]} {' '.join(args)}: {sum(x[2] for x in got)} of {len(got)} passed", flush=True)
    for _, text, ok in got:
        if not ok:
            print("   FAIL", text[:300], flush=True)
    return got


def units():
    out = subprocess.run(["node", "--test", "--test-reporter=tap", *sorted(map(str, (HERE / "vr").glob("*.test.mjs")))], cwd=T.ROOT, capture_output=True, text=True)
    got = [(NODE, m[2], m[1] == "ok") for m in re.finditer(r"^\s*(ok|not ok) \d+ - (.*)$", out.stdout, re.M) if "# SKIP" not in m[2]]
    print(f"node --test tests/vr: {sum(x[2] for x in got)} of {len(got)} passed", flush=True)
    return got


def judge(needs, seen):
    """(passed, the names of the checks, what is wrong)."""
    names, bad = [], []
    for mode, where, text in needs:
        hits = [(n, ok) for s, n, ok in seen if s == where and n.startswith(text)]
        if not hits:
            bad.append(f"no check '{text}' in {where}")
        for n, ok in hits:
            names.append(f"{mode} {n.split(': ')[0] if not n.startswith('negative') else ': '.join(n.split(': ')[:2])}")
            if not ok:
                bad.append(n[:160])
    return not bad, list(dict.fromkeys(names)), bad


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "own":
        return own(sys.argv[2:])
    t0 = time.time()
    seen = units()
    jobs = [(name, args) for name, runs in SUITES.items() for args in runs]
    with ThreadPoolExecutor(int(os.environ.get("GX_JOBS", "3"))) as pool:  # each has a browser and a server of its own
        for got in pool.map(suite, jobs):
            seen += got
    report, good = {}, 0
    print("\nrow    status     checks")
    for row, needs in ROWS.items():
        ok, names, bad = judge(needs, seen)
        status = "FAIL" if not ok else "excluded" if row in EXCLUDED else "disabled" if row in SHUT else "passed"
        good += ok
        report[row] = {"status": status, "checks": names, "why": EXCLUDED.get(row) or SHUT.get(row), "wrong": bad}
        print(f"{row:6} {status:10} {'; '.join(names)}" + (f"\n       {report[row]['why']}" if report[row]["why"] else "") + "".join(f"\n       WRONG {x}" for x in bad))
    print("\nwhat must not happen")
    for what, needs in NEGATIVE.items():
        ok, names, bad = judge(needs, seen)
        good += ok
        report[what] = {"status": "passed" if ok else "FAIL", "checks": names, "why": None, "wrong": bad}
        print(f"{'passed' if ok else 'FAIL':10} {what}" + "".join(f"\n       WRONG {x}" for x in bad))
    print("\nnot tested here, a Quest is needed: " + "; ".join(HEADSET))
    lost = [f"{s}: {n[:200]}" for s, n, ok in seen if not ok]
    total = len(ROWS) + len(NEGATIVE)
    kinds = {k: sum(1 for r in ROWS if report[r]["status"] == k) for k in ("passed", "disabled", "excluded", "FAIL")}
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    (T.SHOTS / "parity.json").write_text(json.dumps({"rows": report, "kinds": kinds, "checks": len(seen), "failed": lost}, indent=1))
    print(f"\nrows {len(ROWS)}: {kinds}. Negative {len(NEGATIVE)}. Checks {len(seen)}, failed {len(lost)}. {time.time() - t0:.0f} s")
    for x in lost:
        print("   ", x)
    print(f"{good}/{total} passed")
    return 0 if good == total and not lost else 1


if __name__ == "__main__":
    sys.exit(main())
