/**
 * Pre-rendered pages, served ahead of live rendering.
 *
 * Pages render into a directory of HTML files, as `nuxt generate` writes
 * them, each beside its brotli and gzip copies. A stored page is served from
 * its file, and one older than the time to live is served while a fresh copy
 * renders behind it. A page that is not stored yet renders live, and is
 * stored once it has answered 200.
 */
const { isMcpRequest } = require('./docs-mcp')
const { redirectFor } = require('./redirects')
const { hasAuthCookie } = require('druxt-auth')
const { hasEditorHint } = require('../lib/entity-operations')
const { isolationHeaders } = require('./isolation')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

/** Paths the frontend serves that are not pages: its assets, its APIs and Drupal's. */
const NOT_PAGES = /^\/(_nuxt|_content|_decoupled|_druxt|__webpack_hmr|jsonapi|oauth|router|sites)(\/|$)/
const ASSET = /\.(js|mjs|css|map|json|xml|txt|ico|png|jpe?g|gif|svg|webp|avif|woff2?|ttf|webmanifest|pdf)$/i
const LINK = /href="(\/[^"#?]*)/g

/** Sent with every response. Framing is left alone, because Drupal's preview frames the site. */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

/**
 * The llms.txt that describes every page, as llmstxt.org v2 discovers it: a
 * `describedby` link, sent as a header so a non-HTML response carries it too.
 * nuxt.config.js puts the same link in every page's head.
 */
const LLMS_LINK = '</llms.txt>; rel="describedby"; type="text/plain"'

/** The compressed copies stored beside each page, in order of preference. */
const ENCODINGS = [
  {
    suffix: '.br',
    encoding: 'br',
    compress: (html) => zlib.brotliCompressSync(html, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }),
  },
  { suffix: '.gz', encoding: 'gzip', compress: (html) => zlib.gzipSync(html, { level: 9 }) },
]

/** Whether an Accept-Encoding header allows an encoding: named, with a quality above zero. */
const accepts = (accept, encoding) =>
  String(accept || '')
    .split(',')
    .some((part) => {
      const [name, ...params] = part.split(';').map((s) => s.trim())
      const q = params.find((param) => param.startsWith('q='))
      return name === encoding && (!q || Number(q.slice(2)) > 0)
    })

/**
 * Whether a request asks for a page rather than an asset or an API.
 *
 * @param {string} method - The request method.
 * @param {string} pathname - The request path.
 * @returns {boolean} True for a GET or HEAD of a page path.
 */
const isPage = (method, pathname) =>
  (method === 'GET' || method === 'HEAD') && !ASSET.test(pathname) && !NOT_PAGES.test(pathname)

/**
 * Whether a response asks every cache not to keep it.
 *
 * A page that sends `Cache-Control: no-store` or `private`, such as an
 * editor's preview, is never stored, so the store keeps only pages any
 * reader may be given.
 *
 * @param {string|string[]|number|undefined} cacheControl - The response's Cache-Control header.
 * @returns {boolean} True when the page must not be stored.
 */
const forbidsStore = (cacheControl) =>
  /(^|[\s,])(no-store|private)(?=$|[\s,=])/i.test([].concat(cacheControl || []).join(','))

/**
 * Renders a page for the store, with the headers the page sets.
 *
 * Nuxt's renderRoute has no response, so a page that sets a header while
 * it renders, as it does live, gives it to this stand-in instead, and the
 * store learns whether it may keep the page. The stand-in takes the
 * redirect a page writes and sends nothing anywhere.
 *
 * @param {Function} renderRoute - Nuxt's `renderRoute(route, context)`.
 * @returns {Function} `(route) => { html, error, redirected, cacheControl }`.
 */
const renderForStore = (renderRoute) => async (route) => {
  const headers = new Map()
  const res = {
    statusCode: 200,
    headersSent: false,
    setHeader: (name, value) => headers.set(String(name).toLowerCase(), value),
    getHeader: (name) => headers.get(String(name).toLowerCase()),
    hasHeader: (name) => headers.has(String(name).toLowerCase()),
    removeHeader: (name) => headers.delete(String(name).toLowerCase()),
    writeHead(status, values = {}) {
      this.statusCode = status
      for (const [name, value] of Object.entries(values)) this.setHeader(name, value)
      return this
    },
    end() {},
    on() {},
    once() {},
  }
  const result = await renderRoute(route, { res })
  return result && { ...result, cacheControl: headers.get('cache-control') }
}

/**
 * A directory of rendered pages.
 *
 * @param {object} options - Options.
 * @param {string} options.dir - Where the HTML files go.
 * @param {number} options.ttl - Milliseconds before a stored page renders again.
 * @param {Function} options.render - Renders a path to `{ html, error, redirected, cacheControl }`.
 * @param {Function} [options.log] - Logs a line.
 * @returns {{ read: Function, store: Function, fileFor: Function }} The cache.
 */
