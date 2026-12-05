<template>
  <article>
    <AppPageHeader :title="title" :description="description" :entity="operationsEntity" />

    <!-- Keyed so each page gets a fresh AppProse, whose enhance() runs on mount. -->
    <AppProse :key="entity.id" :title="title">
      <!-- .nuxt-content so content-links.client.js routes internal links, as it does for markdown. -->
      <div class="nuxt-content">
        <!-- The body: the display's Layout Paragraphs field, as DruxtField renders it. -->
        <slot name="field_content" />
      </div>
    </AppProse>

    <AppNextSteps v-if="!isLanding" :next="nextSteps" :sibling="next" :prev="prev" />
    <AppDocFooter v-else :prev="prev" :next="next" />
  </article>
</template>

<script>
import routedPage from '~/mixins/routed-page'
import sectionSiblings from '~/mixins/section-siblings'
import { nextSteps } from '~/lib/drupal-document'

/**
 * A documentation page, as DruxtEntity renders it in the full display: the
 * header, the body, and where to go next.
 *
 * DruxtRouter resolves the path and renders the page through this wrapper,
 * so a redirect, a 403 and a 404 are Drupal's and the router's to answer.
 * The body is the display's `field_content`, which DruxtField renders
 * through druxt-layout-paragraphs and this site's paragraph wrappers.
 */
export default {
  mixins: [routedPage, sectionSiblings],

  // What DruxtEntity asks Drupal for when this wrapper renders the page: the
  // body's paragraphs with their media in the same request, and the fields
  // the page's header and footer read beyond the display's own. A signed-in
  // editor's page is never answered from the store, so a switch of revision
  // is always read again.
  druxt: {
    query: {
      include: ['field_content', 'field_content.field_media', 'field_content.field_media.field_media_image'],
      fields: ['title', 'field_toc', 'moderation_state', 'drupal_internal__nid', 'field_next', 'field_section', 'field_is_landing'],
      schema: true,
      bypassCache: ({ $auth }) => Boolean($auth && $auth.loggedIn),
    },
  },

  data: () => ({
    // The editor's "Where to go next" pages, as they are now.
    nextSteps: [],
  }),

  async fetch() {
    if (!this.isLanding) this.nextSteps = await nextSteps(this.$store, this.attributes.field_next)
    this.announce()
  },

  computed: {
    isLanding: ({ attributes }) => Boolean(attributes.field_is_landing),
  },
}
</script>
