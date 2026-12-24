// The authored documentation read from Drupal, and merged with the
// generated reference pages, for sitemap.xml and the llms files.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  canvasCollectionUrl,
  canvasDocumentOf,
  collectionUrl,
  fetchDrupalDocs,
  mergeCorpus,
  paragraphMarkdown,
  PARAGRAPH_TYPES,
} = require('../nuxt/lib/drupal-corpus.js')
const { createArtefacts } = require('../nuxt/server/artefacts.js')
const { createHandler } = require('../nuxt/server/page-cache.js')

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

const get = (url) =>
  new Promise((resolve) => {
    http.get(url, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
    })
  })

// A reader that answers the issue and Canvas page collections with none, and
// everything else as the test's own reader does, for tests about pages alone.
const pagesOnly = (fetch) => async (url) =>
  url.includes('/jsonapi/node/docs_issue') || url.includes('/jsonapi/canvas_page/')
    ? { data: [] }
    : fetch(url)

const page = (
  alias,
  { title = 'A page', weight = 0, content = [], type = 'node--doc_page' } = {}
) => ({
  type,
  id: alias,
  attributes: {
    title,
    path: { alias },
    field_description: `About ${alias}`,
    field_weight: weight,
  },
  relationships: { field_content: { data: content } },
})

describe('collectionUrl', () => {
  test('asks only for published pages, with their body', () => {
    const url = new URL(collectionUrl('http://drupal'))
    assert.equal(url.pathname, '/jsonapi/node/doc_page')
    assert.equal(url.searchParams.get('filter[status]'), '1')
    assert.match(url.searchParams.get('include'), /field_content/)
    assert.match(url.searchParams.get('fields[node--doc_page]'), /path/)
  })
})

describe('paragraphMarkdown', () => {
  test('carries authored text through as it was written', () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_text',
      attributes: { field_text: { value: '## Heading\n\nBody.', format: 'docs_markdown' } },
    })
    assert.equal(markdown, '## Heading\n\nBody.')
  })

  test('fences code with its language', () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_code',
      attributes: { field_code: 'npm i druxt-site', field_language: 'sh' },
    })
    assert.equal(markdown, '```sh\nnpm i druxt-site\n```')
  })

  test('fences code that shows a fence with a longer one, so it stays one block', () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_code',
      attributes: { field_code: '# Setup\n\n```sh\nnpm i\n```', field_language: 'md' },
    })
    assert.equal(markdown, '````md\n# Setup\n\n```sh\nnpm i\n```\n````')
  })

  test('keeps a callout as the blockquote it was authored as', () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_callout',
      attributes: { field_callout: { value: '> **Before you start:** read this.' } },
    })
    assert.equal(markdown, '> **Before you start:** read this.')
  })

  test('takes an image down to its alt text and file URL', () => {
    const byId = new Map([
      [
        'media--image:m1',
        {
          relationships: {
            field_media_image: {
              data: { type: 'file--file', id: 'f1', meta: { alt: 'A screenshot' } },
            },
          },
        },
      ],
      ['file--file:f1', { attributes: { uri: { url: '/files/a.png' } } }],
    ])
    const markdown = paragraphMarkdown(
      {
        type: 'paragraph--docs_image',
        relationships: { field_media: { data: { type: 'media--image', id: 'm1' } } },
      },
      byId
    )
    assert.equal(markdown, '![A screenshot](/files/a.png)')
  })

  test('links a live example to its card on the playground, as the site does', () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_live_example',
      attributes: {
        field_example: 'https://develop.druxtjs.org/playground?component=DruxtMenu&backend=mock',
      },
    })
    assert.equal(
      markdown,
      '[Live example: `<DruxtMenu>`](/playground?component=DruxtMenu&backend=mock)'
    )
  })

  test("links a live example to the backend its card renders on, not the editor's", () => {
    const markdown = paragraphMarkdown({
      type: 'paragraph--docs_live_example',
      attributes: {
        field_example: '/playground?component=DruxtMenu&backend=https://drupal.example&name=main',
      },
    })
    assert.equal(
      markdown,
      '[Live example: `<DruxtMenu>`](/playground?component=DruxtMenu&backend=mock&name=main)'
    )
  })

  test('drops a live example whose link is not a playground card', () => {
    for (const field_example of [
      '',
      'not a link',
      '/how-to/theming',
      '/playground?component=DruxtField',
    ])
      assert.equal(
        paragraphMarkdown({ type: 'paragraph--docs_live_example', attributes: { field_example } }),
        ''
      )
  })

  test('asks for every paragraph type it turns into markdown', () => {
    const url = new URL(collectionUrl('https://cms.example'))
    for (const type of PARAGRAPH_TYPES.filter((t) => t !== 'docs_layout_section'))
      assert.ok(url.searchParams.has(`fields[paragraph--${type}]`), type)
  })

  test('writes an Issues list as a link to each issue, with its summary', () => {
    const issues = [
      {
        route: '/how-to/troubleshooting/cors',
        title: 'Blocked by CORS',
        description: 'The browser refuses.',
      },
      { route: '/how-to/troubleshooting/stale', title: 'Old content', description: '' },
    ]
    assert.equal(
      paragraphMarkdown({ type: 'paragraph--docs_issue_list', attributes: {} }, new Map(), issues),
      '- [Blocked by CORS](/how-to/troubleshooting/cors): The browser refuses.\n' +
        '- [Old content](/how-to/troubleshooting/stale)'
    )
    assert.equal(paragraphMarkdown({ type: 'paragraph--docs_issue_list', attributes: {} }), '')
  })

  test('drops a layout section, which is presentation rather than content', () => {
    assert.equal(paragraphMarkdown({ type: 'paragraph--docs_layout_section', attributes: {} }), '')
  })
})

