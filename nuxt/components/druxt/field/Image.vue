<template>
  <div class="contents">
    <!-- Each file is an entity of its own, which the page's query included. -->
    <DruxtEntity v-for="item of items" :key="item.id" :type="item.type" :uuid="item.id" :data-alt="(item.meta || {}).alt || ''" />
  </div>
</template>

<script>
/**
 * An image field: each file it references, rendered by DruxtEntity. The alt
 * text is on the reference, not the file, so it is passed on to the file's
 * wrapper.
 */
export default {
  props: {
    // Every DruxtField prop is declared, so none leaks as an attribute.
    errors: { type: Array, default: undefined },
    relationship: { type: Boolean, default: false },
    schema: { type: Object, default: () => ({}) },
    /** The relationship: `{ data }`, one reference or several. */
    value: { type: [Array, Object], default: null },
  },
  computed: {
    items({ value }) {
      const data = value && !Array.isArray(value) && 'data' in value ? value.data : value
      return (Array.isArray(data) ? data : data ? [data] : []).filter((item) => item && item.id)
    },
  },
}
</script>
