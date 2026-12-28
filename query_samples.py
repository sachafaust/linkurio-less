"""The sample data of the built-in queries: data/query-samples/<source>/<query id>.json.

A built-in query comes with three things, and tests/test_query_samples.py holds it to them:
  the query       data/<source>-queries.json
  "expects"       in the same entry: the types with the properties it filters on, and the links it follows
  a sample file   made-up nodes and links that make it return something, with one or more that it must leave out

A node names its type of data/schemas/<source>.json; the labels follow from there. Nodes with one type and one id
(on Wiz: one name) are the same node in every file, so the samples join into one small estate.
"""
from __future__ import annotations

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data"
SOURCES = {"cartography": "id", "wiz": "name"}      # the property that tells two nodes of a type apart


def queries(source):
    return json.loads((DATA / f"{source}-queries.json").read_text(encoding="utf-8"))


def samples(source):
    """{query id: its sample file}"""
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted((DATA / "query-samples" / source).glob("*.json"))}


def estate(source, only=None):
    """The samples as one graph: ({(type, id): props}, [((type, id), link, (type, id))]). only names one query."""
    nodes, links = {}, {}
    for ident, sample in samples(source).items():
        if only not in (None, ident):
            continue
        key = {k: (n["type"], n["props"][SOURCES[source]]) for k, n in sample["nodes"].items()}
        for k, n in sample["nodes"].items():
            nodes.setdefault(key[k], {}).update(n["props"])
        links.update(dict.fromkeys((key[a], link, key[b]) for a, link, b in sample["links"]))
    return nodes, list(links)


def load_cartography(session, only=None):
    """Add the samples to a Neo4j. What is there stays, and a second run adds nothing."""
    types = json.loads((DATA / "schemas" / "cartography.json").read_text(encoding="utf-8"))["types"]
    nodes, links = estate("cartography", only)
    for (kind, ident), props in nodes.items():
        labels = "".join(f":`{x}`" for x in types[kind]["labels"])
        session.run(f"MERGE (n:`{kind}` {{id: $id}}) SET n += $props" + (f" SET n{labels}" if labels else ""), id=ident, props=props).consume()
    for (a, x), link, (b, y) in links:
        session.run(f"MATCH (a:`{a}` {{id: $x}}), (b:`{b}` {{id: $y}}) MERGE (a)-[:`{link}`]->(b)", x=x, y=y).consume()
    return len(nodes), len(links)
