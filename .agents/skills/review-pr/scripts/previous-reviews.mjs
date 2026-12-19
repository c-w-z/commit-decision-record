#!/usr/bin/env node
// Collects the earlier reviews of a pull request, for the review-pr skill. See --help.
// The script only collects. The AI assistant judges the findings.
import { collect, realGh, realGit } from './previous-reviews-lib.mjs';

const cwd = process.cwd();
const result = collect({ args: process.argv.slice(2), git: realGit(cwd), gh: realGh(cwd) });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
// process.exitCode, not process.exit(): on a pipe, process.exit() can end the process before stdout is written.
process.exitCode = result.code;
