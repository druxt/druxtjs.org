/**
 * Where a generated API page's source lives in the druxt.js repository.
 *
 * docgen writes no source path into the page, so the URL is rebuilt from the
 * content path. Every package keeps its code under `src/`, which the content
 * tree leaves out: `api/packages/entity/components/DruxtField` comes from
 * `packages/entity/src/components/DruxtField.vue`.
 */

import { isExternal } from './link.js'

const REPO = 'https://github.com/druxt/druxt.js'

/**
 * The GitHub URL for an API page's source file.
 *
 * @param {string} dir - The document's directory, e.g. '/api/packages/entity/components'.
 * @param {string} slug - The document's slug, e.g. 'DruxtField'.
 * @param {string} [ref] - The commit the reference was generated from; HEAD without one.
 * @returns {?string} The URL, or null for a page with no single source file.
 */
export const apiSourceUrl = (dir, slug, ref = 'HEAD') => {
  if (!dir || !slug || !dir.startsWith('/api/packages/')) return null

  const [pkg, ...tail] = dir.replace('/api/packages/', '').split('/').filter(Boolean)
  if (!pkg) return null

  // The changelog is the one file that sits beside src/, not inside it.
  if (slug === 'CHANGELOG' && !tail.length) {
    return `${REPO}/blob/${ref}/packages/${pkg}/CHANGELOG.md`
  }

  // The components directory's own index page has no file of its own; the
  // other buckets keep an index.js.
  if (slug === 'index' && tail[0] === 'components') return `${REPO}/tree/${ref}/packages/${pkg}/src/${tail.join('/')}`
  const extension = tail[0] === 'components' ? '.vue' : '.js'
  const file = [...tail, slug].join('/') + extension
  return `${REPO}/blob/${ref}/packages/${pkg}/src/${file}`
}

/**
 * A parsed document with its relative links pointed at druxt.js, for a page
 * copied from the root of that repository.
 *
 * @param {object} node - A document's body, or a node in it.
 * @param {string} [ref] - The commit the page was copied from; HEAD without one.
 * @returns {object} The same body, with a copy of each node that changed.
 */
export const repositoryLinks = (node, ref = 'HEAD') => {
  const { href } = node.props || {}
  const relative = typeof href === 'string' && href && !/^[#/]/.test(href) && !isExternal(href)
  return {
    ...node,
    ...(relative ? { props: { ...node.props, href: `${REPO}/blob/${ref}/${href.replace(/^\.\//, '')}` } } : {}),
    ...(node.children ? { children: node.children.map((child) => repositoryLinks(child, ref)) } : {}),
  }
}
