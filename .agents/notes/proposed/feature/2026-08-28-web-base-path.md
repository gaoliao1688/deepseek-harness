# Agent Note: Configurable Web base path

Status: proposed

English | [中文](2026-08-28-web-base-path.zh.md)

## Problem

The Web application assumes it owns the serving authority's root: static assets, HTTP RPC, and WebSocket downlinks use root-relative paths such as `/api`. A reverse proxy therefore cannot mount it below `/ds/` when another application already owns `/api/`; proxying only the page produces a UI whose requests reach the wrong backend.

The Web API can drive agents with shell and filesystem access. A remote deployment also needs an authentication layer in front of the existing browser-trust checks, which defend against cross-site requests and DNS rebinding but do not authenticate an operator.

## Proposal

Add one normalized Web `basePath` deployment option. The empty value remains the default and preserves root-mounted behavior. A non-empty value must begin with `/`, must not end with `/`, and must consist of URL pathname segments; invalid values fail during startup before the server registers routes.

The `dsh web` command accepts `--base-path <path>` and publishes the resolved value through `webStartup`. The Web bundle passes the same value to every owner that constructs or registers a browser URL. No plugin reads deployment state implicitly or applies its own fallback.

The Host serves the application beneath that prefix:

- `/ds` redirects to `/ds/` while retaining the query string.
- HTML, static assets, module bundles, and reload resources remain beneath `/ds/`.
- HTTP RPC uses `/ds/api`; WebSocket downlinks use `/ds/api/events.mux` and `/ds/api/events.host`.
- The boot payload exposes the normalized prefix, and the browser carrier resolves HTTP and WebSocket URLs from it instead of a root-relative constant.
- Route registration and presentation helpers derive paths from the same resolved value. The default empty prefix continues to produce the existing `/api` paths and canonical root URL.

The production deployment keeps Harness bound to `127.0.0.1:3080`. Nginx authenticates `/ds` and `/ds/`, then proxies the original `/ds/*` URI with WebSocket upgrade headers and the public `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` values. Harness starts with `--no-open --base-path /ds --trusted-host k3s.broad100.cn`. The authentication secret and service environment stay outside the repository.

The existing loopback-only RPC methods remain loopback-only. Authenticating through Nginx does not make credential, settings, native-dialog, or agent-preset authoring methods remotely callable; relaxing those checks requires a separate application-owned authentication design.

## Verification

Package tests cover path normalization, rejection of malformed values, default-root compatibility, prefixed HTTP routing, WebSocket upgrades, boot metadata, and browser URL construction. A real Loader composition starts the Web application with `/ds`, loads the prefixed page and assets, completes the connection handshake, and proves that an unprefixed `/api` request is not claimed by Harness.

A keyless runnable example and snapshot cover the user-visible prefixed URL. The deployment check requests `/ds`, `/ds/`, a static asset, an RPC endpoint, and both WebSocket paths through HTTPS; it also confirms that the existing root `/api/` route still reaches its current backend. Nginx syntax validation must pass before reload, and the service must answer on loopback before the public route is enabled.

## Alternatives considered

**Use a dedicated subdomain.** Root-mounting at `https://ds.k3s.broad100.cn/` avoids product changes, but it requires DNS and certificate coverage and does not provide the requested URL.

**Use a dedicated HTTPS port.** A separate virtual server is the smallest host-only change, but it expands the firewall surface and does not provide the requested URL.

**Rewrite paths only in Nginx.** Response rewriting cannot reliably cover JavaScript-constructed HTTP and WebSocket URLs, and routing root `/api` by `Referer` or similar request metadata is ambiguous and security-sensitive. The application must own its URL prefix.

## Acceptance criteria

- `dsh web --base-path /ds` serves a functional application entirely below `/ds/`, while the default invocation retains the current root paths.
- Invalid base paths fail before listening or registering routes.
- Existing root routes on a shared authority remain unchanged and unclaimed by the prefixed Harness process.
- The public deployment requires authentication, keeps port 3080 loopback-only, and accepts the declared public authority without weakening loopback-only RPC restrictions.
- Focused package tests, the real-composition test, the keyless snapshot, documentation checks, typecheck, lint, build, and built CLI smoke pass for the changed paths.

## Risks

A missed root-relative URL can make one browser feature fail only after initial load. Centralized prefix resolution, browser-level connection coverage, and an unprefixed-route negative assertion reduce that risk.

Proxy authentication protects the deployed entry but is not part of the Harness process. Directly exposing port 3080 or omitting the Nginx authentication stanza would expose remote command execution, so the deployment fails closed until both the loopback listener and authenticated proxy are verified.

The new option expands the Web package configuration and test matrix. It does not add compatibility aliases or infer a prefix from forwarding headers.
