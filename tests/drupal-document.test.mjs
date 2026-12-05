// What a documentation page reads beside its own fields: the pages an
// editor lists under "Where to go next".
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { nextSteps } = await import('../nuxt/lib/drupal-document.js')

// The links an editor lists under "Where to go next": a page on this site is
// shown as it is now, anything else as the editor wrote it.
describe('nextSteps', () => {
  const links = [
    { uri: 'entity:node/2', title: 'Old caching title', resolvable_uri: '/how-to/caching' },
    {
      uri: 'internal:/api/packages/schema',
      title: 'DruxtSchema API reference',
      resolvable_uri: '/api/packages/schema',
    },
    { uri: 'entity:node/9', title: 'Gone', resolvable_uri: '/how-to/gone' },
    {
      uri: 'https://demo.druxtjs.org',
      title: 'The demo site',
      resolvable_uri: 'https://demo.druxtjs.org',
    },
  ]
  const pages = {
    data: [
      {
        attributes: {
          drupal_internal__nid: 2,
          title: 'Caching',
          field_description: 'Drupal decides.',
          path: { alias: '/how-to/caching-now' },
        },
      },
    ],
  }

  test('resolves a page link to the page as it is now, in one request, and keeps other links', async () => {
    const calls = []
    const store = { dispatch: async (action, payload) => (calls.push({ action, payload }), pages) }
    const items = await nextSteps(store, links)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].action, 'druxt/getCollection')
    assert.equal(calls[0].payload.type, 'node--doc_page')
    assert.equal(calls[0].payload.query['filter[nid][condition][operator]'], 'IN')
    assert.deepEqual(
      [
        calls[0].payload.query['filter[nid][condition][value][0]'],
        calls[0].payload.query['filter[nid][condition][value][1]'],
      ],
      [2, 9]
    )
    assert.deepEqual(items, [
      { text: 'Caching', to: '/how-to/caching-now', description: 'Drupal decides.' },
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
      // A page that no longer answers keeps its stored path and text.
      { text: 'Gone', to: '/how-to/gone', description: '' },
      // An absolute URL is kept whole, for the component to open as a link out.
      { text: 'The demo site', to: 'https://demo.druxtjs.org', description: '' },
    ])
  })

  test('keeps the stored title and path of every link when the lookup fails', async () => {
    const store = {
      dispatch: async () => {
        throw new Error('503')
      },
    }
    assert.deepEqual(await nextSteps(store, links), [
      { text: 'Old caching title', to: '/how-to/caching', description: '' },
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
      { text: 'Gone', to: '/how-to/gone', description: '' },
      { text: 'The demo site', to: 'https://demo.druxtjs.org', description: '' },
    ])
  })

  test('asks nothing without page links, and is empty without links', async () => {
    const store = { dispatch: async () => assert.fail('no request expected') }
    assert.deepEqual(await nextSteps(store, [links[1]]), [
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
    ])
    assert.deepEqual(await nextSteps(store, []), [])
    assert.deepEqual(await nextSteps(store, undefined), [])
  })
})
