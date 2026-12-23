/**
 * The StackBlitz demo panel: which repository it runs, the StackBlitz
 * addresses for it, and the states the panel moves through.
 *
 * Plain JavaScript with no Vue, so the state machine is tested on its own.
 * components/app/home/TryDemo.vue drives it for the Browser demo section an
 * editor places on a Canvas page, and for the example a reader picks from
 * the examples list, and components/app/home/TryDemoPanel.vue draws each
 * state.
 *
 * The demo is a plain iframe on StackBlitz's embed address. What the page can
 * observe is the frame's own `load` event: StackBlitz's editor has loaded.
 * Installing and building happen inside the frame, on StackBlitz's own
 * screen, and the page cannot tell them apart, or tell when the site is
 * ready. So it shows one "Starting" state until the frame loads, fails if
 * it never does, and once it has loaded says only that StackBlitz has it.
 *
 * The panel is wider than the page's text, and grows taller once the demo
 * starts. Full window lifts a started demo over the page as a dialog, and
 * Close puts it back in the section. The state's `view` is where the panel
 * is: `section` or `overlay`.
 *
 * A phone, and a browser StackBlitz cannot embed the demo in, get a link
 * that opens it on StackBlitz in a tab of its own.
 *
 * StackBlitz runs the frame only inside a page that is cross-origin
 * isolated itself. server/isolation.js sends the front page and the examples
 * page with the headers for that, and the frame asks StackBlitz for an
 * isolated embed (`corp=1`). A reader who reached one of them by client-side
 * navigation is in a document without them, so Start reloads the page once
 * first: see startAction(). On any other page the panel cannot be isolated,
 * and Start fails at once with a link that opens the demo in a new tab.
 */

import { ISOLATED_PATHS } from '../server/isolation.js'

/** StackBlitz's origin, which the frame and the links point at. */
export const STACKBLITZ = 'https://stackblitz.com'

/**
 * The demo a panel runs when its Canvas inputs name no other: a themed Umami
 * site on a mock Drupal. `title` heads the panel, and `description` begins
 * the poster's headline, as in "A whole Druxt site, running in this tab".
 */
export const DEMO = {
  repo: 'druxt/druxt-drupal-mock-umami',
  branch: '0.x',
  // A Druxt component of the front page, in the demo's theme: change the
  // teaser, and the recipes in the preview change as it is saved. A
  // component that others extend, as the node's card is, does not hot reload
  // in them. StackBlitz opens the README when this path is not in the
  // repository, so it follows the demo when the demo moves the file.
  file: 'theme-umami/components/druxt/entity/Teaser.vue',
  // The site's front page as a narrow window shows it, and as a wide one
  // does: the panel shows whichever suits the window it is in.
  poster: '/images/umami-demo-poster.webp',
  posterWide: '/images/umami-demo-poster-wide.webp',
  title: 'Umami demo · a Druxt site on a mock Drupal',
  description: 'A whole Druxt site',
  // The embed's own options: StackBlitz's editor beside its preview, with
  // no address bar, served cross-origin isolated.
  view: 'both',
  hideNavigation: true,
  corp: true,
  // Whether the panel may run the demo in a frame. Off, every browser gets a
  // link that opens it on StackBlitz in a new tab. StackBlitz runs an
  // embedded WebContainer project only on a page that is cross-origin
  // isolated itself (Cross-Origin-Opener-Policy and
  // Cross-Origin-Embedder-Policy), which server/isolation.js sends for the
  // front page and the examples page. Turn it off if those pages can no
  // longer be isolated.
  embed: true,
}

/** A GitHub repository as an editor writes it, "owner/name". */
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/

/**
 * Whether a path has a `.` or `..` part, or an empty one. An address keeps
 * such a part as it is, and the browser resolves it away, so the link no
 * longer names the repository or the branch it was built from.
 *
 * @param {string} path - A repository or a branch, such as `feature/demo`.
 * @returns {boolean} True when a part of it is empty, `.` or `..`.
 */
const dotted = (path) => path.split('/').some((part) => part === '' || part === '.' || part === '..')

/**
 * Trims an editor's text, with nothing written as undefined.
 *
 * @param {*} value - The text.
 * @returns {string|undefined} The trimmed text.
 */
const text = (value) => (typeof value === 'string' && value.trim()) || undefined

/**
 * The demo for the inputs an editor gave. With no repository it is the Umami
 * demo, on the branch given or its own. A repository not written as
 * "owner/name", or with a `.` or `..` part, is the Umami demo on its own
 * branch. A branch with such a part is not used, and the repository's own
 * branch is. The Umami repository, however its name is cased, keeps its
 * poster image and the file it opens on any branch. Another repository has
 * neither, and its panel is headed by the repository's name.
 *
 * @param {{ repo?: string, branch?: string }} [inputs] - The editor's inputs.
 * @returns {object} The demo, shaped as DEMO.
 */
