# linkurio-less

<img src="static/logo.jpg" alt="linkurio-less" width="460">

**Explore your cloud graph in the browser, or step inside it in VR.**

[![Demo of the graph in VR on a Meta Quest: shelves of the data schema, the powers on a glove, a path between two nodes, a black hole, the graph as a globe between two hands, and a shockwave](docs/vr-demo.webp)](#your-graph-in-vr)

**[▶ Watch the 35-second demo, with sound](https://github.com/user-attachments/assets/8fcde493-f693-4d9c-865d-054a7d32f136)** · [Try it in VR or 3D](#in-3d-and-vr-if-you-want-it)

## Your graph in VR

Put on a Meta Quest and your data stands around you. Your bare hands are enough, and controllers work too.

https://github.com/user-attachments/assets/8fcde493-f693-4d9c-865d-054a7d32f136

| | |
|---|---|
| **Stand inside the data schema** | All of Cartography (over 1,000 types) or Wiz on a wall around you, or on shelves: identity, compute, network, storage. |
| **Snow globe** | Hold the whole graph between your hands. Spin it, shrink it to a marble, open your arms and it fills the view. |
| **Web shooter** | Shoot two nodes and see the path between them, with everything else dimmed. |
| **Shockwave** | Punch a node and watch what it reaches, hop by hop. |
| **Black hole** | Make a fist, and every node of one kind flies to you. |
| **Powers on your wrist** | Look at the back of your hand for these and more, and for the layouts. |
| **22 skills by discipline** | Three more tabs on the wrist, for data science, threat hunting and security engineering: an attack tower, dominoes, a city of your assets, and more. |

It only reads: nothing you do in VR changes the database. No headset? The same graph opens [in 3D in any browser](#in-3d-and-vr-if-you-want-it), or in an emulated Quest.

## The explorer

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

![Data schema with AWSAccount properties](docs/screenshots/app-18-data-model.png)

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

That creates `.venv/`, starts container `gx-neo4j` on 127.0.0.1 (bolt 7687, browser 7474, password `tinkerlab-test`), wipes it, loads the Cartography fixture snapshot with the [sample data of the built-in queries](#built-in-queries) (6,996 nodes / 11,130 relationships), and opens http://127.0.0.1:8744. Ctrl+C stops the explorer. Neo4j keeps running.

When `GRAPHQL_ENDPOINT` is unset, the same command starts container `gx-graphql` on 127.0.0.1:8791. That fixture is a made-up Wiz-shaped estate, and it answers every built-in Wiz query. The test client is `gx-graphql` and the test secret is `tinkerlab-graphql`. Pick **Wiz fixture** on the page. The fixture has no volume.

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
| `--test` | Budget tests, GraphQL tests (mocked API and the `gx-graphql` fixture), and the UI checks in `tests/run_ui_tests.py`, then keep serving. `--no-serve` exits after the tests. |

## In 3D and VR, if you want it

The 2D page is the explorer. 3D and VR are optional, and nothing of them loads until you ask. **View in VR** on the start page, in the main menu, and in the command palette opens the guide with the demo, `static/vr-guide.html`, in a new tab: http://127.0.0.1:8744/vr-guide.html while the explorer runs. It has the set-up with a check for each step, the controls, and what to do when something does not work.

- **Only a browser.** Open `/vr-next.html`. It is the graph in 3D, with a mouse or a finger. It does not take over the 2D canvas.
- **No headset.** An emulated Quest 2 in Chrome. H lists the keys.

  ```bash
  .venv/bin/python tools/quest.py --emulate
  ```

- **A Meta Quest.** Set it up once, then leave this running. The page opens when the headset wakes, and one trigger press or pinch enters VR.

  ```bash
  .venv/bin/python tools/quest.py
  ```

Run the launcher, `tools/quest.py`, in a second terminal, beside the explorer. It was tried on a Mac. Linux is untested, and it does not run on Windows. It reads the Neo4j password from `.env`, which `run_local.py` does not write. For the sample database, run this once in this folder. It does nothing if you already have a `.env`:

```bash
[ -e .env ] || (umask 077; echo 'NEO4J_PASSWORD=tinkerlab-test' > .env)
```

Set the headset up once. These steps were tried with a Quest 2 and a Mac.

1. Get a Meta developer account that is verified and belongs to an organization. Meta asks that you are at least 18.
2. In the Meta Horizon phone app, open your headset, Headset Settings, Developer Mode, and turn it on. Restart the headset.
3. Install adb with [Homebrew](https://brew.sh/): `brew install --cask android-platform-tools`.
4. Switch the headset on, connect it with a USB cable that carries data, and start `tools/quest.py`. "No headset on adb" means the cable or Developer Mode.
5. In the headset, at "Allow USB debugging", choose "Always allow from this computer". The Quest Link question can cover it, so dismiss that first. If there is no question, plug the cable in again while you wear the headset, or restart the headset.

The Mac must stay on, open, and connected. The launcher prevents idle sleep. WebXR needs a secure page: `http://localhost` through the cable counts as one, and a plain http address on your network does not. The launcher listens on 127.0.0.1, and the headset reaches only the page files and the read endpoints. `--allow-changes` also lets it save, edit and delete queries, refresh the cache, save the budget and read diagnostics, in the same files as the 2D explorer. The connection settings stay out of reach either way. It shows the sample graph; `--any-data` opens another Neo4j. It starts a stopped `gx-neo4j` container and never creates, wipes, or seeds one. Ctrl+C removes the port mapping and stops what the launcher started. The emulator (IWER, MIT) is fetched once from the npm registry into `.cache/test-deps/` and checked against a pinned hash.

What the 3D and VR page does differently from the 2D page:

- It opens the last graph you had there, or the AWS starter scene. `?scene=aws` (also `homer`, `okta`, `github`, `keycloak`, `containers`, `none`) picks one, and `?viz=<id>` opens a saved view.
- **Graph** and **Data schema** are the two modes. Choose one on the start screen, and switch between them at the left of the bar. Your graph waits unchanged.
- **The data schema** stands on a wall around you: the whole schema of Cartography, and grey for what your data does not hold. Press a category for its links and properties, and press twice to open what it links to. It opens about three meters away. **Fit** shows all of it in one view. Grab it anywhere, with one hand or both, and pull once: it stands around you. Push, and it goes away again.
- **Nothing of it is left out.** Every type and every link of the schema is drawn, in all six layouts, and no two links are put together as one. The bar counts what is drawn, for example **All 272 types and 1,650 links**. When less is on show (one module, only your data, a part you opened) it says so, for example **184 of 1,107 types, 516 of 2,971 links**. Press it to read what is left out and why, and **Show everything** brings it back. A long link is thin and goes round behind the types; select a type and its links come out. A link from a type to itself is a small loop. A broken ring marks a type that has no link in the schema. Every name that has room shows, so pull closer to read more of them. When the headset misses frames it shows fewer names, never fewer types or links.
- **Layout**, on your other wrist and in the lower bar, chooses one of six pictures with one press. **Around you** is the one it opens with. **Layers** gives each family a solid shelf of its own, one above the other, and they unfold one by one. The name stands on the front edge. Point at it to light the links of that shelf, press it to select what is on it. Links to other shelves run behind, and are faint until then. **Web**, **Star**, **Tree** and **Families** are the others. All of them stand around you: grab anywhere and push or pull, or drag a selected category out.
- **Pull one category out.** Select it, then drag it: it comes alone and stays where you let go. **Put it back** returns it, and **Around you** returns all of them.
- **The card** of a category opens small, under the view. **Details** opens it in full. Drag it by any part that is no button; the next card opens where you put it.
- **Show** chooses the whole schema, one module, or only what your data holds. **By module** gives every intel module a field of its own. See [Schemas](#schemas).
- **The left controller**, in the data schema: the trigger selects and drags like the right one, the grip pushes, pulls and turns the wall, the stick turns it, a press on the stick straightens it, X is undo, and Y is redo, or finds a category when you hold it. **Controls** in the lower bar shows this for both hands.
- **Two sources.** **Data from** on the start screen, and the button with the name of the source in the bar, choose where the data comes from, for example **Cartography** or **Wiz**. This works on the graph and in the data schema, and each source keeps its graph, its undo steps and your place in it. The first time, Wiz opens with its internet-exposed machines and what they link to. `tools/quest.py` uses the Wiz connection saved on this machine and reads the setting when it starts. Without one, **Wiz** shows placeholder data (`tools/wiz_sample.py`): the names are invented and the schema is a simplified picture, not that of a tenant. `--no-wiz` leaves Wiz out.
- **The quick wheel** has eight shortcuts. Hold the trigger or a pinch still on empty space for about half a second, move towards a slice, and let go. The same direction is always the same slice. Let go in the middle to cancel.
- **Settings** is one board for hands, comfort, panels, look and sound, and it chooses the eight slices. **Start distance** says how far away the graph and the data schema stand at first, and after another layout or source: near, normal or far. Normal puts the data schema about three meters away, near puts it around you, and far shows all of it at once. Open it from the menu, the command palette, or the wheel. Every change shows at once, and **Everything back** undoes them all.
- **Two gloves**, one with teal lights and one with amber. Turn a wrist to you, as to read a watch, and its menu unfolds out of the glove; the other hand presses it, with a ray or a fingertip. It holds still in the air, so your arm can rest, and it folds away when you turn the wrist back. An open menu stands in front of everything, also when you stand inside the graph. A press in its first quarter of a second does not count, as it may have opened under your finger.
  - **The other hand** (the left one, or the right one when your main hand is the left) changes the picture. At the top are four tabs: **Powers**, **Data science**, **Threat hunter** and **Security engineer**. The outer row has what belongs to the open tab, first the seven **powers**, and the inner row has the six layouts and **Undo**: **Sphere** (**Around you** in the data schema), **Layers**, **Web**, **Star**, **Tree** and **Families**. The layouts stay where they are in every tab. The menu stays open after a layout, so you can try the next. Star and Tree begin at the selected node. While a power runs, the same turn of the wrist shows a large **Exit** and the keys of that power.
  - **The hand that points** works with what you selected. It names the node and offers **Expand**, **Details**, **Bring here**, **Hide** and **Keep**; a category in the data schema has **Open links**, **Details**, **Bring here**, **Pull out** and **Clear**; with nothing selected there are **Source**, **Settings**, **Data schema**, **Redo** and **Help**. Below are your three pockets, **Path**, and four keys you choose in Settings. It asks for a longer look than the other wrist, and it stays shut while that hand presses or drags, for a moment after, and while a power runs.
  - On the back of each hand a small round display shows how many nodes are there, or what is selected. Settings has the gloves, plain panels in their place, or nothing. The six layouts are also under **Layout** in the lower bar, with where Star and Tree begin, the direction of Tree, and the preferences.
- **Flick to fetch.** Drag a node that is far away and flick the controller up, or give a short pull with a bare hand: it flies to your hand with a card. Let go and it flies home; nothing changes. In the data schema select a category first.
- **Pockets.** Let a fetched node go over your other wrist to keep it, or choose **Keep in a pocket** in its menu. It then stands on the wrist of the hand that points. Press it to go to it or to put it back on the canvas, or pull it out. **Path** looks for the route between two. **Take out of the pocket**, in the menu of the node, empties it. Pockets last as long as the browser tab.
- **Powers**, on your other wrist and behind **Powers** in the bar below the graph, are other ways to look at the graph on your canvas: seven powers, and 22 [skills](#skills-by-discipline). One runs at a time, and the graph itself does not change unless you choose to keep a result. The seven powers work on the graph and in the data schema, where **Powers** is in the lower bar. The skills work on the graph.
  - **A power lies on top of your graph like a lens**, and the graph works as always below it. Press a node or a link to read its properties, open its menu (A, or a pinch that you hold), expand it, or drag it when the power has not moved the nodes. What you press may also be the next step of the power. When the graph changes, the power goes on with what is there now. Only the city has its own things to press.
  - **To get out**, press B or Y, at any moment and whatever your hands hold, or press **Exit**. Turn the wrist of your other hand to you: its menu shows a large Exit while a power runs. With the wrist display off in Settings, Exit hangs above the middle of your view instead.
  - **Snow globe**: the whole graph as a ball. Put an open hand under it, palm up, and it sits there; flick that hand or stroke the ball with the other one, and it spins. Hold it between two hands, palms facing each other or both pinching (both grips with controllers), and it is as large as the hands are apart: bring them together for a marble, open your arms and it fills the view. **Inside** on the wrist puts you in the middle of it.
  - **Shockwave**: hit a node, and a wave shows what it touches, one link at a time.
  - **Time dial**: turn a ring to see the graph as it was before.
  - **Light blade**: cut links, and see which nodes lose their way in. The blade lies on the line you point along. **Light blade** in **Settings** makes it stand up out of your hand like a sword.
  - **Web shooter**: shoot two nodes, and pull the route between them to you, with the name of every link. When your canvas does not show how they are connected, it looks among what you hid or filtered out, and then in your data (Neo4j, or Wiz), and brings what is missing into the picture. A dashed ring marks a node that is not on your canvas. It goes when you end the power, and **Keep as path** keeps it.
  - **Black hole**: close your fist on a node, and all of its kind come to you.
  - **Director's frame**: look at another layer of the graph through a frame between your hands, for example what is open to the internet.
- <a id="skills-by-discipline"></a>**Skills by discipline** are 22 more ways to look, in three tabs beside **Powers**. Each shows something by itself when it starts, says in the bar what it found, and tells you what to do with your hands.
  - **To change the tab**, press it, or push the stick of the hand that wears the menu to the left or right. With bare hands you can also touch a fingertip of that hand with the other one: index, middle, ring and little finger wear the colors of the four tabs.
  - **4 more**, the last place of Data science, shows its other four skills in the same row. **Back** returns to the first six.
  - **To see all 29 at once**, press **Powers** in the bar below the graph. A **pin** there says which six skills of Data science come first on the wrist. The page remembers the tab and the pins.
  - **By name**: press **Commands** in the same bar and type the name of a skill, or of a discipline.
  - **What they know** is what is on your canvas and nothing else. A count means "on your canvas". Whether something is open to the internet, holds data, or looks like trash comes from the type and the properties of a node, and is a hint, not a proof.
  - **Made-up samples.** Ghost walk, Shrink wrap and Blueprint need activity times, last-used times, or the tags of a deployment tool. When your canvas has them, they use them. When it has none, they show how they work on a sample, and say **Made-up sample** as long as they run. So does Garbage file, when nothing on your canvas looks forgotten.

  | Data science | What it does | With your hands |
  | --- | --- | --- |
  | **Rule finder** | finds the rule that a few nodes share, and lets all nodes fly through its gates | press two or more nodes that belong together |
  | **Fault lines** | cracks the graph into its groups; the links that hold them together glow | squeeze both hands and pull apart, or push together |
  | **Gravity well** | a node bends the space, and what matters to it sinks deep | hold a node and pull it down |
  | **River** | water runs from one node to another; the narrowest place glows red | drag from one node to the other |
  | **Data rain** | nodes rain into columns by links, age or type; the far out ones get a frame | press a column; hold and throw down for the next property |
  | **Ghost links** | dotted links where one may be missing, and real links that look odd | hold and twist your wrist for more or fewer |
  | **Motif stamp** | finds every place with the same small shape, and says how often chance would make it | draw a shape over linked nodes |
  | **Parallel worlds** | a copy of the graph to cut links in; random walks show what it changes | cut a link in the copy, then press empty space |
  | **Shape shift** | slides from the layout by links to one by likeness; what is like nothing else gets a ring | hold and lift or lower |
  | **Onion** | layers round the core of nodes that hold each other | squeeze and pull a layer off |

  | Threat hunter | What it does | With your hands |
  | --- | --- | --- |
  | **Follow the scent** | trails to every node with the same trace: an address, an image, a key | press the end of a trail to follow it |
  | **Night vision** | only what is watched glows; the largest dark areas have an outline | press a node to read who watches it |
  | **Attack tower** | four floors, from getting in to doing damage, and the easiest climb | squeeze and raise your hand |
  | **Garbage file** | a heap of what looks forgotten; what still reaches keys or data glows green | sweep through it, and pull a file out |
  | **Evidence board** | cards and strings for a case: proven, open, or ruled out. It is still there the next time | press a card to judge it, a node to pin it |
  | **Ghost walk** | a figure of light repeats the steps of an identity | hold and turn your wrist to wind the time |

  | Security engineer | What it does | With your hands |
  | --- | --- | --- |
  | **Dominoes** | one row for each fix, one tile for each finding or open risk it closes | push the first tile |
  | **Blast doors** | a wall between two groups, and the links that would break | slam down for another wall; press a red X to cut a door |
  | **Tripwires** | sparks run along the ways to your data; a wire is a place to log | stretch a wire with both hands |
  | **Asset city** | every asset is a building. Tall ones have many links, a red light is an open finding, and inside are nine rooms: who may enter, what it holds, its doors to others, and more | press a building to go in |
  | **Shrink wrap** | a skin round what an identity may touch shrinks to what it used | make a fist, or squeeze the grip |
  | **Blueprint** | the plan lies over what is there; what nobody planned rises off it | hold and move the plan |

- **Powers in the data schema** work for Cartography and Wiz, in all six layouts. The schema itself never changes: when a power ends, the wall, its place, the layout, your selection and the types you pulled out are as before. While one runs, your selection waits, a press shows what a type holds, Undo does not reach the schema, and any command that changes the wall ends the power first.
  - **Snow globe**: the whole schema shrinks to a ball between your hands, with every type and link on it. It sits on an open hand, spins and changes its size as on the graph. **Round you** on the wrist lets it stand around you again.
  - **Shockwave**: hit a type and see what it links to, step by step, in either direction, with the number of types for each step.
  - **Growth ring** stands in for the time dial, as a schema has no history. Turn the ring and the schema grows from one type, link by link. Press another type to start there. **By your data** starts with the types you have most nodes of. Wiz gives no numbers, so that key is off there. Types that have not come yet are outlines, and the bar counts them.
  - **Light blade**: cut links, or whole types with **Cut types**, and see which types lose their way to the marked one. **Mend** joins them again.
  - **Web shooter**: shoot two types and see the route between them. Pull it to you to read it.
  - **Black hole**: all types of one module come to your hand. **By family** calls what does the same work, from all modules.
  - **Director's frame**: through it you see what your data holds, the module, the family, or the number of links. Wiz has no numbers, so it starts with the module.
- **The camera** in the bar takes a screenshot after a count of three: the graph alone, or with the panels and your hands. With `tools/quest.py`, **Save** writes it to `Pictures/Linkurio-Less` on your computer. Without it, the picture waits under **Ready to download** on the page until you close it.
- **Path** shows the route between two nodes. If the canvas has none, it asks the database, up to six relationships.
- With groups closed, Select counts what is drawn. Open the groups to select their members.
- Export writes the members of closed groups and of grouped relationships. Only what you hid stays out.
- New also ends grouping by a rule and grouped relationships.
- An icon marked automatic is a guess from the category name. The 2D page shows a letter there.
- Downloads and links wait on the page until you take the headset off.
- Saved queries can run there but not change. Through `tools/quest.py` only the built-in ones are listed, not your own.

### VR tests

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

## Built-in queries

**Queries** lists the built-in searches of the connected source: `data/cartography-queries.json` for a Cartography graph and `data/wiz-queries.json` for Wiz. Every one of them returns something on the sample data that `python3 run_local.py` loads.

A built-in query comes with its schema expectations and its data. To add one:

1. **The query.** An entry with an `id`, a `name` and `tags` in `data/<source>-queries.json`.
2. **What it expects.** `expects` in the same entry: `types` lists each type or label with the properties that the query filters on, and `links` lists the relationships it follows, as `[from, relationship, to]`. All of them must be in the shipped schema of the source (`data/schemas/<source>.json`).
3. **Its data.** `data/query-samples/<source>/<id>.json`: made-up `nodes` and `links` that make the query return something, at least one node that it must leave out, and in `returns` how many nodes and links it draws from them. Use invented names, account ids such as `9001`, and addresses from `203.0.113.0/24`.

`python3 tests/test_query_samples.py` fails when one of the three is missing, when a name is not in the schema, when the query uses a name that `expects` leaves out, or when the query does not draw exactly what `returns` says. It runs the Cypher queries in a Neo4j container of its own.

To add the sample data to a local database without wiping it: `.venv/bin/python seed_cartography.py --samples`.

## GraphQL source

The page shows one source at a time. Search, expand, filters, layout, the data schema, and Queries follow that source. Neo4j opens the Cypher library. A Wiz source opens the two graph searches in `data/wiz-queries.json` (internet-exposed EC2 instances, and security groups open to `0.0.0.0/0`). Cypher stays on Neo4j. A generic endpoint has no saved queries. GraphQL results stay in the GraphQL view. Wiz is the first adapter. Search builds `graphSearch` from the tenant schema and sends the query object as a `$query` variable. Every query object carries `type` at every level. When you choose no entity type, the type is `ANY`. On a Wiz tenant, `where` is the opaque scalar `GraphPropertyPredicate`. The explorer sends it as JSON. Wiz does not check its keys, so a misspelt property returns no result. A name search with no entity type uses `cloudResourcesV2(filterBy: {search})`, because `ANY` with a name filter takes more than 100 s. A source scoped to one project uses that search only when its filter takes `projectId`. Otherwise it asks for an entity type. With no entity type, a property filter is an `EQUALS` on `ANY`, which the tenant answers in about a second. A name and a property together need an entity type. An entity loads by `_vertexID`, because `id` matches nothing. Expand anchors the outer entity by `_vertexID` and reads the neighbors from `with`. The relationship type is `ANY` unless you choose one. A saved query that filters on a property key with a dot, such as `accessibleFrom.internet`, passes `where` as a `$where: GraphPropertyPredicate` variable. GraphQL cannot parse that key inline. A saved query draws its edges from its own query tree. `graphSearch` returns paths that list the levels with `select: true`, so the explorer links each entity to its nearest selected ancestor in the tree. A `related (via unselected)` edge is dashed, and it means the two entities link through a level that the query did not select. When the explorer cannot read the tree, or a path does not fit it, that path draws no edges and the page says the edges are not known. `quick` goes with the request when the tenant publishes it. When introspection lists no `graphSearch` arguments (the `gx-graphql` fixture), the explorer keeps the older `$query: GraphEntityQueryInput!` documents. A request that gets no answer within 30 s fails at once with HTTP 504 and is not retried. A Wiz tenant reads its search shape from a few `__type` queries (about 0.4 MB and 1-2 s). Full introspection is 11 MB, takes about 20 s, and is rate limited. Search, expand, the node total, and `/api/schema` use that shape, so the Wiz `/api/schema` has no categories. The data-schema window asks `/api/schema?full=1` for full introspection, with a longer timeout (`GRAPHQL_SCHEMA_TIMEOUT`, 90 s, at most 600 s). A probe that times out or gets HTTP 401 or 5xx does not fall back to full introspection, and the failure is kept for 30 s so each call does not send it again. The neighbor summary for several nodes sends one `graphSearch` per node at the same time, up to `GRAPHQL_MAX_INFLIGHT`, and merges the answers in node order. The node total on a Wiz source is one `graphSearch` `totalCount`. Relationship totals stay unknown. A generic endpoint exposes the data schema from introspection and has no instance search until an adapter exists. `python3 run_local.py` starts the local `gx-graphql` fixture when `GRAPHQL_ENDPOINT` is unset, and `python3 tests/test_graphql.py` checks that fixture when Docker is running. The same run drives search, saved queries, expand, filters, and Diagnostics in a headed browser against a mock that models the live Wiz contract.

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

The client sends queries only. A mutation is refused before the request is built. HTTP 401 with a client id and secret requests a new access token once and retries. The page says "token expired" only when the API says the token is expired. Other refusals keep the HTTP status. HTTP 429 backs off, and `GRAPHQL_MAX_INFLIGHT` caps concurrent requests (default 4). On a generic endpoint the data schema is the introspection schema: object types, fields, and relationships, with scalar fields as properties. On Wiz, `GET /api/schema` is the search shape and `GET /api/schema?full=1` is full introspection. Search and expand load one page at a time. Diagnostics (`diagnostics.py`) keeps the GraphQL document and its variables, and removes passwords, client secrets, and bearer tokens. The client id stays in the connection form.

## Schemas

A connected database shows only the types it holds. `data/schemas/` has the whole schema of a supported source, so the data schema can show the rest too. In 2D choose a product above the map in **Understand your data schema**. In VR the data schema starts with all of it, and **Show** chooses a product. Each product says how many of its categories your data holds, and the others are grey. Wiz has no counts, so none of its categories is grey.

| File | From |
|---|---|
| `data/schemas/cartography.json` | the data schema in the code of [Cartography](https://github.com/cartography-cncf/cartography) 0.145.0: 1,087 types and 2,879 relationships. Cartography is Apache-2.0, and so is this file: see `data/schemas/cartography.LICENSE` |
| `data/schemas/wiz.json` | the 272 entity types of the Wiz Security Graph, with 1,650 relationships and 1,255 property names. They come from the Wiz API, from Wiz's own built-in rules and queries, and from a tenant. It has names only: no entity, value, id, host or tag. 70 types have no relationship, because neither source has one, and a relationship that neither of them uses is not in the file: Wiz does not publish a list to compare it with |

Any Neo4j works. One that is not a Cartography graph shows the schema of its own data, as before, without the list of products.

A new version of Cartography, from a clean checkout and with the Python that has its packages:

```bash
git -C ../cartography checkout 0.145.0
../cartography/.venv/bin/python -P tools/export_schema.py cartography ../cartography
```

Wiz, on a machine that has the connection (see [GraphQL source](#graphql-source)):

```bash
.venv/bin/python tools/export_schema.py wiz
```

It asks the tenant for its entity types. A tenant does not publish which types link to each other, so the export also reads up to three entities of each type and what they link to. It writes the names of types and properties, and no entity, value, id, host or tag. This can take many minutes. If the access ends on the way, the result goes to `.cache/` and an older `wiz.json` stays as it was. Read the file and run `tests/test_privacy.py` before you commit it. It writes every relationship as `related`, and the file here has their real names and directions, so give `--out` another path to keep it.

## Workspace

The landing card and the status bar each have a source select. One source is on screen at a time. The status bar also shows the canvas budget, "Laying out…" while a layout runs, and the schema-cache chip. Clicking the chip calls `POST /api/cache/refresh`.

The legend under the canvas lists the style families that have a node on screen. `data/cartography_styles.json` defines those families (compute, storage, network, identity, github, okta, gcp, findings). Uppercase category names in that file are Wiz entity types. Each reuses the icon and color of the closest Cartography type.

Focus dims every node that was not in the last result and draws the result edges in coral (`#e07a5f`). The button is on the top toolbar and the switch is in Queries. A Cypher run fills that set and turns focus on. A Wiz graph-search run does not. TODO: decide whether a Wiz result should turn focus on. The switch is visible for Wiz today, and turning it on with an empty set says to run a query.

Ctrl+K opens the command palette. It lists commands (search, fit, expand, pin, help, queries, Cypher, data schema, refresh data schema, focus, theme, View in VR) and the saved query names. Two or more characters also search nodes and group them by category. `/` focuses search, `F` fits, `E` expands the selection, `P` pins or unpins, `?` opens help.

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

The data schema is slow to build. It reads up to 200,000 nodes of each label and 200,000 relationships of each type, to find every category and every link between two; when a database has more of one, the VR page says which. The properties of a category come from 30 of its nodes. A 15M-node Neo4j takes a minute or more, and a full Wiz introspection takes about 20 s and is rate limited. The explorer saves each data schema in `.cache/`, one JSON file per connection, so a restart on a known connection starts at once. The folder is gitignored, each file is mode 0600, and `GX_CACHE_DIR` moves it.

- **Key.** A Neo4j entry belongs to one URI, database, user, and server version. A GraphQL entry belongs to one endpoint, adapter, project, and credential. The credential is a hash of the client id (or of the token when there is no client secret). No password, token, or secret is saved. A payload with a string value that looks like one is served and not saved, and the cache line says why. Property names such as `password` or `token` are not values, so they do not stop the save.
- **What is saved.** The Neo4j data schema, the Wiz search shape, and the full Wiz introspection. Search results, expand pages, and node lookups are not saved.
- **Freshness.** A saved copy is served at once. When it is older than `GX_CACHE_MAX_AGE` (24 h), the server rebuilds it in the background and swaps it in. A failed rebuild keeps the old copy and logs the error in Diagnostics. A Neo4j count store that names a new label or relationship type starts a rebuild too.
- **Wiz rate limit.** Each HTTP 429 sets a cool-down from its `Retry-After`, the last one too. A background rebuild waits it out. The shape and the full introspection rebuild at least `GX_CACHE_GAP` seconds apart (20). The spacing belongs to the endpoint, so a Data connection save keeps it.
- **Recovery.** A corrupt file, an unreadable file, or a file from an older cache version is ignored and rebuilt. A read-only or full disk turns the disk cache off with one log line, and the data schema stays in memory.

The landing card and the data-schema window name the entry and its age, for example "Neo4j data schema cached 3 h ago (built in 80 s)". On Wiz, the landing card shows the search shape and the data-schema window shows the full schema. Each has its own Refresh button. The age moves forward while the page is open. Refresh rebuilds in the background, and a toast says when it is done. Diagnostics has Clear cache. `GET /api/cache` lists the saved copies, `POST /api/cache/refresh` with `{"what": "schema"}`, `{"what": "model"}`, `{"what": "all"}`, or a slot name rebuilds now, and `POST /api/cache/clear` drops the files for the active source.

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
| GET | `/api/schema` | labels, relationship types, counts, and how old the saved copy is. `?refresh=1` rebuilds it. `?full=1` asks a GraphQL source for full introspection. Wiz without `full=1` is the search shape. `?known=1` gives the whole schema of a supported source, with the counts of the database on top |
| GET | `/api/cache` | saved data schemas for the active source: built at, age, build time, size, rebuild running |
| POST | `/api/cache/refresh` | `{"what":"schema"}`, `{"what":"model"}`, `{"what":"all"}`, or a slot name. `schema` is what `GET /api/schema` reads. `model` is what the data-schema window reads. Returns at once |
| POST | `/api/cache/clear` | drops the saved data schemas for the active source |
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
| `schema_cache.py` | the saved data schemas in `.cache/` |
| `static/app.js` | UI |
| `static/render.js` | Canvas2D renderer |
| `static/vr-guide.html` | the guide to 3D and VR: the demo, what you need, set-up, controls, and fixes |
| `static/media/`, `docs/vr-demo.webp` | the demo video with its pictures, and the moving preview in this file. GitHub plays no video from the repository, so this file links to an uploaded copy |
| `static/vr-next.html`, `static/vr/main.js` | the 3D and VR page: state, frame loop, and `run()`, the one place where a command is carried out |
| `static/vr/input.js`, `hands.js`, `flat.js`, `emulate.js` | one table of gestures; controllers and hands; mouse and keyboard; the emulated headset |
| `static/vr/doc.js`, `ops.js`, `store.js`, `select.js`, `path.js` | the graph document, edits with undo, what is kept in the browser and exported, selections, routes |
| `static/vr/powers.js`, `exit.js`, `powers/`, `panels/powers.js` | the powers and the skills, one file each, their disciplines, and the way out of them. A file whose name begins with `_` is shared by several |
| `static/vr/view.js`, `sim.js`, `space.js`, `tools.js`, `fan.js`, `style.js` | drawing, layouts and physics, fitting the graph between the panels, lasso and strands, colors and icons |
| `static/vr/schema.js`, `_map.js`, `signs.js`, `panels/datamodel.js` | the data schema room: the wall, its districts and their names, the shelves of Layers, its panels |
| `static/vr/wheel.js`, `shortcuts.js`, `panels/settings.js` | the quick wheel, the shortcuts it can hold, and the settings board |
| `static/vr/carry.js`, `wrist.js`, `panels/wrist.js`, `pair.js`, `gloveplan.js`, `glove.js` | the two wrists: when a menu opens, what a press does, where things stand on it, and the gloves that are drawn. The panels are what rays and fingers meet, and they show themselves when the gloves are off or cannot be drawn |
| `static/vr/ui.js`, `menus.js`, `panels.js`, `panels/`, `text.js` | the curved panels, the menus, one file for each panel, text and keyboard |
| `static/vr/help.js`, `feedback.js` | labels, the eight steps, the Help panel; sound and haptics |
| `static/vr.html`, `vr.js`, `vr-layout.js`, `vr-panel.js` | the first version of the VR page |
| `tools/quest.py` | opens the VR page on a connected Meta Quest, or with `--emulate` in Chrome |
| `run_local.py` | venv, Docker Neo4j, GraphQL fixture, sample load, server |
| `docker-compose.yml` | the same two containers, without seeding or starting the explorer |
| `tools/graphql_fixture.py` | the Wiz-shaped API under that estate: sign-in, paging, and four entities for the mocked tests |
| `tools/wiz_sample.py` | the made-up Wiz estate, served by container `gx-graphql`, and by `tools/quest.py` when there is no Wiz connection |
| `data/cartography_styles.json` | families, category color, icon, caption, and Wiz entity types |
| `data/schemas/` | the schemas of the supported sources, see [Schemas](#schemas) |
| `known_schema.py` | joins such a schema with the model of the connected database |
| `tools/export_schema.py` | writes the files in `data/schemas/` |
| `data/cartography-queries.json` | Neo4j Cypher library |
| `data/wiz-queries.json` | Wiz graph-search library |
| `data/query-samples/`, `query_samples.py` | the sample data of each built-in query, and what loads it, see [Built-in queries](#built-in-queries) |
| `docs/screenshots/` | Curated UI captures. The suite writes gitignored `tests/screenshots/` |
| `docs/compare/` | Linkurious comparison sheets |
| `tests/test_budget.py` | working-set math and a tiny read-only server check |
| `tests/test_graphql.py` | mocked GraphQL API, paging, the source switch, a headed tenant page, and the Docker fixture |
| `tests/test_neo4j_env.py` | credential loading |
| `tests/test_queries.py` | the saved-query store: source keys, validation, built-ins, file safety, import and export |
| `tests/test_query_samples.py` | the standard for built-in queries: expectations, sample data, and each query run on its sample |
| `tests/test_disk_cache.py` | the schema cache: restart reuse, refresh, key isolation, no host or secret on disk, the cache API, and a headed page |
| `tests/test_known_schema.py` | the files in `data/schemas/`, how they join a database, and the Wiz export |
| `tests/test_privacy.py` | the privacy scan of every tracked file. It must pass before a push |
| `tests/run_ui_tests.py` | Playwright UI suite. Set `CHROME` to override the browser |
