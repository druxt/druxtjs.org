# Changelog

Every change to the druxtjs.org site is documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/). Versions
count up from 0.9.0 toward 1.0.0, which is reserved for the launch of
Druxt 1.0.0.

## [Unreleased]

### Added

- A Canvas component, Examples, lists the Druxt example apps as a gallery. Each example is a card with its screenshot at the top, which is the poster the registry gives it. An example with no poster has the names of its renderer and its UI framework drawn in that place. The cards are in a grid of one column on a phone, two from a tablet and three in a wide window, and the cards of a row are one height.
- Under the screenshot, a card has the example's title and description, its Druxt line, the renderer and its version, the UI framework, the licence and what the example shows, with links to its code, its StackBlitz project and its hosted site where it has one. Features that need a real Drupal are marked, because they don't work on the mock the browser demo runs on. On several lines, an example has a row for each in its card, with that line's own links. Running on a newer line through the compatibility layer is a row of its own, marked Compatibility layer.
- The examples are listed in the order the registry has them, so the first example in the registry is the first card. Its newest line is read first, and each line in the order it lists its examples.
- The examples can be filtered by Druxt line and by UI framework, and the list shows the examples and the lines that match. The filters offer only what the listed examples use. Each example has an anchor, its name, so a link such as `/examples#umami` goes to one example.
- The list comes from the Druxt examples registry. The build fetches it from the address in `examples-source.json` and writes it into the content tree, where the site reads it as one Nuxt Content document. `npm run examples:fetch` does the same locally, and `npm run setup` runs it. `EXAMPLES_REGISTRY` names a mirror or a file on disk in place of that address.
- An example, a line or a UI framework added to the registry is listed by the next build, with no change to the site. The image build fetches the registry again on every deployment.
- The build stops with an error unless the registry's address answers 200 with JSON that has a `lines` array. With an empty registry the list says that no examples are listed yet, and when the page fails to read the registry it says the examples could not be loaded, with a button to try again.
- Run on a row runs that example in the page, in the panel the Browser demo uses, with StackBlitz's editor beside the running site. A click on a card's screenshot does the same for the card's first line that can run. The page has one panel, which shows the example run last, and it is drawn only once a reader runs one. A phone, and a browser StackBlitz cannot embed the demo in, get a link that opens the example on StackBlitz in a new tab. Run is left off a row when the registry doesn't give its example a StackBlitz project.
- The examples page, `/examples`, is cross-origin isolated as the front page is. StackBlitz runs an example in a frame only on such a page. A reader who followed a link to it from another page of the site gets one reload when they press Run, and the example they picked starts after it. The component placed on a page at any other path offers each example on StackBlitz in a new tab.
- The navigation menu has the examples page, after Modules. The page has the whole width of the content column, as the playground has, and no table of contents.

### Changed

- `/how-to/example-apps` redirects to `/examples`, which took its place. The Browser demo's button goes to `/examples` when an editor gives it no address.
- The front page's "Built with Druxt" section goes to the examples. Its button is "See all the examples", and its text says what they are. The `home_examples_link` deploy hook changes the section on a site that already has it. A text or a link an editor changed stays as it is. The Browser demo and Showcase components start with the same button.
- A reader can collapse the documentation sidebar, which leaves a strip of icons 3.5rem wide. From 1024px wide, a button on the sidebar collapses it and expands it again, and the content column takes the width. The strip has an icon for each section, with the current section marked, and one for the search. The browser stores the choice, and the next page is drawn with it from the start.
- An editor chooses a Canvas page's layout in Canvas's page settings. Landing gives the page the full width, without the table of contents, and the sidebar starts as its strip of icons. Documentation keeps the sidebar open, with a column of text and the table of contents. New pages start as Landing. Existing pages keep the layout they had until an editor chooses one. A reader who has collapsed or expanded the sidebar keeps that choice on every page. The `canvas_page_layout` deploy hook adds the field to a database that already has Canvas pages.

### Fixed

- The header fits a window 1280 pixels wide. From that width it draws the section links in a row, and with the search box beside them the page scrolled sideways. Between 1280 and 1536 pixels the search is an icon.
- Storybook starts again. Its image runs Node 24, as the site's image does, and the site's server middleware loads there. On Node 16 each request to Storybook failed, and the starting page stayed up.
- Storybook shows its stories. The front page's cross-origin isolation headers also reached Storybook's own front page, and a browser refuses to load the story preview into an isolated page.
- Storybook's memory use levels off while stories are opened. After a browser closed a story, Storybook's server kept that story's hot-reload stream and everything written to it, until the server ran out of memory.
- The start script logs the status code it gets from Storybook while it waits. It logged nothing when every response was an error.
- Storybook leaves Canvas's editor to the site. With `CANVAS_SITE_URL` set, the handlers for Canvas's components and its draft sessions were mounted on Storybook's host as well.
- The logo's story in Storybook draws the logo at the width the front page gives it. It filled the preview.

<!-- A released entry keeps the words it was reviewed with, so a newer rule
in the prose lint does not rewrite the record. Vale reads the Unreleased
section only. -->
<!-- vale off -->

## [0.24.1] - 2026-12-22

### Fixed

- The MCP server, `llms.txt` and `llms-full.txt` give a module page as the site shows it, generated from the Druxt release. They gave Drupal's older copy, so the deprecations pages had nothing on Druxt 0.26.0.
- A workspace that adds a file, such as an image, can be deployed more than once. Every deploy after the first failed before any content was imported.
- Reverting a deployed workspace keeps the files that other content uses. It deleted every file the workspace referred to, including images on live pages.

## [0.24.0] - 2026-12-22

### Added

- A component's live example, Try it, sits before the reference on its API page, after the description, examples and list of members. On its module's page it follows the opening description. It used to come after the whole reference.
- Try it lists the events the component emits, newest first, with a short form of each payload. A form's Submit is answered with an error there, as the example doesn't send changes to Drupal.
- Druxt has a live example. It offers a module, and that module's props, which Druxt passes on as `propsData`. Each module starts on the content its own card starts on, for each backend. DruxtModule's page offers the module components the card can render.
- `/sitemap.xml` gives a `<lastmod>` for each page authored in Drupal, from the date Drupal last saved it. The generated reference pages have no date to give and stay without one.
- A Canvas component, Browser demo, runs the themed Umami demo, a Druxt
  site on a mock Drupal, in a StackBlitz frame in the page. It is laid out
  with a heading, text, a detail line and a button to a page of more
  examples, in the page's column. Under them the demo's poster is in a
  browser window wider than that column, nine tenths of a wide window.
  Start runs the demo there, most of the window high, with StackBlitz's
  editor beside the running site, open on one of its Druxt components. Full
  window lifts it over the page as a dialog, and Close puts it back in the
  page, still running, as does Escape while focus is outside the frame. Until Start is pressed the section
  shows a poster from the site's own files and requests nothing from
  StackBlitz. A phone, a browser StackBlitz cannot embed the demo in, and a
  start that fails get a link that opens it on StackBlitz in a new tab. An
  editor can name another GitHub repository and branch.
