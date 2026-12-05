/**
 * A page's neighbours in its section: the pages before and after it in the
 * docs menu's order, the section's landing first.
 */
export default {
  computed: {
    siblings() {
      const section = this.$route.path.split('/').filter(Boolean)[0] || ''
      const top = this.$store.state.menu.find((item) => (item.props || {}).to === `/${section}`)
      // Drupal's menu also lists the landing among its own children; keep it once.
      return top
        ? [top, ...(top.children || [])]
            .map((item) => ({ text: item.text, to: item.props.to }))
            .filter((item, index, all) => all.findIndex((o) => o.to === item.to) === index)
        : []
    },
    position: ({ siblings, $route }) => siblings.findIndex((o) => o.to === ($route.path.replace(/\/$/, '') || '/')),
    prev: ({ siblings, position }) => (position > 0 ? siblings[position - 1] : null),
    next: ({ siblings, position }) => (position > -1 && position < siblings.length - 1 ? siblings[position + 1] : null),
  },
}
