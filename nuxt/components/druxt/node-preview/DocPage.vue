<template>
  <div v-if="mode === 'full'">
    <AppPreviewDiffToggle />
    <slot />
  </div>
  <div v-else class="mx-auto max-w-2xl px-4 py-8" :data-view-mode="mode">
    <AppPreviewDiffToggle />
    <slot />
  </div>
</template>

<script>
/**
 * A page's preview, in the shell the view mode gets on the site.
 *
 * The preview module renders the unsaved node through DruxtEntity in this
 * wrapper's slot. In the full view mode that is the whole page, as the
 * page's own wrapper draws it: the header, the body and where to go next.
 * Other view modes, a teaser card or a tutorial step, appear inside another
 * page's list rather than as a page, so they render alone, in a narrow
 * column.
 *
 * Both start with the toggle that shows the unsaved changes against the live
 * page.
 */
export default {
  props: {
    /** The previewed node, its unsaved attributes included. */
    entity: { type: Object, required: true },
    /** The view mode being previewed. */
    mode: { type: String, default: 'full' },
    uuid: { type: String, default: null },
  },
}
</script>
