// remark plugin for the link check in docs/development.md and CI.
// remark-validate-links needs the Git remote `origin` to check full URLs to this repo.
// When `origin` is absent, this plugin uses `repository: false`, so it still checks
// relative file links and heading anchors, and skips the remote lookup.

import {execFileSync} from 'node:child_process'
import remarkValidateLinks from 'remark-validate-links'

function hasOriginRemote() {
  try {
    execFileSync('git', ['remote', 'get-url', 'origin'], {stdio: 'ignore'})
    return true
  } catch {
    return false
  }
}

export default function checkLinks(options, fileSet) {
  const settings = options || {}

  if (settings.repository === undefined && !hasOriginRemote()) {
    return remarkValidateLinks({...settings, repository: false}, fileSet)
  }

  return remarkValidateLinks(options, fileSet)
}
