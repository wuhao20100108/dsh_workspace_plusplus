# dsh_workspace++

A DeepSeek Harness bundle plugin that classifies workspaces into color-coded categories.
The plugin list shows it as **dsh_workspace++**; the npm package name stays
`@local/dsh-workspace-categories` because package names cannot contain `+`.

- Every workspace row in the sidebar shows its category as a small color dot.
- A management page assigns workspaces to categories, creates/renames/deletes categories, reorders them, and changes colors.
- Each category can be shown or hidden as a tag (eye button on the category row), and **Show all tags / Hide all tags** toggles every category at once; hidden tags disappear from the sidebar dots without changing assignments.
- Each category can also **hide its workspaces inside the sidebar** (sidebar button on the category row), removing those workspace groups and their session rows from the native list; **Show all workspaces / Hide all workspaces** toggles every category at once. Hidden workspaces stay assigned and reappear instantly when shown.
- The page is reachable from the sidebar footer (panel button) and from **Settings → Workspace Categories**.

State is stored on the host in `$DSH_HOME/workspace-categories/data.json`
(`~/.dsh` by default) and exposed through two local HTTP routes:

| route | method | purpose |
| --- | --- | --- |
| `/api/workspace-categories/state` | GET | read categories + workspace assignments |
| `/api/workspace-categories/mutate` | POST | apply one action (`addCategory`, `updateCategory`, `deleteCategory`, `moveCategory`, `assign`, `setHidden`, `setAllHidden`, `setSidebarHidden`, `setAllSidebarHidden`) |

Mutations require a loopback peer and the `x-workspace-categories: 1` header.

## Install

```sh
dsh plugin install /path/to/this/folder
```

or through the Plugin Manager (install bundle from a local path). After installing,
refresh the Web GUI page once so the client half is loaded.

## Development

The plugin is plain ESM, no build step:

- `index.js` — host plugin entry, registers the HTTP routes on `webServer`.
- `store.js` — persistence and validation of categories/assignments.
- `routes.js` — HTTP handlers.
- `client.js` — browser half; registers the sidebar dot, main page, and settings page.
- `locale/*.json` — plugin-store metadata.

## Notes

- Categories and assignments are global to the profile, independent of the active theme.
- Workspace identity is the workspace id; reordering categories does not affect assignments.
- Deleting a category makes its workspaces uncategorized (no dangling assignments).
- The sidebar's native **视图选项** popover (grouping / order / session filter) belongs to
  `@deepseek-ai/dsh-client-ui-workspace` inside the app asar and exposes no slot, so a plugin
  cannot add entries there. Tag visibility therefore lives on the plugin's own page, which the
  sidebar panel button opens.
- "Hide workspaces in the sidebar" works by writing one scoped `<style>` element: the native
  list renders each row with `data-row-key="workspace:<id>"` / `session:<id>` and offers no
  filter hook, so hidden categories hide their workspace rows, overflow rows and session rows
  with `display:none`. This is a best-effort integration, not an official API: a future DSH
  release can rename those row keys, and the sidebar's "show N more sessions" counter still
  counts hidden sessions. Assignments are untouched and nothing outside the list is hidden.
