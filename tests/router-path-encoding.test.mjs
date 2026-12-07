// DruxtRouter asks Drupal about a page by its URL, query string included, so
// a redirect that depends on the query still matches. druxt-router 0.32.1
// puts that URL into the request unencoded, and Drupal then reads the page's
// own `&path=` as the page to look up: the playground's shared links, which
// name a path to render, answered 404. The patch encodes it, in both builds.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const patch = readFileSync(
  new URL('../nuxt/patches/druxt-router-0.32.1.patch', import.meta.url),
  'utf8'
)

/** The lines a patch adds to one file. */
const added = (file) =>
  (patch.split('diff --git ').find((part) => part.startsWith(`a/${file} `)) || '')
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))

describe("the path DruxtRouter sends to Drupal's router", () => {
  for (const file of ['dist/druxt-router.esm.js', 'dist/druxt-router.ssr.js']) {
    test(`is encoded in ${file}`, () => {
      assert.deepEqual(added(file), [
        '+    const url = `/router/translate-path?path=${encodeURIComponent(path)}`;',
      ])
    })
  }
})
