https://github.com/tinphan247/2026-AWAD-Seminar

# WebTransport (HTTP/3) vs WebSocket (TCP) khi mạng mất gói

**Seminar D3 · CSC13114 (CQ2023/3) · Nhóm `23120372 · 23120398 · 23120399`**  
*(Bản đã tích hợp phần phương pháp & môi trường của A; chờ số liệu 6 cặp đo chính để hoàn thiện mục 3–4. Bản in giới hạn **tối đa 3 trang**.)*

## 1. Câu hỏi nghiên cứu

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

Tình huống đặt ra là ứng dụng gửi cập nhật trạng thái độc lập ở tần số 100 Hz, trong đó server có thể dùng ngay bản cập nhật mới nhất dù một bản trước đó chưa tới. Ngưỡng **150 ms** là quy ước của thí nghiệm.

## 2. Thiết lập, Baseline và Thay đổi

- **Máy & môi trường chạy:** AMD Ryzen 7 8845H (16 luồng), Docker Desktop cấp 16 CPU logic và 13,6 GiB RAM cho Linux, không đặt giới hạn riêng cho container, kernel `6.6.87.2-microsoft-standard-WSL2` ([`manifest.json`](results/2026-12-28T162841Z-main-01/manifest.json)). Máy chạy bằng pin trong lúc đo. Pilot hạ tầng ở mục 3 chạy trên máy khác ([docs/tin-method.md](docs/tin-method.md)).
- **Phiên bản phần mềm đã khóa ([`Dockerfile`](Dockerfile), [`server/go.mod`](server/go.mod)):** Go `1.24.6` (`golang:1.24.6-bookworm` ghim digest SHA-256), `github.com/coder/websocket v1.8.14`, `github.com/quic-go/quic-go v0.53.0`, `github.com/quic-go/webtransport-go v0.9.0`, Playwright `1.54.2` (`mcr.microsoft.com/playwright:v1.54.2-noble` ghim digest), Chromium `139.0.7258.5`, Node.js `v22.18.0`, `iproute2 6.1.0`.
- **Dữ liệu & lịch phát:** 1.000 buffer cố định 100 byte (4 byte ID `0..999` big-endian + 96 byte `(id + j) mod 256`), SHA-256 = `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`, phát theo lịch tuyệt đối mỗi 10 ms, chốt nhận sau 5.000 ms kể từ lần bắt đầu gửi cuối.
- **Mạng giả lập ([`infra/netem`](infra/netem)):** Trên `lo` riêng của container, `prio` + `flower` lọc IPv4 theo **cổng đích `4443`** cho cả `tcp` và `udp` vào cùng nhánh `netem delay 100ms loss random 2%`. Chiều trả về và cổng điều khiển `8443` (trang client + `/clock-stream`) đi thẳng.

| Thành phần | WebSocket (WS · Baseline) | WebTransport (WT · Thay đổi) |
|---|---|---|
| Kết nối mỗi lượt | 1 kết nối WSS trên TCP (HTTP/1.1 Upgrade) | 1 phiên WebTransport qua HTTP/3 trên QUIC |
| Đơn vị gửi | 1 binary message / ID, tắt nén (`CompressionDisabled`) | 1 unidirectional stream mới / ID (`MaxIncomingUniStreams: 1024`) |
| Mốc bắt đầu gửi | Ngay trước `socket.send(payload)` | Ngay trước `session.createUnidirectionalStream()` |
| Mốc sẵn sàng | Sự kiện `open` | Promise `session.ready` hoàn tất |

