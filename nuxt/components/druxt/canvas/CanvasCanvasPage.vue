<template>
  <component :is="isRoute ? 'article' : 'div'">
    <!-- The page's components, each through its own wrapper. -->
    <slot />
  </component>
</template>

<script>
import routedPage from '~/mixins/routed-page'
import { headingId } from '~/utils/headings'

/**
 * A Canvas page. At its own path it is the page the route names, so it tells
 * the layout what a documentation page does: the head, the recently viewed
 * pages and the table of contents, which is its sections' headings.
 *
 * The file is named for the whole wrapper, DruxtCanvas[EntityType]: Nuxt
 * drops a word the directory and the file name share.
 */
export default {
  name: 'DruxtCanvasCanvasPage',

  mixins: [routedPage],

  props: {
    /** The page's component instances, as DruxtCanvas built them. */
    tree: { type: Array, default: () => [] },
  },

  fetch() {
    if (!this.isRoute) return
    this.announce()
    this.$store.commit('setToc', this.toc)
  },

  computed: {
    description: ({ attributes }) => attributes.description || '',
    toc: ({ tree }) =>
      tree
        .filter((item) => item.componentId === 'js.prose' && (item.props || {}).heading)
        .map(({ props: { heading } }) => ({ id: headingId(heading), depth: 2, text: heading })),
  },
}
</script>
