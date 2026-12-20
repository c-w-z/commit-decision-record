import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from './rule-docs-lib.mjs';

let root;

before(() => {
  root = mkdtempSync(join(tmpdir(), 'rule-docs-'));
  mkdirSync(join(root, 'docs'));
  mkdirSync(join(root, 'skill', 'scripts'), { recursive: true });
  writeFileSync(join(root, 'docs', 'rules.md'), [
    '# Rules', 'intro',
    '## Writing style', 'style text', '```md', '## Not a heading', '```', 'more style',
    '### Names', 'names text',
    '## Same', 'first same',
    '## Same', 'second same',
    '## Other', 'other text',
  ].join('\n'));
  writeFileSync(join(root, 'docs', 'goals.md'), '# Goals\r\ngoal text\r\n');
});

after(() => rmSync(root, { recursive: true, force: true }));

function run(skillText) {
  const skillFile = join(root, 'skill', 'SKILL.md');
  writeFileSync(skillFile, skillText);
  return collect({ args: [], skillFile, cwd: root });
}

test('prints each linked section once, with its subsections and its code blocks, in file order', () => {
  const result = run([
    'Apply [Names](../docs/rules.md#names) and [Writing style](../docs/rules.md#writing-style).',
    'Read [the second](../docs/rules.md#same-1), [goals](../docs/goals.md) and [goals again](../docs/goals.md).',
    'Not rule docs: [script](scripts/x.mjs), [local](notes.md), [web](https://example.com/a.md).',
  ].join('\n'));
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout, [
    '=== docs/rules.md#writing-style',
    '## Writing style', 'style text', '```md', '## Not a heading', '```', 'more style', '### Names', 'names text',
    '=== docs/rules.md#same-1',
    '## Same', 'second same',
    '=== docs/goals.md',
    '# Goals', 'goal text',
    '',
  ].join('\n'));
});

test('a missing file or anchor exits with 1 and prints nothing on stdout', () => {
  const result = run('[a](../docs/rules.md#not-there) [b](../docs/gone.md) [c](../docs/rules.md#other)');
  assert.equal(result.code, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /no heading for the anchor: docs\/rules\.md#not-there/);
  assert.match(result.stderr, /linked file does not exist: docs\/gone\.md/);
});

test('an argument exits with 1', () => {
  const skillFile = join(root, 'skill', 'SKILL.md');
  assert.equal(collect({ args: ['x'], skillFile, cwd: root }).code, 1);
});

test('the review-pr skill links only headings that exist', () => {
  const skillFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md');
  const repo = join(dirname(skillFile), '..', '..', '..');
  const result = collect({ args: [], skillFile, cwd: repo });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^=== docs\/doc-rules\.md#writing-style$/m);
});
