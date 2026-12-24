// The examples list: the Examples Canvas component, which lists the Druxt
// example apps from a registry and runs one in the page's demo panel. How
// the registry is read, grouped, ordered and filtered, the demo a row gives
// the panel, and what the list draws.
//
//   npm test

import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { load as loadYaml } from 'js-yaml'

const m = await import('../nuxt/lib/examples.js')
const demo = await import('../nuxt/lib/try-demo.js')

const nuxt = createRequire(new URL('../nuxt/package.json', import.meta.url))
const Vue = nuxt('vue')
const { createRenderer } = nuxt('vue-server-renderer')
const { parseComponent, compileToFunctions } = nuxt('vue-template-compiler')

Vue.config.productionTip = false
Vue.config.devtools = false

/**
 * A single-file component, compiled for the server renderer. Its script's
 * `~/` imports are pointed at nuxt/, as Nuxt resolves them.
 *
 * @param {string} path - The component's path from the repository root.
 * @returns {Promise<object>} The component.
 */
const load = async (path) => {
  const sfc = parseComponent(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  const script = sfc.script.content.replace(
    /'~\/([^']+?)(\.js)?'/g,
    (match, path) => `'${new URL(`../nuxt/${path}.js`, import.meta.url)}'`
  )
  const { default: options } = await import(
    `data:text/javascript;charset=utf-8,${encodeURIComponent(script)}`
  )
  const { render, staticRenderFns } = compileToFunctions(sfc.template.content)
  return { ...options, render, staticRenderFns }
}

const List = await load('nuxt/components/app/examples/List.vue')
const Card = await load('nuxt/components/app/examples/Card.vue')
const Examples = await load('nuxt/components/app/Examples.vue')
const Placed = await load('nuxt/components/canvas/examples/index.vue')
const Panel = await load('nuxt/components/app/home/TryDemo.vue')
// Named as Nuxt names each from its path.
Vue.component('AppExamplesList', List)
Vue.component('AppExamplesCard', Card)
Vue.component('AppExamples', Examples)
Vue.component('AppHomeTryDemo', Panel)
Vue.component('AppHomeTryDemoPanel', await load('nuxt/components/app/home/TryDemoPanel.vue'))
// AppLink, as a plain link: the site's own resolves a path through the router.
Vue.component('AppLink', {
  props: ['to'],
  render(h) {
    return h('a', { attrs: { href: this.to } }, this.$slots.default)
  },
})

/** The registry the list's story is drawn from: test data, with three lines out of order. */
const registry = () =>
  JSON.parse(
    readFileSync(
      new URL('../nuxt/components/app/examples/registry.fixture.json', import.meta.url),
      'utf8'
    )
  )

/** An example as a registry lists it on one line. */
const example = (over = {}) => ({
  name: 'sample-shop',
  title: 'Sample shop',
  description: 'Test data: a shop.',
  druxt: '0.x',
  renderer: 'nuxt',
  rendererVersion: '2',
  ui: 'tailwind',
  features: ['site'],
  drupalOnly: [],
  links: { repository: 'https://github.com/example-org/sample-shop/tree/0.x' },
  ...over,
})

/** A registry of one line. */
const lineOf = (druxt, ...examples) => ({ lines: [{ druxt, examples }] })

/** Every row of a collected registry, as its example and line. */
const rows = ({ examples }) =>
  examples.flatMap(({ name, rows }) => rows.map(({ druxt }) => `${name}@${druxt}`))

describe('the order of the lines', () => {
  test('the newest line is first, and a compat branch follows its own line', () => {
    assert.deepEqual(['0.x', '2.0.x-compat', '1.0.x', '2.0.x'].sort(m.byLine), [
      '2.0.x',
      '2.0.x-compat',
      '1.0.x',
      '0.x',
    ])
  })

  test('a line written some other way comes last', () => {
    assert.deepEqual(['next', '0.x', '1.0.x'].sort(m.byLine), ['1.0.x', '0.x', 'next'])
  })
})

