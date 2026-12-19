/**
 * The review panel's diff switch: whether the pages an editor opens from the
 * panel show their changes against live.
 *
 * The URL's `diff` query is what turns a page's diff on, so a link carries
 * the view it opens and a reload keeps it. The switch only decides which of
 * the two views the panel's links ask for. Its position is kept in this
 * browser, so it survives a reload as the ticks do.
 *
 * Plain CommonJS with no DOM, so the tests read it without the app.
 */

/** Where the browser keeps the switch's position. */
const DIFF_KEY = 'druxt-review-diff'

/**
 * Whether the switch was left on. Storage that is missing or blocked reads as off.
 *
 * @param {Storage} [storage] - The browser's localStorage.
 * @returns {boolean} True when the switch is on.
 */
const readDiff = (storage) => {
  try {
    return Boolean(storage) && storage.getItem(DIFF_KEY) === '1'
  } catch (error) {
    return false
  }
}

/**
 * Keeps the switch's position. A browser that will not store it keeps it for the visit only.
 *
 * @param {Storage} [storage] - The browser's localStorage.
 * @param {boolean} on - Whether the switch is on.
 */
const writeDiff = (storage, on) => {
  try {
    if (!storage) return
    if (on) storage.setItem(DIFF_KEY, '1')
    else storage.removeItem(DIFF_KEY)
  } catch (error) {}
}

/**
 * Where a row in the panel opens its page.
 *
 * @param {string} href - The page's path.
 * @param {boolean} on - Whether the switch is on.
 * @returns {{ path: string, query: object }} The location to link to.
 */
const linkTo = (href, on) => ({ path: href, query: on ? { diff: '1' } : {} })

/**
 * The query the page on screen needs to agree with the switch.
 *
 * @param {object} [query] - The route's query.
 * @param {boolean} on - Whether the switch is on.
 * @returns {object|null} The new query, or null when this one already agrees.
 */
const queryWith = (query = {}, on) => {
  const current = query || {}
  if (Boolean(current.diff) === Boolean(on)) return null
  const { diff, ...rest } = current
  return on ? { ...rest, diff: '1' } : rest
}

module.exports = { DIFF_KEY, linkTo, queryWith, readDiff, writeDiff }
