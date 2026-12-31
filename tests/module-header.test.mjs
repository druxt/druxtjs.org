import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// A module's tab bar sticks under the site header. Both are positioned in
// their classes, so the offsets are asserted on the source.
const read = (path) =>
  readFileSync(new URL(`../nuxt/components/app/${path}`, import.meta.url), 'utf8')
const header = read('Header.vue')
const moduleHeader = read('ModuleHeader.vue')

// The site header's height: its row's h-16, in 4px units, and its bottom border.
const headerHeight = () => {
  const row = header.match(/<header class="[^"]*\bborder-b\b[^"]*">\s*<div class="[^"]*\bh-(\d+)\b/)
  assert.ok(row, 'the site header has a bordered row of fixed height')
  return Number(row[1]) * 4 + 1
}

describe('the module tab bar', () => {
  it('sticks flush under the site header', () => {
    const top = moduleHeader.match(/class="sticky top-\[(\d+)px\]/)
    assert.ok(top, 'the tab bar sticks at a pixel offset')
    assert.equal(Number(top[1]), headerHeight())
  })

  it('counts as stuck from the same line', () => {
    const margin = moduleHeader.match(/rootMargin: '-(\d+)px 0px 0px 0px'/)
    assert.ok(margin, 'the stuck observer has a top margin')
    assert.equal(Number(margin[1]), headerHeight())
  })
})
