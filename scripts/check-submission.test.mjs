import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  checkSubmission,
  parseSelfAssessmentTotal,
  EXPECTED_REPO_URL,
} from './check-submission.mjs';

function createValidSubmissionDir() {
  const dir = mkdtempSync(join(tmpdir(), 'd3-submit-test-'));
  mkdirSync(join(dir, '.git'), { recursive: true });
  mkdirSync(join(dir, 'results', '2026-12-26-main'), { recursive: true });

  writeFileSync(join(dir, 'README.md'), '# README\n');
  writeFileSync(join(dir, 'slides.pdf'), '%PDF-1.4\n');
  writeFileSync(join(dir, 'REPORT.md'), `${EXPECTED_REPO_URL}\n\n# Report\nClean content.\n`);
  writeFileSync(join(dir, 'TALK.md'), '# Talk\nLink: https://youtu.be/example123\n');
  writeFileSync(join(dir, 'AI-LOG.md'), '# AI-LOG\n- Changed: fixed IEEE-754 threshold check.\n');
  writeFileSync(
    join(dir, 'SELF_ASSESSMENT_REPORT.md'),
    [
      '# Self Assessment',
      '| 1 | Question | 15 | 14 | REPORT.md |',
      '| 2 | Re-runs | 30 | 28 | results/ |',
      '| 3 | Findings | 20 | 18 | REPORT.md |',
      '| 4 | Talk | 15 | 14 | TALK.md |',
      '| 5 | Sources | 10 | 9 | REPORT.md |',
      '| 6 | AI-LOG | 10 | 9 | AI-LOG.md |',
      '| | **Tổng** | **100** | **92** | ZIP |',
      '',
      '## What we did not manage',
      '- Only single-client loopback.',
    ].join('\n'),
  );

  const batchDir = join(dir, 'results', '2026-12-26-main');
  writeFileSync(join(batchDir, 'manifest.json'), JSON.stringify({ batch_id: '2026-12-26-main', kind: 'main' }));
  writeFileSync(join(batchDir, 'runs.csv'), 'batch_id,pair\n');
  writeFileSync(
    join(batchDir, 'summary.json'),
    JSON.stringify({ valid_paired_p95_count: 6, measurement_error_runs: 0 }),
  );

  return dir;
}

test('valid submission directory and matching ZIP name pass with 0 FAIL', () => {
  const dir = createValidSubmissionDir();
  try {
    const report = checkSubmission(dir, { zipPath: '23120372-23120398-23120399_92.zip' });
    assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === 'FAIL')));
    assert.equal(report.fail, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing slides.pdf and leftover [TODO] fail', () => {
  const dir = createValidSubmissionDir();
  try {
    rmSync(join(dir, 'slides.pdf'));
    writeFileSync(join(dir, 'REPORT.md'), `${EXPECTED_REPO_URL}\n\n[TODO] fill table\n`);
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    const titles = report.results.filter((r) => r.level === 'FAIL').map((r) => r.title);
    assert.ok(titles.some((t) => t.includes('Thiếu slides.pdf')));
    assert.ok(titles.some((t) => t.includes('REPORT.md còn 1 chỗ chưa điền')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('leaked .pem key, node_modules, and .mp4 video fail security & hygiene checks', () => {
  const dir = createValidSubmissionDir();
  try {
    writeFileSync(join(dir, 'secret.pem'), 'PRIVATE KEY');
    mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(join(dir, 'recording.mp4'), 'video');
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    const fails = report.results.filter((r) => r.level === 'FAIL').map((r) => r.title);
    assert.ok(fails.some((t) => t.includes('khóa/chứng chỉ')));
    assert.ok(fails.some((t) => t.includes('node_modules')));
    assert.ok(fails.some((t) => t.includes('file video')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('main batch with fewer than 5 valid pairs fails', () => {
  const dir = createValidSubmissionDir();
  try {
    const batchDir = join(dir, 'results', '2026-12-26-main');
    writeFileSync(
      join(batchDir, 'summary.json'),
      JSON.stringify({ valid_paired_p95_count: 4, measurement_error_runs: 0 }),
    );
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    const fails = report.results.filter((r) => r.level === 'FAIL').map((r) => r.title);
    assert.ok(fails.some((t) => t.includes('4 cặp hợp lệ')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ZIP filename mismatch or invalid pattern fails', () => {
  const dir = createValidSubmissionDir();
  try {
    const wrongScore = checkSubmission(dir, { zipPath: '23120372-23120398-23120399_88.zip' });
    assert.equal(wrongScore.ok, false);
    assert.ok(
      wrongScore.results.some((r) => r.level === 'FAIL' && r.title.includes('không khớp SELF_ASSESSMENT_REPORT.md')),
    );

    const wrongName = checkSubmission(dir, { zipPath: 'seminar-d3.zip' });
    assert.equal(wrongName.ok, false);
    assert.ok(wrongName.results.some((r) => r.level === 'FAIL' && r.title.includes('sai định dạng')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseSelfAssessmentTotal extracts score or returns null for TBD', () => {
  assert.equal(parseSelfAssessmentTotal('| | **Tổng** | **100** | **87** | note |'), 87);
  assert.equal(parseSelfAssessmentTotal('| | **Tổng** | **100** | **TBD** | note |'), null);
});
