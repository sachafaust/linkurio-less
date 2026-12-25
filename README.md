# linkurio-less

<img src="static/logo.jpg" alt="linkurio-less" width="460">

Read-only graph explorer for any Neo4j database. The page is a Linkurious-style workspace: search, expand, filter, layout, and a Cypher editor. `server.py` serves that page and a JSON API, and runs each read in a Neo4j READ transaction. Cartography is the bundled sample graph, the default styles (`data/cartography_styles.json`), and the built-in queries (`data/cartography-queries.json`).

A GraphQL endpoint is a separate source on the same page. Wiz is the first adapter. See [GraphQL source](#graphql-source).

Python 3.9+, the `neo4j` driver, and Neo4j 5. No build step. The UI is `static/`. Cytoscape holds the graph model. `static/render.js` draws it on Canvas2D. ForceAtlas2 runs in a web worker.

## What it looks like

`docs/screenshots/` is the curated set, taken against the Cartography fixture snapshot and the local Wiz fixture. The UI suite writes its own captures under `tests/screenshots/`, which is gitignored. `landing.png` is the empty-canvas start page. `before-after-v1.png` and `before-after-v2.png` are the older renderer comparison. `docs/compare/` holds the Linkurious comparison sheets.

The empty canvas opens on the start page. With Neo4j and the Wiz fixture both configured, the card has a source select.

![Start page](docs/screenshots/landing.png)

The same select sits in the status bar. This capture has the Wiz fixture selected.

![Wiz fixture selected on the start page](docs/screenshots/app-22-wiz-source.png)

A hub with its neighbors grouped by category. The account is `000000000000` from the fixture snapshot. Double-click a group to load that page.

![Hub groups around account 000000000000](docs/screenshots/app-21-hub-groups.png)

Filters hide a category and grey those nodes out.

![Category filter on the graph](docs/screenshots/app-07-filters.png)

The data-model view reads the live schema.

![Data model with AWSAccount properties](docs/screenshots/app-18-data-model.png)

The Cypher editor runs one read-only query and can add the result to the graph.

![Read-only Cypher editor](docs/screenshots/app-16-code-query.png)

A Cypher result turns Focus on. Nodes outside that result are dimmed, and the result edges are coral. A Wiz graph-search result does not turn Focus on. TODO: decide whether it should. The switch is on the Queries panel for Wiz, and turning it on with an empty set asks you to run a query.

![Focus on a Cypher result from the fixture](docs/screenshots/app-24-focus.png)

Search on the Wiz fixture places its example entities. The legend lists the families on the canvas.

![Wiz fixture graph with the legend](docs/screenshots/app-23-wiz-legend.png)

Ctrl+K opens the command palette. Two or more characters also search nodes.

![Command palette](docs/screenshots/app-25-command-palette.png)

The selection panel opens on select and groups properties into Identity, Exposure, Relationships, Timestamps, and Properties.

![Grouped selection panel](docs/screenshots/app-26-inspector.png)

## Run locally

Needs Docker. The first run installs the venv and the Neo4j 5.26 image. Later runs take about 25 seconds.

```bash
git clone https://github.com/sachafaust/linkurio-less.git && cd linkurio-less
python3 run_local.py
```

That creates `.venv/`, starts container `gx-neo4j` on 127.0.0.1 (bolt 7687, browser 7474, password `tinkerlab-test`), wipes it, loads the Cartography fixture snapshot (6,939 nodes / 11,054 relationships), and opens http://127.0.0.1:8744. Ctrl+C stops the explorer. Neo4j keeps running.

When `GRAPHQL_ENDPOINT` is unset, the same command starts container `gx-graphql` on 127.0.0.1:8791. That fixture is a small Wiz-shaped graph. The test client is `gx-graphql` and the test secret is `tinkerlab-graphql`. Pick **Wiz fixture** on the page. The fixture has no volume.

`docker-compose.yml` is the same two containers without the seed step. `docker compose up -d neo4j graphql`, then `seed_cartography.py --wipe --fixtures`, then `server.py` with `GRAPHQL_ENDPOINT=http://127.0.0.1:8791/graphql` and `GRAPHQL_AUTH_URL=http://127.0.0.1:8791/oauth/token`. The comments at the top of that file are the exact command. `python3 run_local.py --status` prints both containers and whether the explorer port is up.

`python3 run_local.py --keep-data` leaves the database as it is. `--stop` stops the explorer and both containers. `--reset` deletes the Neo4j container, its volume, and the GraphQL fixture.

| Option | What it does |
|---|---|
| `--neo4j-uri neo4j+s://host:7687` | Use this Neo4j and leave its data alone. `NEO4J_URI` in the environment or in `.env` does the same. |
| `--neo4j-uri ... --load-data` | Wipe a local database and load the sample. Refused when the host is not local. |
| `--synthetic N` / `--both` | Load the Cartography-shaped generator, or the fixtures plus that generator. |
| `--live-scale` | Stream exactly 15,000,000 nodes and 60,000,000 edges. Needs about 16 GB of RAM for Docker and 30 GB of disk. `--nodes` and `--edges` override the totals. |
| `--max-nodes N --max-edges M` | Fixed safety ceiling. Omit both and the ceiling follows this machine's RAM. |
| `--port 8755` `--no-browser` `--detach` `--status` | Explorer port, skip the browser, run in the background, or print what is running. |
| `--test` | Budget tests, GraphQL tests (mocked API and the `gx-graphql` fixture), and the 40 UI checks in `tests/run_ui_tests.py`, then keep serving. `--no-serve` exits after the tests. |

## On a Meta Quest

`static/vr.html` shows the sample graph in 3D, in Quest Browser or in VR. Six scenes are built in, starting with AWS account `000000000000` and everything within two hops. Point and pull the trigger, or pinch, to select. Hold and move to turn the graph. Use both hands to scale it. The panels have expand, search, undo, and exit.

Set the headset up once: turn on Developer Mode in the Meta Horizon phone app (Headset Settings), restart the headset, connect it to this machine with a data cable, and choose "Always allow from this computer" inside the headset. Meta asks for a verified developer account for that switch. Then:

```bash
brew install --cask android-platform-tools     # adb
.venv/bin/python tools/quest.py                # leave it running; Ctrl+C stops it
```

`tools/quest.py` opens the page when the headset wakes. One trigger press or pinch anywhere enters VR. WebXR needs a secure page, and `http://localhost` through `adb reverse` counts as one. An address on your network does not. Everything on this machine stays on 127.0.0.1, and the headset reaches only the page files and the read endpoints. The launcher starts a stopped `gx-neo4j` container and never creates, wipes, or seeds one. It keeps the machine from idle sleep while it runs. A laptop with its lid closed still sleeps.

### Without a headset

```bash
.venv/bin/python tools/quest.py --emulate      # an emulated Quest 2, full screen in Chrome
```

This opens `static/vr-next.html`, the next version of the page, and needs no adb. The mouse aims the right controller, the left button is the trigger, and the wheel is the thumbstick. H lists all keys. The emulator (IWER, MIT) is fetched once from the npm registry into `.cache/test-deps/` and checked against a pinned hash. It shows the look and the controls. Frame rate and comfort need the real headset.

`tools/quest.py` without `--emulate` still opens the first version, `static/vr.html`. While it runs, the headset can also open `http://localhost:8744/vr-next.html`.

### The next version: the explorer in the headset

The page opens with a graph on it: the last one you had, or the AWS starter scene. Step inside with one trigger press or pinch, and it stands around you. The first time, a lesson of eight steps starts beside it. If Neo4j is not up yet, the page says so and loads by itself later. The card with the starter scenes comes after New, or with `?scene=none`. `?scene=aws` (also `homer`, `okta`, `github`, `keycloak`, `containers`) opens one of them, and `?viz=<id>` opens a saved view.

It does what the 2D page does with a graph: search, expand by type and amount, collapse, select, pin, hide, filter, group, color and size by a property, six layouts, focus on a query's result, Cypher and saved queries, saved views, export. The menus have the rows of the 2D menus, with the same counts and the same reasons when a row is off.

| | Controllers (right hand is the main one; Settings swaps them) | Hands |
|---|---|---|
| Select | trigger on a node or a relationship | pinch |
| Expand | double tap the trigger on a node | double pinch |
| Choose what to load | hold the trigger on the number of a node and pull out a strand; stick left or right sets the amount | pinch the number and pull |
| Menu | A on a node, a relationship, or empty space | pinch a node and hold still |
| Select more | hold A and tap; hold B and tap adds the neighbors too | hold a pinch on empty space with the other hand, or press Add |
| Lasso | hold A and draw around nodes, or press Lasso | press Lasso, then pinch and draw |
| Move a node | drag it; A during the drag pins it when you let go | pinch and drag |
| Turn | drag empty space, or stick left or right | pinch empty space and move |
| Zoom | stick up or down, or both grips apart and together | both hands pinch empty space, apart and together |
| Carry the graph | grip and move | pinch the bar below the graph |
| Find it again | press the main stick; press the other one for the minimap | zoom buttons, minimap |
| Undo, redo | X and Y. Hold X for the history, hold Y for all commands | buttons in the top bar |
| Close or go back | B | Close in the tool strip |
| Panels | point and press; grip moves a panel | point and pinch; the keyboard comes close enough for a fingertip |

A light squeeze of the grip with the trigger does nothing: a grip counts when it is firm and the hand moves. Two grips that close together always take the graph. While the ray rests on a node the graph stands still, so a second press goes where you point.

**Path** shows the route between two nodes. Pick From and To from a menu, by pointing, or by search. The nodes of the route line up in view with their captions, the rest of the graph steps back, and the panel lists every node with the relationships between them, to read, select or expand. Routes that only run through accounts and other hubs are left out at first and named as such. If the canvas has no route, it asks the database, up to six relationships.

Different from the 2D page on purpose:

- With groups closed, Select counts what is drawn. Open the groups to select their members.
- Export writes the members of closed groups and of grouped relationships. Only what you hid stays out.
- New also ends grouping by a rule and grouped relationships.
- An icon marked automatic is a guess from the category name. The 2D page shows a letter there.
- Downloads and links wait on the page until you take the headset off.
- The headset cannot change data. Saved queries are read-only there.

### Tests

`tests/test_quest.py` checks the launcher with a fake adb, and `tests/run_vr_tests.py` the first version. For the next version `node --test tests/vr/*.test.mjs` covers the parts without a page. These drive the page in an emulated Quest 2 and start a server of their own: `run_vr_start_tests.py` (the opening graph, the eight steps, the first presses, routes in view), `run_vr2_tests.py` (graph and input), `run_vr_read_tests.py` (selection, path, table), `run_vr_shape_tests.py` (filters, design, layouts), `run_vr_desk_tests.py` (queries, export, settings), `run_vr_panel_tests.py`, `run_vr_view_tests.py`, and `run_vr_parity_tests.py`, which compares the headset with the 2D page row by row. The top of `run_vr2_tests.py` says how to fetch the emulator.

## Your own Neo4j

Copy `.env.example` to `.env` (gitignored) or export the same variables. The environment wins over `.env`. Use a user with the reader role. A bolt URI that already contains a user or password is refused. `NEO4J_PASSWORD` may be empty when Neo4j has no password. Leave the variable out only when it is unset; `run_local.py` then asks, and Enter sends an empty password.

`python3 server.py` with no password still opens the page. Add Neo4j and Add GraphQL each write their own settings into `.env`. That file is gitignored. The password, client secret, and token are not written into `gx.local.json`, and the page does not show them again after you save. Test checks the form before it is saved. Diagnostics opens on Queries: the GraphQL document, its variables, and the response. Server and Explorer stay in the same list.

`python3 server.py --fresh` starts this run with no Neo4j and no GraphQL connection, so the page opens without waiting on a saved database and does not list a Neo4j source until one is saved. The `.env` file stays for the next normal start. Add the connection from the page.

```bash
NEO4J_URI=bolt://127.0.0.1:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=...
NEO4J_DATABASE=neo4j
```

The `neo4j` driver is not part of system Python. Install it once into `.venv` (the same environment `run_local.py` creates):

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python3 server.py    # http://127.0.0.1:8744
```

`python3 server.py` uses that `.venv` when the driver is already installed there.

`HOST`, `PORT`, and `QUIET` change the listener. The server answers a request whose Host header names localhost, an IP address, or the `HOST` address. `GX_ALLOWED_HOSTS` adds host names, separated by commas. A POST, PUT, or DELETE must send `Content-Type: application/json`, and its Origin, when present, must be the explorer itself. So a page on another site cannot save queries or start a rebuild. `GX_ENV` points at a different env file. `SEARCH_FULLTEXT_INDEX` names a full-text index. Without one, search scans at most 200,000 nodes. `python3 tools/create_fulltext_index.py --yes` creates `gx_search`.

The first launch writes a canvas working set to `gx.local.json` from CPU and RAM. The first browser open adds the GPU. Canvas budget in the status bar edits nodes, edges, neighbors per expand, and rows per query. Save writes the file for the next launch. The file is gitignored. `GX_CONFIG` points somewhere else. `MAX_NODES`, `MAX_EDGES`, `EXPAND_LIMIT`, and `CYPHER_ROW_LIMIT` fix the ceiling when you want one.

## GraphQL source

The page shows one source at a time. Search, expand, filters, layout, the data model, and Queries follow that source. Neo4j opens the Cypher library. A Wiz source opens the two graph searches in `data/wiz-queries.json` (internet-exposed EC2 instances, and security groups open to `0.0.0.0/0`). Cypher stays on Neo4j. A generic endpoint has no saved queries. GraphQL results stay in the GraphQL view. Wiz is the first adapter. Search builds `graphSearch` from the tenant schema and sends the query object as a `$query` variable. Every query object carries `type` at every level. When you choose no entity type, the type is `ANY`. On a Wiz tenant, `where` is the opaque scalar `GraphPropertyPredicate`. The explorer sends it as JSON. Wiz does not check its keys, so a misspelt property returns no result. A name search with no entity type uses `cloudResourcesV2(filterBy: {search})`, because `ANY` with a name filter takes more than 100 s. A source scoped to one project uses that search only when its filter takes `projectId`. Otherwise it asks for an entity type. With no entity type, a property filter is an `EQUALS` on `ANY`, which the tenant answers in about a second. A name and a property together need an entity type. An entity loads by `_vertexID`, because `id` matches nothing. Expand anchors the outer entity by `_vertexID` and reads the neighbors from `with`. The relationship type is `ANY` unless you choose one. A saved query that filters on a property key with a dot, such as `accessibleFrom.internet`, passes `where` as a `$where: GraphPropertyPredicate` variable. GraphQL cannot parse that key inline. A saved query draws its edges from its own query tree. `graphSearch` returns paths that list the levels with `select: true`, so the explorer links each entity to its nearest selected ancestor in the tree. A `related (via unselected)` edge is dashed, and it means the two entities link through a level that the query did not select. When the explorer cannot read the tree, or a path does not fit it, that path draws no edges and the page says the edges are not known. `quick` goes with the request when the tenant publishes it. When introspection lists no `graphSearch` arguments (the `gx-graphql` fixture), the explorer keeps the older `$query: GraphEntityQueryInput!` documents. A request that gets no answer within 30 s fails at once with HTTP 504 and is not retried. A Wiz tenant reads its search shape from a few `__type` queries (about 0.4 MB and 1-2 s). Full introspection is 11 MB, takes about 20 s, and is rate limited. Search, expand, the node total, and `/api/schema` use that shape, so the Wiz `/api/schema` has no categories. The data-model window asks `/api/schema?full=1` for full introspection, with a longer timeout (`GRAPHQL_SCHEMA_TIMEOUT`, 90 s, at most 600 s). A probe that times out or gets HTTP 401 or 5xx does not fall back to full introspection, and the failure is kept for 30 s so each call does not send it again. The neighbor summary for several nodes sends one `graphSearch` per node at the same time, up to `GRAPHQL_MAX_INFLIGHT`, and merges the answers in node order. The node total on a Wiz source is one `graphSearch` `totalCount`. Relationship totals stay unknown. A generic endpoint exposes the data model from introspection and has no instance search until an adapter exists. `python3 run_local.py` starts the local `gx-graphql` fixture when `GRAPHQL_ENDPOINT` is unset, and `python3 tests/test_graphql.py` checks that fixture when Docker is running. The same run drives search, saved queries, expand, filters, and Diagnostics in a headed browser against a mock that models the live Wiz contract.

Set the endpoint in the environment, in `.env`, or with Add GraphQL on the page. Wiz takes `GRAPHQL_CLIENT_ID` and `GRAPHQL_CLIENT_SECRET` and returns an access token from the Wiz token host for its offering: Wiz (`wiz.io`) or Wiz for Government (`wiz.us`). `WIZ_OFFERINGS` in `graphql_source.py` names both, and the page reads that table. The body is form fields: `grant_type=client_credentials`, `client_id`, `client_secret`, and `audience=wiz-api`. The GraphQL call sends `Authorization: Bearer` and does not send the client id. A bearer you already have can be saved as `GRAPHQL_TOKEN` when there is no client secret. `GRAPHQL_AUTH_URL` overrides the auth host. The secret and the token stay in the gitignored file or in the environment. `gx.local.json` can name the endpoint and the variable that holds the token. A token or client secret in that file is removed on startup.

```bash
GRAPHQL_ENDPOINT=https://api.<region>.app.wiz.io/graphql
GRAPHQL_CLIENT_ID=...
GRAPHQL_CLIENT_SECRET=...
GRAPHQL_ADAPTER=wiz
```

Or a `graphql` list in `gx.local.json`:

```json
"graphql": [
  {"id": "wiz", "label": "Wiz", "endpoint": "https://api.<region>.app.wiz.io/graphql", "adapter": "wiz", "token_env": "GRAPHQL_TOKEN", "project_id": "*"}
]
```

`GRAPHQL_ENDPOINT` overrides a file entry with the same id. `GRAPHQL_LABEL`, `GRAPHQL_ID`, `GRAPHQL_TOKEN_ENV` (default `GRAPHQL_TOKEN`), and `GRAPHQL_PROJECT_ID` (default `*`) are optional. On a `wiz.io` host the adapter defaults to `wiz`. Any other host defaults to `generic`.

The token URL for each offering is `WIZ_OFFERINGS` in `graphql_source.py`. An endpoint is Wiz when its host is `wiz.io` or `wiz.us`, or ends in `.` plus that domain. A look-alike host is not Wiz and stays `generic` unless `GRAPHQL_ADAPTER=wiz`.

A tree edge whose level the query selected is type `related` and is drawn solid. `related (via unselected)` is the dashed edge through a level the query did not select. The inspector says Wiz did not report a relationship type for either. Expand still uses type `related` because the result is the entity, not the relationship name (`graphql_source.py`, `WizAdapter`).

The client sends queries only. A mutation is refused before the request is built. HTTP 401 with a client id and secret requests a new access token once and retries. The page says "token expired" only when the API says the token is expired. Other refusals keep the HTTP status. HTTP 429 backs off, and `GRAPHQL_MAX_INFLIGHT` caps concurrent requests (default 4). On a generic endpoint the data model is the introspection schema: object types, fields, and relationships, with scalar fields as properties. On Wiz, `GET /api/schema` is the search shape and `GET /api/schema?full=1` is full introspection. Search and expand load one page at a time. Diagnostics (`diagnostics.py`) keeps the GraphQL document and its variables, and removes passwords, client secrets, and bearer tokens. The client id stays in the connection form.

## Workspace

The landing card and the status bar each have a source select. One source is on screen at a time. The status bar also shows the canvas budget, "Laying out…" while a layout runs, and the schema-cache chip. Clicking the chip calls `POST /api/cache/refresh`.

The legend under the canvas lists the style families that have a node on screen. `data/cartography_styles.json` defines those families (compute, storage, network, identity, github, okta, gcp, findings). Uppercase category names in that file are Wiz entity types. Each reuses the icon and color of the closest Cartography type.

Focus dims every node that was not in the last result and draws the result edges in coral (`#e07a5f`). The button is on the top toolbar and the switch is in Queries. A Cypher run fills that set and turns focus on. A Wiz graph-search run does not. TODO: decide whether a Wiz result should turn focus on. The switch is visible for Wiz today, and turning it on with an empty set says to run a query.

Ctrl+K opens the command palette. It lists commands (search, fit, expand, pin, help, queries, Cypher, data model, refresh data model, focus, theme) and the saved query names. Two or more characters also search nodes and group them by category. `/` focuses search, `F` fits, `E` expands the selection, `P` pins or unpins, `?` opens help.

Selecting a node opens the left panel. Closing it leaves a tab. Properties are grouped into Identity, Exposure, Relationships, Timestamps, and Properties. Cartography `_module_*` fields sit under Module fields. Copy id works on every source. Open in Neo4j is shown only for a Neo4j source and uses the Bolt URI from `/api/status` to build a Browser URL. A Wiz node that arrived with a short property list shows "Reading properties…" and then loads the rest. An edge whose type is still the default grey is drawn coral when the type matches `TRUST`, `POLICY`, `IP_RULE`, `ALLOWED_BY`, `ASSUMED_ROLE`, `ASSUME_ROLE`, or `STS_ASSUMEROLE`, unless Design has set another color.

## Saved queries

Open Queries on the right toolbar. The panel lists the built-in queries first, then your own queries for the open connection. Hover a row to Run, Edit, Duplicate, or Delete it. A click on the row runs it. The search box filters by name, tag, and description.

New query opens the editor for Neo4j (Cypher) and for Wiz (a graph-search document plus a variables JSON object). Validate runs the read-only check and then the syntax check. On Neo4j it sends `EXPLAIN` in a read transaction, which reads no data. On Wiz it checks the braces and the definitions, and the tenant checks the fields when Preview runs. Preview runs the query and shows the counts, and it adds nothing to the canvas. Save and run saves the query and adds its result.

The server refuses a write clause, a mutation, a GraphQL document that is not well formed, a body over 100 KB, or variables that are not a JSON object. `NaN` and `Infinity` are not JSON, so variables that hold them are refused too. It uses the same message as at run time. A generic GraphQL source has no saved queries, because its adapter cannot run documents.

Your queries live in `gx.queries.json`, next to `gx.local.json`. `GX_QUERIES` names another path. Git ignores the file, and the server writes it with mode 0600. Two explorers can share the file. Each change takes a lock on `gx.queries.json.lock` and writes a temporary file with its own name.

The file holds one list per connection: a Neo4j URI and database, or a GraphQL endpoint, adapter, and project. The key is a hash, so two connections never share a list. The file never holds a password or a token.

- Each built-in has an `id` in `data/cartography-queries.json` or `data/wiz-queries.json`. The page id is `builtin:<file>:<id>`. An entry with no `id` takes a slug of its name. A new entry or a removed entry does not move the other ids.
- Editing a built-in query saves your own copy and hides the built-in. A later `git pull` that changes `data/cartography-queries.json` does not overwrite your edit. Deleting that copy shows the built-in again.
- Delete on a built-in hides it. The three-dot menu has Restore built-in queries.
- Delete asks first, and the toast offers Undo.
- The three-dot menu also has Import and Export. Export writes a JSON array of your queries. Import adds each valid entry and lists the entries it skipped, with the reason. One import has at most 1,000 entries.
- Queries that an older page saved in this browser (`gx:queries`) move to the server store on the first open of a Neo4j connection. The page removes the browser copy after the server confirms.

## Schema cache

The data model is slow to build. A 15M-node Neo4j takes about 80 s, and a full Wiz introspection takes about 20 s and is rate limited. The explorer saves each data model in `.cache/`, one JSON file per connection, so a restart on a known connection starts at once. The folder is gitignored, each file is mode 0600, and `GX_CACHE_DIR` moves it.

- **Key.** A Neo4j entry belongs to one URI, database, user, and server version. A GraphQL entry belongs to one endpoint, adapter, project, and credential. The credential is a hash of the client id (or of the token when there is no client secret). No password, token, or secret is saved. A payload with a string value that looks like one is served and not saved, and the cache line says why. Property names such as `password` or `token` are not values, so they do not stop the save.
- **What is saved.** The Neo4j data model, the Wiz search shape, and the full Wiz introspection. Search results, expand pages, and node lookups are not saved.
- **Freshness.** A saved copy is served at once. When it is older than `GX_CACHE_MAX_AGE` (24 h), the server rebuilds it in the background and swaps it in. A failed rebuild keeps the old copy and logs the error in Diagnostics. A Neo4j count store that names a new label or relationship type starts a rebuild too.
- **Wiz rate limit.** Each HTTP 429 sets a cool-down from its `Retry-After`, the last one too. A background rebuild waits it out. The shape and the full introspection rebuild at least `GX_CACHE_GAP` seconds apart (20). The spacing belongs to the endpoint, so a Data connection save keeps it.
- **Recovery.** A corrupt file, an unreadable file, or a file from an older cache version is ignored and rebuilt. A read-only or full disk turns the disk cache off with one log line, and the data model stays in memory.

The landing card and the data-model window name the entry and its age, for example "Neo4j data model cached 3 h ago (built in 80 s)". On Wiz, the landing card shows the search shape and the data-model window shows the full schema. Each has its own Refresh button. The age moves forward while the page is open. Refresh rebuilds in the background, and a toast says when it is done. Diagnostics has Clear cache. `GET /api/cache` lists the saved copies, `POST /api/cache/refresh` with `{"what": "schema"}`, `{"what": "model"}`, `{"what": "all"}`, or a slot name rebuilds now, and `POST /api/cache/clear` drops the files for the active source.

## API

The page calls these JSON endpoints on the same host. `POST /api/cypher` takes one read-only Cypher statement and returns its nodes, relationships, and rows. A statement with no `LIMIT` is capped at the working set.

| Method | Path | Returns |
|---|---|---|
| GET | `/api/status` | connection, counts, working set, safety ceiling, active source |
| GET | `/api/sources` | sources you can pick. The token is omitted |
| POST | `/api/source` | `{"id":"wiz"}` switches the active source |
| GET | `/api/connection` | Neo4j and GraphQL settings. The password, client secret, and token are omitted |
| POST | `/api/connection` | saves one connection into `.env` |
| POST | `/api/connection/test` | checks the form and does not save it |
| GET | `/api/diagnostics` | server and explorer log lines, with secrets removed |
| GET | `/api/schema` | labels, relationship types, counts, and how old the saved copy is. `?refresh=1` rebuilds it. `?full=1` asks a GraphQL source for full introspection. Wiz without `full=1` is the search shape |
| GET | `/api/cache` | saved data models for the active source: built at, age, build time, size, rebuild running |
| POST | `/api/cache/refresh` | `{"what":"schema"}`, `{"what":"model"}`, `{"what":"all"}`, or a slot name. `schema` is what `GET /api/schema` reads. `model` is what the data-model window reads. Returns at once |
| POST | `/api/cache/clear` | drops the saved data models for the active source |
| GET | `/api/styles` | colors, icons, captions |
| GET | `/api/queries` | built-in and saved queries for the active source, each with `id`, `builtin`, and `editable` |
| POST | `/api/queries` | saves a new query for the active connection |
| PUT | `/api/queries/<id>` | changes a saved query. A built-in id saves a copy and hides the built-in |
| DELETE | `/api/queries/<id>` | deletes a saved query, or hides a built-in |
| POST | `/api/queries/validate` | runs the read-only check on a query body and saves nothing |
| POST | `/api/queries/restore-builtins` | shows the hidden built-in queries again. `{"ids": [...]}` limits it to those ids |
| GET | `/api/queries/export` | the saved queries of the active connection as a JSON array |
| POST | `/api/queries/import` | adds a JSON array of queries and reports `added` and `skipped` |
| POST | `/api/graphql` | one read-only GraphQL query on the active GraphQL source |
| GET | `/api/search` | nodes or relationships matching a string |
| POST | `/api/nodes` | nodes by element id |
| POST | `/api/neighbors` | neighbor counts for the selection |
| POST | `/api/expand` | one page of neighbors |
| POST | `/api/edges-between` | relationships among the nodes on screen |
| POST | `/api/cypher` | one read-only Cypher query |
| POST | `/api/budget/suggest` | a working set for the reported CPU, RAM, and GPU |
| POST | `/api/budget/refine` | writes the browser GPU into an automatic working set once |
| POST | `/api/budget` | saves the working set for the next launch |

## Sample data

`seed_cartography.py` reads the same environment and `.env`. It refuses a URI that is not localhost. `--wipe` empties that local database first.

```bash
python3 seed_cartography.py --wipe --fixtures                 # snapshot in data/cartography-fixtures.json.gz
python3 seed_cartography.py --wipe                            # 1,099 synthetic nodes
python3 seed_cartography.py --live-scale --dry-run            # print the 15M / 60M plan
```

Rebuild the snapshot from a Cartography checkout with `sh tools/cartography_fixtures/regenerate.sh`.

## Where things live

| Path | Role |
|---|---|
| `server.py` | HTTP server, source switch, and read-only Cypher |
| `graphql_source.py` | GraphQL client, introspection model, and the Wiz adapter |
| `diagnostics.py` | Diagnostics log. Secrets are removed before a line is stored |
| `neo4j_env.py` | `NEO4J_*` from the environment, then `.env` |
| `query_store.py` | saved queries per connection in `gx.queries.json` |
| `schema_cache.py` | the saved data models in `.cache/` |
| `static/app.js` | UI |
| `static/render.js` | Canvas2D renderer |
| `static/vr.html`, `static/vr*.js` | the VR page: data, input, panels, and the 3D layout |
| `static/vr-next.html`, `static/vr/main.js` | the next VR page: state, frame loop, and `run()`, the one place where a command is carried out |
| `static/vr/input.js`, `hands.js`, `flat.js`, `emulate.js` | one table of gestures; controllers and hands; mouse and keyboard; the emulated headset |
| `static/vr/doc.js`, `ops.js`, `store.js`, `select.js`, `path.js` | the graph document, edits with undo, what is kept in the browser and exported, selections, routes |
| `static/vr/view.js`, `sim.js`, `space.js`, `tools.js`, `fan.js`, `style.js` | drawing, layouts and physics, fitting the graph between the panels, lasso and strands, colors and icons |
| `static/vr/ui.js`, `menus.js`, `panels.js`, `panels/`, `text.js` | the curved panels, the menus, one file for each panel, text and keyboard |
| `static/vr/help.js`, `feedback.js` | labels, the eight steps, the Help panel; sound and haptics |
| `tools/quest.py` | opens the VR page on a connected Meta Quest, or with `--emulate` in Chrome |
| `run_local.py` | venv, Docker Neo4j, GraphQL fixture, sample load, server |
| `docker-compose.yml` | the same two containers, without seeding or starting the explorer |
| `tools/graphql_fixture.py` | Wiz-shaped fixture served by container `gx-graphql` |
| `data/cartography_styles.json` | families, category color, icon, caption, and Wiz entity types |
| `data/cartography-queries.json` | Neo4j Cypher library |
| `data/wiz-queries.json` | Wiz graph-search library |
| `docs/screenshots/` | Curated UI captures. The suite writes gitignored `tests/screenshots/` |
| `docs/compare/` | Linkurious comparison sheets |
| `tests/test_budget.py` | working-set math and a tiny read-only server check |
| `tests/test_graphql.py` | mocked GraphQL API, paging, the source switch, a headed tenant page, and the Docker fixture |
| `tests/test_neo4j_env.py` | credential loading |
| `tests/test_queries.py` | the saved-query store: source keys, validation, built-ins, file safety, import and export |
| `tests/test_disk_cache.py` | the schema cache: restart reuse, refresh, key isolation, no host or secret on disk, the cache API, and a headed page |
| `tests/test_privacy.py` | the privacy scan of every tracked file. It must pass before a push |
| `tests/run_ui_tests.py` | Playwright UI suite. Set `CHROME` to override the browser |