describe('reading the registry', () => {
  test('each example is listed once, with a row for every line it is on', () => {
    const { examples } = m.collect(registry())
    assert.deepEqual(
      examples.map(({ name, rows }) => [name, rows.map(({ druxt }) => druxt)]),
      [
        ['sample-magazine', ['2.0.x', '2.0.x-compat', '1.0.x', '0.x']],
        ['sample-brochure', ['2.0.x']],
        ['sample-script', ['0.x']],
      ]
    )
  })

  test('the registry decides the order: the newest line first, and each line as it lists them', () => {
    const named = (name, druxt) => example({ name, title: name, druxt })
    const order = (lines) => m.collect({ lines }).examples.map(({ name }) => name)
    // Neither by title nor by name: as the line lists them.
    assert.deepEqual(
      order([{ druxt: '1.0.x', examples: [named('zebra'), named('apple'), named('mango')] }]),
      ['zebra', 'apple', 'mango']
    )
    // The newest line leads, wherever the document has it, and an example
    // keeps the place it first has.
    const lines = [
      { druxt: '0.x', examples: [named('old-only'), named('apple'), named('zebra')] },
      { druxt: '2.0.x', examples: [named('zebra'), named('new-only')] },
      { druxt: '1.0.x', examples: [named('apple'), named('zebra'), named('middle')] },
      { druxt: '2.0.x-compat', examples: [named('compat-only')] },
    ]
    const expected = ['zebra', 'new-only', 'compat-only', 'apple', 'middle', 'old-only']
    assert.deepEqual(order(lines), expected)
    assert.deepEqual(order([...lines].reverse()), expected)
    // A filter keeps that order.
    const { examples } = m.collect({ lines })
    assert.deepEqual(
      m.shown(examples, { line: '0.x' }).map(({ name }) => name),
      ['zebra', 'apple', 'old-only']
    )
    // The test registry leads with its magazine, which the alphabet would put second.
    assert.equal(m.collect(registry()).examples[0].name, 'sample-magazine')
  })

  test('the test registry is written as the registry is: a compat branch as a line of its own', () => {
    const { lines } = registry()
    assert.deepEqual(
      lines.map(({ druxt }) => druxt),
      ['0.x', '2.0.x', '2.0.x-compat', '1.0.x']
    )
    for (const { druxt, examples } of lines)
      for (const listed of examples) assert.equal(listed.druxt, druxt, listed.name)
  })

  test('the test registry has a screenshot on some rows and none on others, each a file of the site', () => {
    const listed = registry().lines.flatMap(({ examples }) => examples)
    const posters = listed.flatMap(({ poster, posterWide }) => [poster, posterWide]).filter(Boolean)
    assert.ok(posters.length > 1)
    assert.ok(listed.some(({ poster }) => !poster))
    // A story draws them, and asks nothing of another site.
    for (const poster of posters) {
      assert.match(poster, /^\/images\//)
      assert.ok(existsSync(new URL(`../nuxt/static${poster}`, import.meta.url)), poster)
    }
    // One example has nothing to preview, and one cannot run in a browser tab.
    assert.deepEqual(
      listed.filter(({ stackblitz }) => stackblitz?.view === 'editor').map(({ name }) => name),
      ['sample-script']
    )
    assert.deepEqual(
      listed.filter(({ stackblitz }) => !stackblitz).map(({ name }) => name),
      ['sample-brochure']
    )
  })

  test('an example has the screenshot of the newest of its lines that has one', () => {
    assert.deepEqual(
      m.collect(registry()).examples.map(({ name, poster }) => [name, poster]),
      [
        ['sample-magazine', '/images/umami-demo-poster.webp'],
        ['sample-brochure', '/images/umami-demo-poster.webp'],
        ['sample-script', ''],
      ]
    )
    const { examples } = m.collect({
      lines: [
        { druxt: '1.0.x', examples: [example({ druxt: '1.0.x' })] },
        {
          druxt: '0.x',
          examples: [example({ poster: '/images/older.webp' })],
        },
        {
          druxt: '0.x-compat',
          examples: [example({ druxt: '0.x-compat', poster: '/images/last.webp' })],
        },
      ],
    })
    assert.equal(examples[0].poster, '/images/older.webp')
    // A filter that hides that line leaves the example its screenshot.
    assert.equal(m.shown(examples, { line: '1.0.x' })[0].poster, '/images/older.webp')
  })

  test('a screenshot is a path on the site or a secure address, and anything else is none', () => {
    const poster = (value) =>
      m.collect(lineOf('0.x', example({ poster: value }))).examples[0].poster
    assert.equal(
      poster('https://sample.example.org/poster.webp'),
      'https://sample.example.org/poster.webp'
    )
    assert.equal(poster('/images/poster.webp'), '/images/poster.webp')
    for (const value of [
      'http://sample.example.org/poster.webp',
      '//sample.example.org/poster.webp',
      'poster.webp',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      7,
      null,
      undefined,
    ])
      assert.equal(poster(value), '', String(value))
  })

  test('the newest line describes the example', () => {
    const magazine = m.collect(registry()).examples.find(({ name }) => name === 'sample-magazine')
    assert.equal(magazine.title, 'Sample magazine')
    assert.equal(magazine.description, 'Test data: a magazine in two languages.')
  })

  test('a row has its line, and whether it runs there through the compatibility layer', () => {
    const { rows } = m.collect(registry()).examples.find(({ name }) => name === 'sample-magazine')
    assert.deepEqual(
      rows.map(({ key, line, compat }) => [key, line, compat]),
      [
        ['sample-magazine@2.0.x', '2.0.x', false],
        ['sample-magazine@2.0.x-compat', '2.0.x', true],
        ['sample-magazine@1.0.x', '1.0.x', false],
        ['sample-magazine@0.x', '0.x', false],
      ]
    )
  })

  test('an example with no line of its own is on the line it is listed under', () => {
    const data = m.collect(lineOf('1.0.x', example({ druxt: undefined })))
    assert.deepEqual(rows(data), ['sample-shop@1.0.x'])
    assert.deepEqual(rows(m.collect(lineOf('1.0.x', example({ druxt: 'latest' })))), [
      'sample-shop@1.0.x',
    ])
  })

  test('a compat branch listed as a line of its own reads as one listed inside its line', () => {
    const native = example({ druxt: '2.0.x', ui: 'tailwind' })
    const compat = example({ druxt: '2.0.x-compat', ui: 'bootstrap' })
    const older = example({ druxt: '1.0.x', ui: 'bootstrap' })
    // As the registry writes it: the compat branch straight after its line.
    const apart = {
      lines: [
        { druxt: '2.0.x', examples: [native] },
        { druxt: '2.0.x-compat', examples: [compat] },
        { druxt: '1.0.x', examples: [older] },
      ],
    }
    const inside = {
      lines: [
        { druxt: '2.0.x', examples: [native, compat] },
        { druxt: '1.0.x', examples: [older] },
      ],
    }
    const data = m.collect(apart)
    assert.deepEqual(data, m.collect(inside))
    assert.deepEqual(
      data.examples[0].rows.map(({ key, line, compat }) => [key, line, compat]),
      [
        ['sample-shop@2.0.x', '2.0.x', false],
        ['sample-shop@2.0.x-compat', '2.0.x', true],
        ['sample-shop@1.0.x', '1.0.x', false],
      ]
    )
    // The compat branch is no line of its own to filter by.
    assert.deepEqual(data.lines, ['2.0.x', '1.0.x'])
    // Whatever order the lines are written in.
    assert.deepEqual(m.collect({ lines: [...apart.lines].reverse() }), data)
  })

  test('an example in a compat branch that names no line of its own is on that branch', () => {
    const [{ rows }] = m.collect(lineOf('2.0.x-compat', example({ druxt: undefined }))).examples
    assert.deepEqual(
      rows.map(({ key, line, compat }) => [key, line, compat]),
      [['sample-shop@2.0.x-compat', '2.0.x', true]]
    )
  })

  test('a field the list does not read, such as the directory, changes nothing', () => {
    assert.deepEqual(
      m.collect(lineOf('0.x', example({ directory: 'shop', preset: 'sample', drupal: false }))),
      m.collect(lineOf('0.x', example()))
    )
  })

  test('a row has its licence as the registry writes it, and none when it gives none', () => {
    const licence = (license) =>
      m.collect(lineOf('0.x', example({ license }))).examples[0].rows[0].license
    assert.equal(licence('MIT'), 'MIT')
    assert.equal(licence(' MIT AND GPL-2.0-or-later '), 'MIT AND GPL-2.0-or-later')
    for (const none of [undefined, null, '', '  ', 7, ['MIT'], { spdx: 'MIT' }])
      assert.equal(licence(none), '', JSON.stringify(none))
  })

  test('a feature that needs a real Drupal is marked, listed among the features or not', () => {
    const [{ rows }] = m.collect(
      lineOf(
        '0.x',
        example({ features: ['site', 'sign-in'], drupalOnly: ['sign-in', 'editing', 7] })
      )
    ).examples
    assert.deepEqual(rows[0].features, [
      { name: 'site', drupalOnly: false },
      { name: 'sign-in', drupalOnly: true },
      { name: 'editing', drupalOnly: true },
    ])
  })

  test('a link is kept only when it is a web address', () => {
    const [{ rows }] = m.collect(
      lineOf(
        '0.x',
        example({
          links: {
            repository: 'javascript:alert(1)',
            stackblitz: 'https://stackblitz.com/github/example-org/sample-shop',
            site: '//sample.example.org',
          },
        })
      )
    ).examples
    assert.deepEqual(rows[0].links, {
      stackblitz: 'https://stackblitz.com/github/example-org/sample-shop',
    })
  })

  test('the optional fields are optional', () => {
    const [{ title, description, rows }] = m.collect(
      lineOf('0.x', { name: 'sample-bare' })
    ).examples
    assert.equal(title, 'sample-bare')
    assert.equal(description, '')
    assert.deepEqual(rows[0], {
      key: 'sample-bare@0.x',
      name: 'sample-bare',
      title: 'sample-bare',
      description: '',
      druxt: '0.x',
      line: '0.x',
      compat: false,
      renderer: '',
      rendererVersion: '',
      ui: '',
      license: '',
      features: [],
      links: {},
      stackblitz: null,
      poster: '',
      posterWide: '',
    })
  })

  test('an example without a name that can be an anchor is left out', () => {
    const data = m.collect(
      lineOf(
        '0.x',
        example({ name: '../up' }),
        example({ name: 'Sample Shop' }),
        example({ name: '' }),
        example({ name: undefined }),
        'sample',
        null,
        example()
      )
    )
    assert.deepEqual(rows(data), ['sample-shop@0.x'])
  })

  test('an example listed twice on one line is drawn once, as it was first listed', () => {
    const data = m.collect({
      lines: [
        { druxt: '0.x', examples: [example({ title: 'First' }), example({ title: 'Second' })] },
        { druxt: '0.x', examples: [example({ title: 'Third' })] },
      ],
    })
    assert.deepEqual(rows(data), ['sample-shop@0.x'])
    assert.equal(data.examples[0].title, 'First')
  })

  test('no registry, an empty one and one that is not a registry are no examples', () => {
    const empty = { labels: {}, lines: [], uis: [], examples: [] }
    for (const document of [
      undefined,
      null,
      '',
      'registry',
      [],
      {},
      { lines: [] },
      { lines: null },
      { lines: 'all' },
      { lines: [null, 'x', { druxt: '0.x' }, { druxt: '0.x', examples: 'none' }] },
      { labels: 'none', lines: [{ examples: [] }] },
    ])
      assert.deepEqual(m.collect(document), empty, JSON.stringify(document))
  })

  test("Nuxt Content's own fields on the document are not read as the registry's", () => {
    const data = m.collect({
      ...registry(),
      slug: 'registry',
      dir: '/examples',
      path: '/examples/registry',
      extension: '.json',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    assert.equal(data.examples.length, 3)
  })

  test('a new example in the registry is listed, with its line and its UI framework', () => {
    const added = registry()
    added.lines.push({
      druxt: '3.0.x',
      examples: [
        example({ name: 'sample-new', title: 'A new sample', druxt: '3.0.x', ui: 'new-ui' }),
      ],
    })
    const data = m.collect(added)
    assert.equal(data.lines[0], '3.0.x')
    assert.ok(data.uis.includes('new-ui'))
    assert.deepEqual(
      data.examples[0].rows.map(({ key }) => key),
      ['sample-new@3.0.x']
    )
  })
})

describe('the filters', () => {
  test('offer the lines the registry holds, newest first, a compat branch under its line', () => {
    assert.deepEqual(m.collect(registry()).lines, ['2.0.x', '1.0.x', '0.x'])
  })

  test('offer the UI frameworks in use, in the order of their names', () => {
    // Bootstrap, No UI framework, sample-ui, Tailwind CSS.
    assert.deepEqual(m.collect(registry()).uis, ['bootstrap', 'none', 'sample-ui', 'tailwind'])
  })

  test('a line no example is on, and an example with no UI framework, add no option', () => {
    const data = m.collect({
      lines: [
        { druxt: '1.0.x', examples: [] },
        { druxt: '0.x', examples: [example({ ui: undefined })] },
      ],
    })
    assert.deepEqual(data.lines, ['0.x'])
    assert.deepEqual(data.uis, [])
  })

  test('a row matches the line and the UI framework asked for, and either left out is any', () => {
    const row = { line: '2.0.x', ui: 'tailwind' }
    assert.equal(m.matches(row), true)
    assert.equal(m.matches(row, {}), true)
    assert.equal(m.matches(row, { line: '', ui: '' }), true)
    assert.equal(m.matches(row, { ui: 'tailwind' }), true)
    assert.equal(m.matches(row, { ui: 'bootstrap' }), false)
    assert.equal(m.matches(row, { line: '2.0.x' }), true)
    assert.equal(m.matches(row, { line: '1.0.x' }), false)
    assert.equal(m.matches(row, { line: '2.0.x', ui: 'bootstrap' }), false)
  })

  test('filtering by a UI framework shows the examples and the lines that use it', () => {
    const { examples } = m.collect(registry())
    assert.deepEqual(rows({ examples: m.shown(examples, { ui: 'bootstrap' }) }), [
      'sample-magazine@2.0.x-compat',
      'sample-magazine@1.0.x',
      'sample-magazine@0.x',
    ])
    assert.deepEqual(rows({ examples: m.shown(examples, { ui: 'tailwind' }) }), [
      'sample-magazine@2.0.x',
    ])
  })

  test('filtering by a line shows what runs on it, natively or through the compatibility layer', () => {
    const { examples } = m.collect(registry())
    assert.deepEqual(rows({ examples: m.shown(examples, { line: '2.0.x' }) }), [
      'sample-magazine@2.0.x',
      'sample-magazine@2.0.x-compat',
      'sample-brochure@2.0.x',
    ])
    assert.deepEqual(rows({ examples: m.shown(examples, { line: '2.0.x', ui: 'bootstrap' }) }), [
      'sample-magazine@2.0.x-compat',
    ])
  })

  test('no filter shows every row, and a filter nothing matches shows none', () => {
    const { examples } = m.collect(registry())
    assert.equal(rows({ examples: m.shown(examples) }).length, 6)
    assert.equal(rows({ examples: m.shown(examples, {}) }).length, 6)
    assert.deepEqual(m.shown(examples, { line: '1.0.x', ui: 'tailwind' }), [])
    // The list it was given is left as it was.
    assert.equal(rows({ examples }).length, 6)
  })
})

describe('the names a reader sees', () => {
  const { labels } = m.collect(registry())

  test('a value the registry names is shown by that name', () => {
    assert.equal(m.labelOf(labels, 'ui', 'tailwind'), 'Tailwind CSS')
    assert.equal(m.labelOf(labels, 'features', 'sign-in'), 'Sign in')
    assert.equal(m.labelOf(labels, 'renderer', 'nuxt'), 'Nuxt')
    assert.equal(m.labelOf(labels, 'renderer', 'node'), 'Node.js')
  })

  test('a value it does not name is shown as it is written', () => {
    assert.equal(m.labelOf(labels, 'ui', 'sample-ui'), 'sample-ui')
    assert.equal(m.labelOf(labels, 'renderer', 'vue'), 'vue')
    assert.equal(m.labelOf({ ui: labels.ui }, 'renderer', 'nuxt'), 'nuxt')
    assert.equal(m.labelOf({}, 'ui', 'tailwind'), 'tailwind')
    assert.equal(m.labelOf(undefined, 'ui', 'tailwind'), 'tailwind')
    assert.equal(m.labelOf({ ui: { tailwind: '' } }, 'ui', 'tailwind'), 'tailwind')
    assert.equal(m.labelOf({ ui: { tailwind: 7 } }, 'ui', 'tailwind'), 'tailwind')
    // A name that is a property of every object is not a label.
    assert.equal(m.labelOf(labels, 'ui', 'constructor'), 'constructor')
    assert.equal(m.labelOf(labels, 'constructor', 'name'), 'name')
  })

  test('labels that are not written as the registry writes them are left out', () => {
    assert.deepEqual(
      m.collect({ labels: { ui: 'all', features: null }, ...lineOf('0.x', example()) }).labels,
      {}
    )
    assert.deepEqual(m.collect({ labels: ['ui'], ...lineOf('0.x', example()) }).labels, {})
  })

  test('what renders a row is its renderer and version', () => {
    assert.equal(m.rendererOf({ renderer: 'nuxt', rendererVersion: '4' }, labels), 'Nuxt 4')
    assert.equal(m.rendererOf({ renderer: 'nuxt', rendererVersion: '4' }, {}), 'nuxt 4')
    assert.equal(
      m.rendererOf({ renderer: 'nuxt', rendererVersion: '4' }, { renderer: { nuxt: 'Nuxt' } }),
      'Nuxt 4'
    )
    assert.equal(m.rendererOf({ renderer: 'node', rendererVersion: '' }, labels), 'Node.js')
    assert.equal(m.rendererOf({ renderer: 'vue', rendererVersion: '' }, labels), 'vue')
    // The registry's own names for what renders an example, read as it gives them.
    const named = m.collect({
      labels: { renderer: { node: 'Node.js', vue: 'Vue' } },
      ...lineOf('0.x', example({ renderer: 'node', rendererVersion: '18' })),
    })
    assert.equal(m.rendererOf(named.examples[0].rows[0], named.labels), 'Node.js 18')
    assert.equal(m.rendererOf({ renderer: 'vue', rendererVersion: '2.7' }, named.labels), 'Vue 2.7')
    assert.equal(m.rendererOf({ renderer: 'nuxt', rendererVersion: '2' }, named.labels), 'nuxt 2')
    assert.equal(m.rendererOf({ renderer: '', rendererVersion: '' }, labels), '')
  })

  test('a line is named with Druxt, and says when it is the compatibility layer', () => {
    assert.equal(m.lineOf({ line: '2.0.x', compat: false }), 'Druxt 2.0.x')
    assert.equal(m.lineOf({ line: '2.0.x', compat: true }), 'Druxt 2.0.x, compatibility layer')
  })
})

/** What Nuxt Content's API answers the browser with: a status, and the server's own message. */
const answered = (status, body) =>
  Object.assign(new Error('Not Found'), {
    response: {
      status,
      json: async () => {
        if (body === undefined) throw new SyntaxError('Unexpected end of JSON input')
        return body
      },
    },
  })

describe('a registry that is not there', () => {
  test('is told from one that could not be read', async () => {
    // On the server Nuxt Content says the path was not found.
    assert.equal(await m.notThere(new Error('/examples/registry not found')), true)
    // In the browser its API answers 404, with the same message.
    assert.equal(await m.notThere(answered(404, { message: '/examples/registry not found' })), true)
    for (const failed of [
      new TypeError('this.$content is not a function'),
      new TypeError('Failed to fetch'),
      answered(502, { message: '/examples/registry not found' }),
      // The API answers 404 for a query that failed some other way, too.
      answered(404, { message: "Cannot read properties of undefined (reading 'chain')" }),
      answered(404, {}),
      answered(404, null),
      answered(404),
      new Error('not found in the index'),
      new Error(''),
      undefined,
      null,
      'not found',
    ])
      assert.equal(await m.notThere(failed), false, String(failed && failed.message))
  })
})

describe('the demo a row gives the panel', () => {
  const magazine = () =>
    m.collect(registry()).examples.find(({ name }) => name === 'sample-magazine').rows
  const row = (stackblitz, over = {}) =>
    m.collect(lineOf('0.x', example({ stackblitz, ...over }))).examples[0].rows[0]

  test('has its repository, branch, file and view, and is named for the example and its line', () => {
    const made = m.demoOf(magazine()[3])
    assert.deepEqual(made, {
      ...demo.DEMO,
      repo: 'example-org/sample-magazine',
      branch: '0.x',
      file: 'components/Teaser.vue',
      view: 'both',
      poster: '',
      posterWide: '',
      title: 'Sample magazine · Druxt 0.x',
      description: 'Sample magazine on Druxt 0.x',
    })
    assert.equal(
      demo.embedUrl(made),
      'https://stackblitz.com/github/example-org/sample-magazine/tree/0.x?embed=1&file=components%2FTeaser.vue&view=both&hideNavigation=1&corp=1'
    )
    assert.equal(demo.sourceUrl(made), 'https://github.com/example-org/sample-magazine/tree/0.x')
  })

  test('has its poster images when the registry gives them', () => {
    const made = m.demoOf(magazine()[0])
    assert.equal(made.poster, '/images/umami-demo-poster.webp')
    assert.equal(made.posterWide, '/images/umami-demo-poster-wide.webp')
    assert.equal(made.file, undefined)
  })

  test('says when it runs through the compatibility layer', () => {
    const made = m.demoOf(magazine()[1])
    assert.equal(made.branch, '2.0.x-compat')
    assert.equal(made.title, 'Sample magazine · Druxt 2.0.x, compatibility layer')
    assert.equal(
      made.description,
      'Sample magazine on Druxt 2.0.x, through the compatibility layer'
    )
  })

  test('each row of an example is a demo of its own', () => {
    const values = magazine().map((entry) => demo.startValue(m.demoOf(entry)))
    assert.deepEqual(values, [
      'example-org/sample-magazine#2.0.x',
      'example-org/sample-magazine#2.0.x-compat',
      'example-org/sample-magazine#1.0.x',
      'example-org/sample-magazine#0.x',
    ])
  })

  test('a row with nothing to run in a browser tab has none', () => {
    const brochure = m.collect(registry()).examples.find(({ name }) => name === 'sample-brochure')
    assert.equal(brochure.rows[0].stackblitz, null)
    assert.equal(m.demoOf(brochure.rows[0]), null)
    for (const stackblitz of [undefined, null, 'example-org/sample', [], {}, { branch: '0.x' }])
      assert.equal(m.demoOf(row(stackblitz)), null, JSON.stringify(stackblitz))
  })

  test('a repository or branch that is not one has none, and is not swapped for another demo', () => {
    for (const stackblitz of [
      { repo: 'sample' },
      { repo: 'example-org/../sample' },
      { repo: 'https://github.com/example-org/sample' },
      { repo: 'example-org/sample', branch: '../main' },
      { repo: 'example-org/sample', branch: 7 },
    ])
      assert.equal(m.demoOf(row(stackblitz)), null, JSON.stringify(stackblitz))
  })

  test('an example with nothing to preview asks StackBlitz for its editor alone', () => {
    const made = m.demoOf(
      row({
        repo: 'example-org/sample-script',
        branch: '0.x',
        file: 'src/index.js',
        view: 'editor',
      })
    )
    assert.equal(made.view, 'editor')
    const address =
      'https://stackblitz.com/github/example-org/sample-script/tree/0.x?embed=1&file=src%2Findex.js&view=editor&hideNavigation=1&corp=1'
    assert.equal(demo.embedUrl(made), address)
    // The test registry has one such row.
    const script = m.collect(registry()).examples.find(({ name }) => name === 'sample-script')
    assert.equal(demo.embedUrl(m.demoOf(script.rows[0])), address)
  })

  test('a view StackBlitz does not have is the editor beside the preview', () => {
    assert.equal(m.demoOf(row({ repo: 'example-org/sample', view: 'preview' })).view, 'preview')
    assert.equal(m.demoOf(row({ repo: 'example-org/sample', view: 'editor' })).view, 'editor')
    assert.equal(m.demoOf(row({ repo: 'example-org/sample', view: 'sideways' })).view, 'both')
    assert.equal(m.demoOf(row({ repo: 'example-org/sample' })).view, 'both')
  })

  test('a poster is a path on the site or a secure address, and anything else is no poster', () => {
    const poster = (value) =>
      m.demoOf(row({ repo: 'example-org/sample' }, { poster: value, posterWide: value }))
    assert.equal(
      poster('https://sample.example.org/poster.webp').poster,
      'https://sample.example.org/poster.webp'
    )
    assert.equal(
      poster('https://sample.example.org/poster.webp').posterWide,
      'https://sample.example.org/poster.webp'
    )
    assert.equal(poster('/images/poster.webp').poster, '/images/poster.webp')
    for (const value of [
      'http://sample.example.org/poster.webp',
      '//sample.example.org/p.webp',
      'javascript:alert(1)',
      'poster.webp',
      7,
      null,
    ]) {
      assert.equal(poster(value).poster, '', String(value))
      assert.equal(poster(value).posterWide, '', String(value))
    }
  })

  test('the row whose Run was kept across the reload is found by its demo, its place and its page', () => {
    const all = magazine()
    const now = 1000000
    const kept = demo.keptStart(m.demoOf(all[2]), now - 2000, 0, '/examples')
    assert.equal(m.keptRow(kept, all, now, 0, '/examples'), all[2])
    // Another panel's, another page's, one too old to be this reload's, and none.
    assert.equal(m.keptRow(kept, all, now, 1, '/examples'), undefined)
    assert.equal(m.keptRow(kept, all, now, 0, '/'), undefined)
    assert.equal(m.keptRow(kept, all, now + demo.START_KEEP_MS, 0, '/examples'), undefined)
    assert.equal(m.keptRow(null, all, now, 0, '/examples'), undefined)
    // A row with nothing to run is never the one.
    const brochure = m.collect(registry()).examples.find(({ name }) => name === 'sample-brochure')
    assert.equal(m.keptRow(kept, brochure.rows, now, 0, '/examples'), undefined)
  })
})

/** The list, made but not mounted, as the tests of the demo panel make theirs. */
const made = []
const list = (propsData = { registry: registry() }) => {
  const vm = new (Vue.extend(List))({ propsData })
  made.push(vm)
  return vm
}
const draw = (vm) => createRenderer().renderToString(vm)
/** The markup of the list for a registry, with nothing picked. */
const drawn = (propsData) => draw(list(propsData))

/**
 * What a reader sees and hears: the text, with every tag and its attributes
 * taken out, and without the marks that are hidden from a screen reader.
 */
const words = (html) =>
  html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<span [^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
/** Each example's card, by its anchor. */
const cards = (html) =>
  Object.fromEntries(
    [...html.matchAll(/<article id="([^"]*)"[\s\S]*?<\/article>/g)].map(([card, id]) => [id, card])
  )
/** A card's rows, one for each line: an item of a list, or the one row of a card that has one. */
const rowsOf = (card) => [
  ...card.matchAll(
    /<(?:li|div) data-examples-row="([^"]*)"[\s\S]*?(?=<(?:li|div) data-examples-row|<\/article>)/g
  ),
]
/** The box at the head of a card, with its screenshot or what is drawn in its place. */
const shotOf = (card) => /<div [^>]*data-examples-shot="[^"]*"[\s\S]*?(?=<header)/.exec(card)[0]
/** One card, made but not mounted, to call what a click on it calls. */
const card = (example, labels = {}) => {
  const vm = new (Vue.extend(Card))({ propsData: { example, labels } })
  made.push(vm)
  return vm
}
/** Every link's text and address. */
const links = (html) =>
  [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, text]) => [
    words(text),
    href.replace(/&amp;/g, '&'),
  ])
