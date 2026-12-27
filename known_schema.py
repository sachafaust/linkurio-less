"""The schemas that ship with the explorer: data/schemas/<id>.json, written by tools/export_schema.py.

A connected database shows only the types it holds. These files name every type of a supported source, so the data schema can
show all of them, with the counts of the connected database on top. A Neo4j that is not a Cartography graph gets none.
"""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from pathlib import Path

FOLDER = Path(os.environ.get("GX_SCHEMAS") or Path(__file__).resolve().parent / "data" / "schemas")     # GX_SCHEMAS is for the tests
OTHER = "other"     # the area for what the file does not name
PLAIN = re.compile(r"[A-Z][a-z]+")      # one common word


@lru_cache(maxsize=None)
def read(ident):
    try:
        found = json.loads((FOLDER / f"{ident}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return found if found.get("format") == 1 and found.get("types") else None


@lru_cache(maxsize=None)
def _carriers(ident):
    """Label -> the types of the file that carry it, for the labels that are no types themselves. An older Cartography used some of these as names."""
    types, out = read(ident)["types"], {}
    for t, v in types.items():
        for label in v["labels"] if not v.get("shared") else []:
            if label not in types:
                out.setdefault(label, []).append(t)
    return out


def _carry(known):
    return _carriers(known["id"]) if known is read(known["id"]) else {}


def for_source(src, live=None):
    """The file for this source, or None. live is its own model: a database with other data has nothing to do with Cartography."""
    if getattr(src, "kind", "") == "graphql":
        return read("wiz") if getattr(src, "adapter_name", "") == "wiz" else None
    known = read("cartography")
    if not known or live is None:
        return known
    types, alone = known["types"], _carry(known)
    cats = {n: {n, *(v.get("labels") or [])} for n, v in (live.get("categories") or {}).items() if n != "(no label)"}
    hits = sum(any(x in types or x in alone for x in labels) for labels in cats.values())
    # User, Device or Image can be in any database. AWSAccount and GitHubUser cannot.
    own = any(x in alone or (x in types and types[x]["area"] != "ontology" and not PLAIN.fullmatch(x)) for labels in cats.values() for x in labels)
    return known if not cats or (own and hits * 3 >= len(cats)) else None


def _counts(known, live):
    """How many of each type the database holds. None when nobody counted."""
    held, old = (live or {}).get("labels") or {}, {}
    for label, by in _carry(known).items():
        if len(by) == 1 and held.get(label):
            old[by[0]] = max(old.get(by[0], 0), held[label])
    return {t: None if live is None else held.get(t) or old.get(t) or 0 for t in known["types"]}


def summary(known, live=None):
    counts = _counts(known, live)
    return {"id": known["id"], "name": known["name"], "version": known.get("version", ""), "total": len(counts), "directed": known.get("directed", True),
            "have": None if live is None else sum(1 for c in counts.values() if c)}


def merge(known, live=None):
    """The whole model in the form of /api/schema. A category keeps the name it has on the canvas."""
    types, counts, cats, carry = known["types"], _counts(known, live), (live or {}).get("categories") or {}, _carry(known)
    name_of, of, several = {}, {}, {}
    for c, v in cats.items():
        by = carry.get(c) or []
        if c in types:
            t = c
        elif len(by) > 1:       # a label of several types, such as ComputeCluster: it stands for none of them
            several[c], t = by, None
        else:
            mine = by or [x for x in v.get("labels") or [] if x in types and not types[x].get("shared")]
            t = mine[0] if mine else None
        if t:
            of[c] = t
            if c == t or t not in cats:
                name_of.setdefault(t, c)
    out = {}
    for t, v in types.items():
        c = name_of.get(t, t)
        mine = cats.get(c) or {}
        out[c] = {"count": mine["count"] if mine.get("count") else counts[t], "labels": mine.get("labels") or [t, *v["labels"]], "area": v["area"], "about": v.get("about", ""),
                  "props": {**dict.fromkeys(v["props"], ""), **(mine.get("props") or {})}}
        if v.get("shared"):
            out[c]["shared"] = [name_of.get(x, x) for x in v["shared"]]
    for c, v in cats.items():
        if c in out:
            continue
        if c in several:
            areas = {types[t]["area"] for t in several[c]}
            out[c] = {**v, "area": areas.pop() if len(areas) == 1 else "ontology", "about": "A label that several types share.", "shared": [name_of.get(x, x) for x in several[c]]}
        else:
            t = of.get(c)
            out[c] = {**v, "area": types[t]["area"] if t else OTHER, "about": types[t].get("about", "") if t else ""}
    links = {(name_of.get(a, a), r, name_of.get(b, b)) for a, r, b in known["links"]} | {(x["source"], x["type"], x["target"]) for x in (live or {}).get("links") or []}
    rels = dict((live or {}).get("types") or {})
    for _, r, _ in links:
        rels.setdefault(r, 0 if live is not None else None)
    tally = {}
    for v in out.values():
        a = tally.setdefault(v["area"], [0, 0])
        a[0] += 1
        a[1] += bool(v["count"])
    names = {**known.get("areas", {}), OTHER: known.get("areas", {}).get(OTHER, "Not in the schema")}
    areas = [{"id": a, "label": names.get(a, a), "total": n, "have": None if live is None else h} for a, (n, h) in tally.items()]
    return {**({"sampled": live["sampled"]} if (live or {}).get("sampled") else {}), "labels": (live or {}).get("labels") or {}, "types": rels, "categories": out, "links": [{"source": a, "type": r, "target": b} for a, r, b in sorted(links)],
            "known": {**summary(known, live), "areas": sorted(areas, key=lambda a: (a["id"] == OTHER, -a["total"], a["label"]))}}
