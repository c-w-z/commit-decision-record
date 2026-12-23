import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, realGit } from './pr-history-lib.mjs';

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

const lines10 = (changes = {}) => Array.from({ length: 10 }, (_, i) => changes[i + 1] ?? `line ${i + 1}`).join('\n') + '\n';

let root;
let work;
let clone;
// main at the fork, main after it moved, the reviewed commit, the head of the same branch,
// the reviewed commit of the rewritten branch, and the head after the rewrite.
let fork;
let mainMoved;
let reviewed;
let head;
let rewrittenReviewed;
let rewrittenHead;

function gitIn(cwd, ...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
}

function commitIn(cwd, files, message) {
  for (const [path, text] of Object.entries(files)) writeFileSync(join(cwd, path), text);
  gitIn(cwd, 'add', '-A');
  gitIn(cwd, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  return gitIn(cwd, 'rev-parse', 'HEAD');
}

before(() => {
  root = mkdtempSync(join(tmpdir(), 'review-pr-'));
  const origin = join(root, 'origin.git');
  work = join(root, 'work');
  clone = join(root, 'clone');
  gitIn(root, 'init', '-q', '--bare', origin);
  // GitHub serves any commit of the repo by its hash, also after a force-push.
  gitIn(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  gitIn(root, 'init', '-q', '-b', 'main', work);
  gitIn(work, 'config', 'core.autocrlf', 'false');
  gitIn(work, 'remote', 'add', 'origin', origin);
  fork = commitIn(work, { 'x.txt': 'x\n', 'y.txt': lines10(), 'w.txt': 'w\n' }, 'base');

  // A branch with two commits: the review read the first.
  gitIn(work, 'switch', '-q', '-c', 'feature');
  reviewed = commitIn(work, { 'x.txt': 'x reviewed\n', 'y.txt': lines10({ 2: 'two' }) }, 'first');
  head = commitIn(work, { 'x.txt': 'x fixed\n', 'z.txt': 'z\n' }, 'fix');

  // A rewritten branch: the review read its first version. Then main moved and the branch was
  // rebased on it. The PR change of y.txt stays the same, x.txt changes, v.txt leaves the PR.
  gitIn(work, 'switch', '-q', '-c', 'rewritten', fork);
  rewrittenReviewed = commitIn(work, { 'x.txt': 'x old\n', 'y.txt': lines10({ 2: 'two' }), 'v.txt': 'v\n' }, 'old version');
  gitIn(work, 'push', '-q', 'origin', 'rewritten');
  gitIn(work, 'switch', '-q', 'main');
  mainMoved = commitIn(work, { 'y.txt': lines10({ 9: 'nine' }), 'w.txt': 'w moved\n' }, 'main moves');
  gitIn(work, 'switch', '-q', '-c', 'rewritten-new', mainMoved);
  rewrittenHead = commitIn(work, { 'x.txt': 'x new\n', 'y.txt': lines10({ 2: 'two', 9: 'nine' }) }, 'new version');
  gitIn(work, 'push', '-q', '--force', 'origin', 'rewritten-new:rewritten', 'main', 'feature');

  // A clone after the force-push does not have the reviewed commit of the rewritten branch.
  // --no-local: a local clone copies all objects, also those that no branch holds.
  gitIn(root, 'clone', '-q', '--no-local', origin, clone);
});

after(() => rmSync(root, { recursive: true, force: true }));

const PR = { html_url: 'https://github.com/o/r/pull/7', state: 'open', user: { login: 'author' } };

function pull(baseSha, headSha) {
  return { ...PR, base: { ref: 'main', sha: baseSha }, head: { sha: headSha } };
}

function review(id, commit, extra = {}) {
  return { id, user: { login: 'reviewer' }, state: 'COMMENTED', commit_id: commit, submitted_at: `2026-01-0${id}T00:00:00Z`, body: '', html_url: `https://github.com/o/r/pull/7#pullrequestreview-${id}`, ...extra };
}

function comment(id, reviewId, commit, extra = {}) {
  return {
    id, pull_request_review_id: reviewId, in_reply_to_id: null, user: { login: 'reviewer' }, path: 'x.txt',
    line: null, original_line: 1, original_commit_id: commit, created_at: `2026-01-0${reviewId}T00:00:00Z`,
    body: `comment ${id}`, html_url: `https://github.com/o/r/pull/7#discussion_r${id}`, ...extra,
  };
}

// gh reads the pages after the first only if the command and the query agree with "--paginate" in `gh api --help`.
function readsAllThreadPages(args) {
  const query = args.find((arg) => arg.startsWith('query=')) ?? '';
  const pageInfo = /\bpageInfo\s*\{([^}]*)\}/.exec(query)?.[1] ?? '';
  return args.includes('--paginate') && /\$endCursor\s*:\s*String\b/.test(query) && /\bafter\s*:\s*\$endCursor\b/.test(query)
    && /\bhasNextPage\b/.test(pageInfo) && /\bendCursor\b/.test(pageInfo);
}

// lists: the records of each GitHub list. failures: a list name and the records that gh wrote before the failure.
function fakeGh(pr, lists = {}, failures = {}) {
  return (args) => {
    const endpoint = args.find((arg) => arg.startsWith('repos/'));
    if (/\/pulls\/\d+$/.test(endpoint)) return JSON.stringify(pr);
    const name = args.includes('graphql') ? 'threads' : endpoint.endsWith('/reviews') ? 'reviews' : endpoint.endsWith('/timeline') ? 'timeline'
      : endpoint.endsWith('/commits') ? 'commits' : endpoint.includes('/pulls/') ? 'comments' : 'conversation';
    let rows = lists[name] ?? [];
    if (name === 'threads' && !readsAllThreadPages(args)) rows = rows.slice(0, 100);
    const text = rows.map((row) => `${JSON.stringify(row)}\n`).join('');
    if (name in failures) {
      throw Object.assign(new Error('failed'), { stdout: failures[name].map((row) => `${JSON.stringify(row)}\n`).join(''), stderr: 'gh: HTTP 502' });
    }
    return text;
  };
}

function runIn(cwd, args, gh) {
  return collect({ args, git: realGit(cwd), gh });
}

test('a pull request without reviews has nothing to compare', () => {
  const result = runIn(work, ['7'], fakeGh(pull(fork, head)));
  assert.equal(result.code, 0);
  assert.match(result.stdout, /--- comparison: none, no earlier review round/);
});

test('replies go to their threads, and the comparison lists each file of the PR change', () => {
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), {
    reviews: [review(1, reviewed, { body: 'Round one' }), review(2, head)],
    comments: [comment(10, 1, reviewed), comment(11, 2, head, { in_reply_to_id: 10, user: { login: 'author' }, body: 'Fixed' })],
    threads: [{ id: 'T10', isResolved: false, comments: { nodes: [{ url: comment(10, 1, reviewed).html_url }] } }],
    conversation: [{ user: { login: 'author' }, created_at: '2026-01-03T00:00:00Z', html_url: 'https://github.com/o/r/pull/7#issuecomment-1', body: 'Response' }],
  }));
  assert.equal(result.code, 0, result.stdout);
  // The review with only a reply is not a round.
  assert.match(result.stdout, /=== review round 1 of 1\n/);
  assert.match(result.stdout, new RegExp(`--- commit: ${reviewed}, in the history of the head`));
  assert.match(result.stdout, /--- thread: x\.txt:1 at \w{12}, outdated, T10, unresolved\n {4}reviewer, .*\n {4}comment 10\n--- reply\n {4}author \(PR author\), .*\n {4}Fixed/);
  assert.match(result.stdout, /=== conversation\n--- comment\n {4}author \(PR author\)/);
  assert.match(result.stdout, /--- merge base: \w+ at the earlier commit, the same at the head/);
  assert.match(result.stdout, /changed {14}x\.txt/);
  assert.match(result.stdout, /added to the PR {6}z\.txt/);
  assert.match(result.stdout, /--- same: 1 file with the same PR change/);
});

