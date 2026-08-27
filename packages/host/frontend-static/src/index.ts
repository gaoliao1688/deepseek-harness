/**
 * @deepseek-ai/dsh-host-frontend-static — SPA dist server over the webserver
 * static routes: an empty base path uses the fallback seat, while a non-empty
 * base path owns only exact redirect and prefix routes. A readable index
 * renders at the dist root and configured index path; missing paths return
 * 404, traversal outside the dist root is 403,
 * unknown extensions ship as octet-stream, and non-GET/HEAD is 405. Every
 * index response runs through the webserver's index render (structured
 * injection rows, then raw taps). The dist location is workspace knowledge of
 * the composing application, so `distIndex` is typically supplied through a
 * `!!js` expression, never hardcoded by a deployment.
 * @module @deepseek-ai/dsh-host-frontend-static
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { assertWebBasePath } from '@deepseek-ai/dsh-host-webserver'

/** Stable Cordis plugin name. */
export const name = 'frontend-static'

/** Service required before the fallback seat can be claimed. */
export const inject = ['webServer']

/** Plugin config: the dist anchor and serving path. */
export interface Config {
  /** Absolute path of index.html inside the dist root. */
  distIndex: string
  /** URL path prefix shared with the webserver. */
  basePath: string
}

export const Config: z<Config> = z.object({
  distIndex: z.string().required(),
  basePath: z.string().default(''),
})

const HTML_MIME = 'text/html; charset=utf-8'

const MIME: Record<string, string> = {
  '.html': HTML_MIME,
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

const STATIC_MISS_CODES: ReadonlySet<string | undefined> = new Set([
  'ENOENT',
  'EISDIR',
  'ENOTDIR',
])

/**
 * Serve one GET/HEAD static request from the dist root.
 * @param pathname - decoded URL pathname of the request.
 * @param res - the node:http response to write.
 * @param distRoot - absolute dist root directory (resolved by the caller).
 * @param distIndex - absolute path of index.html inside distRoot.
 * @param renderIndex - produces the index.html body (structured injection
 * rendering) for the dist root and configured index path.
 */
export async function serveStatic(
  pathname: string, res: ServerResponse, distRoot: string, distIndex: string,
  renderIndex: () => Promise<string>,
): Promise<void> {
  const target = resolve(normalize(join(distRoot, pathname)))
  // Traversal rejection: the target must be distRoot itself (`/`) or stay under
  // it. `sep`, not '/': resolve() emits backslash paths on Windows, where a '/'
  // suffix would reject every legitimate subpath as traversal.
  if (target !== distRoot && !target.startsWith(distRoot + sep)) {
    res.writeHead(403)
    res.end()
    return
  }
  let body: string | Buffer
  let type: string
  try {
    if (target === distRoot || target === distIndex) {
      body = await renderIndex()
      type = HTML_MIME
    } else {
      body = await readFile(target)
      type = MIME[extname(target)] ?? 'application/octet-stream'
    }
  } catch (error) {
    // Only absent or non-file targets are 404; other filesystem failures reach
    // the webserver's request-failure handling.
    if (!STATIC_MISS_CODES.has((error as NodeJS.ErrnoException).code)) throw error
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'content-type': type })
  res.end(body)
}

/**
 * Claim the webserver fallback seat and serve the dist.
 * @param ctx - plugin context carrying the webServer service.
 * @param config - validated {@link Config}.
 * @throws When the configured base path is invalid or differs from the webserver.
 */
export function apply(ctx: Context, config: Config): void {
  const distIndex = config.distIndex
  const basePath = config.basePath
  assertWebBasePath(basePath)
  if (basePath !== ctx.webServer.basePath) {
    throw new Error(`frontend-static: basePath ${JSON.stringify(basePath)} does not match webserver basePath ${JSON.stringify(ctx.webServer.basePath)}`)
  }
  const distRoot = dirname(distIndex)
  const renderIndex = async (): Promise<string> =>
    ctx.webServer.renderIndex(await readFile(distIndex, 'utf8'))
  const serve = async (req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> => {
    // The static owner rejects methods that cannot read a file.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      res.end()
      return
    }
    await serveStatic(decodeURIComponent(pathname), res, distRoot, distIndex, renderIndex)
  }
  if (basePath === '') {
    ctx.effect(() => ctx.webServer.registerFallback(async (req, res) => {
      /* v8 ignore next -- node:http always sets url on server requests */
      const pathname = new URL(req.url ?? '/', 'http://x').pathname
      await serve(req, res, pathname)
    }), 'frontend-static: fallback seat')
    return
  }
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: basePath,
    handler: async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405)
        res.end()
        return
      }
      /* v8 ignore next -- node:http always sets url on server requests */
      const url = new URL(req.url ?? '/', 'http://x')
      res.writeHead(308, { location: `${basePath}/${url.search}` })
      res.end()
    },
  }), 'frontend-static: base redirect')
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: basePath,
    handler: async (req, res) => {
      /* v8 ignore next -- node:http always sets url on server requests */
      const pathname = new URL(req.url ?? '/', 'http://x').pathname.slice(basePath.length)
      await serve(req, res, pathname)
    },
  }), 'frontend-static: scoped static route')
}
