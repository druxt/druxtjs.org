<script>
import routedPage from '~/mixins/routed-page'

/**
 * A Canvas page at its own path, drawn as `@druxt-contrib/canvas` draws it:
 * DruxtCanvas, given the resource DruxtEntity read.
 *
 * It is the site's own for the read that fails. DruxtRouter resolves the
 * path before DruxtEntity reads the page, and DruxtEntity keeps no error,
 * so a failed read drew an empty page at 200. The routed page asks again and
 * answers with the error page, at the status of the read.
 *
 * The file is named for the whole wrapper, DruxtEntity[Type][Bundle][Mode]:
 * Nuxt drops the words the directory and the file name share.
 */
export default {
  name: 'DruxtEntityCanvasPageCanvasPageFull',

  mixins: [routedPage],

  fetch() {
    // A page that was read tells the layout about itself in its own wrapper.
    if (!(this.entity || {}).id) return this.announce()
  },

  // The Canvas page's wrapper has the head.
  head: () => ({}),

  // An element of its own: DruxtCanvas fetches too, and Nuxt hydrates each
  // fetching component by a key on its root element, which two cannot share.
  render(h) {
    const { entity } = this
    if (!(entity || {}).id) return h('div')
    const props = { langcode: this.$attrs.langcode, type: entity.type, uuid: entity.id, value: entity }
    return h('div', [h('DruxtCanvas', { props })])
  },
}
</script>