/** Every button's text. */
const buttons = (html) =>
  [...html.matchAll(/<button [^>]*>([\s\S]*?)<\/button>/g)].map(([, text]) => words(text))
/** The values a filter offers, and the name each is shown by. */
const options = (html, name) =>
  [
    ...html.matchAll(
      new RegExp(
        `<input [^>]*name="${name}"[^>]*value="([^"]*)"[^>]*>\\s*<span[^>]*>([^<]*)</span>`,
        'g'
      )
    ),
  ].map(([, value, label]) => [value, label.trim()])
/** Every address the markup would fetch. */
const requested = (html) =>
  [...html.matchAll(/\s(?:src|srcset|data)="([^"]*)"/g)].map(([, url]) => url)

/** A browser's window, as far as the list and the panel read it. */
const page = ({ isolated = true, path = '/examples', kept, name = '' } = {}) => {
  const stored = kept === undefined ? {} : { [demo.START_KEY]: kept }
  const assigned = []
  globalThis.window = {
    name,
    crossOriginIsolated: isolated,
    location: { pathname: path, search: '', assign: (to) => assigned.push(to) },
    sessionStorage: {
      getItem: (key) => (key in stored ? stored[key] : null),
      setItem: (key, value) => (stored[key] = value),
      removeItem: (key) => delete stored[key],
    },
  }
  return { stored, assigned }
}

