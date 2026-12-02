/**
 * Host half of the session purge bundle.
 *
 * It owns the only operation a browser cannot perform: irreversible removal of a
 * conversation and its derived files below DSH_HOME. The Client half renders the
 * Session menu entry and the confirmation dialog and calls these endpoints over
 * the Connection RPC channel registered in `apply`.
 */

import { readFileSync, existsSync, readdirSync, lstatSync } from 'node:fs'
import { readdir, stat, unlink, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { randomBytes } from 'node:crypto'
import zlib from 'node:zlib'

const CHANNEL = '/session-purge'
const ZSTD_MAGIC = 0xfd2fb528
const HASH_PATTERN = /sha256:([0-9a-f]{64})/g
const SHRED_LIMIT_BYTES = 96 * 1024 * 1024

export const name = 'session-purge'
export const inject = ['connection']
export const ROUTE = '/api/session-purge'

/**
 * Resolve the harness home the running composition writes to.
 * @returns absolute directory.
 */
function homeDir() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return path.resolve(fromEnv)
  return path.join(os.homedir(), '.dsh')
}

/**
 * Read the structurally complete Zstandard frames of a session log.
 * The persistence backend concatenates independently decodable frames, so a
 * whole-file decompression rejects; frame ranges are recovered structurally.
 * @param buffer - complete file bytes.
 * @returns frame ranges plus an optional torn final frame start.
 */
function scanFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) return { frames, tornStart: start }
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) return { frames, tornStart: start }
    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
    offset += (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (offset > buffer.length) return { frames, tornStart: start }
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const header = buffer.readUIntLE(offset, 3)
      offset += 3
      const last = (header & 1) !== 0
      const type = (header >>> 1) & 0x03
      const size = header >>> 3
      const payload = type === 0x01 ? 1 : size
      if (buffer.length - offset < payload) return { frames, tornStart: start }
      offset += payload
      if (last) break
    }
    if (checksum) {
      if (buffer.length - offset < 4) return { frames, tornStart: start }
      offset += 4
    }
    frames.push({ start, end: offset })
  }
  return { frames }
}

/**
 * Decode one session artifact into its JSONL text.
 * @param file - absolute artifact path.
 * @returns plaintext, or an empty string when nothing could be decoded.
 */
function decodeLog(file) {
  let buffer
  try { buffer = readFileSync(file) } catch { return '' }
  if (buffer.length === 0) return ''
  if (buffer.readUInt32LE(0) === ZSTD_MAGIC) {
    const { frames } = scanFrames(buffer)
    const parts = []
    for (const frame of frames) {
      try { parts.push(zlib.zstdDecompressSync(buffer.subarray(frame.start, frame.end)).toString('utf8')) } catch {}
    }
    return parts.join('')
  }
  return buffer.toString('utf8').replace(/^\uFEFF/, '')
}

/**
 * One session's on-disk artifact and its containing directory.
 * @param sessionId - catalogued session identity.
 * @returns the artifact path when it exists anywhere below `sessions/`.
 */
function locateSession(sessionId) {
  const root = path.join(homeDir(), 'sessions')
  let keys = []
  try { keys = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()) } catch { return undefined }
  for (const key of keys) {
    const dir = path.join(root, key.name, sessionId)
    if (!existsSync(dir)) continue
    const candidates = ['session.v4.jsonl.zstd', 'session.v4.jsonl']
    for (const candidate of candidates) {
      const file = path.join(dir, candidate)
      if (existsSync(file)) return { dir, file }
    }
    return { dir, file: undefined }
  }
  return undefined
}

/**
 * Recursively list regular files below a directory.
 * @param dir - directory to walk.
 * @returns absolute file paths in directory order.
 */
async function listFiles(dir) {
  const found = []
  const walk = async (current) => {
    let entries = []
    try { entries = await readdir(current, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const child = path.join(current, entry.name)
      if (entry.isDirectory()) await walk(child)
      else if (entry.isFile()) found.push(child)
    }
  }
  await walk(dir)
  return found
}

/**
 * Collect the attachment object identities one session references.
 * @param text - decoded session JSONL.
 * @returns the referenced sha256 identities.
 */
function referencedAttachments(text) {
  const found = new Set()
  for (const match of text.matchAll(HASH_PATTERN)) found.add(match[1])
  return found
}

/**
 * Attachment identities still referenced by every other session log.
 * @param sessionId - the session being purged, excluded from the scan.
 * @returns identities another conversation still names.
 */
function attachmentsUsedElsewhere(sessionId) {
  const root = path.join(homeDir(), 'sessions')
  const used = new Set()
  let keys = []
  try { keys = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()) } catch { return used }
  for (const key of keys) {
    let sessions = []
    try { sessions = readdirSync(path.join(root, key.name), { withFileTypes: true }).filter(entry => entry.isDirectory()) } catch { continue }
    for (const session of sessions) {
      if (session.name === sessionId) continue
      const located = locateSession(session.name)
      if (located?.file === undefined) continue
      const text = decodeLog(located.file)
      if (text === '') continue
      for (const hash of text.matchAll(HASH_PATTERN)) used.add(hash[1])
    }
  }
  return used
}

