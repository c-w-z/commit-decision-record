import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check.mjs', import.meta.url));
const template = readFileSync(fileURLToPath(new URL('../../.github/pull_request_template.md', import.meta.url)), 'utf8');

function check(body, args = []) {
  const env = { ...process.env };
  delete env.PR_BODY;
  if (body !== undefined) env.PR_BODY = body;
  return spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' });
}

// The PR template with a reason after its Why heading.
function withReason(reason) {
  return template.replace(/^## Why\r?\n/m, `## Why\n\n${reason}\n`);
}

test('the PR template with no text gives no reason', () => {
  const result = check(template);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^::error::The PR body gives no reason\./m);
});

test('a Why section with text gives a reason', () => {
  const result = check(withReason('The check fails on an empty body.'));
  assert.equal(result.status, 0, result.stdout);
});

test('a Why section with only an issue line gives no reason', () => {
  const result = check(template.replace(/^Closes #.*$/m, 'Closes #58'));
  assert.equal(result.status, 1, result.stdout);
});

test('a Why: line gives no reason', () => {
  const result = check('Add the check\n\nWhy: The body becomes the commit message.');
  assert.equal(result.status, 1, result.stdout);
});

test('text after the Why section does not count', () => {
  const result = check('## Why\n\nCloses #58\n\n## Summary\n\nAdds the check.');
  assert.equal(result.status, 1, result.stdout);
});

test('a body with CRLF line ends gives a reason', () => {
  const result = check(withReason('The check fails on an empty body.').replace(/\r?\n/g, '\r\n'));
  assert.equal(result.status, 0, result.stdout);
});

test('an empty body and the default body of gh stack give no reason', () => {
  const stack =
    '<sub>Stack created with <a href="https://github.com/github/gh-stack">GitHub Stacks CLI</a> • <a href="https://gh.io/stacks-feedback">Give Feedback 💬</a></sub>';
  for (const body of ['', stack]) assert.equal(check(body).status, 1, body);
});

test('a missing PR_BODY is an error', () => {
  const result = check(undefined);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /PR_BODY is not set/);
});

test('--help prints the usage, and another argument is an error', () => {
  const help = check(undefined, ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: PR_BODY=/);
  const wrong = check('Why: reason', ['--body', 'x']);
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /Unknown argument/);
});
