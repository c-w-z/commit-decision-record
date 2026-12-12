import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = fileURLToPath(new URL('./fix-history.mjs', import.meta.url));
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

// A repo whose origin/HEAD points to origin/main. See the before() hook.
let dir;
// A repo with no origin/HEAD.
let noOrigin;
let outside;
// Shallow clones of dir: depth 1 (detached HEAD) and depth 2 (with origin/HEAD).
let shallow1;
let shallow2;
// A repo with a shallow boundary on another branch, while HEAD reaches its real root.
let shallowOther;
// The subjects of the commits that changed src/long.txt, newest first.
const longSubjects = [];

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
}

function initIn(cwd) {
  gitIn(cwd, 'init', '-q');
  gitIn(cwd, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  gitIn(cwd, 'config', 'core.autocrlf', 'false');
}

const git = (...args) => gitIn(dir, ...args);
const write = (path, text) => writeIn(dir, path, text);
const commit = (message) => commitIn(dir, message);
const merge = (branch, message) => git('-c', 'commit.gpgsign=false', 'merge', '-q', '--no-ff', '-m', message, branch);

function run(cwd, ...args) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'review-design-'));
  noOrigin = mkdtempSync(join(tmpdir(), 'review-design-no-origin-'));
  outside = mkdtempSync(join(tmpdir(), 'review-design-outside-'));
  initIn(dir);
  write('src/a.txt', 'one\ntwo\nthree\n');
  write('src/gone.txt', 'gone\n');
  commit('feat: add a');
  git('rm', '-q', 'src/gone.txt');
  commit('refactor: delete gone');

  // Pull request #7 changes src/a.txt. main changes another file meanwhile, so src/a.txt of the merge
  // commit matches its second parent. Git leaves out such a merge commit without --first-parent.
  git('checkout', '-q', '-b', 'feature');
  write('src/a.txt', 'one\ntwo\nthree\nfour\n');
  commit('fix: add four');
  write('src/b.txt', 'b\n');
  commit('docs: inside the pull request');
  git('checkout', '-q', 'main');
  write('src/other.txt', 'other\n');
  commit('docs: other');
  merge('feature', 'Merge pull request #7');

  // Pull request #8 does not change src/a.txt, but main changes it meanwhile. The merge commit then
  // differs from its second parent at src/a.txt, and is not a landing commit of src/a.txt.
  git('checkout', '-q', '-b', 'unrelated');
  write('src/c.txt', 'c\n');
  commit('feat: add c');
  git('checkout', '-q', 'main');
  write('src/a.txt', 'ONE\ntwo\nthree\nfour\n');
  commit('fix: direct push');
  merge('unrelated', 'Merge pull request #8');

  // More commits than the limit that step 1 of the skill had.
  for (let i = 1; i <= 35; i++) {
    write('src/long.txt', `${i}\n`);
    const subject = `fix: long ${i}`;
    commit(subject);
    longSubjects.unshift(subject);
  }

  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  // A local commit that origin/main does not have.
  write('src/a.txt', 'ONE\ntwo\nthree\nfour\nlocal\n');
  write('src/local.txt', 'local\n');
  commit('feat: local only');

  initIn(noOrigin);
  writeIn(noOrigin, 'x.txt', 'x\n');
  commitIn(noOrigin, 'feat: add x');

  const dirUrl = pathToFileURL(dir).href;
  shallow1 = mkdtempSync(join(tmpdir(), 'review-design-shallow1-'));
  initIn(shallow1);
  gitIn(shallow1, 'fetch', '-q', '--depth=1', dirUrl, 'refs/remotes/origin/main');
  gitIn(shallow1, 'checkout', '-q', '--detach', 'FETCH_HEAD');

  shallow2 = mkdtempSync(join(tmpdir(), 'review-design-shallow2-'));
  gitIn(shallow2, 'clone', '-q', '--depth=2', '--branch', 'main', dirUrl, '.');
  gitIn(shallow2, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');

  // Another branch fetched at depth 1 creates .git/shallow, while main reaches the real root.
  shallowOther = mkdtempSync(join(tmpdir(), 'review-design-shallow-other-'));
  initIn(shallowOther);
  writeIn(shallowOther, 'y.txt', 'y\n');
  commitIn(shallowOther, 'feat: root y');
  gitIn(shallowOther, 'fetch', '-q', '--depth=1', dirUrl, 'refs/remotes/origin/main:refs/heads/shallow-branch');
});

after(() => {
  for (const path of [dir, noOrigin, outside, shallow1, shallow2, shallowOther]) {
    rmSync(path, { recursive: true, force: true });
  }
});

// The subject of each commit line, without the hash.
function subjects(stdout) {
  return stdout
    .split('\n')
    .filter((line) => /^[0-9a-f]{7,} /.test(line))
    .map((line) => line.replace(/^\S+ /, ''));
}

// The --numstat lines after the line of the commit with the subject.
function numstat(stdout, subject) {
  const lines = stdout.split('\n');
  const start = lines.findIndex((line) => line.endsWith(` ${subject}`));
  assert.notEqual(start, -1, stdout);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^[0-9a-f]{7,} /.test(line));
  return rest.slice(0, end === -1 ? undefined : end).filter((line) => line !== '');
}

