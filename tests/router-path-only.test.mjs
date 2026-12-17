// DruxtRouter hands the page's URL to its client, query string included.
// druxt-router 0.32.1 put all of it into the request to Drupal, so Drupal
// read the page's own `&path=` as the page to look up: the playground's
// shared links, which name a path to render, answered 404.
//
// druxt-router 0.33.0 sends the path alone, without its query or hash. The
// site patched that in until it installed the release, and this checks the
// release it installs still does it, in both builds.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const nuxt = createRequire(new URL('../nuxt/package.json', import.meta.url))
// The package exports its builds by condition, not by path, so they are read
// from beside its package.json.
const root = dirname(nuxt.resolve('druxt-router/package.json'))

describe("the path DruxtRouter sends to Drupal's router", () => {
  for (const file of ['dist/druxt-router.esm.js', 'dist/druxt-router.ssr.js']) {
    test(`is the path alone in ${file}`, () => {
      const source = readFileSync(join(root, file), 'utf8')
      // The path is cut at its query or hash, and only that goes in the request.
      const cut =
        /(?:const|var|let) (\w+) = String\(path\)\.split\(\/\[\?#\]\/\)\[0\] \|\| "\/";/.exec(
          source
        )
      assert.ok(cut, 'the path is cut at its query or hash')
      assert.match(source, new RegExp(`\\/router\\/translate-path\\?path=\\$\\{${cut[1]}\\}`))
    })
  }
})
