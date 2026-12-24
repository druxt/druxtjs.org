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
 * root element, through `htmlAttrs` in a `head()`. layouts/default.vue sets it
 * for a Canvas page an editor made a landing page. The stored choice wins
 * over it.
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
 * With storage blocked there is no stored choice to read, so the mode the
 * root element already has stands in for it: none on a page load, which
 * leaves the page's default, and on a navigation the mode the reader has.
 *
 * @returns {string} The script's source.
 */
export const sidebarSnippet = () =>
  `(function(){var d=document.documentElement,s;`
  + `try{s=localStorage.getItem('${SIDEBAR_KEY}')}catch(e){s=d.getAttribute('data-sidebar')}`
  + `d.setAttribute('data-sidebar',(${sidebarMode})(s,d.getAttribute('data-sidebar-default')))`
  + `})()`

/**
 * Set the mode again, for a page whose default differs from the last one's.
 *
 * The inline script covers a page load. This covers a navigation in the
 * browser, between a landing page and any other: a reader with a stored
 * choice keeps it, and a reader with none gets the page's default. Nothing is
 * stored, because the default is the page's and not the reader's choice.
 *
 * @param {?string} pageDefault - The page's default, when it has one.
 * @param {Window} win - The window: its document, and its localStorage.
 * @returns {void}
 */
export const applySidebar = (pageDefault, win) => {
  const root = win.document.documentElement
  let stored
  try {
    stored = win.localStorage.getItem(SIDEBAR_KEY)
  } catch (e) {
    // Storage is blocked: the mode the page has stands in, as in the script.
    stored = root.getAttribute('data-sidebar')
  }
  root.setAttribute('data-sidebar', sidebarMode(stored, pageDefault))
}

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

/**
 * How far the page's footer has come up into the window under the sidebar's
 * column. The sidebar is made shorter by this much, so its top stays under
 * the header where the footer would have pushed it out of the window.
 *
 * @param {number} bottom - The column's bottom edge, in pixels from the top of the window.
 * @param {number} height - The window's height, in pixels.
 * @returns {number} Whole pixels: 0 while the column reaches the bottom of the window.
 */
export const sidebarClip = (bottom, height) => Math.max(0, Math.ceil(height - bottom))
