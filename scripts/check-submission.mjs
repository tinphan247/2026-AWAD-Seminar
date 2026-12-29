#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyzeBatchDir } from '../analyzer/analyze.mjs';

export const EXPECTED_REPO_URL = 'https://github.com/tinphan247/2026-AWAD-Seminar';
export const EXPECTED_ZIP_PATTERN = /^23120372-23120398-23120399_(\d{1,3})\.zip$/;

const REQUIRED_PATHS = [
  { path: '.git', type: 'dir' },
  { path: 'README.md', type: 'file' },
  { path: 'REPORT.md', type: 'file' },
  { path: 'slides.pdf', type: 'file' },
  { path: 'TALK.md', type: 'file' },
  { path: 'AI-LOG.md', type: 'file' },
  { path: 'SELF_ASSESSMENT_REPORT.md', type: 'file' },
  { path: 'results', type: 'dir' },
];

const PLACEHOLDER_FILES = ['REPORT.md', 'TALK.md', 'SELF_ASSESSMENT_REPORT.md', 'AI-LOG.md'];
const FORBIDDEN_KEY_EXTS = /\.(pem|key|der|p12)$/i;
const FORBIDDEN_VIDEO_EXTS = /\.(mp4|mov|mkv|webm)$/i;

function readTextSafe(filePath) {
  if (!existsSync(filePath)) return null;
  return readFileSync(filePath, 'utf8');
}

/**
 * Extracts a valid video URL from TALK.md, ignoring the repository URL itself.
 */
export function extractTalkVideoUrl(talkText) {
  if (!talkText) return null;
  const active = talkText.replace(/<!--[\s\S]*?-->/g, '');
  const lines = active.split(/\r?\n/);

  const isValidVideoUrl = (raw) => {
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      const normalized = raw.replace(/\/+$/, '');
      if (normalized === EXPECTED_REPO_URL || normalized.startsWith(`${EXPECTED_REPO_URL}/`)) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  // Only accept URLs on lines explicitly declaring the video/recording link
  for (const line of lines) {
    if (!/(video\s*link|link\s*video|recording|bản\s*ghi)/i.test(line)) continue;
    const urls = line.match(/https?:\/\/[^\s)>\]]+/gi) ?? [];
    for (const raw of urls) {
      if (isValidVideoUrl(raw)) return raw;
    }
  }
  return null;
}

/**
 * Checks that AI-LOG.md contains at least one real Changed/Rejected entry with verification detail,
 * ignoring guidance/header lines.
 */
export function hasRealAiLogChangedEntry(aiLogText) {
  if (!aiLogText) return false;
  const active = aiLogText.replace(/<!--[\s\S]*?-->/g, '');
  const lines = active.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(Quy ước|Lưu ý|Rubric)/i.test(line) || /\*\*Quy ước/i.test(line)) continue;

    // Markdown table row: | Prompt | Output | Status | Verification |
    if (line.startsWith('|')) {
      if (/^\|\s*[-:]+/.test(line)) continue;
      const cells = line
        .split('|')
        .map((c) => c.replace(/\*/g, '').trim())
        .filter((c) => c.length > 0);
      if (cells.length >= 3) {
        const statusIdx = cells.findIndex((c) => /^(Changed|Rejected)$/i.test(c));
        if (statusIdx !== -1) {
          const detailCell = cells[statusIdx + 1] ?? '';
          if (detailCell && !/^[-—]+$/.test(detailCell)) {
            return true;
          }
        }
      }
      continue;
    }

    // Bullet item: - Changed: <detail> or - **Changed (...):** <detail>
    const bulletMatch = line.match(/^[-*]\s+\*{0,2}(Changed|Rejected)\b[^:]*:\*{0,2}\s*(.+)$/i);
    if (bulletMatch && bulletMatch[2].trim().length >= 5) {
      return true;
    }
  }
  return false;
}

