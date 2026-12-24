# AI-LOG · Seminar D3 (WebTransport vs WebSocket)

**Nhóm:** `23120372` (A) · `23120398` (B) · `23120399` (C)  
**Quy ước ghi:** Mỗi lượt dùng trợ lý AI ghi rõ ngày, thành viên, phần việc, công cụ và ghép cặp trực tiếp từng **Prompt của người dùng** với **Kết quả AI tạo**, **Trạng thái (`Kept / Changed / Rejected`)** và **Kiểm tra / Chỉnh sửa** (ghi rõ lỗi AI mắc phải và cách phát hiện).

---

### [2026-12-19] · C (`23120399`) · Phần việc: Schema log, Fixture 1.000 ID, Bộ phân tích (`analyzer/`), Unit Test và khung tài liệu · Công cụ: Antigravity (Gemini)

| Prompt của người dùng | Kết quả AI tạo | Trạng thái | Kiểm tra / Chỉnh sửa |
|---|---|---|---|
| `"https://github.com/tinphan247/2026-AWAD-Seminar.git vào repo đọc spec và plan cần làm cho seminar này"` | Clone repo, đọc `README.md`, `SPEC.md`, `PLAN.md` và tóm tắt yêu cầu kỹ thuật + lộ trình nhóm. | Kept | Đối chiếu trực tiếp với `SPEC.md` và `PLAN.md` trong repo. |
| `"phần của 23120399 (Tùng) cần làm gì"` + ảnh chụp dòng D3 trên sheet đăng ký | Liệt kê checklist riêng của C (`23120399`) theo từng mốc ngày; đối chiếu MSSV và câu hỏi D3 trên ảnh sheet khớp 100% với `SPEC.md` và nhắc kiểm tra cột góp ý giảng viên. | Kept | Người dùng xác nhận cột góp ý chỉ yêu cầu bổ sung câu hỏi (đã bổ sung). |
| `"tiếp tục làm schema log + fixture 1.000 ID + bộ phân tích (analyzer) và unit test luôn"` | Tạo `docs/LOG_SCHEMA.md`, `fixtures/generate_fixture.mjs`, `fixtures/spec-example-1000/` (`kind: "test"`), `analyzer/{payload,metrics,analyze,cli}.mjs` và `analyzer/test/analyzer.test.mjs`. | **Changed** | **Lỗi AI mắc phải:** Bản đầu của `analyzer/metrics.mjs` so sánh trực tiếp số thực dấu phẩy động (`r > maxClockRMs`, `driftMs > maxClockDriftMs`, `latencyMs > deadlineMs`, `recv_ms > cutoffServerMs`). Khi chạy `node --test analyzer/test/analyzer.test.mjs`, test biên `r = 4.0 ms` **fail** (`false !== true`) vì sai số IEEE-754 ra `4.000000000003638 > 4.0`, khiến lượt đo hợp lệ bị đánh dấu sai thành `clock_invalid`. **Cách sửa:** thêm `FLOAT_EPS = 1e-9` cho các phép so sánh ngưỡng biên. Chạy lại `node --test` → **12/12 pass**. |
| `"bạn đã chạy kiểm tra chưa"` | Chạy lại toàn bộ 12 unit test, chạy `node analyzer/cli.mjs fixtures/spec-example-1000` (exit `0`, ra đúng 4% / 1% / 5% và p95 = `148.98 ms`) và chế độ `--strict` (exit `1`, báo `insufficient_valid_pairs:1<5`). | Kept | Kiểm tra trực tiếp output terminal và file `runs.csv`, `summary.json` sinh ra. |
| `"commit lên một nhánh mới"` → `"ok tạo PR cho tôi"` | Tạo nhánh `feat/analyzer-schema-fixture`, commit `05ee888`, push lên GitHub và mở PR #1 vào `main` (`https://github.com/tinphan247/2026-AWAD-Seminar/pull/1`). | Kept | Xác nhận trên GitHub PR #1. |
| `"đã đính kèm file rubric của seminar, bạn bổ sung phần có thể làm ngay đi"` (kèm PDF brief & rubric) | Đọc toàn bộ 9 trang rubric, tạo khung chuẩn rubric cho `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `REPORT.md` (có URL repo ở dòng đầu), `TALK.md` rồi commit (`0ca3a4c`) lên PR #1. | **Changed** | Sau khi người dùng xem `AI-LOG.md`, đã bổ sung prompt gốc ghép tương ứng 1-1 với từng kết quả AI theo bảng 4 cột chuẩn rubric. |

---

### [Mẫu cho A · `23120372` và B · `23120398` điền tiếp]

<!--
### [YYYY-MM-DD] · A/B (`MSSV`) · Phần việc: <...> · Công cụ: <Tên công cụ / model>

| Prompt của người dùng | Kết quả AI tạo | Trạng thái | Kiểm tra / Chỉnh sửa |
|---|---|---|---|
| `"<Prompt đã gửi>"` | <File / lệnh / đầu ra tương ứng> | Kept / Changed / Rejected | <Lệnh kiểm tra, lỗi AI mắc phải nếu có và cách sửa> |
-->
