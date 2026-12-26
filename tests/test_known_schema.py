#!/usr/bin/env python3
"""The schemas in data/schemas/, how they join the model of a database, and the export of a Wiz schema.

    .venv/bin/python tests/test_known_schema.py

No database and no tenant. The Wiz export runs against tools/wiz_sample.py on this machine.
"""
import json
import re
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tools")]
import export_schema  # noqa: E402
import known_schema as K  # noqa: E402

LIVE = {"labels": {"AWSS3Bucket": 3, "S3Bucket": 3, "EC2Instance": 2, "Mine": 1, "AWSRole": 5}, "types": {"HAS": 1},
        "categories": {"AWSS3Bucket": {"count": 3, "labels": ["AWSS3Bucket", "S3Bucket"], "props": {"arn": "str", "own": "int"}},
                       "AccountAccessKey": {"count": 4, "labels": ["AWSAccountAccessKey", "AccountAccessKey"], "props": {}},
                       "AWSRole": {"count": 5, "labels": ["AWSRole"], "props": {}}, "Mine": {"count": 1, "labels": ["Mine"], "props": {"x": "str"}}},
        "links": [{"source": "Mine", "type": "HAS", "target": "AWSS3Bucket"}]}


class Src:
    def __init__(self, kind, adapter_name=""):
        self.kind, self.adapter_name = kind, adapter_name


class Files(unittest.TestCase):
    def test_every_file_holds_together(self):
        files = sorted(K.FOLDER.glob("*.json"))
        self.assertIn("cartography.json", [f.name for f in files])
        for f in files:
            d = json.loads(f.read_text(encoding="utf-8"))
            self.assertEqual((d["format"], d["id"]), (1, f.stem))
            self.assertTrue(d["name"] and d["version"])
            for a, r, b in d["links"]:
                self.assertTrue(a in d["types"] and b in d["types"] and r, (a, r, b))
            self.assertEqual(len({tuple(x) for x in d["links"]}), len(d["links"]))
            self.assertEqual({t["area"] for t in d["types"].values()}, set(d["areas"]))
            for name, t in d["types"].items():
                self.assertTrue(export_schema.NAME.fullmatch(name), name)
                self.assertFalse(set(t.get("shared") or []) - set(d["types"]), name)

    def test_cartography_knows_the_usual_types(self):
        d = K.read("cartography")
        self.assertGreater(len(d["types"]), 1000)
        self.assertGreater(len(d["links"]), 2500)
        self.assertIn("arn", d["types"]["AWSS3Bucket"]["props"])
        self.assertIn(["AWSAccount", "RESOURCE", "AWSS3Bucket"], d["links"])

    def test_plain(self):
        self.assertEqual(export_schema.plain("An [ARN](https://x.y) like `arn:aws:iam::" + "1" * 12 + ":root`. More."), "An ARN like arn:aws:iam::<account>:root.")


