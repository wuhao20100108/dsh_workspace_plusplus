/**
 * Head-less smoke test for client.js: loads the module through a fake
 * `window.__ModuleLoader__`, applies it to a fake client context, then renders
 * the registered main-page component with react-dom/server and checks the
 * rendered markup. Not shipped; run with `node test/render-check.mjs`.
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const STATE = {
  ok: true,
  version: 1,
  categories: [
    { id: 'cat-work', name: '工作', color: '#3e63dd', order: 0 },
    { id: 'cat-life', name: '生活', color: '#46a758', order: 1 },
  ],
  assignments: { 'ws-1': 'cat-work' },
}

const requests = []
globalThis.fetch = async (url, init) => {
  requests.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body })
  return {
    ok: true,
    status: 200,
    async json() {
      return STATE
    },
  }
}

// React's SSR renderer demands getServerSnapshot for useSyncExternalStore;
// the plugin calls it with the client-only two-argument form, so emulate it.
const patchedReact = {
  ...React,
  useSyncExternalStore(subscribe, getSnapshot) {
    const [value] = React.useState(getSnapshot)
    return value
  },
}

const styles = []
globalThis.document = {
  createElement() {
    return { setAttribute() {}, remove() {}, get textContent() { return this._text ?? '' }, set textContent(v) { this._text = v } }
  },
  head: { append() {} },
}
globalThis.CustomEvent = class CustomEvent { constructor(type) { this.type = type } }
globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
  __ModuleLoader__: {
    load({ id, factory }) {
      if (id !== '@local/dsh-workspace-categories') throw new Error(`unexpected module id ${id}`)
      globalThis.__capturedFactory = factory
    },
  },
}

const factory = await import('../client.js').then(() => globalThis.__capturedFactory)
const plugin = factory((name) => {
  if (name === 'react') return patchedReact
  throw new Error(`unexpected require(${name})`)
})

const registrations = []
const fakeLayout = { selectPanel(panel) { fakeLayout.selected = panel } }
const locale = {
  register(ns, dicts) { locale.registered = { ns, dicts }; return () => {} },
  bind(ns) { return (key) => (locale.registered?.dicts?.zh ?? {})[key] ?? key },
  subscribe() { return () => {} },
  get() { return 'zh' },
}
const ctx = {
  get: (key) => (key === 'locale' ? locale : key === 'layout' ? fakeLayout : undefined),
  effect(fn) { const dispose = fn(); return () => { if (typeof dispose === 'function') dispose() } },
  slots: {
    inject(name, callback) { callback(); return () => {} },
    register(options, component) { registrations.push({ options, component }); return () => {} },
  },
}
plugin.apply(ctx)

await new Promise((resolve) => setTimeout(resolve, 20))

const main = registrations.find((entry) => entry.options.name === 'main')
const settings = registrations.find((entry) => entry.options.name === 'settings.section')
const trailing = registrations.find((entry) => entry.options.name === 'sidebar.session.row.trailing')
const panel = registrations.find((entry) => entry.options.name === 'sidebar.panellist')

if (!main || !settings || !trailing || !panel) throw new Error('missing registrations')
if (main.options.key !== 'workspace-categories') throw new Error('main key mismatch')
if (main.component === settings.component) throw new Error('settings should be a distinct wrapper')

const t = (key) => locale.bind('workspace-categories')(key)
// Real WorkspaceSnapshot shape: WorkspaceView[] with sessionIds, plus phase/state.
const workspaces = {
  phase: 'ready',
  state: 'idle',
  items: [
    { workspaceId: 'ws-1', path: '/tmp/proj', title: 'proj', sessionIds: ['s0', 's1'], createdAt: '', updatedAt: '' },
    { workspaceId: 'ws-2', path: '/tmp/other', title: '', sessionIds: [], createdAt: '', updatedAt: '' },
  ],
}
const useWorkspaces = (selector) => selector(workspaces)

const markup = renderToStaticMarkup(React.createElement(main.component, { t, useWorkspaces }))
for (const expected of ['工作区分类', '工作', '生活', '全部', '未分类', 'proj', '新建分类', '返回']) {
  if (!markup.includes(expected)) throw new Error(`missing text: ${expected}`)
}
const dotMarkup = renderToStaticMarkup(React.createElement(trailing.component, {
  sessionId: 's1',
  useWorkspaces,
}))
if (!dotMarkup.includes('wscat-dot') || !dotMarkup.includes('#3e63dd')) throw new Error('row dot missing/miscolored')
const hiddenDot = renderToStaticMarkup(React.createElement(trailing.component, {
  sessionId: 's-unknown',
  useWorkspaces,
}))
if (hiddenDot !== '') throw new Error('row dot rendered for a session without a classified workspace')
const unreadyDot = renderToStaticMarkup(React.createElement(trailing.component, {
  sessionId: 's1',
  useWorkspaces: (selector) => selector(undefined),
}))
if (unreadyDot !== '') throw new Error('row dot rendered on an undefined snapshot')

const settingsMarkup = renderToStaticMarkup(React.createElement(settings.component, { t, useWorkspaces }))
if (!settingsMarkup.includes('工作区分类')) throw new Error('settings page missing title')

main.component({ t, useWorkspaces })
console.log('main click path render ok; requests:', requests.map((r) => `${r.method} ${r.url}`).join(', '))
console.log('render-check passed')
