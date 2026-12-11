// The /modules index, read from the Druxt module registry: the fetch and its
// fallback, the schema check, the groups, the card links and the range line.
// The fixture is cut from the compiled modules.json the registry publishes.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const {
  REGISTRY_URLS,
  buildModuleState,
  createRegistryReader,
  docLinks,
  fetchRegistry,
  groupModules,
  rangeText,
  readRegistry,
  toCard,
} = await import('../nuxt/utils/module-registry.js')

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/modules-registry.json', import.meta.url), 'utf8')
)
const [CDN, RAW] = REGISTRY_URLS

/** A fetch that answers each URL from a table: a body, a status, or a throw. */
const fakeFetch = (table) => {
  const calls = []
  const fetch = async (url) => {
    calls.push(url)
    const answer = table[url]
    if (answer instanceof Error) throw answer
    if (typeof answer === 'number') return { ok: false, status: answer, json: async () => ({}) }
    if (answer === undefined) throw new Error('no route')
    return { ok: true, status: 200, json: async () => answer }
  }
  return { fetch, calls }
}

/** Content paths as @nuxt/content reports them, for the packages with docs. */
const docsFor = (...pkgs) =>
  new Set(
    pkgs.flatMap((pkg) => [
      `/modules/${pkg}/README`,
      `/api/packages/${pkg}/index`,
      `/api/packages/${pkg}/CHANGELOG`,
    ])
  )

describe('reading the registry', () => {
  test('a good file gives its entries', () => {
    const { modules, error } = readRegistry(fixture)
    assert.equal(error, null)
    assert.deepEqual(
      modules.map((m) => m.name),
      fixture.modules.map((m) => m.name)
    )
  })

  test('an unknown schemaVersion is refused with an empty list', () => {
    const { modules, error } = readRegistry({ ...fixture, schemaVersion: 2 })
    assert.deepEqual(modules, [])
    assert.match(error, /schemaVersion 2/)
  })

  test('a file with no schemaVersion is refused', () => {
    assert.match(readRegistry({ modules: fixture.modules }).error, /schemaVersion/)
  })

  test('a bare list or a missing modules key is refused', () => {
    assert.ok(readRegistry(fixture.modules).error)
    assert.ok(readRegistry({ schemaVersion: 1 }).error)
  })

  test('an entry with no name is dropped', () => {
    const { modules } = readRegistry({
      schemaVersion: 1,
      modules: [{ repo: 'a/b' }, null, { name: 'ok' }],
    })
    assert.deepEqual(
      modules.map((m) => m.name),
      ['ok']
    )
  })
})

describe('fetching the registry', () => {
  test('the CDN answers first', async () => {
    const { fetch, calls } = fakeFetch({ [CDN]: fixture })
    const result = await fetchRegistry({ fetch })
    assert.equal(result.source, CDN)
    assert.equal(result.modules.length, fixture.modules.length)
    assert.deepEqual(calls, [CDN])
  })

  test('a CDN failure falls back to the raw file', async () => {
    const { fetch, calls } = fakeFetch({ [CDN]: 503, [RAW]: fixture })
    const result = await fetchRegistry({ fetch })
    assert.equal(result.source, RAW)
    assert.equal(result.modules.length, fixture.modules.length)
    assert.deepEqual(calls, [CDN, RAW])
    assert.match(result.errors[0], /HTTP 503/)
  })

  test('a CDN that hangs is given up on and the raw file read', async () => {
    const fetch = async (url) => {
      if (url === CDN) return new Promise(() => {})
      return { ok: true, json: async () => fixture }
    }
    const result = await fetchRegistry({ fetch, timeout: 20 })
    assert.equal(result.source, RAW)
    assert.match(result.errors[0], /timed out/)
  })

  test('both failing gives an empty list and does not throw', async () => {
    const { fetch } = fakeFetch({ [CDN]: new Error('ENOTFOUND'), [RAW]: 404 })
    const result = await fetchRegistry({ fetch })
    assert.deepEqual(result.modules, [])
    assert.equal(result.source, null)
    assert.equal(result.errors.length, 2)
  })

  test('an unknown schemaVersion is refused without trying the fallback', async () => {
    const { fetch, calls } = fakeFetch({ [CDN]: { ...fixture, schemaVersion: 99 }, [RAW]: fixture })
    const result = await fetchRegistry({ fetch })
    assert.deepEqual(result.modules, [])
    assert.deepEqual(calls, [CDN])
    assert.match(result.errors[0], /schemaVersion 99/)
  })
})

