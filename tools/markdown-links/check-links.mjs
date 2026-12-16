import { spawnSync } from 'node:child_process';
import validateLinks from 'remark-validate-links';

// Workaround for remark-validate-links 13.1.0: without an `origin` remote it throws
// "Cannot find remote `origin`", unless it gets `repository: false`. Then it checks
// relative file links and heading anchors, but not links to files of this repo on GitHub.
// When you upgrade the package, check if this wrapper is still needed.
export default function checkLinks(_options, fileSet) {
  const origin = spawnSync('git', ['config', '--get', 'remote.origin.url'], {
    encoding: 'utf8',
  });
  if (origin.error) throw origin.error;
  if (origin.status === 1 && !origin.stderr) {
    return validateLinks.call(this, { repository: false }, fileSet);
  }
  return validateLinks.call(this, undefined, fileSet);
}