export function extractReportedMainBatches(reportText) {
  if (!reportText) return [];
  const lines = reportText.split(/\r?\n/);
  const declared = [];
  const fallback = [];

  for (const line of lines) {
    const matches = [...line.matchAll(/results\/([A-Za-z0-9._-]+)/g)]
      .map((m) => m[1])
      .filter((name) => name !== 'batch-id' && !name.startsWith('server-pilot-'));
    if (matches.length === 0) continue;

    if (/(phiên\s*đo\s*chính|phiên\s*báo\s*cáo|reported\s*batch|summary\.json)/i.test(line)) {
      declared.push(...matches);
    } else if (!/(bị\s*dừng|phiên\s*cũ|truy\s*vết|pilot|lỗi)/i.test(line)) {
      fallback.push(...matches);
    }
  }

  return [...new Set(declared.length > 0 ? declared : fallback)];
}

function verifyBatchRawLogs(batchDir, manifest) {
  const missing = [];
  const pairSpecs = Array.isArray(manifest?.pairs) && manifest.pairs.length > 0
    ? manifest.pairs
    : readdirSync(batchDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^pair-\d+$/i.test(d.name))
        .map((d) => ({ dir: d.name }));

  if (pairSpecs.length === 0) {
    return { ok: false, reason: 'Không tìm thấy thư mục pair-XX nào trong phiên đo' };
  }

  for (const spec of pairSpecs) {
    for (const proto of ['ws', 'wt']) {
      const runDir = join(batchDir, spec.dir, proto);
      for (const reqFile of ['run.json', 'clock.json', 'client.jsonl', 'server.jsonl']) {
        if (!existsSync(join(runDir, reqFile))) {
          missing.push(`${spec.dir}/${proto}/${reqFile}`);
        }
      }
      const hasNet =
        existsSync(join(runDir, 'network.txt')) ||
        (existsSync(join(runDir, 'network-before.txt')) && existsSync(join(runDir, 'network-after.txt')));
      if (!hasNet) {
        missing.push(`${spec.dir}/${proto}/network.txt`);
      }
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      reason: `Thiếu ${missing.length} file log gốc (ví dụ: ${missing.slice(0, 3).join(', ')})`,
    };
  }

  const runsCsvPath = join(batchDir, 'runs.csv');
  const summaryPath = join(batchDir, 'summary.json');
  if (!existsSync(runsCsvPath) || !existsSync(summaryPath)) {
    return { ok: false, reason: 'Thiếu runs.csv hoặc summary.json' };
  }

  let diskSummary;
  try {
    diskSummary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  } catch {
    return { ok: false, reason: 'summary.json bị lỗi JSON' };
  }

  let recomputed;
  try {
    recomputed = analyzeBatchDir(batchDir, { writeOutputs: false });
  } catch (err) {
    return { ok: false, reason: `Không thể chạy lại analyzer từ log gốc: ${err.message}` };
  }

  const diskCsvNorm = readFileSync(runsCsvPath, 'utf8').replace(/\r\n/g, '\n').trim();
  const recCsvNorm = recomputed.runsCsv.replace(/\r\n/g, '\n').trim();
  if (diskCsvNorm !== recCsvNorm) {
    return {
      ok: false,
      reason: 'runs.csv trên đĩa không khớp kết quả tính lại từ log gốc',
    };
  }

  const recSum = recomputed.summary;
  if (
    recSum.valid_paired_p95_count !== (diskSummary.valid_paired_p95_count ?? -1) ||
    recSum.measurement_error_runs !== (diskSummary.measurement_error_runs ?? -1)
  ) {
    return {
      ok: false,
      reason: `summary.json không khớp kết quả tính lại từ log gốc (${diskSummary.valid_paired_p95_count} vs ${recSum.valid_paired_p95_count} cặp hợp lệ)`,
    };
  }

  const requiredMetrics = ['p95_ms', 'late_pct', 'missing_pct', 'missed_deadline_pct', 'setup_ms'];
  const groups = ['ws', 'wt', 'delta_wt_minus_ws'];
  const statsMatch = (diskStat, recStat) => {
    if (!diskStat || typeof diskStat !== 'object') return false;
    if (diskStat.count !== recStat.count) return false;
    for (const field of ['median', 'min', 'max']) {
      const rv = recStat[field];
      const dv = diskStat[field];
      if (rv === null) {
        if (dv !== null) return false;
      } else {
        if (typeof dv !== 'number' || !Number.isFinite(dv) || Math.abs(dv - rv) > 1e-4) {
          return false;
        }
      }
    }
    return true;
  };

  for (const mKey of requiredMetrics) {
    const diskMetric = diskSummary?.metrics?.[mKey];
    const recMetric = recSum?.metrics?.[mKey];
    if (!diskMetric || typeof diskMetric !== 'object') {
      return { ok: false, reason: `summary.json thiếu chỉ số metrics.${mKey}` };
    }
    for (const g of groups) {
      if (!statsMatch(diskMetric[g], recMetric[g])) {
        return {
          ok: false,
          reason: `summary.json thiếu hoặc lệch giá trị tại metrics.${mKey}.${g}`,
        };
      }
    }
  }

  if (recSum.valid_paired_p95_count < 5 || recSum.measurement_error_runs > 0) {
    return {
      ok: false,
      reason: `Phiên chưa đạt ngưỡng (${recSum.valid_paired_p95_count} cặp hợp lệ, ${recSum.measurement_error_runs} lỗi đo)`,
    };
  }

  return { ok: true, validPairs: recSum.valid_paired_p95_count };
}

