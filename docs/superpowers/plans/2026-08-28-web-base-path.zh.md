# Web 基础路径实现计划

[English](2026-08-28-web-base-path.md) | 中文

> **面向执行实现的 AI agent：** 必需子技能：使用 `superpowers:subagent-driven-development`（推荐）或 `superpowers:executing-plans` 逐任务执行本计划。使用下方复选框跟踪进度。

**目标：** 在不占用现有根路径的前提下，通过 `https://k3s.broad100.cn/ds/` 提供完整可用的 DeepSeek Harness Web 应用。

**架构：** `@deepseek-ai/dsh-host-webserver` 验证一个部署 `basePath`，并公开纯路径拼接操作。路由和 URL 的所有者显式消费该值：静态服务限定 SPA 范围，模块图携带带前缀的包 URL 和前缀，连接与 HMR 浏览器客户端使用解析后的启动 manifest（元数据清单）。Nginx 认证公网前缀并把它代理到仅监听回环地址的 Harness 进程。

**技术栈：** TypeScript、Cordis、Schemastery、node:http、Vitest、Loader 真实组合测试、无密钥快照、Nginx、systemd。

---

## 文件结构

- `packages/host/webserver/src/index.ts` 负责基础路径验证、解析后的服务值和纯前缀拼接。
- `packages/host/webserver/tests/webserver.spec.ts` 固定验证与拼接行为，不改变路由匹配语义。
- `packages/bundle/web-app/src/startup.ts` 解析 `--base-path`；`cordis.patch.yml` 把解析值传给 Web 服务器和运行时。
- `packages/bundle/web-app/src/index.ts` 在规范 URL 中包含前缀，并把它传给静态服务。
- `packages/host/frontend-static/src/index.ts` 把 SPA 服务限定到配置前缀，并重定向缺少尾部斜杠的入口。
- `packages/client/modules/src/index.ts` 在 `window.__DSH_BOOT__` 中发出带前缀的包 URL 和前缀；`src/client/manifest.ts` 验证并公开该值。
- `packages/client/hmr/src/client/index.ts` 从 `ctx.modules.manifest.basePath` 构造 EventSource URL。
- `packages/client/connection/src/index.ts` 注册带前缀的 HTTP 和升级路由；`src/client/index.ts`、`web-api-client.ts` 和 `rpc.ts` 从解析后的 manifest 前缀构造浏览器 URL。
- 各所有者旁的包测试覆盖默认根路径兼容性和 `/ds` 行为。
- `apps/web/tests/` 增加一个真实组装的前缀部署测试和一个面向用户的无密钥快照。
- 受影响的中英文 README 记录选项和限制；验证完成后，已批准的 Agent Note 从 `proposed/feature` 移到 `implemented/feature`。
- 仅主机使用的部署文件是 `/etc/systemd/system/deepseek-harness-web.service`、`/etc/nginx/snippets/tvbridge_locations.conf` 和 `/etc/nginx/dsh.htpasswd`；它们都不进入 git。

### 任务 1：增加 Web 服务器基础路径原语

**文件：**

- 修改：`packages/host/webserver/src/index.ts`
- 修改：`packages/host/webserver/tests/webserver.spec.ts`
- 修改：`packages/host/webserver/README.md`
- 修改：`packages/host/webserver/README.zh.md`

- [ ] **步骤 1：编写失败的验证和拼接测试**

增加表驱动测试，使用 `basePath: ''` 和 `basePath: '/ds'` 构造 `WebServer`，断言 `server.basePath`，并断言 `server.path('/api')` 分别返回 `/api` 和 `/ds/api`。增加 `ds`、`/ds/`、`/`、查询或 fragment（片段）字符、重复斜杠、点路径段和百分号编码分隔符的拒绝用例。

- [ ] **步骤 2：运行针对性测试并确认 RED**

运行：`pnpm exec vitest run packages/host/webserver/tests/webserver.spec.ts`

预期：FAIL，因为 `Config.basePath`、`WebServer.basePath` 和 `WebServer.path()` 尚不存在。

- [ ] **步骤 3：实现最小验证原语**

向 `Config` 增加 `basePath: string`，默认值为 `''`，在监听前验证它，公开只读 getter，并且只拼接已经是绝对路径的应用路径：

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

保持路由匹配不变；每个路由所有者必须显式调用 `webServer.path()`。

- [ ] **步骤 4：运行针对性测试并更新双语 README**

