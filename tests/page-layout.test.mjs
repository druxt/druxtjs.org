// An editor chooses a Canvas page's layout in Drupal: a landing page takes
// the full width with the sidebar collapsed to its icons, and a
// documentation page has the sidebar open, a column of text and a table of
// contents. The layout is read before the page renders, so the server sends
// the right grid.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { PAGE_LAYOUTS, layoutOf, canvasPageOf, readPageLayout, pageGrid } = await import(
  '../nuxt/utils/page-layout.js'
)
const { SIDEBAR_KEY, applySidebar } = await import('../nuxt/utils/sidebar.js')

const read = (file) => readFileSync(new URL(`../nuxt/${file}`, import.meta.url), 'utf8')

const CANVAS = 'canvas_page--canvas_page'
const ID = '11111111-2222-3333-4444-555555555555'

// What DruxtRouter resolves a Canvas page's path to.
const canvasRoute = (extra = {}) => ({
  component: 'druxt-entity',
  props: { langcode: 'en', type: CANVAS, uuid: ID },
  ...extra,
})

const page = (layout) => ({ data: { type: CANVAS, id: ID, attributes: { title: 'Page', layout } } })

// A store that records what the middleware asks it for.
const storeWith = ({ resolved, resource, layout = null, fail } = {}) => {
  const store = {
    state: { pageLayout: layout },
    dispatched: [],
    committed: [],
    dispatch: async (action, payload) => {
      store.dispatched.push([action, payload])
      if (fail === action) throw new Error('the request failed')
      return action === 'druxtRouter/getRoute' ? resolved : resource
    },
    commit: (mutation, payload) => {
      store.committed.push([mutation, payload])
      if (mutation === 'setPageLayout') store.state.pageLayout = payload
    },
  }
  return store
}

const at = (path, name = 'druxt-router') => ({ name, path, fullPath: path, meta: [{}] })

describe('layoutOf', () => {
  test('there are two layouts', () => {
    assert.deepEqual(PAGE_LAYOUTS, ['landing', 'documentation'])
  })

  test("is the layout the page's resource names", () => {
    assert.equal(layoutOf(page('landing')), 'landing')
    assert.equal(layoutOf(page('documentation')), 'documentation')
  })

  test('is nothing for a page with no layout, as a page from before the option has', () => {
    assert.equal(layoutOf(page(null)), null)
    assert.equal(layoutOf(page(undefined)), null)
    assert.equal(layoutOf({ data: { attributes: {} } }), null)
  })

  test('is nothing for a value that is neither layout, and for a read that failed', () => {
    assert.equal(layoutOf(page('sideways')), null)
    assert.equal(layoutOf({ error: { statusCode: 403 } }), null)
    assert.equal(layoutOf(undefined), null)
  })
})

describe('canvasPageOf', () => {
  test('is the resource DruxtEntity reads for the route: its type, id and language', () => {
    assert.deepEqual(canvasPageOf(canvasRoute(), at('/examples')), {
      type: CANVAS,
      id: ID,
      prefix: 'en',
    })
  })

  test('takes the language from the matched route when the resolved route names none, as DruxtEntity does', () => {
    const resolved = canvasRoute({ props: { type: CANVAS, uuid: ID } })
    assert.equal(
      canvasPageOf(resolved, { ...at('/fr/examples'), meta: [{ langcode: 'fr' }] }).prefix,
      'fr'
    )
    assert.equal(
      canvasPageOf(resolved, { ...at('/fr/examples'), meta: { langcode: 'fr' } }).prefix,
      'fr'
    )
    assert.equal(canvasPageOf(resolved, at('/examples')).prefix, undefined)
  })

  test('is nothing for a documentation page, a view, an error and no route', () => {
    assert.equal(
      canvasPageOf(canvasRoute({ props: { type: 'node--doc_page', uuid: ID } }), at('/a')),
      null
    )
    assert.equal(
      canvasPageOf({ component: 'druxt-view', props: { type: 'view--view', uuid: ID } }, at('/a')),
      null
    )
    assert.equal(canvasPageOf({ error: { statusCode: 404 } }, at('/a')), null)
    assert.equal(canvasPageOf(canvasRoute({ props: { type: CANVAS } }), at('/a')), null)
    assert.equal(canvasPageOf(undefined, at('/a')), null)
  })
})

