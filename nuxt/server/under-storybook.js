/**
 * Whether this process is Storybook's.
 *
 * `nuxt storybook` hands over to the `nuxt-storybook` binary, which loads the
 * site's Nuxt configuration and mounts its server middleware, and that of its
 * modules, on Storybook's own server. What is meant for the site's host alone
 * asks here first.
 *
 * @param {string[]} [argv] - The process's arguments.
 * @returns {boolean} True when the script that was run is `nuxt-storybook`.
 */
const underStorybook = (argv = process.argv) => /(^|[\\/])nuxt-storybook(\.js)?$/.test(String(argv[1] || ''))

module.exports = { underStorybook }
