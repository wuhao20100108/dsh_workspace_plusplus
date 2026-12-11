/**
 * Browser half of the workspace-categories bundle.
 *
 * Registers three surfaces:
 *  - a colored dot on each sidebar workspace row (slot sidebar.session.row.trailing)
 *  - a full-page management panel (slot `main`, key `workspace-categories`)
 *  - a settings page with the same management UI (slot settings.section)
 *
 * State is served by the host half (see routes.js) and shared between surfaces
 * through a small external store.
 *
 * The module wrapper form is the Cordis client require contract (hand-written
 * plugins with explicit inject cannot use defineStore/defineConfig here).
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-workspace-categories',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'workspace-categories'
    const API = '/api/workspace-categories'
    const STATE_EVENT = 'workspace-categories:state'

    // ── dictionaries ────────────────────────────────────────────────────────
    const DICTS = {
      en: {
        'meta.title': 'Workspace Categories',
        'meta.description': 'Classify workspaces into color-coded categories',
        'page.title': 'Workspace Categories',
        'page.lead': 'Group workspaces into categories and give each one a color.',
        'page.back': 'Back',
        'page.all': 'All',
        'page.uncategorized': 'Uncategorized',
        'page.categories': 'Categories',
        'page.workspaces': 'Workspaces',
        'page.newCategory': 'New category',
        'page.namePlaceholder': 'Category name',
        'page.color': 'Color',
        'page.save': 'Save',
        'page.saving': 'Saving…',
        'page.cancel': 'Cancel',
        'page.rename': 'Rename',
        'page.recolor': 'Change color',
        'page.delete': 'Delete',
        'page.deleteConfirm': 'Delete this category? Its workspaces become uncategorized.',
        'page.moveUp': 'Move up',
        'page.moveDown': 'Move down',
        'page.captionCount': 'workspaces',
        'page.emptyCategories': 'No categories yet. Create one to start organizing.',
        'page.emptyWorkspaces': 'No workspaces match this filter.',
        'page.loadFailed': 'Could not load workspace categories.',
        'page.loading': 'Loading…',
        'page.retry': 'Retry',
        'page.total': 'Total',
        'page.hideTag': 'Hide tag',
        'page.showTag': 'Show tag',
        'page.showAllTags': 'Show all tags',
        'page.hideAllTags': 'Hide all tags',
        'page.hideWorkspaces': 'Hide workspaces in the sidebar',
        'page.showWorkspaces': 'Show workspaces in the sidebar',
        'page.hideAllWorkspaces': 'Hide all workspaces',
        'page.showAllWorkspaces': 'Show all workspaces',
      },
      zh: {
        'meta.title': '工作区分类',
        'meta.description': '把工作区归类到彩色分类中',
        'page.title': '工作区分类',
        'page.lead': '把工作区归类到分类中，并为每个分类设置一种颜色。',
        'page.back': '返回',
        'page.all': '全部',
        'page.uncategorized': '未分类',
        'page.categories': '分类',
        'page.workspaces': '工作区',
        'page.newCategory': '新建分类',
        'page.namePlaceholder': '分类名称',
        'page.color': '颜色',
        'page.save': '保存',
        'page.saving': '保存中…',
        'page.cancel': '取消',
        'page.rename': '重命名',
        'page.recolor': '改颜色',
        'page.delete': '删除',
        'page.deleteConfirm': '删除这个分类？其中的工作区将变为未分类。',
        'page.moveUp': '上移',
        'page.moveDown': '下移',
        'page.captionCount': '个工作区',
        'page.emptyCategories': '还没有分类。新建一个分类开始整理吧。',
        'page.emptyWorkspaces': '没有符合条件的工作区。',
        'page.loadFailed': '工作区分类加载失败。',
        'page.loading': '加载中…',
        'page.retry': '重试',
        'page.total': '总计',
        'page.hideTag': '隐藏标签',
        'page.showTag': '显示标签',
        'page.showAllTags': '全部显示标签',
        'page.hideAllTags': '全部隐藏标签',
        'page.hideWorkspaces': '在侧栏隐藏工作区',
        'page.showWorkspaces': '在侧栏显示工作区',
        'page.hideAllWorkspaces': '全部隐藏工作区',
        'page.showAllWorkspaces': '全部显示工作区',
      },
    }

    const META = {
      en: {
        title: 'Workspace Categories',
        description: 'Classify workspaces into color-coded categories',
      },
      zh: {
        title: '工作区分类',
        description: '把工作区归类到彩色分类中',
      },
    }

    const ZH_FALLBACK = DICTS.zh
    const EN_FALLBACK = DICTS.en

    function pick(dict, key) {
      if (dict === undefined || dict === null) return undefined
      if (typeof dict === 'function') {
        const value = dict(key)
        return typeof value === 'string' ? value : undefined
      }
      return dict[key]
    }

    function makeT(bound, locale) {
      return (key) => {
        const current = pick(bound, key)
        if (typeof current === 'string' && current !== '') return current
        if (typeof bound === 'function' && typeof locale?.get === 'function') {
          const raw = locale.get(key)
          if (typeof raw === 'string' && raw !== '') return raw
        }
        const isZh = typeof locale?.get === 'function' && locale.get('language') === 'zh'
        const fallback = pick(isZh ? ZH_FALLBACK : EN_FALLBACK, key)
        return typeof fallback === 'string' && fallback !== '' ? fallback : key
      }
    }

    // ── store ───────────────────────────────────────────────────────────────
    function emptyStore() {
      return { ready: false, saving: false, error: null, categories: [], assignments: {} }
    }

    function createStore() {
      let state = emptyStore()
      let inflight = null
      const listeners = new Set()

      function publish(next) {
        state = next
        for (const listener of listeners) {
          try {
            listener()
          } catch {
            // a broken subscriber must not break the others
          }
        }
      }

      function apply(fields) {
        publish({ ...state, ...fields })
      }

      function applyServer(data, extra) {
        apply({
          ready: true,
          error: null,
          categories: Array.isArray(data?.categories) ? data.categories : [],
          assignments: data?.assignments !== null && typeof data?.assignments === 'object' ? data.assignments : {},
          ...extra,
        })
      }

      async function request(path, body) {
        const res = await fetch(API + path, {
          method: body === undefined ? 'GET' : 'POST',
          cache: 'no-store',
          headers: body === undefined
            ? { accept: 'application/json' }
            : { 'content-type': 'application/json', accept: 'application/json', 'x-workspace-categories': '1' },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data || data.ok === false) {
          throw new Error(data && typeof data.error === 'string' ? data.error : `HTTP ${res.status}`)
        }
        return data
      }

      async function refresh() {
        if (inflight !== null) return inflight
        inflight = (async () => {
          apply({ error: null })
          try {
            const data = await request('/state')
            applyServer(data, { saving: false })
            window.dispatchEvent(new CustomEvent(STATE_EVENT))
          } catch (error) {
            apply({ ready: true, saving: false, error: error instanceof Error ? error.message : String(error) })
          }
        })()
        try {
          await inflight
        } finally {
          inflight = null
        }
      }

      async function mutate(payload) {
        apply({ saving: true, error: null })
        try {
          const data = await request('/mutate', payload)
          applyServer(data, { saving: false })
          window.dispatchEvent(new CustomEvent(STATE_EVENT))
          return true
        } catch (error) {
          apply({ saving: false, error: error instanceof Error ? error.message : String(error) })
          return false
        }
      }

      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        refresh,
        mutate,
      }
    }

    const store = createStore()

    function useStore() {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot)
    }

    // ── helpers ─────────────────────────────────────────────────────────────
    // WorkspaceSnapshot.items is WorkspaceView[] (each with sessionIds), not a
    // list of session rows; treat a missing/not-ready snapshot as empty.
    const selectItems = (snapshot) => (snapshot !== undefined && snapshot !== null && Array.isArray(snapshot.items) ? snapshot.items : [])

    function sortedCategories(categories) {
      return [...categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    }

    function categoryForSession(snapshot, items, sessionId) {
      if (typeof sessionId !== 'string' || sessionId === '') return undefined
      const list = Array.isArray(items) ? items : []
      const workspace = list.find(
        (entry) => entry !== null && typeof entry === 'object'
          && Array.isArray(entry.sessionIds) && entry.sessionIds.includes(sessionId),
      )
      if (workspace === undefined) return undefined
      const categoryId = snapshot.assignments[workspace.workspaceId]
      if (typeof categoryId !== 'string') return undefined
      return snapshot.categories.find((category) => category.id === categoryId)
    }

    function rowKey(item) {
      return (item !== null && typeof item === 'object' && typeof item.workspaceId === 'string' && item.workspaceId !== '')
        ? item.workspaceId
        : (typeof item?.path === 'string' ? item.path : 'workspace')
    }

    // ── icons ───────────────────────────────────────────────────────────────
    function svgIcon(paths, width = 16) {
      return h(
        'svg',
        {
          width,
          height: width,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        ...paths.map((d) => h('path', { d, key: d })),
      )
    }

    function PanelIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': true,
        },
        h('path', {
          d: 'M2.5 4.25h11v7.5h-11z',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          opacity: 0.55,
        }),
        h('path', { d: 'M2.5 7.1h11', stroke: 'currentColor', strokeWidth: 1.2, opacity: 0.55 }),
        h('circle', { cx: 5, cy: 8.9, r: 1.25, fill: 'currentColor', opacity: 0.35 }),
        h('circle', { cx: 8, cy: 8.9, r: 1.25, fill: 'currentColor', opacity: 0.6 }),
        h('circle', { cx: 11, cy: 8.9, r: 1.25, fill: 'currentColor' }),
      )
    }

    // ── sidebar workspace hiding ────────────────────────────────────────────
    // The native sidebar list renders every row with
    // data-row-key="workspace:<id>" / "session:<id>" and exposes no filter
    // hook to plugins. Hiding a category's workspaces therefore rewrites one
    // scoped stylesheet that sets display:none on those rows; the rows stay
    // mounted (tags, unread state and animations keep working) and nothing
    // outside the sidebar list is affected.
    let sidebarHideStyle = null
    let lastSidebarHideCss = null

    function applySidebarHideSelectors(selectors) {
      if (typeof document === 'undefined') return
      const css = selectors.map((selector) => `${selector}{display:none !important}`).join('\n')
      if (css === lastSidebarHideCss) return
      lastSidebarHideCss = css
      if (sidebarHideStyle === null || sidebarHideStyle.isConnected !== true) {
        sidebarHideStyle = document.createElement('style')
        sidebarHideStyle.setAttribute('data-plugin', `${NS}:sidebar-hide`)
        document.head.append(sidebarHideStyle)
      }
      sidebarHideStyle.textContent = css
    }

    function rowKeyValue(kind, id) {
      return `${kind}:${String(id).replace(/[\\"]/g, '\\$&')}`
    }

    function rowKeySelector(kind, id) {
      return `[data-row-key="${rowKeyValue(kind, id)}"]`
    }

    function sidebarHideSelectors(snapshot, items) {
      const hidden = new Set(
        snapshot.categories
          .filter((category) => category.sidebarHidden === true)
          .map((category) => category.id),
      )
      if (hidden.size === 0) return []
      const selectors = []
      const scope = '[data-sidebar-list-area]'
      for (const item of items) {
        if (item === null || typeof item !== 'object') continue
        if (!hidden.has(snapshot.assignments[item.workspaceId])) continue
        // Grouped views wrap each workspace in a section that also holds its
        // session rows and overflow row; collapsing the whole section with
        // :has() avoids leaving an empty margin where the group used to be.
        selectors.push(`${scope} div:has(> [data-row-key="${rowKeyValue('workspace', item.workspaceId)}"])`)
        // Flat ("one list") view renders sessions as top-level rows instead.
        selectors.push(`${scope} ${rowKeySelector('workspace', item.workspaceId)}`)
        selectors.push(`${scope} ${rowKeySelector('overflow', item.workspaceId)}`)
        for (const sessionId of item.sessionIds ?? []) selectors.push(`${scope} ${rowKeySelector('session', sessionId)}`)
      }
      return selectors
    }

    // ── sidebar dot ─────────────────────────────────────────────────────────
    function CategoryDot(props) {
      const snapshot = useStore()
      const items = props.useWorkspaces(selectItems)
      React.useEffect(() => {
        applySidebarHideSelectors(sidebarHideSelectors(snapshot, items))
      }, [snapshot, items])
      const category = categoryForSession(snapshot, items, props.sessionId)
      if (category === undefined || category.hidden === true) return null
      return h('span', {
        className: 'wscat-dot',
        style: { background: category.color },
        title: category.name,
        'aria-label': category.name,
        'data-wscat-dot': 'true',
      })
    }

    // ── management page ─────────────────────────────────────────────────────
    function WorkspaceCategoriesPage(props) {
      const snapshot = useStore()
      const t = typeof props.t === 'function' ? props.t : makeT(undefined, undefined)
      const ui = props.ui
      const items = props.useWorkspaces(selectItems)
      const [selected, setSelected] = React.useState('all')
      const [editor, setEditor] = React.useState(null)
      const [confirmId, setConfirmId] = React.useState(null)

      // Re-render when the active locale changes so strings follow it.
      const [, setLocaleTick] = React.useState(0)
      React.useEffect(() => {
        const handler = () => setLocaleTick((tick) => tick + 1)
        window.addEventListener(STATE_EVENT, handler)
        return () => window.removeEventListener(STATE_EVENT, handler)
      }, [])

      React.useEffect(() => {
        if (!store.getSnapshot().ready) store.refresh()
      }, [])

      // Keep the sidebar stylesheet in sync while this page is open even when
      // no session dot is mounted (e.g. every session row collapsed).
      React.useEffect(() => {
        applySidebarHideSelectors(sidebarHideSelectors(snapshot, items))
      }, [snapshot, items])

      const categories = sortedCategories(snapshot.categories)
      const categoryIds = new Set(categories.map((category) => category.id))
      const assignmentCount = categories.map((category) => ({
        category,
        count: items.filter((item) => item && snapshot.assignments[item.workspaceId] === category.id).length,
      }))
      const uncategorized = items.filter(
        (item) => item && !categoryIds.has(snapshot.assignments[item.workspaceId]),
      )
      const visible = selected === 'all'
        ? items
        : selected === 'uncategorized'
          ? uncategorized
          : items.filter((item) => item && snapshot.assignments[item.workspaceId] === selected)

      const closeEditor = () => setEditor(null)
      const startCreate = () => setEditor({ mode: 'create', name: '', color: '#3E63DD' })
      const startEdit = (category) => setEditor({ mode: 'edit', id: category.id, name: category.name, color: category.color })

      async function saveEditor() {
        if (editor === null) return
        const ok = editor.mode === 'create'
          ? await store.mutate({ action: 'addCategory', name: editor.name, color: editor.color })
          : await store.mutate({ action: 'updateCategory', id: editor.id, name: editor.name, color: editor.color })
        if (ok) closeEditor()
      }

      async function removeCategory(category) {
        const ok = await store.mutate({ action: 'deleteCategory', id: category.id })
        if (ok && (selected === category.id || selected === 'all' || selected === 'uncategorized')) {
          setSelected('all')
        }
        setConfirmId(null)
      }

      async function moveCategory(category, direction) {
        await store.mutate({ action: 'moveCategory', id: category.id, direction })
      }

      async function toggleTag(category) {
        await store.mutate({ action: 'setHidden', id: category.id, hidden: category.hidden !== true })
      }

      async function toggleWorkspaces(category) {
        await store.mutate({ action: 'setSidebarHidden', id: category.id, hidden: category.sidebarHidden !== true })
      }

      async function setAllWorkspacesHidden(hidden) {
        await store.mutate({ action: 'setAllSidebarHidden', hidden })
      }

      async function setAllTagsHidden(hidden) {
        await store.mutate({ action: 'setAllHidden', hidden })
      }

      async function assign(workspaceId, categoryId) {
        await store.mutate({ action: 'assign', workspaceId, categoryId })
      }

      const captionCount = (count) => `${count} ${t('page.captionCount')}`

      const notice = () => {
        if (snapshot.error !== null) {
          return h('div', { className: 'wscat-notice', role: 'alert' }, snapshot.error)
        }
        if (!snapshot.ready) return h('div', { className: 'wscat-muted' }, t('page.loading'))
        return null
      }

      const renderEditor = () => {
        if (editor === null) return null
        const saveLabel = snapshot.saving ? t('page.saving') : t('page.save')
        return h(
          'div',
          { className: 'wscat-editor' },
          h('input', {
            className: 'wscat-input',
            value: editor.name,
            placeholder: t('page.namePlaceholder'),
            autoFocus: true,
            maxLength: 40,
            onChange: (event) => setEditor({ ...editor, name: event.currentTarget.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter') void saveEditor()
              if (event.key === 'Escape') closeEditor()
            },
          }),
          h(
            'div',
            { className: 'wscat-swatches' },
            ...['#E5484D', '#F76B15', '#F0B429', '#46A758', '#12A594', '#3E63DD', '#8E4EC6', '#E93D82', '#8D6E63', '#6E7681'].map((color) =>
              h('button', {
                key: color,
                type: 'button',
                className: 'wscat-swatch' + (editor.color === color ? ' is-selected' : ''),
                style: { background: color },
                'aria-label': color,
                onClick: () => setEditor({ ...editor, color }),
              }),
            ),
          ),
          h(
            'div',
            { className: 'wscat-editor-actions' },
            h('button', { className: 'wscat-button', type: 'button', disabled: snapshot.saving || editor.name.trim() === '', onClick: () => void saveEditor() }, saveLabel),
            h('button', { className: 'wscat-button is-quiet', type: 'button', onClick: closeEditor }, t('page.cancel')),
          ),
        )
      }

      const categoryRow = (category) => {
        const count = assignmentCount.find((entry) => entry.category.id === category.id)?.count ?? 0
        const isConfirm = confirmId === category.id
        return h(
          'div',
          { key: category.id, className: 'wscat-category' + (selected === category.id ? ' is-selected' : '') + (category.hidden === true ? ' is-hidden' : '') },
          h('button', {
            type: 'button',
            className: 'wscat-category-body',
            onClick: () => setSelected(category.id),
          },
            h('span', { className: 'wscat-dot', style: { background: category.color } }),
            h('span', { className: 'wscat-category-name' }, category.name),
            h('span', { className: 'wscat-count' }, String(count)),
          ),
          isConfirm
            ? h(
                'div',
                { className: 'wscat-confirm' },
                h('span', null, t('page.deleteConfirm')),
                h('button', { type: 'button', className: 'wscat-button is-danger', onClick: () => void removeCategory(category) }, t('page.delete')),
                h('button', { type: 'button', className: 'wscat-button is-quiet', onClick: () => setConfirmId(null) }, t('page.cancel')),
              )
            : h(
                'div',
                { className: 'wscat-category-actions' },
                h('button', { type: 'button', className: 'wscat-icon-button', title: category.hidden === true ? t('page.showTag') : t('page.hideTag'), 'aria-pressed': category.hidden === true, onClick: () => void toggleTag(category) }, category.hidden === true
                  ? svgIcon(['M2.5 2.5l11 11', 'M1.8 8s2.5-4.2 6.2-4.2S14.2 8 14.2 8s-2.5 4.2-6.2 4.2S1.8 8 1.8 8Z'], 14)
                  : svgIcon(['M1.8 8s2.5-4.2 6.2-4.2S14.2 8 14.2 8s-2.5 4.2-6.2 4.2S1.8 8 1.8 8Z', 'M8 6.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 1 0 0-3.4Z'], 14)),
                h('button', { type: 'button', className: 'wscat-icon-button', title: category.sidebarHidden === true ? t('page.showWorkspaces') : t('page.hideWorkspaces'), 'aria-pressed': category.sidebarHidden === true, onClick: () => void toggleWorkspaces(category) }, category.sidebarHidden === true
                  ? svgIcon(['M2.5 3.5h11v9h-11z', 'M6 3.5v9', 'M3 2.5 12.5 13'], 14)
                  : svgIcon(['M2.5 3.5h11v9h-11z', 'M6 3.5v9'], 14)),
                h('button', { type: 'button', className: 'wscat-icon-button', title: t('page.moveUp'), disabled: category.order === 0, onClick: () => void moveCategory(category, 'up') }, svgIcon(['M8 12V4', 'M4.5 7.5 8 4l3.5 3.5'], 14)),
                h('button', { type: 'button', className: 'wscat-icon-button', title: t('page.moveDown'), disabled: category.order === categories.length - 1, onClick: () => void moveCategory(category, 'down') }, svgIcon(['M8 4v8', 'M4.5 8.5 8 12l3.5-3.5'], 14)),
                h('button', { type: 'button', className: 'wscat-icon-button', title: t('page.rename'), onClick: () => startEdit(category) }, svgIcon(['M3 12.5h2.2L12.5 5.2 10.8 3.5 3.5 10.8Z', 'M9.5 4.5 11.5 6.5'], 14)),
                h('button', { type: 'button', className: 'wscat-icon-button', title: t('page.delete'), onClick: () => setConfirmId(category.id) }, svgIcon(['M3 5h10', 'M6 5V3.5h4V5', 'M4.5 5l.6 8h5.8l.6-8'], 14)),
              ),
        )
      }

      return h(
        'div',
        { className: 'wscat-page' },
        h(
          'header',
          { className: 'wscat-header' },
          h(
            'div',
            { className: 'wscat-heading' },
            typeof props.onBack === 'function'
              ? (ui && typeof ui.Button === 'function'
                  ? h(ui.Button, { variant: 'ghost', size: 'sm', onClick: () => props.onBack() }, t('page.back'))
                  : h('button', { type: 'button', className: 'wscat-button is-quiet', onClick: () => props.onBack() }, t('page.back')))
              : null,
            h(
              'div',
              null,
              h('h2', { className: 'wscat-title' }, t('page.title')),
              h('p', { className: 'wscat-lead' }, t('page.lead')),
            ),
          ),
        ),
        notice(),
        h(
          'div',
          { className: 'wscat-body' },
          h(
            'aside',
            { className: 'wscat-rail' },
            h('button', { type: 'button', className: 'wscat-rail-item' + (selected === 'all' ? ' is-selected' : ''), onClick: () => setSelected('all') },
              h('span', { className: 'wscat-dot is-neutral' }),
              h('span', null, t('page.all')),
              h('span', { className: 'wscat-count' }, String(items.length)),
            ),
            h('button', { type: 'button', className: 'wscat-rail-item' + (selected === 'uncategorized' ? ' is-selected' : ''), onClick: () => setSelected('uncategorized') },
              h('span', { className: 'wscat-dot is-neutral' }),
              h('span', null, t('page.uncategorized')),
              h('span', { className: 'wscat-count' }, String(uncategorized.length)),
            ),
            h('div', { className: 'wscat-rail-title' }, t('page.categories')),
            h('div', { className: 'wscat-rail-list' }, ...categories.map(categoryRow)),
            categories.length === 0 ? h('div', { className: 'wscat-muted' }, t('page.emptyCategories')) : null,
            categories.length === 0
              ? null
              : h(
                  'div',
                  { className: 'wscat-batch' },
                  h('button', { type: 'button', className: 'wscat-button is-quiet is-small', disabled: snapshot.saving, onClick: () => void setAllTagsHidden(false) }, t('page.showAllTags')),
                  h('button', { type: 'button', className: 'wscat-button is-quiet is-small', disabled: snapshot.saving, onClick: () => void setAllTagsHidden(true) }, t('page.hideAllTags')),
                ),
            categories.length === 0
              ? null
              : h(
                  'div',
                  { className: 'wscat-batch' },
                  h('button', { type: 'button', className: 'wscat-button is-quiet is-small', disabled: snapshot.saving, onClick: () => void setAllWorkspacesHidden(false) }, t('page.showAllWorkspaces')),
                  h('button', { type: 'button', className: 'wscat-button is-quiet is-small', disabled: snapshot.saving, onClick: () => void setAllWorkspacesHidden(true) }, t('page.hideAllWorkspaces')),
                ),
            editor !== null && editor.mode === 'create'
              ? renderEditor()
              : h('button', { type: 'button', className: 'wscat-button is-quiet', onClick: startCreate }, `+ ${t('page.newCategory')}`),
          ),
          h(
            'section',
            { className: 'wscat-list' },
            editor !== null && editor.mode === 'edit' ? renderEditor() : null,
            visible.length === 0
              ? h('div', { className: 'wscat-muted' }, t('page.emptyWorkspaces'))
              : h(
                  'div',
                  { className: 'wscat-workspaces' },
                  ...visible.map((item) =>
                    h(
                      'div',
                      { key: rowKey(item), className: 'wscat-workspace' },
                      h(
                        'div',
                        { className: 'wscat-workspace-meta' },
                        h('span', { className: 'wscat-workspace-title' }, item.title || rowKey(item)),
                        h('span', { className: 'wscat-workspace-path' }, item.path || ''),
                      ),
                      h(
                        'label',
                        { className: 'wscat-assign' },
                        h('span', { className: 'wscat-muted' }, t('page.categories')),
                        h(
                          'select',
                          {
                            className: 'wscat-select',
                            value: snapshot.assignments[item.workspaceId] || '',
                            onChange: (event) => void assign(item.workspaceId, event.currentTarget.value === '' ? null : event.currentTarget.value),
                          },
                          h('option', { value: '' }, t('page.uncategorized')),
                          ...categories.map((category) => h('option', { key: category.id, value: category.id }, category.name)),
                        ),
                      ),
                    ),
                  ),
                ),
          ),
        ),
      )
    }

    // ── styles ──────────────────────────────────────────────────────────────
    const STYLE_TEXT = `
.wscat-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #8a8f98; flex: none; }
.wscat-dot.is-neutral { background: #8a8f98; }
[data-wscat-dot] { margin-right: 4px; }
.wscat-page { display: flex; flex-direction: column; gap: 14px; padding: 20px 24px 32px; max-width: 980px; margin: 0 auto; color: inherit; }
.wscat-header { display: flex; align-items: center; gap: 12px; }
.wscat-heading { display: flex; align-items: flex-start; gap: 10px; }
.wscat-title { margin: 0; font-size: 16px; font-weight: 600; }
.wscat-lead { margin: 4px 0 0; font-size: 12px; opacity: 0.65; }
.wscat-notice { padding: 8px 10px; border-radius: 8px; background: rgba(229, 72, 77, 0.12); color: #e5484d; font-size: 12px; }
.wscat-muted { font-size: 12px; opacity: 0.6; }
.wscat-body { display: flex; gap: 18px; align-items: flex-start; }
.wscat-rail { width: 230px; flex: none; display: flex; flex-direction: column; gap: 4px; }
.wscat-rail-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.55; margin: 8px 0 2px; }
.wscat-rail-list { display: flex; flex-direction: column; gap: 2px; }
.wscat-rail-item { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: none; border-radius: 7px; background: transparent; color: inherit; font-size: 13px; cursor: pointer; text-align: left; }
.wscat-rail-item:hover { background: rgba(128, 128, 128, 0.12); }
.wscat-category.is-hidden .wscat-dot { opacity: 0.3; }
.wscat-batch { display: flex; gap: 6px; margin-top: 8px; }
.wscat-button.is-small { font-size: 11px; padding: 3px 8px; }
.wscat-rail-item.is-selected { background: rgba(128, 128, 128, 0.18); }
.wscat-rail-item > span:nth-child(2) { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wscat-category { display: flex; align-items: center; gap: 4px; border-radius: 7px; }
.wscat-category.is-selected { background: rgba(128, 128, 128, 0.14); }
.wscat-category-body { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; padding: 6px 8px; border: none; background: transparent; color: inherit; font-size: 13px; cursor: pointer; text-align: left; }
.wscat-category-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wscat-category-actions { display: flex; gap: 2px; padding-right: 4px; opacity: 0; transition: opacity 120ms ease; }
.wscat-category:hover .wscat-category-actions, .wscat-category:focus-within .wscat-category-actions { opacity: 1; }
.wscat-count { font-size: 11px; opacity: 0.55; font-variant-numeric: tabular-nums; }
.wscat-icon-button { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: none; border-radius: 5px; background: transparent; color: inherit; cursor: pointer; opacity: 0.7; }
.wscat-icon-button:hover { background: rgba(128, 128, 128, 0.2); opacity: 1; }
.wscat-icon-button:disabled { opacity: 0.25; cursor: default; }
.wscat-button { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border: 1px solid rgba(128, 128, 128, 0.3); border-radius: 7px; background: rgba(128, 128, 128, 0.1); color: inherit; font-size: 12px; cursor: pointer; }
.wscat-button:hover { background: rgba(128, 128, 128, 0.18); }
.wscat-button:disabled { opacity: 0.5; cursor: default; }
.wscat-button.is-quiet { border-color: transparent; background: transparent; }
.wscat-button.is-quiet:hover { background: rgba(128, 128, 128, 0.14); }
.wscat-button.is-danger { border-color: rgba(229, 72, 77, 0.4); color: #e5484d; }
.wscat-editor { display: flex; flex-direction: column; gap: 8px; padding: 8px; border: 1px solid rgba(128, 128, 128, 0.25); border-radius: 8px; }
.wscat-input { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid rgba(128, 128, 128, 0.35); border-radius: 6px; background: transparent; color: inherit; font-size: 13px; }
.wscat-swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.wscat-swatch { width: 18px; height: 18px; border: 2px solid transparent; border-radius: 50%; cursor: pointer; padding: 0; }
.wscat-swatch.is-selected { border-color: rgba(128, 128, 128, 0.65); }
.wscat-editor-actions { display: flex; gap: 6px; }
.wscat-list { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.wscat-workspaces { display: flex; flex-direction: column; gap: 2px; }
.wscat-workspace { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 8px; }
.wscat-workspace:hover { background: rgba(128, 128, 128, 0.08); }
.wscat-workspace-meta { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.wscat-workspace-title { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wscat-workspace-path { font-size: 11px; opacity: 0.5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wscat-assign { display: flex; align-items: center; gap: 6px; flex: none; }
.wscat-select { max-width: 150px; padding: 4px 6px; border: 1px solid rgba(128, 128, 128, 0.35); border-radius: 6px; background: transparent; color: inherit; font-size: 12px; }
.wscat-confirm { display: flex; align-items: center; gap: 6px; padding: 4px 8px 4px 0; font-size: 11px; }
`

    // ── client plugin ───────────────────────────────────────────────────────
    function installStyles() {
      const style = document.createElement('style')
      style.setAttribute('data-plugin', NS)
      style.textContent = STYLE_TEXT
      document.head.append(style)
      return () => {
        style.remove()
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale ?? (typeof ctx.get === 'function' ? ctx.get('locale') : undefined)
        if (locale !== undefined && typeof locale.register === 'function') {
          ctx.effect(() => {
            try {
              return locale.register(NS, DICTS)
            } catch (error) {
              console.warn('[workspace-categories] dictionaries not registered:', error instanceof Error ? error.message : error)
              return undefined
            }
          }, 'workspace-categories: dictionaries')
        }
        if (locale !== undefined && typeof locale.subscribe === 'function') {
          ctx.effect(() => locale.subscribe(() => {
            window.dispatchEvent(new CustomEvent(STATE_EVENT))
          }), 'workspace-categories: locale refresh')
        }
        const t = (key) => {
          if (locale !== undefined && typeof locale.bind === 'function') {
            return makeT(locale.bind(NS), locale)(key)
          }
          return makeT(undefined, undefined)(key)
        }

        ctx.effect(() => installStyles(), 'workspace-categories: styles')

        ctx.effect(() => {
          const handler = () => void store.refresh()
          window.addEventListener('focus', handler)
          store.refresh()
          return () => {
            window.removeEventListener('focus', handler)
          }
        }, 'workspace-categories: state sync')

        const MainPage = (props) => h(WorkspaceCategoriesPage, {
          ...props,
          t,
          onBack: () => {
            const layout = ctx.get('layout')
            if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel(null)
          },
        })

        const SettingsPage = (props) => h(WorkspaceCategoriesPage, { ...props, t })

        ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
          name: 'sidebar.session.row.trailing',
          id: 'workspace-categories',
          order: 20,
        }, CategoryDot))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'workspace-categories',
        }, MainPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'workspace-categories',
          order: 30,
          label: () => t('meta.title'),
        }, PanelIcon))

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'workspace-categories',
          order: 22,
          label: () => t('meta.title'),
        }, SettingsPage))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'workspace-categories',
        }, PanelIcon))
      },
    }
  },
})
