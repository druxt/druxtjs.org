<template>
  <article>
    <AppPageHeader :title="document.title" :description="document.description" />
    <AppProse :document="document" />
    <!-- The page's neighbours, from the docs menu, which lists it. -->
    <DruxtMenu name="docs" variant="pager" />
  </article>
</template>

<script>
import { repositoryLinks } from '~/utils/api-source'
import { seoHead } from '~/utils/seo'
import { documentDescription } from '~/utils/content'

/**
 * The contributing guide, which docgen writes from druxt.js's own
 * CONTRIBUTING.md. Drupal has no page at this path, so this page overrides
 * DruxtRouter's route for it, as the generated reference sections do.
 */
export default {
  name: 'ContributingPage',
  async asyncData({ $config, $content, error, route, store }) {
    let document
    try {
      document = await $content('how-to', 'contributing').fetch()
    } catch (e) {
      return error({ statusCode: 404, message: 'Document not found' })
    }
    store.commit('addRecent', { text: document.title, to: route.path })
    store.commit('setToc', document.toc || [])
    // Its links are to the files beside it in druxt.js.
    return { document: { ...document, body: repositoryLinks(document.body, $config.druxtSourceRef) } }
  },
  head() {
    return seoHead({ title: this.document.title, description: this.description, path: this.$route.path })
  },
  computed: {
    description: ({ document }) => documentDescription(document),
  },
}
</script>
