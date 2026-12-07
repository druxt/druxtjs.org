<template>
  <AppProse>
    <!-- .nuxt-content so content-links.client.js routes internal links, as it does on a documentation page. -->
    <div class="nuxt-content">
      <h2 v-if="heading" :id="id">
        <a :href="`#${id}`" aria-hidden="true" tabindex="-1"><span class="icon icon-link"></span></a>{{ heading }}
      </h2>
      <div v-html="text || ''" />
    </div>
  </AppProse>
</template>

<script>
import { headingId } from '~/utils/headings'

// A section of formatted text, styled as a documentation page's body is.
// Canvas's text format has no headings, so the section's heading is an input
// of its own, with the anchor a documentation page's headings have. On a
// page the anchor is the page's to give, so two sections under one heading
// have one each. Drawn alone it is the heading's own.
export default {
  inject: { canvasAnchors: { default: () => () => ({}) } },

  props: {
    heading: { type: String, default: undefined },
    text: { type: String, default: undefined },
  },

  computed: {
    // The instance's id: the wrapper's `canvas` on a published page, and the
    // key the draft's renderer draws the component under.
    id: ({ heading, canvasAnchors, $attrs, $vnode }) =>
      canvasAnchors()[($attrs.canvas || {}).uuid || ($vnode || {}).key] || headingId(heading || ''),
  },
}
</script>
