import { execFile, execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

type Platform = 'mac' | 'linux' | 'windows'

const THIS_PLATFORM: Platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux'
/** The shell helper runs on both, with stand-ins for the tools of the other system. */
const PLATFORMS: Platform[] = THIS_PLATFORM === 'windows' ? ['windows'] : ['mac', 'linux']

const FOLDER: Record<Platform, string> = {
  mac: 'Library/Application Support/Nudgepin',
  linux: '.local/share/nudgepin',
  windows: 'AppData/Local/Nudgepin',
}
const SCHEDULE: Record<Platform, string | undefined> = {
  mac: 'Library/LaunchAgents/io.github.jd-solanki.nudgepin.plist',
  linux: '.config/systemd/user/nudgepin.timer',
  windows: undefined,
}
const START_UPDATES = {
  mac: /launchctl bootstrap gui\/\d+ .*nudgepin\.plist/,
  linux: /systemctl --user enable --now nudgepin\.timer/,
}
const STOP_UPDATES = {
  mac: /launchctl bootout gui\/\d+\/io\.github\.jd-solanki\.nudgepin/,
  linux: /systemctl --user disable --now nudgepin\.timer/,
}

const scriptName = THIS_PLATFORM === 'windows' ? 'helper.ps1' : 'helper.sh'

let root: string
let server: http.Server
let releases: string
let latest: string
let zips: Record<string, Buffer>

const versionIn = (folder: string) => JSON.parse(readFileSync(path.join(folder, 'extension/manifest.json'), 'utf8')).version

function makeZip(version: string, extraFile: string): Buffer {
  const folder = mkdtempSync(path.join(root, 'build-'))
  writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Nudgepin', version }))
  writeFileSync(path.join(folder, extraFile), '')
  cpSync(path.resolve('public'), folder, { recursive: true })
  const zip = path.join(root, `${version}.zip`)
  if (THIS_PLATFORM === 'windows')
    execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive '${folder}\\*' '${zip}'`])
  else
    execFileSync('zip', ['-qr', zip, '.'], { cwd: folder })
  return readFileSync(zip)
}

function run(command: string, { env = {}, script = path.resolve('public', scriptName) }: { env?: NodeJS.ProcessEnv, script?: string } = {}) {
  const [shell, ...args] = THIS_PLATFORM === 'windows'
    ? ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, command]
    : ['sh', script, command]
  return new Promise<{ code: number, output: string }>(resolve => execFile(shell!, args, {
    env: { ...process.env, NUDGEPIN_RELEASES_URL: releases, ...env },
  }, (error, stdout, stderr) => resolve({ code: Number(error?.code ?? 0), output: stdout + stderr })))
}

beforeEach(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'nudgepin-'))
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
}, 60_000)

afterEach(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})

describe.each(PLATFORMS)('on %s', (platform) => {
  let env: NodeJS.ProcessEnv
  let folder: string

  beforeEach(() => {
    const home = path.join(root, 'home')
    folder = path.join(home, FOLDER[platform])
    mkdirSync(home)
    mkdirSync(path.join(root, 'bin'))
    writeFileSync(path.join(root, 'calls'), '')
    env = { HOME: home, LOCALAPPDATA: path.join(home, 'AppData/Local'), XDG_DATA_HOME: '', XDG_CONFIG_HOME: '' }
    if (platform === 'windows')
      return
    env.PATH = `${root}/bin:${process.env.PATH}`
    // Stand-ins, so that a test never changes this computer's background jobs or clipboard.
    const record = (tool: string) => `echo "${tool} $*" >> '${root}/calls'`
    const tools = { launchctl: record('launchctl'), systemctl: record('systemctl'), pbcopy: 'cat >/dev/null', uname: `echo ${platform === 'mac' ? 'Darwin' : 'Linux'}` }
    for (const [name, body] of Object.entries(tools)) {
      writeFileSync(path.join(root, 'bin', name), `#!/bin/sh\n${body}\n`)
      chmodSync(path.join(root, 'bin', name), 0o755)
    }
  })

  if (platform !== 'windows') {
    it('installs the latest version and starts the automatic updates', async () => {
      const { code, output } = await run('install', { env })
      expect(code, output).toBe(0)
      expect(versionIn(folder)).toBe('0.1.0')
      expect(output).toContain('Nudgepin 0.1.0 is on your computer')
      expect(output).toContain(`${folder}/extension`)
      expect(existsSync(path.join(env.HOME!, SCHEDULE[platform]!))).toBe(true)
      expect(readFileSync(path.join(root, 'calls'), 'utf8')).toMatch(START_UPDATES[platform])
    })

    it('uninstalls everything', async () => {
      await run('install', { env })
      const { code, output } = await run('uninstall', { env })
      expect(code, output).toBe(0)
      expect(existsSync(folder)).toBe(false)
      expect(existsSync(path.join(env.HOME!, SCHEDULE[platform]!))).toBe(false)
      expect(readFileSync(path.join(root, 'calls'), 'utf8')).toMatch(STOP_UPDATES[platform])
    })
  }

  it('replaces every file with those of a new version, with the copy that ships in the extension', async () => {
    await run('update', { env })
    expect(versionIn(folder)).toBe('0.1.0')
    latest = '0.2.0'
    const { code, output } = await run('update', { env, script: path.join(folder, 'extension', scriptName) })
    expect(code, output).toBe(0)
    expect(versionIn(folder)).toBe('0.2.0')
    expect(existsSync(path.join(folder, 'extension/new-file.js'))).toBe(true)
    expect(existsSync(path.join(folder, 'extension/old-file.js'))).toBe(false)
    expect(readdirSync(folder), 'no temporary files stay').toEqual(['extension'])
  }, 60_000)

  it.each([
    ['the download is missing', () => delete zips['0.2.0']],
    ['the download is broken', () => zips['0.2.0'] = Buffer.from('not a zip')],
    ['the download holds another version', () => zips['0.2.0'] = zips['0.1.0']!],
    ['GitHub does not answer', () => server.close()],
  ])('keeps the installed version when %s', async (_reason, breakIt) => {
    await run('update', { env })
    latest = '0.2.0'
    breakIt()
    server.closeAllConnections()
    const { code, output } = await run('update', { env })
    expect(code).not.toBe(0)
    expect(output).toContain('Nudgepin:')
    expect(versionIn(folder)).toBe('0.1.0')
    expect(readdirSync(folder)).toEqual(['extension'])
  }, 60_000)
})

