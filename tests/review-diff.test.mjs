// Unit tests for the review panel's diff switch: whether the pages opened from
// the panel show their changes against live, kept in the editor's browser.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { DIFF_KEY, linkTo, queryWith, readDiff, writeDiff } = require('../nuxt/lib/review-diff.js')

/** A Storage stand-in: the methods the browser's localStorage has. */
const memory = (seed = {}) => {
  const items = { ...seed }
  return {
    items,
    getItem: (key) => (key in items ? items[key] : null),
    setItem: (key, value) => {
      items[key] = String(value)
    },
    removeItem: (key) => {
      delete items[key]
    },
  }
}

/** A Storage that refuses everything, as a browser with storage blocked does. */
const refusing = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
  removeItem: () => {
    throw new Error('blocked')
  },
}

describe('readDiff and writeDiff', () => {
  test('the switch starts off', () => {
    assert.equal(readDiff(memory()), false)
  })

  test('a switch turned on reads back on, and off again', () => {
    const storage = memory()
    writeDiff(storage, true)
    assert.equal(storage.items[DIFF_KEY], '1')
    assert.equal(readDiff(storage), true)
    writeDiff(storage, false)
    assert.equal(DIFF_KEY in storage.items, false)
    assert.equal(readDiff(storage), false)
  })

  test('blocked or missing storage reads off and writes nothing, without throwing', () => {
    assert.equal(readDiff(refusing), false)
    assert.equal(readDiff(undefined), false)
    assert.doesNotThrow(() => writeDiff(refusing, true))
    assert.doesNotThrow(() => writeDiff(undefined, true))
  })
})

describe('linkTo', () => {
  test('a row opens its page with the diff when the switch is on', () => {
    assert.deepEqual(linkTo('/how-to/upgrade', true), {
      path: '/how-to/upgrade',
      query: { diff: '1' },
    })
  })

  test('and as it reads when published when the switch is off', () => {
    assert.deepEqual(linkTo('/how-to/upgrade', false), { path: '/how-to/upgrade', query: {} })
  })
})

describe('queryWith', () => {
  test('turning the switch on adds the diff and keeps the rest of the query', () => {
    assert.deepEqual(queryWith({ revision: 'published' }, true), {
      revision: 'published',
      diff: '1',
    })
  })

  test('turning it off takes the diff away and keeps the rest', () => {
    assert.deepEqual(queryWith({ diff: '1', area: 'views' }, false), { area: 'views' })
  })

  test('a query that already agrees with the switch is left alone', () => {
    assert.equal(queryWith({ diff: '1' }, true), null)
    assert.equal(queryWith({}, false), null)
    assert.equal(queryWith(undefined, false), null)
  })

  test('the query it is given is not changed', () => {
    const query = { diff: '1' }
    queryWith(query, false)
    assert.deepEqual(query, { diff: '1' })
  })
})
