#!/usr/bin/env python3
"""A made-up cloud estate behind a Wiz-shaped GraphQL API, for looking around without a Wiz tenant.

    python3 tools/wiz_sample.py            # 127.0.0.1:8792

run_local.py runs it in container gx-graphql, and tools/quest.py starts it when no Wiz connection is configured. It speaks
what tools/graphql_fixture.py speaks, with the same test credentials, and it answers the saved queries of
data/wiz-queries.json: the sample data of each one (data/query-samples/wiz) is part of the estate. Every name, id and address is invented, and
the entity types and their links are a simplified picture of a cloud graph, not a copy of a tenant's schema.
"""
from __future__ import annotations

import argparse
import itertools
import json
import operator
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for _place in (str(ROOT), str(ROOT / "tools")):
    if _place not in sys.path:
        sys.path.insert(0, _place)

import graphql_fixture as fixture  # noqa: E402
import query_samples  # noqa: E402
from graphql_source import graph_search_query  # noqa: E402

PORT = 8792
PATHS = 2000            # the most result paths one query makes

# ---------- the data schema: entity type -> properties, then who links to whom ------------------------------------
BASE = "cloudPlatform region nativeType status createdAt"
TYPES = {
    "VIRTUAL_MACHINE": "instanceType operatingSystem accessibleFrom_internet:Boolean memoryGB:Int vCPUs:Int",
    "VIRTUAL_MACHINE_IMAGE": "architecture isPublic:Boolean", "COMPUTE_INSTANCE_GROUP": "desiredSize:Int maxSize:Int",
    "SERVERLESS": "runtime timeoutSeconds:Int", "SERVERLESS_PACKAGE": "version sizeBytes:Int", "CONTAINER": "image privileged:Boolean",
    "CONTAINER_IMAGE": "digest tags", "CONTAINER_REGISTRY": "isPublic:Boolean", "CONTAINER_SERVICE": "launchType",
    "VIRTUAL_DESKTOP": "operatingSystem", "HOSTED_APPLICATION": "port:Int",
    "KUBERNETES_CLUSTER": "version publicEndpoint:Boolean", "KUBERNETES_NODE": "kubeletVersion", "KUBERNETES_SERVICE": "serviceType",
    "KUBERNETES_INGRESS": "hostname", "KUBERNETES_JOB": "completions:Int", "KUBERNETES_CRON_JOB": "schedule", "KUBERNETES_NETWORK_POLICY": "policyTypes",
    "NAMESPACE": "labels", "POD": "hostNetwork:Boolean", "DEPLOYMENT": "replicas:Int", "DAEMON_SET": "", "STATEFUL_SET": "replicas:Int", "REPLICA_SET": "replicas:Int",
    "VIRTUAL_NETWORK": "cidr isDefault:Boolean", "SUBNET": "cidr isPublic:Boolean", "NETWORK_INTERFACE": "publicAddress", "NETWORK_ADDRESS": "address isPublic:Boolean",
    "NETWORK_SECURITY_RULE": "inbound:Boolean actionAllow:Boolean protocol portRange", "NETWORK_ROUTING_RULE": "destination", "NETWORK_APPLIANCE": "",
    "ROUTE_TABLE": "", "GATEWAY": "gatewayType", "PEERING": "", "PRIVATE_ENDPOINT": "", "FIREWALL": "isDefault:Boolean", "IP_RANGE": "cidr",
    "LOAD_BALANCER": "scheme", "CDN": "domainName", "API_GATEWAY": "protocol", "DNS_ZONE": "isPrivate:Boolean", "DNS_RECORD": "recordType value", "DOMAIN": "", "ENDPOINT": "url port:Int httpStatus:Int",
    "WEB_SERVICE": "",
    "BUCKET": "isPublic:Boolean versioning:Boolean encrypted:Boolean", "STORAGE_ACCOUNT": "", "VOLUME": "sizeGB:Int encrypted:Boolean", "SNAPSHOT": "isPublic:Boolean", "FILE_SYSTEM_SERVICE": "encrypted:Boolean",
    "DATABASE": "engine", "DB_SERVER": "engine version publiclyAccessible:Boolean", "DATA_STORE": "", "DATA_WORKFLOW": "", "SEARCH_INDEX": "", "MESSAGING_SERVICE": "", "BACKUP_SERVICE": "retentionDays:Int",
    "SECRET_CONTAINER": "", "SECRET": "rotationEnabled:Boolean", "SECRET_INSTANCE": "path secretType", "SECRET_DATA": "", "ENCRYPTION_KEY": "rotationEnabled:Boolean", "CERTIFICATE": "expiresAt", "ACCESS_KEY": "lastUsedAt active:Boolean",
    "USER_ACCOUNT": "email mfaEnabled:Boolean lastLoginAt", "SERVICE_ACCOUNT": "highPrivilege:Boolean", "GROUP": "", "LOCAL_USER": "shell", "ACCESS_ROLE": "highPrivilege:Boolean", "ACCESS_ROLE_BINDING": "",
    "ACCESS_ROLE_PERMISSION": "permissions", "RAW_ACCESS_POLICY": "policyDocument", "POLICY_STATEMENT": "effect actions", "IDENTITY_PROVIDER": "issuer", "AUTHENTICATION_CONFIGURATION": "",
    "CLOUD_ORGANIZATION": "", "SUBSCRIPTION": "externalId environment", "RESOURCE_GROUP": "", "REGION": "", "PROJECT": "businessImpact", "GOVERNANCE_POLICY": "", "CLOUD_LOG_CONFIGURATION": "enabled:Boolean",
    "REPOSITORY": "visibility language", "REPOSITORY_BRANCH": "isDefault:Boolean isProtected:Boolean", "CICD_SERVICE": "", "IAC_RESOURCE_DECLARATION": "path", "TECHNOLOGY": "category", "HOSTED_TECHNOLOGY": "version isEndOfLife:Boolean",
    "CVE": "severity cvssScore:Float hasExploit:Boolean", "CONFIGURATION_FINDING": "severity result", "CONFIGURATION_RULE": "severity", "EXCESSIVE_ACCESS_FINDING": "severity", "LATERAL_MOVEMENT_FINDING": "severity",
    "DATA_FINDING": "classifier matches:Int", "MALWARE_INSTANCE": "verdict", "SECURITY_TOOL_FINDING": "severity",
}
MODEL = """
CLOUD_ORGANIZATION contains SUBSCRIPTION; CLOUD_ORGANIZATION contains GOVERNANCE_POLICY; SUBSCRIPTION contains RESOURCE_GROUP VIRTUAL_NETWORK VIRTUAL_MACHINE CLOUD_LOG_CONFIGURATION; SUBSCRIPTION locatedIn REGION; PROJECT owns SUBSCRIPTION REPOSITORY
RESOURCE_GROUP contains VIRTUAL_MACHINE BUCKET DB_SERVER SERVERLESS KUBERNETES_CLUSTER; STORAGE_ACCOUNT contains BUCKET
VIRTUAL_NETWORK contains SUBNET FIREWALL ROUTE_TABLE; SUBNET contains NETWORK_INTERFACE PRIVATE_ENDPOINT; ROUTE_TABLE contains NETWORK_ROUTING_RULE; ROUTE_TABLE appliesTo SUBNET; NETWORK_ROUTING_RULE routesTo GATEWAY NETWORK_APPLIANCE; GATEWAY attachedTo VIRTUAL_NETWORK
PEERING connects VIRTUAL_NETWORK; FIREWALL contains NETWORK_SECURITY_RULE; FIREWALL protects NETWORK_INTERFACE LOAD_BALANCER; NETWORK_SECURITY_RULE containsSrcIpRange IP_RANGE; NETWORK_INTERFACE has NETWORK_ADDRESS
LOAD_BALANCER routesTo VIRTUAL_MACHINE KUBERNETES_SERVICE CONTAINER_SERVICE; LOAD_BALANCER serves ENDPOINT; LOAD_BALANCER uses CERTIFICATE; CDN routesTo BUCKET LOAD_BALANCER; CDN uses CERTIFICATE; API_GATEWAY invokes SERVERLESS; API_GATEWAY serves ENDPOINT
DOMAIN contains DNS_ZONE; DNS_ZONE contains DNS_RECORD; DNS_RECORD pointsTo LOAD_BALANCER CDN API_GATEWAY; ENDPOINT exposes WEB_SERVICE; WEB_SERVICE runsOn VIRTUAL_MACHINE
VIRTUAL_MACHINE has NETWORK_INTERFACE; VIRTUAL_MACHINE uses VOLUME; VIRTUAL_MACHINE actsAs SERVICE_ACCOUNT; VIRTUAL_MACHINE createdFrom VIRTUAL_MACHINE_IMAGE; VIRTUAL_MACHINE runs HOSTED_TECHNOLOGY HOSTED_APPLICATION; VIRTUAL_MACHINE has LOCAL_USER; VIRTUAL_MACHINE contains SECRET_INSTANCE
COMPUTE_INSTANCE_GROUP contains VIRTUAL_MACHINE; VIRTUAL_DESKTOP actsAs USER_ACCOUNT; SNAPSHOT copyOf VOLUME DB_SERVER; VIRTUAL_MACHINE_IMAGE contains SNAPSHOT; BACKUP_SERVICE protects VOLUME DB_SERVER; FILE_SYSTEM_SERVICE mountedBy VIRTUAL_MACHINE
SERVERLESS actsAs SERVICE_ACCOUNT; SERVERLESS contains SERVERLESS_PACKAGE; SERVERLESS reads BUCKET SECRET MESSAGING_SERVICE; SERVERLESS_PACKAGE contains SECRET_INSTANCE; MESSAGING_SERVICE triggers SERVERLESS
KUBERNETES_CLUSTER contains NAMESPACE KUBERNETES_NODE; KUBERNETES_NODE runsOn VIRTUAL_MACHINE; NAMESPACE contains POD DEPLOYMENT DAEMON_SET STATEFUL_SET KUBERNETES_JOB KUBERNETES_CRON_JOB KUBERNETES_SERVICE KUBERNETES_INGRESS KUBERNETES_NETWORK_POLICY; DEPLOYMENT manages REPLICA_SET; REPLICA_SET manages POD; DAEMON_SET manages POD; STATEFUL_SET manages POD; KUBERNETES_CRON_JOB manages KUBERNETES_JOB; KUBERNETES_JOB manages POD
POD contains CONTAINER; POD runsOn KUBERNETES_NODE; POD actsAs SERVICE_ACCOUNT; KUBERNETES_SERVICE selects POD; KUBERNETES_INGRESS routesTo KUBERNETES_SERVICE; KUBERNETES_INGRESS serves ENDPOINT; KUBERNETES_NETWORK_POLICY protects POD
CONTAINER instanceOf CONTAINER_IMAGE; CONTAINER_IMAGE storedIn CONTAINER_REGISTRY; CONTAINER_IMAGE contains HOSTED_TECHNOLOGY SECRET_INSTANCE; CONTAINER_SERVICE contains CONTAINER; CONTAINER_SERVICE actsAs SERVICE_ACCOUNT
DB_SERVER contains DATABASE; DB_SERVER encryptedWith ENCRYPTION_KEY; VOLUME encryptedWith ENCRYPTION_KEY; BUCKET encryptedWith ENCRYPTION_KEY; DATABASE holds DATA_STORE; BUCKET holds DATA_STORE; SEARCH_INDEX holds DATA_STORE; DATA_WORKFLOW reads DATA_STORE; BUCKET has RAW_ACCESS_POLICY; CLOUD_LOG_CONFIGURATION writesTo BUCKET
SECRET_CONTAINER contains SECRET; SECRET has SECRET_DATA; SECRET encryptedWith ENCRYPTION_KEY; SECRET_INSTANCE instanceOf SECRET_DATA; SECRET_DATA grantsAccessAs ACCESS_KEY LOCAL_USER; ACCESS_KEY authenticates USER_ACCOUNT SERVICE_ACCOUNT
IDENTITY_PROVIDER contains USER_ACCOUNT GROUP; IDENTITY_PROVIDER has AUTHENTICATION_CONFIGURATION; USER_ACCOUNT memberOf GROUP; ACCESS_ROLE_BINDING assignedTo USER_ACCOUNT GROUP SERVICE_ACCOUNT; ACCESS_ROLE_BINDING grants ACCESS_ROLE; ACCESS_ROLE has ACCESS_ROLE_PERMISSION RAW_ACCESS_POLICY; RAW_ACCESS_POLICY contains POLICY_STATEMENT; POLICY_STATEMENT permits BUCKET SECRET ACCESS_ROLE; USER_ACCOUNT assumes ACCESS_ROLE; SERVICE_ACCOUNT assumes ACCESS_ROLE
REPOSITORY contains REPOSITORY_BRANCH; REPOSITORY_BRANCH contains IAC_RESOURCE_DECLARATION SECRET_INSTANCE; IAC_RESOURCE_DECLARATION declares VIRTUAL_MACHINE BUCKET FIREWALL; REPOSITORY builds CONTAINER_IMAGE; CICD_SERVICE deploys DEPLOYMENT SERVERLESS; CICD_SERVICE reads REPOSITORY; CICD_SERVICE actsAs SERVICE_ACCOUNT; HOSTED_TECHNOLOGY instanceOf TECHNOLOGY
CVE affects HOSTED_TECHNOLOGY; CONFIGURATION_FINDING alertedOn VIRTUAL_MACHINE BUCKET FIREWALL DB_SERVER ACCESS_ROLE; CONFIGURATION_FINDING violates CONFIGURATION_RULE; EXCESSIVE_ACCESS_FINDING alertedOn SERVICE_ACCOUNT USER_ACCOUNT; LATERAL_MOVEMENT_FINDING alertedOn SECRET_INSTANCE ACCESS_KEY; DATA_FINDING alertedOn DATA_STORE; MALWARE_INSTANCE alertedOn VIRTUAL_MACHINE; SECURITY_TOOL_FINDING alertedOn VIRTUAL_MACHINE CONTAINER_IMAGE
"""


