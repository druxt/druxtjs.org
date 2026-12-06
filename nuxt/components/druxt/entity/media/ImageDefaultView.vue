<template>
  <!-- The display's image field, which DruxtField renders. AppProse turns the image into a figure. -->
  <div class="contents" :data-druxt-entity="(entity || {}).id || false">
    <slot name="field_media_image" />
  </div>
</template>

<script>
/** A media image: its display's one field, the image. */
export default {
  inheritAttrs: false,
  props: {
    entity: { type: Object, default: () => ({}) },
  },
}
</script>
