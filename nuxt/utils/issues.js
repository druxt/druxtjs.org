import { headingId } from './headings.js'

/**
 * Troubleshooting issues: the docs_issue nodes the troubleshooting page
 * lists by area, through the docs_issues view.
 *
 * The areas are field_issue_area's allowed values, in its order. The tests
 * keep this list equal to the field's storage config.
 */
export const AREAS = [
  { value: 'install', label: 'Install and build' },
  { value: 'backend', label: 'Drupal backend' },
  { value: 'routing', label: 'Pages and routing' },
  { value: 'stale', label: 'Stale or changed content' },
]

export const ISSUE_TYPE = 'node--docs_issue'

/** The page every issue is listed on. Each issue's own page is below it. */
export const ISSUES_PATH = '/how-to/troubleshooting'

/**
 * Whether a path is the troubleshooting page or one of its issues' pages.
 *
 * @param {string} path - A route's path.
 * @returns {boolean} True for the page and each issue's page.
 */
export const onIssuesPage = (path) => path === ISSUES_PATH || String(path).startsWith(`${ISSUES_PATH}/`)

/** The view that lists the issues, and runs the search. */
export const ISSUES_VIEW = { viewId: 'docs_issues', displayId: 'default' }

/** The view's exposed filters, by identifier. The tests keep them equal to the view's. */
export const VIEW_FILTERS = ['area', 'q']

/** The view's exposed filter for the words of a search, by its identifier. */
export const SEARCH_FILTER = 'q'

/**
 * The search's URL query key. DruxtView keeps each exposed filter in the
 * URL under `filter[identifier]`, as Drupal names it.
 */
export const SEARCH_KEY = `filter[${SEARCH_FILTER}]`

/**
 * The words a route searches for, or an empty string.
 *
 * Vue Router reads `filter[q]` as a flat key, and a query parsed with qs has
 * it nested, so both are read.
 *
 * @param {object} query - The route's query.
 * @returns {string} The search.
 */
export const searchFromQuery = (query = {}) => {
  const nested = query.filter && typeof query.filter === 'object' ? query.filter[SEARCH_FILTER] : undefined
  const value = query[SEARCH_KEY] !== undefined ? query[SEARCH_KEY] : nested
  return String((Array.isArray(value) ? value[0] : value) || '')
}

/**
 * The route that searches the list for some words, keeping the rest of the
 * query: the area, and anything else in the URL.
 *
 * @param {object} query - The route's query.
 * @param {string} words - The search, which may be empty.
 * @returns {object} The new query.
 */
export const queryWithSearch = (query = {}, words = '') => {
  const next = { ...query }
  delete next[SEARCH_KEY]
  // The search's old key. The server renames it to SEARCH_KEY, so a cleared
  // search that left it behind would come back on the next load.
  delete next.q
  if (next.filter && typeof next.filter === 'object') {
    const filter = { ...next.filter }
    delete filter[SEARCH_FILTER]
    if (Object.keys(filter).length) next.filter = filter
    else delete next.filter
  }
  const q = String(words).trim()
  if (q) next[SEARCH_KEY] = q
  // A new search starts at the first page of results.
  delete next.page
  return next
}

/**
 * The query key for the area. The list filters the view's results by area
 * itself, so each area's count is known from one response.
 */
export const AREA_KEY = 'area'

/**
 * The area as the view's exposed filter, in a URL DruxtView wrote. The view
 * filters on it before the list does, so a link that keeps it hides issues.
 */
const AREA_FILTER_KEY = `filter[${AREA_KEY}]`

/**
 * The area a route names, or an empty string for all of them.
 *
 * @param {object} query - The route's query.
 * @returns {string} One of AREAS' values, or an empty string.
 */
export const areaFromQuery = (query = {}) => {
  const nested = query.filter && typeof query.filter === 'object' ? query.filter[AREA_KEY] : undefined
  const value = String(query[AREA_KEY] || query[AREA_FILTER_KEY] || nested || '')
  return AREAS.some((area) => area.value === value) ? value : ''
}

/**
 * A query without the view's own area filter, flat or nested.
 *
 * @param {object} query - The route's query.
 * @returns {object} A copy without it.
 */
const withoutAreaFilter = (query) => {
  const next = { ...query }
  delete next[AREA_FILTER_KEY]
  if (next.filter && typeof next.filter === 'object') {
    const filter = { ...next.filter }
    delete filter[AREA_KEY]
    if (Object.keys(filter).length) next.filter = filter
    else delete next.filter
  }
  return next
}