def model_links():
    """[(type, link, type)]. A type with several targets for one word gets one field for each, as GraphQL needs."""
    rows = []
    for clause in MODEL.replace("\n", ";").split(";"):
        if words := clause.split():
            rows += [(words[0], words[1], target) for target in words[2:]]
    many = {k: len(list(g)) > 1 for k, g in itertools.groupby(sorted(rows), key=lambda r: r[:2])}
    return [(a, link + "".join(w.title() for w in b.split("_")) if many[(a, link)] else link, b) for a, link, b in rows]


def introspection():
    scalar = lambda name: {"kind": "SCALAR", "name": name, "ofType": None}  # noqa: E731
    fields = {}
    for name, props in TYPES.items():
        fields[name] = [{"name": "id", "args": [], "type": scalar("ID")}]
        for prop in ("name " + BASE + " " + props).split():
            key, _, kind = prop.partition(":")
            fields[name].append({"name": key, "args": [], "type": scalar(kind or "String")})
    for a, link, b in model_links():
        fields[a].append({"name": link, "args": [], "type": {"kind": "OBJECT", "name": b, "ofType": None}})
    types = [{"kind": "SCALAR", "name": n, "fields": None, "enumValues": None, "inputFields": None, "possibleTypes": None} for n in ("ID", "String", "Int", "Float", "Boolean")]
    types += [{"kind": "OBJECT", "name": n, "fields": f, "enumValues": None, "inputFields": None, "possibleTypes": None} for n, f in fields.items()]
    # The query root is named and not listed, so the picture holds the estate and not the API around it.
    return {"data": {"__schema": {"queryType": {"name": "Query"}, "mutationType": None, "types": types}}}