- A rollout puts the Browser demo on the front page, in the Showcase
  section's place, with that section's heading and button. It does this
  once, and only to a Showcase section at the top level of a front page
  that has no Browser demo yet, for any repository. A front page with
  changes in Canvas that are not published is left as it is, for an editor
  to swap the section.
- The front page is cross-origin isolated, which StackBlitz needs to run
  the demo in a frame. It is sent `Cross-Origin-Opener-Policy: same-origin`
  and `Cross-Origin-Embedder-Policy: credentialless`, and no other page is.
  A reader who followed a link to the front page from another page of the
  site, without a full load, gets one reload when they press Start, since
  that page was not sent those headers. A front page loaded in full, from
  a link or the address bar, starts the demo at once. On
  any other page loaded in full, Start offers the demo on StackBlitz in a
  new tab. A page reached from the front page without a full load is still
  isolated, and runs the demo there.
- GA4 events for the demo, each with the panel's `variant`, the `demo`
  repository and its `view`, `section` or `overlay`: `start_try_demo`,
  `reload_try_demo` for a start that reloaded the page, `load_try_demo` and
  `stop_try_demo` with `seconds`, `fail_try_demo` with a `reason`,
  `lift_try_demo` and `close_try_demo` as it moves over the
  page and back, `open_try_demo_stackblitz` with the link's `placement`, and
  `view_try_demo_source`. They are sent only after a reader allows
  analytics.

### Changed

- The site runs on Druxt 0.26.0, every package at its release. The API reference and the package changelogs are generated from the 0.26.0 release commit. Its server cache keeps a response once for each value of the headers Drupal's `Vary` names. A signed-in editor's requests skip it even when an `async` interceptor adds the token. A view keeps its exposed filters, its page and its sort in the URL, so the troubleshooting search is `?filter[q]=`, as Drupal names the filter. A link with the old `?q=` is sent on to it.
- A component's API page lists the events it emits, with when it emits each one and its payload, where it listed only props.
- The deprecations pages of Druxt, DruxtEntity, DruxtMenu and DruxtRouter are generated from each package's deprecation records, from Druxt 0.26.0, where they were written by hand. Every link a deprecation warning prints opens its entry, and each entry gives the version it was deprecated in and what to use instead, with the version that removes it where one is set.
- An API page's description is the page's opening paragraphs, led by the package name, where it was one sentence that many pages shared. A deprecated component's description says what the component does before it says the component is deprecated.
- The title of a class or a typedef in the API reference says which it is, such as `DruxtMenu class (druxt-menu)`. A class and the component named after it had the same title.

### Fixed

- A deploy whose post-rollout task fails no longer leaves the site on its starting page for 15 minutes. The task records the failure, and the frontend builds as soon as Drupal reports it.
- A module's tab bar sticks right under the site header. A strip of the page showed through between them as the page scrolled.
- A page's diff against live strikes the words a change removed beside the words that replaced them. A removal that crossed a line break in the source was struck at the end of the block, and a change inside a link, inline code or a possessive left its new words unmarked.

## [0.23.3] - 2026-12-17

### Fixed

- A deploy finishes on Drupal 11.5 again. Drush moves to 13.8.1, whose deploy
  hook command works with the update registry 11.5 introduced. On 13.7.6 the
  0.23.2 rollout stopped after its updates and configuration import, before
  the deploy hooks and the steps that follow them.

### Security

- Guzzle moves to 7.19.1 for an advisory about a proxy request header on
  command-line application servers.

## [0.23.2] - 2026-12-16

### Security

- The backend takes the Drupal core and contributed module security releases
  of December 2026. Drupal core moves to 11.5.1 for SA-CORE-2026-019 and
  SA-CORE-2026-020, JSON:API Resources to 1.10.0 for SA-CONTRIB-2026-0417,
  and Coffee to 2.0.2. The libraries the backend runs on take the releases
  that close their advisories.

## [0.23.1] - 2026-12-14

### Security

- The Try it card treats a reader's own Drupal as untrusted. Its content is
  sanitised before it renders, and a link with a Drupal address in it fills
  in the card's form rather than loading that Drupal.

### Fixed

- The backend builds again. JSON:API Node Preview's include fix was merged
  upstream, so the backend takes it from its two upstream commits, where it
  took it from the merge request.

## [0.23.0] - 2026-12-09

### Changed

- The front page's title and description name Drupal and Nuxt, and its share title matches.
- A module's guide and its API index have titles of their own, such as `Breadcrumb module` and `druxt-breadcrumb API reference`. The API index is titled `API reference` and describes what it lists.
- A troubleshooting issue's title has no site suffix, which pushed the longer ones past what a search result shows.
- The prose lint has ten more rules, copied into the site's own style from
  the Std, write-good and A11y packages for Vale. They flag a Latin
  abbreviation and a sentence that opens with "There is" or "So". They also
  check an image's alt text, a link's text and the order of heading levels.
- The prose lint checks the docs' terms, such as JSON:API, Vue DevTools and
  wrapper component, against the list in `docs/terminology.md`.

### Fixed

- The sign-in callback page at `/callback` is kept out of search indexes and has a title of its own.

- A troubleshooting issue has a diff in a workspace's review, and on its own
  page. The page asked Drupal for a documentation page's diff whatever it
  was showing, which Drupal answered with "not found" for an issue, and the
  review left the Diff link off an issue's row. The review also lists issues
  under Troubleshooting, where it had them among the how-to guides.

## [0.22.0] - 2026-12-08

### Added

- Each troubleshooting issue has a page of its own, at the URL its "Copy
  link" gives: the issue's title, its summary and its fix, with a link back
  to the list. The list still opens an issue in place, and the address bar
  then names it with a hash.

- The playground renders against three more Drupal sites in the browser:
  Drupal CMS's Dashi, Haven and Mercury site templates, mocked by
  decoupled-drupal-mock. The backend select groups the live Drupal sites
  and the mocks apart. A component a mock cannot serve says why: the
  block components on all three, and views and the router on Mercury,
  whose pages are all Canvas pages.

