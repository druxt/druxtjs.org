// The StackBlitz demo: the Browser demo Canvas component, a section with the
// demo beside a heading and a link, which lifts the demo over the page. The
// StackBlitz addresses, the state machine, the editor's inputs, and what the
// panel draws in each state and view. Nothing points off the site before
// Start is pressed.
//
//   npm test

import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { load as loadYaml } from 'js-yaml'

const m = await import('../nuxt/lib/try-demo.js')
const analytics = await import('../nuxt/lib/analytics.js')

const nuxt = createRequire(new URL('../nuxt/package.json', import.meta.url))
const Vue = nuxt('vue')
const { createRenderer } = nuxt('vue-server-renderer')
const { parseComponent, compileToFunctions } = nuxt('vue-template-compiler')

Vue.config.productionTip = false
Vue.config.devtools = false
// AppLink, as a plain link: the site's own resolves a path through the router.
Vue.component('AppLink', {
  props: ['to'],
  render(h) {
    return h('a', { attrs: { href: this.to } }, this.$slots.default)
  },
})

/**
 * A single-file component, compiled for the server renderer. Its script's
 * `~/` imports are pointed at nuxt/, as Nuxt resolves them.
 *
 * @param {string} path - The component's path from the repository root.
 * @returns {Promise<object>} The component.
 */
const load = async (path) => {
  const sfc = parseComponent(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  const script = sfc.script.content.replace(
    /'~\/([^']+?)(\.js)?'/g,
    (match, path) => `'${new URL(`../nuxt/${path}.js`, import.meta.url)}'`
  )
  const { default: options } = await import(
    `data:text/javascript;charset=utf-8,${encodeURIComponent(script)}`
  )
  const { render, staticRenderFns } = compileToFunctions(sfc.template.content)
  return { ...options, render, staticRenderFns }
}

const Panel = await load('nuxt/components/app/home/TryDemoPanel.vue')
const Placed = await load('nuxt/components/app/home/TryDemo.vue')
Vue.component('AppHomeTryDemoPanel', Panel)

const props = {
  title: m.DEMO.title,
  poster: m.DEMO.poster,
  posterWide: m.DEMO.posterWide,
  embedSrc: m.embedUrl(m.DEMO),
  openHref: m.openUrl(m.DEMO),
  sourceHref: m.sourceUrl(m.DEMO),
  frameAllow: m.FRAME_ALLOW,
}

/**
 * The panel's markup in one state.
 *
 * @param {object} state - Props beyond the addresses, such as `status`.
 * @returns {Promise<string>} The HTML.
 */
const draw = (state) =>
  createRenderer().renderToString(
    new Vue({ render: (h) => h(Panel, { props: { ...props, ...state } }) })
  )

