<template>
  <div class="nuxt-content">
    <slot name="field_content" />
  </div>
</template>

<script>
/**
 * A troubleshooting issue's fix, as the troubleshooting page's Issues list
 * shows it under the issue's title: the issue's blocks alone.
 */
export default {
  inheritAttrs: false,
  // The fix's blocks and their media, in the issue's own request.
  druxt: {
    query: {
      include: ['field_content', 'field_content.field_media', 'field_content.field_media.field_media_image'],
      schema: true,
    },
  },
  props: {
    entity: { type: Object, default: undefined },
    fields: { type: [Object, Boolean], default: undefined },
    schema: { type: Object, default: undefined },
    value: { type: Object, default: undefined },
  },
}
</script>
