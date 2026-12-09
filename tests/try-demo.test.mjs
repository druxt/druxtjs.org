// The StackBlitz demo: the front page's "Try it in your browser" fold-out and
// the Browser demo Canvas component. The StackBlitz addresses, the state
// machine, the editor's inputs, and what the panel draws in each state.
// Nothing points off the site before Start is pressed.
//
//   node --test "tests/*.test.mjs"

import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'

const m = await import('../nuxt/lib/try-demo.js')
const analytics = await import('../nuxt/lib/analytics.js')
const { default: mixin } = await import('../nuxt/mixins/try-demo.js')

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
const Quickstart = await load('nuxt/components/app/home/QuickstartCommand.vue')
const Placed = await load('nuxt/components/app/TryDemo.vue')
Vue.component('AppHomeTryDemoPanel', Panel)

const props = {
  title: m.DEMO.title,
  poster: m.DEMO.poster,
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
  test('the demo embeds its branch, its file and the preview, isolated, with no address bar', () => {
    assert.equal(
      m.embedUrl(m.DEMO),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/0.x?embed=1&file=nuxt.config.js&view=preview&hideNavigation=1&corp=1'
    )
  })

  test('the frame may run isolated and use the clipboard', () => {
    assert.equal(m.FRAME_ALLOW, 'cross-origin-isolated; clipboard-read; clipboard-write')
  })

  test('a tab opens the same project, and the source is its branch on GitHub', () => {
    assert.equal(
      m.openUrl(m.DEMO),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/0.x?file=nuxt.config.js'
    )
    assert.equal(m.sourceUrl(m.DEMO), 'https://github.com/druxt/druxt-drupal-mock-umami/tree/0.x')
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
  })
})

