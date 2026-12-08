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

    <!-- Where to go next: the display's own field, then the docs menu's way
         back. A page with no next steps of its own gets the menu's next page. -->
    <footer v-if="!isLanding" class="mt-12 pt-6 border-t border-base-300 flex flex-col gap-3">
      <slot name="field_next" />
      <DruxtMenu name="docs" variant="pager" compact :next-fallback="!hasNext" />
    </footer>
    <DruxtMenu v-else name="docs" variant="pager" />
  </article>
</template>

<script>
import routedPage from '~/mixins/routed-page'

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
  mixins: [routedPage],

  // What DruxtEntity asks Drupal for when this wrapper renders the page: the
  // body's paragraphs with their media in the same request, and the fields
  // the page's header and footer read beyond the display's own. A signed-in
  // editor's page is never answered from the store, so a switch of revision
  // is always read again.
  druxt: {
    query: {
      include: ['field_content', 'field_content.field_media', 'field_content.field_media.field_media_image'],
      fields: ['title', 'field_toc', 'moderation_state', 'drupal_internal__nid', 'field_section', 'field_is_landing'],
      schema: true,
      // Not in a preview: the preview module put the unsaved page in the store,
      // and reading it again would show the saved one.
      bypassCache: ({ $auth, $route }) => Boolean($auth && $auth.loggedIn) && ($route || {}).name !== 'druxt-node-preview',
    },
  },

  fetch() {
    return this.announce()
  },

  computed: {
    isLanding: ({ attributes }) => Boolean(attributes.field_is_landing),
    hasNext: ({ attributes }) => (attributes.field_next || []).length > 0,
  },
}
</script>
