// From 1280 pixels the header draws the section links in a row. With the
// search box at its full width beside them, the header was wider than a
// 1280 pixel window, and the page scrolled sideways. Between 1280 and 1536
// the search is its icon, as the version badge is hidden there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const header = readFileSync(new URL('../nuxt/components/app/Header.vue', import.meta.url), 'utf8')

/** The class list of the search button that holds the given text. */
const classesOf = (marker) => {
  const [, classes] =
    new RegExp(
      `<button\\s+type="button"\\s+class="([^"]*)"[^>]*>(?:(?!</button>)[\\s\\S])*${marker}`
    ).exec(header) || []
  return (classes || '').split(/\s+/)
}

test('the search box gives way to the section links between 1280 and 1536 pixels', () => {
  const box = classesOf('Search docs</span>')
  assert.ok(box.includes('sm:flex'), 'drawn from a small screen up')
  assert.ok(box.includes('xl:hidden'), 'hidden where the links first share the row')
  assert.ok(box.includes('2xl:flex'), 'back where there is room for both')
})

test('the search icon stands in for the box there', () => {
  const icon = classesOf('<AppIconSearch class="w-5 h-5" />')
  assert.ok(icon.includes('sm:hidden'), 'the box replaces it from a small screen')
  assert.ok(icon.includes('xl:inline-flex'), 'drawn again where the box is hidden')
  assert.ok(icon.includes('2xl:hidden'), 'gone again where the box is back')
})