describe('readPageLayout', () => {
  test("keeps a Canvas page's layout in the store before the page renders", async () => {
    const store = storeWith({ resolved: canvasRoute(), resource: page('landing') })
    await readPageLayout({ route: at('/examples'), store })
    assert.deepEqual(store.dispatched, [
      // The path DruxtRouter's own middleware resolves next, from the store.
      ['druxtRouter/getRoute', '/examples'],
      // The resource DruxtEntity reads next, from the store.
      ['druxt/getResource', { type: CANVAS, id: ID, prefix: 'en' }],
    ])
    assert.equal(store.state.pageLayout, 'landing')
  })

  test('resolves the path with its query, as DruxtRouter does', async () => {
    const store = storeWith({ resolved: canvasRoute(), resource: page('documentation') })
    await readPageLayout({ route: { ...at('/examples'), fullPath: '/examples?revision=4' }, store })
    assert.deepEqual(store.dispatched[0], ['druxtRouter/getRoute', '/examples?revision=4'])
    assert.equal(store.state.pageLayout, 'documentation')
  })

  test('a page with no layout clears the one before it', async () => {
    const store = storeWith({ resolved: canvasRoute(), resource: page(null), layout: 'landing' })
    await readPageLayout({ route: at('/mcp'), store })
    assert.equal(store.state.pageLayout, null)
  })

  test('a route DruxtRouter does not answer asks for nothing, and clears the layout', async () => {
    for (const name of ['api-packages-all', 'login', 'druxt-router-not', null]) {
      const store = storeWith({ layout: 'landing' })
      await readPageLayout({ route: at('/api/packages/druxt', name), store })
      assert.deepEqual(store.dispatched, [], String(name))
      assert.equal(store.state.pageLayout, null, String(name))
    }
  })

  test("a language's own route is DruxtRouter's too", async () => {
    const store = storeWith({ resolved: canvasRoute(), resource: page('landing') })
    await readPageLayout({ route: at('/fr/examples', 'druxt-router__fr'), store })
    assert.equal(store.state.pageLayout, 'landing')
  })

  test('a documentation page reads no resource, and clears the layout', async () => {
    const resolved = canvasRoute({ props: { langcode: 'en', type: 'node--doc_page', uuid: ID } })
    const store = storeWith({ resolved, layout: 'landing' })
    await readPageLayout({ route: at('/how-to/proxy'), store })
    assert.deepEqual(store.dispatched, [['druxtRouter/getRoute', '/how-to/proxy']])
    assert.equal(store.state.pageLayout, null)
  })

  test('a path that redirects reads no resource: the path it redirects to is read next', async () => {
    const store = storeWith({
      resolved: canvasRoute({ isHomePath: true }),
      resource: page('landing'),
      layout: 'landing',
    })
    const asked = []
    const redirectOf = (path, resolved) => {
      asked.push([path, resolved.isHomePath])
      return '/'
    }
    await readPageLayout({ route: at('/home'), store, redirectOf })
    assert.deepEqual(asked, [['/home', true]])
    assert.deepEqual(store.dispatched, [['druxtRouter/getRoute', '/home']])
    assert.equal(store.state.pageLayout, null)
  })

  test('a path that does not redirect is read', async () => {
    const store = storeWith({ resolved: canvasRoute(), resource: page('landing') })
    await readPageLayout({ route: at('/examples'), store, redirectOf: () => false })
    assert.equal(store.state.pageLayout, 'landing')
  })

  test('a path Drupal answers with an error clears the layout', async () => {
    const store = storeWith({ resolved: { error: { statusCode: 404 } }, layout: 'landing' })
    await readPageLayout({ route: at('/gone'), store })
    assert.equal(store.state.pageLayout, null)
  })

  test("a read that fails leaves the page to answer for it, with today's layout", async () => {
    for (const fail of ['druxtRouter/getRoute', 'druxt/getResource']) {
      const store = storeWith({
        resolved: canvasRoute(),
        resource: page('landing'),
        layout: 'landing',
        fail,
      })
      await assert.doesNotReject(readPageLayout({ route: at('/examples'), store }), fail)
      assert.equal(store.state.pageLayout, null, fail)
    }
    const refused = storeWith({
      resolved: canvasRoute(),
      resource: { error: { statusCode: 403 } },
      layout: 'landing',
    })
    await readPageLayout({ route: at('/examples'), store: refused })
    assert.equal(refused.state.pageLayout, null)
  })

  test('commits nothing when the layout has not changed', async () => {
    const store = storeWith({
      resolved: canvasRoute(),
      resource: page('landing'),
      layout: 'landing',
    })
    await readPageLayout({ route: at('/examples'), store })
    assert.deepEqual(store.committed, [])
    const none = storeWith()
    await readPageLayout({ route: at('/login', 'login'), store: none })
    assert.deepEqual(none.committed, [])
  })
})

describe('pageGrid', () => {
  test('a landing page is wide, and starts with the sidebar collapsed', () => {
    assert.deepEqual(pageGrid('landing', '/examples'), { wide: true, sidebar: 'collapsed' })
  })

  test('a documentation page has the text column and the table of contents, with the sidebar open', () => {
    assert.deepEqual(pageGrid('documentation', '/examples'), { wide: false, sidebar: null })
    // The choice wins over the list below.
    assert.deepEqual(pageGrid('documentation', '/playground'), { wide: false, sidebar: null })
  })

  test('a page with no layout is as it was: wide at the playground, and nowhere else', () => {
    assert.deepEqual(pageGrid(null, '/playground'), { wide: true, sidebar: null })
    assert.deepEqual(pageGrid(null, '/playground/'), { wide: true, sidebar: null })
    assert.deepEqual(pageGrid(null, '/mcp'), { wide: false, sidebar: null })
    assert.deepEqual(pageGrid(undefined, '/how-to/proxy'), { wide: false, sidebar: null })
    assert.deepEqual(pageGrid('sideways', '/mcp'), { wide: false, sidebar: null })
  })
})