const createPageCache = ({ dir, ttl, render, log = () => {} }) => {
  const root = path.resolve(dir)
  const pending = new Map()

  const fileFor = (pathname) => {
    const file = path.resolve(root, `.${pathname}`, 'index.html')
    return file.startsWith(root + path.sep) ? file : null
  }

  const write = async (file, body) => {
    const partial = `${file}.${process.pid}.partial`
    await fs.promises.writeFile(partial, body)
    await fs.promises.rename(partial, file)
  }

  /**
   * A stored page, in the best encoding the client accepts.
   *
   * @param {string} pathname - The page path.
   * @param {string} [accept] - The request's Accept-Encoding header.
   * @returns {Promise<object|null>} `{ body, encoding, modified, stale }`, or null.
   */
  const read = async (pathname, accept = '') => {
    const file = fileFor(pathname)
    if (!file) return null
    const choices = [...ENCODINGS.filter((e) => accepts(accept, e.encoding)), { suffix: '', encoding: null }]
    for (const { suffix, encoding } of choices) {
      try {
        const [body, stats] = await Promise.all([fs.promises.readFile(file + suffix), fs.promises.stat(file + suffix)])
        // Floored: a file written this millisecond carries a fractional time
        // that would otherwise read as newer than the clock.
        const age = Date.now() - Math.floor(stats.mtimeMs)
        return { body, encoding, modified: stats.mtime, stale: age >= ttl }
      } catch (e) {
        // This copy is missing: try the next.
      }
    }
    return null
  }

  const store = (pathname) => {
    if (pending.has(pathname)) return pending.get(pathname)
    const job = (async () => {
      const file = fileFor(pathname)
      if (!file) return null
      const { html, error, redirected, cacheControl } = (await render(pathname)) || {}
      const kept = !forbidsStore(cacheControl)
      if (!html || error || redirected || !kept) {
        // Gone, moved or not to be kept: the next request renders live. A
        // server error says nothing about the page, so its last copy stays.
        const reason = error ? error.statusCode || 'error' : redirected ? 'redirect' : !kept ? 'no-store' : 'empty'
        log(`cache: ${pathname} not stored: ${reason}`)
        if (error && error.statusCode >= 500) return null
        await Promise.all(['', ...ENCODINGS.map((e) => e.suffix)].map((s) => fs.promises.rm(file + s, { force: true })))
        return null
      }
      await fs.promises.mkdir(path.dirname(file), { recursive: true })
      for (const { suffix, compress } of ENCODINGS) await write(file + suffix, compress(html))
      await write(file, html)
      return html
    })()
      .catch((e) => {
        log(`cache: ${pathname} did not render: ${e.message}`)
        return null
      })
      .finally(() => pending.delete(pathname))
    pending.set(pathname, job)
    return job
  }

  return { read, store, fileFor }
}

/**
 * Render and store every page reachable from the seeds by links.
 *
 * @param {object} options - Options.
 * @param {string[]} options.seeds - Paths to start from.
 * @param {Function} options.store - The cache's store.
 * @param {number} [options.concurrency] - Pages rendering at once.
 * @param {number} [options.limit] - Most pages to visit.
 * @returns {Promise<{ stored: number, visited: number }>} What it did.
 */
