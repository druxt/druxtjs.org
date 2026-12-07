import GithubSlugger from 'github-slugger'

/** The Canvas component that is a section of formatted text under a heading. */
const SECTION = 'js.prose'

// Collects sections in the order they are added, each with an anchor the
// ones before it do not have.
const sectioner = () => {
  const slugger = new GithubSlugger()
  const list = []
  return {
    list,
    add(type, uuid, props) {
      const { heading } = props || {}
      if (type === SECTION && typeof heading === 'string' && heading) {
        list.push({ uuid, id: slugger.slug(heading), text: heading })
      }
    },
  }
}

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
  const section = sectioner()
  const walk = (node) => {
    section.add(node.componentId, node.uuid, node.props)
    for (const children of Object.values(node.slots || {})) children.forEach(walk)
  }
  ;(tree || []).forEach(walk)
  return section.list
}

/**
 * The sections of an editor's draft, from the document Canvas's content API
 * answers with: the same anchors, worked out the same way, for the page as
 * the editor has it now. An element's key is its instance's id.
 *
 * @param {object|null} content - The draft's json-render document.
 * @returns {Array<{uuid: string, id: string, text: string}>} The sections.
 */
export const canvasDraftSections = (content) => {
  const section = sectioner()
  const elements = (content && content.elements) || {}
  const seen = new Set()
  const walk = (key) => {
    const element = elements[key]
    if (!element || seen.has(key)) return
    seen.add(key)
    section.add(element.type, key, element.props)
    // The default slot first, then the named ones, as the page draws them.
    const { default: unnamed, ...named } = element.slots || {}
    ;[...(element.children || []), ...(unnamed || []), ...Object.values(named).flat()].forEach(walk)
  }
  if (content && typeof content.root === 'string') walk(content.root)
  return section.list
}
