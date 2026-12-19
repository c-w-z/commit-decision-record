import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
// A second repo with merge commits. See the before() hook.
let mergeDir;
let insideNew;
let insideNewDesign;
let landingNew;
let insideOld;
let landingOld;
let insideConflict;
let landingConflict;

function gitIn(cwd, ...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
}

function writeIn(cwd, path, text) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

function commitIn(cwd, message) {
  gitIn(cwd, 'add', '-A');
  gitIn(cwd, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  return gitIn(cwd, 'rev-parse', 'HEAD');
}

function mergeIn(cwd, branch, message) {
  gitIn(cwd, '-c', 'commit.gpgsign=false', 'merge', '-q', '--no-ff', '-m', message, branch);
  return gitIn(cwd, 'rev-parse', 'HEAD');
}

function git(...args) {
  return gitIn(dir, ...args);
}

function write(path, text) {
  writeIn(dir, path, text);
}

function commit(message) {
  return commitIn(dir, message);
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
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');

  // main: base, a merge commit with the reason of its pull request, and a merge commit with only a
  // subject, whose pull request commit holds the reason. origin/main then gets a commit of its own.
  // The branch work merges main into itself, so its first-parent line is not the line of origin/main.
  mergeDir = mkdtempSync(join(tmpdir(), 'trace-decision-merge-'));
  const mergeGit = (...args) => gitIn(mergeDir, ...args);
  mergeGit('init', '-q');
  mergeGit('symbolic-ref', 'HEAD', 'refs/heads/main');
  mergeGit('config', 'core.autocrlf', 'false');
  writeIn(mergeDir, 'a.txt', 'base\n');
  commitIn(mergeDir, 'feat: base');
  mergeGit('checkout', '-q', '-b', 'feature');
  writeIn(mergeDir, 'a.txt', 'base\nfeature line\n');
  insideNew = commitIn(mergeDir, 'feat: add the feature line\n\nWhy: reason inside the pull request');
  // A second commit of the pull request changes a design doc. Only the diff of the merge commit against
  // its first parent shows it: the combined diff of a merge without a conflict leaves the file out.
  writeIn(mergeDir, 'docs/design/architecture.md', 'The design of the feature.\n');
  insideNewDesign = commitIn(mergeDir, 'docs: describe the feature');
  mergeGit('checkout', '-q', 'main');
  landingNew = mergeIn(mergeDir, 'feature', 'feat: add the feature line (#5)\n\nWhy: reason of the pull request');
  mergeGit('checkout', '-q', '-b', 'old');
  writeIn(mergeDir, 'a.txt', 'base\nfeature line\nold line\n');
  insideOld = commitIn(mergeDir, 'feat: add the old line\n\nWhy: reason of the old commit');
  mergeGit('checkout', '-q', 'main');
  landingOld = mergeIn(mergeDir, 'old', 'Merge pull request #6 from o/old');
  // A merge with a conflict: its resolution writes line 1 of e.txt, and line 2 comes from the pull request.
  mergeGit('checkout', '-q', '-b', 'conflict');
  writeIn(mergeDir, 'e.txt', 'branch one\nbranch two\n');
  writeIn(mergeDir, 'docs/design/conflict.md', 'The design of the conflicting pull request.\n');
  insideConflict = commitIn(mergeDir, 'feat: add e on the branch');
  mergeGit('checkout', '-q', 'main');
  writeIn(mergeDir, 'e.txt', 'main one\nmain two\n');
  commitIn(mergeDir, 'feat: add e on main');
  assert.throws(() => mergeGit('merge', '-q', '--no-ff', 'conflict'));
  writeIn(mergeDir, 'e.txt', 'resolved one\nbranch two\n');
  landingConflict = commitIn(mergeDir, 'Merge pull request #7 from o/conflict');
  mergeGit('checkout', '-q', '-b', 'work');
  writeIn(mergeDir, 'c.txt', 'work line\n');
  commitIn(mergeDir, 'feat: add the work line');
  mergeGit('checkout', '-q', 'main');
  writeIn(mergeDir, 'b.txt', 'main line\n');
  const onMain = commitIn(mergeDir, 'feat: add the main line');
  mergeGit('update-ref', 'refs/remotes/origin/main', onMain);
  mergeGit('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  mergeGit('checkout', '-q', 'work');
  mergeIn(mergeDir, 'main', 'Merge branch main into work');
});

after(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(mergeDir, { recursive: true, force: true });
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

test('without origin/HEAD, the first-parent line is the line of HEAD and is not confirmed', () => {
  git('symbolic-ref', '--delete', 'refs/remotes/origin/HEAD');
  try {
    const result = run(dir, 'src/a.txt', '1', '1');
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, /^--- first-parent line: not confirmed: origin\/HEAD is not set, so the script read HEAD /m);
    assert.match(result.stdout, new RegExp(`^=== commit ${first}\\nlines: 1\\nlanding commit: this commit$`, 'm'));
  } finally {
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  }
});

test('a line from a merged pull request shows the merge commit as its landing commit, and both messages', () => {
  const result = run(mergeDir, 'a.txt', '2', '2');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^--- first-parent line: read, origin\/main$/m);
  assert.match(result.stdout, new RegExp(`^=== commit ${insideNew}\\nlines: 2\\nlanding commit: ${landingNew}$`, 'm'));
  assert.match(result.stdout, /^ {4}Why: reason inside the pull request$/m);
  assert.match(result.stdout, new RegExp(`^=== landing commit ${landingNew}\\nlines: 2\\ncommits of the lines: ${insideNew}\\n`, 'm'));
  assert.match(result.stdout, /^ {4}Why: reason of the pull request$/m);
  assert.match(result.stdout, new RegExp(`^=== landing commit ${landingNew}\\n(?:(?!===).*\\n)*? {4}\\+The design of the feature\\.$`, 'm'));
});

