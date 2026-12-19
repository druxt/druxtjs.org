// Unit tests for the ticks an editor puts against the pages of a workspace
// they have reviewed, kept in their own browser.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  progressOf,
  readTicks,
  stateOf,
  storageKey,
  tick,
  untick,
  writeTicks,
} = require('../nuxt/lib/review-ticks.js')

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

const caching = { id: 'cache', vid: 40 }
const routing = { id: 'route', vid: 12 }

describe('a tick', () => {
  test('records the revision it was given against, and untick takes it away', () => {
    const ticked = tick({}, caching)
    assert.deepEqual(ticked, { cache: 40 })
    assert.deepEqual(untick(ticked, caching), {})
  })

  test('leaves the ticks it was given as they were', () => {
    const before = { route: 12 }
    tick(before, caching)
    untick(before, routing)
    assert.deepEqual(before, { route: 12 })
  })
})

describe("a page's state", () => {
  test('is unreviewed with no tick, and reviewed when the tick is for the revision it shows', () => {
    assert.equal(stateOf({}, caching), 'unreviewed')
    assert.equal(stateOf({ cache: 40 }, caching), 'reviewed')
  })

  test('is changed when it was edited again after the tick', () => {
    assert.equal(stateOf({ cache: 40 }, { ...caching, vid: 41 }), 'changed')
  })

  test('counts as reviewed when the page carries no revision to compare', () => {
    assert.equal(stateOf({ cache: 40 }, { id: 'cache' }), 'reviewed')
  })
})

describe('the progress', () => {
  test('counts only the pages still at the revision that was ticked', () => {
    const ticks = { cache: 40, route: 11, gone: 3 }
    assert.deepEqual(progressOf(ticks, [caching, routing, { id: 'new', vid: 2 }]), {
      reviewed: 1,
      total: 3,
    })
  })
})

describe('the stored ticks', () => {
  test('are kept per workspace', () => {
    const storage = memory()
    writeTicks(storage, 'release', { cache: 40 })
    assert.deepEqual(readTicks(storage, 'release'), { cache: 40 })
    assert.deepEqual(readTicks(storage, 'other'), {})
    assert.ok(storageKey('release') in storage.items)
    assert.notEqual(storageKey('release'), storageKey('other'))
  })

  test('read as none when what is stored is not ticks', () => {
    for (const stored of ['not json', '[1,2]', '"text"', 'null', '{"cache":"40"}']) {
      const storage = memory({ [storageKey('release')]: stored })
      const ticks = readTicks(storage, 'release')
      assert.equal(typeof ticks, 'object', stored)
      assert.ok(!Array.isArray(ticks), stored)
      assert.deepEqual(
        Object.values(ticks).filter((vid) => typeof vid !== 'number'),
        [],
        stored
      )
    }
  })

  test('read as none and write nothing when the browser refuses storage', () => {
    const refusing = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    assert.deepEqual(readTicks(refusing, 'release'), {})
    assert.doesNotThrow(() => writeTicks(refusing, 'release', { cache: 40 }))
    assert.deepEqual(readTicks(undefined, 'release'), {})
    assert.doesNotThrow(() => writeTicks(undefined, 'release', { cache: 40 }))
  })
})
