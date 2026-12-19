# AI-LOG · Seminar D3 (WebTransport vs WebSocket)

**Nhóm:** `23120372` (A) · `23120398` (B) · `23120399` (C)  
**Quy ước ghi:** Mỗi lần dùng trợ lý AI cho một phần việc đáng kể, ghi rõ: ngày, thành viên, công cụ, việc giao, quyết định (**Kept / Changed / Rejected**), và bằng chứng kiểm tra. Ghi trung thực mọi lỗi AI gặp phải và cách nhóm phát hiện.

---

## Nhật ký sử dụng AI

### [2026-12-19] · C (`23120399`) · Schema log, Fixture 1.000 ID, Bộ phân tích (`analyzer/`) và Unit Test

- **Công cụ:** Antigravity (Gemini)
- **Prompt của người dùng:**
  - `"https://github.com/tinphan247/2026-AWAD-Seminar.git vào repo đọc spec và plan cần làm cho seminar này"`
  - `"phần của 23120399 (Tùng) cần làm gì"`
  - `"tiếp tục làm schema log + fixture 1.000 ID + bộ phân tích (analyzer) và unit test luôn"`
  - `"bạn đã chạy kiểm tra chưa"` → `"commit lên một nhánh mới"` → `"ok tạo PR cho tôi"`
  - `"đã đính kèm file rubric của seminar, bạn bổ sung phần có thể làm ngay đi"`
- **Việc đã giao:**
  1. Đọc `SPEC.md` và `PLAN.md`, chốt quy ước schema log dùng chung (`docs/LOG_SCHEMA.md`) cho A (Go server) và B (Playwright client).
  2. Tạo bộ sinh fixture 1.000 ID (`fixtures/generate_fixture.mjs` → `fixtures/spec-example-1000/`) khớp ví dụ mục 5 `SPEC.md` (950 kịp hạn, 40 muộn, 10 chưa nhận → 4% / 1% / 5%, p95 là phần tử thứ 941/990).
  3. Viết bộ phân tích độc lập không dependency (`analyzer/payload.mjs`, `analyzer/metrics.mjs`, `analyzer/analyze.mjs`, `analyzer/cli.mjs`) và bộ unit test biên (`analyzer/test/analyzer.test.mjs`).
- **Trạng thái:** **Changed** (có lỗi thật do AI viết sai ở lần đầu và đã sửa sau khi chạy test)
- **Lỗi AI mắc phải và cách phát hiện:**
  - Ở bản đầu tiên của `analyzer/metrics.mjs`, AI so sánh trực tiếp số thực dấu phẩy động (`before.r > maxClockRMs`, `after.r > maxClockRMs`, `driftMs > maxClockDriftMs`, `latencyMs > deadlineMs`, `recv_ms > cutoffServerMs`) mà không xử lý sai số biểu diễn IEEE-754.
  - Khi chạy `node --test analyzer/test/analyzer.test.mjs`, test biên `clock validation flags r > 4 ms and drift > 2 ms` **fail** (`false !== true`) dù mẫu đầu vào có đúng `r = 4.0 ms`: phép trừ timestamp lớn `(20004.1 - 20000) - (21004.1 - 21004)` ra `4.000000000003638 > 4.0`, khiến lượt đo hợp lệ ở đúng ngưỡng biên bị đánh dấu sai thành lỗi đo (`clock_invalid`). Tương tự, các mốc biên `150.00 ms` và mốc chốt `cutoff` cũng có rủi ro bị phân loại nhầm vì nhiễu dấu phẩy động.
- **Cách sửa và bằng chứng kiểm tra:**
  - Thêm hằng số `FLOAT_EPS = 1e-9` (sai số 1 picosecond) cho các phép so sánh ngưỡng biên trong `analyzer/metrics.mjs`, giữ nguyên tính trên số gốc không làm tròn, trong khi `4.1 ms`, `2.1 ms`, `150.01 ms` và `cutoff + 0.01 ms` vẫn bị bắt chặt.
  - Chạy lại `node --test analyzer/test/analyzer.test.mjs`: **12/12 pass** (bao phủ biên `149.99 / 150.00 / 150.01 ms`, ID trùng, đảo thứ tự, sau mốc chốt 5s, `R = 0`, lỗi setup, ngắt kết nối sớm, lệch đồng hồ, trễ lịch > 5 ms, median chẵn/lẻ, dấu `Δ`).
  - Chạy `node analyzer/cli.mjs fixtures/spec-example-1000` (exit `0`, xuất `runs.csv` và `summary.json` khớp ví dụ 4% / 1% / 5%) và `node analyzer/cli.mjs fixtures/spec-example-1000 --no-write --strict` (exit `1`, cảnh báo `insufficient_valid_pairs:1<5`).

---

### [Mẫu cho A · `23120372` và B · `23120398` điền tiếp]

<!--
### [YYYY-MM-DD] · A/B (`MSSV`) · <Phần việc>
- **Công cụ:** <Tên công cụ / model>
- **Prompt của người dùng:** "<Prompt chính đã gửi cho AI>"
- **Việc đã giao:** <Mô tả ngắn>
- **Trạng thái:** Kept / Changed / Rejected
- **Chi tiết chỉnh sửa / bác bỏ (nếu có):** <AI sai ở đâu, phát hiện bằng cách nào, đã sửa ra sao>
- **Bằng chứng kiểm tra:** <Lệnh đã chạy, file log, kết quả>
-->
