// The logic of previous-reviews.mjs. Tests call collect() with a fake gh, so they need no network.
import { execFileSync } from 'node:child_process';

export const HELP = `Usage: node "<script>" [--before-review | --reviewed <commit>] <pr>

Run in the target repo with Git and an authenticated GitHub CLI (gh).
Example: node "<script>" 36

A round is a submitted review with text, an approval, a change request or a new thread.
Replies alone do not start a round.

  --before-review      Show the PR and the author's conversation comments before the first round.
                       Without a round, show all author comments. This filter uses time and author,
                       not content. It can include a review that the author posted as a comment.
                       Do not fetch or compare commits.
  --reviewed <commit>  Compare from this commit instead of the last round. Use a local commit
                       or a full hash on origin.
  --help               Print this text.

Without --before-review, show rounds, threads, replies and the remaining conversation.
Fetch missing commits from origin without changing branches. Compare each version's diff
from its merge base with the current PR base. A rebase can change that merge base.

Output:
  === starts a block. --- gives a record or source status. Git and GitHub text is indented.
  Each review gives the commit and its relation to the head. A thread gives the original
  location, GraphQL thread ID and resolution. Outdated refers to the lines, not resolution.
  The comparison lists files with different PR changes, including additions and removals.
  "same change, new base" means the patch matches but the base content differs.
  The final count covers identical PR changes with identical base content.

Exit codes:
  0  Complete for the requested mode.
  1  Invalid input or unreadable PR. See stderr.
  2  Incomplete evidence. Check the source and comparison lines for missing data or a change
     of base branch. The output retains the available evidence.
`;

class InputError extends Error {}

function fail(message) {
  throw new InputError(message);
}

export function errorText(error) {
  return (error.stderr || error.message).toString().trim().replace(/[\r\n\u2028\u2029]+/g, ' ') || 'command failed';
}

function lines(text) {
  return text.split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line !== '');
}

function indent(text) {
  return text.replace(/\r\n?/g, '\n').split('\n').map((line) => `    ${line}`).join('\n');
}

function short(hash) {
  return hash.slice(0, 12);
}

export function realGit(cwd) {
  return (args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
}

export function realGh(cwd) {
  return (args) =>
    execFileSync('gh', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
}

// Returns { code, stdout, stderr }. git and gh take a list of arguments and return stdout, or throw.
export function collect({ args, git, gh }) {
  try {
    return run(args, git, gh);
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    return { code: 1, stdout: '', stderr: `error: ${error.message}\n` };
  }
}

function parseArgs(args) {
  let reviewed;
  let beforeReview = false;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--before-review') {
      beforeReview = true;
    } else if (args[i] === '--reviewed') {
      if (i + 1 >= args.length) fail('--reviewed needs a commit');
      reviewed = args[++i];
    } else if (args[i].startsWith('-')) {
      fail(`unknown option ${args[i]}`);
    } else {
      rest.push(args[i]);
    }
  }
  if (rest.length !== 1) fail('give one pull request number');
  if (!/^[1-9]\d*$/.test(rest[0])) fail(`not a pull request number: ${rest[0]}`);
  if (beforeReview && reviewed) fail('--before-review cannot go with --reviewed');
  return { number: rest[0], reviewed, beforeReview };
}

function commentText(comment, prAuthor) {
  return indent(`${authorName(comment.user?.login, prAuthor)}, ${comment.created_at}, ${comment.html_url}\n${comment.body ?? ''}`);
}

// GitHub lists come in pages. gh writes each page before it reads the next, so a failed page can
// leave complete records on stdout. Returns the records read and why the list is not complete, or undefined.
function readList(gh, endpoint, fields = [], rowsQuery = '.[]') {
  let stdout;
  let gap;
  try {
    stdout = gh(['api', '--paginate', endpoint, ...fields, '--jq', `${rowsQuery} | @json`]);
  } catch (failure) {
    stdout = failure.stdout?.toString() ?? '';
    gap = errorText(failure);
  }
  const rows = [];
  for (const line of lines(stdout)) {
    try {
      rows.push(JSON.parse(line));
    } catch (failure) {
      gap ??= `invalid GitHub output: ${errorText(failure)}`;
      break;
    }
  }
  return { rows, gap };
}