/** Every address the markup would fetch: its sources, its image sets, its stylesheets and the urls in its CSS. */
const requested = (html) => [
  ...[...html.matchAll(/\s(?:src|srcset|data)="([^"]*)"/g)].map(([, url]) => url),
  ...[...html.matchAll(/<link[^>]*href="([^"]*)"/g)].map(([, url]) => url),
  ...[...html.matchAll(/url\(["']?([^"')]*)/g)].map(([, url]) => url),
]
/** Whether an address leaves the site. */
const offSite = (url) => /^(https?:)?\/\//.test(url)
/** Every link's address and text. */
const links = (html) =>
  [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, href, text]) => [
    text.trim(),
    href.replace(/&amp;/g, '&'),
  ])
const buttons = (html) =>
  [...html.matchAll(/<button [^>]*>([^<]*)<\/button>/g)].map(([, text]) => text.trim())

describe('the StackBlitz addresses', () => {
  test('the demo embeds its branch, its file, the editor and the preview, isolated, with no address bar', () => {
    assert.equal(
      m.embedUrl(m.DEMO),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/0.x?embed=1&file=theme-umami%2Fcomponents%2Fdruxt%2Fentity%2FTeaser.vue&view=both&hideNavigation=1&corp=1'
    )
  })

  test('the frame may run isolated and use the clipboard', () => {
    assert.equal(m.FRAME_ALLOW, 'cross-origin-isolated; clipboard-read; clipboard-write')
  })

  test('a tab opens the same project, and the source is its branch on GitHub', () => {
    assert.equal(
      m.openUrl(m.DEMO),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/0.x?file=theme-umami%2Fcomponents%2Fdruxt%2Fentity%2FTeaser.vue'
    )
    assert.equal(m.sourceUrl(m.DEMO), 'https://github.com/druxt/druxt-drupal-mock-umami/tree/0.x')
  })

  test("a branch's name stays in the path, whatever is in it", () => {
    const demo = { repo: 'a/b', branch: 'feature/#123 demo?' }
    assert.equal(
      m.embedUrl(demo),
      'https://stackblitz.com/github/a/b/tree/feature/%23123%20demo%3F?embed=1&view=preview'
    )
    assert.equal(m.openUrl(demo), 'https://stackblitz.com/github/a/b/tree/feature/%23123%20demo%3F')
    assert.equal(m.sourceUrl(demo), 'https://github.com/a/b/tree/feature/%23123%20demo%3F')
  })

  test('the embed options are written as StackBlitz names them', () => {
    assert.equal(
      m.embedUrl({ repo: 'a/b', view: 'editor', hideNavigation: true, theme: 'dark' }),
      'https://stackblitz.com/github/a/b?embed=1&view=editor&hideNavigation=1&theme=dark'
    )
  })

  test('the poster is a file of the site', () => {
    assert.ok(m.DEMO.poster.startsWith('/images/'))
    assert.ok(existsSync(new URL(`../nuxt/static${m.DEMO.poster}`, import.meta.url)))
    assert.ok(existsSync(new URL(`../nuxt/static${m.DEMO.posterWide}`, import.meta.url)))
  })
})

describe('the state machine', () => {
  const start = (state, now = 1000) => m.next(state, { type: 'start', now })

  test('it starts in the section, on its poster, with no frame', () => {
    const state = m.initial()
    assert.equal(state.view, 'section')
    assert.equal(state.status, 'poster')
    assert.equal(m.framed(state), false)
    assert.deepEqual(m.VIEWS, ['section', 'overlay'])
  })

  test('start mounts the frame in the section, and the frame loading means StackBlitz has it', () => {
    const starting = start(m.initial())
    assert.equal(starting.status, 'starting')
    assert.equal(starting.view, 'section')
    assert.equal(m.framed(starting), true)
    const loaded = m.next(starting, { type: 'loaded' })
    assert.equal(loaded.status, 'loaded')
    assert.equal(loaded.view, 'section')
    assert.equal(m.framed(loaded), true)
  })

  test('a tick counts the time since the start', () => {
    const early = m.next(start(m.initial()), { type: 'tick', now: 8000 })
    assert.equal(m.elapsed(early), '0:07')
    assert.equal(m.elapsed(m.initial()), '0:00')
  })

  test('a frame that has not loaded by the timeout fails where it is, and the frame goes', () => {
    let state = start(m.initial())
    state = m.next(state, { type: 'tick', now: 1000 + m.START_TIMEOUT - 1 })
    assert.equal(state.status, 'starting')
    state = m.next(state, { type: 'tick', now: 1000 + m.START_TIMEOUT })
    assert.equal(state.status, 'failed')
    assert.equal(state.reason, 'timeout')
    assert.equal(state.view, 'section')
    assert.ok(m.REASONS.includes('timeout'))
    assert.equal(m.framed(state), false)
    // A frame that loads after giving up does not bring it back.
    assert.equal(m.next(state, { type: 'loaded' }).status, 'failed')
  })

  test('a load seen after the timeout times out, before the tick that would have', () => {
    const starting = start(m.initial())
    const late = m.next(starting, { type: 'loaded', now: 1000 + m.START_TIMEOUT + 200 })
    assert.equal(late.status, 'failed')
    assert.equal(late.reason, 'timeout')
    assert.equal(m.framed(late), false)
    // Just inside the limit, the load is taken.
    assert.equal(
      m.next(starting, { type: 'loaded', now: 1000 + m.START_TIMEOUT - 1 }).status,
      'loaded'
    )
  })

  test('a loaded demo is not timed out', () => {
    const loaded = m.next(start(m.initial()), { type: 'loaded' })
    assert.equal(m.next(loaded, { type: 'tick', now: 10 * m.START_TIMEOUT }), loaded)
  })

  test('Try again after a timeout starts it again', () => {
    const failed = m.next(start(m.initial()), { type: 'tick', now: 1000 + m.START_TIMEOUT })
    const again = start(failed, 2 * m.START_TIMEOUT)
    assert.equal(again.status, 'starting')
    assert.equal(again.reason, null)
    assert.equal(m.elapsed(again), '0:00')
  })

  test('stop goes back to the poster in the section and removes the frame', () => {
    for (const state of [start(m.initial()), m.next(start(m.initial()), { type: 'loaded' })]) {
      const stopped = m.next(state, { type: 'stop' })
      assert.equal(stopped.status, 'poster')
      assert.equal(stopped.view, 'section')
      assert.equal(m.framed(stopped), false)
    }
  })

  test('lift puts a running demo over the page, and close puts it back in the section', () => {
    const loaded = m.next(start(m.initial()), { type: 'loaded' })
    const lifted = m.next(loaded, { type: 'lift' })
    assert.equal(lifted.view, 'overlay')
    assert.equal(lifted.status, 'loaded')
    assert.equal(lifted.startedAt, loaded.startedAt)
    assert.equal(m.next(lifted, { type: 'lift' }), lifted)
    // Start again while it runs changes nothing.
    assert.equal(start(lifted, 99999), lifted)
    const closed = m.next(lifted, { type: 'close' })
    assert.equal(closed.view, 'section')
    assert.equal(closed.status, 'loaded')
    assert.equal(m.next(closed, { type: 'close' }), closed)
  })

  test('only a started demo can be lifted', () => {
    const failed = m.next(m.initial(), { type: 'fail', reason: 'isolation' })
    assert.equal(m.next(m.initial(), { type: 'lift' }).view, 'section')
    assert.equal(m.next(failed, { type: 'lift' }).view, 'section')
  })
})

describe('whether the reader is still at the panel', () => {
  test('a panel in the window, in part or whole, is in view', () => {
    assert.equal(m.inView({ top: 100, bottom: 500 }, 800), true)
    assert.equal(m.inView({ top: -300, bottom: 20 }, 800), true)
    assert.equal(m.inView({ top: 790, bottom: 1300 }, 800), true)
  })

  test('a panel scrolled past, above or below, is not', () => {
    assert.equal(m.inView({ top: -900, bottom: -200 }, 800), false)
    assert.equal(m.inView({ top: 800, bottom: 1400 }, 800), false)
  })

  test('a panel that cannot be measured counts as in view', () => {
    assert.equal(m.inView(undefined, 800), true)
  })
})

describe('what Start does', () => {
  test('an isolated page starts the frame', () => {
    assert.equal(m.startAction({ isolated: true, reloaded: false }), 'start')
    assert.equal(m.startAction({ isolated: true, reloaded: true }), 'start')
  })

  test('a page that is not isolated reloads, once', () => {
    assert.equal(m.startAction({ isolated: false, reloaded: false }), 'reload')
  })

  test('a page still not isolated after its reload fails, and does not reload again', () => {
    assert.equal(m.startAction({ isolated: false, reloaded: true }), 'fail')
    const failed = m.next(m.initial(), { type: 'fail', reason: 'isolation' })
    assert.equal(failed.status, 'failed')
    assert.equal(failed.reason, 'isolation')
    assert.equal(m.framed(failed), false)
    assert.ok(m.REASONS.includes('isolation'))
  })

  test('a page the server never isolates fails at once, and does not reload', () => {
    assert.equal(m.startAction({ isolated: false, reloaded: false, isolable: false }), 'fail')
    assert.equal(m.startAction({ isolated: true, reloaded: false, isolable: false }), 'start')
  })

  test('the front page and the examples page are isolated by the server, and no other page', () => {
    assert.equal(m.isolable('/'), true)
    assert.equal(m.isolable('/examples'), true)
    for (const path of ['/mcp', '/home', '/playground', '/examples/umami', ''])
      assert.equal(m.isolable(path), false)
  })

  test('the panel keeps the Start across the reload, naming its demo, and takes it back once', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemo.vue', import.meta.url),
      'utf8'
    )
    assert.match(
      source,
      /sessionStorage\.setItem\(\s*START_KEY,\s*keptStart\(this\.demoProject, Date\.now\(\), this\.demoPlace\(\), window\.location\.pathname\)\s*\)/
    )
    // The reload keeps the query, so a live render stays a live render.
    assert.match(source, /window\.location\.assign\(path \+ \(window\.location\.search \|\| ''\)\)/)
    // The key is removed before the reloaded page decides.
    assert.match(
      source,
      /if \(action === 'leave'\) return false\s*\n\s*window\.sessionStorage\.removeItem\(START_KEY\)/
    )
    assert.equal(m.startValue(m.DEMO), 'druxt/druxt-drupal-mock-umami#0.x')
    assert.equal(m.keptStart(m.DEMO, 5), 'druxt/druxt-drupal-mock-umami#0.x~0~/@5')
    assert.equal(m.keptStart(m.DEMO, 5, 1), 'druxt/druxt-drupal-mock-umami#0.x~1~/@5')
    assert.equal(m.keptStart(m.DEMO, 5, 0, '/demo'), 'druxt/druxt-drupal-mock-umami#0.x~0~/demo@5')
  })

  test('a kept Start is taken by its own demo while it is recent, and dropped once it is old', () => {
    const now = 1000000
    const other = { repo: 'druxt/quickstart' }
    assert.equal(m.keptStartAction(null, m.DEMO, now), 'leave')
    assert.equal(m.keptStartAction(m.keptStart(m.DEMO, now - 2000), m.DEMO, now), 'take')
    assert.equal(m.keptStartAction(m.keptStart(other, now - 2000), m.DEMO, now), 'leave')
    // A reload that was cancelled leaves its Start behind.
    assert.equal(m.keptStartAction(m.keptStart(m.DEMO, now - m.START_KEEP_MS), m.DEMO, now), 'drop')
    assert.equal(m.keptStartAction(m.keptStart(other, now - m.START_KEEP_MS), m.DEMO, now), 'drop')
    assert.equal(m.keptStartAction(m.keptStart(m.DEMO, now + 5000), m.DEMO, now), 'drop')
    // Two panels of one demo: the Start belongs to the place it names.
    assert.equal(m.keptStartAction(m.keptStart(m.DEMO, now - 2000, 1), m.DEMO, now), 'leave')
    assert.equal(m.keptStartAction(m.keptStart(m.DEMO, now - 2000, 1), m.DEMO, now, 1), 'take')
    // A Start kept on one page is left alone by the same demo on another.
    assert.equal(
      m.keptStartAction(m.keptStart(m.DEMO, now - 2000, 0, '/'), m.DEMO, now, 0, '/demo'),
      'leave'
    )
    assert.equal(
      m.keptStartAction(m.keptStart(m.DEMO, now - 2000, 0, '/demo'), m.DEMO, now, 0, '/demo'),
      'take'
    )
    // A value with no time, as an older page wrote it.
    assert.equal(m.keptStartAction(m.startValue(m.DEMO), m.DEMO, now), 'drop')
  })
})

describe('how the demo is offered', () => {
  const chromium = {
    userAgentData: { brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }] },
  }
  /** A window with a viewport width and a navigator. */
  const win = (width, navigator) => ({
    navigator,
    matchMedia: (query) => ({ matches: width <= Number(query.match(/max-width: (\d+)px/)[1]) }),
  })

  // The frame is off on the site, and its path is tested with it on.
  const on = { embed: true }

  test('the frame is on for the site', () => {
    assert.equal(m.DEMO.embed, true)
    assert.equal(m.variant(m.capabilities(win(1280, chromium))), 'embed')
  })

  test('with the frame off, every browser at every width gets the link alone', () => {
    const off = { embed: false }
    for (const width of [1280, 390])
      for (const navigator of [chromium, {}])
        assert.equal(
          m.variant(m.capabilities(win(width, navigator)), off),
          width < m.NARROW_WIDTH ? 'link-phone' : 'link'
        )
    assert.equal(m.variant(undefined, off), 'link')
  })

  test('with the frame on, Chromium on a computer embeds it', () => {
    assert.deepEqual(m.capabilities(win(1280, chromium)), { narrow: false, embeddable: true })
    assert.equal(m.variant(m.capabilities(win(1280, chromium)), on), 'embed')
  })

  test('with the frame on, a browser StackBlitz cannot embed in gets a link to a tab, not an error', () => {
    const firefox = m.capabilities(win(1280, {}))
    assert.deepEqual(firefox, { narrow: false, embeddable: false })
    assert.equal(m.variant(firefox, on), 'tab')
  })

  test('with the frame on, a phone gets the phone link, whatever its browser', () => {
    assert.equal(m.variant(m.capabilities(win(390, chromium)), on), 'phone')
    assert.equal(m.variant(m.capabilities(win(390, {})), on), 'phone')
    assert.equal(m.variant(m.capabilities(win(m.NARROW_WIDTH, chromium)), on), 'embed')
  })

  test('with nothing to read, as on the server, nothing is embeddable', () => {
    assert.deepEqual(m.capabilities(undefined), { narrow: false, embeddable: false })
    assert.equal(m.variant(undefined, on), 'tab')
  })

  test('the page renders one variant until mount, so hydration agrees', () => {
    assert.equal(Placed.data().demoVariant, m.DEMO.embed ? 'embed' : 'link')
    assert.match(Placed.mounted.toString(), /variant\(capabilities\(window\)\)/)
  })
})

