// Canvas components, read from JSON:API: each of the site's own components an
// editor places has a wrapper DruxtCanvas renders it through, so a Canvas
// page at its own path draws the same components Canvas's editor shows.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const COMPONENTS = 'nuxt/components/canvas'
const WRAPPERS = 'nuxt/components/druxt/canvas/js'
const LAGOON = 'drupal/web/sites/default/settings.lagoon.php'

const pascal = (name) => name.replace(/(^|[-_])([a-z0-9])/g, (m, sep, c) => c.toUpperCase())
const names = readdirSync(COMPONENTS)

describe("the site's own Canvas components, read from JSON:API", () => {
  for (const name of names) {
    test(`${name} has a wrapper, named as DruxtCanvas looks for it`, () => {
      const file = `${WRAPPERS}/${pascal(name)}.vue`
      assert.ok(existsSync(file), file)
      const wrapper = readFileSync(file, 'utf8')
      assert.ok(wrapper.includes(`name: 'DruxtCanvasJs${pascal(name)}'`))
      assert.ok(wrapper.includes(`from '~/components/canvas/${name}/index.vue'`))
      // DruxtCanvasComponent's own `canvas` prop stays off the element.
      assert.ok(wrapper.includes('inheritAttrs: false'))
    })

    test(`${name} is among the components the hosted editor is given`, () => {
      assert.ok(readFileSync(LAGOON, 'utf8').includes(`'js.${name}',`))
    })
  }

  test('no wrapper is left without a component', () => {
    assert.deepEqual(
      readdirSync(WRAPPERS).sort(),
      names.map((name) => `${pascal(name)}.vue`).sort()
    )
  })
})