export const demoFor = ({ repo, branch } = {}) => {
  const named = text(repo) || DEMO.repo
  if (!REPOSITORY.test(named) || dotted(named)) return { ...DEMO }
  const ref = text(branch) && !dotted(text(branch)) ? text(branch) : undefined
  // GitHub names a repository whatever its case.
  if (named.toLowerCase() === DEMO.repo.toLowerCase()) return { ...DEMO, branch: ref || DEMO.branch }
  return { ...DEMO, repo: named, branch: ref, file: undefined, poster: '', posterWide: '', title: named }
}

/** How StackBlitz's embed can show a project: its preview, its editor, or the two side by side. */
const EMBED_VIEWS = ['preview', 'editor', 'both']

/**
 * A poster's address, when it is one the panel may draw: a path on the site,
 * or a secure address elsewhere.
 *
 * @param {*} value - The address as it was given.
 * @returns {string} The address, or nothing.
 */
export const image = (value) => (typeof value === 'string' && /^(https:\/\/|\/(?!\/))/.test(value) ? value : '')

/**
 * The demo for a description that names all of it, as the examples registry
 * describes each example: its repository and branch, the file its editor
 * opens on, how the embed shows it, its poster images, and the title and
 * description the panel shows. Nothing is taken from the Umami demo but the
 * embed's own options.
 *
 * A description whose repository is not written as "owner/name", or whose
 * branch has a `.` or `..` part, is no demo. It is never swapped for another
 * repository or branch, because the panel would then run something other
 * than what it was said to.
 *
 * @param {{ repo?: string, branch?: string, file?: string, view?: string, poster?: string, posterWide?: string, title?: string, description?: string }} [described] - The demo as it is described.
 * @returns {object|null} The demo, shaped as DEMO, or null.
 */
export const demoFrom = (described) => {
  const { repo, branch, file, view, poster, posterWide, title, description } = described || {}
  const named = text(repo)
  if (!named || !REPOSITORY.test(named) || dotted(named)) return null
  const ref = text(branch)
  if (branch != null && typeof branch !== 'string') return null
  if (ref && dotted(ref)) return null
  return {
    ...DEMO,
    repo: named,
    branch: ref,
    file: text(file),
    view: EMBED_VIEWS.includes(view) ? view : DEMO.view,
    poster: image(poster),
    posterWide: image(posterWide),
    title: text(title) || named,
    description: text(description) || DEMO.description,
  }
}

/**
 * The value that keeps a reader's Start across the reload, naming the demo
 * so that the panel which was started is the one that carries on.
 *
 * @param {{ repo: string, branch?: string }} demo - The demo.
 * @returns {string} Such as `druxt/druxt-drupal-mock-umami#0.x`.
 */
export const startValue = ({ repo, branch }) => `${repo}#${branch || ''}`

/**
 * How long a kept Start waits for the reload it was kept for. A reload that
 * was cancelled leaves its Start behind, and a later visit must not carry it
 * on.
 */
export const START_KEEP_MS = 30000

/**
 * A Start as it is kept across the reload: the demo, which of the page's
 * panels it was pressed in, the page, and when.
 *
 * @param {{ repo: string, branch?: string }} demo - The demo.
 * @param {number} now - The time, in milliseconds.
 * @param {number} [place] - The panel's place among the page's panels, from 0.
 * @param {string} [path] - The page's path.
 * @returns {string} Such as `druxt/druxt-drupal-mock-umami#0.x~0~/@1765500000000`.
 */
export const keptStart = (demo, now, place = 0, path = '/') => `${startValue(demo)}~${place}~${path}@${now}`

/**
 * What a panel does with a kept Start: `take` one for its own demo and its
 * own place that is recent enough, `drop` one too old to belong to this page
 * load, whichever panel it names, and `leave` anything else for the panel it
 * names. Two panels may show one demo, and the place tells them apart. Two
 * pages may show one demo at one place, and the path tells those apart: a
 * Start kept on a page whose reload was cancelled is not taken by another.
 *
 * @param {*} kept - The value from session storage.
 * @param {{ repo: string, branch?: string }} demo - The panel's demo.
 * @param {number} now - The time, in milliseconds.
 * @param {number} [place] - The panel's place among the page's panels, from 0.
 * @param {string} [path] - The page's path.
 * @returns {string} `take`, `drop` or `leave`.
 */
export const keptStartAction = (kept, demo, now, place = 0, path = '/') => {
  if (typeof kept !== 'string') return 'leave'
  const at = kept.lastIndexOf('@')
  const age = now - Number(kept.slice(at + 1))
  if (at < 0 || !(age >= 0 && age < START_KEEP_MS)) return 'drop'
  return kept.slice(0, at) === `${startValue(demo)}~${place}~${path}` ? 'take' : 'leave'
}

/**
 * Whether a page at a path can be cross-origin isolated: whether the server
 * sends it the headers, by server/isolation.js.
 *
 * @param {string} pathname - The page's path.
 * @returns {boolean} True for the front page and the examples page.
 */
