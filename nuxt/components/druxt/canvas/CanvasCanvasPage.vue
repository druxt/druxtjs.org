<template>
  <component :is="isRoute ? 'article' : 'div'">
    <!-- In a draft session, the editor's draft, which only Canvas's content API has. -->
    <CanvasPage v-if="draft" v-bind="draft" @refreshed="draftToc" />
    <!-- The page's components, each through its own wrapper. -->
    <slot v-else />
  </component>
</template>

<script>
import routedPage from '~/mixins/routed-page'
import CanvasPage from '~/modules/canvas-headless/CanvasPage'
import load, { drafting } from '~/modules/canvas-headless/load'
import { canvasDraftSections, canvasSections } from '~/lib/canvas-sections'
import { SITE_DESCRIPTION } from '~/lib/site'
import { seoHead } from '~/utils/seo'

/**
 * A Canvas page. At its own path it is the page the route names, so it tells
 * the layout what a documentation page does: the head, the recently viewed
 * pages and the table of contents, which is its sections' headings.
 *
 * The front page is the Canvas page Drupal names as its own, and renders
 * here like any other, with the site's head.
 *
 * Canvas's editor opens a page at its own path, so in a draft session this
 * is also where the draft is drawn, from the content API, with the elements
 * an editor selects.
 *
 * The file is named for the whole wrapper, DruxtCanvas[EntityType]: Nuxt
 * drops a word the directory and the file name share.
 */
export default {
  name: 'DruxtCanvasCanvasPage',

  components: { CanvasPage },

  mixins: [routedPage],

  // Each section asks for its anchor by its instance's id.
  provide() {
    return { canvasAnchors: () => this.anchors }
  },

  props: {
    /** The page's component instances, as DruxtCanvas built them. */
    tree: { type: Array, default: () => [] },
  },

  data: () => ({
    // The editor's draft of this page, `{ path, page, session }`, in a draft session.
    draft: null,
  }),

  async fetch() {
    if (!this.isRoute) return
    this.announce()
    this.$store.commit('setToc', this.toc)
    const req = process.server ? this.$ssrContext.req : undefined
    if (!this.$config.canvasHeadless || !drafting(req)) return
    const path = this.$route.path
    const { page, session } = await load(path, req).catch(() => ({}))
    this.draft = page && page.content && session && session.enabled ? { path, page, session } : null
    if (this.draft) this.draftToc(page)
  },

  // The front page's head is the site's: its title is the site's name alone.
  head() {
    if (!this.isRoute) return {}
    if (!this.front) return seoHead({ title: this.plainTitle, description: this.description, path: this.$route.path })
    return {
      titleTemplate: 'DruxtJS - The Fully Decoupled Drupal Framework',
      ...seoHead({ title: null, description: SITE_DESCRIPTION, path: '/', type: 'website' }),
    }
  },

  computed: {
    /** Whether Drupal names this page as its front page. */
    front: ({ $store }) => Boolean(($store.state.druxtRouter.route || {}).isHomePath),
    description: ({ attributes }) => attributes.description || '',
    /** The page's sections, each with an anchor no other section has. */
    sections: ({ tree }) => canvasSections(tree),
    anchors: ({ sections }) => Object.fromEntries(sections.map(({ uuid, id }) => [uuid, id])),
    toc: ({ sections }) => sections.map(({ id, text }) => ({ id, depth: 2, text })),
  },

  methods: {
    /**
     * Lists a draft's sections, in place of the published page's.
     *
     * @param {object} page - The draft, as the content API answered.
     */
    draftToc(page) {
      const toc = canvasDraftSections(page.content).map(({ id, text }) => ({ id, depth: 2, text }))
      this.$store.commit('setToc', toc)
    },
  },
}
</script>