# ---------- the estate -------------------------------------------------------------------------------------------
class Estate:
    def __init__(self):
        self.by_id, self.near = {}, {}
        self.link_words = {(a, b): link for a, link, b in model_links()}

    def add(self, kind, name, **props):
        ident = f"{kind.lower().replace('_', '-')}/{name}"
        if kind not in TYPES or ident in self.by_id:
            raise ValueError(f"{ident} is not a new entity of the model")
        self.by_id[ident] = {"id": ident, "name": name, "type": kind, "properties": {"name": name, "cloudPlatform": "AWS", **props}}
        self.near[ident] = []
        return ident

    def link(self, a, *others):
        for b in others:
            pair = (self.by_id[a]["type"], self.by_id[b]["type"])
            word = self.link_words.get(pair)
            if not word:
                raise ValueError(f"the model has no link {pair}")
            self.near[a].append((b, word))
            self.near[b].append((a, word))
        return a


def add_samples(e, only=None):
    """The sample data of the built-in queries. An entity that the estate has already is the same one."""
    nodes, links = query_samples.estate("wiz", only)
    ids = {}
    for (kind, name), props in nodes.items():
        ids[kind, name] = ident = f"{kind.lower().replace('_', '-')}/{name}"
        if ident not in e.by_id:
            e.add(kind, **props)
    for a, _link, b in links:
        e.link(ids[a], ids[b])
    return e


