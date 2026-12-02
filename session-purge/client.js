/**
 * Client half of the session purge bundle: one Session context-menu entry, its
 * confirmation dialog, and a small same-origin RPC caller for the Host channel.
 */

window.__ModuleLoader__.load({
  id: '@local/session-purge',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sessionPurge'
    const CHANNEL = 'api/session-purge'

    const zh = {
      'menu.purge': '删除对话并清除全部内容',
      'dialog.title': '彻底删除这段对话？',
      'dialog.desc': '“{title}”的会话日志、缓存与临时输出将从本机删除，无法撤销。',
      'dialog.inspecting': '正在统计要清除的内容…',
      'dialog.empty': '磁盘上已经找不到这段对话的文件，删除只会移除列表中的条目。',
      'dialog.stats': '将清除 {files} 个文件 · {size}',
      'dialog.attachments': '{count} 个图片/附件对象一并清除（被其他对话引用时保留）',
      'dialog.spill': '{count} 处工具输出的临时目录一并清除',
      'dialog.keeps': '删除后这段对话会从侧边栏移除。',
      'dialog.running': '这段对话仍在运行，请先停止再删除。',
      'dialog.openWarning': '这段对话正在主窗口打开，请先切换到别的对话再删除。',
      'dialog.confirm': '彻底删除',
      'dialog.cancel': '取消',
      'dialog.purging': '正在删除…',
      'dialog.done': '已清除 {files} 个文件 · 释放 {size}',
      'dialog.doneAttachments': '，另清除 {count} 个附件对象',
      'dialog.doneKept': '，{count} 个附件对象仍被其他对话引用，已保留',
      'dialog.close': '完成',
      'dialog.failed': '删除失败：{message}',
      'dialog.optionShred': '用随机字节覆盖后再删除（更彻底，稍慢）',
      'size.bytes': '{n} B',
      'size.kb': '{n} KB',
      'size.mb': '{n} MB',
      'size.gb': '{n} GB',
      'aria.dialog': '彻底删除对话',
    }

    const en = {
      'menu.purge': 'Delete conversation and wipe its data',
      'dialog.title': 'Delete this conversation for good?',
      'dialog.desc': 'The session log, caches, and temporary output of “{title}” are removed from this machine. This cannot be undone.',
      'dialog.inspecting': 'Measuring what will be removed…',
      'dialog.empty': 'No files remain on disk for this conversation; deleting only drops the list entry.',
      'dialog.stats': '{files} files · {size} will be removed',
      'dialog.attachments': '{count} image or attachment objects are removed too (kept when another conversation references them)',
      'dialog.spill': '{count} temporary tool-output directories are removed too',
      'dialog.keeps': 'The conversation is removed from the sidebar.',
      'dialog.running': 'This conversation is still running. Stop it before deleting.',
      'dialog.openWarning': 'This conversation is open in the main view. Switch to another conversation first.',
      'dialog.confirm': 'Delete permanently',
      'dialog.cancel': 'Cancel',
      'dialog.purging': 'Deleting…',
      'dialog.done': 'Removed {files} files · freed {size}',
      'dialog.doneAttachments': ', including {count} attachment objects',
      'dialog.doneKept': ', {count} attachment objects were kept for other conversations',
      'dialog.close': 'Done',
      'dialog.failed': 'Delete failed: {message}',
      'dialog.optionShred': 'Overwrite with random bytes before unlinking (slower, more thorough)',
      'size.bytes': '{n} B',
      'size.kb': '{n} KB',
      'size.mb': '{n} MB',
      'size.gb': '{n} GB',
      'aria.dialog': 'Delete conversation permanently',
    }

    const css = `
.sq-scrim{position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;justify-content:center;
  background:var(--dsw-alias-bg-mask-2,rgba(0,0,0,.45));padding:24px}
.sq-card{width:min(520px,100%);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-l2,#fff));
  color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,#e5e5e5);
  border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.28);padding:20px 22px;font-size:14px;line-height:1.55}
.sq-title{margin:0 0 6px;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary,#111)}
.sq-desc{margin:0 0 12px;color:var(--dsw-alias-label-secondary,#555)}
.sq-list{margin:0 0 12px;padding-left:18px;color:var(--dsw-alias-label-secondary,#555);font-size:13px}
.sq-list li{margin:2px 0}
.sq-row{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--dsw-alias-label-secondary,#555);margin-bottom:12px}
.sq-error{color:var(--dsw-alias-state-error-primary,#d33);font-size:13px;margin-bottom:12px}
.sq-ok{color:var(--dsw-alias-state-success-primary,#17864a);font-size:13px;margin-bottom:12px}
.sq-footer{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.sq-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,#e5e5e5);
  background:var(--dsw-alias-button-elevated-fill,transparent);color:var(--dsw-alias-label-primary,#111);
  border-radius:8px;padding:6px 14px;font-size:13px;cursor:pointer;font-family:inherit}
.sq-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sq-btn:disabled{opacity:.55;cursor:default}
.sq-btn-danger{border-color:var(--dsw-alias-state-error-primary,#d33);color:var(--dsw-alias-state-error-primary,#d33)}
.sq-btn-danger:hover{background:var(--dsw-alias-interactive-bg-hover-danger,rgba(211,51,51,.1))}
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

    /** Same-origin route list, covering the HTTP page and the static desktop page. */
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
          lastError = new Error(`harness host has no purge endpoint (${response.status})`)
          continue
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error('this page is not authorized for the harness host')
        }
        let data
        try {
          data = await response.json()
        } catch (error) {
          throw new Error(`harness host answered ${response.status}`)
        }
        if (data?.ok === true) return data.value
        const failure = data?.error
        throw Object.assign(new Error(failure?.message ?? 'operation failed'), { code: failure?.code })
      }
      throw lastError ?? new Error('harness host is unreachable')
    }

    function formatSize(bytes, t) {
      const value = Number(bytes) || 0
      if (value < 1024) return t('size.bytes', { n: value })
      if (value < 1024 * 1024) return t('size.kb', { n: (value / 1024).toFixed(1) })
      if (value < 1024 * 1024 * 1024) return t('size.mb', { n: (value / (1024 * 1024)).toFixed(1) })
      return t('size.gb', { n: (value / (1024 * 1024 * 1024)).toFixed(2) })
    }

    const TrashIcon = () => h('svg', {
      viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
    },
    h('path', { d: 'M2.5 4.5h11' }),
    h('path', { d: 'M5.5 4.5V3.2c0-.4.3-.7.7-.7h3.6c.4 0 .7.3.7.7v1.3' }),
    h('path', { d: 'M4 4.5l.6 8.1c0 .5.4.9.9.9h5c.5 0 .9-.4.9-.9L12 4.5' }),
    h('path', { d: 'M6.6 7v4M9.4 7v4' }))

    function PurgeForm({ pending, settle, inspect, purge, translate }) {
      const [phase, setPhase] = React.useState('inspecting')
      const [preview, setPreview] = React.useState(null)
      const [report, setReport] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [shred, setShred] = React.useState(true)

      React.useEffect(() => {
        let cancelled = false
        inspect(pending.sessionId).then((value) => {
          if (cancelled) return
          setPreview(value)
          setPhase('ready')
        }).catch((reason) => {
          if (cancelled) return
          setError(reason instanceof Error ? reason.message : String(reason))
          setPhase('failed')
        })
        return () => { cancelled = true }
      }, [])

      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape' && phase !== 'purging') {
            event.stopPropagation()
            settle(report ?? undefined)
          }
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [phase, report])

      const close = () => settle(report ?? undefined)

      const confirm = () => {
        setPhase('purging')
        setError(null)
        purge(pending.sessionId, shred).then((value) => {
          setReport(value)
          setPhase('done')
        }).catch((reason) => {
          setError(reason instanceof Error ? reason.message : String(reason))
          setPhase(reason?.code === 'purge/session-running' ? 'running' : 'failed')
        })
      }

      const body = []
      if (phase === 'inspecting') {
        body.push(h('div', { key: 'inspecting', className: 'sq-row' }, translate('dialog.inspecting')))
      }
      if (preview !== null) {
        if (preview.found === false) {
          body.push(h('div', { key: 'empty', className: 'sq-row' }, translate('dialog.empty')))
        } else {
          body.push(h('ul', { key: 'stats', className: 'sq-list' },
            h('li', null, translate('dialog.stats', {
              files: preview.fileCount,
              size: formatSize(preview.bytes, translate),
            })),
            preview.attachmentCount > 0
              ? h('li', null, translate('dialog.attachments', { count: preview.attachmentCount }))
              : null,
            preview.spillCount > 0
              ? h('li', null, translate('dialog.spill', { count: preview.spillCount }))
              : null,
            h('li', null, translate('dialog.keeps'))))
        }
      }
      if (phase === 'ready') {
        if (pending.open === true) {
          body.push(h('div', { key: 'open', className: 'sq-error', role: 'alert' },
            translate('dialog.openWarning')))
        }
        body.push(h('label', { key: 'shred', className: 'sq-row', style: { cursor: 'pointer' } },
          h('input', {
            type: 'checkbox',
            checked: shred,
            onChange: event => setShred(event.target.checked),
          }),
          h('span', null, translate('dialog.optionShred'))))
      }
      if (phase === 'purging') {
        body.push(h('div', { key: 'purging', className: 'sq-row', role: 'status' }, translate('dialog.purging')))
      }
      if (phase === 'running') {
        body.push(h('div', { key: 'running', className: 'sq-error', role: 'alert' }, translate('dialog.running')))
      }
      if (phase === 'failed' && error !== null) {
        body.push(h('div', { key: 'failed', className: 'sq-error', role: 'alert' },
          translate('dialog.failed', { message: error })))
      }
      if (phase === 'done' && report !== null) {
        const parts = [translate('dialog.done', {
          files: report.files,
          size: formatSize(report.bytes, translate),
        })]
        if (report.attachmentsDeleted > 0) {
          parts.push(translate('dialog.doneAttachments', { count: report.attachmentsDeleted }))
        }
        if (report.attachmentsKept > 0) {
          parts.push(translate('dialog.doneKept', { count: report.attachmentsKept }))
        }
        body.push(h('div', { key: 'done', className: 'sq-ok', role: 'status' }, parts.join('')))
      }

      const footer = []
      if (phase === 'ready' || phase === 'inspecting') {
        footer.push(h('button', {
          key: 'cancel', type: 'button', className: 'sq-btn', disabled: phase === 'inspecting', onClick: close,
        }, translate('dialog.cancel')))
        footer.push(h('button', {
          key: 'confirm',
          type: 'button',
          className: 'sq-btn sq-btn-danger',
          disabled: phase !== 'ready' || pending.open === true,
          onClick: confirm,
        }, translate('dialog.confirm')))
      } else {
        footer.push(h('button', {
          key: 'close', type: 'button', className: 'sq-btn', disabled: phase === 'purging', onClick: close,
        }, translate('dialog.close')))
      }

      return h('div', { className: 'sq-scrim' },
        h('style', null, css),
        h('div', {
          className: 'sq-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': translate('aria.dialog'),
        },
        h('h2', { className: 'sq-title' }, translate('dialog.title')),
        h('p', { className: 'sq-desc' },
          translate('dialog.desc', { title: pending.displayTitle ?? pending.sessionId })),
        ...body,
        h('div', { className: 'sq-footer' }, ...footer)))
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-purge: dictionaries')
        const t = ctx.locale.bind(NS)
        const request = createStore(null)
        const sessions = ctx.get('sessions')

        const open = (sessionId, displayTitle) => {
          const list = sessions?.list?.getSnapshot?.()
          const rows = list?.byId ?? {}
          const retained = rows[sessionId]?.retainedBy
          const shown = typeof retained === 'object' && retained !== null && (retained.mainView ?? 0) > 0
          request.set({ sessionId, displayTitle, open: shown })
        }
        const settle = (report) => {
          request.set(null)
          if (report !== undefined) Promise.resolve(sessions?.refresh?.()).catch(() => {})
        }
        const actions = {
          settle,
          inspect: sessionId => callHost('inspect', { sessionId }),
          purge: (sessionId, shred) => callHost('purge', { sessionId, shred }),
          translate: t,
        }

        ctx.effect(() => ctx.slots.register({ name: 'contextMenu.icon', key: 'purge.trash' }, TrashIcon),
          'session-purge: menu icon')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session.purge',
          target: 'session',
          order: 900,
          resolve: (target) => {
            if (typeof target?.sessionId !== 'string') return []
            return [{
              id: 'purge',
              label: t('menu.purge'),
              icon: { key: 'purge.trash' },
              danger: true,
              separatorBefore: true,
              run: () => { open(target.sessionId, target.displayTitle) },
            }]
          },
        }), 'session-purge: session menu')

        const Dialog = () => {
          const pending = useStore(request)
          if (pending === null) return null
          return h(PurgeForm, { key: pending.sessionId, pending, ...actions })
        }

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'session-purge.dialog', locale: NS,
        }, Dialog)), 'session-purge: confirmation dialog')
      },
    }
  },
})
