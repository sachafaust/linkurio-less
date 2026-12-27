"""Read-only graph explorer backend (stdlib HTTP server + official neo4j driver).

Serves ./static and a small JSON API. Every Cypher statement runs in a READ
transaction (session default_access_mode=READ + execute_read), and user-written
Cypher is also screened for write clauses before it is sent.

Neo4j is one data source. A GraphQL endpoint configured below is a second
source, shown on its own and never copied into Neo4j. The handlers call the
same methods on whichever source is active: status, schema, search, nodes,
neighbor_summary, expand, edges_between, and cypher. The bearer token stays
in the environment or in the gitignored .env file.

Config (environment variables; a gitignored .env fills any of the four that are unset):
    NEO4J_URI       bolt://localhost:7687   (host only: put the user and password in the variables below)
    NEO4J_USER      neo4j
    NEO4J_PASSWORD  (required; empty is allowed when Neo4j has no password)
    NEO4J_DATABASE  neo4j
    NEO4J_LABEL     Neo4j                   (the name the page shows for this source)
    GX_ENV          path to a different .env file
    --fresh         this process starts with no Neo4j and no GraphQL connection.
                    The page lists no Neo4j source until one is saved. The saved
                    .env is left as it is for the next normal start.
    HOST / PORT     127.0.0.1 / 8744
    SEARCH_FULLTEXT_INDEX  name of a Neo4j full-text index for search (auto-detects "gx_search",
                    made by tools/create_fulltext_index.py)
    MAX_NODES / MAX_EDGES   safety ceiling for one response. When unset, the ceiling comes
                    from this machine's RAM. The working set lives in gx.local.json (or
                    GX_CONFIG). The first launch creates that file from CPU and RAM. The
                    page can add the GPU and save a new working set, up to the ceiling.
    EXPAND_LIMIT    hard maximum neighbors per expand. When unset, it comes from RAM.
                    EXPAND_MAX can only lower that. The page's budget.expand_limit can
                    lower it further.
    CYPHER_ROW_LIMIT  hard row cap for /api/cypher. When unset, it comes from RAM. The
                    statement is wrapped so a query with no LIMIT cannot stream the graph.
                    The page's budget.cypher_limit can lower it.
    HUB_SAMPLE      neighbors read per node for summaries / degree ranking (20000)
    EDGE_WALK_MAX   edge fill will not walk a node with more relationships than this (2000)
    SEARCH_SCAN_CAP nodes scanned per search without a full-text index (200000)
    CACHE_TTL / SCHEMA_TTL  seconds to keep neighbor summaries (60) and a data schema that is
                    also on disk (600) in memory. SCHEMA_TTL never rebuilds a saved data
                    model: it only drops the copy in memory, and the next read takes the file.
    GX_CACHE_DIR    folder for the schema cache (.cache in this folder, ignored by version
                    control). One JSON file per data schema, named by a hash of the
                    connection. The key holds the Neo4j URI, database, user, and server
                    version, or the GraphQL endpoint, adapter, project, and a hash of the
                    client id or token. No secret is stored.
    GX_CACHE_MAX_AGE  seconds before a saved data schema is rebuilt (86400). The old copy is
                    served at once and a background thread swaps in the new one.
    GX_CACHE_GAP    seconds between two background schema rebuilds on a GraphQL source (20),
                    so a Wiz tenant does not answer HTTP 429.

GraphQL (optional second source; omit it to use Neo4j only):
    GRAPHQL_ENDPOINT    https://api.<region>.app.wiz.io/graphql (or .wiz.us)
    GRAPHQL_TOKEN       bearer token. Data connection can save it in the gitignored
                        .env. It is never written to gx.local.json, logs, or the page.
    GRAPHQL_CLIENT_ID       Wiz client id. Used only to request an access token.
    GRAPHQL_CLIENT_SECRET   Wiz client secret. Saved in .env. Never sent on the query.
    GRAPHQL_AUTH_URL        Wiz token URL. A wiz.io or wiz.us host fills this in.
    GRAPHQL_ADAPTER     wiz (default on a wiz.io or wiz.us host) or generic
    GRAPHQL_LABEL / GRAPHQL_ID / GRAPHQL_TOKEN_ENV / GRAPHQL_PROJECT_ID
    A graphql list in gx.local.json can name the endpoint and the token's
    variable. A token value in that file is removed. GRAPHQL_MAX_INFLIGHT
    caps concurrent requests (4). GRAPHQL_SCHEMA_TIMEOUT is the read timeout
    in seconds for full introspection (90, at most 600). Every other request waits 30 s.
    GET /api/schema on a Wiz tenant reads only the graphSearch shape, with a
    few __type queries. GET /api/schema?full=1 reads full introspection for
    the data-model window.
    GET /api/cache lists the saved data schemas for the active source: when each was
    built, its age, how long the build took, its size, and whether a rebuild runs.
    POST /api/cache/refresh {"what": "schema" | "model" | "all" | a name} starts a
    background rebuild and returns at once. POST /api/cache/clear drops the files
    for the active source. GET /api/schema?refresh=1 rebuilds in the request and
    rewrites the file.
    GET /api/queries returns the library for the active source. Neo4j gets
    data/cartography-queries.json. A Wiz source gets data/wiz-queries.json. A generic
    endpoint gets none. POST /api/graphql runs one of those documents.
    GX_QUERIES      path of the saved-query store. It defaults to gx.queries.json
                    in the folder of gx.local.json (or GX_CONFIG). The page adds,
                    edits, and removes queries there, one list per connection.
                    POST/PUT/DELETE /api/queries, plus /api/queries/validate,
                    /restore-builtins, /import, and /export. See query_store.py.
    A Wiz status reads the node total from one graphSearch totalCount and
    leaves the relationship total unknown.
"""
from __future__ import annotations

import ipaddress
import json
import math
import mimetypes
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse, urlsplit


def _use_project_venv():
    """Run server.py with the project venv when this Python has no neo4j driver."""
    if __name__ != "__main__":
        return
    try:
        import neo4j  # noqa: F401
        return
    except ModuleNotFoundError:
        pass
    root = Path(__file__).resolve().parent
    folder = "Scripts" if os.name == "nt" else "bin"
    name = "python.exe" if os.name == "nt" else "python3"
    venv_py = root / ".venv" / folder / name
    if venv_py.is_file() and Path(sys.executable).resolve() != venv_py.resolve() and not os.environ.get("GX_BOOTSTRAPPED"):
        os.environ["GX_BOOTSTRAPPED"] = "1"
        os.execv(str(venv_py), [str(venv_py), str(Path(__file__).resolve()), *sys.argv[1:]])
    pip = ".venv\\Scripts\\pip" if os.name == "nt" else ".venv/bin/pip"
    py = ".venv\\Scripts\\python" if os.name == "nt" else ".venv/bin/python3"
    print(
        "The neo4j driver is not installed for this Python.\n"
        "From this folder:\n"
        "  python3 -m venv .venv\n"
        f"  {pip} install -r requirements.txt\n"
        f"  {py} server.py",
        file=sys.stderr,
    )
    raise SystemExit(1)


_use_project_venv()

import neo4j
from neo4j import GraphDatabase, READ_ACCESS
from neo4j.graph import Node, Path as NPath, Relationship

import diagnostics
import query_store
import known_schema
import schema_cache
from schema_cache import Slot, cache_key
from graphql_source import (
    GraphQLCallError,
    GraphQLClient,
    GraphQLConfigError,
    GraphQLSource,
    QueryRejected,
    QueryTimeout,
    _client_id,
    RateLimited,
    ENV_KEYS,
    TokenExpired,
    _ENV_RE,
    assert_query_only,
    assert_well_formed,
    _ID_RE,
    _clean_endpoint,
    load_graphql_env,
    resolve_graphql_sources,
    sources_from_config,
    wiz_auth_url,
    wiz_offerings_public,
    without_secrets,
)
from neo4j_env import (
    CREDENTIAL_KEYS,
    Neo4jConfigError,
    dotenv_path,
    load_credential_env,
    neo4j_settings,
    redact_uri,
    update_dotenv,
)

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
CFG = json.loads((ROOT / "data" / "cartography_styles.json").read_text())

# Generic / ontology labels that Cartography adds next to the specific one. They are
# kept on the node, but never chosen as the node's display category.
GENERIC = set(CFG["generic_labels"])
PRIORITY = {lab: i for i, lab in enumerate(CFG["category_priority"])}
SEARCH_FIELDS = CFG["search_fields"]

WRITE_RE = re.compile(
    r"\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|LOAD\s+CSV|FOREACH|GRANT|REVOKE|DENY|ALTER|RENAME|START\s+DATABASE|STOP\s+DATABASE|TERMINATE)\b"
    r"|\bIN\s+TRANSACTIONS\b|\bCALL\s+(dbms|apoc\.(create|merge|refactor|periodic|do|nodes\.delete|trigger|schema|load|import|export|cypher\.run(Write|Schema)?))",
    re.IGNORECASE,
)


def strip_cypher_literals(q: str) -> str:
    """Remove string literals and comments so keywords inside them don't trip the screen."""
    q = re.sub(r"//[^\n]*", " ", q)
    q = re.sub(r"/\*.*?\*/", " ", q, flags=re.S)
    q = re.sub(r"'(?:\\.|[^'\\])*'", "''", q)
    q = re.sub(r'"(?:\\.|[^"\\])*"', '""', q)
    q = re.sub(r"`[^`]*`", "``", q)
    return q


def check_read_only(q: str) -> None:
    m = WRITE_RE.search(strip_cypher_literals(q))
    if m:
        raise PermissionError(f"Read-only explorer: '{m.group(0).strip()}' is not allowed")


SCHEMA_ROWS = 200000     # how many nodes of one label, and relationships of one type, the data schema reads to learn which categories there are and which are linked. Most have fewer, so nothing is missed


def category_of(labels) -> str:
    labels = list(labels)
    if not labels:
        return "(no label)"
    ranked = [l for l in labels if l in PRIORITY]
    if ranked:
        return min(ranked, key=PRIORITY.get)
    specific = [l for l in labels if l not in GENERIC] or labels
    return max(specific, key=lambda l: (len(l), l))


def jsonable(v):
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    if isinstance(v, (list, tuple)):
        return [jsonable(x) for x in v]
    if isinstance(v, dict):
        return {k: jsonable(x) for k, x in v.items()}
    if hasattr(v, "iso_format"):
        return v.iso_format()
    return str(v)


def node_json(n: Node, degree=None):
    labels = sorted(n.labels)
    d = {"id": n.element_id, "labels": labels, "category": category_of(labels),
         "props": {k: jsonable(v) for k, v in n.items()}}
    if degree is not None:
        d["degree"] = degree
    return d


def rel_json(r: Relationship):
    return {"id": r.element_id, "type": r.type, "source": r.start_node.element_id, "target": r.end_node.element_id,
            "props": {k: jsonable(v) for k, v in r.items()}}


class TTLCache:
    """Tiny thread-safe TTL + size-bounded cache for read results (schema, neighbor summaries)."""

    def __init__(self, ttl: float, size: int = 512):
        self.ttl, self.size, self.d, self.lock = ttl, size, {}, threading.Lock()

    def get(self, key):
        with self.lock:
            v = self.d.get(key)
            if v and time.time() - v[0] < self.ttl:
                return v[1]
            self.d.pop(key, None)
            return None

    def put(self, key, val):
        with self.lock:
            if len(self.d) >= self.size:
                self.d.pop(next(iter(self.d)))
            self.d[key] = (time.time(), val)
        return val


# Above this many relationships a node is a "hub": summaries are computed from per-type degrees
# (O(1) in Neo4j's degree store) plus a sample of neighbors instead of reading every neighbor.
HUB_SAMPLE = int(os.environ.get("HUB_SAMPLE", 20000))
SCAN_CAP = int(os.environ.get("SEARCH_SCAN_CAP", 200000))
# Edge fill starts at an endpoint and walks its relationships. Past this degree the walk
# is skipped (a hub would time out) and the edge is kept only if the other end is small.
EDGE_WALK_MAX = int(os.environ.get("EDGE_WALK_MAX", 2000))
FILTER_FIELDS = list(dict.fromkeys([*SEARCH_FIELDS, "account", "tags", "tag"]))
_GIB = 1024 ** 3
_SOFTWARE_GPU = re.compile(r"swiftshader|llvmpipe|softpipe|software|basic render", re.I)


def cyq(name: str) -> str:
    return "`" + name.replace("`", "``") + "`"


def _as_int(v, default=0):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def _env_int(name):
    """A positive integer from the environment, or None when the variable is unset."""
    raw = os.environ.get(name)
    if raw is None or str(raw).strip() == "":
        return None
    try:
        n = int(raw)
    except ValueError:
        return None
    return n if n >= 1 else None