// REST lists replies but only GraphQL gives the thread ID and resolution.
function readThreads(gh, number) {
  const query = `query($owner:String!, $repo:String!, $number:Int!, $endCursor:String) {
    repository(owner:$owner, name:$repo) {
      pullRequest(number:$number) {
        reviewThreads(first:100, after:$endCursor) {
          pageInfo { hasNextPage endCursor }
          nodes { id isResolved comments(first:1) { nodes { url } } }
        }
      }
    }
  }`;
  const fields = ['-F', 'owner={owner}', '-F', 'repo={repo}', '-F', `number=${number}`, '-f', `query=${query}`];
  return readList(gh, 'graphql', fields, '.data.repository.pullRequest.reviewThreads.nodes[]');
}

function listStatus(name, { rows, gap }) {
  if (!gap) return `--- ${name}: read`;
  return `--- ${name}: ${rows.length === 0 ? 'not read' : 'not read in full'}: ${gap}`;
}

function tryGit(git, args) {
  try {
    return git(args);
  } catch {
    return undefined;
  }
}

function hasCommit(git, hash) {
  return tryGit(git, ['cat-file', '-e', `${hash}^{commit}`]) !== undefined;
}

// Fetches the commits that are not local. Returns a map from each commit to the reason that it is
// not available, or to undefined.
function fetchCommits(git, hashes) {
  const missing = [...new Set(hashes)].filter((hash) => !hasCommit(git, hash));
  const reasons = new Map();
  if (missing.length === 0) return reasons;
  // One fetch fails if one commit is not on origin, so fetch each commit alone after a failure.
  if (tryGit(git, ['fetch', '-q', '--no-tags', 'origin', ...missing]) === undefined) {
    for (const hash of missing) {
      try {
        git(['fetch', '-q', '--no-tags', 'origin', hash]);
      } catch (failure) {
        reasons.set(hash, errorText(failure));
      }
    }
  }
  for (const hash of missing) {
    if (!reasons.has(hash) && !hasCommit(git, hash)) reasons.set(hash, 'not on origin');
  }
  return reasons;
}

function relation(git, hash, head, unavailable) {
  if (unavailable.has(hash)) return `not available: ${unavailable.get(hash)}`;
  if (hash === head) return 'the head';
  if (unavailable.has(head)) return 'not compared: the head is not available';
  const isAncestor = tryGit(git, ['merge-base', '--is-ancestor', hash, head]) !== undefined;
  return isAncestor ? 'in the history of the head' : 'not in the history of the head';
}

function authorName(login, prAuthor) {
  return login === prAuthor ? `${login} (PR author)` : login;
}

function threadPlace(comment) {
  if (comment.subject_type === 'file' || comment.original_line == null) return comment.path;
  const start = comment.original_start_line;
  const range = start != null && start !== comment.original_line ? `${start}-${comment.original_line}` : `${comment.original_line}`;
  return `${comment.path}:${range}`;
}

// A review round reads the pull request: it has text, a verdict, or a comment that starts a thread.
// A review that holds only replies answers earlier rounds.
function isRound(review, roots) {
  if (review.state === 'PENDING') return false;
  return Boolean(review.body?.trim()) || review.state === 'APPROVED' || review.state === 'CHANGES_REQUESTED' || roots.length > 0;
}