/**
 * The area chips: All, then each area the issues have, with its count and
 * the location that picks it.
 *
 * @param {Array<object>} issues - Issues from issueOf().
 * @param {string} active - The area picked, or an empty string.
 * @param {object} route - The current route, `{ query }`.
 * @returns {Array<object>} `{ value, label, count, active, to }` each.
 */
export const chipsOf = (issues, active, route) => {
  const to = (value) => {
    const query = withoutAreaFilter(route.query || {})
    if (value) query[AREA_KEY] = value
    else delete query[AREA_KEY]
    return { path: ISSUES_PATH, query }
  }
  return [{ value: '', label: 'All' }, ...AREAS]
    .map((area) => ({
      ...area,
      count: issues.filter((issue) => !area.value || issue.area === area.value).length,
    }))
    .filter((chip) => !chip.value || chip.count || chip.value === active)
    .map((chip) => ({ ...chip, active: chip.value === active, to: to(chip.value) }))
}

/** The area an issue is in, as groupByArea() files it. */
const areaOf = (entity) => {
  const value = (entity.attributes || {}).field_issue_area || ''
  return AREAS.some((area) => area.value === value) ? value : ''
}

/**
 * An issue's slug: the last segment of its alias, which Drupal's pathauto
 * makes from its title.
 *
 * @param {object} entity - The issue node.
 * @returns {string} The slug, or an empty string without an alias.
 */
export const slugOf = (entity) => {
  const alias = (((entity || {}).attributes || {}).path || {}).alias || ''
  return alias.startsWith(`${ISSUES_PATH}/`) ? alias.slice(ISSUES_PATH.length + 1) : ''
}

/**
 * A title's text and `inline code`, as the parts it renders in.
 *
 * @param {string} title - The title.
 * @returns {Array<{ code: boolean, text: string }>} The parts.
 */
export const segmentsOf = (title) =>
  String(title)
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((part) => (/^`[^`]+`$/.test(part) ? { code: true, text: part.slice(1, -1) } : { code: false, text: part }))

/**
 * One issue node as the list shows it.
 *
 * @param {object} entity - The issue node.
 * @returns {object} `{ entity, slug, title, segments, area, summary }`.
 */
export const issueOf = (entity) => {
  const attributes = entity.attributes || {}
  const title = attributes.title || ''
  return {
    entity,
    slug: slugOf(entity),
    title,
    segments: segmentsOf(title),
    area: areaOf(entity),
    summary: attributes.field_description || '',
  }
}

/**
 * Issues grouped by area, in AREAS order, keeping the order they came in
 * within an area. An issue whose area is not one of them is listed last,
 * under "Other", rather than lost.
 *
 * Each group's id is the one the page's contents gives its heading, which
 * Drupal numbers page-wide when another heading has the same text.
 *
 * @param {Array<object>} issues - Issues from issueOf().
 * @param {Array<object>} [toc] - The page's contents, `{ id, text }` each.
 * @returns {Array<object>} `{ value, label, id, issues }`, without empty groups.
 */
export const groupByArea = (issues, toc = []) => {
  const used = new Set()
  const idFor = (label) => {
    const entry = toc.find((o) => o.text === label && !used.has(o.id))
    if (!entry) return headingId(label)
    used.add(entry.id)
    return entry.id
  }
  return [...AREAS, { value: '', label: 'Other' }]
    .map((area) => ({ ...area, issues: issues.filter((issue) => issue.area === area.value) }))
    .filter((group) => group.issues.length)
    .map((group) => ({ ...group, id: idFor(group.label) }))
}

/**
 * The issue a hash on the troubleshooting page names: by its slug, which
 * the list gives an open issue, or by the id the page's contents once gave
 * the issue's title, which older links carry.
 *
 * @param {string} hash - The URL's hash, with or without its `#`.
 * @param {Array<object>} issues - Issues from issueOf().
 * @returns {string} The issue's slug, or an empty string when no issue has it.
 */
/**
 * A URL's hash, decoded. One that is not valid percent-encoding names nothing.
 *
 * @param {string} hash - The hash, with or without its `#`.
 * @returns {string} The decoded hash, or an empty string.
 */
export const decodeHash = (hash) => {
  try {
    return decodeURIComponent(String(hash || '').replace(/^#/, ''))
  } catch (error) {
    return ''
  }
}

export const slugFromHash = (hash, issues) => {
  const id = decodeHash(hash)
  const found = id && issues.find((issue) => issue.slug && (issue.slug === id || headingId(issue.title) === id))
  return found ? found.slug : ''
}