/**
 * Attachment cache directories keyed by identity.
 * @param hash - lowercase sha256 identity.
 * @returns object and request-cache paths that may hold that identity.
 */
function attachmentPaths(hash) {
  const home = homeDir()
  const prefix = hash.slice(0, 2)
  return [
    path.join(home, 'attachments', 'v1', 'objects', prefix, hash),
    path.join(home, 'cache', 'attachments', 'request-images', prefix, hash),
  ]
}

/**
 * Spill directories a session's tool output was written to.
 * @param sessionId - catalogued session identity.
 * @returns absolute candidate directories below the OS temp root.
 */
function spillDirs(sessionId) {
  const compact = sessionId.replace(/^session-/, '').replace(/-/g, '').slice(0, 12)
  const temp = os.tmpdir()
  const found = []
  let entries = []
  try { entries = readdirSync(temp, { withFileTypes: true }).filter(entry => entry.isDirectory() && entry.name.startsWith('dsh-spill-')) } catch { return found }
  for (const entry of entries) {
    const dir = path.join(temp, entry.name)
    let children = []
    try { children = readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const child of children) {
      if (child.isDirectory() && child.name.startsWith(`session-${compact}`)) found.push(path.join(dir, child.name))
    }
  }
  return found
}

/**
 * Overwrite a file once before unlinking it.
 * Shredding is best effort: a filesystem that refuses the rewrite still loses the
 * directory entry, which is all a delete guarantees.
 * @param file - absolute path.
 * @returns bytes freed.
 */
async function shredAndRemove(file) {
  let size = 0
  try { size = (await stat(file)).size } catch { return 0 }
  if (size > 0 && size <= SHRED_LIMIT_BYTES) {
    try { await writeFile(file, randomBytes(Math.min(size, 1 << 20))) } catch {}
    if (size > (1 << 20)) {
      try {
        const handle = await import('node:fs/promises').then(m => m.open(file, 'r+'))
        await handle.truncate(0)
        await handle.close()
      } catch {}
    }
  }
  try { await unlink(file) } catch {}
  return size
}

/**
 * Read the archived membership the Host registry currently holds.
 * @param ctx - Host context.
 * @param sessionId - session to test.
 * @returns whether the registry already considers it archived.
 */
function isArchived(ctx, sessionId) {
  const registry = ctx.get('workspaceRegistry')
  try {
    const ids = registry?.archivedSessionIds
    return Array.isArray(ids) ? ids.includes(sessionId) : false
  } catch { return false }
}

/**
 * Resolve the Session's running state from the local client-visible catalog.
 * @param ctx - Host context.
 * @param sessionId - session to inspect.
 * @returns whether the composed Host still has the Session loaded and busy.
 */
function isLoaded(ctx, sessionId) {
  const sessions = ctx.get('sessions')
  if (sessions === undefined) return false
  try { return sessions.get(sessionId) !== undefined } catch { return false }
}

/**
 * Report what a purge would remove, without changing anything.
 * @param ctx - Host context.
 * @param sessionId - target session.
 * @returns counts and paths for the confirmation dialog.
 */
