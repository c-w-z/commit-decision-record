#!/usr/bin/env node
// Lists the landing commits that changed a path, for step 1 of the review-design skill. See --help.
import { spawnSync } from 'node:child_process';

const HELP = `Usage: node tools/review-design/fix-history.mjs <path>

Prints each landing commit that changed <path>, newest first. A landing commit is a commit on
the first-parent line of origin/HEAD: a merge commit or a squash commit of a pull request, or a
commit pushed directly. The script reads origin/HEAD as of the last fetch. If origin/HEAD is not
set, the script uses HEAD. It reads the whole line.

  <path>  Path of a file or a folder, from the repo root. It can be a deleted path.
  --help  Print this text.

Output:
  The first line "--- first-parent line: <ref>" names the ref that the script read.
  Then, for each landing commit, a line "<hash> <subject>", then one --numstat line for each
  changed file under <path>: "<added> <deleted> <file>". For a merge commit, the --numstat lines
  are the diff against its first parent, so they hold all changes of its pull request.
  The commits inside a pull request are not in the list. The subject of a merge commit or a
  squash commit names its pull request, for example "(#12)".

Exit codes:
  0  At least one landing commit changed <path>.
  1  Wrong input: no landing commit changed <path>, a wrong argument, or no Git repo.
     The script prints the error and nothing on stdout.

Example:
  node tools/review-design/fix-history.mjs .agents/skills/review-design/SKILL.md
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
  // --first-parent keeps only the landing commits, and --diff-merges=first-parent gives a merge commit
  // the diff against its first parent. Without them, Git leaves out a merge commit whose <path>
  // matches one of its parents. Without quotePath=false, Git quotes paths with non-ASCII characters.
  const log = git([
    '-C', root, '-c', 'core.quotePath=false',
    'log', '--no-color', '--first-parent', '--diff-merges=first-parent',
    '--format=%h %s', '--numstat', ref, '--', path,
  ]);
  if (log === undefined) return;
  if (log.trim() === '') {
    fail(`No landing commit on ${ref} changed ${path}. Check the path. It starts at the repo root.`);
    return;
  }
  process.stdout.write(`--- first-parent line: ${ref}\n${log}`);
}

// process.exitCode, not process.exit(): on a pipe, process.exit() can end the process before stdout is written.
main(process.argv.slice(2));
