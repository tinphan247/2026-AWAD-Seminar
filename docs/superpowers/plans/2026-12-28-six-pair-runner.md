# Six-Pair Runner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command measures six WebSocket/WebTransport pairs, saves every raw log and prints the results table, completing member B's (`23120398`) work.

**Architecture:** A Node runner in the existing `measure` container starts a fresh `d3-server` and Chromium for each run. A function inside the page calibrates the clock, connects, and sends on schedule. Node writes the files defined in `docs/LOG_SCHEMA.md`, then calls the existing analyzer.

**Tech Stack:** Node 22 ESM, `node:test`, playwright-core 1.54.2, Go server and `tc netem` (both already built), Docker Compose.

**Spec:** [SPEC.md](../../../SPEC.md), [docs/LOG_SCHEMA.md](../../LOG_SCHEMA.md), [PLAN.md](../../../PLAN.md)

## Global Constraints

- Main command: `docker compose run --build --rm measure`
- 1,000 messages, 100 bytes each, `due = t0 + 10 * id`, `t0 = ready + 100 ms`
- Payload SHA-256: `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`
- Cutoff: 5,000 ms after the last send starts. Setup timeout: 15,000 ms.
- Clock: 20 samples before and 20 after, `r <= 4 ms`, drift `<= 2 ms`
- Network: `d3-netem loss` (100 ms, 2%) is active before connecting and until the cutoff
- Network check: 100 messages per protocol with `off`, then `delay`; the median must rise by 90–110 ms
- Six pairs. Odd pairs run WS first, even pairs WT first. Fewer than 5 usable pairs: add whole pairs, up to 10.
- A measurement error stops the batch, keeps its files and exits non-zero. A slow or surprising result is **not** an error.
- Never overwrite a batch, never commit TLS keys, and never choose a batch because its numbers look better.
- Do not change `server/`, `infra/` or `analyzer/`. If one needs a fix, tell its owner.

## Review Focus

1. A WT send is still unfinished at the cutoff: it stays `sent`; closing the session must not turn it into `send_error`. (Task 2)
2. The connection drops mid-run: still 1,000 client rows, and `status: "interrupted"`. (Tasks 1 and 2)
3. The connection never opens: a complete `setup_failed` run is saved and the batch continues. (Tasks 2 and 4)
4. One run fails its clock check: the batch stops and keeps the evidence. (Task 4)
5. The command is run twice, or stopped with Ctrl+C: old results are untouched and no server is left running. (Tasks 3 and 5)

## Files

| File | Responsibility |
|---|---|
| `runner/schedule.mjs` | Send timing and one record per ID (stub and tests already exist) |
| `runner/page.mjs` | Function that runs inside Chromium |
| `runner/records.mjs` | Turns page output into schema-shaped objects |
| `runner/run-one.mjs` | One run: server, browser, network snapshots, files, checks |
| `runner/batch.mjs` | Pair order, network check, top-up and stop rules |
| `runner/cli.mjs` | Manifest, real dependencies, signals, table, exit code |
| `runner/test/*.test.mjs` | Unit tests |

---

### Task 1: Send scheduler

**Files:** Modify `runner/schedule.mjs`. Test: `runner/test/schedule.test.mjs` (exists, 7 tests).

**Interfaces:**
- Produces: `runSchedule({ t0, count, intervalMs, now, sleep, isOpen, startSend }) -> Promise<{ records, pending }>`, as documented in the file. It must not use imports.

- [ ] **Step 1:** `git switch -c feat/tue-runner`
- [ ] **Step 2:** Run `node --test runner/test/schedule.test.mjs`. Expected: 7 fail with "not implemented".
- [ ] **Step 3:** Implement `runSchedule`. Re-check the clock after each sleep, never await `startSend`, and put only handled promises in `pending`.
- [ ] **Step 4:** Run it again. Expected: 7 pass.
- [ ] **Step 5:** Commit: `feat(runner): send messages on an absolute schedule`

### Task 2: Page client and records

