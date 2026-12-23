import { readPageLayout } from '~/utils/page-layout'

/**
 * A Canvas page's layout, in the store before the page renders: the site's
 * layout draws its grid from it, on the server as in the browser.
 *
 * Runs after `editor-view`, so a signed-in editor's page is read at the
 * revision its URL names, and before DruxtRouter's own middleware, which
 * finds the route this one resolved in the store.
 *
 * @param {object} context - The Nuxt context.
 * @returns {Promise<void>}
 */
export default ({ app, route, store }) =>
  readPageLayout({
    route,
    store,
    redirectOf: (path, resolved) => app.$druxtRouter().getRedirect(path, resolved),
  })
