<template>
  <div v-if="steps.length" class="flex flex-col gap-3">
    <template v-for="(group, index) of [steps.slice(0, 1), steps.slice(1)]">
      <h2 v-if="index && group.length" :key="`also-${index}`" class="text-xs uppercase tracking-wider text-base-content/70 mt-2">Also</h2>
      <div v-if="group.length" :key="index" :class="index ? 'grid gap-3 sm:grid-cols-2' : ''">
        <template v-for="step of group">
          <!-- A page of this site, as it is now: its teaser, which is the card. The
               first is marked as the page's Next, which the teaser draws large. -->
          <DruxtEntity
            v-if="step.entity"
            :key="step.to"
            v-bind="step.entity"
            mode="teaser"
            :data-card="index ? undefined : 'next'"
            :data-title="step.title"
            :data-to="step.to"
          />
          <AppPageCard
            v-else
            :key="step.to"
            :title="step.title"
            :to="step.to"
            :eyebrow="index ? '' : 'Next'"
            :large="!index"
            :arrow="!index"
          />
        </template>
      </div>
    </template>
  </div>
</template>

<script>
/**
 * A page's "Where to go next" links, in the editor's order: the first is the
 * page's Next, drawn large, and the rest follow under "Also".
 *
 * A link to a page of this site is resolved by DruxtRouter and rendered by
 * DruxtEntity in its teaser display, so its title and description are the
 * page's own and a rename or a move follows. Any other link, a generated API
 * page say, is a card with the text the editor gave it.
 */
export default {
  props: {
    // Every DruxtField prop is declared, so none leaks as an attribute.
    errors: { type: Array, default: undefined },
    relationship: { type: Boolean, default: false },
    schema: { type: Object, default: () => ({}) },
    value: { type: [Array, Object], default: null },
  },

  data: () => ({ routes: {} }),

  async fetch() {
    const paths = this.items.filter((item) => /^entity:/.test(item.uri || '')).map((item) => item.resolvable_uri)
    const routes = await Promise.all(
      paths.map((path) => this.$store.dispatch('druxtRouter/getRoute', path).catch(() => null))
    )
    this.routes = Object.fromEntries(paths.map((path, index) => [path, routes[index]]))
  },

  computed: {
    items: ({ value }) => (Array.isArray(value) ? value : value ? [value] : []).filter((item) => item && item.resolvable_uri),
    steps: ({ items, routes }) =>
      items.map((item) => {
        const { type, uuid } = ((routes[item.resolvable_uri] || {}).props) || {}
        return { title: item.title || '', to: item.resolvable_uri, entity: uuid ? { type, uuid } : null }
      }),
  },

  watch: {
    value: '$fetch',
  },
}
</script>
