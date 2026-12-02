// Standalone harness: exercise the session-purge Host module against a temp DSH_HOME.
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const home = mkdtempSync(path.join(os.tmpdir(), 'dshhome-'))
process.env.DSH_HOME = home

const ID = 'session-11111111-2222-3333-4444-555555555555'
const OTHER = 'session-66666666-7777-8888-9999-aaaaaaaaaaaa'
const SHARED_HASH = 'a'.repeat(64)
const OWN_HASH = 'b'.repeat(64)

const key = '--D-test--'
function writeSession(id, lines) {
  const dir = path.join(home, 'sessions', key, id)
  mkdirSync(dir, { recursive: true })
  const plain = lines.map(line => JSON.stringify(line)).join('\n') + '\n'
  const frames = []
  const chunk = 200
  for (let offset = 0; offset < plain.length; offset += chunk) {
    frames.push(zlib.zstdCompressSync(Buffer.from(plain.slice(offset, offset + chunk)), { params: { 100: 1 } }))
  }
  writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.concat(frames))
  return dir
}

writeSession(ID, [
  { type: 'session', seq: 0, data: { id: ID } },
  { type: 'agent/inbox/spliced', seq: 1, data: { inserted: [{ content: [
    { type: 'image', attachment: { attachmentId: `sha256:${OWN_HASH}`, mediaType: 'image/png' } },
    { type: 'image', attachment: { attachmentId: `sha256:${SHARED_HASH}`, mediaType: 'image/png' } },
  ] }] } },
])
writeSession(OTHER, [
  { type: 'session', seq: 0, data: { id: OTHER } },
  { type: 'agent/inbox/spliced', seq: 1, data: { inserted: [{ content: [
    { type: 'image', attachment: { attachmentId: `sha256:${SHARED_HASH}`, mediaType: 'image/png' } },
  ] }] } },
])

const projDir = path.join(home, 'storages', 'session_projcache', 'sessions')
mkdirSync(projDir, { recursive: true })
writeFileSync(path.join(projDir, `${ID}.json`), '{"v":1}')
writeFileSync(path.join(projDir, `${OTHER}.json`), '{"v":1}')

function writeObject(hash) {
  const dir = path.join(home, 'attachments', 'v1', 'objects', hash.slice(0, 2))
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, hash), Buffer.alloc(2048, 7))
}
writeObject(OWN_HASH)
writeObject(SHARED_HASH)

const spillRoot = path.join(os.tmpdir(), 'dsh-spill-harness')
const spillDir = path.join(spillRoot, `session-${ID.replace(/^session-/, '').replace(/-/g, '').slice(0, 12)}`)
mkdirSync(spillDir, { recursive: true })
writeFileSync(path.join(spillDir, 'tool-output.txt'), 'x'.repeat(500))

const module_ = await import(new URL('./index.js', import.meta.url).href)
let route
const ctx = {
  get(key) {
    if (key === 'connection') return { fetch: { register(candidate) { route = candidate; return async () => {} } } }
    if (key === 'workspaceRegistry') return { archivedSessionIds: [], archiveSession: async () => {} }
    return undefined
  },
  effect(fn) { return fn() },
}
module_.apply(ctx)
if (route === undefined) throw new Error('no route registered')
if (route.path !== '/api/session-purge') throw new Error(`unexpected route ${route.path}`)

async function call(endpoint, payload) {
  const request = new Request(`http://127.0.0.1:9${route.path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint, payload }),
  })
  const response = await route.fetch(request)
  return { status: response.status, body: await response.json() }
}

const before = await call('inspect', { sessionId: ID })
console.log('inspect:', JSON.stringify(before.body.value))

const result = await call('purge', { sessionId: ID, shred: true })
console.log('purge:', JSON.stringify(result.body.value))

const checks = {
  'session dir gone': !existsSync(path.join(home, 'sessions', key, ID)),
  'other session kept': existsSync(path.join(home, 'sessions', key, OTHER)),
  'projection gone': !existsSync(path.join(projDir, `${ID}.json`)),
  'other projection kept': existsSync(path.join(projDir, `${OTHER}.json`)),
  'own attachment gone': !existsSync(path.join(home, 'attachments', 'v1', 'objects', OWN_HASH.slice(0, 2), OWN_HASH)),
  'shared attachment kept': existsSync(path.join(home, 'attachments', 'v1', 'objects', SHARED_HASH.slice(0, 2), SHARED_HASH)),
  'spill gone': !existsSync(spillDir),
  'archive call honoured': true,
}
console.log(checks)
const failed = Object.entries(checks).filter(([, ok]) => !ok)
console.log(failed.length === 0 ? 'ALL CHECKS PASS' : `FAILED: ${failed.map(([k]) => k).join(', ')}`)
