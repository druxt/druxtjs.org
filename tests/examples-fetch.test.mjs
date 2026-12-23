// The build's fetch of the examples registry: where it reads from, what it
// accepts as a registry, and that a registry it cannot get stops the build
// and never becomes an empty list.
//
//   npm test

import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const m = await import('../scripts/examples-fetch.mjs')
const { collect } = await import('../nuxt/lib/examples.js')

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = path.join(ROOT, 'scripts/examples-fetch.mjs')
const FIXTURE = path.join(ROOT, 'nuxt/components/app/examples/registry.fixture.json')
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
const pinned = JSON.parse(read('examples-source.json'))

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'examples-fetch-'))
after(() => fs.rmSync(scratch, { recursive: true, force: true }))
/** A directory of its own for one test. */
const dir = (name) => fs.mkdtempSync(path.join(scratch, `${name}-`))
/** A file in the scratch directory, with what it holds. */
const file = (name, text) => {
  const made = path.join(dir('file'), name)
  fs.writeFileSync(made, text)
  return made
}

/** A fetch that answers every address the same way, and keeps what it was asked. */
const answering = (status, body = '') => {
  const asked = []
  const fetch = async (address) => {
    asked.push(String(address))
    return { status, ok: status >= 200 && status < 300, text: async () => body }
  }
  return { asked, fetch }
}

describe('where the registry is read from', () => {
  test('the pinned address is a public one, in the file beside the docs pin', () => {
    assert.deepEqual(Object.keys(pinned), ['registry'])
    assert.match(pinned.registry, /^https:\/\/[a-z0-9.-]+\/\S+\.json$/)
  })

  test('is the pinned address, unless EXAMPLES_REGISTRY names another', () => {
    assert.equal(m.sourceOf(pinned, {}), pinned.registry)
    assert.equal(m.sourceOf(pinned, { EXAMPLES_REGISTRY: '' }), pinned.registry)
    assert.equal(m.sourceOf(pinned, { EXAMPLES_REGISTRY: '   ' }), pinned.registry)
    // A mirror, and a file for local work.
    assert.equal(
      m.sourceOf(pinned, { EXAMPLES_REGISTRY: 'https://mirror.example.org/registry.json' }),
      'https://mirror.example.org/registry.json'
    )
    assert.equal(
      m.sourceOf(pinned, { EXAMPLES_REGISTRY: ' ../examples/registry.json ' }),
      '../examples/registry.json'
    )
  })

  test('with neither it stops, and does not guess one', () => {
    for (const none of [undefined, null, {}, { registry: '' }, { registry: 7 }, []])
      assert.throws(() => m.sourceOf(none, {}), /examples-source\.json names no registry/)
  })
})

describe('reading the registry', () => {
  test('an address that answers 200 gives its text', async () => {
    const { asked, fetch } = answering(200, '{"lines":[]}')
    assert.equal(await m.read('https://registry.example.org/r.json', { fetch }), '{"lines":[]}')
    assert.deepEqual(asked, ['https://registry.example.org/r.json'])
  })

  test('any other answer stops the build, and says which', async () => {
    for (const status of [404, 403, 500, 503, 204, 304]) {
      const { fetch } = answering(status, '{"lines":[]}')
      await assert.rejects(
        m.read('https://registry.example.org/r.json', { fetch }),
        new RegExp(`https://registry\\.example\\.org/r\\.json answered ${status}, not 200`)
      )
    }
  })

  test('an address that cannot be reached stops the build', async () => {
    const fetch = async () => {
      throw new TypeError('fetch failed')
    }
    await assert.rejects(
      m.read('https://registry.example.org/r.json', { fetch }),
      /could not be fetched from https:\/\/registry\.example\.org\/r\.json: fetch failed/
    )
  })

  test('a path is read as a file, from the directory it is given', async () => {
    const made = file('registry.json', '{"lines":[]}')
    assert.equal(await m.read(made), '{"lines":[]}')
    assert.equal(await m.read(path.basename(made), { root: path.dirname(made) }), '{"lines":[]}')
    // A path never goes to the network.
    const { asked, fetch } = answering(200, 'x')
    await m.read(made, { fetch })
    assert.deepEqual(asked, [])
  })

  test('a file that is not there stops the build', async () => {
    const missing = path.join(dir('none'), 'registry.json')
    await assert.rejects(m.read(missing), /could not be read from .*registry\.json/)
  })
})

