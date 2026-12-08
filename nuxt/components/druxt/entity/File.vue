<template>
  <img v-if="src" :src="src" :alt="$attrs['data-alt'] || ''">
</template>

<script>
/**
 * A file, as an image: the wrapper DruxtEntity renders a `file--file`
 * through. The field that references the file passes its alt text,
 * as a `data-alt` attribute on the file's DruxtEntity.
 */
export default {
  inheritAttrs: false,
  props: {
    entity: { type: Object, default: () => ({}) },
  },
  computed: {
    src: ({ entity }) => (((entity || {}).attributes || {}).uri || {}).url || '',
  },
}
</script>
