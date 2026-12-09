/**
 * The titles a page's head carries where the document's own title is not
 * enough: a module's guide and its API index share one, the API index is
 * titled 'Packages', and a troubleshooting issue stands without the suffix.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

const { SITE_TITLE, SITE_DESCRIPTION, SECTIONS, pageTitle, bareTitle } = (
  await import('../nuxt/lib/site.js')
).default

describe('pageTitle', () => {
  it("tells a module's guide from its API index", () => {
    assert.equal(pageTitle('Breadcrumb', '/modules/breadcrumb'), 'Breadcrumb module')
    assert.equal(
      pageTitle('Breadcrumb', '/api/packages/breadcrumb/'),
      'druxt-breadcrumb API reference'
    )
  })

  it('names the core package without a prefix', () => {
    assert.equal(pageTitle('Druxt', '/api/packages/druxt'), 'druxt API reference')
  })

  it('titles the API index for what it is', () => {
    assert.equal(pageTitle('Packages', '/api'), 'API reference')
  })

  it('leaves every other page with its own title', () => {
    assert.equal(pageTitle('Theming', '/how-to/theming'), 'Theming')
    assert.equal(pageTitle('Druxt modules', '/modules'), 'Druxt modules')
    assert.equal(pageTitle('Deprecations', '/modules/entity/deprecations'), 'Deprecations')
    assert.equal(
      pageTitle('DruxtEntity', '/api/packages/entity/components/DruxtEntity'),
      'DruxtEntity'
    )
    assert.equal(pageTitle('', '/modules/entity'), '')
  })
})

describe('bareTitle', () => {
  it('is true for an issue page only', () => {
    assert.equal(bareTitle('/how-to/troubleshooting/builds-fail-on-windows/'), true)
    assert.equal(bareTitle('/how-to/troubleshooting'), false)
    assert.equal(bareTitle('/how-to/theming'), false)
    assert.equal(bareTitle('/'), false)
  })
})

describe('the site in a search result', () => {
  it('says Drupal and Nuxt in the title and the description', () => {
    for (const text of [SITE_TITLE, SITE_DESCRIPTION]) {
      assert.match(text, /Drupal/)
      assert.match(text, /Nuxt/)
    }
  })

  it('keeps every description within what a result shows', () => {
    assert.ok(SITE_DESCRIPTION.length <= 160)
    for (const [name, { description }] of Object.entries(SECTIONS))
      assert.ok(description.length <= 160, name)
  })
})
