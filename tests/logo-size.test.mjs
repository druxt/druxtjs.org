// The logo is an SVG with a view box and no size of its own, so it grows to
// the width of whatever holds it. Each place that draws it gives it a width
// or a height, a Storybook story included.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const nuxt = fileURLToPath(new URL('../nuxt', import.meta.url))

const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory())
      return entry.name === 'node_modules' || entry.name.startsWith('.') ? [] : sources(file)
    return /\.(vue|stories\.js)$/.test(entry.name) ? [file] : []
  })

test('every place that draws the logo sizes it', () => {
  const uses = sources(nuxt).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/<AppLogo\b[^>]*>/g)].map(([tag]) => ({
      file: path.relative(nuxt, file),
      tag,
    }))
  )
  assert.ok(uses.length > 1, 'found the places that draw the logo')
  for (const { file, tag } of uses) assert.match(tag, /\bclass="[^"]*\b[wh]-\S+/, `${file}: ${tag}`)
})
