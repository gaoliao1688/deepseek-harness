# Agent Note: Configurable Web base path

Status: implemented

English | [中文](2026-08-28-web-base-path.zh.md)

## Problem

The Web application assumes it owns the serving authority's root: static assets, HTTP RPC, and WebSocket downlinks use root-relative paths such as `/api`. A reverse proxy therefore cannot mount it below `/ds/` when another application already owns `/api/`; proxying only the page produces a UI whose requests reach the wrong backend.

The Web API can drive agents with shell and filesystem access. A remote deployment therefore needs both Harness browser authentication and a separate reverse-proxy credential check. Host and Origin checks defend against cross-site requests and DNS rebinding but do not authenticate an operator.

## Decision

Add one normalized Web `basePath` deployment option. The empty value remains the default and preserves root-mounted behavior. A non-empty value must begin with `/`, must not end with `/`, and must consist of URL pathname segments; invalid values fail during startup before the server registers routes.

The `dsh web` command accepts `--base-path <path>` and publishes the resolved value through `webStartup`. The Web bundle passes the same value to every owner that constructs or registers a browser URL. No plugin reads deployment state implicitly or applies its own fallback.

The Host serves the application beneath that prefix:

- `/ds` redirects to `/ds/` while retaining the query string.
- HTML, static assets, module bundles, and reload resources remain beneath `/ds/`.
- HTTP RPC and authenticated raw downloads use `/ds/api`; Gateway Remote streams use `/ds/api/remote.mux`.
- The boot payload exposes the normalized prefix, and the Connection and Gateway browser carriers resolve HTTP and WebSocket URLs from it instead of root-relative constants.
- Route registration and presentation helpers derive paths from the same resolved value. The default empty prefix continues to produce the existing `/api` paths and canonical root URL.

The deployment design keeps Harness bound to loopback. An authenticated reverse proxy retains the original prefixed URI, forwards WebSocket upgrades, and supplies the public authority through the existing trust configuration. Authentication secrets and service environment remain outside the repository.

Harness authentication remains authoritative behind the reverse proxy. The process token is accepted only on `GET /ds/`; it establishes an authority-bound signed cookie scoped to `/ds/` and redirects to the clean serving root. Every Host RPC method and WebSocket stream requires that browser session, with no method-specific loopback tier. A trusted request without the cookie receives 401, while an untrusted authority or cross-site request receives 403.

## Verification

Package tests cover path normalization, rejection of malformed values, default-root compatibility, prefixed HTTP routing, WebSocket upgrades, boot metadata, browser URL construction, and the authority-bound browser session. A real Loader composition starts the Web application with `/ds`, loads the prefixed page and assets, completes the connection handshake, and proves that an unprefixed `/api` request is not claimed by Harness.

A keyless built-CLI expected-output test covers the user-visible prefixed URL. Assembled browser tests load `/ds/`, observe a prefixed plugin bundle, complete `session/list`, open the Gateway Remote stream, download a Session log through `/ds/api/session.export`, and confirm that an unprefixed `/api` request receives 404. Deployment verification remains outside this repository decision and must validate both authentication layers before public use.

## Alternatives considered

**Use a dedicated subdomain.** Root-mounting at `https://ds.k3s.broad100.cn/` avoids product changes, but it requires DNS and certificate coverage and does not provide the requested URL.

**Use a dedicated HTTPS port.** A separate virtual server is the smallest host-only change, but it expands the firewall surface and does not provide the requested URL.

**Rewrite paths only in Nginx.** Response rewriting cannot reliably cover JavaScript-constructed HTTP and WebSocket URLs, and routing root `/api` by `Referer` or similar request metadata is ambiguous and security-sensitive. The application must own its URL prefix.

## Consequences

The option expands the Web configuration and test matrix. Centralized prefix resolution, relative shell and PWA resources, browser-level connection coverage, and an unprefixed-route negative assertion keep the supported paths explicit.

Reverse-proxy authentication protects the public entry but does not replace the Harness browser session. Directly exposing the listener, omitting proxy authentication, or bypassing the process-token exchange can expose remote command execution, so deployment remains closed until the loopback listener, both authentication layers, and the proxy are verified.

The application does not add compatibility aliases or infer a prefix from forwarding headers. Deployments must configure the same explicit prefix at the application and proxy.
