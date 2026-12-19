# AI-LOG · Seminar D3 (WebTransport vs WebSocket)

**Nhóm:** `23120372` (A) · `23120398` (B) · `23120399` (C)

---

### [2026-12-19] · C (`23120399`) · Phần việc: Schema log, Fixture 1.000 ID, Bộ phân tích (`analyzer/`), Unit Test và khung tài liệu · Công cụ: Antigravity (Gemini)

| Prompt của người dùng | Kết quả AI tạo |
|---|---|
| `"https://github.com/tinphan247/2026-AWAD-Seminar.git vào repo đọc spec và plan cần làm cho seminar này"` | Clone repo, đọc `README.md`, `SPEC.md`, `PLAN.md` và tóm tắt yêu cầu kỹ thuật cùng lộ trình nhóm. |
| `"phần của 23120399 (Tùng) cần làm gì"` + ảnh dòng D3 trên sheet | Tổng hợp checklist riêng của C (`23120399`), đối chiếu MSSV và câu hỏi D3 trên sheet khớp 100% với `SPEC.md`. |
| `"tiếp tục làm schema log + fixture 1.000 ID + bộ phân tích (analyzer) và unit test luôn"` | Tạo `docs/LOG_SCHEMA.md`, `fixtures/generate_fixture.mjs`, `fixtures/spec-example-1000/`, `analyzer/{payload,metrics,analyze,cli}.mjs`, `analyzer/test/analyzer.test.mjs`. |
| `"bạn đã chạy kiểm tra chưa"` | Chạy `node --test analyzer/test/analyzer.test.mjs` (12/12 pass), chạy `node analyzer/cli.mjs fixtures/spec-example-1000` (exit `0`, khớp 4% / 1% / 5%) và `--strict` (exit `1`). |
| `"commit lên một nhánh mới"` → `"ok tạo PR cho tôi"` | Tạo nhánh `feat/analyzer-schema-fixture`, commit `05ee888`, push lên GitHub và mở PR #1 vào `main`. |
| `"đã đính kèm file rubric của seminar, bạn bổ sung phần có thể làm ngay đi"` | Tạo `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `REPORT.md`, `TALK.md` bám sát rubric 9 trang và push lên PR #1. |

**Changed / Lỗi AI phát hiện được** *(bắt buộc theo Rubric trang 8 để đạt 9–10/10)*:
- **Changed (`analyzer/metrics.mjs`):** Bản đầu tiên AI so sánh trực tiếp số thực dấu phẩy động (`r > maxClockRMs`, `driftMs > maxClockDriftMs`, `latencyMs > deadlineMs`, `recv_ms > cutoffServerMs`). Khi chạy `node --test analyzer/test/analyzer.test.mjs`, test biên `r = 4.0 ms` bị **fail** (`false !== true`) vì sai số IEEE-754 ra `4.000000000003638 > 4.0`, khiến mẫu hợp lệ ở đúng ngưỡng biên bị đánh dấu sai thành `clock_invalid`. Đã sửa bằng `FLOAT_EPS = 1e-9` và chạy lại `node --test` đạt **12/12 pass**.
- **Changed (`AI-LOG.md`):** Bản đầu gom chung prompt, đã chỉnh lại thành bảng ghép 1-1 theo yêu cầu người dùng.

---

### [Mẫu cho A · `23120372` và B · `23120398` điền tiếp]

<!--
### [YYYY-MM-DD] · A/B (`MSSV`) · Phần việc: <...> · Công cụ: <...>

| Prompt của người dùng | Kết quả AI tạo |
|---|---|
| `"<Prompt đã gửi>"` | <Kết quả tương ứng> |

**Changed / Rejected (nếu có):** <AI sai ở đâu, phát hiện bằng cách nào, đã sửa ra sao>
-->
