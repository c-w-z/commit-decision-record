const HELP = `Usage: PR_BODY=<body> node tools/pr-description/check.mjs

Checks that a PR body is not empty: its "Summary" heading section has text. With the merge setting
PR_BODY, the body becomes the message of the commit that goes into the base branch.

Input: the PR body in the environment variable PR_BODY. The script takes no arguments.
Example, with pr set to the PR number:
  body="$(gh pr view "$pr" --json body --jq .body)" && PR_BODY="$body" node tools/pr-description/check.mjs

HTML comments, lines that only name issues, for example "Closes #12", and the footer that
gh stack submit adds do not count. So the PR template alone, a body whose headings an editor
removed, and an empty Summary section before the gh stack footer fail.

Exit codes:
  0  The Summary section has text.
  1  The body has no Summary section with text.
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

// HTML comments, lines that only name issues and the gh stack footer do not count, so the PR
// template alone fails. gh stack submit adds the footer at the end, after a "---" line when the
// body has text.
const ghStackFooter = /(?:^|\n+ {0,3}-{3,}[ \t]*\n+)<sub>Stack created with [^\n]*<\/sub>\s*$/;
const lines = body
  .replace(/\r\n?/g, '\n')
  .replace(ghStackFooter, '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .split('\n');
const onlyIssues = /^\s*(?:[A-Za-z]+\s+)?#\d*(?:\s*,\s*#\d+)*\s*$/;
const summary = [];
// The heading level of the open Summary section, or 0 outside it.
let level = 0;
for (const line of lines) {
  const heading = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(line);
  if (heading) {
    const depth = heading[1].length;
    if (depth <= level) level = 0;
    if (level === 0 && /^summary$/i.test(heading[2] ?? '')) level = depth;
    continue;
  }
  if (level > 0) summary.push(line);
}

if (summary.every((line) => line.trim() === '' || onlyIssues.test(line))) {
  console.log(
    '::error::The PR body has no "## Summary" section with text. ' +
      'HTML comments and lines that only name issues, for example "Closes #12", do not count.',
  );
  process.exit(1);
}
console.log('The Summary section of the PR body has text.');
