# `@deepseek-ai/dsh-host-frontend-static`

English | [中文](README.zh.md)

SPA dist server for the Web shell: a function plugin configured with `{distIndex, basePath}`. `basePath` must equal the [webserver](../webserver/README.md) serving prefix. An empty prefix claims the webserver's single fallback seat and preserves root serving. A non-empty prefix registers scoped routes instead: the exact prefix redirects permanently with HTTP 308 to its trailing-slash form while preserving the query, and the prefix route serves only its index and assets; `/` and unrelated paths such as `/api` remain 404.

While `distIndex` is readable, the scoped dist root and configured index path render `index.html` with HTTP 200; other existing files are served directly. An absent or non-file target inside the dist root, including a missing configured index, returns an empty 404; traversal outside the dist root returns 403, unknown extensions ship as `application/octet-stream`, and non-GET/HEAD requests in the owned path return 405. Every successful index response is rendered through the webserver's `renderIndex` — structured injection rows first, then the raw index taps — which is how the boot manifest reaches the page. `distIndex` is an assembly fact of the composing application: [`dsh-web-app`](../../bundle/web-app/README.md) resolves it through the frontend package's exports and mounts this plugin; a deployment never hardcodes it.

All registrations are effect-scoped. In root mode the fallback seat is single-owner, so a second claim throws; disposing the plugin's fiber releases the fallback or scoped routes.

## Model Experience

None, as the package serves browser assets; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **The starter MIME table is minimal** — it covers the Vite-emitted asset set plus the shipped PWA manifest; other extensions fall back to `application/octet-stream` until an asset class actually ships.
- **Pathname routing is explicit** — the current client enters through the root or configured index path and has no History API pathname routes. Adding one requires an explicit server rule and real-composition coverage rather than a broad fallback for every miss.
