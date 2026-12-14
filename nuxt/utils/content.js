/**
 * Helpers for working with @nuxt/content v1 document bodies (a JSON AST).
 */

const isElement = (node, tag) => node && node.type === 'element' && node.tag === tag

/**
 * Depth-first search for the first <img>, returning it and its parent.
 *
 * @param {object} node - The AST node to search from.
 * @param {?object} parent - The node's parent, carried through the descent.
 * @returns {?object} The image and its parent, as { node, parent }.
 */
const findImage = (node, parent) => {
  // Linked images are badges, never the hero screenshot.
  if (isElement(node, 'a')) return null
  if (isElement(node, 'img')) return { node, parent }
  const children = (node && node.children) || []
  for (const child of children) {
    const found = findImage(child, node)
    if (found) return found
  }
  return null
}

/**
 * Pull a module README's opening screenshot out of the body, so the page can
 * render it as a hero figure.
 *
 * `body` comes back as a copy with the image, and any paragraph that only
 * wrapped it, removed.
 *
 * @param {object} document - The content document.
 * @returns {object} The hero image and remaining body, as { hero, body }.
 */
export const extractHero = (document) => {
  const body = document && document.body
  if (!body) return { hero: null, body }

  const found = findImage(body, null)
  if (!found) return { hero: null, body }

  const { node, parent } = found
  const hero = {
    src: node.props.src,
    alt: node.props.alt || '',
  }

  // Only treat it as the hero if it leads the document.
  const first = (body.children || []).find((o) => o.type === 'element')
  const leads = first && (first === parent || first === node
    || (first.children || []).includes(node))
  if (!leads) return { hero: null, body }

  const strip = (n) => ({
    ...n,
    children: (n.children || [])
      .filter((child) => child !== node)
      // Drop the paragraph that only wrapped the hero image, keeping one that
      // carries its own content. Text nodes count: a caption is one.
      .filter((child) => !(
        isElement(child, 'p')
        && (child.children || []).includes(node)
        && !(child.children || []).some((o) => o !== node && (
          (o.type === 'element' && o.tag !== 'img')
          || (o.type === 'text' && (o.value || '').trim())
        ))
      ))
      .map((child) => (child.children ? strip(child) : child)),
  })

  return { hero, body: strip(body) }
}

/**
 * Plain text of a node and everything under it.
 *
 * @param {?object} node - The AST node.
 * @returns {string} The concatenated text content.
 */
export const textOf = (node) => {
  if (!node) return ''
  if (node.type === 'text') return node.value || ''
  return (node.children || []).map(textOf).join('')
}

/**
 * A one-line summary of a document, for `<meta name="description">`.
 *
 * Almost nothing in `content/` sets a frontmatter description, so the first
 * paragraph stands in. lib/content-index.js `excerpt()` does the same job at
 * build time from raw Markdown; keep the skip rules in step.
 *
 * @param {object} document - A @nuxt/content document.
 * @returns {string} A plain-text summary, or an empty string.
 */
export const documentDescription = (document) => {
  if (document && document.description) return document.description

  const children = ((document || {}).body || {}).children || []

  for (const node of children) {
    if (node.type !== 'element') continue
    if (node.tag !== 'p' && node.tag !== 'blockquote') continue

    const text = textOf(node).replace(/\s+/g, ' ').trim()
    if (!text) continue
    // A note to a maintainer, not a summary.
    if (/^(TODO|FIXME|NOTE|XXX)\b[:\s]/i.test(text)) continue

    return text
  }

  return ''
}

/**
 * Sections a module README declares, used to build the in-page nav.
 *
 * @param {object} document - The content document.
 * @returns {object[]} Depth-2 headings as { id, text }.
 */
export const sections = (document) => (document.toc || [])
  .filter((o) => o.depth === 2)
  .map((o) => ({ id: o.id, text: o.text }))

