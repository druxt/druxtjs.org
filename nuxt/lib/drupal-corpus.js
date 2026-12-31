/**
 * The authored documentation, read from Drupal, in the shape
 * `content-index.js` produces for the generated pages.
 *
 * The database is the source of truth for the authored pages, but the
 * machine-readable indexes were built from a markdown corpus baked into the
 * image at its pinned commit. A page authored in Drupal was therefore served
 * to readers and absent from `sitemap.xml` and `llms.txt` until the pin
 * moved. This reads the same pages the site renders.
 *
 * The generated reference pages (`api/`, `components/`, and the module
 * READMEs) have no Drupal representation by design, so they keep coming from
 * the image and the two are merged.
 *
 * Deliberately plain CommonJS with no Druxt packages: the production server
 * loads this before the Nuxt app exists, and the tests import it without the
 * app's dependencies.
 */

const { getJson } = require('../server/backend')
const { exampleHref, parseExampleLink } = require('./example-link')

/** The paragraph bundles a page body is built from. */
const PARAGRAPH_TYPES = [
  'docs_callout',
  'docs_code',
  'docs_diagram',
  'docs_image',
  'docs_issue_list',
  'docs_layout_section',
  'docs_live_example',
  'docs_rich_text',
  'docs_text',
]

/** How many pages to ask for at a time. */
const PAGE_SIZE = 50

/** A guard against following `next` forever if a backend misbehaves. */
const MAX_REQUESTS = 50

/**
 * The collection URL: published nodes, with their body paragraphs included.
 *
 * Sparse fieldsets keep this to what the indexes actually use. The body is
 * needed because `llms-full.txt` carries the whole page.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @param {string} [bundle] - The node type.
 * @returns {string} The absolute URL.
 */
const collectionUrl = (baseUrl, bundle = 'doc_page') => {
  const url = new URL(`/jsonapi/node/${bundle}`, baseUrl)
  const params = url.searchParams
  params.set('filter[status]', '1')
  params.set('sort', 'field_weight,title')
  params.set('page[limit]', String(PAGE_SIZE))
  // The media is included for an image's alt text alone, which is the only
  // part of an image that reads as text in llms-full.txt.
  params.set('include', 'field_content,field_content.field_media,field_content.field_media.field_media_image')
  params.set(`fields[node--${bundle}]`, 'title,path,changed,field_description,field_weight,field_content')
  params.set('fields[media--image]', 'field_media_image')
  params.set('fields[file--file]', 'uri')
  params.set('fields[paragraph--docs_text]', 'field_text')
  params.set('fields[paragraph--docs_rich_text]', 'field_rich_text')
  params.set('fields[paragraph--docs_callout]', 'field_callout,field_callout_type')
  params.set('fields[paragraph--docs_code]', 'field_code,field_language')
  params.set('fields[paragraph--docs_diagram]', 'field_diagram,field_syntax')
  params.set('fields[paragraph--docs_image]', 'field_media')
  params.set('fields[paragraph--docs_live_example]', 'field_example')
  params.set('fields[paragraph--docs_issue_list]', 'drupal_internal__id')
  params.set('fields[paragraph--docs_layout_section]', 'behavior_settings')
  return url.href
}

/**
 * A long-text field's raw value, whatever shape JSON:API gave it.
 *
 * @param {*} field - The field value.
 * @returns {string} The raw text, or an empty string.
 */
const textValue = (field) => {
  if (typeof field === 'string') return field
  if (field && typeof field === 'object' && typeof field.value === 'string') return field.value
  return ''
}

/**
 * Fence code with more backticks than any run inside it, so a code sample
 * that itself shows a fence cannot close this one early.
 *
 * @param {string} code - The code.
 * @param {string} info - The language or syntax.
 * @returns {string} The fenced block.
 */
