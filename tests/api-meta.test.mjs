// The title and description of a generated API page, which are read from the
// page's body because docgen writes neither into its frontmatter.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { apiDescription, apiKind, apiTitle } = await import('../nuxt/utils/api-meta.js')

/** A document whose body is a heading and the given paragraphs. */
const doc = (title, ...texts) => ({
  title,
  body: {
    children: [
      { type: 'element', tag: 'h2', children: [{ type: 'text', value: title }] },
      ...texts.map((value) => ({ type: 'element', tag: 'p', children: [{ type: 'text', value }] })),
    ],
  },
})

describe('apiDescription', () => {
  test('joins the opening paragraphs and leads with the package', () => {
    const page = doc(
      'DruxtBreadcrumbModule',
      'The Nuxt.js module function.',
      'Installs the DruxtBreadcrumb component and the Druxt and DruxtRouter\ndependencies in a Nuxt.js frontend.',
      'Example: nuxt.config.js'
    )
    assert.equal(
      apiDescription(page, '/api/packages/breadcrumb'),
      'druxt-breadcrumb: The Nuxt.js module function. Installs the DruxtBreadcrumb component and the Druxt and DruxtRouter dependencies in a Nuxt.js frontend.'
    )
  })

  test('two packages that open with the same sentence get different descriptions', () => {
    const page = doc('Module', 'The Nuxt.js module function.')
    assert.notEqual(
      apiDescription(page, '/api/packages/menu/nuxtModule'),
      apiDescription(page, '/api/packages/views/nuxtModule')
    )
  })

  test('the framework package is named without a prefix', () => {
    assert.equal(
      apiDescription(
        doc('DruxtClient', 'The Druxt JSON:API client.'),
        '/api/packages/druxt/client'
      ),
      'druxt: The Druxt JSON:API client.'
    )
  })

  test('a deprecation notice follows what the page documents', () => {
    const page = doc(
      'DruxtFieldBasicString',
      'Deprecated in druxt-entity:0.16.0, removed from druxt-entity:2.0.0.',
      "Renders a basic string field's values as HTML."
    )
    assert.equal(
      apiDescription(page, '/api/packages/entity/components/fields/DruxtFieldBasicString'),
      "Renders a basic string field's values as HTML. Deprecated in druxt-entity:0.16.0, removed from druxt-entity:2.0.0."
    )
  })

  test('stops at the first label line, before the text of a member', () => {
    const page = doc('DruxtMenu', 'DruxtMenu class.', 'Kind: global class', 'Gets the menu items.')
    assert.equal(apiDescription(page, '/api/packages/menu/menu'), 'druxt-menu: DruxtMenu class.')
  })

  test('stops adding paragraphs once there is a full snippet', () => {
    const long =
      'A sentence that is long enough on its own to fill the whole of a search result snippet without any help at all.'
    const page = doc('Thing', long, 'A second paragraph.')
    assert.equal(apiDescription(page, '/api/packages/site/thing'), `druxt-site: ${long}`)
  })

  test('a frontmatter description wins', () => {
    assert.equal(
      apiDescription({ description: 'Written by hand.' }, '/api/packages/site'),
      'Written by hand.'
    )
  })

  test('a page with no prose has no description', () => {
    assert.equal(apiDescription(doc('Empty'), '/api/packages/site/empty'), '')
    assert.equal(apiDescription(undefined, '/api'), '')
  })
})

describe('apiTitle', () => {
  test('names a class, ahead of the package suffix', () => {
    const page = doc('DruxtMenu (druxt-menu)', 'DruxtMenu class.', 'Kind: global class')
    assert.equal(apiTitle(page), 'DruxtMenu class (druxt-menu)')
  })

  test('names a typedef', () => {
    assert.equal(
      apiTitle(doc('Schema (druxt-schema)', 'The object.', 'Kind: global typedef')),
      'Schema typedef (druxt-schema)'
    )
    assert.equal(
      apiTitle(doc('MenuOptions', 'Options.', 'Kind: global typedef')),
      'MenuOptions typedef'
    )
  })

  test('leaves a component, a mixin and a function as they are', () => {
    assert.equal(
      apiTitle(doc('DruxtMenu (druxt-menu)', 'The component.', 'Example: a menu')),
      'DruxtMenu (druxt-menu)'
    )
    assert.equal(
      apiTitle(doc('DruxtMenuMixin', 'The mixin.', 'Kind: global mixin')),
      'DruxtMenuMixin'
    )
    assert.equal(
      apiTitle(doc('DruxtMenuNuxtModule', 'The module.', 'Kind: global function')),
      'DruxtMenuNuxtModule'
    )
  })

  test('reads the kind of the page, not of a member further down', () => {
    const page = doc(
      'DruxtMenu (druxt-menu)',
      'The component.',
      'Example: a menu',
      'Kind: global typedef'
    )
    assert.equal(apiKind(page), null)
    assert.equal(apiTitle(page), 'DruxtMenu (druxt-menu)')
  })

  test('does not repeat a kind the title already has', () => {
    assert.equal(apiTitle(doc('Schema class', 'The class.', 'Kind: global class')), 'Schema class')
  })
})
