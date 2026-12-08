// Tests of the link check plugin, check-links.mjs, in a Git repo with and without a remote `origin`.
// Run: node --test tools/markdown-links/check-links.test.mjs
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const toolDir = path.dirname(fileURLToPath(import.meta.url))
const remarkBin = path.join(toolDir, 'node_modules', 'remark-cli', 'cli.js')
const plugin = path.join(toolDir, 'check-links.mjs')
const originUrl = 'https://github.com/example/example.git'
const blobUrl = 'https://github.com/example/example/blob/main'

// Creates a Git repo with README.md and other.md. With origin, the repo has a remote that points to GitHub.
function makeRepo({readme, other, origin = false}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'check-links-'))
  writeFileSync(path.join(dir, 'README.md'), readme)
  writeFileSync(path.join(dir, 'other.md'), other)
  spawnSync('git', ['init', '-q'], {cwd: dir})
  if (origin) spawnSync('git', ['remote', 'add', 'origin', originUrl], {cwd: dir})
  return dir
}

function runCheck(dir) {
  return spawnSync(
    process.execPath,
    [remarkBin, '--use', plugin, '--frail', '--quiet', '--no-stdout', 'README.md', 'other.md'],
    {cwd: dir, encoding: 'utf8'}
  )
}

function withRepo(options, check) {
  const dir = makeRepo(options)
  try {
    check(runCheck(dir))
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

const relativeReadme = '# Home\n\nSee [other](other.md#title).\n'

test('without a remote, checks relative links and anchors', () => {
  withRepo({readme: relativeReadme, other: '# Title\n'}, (result) => {
    assert.equal(result.status, 0, result.stderr)
  })
})

test('without a remote, reports a missing heading anchor', () => {
  withRepo({readme: relativeReadme, other: '# Other\n'}, (result) => {
    assert.notEqual(result.status, 0, 'a missing anchor must fail the check')
    assert.match(result.stderr, /Cannot find heading/)
  })
})

test('with origin, passes a full URL to this repo with a valid anchor', () => {
  const readme = `# Home\n\nSee [other](${blobUrl}/other.md#title).\n`
  withRepo({readme, other: '# Title\n', origin: true}, (result) => {
    assert.equal(result.status, 0, result.stderr)
  })
})

test('with origin, reports a missing anchor in a full URL to this repo', () => {
  const readme = `# Home\n\nSee [other](${blobUrl}/other.md#missing).\n`
  withRepo({readme, other: '# Title\n', origin: true}, (result) => {
    assert.notEqual(result.status, 0, 'a full URL to this repo must be checked when origin is configured')
    assert.match(result.stderr, /Cannot find heading/)
  })
})
