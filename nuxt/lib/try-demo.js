/**
 * The front page's "Try it in your browser" demo: which repository it runs,
 * the StackBlitz addresses for it, and the states the panel moves through.
 *
 * Plain JavaScript with no Vue, so the state machine is tested on its own.
 * components/app/home/QuickstartCommand.vue drives it and
 * components/app/home/TryDemoPanel.vue draws each state.
 *
 * The demo is a plain iframe on StackBlitz's embed address. What the page can
 * observe is the frame's own `load` event: StackBlitz's editor has loaded.
 * Installing and building happen inside the frame, on StackBlitz's own
 * screen, and the page cannot tell them apart, or tell when the site is
 * ready. So it shows one "Starting" state until the frame loads, fails if
 * it never does, and once it has loaded says only that StackBlitz has it.
 *
 * A phone, and a browser StackBlitz cannot embed the demo in, get a link
 * that opens it on StackBlitz in a tab of its own.
 *
 * StackBlitz runs the frame only inside a page that is cross-origin
 * isolated itself. server/isolation.js sends the front page with the headers
 * for that, and the frame asks StackBlitz for an isolated embed (`corp=1`).
 * A reader who reached the front page by client-side navigation is in a
 * document without them, so Start reloads the page once first: see
 * startAction().
 */

/** StackBlitz's origin, which the frame and the links point at. */
export const STACKBLITZ = 'https://stackblitz.com'

/**
 * The demo the panel runs: a themed Umami site on a mock Drupal. Hard-coded
 * here rather than a Canvas input, since an input would need the component's
 * definition changed in Drupal and in its Canvas configuration.
 */
export const DEMO = {
  repo: 'druxt/druxt-drupal-mock-umami',
  branch: '0.x',
  file: 'nuxt.config.js',
  poster: '/images/umami-demo-poster.webp',
  title: 'Umami demo · a Druxt site on a mock Drupal',
  // The embed's own options: StackBlitz's preview with no address bar,
  // served cross-origin isolated.
  view: 'preview',
  hideNavigation: true,
  corp: true,
  // Whether the panel may run the demo in a frame. Off, every browser gets a
  // link that opens it on StackBlitz in a new tab. StackBlitz runs an
  // embedded WebContainer project only on a page that is cross-origin
  // isolated itself (Cross-Origin-Opener-Policy and
  // Cross-Origin-Embedder-Policy), which server/isolation.js sends for the
  // front page alone. Turn it off if that page can no longer be isolated.
  embed: true,
}

/**
 * What the frame may do: run isolated, and use the clipboard for the
 * editor's copy and paste.
 */
export const FRAME_ALLOW = 'cross-origin-isolated; clipboard-read; clipboard-write'

/** The sessionStorage key that keeps a reader's Start across the one reload that isolates the page. */
export const START_KEY = 'druxtjs:try-demo:start'

/** How long the frame has to load before the demo is said not to start, in milliseconds. */
export const START_TIMEOUT = 60 * 1000

/** Narrower than this, in CSS pixels, a reader gets a link in place of the frame. */
export const NARROW_WIDTH = 640

/**
 * Why a demo did not start: `timeout` when the frame never loaded, and
 * `isolation` when the page was still not cross-origin isolated after the
 * reload meant to isolate it. TryDemoPanel.vue words each.
 */
export const REASONS = ['timeout', 'isolation']

/**
 * How the panel offers the demo. With the frame on, `embed` runs it in a
 * frame, and `phone` and `tab` link to it on StackBlitz, each with its own
 * note. With the frame off, `link` and `link-phone` only link to it.
 */
export const VARIANTS = ['embed', 'phone', 'tab', 'link', 'link-phone']

/**
 * A repository's path on StackBlitz, with its branch.
 *
 * @param {{ repo: string, branch?: string }} demo - The repository, as "owner/name", and its branch.
 * @returns {string} The path, such as `/github/druxt/name/tree/0.x`.
 */
const route = ({ repo, branch }) => `/github/${repo}${branch ? `/tree/${encodeURI(branch)}` : ''}`

/**
 * The address that embeds a GitHub repository's StackBlitz project. `corp`
 * asks StackBlitz to serve the embed cross-origin isolated, which a
 * WebContainer project needs to run in a frame.
 *
 * @param {{ repo: string, branch?: string, file?: string, view?: string, hideNavigation?: boolean, theme?: string, corp?: boolean }} demo - The repository and how the embed shows it.
 * @returns {string} The address for the iframe.
 */
export const embedUrl = ({ view = 'preview', hideNavigation, theme, corp, ...demo }) => {
  const params = new URLSearchParams({ embed: '1' })
  if (demo.file) params.set('file', demo.file)
  if (view) params.set('view', view)
  if (hideNavigation) params.set('hideNavigation', '1')
  if (theme) params.set('theme', theme)
  if (corp) params.set('corp', '1')
  return `${STACKBLITZ}${route(demo)}?${params}`
}

