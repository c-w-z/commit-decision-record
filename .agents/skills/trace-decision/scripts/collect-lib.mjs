// The logic of collect.mjs. Tests call collect() with a fake gh, so they need no network.
import { execFileSync } from 'node:child_process';

const DEFAULT_MAX_REFERENCES = 30;

export const HELP = `Usage: node "<script>" [--no-github] [--max-references <n>] <file> <start> <end>

Prints the commits that last changed lines <start> to <end> of <file>.
It follows unchanged lines across files when Git detects a move.
For each local commit, it prints the author date, full message and design doc diff (docs/design/).
It also prints the landing commit of each commit (see docs/design/GLOSSARY.md). The script reads
the first-parent line of origin/HEAD. If origin/HEAD is not set, the script reads HEAD and does
not check that a commit has landed. The script follows commits, not changes: a commit that is not
in the history of that line has no landing commit, also when the line has the same change.
A landing commit that is not a commit of the lines gets its own block. For a merge commit on that
line, the design doc diff is against its first parent.
It uses gh to read the pull request of each commit and landing commit. This includes the body,
the commit messages and author dates, and the design doc diff. It also includes the issues,
pull requests and comments that the pull request and its commits name. Of an issue or a pull
request, it reads the title and the body. It reads a comment only when a text links to that
comment. It counts the other comments and the reviews, and does not read them. A pull request
belongs to a commit if the commit is in its commit list. A pull request also belongs to a
commit if it merged as that commit, for example as a squash commit. If that commit is a merge
commit, its second parent must be the head of the pull request. A pull request can merge as the
landing commit of a commit and not hold the commit in its commit list. The script then reports
the pull request as not confirmed.
It prints links for pull requests, issues and comments.
By default, it reads at most ${DEFAULT_MAX_REFERENCES} references per run, in this order: the issues that the pull request
closes, links to one comment, references in the pull request body, and references in commit
messages. It does not follow references inside those sources.
If gh cannot reach the GitHub repo of the current directory, for example because gh is not
installed or not logged in, the script prints one "--- github: not read" line and reads only Git.

Run the command in the target repo.

  <script>              Resolve scripts/collect.mjs from the directory of this skill's SKILL.md.
                        Use the absolute path.
  <file>                Path of the file, from the current directory.
  <start>               First line, 1 or more.
  <end>                 Last line, <start> or more.
  --no-github           Read only Git.
  --max-references <n>  Read at most <n> references, 0 or more. The default is ${DEFAULT_MAX_REFERENCES}.
                        The script lists the references over the limit as not read.
  --help                Print this text.

Output:
  A line that starts with "=== " starts a block: the first-parent line, a commit, a landing
  commit, the pull request of a commit, a pull request or a reference. A commit block has a
  line "landing commit: this commit", "landing commit: <hash>" or "landing commit: none, the
  commit is not on <ref>". A pull request block is read once per run. A block named
  "candidate pull request" holds the evidence of a pull request that the script could not
  confirm for any commit. The script does not follow the references in a candidate block.
  A line "--- <source>: <status>" gives the status of one source: "read", "not read: <reason>",
  "not read in full: <reason>", "not confirmed: <reason>", "not counted: <reason>" or
  "left out: <what>". After "not read in full", the text is the part that the script read.
  The text from Git and GitHub follows its status line, with 4 spaces before each line, so that
  the text cannot look like a status line.
  The line "--- pull request: read, #<n>, merged as this commit" means that pull request <n>
  merged as the commit, for example as a squash commit or a merge commit.
  In a pull request body, the script leaves out the HTML comments, for example the hints of the
  template. It also leaves out the "## Checks" section, which earlier versions of
  .github/pull_request_template.md had. The status line then names them.
  A line "--- discussion: left out: <counts>", or "--- discussion of pull request #<n>: ..." in a
  pull request block, gives the comments, review comments and reviews with text that the script
  did not read. A comment that a text links to is read, so the counts leave it out. When they can
  explain the decision, read the comments and reviews with "gh issue view <n> --comments" or
  "gh pr view <n> --comments", and the review comments with
  "gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments". "read, nothing left out" means
  that the script left out nothing. "not counted: <reason>" means that GitHub did not give a
  count, so the script does not know what it left out. The counts that GitHub gave follow after
  "Left out:".

Exit codes:
  0  The script read all sources, except the discussions that it leaves out by design (see the
     "--- discussion" lines above).
  1  Wrong input, for example a path that Git does not know or a line out of range.
     The script prints the error and nothing on stdout.
  2  The script could not read a source in full, could not confirm a pull request, could not
     count a discussion, or read HEAD because origin/HEAD is not set.
     The status line says "not read", "not read in full", "not confirmed" or "not counted".
     The output keeps the evidence that the script read.

Example:
  node "<script>" --no-github README.md 1 1
`;