def build():
    e = Estate()
    add, link = e.add, e.link
    org = add("CLOUD_ORGANIZATION", "Springfield Cloud", nativeType="organization")
    project = add("PROJECT", "Kwik-E-Mart", businessImpact="HIGH")
    subs = {n: add("SUBSCRIPTION", f"kwik-{n}", environment=n, externalId="000000000000", nativeType="account") for n in ("production", "staging")}
    link(org, *subs.values()), link(project, *subs.values())
    technology = {n: add("TECHNOLOGY", n, category=c) for n, c in (("OpenSSL", "Cryptography"), ("nginx", "Web server"), ("Log4j", "Logging"), ("Node.js", "Runtime"))}
    hosted = {}
    for n, tech, old in (("openssl 1.1.1", "OpenSSL", True), ("nginx 1.18", "nginx", True), ("log4j 2.14", "Log4j", True), ("nginx 1.27", "nginx", False), ("node 20", "Node.js", False)):
        hosted[n] = link(add("HOSTED_TECHNOLOGY", n, isEndOfLife=old), technology[tech])
    for n, sev, score, hit in (("CVE-2021-44228", "CRITICAL", 10.0, "log4j 2.14"), ("CVE-2022-0778", "HIGH", 7.5, "openssl 1.1.1"), ("CVE-2021-23017", "HIGH", 7.7, "nginx 1.18")):
        link(add("CVE", n, severity=sev, cvssScore=score, hasExploit=sev == "CRITICAL"), hosted[hit])
    world, office = add("IP_RANGE", "0.0.0.0/0", cidr="0.0.0.0/0"), add("IP_RANGE", "203.0.113.0/24", cidr="203.0.113.0/24")
    key = add("ENCRYPTION_KEY", "kwik-master-key", rotationEnabled=False, nativeType="kms")
    admin = add("ACCESS_ROLE", "AdministratorAccess", highPrivilege=True)
    reader = add("ACCESS_ROLE", "OrdersReadOnly", highPrivilege=False)
    images = {n: add("VIRTUAL_MACHINE_IMAGE", n, architecture="x86_64", isPublic=False) for n in ("kwik-base-2024", "kwik-base-2021")}
    buckets = {n: add("BUCKET", n, isPublic=pub, encrypted=enc, versioning=enc, nativeType="bucket") for n, pub, enc in
               (("kwik-receipts", True, False), ("kwik-orders-archive", False, True), ("kwik-audit-logs", False, True), ("kwik-website", True, True))}
    for n in ("kwik-orders-archive", "kwik-audit-logs"):
        link(buckets[n], key)
    rules = {n: add("CONFIGURATION_RULE", n, severity=s) for n, s in (("Bucket should not be public", "HIGH"), ("Security group should not allow SSH from anywhere", "CRITICAL"), ("Database should not be reachable from the internet", "HIGH"))}
    link(add("CONFIGURATION_FINDING", "kwik-receipts is public", severity="HIGH", result="FAIL"), buckets["kwik-receipts"], rules["Bucket should not be public"])
    link(add("CLOUD_LOG_CONFIGURATION", "kwik-trail", enabled=True), buckets["kwik-audit-logs"])
    for env, sub in subs.items():
        short, live = env[:4], env == "production"
        net = add("VIRTUAL_NETWORK", f"{short}-network", isDefault=False, nativeType="vpc")
        link(sub, net)
        public, inner = (add("SUBNET", f"{short}-{n}", isPublic=n == "public", nativeType="subnet") for n in ("public", "private"))
        link(net, public, inner)
        gate = link(add("GATEWAY", f"{short}-internet-gateway", gatewayType="internet"), net)
        table = add("ROUTE_TABLE", f"{short}-routes")
        link(net, table), link(table, public)
        link(table, link(add("NETWORK_ROUTING_RULE", f"{short} default route", destination="0.0.0.0/0"), gate))
        groups = {}
        for n, ports in (("web", ("443", "80")), ("ssh", ("22",)), ("data", ("5432",))):
            groups[n] = add("FIREWALL", f"{short}-{n}", nativeType="securityGroup", isDefault=False)
            link(net, groups[n])
            for port in ports:
                rule = add("NETWORK_SECURITY_RULE", f"{short}-{n} allow {port}", inbound=True, actionAllow=True, protocol="tcp", portRange=port)
                link(groups[n], rule), link(rule, world if n == "web" or n == "ssh" and live else office)
        if live:
            link(add("CONFIGURATION_FINDING", "SSH open to the internet", severity="CRITICAL", result="FAIL"), groups["ssh"], rules["Security group should not allow SSH from anywhere"])
        balancer = add("LOAD_BALANCER", f"{short}-web", scheme="internet-facing", nativeType="applicationLoadBalancer")
        link(groups["web"], balancer), link(balancer, add("CERTIFICATE", f"*.{short}.kwik.example", expiresAt="2027-03-01T00:00:00Z"))
        link(balancer, add("ENDPOINT", f"https://{short}.kwik.example", port=443, httpStatus=200))
        link(add("DNS_RECORD", f"{short}.kwik.example", recordType="CNAME"), balancer)
        web_role, job_role = add("SERVICE_ACCOUNT", f"{short}-web-role", highPrivilege=False), add("SERVICE_ACCOUNT", f"{short}-jobs-role", highPrivilege=live)
        link(web_role, reader), link(job_role, admin if live else reader)
        fleet = (("web-1", 1), ("web-2", 1), ("bastion", 1), ("jobs", 0)) if live else (("web-1", 1), ("jobs", 0))
        for i, (n, out) in enumerate(fleet):
            made = "2023-02-14T09:00:00Z" if n in ("bastion", "jobs") else "2026-05-12T09:00:00Z"   # some of it is old and forgotten
            vm = add("VIRTUAL_MACHINE", f"{short}-{n}", nativeType="virtualMachine", instanceType="t3.large" if n != "jobs" else "m5.xlarge", operatingSystem="Linux", status="Active", region="us-east-1", createdAt=made, **{"accessibleFrom.internet": bool(out)})
            nic = add("NETWORK_INTERFACE", f"{short}-{n}-nic")
            link(vm, nic), link(public if out else inner, nic), link(groups["ssh" if n == "bastion" else "web" if out else "data"], nic)
            if out:
                link(nic, add("NETWORK_ADDRESS", f"203.0.113.{(10 if live else 60) + i}", isPublic=True))
            disk = add("VOLUME", f"{short}-{n}-disk", sizeGB=100, createdAt=made, encrypted=not out)
            link(vm, disk, images["kwik-base-2021" if n in ("bastion", "jobs") else "kwik-base-2024"], job_role if n == "jobs" else web_role)
            if not out:
                link(disk, key)
            if n.startswith("web"):
                link(balancer, vm), link(vm, hosted["nginx 1.18" if n == "web-1" else "nginx 1.27"], hosted["openssl 1.1.1"])
            if n == "jobs":
                link(vm, hosted["log4j 2.14"])
            if n == "bastion":
                secret = add("SECRET_INSTANCE", "cloud key in ~/.aws", path="~/.aws/credentials", secretType="cloud key")
                link(vm, secret, add("LOCAL_USER", "apu", shell="/bin/bash"))
        server = add("DB_SERVER", f"{short}-orders-db", engine="postgres", version="15", publiclyAccessible=not live, nativeType="rds")
        base = add("DATABASE", f"{short}-orders", engine="postgres")
        store = add("DATA_STORE", f"{short} customer orders")
        link(server, base, key), link(base, store)
        if live:
            link(add("DATA_FINDING", "Payment card numbers", classifier="PCI", matches=48210), store), link(buckets["kwik-orders-archive"], store)
        else:
            link(add("CONFIGURATION_FINDING", "stag-orders-db is public", severity="HIGH", result="FAIL"), server, rules["Database should not be reachable from the internet"])
    # the cluster of production, and what is built for it
    cluster = add("KUBERNETES_CLUSTER", "prod-cluster", version="1.31", publicEndpoint=True, nativeType="eks")
    space = add("NAMESPACE", "shop")
    link(cluster, space)
    registry = add("CONTAINER_REGISTRY", "kwik-registry", isPublic=False)
    repo = add("REPOSITORY", "kwik/shop", visibility="private", language="TypeScript")
    branch = add("REPOSITORY_BRANCH", "kwik/shop main", isDefault=True, isProtected=False)
    link(project, repo), link(repo, branch), link(branch, link(add("IAC_RESOURCE_DECLARATION", "infra/bucket.tf", path="infra/bucket.tf"), buckets["kwik-receipts"]))
    pods = add("SERVICE_ACCOUNT", "shop-pods", highPrivilege=False)
    link(pods, reader)
    for n in ("storefront", "checkout", "inventory"):
        image = link(add("CONTAINER_IMAGE", f"{n}:1.4"), registry)
        link(repo, image), link(image, hosted["node 20"])
        rollout, service = add("DEPLOYMENT", n, replicas=2), add("KUBERNETES_SERVICE", f"{n}-service", serviceType="ClusterIP")
        copies = add("REPLICA_SET", f"{n}-7d9f", replicas=2)
        link(space, rollout, service), link(rollout, copies)
        for i in "ab":
            pod, box = add("POD", f"{n}-7d9f-{i}", hostNetwork=False), add("CONTAINER", f"{n}-{i}", privileged=n == "inventory")
            link(copies, pod), link(service, pod), link(pod, box, pods), link(box, image)
    link("load-balancer/prod-web", "kubernetes-service/storefront-service")
    # people, and the way in that the bastion opens
    idp = add("IDENTITY_PROVIDER", "Springfield SSO", issuer="https://sso.kwik.example")
    team, ops = add("GROUP", "shop-developers"), add("GROUP", "cloud-admins")
    link(idp, team, ops)
    for n, mfa, group in (("apu", False, ops), ("homer", False, team), ("lisa", True, team), ("sanjay", True, ops)):
        user = add("USER_ACCOUNT", n, email=f"{n}@kwik.example", mfaEnabled=mfa)
        link(idp, user), link(user, group)
    link(link(add("ACCESS_ROLE_BINDING", "cloud-admins are administrators"), ops), admin), link(link(add("ACCESS_ROLE_BINDING", "developers read orders"), team), reader)
    leak = add("ACCESS_KEY", "key of apu", active=True, lastUsedAt="2024-11-02T08:00:00Z")
    data = add("SECRET_DATA", "key material")
    link(leak, "user-account/apu"), link(secret, data), link(data, leak)
    link(add("LATERAL_MOVEMENT_FINDING", "From the bastion to administrator", severity="CRITICAL"), secret, leak)
    link(add("EXCESSIVE_ACCESS_FINDING", "prod-jobs-role has unused admin rights", severity="HIGH"), "service-account/prod-jobs-role")
    # events
    queue = add("MESSAGING_SERVICE", "orders-queue", nativeType="sqs")
    vault = add("SECRET_CONTAINER", "kwik-vault")
    token = add("SECRET", "payment-api-token", rotationEnabled=False)
    link(vault, token), link(token, key)
    for n, runtime in (("receipt-maker", "nodejs20.x"), ("order-export", "python3.12")):
        fn = add("SERVERLESS", n, runtime=runtime, nativeType="lambda")
        link(fn, "service-account/prod-jobs-role", queue, buckets["kwik-receipts" if n == "receipt-maker" else "kwik-orders-archive"])
        if n == "receipt-maker":
            link(fn, token), link(add("API_GATEWAY", "kwik-api", protocol="HTTP"), fn)
    link(add("CDN", "kwik-cdn", domainName="cdn.kwik.example"), buckets["kwik-website"])
    for i, sub in enumerate(subs.values()):
        group = add("RESOURCE_GROUP", f"{('shop', 'sandbox')[i]}-stack")
        link(sub, group), link(group, *([*buckets.values(), cluster] if i == 0 else ["db-server/stag-orders-db"]))
    add_samples(e)
    return link(org, "subscription/springfield-sample") and e


