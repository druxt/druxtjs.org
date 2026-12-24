# The Drupal backend

How the Drupal side of druxtjs.org is previewed and configured. The
[README](../README.md) covers running it.

## Status

Early. The content model is still being built.

## Previewing a page

**Preview** on a page's edit form opens the preview in the admin theme,
with three tabs. All three show the unsaved changes. The screen is the
`consumer_node_preview` module's, taken from drupal.org at a pinned
1.0.x-dev commit.

| Tab      | Shows                                                                            |
| -------- | -------------------------------------------------------------------------------- |
| Frontend | The frontend's preview page in a frame, at phone, tablet or full width           |
| Drupal   | The page's content in the admin theme, its paragraphs styled like the frontend's |
| JSON:API | The `jsonapi_node_preview` document, with the page's paragraphs included         |

The Frontend tab shows the page at `/druxt/node/preview`, which the
`@druxt-contrib/node-preview` module, a dev release from npm, adds to the
site. The page reads the JSON:API Node Preview document's path from the URL
fragment and fetches it through the Druxt client with the editor's session.
The request includes the workspace header when the editor has chosen a
workspace. The page then seeds the store and renders the node
through `DruxtNodePreviewDocPage`, the wrapper in
`components/druxt/node-preview/` that gives it the page header and prose shell
a saved page has. While a preview is active the page's paragraphs are the
seeded ones: `DocPageFull` skips its own fetch of them.

**Show changes against the live page**, at the top of the frame, marks what
the unsaved edit changes, as the editor bar's diff does on a saved page. The
title is marked word by word and each changed paragraph in the margin, with
the minimap beside them.
The frame's `?diff=1` starts it on. jsonapi_diff compares saved revisions
only, so the `druxtjsorg` module's
`/jsonapi/diff-preview/node/doc_page/{uuid}` compares the editor's own
preview with the live page. Its response is `private` with a max-age of 0,
so neither Drupal nor a shared cache stores it. The toggle is in the frame
until Consumer Node Preview's bar takes controls from a site.