describe('the page before Start is pressed', () => {
  test('the section requests nothing off the site', async () => {
    const html = await createRenderer().renderToString(new Vue({ render: (h) => h(Placed) }))
    assert.doesNotMatch(html, /<iframe/)
    assert.deepEqual(requested(html).filter(offSite), [])
  })

  for (const variant of m.VARIANTS) {
    test(`the ${variant} poster has no frame, and its only image is the site's own`, async () => {
      const html = await draw({ status: 'poster', variant })
      assert.doesNotMatch(html, /<iframe|<script|<link/)
      assert.deepEqual(requested(html), [m.DEMO.posterWide, m.DEMO.poster])
      // The wide picture is for a wide window alone.
      assert.match(html, /<source srcset="[^"]*-wide\.webp" media="\(min-width: 1024px\)"/)
    })
  }
})

describe('the panel with the frame off', () => {
  for (const variant of ['link', 'link-phone']) {
    test(`${variant}: a link to the demo in a new tab, the source, and no state`, async () => {
      const html = await draw({ status: 'poster', variant })
      assert.match(html, /Umami demo · a Druxt site on a mock Drupal/)
      assert.match(html, /A whole Druxt site, running in your browser/)
      assert.match(
        html,
        /It opens in StackBlitz in a new tab\. The first start takes about two minutes, and nothing is installed on your machine\./
      )
      assert.deepEqual(links(html), [
        ['Open the demo', m.openUrl(m.DEMO)],
        ['Source', m.sourceUrl(m.DEMO)],
      ])
      for (const tag of html.match(/<a [^>]*>/g))
        assert.match(tag, /target="_blank" rel="noopener"/)
      assert.match(html.match(/<a [^>]*>/)[0], /class="btn btn-primary"/)
      assert.deepEqual(buttons(html), [])
      assert.doesNotMatch(html, /role="status"|Not started|Open in StackBlitz|<iframe/)
      assert.equal(/It works best on a computer\./.test(html), variant === 'link-phone')
    })
  }
})

describe("each state's text and links", () => {
  test('the header names the demo, and the state is announced', async () => {
    const html = await draw({ status: 'poster' })
    assert.match(html, /Umami demo · a Druxt site on a mock Drupal/)
    assert.match(html, /<span role="status"[^>]*>Not started<\/span>/)
  })

  test('the poster offers Start, StackBlitz in a tab and the source', async () => {
    const html = await draw({ status: 'poster' })
    assert.match(html, /A whole Druxt site, running in this tab/)
    assert.match(
      html,
      /The first start takes about two minutes\. Nothing is installed on your machine\./
    )
    assert.deepEqual(buttons(html), ['Start the demo'])
    assert.deepEqual(links(html), [
      ['Open in StackBlitz', m.openUrl(m.DEMO)],
      ['Source', m.sourceUrl(m.DEMO)],
    ])
    for (const tag of html.match(/<a [^>]*>/g)) assert.match(tag, /target="_blank" rel="noopener"/)
  })

  for (const [variant, note] of [
    ['phone', /The full demo takes about two minutes to start, and works best on a computer\./],
    [
      'tab',
      /The demo opens in StackBlitz in a new tab\. The first start takes about two minutes\./,
    ],
  ]) {
    test(`the ${variant} poster links to StackBlitz in a new tab in place of Start`, async () => {
      const html = await draw({ status: 'poster', variant })
      assert.deepEqual(buttons(html), [])
      assert.deepEqual(links(html)[0], ['Open the demo in StackBlitz', m.openUrl(m.DEMO)])
      assert.match(html.match(/<a [^>]*>/)[0], /target="_blank" rel="noopener"/)
      assert.match(html, note)
      assert.doesNotMatch(html, /could not start/i)
    })
  }

  test('starting, the frame loads under the poster, with the time so far and Stop', async () => {
    const html = await draw({ status: 'starting', elapsed: '0:12' })
    assert.match(html, /<span role="status"[^>]*>Starting<\/span>/)
    assert.match(html, /Starting the demo <span[^>]*>0:12<\/span>/)
    assert.deepEqual(buttons(html), ['Full window', 'Stop'])
    assert.match(
      html,
      /<iframe src="https:\/\/stackblitz\.com\/github\/druxt\/druxt-drupal-mock-umami\/tree\/0\.x\?embed=1[^"]*&amp;corp=1" allow="cross-origin-isolated; clipboard-read; clipboard-write"/
    )
    // Covered by the poster, the frame takes no focus and no Tab.
    assert.match(html, /<iframe[^>]* inert="/)
    // StackBlitz is sent no cookies, as from a private window.
    assert.match(html, /<iframe[^>]* credentialless[ =>]/)
  })

  test('loaded, the frame fills the panel and says StackBlitz is starting it, not that it runs', async () => {
    const html = await draw({ status: 'loaded', view: 'overlay' })
    assert.match(html, /<span role="status"[^>]*>Open in StackBlitz<\/span>/)
    assert.match(
      html,
      /The demo runs below in StackBlitz\. Its first start takes about two minutes\./
    )
    assert.doesNotMatch(html, /Running/)
    assert.match(
      html,
      /<iframe[^>]* title="Umami demo · a Druxt site on a mock Drupal, on StackBlitz"/
    )
    assert.doesNotMatch(html, /umami-demo-poster/)
    assert.doesNotMatch(html, /<iframe[^>]* inert/)
    assert.deepEqual(links(html), [['Open in a new tab', m.openUrl(m.DEMO)]])
    assert.deepEqual(buttons(html), ['Stop', 'Close'])
  })

  for (const [reason, why] of [
    ['timeout', /did not load within a minute/],
    ['isolation', /StackBlitz runs the demo only in a page kept apart from other sites/],
  ]) {
    test(`could not start (${reason}) says why, with Try again, a new tab and Run it locally`, async () => {
      const html = await draw({ status: 'failed', reason })
      assert.match(html, /<span role="status"[^>]*>Could not start<\/span>/)
      assert.match(html, /The demo could not start in this browser/)
      assert.match(html, why)
      assert.doesNotMatch(html, /<iframe/)
      assert.deepEqual(buttons(html), ['Try again'])
      assert.deepEqual(links(html).slice(0, 2), [
        ['Open in a new tab', m.openUrl(m.DEMO)],
        ['Run it locally', '/tutorials/getting-started'],
      ])
    })
  }
})

describe('the analytics events', () => {
  const a = analytics
  const context = { variant: 'embed', demo: m.DEMO.repo, view: 'section' }

  test('each builder names its event and reports the variant, the demo and the view', () => {
    const base = { variant: 'embed', demo: 'druxt/druxt-drupal-mock-umami', view: 'section' }
    assert.deepEqual(a.liftTryDemoEvent(context), ['lift_try_demo', base])
    assert.deepEqual(a.closeTryDemoEvent({ ...context, view: 'overlay' }), [
      'close_try_demo',
      { ...base, view: 'overlay' },
    ])
    assert.deepEqual(a.startTryDemoEvent(context), ['start_try_demo', base])
    assert.deepEqual(a.reloadTryDemoEvent(context), ['reload_try_demo', base])
    assert.deepEqual(a.loadTryDemoEvent(context, 41600), [
      'load_try_demo',
      { ...base, seconds: 42 },
    ])
    assert.deepEqual(a.failTryDemoEvent(context, 'timeout'), [
      'fail_try_demo',
      { ...base, reason: 'timeout' },
    ])
    assert.deepEqual(a.failTryDemoEvent(context, 'isolation')[1].reason, 'isolation')
    assert.deepEqual(a.stopTryDemoEvent(context, 125400), [
      'stop_try_demo',
      { ...base, seconds: 125 },
    ])
    for (const placement of ['poster', 'running', 'failed', 'footer', 'toolbar'])
      assert.deepEqual(a.openTryDemoStackblitzEvent(context, placement), [
        'open_try_demo_stackblitz',
        { ...base, placement },
      ])
    assert.deepEqual(a.viewTryDemoSourceEvent(context), ['view_try_demo_source', base])
  })

  test('no parameter carries free text', () => {
    assert.equal(a.failTryDemoEvent(context, 'reader typed this')[1].reason, 'other')
    assert.equal(a.openTryDemoStackblitzEvent(context, 'https://x')[1].placement, 'other')
    assert.equal(a.stopTryDemoEvent(context, -5)[1].seconds, 0)
    assert.equal(a.loadTryDemoEvent(context, undefined)[1].seconds, 0)
    assert.equal(a.startTryDemoEvent({ ...context, view: 'fullscreen' })[1].view, 'section')
  })
})