- **Điều kiện giữ cố định:** Cùng máy, cùng container và binary server Go có hàm ghi `recv_ms` dùng chung (ghi ngay sau `io.ReadFull` đủ 100 byte, trước kiểm nội dung và trước khi chờ FIN), mỗi lượt khởi động tiến trình Chromium (profile sạch) và server riêng, chứng chỉ ECDSA cục bộ sinh mới (`/tmp/d3-tls`), TLS 1.3, cùng tải gửi, lịch phát, quy tắc `tc netem`, hiệu chỉnh đồng hồ trước/sau qua `/clock-stream` (`r ≤ 4 ms`, lệch 2 offset `≤ 2 ms`), chạy **6 cặp** luân phiên thứ tự (WS→WT ở cặp lẻ, WT→WS ở cặp chẵn).
- **Quy trình một lượt:** Bật `netem`, mở server và Chromium mới, lấy 20 mẫu đồng hồ, mở kết nối (setup tính từ ngay trước constructor đến lúc sẵn sàng). Sau 100 ms, gửi ID `i` tại `t0 + 10 × i` ms, không chờ thông điệp trước, nên sai số timer không cộng dồn. Chốt sau 5 giây rồi lấy thêm 20 mẫu đồng hồ.
- **Độ trễ một chiều** = `recv_ms − (send_ms + offset)`, với `offset = ((s1 − c0) + (s2 − c3)) / 2` lấy từ mẫu có thời gian đi-về nhỏ nhất, trung bình trước và sau lượt. [Ví dụ từng bước](docs/message-trace.md).
- **Xử lý lỗi:** Lỗi đo (sai hash, đồng hồ vượt ngưỡng, không qua `netem`) làm dừng loạt, giữ log và chạy lại toàn bộ. Thông điệp chậm, thiếu hoặc kết nối không mở được là kết quả và được giữ.
- **Lệnh tái lập:** `docker compose run --build --rm measure` (chi tiết từ fresh clone xem [`README.md`](README.md)).

## 3. Kết quả đo

- **Kiểm tra hạ tầng & mạng trước loạt chính ([`results/server-pilot-UYd5b0/`](results/server-pilot-UYd5b0/)):** Khi chỉ bật 100 ms delay (0% loss), median một chiều tăng **+100,07 ms** với WS (`0,60 → 100,68 ms`) và **+100,34 ms** với WT (`2,19 → 102,54 ms`), đạt ngưỡng 90–110 ms. Khi bật 2% loss (1.000 ID), cả hai đạt `1.000/1.000` ID hợp lệ với `1.000` `stream_id` riêng cho WT; bộ đếm `tc` xác nhận cả hai đi qua nhánh `netem` (`Sent/dropped`: `773/15` với WS, `3.000/71` với WT). Kiểm tra vòng đời ngày 21/12/2026 xác nhận `SIGTERM` flush log sạch, chống ghi đè `O_EXCL` và `d3-netem off` dọn sạch qdisc.
- **Phiên đo chính (6 cặp):** [`results/2026-12-28T162841Z-main-01/`](results/2026-12-28T162841Z-main-01/), commit `966c6ba`, **6/6 cặp hợp lệ**, không có lỗi đo. Độ trễ thêm vào khi chỉ bật delay là 100,24 ms (WS) và 99,70 ms (WT). Ở cả 12 lượt, p95 trễ lịch gửi dưới 1,5 ms và hai offset lệch nhau dưới 0,2 ms.
- **Loạt bị dừng trước đó:** [`2026-12-28T162327Z-main-01`](results/2026-12-28T162327Z-main-01/) dừng ở cặp 5 do Chromium rớt kết nối lúc khởi động, trước khi lượt đó bắt đầu đo. Nhóm sửa bộ chạy rồi đo lại toàn bộ. Bốn cặp đã xong có p95 WS 199–209 ms, WT 105–106 ms, không gộp vào bảng.

| Chỉ số | WS · Median [min, max] | WT · Median [min, max] | Δ = WT − WS · Median [min, max] | Đơn vị Δ |
|---|---:|---:|---:|---|
| **Độ trễ p95** | `[TODO]` | `[TODO]` | `[TODO]` | ms |
| Đến muộn (> 150 ms) | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| Chưa nhận hợp lệ | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| **Lỡ deadline (muộn + chưa nhận)** | `[TODO]` | `[TODO]` | `[TODO]` | điểm % (pp) |
| **Thời gian mở kết nối (setup)** | `[TODO]` | `[TODO]` | `[TODO]` | ms |