const crawl = async ({ seeds, store, concurrency = 2, limit = 5000 }) => {
  const seen = new Set()
  const queue = []
  const add = (pathname) => {
    const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    if (seen.size < limit && !seen.has(clean) && isPage('GET', clean)) {
      seen.add(clean)
      queue.push(clean)
    }
  }
  seeds.forEach(add)
  let stored = 0
  const worker = async () => {
    while (queue.length) {
      const html = await store(queue.shift())
      if (!html) continue
      stored += 1
      for (const match of html.matchAll(LINK)) add(match[1])
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  return { stored, visited: seen.size }
}

/**
 * Query keys that make a page another page, by the path they belong to.
 *
 * The troubleshooting list keeps its area in the URL, and DruxtView keeps
 * the view's exposed filters there as `filter[identifier]`, the filters
 * utils/issues.js names. So a shared filtered list shows
 * what was shared. A link made before each issue had a page of its own can
 * carry them on an issue's URL too, so this covers the paths below it.
 */
const LIVE_QUERY = {
  '/how-to/troubleshooting': ['area', 'filter[area]', 'filter[q]'],
}

/**
 * The layouts a `layout` query may name, as modules/canvas-headless/layout.js
 * reads them. The stored page has the layout a plain request gets, so a
 * request that picks one is rendered for it.
 */
const LAYOUTS = ['page', 'site']

/**
 * Whether a page is framed. A framed page may stand alone, without the site
 * around it, as modules/canvas-headless/layout.js decides from the request,
 * and the stored page always has the site around it.
 *
 * @param {object} headers - The request's headers.
 * @returns {boolean} True to render it live.
 */
const framed = (headers) => headers['sec-fetch-dest'] === 'iframe'

/**
 * Whether a request's query string names a page the store does not hold.
 *
 * Such a page is rendered every time and never stored: a search is
 * whatever a reader typed, and storing each one would fill the disk.
 *
 * @param {string} pathname - The request's path.
 * @param {URLSearchParams} params - Its query.
 * @returns {boolean} True to render it live.
 */
const liveQuery = (pathname, params) =>
  LAYOUTS.includes(params.get('layout')) ||
  Object.entries(LIVE_QUERY).some(
    ([path, keys]) => (pathname === path || pathname.startsWith(`${path}/`)) && keys.some((key) => params.has(key))
  )

/**
 * Serve stored pages first and everything else live.
 *
 * @param {object} options - Options.
 * @param {object|null} options.cache - The page cache, or null to render every page live.
 * @param {Function} options.live - Nuxt's renderer, `(req, res) => void`.
 * @param {boolean} [options.noindex] - Ask search engines not to index this environment.
 * @param {Function} [options.passThrough] - True for a path the backend answers, which is never stored.
 * @param {Function} [options.docsMcp] - The listener for `/mcp`.
 * @param {object} [options.mcpDiscovery] - The server's discovery documents.
 * @returns {Function} An HTTP request listener.
 */
const createHandler =
  ({ cache, live, noindex = false, artefacts = null, passThrough = null, docsMcp = null, mcpDiscovery = null }) =>
  async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value)
    res.setHeader('Link', LLMS_LINK)
    if (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000')
    }
    // Production's own autogenerated route serves the same pages as the
    // public domain; search engines must not index it under that host.
    const host = String(req.headers.host || '').replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase()
    if (noindex || host.endsWith('.amazee.io')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    }
    let url
    try {
      url = new URL(req.url, 'http://internal')
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Bad Request')
    }
    const { pathname, search, searchParams } = url
    // The front page is cross-origin isolated, stored copy or live render,
    // for the demo it runs in a StackBlitz frame.
    for (const [name, value] of Object.entries(isolationHeaders(pathname))) res.setHeader(name, value)
    // An old URL, or a package subdomain: sent on before anything is served.
    const elsewhere = redirectFor(req.headers.host, pathname, search)
    if (elsewhere) {
      res.writeHead(301, { Location: elsewhere })
      return res.end()
    }
    // The machine-readable indexes are built from Drupal, not served from
    // `static/`, so they must be answered before the asset test below sends
    // every `.xml` and `.txt` to the static middleware.
    if (artefacts && artefacts.isArtefact(req.method, pathname)) return artefacts.handle(req, res)
    if (docsMcp && pathname === '/mcp' && isMcpRequest(req)) return docsMcp(req, res)
    if (mcpDiscovery && mcpDiscovery.serves(req.method, pathname)) return mcpDiscovery.handle(req, res, pathname)

    // Drupal's login and editing screens, proxied: an editor's page, never a
    // stored one, and never one a cache between here and the browser keeps.
    // Drupal's own Cache-Control, where it sends one, replaces this.
    if (passThrough && passThrough(pathname)) {
      res.setHeader('Cache-Control', 'no-store')
      return live(req, res)
    }
    if (!isPage(req.method, pathname)) return live(req, res)

    // Canonical page URLs carry no trailing slash.
    if (pathname !== '/' && pathname.endsWith('/')) {
      res.writeHead(301, { Location: `/${pathname.replace(/^\/+|\/+$/g, '')}${search}` })
      return res.end()
    }
    // A signed-in editor may be shown a draft: rendered live, never stored,
    // and not to be kept by anything between here and the browser. Drupal's
    // editor hint counts too, for a Drupal session without the site's token.
    if (hasAuthCookie(req.headers.cookie) || hasEditorHint(req.headers.cookie)) {
      res.setHeader('X-Docs-Cache', 'BYPASS')
      res.setHeader('Cache-Control', 'no-store')
      return live(req, res)
    }
    // Only `live=1` and a page's own query keys render past the store: any
    // other query string, a campaign tag say, is the same page and gets the
    // stored copy.
    // A framed page is rendered for its frame.
    if (!cache || /(^\?|&)live=1(&|$)/.test(search) || liveQuery(pathname, searchParams) || framed(req.headers)) {
      return live(req, res)
    }

    const page = await cache.read(pathname, String(req.headers['accept-encoding'] || ''))
    if (!page) {
      res.setHeader('X-Docs-Cache', 'MISS')
      res.on('finish', () => {
        if (res.statusCode === 200 && !forbidsStore(res.getHeader('cache-control'))) cache.store(pathname)
      })
      return live(req, res)
    }
    if (page.stale) cache.store(pathname)
    res.setHeader('X-Docs-Cache', page.stale ? 'STALE' : 'HIT')
    const since = Date.parse(req.headers['if-modified-since'] || '')
    if (since >= Math.floor(page.modified.getTime() / 1000) * 1000) {
      res.writeHead(304, { Vary: 'Accept-Encoding' })
      return res.end()
    }
    const headers = {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': page.body.length,
      'Last-Modified': page.modified.toUTCString(),
      'Cache-Control': 'no-cache',
      Vary: 'Accept-Encoding',
    }
    if (page.encoding) headers['Content-Encoding'] = page.encoding
    res.writeHead(200, headers)
    return res.end(req.method === 'HEAD' ? undefined : page.body)
  }

module.exports = {
  LIVE_QUERY, LLMS_LINK, SECURITY_HEADERS, createHandler, createPageCache, crawl, forbidsStore, isPage, renderForStore }
