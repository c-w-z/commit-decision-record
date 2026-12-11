const HELP = `Usage: PR_BODY=<body> node tools/pr-description/check.mjs

Checks that a PR body gives the reason of the PR. With the merge setting PR_BODY, the body
becomes the message of the commit that goes into the base branch.

Input: the PR body in the environment variable PR_BODY. The script takes no arguments.
Example, with pr set to the PR number:
  body="$(gh pr view "$pr" --json body --jq .body)" && PR_BODY="$body" node tools/pr-description/check.mjs

The body gives a reason if it has a "Why" heading section with text.
HTML comments and lines that only name issues, for example "Closes #12", do not count.

Exit codes:
  0  The body gives a reason.
  1  The body gives no reason.
  2  Wrong input: PR_BODY is not set, or an argument other than --help.
`;

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
  process.stdout.write(HELP);
  process.exit(0);
}
if (args.length > 0) {
  console.error(`Unknown argument: ${args.join(' ')}. The script takes no arguments. Run it with --help.`);
  process.exit(2);
}

const body = process.env.PR_BODY;
if (body === undefined) {
  console.error('PR_BODY is not set. Set it to the PR body. Run the script with --help.');
  process.exit(2);
}

// The reason is the text of a "Why" heading section. HTML comments and lines that only name issues
// do not count, so the PR template alone gives no reason.
const lines = body
  .replace(/\r\n?/g, '\n')
  .replace(/<!--[\s\S]*?-->/g, '')
  .split('\n');
const onlyIssues = /^\s*(?:[A-Za-z]+\s+)?#\d*(?:\s*,\s*#\d+)*\s*$/;
const reason = [];
// The heading level of the open Why section, or 0 outside it.
let level = 0;
for (const line of lines) {
  const heading = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(line);
  if (heading) {
    const depth = heading[1].length;
    if (depth <= level) level = 0;
    if (level === 0 && /^why$/i.test(heading[2] ?? '')) level = depth;
    continue;
  }
  if (level > 0) reason.push(line);
}

if (reason.every((line) => line.trim() === '' || onlyIssues.test(line))) {
  console.log(
    '::error::The PR body gives no reason. Write it in the "## Why" section. ' +
      'HTML comments and lines that only name issues, for example "Closes #12", do not count.',
  );
  process.exit(1);
}
console.log('The PR body gives a reason.');
