<template>
  <AppPageCard :title="title" :description="description" :to="to" :eyebrow="next ? 'Next' : ''" :large="next" :arrow="next" />
</template>

<script>
/**
 * A page in its teaser view mode: a card on its section landing.
 *
 * Rendered by the docs_section view's default display for each page it
 * lists, and by a page's next steps, which mark the first as the page's Next
 * with a `data-card` attribute on its DruxtEntity.
 */
export default {
  inheritAttrs: false,
  // The title and the path are base fields, outside the display; the
  // display's own fields are asked for by the schema.
  druxt: { query: { fields: ['title', 'path'] } },
  props: {
    entity: { type: Object, default: () => ({}) },
    fields: { type: [Object, Boolean], default: undefined },
    schema: { type: Object, default: undefined },
    value: { type: Object, default: undefined },
  },
  computed: {
    // A page that could not be read keeps the link its reference stored.
    title: ({ entity, $attrs }) => (entity.attributes || {}).title || $attrs['data-title'] || '',
    description: ({ entity }) => (entity.attributes || {}).field_description || '',
    to: ({ entity, $attrs }) => ((entity.attributes || {}).path || {}).alias || $attrs['data-to'] || '',
    /** The page's Next: the large card, with an arrow. */
    next: ({ $attrs }) => $attrs['data-card'] === 'next',
  },
}
</script>
