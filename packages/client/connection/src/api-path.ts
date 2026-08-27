/**
 * The /api URL prefix — single source for both halves of the web transport.
 * The node half registers this prefix on the web server; both halves share the
 * event paths below for the browser WebSocket downlinks.
 */

/** Route prefix owning every api request (`/api` and `/api/<anything>`). */
export const API_PATH = '/api'

/**
 * Resolve the API prefix beneath an already-validated serving base path.
 * @param basePath - Empty or slash-prefixed serving path without a trailing slash.
 * @returns The resolved API prefix.
 */
export function apiPath(basePath: string): string {
  return `${basePath}${API_PATH}`
}

/**
 * Rebase a physical request pathname onto its logical channel prefix.
 * @param request - Request whose headers, body, and signal remain unchanged.
 * @param physicalPath - Registered serving prefix present in the request URL.
 * @param logicalPath - Channel prefix consumed by the logical handler.
 * @returns A request carrying the logical pathname and original request metadata.
 */
export function rebaseRequestPath(request: Request, physicalPath: string, logicalPath: string): Request {
  const url = new URL(request.url)
  url.pathname = `${logicalPath}${url.pathname.slice(physicalPath.length)}`
  return new Request(url, request)
}

/** Browser mux-frame WebSocket pathname. */
export const MUX_EVENTS_PATH = `${API_PATH}/events.mux`

/** Browser host-frame WebSocket pathname. */
export const HOST_EVENTS_PATH = `${API_PATH}/events.host`
