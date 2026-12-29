https://github.com/tinphan247/2026-AWAD-Seminar

# WebTransport (HTTP/3) vs WebSocket (TCP) khi mạng mất gói

**Seminar D3 · CSC13114 (CQ2023/3) · Nhóm `23120372 · 23120398 · 23120399`**

## 1. Câu hỏi nghiên cứu

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

Tình huống đặt ra là ứng dụng gửi cập nhật trạng thái độc lập ở tần số 100 Hz, trong đó server có thể dùng ngay bản cập nhật mới nhất dù một bản trước đó chưa tới. Ngưỡng **150 ms** là quy ước của thí nghiệm.

## 2. Thiết lập, Baseline và Thay đổi

- **Máy & môi trường đo chính ([`manifest.json`](results/2026-12-28T162841Z-main-01/manifest.json)):** AMD Ryzen 7 8845H (16 luồng), Docker Desktop cấp 16 CPU logic và 13,6 GiB RAM cho Linux (không giới hạn riêng cho container), kernel `6.6.87.2-microsoft-standard-WSL2`, máy chạy bằng pin lúc đo. Pilot hạ tầng ở mục 3 chạy trên máy khác ([`docs/tin-method.md`](docs/tin-method.md)).
- **Phiên bản phần mềm đã khóa ([`Dockerfile`](Dockerfile), [`server/go.mod`](server/go.mod)):** Go `1.24.6` (`golang:1.24.6-bookworm` ghim digest), `coder/websocket v1.8.14`, `quic-go v0.53.0`, `webtransport-go v0.9.0`, Playwright `1.54.2` (`mcr.microsoft.com/playwright:v1.54.2-noble` ghim digest), Chromium `139.0.7258.5`, Node.js `v22.18.0`, `iproute2 6.1.0`.
- **Dữ liệu & mạng giả lập ([`infra/netem`](infra/netem)):** 1.000 buffer cố định 100 byte (4 byte ID `0..999` big-endian + 96 byte `(id + j) mod 256`, SHA-256 = `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf`), phát theo lịch tuyệt đối mỗi 10 ms, chốt nhận sau 5.000 ms. Trên `lo` của container, `prio` + `flower` lọc IPv4 theo **cổng đích `4443`** cho cả `tcp` và `udp` vào nhánh `netem delay 100ms loss random 2%`; chiều trả về và cổng `8443` (`/clock-stream`) đi thẳng.

| Thành phần | WebSocket (WS · Baseline) | WebTransport (WT · Thay đổi) |
|---|---|---|
| Kết nối mỗi lượt | 1 kết nối WSS / TCP (HTTP/1.1 Upgrade) | 1 phiên WebTransport qua HTTP/3 / QUIC |
| Đơn vị gửi | 1 binary message / ID, tắt nén (`CompressionDisabled`) | 1 unidirectional stream mới / ID (`MaxIncomingUniStreams: 1024`) |
| Mốc bắt đầu đo độ trễ | Ngay trước `socket.send(payload)` | Ngay trước `session.createUnidirectionalStream()` |
| Mốc sẵn sàng (kết thúc setup) | Sự kiện `open` (setup tính từ trước constructor) | Promise `session.ready` hoàn tất (setup tính từ trước constructor) |

- **Điều kiện giữ cố định & quy trình một lượt:** Cùng máy, cùng container và binary server Go (ghi `recv_ms` ngay sau `io.ReadFull` 100 byte). Mỗi lượt bật `netem`, khởi động server và Chromium headless mới (profile sạch, chứng chỉ ECDSA cục bộ, TLS 1.3), lấy 20 mẫu đồng hồ qua `/clock-stream` (`r ≤ 4 ms`, lệch 2 offset `≤ 2 ms`), mở kết nối, sau 100 ms phát ID `i` tại `t0 + 10 × i` ms không chờ tin trước, chốt sau 5 s rồi lấy thêm 20 mẫu đồng hồ. Độ trễ một chiều `= recv_ms − (send_ms + offset)` ([ví dụ từng bước](docs/message-trace.md)). Lỗi đo làm dừng loạt, giữ log và chạy lại toàn bộ; tin chậm/thiếu là kết quả và được giữ.
- **Lệnh tái lập:** `docker compose run --build --rm measure` (chi tiết xem [`README.md`](README.md)).

## 3. Kết quả đo

