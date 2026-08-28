# Web base path implementation plan

English | [中文](2026-08-28-web-base-path.zh.md)

> **For the implementing AI agent:** Required sub-skill: use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to execute this plan task by task. Track progress with the checkboxes below.

**Goal:** Serve a fully functional DeepSeek Harness Web application at `https://k3s.broad100.cn/ds/` without taking over the authority's existing root routes.

**Architecture:** `@deepseek-ai/dsh-host-webserver` validates one deployment `basePath` and exposes a pure pathname join operation. Route and URL owners consume that value explicitly: static serving scopes the SPA, the module graph carries prefixed bundle URLs plus the prefix, and connection/HMR browser clients use the parsed boot manifest. Nginx authenticates the public prefix and proxies it to a loopback-only Harness process.

**Technology:** TypeScript, Cordis, Schemastery, node:http, Vitest, Loader real-composition tests, keyless snapshots, Nginx, systemd.

---

## File structure

- `packages/host/webserver/src/index.ts` owns base-path validation, the resolved service value, and pure prefix joining.
- `packages/host/webserver/tests/webserver.spec.ts` pins validation and joining without changing route matching semantics.
- `packages/bundle/web-app/src/startup.ts` parses `--base-path`; `cordis.patch.yml` passes the resolved value to the Web server and runtime.
- `packages/bundle/web-app/src/index.ts` includes the prefix in canonical URLs and passes it to static serving.
- `packages/host/frontend-static/src/index.ts` scopes SPA serving to the configured prefix and redirects the slashless entry.
- `packages/client/modules/src/index.ts` emits prefixed bundle URLs and the prefix in `window.__DSH_BOOT__`; `src/client/manifest.ts` validates and exposes it.
- `packages/client/hmr/src/client/index.ts` builds the EventSource URL from `ctx.modules.manifest.basePath`.
- `packages/client/connection/src/index.ts` registers prefixed HTTP and upgrade routes; `src/client/index.ts`, `web-api-client.ts`, and `rpc.ts` construct browser URLs from the parsed manifest prefix.
- Package tests beside those owners cover default-root compatibility and `/ds` behavior.
- `apps/web/tests/` gains one real assembled prefixed deployment test and one keyless user-visible snapshot.
- Affected English and Chinese READMEs document the option and limits; the approved Agent Note moves from `proposed/feature` to `implemented/feature` after verification.
- Host-only deployment files are `/etc/systemd/system/deepseek-harness-web.service`, `/etc/nginx/snippets/tvbridge_locations.conf`, and `/etc/nginx/dsh.htpasswd`; none enters git.

### Task 1: Add the Web server base-path primitive

**Files:**

- Modify: `packages/host/webserver/src/index.ts`
- Modify: `packages/host/webserver/tests/webserver.spec.ts`
- Modify: `packages/host/webserver/README.md`
- Modify: `packages/host/webserver/README.zh.md`

- [ ] **Step 1: Write failing validation and joining tests**

Add table-driven tests that construct `WebServer` with `basePath: ''` and `basePath: '/ds'`, assert `server.basePath`, and assert `server.path('/api')` returns `/api` and `/ds/api` respectively. Add rejection cases for `ds`, `/ds/`, `/`, query or fragment characters, duplicate slashes, dot segments, and percent-encoded separators.

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `pnpm exec vitest run packages/host/webserver/tests/webserver.spec.ts`

Expected: FAIL because `Config.basePath`, `WebServer.basePath`, and `WebServer.path()` do not exist.

- [ ] **Step 3: Implement the smallest validated primitive**

Add `basePath: string` to `Config`, default it to `''`, validate it before listening, expose a readonly getter, and join only already-absolute application paths:

```text
export function assertWebBasePath(value: string): void {
  if (value === '') return
  const segments = value.startsWith('/') ? value.slice(1).split('/') : []
  if (segments.length === 0
    || segments.some(segment => segment === '' || segment === '.' || segment === '..' || !/^[A-Za-z0-9._~-]+$/.test(segment))) {
    throw new Error(`webserver: basePath ${JSON.stringify(value)} must be empty or slash-prefixed URL path segments without a trailing slash`)
  }
}

get basePath(): string {
  return this.config.basePath
}

path(pathname: string): string {
  if (!pathname.startsWith('/')) throw new Error(`webserver: route path ${JSON.stringify(pathname)} must be absolute`)
  return `${this.basePath}${pathname}`
}
```

