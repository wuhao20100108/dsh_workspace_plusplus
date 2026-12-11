/**
 * Host half of the workspace-categories bundle: registers the HTTP routes used
 * by the browser half. Client UI (sidebar dot, main page, settings page) lives
 * in ./client.js.
 */
import { registerRoutes } from './routes.js'

export const inject = ['webServer']

export function apply(ctx) {
  ctx.effect(
    () => registerRoutes(ctx.webServer),
    'workspace-categories: http routes',
  )
}
