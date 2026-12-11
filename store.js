/**
 * Durable category state for the workspace-categories bundle.
 *
 * One JSON document under `$DSH_HOME/workspace-categories/data.json` (or
 * `~/.dsh` by default). Every mutation rewrites it atomically, and all writes
 * are serialized through one promise chain so concurrent requests cannot
 * interleave read-modify-write cycles.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Fixed swatches offered by the management page; also the fallback color. */
export const PALETTE = [
  '#E5484D',
  '#F76B15',
  '#F0B429',
  '#46A758',
  '#12A594',
  '#3E63DD',
  '#8E4EC6',
  '#E93D82',
  '#8D6E63',
  '#6E7681',
]

const MAX_NAME = 40
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

export function resolveDshHome() {
  const custom = process.env.DSH_HOME
  if (typeof custom === 'string' && custom.trim() !== '') return custom.trim()
  return join(homedir(), '.dsh')
}

export function dataFile() {
  return join(resolveDshHome(), 'workspace-categories', 'data.json')
}

export function emptyState() {
  return { version: 1, categories: [], assignments: {} }
}

function normalizeColor(value) {
  return typeof value === 'string' && COLOR_PATTERN.test(value) ? value.toLowerCase() : PALETTE[0]
}

function cleanName(value) {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (name === '') throw new Error('分类名称不能为空')
  if (name.length > MAX_NAME) throw new Error(`分类名称不能超过 ${MAX_NAME} 个字符`)
  return name
}

function cleanId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('缺少分类 id')
  return value.trim()
}

function cleanWorkspaceId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('缺少工作区 id')
  return value.trim()
}

/** Coerce whatever is on disk into the current shape; drop unusable entries. */
function normalizeState(raw) {
  const categories = []
  const seen = new Set()
  if (raw && Array.isArray(raw.categories)) {
    for (const entry of raw.categories) {
      if (entry === null || typeof entry !== 'object') continue
      const id = typeof entry.id === 'string' && entry.id !== '' ? entry.id : null
      const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, MAX_NAME) : ''
      if (id === null || name === '' || seen.has(id)) continue
      seen.add(id)
      categories.push({
        id,
        name,
        color: normalizeColor(entry.color),
        order: Number.isFinite(entry.order) ? entry.order : categories.length,
        hidden: entry.hidden === true,
        sidebarHidden: entry.sidebarHidden === true,
      })
    }
  }
  categories.sort((a, b) => a.order - b.order)
  categories.forEach((category, index) => {
    category.order = index
  })
  const assignments = {}
  if (raw && raw.assignments !== null && typeof raw.assignments === 'object') {
    for (const [workspaceId, categoryId] of Object.entries(raw.assignments)) {
      if (workspaceId === '' || typeof categoryId !== 'string') continue
      if (!seen.has(categoryId)) continue
      assignments[workspaceId] = categoryId
    }
  }
  return { version: 1, categories, assignments }
}

export async function readState() {
  const file = dataFile()
  if (!existsSync(file)) return emptyState()
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    return normalizeState(parsed)
  } catch {
    return emptyState()
  }
}

async function writeState(state) {
  const file = dataFile()
  const dir = dirname(file)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await rename(tmp, file)
}

let writeQueue = Promise.resolve()

function enqueue(task) {
  const next = writeQueue.then(task, task)
  writeQueue = next.then(
    () => {},
    () => {},
  )
  return next
}

/**
 * Apply one management action and return the persisted state.
 * Throws a user-facing Error for invalid input.
 */
export function mutate(action) {
  return enqueue(async () => {
    if (action === null || typeof action !== 'object') throw new Error('请求体不能为空')
    const state = await readState()
    const kind = typeof action.action === 'string' ? action.action : ''
    switch (kind) {
      case 'addCategory': {
        const name = cleanName(action.name)
        state.categories.push({
          id: `cat-${randomUUID()}`,
          name,
          color: normalizeColor(action.color),
          order: state.categories.length,
          hidden: false,
          sidebarHidden: false,
        })
        break
      }
      case 'updateCategory': {
        const id = cleanId(action.id)
        const target = state.categories.find((category) => category.id === id)
        if (target === undefined) throw new Error('分类不存在')
        if (action.name !== undefined) target.name = cleanName(action.name)
        if (action.color !== undefined) target.color = normalizeColor(action.color)
        break
      }
      case 'deleteCategory': {
        const id = cleanId(action.id)
        state.categories = state.categories.filter((category) => category.id !== id)
        for (const [workspaceId, categoryId] of Object.entries(state.assignments)) {
          if (categoryId === id) delete state.assignments[workspaceId]
        }
        break
      }
      case 'moveCategory': {
        const id = cleanId(action.id)
        const direction = action.direction === 'up' ? 'up' : action.direction === 'down' ? 'down' : null
        if (direction === null) throw new Error('direction 必须是 up 或 down')
        const index = state.categories.findIndex((category) => category.id === id)
        if (index < 0) throw new Error('分类不存在')
        const target = direction === 'up' ? index - 1 : index + 1
        if (target < 0 || target >= state.categories.length) break
        const [moved] = state.categories.splice(index, 1)
        state.categories.splice(target, 0, moved)
        break
      }
      case 'setHidden': {
        const id = cleanId(action.id)
        if (typeof action.hidden !== 'boolean') throw new Error('hidden 必须是布尔值')
        const target = state.categories.find((category) => category.id === id)
        if (target === undefined) throw new Error('分类不存在')
        target.hidden = action.hidden
        break
      }
      case 'setAllHidden': {
        if (typeof action.hidden !== 'boolean') throw new Error('hidden 必须是布尔值')
        for (const category of state.categories) category.hidden = action.hidden
        break
      }
      case 'setSidebarHidden': {
        const id = cleanId(action.id)
        if (typeof action.hidden !== 'boolean') throw new Error('hidden 必须是布尔值')
        const target = state.categories.find((category) => category.id === id)
        if (target === undefined) throw new Error('分类不存在')
        target.sidebarHidden = action.hidden
        break
      }
      case 'setAllSidebarHidden': {
        if (typeof action.hidden !== 'boolean') throw new Error('hidden 必须是布尔值')
        for (const category of state.categories) category.sidebarHidden = action.hidden
        break
      }
      case 'assign': {
        const workspaceId = cleanWorkspaceId(action.workspaceId)
        const categoryId = action.categoryId === null || action.categoryId === undefined || action.categoryId === '' ? null : cleanId(action.categoryId)
        if (categoryId === null) {
          delete state.assignments[workspaceId]
        } else {
          if (!state.categories.some((category) => category.id === categoryId)) throw new Error('分类不存在')
          state.assignments[workspaceId] = categoryId
        }
        break
      }
      default:
        throw new Error(`未知操作：${kind || '(none)'}`)
    }
    state.categories.forEach((category, index) => {
      category.order = index
    })
    await writeState(state)
    return state
  })
}