describe('the cached reader', () => {
  test('a fresh read is served from memory', async () => {
    const { fetch, calls } = fakeFetch({ [CDN]: fixture })
    const read = createRegistryReader({ fetch, now: () => 0 })
    await read()
    await read()
    assert.equal(calls.length, 1)
  })

  test('a stale read is served at once and refreshed behind it', async () => {
    let clock = 0
    const { fetch, calls } = fakeFetch({ [CDN]: fixture })
    const read = createRegistryReader({ fetch, now: () => clock, ttl: 10 })
    const first = await read()
    clock = 11
    const second = await read()
    assert.equal(second, first)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(calls.length, 2)
  })

  test('a failed refresh keeps the last good list', async () => {
    let clock = 0
    const table = { [CDN]: fixture }
    const { fetch } = fakeFetch(table)
    const logged = []
    const read = createRegistryReader({
      fetch,
      now: () => clock,
      ttl: 10,
      log: (m) => logged.push(m),
    })
    await read()
    table[CDN] = 500
    table[RAW] = 500
    clock = 11
    await read()
    await new Promise((resolve) => setTimeout(resolve, 5))
    const after = await read()
    assert.equal(after.length, fixture.modules.length)
    assert.match(logged[0], /HTTP 500/)
  })

  test('a refused file is logged and leaves an empty list', async () => {
    const { fetch } = fakeFetch({ [CDN]: { ...fixture, schemaVersion: 2 } })
    const logged = []
    const read = createRegistryReader({ fetch, log: (m) => logged.push(m) })
    assert.deepEqual(await read(), [])
    assert.match(logged[0], /unknown schemaVersion 2/)
  })
})

describe('the range line', () => {
  test('a declared range is quoted', () => {
    assert.equal(
      rangeText({ name: 'entity', compatibility: { druxt: '^0.25.1' } }),
      'Supports Druxt ^0.25.1'
    )
  })

  test('an unknown range says it is not declared', () => {
    assert.equal(
      rangeText({ name: 'auth', compatibility: { druxt: 'unknown' } }),
      'Supported Druxt versions not declared'
    )
  })

  test('an absent range on a module says it is not declared', () => {
    assert.equal(rangeText({ name: 'x' }), 'Supported Druxt versions not declared')
    for (const druxt of [1, {}, ['^0.25.1'], null]) {
      assert.equal(
        rangeText({ name: 'x', compatibility: { druxt } }),
        'Supported Druxt versions not declared'
      )
    }
  })

  test('the framework, flagged or in the core category, has no range of its own', () => {
    assert.equal(rangeText({ name: 'druxt', framework: true }), 'The Druxt framework itself')
    const druxt = fixture.modules.find((m) => m.name === 'druxt')
    assert.equal(rangeText(druxt), 'The Druxt framework itself')
  })
})

describe('the card links', () => {
  test('a module with generated docs links to all three pages', () => {
    assert.deepEqual(docLinks('entity', docsFor('entity')), {
      dir: '/modules/entity',
      api: '/api/packages/entity',
      changelog: '/api/packages/entity/CHANGELOG',
    })
  })

  test('a module with no generated docs links to none of them, and to its website', () => {
    const auth = fixture.modules.find((m) => m.name === 'auth')
    const card = toCard(auth, { paths: docsFor('entity') })
    assert.equal(card.dir, null)
    assert.equal(card.api, null)
    assert.equal(card.changelog, null)
    assert.equal(card.website, 'https://github.com/druxt/druxt-auth')
  })

  test('a module without a website falls back to its repository', () => {
    assert.equal(
      toCard({ name: 'x', repo: 'someone/druxt-x' }).website,
      'https://github.com/someone/druxt-x'
    )
  })

  test('a module page title wins over the registry key', () => {
    const entity = fixture.modules.find((m) => m.name === 'entity')
    assert.equal(toCard(entity, { titles: { entity: 'Entity' } }).title, 'Entity')
    assert.equal(toCard({ name: 'config-pages' }).title, 'Config Pages')
  })
})

describe('the groups', () => {
  test('modules are grouped by type, each in one group, the framework first', () => {
    const groups = groupModules(fixture.modules, { paths: docsFor('druxt', 'entity') })
    assert.deepEqual(
      groups.map((g) => [g.type, g.modules.map((m) => m.name)]),
      [
        ['official', ['druxt', 'auth', 'entity']],
        ['contrib', ['ckeditor', 'config-pages']],
      ]
    )
  })

  test('the third-party group is labelled with who maintains it', () => {
    const groups = groupModules([{ name: 'other', repo: 'someone/druxt-other', type: '3rd-party' }])
    assert.equal(groups.length, 1)
    assert.equal(groups[0].heading, 'Third-party modules')
    assert.match(groups[0].who, /outside the Druxt project/)
  })

  test('a type the site does not know is grouped as third-party', () => {
    const groups = groupModules([{ name: 'other', type: 'partner' }])
    assert.equal(groups[0].type, '3rd-party')
  })

  test('an archived module is not listed', () => {
    const entries = fixture.modules.map((m) =>
      m.name === 'ckeditor' ? { ...m, archived: true } : m
    )
    const names = groupModules(entries).flatMap((g) => g.modules.map((m) => m.name))
    assert.ok(!names.includes('ckeditor'))
    assert.ok(names.includes('config-pages'))
  })

  test('an empty registry gives no groups', () => {
    assert.deepEqual(groupModules([]), [])
  })
})

