// A Canvas page's table of contents is its sections' headings. Each section
// needs an anchor no other has, and a section an editor drops into another
// component's slot is still a section of the page.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canvasDraftSections, canvasSections } from '../nuxt/lib/canvas-sections.js'

const prose = (uuid, heading, slots = {}) => ({
  uuid,
  componentId: 'js.prose',
  props: { heading },
  slots,
})

describe("a Canvas page's sections", () => {
  test('two sections under one heading have an anchor each', () => {
    assert.deepEqual(
      canvasSections([prose('a', 'Use it'), prose('b', 'Use it'), prose('c', 'Use it')]),
      [
        { uuid: 'a', id: 'use-it', text: 'Use it' },
        { uuid: 'b', id: 'use-it-1', text: 'Use it' },
        { uuid: 'c', id: 'use-it-2', text: 'Use it' },
      ]
    )
  })

  test('the anchors are the same every time they are worked out', () => {
    const tree = [prose('a', 'Use it'), prose('b', 'Use it')]
    assert.deepEqual(canvasSections(tree), canvasSections(tree))
  })

  test('a section inside a slot is listed where the page draws it', () => {
    const tree = [
      prose('a', 'First'),
      {
        uuid: 'f',
        componentId: 'js.features',
        props: {},
        slots: {
          items: [
            prose('b', 'Inside'),
            { uuid: 'x', componentId: 'js.card', props: {}, slots: {} },
          ],
        },
      },
      prose('c', 'Last'),
    ]
    assert.deepEqual(
      canvasSections(tree).map(({ id }) => id),
      ['first', 'inside', 'last']
    )
  })

  test('a section without a heading, and any other component, is not listed', () => {
    assert.deepEqual(
      canvasSections([
        prose('a', undefined),
        prose('b', ''),
        { uuid: 'h', componentId: 'js.page-header', props: { heading: 'Title' } },
      ]),
      []
    )
    assert.deepEqual(canvasSections(undefined), [])
  })

  test('the page and its sections read the anchors from the one list', () => {
    const page = readFileSync(
      new URL('../nuxt/components/druxt/canvas/CanvasCanvasPage.vue', import.meta.url),
      'utf8'
    )
    const section = readFileSync(
      new URL('../nuxt/components/canvas/prose/index.vue', import.meta.url),
      'utf8'
    )
    assert.match(page, /canvasAnchors: \(\) => this\.anchors/)
    assert.match(page, /toc: \(\{ sections \}\) =>/)
    assert.match(section, /canvasAnchors\(\)\[\(\$attrs\.canvas \|\| \{\}\)\.uuid \|\| .+\.key\]/)
  })
})

// The editor's draft is a flat document, drawn by the headless renderer. Its
// sections get their anchors the same way, from the draft as it is now.
describe("a draft's sections", () => {
  const element = (type, props = {}, children = [], slots = {}) => ({
    type,
    props,
    children,
    slots,
  })
  const draft = {
    root: 'region',
    elements: {
      region: element('canvas-preview-content-region', {}, ['a', 'grid', 'c']),
      a: element('js.prose', { heading: 'Use it' }),
      grid: element('js.features', {}, [], { items: ['b'] }),
      b: element('js.prose', { heading: 'Use it' }),
      c: element('js.prose', { heading: 'Last', text: '<p>Text</p>' }),
    },
  }

  test('are in drawing order, each with its own anchor, by instance', () => {
    assert.deepEqual(canvasDraftSections(draft), [
      { uuid: 'a', id: 'use-it', text: 'Use it' },
      { uuid: 'b', id: 'use-it-1', text: 'Use it' },
      { uuid: 'c', id: 'last', text: 'Last' },
    ])
  })

  test('are none for no document, and an element is read once', () => {
    assert.deepEqual(canvasDraftSections(null), [])
    const loop = { root: 'a', elements: { a: element('js.prose', { heading: 'Loop' }, ['a']) } }
    assert.deepEqual(canvasDraftSections(loop), [{ uuid: 'a', id: 'loop', text: 'Loop' }])
  })

  test("the draft's renderer gives each section its anchor, and the page lists them", () => {
    const read = (file) => readFileSync(new URL(`../nuxt/${file}`, import.meta.url), 'utf8')
    assert.match(
      read('modules/canvas-headless/CanvasComponentTree.js'),
      /canvasAnchors: \(\) => this\.anchors/
    )
    assert.match(
      read('modules/canvas-headless/CanvasPage.vue'),
      /this\.\$emit\('refreshed', page\)/
    )
    const page = read('components/druxt/canvas/CanvasCanvasPage.vue')
    assert.match(page, /@refreshed="draftToc"/)
    assert.match(page, /if \(this\.draft\) this\.draftToc\(page\)/)
  })
})