describe('what counts as a registry', () => {
  const from = 'https://registry.example.org/r.json'

  test('a document with a list of lines, which may be empty', () => {
    assert.deepEqual(m.parse('{"lines":[]}', from), { lines: [] })
    const document = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))
    assert.deepEqual(m.parse(JSON.stringify(document), from), document)
  })

  test('text that is not JSON is not one', () => {
    for (const text of ['', '404: Not Found', '<!doctype html><title>Sign in</title>', '{"lines":'])
      assert.throws(
        () => m.parse(text, from),
        /from https:\/\/registry\.example\.org\/r\.json is not JSON/
      )
  })

  test('JSON without a list of lines is not one', () => {
    for (const text of [
      'null',
      '[]',
      '"lines"',
      '{}',
      '{"labels":{}}',
      '{"lines":null}',
      '{"lines":{}}',
      '{"lines":"0.x"}',
    ])
      assert.throws(
        () => m.parse(text, from),
        /from https:\/\/registry\.example\.org\/r\.json has no `lines` array/,
        text
      )
  })
})

describe('where the registry is written', () => {
  test('where Nuxt Content reads examples/registry, in the content tree', () => {
    const root = dir('root')
    fs.mkdirSync(path.join(root, 'nuxt/content'), { recursive: true })
    assert.equal(
      m.destinationOf(undefined, root),
      path.join(root, 'nuxt/content/examples/registry.json')
    )
  })

  test('a content tree that is not there is not made, since setup links it', () => {
    const root = dir('root')
    assert.throws(
      () => m.destinationOf(undefined, root),
      /No content tree at nuxt\/content\. Run npm run setup first\./
    )
    assert.equal(fs.existsSync(path.join(root, 'nuxt/content')), false)
  })

  test('a path given to it is used as it is, for the image build', () => {
    const root = dir('root')
    assert.equal(
      m.destinationOf('/generated/examples/registry.json', root),
      '/generated/examples/registry.json'
    )
    assert.equal(m.destinationOf('out/registry.json', root), path.join(root, 'out/registry.json'))
  })
})

describe('fetching the registry', () => {
  const fixture = fs.readFileSync(FIXTURE, 'utf8')

  test('writes the document, in directories it makes, and says what it holds', async () => {
    const destination = path.join(dir('out'), 'examples/registry.json')
    const { fetch } = answering(200, fixture)
    const done = await m.fetchRegistry({
      source: 'https://registry.example.org/r.json',
      destination,
      fetch,
    })
    assert.deepEqual(done, {
      source: 'https://registry.example.org/r.json',
      destination,
      lines: 4,
      examples: 6,
    })
    const written = JSON.parse(fs.readFileSync(destination, 'utf8'))
    assert.deepEqual(written, JSON.parse(fixture))
    // The list reads what was written as it reads the registry itself.
    assert.deepEqual(collect(written), collect(JSON.parse(fixture)))
  })

  test('an empty registry is written as one', async () => {
    const destination = path.join(dir('out'), 'registry.json')
    const done = await m.fetchRegistry({ source: file('r.json', '{"lines":[]}'), destination })
    assert.equal(done.lines, 0)
    assert.equal(done.examples, 0)
    assert.deepEqual(JSON.parse(fs.readFileSync(destination, 'utf8')), { lines: [] })
  })

  test('a registry it cannot get writes nothing, and leaves the last one as it was', async () => {
    const destination = path.join(dir('out'), 'examples/registry.json')
    for (const [status, body] of [
      [404, '404: Not Found'],
      [200, 'not json'],
      [200, '{"labels":{}}'],
    ]) {
      await assert.rejects(
        m.fetchRegistry({
          source: 'https://registry.example.org/r.json',
          destination,
          ...answering(status, body),
        })
      )
      assert.equal(fs.existsSync(destination), false)
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, fixture)
    await assert.rejects(
      m.fetchRegistry({
        source: 'https://registry.example.org/r.json',
        destination,
        ...answering(500),
      })
    )
    assert.equal(fs.readFileSync(destination, 'utf8'), fixture)
  })
})

