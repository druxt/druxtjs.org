// The breadcrumb of a generated page, which DruxtBreadcrumb is handed as its
// value: Drupal holds no route for a module's README or an API page.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { generatedCrumbs } = await import('../nuxt/utils/crumbs.js')

const link = (text, to, children = []) => ({ text, props: { to }, children })
const menu = [
  link('Home', '/'),
  link('Modules', '/modules'),
  link('Components', '/components', [
    link('DruxtRouter', '/api/packages/router/components/DruxtRouter'),
  ]),
  link('API', '/api', [
    link('Router', '/api/packages/router'),
    link('Test-utils', '/api/packages/test-utils/mock'),
  ]),
]
const modules = [
  { title: 'DruxtRouter', dir: '/modules/router' },
  { title: 'DruxtMenu', dir: '/modules/menu' },
]
const crumbs = (path, title) =>
  generatedCrumbs({ path, menu, modules, packages: ['router', 'menu'], title })
const shape = (trail) => trail.map(({ text, to }) => (to ? `${text} -> ${to}` : text))

describe('a generated page breadcrumb', () => {
  test('a section landing ends at the section', () => {
    assert.deepEqual(shape(crumbs('/modules')), ['Home -> /', 'Modules'])
  })

  test('a module page names the module, with the other modules as its menu', () => {
    const trail = crumbs('/modules/router/deprecations', 'Deprecations')
    assert.deepEqual(shape(trail), [
      'Home -> /',
      'Modules -> /modules',
      'DruxtRouter -> /modules/router',
      'Deprecations',
    ])
    assert.deepEqual(trail[2].items, [
      { text: 'DruxtRouter', to: '/modules/router' },
      { text: 'DruxtMenu', to: '/modules/menu' },
    ])
    assert.equal(shape(crumbs('/modules/router')).pop(), 'DruxtRouter')
  })

  test('an API page names its package and the directory it is in', () => {
    assert.deepEqual(shape(crumbs('/api/packages/router/stores/router', 'DruxtRouterStore')), [
      'Home -> /',
      'API -> /api',
      'Router -> /api/packages/router',
      'Stores',
      'DruxtRouterStore',
    ])
  })

  test('a package without an index page links to its first reference page', () => {
    const trail = crumbs('/api/packages/test-utils/mock', 'Mock')
    assert.deepEqual(shape(trail), [
      'Home -> /',
      'API -> /api',
      'test-utils -> /api/packages/test-utils/mock',
      'Mock',
    ])
    assert.equal(trail[2].items, null)
  })

  test("a component's reference page belongs to Components, with the other components as its menu", () => {
    const trail = crumbs('/api/packages/router/components/DruxtRouter', 'DruxtRouter')
    assert.deepEqual(shape(trail), ['Home -> /', 'Components -> /components', 'DruxtRouter'])
    assert.deepEqual(trail[2].items, [
      { text: 'DruxtRouter', to: '/api/packages/router/components/DruxtRouter' },
    ])
  })

  test('a page outside every section is under Home, named from its path without a title', () => {
    assert.deepEqual(shape(crumbs('/user/some-one')), ['Home -> /', 'Some one'])
  })

  test('the home page has none', () => {
    assert.deepEqual(crumbs('/'), [])
  })
})

describe('the breadcrumb, the Druxt way', () => {
  const layout = readFileSync(new URL('../nuxt/layouts/default.vue', import.meta.url), 'utf8')

  test('a page Drupal holds asks DruxtBreadcrumb, and a generated page hands it a trail', () => {
    assert.match(layout, /<DruxtBreadcrumb v-if="routed" :key="`drupal:\$\{\$route\.path\}`" \/>/)
    assert.match(
      layout,
      /<DruxtBreadcrumb v-else :key="\$route\.path" :value="generatedCrumbs" \/>/
    )
    assert.match(layout, /routed: \(\{ \$route \}\) => \$route\.name === 'druxt-router'/)
  })
})
