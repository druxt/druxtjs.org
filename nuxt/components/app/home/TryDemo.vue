<template>
  <section class="border-t border-base-300 bg-base-200">
    <!-- A wide demo has the whole row, and the text goes under it. Only the
         classes change, so the frame is never drawn again. -->
    <div class="mx-auto px-6 py-20 grid gap-12 items-center" :class="spread ? 'max-w-none' : 'max-w-5xl lg:grid-cols-[1fr,20rem]'" data-try-layout>
      <!-- While the panel is over the page, this keeps its height, so the
           section does not close up under it. -->
      <div ref="demoPanel" class="min-w-0" :style="{ scrollMarginTop: '5rem', minHeight: held ? `${held}px` : null }">
        <!-- The page behind the panel, dimmed. A click on it closes the panel. -->
        <div v-show="overlay" class="fixed inset-0 z-[70] bg-neutral/70" aria-hidden="true" data-try-backdrop @click="closeOverlay" />
        <AppHomeTryDemoPanel
          ref="panel"
          :status="demo.status"
          :view="demo.view"
          :elapsed="demoElapsed"
          :reason="demo.reason"
          :variant="demoVariant"
          :title="demoProject.title"
          :description="demoProject.description"
          :poster="demoProject.poster"
          :embed-src="demoLinks.embed"
          :frame-allow="frameAllow"
          :open-href="demoLinks.open"
          :source-href="demoLinks.source"
          @start="startDemo()"
          @stop="stopDemo"
          @loaded="send({ type: 'loaded' })"
          @expand="expandDemo"
          @shrink="shrinkDemo"
          @lift="liftDemo"
          @close="closeOverlay"
          @open-stackblitz="trackStackblitz"
          @source="trackSource"
        />
      </div>

      <div :class="spread ? 'w-full max-w-5xl mx-auto' : null">
        <h2 class="text-2xl font-semibold" v-text="heading" />
        <p v-if="text" class="mt-4 text-base-content/70" v-text="text" />
        <p v-if="detail" class="mt-3 text-sm text-base-content/70" v-text="detail" />
        <AppLink v-if="linkText" class="btn btn-primary btn-sm mt-6" :to="linkUrl">{{ linkText }}</AppLink>
      </div>
    </div>
  </section>
</template>

<script>
import {
  DEMO,
  FRAME_ALLOW,
  NARROW_WIDTH,
  START_KEY,
  capabilities,
  demoFor,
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
} from '~/lib/try-demo'
import {
  closeTryDemoEvent,
  expandTryDemoEvent,
  failTryDemoEvent,
  liftTryDemoEvent,
  loadTryDemoEvent,
  openTryDemoStackblitzEvent,
  reloadTryDemoEvent,
  shrinkTryDemoEvent,
  startTryDemoEvent,
  stopTryDemoEvent,
  viewTryDemoSourceEvent,
} from '~/lib/analytics'

/** What Tab moves between inside the panel. */
const FOCUSABLE = 'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'

/**
 * The Browser demo: one featured demo beside a heading, two paragraphs and a
 * button to a page that lists more, in the shape of the Showcase section.
 * The demo is a StackBlitz frame of a GitHub repository, the Umami demo when
 * no repository is named. lib/try-demo.js holds its states, and
 * TryDemoPanel.vue draws them.
 *
 * Start lifts the panel over the page, at nearly the window's size, as a
 * dialog: focus moves into it, Tab stays in it, the page behind does not
 * scroll, and Escape, Close or a click on the dimmed page puts it back in the
 * section, still running, with Expand to lift it again. Only the panel's
 * classes change between the two, so the frame is never moved or made again
 * and the demo does not restart.
 *
 * StackBlitz runs the frame only in a cross-origin isolated page, and only
 * the front page is sent isolated (server/isolation.js). A reader who reached
 * the front page by client-side navigation gets one reload, and the Start is
 * kept across it. On any other page Start fails at once, with a link that
 * opens the demo in a new tab. Each interaction is a GA4 event from
 * lib/analytics.js, sent through $track.
 */
