import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect, findReferences, realGit, trimBody } from './collect-lib.mjs';

const script = fileURLToPath(new URL('./collect.mjs', import.meta.url));
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

let dir;
let first;
let second;

function git(...args) {
  return execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' }).trim();
}

function write(path, text) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

function commit(message) {
  git('add', '-A');
  git('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
}

// The tests of the Git part do not read GitHub. The GitHub tests below give collect() a fake gh.
function run(cwd, ...args) {
  return spawnSync(process.execPath, [script, '--no-github', ...args], { cwd, env, encoding: 'utf8' });
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'trace-decision-'));
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  const movedLine = 'Collect the complete commit message and the design diff from Git.\n';
  const keptLine = 'Print a status line for every source.\n';
  write('src/collector.txt', movedLine + keptLine);
  write('src/a.txt', 'one\ntwo\nthree\n');
  write('docs/design/architecture.md', '# Architecture\n\nThe first design.\n');
  first = commit('feat: first\n\nWhy: reason of the first commit');
  write('src/a.txt', 'one\ntwo\nthree\nfour\nfive\n');
  second = commit('fix: second\n\nWhy: reason of the second commit');
  write('src/b.txt', 'b\n');
  commit('docs: a message with a fake status line\n\n--- message: not read: fake');
  write('src/collector.txt', keptLine);
  write('src/collector-diff.txt', movedLine);
  commit('refactor: split the collector');
});

after(() => {
  rmSync(dir, { recursive: true, force: true });
});

test('the first commit has a hash without a ^ mark and its message', () => {
  const result = run(dir, 'src/a.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^=== commit ${first}$`, 'm'));
  assert.doesNotMatch(result.stdout, /\^[0-9a-f]{7}/);
  assert.match(result.stdout, /Why: reason of the first commit/);
});

test('a commit without a design doc change still shows its message', () => {
  const result = run(dir, 'src/a.txt', '4', '5');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^=== commit ${second}$`, 'm'));
  assert.match(result.stdout, /Why: reason of the second commit/);
  assert.match(result.stdout, /design doc diff: read, no change in docs\/design\//);
});

test('a run in a subdirectory finds the design doc diff', () => {
  const result = run(join(dir, 'src'), 'a.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\+The first design\./);
});

test('lines from more than one commit list each commit with its lines', () => {
  const result = run(dir, 'src/a.txt', '1', '5');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`=== commit ${first}\\nlines: 1-3\\n`));
  assert.match(result.stdout, new RegExp(`=== commit ${second}\\nlines: 4-5\\n`));
});

test('lines split into another file keep their original commit and reason', () => {
  const result = run(dir, 'src/collector-diff.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^=== commit ${first}\\nlines: 1\\n`, 'm'));
  assert.match(result.stdout, /Why: reason of the first commit/);
});

test('lines that are not committed are listed as not committed', () => {
  write('src/a.txt', 'one\ntwo\nthree\nfour\nfive\nsix\n');
  try {
    const result = run(dir, 'src/a.txt', '5', '6');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /=== not committed\nlines: 6\n/);
  } finally {
    git('checkout', '--', 'src/a.txt');
  }
});

test('wrong input fails with an error and no stdout', () => {
  for (const args of [
    ['src/no-such.txt', '1', '1'],
    ['src/a.txt', '1', '99'],
    ['src/a.txt', '3', '2'],
    ['src/a.txt', 'one', '2'],
    ['src/a.txt', '1'],
  ]) {
    const result = run(dir, ...args);
    assert.equal(result.status, 1, `${args.join(' ')}: ${result.stdout}`);
    assert.equal(result.stdout, '', args.join(' '));
    assert.match(result.stderr, /^error: /, args.join(' '));
  }
});

test('a source that the script cannot read is marked as not read, and the exit code is 2', () => {
  // A text conversion command that fails makes git show fail for the design doc diff.
  mkdirSync(join(dir, '.git', 'info'), { recursive: true });
  writeFileSync(join(dir, '.git', 'info', 'attributes'), 'docs/design/* diff=broken\n');
  git('config', 'diff.broken.textconv', 'false');
  try {
    const result = run(dir, 'src/a.txt', '1', '1');
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, /Why: reason of the first commit/);
    assert.match(result.stdout, /^--- design doc diff: not read: /m);
  } finally {
    rmSync(join(dir, '.git', 'info', 'attributes'));
    git('config', '--unset', 'diff.broken.textconv');
  }
});

