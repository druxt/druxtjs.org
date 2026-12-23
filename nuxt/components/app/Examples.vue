<template>
  <AppExamplesList :heading="heading" :text="text" :registry="registry" :loading="Boolean($fetchState && $fetchState.pending)" />
</template>

<script>
/**
 * The Examples section: the Druxt example apps, listed from the registry.
 *
 * The registry is one Nuxt Content document, `content/examples/registry.json`,
 * written into the content directory as the site is built. The site keeps no
 * list of its own: components/app/examples/List.vue draws whatever the
 * document holds. A build with no registry lists no examples, and says so.
 *
 * The registry is fetched here, and not in the Canvas component around this:
 * Nuxt stamps the key it hydrates a fetch by on this component's root, and
 * the wrapper Canvas draws a component through passes no attributes down.
 */
export default {
  props: {
    heading: { type: String, default: '' },
    text: { type: String, default: '' },
  },

  data: () => ({
    // The registry document, or null when the build has none.
    registry: null,
  }),

  async fetch() {
    try {
      this.registry = await this.$content('examples/registry').fetch()
    } catch (e) {
      this.registry = null
    }
  },
}
</script>
