#!/usr/bin/env node
// Merges the template changes since the recorded template commit into the repository. See --help.
// docs/template.md of the template runs this file from a fetched template commit, so it imports no other file of the template.
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RECORD = '.template-source';
// The first version with merge-tree --merge-base.
const MIN_GIT = [2, 40];
// commit-tree needs an identity. The commits that it makes are only inputs of merge-tree, and no ref points to them.
const IDENTITY = {
  GIT_AUTHOR_NAME: 'template update',
  GIT_AUTHOR_EMAIL: 'template-update@localhost',
  GIT_COMMITTER_NAME: 'template update',
  GIT_COMMITTER_EMAIL: 'template-update@localhost',
};

const HELP = `Usage: node "<script>" [--base <commit> | --no-base] <latest>

Merges the template changes from the base commit to <latest> into the files of the repository.
The script changes the working tree and the index. It does not commit.

Run the command in the repository to update. Tracked files must have no
changes in the working tree or the index. No untracked file, also no file that Git ignores, can
be at a path that the update writes. The script needs Git 2.40 or later.

  <script>          The path of this file.
  <latest>          The template commit to update to, for example FETCH_HEAD after
                    "git fetch <template-url> main".
  --base <commit>   The template commit that the repository is based on. Default: template.commit
                    in .template-source. If that value is not a commit hash, the script uses the
                    commit on the first-parent line of <latest> that has the same tree as the first
                    commit of the repository. A repository from "Use this template" has such a commit.
  --no-base         The repository has no template commit, for example a repository that exists
                    before it gets the template. The base has no files.
                    The script adds each template file that the repository does not have.
                    A [path] section with skip = true applies only to a file that the repository
                    has. The script adds a skipped file that the repository does not have.
                    The script lists each path that the repository has with other content.
                    The script does not list breaking changes.
                    The script stops if .template-source holds a template commit.
                    Do not use it with --base.
  --help            Print this text.

.template-source:
  A [path "<template path>"] section names a template file, or a template folder that ends with
  "/". It holds one of these settings:
    local = <path>   The repository holds the file or the folder at <path>. A folder ends with "/".
    skip = true      The script does not merge the path, and lists it if the template changed it.
  When the longer path of two sections matches a file, the script uses that section.
  The script merges the [path] sections of the base, <latest> and HEAD before it merges the
  files. A section that HEAD did not change since the base gets the section of <latest>: the
  script adds, changes or deletes it. HEAD keeps a section that it added, changed or deleted.
  After the merge, the script sets template.commit to <latest>, sets template.url to the value
  in <latest>, writes the merged [path] sections, and stages .template-source. If HEAD has no
  .template-source, the script uses the file of <latest>.
  The comment lines at the top are the lines before the first line that is not empty and not a
  comment ("#" or ";"). The script merges the template changes to these lines like the lines of
  a file. If HEAD and <latest> changed the same lines or adjacent lines, these lines get
  conflict markers. The index then holds the file with the comment lines of each side as the
  conflict stages. The script does not merge the other comment lines. When it deletes or
  replaces a [path] section, it also deletes the comment lines from that section to the next
  section.

Which template paths the script merges, after the [path] sections map them:
  - A path in the base and in HEAD: a three-way merge. If the template deleted the path, the
    merge deletes it too, or gives a conflict if the repository changed the file.
  - A path in the base and not in HEAD: the repository deleted or moved it. The script does not
    merge it, and lists it if the template changed it.
  - A path in <latest> and not in the base: the script adds it if HEAD has the nearest folder
    above it that the base has. Otherwise, the script lists it and does not add it. The script
    also lists it and does not change the repository in these cases:
      - HEAD has the path with other content.
      - HEAD has a file under the path, or a file at a folder above the path, and the script
        does not merge that file.
    If the script merges the file at a folder above the path, the merge gives a conflict.

Output:
  A report on stdout: the base and <latest>, the paths that the merge changed, the conflicts,
  the paths that the script did not merge, and the "## Breaking change" section of each commit
  on the first-parent line from the base to <latest> that has "!" after the type in its subject.

Exit codes:
  0  The merge has no conflicts.
  1  Wrong input or a Git error. The script prints the error on stderr. An error before the
     script writes the merge result changes no file.
  2  The merge has conflicts. The conflicted paths are unmerged in the index. A file with a
     content conflict has conflict markers. In a file/folder conflict, Git moves the file of one
     side to a new path, and the report names it. Resolve each conflict, then run "git add".

Example:
  git fetch https://github.com/c-w-z/commit-decision-record.git main
  node "<script>" FETCH_HEAD
`;

