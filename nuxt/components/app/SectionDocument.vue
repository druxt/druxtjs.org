<template>
  <article>
    <AppPageHeader :title="document.title" :description="document.description" :entity="operationsEntity" />
    <AppProse v-if="!drupal" :document="document" />
    <!-- Keyed so each page gets a fresh AppProse, whose enhance() runs on mount. -->
    <AppProse v-else :key="document.path" :title="document.title">
      <!-- A section landing lists its pages through its "Pages in this
           section" paragraph, which renders the docs_section view. -->
      <DruxtEntity :key="druxtKey" :type="document.type" :uuid="document.uuid" mode="full" />
    </AppProse>
    <AppNextSteps v-if="drupal && !document.isLanding" :next="nextSteps" :sibling="next" :prev="prev" />
    <AppDocFooter v-else :prev="prev" :next="next" />
    <!-- A page with child routes, such as the troubleshooting page's issue
         URLs, renders them here. They render nothing; a leaf page has none. -->
    <NuxtChild />
  </article>
</template>

<script>
import { seoHead } from '~/utils/seo'
import { documentDescription } from '~/utils/content'
import { fetchDrupalPage, nextSteps, sectionOf } from '~/lib/drupal-document'
import { versionFromQuery } from '~/lib/revisions'
import { notFound } from '~/lib/not-found'

/** Pages docgen writes into the authored sections; they come from its corpus, not Drupal. */
const GENERATED = ['/how-to/contributing']

/**
 * A page in one of the authored sections: tutorials, how-to or explanation.
 *
 * Read from Drupal and rendered by DruxtEntity, or read from the markdown when
 * DOCS_SOURCE is "markdown". Each section's `_.vue` extends this.
 */
export default {
  name: 'AppSectionDocument',
  async asyncData(context) {
    const { $config, $content, error, params, redirect, store, route } = context
    const section = sectionOf(route.path)
    const path = route.path.replace(/\/$/, '') || '/'

    if ($config.docsSource !== 'markdown' && !GENERATED.includes(path)) {
      // A shared URL carries the revision and whether its diff is on, so the
      // page a reader was sent is the page they are sent to.
      if (store.$auth && store.$auth.loggedIn) {
        const asked = versionFromQuery(route.query)
        if (asked) store.commit('setEditorVersion', asked)
        store.commit('setEditorCompare', Boolean(route.query.diff))
      }
      const document = await fetchDrupalPage(store, path)
      if (!document) return notFound(context)
      // Drupal refused the request: an expired sign-in, or a page this
      // account may not read. Its status, not "not found".
      if (document.error) return error(document.error)
      // A redirect saved in Drupal, or another spelling of the alias: Drupal
      // matches aliases in any case, and one spelling is the page.
      if (document.redirect) return redirect(document.redirectStatus, document.redirect, route.query)
      // Siblings in the docs menu's order, the section landing first.
      const top = store.state.menu.find((item) => (item.props || {}).to === `/${section}`)
      // Drupal's menu also lists the landing among its own children; keep it once.
      const siblings = top
        ? [top, ...(top.children || [])]
            .map((item) => ({ text: item.text, to: item.props.to }))
            .filter((item, index, all) => all.findIndex((o) => o.to === item.to) === index)
        : []
      store.commit('addRecent', { text: document.title, to: route.path })
      store.commit('setToc', document.toc)
      // The editor's "Where to go next" pages, as they are now.
      const next = document.isLanding ? [] : await nextSteps(store, document.next)
      return { document, drupal: true, section, siblings, current: path, nextSteps: next }
    }

    const slug = params.pathMatch || 'README'
    let document
    try {
      document = await $content(`${section}/`, slug).fetch()
    } catch (e) {
      return error({ statusCode: 404, message: 'Document not found' })
    }
    const index = await $content(section).sortBy('weight').only(['path', 'title']).fetch()
    const to = (item) => item.path.replace('/README', '')
    store.commit('addRecent', { text: document.title, to: route.path })
    store.commit('setToc', document.toc || [])
    return {
      document,
      drupal: false,
      section,
      siblings: index.map((item) => ({ text: item.title, to: to(item) })),
      current: to(document),
      nextSteps: [],
    }
  },
  head() {
    return seoHead({
      title: this.document.title,
      description: this.drupal ? this.document.description : documentDescription(this.document),
      path: this.$route.path,
    })
  },
  watch: {
    // The URL is the view's record. A navigation on the same page that drops
    // `revision` or `diff` from it puts the store back to what the URL says;
    // a change the pill made and wrote to the URL comes through unchanged.
    '$route.query'(query) {
      if (!this.drupal || !(this.$auth && this.$auth.loggedIn)) return
      const editor = this.$store.state.editor
      const version = versionFromQuery(query) || 'working-copy'
      if (version !== editor.version) this.$store.commit('setEditorVersion', version)
      const compare = Boolean(query.diff)
      if (compare !== editor.compare) this.$store.commit('setEditorCompare', compare)
    },
  },

  computed: {
    /** The page's Drupal node, for an editor's operations; none for markdown. */
    operationsEntity() {
      if (!this.drupal || !this.document.uuid) return null
      return { type: this.document.type, id: this.document.uuid, attributes: { title: this.document.title }, state: this.document.moderationState }
    },
    /** Re-mounts DruxtEntity when the editor switches revision, so it re-fetches. */
    druxtKey() {
      const version = this.$auth && this.$auth.loggedIn ? this.$store.state.editor.version : 'published'
      return `${(this.document || {}).uuid}@${version}`
    },
    position: ({ siblings, current }) => siblings.findIndex((o) => o.to === current),
    prev: ({ siblings, position }) => (position > 0 ? siblings[position - 1] : null),
    next: ({ siblings, position }) => (position > -1 && position < siblings.length - 1 ? siblings[position + 1] : null),
  },
}
</script>
