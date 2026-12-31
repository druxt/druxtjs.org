/**
 * Build the app against Drupal.
 *
 * Without a build there is nothing to run, so a failure ends the process and
 * the platform starts it again. With the previous build's pages to serve, that
 * restart would drop every request made during it, so the build is tried again
 * here instead.
 */

/**
 * Wait for Drupal and build, until a build succeeds.
 *
 * @param {object} options - Options.
 * @param {Function} options.wait - Resolves once Drupal can be built against.
 * @param {Function} options.build - Builds; rejects when it fails.
 * @param {boolean} [options.retry] - Try again after a failure, rather than reject.
 * @param {number} [options.delay] - Milliseconds between attempts.
 * @param {Function} [options.log] - Logs a line.
 * @returns {Promise<void>} Resolves once built.
 */
const buildUntilUp = async ({ wait, build, retry = false, delay = 30000, log = () => {} }) => {
  for (;;) {
    await wait()
    try {
      return await build()
    } catch (error) {
      if (!retry) throw error
      log(`the build failed, trying again in ${Math.round(delay / 1000)}s: ${error.message}`)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

module.exports = { buildUntilUp }
