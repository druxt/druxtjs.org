# Agent instructions

The [druxtjs.org](https://druxtjs.org) documentation site, with a Drupal 11
backend and a Nuxt frontend. It follows the Druxt repository standard for a
Nuxt application.

## Rules

- **This repository is public.** A tracked file never names anything that
  resolves only on a private network: no internal URLs, hostnames, repository
  names or issue links, in any file, comments, patch descriptions and lock
  files included. `npm run lint:private` enforces the half of this written as
  URLs and runs in the pipeline. It cannot catch an internal name written as prose,
  so that part is on you.
- **Conventional Commits**, and the same for merge request and pull request
  titles. Squash merges make the title the commit subject. A prose title then
  breaks the next push to the target branch.
- **No AI tool is credited.** Commits, merge request descriptions and tracked
  files leave out co-author trailers for an assistant, generated-with footers
  and session links. The commit-msg hook rejects it locally, and
  `npm run lint:attribution` and the pipeline check the rest.
- **Prose is linted with Vale.** The ai-tells style covers the markdown a
  change touches, its commit messages and the merge request description. Run
  `npm run lint:prose:install` once, then `npm run lint:prose`.
- **Export configuration with the change that needed it.** Run
  `vendor/bin/drush config:export` in `drupal/` and commit
  `drupal/config/sync/`.
- **The content is stored in the database.** Markdown is never imported. A
  non-production environment takes a sanitised copy of production's database
  on every rollout and applies the branch's updates to it, so it holds real
  content on new code. An environment with no database to copy starts empty.
  `DOCS_SKIP_SYNC=1` keeps the database an environment already has.
- **A maintainer keeps their login through the sanitise.** An address at
  `DOCS_MAINTAINER_DOMAIN` survives, and `DOCS_MAINTAINER_NAME` gets the
  password in `DOCS_MAINTAINER_PASSWORD` back, both set as Lagoon variables.
  A password set on a non-production environment this way is not one to
  reuse anywhere else. [docs/hosting.md](docs/hosting.md) covers it.
- **The pin is the API reference's version, not the site's content.** docgen
  reads the pinned `druxt.js` to generate the `api/`, `components/` and module
  pages, which have no Drupal representation. The authored pages come from the
  database, and the sitemap and the `llms` files describe both.
  The footer badge names `druxt` at that pin, never the installed package.
- **`github-slugger` stays at 1.5.0.** `druxt_docs` computes the table of
  contents with a PHP port of that version. Renovate is configured not to offer it.
- **Patches are public upstream diffs.** `drupal/composer.json` points each one
  at a drupal.org merge request or GitHub pull request `.diff` URL, and installs
  the patched package from source (`preferred-install`), so a diff that touches
  files the dist archive leaves out still applies. `drupal/canvas` is the
  exception. Its repository has no built editor, so it installs from the
  archive. Its patches touch only files the archive has. Commit
  `drupal/patches.lock.json` with it. composer-patches prints every patch
  description during `composer install`, so a description is public text too.
  A core patch is the exception: it is vendored into `drupal/patches/` with
  the merge request and commit in its name, because the upstream branch moves
  and a core change needs review before it changes under the site.
  `docs/frontend-cache.md` records what each one is for, and
  `lagoon/cli.dockerfile` copies `drupal/patches` in before `composer install`.
- **Adding or changing a patch needs `composer patches-relock` and
  `composer patches-repatch`.** `composer install` applies nothing to a
  package it already has. Grep the patched file for something the patch adds
  before committing.
- **The coverage floor goes up, never down.** `npm run test:coverage` fails
  below 88% of lines, 87% of branches and 87% of functions in `scripts/`. It
  needs Node 22.8 or later, so CI runs it. `npm test` is the same suite
  without coverage, on Node 20.19 or 22.7 and later: the tests import the ES
  modules in `nuxt/utils/`, which older Node cannot load.
- **The frontend's audit is report-only, and the root's blocks.** `npm run
lint:audit:nuxt` audits `nuxt/` with Yarn 4 in a scratch copy, because Yarn
  3.8.7's audit endpoint now answers 400. Nuxt 2's frozen tree cannot pass it.
- **PHP 8.3 is the floor.** The Composer lock is resolved against
  `config.platform.php` 8.3.0, and CI runs on 8.3.

## Druxt docs

Read the Druxt docs rather than relying on memory. The MCP server at
`https://druxtjs.org/mcp` is configured here for Claude Code, VS Code, Cursor
and OpenCode. Where a tool has no MCP support, use
`https://druxtjs.org/llms.txt`.

## How Drupal serves the site

Drupal renders only administration. Gin, from contrib, is both the default
theme and the admin theme, with Gin Login for the sign-in page and core
Navigation for the sidebar. `druxtjsorg` adds a small stylesheet for phones
(`css/admin.css`). Druxt renders the public site.

The `druxtjs` theme has only the frontend's regions and its 10 blocks, and
Drupal renders it only in the block region demo. The frontend reads the
theme's regions and settings from
`/jsonapi/decoupled/settings?consumerId=druxtjs_org`. decoupled_settings is
patched to expose the regions and to let a consumer select its theme, and
`drush druxtjsorg:oauth-client` creates the `druxtjs_org` consumer with the
`druxtjs` theme when a site has none.

## Draft authoring

`content_moderation` runs an editorial workflow on `doc_page`, so a page can
have a draft while its published revision is still the live one. A signed-in editor
(the `editor` or `contributor` role, over `druxt-auth` PKCE against the
`druxtjs_org` consumer) sees the draft on the page's own URL. JSON:API writes
are enabled (`jsonapi.settings` `read_only: false`), so a signed-in client can
write a page and its paragraphs as a draft on live or into a workspace. The
site is a JSON:API client and has no writer of its own. Content goes
through a Druxt client. Workspaces stage a set of changes off live, chosen per
request with the `X-Druxt-Workspace` header, which `druxtjsorg` honours only
for a signed-in account that may view that workspace: the `editor` role has
`view any workspace`, `contributor` does not, and a write that specifies a workspace
the account cannot see is refused rather than sent to live.
[docs/backend.md](docs/backend.md#staging-in-a-workspace) covers both.

## Layout

| Path                                    | Purpose                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `nuxt/`                                 | The Nuxt 2 frontend on Yarn 3.8.7, copied from the docs app in druxt.js |
| `drupal/`                               | The Drupal codebase and configuration                                   |
| `drupal/.devtools/`                     | Provisioning scripts on PHP and SQLite, with no Docker                  |
| `drupal/config/sync/`                   | Exported site configuration                                             |
| `drupal/web/modules/custom/druxt_docs/` | The table of contents, previews and hooks for the content model         |
| `drupal/web/themes/custom/druxtjs/`     | The frontend's regions and blocks                                       |
| `docs-source.json`                      | The druxt.js commit docgen generates the API reference from             |
| `examples-source.json`                  | The address of the examples registry the Examples list reads            |
| `scripts/`                              | The docs and examples fetches, docs generation, JS tables, host lint    |
| `tests/`                                | Node tests, and bash guardrail tests for `.devtools` and the scripts    |
| `docs/`                                 | Notes on the backend: previews, configuration and page history          |
| `.devcontainer/`                        | The dev container, for VS Code, Codespaces and DevPod                   |
| `.githooks/`                            | Committed hooks, enabled by `npm install`                               |
| `.gitlab/scripts/`                      | The attribution and prose checks, copied from the standard              |

## Commands

```bash
npm install                   # tooling, and enables the git hooks
npm run setup                 # assemble, provision, fetch the pinned druxt.js, start Drupal
npm run dev                   # Nuxt dev server against that Drupal
npm run login                 # one-time login link
npm run docs:generate         # Modules, API and Components pages, built in .docs-source
npm run examples:fetch        # the examples registry, written into nuxt/content
npm run lint                  # every linter except prose
npm run lint:prose            # Vale, after `npm run lint:prose:install`
npm test                      # node tests
bash tests/start-guardrails.sh  # also post-rollout- and replacing-guardrails.sh
cd drupal && .devtools/assemble && vendor/bin/phpunit
```

`drupal/.devtools/README.md` covers provisioning and serving.

## The frontend

`nuxt/` is copied from the docs app in druxt.js, and runs on Yarn 3.8.7 and
Node 16.20.1. `nuxt.config.js` reads only `DRUXT_BASE_URL`, so `npm run dev`
fills it from the `BASE_URL` that `.devtools/start` writes to `.env`.
`nuxt/content` is a gitignored link to the pinned documentation checkout in
`.docs-source`, and `npm run setup` creates it.

Its own lint setup comes with the frontend rework, so do not add Nuxt tooling
here ahead of it.
Until then ESLint, Prettier, markdownlint, cspell and Vale skip `nuxt/`. The
attribution and private-host checks still read every tracked file, `nuxt/`
included, because the repository is public.

## Toolchain

`.mise.toml` and `.nvmrc` pin Node 16.20.1, the Node Nuxt 2 builds with, and
PHP 8.4. CI tests PHP on 8.3, the floor the Composer lock is resolved
against. The root lint tooling is held at the last versions that run on Node 16,
and Renovate is configured not to offer newer ones.
