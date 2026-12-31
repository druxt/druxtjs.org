import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const nuxtDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nuxt')

// A server with the copy of the middleware the proxy module loads. A client
// asks it for an upgrade on a path nothing proxies, then resets the connection.
const SCRIPT = `
const http = require('http')
const net = require('net')
const { createRequire } = require('module')
const fromModule = createRequire(require.resolve('@nuxtjs/proxy'))
const { createProxyMiddleware } = fromModule('http-proxy-middleware')

const proxy = createProxyMiddleware('/jsonapi', { target: 'http://127.0.0.1:1', ws: true, logLevel: 'silent' })
const server = http.createServer((req, res) => proxy(req, res, () => res.end('ok')))
server.listen(0, '127.0.0.1', async () => {
  const { port } = server.address()
  const get = async () => (await fetch('http://127.0.0.1:' + port + '/')).text()
  // The middleware listens for upgrades from its first request.
  await get()
  server.on('upgrade', () => {
    client.resetAndDestroy()
    setTimeout(async () => {
      process.stdout.write(await get())
      process.exit(0)
    }, 200)
  })
  const client = net.connect(port, '127.0.0.1', () => {
    client.write('GET /elsewhere HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: Upgrade\\r\\nUpgrade: websocket\\r\\n\\r\\n')
  })
})
`

test('the proxy keeps the server up when a client resets an upgrade request', () => {
  // A child process, because the fault ends the process.
  const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', SCRIPT], {
    cwd: nuxtDir,
    encoding: 'utf8',
    timeout: 20000,
  })
  assert.equal(status, 0, stderr)
  assert.equal(stdout, 'ok')
})
