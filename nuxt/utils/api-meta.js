/**
 * The head of a generated API page. Docgen writes neither a description nor a
 * kind into a page's frontmatter, and many pages open with the same sentence,
 * so both are read from the page's body.
 */

import { textOf } from './content.js'

/** Enough text for a search result to show a full snippet. */
const ENOUGH = 110

/** The kinds a title names, where two pages document one name. */
const TITLED_KINDS = ['class', 'typedef']

/** A jsdoc2md label line. The prose that opens a page ends at the first one. */
const LABEL = /^(Kind|Extends|Mixes|See|Example|Params?|Properties|Returns|Access|Default|Emits|Throws)\b/

/**
 * The paragraphs of a document, as plain text.
 *
 * @param {object} document - A @nuxt/content document.
 * @returns {string[]} One string per paragraph, in page order.
 */
const paragraphs = (document) =>
  (((document || {}).body || {}).children || [])
    .filter((node) => node.type === 'element' && (node.tag === 'p' || node.tag === 'blockquote'))
    .map((node) => textOf(node).replace(/\s+/g, ' ').trim())
    .filter(Boolean)

/**
 * The paragraphs that open a page, before its first label line: the text
 * about the page's own subject, without its members'.
 *
 * @param {object} document - A @nuxt/content document.
 * @returns {string[]} One string per paragraph.
 */
const opening = (document) => {
  const all = paragraphs(document)
  const end = all.findIndex((text) => LABEL.test(text))
  return end === -1 ? all : all.slice(0, end)
}

/**
 * What a page documents, from the `Kind` line jsdoc2md writes under the
 * page's opening prose. A later one belongs to a member, so it is not read.
 *
 * @param {object} document - A @nuxt/content document.
 * @returns {?string} `class`, `typedef`, `mixin`, `function` or `constant`.
 */
export const apiKind = (document) => {
  const label = paragraphs(document).find((text) => LABEL.test(text))
  const match = /^Kind: global (\w+)/.exec(label || '')
  return match ? match[1] : null
}

/**
 * The npm package an API page belongs to.
 *
 * @param {string} path - The route path.
 * @returns {?string} The package name, such as 'druxt-menu'.
 */
const packageOf = (path) => {
  const match = /^\/api\/packages\/([^/]+)/.exec(path || '')
  if (!match) return null
  return match[1] === 'druxt' ? 'druxt' : `druxt-${match[1]}`
}

/**
 * A description for an API page: its opening paragraphs, up to a full
 * snippet's worth, led by the package name. A deprecation notice follows the
 * text it qualifies, because sixteen pages open with the same notice.
 *
 * @param {object} document - A @nuxt/content document.
 * @param {string} path - The route path.
 * @returns {string} A plain-text summary, or an empty string.
 */
export const apiDescription = (document, path) => {
  if (document && document.description) return document.description

  const prose = opening(document).filter((text) => !/^(TODO|FIXME|NOTE|XXX)\b[:\s]/i.test(text))
  const deprecated = (text) => /^Deprecated\b/i.test(text)
  const ordered = [...prose.filter((text) => !deprecated(text)), ...prose.filter(deprecated)]

  let summary = ''
  for (const text of ordered) {
    if (summary.length >= ENOUGH) break
    summary += (summary ? ' ' : '') + (/[.!?:]$/.test(text) ? text : `${text}.`)
  }
  if (!summary) return ''

  const name = packageOf(path)
  return name && !summary.includes(name) ? `${name}: ${summary}` : summary
}

/**
 * A title for an API page. A class and the component of the same name, or a
 * typedef and the utility that builds it, are titled alike by docgen, so the
 * kind is added to tell them apart.
 *
 * @param {object} document - A @nuxt/content document.
 * @returns {string} The title, e.g. 'DruxtMenu class (druxt-menu)'.
 */
export const apiTitle = (document) => {
  const title = (document || {}).title || ''
  const kind = apiKind(document)
  if (!title || !TITLED_KINDS.includes(kind)) return title
  if (new RegExp(`\\b${kind}\\b`, 'i').test(title)) return title
  const suffix = / \([^)]+\)$/.exec(title)
  return suffix ? `${title.slice(0, suffix.index)} ${kind}${suffix[0]}` : `${title} ${kind}`
}
