<template>
  <AppErrorState :status-code="statusCode" />
</template>

<script>
import { errorState } from '~/lib/error-states'

/**
 * DruxtRouter's wrapper for a path Drupal has no page for, or will not show:
 * the site's error page. The error layout renders DruxtRouter with the error
 * Nuxt was given, so an error from anywhere is drawn here.
 */
export default {
  name: 'DruxtRouterError',

  props: {
    /** The path that was asked for. */
    path: { type: String, default: '' },
    /** The route DruxtRouter resolved: here, its error. */
    route: { type: Object, default: () => ({}) },
  },

  // The title, and a robots directive: an error page is not one to index.
  // DruxtRouter names a canonical link for every route, and an error has
  // none, so the link is taken out.
  head() {
    return {
      title: errorState(this.statusCode).heading,
      meta: [{ hid: 'robots', name: 'robots', content: 'noindex, follow' }],
      link: [{ hid: 'canonical', skip: true }],
    }
  },

  computed: {
    statusCode: ({ route }) => ((route || {}).error || {}).statusCode || 404,
  },
}
</script>
