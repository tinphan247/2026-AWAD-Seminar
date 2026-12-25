#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
    const hasVideoUrl = /https?:\/\/[^\s)\]]+/i.test(talkText);
    if (hasVideoUrl) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'TALK.md có đường dẫn video');
    } else {
      addResult(results, '2. Quy tắc Rubric', 'FAIL', 'TALK.md chưa có link video (https://...)');
    }
  }

  const aiLogText = readTextSafe(join(root, 'AI-LOG.md'));
  if (aiLogText !== null) {
    // Strip HTML comments before checking for real Changed / Rejected entries
    const activeAiLog = aiLogText.replace(/<!--[\s\S]*?-->/g, '');
    if (/\b(Changed|Rejected)\b/.test(activeAiLog)) {
      addResult(results, '2. Quy tắc Rubric', 'PASS', 'AI-LOG.md có mục Changed/Rejected thực tế');
    } else {
      addResult(results, '2. Quy tắc Rubric', 'FAIL', 'AI-LOG.md chưa có mục Changed hoặc Rejected thực tế');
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
    for (const d of subdirs) {
      const mPath = join(resultsDir, d.name, 'manifest.json');
      if (!existsSync(mPath)) continue;
      try {
        const manifest = JSON.parse(readFileSync(mPath, 'utf8'));
        if (manifest.kind === 'main') {
          mainBatches.push(d.name);
        }
      } catch {
        addResult(results, '3. Dữ liệu đo chính', 'FAIL', `manifest.json bị lỗi JSON tại results/${d.name}`);
      }
    }

    if (mainBatches.length === 0) {
      addResult(
        results,
        '3. Dữ liệu đo chính',
        'FAIL',
        'Chưa có phiên đo chính (kind: "main") trong results/',
        'Chỉ tìm thấy pilot/khác hoặc thư mục trống; cần chạy loạt đo chính 6 cặp.',
      );
    } else {
      let validMainFound = false;
      for (const batchName of mainBatches) {
        const bDir = join(resultsDir, batchName);
        const hasRuns = existsSync(join(bDir, 'runs.csv'));
        const summaryPath = join(bDir, 'summary.json');
        const hasSummary = existsSync(summaryPath);
        if (!hasRuns || !hasSummary) {
          addResult(
            results,
            '3. Dữ liệu đo chính',
            'FAIL',
            `Phiên results/${batchName} thiếu runs.csv hoặc summary.json`,
            'Chạy node analyzer/cli.mjs results/' + batchName,
          );
          continue;
        }
        try {
          const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
          const pairs = summary.valid_paired_p95_count ?? 0;
          if (pairs >= 5 && (summary.measurement_error_runs ?? 0) === 0) {
            validMainFound = true;
            addResult(
              results,
              '3. Dữ liệu đo chính',
              'PASS',
              `Phiên chính results/${batchName} hợp lệ (${pairs} cặp đủ p95, có runs.csv & summary.json)`,
            );
          } else {
            addResult(
              results,
              '3. Dữ liệu đo chính',
              'FAIL',
              `Phiên results/${batchName} chưa đạt (${pairs} cặp hợp lệ, ${summary.measurement_error_runs ?? 0} lỗi đo)`,
              'Rubric yêu cầu tối thiểu 5 cặp hợp lệ và không có lỗi đo.',
            );
          }
        } catch {
          addResult(results, '3. Dữ liệu đo chính', 'FAIL', `summary.json bị lỗi JSON tại results/${batchName}`);
        }
      }
      if (!validMainFound && mainBatches.length > 0) {
        // Specific failure(s) already recorded above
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