ESTATE = build()
INTROSPECTION = introspection()


# ---------- graph search -----------------------------------------------------------------------------------------
def _list(value):
    return value if isinstance(value, list) else [] if value is None else [value]


COMPARE = {"GREATER_THAN": operator.gt, "GREATER_THAN_OR_EQUAL": operator.ge, "LESS_THAN": operator.lt, "LESS_THAN_OR_EQUAL": operator.le}


def _fits(entity, level):
    kinds = [k for k in _list(level.get("type")) if k != "ANY"]
    if kinds and entity["type"] not in kinds:
        return False
    for key, spec in (level.get("where") or {}).items():
        held = entity["id"] if key in ("id", "_vertexID") else entity["name"] if key == "name" else entity["properties"].get(key, entity["properties"].get(key.replace("_", ".", 1)))    # GraphQL names have no dot
        for op, wanted in (spec.items() if isinstance(spec, dict) else [("EQUALS", spec)]):
            low, wanted = str(held).lower(), [str(w).lower() for w in _list(wanted)]
            if op.startswith(("CONTAINS", "STARTS_WITH")):
                if held is None or not any(low.startswith(w) if op == "STARTS_WITH" else w in low for w in wanted):
                    return False
            elif op in ("EQUALS", "NOT_EQUALS"):
                if held is None or (low in wanted) != (op == "EQUALS"):
                    return False
            elif op in COMPARE:
                try:
                    if not all(COMPARE[op](float(held), float(w)) for w in wanted):
                        return False
                except (TypeError, ValueError):
                    return False
            else:
                raise ValueError(f"The sample does not know the operator {op}")
    return True


