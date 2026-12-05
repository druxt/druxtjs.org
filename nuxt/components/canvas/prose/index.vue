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
// of its own, with the anchor a documentation page's headings have.
export default {
  props: {
    heading: { type: String, default: undefined },
    text: { type: String, default: undefined },
  },

  computed: {
    id: ({ heading }) => headingId(heading || ''),
  },
}
</script>