afterEach(() => {
  made.splice(0).forEach((vm) => vm.$destroy())
  delete globalThis.window
})

describe('the list of examples', () => {
  test("has a card for each example, in the registry's order, anchored by its name", async () => {
    const html = await drawn()
    assert.deepEqual(Object.keys(cards(html)), [
      'sample-magazine',
      'sample-brochure',
      'sample-script',
    ])
    assert.deepEqual(
      [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(([, title]) => words(title)),
      ['Sample magazine', 'Sample brochure', 'Sample script']
    )
    assert.match(words(cards(html)['sample-magazine']), /Test data: a magazine in two languages\./)
  })

  test('the grid has as many columns as its own width holds, up to three', () => {
    // The column the list is in changes width with the window and with the
    // sidebar, which a reader can collapse. The grid counts columns from its
    // own width, so a wider column holds another card at the same window size.
    const source = readFileSync(
      new URL('../nuxt/components/app/examples/List.vue', import.meta.url),
      'utf8'
    )
    const [, columns] = /\.examples-grid \{\s*grid-template-columns: ([^;]+);/.exec(source) || []
    assert.ok(columns, 'the grid sets its own columns')
    assert.match(columns, /^repeat\(auto-fill, minmax\(/)
    // A card is never wider than the grid, on a phone.
    assert.match(columns, /min\(100%, /)
    // A card is at least a third of the grid, less the two gaps, so a fourth column never forms.
    assert.match(columns, /calc\(\(100% - 3rem\) \/ 3\)/)
    assert.doesNotMatch(source, /md:grid-cols-2|2xl:grid-cols-3/)
  })

  test('the cards are in a grid, and each fills its place so a row of them ends level', async () => {
    const html = await drawn()
    assert.match(html, /<ul class="[^"]*\bgrid\b[^"]*\bexamples-grid\b[^"]*"/)
    for (const drawn of Object.values(cards(html))) {
      assert.match(drawn, /^<article id="[^"]*" class="[^"]*\bh-full\b/)
      // The card is a column, and its actions are pushed to its foot.
      assert.match(drawn, /<div class="[^"]*\bh-full\b[^"]*\bflex-col\b[^"]*\brounded-box\b/)
    }
    assert.match(
      rowsOf(cards(html)['sample-brochure'])[0][0],
      /<div data-examples-actions[^>]* class="[^"]*\bmt-auto\b/
    )
  })

  test('a card shows the screenshot of its example at its head, sized so nothing shifts as it loads', async () => {
    const all = cards(await drawn())
    for (const name of ['sample-magazine', 'sample-brochure']) {
      const shot = shotOf(all[name])
      assert.match(shot, /^<div [^>]*data-examples-shot="picture"/)
      assert.deepEqual(shot.match(/<img [^>]*>/g), [
        '<img src="/images/umami-demo-poster.webp" alt="" width="760" height="560" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover object-top">',
      ])
      // It comes before the example's name, and the card has no other.
      assert.ok(all[name].indexOf(shot) < all[name].indexOf('<h3'))
      assert.equal(all[name].match(/<img /g).length, 1)
    }
    assert.doesNotMatch(all['sample-script'], /<img /)
    // Its shape is fixed by the box around it, with or without a picture.
    const source = readFileSync(
      new URL('../nuxt/components/app/examples/Card.vue', import.meta.url),
      'utf8'
    )
    assert.match(source, /\.examples-shot \{[^}]*aspect-ratio: 16 \/ 10;/)
    for (const drawn of Object.values(all))
      assert.match(shotOf(drawn), /^<div [^>]*class="examples-shot /)
  })

  test('a card with no screenshot draws what it is built with in its place, for the eye alone', async () => {
    const all = cards(await drawn())
    const shot = shotOf(all['sample-script'])
    assert.match(shot, /^<div [^>]*data-examples-shot="drawn"/)
    assert.match(shot, /<div aria-hidden="true"[^>]*>[\s\S]*Node\.js[\s\S]*No UI framework/)
    // The renderer is named without its version, which the row gives.
    assert.doesNotMatch(shot, /22/)
    // A renderer and a UI framework the registry has no name for are drawn as written.
    const plain = cards(
      await drawn({
        registry: lineOf('0.x', example({ renderer: 'sample-renderer', ui: 'sample-ui' })),
      })
    )
    assert.match(shotOf(plain['sample-shop']), /sample-renderer[\s\S]*sample-ui/)
    // With neither, it is the example's name.
    const bare = cards(
      await drawn({ registry: lineOf('0.x', example({ renderer: undefined, ui: undefined })) })
    )
    assert.match(shotOf(bare['sample-shop']), /<div aria-hidden="true"[^>]*>[\s\S]*Sample shop/)
    // A screenshot at an address the page may not draw is no screenshot.
    const unsafe = cards(
      await drawn({ registry: lineOf('0.x', example({ poster: 'javascript:alert(1)' })) })
    )
    assert.match(shotOf(unsafe['sample-shop']), /data-examples-shot="drawn"/)
    assert.doesNotMatch(unsafe['sample-shop'], /<img |javascript:/)
  })

  test("a click on the picture runs the card's first row that can run, as its Run does", async () => {
    const { examples, labels } = m.collect(registry())
    const [magazine, brochure, script] = examples
    const emitted = (example) => {
      const vm = card(example, labels)
      const ran = []
      vm.$on('run', (row) => ran.push(row.key))
      vm.runFirst()
      return ran
    }
    assert.deepEqual(emitted(magazine), ['sample-magazine@2.0.x'])
    assert.deepEqual(emitted(script), ['sample-script@0.x'])
    assert.deepEqual(emitted(brochure), [])
    // The rows a filter leaves are the card's rows.
    const [filtered] = m.shown([magazine], { line: '1.0.x' })
    assert.deepEqual(emitted(filtered), ['sample-magazine@1.0.x'])
    // A row with nothing to run is passed over for the next that has.
    const mixed = m.collect({
      lines: [
        { druxt: '1.0.x', examples: [example({ druxt: '1.0.x' })] },
        { druxt: '0.x', examples: [example({ stackblitz: { repo: 'example-org/sample-shop' } })] },
      ],
    }).examples[0]
    assert.deepEqual(emitted(mixed), ['sample-shop@0.x'])
    // The box is what is clicked, and it shows a pointer only when a click does something.
    const source = readFileSync(
      new URL('../nuxt/components/app/examples/Card.vue', import.meta.url),
      'utf8'
    )
    assert.match(source, /<div\s[^>]*data-examples-shot[^>]*@click="runFirst"/)
    const all = cards(await drawn())
    assert.match(shotOf(all['sample-magazine']), /^<div [^>]*class="[^"]*\bcursor-pointer\b/)
    assert.match(shotOf(all['sample-script']), /^<div [^>]*class="[^"]*\bcursor-pointer\b/)
    assert.doesNotMatch(shotOf(all['sample-brochure']), /cursor-pointer/)
    // A row of several has its actions under it, and not at the card's foot.
    assert.doesNotMatch(
      all['sample-magazine'],
      /<div data-examples-actions[^>]* class="[^"]*\bmt-auto\b/
    )
  })

  test('the picture is no Tab stop and says nothing: Run is the way in for a keyboard and a screen reader', async () => {
    const all = cards(await drawn())
    for (const drawn of Object.values(all)) {
      const shot = shotOf(drawn)
      assert.doesNotMatch(shot, /<a |<button|tabindex|role=|aria-label|title=/)
      // What it holds is a picture with no text of its own, or is hidden.
      const said = shot
        .replace(/<img [^>]*alt=""[^>]*>/g, '')
        .replace(/<div aria-hidden="true"[\s\S]*$/, '')
        .replace(/<span aria-hidden="true"[\s\S]*?<\/span>/g, '')
      assert.equal(words(said), '')
    }
    // Run says what it runs, once.
    assert.equal(
      all['sample-script'].match(/aria-label="Run Sample script on Druxt 0\.x"/g).length,
      1
    )
  })

  test('a card with one line is no list of one, and a card with several has a row for each', async () => {
    const all = cards(await drawn())
    for (const name of ['sample-brochure', 'sample-script']) {
      assert.doesNotMatch(all[name], /<li data-examples-row/)
      assert.equal(all[name].match(/<div data-examples-row/g).length, 1)
      // Its features are its only list.
      assert.equal(all[name].match(/<ul /g).length, 1)
    }
    assert.equal(all['sample-magazine'].match(/<li data-examples-row/g).length, 4)
    assert.doesNotMatch(all['sample-magazine'], /<div data-examples-row/)
    // A filter that leaves a card one row draws it as a card of one.
    const vm = list()
    vm.wanted.line = '1.0.x'
    const narrowed = cards(await draw(vm))['sample-magazine']
    assert.equal(narrowed.match(/<div data-examples-row/g).length, 1)
    assert.doesNotMatch(narrowed, /<li data-examples-row/)
  })

  test('a card has a row for each line the example is on, newest first', async () => {
    const magazine = cards(await drawn())['sample-magazine']
    assert.deepEqual(
      rowsOf(magazine).map(([, key]) => key),
      [
        'sample-magazine@2.0.x',
        'sample-magazine@2.0.x-compat',
        'sample-magazine@1.0.x',
        'sample-magazine@0.x',
      ]
    )
  })

  test('each row has its own links: the code, StackBlitz and the hosted site where there is one', async () => {
    const [newest, compat, , oldest] = rowsOf(cards(await drawn())['sample-magazine']).map(
      ([row]) => links(row)
    )
    assert.deepEqual(newest, [
      ['Code', 'https://github.com/example-org/sample-magazine/tree/2.0.x'],
      ['StackBlitz', 'https://stackblitz.com/github/example-org/sample-magazine/tree/2.0.x'],
      ['Live site', 'https://sample-magazine.example.org'],
    ])
    assert.deepEqual(compat, [
      ['Code', 'https://github.com/example-org/sample-magazine/tree/2.0.x-compat'],
      ['StackBlitz', 'https://stackblitz.com/github/example-org/sample-magazine/tree/2.0.x-compat'],
    ])
    assert.deepEqual(oldest, [
      ['Code', 'https://github.com/example-org/sample-magazine/tree/0.x'],
      ['StackBlitz', 'https://stackblitz.com/github/example-org/sample-magazine/tree/0.x'],
    ])
    // In a card of one row too.
    assert.deepEqual(links(rowsOf(cards(await drawn())['sample-brochure'])[0][0]), [
      ['Code', 'https://github.com/example-org/sample-brochure/tree/2.0.x'],
      ['Live site', 'https://sample-brochure.example.org'],
    ])
  })

  test('a link opens in a new tab and says where it goes, for a reader who hears it alone', async () => {
    const [row] = rowsOf(cards(await drawn())['sample-magazine'])[0]
    const tags = row.match(/<a [^>]*>/g)
    assert.equal(tags.length, 3)
    for (const tag of tags) assert.match(tag, /target="_blank" rel="noopener"/)
    assert.match(tags[0], /aria-label="Code of Sample magazine on Druxt 2\.0\.x"/)
    assert.match(tags[1], /aria-label="StackBlitz project of Sample magazine on Druxt 2\.0\.x"/)
    assert.match(tags[2], /aria-label="Live site of Sample magazine on Druxt 2\.0\.x"/)
  })

  test('a row names its line, what renders it and its UI framework', async () => {
    const all = cards(await drawn())
    const [newest, compat] = rowsOf(all['sample-magazine']).map(([row]) => words(row))
    assert.match(newest, /^Druxt 2\.0\.x Nuxt 4 · Tailwind CSS/)
    assert.doesNotMatch(newest, /Compatibility layer/)
    assert.match(compat, /^Druxt 2\.0\.x Compatibility layer Nuxt 2 · Bootstrap/)
    // A dot between two parts keeps to the part before it, so no line of a narrow card begins with one.
    const [raw] = rowsOf(all['sample-magazine'])[0]
    assert.match(raw, /Nuxt 4\u00a0· Tailwind CSS(\u00a0|&nbsp;)· <span data-examples-licence/)
    assert.doesNotMatch(/<p class="inline[^>]*>[\s\S]*?<\/p>/.exec(raw)[0], /[^\u00a0;]· /)
    // A UI framework the registry has no name for is shown as it is written.
    assert.match(words(rowsOf(all['sample-brochure'])[0][0]), /^Druxt 2\.0\.x Nuxt 4 · sample-ui/)
    assert.match(
      words(rowsOf(all['sample-script'])[0][0]),
      /^Druxt 0\.x Node\.js 22 · No UI framework/
    )
    // And so is what renders it, without a name for that.
    const unnamed = registry()
    delete unnamed.labels.renderer
    const plain = cards(await drawn({ registry: unnamed }))
    assert.match(words(rowsOf(plain['sample-script'])[0][0]), /^Druxt 0\.x node 22 · /)
  })

  test('a row says its licence as the registry writes it, and nothing when it gives none', async () => {
    const all = cards(await drawn())
    const licences = (card) =>
      rowsOf(card).map(([row]) =>
        [...row.matchAll(/<span data-examples-licence[^>]*>([\s\S]*?)<\/span>/g)].map(([, item]) =>
          words(item)
        )
      )
    assert.deepEqual(licences(all['sample-magazine']), [
      ['Licence: MIT AND GPL-2.0-or-later'],
      [],
      [],
      [],
    ])
    assert.deepEqual(licences(all['sample-brochure']), [['Licence: MIT']])
    assert.match(
      words(rowsOf(all['sample-magazine'])[0][0]),
      /^Druxt 2\.0\.x Nuxt 4 · Tailwind CSS · Licence: MIT AND GPL-2\.0-or-later/
    )
    assert.doesNotMatch(words(rowsOf(all['sample-magazine'])[1][0]), /Licence/)
    // A licence is text, whatever it holds.
    const marked = await drawn({
      registry: lineOf('0.x', example({ license: '<b>MIT</b>' })),
    })
    assert.doesNotMatch(marked, /<b>MIT<\/b>/)
    assert.match(words(marked), /Licence: &lt;b&gt;MIT&lt;\/b&gt;/)
  })

  test('a row lists what it shows, and says plainly which of it needs a real Drupal', async () => {
    const all = cards(await drawn())
    const [newest, compat] = rowsOf(all['sample-magazine']).map(([row]) => row)
    assert.deepEqual(
      [...newest.matchAll(/<li data-examples-feature[^>]*>([\s\S]*?)<\/li>/g)].map(([, item]) =>
        words(item)
      ),
      ['Whole site', 'Two languages', 'Search', 'Sign in · needs Drupal', 'Editing · needs Drupal']
    )
    assert.match(
      words(newest),
      /Needs Drupal: it works against a real Drupal backend, and not in the browser demo, which runs on a mock\./
    )
    assert.doesNotMatch(words(compat), /needs Drupal/i)
    // A feature the registry has no name for is shown as it is written.
    assert.match(words(rowsOf(all['sample-brochure'])[0][0]), /Whole site sample-feature/)
  })

  test('a row that can run in a browser tab has a Run button that says what it runs, and no other row has', async () => {
    const all = cards(await drawn())
    const magazine = rowsOf(all['sample-magazine']).map(([row]) => row)
    for (const row of magazine) assert.deepEqual(buttons(row), ['Run'])
    assert.match(
      magazine[1],
      /<button type="button" aria-label="Run Sample magazine on Druxt 2\.0\.x, compatibility layer"/
    )
    assert.deepEqual(buttons(all['sample-brochure']), [])
    assert.deepEqual(buttons(all['sample-script']), ['Run'])
  })

  test('the filters offer the lines and the UI frameworks the registry holds, and All', async () => {
    const html = await drawn()
    assert.deepEqual(options(html, 'examples-line'), [
      ['', 'All'],
      ['2.0.x', '2.0.x'],
      ['1.0.x', '1.0.x'],
      ['0.x', '0.x'],
    ])
    assert.deepEqual(options(html, 'examples-ui'), [
      ['', 'All'],
      ['bootstrap', 'Bootstrap'],
      ['none', 'No UI framework'],
      ['sample-ui', 'sample-ui'],
      ['tailwind', 'Tailwind CSS'],
    ])
    // Each group is labelled, and its options are radio buttons.
    assert.deepEqual(
      [...html.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)].map(([, legend]) => legend.trim()),
      ['Druxt line', 'UI framework']
    )
    assert.equal(html.match(/<input type="radio"/g).length, 9)
    assert.match(words(html), /3 examples/)
  })

  test('a filter with nothing to choose between is not drawn', async () => {
    const html = await drawn({
      registry: lineOf('0.x', example(), example({ name: 'sample-other', title: 'Sample other' })),
    })
    assert.doesNotMatch(html, /<fieldset|<input|<legend/)
    assert.match(words(html), /2 examples/)
    const lines = await drawn({
      registry: {
        lines: [
          { druxt: '0.x', examples: [example()] },
          { druxt: '1.0.x', examples: [example({ druxt: '1.0.x' })] },
        ],
      },
    })
    assert.deepEqual(
      [...lines.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)].map(([, legend]) => legend.trim()),
      ['Druxt line']
    )
    assert.match(words(lines), /1 example\b/)
  })

  test('a visitor filters by UI framework and sees the examples and lines that use it', async () => {
    const vm = list()
    vm.wanted.ui = 'bootstrap'
    const html = await draw(vm)
    assert.deepEqual(Object.keys(cards(html)), ['sample-magazine'])
    assert.deepEqual(
      rowsOf(cards(html)['sample-magazine']).map(([, key]) => key),
      ['sample-magazine@2.0.x-compat', 'sample-magazine@1.0.x', 'sample-magazine@0.x']
    )
    assert.match(html, /<input type="radio" name="examples-ui" value="bootstrap" checked="checked"/)
    assert.match(words(html), /Showing 1 of 3 examples/)
  })

  test('a filter by line and by UI framework shows the rows on both', async () => {
    const vm = list()
    vm.wanted.line = '2.0.x'
    vm.wanted.ui = 'bootstrap'
    const html = await draw(vm)
    assert.deepEqual(
      rowsOf(cards(html)['sample-magazine']).map(([, key]) => key),
      ['sample-magazine@2.0.x-compat']
    )
  })

  test('a filter that matches nothing says so, and offers every example again', async () => {
    const vm = list()
    vm.wanted.line = '1.0.x'
    vm.wanted.ui = 'tailwind'
    const html = await draw(vm)
    assert.deepEqual(cards(html), {})
    assert.match(words(html), /No example is on that line with that UI framework\./)
    assert.deepEqual(buttons(html), ['Show all examples'])
    // The filters stay, to change either.
    assert.equal(html.match(/<input type="radio"/g).length, 9)
    vm.reset()
    assert.deepEqual(vm.wanted, { line: '', ui: '' })
    assert.equal(Object.keys(cards(await draw(vm))).length, 3)
  })

  test('with no examples it says so, and has no filters and no cards', async () => {
    for (const registry of [
      null,
      undefined,
      {},
      { lines: [] },
      { lines: [{ druxt: '0.x', examples: [] }] },
    ]) {
      const html = await drawn({ registry, heading: 'Examples' })
      assert.match(words(html), /No examples are listed yet/)
      assert.doesNotMatch(html, /<fieldset|<input|<article|<button|data-try-panel/)
      assert.match(html, /<h2[^>]*>Examples<\/h2>/)
    }
  })

  test('while the registry is read it says so, and not that there are none', async () => {
    const html = await drawn({ registry: null, loading: true })
    assert.match(html, /<p role="status"[^>]*>\s*Loading the examples\s*<\/p>/)
    assert.doesNotMatch(words(html), /No examples are listed yet/)
  })

  test('when the registry could not be read it says so, and offers to try again', async () => {
    const html = await drawn({ registry: null, failed: true, heading: 'Examples' })
    assert.match(html, /<p role="alert"[^>]*>\s*The examples could not be loaded\.\s*<\/p>/)
    assert.deepEqual(buttons(html), ['Try again'])
    assert.doesNotMatch(words(html), /No examples are listed yet/)
    assert.doesNotMatch(html, /<fieldset|<input|<article|data-try-panel/)
    assert.match(html, /<h2[^>]*>Examples<\/h2>/)
    // Try again asks the section to read it again, and the section does.
    assert.match(
      readFileSync(new URL('../nuxt/components/app/examples/List.vue', import.meta.url), 'utf8'),
      /<button type="button" class="[^"]*" @click="\$emit\('retry'\)">Try again<\/button>/
    )
    assert.match(
      readFileSync(new URL('../nuxt/components/app/Examples.vue', import.meta.url), 'utf8'),
      /@retry="\$fetch"/
    )
    // While it is read again, it says that.
    assert.match(
      await drawn({ registry: null, failed: true, loading: true }),
      /Loading the examples/
    )
  })

  test('has its heading and text when an editor gave them, and neither when not', async () => {
    const html = await drawn({
      registry: registry(),
      heading: 'Run an example',
      text: 'Each one is a Druxt app.',
    })
    assert.match(html, /<h2[^>]*>Run an example<\/h2>/)
    assert.match(words(html), /Each one is a Druxt app\./)
    assert.doesNotMatch(await drawn(), /<h2/)
  })

  test("a registry's text cannot write markup, and an address that is not one is no link", async () => {
    const html = await drawn({
      registry: lineOf(
        '0.x',
        example({
          title: '<script>alert(1)</script>',
          description: '<img src=x onerror=alert(1)>',
          ui: '"><img src=x>',
          features: ['<b>bold</b>'],
          links: { repository: 'javascript:alert(1)', stackblitz: 'https://stackblitz.com/x' },
        })
      ),
    })
    assert.doesNotMatch(html, /<script|<img|<b>|javascript:/)
    assert.deepEqual(links(html), [['StackBlitz', 'https://stackblitz.com/x']])
    // Nor can a screenshot's address.
    const shot = await drawn({
      registry: lineOf('0.x', example({ poster: '/images/a.webp" onload="alert(1)' })),
    })
    assert.doesNotMatch(shot, /<img [^>]*onload="/)
  })
})

describe('running an example in the page', () => {
  const magazine = (vm) => vm.collected.examples.find(({ name }) => name === 'sample-magazine').rows
  /** The panel the list would draw, as far as Run reads it. */
  const panel = (framed = false) => {
    const started = []
    return {
      started,
      framed,
      startDemo: (reloaded) => started.push(reloaded),
      focusables: () => [],
      $refs: {},
    }
  }

  test("before a reader runs one there is no panel, and only the cards' screenshots are requested", async () => {
    const html = await drawn()
    assert.doesNotMatch(html, /data-try-panel|<iframe|<picture/)
    assert.deepEqual(requested(html), [
      '/images/umami-demo-poster.webp',
      '/images/umami-demo-poster.webp',
    ])
    // A screenshot kept on another site is asked for as its card nears the window, and not before.
    const elsewhere = await drawn({
      registry: lineOf('0.x', example({ poster: 'https://sample.example.org/poster.webp' })),
    })
    assert.deepEqual(requested(elsewhere), ['https://sample.example.org/poster.webp'])
    assert.match(
      elsewhere,
      /<img src="https:\/\/sample\.example\.org\/poster\.webp" [^>]*loading="lazy"/
    )
    assert.doesNotMatch(elsewhere, /stackblitz\.com\/github\/[^"]*embed/)
  })

  test('Run shows that example in the panel, on its poster, with its own title and links', async () => {
    const vm = list()
    vm.run(magazine(vm)[0])
    assert.equal(vm.chosen, 'sample-magazine@2.0.x')
    assert.deepEqual(vm.demo, m.demoOf(magazine(vm)[0]))
    const html = await draw(vm)
    assert.equal(html.match(/data-try-panel/g).length, 1)
    assert.match(html, /Sample magazine · Druxt 2\.0\.x/)
    assert.match(html, /Sample magazine on Druxt 2\.0\.x, running in this tab/)
    // The panel's two, and then the two cards that have a screenshot.
    assert.deepEqual(requested(html), [
      '/images/umami-demo-poster-wide.webp',
      '/images/umami-demo-poster.webp',
      '/images/umami-demo-poster.webp',
      '/images/umami-demo-poster.webp',
    ])
    assert.doesNotMatch(html, /<iframe/)
    // The panel is the list's own: no band or heading of another section.
    assert.doesNotMatch(html, /data-try-text|border-t border-base-300 bg-base-200/)
    // The panel is drawn before the cards, and the row it shows is marked.
    assert.ok(html.indexOf('data-try-panel') < html.indexOf('<article'))
    assert.equal(html.match(/aria-current="true"/g).length, 1)
    assert.match(html, /<li data-examples-row="sample-magazine@2\.0\.x" aria-current="true"/)
  })

  test('one panel shows whichever example was run last', async () => {
    const vm = list()
    vm.run(magazine(vm)[0])
    vm.run(magazine(vm)[3])
    const html = await draw(vm)
    assert.equal(html.match(/data-try-panel/g).length, 1)
    assert.match(html, /Sample magazine · Druxt 0\.x/)
    assert.doesNotMatch(html, /Sample magazine · Druxt 2\.0\.x/)
    assert.match(html, /<li data-examples-row="sample-magazine@0\.x" aria-current="true"/)
    // The one row of a card is marked the same way.
    vm.run(vm.collected.examples.find(({ name }) => name === 'sample-script').rows[0])
    const single = await draw(vm)
    assert.equal(single.match(/aria-current="true"/g).length, 1)
    assert.match(single, /<div data-examples-row="sample-script@0\.x" aria-current="true"/)
    assert.match(single, /Sample script · Druxt 0\.x/)
  })

  test('Run starts the demo once the panel has drawn the example', async () => {
    const vm = list()
    const drawn = panel()
    vm.$refs.demo = drawn
    vm.run(magazine(vm)[2])
    assert.deepEqual(drawn.started, [])
    await vm.$nextTick()
    assert.deepEqual(drawn.started, [false])
  })

  test('Run on the example that is already running shows it, and does not start it again', async () => {
    const vm = list()
    const drawn = panel(true)
    vm.$refs.demo = drawn
    vm.chosen = magazine(vm)[2].key
    vm.run(magazine(vm)[2])
    await vm.$nextTick()
    assert.deepEqual(drawn.started, [])
    // Another example is started, in the same panel.
    vm.run(magazine(vm)[3])
    await vm.$nextTick()
    assert.deepEqual(drawn.started, [false])
  })

  test('a filter that hides the running example leaves it in the panel', async () => {
    const vm = list()
    vm.run(magazine(vm)[0])
    vm.wanted.ui = 'bootstrap'
    const html = await draw(vm)
    assert.match(html, /Sample magazine · Druxt 2\.0\.x/)
    assert.doesNotMatch(html, /aria-current/)
  })

  test('after the reload that isolates the page, the example that was run is the one that starts', async () => {
    // The Run, on a page reached by a link within the site: not isolated.
    let { stored, assigned } = page({ isolated: false })
    let vm = list()
    const row = magazine(vm)[2]
    vm.run(row)
    const before = new (Vue.extend(Panel))({ propsData: { project: vm.demo, inline: true } })
    made.push(before)
    before.$track = () => {}
    before.startDemo()
    assert.deepEqual(assigned, ['/examples'])
    const kept = stored[demo.START_KEY]
    assert.match(kept, /^example-org\/sample-magazine#1\.0\.x~0~\/examples@\d+$/)

    // The reloaded page: isolated, with no row picked and no panel drawn.
    ;({ stored } = page({ isolated: true, kept }))
    vm = list()
    assert.equal(vm.chosen, null)
    assert.doesNotMatch(await draw(vm), /data-try-panel/)
    vm.resume()
    assert.equal(vm.chosen, 'sample-magazine@1.0.x')
    // The kept Start is left for the panel, which takes it as it mounts.
    assert.equal(stored[demo.START_KEY], kept)
    const after = new (Vue.extend(Panel))({ propsData: { project: vm.demo, inline: true } })
    made.push(after)
    const tracked = []
    after.$track = (name) => tracked.push(name)
    assert.equal(after.resumeStart(), true)
    assert.equal(after.demo.status, 'starting')
    assert.equal(after.demoProject.branch, '1.0.x')
    assert.deepEqual(tracked, ['start_try_demo', 'reload_try_demo'])
    assert.deepEqual(stored, {})
    const html = await draw(vm)
    assert.match(html, /Sample magazine · Druxt 1\.0\.x/)
  })

  test('a Start kept for another page, another panel or an earlier visit picks no row', () => {
    const vm = list()
    const row = magazine(vm)[2]
    const now = Date.now()
    for (const kept of [
      demo.keptStart(m.demoOf(row), now, 0, '/'),
      demo.keptStart(m.demoOf(row), now, 1, '/examples'),
      demo.keptStart(m.demoOf(row), now - demo.START_KEEP_MS - 1, 0, '/examples'),
      demo.keptStart(demo.DEMO, now, 0, '/examples'),
      'nothing',
    ]) {
      page({ kept })
      vm.resume()
      assert.equal(vm.chosen, null, kept)
    }
    page()
    vm.resume()
    assert.equal(vm.chosen, null)
  })

  test('a browser that keeps no session storage picks no row, and a Run there does not reload the page twice', async () => {
    page({ isolated: false, name: demo.RELOADED_NAME })
    globalThis.window.sessionStorage = {
      getItem() {
        throw new Error('denied')
      },
    }
    const vm = list()
    vm.resume()
    assert.equal(vm.chosen, null)
    // The mark the first Run left on the window is taken, once.
    assert.equal(globalThis.window.name, '')
    const drawn = panel()
    vm.$refs.demo = drawn
    vm.run(magazine(vm)[0])
    await vm.$nextTick()
    assert.deepEqual(drawn.started, [true])
  })

  test("the list picks the kept row as it mounts, where the panel will be among the page's panels", () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/examples/List.vue', import.meta.url),
      'utf8'
    )
    assert.match(source, /mounted\(\) \{\s*this\.resume\(\)/)
    assert.match(source, /querySelectorAll\('\[data-try-layout\]'\)/)
    assert.match(source, /DOCUMENT_POSITION_PRECEDING/)
    // With no document, as here, it is the page's first panel.
    assert.equal(list().panelPlace(), 0)
  })
})

describe('the Examples Canvas component', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const yml = loadYaml(read('nuxt/components/canvas/examples/component.yml'))
  /** The section, with the registry Nuxt Content would give it. */
  const section = (content, propsData = {}) => {
    const Section = Vue.extend(Examples)
    Section.prototype.$content = content
    const vm = new Section({ propsData })
    made.push(vm)
    return vm
  }
  /** Nuxt Content, holding one document. */
  const holding = (document) => {
    const asked = []
    const content = (...path) => {
      asked.push(path.join('/'))
      return { fetch: async () => document }
    }
    return { asked, content }
  }

  test('is named Examples, with a heading and a text an editor may leave empty', () => {
    assert.equal(yml.name, 'Examples')
    assert.equal(yml.machineName, 'examples')
    assert.deepEqual(yml.required, [])
    assert.deepEqual(Object.keys(yml.props.properties), ['heading', 'text'])
    for (const input of Object.values(yml.props.properties)) {
      assert.equal(input.type, 'string')
      assert.equal(typeof input.examples[0], 'string')
    }
    assert.deepEqual(yml.slots, {})
  })

  test('reads the registry from Nuxt Content, as one document', async () => {
    const { asked, content } = holding(registry())
    const vm = section(content, { heading: 'Run an example' })
    await Examples.fetch.call(vm)
    assert.deepEqual(asked, ['examples/registry'])
    const html = await draw(vm)
    assert.match(html, /<h2[^>]*>Run an example<\/h2>/)
    assert.equal(Object.keys(cards(html)).length, 3)
  })

  test('a build with no registry lists no examples, and says so', async () => {
    const absent = () => ({
      fetch: async () => {
        throw new Error('/examples/registry not found')
      },
    })
    const vm = section(absent)
    await Examples.fetch.call(vm)
    assert.equal(vm.registry, null)
    assert.match(words(await draw(vm)), /No examples are listed yet/)
    // In the browser, Nuxt Content's API answers a missing document with a 404.
    const gone = section(() => ({
      fetch: async () => {
        throw answered(404, { message: '/examples/registry not found' })
      },
    }))
    await Examples.fetch.call(gone)
    assert.equal(gone.registry, null)
  })

  test('a registry that could not be read is an error, and not an empty registry', async () => {
    for (const content of [
      undefined,
      () => ({
        fetch: async () => {
          throw new TypeError('Failed to fetch')
        },
      }),
      () => ({
        fetch: async () => {
          throw answered(502, { message: 'Bad Gateway' })
        },
      }),
      () => ({
        fetch: async () => {
          throw answered(404, { message: 'the query failed' })
        },
      }),
    ]) {
      const vm = section(content)
      await assert.rejects(Examples.fetch.call(vm))
      assert.equal(vm.registry, null)
    }
    // Nuxt keeps the error a fetch threw, and the section says so.
    const vm = section(undefined)
    vm.$fetchState = { pending: false, error: new Error('Failed to fetch') }
    const html = await draw(vm)
    assert.match(words(html), /The examples could not be loaded/)
    assert.doesNotMatch(words(html), /No examples are listed yet/)
  })

  test('a new example in the registry appears with no edit to the site', async () => {
    const added = registry()
    added.lines[0].examples.push(
      example({ name: 'sample-new', title: 'A new sample', ui: 'new-ui' })
    )
    const vm = section(holding(added).content)
    await Examples.fetch.call(vm)
    const html = await draw(vm)
    assert.ok(Object.keys(cards(html)).includes('sample-new'))
    assert.ok(options(html, 'examples-ui').some(([value]) => value === 'new-ui'))
    // The site's own files name no example.
    for (const file of [
      'nuxt/lib/examples.js',
      'nuxt/components/app/Examples.vue',
      'nuxt/components/app/examples/List.vue',
      'nuxt/components/app/examples/Card.vue',
      'nuxt/components/canvas/examples/index.vue',
    ])
      assert.doesNotMatch(read(file), /umami|dashi|druxt-example-/i, file)
  })

  test('an editor places it with its inputs, and it draws the section', async () => {
    const Wrapped = Vue.extend(Placed)
    Vue.prototype.$content = holding(registry()).content
    try {
      const html = await createRenderer().renderToString(
        new Vue({
          render: (h) => h(Wrapped, { props: { heading: 'Run an example', text: 'Pick one.' } }),
        })
      )
      assert.match(html, /<h2[^>]*>Run an example<\/h2>/)
      assert.match(words(html), /Pick one\./)
    } finally {
      delete Vue.prototype.$content
    }
  })

  test('the registry is fetched by the section, not by the wrapper Canvas draws it through', () => {
    // Nuxt stamps the key it hydrates a fetch by on the root through the
    // parent's attributes, which a wrapper with inheritAttrs off drops.
    assert.match(read('nuxt/components/app/Examples.vue'), /async fetch\(\) \{/)
    for (const file of [
      'nuxt/components/canvas/examples/index.vue',
      'nuxt/components/druxt/canvas/js/Examples.vue',
    ])
      assert.doesNotMatch(read(file), /fetch\(/, file)
  })

  test("Drupal's copy declares the same inputs, with the same titles and examples", () => {
    const config = loadYaml(read('drupal/config/sync/canvas.js_component.examples.yml'))
    assert.equal(config.machineName, 'examples')
    assert.equal(config.name, yml.name)
    assert.equal(config.type, 'external')
    assert.equal(config.status, true)
    assert.deepEqual(config.required, {})
    assert.deepEqual(config.props, yml.props.properties)
    assert.deepEqual(config.slots, {})
  })

  test("Drupal's component offers each input as a text field that may be left empty, with its example", () => {
    const component = loadYaml(read('drupal/config/sync/canvas.component.js.examples.yml'))
    assert.equal(component.id, 'js.examples')
    assert.equal(component.label, yml.name)
    assert.equal(component.source, 'js')
    assert.equal(component.source_local_id, 'examples')
    assert.deepEqual(component.dependencies, { config: ['canvas.js_component.examples'] })
    assert.match(component.active_version, /^[0-9a-f]{16}$/)
    const fields = component.versioned_properties.active.settings.prop_field_definitions
    assert.deepEqual(Object.keys(fields), Object.keys(yml.props.properties))
    for (const [name, field] of Object.entries(fields)) {
      assert.equal(field.required, false)
      assert.equal(field.field_type, 'string')
      assert.equal(field.field_widget, 'string_textfield')
      assert.deepEqual(field.default_value, [{ value: yml.props.properties[name].examples[0] }])
    }
  })

  test("Canvas's component list has it", () => {
    const folder = loadYaml(
      read('drupal/config/sync/canvas.folder.63edf6cf-9111-4d6f-b35b-55d38e39f38b.yml')
    )
    assert.ok(folder.items.includes('js.examples'))
    assert.ok(folder.dependencies.config.includes('canvas.component.js.examples'))
    assert.deepEqual(folder.items, [...folder.items].sort())
    assert.deepEqual(folder.dependencies.config, [...folder.dependencies.config].sort())
  })

  test('the examples page has the whole column from its Landing layout', async () => {
    // The page is a Canvas page, and a new one starts as Landing: the wide
    // column, with the sidebar as its strip of icons.
    const { pageGrid } = await import('../nuxt/utils/page-layout.js')
    assert.deepEqual(pageGrid('landing', '/examples'), { wide: true, sidebar: 'collapsed' })
  })

  test('the page an editor places it on is one the server isolates, so an example runs in the page', () => {
    assert.equal(demo.isolable('/examples'), true)
    assert.match(yml.props.properties.heading.description, /\/examples/)
  })
})
