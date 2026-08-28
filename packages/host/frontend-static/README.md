---
description: "SPA dist server for the Web shell: serves one explicit root or path prefix with an authenticated index entry and traversal rejection."
kind: "package-reference"
---

# @deepseek-ai/dsh-host-frontend-static

English | [中文](README.zh.md)

## Summary

Browsers get the built Web shell from `dsh-host-frontend-static` at one explicit serving root. Its `basePath` must equal the [webserver](../webserver/README.md) value: an empty path claims the fallback seat and preserves root serving, while a non-empty path registers only its exact redirect and prefix route. Only the scoped dist root and index path render `index.html` (HTTP 200); other existing files are served directly, an absent or non-file target returns an empty 404, traversal outside the dist root is 403, unknown extensions ship as `application/octet-stream`, and non-GET/HEAD inside the owned path is 405. Every successful index response passes browser authentication and the webserver's `renderIndex`. All registrations are effect-scoped and released when the plugin unloads.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Compose this plugin in a browser-facing host that serves the built Web shell. Configure where the built frontend's `index.html` lives and the same serving path as the webserver.

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-host-frontend-static'
  config:
    distIndex: /absolute/path/to/dist/index.html
    basePath: /ds
```

`distIndex` is an assembly fact of the composing application: [`dsh-web-app`](../../bundle/web-app/README.md) resolves it through the frontend package's exports and mounts this plugin; a deployment never hardcodes it.

`basePath` defaults to the empty string and must equal `ctx.webServer.basePath`; a mismatch fails plugin activation. With a non-empty value, the exact path redirects with HTTP 308 to its trailing-slash form and preserves the query, while only the prefix below it serves index responses and assets. The site root and unrelated paths remain unclaimed.

### What the server enforces

Requests are mapped from the configured serving path to the dist root (the directory containing `distIndex`). The scoped root and index path render `index.html` with HTTP 200; any other existing file is served directly with its MIME type, and unknown extensions ship as `application/octet-stream`. A path that resolves outside the root is rejected with 403, so a crafted path cannot read files above the dist. An absent or non-file target inside the dist root — a missing file, a directory, or a missing configured index — returns an empty 404. Non-GET/HEAD requests inside the owned path are answered 405. Every successful index response is rendered through the webserver's `renderIndex` and receives a `<base>` element pointing at the serving root, so boot inputs and relative asset URLs stay under that root.

Scoped-root and configured-index responses call `ctx.connection.authorizeIndex` before reading HTML. A valid process token receives a 303 redirect back to that serving root plus the persistent browser cookie; an existing valid cookie serves the index; every other index request receives the Connection-owned 401 response. Non-index files remain public static assets. Connection owns the token, cookie, expiry, and signing-record semantics.

### Observable failures

Traversal returns 403 rather than an error page. An absent or non-file target inside the dist root returns an empty 404, so a stale link or a mistyped pathname is an explicit failure rather than a silent SPA fallback. In root mode, claiming the seat twice throws. In prefixed mode, route collisions throw. After this plugin's fiber is disposed, its fallback or scoped routes no longer answer requests.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design concept

The package is one function plugin around `serveStatic`: `apply` validates the shared serving path, resolves the dist root from `distIndex`, and builds a `renderIndex` closure that runs `ctx.webServer.renderIndex` over the raw `index.html` before inserting the serving-root `<base>` element. An empty path registers the fallback handler; a non-empty path registers the exact trailing-slash redirect and prefix handler. Each registration belongs to the plugin's effect scope.

### The traversal fence

`serveStatic` normalizes the requested pathname and joins it to the dist root, then requires the target to be the root itself or stay under it. The check uses `sep` rather than `/` because `resolve()` emits backslash paths on Windows, where a `/` suffix would reject every legitimate subpath as traversal.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `serveStatic` and `apply`: scoped route registration, traversal rejection, index rendering, MIME table |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these when the serving contract is not enough: the route registry contract, then the composition that resolves the dist and the subsystem reference.

- [Webserver](../webserver/README.md) — the fallback and named routes this plugin registers and the index taps it runs.
- [dsh-web-app bundle](../../bundle/web-app/README.md) — the application that resolves `distIndex` and mounts this plugin.
- [HTTP server subsystem](../../../docs/subsystems/web-server.md) — how static registrations fit the route tables.
- [Generated configuration catalog](../../../docs/config-catalog.md#deepseek-aidsh-host-frontend-static) — every accepted config field and its source declaration.

-----

<a id="model-experience"></a>
## Model Experience

None, as the SPA dist server answers browser asset requests and registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define when a served asset class is not yet covered. They are current package constraints, not a task backlog.

- **The starter MIME table is minimal** — it covers the Vite-emitted asset set plus the shipped PWA manifest; other extensions fall back to `application/octet-stream` until an asset class ships.
- **Pathname routing is explicit** — the client enters through the configured serving root or index path and has no History API pathname routes. Adding one requires an explicit server rule and real-composition coverage rather than a broad fallback for every miss.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