describe('the script', () => {
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, ...env },
    })

  test('writes the registry EXAMPLES_REGISTRY names to the path it is given', () => {
    const destination = path.join(dir('out'), 'examples/registry.json')
    const done = run([destination], { EXAMPLES_REGISTRY: FIXTURE })
    assert.equal(done.status, 0, done.stderr)
    assert.match(done.stdout, /4 lines and 6 examples/)
    assert.equal(JSON.parse(fs.readFileSync(destination, 'utf8')).lines.length, 4)
  })

  test('stops with an error, and writes nothing, for a registry it cannot use', () => {
    for (const [source, message] of [
      [path.join(dir('none'), 'registry.json'), /could not be read/],
      [file('registry.json', 'not json'), /is not JSON/],
      [file('registry.json', '{"labels":{}}'), /has no `lines` array/],
    ]) {
      const destination = path.join(dir('out'), 'examples/registry.json')
      const done = run([destination], { EXAMPLES_REGISTRY: source })
      assert.notEqual(done.status, 0)
      assert.match(done.stderr, message)
      assert.equal(done.stdout, '')
      assert.equal(fs.existsSync(destination), false)
    }
  })
})

describe('the build', () => {
  const scripts = JSON.parse(read('package.json')).scripts
  const dockerfile = read('lagoon/nuxt.dockerfile')

  test('a local setup fetches the registry once the content tree is linked', () => {
    assert.equal(scripts['examples:fetch'], 'node scripts/examples-fetch.mjs')
    assert.match(
      scripts.setup,
      /sh scripts\/link-content\.sh && npm run examples:fetch && npm run start$/
    )
  })

  test('the image fetches it with the same script, from the same pinned address', () => {
    assert.match(dockerfile, /^FROM \S+ AS examples$/m)
    assert.match(dockerfile, /^COPY examples-source\.json \/src\/examples-source\.json$/m)
    assert.match(
      dockerfile,
      /^COPY scripts\/examples-fetch\.mjs \/src\/scripts\/examples-fetch\.mjs$/m
    )
    assert.match(
      dockerfile,
      /node \/src\/scripts\/examples-fetch\.mjs \/generated\/examples\/registry\.json$/m
    )
    // The script reads the pin from beside its own directory, there as here.
    assert.equal(m.PIN, path.join(ROOT, 'examples-source.json'))
  })

  test('the image fetches it on every build, and not from an earlier build', () => {
    const stage = dockerfile.slice(dockerfile.indexOf(' AS examples'))
    const step = stage.slice(0, stage.indexOf('\nFROM '))
    assert.match(step, /^ARG LAGOON_BUILD_NAME$/m)
    assert.match(step, /^RUN .*\$\{?LAGOON_BUILD_NAME/m)
  })

  test('the image build takes a mirror as a build variable, as the script takes one', () => {
    const stage = dockerfile.slice(dockerfile.indexOf(' AS examples'))
    const step = stage.slice(0, stage.indexOf('\nFROM '))
    // A build argument is in the environment of the steps after it.
    assert.ok(step.indexOf('\nARG EXAMPLES_REGISTRY\n') > 0)
    assert.ok(step.indexOf('\nARG EXAMPLES_REGISTRY\n') < step.indexOf('\nRUN '))
  })

  test('the image puts it where Nuxt Content reads examples/registry', () => {
    assert.match(dockerfile, /^COPY --from=examples --chown=10000:0 \/generated \/app\/content$/m)
    // After the documentation, so that neither can take its place.
    assert.ok(
      dockerfile.indexOf('COPY --from=examples') >
        dockerfile.indexOf('COPY --from=api --chown=10000:0 /generated')
    )
  })

  test('the written registry is never committed, nor sent to the image build', () => {
    assert.match(read('nuxt/.gitignore'), /^\/content$/m)
    assert.match(read('.dockerignore'), /^nuxt\/content$/m)
  })
})
