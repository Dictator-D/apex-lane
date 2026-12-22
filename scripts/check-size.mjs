// Reports production bundle breakdown (JS, CSS, fonts, models, textures, HDRI, audio).
// Bundle size limits are lifted to prioritize AAA visual realism and local asset fidelity.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const MB = 1024 * 1024
const walk = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const files = walk('dist').map(path => {
  const raw = readFileSync(path)
  const text = /\.(js|css|html|json|svg)$/.test(path)
  return { path, size: raw.length, wire: text ? gzipSync(raw).length : raw.length }
})
const sum = pred => files.filter(pred).reduce((n, f) => n + f.wire, 0)
const mb = n => `${(n / MB).toFixed(2)} MB`

console.log(
  `bundle: js(gz) ${mb(sum(f => f.path.endsWith('.js')))} | ` +
  `css(gz) ${mb(sum(f => f.path.endsWith('.css')))} | ` +
  `fonts ${mb(sum(f => /\.(ttf|woff2)$/.test(f.path)))} | ` +
  `models ${mb(sum(f => f.path.endsWith('.glb')))} | ` +
  `textures/hdri ${mb(sum(f => /\.(jpg|jpeg|png|hdr)$/.test(f.path)))} | ` +
  `audio ${mb(sum(f => f.path.endsWith('.mp3')))} | ` +
  `total ${mb(sum(f => !f.path.endsWith('.txt')))}`
)
