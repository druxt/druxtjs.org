import GithubSlugger from 'github-slugger'

/** The Canvas component that is a section of formatted text under a heading. */
const SECTION = 'js.prose'

/**
 * A Canvas page's sections: every prose component with a heading, in the
 * order the page draws them, wherever a slot holds one. Each has an anchor
 * of its own, so two sections under one heading are two places on the page:
 * the second "Use it" is `use-it-1`, as a documentation page's would be.
 *
 * The anchors come from the page's whole list, so they are the same on
 * every render, and the table of contents and each section agree on them.
 *
 * @param {Array<object>} tree - The page's component instances, as DruxtCanvas built them.
 * @returns {Array<{uuid: string, id: string, text: string}>} The sections.
 */
export const canvasSections = (tree) => {
  const slugger = new GithubSlugger()
  const sections = []
  const walk = (node) => {
    const { heading } = node.props || {}
    if (node.componentId === SECTION && typeof heading === 'string' && heading) {
      sections.push({ uuid: node.uuid, id: slugger.slug(heading), text: heading })
    }
    for (const children of Object.values(node.slots || {})) children.forEach(walk)
  }
  ;(tree || []).forEach(walk)
  return sections
}