// Only on throwaway computers, such as GitHub's: it installs Nudgepin and its background job for real.
describe.runIf(process.env.NUDGEPIN_TEST_REAL_JOB)('with the real background job', () => {
  const folder = path.join(homedir(), FOLDER[THIS_PLATFORM])
  const JOB: Record<Platform, { setVariable: string[], unsetVariable: string[], start: string[], show: string[] }> = {
    mac: {
      setVariable: ['launchctl', 'setenv', 'NUDGEPIN_RELEASES_URL'],
      unsetVariable: ['launchctl', 'unsetenv', 'NUDGEPIN_RELEASES_URL'],
      start: ['sh', '-c', 'launchctl kickstart gui/$(id -u)/io.github.jd-solanki.nudgepin'],
      show: ['sh', '-c', 'launchctl print gui/$(id -u)/io.github.jd-solanki.nudgepin 2>&1 || true'],
    },
    linux: {
      setVariable: ['sh', '-c', 'systemctl --user set-environment "NUDGEPIN_RELEASES_URL=$0"'],
      unsetVariable: ['systemctl', '--user', 'unset-environment', 'NUDGEPIN_RELEASES_URL'],
      start: ['systemctl', '--user', 'start', 'nudgepin.service'],
      show: ['sh', '-c', 'systemctl --user list-timers --all; journalctl --user -u nudgepin.service --no-pager'],
    },
    windows: {
      setVariable: ['setx', 'NUDGEPIN_RELEASES_URL'],
      unsetVariable: ['reg', 'delete', 'HKCU\\Environment', '/f', '/v', 'NUDGEPIN_RELEASES_URL'],
      start: ['powershell.exe', '-NoProfile', '-Command', 'Start-ScheduledTask -TaskName "Nudgepin update"'],
      show: ['powershell.exe', '-NoProfile', '-Command', 'Get-ScheduledTask "Nudgepin update" -ErrorAction SilentlyContinue | Get-ScheduledTaskInfo | Out-String; exit 0'],
    },
  }
  // Not the blocking variant: the job asks the server in this very process.
  const call = async ([tool, ...args]: string[], ...more: string[]) =>
    (await promisify(execFile)(tool!, [...args, ...more])).stdout

  it('installs, updates in the background, and uninstalls', async () => {
    expect(existsSync(folder), 'Nudgepin must not be installed yet').toBe(false)
    const job = JOB[THIS_PLATFORM]
    await call(job.setVariable, releases)
    try {
      const installed = await run('install')
      expect(installed.code, installed.output).toBe(0)
      expect(versionIn(folder)).toBe('0.1.0')

      latest = '0.2.0'
      await call(job.start)
      const updated = () => existsSync(path.join(folder, 'extension/manifest.json')) && versionIn(folder) === '0.2.0'
      for (let second = 0; second < 60 && !updated(); second++)
        await new Promise(resolve => setTimeout(resolve, 1000))
      expect(updated(), await call(job.show)).toBe(true)
    }
    finally {
      await call(job.unsetVariable)
      const { code, output } = await run('uninstall')
      expect(code, output).toBe(0)
    }
    expect(existsSync(folder)).toBe(false)
    expect(await call(job.show)).not.toMatch(/nudgepin\.timer|state = |LastTaskResult/)
  }, 180_000)
})
