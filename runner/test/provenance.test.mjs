import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describeCode } from '../provenance.mjs';

function makeRepo(t) {
  const root = mkdtempSync(join(tmpdir(), 'd3-provenance-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid',
    '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  git('init', '-q');
  mkdirSync(join(root, 'runner'));
  writeFileSync(join(root, 'runner', 'a.mjs'), 'one\ntwo\n');
  git('add', '.');
  git('commit', '-qm', 'first');
  return { root, commit: git('rev-parse', 'HEAD') };
}

test('clean code reports its commit, ignoring new results', (t) => {
  const { root, commit } = makeRepo(t);
  mkdirSync(join(root, 'results'));
  writeFileSync(join(root, 'results', 'run.json'), '{}');
  assert.deepEqual(describeCode(root), { git_commit: commit, git_dirty: false });
});

test('edited or new code is dirty', (t) => {
  const { root, commit } = makeRepo(t);
  writeFileSync(join(root, 'runner', 'b.mjs'), 'new\n');
  assert.deepEqual(describeCode(root), { git_commit: commit, git_dirty: true });
});

test('Windows line endings alone are not a change', (t) => {
  const { root } = makeRepo(t);
  writeFileSync(join(root, 'runner', 'a.mjs'), 'one\r\ntwo\r\n');
  assert.equal(describeCode(root).git_dirty, false);
});

test('a folder without Git history is unknown', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'd3-provenance-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(describeCode(root), { git_commit: 'unknown', git_dirty: null });
});