test('a thread is short only when its last reply closes it in a later round', () => {
  const thread = (id, isResolved) => ({ id: `T${id}`, isResolved, comments: { nodes: [{ url: `https://github.com/o/r/pull/7#discussion_r${id}` }] } });
  const reply = (id, to, reviewId, body, login = 'reviewer') => comment(id, reviewId, head, { in_reply_to_id: to, user: { login }, body });
  const lists = {
    // Review 3 has only a reply of the author, so it is not a round.
    reviews: [review(1, reviewed), review(2, head), review(3, head)],
    comments: [
      comment(10, 1, reviewed, { body: '\nAct on: first line\n\ndetails of 10' }), reply(11, 10, 1, 'Declined', 'author'), reply(12, 10, 2, 'Outcome: fixed\nVerified in abc'),
      comment(20, 1, reviewed, { body: 'open finding\ndetails of 20' }),
      comment(30, 2, head, { body: 'last round\ndetails of 30' }),
      comment(40, 1, reviewed, { body: 'claimed fix\ndetails of 40' }), reply(41, 40, 2, 'Outcome: open'), reply(42, 40, 3, 'Fixed in abc', 'author'),
      comment(50, 1, reviewed, { body: 'resolved without a reply\ndetails of 50' }), reply(51, 50, 2, 'Outcome: open'),
      comment(60, 1, reviewed, { body: 'no outcome line\ndetails of 60' }), reply(61, 60, 2, 'Looks fixed'),
      comment(70, 1, reviewed, { body: 'reply after a close\ndetails of 70' }), reply(71, 70, 2, 'Outcome: fixed'), reply(72, 70, 3, 'It broke again', 'author'),
      comment(80, 1, reviewed, { body: 'Must the command accept empty input?\ndetails of 80' }), reply(81, 80, 2, 'Outcome: no fix needed\nEmpty input means stdin.'),
    ],
    threads: [thread(10, false), thread(20, false), thread(30, true), thread(40, true), thread(50, true), thread(60, true), thread(70, true), thread(80, false)],
  };
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), lists));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /=== review round 2 of 2\n/);
  assert.match(result.stdout, /T10, unresolved, short\n {4}reviewer, .*discussion_r10\n {4}Act on: first line\n--- left out: 1 earlier reply\n--- reply\n {4}reviewer, .*\n {4}Outcome: fixed\n {4}Verified in abc\n/);
  assert.doesNotMatch(result.stdout, /details of 10|Declined/);
  assert.match(result.stdout, /T20, unresolved\n.*\n {4}open finding\n {4}details of 20/);
  assert.match(result.stdout, /T30, resolved\n.*\n {4}last round\n {4}details of 30/);
  assert.match(result.stdout, /T80, unresolved, short\n.*\n {4}Must the command accept empty input\?\n--- reply\n.*\n {4}Outcome: no fix needed\n {4}Empty input means stdin\.\n/);
  assert.doesNotMatch(result.stdout, /details of 80/);
  // The author resolved these threads after the reviewer left them open, or the reply has no outcome line.
  assert.match(result.stdout, /T40, resolved\n.*\n {4}claimed fix\n {4}details of 40\n--- reply\n.*\n {4}Outcome: open\n--- reply\n.*\n {4}Fixed in abc/);
  assert.match(result.stdout, /T50, resolved\n.*\n {4}resolved without a reply\n {4}details of 50/);
  assert.match(result.stdout, /T60, resolved\n.*\n {4}no outcome line\n {4}details of 60/);
  // A reply after a closing outcome keeps the finding open.
  assert.match(result.stdout, /T70, resolved\n.*\n {4}reply after a close\n {4}details of 70/);
});

