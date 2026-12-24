/**
 * Draw the share cards, the image each page's link shows when it is shared.
 *
 * They are drawn from the list of pages, which Drupal gives. The first request
 * for it comes just as a deploy leaves Drupal with empty caches, and it can
 * run out of time. The cards are then drawn once the site is up instead.
 */

/**
 * @param {object} options - Options.
 * @param {Function} options.corpus - Resolves the docs to draw cards for; rejects when Drupal can't list them.
 * @param {Function} options.render - Draws a card for each doc and resolves how many it drew.
 * @param {number} [options.delay] - Milliseconds between attempts.
 * @param {Function} [options.log] - Logs a line.
 * @returns {{ draw: Function, finish: Function }} One attempt, and the attempts after it.
 */
const createShareCards = ({ corpus, render, delay = 60000, log = () => {} }) => {
  let drawn = false

  /**
   * Try once. A failure is logged, because a site without cards still works.
   *
   * @returns {Promise<boolean>} True once the cards are drawn.
   */
  const draw = async () => {
    try {
      log(`rendered ${await render(await corpus())} share cards`)
      drawn = true
    } catch (error) {
      log(`share cards not rendered: ${error.message}`)
    }
    return drawn
  }

  /**
   * Draw the cards an earlier attempt could not.
   *
   * @param {number} [attempts] - How many times to try.
   * @returns {Promise<boolean>} True when the cards are drawn.
   */
  const finish = async (attempts = 10) => {
    for (let left = attempts; !drawn && left > 0; left--) {
      if (!(await draw()) && left > 1) await new Promise((resolve) => setTimeout(resolve, delay))
    }
    return drawn
  }

  return { draw, finish }
}

module.exports = { createShareCards }