- **Kiểm tra hạ tầng:** Khi chỉ bật 100 ms delay (0% loss), cả pilot [`results/server-pilot-UYd5b0/`](results/server-pilot-UYd5b0/) (`+100,07 ms` WS, `+100,34 ms` WT) và kiểm tra trước loạt chính (`checks/summary.json`: `+100,24 ms` WS, `+99,70 ms` WT) đều đạt chuẩn 90–110 ms; vòng đời `SIGTERM`/`O_EXCL`/`d3-netem off` hoạt động đúng.
- **Loạt bị dừng trước đó ([`2026-12-28T162327Z-main-01`](results/2026-12-28T162327Z-main-01/)):** Dừng ở cặp 5 do Chromium rớt kết nối khởi động; nhóm sửa (`c384d58`) và đo lại toàn bộ (4 cặp đã xong có p95 WS `199–209 ms`, WT `105–106 ms`, không gộp vào bảng).
- **Phiên đo chính (6 cặp):** [`results/2026-12-28T162841Z-main-01/`](results/2026-12-28T162841Z-main-01/), commit `966c6ba`, **6/6 cặp hợp lệ**, không có lỗi đo (`1.000/1.000` ID hợp lệ ở cả 12 lượt, `1.000` `stream_id` riêng mỗi lượt WT, `p95` trễ lịch gửi `< 1,5 ms`, lệch đồng hồ `< 0,2 ms`):

| Chỉ số | WS · Median [min, max] | WT · Median [min, max] | Δ = WT − WS · Median [min, max] | Đơn vị Δ |
|---|---:|---:|---:|---|
| **Độ trễ p95** | **206,57** [200,24; 220,17] | **104,13** [103,98; 104,93] | **−102,33** [−115,23; −96,08] | ms |
| Đến muộn (> 150 ms) | **15,55** [11,80; 21,50] | **3,75** [2,60; 4,20] | **−11,65** [−17,30; −8,50] | điểm % (pp) |
| Chưa nhận hợp lệ | 0,00 [0,00; 0,00] | 0,00 [0,00; 0,00] | 0,00 [0,00; 0,00] | điểm % (pp) |
| **Lỡ deadline (muộn + chưa nhận)** | **15,55** [11,80; 21,50] | **3,75** [2,60; 4,20] | **−11,65** [−17,30; −8,50] | điểm % (pp) |
| **Thời gian mở kết nối (setup)** | **306,50** [305,80; 313,20] | **207,60** [207,00; 417,30] | **−98,55** [−101,00; +104,10] | ms |

- **Kiểm tra độc lập:** A đối chiếu tính tay cặp 1 từ timestamp gốc ([`docs/tin-log-audit.md`](docs/tin-log-audit.md)) khớp `runs.csv` và `summary.json` tới `< 1e-8 ms`. C chạy `node analyzer/cli.mjs results/2026-12-28T162841Z-main-01 --strict --no-write` khớp 100% (`EXIT=0`) và **clone sạch** commit `8b82f3e` chạy lại trên máy thứ hai (Ryzen 5 5600H, 12 CPUs; log gốc lưu riêng tại [`docs/tung-repro-audit.md`](docs/tung-repro-audit.md), phiên `2026-12-29T075122Z-main-01`, `EXIT=0`, `6/6` cặp): **median `Δ p95` (`−96,63 ms`) và `Δ đến muộn` (`−9,90 pp`) đều nằm trong khoảng báo cáo**, còn đầu mút max (`−76,31 ms`; `−3,40 pp`) và `Δ setup` (`−250,95 [−560,50; −100,20] ms`, do WS setup cặp 4–6 lên `629–765 ms`) mở rộng ngoài khoảng gốc (ngẫu nhiên mất gói 2% và khác phần cứng là các yếu tố có thể góp phần; hai lần chạy chưa tách riêng nguyên nhân).

## 4. Đánh đổi và Khuyến nghị