class Merging(unittest.TestCase):
    def test_counts_and_names_of_the_database_win(self):
        k = K.read("cartography")
        m = K.merge(k, LIVE)
        c = m["categories"]
        self.assertEqual((c["AWSS3Bucket"]["count"], c["AWSS3Bucket"]["props"]["own"], c["AWSS3Bucket"]["area"]), (3, "int", "aws"))
        self.assertIn("versioning_status", c["AWSS3Bucket"]["props"])
        self.assertEqual((c["AccountAccessKey"]["count"], c["AccountAccessKey"]["area"]), (4, "aws"))
        self.assertNotIn("AWSAccountAccessKey", c)      # one type, one category
        self.assertEqual((c["Mine"]["area"], c["SnowflakeDatabase"]["count"]), (K.OTHER, 0))
        for x in m["links"]:
            self.assertTrue(x["source"] in c and x["target"] in c, x)
        self.assertIn({"source": "Mine", "type": "HAS", "target": "AWSS3Bucket"}, m["links"])
        aws = next(a for a in m["known"]["areas"] if a["id"] == "aws")
        self.assertEqual(aws["have"], 4)      # EC2Instance is the older name of AWSEC2Instance
        self.assertEqual(sum(a["total"] for a in m["known"]["areas"]), len(c))
        self.assertEqual(m["known"]["areas"][-1]["id"], K.OTHER)

    def test_names_of_an_older_cartography(self):
        live = {"labels": {"AWSAccount": 1, "EC2Instance": 4, "S3Bucket": 2, "EBSVolume": 1}, "types": {}, "links": [],
                "categories": {n: {"count": c, "labels": [n], "props": {}} for n, c in (("AWSAccount", 1), ("EC2Instance", 4), ("S3Bucket", 2), ("EBSVolume", 1))}}
        known = K.for_source(Src("neo4j"), live)
        self.assertIsNotNone(known)
        c = K.merge(known, live)["categories"]
        self.assertEqual((c["EC2Instance"]["count"], c["EC2Instance"]["area"], c["S3Bucket"]["area"]), (4, "aws", "aws"))
        self.assertNotIn("AWSEC2Instance", c)
        self.assertEqual(K.summary(known, live)["have"], sum(1 for v in c.values() if v["count"]))

    def test_a_label_of_several_types_stands_for_none(self):
        live = {"labels": {"ComputeCluster": 12, "AWSECSCluster": 3, "AWSEKSCluster": 2, "GKECluster": 7, "AWSAccount": 1}, "types": {}, "links": [],
                "categories": {"AWSAccount": {"count": 1, "labels": ["AWSAccount"], "props": {}}, "ComputeCluster": {"count": 12, "labels": ["AWSECSCluster", "ComputeCluster"], "props": {}}}}
        c = K.merge(K.read("cartography"), live)["categories"]
        self.assertEqual((c["AWSECSCluster"]["count"], c["AWSEKSCluster"]["count"], c["GKECluster"]["count"]), (3, 2, 7))
        self.assertEqual((c["ComputeCluster"]["count"], c["ComputeCluster"]["area"]), (12, "ontology"))
        self.assertIn("GKECluster", c["ComputeCluster"]["shared"])

    def test_without_a_database(self):
        m = K.merge(K.read("cartography"))
        self.assertTrue(all(v["count"] is None for v in m["categories"].values()) and m["known"]["have"] is None)

    def test_which_source_gets_which_file(self):
        movies = {"categories": {n: {"labels": [n]} for n in ("Person", "Movie", "Genre", "Studio")}}
        self.assertIsNone(K.for_source(Src("neo4j"), movies))
        for other in (("User", "Post", "Comment"), ("User", "Tweet"), ("Device", "Image", "Package")):
            self.assertIsNone(K.for_source(Src("neo4j"), {"categories": {n: {"labels": [n]} for n in other}}), other)
        self.assertEqual(K.for_source(Src("neo4j"), LIVE)["id"], "cartography")
        self.assertEqual(K.for_source(Src("neo4j"), {"categories": {}})["id"], "cartography")
        self.assertIsNone(K.for_source(Src("graphql", "generic")))
        wiz = K.for_source(Src("graphql", "wiz"))
        self.assertTrue(wiz is None or wiz["id"] == "wiz")


class WizExport(unittest.TestCase):
    def test_names_only(self):
        import wiz_sample
        from unittest import mock
        from graphql_source import GraphQLSource
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), wiz_sample.Handler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        env = wiz_sample.env(httpd.server_port)
        with tempfile.TemporaryDirectory() as d, mock.patch.dict("os.environ", {**env, "GX_CONFIG": str(Path(d) / "none.json")}):
            out = Path(d) / "wiz.json"
            src = GraphQLSource({"id": "wiz", "label": "Wiz", "endpoint": env["GRAPHQL_ENDPOINT"], "adapter": "wiz", "client_id": env["GRAPHQL_CLIENT_ID"], "auth_url": env["GRAPHQL_AUTH_URL"]})
            src.schema = lambda: {"entities": sorted(wiz_sample.TYPES)}      # a tenant names them; tests/test_graphql.py has that part
            done = export_schema.wiz(out, each=3, source=src, say=lambda *_: None)
            text = out.read_text(encoding="utf-8")
            got = json.loads(text)
            with self.assertRaises(SystemExit) as stop:      # the example on this machine is not a schema to ship
                export_schema.wiz_source()
            self.assertIn("not a Wiz tenant", str(stop.exception))
        httpd.shutdown()
        self.assertTrue(done)
        self.assertIs(got["directed"], False)
        self.assertEqual(set(got["types"]), set(wiz_sample.TYPES))
        self.assertGreater(len(got["links"]), 60)
        self.assertIn("VIRTUAL_MACHINE", {x for a, _, b in got["links"] if "BUCKET" not in (a, b) for x in (a, b)})
        self.assertIn("operatingSystem", got["types"]["VIRTUAL_MACHINE"]["props"])
        for e in wiz_sample.ESTATE.by_id.values():
            self.assertNotIn(json.dumps(e["id"]), text)
            self.assertNotIn(json.dumps(e["name"]), text)
        self.assertFalse(re.search(r"127\.0\.0\.1|://(?!wiz\.io)", text))
        with mock.patch.object(K, "read", lambda ident: got if ident == "wiz" else None):
            m = K.merge(K.for_source(Src("graphql", "wiz")))
            self.assertEqual(len(m["categories"]), len(wiz_sample.TYPES))