Keep route matching unchanged; each route owner must call `webServer.path()` explicitly.

- [ ] **Step 4: Run focused tests and update paired READMEs**

Run: `pnpm exec vitest run packages/host/webserver/tests/webserver.spec.ts`

Expected: PASS. Document `basePath`, `basePath`, and `path()` as serving-path configuration, not forwarded-header inference; re-record the README pair with `pnpm run verify-translation-pairing --write packages/host/webserver/README.md`.

- [ ] **Step 5: Commit**

```bash
git add packages/host/webserver/src/index.ts packages/host/webserver/tests/webserver.spec.ts packages/host/webserver/README.md packages/host/webserver/README.zh.md packages/host/webserver/README.i18n.yaml
git commit -m "feat(webserver): add serving base path"
```

### Task 2: Wire the command line and canonical Web URL

**Files:**

- Modify: `packages/bundle/web-app/src/startup.ts`
- Modify: `packages/bundle/web-app/tests/startup.spec.ts`
- Modify: `packages/bundle/web-app/src/index.ts`
- Modify: `packages/bundle/web-app/tests/web-app.spec.ts`
- Modify: `packages/bundle/web-app/tests/browser-open.spec.ts`
- Modify: `packages/bundle/web-app/cordis.patch.yml`

- [ ] **Step 1: Write failing startup and URL tests**

Assert that `--base-path /ds` publishes `basePath: '/ds'`, the default publishes `basePath: ''`, malformed input exits nonzero without providing `webStartup`, and canonical URLs become `http://127.0.0.1:<port>/ds/`. Pin the printed URL, `DSH_WEB_URL`, prompt text, and browser handoff URL.

- [ ] **Step 2: Run the focused tests and confirm RED**

Run: `pnpm exec vitest run packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts`

Expected: FAIL because the flag and prefixed canonical URL are absent.

- [ ] **Step 3: Implement CLI parsing and explicit composition plumbing**

Extend `WebStartupValues` and `WebOptions` with `basePath`, add `.option('--base-path <path>', 'serve the Web UI below this URL path')`, validate with `assertWebBasePath`, and always publish the normalized string. In `cordis.patch.yml`, pass it to the `webserver` and `web-runtime` rows:

```text
basePath: !!js ctx.webStartup.basePath
```

Extend Web runtime `Config` and `WebRuntimeValues` with `basePath`. Build the canonical URL as `http://127.0.0.1:<port><basePath>/`, including the trailing slash for both root and prefixed deployments.

- [ ] **Step 4: Run focused tests and commit**

Run: `pnpm exec vitest run packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts`

Expected: PASS.

```bash
git add packages/bundle/web-app/src/startup.ts packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/src/index.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts packages/bundle/web-app/cordis.patch.yml
git commit -m "feat(web): configure the serving base path"
```

### Task 3: Scope static SPA serving to the prefix

**Files:**

- Modify: `packages/host/frontend-static/src/index.ts`
- Modify: `packages/host/frontend-static/tests/frontend-static.spec.ts`
- Modify: `packages/host/frontend-static/README.md`
- Modify: `packages/host/frontend-static/README.zh.md`
- Modify: `packages/bundle/web-app/src/index.ts`

- [ ] **Step 1: Write a failing real-composition static-serving test**

Boot WebServer plus frontend-static with `basePath: '/ds'`. Assert `GET /ds` returns 308 with `Location: /ds/`, `GET /ds/` renders the injected index, `GET /ds/favicon.svg` serves the file, traversal remains 403, and `GET /` plus `GET /api` return 404. Retain the existing empty-prefix cases.

- [ ] **Step 2: Run the test and confirm RED**

Run: `pnpm exec vitest run packages/host/frontend-static/tests/frontend-static.spec.ts`

Expected: FAIL because frontend-static currently claims the global fallback.

- [ ] **Step 3: Implement prefix-scoped static routes**

Add required `basePath` config. For `''`, retain the fallback registration. For a non-empty prefix, register one exact redirect and one prefix route; decode and remove exactly the configured prefix before passing the pathname to `serveStatic`. Preserve the query string on the 308 redirect and let longer named routes such as `/ds/api` win through existing longest-prefix matching.

- [ ] **Step 4: Pass the runtime prefix and verify**