**Files:** Create `runner/page.mjs`, `runner/records.mjs`, `runner/test/records.test.mjs`.

**Interfaces:**
- Consumes: `runSchedule`, installed in the page as `globalThis.runSchedule`.
- Produces: `measureInPage({ protocol, count, certHash }) -> Promise<Raw>`, self-contained. `Raw = { payloadSha256, before, after, openMs, readyMs, setupError, t0Ms, records, cutoffMs, disconnectReason, maxInFlight, maxBufferedAmount }`. `before` and `after` are arrays of `{ c0, s1, s2, c3 }`. Unavailable values are `null`.
- Produces: `toRunFiles(raw, { batchId, kind, pair, protocol, orderInPair, observedProtocol, count }) -> { run, clock, clientRecords }`

- [ ] **Step 1:** Write failing tests for `toRunFiles`:
  - normal: `run.status === 'ok'`, `run.last_send_ms` is the largest `send_ms`, `run.cutoff_client_ms === raw.cutoffMs`
  - setup failure: `run.status === 'setup_failed'`; `ready_ms`, `t0_ms`, `last_send_ms` and `cutoff_client_ms` are `null`; exactly `count` rows, each `due_ms: null`, `send_ms: null`, `status: 'not_sent'`, `error: 'setup_failed'`
  - disconnect: `run.status === 'interrupted'`, `disconnected_early === true`, and still `count` rows
  - clock: all 20 samples in each array are kept unchanged
- [ ] **Step 2:** Run `node --test runner/test/records.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `toRunFiles` with the field names in LOG_SCHEMA sections 3–5. Run again. Expected: PASS.
- [ ] **Step 4:** Implement `measureInPage` in this order:
  1. Open `wss://127.0.0.1:8443/clock-stream`; take 20 samples, reading `c3` before parsing JSON.
  2. Build the payloads and hash them.
  3. Record `openMs`, then connect to `wss://127.0.0.1:4443/ws` or `https://127.0.0.1:4443/wt`, with a 15 s timeout.
  4. Call `runSchedule`. WT opens a stream, writes and closes. Each row also stores `buffered_amount` (WS) or `in_flight` (WT).
  5. Wait until the cutoff, then **deep-copy the records and disconnect state**.
  6. Take the second 20 clock samples on the same control connection, then close everything.
- [ ] **Step 5:** Commit: `feat(runner): add Chromium client and schema records`

`measureInPage` needs a real browser and server, so Task 5 tests it.

### Task 3: One complete run

**Files:** Create `runner/run-one.mjs`, `runner/test/run-one.test.mjs`.

**Interfaces:**
- Consumes: `measureInPage`, `toRunFiles`, and `analyzeClock` and `parseNetworkTxt` from `analyzer/metrics.mjs`.
- Produces: `checkRun({ run, clock, serverRecords, networkText, mode, expectedSha256 }) -> string[]` (empty means valid)
- Produces: `runOne({ dir, mode, protocol, count, batchId, kind, pair, orderInPair, signal }) -> Promise<{ run, clock, clientRecords, serverRecords, errors }>`

- [ ] **Step 1:** Write failing tests for `checkRun`:
  - valid run: `[]`
  - wrong hash: `['payload_hash_mismatch']`
  - bad clock: includes `clock_drift_exceeds_2ms`
  - netem counter did not increase in `loss` mode: `['netem_not_traversed']`; the same input in `off` mode: `[]`
  - successful setup without an observed protocol: `['protocol_not_confirmed']`
  - two valid WT IDs sharing one `stream_id`: `['wt_stream_reused']`
  - `setup_failed` with a good clock: `[]`, because this is a result rather than a measurement error
