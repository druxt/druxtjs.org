// Unit tests for the frontend's production server: the page cache, its
// request handler and the Drupal readiness check.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  LIVE_QUERY,
  LLMS_LINK,
  SECURITY_HEADERS,
  createHandler,
  createPageCache,
  crawl,
  forbidsStore,
  isPage,
  renderForStore,
} = require('../nuxt/server/page-cache.js')
const {
  backendOrigin,
  backendReady,
  deployedRevision,
  deploymentReady,
  readDeployment,
  resolveOrigin,
  serviceRoute,
  waitForBackend,
} = require('../nuxt/server/backend.js')
const { buildUntilUp } = require('../nuxt/server/build.js')
const { createShareCards } = require('../nuxt/server/share-cards.js')
const { PAGE, createStartingHandler } = require('../nuxt/server/starting.js')
const { createSnapshots, readSnapshot, stripScripts } = require('../nuxt/server/snapshot.js')
const { createDocsServices } = require('../nuxt/server/docs-services.js')
const { HINT } = require('../nuxt/lib/entity-operations.js')

// Serve a request listener on a free port for the length of one callback.
const withServer = async (listener, callback) => {
  const server = http.createServer(listener)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    return await callback(`http://127.0.0.1:${server.address().port}`)
  } finally {
    if (server.closeAllConnections) server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

const request = (url, { method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    http
      .request(url, { method, headers }, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const raw = Buffer.concat(chunks)
          resolve({ status: res.statusCode, headers: res.headers, body: raw.toString(), raw })
        })
      })
      .on('error', reject)
      .end()
  })

const until = async (condition) => {
  for (let i = 0; i < 100 && !condition(); i++)
    await new Promise((resolve) => setTimeout(resolve, 10))
  return condition()
}

const tempDir = () => mkdtempSync(path.join(tmpdir(), 'page-cache-'))

const live =
  (status = 200) =>
  (req, res) => {
    res.writeHead(status, { 'Content-Type': 'text/plain' })
    res.end('live')
  }

describe('isPage', () => {
  test('takes a GET or HEAD of a page path', () => {
    for (const pathname of ['/', '/tutorials/getting-started', '/api/druxt', '/modules']) {
      assert.equal(isPage('GET', pathname), true, pathname)
    }
    assert.equal(isPage('HEAD', '/how-to'), true)
  })

  test('leaves assets, APIs and other methods alone', () => {
    const others = ['/_nuxt/app.js', '/_content/x', '/_decoupled/logo', '/jsonapi/node/doc_page']
    for (const pathname of [
      ...others,
      '/router/translate-path',
      // Druxt's schema refresh answers JSON at a path with no extension.
      '/_druxt/schema/node--doc_page--default--view',
      '/sites/default/files/a.png',
      '/oauth/userinfo',
      '/icon.png',
      '/sitemap.xml',
    ]) {
      assert.equal(isPage('GET', pathname), false, pathname)
    }
    assert.equal(isPage('POST', '/'), false)
  })
})

describe('forbidsStore', () => {
  test('is true for no-store or private, in any case or position', () => {
    for (const value of [
      'no-store',
      'private',
      'Private, max-age=0',
      'max-age=0, no-store',
      'private="set-cookie"',
      ['public', 'no-store'],
    ]) {
      assert.equal(forbidsStore(value), true, JSON.stringify(value))
    }
  })

  test('is false for a header that lets a cache keep the page', () => {
    for (const value of [
      undefined,
      '',
      'no-cache',
      'public, max-age=300',
      'must-revalidate',
      'no-storey',
      'x-private',
    ]) {
      assert.equal(forbidsStore(value), false, JSON.stringify(value))
    }
  })
})

describe('renderForStore', () => {
  test('gives the render a response, and returns the Cache-Control the page set', async () => {
    const render = renderForStore(async (route, { res }) => {
      res.setHeader('Cache-Control', 'no-store')
      return { html: `<p>${route}</p>` }
    })
    assert.deepEqual(await render('/druxt/node/preview'), {
      html: '<p>/druxt/node/preview</p>',
      cacheControl: 'no-store',
    })
  })

  test('takes the redirect a page writes, and sends nothing', async () => {
    const render = renderForStore(async (route, { res }) => {
      res.writeHead(301, { Location: '/new' })
      res.end()
      return { html: '', redirected: { path: '/new', status: 301 } }
    })
    assert.deepEqual(await render('/old'), {
      html: '',
      redirected: { path: '/new', status: 301 },
      cacheControl: undefined,
    })
  })
})