/**
 * The address that opens the project on StackBlitz in a tab of its own.
 *
 * @param {{ repo: string, branch?: string, file?: string }} demo - The repository and the file to open.
 * @returns {string} The address.
 */
export const openUrl = (demo) =>
  `${STACKBLITZ}${route(demo)}${demo.file ? `?file=${encodeURIComponent(demo.file)}` : ''}`

/**
 * The repository's branch on GitHub.
 *
 * @param {{ repo: string, branch?: string }} demo - The repository and its branch.
 * @returns {string} The address.
 */
export const sourceUrl = ({ repo, branch }) =>
  `https://github.com/${repo}${branch ? `/tree/${encodeURI(branch)}` : ''}`

/**
 * What the browser can do, read from it after mount: whether the viewport is
 * narrow, and whether StackBlitz embeds the demo in it. StackBlitz documents
 * WebContainer embeds for Chromium only, and `navigator.userAgentData` is a
 * Chromium API whose brands name Chromium.
 *
 * @param {object} [win] - The browser's window.
 * @returns {{ narrow: boolean, embeddable: boolean }} The capabilities.
 */
export const capabilities = (win) => {
  const media = win && win.matchMedia && win.matchMedia(`(max-width: ${NARROW_WIDTH - 1}px)`)
  const brands = (win && win.navigator && win.navigator.userAgentData && win.navigator.userAgentData.brands) || []
  return {
    narrow: Boolean(media && media.matches),
    embeddable: brands.some(({ brand }) => /Chromium|Google Chrome|Microsoft Edge/.test(brand)),
  }
}

/**
 * How the panel offers the demo, for a browser's capabilities.
 *
 * @param {{ narrow?: boolean, embeddable?: boolean }} [caps] - From capabilities().
 * @param {{ embed?: boolean }} [options] - Whether the frame is on, DEMO.embed unless given.
 * @returns {string} One of VARIANTS.
 */
export const variant = ({ narrow, embeddable } = {}, { embed = DEMO.embed } = {}) => {
  if (!embed) return narrow ? 'link-phone' : 'link'
  if (narrow) return 'phone'
  return embeddable ? 'embed' : 'tab'
}

/**
 * What pressing Start does. An isolated page starts the frame. A page that is
 * not isolated reloads once, keeping the reader's Start, so the server sends
 * it isolated. A page still not isolated after that reload fails, and never
 * reloads again.
 *
 * @param {{ isolated: boolean, reloaded: boolean }} page - Whether `window.crossOriginIsolated` is true, and whether this page is the reload a Start asked for.
 * @returns {string} `start`, `reload` or `fail`.
 */
export const startAction = ({ isolated, reloaded }) => {
  if (isolated) return 'start'
  return reloaded ? 'fail' : 'reload'
}

/** The panel before anything has happened: closed, on its poster. */
export const initial = () => ({ open: false, status: 'poster', startedAt: null, now: null, reason: null })

/**
 * The next state of the panel.
 *
 * Events: `toggle` opens or closes the panel, and closing it leaves a
 * starting or loaded demo as it is. `start` (with `now`) starts the demo,
 * and `fail` (with `reason`) fails it before it starts. `tick` (with `now`) counts the time since the start, and fails a start
 * that has taken longer than START_TIMEOUT. `loaded` marks the frame as
 * loaded, which means StackBlitz has the demo and not that the site is
 * ready. `stop` goes back to the poster.
 *
 * @param {object} state - The current state, from initial() or this function.
 * @param {{ type: string, now?: number, reason?: string }} event - What happened.
 * @returns {object} The next state, a new object when anything changed.
 */
export const next = (state, event) => {
  switch (event.type) {
    case 'toggle':
      return { ...state, open: !state.open }
    case 'start':
      if (state.status === 'starting' || state.status === 'loaded') return state
      return { ...state, status: 'starting', reason: null, startedAt: event.now, now: event.now }
    case 'fail':
      return { ...state, status: 'failed', reason: event.reason, startedAt: null, now: null }
    case 'tick':
      if (state.status !== 'starting') return state
      if (event.now - state.startedAt >= START_TIMEOUT)
        return { ...state, status: 'failed', reason: 'timeout', now: event.now }
      return { ...state, now: event.now }
    case 'loaded':
      return state.status === 'starting' ? { ...state, status: 'loaded' } : state
    case 'stop':
      return { ...state, status: 'poster', reason: null, startedAt: null, now: null }
    default:
      return state
  }
}

/**
 * Whether the frame is in the page: while the demo starts or once it has
 * loaded, open or closed, so that reopening the panel does not start it again.
 *
 * @param {{ status: string }} state - The panel's state.
 * @returns {boolean} Whether to mount the frame.
 */
export const framed = ({ status }) => status === 'starting' || status === 'loaded'

/**
 * The time since the start, as a reader sees it.
 *
 * @param {{ startedAt: number|null, now: number|null }} state - The panel's state.
 * @returns {string} Such as `0:07` or `1:42`.
 */
export const elapsed = ({ startedAt, now }) => {
  const seconds = Math.max(0, Math.floor(((now || 0) - (startedAt || 0)) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