Mount `FrontendStatic` from Web runtime with `{ distIndex, basePath: config.basePath }`. Run `pnpm exec vitest run packages/host/frontend-static/tests/frontend-static.spec.ts packages/bundle/web-app/tests/web-app.spec.ts`; expect PASS. Update both READMEs and re-record their pairs.

- [ ] **Step 5: Commit**

```bash
git add packages/host/frontend-static packages/bundle/web-app/src/index.ts packages/bundle/web-app/tests/web-app.spec.ts
git commit -m "feat(web): scope static serving to the base path"
```

### Task 4: Carry the prefix through module loading and HMR

**Files:**

- Modify: `packages/client/modules/src/client/manifest.ts`
- Modify: `packages/client/modules/src/index.ts`
- Modify: `packages/client/modules/tests/node-half.client.spec.ts`
- Modify: `packages/client/modules/tests/loader.client.spec.ts`
- Modify: `packages/client/hmr/src/client/index.ts`
- Modify: `packages/client/hmr/tests/node-half.client.spec.ts`
- Modify: `packages/client/modules/README.md`
- Modify: `packages/client/modules/README.zh.md`
- Modify: `packages/client/hmr/README.md`
- Modify: `packages/client/hmr/README.zh.md`

- [ ] **Step 1: Write failing boot-manifest and HMR tests**

Require every `WebBootGraph` to carry a string `basePath`, reject a missing or malformed field at the wire parser, and expect `/ds/plugins/<id>/client.js` in generated graph rows and parser preloads. In the browser HMR test, provide `ctx.modules.manifest.basePath = '/ds'` and expect `new EventSource('/ds/plugins/events')`.

- [ ] **Step 2: Run the focused tests and confirm RED**

Run: `pnpm exec vitest run packages/client/modules/tests/node-half.client.spec.ts packages/client/modules/tests/loader.client.spec.ts packages/client/hmr/tests/node-half.client.spec.ts`

Expected: FAIL on the absent manifest field and root-relative URLs.

- [ ] **Step 3: Implement host graph and browser consumption**

Add `basePath` to `WebBootGraph` and `BootManifest`. Compose graph rows with `ctx.webServer.path('/plugins/...')`, include `ctx.webServer.basePath` in the graph and its revision input, and register the Host bundle route at `ctx.webServer.path('/plugins')`. Register the HMR Host endpoint through `webServer.path(EVENTS_ENDPOINT)` and construct the browser EventSource with `${ctx.modules.manifest.basePath}${EVENTS_ENDPOINT}`.

- [ ] **Step 4: Verify, document, and commit**

Run the three focused test files and expect PASS. Update and re-record both package README pairs.

```bash
git add packages/client/modules packages/client/hmr
git commit -m "feat(web): prefix module and HMR transports"
```

### Task 5: Prefix HTTP RPC and Gateway WebSocket transports

**Files:**

- Modify: `packages/client/connection/package.json`
- Modify: `packages/client/connection/src/index.ts`
- Modify: `packages/client/connection/src/client/index.ts`
- Modify: `packages/client/connection/src/client/rpc.ts`
- Modify: `packages/client/connection/src/browser-auth.ts`
- Modify: `packages/client/connection/tests/node-half.host.spec.ts`
- Modify: `packages/client/connection/tests/client-apply.client.spec.ts`
- Modify: `packages/client/connection/tests/browser-auth.host.spec.ts`
- Modify: `packages/client/connection/README.md`
- Modify: `packages/client/connection/README.zh.md`
- Modify: `packages/api/gateway/src/index.ts`
- Modify: `packages/api/gateway/src/client/stream-client.ts`
- Modify: `packages/api/gateway/tests/gateway-stream.host.spec.ts`
- Modify: `packages/api/gateway/tests/gateway.client.spec.ts`

- [ ] **Step 1: Write failing Host and browser transport tests**

On the Host, assert registered paths `/ds/api`, `/ds/rpc`, and `/ds/api/remote.mux`; send a request whose pathname is `/ds/api/goals/create` and verify endpoint extraction remains `goals/create`. On the browser, provide a modules service whose manifest has `basePath: '/ds'` and assert default fetch and Gateway WebSocket URLs use `/ds/api/...`; retain fixture and transport-override behavior.

- [ ] **Step 2: Run the tests and confirm RED**

Run: `pnpm exec vitest run packages/client/connection/tests/node-half.host.spec.ts packages/client/connection/tests/client-apply.client.spec.ts`

