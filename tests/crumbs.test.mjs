// The breadcrumb of a generated page, which DruxtBreadcrumb is handed as its
// value: Drupal holds no route for a module's README or an API page.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const nuxt = createRequire(new URL('../nuxt/package.json', import.meta.url))
const Vue = nuxt('vue')
const { createRenderer } = nuxt('vue-server-renderer')
const { parseComponent, compileToFunctions } = nuxt('vue-template-compiler')

Vue.config.productionTip = false
Vue.config.devtools = false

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

describe('where the breadcrumb is drawn', () => {
  const read = (path) => readFileSync(new URL(`../nuxt/${path}`, import.meta.url), 'utf8')
  const link = { props: ['to'], render: (h) => h('a') }
  const menu = {
    props: ['items'],
    render(h) {
      return h('button', this.$slots.default)
    },
  }

  /**
   * The wrapper's markup for a short trail, on a page with one heading.
   *
   * @param {object} [provide] - What the wrapper's parents provide.
   * @returns {Promise<string>} The markup.
   */
  const draw = async (provide) => {
    const sfc = parseComponent(read('components/druxt/breadcrumb/Default.vue'))
    const { default: options } = await import(
      `data:text/javascript;charset=utf-8,${encodeURIComponent(sfc.script.content)}`
    )
    const wrapper = {
      ...options,
      ...compileToFunctions(sfc.template.content),
      components: { AppDropdown: menu, NuxtLink: link },
      // The heading crumb is drawn once the page is in the browser.
      data: () => ({ ...options.data(), mounted: true }),
    }
    const crumbs = [{ text: 'Home', to: '/' }, { text: 'Getting started' }]
    const app = new Vue({ provide, render: (h) => h(wrapper, { props: { crumbs } }) })
    app.$route = { path: '/modules/breadcrumb' }
    wrapper.beforeCreate = function () {
      this.$route = app.$route
      this.$store = { state: { menu: [], toc: [{ id: 'try-it', depth: 2, text: 'Try it' }] } }
    }
    return createRenderer().renderToString(app)
  }

  test('the layout has it as the bar under the header, with a crumb for the heading in view', async () => {
    const html = await draw({ pageBar: true })
    assert.match(html, /class="[^"]*\bsticky\b/)
    assert.match(html, /On this page/)
  })

  test('anywhere else, such as a Try it card, it is a plain trail in the flow', async () => {
    const html = await draw()
    assert.match(html, /Getting started/)
    assert.doesNotMatch(html, /max-w-\[11rem\]/, 'the last crumb is not cut short')
    assert.doesNotMatch(html, /\bsticky\b|-m[xt]-|translate-y/)
    assert.doesNotMatch(html, /On this page/)
  })

  test('the layout provides the bar, and the card has a root of its own that it does not reach', () => {
    assert.match(read('layouts/default.vue'), /provide: \{ pageBar: true \}/)
    const card = read('components/global/DruxtExample.vue')
    const root = card.slice(
      card.indexOf('this.sandbox = new Vue({'),
      card.indexOf('this.sandbox.$mount')
    )
    assert.ok(root.length)
    assert.doesNotMatch(root, /\bparent\b|pageBar/)
  })
})
