// Standalone harness: exercise the privacy-vault Host module against a temp DSH_HOME.
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const home = mkdtempSync(path.join(os.tmpdir(), 'dshvault-'))
process.env.DSH_HOME = home

const module_ = await import(new URL('./index.js', import.meta.url).href)
let route
const ctx = {
  get(key) {
    if (key === 'connection') return { fetch: { register(candidate) { route = candidate; return async () => {} } } }
    return undefined
  },
  effect(fn) { return fn() },
}
module_.apply(ctx, { unlockMinutes: 15 })
if (route === undefined) throw new Error('no route registered')

async function call(endpoint, payload) {
  const request = new Request(`http://127.0.0.1:9${route.path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint, payload }),
  })
  const response = await route.fetch(request)
  return { status: response.status, body: await response.json() }
}

const WS = 'workspace-test'
const results = {}

const status0 = await call('status', {})
results['empty status'] = status0.body.ok === true && status0.body.value.locks.length === 0

const set = await call('set', { workspaceId: WS, password: 'hunter2', hint: 'the usual' })
results['set ok'] = set.body.ok === true && set.body.value.locks.length === 1 && set.body.value.locks[0].hint === 'the usual'
results['unlocked after set'] = typeof set.body.value.locks[0].unlockedUntil === 'number'

const wrong = await call('unlock', { workspaceId: WS, password: 'nope' })
results['wrong password refused'] = wrong.body.ok === false && wrong.body.error.code === 'vault/wrong-password'

const locked = await call('lock', { workspaceId: WS })
results['lock clears window'] = locked.body.ok === true && locked.body.value.locks[0].unlockedUntil === null

const good = await call('unlock', { workspaceId: WS, password: 'hunter2' })
results['unlock ok'] = good.body.ok === true && typeof good.body.value.locks[0].unlockedUntil === 'number'

const resetWrong = await call('set', { workspaceId: WS, password: 'next', currentPassword: 'bad' })
results['replace needs current'] = resetWrong.body.ok === false && resetWrong.body.error.code === 'vault/wrong-password'

const resetRight = await call('set', { workspaceId: WS, password: 'next', currentPassword: 'hunter2' })
results['replace with current'] = resetRight.body.ok === true

const removedWrong = await call('remove', { workspaceId: WS, password: 'hunter2' })
results['remove needs current'] = removedWrong.body.ok === false

const removed = await call('remove', { workspaceId: WS, password: 'next' })
results['remove ok'] = removed.body.ok === true && removed.body.value.locks.length === 0

const statePath = path.join(home, 'plugin-data', 'privacy-vault.json')
results['state file written'] = existsSync(statePath)
const stored = JSON.parse(readFileSync(statePath, 'utf8'))
results['no plaintext password'] = !JSON.stringify(stored).includes('next')
results['verifier shape'] = stored.locks.length === 0 || typeof stored.locks[0].hash === 'string'

const unknown = await call('nope', {})
results['unknown endpoint 400'] = unknown.status === 400 && unknown.body.error.code === 'vault/unknown-endpoint'

console.log(results)
const failed = Object.entries(results).filter(([, ok]) => !ok)
console.log(failed.length === 0 ? 'ALL CHECKS PASS' : `FAILED: ${failed.map(([k]) => k).join(', ')}`)
