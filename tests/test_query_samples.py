#!/usr/bin/env python3
"""Every built-in query says what it needs from the schema, and comes with sample data that makes it return something.

    .venv/bin/python tests/test_query_samples.py

The checks of the files need nothing. The Wiz queries run through the real adapter against tools/wiz_sample.py on this
machine. The Cypher queries run in a Neo4j container that this test starts and removes; it never touches the database of
.env or gx-neo4j. Without Docker that part is skipped, and says so.
"""
from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
for place in (ROOT, ROOT / "tools"):
    sys.path.insert(0, str(place))

import query_samples as Q  # noqa: E402

logging.getLogger("neo4j").setLevel(logging.ERROR)      # it warns about the form of the subquery that holds the row limit
IMAGE = "neo4j:5.26-community"
SCHEMA = {s: json.loads((Q.DATA / "schemas" / f"{s}.json").read_text(encoding="utf-8")) for s in Q.SOURCES}


def is_a(source, kind):
    """A type and the labels it carries. A query may use either."""
    return {kind, *SCHEMA[source]["types"][kind]["labels"]}


def carriers(source, name):
    return [t for t in SCHEMA[source]["types"] if name in is_a(source, t)]


def known_link(source, a, link, b):
    return any(x in a and r == link and y in b for x, r, y in SCHEMA[source]["links"])


def named_in_cypher(text):
    """(labels, link types, properties) that a Cypher query spells out."""
    text = re.sub(r"'[^']*'|\"[^\"]*\"", "''", text)
    split = lambda found: {x.strip(" :`") for part in found for x in re.split(r"[|:&]", part) if x.strip(" :`")}  # noqa: E731
    return (split(re.findall(r"\(\s*\w*\s*:([^){]+)", text)), split(re.findall(r"\[\s*\w*\s*:([^\]{*]+)", text)),
            set(re.findall(r"\b[a-zA-Z_]\w*\.(\w+)", text)) | set(re.findall(r"[{,]\s*(\w+)\s*:", text)))


def named_in_wiz(level, out=None):
    out = out or (set(), set(), set())
    listed = lambda v: v if isinstance(v, list) else [] if v is None else [v]  # noqa: E731
    out[0].update(listed(level.get("type")))
    out[2].update(level.get("where") or {})
    for clause in listed(level.get("relationships")):
        out[1].update(t["type"] for t in listed(clause.get("type")))
        named_in_wiz(clause.get("with") or {}, out)
    return out


def named(source, query):
    if source == "cartography":
        return named_in_cypher(query["cypher"])
    from graphql_source import graph_search_query
    return named_in_wiz(graph_search_query(query["graphql"], query["variables"]))


