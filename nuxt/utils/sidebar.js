/**
 * The documentation sidebar's two forms: expanded, and collapsed to a strip
 * of icons.
 *
 * The server sends every reader the same page, with the sidebar expanded, so
 * a stored copy of a page is right for all of them. The reader's choice is
 * kept in localStorage. An inline script in nuxt.config.js writes it to
 * `data-sidebar` on the root element before first paint, and the styles in
 * components/app/Sidebar.vue read that attribute. The component reads the
 * attribute once mounted, for the button's state.
 *
 * A page can ask to start collapsed by setting `data-sidebar-default` on the
 * root element, through `htmlAttrs` in its `head()`. Nothing sets it yet. The
 * stored choice wins over it.
 */

/** The localStorage key the reader's choice is stored under. */
export const SIDEBAR_KEY = 'druxt-sidebar'

/**
 * The sidebar's mode, from the stored choice and the page's default.
 *
 * Self-contained on purpose: the inline script embeds this function's source,
 * so it must not close over anything.
 *
 * @param {?string} stored - The stored choice, when there is one.
 * @param {?string} pageDefault - The page's default, when it has one.
 * @returns {string} `collapsed` or `expanded`.
 */
export const sidebarMode = (stored, pageDefault) =>
  stored === 'collapsed' || stored === 'expanded'
    ? stored
    : pageDefault === 'collapsed'
      ? 'collapsed'
      : 'expanded'

/**
 * The inline script that sets `data-sidebar` before first paint.
 *
 * With storage blocked it sets nothing, and the page keeps the expanded form
 * the server sent.
 *
 * @returns {string} The script's source.
 */
export const sidebarSnippet = () =>
  `(function(){try{var d=document.documentElement;`
  + `d.setAttribute('data-sidebar',(${sidebarMode})(localStorage.getItem('${SIDEBAR_KEY}'),d.getAttribute('data-sidebar-default')))`
  + `}catch(e){}})()`

/**
 * Whether the page shows the sidebar collapsed.
 *
 * @param {Element} root - The document's root element.
 * @returns {boolean} True when the root element says collapsed.
 */
export const readSidebar = (root) => root.getAttribute('data-sidebar') === 'collapsed'

/**
 * Apply the reader's choice to the page, and keep it for the next one.
 *
 * @param {boolean} collapsed - Whether the reader collapsed the sidebar.
 * @param {Window} win - The window: its document, and its localStorage.
 * @returns {void}
 */
export const saveSidebar = (collapsed, win) => {
  const mode = collapsed ? 'collapsed' : 'expanded'
  win.document.documentElement.setAttribute('data-sidebar', mode)
  try {
    win.localStorage.setItem(SIDEBAR_KEY, mode)
  } catch (e) {
    // Storage is blocked: the choice lasts until the next full page load.
  }
}