function addResult(list, group, level, title, detail = null) {
  list.push({ group, level, title, detail });
}

/**
 * Extracts the claimed total score (0..100) from SELF_ASSESSMENT_REPORT.md.
 * Expects a markdown table row containing "Tổng" or "Total" with max 100 and claimed integer.
 */
export function parseSelfAssessmentTotal(text) {
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    if (!/(Tổng|Total)/i.test(line)) continue;
    const cells = line
      .split('|')
      .map((c) => c.replace(/\*\*/g, '').trim())
      .filter((c) => c.length > 0);
    // Find cell equal to "100" and read the next numeric cell as claimed total
    const idx100 = cells.findIndex((c) => c === '100');
    if (idx100 !== -1 && idx100 + 1 < cells.length) {
      const raw = cells[idx100 + 1];
      if (/^\d{1,3}$/.test(raw)) {
        const num = Number(raw);
        if (num >= 0 && num <= 100) return num;
      }
    }
  }
  return null;
}

function walkHygiene(rootDir) {
  const keys = [];
  const videos = [];
  const nodeModules = [];

  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      const rel = relative(rootDir, full).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') {
          nodeModules.push(rel);
          continue;
        }
        walk(full);
      } else if (entry.isFile()) {
        if (FORBIDDEN_KEY_EXTS.test(entry.name)) keys.push(rel);
        if (FORBIDDEN_VIDEO_EXTS.test(entry.name)) videos.push(rel);
      }
    }
  }

  walk(rootDir);
  return { keys, videos, nodeModules };
}

/**
 * Runs all rubric submission checks against targetDir (and optional zipPath).
 */
