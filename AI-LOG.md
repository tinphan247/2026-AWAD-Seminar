# AI-LOG · Seminar D3 (WebTransport vs WebSocket)

**Nhóm:** `23120372` (A · Tín) · `23120398` (B) · `23120399` (C · Tùng)  
**Quy ước ghi:** Mỗi lượt dùng trợ lý AI ghi rõ ngày, thành viên, phần việc, công cụ và ghép cặp trực tiếp từng **Prompt của người dùng** với **Kết quả AI tạo**, **Trạng thái (`Kept / Changed / Rejected`)** và **Kiểm tra / Chỉnh sửa** (ghi rõ lỗi AI mắc phải và cách phát hiện).

---

### [2026-12-18 → 2026-12-21] · A (`23120372` · Tín) · Phần việc: Server Go WS/WT, TLS cục bộ, `tc netem`, Docker Compose và Pilot hạ tầng · Công cụ: ChatGPT Codex

*(Tích hợp từ [docs/tin-ai-log.md](docs/tin-ai-log.md); chi tiết kiểm chứng xem thêm [docs/tin-method.md](docs/tin-method.md) và [docs/tin-log-audit.md](docs/tin-log-audit.md).)*

| Prompt của người dùng | Kết quả AI tạo | Trạng thái | Kiểm tra / Chỉnh sửa |
|---|---|---|---|
| `"tiến hành làm công việc của Tín đã phân chia theo spec và plan. Lưu ý : mỗi khi làm phải chia nhỏ các commit ra. Nếu có bất kì điều gì cần hỏi hãy cứ hỏi lại => tiến hành làm đi"` (xác nhận phụ trách phần A, MSSV `23120372`) | Dựng server Go (`server/main.go`, `server/receiver.go`, `server/receiver_test.go`), `Dockerfile` (ghim digest), `compose.yaml`, `infra/entrypoint`, `infra/netem`, pilot Playwright (`checks/server-smoke.cjs`) và bộ tài liệu bàn giao (`docs/tin-*.md`). | **Changed** | **1. Lấy mẫu đồng hồ:** Pilot đầu lấy hai mốc server qua HTTP `fetch`. Trong lượt kiểm tra lại, thời gian đi-về sau khi trừ thời gian xử lý server nhỏ nhất xấp xỉ `4,60 ms`, vượt ngưỡng `4 ms` của spec ([log lỗi `results/server-pilot-yKaV2M/status.json`](results/server-pilot-yKaV2M/status.json)). **Sửa:** dùng WebSocket điều khiển mở sẵn tại cổng `8443` (`/clock-stream`), ghi mốc nhận ở client trước khi giải mã JSON, giữ 2 đợt hiệu chỉnh và các ngưỡng đã đăng ký. |
| *(tiếp theo — kiểm tra nhận diện trình duyệt trong pilot)* | Lệnh launch Playwright và ghi `manifest.json`. | **Changed** | **2. Nhận diện trình duyệt:** Rà lệnh launch và manifest cho thấy pilot đầu dùng lựa chọn headless mặc định của Playwright, còn lệnh in phiên bản truy vấn đường dẫn Chromium đầy đủ. **Sửa:** truyền chính đường dẫn đã truy vấn vào lệnh launch để log và tiến trình đo cùng chỉ đến một binary. |
| *(tiếp theo — chạy pilot mất gói 2% với 1.000 ID)* | Cấu hình QUIC/WebTransport trong `server/main.go` và chạy lại pilot. | **Changed** | **3. Ngân sách stream WT:** Pilot có mất gói ghi **401 lỗi mở stream WT** và chỉ nhận **599 payload hợp lệ**; lỗi bắt đầu thành cụm khi tải tăng ([log gửi gốc `results/server-pilot-YK9xhO/loss/wt/client.jsonl`](results/server-pilot-YK9xhO/loss/wt/client.jsonl)). **Sửa:** cố định `MaxIncomingUniStreams: 1024` trong `quic.Config` để đủ chỗ cho 1.000 thông điệp và các stream điều khiển HTTP/3 ([`quic-go v0.53.0/interface.go`](https://github.com/quic-go/quic-go/blob/v0.53.0/interface.go)); chạy lại pilot `server-pilot-UYd5b0` nhận đủ `1.000/1.000` ID và `1.000` `stream_id` riêng biệt, giữ nguyên phiên lỗi làm bằng chứng. |

---

### [2026-12-19] · C (`23120399` · Tùng) · Phần việc: Schema log, Fixture 1.000 ID, Bộ phân tích (`analyzer/`), Unit Test và khung tài liệu · Công cụ: Antigravity (Gemini)

| Prompt của người dùng | Kết quả AI tạo | Trạng thái | Kiểm tra / Chỉnh sửa |
|---|---|---|---|
| `"https://github.com/tinphan247/2026-AWAD-Seminar.git vào repo đọc spec và plan cần làm cho seminar này"` | Clone repo, đọc `README.md`, `SPEC.md`, `PLAN.md` và tóm tắt yêu cầu kỹ thuật + lộ trình nhóm. | Kept | Đối chiếu trực tiếp với `SPEC.md` và `PLAN.md` trong repo. |
| `"phần của 23120399 (Tùng) cần làm gì"` + ảnh chụp dòng D3 trên sheet đăng ký | Liệt kê checklist riêng của C (`23120399`) theo từng mốc ngày; đối chiếu MSSV và câu hỏi D3 trên ảnh sheet khớp 100% với `SPEC.md` và nhắc kiểm tra cột góp ý giảng viên. | Kept | Người dùng xác nhận cột góp ý chỉ yêu cầu bổ sung câu hỏi (đã bổ sung). |
| `"tiếp tục làm schema log + fixture 1.000 ID + bộ phân tích (analyzer) và unit test luôn"` | Tạo `docs/LOG_SCHEMA.md`, `fixtures/generate_fixture.mjs`, `fixtures/spec-example-1000/` (`kind: "test"`), `analyzer/{payload,metrics,analyze,cli}.mjs` và `analyzer/test/analyzer.test.mjs`. | **Changed** | **Lỗi AI mắc phải:** Bản đầu của `analyzer/metrics.mjs` so sánh trực tiếp số thực dấu phẩy động (`r > maxClockRMs`, `driftMs > maxClockDriftMs`, `latencyMs > deadlineMs`, `recv_ms > cutoffServerMs`). Khi chạy `node --test analyzer/test/analyzer.test.mjs`, test biên `r = 4.0 ms` **fail** (`false !== true`) vì sai số IEEE-754 ra `4.000000000003638 > 4.0`, khiến lượt đo hợp lệ bị đánh dấu sai thành `clock_invalid`. **Cách sửa:** thêm `FLOAT_EPS = 1e-9` cho các phép so sánh ngưỡng biên. Chạy lại `node --test` → **12/12 pass**. |
| `"bạn đã chạy kiểm tra chưa"` | Chạy lại toàn bộ 12 unit test, chạy `node analyzer/cli.mjs fixtures/spec-example-1000` (exit `0`, ra đúng 4% / 1% / 5% và p95 = `148.98 ms`) và chế độ `--strict` (exit `1`, báo `insufficient_valid_pairs:1<5`). | Kept | Kiểm tra trực tiếp output terminal và file `runs.csv`, `summary.json` sinh ra. |
| `"commit lên một nhánh mới"` → `"ok tạo PR cho tôi"` | Tạo nhánh `feat/analyzer-schema-fixture`, commit `05ee888`, push lên GitHub và mở PR #1 vào `main` (`https://github.com/tinphan247/2026-AWAD-Seminar/pull/1`). | Kept | Xác nhận trên GitHub PR #1 (đã merge vào `main`). |
| `"đã đính kèm file rubric của seminar, bạn bổ sung phần có thể làm ngay đi"` (kèm PDF brief & rubric) | Đọc toàn bộ 9 trang rubric, tạo khung chuẩn rubric cho `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `REPORT.md` (có URL repo ở dòng đầu), `TALK.md` rồi commit (`0ca3a4c`) lên PR #1. | **Changed** | Sau khi người dùng xem `AI-LOG.md`, đã bổ sung prompt gốc ghép tương ứng 1-1 với từng kết quả AI theo bảng 4 cột chuẩn rubric (`5369e5e`). |
| `"review pr này của tín đi"` + ảnh PR #2 → `"ok"` | Đọc toàn bộ code Go/infra/docs của PR #2, chạy `analyzer/metrics.mjs` đối chiếu độc lập log pilot `results/server-pilot-UYd5b0/loss` (khớp `WS p95 = 202.750134 ms`, `WT p95 = 167.597577 ms`, `Δ = -35.152557 ms`, sai số `< 1e-6 ms`), và Approve PR #2 trên GitHub. | Kept | Kiểm chứng trực tiếp từ `git show origin/feat/tin-server-netem:...` và output `analyzer/metrics.mjs`. |

---

### [Chờ B · `23120398` bổ sung sau khi hoàn thiện bộ chạy 6 cặp]

<!--
### [YYYY-MM-DD] · B (`23120398`) · Phần việc: Bộ chạy 6 cặp, client Playwright, README · Công cụ: <Tên công cụ / model>

| Prompt của người dùng | Kết quả AI tạo | Trạng thái | Kiểm tra / Chỉnh sửa |
|---|---|---|---|
| `"<Prompt đã gửi>"` | <File / lệnh / đầu ra tương ứng> | Kept / Changed / Rejected | <Lệnh kiểm tra, lỗi AI mắc phải nếu có và cách sửa> |
-->