describe('the panel sends each interaction through $track', () => {
  let tracked
  let assigned
  let stored
  // Every panel a test makes, destroyed after it: a panel left starting
  // keeps its clock's timer, which holds the test run open.
  const made = []
  const page = (isolated, path = '/', search = '') => {
    stored = {}
    assigned = []
    globalThis.window = {
      crossOriginIsolated: isolated,
      location: { pathname: path, search, assign: (to) => assigned.push(to) },
      sessionStorage: {
        getItem: (key) => (key in stored ? stored[key] : null),
        setItem: (key, value) => (stored[key] = value),
        removeItem: (key) => delete stored[key],
      },
    }
  }
  const component = (propsData) => {
    tracked = []
    const Tracked = Vue.extend(Placed)
    Tracked.prototype.$track = (name, params) => tracked.push([name, params])
    const vm = new Tracked({ propsData })
    made.push(vm)
    return vm
  }
  const names = () => tracked.map(([name]) => name)
  const views = () => tracked.map(([, params]) => params.view)
  const base = { variant: 'embed', demo: m.DEMO.repo }
  const now = Date.now
  afterEach(() => {
    made.splice(0).forEach((vm) => vm.$destroy())
    delete globalThis.window
    Date.now = now
  })

  test('an isolated page: Start, then the frame loading, Full window, Close and Stop', () => {
    page(true)
    // A clock the test moves, so a slow run measures the same seconds.
    let clock = 1000000
    Date.now = () => clock
    const vm = component()
    vm.startDemo()
    assert.equal(vm.demo.status, 'starting')
    assert.equal(vm.demo.view, 'section')
    clock += 12000
    vm.send({ type: 'loaded' })
    vm.liftDemo()
    assert.equal(vm.demo.view, 'overlay')
    vm.closeOverlay()
    assert.equal(vm.demo.view, 'section')
    assert.equal(vm.demo.status, 'loaded')
    clock += 60000
    vm.stopDemo()
    assert.equal(vm.demo.view, 'section')
    assert.deepEqual(names(), [
      'start_try_demo',
      'load_try_demo',
      'lift_try_demo',
      'close_try_demo',
      'stop_try_demo',
    ])
    assert.deepEqual(views(), ['section', 'section', 'section', 'overlay', 'section'])
    assert.equal(tracked[1][1].seconds, 12)
    assert.equal(tracked[4][1].seconds, 72)
    assert.deepEqual(assigned, [])
  })

  test("the frame's timeout and its times run on the page's monotonic clock, not the wall clock", () => {
    page(true)
    let mono = 5000
    globalThis.window.performance = { now: () => mono }
    let wall = 1000000
    Date.now = () => wall
    const vm = component()
    vm.startDemo()
    // The system clock jumps a minute and more: the start has not timed out.
    wall += 65000
    vm.tick()
    assert.equal(vm.demo.status, 'starting')
    mono += 12000
    vm.send({ type: 'loaded' })
    wall -= 3600000
    mono += 30000
    vm.stopDemo()
    assert.deepEqual(names(), ['start_try_demo', 'load_try_demo', 'stop_try_demo'])
    assert.equal(tracked[1][1].seconds, 12)
    assert.equal(tracked[2][1].seconds, 42)
  })

  test('a start times out when a minute has passed on the monotonic clock', () => {
    page(true)
    let mono = 5000
    globalThis.window.performance = { now: () => mono }
    const vm = component()
    vm.startDemo()
    mono += m.START_TIMEOUT
    vm.tick()
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'timeout')
  })

  test('each move is sent only when it moves the demo', () => {
    page(true)
    const vm = component()
    vm.closeOverlay()
    vm.liftDemo()
    assert.deepEqual(tracked, [])
    vm.startDemo()
    vm.closeOverlay()
    vm.liftDemo()
    vm.liftDemo()
    vm.closeOverlay()
    vm.closeOverlay()
    assert.deepEqual(names(), ['start_try_demo', 'lift_try_demo', 'close_try_demo'])
  })

  test('a page that is not isolated reloads and sends nothing yet, so the Start is not counted twice', () => {
    page(false)
    const vm = component()
    vm.startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.equal(m.keptStartAction(stored[m.START_KEY], m.DEMO, Date.now()), 'take')
    assert.deepEqual(tracked, [])
    assert.equal(vm.demo.view, 'section')
  })

  test('with no session storage, the reload is tried once and a second Start fails with the link', () => {
    page(false)
    globalThis.window.sessionStorage.setItem = () => {
      throw new Error('denied')
    }
    component().startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.equal(globalThis.window.name, m.RELOADED_NAME)
    // The reloaded page, still not isolated: the same window, a new panel.
    const vm = component()
    vm.takeReloadMark()
    // The mark is cleared as the page opens, so no later page reads it.
    assert.equal(globalThis.window.name, '')
    assert.equal(vm.resumeStart(), false)
    vm.startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'isolation')
    // The reload that happened is counted with the Start, once.
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo', 'fail_try_demo'])
    // Try again on the same page: the reload has been tried, so it fails
    // again with the link, and the reload is not counted a second time.
    vm.startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.equal(vm.demo.reason, 'isolation')
    assert.deepEqual(names(), [
      'start_try_demo',
      'reload_try_demo',
      'fail_try_demo',
      'start_try_demo',
      'fail_try_demo',
    ])
  })

  test('a Start carried on after the reload, on a page still not isolated, does not reload again on Try again', () => {
    page(false)
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now())
    const vm = component()
    assert.equal(vm.resumeStart(), true)
    assert.equal(vm.demo.reason, 'isolation')
    vm.startDemo()
    assert.deepEqual(assigned, [])
    assert.equal(vm.demo.reason, 'isolation')
    assert.deepEqual(names(), [
      'start_try_demo',
      'reload_try_demo',
      'fail_try_demo',
      'start_try_demo',
      'fail_try_demo',
    ])
  })

  test('with no session storage, the reload belongs to the page, whichever panel takes its mark', () => {
    page(false)
    globalThis.window.name = m.RELOADED_NAME
    // The first panel to open takes the mark; the reader presses Start in the second.
    const first = component()
    first.takeReloadMark()
    const second = component()
    second.takeReloadMark()
    second.startDemo()
    assert.deepEqual(assigned, [])
    assert.equal(second.demo.reason, 'isolation')
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo', 'fail_try_demo'])
  })

  test('a mark left on the window is not read by a page that did not open with it', () => {
    page(false)
    const vm = component()
    vm.takeReloadMark()
    globalThis.window.name = m.RELOADED_NAME
    vm.startDemo()
    // A reload can still isolate this page, so Start reloads it.
    assert.deepEqual(assigned, ['/'])
  })

  test('with no session storage, the reloaded page starts the demo once it is isolated', () => {
    page(true)
    globalThis.window.name = m.RELOADED_NAME
    const vm = component()
    vm.takeReloadMark()
    vm.startDemo()
    assert.equal(vm.demo.status, 'starting')
    assert.equal(globalThis.window.name, '')
    assert.deepEqual(assigned, [])
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo'])
  })

  test("a running frame's events keep the variant it started as", () => {
    page(true)
    const vm = component()
    vm.startDemo()
    // The window narrowed while the frame was opening.
    vm.demoVariant = 'phone'
    vm.send({ type: 'loaded' })
    vm.stopDemo()
    assert.deepEqual(
      tracked.map(([, params]) => params.variant),
      ['embed', 'embed', 'embed']
    )
    // Stopped, the panel is what the window is now offered.
    assert.equal(vm.demoContext.variant, 'phone')
  })

  test('a frame that times out after the window narrowed reports the variant it started as', () => {
    page(true)
    const vm = component()
    vm.startDemo()
    vm.demoVariant = 'phone'
    vm.send({ type: 'tick', now: vm.demo.startedAt + m.START_TIMEOUT })
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'timeout')
    assert.deepEqual(names(), ['start_try_demo', 'fail_try_demo'])
    assert.deepEqual(
      tracked.map(([, params]) => params.variant),
      ['embed', 'embed']
    )
    // Failed, the panel is what the window is now offered.
    assert.equal(vm.demoContext.variant, 'phone')
  })

  test('the reload keeps the query of the page Start was pressed on', () => {
    page(false, '/', '?live=1')
    component().startDemo()
    assert.deepEqual(assigned, ['/?live=1'])
  })

  test('a browser that keeps no session storage still reloads, for a Start pressed again there', () => {
    page(false)
    globalThis.window.sessionStorage.setItem = () => {
      throw new Error('denied')
    }
    const vm = component()
    vm.startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.deepEqual(tracked, [])
    assert.equal(vm.demo.status, 'poster')
  })

  test('on a page the server never isolates, Start fails at once in the section, with no reload', () => {
    page(false, '/mcp')
    const vm = component()
    vm.startDemo()
    assert.deepEqual(assigned, [])
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'isolation')
    assert.equal(vm.demo.view, 'section')
    assert.deepEqual(names(), ['start_try_demo', 'fail_try_demo'])
    assert.equal(tracked[1][1].reason, 'isolation')
  })

  test("a Start kept for another demo is left for that demo's panel", () => {
    page(true)
    const kept = m.keptStart({ repo: 'druxt/other', branch: 'main' }, Date.now())
    stored[m.START_KEY] = kept
    const vm = component()
    assert.equal(vm.takeStart(), false)
    assert.equal(stored[m.START_KEY], kept)
    const other = component({ repository: 'druxt/other', branch: 'main' })
    assert.equal(other.takeStart(), true)
    assert.deepEqual(stored, {})
  })

  test('of two panels of one demo, the one the reader started carries on after the reload', () => {
    page(false)
    const first = component()
    const second = component()
    first.demoPlace = () => 0
    second.demoPlace = () => 1
    second.startDemo()
    const kept = stored[m.START_KEY]
    page(true)
    stored[m.START_KEY] = kept
    assert.equal(first.resumeStart(), false)
    assert.equal(first.demo.status, 'poster')
    assert.equal(second.resumeStart(), true)
    assert.equal(second.demo.status, 'starting')
    assert.deepEqual(stored, {})
  })

  test("the events name the editor's repository", () => {
    page(true)
    const vm = component({ repository: 'druxt/other', branch: 'main' })
    vm.startDemo()
    assert.deepEqual(tracked, [
      ['start_try_demo', { variant: 'embed', demo: 'druxt/other', view: 'section' }],
    ])
  })

  test('the reloaded page sends the Start and the reload, once, and fails if still not isolated', () => {
    page(true)
    let vm = component()
    vm.startDemo(true)
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo'])
    assert.equal(vm.demo.status, 'starting')
    assert.equal(vm.demo.view, 'section')

    page(false)
    vm = component()
    vm.startDemo(true)
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo', 'fail_try_demo'])
    assert.equal(tracked[2][1].reason, 'isolation')
    assert.deepEqual(assigned, [])
  })

  test('the reloaded page takes the kept Start on mount and carries it on', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemo.vue', import.meta.url),
      'utf8'
    )
    assert.match(source, /mounted\(\) \{[\s\S]*?if \(this\.resumeStart\(\)\)/)
    page(true)
    const vm = component()
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now())
    assert.equal(vm.resumeStart(), true)
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'starting')
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo'])
    assert.equal(vm.resumeStart(), false)
  })

  test('a Start left by a reload that never finished is forgotten, and starts nothing', () => {
    page(true)
    const vm = component()
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now() - m.START_KEEP_MS - 1)
    assert.equal(vm.resumeStart(), false)
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'poster')
    assert.deepEqual(tracked, [])
  })

  test('a visit soon after a reload that was cancelled carries on the Start the reader pressed', () => {
    // The Start is tied to its reload by time alone. Within the limit, a
    // fresh visit is taken for the reload, and the reader gets the demo
    // they asked for a moment before.
    page(true)
    const vm = component()
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now() - m.START_KEEP_MS + 5000)
    assert.equal(vm.resumeStart(), true)
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'starting')
  })

  test('a window too narrow for the frame after the reload drops the kept Start', () => {
    page(true)
    const vm = component()
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now())
    vm.demoVariant = 'phone'
    assert.equal(vm.resumeStart(), false)
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'poster')
    assert.deepEqual(tracked, [])
  })

  test('a reload that left the page narrow and not isolated is not tried again when the window widens', () => {
    page(false)
    const vm = component()
    stored[m.START_KEY] = m.keptStart(m.DEMO, Date.now())
    vm.demoVariant = 'phone'
    assert.equal(vm.resumeStart(), false)
    vm.demoVariant = 'embed'
    vm.startDemo()
    assert.deepEqual(assigned, [])
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'isolation')
  })

  test('Full window moves focus to Close, and closing puts it back on Full window', async () => {
    // A document with focus and nothing else: each control takes focus when
    // asked, and the test reads where it is.
    const control = (name) => ({
      name,
      isConnected: true,
      getClientRects: () => [{}],
      focus() {
        globalThis.document.activeElement = this
      },
    })
    const lift = control('Full window')
    const close = control('Close')
    globalThis.document = {
      activeElement: lift,
      body: control('body'),
      documentElement: { style: {} },
      addEventListener() {},
      removeEventListener() {},
    }
    try {
      page(true)
      const vm = component()
      vm.$refs.panel = { $refs: { lift, close }, $el: { offsetHeight: 0 } }
      vm.lift()
      await Vue.nextTick()
      assert.equal(globalThis.document.activeElement.name, 'Close')
      vm.lower()
      await Vue.nextTick()
      assert.equal(globalThis.document.activeElement.name, 'Full window')

      // An opener that is gone, as Start is once the demo runs, sends focus
      // to Full window, and so does the body after the reload.
      for (const opener of [
        { ...control('Start'), isConnected: false },
        globalThis.document.body,
      ]) {
        globalThis.document.activeElement = opener
        vm.lift()
        await Vue.nextTick()
        vm.lower()
        await Vue.nextTick()
        assert.equal(globalThis.document.activeElement.name, 'Full window', opener.name)
      }
    } finally {
      delete globalThis.document
    }
  })

  test('Try again in a window that became too narrow goes back to the poster, with no new frame', () => {
    page(true)
    const vm = component()
    vm.startDemo()
    vm.send({ type: 'fail', reason: 'timeout' })
    tracked.length = 0
    vm.demoVariant = 'phone'
    vm.startDemo()
    assert.equal(vm.demo.status, 'poster')
    assert.equal(m.framed(vm.demo), false)
    assert.deepEqual(tracked, [])
  })

  test('each Start a page refuses is sent as a failure', () => {
    page(true, '/mcp')
    globalThis.window.crossOriginIsolated = false
    const vm = component()
    vm.startDemo()
    vm.startDemo()
    assert.deepEqual(names(), [
      'start_try_demo',
      'fail_try_demo',
      'start_try_demo',
      'fail_try_demo',
    ])
  })

  test('another repository or branch under a started demo puts it back on its poster', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemo.vue', import.meta.url),
      'utf8'
    )
    assert.match(source, /'demoLinks\.embed'\(\) \{\s*this\.resetDemo\(\)/)
    page(true)
    const vm = component()
    vm.resetDemo()
    assert.deepEqual(tracked, [])
    vm.startDemo()
    vm.send({ type: 'loaded' })
    vm.resetDemo()
    assert.equal(vm.demo.status, 'poster')
    assert.equal(vm.demo.startedAt, null)
    vm.send({ type: 'fail', reason: 'isolation' })
    vm.resetDemo()
    assert.equal(vm.demo.status, 'poster')
  })

  test('a timeout is sent as a failure, once', () => {
    page(true)
    const vm = component()
    vm.startDemo()
    vm.send({ type: 'tick', now: vm.demo.startedAt + m.START_TIMEOUT })
    vm.send({ type: 'tick', now: vm.demo.startedAt + 2 * m.START_TIMEOUT })
    assert.deepEqual(names(), ['start_try_demo', 'fail_try_demo'])
    assert.equal(tracked[1][1].reason, 'timeout')
    assert.equal(tracked[1][1].view, 'section')
  })

  test('the links to StackBlitz and to the source', () => {
    page(true)
    const vm = component()
    vm.trackStackblitz('failed')
    vm.trackSource()
    assert.deepEqual(tracked, [
      ['open_try_demo_stackblitz', { ...base, view: 'section', placement: 'failed' }],
      ['view_try_demo_source', { ...base, view: 'section' }],
    ])
  })

  test('every link in the panel says where it was', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemoPanel.vue', import.meta.url),
      'utf8'
    )
    const anchors = source.match(/<a [^>]*>[^<]*<\/a>/g)
    for (const anchor of anchors)
      assert.match(
        anchor,
        /@click="\$emit\('(open-stackblitz', '(poster|running|failed|footer|toolbar)'|source)'?\)"/,
        anchor
      )
    const placements = anchors
      .map((x) => (x.match(/'open-stackblitz', '(\w+)'/) || [])[1])
      .filter(Boolean)
    assert.deepEqual([...new Set(placements)].sort(), [
      'failed',
      'footer',
      'poster',
      'running',
      'toolbar',
    ])
  })
})

