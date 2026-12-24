// GA4, as a plain gtag.js snippet: the Nuxt analytics modules need either
// Universal Analytics or Nuxt 3.
const { resolveOrigin, serviceRoute } = require('./server/backend')
const { serverMiddleware } = require('./server/isolation')

// The id is interpolated into an inline script, so check its shape first.
if (!/^G-[A-Z0-9]+$/.test(GA_MEASUREMENT_ID)) {
  throw new Error('GA_MEASUREMENT_ID must match G-[A-Z0-9]+')
}

// Lagoon sets this to 'production' for druxtjs.org itself and 'development'
// for preview builds, so previews never send hits to the real property.
const isProduction = process.env.LAGOON_ENVIRONMENT_TYPE === 'production'

// Routes generate:routeFailed reported; generate:done refuses to ship them.
const failedRoutes = []

import { SITE_NAME, SITE_DESCRIPTION, SITE_ORIGIN, docTypeExpression } from './lib/site'
import { GA_MEASUREMENT_ID, analyticsSnippet } from './lib/analytics'
import { sidebarSnippet } from './utils/sidebar'

/**
 * The version the badge names: `druxt` at the documentation's pinned commit,
 * from the docgen checkout locally (then the docs checkout, which can be
 * older) and from the file the image copies out of it.
 * The installed packages may be a development release, which the badge never
 * says. Hidden when neither is here.
 */
// The druxt.js checkout the API reference comes from. The container holds a
// copy beside /app; a tree without one links the source at HEAD.
const docsSource = (() => {
  try {
    return require('../docs-source.json')
  } catch (e) {
    return {}
  }
})()
const druxtVersion = [
  '.pinned-druxt.json',
  '../.docs-api/packages/druxt/package.json',
  '../.docs-source/packages/druxt/package.json',
].reduce(
  (found, file) => {
    if (found) return found
    try {
      return (
        JSON.parse(require('fs').readFileSync(require('path').join(__dirname, file), 'utf8'))
          .version || null
      )
    } catch (e) {
      return null
    }
  },
  null
)

/** The Drupal backend Druxt reads, and proxies onto this origin. */
const DRUXT_BASE_URL = process.env.DRUXT_BASE_URL || 'http://127.0.0.1:8899'

/** The consumer this site is to Drupal: its decoupled settings and its OAuth client. */
const CONSUMER_ID = process.env.DRUXT_CONSUMER_ID || 'druxtjs_org'

/**
 * Editor sign-in: druxt-auth's password grant, with a Drupal session opened
 * alongside it. A session left open in the browser is ended through
 * drupal/logout_token's route. The scopes are every role an editor might
 * hold: a token carries only those the account also has.
 */
// `druxt.proxy.api` below is what turns the module's own proxy entries on: it
// takes `/user/login`, `/user/logout` and `/user/password` for POST alone, and
// `/oauth/authorize` and `/oauth/userinfo` whole, so the site lists none of
// them itself.
const OAUTH_CLIENT = {
  clientId: CONSUMER_ID,
  scope: ['editor', 'contributor', 'administrator'],
  // The module's sign-in page, which the site's DruxtAuthLogin wrapper
  // draws. Not at the default `/user/login`: that is Drupal's, proxied whole
  // below.
  login: '/login',
  // The password grant issues a token and nothing else, and this site's
  // editing is Drupal's own forms proxied onto this origin, which need a
  // Drupal session. With this on, the credentials open one through the
  // proxied login before the grant, and signing out ends both.
  passwordSession: true,
}
const OAUTH_STRATEGY = { endpoints: { logoutToken: '/session/logout/token' } }

// Drupal's login, its editing screens and their assets, served on this origin
// so an editor's session is first party. The same test tells the page cache
// in server/start.js which requests are Drupal's, so none of them is stored.
const { shouldProxy } = require('./modules/druxt-admin/proxy')
const { PROFILE_PATH, isProfilePath } = require('./lib/profile-path')

