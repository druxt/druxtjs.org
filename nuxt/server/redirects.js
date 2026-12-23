/**
 * Where an old URL goes: the site's paths before the restructure into
 * tutorials, how-to guides and concepts, the reference pages under their
 * `.html` names, and the package subdomains. Ported from the redirect map
 * the druxt.js build served, so nothing linked from outside is lost. A page
 * that has moved since is here too.
 */

const HOME = 'https://druxtjs.org'

/** The package documentation sites, now sections of this one. */
const SUBDOMAINS = ['blocks', 'breadcrumb', 'entity', 'menu', 'router', 'schema', 'site', 'views'].map((name) => `${name}.druxtjs.org`)

/** An old path, without its trailing slash, and the page it became. */
const PATHS = {
  // The Drupal path of the front page's Canvas page, which pages/index.vue
  // renders at the site's root.
  '/home': '/',
  '/guide': '/tutorials',
  '/guide/getting-started': '/tutorials/getting-started',
  '/guide/getting-started.html': '/tutorials/getting-started',
  '/guide/client': '/how-to/use-the-druxt-client',
  '/guide/multilingual': '/how-to/multilingual',
  '/guide/proxy': '/how-to/proxy',
  '/guide/storybook': '/how-to/storybook',
  '/guide/devtools': '/how-to/devtools',
  '/guide/theming': '/how-to/theming',
  '/guide/deprecations': '/modules/druxt/deprecations',
  '/guide/deprecations.html': '/modules/druxt/deprecations',
  '/guide/CONTRIBUTING': '/how-to/contributing',
  '/guides/custom-module': '/tutorials/first-custom-module',
  '/guides/node-client': '/how-to/use-the-druxt-client',
  '/modules/site/getting-started': '/tutorials/getting-started',
  // The example apps page, which the examples list took the place of. The
  // request is sent on before anything is served, so it goes to the list
  // whether or not Drupal still has a page at the old path.
  '/how-to/example-apps': '/examples',
  '/api/components': '/components',
  '/api/menu.html': '/api/packages/menu',
  '/api/router.html': '/api/packages/router',
  '/api/components/DruxtBlock.html': '/api/packages/blocks/components/DruxtBlock',
  '/api/components/DruxtBlockRegion.html': '/api/packages/blocks/components/DruxtBlockRegion',
  '/api/components/DruxtBreadcrumb.html': '/api/packages/breadcrumb/components/DruxtBreadcrumb',
  '/api/components/DruxtEntity.html': '/api/packages/entity/components/DruxtEntity',
  '/api/components/DruxtEntityForm.html': '/api/packages/entity/components/DruxtEntityForm',
  '/api/components/DruxtField.html': '/api/packages/entity/components/DruxtField',
  '/api/components/DruxtMenu.html': '/api/packages/menu/components/DruxtMenu',
  '/api/components/DruxtMenuItem.html': '/api/packages/menu/components/DruxtMenuItem',
  '/api/components/DruxtRouter.html': '/api/packages/router/components/DruxtRouter',
  '/api/components/DruxtSite.html': '/api/packages/site/components/DruxtSite',
  '/api/components/DruxtView.html': '/api/packages/views/components/DruxtView',
  '/api/components/DruxtViewsFilter.html': '/api/packages/views/components/DruxtViewsFilter',
  '/api/components/DruxtViewsFilters.html': '/api/packages/views/components/DruxtViewsFilters',
  '/api/components/DruxtViewsPager.html': '/api/packages/views/components/DruxtViewsPager',
  '/api/components/DruxtViewsSorts.html': '/api/packages/views/components/DruxtViewsSorts',
  '/api/mixins/block.html': '/api/packages/blocks/mixins/block',
  '/api/mixins/breadcrumb.html': '/api/packages/breadcrumb/mixins/breadcrumb',
  '/api/mixins/field.html': '/api/packages/entity/mixins/field',
  '/api/mixins/menu.html': '/api/packages/menu/mixins/menu',
  '/api/mixins/router.html': '/api/packages/router/mixins/router',
  '/api/mixins/schema.html': '/api/packages/schema/mixins/schema',
  '/api/mixins/site.html': '/api/packages/site/mixins/site',
  '/api/mixins/filter.html': '/api/packages/views/mixins/filter',
  '/api/mixins/filters.html': '/api/packages/views/mixins/filters',
  '/api/mixins/pager.html': '/api/packages/views/mixins/pager',
  '/api/mixins/sorts.html': '/api/packages/views/mixins/sorts',
  '/api/mixins/view.html': '/api/packages/views/mixins/view',
  '/api/stores/menu.html': '/api/packages/menu/stores/menu',
  '/api/stores/router.html': '/api/packages/router/stores/router',
  '/api/stores/schema.html': '/api/packages/schema/stores/schema',
  '/api/stores/views.html': '/api/packages/views/stores/views',
}