class Tenant:
    """Twenty types; what goes wrong is up to the test."""
    names = [f"TYPE_{i}" for i in range(20)]

    def __init__(self, fail):
        self.fail, self.asked = fail, []

    def schema(self):
        return {"entities": self.names}

    def search(self, category, limit):
        self.asked.append(category)
        self.fail(category, len(self.asked))
        return {"nodes": [{"id": "e-" + category}]}

    def nodes(self, ids):
        return {"nodes": [{"props": {"accessibleFrom.internet": True, "region": "x", "tags.owner": "x", "tagCostCenter": "x", "customLabels.team": "x", "has space": 1}}]}

    def expand(self, ids, have, limit):
        return {"nodes": [{"id": "x", "category": "TYPE_1"}]}


class WizTrouble(unittest.TestCase):
    def run_it(self, fail, **more):
        from unittest import mock
        self.said = []
        with tempfile.TemporaryDirectory() as d, mock.patch.object(export_schema, "ROOT", Path(d)):
            (Path(d) / "data").mkdir()
            (Path(d) / "data" / "cartography_styles.json").write_text('{"categories": {}, "families": []}')
            out = Path(d) / "wiz.json"
            out.write_text("the good one")
            self.tenant = Tenant(fail)
            done = export_schema.wiz(out, source=self.tenant, say=self.said.append, pause=0, **more)
            part = Path(d) / ".cache" / "wiz-partial.json"
            return done, out.read_text(), json.loads(part.read_text()) if part.is_file() else None

    def test_property_names(self):
        done, text, part = self.run_it(lambda *_: None)
        self.assertTrue(done and part is None)
        self.assertEqual(json.loads(text)["types"]["TYPE_3"]["props"], ["accessibleFrom.internet", "region"])
        self.assertTrue(any("Left out 4" in s for s in self.said) and not any("owner" in s for s in self.said), self.said)

    def test_a_lost_token_keeps_the_good_file(self):
        from graphql_source import TokenExpired

        def fail(_, n):
            if n > 4:
                raise TokenExpired("token expired")
        done, text, part = self.run_it(fail)
        self.assertEqual((done, text, len(self.tenant.asked), len(part["types"])), (False, "the good one", 5, 20))
        self.assertTrue(json.loads(self.run_it(fail, partial=True)[1])["types"])

    def test_stop_and_a_row_of_failures(self):
        def stop(_, n):
            if n == 3:
                raise KeyboardInterrupt

        def down(_, n):
            if n > 2:
                raise OSError("network")
        self.assertEqual(self.run_it(stop)[:2], (False, "the good one"))
        self.assertEqual(self.run_it(down)[:2], (False, "the good one"))
        self.assertEqual(len(self.tenant.asked), 12)

    def test_a_limited_type_is_asked_again_and_one_refusal_is_no_failure(self):
        from graphql_source import RateLimited

        def limited(name, n):
            if name == "TYPE_2" and n < 20:
                raise RateLimited("429")

        def refused(name, _):
            if name == "TYPE_2":
                raise ValueError("no")
        self.assertTrue(self.run_it(limited)[0])
        self.assertEqual(self.tenant.asked.count("TYPE_2"), 2)
        self.assertTrue(self.run_it(refused)[0])


if __name__ == "__main__":
    unittest.main()