class Standard(unittest.TestCase):
    """What a new built-in query has to bring."""

    def each(self):
        for source in Q.SOURCES:
            for query in Q.queries(source):
                yield source, query, self.subTest(source=source, query=query.get("id"))

    def test_each_query_has_its_expectations_and_its_sample_file(self):
        for source, query, named_so in self.each():
            with named_so:
                self.assertRegex(query.get("id") or "", r"^[a-z0-9-]+$", 'a built-in query needs an "id"')
                self.assertTrue((query.get("expects") or {}).get("types"), f'add "expects" to the entry in data/{source}-queries.json')
                self.assertIn(query["id"], Q.samples(source), f"add data/query-samples/{source}/{query['id']}.json")
        for source in Q.SOURCES:
            ids = [q["id"] for q in Q.queries(source)]
            self.assertEqual((len(set(ids)), sorted(Q.samples(source))), (len(ids), sorted(ids)), "a sample file belongs to one query")

    def test_the_expectations_are_in_the_shipped_schema(self):
        for source, query, named_so in self.each():
            with named_so:
                for kind, props in query["expects"]["types"].items():
                    by = carriers(source, kind)
                    self.assertTrue(by, f"{kind} is no type and no label of the schema")
                    for p in props:
                        self.assertTrue(any(p in SCHEMA[source]["types"][t]["props"] for t in by), f"{kind} has no property {p}")
                for a, link, b in query["expects"]["links"]:
                    self.assertTrue({a, b} <= set(query["expects"]["types"]), f"{a} {link} {b} uses a type that is not listed")
                    self.assertTrue(any(known_link(source, is_a(source, x), link, is_a(source, y)) for x in carriers(source, a) for y in carriers(source, b)), f"the schema has no {a} {link} {b}")

    def test_the_expectations_name_all_that_the_query_uses(self):
        for source, query, named_so in self.each():
            with named_so:
                types, links, props = named(source, query)
                expects = query["expects"]
                self.assertTrue(types, "the query names no type")
                self.assertEqual(types, set(expects["types"]))
                self.assertLessEqual(links, {x[1] for x in expects["links"]})
                self.assertEqual(props, {p for ps in expects["types"].values() for p in ps})

    def test_the_samples_fit_the_schema_and_hold_what_is_expected(self):
        for source, query, named_so in self.each():
            with named_so:
                sample, types = Q.samples(source)[query["id"]], SCHEMA[source]["types"]
                nodes = sample["nodes"]
                for key, node in nodes.items():
                    self.assertIn(node["type"], types, key)
                    self.assertTrue(node["props"].get(Q.SOURCES[source]), f"{key} has no {Q.SOURCES[source]}")
                    self.assertFalse(set(node["props"]) - set(types[node["type"]]["props"]), f"{key} has a property that its type does not have")
                for a, link, b in sample["links"]:
                    self.assertTrue(known_link(source, is_a(source, nodes[a]["type"]), link, is_a(source, nodes[b]["type"])), f"the schema has no {a} {link} {b}")
                self.assertFalse(set(nodes) - {x for a, _, b in sample["links"] for x in (a, b)}, "a node stands alone")
                for kind, props in query["expects"]["types"].items():
                    mine = [n["props"] for n in nodes.values() if kind in is_a(source, n["type"])]
                    self.assertTrue(mine and all(any(p in m for m in mine) for p in props), f"the sample has no {kind} with {props}")
                for a, link, b in query["expects"]["links"]:
                    self.assertTrue(any(r == link and a in is_a(source, nodes[x]["type"]) and b in is_a(source, nodes[y]["type"]) for x, r, y in sample["links"]), f"the sample has no {a} {link} {b}")
                self.assertTrue(0 < sample["returns"]["nodes"] < len(nodes), "a sample has something to show and something to leave out")

    def test_a_node_is_the_same_in_every_file(self):
        for source in Q.SOURCES:
            seen = {}
            for ident, sample in Q.samples(source).items():
                for node in sample["nodes"].values():
                    for prop, value in node["props"].items():
                        where = (node["type"], node["props"][Q.SOURCES[source]], prop)
                        self.assertEqual(seen.setdefault(where, value), value, f"{where} in {source}/{ident}")

    def test_the_reader_of_cypher_sees_what_a_query_names(self):
        self.assertEqual(named_in_cypher("MATCH p=(a:A:B {x:'q:Z'})-[r:R|S]->(b) WHERE b.y = true AND NOT (b)<-[:T]-(:C) RETURN p"), ({"A", "B", "C"}, {"R", "S", "T"}, {"x", "y"}))


