// The sidebar: Drupal's docs menu merged with the site's own, where the
// site's generated sections keep the lists it generates.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

const { mergeSiteMenu } = await import('../nuxt/utils/menu.js')
const { default: state } = await import('../nuxt/store/state.js')

const drupal = (title, url, children = []) => ({ entity: { attributes: { title, url } }, children })
const link = (text, to, children = []) => ({ component: 'NuxtLink', text, props: { to }, children })

const site = [
  { ...link('Home', '/'), icon: 'home' },
  {
    ...link('Tutorials', '/tutorials', [link('Getting started', '/tutorials/getting-started')]),
    icon: 'tutorials',
  },
  {
    ...link('Modules', '/modules', [
      link('Druxt', '/modules/druxt'),
      link('Blocks', '/modules/blocks'),
    ]),
    icon: 'modules',
  },
  { ...link('API', '/api', [link('druxt', '/api/packages/druxt')]), icon: 'api' },
]

describe('mergeSiteMenu', () => {
  test('a generated section keeps the site list, whatever Drupal files under it', () => {
    const items = [
      drupal('Modules', '/modules', [
        drupal('Druxt core deprecations', '/modules/druxt/deprecations'),
      ]),
    ]
    const modules = mergeSiteMenu(items, site).find((o) => o.props.to === '/modules')
    assert.deepEqual(
      modules.children.map((o) => o.props.to),
      ['/modules/druxt', '/modules/blocks']
    )
    assert.equal(modules.icon, 'modules')
  })

  test('an authored section takes its pages from Drupal, in Drupal order', () => {
    const items = [
      drupal('Tutorials', '/tutorials', [
        drupal('Authentication', '/tutorials/authentication'),
        drupal('Getting started', '/tutorials/getting-started'),
      ]),
    ]
    const tutorials = mergeSiteMenu(items, site).find((o) => o.props.to === '/tutorials')
    assert.deepEqual(
      tutorials.children.map((o) => o.text),
      ['Authentication', 'Getting started']
    )
  })

  test('a Drupal section without children of its own gets the site ones', () => {
    const tutorials = mergeSiteMenu([drupal('Tutorials', '/tutorials')], site).find(
      (o) => o.props.to === '/tutorials'
    )
    assert.deepEqual(
      tutorials.children.map((o) => o.props.to),
      ['/tutorials/getting-started']
    )
  })

  test('home leads, Drupal sections follow in their order, and what Drupal lacks comes after', () => {
    const merged = mergeSiteMenu(
      [drupal('Modules', '/modules'), drupal('Tutorials', '/tutorials')],
      site
    )
    assert.deepEqual(
      merged.map((o) => o.props.to),
      ['/', '/modules', '/tutorials', '/api']
    )
  })
})

describe("the site's own menu", () => {
  const { menu } = state()
  const pascal = (name) =>
    name.replace(/(^|-)([a-z])/g, (match, dash, letter) => letter.toUpperCase())

  test('has the examples page, after the modules', () => {
    const at = menu.findIndex((item) => item.props.to === '/examples')
    assert.equal(menu[at - 1].props.to, '/modules')
    assert.deepEqual(menu[at], {
      component: 'NuxtLink',
      text: 'Examples',
      icon: 'examples',
      props: { to: '/examples' },
      children: [],
    })
  })

  test('every item has an icon the menu can draw', () => {
    for (const { icon, text } of menu) {
      const file = new URL(`../nuxt/components/app/icon/${pascal(icon)}.vue`, import.meta.url)
      assert.ok(existsSync(file), `${text}: ${icon}`)
    }
  })

  test('a section Drupal does not hold, as the examples page, follows Drupal sections with its icon', () => {
    const merged = mergeSiteMenu(
      [drupal('Tutorials', '/tutorials'), drupal('Modules', '/modules')],
      menu
    )
    assert.deepEqual(
      merged.slice(0, 4).map((item) => item.props.to),
      ['/', '/tutorials', '/modules', '/how-to']
    )
    const examples = merged.find((item) => item.props.to === '/examples')
    assert.equal(examples.icon, 'examples')
    assert.equal(examples.text, 'Examples')
  })

  test('when Drupal lists the examples page, it is drawn once, where Drupal puts it', () => {
    const merged = mergeSiteMenu(
      [drupal('Examples', '/examples'), drupal('Modules', '/modules')],
      menu
    )
    assert.deepEqual(
      merged.slice(0, 3).map((item) => item.props.to),
      ['/', '/examples', '/modules']
    )
    assert.equal(merged.filter((item) => item.props.to === '/examples').length, 1)
    assert.equal(merged[1].icon, 'examples')
  })
})
