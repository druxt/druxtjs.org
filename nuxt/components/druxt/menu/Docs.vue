<template>
  <!-- The end of a page: its neighbours in its section. -->
  <AppDocFooter v-if="variant === 'pager' && !compact" :prev="prev" :next="next" />
  <div v-else-if="variant === 'pager'" class="contents">
    <AppPageCard v-if="nextFallback && next" eyebrow="Next" :title="next.text" :to="next.to" large arrow />
    <NuxtLink v-if="prev" :to="prev.to" class="mt-1 text-sm text-base-content/70 hover:text-primary-focus">&larr; Previous: {{ prev.text }}</NuxtLink>
  </div>
  <AppMenu v-else-if="variant === 'horizontal'" :menu="menu" horizontal :home="false" :external="false" :icons="false" />
  <AppMenu v-else :menu="menu" :children="true">
    <li slot="title" class="menu-title px-3 pb-1">
      <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">Navigation</span>
    </li>
  </AppMenu>
</template>

<script>
import { mergeSiteMenu } from '~/utils/menu'

/**
 * The docs menu, from Drupal: a row (header), a tree (sidebar), or a pager,
 * the pages before and after the current one in its section.
 */
export default {
  props: {
    items: { type: Array, default: () => [] },
    variant: { type: String, default: 'sidebar' },
    /** The pager under a page's own next steps: the way back, as a line of text. */
    compact: { type: Boolean, default: false },
    /** The compact pager also draws the next page, for a page with no next steps of its own. */
    nextFallback: { type: Boolean, default: false },
  },
  computed: {
    menu: ({ items, $store }) => mergeSiteMenu(items, $store.state.menu),
    /** The current section's pages in the menu's order, its landing first. */
    siblings() {
      const section = `/${this.$route.path.split('/').filter(Boolean)[0] || ''}`
      const top = this.items.find(({ entity }) => entity.attributes.url === section)
      // Drupal's menu also lists the landing among its own children; keep it once.
      return top
        ? [top, ...(top.children || [])]
            .map(({ entity }) => ({ text: entity.attributes.title, to: entity.attributes.url }))
            .filter((item, index, all) => all.findIndex((o) => o.to === item.to) === index)
        : []
    },
    position: ({ siblings, $route }) => siblings.findIndex((o) => o.to === ($route.path.replace(/\/$/, '') || '/')),
    prev: ({ siblings, position }) => (position > 0 ? siblings[position - 1] : null),
    next: ({ siblings, position }) => (position > -1 && position < siblings.length - 1 ? siblings[position + 1] : null),
  },
}
</script>
