// DruxtRouter renders an entity's route through the first wrapper that
// exists of DruxtRouterEntityFront or DruxtRouterEntityNotFront, then
// DruxtRouterEntity. druxt-entity registers DruxtRouterEntity itself, and
// its own wins over a component of the site's by that name. The site's
// wrapper marks the page as the one the route names, which is what turns a
// read that failed into an error page, so under the shared name a failed
// read drew an empty page at 200.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const read = (file) =>
  readFileSync(new URL(`../nuxt/components/druxt/${file}`, import.meta.url), 'utf8')
const exists = (file) => existsSync(new URL(`../nuxt/components/druxt/${file}`, import.meta.url))

describe("the site's wrappers for an entity's route", () => {
  test('are named for the front page and for every other page, never the name druxt-entity has', () => {
    assert.equal(exists('router/Entity.vue'), false)
    assert.match(read('router/EntityNotFront.vue'), /name: 'DruxtRouterEntityNotFront'/)
    assert.match(read('router/EntityFront.vue'), /name: 'DruxtRouterEntityFront'/)
    assert.match(read('router/EntityFront.vue'), /extends: DruxtRouterEntityNotFront/)
  })

  test('mark the entity as the page the route names', () => {
    assert.match(
      read('router/EntityNotFront.vue'),
      /<DruxtEntity :key="key" v-bind="route\.props" mode="full" data-routed \/>/
    )
  })

  test('a Canvas page that could not be read answers as a documentation page does', () => {
    const wrapper = read('entity/canvas_page/CanvasPageCanvasPageFull.vue')
    assert.match(wrapper, /name: 'DruxtEntityCanvasPageCanvasPageFull'/)
    assert.match(wrapper, /if \(!\(this\.entity \|\| \{\}\)\.id\) return this\.announce\(\)/)
    assert.match(wrapper, /h\('DruxtCanvas'/)
  })
})
