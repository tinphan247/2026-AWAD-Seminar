# Quy ước Schema Log (`results/<batch-id>/`)

Tài liệu này chốt tên trường, kiểu dữ liệu và ví dụ JSON/JSONL cho **A (Go server)**, **B (Playwright client & bộ điều phối)** và **C (bộ phân tích)** theo [SPEC.md](../SPEC.md).

## 1. Cấu trúc thư mục một phiên đo

```text
results/<batch-id>/
  manifest.json             thông tin máy, phiên bản, tham số, thứ tự cặp
  checks/                   log kiểm tra môi trường và kiểm tra mạng (0 ms / 100 ms)
  pair-01/
    ws/
      run.json              mốc mở, sẵn sàng, mốc chốt, trạng thái, lỗi
      clock.json            20 mẫu đồng hồ trước + 20 mẫu sau
      network.txt           output tc -s qdisc và tc -s filter trước & sau
      client.jsonl          đúng 1.000 dòng (id 0..999)
      server.jsonl          mọi sự kiện nhận từ server
    wt/
      ...                   cùng cấu trúc với ws/
  runs.csv                  do analyzer tạo: mỗi lượt 1 dòng
  summary.json              do analyzer tạo: median, min, max, Δ từng cặp
```

---

## 2. `manifest.json` (B tạo khi bắt đầu phiên)

```json
{
  "batch_id": "2026-12-23T140000Z-main-01",
  "kind": "main",
  "created_at": "2026-12-23T14:00:00Z",
  "git_commit": "abc1234",
  "machine": {
    "os": "Linux 6.8.0",
    "kernel": "6.8.0-45-generic",
    "cpu": "AMD Ryzen 7 ...",
    "ram_gb": 16,
    "container_limits": "none"
  },
  "versions": {
    "node": "22.x",
    "playwright": "1.x",
    "chromium": "13x.x",
    "go": "1.23.x",
    "coder_websocket": "1.8.x",
    "webtransport_go": "0.8.x",
    "iproute2": "6.x"
  },
  "params": {
    "message_count": 1000,
    "payload_bytes": 100,
    "interval_ms": 10,
    "deadline_ms": 150,
    "settle_ms": 5000,
    "setup_timeout_ms": 15000,
    "netem_delay_ms": 100,
    "netem_loss_pct": 2,
    "payload_sha256": "<sha256-hex-of-1000x100-bytes>"
  },
  "pairs": [
    { "pair": 1, "dir": "pair-01", "order": ["ws", "wt"] },
    { "pair": 2, "dir": "pair-02", "order": ["wt", "ws"] }
  ]
}
```

- `kind`: `"test"` (fixture kiểm thử), `"pilot"` (chạy thử), hoặc `"main"` (đo chính).

---

## 3. `run.json` (B tạo cho mỗi lượt `pair-XX/{ws,wt}/`)

```json
{
  "batch_id": "2026-12-23T140000Z-main-01",
  "kind": "main",
  "pair": 1,
  "protocol": "ws",
  "order_in_pair": 1,
  "observed_protocol": "websocket/http1.1",
  "payload_sha256": "<sha256-hex>",
  "open_ms": 1000.0,
  "ready_ms": 1112.4,
  "setup_ok": true,
  "setup_error": null,
  "t0_ms": 1212.4,
  "last_send_ms": 11202.9,
  "cutoff_client_ms": 16202.9,
  "disconnected_early": false,
  "disconnect_reason": null,
  "status": "ok",
  "error": null,
  "max_in_flight": null,
  "max_buffered_amount": 200
}
```

- Mọi mốc `*_ms` trong `run.json` dùng đồng hồ client (`performance.now()`), trừ khi ghi rõ `server`.
- Nếu mở kết nối thất bại: `setup_ok: false`, `ready_ms: null`, `t0_ms: null`, `last_send_ms: null`, `cutoff_client_ms: null`, `status: "setup_failed"`, `setup_error: "<lý do>"`.
- Nếu kết nối rớt sau khi mở: `setup_ok: true`, `disconnected_early: true`, `disconnect_reason: "<lý do>"`, `status: "interrupted"`.
- `observed_protocol`: `"websocket/http1.1"` cho WS, `"webtransport/h3"` cho WT (xác nhận từ server).

---

## 4. `clock.json` (B tạo, gọi endpoint đồng hồ của A trên cổng 8443)

```json
{
  "before": [
    { "c0": 950.0, "s1": 50950.2, "s2": 50950.3, "c3": 950.6 }
  ],
  "after": [
    { "c0": 16250.0, "s1": 66250.25, "s2": 66250.35, "c3": 16250.65 }
  ]
}
```

