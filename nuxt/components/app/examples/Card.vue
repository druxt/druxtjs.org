<template>
  <!-- The example's name is its anchor, so a link to the page can point at one
       example. The margin keeps the card clear of the site's header. The box
       that clips the card to its corners is inside the anchor, since a
       browser gives no such margin to an element that clips. Both fill the
       card's place in the grid, so the cards of one row end level. -->
  <article :id="example.name" class="h-full" style="scroll-margin-top: 5rem">
    <div class="h-full flex flex-col rounded-box border border-base-300 bg-base-100 overflow-hidden">
      <!-- The example's screenshot, or what it is built with drawn in the
           same box, so every card has the one shape. A click on it runs the
           example, as a click on a picture is expected to. It is no button
           and says nothing: Run, in the row, is the control a keyboard
           reaches and a screen reader hears, and it would say the same
           thing twice. -->
      <div
        :data-examples-shot="example.poster ? 'picture' : 'drawn'"
        class="examples-shot relative border-b border-base-300 bg-base-200 overflow-hidden"
        :class="first ? 'cursor-pointer' : null"
        @click="runFirst"
      >
        <!-- The registry's poster, which the demo panel draws at this size.
             It is cropped from its top, where a site has its header. -->
        <img
          v-if="example.poster"
          :src="example.poster"
          alt=""
          width="760"
          height="560"
          loading="lazy"
          decoding="async"
          class="absolute inset-0 w-full h-full object-cover object-top"
        >
        <div v-else aria-hidden="true" class="absolute inset-0 flex flex-col">
          <div class="flex items-center gap-1.5 h-7 px-3 border-b border-base-300">
            <span v-for="dot of 3" :key="dot" class="w-2 h-2 rounded-full bg-base-300" />
          </div>
          <div class="flex-1 min-h-0 flex flex-col justify-end p-4">
            <p class="text-3xl sm:text-4xl font-bold tracking-tight leading-none text-base-content/60" v-text="built[0]" />
            <p v-if="built[1]" class="mt-2 text-base sm:text-lg font-semibold leading-tight text-base-content/60" v-text="built[1]" />
          </div>
        </div>
        <span v-if="first" aria-hidden="true" class="examples-shot-run" />
      </div>

      <!-- An example on one line, as most are, is a card and no list: its
           line, its stack and what it shows follow its description, and its
           actions are at the card's foot. On several lines, each is a row
           with actions of its own. The row in the demo panel is marked, and
           the one row of a card marks all the card says. -->
      <div class="flex-1 flex flex-col" :class="single && example.rows[0].key === chosen ? 'examples-current bg-base-200' : null">
        <header class="px-4 pt-4 pb-3">
          <h3 class="text-lg font-semibold leading-snug" v-text="example.title" />
          <p v-if="example.description" class="mt-1 text-sm text-base-content/70" v-text="example.description" />
        </header>

        <component :is="single ? 'div' : 'ul'" class="flex-1 flex flex-col" :class="single ? null : 'border-t border-base-300 divide-y divide-base-300'">
          <component
            :is="single ? 'div' : 'li'"
            v-for="row of example.rows"
            :key="row.key"
            :data-examples-row="row.key"
            :aria-current="row.key === chosen ? 'true' : null"
            class="px-4 flex flex-col"
            :class="[single ? 'flex-1 pt-3 pb-4' : 'py-4', !single && row.key === chosen ? 'examples-current bg-base-200' : null]"
          >
            <!-- One run of text, so the line and the stack wrap as a sentence
                 does in a card of any width. A dot between two of its parts
                 keeps to the part before it, so no line begins with one. -->
            <div class="text-sm">
              <h4 class="inline mr-1.5 font-semibold">Druxt {{ row.line }}</h4>
              <span v-if="row.compat" class="badge badge-sm badge-outline h-auto whitespace-nowrap mr-1.5 align-middle">Compatibility layer</span>
              <p v-if="stack(row) || row.license" class="inline text-base-content/70">
                {{ stack(row) }}<template v-if="stack(row) && row.license">&nbsp;· </template><span v-if="row.license" data-examples-licence>Licence: {{ row.license }}</span>
              </p>
            </div>

            <template v-if="row.features.length">
              <ul class="mt-3 flex flex-wrap gap-1.5" aria-label="What it shows">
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
            </template>

            <!-- Each link says what it is of, for a reader who hears it out of
                 its row. The links are drawn close, so Run and two of them
                 keep to one line in the narrowest card the grid makes. -->
            <div v-if="runnable(row) || links(row).length" data-examples-actions class="flex flex-wrap items-center gap-2" :class="single ? 'mt-auto pt-4' : 'mt-3'">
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
                class="btn btn-sm btn-ghost border-base-300 px-2"
              >{{ link.text }}<span class="ml-0.5 text-base-content/60" aria-hidden="true">&nearr;</span></a>
            </div>
          </component>
        </component>
      </div>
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
 * One example, as a card: its screenshot, its title and description, and
 * each Druxt line it is on. A line has what renders it, its UI framework,
 * its licence, what it shows and its own links, and Run when it can run in a
 * browser tab.
 *
 * It holds no state. Run emits `run` with the row, as does a click on the
 * screenshot for the first row that can run, and the list around it shows
 * that row's demo in the page's one panel. The row in the panel is marked as
 * the current one.
 */
