import { execFileSync } from 'node:child_process';

// Everything that ends up in the image or configures it.
const MEASURED_PATHS = ['server', 'infra', 'analyzer', 'runner', 'checks', 'Dockerfile', '.dockerignore', 'compose.yaml'];

/**
 * Names the commit behind a measurement. git_dirty is true when the measured
 * code differs from that commit, so the commit alone cannot reproduce it.
 */
export function describeCode(repoDir) {
  // autocrlf lets Linux Git accept a Windows checkout with CRLF line endings.
  const git = (...args) => execFileSync(
    'git',
    ['-c', 'safe.directory=*', '-c', 'core.autocrlf=true', '-C', repoDir, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } },
  ).trim();
  try {
    return {
      git_commit: git('rev-parse', 'HEAD'),
      // Not `git status`: it reports a file as changed when only its size differs.
      git_dirty: git('diff', 'HEAD', '--name-only', '--', ...MEASURED_PATHS) !== ''
        || git('ls-files', '--others', '--exclude-standard', '--', ...MEASURED_PATHS) !== '',
    };
  } catch {
    return { git_commit: 'unknown', git_dirty: null };
  }
}