- **Phát hiện chính:** Với mất gói 2% và trễ 100 ms một chiều, **trung vị hiệu từng cặp `Δ` giảm 102,33 ms ở p95** (hai trung vị riêng: WS `206,57 ms`, WT `104,13 ms`) và **giảm 11,65 điểm % ở tỷ lệ đến sau 150 ms** (hai trung vị riêng: WS `15,55%`, WT `3,75%`), phù hợp với cơ chế QUIC stream độc lập tránh TCP Head-of-Line blocking. Về **thời gian mở kết nối (setup)**, WT nhanh hơn ở 5/6 cặp (**trung vị `Δ = −98,55 ms`**, khoảng `−101,00` đến `−94,50 ms`), **nhưng chậm hơn `+104,10 ms` ở cặp 2** (`417,30 ms` vs `313,20 ms`, phù hợp với giả thuyết mất gói lúc handshake QUIC/UDP; `network.txt` chỉ ghi tổng bộ đếm nên không tách riêng gói bắt tay). Phép đo không cho thấy WT luôn mở nhanh hơn hay luôn chậm hơn.
- **Chi phí phải trả:** (1) Tỷ số hai trung vị bộ đếm `Sent` của `netem` cao hơn **~3,94×** ở WT (`2.994` vs `760` pkt; khoảng `2.986–2.997` vs `672–832` pkt; chưa cô lập phần do mở từng stream riêng vs cơ chế gom gói TCP); (2) phải cấu hình ngân sách stream phía server (`MaxIncomingUniStreams: 1024`); (3) hạ tầng UDP/HTTP/3 phức tạp hơn và tường lửa/proxy doanh nghiệp có thể chặn UDP; (4) đuôi trễ setup có thể tăng đột biến như ở cặp 2.
- **Khi nào nên dùng WebTransport:** Tải cập nhật độc lập tần số cao (server chỉ cần bản mới nhất) trên mạng có độ trễ và mất gói tương tự điều kiện đã đo, khi hạ tầng mở UDP/HTTP/3; nên đo thêm setup trên workload thực tế nếu phiên ngắn vì cặp 2 cho thấy WT vẫn có thể mở chậm hơn WS.
- **Khi nào nên giữ WebSocket:** Kết nối ngắn nhạy với đuôi trễ setup, ứng dụng cần thứ tự tuần tự tuyệt đối giữa mọi thông điệp, mạng/proxy hạn chế UDP, hoặc khi ưu tiên tối giản lưu lượng gói tin và vận hành.

## 5. Giới hạn phép đo

- Đo trên một máy qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập 2%, không mô phỏng burst loss hay tắc nghẽn WAN thật; tải nền có thể làm lệch lịch gửi như lượt lỗi `server-pilot-kVLuMV`). Các lượt chạy lần lượt trong cùng container nên Linux có thể nhớ một số thông số TCP giữa các lượt WS (chưa đo riêng ảnh hưởng này).
- Chỉ đo 1 client Chromium với tải 100 byte / 10 ms; chưa cô lập riêng QUIC, số stream hay thư viện Go/Chromium; chưa đo mạng di động thật, kết nối ngắn, WT datagrams, SSE hay nhiều client đồng thời — thay đổi các yếu tố này đều có thể làm thay đổi kết quả.

## 6. Tài liệu tham khảo

- [WHATWG WebSockets](https://websockets.spec.whatwg.org/) và [W3C WebTransport](https://www.w3.org/TR/webtransport/) (đọc 18/12/2026). [W3C High Resolution Time L3](https://www.w3.org/TR/hr-time-3/) (đọc 17/12/2026).
- [`tc-netem(8)`](https://man7.org/linux/man-pages/man8/tc-netem.8.html) (đọc 18/12/2026). [Go `time`](https://pkg.go.dev/time) (đọc 17/12/2026). [Go 1.24.6](https://go.dev/doc/devel/release#go1.24.minor), [Node.js v22.18.0](https://nodejs.org/en/blog/release/v22.18.0) và [iproute2 6.1.0 trong kho phát hành Kernel.org](https://www.kernel.org/pub/linux/utils/net/iproute2/) (đọc 29/12/2026).
- [`coder/websocket v1.8.14`](https://pkg.go.dev/github.com/coder/websocket@v1.8.14), [`quic-go v0.53.0`](https://github.com/quic-go/quic-go/blob/v0.53.0/interface.go) và [`webtransport-go v0.9.0`](https://github.com/quic-go/webtransport-go/blob/v0.9.0/server.go) (đọc 18/12/2026). [Playwright v1.54.2 kèm Chromium 139.0.7258.5](https://github.com/microsoft/playwright/releases/tag/v1.54.2) (đối chiếu phiên bản 29/12/2026).
