/**
 * Host half of the privacy vault bundle.
 *
 * The password verifier and the unlock lifetime live on the Host, not in page
 * storage: the Client asks `status`, `unlock`, `lock`, `set`, and `remove` over
 * the Connection RPC channel and never sees a hash it could replay.
 */

import { readFileSync, mkdirSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'

const CHANNEL = '/privacy-vault'
const ITERATIONS = 210000
const KEY_LENGTH = 32
const DIGEST = 'sha256'

export const name = 'privacy-vault'
export const inject = ['connection']
export const ROUTE = '/api/privacy-vault'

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
 * The plugin-owned state file; it holds verifiers only, never a password.
 * @returns absolute path.
 */
function stateFile() {
  return path.join(homeDir(), 'plugin-data', 'privacy-vault.json')
}

/**
 * Read the persisted lock table.
 * @returns the lock rows, or an empty list when the file is absent or unreadable.
 */
function readState() {
  try {
    const raw = JSON.parse(readFileSync(stateFile(), 'utf8'))
    const locks = Array.isArray(raw?.locks) ? raw.locks.filter(lock => typeof lock?.workspaceId === 'string') : []
    return { locks }
  } catch {
    return { locks: [] }
  }
}

/**
 * Persist the lock table.
 * @param state - lock rows to write.
 */
async function writeState(state) {
  const file = stateFile()
  mkdirSync(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify({ version: 1, locks: state.locks }, null, 2)}\n`, 'utf8')
}

/**
 * Derive a verifier for one password.
 * @param password - user secret.
 * @param salt - hex salt.
 * @returns hex verifier.
 */
function derive(password, salt) {
  return pbkdf2Sync(password, Buffer.from(salt, 'hex'), ITERATIONS, KEY_LENGTH, DIGEST).toString('hex')
}

/**
 * Compare two hex verifiers without leaking a prefix.
 * @param left - stored verifier.
 * @param right - candidate verifier.
 * @returns whether the secrets match.
 */
function matches(left, right) {
  try {
    const a = Buffer.from(String(left), 'hex')
    const b = Buffer.from(String(right), 'hex')
    return a.length === b.length && timingSafeEqual(a, b)
  } catch {
    return false
  }
}

/** Unlock lifetimes held in memory for this Host process only. */
const unlocks = new Map()

/**
 * Drop expired unlocks.
 * @returns the live unlock table.
 */
function liveUnlocks() {
  const now = Date.now()
  for (const [workspaceId, expiresAt] of [...unlocks]) {
    if (typeof expiresAt !== 'number' || expiresAt <= now) unlocks.delete(workspaceId)
  }
  return unlocks
}

/**
 * Report the lock table and which workspaces are currently unlocked.
 * @param unlockMinutes - configured lifetime for one unlock.
 * @returns the Client-visible vault state.
 */
function status(unlockMinutes) {
  const state = readState()
  const live = liveUnlocks()
  return {
    unlockMinutes,
    locks: state.locks.map(lock => ({
      workspaceId: lock.workspaceId,
      hint: typeof lock.hint === 'string' ? lock.hint : '',
      createdAt: lock.createdAt ?? null,
      unlockedUntil: live.get(lock.workspaceId) ?? null,
    })),
  }
}

/**
 * Create or replace a lock after checking the current password when one exists.
 * @param input - workspace, new password, and optional hint.
 * @param unlockMinutes - lifetime recorded for the immediate unlock.
 * @returns the refreshed status.
 */
async function setLock(input, unlockMinutes) {
  const workspaceId = requireWorkspaceId(input.workspaceId)
  const password = requirePassword(input.password)
  const state = readState()
  const existing = state.locks.find(lock => lock.workspaceId === workspaceId)
  if (existing !== undefined) {
    if (!matches(existing.hash, derive(String(input.currentPassword ?? ''), existing.salt))) {
      throw Object.assign(new Error('current password does not match'), { code: 'vault/wrong-password' })
    }
  }
  const salt = randomBytes(16).toString('hex')
  const lock = {
    workspaceId,
    salt,
    hash: derive(password, salt),
    iterations: ITERATIONS,
    digest: DIGEST,
    hint: typeof input.hint === 'string' ? input.hint.slice(0, 120) : '',
    createdAt: new Date().toISOString(),
  }
  const locks = state.locks.filter(row => row.workspaceId !== workspaceId).concat(lock)
  await writeState({ locks })
  unlocks.set(workspaceId, Date.now() + unlockMinutes * 60_000)
  return status(unlockMinutes)
}

/**
 * Check one password and extend the unlock window.
 * @param input - workspace and password.
 * @param unlockMinutes - lifetime granted on success.
 * @returns the refreshed status.
 */
function unlock(input, unlockMinutes) {
  const workspaceId = requireWorkspaceId(input.workspaceId)
  const password = requirePassword(input.password)
  const state = readState()
  const lock = state.locks.find(row => row.workspaceId === workspaceId)
  if (lock === undefined) {
    throw Object.assign(new Error('this workspace has no privacy password'), { code: 'vault/not-locked' })
  }
  if (!matches(lock.hash, derive(password, lock.salt))) {
    throw Object.assign(new Error('wrong password'), { code: 'vault/wrong-password' })
  }
  unlocks.set(workspaceId, Date.now() + unlockMinutes * 60_000)
  return status(unlockMinutes)
}

/**
 * Drop the unlock immediately.
 * @param input - workspace.
 * @param unlockMinutes - lifetime reported back.
 * @returns the refreshed status.
 */
function lock(input, unlockMinutes) {
  const workspaceId = requireWorkspaceId(input.workspaceId)
  unlocks.delete(workspaceId)
  return status(unlockMinutes)
}

/**
 * Remove the protection after checking the password.
 * @param input - workspace and password.
 * @param unlockMinutes - lifetime reported back.
 * @returns the refreshed status.
 */
async function removeLock(input, unlockMinutes) {
  const workspaceId = requireWorkspaceId(input.workspaceId)
  const password = requirePassword(input.password)
  const state = readState()
  const lock = state.locks.find(row => row.workspaceId === workspaceId)
  if (lock === undefined) return status(unlockMinutes)
  if (!matches(lock.hash, derive(password, lock.salt))) {
    throw Object.assign(new Error('wrong password'), { code: 'vault/wrong-password' })
  }
  await writeState({ locks: state.locks.filter(row => row.workspaceId !== workspaceId) })
  unlocks.delete(workspaceId)
  return status(unlockMinutes)
}

/**
 * @param value - candidate identity.
 * @returns the identity.
 */
function requireWorkspaceId(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw Object.assign(new Error('workspace identity is required'), { code: 'vault/invalid-workspace' })
  }
  return value
}

/**
 * @param value - candidate secret.
 * @returns the secret.
 */
function requirePassword(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw Object.assign(new Error('password is required'), { code: 'vault/invalid-password' })
  }
  if (value.length > 512) {
    throw Object.assign(new Error('password is too long'), { code: 'vault/invalid-password' })
  }
  return value
}

/**
 * Register the RPC channel the Client half posts to.
 * @param ctx - Host context.
 * @param config - optional `unlockMinutes`.
 */
export function apply(ctx, config = {}) {
  const unlockMinutes = Number.isFinite(Number(config.unlockMinutes)) && Number(config.unlockMinutes) > 0
    ? Math.min(Number(config.unlockMinutes), 24 * 60)
    : 15
  const connection = ctx.get('connection')
  const registry = connection?.fetch
  if (typeof registry?.register !== 'function') {
    console.warn('[privacy-vault] the Connection Fetch registry is unavailable; no vault endpoint registered')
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
        switch (endpoint) {
          case 'status': return Response.json({ ok: true, value: status(unlockMinutes) })
          case 'set': return Response.json({ ok: true, value: await setLock(payload, unlockMinutes) })
          case 'unlock': return Response.json({ ok: true, value: unlock(payload, unlockMinutes) })
          case 'lock': return Response.json({ ok: true, value: lock(payload, unlockMinutes) })
          case 'remove': return Response.json({ ok: true, value: await removeLock(payload, unlockMinutes) })
          default:
            return Response.json({
              ok: false,
              error: { code: 'vault/unknown-endpoint', message: `unknown endpoint ${endpoint}` },
            }, { status: 400 })
        }
      } catch (error) {
        return Response.json({
          ok: false,
          error: {
            code: typeof error?.code === 'string' ? error.code : 'vault/failed',
            message: error instanceof Error ? error.message : String(error),
          },
        })
      }
    },
  }), 'privacy-vault: fetch route')
}