- [ ] **Step 2:** Run `node --test runner/test/run-one.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `checkRun`. Run again. Expected: PASS.
- [ ] **Step 4:** Implement `runOne`:
  - Create `dir` exclusively, call `d3-netem <mode>`, start `d3-server <dir>` with output to `server.txt`, and wait up to 10 s for port 8443.
  - Launch a new Chromium with the SPKI flag used in `checks/server-smoke.cjs`, and open the control page.
  - Save `d3-netem status` under `=== BEFORE ===` and `=== AFTER ===` in `network.txt`.
  - Limit the page work to 60 s. In `finally`, close the browser, send SIGTERM, and wait for exit code 0 before reading `server.jsonl`.
  - Read the observed protocol from `server.txt`: `ws HTTP/1.1` becomes `websocket/http1.1`, `wt HTTP/3` becomes `webtransport/h3`.
  - Write all files even when checks fail. Then set `run.status = 'measurement_error'` and `run.error` to the joined codes.
- [ ] **Step 5:** Commit: `feat(runner): execute and validate one measured run`

### Task 4: Batch and command

**Files:** Create `runner/batch.mjs`, `runner/cli.mjs`, `runner/test/batch.test.mjs`.

**Interfaces:**
- Consumes: `runOne`, and `analyzeBatchDir` and `formatSummaryReport` from `analyzer/analyze.mjs`.
- Produces: `pairSpec(n) -> { pair, dir, order }`
- Produces: `runBatch({ runPair, countUsablePairs, target = 6, minimum = 5, maximum = 10 }) -> Promise<{ pairsRun, usable }>`. `runPair(spec)` throws on a measurement error.
- Produces: `checkDelay(offMedian, delayMedian) -> boolean`
- CLI: no argument runs `kind: "main"` with 6 pairs. `--pilot` runs `kind: "pilot"` with 1 pair.

- [ ] **Step 1:** Write failing tests:
  - `pairSpec(1)` equals `{ pair: 1, dir: 'pair-01', order: ['ws', 'wt'] }`; `pairSpec(2).order` equals `['wt', 'ws']`
  - 6 usable pairs: `runPair` is called 6 times. 5 usable of 6: also 6 times.
  - 4 usable after 6, and every later pair usable: stops at 7
  - no usable pairs: stops at 10
  - `runPair` throws on pair 3: `runBatch` rejects and pair 4 never starts
  - `checkDelay`: increases of 90 and 110 pass; 89.9 and 110.1 fail
- [ ] **Step 2:** Run `node --test runner/test/batch.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `batch.mjs`. Run again. Expected: PASS.
- [ ] **Step 4:** Implement `cli.mjs`:
  - Create `/results/<UTC timestamp>-<main|pilot>-NN/` exclusively, and write `manifest.json` (LOG_SCHEMA section 2) before measuring. Update its `pairs` if pairs are added.
  - Get the commit from the read-only `/repo.git` mount, or write `"unknown"`. Get Go library versions from `/opt/d3/server-versions.txt`, and CPU and memory limits from `/sys/fs/cgroup`.
  - Run the network check first and save it in `checks/{off,delay}/{ws,wt}/`.
  - Write `status.json` with `passed` or `failed` and the reason.
  - On SIGINT or SIGTERM, abort the current run, clean up through its `finally`, then run `d3-netem off`.
  - Call the analyzer and print its table. Main exits 0 only with at least 5 usable pairs and no measurement errors. Pilot exits 0 with 1 usable pair.
- [ ] **Step 5:** Commit: `feat(runner): orchestrate six alternating pairs`

### Task 5: Container and pilot

**Files:** Modify `Dockerfile`, `.dockerignore`, `compose.yaml`.

