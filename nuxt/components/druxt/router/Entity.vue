<template>
  <!-- Marked as the page the route names, so its wrapper answers a read that failed with an error page. -->
  <DruxtEntity :key="key" v-bind="route.props" mode="full" data-routed />
</template>

<script>
import { DruxtRouterMixin } from 'druxt-router'

/**
 * DruxtRouter's wrapper for an entity's route: the entity in its full
 * display, as druxt-entity's own wrapper renders it.
 *
 * Keyed by the revision a signed-in editor is reading, so that choosing
 * another revision reads the page again. The front page is the entity
 * Drupal names as its front page, so every entity route is this one.
 */
export default {
  name: 'DruxtRouterEntity',
  mixins: [DruxtRouterMixin],
  computed: {
    key() {
      const version = this.$auth && this.$auth.loggedIn ? this.$store.state.editor.version : 'published'
      return `${((this.route || {}).props || {}).uuid}@${version}`
    },
  },
}
</script>
