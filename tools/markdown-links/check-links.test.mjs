// Tests of the link check that CI runs, in a Git repo without a remote. Run: node --test tools/markdown-links/check-links.test.mjs
// The plugin is read from the markdown-links job in .github/workflows/ci.yml, so the tests check the plugin that CI uses.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const toolDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(toolDir, '..', '..')
const remarkBin = path.join(toolDir, 'node_modules', 'remark-cli', 'cli.js')

// The --use path of the markdown-links job in CI. Before the fix, CI runs remark-validate-links directly.
function ciPlugin() {
  const workflow = readFileSync(path.join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8')
  const job = workflow.slice(workflow.indexOf('  markdown-links:'))
  const match = /--use\s+(\S+)/.exec(job)
  assert.ok(match, 'the markdown-links job in ci.yml must pass --use a plugin')
  return path.resolve(repoRoot, match[1])
}

function makeRepo(otherText) {
  const dir = mkdtempSync(path.join(tmpdir(), 'check-links-'))
  writeFileSync(path.join(dir, 'README.md'), '# Home\n\nSee [other](other.md#title).\n')
  writeFileSync(path.join(dir, 'other.md'), otherText)
  spawnSync('git', ['init', '-q'], {cwd: dir})
  return dir
}

function runCheck(dir) {
  return spawnSync(
    process.execPath,
    [remarkBin, '--use', ciPlugin(), '--frail', '--quiet', '--no-stdout', 'README.md', 'other.md'],
    {cwd: dir, encoding: 'utf8'}
  )
}

test('checks relative links and anchors in a repo without a remote', () => {
  const dir = makeRepo('# Title\n')
  try {
    const result = runCheck(dir)
    assert.equal(result.status, 0, result.stderr)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})

test('reports a missing heading anchor in a repo without a remote', () => {
  const dir = makeRepo('# Other\n')
  try {
    const result = runCheck(dir)
    assert.notEqual(result.status, 0, 'a missing anchor must fail the check')
    assert.match(result.stderr, /Cannot find heading/)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})
