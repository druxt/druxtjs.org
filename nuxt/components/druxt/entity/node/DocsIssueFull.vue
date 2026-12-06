<template>
  <article>
    <AppPageHeader :title="plainTitle" :description="description" :entity="operationsEntity" />

    <AppProse :key="entity.id" :title="plainTitle">
      <div class="nuxt-content">
        <slot name="field_content" />
      </div>
    </AppProse>

    <AppDocFooter :prev="{ text: 'All troubleshooting issues', to: issuesPath }" :next="null" />
  </article>
</template>

<script>
import routedPage from '~/mixins/routed-page'
import { ISSUES_PATH } from '~/utils/issues'

/**
 * A troubleshooting issue at its own URL: the issue as a page, with its
 * summary and its fix, and the way back to the list of them all.
 *
 * DruxtRouter resolves the issue's alias to its node, and DruxtEntity
 * renders it in the full display through this wrapper.
 */
export default {
  mixins: [routedPage],

  druxt: {
    query: {
      include: ['field_content', 'field_content.field_media', 'field_content.field_media.field_media_image'],
      fields: ['title', 'path', 'field_toc', 'moderation_state', 'drupal_internal__nid'],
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
    issuesPath: () => ISSUES_PATH,
  },
}
</script>
