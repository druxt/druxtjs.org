// The view a signed-in editor reads a page in: the revision its URL names,
// what happens to it between pages, and the published page Drupal's refusal
// of a revision falls back to.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const { viewFor } = await import('../nuxt/lib/editor-view.js')
const { publishedFallback } = await import('../nuxt/lib/working-copy.js')

const route = (path, query = {}) => ({
  path,
  query,
  fullPath: `${path}?${new URLSearchParams(query)}`,
})

describe('viewFor', () => {
  test('reads the revision and the diff a shared URL names', () => {
    const editor = { version: 'working-copy', page: null }
    assert.deepEqual(viewFor(editor, route('/how-to/proxy', { revision: '52', diff: '1' })), {
      version: 'id:52',
      compare: true,
      left: false,
    })
    assert.equal(viewFor(editor, route('/how-to/proxy', { revision: 'live' })).version, 'published')
  })

  test('the first page an editor opens keeps the default view', () => {
    const view = viewFor({ version: 'working-copy', page: null }, route('/how-to/proxy'))
    assert.deepEqual(view, { version: 'working-copy', compare: false, left: false })
  })

  // A revision id names a revision of one node. The selection is one value
  // for the whole app, so carrying `id:52` to the next page asked Drupal for
  // a revision that page does not have.
  test('a revision id chosen on another page is dropped, with its revisions', () => {
    const editor = { version: 'id:52', page: { path: '/how-to/proxy' } }
    const view = viewFor(editor, route('/how-to/other'), route('/how-to/proxy', { revision: '52' }))
    assert.deepEqual(view, { version: 'working-copy', compare: false, left: true })
  })

  test('a revision id is kept on the page it was chosen on', () => {
    const editor = { version: 'id:52', page: { path: '/how-to/proxy' } }
    const at = route('/how-to/proxy', { revision: '52' })
    assert.equal(viewFor(editor, at, at).version, 'id:52')
    // A trailing slash is the same page.
    assert.equal(viewFor(editor, route('/how-to/proxy/', { revision: '52' })).left, false)
  })

  test('a view that belongs to no single page survives the move', () => {
    for (const version of ['published', 'working-copy']) {
      const editor = { version, page: { path: '/how-to/proxy' } }
      assert.equal(viewFor(editor, route('/how-to/other'), route('/how-to/proxy')).version, version)
    }
  })

  test('a navigation on the same page that drops the revision goes back to the working copy', () => {
    const editor = { version: 'published', page: { path: '/how-to/proxy' } }
    const view = viewFor(
      editor,
      route('/how-to/proxy'),
      route('/how-to/proxy', { revision: 'live' })
    )
    assert.equal(view.version, 'working-copy')
  })

  test('a revision the URL names on arrival from another page is the one read', () => {
    const editor = { version: 'working-copy', page: { path: '/how-to/proxy' } }
    const view = viewFor(editor, route('/how-to/other', { revision: '60' }), route('/how-to/proxy'))
    assert.deepEqual(view, { version: 'id:60', compare: false, left: true })
  })
})

describe('publishedFallback', () => {
  const page = '/jsonapi/node/doc_page/11111111-2222-3333-4444-555555555555'

  test('is the published page for a revision this account may not read, or the page never had', () => {
    assert.equal(publishedFallback(`${page}?resourceVersion=rel:working-copy`, 403), page)
    assert.equal(
      publishedFallback(`${page}?include=field_content&resourceVersion=id:52&fields[x]=y`, 404),
      `${page}?include=field_content&fields[x]=y`
    )
  })

  test("is nothing for any other failure, so the failure is the page's", () => {
    assert.equal(publishedFallback(`${page}?resourceVersion=id:52`, 503), null)
    // The published page was refused: there is nothing further to fall back to.
    assert.equal(publishedFallback(`${page}?include=field_content`, 403), null)
    // Only a page is versioned here.
    assert.equal(
      publishedFallback(
        '/jsonapi/paragraph/docs_text/11111111-2222-3333-4444-555555555555?resourceVersion=id:9',
        403
      ),
      null
    )
  })
})

// The site renders a Drupal page the way Druxt does: DruxtRouter's route,
// DruxtEntity's wrapper and the display's own fields.
describe('a Drupal page is rendered by Druxt', () => {
  const read = (file) => readFileSync(new URL(`../nuxt/${file}`, import.meta.url), 'utf8')

  test('DruxtRouter owns every path no page overrides', () => {
    assert.match(read('nuxt.config.js'), /router: \{ wildcard: true \}/)
    for (const page of ['tutorials', 'how-to', 'explanation', 'mcp', 'privacy']) {
      assert.equal(existsSync(new URL(`../nuxt/pages/${page}.vue`, import.meta.url)), false, page)
    }
  })

  test("each page wrapper renders the display's body field, as DruxtField gives it", () => {
    for (const wrapper of ['DocPageFull', 'DocsIssueFull', 'DocsIssueDefault']) {
      const source = read(`components/druxt/entity/node/${wrapper}.vue`)
      assert.match(source, /<slot name="field_content" \/>/, wrapper)
      assert.doesNotMatch(source, /getResource|axios/, wrapper)
    }
  })

  test('an issue has a full display for its own page', () => {
    const display = new URL(
      '../drupal/config/sync/core.entity_view_display.node.docs_issue.full.yml',
      import.meta.url
    )
    assert.match(readFileSync(display, 'utf8'), /field_content:\n\s+type: layout_paragraphs/)
  })
})
