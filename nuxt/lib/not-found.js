import DruxtRouter from 'druxt-router/dist/components/DruxtRouter.vue'

/**
 * Answers a path a route cannot render.
 *
 * DruxtRouter's middleware, which the catch-all route runs for every path no
 * page claims, asks Drupal for the path: a redirect Drupal holds is sent with
 * Drupal's status, a path Drupal refuses keeps Drupal's status, and anything
 * else is the 404. A route that claims a path first, such as a section or the
 * modules, ends here when it has no page for it, so the path is answered as
 * the catch-all would answer it.
 *
 * @param {object} context - The Nuxt context of the route's asyncData.
 * @returns {Promise<void>}
 */
export const notFound = async (context) => {
  await DruxtRouter.middleware(context)
  // DruxtRouter's own answer stands: a redirect, or Drupal's refusal, such
  // as a 403 for a page this account may not read.
  if (!context._redirected && !context._errored) context.error({ statusCode: 404, message: 'Document not found' })
}
