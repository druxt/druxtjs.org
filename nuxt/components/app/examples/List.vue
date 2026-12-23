<template>
  <section class="not-prose my-6" data-examples>
    <div v-if="heading || text" class="max-w-5xl mb-6">
      <h2 v-if="heading" class="text-2xl font-semibold" v-text="heading" />
      <p v-if="text" class="mt-2 text-base-content/70" v-text="text" />
    </div>

    <p v-if="loading" role="status" class="text-sm text-base-content/70">Loading the examples</p>

    <!-- A registry that could not be read is not shown as one with nothing
         in it: the examples are there, and this page failed to get them. -->
    <div v-else-if="failed" class="max-w-5xl rounded-box border border-dashed border-base-300 px-6 py-10 text-center" data-examples-failed>
      <p role="alert" class="font-semibold">The examples could not be loaded.</p>
      <button type="button" class="btn btn-sm mt-4" @click="$emit('retry')">Try again</button>
    </div>

    <div v-else-if="!collected.examples.length" class="max-w-5xl rounded-box border border-dashed border-base-300 px-6 py-10 text-center" data-examples-none>
      <p class="font-semibold">No examples are listed yet</p>
      <p class="mt-1 text-sm text-base-content/70">An example appears here once it is in the Druxt examples registry.</p>
    </div>

    <template v-else>
      <!-- A filter is drawn only when the registry gives it something to
           choose between. A form of its own keeps each group's radio buttons
           apart from another list's on the same page. -->
      <form v-if="filters.length" ref="filters" class="flex flex-wrap gap-x-10 gap-y-4 mb-4" aria-label="Filter the examples" @submit.prevent>
        <fieldset v-for="filter of filters" :key="filter.name" class="min-w-0">
          <legend class="mb-2 text-xs font-semibold uppercase tracking-wider text-base-content/70">{{ filter.legend }}</legend>
          <div class="flex flex-wrap gap-2">
            <label v-for="option of filter.options" :key="option.value || 'all'" class="examples-option">
              <input v-model="wanted[filter.key]" type="radio" :name="filter.name" :value="option.value" class="sr-only">
              <span>{{ option.label }}</span>
            </label>
          </div>
        </fieldset>
      </form>

      <!-- How many are listed, announced as a filter changes it. -->
      <p role="status" class="mb-4 text-sm text-base-content/70" data-examples-count>{{ summary }}</p>

      <!-- The page's one demo panel, drawn once a reader runs an example, for
           whichever example was run last. Until then the page has no panel
           and asks nothing of StackBlitz. The panel has the whole column, as
           the cards under it have. -->
      <div ref="slot">
        <AppHomeTryDemo v-if="demo" ref="demo" :project="demo" inline class="mb-8" />
      </div>

      <!-- A gallery: one card to a row on a phone, two from a tablet, and
           three once the column is wide enough that two would each be wider
           than the screenshot they show. A row's cards are one height. -->
      <ul v-if="visible.length" class="grid gap-6 examples-grid">
        <li v-for="example of visible" :key="example.name" class="min-w-0">
          <AppExamplesCard :example="example" :labels="collected.labels" :chosen="chosen" @run="run" />
        </li>
      </ul>

      <div v-else class="max-w-5xl rounded-box border border-dashed border-base-300 px-6 py-10 text-center" data-examples-unmatched>
        <p class="font-semibold">No example is on that line with that UI framework.</p>
        <button type="button" class="btn btn-sm mt-4" @click="reset">Show all examples</button>
      </div>
    </template>
  </section>
</template>

<script>
import { collect, demoOf, keptRow, labelOf, shown } from '~/lib/examples'
import { RELOADED_NAME, START_KEY } from '~/lib/try-demo'

/**
 * The examples list: every Druxt example in the registry as a card with its
 * screenshot, in a grid, with filters by Druxt line and UI framework, and
 * one demo panel that runs whichever example a reader picks.
 *
 * lib/examples.js reads the registry, and this draws what it gives: the
 * filters are the lines and UI frameworks the registry's examples put to
 * use, so a new example, line or framework is listed with no change here.
 *
 * Run on a row, or a click on its card's screenshot, shows that row's demo
 * in the panel and starts it, as Start does in the Browser demo: components/app/home/TryDemo.vue is the panel,
 * drawn inside this section. StackBlitz runs it only in a cross-origin
 * isolated page, so a reader who came to the page by a link within the site
 * gets one reload. The panel keeps its Start across that reload, but the
 * reloaded page has no panel until a row is picked. So as the list mounts it
 * finds the row the kept Start names and picks it again, and the panel
 * mounts on that row, takes its Start back and carries on.
 */
