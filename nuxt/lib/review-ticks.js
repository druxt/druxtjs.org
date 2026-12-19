/**
 * The ticks an editor puts against the pages of a workspace they have
 * reviewed.
 *
 * A tick is the page's uuid and the revision it was given against, so a page
 * edited again after its tick reads as changed rather than reviewed. Ticks
 * are kept per workspace in the editor's own browser: nothing goes to Drupal,
 * and another browser starts with none.
 *
 * CommonJS so the tests and the panel can both require it.
 */

/** The prefix of the storage key a workspace's ticks are kept under. */
const PREFIX = 'druxt-review-ticks'

/**
 * The storage key for a workspace's ticks.
 *
 * @param {string} workspace - The workspace's id.
 * @returns {string} The key.
 */
const storageKey = (workspace) => `${PREFIX}:${workspace}`

/**
 * A workspace's ticks, read from storage. Anything that is not a uuid
 * against a revision number is dropped, and a browser that refuses storage
 * reads as no ticks.
 *
 * @param {Storage} [storage] - The browser's localStorage.
 * @param {string} workspace - The workspace's id.
 * @returns {Object<string, number>} Revision ids by page uuid.
 */
const readTicks = (storage, workspace) => {
  let stored
  try {
    stored = JSON.parse(storage.getItem(storageKey(workspace)))
  } catch (error) {
    return {}
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  return Object.fromEntries(Object.entries(stored).filter(([, vid]) => typeof vid === 'number'))
}

/**
 * Keeps a workspace's ticks. A browser that refuses storage keeps them for
 * the visit only, which is no reason to break the panel.
 *
 * @param {Storage} [storage] - The browser's localStorage.
 * @param {string} workspace - The workspace's id.
 * @param {Object<string, number>} ticks - Revision ids by page uuid.
 */
const writeTicks = (storage, workspace, ticks) => {
  try {
    storage.setItem(storageKey(workspace), JSON.stringify(ticks))
  } catch (error) {}
}

/**
 * The ticks with a page ticked at the revision it shows.
 *
 * @param {Object<string, number>} ticks - The ticks.
 * @param {{id: string, vid: number}} page - A row.
 * @returns {Object<string, number>} New ticks.
 */
const tick = (ticks, page) => ({ ...ticks, [page.id]: page.vid })

/**
 * The ticks without a page.
 *
 * @param {Object<string, number>} ticks - The ticks.
 * @param {{id: string}} page - A row.
 * @returns {Object<string, number>} New ticks.
 */
const untick = (ticks, page) => {
  const { [page.id]: gone, ...rest } = ticks
  return rest
}

/**
 * Where a page stands in the review.
 *
 * @param {Object<string, number>} ticks - The ticks.
 * @param {{id: string, vid: number}} page - A row.
 * @returns {'unreviewed'|'reviewed'|'changed'} `changed` when it was edited
 *   again after its tick.
 */
const stateOf = (ticks, page) => {
  if (!(page.id in ticks)) return 'unreviewed'
  return page.vid === undefined || ticks[page.id] === page.vid ? 'reviewed' : 'changed'
}

/**
 * How far the review has got.
 *
 * @param {Object<string, number>} ticks - The ticks.
 * @param {Array<object>} pages - The workspace's rows.
 * @returns {{reviewed: number, total: number}} The pages still at the
 *   revision ticked, and all of them.
 */
const progressOf = (ticks, pages) => ({
  reviewed: pages.filter((page) => stateOf(ticks, page) === 'reviewed').length,
  total: pages.length,
})

module.exports = { progressOf, readTicks, stateOf, storageKey, tick, untick, writeTicks }
