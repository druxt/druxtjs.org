import { applyVersion, publishedFallback } from '~/lib/working-copy'

/**
 * A signed-in editor reads the page at the revision the toolbar selects, so a
 * draft or an older revision shows at the page's own URL. Druxt has no
 * setting for the revision an entity is read at, so this adds it where every
 * page request passes: the one Druxt client and its URL builder, on the
 * server and in the browser alike. Anonymous requests are left as they are.
 *
 * A revision Drupal refuses is answered with the published page instead, and
 * the toolbar is put back to the version being shown.
 *
 * @param {object} context - The Nuxt context.
 * @param {object} context.app - The root Vue app options, carrying $druxt and $auth.
 * @param {object} context.store - The Vuex store.
 */
/** The revision a request URL asks for, or null. */
const versionOf = (url) => new URL(url, 'http://localhost').searchParams.get('resourceVersion')

export default ({ app, store }) => {
  const build = app.$druxt.buildQueryUrl.bind(app.$druxt)
  app.$druxt.buildQueryUrl = (url, query) => {
    const built = build(url, query)
    if (!(app.$auth && app.$auth.loggedIn)) return built
    return applyVersion(built, store.state.editor.version)
  }

  app.$druxt.axios.interceptors.response.use(undefined, (error) => {
    const { config, response } = error || {}
    const published = config && response && publishedFallback(config.url, response.status)
    if (!published) return Promise.reject(error)
    // The toolbar follows only a refusal of the version it still selects: an
    // older request may be refused after the editor chose another.
    if (versionOf(config.url) === versionOf(applyVersion(published, store.state.editor.version))) {
      store.commit('setEditorVersion', 'published')
    }
    return app.$druxt.axios.request({ ...config, url: published })
  })
}
