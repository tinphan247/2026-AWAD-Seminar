# WebTransport và WebSocket khi mạng mất gói

**Seminar D3 · Advanced Web Application Development (CSC13114) · HCMUS · CQ2023/3**  
Nhóm **23120372 · 23120398 · 23120399**

Nếu một ứng dụng gửi bản cập nhật vị trí mỗi 10 ms, server có thể dùng ngay vị trí mới nhất dù một bản cập nhật trước đó vẫn đang trên đường truyền. Khi mạng mất gói, việc gửi mỗi bản cập nhật trên một QUIC stream riêng có giúp nhiều bản cập nhật đến kịp **150 ms** hơn? Thời gian mở kết nối thay đổi bao nhiêu?

Nhóm so sánh **WebSocket trên TCP** với **WebTransport trên HTTP/3**, tập trung vào độ trễ của những bản cập nhật đến chậm nhất. Ngưỡng 150 ms là quy ước của thí nghiệm.

## Câu hỏi nghiên cứu

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

## Thiết kế thí nghiệm

Mỗi lượt, một client Chromium gửi **1.000 thông điệp**, mỗi thông điệp **100 byte**, cách nhau **10 ms** theo lịch. Client và server chạy trên cùng một máy. Cả hai cấu hình dùng cùng dữ liệu, lịch gửi và điều kiện mạng.

| | WebSocket (WS) · Đối chứng | WebTransport (WT) · Thử nghiệm |
|---|---|---|
| Kết nối mỗi lượt | Một kết nối WSS trên TCP | Một phiên HTTP/3 trên QUIC |
| Cách gửi | Một thông điệp nhị phân cho mỗi bản cập nhật | Một stream đơn hướng mới cho mỗi bản cập nhật |
| Bắt đầu tính độ trễ | Ngay trước khi gọi `send()` | Ngay trước khi yêu cầu mở stream |
| Kết nối sẵn sàng | Sự kiện `open` | Promise `ready` hoàn tất thành công |

Nhóm dùng `tc netem` để thêm **100 ms độ trễ và 2% xác suất mất gói** theo chiều Chromium → server, kể cả khi mở kết nối. Chiều trả về giữ nguyên. Mỗi thông điệp có một ID để ghép thời điểm gửi và nhận ngay cả khi thứ tự đến thay đổi.

## Cách đọc kết quả

Độ trễ một chiều được tính từ lúc ứng dụng bắt đầu gửi đến khi server đọc đủ 100 byte, sau khi hiệu chỉnh chênh lệch đồng hồ hai phía. Với WebTransport, phép đo bao gồm thời gian chờ mở stream.

| Chỉ số | Cách tính trong một lượt |
|---|---|
| **Độ trễ p95 (ms)** | Sắp độ trễ của các thông điệp nhận hợp lệ từ thấp đến cao, lấy giá trị ở phân vị 95. |
| Tỷ lệ đến muộn (%) | Số thông điệp nhận được sau hơn 150 ms chia cho 1.000, nhân 100. |
| Tỷ lệ lỡ hạn (%) | Tính cả thông điệp đến muộn và thông điệp chưa nhận hợp lệ khi chốt dữ liệu, trên tổng số 1.000. |
| Thời gian mở kết nối (ms) | Từ lúc client bắt đầu mở kết nối mới đến lúc API báo sẵn sàng gửi. |

Nhóm chốt dữ liệu **5 giây sau lần bắt đầu gửi cuối cùng**. Thông điệp đến đúng 150 ms vẫn kịp hạn. Việc báo cả tỷ lệ lỡ hạn giúp người đọc đánh giá p95 khi một số thông điệp chưa tới server.

Nhóm dự kiến chạy **6 cặp đo**, mỗi cặp gồm một lượt WS và một lượt WT, luân phiên giao thức chạy trước. Mỗi chỉ số được tính riêng từng lượt rồi tổng hợp bằng trung vị và khoảng nhỏ nhất–lớn nhất. Chênh lệch trong mỗi cặp là **WT − WS**. Giá trị âm nghĩa là WT thấp hơn WS. Chênh lệch thời gian tính bằng ms, chênh lệch tỷ lệ tính bằng điểm phần trăm.

## Trạng thái và tài liệu

### Phiên được báo cáo

Số liệu chính lấy từ [`results/2026-12-28T162841Z-main-01/`](results/2026-12-28T162841Z-main-01/), gồm 6/6 cặp hợp lệ. [`summary.json`](results/2026-12-28T162841Z-main-01/summary.json) chứa bảng tổng hợp và [`runs.csv`](results/2026-12-28T162841Z-main-01/runs.csv) chứa từng lượt. Loạt [`2026-12-28T162327Z-main-01`](results/2026-12-28T162327Z-main-01/) dừng giữa chừng do lỗi khởi động Chromium và được giữ để đối chiếu. [Theo vết một thông điệp](docs/message-trace.md) giải thích cách đi từ log đến con số.

### Chạy loạt đo

Cần Git, Docker Engine chạy Linux containers (Docker Desktop trên Windows/macOS dùng được nếu kernel hỗ trợ `sch_prio`, `sch_netem`, `cls_flower`) và Docker Compose. Máy chạy không cần cài Go, Node.js hay Chromium. Commit mọi thay đổi trong mã đo trước khi chạy loạt chính để `git_dirty` trong `manifest.json` là `false`. Cắm sạc và đóng các ứng dụng nặng trước khi đo, rồi chạy từ thư mục gốc của repo

```sh
docker compose run --build --rm measure
```

