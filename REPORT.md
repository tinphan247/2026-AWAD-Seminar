https://github.com/tinphan247/2026-AWAD-Seminar

# WebTransport (HTTP/3) vs WebSocket (TCP) khi mạng mất gói

**Seminar D3 · CSC13114 (CQ2023/3) · Nhóm `23120372 · 23120398 · 23120399`**

## 1. Câu hỏi nghiên cứu

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

Tình huống đặt ra là ứng dụng gửi cập nhật trạng thái độc lập ở tần số 100 Hz, trong đó server có thể dùng ngay bản cập nhật mới nhất dù một bản trước đó chưa tới. Ngưỡng **150 ms** là quy ước của thí nghiệm.

## 2. Thiết lập, Baseline và Thay đổi

- **Máy & môi trường đo chính ([`manifest.json`](results/2026-12-28T162841Z-main-01/manifest.json)):** Ubuntu 24.04.2 LTS trên Docker Desktop WSL2 (kernel `6.6.87.2-microsoft-standard-WSL2`), CPU AMD Ryzen 7 8845H (16 luồng logic), RAM 13,6 GiB, giới hạn container `cpu.max=max 100000; memory.max=max`. *(Pilot hạ tầng của A chạy trên Intel Core i5-1145G7, 8 luồng, 7,6 GiB RAM.)*
- **Phiên bản phần mềm đã khóa ([`Dockerfile`](Dockerfile), [`server/go.mod`](server/go.mod)):** Go `1.24.6` (`golang:1.24.6-bookworm` ghim digest), `coder/websocket v1.8.14`, `quic-go v0.53.0`, `webtransport-go v0.9.0`, Playwright `1.54.2` (`mcr.microsoft.com/playwright:v1.54.2-noble` ghim digest), Chromium `139.0.7258.5`, Node.js `v22.18.0`, `iproute2 6.1.0`.
- **Dữ liệu & mạng giả lập ([`infra/netem`](infra/netem)):** 1.000 buffer cố định 100 byte (4 byte ID big-endian + 96 byte `(id + j) mod 256`, SHA-256 = `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`), phát theo lịch tuyệt đối mỗi 10 ms, chốt nhận sau 5.000 ms. `tc` (`prio` + `flower` + `netem delay 100ms loss random 2%`) chỉ áp lên chiều Chromium → server cổng `4443` (TCP & UDP); chiều trả về và cổng `8443` (`/clock-stream`) đi thẳng.

| Thành phần | WebSocket (WS · Baseline) | WebTransport (WT · Thay đổi) |
|---|---|---|
| Kết nối mỗi lượt | 1 kết nối WSS / TCP (HTTP/1.1 Upgrade) | 1 phiên WebTransport qua HTTP/3 / QUIC |
| Đơn vị gửi | 1 binary message / ID, tắt nén (`CompressionDisabled`) | 1 unidirectional stream mới / ID (`MaxIncomingUniStreams: 1024`) |
| Mốc bắt đầu / sẵn sàng | Ngay trước `send()` → sự kiện `open` | Ngay trước `createUnidirectionalStream()` → `session.ready` |

- **Điều kiện giữ cố định:** Cùng máy, cùng container và binary server Go (ghi `recv_ms` ngay sau `io.ReadFull` 100 byte), mỗi lượt mở Chromium headless (profile sạch) và tiến trình server riêng, chứng chỉ ECDSA cục bộ (`/tmp/d3-tls`), TLS 1.3, cùng 1.000 buffer và lịch phát, hiệu chỉnh đồng hồ trước/sau (`r ≤ 4 ms`, lệch 2 offset `≤ 2 ms`), chạy **6 cặp** luân phiên thứ tự (WS→WT ở cặp lẻ, WT→WS ở cặp chẵn).
- **Lệnh tái lập:** `docker compose run --build --rm measure` (chi tiết xem [`README.md`](README.md)).

## 3. Kết quả đo

- **Kiểm tra trước loạt chính:** Pilot `server-pilot-UYd5b0` và kiểm tra trước loạt `2026-12-28T162841Z-main-01` đều xác nhận khi bật 100 ms delay (0% loss), độ trễ một chiều tăng `100,24 ms` (WS) và `99,70 ms` (WT), đạt chuẩn 90–110 ms. Ở cả 12 lượt đo chính, `p95` trễ lịch gửi `< 1,5 ms` và độ lệch đồng hồ `< 0,2 ms`. Loạt trước đó ([`2026-12-28T162327Z-main-01`](results/2026-12-28T162327Z-main-01/)) dừng ở cặp 5 do lỗi khởi động Chromium (đã sửa ở `c384d58` và giữ log lỗi tách riêng).
- **Phiên đo chính (6 cặp):** [`results/2026-12-28T162841Z-main-01/`](results/2026-12-28T162841Z-main-01/) · Commit `966c6ba` · **6/6 cặp hợp lệ** (`1.000/1.000` ID hợp lệ ở cả 12 lượt, `1.000` `stream_id` riêng mỗi lượt WT):