class Failure extends Error {}

function run(args, { input, env, codes = [0] } = {}) {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
    maxBuffer: Infinity,
    input,
    env: env && { ...process.env, ...env },
  });
  if (result.error) throw new Failure(`Could not run git: ${result.error.message}`);
  if (!codes.includes(result.status)) {
    throw new Failure(result.stderr.trim() || `git ${args[0]} failed with exit code ${result.status}.`);
  }
  return result;
}

const git = (args, options) => run(args, options).stdout;

function parseArgs(args) {
  let base;
  let noBase = false;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base') {
      if (i + 1 >= args.length) throw new Failure('--base needs a commit. Run the script with --help.');
      base = args[++i];
    } else if (args[i] === '--no-base') {
      noBase = true;
    } else if (args[i].startsWith('-')) {
      throw new Failure(`Unknown option ${args[i]}. Run the script with --help.`);
    } else {
      rest.push(args[i]);
    }
  }
  if (rest.length !== 1) throw new Failure('Give one <latest>. Run the script with --help.');
  if (noBase && base !== undefined) throw new Failure('Use --base or --no-base, not both. Run the script with --help.');
  return { base, noBase, latest: rest[0] };
}

function checkGitVersion() {
  const match = /(\d+)\.(\d+)/.exec(git(['version']));
  const [major, minor] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
  if (major < MIN_GIT[0] || (major === MIN_GIT[0] && minor < MIN_GIT[1])) {
    throw new Failure(`The script needs Git ${MIN_GIT.join('.')} or later for merge-tree --merge-base.`);
  }
}

function commitOf(rev, name) {
  const result = run(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], { codes: [0, 1] });
  if (result.status !== 0) throw new Failure(`${name} ${rev} is not a commit in this repository.`);
  return result.stdout.trim();
}

const hasPath = (spec) => run(['cat-file', '-e', spec], { codes: [0, 128] }).status === 0;

// Splits the text of a record into the comment lines at the top and the rest. See .template-source in --help.
function splitTop(text) {
  let end = 0;
  while (end < text.length) {
    const newline = text.indexOf('\n', end);
    const next = newline < 0 ? text.length : newline + 1;
    const line = text.slice(end, next).trim();
    if (line !== '' && !line.startsWith('#') && !line.startsWith(';')) break;
    end = next;
  }
  return [text.slice(0, end), text.slice(end)];
}

// Returns the entries of a Git config blob as [key, value] pairs. The value is null for a key with no "=".
function readConfig(spec) {
  return git(['config', '--blob', spec, '--list', '-z'])
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const newline = entry.indexOf('\n');
      return newline < 0 ? [entry, null] : [entry.slice(0, newline), entry.slice(newline + 1)];
    });
}

function parseBool(value, key) {
  if (value === null) return true;
  const lower = value.toLowerCase();
  if (['true', 'yes', 'on', '1'].includes(lower)) return true;
  if (['false', 'no', 'off', '0', ''].includes(lower)) return false;
  throw new Failure(`${RECORD}: ${key} must be true or false, not "${value}".`);
}

// Returns the [path] sections of a record as a map from the template path to the rule.
function pathSections(config, label) {
  const sections = new Map();
  for (const [key, value] of config) {
    if (!key.startsWith('path.')) continue;
    const dot = key.lastIndexOf('.');
    const from = key.slice('path.'.length, dot);
    const name = key.slice(dot + 1);
    const rule = sections.get(from) ?? { from, local: undefined, skip: false };
    if (name === 'local') rule.local = value ?? '';
    else if (name === 'skip') rule.skip = parseBool(value, key);
    else throw new Failure(`${label}: unknown setting ${key}. A [path] section holds local or skip.`);
    sections.set(from, rule);
  }
  for (const rule of sections.values()) {
    const where = `${label}: [path "${rule.from}"]`;
    if (rule.skip && rule.local !== undefined) throw new Failure(`${where} has both local and skip.`);
    if (!rule.skip && !rule.local) throw new Failure(`${where} needs local = <path> or skip = true.`);
    if (!rule.skip && rule.from.endsWith('/') !== rule.local.endsWith('/')) {
      throw new Failure(`${where}: a folder maps to a folder, and both end with "/".`);
    }
  }
  return sections;
}

