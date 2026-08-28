import type { Browser, Page } from 'playwright'
import { env } from 'node:process'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchWebScaffold, type WebScaffold } from './scaffold.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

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
    expect(new URL(scaffold.authenticatedUrl).pathname).toBe('/ds/')
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    expect(new URL(page.url()).pathname).toBe('/ds/')
    await page.waitForSelector('#root', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('serves the assembled page, plugin bundles, RPC, and Remote stream only below the prefix', async () => {
    await expect.poll(() => [...pluginUrls].length, { timeout: 30_000 }).toBeGreaterThan(0)
    await expect.poll(() => [...socketUrls].map(url => new URL(url).pathname).sort(), { timeout: 30_000 }).toEqual([
      '/ds/api/remote.mux',
    ])

    const rpc = await scaffold.hostFetch('/ds/api/session/list', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'client-request',
        rpcId: 'base-path-rpc',
        method: 'session/list',
        payload: { args: { _request: {} } },
      }),
    })
    expect(rpc.status).toBe(200)
    const rpcBody: unknown = await rpc.json()
    expect(rpcBody).toMatchObject({
      rpcId: 'base-path-rpc',
      result: { ok: true },
    })
    if (!isRecord(rpcBody)
      || !isRecord(rpcBody.result)
      || !isRecord(rpcBody.result.value)) throw new Error('session/list returned an invalid response')
    expect(Array.isArray(rpcBody.result.value.items)).toBe(true)

    const unprefixed = await scaffold.hostFetch('/api')
    expect(unprefixed.status).toBe(404)
  })
})