// Git gives this name to lines that are not committed.
const NOT_COMMITTED = '0'.repeat(40);

// An issue or pull request URL with an optional "#" part, or "#12", or "owner/repo#12".
const REFERENCE =
  /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)(?:#([\w-]+))?|(?<![\w/#])(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/g;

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
  const body = (text ?? '').replace(/\r/g, '').trimEnd();
  if (body === '') return '    (empty)';
  return body
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');
}

// HTML comments, for example the hints of the template, and the Checks section of earlier PR templates give no reason for a decision.
// Returns the body without them, and the names of the parts that it left out.
export function trimBody(body) {
  let text = (body ?? '').replace(/\r/g, '');
  const removed = [];
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, '');
  if (withoutComments !== text) removed.push('HTML comments');
  text = withoutComments;
  const withoutChecks = text.replace(/^## Checks[ \t]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, '');
  if (withoutChecks !== text) removed.push('the Checks section');
  text = withoutChecks.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '');
  return { text, removed };
}

// Turns sorted line numbers into "3-5, 9".
function ranges(numbers) {
  const parts = [];
  let first = numbers[0];
  let last = first;
  for (const n of numbers.slice(1)) {
    if (n === last + 1) {
      last = n;
      continue;
    }
    parts.push(first === last ? `${first}` : `${first}-${last}`);
    first = last = n;
  }
  parts.push(first === last ? `${first}` : `${first}-${last}`);
  return parts.join(', ');
}

export function findReferences(text, repo) {
  const found = new Map();
  for (const match of text.matchAll(REFERENCE)) {
    const reference = match[1]
      ? { repo: match[1], number: Number(match[2]), part: match[3] ?? '' }
      : { repo: match[4] ?? repo, number: Number(match[5]), part: '' };
    found.set(referenceName(reference), reference);
  }
  return [...found.values()];
}

