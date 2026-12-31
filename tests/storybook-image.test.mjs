// Storybook runs the site's own Nuxt configuration, server middleware
// included, so its image has to run the Node that the site's image runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const stages = (file) =>
  Object.fromEntries(
    [
      ...readFileSync(new URL(`../lagoon/${file}`, import.meta.url), 'utf8').matchAll(
        /^FROM (\S+)(?: AS (\S+))?$/gm
      ),
    ].map(([, image, name]) => [name || 'runtime', image])
  )

test("Storybook's image installs and runs on the same Node images as the site's", () => {
  const nuxt = stages('nuxt.dockerfile')
  const storybook = stages('storybook.dockerfile')
  assert.equal(storybook.deps, nuxt.deps)
  assert.equal(storybook.runtime, nuxt.runtime)
})