def paths(level, among, depth=0):
    """What a query tree selects: one list of entities for each way through it, the outer level first."""
    if not isinstance(level, dict) or depth > 8:
        return
    for ident in among:
        entity = ESTATE.by_id[ident]
        if not _fits(entity, level):
            continue
        ways = []
        for clause in _list(level.get("relationships")):
            ids = dict.fromkeys(b for b, _word in ESTATE.near[ident])
            found = list(itertools.islice(paths(clause.get("with") or {}, ids, depth + 1), PATHS))
            if clause.get("negate"):
                if found:
                    break
            elif found or clause.get("optional"):
                ways.append(found or [[]])
            else:
                break
        else:
            own = [entity] if level.get("select") else []
            seen = set()
            for way in itertools.product(*ways):
                path = own + [x for part in way for x in part]
                mark = tuple(x["id"] for x in path)
                if mark not in seen:
                    seen.add(mark)
                    yield path


def answer(document, variables):
    """One GraphQL document in, one JSON body out."""
    document, variables = document or "", variables if isinstance(variables, dict) else {}
    if "__schema" in document:
        return 200, INTROSPECTION
    if "graphSearch" not in document:
        return 200, {"data": {"__typename": "Query"}}
    try:
        query = graph_search_query(document, variables)
        found = list({tuple(x["id"] for x in p): p for p in itertools.islice(paths(query, list(ESTATE.by_id)), PATHS) if p}.values())
    except ValueError as e:
        return 200, {"errors": [{"message": str(e)}]}
    chunk, more, cursor, total = fixture._paginate(found, variables.get("first"), variables.get("after"))
    return 200, {"data": {"graphSearch": {"totalCount": total, "pageInfo": {"hasNextPage": more, "endCursor": cursor}, "nodes": [{"entities": p} for p in chunk]}}}


class Handler(fixture.Handler):
    server_version = "gx-wiz-sample"
    answers = staticmethod(answer)


def env(port):
    """What server.py needs to use the sample."""
    base = f"http://127.0.0.1:{port}"
    return {"GRAPHQL_ENDPOINT": base + "/graphql", "GRAPHQL_AUTH_URL": base + "/oauth/token", "GRAPHQL_CLIENT_ID": fixture.CLIENT_ID,
            "GRAPHQL_CLIENT_SECRET": fixture.CLIENT_SECRET, "GRAPHQL_ADAPTER": "wiz", "GRAPHQL_LABEL": "Wiz", "GRAPHQL_ID": "wiz",
            "GRAPHQL_TOKEN": "", "GRAPHQL_TOKEN_ENV": "GRAPHQL_TOKEN", "GRAPHQL_PROJECT_ID": "*"}    # nothing of a tenant that .env still holds


def main():
    parser = argparse.ArgumentParser(description="A made-up cloud estate behind a Wiz-shaped API")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"wiz sample on 127.0.0.1:{args.port}. Give server.py:\n" + "\n".join(f"  {k}={json.dumps(v)}" for k, v in env(args.port).items() if "SECRET" not in k), flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
