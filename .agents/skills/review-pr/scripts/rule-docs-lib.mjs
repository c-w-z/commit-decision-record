// The logic of rule-docs.mjs. Tests call collect() with a skill file of their own.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

export const HELP = `Usage: node "<rule-docs>"

Print the rule docs that SKILL.md of the review-pr skill links: each Markdown file outside the
skill folder. Run it in the root folder of the target repo. The script reads each linked file at
the same path in that folder, also when the skill is in another repo. The skill folder must be
.agents/skills/<name>/ of its repo.

  --help  Print this text.

Output:
  "=== <path>#<anchor>" starts a linked section. "=== <path>" starts a linked file without an
  anchor. A path is relative to the root folder of the repo.
  A section goes from its heading to the next heading of the same or a higher level. A line in
  a fenced code block is not a heading. A section that is in another printed section of the
  same file is not printed again. The output follows the order of the first link to each file.

Exit codes:
  0  All linked files and sections printed.
  1  Invalid input, a linked file that does not exist, or an anchor without a heading. See
     stderr. Nothing goes to stdout.
`;

// The anchor that GitHub gives a heading. Two equal anchors get -1, -2 and so on.
function slug(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
}

// Each heading with its line, level and anchor. A line in a fenced code block is not a heading.
function headings(lines) {
  const found = [];
  const seen = new Map();
  let fence;
  lines.forEach((line, i) => {
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && !line.trim().slice(open[1].length).trim()) fence = undefined;
      return;
    }
    if (open) {
      fence = open[1];
      return;
    }
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (!heading) return;
    const base = slug(heading[2]);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    found.push({ line: i, level: heading[1].length, anchor: count ? `${base}-${count}` : base });
  });
  return found;
}

// The Markdown files and anchors that the skill file links, outside the skill folder, in link order.
// Each path is relative to the root folder of the repo of the skill: three folders above the skill folder.
function links(skillFile) {
  const folder = dirname(skillFile);
  const root = resolve(folder, '..', '..', '..');
  const targets = [];
  for (const match of readFileSync(skillFile, 'utf8').matchAll(/\]\(([^)\s]+)\)/g)) {
    const [target, anchor = ''] = match[1].split('#');
    if (/^[a-z]+:/i.test(target) || !target.endsWith('.md')) continue;
    const file = resolve(folder, target);
    if (file.startsWith(folder + sep)) continue;
    targets.push({ name: relative(root, file).split(sep).join('/'), anchor: decodeURIComponent(anchor) });
  }
  return targets;
}

export function collect({ args, skillFile, cwd }) {
  if (args.includes('--help')) return { code: 0, stdout: HELP, stderr: '' };
  if (args.length) return { code: 1, stdout: '', stderr: `unexpected argument: ${args[0]}\n` };

  const errors = [];
  const files = new Map();
  for (const { name, anchor } of links(skillFile)) {
    if (!files.has(name)) {
      const file = join(cwd, name);
      if (name.startsWith('../') || !existsSync(file)) {
        errors.push(name.startsWith('../') ? `link outside the repo: ${name}` : `linked file does not exist: ${name}`);
        files.set(name, undefined);
        continue;
      }
      const lines = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
      files.set(name, { name, lines, heads: headings(lines), parts: [] });
    }
    const doc = files.get(name);
    if (!doc) continue;
    if (!anchor) {
      doc.parts.push({ label: doc.name, start: 0, end: doc.lines.length });
      continue;
    }
    const i = doc.heads.findIndex((heading) => heading.anchor === anchor);
    if (i < 0) {
      errors.push(`no heading for the anchor: ${doc.name}#${anchor}`);
      continue;
    }
    const next = doc.heads.slice(i + 1).find((heading) => heading.level <= doc.heads[i].level);
    doc.parts.push({ label: `${doc.name}#${anchor}`, start: doc.heads[i].line, end: next ? next.line : doc.lines.length });
  }
  if (errors.length) return { code: 1, stdout: '', stderr: `${[...new Set(errors)].join('\n')}\n` };

  const out = [];
  for (const doc of files.values()) {
    const parts = doc.parts.filter((part, i) => !doc.parts.some((other, j) => j !== i
      && other.start <= part.start && part.end <= other.end && (other.end - other.start > part.end - part.start || j < i)));
    for (const part of parts.sort((a, b) => a.start - b.start)) {
      out.push(`=== ${part.label}`, ...doc.lines.slice(part.start, part.end));
    }
  }
  return { code: 0, stdout: `${out.join('\n')}\n`, stderr: '' };
}