describe('the two views', () => {
  /** The panel's virtual tree in a state, as Vue patches it. */
  const tree = (state) => new (Vue.extend(Panel))({ propsData: { ...props, ...state } })._render()

  /** The positions, from the panel's root, of the first element with a tag. */
  const pathTo = (node, tag, path = []) => {
    if (node.tag === tag) return path
    for (const [index, child] of (node.children || []).entries()) {
      const found = pathTo(child, tag, [...path, index])
      if (found) return found
    }
    return null
  }

  for (const status of ['starting', 'loaded']) {
    test(`${status}: the frame keeps its place in the tree, so moving the panel does not reload it`, () => {
      const section = tree({ status, view: 'section' })
      const path = pathTo(section, 'iframe')
      assert.ok(path, 'the frame is drawn')
      for (const view of ['overlay']) {
        const moved = tree({ status, view })
        assert.deepEqual(pathTo(moved, 'iframe'), path)
        // Vue keeps an element when the old node and the new one at the same
        // place have the same tag, key and kind, which each of the frame's
        // ancestors has to keep.
        let a = section
        let b = moved
        for (const index of [null, ...path]) {
          if (index !== null) {
            a = a.children[index]
            b = b.children[index]
          }
          assert.equal(a.tag, b.tag)
          assert.equal(a.key, b.key)
          assert.equal(Boolean(a.isComment), Boolean(b.isComment))
          assert.equal(a.data === undefined, b.data === undefined)
          assert.equal((a.children || []).length, (b.children || []).length)
        }
        // The frame itself keeps its address and its permissions, or moving
        // the panel would navigate it.
        assert.equal(b.data.attrs.src, a.data.attrs.src)
        assert.equal(b.data.attrs.allow, a.data.attrs.allow)
      }
    })
  }

  test('the panel has a single frame', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemoPanel.vue', import.meta.url),
      'utf8'
    )
    assert.equal(source.match(/<iframe\b/g).length, 1)
  })

  test('over the page, the panel is a modal dialog named for the demo, with a toolbar', async () => {
    const html = await draw({ status: 'loaded', view: 'overlay' })
    const root = html.match(/<div [^>]*data-try-panel[^>]*>/)[0]
    assert.match(root, /role="dialog"/)
    assert.match(root, /aria-modal="true"/)
    assert.match(root, /aria-label="Umami demo · a Druxt site on a mock Drupal"/)
    assert.match(root, /class="[^"]*\bfixed\b/)
    assert.match(root, /width:96vw;height:96vh/)
    assert.match(html, /<span role="status"[^>]*>Open in StackBlitz<\/span>/)
    assert.doesNotMatch(html, />Full window</)
    // The footer's links are in the toolbar.
    assert.doesNotMatch(html, /Open in a tab<|>Source</)
  })

  test('in the section, the panel is no dialog, and a started demo is most of the window high, with Full window', async () => {
    const html = await draw({ status: 'loaded', view: 'section' })
    const root = html.match(/<div [^>]*data-try-panel[^>]*>/)[0]
    assert.doesNotMatch(root, /role=|aria-modal|\bfixed\b/)
    assert.match(html, /data-try-frame[^>]*style="[^"]*height:calc\(100vh - 15rem\)/)
    assert.deepEqual(buttons(html), ['Full window', 'Stop'])
    assert.deepEqual(links(html), [['Open in a tab', m.openUrl(m.DEMO)]])
    assert.doesNotMatch(html, />Close</)
  })

  test("before the start and after a failed one, the panel has its poster's shape and nothing to lift", async () => {
    for (const props of [{ status: 'poster' }, { status: 'failed', reason: 'timeout' }]) {
      const html = await draw({ ...props, view: 'section' })
      assert.match(html, /data-try-frame[^>]*style="[^"]*aspect-ratio:760 \/ 560/)
      assert.doesNotMatch(html, />Full window<|>Close</)
    }
  })

  test('the demo is wider than the column of the text, under the heading and text', async () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemo.vue', import.meta.url),
      'utf8'
    )
    // The text keeps the page's column, and the demo is wider than it.
    assert.match(source, /class="w-full max-w-5xl mx-auto [^"]*" data-try-text/)
    assert.match(source, /maxWidth: 'max\(64rem, 90vw\)'/)
    assert.ok(source.indexOf('data-try-text') < source.indexOf('<AppHomeTryDemoPanel'))
  })

  test('a failed start over the page keeps its own links and has Close', async () => {
    const html = await draw({ status: 'failed', reason: 'timeout', view: 'overlay' })
    assert.deepEqual(buttons(html), ['Close', 'Try again'])
    assert.deepEqual(links(html).slice(0, 2), [
      ['Open in a new tab', m.openUrl(m.DEMO)],
      ['Run it locally', '/tutorials/getting-started'],
    ])
  })

  test('the section holds the dialog to its rules while it is over the page', () => {
    const source = readFileSync(
      new URL('../nuxt/components/app/home/TryDemo.vue', import.meta.url),
      'utf8'
    )
    // The page behind does not scroll.
    assert.match(source, /document\.documentElement\.style\.overflow = 'hidden'/)
    // Escape closes it, and Tab goes round inside it.
    assert.match(source, /event\.key === 'Escape'[\s\S]*?this\.closeOverlay\(\)/)
    // The layout's search shortcuts do not reach it from under the overlay.
    assert.match(
      source,
      /event\.key\.toLowerCase\(\) === 'k'\) \|\| event\.key === '\/'[\s\S]*?event\.stopPropagation\(\)/
    )
    assert.match(source, /event\.key !== 'Tab'/)
    assert.match(source, /addEventListener\('focusin', this\.onFocusin\)/)
    assert.match(source, /removeEventListener\('keydown', this\.onKeydown\)/)
    // The dimmed page closes it.
    assert.match(source, /v-show="overlay"[^>]*@click="closeOverlay"/)
  })
})