- **Kiểm tra độc lập & tính lại từ log:** `[TODO — C điền kết quả chạy lại độc lập từ fresh clone và A điền bảng đối chiếu tay trong docs/tin-log-audit.md]`

## 4. Đánh đổi và Khuyến nghị (`[TODO — C điền sau khi có số liệu 6 cặp]`)

- **Phát hiện chính:** `[TODO]` (mức thay đổi p95, tỷ lệ > 150 ms, tỷ lệ lỡ deadline và chi phí setup).
- **Thời gian mở kết nối (setup):** WT nhanh hơn ở 5/6 cặp (94,50–101,00 ms) nhưng chậm hơn 104,10 ms ở cặp 2. Median Δ = **−98,55 ms** [−101,00; +104,10], nên phép đo không cho thấy WT luôn mở kết nối chậm hơn hay luôn nhanh hơn.
- **Chi phí phải trả:** Lưu lượng gói tin cao hơn khi mỗi thông điệp mở một stream riêng (pilot ghi nhận `3.000` vs `773` gói qua `netem`), yêu cầu cấu hình ngân sách stream phía server (`MaxIncomingUniStreams`), độ phức tạp hạ tầng UDP/HTTP/3 (tường lửa/proxy doanh nghiệp có thể chặn UDP) và mức hỗ trợ trình duyệt/reverse proxy.
- **Khi nào nên dùng WebTransport:** `[TODO]`
- **Khi nào nên giữ WebSocket (không dùng WebTransport):** `[TODO]`

## 5. Giới hạn phép đo

- Đo trên một máy duy nhất qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập 2%, không mô phỏng burst loss hay tắc nghẽn router thật; lập lịch OS và cơ chế gom gói trên loopback khác mạng WAN). Nhiễu tải nền của máy có thể làm lệch lịch gửi (như lượt lỗi `results/server-pilot-kVLuMV/` có p95 trễ lịch `86,8 ms`).
- Các lượt chạy lần lượt trong cùng một container. Linux có thể nhớ một số thông số TCP giữa các lượt WS, và nhóm chưa đo riêng ảnh hưởng này.
- Chỉ kiểm tra 1 client Chromium với tải cố định 100 byte / 10 ms; chưa cô lập riêng tác động của QUIC, số stream hay thư viện Go/Chromium.
- Không đo WebTransport datagrams (unreliable), SSE hay nhiều client đồng thời — thay đổi kích thước payload, tỷ lệ/kiểu mất gói, độ trễ hai chiều hoặc môi trường mạng thật đều có thể làm thay đổi kết quả.

## 6. Tài liệu tham khảo

- WHATWG WebSockets Standard — https://websockets.spec.whatwg.org/ (đọc ngày 18/12/2026)
- W3C WebTransport — https://www.w3.org/TR/webtransport/ (đọc ngày 18/12/2026)
- W3C High Resolution Time Level 3 — https://www.w3.org/TR/hr-time-3/ (đọc ngày 17/12/2026)
- Linux `iproute2` `tc-netem(8)` — https://man7.org/linux/man-pages/man8/tc-netem.8.html (đọc ngày 18/12/2026)
- Go `time` package — https://pkg.go.dev/time (đọc ngày 17/12/2026)
- `coder/websocket v1.8.14` — https://pkg.go.dev/github.com/coder/websocket@v1.8.14 (đọc ngày 18/12/2026)
- `quic-go v0.53.0` (`MaxIncomingUniStreams`) — https://github.com/quic-go/quic-go/blob/v0.53.0/interface.go (đọc ngày 18/12/2026)
- `quic-go/webtransport-go v0.9.0` — https://github.com/quic-go/webtransport-go/blob/v0.9.0/server.go (đọc ngày 18/12/2026)
- Playwright `v1.54.2` release notes — https://github.com/microsoft/playwright/releases/tag/v1.54.2 (đọc ngày 18/12/2026)
