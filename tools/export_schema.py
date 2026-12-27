#!/usr/bin/env python3
"""Writes the schema of a supported data source to data/schemas/, so that the explorer knows it without a connection.

Cartography, from a checkout of its code. Use the Python that has Cartography's packages:

    git -C ../cartography checkout 0.145.0
    ../cartography/.venv/bin/python tools/export_schema.py cartography ../cartography

Wiz, from the connection that this folder uses (.env, or gx.local.json):

    .venv/bin/python tools/export_schema.py wiz

The Wiz export asks the tenant for its entity types. A tenant does not publish which types link to each other, so the export
also reads up to --each entities of every type and what they link to, and keeps the names of types and properties only. No entity, value,
id, host or tag goes into the file. A type that the tenant does not use has no links in it. It makes a few requests for each
type and can take many minutes. Look at the file before you commit it: the repository is public.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "schemas"
NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,79}")          # a type or a property; anything else could be data
PROP = re.compile(r"(?=.{1,80}$)[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*")     # Wiz: accessibleFrom.internet
AREAS = {"aws": "AWS", "gcp": "Google Cloud", "github": "GitHub", "gitlab": "GitLab", "aibom": "AI BOM", "bbot": "BBOT", "bigfix": "BigFix", "circleci": "CircleCI",
         "cve": "CVE", "cve_metadata": "CVE metadata", "digitalocean": "DigitalOcean", "docker_scout": "Docker Scout", "googleworkspace": "Google Workspace",
         "gsuite": "G Suite", "jumpcloud": "JumpCloud", "langsmith": "LangSmith", "lastpass": "LastPass", "oci": "Oracle Cloud", "onepassword": "1Password",
         "ontology": "Shared types", "openai": "OpenAI", "opsgenie": "Opsgenie", "pagerduty": "PagerDuty", "sentinelone": "SentinelOne", "snipeit": "Snipe-IT",
         "socketdev": "Socket.dev", "subimage": "SubImage", "workos": "WorkOS"}


def area_name(ident):
    return AREAS.get(ident) or ident.replace("_", " ").capitalize()


def plain(text, most=200):
    """The first sentence of a description, without markup."""
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", " ".join(str(text or "").split())).replace("`", "").replace("**", "")
    text = re.sub(r"(?<!\d)\d{12}(?!\d)", "<account>", text)
    first = re.split(r"(?<=[.!?])\s+(?=[A-Z])", text, maxsplit=1)[0]
    return first if len(first) <= most else first[:most - 1].rsplit(" ", 1)[0] + "…"


def write(path, head, types, links):
    """One line for each type and each link, so that a new version gives a diff that can be read."""
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(", ", ": "))  # noqa: E731
    parts = [f" {line(k)}: {line(v)}" for k, v in head.items()]
    parts.append(' "types": {\n' + ",\n".join(f"  {line(k)}: {line(types[k])}" for k in sorted(types)) + "\n }")
    parts.append(' "links": [\n' + ",\n".join(f"  {line(list(x))}" for x in sorted(links)) + "\n ]")
    path.parent.mkdir(parents=True, exist_ok=True)
    text = "{\n" + ",\n".join(parts) + "\n}\n"
    json.loads(text)
    half = path.with_name(path.name + ".tmp")
    half.write_text(text, encoding="utf-8")
    half.replace(path)
    print(f"{path}: {len(types):,} types, {len(links):,} links, {path.stat().st_size / 1024:,.0f} KB")


def cartography(checkout, out):
    checkout = Path(checkout).resolve()
    sys.path.insert(0, str(checkout))
    import cartography as package
    if Path(package.__file__).resolve().parents[1] != checkout:
        sys.exit(f"Python found another Cartography, in {package.__file__}. Start this with python -P.")
    from cartography.models.introspection import inspect_data_model
    git = lambda *a: subprocess.run(["git", "-C", str(checkout), *a], capture_output=True, text=True, check=True).stdout.strip()  # noqa: E731
    if git("status", "--porcelain", "--untracked-files=no"):
        sys.exit("That checkout has changes of its own. Export from a clean release.")
    model = inspect_data_model()
    types, links = {}, set()
    for n in model.nodes:
        # A label that is on some of the nodes only is not one to count on.
        types[n.label] = {"area": sorted(n.modules)[0] if n.modules else "other", "labels": sorted({*n.extra_labels, *n.ontology_labels} - {n.label}),
                          "about": plain(n.descriptions[0] if n.descriptions else ""), "props": sorted(p.name for p in n.properties)}
    for r in model.relationships:
        links.add((r.source_label, r.label, r.target_label))
    # A link can end at a label that several types share, such as Image.
    shared = {x.label: x for x in model.ontology_semantic_labels}
    for label in {x for a, _, b in links for x in (a, b)} - set(types):
        x = shared.get(label)
        types[label] = {"area": "ontology", "labels": [], "about": plain(x.descriptions[0]) if x and x.descriptions else "A label that several types share.",
                        "props": sorted(p.name for p in x.properties) if x else [], "shared": sorted(k for k, v in types.items() if label in v["labels"])}
    areas = {a: area_name(a) for a in sorted({t["area"] for t in types.values()})}
    write(out, {"format": 1, "id": "cartography", "name": "Cartography", "version": git("describe", "--tags"), "commit": git("rev-parse", "HEAD"),
                "url": "https://github.com/cartography-cncf/cartography", "license": "Apache-2.0", "areas": areas}, types, links)


def wiz_type(name, styles, families):
    family = (styles.get(name) or {}).get("family") or "other"
    return {"area": family, "labels": [], "about": "", "props": []}, families.get(family, "Other")


def prop_name(key):
    """Wiz has names with dots, such as accessibleFrom.internet. What stands under tags, labels or annotations was named by a customer."""
    return bool(PROP.fullmatch(key)) and not key.lower().startswith("tag") and not any(re.search(r"tag|label|annotation", x, re.I) for x in key.split(".")[:-1])


def wiz(out, each=3, links_too=True, source=None, say=print, partial=False, pause=60):
    """Gives True when the file was written. A run that lost its access goes to .cache/, so it never replaces a good file.

    source: something with schema(), search(), nodes() and expand(), for the tests.
    """
    sys.path.insert(0, str(ROOT))
    from graphql_source import RateLimited, TokenExpired
    cfg = json.loads((ROOT / "data" / "cartography_styles.json").read_text(encoding="utf-8"))
    families = {f["id"]: f["label"] for f in cfg.get("families", [])}
    source = source or wiz_source()
    names = [n for n in source.schema().get("entities") or [] if NAME.fullmatch(n)]
    if not names:
        sys.exit("This connection did not name its entity types. Is it a Wiz tenant, and may the service account read the security graph?")
    types, areas, links, failed, dropped, stopped, row = {}, {}, set(), {}, set(), "", 0
    for name in names:
        types[name], areas[types[name]["area"]] = wiz_type(name, cfg["categories"], families)
    say(f"{len(names):,} entity types")

    def one_type(name):
        found = [n["id"] for n in source.search(category=name, limit=each)["nodes"]][:each]
        props = {k for n in (source.nodes(found)["nodes"] if found else []) for k in n["props"]}
        types[name]["props"] = sorted(filter(prop_name, props))
        dropped.update(k for k in props if not prop_name(k))
        for one in found:
            got = source.expand([one], [], limit=100)
            links.update(tuple(sorted((name, n["category"]))) for n in got["nodes"] if n["category"] in types)

    todo, again = list(names) if links_too else [], False
    while todo and not stopped:
        for i, name in enumerate(todo, 1):
            try:
                one_type(name)
                failed.pop(name, None)
                row = 0
            except KeyboardInterrupt:
                stopped = "You stopped it."
            except TokenExpired:
                stopped = "The tenant does not accept the token any more."
            except Exception as e:  # noqa: BLE001  one type that the tenant refuses must not end a run of many minutes
                failed[name], row = e, row + 1
                say(f"  {name}: {type(e).__name__}")
                if row >= 10:
                    stopped = "Ten types in a row failed."
            if stopped:
                failed.update((n, None) for n in todo[i - 1:])
                break
            if i % 25 == 0:
                say(f"  {i:,} of {len(todo):,} types, {len(links):,} links")
        todo = [] if again else [n for n, e in failed.items() if isinstance(e, RateLimited)]
        if todo and not stopped:
            again, row = True, 0
            say(f"The tenant limited {len(todo)} types. Asking for them again in {pause} s.")
            time.sleep(pause)
    if dropped:
        say(f"Left out {len(dropped)} property names that could be data of yours, such as tags.")      # not the names: they could be just that
    if failed:
        say(f"{len(failed)} of {len(names)} types have no links or not all: {', '.join(list(failed)[:12])}{' …' if len(failed) > 12 else ''}")
    good = not stopped and len(failed) * 20 <= len(names)
    path = out if good or partial else ROOT / ".cache" / f"{Path(out).stem}-partial.json"
    write(path, {"format": 1, "id": "wiz", "name": "Wiz", "version": date.today().isoformat(), "url": "https://wiz.io", "directed": False, "areas": areas}, types,
          {(a, "related", b) for a, b in links})
    if path != out:
        say(f"{stopped or 'Too many types failed.'} What came so far is in {path.relative_to(ROOT)}. {out} was not changed. Run it again, or use --partial to take what comes.")
    return path == out


def wiz_source():
    sys.path.insert(0, str(ROOT))
    import os
    from graphql_source import GraphQLSource, resolve_graphql_sources
    config = Path(os.environ.get("GX_CONFIG") or ROOT / "gx.local.json")
    specs = resolve_graphql_sources(json.loads(config.read_text(encoding="utf-8")) if config.is_file() else {})
    spec = next((s for s in specs if s["adapter"] == "wiz"), None)
    if not spec:
        sys.exit("There is no Wiz connection here. Add it with Add Wiz on the 2D page, or in .env. See GraphQL source in the README.")
    if re.match(r"https?://(127\.0\.0\.1|localhost)[:/]", spec["endpoint"]):
        sys.exit("That connection is the made-up example on this machine, not a Wiz tenant.")
    return GraphQLSource(spec)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="what", required=True)
    c = sub.add_parser("cartography", help="from a checkout of Cartography")
    c.add_argument("checkout")
    w = sub.add_parser("wiz", help="from the Wiz connection of this folder")
    w.add_argument("--each", type=int, default=3, help="entities to read for each type (3)")
    w.add_argument("--no-links", action="store_true", help="only the names of the entity types")
    w.add_argument("--partial", action="store_true", help="write the file also when many types failed")
    for x in (c, w):
        x.add_argument("--out", type=Path)
    a = p.parse_args()
    start, out = time.time(), a.out or OUT / f"{a.what}.json"
    if a.what == "cartography":
        cartography(a.checkout, out)
    elif not wiz(out, a.each, not a.no_links, partial=a.partial):
        sys.exit(1)
    print(f"{time.time() - start:.0f} s")


if __name__ == "__main__":
    main()
