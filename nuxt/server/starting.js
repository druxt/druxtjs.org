/**
 * The page shown while the site starts, and the status it polls.
 *
 * The page draws three steps and asks `/__status` which one is running. Once
 * the app takes over the port, `/__status` is gone, and the page reloads into
 * the real site.
 */
const fs = require('fs')
const path = require('path')

const PAGE = fs.readFileSync(path.join(__dirname, 'starting.html'))

// The steps the page draws, in order. `failed` is not one of them.
const STEPS = ['waiting', 'building', 'starting']

/**
 * Serve the starting page, and the phase it polls for.
 *
 * @param {object} state - `{ phase, since }`, updated as the start proceeds.
 * @param {object} [options] - Options.
 * @param {object} [options.headers] - Headers every response carries, such as
 *   the site's describedby link, which the app sends once it has the port.
 * @param {object|null} [options.snapshot] - The previous build's pages, from
 *   `readSnapshot`, served in place of the starting page where it has them.
 * @param {Function|null} [options.services] - The docs services, from
 *   `createDocsServices`: `/mcp` and the indexes, which need no build.
 * @returns {Function} A request listener.
 */
const createStartingHandler = (state, { headers = {}, snapshot = null, services = null } = {}) => (req, res) => {
  const pathname = String(req.url || '/').split('?')[0]
  const reading = req.method === 'GET' || req.method === 'HEAD'

  // The docs services write a head of their own, so these go on first.
  if (services) {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    if (services(req, res, pathname)) return undefined
  }

  // The previous build's copy of a page, without its scripts, until this
  // build can render it. Not to be kept by anything: the next request after
  // the build is up should get the real page.
  if (snapshot && reading && pathname !== '/__status') {
    const asset = snapshot.asset(pathname)
    const page = asset ? null : snapshot.page(pathname)
    if (asset || page) {
      res.writeHead(200, {
        ...headers,
        'Content-Type': asset ? asset.type : 'text/html; charset=utf-8',
        'Content-Length': (asset ? asset.body : page).length,
        'Cache-Control': 'no-store',
        'X-Docs-Cache': 'SNAPSHOT',
      })
      return res.end(req.method === 'HEAD' ? undefined : asset ? asset.body : page)
    }
  }

  if (pathname === '/__status') {
    const body = JSON.stringify({
      phase: state.phase,
      step: STEPS.indexOf(state.phase) + 1,
      steps: STEPS.length,
      since: state.since,
    })
    res.writeHead(200, {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    return res.end(req.method === 'HEAD' ? undefined : body)
  }

  res.writeHead(503, {
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'Retry-After': '15',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  })
  res.end(req.method === 'HEAD' ? undefined : PAGE)
}

module.exports = { PAGE, STEPS, createStartingHandler }