运行：`pnpm exec vitest run packages/host/webserver/tests/webserver.spec.ts`

预期：PASS。把 `basePath` 和 `path()` 记录为对外服务路径配置，而不是转发标头推断；使用 `pnpm run verify-translation-pairing --write packages/host/webserver/README.md` 重新记录 README 配对。

- [ ] **步骤 5：Commit**

```bash
git add packages/host/webserver/src/index.ts packages/host/webserver/tests/webserver.spec.ts packages/host/webserver/README.md packages/host/webserver/README.zh.md packages/host/webserver/README.i18n.yaml
git commit -m "feat(webserver): add serving base path"
```

### 任务 2：连接命令行和规范 Web URL

**文件：**

- 修改：`packages/bundle/web-app/src/startup.ts`
- 修改：`packages/bundle/web-app/tests/startup.spec.ts`
- 修改：`packages/bundle/web-app/src/index.ts`
- 修改：`packages/bundle/web-app/tests/web-app.spec.ts`
- 修改：`packages/bundle/web-app/tests/browser-open.spec.ts`
- 修改：`packages/bundle/web-app/cordis.patch.yml`

- [ ] **步骤 1：编写失败的启动和 URL 测试**

断言 `--base-path /ds` 发布 `basePath: '/ds'`，默认值发布 `basePath: ''`，无效输入以非零状态退出且不提供 `webStartup`，规范 URL 变为 `http://127.0.0.1:<port>/ds/`。固定打印 URL、`DSH_WEB_URL`、提示词文本和浏览器交接 URL。

- [ ] **步骤 2：运行针对性测试并确认 RED**

运行：`pnpm exec vitest run packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts`

预期：FAIL，因为缺少该 flag 和带前缀的规范 URL。

- [ ] **步骤 3：实现 CLI 解析和显式组合传递**

使用 `basePath` 扩展 `WebStartupValues` 和 `WebOptions`，增加 `.option('--base-path <path>', 'serve the Web UI below this URL path')`，使用 `assertWebBasePath` 验证，并始终发布规范化字符串。在 `cordis.patch.yml` 中把该值传给 `webserver` 和 `web-runtime` 配置项：

```text
basePath: !!js ctx.webStartup.basePath
```

使用 `basePath` 扩展 Web 运行时 `Config` 和 `WebRuntimeValues`。把规范 URL 构造为 `http://127.0.0.1:<port><basePath>/`，根路径和前缀部署都包含尾部斜杠。

- [ ] **步骤 4：运行针对性测试并提交**

运行：`pnpm exec vitest run packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts`

预期：PASS。

```bash
git add packages/bundle/web-app/src/startup.ts packages/bundle/web-app/tests/startup.spec.ts packages/bundle/web-app/src/index.ts packages/bundle/web-app/tests/web-app.spec.ts packages/bundle/web-app/tests/browser-open.spec.ts packages/bundle/web-app/cordis.patch.yml
git commit -m "feat(web): configure the serving base path"
```

### 任务 3：把 SPA 静态服务限定到前缀

**文件：**

- 修改：`packages/host/frontend-static/src/index.ts`
- 修改：`packages/host/frontend-static/tests/frontend-static.spec.ts`
- 修改：`packages/host/frontend-static/README.md`
- 修改：`packages/host/frontend-static/README.zh.md`
- 修改：`packages/bundle/web-app/src/index.ts`

- [ ] **步骤 1：编写失败的真实组合静态服务测试**

使用 `basePath: '/ds'` 启动 WebServer 和 frontend-static。断言 `GET /ds` 返回 308 和 `Location: /ds/`，`GET /ds/` 渲染注入后的 index，`GET /ds/favicon.svg` 提供文件，路径穿越仍返回 403，`GET /` 和 `GET /api` 返回 404。保留现有空前缀用例。

- [ ] **步骤 2：运行测试并确认 RED**

运行：`pnpm exec vitest run packages/host/frontend-static/tests/frontend-static.spec.ts`

预期：FAIL，因为 frontend-static 当前认领全局 fallback（回退处理器）。

- [ ] **步骤 3：实现前缀限定的静态路由**

增加必需的 `basePath` 配置。对于 `''`，保留 fallback 注册。对于非空前缀，注册一个精确重定向和一个前缀路由；在把路径名交给 `serveStatic` 前，解码并准确移除配置前缀。在 308 重定向中保留查询字符串，并让 `/ds/api` 等更长的具名路由通过现有最长前缀匹配优先命中。