test('a merge commit with only a subject keeps the reason in the commit of its pull request', () => {
  const result = run(mergeDir, 'a.txt', '3', '3');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^landing commit: ${landingOld}$`, 'm'));
  assert.match(result.stdout, new RegExp(`^=== landing commit ${landingOld}\\n(?:.*\\n){3}--- message: read\\n {4}Merge pull request #6 from o/old$`, 'm'));
  assert.match(result.stdout, /^ {4}Why: reason of the old commit$/m);
});

test('a commit of main is its own landing commit, also on a branch that merged main into itself', () => {
  const result = run(mergeDir, 'b.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^landing commit: this commit$/m);
  assert.doesNotMatch(result.stdout, /^=== landing commit/m);
});

test('a commit that is not on the first-parent line has no landing commit', () => {
  const result = run(mergeDir, 'c.txt', '1', '1');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^landing commit: none, the commit is not on origin\/main$/m);
});

test('a merge commit that is a commit of the lines gets one block, with its diff against the first parent', () => {
  const result = run(mergeDir, 'e.txt', '1', '2');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^=== commit ${insideConflict}\\nlines: 2\\nlanding commit: ${landingConflict}$`, 'm'));
  assert.match(result.stdout, new RegExp(`^=== commit ${landingConflict}\\nlines: 1\\nlanding commit: this commit\\ncommits of the lines: ${insideConflict}$`, 'm'));
  assert.equal(result.stdout.match(new RegExp(`^=== (?:landing )?commit ${landingConflict}$`, 'gm')).length, 1);
  assert.match(result.stdout, new RegExp(`^=== commit ${landingConflict}\\n(?:(?!===).*\\n)*? {4}\\+The design of the conflicting pull request\\.$`, 'm'));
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
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Add a', html_url: 'https://github.com/o/r/pull/5', body, commits: 2, changed_files: 1, comments: 0, review_comments: 0 })],
    ['pr view 5', 'https://github.com/o/r/issues/7\n'],
    ['api repos/o/r/issues/comments/99', JSON.stringify(['https://github.com/o/r/issues/8#issuecomment-99', 'The reason in a comment.'])],
    ['api repos/o/r/pulls/comments/55', JSON.stringify(['https://github.com/o/r/pull/9#discussion_r55', 'The reason in a review comment.'])],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Issue seven', html_url: 'https://github.com/o/r/issues/7', body: 'The reason in issue seven.', comments: 0 })],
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

test('GitHub: the script counts the comments and reviews that it leaves out, and a failed count gives exit code 2', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api --paginate repos/o/r/pulls/5/reviews', '[12]\n[0]\n'],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: 'See #7, #9 and #10.', commits: 1, changed_files: 0, comments: 2, review_comments: 1 })],
    ['pr view 5', ''],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Seven', html_url: 'https://github.com/o/r/issues/7', body: 'Body seven.', comments: 3 })],
    ['api repos/o/r/issues/9', JSON.stringify({ title: 'Nine', html_url: 'https://github.com/o/r/pull/9', body: 'Body nine.', comments: 1, pull_request: {} })],
    ['api repos/o/r/pulls/9', JSON.stringify({ review_comments: 0 })],
    ['api --paginate repos/o/r/pulls/9/reviews', ghError('HTTP 502', '')],
    ['api repos/o/r/issues/10', JSON.stringify({ title: 'Ten', html_url: 'https://github.com/o/r/issues/10', body: 'Body ten.', comments: 0 })],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- discussion of pull request #5: left out: 2 comments, 1 review comment, 1 review with text$/m);
  assert.match(result.stdout, /^=== reference o\/r#7\n--- issue: read\n(?: {4}.*\n)+--- discussion: left out: 3 comments$/m);
  assert.match(result.stdout, /^=== reference o\/r#9\n--- pull request: read\n(?: {4}.*\n)+--- discussion: not counted: reviews: HTTP 502\. Left out: 1 comment$/m);
  assert.match(result.stdout, /^=== reference o\/r#10\n--- issue: read\n(?: {4}.*\n)+--- discussion: read, nothing left out$/m);
});

test('GitHub: a count that GitHub does not give is not counted, not 0', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: 'See #7 and #9.', commits: 1, changed_files: 0, comments: 0 })],
    ['pr view 5', ''],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Seven', html_url: 'https://github.com/o/r/issues/7', body: 'Body seven.' })],
    ['api repos/o/r/issues/9', JSON.stringify({ title: 'Nine', html_url: 'https://github.com/o/r/pull/9', body: 'Body nine.', comments: 0, pull_request: {} })],
    ['api repos/o/r/pulls/9', JSON.stringify({})],
    ['api --paginate repos/o/r/pulls/9/reviews', ''],
  ]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /^--- discussion of pull request #5: not counted: review comments: GitHub gave no count$/m);
  assert.match(result.stdout, /^=== reference o\/r#7\n--- issue: read\n(?: {4}.*\n)+--- discussion: not counted: comments: GitHub gave no count$/m);
  assert.match(result.stdout, /^=== reference o\/r#9\n--- pull request: read\n(?: {4}.*\n)+--- discussion: not counted: review comments: GitHub gave no count$/m);
});

test('GitHub: the counts of left-out comments do not hold the comments that a text links to', () => {
  const body = 'See #7, https://github.com/o/r/issues/7#issuecomment-71, https://github.com/o/r/pull/5#issuecomment-52 and https://github.com/o/r/pull/5#discussion_r51.';
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine(first, 'feat: first')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body, commits: 1, changed_files: 0, comments: 2, review_comments: 1 })],
    ['pr view 5', ''],
    ['api repos/o/r/issues/comments/71', JSON.stringify(['https://github.com/o/r/issues/7#issuecomment-71', 'Comment 71.'])],
    ['api repos/o/r/issues/comments/52', JSON.stringify(['https://github.com/o/r/pull/5#issuecomment-52', 'Comment 52.'])],
    ['api repos/o/r/pulls/comments/51', JSON.stringify(['https://github.com/o/r/pull/5#discussion_r51', 'Review comment 51.'])],
    ['api repos/o/r/issues/7', JSON.stringify({ title: 'Seven', html_url: 'https://github.com/o/r/issues/7', body: 'Body seven.', comments: 3 })],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /Comment 71\./);
  assert.match(result.stdout, /^--- discussion of pull request #5: left out: 1 comment$/m);
  assert.match(result.stdout, /^=== reference o\/r#7\n--- issue: read\n(?: {4}.*\n)+--- discussion: left out: 2 comments$/m);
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

test('GitHub: a squash commit confirms the pull request that merged as it', () => {
  const result = collectWithGitHub([
    [`api --paginate repos/o/r/commits/${first}/pulls`, '[5]\n'],
    ['api --paginate repos/o/r/pulls/5/commits', commitLine('a'.repeat(40), 'feat: inside\n\nWhy: reason inside the pull request')],
    ['api --paginate repos/o/r/pulls/5/files', ''],
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Squashed', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 1, changed_files: 0, merged_at: '2026-01-02T00:00:00Z', merge_commit_sha: first, comments: 0, review_comments: 0 })],
    ['pr view 5', ''],
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /^--- pull request: read, #5, merged as this commit$/m);
  assert.match(result.stdout, /^=== pull request #5$/m);
  assert.match(result.stdout, /^ {4}Why: reason inside the pull request$/m);
});

test('GitHub: a merge commit confirms its pull request, and the pull request is read once', () => {
  const pullRequest = { title: 'Old', html_url: 'https://github.com/o/r/pull/6', body: 'Why: reason in the description', commits: 1, changed_files: 0, comments: 0, review_comments: 0, merged_at: '2026-01-02T00:00:00Z', merge_commit_sha: landingOld, head: { sha: insideOld } };
  const result = collect({
    args: ['a.txt', '3', '3'],
    git: realGit(mergeDir),
    gh: fakeGh([
      ['repo view', 'o/r\n'],
      [`api --paginate repos/o/r/commits/${insideOld}/pulls`, '[6]\n'],
      [`api --paginate repos/o/r/commits/${landingOld}/pulls`, '[6]\n'],
      ['api --paginate repos/o/r/pulls/6/commits', commitLine(insideOld, 'feat: add the old line')],
      ['api --paginate repos/o/r/pulls/6/files', ''],
      ['api --paginate repos/o/r/pulls/6/reviews', ''],
      ['api repos/o/r/pulls/6', JSON.stringify(pullRequest)],
      ['pr view 6', ''],
    ]),
  });
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, new RegExp(`^=== pull request of commit ${insideOld}\\n--- pull request: read, #6$`, 'm'));
  assert.match(result.stdout, new RegExp(`^=== pull request of commit ${landingOld}\\n--- pull request: read, #6, merged as this commit$`, 'm'));
  assert.equal(result.stdout.match(/^=== pull request #6$/gm).length, 1);
});

// A stack of two pull requests that merges as one merge commit: #5 holds the lower commit, and the pull
// request above it holds the upper commit. GitHub gives #5 the merge commit and lists #5 for each commit
// of the stack. Both commits write a line of s.txt, so one run reads the lines of both pull requests.
test('GitHub: a merge commit of a stack confirms the lower pull request only for its own commits', () => {
  const stackDir = mkdtempSync(join(tmpdir(), 'trace-decision-stack-'));
  try {
    gitIn(stackDir, 'init', '-q');
    gitIn(stackDir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    gitIn(stackDir, 'config', 'core.autocrlf', 'false');
    writeIn(stackDir, 's.txt', 'base\n');
    commitIn(stackDir, 'feat: base');
    gitIn(stackDir, 'checkout', '-q', '-b', 'stack');
    writeIn(stackDir, 's.txt', 'base\nlower\n');
    const lower = commitIn(stackDir, 'feat: add the lower line');
    writeIn(stackDir, 's.txt', 'base\nlower\nupper\n');
    const upper = commitIn(stackDir, 'feat: add the upper line');
    gitIn(stackDir, 'checkout', '-q', 'main');
    const landing = mergeIn(stackDir, 'stack', 'feat: add the upper line\n\nWhy: reason of the upper pull request');

    const pullRequest = { title: 'Lower', html_url: 'https://github.com/o/r/pull/5', body: 'Why: reason of the lower pull request', commits: 1, changed_files: 0, merged_at: '2026-01-02T00:00:00Z', merge_commit_sha: landing, head: { sha: lower } };
    const result = collect({
      args: ['s.txt', '2', '3'],
      git: realGit(stackDir),
      gh: fakeGh([
        ['repo view', 'o/r\n'],
        [`api --paginate repos/o/r/commits/${lower}/pulls`, '[5]\n'],
        [`api --paginate repos/o/r/commits/${upper}/pulls`, '[5]\n'],
        [`api --paginate repos/o/r/commits/${landing}/pulls`, '[5]\n'],
        ['api --paginate repos/o/r/pulls/5/commits', commitLine(lower, 'feat: add the lower line')],
        ['api --paginate repos/o/r/pulls/5/files', ''],
        ['api repos/o/r/pulls/5', JSON.stringify(pullRequest)],
        ['pr view 5', ''],
      ]),
    });
    assert.equal(result.code, 2, result.stdout);
    assert.match(result.stdout, new RegExp(`^=== pull request of commit ${lower}\\n--- pull request: read, #5$`, 'm'));
    assert.match(result.stdout, new RegExp(`^=== pull request of commit ${upper}\\n--- pull request: not confirmed: #5 merged as the landing commit ${landing}, but its commit list does not hold this commit$`, 'm'));
    assert.match(result.stdout, new RegExp(`^=== pull request of commit ${landing}\\n--- pull request: not confirmed: #5 merged as this commit, but the second parent of the commit, ${upper}, is not its head$`, 'm'));
  } finally {
    rmSync(stackDir, { recursive: true, force: true });
  }
});

// In a clone of depth 1, Git shows the merge commit of the stack as a commit without parents.
test('GitHub: in a shallow clone, a merge commit of a stack does not confirm a lower pull request of the stack', () => {
  const shallowDir = mkdtempSync(join(tmpdir(), 'trace-decision-shallow-'));
  try {
    gitIn(mergeDir, 'branch', '-f', 'stack-landing', landingNew);
    gitIn(shallowDir, 'clone', '-q', '--depth', '1', '--branch', 'stack-landing', pathToFileURL(mergeDir).href, '.');
    const pullRequest = { title: 'Lower', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 1, changed_files: 0, merged_at: '2026-01-02T00:00:00Z', merge_commit_sha: landingNew, head: { sha: insideNew } };
    const result = collect({
      args: ['a.txt', '2', '2'],
      git: realGit(shallowDir),
      gh: fakeGh([
        ['repo view', 'o/r\n'],
        [`api --paginate repos/o/r/commits/${landingNew}/pulls`, '[5]\n'],
        ['api --paginate repos/o/r/pulls/5/commits', commitLine(insideNew, 'feat: add the feature line')],
        ['api repos/o/r/pulls/5', JSON.stringify(pullRequest)],
      ]),
    });
    assert.equal(result.code, 2, result.stdout);
    assert.match(result.stdout, new RegExp(`^=== pull request of commit ${landingNew}\\n--- pull request: not confirmed: #5 merged as this commit, but the second parent of the commit, ${insideNewDesign}, is not its head$`, 'm'));
  } finally {
    rmSync(shallowDir, { recursive: true, force: true });
  }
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
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'Both', html_url: 'https://github.com/o/r/pull/5', body: '', commits: 2, changed_files: 0, comments: 0, review_comments: 0 })],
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
    ['api --paginate repos/o/r/pulls/5/reviews', ''],
    ['api repos/o/r/pulls/5', JSON.stringify({ title: 'T', html_url: 'https://github.com/o/r/pull/5', body: '<!-- hint -->\n## Why\n\nThe reason.\n\n## Checks\n\n- [x] done\n', commits: 1, changed_files: 0, comments: 0, review_comments: 0 })],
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