- A Canvas page with a path of its own is a page of the site, for a page
  that is not a standard documentation page. DruxtRouter resolves it and
  `@druxt-contrib/canvas` renders it from the site's own components, with a
  head and a table of contents, and it is in the sitemap, `llms.txt`, search
  and the docs MCP server. A page header, a section of formatted text and
  the MCP server's install tabs are new components for it. Canvas's editor
  draws an aliased page's draft where it opens it. The front page's Canvas
  page renders through DruxtEntity too, so with Canvas Headless off it is
  drawn from the same components and no longer falls back to the built-in
  page.

- The navigation menu has the MCP server's page, which only the footer
  linked to. Its icon is the Model Context Protocol's mark, which search
  results and the recently viewed list show too: the page had no icon, and
  the browser logged a missing component.

### Changed

- The docs MCP server answers the 2026-07-28 revision of the Model Context
  Protocol, which has no handshake: a client names the revision on each
  request, and the list of tools says how long it may be kept. A client on
  an older revision connects as before. The protocol's own conformance
  suite runs against the server on every pull request, and a check the
  server fails must be listed with its reason in
  `tests/mcp-conformance-baseline.yml`.

- The front page, the error page, the sign-in page and the OAuth callback
  are Druxt's. The front page is the Canvas page Drupal names as its front
  page, which DruxtRouter serves at `/` like any other path, so the site's
  built-in front page is gone. An error page is DruxtRouter's error wrapper.
  The sign-in page is druxt-auth's, drawn by the site's DruxtAuthLogin
  wrapper, which the sign-in dialog shows too, and the callback is
  druxt-auth's own page.

- The playground is a Canvas page at `/playground`, built from a page
  header, a playground component and a section of text, so its words are
  edited in Drupal. Its browser tab no longer names the component a shared
  link opens on. A rollout creates the page, and the MCP server's page as a
  Canvas page at `/mcp`, once: the documentation page that held `/mcp` is
  archived.

- Druxt renders every Drupal page. DruxtRouter's catch-all route resolves
  the path, so a redirect, a 403 and a 404 are Drupal's answer, and a saved
  redirect is sent with the status it was saved with. DruxtEntity renders
  the page through its wrapper, and the body is the display's own field,
  drawn by DruxtField and druxt-layout-paragraphs. The pages in `pages/` are
  the generated reference sections and the site's own screens, which
  override the router. The Nuxt pages that resolved their own paths for the
  tutorials, the how-to guides, the explanations, `/mcp` and `/privacy` are
  gone.
- A page's next steps, its pager and the breadcrumb are Druxt's own
  components. "Where to go next" is the page's `field_next`, shown on the
  full display and drawn by a DruxtField wrapper, which renders each linked
  page with DruxtEntity in its teaser display. The previous and next pages
  are a DruxtMenu wrapper over the docs menu. The breadcrumb is
  DruxtBreadcrumb with the site's wrapper, and a generated page passes it a
  trail as its value. The library that looked the next pages up, the mixin
  that read a section's pages and the menu the store loaded by hand are
  gone. A media image is its display's image field, drawn by a DruxtField
  wrapper that renders the file with DruxtEntity.
- A signed-in editor's revision and diff are read from the URL before the
  page is, in a route middleware. A revision Drupal refuses falls back to
  the published page in the plugin that asks for revisions.
- druxt-layout-paragraphs is patched to read a field's paragraphs through
  the Druxt store, at the revision the page names, in place of a second
  request for the whole field.

- Drupal runs Canvas 1.13.0. The patch that kept each component's id for
  Canvas's editor, and the service alias Canvas Headless 1.12.0 needed, are
  gone: 1.13.0 does both itself.
- The frontend's Canvas Headless adapter runs on version 0.13 of Canvas's
  SDK. A Canvas page drawn from the site's components now arrives as a
  json-render document, which the adapter checks on the server and draws
  with the same markers for the editor.

### Removed

- `DOCS_SOURCE=markdown`, which read the authored sections from markdown in
  place of Drupal. Drupal has been the only source since the pages moved
  there.

### Fixed

- A stacked pull request runs the lint and test checks on GitHub. The
  workflows ran only for a pull request into `develop` or `main`, so one
  based on another pull request's branch reported no checks at all.

- A fresh install of the Drupal site from its config works again. Since
  Canvas Headless arrived, the install stopped because Canvas asked for a
  service that only the site's own module named, and that module is not
  installed yet at that point.
- A signed-in reader whose sign-in Drupal no longer accepts sees "Your
  sign-in has expired", with a 401, rather than "Page not found". A page
  their account may not read says so, with a 403. A page that doesn't exist
  is still a 404.
- A page Drupal no longer holds, such as one deleted since its path was
  looked up, is "Page not found" rather than an error page. An editor's
  version falls back to the published page only when Drupal refuses it or
  has none, so an outage is no longer shown as the published page.
- The page cache no longer keeps a page that sends `Cache-Control: no-store`
  or `private`, such as an editor's preview, and drops a copy it had. Before,
  it kept every page that answered 200.
- Code blocks colour `drush`, `ddev`, `lagoon` and `npx` as commands, as
  they did `composer` and `npm`, and a code paragraph can be PHP, so the
  `settings.php` block on the caching page is highlighted.
- A page Drupal serves keeps its own query string. DruxtRouter sent the
  page's URL to Drupal with its query, so Drupal looked up the `path` in the
  page's query instead. A playground link with a path to render answered
  "Page not found". The site's `druxt-router` patch sends the path alone, as
  the release after 0.32.1 does.
- A menu link to a page that became a Canvas page follows it. The rollout
  that moved `/mcp` to a Canvas page left its menu link on the archived
  documentation page, so the link went nowhere. The link now points at the
  Canvas page and keeps its query, fragment and options, and a rollout that
  already moved the page repoints the link once.

## [0.21.0] - 2026-11-24

### Changed

- The site runs on Druxt 0.25.2, every package at its release except
  druxt-router and druxt-breadcrumb, which had no changes, and axios 0.35.0,
  the version Druxt 0.25.2 asks for. The API reference and the package
  changelogs are generated from the 0.25.2 release commit.
- The views pages patch to druxt-views is rebuilt for 0.23.2. The
  troubleshooting page's search and area filters, and an issue opened at its
  own URL, work as before.
- Canvas's preview through the site is set up by one variable on Lagoon.
  With `CANVAS_SITE_URL` set on an environment, Drupal names the site as
  Canvas's headless frontend on every rollout, where a rollout used to
  remove it.
- The front page's Canvas page moves to the site's own components on the
  first rollout with `CANVAS_SITE_URL` set, so Canvas's editor shows it as
  the site draws it. An unsaved draft of the page is dropped.

### Fixed

- The front page renders whichever way its Canvas page can be drawn. With
  the preview on, a page built from Drupal's components was drawn as plain
  text, and with it off a page built from the site's components was not
  drawn. Each now falls back to a rendering that works.