describe('the state machine', () => {
  const start = (state, now = 1000) => m.next(state, { type: 'start', now })

  test('it starts closed, on its poster, with no frame', () => {
    const state = m.initial()
    assert.equal(state.open, false)
    assert.equal(state.status, 'poster')
    assert.equal(m.framed(state), false)
  })

  test('start mounts the frame, and the frame loading means StackBlitz has it', () => {
    const starting = start(m.next(m.initial(), { type: 'toggle' }))
    assert.equal(starting.status, 'starting')
    assert.equal(m.framed(starting), true)
    const loaded = m.next(starting, { type: 'loaded' })
    assert.equal(loaded.status, 'loaded')
    assert.equal(m.framed(loaded), true)
  })

  test('a tick counts the time since the start', () => {
    const early = m.next(start(m.initial()), { type: 'tick', now: 8000 })
    assert.equal(m.elapsed(early), '0:07')
    assert.equal(m.elapsed(m.initial()), '0:00')
  })

  test('a frame that has not loaded by the timeout fails, and the frame goes', () => {
    let state = start(m.initial())
    state = m.next(state, { type: 'tick', now: 1000 + m.START_TIMEOUT - 1 })
    assert.equal(state.status, 'starting')
    state = m.next(state, { type: 'tick', now: 1000 + m.START_TIMEOUT })
    assert.equal(state.status, 'failed')
    assert.equal(state.reason, 'timeout')
    assert.ok(m.REASONS.includes('timeout'))
    assert.equal(m.framed(state), false)
    // A frame that loads after giving up does not bring it back.
    assert.equal(m.next(state, { type: 'loaded' }).status, 'failed')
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

  test('stop goes back to the poster and removes the frame', () => {
    for (const state of [start(m.initial()), m.next(start(m.initial()), { type: 'loaded' })]) {
      const stopped = m.next(state, { type: 'stop' })
      assert.equal(stopped.status, 'poster')
      assert.equal(m.framed(stopped), false)
    }
  })

  test('closing and reopening the panel leaves a loaded demo as it is', () => {
    const open = m.next(m.initial(), { type: 'toggle' })
    const loaded = m.next(start(open), { type: 'loaded' })
    const closed = m.next(loaded, { type: 'toggle' })
    assert.equal(closed.open, false)
    assert.equal(closed.status, 'loaded')
    assert.equal(m.framed(closed), true)
    const reopened = m.next(closed, { type: 'toggle' })
    assert.equal(reopened.open, true)
    assert.equal(reopened.status, 'loaded')
    // Start again while it is loaded changes nothing.
    assert.equal(start(reopened, 99999), reopened)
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

  test('only the front page is isolated by the server', () => {
    assert.equal(m.isolable('/'), true)
    for (const path of ['/mcp', '/home', '/playground', '']) assert.equal(m.isolable(path), false)
  })

  test('the panel keeps the Start across the reload, naming its demo, and takes it back once', () => {
    const source = readFileSync(new URL('../nuxt/mixins/try-demo.js', import.meta.url), 'utf8')
    assert.match(source, /sessionStorage\.setItem\(START_KEY, startValue\(this\.demoProject\)\)/)
    assert.match(source, /window\.location\.assign\(path\)/)
    // The key is removed before the reloaded page decides.
    assert.match(
      source,
      /getItem\(START_KEY\) !== startValue\(this\.demoProject\)\) return false\s*\n\s*window\.sessionStorage\.removeItem\(START_KEY\)/
    )
    assert.equal(m.startValue(m.DEMO), 'druxt/druxt-drupal-mock-umami#0.x')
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
    assert.equal(mixin.data().demoVariant, m.DEMO.embed ? 'embed' : 'link')
    assert.match(mixin.mounted.toString(), /variant\(capabilities\(window\)\)/)
    assert.deepEqual(Quickstart.mixins, [mixin])
    assert.deepEqual(Placed.mixins, [mixin])
  })
})

describe('the front page before Start is pressed', () => {
  test('closed, the toggle is collapsed and the page requests nothing for the demo', async () => {
    const html = await createRenderer().renderToString(new Vue({ render: (h) => h(Quickstart) }))
    const toggle = html.match(/<button[^>]*aria-controls="(quickstart-demo-\d+)"[^>]*>/)
    assert.ok(toggle, 'the demo toggle names the panel it controls')
    assert.match(toggle[0], /aria-expanded="false"/)
    assert.match(html, new RegExp(`id="${toggle[1]}"`))
    assert.match(html, /Try it in your browser/)
    assert.doesNotMatch(html, /<iframe|stackblitz|umami-demo-poster|data-try-open/)
    assert.deepEqual(requested(html).filter(offSite), [])
  })

  for (const variant of m.VARIANTS) {
    test(`the ${variant} poster has no frame, and its only image is the site's own`, async () => {
      const html = await draw({ status: 'poster', variant })
      assert.doesNotMatch(html, /<iframe|<script|<link/)
      assert.deepEqual(requested(html), [m.DEMO.poster])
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
    assert.deepEqual(buttons(html), ['Stop'])
    assert.match(
      html,
      /<iframe src="https:\/\/stackblitz\.com\/github\/druxt\/druxt-drupal-mock-umami\/tree\/0\.x\?embed=1[^"]*&amp;corp=1" allow="cross-origin-isolated; clipboard-read; clipboard-write"/
    )
  })

  test('loaded, the frame fills the panel and says StackBlitz is starting it, not that it runs', async () => {
    const html = await draw({ status: 'loaded' })
    assert.match(html, /<span role="status"[^>]*>Open in StackBlitz<\/span>/)
    assert.match(
      html,
      /The demo runs below in StackBlitz\. Its first start takes about two minutes\./
    )
    assert.doesNotMatch(html, /Running/)
    assert.match(html, /height:560px/)
    assert.match(
      html,
      /<iframe[^>]* title="Umami demo · a Druxt site on a mock Drupal, on StackBlitz"/
    )
    assert.doesNotMatch(html, /umami-demo-poster/)
    assert.deepEqual(links(html), [['Open in a tab', m.openUrl(m.DEMO)]])
    assert.deepEqual(buttons(html), ['Stop'])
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
  const context = { variant: 'embed', demo: m.DEMO.repo }

  test('each builder names its event and reports the variant and the demo', () => {
    const base = { variant: 'embed', demo: 'druxt/druxt-drupal-mock-umami' }
    assert.deepEqual(a.expandTryDemoEvent(context), ['expand_try_demo', base])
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
    for (const placement of ['poster', 'running', 'failed', 'footer'])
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
  })
})

describe('the panel sends each interaction through $track', () => {
  let tracked
  let assigned
  let stored
  const page = (isolated, path = '/') => {
    stored = {}
    assigned = []
    globalThis.window = {
      crossOriginIsolated: isolated,
      location: { pathname: path, assign: (to) => assigned.push(to) },
      sessionStorage: {
        getItem: (key) => (key in stored ? stored[key] : null),
        setItem: (key, value) => (stored[key] = value),
        removeItem: (key) => delete stored[key],
      },
    }
  }
  const component = (options = Quickstart, propsData) => {
    tracked = []
    const Tracked = Vue.extend(options)
    Tracked.prototype.$track = (name, params) => tracked.push([name, params])
    return new Tracked({ propsData })
  }
  const names = () => tracked.map(([name]) => name)
  afterEach(() => {
    delete globalThis.window
  })

  test('opening the fold-out is sent once a page view, however often it is toggled', () => {
    page(true)
    const vm = component()
    for (let i = 0; i < 5; i++) vm.toggleDemo()
    assert.deepEqual(tracked, [['expand_try_demo', { variant: 'embed', demo: m.DEMO.repo }]])
  })

  test('an isolated page: Start, the frame loading and Stop', () => {
    page(true)
    const vm = component()
    vm.toggleDemo()
    vm.startDemo()
    assert.equal(vm.demo.status, 'starting')
    vm.demo = { ...vm.demo, startedAt: vm.demo.startedAt - 12000 }
    vm.send({ type: 'loaded' })
    vm.demo = { ...vm.demo, startedAt: vm.demo.startedAt - 60000 }
    vm.stopDemo()
    assert.deepEqual(names(), [
      'expand_try_demo',
      'start_try_demo',
      'load_try_demo',
      'stop_try_demo',
    ])
    assert.equal(tracked[2][1].seconds, 12)
    assert.equal(tracked[3][1].seconds, 72)
    assert.deepEqual(assigned, [])
  })

  test('a page that is not isolated reloads and sends nothing yet, so the Start is not counted twice', () => {
    page(false)
    const vm = component()
    vm.startDemo()
    assert.deepEqual(assigned, ['/'])
    assert.equal(stored[m.START_KEY], m.startValue(m.DEMO))
    assert.deepEqual(tracked, [])
  })

  test('on a page the server never isolates, Start fails at once with no reload', () => {
    page(false, '/mcp')
    const vm = component(Placed)
    vm.startDemo()
    assert.deepEqual(assigned, [])
    assert.deepEqual(stored, {})
    assert.equal(vm.demo.status, 'failed')
    assert.equal(vm.demo.reason, 'isolation')
    assert.deepEqual(names(), ['start_try_demo', 'fail_try_demo'])
    assert.equal(tracked[1][1].reason, 'isolation')
  })

  test("a Start kept for another demo is left for that demo's panel", () => {
    page(true)
    stored[m.START_KEY] = 'druxt/other#main'
    const vm = component(Placed)
    assert.equal(vm.takeStart(), false)
    assert.equal(stored[m.START_KEY], 'druxt/other#main')
    const other = component(Placed, { repository: 'druxt/other', branch: 'main' })
    assert.equal(other.takeStart(), true)
    assert.deepEqual(stored, {})
  })

  test("the events name the editor's repository", () => {
    page(true)
    const vm = component(Quickstart, { tryDemo: 'druxt/other | main' })
    vm.startDemo()
    assert.deepEqual(tracked, [['start_try_demo', { variant: 'embed', demo: 'druxt/other' }]])
  })

  test('the reloaded page sends the Start and the reload, once, and fails if still not isolated', () => {
    page(true)
    let vm = component()
    vm.startDemo(true)
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo'])
    assert.equal(vm.demo.status, 'starting')

    page(false)
    vm = component()
    vm.startDemo(true)
    assert.deepEqual(names(), ['start_try_demo', 'reload_try_demo', 'fail_try_demo'])
    assert.equal(tracked[2][1].reason, 'isolation')
    assert.deepEqual(assigned, [])
  })

  test('a timeout is sent as a failure, once', () => {
    page(true)
    const vm = component()
    vm.startDemo()
    vm.send({ type: 'tick', now: vm.demo.startedAt + m.START_TIMEOUT })
    vm.send({ type: 'tick', now: vm.demo.startedAt + 2 * m.START_TIMEOUT })
    assert.deepEqual(names(), ['start_try_demo', 'fail_try_demo'])
    assert.equal(tracked[1][1].reason, 'timeout')
  })

  test('the links to StackBlitz and to the source', () => {
    page(true)
    const vm = component()
    vm.trackStackblitz('failed')
    vm.trackSource()
    assert.deepEqual(tracked, [
      ['open_try_demo_stackblitz', { variant: 'embed', demo: m.DEMO.repo, placement: 'failed' }],
      ['view_try_demo_source', { variant: 'embed', demo: m.DEMO.repo }],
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
        /@click="\$emit\('(open-stackblitz', '(poster|running|failed|footer)'|source)'?\)"/,
        anchor
      )
    const placements = anchors
      .map((x) => (x.match(/'open-stackblitz', '(\w+)'/) || [])[1])
      .filter(Boolean)
    assert.deepEqual([...new Set(placements)].sort(), ['failed', 'footer', 'poster', 'running'])
  })
})

describe("the editor's inputs", () => {
  test('no inputs is the Umami demo', () => {
    assert.deepEqual(m.demoFor(), m.DEMO)
    assert.deepEqual(m.demoFor({}), m.DEMO)
    assert.deepEqual(m.parseDemo(undefined), m.DEMO)
    assert.deepEqual(m.parseDemo(''), m.DEMO)
  })

  test("the inputs' examples are the Umami demo", () => {
    assert.deepEqual(
      m.demoFor({
        repo: 'druxt/druxt-drupal-mock-umami',
        branch: '0.x',
        title: 'Umami demo · a Druxt site on a mock Drupal',
        description: 'A whole Druxt site',
      }),
      m.DEMO
    )
    assert.deepEqual(m.parseDemo('druxt/druxt-drupal-mock-umami | 0.x'), m.DEMO)
  })

  test('the Umami repository on another branch keeps its poster and file', () => {
    const demo = m.parseDemo(' druxt/druxt-drupal-mock-umami | develop ')
    assert.equal(demo.branch, 'develop')
    assert.equal(demo.poster, m.DEMO.poster)
    assert.equal(
      m.embedUrl(demo),
      'https://stackblitz.com/github/druxt/druxt-drupal-mock-umami/tree/develop?embed=1&file=nuxt.config.js&view=preview&hideNavigation=1&corp=1'
    )
  })

  test('another repository has no poster image or file, and is named by its repository', () => {
    const demo = m.parseDemo('druxt/quickstart')
    assert.equal(demo.title, 'druxt/quickstart')
    assert.equal(demo.poster, '')
    assert.equal(demo.branch, undefined)
    assert.equal(
      m.embedUrl(demo),
      'https://stackblitz.com/github/druxt/quickstart?embed=1&view=preview&hideNavigation=1&corp=1'
    )
    assert.equal(m.sourceUrl(demo), 'https://github.com/druxt/quickstart')
    assert.equal(m.demoFor({ repo: 'druxt/quickstart', title: ' Quickstart ' }).title, 'Quickstart')
  })

  test('a repository not written as owner/name is the Umami demo on its own branch', () => {
    for (const repo of ['umami', 'https://github.com/druxt/x', 'a/b/c', 'a b/c'])
      assert.deepEqual(m.demoFor({ repo, branch: 'main' }), m.DEMO, repo)
  })

  test('off turns the fold-out off, written in any case', () => {
    assert.equal(m.parseDemo('off'), null)
    assert.equal(m.parseDemo(' OFF '), null)
  })
})

describe("the quickstart command's demo input", () => {
  // With each instance's own number taken out of its ids.
  const render = async (propsData) =>
    (
      await createRenderer().renderToString(
        new Vue({ render: (h) => h(Quickstart, { props: propsData }) })
      )
    ).replace(/-\d+"/g, '-N"')

  test('an instance with no input renders as one with the Umami demo', async () => {
    assert.equal(await render({}), await render({ tryDemo: 'druxt/druxt-drupal-mock-umami | 0.x' }))
  })

  test('off leaves out the fold-out and its panel, and keeps Advanced', async () => {
    const html = await render({ tryDemo: 'off' })
    assert.doesNotMatch(html, /Try it in your browser|quickstart-demo-/)
    assert.match(html, /Advanced/)
  })
})

describe('the Browser demo component', () => {
  const render = (propsData) =>
    createRenderer().renderToString(new Vue({ render: (h) => h(Placed, { props: propsData }) }))

  test('with no inputs, the Umami demo, open on its poster, with nothing off the site', async () => {
    const html = await render({})
    assert.match(html, /Umami demo · a Druxt site on a mock Drupal/)
    assert.match(html, /<span role="status"[^>]*>Not started<\/span>/)
    assert.match(html, /A whole Druxt site, running in this tab/)
    assert.deepEqual(buttons(html), ['Start the demo'])
    assert.doesNotMatch(html, /<iframe/)
    assert.deepEqual(requested(html), [m.DEMO.poster])
    assert.equal(html, await render({ repository: m.DEMO.repo, branch: '0.x' }))
  })

  test("another repository, with the editor's heading and poster text", async () => {
    const html = await render({
      repository: 'druxt/quickstart',
      branch: 'develop',
      heading: 'The quickstart',
      description: 'Drupal and Nuxt',
    })
    assert.match(html, /The quickstart/)
    assert.match(html, /Drupal and Nuxt, running in this tab/)
    assert.deepEqual(requested(html), [])
    assert.deepEqual(links(html), [
      ['Open in StackBlitz', 'https://stackblitz.com/github/druxt/quickstart/tree/develop'],
      ['Source', 'https://github.com/druxt/quickstart/tree/develop'],
    ])
  })

  test('its Canvas definition offers the Umami demo as every example', () => {
    const yml = readFileSync(
      new URL('../nuxt/components/canvas/try-demo/component.yml', import.meta.url),
      'utf8'
    )
    const example = (prop) =>
      yml
        .match(new RegExp(`\\n {4}${prop}:\\n[\\s\\S]*?examples:\\n {6}- (.*)`))[1]
        .replace(/^'|'$/g, '')
    assert.equal(example('repository'), m.DEMO.repo)
    assert.equal(example('branch'), m.DEMO.branch)
    assert.equal(example('heading'), m.DEMO.title)
    assert.equal(example('description'), m.DEMO.description)
    assert.match(yml, /only on the front page/)
  })
})