- Mỗi mảng `before` và `after` có 20 mẫu liên tiếp (tắt cache).
- Analyzer tự tính:
  - `r = (c3 - c0) - (s2 - s1)`
  - `offset = ((s1 - c0) + (s2 - c3)) / 2`
  - Chọn mẫu có `r >= 0` nhỏ nhất ở mỗi đợt; lấy trung bình 2 `offset`.
  - Hợp lệ khi cả hai mẫu chọn có `r <= 4 ms` và `|offset_after - offset_before| <= 2 ms`.

---

## 5. `client.jsonl` (B ghi — luôn đủ 1.000 dòng, `id` từ `0` đến `999`)

Mỗi dòng là một JSON object:

```json
{"id":0,"due_ms":1212.4,"send_ms":1212.5,"status":"sent","error":null,"buffered_amount":0}
{"id":1,"due_ms":1222.4,"send_ms":1222.6,"status":"sent","error":null,"in_flight":2}
{"id":42,"due_ms":1632.4,"send_ms":1632.7,"status":"send_error","error":"stream_open_failed","in_flight":5}
{"id":999,"due_ms":11202.4,"send_ms":null,"status":"not_sent","error":"connection_closed"}
```

- `id`: số nguyên `0..999`.
- `due_ms`: `t0 + 10 * id` (ms, đồng hồ client); `null` nếu setup thất bại.
- `send_ms`: thời điểm thực tế ngay trước `socket.send()` (WS) hoặc `session.createUnidirectionalStream()` (WT); `null` nếu không gửi được.
- `status`:
  - `"sent"`: thao tác gửi đã bắt đầu/gửi đi bình thường.
  - `"send_error"`: thao tác gửi gặp lỗi (ví dụ mở/ghi stream lỗi).
  - `"not_sent"`: chưa kịp bắt đầu gửi (ví dụ kết nối rớt trước ID này).
- `error`: chuỗi mô tả lỗi hoặc `null`.
- `buffered_amount` (tùy chọn, WS) / `in_flight` (tùy chọn, WT): ghi để chẩn đoán nghẽn.

---

## 6. `server.jsonl` (A ghi — mỗi sự kiện nhận một dòng)

Mỗi dòng là một JSON object:

```json
{"id":0,"recv_ms":51320.8,"bytes":100,"valid":true,"error":null,"stream_id":null}
{"id":1,"recv_ms":51332.1,"bytes":100,"valid":true,"error":null,"stream_id":2}
{"id":55,"recv_ms":51870.0,"bytes":84,"valid":false,"error":"wrong_size","stream_id":110}
{"id":null,"recv_ms":51900.2,"bytes":2,"valid":false,"error":"short_header","stream_id":112}
```

- `id`: số nguyên `0..999` đọc từ 4 byte big-endian đầu, hoặc `null` nếu đọc thiếu 4 byte.
- `recv_ms`: `time.Since(origin)` tính bằng ms (float64) **ngay khi đọc đủ payload**, trước khi kiểm tra nội dung và ghi log.
- `bytes`: tổng số byte thực tế đọc được của message/stream.
- `valid`: `true` chỉ khi `bytes === 100`, `0 <= id < 1000`, và 96 byte còn lại đúng `(id + j) mod 256` (`j = 0..95`).
- `error`: `null` hoặc mã lỗi (`"wrong_size"`, `"bad_payload"`, `"extra_bytes"`, `"short_header"`, `"read_error"`, `"unknown_id"`).
- `stream_id`: QUIC stream ID (số nguyên) cho WT; `null` cho WS.

---

## 7. `network.txt` (A ghi trước & sau mỗi lượt)

```text
=== BEFORE ===
<output of: tc -s qdisc show dev lo>
<output of: tc -s filter show dev lo parent 1:>
=== AFTER ===
<output of: tc -s qdisc show dev lo>
<output of: tc -s filter show dev lo parent 1:>
```

Analyzer tự động trích số gói `Sent` và `dropped` của nhánh `netem` giữa `BEFORE` và `AFTER` nếu có định dạng trên.

---

## 8. Quy ước Payload & SHA-256 (A và B dùng chung)

- 1.000 buffer nối tiếp theo thứ tự `id = 0..999`, mỗi buffer 100 byte:
  - Byte `0..3`: `uint32` big-endian của `id`.
  - Byte `4..99` (`j = 0..95`): `(id + j) mod 256`.
- Tổng cộng `100.000` byte. SHA-256 cố định của bộ tải chuẩn này (kiểm chứng bằng `analyzer/payload.mjs`):
  - `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`
