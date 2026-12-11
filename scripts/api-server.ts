import { createServer, type IncomingMessage } from 'node:http'
import { getFirestore } from 'firebase-admin/firestore'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'
import { createFirestoreApiStore } from '../src/api/firestoreStore'
import { SlidingWindowRateLimiter, handleV1Request } from '../src/api/v1Handler'

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

const argv = process.argv.slice(2)
const serviceAccountPath = readArg(argv, '--service-account')?.trim()
const projectId = resolveProjectId(argv)
initFirebaseAdmin(projectId, serviceAccountPath)

const store = createFirestoreApiStore(getFirestore())
const rateLimiter = new SlidingWindowRateLimiter()
const port = Number(process.env.PORT || 8787)

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`)
  const query: Record<string, string | undefined> = {}
  url.searchParams.forEach((value, key) => {
    query[key] = value
  })
  const headers: Record<string, string | undefined> = {}
  for (const [key, val] of Object.entries(req.headers)) {
    headers[key] = Array.isArray(val) ? val[0] : val
  }

  let body: unknown
  try {
    body = await readJsonBody(req)
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'INVALID_JSON' }))
    return
  }

  const response = await handleV1Request(
    {
      method: req.method ?? 'GET',
      path: url.pathname,
      headers,
      query,
      body,
    },
    store,
    rateLimiter,
  )

  res.writeHead(response.status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization',
  })
  res.end(JSON.stringify(response.body))
})

server.listen(port, () => {
  console.log(`Mizan External API v1 listening on http://127.0.0.1:${port}/v1 (project=${projectId})`)
})
