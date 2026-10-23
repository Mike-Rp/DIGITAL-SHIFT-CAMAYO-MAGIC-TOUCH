import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map(entry => {
    const name = path.join(directory, entry.name)
    return entry.isDirectory() ? sourceFiles(name) : /\.(css|tsx|ts)$/.test(entry.name) ? [name] : []
  }))
  return nested.flat()
}

test('visible typography declarations stay at or above 14px', async () => {
  const violations = []
  for (const file of await sourceFiles(path.resolve('src'))) {
    const source = await readFile(file, 'utf8')
    const checks = [
      /font-size:\s*(\d+(?:\.\d+)?)px/g,
      /font-size:\s*clamp\(\s*(\d+(?:\.\d+)?)px/g,
      /fontSize:\s*(\d+(?:\.\d+)?)(?!\d)/g,
      /text-\[(\d+(?:\.\d+)?)px\]/g,
    ]
    for (const expression of checks) {
      for (const match of source.matchAll(expression)) {
        if (Number(match[1]) < 14) violations.push(`${path.relative(process.cwd(), file)}: ${match[0]}`)
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('Tailwind extra-small text token respects the 14px minimum', async () => {
  const css = await readFile(path.resolve('src/styles.css'), 'utf8')
  assert.match(css, /--text-xs:\s*14px;/)
  assert.match(css, /--font-sans:\s*"Clash Grotesk"/)
})
