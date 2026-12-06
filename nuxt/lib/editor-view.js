/**
 * The view an editor reads a route in: the revision and whether its diff
 * is on, from the URL and the view they were reading before.
 *
 * Plain CommonJS, so the tests and the middleware both read it.
 */
const { versionFromQuery } = require('./revisions')

/** A route's path as the editor's page keeps it. */
const pathOf = (route) => String((route || {}).path || '').replace(/\/$/, '') || '/'

/**
 * The view for a route.
 *
 * The URL is the view's record. A revision it names is the one shown. A
 * navigation on the same page that drops `revision` goes back to the
 * working copy, which is what an editor reads by default.
 *
 * `id:<vid>` names a revision of one node, and the selection is one value
 * for the whole app. Carried to another page it asks for a revision that
 * page does not have, so it is dropped there. `published` and
 * `working-copy` name a view every page has, so they are kept. The list of
 * revisions is the page's, and is left behind with it.
 *
 * @param {object} editor - The editor store's state, `{ page, version }`.
 * @param {object} route - The route being read, `{ path, query }`.
 * @param {object} [from] - The route being left, when there is one.
 * @returns {{ version: string, compare: boolean, left: boolean }} The
 *   version to read, whether the diff is on, and whether the editor's last
 *   page is being left.
 */
const viewFor = (editor, route, from) => {
  const path = pathOf(route)
  const left = Boolean(editor.page) && editor.page.path !== path
  const moved = Boolean(from) && from.fullPath !== route.fullPath
  const asked = versionFromQuery(route.query)
  let version = editor.version
  if (asked) version = asked
  else if (left && /^id:/.test(String(version))) version = 'working-copy'
  else if (!left && moved && pathOf(from) === path) version = 'working-copy'
  return { version, compare: Boolean((route.query || {}).diff), left }
}

module.exports = { viewFor }