- [ ] **Step 1:** Start Docker Desktop. It was not running when this plan was written.
- [ ] **Step 2:** Update the image: copy `runner/` and `analyzer/`, allow both in `.dockerignore`, save `go version -m /d3-server` from the build stage as `/opt/d3/server-versions.txt`, and set `CMD ["node", "runner/cli.mjs"]`. Mount `./.git:/repo.git:ro` in Compose.
- [ ] **Step 3:** Run `docker compose run --build --rm measure node checks/server-smoke.cjs`. Expected: exit 0. This proves that this machine's kernel supports netem. If it does not, use Tín's machine, which has passed.
- [ ] **Step 4:** Run `docker compose run --build --rm measure node runner/cli.mjs --pilot`. Expected: exit 0; 1,000 client rows per protocol; matching hashes; 1,000 WT stream IDs if every message arrives; and one row in the pair table.
- [ ] **Step 5:** Run the pilot again and press Ctrl+C partway. Expected: non-zero exit, a new folder with `status: "failed"`, earlier folders unchanged, and no `measure` container in `docker ps`.
- [ ] **Step 6:** Run `node --test runner/test/*.test.mjs analyzer/test/analyzer.test.mjs` in Git Bash. Expected: all pass.
- [ ] **Step 7:** Commit the code and the successful pilot: `feat(runner): run the study with one Docker command`

### Task 6: README, PR and clean-clone check

**Files:** Modify `README.md`.

- [ ] **Step 1:** In Vietnamese, document prerequisites, the main command, `--pilot`, the output folder, exit codes, how to recompute with `node analyzer/cli.mjs <batch-dir>`, and what to do after a clock or delay failure (close background apps, run again, keep the failed folder).
- [ ] **Step 2:** Push the branch and open a PR to `main`. Ask Tín to check IDs and receive times.
- [ ] **Step 3:** Ask Tùng to clone into a new folder and follow only the README. Fix whatever blocks them.
- [ ] **Step 4:** Merge after review. This commit is the measurement version.

### Task 7: Main measurement

- [ ] **Step 1:** Use the machine that passed Task 5. Plug it in, close heavy apps, and confirm that `git status --short` is empty on the merged commit.
- [ ] **Step 2:** Run `docker compose run --build --rm measure`. Expected: exit 0, at least 5 usable pairs and no measurement errors.
- [ ] **Step 3:** If it fails, keep the folder, write down the reason, fix the cause, and rerun the **whole** batch.
- [ ] **Step 4:** Run `node analyzer/cli.mjs results/<batch-id> --strict --no-write`. Expected: exit 0 and the same numbers.
- [ ] **Step 5:** Commit the whole batch folder and send Tín and Tùng its ID. Tín recalculates one p95 and one pair difference; Tùng runs the batch again from a clean clone.

### Task 8: Tuệ's report, AI-LOG and talk

**Files:** Modify `REPORT.md`, `AI-LOG.md`, `README.md`.

- [ ] **Step 1:** Add the measurement procedure, clock correction, reproduction steps and failure handling to `REPORT.md`. Keep the whole report within 3 printed pages. Name the reported batch in `README.md`.
- [ ] **Step 2:** Replace B's placeholder in `AI-LOG.md` with the real prompts, outputs, checks and errors, including the tutoring session and AI-written code. Do not invent an AI mistake.
- [ ] **Step 3:** Prepare the 02:10–04:35 talk section: show the command or its real output and the netem counters. Then trace one late ID through `client.jsonl`, `clock.json`, `server.jsonl` and the final table.
- [ ] **Step 4:** Read the runner code until you can explain why sends are not awaited, why the timetable is absolute, and why the clock is checked twice.
- [ ] **Step 5:** Check every number on Tùng's slides against `summary.json`, then record.

### Task 9: Submission check

- [ ] **Step 1:** Before 18:00 on 29/12, extract Tùng's ZIP into a new folder. Check `git log -1`, `git status`, the required files, the raw logs and the video link while signed out.
- [ ] **Step 2:** If Tùng's `feat/submission-checker` branch is merged, run its checker too. Expected: no FAIL lines.

## Schedule

| When | Finish |
|---|---|
| 28/12 | Tasks 1–6; start Task 7 if the pilot passes |
| 29/12 morning | Task 7 and teammates' independent checks |
| 29/12 afternoon | Tasks 8–9, recording, submission by 20:00 |
| 30/12 | Reserve only. Official deadline: 22:00 |

**If time runs short:** skip the demo page. Do not cut the clean-clone check, the raw logs or the six pairs.