describe('the store state', () => {
  // The site's own module docs, as nuxtServerInit reads them, in menu order.
  const documented = [
    { title: 'Druxt', description: 'The framework.', dir: '/modules/druxt' },
    { title: 'Entity', description: 'Entities.', dir: '/modules/entity' },
  ]
  const paths = new Set([
    '/api/packages/druxt/index',
    '/api/packages/druxt/CHANGELOG',
    '/api/packages/entity/index',
  ])

  test('the menu list is the documented modules when the registry has entries', () => {
    const { modules } = buildModuleState({ entries: fixture.modules, documented, paths })
    assert.deepEqual(modules, documented)
  })

  test('an empty or failed registry read leaves the menu list intact', () => {
    const { modules } = buildModuleState({ entries: [], documented, paths })
    assert.deepEqual(modules, documented)
  })

  test('the registry feeds the cards, linked to the documented pages', () => {
    const { groups } = buildModuleState({ entries: fixture.modules, documented, paths })
    const cards = groups.flatMap((g) => g.modules)
    const entity = cards.find((c) => c.name === 'entity')
    assert.equal(entity.dir, '/modules/entity')
    assert.equal(entity.api, '/api/packages/entity')
    assert.equal(entity.changelog, null)
    assert.equal(entity.title, 'Entity')
    assert.equal(cards.find((c) => c.name === 'auth').dir, null)
  })

  test('with no registry entries the index falls back to the documented modules', () => {
    const { groups } = buildModuleState({ entries: [], documented, paths })
    assert.equal(groups.length, 1)
    assert.equal(groups[0].type, 'official')
    assert.deepEqual(
      groups[0].modules.map(({ name, title, dir, api, changelog, range }) => ({
        name,
        title,
        dir,
        api,
        changelog,
        range,
      })),
      [
        {
          name: 'druxt',
          title: 'Druxt',
          dir: '/modules/druxt',
          api: '/api/packages/druxt',
          changelog: '/api/packages/druxt/CHANGELOG',
          range: null,
        },
        {
          name: 'entity',
          title: 'Entity',
          dir: '/modules/entity',
          api: '/api/packages/entity',
          changelog: null,
          range: null,
        },
      ]
    )
  })

  test('with no registry entries and no docs there are no cards', () => {
    assert.deepEqual(buildModuleState({ entries: [], documented: [] }), { modules: [], groups: [] })
  })

  test('the fallback leaves out a module the registry marks archived', () => {
    const entries = [{ name: 'entity', type: 'official', archived: true }]
    const { groups, modules } = buildModuleState({ entries, documented, paths })
    assert.deepEqual(modules, documented)
    assert.deepEqual(
      groups.flatMap((g) => g.modules.map((m) => m.name)),
      ['druxt']
    )
  })

  test('a registry of archived modules only, all documented, shows no cards', () => {
    const entries = documented.map((doc) => ({ name: doc.dir.split('/')[2], archived: true }))
    assert.deepEqual(buildModuleState({ entries, documented, paths }).groups, [])
  })

  test('a module named after an inherited property gets a title of its own', () => {
    const { groups } = buildModuleState({
      entries: [{ name: 'constructor', type: 'official' }],
      documented,
      paths,
    })
    const card = groups.flatMap((g) => g.modules).find((m) => m.name === 'constructor')
    assert.equal(typeof card.title, 'string')
    assert.notEqual(card.title, '')
  })

  test('an entry no card can be built from leaves the menu and the documented cards', () => {
    const logged = []
    const { groups, modules } = buildModuleState({
      entries: [null, { name: 'entity', type: 'official' }],
      documented,
      paths,
      log: (error) => logged.push(error),
    })
    assert.deepEqual(modules, documented)
    assert.deepEqual(
      groups.flatMap((g) => g.modules.map((m) => m.name)).sort(),
      documented.map((doc) => doc.dir.split('/')[2]).sort()
    )
    assert.equal(logged.length, 1)
  })

  test('a README with no directory is left out, and nothing throws', () => {
    const broken = [
      ...documented,
      { title: 'No directory' },
      null,
      { title: 'Short', dir: '/modules' },
    ]
    for (const entries of [[], fixture.modules, [null]]) {
      const { modules } = buildModuleState({ entries, documented: broken, paths })
      assert.deepEqual(modules, documented)
    }
  })
})