/**
 * Where a document sits, for disambiguating a bare title.
 *
 * Documents can share a title, so this returns the path segments above the
 * leaf, title-cased and capped at the last two:
 *
 *   /modules/entity/deprecations -> 'Modules / Entity'
 *   /guide/theming               -> 'Guide'
 *   /api/packages/druxt/client   -> 'Packages / Druxt'
 *
 * Returns '' for a top-level path.
 *
 * @param {string} path - The document's route path.
 * @returns {string} A short human-readable location, or an empty string.
 */
export const documentContext = (path) => (path || '')
  .split('/')
  .filter(Boolean)
  .slice(0, -1)
  .slice(-2)
  .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, ' '))
  .join(' / ')

/** The first child of a node that is an element or carries text. */
const firstContent = (node) => (node.children || [])
  .find((child) => child.type === 'element' || (child.type === 'text' && (child.value || '').trim()))

/** Whether a paragraph holds only links and images: a badge row or an anchor. */
const onlyMarks = (node) => (node.children || [])
  .every((child) => (child.type === 'text' && !(child.value || '').trim()) || isElement(child, 'a') || isElement(child, 'img'))

/**
 * Split a document's body after its lead: the heading and the plain
 * paragraphs that open it, before its first list, code block, labelled
 * paragraph (such as docgen's **See** and **Example**) or second heading.
 *
 * A generated API page opens with an anchor, the component's heading and its
 * description. A module README opens with its badges, its description and
 * its screenshot.
 *
 * @param {object} body - The document's body.
 * @returns {object} The two bodies, as { lead, rest }, and the ids of the
 *   headings in the lead, as `ids`.
 */
export const splitLead = (body) => {
  const children = (body && body.children) || []
  let read = false
  let at = 0
  for (; at < children.length; at++) {
    const node = children[at]
    if (node.type !== 'element') continue
    if (/^h[1-3]$/.test(node.tag)) {
      if (read) break
      continue
    }
    if (node.tag === 'img') continue
    if (node.tag !== 'p') break
    if (onlyMarks(node)) continue
    if (isElement(firstContent(node), 'strong')) break
    read = true
  }
  const lead = children.slice(0, at)
  const ids = lead.filter((node) => node.type === 'element' && /^h[1-3]$/.test(node.tag) && node.props && node.props.id)
    .map((node) => node.props.id)
  return { lead: { ...body, children: lead }, rest: { ...body, children: children.slice(at) }, ids }
}

/** Whether a node, or anything in it, links to a docgen member anchor. */
const linksToMember = (node) => (isElement(node, 'a') && /^#module_/.test((node.props || {}).href || ''))
  || (node.children || []).some(linksToMember)

/**
 * Split a generated API page after its member index: the list of links to
 * its members that docgen writes ahead of the members themselves. So the
 * page reads description, examples and index, then whatever goes between,
 * then each member. A page with no index splits after its lead.
 *
 * @param {object} body - The document's body.
 * @returns {object} The two bodies, as { lead, rest }, and the ids of the
 *   headings before the split, as `ids`.
 */
export const splitAtMembers = (body) => {
  const children = (body && body.children) || []
  const index = children.findIndex((node) => isElement(node, 'ul') && linksToMember(node))
  if (index === -1) return splitLead(body)
  const lead = children.slice(0, index + 1)
  const ids = lead.filter((node) => node.type === 'element' && /^h[1-3]$/.test(node.tag) && node.props && node.props.id)
    .map((node) => node.props.id)
  return { lead: { ...body, children: lead }, rest: { ...body, children: children.slice(index + 1) }, ids }
}

/**
 * A table of contents with an entry added after the lead's headings.
 *
 * @param {object[]} toc - The document's table of contents.
 * @param {string[]} ids - The ids of the headings in the lead.
 * @param {object} entry - The entry to add.
 * @returns {object[]} The table of contents with the entry in place.
 */
export const tocAfterLead = (toc, ids, entry) => {
  const list = toc || []
  const at = list.filter((item) => ids.includes(item.id)).length
  return [...list.slice(0, at), entry, ...list.slice(at)]
}