export default {
  props: {
    heading: { type: String, default: '' },
    text: { type: String, default: '' },
    detail: { type: String, default: '' },
    linkText: { type: String, default: '' },
    linkUrl: { type: String, default: '/' },
    repository: { type: String, default: undefined },
    branch: { type: String, default: undefined },
  },

  data: () => ({
    // The demo panel's state, from lib/try-demo.js.
    demo: initial(),
    // The same on the server and until mount, so that hydration agrees.
    demoVariant: DEMO.embed ? 'embed' : 'link',
    // The panel's height in the section, kept while it is over the page.
    held: 0,
  }),

  computed: {
    demoProject: ({ repository, branch }) => demoFor({ repo: repository, branch }),
    frameAllow: () => FRAME_ALLOW,
    overlay: ({ demo }) => demo.view === 'overlay',
    // The panel has the whole row: wide, or over the page from there.
    spread: ({ demo }) => demo.view !== 'section',
    // What every demo event names: the panel's variant, the demo and where it is.
    demoContext: ({ demoVariant, demoProject, demo }) => ({ variant: demoVariant, demo: demoProject.repo, view: demo.view }),
    demoLinks: ({ demoProject }) => ({ embed: embedUrl(demoProject), open: openUrl(demoProject), source: sourceUrl(demoProject) }),
    demoElapsed: ({ demo }) => elapsed(demo),
  },

  watch: {
    // A second's tick while the demo starts, for its elapsed time and its timeout.
    'demo.status'(status) {
      clearInterval(this.demoTimer)
      if (status === 'starting') this.demoTimer = setInterval(() => this.send({ type: 'tick', now: Date.now() }), 1000)
    },

    // Runs before the panel is drawn in its new view, so the section's
    // height and the focused control are read from the page as it was.
    'demo.view'(view, was) {
      if (typeof document === 'undefined') return
      if (view === 'overlay') this.lift()
      else if (was === 'overlay') this.lower()
      else this.settle()
    },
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

    // A Start that reloaded the page to isolate it: bring the section into
    // view and carry on, wide in the page, once.
    if (this.resumeStart()) this.$refs.demoPanel?.scrollIntoView?.({ block: 'center' })
  },

  beforeDestroy() {
    clearInterval(this.demoTimer)
    this.narrowQuery?.removeEventListener?.('change', this.pickVariant)
    if (this.overlay && typeof document !== 'undefined') this.lower()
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
      // A frame that loaded, and a start that failed, by a timeout or before
      // it began, are each sent once, as the state changes.
      if (before.status === 'starting' && this.demo.status === 'loaded')
        this.$track(...loadTryDemoEvent(this.demoContext, Date.now() - before.startedAt))
      if (before.status !== 'failed' && this.demo.status === 'failed')
        this.$track(...failTryDemoEvent(this.demoContext, this.demo.reason))
    },

    /** Widens a started demo in the page again. */
    expandDemo() {
      if (!framed(this.demo) || this.demo.view !== 'section') return
      this.$track(...expandTryDemoEvent(this.demoContext))
      this.send({ type: 'expand' })
    },

    /** Puts a wide demo back in its column, still running. */
    shrinkDemo() {
      if (this.demo.view !== 'wide') return
      this.$track(...shrinkTryDemoEvent(this.demoContext))
      this.send({ type: 'shrink' })
    },

    /** Lifts a started demo over the page. */
    liftDemo() {
      if (!framed(this.demo) || this.overlay) return
      this.$track(...liftTryDemoEvent(this.demoContext))
      this.send({ type: 'lift' })
    },

    /** Puts the demo back in the page, wide and still running. */
    closeOverlay() {
      if (!this.overlay) return
      this.$track(...closeTryDemoEvent(this.demoContext))
      this.send({ type: 'close' })
    },

    /** Stops the demo, with how long its frame had been open, and puts the panel back in its column. */
    stopDemo() {
      if (framed(this.demo)) this.$track(...stopTryDemoEvent(this.demoContext, Date.now() - this.demo.startedAt))
      this.send({ type: 'stop' })
    },

    /**
     * A reader opened the demo on StackBlitz in a new tab.
     *
     * @param {string} placement - Where the link was: poster, running, failed, footer or toolbar.
     */
    trackStackblitz(placement) {
      this.$track(...openTryDemoStackblitzEvent(this.demoContext, placement))
    },

    /** A reader followed the demo's Source link. */
    trackSource() {
      this.$track(...viewTryDemoSourceEvent(this.demoContext))
    },

    /**
     * Starts the demo in an isolated page, wide in the page. The front page,
     * reached by client-side navigation, reloads once to become isolated.
     * Any other page is never isolated, and fails at once in the section with
     * a link to a new tab.
     *
     * @param {boolean} [reloaded] - Whether this page is the reload a Start asked for.
     */
    startDemo(reloaded = false) {
      // A window that became too narrow for the frame since the first Start,
      // as before a Try again, goes back to its poster and its link.
      if (this.demoVariant !== 'embed') {
        this.send({ type: 'stop' })
        return
      }
      const path = window.location.pathname
      const action = startAction({ isolated: window.crossOriginIsolated === true, reloaded, isolable: isolable(path) })
      // The Start is sent from the reloaded page, so it is counted once and
      // is not lost with the page it was pressed on. A browser that keeps no
      // session storage still gets the isolated page, and its reader presses
      // Start again there.
      if (action === 'reload') {
        this.keepStart()
        // With its query, so a reader on a live render gets one again.
        window.location.assign(path + (window.location.search || ''))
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

    /**
     * Carries on a Start kept across the reload. The kept Start is taken
     * first, so a page that is still not isolated fails and does not reload
     * again. A window that became too narrow for the frame during the reload
     * keeps its link to StackBlitz, and the Start is dropped.
     *
     * @returns {boolean} Whether the demo was started.
     */
    resumeStart() {
      if (!this.takeStart() || this.demoVariant !== 'embed') return false
      this.startDemo(true)
      return true
    },

    /** The panel's element: the dialog, while it is over the page. */
    dialog() {
      return this.$refs.panel?.$el
    },

    /**
     * What Tab can reach in the panel, in order.
     *
     * @returns {Array<Element>} The visible links, buttons and the frame.
     */
    focusables() {
      const dialog = this.dialog()
      return dialog ? [...dialog.querySelectorAll(FOCUSABLE)].filter((node) => node.getClientRects().length) : []
    },

    /**
     * The panel changed size in the page: brings it into view, and gives
     * focus to its first control when the one that was pressed is gone, as
     * Start, Expand and Shrink each are.
     */
    settle() {
      this.$nextTick(() => {
        // Wide, its top goes under the site's header. In its column, it is
        // brought to the middle.
        this.$refs.demoPanel?.scrollIntoView?.({ block: this.spread ? 'start' : 'center', behavior: 'smooth' })
        const active = document.activeElement
        const lost = !active || active === document.body || !active.isConnected || !active.getClientRects().length
        const refs = this.$refs.panel?.$refs || {}
        if (lost) (refs.shrink || refs.expand || this.focusables()[0])?.focus({ preventScroll: true })
      })
    },

    /**
     * Lifts the panel over the page: holds its place in the section, keeps
     * the page behind from scrolling, and moves focus to Close.
     */
    lift() {
      this.held = this.dialog()?.offsetHeight || 0
      this.opener = document.activeElement
      this.overflow = document.documentElement.style.overflow
      document.documentElement.style.overflow = 'hidden'
      document.addEventListener('keydown', this.onKeydown)
      document.addEventListener('focusin', this.onFocusin)
      this.$nextTick(() => (this.$refs.panel?.$refs.close || this.dialog())?.focus())
    },

    /**
     * Puts the panel back in the section, and focus back on the control that
     * lifted it. When that control is gone, as Start is once the demo runs,
     * or there was none, as after the reload, focus goes to Expand, or to the
     * panel's first control after Stop.
     */
    lower() {
      document.removeEventListener('keydown', this.onKeydown)
      document.removeEventListener('focusin', this.onFocusin)
      document.documentElement.style.overflow = this.overflow || ''
      this.held = 0
      const opener = this.opener
      this.opener = null
      this.$nextTick(() => {
        const kept = opener && opener !== document.body && opener.isConnected && opener.getClientRects().length
        const back = kept ? opener : this.$refs.panel?.$refs.shrink || this.$refs.panel?.$refs.expand || this.focusables()[0]
        back?.focus()
      })
    },

    /**
     * Escape closes the overlay, and Tab goes round inside it.
     *
     * @param {KeyboardEvent} event - The key pressed.
     */
    onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        this.closeOverlay()
        return
      }
      if (event.key !== 'Tab') return
      const items = this.focusables()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const outside = !this.dialog().contains(active)
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    },

    /**
     * Focus that leaves the overlay, such as Tab out of the frame, which this
     * page hears no keys from, is brought back to its first control.
     *
     * @param {FocusEvent} event - The focus that moved.
     */
    onFocusin(event) {
      const dialog = this.dialog()
      if (dialog && !dialog.contains(event.target)) this.focusables()[0]?.focus()
    },
  },
}
</script>