/** Paths that named a different page on each package site. */
const HOST_PATHS = {
  'entity.druxtjs.org': { '/api/mixins/entity.html': '/api/packages/entity/mixins/entity' },
  'router.druxtjs.org': { '/api/mixins/entity.html': '/api/packages/router/mixins/entity' },
  'menu.druxtjs.org': { '/api/nuxtModule.html': '/api/packages/menu/nuxtModule' },
  'schema.druxtjs.org': { '/api/nuxtModule.html': '/api/packages/schema/nuxtModule' },
  'site.druxtjs.org': { '/api/nuxtModule.html': '/api/packages/site/nuxtModule' },
  'views.druxtjs.org': { '/api/nuxtModule.html': '/api/packages/views/nuxt' },
}

/**
 * The troubleshooting search's old query key and its new one. The search is
 * the docs_issues view's exposed filter, which DruxtView keeps in the URL as
 * `filter[q]`. A link shared while the key was `q` is sent on to it.
 */
const SEARCH_PATH = '/how-to/troubleshooting'
const OLD_SEARCH_KEY = 'q'
const SEARCH_KEY = 'filter[q]'

/**
 * The query string with an old search key renamed, or null when it has none.
 *
 * @param {string} path - The request path, without a trailing slash.
 * @param {string} search - The query string, with its `?`.
 * @returns {string|null} The new query string.
 */
const renamedSearch = (path, search) => {
  if (path !== SEARCH_PATH && !path.startsWith(`${SEARCH_PATH}/`)) return null
  const params = new URLSearchParams(search)
  if (!params.has(OLD_SEARCH_KEY) || params.has(SEARCH_KEY)) return null
  const value = params.get(OLD_SEARCH_KEY)
  params.delete(OLD_SEARCH_KEY)
  if (value.trim()) params.set(SEARCH_KEY, value)
  const query = params.toString().replace(/%5B/gi, '[').replace(/%5D/gi, ']')
  return query ? `?${query}` : ''
}

/**
 * The URL a request should be sent to instead, or null when it is served here.
 *
 * @param {string} host - The request's Host header.
 * @param {string} pathname - The request path.
 * @param {string} [search] - The query string, kept on the redirect.
 * @returns {string|null} An absolute URL from a package subdomain, a path on this host, or null.
 */
const redirectFor = (host, pathname, search = '') => {
  const bare = String(host || '').split(':')[0].toLowerCase()
  const site = bare.replace(/^www\./, '')
  const path = pathname.replace(/\/+$/, '') || '/'
  const to = (HOST_PATHS[site] || {})[path] || PATHS[path]
  // Both hosts serve the same pages, and canonical links name the apex
  // alone: the www host sends everything there, old paths already mapped.
  if (bare.startsWith('www.') && site === 'druxtjs.org') {
    return HOME + (to || pathname) + search
  }
  if (to) return (SUBDOMAINS.includes(site) ? HOME : '') + to + search
  if (SUBDOMAINS.includes(site)) return HOME + pathname + search
  const renamed = renamedSearch(path, search)
  if (renamed !== null) return path + renamed
  return null
}

module.exports = { PATHS, HOST_PATHS, SUBDOMAINS, redirectFor }