- Canvas's editor shows the draft of a front page built from Drupal's
  components, and its sections can be selected. It shows them as Drupal's
  markup, without the site's styles.
- A rollout no longer stops when a workspace is editing a Canvas page. The
  page moves to the site's components inside that workspace, and the live
  page follows when it publishes. A page that does not validate is left as
  it is and logged.

## [0.20.2] - 2026-11-20

### Security

- PHP 8.3.37, through Lagoon's 26.11.4 images for PHP, the CLI and nginx. It
  fixes PHP's advisories of 19 November 2026, among them CVE-2026-129289
  (critical, a request smuggled to PHP-FPM over a reused connection).

## [0.20.1] - 2026-11-19

### Security

- Drupal core 11.4.13, for SA-CORE-2026-017 (critical, remote code execution
  through the installer) and SA-CORE-2026-018 (a gadget chain).

## [0.20.0] - 2026-11-16

### Added

- The front page as a Canvas page. When Drupal has a Canvas page at `/home`,
  the frontend renders `/` from it: the hero, the quickstart command, the
  features, the showcase and the modules are components an editor arranges
  and edits in Drupal Canvas. Without one, the front page is the built-in
  one. `/home` redirects to `/`, and Canvas's editor is reached through the
  site at `/canvas`.
- The quickstart command's commands and starter kits are set in Canvas, a
  line each.
- Editors can create, edit, delete and publish Canvas pages.
- Canvas's editor can preview through the site, off by default. With
  `CANVAS_SITE_URL` set and the site added under Headless frontends in
  Canvas, the editor shows a draft as the site renders it, and an editor
  places the Vue components under `nuxt/components/canvas`, which hold the
  front page's seven. It is experimental and needs Node 18 or later. A full
  editing session has only run on Node 24.

### Changed

- A live example in a docs page names its backend. It offered the
  playground's backend picker, and another backend could not show what the
  page was describing. The example's "Open in the playground" link is where a
  reader tries another backend.
- The hosted frontend is installed, built and served on Node 24, where it was
  Node 16. Canvas's preview through the site needs it. Local development and
  Storybook stay on Node 16.

### Fixed

- Code inside a text block is highlighted. A fenced code block in a page's
  markdown, such as one indented under a list item, rendered as plain text;
  it now gets the same highlighting as a code block of its own.
- The front page has no white band above the footer for a signed-in editor.
  The room the page keeps for the editor's bar is now in the footer.

## [0.19.0] - 2026-11-14

### Added

- Previews with a token. The frontend's preview consumer can now issue an
  editor's preview token, so the frame reads the preview without the editor's
  Drupal session on the frontend's site. The frontend registers its target
  with a token wherever it registers one. `DRUXT_NODE_PREVIEW_REGISTER_TOKEN`
  set to `false` turns the token off.
- Troubleshooting issues as content of their own. Each issue is a node with a
  title, an area, a one-line summary and its fix as Text and Code blocks, at
  its own URL under `/how-to/troubleshooting/`. The troubleshooting page lists
  them closed and grouped by area, with a search and an area filter that the
  URL carries. Opening an issue changes the URL and keeps the reader on the
  page, and a renamed issue's old URL redirects. The MCP server,
  `llms-full.txt` and the sitemap have an entry per issue.
- A workspace's review lists the troubleshooting issues it changed, beside
  its pages.

### Changed

- Consumer Node Preview 1.0.0-rc1, from a development snapshot. Preview
  tokens last 15 minutes, and go only to targets on the site's own frontend
  hosts and Cloudflare's quick tunnels. A registered target can carry its own
  expiry, and saving a target no longer signs editors out of open previews.
  A deploy hook adds the last seen column to stored preview targets, because
  the release's update adds only the expiry column.
- The frontend runs the released `@druxt-contrib/node-preview` 0.1.0, in place
  of a patched snapshot. It writes its preview target again every six hours,
  and on Lagoon leaves the target in place when it stops, so a rollout never
  removes the target the new frontend just wrote.
- The server closes Nuxt before it exits, so a frontend stopped off Lagoon
  removes its preview target.

### Fixed

- Every rollout reset the preview consumer to the client credentials grant
  alone, so a preview token target would have got an empty token after each
  deployment.

### Security

- Simple OAuth 6.1.4, for SA-CONTRIB-2026-296 (access bypass). The module
  signs editors in.
- Drupal core 11.4.12, which brings the Symfony 7.4.22 and 7.4.23 releases
  for their advisories in the HTTP foundation, the serializer and six other
  components.

## [0.18.0] - 2026-11-04

### Added

- An Umami mock backend in the playground, answered in the browser by
  `decoupled-drupal-mock` with no Drupal behind it. Every component but
  DruxtView renders on it, since the mock has only the first page of each view.
- A Live example paragraph type that puts a playground card in a docs page. The
  editor sets the card up on `/playground` and pastes its address in. It renders
  on the Umami mock unless the link names another of the site's backends, loads
  nothing until a reader scrolls to it, and starts with its props folded away.

### Changed

- The preview's Frontend picker groups its targets by consumer, from the latest
  Consumer Node Preview.

## [0.17.0] - 2026-11-03

### Added

- A banner that asks before Google Analytics runs, a Cookie settings link in the footer to
  change the answer, and a route for a privacy policy at `/privacy`.
- A workflow that publishes each new version of `server.json` to the MCP Registry.

### Changed

- The docs server is version 1.0.1. Its tools have titles, and its registry entry and
  server card have an icon.
- The site icon sits on a white tile, so its dark triangle stays visible on a dark search page.

### Fixed

- A page that exists only in a workspace no longer answers "page not found" to an editor
  once live has answered 404 for its path.

## [0.16.0] - 2026-11-02

### Added

- AI tools working in this repository connect to the Druxt docs server.
- A paragraph for the docs server's setup tabs, for a Drupal page at `/mcp` that
  shows how to connect an AI client, with a share card of its own.
- A server card at `/mcp/server-card` and an AI catalog at
  `/.well-known/ai-catalog.json`, so clients can discover the server.
- `server.json`, the docs server's entry for the MCP Registry.

## [0.15.0] - 2026-11-02

### Added

- A read-only MCP server at `/mcp`, so AI tools can search and read the docs.

### Fixed

- `llms-full.txt` no longer loses paragraphs whose references don't point to their
  current revision, which a workspace import can leave behind.

### Changed

- GA4 no longer counts a signed-in editor's browser, or one opted out with
  `?no-track=1`.

## [0.14.1] - 2026-11-01

### Fixed

