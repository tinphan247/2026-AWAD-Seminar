import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  checkSubmission,
  parseSelfAssessmentTotal,
  extractTalkVideoUrl,
  hasRealAiLogChangedEntry,
  EXPECTED_REPO_URL,
} from './check-submission.mjs';
import { analyzeBatchDir } from '../analyzer/analyze.mjs';

function writeMinimalPair(batchDir, pairNum, order = ['ws', 'wt']) {
  const pairDirName = `pair-${String(pairNum).padStart(2, '0')}`;
  for (const [idx, proto] of order.entries()) {
    const runDir = join(batchDir, pairDirName, proto);
    mkdirSync(runDir, { recursive: true });
    writeFileSync(
      join(runDir, 'run.json'),
      JSON.stringify({
        batch_id: '2026-12-26-main',
        kind: 'main',
        pair: pairNum,
        protocol: proto,
        order_in_pair: idx + 1,
        open_ms: 100,
        ready_ms: proto === 'ws' ? 200 : 230,
        setup_ok: true,
        t0_ms: 300,
        last_send_ms: 310,
        cutoff_client_ms: 5310,
        status: 'ok',
      }),
    );
    const clockSample = (c0) => ({ c0, s1: c0 + 1000.3, s2: c0 + 1000.4, c3: c0 + 0.7 });
    writeFileSync(
      join(runDir, 'clock.json'),
      JSON.stringify({ before: [clockSample(50)], after: [clockSample(6000)] }),
    );
    writeFileSync(
      join(runDir, 'network.txt'),
      '=== BEFORE ===\nqdisc netem 20: parent 1:2\n Sent 0 bytes 0 pkt (dropped 0, overlimits 0)\n=== AFTER ===\nqdisc netem 20: parent 1:2\n Sent 1000 bytes 10 pkt (dropped 0, overlimits 0)\n',
    );
    const cLines = [];
    const sLines = [];
    for (let id = 0; id < 2; id += 1) {
      const sendMs = 300 + id * 10;
      const lat = proto === 'ws' ? 140 : 120;
      cLines.push(JSON.stringify({ id, due_ms: sendMs, send_ms: sendMs, status: 'sent', error: null }));
      sLines.push(
        JSON.stringify({
          id,
          recv_ms: sendMs + 1000 + lat,
          bytes: 100,
          valid: true,
          error: null,
          stream_id: proto === 'wt' ? id * 4 + 2 : null,
        }),
      );
    }
    writeFileSync(join(runDir, 'client.jsonl'), cLines.join('\n') + '\n');
    writeFileSync(join(runDir, 'server.jsonl'), sLines.join('\n') + '\n');
  }
  return { pair: pairNum, dir: pairDirName, order };
}