- [ ] **步骤 4：传入运行时前缀并验证**

从 Web 运行时使用 `{ distIndex, basePath: config.basePath }` 挂载 `FrontendStatic`。运行 `pnpm exec vitest run packages/host/frontend-static/tests/frontend-static.spec.ts packages/bundle/web-app/tests/web-app.spec.ts`；预期 PASS。更新两个 README 并重新记录其配对。

- [ ] **步骤 5：Commit**

```bash
git add packages/host/frontend-static packages/bundle/web-app/src/index.ts packages/bundle/web-app/tests/web-app.spec.ts
git commit -m "feat(web): scope static serving to the base path"
```

### 任务 4：通过模块加载和 HMR 传递前缀

**文件：**

- 修改：`packages/client/modules/src/client/manifest.ts`
- 修改：`packages/client/modules/src/index.ts`
- 修改：`packages/client/modules/tests/node-half.client.spec.ts`
- 修改：`packages/client/modules/tests/loader.client.spec.ts`
- 修改：`packages/client/hmr/src/client/index.ts`
- 修改：`packages/client/hmr/tests/node-half.client.spec.ts`
- 修改：`packages/client/modules/README.md`
- 修改：`packages/client/modules/README.zh.md`
- 修改：`packages/client/hmr/README.md`
- 修改：`packages/client/hmr/README.zh.md`

- [ ] **步骤 1：编写失败的启动 manifest 和 HMR 测试**

要求每个 `WebBootGraph` 携带字符串 `basePath`，在协议解析器拒绝缺失或格式错误的字段，并期待生成的图配置项和解析器预加载使用 `/ds/plugins/<id>/client.js`。在浏览器 HMR 测试中提供 `ctx.modules.manifest.basePath = '/ds'`，并期待 `new EventSource('/ds/plugins/events')`。

- [ ] **步骤 2：运行针对性测试并确认 RED**

运行：`pnpm exec vitest run packages/client/modules/tests/node-half.client.spec.ts packages/client/modules/tests/loader.client.spec.ts packages/client/hmr/tests/node-half.client.spec.ts`

预期：FAIL，因为缺少 manifest 字段且 URL 仍为根相对路径。

- [ ] **步骤 3：实现 Host 图和浏览器消费**

向 `WebBootGraph` 和 `BootManifest` 增加 `basePath`。使用 `ctx.webServer.path('/plugins/...')` 组合图配置项，在图及其修订值输入中包含 `ctx.webServer.basePath`，并在 `ctx.webServer.path('/plugins')` 注册 Host 包路由。通过 `webServer.path(EVENTS_ENDPOINT)` 注册 HMR Host 端点，并使用 `${ctx.modules.manifest.basePath}${EVENTS_ENDPOINT}` 构造浏览器 EventSource。

- [ ] **步骤 4：验证、记录并提交**

运行这 3 个针对性测试文件并期待 PASS。更新并重新记录两个包的 README 配对。

```bash
git add packages/client/modules packages/client/hmr
git commit -m "feat(web): prefix module and HMR transports"
```

### 任务 5：为 HTTP RPC 和 Gateway WebSocket 传输增加前缀

**文件：**

- 修改：`packages/client/connection/package.json`
- 修改：`packages/client/connection/src/index.ts`
- 修改：`packages/client/connection/src/client/index.ts`
- 修改：`packages/client/connection/src/client/rpc.ts`
- 修改：`packages/client/connection/src/browser-auth.ts`
- 修改：`packages/client/connection/tests/node-half.host.spec.ts`
- 修改：`packages/client/connection/tests/client-apply.client.spec.ts`
- 修改：`packages/client/connection/tests/browser-auth.host.spec.ts`
- 修改：`packages/client/connection/README.md`
- 修改：`packages/client/connection/README.zh.md`
- 修改：`packages/api/gateway/src/index.ts`
- 修改：`packages/api/gateway/src/client/stream-client.ts`
- 修改：`packages/api/gateway/tests/gateway-stream.host.spec.ts`
- 修改：`packages/api/gateway/tests/gateway.client.spec.ts`

- [ ] **步骤 1：编写失败的 Host 和浏览器传输测试**