Lệnh này kiểm tra độ trễ mạng, chạy 6 cặp WS/WT luân phiên thứ tự, in bảng từng cặp cùng bảng tổng hợp, và lưu toàn bộ log vào một thư mục mới `results/<thời-điểm-UTC>-main-NN/`. Sau khi image đã build, loạt đo mất khoảng 4–5 phút. Lần build đầu lâu hơn vì phải tải image Chromium. Nếu dưới 5 cặp đủ số liệu, lệnh tự thêm cặp, tối đa 10.

Để thử nhanh với một cặp trong khoảng một phút, chạy

```sh
docker compose run --build --rm measure node runner/cli.mjs --pilot
```

| Mã thoát | Ý nghĩa |
|---:|---|
| 0 | Đạt. Loạt chính có ít nhất 5 cặp đủ số liệu và không có lỗi đo |
| 1 | Lỗi đo hoặc thiếu số liệu. Lý do nằm trong `status.json` và trường `error` của `run.json` |
| 130 | Người chạy dừng bằng Ctrl+C |

**Khi lệnh báo lỗi**, giữ nguyên thư mục của phiên đó, xử lý nguyên nhân rồi chạy lại cả loạt. Mỗi lần chạy tạo thư mục riêng nên không ghi đè dữ liệu cũ.

- `clock_drift_exceeds_2ms`, `before_r_exceeds_4ms` hoặc độ trễ thêm vào nằm ngoài 90–110 ms thường do máy đang bận. Đóng ứng dụng nền rồi chạy lại.
- Lỗi từ `d3-netem` hoặc `tc` thường do kernel thiếu mô-đun mạng. Chuyển sang máy hoặc VM Linux có `netem`.

**Tính lại bảng từ log gốc** mà không cần Docker (Node.js 22 trở lên)

```sh
node analyzer/cli.mjs results/<mã-phiên> --strict --no-write
```

Cấu trúc thư mục và ý nghĩa từng trường nằm trong [quy ước log](docs/LOG_SCHEMA.md). Mã của bộ chạy nằm trong [runner/](runner/), kiểm thử bằng `node --test runner/test/*.test.mjs` trong Bash.

### Chạy pilot hạ tầng

Pilot này kiểm tra riêng server và mạng, độc lập với bộ chạy 6 cặp. Yêu cầu môi trường giống phần trên. Từ thư mục chứa `compose.yaml`, chạy

```sh
docker compose run --build --rm measure node checks/server-smoke.cjs
```

Pilot tạo một thư mục mới `results/server-pilot-*/`. Với mỗi giao thức, chương trình gửi 100 ID ở mạng gốc, 100 ID khi chỉ thêm delay, rồi 1.000 ID khi thêm cả delay và loss. Kiểm tra gồm tính toàn vẹn payload, số stream độc lập, chênh lệch median 90–110 ms giữa hai lượt đầu, và bộ đếm nhánh netem. Lỗi trả mã thoát khác 0. Để khoanh vùng lỗi TLS hoặc giao thức, có thể chạy cùng lệnh với đối số cuối `--transport-only`. Chế độ này chỉ kiểm tra mạng gốc. Log ghi `kind: pilot`.

### Giao diện tích hợp cho client và bộ tổng hợp

- Trong service `measure`, tạo thư mục mới cho từng lượt rồi chạy `d3-server <thư-mục-lượt>`. Chờ trang `https://127.0.0.1:8443/` sẵn sàng. Mở một WebSocket điều khiển tại `wss://127.0.0.1:8443/clock-stream`. Gửi `t` để nhận `{s1,s2}` theo ms trên đồng hồ đơn điệu của server. Ghi thời gian client trước khi gửi và ngay khi nhận, trước khi giải mã JSON. Dùng cùng kết nối điều khiển cho hai đợt hiệu chỉnh của lượt.
- Mở Chromium với SPKI đọc từ `/tmp/d3-tls/spki`. Dùng `wss://127.0.0.1:4443/ws` hoặc `https://127.0.0.1:4443/wt` từ trang điều khiển. WT nhận `serverCertificateHashes` là SHA-256 của `/tmp/d3-tls/cert.der`. Khóa TLS sinh riêng trong mỗi container.
- Điều phối mạng bằng `d3-netem off`, `delay` hoặc `loss` trước khi mở kết nối. Trong `network.txt` của lượt đo chính, lưu hai kết quả `d3-netem status` dưới các dòng `=== BEFORE ===` và `=== AFTER ===` để bộ phân tích tính chênh bộ đếm. Chốt nhận và hiệu chỉnh đồng hồ xong, đóng client, gửi SIGTERM đến server và chờ tiến trình thoát thành công trước khi đọc `server.jsonl`. Dùng `d3-netem off` khi dọn phiên đo.
- Mỗi dòng log gồm `id`, `recv_ms`, `bytes`, `valid`, `error`, `stream_id` và `protocol`. `error` là `null` hoặc mã lỗi. `stream_id` là số với WT và `null` với WS. Bộ tổng hợp ghép theo ID và chọn timestamp sớm nhất trong các lần nhận hợp lệ. Server từ chối dùng lại đường dẫn đã có `server.jsonl`.

- [Đặc tả phép đo](SPEC.md) trình bày cách kiểm tra mạng giả lập, hiệu chỉnh đồng hồ, xử lý lượt lỗi và tính lại kết quả từ log.
- [Kế hoạch thực hiện](PLAN.md) ghi phân công, mốc kiểm chứng độc lập và tiêu chí hoàn thành bài seminar.
- [Phương pháp và môi trường của Tín](docs/tin-method.md) và [nhật ký sử dụng AI](docs/tin-ai-log.md) cung cấp nội dung để nhóm tích hợp vào bài nộp.
- [Đối chiếu p95 và Δ từ log gốc](docs/tin-log-audit.md) ghi phép kiểm tra pilot và các bước dùng lại khi có loạt đo chính.
