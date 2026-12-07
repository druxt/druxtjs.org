<template>
  <!-- DruxtRouter is given the error as its route, and renders it through its error wrapper. -->
  <DruxtRouter :value="route" />
</template>

<script>
/**
 * Error page.
 *
 * Nuxt renders this layout for any error, DruxtRouter's among them. The body
 * is DruxtRouter's error wrapper, components/druxt/router/Error.vue, which
 * sets the head too.
 */
export default {
  props: {
    error: { type: Object, default: () => ({}) },
  },

  computed: {
    statusCode: ({ error }) => error.statusCode || 404,
    /** The error as a route DruxtRouter can render without asking Drupal. */
    route: ({ error, statusCode }) => ({ error: { ...error, statusCode } }),
  },
}
</script>
