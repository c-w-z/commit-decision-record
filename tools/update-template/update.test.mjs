import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./update.mjs', import.meta.url));
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};
const temps = [];

after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function gitIn(cwd, ...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
}

function write(cwd, path, text) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

const read = (cwd, path) => readFileSync(join(cwd, path), 'utf8');

function commit(cwd, message) {
  gitIn(cwd, 'add', '-A');
  gitIn(cwd, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  return gitIn(cwd, 'rev-parse', 'HEAD');
}

function init(name) {
  const dir = mkdtempSync(join(tmpdir(), `update-template-${name}-`));
  temps.push(dir);
  gitIn(dir, 'init', '-q');
  gitIn(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  return dir;
}

const RECORD = `# The template commit.
[template]
\turl = https://example.com/template.git
\tcommit = none
[path "README.md"]
\tskip = true
`;

// A template with one commit. Returns its folder.
function makeTemplate(extra = {}) {
  const dir = init('template');
  const files = {
    'README.md': '# NAME\n',
    'docs/a.md': 'Name: NAME\ntwo\nthree\n',
    'docs/b.md': 'b\n',
    'docs/c.md': 'c\n',
    '.githooks/pre-push': 'hook\n',
    '.template-source': RECORD,
    ...extra,
  };
  for (const [path, text] of Object.entries(files)) write(dir, path, text);
  commit(dir, 'feat: first');
  return dir;
}

// A repository from "Use this template": its first commit has the files of the template commit.
function makeProject(template, templateCommit = gitIn(template, 'rev-parse', 'HEAD')) {
  const dir = init('project');
  gitIn(dir, 'fetch', '-q', template, 'main');
  gitIn(dir, 'read-tree', '--reset', '-u', templateCommit);
  commit(dir, 'Initial commit');
  return dir;
}

// The setup of the project: records the template commit, then makes the changes.
function setup(project, templateCommit, change = () => {}) {
  gitIn(project, 'config', '--file', '.template-source', 'template.commit', templateCommit);
  change();
  commit(project, 'chore: set up the project');
}

function fetch(project, template) {
  gitIn(project, 'fetch', '-q', template, 'main');
  return gitIn(project, 'rev-parse', 'FETCH_HEAD');
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
}

const recorded = (project) => gitIn(project, 'config', '--file', '.template-source', 'template.commit');
const staged = (project) => gitIn(project, 'diff', '--cached', '--name-only').split('\n');
const unmerged = (project, path) => gitIn(project, 'ls-files', '-u', '--', path).split('\n').filter(Boolean);

test('merges the template changes into the lines that the setup did not change, stages them and records <latest>', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    write(project, 'docs/a.md', 'Name: Demo\ntwo\nthree\n');
    gitIn(project, 'config', '--file', '.template-source', 'template.url', 'https://example.com/old.git');
  });
  const head = gitIn(project, 'rev-parse', 'HEAD');
  write(template, 'docs/a.md', 'Name: NAME\ntwo\nTHREE\n');
  const latest = commit(template, 'docs: change three');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'docs/a.md'), 'Name: Demo\ntwo\nTHREE\n');
  assert.equal(recorded(project), latest);
  assert.equal(gitIn(project, 'config', '--file', '.template-source', 'template.url'), 'https://example.com/template.git');
  assert.deepEqual(staged(project).sort(), ['.template-source', 'docs/a.md']);
  assert.equal(gitIn(project, 'rev-parse', 'HEAD'), head);
  assert.match(result.stdout, /^ {2}M docs\/a\.md$/m);
});

test('a line that both sides changed is a conflict with exit 2, markers in the file and stages in the index', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => write(project, 'docs/a.md', 'Name: Demo\nproject\nthree\n'));
  write(template, 'docs/a.md', 'Name: NAME\ntemplate\nthree\n');
  commit(template, 'docs: change two');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 2, result.stderr);
  assert.match(read(project, 'docs/a.md'), /^<{7} [^\n]*\n(?:.*\n)*?project\n={7}\n(?:.*\n)*?template\n>{7}/m);
  assert.equal(unmerged(project, 'docs/a.md').length, 3);
  assert.match(result.stdout, /Conflicts[^\n]*\n {2}[^\n]*docs\/a\.md/);
});

