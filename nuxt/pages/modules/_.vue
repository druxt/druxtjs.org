<template>
  <div>
    <!-- On the module's own route the layout header already names it. -->
    <AppPageHeader v-if="document && !inModuleHeader" :title="document.title" :description="document.description" />

    <!-- Every module README opens with a screenshot; it becomes the hero. -->
    <AppFigure v-if="hero" :src="hero.src" :alt="hero.alt" class="mb-8" />

    <!-- The module's own components, live, on its root page, after its
         description and before the rest of the README. -->
    <template v-if="document && live">
      <AppProse :document="parts.lead" />
      <section class="my-10">
        <h2 id="try-it" class="text-xl font-semibold">Try it</h2>
        <!-- Keyed, so the next module's page doesn't keep this one's component. -->
        <DruxtExample :key="pkg" :pkg="pkg" />
      </section>
      <AppProse :document="parts.rest" />
    </template>
    <AppProse v-else-if="document" :document="document" />

    <AppApiIndex v-if="pkg" :pkg="pkg" class="mt-12" />
  </div>
</template>

<script>
import { seoHead } from '~/utils/seo'
import { documentDescription, extractHero, splitLead, tocAfterLead } from '~/utils/content'
import { liveComponentsOf } from '~/utils/live-examples'
import { isPackageRoot } from '~/components/app/icon/module'

export default {
  name: 'AppModuleDocument',

  // Supplied by pages/modules.vue via <NuxtChild>.
  props: {
    pkg: { type: String, default: null },
  },

  async asyncData({ $content, error, params, store, route }) {
    // Trim the trailing slash, so `/modules/entity/` resolves like `/modules/entity`.
    const match = (params.pathMatch || '').replace(/\/+$/, '')
    const slug = match
      ? (match.includes('/') ? match : match + '/README')
      : 'README'

    let document
    try {
      document = await $content('modules/', slug).fetch()
      // A directory returns its listing, so ask for the index file instead.
      if (Array.isArray(document)) {
        document = await $content('modules/', slug + '/index').fetch()
      }
    } catch (e) {
      return error({ statusCode: 404, message: 'Document not found' })
    }

    const { hero, body } = extractHero(document)

    store.commit('addRecent', { text: document.title, to: route.path })
    // The document's own headings, with the live card after the lead's and
    // the API reference after them all.
    const [, , pkg] = route.path.split('/')
    const root = pkg && isPackageRoot(route.path)
    let toc = document.toc || []
    if (root && liveComponentsOf(pkg).length) {
      toc = tocAfterLead(toc, splitLead(body).ids, { id: 'try-it', depth: 2, text: 'Try it' })
    }
    store.commit('setToc', root ? [...toc, { id: 'api-reference', depth: 2, text: 'API reference' }] : toc)

    return { document: { ...document, body }, hero, slug }
  },

  head() {
    return seoHead({
      title: this.document.title,
      description: documentDescription(this.document),
      path: this.$route.path,
    })
  },

  computed: {
    /** Whether the layout header above already names this page. */
    inModuleHeader: ({ $route }) => isPackageRoot($route.path),

    /** The package's components that render on their own. */
    liveComponents: ({ pkg }) => liveComponentsOf(pkg),

    /** Whether this is a package's root page with a live card. */
    live: ({ pkg, inModuleHeader, liveComponents }) => Boolean(pkg && inModuleHeader && liveComponents.length),

    /** The README either side of its lead, for the live card between them. */
    parts: ({ document }) => {
      const { lead, rest } = splitLead(document.body)
      return { lead: { ...document, body: lead }, rest: { ...document, body: rest } }
    },
  },
}
</script>
