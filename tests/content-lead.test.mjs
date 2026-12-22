// Where the live card goes on an API or module page: after the generated
// member index, or after the document's lead, as @nuxt/content parses the
// markdown.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

const { splitAtMembers, splitLead, tocAfterLead } = await import('../nuxt/utils/content.js')

const text = (value) => ({ type: 'text', value })
const el = (tag, children = [], props = {}) => ({ type: 'element', tag, props, children })
const nl = text('\n')
const tags = (body) =>
  body.children.filter((node) => node.type === 'element').map((node) => node.tag)

// docgen's page for a component: an anchor, its heading, its description,
// then the labelled See and Example paragraphs.
const apiPage = {
  type: 'root',
  children: [
    el('p', [el('a', [], { name: 'module_DruxtEntity' })]),
    nl,
    el('h2', [text('DruxtEntity')], { id: 'the-component' }),
    nl,
    el('p', [text('The DruxtEntity component renders a Drupal Content Entity.')]),
    nl,
    el('p', [text('Fields are rendered as DruxtField components.')]),
    nl,
    el('p', [el('strong', [text('See')])]),
    el('ul', [el('li', [text('/modules/entity')])]),
    el('p', [el('strong', [text('Example')])]),
    el('div', [el('pre')]),
    el('h3', [text('.getQuery(settings)')], { id: 'get-query' }),
  ],
}

// A module README: a banner, badges, its description and a screenshot, then
// its sections.
const readme = {
  type: 'root',
  children: [
    el('img', [], { src: 'banner.svg' }),
    el('p', [el('a', [el('img')]), text(' '), el('a', [el('img')])]),
    el('p', [text('DruxtEntity renders Drupal content in Vue.')]),
    el('p', [el('img', [], { src: '/images/druxt-entity.png' })]),
    el('h2', [text('Features')], { id: 'features' }),
    el('ul', [el('li', [text('Fields')])]),
  ],
}

describe('splitLead', () => {
  test('ends an API page lead at its first labelled paragraph', () => {
    const { lead, rest, ids } = splitLead(apiPage)
    assert.deepEqual(tags(lead), ['p', 'h2', 'p', 'p'])
    assert.deepEqual(tags(rest), ['p', 'ul', 'p', 'div', 'h3'])
    assert.deepEqual(ids, ['the-component'])
  })

  test("ends a README's lead at its second heading", () => {
    const { lead, rest, ids } = splitLead(readme)
    assert.deepEqual(tags(lead), ['img', 'p', 'p', 'p'])
    assert.deepEqual(tags(rest), ['h2', 'ul'])
    assert.deepEqual(ids, [])
  })

  test('ends the lead at a list or code block', () => {
    const body = {
      type: 'root',
      children: [
        el('h2', [text('A')], { id: 'a' }),
        el('p', [text('One.')]),
        el('div', [el('pre')]),
      ],
    }
    assert.deepEqual(tags(splitLead(body).lead), ['h2', 'p'])
  })

  test('keeps the whole document between the two parts', () => {
    const { lead, rest } = splitLead(apiPage)
    assert.deepEqual([...lead.children, ...rest.children], apiPage.children)
    assert.equal(lead.type, 'root')
  })

  test('stands up without a body', () => {
    assert.deepEqual(splitLead(undefined).lead.children, [])
  })
})

// The same page with docgen's member index, before the members themselves.
const indexed = {
  type: 'root',
  children: [
    ...apiPage.children.slice(0, -1),
    el('ul', [
      el('li', [el('a', [text('DruxtEntity')], { href: '#module_DruxtEntity' }), el('ul')]),
    ]),
    nl,
    el('p', [el('a', [], { name: 'module_DruxtEntity.methods.getQuery' })]),
    el('h3', [text('.getQuery(settings)')], { id: 'get-query' }),
  ],
}

describe('splitAtMembers', () => {
  test("ends after an API page's member index", () => {
    const { lead, rest, ids } = splitAtMembers(indexed)
    assert.deepEqual(tags(lead), ['p', 'h2', 'p', 'p', 'p', 'ul', 'p', 'div', 'ul'])
    assert.deepEqual(tags(rest), ['p', 'h3'])
    assert.deepEqual(ids, ['the-component'])
  })

  test('keeps the whole document between the two parts', () => {
    const { lead, rest } = splitAtMembers(indexed)
    assert.deepEqual([...lead.children, ...rest.children], indexed.children)
  })

  test('takes the lead on a page with no member index', () => {
    assert.deepEqual(splitAtMembers(apiPage), splitLead(apiPage))
  })

  test('stands up without a body', () => {
    assert.deepEqual(splitAtMembers(undefined).lead.children, [])
  })
})

describe('tocAfterLead', () => {
  const entry = { id: 'try-it', depth: 2, text: 'Try it' }

  test("goes after the lead's headings", () => {
    const toc = [{ id: 'the-component' }, { id: 'get-query' }]
    assert.deepEqual(
      tocAfterLead(toc, ['the-component'], entry).map(({ id }) => id),
      ['the-component', 'try-it', 'get-query']
    )
  })

  test('goes first when the lead has no heading', () => {
    assert.deepEqual(
      tocAfterLead([{ id: 'features' }], [], entry).map(({ id }) => id),
      ['try-it', 'features']
    )
  })
})
