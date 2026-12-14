/**
 * What a backend the reader names may put on this site's pages.
 *
 * The Try it card renders a text field as HTML, the way Drupal formats it.
 * A Drupal the reader types in is not this site's to trust, so every string
 * in its answers that holds markup goes through a sanitiser first, and a
 * string that is a script URL is dropped.
 */

/** DOMPurify's settings: no styling, and nothing that takes input. */
export const SANITIZE = {
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
  FORBID_ATTR: ['style'],
}

// Browsers ignore control characters and spaces in a URL's scheme, so
// `java\tscript:` runs as `javascript:` does.
const SCRIPT_URL = /^(javascript|vbscript):|^data:text\/html/i
const scheme = (value) => [...value.slice(0, 64)].filter((c) => c.charCodeAt(0) > 32).join('')

/** Markup removed outright, for when no sanitiser can run. */
const strip = (html) => html.replace(/<[^>]*>/g, '').replace(/</g, '')

/**
 * A backend's answer with its markup sanitised and its script URLs dropped.
 *
 * @param {*} value - The parsed answer, or any part of it.
 * @param {Function|null} sanitize - Cleans an HTML string. Without one, the
 *   markup is removed instead.
 * @returns {*} The answer, cleaned.
 */
export const cleanUntrusted = (value, sanitize) => {
  if (typeof value === 'string') {
    if (SCRIPT_URL.test(scheme(value))) return ''
    if (!value.includes('<')) return value
    return sanitize ? sanitize(value) : strip(value)
  }
  if (Array.isArray(value)) return value.map((item) => cleanUntrusted(item, sanitize))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleanUntrusted(item, sanitize)]))
  }
  return value
}