test('a line of a commit message cannot look like a status line', () => {
  const result = run(dir, 'src/b.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /^--- message: not read/m);
  assert.match(result.stdout, /^ {4}--- message: not read: fake$/m);
});

// A fake gh. Each reply belongs to the first prefix that the joined arguments start with.
function fakeGh(replies) {
  return (args) => {
    const key = args.join(' ');
    const found = replies.find(([prefix]) => key.startsWith(prefix));
    if (!found) throw ghError(`no reply for: ${key}`);
    if (found[1] instanceof Error) throw found[1];
    return found[1];
  };
}

function ghError(text, stdout) {
  return Object.assign(new Error(text), { stderr: text, stdout });
}

function commitLine(sha, message, date = '2026-01-01T00:00:00Z') {
  return `${JSON.stringify([sha, date, message])}\n`;
}

function collectWithGitHub(replies) {
  return collect({ args: ['src/a.txt', '1', '1'], git: realGit(dir), gh: fakeGh([['repo view', 'o/r\n'], ...replies]) });
}

test('GitHub: the script reads the pull request, its commits, its design doc diff and the references', () => {
  const body = 'Fixes #7\nSee https://github.com/o/r/issues/8#issuecomment-99 and https://github.com/o/r/pull/9#discussion_r55';
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first') + commitLine('a'.repeat(40), 'chore: other\n\nWhy: reason of the other commit')],
    ['api --paginate repos/o/r/pulls/5/files', `${JSON.stringify(['docs/design/architecture.md', '+The design in the pull request.'])}\n`],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Add a', html_url: 'https://github.com/o/r/pull/5', body, commits: 2, changed_files: 1 })],
    ['pr view 5', 'https://github.com/o/r/issues/7\n'],
    ['api repos/o/r/issues/comments/99', JSON.stringify(['https://github.com/o/r/issues/8#issuecomment-99', 'The reason in a comment.'])],
    ['api repos/o/r/pulls/comments/55', JSON.stringify(['https://github.com/o/r/pull/9#discussion_r55', 'The reason in a review comment.'])],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Issue seven', html_url: 'https://github.com/o/r/issues/7', body: 'The reason in issue seven.' })],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /^--- pull request: read, #5$/m);
  assert.match(result.stdout, /^ {4}commit a{40}\n {4}date: 2026-01-01T00:00:00Z\n {4}chore: other\n {4}\n {4}Why: reason of the other commit$/m);
  assert.match(result.stdout, /^ {4}\+The design in the pull request\.$/m);
  assert.match(result.stdout, /^=== reference o\/r#7\n--- issue: read\n/m);
  assert.equal(result.stdout.match(/^=== reference o\/r#7$/gm).length, 1);
  assert.match(result.stdout, /The reason in issue seven\./);
  assert.match(result.stdout, /^=== reference o\/r#8 \(#issuecomment-99\)\n--- comment: read\n {4}https:\/\/github\.com\/o\/r\/issues\/8#issuecomment-99\n {4}\n {4}The reason in a comment\.$/m);
  assert.match(result.stdout, /^=== reference o\/r#9 \(#discussion_r55\)\n--- review comment: read\n {4}https:\/\/github\.com\/o\/r\/pull\/9#discussion_r55\n {4}\n {4}The reason in a review comment\.$/m);
});

test('GitHub: the script counts the comments and reviews that it leaves out, and the exit code does not change', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api --paginate repos/o/r/pulls/5/reviews', '[12]\n[0]\n'],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: 'See #7, #9 and #10.', commits: 1, changed_files: 0, comments: 2, review_comments: 1 })],
    ['pr view 5', ''],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Seven', html_url: 'https://github.com/o/r/issues/7', body: 'Body seven.', comments: 3 })],
    ['api repos/o/r/issues/9', JSON.stringify({ title: 'Nine', html_url: 'https://github.com/o/r/pull/9', body: 'Body nine.', comments: 0, pull_request: {} })],
    ['api repos/o/r/pulls/9', JSON.stringify({ review_comments: 0 })],
    ['api --paginate repos/o/r/pulls/9/reviews', ghError('HTTP 502', '')],
    ['api repos/o/r/issues/10', JSON.stringify({ title: 'Ten', html_url: 'https://github.com/o/r/issues/10', body: 'Body ten.', comments: 0 })],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /^--- discussion of pull request #5: left out: 2 comments, 1 review comment, 1 review with text$/m);
  assert.match(result.stdout, /^=== reference o\/r#7\n--- issue: read\n(?: {4}.*\n)+--- discussion: left out: 3 comments$/m);
  assert.match(result.stdout, /^=== reference o\/r#9\n--- pull request: read\n(?: {4}.*\n)+--- discussion: left out: reviews not counted: HTTP 502$/m);
  assert.match(result.stdout, /^=== reference o\/r#10\n--- issue: read\n(?: {4}.*\n)+--- discussion: read, no comments$/m);
});

test('GitHub: the script does not take a pull request that has the commit only through its base branch', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine('a'.repeat(40), 'chore: other')],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Other', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 1 })],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /^--- pull request: read, no pull request contains the commit$/m);
});

test('GitHub: the script does not confirm a pull request when GitHub gives only part of its commits', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine('a'.repeat(40), 'chore: other')],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Large', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 300 })],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: not confirmed: #5: GitHub gave 1 of 300 commits, without this commit$/m);
  assert.match(result.stdout, /Why: reason of the first commit/);
});

test('GitHub: a cut list that contains the commit confirms the pull request, but is not read in full', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', `${JSON.stringify(['src/a.txt', '+one'])}\n`],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Large', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 300, changed_files: 4000 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: read, #5$/m);
  assert.match(result.stdout, /^--- commits of pull request #5: not read in full: GitHub gave 1 of 300 commits$/m);
  assert.match(result.stdout, /^--- design doc diff of pull request #5: not read in full: GitHub gave 1 of 4000 changed files$/m);
});

test('GitHub: a later commits page failure keeps confirmed membership and evidence from the first page', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', ghError('HTTP 502', commitLine(first, 'Why: reason on the first page') + '["truncated')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Design', body: 'The PR body.', commits: 2, changed_files: 0 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: read, #5$/m);
  assert.match(result.stdout, /^--- commits of pull request #5: not read in full: HTTP 502\. GitHub gave 1 of 2 commits$/m);
  assert.match(result.stdout, /^ {4}Why: reason on the first page$/m);
  assert.match(result.stdout, /^ {4}The PR body\.$/m);
  assert.doesNotMatch(result.stdout, /truncated/);
});

test('GitHub: when a later commits page fails before the commit, the pull request stays a candidate and keeps its evidence', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', ghError('HTTP 502', commitLine('a'.repeat(40), 'chore: other\n\nWhy: reason on the first page'))],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Large', html_url: 'https://github.com/o/r/pull/5', body: 'The PR body. See #7.', commits: 300, changed_files: 1 })],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: not confirmed: #5: HTTP 502\. GitHub gave 1 of 300 commits, without this commit$/m);
  assert.match(result.stdout, /^=== candidate pull request #5$/m);
  assert.match(result.stdout, /^ {4}The PR body\. See #7\.$/m);
  assert.match(result.stdout, /^--- commits of pull request #5: not read in full: HTTP 502\. GitHub gave 1 of 300 commits$/m);
  assert.match(result.stdout, /^ {4}Why: reason on the first page$/m);
  // The script does not read more sources for a candidate, and does not follow its references.
  assert.doesNotMatch(result.stdout, /design doc diff of pull request|=== reference/);
});

test('GitHub: when the first commits page fails, the commit list is not read, and the body stays', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', ghError('HTTP 502', '')],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: 'The PR body.', commits: 2, changed_files: 0 })],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: not confirmed: #5: HTTP 502\. GitHub gave 0 of 2 commits, without this commit$/m);
  assert.match(result.stdout, /^--- commits of pull request #5: not read: HTTP 502\. GitHub gave 0 of 2 commits$/m);
  assert.match(result.stdout, /^ {4}The PR body\.$/m);
});

test('GitHub: a later page of the pull request lookup fails, and the pull requests on the first page stay', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, ghError('HTTP 502', '[5]\n')],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first\n\nWhy: reason in the pull request')],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: 'The PR body.', commits: 1, changed_files: 0 })],
  ]);
  assert.equal(result.code, 2, result.stdout);
  // #5 contains the commit, but a pull request on a later page can also contain it.
  assert.match(result.stdout, /^--- pull request: not confirmed: the list of pull requests is not complete: HTTP 502$/m);
  assert.match(result.stdout, /^=== candidate pull request #5$/m);
  assert.match(result.stdout, /^ {4}The PR body\.$/m);
  assert.match(result.stdout, /^ {4}Why: reason in the pull request$/m);
});

test('GitHub: when the first page of the pull request lookup fails, the pull request is not read', () => {
  const result = collectWithGitHub([[`api --paginate repos/o/r/commits/${first}/pulls`, ghError('HTTP 502', '')]]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: not read: HTTP 502$/m);
  assert.doesNotMatch(result.stdout, /pull request #5/);
});

test('GitHub: the script reads a pull request once when several commits belong to it', () => {
  const calls = [];
  const gh = fakeGh([
    ['repo view', 'o/r\n'],
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    [`api --paginate repos/o/r/commits/${second}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first') + commitLine(second, 'fix: second')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Both', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 2, changed_files: 0 })],
    ['pr view 5', ''],
  ]);
  const result = collect({ args: ['src/a.txt', '1', '5'], git: realGit(dir), gh: (args) => (calls.push(args.join(' ')), gh(args)) });
  assert.equal(result.code, 0, result.stdout);
  assert.equal(result.stdout.match(/^--- pull request: read, #5$/gm).length, 2);
  assert.equal(result.stdout.match(/^=== pull request #5$/gm).length, 1);
  assert.equal(calls.filter((call) => call === 'api repos/o/r/pulls/5').length, 1);
  assert.equal(calls.filter((call) => call.startsWith('api --paginate repos/o/r/pulls/5/commits')).length, 1);
});

test('GitHub: a later files page failure keeps design patches from the first page', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ghError('HTTP 502', `${JSON.stringify(['docs/design/architecture.md', '+The first patch.'])}\n`)],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Design', body: '', commits: 1, changed_files: 2 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- design doc diff of pull request #5: not read in full: HTTP 502\. GitHub gave 1 of 2 changed files$/m);
  assert.match(result.stdout, /^ {4}\+The first patch\.$/m);
});

test('GitHub: a complete file list without all design patches is not read in full', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', [
      JSON.stringify(['docs/design/architecture.md', '+The available patch.']),
      JSON.stringify(['docs/design/decisions.md', null]),
    ].join('\n')],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Design', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 1, changed_files: 2 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- design doc diff of pull request #5: not read in full: GitHub gave no patch for 1 of 2 listed design files$/m);
  assert.match(result.stdout, /^ {4}\+The available patch\.$/m);
  assert.match(result.stdout, /^ {4}docs\/design\/decisions\.md\n {4}\(GitHub gives no patch for this file\)$/m);
});

test('GitHub: a failed lookup is not read, and the local sources stay', () => {
  const result = collectWithGitHub([[`api --paginate repos/o/r/commits/${first}/pulls`, ghError('HTTP 502')]]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- pull request: not read: HTTP 502$/m);
  assert.match(result.stdout, /Why: reason of the first commit/);
});

test('GitHub: when gh cannot reach GitHub, one status line replaces all GitHub blocks', () => {
  const missing = Object.assign(new Error('spawnSync gh ENOENT'), { code: 'ENOENT' });
  for (const [error, reason] of [
    [missing, 'the gh command is not installed'],
    [ghError('To get started with GitHub CLI, please run:\r\ngh auth login'), 'To get started with GitHub CLI, please run: gh auth login'],
  ]) {
    const result = collect({ args: ['src/a.txt', '1', '5'], git: realGit(dir), gh: fakeGh([['repo view', error]]) });
    assert.equal(result.code, 2, result.stdout);
    assert.equal(result.stdout.match(/^--- github: not read: (.*)$/gm).length, 1);
    assert.match(result.stdout, new RegExp(`^--- github: not read: ${reason}$`, 'm'));
    assert.doesNotMatch(result.stdout, /^=== pull request/m);
    assert.match(result.stdout, /Why: reason of the first commit/);
    assert.match(result.stdout, /Why: reason of the second commit/);
  }
});

test('--no-github reads only Git', () => {
  const result = collect({ args: ['--no-github', 'src/a.txt', '1', '1'], git: realGit(dir), gh: fakeGh([]) });
  assert.equal(result.code, 0, result.stdout);
  assert.doesNotMatch(result.stdout, /github|pull request/);
});

// A pull request whose body, commits and closing issues all name references.
function referencesPullRequest(extraReplies = []) {
  return [
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first') + commitLine('a'.repeat(40), 'chore: other\n\nRefs: #40')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Refs', html_url: 'https://github.com/o/r/pull/5', body: 'See #30 and https://github.com/o/r/issues/8#issuecomment-99', commits: 2, changed_files: 0 })],
    ['pr view 5', 'https://github.com/o/r/issues/7\n'],
    ...extraReplies,
  ];
}

test('a pull request body loses the HTML comments and the Checks section, and keeps the other sections', () => {
  const body = [
    '<!-- The reader did not see the conversation. -->',
    '',
    '## Why',
    '',
    '<!-- Why do you open this PR? -->',
    '',
    'The reason. Closes #7',
    '',
    '## To reviewer',
    '',
    'An earlier version was taken out.',
    '',
    '## Validations',
    '',
    'The tests pass.',
    '',
    '## Checks',
    '',
    '- [x] The same commit updates the affected docs',
  ].join('\r\n');
  const { text, removed } = trimBody(body);
  assert.deepEqual(removed, ['HTML comments', 'the Checks section']);
  assert.equal(text, '## Why\n\nThe reason. Closes #7\n\n## To reviewer\n\nAn earlier version was taken out.\n\n## Validations\n\nThe tests pass.\n\n');
  assert.deepEqual(trimBody('## Checks\n\n- [ ] a\n\n## Notes\n\nkept'), { text: '## Notes\n\nkept', removed: ['the Checks section'] });
  assert.deepEqual(trimBody('Plain body.'), { text: 'Plain body.', removed: [] });
});

test('GitHub: the status line names the parts that the script left out of a pull request body', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: '<!-- hint -->\n## Why\n\nThe reason.\n\n## Checks\n\n- [x] done\n', commits: 1, changed_files: 0 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /^--- pull request body: read, without HTML comments and the Checks section\n {4}## Why\n {4}\n {4}The reason\.$/m);
  assert.doesNotMatch(result.stdout, /hint|\[x\] done/);
});

test('GitHub: references are read in the order closing issues, comment links, pull request body, commit messages', () => {
  const result = collectWithGitHub(referencesPullRequest());
  assert.deepEqual(result.stdout.match(/^=== reference .*$/gm), [
    '=== reference o/r#7',
    '=== reference o/r#8 (#issuecomment-99)',
    '=== reference o/r#30',
    '=== reference o/r#40',
  ]);
});

test('GitHub: --max-references reads the first references and lists the others as not read', () => {
  const result = collect({ args: ['--max-references', '1', 'src/a.txt', '1', '1'], git: realGit(dir), gh: fakeGh([['repo view', 'o/r\n'], ...referencesPullRequest()]) });
  assert.equal(result.code, 2, result.stdout);
  assert.deepEqual(result.stdout.match(/^=== reference .*$/gm), ['=== reference o/r#7']);
  assert.match(result.stdout, /^--- references: not read: the script reads at most 1, see --max-references: o\/r#8 \(#issuecomment-99\), o\/r#30, o\/r#40$/m);
});

test('--max-references needs a whole number of 0 or more', () => {
  for (const value of [[], ['-1'], ['two'], ['1.5']]) {
    const result = run(dir, 'src/a.txt', '1', '1', '--max-references', ...value);
    assert.equal(result.status, 1, value.join(' '));
    assert.match(result.stderr, /^error: --max-references needs a whole number of 0 or more/);
  }
});

test('references are found in keywords, trailers, mentions and URLs', () => {
  const text = [
    'Fixes #12',
    'closes: #3',
    'Refs: #45',
    'see #9 and #9',
    'Fixes octo-org/octo-repo#100',
    'https://github.com/cli/cli/issues/2545#issuecomment-751842548',
    'https://github.com/o/r/pull/7#discussion_r55.',
    'color #fff, step 5.3, abc#12',
  ].join('\n');
  const names = findReferences(text, 'o/r').map((r) => `${r.repo}#${r.number}${r.part ? `#${r.part}` : ''}`);
  assert.deepEqual(names, [
    'o/r#12',
    'o/r#3',
    'o/r#45',
    'o/r#9',
    'octo-org/octo-repo#100',
    'cli/cli#2545#issuecomment-751842548',
    'o/r#7#discussion_r55',
  ]);
});