在 Host 端断言注册路径 `/ds/api`、`/ds/rpc` 和 `/ds/api/remote.mux`；发送路径名为 `/ds/api/goals/create` 的请求，并验证端点提取结果仍为 `goals/create`。在浏览器端提供 manifest 含 `basePath: '/ds'` 的 modules 服务，并断言默认 fetch 与 Gateway WebSocket URL 使用 `/ds/api/...`；保留 fixture 和传输覆盖行为。

- [ ] **步骤 2：运行测试并确认 RED**

运行：`pnpm exec vitest run packages/client/connection/tests/node-half.host.spec.ts packages/client/connection/tests/client-apply.client.spec.ts`

预期：FAIL，因为 Host 和浏览器仍使用根路径 `/api`。

- [ ] **步骤 3：实现显式带前缀传输路径**

在 `basePath` 下注册 Host Connection 路由，对物理请求检查信任与认证，再把它改写为现有 handler 使用的逻辑 `/api` 路径。把 modules 服务加入 Client 包声明的注入与依赖元数据，并把 `ctx.modules.manifest.basePath` 传给默认 HTTP carrier。通过 `webServer.path('/api/remote.mux')` 注册 Gateway 的 Remote stream mux，并从同一个 manifest 值构造其浏览器 URL。保持 fixture 与注入的 transport override 不变。把 `basePath` 传给 `BrowserAuth`，使 token 交换、重定向和 cookie path 使用已配置的 serving root。

- [ ] **步骤 4：验证信任检查**

增加测试，证明公开的 `Host: k3s.broad100.cn` 配合同源 HTTPS 标记在声明到 `trustedHosts` 后通过，跨站请求返回 403，且可信请求缺少绑定 authority 的浏览器会话时返回 401。证明有效的签名浏览器会话认证每个 Host RPC 方法与 stream；不存在按方法区分的 loopback 层。运行针对性的 Connection 与 Gateway 测试并期待 PASS。

- [ ] **步骤 5：记录并提交**

更新 README 配对，说明物理 `<basePath>/api` 传输、逻辑路径改写、Gateway mux 与统一浏览器会话；重新记录该配对。

```bash
git add packages/client/connection
git commit -m "feat(web): prefix browser API transports"
```

### 任务 6：证明组装应用并完成仓库文档

**文件：**

- 创建：`apps/web/tests/base-path.e2e.ts`
- 创建：`apps/cli/tests/web-base-path.expected.e2e.ts`
- 创建：`apps/cli/tests/expected/web-base-path/url.expected.txt`
- 修改：`apps/web/tests/scaffold.ts`
- 修改：`packages/bundle/web-app/README.md`
- 修改：`packages/bundle/web-app/README.zh.md`
- 修改：`apps/cli/reference/README.md`
- 修改：`apps/cli/reference/README.zh.md`
- 移动并重写：`.agents/notes/proposed/feature/2026-08-28-web-base-path.{md,zh.md,i18n.yaml}` 到 `.agents/notes/implemented/feature/`

- [ ] **步骤 1：增加失败的组装测试**

扩展现有 hermetic（密闭式）scaffold 以传入 `--base-path /ds`。新测试必须在 `/ds/` 交换进程 token、加载干净路径、观察至少一个 `/ds/plugins/` 包、通过 `/ds/api` 完成 `session/list`、打开 `/ds/api/remote.mux`，并且从 Harness 监听器请求无前缀 `/api` 时收到 404。

- [ ] **步骤 2：运行组装测试并仅修复集成缺陷**

运行：`pnpm exec vitest run apps/web/tests/base-path.e2e.ts`

任务 1–5 完成后的预期：PASS。如果失败，在更正代码前先在所属所有者中增加最小回归测试。

- [ ] **步骤 3：增加无密钥 owner-local 预期输出**

通过真实 built CLI fixture 记录带 token 的规范 URL `http://127.0.0.1:<fixture-port>/ds/?token=<process-token>`，只规范化操作系统分配的端口与随机进程 token，并与 `apps/cli/tests/expected/web-base-path/url.expected.txt` 比较。该进程输出没有 recorded session，因此归属于 owner-local 预期输出通道。

运行：`DSH_EXAMPLE_MODE=lib pnpm exec vitest run --config vitest.expected.config.ts apps/cli/tests/web-base-path.expected.e2e.ts`

预期：没有 `DEEPSEEK_API_KEY` 时也 PASS。

- [ ] **步骤 4：更新双语文档和 Agent Note 生命周期**