Expected: FAIL because the Host and browser still use root `/api`.

- [ ] **Step 3: Implement explicit prefixed transport paths**

Register the Host Connection route beneath `basePath`, check trust and authentication on the physical request, then rebase it to the logical `/api` path used by existing handlers. Add the modules service to the Client package's declared injection and dependency metadata, and pass `ctx.modules.manifest.basePath` to the default HTTP carrier. Register Gateway's Remote-stream mux through `webServer.path('/api/remote.mux')` and construct its browser URL from the same manifest value. Leave fixture and injected transport overrides untouched. Pass `basePath` to `BrowserAuth` so the token exchange, redirect, and cookie path use the configured serving root.

- [ ] **Step 4: Verify the trust fence**

Add tests proving public `Host: k3s.broad100.cn` plus same-origin HTTPS markers passes when declared in `trustedHosts`, cross-site requests fail with 403, and a trusted request without an authority-bound browser session fails with 401. Prove that a valid signed browser session authenticates every Host RPC method and stream; there is no method-specific loopback tier. Run the focused Connection and Gateway tests and expect PASS.

- [ ] **Step 5: Document and commit**

Update the README pair to describe the physical `<basePath>/api` transport, logical path rebasing, Gateway mux, and unified browser session; re-record it.

```bash
git add packages/client/connection
git commit -m "feat(web): prefix browser API transports"
```

### Task 6: Prove the assembled application and finish repository documentation

**Files:**

- Create: `apps/web/tests/base-path.e2e.ts`
- Create: `apps/cli/tests/web-base-path.expected.e2e.ts`
- Create: `apps/cli/tests/expected/web-base-path/url.expected.txt`
- Modify: `apps/web/tests/scaffold.ts`
- Modify: `packages/bundle/web-app/README.md`
- Modify: `packages/bundle/web-app/README.zh.md`
- Modify: `apps/cli/reference/README.md`
- Modify: `apps/cli/reference/README.zh.md`
- Move and rewrite: `.agents/notes/proposed/feature/2026-08-28-web-base-path.{md,zh.md,i18n.yaml}` to `.agents/notes/implemented/feature/`

- [ ] **Step 1: Add the failing assembled test**

Extend the existing hermetic scaffold to pass `--base-path /ds`. The new test must exchange the process token at `/ds/`, load the clean path, observe at least one `/ds/plugins/` bundle, complete `session/list` over `/ds/api`, open `/ds/api/remote.mux`, and receive 404 from an unprefixed `/api` request to the Harness listener.

- [ ] **Step 2: Run the assembled test and resolve only integration defects**

Run: `pnpm exec vitest run apps/web/tests/base-path.e2e.ts`

Expected after Tasks 1–5: PASS. If it fails, add the smallest owner-local regression test before correcting code.

- [ ] **Step 3: Add the keyless owner-local expected output**

Record the tokenized canonical URL `http://127.0.0.1:<fixture-port>/ds/?token=<process-token>` through the real built CLI fixture, normalize only the OS-assigned port and random process token, and compare it with `apps/cli/tests/expected/web-base-path/url.expected.txt`. This process output has no recorded session and therefore belongs to the owner-local expected-output lane.

Run: `DSH_EXAMPLE_MODE=lib pnpm exec vitest run --config vitest.expected.config.ts apps/cli/tests/web-base-path.expected.e2e.ts`

Expected: PASS without `DEEPSEEK_API_KEY`.

- [ ] **Step 4: Update paired documentation and the Agent Note lifecycle**

Document `--base-path`, its validation, proxy requirement, and the separate reverse-proxy and Harness browser authentications. Rewrite the Agent Note in present tense with `Status: implemented`, `## Decision`, `## Alternatives considered`, and `## Consequences`; remove proposal-only headings. Re-record every changed pair.

- [ ] **Step 5: Run relevant repository checks**

Run:

```bash
pnpm exec vitest run packages/host/webserver/tests/webserver.spec.ts packages/host/frontend-static/tests/frontend-static.spec.ts packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts packages/client/modules/tests/node-half.client.spec.ts packages/client/modules/tests/loader.client.spec.ts packages/client/hmr/tests/node-half.client.spec.ts packages/client/connection/tests/node-half.host.spec.ts packages/client/connection/tests/client-apply.client.spec.ts packages/client/connection/tests/browser-auth.host.spec.ts packages/api/gateway/tests/gateway-stream.host.spec.ts packages/api/gateway/tests/gateway.client.spec.ts
DSH_PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/google-chrome pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/base-path.e2e.ts
DSH_EXAMPLE_MODE=lib pnpm exec vitest run --config vitest.expected.config.ts apps/cli/tests/web-base-path.expected.e2e.ts
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm run doc-sync
git diff --check
```