describe("the editor's inputs", () => {
  test('no inputs is the Umami demo', () => {
    assert.deepEqual(m.demoFor(), m.DEMO)
    assert.deepEqual(m.demoFor({}), m.DEMO)
  })

  test("the inputs' examples are the Umami demo", () => {
    assert.deepEqual(m.demoFor({ repo: 'druxt/druxt-drupal-mock-umami', branch: '0.x' }), m.DEMO)
  })

  test('the Umami repository is the Umami demo however its name is cased', () => {
    assert.deepEqual(m.demoFor({ repo: 'Druxt/Druxt-Drupal-Mock-Umami' }), m.DEMO)
    assert.equal(
      m.demoFor({ repo: 'DRUXT/druxt-drupal-mock-umami', branch: 'develop' }).branch,
      'develop'
    )
  })

  test('the Umami repository on another branch keeps its poster and file', () => {
    const demo = m.demoFor({ repo: ' druxt/druxt-drupal-mock-umami ', branch: ' develop ' })
    assert.equal(demo.branch, 'develop')
    assert.equal(demo.poster, m.DEMO.poster)
    assert.equal(
      m.embedUrl(demo),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/develop?embed=1&file=theme-umami%2Fcomponents%2Fdruxt%2Fentity%2FTeaser.vue&view=both&hideNavigation=1&corp=1'
    )
  })

  test('another repository has no poster image or file, and is named by its repository', () => {
    const demo = m.demoFor({ repo: 'druxt/quickstart' })
    assert.equal(demo.title, 'druxt/quickstart')
    assert.equal(demo.poster, '')
    assert.equal(demo.branch, undefined)
    assert.equal(
      m.embedUrl(demo),
      'https://stackblitz.com/github/druxt/quickstart?embed=1&view=both&hideNavigation=1&corp=1'
    )
    assert.equal(m.sourceUrl(demo), 'https://github.com/druxt/quickstart')
  })

  test('a branch with no repository is the Umami demo on that branch', () => {
    for (const repo of [undefined, '', '  ']) {
      const demo = m.demoFor({ repo, branch: 'develop' })
      assert.deepEqual(demo, { ...m.DEMO, branch: 'develop' })
    }
  })

  test('a repository not written as owner/name is the Umami demo on its own branch', () => {
    for (const repo of ['umami', 'https://github.com/druxt/x', 'a/b/c', 'a b/c'])
      assert.deepEqual(m.demoFor({ repo, branch: 'main' }), m.DEMO, repo)
  })

  test('a repository with a . or .. part is the Umami demo on its own branch', () => {
    for (const repo of ['../..', './x', 'druxt/..', 'druxt/.', '../druxt'])
      assert.deepEqual(m.demoFor({ repo, branch: 'main' }), m.DEMO, repo)
    // A dot inside a name is a name.
    assert.equal(m.demoFor({ repo: 'druxt/example.app' }).repo, 'druxt/example.app')
  })

  test('a branch with a . or .. part, or an empty one, is not used', () => {
    for (const branch of ['..', '.', 'feature/..', '../0.x', 'feature//demo', 'feature/']) {
      const demo = m.demoFor({ repo: 'druxt/quickstart', branch })
      assert.equal(demo.branch, undefined, branch)
      assert.equal(m.sourceUrl(demo), 'https://github.com/druxt/quickstart', branch)
      assert.equal(m.demoFor({ branch }).branch, m.DEMO.branch, branch)
    }
    assert.equal(
      m.openUrl(m.demoFor({ repo: 'druxt/quickstart', branch: 'feature/demo.v2' })),
      'https://stackblitz.com/github/druxt/quickstart/tree/feature/demo.v2'
    )
  })
})

