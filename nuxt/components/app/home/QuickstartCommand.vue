<template>
  <!-- The advanced panel rewrites this command for the chosen starter kit and runner. -->
  <div class="mt-8 w-full max-w-2xl mx-auto">
    <div class="flex items-center gap-2 rounded-btn bg-base-100 border border-base-300 px-4 py-2 text-left">
      <code class="flex-1 min-w-0 overflow-x-auto text-sm font-mono whitespace-nowrap">{{ command }}</code>
      <button
        type="button"
        class="btn btn-xs btn-ghost flex-shrink-0"
        :aria-label="'Copy ' + command"
        @click="copy"
      >{{ copyLabel }}</button>
    </div>

    <div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 text-sm text-base-content/70 hover:text-base-content"
        :aria-expanded="advanced ? 'true' : 'false'"
        :aria-controls="`quickstart-advanced-${_uid}`"
        @click="advanced = !advanced"
      >
        <span aria-hidden="true" class="inline-block w-3 text-center">{{ advanced ? '−' : '+' }}</span>
        Advanced
      </button>

      <!-- Its marker shows a demo left open in StackBlitz while the panel is
           closed. A comment inside the button would break hydration. -->
      <button
        type="button"
        class="inline-flex items-center gap-1.5 text-sm text-base-content/70 hover:text-base-content"
        :aria-expanded="demo.open ? 'true' : 'false'"
        :aria-controls="`quickstart-demo-${_uid}`"
        @click="toggleDemo"
      >
        <span aria-hidden="true" class="inline-block w-3 text-center">{{ demo.open ? '−' : '+' }}</span>
        Try it in your browser
        <span v-if="!demo.open && demoFramed" class="badge badge-success badge-sm" data-try-open>open</span>
      </button>
    </div>

    <div
      v-show="advanced"
      :id="`quickstart-advanced-${_uid}`"
      class="mt-3 rounded-box border border-base-300 bg-base-100 p-4 text-left flex flex-col gap-4"
    >
      <!-- Hidden while only one starter kit is enabled. -->
      <fieldset v-if="kits.length > 1">
        <legend class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2">Starter kit</legend>
        <div class="grid gap-2 sm:grid-cols-2">
          <label
            v-for="option of kits"
            :key="option.repo"
            class="flex gap-3 items-start rounded-btn border p-3 cursor-pointer transition-colors"
            :class="repo === option.repo ? 'border-primary bg-base-200' : 'border-base-300 hover:border-primary'"
          >
            <!-- Tailwind 2 spells this `flex-shrink-0`; `shrink-0` generates nothing. -->
            <input
              v-model="repo"
              type="radio"
              :name="`quickstart-${_uid}`"
              class="radio radio-sm radio-primary mt-0.5 flex-shrink-0"
              :value="option.repo"
            >
            <span class="min-w-0">
              <span class="block text-sm font-medium">{{ option.title }}</span>
              <span class="block text-xs text-base-content/70">{{ option.description }}</span>
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset v-if="runners.length > 1">
        <legend class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2">Run with</legend>
        <div class="flex flex-wrap gap-2">
          <label
            v-for="option of runners"
            :key="option.value"
            class="flex items-center gap-2 rounded-btn border px-3 py-2 cursor-pointer text-sm transition-colors"
            :class="runner === option.value ? 'border-primary bg-base-200 font-medium' : 'border-base-300 hover:border-primary'"
          >
            <input v-model="runner" type="radio" :name="`runner-${_uid}`" class="radio radio-sm radio-primary flex-shrink-0" :value="option.value">
            {{ option.label }}
          </label>
        </div>
      </fieldset>

      <p class="text-xs text-base-content/70">
        Every quickstart is a template repository with Drupal and Nuxt in one tree.
        <a :href="'https://github.com/druxt/' + repo" target="_blank" rel="noopener">View {{ repo }} on GitHub</a>.
      </p>
    </div>

    <!-- Mounted the first time it opens, and kept after, so that closing the
         panel hides an open demo without stopping it. -->
    <div v-show="demo.open" :id="`quickstart-demo-${_uid}`" class="mt-3">
      <AppHomeTryDemoPanel
        v-if="demoOpened"
        :status="demo.status"
        :elapsed="demoElapsed"
        :reason="demo.reason"
        :variant="demoVariant"
        :title="demoProject.title"
        :poster="demoProject.poster"
        :embed-src="demoLinks.embed"
        :frame-allow="frameAllow"
        :open-href="demoLinks.open"
        :source-href="demoLinks.source"
        @start="startDemo()"
        @stop="stopDemo"
        @loaded="send({ type: 'loaded' })"
        @open-stackblitz="trackStackblitz"
        @source="trackSource"
      />
    </div>
  </div>
</template>

<script>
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
  next,
  openUrl,
  sourceUrl,
  startAction,
  variant,
} from '~/lib/try-demo'
import {
  expandTryDemoEvent,
  failTryDemoEvent,
  loadTryDemoEvent,
  openTryDemoStackblitzEvent,
  reloadTryDemoEvent,
  startTryDemoEvent,
  stopTryDemoEvent,
  viewTryDemoSourceEvent,
} from '~/lib/analytics'

/** The parts of a line an editor writes as "one | two | three". */
const parts = (line) => String(line).split('|').map((part) => part.trim())

/** A command's line: its label, then the command, which may hold pipes of its own. */
const labelled = (line) => {
  const [label, ...command] = String(line).split('|')
  return [label.trim(), command.join('|').trim()]
}