test('keeps the paths that the repository deleted, adds new files only in kept folders, and deletes what the template deleted', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    gitIn(project, 'rm', '-q', 'docs/b.md', '.githooks/pre-push');
  });
  write(template, 'docs/b.md', 'b changed\n');
  write(template, 'docs/new.md', 'new\n');
  write(template, '.githooks/commit-msg', 'hook\n');
  write(template, 'tools/x/y.mjs', 'y\n');
  gitIn(template, 'rm', '-q', 'docs/c.md');
  commit(template, 'feat: more files');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(join(project, 'docs/b.md')), false);
  assert.equal(existsSync(join(project, '.githooks/commit-msg')), false);
  assert.equal(existsSync(join(project, 'docs/c.md')), false);
  assert.equal(read(project, 'docs/new.md'), 'new\n');
  assert.equal(read(project, 'tools/x/y.mjs'), 'y\n');
  assert.match(result.stdout, /does not have them:\n {2}docs\/b\.md\n/);
  assert.match(result.stdout, /does not have:\n {2}\.githooks\/commit-msg\n/);
  assert.match(result.stdout, /^ {2}D docs\/c\.md$/m);
  assert.match(result.stdout, /^ {2}A docs\/new\.md$/m);
});

test('a template deletion of a file that the repository changed is a conflict, and the file stays', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => write(project, 'docs/c.md', 'c of the project\n'));
  gitIn(template, 'rm', '-q', 'docs/c.md');
  commit(template, 'refactor: delete c');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 2, result.stderr);
  assert.equal(read(project, 'docs/c.md'), 'c of the project\n');
  assert.equal(unmerged(project, 'docs/c.md').length, 2);
  assert.match(result.stdout, /modify\/delete[^\n]*docs\/c\.md/);
});

test('when the template replaces a changed file with a folder, the file of the repository stays in the working tree and the index', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => write(project, 'docs/c.md', 'c of the project\n'));
  gitIn(template, 'rm', '-q', 'docs/c.md');
  write(template, 'docs/c.md/index.md', 'c as a folder\n');
  commit(template, 'refactor: make c a folder');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 2, result.stderr);
  assert.equal(read(project, 'docs/c.md/index.md'), 'c as a folder\n');
  const [moved] = gitIn(project, 'ls-files', '-u', '--', 'docs').split('\n').map((line) => line.split('\t')[1]);
  assert.ok(moved?.startsWith('docs/c.md~'), moved);
  assert.equal(read(project, moved), 'c of the project\n');
  assert.match(result.stdout, new RegExp(moved.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('a new template file at the path of a folder or a parent file that only the repository has is listed, and no file of the repository changes', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    write(project, 'docs/guide/index.md', 'guide of the project\n');
    write(project, 'notes', 'notes of the project\n');
  });
  write(template, 'docs/guide', 'guide of the template\n');
  write(template, 'notes/a.md', 'notes of the template\n');
  commit(template, 'docs: add guide and notes');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'docs/guide/index.md'), 'guide of the project\n');
  assert.equal(read(project, 'notes'), 'notes of the project\n');
  assert.deepEqual(staged(project), ['.template-source']);
  assert.match(result.stdout, /other content[^\n]*\n {2}docs\/guide\n {2}notes\/a\.md\n/);
});

test('a [path] section with local maps a template folder to the folder of the repository', () => {
  const template = makeTemplate({ '.agents/skills/a/SKILL.md': 'one\ntwo\nthree\n' });
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    gitIn(project, 'mv', '.agents', '.claude');
    write(project, '.claude/skills/a/SKILL.md', 'ONE\ntwo\nthree\n');
    appendFileSync(join(project, '.template-source'), '[path ".agents/skills/"]\n\tlocal = .claude/skills/\n');
  });
  write(template, '.agents/skills/a/SKILL.md', 'one\ntwo\nTHREE\n');
  write(template, '.agents/skills/b/SKILL.md', 'b\n');
  commit(template, 'feat: change skills');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, '.claude/skills/a/SKILL.md'), 'ONE\ntwo\nTHREE\n');
  assert.equal(read(project, '.claude/skills/b/SKILL.md'), 'b\n');
  assert.equal(existsSync(join(project, '.agents')), false);
});

test('a [path] section with skip keeps the file of the repository and lists the template change', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => write(project, 'README.md', '# Demo\n'));
  write(template, 'README.md', '# NAME\n\nMore.\n');
  commit(template, 'docs: change README');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'README.md'), '# Demo\n');
  assert.match(result.stdout, /skips these paths[^\n]*\n {2}README\.md\n/);
});

