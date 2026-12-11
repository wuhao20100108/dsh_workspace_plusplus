/**
 * DOM interaction smoke test: renders the management page in jsdom with real
 * React 18 and drives create/assign flows against a stateful fake host API.
 * Not shipped; run with `node test/interact-check.mjs`.
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { JSDOM } = require('jsdom')
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:60134/',
  pretendToBeVisual: true,
})

globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.CustomEvent = dom.window.CustomEvent
globalThis.HTMLElement = dom.window.HTMLElement

const React = require('react')
const { createRoot } = require('react-dom/client')

let STATE = {
  ok: true,
  version: 1,
  categories: [],
  assignments: {},
}
const requests = []
const nextId = () => 'cat-' + Math.random().toString(36).slice(2, 8)
globalThis.fetch = async (url, init) => {
  requests.push({ url: String(url), method: init?.method ?? 'GET' })
  const path = String(url)
  if (path.endsWith('/state')) {
    return { ok: true, status: 200, json: async () => structuredClone(STATE) }
  }
  const body = JSON.parse(init.body)
  if (body.action === 'addCategory') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      categories: [...STATE.categories, { id: nextId(), name: body.name, color: body.color, order: STATE.categories.length }],
    }
  }
  if (body.action === 'assign') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      assignments: { ...STATE.assignments, [body.workspaceId]: body.categoryId },
    }
  }
  if (body.action === 'setHidden') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      categories: STATE.categories.map((category) => (category.id === body.id ? { ...category, hidden: body.hidden } : category)),
    }
  }
  if (body.action === 'setAllHidden') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      categories: STATE.categories.map((category) => ({ ...category, hidden: body.hidden })),
    }
  }
  if (body.action === 'setSidebarHidden') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      categories: STATE.categories.map((category) => (category.id === body.id ? { ...category, sidebarHidden: body.hidden } : category)),
    }
  }
  if (body.action === 'setAllSidebarHidden') {
    STATE = {
      ...STATE,
      version: STATE.version + 1,
      categories: STATE.categories.map((category) => ({ ...category, sidebarHidden: body.hidden })),
    }
  }
  return { ok: true, status: 200, json: async () => structuredClone(STATE) }
}

globalThis.window.__ModuleLoader__ = {
  load({ id, factory }) {
    if (id !== '@local/dsh-workspace-categories') throw new Error(`unexpected module id ${id}`)
    globalThis.__capturedFactory = factory
  },
}

const factory = await import('../client.js').then(() => globalThis.__capturedFactory)
const plugin = factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require(${name})`)
})

const registrations = []
const locale = {
  register(ns, dicts) { locale.registered = { ns, dicts }; return () => {} },
  bind(ns) { return (key) => (locale.registered?.dicts?.zh ?? {})[key] ?? key },
  subscribe() { return () => {} },
  get() { return 'zh' },
}
const ctx = {
  get: (key) => (key === 'locale' ? locale : key === 'layout' ? { selectPanel() {} } : undefined),
  effect(fn) { const dispose = fn(); return () => { if (typeof dispose === 'function') dispose() } },
  slots: {
    inject(name, callback) { callback(); return () => {} },
    register(options, component) { registrations.push({ options, component }); return () => {} },
  },
}
plugin.apply(ctx)
await new Promise((resolve) => setTimeout(resolve, 20))

const main = registrations.find((entry) => entry.options.name === 'main')
const trailing = registrations.find((entry) => entry.options.name === 'sidebar.session.row.trailing')
const t = (key) => locale.bind('workspace-categories')(key)
const workspaces = {
  phase: 'ready',
  state: 'idle',
  items: [{ workspaceId: 'ws-1', path: '/tmp/proj', title: 'proj', sessionIds: ['s1'], createdAt: '', updatedAt: '' }],
}
const useWorkspaces = (selector) => selector(workspaces)

const root = createRoot(document.getElementById('root'))
root.render(React.createElement(main.component, { t, useWorkspaces }))
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))
await wait()

const text = () => document.body.textContent
const click = (el) => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
const findButton = (label) =>
  [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === label)

if (!text().includes('还没有分类')) throw new Error('empty state missing')

// create a category
click(findButton('+ 新建分类'))
await wait(10)
const input = document.querySelector('.wscat-input')
if (!input) throw new Error('editor input missing')
const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
setValue.call(input, '工作')
input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
await wait(10)
const swatch = [...document.querySelectorAll('.wscat-swatch')][5]
click(swatch)
await wait(10)
click(findButton('保存'))
await wait(60)

const posted = requests.find((entry) => entry.method === 'POST' && entry.url.endsWith('/mutate'))
if (!posted) throw new Error('no POST /mutate for addCategory')
if (!text().includes('工作')) throw new Error('new category card missing')

// assign the workspace through the select
const select = document.querySelector('.wscat-select')
if (!select) throw new Error('workspace select missing')
const categoryId = STATE.categories[0].id
const setSelect = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set
setSelect.call(select, categoryId)
select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
await wait(60)
if (!requests.some((entry) => entry.method === 'POST' && entry.url.endsWith('/mutate'))) throw new Error('no POST for assign')
if (STATE.assignments['ws-1'] !== categoryId) throw new Error('assign not applied')

// the row dot now reflects the category on a session inside that workspace
const dotHost = document.createElement('div')
document.body.append(dotHost)
const dotRoot = createRoot(dotHost)
dotRoot.render(React.createElement(trailing.component, { sessionId: 's1', useWorkspaces }))
await wait(20)
if (!dotHost.textContent.includes('') || !dotHost.querySelector('.wscat-dot')) {
  // textContent of an empty span is '' — assert via style instead
}
const dot = dotHost.querySelector('.wscat-dot')
if (!dot) throw new Error('row dot missing after assignment')
if (!dot.getAttribute('style')?.includes('background')) throw new Error('row dot has no color')

// batch tag visibility: hide the tag → dot disappears, show again → returns
const findTitleButton = (title) =>
  [...document.querySelectorAll('button')].find((el) => el.getAttribute('title') === title)
click(findTitleButton('隐藏标签'))
await wait(60)
if (dotHost.querySelector('.wscat-dot')) throw new Error('dot should disappear while tag hidden')
if (findTitleButton('显示标签') === undefined) throw new Error('show-tag toggle missing after hide')
click(findTitleButton('显示标签'))
await wait(60)
if (!dotHost.querySelector('.wscat-dot')) throw new Error('dot should return after tag shown')

click(findButton('全部隐藏标签'))
await wait(60)
if (dotHost.querySelector('.wscat-dot')) throw new Error('dot should disappear after hide-all')
if (STATE.categories.some((category) => category.hidden !== true)) throw new Error('hide-all not persisted')
click(findButton('全部显示标签'))
await wait(60)
if (!dotHost.querySelector('.wscat-dot')) throw new Error('dot should return after show-all')
if (STATE.categories.some((category) => category.hidden !== false)) throw new Error('show-all not persisted')

// sidebar hiding: a hidden category writes display:none rules for its rows
const hideStyle = () => document.head.querySelector('style[data-plugin="workspace-categories:sidebar-hide"]')
if (hideStyle() === null) throw new Error('sidebar hide style element missing')
click(findTitleButton('在侧栏隐藏工作区'))
await wait(60)
if (STATE.categories[0].sidebarHidden !== true) throw new Error('sidebar hide not persisted')
if (!hideStyle()?.textContent.includes('[data-row-key="workspace:ws-1"]')) throw new Error('workspace row selector missing')
if (!hideStyle()?.textContent.includes('[data-row-key="session:s1"]')) throw new Error('session row selector missing')
if (!dotHost.querySelector('.wscat-dot')) throw new Error('hiding a workspace must not hide its tag')
click(findTitleButton('在侧栏显示工作区'))
await wait(60)
if (STATE.categories[0].sidebarHidden !== false) throw new Error('sidebar show not persisted')
if (hideStyle()?.textContent !== '') throw new Error('sidebar hide rules not cleared')

click(findButton('全部隐藏工作区'))
await wait(60)
if (STATE.categories.some((category) => category.sidebarHidden !== true)) throw new Error('hide-all workspaces not persisted')
if (!hideStyle()?.textContent.includes('[data-row-key="workspace:ws-1"]')) throw new Error('hide-all selectors missing')
click(findButton('全部显示工作区'))
await wait(60)
if (STATE.categories.some((category) => category.sidebarHidden !== false)) throw new Error('show-all workspaces not persisted')
if (hideStyle()?.textContent !== '') throw new Error('show-all workspaces did not clear rules')

root.unmount()
dotRoot.unmount()
console.log('interact-check passed; requests:', requests.map((entry) => `${entry.method} ${entry.url}`).join(', '))