/**
 * The front page's quickstart command, with a panel that rewrites it for the
 * chosen starter kit and runner.
 *
 * An editor sets both lists, a line each: a command is its label and the
 * command, where `{repo}` stands for the chosen starter kit, and a starter kit
 * is its repository under github.com/druxt, its title and its description.
 *
 * Beside the panel, "Try it in your browser" runs the Umami demo on
 * StackBlitz, by lib/try-demo.js and TryDemoPanel.vue.
 */
export default {
  props: {
    commands: {
      type: Array,
      default: () => [
        'giget | npx giget@1 gh:druxt/{repo}#develop my-druxt-site --install',
        'DevPod | devpod up github.com/druxt/{repo}',
      ],
    },
    starterKits: {
      type: Array,
      default: () => ['quickstart | Druxt Quickstart | Drupal 11, Nuxt 2 and Druxt in one repository.'],
    },
  },

  data: () => ({
    advanced: false,
    copied: false,
    copyFailed: false,
    // The chosen starter kit's repository and the chosen command's place in
    // the list; the first of each until the reader picks.
    picked: null,
    runner: 0,
    // The demo panel's state, from lib/try-demo.js.
    demo: initial(),
    demoOpened: false,
    // The same on the server and until mount, so that hydration agrees.
    demoVariant: DEMO.embed ? 'embed' : 'link',
  }),

  computed: {
    // The commands a reader can run with: a label and a command each.
    runners: ({ commands }) =>
      commands
        .map(labelled)
        .filter(([label, command]) => label && command)
        .map(([label, command], value) => ({ value, label, command })),

    // The starter kits currently offered.
    kits: ({ starterKits }) =>
      starterKits
        .map(parts)
        .filter(([repo]) => repo)
        .map(([repo, title, description]) => ({ repo, title: title || repo, description: description || '' })),

    repo: {
      get: ({ picked, kits }) => (kits.some((kit) => kit.repo === picked) ? picked : (kits[0] || {}).repo || 'quickstart'),
      set(repo) {
        this.picked = repo
      },
    },

    // Copy button label.
    copyLabel: ({ copied, copyFailed }) => {
      if (copyFailed) return 'Copy failed'
      return copied ? 'Copied' : 'Copy'
    },

    demoProject: () => DEMO,
    frameAllow: () => FRAME_ALLOW,
    // What every demo event names: the panel's variant and the demo.
    demoContext: ({ demoVariant }) => ({ variant: demoVariant, demo: DEMO.repo }),
    demoLinks: () => ({ embed: embedUrl(DEMO), open: openUrl(DEMO), source: sourceUrl(DEMO) }),
    demoFramed: ({ demo }) => framed(demo),
    demoElapsed: ({ demo }) => elapsed(demo),

    /** One command block, rewritten by the repo and runner pickers. */
    command: ({ runners, runner, repo }) => ((runners[runner] || runners[0] || {}).command || '').split('{repo}').join(repo),
  },

  watch: {
    // A second's tick while the demo starts, for its elapsed time and its timeout.
    'demo.status'(status) {
      clearInterval(this.demoTimer)
      if (status === 'starting') this.demoTimer = setInterval(() => this.send({ type: 'tick', now: Date.now() }), 1000)
    },

    command() {
      this.operation++
      this.copied = false
      this.copyFailed = false
    },
  },

  created() {
    // Counts copies and changes of command, so that a copy which ends after
    // either reports nothing. It is not rendered, so it is not in data.
    this.operation = 0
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
    if (this.takeStart()) {
      this.send({ type: 'toggle' })
      this.startDemo(true)
      this.$nextTick(() => this.$el.querySelector?.(`#quickstart-demo-${this._uid}`)?.scrollIntoView?.({ block: 'center' }))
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
     * Starts the demo in an isolated page. A page that is not isolated, one
     * reached by client-side navigation, reloads once to become so.
     *
     * @param {boolean} [reloaded] - Whether this page is the reload a Start asked for.
     */
    startDemo(reloaded = false) {
      const action = startAction({ isolated: window.crossOriginIsolated === true, reloaded })
      // The Start is sent from the reloaded page, so it is counted once and
      // is not lost with the page it was pressed on.
      if (action === 'reload' && this.keepStart()) {
        window.location.assign('/')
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
     * Keeps a reader's Start across the reload that isolates the page.
     *
     * @returns {boolean} False when the browser keeps no session storage.
     */
    keepStart() {
      try {
        window.sessionStorage.setItem(START_KEY, '1')
        return true
      } catch (e) {
        return false
      }
    },

    /**
     * Takes back a Start kept across the reload, and forgets it.
     *
     * @returns {boolean} Whether there was one.
     */
    takeStart() {
      try {
        const kept = window.sessionStorage.getItem(START_KEY) === '1'
        window.sessionStorage.removeItem(START_KEY)
        return kept
      } catch (e) {
        return false
      }
    },

    async copy() {
      const operation = ++this.operation
      try {
        await navigator.clipboard.writeText(this.command)
        // The reader picked another command, or copied again, in the meantime.
        if (operation !== this.operation) return
        this.copied = true
        this.copyFailed = false
        // gtag() is defined only by the production analytics snippet, so this
        // is a no-op in dev, preview and SSR.
        window.gtag?.('event', 'copy_quickstart_command', { repo: this.repo, runner: ((this.runners[this.runner] || {}).label || '').toLowerCase() })
      } catch (e) {
        // navigator.clipboard is absent on non-secure origins, and can be denied.
        if (operation !== this.operation) return
        this.copyFailed = true
        setTimeout(() => {
          if (operation === this.operation) this.copyFailed = false
        }, 2000)
      }
    },
  },
}
</script>