describe('a demo described in full', () => {
  const described = {
    repo: 'example-org/sample',
    branch: '1.0.x',
    file: 'components/Card.vue',
    view: 'preview',
    poster: '/images/sample.webp',
    posterWide: 'https://sample.example.org/wide.webp',
    title: 'Sample · Druxt 1.0.x',
    description: 'Sample on Druxt 1.0.x',
  }

  test('has what it was described with, and the embed options every demo has', () => {
    assert.deepEqual(m.demoFrom(described), { ...m.DEMO, ...described })
    assert.equal(
      m.embedUrl(m.demoFrom(described)),
      'https://stackblitz.com/github/example-org/sample/tree/1.0.x?embed=1&file=components%2FCard.vue&view=preview&hideNavigation=1&corp=1'
    )
  })

  test('with its repository alone, is named by it, on its own branch, with no file or poster', () => {
    assert.deepEqual(m.demoFrom({ repo: ' example-org/sample ' }), {
      ...m.DEMO,
      repo: 'example-org/sample',
      branch: undefined,
      file: undefined,
      poster: '',
      posterWide: '',
      title: 'example-org/sample',
    })
  })

  test("takes nothing from the Umami demo but the embed's options", () => {
    const umami = m.demoFrom({ repo: m.DEMO.repo, branch: '1.0.x' })
    assert.equal(umami.file, undefined)
    assert.equal(umami.poster, '')
    assert.equal(umami.posterWide, '')
    assert.equal(umami.title, m.DEMO.repo)
  })

  test('is none without a repository written as owner/name', () => {
    for (const repo of [
      undefined,
      null,
      '',
      ' ',
      7,
      'sample',
      'a/b/c',
      'example-org/..',
      './sample',
    ])
      assert.equal(m.demoFrom({ ...described, repo }), null, String(repo))
    assert.equal(m.demoFrom(), null)
    assert.equal(m.demoFrom(null), null)
  })

  test('is none on a branch that is not one, and never on another branch in its place', () => {
    for (const branch of ['..', 'a/../b', 'a//b', '/a', 7, {}])
      assert.equal(m.demoFrom({ ...described, branch }), null, String(branch))
    for (const branch of [undefined, null, '', ' '])
      assert.equal(m.demoFrom({ ...described, branch }).branch, undefined, String(branch))
  })

  test("a view StackBlitz does not have is the Umami demo's", () => {
    for (const view of ['preview', 'editor', 'both'])
      assert.equal(m.demoFrom({ ...described, view }).view, view)
    for (const view of [undefined, '', 'sideways', 7])
      assert.equal(m.demoFrom({ ...described, view }).view, m.DEMO.view, String(view))
  })

  test('a poster is a path on the site or a secure address', () => {
    const poster = (value) => m.demoFrom({ ...described, poster: value, posterWide: value })
    for (const value of ['/images/sample.webp', 'https://sample.example.org/poster.webp']) {
      assert.equal(poster(value).poster, value)
      assert.equal(poster(value).posterWide, value)
    }
    for (const value of [
      'http://sample.example.org/poster.webp',
      '//sample.example.org/poster.webp',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'poster.webp',
      7,
      null,
      undefined,
    ]) {
      assert.equal(poster(value).poster, '', String(value))
      assert.equal(poster(value).posterWide, '', String(value))
    }
  })

  test('the panel draws it in place of the repository and branch inputs', async () => {
    const html = await createRenderer().renderToString(
      new Vue({
        render: (h) =>
          h(Placed, {
            props: {
              project: m.demoFrom(described),
              repository: 'druxt/quickstart',
              branch: 'develop',
            },
          }),
      })
    )
    assert.match(html, /Sample · Druxt 1\.0\.x/)
    assert.match(html, /Sample on Druxt 1\.0\.x, running in this tab/)
    assert.doesNotMatch(html, /druxt\/quickstart/)
    assert.deepEqual(requested(html), [described.posterWide, described.poster])
    assert.deepEqual(links(html), [
      [
        'Open in StackBlitz',
        'https://stackblitz.com/github/example-org/sample/tree/1.0.x?file=components%2FCard.vue',
      ],
      ['Source', 'https://github.com/example-org/sample/tree/1.0.x'],
    ])
  })

  test('its Start is kept and taken back under its own repository and branch', () => {
    const vm = new (Vue.extend(Placed))({ propsData: { project: m.demoFrom(described) } })
    assert.equal(m.startValue(vm.demoProject), 'example-org/sample#1.0.x')
    assert.equal(vm.demoContext.demo, 'example-org/sample')
    vm.$destroy()
  })
})

describe('the panel inside another section', () => {
  const render = (propsData) =>
    createRenderer().renderToString(new Vue({ render: (h) => h(Placed, { props: propsData }) }))

  test('in a section of its own it has the band, the padding and the heading', async () => {
    const html = await render({ heading: 'Built with Druxt' })
    assert.match(html, /^<section [^>]*class="border-t border-base-300 bg-base-200">/)
    assert.match(html, /<div data-try-layout="[^"]*" class="px-6 py-20 grid gap-8">/)
    assert.match(html, /data-try-text/)
    assert.match(html, /<h2[^>]*>Built with Druxt<\/h2>/)
  })

  test('inside another it is the panel alone: no band, no padding, no heading', async () => {
    const html = await render({ inline: true, heading: 'Built with Druxt', text: 'Text' })
    assert.doesNotMatch(html.slice(0, html.indexOf('>')), /class=/)
    assert.match(html, /<div data-try-layout="[^"]*" class="grid gap-8">/)
    assert.doesNotMatch(
      html,
      /data-try-text|<h2|Built with Druxt|border-t border-base-300 bg-base-200/
    )
    assert.match(html, /data-try-panel/)
    assert.deepEqual(buttons(html), ['Start the demo'])
  })
})

describe('the quickstart command', () => {
  test('has no demo of its own', () => {
    const vue = readFileSync(
      new URL('../nuxt/components/app/home/QuickstartCommand.vue', import.meta.url),
      'utf8'
    )
    assert.doesNotMatch(vue, /try-demo|TryDemo|Try it in your browser/)
    for (const file of [
      '../nuxt/components/canvas/quickstart-command/component.yml',
      '../nuxt/components/canvas/quickstart-command/index.vue',
      '../drupal/config/sync/canvas.js_component.quickstart-command.yml',
      '../drupal/config/sync/canvas.component.js.quickstart-command.yml',
    ])
      assert.doesNotMatch(
        readFileSync(new URL(file, import.meta.url), 'utf8'),
        /try_demo|tryDemo/,
        file
      )
  })
})

