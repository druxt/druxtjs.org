# Hosting on Lagoon

How druxtjs.org runs on [Lagoon](https://docs.lagoon.sh). The
[README](../README.md) covers running it on your own machine.

## Status

Lagoon builds `develop`, every `feature/`, `fix/`, `release/` and
`staging/` branch into a development environment, and `main` into
production. The checklist at the end is what the first production
deployment needs.

## Services

One environment runs the whole site. `docker-compose.yml` names the
services, and `.lagoon.yml` adds the post-rollout task.

| Service     | Built from                             | What it does                                                                 |
| ----------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| `nuxt`      | `lagoon/nuxt.dockerfile`, Node 24      | Serves the site, and proxies Drupal's API and files                          |
| `storybook` | `lagoon/storybook.dockerfile`, Node 24 | Storybook for the site's components and Druxt's, started once Drupal answers |
| `nginx`     | `lagoon/nginx.dockerfile`              | Serves Drupal, including its admin pages                                     |
| `php`       | `lagoon/php.dockerfile`, PHP 8.3       | Runs Drupal for `nginx`, in the same pod                                     |
| `cli`       | `lagoon/cli.dockerfile`                | Runs the post-rollout task, and `drush` over SSH                             |
| `mariadb`   | `uselagoon/mariadb-10.11-drupal` image | Drupal's database, with no route                                             |

Storybook writes its Druxt stories from Drupal when its container starts,
and the task that runs after the rollout imports the configuration later. That
means a change to something those stories read, such as a menu's description,
shows on the rollout after the one that imports it.

`nuxt`, `nginx` and `storybook` each get a route, named after the service:
`https://nuxt.<environment>.<project>.<cluster domain>` for the site, and
the same with `nginx` for Drupal and `storybook` for Storybook. The site
reads its Storybook's route from `LAGOON_ROUTES` and links to it from the
footer and the playground. Production's hosts, `druxtjs.org`,
`storybook.druxtjs.org`, `cms.druxtjs.org` for Drupal and the package
subdomains, are set in `.lagoon.yml`.

## Deployment steps

1. Lagoon builds the images. The `nuxt` image clones the druxt.js commit
   pinned in `docs-source.json` and runs docgen, which writes the generated
   pages that `npm run docs:generate` writes locally.
2. The containers start. Until the app is ready, `nuxt` answers a page the
   previous build left a snapshot of with that snapshot, and every other
   request with the starting page, which says the step it is on.
3. The post-rollout task, `lagoon/post-rollout.sh`, runs in `cli`. A
   non-production environment first replaces its database with a sanitised
   copy of production's, so the updates that follow run against real
   content. Drupal answers every web request with a 503 until the task is
   done, so nothing writes into the database while it is half-imported, and
   caches, sessions, logs and tokens are copied without their rows. It copies the dump production writes nightly
   (`lagoon/dump-for-environments.sh`, under the private files directory
   nginx does not serve) and falls back to reading production's live
   database only when that file is not there. Production's public files
   come with it, since the content's images are stored there and not in the
   database; its private files (keys, the dump, the rollout's markers) stay
   each environment's own. `DOCS_SKIP_SYNC=1` keeps the
   database an environment already has. Production syncs from nothing.
   Sanitising replaces every password and every address, so two things are
   put back: an address at the maintainers' domain
   (`DOCS_MAINTAINER_DOMAIN`, `druxtjs.org` by default, and a hostname or
   nothing is kept), and the password of the account named by
   `DOCS_MAINTAINER_NAME`, read from `DOCS_MAINTAINER_PASSWORD` by Drupal
   itself rather than passed on a command line, which would put it in the
   container's process list. A password set on a non-production
   environment this way is not one to reuse anywhere else. Without them a rollout hands back an
   environment nobody can sign in to. Both are restored after the check that
   the sanitise happened, and never on production. Either
   way it then runs `drush deploy`, or installs from `drupal/config/sync`
   when there is no database at all, which leaves the site empty. It
   creates the frontend's OAuth consumer when there is none, the consumer
   the frontend registers its preview target on (see
   [Preview targets](#preview-targets)), and Simple OAuth's keys, once, on
   the files volume, and records the revision it deployed. A task that
   fails records the revision it failed on instead, with the time.
4. Once Drupal reports that revision, `nuxt` builds the app against it and
   starts serving. It then renders every page it can reach into its page
   cache. When Drupal reports that the rollout of this revision failed after
   the container started, `nuxt` stops waiting and builds against the
   database as it is. Otherwise it waits at most 15 minutes, then builds
   anyway.

The app builds when it starts, not in the image, because it reads Drupal
while it builds: druxt-schema reads the display settings, and the decoupled
settings module reads the site's settings and theme.

## The starting page

`nuxt/server/starting.html` holds the port until the app is ready. It is a
self-contained document. The logo is above the step in words, with a bar of
three segments under it.

| Phase      | What is happening                             |
| ---------- | --------------------------------------------- |
| `waiting`  | Drupal is still installing or updating        |
| `building` | The app is building against Drupal            |
| `starting` | The build is done and the server is coming up |
| `failed`   | The build failed, and the container restarts  |

The page asks `GET /__status` every 2.5 seconds, which answers
`{ phase, step, steps, since }`. Once the app takes the port that path is
gone. The next poll gets a 404, and the page reloads into the real site.
Past five minutes it adds a line saying it is taking longer than usual,
worked out on the page from `since`, so the endpoint doesn't track it.

With JavaScript off the page reloads itself every 15 seconds, and shows the
phase the server knew when it was served.

### The previous build's pages

Lagoon retires the old `nuxt` container as soon as the new one listens on
port 3000. The new one answers requests while it builds, and where it can,
it answers with the old build's pages.

A running build copies its stored pages to the `snapshots` volume, mounted
at `/app/.snapshots`. It does this once it has rendered every page, and
again every `DOCS_SNAPSHOT_INTERVAL`. The copy leaves out every script, since
the API they call isn't served until the new build is up. It keeps the
structured data and the stylesheets and images the pages load from
`/_nuxt/`, and it holds the docs list that `/mcp` reads. The volume keeps
the two newest copies.

Until the new build serves, it answers from the newest copy:

| Request                                     | Answer                                                 |
| ------------------------------------------- | ------------------------------------------------------ |
| A page the copy contains                    | The copy, with `X-Docs-Cache: SNAPSHOT` and `no-store` |
| A stylesheet or image under `/_nuxt/`       | The copy's file                                        |
| An image or icon from `nuxt/static/`        | The file, from the new image                           |
| `/mcp` and its discovery documents          | The MCP server, over the copy's docs list              |
| `llms.txt`, `llms-full.txt`, `sitemap.xml`  | Built from the copy's docs list                        |
| Anything else, `/__status` and other writes | As before: the starting page, or the phase             |

Links work as ordinary page loads, each answered from the copy. Search, the
playground and anything else that runs in the browser waits for the new
build. Without a volume, or before any build has left a copy, every request
gets the starting page, as before.

If the build fails, the server keeps answering from the copy and builds again
after `START_FAIL_GRACE`. Without a copy it exits, and Lagoon starts a new
container. The log says `the build failed, trying again` each time.

The old container keeps answering for `DOCS_STOP_DELAY` seconds after Lagoon
tells it to stop. Lagoon still sends it requests until the route has moved.

## The page cache

`nuxt/server/start.js` is the production server. `yarn start` in `nuxt/`
runs it.

| Request                                           | Answer                                                 |
| ------------------------------------------------- | ------------------------------------------------------ |
| A stored page                                     | The stored HTML, with `X-Docs-Cache: HIT`              |
| A stored page older than `DOCS_CACHE_TTL`         | The stored HTML (`STALE`), while a fresh copy renders  |
| A page it has not stored                          | Rendered live (`MISS`), then stored if it answered 200 |
| A page with `?live=1`                             | Rendered live, and never stored                        |
| A page with any other query string                | The stored copy for the path                           |
| A page path with a trailing slash                 | A 301 to the same path without it                      |
| `/jsonapi`, `/router/translate-path` and `/sites` | Proxied to Drupal                                      |

Before the server takes the port, it renders every page once, following
links from the authored pages and the generated ones. That fills the stored
pages and Druxt's server cache. The first visitor after a deployment gets
both without a request to Drupal. The starting page shows until it finishes, for at most
`DOCS_WARM_TIMEOUT`. A clear from Drupal reaches the server meanwhile, and
schedules a refresh for once it is serving.

Each save in Drupal clears Druxt's server cache through Purge. A few seconds
after a clear that succeeds, the server renders the authored pages again and
an edit shows on the next request. Several clears close together render them
once. The
generated pages refresh once their stored copy is older than the time to
live: the next request gets the old copy and renders the new one.

When a page renders with a server error, its last copy stays, so readers don't
see an error while Drupal restarts. The copy goes when the page is gone or has
moved.

| Variable                 | Default                        | What it does                                                 |
| ------------------------ | ------------------------------ | ------------------------------------------------------------ |
| `DRUXT_BASE_URL`         | `http://nginx:8080`            | The Drupal URL the server requests                           |
| `SITE_ORIGIN`            | The `nuxt` route               | The origin in canonical links and share cards                |
| `DOCS_CACHE_TTL`         | `300`                          | Seconds before a stored page renders again                   |
| `DOCS_CACHE`             | On                             | `0` renders every page live                                  |
| `DOCS_CACHE_DIR`         | `nuxt/.cache/pages`            | Where the stored pages go                                    |
| `DOCS_WARM`              | On                             | `0` skips rendering every page at start and after a clear    |
| `DOCS_WARM_DELAY`        | `5`                            | Seconds after a clear before the pages render again          |
| `DOCS_WARM_TIMEOUT`      | `120`                          | Seconds the first render may hold the starting page          |
| `START_FAIL_GRACE`       | `30`                           | Seconds between a failed build and the next try, or the exit |
| `DOCS_SNAPSHOT_DIR`      | `/app/.snapshots` in the image | Where the copies for the next build go; empty turns them off |
| `DOCS_SNAPSHOT_INTERVAL` | `900`                          | Seconds between copies                                       |
| `DOCS_STOP_DELAY`        | `5`                            | Seconds the old container answers after it is told to stop   |

The `nuxt` route the table's default names is picked from `LAGOON_ROUTES` at
startup. The route for `druxtjs.org` comes first and `www.druxtjs.org`
second. Any other custom route for the `nuxt` service is next, and Lagoon's
autogenerated route for it is last. An explicit `SITE_ORIGIN`, or
`DRUXT_FRONTEND_URL`, overrides the routes entirely. Production never advertises the autogenerated
route. With no custom origin in its routes, production's origin is
`druxtjs.org`. A staging environment uses its autogenerated `nuxt` route.

Production has no autogenerated routes to advertise in any case.
`.lagoon.yml` turns them off for `main` alone (`autogenerateRoutes: false`),
because every service there has a custom route: `druxtjs.org` for `nuxt`,
`cms.druxtjs.org` for `nginx` and `storybook.druxtjs.org` for `storybook`.
The other environments have only their autogenerated routes. Drupal reads
the same order when it decides where to send an anonymous visitor. Both
halves agree on which host is the frontend.

A stored page is also kept as brotli and gzip copies, and the server sends the
one the browser accepts, with `Vary: Accept-Encoding`.

Every response sends `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin` and a `Permissions-Policy`
that turns off the camera, microphone and location, plus HSTS when the request
came over HTTPS. The site sends no `X-Frame-Options`, because Drupal's preview
frames the site.

The front page alone is also sent `Cross-Origin-Opener-Policy: same-origin`
and `Cross-Origin-Embedder-Policy: credentialless`, stored copy or live
render. Its demo runs in a StackBlitz frame, and StackBlitz runs one only in
a page that is cross-origin isolated. `credentialless` lets a cross-origin
image or script with no `Cross-Origin-Resource-Policy` header still load,
without cookies. `nuxt/server/isolation.js` holds the rule.

The demo is the Browser demo Canvas component, `try-demo`. Its repository
and branch are inputs, the Umami demo when left empty. Start runs the
demo in the page, and Full window lifts it over the page. Only the front page is isolated. On any other
page, Start shows the failed state at once, with a link that opens the demo
on StackBlitz in a new tab. A reader who came to that page from the front
page without a full load is still in an isolated document, and the demo
starts there. To run a demo in the page somewhere else, add
its path to `ISOLATED_PATHS`.

Every environment except production also sends
`X-Robots-Tag: noindex, nofollow`. The header is also sent on any
`*.amazee.io` host, which production no longer has, so that rule now only
covers an environment that acquires one.

## Drupal's settings on Lagoon

The `cli` image writes `settings.php` from core's default and includes
`drupal/web/sites/default/settings.lagoon.php`, which reads Lagoon's
environment variables. Nothing on your own machine reads that file.

| Setting            | Comes from                                                            |
| ------------------ | --------------------------------------------------------------------- |
| Database           | `MARIADB_HOST`, `MARIADB_DATABASE` and the other `MARIADB_` variables |
| Trusted hosts      | Every route in `LAGOON_ROUTES`, and `nginx`, the name `nuxt` uses     |
| Hash salt          | `DRUPAL_HASH_SALT`, or one made from the database password            |
| Frontend redirects | `DRUXT_FRONTEND_URL`, or the `nuxt` route                             |
| Preview target     | The frontend's registration, or the `nuxt` route without it           |
| Simple OAuth keys  | `files/private/oauth`, which nginx never serves                       |

`drupal/config/sync` enables both database driver modules: `mysql` for
Lagoon, and `sqlite` for local sites and CI. Drupal refuses to uninstall the
module that provides the database it runs on, so a configuration without
the driver fails to install on that database.

## Preview targets

A page's preview shows the frontend in a frame, at a Consumer Node Preview
target. The frontend can register that target itself when it starts, so no
one keeps its URL in Drupal by hand. It is on in an environment that has
`DRUXT_NODE_PREVIEW_CLIENT_SECRET`:

- The rollout runs `drush druxtjsorg:preview-registrar`. It makes the
  `druxtjs_org_preview` consumer, a confidential client, and the
  `frontend_registrar` user it acts as and that owns it. With the client
  credentials grant the consumer signs in as that user, whose one role may
  change the consumer's preview targets and nothing else. The consumer's
  secret is set from the variable on every rollout, because a copied
  database has a sanitised one.
- The frontend, as it builds and again as it starts, signs in as that
  consumer and writes its own target to it, labelled with its host. The
  build log says `Registered the preview target`, or that it is up to date.
  A failure only logs a warning, and the frontend still starts.
- The running frontend writes its target again every six hours. On Lagoon
  it leaves the target in place when it stops, because a rollout stops the
  old `nuxt` pod after the new one has written the same target. Off Lagoon,
  a frontend that stops removes its target, on a Consumer Node Preview
  version that can remove one.
- `settings.lagoon.php` leaves its own target out. The picker then lists the
  frontend once, as **druxtjs.org** in the **Frontend** group on production.

Without the variable the consumer is still made, without a secret, and
`settings.lagoon.php` sets the target to the `nuxt` route, as before.

The `cli` container reads the variable for the rollout, the `php` container
for the settings and the `nuxt` container for the registration, so give it
the runtime scope. The image builds never need it. Any random
value does, so long as every container sees the same one:

```sh
lagoon add variable -p druxtjs-org -e main -N DRUXT_NODE_PREVIEW_CLIENT_SECRET \
  -V "$(openssl rand -base64 32)" -S runtime
```

The containers get a new variable on the next deployment.

`DRUXT_NODE_PREVIEW_CLIENT_SECRET` set on the project instead of one
environment turns registration on for every environment. A copied database
drops production's registered target along with its secrets, so each
environment's picker lists that environment's frontend alone.

### Previews with a token

The frame reads the editor's preview through the frontend's proxy, with a
Drupal session the editor has on the frontend's own site. An editor signed
in to Drupal only has none there. A target with a preview token needs none.
Consumer Node Preview puts a short-lived token for the editor in the frame's
URL, and the frontend requests the preview with it, through its own proxy.
The frontend registers its target with a token wherever it registers one. To
turn the token off in an environment, set one more variable, for the `nuxt`
container:

```sh
lagoon add variable -p druxtjs-org -e main -N DRUXT_NODE_PREVIEW_REGISTER_TOKEN \
  -V false -S runtime
```

Every rollout gives the consumer the authorization code grant as well, which
Consumer Node Preview issues tokens to, with the sign-in consumer's scopes. A
token has only the roles its editor holds.

The target's endpoint is a path, so the frame's request for the preview goes
to the frontend, which proxies the API to Drupal. Drupal doesn't need a CORS
setting for it.

Consumer Node Preview gives a token only to a target on a host it allows,
listed in `consumer_node_preview.settings` (**Configuration → Web services →
Consumer Node Preview**):

- `druxtjs.org` and `www.druxtjs.org`, production's frontend
- `*.druxtjs-org.au2.amazee.io`, the other environments' frontends
- `*.trycloudflare.com`, Cloudflare's quick tunnels, for testing a local
  frontend against a deployed Drupal

A host added on the settings form lasts until the next rollout, which imports
the list again. Add a host permanently in `drupal/config/sync`. A Cloudflare tunnel
with its own host name is one example: it needs a domain whose DNS Cloudflare
runs, and `druxtjs.org`'s doesn't.

## Documentation server

`/mcp` is a read-only MCP server over the same pages as `llms.txt`, for AI tools:

```sh
claude mcp add --transport http druxt https://druxtjs.org/mcp
```

It has no credentials or sessions, and only serves pages the site already
publishes. It reads them from Drupal every five minutes, and keeps the last ones
while Drupal is away. During a deploy it reads
[the previous build's copy](#the-previous-builds-pages).

`server.json` is its entry in the [MCP Registry](https://registry.modelcontextprotocol.io).
The name `org.druxtjs/docs` is authorised by a TXT record on `druxtjs.org`. Raise
`version` to publish a change: the `MCP Registry` workflow publishes each new
version when it reaches `main`, using the `MCP_REGISTRY_KEY` secret on the
`mcp-registry` environment.

## Staging environments

A staging environment is where content is reviewed before production. It is the
branch `staging/<name>`, cut from `main` so its fields, paragraph types and
view modes are production's: deploying a workspace moves its content, and
nothing of the configuration. The project's branch rule builds every `staging/` branch, and
deleting the branch removes the environment.

Its first rollout copies production like any other environment's. After
that it keeps its database: `lagoon/post-rollout.sh` sees the `staging/`
branch and a database already in place, and leaves it, so a workspace
deployed to it for review is still there after its redeploys. A `release/` branch's
environment keeps its database the same way, so a release is reviewed on a
staging site of its own, with content staged on it, before it reaches
production. A fresh copy of
production is a deliberate step, between reviews: remove the environment
and create it again.

`scripts/staging.sh create <name>` does the rest. It pushes `main` to the
branch and waits for the first build. Then it sets the environment's deploy
target and keys from the project's variables, and deploys it again so they
take. The
keys are described with the chain they form in
[the backend guide](backend.md#the-chain). `scripts/staging.sh remove <name>`
deletes the branch.

## Going to production

What the cutover from the druxt.js build needs, in order.

1. Point the production route at this project's `nuxt` service, with
   `www.druxtjs.org` and the package subdomains (`blocks.druxtjs.org` and
   the others) as routes on the same service; the server sends each
   subdomain a redirect to `druxtjs.org`, and `www.druxtjs.org`
   redirects each path to the same path on the apex.
2. Give `storybook.druxtjs.org` and `cms.druxtjs.org` DNS records. The
   other hosts are CNAME records to the platform's CDN, which answers TLS
   only for hostnames it knows, so a new hostname is registered with the
   platform first or its record points at the cluster's ingress instead.
3. Set `LAGOON_ENVIRONMENT_TYPE=production` on that environment: it turns on
   the GA4 tag and turns off the `noindex` header previews send.
   A browser that has signed in as an editor stops sending hits from then on, and
   `?no-track=1` on any page does the same for anyone else on the team
   (`?no-track=0` undoes it).
   The page loads Google's tag only after a reader allows it in the banner,
   and the footer's Cookie settings changes that choice.
4. Confirm the Drupal environment variables the settings file reads, and that
   the site mail address is one the domain's SPF record allows to send.
5. After the first deployment, check `sitemap.xml`, `robots.txt`,
   `llms.txt` and `llms-full.txt`, and that an old path such as
   `/guide/getting-started` and a legacy reference path such as
   `/api/components/DruxtEntity.html` redirect.
6. Watch the first deployment's rollout. After every restart the site
   serves errors for about a minute and then the starting page until the
   app has built.

## Rolling back

Every deployment builds from a git branch head, so a rollback is a git
operation followed by a deployment, smallest first.

- **A bad release of this site.** Revert the release commit on `main` and
  push, and Lagoon builds `main` again from the reverted tree. The services
  are unchanged, and the environment takes it without recreation.
- **Checking an older release first.** Push a branch at a tag like
  `release/0.9.0`, and the project's branch rule deploys it as its own
  environment beside production.
- **Back to the site before the relaunch.** Production used to build from
  `druxt/druxt.js`, not from this repository. The project's settings are put
  back exactly as they were, then production is rebuilt and the pre-cutover
  backups are restored onto it:

  ```sh
  lagoon update project -p druxtjs-org \
    --git-url git@github.com:druxt/druxt.js.git \
    --branches '^feature/|^(develop|main)$' \
    --pullrequests true
  lagoon delete environment -p druxtjs-org -e main
  lagoon deploy branch -p druxtjs-org -b main
  ```

  The deletion is required either way: the old site's `nginx` service and this
  one's differ in type, and a Deployment's selector is immutable. It is real
  downtime while `main` builds again, and if the routes or certificates do
  not come back, amazee.io support restores them. The full story of the
  switch, including the state to restore to, is the `lagoon git url` rollback
  note kept with the project's artifacts.

Before any of that, note that `lagoon ssh` fails when the SSH agent refuses
to sign. A command on an environment then runs as a custom task through the
API. The database dumps and files taken before the cutover were produced that
way, with the platform's own backups beside them.

## Not done yet

- The app builds each time the `nuxt` container starts, which takes a minute
  or more. A deployment serves the previous build's pages meanwhile, read
  only, and the starting page for anything they don't hold. A development
  environment waking from idle does the same. A prebuilt image would close
  it.
- A 404 is never stored, so a crawl of missing URLs renders each one live.
- `docker-compose.yml` is written for Lagoon, and has not been run with
  `docker compose` yet.