async function inspect(ctx, sessionId) {
  const located = locateSession(sessionId)
  const files = []
  let bytes = 0
  if (located !== undefined) {
    for (const file of await listFiles(located.dir)) {
      try { bytes += (await stat(file)).size } catch {}
      files.push(file)
    }
  }
  const projection = path.join(homeDir(), 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
  if (existsSync(projection)) {
    try { bytes += (await stat(projection)).size } catch {}
    files.push(projection)
  }
  const text = located?.file === undefined ? '' : decodeLog(located.file)
  const attachments = text === '' ? [] : [...referencedAttachments(text)]
  const spill = spillDirs(sessionId)
  return {
    sessionId,
    found: located !== undefined,
    archived: isArchived(ctx, sessionId),
    loaded: isLoaded(ctx, sessionId),
    bytes,
    fileCount: files.length,
    attachmentCount: attachments.length,
    spillCount: spill.length,
    paths: files.map(file => path.relative(homeDir(), file)),
  }
}

/**
 * Purge one Session: archive it so the sidebar drops the row, then shred every
 * artifact only that Session owned. Attachments stay when another conversation
 * still names the same content-addressed identity.
 * @param ctx - Host context.
 * @param sessionId - target session.
 * @param options - shredging preference.
 * @returns the removal report.
 */
async function purge(ctx, sessionId, options) {
  const context = ctx
  if (typeof sessionId !== 'string' || !/^session-[0-9a-fA-F-]{8,}$/.test(sessionId)) {
    throw Object.assign(new Error('invalid session identity'), { code: 'purge/invalid-session' })
  }
  const located = locateSession(sessionId)
  if (located === undefined) {
    throw Object.assign(new Error('this conversation has no session log on disk'), { code: 'purge/missing' })
  }
  const registry = context.get('workspaceRegistry')
  if (registry !== undefined && !isArchived(context, sessionId)) {
    try {
      await registry.archiveSession(sessionId)
    } catch (error) {
      const code = error?.rpcError?.code ?? error?.code ?? 'purge/archive-failed'
      throw Object.assign(new Error(error?.rpcError?.message ?? error?.message ?? 'archive refused'), {
        code: code === 'workspace/session-active' ? 'purge/session-running' : code,
        details: error?.rpcError?.details ?? {},
      })
    }
  }

  const text = located.file === undefined ? '' : decodeLog(located.file)
  const referenced = referencedAttachments(text)
  const shared = referenced.size === 0 ? new Set() : attachmentsUsedElsewhere(sessionId)

  let bytes = 0
  let files = 0
  const notes = []

  if (options?.shred !== false) {
    for (const file of await listFiles(located.dir)) {
      const freed = await shredAndRemove(file)
      bytes += freed
      files += 1
    }
    try { await rm(located.dir, { recursive: true, force: true }) } catch {}
  } else {
    for (const file of await listFiles(located.dir)) {
      try { bytes += (await stat(file)).size } catch {}
      files += 1
    }
    try { await rm(located.dir, { recursive: true, force: true }) } catch {}
  }

  const projection = path.join(homeDir(), 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
  if (existsSync(projection)) {
    try {
      const freed = await shredAndRemove(projection)
      bytes += freed
      files += 1
    } catch {}
  }

  let attachmentsDeleted = 0
  let attachmentsKept = 0
  for (const hash of referenced) {
    if (shared.has(hash)) { attachmentsKept += 1; continue }
    let removed = false
    for (const candidate of attachmentPaths(hash)) {
      if (!existsSync(candidate)) continue
      const freed = await shredAndRemove(candidate)
      bytes += freed
      removed = true
    }
    if (removed) attachmentsDeleted += 1
  }

  let spilled = 0
  for (const dir of spillDirs(sessionId)) {
    for (const file of await listFiles(dir)) {
      const freed = await shredAndRemove(file)
      bytes += freed
      files += 1
    }
    try { await rm(dir, { recursive: true, force: true }) } catch {}
    spilled += 1
  }
  if (spilled > 0) notes.push(`removed ${spilled} spill director${spilled === 1 ? 'y' : 'ies'}`)

  return {
    sessionId,
    bytes,
    files,
    attachmentsDeleted,
    attachmentsKept,
    archived: true,
    notes,
  }
}

/**
 * Dispatch one endpoint call.
 * @param ctx - Host context.
 * @param endpoint - channel-relative endpoint.
 * @param payload - Client payload.
 * @returns endpoint result.
 */
async function dispatch(ctx, endpoint, payload) {
  const input = payload !== null && typeof payload === 'object' ? payload : {}
  switch (endpoint) {
    case 'inspect':
      return inspect(ctx, String(input.sessionId ?? ''))
    case 'purge':
      return purge(ctx, String(input.sessionId ?? ''), { shred: input.shred !== false })
    case 'ping':
      return { ok: true, home: homeDir() }
    default:
      throw Object.assign(new Error(`unknown endpoint ${endpoint}`), { code: 'purge/unknown-endpoint' })
  }
}

/**
 * Register the exact Fetch route the Client half posts to. Exact routes are
 * reachable by the owner Peer only, which is what a local desktop page is.
 * @param ctx - Host context.
 */
export function apply(ctx) {
  const connection = ctx.get('connection')
  const registry = connection?.fetch
  if (typeof registry?.register !== 'function') {
    console.warn('[session-purge] the Connection Fetch registry is unavailable; no purge endpoint registered')
    return
  }
  ctx.effect(() => registry.register({
    path: ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let input = {}
      try {
        const body = await request.json()
        input = body !== null && typeof body === 'object' ? body : {}
      } catch {
        input = {}
      }
      const endpoint = typeof input.endpoint === 'string' ? input.endpoint : ''
      const payload = input.payload !== null && typeof input.payload === 'object' ? input.payload : {}
      try {
        return Response.json({ ok: true, value: await dispatch(ctx, endpoint, payload) })
      } catch (error) {
        return Response.json({
          ok: false,
          error: {
            code: typeof error?.code === 'string' ? error.code : 'purge/failed',
            message: error instanceof Error ? error.message : String(error),
          },
        })
      }
    },
  }), 'session-purge: fetch route')
}