def machine_resources():
    """CPU count and physical RAM of the machine running the server."""
    cpu = os.cpu_count() or 1
    ram = 0
    try:
        ram = int(os.sysconf("SC_PAGE_SIZE")) * int(os.sysconf("SC_PHYS_PAGES"))
    except (ValueError, OSError, AttributeError):
        ram = 0
    if ram <= 0:
        try:
            with open("/proc/meminfo", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("MemTotal:"):
                        ram = int(line.split()[1]) * 1024
                        break
        except (OSError, ValueError, IndexError):
            ram = 0
    if ram <= 0:
        ram = 8 * _GIB
    return {"cpu": int(cpu), "ram_bytes": int(ram)}


def hardware_ceiling(ram_bytes):
    """The most one response may return on a machine with this much RAM.

    The working-set suggestion sits under this, so the page can raise the
    suggestion without a single call being able to pull in the whole graph.
    """
    gb = max(1.0, float(ram_bytes) / _GIB)
    nodes = min(50_000, max(2_000, int(gb * 1_000)))
    edges = min(150_000, max(5_000, nodes * 3))
    if gb < 8:
        nodes, edges, expand, cypher = min(nodes, 4_000), min(edges, 10_000), 100, 1_000
    elif gb < 16:
        nodes, edges, expand, cypher = min(nodes, 8_000), min(edges, 20_000), 200, 2_000
    elif gb < 32:
        nodes, edges, expand, cypher = min(nodes, 16_000), min(edges, 40_000), 300, 2_000
    else:
        expand, cypher = 500, 5_000
    return {"max_nodes": int(nodes), "max_edges": int(edges), "expand_limit": int(expand), "cypher_limit": int(cypher)}


def _round_step(n, step):
    n = max(step, int(n))
    return ((n + step // 2) // step) * step


def suggest_limits(cpu, ram_bytes, gpu="unknown"):
    """A working set for an interactive canvas on this hardware.

    RAM picks the tier. Fewer CPU cores shrink it. A software GPU shrinks it
    again. A hardware GPU on a 16 GB, 8-core machine raises the node count.
    Edges are 2.5 per node. Expand and query caps stay a page, not a dump.
    """
    cpu = max(1, int(cpu or 1))
    gb = max(1.0, float(ram_bytes) / _GIB)
    if gpu not in ("hardware", "software", "unknown"):
        gpu = "unknown"
    if gb < 8:
        nodes, expand, cypher = 1_000, 25, 200
    elif gb < 16:
        nodes, expand, cypher = 2_000, 50, 500
    elif gb < 32:
        nodes, expand, cypher = 4_000, 50, 500
    elif gb < 64:
        nodes, expand, cypher = 8_000, 100, 1_000
    else:
        nodes, expand, cypher = 12_000, 100, 1_000
    if cpu <= 2:
        nodes = max(500, nodes // 2)
        expand = min(expand, 25)
        cypher = min(cypher, 200)
    elif cpu <= 4:
        nodes = max(500, (nodes * 3) // 4)
        expand = min(expand, 50)
    if gpu == "software":
        nodes = max(500, nodes // 2)
        expand = min(expand, 25)
        cypher = min(cypher, 200)
    elif gpu == "hardware" and cpu >= 8 and gb >= 16:
        nodes = min(nodes + nodes // 4, 16_000)
    nodes = _round_step(nodes, 100)
    edges = _round_step((nodes * 5) // 2, 100)
    return {"nodes": nodes, "edges": edges, "expand_limit": int(expand), "cypher_limit": int(cypher)}


def clamp_suggestion(limits, ceilings):
    nodes = max(1, min(int(ceilings["max_nodes"]), int(limits["nodes"])))
    edges = max(1, min(int(ceilings["max_edges"]), int(limits["edges"])))
    expand = max(1, min(int(ceilings["expand_limit"]), int(limits["expand_limit"]), nodes))
    cypher = max(1, min(int(ceilings["cypher_limit"]), int(limits["cypher_limit"]), nodes))
    return {"nodes": nodes, "edges": edges, "expand_limit": expand, "cypher_limit": cypher}


def classify_gpu(kind, renderer):
    renderer = str(renderer or "").strip()[:120]
    if _SOFTWARE_GPU.search(renderer):
        return "software", renderer
    if kind in ("hardware", "software", "unknown"):
        return kind, renderer
    return "unknown", renderer


def _combine_resources(body):
    """Server RAM and CPU, tightened by what the browser reports.

    navigator.deviceMemory is capped at 8 and only a smaller value is a real
    measurement. A reported 8 means "8 or more", so the server's RAM stands.
    """
    base = machine_resources()
    cpu, ram = base["cpu"], base["ram_bytes"]
    body = body or {}
    client_cpu = _as_int(body.get("cpu"), 0)
    if client_cpu > 0:
        cpu = max(1, min(cpu, client_cpu))
    try:
        device_gb = float(body.get("device_memory_gb") or 0)
    except (TypeError, ValueError):
        device_gb = 0
    if 0 < device_gb < 8:
        ram = min(ram, int(device_gb * _GIB))
    gpu, renderer = classify_gpu(body.get("gpu"), body.get("renderer"))
    return cpu, ram, gpu, renderer


def _suggest_reason(cpu, ram_bytes, gpu, renderer, limits, raw):
    gb = ram_bytes / _GIB
    gb_s = f"{gb:.0f}" if abs(gb - round(gb)) < 0.05 else f"{gb:.1f}"
    gpu_s = {"hardware": "a hardware GPU", "software": "a software GPU", "unknown": "no GPU details"}[gpu]
    if renderer and gpu != "unknown":
        gpu_s += f" ({renderer})"
    text = (f"{cpu} CPU cores, {gb_s} GB RAM, {gpu_s}. "
            f"Suggested {limits['nodes']:,} nodes, {limits['edges']:,} edges, "
            f"{limits['expand_limit']} neighbors per expand, {limits['cypher_limit']:,} rows per query.")
    if limits != raw:
        text += (f" This process allows {MAX_NODES:,} nodes and {MAX_EDGES:,} edges, "
                 f"so the suggestion stays inside that.")
    return text


def suggest_for(body=None):
    """Suggestion for the browser that called, clamped to this process's ceiling."""
    cpu, ram, gpu, renderer = _combine_resources(body)
    raw = suggest_limits(cpu, ram, gpu)
    ceilings = {"max_nodes": MAX_NODES, "max_edges": MAX_EDGES,
                "expand_limit": EXPAND_MAX, "cypher_limit": CYPHER_ROW_LIMIT}
    limits = clamp_suggestion(raw, ceilings)
    gb = ram / _GIB
    return {**limits, "reason": _suggest_reason(cpu, ram, gpu, renderer, limits, raw),
            "resources": {"cpu": cpu, "ram_bytes": ram, "ram_gb": round(gb, 1), "gpu": gpu, "renderer": renderer},
            "ceiling": ceilings}


def budget_payload(consume_created=False):
    """Ceilings, the machine, and the working set stored in the config file.

    consume_created is for the HTTP status call. The startup probe also reads
    status, and it must leave the flag for the first page load.
    """
    created = False
    with _CONFIG_LOCK:
        if _WORKING is None:
            _ensure_config_locked()
        created = _take_config_created() if consume_created else _CONFIG_CREATED
        cfg = dict(_WORKING)
    base = machine_resources()
    gb = base["ram_bytes"] / _GIB
    return {"max_nodes": MAX_NODES, "max_edges": MAX_EDGES,
            "expand_limit": EXPAND_MAX, "cypher_limit": CYPHER_ROW_LIMIT,
            "resources": {"cpu": base["cpu"], "ram_bytes": base["ram_bytes"], "ram_gb": round(gb, 1)},
            "suggestion": suggest_for({}),
            "config": cfg, "config_file": config_path().name, "config_created": created}


_HW = hardware_ceiling(machine_resources()["ram_bytes"])
MAX_NODES = _env_int("MAX_NODES") or _HW["max_nodes"]
MAX_EDGES = _env_int("MAX_EDGES") or _HW["max_edges"]
EXPAND_LIMIT = _env_int("EXPAND_LIMIT") or _HW["expand_limit"]
_expand_max_env = _env_int("EXPAND_MAX")
if _expand_max_env:
    EXPAND_LIMIT = min(EXPAND_LIMIT, _expand_max_env)
# A page can be smaller than EXPAND_LIMIT, never larger.
EXPAND_MAX = EXPAND_LIMIT
CYPHER_ROW_LIMIT = _env_int("CYPHER_ROW_LIMIT") or _HW["cypher_limit"]

# The working set. None until the first launch creates gx.local.json, or until a
# saved file is read. A request may lower it. It cannot rise past the ceiling.
_CONFIG_LOCK = threading.RLock()
_WORKING = None
_CONFIG_CREATED = False


def config_path():
    raw = (os.environ.get("GX_CONFIG") or "").strip()
    if raw:
        return Path(raw).expanduser()
    return ROOT / "gx.local.json"


def _ceilings():
    return {"max_nodes": MAX_NODES, "max_edges": MAX_EDGES,
            "expand_limit": EXPAND_MAX, "cypher_limit": CYPHER_ROW_LIMIT}


def _pos_int(value):
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if n >= 1 else None


def _normalize_config(data):
    """Clamp a stored working set onto this process's ceiling.

    Returns None when nodes and edges are not usable, so a foreign JSON file
    is left on disk instead of being replaced. Credential fields are dropped.
    Neo4j auth comes from the environment.
    """
    if not isinstance(data, dict):
        return None
    nodes, edges = _pos_int(data.get("nodes")), _pos_int(data.get("edges"))
    if not nodes or not edges:
        return None
    ceilings = _ceilings()
    expand = _pos_int(data.get("expand_limit")) or min(50, ceilings["expand_limit"])
    cypher = _pos_int(data.get("cypher_limit")) or min(500, ceilings["cypher_limit"])
    clamped = clamp_suggestion(
        {"nodes": nodes, "edges": edges, "expand_limit": expand, "cypher_limit": cypher}, ceilings)
    gpu = data.get("gpu") if data.get("gpu") in ("hardware", "software", "unknown") else "unknown"
    source = data.get("source") if data.get("source") in ("auto", "user") else "user"
    reason = data.get("reason") if isinstance(data.get("reason"), str) else ""
    result = {**clamped, "lru": bool(data.get("lru")), "reason": reason[:500],
              "source": source, "gpu": gpu, "renderer": str(data.get("renderer") or "")[:120]}
    graphql = sources_from_config(data)
    if graphql:
        result["graphql"] = graphql
    return result


def _config_from_suggestion(sug, source, gpu, renderer):
    return _normalize_config({
        "nodes": sug["nodes"], "edges": sug["edges"],
        "expand_limit": sug["expand_limit"], "cypher_limit": sug["cypher_limit"],
        "lru": False, "reason": sug.get("reason") or "", "source": source,
        "gpu": gpu, "renderer": renderer or "",
    })


def _write_config(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def _ensure_config_locked():
    """Load gx.local.json, or create it from CPU and RAM the first time."""
    global _WORKING, _CONFIG_CREATED
    path = config_path()
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            raw = None
        if isinstance(raw, dict):
            cleaned, removed = without_secrets(raw)
            if removed:
                try:
                    _write_config(path, cleaned)
                except OSError as e:
                    print(f"WARNING: could not remove a GraphQL token from {path.name}: {e}")
                raw = cleaned
        norm = _normalize_config(raw) if isinstance(raw, dict) else None
        if norm:
            _WORKING = norm
            _CONFIG_CREATED = False
            return norm
        print(f"WARNING: {path} is not a working-set config. It was left unchanged.")
    sug = suggest_for({})
    data = _config_from_suggestion(sug, "auto", "unknown", "")
    if not path.is_file():
        try:
            _write_config(path, data)
            _CONFIG_CREATED = True
        except OSError as e:
            print(f"WARNING: could not write {path}: {e}")
            _CONFIG_CREATED = False
    else:
        _CONFIG_CREATED = False
    _WORKING = data
    return data


def ensure_config():
    with _CONFIG_LOCK:
        return dict(_ensure_config_locked())


def _take_config_created():
    global _CONFIG_CREATED
    created = _CONFIG_CREATED
    _CONFIG_CREATED = False
    return created


def _store_config_locked(body, source):
    global _WORKING
    current = _WORKING or _ensure_config_locked()
    body = body or {}
    reason = body["reason"] if isinstance(body.get("reason"), str) else (current.get("reason") or "")
    gpu = current.get("gpu") or "unknown"
    renderer = current.get("renderer") or ""
    if source == "auto":
        if body.get("gpu") in ("hardware", "software", "unknown"):
            gpu = body.get("gpu")
        if isinstance(body.get("renderer"), str):
            renderer = body.get("renderer")
    merged = {
        "nodes": body.get("nodes", current["nodes"]),
        "edges": body.get("edges", current["edges"]),
        "expand_limit": body.get("expand_limit", current["expand_limit"]),
        "cypher_limit": body.get("cypher_limit", current["cypher_limit"]),
        "lru": body["lru"] if "lru" in body else current.get("lru"),
        "reason": reason, "source": source, "gpu": gpu, "renderer": renderer,
    }
    if current.get("graphql"):
        merged["graphql"] = current["graphql"]
    norm = _normalize_config(merged)
    if norm is None:
        raise ValueError("nodes and edges must be at least 1")
    norm["source"] = source if source in ("auto", "user") else "user"
    path = config_path()
    if path.is_file():
        try:
            json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            raise ValueError(f"{path.name} is not valid JSON, so it was left unchanged") from e
        except OSError as e:
            raise ValueError(f"could not read {path.name}") from e
    try:
        _write_config(path, norm)
    except OSError as e:
        raise ValueError(f"could not write {path.name}") from e
    _WORKING = norm
    return dict(norm)


def save_config(body):
    """Store the working set the UI saved. The next launch reads the same file."""
    with _CONFIG_LOCK:
        return _store_config_locked(body, "user")


def refine_config(body):
    """Fold the browser GPU into a config that the first launch wrote without one.

    A working set saved from the UI, or one that already names a GPU, stays as it is.
    """
    sug = suggest_for(body or {})
    gpu = (sug.get("resources") or {}).get("gpu") or "unknown"
    with _CONFIG_LOCK:
        if _WORKING is None:
            _ensure_config_locked()
        current = _WORKING
        if current.get("source") != "auto" or current.get("gpu") != "unknown" or gpu == "unknown":
            return {"updated": False, "config": dict(current)}
        saved = _store_config_locked({
            "nodes": sug["nodes"], "edges": sug["edges"],
            "expand_limit": sug["expand_limit"], "cypher_limit": sug["cypher_limit"],
            "lru": False, "reason": sug.get("reason") or "",
            "gpu": gpu, "renderer": (sug.get("resources") or {}).get("renderer") or "",
        }, "auto")
        return {"updated": True, "config": saved}


def _active_cap(hard, key):
    """The configured working set, when one is loaded, else the hard ceiling."""
    cfg = _WORKING or {}
    raw = cfg.get(key)
    if raw is None or raw == "":
        return hard
    value = _as_int(raw, hard)
    floor = 1 if key in ("expand_limit", "cypher_limit") else 0
    return max(floor, min(hard, value))


def session_caps(body, max_nodes=None, max_edges=None):
    """What this call may still return.

    The hard ceilings are MAX_NODES, MAX_EDGES, EXPAND_MAX, and CYPHER_ROW_LIMIT.
    A loaded config file lowers those to the saved working set. The page may
    send a still lower session budget. on_screen is what the canvas already
    holds, so the call receives only the room that is left. A missing or
    hostile count still cannot make one response larger than that cap.
    """
    body = body or {}
    hard_n = MAX_NODES if max_nodes is None else max_nodes
    hard_e = MAX_EDGES if max_edges is None else max_edges
    ceil_n = _active_cap(hard_n, "nodes") if max_nodes is None else hard_n
    ceil_e = _active_cap(hard_e, "edges") if max_edges is None else hard_e
    sess = body.get("budget") or {}

    def lower(ceiling, key):
        if sess.get(key) is None or sess.get(key) == "":
            return ceiling
        return max(0, min(ceiling, _as_int(sess.get(key), ceiling)))

    cap_n, cap_e = lower(ceil_n, "nodes"), lower(ceil_e, "edges")
    on = body.get("on_screen") or {}
    have_n = max(0, _as_int(on.get("nodes"), 0))
    have_e = max(0, _as_int(on.get("edges"), 0))
    expand_hard = _active_cap(EXPAND_MAX, "expand_limit")
    cypher_hard = _active_cap(CYPHER_ROW_LIMIT, "cypher_limit")
    return {"max_nodes": cap_n, "max_edges": cap_e,
            "remain_nodes": max(0, cap_n - have_n), "remain_edges": max(0, cap_e - have_e),
            "expand_limit": max(1, lower(expand_hard, "expand_limit")),
            "cypher_limit": max(1, lower(cypher_hard, "cypher_limit"))}


def truncation(message, reasons, **extra):
    reasons = [r for r in reasons if r]
    out = {"truncated": bool(reasons), "message": message if reasons else None, "reasons": reasons}
    out.update(extra)
    return out


def mask_cypher(q: str) -> str:
    """Copy of q with comments and string contents blanked. Length and indexes stay the same."""
    out = list(q)
    i, n = 0, len(q)
    while i < n:
        if q.startswith("//", i):
            j = q.find("\n", i)
            j = n if j < 0 else j
            for k in range(i, j):
                out[k] = " "
            i = j
            continue
        if q.startswith("/*", i):
            j = q.find("*/", i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                out[k] = " "
            i = j
            continue
        if q[i] in "'\"":
            quote, j = q[i], i + 1
            while j < n:
                if q[j] == "\\":
                    j += 2
                    continue
                if q[j] == quote:
                    j += 1
                    break
                j += 1
            for k in range(i + 1, max(i + 1, j - 1)):
                out[k] = " "
            i = j
            continue
        i += 1
    return "".join(out)


def apply_hard_limit(query: str, limit: int) -> str:
    """Wrap one read statement so Neo4j itself stops after `limit` rows.

    A LIMIT already on the statement is kept when it is smaller, and lowered
    when it is larger. The outer LIMIT is a second cap in case the inner one
    binds only to the last UNION part.
    """
    q = query.strip()
    if q.endswith(";"):
        q = q[:-1].rstrip()
    if not q:
        raise ValueError("Empty query")
    masked = mask_cypher(q)
    if ";" in masked:
        raise PermissionError("Read-only explorer: one statement at a time")
    limit = int(limit)
    m = re.search(r"\bLIMIT\s+(\d+)\s*$", masked, re.IGNORECASE)
    if m:
        if int(m.group(1)) > limit:
            q = q[:m.start(1)] + str(limit) + q[m.end(1):]
        inner = q
    else:
        inner = q + f"\nLIMIT {limit}"
    return f"CALL {{\n{inner}\n}}\nRETURN * LIMIT {limit}"


def graph_count_totals(data):
    """Read store totals from ``db.stats.retrieve('GRAPH COUNTS')``.

    The total node count is the entry with no label. The total relationship
    count is the entry with no relationship type. Entries that also name a
    start or end label are patterns, not type totals. Returns None when
    either total is missing.
    """
    if not isinstance(data, dict):
        return None
    nodes, rels = data.get("nodes"), data.get("relationships")
    if not isinstance(nodes, list) or not isinstance(rels, list):
        return None
    node_total, labels = None, {}
    for entry in nodes:
        if not isinstance(entry, dict) or "count" not in entry:
            continue
        count = int(entry["count"])
        label = entry.get("label")
        if label is None:
            node_total = count
        else:
            labels[str(label)] = count
    rel_total, types = None, {}
    for entry in rels:
        if not isinstance(entry, dict) or "count" not in entry:
            continue
        if entry.get("startLabel") is not None or entry.get("endLabel") is not None:
            continue
        count = int(entry["count"])
        kind = entry.get("relationshipType")
        if kind is None:
            rel_total = count
        else:
            types[str(kind)] = count
    if node_total is None or rel_total is None:
        return None
    return {"nodes": node_total, "edges": rel_total, "labels": labels, "types": types}


class Graph:
    def __init__(self, settings=None, cache=None):
        settings = settings or neo4j_settings()
        self.uri = settings.uri
        self.db = settings.database
        self.user = settings.user
        self.id = "neo4j"
        self.label = (os.environ.get("NEO4J_LABEL") or "").strip()[:40] or "Neo4j"
        self.kind = "neo4j"
        self.driver = GraphDatabase.driver(self.uri, auth=(settings.user, settings.password))
        # Kept so the schema cache can refuse a data schema that holds it. It is never written.
        self._password = settings.password or ""
        self._fulltext = os.environ.get("SEARCH_FULLTEXT_INDEX") or None
        self._ft_checked = bool(self._fulltext)
        self.cache = TTLCache(ttl=float(os.environ.get("CACHE_TTL", 60)))
        self._counts_warned = False
        # The server agent names the Neo4j version in the cache key. It is read once.
        self._agent = None
        self._names_checked = False
        self.disk_cache = cache if cache is not None else schema_cache.default_cache()
        self.schema_slot = Slot(
            self.disk_cache, "neo4j-schema", self._schema_key, self._compute_schema,
            secrets=lambda: [*_secret_values(), self._password], label="Neo4j data schema",
            mem_ttl=float(os.environ.get("SCHEMA_TTL", 600)))

    def explain(self, query: str, timeout: float = 10):
        """Plan one statement with EXPLAIN in a READ transaction. It reads no data.

        It uses one explicit transaction, not execute_read, so a lost
        connection fails at once and is not retried for 30 s.
        """
        with self.driver.session(database=self.db, default_access_mode=READ_ACCESS) as s:
            with s.begin_transaction(timeout=timeout) as tx:
                tx.run("EXPLAIN " + query).consume()
                tx.rollback()

    def read(self, query: str, timeout: float = 30, **params):
        """Run one statement in a READ transaction and return the records."""
        def work(tx):
            return list(tx.run(query, **params))
        with self.driver.session(database=self.db, default_access_mode=READ_ACCESS) as s:
            return s.execute_read(neo4j.unit_of_work(timeout=timeout)(work))

    @property
    def fulltext(self):
        """Use SEARCH_FULLTEXT_INDEX, or auto-detect the index made by tools/create_fulltext_index.py."""
        if not self._ft_checked:
            self._ft_checked = True
            try:
                rows = self.read("SHOW FULLTEXT INDEXES YIELD name, state WHERE name = 'gx_search' AND state = 'ONLINE' RETURN name")
                self._fulltext = rows[0]["name"] if rows else None
            except Exception:  # noqa: BLE001
                self._fulltext = None
        return self._fulltext

    def store_counts(self):
        """Totals from ``CALL db.stats.retrieve('GRAPH COUNTS')``.

        Neo4j answers that from the count store. None means the procedure is
        missing or not permitted, and the caller counts with Cypher instead.
        A connection failure is not caught here.
        """
        try:
            rows = self.read("CALL db.stats.retrieve('GRAPH COUNTS') YIELD data RETURN data")
        except neo4j.exceptions.Neo4jError as e:
            if not self._counts_warned:
                self._counts_warned = True
                print(f"WARNING: db.stats.retrieve('GRAPH COUNTS') failed ({e}). Counting with Cypher.")
            return None
        parsed = graph_count_totals(rows[0]["data"] if rows else None)
        if parsed is None and not self._counts_warned:
            self._counts_warned = True
            print("WARNING: db.stats.retrieve('GRAPH COUNTS') returned no totals. Counting with Cypher.")
        return parsed

    def _count_with_cypher(self):
        n = self.read("MATCH (n) RETURN count(n) AS n")[0]["n"]
        r = self.read("MATCH ()-[r]->() RETURN count(r) AS n")[0]["n"]
        return n, r

    # ---- API ---------------------------------------------------------------
    def status(self, consume_config_created=False):
        info = self.driver.get_server_info()
        counts = self.store_counts()
        if counts:
            n, r = counts["nodes"], counts["edges"]
        else:
            n, r = self._count_with_cypher()
        return {"connected": True, "uri": self.uri, "database": self.db, "server": info.agent,
                "nodes": n, "edges": r, "read_only": True, "fulltext_index": self.fulltext,
                "budget": budget_payload(consume_created=consume_config_created)}

    def _schema_key(self):
        """The Neo4j a saved data schema belongs to. The password is not part of it."""
        if self._agent is None:
            self._agent = str(self.driver.get_server_info().agent or "")
        return cache_key("neo4j-schema", uri=redact_uri(self.uri), database=self.db,
                         user=self.user, server=self._agent)

    def _check_names(self, model):
        """Rebuild in the background when the count store names a label or type the saved model lacks.

        The count store answers at once, so this costs one quick read per process.
        """
        if self._names_checked:
            return
        self._names_checked = True
        try:
            counts = self.store_counts()
        except Exception:  # noqa: BLE001
            return
        if not counts:
            return
        labels = set(counts["labels"])
        types = {name for name, count in counts["types"].items() if count}
        if labels != set(model.get("labels") or {}) or types != set(model.get("types") or {}) or "sampled" not in model:     # a copy from before every relationship was read
            diagnostics.record("explorer", "Neo4j has new labels or relationship types. Rebuilding the data schema.")
            self.schema_slot.revalidate()

    def cache_slots(self):
        return {"schema": self.schema_slot}

    def primary_cache(self):
        return "schema"

    def model_cache(self):
        return "schema"

    def clear_cache(self):
        self.schema_slot.clear()
        self._names_checked = False
        return ["schema"]

    def schema(self, refresh=False):
        """Categories, relationship types, and the links between them.

        A saved copy for this connection is served at once. An old copy is
        rebuilt in a background thread. refresh reads Neo4j again in this call
        and rewrites the file.
        """
        if not refresh:
            held = self.schema_slot.peek()
            if held is not None:
                self._check_names(held)
                return held
        return self.schema_slot.get(refresh=refresh)

    def _compute_schema(self):
        """Read the data schema from Neo4j. A large database takes about a minute."""
        counts = self.store_counts()
        if counts:
            label_counts, type_counts = counts["labels"], counts["types"]
            labels, types = sorted(label_counts), sorted(type_counts)
        else:
            labels = [r["label"] for r in self.read("CALL db.labels() YIELD label RETURN label ORDER BY label")]
            types = [r["relationshipType"] for r in self.read("CALL db.relationshipTypes() YIELD relationshipType RETURN relationshipType ORDER BY relationshipType")]
            label_counts = {l: self.read(f"MATCH (n:{cyq(l)}) RETURN count(n) AS c")[0]["c"] for l in labels}
            type_counts = {t: self.read(f"MATCH ()-[r:{cyq(t)}]->() RETURN count(r) AS c")[0]["c"] for t in types}
        cats = {}
        for l in labels:
            if not label_counts.get(l):
                continue
            for rec in self.read(f"MATCH (n:{cyq(l)}) RETURN n LIMIT 30"):
                n = rec["n"]
                c = category_of(n.labels)
                e = cats.setdefault(c, {"count": 0, "labels": sorted(n.labels), "props": {}})
                for k, v in n.items():
                    e["props"].setdefault(k, type(v).__name__)
        # A category can be rare among the nodes that carry its label, such as an image tag that is not also of one registry.
        for l in labels:
            if not label_counts.get(l):
                continue
            for rec in self.read(f"MATCH (n:{cyq(l)}) WITH labels(n) AS ls LIMIT {SCHEMA_ROWS} RETURN DISTINCT ls"):
                c = category_of(rec["ls"])
                if c not in cats:
                    e = cats[c] = {"count": 0, "labels": sorted(rec["ls"]), "props": {}}
                    for r in self.read(f"MATCH (n:{cyq(c)}) WHERE all(x IN labels(n) WHERE x IN $ls) RETURN n LIMIT 30", ls=list(rec["ls"])):
                        for k, v in r["n"].items():
                            e["props"].setdefault(k, type(v).__name__)
        for c in cats:
            cats[c]["count"] = label_counts.get(c, 0)
        links, sampled = {}, [l for l in labels if (label_counts.get(l) or 0) > SCHEMA_ROWS]
        for t in types:
            if not type_counts.get(t):
                continue
            if type_counts[t] > SCHEMA_ROWS:      # the pages say so
                sampled.append(t)
            for rec in self.read(f"MATCH (a)-[r:{cyq(t)}]->(b) WITH labels(a) AS la, labels(b) AS lb LIMIT {SCHEMA_ROWS} RETURN DISTINCT la, lb"):
                key = (category_of(rec["la"]), t, category_of(rec["lb"]))
                links[key] = links.get(key, 0) + 1
        return {"labels": label_counts, "types": {t: c for t, c in type_counts.items() if c}, "categories": cats,
                "links": [{"source": a, "type": t, "target": b} for (a, t, b) in sorted(links)], "sampled": sampled}

    def search(self, q: str, kind="node", category=None, prop=None, value=None, limit=20, offset=0, fuzzy=False):
        ql = (q or "").strip().lower()
        limit, offset = max(1, min(int(limit), 200)), max(0, int(offset))
        if kind == "edge":
            recs = self.read(
                "MATCH (a)-[r]->(b) WHERE ($cat IS NULL OR type(r) = $cat) AND "
                "($q = '' OR toLower(type(r)) CONTAINS $q OR any(k IN keys(r) WHERE toLower(toStringOrNull(r[k])) CONTAINS $q)) "
                "AND ($prop IS NULL OR toLower(toStringOrNull(r[$prop])) = toLower($val)) "
                "RETURN r, a, b SKIP $off LIMIT $lim", q=ql, cat=category, prop=prop, val=value, off=offset, lim=limit)
            return {"edges": [{**rel_json(r["r"]), "sourceNode": node_json(r["a"]), "targetNode": node_json(r["b"])} for r in recs]}
        if self.fulltext and ql:
            words = re.findall(r"\w+", ql)
            term = " AND ".join(f"{w}~" if fuzzy else f"(*{w}* OR {w})" for w in words) or ql
            recs = self.read(
                "CALL db.index.fulltext.queryNodes($idx, $term) YIELD node AS n, score "
                "WHERE ($cat IS NULL OR $cat IN labels(n)) AND ($prop IS NULL OR toLower(toStringOrNull(n[$prop])) = toLower($val)) "
                "RETURN n, COUNT { (n)--() } AS deg ORDER BY score DESC SKIP $off LIMIT $lim",
                idx=self.fulltext, term=term, cat=category, prop=prop, val=value, off=offset, lim=limit)
            return {"nodes": [node_json(r["n"], r["deg"]) for r in recs], "total": None, "index": self.fulltext}
        # No full-text index: scan the caption/id fields, but stop after SCAN_CAP candidates and rank
        # only the first matches, so one keystroke can't scan a multi-million-node database.
        match = f"MATCH (n:{cyq(category)})" if category else "MATCH (n)"
        cond = ("($q = '' OR any(k IN $fields WHERE toLower(toStringOrNull(n[k])) CONTAINS $q)) "
                "AND ($prop IS NULL OR toLower(toStringOrNull(n[$prop])) = toLower($val))")
        recs = self.read(
            f"CALL () {{ {match} RETURN n LIMIT $cap }} WITH n WHERE {cond} "
            "WITH n LIMIT 2000 "
            "WITH n, CASE WHEN any(k IN $fields WHERE toLower(toStringOrNull(n[k])) = $q) THEN 0 "
            "WHEN any(k IN $fields WHERE toLower(toStringOrNull(n[k])) STARTS WITH $q) THEN 1 ELSE 2 END AS rank "
            "WITH collect(n) AS found, collect(rank) AS ranks "
            "UNWIND range(0, size(found) - 1) AS i WITH found[i] AS n, ranks[i] AS rank, size(found) AS total "
            "ORDER BY rank SKIP $off LIMIT $lim RETURN n, COUNT { (n)--() } AS deg, total",
            q=ql, fields=SEARCH_FIELDS, prop=prop, val=value, off=offset, lim=limit, cap=SCAN_CAP)
        total = recs[0]["total"] if recs else 0
        return {"nodes": [node_json(r["n"], r["deg"]) for r in recs], "total": total, "total_capped": total >= 2000}

    def nodes(self, ids):
        recs = self.read("UNWIND $ids AS id MATCH (n) WHERE elementId(n) = id RETURN n, COUNT { (n)--() } AS deg", ids=ids)
        return {"nodes": [node_json(r["n"], r["deg"]) for r in recs]}

    def neighbor_summary(self, ids, visible):
        key = ("ns", tuple(sorted(ids)))
        base = self.cache.get(key)
        if base is None:
            deg = self.read("UNWIND $ids AS id MATCH (n) WHERE elementId(n) = id RETURN sum(COUNT { (n)--() }) AS d", ids=ids)[0]["d"] or 0
            # Read at most HUB_SAMPLE neighbor rows; for hubs, scale the sample up to the true degree.
            recs = self.read(
                "UNWIND $ids AS id MATCH (n) WHERE elementId(n) = id "
                "CALL (n) { MATCH (n)-[r]-(m) RETURN type(r) AS t, labels(m) AS l, elementId(m) AS mid LIMIT $cap } "
                "RETURN t, l, collect(mid) AS mids", ids=ids, cap=HUB_SAMPLE)
            base = self.cache.put(key, {"deg": deg, "rows": [(r["t"], category_of(r["l"]), r["mids"]) for r in recs]})
        vis = set(visible)
        sampled = sum(len(m) for _, _, m in base["rows"])
        scale = base["deg"] / sampled if sampled and base["deg"] > sampled else 1.0
        cats, types, combos, total = {}, {}, {}, 0
        for t, c, mids in base["rows"]:
            hidden = sum(1 for m in mids if m not in vis)
            if not hidden:
                continue
            n = round(hidden * scale)
            cats[c] = cats.get(c, 0) + n
            types[t] = types.get(t, 0) + n
            combos.setdefault(c, {})
            combos[c][t] = combos[c].get(t, 0) + n
            total += n
        return {"total": total, "categories": cats, "types": types, "combos": combos, "approximate": scale > 1, "degree": base["deg"]}

    def expand(self, ids, visible, categories=None, types=None, limit=None, order="neighbors", offset=0, q=None, body=None):
        caps = session_caps(body)
        offset = max(0, _as_int(offset, 0))
        if not ids or caps["remain_nodes"] <= 0:
            msg = None if ids and caps["remain_nodes"] > 0 else (
                f"canvas is full ({caps['max_nodes']:,} nodes, {caps['max_edges']:,} edges)" if ids else None)
            return {"nodes": [], "edges": [], "offset": offset, "more": False, "truncated": bool(msg),
                    "truncation": truncation(msg, ["node_budget"] if msg else [])}
        # One extra row tells us whether the page is complete without a count of a hub.
        page = max(1, min(_as_int(limit, caps["expand_limit"]), caps["expand_limit"], caps["remain_nodes"]))
        vis = list({*visible, *ids})
        text = ""
        params = dict(ids=ids, types=types or None, cats=categories or None, vis=vis, off=offset, lim=page + 1)
        if q and str(q).strip():
            text = " AND any(k IN $fields WHERE toLower(toStringOrNull(m[k])) CONTAINS $q)"
            params["q"] = str(q).strip().lower()
            params["fields"] = FILTER_FIELDS
        filt = ("($types IS NULL OR type(r) IN $types) AND ($cats IS NULL OR any(l IN labels(m) WHERE l IN $cats)) "
                "AND NOT elementId(m) IN $vis" + text)
        if order in ("most", "least"):
            # Rank by degree, but only among the first HUB_SAMPLE candidates (degree lookups are O(1) each).
            params["cap"] = HUB_SAMPLE
            recs = self.read(
                "UNWIND $ids AS id MATCH (n) WHERE elementId(n) = id "
                f"CALL (n) {{ MATCH (n)-[r]-(m) WHERE {filt} RETURN DISTINCT m LIMIT $cap }} "
                "WITH DISTINCT m WITH m, COUNT { (m)--() } AS deg "
                f"ORDER BY deg {'DESC' if order == 'most' else 'ASC'} SKIP $off LIMIT $lim RETURN m, deg",
                **params)
        else:
            # Streamed: no global ORDER BY, so a hub with millions of neighbors returns the first page at once.
            recs = self.read(
                "UNWIND $ids AS id MATCH (n) WHERE elementId(n) = id "
                f"MATCH (n)-[r]-(m) WHERE {filt} "
                "WITH DISTINCT m SKIP $off LIMIT $lim RETURN m, COUNT { (m)--() } AS deg",
                **params)
        more = len(recs) > page
        recs = recs[:page]
        new_nodes = [node_json(r["m"], r["deg"]) for r in recs]
        new_ids = [n["id"] for n in new_nodes]
        edge_cap = caps["remain_edges"]
        edges, edges_more = self.edges_for(new_ids, ids, vis, types, edge_cap)
        reasons = []
        message = None
        if more:
            reasons.append("node_budget" if page >= caps["remain_nodes"] and page < caps["expand_limit"] else "expand_limit")
            message = f"showing {len(new_nodes):,} of more neighbors"
        if edges_more:
            reasons.append("edge_budget")
            extra = f"edges stopped at {len(edges):,}"
            message = f"{message}; {extra}" if message else extra
        report = truncation(message, reasons, nodes_returned=len(new_nodes), edges_returned=len(edges))
        return {"nodes": new_nodes, "edges": edges, "offset": offset, "more": more,
                "truncated": report["truncated"], "truncation": report}

    def edges_for(self, new_ids, src_ids, visible, types=None, edge_limit=None):
        """Edges between the new nodes and anything already on screen.

        The walk starts at an endpoint whose degree is <= EDGE_WALK_MAX, so a hub
        (the call that times out when it is scanned) is never the start of the scan.
        The result stops at the edge budget.
        """
        if edge_limit is None:
            edge_limit = MAX_EDGES
        if not new_ids or edge_limit <= 0:
            return [], bool(new_ids and edge_limit <= 0)
        ends = list({*visible, *src_ids, *new_ids})
        lim = int(edge_limit) + 1
        recs = self.read(
            "UNWIND $new AS id MATCH (a) WHERE elementId(a) = id AND COUNT { (a)--() } <= $walk "
            "MATCH (a)-[r]-(b) WHERE elementId(b) IN $ends "
            "AND ($types IS NULL OR type(r) IN $types OR NOT elementId(b) IN $src) "
            "RETURN DISTINCT r LIMIT $lim",
            new=new_ids, src=list(src_ids), ends=ends, types=types or None, walk=EDGE_WALK_MAX, lim=lim)
        # New nodes that are themselves hubs were skipped above. Pick those edges up
        # from the other end, and only when that end is small enough to walk.
        if len(recs) <= edge_limit:
            more_recs = self.read(
                "UNWIND $src AS id MATCH (b) WHERE elementId(b) = id AND COUNT { (b)--() } <= $walk "
                "MATCH (b)-[r]-(a) WHERE elementId(a) IN $new "
                "AND ($types IS NULL OR type(r) IN $types) "
                "RETURN DISTINCT r LIMIT $lim",
                src=list(src_ids), new=new_ids, types=types or None, walk=EDGE_WALK_MAX, lim=lim)
            seen = {r["r"].element_id for r in recs}
            for r in more_recs:
                if r["r"].element_id not in seen:
                    recs.append(r)
                    seen.add(r["r"].element_id)
        more = len(recs) > edge_limit
        return [rel_json(r["r"]) for r in recs[:edge_limit]], more

    def edges_between(self, ids, body=None):
        caps = session_caps(body)
        edge_limit = caps["remain_edges"]
        if len(ids) < 2 or edge_limit <= 0:
            msg = None if edge_limit > 0 else f"canvas is full ({caps['max_edges']:,} edges)"
            report = truncation(msg, ["edge_budget"] if msg else [])
            return {"edges": [], "truncated": report["truncated"], "truncation": report}
        recs = self.read(
            "UNWIND $ids AS id MATCH (a) WHERE elementId(a) = id AND COUNT { (a)--() } <= $walk "
            "MATCH (a)-[r]-(b) WHERE elementId(b) IN $ids "
            "RETURN DISTINCT r LIMIT $lim",
            ids=list(ids), walk=EDGE_WALK_MAX, lim=int(edge_limit) + 1)
        more = len(recs) > edge_limit
        edges = [rel_json(r["r"]) for r in recs[:edge_limit]]
        message = f"edges stopped at {len(edges):,}" if more else None
        report = truncation(message, ["edge_budget"] if more else [], edges_returned=len(edges))
        return {"edges": edges, "truncated": report["truncated"], "truncation": report}

    def cypher(self, query: str, params=None, limit=None, body=None):
        check_read_only(query)
        caps = session_caps(body)
        if caps["remain_nodes"] <= 0:
            report = truncation(
                f"canvas is full ({caps['max_nodes']:,} nodes, {caps['max_edges']:,} edges)", ["node_budget"])
            return {"nodes": [], "edges": [], "columns": [], "rows": [], "truncated": True, "truncation": report}
        row_cap = max(1, min(_as_int(limit, caps["cypher_limit"]), caps["cypher_limit"], caps["remain_nodes"]))
        wrapped = apply_hard_limit(query, row_cap + 1)
        recs = self.read(wrapped, **(params or {}))
        row_more = len(recs) > row_cap
        recs = recs[:row_cap]
        nodes, edges, rows, cols = {}, {}, [], []

        def walk(v):
            if isinstance(v, Node):
                nodes[v.element_id] = v
            elif isinstance(v, Relationship):
                edges[v.element_id] = v
                nodes[v.start_node.element_id] = v.start_node
                nodes[v.end_node.element_id] = v.end_node
            elif isinstance(v, NPath):
                for x in v.nodes:
                    walk(x)
                for x in v.relationships:
                    walk(x)
            elif isinstance(v, (list, tuple)):
                for x in v:
                    walk(x)

        for rec in recs:
            cols = list(rec.keys())
            for v in rec.values():
                walk(v)
            rows.append([jsonable(v) if not isinstance(v, (Node, Relationship, NPath)) else f"<{type(v).__name__}>" for v in rec.values()])
        node_ids = list(nodes)
        node_more = len(node_ids) > caps["remain_nodes"]
        if node_more:
            node_ids = node_ids[:caps["remain_nodes"]]
            keep = set(node_ids)
            edges = {i: r for i, r in edges.items() if r.start_node.element_id in keep and r.end_node.element_id in keep}
            nodes = {i: n for i, n in nodes.items() if i in keep}
        edge_ids = list(edges)
        edge_more = len(edge_ids) > caps["remain_edges"]
        if edge_more:
            edge_ids = edge_ids[:caps["remain_edges"]]
            edges = {i: edges[i] for i in edge_ids}
        degs = {}
        if nodes:
            for r in self.read("MATCH (n) WHERE elementId(n) IN $ids RETURN elementId(n) AS id, COUNT { (n)--() } AS d", ids=list(nodes)):
                degs[r["id"]] = r["d"]
        reasons = []
        message = None
        if row_more or node_more:
            reasons.append("row_limit" if row_more else "node_budget")
            message = f"query stopped at {len(rows):,} of more rows"
        if edge_more:
            reasons.append("edge_budget")
            extra = f"edges stopped at {len(edges):,}"
            message = f"{message}; {extra}" if message else extra
        report = truncation(message, reasons, rows_returned=len(rows), nodes_returned=len(nodes), edges_returned=len(edges))
        return {"nodes": [node_json(nodes[i], degs.get(i)) for i in node_ids if i in nodes],
                "edges": [rel_json(edges[i]) for i in edge_ids if edges[i].start_node is not None],
                "columns": cols, "rows": rows[:50], "truncated": report["truncated"], "truncation": report}


GRAPH: Graph | None = None
SOURCES: dict = {}
# The source that one request names with ?on=<id>. It holds for that request only and leaves
# the active source alone, so two open pages can each stay on their own.
_ASKED = threading.local()
ACTIVE = "neo4j"
_CONN_LOCK = threading.Lock()
_TOKEN_ENV_BLOCKED = set(CREDENTIAL_KEYS) | (set(ENV_KEYS) - {"GRAPHQL_TOKEN"})


class UnconfiguredNeo4j:
    """Stand-in so the page can open before Neo4j has a password.

    An empty password is a real password. Only a missing one uses this object.
    """

    id = "neo4j"
    label = "Neo4j"
    kind = "neo4j"
    message = (
        "Neo4j has no password yet. Use Add Neo4j, or add a GraphQL connection. "
        "An empty password is allowed when Neo4j has none."
    )

    def status(self, consume_config_created=False):
        return {
            "connected": False, "read_only": True,
            "uri": redact_uri(os.environ.get("NEO4J_URI") or ""),
            "database": os.environ.get("NEO4J_DATABASE") or "",
            "server": "", "nodes": None, "edges": None, "error": self.message,
            "budget": budget_payload(consume_created=consume_config_created),
        }

    def _refuse(self, *args, **kwargs):
        raise ValueError(self.message)

    schema = search = nodes = neighbor_summary = expand = edges_between = cypher = _refuse

# Both sources implement these. The handlers call them and do not branch on
# the kind, except the source list itself.
SOURCE_METHODS = (
    "status", "schema", "search", "nodes", "neighbor_summary",
    "expand", "edges_between", "cypher",
)


def bind_sources(graph, config):
    """Configured sources only. Neo4j without a password is not a source.

    The page can still open. Add Neo4j or Add GraphQL creates the first source.
    When Neo4j is configured it stays active across a GraphQL save. When it is
    not, the GraphQL source that was just saved becomes the active one.
    """
    global GRAPH, SOURCES, ACTIVE
    GRAPH = graph
    sources = {}
    if graph is not None and not isinstance(graph, UnconfiguredNeo4j):
        sources["neo4j"] = graph
    for spec in resolve_graphql_sources(config):
        sources[spec["id"]] = GraphQLSource(spec, cache=schema_cache.default_cache())
        print(f"GraphQL source {spec['label']} ({spec['adapter']}) at {urlparse(spec['endpoint']).netloc}.")
    SOURCES = sources
    if ACTIVE not in sources:
        if "neo4j" in sources:
            ACTIVE = "neo4j"
        elif sources:
            ACTIVE = next(iter(sources))
        else:
            ACTIVE = ""


def current():
    asked = getattr(_ASKED, "source", None)
    if asked is not None:
        if asked not in SOURCES:
            raise ValueError("Unknown data source")
        return SOURCES[asked]
    if SOURCES:
        return SOURCES.get(ACTIVE) or SOURCES.get("neo4j") or next(iter(SOURCES.values()))
    return GRAPH


def source_catalog():
    rows = []
    for sid, src in SOURCES.items():
        row = {
            "id": getattr(src, "id", sid),
            "label": getattr(src, "label", sid),
            "kind": getattr(src, "kind", "neo4j"),
        }
        adapter = getattr(src, "adapter_name", None)
        if adapter:
            row["adapter"] = adapter
        if adapter == "wiz" and known_schema.for_source(src):
            row["known"] = known_schema.summary(known_schema.for_source(src))
        rows.append(row)
    return rows


def _secret_values():
    names = {"GRAPHQL_TOKEN", "GRAPHQL_CLIENT_SECRET", "NEO4J_PASSWORD"}
    extra = os.environ.get("GRAPHQL_TOKEN_ENV")
    if extra:
        names.add(extra)
    for src in SOURCES.values():
        env_name = getattr(src, "token_env", None)
        if env_name:
            names.add(env_name)
    for name in names:
        diagnostics.note_token_env(name)
    # An empty password is not a secret string. Scrubbing "" would blank the page.
    # The client id is not in this list: the connection form shows it.
    values = [value for name in names if (value := os.environ.get(name))]
    for value in values:
        diagnostics.note_secret(value)
    return values


def _scrub_public(value, secrets=()):
    if isinstance(value, str):
        for item in secrets or ():
            diagnostics.note_secret(item)
        return diagnostics.redact(value, secrets)
    if isinstance(value, dict):
        return {key: _scrub_public(item, secrets) for key, item in value.items()}
    if isinstance(value, list):
        return [_scrub_public(item, secrets) for item in value]
    return value


def public_status(consume=False):
    """Status for the active source, plus the list of sources. No token."""
    src = current()
    if isinstance(src, UnconfiguredNeo4j) or src is None:
        message = getattr(src, "message", None) or "No data connection. Use Add Neo4j or Add GraphQL."
        status = {
            "connected": False, "read_only": True,
            "uri": "", "database": "", "server": "",
            "nodes": None, "edges": None, "error": message,
            "budget": budget_payload(consume_created=consume),
            "source": {"id": "", "label": "No connection", "kind": "none"},
            "sources": source_catalog(),
        }
        return _scrub_public(status, _secret_values())
    kind = getattr(src, "kind", "neo4j")
    try:
        if kind == "neo4j":
            status = src.status(consume_config_created=consume)
        else:
            status = src.status()
            status["budget"] = budget_payload(consume_created=consume)
    except Exception as exc:  # noqa: BLE001
        status = {
            "connected": False, "read_only": True, "nodes": None, "edges": None,
            "server": "", "database": getattr(src, "label", ""),
            "error": str(exc)[:300],
            "budget": budget_payload(consume_created=consume),
        }
    status["source"] = {
        "id": getattr(src, "id", ACTIVE),
        "label": getattr(src, "label", ACTIVE),
        "kind": kind,
    }
    adapter = getattr(src, "adapter_name", None)
    if adapter:
        status["source"]["adapter"] = adapter
    if adapter == "wiz" and known_schema.for_source(src):
        status["source"]["known"] = known_schema.summary(known_schema.for_source(src))      # it can be shown before the tenant answers, or without
    status["sources"] = source_catalog()
    return _scrub_public(status, _secret_values())


def select_source(source_id):
    """Switch the view. The other source is left untouched."""
    global ACTIVE
    source_id = str(source_id or "")
    if source_id not in SOURCES:
        raise ValueError("Unknown data source")
    ACTIVE = source_id
    return public_status(consume=False)


def _cache_items(src):
    slots = src.cache_slots() if callable(getattr(src, "cache_slots", None)) else {}
    return [{"what": name, **slot.info()} for name, slot in slots.items()]


def cache_view(src=None):
    """The saved data schemas for the active source. It shows the folder name, never a secret."""
    src = current() if src is None else src
    cache = getattr(src, "disk_cache", None) or schema_cache.default_cache()
    folder = getattr(cache, "folder", None)
    usable = src is not None and not isinstance(src, UnconfiguredNeo4j)
    view = {
        "source": ({"id": getattr(src, "id", ""), "label": getattr(src, "label", ""),
                    "kind": getattr(src, "kind", "none")} if usable else {"id": "", "label": "", "kind": "none"}),
        "enabled": bool(getattr(cache, "enabled", False)),
        "folder": folder.name if folder is not None else "",
        "max_age": getattr(cache, "max_age", None),
        "items": _cache_items(src) if usable else [],
        # primary is the entry GET /api/schema reads. model is the one the data-model window reads.
        "primary": src.primary_cache() if usable and callable(getattr(src, "primary_cache", None)) else "",
        "model": src.model_cache() if usable and callable(getattr(src, "model_cache", None)) else "",
    }
    return _scrub_public(view, _secret_values())


def _cacheable(src):
    if src is None or isinstance(src, UnconfiguredNeo4j) or not callable(getattr(src, "cache_slots", None)):
        raise ValueError("No data connection. Use Add Neo4j or Add GraphQL.")
    return src.cache_slots()


def refresh_cache(src, what):
    """Start background rebuilds and return at once.

    schema is the model GET /api/schema reads. model is the one the data-model
    window reads. all is every saved model of the source.
    """
    slots = _cacheable(src)
    what = str(what or "schema")
    if what == "all":
        names = list(slots)
    elif what == "schema":
        names = [src.primary_cache()]
    elif what == "model":
        names = [src.model_cache()]
    elif what in slots:
        names = [what]
    else:
        raise ValueError(f"Refresh what? Use schema, model, all, or one of: {', '.join(slots)}.")
    states = {name: slots[name].refresh_background() for name in names}
    diagnostics.record("explorer", f"Schema cache refresh started: {', '.join(names)}.")
    return {"started": names, "states": states, "cache": cache_view(src)}


def clear_cache(src):
    _cacheable(src)
    dropped = src.clear_cache()
    diagnostics.record("explorer", f"Schema cache cleared for {getattr(src, 'label', '')}.")
    return {"cleared": dropped, "cache": cache_view(src)}


def schema_response(src, refresh=False, full=False, known=False):
    """The data schema plus how its saved copy stands. The cached object is not changed.

    known says that data/schemas/ has the whole model of this source. known=True gives that model, with the counts of the
    database on top. A Wiz tenant is not asked for it, and has no counts.
    """
    graphql = getattr(src, "kind", "") == "graphql"
    if known and (graphql or isinstance(src, UnconfiguredNeo4j)):
        held = known_schema.for_source(src)
        if held:
            return known_schema.merge(held)
    if full and getattr(src, "kind", "") == "graphql":
        model = src.schema(refresh=refresh, full=True)
        which = src.model_cache()
    else:
        model = src.schema(refresh=refresh)
        which = src.primary_cache() if callable(getattr(src, "primary_cache", None)) else None
    slots = src.cache_slots() if callable(getattr(src, "cache_slots", None)) else {}
    held = known_schema.for_source(src, None if graphql else model)
    out = dict(model)
    if held:
        out = known_schema.merge(held, model) if known else {**out, "known": known_schema.summary(held, None if graphql else model)}
    if which in slots:
        out["cache"] = _scrub_public({"what": which, **slots[which].info()}, _secret_values())
    return out


def _builtin_file(src):
    """The built-in library file for a source, or None when it has none."""
    if src is None or isinstance(src, UnconfiguredNeo4j):
        return None
    kind = getattr(src, "kind", "")
    if kind == "neo4j":
        return "cartography-queries.json"
    if kind == "graphql" and getattr(src, "adapter_name", "") == "wiz":
        return "wiz-queries.json"
    return None


def _builtin_slug(text):
    """A short id word from a name: lower case letters and digits joined by hyphens."""
    return re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")[:60].strip("-")


def builtin_queries(src):
    """The read-only built-ins with stable ids: builtin:<file stem>:<slug>.

    The slug comes from the entry's "id" field, or else from its name. It does
    not come from the entry's place in the file, so a new entry or a removed
    one does not move the ids that hidden_builtins holds. Two entries with the
    same slug get -2, -3, and so on, in file order.
    """
    name = _builtin_file(src)
    if not name:
        return []
    stem = name.rsplit(".", 1)[0]
    kind = "cypher" if getattr(src, "kind", "") == "neo4j" else "graphql"
    out = []
    used = set()
    for index, item in enumerate(json.loads((ROOT / "data" / name).read_text())):
        slug = _builtin_slug(item.get("id")) or _builtin_slug(item.get("name")) or f"query-{index + 1}"
        base, n = slug, 1
        while slug in used:
            n += 1
            slug = f"{base}-{n}"
        used.add(slug)
        entry = {"id": f"builtin:{stem}:{slug}", "name": item.get("name") or f"Query {index + 1}",
                 "description": item.get("description") or "", "tags": list(item.get("tags") or []),
                 "kind": kind, "builtin": True, "editable": False}
        if kind == "cypher":
            entry["cypher"] = item.get("cypher") or ""
        else:
            entry["graphql"] = item.get("graphql") or ""
            entry["variables"] = dict(item.get("variables") or {})
        out.append(entry)
    return out


def query_source(src):
    """The saved-query identity of a connection, or None when it cannot keep queries.

    Neo4j is keyed by URI and database. A GraphQL source is keyed by endpoint,
    adapter, and project. The label shows the host without any user or password.
    A GraphQL adapter that cannot run documents has no saved queries.
    """
    if src is None or isinstance(src, UnconfiguredNeo4j):
        return None
    kind = getattr(src, "kind", "")
    if kind == "neo4j":
        uri = redact_uri(str(getattr(src, "uri", "") or ""))
        db = str(getattr(src, "db", "") or "neo4j")
        # The key is a hash of the connection. The label names no host, because the
        # file is readable and a host can be internal.
        return {"key": query_store.source_key("neo4j", uri, db), "kind": "cypher",
                "label": f"Neo4j / {db}"}
    if kind == "graphql" and getattr(src, "adapter_name", "") == "wiz":
        endpoint = str(getattr(src, "endpoint", "") or "")
        adapter = str(getattr(src, "adapter_name", "") or "")
        project = str(getattr(src, "project_id", "") or "*")
        label = str(getattr(src, "label", "") or "Wiz")
        return {"key": query_store.source_key("graphql", endpoint, adapter, project), "kind": "graphql",
                "label": f"{label} project {project}"}
    return None


def queries_path():
    """gx.queries.json beside gx.local.json, or GX_QUERIES."""
    raw = (os.environ.get("GX_QUERIES") or "").strip()
    if raw:
        return Path(raw).expanduser()
    return config_path().parent / "gx.queries.json"


def validate_query_body(kind, text):
    """The run-time read-only check, used at save time with the same message.

    A GraphQL document must also be well formed: braces, brackets, and
    definitions. Cypher syntax needs the database, so check_syntax does it.
    """
    if kind == "cypher":
        check_read_only(text)
    elif kind == "graphql":
        assert_query_only(text)
        assert_well_formed(text)
    else:
        raise ValueError("Unknown query kind")


def check_syntax(src, kind, text):
    """Parse the query on its source without running it. Return a short note for the page.

    Cypher goes to Neo4j as EXPLAIN in a read transaction, which plans the
    statement and reads no data. A syntax error raises with the Neo4j
    message. When Neo4j cannot be reached, the note says the syntax was not
    checked. GraphQL fields and types are checked only by the tenant, so the
    note says to use Preview.
    """
    if kind == "graphql":
        return "The document is well formed and has no mutation. Preview runs it on the tenant."
    explain = getattr(src, "explain", None)
    if not callable(explain):
        return "No write clauses found. Preview runs it to check the syntax."
    try:
        explain(text)
    except neo4j.exceptions.Neo4jError as exc:
        code = str(getattr(exc, "code", "") or "")
        if ".Statement." in code or "Syntax" in code or "Semantic" in code:
            message = getattr(exc, "message", None) or str(exc)
            raise ValueError(f"Neo4j cannot parse the query: {message}") from exc
        return "No write clauses found. Neo4j did not check the syntax, so use Preview."
    except Exception:  # noqa: BLE001
        return "No write clauses found. Neo4j is not reachable, so the syntax is not checked."
    return "No write clauses found, and Neo4j parsed the query."


def query_library(src=None):
    """Saved queries for the source that is open.

    Built-ins that the user has not hidden come first, then the user's own
    queries for this connection. A generic GraphQL endpoint and a run with no
    connection have none.
    """
    src = current() if src is None else src
    store = query_source(src)
    builtins = builtin_queries(src)
    if store is None:
        return builtins
    return query_store.list_queries(queries_path(), store, builtins)


class RouteNotFound(Exception):
    """A saved-query path or method that the API does not have. The handler answers 404."""


def _store_for(src):
    store = query_source(src)
    if store is None:
        if src is None or isinstance(src, UnconfiguredNeo4j):
            raise ValueError("Add a data connection before saving a query.")
        raise ValueError("This connection cannot run saved queries, so it cannot save one.")
    return store


def query_action(src, method, action, body=None):
    """One saved-query request. Every reply that changes the list carries the new list."""
    store = _store_for(src)
    path = queries_path()
    builtins = builtin_queries(src)

    def listed(extra):
        return {**extra, "queries": query_store.list_queries(path, store, builtins)}

    if method == "POST" and action == "":
        return listed({"query": query_store.create(path, store, body, validate_query_body, builtins)})
    if method == "POST" and action == "validate":
        clean = query_store.check_body(store, body, validate_query_body)
        note = check_syntax(src, clean["kind"], clean[clean["kind"]])
        return {"ok": True, "kind": clean["kind"], "note": note}
    if method == "POST" and action == "restore-builtins":
        ids = body.get("ids") if isinstance(body, dict) else None
        return listed(query_store.restore_builtins(path, store, builtins, ids))
    if method == "POST" and action == "import":
        return listed(query_store.import_queries(path, store, body, validate_query_body))
    if method == "GET" and action == "export":
        return query_store.export_queries(path, store)
    if method == "PUT" and query_store.is_query_id(action):
        return listed(query_store.update(path, store, action, body, validate_query_body, builtins))
    if method == "DELETE" and query_store.is_query_id(action):
        return listed(query_store.delete(path, store, action, builtins))
    raise RouteNotFound("not found")


def _plain(value, label):
    text = "" if value is None else str(value)
    if "\n" in text or "\r" in text:
        raise ValueError(f"{label} cannot contain a line break")
    return text


def _public_auth_url():
    raw = (os.environ.get("GRAPHQL_AUTH_URL") or "").strip()
    if raw and _clean_endpoint(raw) is None:
        return ""
    return raw


def connection_view():
    """Settings the page can show. The password and the token stay out."""
    load_credential_env()
    load_graphql_env()
    token_env = (os.environ.get("GRAPHQL_TOKEN_ENV") or "GRAPHQL_TOKEN").strip() or "GRAPHQL_TOKEN"
    if not _ENV_RE.fullmatch(token_env):
        token_env = "GRAPHQL_TOKEN"
    endpoint = (os.environ.get("GRAPHQL_ENDPOINT") or "").strip()
    if endpoint and _clean_endpoint(endpoint) is None:
        endpoint = ""
    view = {
        "file": dotenv_path().name,
        "neo4j": {
            "uri": redact_uri((os.environ.get("NEO4J_URI") or "bolt://localhost:7687").strip()),
            "user": (os.environ.get("NEO4J_USER") or "neo4j").strip() or "neo4j",
            "database": (os.environ.get("NEO4J_DATABASE") or "neo4j").strip() or "neo4j",
            "password_set": "NEO4J_PASSWORD" in os.environ,
        },
        "graphql": {
            "endpoint": endpoint,
            "label": os.environ.get("GRAPHQL_LABEL") or "",
            "adapter": os.environ.get("GRAPHQL_ADAPTER") or "",
            "id": os.environ.get("GRAPHQL_ID") or "",
            "token_env": token_env,
            "project_id": os.environ.get("GRAPHQL_PROJECT_ID") or "",
            "client_id": _client_id(os.environ.get("GRAPHQL_CLIENT_ID")),
            "auth_url": _public_auth_url(),
            "secret_set": bool(os.environ.get("GRAPHQL_CLIENT_SECRET")),
            "token_set": bool(os.environ.get(token_env)),
        },
        # The Wiz domains and token hosts. The page reads this table, not a copy.
        "wiz_offerings": wiz_offerings_public(),
    }
    return _scrub_public(view, _secret_values())


def _close_driver(graph):
    driver = getattr(graph, "driver", None)
    if driver is None:
        return
    try:
        driver.close()
    except Exception:  # noqa: BLE001
        pass


def _fresh_process():
    return os.environ.get("GX_FRESH") == "1"


def _drop_saved_connection():
    """Forget connection variables for this process. The .env file stays."""
    token_env = (os.environ.get("GRAPHQL_TOKEN_ENV") or "").strip()
    for key in (*CREDENTIAL_KEYS, *ENV_KEYS):
        os.environ.pop(key, None)
    if token_env and _ENV_RE.fullmatch(token_env):
        os.environ.pop(token_env, None)
    os.environ["GX_FRESH"] = "1"


def _unconfigured():
    graph = UnconfiguredNeo4j()
    if _fresh_process():
        graph.message = (
            "This run started with no data connection. Use Add Neo4j or Add GraphQL. "
            "The saved connection stays in .env for the next start."
        )
    return graph


def _reconnect():
    """Rebuild Neo4j and GraphQL from the environment after Data connection saves."""
    global GRAPH
    old = GRAPH
    try:
        settings = neo4j_settings()
    except Neo4jConfigError as e:
        if not e.missing_password:
            raise ValueError(str(e)) from e
        graph = _unconfigured()
    else:
        graph = Graph(settings)
    cfg = ensure_config()
    bind_sources(graph, cfg)
    if old is not None and old is not graph:
        _close_driver(old)


def save_connection(body):
    """Write Neo4j and GraphQL into the gitignored env file and use them now.

    A blank password or token keeps the saved value. A password of "" is stored
    when Neo4j has none. Secrets are not written to gx.local.json.
    """
    if not isinstance(body, dict):
        raise ValueError("connection settings must be an object")
    with _CONN_LOCK:
        load_credential_env()
        load_graphql_env()
        neo = body.get("neo4j") if isinstance(body.get("neo4j"), dict) else {}
        graphql = body.get("graphql") if isinstance(body.get("graphql"), dict) else {}
        clear = bool(graphql.get("clear"))
        endpoint_raw = _plain(graphql.get("endpoint") or "", "endpoint").strip()
        saving_graphql = bool(endpoint_raw) and not clear
        password_in_body = "password" in neo
        password_already = "NEO4J_PASSWORD" in os.environ
        if not password_in_body and not password_already and not saving_graphql and not clear:
            raise ValueError(
                "Save a Neo4j password, or a GraphQL endpoint. "
                "An empty password is allowed when Neo4j has none.")
        updates = {}
        remove = []
        skip_neo = (not password_in_body) and (not password_already) and (saving_graphql or clear)
        if not skip_neo and (password_in_body or password_already or neo.get("uri") or neo.get("user") or neo.get("database")):
            uri = _plain(neo.get("uri") or os.environ.get("NEO4J_URI") or "bolt://localhost:7687", "URI").strip()
            user = _plain(neo.get("user") or os.environ.get("NEO4J_USER") or "neo4j", "user").strip() or "neo4j"
            if "database" in neo:
                database = _plain(neo.get("database"), "database").strip() or "neo4j"
            else:
                database = _plain(os.environ.get("NEO4J_DATABASE") or "neo4j", "database").strip() or "neo4j"
            if "://" not in uri:
                raise ValueError("NEO4J_URI must be a bolt or neo4j URL, such as bolt://127.0.0.1:7687")
            parts = urlsplit(uri)
            if parts.username is not None or parts.password is not None:
                raise ValueError(
                    "NEO4J_URI includes a user or a password. Keep the URI as the host, "
                    "and set the user and password in their own fields.")
            updates["NEO4J_URI"] = uri
            updates["NEO4J_USER"] = user
            updates["NEO4J_DATABASE"] = database
            if password_in_body:
                updates["NEO4J_PASSWORD"] = _plain(neo.get("password"), "password")
        if clear:
            remove.extend([
                "GRAPHQL_ENDPOINT", "GRAPHQL_TOKEN", "GRAPHQL_CLIENT_ID", "GRAPHQL_CLIENT_SECRET",
                "GRAPHQL_AUTH_URL", "GRAPHQL_ADAPTER", "GRAPHQL_LABEL", "GRAPHQL_ID",
                "GRAPHQL_TOKEN_ENV", "GRAPHQL_PROJECT_ID",
            ])
            custom = (os.environ.get("GRAPHQL_TOKEN_ENV") or "").strip()
            if custom and _ENV_RE.fullmatch(custom) and custom not in remove:
                remove.append(custom)
        elif saving_graphql:
            cleaned = _clean_endpoint(endpoint_raw)
            if not cleaned:
                raise ValueError(
                    "The GraphQL endpoint must be an http or https URL without a user, a password, or a token.")
            updates["GRAPHQL_ENDPOINT"] = cleaned
            if "label" in graphql:
                label = _plain(graphql.get("label") or "", "label").strip()
                if label:
                    updates["GRAPHQL_LABEL"] = label[:80]
                else:
                    remove.append("GRAPHQL_LABEL")
            if "adapter" in graphql:
                adapter = _plain(graphql.get("adapter") or "", "adapter").strip().lower()
                if adapter in ("wiz", "generic"):
                    updates["GRAPHQL_ADAPTER"] = adapter
                elif adapter == "":
                    remove.append("GRAPHQL_ADAPTER")
                else:
                    raise ValueError("The GraphQL adapter is wiz or generic.")
            if "id" in graphql:
                ident = _plain(graphql.get("id") or "", "id").strip()
                if ident == "neo4j":
                    raise ValueError("A GraphQL source cannot use the id neo4j.")
                if ident and not _ID_RE.fullmatch(ident):
                    raise ValueError("The GraphQL id must start with a letter and use letters, numbers, _ or -.")
                if ident:
                    updates["GRAPHQL_ID"] = ident
                else:
                    remove.append("GRAPHQL_ID")
            if "project_id" in graphql:
                project = _plain(graphql.get("project_id") or "", "project").strip()
                if project:
                    updates["GRAPHQL_PROJECT_ID"] = project[:200]
                else:
                    remove.append("GRAPHQL_PROJECT_ID")
            if "client_id" in graphql:
                client_id = _client_id(_plain(graphql.get("client_id") or "", "client id"))
                if client_id:
                    updates["GRAPHQL_CLIENT_ID"] = client_id
                else:
                    remove.append("GRAPHQL_CLIENT_ID")
            if "client_secret" in graphql and str(graphql.get("client_secret") or "") != "":
                updates["GRAPHQL_CLIENT_SECRET"] = _plain(graphql.get("client_secret"), "client secret")
            if "auth_url" in graphql:
                auth_raw = _plain(graphql.get("auth_url") or "", "auth URL").strip()
                if auth_raw:
                    auth = _clean_endpoint(auth_raw)
                    if not auth:
                        raise ValueError(
                            "The auth URL must be an http or https URL without a user, a password, or a token.")
                    updates["GRAPHQL_AUTH_URL"] = auth
                else:
                    remove.append("GRAPHQL_AUTH_URL")
            previous_env = (os.environ.get("GRAPHQL_TOKEN_ENV") or "GRAPHQL_TOKEN").strip() or "GRAPHQL_TOKEN"
            token_env = _plain(graphql.get("token_env") or previous_env, "token variable").strip() or "GRAPHQL_TOKEN"
            if not _ENV_RE.fullmatch(token_env) or token_env in _TOKEN_ENV_BLOCKED:
                raise ValueError("The token variable name is not usable.")
            if graphql.get("token_env"):
                updates["GRAPHQL_TOKEN_ENV"] = token_env
            if "token" in graphql and str(graphql.get("token") or "") != "":
                updates[token_env] = _plain(graphql.get("token"), "token")
            elif token_env != previous_env and os.environ.get(previous_env) and token_env not in os.environ:
                updates[token_env] = os.environ[previous_env]
        remove = [key for key in remove if key not in updates]
        try:
            update_dotenv(updates, remove=remove)
        except Neo4jConfigError as e:
            raise ValueError(str(e)) from e
        for key in remove:
            os.environ.pop(key, None)
        for key, value in updates.items():
            os.environ[key] = "" if value is None else str(value)
        _reconnect()
        print("Data connection saved.")
        diagnostics.record("explorer", "Data connection saved.")
        return {"connection": connection_view(), "status": public_status(consume=False)}


def _test_message(exc, extra):
    secrets = [value for value in (_secret_values() + list(extra)) if value]
    return _scrub_public(str(exc), secrets)[:300] or "The connection failed."


def test_connection(body):
    """Probe the form values. Nothing is written to .env."""
    if not isinstance(body, dict):
        raise ValueError("connection settings must be an object")
    kind = str(body.get("kind") or "")
    if kind == "neo4j":
        return _test_neo4j(body.get("neo4j") if isinstance(body.get("neo4j"), dict) else {})
    if kind == "graphql":
        return _test_graphql(body.get("graphql") if isinstance(body.get("graphql"), dict) else {})
    raise ValueError("Choose Neo4j or GraphQL to test.")


def _test_neo4j(neo):
    load_credential_env()
    uri = _plain(neo.get("uri") or os.environ.get("NEO4J_URI") or "bolt://localhost:7687", "URI").strip()
    user = _plain(neo.get("user") or os.environ.get("NEO4J_USER") or "neo4j", "user").strip() or "neo4j"
    database = _plain(neo.get("database") or os.environ.get("NEO4J_DATABASE") or "neo4j", "database").strip() or "neo4j"
    if "password" in neo:
        password = _plain(neo.get("password"), "password")
    elif "NEO4J_PASSWORD" in os.environ:
        password = os.environ.get("NEO4J_PASSWORD")
        if password is None:
            password = ""
    else:
        raise ValueError("Enter a password, or choose No password.")
    if "://" not in uri:
        raise ValueError("NEO4J_URI must be a bolt or neo4j URL, such as bolt://127.0.0.1:7687")
    parts = urlsplit(uri)
    if parts.username is not None or parts.password is not None:
        raise ValueError(
            "NEO4J_URI includes a user or a password. Keep the URI as the host, "
            "and set the user and password in their own fields.")
    driver = GraphDatabase.driver(uri, auth=(user, password), connection_timeout=5)
    try:
        def work(tx):
            return tx.run("RETURN 1 AS ok").single()
        with driver.session(database=database, default_access_mode=READ_ACCESS) as session:
            session.execute_read(neo4j.unit_of_work(timeout=8)(work))
    except Exception as exc:  # noqa: BLE001
        message = _test_message(exc, [password])
        diagnostics.record("explorer", f"Neo4j connection test failed: {message}")
        return {"ok": False, "message": message}
    finally:
        try:
            driver.close()
        except Exception:  # noqa: BLE001
            pass
    diagnostics.record("explorer", "Neo4j connection test succeeded.")
    return {"ok": True, "message": "Neo4j answered."}


def _test_graphql(graphql):
    load_graphql_env()
    endpoint_raw = _plain(graphql.get("endpoint") or os.environ.get("GRAPHQL_ENDPOINT") or "", "endpoint").strip()
    endpoint = _clean_endpoint(endpoint_raw)
    if not endpoint:
        raise ValueError(
            "The GraphQL endpoint must be an http or https URL without a user, a password, or a token.")
    token_env = _plain(graphql.get("token_env") or os.environ.get("GRAPHQL_TOKEN_ENV") or "GRAPHQL_TOKEN", "token variable").strip() or "GRAPHQL_TOKEN"
    if not _ENV_RE.fullmatch(token_env) or token_env in _TOKEN_ENV_BLOCKED:
        raise ValueError("The token variable name is not usable.")
    token = None
    if "token" in graphql and str(graphql.get("token") or "") != "":
        token = _plain(graphql.get("token"), "token")
    elif os.environ.get(token_env):
        token = os.environ.get(token_env)
    client_id = _client_id(_plain(graphql.get("client_id") if "client_id" in graphql else os.environ.get("GRAPHQL_CLIENT_ID"), "client id"))
    if "client_secret" in graphql and str(graphql.get("client_secret") or "") != "":
        secret = _plain(graphql.get("client_secret"), "client secret")
    elif os.environ.get("GRAPHQL_CLIENT_SECRET"):
        secret = os.environ.get("GRAPHQL_CLIENT_SECRET")
    else:
        secret = ""
    auth_raw = _plain(graphql.get("auth_url") if "auth_url" in graphql else (os.environ.get("GRAPHQL_AUTH_URL") or ""), "auth URL").strip()
    if auth_raw:
        auth = _clean_endpoint(auth_raw)
        if not auth:
            raise ValueError("The auth URL must be an http or https URL without a user, a password, or a token.")
    else:
        auth = wiz_auth_url(endpoint)
    if not token and not (client_id and secret and auth):
        raise ValueError("Add a bearer token, or a Wiz client id and client secret.")
    client = GraphQLClient(
        endpoint, token_env, token=token, client_id=client_id or None,
        client_secret=secret, auth_url=auth, timeout=8, max_retries=0, result_ttl=0,
    )
    try:
        client.execute("{ __typename }")
    except TokenExpired:
        message = "token expired"
        ok = False
    except Exception as exc:  # noqa: BLE001
        message = _test_message(exc, [token, secret])
        ok = False
    else:
        message = "GraphQL answered."
        ok = True
    diagnostics.record("explorer", f"GraphQL connection test: {message}")
    return {"ok": ok, "message": message}


def _log_cypher(statement, result=None, error=None):
    """One Cypher statement in the query log. The password is not part of the statement."""
    text = str(statement or "").strip()
    if error is not None:
        outcome = f"-> {error}"
    elif isinstance(result, dict):
        outcome = f"-> {len(result.get('nodes') or [])} nodes, {len(result.get('edges') or [])} edges"
        note = (result.get("truncation") or {}).get("message")
        if note:
            outcome = f"{outcome}, {note}"
    else:
        outcome = "-> done"
    diagnostics.record("query", f"Cypher\n{text}\n{outcome}")


# The largest request body the explorer reads. Saved-query routes use the store limit.
BODY_LIMIT = 16 * 1024 * 1024
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "[::1]"}


class BadRequest(Exception):
    """A request that the handler refuses before it reads the body. code is the HTTP status."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _finite_json(value):
    """A copy of value with each NaN or infinite number set to None."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {key: _finite_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_finite_json(item) for item in value]
    return value


def _host_name(host):
    """The host part of a Host header, lower case, with no port."""
    text = str(host or "").strip().lower()
    if text.startswith("["):
        return text[:text.find("]") + 1] if "]" in text else text
    return text.rsplit(":", 1)[0] if text.count(":") == 1 else text


def _allowed_host(host, bound):
    """True for a Host header that names this machine, an IP address, or the listening address.

    DNS rebinding needs a host name, so an IP address is safe to allow. That
    keeps HOST=0.0.0.0 usable from another machine by its address.
    GX_ALLOWED_HOSTS adds more names, separated by commas.
    """
    name = _host_name(host)
    if not name:
        return True
    try:
        ipaddress.ip_address(name.strip("[]"))
        return True
    except ValueError:
        pass
    listen = str((bound or ("",))[0] or "").lower()
    extra = {item.strip().lower() for item in (os.environ.get("GX_ALLOWED_HOSTS") or "").split(",") if item.strip()}
    return name in _LOCAL_HOSTS or name == listen or name in extra


def _same_origin(origin, host):
    """True when the Origin header is http://<Host header>."""
    parts = urlsplit(origin)
    return parts.scheme in ("http", "https") and bool(parts.netloc) and parts.netloc.lower() == str(host or "").strip().lower()


class Handler(BaseHTTPRequestHandler):
    server_version = "GraphExplorer/0.1"

    def log_message(self, fmt, *args):
        line = _scrub_public(fmt % args, _secret_values())
        diagnostics.record("server", line)
        if os.environ.get("QUIET") != "1":
            sys.stderr.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), line))

    def _send(self, code, body: bytes, ctype="application/json", extra=()):
        self.send_response(code)
        for name, value in extra:
            self.send_header(name, value)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        try:
            body = json.dumps(obj, allow_nan=False).encode()
        except ValueError:
            # NaN and Infinity are not JSON, and the page cannot parse them. They go as null.
            body = json.dumps(_finite_json(obj), allow_nan=False).encode()
        self._send(code, body)

    def _body(self, limit=None):
        raw = (self.headers.get("Content-Length") or "").strip()
        if not raw:
            n = 0
        elif raw.isdigit():
            n = int(raw)
        else:
            raise BadRequest(400, "The Content-Length header must be a whole number of bytes.")
        if limit is None:
            limit = BODY_LIMIT
        if n > limit:
            raise BadRequest(413, f"The request is larger than {limit // (1024 * 1024)} MB.")
        return json.loads(self.rfile.read(n) or b"{}")

    def _refuse_cross_site(self):
        """Refuse a write that a page on another site, or a rebound host name, could send.

        A browser sends text/plain and form posts with no CORS preflight, so a
        write must say application/json. Origin, when the browser sends it,
        must be this server. Host must name this machine, or the address the
        server listens on, so DNS rebinding cannot read or write through it.
        Returns True when the request was refused and an answer was sent.
        """
        if not _allowed_host(self.headers.get("Host"), self.server.server_address):
            self._json({"error": "This explorer answers requests for localhost or an IP address only. "
                                 "GX_ALLOWED_HOSTS adds a host name."}, 403)
            return True
        if self.command == "GET":
            return False
        origin = (self.headers.get("Origin") or "").strip()
        if origin and not _same_origin(origin, self.headers.get("Host")):
            self._json({"error": "A request from another site is refused."}, 403)
            return True
        length = (self.headers.get("Content-Length") or "").strip()
        ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
        if length not in ("", "0") and ctype != "application/json":
            self._json({"error": "Send the request body as application/json."}, 415)
            return True
        return False

    def _query_route(self, path):
        """The action after /api/queries, or None when the path is not a saved-query route."""
        if path == "/api/queries":
            return ""
        if path.startswith("/api/queries/"):
            return unquote(path[len("/api/queries/"):])
        return None

    def _api_error(self, exc):
        secrets = _secret_values()
        if isinstance(exc, BadRequest):
            return self._json({"error": str(exc)}, exc.code)
        if isinstance(exc, query_store.QueryNotFound):
            return self._json({"error": str(exc)}, 404)
        if isinstance(exc, json.JSONDecodeError):
            return self._json({"error": "The request body is not valid JSON."}, 400)
        if isinstance(exc, TokenExpired):
            return self._json({"error": "token expired"}, 401)
        if isinstance(exc, RateLimited):
            return self._json({"error": "The GraphQL API asked us to slow down (HTTP 429)."}, 429)
        if isinstance(exc, QueryRejected):
            return self._json({"error": _scrub_public(str(exc), secrets)}, 400)
        if isinstance(exc, PermissionError):
            return self._json({"error": _scrub_public(str(exc), secrets)}, 403)
        if isinstance(exc, (ValueError, GraphQLConfigError)):
            return self._json({"error": _scrub_public(str(exc), secrets)}, 400)
        if isinstance(exc, neo4j.exceptions.Neo4jError):
            return self._json({"error": _scrub_public(f"{exc.code}: {exc.message}", secrets)}, 400)
        if isinstance(exc, QueryTimeout):
            return self._json({"error": _scrub_public(str(exc), secrets)}, 504)
        if isinstance(exc, GraphQLCallError):
            return self._json({"error": _scrub_public(str(exc), secrets)}, 502)
        return self._json({"error": _scrub_public(str(exc), secrets)}, 500)

    def do_GET(self):
        if self._refuse_cross_site():
            return None
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            _ASKED.source = q.get("on")
            src = current()
            if u.path == "/api/status":
                return self._json(public_status(consume=True))
            if u.path == "/api/sources":
                return self._json(_scrub_public(source_catalog(), _secret_values()))
            if u.path == "/api/connection":
                return self._json(connection_view())
            if u.path == "/api/diagnostics":
                return self._json({"entries": _scrub_public(diagnostics.snapshot(q.get("source")), _secret_values())})
            if u.path == "/api/schema":
                # full=1 asks a GraphQL source for its whole data schema. Neo4j has one model.
                return self._json(schema_response(src, refresh=q.get("refresh") == "1", full=q.get("full") == "1", known=q.get("known") == "1"))
            if u.path == "/api/cache":
                return self._json(cache_view(src))
            if u.path == "/api/styles":
                return self._json(CFG)
            if u.path == "/api/queries":
                return self._json(query_library(src))
            if u.path == "/api/queries/export":
                return self._json(query_action(src, "GET", "export"))
            if u.path == "/api/search":
                return self._json(src.search(q.get("q", ""), q.get("type", "node"), q.get("category") or None, q.get("prop") or None,
                                             q.get("value"), int(q.get("limit", 20)), int(q.get("offset", 0)), q.get("fuzzy") == "1"))
        except Exception as e:  # noqa: BLE001
            if isinstance(e, (TokenExpired, RateLimited, QueryRejected, GraphQLCallError, GraphQLConfigError, ValueError)):
                return self._api_error(e)
            return self._json({"error": _scrub_public(str(e), _secret_values())}, 500)
        path = (STATIC / (u.path.lstrip("/") or "index.html")).resolve()
        if u.path == "/":
            path = STATIC / "index.html"
        if not str(path).startswith(str(STATIC)) or not path.is_file():
            return self._send(404, b"not found", "text/plain")
        self._send_file(path)

    def _send_file(self, path):
        """A static file, or the one part of it that Range asks for. Safari plays no video without that, and no browser can jump in one."""
        data, ctype = path.read_bytes(), mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        size, whole = len(data), [("Accept-Ranges", "bytes")]
        m = re.fullmatch(r"bytes=([0-9]{0,18})-([0-9]{0,18})", (self.headers.get("Range") or "").strip())
        if not m or not (m[1] or m[2]) or (m[1] and m[2] and int(m[2]) < int(m[1])):
            return self._send(200, data, ctype, whole)  # no range, several, or one that means nothing: the whole file
        first = int(m[1]) if m[1] else max(0, size - int(m[2]))
        last = min(int(m[2]), size - 1) if m[1] and m[2] else size - 1
        if first >= size:
            return self._send(416, b"", ctype, [*whole, ("Content-Range", f"bytes */{size}")])
        return self._send(206, data[first:last + 1], ctype, [*whole, ("Content-Range", f"bytes {first}-{last}/{size}")])

    def do_POST(self):
        if self._refuse_cross_site():
            return None
        u = urlparse(self.path)
        try:
            _ASKED.source = parse_qs(u.query).get("on", [None])[0]
            src = current()
            action = self._query_route(u.path)
            if action is not None:
                return self._json(query_action(src, "POST", action, self._body(query_store.FILE_MAX)))
            b = self._body()
            if u.path == "/api/connection/test":
                return self._json(test_connection(b))
            if u.path == "/api/connection":
                return self._json(save_connection(b))
            if u.path == "/api/source":
                return self._json(select_source(b.get("id")))
            if u.path == "/api/cache/refresh":
                return self._json(refresh_cache(src, b.get("what") if isinstance(b, dict) else None))
            if u.path == "/api/cache/clear":
                return self._json(clear_cache(src))
            if u.path == "/api/nodes":
                return self._json(src.nodes(b["ids"]))
            if u.path == "/api/neighbors":
                return self._json(src.neighbor_summary(b["ids"], b.get("visible", [])))
            if u.path == "/api/budget/suggest":
                return self._json(suggest_for(b))
            if u.path == "/api/budget/refine":
                return self._json(refine_config(b))
            if u.path == "/api/budget":
                return self._json({"config": save_config(b), "config_file": config_path().name})
            if u.path == "/api/expand":
                return self._json(src.expand(b.get("ids") or [], b.get("visible") or [], b.get("categories"), b.get("types"),
                                             b.get("limit", EXPAND_LIMIT), b.get("order", "neighbors"), b.get("offset", 0),
                                             b.get("q") or None, b))
            if u.path == "/api/edges-between":
                return self._json(src.edges_between(b.get("ids") or [], b))
            if u.path == "/api/cypher":
                statement = str(b.get("query") or "")
                try:
                    result = src.cypher(statement, b.get("params"), int(b.get("limit", CYPHER_ROW_LIMIT)), b)
                except Exception as exc:
                    _log_cypher(statement, error=exc)
                    raise
                _log_cypher(statement, result)
                return self._json(result)
            if u.path == "/api/graphql":
                run = getattr(src, "run_document", None)
                if not callable(run):
                    raise ValueError("This source has no GraphQL. Switch to a GraphQL connection to run this query.")
                caps = session_caps(b)
                limit = min(caps["cypher_limit"], caps["remain_nodes"])
                return self._json(run(b.get("document") or "", b.get("variables"), limit))
        except RouteNotFound:
            return self._send(404, b"not found", "text/plain")
        except Exception as e:  # noqa: BLE001
            return self._api_error(e)
        self._send(404, b"not found", "text/plain")

    def _query_write(self, method):
        if self._refuse_cross_site():
            return None
        u = urlparse(self.path)
        action = self._query_route(u.path)
        if not action:
            return self._send(404, b"not found", "text/plain")
        try:
            _ASKED.source = parse_qs(u.query).get("on", [None])[0]
            body = self._body(query_store.FILE_MAX) if method == "PUT" else None
            return self._json(query_action(current(), method, action, body))
        except RouteNotFound:
            return self._send(404, b"not found", "text/plain")
        except Exception as e:  # noqa: BLE001
            return self._api_error(e)

    def do_PUT(self):
        return self._query_write("PUT")

    def do_DELETE(self):
        return self._query_write("DELETE")


def main():
    graph = None
    if "--fresh" in sys.argv[1:] or _fresh_process():
        _drop_saved_connection()
        print(
            "This run has no data connection. The saved .env is left as it is. "
            "Use Add Neo4j or Add GraphQL.",
            flush=True)
        graph = _unconfigured()
    else:
        try:
            settings = neo4j_settings()
        except Neo4jConfigError as e:
            if not e.missing_password:
                print(f"error: {diagnostics.redact(e)}", file=sys.stderr)
                sys.exit(1)
            print(f"WARNING: {diagnostics.redact(e)}", file=sys.stderr)
            print("Neo4j is not configured. Open the page and use Add Neo4j or Add GraphQL.", file=sys.stderr)
            graph = UnconfiguredNeo4j()
        else:
            graph = Graph(settings)
    cfg = ensure_config()
    print(f"Working set: {cfg['nodes']} nodes / {cfg['edges']} edges "
          f"({cfg['source']}) from {config_path()}.")
    bind_sources(graph, cfg)
    cache = schema_cache.default_cache()
    print(f"Schema cache: {cache.folder} (rebuilt after {cache.max_age / 3600:g} h).", flush=True)
    if isinstance(graph, Graph):
        try:
            st = GRAPH.status()
            print(diagnostics.redact(
                f"Connected to {st['uri']} ({st['server']}), db={st['database']}: "
                f"{st['nodes']} nodes / {st['edges']} edges. READ-ONLY."), flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"WARNING: cannot reach Neo4j yet: {_scrub_public(str(e), _secret_values())}", flush=True)
    host, port = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", 8744))
    srv = ThreadingHTTPServer((host, port), Handler)
    print(f"Open http://{host}:{port}/")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
