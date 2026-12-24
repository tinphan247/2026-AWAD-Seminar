[Kho mã nguồn seminar D3](https://github.com/tinphan247/2026-AWAD-Seminar)

# WebTransport và WebSocket trên mạng mất gói

**Phần phương pháp của Tín để tích hợp vào báo cáo nhóm sau khi chốt loạt đo chính.** Khi gửi 1.000 thông điệp độc lập từ Chromium đến server cùng máy, mỗi thông điệp 100 byte cách nhau 10 ms, việc thay WSS bằng WebTransport một stream/thông điệp thay đổi p95 độ trễ, tỷ lệ đến sau 150 ms và thời gian mở kết nối bao nhiêu?

## Môi trường và hai cấu hình

Máy pilot dùng Intel Core i5-1145G7 (4 nhân, 8 luồng) với 16 GiB RAM danh định. Docker Desktop cấp 8 CPU logic và khoảng 7,6 GiB RAM cho Linux. Engine 29.9.3, Compose 5.7.1, kernel `6.6.87.2-microsoft-standard-WSL2`. Ghi lại môi trường của loạt chính nếu nhóm đổi máy.

Một container chạy Chromium và server Go. Cổng 4443 dùng TCP cho WSS/HTTP/1.1 và UDP cho WebTransport/HTTP/3. Cả hai dùng cùng chứng chỉ ECDSA sinh tại chỗ, TLS 1.3, cùng payload và cùng hàm ghi thời gian nhận. Go 1.24.6 chạy với các phiên bản thư viện đã khóa. Chromium dùng bản đi kèm Playwright 1.54.2. [Khóa dependency của server](../server/go.mod) · [Image dùng để build](../Dockerfile) · [Playwright 1.54.2](https://github.com/microsoft/playwright/releases/tag/v1.54.2)

Mỗi lượt WS dùng một kết nối với nén tắt. Mỗi lượt WT dùng một session, đọc đồng thời các stream đơn hướng và cấu hình giới hạn nhận 1.024 stream để chứa tải và các stream điều khiển. Server ghi nhận khi đọc đủ 100 byte, trước kiểm nội dung và trước khi chờ FIN. Thời gian mở chạy từ constructor đến sự kiện `open` hoặc khi `ready` hoàn tất. Nguồn đối chiếu ngày 18/12/2026 gồm [WebTransport Go v0.9.0](https://github.com/quic-go/webtransport-go/blob/v0.9.0/server.go), [quic-go v0.53.0](https://github.com/quic-go/quic-go/blob/v0.53.0/interface.go), [WHATWG WebSockets](https://websockets.spec.whatwg.org/) và [W3C WebTransport](https://www.w3.org/TR/webtransport/).

## Mạng, đồng hồ và giới hạn

Trên loopback riêng của container, bộ lọc phân loại theo cổng **đích** đưa TCP và UDP tới 4443 vào cùng nhánh netem. Trong cấu hình chính, nhánh này thêm 100 ms và đặt xác suất mất gói ngẫu nhiên 2%. Chiều trả về và cổng 8443 dùng đo đồng hồ đi thẳng. Pilot đối chiếu bộ đếm và độ tăng median khi chỉ thêm delay. [Cấu hình của nhóm](../infra/netem) · [Tài liệu netem, đọc 18/12/2026](https://man7.org/linux/man-pages/man8/tc-netem.8.html)

Client hiệu chỉnh đồng hồ với server trước và sau lượt. Phép tính p95 dùng các ID nhận hợp lệ, còn tỷ lệ muộn và tỷ lệ lỡ hạn dùng mẫu số 1.000. Mất gói ở tầng mạng, mất thông điệp và thông điệp đến sau hạn là các đại lượng khác nhau. Kết luận sẽ giới hạn ở một trình duyệt, tải cố định và mạng loopback một chiều. Lập lịch của máy, cách gom gói và thư viện server có thể ảnh hưởng kết quả. [Quy trình đo và định nghĩa chỉ số](../SPEC.md)

Một lượt WT ở mạng gốc có p95 trễ lịch gửi 86,8 ms khi tính lại từ `send_ms − due_ms`. Median một chiều là 13,54 ms, khiến chênh lệch khi chỉ bật delay còn 88,22 ms và pilot dừng theo ngưỡng 90–110 ms. Nhóm giữ log lỗi để theo dõi độ nhiễu của máy. [Log WT ở mạng gốc](../results/server-pilot-kVLuMV/off/wt/client.jsonl) · [Kết quả khi bật delay](../results/server-pilot-kVLuMV/delay/wt/run.json) · [Trạng thái pilot](../results/server-pilot-kVLuMV/status.json)

## Pilot hạ tầng đạt kiểm tra

Chromium 139.0.7258.5, Node 22.18.0 và iproute2 6.1.0 trong phiên `server-pilot-UYd5b0`. Các số dưới đây dùng để kiểm tra hạ tầng trước loạt đo chính. [Manifest](../results/server-pilot-UYd5b0/manifest.json) · [Trạng thái](../results/server-pilot-UYd5b0/status.json)

| Giao thức | Median mạng gốc (ms) | Median khi chỉ thêm 100 ms (ms) | Độ tăng (ms) | Nhận trước mốc chốt khi bật 2% loss | Chênh bộ đếm Sent / dropped của netem ở lượt có loss |
|---|---:|---:|---:|---:|---:|
| WebSocket | 0,60 | 100,68 | 100,07 | 1.000/1.000 | 773 / 15 |
| WebTransport | 2,19 | 102,54 | 100,34 | 1.000/1.000 | 3.000 / 71 |

Hai lượt có loss ghi cùng SHA-256 `815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf` và p95 trễ lịch gửi 4,2 ms. Server ghi 1.000 stream ID riêng biệt cho 1.000 thông điệp WT. Bảng lấy từ log `run.json`, `server.jsonl` và hiệu hai snapshot `network-before.txt` / `network-after.txt`. [Log WebSocket](../results/server-pilot-UYd5b0/loss/ws/) · [Log WebTransport](../results/server-pilot-UYd5b0/loss/wt/)

## Kiểm tra vòng đời trước loạt đo chính

Đã chạy trên Docker Desktop ngày 21/12/2026. Khi bật profile mất gói, HTTPS cổng điều khiển 8443 trả mẫu đồng hồ sau khi server sẵn sàng. Gửi SIGTERM làm server thoát với mã 0 và để lại `server.jsonl`. Gọi server lần hai với cùng đường dẫn trả lỗi `file exists`. Sau `d3-netem off`, `tc qdisc show dev lo` không còn nhánh netem. Pilot ở trên kiểm tra riêng việc ghi đủ payload vào log trong lượt thực gửi.

Lệnh dưới đây kiểm tra lại vòng đời bằng image đã build và container tạm. Chạy từ thư mục gốc bằng shell Bash hoặc Git Bash.

```sh
docker compose run --rm --no-deps measure sh -ec '
  dir=$(mktemp -d)
  d3-netem loss
  trap "d3-netem off" EXIT
  d3-server "$dir" & pid=$!
  curl --retry 5 --retry-connrefused -fsS \
    --cacert /tmp/d3-tls/cert.pem https://127.0.0.1:8443/clock
  kill -TERM "$pid"
  wait "$pid"
  test -f "$dir/server.jsonl"
  if d3-server "$dir"; then exit 1; fi
  d3-netem off
  qdisc=$(tc qdisc show dev lo)
  case "$qdisc" in *netem*) exit 1 ;; esac
  echo "PASS: control port, SIGTERM, log overwrite protection, netem cleanup"
'
```

Khi có bộ chạy 6 cặp, chạy lại preflight trên máy đo chính. Ghi CPU, RAM, kernel, phiên bản phần mềm và giới hạn container thực tế vào manifest của phiên. Sau khi B có log, đối chiếu timestamp và ID bằng [quy trình tính lại p95 và Δ](tin-log-audit.md). Khi có slide hoặc demo, dùng mã phiên và trường tương ứng trong bảng tổng hợp để xác nhận từng số.