const fenced = (code, info) => {
  const longest = (code.match(/`+/g) || []).reduce((max, run) => Math.max(max, run.length), 0)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return fence + (info || '') + '\n' + code + '\n' + fence
}

/**
 * One paragraph as the markdown it was authored from.
 *
 * Markdown rather than the rendered HTML: the indexes have always carried
 * markdown, the authored text is stored as markdown, and reconstructing it
 * keeps a page's entry the same whether it came from Drupal or from a file.
 *
 * @param {object} paragraph - The included paragraph resource.
 * @param {Map<string, object>} [byId] - The included resources.
 * @param {Array<object>} [issues] - The troubleshooting issues' documents.
 * @returns {string} The markdown, or an empty string for a structural paragraph.
 */
const paragraphMarkdown = (paragraph, byId = new Map(), issues = []) => {
  const type = String(paragraph.type || '').replace(/^paragraph--/, '')
  const attributes = paragraph.attributes || {}

  switch (type) {
    case 'docs_text':
      return textValue(attributes.field_text)

    case 'docs_rich_text':
      return textValue(attributes.field_rich_text)

    // Already authored as a blockquote, so it carries its own marker.
    case 'docs_callout':
      return textValue(attributes.field_callout)

    case 'docs_code': {
      const code = textValue(attributes.field_code)
      if (!code) return ''
      return fenced(code, attributes.field_language)
    }

    case 'docs_diagram': {
      const source = textValue(attributes.field_diagram)
      if (!source) return ''
      return fenced(source, attributes.field_syntax)
    }

    // The alt text is the only part of an image that reads as text. It sits
    // on the media's own image relationship, not on the paragraph.
    case 'docs_image': {
      const reference = ((paragraph.relationships || {}).field_media || {}).data
      const media = reference && byId.get(`${reference.type}:${reference.id}`)
      const image = media && ((media.relationships || {}).field_media_image || {}).data
      const alt = image && image.meta && image.meta.alt
      const file = image && byId.get(`${image.type}:${image.id}`)
      const src = (file && file.attributes && file.attributes.uri && file.attributes.uri.url) || ''
      return alt ? `![${alt}](${src})` : ''
    }

    // A live example is a link to its card as the page renders it: a path on
    // this site, as an image's file is, with the backend the card uses.
    case 'docs_live_example': {
      const query = parseExampleLink(textValue(attributes.field_example))
      return query ? `[Live example: \`<${query.component}>\`](${exampleHref(query)})` : ''
    }

    // The Issues list renders every troubleshooting issue. Each has its own
    // entry with its fix, so here it is a link to that entry and its summary.
    case 'docs_issue_list':
      return issues
        .map(({ route, title, description }) => `- [${title}](${route})${description ? `: ${description}` : ''}`)
        .join('\n')

    // A section is a layout, not content. Its children are listed beside it.
    case 'docs_layout_section':
      return ''

    default:
      return ''
  }
}

/**
 * Index the included resources by type and id, for relationship lookups.
 *
 * @param {Array<object>} included - A JSON:API document's `included`.
 * @returns {Map<string, object>} Resources keyed `type:id`.
 */
const indexIncluded = (included) => {
  const byId = new Map()
  for (const resource of included || []) {
    if (resource && resource.type && resource.id) byId.set(`${resource.type}:${resource.id}`, resource)
  }
  return byId
}

/**
 * A page's body, as the markdown its paragraphs were authored from.
 *
 * @param {object} page - The node resource.
 * @param {Map<string, object>} byId - The included resources.
 * @param {Array<object>} issues - The troubleshooting issues' documents.
 * @returns {string} The body markdown.
 */
const bodyOf = (page, byId, issues) => {
  const references = ((page.relationships || {}).field_content || {}).data || []
  return references
    .map((reference) => byId.get(`${reference.type}:${reference.id}`))
    .filter(Boolean)
    .map((paragraph) => paragraphMarkdown(paragraph, byId, issues))
    .filter((markdown) => markdown !== '')
    .join('\n\n')
}

/**
 * One page as an index document.
 *
 * @param {object} page - The node resource.
 * @param {Map<string, object>} byId - The included resources.
 * @param {Array<object>} [issues] - The troubleshooting issues' documents.
 * @returns {object|null} The document, or null without a usable alias.
 */
const documentOf = (page, byId, issues = []) => {
  const attributes = page.attributes || {}
  const alias = attributes.path && attributes.path.alias
  if (typeof alias !== 'string' || !alias.startsWith('/')) return null

  return {
    route: alias,
    title: attributes.title || '',
    description: attributes.field_description || '',
    weight: typeof attributes.field_weight === 'number' ? attributes.field_weight : 0,
    section: alias.split('/').filter(Boolean)[0] || null,
    // When Drupal last saved the page, which the sitemap gives as lastmod.
    changed: attributes.changed || null,
    content: bodyOf(page, byId, issues),
  }
}

/**
 * Every published documentation page Drupal holds.
 *
 * Throws when any page of results cannot be read. Returning what it managed
 * to collect would be worse than failing: the caller caches the result as a
 * good one, so a moment of Drupal being unreachable would publish a sitemap
 * with the authored pages missing, and hold it for the time to live. A
 * crawler reads that as those pages having been removed. Failing instead
 * leaves the previous answer standing, which is the whole point of holding
 * one.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - The JSON getter, for tests.
 * @param {Function} [options.log] - Logs a line.
 * @throws {Error} When Drupal cannot be read, or answers something unusable.
 * @returns {Promise<Array<object>>} The documents.
 */
/**
 * Read the paragraphs a collection left out, one at a time.
 *
 * JSON:API omits an included paragraph when the node's reference isn't the
 * paragraph's current revision, which a workspace import can leave behind.
 * The page still renders it, so the indexes have to carry it too. One that
 * can't be read is left out, and doesn't cost the rest of the corpus.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @param {object} page - The node resource.
 * @param {Map<string, object>} byId - The included resources, added to here.
 * @param {object} options - Options.
 * @param {Function} options.fetch - Fetches a JSON document.
 * @param {Function} options.log - Logs a paragraph that could not be read.
 */
const readOmitted = async (baseUrl, page, byId, { fetch, log }) => {
  const references = ((page.relationships || {}).field_content || {}).data || []
  for (const { type, id } of references) {
    if (byId.has(`${type}:${id}`) || type === 'paragraph--docs_layout_section') continue
    const url = new URL(`/jsonapi/paragraph/${type.replace(/^paragraph--/, '')}/${id}`, baseUrl)
    if (type === 'paragraph--docs_image') url.searchParams.set('include', 'field_media,field_media.field_media_image')
    try {
      const body = await fetch(url.href)
      byId.set(`${type}:${id}`, body.data)
      for (const [key, resource] of indexIncluded(body.included)) byId.set(key, resource)
    } catch (error) {
      log(`drupal corpus: paragraph ${id} not read: ${error.message}`)
    }
  }
}

/**
 * Every published node of one type, as index documents.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @param {string} bundle - The node type.
 * @param {Array<object>} issues - The troubleshooting issues' documents.
 * @param {object} options - Options.
 * @param {Function} options.fetch - Fetches a JSON document.
 * @param {Function} options.log - Logs a line.
 * @throws {Error} When Drupal cannot be read, or answers something unusable.
 * @returns {Promise<Array<object>>} The documents.
 */
const fetchCollection = async (baseUrl, bundle, issues, { fetch, log }) => {
  const documents = []
  let next = collectionUrl(baseUrl, bundle)
  let requests = 0

  while (next && requests < MAX_REQUESTS) {
    requests += 1
    const body = await fetch(next)
    if (!body || !Array.isArray(body.data)) {
      log(`drupal corpus: no usable answer from ${next}`)
      throw new Error(`Drupal did not answer with a page of documents: ${next}`)
    }

    const byId = indexIncluded(body.included)
    for (const page of body.data) {
      await readOmitted(baseUrl, page, byId, { fetch, log })
      const document = documentOf(page, byId, issues)
      if (document) documents.push(document)
    }

    const link = (body.links || {}).next
    next = link && typeof link.href === 'string' ? link.href : null
  }

  // The guard against following `next` forever must not become a quiet way
  // of returning half the corpus. Reaching it with pages still to read is
  // the same failure as a page that could not be read, and gets the same
  // answer: fail, and leave the previous index standing.
  if (next) {
    log(`drupal corpus: still paginating after ${MAX_REQUESTS} requests`)
    throw new Error(`Drupal has more pages than ${MAX_REQUESTS} requests can read`)
  }

  return documents
}

/** The Drupal path of the front page's Canvas page, which the site answers at `/`. */
const CANVAS_FRONT_PATH = '/home'

/**
 * The Canvas page collection: each page's title, description, path and
 * component instances. Canvas answers a reader the pages they may see, so
 * an anonymous read is the published ones.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @returns {string} The absolute URL.
 */
const canvasCollectionUrl = (baseUrl) => {
  const url = new URL('/jsonapi/canvas_page/canvas_page', baseUrl)
  url.searchParams.set('page[limit]', String(PAGE_SIZE))
  url.searchParams.set('fields[canvas_page--canvas_page]', 'title,description,path,status,changed,components')
  return url.href
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#039;': "'", '&#39;': "'", '&nbsp;': ' ' }

/**
 * A formatted text's lists as markdown lists. Each item starts a line, and
 * a list inside an item is indented under it, so a nested item stays an
 * item of its own.
 *
 * @param {string} html - The formatted text.
 * @returns {string} The text with its list tags replaced.
 */
const listMarkdown = (html) => {
  let depth = 0
  return html.replace(/<(\/?)(ul|ol|li)(?:\s[^>]*)?>/g, (tag, closing, name) => {
    if (name === 'li') return closing ? '' : `\n${'  '.repeat(Math.max(depth - 1, 0))}- `
    depth = Math.max(depth + (closing ? -1 : 1), 0)
    return closing && depth === 0 ? '\n\n' : ''
  })
}

/**
 * Canvas's formatted text as markdown. Its text format allows paragraphs,
 * lists, links and emphasis, and nothing else.
 *
 * @param {string} html - The formatted text.
 * @returns {string} The markdown.
 */
const htmlMarkdown = (html) =>
  listMarkdown(
    String(html || '')
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '[$2]($1)')
      .replace(/<\/?strong>/g, '**')
      .replace(/<\/?em>/g, '*')
      .replace(/<br\s*\/?>/g, '\n')
  )
    .replace(/<\/p>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#0?39);/g, (entity) => ENTITIES[entity])
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/**
 * A Canvas page's text: each component's heading, lead and formatted text,
 * in the page's order. The first heading is the page's own title, which the
 * document already carries.
 *
 * @param {Array<object>} components - The page's component instances.
 * @param {string} title - The page's title.
 * @returns {string} The body markdown.
 */
const canvasMarkdown = (components, title) =>
  (components || [])
    .flatMap(({ inputs_resolved: inputs }) => {
      const { heading, lead, text } = inputs || {}
      return [
        typeof heading === 'string' && heading !== title ? `## ${heading}` : '',
        typeof lead === 'string' ? lead.trim() : '',
        typeof text === 'string' ? htmlMarkdown(text) : '',
      ]
    })
    .filter((markdown) => markdown !== '')
    .join('\n\n')

/**
 * One Canvas page as an index document.
 *
 * @param {object} page - The `canvas_page` resource.
 * @returns {object|null} The document, or null for an unpublished page, one
 *   without an alias, and the front page's.
 */
const canvasDocumentOf = (page) => {
  const attributes = page.attributes || {}
  const alias = attributes.path && attributes.path.alias
  if (attributes.status === false || typeof alias !== 'string' || !alias.startsWith('/')) return null
  if (alias === CANVAS_FRONT_PATH) return null
  return {
    route: alias,
    title: attributes.title || '',
    description: attributes.description || '',
    weight: 0,
    section: alias.split('/').filter(Boolean)[0] || null,
    changed: attributes.changed || null,
    content: canvasMarkdown(attributes.components, attributes.title),
  }
}

/**
 * Every published Canvas page with a path of its own, read as
 * fetchCollection() reads the documentation: all of it, or a failure.
 *
 * @param {string} baseUrl - Drupal's base URL.
 * @param {object} options - Options.
 * @param {Function} options.fetch - The JSON getter.
 * @param {Function} options.log - Logs a line.
 * @throws {Error} When Drupal cannot be read, or answers something unusable.
 * @returns {Promise<Array<object>>} The documents.
 */
const fetchCanvasPages = async (baseUrl, { fetch, log }) => {
  const documents = []
  let next = canvasCollectionUrl(baseUrl)
  let requests = 0

  while (next && requests < MAX_REQUESTS) {
    requests += 1
    const body = await fetch(next)
    if (!body || !Array.isArray(body.data)) {
      log(`drupal corpus: no usable answer from ${next}`)
      throw new Error(`Drupal did not answer with a page of documents: ${next}`)
    }
    documents.push(...body.data.map(canvasDocumentOf).filter(Boolean))
    const link = (body.links || {}).next
    next = link && typeof link.href === 'string' ? link.href : null
  }

  if (next) {
    log(`drupal corpus: still paginating after ${MAX_REQUESTS} requests`)
    throw new Error(`Drupal has more pages than ${MAX_REQUESTS} requests can read`)
  }

  return documents
}

// Documentation pages, troubleshooting issues, each of which has a page of
// its own, and Canvas pages. Issues first, so the page their list is on can
// link each one.
const fetchDrupalDocs = async (baseUrl, { fetch = getJson, log = () => {} } = {}) => {
  const issues = await fetchCollection(baseUrl, 'docs_issue', [], { fetch, log })
  const pages = await fetchCollection(baseUrl, 'doc_page', issues, { fetch, log })
  const canvas = await fetchCanvasPages(baseUrl, { fetch, log })
  return [...pages, ...canvas, ...issues]
}

/**
 * The authored pages and the generated ones as one corpus.
 *
 * A route in both is described by the copy the site serves. That is Drupal's
 * for an authored page. For a module page it is the file, since
 * `pages/modules` reads the content tree alone, and the file is generated from
 * the release the site runs.
 *
 * @param {Array<object>} drupalDocs - Documents from Drupal.
 * @param {Array<object>} generatedDocs - Documents from the content tree.
 * @returns {Array<object>} The merged corpus, sorted by route.
 */
const mergeCorpus = (drupalDocs, generatedDocs) => {
  const byRoute = new Map()
  for (const doc of generatedDocs || []) byRoute.set(doc.route, doc)
  const generated = new Set(byRoute.keys())
  for (const doc of drupalDocs || []) {
    if (/^\/modules(\/|$)/.test(doc.route) && generated.has(doc.route)) continue
    byRoute.set(doc.route, doc)
  }
  return [...byRoute.values()].sort((a, b) => a.route.localeCompare(b.route))
}

module.exports = {
  PARAGRAPH_TYPES,
  canvasCollectionUrl,
  canvasDocumentOf,
  collectionUrl,
  fetchDrupalDocs,
  mergeCorpus,
  paragraphMarkdown,
}