test('a [path] section that the template added since the base is added, and a section that the repository deleted stays deleted', () => {
  const template = makeTemplate({ LICENSE: 'MIT, template\n' });
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    gitIn(project, 'config', '--file', '.template-source', '--remove-section', 'path.README.md');
    write(project, 'LICENSE', 'Apache, project\n');
  });
  write(template, 'README.md', '# NAME\n\nMore.\n');
  write(template, 'LICENSE', 'MIT, template, 2027\n');
  appendFileSync(join(template, '.template-source'), '[path "LICENSE"]\n\tskip = true\n');
  commit(template, 'feat: skip LICENSE');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'LICENSE'), 'Apache, project\n');
  assert.equal(read(project, 'README.md'), '# NAME\n\nMore.\n');
  assert.equal(gitIn(project, 'config', '--file', '.template-source', 'path.LICENSE.skip'), 'true');
  assert.equal(
    spawnSync('git', ['config', '--file', '.template-source', 'path.README.md.skip'], { cwd: project, env }).status,
    1,
  );
  assert.match(result.stdout, /^ {2}\[path "LICENSE"\] skip = true$/m);
});

test('.template-source gets the template comments of <latest> and keeps each comment of the repository above its section', () => {
  const template = makeTemplate({
    '.template-source': '# One.\n[template]\n\turl = https://example.com/template.git\n\tcommit = none\n# Paths.\n[path "README.md"]\n\tskip = true\n',
  });
  const project = makeProject(template);
  const v1 = gitIn(template, 'rev-parse', 'HEAD');
  setup(project, v1, () => {
    write(
      project,
      '.template-source',
      `# Own top.\n# One.\n[template]\n\turl = https://example.com/template.git\n\tcommit = ${v1}\n# Paths.\n# Own README note.\n` +
        '[path "README.md"]\n\tskip = true\n# Own skills note.\n[path ".agents/skills/"]\n\tlocal = .claude/skills/\n',
    );
  });
  // The template changes a comment, moves "# Paths." to the top, and deletes the README.md section.
  write(template, '.template-source', '# One, new.\n# Paths.\n[template]\n\turl = https://example.com/template.git\n\tcommit = none\n');
  const latest = commit(template, 'feat: change the record');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    read(project, '.template-source'),
    `# One, new.\n# Paths.\n# Own top.\n[template]\n\turl = https://example.com/template.git\n\tcommit = ${latest}\n` +
      '# Own skills note.\n[path ".agents/skills/"]\n\tlocal = .claude/skills/\n# Own README note.\n',
  );
});

test('.template-source does not get the template comments of a section that the merge does not write', () => {
  const sections = '# Above README.\n[path "README.md"]\n\tskip = true\n# Above LICENSE.\n[path "LICENSE"]\n\tskip = true\n';
  const template = makeTemplate({
    '.template-source': `# Shared.\n[template]\n\turl = https://example.com/template.git\n\tcommit = none\n${sections}`,
  });
  const project = makeProject(template);
  const v1 = gitIn(template, 'rev-parse', 'HEAD');
  // The repository deletes the README.md section and its comment.
  setup(project, v1, () => {
    write(project, '.template-source', `# Shared.\n[template]\n\turl = https://example.com/template.git\n\tcommit = ${v1}\n# Above LICENSE.\n[path "LICENSE"]\n\tskip = true\n`);
  });
  write(template, 'docs/b.md', 'b changed\n');
  const latest = commit(template, 'docs: change b');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    read(project, '.template-source'),
    `# Shared.\n[template]\n\turl = https://example.com/template.git\n\tcommit = ${latest}\n# Above LICENSE.\n[path "LICENSE"]\n\tskip = true\n`,
  );
});

test('a template comment that an earlier update did not change in .template-source gets the text of <latest>', () => {
  const template = makeTemplate({ '.template-source': '# link: OLD\n[template]\n\turl = https://example.com/template.git\n\tcommit = none\n' });
  const project = makeProject(template);
  write(template, '.template-source', '# link: NEW\n[template]\n\turl = https://example.com/template.git\n\tcommit = none\n');
  // The project records the commit with the new link, but its file has the old link.
  setup(project, commit(template, 'docs: change the link'));
  write(template, 'docs/b.md', 'b changed\n');
  const latest = commit(template, 'docs: change b');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    read(project, '.template-source'),
    `# link: NEW\n[template]\n\turl = https://example.com/template.git\n\tcommit = ${latest}\n`,
  );
});

