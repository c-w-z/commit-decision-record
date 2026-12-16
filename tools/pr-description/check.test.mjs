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

// The PR template with text after its Summary heading.
function withSummary(text) {
  return template.replace(/^## Summary\r?\n/m, `## Summary\n\n${text}\n`);
}

test('the PR template with no text fails', () => {
  const result = check(template);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^::error::The PR body has no "## Summary" section with text\./m);
});

test('a Summary section with text passes, also with no text under Why', () => {
  const result = check(withSummary('- Adds the check.'));
  assert.equal(result.status, 0, result.stdout);
});

test('a Why section with text and an empty Summary section fail', () => {
  const result = check(template.replace(/^## Why\r?\n/m, '## Why\n\nThe body becomes the commit message.\n'));
  assert.equal(result.status, 1, result.stdout);
});

test('a Summary section with only an issue line fails', () => {
  const result = check('## Summary\n\nCloses #58');
  assert.equal(result.status, 1, result.stdout);
});

test('a body whose headings an editor removed fails', () => {
  const result = check('The body becomes the commit message.\n\n- Adds the check.');
  assert.equal(result.status, 1, result.stdout);
});

test('a Summary heading of another level fails', () => {
  for (const mark of ['#', '###']) assert.equal(check(`${mark} Summary\n\n- Adds the check.`).status, 1, mark);
});

test('text after the Summary section does not count', () => {
  const result = check('## Summary\n\n## Breaking change\n\nThe check fails more bodies.');
  assert.equal(result.status, 1, result.stdout);
});

test('a body with CRLF line ends passes', () => {
  const result = check(withSummary('- Adds the check.').replace(/\r?\n/g, '\r\n'));
  assert.equal(result.status, 0, result.stdout);
});

test('the gh stack footer does not count as Summary text', () => {
  const footer =
    '<sub>Stack created with <a href="https://github.com/github/gh-stack">GitHub Stacks CLI</a> • <a href="https://gh.io/stacks-feedback">Give Feedback 💬</a></sub>';
  const withWhy = template.replace(/^## Why\r?\n/m, '## Why\n\nThe body becomes the commit message.\n');
  for (const body of ['', footer, `${withWhy}\n\n---\n\n${footer}`]) assert.equal(check(body).status, 1, body);
  assert.equal(check(`${withSummary('- Adds the check.')}\n\n---\n\n${footer}`).status, 0);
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
  const wrong = check('## Summary\n\n- Adds the check.', ['--body', 'x']);
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /Unknown argument/);
});