class Wiz(unittest.TestCase):
    def test_each_query_draws_its_sample(self):
        import wiz_sample as w
        from graphql_source import GraphQLSource
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), w.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        env = w.env(httpd.server_port)
        for query in Q.queries("wiz"):
            for estate, all_of_it in ((w.add_samples(w.Estate(), query["id"]), False), (w.ESTATE, True)):
                with self.subTest(query=query["id"], whole=all_of_it), mock.patch.dict(os.environ, env), mock.patch.object(w, "ESTATE", estate):
                    src = GraphQLSource({"id": "wiz", "label": "Wiz", "endpoint": env["GRAPHQL_ENDPOINT"], "adapter": "wiz", "client_id": env["GRAPHQL_CLIENT_ID"], "auth_url": env["GRAPHQL_AUTH_URL"]})
                    got = src.run_document(query["graphql"], query["variables"])
                    want = Q.samples("wiz")[query["id"]]["returns"]
                    held = {"nodes": len(got["nodes"]), "links": len(got["edges"])}
                    if all_of_it:
                        self.assertTrue(held["nodes"] >= want["nodes"] and held["links"] >= want["links"], held)
                    else:
                        self.assertEqual(held, want)


def docker(*args):
    return subprocess.run(["docker", *args], capture_output=True, text=True)


class Cypher(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            up = docker("info").returncode == 0
        except OSError:
            up = False
        if not up:
            raise unittest.SkipTest("Docker is not running, so NO Cypher query was run on its sample")
        import server
        from neo4j import GraphDatabase
        cls.name = f"gx-query-samples-{os.getpid()}"
        made = docker("run", "-d", "--rm", "--name", cls.name, "-p", "127.0.0.1::7687", "-e", "NEO4J_AUTH=none", IMAGE)
        if made.returncode:
            raise RuntimeError(made.stderr[:300])
        cls.addClassCleanup(docker, "rm", "-f", "-v", cls.name)
        uri = "bolt://" + docker("port", cls.name, "7687/tcp").stdout.split()[0]
        cls.driver = GraphDatabase.driver(uri, auth=None)
        cls.addClassCleanup(cls.driver.close)
        end = time.time() + 120
        while True:
            try:
                cls.driver.verify_connectivity()
                break
            except Exception:  # noqa: BLE001
                if time.time() > end:
                    raise
                time.sleep(1)
        cls.uri = uri
        cls.graph = server.Graph(SimpleNamespace(uri=uri, database="neo4j", user="neo4j", password=""))
        cls.addClassCleanup(cls.graph.driver.close)

    def run_query(self, query):
        got = self.graph.cypher(query["cypher"])
        return {"nodes": len(got["nodes"]), "links": len(got["edges"])}

    def test_1_each_query_draws_its_sample(self):
        for query in Q.queries("cartography"):
            with self.subTest(query=query["id"]), self.driver.session() as s:
                s.run("MATCH (n) DETACH DELETE n").consume()
                Q.load_cartography(s, query["id"])
                self.assertEqual(self.run_query(query), Q.samples("cartography")[query["id"]]["returns"])

    def test_2_the_data_that_run_local_loads_answers_every_query(self):
        env = {**os.environ, "NEO4J_URI": self.uri, "NEO4J_USER": "neo4j", "NEO4J_PASSWORD": "none", "NEO4J_DATABASE": "neo4j"}
        for flags in (["--wipe", "--fixtures"], ["--wipe"]):
            done = subprocess.run([sys.executable, str(ROOT / "seed_cartography.py"), *flags], env=env, capture_output=True, text=True)
            self.assertEqual(done.returncode, 0, done.stderr[-500:])
            held = done.stdout.strip().rsplit("now holds ", 1)[1]
            print(f"  {' '.join(flags)}: {held}")
            for query in Q.queries("cartography"):
                with self.subTest(query=query["id"], data=flags):
                    got, want = self.run_query(query), Q.samples("cartography")[query["id"]]["returns"]
                    self.assertTrue(got["nodes"] >= want["nodes"] and got["links"] >= want["links"], got)
            again = subprocess.run([sys.executable, str(ROOT / "seed_cartography.py"), "--samples"], env=env, capture_output=True, text=True)
            self.assertTrue(again.stdout.strip().endswith(held), "a second load of the samples adds nothing: " + again.stdout + again.stderr[-300:])


if __name__ == "__main__":
    unittest.main(verbosity=2)
