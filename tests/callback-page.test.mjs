// The OAuth callback is a step in signing in, not a page to find in a search.
//
//   node --test "tests/*.test.mjs"

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const page = readFileSync(new URL('../nuxt/pages/callback.vue', import.meta.url), 'utf8')

test('the callback page is kept out of search indexes', () => {
  assert.match(page, /name: 'robots', content: 'noindex'/)
})

test('the callback page has a title of its own', () => {
  assert.match(page, /title: 'Signing in'/)
})

test('the callback page still runs the auth middleware, which finishes the sign-in', () => {
  assert.match(page, /middleware: \['auth'\]/)
})