export default {
  props: {
    /** An example from lib/examples.js's collect(): `{ name, title, description, poster, rows }`. */
    example: { type: Object, required: true },
    /** The registry's names for a renderer, a UI framework and a feature, by kind. */
    labels: { type: Object, default: () => ({}) },
    /** The key of the row the demo panel shows, when it shows one. */
    chosen: { type: String, default: null },
  },

  computed: {
    /** Whether the example is on one line, of those a filter leaves. */
    single: ({ example }) => example.rows.length === 1,

    /** The first row that can run in a browser tab, which a click on the picture runs. */
    first: ({ example }) => example.rows.find((row) => demoOf(row)) || null,

    /**
     * What is drawn in place of a screenshot: the names of what renders the
     * example and of its UI framework, as its newest line has them, or the
     * example's own name when the registry gives neither.
     */
    built({ example, labels }) {
      const [{ renderer, ui }] = example.rows
      const names = [renderer && labelOf(labels, 'renderer', renderer), ui && labelOf(labels, 'ui', ui)].filter(Boolean)
      return names.length ? names : [example.title]
    },
  },

  methods: {
    labelOf,
    lineOf,

    /** Runs the first row that can run. A card with none does nothing. */
    runFirst() {
      if (this.first) this.$emit('run', this.first)
    },

    /**
     * What a row is built with: its renderer and its UI framework.
     *
     * @param {object} row - The row.
     * @returns {string} Such as `Nuxt 4 · Tailwind CSS`, with a space that does not break before the dot.
     */
    stack(row) {
      return [rendererOf(row, this.labels), row.ui && labelOf(this.labels, 'ui', row.ui)].filter(Boolean).join('\u00a0· ')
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
/* One shape for every card's picture, whatever the screenshot's own. This
   Tailwind version has no class for it. */
.examples-shot {
  aspect-ratio: 16 / 10;
}

/* A play mark over a picture that runs its example, shown while the pointer
   is on it. It is drawn here and holds no text, so it adds nothing to what
   the card says. */
.examples-shot-run {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: hsl(var(--n) / 0.25);
  opacity: 0;
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.examples-shot-run::before {
  content: '';
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 9999px;
  background-color: hsl(var(--b1));
  box-shadow: 0 1px 3px hsl(var(--n) / 0.3);
}

.examples-shot-run::after {
  content: '';
  position: absolute;
  margin-left: 0.25rem;
  border-style: solid;
  border-width: 0.625rem 0 0.625rem 1rem;
  border-color: transparent transparent transparent hsl(var(--pf));
}

.examples-shot:hover .examples-shot-run {
  opacity: 1;
}

/* What is in the demo panel has a bar down its side as well as a tint, so it
   is told by more than colour. A shadow draws it, since a border here would
   take the colour of the lines between the rows. */
.examples-current {
  box-shadow: inset 4px 0 0 hsl(var(--p));
}
</style>