- A shared changelog or API page shows its current card. Link previews are
  cached by image URL, and each card kept one URL across releases, so a
  changelog shared after a release still showed the version before. An API
  page's card URL now changes whenever what the card draws does. Authored
  pages keep a plain URL, because their cards are drawn only when the
  server starts.
- A changelog's description and card lead with its newest version again,
  as in `druxt-router 0.32.1, 2026-11-01`. The page read the version from
  text that @nuxt/content returns only when asked, so every changelog fell
  back to a generic description.

## [0.14.0] - 2026-11-01

### Added

- The frontend registers its own Consumer Node Preview target on Drupal
  when it starts, so no one keeps the target's URL in Drupal by hand. Every
  rollout makes the `druxtjs_org_preview` consumer and the
  `frontend_registrar` user it acts as, and sets the consumer's secret from
  `DRUXT_NODE_PREVIEW_CLIENT_SECRET`. Where that variable is unset, the
  target is set in `settings.lagoon.php` as before.
- A node preview can show the unsaved edit against the live page. A toggle
  at the top of the preview frame marks the changed title and paragraphs
  the way the editor bar's diff does on a saved page, and `?diff=1` starts
  it on. The `/jsonapi/diff-preview/node/{bundle}/{uuid}` resource behind
  it answers only the editor's own preview and is never cached.

### Changed

- The site runs on Druxt 0.25.1, every package at its release except
  druxt-breadcrumb, which had no changes. The API reference and the
  package changelogs are generated from the 0.25.1 release commit.
- `@druxt-contrib/node-preview` comes from npm at its first dev release in
  place of the vendored copy. A preview fetch that ends after the editor
  has left no longer seeds the store, and a layout that fails to load
  shows the preview in the current layout instead of an error page.
- The site runs vale 1.0.0. Inside a workspace, publishing an edit of a
  published page with a prose error saves it as a draft instead of
  refusing it, and the workspace publish stops on prose errors in
  `advise` mode too.

## [0.13.0] - 2026-10-23

### Added

- Drupal's content is kept on the Nuxt server. With Druxt's
  `cache.content` on, entities, collections, Views results and route
  lookups are held between renders as well as the index and menus, so a
  page already visited costs Drupal nothing until its lifetime runs out.
  Purge clears it on every save.
- The server renders the authored and generated pages before it takes the
  port, so the stored pages and Druxt's cache are full for the first
  visitor after a deployment. A clear from Drupal renders the authored
  pages again a few seconds later, so an edit shows on the next request.
  `DOCS_WARM`, `DOCS_WARM_DELAY` and `DOCS_WARM_TIMEOUT` control it.

### Changed

- The site runs on Druxt 0.25.0, every package at its release, and
  druxt-auth 0.5.1.
- The API reference is generated from the `druxt@0.25.0` tag by running
  docgen directly, since druxt.js no longer has a `build:docs` script.
  The authored markdown stays at the last commit that carried it.

### Fixed

- Lagoon's built-in Sync DB and Sync files tasks work. They run
  `drush sql-sync @<environment> @self` with the source environment's bare
  name, which Drush reads as an entry in `self.site.yml`, and the site had
  none, so the task stopped with "no alias record could be found". The file
  now names main, develop and staging-content, with the volatile tables
  copied as structure only, as the rollout does.

### Security

- Lagoon's 26.10.0 base images for PHP, the CLI, nginx and MariaDB, which
  carry the PHP releases that fix the critical vulnerability announced on
  2026-10-21.

## [0.12.3] - 2026-10-22

### Fixed

- Publishing a workspace on production no longer logs an error after the
  publish. Workspaces Deploy reports every publish and revert to its target
  environment, and production has none, so the report went to a relative URL
  the HTTP client refused. An environment with no target now uses the
  module's dummy export plugin, which reports nothing.
- A workspace whose publish was interrupted after its revisions went live
  can be deleted again. The interrupted publish left the workspace's
  tracking rows behind, and the delete refused to purge live revisions. A
  deploy hook drops every tracking row whose revision is already live.

## [0.12.2] - 2026-10-21

### Security

- Drupal core 11.4.11, for SA-CORE-2026-014 (remote code execution),
  SA-CORE-2026-015 and SA-CORE-2026-016 (cross-site scripting).
- Custom Formatters 4.2.1 for SA-CONTRIB-2026-225 (remote code execution),
  Gin 5.0.16 for SA-CONTRIB-2026-219 (cross-site scripting) and Simple
  OAuth 6.1.3 for SA-CONTRIB-2026-242 (access bypass).
- league/commonmark 2.10.4, which Markdown Easy renders with, for its
  raw HTML and table advisories.

## [0.12.1] - 2026-10-21

### Fixed

- The colon rule no longer flags a product name after a colon. The ai-tells
  rule says a proper noun may follow a colon but cannot tell one apart, so
  every "specified: Druxt builds" on the documentation pages was a warning,
  13 in all. The site now keeps its own copy of the rule with the product
  names it writes after a colon, installed beside the pinned package, and
  the content fields point their warning-level override at it.

## [0.12.0] - 2026-10-21

### Added

- Prose linting on documentation pages with the vale module, 1.0.0-beta1
  from drupal.org, under the same ai-tells rules the pipeline runs on
  markdown. Paragraphs of text, callouts and section lists opt in, and
  their Markdown format is linted as Markdown. A draft saves with its findings
  shown, and the save that publishes a page is refused on an error-level
  finding. The workspace publish check advises and does not block. The
  Lagoon images install the pinned Vale and its rules, and the site's
  config carries the module's Prose linting report.
- Node preview from consumer_node_preview 1.0.x-dev on drupal.org, pinned
  to a commit, and druxt-node-preview 85c1315. The preview bar keeps only
  "Back to content editing", the view mode select switches without a page
  reload, and a Layout select lists the layouts a target offers. The site
  adds a bare `preview` layout, the page alone with no header or
  navigation, which a preview opens on first. Consumer target URLs are
  absolute now.

### Fixed

- The Layout Paragraphs dialog forms save inside a workspace.
- A preview page the editor has left shows nothing instead of throwing,
  and a layout that fails to load still lets the preview load.
- A deploy hook installs the consumer preview layouts field on a database
  that lacks it, since the module's release does not include one.

## [0.11.1] - 2026-10-11

### Fixed

- A workspace deployed from another site imports its paragraphs' Layout
  Paragraphs placement again. Core exports a paragraph's behavior settings
  as the settings themselves rather than the stored string, then refuses that
  shape on import as unknown properties, so every paragraph in a layout was
  rejected. A site normalizer wraps the settings in their property again
  before core serializes them.
