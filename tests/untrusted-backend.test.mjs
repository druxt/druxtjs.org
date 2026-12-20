// A backend a reader names is not this site's to trust: what it answers is
// cleaned before the card renders it, and a link alone never loads one.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { cleanUntrusted, SANITIZE } = await import('../nuxt/utils/untrusted.js')

// Stands in for DOMPurify: marks what it was given, so a test can see which
// strings went through it.
const sanitize = (html) => `clean(${html})`

describe('cleanUntrusted', () => {
  test('sends every string with markup through the sanitiser', () => {
    const answer = {
      data: {
        attributes: {
          title: 'Plain',
          body: { value: '<p>Hi</p>', processed: '<p onclick="x()">Hi</p>' },
          tags: ['<b>a</b>', 'b'],
        },
      },
    }
    assert.deepEqual(cleanUntrusted(answer, sanitize), {
      data: {
        attributes: {
          title: 'Plain',
          body: { value: 'clean(<p>Hi</p>)', processed: 'clean(<p onclick="x()">Hi</p>)' },
          tags: ['clean(<b>a</b>)', 'b'],
        },
      },
    })
  })

  test('drops a string that is a script URL, however it is spelt', () => {
    for (const uri of [
      'javascript:alert(1)',
      ' JavaScript:x',
      'java\tscript:x',
      '\u0001javascript:x',
      'vbscript:x',
      'data:text/html,<b>',
    ]) {
      assert.equal(cleanUntrusted({ uri }, sanitize).uri, '', uri)
    }
  })

  test('keeps other URLs and values as they are', () => {
    const answer = {
      uri: 'https://example.com/a',
      internal: 'internal:/node/1',
      image: 'data:image/png;base64,AAAA',
      n: 3,
      on: true,
      none: null,
    }
    assert.deepEqual(cleanUntrusted(answer, sanitize), answer)
  })

  test('removes the markup when there is no sanitiser to run', () => {
    assert.equal(cleanUntrusted('<img src=x onerror=alert(1)>Hi', null), 'Hi')
  })
})

describe('the sanitiser settings', () => {
  test('forbid what could restyle or overlay the page', () => {
    for (const tag of ['style', 'form', 'input', 'button', 'textarea', 'select']) {
      assert.ok(SANITIZE.FORBID_TAGS.includes(tag), tag)
    }
    assert.ok(SANITIZE.FORBID_ATTR.includes('style'))
  })
})

describe('the Try it card', () => {
  const card = readFileSync(
    new URL('../nuxt/components/global/DruxtExample.vue', import.meta.url),
    'utf8'
  )
  const mounted = card.slice(card.indexOf('async mounted()'), card.indexOf('beforeDestroy()'))

  test('fills in a backend a link names, and leaves loading it to the reader', () => {
    assert.match(mounted, /this\.customOpen = true/)
    assert.doesNotMatch(mounted, /useCustom\(/)
  })

  test("cleans a reader's backend's answers before Druxt reads them", () => {
    assert.match(card, /interceptors\.response\.use\([\s\S]{0,120}cleanUntrusted/)
  })
})
