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

// A whole class sizes the logo: `w-20` or `h-6`. A longer class that ends the
// same way does not: `max-w-full` caps the width, and `md:w-20` leaves small
// screens without one.
const sized = (tag) =>
  (/\sclass="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/).some((name) => /^[wh]-./.test(name))

test('only a whole width or height class sizes the logo', () => {
  assert.equal(sized('<AppLogo class="w-20" />'), true)
  assert.equal(sized('<AppLogo class="h-6 w-auto" />'), true)
  assert.equal(sized('<AppLogo title="DruxtJS" class="mb-7 w-20" />'), true)
  assert.equal(sized('<AppLogo class="max-w-full" />'), false)
  assert.equal(sized('<AppLogo class="min-h-0 block" />'), false)
  assert.equal(sized('<AppLogo class="md:w-20" />'), false)
  assert.equal(sized('<AppLogo title="w-20" />'), false)
})

test('every place that draws the logo sizes it', () => {
  const uses = sources(nuxt).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/<AppLogo\b[^>]*>/g)].map(([tag]) => ({
      file: path.relative(nuxt, file),
      tag,
    }))
  )
  assert.ok(uses.length > 1, 'found the places that draw the logo')
  for (const { file, tag } of uses) assert.ok(sized(tag), `${file}: ${tag}`)
})
