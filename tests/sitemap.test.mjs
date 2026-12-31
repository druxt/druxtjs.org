// The sitemap's `<lastmod>`, which only a page authored in Drupal has.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { buildSitemap, lastmod } = require('../nuxt/lib/sitemap.js')
const {
  canvasCollectionUrl,
  canvasDocumentOf,
  collectionUrl,
} = require('../nuxt/lib/drupal-corpus.js')

const doc = (route, over) => ({
  route,
  title: route,
  description: '',
  weight: 0,
  section: route.split('/')[1],
  ...over,
})

/** The `<url>` block for one path. */
const entryFor = (xml, path) =>
  xml.split('</url>').find((block) => block.includes(`<loc>https://druxtjs.org${path}</loc>`))

describe('lastmod', () => {
  test('is the UTC day of the date Drupal gives', () => {
    assert.equal(lastmod('2026-12-08T10:53:04+00:00'), '2026-12-08')
    assert.equal(lastmod('2026-12-09T08:30:00+11:00'), '2026-12-08')
  })

  test('is nothing for a missing or unreadable date', () => {
    for (const value of [undefined, null, '', 'yesterday', 1765190000])
      assert.equal(lastmod(value), null)
  })
})

describe('buildSitemap', () => {
  const xml = buildSitemap([
    doc('/how-to/proxy', { changed: '2026-12-08T10:53:04+00:00' }),
    doc('/api/packages/menu'),
    doc('/how-to/caching', { changed: 'not a date' }),
  ])

  test('a page with a changed date has a lastmod, after its loc', () => {
    assert.match(
      entryFor(xml, '/how-to/proxy'),
      /<loc>https:\/\/druxtjs\.org\/how-to\/proxy<\/loc>\n {4}<lastmod>2026-12-08<\/lastmod>\n {4}<changefreq>/
    )
  })

  test('a generated page and the homepage have none', () => {
    assert.doesNotMatch(entryFor(xml, '/api/packages/menu'), /lastmod/)
    assert.doesNotMatch(entryFor(xml, '/'), /lastmod/)
  })

  test('a date that does not parse is left out, not written wrong', () => {
    assert.doesNotMatch(entryFor(xml, '/how-to/caching'), /lastmod/)
  })
})

describe('the Drupal pages', () => {
  test('both collections ask for the changed date', () => {
    assert.match(
      new URL(collectionUrl('http://drupal')).searchParams.get('fields[node--doc_page]'),
      /\bchanged\b/
    )
    assert.match(
      new URL(canvasCollectionUrl('http://drupal')).searchParams.get(
        'fields[canvas_page--canvas_page]'
      ),
      /\bchanged\b/
    )
  })

  test('a Canvas page carries its changed date', () => {
    const page = {
      attributes: {
        title: 'MCP',
        path: { alias: '/mcp' },
        changed: '2026-12-08T09:50:39+00:00',
        components: [],
      },
    }
    assert.equal(canvasDocumentOf(page).changed, '2026-12-08T09:50:39+00:00')
  })
})
