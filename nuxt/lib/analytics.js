/**
 * Event payload builders for the docs site's GA4 instrumentation.
 *
 * Each returns `[eventName, params]`, ready to spread into `$track`. Kept
 * separate from the dispatcher so the payloads can be asserted directly.
 */

/** The GA4 property's measurement ID. */
export const GA_MEASUREMENT_ID = 'G-Y1ZRHGDGSD'

/** GA4 rejects oversized values. */
const MAX_TERM = 100

/**
 * Whether a hostname should send GA4 hits.
 *
 * The tag is emitted for every production Lagoon build, which includes the
 * platform's own routes; only druxtjs.org and its subdomains are the site.
 * Self-contained on purpose: nuxt.config.js embeds
 * the function body into the inline snippet, so it must not close over
 * anything.
 *
 * @param {string} hostname - location.hostname as the browser reports it.
 * @returns {boolean} True for druxtjs.org and its subdomains.
 */
export const isTrackableHostname = (hostname) =>
  /^(?:[^.]+\.)*druxtjs\.org$/.test(String(hostname || ''))

/**
 * Whether this browser belongs to someone working on the site.
 *
 * `?no-track=1` on any page turns the opt-out on for this browser, and
 * `?no-track=0` turns it off. Self-contained on purpose: nuxt.config.js embeds
 * the function body into the inline snippet, so it must not close over
 * anything.
 *
 * @param {Window} win - The browser's window.
 * @returns {boolean} True when this browser sends no GA4 hits.
 */
export const isOptedOut = (win) => {
  const asked = /[?&]no-track=([01])(?:&|$)/.exec(win.location.search)
  try {
    if (asked && asked[1] === '1') win.localStorage.setItem('druxt_no_track', '1')
    if (asked && asked[1] === '0') win.localStorage.removeItem('druxt_no_track')
    return win.localStorage.getItem('druxt_no_track') === '1'
  } catch (e) {
    // Storage can be blocked. The request in the URL still counts for this page.
    return Boolean(asked && asked[1] === '1')
  }
}

/**
 * Stop this browser sending GA4 hits, now and on later visits.
 *
 * @param {Window} win - The browser's window.
 * @param {string} id - The GA4 measurement ID.
 */
export const optOut = (win, id) => {
  win[`ga-disable-${id}`] = true
  try {
    win.localStorage.setItem('druxt_no_track', '1')
  } catch (e) {
    // Storage can be blocked. The flag above still covers this page.
  }
}

/**
 * Stop a browser sending hits once an editor is signed in on it.
 *
 * Checks now and whenever sign-in changes. A sign-in that lands on the page the
 * form was already on refreshes rather than navigates, so a route change can't
 * be relied on to notice it.
 *
 * @param {object} auth - The auth module.
 * @param {Window} win - The browser's window.
 * @param {string} id - The GA4 measurement ID.
 */
export const optOutEditors = (auth, win, id) => {
  if (!auth) return
  if (auth.loggedIn) optOut(win, id)
  auth.$storage.watchState('loggedIn', (loggedIn) => {
    if (loggedIn) optOut(win, id)
  })
}

/**
 * Whether the reader has allowed analytics. Only an explicit yes counts.
 *
 * Self-contained on purpose, like `isOptedOut`: the inline snippet embeds it.
 *
 * @param {Window} win - The browser's window.
 * @returns {boolean} True when this browser may send GA4 hits.
 */
export const hasConsent = (win) => {
  // The answer given on this page wins, in case storing it failed.
  if (win.druxtConsent) return win.druxtConsent === 'granted'
  try {
    return win.localStorage.getItem('druxt_consent') === 'granted'
  } catch (e) {
    return false
  }
}

/**
 * The reader's choice, or null when there isn't a valid one and the banner asks.
 *
 * @param {Window} win - The browser's window.
 * @returns {?string} 'granted', 'denied' or null.
 */
export const readConsent = (win) => {
  if (win.druxtConsent) return win.druxtConsent
  try {
    const stored = win.localStorage.getItem('druxt_consent')
    return stored === 'granted' || stored === 'denied' ? stored : null
  } catch (e) {
    return null
  }
}

/**
 * Expire the cookies GA4 set, on every domain it may have set them for.
 *
 * @param {Window} win - The browser's window.
 */
const clearAnalyticsCookies = (win) => {
  const names = String(win.document.cookie || '')
    .split(/;\s*/)
    .map((cookie) => cookie.split('=')[0])
    .filter((name) => name === '_ga' || name.startsWith('_ga_'))
  names.forEach((name) => {
    const expired = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
    win.document.cookie = expired
    win.document.cookie = `${expired}; domain=.druxtjs.org`
  })
}

