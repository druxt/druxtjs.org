<template>
  <section :class="inline ? null : 'border-t border-base-300 bg-base-200'">
    <!-- The text keeps the page's column. The demo under it is wider: nine
         tenths of a window that is wider than the column. Inside another
         section the panel is drawn alone, as wide as that section. -->
    <div :class="inline ? 'grid gap-8' : 'px-6 py-20 grid gap-8'" data-try-layout>
      <div v-if="!inline" class="w-full max-w-5xl mx-auto flex flex-wrap items-end justify-between gap-x-12 gap-y-4" data-try-text>
        <div class="max-w-2xl">
          <h2 class="text-2xl font-semibold" v-text="heading" />
          <p v-if="text" class="mt-4 text-base-content/70" v-text="text" />
          <p v-if="detail" class="mt-3 text-sm text-base-content/70" v-text="detail" />
        </div>
        <AppLink v-if="linkText" class="btn btn-primary btn-sm" :to="linkUrl">{{ linkText }}</AppLink>
      </div>

      <!-- While the panel is over the page, this keeps its height, so the
           section does not close up under it. -->
      <div
        ref="demoPanel"
        class="min-w-0 w-full mx-auto"
        :style="{ maxWidth: 'max(64rem, 90vw)', scrollMarginTop: '5rem', minHeight: held ? `${held}px` : null }"
      >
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
          :poster-wide="demoProject.posterWide"
          :embed-src="demoLinks.embed"
          :frame-allow="frameAllow"
          :open-href="demoLinks.open"
          :source-href="demoLinks.source"
          @start="startDemo()"
          @stop="stopDemo"
          @loaded="send({ type: 'loaded', now: clock() })"
          @lift="liftDemo"
          @close="closeOverlay"
          @open-stackblitz="trackStackblitz"
          @source="trackSource"
        />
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
  inView,
  isolable,
  keptStart,
  keptStartAction,
  next,
  openUrl,
  RELOADED_NAME,
  sourceUrl,
  startAction,
  variant,
} from '~/lib/try-demo'
import {
  closeTryDemoEvent,
  failTryDemoEvent,
  liftTryDemoEvent,
  loadTryDemoEvent,
  openTryDemoStackblitzEvent,
  reloadTryDemoEvent,
  startTryDemoEvent,
  stopTryDemoEvent,
  viewTryDemoSourceEvent,
} from '~/lib/analytics'

/** What Tab moves between inside the panel. */
// Where a page keeps whether it is the reload a Start asked for. It is the
// page's, on its window, so every demo panel on the page reads the same one,
// and a page that opens later starts without it.
const RELOAD = Symbol.for('druxtjs:try-demo:reload')

/**
 * The page's reload: whether it is the reload a Start asked for, and whether
 * that reload has been counted.
 *
 * @returns {{ done: boolean, counted: boolean }} The window's record, made on first use.
 */
const pageReload = () => (window[RELOAD] = window[RELOAD] || { done: false, counted: false })

const FOCUSABLE = 'a[href], button:not([disabled]), iframe:not([inert]), [tabindex]:not([tabindex="-1"])'

