// Old URLs go where the page went: the pre-restructure paths, the .html
// reference pages, and everything on a package subdomain.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { PATHS, HOST_PATHS, redirectFor } = (await import('../nuxt/server/redirects.js')).default

describe('redirectFor', () => {
  test("sends the troubleshooting search's old key on to the view's filter key", () => {
    assert.equal(
      redirectFor('druxtjs.org', '/how-to/troubleshooting', '?q=cors'),
      '/how-to/troubleshooting?filter[q]=cors'
    )
    assert.equal(
      redirectFor('druxtjs.org', '/how-to/troubleshooting', '?area=backend&q=cors+policy'),
      '/how-to/troubleshooting?area=backend&filter[q]=cors+policy'
    )
    assert.equal(
      redirectFor('druxtjs.org', '/how-to/troubleshooting/cors', '?q=x'),
      '/how-to/troubleshooting/cors?filter[q]=x'
    )
    // An empty search is dropped, and a URL with the new key is served as it is.
    assert.equal(
      redirectFor('druxtjs.org', '/how-to/troubleshooting', '?q='),
      '/how-to/troubleshooting'
    )
    assert.equal(redirectFor('druxtjs.org', '/how-to/troubleshooting', '?filter[q]=cors'), null)
    assert.equal(redirectFor('druxtjs.org', '/how-to/troubleshooting', '?q=a&filter[q]=b'), null)
    // The key means nothing anywhere else.
    assert.equal(redirectFor('druxtjs.org', '/tutorials', '?q=cors'), null)
  })
  test('sends the old guide paths to the pages they became, with or without a trailing slash', () => {
    assert.equal(redirectFor('druxtjs.org', '/guide/proxy'), '/how-to/proxy')
    assert.equal(redirectFor('druxtjs.org', '/guide/proxy/'), '/how-to/proxy')
    assert.equal(redirectFor('www.druxtjs.org', '/guide'), 'https://druxtjs.org/tutorials')
    assert.equal(
      redirectFor('nuxt.example', '/guide/deprecations.html'),
      '/modules/druxt/deprecations'
    )
  })

  test('redirects www to the apex, keeping the path and query', () => {
    assert.equal(
      redirectFor('www.druxtjs.org', '/guide/getting-started', '?a=1'),
      'https://druxtjs.org/tutorials/getting-started?a=1'
    )
    assert.equal(redirectFor('www.druxtjs.org', '/'), 'https://druxtjs.org/')
    assert.equal(
      redirectFor('www.druxtjs.org', '/how-to/proxy'),
      'https://druxtjs.org/how-to/proxy'
    )
    assert.equal(redirectFor('www.druxtjs.org:443', '/modules'), 'https://druxtjs.org/modules')
    // Host names are case-insensitive.
    assert.equal(redirectFor('WWW.DRUXTJS.ORG', '/modules'), 'https://druxtjs.org/modules')
  })

  test("sends the front page's Drupal path to the root", () => {
    assert.equal(redirectFor('druxtjs.org', '/home'), '/')
    assert.equal(redirectFor('druxtjs.org', '/home/'), '/')
    assert.equal(redirectFor('www.druxtjs.org', '/home'), 'https://druxtjs.org/')
    assert.equal(redirectFor('druxtjs.org', '/homepage'), null)
  })

  test('sends the example apps page to the examples list that took its place', () => {
    assert.equal(redirectFor('druxtjs.org', '/how-to/example-apps'), '/examples')
    assert.equal(redirectFor('druxtjs.org', '/how-to/example-apps/'), '/examples')
    assert.equal(
      redirectFor('druxtjs.org', '/how-to/example-apps', '?utm_source=x'),
      '/examples?utm_source=x'
    )
    assert.equal(
      redirectFor('www.druxtjs.org', '/how-to/example-apps'),
      'https://druxtjs.org/examples'
    )
    // The list itself, and the pages beside the old one, are served here.
    assert.equal(redirectFor('druxtjs.org', '/examples'), null)
    assert.equal(redirectFor('druxtjs.org', '/how-to'), null)
    assert.equal(redirectFor('druxtjs.org', '/how-to/example-apps-and-more'), null)
  })

  test('keeps the query string', () => {
    assert.equal(
      redirectFor('druxtjs.org', '/guide/theming', '?utm_source=x'),
      '/how-to/theming?utm_source=x'
    )
  })

  test('sends every path on a package subdomain to this site', () => {
    assert.equal(redirectFor('blocks.druxtjs.org', '/'), 'https://druxtjs.org/')
    assert.equal(
      redirectFor('views.druxtjs.org', '/api/components/DruxtView.html'),
      'https://druxtjs.org/api/packages/views/components/DruxtView'
    )
    assert.equal(
      redirectFor('entity.druxtjs.org', '/api/mixins/entity.html'),
      'https://druxtjs.org/api/packages/entity/mixins/entity'
    )
    assert.equal(
      redirectFor('router.druxtjs.org', '/api/mixins/entity.html'),
      'https://druxtjs.org/api/packages/router/mixins/entity'
    )
    assert.equal(
      redirectFor('menu.druxtjs.org:8080', '/anything', '?x=1'),
      'https://druxtjs.org/anything?x=1'
    )
  })

  test("leaves this site's own paths alone", () => {
    assert.equal(redirectFor('druxtjs.org', '/how-to/proxy'), null)
    assert.equal(redirectFor('druxtjs.org', '/'), null)
    assert.equal(redirectFor(undefined, '/api/packages/entity'), null)
  })

  test('every target is a path on this site, never an old name', () => {
    const targets = [
      ...Object.values(PATHS),
      ...Object.values(HOST_PATHS).flatMap((o) => Object.values(o)),
    ]
    for (const to of targets) {
      // The root is the front page.
      if (to === '/') continue
      assert.match(to, /^\/[a-z]/, to)
      assert.doesNotMatch(to, /\.html$|\/$/, to)
    }
  })
})