test('lists the landing commits of origin/HEAD that changed the path, with their --numstat lines', () => {
  const result = run(dir, 'src/a.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^--- first-parent line: origin\/main\n/);
  assert.deepEqual(subjects(result.stdout), ['fix: direct push', 'Merge pull request #7', 'feat: add a']);
  assert.deepEqual(numstat(result.stdout, 'fix: direct push'), ['1\t1\tsrc/a.txt']);
});

test('a merge commit whose path matches its second parent is listed, with the diff against its first parent', () => {
  const result = run(dir, 'src');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(numstat(result.stdout, 'Merge pull request #7'), ['1\t0\tsrc/a.txt', '1\t0\tsrc/b.txt']);
  assert.ok(!subjects(result.stdout).includes('fix: add four'), result.stdout);
  assert.ok(!subjects(result.stdout).includes('docs: inside the pull request'), result.stdout);
});

test('a merge commit that did not change the path against its first parent is not listed', () => {
  const result = run(dir, 'src/a.txt');
  assert.ok(!subjects(result.stdout).includes('Merge pull request #8'), result.stdout);
});

test('a commit that origin/HEAD does not have is not listed', () => {
  const result = run(dir, 'src/a.txt');
  assert.ok(!subjects(result.stdout).includes('feat: local only'), result.stdout);
  const local = run(dir, 'src/local.txt');
  assert.equal(local.status, 1);
  assert.equal(local.stdout, '');
  assert.match(local.stderr, /No commit on the first-parent line of origin\/main changed src\/local\.txt\./);
});

test('without origin/HEAD, the script reads HEAD', () => {
  const result = run(noOrigin, 'x.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^--- first-parent line: HEAD\n/);
  assert.deepEqual(subjects(result.stdout), ['feat: add x']);
});

test('a deleted path gives its history', () => {
  const result = run(dir, 'src/gone.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(subjects(result.stdout), ['refactor: delete gone', 'feat: add a']);
  assert.deepEqual(numstat(result.stdout, 'refactor: delete gone'), ['0\t1\tsrc/gone.txt']);
});

test('the path starts at the repo root, also from a subfolder', () => {
  const result = run(join(dir, 'src'), 'src/a.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(subjects(result.stdout).length, 3, result.stdout);
});

test('the script reads the whole history, with no limit', () => {
  const result = run(dir, 'src/long.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(subjects(result.stdout), longSubjects);
});

test('a path that no commit changed is an error', () => {
  const result = run(dir, 'src/missing.txt');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /No commit on the first-parent line of origin\/main changed src\/missing\.txt\. Check the path\./);
});

test('a path from the current folder, not from the repo root, is an error', () => {
  const result = run(join(dir, 'src'), 'a.txt');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
});

test('a folder outside a Git repo is an error', () => {
  const result = run(outside, 'src/a.txt');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.notEqual(result.stderr, '');
});

test('--help prints the usage, and a wrong argument is an error', () => {
  const help = run(dir, '--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node \.agents\/skills\/review-design\/scripts\/fix-history\.mjs <path>/);
  for (const args of [[], ['src/a.txt', 'src/gone.txt'], ['--max', '30'], ['']]) {
    const wrong = run(dir, ...args);
    assert.equal(wrong.status, 1, JSON.stringify(args));
    assert.equal(wrong.stdout, '', JSON.stringify(args));
    assert.match(wrong.stderr, /Give one <path>/, JSON.stringify(args));
  }
});

test('a depth-1 shallow clone reports incomplete history with exit 2 and does not diff the boundary against the empty tree', () => {
  const boundary = gitIn(shallow1, 'rev-parse', '--short', 'HEAD');
  const result = run(shallow1, 'src/a.txt');
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(
    result.stdout,
    `--- first-parent line: HEAD, not read in full: shallow clone stops at ${boundary}\n`,
  );

  const missing = run(shallow1, 'src/missing.txt');
  assert.equal(missing.status, 2, missing.stderr);
  assert.equal(
    missing.stdout,
    `--- first-parent line: HEAD, not read in full: shallow clone stops at ${boundary}\n`,
  );
  assert.match(missing.stderr, /src\/missing\.txt is not in the shallow clone\..*"git fetch --unshallow origin"/);
});

test('a deeper shallow clone keeps commits newer than the boundary, excludes the boundary, and exits with 2', () => {
  const boundary = gitIn(shallow2, 'rev-parse', '--short', 'origin/main~1');

  const changed = run(shallow2, 'src/local.txt');
  assert.equal(changed.status, 2, changed.stderr);
  assert.equal(changed.stderr, '');
  assert.match(
    changed.stdout,
    new RegExp(`^--- first-parent line: origin/main, not read in full: shallow clone stops at ${boundary}\\n`),
  );
  assert.deepEqual(subjects(changed.stdout), ['feat: local only']);
  assert.deepEqual(numstat(changed.stdout, 'feat: local only'), ['1\t0\tsrc/local.txt']);

  // src/long.txt changed in origin/main~1 (the boundary commit), not in feat: local only.
  const atBoundary = run(shallow2, 'src/long.txt');
  assert.equal(atBoundary.status, 2, atBoundary.stderr);
  assert.equal(atBoundary.stderr, '');
  assert.deepEqual(subjects(atBoundary.stdout), []);
  assert.equal(
    atBoundary.stdout,
    `--- first-parent line: origin/main, not read in full: shallow clone stops at ${boundary}\n`,
  );
});

test('a shallow repo whose checked ref reaches a real root commit reports complete history', () => {
  const result = run(shallowOther, 'y.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^--- first-parent line: HEAD\n/);
  assert.deepEqual(subjects(result.stdout), ['feat: root y']);
});