export function checkSubmission(targetDir, { zipPath = null } = {}) {
  const root = resolve(targetDir);
  const results = [];

  // 1. Required files and directories
  for (const req of REQUIRED_PATHS) {
    const full = join(root, req.path);
    if (!existsSync(full)) {
      addResult(results, '1. File bắt buộc', 'FAIL', `Thiếu ${req.path}`, `Cần bổ sung ${req.path} vào thư mục gốc repo.`);
      continue;
    }
    const stat = statSync(full);
    const ok = req.type === 'dir' ? stat.isDirectory() : stat.isFile();
    if (!ok) {
      addResult(results, '1. File bắt buộc', 'FAIL', `${req.path} sai loại (cần ${req.type})`);
    } else {
      addResult(results, '1. File bắt buộc', 'PASS', `Có ${req.path}`);
    }
  }

  // 2. Rubric content rules
  const reportText = readTextSafe(join(root, 'REPORT.md'));
  if (reportText !== null) {
    const firstLine = reportText.split(/\r?\n/)[0].trim();
    if (firstLine.includes(EXPECTED_REPO_URL)) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'REPORT.md đặt URL repo ngay dòng đầu tiên');
    } else {
      addResult(
        results,
        '2. Quy tắc Rubric',
        'FAIL',
        'REPORT.md thiếu URL repo ở dòng 1',
        `Dòng 1 hiện tại: "${firstLine}" (cần chứa ${EXPECTED_REPO_URL}).`,
      );
    }
  }

  const talkText = readTextSafe(join(root, 'TALK.md'));
  if (talkText !== null) {
    const videoUrl = extractTalkVideoUrl(talkText);
    if (videoUrl) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', `TALK.md có đường dẫn video (${videoUrl})`);
    } else {
      addResult(
        results,
        '2. Quy tắc Rubric',
        'FAIL',
        'TALK.md chưa có link video hợp lệ (cần URL khác link repo GitHub)',
      );
    }
  }

  const aiLogText = readTextSafe(join(root, 'AI-LOG.md'));
  if (aiLogText !== null) {
    if (hasRealAiLogChangedEntry(aiLogText)) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'AI-LOG.md có mục Changed/Rejected thực tế');
    } else {
      addResult(
        results,
        '2. Quy tắc Rubric',
        'FAIL',
        'AI-LOG.md chưa có bản ghi Changed hoặc Rejected thực tế kèm kiểm chứng',
      );
    }
  }

  const selfAssessText = readTextSafe(join(root, 'SELF_ASSESSMENT_REPORT.md'));
  let claimedTotal = null;
  if (selfAssessText !== null) {
    const criterionRows = [1, 2, 3, 4, 5, 6].filter((n) =>
      new RegExp(`^\\|\\s*${n}\\s*\\|`, 'm').test(selfAssessText),
    );
    if (criterionRows.length === 6) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'SELF_ASSESSMENT_REPORT.md có đủ 6 dòng tiêu chí');
    } else {
      addResult(
        results,
        '2. Quy tắc Rubric',
        'FAIL',
        `SELF_ASSESSMENT_REPORT.md mới có ${criterionRows.length}/6 dòng tiêu chí`,
      );
    }

    claimedTotal = parseSelfAssessmentTotal(selfAssessText);
    if (claimedTotal !== null) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', `SELF_ASSESSMENT_REPORT.md có tổng điểm hợp lệ (${claimedTotal}/100)`);
    } else {
      addResult(
        results,
        '2. Quy tắc Rubric',
        'FAIL',
        'SELF_ASSESSMENT_REPORT.md chưa điền tổng điểm số (0–100)',
        'Điền số điểm tự chấm ở dòng Tổng/Total (thay TBD).',
      );
    }

    if (/What we did not manage/i.test(selfAssessText)) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'SELF_ASSESSMENT_REPORT.md có mục "What we did not manage"');
    } else {
      addResult(results, '2. Quy tắc Rubric', 'FAIL', 'SELF_ASSESSMENT_REPORT.md thiếu mục "What we did not manage"');
    }
  }

  // 3. Main measurement data in results/
  const resultsDir = join(root, 'results');
  if (existsSync(resultsDir) && statSync(resultsDir).isDirectory()) {
    const subdirs = readdirSync(resultsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    const mainBatches = [];
    const corruptManifests = new Set();
    for (const d of subdirs) {
      const mPath = join(resultsDir, d.name, 'manifest.json');
      if (!existsSync(mPath)) continue;
      try {
        const manifest = JSON.parse(readFileSync(mPath, 'utf8'));
        if (manifest.kind === 'main') {
          mainBatches.push({ name: d.name, manifest });
        }
      } catch {
        corruptManifests.add(d.name);
      }
    }

    const reportedNames = extractReportedMainBatches(reportText);

    if (mainBatches.length === 0 && corruptManifests.size === 0) {
      addResult(
        results,
        '3. Dữ liệu đo chính',
        'FAIL',
        'Chưa có phiên đo chính (kind: "main") trong results/',
        'Chỉ tìm thấy pilot/khác hoặc thư mục trống; cần chạy loạt đo chính 6 cặp.',
      );
    } else if (mainBatches.length === 0) {
      for (const badName of corruptManifests) {
        addResult(results, '3. Dữ liệu đo chính', 'FAIL', `manifest.json bị lỗi JSON tại results/${badName}`);
      }
    } else if (reportedNames.length > 0) {
      // Strictly validate the batch(es) cited in REPORT.md; older failed/corrupt runs stay WARN
      const mainMap = new Map(mainBatches.map((b) => [b.name, b]));
      for (const targetName of reportedNames) {
        if (corruptManifests.has(targetName)) {
          addResult(results, '3. Dữ liệu đo chính', 'FAIL', `manifest.json bị lỗi JSON tại results/${targetName}`);
          continue;
        }
        const entry = mainMap.get(targetName);
        if (!entry) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'FAIL',
            `REPORT.md trỏ tới results/${targetName} nhưng không tồn tại phiên kind: "main" hợp lệ`,
          );
          continue;
        }
        const check = verifyBatchRawLogs(join(resultsDir, targetName), entry.manifest);
        if (check.ok) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'PASS',
            `Phiên chính results/${targetName} hợp lệ (${check.validPairs} cặp đủ log gốc, khớp analyzer)`,
          );
        } else {
          addResult(results, '3. Dữ liệu đo chính', 'FAIL', `Phiên results/${targetName} không đạt: ${check.reason}`);
        }
      }
      for (const b of mainBatches) {
        if (reportedNames.includes(b.name)) continue;
        const check = verifyBatchRawLogs(join(resultsDir, b.name), b.manifest);
        if (!check.ok) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'WARN',
            `Phiên cũ results/${b.name} lưu để truy vết (${check.reason})`,
          );
        }
      }
      for (const badName of corruptManifests) {
        if (!reportedNames.includes(badName)) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'WARN',
            `Phiên cũ results/${badName} có manifest.json lỗi JSON (không được báo cáo trong REPORT.md)`,
          );
        }
      }
    } else {
      // No specific batch cited in REPORT.md yet: require at least one fully valid main batch
      const validResults = [];
      const failedResults = [];
      for (const b of mainBatches) {
        const check = verifyBatchRawLogs(join(resultsDir, b.name), b.manifest);
        if (check.ok) {
          validResults.push({ name: b.name, validPairs: check.validPairs });
        } else {
          failedResults.push({ name: b.name, reason: check.reason });
        }
      }

      if (validResults.length > 0) {
        for (const v of validResults) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'PASS',
            `Phiên chính results/${v.name} hợp lệ (${v.validPairs} cặp đủ log gốc, khớp analyzer)`,
          );
        }
        for (const f of failedResults) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'WARN',
            `Phiên cũ results/${f.name} lưu để truy vết (${f.reason})`,
          );
        }
        for (const badName of corruptManifests) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'WARN',
            `Phiên cũ results/${badName} có manifest.json lỗi JSON`,
          );
        }
      } else {
        for (const f of failedResults) {
          addResult(results, '3. Dữ liệu đo chính', 'FAIL', `Phiên results/${f.name} không đạt: ${f.reason}`);
        }
        for (const badName of corruptManifests) {
          addResult(results, '3. Dữ liệu đo chính', 'FAIL', `manifest.json bị lỗi JSON tại results/${badName}`);
        }
      }
    }
  }

  // 4. Leftover placeholders ([TODO] / TBD)
  for (const file of PLACEHOLDER_FILES) {
    const text = readTextSafe(join(root, file));
    if (text === null) continue;
    const activeText = text.replace(/<!--[\s\S]*?-->/g, '');
    const matches = activeText.match(/(\[TODO[^\]]*\]|\bTBD\b)/gi);
    if (matches && matches.length > 0) {
      addResult(
        results,
        '4. Sót placeholder',
        'FAIL',
        `${file} còn ${matches.length} chỗ chưa điền ([TODO]/TBD)`,
        `Ví dụ: ${matches.slice(0, 3).join(', ')}`,
      );
    } else {
      addResult(results, '4. Sót placeholder', 'PASS', `${file} không còn [TODO]/TBD`);
    }
  }

  // 5. Security & hygiene
  const hygiene = walkHygiene(root);
  if (hygiene.keys.length === 0) {
    addResult(results, '5. Vệ sinh & bảo mật', 'PASS', 'Không có file khóa riêng/chứng chỉ (.pem/.key/.der/.p12)');
  } else {
    addResult(
      results,
      '5. Vệ sinh & bảo mật',
      'FAIL',
      `Phát hiện ${hygiene.keys.length} file khóa/chứng chỉ`,
      hygiene.keys.join(', '),
    );
  }

  if (hygiene.nodeModules.length === 0) {
    addResult(results, '5. Vệ sinh & bảo mật', 'PASS', 'Không có thư mục node_modules/');
  } else {
    addResult(
      results,
      '5. Vệ sinh & bảo mật',
      'FAIL',
      `Phát hiện thư mục node_modules/`,
      hygiene.nodeModules.join(', '),
    );
  }

  if (hygiene.videos.length === 0) {
    addResult(results, '5. Vệ sinh & bảo mật', 'PASS', 'Không có file video nặng (.mp4/.mov/.mkv/.webm)');
  } else {
    addResult(
      results,
      '5. Vệ sinh & bảo mật',
      'FAIL',
      `Phát hiện ${hygiene.videos.length} file video trong repo`,
      hygiene.videos.join(', '),
    );
  }

  if (existsSync(join(root, '.git'))) {
    try {
      const status = execFileSync('git', ['-C', root, 'status', '--porcelain'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (!status) {
        addResult(results, '5. Vệ sinh & bảo mật', 'PASS', 'git status sạch (không còn file chưa commit)');
      } else {
        const count = status.split(/\r?\n/).length;
        addResult(
          results,
          '5. Vệ sinh & bảo mật',
          'WARN',
          `git status còn ${count} thay đổi chưa commit`,
          'Nên commit sạch trước khi nén ZIP nộp bài.',
        );
      }
    } catch {
      addResult(results, '5. Vệ sinh & bảo mật', 'WARN', 'Không chạy được git status trong thư mục kiểm tra');
    }
  }

  // 6. Optional ZIP filename check
  if (zipPath) {
    const zipName = basename(zipPath);
    const match = zipName.match(EXPECTED_ZIP_PATTERN);
    if (!match) {
      addResult(
        results,
        '6. Tên file ZIP',
        'FAIL',
        `Tên ZIP "${zipName}" sai định dạng`,
        'Đúng mẫu: 23120372-23120398-23120399_<tổng-điểm>.zip',
      );
    } else {
      const zipTotal = Number(match[1]);
      if (zipTotal > 100) {
        addResult(results, '6. Tên file ZIP', 'FAIL', `Điểm trong tên ZIP (${zipTotal}) vượt quá 100`);
      } else if (claimedTotal !== null && zipTotal !== claimedTotal) {
        addResult(
          results,
          '6. Tên file ZIP',
          'FAIL',
          `Điểm trong tên ZIP (${zipTotal}) không khớp SELF_ASSESSMENT_REPORT.md (${claimedTotal})`,
        );
      } else {
        addResult(results, '6. Tên file ZIP', 'PASS', `Tên ZIP "${zipName}" đúng định dạng và khớp điểm (${zipTotal})`);
      }
    }
  }

  const summary = {
    target_dir: root,
    zip_path: zipPath ?? null,
    pass: results.filter((r) => r.level === 'PASS').length,
    warn: results.filter((r) => r.level === 'WARN').length,
    fail: results.filter((r) => r.level === 'FAIL').length,
    ok: results.every((r) => r.level !== 'FAIL'),
    results,
  };

  return summary;
}

export function formatCheckReport(report) {
  const lines = [];
  lines.push(`Submission Check · ${report.target_dir}`);
  if (report.zip_path) {
    lines.push(`ZIP: ${report.zip_path}`);
  }
  lines.push('='.repeat(72));

  let currentGroup = null;
  for (const item of report.results) {
    if (item.group !== currentGroup) {
      currentGroup = item.group;
      lines.push(`\n${currentGroup}`);
    }
    const badge = `[${item.level}]`.padEnd(6);
    lines.push(`  ${badge} ${item.title}`);
    if (item.detail) {
      lines.push(`         -> ${item.detail}`);
    }
  }

  lines.push('\n' + '-'.repeat(72));
  lines.push(
    `Tổng kết: ${report.pass} PASS | ${report.warn} WARN | ${report.fail} FAIL  =>  ${report.ok ? 'SẴN SÀNG NỘP' : 'CHƯA ĐẠT (cần xử lý các mục FAIL)'}`,
  );
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let targetDir = '.';
  let zipPath = null;
  let jsonOnly = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--zip') {
      zipPath = args[i + 1] ?? null;
      i += 1;
      if (!zipPath) {
        console.error('Error: --zip requires a file path or filename');
        process.exit(2);
      }
    } else if (arg === '--json') {
      jsonOnly = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/check-submission.mjs [target-dir] [--zip <zip-name-or-path>] [--json]');
      process.exit(0);
    } else if (!arg.startsWith('-')) {
      targetDir = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return { targetDir, zipPath, jsonOnly };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { targetDir, zipPath, jsonOnly } = parseArgs(process.argv);
  const report = checkSubmission(targetDir, { zipPath });
  if (jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatCheckReport(report));
  }
  process.exit(report.ok ? 0 : 1);
}
