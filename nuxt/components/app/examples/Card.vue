<template>
  <!-- The example's name is its anchor, so a link to the page can point at one
       example. The margin keeps the card clear of the site's header. The box
       that clips the rows to the card's corners is inside the anchor, since a
       browser gives no such margin to an element that clips. -->
  <article :id="example.name" style="scroll-margin-top: 5rem">
    <div class="rounded-box border border-base-300 bg-base-100 overflow-hidden">
      <header class="px-5 py-4">
        <h3 class="text-lg font-semibold" v-text="example.title" />
        <p v-if="example.description" class="mt-1 text-sm text-base-content/70" v-text="example.description" />
      </header>

      <ul class="border-t border-base-300 divide-y divide-base-300">
        <li
          v-for="row of example.rows"
          :key="row.key"
          :data-examples-row="row.key"
          :aria-current="row.key === chosen ? 'true' : null"
          class="examples-row px-5 py-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3"
          :class="row.key === chosen ? 'bg-base-200' : null"
        >
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h4 class="font-semibold">Druxt {{ row.line }}</h4>
              <span v-if="row.compat" class="badge badge-sm badge-outline h-auto whitespace-nowrap">Compatibility layer</span>
            </div>
            <p v-if="stack(row) || row.license" class="mt-0.5 text-sm text-base-content/70">
              {{ stack(row) }}<template v-if="stack(row) && row.license"> · </template><span v-if="row.license" data-examples-licence>Licence: {{ row.license }}</span>
            </p>
          </div>

          <!-- Each link says what it is of, for a reader who hears it out of
               its row. -->
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="runnable(row)"
              type="button"
              :aria-label="`Run ${row.title} on ${lineOf(row)}`"
              class="btn btn-sm btn-primary"
              @click="$emit('run', row)"
            >Run</button>
            <a
              v-for="link of links(row)"
              :key="link.kind"
              :href="link.href"
              target="_blank"
              rel="noopener"
              :aria-label="`${link.label} of ${row.title} on ${lineOf(row)}`"
              class="btn btn-sm btn-ghost border-base-300"
            >{{ link.text }}<span class="ml-1 text-base-content/60" aria-hidden="true">&nearr;</span></a>
          </div>

          <div v-if="row.features.length" class="w-full">
            <ul class="flex flex-wrap gap-1.5" aria-label="What it shows">
              <li
                v-for="feature of row.features"
                :key="feature.name"
                data-examples-feature
                class="badge badge-sm h-auto whitespace-nowrap"
                :class="feature.drupalOnly ? 'badge-outline' : 'badge-ghost'"
              >{{ labelOf(labels, 'features', feature.name) }}<template v-if="feature.drupalOnly"> · needs Drupal</template></li>
            </ul>
            <p v-if="row.features.some((feature) => feature.drupalOnly)" class="mt-2 text-xs text-base-content/70">
              Needs Drupal: it works against a real Drupal backend, and not in the browser demo, which runs on a mock.
            </p>
          </div>
        </li>
      </ul>
    </div>
  </article>
</template>

<script>
import { demoOf, labelOf, lineOf, rendererOf } from '~/lib/examples'

/** A row's links, in the order they are drawn: what each is called, and what it is of. */
const LINKS = [
  { kind: 'repository', text: 'Code', label: 'Code' },
  { kind: 'stackblitz', text: 'StackBlitz', label: 'StackBlitz project' },
  { kind: 'site', text: 'Live site', label: 'Live site' },
]

/**
 * One example, as a card: its title and description, and a row for each
 * Druxt line it is on. A row has the line, what renders it, its UI framework,
 * its licence, what it shows and its own links, and Run when it can run in a
 * browser tab.
 *
 * It holds no state. Run emits `run` with the row, and the list around it
 * shows that row's demo in the page's one panel. The row in the panel is
 * marked as the current one.
 */
export default {
  props: {
    /** An example from lib/examples.js's collect(): `{ name, title, description, rows }`. */
    example: { type: Object, required: true },
    /** The registry's names for a UI framework and a feature, by kind. */
    labels: { type: Object, default: () => ({}) },
    /** The key of the row the demo panel shows, when it shows one. */
    chosen: { type: String, default: null },
  },

  methods: {
    labelOf,
    lineOf,

    /**
     * What a row is built with: its renderer and its UI framework.
     *
     * @param {object} row - The row.
     * @returns {string} Such as `Nuxt 4 · Tailwind CSS`.
     */
    stack(row) {
      return [rendererOf(row, this.labels), row.ui && labelOf(this.labels, 'ui', row.ui)].filter(Boolean).join(' · ')
    },

    /**
     * Whether a row can run in the page's demo panel.
     *
     * @param {object} row - The row.
     * @returns {boolean} True when the registry gives it a StackBlitz project.
     */
    runnable(row) {
      return Boolean(demoOf(row))
    },

    /**
     * The links a row has.
     *
     * @param {object} row - The row.
     * @returns {Array<{ kind: string, text: string, label: string, href: string }>} Each link the registry gives it.
     */
    links(row) {
      return LINKS.filter(({ kind }) => row.links[kind]).map((link) => ({ ...link, href: row.links[link.kind] }))
    },
  },
}
</script>

<style scoped>
/* The row in the demo panel has a bar down its side as well as a tint, so it
   is told by more than colour. A shadow draws it, since a border here would
   take the colour of the lines between the rows. */
.examples-row[aria-current='true'] {
  box-shadow: inset 4px 0 0 hsl(var(--p));
}
</style>