describe('the Browser demo component', () => {
  const render = (propsData) =>
    createRenderer().renderToString(new Vue({ render: (h) => h(Placed, { props: propsData }) }))

  const yml = readFileSync(
    new URL('../nuxt/components/canvas/try-demo/component.yml', import.meta.url),
    'utf8'
  )
  /**
   * An input's first example, read from the definition as YAML gives it, so
   * the way a list or a string is written there does not matter.
   */
  const exampleIn = (definition, prop) => loadYaml(definition).props.properties[prop].examples[0]
  const example = (prop) => exampleIn(yml, prop)
  /** A pattern that matches a text as it is written. */
  const literal = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  // Character references read back to characters, so a text is compared as
  // the reader sees it, whichever of its characters the renderer escaped.
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"' }
  const references = (html) =>
    html.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (reference, hex, decimal, name) => {
      if (hex) return String.fromCodePoint(parseInt(hex, 16))
      if (decimal) return String.fromCodePoint(Number(decimal))
      return NAMED[name.toLowerCase()] ?? reference
    })
  // What a reader sees: the page's text nodes, with every tag and its
  // attributes taken out, so a text in a title or a label does not count.
  const decoded = (html) => references(html.replace(/<[^>]*>/g, '\n'))
  const examples = () => ({
    heading: example('heading'),
    text: example('text'),
    detail: example('detail'),
    linkText: example('link_text'),
    linkUrl: example('link_url'),
    repository: example('repository'),
    branch: example('branch'),
  })

  test('a text with characters the renderer escapes is found as it was written', async () => {
    const text = `Food & drink: it's "fresh", <b>not</b> \`tinned\``
    const html = await render({ ...examples(), text })
    assert.doesNotMatch(html, literal(text))
    assert.match(decoded(html), literal(text))
  })

  test('a text in an attribute alone is not text a reader sees', () => {
    assert.doesNotMatch(decoded('<p title="Food &amp; drink"></p>'), /Food & drink/)
    assert.match(decoded('<p title="x">Food &amp; drink</p>'), /Food & drink/)
  })

  /** A definition with one input, `branch`, whose examples are written as given. */
  const fixture = (examples) =>
    `props:\n  properties:\n    branch:\n      type: string\n${examples}\n`

  test('an example reads the same as a block list or a flow list', () => {
    assert.equal(
      exampleIn(fixture("      examples:\n      - '0.x' # the release line"), 'branch'),
      '0.x'
    )
    assert.equal(exampleIn(fixture("      examples: ['0.x']"), 'branch'), '0.x')
  })

  test("a double-quoted example's escapes are read as YAML reads them", () => {
    assert.equal(
      exampleIn(fixture('      examples:\n      - "Druxt\\_demo" # note'), 'branch'),
      'Druxt\u00a0demo'
    )
  })

  test("has the Showcase's inputs, then the repository and the branch", () => {
    const showcase = readFileSync(
      new URL('../nuxt/components/canvas/showcase/component.yml', import.meta.url),
      'utf8'
    )
    const inputs = (source) => loadYaml(source).props.properties
    const shared = ['heading', 'text', 'detail', 'link_text', 'link_url']
    assert.deepEqual(Object.keys(inputs(yml)), [...shared, 'repository', 'branch'])
    // The same type, title and format as Showcase's, as YAML reads them.
    const kept = ({ type, title, format }) => ({ type, title, format })
    for (const key of shared)
      assert.deepEqual(kept(inputs(yml)[key]), kept(inputs(showcase)[key]), key)
  })

  test('its examples are the Umami demo, linked to the examples list', () => {
    assert.equal(example('heading'), 'Built with Druxt')
    assert.equal(example('link_url'), '/examples')
    assert.equal(example('link_text'), 'See all the examples')
    assert.equal(
      example('detail'),
      'There are more examples to run, from Drupal CMS sites to a plain Vue app.'
    )
    assert.equal(example('repository'), m.DEMO.repo)
    assert.equal(example('branch'), m.DEMO.branch)
    assert.match(
      yml,
      /where the server isolates the page, which is the front page, the examples page and any page reached from either without a reload/
    )
  })

  test("Drupal's copy links to the examples list, and keeps the version placed before it did", () => {
    const config = (name) =>
      loadYaml(readFileSync(new URL(`../drupal/config/sync/${name}.yml`, import.meta.url), 'utf8'))
    assert.deepEqual(config('canvas.js_component.try-demo').props.link_url.examples, ['/examples'])
    const component = config('canvas.component.js.try-demo')
    const input = (version, prop) =>
      component.versioned_properties[version].settings.prop_field_definitions[prop].default_value[0]
    const link = (version) => input(version, 'link_url').uri
    assert.equal(link('active'), '/examples')
    assert.equal(input('active', 'link_text').value, example('link_text'))
    assert.equal(input('active', 'detail').value, example('detail'))
    // A demo an editor placed earlier names the version it was placed with,
    // which Canvas keeps beside the active one.
    const before = '255b001586c34771'
    assert.equal(link(before), '/how-to/example-apps')
    assert.equal(input(before, 'link_text').value, 'Explore the example apps')
    assert.match(component.active_version, /^[0-9a-f]{16}$/)
    assert.notEqual(component.active_version, before)
    assert.deepEqual(Object.keys(component.versioned_properties), ['active', before])
  })

  test("both of Drupal's Showcases link to the examples list, and keep the version placed before", () => {
    const config = (name) =>
      loadYaml(readFileSync(new URL(`../drupal/config/sync/${name}.yml`, import.meta.url), 'utf8'))
    const active = ['canvas.component.js.showcase', 'canvas.component.sdc.druxtjsorg.showcase'].map(
      (name) => {
        const component = config(name)
        const input = (version, prop) =>
          component.versioned_properties[version].settings.prop_field_definitions[prop]
            .default_value[0]
        const before = '3127d54c9a48e71e'
        assert.deepEqual(Object.keys(component.versioned_properties), ['active', before], name)
        assert.equal(input('active', 'link_text').value, 'See all the examples', name)
        assert.equal(input('active', 'link_url').uri, '/examples', name)
        assert.equal(input(before, 'link_text').value, 'Explore the example apps', name)
        assert.equal(input(before, 'link_url').uri, '/how-to/example-apps', name)
        return component.active_version
      }
    )
    // A page moves from one to the other only when both are at one version.
    assert.equal(active[0], active[1])
  })

  test('a button an editor gave no address goes to the examples list', () => {
    assert.match(
      readFileSync(
        new URL('../nuxt/components/canvas/try-demo/index.vue', import.meta.url),
        'utf8'
      ),
      /linkUrl: \{ type: String, default: '\/examples' \}/
    )
  })

  test('with its examples, the demo on its poster under the heading, text and button', async () => {
    const html = await render(examples())
    assert.match(html, /<section/)
    assert.match(html, /<h2[^>]*>Built with Druxt<\/h2>/)
    assert.match(decoded(html), literal(examples().text))
    assert.match(decoded(html), literal(examples().detail))
    assert.match(html, /Umami demo · a Druxt site on a mock Drupal/)
    assert.match(html, /<span role="status"[^>]*>Not started<\/span>/)
    assert.match(html, /A whole Druxt site, running in this tab/)
    assert.deepEqual(buttons(html), ['Start the demo'])
    assert.deepEqual(links(html)[0], ['See all the examples', '/examples'])
    assert.doesNotMatch(html, /<iframe|role="dialog"/)
    assert.deepEqual(requested(html), [m.DEMO.posterWide, m.DEMO.poster])
  })

  test('with no inputs, the Umami demo and no button', async () => {
    const html = await render({})
    assert.match(html, /Umami demo · a Druxt site on a mock Drupal/)
    assert.doesNotMatch(html, /See all the examples/)
    assert.equal(html, await render({ repository: m.DEMO.repo, branch: '0.x' }))
  })

  test('another repository is named by its repository', async () => {
    const html = await render({ repository: 'druxt/quickstart', branch: 'develop' })
    assert.match(html, /druxt\/quickstart/)
    assert.match(html, /A whole Druxt site, running in this tab/)
    assert.deepEqual(requested(html), [])
    assert.deepEqual(links(html), [
      ['Open in StackBlitz', 'https://stackblitz.com/github/druxt/quickstart/tree/develop'],
      ['Source', 'https://github.com/druxt/quickstart/tree/develop'],
    ])
  })
})