记录 `--base-path`、其验证规则、代理要求，以及相互独立的反向代理认证与 Harness 浏览器认证。使用现在时重写 Agent Note，设置 `Status: implemented`，并使用 `## Decision`、`## Alternatives considered` 和 `## Consequences`；移除提案专用标题。重新记录每个变更的配对。

- [ ] **步骤 5：运行相关仓库检查**

运行：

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

预期：每个命令都以 0 退出。除非失败证据证明变更影响整个仓库，否则不要用 `pnpm run test` 替代列出的针对性测试，也不要运行 `test:coverage`。

- [ ] **步骤 6：Commit**

```bash
git add apps/web/tests/base-path.e2e.ts apps/web/tests/scaffold.ts apps/cli/tests/web-base-path.expected.e2e.ts apps/cli/tests/expected/web-base-path/url.expected.txt packages/bundle/web-app/README.md packages/bundle/web-app/README.zh.md packages/bundle/web-app/README.i18n.yaml apps/cli/reference/README.md apps/cli/reference/README.zh.md apps/cli/reference/README.i18n.yaml .agents/notes/proposed/feature/2026-08-28-web-base-path.* .agents/notes/implemented/feature/2026-08-28-web-base-path.*
git commit -m "test(web): prove prefixed application serving"
```

### 任务 7：在认证 Nginx 后部署并验证回滚

**git 外文件：**

- 创建：`/etc/systemd/system/deepseek-harness-web.service`
- 创建：`/etc/nginx/dsh.htpasswd`
- 修改：`/etc/nginx/snippets/tvbridge_locations.conf`

- [ ] **步骤 1：停下并申请生产授权**

向操作者展示准确的 unit、Nginx 配置段、解析后的 `pnpm` 可执行文件、服务账户、工作目录、认证用户名和一次性密码交付方式。因为服务可以执行 shell 命令且当前检出目录的所有者是 `root`，所以必须获得明确批准；不得把 unit 默认为 `User=root`。

- [ ] **步骤 2：在持久化前构建并证明回环启动**

运行 `pnpm run build`，然后在受监督的前台会话中使用 `dsh web --no-open --base-path /ds --trusted-host k3s.broad100.cn` 启动已构建 CLI。捕获打印的进程 token URL，但不得把它复制到聊天或 shell 历史；将其交换到临时 cookie jar，并要求携带该 cookie 的干净路径 `http://127.0.0.1:3080/ds/` 成功。写入主机配置前，还要求不带浏览器 cookie 的同一干净路径返回 401，并使 `http://127.0.0.1:3080/api/` 返回 404。

- [ ] **步骤 3：安装已批准的服务和认证文件**

编写 unit，其中包含 `WorkingDirectory=/mnt/datadisk0/cryptotrad/deepseek-harness/deepseek-harness/deepseek-harness`、解析后的已构建 CLI 命令、`Restart=on-failure`、获批的非 root `User`，且不内嵌密钥。生成权限为 640 的 `/etc/nginx/dsh.htpasswd`，并通过操作者批准的通道只交付一次随机密码。

- [ ] **步骤 4：增加隔离的 Nginx location**

在 `location /` 前插入一个精确重定向和一个前缀 location：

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

- [ ] **步骤 5：在启用流量前验证**

运行 `nginx -t`；预期出现 `syntax is ok` 和 `test is successful`。启动 Harness unit，验证其处于 active 且响应回环请求，然后重载 Nginx。任一检查失败都停止发布，不重载 Nginx。

- [ ] **步骤 6：验证公网行为和隔离性**

不带反向代理凭据访问 `/ds/` 时期待 401。只带反向代理凭据时，要求 Harness 对干净 serving root 返回 401。通过已认证代理交换进程 token 后，要求携带签名浏览器 cookie 的干净页面和一个静态资源返回 200、普通 RPC 成功，并成功握手 `/ds/api/remote.mux`。确认跨站或 authority 不可信的请求失败，并确认现有 `/api/` 健康行为和根应用响应不变。

- [ ] **步骤 7：演练回滚流程**

回滚时只移除两个 `/ds` location，验证并重载 Nginx，然后 disable 并停止 `deepseek-harness-web.service`。在操作者授权删除前，把 unit 和 htpasswd 保留为仅 root 可读的证据。回滚后验证原有根路径和 `/api/` 路由；如果回滚只是演练，再重新应用已验证配置。
