/** Keyless built-CLI expected output for the user-visible prefixed Web URL. */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execa } from 'execa'
import { expect, it } from 'vitest'

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const BUILT_BIN = join(REPO_ROOT, 'apps/cli/lib/bin.js')
const EXIT_ON_READY_HOOK = new URL('./fixtures/web-browser-open/register.mjs', import.meta.url).href
const EXPECTED = fileURLToPath(new URL('./expected/web-base-path/url.expected.txt', import.meta.url))

it('web base path prints the authenticated prefixed URL', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-web-base-path-expected-'))
  try {
    const result = await execa(process.execPath, [
      '--import', EXIT_ON_READY_HOOK,
      BUILT_BIN,
      'web',
      '--no-open',
      '--port', '0',
      '--base-path', '/ds',
    ], {
      cwd: root,
      env: {
        ...process.env,
        DEEPSEEK_API_KEY: 'keyless-base-path-no-call',
        DSH_AGENTS_HOME: join(root, '.agents'),
        DSH_BROWSER_OPEN_TEST_EXIT_ON_READY: '1',
        DSH_HOME: join(root, '.dsh'),
        DSH_TELEMETRY_DISABLED: '1',
        NODE_NO_WARNINGS: '1',
      },
      input: '',
      timeout: 30_000,
      killSignal: 'SIGKILL',
      reject: false,
    })
    const urlLine = result.stdout.split(/\r?\n/u).find(line => line.startsWith('dsh web: '))
    const actual = `${urlLine?.replace(
      /:\d+\/ds\/\?token=[A-Za-z0-9_-]+$/u,
      ':{{port}}/ds/?token={{token}}',
    ) ?? ''}\n`
    expect({ exitCode: result.exitCode, stderr: result.stderr, actual }).toEqual({
      exitCode: 0,
      stderr: '',
      actual: readFileSync(EXPECTED, 'utf8'),
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