- Every documentation topic has the same UUID on every site, derived
  from its name as the section terms already were. The deploy hook created
  the topics by name, so each environment minted its own random UUID, and a
  page deployed from one site to another named a topic the target did not
  have. A deploy hook re-keys the existing terms once, and stops before any
  change when two topics share a name.
- A page deployed from another site keeps its paragraphs. Workspaces
  Deploy keeps an entity's id but gives each saved revision a new revision
  id, and the deployed page still named its paragraphs by the other site's
  revision ids, which on this site belonged to other paragraphs or to
  nothing. A reference whose revision is not one of its own target now
  takes the target's current revision when the entity is saved, in every
  translation.

## [0.11.0] - 2026-10-11

### Added

- Core Workspaces on the backend. A workspace holds changes to pages, their
  paragraphs, media, menu links and paths off live, and publishing it moves
  the whole set live at once, which is how a release or embargoed content
  waits. An `X-Druxt-Workspace` header chooses the workspace for a signed-in
  request that may view it. A reader's header is ignored, and a write naming
  a workspace it cannot have is refused rather than saved to live.
- Workspaces Extra on the backend, with its scheduler. A workspace can be
  published at a set time, which is how a release waits for its date, and an
  editor may schedule one. A published workspace is closed rather than left
  open, and a closed one can be rolled back. Drupal's toolbar switcher lists
  the recent workspaces only. The editor bar offers the open workspaces, and
  a request that names a closed one is refused on a write and answered from
  live on a read, as for a workspace the account cannot have. A new
  workspace's id is the UUID Workspaces Extra gives it, and the header, the
  cookie and the editor bar accept that form beside a machine name.
- A workspace can be deployed to another environment. Workspaces Deploy, from
  Workspaces Extra, exports a workspace's changed pages, paragraphs, media
  and files and posts them to another environment's Drupal, where they land
  in a workspace of the same name to be previewed and published there. The
  site proxies the deploy endpoints to its Drupal, so a target is named by
  its own URL in `WSE_DEPLOY_TARGET`, and the deploy pair shares
  `WSE_DEPLOY_KEY`, which signs every request. A patch has that key sign
  alone, so each environment keeps its own hash salt. Another patch makes the module's import read the upload type, the status and the
  workspace id from the request path, where its own HTTP export puts them;
  unpatched, every upload failed on a missing workspace id. Paragraphs are
  tracked by Workspaces again. Workspaces Extra had marked them ignored,
  which saved a paragraph edited in a workspace to live and left it out of
  a deploy, so the page that referenced it could not be imported.
- Staging environments, where content is reviewed before production. A `staging/`
  branch cut from `main` builds an environment that copies production once
  and then keeps its database, so a workspace deployed to it for review
  survives its own redeploys. `scripts/staging.sh` creates and removes one.
  A `release/` branch's environment keeps its database the same way, so a
  release is reviewed on a staging site of its own before it reaches
  production.
  A deploy to it is signed with the key local machines hold, and it deploys
  on to production with a key only the two of them hold: a patch lets an
  environment accept a key other than the one it signs with, so nothing a
  local machine holds reaches production directly.
- The editor bar reads the site in a chosen workspace, names it on every
  page, and the page diff compares it with live. Drupal's own screens follow
  the same choice, and switching in Drupal's toolbar is shared back.
- `/workspace` reviews the active workspace: a row per changed page, marked
  new or changed, with who changed it and when, and its diff against live or
  its form a click away. Search, status, section, author and order filters
  are counted and kept in the address, so Edit returns to the same list.
  Drupal's own overview of a workspace lists pages rather than every
  paragraph.
- A block's Edit opens that block's own dialog in the page's form. The bar
  names each block by its heading or opening words, steps to the previous or
  next block, and moves to another block on a click.
- Drupal's Preview button shows the unsaved page as this site renders it,
  through two modules this site runs ahead of their release.
  `consumer_node_preview`, carried in `drupal/web/modules/custom` from its
  commit `3c7ffcb`, is the preview screen with its Frontend, Drupal and
  JSON:API tabs, the width presets and a per-environment target, which
  `druxt_docs` provided until now. `@druxt-contrib/node-preview`, carried in
  `nuxt/vendor/druxt-node-preview` from its commit `349e45a`, adds
  `/druxt/node/preview`, which reads the preview document's path from the
  URL fragment, fetches it through the Druxt client with the editor's
  session and workspace, and renders the node through a site wrapper that
  gives it the page header and prose shell a saved page has. Each Lagoon
  environment points the tab at its own frontend, and the preview screen
  reaches Drupal through the site like the other editing screens.
- A section landing lists its pages from Drupal, not from its text: the
  `docs_section` view, read through JSON:API Views with the section as its
  argument, holds the published pages in weight then title order, so a new
  page appears as soon as it is published with a section. "Where to go next"
  at the end of a page is the page's own link field, in the editor's order: a
  page on this site is shown as it is now, title and description included,
  a generated page by its path and text, and a link off the site opens in a
  new tab. The first link is the page's Next, drawn large, the rest follow
  under "Also", and a page without links takes the next page in the docs
  menu. A deploy hook moved the hand-written lists of 35 pages and 4
  landings across once.
- A section landing lists its pages where the editor puts the "Pages in
  this section" block, in one of the view's two displays. Cards, grouped
  under the pages' topic headings, each page in its teaser view mode; or a
  numbered sequence, each page in its step view mode, which the tutorials
  use. The topic is a term on the page, and a deploy hook gave the how-to
  guides and the concepts theirs.
- The Nuxt server keeps the JSON:API index and the menus between server
  renders for as long as Drupal's page `max_age` allows, now set to 300
  seconds. A warm render of a documentation page no longer asks Drupal for
  the index and the three menus, four of its backend calls. The path lookup,
  the page and its blocks are still fetched per render. A request with an
  Authorization header or a session cookie never reads or writes that cache.
- A change to a display in Drupal shows without a rebuild. After a cache
  clear the Nuxt server regenerates a schema the first time a page needs it
  (`druxt.schema.refresh`), and the page cache leaves Druxt's own `/_druxt/`
  routes to Nuxt instead of storing them as pages.
- Purge clears that cache when content changes: `purge_queuer_coretags`
  queues the tags a save invalidates, the bundled HTTP purger sends one
  `POST /_druxt/cache/clear` per batch with the shared secret, and the
  late-runtime processor sends it after the response. The purger is exported
  with an empty secret and Lagoon's service address; `settings.lagoon.php`
  completes both from the environment.
- Drupal reads the cached normalizations of a JSON:API response in one query
  instead of one per resource, the change proposed in Drupal core issue
  3626255, carried as a vendored copy of its merge request plus the one-line
  service argument Drupal 11 needs for it. The collection behind the sitemap
  and `llms.txt` drops from 1250 queries to 77.