describe('fetchDrupalDocs', () => {
  test('a page carries the date Drupal last saved it', async () => {
    const saved = {
      ...page('/how-to/proxy'),
      attributes: { ...page('/how-to/proxy').attributes, changed: '2026-12-08T10:53:04+00:00' },
    }
    const docs = await fetchDrupalDocs('http://drupal', {
      fetch: pagesOnly(async () => ({ data: [saved, page('/how-to/caching')] })),
    })
    assert.deepEqual(docs.map((doc) => [doc.route, doc.changed]).sort(), [
      ['/how-to/caching', null],
      ['/how-to/proxy', '2026-12-08T10:53:04+00:00'],
    ])
  })

  test('reads a paragraph the collection omitted, in its place, and survives one it cannot', async () => {
    const reference = (id) => ({ type: 'paragraph--docs_text', id })
    const text = (id, value) => ({
      type: 'paragraph--docs_text',
      id,
      attributes: { field_text: { value } },
    })
    const collection = {
      data: [
        {
          attributes: { title: 'T', path: { alias: '/how-to/t' } },
          relationships: {
            field_content: { data: [reference('gone'), reference('old'), reference('kept')] },
          },
        },
      ],
      included: [text('kept', 'Third')],
    }
    const docs = await fetchDrupalDocs('http://drupal', {
      log: () => {},
      fetch: pagesOnly(async (url) => {
        if (url.endsWith('/docs_text/old')) return { data: text('old', 'Second') }
        if (url.endsWith('/docs_text/gone')) throw new Error('403')
        return collection
      }),
    })
    assert.equal(docs[0].content, 'Second\n\nThird')
  })

  test('reads a page into the shape the indexes take', async () => {
    const answer = {
      data: [
        page('/how-to/proxy', {
          title: 'Proxy',
          weight: 3,
          content: [{ type: 'paragraph--docs_text', id: 'p1' }],
        }),
      ],
      included: [
        { type: 'paragraph--docs_text', id: 'p1', attributes: { field_text: { value: 'Body.' } } },
      ],
    }
    const docs = await fetchDrupalDocs('http://drupal', { fetch: pagesOnly(async () => answer) })
    assert.deepEqual(docs, [
      {
        route: '/how-to/proxy',
        title: 'Proxy',
        description: 'About /how-to/proxy',
        weight: 3,
        section: 'how-to',
        changed: null,
        content: 'Body.',
      },
    ])
  })

  test('follows pagination to the end', async () => {
    const pages = [
      { data: [page('/a')], links: { next: { href: 'http://drupal/next' } } },
      { data: [page('/b')] },
    ]
    let call = 0
    const docs = await fetchDrupalDocs('http://drupal', {
      fetch: pagesOnly(async () => pages[call++]),
    })
    assert.deepEqual(
      docs.map((doc) => doc.route),
      ['/a', '/b']
    )
  })

  // Returning a partial corpus would be cached as a good answer, and an
  // index that has silently lost the authored pages reads to a crawler as
  // those pages having been removed. Failing keeps the previous answer.
  test('fails rather than reporting a corpus it could not read', async () => {
    const lines = []
    await assert.rejects(
      () =>
        fetchDrupalDocs('http://drupal', {
          fetch: async () => null,
          log: (line) => lines.push(line),
        }),
      /did not answer with a page of documents/
    )
    assert.match(lines[0], /no usable answer/)
  })

  test('fails when a later page of results is unreadable, rather than truncating', async () => {
    const answers = [{ data: [page('/a')], links: { next: { href: 'http://drupal/next' } } }, null]
    let call = 0
    await assert.rejects(
      () =>
        fetchDrupalDocs('http://drupal', {
          fetch: pagesOnly(async () => answers[call++]),
          log: () => {},
        }),
      /did not answer with a page of documents/
    )
  })

  // The same truncation as an unreadable page, reached by a different door:
  // running out of requests while Drupal still has pages to give.
  test('fails rather than stopping halfway when there are more pages than it will read', async () => {
    const lines = []
    let served = 0
    await assert.rejects(
      () =>
        fetchDrupalDocs('http://drupal', {
          log: (line) => lines.push(line),
          // Always another page, so the request limit is what ends it.
          fetch: pagesOnly(async () => ({
            data: [page(`/how-to/page-${served++}`)],
            links: { next: { href: 'http://drupal/next' } },
          })),
        }),
      /more pages than/
    )
    assert.match(lines[0], /still paginating/)
  })

  test('skips a page with no usable alias', async () => {
    const broken = { type: 'node--doc_page', id: 'x', attributes: { title: 'No alias', path: {} } }
    const docs = await fetchDrupalDocs('http://drupal', {
      fetch: pagesOnly(async () => ({ data: [broken] })),
    })
    assert.deepEqual(docs, [])
  })

  // An issue has no page of its own, but it has its own URL, which opens
  // the troubleshooting page at it. A question about an error message is
  // best answered with that URL, so each issue is its own entry, and the
  // page lists them where its Issues list is.
  test('gives each issue its own entry, and links them from the page that lists them', async () => {
    const urls = []
    const docs = await fetchDrupalDocs('http://drupal', {
      fetch: async (url) => {
        urls.push(url)
        if (url.includes('/jsonapi/canvas_page/')) return { data: [] }
        if (url.includes('/jsonapi/node/docs_issue'))
          return {
            data: [
              page('/how-to/troubleshooting/cors', {
                type: 'node--docs_issue',
                title: 'Blocked by CORS',
                content: [{ type: 'paragraph--docs_text', id: 'fix' }],
              }),
            ],
            included: [
              {
                type: 'paragraph--docs_text',
                id: 'fix',
                attributes: { field_text: { value: 'Allow the origin.' } },
              },
            ],
          }
        return {
          data: [
            page('/how-to/troubleshooting', {
              title: 'Troubleshooting',
              content: [{ type: 'paragraph--docs_issue_list', id: 'list' }],
            }),
          ],
          included: [{ type: 'paragraph--docs_issue_list', id: 'list', attributes: {} }],
        }
      },
    })
    assert.deepEqual(
      docs.map(({ route, content }) => [route, content]),
      [
        [
          '/how-to/troubleshooting',
          '- [Blocked by CORS](/how-to/troubleshooting/cors): About /how-to/troubleshooting/cors',
        ],
        ['/how-to/troubleshooting/cors', 'Allow the origin.'],
      ]
    )
    assert.ok(new URL(urls[0]).searchParams.has('fields[node--docs_issue]'))
  })

  test('fails rather than leaving the issues out when they cannot be read', async () => {
    await assert.rejects(
      () =>
        fetchDrupalDocs('http://drupal', {
          fetch: async (url) =>
            url.includes('/jsonapi/node/docs_issue') ? null : { data: [page('/a')] },
          log: () => {},
        }),
      /did not answer with a page of documents/
    )
  })
})

