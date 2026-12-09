/**
 * Builder for `/sitemap.xml`.
 *
 * Pure and side-effect free, so it can be unit tested without a build.
 */

const { SITE_ORIGIN, SECTIONS } = require('./site')

/** Homepage settings. It is the only URL that is not a content document. */
const HOME = { priority: 1.0, changefreq: 'weekly' }

/**
 * Escape the five XML predefined entities.
 *
 * A sitemap that is not well-formed XML is rejected whole.
 *
 * @param {string} value - Raw text.
 * @returns {string} XML-safe text.
 */
const escapeXml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

/**
 * A `<lastmod>` value: the day, in UTC, of an ISO 8601 date and time.
 *
 * A date that does not parse gives none, because a search engine that meets
 * a wrong date stops trusting the rest.
 *
 * @param {?string} changed - When the page last changed.
 * @returns {?string} `YYYY-MM-DD`, or null.
 */
const lastmod = (changed) => {
  if (typeof changed !== 'string' || !changed) return null
  const date = new Date(changed)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
}

/**
 * One `<url>` entry.
 *
 * Only a page authored in Drupal has a `<lastmod>`, from the date Drupal
 * saved it. A generated page has none: its file's modification time is the
 * time of the checkout that built the image.
 *
 * @param {object} entry - The URL, changefreq, priority and last change.
 * @returns {string} The XML fragment.
 */
const urlEntry = (entry) => [
  '  <url>',
  '    <loc>' + escapeXml(entry.loc) + '</loc>',
  ...(lastmod(entry.changed) ? ['    <lastmod>' + lastmod(entry.changed) + '</lastmod>'] : []),
  '    <changefreq>' + entry.changefreq + '</changefreq>',
  '    <priority>' + entry.priority.toFixed(1) + '</priority>',
  '  </url>',
].join('\n')

/**
 * Render `/sitemap.xml`.
 *
 * Priority is per section, as a relative hint between this site's own URLs.
 *
 * @param {Array<object>} docs - Documents from readContent().
 * @param {object} [options] - Overrides, for tests.
 * @param {string} [options.origin] - Absolute origin for URLs.
 * @param {Date} [options.now] - Clock, for deterministic tests.
 * @returns {string} The complete XML document, newline terminated.
 */
const buildSitemap = (docs, options) => {
  const settings = options || {}
  const origin = settings.origin || SITE_ORIGIN
  const now = settings.now || new Date()


  const entries = [{
    loc: origin + '/',
    changefreq: HOME.changefreq,
    priority: HOME.priority,
  }]

  docs.forEach((doc) => {
    // The homepage is added above; a root content/README.md would duplicate it.
    if (doc.route === '/') return

    const section = SECTIONS[doc.section]
    entries.push({
      loc: origin + doc.route,
      changed: doc.changed,
      changefreq: section ? section.changefreq : 'monthly',
      priority: section ? section.priority : 0.5,
    })
  })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(urlEntry),
    '</urlset>',
    '',
  ].join('\n')
}

module.exports = { buildSitemap, escapeXml, lastmod }
