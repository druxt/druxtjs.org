// DruxtRouter hands the page's URL to its client, query string included.
// druxt-router 0.32.1 put all of it into the request to Drupal, so Drupal
// read the page's own `&path=` as the page to look up: the playground's
// shared links, which name a path to render, answered 404.
//
// druxt-router 0.33.0 sends the path alone, without its query or hash. The
// site carried that line as a patch until then; this keeps the installed
// release to it.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dist = (file) =>
  readFileSync(new URL(`../nuxt/node_modules/druxt-router/${file}`, import.meta.url), 'utf8')

describe("the path DruxtRouter sends to Drupal's router", () => {
  for (const file of ['dist/druxt-router.esm.js', 'dist/druxt-router.ssr.js']) {
    test(`is the path alone in ${file}`, () => {
      const source = dist(file)
      assert.ok(source.includes('const pathname = String(path).split(/[?#]/)[0] || "/";'))
      assert.match(source, /\/router\/translate-path\?path=\$\{pathname\}`/)
    })
  }
})