describe('mergeCorpus', () => {
  test('gives a route that exists in both to Drupal', () => {
    const merged = mergeCorpus(
      [{ route: '/how-to/proxy', title: 'From Drupal' }],
      [{ route: '/how-to/proxy', title: 'From the file' }]
    )
    assert.equal(merged.length, 1)
    assert.equal(merged[0].title, 'From Drupal')
  })

  test('gives a module page that exists in both to the file the site serves', () => {
    const routes = ['/modules', '/modules/druxt', '/modules/druxt/deprecations']
    const merged = mergeCorpus(
      routes.map((route) => ({ route, title: 'From Drupal' })),
      routes.map((route) => ({ route, title: 'From the file' }))
    )
    assert.deepEqual(
      merged.map((doc) => [doc.route, doc.title]),
      routes.map((route) => [route, 'From the file'])
    )
  })

  test('takes the last of two authored copies of a module page with no file', () => {
    const merged = mergeCorpus(
      [
        { route: '/modules/extra', title: 'First' },
        { route: '/modules/extra', title: 'Last' },
      ],
      []
    )
    assert.deepEqual(
      merged.map((doc) => doc.title),
      ['Last']
    )
  })

  test('keeps an authored module page that has no file', () => {
    const merged = mergeCorpus([{ route: '/modules/extra', title: 'From Drupal' }], [])
    assert.equal(merged[0].title, 'From Drupal')
  })

  test('keeps a generated page Drupal has no node for', () => {
    const merged = mergeCorpus([{ route: '/how-to/proxy' }], [{ route: '/api/druxt' }])
    assert.deepEqual(
      merged.map((doc) => doc.route),
      ['/api/druxt', '/how-to/proxy']
    )
  })

  test('survives either side being empty', () => {
    assert.deepEqual(mergeCorpus([], []), [])
    assert.equal(mergeCorpus(null, [{ route: '/a' }]).length, 1)
    assert.equal(mergeCorpus([{ route: '/a' }], null).length, 1)
  })
})

