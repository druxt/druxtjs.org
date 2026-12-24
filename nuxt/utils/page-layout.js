/**
 * A Canvas page's layout, which an editor chooses in Drupal.
 *
 * A landing page takes the full width, with the sidebar collapsed to its
 * icons. A documentation page has the sidebar open, a column of text and a
 * table of contents. A page with no layout, as every page from before the
 * option has, is drawn as it was.
 *
 * The layout is a field of the page's JSON:API resource. The site's layout
 * draws its grid before the page's own component has read that resource, so
 * middleware/page-layout.js reads it first, through the store, and the page
 * then finds it there.
 *
 * The store keeps a layout for each path that has one. The middleware runs
 * for a path before the route changes to it, and a read can answer after the
 * reader has gone elsewhere, so one layout for "the current page" would be
 * drawn on the wrong page. The site's layout reads the one for its own route.
 */

/** The values of a Canvas page's `layout` field. */
export const PAGE_LAYOUTS = ['landing', 'documentation']

/** The JSON:API resource type of a Canvas page. */
const CANVAS_PAGE = 'canvas_page--canvas_page'

/** The paths drawn wide before a page had a layout, for a page with none. */
const WIDE = ['/playground']

/**
 * The layout a Canvas page's resource names.
 *
 * @param {object} [resource] - The resource, as the store's `druxt/getResource` answers.
 * @returns {?string} `landing`, `documentation`, or null for a page with neither.
 */
export const layoutOf = (resource) => {
  const { layout } = ((resource || {}).data || {}).attributes || {}
  return PAGE_LAYOUTS.includes(layout) ? layout : null
}

/**
 * The key a path's layout is kept under: the path without a trailing slash.
 *
 * @param {string} path - A route's path.
 * @returns {string} The key.
 */
const keyOf = (path) => String(path).replace(/(.)\/$/, '$1')

/**
 * The layout the store keeps for a path.
 *
 * @param {object} [layouts] - The store's `pageLayouts`.
 * @param {string} path - A route's path.
 * @returns {?string} `landing`, `documentation`, or null for a path with neither.
 */
export const layoutAt = (layouts, path) => (layouts || {})[keyOf(path)] || null

/**
 * The Canvas page a path resolves to, as the query DruxtEntity reads it with.
 *
 * The same type, id and language prefix, so the two reads are one request.
 *
 * @param {object} [resolved] - The route DruxtRouter resolved the path to.
 * @param {object} route - The Vue route, for the language its path names.
 * @returns {?{ type: string, id: string, prefix: (string|undefined) }} The query, or null for anything else.
 */
export const canvasPageOf = (resolved, route) => {
  const { langcode, type, uuid } = (resolved || {}).props || {}
  if (type !== CANVAS_PAGE || !uuid) return null
  const meta = [].concat((route || {}).meta || [])
  return { type, id: uuid, prefix: langcode || (meta.find((o) => (o || {}).langcode) || {}).langcode }
}

/**
 * Reads the layout of the page a route names into the store, under the
 * route's path, before the page renders. A route that is not a Canvas page
 * has none, and the store keeps nothing for it.
 *
 * Both reads go through the store. DruxtRouter's own middleware resolves the
 * same path next, and DruxtEntity reads the same resource after it, and each
 * finds the answer in the store. A read that fails here is left for them to
 * answer for.
 *
 * @param {object} context - What the middleware has.
 * @param {object} context.route - The route being opened.
 * @param {object} context.store - The Vuex store.
 * @param {Function} [context.redirectOf] - The path DruxtRouter redirects a resolved route to, or false.
 * @returns {Promise<void>}
 */
export const readPageLayout = async ({ route, store, redirectOf }) => {
  const path = keyOf(route.path)
  const set = (layout) => {
    if (layoutAt(store.state.pageLayouts, path) !== layout) store.commit('setPageLayout', { path, layout })
  }
  // Only DruxtRouter's routes are Drupal's: `druxt-router`, and one per language.
  if (!/^druxt-router(__|$)/.test(route.name || '')) return set(null)
  try {
    const resolved = await store.dispatch('druxtRouter/getRoute', route.fullPath)
    const page = canvasPageOf(resolved, route)
    // A path that redirects is not drawn: the path it leads to is read next.
    if (!page || (redirectOf && redirectOf(route.fullPath, resolved))) return set(null)
    set(layoutOf(await store.dispatch('druxt/getResource', page)))
  } catch (error) {
    set(null)
  }
}

/**
 * The grid the site's layout draws a documentation route in.
 *
 * @param {?string} layout - The page's layout, when it has one.
 * @param {string} path - The route's path.
 * @returns {{ wide: boolean, sidebar: ?string }} Whether the content takes
 *   the full width, with no table of contents and no cap on its text, and the
 *   sidebar's default for a reader with no stored choice.
 */
export const pageGrid = (layout, path) => {
  if (layout === 'landing') return { wide: true, sidebar: 'collapsed' }
  if (layout === 'documentation') return { wide: false, sidebar: null }
  return { wide: WIDE.includes(String(path).replace(/\/$/, '')), sidebar: null }
}