- A package's release notes page shares as its newest version. The share
  card leads with the version, dated and counted, and the first change of
  that release, and the page's description does the same, where both read
  "Release notes" alike before. A preview environment with its own name
  under the site's domain, `dev.druxtjs.org`, now advertises that name in
  its links and cards rather than its autogenerated route.
- Every response names the llms.txt that describes it, the way llmstxt.org
  v2 discovers one: a `Link` header with `rel="describedby"`, and the same
  link in each page's head.
- While a rollout replaces the database, the Drupal host answers with the
  same page the frontend shows as it starts, with the brand, a progress bar
  and a refresh every 15 seconds, instead of one line of text. The response
  is still a 503 with `Retry-After: 30`.

### Changed

- The Druxt packages follow npm's `dev` tag, the development release the
  druxt.js README describes, so the 0.25.0 work runs here before it is
  released. The footer badge names the version the documentation describes,
  `druxt` at the pinned commit, so a development release never shows there.
- The site no longer registers Druxt's components as synchronous imports
  itself. The modules register them that way now, so the hook that worked
  around the first-load refetch is gone.
- Drupal core 11.4.8, the security release. The two JSON:API patches apply
  to it unchanged.
- The admin theme is contrib Gin, replacing core's experimental Default
  Admin, with Gin Login for the sign-in page. On a phone the page form's top
  bar stacks the breadcrumb, the title and the actions instead of laying Save
  over the title, and the content listings no longer draw their header twice.
- The JSON:API tab on a page's edit screen opens through the site again, and
  its preview fills the screen: the iframe is pinned to the viewport inside
  the admin toolbar's edges, following the toolbar when it collapses or
  stands at the side, instead of sitting in a 600px box on the page.
- An API options table, Param, Type, Default and Description, re-flows from
  640px up: each row shows its three short facts on one line and the
  description on its own line beneath, so nothing leaves the page and a long
  default wraps in its column. The stacked layout below 640px stays. The
  content column is 46rem at most, so such a table used to scroll at every
  width with the whole Description column off to the right.

### Removed

- The markdown import. Production's database is the only copy of the
  content, so the importer, its migrations and the migrate modules, the IR
  builder and the content baseline and validation are gone, and the page type
  no longer carries `field_source_path`. A site with no database to copy
  starts empty, and `drush druxtjsorg:oauth-client` creates the frontend's consumer
  when there is none. `npm run docs:fetch` checks out the pinned druxt.js for
  the API reference. The migrate packages stay in `composer.json` until every
  database has imported their uninstall, since Drupal needs a module's code
  to uninstall it. A later change removes them.
- The Tome backup under `drupal/content` and `drupal/files`, an export of the
  content from before the database was its only copy, which nothing read.

### Fixed

- A database copied from before paragraphs were tracked by Workspaces gets
  the Workspace field installed on them by a deploy hook. Without it every
  revision query on a paragraph, which every page read makes, failed with
  "'workspace' not found", so a non-production environment answered 500 on
  every page. The site's hook that keeps paragraphs tracked now runs before
  core's, which reads the handler once and remembers the answer.
- Inside a workspace, JSON:API answered from live for a bearer token, served
  cached normalizations across workspaces, refused a second write to the same
  page, and on live showed editors a workspace's revision as the page's draft.
- The Operations button on Drupal's listings is drawn at one size. Claro
  renders it as its small dropbutton while Gin sizes the toggle and the
  label for its large one, so "Edit" sank to the bottom of the button, the
  toggle's edge hung below it, and a hover filled a box of the wrong shape.
  The button takes Gin's size, and a hover fills it to its rounded corners.
- A callout no longer draws a quote inside its box. The 67 callouts came
  from markdown pages, where a callout was a blockquote, and kept the
  marker, so the callout's green rule and tint held a second rule and a
  quote. A deploy hook took the marker out of each one, once, with its bold
  "Before you start" kept. On the site, that quote was the callout's only
  box, so the callout now draws the same box itself, with or without a
  quote inside. Drupal's own render of a callout no longer prints the
  type's label above the text either, as the site never did.
- Tab moves from the username field to the password field on the sign-in
  form. The "Forgot password?" link follows the password field in the page
  so a keyboard reaches it after the field it belongs to.
- `llms-full.txt` keeps its outline when a page shows a code fence. A Drupal
  code paragraph is fenced longer than any fence it contains, and the build
  refuses to write the file when a fence or raw-text element is left open,
  checked with the parser the site renders with.

## [0.10.0] - 2026-09-27

### Changed

- The database is the source of truth for the site's content and its indexes.
  The sitemap and the `llms` files are built from Drupal's pages merged with
  the generated reference pages, behind a time to live, so a page published in
  Drupal appears in both with no deployment. Before, both were built from a
  markdown corpus baked into the image at a pinned commit, so an authored
  page answered 200 to a reader while being absent from them, and a redeploy
  rebuilt them from the same pin. The API reference still comes from the pin.
- A non-production environment starts each rollout from a sanitised copy of
  production's database, then applies the branch's updates to it. Production
  syncs from nothing. Seeding from the pinned documentation is the last
  resort, for an environment with no database. `DOCS_SKIP_SYNC=1` keeps what
  an environment has.
- The frontend's build waits for the rollout to finish updating Drupal, not
  for the footer menu to have items, which an established site answers yes to
  throughout a rollout.

### Fixed

- A request with its own `Forwarded` header no longer answers 500.
  Drupal trusts only the `X-Forwarded` headers Lagoon's router sets, so a
  client-supplied `Forwarded` header is ignored rather than refused as
  conflicting. Production's log held 111 of these in a fortnight, every one a
  scanner probing WordPress paths that should have got a 404.
- A sanitised copy no longer carries production's signing secret. The private
  key that signs production's CSRF tokens and HMACs is replaced with a fresh
  one, the cron key is removed, and OAuth tokens are cleared with the
  sessions. A table that exists and will not clear stops the rollout rather
  than reading as "nothing to clear", and the rollout checks both the sessions
  and the OAuth token tables are empty before it lets the environment be used.
- Anonymous visitors to the CMS are sent to the frontend by `DRUXT_FRONTEND_URL`
  or the `nuxt` service's route. The previous match only ever found the
  autogenerated `*.amazee.io` host.
- The private-host lint strips every `GIT_*` variable before each git call.
  Run from the pre-commit hook, it inherited `GIT_DIR` and acted on the
  repository being committed rather than on its fixture, which on a submodule
  layout re-initialised the git directory and staged fixture files into the
  real index.

### Added

