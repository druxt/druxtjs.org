/**
 * Canvas Headless: Canvas's editor embeds this site and shows a draft as the
 * site renders it, and the components in components/canvas are the ones an
 * editor places.
 *
 * Canvas provides this for Nuxt 4. This is the same adapter for Nuxt 2, around
 * the framework-free core of its SDK. It is off unless CANVAS_SITE_URL names
 * the Drupal site, and it runs on Node 24, which the hosted frontend runs.
 */
const path = require('path')
const createServer = require('./server')
const { underStorybook } = require('../../server/under-storybook')

/**
 * Whether the adapter is on: where CANVAS_SITE_URL names Drupal, and not
 * under Storybook. Storybook loads this configuration on a host of its own,
 * and Canvas's editor previews through the site, so the handlers for its
 * components and its draft sessions are the site's alone.
 *
 * @param {object} [env] - The environment.
 * @param {string[]} [argv] - The process's arguments.
 * @returns {boolean} True when the module sets the adapter up.
 */
const enabled = (env = process.env, argv = process.argv) => Boolean(env.CANVAS_SITE_URL) && !underStorybook(argv)

module.exports = function canvasHeadless() {
  if (!enabled()) return
  this.addServerMiddleware(createServer({ rootDir: this.options.rootDir }))
  this.addPlugin({ src: path.join(__dirname, 'plugin.js'), fileName: 'canvas-headless.js' })
  this.addLayout({ src: path.join(__dirname, 'layout.vue') }, 'canvas-headless')
  // For a page that renders one way with this on and another without.
  this.options.publicRuntimeConfig = { ...this.options.publicRuntimeConfig, canvasHeadless: true }
  // A Canvas page at its own path, which is where the editor opens one.
  this.extendRoutes((routes) => {
    routes.unshift({ name: 'canvas-headless-page', path: '/page/:id', component: path.join(__dirname, 'page.vue') })
  })
}

module.exports.enabled = enabled
