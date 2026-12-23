/**
 * Cross-origin isolation for the front page, where the Umami demo runs in a
 * StackBlitz frame.
 *
 * StackBlitz runs an embedded WebContainer project only inside a page that is
 * cross-origin isolated itself, so the front page's document is sent with an
 * opener policy and an embedder policy, and no other page is.
 * `credentialless` rather than `require-corp` lets a cross-origin image or
 * script with no Cross-Origin-Resource-Policy header still load, without
 * cookies, where `require-corp` would block it.
 *
 * A reader who reaches the front page by client-side navigation stays in a
 * document without these headers. The panel reloads the page once for them:
 * see lib/try-demo.js.
 */

/** The headers that make a document cross-origin isolated. */
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
}

/** The paths whose documents are isolated: the front page alone. */
const ISOLATED_PATHS = ['/']

/**
 * The isolation headers a response for a path is sent with.
 *
 * @param {string} pathname - The request's path, without its query string.
 * @returns {object} The headers by name, empty for every path but the front page.
 */
const isolationHeaders = (pathname) => (ISOLATED_PATHS.includes(pathname) ? ISOLATION_HEADERS : {})

/**
 * Sets the isolation headers on a response, for Nuxt's own server: the
 * development server, and the live render behind the page cache.
 *
 * @param {object} req - The request.
 * @param {object} res - The response.
 * @param {Function} next - The next middleware.
 */
const isolationMiddleware = (req, res, next) => {
  const pathname = String(req.originalUrl || req.url || '').split(/[?#]/)[0]
  for (const [name, value] of Object.entries(isolationHeaders(pathname))) res.setHeader(name, value)
  next()
}

/**
 * The server middleware Nuxt's configuration mounts: the isolation, except
 * under Storybook.
 *
 * `nuxt storybook` hands over to the `nuxt-storybook` binary, which loads the
 * configuration and mounts its server middleware on Storybook's own server.
 * There `/` is Storybook's manager. Its preview frame is sent without these
 * headers, and a browser refuses to load such a frame into an isolated page.
 *
 * @param {string[]} [argv] - The process's arguments.
 * @returns {Function[]} The middleware.
 */
const serverMiddleware = (argv = process.argv) =>
  /(^|[\\/])nuxt-storybook(\.js)?$/.test(String(argv[1] || '')) ? [] : [isolationMiddleware]

module.exports = { ISOLATION_HEADERS, ISOLATED_PATHS, isolationHeaders, isolationMiddleware, serverMiddleware }