export const isolable = (pathname) => ISOLATED_PATHS.includes(pathname)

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

/** Where the panel is: in the section, or lifted over the page. */
export const VIEWS = ['section', 'overlay']

/**
 * How the panel offers the demo. With the frame on, `embed` runs it in a
 * frame, and `phone` and `tab` link to it on StackBlitz, each with its own
 * note. With the frame off, `link` and `link-phone` only link to it.
 */
export const VARIANTS = ['embed', 'phone', 'tab', 'link', 'link-phone']

/**
 * A branch as part of an address's path. Each part of its name is encoded,
 * so a `#` or a `?` in the name stays in the path, and the slashes between
 * the parts are kept.
 *
 * @param {string} [branch] - The branch's name, such as `feature/demo`.
 * @returns {string} `/tree/` and the branch, or nothing without one.
 */
const tree = (branch) => (branch ? `/tree/${branch.split('/').map(encodeURIComponent).join('/')}` : '')

/**
 * A repository's path on StackBlitz, with its branch.
 *
 * @param {{ repo: string, branch?: string }} demo - The repository, as "owner/name", and its branch.
 * @returns {string} The path, such as `/github/druxt/name/tree/0.x`.
 */
const route = ({ repo, branch }) => `/github/${repo}${tree(branch)}`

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
export const sourceUrl = ({ repo, branch }) => `https://github.com/${repo}${tree(branch)}`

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
 * reloads again. A page the server never isolates fails at once.
 *
 * @param {{ isolated: boolean, reloaded: boolean, isolable?: boolean }} page - Whether `window.crossOriginIsolated` is true, whether this page is the reload a Start asked for, and whether its path is isolated by the server, true unless given.
 * @returns {string} `start`, `reload` or `fail`.
 */
export const startAction = ({ isolated, reloaded, isolable = true }) => {
  if (isolated) return 'start'
  return reloaded || !isolable ? 'fail' : 'reload'
}

/**
 * The name a window is given when a Start reloads it and session storage
 * keeps nothing: it is how the reloaded page knows it has been tried.
 */
export const RELOADED_NAME = 'druxtjs:try-demo:reloaded'

/**
 * Whether a box is in the window, in part or whole.
 *
 * @param {{ top: number, bottom: number }} [rect] - The box, as getBoundingClientRect gives it.
 * @param {number} height - The window's height.
 * @returns {boolean} True for a box in view, and for one that cannot be measured.
 */
export const inView = (rect, height) => !rect || (rect.bottom > 0 && rect.top < height)

/** The panel before anything has happened: in the section, on its poster. */
export const initial = () => ({ view: 'section', status: 'poster', startedAt: null, now: null, reason: null })

/**
 * The next state of the panel.
 *
 * Events: `start` (with `now`) starts the demo in the section, and `fail` (with `reason`) fails it before it starts. `tick` (with
 * `now`) counts the time since the start, and fails a start that has taken
 * longer than START_TIMEOUT. `loaded` (with `now`) marks the frame as loaded,
 * which means StackBlitz has the demo and not that the site is ready. A load
 * seen after START_TIMEOUT fails the start as a tick would. `lift` puts a
 * starting or loaded demo over the page, and `close` puts it back in the
 * section, and neither touches the demo. `stop` goes back to the poster, in
 * the section.
 *
 * @param {object} state - The current state, from initial() or this function.
 * @param {{ type: string, now?: number, reason?: string }} event - What happened.
 * @returns {object} The next state, a new object when anything changed.
 */
export const next = (state, event) => {
  switch (event.type) {
    case 'start':
      if (state.status === 'starting' || state.status === 'loaded') return state
      return { ...state, view: 'section', status: 'starting', reason: null, startedAt: event.now, now: event.now }
    case 'fail':
      return { ...state, status: 'failed', reason: event.reason, startedAt: null, now: null }
    case 'tick':
      if (state.status !== 'starting') return state
      if (event.now - state.startedAt >= START_TIMEOUT)
        return { ...state, status: 'failed', reason: 'timeout', now: event.now }
      return { ...state, now: event.now }
    case 'loaded':
      if (state.status !== 'starting') return state
      // A load seen after the timeout times out, as a tick at that moment
      // would, whichever of the two comes first.
      if (typeof event.now === 'number' && event.now - state.startedAt >= START_TIMEOUT)
        return { ...state, status: 'failed', reason: 'timeout', now: event.now }
      return { ...state, status: 'loaded' }
    case 'lift':
      return framed(state) && state.view !== 'overlay' ? { ...state, view: 'overlay' } : state
    case 'close':
      return state.view === 'overlay' ? { ...state, view: 'section' } : state
    case 'stop':
      return { ...state, view: 'section', status: 'poster', reason: null, startedAt: null, now: null }
    default:
      return state
  }
}

/**
 * Whether the frame is in the page: while the demo starts or once it has
 * loaded, in any view, so that moving the panel between them does not start
 * it again.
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
