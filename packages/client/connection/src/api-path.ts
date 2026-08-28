/**
 * The /api URL prefix — single source for both halves of the web transport.
 * The node half registers this prefix on the web server.
 */

/** Route prefix owning every api request (`/api` and `/api/<anything>`). */
export const API_PATH = '/api'

/**
 * Prefix one logical Connection path with the validated serving base path.
 *
 * @param basePath - Validated serving prefix, or the empty root prefix.
 * @param path - Logical Connection path beginning with `/`.
 * @returns The physical path exposed by the web server.
 */
export function connectionPath(basePath: string, path: string): string {
  return `${basePath}${path}`
}