test('a missing thread never takes the resolution of another thread, even after a failed page', () => {
  const first = comment(10, 1, reviewed);
  const second = comment(12, 1, reviewed);
  const threads = [{ id: 'T12', isResolved: true, comments: { nodes: [{ url: second.html_url }] } }];
  for (const failures of [{}, { threads }]) {
    const result = runIn(work, ['7'], fakeGh(pull(fork, head), {
      reviews: [review(1, reviewed)], comments: [first, second], threads,
    }, failures));
    assert.equal(result.code, 2);
    assert.match(result.stdout, /ID and resolution unknown\n.*discussion_r10\n    comment 10/);
    assert.match(result.stdout, /T12, resolved\n.*discussion_r12\n    comment 12/);
    if (failures.threads) assert.match(result.stdout, /review threads: not read in full: gh: HTTP 502/);
  }
});

test('a thread after the first page of 100 keeps its ID and resolution', () => {
  const comments = Array.from({ length: 101 }, (_, i) => comment(1000 + i, 1, reviewed));
  const threads = comments.map(({ id, html_url }) => ({ id: `T${id}`, isResolved: id === 1100, comments: { nodes: [{ url: html_url }] } }));
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), { reviews: [review(1, reviewed)], comments, threads }));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /T1100, resolved\n.*discussion_r1100\n {4}comment 1100/);
});