/**
 * Record the reader's choice and act on it now.
 *
 * A yes measures the page they are on. A no stops the tag already on the page,
 * which can't be unloaded, and removes `gtag` so nothing else can send.
 *
 * @param {Window} win - The browser's window.
 * @param {string} choice - 'granted' or 'denied'.
 * @param {string} id - The GA4 measurement ID.
 */
export const setConsent = (win, choice, id) => {
  win.druxtConsent = choice
  try {
    win.localStorage.setItem('druxt_consent', choice)
  } catch (e) {
    // Storage can be blocked or full, so the banner asks again on the next visit.
    // An earlier yes mustn't outlive a no it couldn't be replaced by.
    try {
      win.localStorage.removeItem('druxt_consent')
    } catch (e2) {
      // Blocked storage holds no earlier yes that this page could reach.
    }
  }
  if (choice === 'granted') {
    win[`ga-disable-${id}`] = false
    if (typeof win.druxtAnalytics === 'function') win.druxtAnalytics()
    return
  }
  win[`ga-disable-${id}`] = true
  delete win.gtag
  clearAnalyticsCookies(win)
}

/**
 * The inline script that starts GA4, once the reader has said yes.
 *
 * Before that `gtag` doesn't exist, so every call to it does nothing and no
 * event waits in a queue to be sent later. It stays a function on the window,
 * since a yes has to start the same thing part-way through a page. vue-meta
 * re-runs the script on each navigation, which is what sends each page view.
 *
 * @param {string} id - The GA4 measurement ID.
 * @param {string} docType - A browser expression for the page's `doc_type`.
 * @returns {string} The script's source.
 */
export const analyticsSnippet = (id, docType) =>
  `window.druxtAnalytics=function(){`
  + `if(!(${isTrackableHostname})(location.hostname)||(${isOptedOut})(window)||!(${hasConsent})(window)){`
  + `window['ga-disable-${id}']=true;return;}`
  + `window.dataLayer=window.dataLayer||[];`
  + `if(!window.gtag){window.gtag=function(){dataLayer.push(arguments);};}`
  + `if(!window.druxtAnalyticsLoaded){window.druxtAnalyticsLoaded=true;`
  + `var s=document.createElement('script');s.async=true;`
  + `s.src='https://www.googletagmanager.com/gtag/js?id=${id}';document.head.appendChild(s);`
  + `gtag('js',new Date());}`
  + `gtag('config','${id}',{doc_type:${docType}});`
  + `};window.druxtAnalytics();`

/**
 * Normalise a search term for aggregation.
 *
 * Lowercased and whitespace-collapsed so "Drupal ", "drupal" and "DRUPAL"
 * report as one row rather than three.
 *
 * @param {string} query - Raw query as typed.
 * @returns {string} The normalised term.
 */
export const normaliseTerm = (query) => String(query || '')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .slice(0, MAX_TERM)

/**
 * Whether a query is worth reporting.
 *
 * Two characters and under are usually a prefix caught mid-typing.
 *
 * @param {string} query - Raw query as typed.
 * @returns {boolean} True when the term should be sent.
 */
export const isReportableTerm = (query) => normaliseTerm(query).length >= 3

/**
 * Build the search event.
 *
 * Uses GA4's own `search` name and `search_term` parameter, so the built-in
 * site-search reporting picks it up. A zero-result search gets its own name.
 *
 * @param {string} query - Raw query as typed.
 * @param {number} resultsCount - Number of results the query returned.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const searchEvent = (query, resultsCount) => [
  resultsCount > 0 ? 'search' : 'search_no_results',
  { search_term: normaliseTerm(query), results_count: Number(resultsCount) || 0 },
]

/**
 * Build the search-result selection event.
 *
 * `position` is 1-based, across the flattened result list.
 *
 * @param {string} query - Raw query as typed.
 * @param {string} path - Path of the chosen result.
 * @param {number} index - Zero-based index in the flattened result list.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const searchSelectEvent = (query, path, index) => ['search_select', {
  search_term: normaliseTerm(query),
  link_path: path,
  position: Number(index) + 1,
}]

/**
 * Build the code-copy event.
 *
 * The language comes from the highlighter's `language-*` class; unlabelled
 * blocks report `unknown`.
 *
 * @param {string} pagePath - Path of the page holding the block.
 * @param {string} language - Fenced-block language, or a falsy value.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const copyCodeEvent = (pagePath, language) => ['copy_code', {
  page_path: pagePath,
  language: language || 'unknown',
}]

/**
 * Extract the fenced-block language from a `<pre>`'s class list.
 *
 * @param {string} className - The element's className.
 * @returns {string} The language, or an empty string when absent.
 */