describe('artefacts', () => {
  const corpusOf = (routes) =>
    routes.map((route) => ({
      route,
      title: route,
      description: route,
      weight: 0,
      section: route.split('/')[1] || null,
      content: 'Body.',
    }))

  const serve = (options) =>
    createArtefacts({
      baseUrl: 'http://drupal',
      contentDir: '/nowhere',
      origin: 'https://druxtjs.org',
      readGenerated: () => [],
      ...options,
    })

  test('serves the three indexes, and leaves every other asset alone', async () => {
    const artefacts = serve({ fetchDocs: async () => corpusOf(['/how-to/proxy']) })
    const handler = createHandler({
      cache: null,
      artefacts,
      live: (req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('static middleware')
      },
    })
    await withServer(handler, async (base) => {
      const sitemap = await get(`${base}/sitemap.xml`)
      assert.equal(sitemap.status, 200)
      assert.match(sitemap.headers['content-type'], /application\/xml/)
      assert.match(sitemap.body, /<loc>https:\/\/druxtjs\.org\/how-to\/proxy<\/loc>/)

      for (const path of ['/llms.txt', '/llms-full.txt']) {
        const answer = await get(base + path)
        assert.equal(answer.status, 200, path)
        assert.match(answer.headers['content-type'], /text\/plain/, path)
      }

      // The asset test would otherwise send every .txt and .xml to the
      // static middleware; only these three are intercepted.
      for (const path of ['/robots.txt', '/manifest.xml']) {
        const answer = await get(base + path)
        assert.equal(answer.body, 'static middleware', path)
      }
    })
  })

  test('logs a page that breaks the outline of llms-full.txt, and still serves it', async () => {
    const lines = []
    const broken = corpusOf(['/how-to/proxy']).map((doc) => ({ ...doc, content: '```sh\n# .env' }))
    const artefacts = serve({ fetchDocs: async () => broken, log: (line) => lines.push(line) })
    await withServer(createHandler({ cache: null, artefacts, live: () => {} }), async (base) => {
      assert.equal((await get(`${base}/llms-full.txt`)).status, 200)
    })
    assert.ok(
      lines.some((line) =>
        /llms-full\.txt outline broken: \/how-to\/proxy line 1: code fence never closes/.test(line)
      )
    )
  })

  test('holds a built index for its time to live, then rebuilds', async () => {
    let reads = 0
    const artefacts = serve({
      ttl: 40,
      fetchDocs: async () => {
        reads += 1
        return corpusOf([`/page-${reads}`])
      },
    })
    const handler = createHandler({ cache: null, artefacts, live: (req, res) => res.end() })
    await withServer(handler, async (base) => {
      const first = await get(`${base}/sitemap.xml`)
      assert.match(first.body, /page-1/)
      // A second index inside the window reuses the same corpus read.
      await get(`${base}/llms.txt`)
      assert.equal(reads, 1)

      await new Promise((resolve) => setTimeout(resolve, 60))
      const later = await get(`${base}/sitemap.xml`)
      assert.match(later.body, /page-2/)
      assert.equal(reads, 2)
    })
  })

  test('serves the previous answer rather than an error when a rebuild fails', async () => {
    let fail = false
    const artefacts = serve({
      ttl: 20,
      fetchDocs: async () => {
        if (fail) throw new Error('Drupal is down')
        return corpusOf(['/how-to/proxy'])
      },
    })
    const handler = createHandler({ cache: null, artefacts, live: (req, res) => res.end() })
    await withServer(handler, async (base) => {
      assert.match((await get(`${base}/sitemap.xml`)).body, /how-to\/proxy/)
      fail = true
      await new Promise((resolve) => setTimeout(resolve, 40))
      const stale = await get(`${base}/sitemap.xml`)
      assert.equal(stale.status, 200)
      assert.match(stale.body, /how-to\/proxy/)
    })
  })

  // `/mcp` reads the corpus on every call, so a Drupal that is restarting
  // must not take the docs server down with it.
  test('the corpus stays the last good one while Drupal fails, and is read again after', async () => {
    let reads = 0
    let fail = false
    const artefacts = serve({
      ttl: 20,
      retry: 40,
      fetchDocs: async () => {
        reads += 1
        if (fail) throw new Error('Drupal is down')
        return corpusOf([`/page-${reads}`])
      },
    })
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const routes = async () => (await artefacts.corpus()).map((doc) => doc.route)
    assert.deepEqual(await routes(), ['/page-1'])
    fail = true
    await wait(30)
    assert.deepEqual(await routes(), ['/page-1'])
    assert.deepEqual(await routes(), ['/page-1'])
    assert.equal(reads, 2, 'one read for the length of the retry')
    fail = false
    await wait(60)
    assert.deepEqual(await routes(), ['/page-3'])
  })

  test('every caller waiting on a read that fails gets the last good corpus', async () => {
    let fail = false
    const artefacts = serve({
      ttl: 20,
      fetchDocs: async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
        if (fail) throw new Error('Drupal is down')
        return corpusOf(['/how-to/proxy'])
      },
    })
    await artefacts.corpus()
    fail = true
    await new Promise((resolve) => setTimeout(resolve, 30))
    const answers = await Promise.all([artefacts.corpus(), artefacts.corpus()])
    assert.deepEqual(
      answers.map((docs) => docs.map((doc) => doc.route)),
      [['/how-to/proxy'], ['/how-to/proxy']]
    )
  })

  test('an index built from the last good corpus is rebuilt once Drupal answers', async () => {
    let reads = 0
    let fail = false
    const artefacts = serve({
      ttl: 300,
      retry: 40,
      fetchDocs: async () => {
        reads += 1
        if (fail) throw new Error('Drupal is down')
        return corpusOf([`/page-${reads}`])
      },
    })
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const handler = createHandler({ cache: null, artefacts, live: (req, res) => res.end() })
    await withServer(handler, async (base) => {
      assert.match((await get(`${base}/sitemap.xml`)).body, /page-1/)
      fail = true
      await wait(320)
      assert.match((await get(`${base}/sitemap.xml`)).body, /page-1/)
      fail = false
      await wait(60)
      assert.match((await get(`${base}/sitemap.xml`)).body, /page-3/)
    })
  })

  // The defect this guards: the fetcher used to swallow a Drupal failure and
  // answer with an empty list, which the cache then held as a good corpus.
  // The two are wired together here rather than with an injected stub, so a
  // regression in either one is caught.
  test('a Drupal failure leaves the previous index standing, rather than publishing one without it', async () => {
    let drupalUp = true
    const artefacts = createArtefacts({
      baseUrl: 'http://drupal',
      contentDir: '/nowhere',
      origin: 'https://druxtjs.org',
      ttl: 20,
      readGenerated: () => [
        {
          route: '/api/druxt',
          title: 'API',
          description: 'x',
          weight: 0,
          section: 'api',
          content: '',
        },
      ],
      // The real fetcher, given a reader that fails the way getJson does.
      fetchDocs: (url, options) =>
        fetchDrupalDocs(url, {
          ...options,
          log: () => {},
          fetch: pagesOnly(async () => (drupalUp ? { data: [page('/how-to/proxy')] } : null)),
        }),
    })
    const handler = createHandler({ cache: null, artefacts, live: (req, res) => res.end() })
    await withServer(handler, async (base) => {
      const first = await get(`${base}/sitemap.xml`)
      assert.match(first.body, /how-to\/proxy/, 'the authored page is there while Drupal answers')

      drupalUp = false
      await new Promise((resolve) => setTimeout(resolve, 40))
      const after = await get(`${base}/sitemap.xml`)
      assert.equal(after.status, 200)
      assert.match(
        after.body,
        /how-to\/proxy/,
        'the authored page survives Drupal being unreachable'
      )
    })
  })

  test('answers 503 when it has never built and cannot', async () => {
    const artefacts = serve({
      fetchDocs: async () => {
        throw new Error('Drupal is down')
      },
    })
    const handler = createHandler({ cache: null, artefacts, live: (req, res) => res.end() })
    await withServer(handler, async (base) => {
      const answer = await get(`${base}/sitemap.xml`)
      assert.equal(answer.status, 503)
      assert.equal(answer.headers['retry-after'], '60')
    })
  })
})

