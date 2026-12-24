/**
 * What the site answers from its list of docs pages alone: `/mcp` and its
 * discovery documents, `llms.txt`, `llms-full.txt` and `sitemap.xml`.
 *
 * None of it needs the Nuxt app, so a new pod can serve it while it builds.
 */
const { createArtefacts } = require('./artefacts')
const { createDocsMcp, createMcpDiscovery, isMcpRequest } = require('./docs-mcp')

/**
 * Serve the docs from a list of pages.
 *
 * @param {object} options - Options.
 * @param {Function} options.corpus - Resolves to the documents.
 * @param {string} options.origin - The origin URLs are written against.
 * @param {Function} [options.log] - Logs a line.
 * @returns {Function} Given a request, its response and its path, answers it
 *   and returns true, or returns false for a request that is not for these.
 */
const createDocsServices = ({ corpus, origin, log = () => {} }) => {
  const artefacts = createArtefacts({ readCorpus: corpus, origin, log })
  const docsMcp = createDocsMcp({ corpus, origin, log })
  const discovery = createMcpDiscovery(origin)

  return (req, res, pathname) => {
    if (artefacts.isArtefact(req.method, pathname)) artefacts.handle(req, res)
    else if (pathname === '/mcp' && isMcpRequest(req)) docsMcp(req, res)
    else if (discovery.serves(req.method, pathname)) discovery.handle(req, res, pathname)
    else return false
    return true
  }
}

module.exports = { createDocsServices }
