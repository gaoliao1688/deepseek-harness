import type { Browser, Page } from 'playwright'
import { env } from 'node:process'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchWebScaffold, type WebScaffold } from './scaffold.ts'

describe('web e2e: serving base path', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  const pluginUrls = new Set<string>()
  const socketUrls = new Set<string>()

  beforeAll(async () => {
    scaffold = await launchWebScaffold({ basePath: '/ds' })
    const executablePath = env.DSH_PLAYWRIGHT_EXECUTABLE_PATH
    browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
    page = await browser.newPage()
    page.on('response', (response) => {
      if (new URL(response.url()).pathname.startsWith('/ds/plugins/')) pluginUrls.add(response.url())
    })
    page.on('websocket', (socket) => { socketUrls.add(socket.url()) })
    await page.goto(`${scaffold.baseUrl}/ds/`, { waitUntil: 'load' })
    await page.waitForSelector('#root', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('serves the assembled page, plugin bundles, RPC, and event sockets only below the prefix', async () => {
    await expect.poll(() => [...pluginUrls].length, { timeout: 30_000 }).toBeGreaterThan(0)
    await expect.poll(() => [...socketUrls].map(url => new URL(url).pathname).sort(), { timeout: 30_000 }).toEqual([
      '/ds/api/events.host',
      '/ds/api/events.mux',
    ])

    const rpc = await fetch(`${scaffold.baseUrl}/ds/api/host.describe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'base-path-rpc', method: 'host.describe', payload: {} }),
    })
    expect(rpc.status).toBe(200)
    expect(await rpc.json()).toMatchObject({ rpcId: 'base-path-rpc', result: { ok: true } })

    const unprefixed = await fetch(`${scaffold.baseUrl}/api`)
    expect(unprefixed.status).toBe(404)
  })
})