test('with no template commit in .template-source, the base is the template commit with the files of the first commit', () => {
  const template = makeTemplate();
  write(template, 'docs/b.md', 'b two\n');
  const second = commit(template, 'docs: b two');
  const project = makeProject(template);
  write(template, 'docs/b.md', 'b three\n');
  const latest = commit(template, 'docs: b three');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.startsWith(`Base: ${second} (from the template commit with the files of the first commit`));
  assert.equal(read(project, 'docs/b.md'), 'b three\n');
  assert.equal(recorded(project), latest);
});

test('with no .template-source in HEAD, the script copies the file of <latest> and uses its [path] sections', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    gitIn(project, 'rm', '-q', '-f', '.template-source');
    write(project, 'README.md', '# Demo\n');
  });
  write(template, 'README.md', '# NAME\n\nMore.\n');
  const latest = commit(template, 'docs: change README');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'README.md'), '# Demo\n');
  assert.equal(recorded(project), latest);
  assert.match(read(project, '.template-source'), /^# The template commit\.\n/);
});

test('with no base to find, the script fails and changes nothing, and --base gives the base', () => {
  const template = makeTemplate();
  const v1 = gitIn(template, 'rev-parse', 'HEAD');
  const project = init('copied');
  write(project, 'own.md', 'own\n');
  commit(project, 'Initial commit');
  gitIn(project, 'fetch', '-q', template, 'main');
  gitIn(project, 'checkout', '-q', v1, '--', '.');
  commit(project, 'chore: copy the template');
  write(template, 'docs/b.md', 'b changed\n');
  commit(template, 'docs: change b');
  const latest = fetch(project, template);

  const failed = run(project, latest);

  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /--base <commit>/);
  assert.equal(failed.stdout, '');
  assert.equal(gitIn(project, 'status', '--porcelain'), '');

  const result = run(project, '--base', v1, latest);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(project, 'docs/b.md'), 'b changed\n');
  assert.match(result.stdout, /^Base: \S+ \(from --base\)/);
});

test('with --no-base, the script adds the template files that the repository does not have, keeps the others, and lists no breaking changes', () => {
  const template = makeTemplate();
  chmodSync(join(template, '.githooks/pre-push'), 0o755);
  gitIn(template, 'update-index', '--chmod=+x', '.githooks/pre-push');
  commit(template, 'chore: make the hook executable');
  write(template, 'docs/b.md', 'b changed\n');
  commit(template, 'feat!: rename the label\n\n## Breaking change\n\nRename the label in the settings.\n');
  const project = init('existing');
  write(project, 'README.md', '# Demo\n');
  write(project, 'docs/b.md', 'own b\n');
  write(project, 'docs/own.md', 'own\n');
  commit(project, 'Initial commit');
  const latest = fetch(project, template);

  const result = run(project, '--no-base', latest);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Base: none \(from --no-base\)\n/);
  assert.doesNotMatch(result.stdout, /Breaking changes/);
  assert.equal(read(project, 'docs/a.md'), 'Name: NAME\ntwo\nthree\n');
  assert.equal(read(project, 'docs/c.md'), 'c\n');
  assert.match(gitIn(project, 'ls-files', '-s', '.githooks/pre-push'), /^100755 /);
  assert.equal(read(project, 'README.md'), '# Demo\n');
  assert.equal(read(project, 'docs/b.md'), 'own b\n');
  assert.equal(read(project, 'docs/own.md'), 'own\n');
  assert.match(result.stdout, /Not merged: new template files at a path where the repository has other content[^\n]*\n {2}docs\/b\.md\n/);
  assert.equal(recorded(project), latest);
});

test('with --no-base, a file that a [path] section skips is added when the repository does not have it, and kept when it has it', () => {
  const template = makeTemplate({
    LICENSE: 'license\n',
    '.template-source': `${RECORD}[path "LICENSE"]\n\tskip = true\n`,
  });
  const bare = init('bare');
  write(bare, 'docs/own.md', 'own\n');
  commit(bare, 'Initial commit');
  const withLicense = init('with-license');
  write(withLicense, 'LICENSE', 'own license\n');
  commit(withLicense, 'Initial commit');

  const bareResult = run(bare, '--no-base', fetch(bare, template));
  const licenseResult = run(withLicense, '--no-base', fetch(withLicense, template));

  assert.equal(bareResult.status, 0, bareResult.stderr);
  assert.equal(read(bare, 'README.md'), '# NAME\n');
  assert.equal(read(bare, 'LICENSE'), 'license\n');
  assert.doesNotMatch(bareResult.stdout, /skips these paths/);
  assert.equal(licenseResult.status, 0, licenseResult.stderr);
  assert.equal(read(withLicense, 'README.md'), '# NAME\n');
  assert.equal(read(withLicense, 'LICENSE'), 'own license\n');
  assert.match(licenseResult.stdout, /skips these paths[^\n]*\n {2}LICENSE\n/);
});