export const languageFromClass = (className) => {
  const match = /(?:^|\s)language-([a-z0-9+#-]+)/i.exec(String(className || ''))
  return match ? match[1].toLowerCase() : ''
}

/**
 * Build the 404 event.
 *
 * The referrer says whether the dead URL came from an internal link, an
 * external one, or a search result.
 *
 * @param {string} pagePath - The path that was not found.
 * @param {string} referrer - document.referrer, or an empty string.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const notFoundEvent = (pagePath, referrer) => ['page_not_found', {
  page_path: pagePath,
  referrer: referrer || '(none)',
}]

/*
 * The Browser demo, a StackBlitz frame in a section of a Canvas page. Each
 * event names the panel's variant (`embed`, `phone` or `tab`, or `link` and
 * `link-phone` while the frame is off), the demo's repository, and its
 * `view` when the event happened: `section`, in its place on the page, or
 * `overlay`, lifted over the page. Nothing about the reader is sent.
 */

/** Where a link to the demo on StackBlitz was, as the `placement` parameter reports it. */
export const TRY_DEMO_PLACEMENTS = ['poster', 'running', 'failed', 'footer', 'toolbar']

/** Why a demo did not start, as the `reason` parameter reports it. */
export const TRY_DEMO_REASONS = ['timeout', 'isolation']

/** Where the demo was, as the `view` parameter reports it. */
export const TRY_DEMO_VIEWS = ['section', 'wide', 'overlay']

/**
 * The parameters every demo event has.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {{ variant: string, demo: string, view: string }} The parameters.
 */
const tryDemo = ({ variant, demo, view }) => ({
  variant: String(variant || 'embed'),
  demo: String(demo || ''),
  view: TRY_DEMO_VIEWS.includes(view) ? view : 'section',
})

/**
 * Whole seconds between two times.
 *
 * @param {number} ms - Milliseconds.
 * @returns {number} The seconds, rounded, never below zero.
 */
const seconds = (ms) => Math.max(0, Math.round((Number(ms) || 0) / 1000))

/**
 * Build the event for Expand, which widens a started demo in the page again.
 * The widening that Start makes is reported by start_try_demo.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const expandTryDemoEvent = (context) => ['expand_try_demo', tryDemo(context)]

/**
 * Build the event for closing the overlay, by its Close button, Escape or a
 * click on the dimmed page, which puts the demo back in the page, wide.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const closeTryDemoEvent = (context) => ['close_try_demo', tryDemo(context)]

/**
 * Build the event for Shrink, which puts a wide demo back in its column.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const shrinkTryDemoEvent = (context) => ['shrink_try_demo', tryDemo(context)]

/**
 * Build the event for Full window, which lifts a wide demo over the page.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const liftTryDemoEvent = (context) => ['lift_try_demo', tryDemo(context)]

/**
 * Build the event for Start, sent once a start even when it reloads the page.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const startTryDemoEvent = (context) => ['start_try_demo', tryDemo(context)]

/**
 * Build the event for a start that reloaded the page to isolate it: a reader
 * who reached the front page by client-side navigation.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const reloadTryDemoEvent = (context) => ['reload_try_demo', tryDemo(context)]

/**
 * Build the event for the frame loading.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @param {number} ms - Milliseconds from Start to the frame's load.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const loadTryDemoEvent = (context, ms) => ['load_try_demo', { ...tryDemo(context), seconds: seconds(ms) }]

/**
 * Build the event for a start that failed.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @param {string} reason - One of TRY_DEMO_REASONS.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const failTryDemoEvent = (context, reason) => [
  'fail_try_demo',
  { ...tryDemo(context), reason: TRY_DEMO_REASONS.includes(reason) ? reason : 'other' },
]

/**
 * Build the event for Stop.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @param {number} ms - Milliseconds the frame had been open.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const stopTryDemoEvent = (context, ms) => ['stop_try_demo', { ...tryDemo(context), seconds: seconds(ms) }]

/**
 * Build the event for opening the demo on StackBlitz in a new tab.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @param {string} placement - One of TRY_DEMO_PLACEMENTS.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const openTryDemoStackblitzEvent = (context, placement) => [
  'open_try_demo_stackblitz',
  { ...tryDemo(context), placement: TRY_DEMO_PLACEMENTS.includes(placement) ? placement : 'other' },
]

/**
 * Build the event for following the demo's Source link.
 *
 * @param {{ variant: string, demo: string, view: string }} context - The panel's variant, the demo's repository and its view.
 * @returns {Array} A two-element `[eventName, params]` pair.
 */
export const viewTryDemoSourceEvent = (context) => ['view_try_demo_source', tryDemo(context)]