function createValidSubmissionDir() {
  const dir = mkdtempSync(join(tmpdir(), 'd3-submit-test-'));
  mkdirSync(join(dir, '.git'), { recursive: true });
  const batchDir = join(dir, 'results', '2026-12-26-main');
  mkdirSync(batchDir, { recursive: true });

  const pairs = [];
  for (let p = 1; p <= 6; p += 1) {
    pairs.push(writeMinimalPair(batchDir, p, p % 2 === 1 ? ['ws', 'wt'] : ['wt', 'ws']));
  }
  writeFileSync(
    join(batchDir, 'manifest.json'),
    JSON.stringify({
      batch_id: '2026-12-26-main',
      kind: 'main',
      params: { message_count: 2, payload_bytes: 100, deadline_ms: 150, settle_ms: 5000 },
      pairs,
    }),
  );
  analyzeBatchDir(batchDir, { writeOutputs: true });

  writeFileSync(join(dir, 'README.md'), '# README\n');
  writeFileSync(join(dir, 'slides.pdf'), '%PDF-1.4\n');
  writeFileSync(
    join(dir, 'REPORT.md'),
    `${EXPECTED_REPO_URL}\n\n# Report\nReported batch: results/2026-12-26-main/\n`,
  );
  writeFileSync(join(dir, 'TALK.md'), '# Talk\n- **Video link:** https://youtu.be/example123\n');
  writeFileSync(
    join(dir, 'AI-LOG.md'),
    [
      '# AI-LOG',
      'Quy ước: ghi Kept / Changed / Rejected.',
      '',
      '| Prompt | Kết quả | Trạng thái | Kiểm tra |',
      '|---|---|---|---|',
      '| "test" | metrics.mjs | **Changed** | Fixed IEEE-754 boundary with FLOAT_EPS; 12/12 pass |',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'SELF_ASSESSMENT_REPORT.md'),
    [
      '# Self Assessment',
      '| 1 | Question | 15 | 14 | REPORT.md |',
      '| 2 | Re-runs | 30 | 28 | results/2026-12-26-main/ |',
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

  return dir;
}

test('valid submission directory with real raw logs and matching ZIP name passes with 0 FAIL', () => {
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
    writeFileSync(join(dir, 'REPORT.md'), `${EXPECTED_REPO_URL}\n\nresults/2026-12-26-main/\n[TODO] fill table\n`);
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
    assert.ok(report.results.some((r) => r.level === 'FAIL' && r.group === '3. Dữ liệu đo chính'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P1]: main batch with fake summary.json and header-only runs.csv without raw logs fails', () => {
  const dir = createValidSubmissionDir();
  try {
    const fakeBatch = join(dir, 'results', 'fake-no-logs');
    mkdirSync(fakeBatch, { recursive: true });
    writeFileSync(
      join(fakeBatch, 'manifest.json'),
      JSON.stringify({
        batch_id: 'fake-no-logs',
        kind: 'main',
        pairs: [{ pair: 1, dir: 'pair-01', order: ['ws', 'wt'] }],
      }),
    );
    writeFileSync(join(fakeBatch, 'runs.csv'), 'batch_id,pair\n');
    writeFileSync(
      join(fakeBatch, 'summary.json'),
      JSON.stringify({ valid_paired_p95_count: 6, measurement_error_runs: 0 }),
    );
    rmSync(join(dir, 'results', '2026-12-26-main'), { recursive: true, force: true });
    writeFileSync(join(dir, 'REPORT.md'), `${EXPECTED_REPO_URL}\n\nresults/fake-no-logs/\n`);

    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    const fail = report.results.find((r) => r.level === 'FAIL' && r.group === '3. Dữ liệu đo chính');
    assert.ok(fail && fail.title.includes('Thiếu'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P2]: retained failed old main batch emits WARN when reported main batch is valid', () => {
  const dir = createValidSubmissionDir();
  try {
    const oldBatch = join(dir, 'results', 'old-failed-run');
    mkdirSync(oldBatch, { recursive: true });
    writeFileSync(join(oldBatch, 'manifest.json'), JSON.stringify({ batch_id: 'old-failed-run', kind: 'main' }));
    writeFileSync(join(oldBatch, 'runs.csv'), 'batch_id,pair\n');
    writeFileSync(
      join(oldBatch, 'summary.json'),
      JSON.stringify({ valid_paired_p95_count: 0, measurement_error_runs: 1 }),
    );

    const report = checkSubmission(dir);
    assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === 'FAIL')));
    assert.ok(report.results.some((r) => r.level === 'WARN' && r.title.includes('old-failed-run')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P2]: TALK.md containing only repo URL fails video link check', () => {
  assert.equal(extractTalkVideoUrl(`Repo: ${EXPECTED_REPO_URL}\n`), null);
  const dir = createValidSubmissionDir();
  try {
    writeFileSync(join(dir, 'TALK.md'), `# Talk\nRepo: ${EXPECTED_REPO_URL}\n`);
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    assert.ok(report.results.some((r) => r.level === 'FAIL' && r.title.includes('TALK.md')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P2]: AI-LOG.md with only guidance text mentioning Changed / Rejected fails', () => {
  const guidanceOnly = '# AI-LOG\nQuy ước ghi: ghi rõ Kept / Changed / Rejected.\n';
  assert.equal(hasRealAiLogChangedEntry(guidanceOnly), false);

  const dir = createValidSubmissionDir();
  try {
    writeFileSync(join(dir, 'AI-LOG.md'), guidanceOnly);
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    assert.ok(report.results.some((r) => r.level === 'FAIL' && r.title.includes('AI-LOG.md')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P1]: garbage runs.csv or summary.json missing metrics fields fails even with full raw logs', () => {
  const dir = createValidSubmissionDir();
  try {
    const batchDir = join(dir, 'results', '2026-12-26-main');
    // Case A: runs.csv replaced with garbage rows matching line count
    const origCsv = 'batch_id,pair\n' + Array.from({ length: 12 }, () => 'not a measurement').join('\n') + '\n';
    writeFileSync(join(batchDir, 'runs.csv'), origCsv);
    const reportCsvFail = checkSubmission(dir);
    assert.equal(reportCsvFail.ok, false);
    assert.ok(reportCsvFail.results.some((r) => r.level === 'FAIL' && r.title.includes('runs.csv')));

    // Case B: restore runs.csv, strip metrics from summary.json keeping only count fields
    analyzeBatchDir(batchDir, { writeOutputs: true });
    writeFileSync(
      join(batchDir, 'summary.json'),
      JSON.stringify({ valid_paired_p95_count: 6, measurement_error_runs: 0 }),
    );
    const reportSummaryFail = checkSubmission(dir);
    assert.equal(reportSummaryFail.ok, false);
    assert.ok(reportSummaryFail.results.some((r) => r.level === 'FAIL' && r.title.includes('summary.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P2]: TALK.md with non-video setup docs URL fails video link check', () => {
  assert.equal(extractTalkVideoUrl('# Talk\nSetup docs: https://nodejs.org/en/about\n'), null);
  const dir = createValidSubmissionDir();
  try {
    writeFileSync(join(dir, 'TALK.md'), '# Talk\nSetup docs: https://nodejs.org/en/about\n');
    const report = checkSubmission(dir);
    assert.equal(report.ok, false);
    assert.ok(report.results.some((r) => r.level === 'FAIL' && r.title.includes('TALK.md')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression [P2]: corrupt manifest.json in unused old batch emits WARN when reported batch is valid', () => {
  const dir = createValidSubmissionDir();
  try {
    const oldCorrupt = join(dir, 'results', 'old-failed');
    mkdirSync(oldCorrupt, { recursive: true });
    writeFileSync(join(oldCorrupt, 'manifest.json'), '{');
    const report = checkSubmission(dir);
    assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === 'FAIL')));
    assert.ok(report.results.some((r) => r.level === 'WARN' && r.title.includes('old-failed')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression: REPORT.md citing both reported main batch and stopped old batch treats stopped batch as WARN', () => {
  const dir = createValidSubmissionDir();
  try {
    const stoppedBatch = join(dir, 'results', '2026-12-28-stopped');
    mkdirSync(stoppedBatch, { recursive: true });
    writeFileSync(join(stoppedBatch, 'manifest.json'), JSON.stringify({ batch_id: '2026-12-28-stopped', kind: 'main' }));
    writeFileSync(join(stoppedBatch, 'runs.csv'), 'batch_id,pair\n');
    writeFileSync(
      join(stoppedBatch, 'summary.json'),
      JSON.stringify({ valid_paired_p95_count: 4, measurement_error_runs: 1 }),
    );
    writeFileSync(
      join(dir, 'REPORT.md'),
      [
        EXPECTED_REPO_URL,
        '',
        '- **Phiên đo chính (6 cặp):** `results/2026-12-26-main/`',
        '- **Loạt bị dừng trước đó:** `results/2026-12-28-stopped/` giữ nguyên log để truy vết.',
      ].join('\n'),
    );

    const report = checkSubmission(dir);
    assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => r.level === 'FAIL')));
    assert.ok(report.results.some((r) => r.level === 'WARN' && r.title.includes('2026-12-28-stopped')));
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