describe('Canvas pages', () => {
  const canvasPage = (alias, attributes = {}) => ({
    type: 'canvas_page--canvas_page',
    id: alias,
    attributes: { title: 'A page', status: true, path: { alias }, components: [], ...attributes },
  })
  const instance = (inputs) => ({ component_id: 'js.prose', inputs_resolved: inputs })

  test('a page is a document: its sections as headings, its formatted text as markdown', () => {
    const doc = canvasDocumentOf(
      canvasPage('/mcp', {
        title: 'The docs server',
        description: 'A read-only server.',
        components: [
          {
            component_id: 'js.page-header',
            inputs_resolved: { heading: 'The docs server', lead: 'A read-only server.' },
          },
          instance({
            heading: 'Use it',
            text: '<p>Ask <strong>your agent</strong>, or read <a href="/how-to">a guide</a>.</p><ul><li>One &amp; two</li><li>Three</li></ul>',
          }),
          { component_id: 'js.mcp-install', inputs_resolved: {} },
        ],
      })
    )
    assert.deepEqual(doc, {
      route: '/mcp',
      title: 'The docs server',
      description: 'A read-only server.',
      weight: 0,
      section: 'mcp',
      changed: null,
      content:
        'A read-only server.\n\n## Use it\n\nAsk **your agent**, or read [a guide](/how-to).\n\n- One & two\n- Three',
    })
  })

  // The header draws its lead, so a page that is a header alone still has a
  // body, and the docs MCP server keeps it.
  test("a page header's lead is part of the page's text", () => {
    const doc = canvasDocumentOf(
      canvasPage('/requirements', {
        title: 'Example',
        components: [
          {
            component_id: 'js.page-header',
            inputs_resolved: { heading: 'Example', lead: 'Requires Drupal 11.' },
          },
        ],
      })
    )
    assert.equal(doc.content, 'Requires Drupal 11.')
  })

  test('a list inside a list item stays a list of its own, indented', () => {
    const doc = canvasDocumentOf(
      canvasPage('/lists', {
        components: [
          instance({
            text: '<p>Before</p><ul><li>Parent<ul><li>Child</li><li>Second child</li></ul></li><li>Next</li></ul><p>After</p>',
          }),
        ],
      })
    )
    assert.equal(doc.content, 'Before\n\n- Parent\n  - Child\n  - Second child\n- Next\n\nAfter')
  })

  test("an unpublished page, one without a path, and the front page's are left out", () => {
    assert.equal(canvasDocumentOf(canvasPage('/draft', { status: false })), null)
    assert.equal(canvasDocumentOf(canvasPage(null)), null)
    assert.equal(canvasDocumentOf(canvasPage('/home')), null)
  })

  test('are read with the documentation, after its pages', async () => {
    const docs = await fetchDrupalDocs('http://drupal', {
      fetch: async (url) => {
        if (url === canvasCollectionUrl('http://drupal')) return { data: [canvasPage('/mcp')] }
        return { data: url.includes('/doc_page') ? [page('/how-to/a')] : [] }
      },
    })
    assert.deepEqual(
      docs.map((doc) => doc.route),
      ['/how-to/a', '/mcp']
    )
  })

  test('a collection that cannot be read fails the corpus', async () => {
    await assert.rejects(
      () =>
        fetchDrupalDocs('http://drupal', {
          fetch: async (url) => (url.includes('/canvas_page/') ? null : { data: [] }),
        }),
      /did not answer with a page of documents/
    )
  })
})