function referenceName({ repo, number, part }) {
  return `${repo}#${number}${part ? ` (#${part})` : ''}`;
}

// The limit cuts the last references, so the references most likely to explain the decision come first:
// 0 the issues that the pull request closes, 1 links to one comment, 2 the pull request body, 3 commit messages.
function rankReferences({ closing, bodies, messages }, repo) {
  const ranked = [
    ...findReferences(closing.join('\n'), repo).map((reference) => [0, reference]),
    ...findReferences(bodies.join('\n'), repo).map((reference) => [2, reference]),
    ...findReferences(messages.join('\n'), repo).map((reference) => [3, reference]),
  ].map(([rank, reference]) => [/^(issuecomment-|discussion_r)/.test(reference.part) ? 1 : rank, reference]);
  const found = new Map();
  for (const [, reference] of ranked.sort((a, b) => a[0] - b[0])) {
    const name = referenceName(reference);
    if (!found.has(name)) found.set(name, reference);
  }
  return [...found.values()];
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

function run(args, git, gh) {
  if (args.includes('--help')) return { code: 0, stdout: HELP, stderr: '' };
  let github = true;
  let maxReferences = DEFAULT_MAX_REFERENCES;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--no-github') github = false;
    else if (args[i] === '--max-references') {
      const text = args[++i];
      if (!/^\d+$/.test(text ?? '')) fail(`--max-references needs a whole number of 0 or more: ${text ?? '(none)'}`);
      maxReferences = Number(text);
    } else rest.push(args[i]);
  }
  if (rest.length !== 3) fail('expected [--no-github] [--max-references <n>] <file> <start> <end>. Run with --help.');

  const [file, startText, endText] = rest;
  const start = Number(startText);
  const end = Number(endText);
  if (!Number.isInteger(start) || start < 1) fail(`<start> must be a whole number of 1 or more: ${startText}`);
  if (!Number.isInteger(end) || end < start) fail(`<end> must be a whole number of <start> or more: ${endText}`);

  let blame;
  try {
    // --root prints the first commit without a "^" mark.
    blame = git(['blame', '--root', '-C', '--porcelain', '-L', `${start},${end}`, '--', file]);
  } catch (error) {
    fail(errorText(error));
  }

  // The porcelain format starts each line with "<hash> <original line> <final line>".
  const linesOfCommit = new Map();
  for (const line of blame.split('\n')) {
    const match = /^([0-9a-f]{40}) \d+ (\d+)/.exec(line);
    if (!match) continue;
    if (!linesOfCommit.has(match[1])) linesOfCommit.set(match[1], []);
    linesOfCommit.get(match[1]).push(Number(match[2]));
  }

  // Git shortens an <end> past the last line without an error. A wrong range is wrong input.
  const lastLine = Math.max(...[...linesOfCommit.values()].flat());
  if (lastLine < end) fail(`${file} has only ${lastLine} lines`);

  const out = [];
  let incomplete = false;
  const status = (source, error) => {
    if (error) incomplete = true;
    out.push(error ? `--- ${source}: not read: ${error}` : `--- ${source}: read`);
  };

  let firstParent;
  if ([...linesOfCommit.keys()].some((hash) => hash !== NOT_COMMITTED)) {
    firstParent = readFirstParentLine(git);
    out.push('=== first-parent line');
    if (firstParent.error) status('first-parent line', firstParent.error);
    else if (firstParent.ref === 'HEAD') {
      incomplete = true;
      out.push(
        '--- first-parent line: not confirmed: origin/HEAD is not set, so the script read HEAD and did not check that a commit has landed. "git remote set-head origin --auto" sets origin/HEAD.',
      );
    } else out.push(`--- first-parent line: read, ${firstParent.ref}`);
    out.push('');
  }

  // The landing commit of each commit, and the lines and commits of each landing commit that merged other commits.
  const landingOfCommit = new Map();
  const landings = new Map();
  for (const [hash, numbers] of linesOfCommit) {
    if (hash === NOT_COMMITTED || firstParent.error) continue;
    try {
      const landing = landingOf(git, firstParent, hash);
      landingOfCommit.set(hash, { landing });
      if (landing === null || landing === hash) continue;
      if (!landings.has(landing)) landings.set(landing, { numbers: [], merged: [] });
      landings.get(landing).numbers.push(...numbers);
      landings.get(landing).merged.push(hash);
    } catch (error) {
      landingOfCommit.set(hash, { error: errorText(error) });
    }
  }
  // The diff of a merge commit on the first-parent line against its first parent holds the whole pull request.
  // The combined diff of git show leaves out each file that matches one parent.
  const base = (hash) => (firstParent.merges?.has(hash) ? `${hash}^1` : undefined);

  const commits = [];
  for (const [hash, numbers] of linesOfCommit) {
    numbers.sort((a, b) => a - b);
    if (hash === NOT_COMMITTED) {
      out.push('=== not committed', `lines: ${ranges(numbers)}`, '');
      continue;
    }
    out.push(`=== commit ${hash}`, `lines: ${ranges(numbers)}`);
    const found = landingOfCommit.get(hash);
    if (found?.error) status('landing commit', found.error);
    else if (found) {
      const { landing } = found;
      if (landing === hash) out.push('landing commit: this commit');
      else if (landing === null) out.push(`landing commit: none, the commit is not on ${firstParent.ref}`);
      else out.push(`landing commit: ${landing}`);
    }
    if (landings.has(hash)) out.push(`commits of the lines: ${landings.get(hash).merged.join(', ')}`);
    commits.push({ hash, landing: found?.landing, message: readLocalCommit(git, hash, base(hash), out, status) });
  }

  for (const [hash, { numbers, merged }] of landings) {
    if (linesOfCommit.has(hash)) continue;
    numbers.sort((a, b) => a - b);
    out.push(`=== landing commit ${hash}`, `lines: ${ranges(numbers)}`, `commits of the lines: ${merged.join(', ')}`);
    commits.push({ hash, landing: hash, message: readLocalCommit(git, hash, base(hash), out, status) });
  }

  if (github && commits.length > 0 && readGitHub(gh, git, commits, out, maxReferences)) incomplete = true;

  return { code: incomplete ? 2 : 0, stdout: out.join('\n'), stderr: '' };
}

// Adds the author date, the message and the design doc diff of a local commit to out, and returns the
// message. With base, the diff is against base, for example against the first parent of a merge commit.
function readLocalCommit(git, hash, base, out, status) {
  let message = '';
  try {
    const [date, body] = git(['show', '-s', '--date=short', '--format=%ad%x00%B', hash]).split('\0');
    message = body;
    out.push(`date: ${date}`);
    status('message');
    out.push(indent(message));
  } catch (error) {
    status('message', errorText(error));
  }
  try {
    const diff = git([
      ...(base ? ['diff', '--no-color', '--no-ext-diff', base, hash] : ['show', '--no-color', '--no-ext-diff', '--format=', hash]),
      // :(top) makes the path start at the repo root, also when the script runs in a subdirectory.
      '--',
      ':(top)docs/design',
    ]);
    if (diff.trim() === '') out.push('--- design doc diff: read, no change in docs/design/');
    else {
      status('design doc diff');
      out.push(indent(diff));
    }
  } catch (error) {
    status('design doc diff', errorText(error));
  }
  out.push('');
  return message;
}

// The script reads the first-parent line of origin/HEAD if it is set, else of HEAD.
// Returns the ref, the position of each commit on the line, the newest first, and the merge commits on the line.
function readFirstParentLine(git) {
  let ref = 'HEAD';
  try {
    ref = git(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD']).trim() || 'HEAD';
  } catch {
    // origin/HEAD is not set. The status line names the ref that the script used.
  }
  try {
    // --parents prints each commit with its parents, so a line with more than two hashes is a merge commit.
    const rows = lines(git(['rev-list', '--first-parent', '--parents', ref])).map((row) => row.split(' '));
    return {
      ref,
      position: new Map(rows.map(([hash], i) => [hash, i])),
      merges: new Set(rows.filter((row) => row.length > 2).map(([hash]) => hash)),
    };
  } catch (error) {
    return { ref, error: errorText(error) };
  }
}

// Returns the landing commit of hash: hash if it is on the line, else the oldest commit of the line
// that has hash in its history, or null if no commit of the line has it.
function landingOf(git, firstParent, hash) {
  if (firstParent.position.has(hash)) return hash;
  let landing = null;
  for (const descendant of lines(git(['rev-list', '--ancestry-path', `${hash}..${firstParent.ref}`]))) {
    const position = firstParent.position.get(descendant);
    if (position !== undefined && (landing === null || position > firstParent.position.get(landing))) landing = descendant;
  }
  return landing;
}

// The three GitHub lists (pull requests of a commit, commits of a pull request, files of a pull
// request) come in pages. gh writes each page before it reads the next, so a failed page can leave
// complete records on stdout. Returns the records read and the gap: why the list is not complete,
// or undefined. total is the length that GitHub gives for the list, if it gives one.
function readList(gh, endpoint, query, total, noun) {
  let stdout;
  let error;
  try {
    stdout = gh(['api', '--paginate', endpoint, '--jq', `.[] | ${query} | @json`]);
  } catch (failure) {
    stdout = failure.stdout?.toString() ?? '';
    error = errorText(failure);
  }

  const rows = [];
  for (const line of lines(stdout)) {
    try {
      const row = JSON.parse(line);
      if (!Array.isArray(row)) throw new Error('Invalid row in GitHub output');
      rows.push(row);
    } catch (failure) {
      error ??= errorText(failure);
      break;
    }
  }
  const gaps = [];
  if (error) gaps.push(error);
  if (total !== undefined && rows.length < total) gaps.push(`GitHub gave ${rows.length} of ${total} ${noun}`);
  return { rows, gap: gaps.length > 0 ? gaps.join('. ') : undefined };
}

// The status of a list follows from what the script read and from the gap.
function listState(rows, gap) {
  if (!gap) return 'read';
  return rows.length === 0 ? 'not read' : 'not read in full';
}

function readPullRequest(gh, repo, number) {
  try {
    const pr = JSON.parse(gh(['api', `repos/${repo}/pulls/${number}`]));
    const { rows, gap } = readList(gh, `repos/${repo}/pulls/${number}/commits`, '[.sha, .commit.author.date, .commit.message]', pr.commits, 'commits');
    const commits = rows.map(([sha, date, message]) => ({ sha, date, message }));
    // merge_commit_sha gives the commit that a merged pull request merged as. A squash commit is not in the commit list.
    const landing = pr.merged_at ? pr.merge_commit_sha : undefined;
    return {
      number, title: pr.title, url: pr.html_url, body: pr.body, files: pr.changed_files, commits, commitGap: gap, landing, head: pr.head?.sha,
      comments: pr.comments, reviewComments: pr.review_comments,
    };
  } catch (error) {
    return { number, error: errorText(error) };
  }
}

// Returns the second parent of a commit, which is the head of the branch that a merge commit merged.
// The head is undefined for a commit with one parent or none, for example a squash commit.
// A shallow clone shows a boundary commit without parents, so the script reads the parent headers of
// the commit object.
// Not tested (#75): the merge commits of a merge queue. GitHub makes them on temporary branches, from the
// base branch, the pull requests before it in the queue and the pull request. If the second parent of
// such a merge commit is not the head of its pull request, the script does not confirm the pull request.
function mergedHead(git, hash) {
  try {
    const headers = git(['cat-file', 'commit', hash]).replace(/\r/g, '').split('\n\n')[0];
    return { head: [...headers.matchAll(/^parent ([0-9a-f]+)$/gm)][1]?.[1] };
  } catch (error) {
    return { error: errorText(error) };
  }
}

function count(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}

// The script does not read the comments and reviews of an issue or a pull request: there can be
// many, and most give no reason. It counts them, so that the reader knows what it left out. An
// agent that takes the body for the whole discussion can miss a reason, or can spend tokens to
// find out why the output does not match the page. A discussion left out by design does not
// change the exit code, because the script does not claim to read the discussion. A failed count
// does, because then the reader does not know what the script left out. read gives the comments
// and review comments that the script read as references, so that the counts hold only what it
// left out. A count that GitHub does not give is a failed count, not 0. reviewComments is null
// when the pull request that the script read has no count, and undefined when the script must
// still read the pull request. Returns the status and whether a count failed.
function discussionStatus(gh, repo, number, { comments, isPull = false, reviewComments }, read) {
  const counts = [];
  const failures = [];
  const unread = (total, readCount, name, plural) => {
    if (!Number.isInteger(total)) failures.push(`${plural}: GitHub gave no count`);
    else if (total > readCount) counts.push(count(total - readCount, name, plural));
  };
  unread(comments, read.comments.size, 'comment', 'comments');
  if (isPull) {
    let reviewCount = reviewComments;
    let reviewError;
    if (reviewCount === undefined) {
      try {
        reviewCount = JSON.parse(gh(['api', `repos/${repo}/pulls/${number}`])).review_comments;
      } catch (error) {
        reviewError = errorText(error);
      }
    }
    if (reviewError) failures.push(`review comments: ${reviewError}`);
    else unread(reviewCount, read.reviewComments.size, 'review comment', 'review comments');
    const reviews = readList(gh, `repos/${repo}/pulls/${number}/reviews`, '[.body // "" | length]');
    const withText = reviews.rows.filter(([length]) => length > 0).length;
    if (reviews.gap) failures.push(`reviews: ${reviews.gap}`);
    else if (withText > 0) counts.push(count(withText, 'review with text', 'reviews with text'));
  }
  if (failures.length > 0) {
    const counted = counts.length > 0 ? `. Left out: ${counts.join(', ')}` : '';
    return { text: `not counted: ${failures.join(', ')}${counted}`, failed: true };
  }
  return { text: counts.length > 0 ? `left out: ${counts.join(', ')}` : 'read, nothing left out', failed: false };
}

// Adds the GitHub blocks to out. Returns true if a source was not read or a pull request was not confirmed.
function readGitHub(gh, git, commits, out, maxReferences) {
  let incomplete = false;
  const status = (source, error) => {
    if (error) incomplete = true;
    out.push(error ? `--- ${source}: not read: ${error}` : `--- ${source}: read`);
  };

  // The first query tells if gh can reach GitHub. If not, one status line replaces all GitHub blocks.
  let repo;
  try {
    repo = gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
  } catch (error) {
    out.push('=== github');
    status('github', error.code === 'ENOENT' ? 'the gh command is not installed' : errorText(error));
    out.push('');
    return true;
  }

  // Membership is a result for each commit. Evidence is a result for each pull request, so the
  // script reads each pull request once and keeps its evidence also when membership is not known.
  const pulls = new Map();
  const readOnce = (number) => {
    if (!pulls.has(number)) pulls.set(number, readPullRequest(gh, repo, number));
    return pulls.get(number);
  };
  const confirmed = new Set();
  const candidates = new Set();
  // The texts in which the script looks for references, by kind. See rankReferences().
  const texts = { closing: [], bodies: [], messages: [] };
  // A reference can be a comment of a pull request that the script already printed. So the script
  // writes each discussion line after it has read all references.
  const linked = new Map();
  const readOf = (owner, number) => {
    const key = `${owner}#${number}`;
    if (!linked.has(key)) linked.set(key, { comments: new Set(), reviewComments: new Set() });
    return linked.get(key);
  };
  const discussions = [];
  const discussion = (prefix, owner, number, counts) => {
    discussions.push({ index: out.length, prefix, owner, number, counts });
    out.push('');
  };

  for (const { hash, landing, message } of commits) {
    out.push(`=== pull request of commit ${hash}`);
    texts.messages.push(message);
    // A failed later page still gives the pull requests on the pages before it.
    const lookup = readList(gh, `repos/${repo}/commits/${hash}/pulls`, '[.number]');
    if (listState(lookup.rows, lookup.gap) === 'not read') {
      status('pull request', lookup.gap);
      out.push('');
      continue;
    }

    // GitHub also lists a pull request that has the commit only through its base branch.
    // The commit list of the pull request tells them apart. The exact SHA in the list proves
    // membership also when the list is not complete. A pull request that merged as the commit
    // also has it.
    // A stack of pull requests can merge as one merge commit. GitHub then gives each pull request of
    // the stack that merge commit as merge_commit_sha. It lists the lowest pull request for each commit
    // of the stack. Only the head of the top pull request is the second parent of the merge commit. The
    // commit list of a lower pull request does not hold the commits of the pull requests above it.
    const contains = [];
    const unsure = lookup.gap ? [`the list of pull requests is not complete: ${lookup.gap}`] : [];
    for (const [number] of lookup.rows) {
      const pr = readOnce(number);
      if (pr.error) unsure.push(`#${number}: ${pr.error}`);
      else if (pr.commits.some((commit) => commit.sha === hash)) contains.push(number);
      else if (pr.landing === hash) {
        const merged = mergedHead(git, hash);
        if (merged.error) unsure.push(`#${number}: ${merged.error}`);
        else if (merged.head === undefined || merged.head === pr.head) contains.push(number);
        else unsure.push(`#${number} merged as this commit, but the second parent of the commit, ${merged.head}, is not its head`);
      } else if (pr.commitGap) unsure.push(`#${number}: ${pr.commitGap}, without this commit`);
      else if (landing && landing !== hash && pr.landing === landing) {
        unsure.push(`#${number} merged as the landing commit ${landing}, but its commit list does not hold this commit`);
      } else continue;
      if (!pr.error) candidates.add(number);
    }
    if (contains.length > 1) unsure.push(`more than one pull request contains the commit: ${contains.map((n) => `#${n}`).join(', ')}`);
    if (unsure.length > 0) {
      incomplete = true;
      out.push(`--- pull request: not confirmed: ${unsure.join('; ')}`, '');
    } else if (contains.length === 0) {
      out.push('--- pull request: read, no pull request contains the commit', '');
    } else {
      confirmed.add(contains[0]);
      const mergedAs = pulls.get(contains[0]).landing === hash ? ', merged as this commit' : '';
      out.push(`--- pull request: read, #${contains[0]}${mergedAs}`, '');
    }
  }

  const shown = new Set([...confirmed, ...candidates]);
  for (const number of shown) {
    const pr = pulls.get(number);
    const isConfirmed = confirmed.has(number);
    out.push(isConfirmed ? `=== pull request #${number}` : `=== candidate pull request #${number}`, indent(`${pr.title}\n${pr.url}`));

    const body = trimBody(pr.body);
    out.push(body.removed.length > 0 ? `--- pull request body: read, without ${body.removed.join(' and ')}` : '--- pull request body: read');
    out.push(indent(body.text));
    discussion(`--- discussion of pull request #${number}`, repo, number, { comments: pr.comments, isPull: true, reviewComments: pr.reviewComments ?? null });
    if (isConfirmed) texts.bodies.push(body.text);

    const commitState = listState(pr.commits, pr.commitGap);
    if (pr.commitGap) incomplete = true;
    out.push(pr.commitGap
      ? `--- commits of pull request #${number}: ${commitState}: ${pr.commitGap}`
      : `--- commits of pull request #${number}: read, ${pr.commits.length}`);
    for (const commit of pr.commits) {
      out.push(indent(`commit ${commit.sha}\ndate: ${commit.date ?? 'unknown'}\n${commit.message}`), '');
      if (isConfirmed) texts.messages.push(commit.message);
    }

    // The script reads more sources only for a pull request that contains a commit of the lines.
    if (!isConfirmed) {
      out.push('');
      continue;
    }

    const source = `design doc diff of pull request #${number}`;
    // GitHub gives at most 3000 files, so the script compares the count with the PR total.
    const list = readList(gh, `repos/${repo}/pulls/${number}/files`, '[.filename, .patch]', pr.files, 'changed files');
    const files = list.rows.filter(([name]) => name.startsWith('docs/design/'));
    const missing = files.filter(([, patch]) => patch == null).length;
    const gaps = [list.gap, missing > 0 ? `GitHub gave no patch for ${missing} of ${files.length} listed design files` : undefined].filter(Boolean);
    const gap = gaps.length > 0 ? gaps.join('. ') : undefined;
    if (gap) {
      incomplete = true;
      out.push(`--- ${source}: ${listState(list.rows, gap)}: ${gap}`);
    } else if (files.length === 0) out.push(`--- ${source}: read, no change in docs/design/`);
    else status(source);
    for (const [name, patch] of files) out.push(indent(`${name}\n${patch ?? '(GitHub gives no patch for this file)'}`), '');

    try {
      // A pull request can close an issue by a manual link. Only GraphQL, so gh pr view, gives these links.
      const urls = gh(['pr', 'view', String(number), '--repo', repo, '--json', 'closingIssuesReferences', '--jq', '.closingIssuesReferences[].url']);
      status(`closing issues of pull request #${number}`);
      out.push(indent(urls));
      texts.closing.push(urls);
    } catch (error) {
      status(`closing issues of pull request #${number}`, errorText(error));
    }
    out.push('');
  }

  const references = rankReferences(texts, repo).filter(
    (reference) => !(reference.repo === repo && reference.part === '' && shown.has(reference.number)),
  );
  for (const reference of references.slice(0, maxReferences)) {
    out.push(`=== reference ${referenceName(reference)}`);
    readReference(gh, reference, out, status, discussion, readOf);
    out.push('');
  }
  if (references.length > maxReferences) {
    out.push('=== references over the limit');
    status('references', `the script reads at most ${maxReferences}, see --max-references: ${references.slice(maxReferences).map(referenceName).join(', ')}`);
    out.push('');
  }
  for (const { index, prefix, owner, number, counts } of discussions) {
    const { text, failed } = discussionStatus(gh, owner, number, counts, readOf(owner, number));
    if (failed) incomplete = true;
    out[index] = `${prefix}: ${text}`;
  }
  return incomplete;
}

function readReference(gh, { repo, number, part }, out, status, discussion, readOf) {
  try {
    if (part.startsWith('issuecomment-')) {
      const [url, body] = JSON.parse(gh(['api', `repos/${repo}/issues/comments/${part.slice('issuecomment-'.length)}`, '--jq', '[.html_url, .body] | @json']));
      status('comment');
      out.push(indent(`${url}\n\n${body}`));
      readOf(repo, number).comments.add(part);
      return;
    }
    if (part.startsWith('discussion_r')) {
      const [url, body] = JSON.parse(gh(['api', `repos/${repo}/pulls/comments/${part.slice('discussion_r'.length)}`, '--jq', '[.html_url, .body] | @json']));
      status('review comment');
      out.push(indent(`${url}\n\n${body}`));
      readOf(repo, number).reviewComments.add(part);
      return;
    }
    // The issues endpoint also gives pull requests.
    const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${number}`]));
    const kind = issue.pull_request ? 'pull request' : 'issue';
    status(kind);
    out.push(indent(`${issue.title}\n${issue.html_url}\n\n${issue.body ?? ''}`));
    discussion('--- discussion', repo, number, { comments: issue.comments, isPull: Boolean(issue.pull_request) });
    if (part) status(`part #${part}`, 'the script reads only #issuecomment- and #discussion_r parts');
  } catch (error) {
    status('reference', errorText(error));
  }
}