function run(args, git, gh) {
  if (args.includes('--help')) return { code: 0, stdout: HELP, stderr: '' };
  const { number, reviewed, beforeReview } = parseArgs(args);
  const out = [];
  let incomplete = false;

  let pr;
  try {
    pr = JSON.parse(gh(['api', `repos/{owner}/{repo}/pulls/${number}`]));
  } catch (failure) {
    fail(`cannot read pull request #${number}: ${errorText(failure)}`);
  }
  const prAuthor = pr.user?.login;
  const head = pr.head.sha;
  const base = pr.base.sha;
  out.push(`=== pull request #${number}`, '--- pull request: read', indent([
    `url: ${pr.html_url}`,
    `state: ${pr.merged_at ? 'merged' : pr.state}`,
    `author: ${prAuthor}`,
    `base: ${pr.base.ref} at ${base}`,
    `head: ${head}`,
  ].join('\n')));

  const reviews = readList(gh, `repos/{owner}/{repo}/pulls/${number}/reviews`);
  const comments = readList(gh, `repos/{owner}/{repo}/pulls/${number}/comments`);
  const conversation = readList(gh, `repos/{owner}/{repo}/issues/${number}/comments`);
  const timeline = beforeReview ? { rows: [] } : readList(gh, `repos/{owner}/{repo}/issues/${number}/timeline`);
  out.push(listStatus('reviews', reviews), listStatus('review comments', comments), listStatus('conversation', conversation));
  if (!beforeReview) out.push(listStatus('timeline', timeline));
  for (const list of [reviews, comments, conversation, timeline]) if (list.gap) incomplete = true;

  let reviewedCommit;
  if (reviewed) {
    reviewedCommit = tryGit(git, ['rev-parse', '--verify', '-q', `${reviewed}^{commit}`])?.trim();
    if (!reviewedCommit && /^[0-9a-f]{40}$/i.test(reviewed)) reviewedCommit = reviewed.toLowerCase();
    if (!reviewedCommit) fail(`not a local commit: ${reviewed}. Give the full hash of a commit on origin, or fetch it first`);
  }

  const replies = new Map();
  const rootsOf = new Map();
  for (const comment of comments.rows) {
    if (comment.in_reply_to_id != null) {
      if (!replies.has(comment.in_reply_to_id)) replies.set(comment.in_reply_to_id, []);
      replies.get(comment.in_reply_to_id).push(comment);
    } else {
      if (!rootsOf.has(comment.pull_request_review_id)) rootsOf.set(comment.pull_request_review_id, []);
      rootsOf.get(comment.pull_request_review_id).push(comment);
    }
  }
  const rounds = reviews.rows
    .filter((review) => isRound(review, rootsOf.get(review.id) ?? []))
    .sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));

  // Comments of the PR author before the first round give context. They do not answer a review.
  const firstRound = rounds[0]?.submitted_at;
  const intro = conversation.rows.filter((comment) => comment.user?.login === prAuthor && (!firstRound || comment.created_at < firstRound));
  if (beforeReview) {
    out.push('=== comments of the PR author before the first review round', `--- first review round: ${firstRound ?? 'none'}`);
    if (intro.length === 0) out.push('--- comments: none');
    for (const comment of intro) out.push('--- comment', commentText(comment, prAuthor));
    return { code: incomplete ? 2 : 0, stdout: `${out.join('\n')}\n`, stderr: '' };
  }

  const threads = new Map();
  if (rootsOf.size) {
    const list = readThreads(gh, number);
    out.push(listStatus('review threads', list));
    if (list.gap) incomplete = true;
    for (const thread of list.rows) {
      const url = thread.comments.nodes[0]?.url;
      if (url && thread.id && typeof thread.isResolved === 'boolean') threads.set(url, thread);
    }
  }

  const commits = [head, base, ...rounds.map((round) => round.commit_id).filter(Boolean)];
  if (reviewedCommit) commits.push(reviewedCommit);
  const unavailable = fetchCommits(git, commits);
  if (reviewedCommit && unavailable.has(reviewedCommit)) {
    fail(`commit ${reviewed} is not local and not on origin: ${unavailable.get(reviewedCommit)}`);
  }

  // A thread whose root comment is not in a round, for example because the reviews list is not
  // complete, still goes into the output.
  const printed = new Set();
  const printThread = (root) => {
    printed.add(root.id);
    const outdated = root.line == null && root.subject_type !== 'file' ? ', outdated' : '';
    const thread = threads.get(root.html_url);
    if (!thread) incomplete = true;
    const status = thread ? `${thread.id}, ${thread.isResolved ? 'resolved' : 'unresolved'}` : 'ID and resolution unknown';
    out.push(`--- thread: ${threadPlace(root)} at ${short(root.original_commit_id ?? '')}${outdated}, ${status}`,
      indent(`${authorName(root.user?.login, prAuthor)}, ${root.created_at}, ${root.html_url}\n${root.body ?? ''}`));
    for (const reply of (replies.get(root.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      out.push('--- reply', indent(`${authorName(reply.user?.login, prAuthor)}, ${reply.created_at}, ${reply.html_url}\n${reply.body ?? ''}`));
    }
  };

  rounds.forEach((round, i) => {
    out.push(`=== review round ${i + 1} of ${rounds.length}`,
      `--- review: ${round.state}`,
      indent(`${authorName(round.user?.login, prAuthor)}, ${round.submitted_at}, ${round.html_url}${round.body?.trim() ? `\n${round.body}` : ''}`));
    if (round.commit_id) {
      out.push(`--- commit: ${round.commit_id}, ${relation(git, round.commit_id, head, unavailable)}`);
      if (unavailable.has(round.commit_id)) incomplete = true;
    } else {
      out.push('--- commit: not read: GitHub gives no commit for this review');
      incomplete = true;
    }
    for (const root of rootsOf.get(round.id) ?? []) printThread(root);
  });
  const orphans = [...rootsOf.values()].flat().filter((root) => !printed.has(root.id));
  if (orphans.length > 0) {
    out.push('=== threads of reviews that are not rounds or not read');
    for (const root of orphans) printThread(root);
  }

  out.push('=== conversation');
  const later = conversation.rows.filter((comment) => !intro.includes(comment));
  if (intro.length > 0) {
    out.push(`--- left out: ${intro.length} ${intro.length === 1 ? 'comment' : 'comments'} of the PR author before the first review round. Run the script with --before-review to read them`);
  }
  if (later.length === 0) out.push('--- comments: none');
  for (const comment of later) out.push('--- comment', commentText(comment, prAuthor));

  out.push('=== comparison');
  const from = reviewedCommit ?? rounds.at(-1)?.commit_id;
  const fromName = reviewedCommit ? '--reviewed' : 'the last review round';
  if (!from) {
    if (rounds.length === 0) {
      out.push('--- comparison: none, no earlier review round');
    } else {
      out.push(`--- comparison: not read: ${fromName} has no commit`);
      incomplete = true;
    }
  } else if (!compare(git, { from, fromName, head, base, unavailable, timeline, roundTime: reviewedCommit ? undefined : rounds.at(-1).submitted_at }, out)) {
    incomplete = true;
  }

  return { code: incomplete ? 2 : 0, stdout: `${out.join('\n')}\n`, stderr: '' };
}

// The PR change of each file at a commit: its blob before and after, from the merge base with base.
function prChange(git, base, commit) {
  const mergeBase = git(['merge-base', commit, base]).trim();
  const raw = git(['-c', 'core.quotePath=false', 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', mergeBase, commit]);
  const files = new Map();
  const parts = raw.split('\0');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [, , before, after] = parts[i].split(' ');
    files.set(parts[i + 1], `${before} ${after}`);
  }
  return { mergeBase, files };
}

// The patch of one file without the lines that name blobs or line numbers.
function patchOf(git, from, to, path) {
  const patch = git(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--binary', '--no-renames',
    '--src-prefix=a/', '--dst-prefix=b/', '-U0', from, to, '--', path]);
  return lines(patch).filter((line) => !line.startsWith('index ')).map((line) => line.replace(/^@@ [^@]* @@/, '@@')).join('\n');
}

// Returns true if the comparison is complete.
function compare(git, { from, fromName, head, base, unavailable, timeline, roundTime }, out) {
  out.push(`--- compared: ${from} (${fromName}) with ${head} (the head)`);
  for (const hash of [from, head, base]) {
    if (unavailable.has(hash)) {
      out.push(`--- comparison: not read: commit ${hash} is not available: ${unavailable.get(hash)}`);
      return false;
    }
  }
  let complete = true;
  // GitHub does not record when a commit given with --reviewed was read, so every change of base counts.
  const changes = timeline.rows.filter(({ event, created_at }) =>
    (event === 'base_ref_changed' || event === 'automatic_base_change_succeeded') &&
    (!roundTime || !created_at || created_at >= roundTime));
  if (changes.length > 0) {
    out.push(`--- base branch: changed at ${changes.map((event) => event.created_at ?? 'unknown time').join(', ')}. The comparison can hold changes of another branch`);
    complete = false;
  }
  if (from === head) {
    out.push('--- comparison: read, the head is the commit of the earlier review');
    return complete;
  }
  let earlier;
  let current;
  try {
    earlier = prChange(git, base, from);
    current = prChange(git, base, head);
  } catch (failure) {
    out.push(`--- comparison: not read: ${errorText(failure)}`);
    return false;
  }
  out.push(`--- merge base: ${earlier.mergeBase} at the earlier commit, ${current.mergeBase === earlier.mergeBase ? 'the same at the head' : `${current.mergeBase} at the head`}`);
  const rows = [];
  let same = 0;
  for (const path of [...new Set([...earlier.files.keys(), ...current.files.keys()])].sort()) {
    const a = earlier.files.get(path);
    const b = current.files.get(path);
    if (a === undefined) rows.push(`added to the PR      ${path}`);
    else if (b === undefined) rows.push(`removed from the PR  ${path}`);
    else if (a === b) same++;
    else {
      try {
        const samePatch = patchOf(git, earlier.mergeBase, from, path) === patchOf(git, current.mergeBase, head, path);
        rows.push(`${samePatch ? 'same change, new base' : 'changed            '}  ${path}`);
      } catch (failure) {
        rows.push(`changed              ${path} (not compared: ${errorText(failure)})`);
        complete = false;
      }
    }
  }
  out.push(`--- comparison: ${complete ? 'read' : 'not read in full'}`);
  if (rows.length > 0) out.push(indent(rows.join('\n')));
  out.push(`--- same: ${same} ${same === 1 ? 'file' : 'files'} with the same PR change and the same base content`);
  return complete;
}