test('after a rebase, the comparison leaves out the changes of the base branch and fetches the reviewed commit', () => {
  assert.throws(() => gitIn(clone, 'cat-file', '-e', `${rewrittenReviewed}^{commit}`));
  const result = runIn(clone, ['7'], fakeGh(pull(mainMoved, rewrittenHead), { reviews: [review(1, rewrittenReviewed, { body: 'Old' })] }));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, new RegExp(`--- commit: ${rewrittenReviewed}, not in the history of the head`));
  assert.match(result.stdout, new RegExp(`--- merge base: ${fork} at the earlier commit, ${mainMoved} at the head`));
  assert.match(result.stdout, /changed {14}x\.txt/);
  assert.match(result.stdout, /removed from the PR {2}v\.txt/);
  assert.match(result.stdout, /same change, new base {2}y\.txt/);
  assert.doesNotMatch(result.stdout, /w\.txt/);
});

test('--reviewed replaces the commit of the last round', () => {
  const result = runIn(work, ['--reviewed', reviewed, '7'], fakeGh(pull(fork, head), { reviews: [review(1, head, { body: 'Latest' })] }));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, new RegExp(`--- compared: ${reviewed} \\(--reviewed\\)`));
  assert.match(result.stdout, /added to the PR {6}z\.txt/);
});

test('a commit that is not on origin makes the comparison incomplete', () => {
  const missing = 'f'.repeat(40);
  const result = runIn(clone, ['7'], fakeGh(pull(fork, head), { reviews: [review(1, missing, { body: 'Gone' })] }));
  assert.equal(result.code, 2);
  assert.match(result.stdout, new RegExp(`--- commit: ${missing}, not available: `));
  assert.match(result.stdout, /--- comparison: not read: commit f+ is not available/);
});

test('a review without a commit makes the result incomplete', () => {
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), { reviews: [review(1, null, { body: 'No commit' })] }));
  assert.equal(result.code, 2);
  assert.match(result.stdout, /--- commit: not read: GitHub gives no commit/);
  assert.match(result.stdout, /--- comparison: not read: the last review round has no commit/);
});

test('a failed page keeps the records that gh wrote, and says that the list is not complete', () => {
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), {}, { reviews: [review(1, reviewed, { body: 'Page one' })] }));
  assert.equal(result.code, 2);
  assert.match(result.stdout, /--- reviews: not read in full: gh: HTTP 502/);
  assert.match(result.stdout, /Page one/);
});

for (const event of ['base_ref_changed', 'automatic_base_change_succeeded']) {
  for (const sameHead of [true, false]) {
    test(`${event} after review makes comparison incomplete (same head: ${sameHead})`, () => {
      const result = runIn(work, ['7'], fakeGh(pull(mainMoved, rewrittenHead), {
        reviews: [review(1, sameHead ? rewrittenHead : rewrittenReviewed, { body: 'Round' })],
        timeline: [{ event, created_at: '2026-01-05T00:00:00Z' }],
      }));
      assert.equal(result.code, 2);
      assert.match(result.stdout, /--- base branch: changed at 2026-01-05/);
    });
  }
  test(`${event} before review does not affect the comparison`, () => {
    const result = runIn(work, ['7'], fakeGh(pull(fork, head), {
      reviews: [review(1, reviewed, { body: 'Round' })],
      timeline: [{ event, created_at: '2025-12-31T00:00:00Z' }],
    }));
    assert.equal(result.code, 0, result.stdout);
    assert.doesNotMatch(result.stdout, /--- base branch: changed/);
  });
}

const issueComment = (id, login, time, body) => ({ id, user: { login }, created_at: time, html_url: `https://github.com/o/r/pull/7#issuecomment-${id}`, body });