export default {
  // Pages render live from Drupal. In production, server/start.js serves
  // pre-rendered copies first and falls back to live rendering.
  target: 'server',

  publicRuntimeConfig: {
    druxtVersion,
    // The druxt.js commit the API reference is generated from: where its
    // source links point, so they never depend on a branch name.
    druxtSourceRef: docsSource.docgenRef || docsSource.ref || 'HEAD',
    // The environment's Storybook, when it has one: linked from the footer and the playground.
    storybookUrl:
      serviceRoute(process.env.LAGOON_ROUTES, 'storybook') ||
      process.env.STORYBOOK_URL ||
      (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3030'),
  },

  head: {
    titleTemplate: '%s - DruxtJS',
    htmlAttrs: { lang: 'en' },
    meta: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { hid: 'description', name: 'description', content: '' },
      { name: 'format-detection', content: 'telephone=no' },
    ],
    // static/ ships icon.png, from which @nuxtjs/pwa generates the rest of
    // the icon set, and favicon.ico for the consumers that ask for one by
    // name.
    // llmstxt.org v2 discovery: the llms.txt that describes this page. The
    // server sends the same link as a header on every response.
    link: [
      { rel: 'icon', type: 'image/png', href: '/icon.png' },
      { hid: 'llms', rel: 'describedby', type: 'text/plain', href: '/llms.txt' },
    ],
    script: [
      // Sets data-theme before first paint, from the stored or OS preference.
      // plugins/color-mode-theme.client.js keeps it in sync after that.
      {
        hid: 'druxt-theme-init',
        innerHTML:
          "(function(){try{var k='druxt-color-mode';var p=localStorage.getItem(k)||'system';var v=p==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p;document.documentElement.setAttribute('data-theme',v)}catch(e){}})()",
        pbody: true,
      },
      // Sets data-sidebar before first paint, from the reader's stored choice.
      // The server sends the sidebar expanded to everyone, and the styles in
      // components/app/Sidebar.vue collapse it from the attribute.
      {
        hid: 'druxt-sidebar-init',
        innerHTML: sidebarSnippet(),
        pbody: true,
      },
      // vue-meta re-runs this script on every client-side navigation, so each
      // page re-fires gtag('config'); adding a page_view plugin double-counts.
      // The hostname gate keeps Lagoon's own routes out of the property: they
      // pass the environment check, but they are not the site.
      // The opt-out keeps the people working on the site out of it too, and
      // nothing loads from Google until the reader allows it.
      ...(isProduction
        ? [
            {
              hid: 'ga-init',
              innerHTML: analyticsSnippet(GA_MEASUREMENT_ID, docTypeExpression()),
            },
          ]
        : []),
    ],
    __dangerouslyDisableSanitizersByTagID: {
      'druxt-theme-init': ['innerHTML'],
      'druxt-sidebar-init': ['innerHTML'],
      ...(isProduction ? { 'ga-init': ['innerHTML'] } : {}),
    },
  },

  css: ['~/assets/css/app.css', '~/assets/css/code.css'],
  // Read by server/start.js: a request Drupal answers is never stored. A
  // profile is this site's page and still never stored, because what it shows
  // depends on who is reading it.
  docsPassThrough: (path) => shouldProxy(path) || isProfilePath(path),

  plugins: [
    // The site's own token recovery is gone: druxt-auth ships one, and it is
    // the better of the two. It runs on the server render as well, where this
    // one never did, and it refuses to replay a request bound for another
    // host, where this one would have resent the Drupal token. Running both
    // meant two interceptors retried the same failure, which was measurable:
    // a foreign 401 was replayed twice with the token attached, and once with
    // only the module's.
    '~/plugins/entity-operations.js',
    '~/plugins/color-mode-theme.client.js',
    '~/plugins/analytics.client.js',
    '~/plugins/chunk-reload.client.js',
    '~/plugins/content-links.client.js',
    '~/plugins/mermaid.client.js',
    // After the Druxt and auth plugins the modules add: it wraps the client.
    '~/plugins/working-copy.js',
    // Also after the Druxt and auth plugins: it adds to the client they share.
    '~/plugins/workspace.js',
  ],
  components: true,
  // Mirrors the SITE_ORIGIN override into the client bundle so hydration
  // recomputes the same absolute URLs the generated HTML carries.
  env: {
    SITE_ORIGIN,
  },

  buildModules: [
    '@nuxtjs/pwa',
    '@nuxtjs/tailwindcss',
    // Dark mode: follows the OS by default, remembers an explicit choice.
    '@nuxtjs/color-mode',
  ],

  // classSuffix: '' makes the class color-mode sets match the daisyUI theme
  // names in tailwind.config.js.
  colorMode: {
    preference: 'system',
    fallback: 'light',
    classSuffix: '',
    storageKey: 'druxt-color-mode',
  },

  pwa: {
    // No service worker: a cached docs site serves stale pages. enabled: false
    // also ships a worker that unregisters any already installed.
    workbox: {
      enabled: false,
    },

    // utils/seo.js owns every og:* and twitter:* tag, so @nuxtjs/pwa's own
    // share tags are turned off here. Its manifest and icons are still used.
    meta: {
      // Otherwise @nuxtjs/pwa names the app from package.json.
      name: SITE_NAME,
      description: SITE_DESCRIPTION,

      ogTitle: false,
      ogDescription: false,
      ogImage: false,
      ogUrl: false,
      twitterCard: false,
      twitterSite: false,
      twitterCreator: false,
    },

    manifest: {
      name: SITE_NAME,
      short_name: SITE_NAME,
      description: SITE_DESCRIPTION,
    },
  },

  // Cross-origin isolation for the pages that run a demo, for the development
  // server and for the live render; the page cache's handler sends it on a
  // stored copy. Storybook mounts this list too, so it gets none.
  serverMiddleware: serverMiddleware(),

  modules: [
    // Canvas's editor previews through this site. On when CANVAS_SITE_URL is set.
    '~/modules/canvas-headless',
    '@nuxt/content',
    'druxt',
    'druxt-router/nuxt',
    'druxt-schema',
    'druxt-entity',
    'druxt-layout-paragraphs',
    'druxt-menu',
    'druxt-blocks',
    'druxt-views',
    'druxt-breadcrumb',
    // Drupal's Preview button renders the unsaved page here, at
    // /druxt/node/preview, from the JSON:API Node Preview document it is
    // handed in the URL fragment.
    '@druxt-contrib/node-preview',
    // Every core module, so the playground can render every component. Its
    // layout is only added to a site without one.
    'druxt-site',
    // Editor sign-in.
    ['druxt-auth', OAUTH_CLIENT],
    // The revision diff: registers `v-diff`, which marks a changed field in place.
    '@druxt-contrib/diff',
    // A Drupal user, by uuid, by the number a path carries, or whoever is
    // signed in. The profile pages use it.
    '@druxt-contrib/user',
    // Drupal Canvas pages: each Canvas component renders through a wrapper
    // in components/druxt/canvas, and a page renders at its own path.
    '@druxt-contrib/canvas',
    // The consumer's decoupled settings and theme manifest, baked in at build.
    // A copy of the unreleased @druxt-contrib/decoupled-settings module.
    '~/modules/decoupled-settings',
  ],

  decoupledSettings: {
    consumerId: CONSUMER_ID,
    // Each page sets its own title and description.
    applyHead: false,
  },

  druxt: {
    baseUrl: DRUXT_BASE_URL,
    // JSON:API, path lookups and files are served on this origin.
    proxy: { api: true, files: true },
    // A path no page in pages/ claims goes to DruxtRouter's catch-all route,
    // which resolves it through Drupal: a page, a redirect, or Drupal's 403
    // or 404. The generated reference pages are the pages/ overrides.
    router: { wildcard: true },
    // A preview document carries the page's paragraphs; the include adds the
    // media an image paragraph refers to and its file, so the preview renders
    // them from the one request. The layouts are the ones a preview's Layout
    // picker may switch the frame to: the page alone, which a preview opens
    // on, or the site's own.
    nodePreview: {
      // Keyed by type: JSON:API refuses an include path a previewed type lacks.
      include: { 'node--doc_page': ['field_content.field_media', 'field_content.field_media.field_media_image'] },
      layouts: ['preview', 'default'],
      // The frontend adds its own preview target to the druxtjs_org_preview
      // consumer when it starts, so no one keeps a URL in Drupal by hand.
      // Only where the consumer's secret is set: settings.lagoon.php keeps
      // its own target everywhere else, and leaves it out here.
      // On Lagoon the target stays when the server stops: a rollout stops
      // the old pod after the new one has registered the same target, so
      // removing it would leave Drupal with none until the next heartbeat.
      // The target carries an editor's preview token, so the frame needs no
      // Drupal session on the frontend's site. DRUXT_NODE_PREVIEW_REGISTER_TOKEN
      // set to false turns that off.
      register: process.env.DRUXT_NODE_PREVIEW_CLIENT_SECRET
        ? {
            url: resolveOrigin(process.env),
            consumer: 'druxtjs_org_preview',
            token: true,
            cleanup: process.env.LAGOON_ENVIRONMENT_TYPE ? false : undefined,
          }
        : false,
    },
    // Menus ask for the fields a menu needs, not every attribute of a link.
    menu: { jsonApiMenuItems: true, query: { requiredOnly: true } },
    // No deprecated default field components: fields render through
    // DruxtField's item slots and this site's own wrappers. Each entity is
    // asked for the fields its display renders, from the generated schema.
    entity: { components: { fields: false }, query: { schema: true } },
    // Display schemas, view and form, for what this site renders. Generated
    // when the app builds, then again on the server after each cache clear.
    schema: {
      filter: ['node--doc_page--.*', 'node--docs_issue--.*', 'paragraph--docs_.*', 'media--image--.*'],
      refresh: true,
    },
    // The JSON:API index and the menus are the same for every anonymous reader,
    // so they are held between server requests rather than fetched per render.
    // Drupal's Cache-Control decides how long, which is why system.performance
    // sets a page max_age: at 0 it answers "no-cache, private" and nothing is
    // stored. A request carrying an Authorization header or a session cookie
    // never reads or writes this cache, so an editor's page is never shared.
    //
    // The secret turns on POST /_druxt/cache/clear, which Drupal calls when
    // content changes so a publish does not wait out the max_age. Each Nuxt
    // process keeps its own cache, so every process has to be told.
    //
    // sessionCookie is stated rather than left to the default because the
    // default fails open: a session cookie whose name it does not match is read
    // as anonymous, and the response is then cached for everyone. Axios forwards
    // the visitor's headers on a server render, so whatever cookie the backend
    // authenticates with arrives here and has to be recognised. If anything in
    // front of Drupal ever renames it, this pattern is what has to change.
    cache: {
      secret: process.env.DRUXT_CACHE_SECRET,
      sessionCookie: 'S?SESS[0-9a-f]+',
      // Entities, collections, Views results and route lookups as well,
      // cleared by Purge on every save.
      content: true,
    },
  },

  // Before any page: an editor's URL names the revision the page is read at,
  // and a Canvas page's layout is read for the grid the site draws it in.
  router: { middleware: ['editor-view', 'page-layout'] },

  // @nuxtjs/auth-next: a signed-in editor is sent back to the page they
  // started from, or home. The sign-in and callback pages are druxt-auth's.
  auth: {
    redirect: { logout: '/', home: '/' },
    strategies: { 'drupal-password': OAUTH_STRATEGY },
  },

  // changeOrigin: false keeps the browser's host, so Drupal's JSON:API links
  // point at this origin. Registered before Druxt's own proxy entries. The
  // two OAuth endpoints the browser calls are here too: the proxy module
  // reads this list before druxt-auth adds its own entry.
  proxy: [
    ...[
      '/jsonapi',
      '/router/translate-path',
      '/sites/default/files',
      // druxt-auth registers these itself from `druxt.proxy.api`, but its
      // entries do not survive in this app's module order: `/oauth/authorize`
      // answered 404 here while its own token middleware worked. Listed until
      // that is understood, because a missing userinfo proxy fails the
      // sign-in after the token is already issued.
      '/oauth/authorize',
      '/oauth/userinfo',
      '/oauth/token',
      '/oauth/revoke',
      '/druxt-docs',
    ].map((context) => [
      context,
      { target: DRUXT_BASE_URL, changeOrigin: false },
    ]),
    // Drupal's login and editing screens, for an editor. The Host is kept, so
    // Drupal builds its links and redirects for this origin, and its session
    // cookie is made this origin's: no Domain, and Secure only over HTTPS,
    // where a browser will store it.
    [
      (pathname) => shouldProxy(pathname, { except: [PROFILE_PATH] }),
      {
        target: DRUXT_BASE_URL,
        changeOrigin: false,
        cookieDomainRewrite: '',
        onProxyRes: (proxyRes, req) => {
          const https = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || req.socket.encrypted
          const cookies = proxyRes.headers['set-cookie']
          if (https || !cookies) return
          proxyRes.headers['set-cookie'] = cookies.map((cookie) => cookie.replace(/;\s*secure/gi, ''))
        },
      },
    ],
    // The Umami demo backend, for the live component examples. Proxied so the
    // browser stays on this origin and Umami's CORS allowlist never applies.
    [
      '/umami',
      {
        target: 'https://api.umami.demo.druxtjs.org',
        pathRewrite: { '^/umami': '' },
        changeOrigin: true,
        // Another origin's backend gets no first-party credentials: this
        // site's cookies and Authorization headers stay on this origin.
        onProxyReq: (proxyReq) => {
          proxyReq.removeHeader('cookie')
          proxyReq.removeHeader('authorization')
          proxyReq.removeHeader('x-druxt-workspace')
        },
      },
    ],
  ],

  content: {
    markdown: {
      // Anchors are what components/app/Toc.vue scroll-spies against.
      // Token colours come from assets/css/code.css, not a Prism theme.
      prism: { theme: false },
      // The release notes name `druxt@0.24.0`, which GFM would link as mail.
      remarkPlugins: ['~/lib/remark-package-versions.js'],
    },
  },

  generate: {
    /**
     * Every content route, given to the generator explicitly.
     *
     * Nuxt's crawler cannot reach the API pages, which AppApiIndex lists client side.
     *
     * @returns {string[]} Route paths to generate.
     */
    routes() {
      const path = require('path')
      const { readContent } = require('./lib/content-index')
      return readContent(path.join(__dirname, 'content')).map((doc) => doc.route)
    },
  },

  hooks: {
    /**
     * Writes the mocks into static/, for the playground's in-browser
     * backends. A child process, because the presets are ES modules.
     *
     * @param {object} builder - The Nuxt builder.
     */
    'build:before'(builder) {
      const path = require('path')
      const { execFileSync } = require('child_process')
      const { rootDir, dir } = builder.nuxt.options
      execFileSync(process.execPath, [path.join(rootDir, 'scripts/mock-dump.mjs'), path.join(rootDir, dir.static)], { stdio: 'inherit' })
    },

    /**
     * Collects routes whose generation failed, so the build can refuse to ship them.
     *
     * @param {object} failure - The failed route.
     * @param {string} failure.route - The route path.
     */
    'generate:routeFailed'({ route }) {
      failedRoutes.push(route)
    },

    /**
     * Write the machine-readable indexes into the static export.
     *
     * Runs on `generate:done`, against the same content the pages were generated from.
     *
     * @param {object} generator - The Nuxt generator instance.
     * @param {object[]} errors - Handled route failures the generator collected.
     */
    async 'generate:done'(generator, errors) {
      // Checked first, so a rejected build leaves no sitemap describing pages
      // it refused to ship. `errors` holds routes that rendered the error page.
      const handled = (errors || []).map((e) => e.route)
      const failed = [...new Set([...failedRoutes, ...handled])]
      if (failed.length) {
        throw new Error(
          'Refusing to ship ' +
            failed.length +
            ' route(s) that failed to generate: ' +
            failed.join(', ')
        )
      }

      const fs = require('fs')
      const path = require('path')
      const { execFileSync } = require('child_process')
      const { readContent } = require('./lib/content-index')
      const { buildLlmsTxt } = require('./lib/llms-txt')
      const { buildSitemap } = require('./lib/sitemap')
      const { buildLlmsFullTxt, outlineProblems } = require('./lib/llms-full-txt')

      const { srcDir, generate } = generator.nuxt.options
      const docs = readContent(path.join(srcDir, 'content'))

      // Readers split this file by heading, so a page that leaves a fence
      // open would mis-attribute every section after it.
      const llmsFullTxt = buildLlmsFullTxt(docs)
      const problems = outlineProblems(docs, llmsFullTxt)
      if (problems.length) {
        throw new Error('Refusing to ship llms-full.txt with a broken outline: ' + problems.join('; '))
      }

      await fs.promises.writeFile(path.join(generate.dir, 'llms.txt'), buildLlmsTxt(docs))
      await fs.promises.writeFile(path.join(generate.dir, 'llms-full.txt'), llmsFullTxt)
      await fs.promises.writeFile(path.join(generate.dir, 'sitemap.xml'), buildSitemap(docs))

      // A child process, not a require: satori and resvg crash under the esm
      // config loader's patched module system.
      const cards = execFileSync(
        process.execPath,
        [
          path.join(srcDir, 'scripts', 'og-render.js'),
          path.join(srcDir, 'content'),
          path.join(srcDir, 'assets', 'fonts'),
          path.join(generate.dir, 'og'),
        ],
        { stdio: ['ignore', 'pipe', 'inherit'] }
      )
        .toString()
        .trim()

      console.log(
        'SEO: wrote llms.txt, llms-full.txt, sitemap.xml and ' +
          cards +
          ' share cards for ' +
          docs.length +
          ' documents'
      )
    },
  },

  // One hashed stylesheet the browser caches across visits, instead of CSS
  // inlined into every page's HTML on every request. The theme-init script
  // still sets the color scheme before this loads, so dark mode doesn't flash.
  // The mock declares its entry in `exports` alone, which webpack 4 does not read.
  alias: {
    'decoupled-drupal-mock$': require('path').join(__dirname, 'node_modules/decoupled-drupal-mock/dist/index.js'),
  },
  build: {
    extractCSS: true,
    // Its dist is ES2020, which webpack 4 does not parse.
    transpile: ['decoupled-drupal-mock'],
  },
  telemetry: true,

  storybook: {
    stories: [
      '~/components/**/*.stories.js',
      '~/layouts/**/*.stories.js',
      '~/pages/**/*.stories.js',
    ],
  },
}