- The lint and test set runs on GitHub Actions on every push and pull request
  to `develop` and `main`, the same set the GitLab pipeline runs, so a pull
  request reports checks. Actions are pinned to commit SHAs, and
  `lint:yaml` runs actionlint over the workflows.

## [0.9.2] - 2026-09-17

### Fixed

- Every frame of `favicon.ico` keeps its transparency. The 48 pixel frame was
  written as a 256 colour image with the alpha channel dropped, so a browser
  that picked that size drew the logo on a solid block.

## [0.9.1] - 2026-09-17

### Fixed

- The origin the site advertises for itself is resolved at startup instead of
  read from `nuxt.config.js` at build time: the route for `druxtjs.org` wins
  over the other `LAGOON_ROUTES`, and production names `druxtjs.org` rather
  than Lagoon's autogenerated route when no custom route is listed. Canonical
  links, share cards, the sitemap, `llms.txt` and the Storybook link had all
  been advertising the autogenerated route whenever it was listed first.
- The production environment's autogenerated route sends
  `X-Robots-Tag: noindex, nofollow`, like every non-production environment.
- `www.druxtjs.org` redirects each path to the same path on the apex, in one
  hop, so an old path such as `/guide/getting-started` from the `www` host
  lands on its redirect target and not on a `www` canonical.
- Tables in the documentation mark their header cells with `scope`, for screen
  readers reading a row against its column.
- The analytics tag sends hits only from druxtjs.org and its subdomains, so
  the GA4 property counts the site's own traffic alone.

### Added

- A `favicon.ico` beside the PNG icon, for consumers that only request the
  legacy path.
- Structured data on every page: the organization and the website on all of
  them, a `TechArticle` for each document, and the breadcrumb a document sits
  under.

### Changed

- The hero screenshot on the front page is served as WebP, less than half the
  bytes of the PNG, with the PNG as the fallback.
- The stylesheet is extracted and served as one cached file instead of being
  inlined into every page's HTML. The theme is still set before it loads, so
  dark mode does not flash.

## [0.9.0] - 2026-09-13

This release is the relaunch of the site, what runs on Lagoon today, and
the first numbered version.

### Added

- The site runs on Lagoon as one environment, Drupal beside Nuxt. Nuxt
  serves pre-rendered pages first and renders the rest live, behind a
  starting page while the app builds; `?live=1` renders past the store.
  `docs/hosting.md` covers a deployment.
- A live component playground at `/playground`, and a "Try it" card on
  each module and component reference page. Every Druxt component renders
  against this site's Drupal, the Umami demo, or a reader's own Drupal,
  which the card probes for the modules each component needs. The props
  are the controls, the requests are listed, the markup can be copied, and
  the URL holds the card's state so it can be shared.
- `sitemap.xml`, `llms.txt` and `llms-full.txt`, written when the server
  starts, and share cards for every page.
- Form widgets for the playground's entity forms: text, number, options,
  radios and checkboxes, language, references, media, path and moderation.
- Redirects for the old guide and reference paths, and for the package
  subdomains.
- A Storybook service beside the site, with stories for the `dui`
  components and the ones Druxt writes from the backend. Production serves it
  at `storybook.druxtjs.org`; the footer and the playground link to the
  environment's own.

- `npm run setup` and `npm run dev`, which bring up the backend and the
  frontend together, with `npm run login` for a one-time login link and
  `npm run docs:generate` for the generated reference pages.
- A dev container for VS Code, Codespaces and DevPod, set up the way the demo
  site's is.
- A README for contributors, with the site's banner, and `docs/backend.md` for
  the importer, page history and previews.
- The Druxt repository standard. Committed git hooks and commitlint check every
  commit. cspell, markdownlint, Prettier, ESLint, yamllint and Vale check the
  files. The pipeline also checks that no AI tool is credited, and scans for
  secrets with gitleaks and a detection canary.
- Issue and merge request templates for GitLab and GitHub, `CONTRIBUTING.md`,
  `AGENTS.md`, a Renovate policy and a toolchain pinned in `.mise.toml`.
- Tests for the private-host lint.

### Changed

- Each page asks Drupal only for the fields its displays render, and each
  menu only for what a menu needs. The inline page state is about a fifth
  smaller.
- Druxt's components load with the page rather than as chunks, so the
  server-rendered markup hydrates instead of being rendered again.
- A request for a page in another letter case is redirected to the alias
  Drupal resolves; a query string other than `live=1` gets the stored page.
- The page footer no longer offers to edit the page in druxt.js. Pages are
  edited in Drupal, and the database is the source of truth.
- Module pages list their "Try it" and API reference sections in the table
  of contents. Component reference pages put the card after the reference.

- The root tooling runs on Node 16.20.1, the Node Nuxt 2 builds with, and
  `.nvmrc` is kept at the root only.
- A Drupal 11 backend replaces the Drupal 9 site. An importer seeds it from a
  pinned commit of the documentation in druxt.js, and saves each page's earlier
  versions as dated revisions.
- Drupal renders only administration. `default_admin` is the default theme, and
  the frontend reads the `druxtjs` theme's regions and blocks through the
  `druxtjs_org` consumer.

### Fixed

- Drupal media images render with the alt text set on their reference, not
  their filename as a heading.
- The page body no longer re-renders in the browser after hydration, and the
  docs menu is no longer fetched again on every page.
- The playground's controls are labelled, show their focus, and stay at 16
  px on tablets. Its backend reasons are text rather than a title attribute.

- The private-host lint read a private address written as an IPv4-mapped IPv6
  literal as a public one. It now reads the IPv4 address inside.

## History

Before numbered versions, this repository lived one life already. The original
site was never released or tagged, so its story is told here rather than under
a version it never had.

- **November 2020.** The repository was created as druxtjs.org's home, and
  held little more than its issue templates for almost a year.
- **October 2021.** The first site arrived (#3, merged as #4): a Drupal 9
  site with the Druxt module configured, DDEV and Gitpod for development,
  Tome for a databaseless build, and Lagoon files to deploy it. Modules,
  a theme, site settings, pathauto and the Articles content followed within
  the week. This is the site that served druxtjs.org until the relaunch.
- **March 2022.** The code of conduct, the project management files and the
  MIT license arrived (#5), with Gitpod and DDEV script fixes (#14, merged as
  #15), an update to Lagoon's foundry (#8, merged as #9), and the first of
  the Renovate dependency updates (#10, #11, #19).
- **April and May 2022.** Renovate kept the dependencies current (#20),
  with a DDEV MTU fix alongside, until the last update on 30 May 2022 (#23).
- **September 2026.** After four years standing still, the relaunch removed
  the Drupal 9 site and built what now runs: the Drupal 11 documentation
  backend, the Nuxt frontend, the playground, and the tooling described
  above.