describe('createPageCache', () => {
  test('stores a rendered page and reads it back fresh', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({ dir, ttl: 60000, render: async () => ({ html: '<p>a</p>' }) })
      assert.equal(await cache.store('/a/b'), '<p>a</p>')
      assert.ok(existsSync(path.join(dir, 'a', 'b', 'index.html')))
      const page = await cache.read('/a/b')
      assert.equal(page.body.toString(), '<p>a</p>')
      assert.equal(page.encoding, null)
      assert.equal(page.stale, false)
      assert.equal(await cache.read('/missing'), null)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('keeps brotli and gzip copies, and reads the one the client accepts', async () => {
    const dir = tempDir()
    try {
      const html = `<p>${'compressible '.repeat(200)}</p>`
      const cache = createPageCache({ dir, ttl: 60000, render: async () => ({ html }) })
      await cache.store('/c')
      const br = await cache.read('/c', 'gzip, deflate, br')
      assert.equal(br.encoding, 'br')
      assert.equal(brotliDecompressSync(br.body).toString(), html)
      assert.ok(br.body.length < html.length)
      const gz = await cache.read('/c', 'gzip')
      assert.equal(gz.encoding, 'gzip')
      const refused = await cache.read('/c', 'br;q=0, gzip')
      assert.equal(refused.encoding, 'gzip')
      assert.equal(gunzipSync(gz.body).toString(), html)
      assert.equal((await cache.read('/c', '')).encoding, null)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('marks a page older than the time to live as stale', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({ dir, ttl: 60000, render: async () => ({ html: 'x' }) })
      await cache.store('/')
      const old = new Date(Date.now() - 120000)
      utimesSync(cache.fileFor('/'), old, old)
      assert.equal((await cache.read('/')).stale, true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('drops a page, and its compressed copies, when it now fails or redirects', async () => {
    const dir = tempDir()
    try {
      let result = { html: 'x' }
      const lines = []
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => result,
        log: (line) => lines.push(line),
      })
      await cache.store('/gone')
      assert.ok(existsSync(`${cache.fileFor('/gone')}.br`))
      result = { html: 'error page', error: { statusCode: 404 } }
      assert.equal(await cache.store('/gone'), null)
      assert.equal(await cache.read('/gone', 'br, gzip'), null)
      assert.equal(existsSync(`${cache.fileFor('/gone')}.br`), false)
      assert.equal(existsSync(`${cache.fileFor('/gone')}.gz`), false)
      result = { html: '', redirected: { path: '/elsewhere' } }
      assert.equal(await cache.store('/moved'), null)
      assert.equal(existsSync(cache.fileFor('/moved')), false)
      assert.deepEqual(lines, [
        'cache: /gone not stored: 404',
        'cache: /moved not stored: redirect',
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('keeps a page, and its compressed copies, while the backend is failing', async () => {
    const dir = tempDir()
    try {
      let result = { html: 'good' }
      const lines = []
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => result,
        log: (line) => lines.push(line),
      })
      await cache.store('/a')
      for (const statusCode of [500, 502, 503, 504]) {
        result = { html: 'error page', error: { statusCode } }
        assert.equal(await cache.store('/a'), null)
        const page = await cache.read('/a')
        assert.equal(String(page && page.body), 'good', `the page is kept after a ${statusCode}`)
        assert.ok(existsSync(`${cache.fileFor('/a')}.br`))
        assert.ok(existsSync(`${cache.fileFor('/a')}.gz`))
        assert.equal(lines.at(-1), `cache: /a not stored: ${statusCode}`)
      }
      assert.equal(await cache.store('/never-stored'), null)
      assert.equal(existsSync(cache.fileFor('/never-stored')), false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('renders a path once while a render is in flight', async () => {
    const dir = tempDir()
    try {
      let renders = 0
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: `render ${++renders}` }),
      })
      const [first, second] = await Promise.all([cache.store('/a'), cache.store('/a')])
      assert.equal(renders, 1)
      assert.equal(first, second)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('logs a render that throws and stores nothing', async () => {
    const dir = tempDir()
    try {
      const lines = []
      const render = async () => {
        throw new Error('boom')
      }
      const cache = createPageCache({ dir, ttl: 60000, render, log: (line) => lines.push(line) })
      assert.equal(await cache.store('/a'), null)
      assert.deepEqual(lines, ['cache: /a did not render: boom'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('refuses a path outside its directory', async () => {
    const cache = createPageCache({ dir: tempDir(), ttl: 0, render: async () => ({ html: 'x' }) })
    assert.equal(cache.fileFor('/../../outside'), null)
    assert.equal(await cache.read('/../../outside'), null)
    assert.equal(await cache.store('/../../outside'), null)
  })
})

describe('createHandler', () => {
  test('renders assets and APIs live, with no cache header', async () => {
    const handler = createHandler({ cache: null, live: live() })
    await withServer(handler, async (base) => {
      const res = await request(`${base}/jsonapi/node/doc_page`)
      assert.equal(res.body, 'live')
      assert.equal(res.headers['x-docs-cache'], undefined)
    })
  })

  test('redirects a trailing slash away, keeping the query', async () => {
    await withServer(createHandler({ cache: null, live: live() }), async (base) => {
      const res = await request(`${base}/how-to/?a=1`)
      assert.equal(res.status, 301)
      assert.equal(res.headers.location, '/how-to?a=1')
      // An encoded "//host" stays a path, never a protocol-relative redirect.
      const encoded = encodeURIComponent('//example.com')
      const odd = await request(`${base}/${encoded}//`)
      assert.equal(odd.headers.location, `/${encoded}`)
    })
  })

  test('renders a signed-in editor live, never from the store and never into it', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'docs-cache-'))
    let renders = 0
    const cache = createPageCache({
      dir,
      ttl: 60000,
      render: async () => ({ html: `<p>live ${++renders}</p>` }),
    })
    await cache.store('/how-to')
    const stored = await cache.read('/how-to')
    const live = (req, res) => res.end('<p>rendered for the request</p>')
    try {
      await withServer(createHandler({ cache, live }), async (base) => {
        const editor = await request(`${base}/how-to`, {
          headers: {
            cookie: 'auth.strategy=drupal-password; auth._token.drupal-password=Bearer%20abc',
          },
        })
        assert.equal(editor.body, '<p>rendered for the request</p>')
        assert.equal(editor.headers['x-docs-cache'], 'BYPASS')
        assert.equal(editor.headers['cache-control'], 'no-store')
        // A Drupal session alone, which Drupal marks with its editor hint.
        const drupalOnly = await request(`${base}/how-to`, { headers: { cookie: `${HINT}=1` } })
        assert.equal(drupalOnly.body, '<p>rendered for the request</p>')
        assert.equal(drupalOnly.headers['x-docs-cache'], 'BYPASS')
        // The store is untouched: the next anonymous reader gets the copy from before.
        const reader = await request(`${base}/how-to`)
        assert.equal(reader.headers['x-docs-cache'], 'HIT')
        assert.equal(reader.body, stored.body.toString())
        // A cookie that is not the token, or a signed-out one, is an anonymous reader.
        for (const cookie of [
          'auth.strategy=drupal-password',
          'auth._token.drupal-password=false',
        ]) {
          const other = await request(`${base}/how-to`, { headers: { cookie } })
          assert.equal(other.headers['x-docs-cache'], 'HIT', cookie)
        }
      })
      assert.equal(renders, 1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('renders an editor reading a workspace live, and gives a reader with the cookie the stored page', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'docs-cache-'))
    const cache = createPageCache({
      dir,
      ttl: 60000,
      render: async () => ({ html: '<p>live</p>' }),
    })
    await cache.store('/how-to')
    const live = (req, res) => res.end('<p>rendered in the workspace</p>')
    try {
      await withServer(createHandler({ cache, live }), async (base) => {
        const editor = await request(`${base}/how-to`, {
          headers: { cookie: 'druxt-workspace=stage; auth._token.drupal-password=Bearer%20abc' },
        })
        assert.equal(editor.headers['x-docs-cache'], 'BYPASS')
        assert.equal(editor.headers['cache-control'], 'no-store')
        // The choice alone is not a sign-in: Drupal answers that reader from live.
        const reader = await request(`${base}/how-to`, {
          headers: { cookie: 'druxt-workspace=stage' },
        })
        assert.equal(reader.headers['x-docs-cache'], 'HIT')
        assert.equal(reader.body, '<p>live</p>')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('bypasses the store for live=1 only, not for any query string', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await cache.store('/page')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        const tagged = await request(`${base}/page?utm_source=test`)
        assert.equal(tagged.headers['x-docs-cache'], 'HIT')
        assert.equal(tagged.body, '<p>stored</p>')
        const fresh = await request(`${base}/page?live=1`)
        assert.equal(fresh.headers['x-docs-cache'], undefined)
        assert.equal(fresh.body, 'live')
        const both = await request(`${base}/page?a=1&live=1`)
        assert.equal(both.body, 'live')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // The stored page has the site around it. `?layout=page` asks for the page
  // alone, which only the renderer can answer.
  test('renders a page whose query picks its layout live, and keeps no copy of it', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await cache.store('/mcp')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        for (const url of [
          '/mcp?layout=page',
          '/mcp?layout=site',
          '/mcp?utm_source=x&layout=page',
        ]) {
          const picked = await request(`${base}${url}`)
          assert.equal(picked.body, 'live', url)
          assert.equal(picked.headers['x-docs-cache'], undefined, url)
        }
        // A layout the frontend does not have is the stored page.
        assert.equal((await request(`${base}/mcp?layout=other`)).body, '<p>stored</p>')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // Canvas's editor frames a page to show it alone, which the stored page,
  // with the site around it, is not.
  test('renders a framed page live, and keeps no copy of it', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await cache.store('/mcp')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        const inFrame = await request(`${base}/mcp`, { headers: { 'sec-fetch-dest': 'iframe' } })
        assert.equal(inFrame.body, 'live')
        assert.equal(inFrame.headers['x-docs-cache'], undefined)
        const document = await request(`${base}/mcp`, { headers: { 'sec-fetch-dest': 'document' } })
        assert.equal(document.body, '<p>stored</p>')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // The troubleshooting list keeps its area and search in the URL, so a
  // shared filtered list is its own page. Stored, every search anyone typed
  // would be a page on disk, so it is rendered live and not kept.
  test("renders the troubleshooting list's filters live, and keeps no copy of them", async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await cache.store('/how-to/troubleshooting')
      await cache.store('/how-to/troubleshooting/cors')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        for (const url of [
          '/how-to/troubleshooting?area=backend',
          '/how-to/troubleshooting/cors?filter[q]=cors+policy',
          '/how-to/troubleshooting?filter%5Bq%5D=cors',
        ]) {
          const filtered = await request(`${base}${url}`)
          assert.equal(filtered.body, 'live', url)
          assert.equal(filtered.headers['x-docs-cache'], undefined, url)
        }
        // Any other query string is still the stored page, and so is the
        // same key on any other page.
        assert.equal(
          (await request(`${base}/how-to/troubleshooting?utm_source=x`)).body,
          '<p>stored</p>'
        )
        assert.equal((await request(`${base}/how-to/troubleshooting/cors`)).body, '<p>stored</p>')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("lists the troubleshooting list's own query keys: its area and its view's filters", async () => {
    const { AREA_KEY, ISSUES_PATH, VIEW_FILTERS } = await import('../nuxt/utils/issues.js')
    const keys = [AREA_KEY, ...VIEW_FILTERS.map((id) => `filter[${id}]`)]
    assert.deepEqual(Object.keys(LIVE_QUERY), [ISSUES_PATH])
    assert.deepEqual([...LIVE_QUERY[ISSUES_PATH]].sort(), keys.sort())
  })

  test("hands Drupal's own paths to the live app and never stores them", async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await cache.store('/user/login')
      await cache.store('/page')
      const passThrough = (pathname) => pathname.startsWith('/user')
      await withServer(createHandler({ cache, live: live(), passThrough }), async (base) => {
        const login = await request(`${base}/user/login`)
        assert.equal(login.body, 'live')
        assert.equal(login.headers['x-docs-cache'], undefined)
        assert.equal(login.headers['cache-control'], 'no-store')
        const trailing = await request(`${base}/user/`)
        assert.equal(trailing.status, 200, 'not redirected to drop the slash')
        const page = await request(`${base}/page`)
        assert.equal(page.headers['x-docs-cache'], 'HIT')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('renders a missing page live, then serves it stored', async () => {
    const dir = tempDir()
    try {
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>stored</p>' }),
      })
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        const miss = await request(`${base}/page`)
        assert.equal(miss.headers['x-docs-cache'], 'MISS')
        assert.equal(miss.body, 'live')
        assert.ok(await until(() => existsSync(cache.fileFor('/page'))))

        const hit = await request(`${base}/page`)
        assert.equal(hit.status, 200)
        assert.equal(hit.headers['x-docs-cache'], 'HIT')
        assert.equal(hit.headers['content-type'], 'text/html; charset=utf-8')
        assert.equal(hit.headers['cache-control'], 'no-cache')
        assert.equal(hit.body, '<p>stored</p>')

        const since = new Date(Date.now() + 60000).toUTCString()
        const unchanged = await request(`${base}/page`, { headers: { 'If-Modified-Since': since } })
        assert.equal(unchanged.status, 304)
        const head = await request(`${base}/page`, { method: 'HEAD' })
        assert.equal(head.body, '')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('serves a stored page compressed when the client accepts it', async () => {
    const dir = tempDir()
    try {
      const html = `<p>${'stored '.repeat(300)}</p>`
      const cache = createPageCache({ dir, ttl: 60000, render: async () => ({ html }) })
      await cache.store('/page')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        const br = await request(`${base}/page`, { headers: { 'Accept-Encoding': 'gzip, br' } })
        assert.equal(br.headers['content-encoding'], 'br')
        assert.equal(br.headers.vary, 'Accept-Encoding')
        assert.equal(Number(br.headers['content-length']), br.raw.length)
        assert.equal(brotliDecompressSync(br.raw).toString(), html)
        const gz = await request(`${base}/page`, { headers: { 'Accept-Encoding': 'gzip' } })
        assert.equal(gz.headers['content-encoding'], 'gzip')
        assert.equal(gunzipSync(gz.raw).toString(), html)
        const plain = await request(`${base}/page`)
        assert.equal(plain.headers['content-encoding'], undefined)
        assert.equal(plain.body, html)
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('sends the security headers on every response, and HSTS only over https', async () => {
    await withServer(createHandler({ cache: null, live: live() }), async (base) => {
      for (const target of [`${base}/`, `${base}/jsonapi/x`]) {
        const res = await request(target)
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
          assert.equal(res.headers[name.toLowerCase()], value, `${name} on ${target}`)
        }
        assert.equal(res.headers['strict-transport-security'], undefined)
      }
      const tls = await request(`${base}/`, { headers: { 'X-Forwarded-Proto': 'https,http' } })
      assert.equal(tls.headers['strict-transport-security'], 'max-age=31536000')
    })
  })

  test('points the starting page and its status at llms.txt too, when told the link', async () => {
    const state = { phase: 'waiting', since: Date.now() }
    await withServer(
      createStartingHandler(state, { headers: { Link: LLMS_LINK } }),
      async (base) => {
        for (const path of ['/__status', '/']) {
          const res = await request(`${base}${path}`)
          assert.equal(res.headers.link, LLMS_LINK, `Link on ${path}`)
        }
      }
    )
    await withServer(createStartingHandler(state), async (base) => {
      assert.equal((await request(`${base}/`)).headers.link, undefined, 'no link unless told one')
    })
  })

  test('points every response at llms.txt with a describedby link', async () => {
    await withServer(createHandler({ cache: null, live: live() }), async (base) => {
      for (const target of [`${base}/`, `${base}/how-to/proxy`, `${base}/jsonapi/x`]) {
        const res = await request(target)
        assert.equal(res.headers.link, LLMS_LINK, `Link on ${target}`)
      }
    })
    assert.equal(LLMS_LINK, '</llms.txt>; rel="describedby"; type="text/plain"')
  })

  test('never stores a page that did not answer 200', async () => {
    const dir = tempDir()
    try {
      let renders = 0
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: `${++renders}` }),
      })
      await withServer(createHandler({ cache, live: live(404) }), async (base) => {
        assert.equal((await request(`${base}/nowhere`)).status, 404)
        await new Promise((resolve) => setTimeout(resolve, 50))
        assert.equal(renders, 0)
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('never stores a page that asks not to be kept, and drops a copy it had', async () => {
    const dir = tempDir()
    try {
      const logged = []
      let cacheControl
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: '<p>draft</p>', cacheControl }),
        log: (line) => logged.push(line),
      })
      // A copy stored before the page said so, as a previous build may leave.
      assert.equal(await cache.store('/druxt/node/preview'), '<p>draft</p>')
      cacheControl = 'no-store'
      assert.equal(await cache.store('/druxt/node/preview'), null)
      assert.equal(existsSync(path.join(dir, 'druxt', 'node', 'preview', 'index.html')), false)
      assert.ok(logged.includes('cache: /druxt/node/preview not stored: no-store'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('renders a page that asks not to be kept live, and never stores it', async () => {
    const dir = tempDir()
    try {
      let renders = 0
      const cache = createPageCache({
        dir,
        ttl: 60000,
        render: async () => ({ html: `${++renders}` }),
      })
      const preview = (req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' })
        res.end('draft')
      }
      await withServer(createHandler({ cache, live: preview }), async (base) => {
        const res = await request(`${base}/druxt/node/preview`)
        assert.equal(res.status, 200)
        assert.equal(res.headers['x-docs-cache'], 'MISS')
        await new Promise((resolve) => setTimeout(resolve, 50))
        assert.equal(renders, 0)
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('serves a stale page and renders a fresh copy behind it', async () => {
    const dir = tempDir()
    try {
      let renders = 0
      const cache = createPageCache({
        dir,
        ttl: 0,
        render: async () => ({ html: `render ${++renders}` }),
      })
      await cache.store('/page')
      await withServer(createHandler({ cache, live: live() }), async (base) => {
        const res = await request(`${base}/page`)
        assert.equal(res.headers['x-docs-cache'], 'STALE')
        assert.equal(res.body, 'render 1')
        assert.ok(await until(() => renders === 2))
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('sends an old path on, before the store or a render is consulted', async () => {
    await withServer(createHandler({ cache: null, live: live() }), async (base) => {
      const res = await request(`${base}/guide/proxy/?utm_source=old`)
      assert.equal(res.status, 301)
      assert.equal(res.headers.location, '/how-to/proxy?utm_source=old')
      assert.equal(
        (await request(`${base}/api/components/DruxtEntity.html`)).headers.location,
        '/api/packages/entity/components/DruxtEntity'
      )
    })
  })

  test('asks search engines to stay away only when told to', async () => {
    await withServer(createHandler({ cache: null, live: live(), noindex: true }), async (base) => {
      assert.equal((await request(`${base}/`)).headers['x-robots-tag'], 'noindex, nofollow')
    })
    await withServer(createHandler({ cache: null, live: live() }), async (base) => {
      assert.equal((await request(`${base}/`)).headers['x-robots-tag'], undefined)
    })
  })

  test('sets noindex on the autogenerated amazee host even in production', async () => {
    await withServer(createHandler({ cache: null, live: live(), noindex: false }), async (base) => {
      const host = { Host: 'nuxt.main.druxtjs-org.au2.amazee.io' }
      assert.equal(
        (await request(`${base}/`, { headers: host })).headers['x-robots-tag'],
        'noindex, nofollow'
      )
      // The same host with a trailing dot, or in capitals, is the same host.
      assert.equal(
        (await request(`${base}/`, { headers: { Host: 'Nuxt.Main.druxtjs-org.au2.AMAZEE.IO.' } }))
          .headers['x-robots-tag'],
        'noindex, nofollow'
      )
      assert.equal(
        (
          await request(`${base}/how-to`, {
            headers: { Host: 'nuxt.main.druxtjs-org.au2.amazee.io:443' },
          })
        ).headers['x-robots-tag'],
        'noindex, nofollow'
      )
      assert.equal(
        (await request(`${base}/`, { headers: { Host: 'druxtjs.org' } })).headers['x-robots-tag'],
        undefined
      )
    })
  })
})

describe('crawl', () => {
  const site = {
    '/': '<a href="/a">A</a> <a href="/b/">B</a> <link href="/_nuxt/app.css"> <a href="/jsonapi/x">API</a>',
    '/a': '<a href="/">Home</a> <a href="/c#part">C</a> <a href="/c?x=1">C</a>',
    '/b': '<p>b</p>',
    '/c': '<p>c</p>',
  }

  test('stores every page it can reach, once each', async () => {
    const visits = []
    const store = async (pathname) => {
      visits.push(pathname)
      return site[pathname] || null
    }
    const result = await crawl({ seeds: ['/', '/missing'], store })
    assert.deepEqual([...visits].sort(), ['/', '/a', '/b', '/c', '/missing'])
    assert.deepEqual(result, { stored: 4, visited: 5 })
  })

  test('stops at the limit', async () => {
    const result = await crawl({
      seeds: ['/'],
      store: async (pathname) => site[pathname],
      limit: 2,
    })
    assert.equal(result.visited, 2)
  })
})

describe('backend', () => {
  test('finds the route a service answers on', () => {
    const routes =
      'https://nginx.main.site.example.com, https://nuxt.main.site.example.com,not a url'
    assert.equal(serviceRoute(routes, 'nuxt'), 'https://nuxt.main.site.example.com')
    assert.equal(serviceRoute(routes, 'php'), undefined)
    assert.equal(serviceRoute(undefined, 'nuxt'), undefined)
  })

  test('prefers the custom route over the autogenerated amazee one', () => {
    const routes = [
      'https://nuxt.main.druxtjs-org.au2.amazee.io',
      'https://druxtjs.org',
      'https://www.druxtjs.org',
    ].join(',')
    assert.equal(serviceRoute(routes, 'nuxt'), 'https://druxtjs.org')
  })

  test('falls back to the autogenerated route when it is the only one', () => {
    assert.equal(
      serviceRoute('https://nuxt.main.druxtjs-org.au2.amazee.io', 'nuxt'),
      'https://nuxt.main.druxtjs-org.au2.amazee.io'
    )
  })

  test('prefers the custom storybook route', () => {
    const routes = 'https://storybook.main.druxtjs-org.au2.amazee.io,https://storybook.druxtjs.org'
    assert.equal(serviceRoute(routes, 'storybook'), 'https://storybook.druxtjs.org')
  })

  test('keeps the apex for the frontend when a sibling service has its own custom route', () => {
    const routes =
      'https://druxtjs.org,https://storybook.druxtjs.org,https://storybook.main.druxtjs-org.au2.amazee.io'
    assert.equal(serviceRoute(routes, 'nuxt'), 'https://druxtjs.org')
    assert.equal(serviceRoute(routes, 'storybook'), 'https://storybook.druxtjs.org')
  })

  test('leaves local routes to the callers that know them', () => {
    const routes = 'http://localhost:3000,http://localhost:8080,http://localhost:3030'
    assert.equal(serviceRoute(routes, 'nuxt'), undefined)
    assert.equal(serviceRoute(routes, 'storybook'), undefined)
  })

  test('resolveOrigin keeps an explicit SITE_ORIGIN, without its trailing slash', () => {
    assert.equal(
      resolveOrigin({
        SITE_ORIGIN: 'https://example.com/',
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io',
      }),
      'https://example.com'
    )
  })

  test('resolveOrigin keeps an explicit origin in production, even an amazee one', () => {
    assert.equal(
      resolveOrigin({
        LAGOON_ENVIRONMENT_TYPE: 'production',
        SITE_ORIGIN: 'https://preview.amazee.io/',
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io',
      }),
      'https://preview.amazee.io'
    )
  })

  test('resolveOrigin names the public domain in production, whatever the routes say', () => {
    assert.equal(
      resolveOrigin({
        LAGOON_ENVIRONMENT_TYPE: 'production',
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io,https://druxtjs.org',
      }),
      'https://druxtjs.org'
    )
    assert.equal(
      resolveOrigin({
        LAGOON_ENVIRONMENT_TYPE: 'production',
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io',
      }),
      'https://druxtjs.org'
    )
  })

  test('resolveOrigin uses the autogenerated route on previews', () => {
    assert.equal(
      resolveOrigin({
        LAGOON_ENVIRONMENT_TYPE: 'development',
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io',
      }),
      'https://nuxt.main.druxtjs-org.au2.amazee.io'
    )
  })

  test('resolveOrigin takes a custom name under the site domain on a preview, never a sibling service', () => {
    // dev.druxtjs.org is the dev snapshot's own domain, beside its autogenerated route.
    assert.equal(
      resolveOrigin({
        LAGOON_ROUTES:
          'https://nuxt.dev-snapshot.druxtjs-org.au2.amazee.io,https://dev.druxtjs.org,https://storybook.dev-snapshot.druxtjs-org.au2.amazee.io',
        LAGOON_ENVIRONMENT_TYPE: 'development',
      }),
      'https://dev.druxtjs.org'
    )
    // Storybook's custom domain is not the frontend's.
    assert.equal(
      resolveOrigin({
        LAGOON_ROUTES: 'https://nuxt.main.druxtjs-org.au2.amazee.io,https://storybook.druxtjs.org',
        LAGOON_ENVIRONMENT_TYPE: 'development',
      }),
      'https://nuxt.main.druxtjs-org.au2.amazee.io'
    )
  })

  test('resolveOrigin leaves an environment without routes alone', () => {
    assert.equal(resolveOrigin({}), undefined)
  })

  test('backendOrigin keeps an explicit public URL, without its trailing slash', () => {
    assert.equal(
      backendOrigin({
        DRUXT_PUBLIC_URL: 'https://cms.example.com/',
        LAGOON_ROUTES: 'https://cms.druxtjs.org',
      }),
      'https://cms.example.com'
    )
  })

  test('backendOrigin names the cms route in production, never the internal service', () => {
    const routes =
      'https://druxtjs.org,https://nginx.main.druxtjs-org.au2.amazee.io,https://cms.druxtjs.org'
    assert.equal(
      backendOrigin({ LAGOON_ROUTES: routes, DRUXT_BASE_URL: 'http://nginx:8080' }),
      'https://cms.druxtjs.org'
    )
  })

  test('backendOrigin uses the nginx route on a preview', () => {
    const routes =
      'https://nuxt.feature.druxtjs-org.au2.amazee.io,https://nginx.feature.druxtjs-org.au2.amazee.io'
    assert.equal(
      backendOrigin({ LAGOON_ROUTES: routes, DRUXT_BASE_URL: 'http://nginx:8080' }),
      'https://nginx.feature.druxtjs-org.au2.amazee.io'
    )
  })

  test('backendOrigin shares the base URL locally, and has a default', () => {
    assert.equal(
      backendOrigin({ DRUXT_BASE_URL: 'http://127.0.0.1:8888' }),
      'http://127.0.0.1:8888'
    )
    assert.equal(backendOrigin({}), 'http://127.0.0.1:8899')
  })

  test('is ready once the JSON:API index answers', async () => {
    let answer
    const drupal = (req, res) => {
      const [status, body] = req.url === '/jsonapi' ? answer : [404, '{}']
      res.writeHead(status, { 'Content-Type': 'application/vnd.api+json' })
      res.end(body)
    }
    await withServer(drupal, async (base) => {
      for (const [status, body, expected] of [
        [200, '{"jsonapi":{"version":"1.0"},"links":{"self":{"href":"/jsonapi"}}}', true],
        [200, '{"data":[]}', false],
        [200, '<html>', false],
        [404, '{"links":{}}', false],
      ]) {
        answer = [status, body]
        assert.equal(await backendReady(base), expected, `${status} ${body}`)
      }
    })
    const closed = await withServer(live(), async (base) => base)
    assert.equal(await backendReady(closed), false)
  })

  test('reads the revision Drupal reports having deployed', async () => {
    let answer
    const drupal = (req, res) => {
      const [status, body] = req.url === '/druxt-docs/deployment' ? answer : [404, '{}']
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(body)
    }
    await withServer(drupal, async (base) => {
      for (const [status, body, expected] of [
        [200, '{"revision":"abc123"}', 'abc123'],
        [200, '{"revision":null}', null],
        [200, '{"revision":""}', null],
        [404, '{}', undefined],
        [200, 'not json', undefined],
        [200, '{"other":"field"}', undefined],
      ]) {
        answer = [status, body]
        assert.equal(await deployedRevision(base), expected, `${status} ${body}`)
      }
    })
  })

  test('is ready once Drupal reports the revision this build is from', async () => {
    let deployment
    let index = [200, '{"links":{}}']
    const drupal = (req, res) => {
      const [status, body] =
        req.url === '/druxt-docs/deployment'
          ? deployment
          : req.url === '/jsonapi'
            ? index
            : [404, '{}']
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(body)
    }
    await withServer(drupal, async (base) => {
      // The matching revision is the only thing that makes it ready.
      deployment = [200, '{"revision":"abc123"}']
      assert.equal(await deploymentReady(base, { revision: 'abc123' }), true, 'matching revision')

      // An older revision keeps it waiting, even though the index answers,
      // which is exactly the case the fallback probe passes.
      deployment = [200, '{"revision":"older"}']
      assert.equal(await deploymentReady(base, { revision: 'abc123' }), false, 'older revision')

      // A rollout that has not recorded one yet is not ready either.
      deployment = [200, '{"revision":null}']
      assert.equal(
        await deploymentReady(base, { revision: 'abc123' }),
        false,
        'no revision recorded'
      )

      // No endpoint means a backend deployed before this existed, so the
      // index probe decides, in both directions.
      deployment = [404, '{}']
      assert.equal(
        await deploymentReady(base, { revision: 'abc123' }),
        true,
        'no endpoint, index answers'
      )
      index = [503, '{}']
      assert.equal(
        await deploymentReady(base, { revision: 'abc123' }),
        false,
        'no endpoint, index down'
      )

      // Without a revision of its own there is nothing to compare, so the
      // gate does not apply and the fallback decides.
      index = [200, '{"links":{}}']
      deployment = [200, '{"revision":"anything"}']
      assert.equal(await deploymentReady(base, {}), true, 'no local revision')
    })
  })

  test('reads the revision a rollout failed on', async () => {
    let answer
    const drupal = (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(answer)
    }
    await withServer(drupal, async (base) => {
      for (const [body, expected] of [
        [
          '{"revision":"old","failed":{"revision":"abc123","at":1700000000}}',
          { revision: 'abc123', at: 1700000000 },
        ],
        ['{"revision":"old","failed":null}', null],
        ['{"revision":"old"}', null],
        ['{"revision":"old","failed":{"revision":"","at":1700000000}}', null],
        ['{"revision":"old","failed":{"revision":"abc123"}}', null],
        ['{"revision":"old","failed":{"revision":"abc123","at":"soon"}}', null],
      ]) {
        answer = body
        assert.deepEqual((await readDeployment(base)).failed, expected, body)
      }
    })
  })

  test('stops waiting when the rollout of this revision fails', async () => {
    let deployment
    const drupal = (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(deployment)
    }
    const since = Date.parse('2026-12-17T02:00:00Z')
    const at = (iso) => Date.parse(iso) / 1000
    await withServer(drupal, async (base) => {
      const lines = []
      const log = (line) => lines.push(line)

      // This rollout failed after the pod started: build now, and say why.
      deployment = JSON.stringify({
        revision: 'older',
        failed: { revision: 'abc123', at: at('2026-12-17T02:05:00Z') },
      })
      assert.equal(
        await deploymentReady(base, { revision: 'abc123', since, log }),
        true,
        'this rollout failed'
      )
      assert.match(lines.join('\n'), /rollout of abc123 failed/)

      // A failure an earlier attempt at the same revision left behind is not
      // this rollout's, which may still be running its updates.
      lines.length = 0
      deployment = JSON.stringify({
        revision: 'older',
        failed: { revision: 'abc123', at: at('2026-12-17T01:45:00Z') },
      })
      assert.equal(
        await deploymentReady(base, { revision: 'abc123', since, log }),
        false,
        'an earlier failure'
      )
      assert.deepEqual(lines, [])

      // Another revision's failure says nothing about this one.
      deployment = JSON.stringify({
        revision: 'older',
        failed: { revision: 'other', at: at('2026-12-17T02:05:00Z') },
      })
      assert.equal(
        await deploymentReady(base, { revision: 'abc123', since, log }),
        false,
        'another revision failed'
      )

      // A recorded deployment of this revision still wins over a failure.
      deployment = JSON.stringify({
        revision: 'abc123',
        failed: { revision: 'abc123', at: at('2026-12-17T01:45:00Z') },
      })
      assert.equal(
        await deploymentReady(base, { revision: 'abc123', since, log }),
        true,
        'deployed after a failure'
      )
    })
  })

  test('gives up waiting rather than holding the port forever', async () => {
    const lines = []
    const ready = await waitForBackend('http://drupal', {
      interval: 1,
      timeout: 5,
      ready: async () => false,
      log: (line) => lines.push(line),
    })
    assert.equal(ready, false)
    // The first line is the ordinary "still waiting" one; what matters is
    // that the run ends by saying plainly that it stopped waiting.
    const last = lines[lines.length - 1]
    assert.match(last, /giving up waiting for Drupal/)
    assert.match(last, /may be against a backend that has not finished deploying/)
  })

  test('reports that it waited successfully when Drupal becomes ready', async () => {
    let checks = 0
    const ready = await waitForBackend('http://drupal', {
      interval: 1,
      ready: async () => ++checks === 2,
    })
    assert.equal(ready, true)
  })

  test('waits until Drupal is ready', async () => {
    let checks = 0
    const lines = []
    await waitForBackend('http://drupal', {
      interval: 1,
      ready: async () => ++checks === 3,
      log: (line) => lines.push(line),
    })
    assert.equal(checks, 3)
    assert.equal(lines.length, 1)
    assert.match(lines[0], /^waiting for Drupal at http:\/\/drupal/)
  })
})

describe('proxy', () => {
  test('hands a request to the other server and streams its answer back', async () => {
    const { createProxyHandler } = await import('../nuxt/server/proxy.js')
    const target = http.createServer((req, res) => {
      res.writeHead(201, {
        'Content-Type': 'text/plain',
        'X-Seen': req.url,
        'X-Host': req.headers.host,
      })
      res.end(`hello from ${req.method}`)
    })
    await new Promise((resolve) => target.listen(0, '127.0.0.1', resolve))
    try {
      const url = `http://127.0.0.1:${target.address().port}`
      await withServer(createProxyHandler(url), async (base) => {
        const res = await request(`${base}/iframe.html?id=x`)
        assert.equal(res.status, 201)
        assert.equal(res.headers['x-seen'], '/iframe.html?id=x')
        assert.equal(res.headers['x-host'], new URL(url).host)
        assert.equal(res.body, 'hello from GET')
      })
      // Drupal writes links to the host it is asked for, so the browser's stays on.
      await withServer(createProxyHandler(url, { keepHost: true }), async (base) => {
        const res = await request(`${base}/jsonapi`, { headers: { host: 'storybook.example' } })
        assert.equal(res.headers['x-host'], 'storybook.example')
      })
    } finally {
      target.close()
    }
  })

  test('answers 502 while the other server is not there', async () => {
    const { createProxyHandler } = await import('../nuxt/server/proxy.js')
    await withServer(createProxyHandler('http://127.0.0.1:1'), async (base) => {
      assert.equal((await request(`${base}/`)).status, 502)
    })
  })

  // Storybook's hot-reload stream never ends, and the dev server keeps what it
  // wrote to each one for as long as the stream is open.
  test('closes its request to the other server when the browser leaves', async () => {
    const { createProxyHandler } = await import('../nuxt/server/proxy.js')
    let open = 0
    const target = http.createServer((req, res) => {
      open++
      res.on('close', () => open--)
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: first\n\n')
    })
    await new Promise((resolve) => target.listen(0, '127.0.0.1', resolve))
    try {
      await withServer(
        createProxyHandler(`http://127.0.0.1:${target.address().port}`),
        async (base) => {
          await new Promise((resolve, reject) => {
            const req = http.get(`${base}/__webpack_hmr`, (res) => {
              res.once('data', () => {
                req.destroy()
                resolve()
              })
            })
            req.on('error', reject)
          })
          assert.equal(
            await until(() => open === 0),
            true,
            'the stream to the other server is still open'
          )
        }
      )
    } finally {
      if (target.closeAllConnections) target.closeAllConnections()
      target.close()
    }
  })

  test("knows which paths are Drupal's", async () => {
    const { isBackendPath } = await import('../nuxt/server/proxy.js')
    for (const p of [
      '/jsonapi',
      '/jsonapi/node/article?x=1',
      '/router/translate-path?path=/',
      '/sites/default/files/a.png',
      '/_decoupled/logo',
    ]) {
      assert.equal(isBackendPath(p), true, p)
    }
    for (const p of ['/', '/iframe.html', '/sb-manager/x.js', '/jsonapi-like'])
      assert.equal(isBackendPath(p), false, p)
  })
})

describe('storybook', () => {
  // A Storybook that answers every request with an error never reaches 200.
  // The wait goes on, and the log is the only place that says why.
  test('says what Storybook answers while it waits for it', async () => {
    const { waitForStorybook } = await import('../nuxt/server/storybook.js')
    const seen = []
    const statuses = [500, 500, 503, 200]
    await withServer(
      (req, res) => {
        seen.push(req.url)
        res.writeHead(statuses.shift())
        res.end()
      },
      async (base) => {
        const lines = []
        await waitForStorybook({
          port: Number(new URL(base).port),
          interval: 1,
          log: (line) => lines.push(line),
        })
        assert.deepEqual(seen, ['/iframe.html', '/iframe.html', '/iframe.html', '/iframe.html'])
        assert.deepEqual(lines, [
          'Storybook answers 500 for /iframe.html, still waiting for 200',
          'Storybook answers 503 for /iframe.html, still waiting for 200',
        ])
      }
    )
  })

  test('waits without a word while Storybook is still building', async () => {
    const { waitForStorybook } = await import('../nuxt/server/storybook.js')
    const lines = []
    // Nothing listens on port 1 at first: the answer comes on the third try.
    let tries = 0
    await withServer(
      (req, res) => res.end(),
      async (base) => {
        const port = Number(new URL(base).port)
        await waitForStorybook({
          port: () => (++tries < 3 ? 1 : port),
          interval: 1,
          log: (line) => lines.push(line),
        })
      }
    )
    assert.equal(tries, 3)
    assert.deepEqual(lines, [])
  })
})

describe('starting page', () => {
  const newState = () => ({ phase: 'waiting', since: '2026-09-12T00:00:00.000Z' })

  test('answers every path with the page, and asks for a retry', async () => {
    await withServer(createStartingHandler(newState()), async (base) => {
      for (const target of ['/', '/tutorials/getting-started', '/_nuxt/app.js']) {
        const res = await request(`${base}${target}`)
        assert.equal(res.status, 503, target)
        assert.equal(res.headers['content-type'], 'text/html; charset=utf-8')
        assert.equal(res.headers['retry-after'], '15')
        assert.equal(res.headers['cache-control'], 'no-store')
        assert.equal(res.headers['x-robots-tag'], 'noindex')
        assert.ok(res.body.includes('Waiting for the content'), target)
      }
      assert.equal((await request(`${base}/`, { method: 'HEAD' })).body, '')
    })
  })

  test('reports the phase, and the step the page draws', async () => {
    const state = newState()
    await withServer(createStartingHandler(state), async (base) => {
      const read = async () => {
        const res = await request(`${base}/__status`)
        assert.equal(res.status, 200)
        assert.equal(res.headers['content-type'], 'application/json; charset=utf-8')
        assert.equal(res.headers['cache-control'], 'no-store')
        return JSON.parse(res.body)
      }
      assert.deepEqual(await read(), {
        phase: 'waiting',
        step: 1,
        steps: 3,
        since: '2026-09-12T00:00:00.000Z',
      })
      state.phase = 'building'
      assert.equal((await read()).step, 2)
      state.phase = 'starting'
      assert.equal((await read()).step, 3)
      // A failure is none of the three steps, so the bar reports no step.
      state.phase = 'failed'
      assert.equal((await read()).step, 0)
      assert.equal((await read()).phase, 'failed')
    })
  })

  test('reads the status path with a query string too', async () => {
    await withServer(createStartingHandler(newState()), async (base) => {
      const res = await request(`${base}/__status?t=1`)
      assert.equal(JSON.parse(res.body).phase, 'waiting')
    })
  })

  test('carries the words for every phase, and asks for nothing over the network', () => {
    const html = PAGE.toString()
    for (const words of [
      'Waiting for the content',
      'Building the site',
      'Almost there',
      'Something went wrong',
      'This is taking longer than usual',
    ]) {
      assert.ok(html.includes(words), words)
    }
    assert.equal(/<(?:script|link|img)[^>]+(?:src|href)=/.test(html), false)
  })
})

describe('snapshot of the last build', () => {
  const PAGE_HTML = [
    '<!doctype html><html><head>',
    '<link rel="stylesheet" href="/_nuxt/css/site.css">',
    '<link rel="preload" href="/_nuxt/app.js" as="script">',
    '<script type="application/ld+json">{"@type":"WebSite"}</script>',
    '</head><body><a href="/guide">Guide</a>',
    '<script>window.__NUXT__={}</script><script src="/_nuxt/app.js" defer></script>',
    '</body></html>',
  ].join('')

  // A page cache and a build's client assets, as a running build has them.
  const source = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'snapshot-source-'))
    const pagesDir = path.join(dir, 'pages')
    const clientDir = path.join(dir, 'client')
    for (const route of ['', 'guide']) {
      mkdirSync(path.join(pagesDir, route), { recursive: true })
      writeFileSync(path.join(pagesDir, route, 'index.html'), PAGE_HTML)
      writeFileSync(path.join(pagesDir, route, 'index.html.br'), 'compressed')
    }
    mkdirSync(path.join(clientDir, 'css'), { recursive: true })
    writeFileSync(path.join(clientDir, 'css', 'site.css'), 'body{color:red}')
    writeFileSync(path.join(clientDir, 'app.js'), 'run()')
    return { dir, pagesDir, clientDir }
  }

  test('strips the scripts and keeps the structured data', () => {
    const html = stripScripts(PAGE_HTML)
    assert.equal(/<script(?![^>]*ld\+json)/.test(html), false)
    assert.equal(html.includes('app.js'), false)
    assert.ok(html.includes('application/ld+json'))
    assert.ok(html.includes('/_nuxt/css/site.css'))
    assert.ok(html.includes('<a href="/guide">Guide</a>'))
  })

  test('keeps the pages and the stylesheets, and only complete copies', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    let clock = 1000
    const snapshots = createSnapshots({ root, now: () => clock })
    try {
      assert.equal(readSnapshot({ root }), null, 'nothing to read before a snapshot')

      const first = await snapshots.publish({ pagesDir, clientDir, revision: 'abc123' })
      assert.equal(path.basename(first), '1000')
      assert.deepEqual(JSON.parse(readFileSync(path.join(first, 'READY'), 'utf8')).pages, 2)
      assert.equal(existsSync(path.join(first, '_nuxt', 'app.js')), false, 'no scripts')
      assert.equal(
        existsSync(path.join(first, 'pages', 'index.html.br')),
        false,
        'plain copies only'
      )

      // An unfinished copy is never read, whatever its name.
      mkdirSync(path.join(root, '5000', 'pages'), { recursive: true })
      writeFileSync(path.join(root, '5000', 'pages', 'index.html'), 'half')
      const reader = readSnapshot({ root })
      assert.equal(reader.dir, first)

      assert.equal(reader.page('/').toString(), stripScripts(PAGE_HTML))
      assert.ok(reader.page('/guide'))
      assert.equal(reader.page('/missing'), null)
      assert.equal(reader.page('/../../etc/passwd'), null)
      assert.deepEqual(reader.asset('/_nuxt/css/site.css'), {
        body: Buffer.from('body{color:red}'),
        type: 'text/css; charset=utf-8',
      })
      assert.equal(reader.asset('/_nuxt/app.js'), null)
      assert.equal(reader.asset('/_nuxt/../pages/index.html'), null)
      assert.equal(reader.asset('/elsewhere/site.css'), null)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('keeps the newest two, and reads the newest', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    let clock = 1000
    const snapshots = createSnapshots({ root, now: () => clock })
    try {
      for (const at of [1000, 2000, 3000]) {
        clock = at
        await snapshots.publish({ pagesDir, clientDir })
      }
      assert.deepEqual(readdirSync(root).sort(), ['2000', '3000'])
      assert.equal(path.basename(readSnapshot({ root }).dir), '3000')
      // A root given relative to the working directory reads the same.
      assert.ok(readSnapshot({ root: path.relative(process.cwd(), root) }).page('/guide'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('removes an unfinished copy once it is too old to be one still being written', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    const hour = 60 * 60 * 1000
    try {
      for (const at of [hour, 9 * hour])
        mkdirSync(path.join(root, `.partial-${at}-1`), { recursive: true })
      await createSnapshots({ root, now: () => 9 * hour + 1000 }).publish({ pagesDir, clientDir })
      assert.deepEqual(readdirSync(root).sort(), [
        `.partial-${9 * hour}-1`,
        String(9 * hour + 1000),
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a copy that is removed while it is written is never taken as complete', async (t) => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    const lines = []
    const files = require('fs').promises
    const copyFile = files.copyFile
    // Another server cleans up between the pages and the assets.
    t.mock.method(files, 'copyFile', async (from, to) => {
      for (const name of readdirSync(root)) rmSync(path.join(root, name), { recursive: true })
      mkdirSync(path.dirname(to), { recursive: true })
      return copyFile.call(files, from, to)
    })
    try {
      const snapshots = createSnapshots({ root, log: (line) => lines.push(line) })
      assert.equal(await snapshots.publish({ pagesDir, clientDir }), null)
      assert.equal(readSnapshot({ root }), null)
      assert.deepEqual(readdirSync(root), [])
      assert.match(lines.join(), /not kept/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a copy that is still being removed is never taken as complete', async (t) => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    const files = require('fs').promises
    const { copyFile, rm } = files
    const hour = 60 * 60 * 1000
    // The removal has taken one page and nothing else yet.
    const removal = t.mock.method(files, 'rm', async (target) =>
      rmSync(path.join(target, 'pages', 'index.html'), { force: true })
    )
    let paused = false
    t.mock.method(files, 'copyFile', async (from, to) => {
      if (!paused) {
        // Two hours pass here, and another server cleans up.
        paused = true
        const other = createSnapshots({ root, now: () => 3 * hour })
        assert.ok(await other.publish({ pagesDir, clientDir }))
        assert.equal(removal.mock.callCount(), 1)
        mkdirSync(path.dirname(to), { recursive: true })
      }
      return copyFile.call(files, from, to)
    })
    try {
      const slow = createSnapshots({ root, now: () => hour })
      assert.equal(await slow.publish({ pagesDir, clientDir }), null)
      assert.equal(existsSync(path.join(root, String(hour))), false)
      assert.equal(path.basename(readSnapshot({ root }).dir), String(3 * hour))

      // What an interrupted removal left goes with the next cleanup.
      removal.mock.mockImplementation(rm)
      await createSnapshots({ root, now: () => 5 * hour }).publish({ pagesDir, clientDir })
      assert.deepEqual(readdirSync(root).sort(), [String(3 * hour), String(5 * hour)].sort())
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('keeps nothing before any page is rendered', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'snapshot-empty-'))
    const lines = []
    try {
      const snapshots = createSnapshots({
        root: path.join(dir, 'snapshots'),
        log: (line) => lines.push(line),
      })
      assert.equal(
        await snapshots.publish({
          pagesDir: path.join(dir, 'none'),
          clientDir: path.join(dir, 'none'),
        }),
        null
      )
      assert.equal(existsSync(path.join(dir, 'snapshots')), false)
      assert.match(lines.join(), /no rendered pages/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('the starting phase serves the snapshot where it has a page', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    try {
      await createSnapshots({ root }).publish({ pagesDir, clientDir })
      const state = { phase: 'building', since: '2026-12-17T00:00:00.000Z' }
      const staticDir = path.join(dir, 'static')
      mkdirSync(staticDir)
      writeFileSync(path.join(staticDir, 'icon.png'), 'png')
      writeFileSync(path.join(staticDir, 'notes.md'), 'not an asset')
      const handler = createStartingHandler(state, {
        headers: { Link: LLMS_LINK },
        snapshot: readSnapshot({ root, staticDir }),
      })
      await withServer(handler, async (base) => {
        const page = await request(`${base}/guide`)
        assert.equal(page.status, 200)
        assert.equal(page.headers['x-docs-cache'], 'SNAPSHOT')
        assert.equal(page.headers['cache-control'], 'no-store')
        assert.equal(page.headers.link, LLMS_LINK)
        assert.equal(page.body.includes('app.js'), false)

        const css = await request(`${base}/_nuxt/css/site.css`)
        assert.equal(css.status, 200)
        assert.equal(css.headers['content-type'], 'text/css; charset=utf-8')

        // The image's own static files, which a page links to.
        const icon = await request(`${base}/icon.png`)
        assert.equal(icon.status, 200)
        assert.equal(icon.headers['content-type'], 'image/png')

        // What the snapshot lacks gets the starting page, as before.
        for (const target of [
          '/missing',
          '/_nuxt/app.js',
          '/notes.md',
          '/../snapshots/1000/READY',
        ]) {
          assert.equal((await request(`${base}${target}`)).status, 503, target)
        }
        assert.equal((await request(`${base}/guide`, { method: 'POST' })).status, 503)
        assert.equal((await request(`${base}/__status`)).status, 200)
        assert.equal((await request(`${base}/guide`, { method: 'HEAD' })).body, '')
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // The docs list goes with the pages, so what needs only the list answers
  // from the moment the new pod takes the port.
  test('the starting phase answers /mcp and the indexes from the saved docs', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    const docs = [
      {
        route: '/how-to/proxy',
        title: 'Proxy',
        description: 'Proxy Drupal.',
        section: 'how-to',
        content: 'Set up the proxy.',
      },
    ]
    try {
      await createSnapshots({ root }).publish({ pagesDir, clientDir, docs })
      const snapshot = readSnapshot({ root })
      assert.deepEqual(await snapshot.docs(), docs)
      const origin = 'https://example.test'
      const services = createDocsServices({ corpus: snapshot.docs, origin })
      const state = { phase: 'building', since: '2026-12-17T00:00:00.000Z' }
      const headers = { Link: LLMS_LINK }
      await withServer(
        createStartingHandler(state, { headers, snapshot, services }),
        async (base) => {
          const call = await fetch(`${base}/mcp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'tools/call',
              params: { name: 'get_doc', arguments: { path: '/how-to/proxy' } },
            }),
          })
          assert.equal(call.status, 200)
          assert.equal(call.headers.get('link'), LLMS_LINK)
          assert.match(JSON.stringify(await call.json()), /Set up the proxy/)
          assert.match((await request(`${base}/llms.txt`)).body, /how-to\/proxy/)
          assert.match((await request(`${base}/sitemap.xml`)).body, /how-to\/proxy/)
          assert.equal((await request(`${base}/mcp/server-card`)).status, 200)
          // A browser's GET is for the page at the same path, not the server.
          assert.equal((await request(`${base}/mcp`)).status, 503)
        }
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('reads the saved docs again after a read fails', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    const docs = [{ route: '/how-to/proxy' }]
    try {
      const copy = await createSnapshots({ root }).publish({ pagesDir, clientDir, docs })
      const snapshot = readSnapshot({ root })
      const file = path.join(copy, 'docs.json')
      const saved = readFileSync(file)
      rmSync(file)
      await assert.rejects(snapshot.docs())
      writeFileSync(file, saved)
      assert.deepEqual(await snapshot.docs(), docs)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a copy from before the docs were saved has none', async () => {
    const { dir, pagesDir, clientDir } = source()
    const root = path.join(dir, 'snapshots')
    try {
      await createSnapshots({ root }).publish({ pagesDir, clientDir })
      assert.equal(readSnapshot({ root }).docs, null)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('createShareCards', () => {
  const cards = ({ corpus, render = async (docs) => docs.length }) => {
    const lines = []
    return {
      lines,
      ...createShareCards({ corpus, render, delay: 0, log: (line) => lines.push(line) }),
    }
  }

  test('draws the cards later when Drupal could not list the pages during the build', async () => {
    let calls = 0
    const corpus = async () => {
      if (++calls < 3) throw new Error('no answer')
      return ['/a', '/b']
    }
    const { lines, draw, finish } = cards({ corpus })
    await draw()
    assert.deepEqual(lines, ['share cards not rendered: no answer'])
    await finish()
    assert.deepEqual(lines.slice(1), [
      'share cards not rendered: no answer',
      'rendered 2 share cards',
    ])
  })

  test('leaves cards that are drawn alone', async () => {
    let calls = 0
    const { draw, finish } = cards({ corpus: async () => [++calls] })
    await draw()
    await finish()
    assert.equal(calls, 1)
  })

  test('gives up after its attempts, and never rejects', async () => {
    let calls = 0
    const render = async () => {
      calls++
      throw new Error('no fonts')
    }
    const { finish } = cards({ corpus: async () => [], render })
    await finish(4)
    assert.equal(calls, 4)
  })
})

describe('buildUntilUp', () => {
  const attempts = (failures) => {
    const calls = []
    return {
      calls,
      wait: async () => calls.push('wait'),
      build: async () => {
        calls.push('build')
        if (calls.filter((call) => call === 'build').length <= failures)
          throw new Error('nuxt build exited with 1')
      },
    }
  }

  test('waits for Drupal again and builds again while there are pages to serve', async () => {
    const { calls, wait, build } = attempts(2)
    const lines = []
    await buildUntilUp({ wait, build, retry: true, delay: 0, log: (line) => lines.push(line) })
    assert.deepEqual(calls, ['wait', 'build', 'wait', 'build', 'wait', 'build'])
    assert.deepEqual(lines, [
      'the build failed, trying again in 0s: nuxt build exited with 1',
      'the build failed, trying again in 0s: nuxt build exited with 1',
    ])
  })

  test('pauses between attempts', async () => {
    const { wait, build } = attempts(1)
    const started = Date.now()
    await buildUntilUp({ wait, build, retry: true, delay: 60 })
    assert.ok(Date.now() - started >= 55)
  })

  test('gives up on the first failure when there is nothing to serve', async () => {
    const { calls, wait, build } = attempts(1)
    await assert.rejects(
      buildUntilUp({ wait, build, retry: false, delay: 0 }),
      /nuxt build exited with 1/
    )
    assert.deepEqual(calls, ['wait', 'build'])
  })
})