test('--before-review prints the title, body and commits, and only the comments of the PR author before the first round', () => {
  const noGit = () => { throw new Error('git must not run'); };
  const gh = fakeGh({ ...pull(fork, head), title: 'Add x', body: '## Why\n\nBecause\n0123456789012345678901234567890123456789', commits: 2 }, {
    reviews: [review(2, head, { body: 'Round' })],
    commits: [{ sha: 'a'.repeat(40), message: 'feat: first\n\nWhy the first' }, { sha: head, message: 'fix: second' }],
    conversation: [
      issueComment(1, 'author', '2026-01-01T00:00:00Z', 'For the reviewer'),
      issueComment(2, 'someone', '2026-01-01T01:00:00Z', 'Other user'),
      issueComment(3, 'author', '2026-01-03T00:00:00Z', 'Response to the round'),
    ],
  });
  const result = collect({ args: ['--before-review', '7'], git: noGit, gh });
  assert.equal(result.code, 0, result.stdout);
  // A line of the body that looks like a hash stays in the body record.
  assert.match(result.stdout, / {4}title: Add x\n--- body\n {4}## Why\n {4}\n {4}Because\n {4}0123456789012345678901234567890123456789\n--- reviews: read/);
  assert.match(result.stdout, /--- commits: read\n/);
  assert.match(result.stdout, new RegExp(`=== commits of the pull request\\n--- commit: a{40}\\n {4}feat: first\\n {4}\\n {4}Why the first\\n--- commit: ${head}\\n {4}fix: second\\n=== comments`));
  assert.match(result.stdout, /For the reviewer/);
  assert.doesNotMatch(result.stdout, /Other user|Response to the round|=== comparison|=== review round/);
});

test('--before-review exits with 2 when the commit list does not describe the reported head', () => {
  const one = { sha: 'a'.repeat(40), message: 'one' };
  const other = { sha: 'b'.repeat(40), message: 'other' };
  const cases = [
    // GitHub lists at most 250 commits.
    [251, [one], /the PR has 251 commits, and GitHub listed 1/],
    // A push after the read of the PR added a commit.
    [1, [{ sha: head, message: 'head' }, other], /the PR has 1 commits, and GitHub listed 2/],
    // A force push after the read of the PR replaced the head.
    [2, [one, other], new RegExp(`the list does not have the head ${head}`)],
  ];
  for (const [count, commits, message] of cases) {
    const result = runIn(work, ['--before-review', '7'], fakeGh({ ...pull(fork, head), commits: count }, { commits }));
    assert.equal(result.code, 2, result.stdout);
    assert.match(result.stdout, /--- commits: not read in full: /);
    assert.match(result.stdout, message);
    assert.match(result.stdout, /--- body: none/);
  }
});

test('without --before-review, the comments before the first round are left out and the others stay', () => {
  const result = runIn(work, ['7'], fakeGh(pull(fork, head), {
    reviews: [review(2, reviewed, { body: 'Round' })],
    conversation: [
      issueComment(1, 'author', '2026-01-01T00:00:00Z', 'For the reviewer'),
      issueComment(2, 'someone', '2026-01-01T01:00:00Z', 'Other user'),
      issueComment(3, 'author', '2026-01-03T00:00:00Z', 'Response to the round'),
    ],
  }));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /--- left out: 1 comment of the PR author before the first review round/);
  assert.doesNotMatch(result.stdout, /For the reviewer/);
  assert.match(result.stdout, /Other user/);
  assert.match(result.stdout, /Response to the round/);
});

test('without a review round, every comment of the PR author is before the first round', () => {
  const result = runIn(work, ['--before-review', '7'], fakeGh({ ...pull(fork, head), commits: 1 }, {
    commits: [{ sha: head, message: 'fix' }],
    conversation: [issueComment(1, 'author', '2026-01-09T00:00:00Z', 'Late comment')],
  }));
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /--- first review round: none/);
  assert.match(result.stdout, /Late comment/);
});

test('--before-review exits with 2 when a list is not complete', () => {
  // The commit list is complete, so only the conversation makes the result incomplete.
  const result = runIn(work, ['--before-review', '7'], fakeGh({ ...pull(fork, head), commits: 1 }, { commits: [{ sha: head, message: 'fix' }] }, { conversation: [] }));
  assert.equal(result.code, 2);
  assert.match(result.stdout, /--- commits: read\n/);
  assert.match(result.stdout, /--- conversation: not read: gh: HTTP 502/);
});

test('wrong input exits with 1 and prints nothing on stdout', () => {
  for (const args of [[], ['abc'], ['7', '8'], ['--reviewed'], ['--other', '7'], ['--reviewed', 'nope', '7'], ['--before-review', '--reviewed', reviewed, '7']]) {
    const result = runIn(work, args, fakeGh(pull(fork, head)));
    assert.equal(result.code, 1, args.join(' '));
    assert.equal(result.stdout, '');
  }
  const unreadable = runIn(work, ['7'], () => { throw Object.assign(new Error('x'), { stderr: 'gh: Not Found (HTTP 404)' }); });
  assert.equal(unreadable.code, 1);
  assert.match(unreadable.stderr, /cannot read pull request #7: gh: Not Found/);
});