// On Linux and macOS, a file at a parent folder of the path gives ENOTDIR. On Windows, it gives ENOENT.
const stat = (path) => {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  }
};
const onDisk = (path) => stat(path) !== undefined;
const isFile = (path) => stat(path)?.isDirectory() === false;
const parents = (path) => [...path.matchAll(/\//g)].map((match) => path.slice(0, match.index));

const ruleText = (rule) => (rule ? (rule.skip ? 'skip = true' : `local = ${rule.local}`) : undefined);

// A three-way merge of the [path] sections, one section at a time. A section that the repository did not change
// since the base follows the template. Otherwise the repository keeps its section, also when it deleted the section.
// Returns the merged sections, and the sections that the merge changes in the record of the repository.
function mergeSections(base, latest, head) {
  const merged = new Map();
  const changes = [];
  for (const from of new Set([...base.keys(), ...latest.keys(), ...head.keys()])) {
    const inHead = head.get(from);
    const rule = ruleText(inHead) === ruleText(base.get(from)) ? latest.get(from) : inHead;
    if (rule) merged.set(from, rule);
    if (ruleText(rule) !== ruleText(inHead)) changes.push({ from, rule, inHead });
  }
  return { merged, changes };
}

// Returns the path in the repository for a template path, or null for a path that the repository skips.
function mapPath(rules, path) {
  for (const rule of rules) {
    if (rule.from.endsWith('/') ? path.startsWith(rule.from) : path === rule.from) {
      return rule.skip ? null : rule.local + path.slice(rule.from.length);
    }
  }
  return path;
}

// Returns the files of a commit as a map from path to { mode, oid }, without the record.
function lsTree(rev) {
  const files = new Map();
  for (const line of git(['ls-tree', '-r', '-z', '--full-tree', rev]).split('\0')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const [mode, , oid] = line.slice(0, tab).split(' ');
    const path = line.slice(tab + 1);
    if (path !== RECORD) files.set(path, { mode, oid });
  }
  return files;
}

function folders(paths) {
  const result = new Set();
  for (const path of paths) {
    for (let slash = path.indexOf('/'); slash >= 0; slash = path.indexOf('/', slash + 1)) {
      result.add(path.slice(0, slash));
    }
  }
  return result;
}

const sameFile = (a, b) => a.mode === b.mode && a.oid === b.oid;

// The tree of the first commit of a repository from "Use this template" is the tree of one template commit.
function findBaseFromFirstCommit(latest) {
  const first = git(['rev-list', '--first-parent', '--max-parents=0', 'HEAD']).trim();
  const tree = git(['rev-parse', `${first}^{tree}`]).trim();
  for (const line of git(['log', '--first-parent', '--no-show-signature', '--format=%H %T', latest]).split('\n')) {
    const [hash, commitTree] = line.split(' ');
    if (commitTree === tree) return hash;
  }
  return null;
}

class Scratch {
  constructor() {
    this.dir = mkdtempSync(join(tmpdir(), 'template-update-'));
    this.count = 0;
  }

  // Returns a commit whose tree holds the files. The index file is temporary, so the index of the repository stays as it is.
  commit(files) {
    const env = { ...IDENTITY, GIT_INDEX_FILE: join(this.dir, `index-${this.count++}`) };
    const input = [...files].map(([path, file]) => `${file.mode} ${file.oid}\t${path}\0`).join('');
    git(['update-index', '-z', '--index-info'], { input, env });
    const tree = git(['write-tree'], { env }).trim();
    return git(['commit-tree', tree, '-m', 'template update input'], { env }).trim();
  }

  // Returns the tree of HEAD with the changes applied: a file for each path to a file, a deletion for each path to null.
  treeOfHead(changes, nullOid) {
    const env = { GIT_INDEX_FILE: join(this.dir, `index-${this.count++}`) };
    git(['read-tree', 'HEAD'], { env });
    const input = [...changes]
      .map(([path, file]) => (file ? `${file.mode} ${file.oid}\t${path}\0` : `0 ${nullOid}\t${path}\0`))
      .join('');
    git(['update-index', '-z', '--index-info'], { input, env });
    return git(['write-tree'], { env }).trim();
  }

  // Returns the record file for the merge: the file of the commit `from`, or an empty file, with template.commit set to
  // latest, template.url set to the value of latest, and the changes of the merge of the [path] sections. From HEAD, the
  // comment lines at the top get a three-way merge with those of base and latest. With a conflict, `stages` holds the
  // file with the comment lines of each side.
  record(from, base, latest, sectionChanges) {
    const file = join(this.dir, 'record');
    const [top, rest] = splitTop(from ? git(['cat-file', 'blob', `${from}:${RECORD}`]) : '');
    // git config cannot parse conflict markers, and a removed first section would move later comments into the top.
    // So it changes the file without the top.
    writeFileSync(file, rest);
    git(['config', '--file', file, 'template.commit', latest]);
    for (const { from: path, rule, inHead } of sectionChanges) {
      if (inHead) git(['config', '--file', file, '--remove-section', `path.${path}`]);
      if (rule) git(['config', '--file', file, `path.${path}.${rule.skip ? 'skip' : 'local'}`, rule.skip ? 'true' : rule.local]);
    }
    const url = hasPath(`${latest}:${RECORD}`)
      ? readConfig(`${latest}:${RECORD}`).find(([key]) => key === 'template.url')?.[1]
      : undefined;
    if (url) git(['config', '--file', file, 'template.url', url]);
    const body = readFileSync(file, 'utf8');
    const blob = (text) => ({ mode: '100644', oid: git(['hash-object', '-w', `--path=${RECORD}`, '--stdin'], { input: text }).trim() });
    if (from !== 'HEAD') return { file: blob(top + body), stages: [] };

    const tops = {
      repository: top,
      base: base !== null && hasPath(`${base}:${RECORD}`) ? splitTop(git(['cat-file', 'blob', `${base}:${RECORD}`]))[0] : '',
      template: hasPath(`${latest}:${RECORD}`) ? splitTop(git(['cat-file', 'blob', `${latest}:${RECORD}`]))[0] : '',
    };
    const paths = {};
    for (const [name, text] of Object.entries(tops)) {
      paths[name] = join(this.dir, `top-${name}`);
      writeFileSync(paths[name], text);
    }
    // merge-file exits with the number of conflicts, at most 127, and with a higher code on an error.
    const merged = run(
      ['merge-file', '-p', '-L', 'repository', '-L', 'base', '-L', 'template', paths.repository, paths.base, paths.template],
      { codes: [...Array(128).keys()] },
    );
    const result = blob(merged.stdout + body);
    if (merged.status === 0) return { file: result, stages: [] };
    const stages = [tops.base, tops.repository, tops.template].map((text, i) => ({
      ...blob(text + body),
      stage: `${i + 1}`,
      path: RECORD,
    }));
    return { file: result, stages };
  }

  remove() {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

// Parses the output of merge-tree -z: the tree, the stages of conflicted paths, and the conflict messages.
function parseMergeTree(output) {
  const parts = output.split('\0');
  const stages = [];
  let i = 1;
  for (; i < parts.length && parts[i] !== ''; i++) {
    const tab = parts[i].indexOf('\t');
    const [mode, oid, stage] = parts[i].slice(0, tab).split(' ');
    stages.push({ mode, oid, stage, path: parts[i].slice(tab + 1) });
  }
  const messages = [];
  for (i++; i < parts.length - 1; ) {
    const count = Number(parts[i]);
    const type = parts[i + count + 1];
    const message = parts[i + count + 2];
    if (type?.startsWith('CONFLICT')) messages.push(message.trim());
    i += count + 3;
  }
  return { tree: parts[0], stages, messages };
}

function breakingChanges(base, latest) {
  const result = [];
  // With log.showSignature, Git writes the signature check before each record.
  const parts = git(['log', '--first-parent', '--reverse', '--no-show-signature', '--format=%h %s%x00%B%x00', `${base}..${latest}`])
    .split('\0');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const head = parts[i].replace(/^\n/, '');
    const subject = head.slice(head.indexOf(' ') + 1);
    if (!/^[a-z]+(\([^)]*\))?!:/.test(subject)) continue;
    const lines = parts[i + 1].replace(/\r/g, '').split('\n');
    const start = lines.findIndex((line) => line.trim() === '## Breaking change');
    let section = null;
    if (start >= 0) {
      const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
      section = lines.slice(start + 1, end < 0 ? lines.length : end).join('\n').trim();
    }
    result.push({ head, section });
  }
  return result;
}

function list(title, items) {
  if (items.length === 0) return '';
  return `\n${title}\n${items.map((item) => `  ${item}\n`).join('')}`;
}

function update({ base: baseArg, noBase, latest: latestArg }) {
  checkGitVersion();
  process.chdir(git(['rev-parse', '--show-toplevel']).trim());
  commitOf('HEAD', 'HEAD');
  run(['update-index', '-q', '--refresh'], { codes: [0, 1] });
  if (git(['status', '--porcelain', '--untracked-files=no']) !== '') {
    throw new Failure('Tracked files have changes. Commit or stash them, then run the script again.');
  }
  const latest = commitOf(latestArg, '<latest>');
  // Mode 0 with the null object ID removes a path in update-index --index-info. A SHA-256 repository has longer IDs.
  const nullOid = '0'.repeat(latest.length);
  const recordInHead = hasPath(`HEAD:${RECORD}`);
  const recordInLatest = hasPath(`${latest}:${RECORD}`);
  const latestConfig = recordInLatest ? readConfig(`${latest}:${RECORD}`) : [];
  const config = recordInHead ? readConfig(`HEAD:${RECORD}`) : latestConfig;

  // With --no-base, the base is null: it has no files and no record.
  let base = null;
  let baseFrom;
  const recorded = recordInHead ? config.find(([key]) => key === 'template.commit')?.[1] : undefined;
  const hasRecordedCommit = recorded && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(recorded);
  if (noBase) {
    // The record would then say that the repository has all the changes of <latest>, but it has not merged them.
    if (hasRecordedCommit) {
      throw new Failure(`${RECORD} holds the template commit ${recorded}. Run the script without --no-base, to merge the changes since that commit.`);
    }
    baseFrom = '--no-base';
  } else if (baseArg !== undefined) {
    base = commitOf(baseArg, '--base');
    baseFrom = '--base';
  } else if (hasRecordedCommit) {
    base = commitOf(recorded, `template.commit in ${RECORD}`);
    baseFrom = RECORD;
  } else {
    base = findBaseFromFirstCommit(latest);
    if (!base) {
      throw new Failure(
        `${RECORD} has no template commit, and no template commit has the files of the first commit of the repository. Give the template commit that the repository is based on with --base <commit>.`,
      );
    }
    baseFrom = 'the template commit with the files of the first commit of the repository';
  }
  if (base !== null && run(['merge-base', '--is-ancestor', base, latest], { codes: [0, 1] }).status !== 0) {
    throw new Failure(`The base ${base} is not on the history of <latest> ${latest}.`);
  }

  const sections = mergeSections(
    pathSections(base !== null && hasPath(`${base}:${RECORD}`) ? readConfig(`${base}:${RECORD}`) : [], `${RECORD} of the base`),
    pathSections(latestConfig, `${RECORD} of <latest>`),
    pathSections(config, recordInHead ? RECORD : `${RECORD} of <latest>`),
  );
  const rules = [...sections.merged.values()].sort((a, b) => b.from.length - a.from.length);

  const baseFiles = base === null ? new Map() : lsTree(base);
  const latestFiles = lsTree(latest);
  const headFiles = lsTree('HEAD');
  const baseFolders = folders(baseFiles.keys());
  const headFolders = folders(headFiles.keys());
  const mapped = new Map();

  // A new template file goes into a folder that the repository kept. The nearest folder of the base decides.
  const folderKept = (path) => {
    for (let slash = path.lastIndexOf('/'); slash >= 0; slash = path.lastIndexOf('/', slash - 1)) {
      const folder = path.slice(0, slash);
      if (!baseFolders.has(folder)) continue;
      const local = mapPath(rules, `${folder}/`);
      return local !== null && headFolders.has(local.slice(0, -1));
    }
    return true;
  };

  const inputs = { base: new Map(), head: new Map(), latest: new Map() };
  const report = { skipped: [], notInHead: [], notAdded: [], differs: [] };
  const added = [];
  for (const path of new Set([...baseFiles.keys(), ...latestFiles.keys()])) {
    const inBase = baseFiles.get(path);
    const inLatest = latestFiles.get(path);
    const changed = !(inBase && inLatest && sameFile(inBase, inLatest));
    let local = mapPath(rules, path);
    // With --no-base, skip protects a file that the repository has. A file that the repository does not have has nothing to protect.
    if (local === null && base === null && !headFiles.has(path)) local = path;
    if (local === null) {
      if (changed) report.skipped.push(path);
      continue;
    }
    if (local === RECORD) throw new Failure(`${RECORD}: a [path] section maps ${path} to ${RECORD}.`);
    if (mapped.has(local)) throw new Failure(`${RECORD}: ${mapped.get(local)} and ${path} both map to ${local}.`);
    mapped.set(local, path);
    const named = local === path ? path : `${local} (template: ${path})`;
    const inHead = headFiles.get(local);
    if (inBase) {
      if (inHead) {
        inputs.base.set(local, inBase);
        inputs.head.set(local, inHead);
        if (inLatest) inputs.latest.set(local, inLatest);
      } else if (changed && inLatest) {
        report.notInHead.push(named);
      }
    } else if (inHead) {
      if (!sameFile(inHead, inLatest)) report.differs.push(named);
    } else if (folderKept(path)) {
      added.push({ local, named, file: inLatest });
    } else {
      report.notAdded.push(named);
    }
  }

  // merge-tree sees only the files in its inputs. A new template file must not take the path of a folder or of a parent
  // folder that holds only files of the repository, because writing it would delete those files.
  const outside = [...headFiles.keys()].filter((path) => !inputs.head.has(path));
  const outsideFiles = new Set(outside);
  const outsideFolders = folders(outside);
  for (const { local, named, file } of added) {
    let collides = outsideFolders.has(local);
    for (let slash = local.indexOf('/'); !collides && slash >= 0; slash = local.indexOf('/', slash + 1)) {
      collides = outsideFiles.has(local.slice(0, slash));
    }
    if (collides) report.differs.push(named);
    else inputs.latest.set(local, file);
  }

  const scratch = new Scratch();
  let merge;
  try {
    const result = run(
      [
        'merge-tree', '--write-tree', '-z',
        `--merge-base=${scratch.commit(inputs.base)}`,
        scratch.commit(inputs.head),
        scratch.commit(inputs.latest),
      ],
      { codes: [0, 1] },
    );
    merge = parseMergeTree(result.stdout);
    const merged = lsTree(merge.tree);
    const changes = new Map();
    // merge-tree can write a path that no input has: in a file/folder conflict, it moves the file to a new path.
    for (const path of new Set([...inputs.head.keys(), ...inputs.latest.keys(), ...merged.keys()])) {
      const before = inputs.head.get(path);
      const after = merged.get(path) ?? null;
      if (before && after && sameFile(before, after)) continue;
      if (!before && !after) continue;
      changes.set(path, after);
    }
    merge.changes = changes;
    // The record goes into the same tree as the merge, so a failure before read-tree leaves the repository as it was.
    const recordFile = scratch.record(recordInHead ? 'HEAD' : recordInLatest ? latest : null, base, latest, sections.changes);
    if (recordFile.stages.length > 0) {
      merge.stages.push(...recordFile.stages);
      merge.messages.push(`CONFLICT (content): Merge conflict in the comment lines at the top of ${RECORD}`);
    }
    const record = new Map(changes).set(RECORD, recordFile.file);
    const target = scratch.treeOfHead(record, nullOid);
    // The merge deletes only the paths that it plans to delete. Any other deletion is a bug of this script, and it
    // would remove files of the repository without a report.
    const deleted = git(['diff-tree', '-r', '-z', '--name-only', '--no-renames', '--diff-filter=D', 'HEAD', target])
      .split('\0')
      .filter((path) => path !== '' && changes.get(path) !== null);
    if (deleted.length > 0) {
      throw new Failure(`The merge would delete files that it does not report: ${deleted.join(', ')}. The script changed nothing.`);
    }
    // read-tree -u overwrites an untracked file that Git ignores, so the script checks the paths that it writes.
    const tracked = (path) => headFiles.has(path) || (path === RECORD && recordInHead);
    const untracked = [...record]
      .filter(([path, file]) => file !== null && !tracked(path))
      .flatMap(([path]) => [path, ...parents(path).filter((parent) => !tracked(parent) && isFile(parent))])
      .filter((path, index, all) => onDisk(path) && all.indexOf(path) === index);
    if (untracked.length > 0) {
      throw new Failure(
        `Untracked files are at paths that the update writes: ${untracked.join(', ')}. ` +
          'Move them, then run the script again. The script changed nothing.',
      );
    }
    git(['read-tree', '-m', '-u', 'HEAD', target]);
  } finally {
    scratch.remove();
  }

  const conflicted = [...new Set(merge.stages.map((entry) => entry.path))];
  if (conflicted.length > 0) {
    const input = [
      ...conflicted.map((path) => `0 ${nullOid}\t${path}\0`),
      ...merge.stages.map((entry) => `${entry.mode} ${entry.oid} ${entry.stage}\t${entry.path}\0`),
    ].join('');
    git(['update-index', '-z', '--index-info'], { input });
  }

  const changed = [...merge.changes].map(([path, file]) => {
    const mark = conflicted.includes(path) ? 'C' : !file ? 'D' : inputs.head.has(path) ? 'M' : 'A';
    return `${mark} ${path}`;
  });
  // The record is not in merge.changes, because the script writes it after the merge.
  if (conflicted.includes(RECORD)) changed.push(`C ${RECORD}`);
  const breaking = (base === null ? [] : breakingChanges(base, latest)).map(({ head, section }) =>
    `${head}\n${(section ?? '(The commit has no "## Breaking change" section. Read its pull request.)').replace(/^/gm, '    ')}`,
  );
  process.stdout.write(
    `Base: ${base ?? 'none'} (from ${baseFrom})\nLatest: ${latest}\n` +
      (base === latest ? 'The repository is based on <latest>. The template has no changes.\n' : '') +
      list('Changed by the merge (M changed, A added, D deleted, C conflict):', changed) +
      list(
        'Conflicts. In the conflict markers, the first side is the repository and the second side is the template. Resolve each one, then run "git add <path>":',
        merge.messages,
      ) +
      list('Not merged: the template changed these paths, and the repository does not have them:', report.notInHead) +
      list('Not added: new template files in a folder that the repository does not have:', report.notAdded) +
      list('Not merged: new template files at a path where the repository has other content, a folder or a file in a parent folder:', report.differs) +
      list(`Not merged: ${RECORD} skips these paths, and the template changed them:`, report.skipped) +
      list(
        `Changed [path] sections of ${RECORD}: the template changed them, and the repository did not:`,
        sections.changes.map(({ from, rule }) => `[path "${from}"] ${rule ? ruleText(rule) : '(deleted)'}`),
      ) +
      list('Breaking changes. Do the steps that the files do not hold, for example labels and settings:', breaking) +
      // With a conflict, each stage of the record holds <latest>, but the record is unmerged until the reader resolves it.
      `\n${conflicted.includes(RECORD) ? '' : `${RECORD} now records ${latest}. `}` +
      (conflicted.length > 0 ? 'Resolve the conflicts and run "git add <path>". Then review' : 'Review') +
      ' the staged changes, and commit them in one commit.\n' +
      'The merge can bring new placeholders and template comments. Quick start step 2 of docs/template.md in the template gives the command that finds them.\n',
  );
  return conflicted.length > 0 ? 2 : 0;
}

function main(args) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(HELP);
    return;
  }
  try {
    process.exitCode = update(parseArgs(args));
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

// process.exitCode, not process.exit(): on a pipe, process.exit() can end the process before stdout is written.
main(process.argv.slice(2));
