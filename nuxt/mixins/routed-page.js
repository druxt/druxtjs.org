import { seoHead } from '~/utils/seo'

/**
 * What a Drupal page's wrapper does when it is the page the route names:
 * the document's head, the table of contents, the recently viewed pages
 * and, for a signed-in editor, the page the toolbar's revisions and
 * operations are for.
 *
 * DruxtRouter resolves the path and DruxtEntity renders the page through
 * the wrapper, so the wrapper is where the page meets the layout. The same
 * wrapper rendered inside another page, as a live example renders one,
 * leaves the layout alone.
 */
export default {
  // Every DruxtEntity prop is declared, so none leaks as an attribute. Not
  // `inheritAttrs: false`: that would also drop the data-fetch-key Nuxt
  // stamps on the root, and the browser would run fetch() again.
  props: {
    entity: { type: Object, default: undefined },
    fields: { type: [Object, Boolean], default: undefined },
    schema: { type: Object, default: undefined },
    value: { type: Object, default: undefined },
  },

  head() {
    if (!this.isRoute) return {}
    return seoHead({ title: this.plainTitle, description: this.description, path: this.$route.path })
  },

  computed: {
    attributes: ({ entity }) => (entity || {}).attributes || {},
    title: ({ attributes }) => attributes.title || '',
    /** The title without the backticks an editor marks code with. */
    plainTitle: ({ title }) => title.replace(/`/g, ''),
    description: ({ attributes }) => attributes.field_description || '',
    /** Whether this page is the one the route resolved to. */
    isRoute() {
      const route = this.$store.state.druxtRouter.route || {}
      return Boolean((this.entity || {}).id) && ((route.props || {}).uuid || (route.entity || {}).uuid) === this.entity.id
    },
    /** The page's Drupal node, for an editor's operations. */
    operationsEntity() {
      if (!this.entity || !this.entity.id) return null
      return { type: this.entity.type, id: this.entity.id, attributes: { title: this.title }, state: this.attributes.moderation_state || null }
    },
  },

  methods: {
    /**
     * Tells the layout about the page the route names. A page DruxtRouter
     * resolved and DruxtEntity could not read is answered with Nuxt's error
     * page, at the status of the read, and not an empty page at 200.
     */
    async announce() {
      if (this.$attrs['data-routed'] !== undefined && !(this.entity || {}).id) {
        const { type, uuid: id } = ((this.$store.state.druxtRouter || {}).route || {}).props || {}
        const read = await this.$store.dispatch('druxt/getResource', { type, id }).catch((error) => ({ error }))
        const { statusCode, response } = (read || {}).error || {}
        return this.$nuxt.error({ statusCode: statusCode || (response || {}).status || 503, message: 'The page could not be read.' })
      }
      if (!this.isRoute) return
      this.$store.commit('addRecent', { text: this.plainTitle, to: this.$route.path })
      this.$store.commit('setToc', this.attributes.field_toc || [])
      if (this.$auth && this.$auth.loggedIn) {
        this.$store.commit('setEditorPage', {
          path: this.$route.path.replace(/\/$/, '') || '/',
          uuid: this.entity.id,
          type: this.entity.type,
          title: this.title || null,
          nid: this.attributes.drupal_internal__nid || null,
          moderationState: this.attributes.moderation_state || null,
        })
      }
    },
  },
}