| Chỉ số | WS · Median [min, max] | WT · Median [min, max] | Δ = WT − WS · Median [min, max] | Đơn vị Δ |
|---|---:|---:|---:|---|
| **Độ trễ p95** | **206,57** [200,24; 220,17] | **104,13** [103,98; 104,93] | **−102,33** [−115,23; −96,08] | ms |
| Đến muộn (> 150 ms) | **15,55** [11,80; 21,50] | **3,75** [2,60; 4,20] | **−11,65** [−17,30; −8,50] | điểm % (pp) |
| Chưa nhận hợp lệ | 0,00 [0,00; 0,00] | 0,00 [0,00; 0,00] | 0,00 [0,00; 0,00] | điểm % (pp) |
| **Lỡ deadline (muộn + chưa nhận)** | **15,55** [11,80; 21,50] | **3,75** [2,60; 4,20] | **−11,65** [−17,30; −8,50] | điểm % (pp) |
| **Thời gian mở kết nối (setup)** | **306,50** [305,80; 313,20] | **207,60** [207,00; 417,30] | **−98,55** [−101,00; +104,10] | ms |

- **Kiểm tra độc lập:** A đối chiếu tính tay cặp 1 từ timestamp gốc (`docs/tin-log-audit.md`) khớp `runs.csv` và `summary.json` tới `< 1e-8 ms`. C chạy lại `node analyzer/cli.mjs results/2026-12-28T162841Z-main-01 --strict --no-write` cho kết quả trùng khớp 100% (`EXIT=0`). C cũng đã **clone sạch** repo sang thư mục mới và chạy `docker compose run --build --rm measure` (tổng ~11 phút gồm tải/build image, `EXIT=0`, `6/6` cặp hợp lệ): đạt **Δ p95 = −103,48 [−110,53; −95,73] ms**, **Δ đến muộn = −9,35 [−15,10; −7,50] điểm %**, **Δ setup = −100,15 [−100,60; −99,60] ms** — nằm gọn trong khoảng dao động của phiên báo cáo.

## 4. Đánh đổi và Khuyến nghị

- **Phát hiện chính:** Khi mạng mất gói 2% và trễ 100 ms một chiều, việc tách mỗi thông điệp 100 byte lên một QUIC stream riêng giúp **giảm p95 độ trễ đi 102,33 ms** (từ 206,57 ms xuống 104,13 ms — loại bỏ hiệu ứng Head-of-Line blocking trên TCP) và **giảm tỷ lệ tin đến sau 150 ms đi 11,65 điểm %** (từ 15,55% xuống 3,75%). Về setup, WT mở kết nối **nhanh hơn 98,55 ms** ở trung vị (207,60 ms vs 306,50 ms nhờ ít round-trip hơn TCP + TLS 1.3), **nhưng ở cặp 2 tăng vọt lên 417,30 ms (`Δ = +104,10 ms`)** do gói handshake QUIC/UDP bị rơi bởi `netem` và phải chờ truyền lại.
- **Chi phí phải trả:** (1) Lưu lượng gói tin qua `netem` tăng **gấp ~3,9 lần** (2.986–2.997 gói/lượt ở WT so với 672–832 gói/lượt ở WS, vì mỗi stream mở/đóng riêng không được TCP gộp khung); (2) phải chủ động cấu hình ngân sách stream server (`MaxIncomingUniStreams: 1024`); (3) hạ tầng UDP/HTTP/3 phức tạp hơn và dễ bị tường lửa/proxy doanh nghiệp chặn; (4) độ trễ setup có thể tăng đột biến nếu mất gói ngay lúc bắt tay.
- **Khi nào nên dùng WebTransport:** Ứng dụng gửi trạng thái độc lập tần số cao (tracking vị trí, telemetry, game state) trên mạng di động/mất gói, nơi client chỉ cần bản mới nhất và phiên kết nối sống đủ lâu để chi phí setup không đáng kể.
- **Khi nào nên giữ WebSocket:** Kết nối vòng đời ngắn nhạy với đuôi trễ setup, ứng dụng bắt buộc thứ tự tuần tự tuyệt đối giữa mọi thông điệp, mạng/proxy chặn UDP hoặc ưu tiên tối giản lưu lượng gói tin và vận hành.

## 5. Giới hạn phép đo

- Đo trên một máy duy nhất qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập 2%, không mô phỏng burst loss hay tắc nghẽn router thật; lập lịch OS và cơ chế gom gói trên loopback khác mạng WAN). Các lượt chạy lần lượt trong cùng container nên Linux có thể giữ một số trạng thái TCP giữa các lượt WS.
- Chỉ kiểm tra 1 client Chromium với tải cố định 100 byte / 10 ms; chưa cô lập riêng tác động của QUIC, số stream hay thư viện Go/Chromium; không đo WebTransport datagrams (unreliable), SSE hay nhiều client đồng thời — thay đổi kích thước tải, tỷ lệ mất gói hoặc mạng hai chiều đều có thể làm thay đổi kết quả.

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
