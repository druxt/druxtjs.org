import { viewFor } from '~/lib/editor-view'

/**
 * The view a signed-in editor reads a page in, from its URL: `?revision=`
 * and `?diff=1`, so the page a reader was sent is the page they are sent
 * to. Runs before DruxtRouter resolves the route, so the page is read at
 * that revision the first time.
 *
 * @param {object} context - The Nuxt context.
 */
export default ({ $auth, from, route, store }) => {
  if (!($auth && $auth.loggedIn)) return
  const editor = store.state.editor
  const view = viewFor(editor, route, from)
  if (view.version !== editor.version) store.commit('setEditorVersion', view.version)
  if (view.compare !== editor.compare) store.commit('setEditorCompare', view.compare)
  if (view.left && (editor.revisions || []).length) store.commit('setEditorRevisions', [])
}
