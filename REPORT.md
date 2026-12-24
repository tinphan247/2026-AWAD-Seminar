https://github.com/tinphan247/2026-AWAD-Seminar

# WebTransport (HTTP/3) vs WebSocket (TCP) khi mạng mất gói

**Seminar D3 · CSC13114 (CQ2023/3) · Nhóm `23120372 · 23120398 · 23120399`**  
*(Bản khung — điền số liệu thật sau khi chốt phiên đo chính ngày 23–24/12. Yêu cầu bản in **tối đa 3 trang**.)*

## 1. Câu hỏi nghiên cứu

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

Tình huống đặt ra là ứng dụng gửi cập nhật trạng thái độc lập ở tần số 100 Hz, trong đó server có thể dùng ngay bản cập nhật mới nhất mà không cần đợi bản cũ. Ngưỡng **150 ms** là quy ước của thí nghiệm.

## 2. Thiết lập, Baseline và Thay đổi

- **Máy & môi trường chạy (`[TODO — A điền từ manifest.json]`):** OS, kernel, CPU, RAM, Docker/container limits.
- **Phiên bản thực chạy (`[TODO — A & B điền từ manifest.json]`):** Chromium, Playwright, Node.js, Go, `coder/websocket`, `quic-go/webtransport-go`, `iproute2`.
- **Dữ liệu & tải gửi:** 1.000 buffer cố định 100 byte (4 byte ID `0..999` big-endian + 96 byte `(id + j) mod 256`), SHA-256 = `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`, phát theo lịch tuyệt đối mỗi 10 ms, chốt nhận sau 5.000 ms kể từ lần gửi cuối.
- **Mạng giả lập:** `tc` (`prio` + `flower` + `netem delay 100ms loss random 2%`) áp lên chiều Chromium → server cổng `4443` (TCP & UDP); cổng điều khiển/hiệu chỉnh đồng hồ `8443` và chiều trả về đi thẳng.

| Thành phần | WebSocket (WS · Baseline) | WebTransport (WT · Thay đổi) |
|---|---|---|
| Giao thức | 1 kết nối WSS trên TCP (HTTP/1.1 Upgrade) | 1 phiên WebTransport qua HTTP/3 trên QUIC |
| Đơn vị gửi | 1 binary message / ID (tắt nén) | 1 unidirectional stream mới / ID |
| Mốc bắt đầu gửi | Ngay trước `socket.send(payload)` | Ngay trước `session.createUnidirectionalStream()` |
| Mốc sẵn sàng | Sự kiện `open` | Promise `session.ready` hoàn tất |

- **Điều kiện giữ cố định:** Cùng máy, cùng tiến trình server Go và hàm ghi nhận, cùng bản Chromium headless (profile sạch từng lượt), TLS 1.3, cùng tập 1.000 buffer, cùng lịch gửi, cùng quy tắc `tc netem`, hiệu chỉnh đồng hồ trước/sau (`r ≤ 4 ms`, lệch 2 offset `≤ 2 ms`), chạy **6 cặp** luân phiên thứ tự (WS→WT ở cặp lẻ, WT→WS ở cặp chẵn).
- **Lệnh tái lập:** `docker compose run --build --rm measure` (chi tiết từ fresh clone xem `README.md`).

## 3. Kết quả đo (`[TODO — C điền từ results/<batch-id>/summary.json]`)

- **Phiên báo cáo:** `results/<batch-id>/` · Commit: `<commit-hash>` · Số cặp hợp lệ: `<n>/6`.
- **Kiểm tra mạng trước loạt chính:** `[TODO]` độ trễ trung vị tăng `<x> ms` khi bật 100 ms (0% loss); bộ đếm `tc` xác nhận cả TCP và UDP đi qua nhánh `netem`.

| Chỉ số | WS · Median [min, max] | WT · Median [min, max] | Δ = WT − WS · Median [min, max] | Đơn vị Δ |
|---|---:|---:|---:|---|
| **Độ trễ p95** | `[TODO]` | `[TODO]` | `[TODO]` | ms |
| Đến muộn (> 150 ms) | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| Chưa nhận hợp lệ | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| **Lỡ deadline (muộn + chưa nhận)** | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| **Thời gian mở kết nối (setup)** | `[TODO]` | `[TODO]` | `[TODO]` | ms |

- **Kiểm tra độc lập (`[TODO — C điền ngày 24/12]`):** Kết quả chạy lại độc lập nằm trong/ngoài khoảng báo cáo ở trên và giải thích nếu có chênh lệch.

## 4. Đánh đổi và Khuyến nghị (`[TODO — C điền sau khi có số liệu]`)

- **Phát hiện chính:** `[TODO]` (mức thay đổi p95, tỷ lệ > 150 ms, tỷ lệ lỡ deadline, và chi phí setup).
- **Chi phí phải trả:** Thời gian setup, độ phức tạp hạ tầng (UDP/QUIC, chứng chỉ TLS, firewall/mạng doanh nghiệp chặn UDP, hỗ trợ trình duyệt/proxy), và chi phí quản lý nhiều stream.
- **Khi nào nên dùng WebTransport:** `[TODO]`
- **Khi nào nên giữ WebSocket (không dùng WebTransport):** `[TODO]`

## 5. Giới hạn phép đo (`[TODO — A & C hoàn thiện]`)

- Chạy trên cùng một máy qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập, không mô phỏng burst loss hay tắc nghẽn router thật; loopback có gom gói/lập lịch OS khác mạng WAN).
- Chỉ đo 1 client Chromium với tải 100 byte / 10 ms; chưa cô lập riêng từng yếu tố (QUIC vs số stream vs thư viện Go/Chromium).
- Không bao gồm WebTransport datagrams (unreliable), SSE hay nhiều client đồng thời — thay đổi bất kỳ yếu tố nào trong số này (kích thước payload, tỷ lệ mất gói, chiều mạng hai phía, môi trường mạng thật) đều có thể làm thay đổi kết quả.

## 6. Tài liệu tham khảo (`[TODO — đối chiếu lại phiên bản & ngày đọc khi chốt]`)

- WHATWG WebSockets Standard — https://websockets.spec.whatwg.org/ (đọc ngày 17/12/2026)
- W3C WebTransport — https://www.w3.org/TR/webtransport/ (đọc ngày 17/12/2026)
- W3C High Resolution Time Level 3 — https://www.w3.org/TR/hr-time-3/ (đọc ngày 17/12/2026)
- Linux `iproute2` manpages: `tc-netem(8)`, `tc-prio(8)`, `tc-flower(8)` — https://man7.org/linux/man-pages/man8/tc-netem.8.html (đọc ngày 17/12/2026)
- Go `time` package — https://pkg.go.dev/time (đọc ngày 17/12/2026)
- `coder/websocket` — https://pkg.go.dev/github.com/coder/websocket (`[TODO: ghi version + ngày đọc]`)
- `quic-go/webtransport-go` — https://pkg.go.dev/github.com/quic-go/webtransport-go (`[TODO: ghi version + ngày đọc]`)
- Playwright Browsers — https://playwright.dev/docs/browsers (`[TODO: ghi version + ngày đọc]`)
