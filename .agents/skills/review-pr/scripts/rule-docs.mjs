#!/usr/bin/env node
// Prints the rule doc sections that the review-pr skill links. See --help.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from './rule-docs-lib.mjs';

const skillFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md');
const result = collect({ args: process.argv.slice(2), skillFile, cwd: process.cwd() });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
// process.exitCode, not process.exit(): on a pipe, process.exit() can end the process before stdout is written.
process.exitCode = result.code;
