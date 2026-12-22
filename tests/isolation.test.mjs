// The front page's cross-origin isolation, which the Umami demo's StackBlitz
// frame needs: the front page's document is sent with both headers, stored
// or live, and no other response is.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import http from 'node:http'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { isolationHeaders, isolationMiddleware } = require('../nuxt/server/isolation.js')
const { createHandler, createPageCache } = require('../nuxt/server/page-cache.js')

const COOP = 'cross-origin-opener-policy'
const COEP = 'cross-origin-embedder-policy'
const OTHERS = ['/how-to', '/playground', '/modules', '/tutorials/getting-started', '/index', '//']

/**
 * Serves a request listener on a free port for the length of one callback.
 *
 * @param {Function} listener - The request listener.
 * @param {Function} callback - Called with the server's base address.
 * @returns {Promise<*>} What the callback returns.
 */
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

/**
 * The status, headers and body of a GET.
 *
 * @param {string} url - The address.
 * @returns {Promise<{ status: number, headers: object, body: string }>} The response.
 */
const get = (url) =>
  new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = ''
        res.on('data', (chunk) => (body += chunk))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      })
      .on('error', reject)
  })

describe('the header rule', () => {
  test('the front page is isolated, credentialless', () => {
    assert.deepEqual(isolationHeaders('/'), {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    })
  })

  test('no other path is', () => {
    for (const pathname of [...OTHERS, '', '/_nuxt/app.js', '/jsonapi'])
      assert.deepEqual(isolationHeaders(pathname), {}, pathname)
  })

  test("Nuxt's middleware sends it for the front page, with or without a query, and nowhere else", () => {
    const run = (url) => {
      const headers = {}
      let calls = 0
      isolationMiddleware(
        { url },
        { setHeader: (name, value) => (headers[name] = value) },
        () => calls++
      )
      assert.equal(calls, 1)
      return headers
    }
    for (const url of ['/', '/?utm_source=x', '/#try'])
      assert.equal(run(url)['Cross-Origin-Embedder-Policy'], 'credentialless', url)
    for (const url of OTHERS) assert.deepEqual(run(url), {}, url)
  })
})

describe('the page cache', () => {
  test('a stored front page is sent isolated, and a stored other page is not', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'isolation-cache-'))
    const cache = createPageCache({
      dir,
      ttl: 60000,
      render: async (pathname) => ({ html: `<p>stored ${pathname}</p>` }),
    })
    await cache.store('/')
    await cache.store('/how-to')
    const live = (req, res) => res.end(`<p>live ${req.url}</p>`)
    try {
      await withServer(createHandler({ cache, live }), async (base) => {
        const home = await get(`${base}/`)
        assert.equal(home.headers['x-docs-cache'], 'HIT')
        assert.equal(home.headers[COOP], 'same-origin')
        assert.equal(home.headers[COEP], 'credentialless')
        // A query string other than the live keys gets the same stored copy, isolated.
        const tagged = await get(`${base}/?utm_source=x`)
        assert.equal(tagged.body, home.body)
        assert.equal(tagged.headers[COEP], 'credentialless')

        const other = await get(`${base}/how-to`)
        assert.equal(other.headers['x-docs-cache'], 'HIT')
        assert.equal(other.headers[COOP], undefined)
        assert.equal(other.headers[COEP], undefined)
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a live front page is sent isolated, and a live other page is not', async () => {
    const live = (req, res) => res.end('<p>live</p>')
    await withServer(createHandler({ cache: null, live }), async (base) => {
      assert.equal((await get(`${base}/`)).headers[COEP], 'credentialless')
      for (const pathname of ['/how-to', '/playground', '/modules'])
        assert.equal((await get(`${base}${pathname}`)).headers[COEP], undefined, pathname)
    })
  })
})
