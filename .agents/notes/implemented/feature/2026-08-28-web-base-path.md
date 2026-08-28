# Agent Note: Configurable Web base path

Status: implemented

English | [中文](2026-08-28-web-base-path.zh.md)

## Problem

The Web application assumes it owns the serving authority's root: static assets, HTTP RPC, and WebSocket downlinks use root-relative paths such as `/api`. A reverse proxy therefore cannot mount it below `/ds/` when another application already owns `/api/`; proxying only the page produces a UI whose requests reach the wrong backend.

The Web API can drive agents with shell and filesystem access. A remote deployment also needs an authentication layer in front of the existing browser-trust checks, which defend against cross-site requests and DNS rebinding but do not authenticate an operator.

## Decision

Add one normalized Web `basePath` deployment option. The empty value remains the default and preserves root-mounted behavior. A non-empty value must begin with `/`, must not end with `/`, and must consist of URL pathname segments; invalid values fail during startup before the server registers routes.

The `dsh web` command accepts `--base-path <path>` and publishes the resolved value through `webStartup`. The Web bundle passes the same value to every owner that constructs or registers a browser URL. No plugin reads deployment state implicitly or applies its own fallback.

The Host serves the application beneath that prefix:

- `/ds` redirects to `/ds/` while retaining the query string.
- HTML, static assets, module bundles, and reload resources remain beneath `/ds/`.
- HTTP RPC uses `/ds/api`; WebSocket downlinks use `/ds/api/events.mux` and `/ds/api/events.host`.
- The boot payload exposes the normalized prefix, and the browser carrier resolves HTTP and WebSocket URLs from it instead of a root-relative constant.
- Route registration and presentation helpers derive paths from the same resolved value. The default empty prefix continues to produce the existing `/api` paths and canonical root URL.

The deployment design keeps Harness bound to loopback. An authenticated reverse proxy retains the original prefixed URI, forwards WebSocket upgrades, and supplies the public authority through the existing trust configuration. Authentication secrets and service environment remain outside the repository.

The existing loopback-only RPC methods remain loopback-only. Authenticating through Nginx does not make credential, settings, native-dialog, or agent-preset authoring methods remotely callable; relaxing those checks requires a separate application-owned authentication design.

## Verification

Package tests cover path normalization, rejection of malformed values, default-root compatibility, prefixed HTTP routing, WebSocket upgrades, boot metadata, and browser URL construction. A real Loader composition starts the Web application with `/ds`, loads the prefixed page and assets, completes the connection handshake, and proves that an unprefixed `/api` request is not claimed by Harness.

A keyless built-CLI snapshot covers the user-visible prefixed URL. The assembled browser test loads `/ds/`, observes a prefixed plugin bundle, completes `host.describe`, opens both event sockets, and confirms that an unprefixed `/api` request receives 404. Deployment verification remains outside this repository decision and must validate the authenticated proxy before public use.

## Alternatives considered

**Use a dedicated subdomain.** Root-mounting at `https://ds.k3s.broad100.cn/` avoids product changes, but it requires DNS and certificate coverage and does not provide the requested URL.

**Use a dedicated HTTPS port.** A separate virtual server is the smallest host-only change, but it expands the firewall surface and does not provide the requested URL.

**Rewrite paths only in Nginx.** Response rewriting cannot reliably cover JavaScript-constructed HTTP and WebSocket URLs, and routing root `/api` by `Referer` or similar request metadata is ambiguous and security-sensitive. The application must own its URL prefix.

## Consequences

The option expands the Web configuration and test matrix. Centralized prefix resolution, relative shell and PWA resources, browser-level connection coverage, and an unprefixed-route negative assertion keep the supported paths explicit.

Proxy authentication protects the deployed entry but is not part of the Harness process. Directly exposing the listener or omitting proxy authentication exposes remote command execution, so deployment remains closed until both the loopback listener and authenticated proxy are verified.

The application does not add compatibility aliases or infer a prefix from forwarding headers. Deployments must configure the same explicit prefix at the application and proxy.
