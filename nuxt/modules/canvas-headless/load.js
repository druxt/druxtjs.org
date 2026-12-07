/**
 * Reads a Canvas page and the state of this request's draft session.
 *
 * On the server the module's middleware has the request and reads both. In
 * the browser they come from its routes, with the session's cookies.
 *
 * @param {string} path - The page's path in Drupal.
 * @param {object} [req] - The request, on the server.
 * @returns {Promise<{page: object|null, session: object}>} The page as the
 *   content API answers this request, and the session's state.
 */
export default async function load(path, req) {
  if (req) return req.canvasHeadless.load(path)
  const get = (url) =>
    fetch(url, { credentials: 'same-origin' }).then((response) => (response.ok ? response.json() : null))
  const [page, session] = await Promise.all([
    get(`/api/canvas/page?path=${encodeURIComponent(path)}`),
    get('/api/draft/session'),
  ])
  return { page, session: session || { enabled: false } }
}

/**
 * Whether this request may be in a draft session, known without a read: the
 * session's flag on the server, and a page in a frame in the browser, which
 * is how Canvas's editor shows one.
 *
 * @param {object} [req] - The request, on the server.
 * @returns {boolean} True when a draft is worth reading.
 */
export const drafting = (req) =>
  req ? Boolean(req.canvasHeadless && req.canvasHeadless.drafting) : window.self !== window.top