Expected: every command exits 0. Do not substitute `pnpm run test` for the listed focused tests or `test:coverage` unless a failure proves the change is repository-wide.

- [ ] **Step 6: Commit**

```bash
git add apps/web/tests/base-path.e2e.ts apps/web/tests/scaffold.ts apps/cli/tests/web-base-path.expected.e2e.ts apps/cli/tests/expected/web-base-path/url.expected.txt packages/bundle/web-app/README.md packages/bundle/web-app/README.zh.md packages/bundle/web-app/README.i18n.yaml apps/cli/reference/README.md apps/cli/reference/README.zh.md apps/cli/reference/README.i18n.yaml .agents/notes/proposed/feature/2026-08-28-web-base-path.* .agents/notes/implemented/feature/2026-08-28-web-base-path.*
git commit -m "test(web): prove prefixed application serving"
```

### Task 7: Deploy behind authenticated Nginx and verify rollback

**Files outside git:**

- Create: `/etc/systemd/system/deepseek-harness-web.service`
- Create: `/etc/nginx/dsh.htpasswd`
- Modify: `/etc/nginx/snippets/tvbridge_locations.conf`

- [ ] **Step 1: Stop for production authorization**

Show the operator the exact unit, Nginx stanza, resolved `pnpm` executable, service account, working directory, authentication username, and one-time password delivery method. Require explicit approval because the service can execute shell commands and the current checkout owner is `root`; do not default the unit to `User=root`.

- [ ] **Step 2: Build and prove loopback startup before persistence**

Run `pnpm run build`, then start the built CLI in a supervised foreground session with `dsh web --no-open --base-path /ds --trusted-host k3s.broad100.cn`. Capture the printed process-token URL without copying it into chat or shell history, exchange it into a temporary cookie jar, and require the clean `http://127.0.0.1:3080/ds/` path to succeed with that cookie. Require the same clean path without the browser cookie to return 401 and `http://127.0.0.1:3080/api/` to return 404 before writing host configuration.

- [ ] **Step 3: Install the approved service and authentication files**

Write the unit with `WorkingDirectory=/mnt/datadisk0/cryptotrad/deepseek-harness/deepseek-harness/deepseek-harness`, the resolved built CLI command, `Restart=on-failure`, a non-root approved `User`, and no inline secrets. Generate `/etc/nginx/dsh.htpasswd` with mode 640 and deliver the random password once through the operator-approved channel.

- [ ] **Step 4: Add the isolated Nginx locations**

Insert an exact redirect and a prefix location before `location /`:

```text
location = /ds {
    return 308 /ds/$is_args$args;
}

location ^~ /ds/ {
    auth_basic "DeepSeek Harness";
    auth_basic_user_file /etc/nginx/dsh.htpasswd;
    proxy_pass http://127.0.0.1:3080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

- [ ] **Step 5: Validate before enabling traffic**

Run `nginx -t`; expect `syntax is ok` and `test is successful`. Start the Harness unit, verify it is active and answers loopback, then reload Nginx. A failed check stops the rollout without reloading Nginx.

- [ ] **Step 6: Verify public behavior and isolation**

Without reverse-proxy credentials, expect 401 from `/ds/`. With only reverse-proxy credentials, expect Harness to return 401 for the clean serving root. Exchange the process token through the authenticated proxy, then require 200 for the clean page and a static asset, a successful ordinary RPC, and a successful `/ds/api/remote.mux` handshake with the signed browser cookie. Confirm that cross-site or untrusted-authority requests fail, and that the existing `/api/` health behavior and root application response are unchanged.

- [ ] **Step 7: Exercise the rollback procedure**

Rollback removes only the two `/ds` locations, validates and reloads Nginx, then disables and stops `deepseek-harness-web.service`. Preserve the unit and htpasswd as root-readable evidence until the operator authorizes deletion. Verify the original root and `/api/` routes after rollback, then reapply the validated configuration if the rollback drill was only a test.