/**
 * The Browser demo: one featured demo under a heading, two paragraphs and a
 * button to a page that lists more. The demo is wider than the text.
 * The demo is a StackBlitz frame of a GitHub repository, the Umami demo when
 * no repository is named. lib/try-demo.js holds its states, and
 * TryDemoPanel.vue draws them.
 *
 * Start runs the demo in the section, where the panel grows taller. Full
 * window lifts it over the page, at nearly the window's size, as a dialog:
 * focus moves into it, Tab stays in it, the page behind does not scroll, and
 * Escape, Close or a click on the dimmed page puts it back in the section,
 * still running. Only the panel's classes change between the two, so the
 * frame is never moved or made again and the demo does not restart.
 *
 * StackBlitz runs the frame only in a cross-origin isolated page, and only
 * the front page and the examples page are sent isolated
 * (server/isolation.js). A reader who reached one of them by client-side
 * navigation gets one reload, and the Start is kept across it. On any other
 * page Start fails at once, with a link that opens the demo in a new tab.
 * Each interaction is a GA4 event from lib/analytics.js, sent through $track.
 *
 * The examples list draws it inside its own section, for the example a
 * reader picks: `project` is that example's demo, and `inline` leaves the
 * band and the text to the section around it.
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
    // A demo already described in full, as lib/try-demo.js's demoFrom()
    // gives one, drawn in place of the repository and branch inputs.
    project: { type: Object, default: undefined },
    // Inside another component's section: the panel alone, with no band,
    // padding or text of its own.
    inline: { type: Boolean, default: false },
  },

  data: () => ({
    // The demo panel's state, from lib/try-demo.js.
    demo: initial(),
    // The same on the server and until mount, so that hydration agrees.
    demoVariant: DEMO.embed ? 'embed' : 'link',
    // What the running frame was offered as. A window narrowed while the
    // frame is open changes the offer, and the frame's events keep this.
    startedVariant: null,
    // The panel's height in the section, kept while it is over the page.
    held: 0,
  }),

  computed: {
    demoProject: ({ project, repository, branch }) => project || demoFor({ repo: repository, branch }),
    frameAllow: () => FRAME_ALLOW,
    overlay: ({ demo }) => demo.view === 'overlay',
    // The frame is in the page, so the panel is at its running height.
    framed: ({ demo }) => framed(demo),
    // What every demo event names: the panel's variant, the demo and where it is.
    demoContext: ({ demoVariant, startedVariant, demoProject, demo }) => ({
      variant: (framed(demo) && startedVariant) || demoVariant,
      demo: demoProject.repo,
      view: demo.view,
    }),
    demoLinks: ({ demoProject }) => ({ embed: embedUrl(demoProject), open: openUrl(demoProject), source: sourceUrl(demoProject) }),
    demoElapsed: ({ demo }) => elapsed(demo),
  },

  watch: {
    // A second's tick while the demo starts, for its elapsed time and its timeout.
    'demo.status'(status) {
      clearInterval(this.demoTimer)
      if (status === 'starting') this.demoTimer = setInterval(() => this.tick(), 1000)
      // A control that had focus can go with the state it belonged to, as
      // the card's Stop does once the frame loads. Read before the panel is
      // drawn again, and only that focus is moved.
      if (typeof document !== 'undefined' && this.dialog()?.contains(document.activeElement))
        this.$nextTick(() => this.refocus())
    },

    // An editor named another repository or branch: the frame would load it
    // under the first demo's clock and state, so the panel goes back to its
    // poster.
    'demoLinks.embed'() {
      this.resetDemo()
    },

    // Runs before the panel is drawn in its new view, so the section's
    // height and the focused control are read from the page as it was.
    'demo.view'(view) {
      if (typeof document === 'undefined') return
      if (view === 'overlay') this.lift()
      else this.lower()
    },

    // The panel grows as the demo starts and shrinks as it stops.
    // A demo that timed out while its reader was elsewhere on the page is
    // left where it is: the page does not scroll back, and focus stays put.
    framed() {
      if (typeof document === 'undefined' || this.overlay) return
      if (!this.framed && this.demo.reason === 'timeout' && !this.attended()) return
      this.settle()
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

    this.takeReloadMark()

    // A Start that reloaded the page to isolate it: bring the section into
    // view and carry on, once.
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
      // An event that ends a frame's start, as a load or a timeout, names
      // the variant the frame started as, not what the window is offered now.
      const context =
        framed(before) && this.startedVariant ? { ...this.demoContext, variant: this.startedVariant } : this.demoContext
      // A frame that loaded and a start that timed out are each sent once,
      // as the state changes. A start refused before it began is sent each
      // time, since each is a Start a reader pressed.
      if (before.status === 'starting' && this.demo.status === 'loaded')
        this.$track(...loadTryDemoEvent(context, this.clock() - before.startedAt))
      if (this.demo.status === 'failed' && (event.type === 'fail' || before.status !== 'failed'))
        this.$track(...failTryDemoEvent(context, this.demo.reason))
    },

    /**
     * The time on the page's monotonic clock, which a change to the system
     * clock does not move. The frame's start, its timeout and how long it was
     * open are all read from it. A kept Start is not: it has to outlast the
     * page, so it keeps the wall clock.
     *
     * @returns {number} Milliseconds.
     */
    clock() {
      return window.performance?.now?.() ?? Date.now()
    },

    /** A second's tick while the demo starts, for its elapsed time and its timeout. */
    tick() {
      this.send({ type: 'tick', now: this.clock() })
    },

    /** Puts a started or failed demo back on its poster, when its project changes under it. */
    resetDemo() {
      if (this.demo.status !== 'poster') this.send({ type: 'stop' })
    },

    /** Lifts a started demo over the page. */
    liftDemo() {
      if (!framed(this.demo) || this.overlay) return
      this.$track(...liftTryDemoEvent(this.demoContext))
      this.send({ type: 'lift' })
    },

    /** Puts the demo back in the section, still running. */
    closeOverlay() {
      if (!this.overlay) return
      this.$track(...closeTryDemoEvent(this.demoContext))
      this.send({ type: 'close' })
    },

    /** Stops the demo, with how long its frame had been open, and puts the panel back on its poster. */
    stopDemo() {
      if (framed(this.demo)) this.$track(...stopTryDemoEvent(this.demoContext, this.clock() - this.demo.startedAt))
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
     * Starts the demo in an isolated page, in the section. A page the server
     * isolates, reached by client-side navigation, reloads once to become
     * isolated. Any other page is never isolated, and fails at once in the
     * section with a link to a new tab.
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
      // A page that is already the reload a Start asked for, from this panel
      // or another, fails here when it is still not isolated, and is not
      // reloaded again, however many times Start is pressed.
      const reload = pageReload()
      if (reloaded) reload.done = true
      const action = startAction({
        isolated: window.crossOriginIsolated === true,
        reloaded: reload.done,
        isolable: isolable(path),
      })
      // The Start is sent from the reloaded page, so it is counted once and
      // is not lost with the page it was pressed on. A browser that keeps no
      // session storage still gets the isolated page, and its reader presses
      // Start again there. Its window is named, so that second Start knows
      // the reload has been tried.
      if (action === 'reload') {
        if (!this.keepStart()) window.name = RELOADED_NAME
        // With its query, so a reader on a live render gets one again.
        window.location.assign(path + (window.location.search || ''))
        return
      }
      this.$track(...startTryDemoEvent(this.demoContext))
      // The reload is counted once, with the first Start on the reloaded page.
      if (reload.done && !reload.counted) {
        reload.counted = true
        this.$track(...reloadTryDemoEvent(this.demoContext))
      }
      if (action !== 'start') {
        this.send({ type: 'fail', reason: 'isolation' })
        return
      }
      this.startedVariant = this.demoVariant
      this.send({ type: 'start', now: this.clock() })
    },

    /**
     * Takes the mark a Start left on the window when it reloaded the page
     * and session storage kept nothing. The mark is cleared as the page
     * opens, so it is never read on a later page.
     */
    takeReloadMark() {
      if (window.name !== RELOADED_NAME) return
      window.name = ''
      pageReload().done = true
    },

    /**
     * This panel's place among the page's demo panels, which is the same on
     * the reloaded page. Two panels may show one demo, and the reader's
     * Start belongs to the one they pressed it in.
     *
     * @returns {number} The place, from 0.
     */
    demoPlace() {
      if (typeof document === 'undefined' || !this.$el) return 0
      const panels = [...(document.querySelectorAll?.('[data-try-layout]') || [])]
      return Math.max(0, panels.findIndex((panel) => this.$el.contains(panel)))
    },

    /**
     * Keeps a reader's Start across the reload that isolates the page, naming
     * the demo that was started and the panel it was started in.
     *
     * @returns {boolean} False when the browser keeps no session storage.
     */
    keepStart() {
      try {
        window.sessionStorage.setItem(START_KEY, keptStart(this.demoProject, Date.now(), this.demoPlace(), window.location.pathname))
        return true
      } catch (e) {
        return false
      }
    },

    /**
     * Takes back a Start kept across the reload for this panel's demo, and
     * forgets it. A Start left by a reload that never finished is forgotten
     * and not carried on.
     *
     * @returns {boolean} Whether there was one.
     */
    takeStart() {
      try {
        const kept = window.sessionStorage.getItem(START_KEY)
        const action = keptStartAction(kept, this.demoProject, Date.now(), this.demoPlace(), window.location.pathname)
        if (action === 'leave') return false
        window.sessionStorage.removeItem(START_KEY)
        return action === 'take'
      } catch (e) {
        return false
      }
    },

    /**
     * Carries on a Start kept across the reload. The kept Start is taken
     * first, and the page is marked as the reload, so a page that is still
     * not isolated fails and does not reload again. A window that became too
     * narrow for the frame during the reload keeps that mark and its link to
     * StackBlitz, and the Start is dropped.
     *
     * @returns {boolean} Whether the demo was started.
     */
    resumeStart() {
      if (!this.takeStart()) return false
      pageReload().done = true
      if (this.demoVariant !== 'embed') return false
      this.startDemo(true)
      return true
    },

    /**
     * Whether the reader is still at the panel: it is in the window, or
     * focus is inside it.
     *
     * @returns {boolean} True when the panel may move the page and take focus.
     */
    attended() {
      const panel = this.$refs.demoPanel
      if (!panel) return true
      if (panel.contains?.(document.activeElement)) return true
      return inView(panel.getBoundingClientRect?.(), window.innerHeight)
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
     * Start and Stop each are.
     */
    settle() {
      this.$nextTick(() => {
        // Running, its top goes under the site's header. On its poster, it
        // is brought to the middle.
        this.$refs.demoPanel?.scrollIntoView?.({ block: this.framed ? 'start' : 'center', behavior: 'smooth' })
        this.refocus()
      })
    },

    /**
     * Gives focus to the panel's main control when the control that had it
     * is gone: Close over the page, Full window in it, or the first there is.
     */
    refocus() {
      const active = document.activeElement
      const lost = !active || active === document.body || !active.isConnected || !active.getClientRects().length
      const refs = this.$refs.panel?.$refs || {}
      if (lost) (refs.close || refs.lift || this.focusables()[0])?.focus({ preventScroll: true })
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
     * or there was none, as after the reload, focus goes to Full window, or to the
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
        const back = kept ? opener : this.$refs.panel?.$refs.lift || this.focusables()[0]
        back?.focus()
      })
    },

    /**
     * Escape closes the overlay, and Tab goes round inside it. The layout's
     * search shortcuts stop here: search would open under the overlay, which
     * keeps the focus.
     *
     * @param {KeyboardEvent} event - The key pressed.
     */
    onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        this.closeOverlay()
        return
      }
      const search = ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') || event.key === '/'
      if (search) {
        if (event.key !== '/') event.preventDefault()
        event.stopPropagation()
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
