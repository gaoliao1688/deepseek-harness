# Agent Note: 可配置的 Web 基础路径

Status: implemented

[English](2026-08-28-web-base-path.md) | 中文

## 问题

Web 应用假定自己占用对外服务 authority 的根路径：静态资源、HTTP RPC 和 WebSocket 下行连接使用 `/api` 等根相对路径。因此，当另一个应用已经占用 `/api/` 时，反向代理无法把它挂载到 `/ds/` 下；只代理页面会使 UI 请求到错误的后端。

Web API 可以驱动具有 shell 和文件系统权限的 agent（智能体）。远程部署因此既需要 Harness 浏览器认证，也需要独立的反向代理凭据检查。Host 与 Origin 检查防御跨站请求和 DNS rebinding，但不认证操作者。

## 决策

增加一个规范化的 Web `basePath` 部署选项。空值仍为默认值，并保留根路径挂载行为。非空值必须以 `/` 开头、不得以 `/` 结尾，并且必须由 URL 路径段组成；无效值会在服务器注册路由前使启动失败。

`dsh web` 命令接受 `--base-path <path>`，并通过 `webStartup` 发布解析后的值。Web 组合包把同一个值传给构造或注册浏览器 URL 的所有所有者。插件不得隐式读取部署状态或自行应用回退值。

Host 在该前缀下提供应用：

- `/ds` 重定向到 `/ds/`，并保留查询字符串。
- HTML、静态资源、模块包和重新加载资源都保留在 `/ds/` 下。
- HTTP RPC 与经过认证的原始下载使用 `/ds/api`；Gateway Remote stream 使用 `/ds/api/remote.mux`。
- 启动载荷公开规范化前缀，Connection 与 Gateway 浏览器载体据此解析 HTTP 和 WebSocket URL，不再使用根相对常量。
- 路由注册和展示辅助函数从同一个解析值派生路径。默认的空前缀继续生成现有 `/api` 路径和规范根 URL。

部署设计使 Harness 继续绑定 loopback。带身份认证的反向代理保留原始带前缀 URI、转发 WebSocket upgrade，并通过现有信任配置提供公网 authority。认证密钥和服务环境保留在仓库之外。

反向代理之后仍以 Harness 认证为准。进程 token 只在 `GET /ds/` 上被接受；它建立作用域为 `/ds/` 且绑定 authority 的签名 cookie，并重定向到干净的 serving root。每个 Host RPC 方法和 WebSocket stream 都要求该浏览器会话，不存在按方法区分的 loopback 层。可信请求缺少 cookie 时返回 401；authority 不可信或跨站的请求返回 403。

## 验证

包测试覆盖路径规范化、无效值拒绝、默认根路径兼容性、带前缀的 HTTP 路由、WebSocket 升级、启动元数据、浏览器 URL 构造和绑定 authority 的浏览器会话。真实 Loader 组合使用 `/ds` 启动 Web 应用，加载带前缀的页面和资源，完成连接握手，并证明 Harness 不会认领无前缀的 `/api` 请求。

无密钥 built-CLI 预期输出测试覆盖用户可见的带前缀 URL。组装浏览器测试加载 `/ds/`、观察带前缀的插件 bundle、完成 `session/list`、打开 Gateway Remote stream、通过 `/ds/api/session.export` 下载 Session 日志，并确认无前缀 `/api` 请求收到 404。部署验证不属于本仓库决策，公开使用前仍必须验证两层认证。

## 考虑过的替代方案

**使用独立子域名。** 在 `https://ds.k3s.broad100.cn/` 根路径挂载不需要修改产品，但需要 DNS 和证书覆盖，也不能提供要求的 URL。

**使用独立 HTTPS 端口。** 独立虚拟服务器是最小的仅主机变更，但会扩大防火墙开放面，也不能提供要求的 URL。

**仅在 Nginx 中重写路径。** 响应重写无法可靠覆盖 JavaScript 构造的 HTTP 和 WebSocket URL；按照 `Referer` 等请求元数据路由根路径 `/api` 也存在歧义和安全风险。应用必须自行拥有 URL 前缀。

## 后果

该选项扩大了 Web 配置和测试矩阵。集中解析前缀、使用相对 shell 与 PWA 资源、浏览器级连接覆盖和无前缀路由否定断言，使受支持路径保持明确。

反向代理认证保护公网入口，但不能替代 Harness 浏览器会话。直接暴露监听器、遗漏代理认证或绕过进程 token 交换都可能开放远程命令执行，因此部署在 loopback 监听器、两层认证和代理均通过验证前保持关闭。

应用不增加兼容性别名，也不会从转发标头推断前缀。部署必须在应用和代理中配置同一个显式前缀。
