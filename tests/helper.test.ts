import { execFile, execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

const HELPER = path.resolve('public/helper.sh')

let root: string
let home: string
let server: http.Server
let releases: string
let latest: string
let zips: Record<string, Buffer>

const support = () => path.join(home, 'Library/Application Support/Nudgepin')
const agent = () => path.join(home, 'Library/LaunchAgents/io.github.jd-solanki.nudgepin.plist')
const installedVersion = () => JSON.parse(readFileSync(path.join(support(), 'extension/manifest.json'), 'utf8')).version
const systemCalls = () => readFileSync(path.join(root, 'calls'), 'utf8')

function makeZip(version: string, extraFile: string): Buffer {
  const folder = mkdtempSync(path.join(root, 'build-'))
  writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Nudgepin', version }))
  writeFileSync(path.join(folder, extraFile), '')
  cpSync(HELPER, path.join(folder, 'helper.sh'))
  execFileSync('zip', ['-qr', 'out.zip', '.'], { cwd: folder })
  return readFileSync(path.join(folder, 'out.zip'))
}

function run(command: string, script = HELPER): Promise<{ code: number, output: string }> {
  return new Promise(resolve => execFile('sh', [script, command], {
    env: { HOME: home, PATH: `${root}/bin:${process.env.PATH}`, NUDGEPIN_RELEASES_URL: releases },
  }, (error, stdout, stderr) => resolve({ code: Number(error?.code ?? 0), output: stdout + stderr })))
}

beforeEach(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'nudgepin-'))
  home = path.join(root, 'home')
  mkdirSync(home)
  mkdirSync(path.join(root, 'bin'))
  writeFileSync(path.join(root, 'calls'), '')
  // Stand-ins, so that a test never changes this computer's login items or clipboard, and also runs on Linux.
  for (const [name, body] of [['launchctl', 'echo "launchctl $*" >> "$0.calls"'], ['pbcopy', 'cat >/dev/null'], ['uname', 'echo Darwin']] as const) {
    writeFileSync(path.join(root, 'bin', name), `#!/bin/sh\n${body.replace('$0.calls', path.join(root, 'calls'))}\n`)
    chmodSync(path.join(root, 'bin', name), 0o755)
  }
  zips = { '0.1.0': makeZip('0.1.0', 'old-file.js'), '0.2.0': makeZip('0.2.0', 'new-file.js') }
  latest = '0.1.0'
  server = http.createServer((request, response) => {
    if (request.url === '/releases/latest')
      return response.writeHead(302, { location: `/releases/tag/v${latest}` }).end()
    if (request.url?.startsWith('/releases/tag/'))
      return response.end('ok')
    const zip = zips[request.url?.match(/^\/releases\/download\/v[\d.]+\/nudgepin-([\d.]+)-chrome\.zip$/)?.[1] ?? '']
    return zip ? response.end(zip) : response.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  releases = `http://127.0.0.1:${(server.address() as AddressInfo).port}/releases`
})

afterEach(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})

it('installs the latest version and starts the automatic updates', async () => {
  const { code, output } = await run('install')
  expect(code, output).toBe(0)
  expect(installedVersion()).toBe('0.1.0')
  expect(output).toContain('Nudgepin 0.1.0 is on your Mac')
  expect(readFileSync(agent(), 'utf8')).toContain(`<string>${support()}/extension/helper.sh</string>`)
  expect(systemCalls()).toMatch(/launchctl bootstrap gui\/\d+ .*nudgepin\.plist/)
})

it('replaces every file with those of a new version, with the copy that ships in the extension', async () => {
  await run('install')
  latest = '0.2.0'
  const { code, output } = await run('update', path.join(support(), 'extension/helper.sh'))
  expect(code, output).toBe(0)
  expect(installedVersion()).toBe('0.2.0')
  expect(existsSync(path.join(support(), 'extension/new-file.js'))).toBe(true)
  expect(existsSync(path.join(support(), 'extension/old-file.js'))).toBe(false)
  expect(readdirSync(support()), 'no temporary files stay').toEqual(['extension'])
})

it.each([
  ['the download is missing', () => delete zips['0.2.0']],
  ['the download is broken', () => zips['0.2.0'] = Buffer.from('not a zip')],
  ['the download holds another version', () => zips['0.2.0'] = zips['0.1.0']!],
  ['GitHub does not answer', () => server.close()],
])('keeps the installed version when %s', async (_reason, breakIt) => {
  await run('install')
  latest = '0.2.0'
  breakIt()
  server.closeAllConnections()
  const { code, output } = await run('update')
  expect(code).not.toBe(0)
  expect(output).toContain('Nudgepin:')
  expect(installedVersion()).toBe('0.1.0')
  expect(readdirSync(support())).toEqual(['extension'])
}, 20_000)

it('uninstalls everything', async () => {
  await run('install')
  const { code } = await run('uninstall')
  expect(code).toBe(0)
  expect(existsSync(support())).toBe(false)
  expect(existsSync(agent())).toBe(false)
  expect(systemCalls().trim().split('\n').at(-1)).toMatch(/launchctl bootout gui\/\d+\/io\.github\.jd-solanki\.nudgepin/)
})