describe('the site reads the layout before any page renders', () => {
  test('in a router middleware, after the one that names the revision an editor reads', () => {
    assert.match(
      read('nuxt.config.js'),
      /router: \{ middleware: \['editor-view', 'page-layout'\] \}/
    )
    const middleware = read('middleware/page-layout.js')
    assert.match(middleware, /import \{ readPageLayout \} from '~\/utils\/page-layout'/)
    assert.match(middleware, /readPageLayout\(\{/)
    assert.match(middleware, /\$druxtRouter\(\)\.getRedirect\(/)
  })

  test('the store starts with no layout, and has a mutation for it', () => {
    assert.match(read('store/state.js'), /^ {2}pageLayout: null,$/m)
    const state = { pageLayout: null }
    const set = /setPageLayout\(state, layout\) \{\n([\s\S]*?)\n {2}\},/.exec(
      read('store/mutations.js')
    )?.[1]
    assert.ok(set, 'the store has setPageLayout')
    new Function('state', 'layout', set)(state, 'landing')
    assert.equal(state.pageLayout, 'landing')
    new Function('state', 'layout', set)(state, undefined)
    assert.equal(state.pageLayout, null)
  })
})

describe('the layout', () => {
  const layout = read('layouts/default.vue')

  test("draws the grid the page's layout asks for", () => {
    assert.match(layout, /import \{ pageGrid \} from '~\/utils\/page-layout'/)
    assert.match(
      layout,
      /grid: \(\{ \$route, \$store \}\) => pageGrid\(\$store\.state\.pageLayout, \$route\.path\)/
    )
    assert.match(layout, /wide: \(\{ grid \}\) => grid\.wide/)
    // The hard-coded list moved to pageGrid, as the fallback.
    assert.doesNotMatch(layout, /'\/playground'/)
  })

  test('asks for the collapsed sidebar on the root element, in the server HTML', () => {
    assert.match(
      layout,
      /sidebarDefault: \(\{ bare, isDocs, grid \}\) => \(!bare && isDocs && grid\.sidebar\) \|\| null/
    )
    const head = /\n {2}head\(\) \{\n([\s\S]*?)\n {2}\},/.exec(layout)?.[1] ?? ''
    assert.match(
      head,
      /htmlAttrs: this\.sidebarDefault \? \{ 'data-sidebar-default': this\.sidebarDefault \} : \{\}/
    )
  })

  test('applies the default again when a navigation changes it', () => {
    assert.match(layout, /import \{ applySidebar \} from '~\/utils\/sidebar'/)
    assert.match(layout, /sidebarDefault\(value\) \{\s*applySidebar\(value, window\)/)
  })

  test('the front page is full-bleed whatever its layout', () => {
    // isDocs is the route's alone, and the docs grid is drawn only under it.
    assert.match(layout, /isDocs: \(\{ \$route \}\) =>/)
    assert.match(layout, /<div v-if="isDocs" class="docs-grid /)
  })
})

// A document element and a localStorage, as far as the sidebar uses them.
const browser = ({ stored, mode, blocked = false } = {}) => {
  const attributes = mode ? { 'data-sidebar': mode } : {}
  const items = stored ? { [SIDEBAR_KEY]: stored } : {}
  return {
    attributes,
    items,
    document: {
      documentElement: {
        getAttribute: (name) => (name in attributes ? attributes[name] : null),
        setAttribute: (name, value) => {
          attributes[name] = value
        },
      },
    },
    get localStorage() {
      if (blocked) throw new Error('storage is blocked')
      return { getItem: (key) => (key in items ? items[key] : null) }
    },
  }
}

describe('applySidebar', () => {
  test("a reader with no stored choice gets the page's default", () => {
    const win = browser({ mode: 'expanded' })
    applySidebar('collapsed', win)
    assert.equal(win.attributes['data-sidebar'], 'collapsed')
    applySidebar(null, win)
    assert.equal(win.attributes['data-sidebar'], 'expanded')
  })

  test('a reader with a stored choice keeps it', () => {
    const open = browser({ stored: 'expanded', mode: 'expanded' })
    applySidebar('collapsed', open)
    assert.equal(open.attributes['data-sidebar'], 'expanded')

    const strip = browser({ stored: 'collapsed', mode: 'collapsed' })
    applySidebar(null, strip)
    assert.equal(strip.attributes['data-sidebar'], 'collapsed')
  })

  test("stores nothing: the default is the page's, not the reader's choice", () => {
    const win = browser()
    applySidebar('collapsed', win)
    assert.deepEqual(win.items, {})
  })

  test('with storage blocked, the mode the page has stands in for the stored choice', () => {
    const chosen = browser({ blocked: true, mode: 'expanded' })
    applySidebar('collapsed', chosen)
    assert.equal(chosen.attributes['data-sidebar'], 'expanded')

    const first = browser({ blocked: true })
    applySidebar('collapsed', first)
    assert.equal(first.attributes['data-sidebar'], 'collapsed')
  })
})
