<template>
  <article>

    <!-- Skipped on a package's API root: the layout's module header there
         carries the same title and the same source link. -->
    <AppPageHeader v-if="!inModuleHeader" :title="document.title">
      <a
        v-if="source"
        class="mt-5 inline-flex items-center gap-2 text-sm text-base-content/70 hover:text-primary-focus"
        :href="source"
        target="_blank"
        rel="noopener"
      >
        <AppIconExternal class="w-4 h-4" /> View source on GitHub
      </a>
    </AppPageHeader>

    <!-- A component's page has the component itself, live, after its
         description, examples and member index, before each member. -->
    <template v-if="example">
      <AppProse :document="parts.lead" />
      <section class="my-10">
        <h2 id="try-it" class="text-xl font-semibold">Try it</h2>
        <DruxtExample :component="example" />
      </section>
      <AppProse :document="parts.rest" />
    </template>
    <AppProse v-else :document="document" />
  </article>
</template>

<script>
import { seoHead } from '~/utils/seo'
import { apiSourceUrl } from '~/utils/api-source'
import { apiDescription, apiTitle } from '~/utils/api-meta'
import { releaseNotes } from '~/lib/release-notes'
import { knowsComponent } from '~/utils/live-examples'
import { isPackageRoot } from '~/components/app/icon/module'
import { splitAtMembers, tocAfterLead } from '~/utils/content'

/**
 * A document in two, either side of its member index, or of its lead when
 * it has no index.
 *
 * @param {object} document - The content document.
 * @returns {object} The two documents, as { lead, rest }, and the ids of the headings before the split.
 */
const splitDocument = (document) => {
  const { lead, rest, ids } = splitAtMembers(document.body)
  return { lead: { ...document, body: lead }, rest: { ...document, body: rest }, ids }
}

export default {
  name: 'AppApiDocument',

  async asyncData({ $content, error, params, store, route }) {
    let path = params.pathMatch || 'README'
    if (path.endsWith('/')) path += 'index'

    // A changelog's head leads with its newest version, read from the raw
    // markdown, which @nuxt/content leaves out unless asked.
    const changelog = /(^|\/)CHANGELOG$/.test(path)

    let document
    try {
      document = await $content('api/', path, { text: changelog }).fetch()
      if (Array.isArray(document)) {
        document = await $content('api/', params.pathMatch + '/index').fetch()
      }
    } catch (e) {
      return error({ statusCode: 404, message: 'Document not found' })
    }

    store.commit('addRecent', { text: document.title, to: route.path })
    // The document's own headings, with the live card this page adds after
    // those before the member index.
    const isComponent = /\/components$/.test(document.dir || '') && knowsComponent(document.slug)
    store.commit(
      'setToc',
      isComponent
        ? tocAfterLead(document.toc, splitDocument(document).ids, { id: 'try-it', depth: 2, text: 'Try it' })
        : document.toc || []
    )

    // Only what the head and the card need is kept, so the page's state
    // doesn't carry the whole changelog twice.
    const notes = releaseNotes(route.path, document.text)
    delete document.text
    const latest = notes && notes.latest
    // The card also draws the newest version's change count and first change.
    const card = latest ? [String(latest.changes.length), latest.changes[0] || ''] : []

    return { document, card, notes: notes && { title: notes.title, description: notes.description } }
  },

  head() {
    // A changelog is titled for its package; docgen titles them all alike.
    // Its description leads with the newest version. The page and its card
    // both come from the pinned build, so the card's URL can follow them.
    const { notes } = this
    return seoHead({
      title: notes ? notes.title : apiTitle(this.document),
      description: notes ? notes.description : apiDescription(this.document, this.$route.path),
      path: this.$route.path,
      card: this.card,
    })
  },

  computed: {
    /**
     * Whether the layout's module header above already names this page.
     *
     * @param {object} vm - The component ViewModel.
     * @param {object} vm.$route - The current route.
     * @returns {boolean} True on a module package's API root.
     */
    inModuleHeader: ({ $route }) => isPackageRoot($route.path),

    source: ({ document, $config }) => apiSourceUrl(document.dir, document.slug, $config.druxtSourceRef),

    /** The document either side of its member index, for the live card between them. */
    parts: ({ document }) => splitDocument(document),

    /** The component this page documents, when it has a live card. */
    example: ({ document }) => (/\/components$/.test(document.dir || '') && knowsComponent(document.slug) ? document.slug : null),
  },
}
</script>
