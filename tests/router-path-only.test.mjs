// DruxtRouter hands the page's URL to its client, query string included.
// druxt-router 0.32.1 puts all of it into the request to Drupal, so Drupal
// read the page's own `&path=` as the page to look up: the playground's
// shared links, which name a path to render, answered 404.
//
// The release after 0.32.1 sends the path alone, without its query or hash.
// The site's patch is that release's line, in both builds, so the site
// routes the same way before and after it installs the release.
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
    test(`is the path alone in ${file}`, () => {
      assert.deepEqual(added(file), [
        '+    const url = `/router/translate-path?path=${String(path).split(/[?#]/)[0] || "/"}`;',
      ])
    })
  }
})
