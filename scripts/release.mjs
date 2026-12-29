// Release a new version: bump the number and push. GitHub then tests, builds and publishes it, and
// open copies show an Update button within 15 minutes (or the next time the app is opened).
//   npm run release            0.1.0 -> 0.1.1
//   npm run release -- minor   0.1.1 -> 0.2.0
import { execSync } from 'node:child_process'
const run = (c) => execSync(c, { stdio: 'inherit' })
const kind = process.argv[2] ?? 'patch'
if (!['patch', 'minor', 'major'].includes(kind)) throw new Error('Use patch, minor or major.')
if (execSync('git status --porcelain').toString().trim()) throw new Error('Commit your changes first, then run this again.')
if (execSync('git branch --show-current').toString().trim() !== 'main') throw new Error('Switch to main first.')
run('git pull --ff-only')
run('npm test')
run('npm run build')
run(`npm version ${kind} -m "Release %s"`)
run('git push --follow-tags')
