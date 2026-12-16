#!/usr/bin/env node
// Lists the commits on a first-parent line that changed a path, for step 1 of the review-design skill. See --help.
import { spawnSync } from 'node:child_process';

const HELP = `Usage: node "<script>" <path>

Prints each commit on the first-parent line of origin/HEAD, as of the last fetch, that changed
<path>, newest first. These commits are the landing commits (see docs/design/GLOSSARY.md). If
origin/HEAD is not set, the script reads the first-parent line of HEAD and does not check that a
listed commit has landed. The script reads the line up to its root or a shallow boundary.

Run the command in the target repo.

  <script>  Resolve scripts/fix-history.mjs from the directory of this skill's SKILL.md.
            Use the absolute path.
  <path>    Path of a file or a folder, from the repo root. It can be a deleted path.
  --help    Print this text.

Output:
  The first line "--- first-parent line: <ref>" names the ref that the script read.
  When the first-parent line stops at a shallow boundary, the first line ends with
  ", not read in full: shallow clone stops at <hash>", and the script lists only the commits
  newer than that boundary commit.
  Then, for each listed commit, a line "<hash> <subject>", then one --numstat line for each
  changed file under <path>: "<added> <deleted> <file>". For a merge commit, the --numstat lines
  are the diff against its first parent, so they hold all changes of its pull request.
  The commits inside a pull request are not in the list. The subject of a merge commit or a
  squash commit names its pull request, for example "(#12)".

Exit codes:
  0  At least one commit on the line changed <path>, and the script read the whole line.
  1  Wrong input: no commit on the line changed <path> in a complete history, a wrong argument, or no Git repo.
     The script prints the error and nothing on stdout.
  2  The first-parent line stops at a shallow boundary, so older commits on the line are
     missing. The first line says "not read in full", and the output keeps any listed commits
     newer than the boundary. When no commit is listed and <path> is not in the boundary tree,
     stderr notes the missing path. To read the whole line, fetch the full history from the
     remote, for example \`git fetch --unshallow origin\`.

Example:
  node "<script>" README.md
`;

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function run(args) {
  return spawnSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });
}

// Returns stdout, or undefined after it reports the error of Git.
function git(args) {
  const result = run(args);
  if (result.error) {
    fail(`Could not run git: ${result.error.message}`);
    return undefined;
  }
  if (result.status !== 0) {
    fail(result.stderr.trim() || `git ${args[0]} failed with exit code ${result.status}.`);
    return undefined;
  }
  return result.stdout;
}

// Returns the shallow boundary on ref's first-parent line, null if the line reaches a root commit,
// or undefined after reporting a Git error.
function shallowBoundary(root, ref) {
  const isShallow = git(['-C', root, 'rev-parse', '--is-shallow-repository']);
  if (isShallow === undefined) return undefined;
  if (isShallow.trim() !== 'true') return null;

  const oldestOut = git(['-C', root, 'rev-list', '--first-parent', '--max-parents=0', ref]);
  if (oldestOut === undefined) return undefined;
  const oldest = oldestOut.trim().split('\n')[0];

  // Git strips parents from a shallow boundary in rev-list and diffs it against the empty tree,
  // while its raw commit object still holds its parent headers.
  const raw = git(['-C', root, 'cat-file', 'commit', oldest]);
  if (raw === undefined) return undefined;
  const headers = raw.replace(/\r/g, '').split('\n\n')[0];
  if (!/^parent [0-9a-f]+$/m.test(headers)) return null;

  const short = git(['-C', root, 'rev-parse', '--short', oldest]);
  if (short === undefined) return undefined;
  return { hash: oldest, short: short.trim() };
}

function main(args) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(HELP);
    return;
  }
  if (args.length !== 1 || args[0] === '' || args[0].startsWith('-')) {
    fail('Give one <path>. Run the script with --help.');
    return;
  }
  const path = args[0];
  const top = git(['rev-parse', '--show-toplevel']);
  if (top === undefined) return;
  const root = top.trim();
  // symbolic-ref exits with 1 when origin/HEAD is not set.
  const ref = run(['-C', root, 'symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD']).stdout?.trim() || 'HEAD';
  const boundary = shallowBoundary(root, ref);
  if (boundary === undefined) return;

  const range = boundary ? `${boundary.hash}..${ref}` : ref;
  // --first-parent keeps only the first-parent line, and --diff-merges=first-parent gives a merge commit
  // the diff against its first parent. Without them, Git leaves out a merge commit whose <path>
  // matches one of its parents. Without quotePath=false, Git quotes paths with non-ASCII characters.
  const log = git([
    '-C', root, '-c', 'core.quotePath=false',
    'log', '--no-color', '--first-parent', '--diff-merges=first-parent',
    '--format=%h %s', '--numstat', range, '--', path,
  ]);
  if (log === undefined) return;

  if (boundary) {
    process.stdout.write(
      `--- first-parent line: ${ref}, not read in full: shallow clone stops at ${boundary.short}\n${log}`,
    );
    const treeRef = path === '.' ? `${boundary.hash}^{tree}` : `${boundary.hash}:${path}`;
    if (log.trim() === '' && run(['-C', root, 'cat-file', '-e', treeRef]).status !== 0) {
      process.stderr.write(
        `${path} is not in the shallow clone. Check the path, or fetch the full history from the remote, for example "git fetch --unshallow origin". The path may have been deleted before the boundary.\n`,
      );
    }
    process.exitCode = 2;
    return;
  }
  if (log.trim() === '') {
    fail(`No commit on the first-parent line of ${ref} changed ${path}. Check the path. It starts at the repo root.`);
    return;
  }
  process.stdout.write(`--- first-parent line: ${ref}\n${log}`);
}

// process.exitCode, not process.exit(): on a pipe, process.exit() can end the process before stdout is written.
main(process.argv.slice(2));