export default {
  props: {
    heading: { type: String, default: '' },
    text: { type: String, default: '' },
    /** The registry document, as Nuxt Content reads it. None is no examples. */
    registry: { type: Object, default: null },
    /** The registry is still being read. */
    loading: { type: Boolean, default: false },
    /** The registry could not be read. Try again emits `retry`. */
    failed: { type: Boolean, default: false },
  },

  data: () => ({
    // The line and the UI framework a reader asked for. Empty is any.
    wanted: { line: '', ui: '' },
    // The key of the row the panel shows. None until a reader runs one.
    chosen: null,
    // Whether this page is the reload a Run asked for, in a browser that
    // kept no Start across it.
    reloaded: false,
  }),

  computed: {
    collected: ({ registry }) => collect(registry),
    rows: ({ collected }) => collected.examples.flatMap(({ rows }) => rows),
    visible: ({ collected, wanted }) => shown(collected.examples, wanted),
    filters({ collected }) {
      const all = { value: '', label: 'All' }
      return [
        {
          key: 'line',
          name: 'examples-line',
          legend: 'Druxt line',
          options: [all, ...collected.lines.map((line) => ({ value: line, label: line }))],
        },
        {
          key: 'ui',
          name: 'examples-ui',
          legend: 'UI framework',
          options: [all, ...collected.uis.map((ui) => ({ value: ui, label: labelOf(collected.labels, 'ui', ui) }))],
        },
        // All and one other is no choice.
      ].filter(({ options }) => options.length > 2)
    },
    summary({ collected, visible }) {
      const total = collected.examples.length
      const examples = total === 1 ? 'example' : 'examples'
      if (!visible.length) return `Showing none of ${total} ${examples}`
      return visible.length === total ? `${total} ${examples}` : `Showing ${visible.length} of ${total} ${examples}`
    },
    demo: ({ rows, chosen }) => demoOf(rows.find(({ key }) => key === chosen)),
  },

  mounted() {
    this.resume()
  },

  methods: {
    /**
     * Shows a row's demo in the panel and starts it. The panel is drawn, or
     * drawn again for this row, before it is started, and a demo that was
     * running goes back to its poster first. The row that is already running
     * is only brought into view.
     *
     * @param {object} row - The row, from lib/examples.js's collect().
     */
    run(row) {
      const same = this.chosen === row.key
      this.chosen = row.key
      this.$nextTick(() => {
        const panel = this.$refs.demo
        if (!panel) return
        if (!(same && panel.framed)) panel.startDemo(this.reloaded)
        this.$nextTick(() => this.showPanel())
      })
    },

    /**
     * Brings the panel to its reader after a Run, which may be far down the
     * list, and moves focus into it. A demo that started brings itself into
     * view, so only one that did not is scrolled to: on a phone, and in a
     * browser StackBlitz cannot embed in, the panel offers a link.
     */
    showPanel() {
      const panel = this.$refs.demo
      if (!panel) return
      if (!panel.framed) panel.$el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      const controls = panel.$refs.panel?.$refs || {}
      ;(controls.lift || panel.focusables()[0])?.focus?.({ preventScroll: true })
    },

    /**
     * Picks the row a Run was kept for across the reload that isolates the
     * page. The kept Start is left where it is: the panel takes it as it
     * mounts on that row. A browser that keeps no session storage leaves a
     * mark on the window in its place, which says only that the page was
     * reloaded. It is taken here, since no panel is mounted to take it, and
     * the next Run is told, so the page is not reloaded a second time.
     */
    resume() {
      if (window.name === RELOADED_NAME) {
        window.name = ''
        this.reloaded = true
      }
      let kept = null
      try {
        kept = window.sessionStorage.getItem(START_KEY)
      } catch (e) {
        return
      }
      const row = keptRow(kept, this.rows, Date.now(), this.panelPlace(), window.location.pathname)
      if (row) this.chosen = row.key
    },

    /**
     * The place the panel has among the page's demo panels once it is drawn,
     * which is how many are before it. A kept Start names the place of the
     * panel it was pressed in, and an editor may have put a Browser demo on
     * the same page.
     *
     * @returns {number} The place, from 0.
     */
    panelPlace() {
      const slot = this.$refs.slot
      if (typeof document === 'undefined' || !slot) return 0
      return [...document.querySelectorAll('[data-try-layout]')].filter(
        (panel) => slot.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_PRECEDING
      ).length
    },

    /** Shows every example again, and puts focus back on the filters. */
    reset() {
      this.wanted = { line: '', ui: '' }
      this.$nextTick(() => this.$refs.filters?.querySelector('input:checked')?.focus())
    },
  },
}
</script>

<style scoped>
/* The grid counts its columns from its own width, not the window's: the
   column it is in grows when a reader collapses the sidebar. A card is at
   least 19rem wide, or the whole grid on a phone, and never less than a
   third of the grid less its two gaps, which stops a fourth column. */
.examples-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, max(19rem, calc((100% - 3rem) / 3))), 1fr));
}

/* A filter's option: a radio button drawn as a pill. The button itself is
   kept for the keyboard and for a screen reader, and the pill shows its
   state, with the site's focus ring when the button has focus. */
.examples-option {
  cursor: pointer;
}

.examples-option span {
  display: inline-flex;
  align-items: center;
  min-height: 2rem;
  padding: 0 0.875rem;
  border: 1px solid hsl(var(--b3));
  border-radius: 9999px;
  background-color: hsl(var(--b1));
  color: hsl(var(--bc) / 0.8);
  font-size: 0.875rem;
  transition: border-color var(--motion-fast) var(--motion-ease), color var(--motion-fast) var(--motion-ease);
}

.examples-option:hover span {
  border-color: hsl(var(--p));
  color: hsl(var(--bc));
}

/* Chosen is told by more than colour: the text is heavier and the border
   is doubled. */
.examples-option input:checked + span {
  border-color: hsl(var(--pf));
  box-shadow: inset 0 0 0 1px hsl(var(--pf));
  background-color: hsl(var(--b2));
  color: hsl(var(--pf));
  font-weight: 600;
}

.examples-option input:focus-visible + span {
  outline: 2px solid hsl(var(--pf));
  outline-offset: 2px;
}
</style>