The tab's target is a Consumer Node Preview target. On Lagoon, the frontend
registers it on the `druxtjs_org_preview` consumer when it starts, where
`DRUXT_NODE_PREVIEW_CLIENT_SECRET` is set, and `settings.lagoon.php` points
it at the environment's own frontend where it is not.
[Preview targets](hosting.md#preview-targets) in the hosting guide explains
both. Elsewhere set it in `settings.php`; `[view_mode]`, `[layout]` and
`[jsonapi_node_preview_path]` are filled in for each preview:

```php
$settings['consumer_node_preview'] = [
  'targets' => [
    'frontend' => [
      'label' => 'Frontend',
      'url' => 'http://localhost:3000/druxt/node/preview?vm=[view_mode]&layout=[layout]#[jsonapi_node_preview_path]',
      'layouts' => ['preview', 'default'],
    ],
  ],
  'default' => 'settings:frontend',
];
```

`layouts` lists the Nuxt layouts the Layout select offers, as
`nuxt.config.js` lists them under `druxt.nodePreview.layouts`. A preview
opens on the first one: the page alone, with the site's layout one pick
away. Without `layouts` and `[layout]`, the tab has no Layout select.

To try the registration locally, give the consumer a secret and start the
frontend with the same one. `npm run setup` already made the consumer:

```sh
export DRUXT_NODE_PREVIEW_CLIENT_SECRET="$(openssl rand -base64 32)"
(cd drupal && vendor/bin/drush druxtjsorg:preview-registrar)
DRUXT_NODE_PREVIEW_URL=http://localhost:3000 npm run dev
```

The frontend logs that it registered its target, and the picker lists it as
**localhost:3000** in the **Frontend** group, after the **Site** group that
holds the `settings.php` target.

Without a target, the tab says so.

## Draft authoring and preview

A page can have a draft. The editorial workflow on `doc_page` keeps the
published revision live while a later revision is a draft, and a signed-in
editor sees the draft on the page's own URL.

### The workflow and who may use it

`content_moderation` runs an editorial workflow (draft, published, archived)
on `doc_page`, worked by the `contributor` and `editor` roles:

| Role          | May                                                                  |
| ------------- | -------------------------------------------------------------------- |
| `contributor` | Create a page, save a new draft, and see its own unpublished content |
| `editor`      | Edit any page, publish and archive, and see any unpublished content  |

Both roles also hold `grant simple_oauth codes`, which the OAuth authorize
step needs, and `create url aliases`, which a new page's path needs.

### Signing in

The frontend signs an editor in against the `druxtjs_org` consumer with the
password grant, through `druxt-auth`'s `drupal-password` strategy. The site's
own form sends the credentials to the frontend's server, which exchanges them
for a token, so there is no browser redirect. The same credentials open a
Drupal session first (`passwordSession`), because the editing screens are
Drupal's own forms proxied onto this origin. A sign-in asks for every role
scope, and Drupal grants only the roles the account has. The site
configures one endpoint: `logoutToken`.

Contrib modules in Drupal provide the rest:

| Module                        | Route                       | Used for                                                          |
| ----------------------------- | --------------------------- | ----------------------------------------------------------------- |
| `simple_oauth_password_grant` | `POST /oauth/token`         | The password grant itself                                         |
| `simple_oauth_revoke`         | `POST /oauth/revoke`        | Revoking the access and refresh tokens when an editor signs out   |
| `logout_token`                | `GET /session/logout/token` | Ending a Drupal session left open in the browser before a sign-in |

`nuxt/patches/druxt-auth-0.5.1.patch` has `druxt-auth` changes that are
not released yet:

- Revoking both tokens at sign-out.
- Ending a session through `logout_token`.
- Checking `/user/login_status` when Drupal refuses a logout, so a session
  whose stored logout token has gone stale is still ended.
- The `hasAuthCookie` check the page cache uses.

Delete it, and pin the release, once a `druxt-auth` release includes them.

A signed-in editor's requests send their bearer token on the server render
and in the browser, because Druxt's client and `@nuxtjs/auth-next` share one
axios instance. A "Sign in" control sits in the site header.

### Staging in a workspace

Core Workspaces holds a set of changes off live until the workspace is
published, and publishing moves the whole set at once. A release of several pages,
and embargoed content, waits in a workspace. Editors may create, view and
edit any workspace, and publish one (`administer workspaces`, which core
requires for publishing).

Workspaces Extra (`wse`, with `wse_scheduler`) adds what core leaves out. A
workspace is open until published and closed after. A closed one can be
rolled back. Content can move between workspaces. An editor can also set a
workspace to publish at a time (`schedule workspace releases`), which is how
a release waits for its date. Drupal's toolbar switcher lists the recent
workspaces only. A closed workspace is no choice, since Drupal answers from
live when one is active. The editor bar lists the open ones, and the header
treats a closed one as unavailable. A workspace made under Workspaces Extra
has a UUID for its id rather than a machine name, and the header, the cookie
and the bar accept either.

A request chooses its workspace with the `X-Druxt-Workspace` header. The
`druxtjsorg` module applies it only when the account is signed in and may
view that workspace, and the workspace is open. The choice lasts the one request and leaves the
account's session alone. A reader's header is ignored. A write that specifies a
workspace it cannot have is refused with 403 rather than saved to live.
JSON:API needed these changes to be safe in a workspace:

| Piece                       | Why                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `WorkspaceHeaderSubscriber` | Simple OAuth resolves the path while the request is anonymous, fixing live for the whole request |
| `WorkspaceCacheHooks`       | JSON:API's normalization cache is not keyed by workspace, so reads in and out served each other  |
| `WorkspaceEntityResource`   | JSON:API refuses to update a non-default revision, so a second write in a workspace failed       |
| `LiveWorkingCopy`           | On live, the newest revision was a workspace's, so editors saw staged content as live's draft    |

Inside a workspace a page is saved published: it goes live with the
workspace. Core refuses to publish a workspace that has a draft in it. A page
created in a workspace exists on live only as an unpublished placeholder,
which readers cannot see by id, path or collection.

A signed-in editor chooses a workspace under **Workspaces** in the
editor bar's Drupal menu. The choice is kept in the `druxt-workspace` cookie
and shown in the bar on every page. The frontend adds the header to the
editor's content requests on the server render and in the browser. A
request without the editor's token never includes it, and the stored-page
cache is bypassed for a signed-in editor as before. The page diff compares
the workspace's revision with live.

**Review changes** in the same menu opens `/workspace`, which lists the
pages the workspace has changed, newest first, each linking to the page with
its diff against live on. It reads JSON:API alone. With the workspace
active, the pages it changed are those whose `workspace`, the workspace their
revision was made in, matches. The list links on to Drupal's own overview of
the workspace, where it is published.

Core lists every paragraph of a changed page in that overview as a row of
its own, and the pages are hard to find among them. The `druxtjsorg` module
keeps only the top-level entities, and marks the columns a phone can drop.

Drupal reads the same cookie for a signed-in editor, below the header. Its
own screens then open in the workspace the frontend shows. Switching in Drupal's
toolbar writes the cookie back, and switching to live clears it.

A block's Edit opens the page's form with `?paragraph=<uuid>`, and the
`druxtjsorg` module opens that block's dialog in the Layout Paragraphs
builder. The change is saved with the page, so moderation, revisions and the
workspace all apply. Paragraphs Edit offers a paragraph form of its own, but
it saves the page from its default revision in its current moderation state,
which would publish a live page straight away and drop any draft.

### The local loop

The whole loop runs on one machine, with Drupal and the frontend on
different origins, as in production:

```sh
npm run setup                 # assemble, provision, start Drupal
npm run dev                   # the frontend, on another origin
# create an editor account, sign in through the header, then edit a page in Drupal
```

The draft renders for the signed-in editor on the page's URL. An editor
publishes it from Drupal's content administration, and the anonymous site
then serves it.

## Deploy a workspace to another environment

Workspaces Deploy (`wse_deploy`, part of Workspaces Extra) moves one
workspace's content from one environment's Drupal to another's: the changed
pages, paragraphs, media and menu links, with the files they reference. The
target receives them into a workspace of the same name. There a reviewer
link previews them, and they are published or reverted like any other.
Configuration is not part of it: that deploys with the code, and both sides
must run the same.

An editor with `administer workspaces` opens the workspace's **Export** tab
(`/admin/config/workflow/workspaces/manage/<id>/export`). The export is
written under `private://workspaces` and posted to the target's
`/wse-deploy/import` endpoint. On the target, the Drush commands
`wse-deploy-workspace-publish <id>` and `wse-deploy-workspace-revert <id>`
finish or undo it, and `wse-deploy-workspace-import <path>` imports an
export by hand.

### The chain

Content is written on a local backend and reaches production through a
staging environment, never directly. Each hop is signed with a key the
receiving end accepts, and the two hops use different keys, so a local
machine cannot deploy to production.

| Hop                   | Signs with      | Accepted by     |
| --------------------- | --------------- | --------------- |
| Local to staging      | the local key   | staging         |
| Staging to production | the staging key | production only |

On Lagoon that is three variables, read by `settings.lagoon.php`:

| Variable                | Where                      | Value                                                                                                                                   |
| ----------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `WSE_DEPLOY_KEY`        | project; staging overrides | The key this environment signs with. The project's value is the local key, and a staging environment overrides it with the staging key. |
| `WSE_DEPLOY_ACCEPT_KEY` | production and staging     | The key a deploy to this environment must be signed with. Production holds the staging key, staging the local key.                      |
| `WSE_DEPLOY_TARGET`     | staging                    | The site this environment deploys to, scheme and host only: `https://druxtjs.org`. Unset, the Export tab has nowhere to send.           |

`scripts/staging.sh create <name>` builds a staging environment with those
settings, and `remove <name>` takes it down; [hosting](hosting.md) describes
what one is. A local backend sets its side in `settings.local.php`, with the
local key read from the project's variables (`lagoon list variables -p
druxtjs-org --reveal`) and never written into the repository:

```php
$settings['wse_deploy.hash.key'] = 'the local key';
$config['wse_deploy.settings']['export_plugin_configuration']['remote_endpoint'] = 'https://nuxt.staging-release.druxtjs-org.au2.amazee.io';
```

The import matches entities by UUID, so the two sides must share history.
Every Lagoon environment is a copy of production, and a local backend starts
from the same sanitised copy, which keeps every content UUID. A page the
workspace creates arrives with the internal id it was given at its origin,
and so does its alias, which refers to the page by that id. Production doesn't create content of its own, because the target must not
have used that id for something else in the meantime. Everything new arrives
through the chain. A
workspace deployed a second time, after a fix on staging, updates the one
already on the target. Sanitising
replaces the passwords. An editor signs in to staging through a one-time
login link (`drush user:login` over `lagoon ssh`) rather than with a
production password, which never leaves production.

### Patches to the module

A token expires ten seconds after it is made, so the two clocks have to
agree, which they do on one platform. Under `drupal/patches`:

- `wse-deploy-route-parameters.patch`: the HTTP export sends the workspace
  id in the route, with the upload's type and status. The import controller
  now reads them there. Without it every deploy fails with a 500 on the
  first upload.
- `wse-deploy-key-signs-alone.patch`: a configured key signs on its own.
  Unpatched, the module signs with the key and the hash salt together, so a
  pair would share a salt, and a one-time login link made on a preview copy
  would sign in on production. Each environment has a salt of its own.
- `wse-deploy-accept-key.patch`: `wse_deploy.hash.accept_key` verifies a
  deploy signed by the environment before this one. Unset, an environment
  accepts what it signs itself, which is the single-key pair.
- `wse-deploy-file-already-deployed.patch`: a second deploy of a workspace
  skips a file the first deploy already brought, and restores one whose
  contents are missing. Unpatched, the import refuses to move a file over
  one that exists, so a workspace that adds an image deploys once and fails
  with "Invalid export for entity" from then on. The patch also limits a
  revert to files nothing uses. Unpatched, a revert deletes every file the
  export lists, images on live pages included. Drupal counts old revisions
  as a use, so a revert can leave a file behind.

The site also keeps paragraphs tracked by Workspaces
(`WorkspaceEntityTypeHooks`), which Workspaces Extra would otherwise mark
ignored. A deploy exports tracked entities alone, so an untracked paragraph
never reaches the target and its page fails to import there.

## Section lists and next steps

A section landing (`field_is_landing`) lists its pages through a **Pages in
this section** paragraph (`docs_section_list`), placed in the body like any
other block, which renders the `docs_section` view through JSON:API Views
with the paragraph's section term as the argument. The view lists the
published `doc_page` nodes of the section in `field_weight` then title order.
A page appears as soon as it is published with a section, and editors no
longer write the lists by hand.

The paragraph's **Style** picks the view's display, and each display renders
its pages in a view mode of its own:

- **Cards, grouped by topic** (`default`): each page in its `teaser` view
  mode. Pages are grouped under the heading of their **Topic** term
  (`field_topic`, from the `documentation_topic` vocabulary), in the terms'
  weight order. A page with
  no topic lists first, under no heading.
- **Numbered sequence** (`sequence`): each page in its `step` view mode,
  counted in the view's order. The tutorials use it.

The site draws both with one card (`components/app/PageCard.vue`), through
the wrappers `druxt/entity/node/DocPageTeaser.vue` and `DocPageStep.vue` and
the view wrappers under `druxt/view/DocsSection/`.

A page's **Where to go next** is the `field_next` link field on the page, in
the editor's order. A link to a page on this site is shown as that page is
now, title and description included, so a rename or a move follows. A link to
a generated page, the API reference say, is a path with the text the editor
gave it. The first link is the page's **Next**, drawn large at the end of the page.
The rest follow under **Also**. A page with no links takes the next page in
the docs menu as its Next, so none ends without a way on.

The field is on the page's full display, and
`nuxt/components/druxt/field/LinkFieldNext.vue` is its DruxtField wrapper.
It resolves a link to a page of this site with DruxtRouter and renders the
page with DruxtEntity in its teaser display. The way back, and the next
page where the field is empty, are the docs menu's: `DruxtMenu` with the
`pager` variant of `nuxt/components/druxt/menu/Docs.vue`.

The breadcrumb is `DruxtBreadcrumb`, drawn by
`nuxt/components/druxt/breadcrumb/Default.vue`. A generated page has no
Drupal route. For one, the layout passes the component a trail from
`nuxt/utils/crumbs.js` as its value.

The release that made this moved every hand-written list once, in
`druxtjsorg_deploy_next_steps()`. It moved each page's section into its
field, and each landing's list out of its text. The "Pages in this section"
block took the list's place, with the prose that followed the list after the
block.
`druxtjsorg_deploy_topics()` created the topic terms and gave the how-to
guides and the concepts theirs. Running either hook again leaves the content as it is.

## Export configuration after changing it

A change made through the admin UI or `drush` stays in the database until
you export it, from `drupal/`:

```sh
vendor/bin/drush config:export
git status -- config/sync
```

Content is not exported. Production's database is the source of truth.

## The API reference source

`docs-source.json` pins the druxt.js commit that docgen generates the
Modules, API reference and Components pages from. Those pages have no Drupal
representation. `npm run docs:fetch` checks the commit out into
`.docs-source`, and `npm run docs:generate` builds the pages there.

## The examples registry source

`examples-source.json` names the public address of the examples registry,
the JSON document the [Examples component](#canvas) lists the Druxt example
apps from. `npm run examples:fetch` fetches it and writes it to
`nuxt/content/examples/registry.json`, inside the content tree that
`npm run setup` links, and `npm run setup` runs it once that link is made.
Run it again to pick up an example added to the registry since.

`EXAMPLES_REGISTRY` names another source in place of the pinned address. It
takes a mirror's address or the path of a registry file, and a relative path
is read from the directory the command runs in.

```bash
EXAMPLES_REGISTRY=../druxt-examples/registry.json npm run examples:fetch
```

The command stops with an error unless the address answers 200 with JSON
that has a `lines` array, and it leaves a registry it wrote earlier as it
was. An empty `lines` array is a registry with no examples in it yet, and is
written. `scripts/examples-fetch.mjs` holds those rules, and the image build
runs the same script.
[hosting.md](hosting.md#deployment-steps) covers the build.

## Canvas

The front page is the Canvas page at `/home`, which Drupal names as its
front page in `system.site`. The site has no front page of its own:
DruxtRouter asks Drupal what serves `/` and renders the answer with
`@druxt-contrib/canvas`, which is vendored under `nuxt/vendor/druxt-canvas`
until it is published. A Drupal with no Canvas page at `/home` answers `/`
with a 404, so publish one before pointing the site at it. `/home` redirects
to `/`, and Canvas's editor is reached through the site at `/canvas`.

The page's components are the single-directory components under
`drupal/web/modules/custom/druxtjsorg/components`. Each has a wrapper of the
same name under `nuxt/components/druxt/canvas/sdc/druxtjsorg`, and
`tests/canvas-components.test.mjs` fails when one is missing or does not
declare an input.

`drupal/composer.json` patches `drupal/canvas` for
[#3592360](https://www.drupal.org/project/canvas/issues/3592360). With Canvas
enabled, a JSON:API collection of configuration entities answers 500 to a
page offset, which Druxt's schema build sends for any collection longer than
one page. Drop the patch when a Canvas release includes the fix.

### Previewing in Canvas through the site

Canvas's editor can show a page as this site renders it, with the site's own
Vue components as the ones an editor places. Canvas calls this Canvas
Headless and provides it for Nuxt 4. `nuxt/modules/canvas-headless` is the same
adapter for Nuxt 2, around `@drupal-canvas/headless`, the framework-free core
of Canvas's SDK. It is experimental, as the Drupal module is.

It is off by default. `CANVAS_SITE_URL`, the address the frontend requests
Drupal at, turns it on. The frontend needs Node 24 for it, which the hosted
image runs and `nuxt/package.json` names among its engines.

Storybook loads the same Nuxt configuration under its own hostname. The
adapter is off there whether or not the variable is set, because Canvas's
editor previews through the site.

- On Lagoon, set `CANVAS_SITE_URL` on the environment, so the frontend and
  Drupal both read it. `settings.lagoon.php` then names the site's own URL
  as Canvas's headless frontend, with the site's components, on every
  rollout.
- Anywhere else, set it on the frontend, and in Canvas open Headless
  frontends and add the site's own URL.

The editor is reached through the site at `/canvas`, so the editor and the
preview share one origin.

From then on every Canvas editing session previews through the site. A
component is a directory under `nuxt/components/canvas`, named for its
machine name, with an `index.vue` and a `component.yml` that declares its
inputs and slots. Canvas reads them from the site each time the editor
opens. Drupal's copy is tracked configuration: export it after adding or
changing a component, and `tests/canvas-headless.test.mjs` fails when the
two differ.

The front page's seven components are there. So are a page header and a
section of formatted text under a heading, for a page of text, the MCP
server's install tabs, the playground, a browser demo and the examples list. The editor frames the front page itself. The front
page's own `/page/<id>` is not drawn: Drupal redirects it to `/`.

The Examples component, `examples`, lists the Druxt example apps as a grid
of cards. A card has the example's screenshot, which is the `poster` the
registry gives it, 760 pixels wide and 560 high, cropped from its top. An
example with no poster has the names of its renderer and its UI framework
drawn in that place. Under the screenshot are the example's title and
description, the Druxt line it is on and its links. On several lines, an
example has a row for each. The cards are in the order the registry has its
examples. Its newest line is read first, and the first example on that line
is the first card. Two filters, by line and by UI framework, narrow the
list. Its inputs are a heading and a text. The list is not an input. It
comes from the examples registry, which reaches the site as one Nuxt Content
document, `content/examples/registry.json`.
[The examples registry source](#the-examples-registry-source) covers where
the build fetches it from. An example added to the registry is listed by the
next build, with no change to the site or to the page. An empty registry,
and a local build without one, say that no examples are listed yet. A
registry the page failed to read is not shown as an empty one: the list
says the examples could not be loaded, and offers to try again.
`nuxt/lib/examples.js` reads the document, and is the one place that reads
its fields.

Run on a row shows that example in the page's demo panel, the one the
Browser demo uses. A click on a card's screenshot does the same for the
card's first line that can run. A demo runs in the page only where the server isolates
the page, which is `/` and `/examples`. Place the Examples component on a
Canvas page with the alias `/examples`. On a page at another path, Run
offers the example on StackBlitz in a new tab.
[hosting.md](hosting.md#the-page-cache) has the headers.

The list took the place of the example apps page, `/how-to/example-apps`,
which now redirects to `/examples`. The server sends a request for the old
path on before it serves anything, whether or not Drupal still has a
published page there. A link inside the site is followed in the browser,
without a request to the server. It shows the old page while Drupal has it
published, and an error page once it is unpublished. Point the link in the
docs menu at `/examples` first, and then unpublish the old page. A
published page stays in the sitemap, `llms.txt` and the search index.

A rollout changes the front page's own link. The section with the Browser
demo is stored with the page, so the component's new defaults don't reach
it. The `home_examples_link` deploy hook puts the new text, button and link
in the section, and changes an input only where it is still an earlier
release's default. It leaves the page as it is, and logs that it did, while
Canvas has changes to it that are not published. Publish or discard those
changes, then edit the section in Canvas. When a workspace is editing the
page, the hook changes it in that workspace, and the live page follows when
the workspace publishes.

### A Canvas page at a path of its own

A published Canvas page with a path alias, such as `/mcp`, is a page of the
site. DruxtRouter resolves the path and `@druxt-contrib/canvas` renders the
page from JSON:API, with Canvas Headless on or off. Each of the site's
components has a wrapper under `nuxt/components/druxt/canvas/js` that draws
the same component the editor shows, and `tests/canvas-wrappers.test.mjs`
fails when one is missing. `nuxt/components/druxt/canvas/CanvasCanvasPage.vue`
gives the page its head, and a table of contents from its sections'
headings.

A Canvas page is also in the sitemap, `llms.txt`, the search index and the
docs MCP server: `nuxt/lib/drupal-corpus.js` reads its headings and text.
It reads what an editor wrote: each component's heading, lead and text
inputs. The list the Examples component generates from the registry is left
out of all four.

Canvas's editor opens a page at its alias, and the front page at `/`. In a
draft session the page's wrapper draws the editor's draft there, from
Canvas's content API and without the site around it. The editor can then
select the page's components.

Canvas's formatted text allows paragraphs, lists, links and emphasis. It
has no headings and no inline code, so a section's heading is an input of
its own.

To move a documentation page to Canvas, build the Canvas page, unpublish
the documentation page and clear its URL alias, then give the Canvas page
the alias. An alias belongs to one page at a time, and an unpublished page keeps
its alias until it is cleared.

The playground and the MCP server's page are Canvas pages the frontend has
no copy of. A rollout creates them. The `canvas_site_pages` deploy hook
builds each one once, from `SitePages` in the `druxtjsorg` module. When a
documentation page already has the path, the hook moves the path to the
Canvas page and archives the documentation page. It leaves an existing
Canvas page as it is. It also skips a path whose page a workspace is
editing, and logs that it did.

Outside a draft session every Canvas page, the front page included, renders
through `@druxt-contrib/canvas` from JSON:API, with this on or off. In a
draft session it renders through the content API: only that rendering shows
a draft and can be selected.

A page built from Drupal's components shows in the editor as bare markup,
because only the site's components are drawn there as the site draws them.
A rollout with `CANVAS_SITE_URL` set moves every Canvas page to the
site's components once, through the `canvas_site_components` deploy hook. Each
component moves only when the site's one of the same name is at the same
version, and the page's unsaved draft is dropped. Pages a workspace is
editing move inside that workspace instead, and the live page follows
when the workspace publishes. A page that does not validate is left as it
is and logged, and the rollout goes on. Turning this off afterwards leaves
the page as it is, rendered from JSON:API.

Framed by the editor, the page shows without the site's header and footer.
An editor arranges the page and not the site around it. Anywhere
else it has the site's layout. `?layout=site` or `?layout=page` on the
page's address picks either.

### A Canvas page's layout

A Canvas page has a Layout an editor chooses in Canvas's page settings, above
the page template. It has two values:

- **Landing** gives the content the full width. The page has no table of
  contents, and its text runs the width of the column. The sidebar starts as
  its strip of icons. A reader who has collapsed or expanded the sidebar
  keeps that choice.
- **Documentation** is the layout of a documentation page: the sidebar open,
  a column of text and the table of contents.

A new page starts as Landing. A page saved before the option existed has no
value, and the site draws it as it did before: the playground wide, and any
other page as documentation. It stays so until an editor chooses a value.
The pages a rollout creates, the playground and the MCP server's page, are
created with no value for the same reason. The front page is full width
whatever its value.

The value is the `layout` base field on `canvas_page`, which
`CanvasPageLayoutHooks` in the `druxtjsorg` module declares. It is a base
field because Canvas builds its page settings from the entity's form
display, and a Canvas page has no stored one. It is revisionable: a draft
has its own value, and so does a workspace. It is the same in every
language. A site installed from the configuration gets the field with the
entity. A database that already has Canvas pages gets its columns from the
`canvas_page_layout` deploy hook, which leaves each existing page with no
value.

The frontend reads the value from JSON:API with the page.
`nuxt/middleware/page-layout.js` reads the page through the store before it
renders. The server then sends the grid for that layout, which
`nuxt/layouts/default.vue` draws. DruxtRouter and DruxtEntity find the route
and the page in the store, and do not request them again.
