// Relative imports with their extension, so that the tests can load this
// file in Node as well as through Nuxt.
import {
  DEMO,
  FRAME_ALLOW,
  NARROW_WIDTH,
  START_KEY,
  capabilities,
  elapsed,
  embedUrl,
  framed,
  initial,
  isolable,
  next,
  openUrl,
  sourceUrl,
  startAction,
  startValue,
  variant,
} from '../lib/try-demo.js'
import {
  expandTryDemoEvent,
  failTryDemoEvent,
  loadTryDemoEvent,
  openTryDemoStackblitzEvent,
  reloadTryDemoEvent,
  startTryDemoEvent,
  stopTryDemoEvent,
  viewTryDemoSourceEvent,
} from '../lib/analytics.js'

/**
 * The StackBlitz demo panel's behaviour, for a component that draws
 * TryDemoPanel.vue: its state from lib/try-demo.js, the reload that isolates
 * the front page, and the GA4 events.
 *
 * The component gives `demoProject`, the demo as lib/try-demo.js shapes it,
 * or null for none, and puts `ref="demoPanel"` on the panel's container.
 */
export default {
  data: () => ({
    // The demo panel's state, from lib/try-demo.js.
    demo: initial(),
    demoOpened: false,
    // The same on the server and until mount, so that hydration agrees.
    demoVariant: DEMO.embed ? 'embed' : 'link',
  }),

  computed: {
    frameAllow: () => FRAME_ALLOW,
    // What every demo event names: the panel's variant and the demo.
    demoContext: ({ demoVariant, demoProject }) => ({ variant: demoVariant, demo: (demoProject || {}).repo }),
    demoLinks: ({ demoProject }) =>
      demoProject ? { embed: embedUrl(demoProject), open: openUrl(demoProject), source: sourceUrl(demoProject) } : {},
    demoFramed: ({ demo }) => framed(demo),
    demoElapsed: ({ demo }) => elapsed(demo),
  },

  watch: {
    // A second's tick while the demo starts, for its elapsed time and its timeout.
    'demo.status'(status) {
      clearInterval(this.demoTimer)
      if (status === 'starting') this.demoTimer = setInterval(() => this.send({ type: 'tick', now: Date.now() }), 1000)
    },
  },

  created() {
    // Whether this page view has sent the fold-out's opening.
    this.demoExpandSent = false
  },

  mounted() {
    // A phone, and a browser StackBlitz cannot embed the demo in, are offered
    // a link to StackBlitz in place of the frame.
    this.pickVariant = () => {
      this.demoVariant = variant(capabilities(window))
    }
    this.pickVariant()
    this.narrowQuery = window.matchMedia && window.matchMedia(`(max-width: ${NARROW_WIDTH - 1}px)`)
    this.narrowQuery?.addEventListener?.('change', this.pickVariant)

    // A Start that reloaded the page to isolate it: open the panel and carry
    // on, once. The key goes first, so a page that is still not isolated
    // fails rather than reloading again.
    if (this.demoProject && this.takeStart()) {
      if (!this.demo.open) this.send({ type: 'toggle' })
      this.startDemo(true)
      this.$nextTick(() => this.$refs.demoPanel?.scrollIntoView?.({ block: 'center' }))
    }
  },

  beforeDestroy() {
    clearInterval(this.demoTimer)
    this.narrowQuery?.removeEventListener?.('change', this.pickVariant)
  },

  methods: {
    /**
     * Moves the demo panel to its next state.
     *
     * @param {{ type: string, now?: number }} event - What happened, as lib/try-demo.js names it.
     */
    send(event) {
      const before = this.demo
      this.demo = next(before, event)
      if (this.demo.open) this.demoOpened = true
      // A frame that loaded, and a start that failed, by a timeout or before
      // it began, are each sent once, as the state changes.
      if (before.status === 'starting' && this.demo.status === 'loaded')
        this.$track(...loadTryDemoEvent(this.demoContext, Date.now() - before.startedAt))
      if (before.status !== 'failed' && this.demo.status === 'failed')
        this.$track(...failTryDemoEvent(this.demoContext, this.demo.reason))
    },

    /** Opens or closes the demo's fold-out; opening it is sent once a page view. */
    toggleDemo() {
      this.send({ type: 'toggle' })
      if (this.demo.open && !this.demoExpandSent) {
        this.demoExpandSent = true
        this.$track(...expandTryDemoEvent(this.demoContext))
      }
    },

    /** Stops the demo, with how long its frame had been open. */
    stopDemo() {
      if (framed(this.demo)) this.$track(...stopTryDemoEvent(this.demoContext, Date.now() - this.demo.startedAt))
      this.send({ type: 'stop' })
    },

    /**
     * A reader opened the demo on StackBlitz in a new tab.
     *
     * @param {string} placement - Where the link was: poster, running, failed or footer.
     */
    trackStackblitz(placement) {
      this.$track(...openTryDemoStackblitzEvent(this.demoContext, placement))
    },

    /** A reader followed the demo's Source link. */
    trackSource() {
      this.$track(...viewTryDemoSourceEvent(this.demoContext))
    },

    /**
     * Starts the demo in an isolated page. The front page, reached by
     * client-side navigation, reloads once to become isolated. Any other page
     * is never isolated, and fails at once with a link to a new tab.
     *
     * @param {boolean} [reloaded] - Whether this page is the reload a Start asked for.
     */
    startDemo(reloaded = false) {
      const path = window.location.pathname
      const action = startAction({ isolated: window.crossOriginIsolated === true, reloaded, isolable: isolable(path) })
      // The Start is sent from the reloaded page, so it is counted once and
      // is not lost with the page it was pressed on.
      if (action === 'reload' && this.keepStart()) {
        window.location.assign(path)
        return
      }
      this.$track(...startTryDemoEvent(this.demoContext))
      if (reloaded) this.$track(...reloadTryDemoEvent(this.demoContext))
      if (action !== 'start') {
        this.send({ type: 'fail', reason: 'isolation' })
        return
      }
      this.send({ type: 'start', now: Date.now() })
    },

    /**
     * Keeps a reader's Start across the reload that isolates the page, naming
     * the demo that was started.
     *
     * @returns {boolean} False when the browser keeps no session storage.
     */
    keepStart() {
      try {
        window.sessionStorage.setItem(START_KEY, startValue(this.demoProject))
        return true
      } catch (e) {
        return false
      }
    },

    /**
     * Takes back a Start kept across the reload for this panel's demo, and
     * forgets it.
     *
     * @returns {boolean} Whether there was one.
     */
    takeStart() {
      try {
        if (window.sessionStorage.getItem(START_KEY) !== startValue(this.demoProject)) return false
        window.sessionStorage.removeItem(START_KEY)
        return true
      } catch (e) {
        return false
      }
    },
  },
}