test('--no-base stops when .template-source holds a template commit, or when --base is also given, and changes nothing', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'));
  write(template, 'docs/b.md', 'b changed\n');
  commit(template, 'docs: change b');
  const latest = fetch(project, template);

  const withRecord = run(project, '--no-base', latest);
  const withBase = run(project, '--no-base', '--base', latest, latest);

  assert.equal(withRecord.status, 1);
  assert.match(withRecord.stderr, /holds the template commit/);
  assert.equal(withBase.status, 1);
  assert.match(withBase.stderr, /--base or --no-base, not both/);
  assert.equal(gitIn(project, 'status', '--porcelain'), '');
  assert.equal(read(project, 'docs/b.md'), 'b\n');
});

test('changes to tracked files stop the script before it changes a file', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'));
  write(project, 'docs/a.md', 'not committed\n');
  write(template, 'docs/b.md', 'b changed\n');
  commit(template, 'docs: change b');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Tracked files have changes/);
  assert.equal(read(project, 'docs/b.md'), 'b\n');
  assert.equal(read(project, 'docs/a.md'), 'not committed\n');
});

test('prints the "## Breaking change" section of each landing commit with "!" after the type', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'));
  write(template, 'docs/b.md', 'b changed\n');
  commit(template, 'feat!: rename the label\n\n## Why\n\nA reason.\n\n## Breaking change\n\nRename the label in the settings.\n\n## Summary\n\n- A summary.\n');
  write(template, 'docs/c.md', 'c changed\n');
  commit(template, 'docs: change c\n\n## Breaking change\n\nNot breaking.\n');
  write(template, 'docs/a.md', 'Name: NAME\ntwo\nthree\nfour\n');
  commit(template, 'fix(ci)!: no section');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  const breaking = result.stdout.slice(result.stdout.indexOf('Breaking changes'));
  assert.match(breaking, /feat!: rename the label\n {4}Rename the label in the settings\.\n/);
  assert.match(breaking, /fix\(ci\)!: no section\n {4}\(The commit has no "## Breaking change" section/);
  assert.doesNotMatch(breaking, /A reason|A summary|Not breaking/);
});

test('with log.showSignature, the report still prints the "## Breaking change" section of a signed commit', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'));
  const key = join(template, '..', `${template.split(/[\\/]/).pop()}-key`);
  temps.push(key, `${key}.pub`);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
  write(template, 'docs/b.md', 'b changed\n');
  gitIn(template, 'add', '-A');
  gitIn(template, '-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, 'commit', '-q', '-S', '-m',
    'feat!: rename the label\n\n## Breaking change\n\nRename the label in the settings.\n');
  gitIn(project, 'config', 'log.showSignature', 'true');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /feat!: rename the label\n {4}Rename the label in the settings\.\n/);
});

test('an untracked file that Git ignores at a path that the update writes stops the script, and the file stays', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'), () => {
    gitIn(project, 'rm', '-q', '--cached', '.template-source');
    write(project, '.gitignore', '.template-source\nlocal.env\n');
  });
  write(project, 'local.env', 'secret of the project\n');
  write(template, 'local.env', 'template\n');
  commit(template, 'feat: add local.env');

  const result = run(project, fetch(project, template));

  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /Untracked files are at paths that the update writes: [^\n]*\.template-source/);
  assert.match(result.stderr, /Untracked files are at paths that the update writes: [^\n]*local\.env/);
  assert.equal(read(project, 'local.env'), 'secret of the project\n');
  assert.match(read(project, '.template-source'), /\[path "README\.md"\]/);
  assert.equal(gitIn(project, 'status', '--porcelain'), '');
});

test('--help prints the usage, and wrong input is an error', () => {
  const template = makeTemplate();
  const project = makeProject(template);
  setup(project, gitIn(template, 'rev-parse', 'HEAD'));

  const help = run(project, '--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: /);

  for (const args of [[], ['--base'], ['--unknown', 'HEAD'], ['no-such-commit'], ['--base', 'HEAD', fetch(project, template)]]) {
    const result = run(project, ...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stdout, '', args.join(' '));
    assert.notEqual(result.stderr, '', args.join(' '));
  }
});
