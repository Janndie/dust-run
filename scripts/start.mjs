import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const pkg = JSON.parse(readFileSync('package.json', 'utf8').replace(/^\uFEFF/, ''))
if (+process.versions.node.split('.')[0] < 20) throw Error('Требуется Node.js 20+')
if (
  !Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).every((name) =>
    existsSync('node_modules/' + name + '/package.json'),
  ) ||
  !existsSync('node_modules/vite/bin/vite.js')
) {
  const res = spawnSync(process.execPath, [process.env.npm_execpath, 'ci', '--no-audit', '--no-fund'], {
    stdio: 'inherit',
  })
  if (res.status !== 0) process.exit(res.status || 1)
}
const { createServer } = await import('vite')
const server = await createServer({ server: { host: 'localhost', port: Number(process.env.DUST_PORT || 5173), open: process.env.NO_OPEN !== '1' } })
await server.listen()
server.printUrls()
