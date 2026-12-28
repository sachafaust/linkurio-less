# Agent notes

Read this before changing the repo. The README is the map of the product. This file is how to work in it without breaking the user's machine or `main`.

## Git

`main` rejects a direct push. Changes land through a pull request: one review, and `CODEOWNERS` is `* @sachafaust`. A branch created from `origin/main` tracks `main`, so a plain `git push` aims at `main`. Push with `git push -u origin HEAD:<branch>`. Do not force-push. Do not merge unless asked. When asked, `gh pr merge` reports the PR blocked; merge with `gh api -X PUT repos/sachafaust/linkurio-less/pulls/N/merge -f merge_method=merge`.

Commit as Tinker Lab `<10822166+sachafaust@users.noreply.github.com>` by setting `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, and `GIT_COMMITTER_EMAIL` for that command. Do not change git config.

If the working tree is on another branch with uncommitted work, use a second worktree. Do not pop a stash onto a different branch. Do not merge the GraphQL branch until asked.

## Run

Use this checkout's `.venv/bin/python` when it exists. Otherwise run `python3 run_local.py` once to create `.venv`. The Homebrew interpreter does not have the Neo4j driver.

`data/cartography_styles.json` is read once at process start. Static files are read on each request. A style change needs a restart. A JS or CSS change does not.

The README default port is 8744. If it is taken, pick another port. Do not kill a server you did not start.

## Data and secrets

`.env`, `gx.local.json`, `gx.queries.json`, `.cache/`, `tests/screenshots/`, and `tests/results.json` stay uncommitted. A worktree has no `.env`. Point `GX_ENV` at one. Do not print the Neo4j password, a Wiz client secret, or a token. The schema cache stores a hash of its key, never the Neo4j host or the Wiz endpoint.

`tests/test_privacy.py` must pass before a push. It scans the tracked files for hosts, tenant names, personal paths, and keys.

Do not run `run_local.py --reset`. It deletes the Neo4j volume. On Docker, `--test` reloads the fixture snapshot and wipes the database first. When `.env` points at your own Neo4j, `--test` refuses unless `--load-data`, and that flag wipes a local database. Prefer `tests/run_ui_tests.py` with the venv and `GX_ENV`. It starts its own server on a free port and does not wipe Neo4j.

The UI suite targets the fixture snapshot (`data/cartography-fixtures.json.gz`): search `AWSID`, and use account `000000000000` where a hub is required. `acme-prod` exists only in the synthetic generator (`--synthetic` / `--both`). `docs/screenshots/` is the curated set. The suite writes `tests/screenshots/`.

## Built-in queries

A query in `data/cartography-queries.json` or `data/wiz-queries.json` never comes alone. In the same change add its `expects` (types with the properties it filters on, and links, all in `data/schemas/`) and its data in `data/query-samples/<source>/<id>.json`, made up, with something to return and something to leave out. The README section "Built-in queries" has the steps. `tests/test_query_samples.py` must pass; run it with Docker up, or the Cypher queries are skipped. Changing a query means checking all three again. New sample data changes the node and relationship counts in the README, `run_local.py`, and `tests/run_vr_desk_tests.py`.

## Data model

`schema_cache.py` saves the data model for each connection in `.cache/`, one file per connection, named by a hash. A Neo4j key holds the URI without userinfo, the database, the user, and the server version. A Wiz key holds the endpoint, adapter, project, and a hash of the client id or token. Refresh it from the main menu, the command palette, the landing card, or the data model window. All of them call `/api/cache/refresh`. The explorer no longer writes `gx.schema.json`. An old copy stays gitignored.
