/**
 * Client half of the privacy vault bundle: a workspace menu that sets, removes,
 * or re-applies the password, and a blocking gate over any conversation that
 * belongs to a locked workspace while the vault is closed.
 */

window.__ModuleLoader__.load({
  id: '@local/privacy-vault',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'privacyVault'
    const CHANNEL = 'api/privacy-vault'

    const zh = {
      'menu.set': '设置隐私密码…',
      'menu.lock': '立即锁定',
      'menu.unlock': '解锁…',
      'menu.remove': '解除隐私保护…',
      'set.title': '为“{title}”设置隐私密码',
      'set.desc': '这个工作区里的对话会被挡住，输入密码才能查看内容。密码只保存在本机，用于本机校验。',
      'set.password': '密码',
      'set.confirm': '再输一次',
      'set.hint': '密码提示（可留空）',
      'set.current': '当前密码',
      'set.action': '设置密码',
      'set.mismatch': '两次输入的密码不一致。',
      'set.tooShort': '密码至少 4 个字符。',
      'remove.title': '解除“{title}”的隐私保护',
      'remove.desc': '确认后这个工作区不再需要密码，已解锁的状态立即取消。',
      'remove.action': '解除保护',
      'unlock.title': '解锁“{title}”',
      'unlock.desc': '输入密码后可以查看这个工作区里的对话。',
      'unlock.action': '解锁',
      'gate.title': '这个工作区已锁定',
      'gate.desc': '“{title}”里的对话需要密码才能查看。',
      'gate.hint': '提示：{hint}',
      'gate.unlock': '解锁',
      'badge.locked': '隐私工作区',
      'wrong': '密码不正确。',
      'cancel': '取消',
      'busy': '处理中…',
      'failed': '操作失败：{message}',
      'aria.gate': '隐私工作区已锁定',
    }

    const en = {
      'menu.set': 'Set a privacy password…',
      'menu.lock': 'Lock now',
      'menu.unlock': 'Unlock…',
      'menu.remove': 'Remove privacy protection…',
      'set.title': 'Set a privacy password for “{title}”',
      'set.desc': 'Conversations in this workspace are blocked until the password is entered. The password stays on this machine and only verifies locally.',
      'set.password': 'Password',
      'set.confirm': 'Repeat password',
      'set.hint': 'Password hint (optional)',
      'set.current': 'Current password',
      'set.action': 'Set password',
      'set.mismatch': 'The two passwords do not match.',
      'set.tooShort': 'Use at least 4 characters.',
      'remove.title': 'Remove privacy protection from “{title}”',
      'remove.desc': 'This workspace no longer asks for a password, and any current unlock ends.',
      'remove.action': 'Remove protection',
      'unlock.title': 'Unlock “{title}”',
      'unlock.desc': 'Enter the password to read conversations in this workspace.',
      'unlock.action': 'Unlock',
      'gate.title': 'This workspace is locked',
      'gate.desc': 'Conversations in “{title}” need the password before their content appears.',
      'gate.hint': 'Hint: {hint}',
      'gate.unlock': 'Unlock',
      'badge.locked': 'Privacy workspace',
      'wrong': 'That password is not correct.',
      'cancel': 'Cancel',
      'busy': 'Working…',
      'failed': 'Operation failed: {message}',
      'aria.gate': 'Privacy workspace is locked',
    }

    const css = `
.pv-gate{position:fixed;inset:0;z-index:2147482400;display:flex;align-items:center;justify-content:center;
  background:var(--dsw-alias-bg-base,#f6f7f9);backdrop-filter:blur(18px);padding:24px}
.pv-card{width:min(430px,100%);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-l2,#fff));
  color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,#e5e5e5);
  border-radius:16px;box-shadow:0 20px 56px rgba(0,0,0,.26);padding:24px;font-size:14px;line-height:1.55}
.pv-badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;letter-spacing:.02em;
  color:var(--dsw-alias-label-tertiary,#8a8a8a);margin-bottom:10px}
.pv-title{margin:0 0 6px;font-size:17px;font-weight:600}
.pv-desc{margin:0 0 14px;color:var(--dsw-alias-label-secondary,#555);font-size:13px}
.pv-field{display:block;margin-bottom:10px}
.pv-label{display:block;font-size:12px;color:var(--dsw-alias-label-secondary,#666);margin-bottom:4px}
.pv-input{width:100%;box-sizing:border-box;appearance:none;-webkit-appearance:none;
  border:1px solid var(--dsw-alias-border-l3, currentColor);
  border-radius:8px;padding:8px 10px;font-size:14px;font-family:inherit;
  color:inherit;caret-color:currentColor;
  background-color:rgba(127,127,127,.18);
  background-color:color-mix(in srgb, currentColor 14%, transparent)}
.pv-input:focus{outline:none;border-color:currentColor;
  box-shadow:0 0 0 3px color-mix(in srgb, currentColor 18%, transparent)}
.pv-error{color:var(--dsw-alias-state-error-primary,#d33);font-size:12.5px;margin:0 0 10px}
.pv-hint{color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:12px;margin:0 0 10px}
.pv-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
.pv-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,#e2e2e2);
  background:var(--dsw-alias-button-elevated-fill,transparent);color:var(--dsw-alias-label-primary,#111);
  border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;font-family:inherit}
.pv-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.pv-btn:disabled{opacity:.55;cursor:default}
.pv-btn-primary{background:var(--dsw-alias-button-primary-fill,#2f6fed);border-color:transparent;
  color:var(--dsw-alias-label-on-color,#fff)}
.pv-btn-primary:hover{background:var(--dsw-alias-button-primary-hover,#2a63d4)}
.pv-scrim{position:fixed;inset:0;z-index:2147482500;display:flex;align-items:center;justify-content:center;
  background:var(--dsw-alias-bg-mask-2,rgba(0,0,0,.4));padding:24px}
.pv-lockdot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-warn-primary,#d98324)}
`

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          value = typeof next === 'function' ? next(value) : next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function useStore(store) {
      const [, force] = React.useReducer(count => count + 1, 0)
      React.useEffect(() => store.subscribe(force), [store])
      return store.getSnapshot()
    }

    function channelUrls() {
      const urls = []
      const transport = globalThis.__DSH_TRANSPORT__
      const streamBase = typeof transport?.streamBaseUrl === 'string' ? transport.streamBaseUrl : undefined
      if (streamBase !== undefined) {
        try { urls.push(new URL('/' + CHANNEL, streamBase).href) } catch (error) { void error }
      }
      if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) {
        urls.push(location.origin + '/' + CHANNEL)
      }
      urls.push(CHANNEL)
      return [...new Set(urls)]
    }

    async function callHost(endpoint, payload) {
      const body = JSON.stringify({ endpoint: endpoint, payload: payload })
      let lastError
      for (const url of channelUrls()) {
        let response
        try {
          response = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: body,
            credentials: 'same-origin',
          })
        } catch (error) {
          lastError = error
          continue
        }
        if (response.status === 404 || response.status === 405) {
          lastError = new Error('vault endpoint unavailable')
          continue
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('this page is not authorized for the harness host')
        }
        let data
        try {
          data = await response.json()
        } catch (error) {
          throw new Error('harness host answered ' + String(response.status))
        }
        if (data?.ok === true) return data.value
        const failure = data?.error
        throw Object.assign(new Error(failure?.message ?? 'operation failed'), { code: failure?.code })
      }
      throw lastError ?? new Error('harness host is unreachable')
    }

    function LockGlyph(props) {
      const size = props?.size ?? 18
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('rect', { x: 4, y: 10, width: 16, height: 10, rx: 2.5 }),
      h('path', { d: 'M8 10V7.6a4 4 0 0 1 8 0V10' }),
      h('path', { d: 'M12 14v2.4' }))
    }

    function UnlockGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('rect', { x: 3, y: 7, width: 10, height: 6.5, rx: 1.6 }),
      h('path', { d: 'M5.5 7V5.2a2.5 2.5 0 0 1 4.9-.7' }))
    }

    function RemoveGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('rect', { x: 3, y: 7, width: 10, height: 6.5, rx: 1.6 }),
      h('path', { d: 'M5.5 7V5.2a2.5 2.5 0 0 1 5 0' }),
      h('path', { d: 'M2 2l12 12' }))
    }

    /** Find the conversation shown in the main view from the catalog snapshot. */
    function currentSessionId(list) {
      if (list === null || typeof list !== 'object') return undefined
      const rows = list.byId ?? {}
      for (const id of Object.keys(rows)) {
        const retained = rows[id]?.retainedBy
        if (typeof retained === 'object' && retained !== null && (retained.mainView ?? 0) > 0) return id
      }
      return undefined
    }

    /** Map a conversation to the workspace that owns it. */
    function workspaceOfSession(workspaces, sessionId) {
      if (sessionId === undefined || workspaces === null || typeof workspaces !== 'object') return undefined
      const items = Array.isArray(workspaces.items) ? workspaces.items : []
      for (const item of items) {
        if (Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId)) return item
      }
      return undefined
    }

    function field(key, label, input) {
      return h('label', { className: 'pv-field', key: key },
        h('span', { className: 'pv-label' }, label),
        input)
    }

    function PasswordForm(props) {
      const mode = props.mode
      const target = props.target
      const t = props.t
      const existing = props.currentLock
      const state = React.useState('')
      const password = state[0]
      const setPassword = state[1]
      const repeatState = React.useState('')
      const repeat = repeatState[0]
      const setRepeat = repeatState[1]
      const hintState = React.useState(target?.hint ?? '')
      const hint = hintState[0]
      const setHint = hintState[1]
      const currentState = React.useState('')
      const current = currentState[0]
      const setCurrent = currentState[1]
      const busyState = React.useState(false)
      const busy = busyState[0]
      const setBusy = busyState[1]
      const errorState = React.useState(null)
      const error = errorState[0]
      const setError = errorState[1]
      const inputRef = React.useRef(null)

      React.useEffect(() => { inputRef.current?.focus() }, [])

      const needsCurrent = mode === 'remove' || (mode === 'set' && existing !== undefined)

      const submit = (event) => {
        event?.preventDefault?.()
        if (busy) return
        if (mode === 'set') {
          if (password.length < 4) { setError(t('set.tooShort')); return }
          if (password !== repeat) { setError(t('set.mismatch')); return }
        }
        setBusy(true)
        setError(null)
        props.onSubmit({ password: password, currentPassword: current, hint: hint })
          .then(() => { setBusy(false) })
          .catch((reason) => {
            setBusy(false)
            if (reason?.code === 'vault/wrong-password') setError(t('wrong'))
            else setError(t('failed', { message: String(reason?.message ?? reason) }))
          })
      }

      const titleKey = mode === 'set' ? 'set.title' : mode === 'remove' ? 'remove.title' : 'unlock.title'
      const descKey = mode === 'set' ? 'set.desc' : mode === 'remove' ? 'remove.desc' : 'unlock.desc'
      const actionKey = mode === 'set' ? 'set.action' : mode === 'remove' ? 'remove.action' : 'unlock.action'

      const children = []
      children.push(h('h2', { className: 'pv-title', key: 'title' }, t(titleKey, { title: target?.title ?? '' })))
      children.push(h('p', { className: 'pv-desc', key: 'desc' }, t(descKey)))
      if (needsCurrent) {
        children.push(field('current', t('set.current'), h('input', {
          className: 'pv-input',
          type: 'password',
          value: current,
          autoComplete: 'current-password',
          onChange: event => setCurrent(event.target.value),
        })))
      }
      children.push(field('password', mode === 'set' ? t('set.password') : t('set.current'), h('input', {
        ref: inputRef,
        className: 'pv-input',
        type: 'password',
        value: password,
        autoComplete: mode === 'set' ? 'new-password' : 'current-password',
        onChange: event => setPassword(event.target.value),
      })))
      if (mode === 'set') {
        children.push(field('repeat', t('set.confirm'), h('input', {
          className: 'pv-input',
          type: 'password',
          value: repeat,
          autoComplete: 'new-password',
          onChange: event => setRepeat(event.target.value),
        })))
        children.push(field('hint', t('set.hint'), h('input', {
          className: 'pv-input',
          type: 'text',
          value: hint,
          maxLength: 120,
          onChange: event => setHint(event.target.value),
        })))
      }
      if (error !== null) children.push(h('p', { className: 'pv-error', role: 'alert', key: 'error' }, error))
      children.push(h('div', { className: 'pv-footer', key: 'footer' },
        h('button', { type: 'button', className: 'pv-btn', disabled: busy, onClick: props.onCancel }, t('cancel')),
        h('button', { type: 'submit', className: 'pv-btn pv-btn-primary', disabled: busy },
          busy ? t('busy') : t(actionKey))))

      return h('div', { className: 'pv-scrim' },
        h('style', null, css),
        h('form', {
          className: 'pv-card',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t(titleKey, { title: target?.title ?? '' }),
          onSubmit: submit,
        }, children))
    }

    function Gate(props) {
      const t = props.t
      const state = React.useState('')
      const password = state[0]
      const setPassword = state[1]
      const busyState = React.useState(false)
      const busy = busyState[0]
      const setBusy = busyState[1]
      const errorState = React.useState(null)
      const error = errorState[0]
      const setError = errorState[1]
      const inputRef = React.useRef(null)

      React.useEffect(() => { inputRef.current?.focus() }, [])

      const submit = (event) => {
        event?.preventDefault?.()
        if (busy || password.length === 0) return
        setBusy(true)
        setError(null)
        props.onUnlock(password)
          .then(() => { setBusy(false); setPassword('') })
          .catch((reason) => {
            setBusy(false)
            if (reason?.code === 'vault/wrong-password') setError(t('wrong'))
            else setError(t('failed', { message: String(reason?.message ?? reason) }))
          })
      }

      const children = []
      children.push(h('div', { className: 'pv-badge', key: 'badge' },
        h('span', { className: 'pv-lockdot' }),
        h(LockGlyph, { size: 14 }),
        t('badge.locked')))
      children.push(h('h2', { className: 'pv-title', key: 'title' }, t('gate.title')))
      children.push(h('p', { className: 'pv-desc', key: 'desc' },
        t('gate.desc', { title: props.workspace?.title ?? props.lock?.workspaceId ?? '' })))
      if (props.lock?.hint) {
        children.push(h('p', { className: 'pv-hint', key: 'hint' }, t('gate.hint', { hint: props.lock.hint })))
      }
      children.push(field('password', t('set.password'), h('input', {
        ref: inputRef,
        className: 'pv-input',
        type: 'password',
        value: password,
        autoComplete: 'current-password',
        onChange: event => setPassword(event.target.value),
      })))
      if (error !== null) children.push(h('p', { className: 'pv-error', role: 'alert', key: 'error' }, error))
      children.push(h('div', { className: 'pv-footer', key: 'footer' },
        h('button', { type: 'submit', className: 'pv-btn pv-btn-primary', disabled: busy || password.length === 0 },
          busy ? t('busy') : t('gate.unlock'))))

      return h('div', {
        className: 'pv-gate',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('aria.gate'),
      },
      h('style', null, css),
      h('form', { className: 'pv-card', onSubmit: submit }, children))
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'sessions', 'workspaces'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: zh, en: en }), 'privacy-vault: dictionaries')
        const t = ctx.locale.bind(NS)
        const sessions = ctx.get('sessions')
        const workspaces = ctx.get('workspaces')
        const vault = createStore({ locks: [], unlockMinutes: 15, loaded: false, offline: false })
        const dialog = createStore(null)

        const refresh = () => callHost('status', {}).then((value) => {
          vault.set(Object.assign({}, value, { loaded: true, offline: false }))
        }).catch(() => {
          vault.set(current => Object.assign({}, current, { loaded: true, offline: true }))
        })

        ctx.effect(() => {
          let disposed = false
          const tick = () => { if (!disposed) refresh() }
          tick()
          const timer = setInterval(tick, 30000)
          return () => { disposed = true; clearInterval(timer) }
        }, 'privacy-vault: state poll')

        const lockFor = workspaceId => vault.getSnapshot().locks.find(lock => lock.workspaceId === workspaceId)
        const isOpen = (workspaceId) => {
          const lock = lockFor(workspaceId)
          return lock !== undefined && typeof lock.unlockedUntil === 'number' && lock.unlockedUntil > Date.now()
        }

        const run = (endpoint, payload) => callHost(endpoint, payload).then((value) => {
          vault.set(Object.assign({}, value, { loaded: true, offline: false }))
          return value
        })

        const openDialog = (mode, target) => {
          dialog.set({ mode: mode, workspaceId: target.workspaceId, title: target.displayTitle ?? target.title ?? '' })
        }

        const menuItems = (target) => {
          const workspaceId = target?.workspaceId
          if (typeof workspaceId !== 'string') return []
          const lock = lockFor(workspaceId)
          if (lock === undefined) {
            return [{
              id: 'set',
              label: t('menu.set'),
              icon: { key: 'vault.lock' },
              run: () => { openDialog('set', target) },
            }]
          }
          const items = []
          if (isOpen(workspaceId)) {
            items.push({
              id: 'lock',
              label: t('menu.lock'),
              icon: { key: 'vault.lock' },
              run: () => { run('lock', { workspaceId: workspaceId }).catch(() => {}) },
            })
          } else {
            items.push({
              id: 'unlock',
              label: t('menu.unlock'),
              icon: { key: 'vault.unlock' },
              run: () => { openDialog('unlock', target) },
            })
          }
          items.push({
            id: 'remove',
            label: t('menu.remove'),
            icon: { key: 'vault.remove' },
            danger: true,
            separatorBefore: true,
            run: () => { openDialog('remove', target) },
          })
          return items
        }

        ctx.effect(() => ctx.slots.register({ name: 'contextMenu.icon', key: 'vault.lock' },
          () => h(LockGlyph, { size: 14 })), 'privacy-vault: lock icon')
        ctx.effect(() => ctx.slots.register({ name: 'contextMenu.icon', key: 'vault.unlock' },
          UnlockGlyph), 'privacy-vault: unlock icon')
        ctx.effect(() => ctx.slots.register({ name: 'contextMenu.icon', key: 'vault.remove' },
          RemoveGlyph), 'privacy-vault: remove icon')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'workspace.privacy-vault',
          target: 'workspace',
          order: 700,
          observe: () => [vault],
          resolve: menuItems,
        }), 'privacy-vault: workspace menu')

        function Overlay() {
          const state = useStore(vault)
          const pending = useStore(dialog)
          const sessionList = useStore(sessions.list)
          const workspaceList = useStore(workspaces.list)

          React.useEffect(() => {
            if (pending === null && state.offline) refresh()
          }, [pending, state.offline])

          if (pending !== null) {
            return h(PasswordForm, {
              key: pending.mode + ':' + pending.workspaceId,
              mode: pending.mode,
              target: pending,
              currentLock: pending.mode === 'set' ? lockFor(pending.workspaceId) : undefined,
              t: t,
              onCancel: () => { dialog.set(null) },
              onSubmit: (values) => {
                const payload = Object.assign({ workspaceId: pending.workspaceId }, values)
                const endpoint = pending.mode === 'set' ? 'set' : pending.mode === 'remove' ? 'remove' : 'unlock'
                return run(endpoint, payload).then(() => { dialog.set(null) })
              },
            })
          }

          const sessionId = currentSessionId(sessionList)
          const workspace = workspaceOfSession(workspaceList, sessionId)
          if (workspace === undefined || typeof workspace.workspaceId !== 'string') return null
          // Before the first status answer arrives, show nothing at all rather
          // than a conversation whose workspace may still turn out to be locked.
          if (state.loaded !== true) {
            return h('div', { className: 'pv-gate', 'aria-hidden': 'true' },
              h('style', null, css))
          }
          const lock = lockFor(workspace.workspaceId)
          if (lock === undefined || isOpen(workspace.workspaceId)) return null

          return h(Gate, {
            key: workspace.workspaceId,
            lock: lock,
            workspace: workspace,
            t: t,
            onUnlock: password => run('unlock', { workspaceId: workspace.workspaceId, password: password }),
          })
        }

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'privacy-vault.overlay', locale: NS,
        }, Overlay)), 'privacy-vault: gate and dialogs')
      },
    }
  },
})
