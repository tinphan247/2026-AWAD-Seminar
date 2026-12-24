# D3 · Đặc tả phép đo WebTransport và WebSocket

**Nhóm 23120372 · 23120398 · 23120399** | AWAD CQ2023/3 | 17/12/2026

Đây là thiết kế trước khi đo. Tên lệnh, cấu trúc log và giao diện bên dưới là mục tiêu triển khai. Nhóm sẽ kiểm chứng môi trường bằng một lượt thử cho mỗi giao thức trước khi chốt phiên bản phần mềm. Xem [kế hoạch và phân công](PLAN.md).

## 1. Câu hỏi và phạm vi kết luận

Giữ nguyên câu đã đăng ký trên sheet D3.

> When one Chromium client sends the same fixed stream of 1,000 messages (100 bytes each, one every 10 ms) to a server on the same machine, with tc netem adding 100 ms delay and 2% packet loss, how much does WebTransport (one QUIC stream per message) lower p95 message latency (ms) and the share of messages arriving later than 150 ms (%) compared with WebSocket (TCP), and how much connection setup time (ms) does it add?

Một ứng dụng gửi cập nhật độc lập 100 lần/giây. Server có thể dùng ngay bản cập nhật mới dù một bản trước đó chưa tới. Nhóm cần quyết định việc chuyển từ WebSocket sang WebTransport có đáng làm trong tình huống này hay không.

- **Kết quả chính** là chênh lệch p95 độ trễ một chiều ở tầng ứng dụng, tính bằng ms.
- **Kết quả đi kèm** là tỷ lệ đến sau 150 ms, tỷ lệ lỡ hạn trên toàn bộ tải gửi và thời gian mở kết nối. Mốc 150 ms là quy ước của thí nghiệm.
- **Giả thuyết** là việc nhận các stream độc lập có thể giảm số message phải đợi khi mất gói. Cả ba chỉ số đều có thể tăng, giảm hoặc gần như giữ nguyên.
- Phép đo so sánh hai cấu hình hoàn chỉnh. Kết luận giới hạn ở client, server, mạng và tải đã thử. Thiết kế này chưa cô lập riêng tác động của QUIC, số stream hoặc thư viện. SSE, datagram và nhiều client nằm ngoài câu đã đăng ký.

## 2. Hai cấu hình cần xây dựng

| Thành phần | WebSocket (WS) · baseline | WebTransport (WT) · thay đổi |
|---|---|---|
| Kết nối mỗi lượt | Một kết nối WSS trên TCP, HTTP/1.1 Upgrade | Một session WebTransport qua HTTP/3 trên QUIC |
| Đơn vị gửi | Một binary message cho mỗi ID, tắt nén | Một stream đơn hướng mới cho mỗi ID, ghi một payload rồi đóng phía ghi |
| Mốc bắt đầu gửi | Ngay trước `socket.send(payload)` | Ngay trước `session.createUnidirectionalStream()`, gồm cả thời gian chờ mở stream |
| Mốc sẵn sàng | Callback `open` | Khi `session.ready` hoàn tất thành công |
| Server | Đọc từng binary message | Nhận stream liên tục, đọc từng stream đồng thời để một stream chậm không chặn vòng accept |

**Giữ cố định** cùng máy, Chromium và chế độ headless, một trang gửi, cùng binary server có hàm ghi nhận dùng chung, chứng chỉ, TLS 1.3, tập byte, lịch gửi, chiều mạng, cách ghi thời gian và thời hạn chờ. Chạy từng cấu hình lần lượt. Mỗi lượt dùng một tiến trình server mới để có log và gốc đồng hồ riêng. Khởi động server trước mốc bắt đầu đo setup. Kiểm tra giao thức thực tế trong log server.

**Tải gửi** gồm 1.000 buffer tạo sẵn, ID từ 0 đến 999. Mỗi buffer đúng 100 byte gồm 4 byte ID unsigned big-endian và 96 byte còn lại có giá trị `(id + j) mod 256` với `j = 0..95`. Timestamps và mã lượt nằm ở log riêng. Ghi SHA-256 của 1.000 buffer nối theo ID để kiểm tra hai bên dùng cùng dữ liệu. Kích thước này tính ở tầng ứng dụng.

## 3. Môi trường và đường truyền

Phương án triển khai ban đầu là một container Linux riêng chạy Node.js + Playwright điều khiển Chromium, một server Go dùng `coder/websocket` và `quic-go/webtransport-go`, cùng `iproute2`. Docker Compose gắn thư mục `results/` ra máy chạy. Chỉ cấp thêm `NET_ADMIN` trong mạng riêng của container. Chạy trên máy của nhóm. Nếu kernel của Docker Desktop thiếu hỗ trợ, dùng cùng cấu hình trên Linux hoặc VM Linux có `netem`.

```text
Chromium ── TCP đến 127.0.0.1:4443 ─┐                     ┌─ WS  ┐
                                     ├─ netem 100 ms, 2% ──┤      ├─ Go ghi t_recv
Chromium ── UDP đến 127.0.0.1:4443 ─┘                     └─ WT  ┘
Chromium ── trang client và kiểm tra đồng hồ ở cổng 8443 ──────── Go
Server   ── chiều trả về cổng tạm của Chromium ─────────────────── Chromium
```

1. Sinh chứng chỉ cục bộ có SAN phù hợp, thiết lập tin cậy trong môi trường thử cho cả hai giao thức. Chỉ cho phép origin của trang đo. Tách cổng trang điều khiển khỏi cổng dữ liệu để tải trang và hiệu chỉnh đồng hồ diễn ra ngoài đường giả lập. Giữ khóa riêng ngoài Git và ZIP.
2. Trên `lo` của container, dùng `prio` với nhánh mặc định đi thẳng. Lọc IPv4 bằng `flower` theo TCP hoặc UDP có **cổng đích 4443**, đưa cả hai vào cùng nhánh `netem delay 100ms loss random 2%`. Áp dụng từ trước khi mở kết nối đến hết thời gian chờ. Chiều về và cổng 8443 đi thẳng. Đây là lựa chọn **thêm 100 ms và mất gói ngẫu nhiên 2% ở chiều client → server**.
3. Lưu cấu hình, bộ đếm `tc -s qdisc show dev lo` và `tc -s filter show dev lo parent 1:` trước và sau từng lượt, dùng handle gốc `1:`. Kiểm tra bộ đếm nhánh netem tăng khi chạy riêng WS và WT. Ghi số drop thực tế. Tỷ lệ mất gói cấu hình và tỷ lệ message chưa nhận là hai đại lượng khác nhau.
4. Chạy kiểm tra riêng trước loạt chính. Với từng giao thức, gửi 100 message khi tắt netem và 100 khi chỉ thêm 100 ms, mất gói 0%. Median độ trễ một chiều phải tăng 90–110 ms. Kiểm tra cổng điều khiển vẫn nhanh và gói trả về đi nhánh mặc định. Nếu sai, dừng để kiểm tra bộ lọc, đồng hồ và tải máy. Lưu log kiểm tra riêng, sau đó bật cấu hình chính và xác nhận lại.
5. Dọn bộ lọc khi thoát, kể cả khi có lỗi. Mọi thao tác `tc` chỉ nằm trong container chạy thử. Ghi giới hạn do lập lịch hệ điều hành, gom gói trên loopback và vị trí đặt netem khi diễn giải kết quả.

## 4. Quy trình một lượt

### 4.1. Đồng hồ và setup

Mỗi lượt khởi động tiến trình Chromium mới, profile tạm mới. Server đã sẵn sàng và trang điều khiển đã tải xong. Dùng `performance.now()` trên cùng trang và thời gian Go `time.Since(origin)` quy về ms với một `origin` cố định cho toàn tiến trình. Hiệu chỉnh hai gốc thời gian trước và sau lượt qua cổng 8443.

- Mỗi đợt lấy 20 mẫu liên tiếp, tắt cache. Một mẫu gồm thời điểm client gửi `c0`, server nhận `s1`, server trả lời `s2`, client nhận `c3`.
- Tính `r = (c3 - c0) - (s2 - s1)` và `offset = ((s1 - c0) + (s2 - c3)) / 2`. Dùng mẫu có `r` không âm nhỏ nhất của mỗi đợt. Lưu đủ các mẫu để kiểm toán.
- Dùng trung bình hai offset để đổi giờ client sang giờ server. Hai mẫu chọn phải có `r ≤ 4 ms` và hai offset lệch nhau tối đa 2 ms. Đây là ngưỡng kiểm soát của nhóm. Khi vượt ngưỡng, đánh dấu lỗi đo và giữ log. Báo độ bất định khi kết quả sát 150 ms hoặc chênh lệch nhỏ.
- Ghi `t_open` ngay trước constructor, `t_ready` tại mốc sẵn sàng ở bảng trên. **Setup = t_ready − t_open** trên đồng hồ client. Giới hạn chờ 15 giây. Ghi riêng mọi lần mở thất bại và tỷ lệ thành công. Chỉ lượt mở thành công có thời gian setup quan sát được.

### 4.2. Phát và nhận

1. Đặt `t0 = t_ready + 100 ms`. ID `i` có lịch `t_due = t0 + 10 × i ms`. Hẹn theo lịch tuyệt đối để tránh tích lũy độ trễ của timer. Ghi `t_send` thực tế lúc bắt đầu thao tác gửi. Nếu trễ lịch, tiếp tục theo thứ tự ID và ghi mức trễ.
2. WT mở stream, ghi và đóng bất đồng bộ theo từng ID. Cấu hình server cố định giới hạn 1.024 stream đơn hướng đến cho mỗi kết nối, đủ cho 1.000 ID và các stream điều khiển HTTP/3. Bộ lập lịch tiếp tục phát ID sau đúng lịch, kể cả khi thao tác trước còn đang chờ. Ghi lỗi, số thao tác còn chờ và `bufferedAmount` của WS để giải thích nghẽn. Tránh in log từng message, vẽ biểu đồ hoặc ghi file đồng bộ trong vòng gửi.
3. Server ghi `t_recv` ngay khi ứng dụng đọc đủ 100 byte, trước kiểm tra nội dung và trước ghi log. Với WT, ghép các lần đọc thiếu và kiểm tra kết thúc stream để phát hiện byte thừa. Dùng ID để ghép hai log dù thứ tự tới thay đổi. Chỉ lần nhận hợp lệ đầu tiên được tính. Ghi riêng bản trùng, sai kích thước, sai nội dung và ID lạ.
4. Giữ kết nối đến **5.000 ms sau lần bắt đầu gửi cuối**. Đổi mốc này sang giờ server bằng cùng offset. Chốt dữ liệu theo timestamp, ghi riêng dữ liệu sau mốc. Hoàn tất hiệu chỉnh, lưu log rồi đóng tài nguyên. Nếu kết nối rớt, lưu trạng thái từng ID và lý do. Phân biệt lỗi gửi với message đã gửi nhưng chưa nhận.
5. Báo p95 của `t_send − t_due` và khoảng thời gian từ ID đầu tới ID cuối, mục tiêu 9.990 ms. Nếu p95 trễ lịch vượt 5 ms, gắn cờ để kiểm tra. Giữ các lượt chậm do chính giao thức trong kết quả. Nếu bộ phát sai tải do lỗi chương trình, sửa rồi chạy lại cả loạt và giữ lịch sử.

## 5. Từ log đến con số

Sau khi kết nối mở thành công, gọi `N = 1000`, `R` là số ID hợp lệ nhận trước hoặc đúng mốc chốt, `L` là số trong `R` có độ trễ **lớn hơn** 150 ms, `M = N − R`. Nhóm dùng cùng mẫu số 1.000 để mọi tỷ lệ message phản ánh tải dự kiến. Tính trên số gốc, chỉ làm tròn khi hiển thị.

| Chỉ số mỗi lượt | Công thức và cách đọc |
|---|---|
| Độ trễ một chiều (ms) | `t_recv − (t_send + offset)`. Bao gồm chờ cấp stream. Trễ của timer được báo riêng. |
| **p95 (ms)** | Sắp tăng dần các độ trễ của `R` ID, lấy phần tử thứ `ceil(0,95 × R)`, đếm từ 1. Nếu `R = 0`, để trống và nêu lý do. |
| Đến muộn (%) · câu D3 | `100 × L / N`. Đúng 150 ms vẫn kịp hạn. |
| Chưa nhận hợp lệ (%) | `100 × M / N`. Kèm số lỗi gửi và số chưa nhận dù thao tác gửi đã bắt đầu. |
| **Lỡ deadline (%)** | `100 × (L + M) / N`. Đọc cùng p95 để phát hiện trường hợp p95 thấp vì thiếu mẫu chậm. |
| Setup (ms) | Một giá trị mỗi kết nối thành công, theo mục 4.1. |

**Ví dụ kiểm thử, số giả lập.** Trong 1.000 ID có 950 kịp hạn, 40 muộn, 10 chưa nhận. Kết quả phải là 4% đến muộn, 1% chưa nhận, 5% lỡ deadline và p95 lấy phần tử thứ 941 trong 990 độ trễ. Tổng ba nhóm luôn bằng 1.000.

### So sánh giữa các lượt

- Một lệnh chạy **6 cặp**, mỗi cặp một WS và một WT trên cùng máy. Cặp lẻ chạy WS trước, cặp chẵn chạy WT trước. Tổng cộng 12 lượt chính, cân bằng thứ tự và vượt mức tối thiểu 5 lượt mỗi bên. Lưu thứ tự và cấu hình mạng của từng lượt. Mất gói ngẫu nhiên có thể tác động lên các ID khác nhau.
- Mỗi chỉ số có một dòng cho từng cấu hình và một dòng chênh lệch. Tính **Δ = WT − WS trong từng cặp** rồi báo median và khoảng **[min, max]** của các giá trị từng lượt và của các Δ. Median của số mẫu chẵn bằng trung bình hai giá trị giữa. Chênh lệch thời gian dùng ms, chênh lệch tỷ lệ dùng **điểm phần trăm**. Δ âm nghĩa là WT cho giá trị thấp hơn.
- Tính p95 từng lượt trước, giữ riêng kết quả từng cặp. Ghi số mẫu hợp lệ cho từng chỉ số. Nếu lỗi mở kết nối hoặc thiếu p95 làm số cặp đủ số liệu dưới 5, bổ sung trọn cặp theo thứ tự luân phiên, tối đa 10 cặp tất cả. Báo mọi thất bại. Nếu vẫn thiếu, nêu giới hạn và nguyên nhân trước khi kết luận.
- Với lỗi đo như đồng hồ sai, bộ lọc sai hoặc log hỏng, dừng loạt, lưu nguyên dữ liệu và lý do, sửa rồi chạy lại từ đầu với mã phiên mới. Tuyệt đối tránh chọn lượt theo độ đẹp của kết quả.

| Tình huống | Ghi vào bảng như thế nào? |
|---|---|
| Setup thất bại | Tính vào tổng lần thử mở kết nối. Để trống setup, p95 và tỷ lệ message của lượt đó. Giữ kết quả của bên mở thành công. |
| Kết nối rớt sau khi mở | Giữ setup, tiếp tục lịch ghi trạng thái ID đến cuối, tính các ID chưa gửi được vào M và báo riêng số này. Gắn cờ lượt bị gián đoạn. |
| Đã mở nhưng không nhận được ID hợp lệ nào | Báo 100% lỡ hạn, p95 trống. |
| Chỉ một bên có giá trị cho chỉ số đang xét | Giữ số của bên đó trong thống kê riêng. Bỏ trống Δ của chỉ số ấy trong cặp này. |
| p95 cao, WT chậm hơn, hoặc mất gói thực tế khác 2% | Giữ lượt và báo giá trị quan sát được khi các kiểm tra đo đạt yêu cầu. |

## 6. Lệnh, dữ liệu và trang demo

Sau khi clone và làm theo README, lệnh chính dự kiến là `docker compose run --build --rm measure`. Lệnh tự kiểm tra môi trường, chạy kiểm tra mạng, đo, in bảng từng cặp và bảng tổng hợp, ghi thư mục mới. Thiếu hỗ trợ kernel, lỗi đồng hồ hoặc dữ liệu không đủ phải hiện lý do và trả mã lỗi. Các lần chạy sau giữ nguyên dữ liệu cũ.

```text
results/<batch-id>/
  manifest.json             máy, kernel, phiên bản, commit, tham số và thứ tự
  checks/                   log kiểm tra mạng và kiểm tra môi trường
  pair-01/ws/               cùng cấu trúc cho wt và các cặp tiếp theo
    run.json                mốc mở, sẵn sàng, mốc chốt, trạng thái và lỗi
    clock.json              các mẫu đồng hồ trước và sau
    network.txt             cấu hình và bộ đếm tc trước và sau
    client.jsonl            id, due_ms, send_ms, trạng thái gửi, lỗi
    server.jsonl            id, recv_ms, bytes, hợp lệ, lỗi, stream_id nếu có
  runs.csv                  mỗi lượt một dòng với số đếm, chỉ số, cờ chất lượng
  summary.json              median, min, max, Δ từng cặp, số mẫu và đường dẫn log
```

Mỗi `batch-id` là duy nhất. Trong mỗi lượt tạo đủ 1.000 bản ghi client theo ID kể cả khi bị gián đoạn, dùng `null` cho mốc chưa có. Tách dữ liệu kiểm thử, pilot và số liệu chính bằng trường `kind`. Chỉ định rõ phiên được báo cáo trong README. Bộ tổng hợp phải tính lại được bảng từ log gốc khi tắt trình duyệt và server.

**Trang demo tùy chọn** đọc bản xuất tĩnh từ cùng bộ tổng hợp. Mặc định hiển thị bảng WS, WT và Δ với đơn vị, khoảng dao động, số lượt. Chọn một cặp để xem hai biểu đồ cùng thang trục, trục X là ID, Y là ms, đường ngang 150 ms. Đánh dấu riêng ID thiếu. Ghi rõ đây là phát lại log, hiện mã phiên và cặp đang xem. Nếu thiếu thời gian, dùng bảng và log thật trong video.

## 7. Nghiệm thu trước khi viết kết luận

- [ ] Lượt thử chứng minh Chromium mở đúng hai giao thức, WT có một stream riêng cho mỗi ID. Cùng hash dữ liệu, 1.000 ID, đủ 100 byte, đúng lịch dự kiến.
- [ ] Mỗi giao thức vượt kiểm tra mạng và hiệu chỉnh. Có bằng chứng bộ đếm, cấu hình đúng chiều, số mất gói quan sát được và độ trễ khi bật/tắt delay.
- [ ] Kiểm thử các biên 149,99 / 150 / 150,01 ms, ID trùng, đảo thứ tự, nhận sau mốc, thiếu toàn bộ, lỗi setup, p95 và dấu Δ. Ví dụ mục 5 cho kết quả đúng.
- [ ] Một thành viên khác clone sạch, dùng README chạy một lệnh và tính lại kết quả từ log. Đối chiếu spread công bố, ghi và điều tra chênh lệch nếu có.
- [ ] Mỗi số trên báo cáo, slide và demo truy được về phiên, cặp và trường log. Nêu trường hợp nên dùng, khi nên giữ WS, chi phí setup, giới hạn, kết quả trái giả thuyết nếu có.

## 8. Căn cứ và tài liệu triển khai

Brief của môn, mục 2–3 và rubric trang 6–8, quy định baseline, một lệnh, ít nhất 5 lượt, median, độ phân tán và khả năng truy log. Các lựa chọn về công cụ, 6 cặp, chiều mạng, mốc chờ và ngưỡng kiểm tra là quy ước thiết kế của nhóm.

Nguồn kỹ thuật đã đối chiếu ngày 17/12/2026. Khi triển khai, ghi đúng phiên bản thực chạy, kiểm lại release notes tương ứng và dẫn nguồn kèm ngày đọc trong REPORT.md.

- API và các mốc đo theo [WHATWG WebSockets](https://websockets.spec.whatwg.org/), [W3C WebTransport](https://www.w3.org/TR/webtransport/), [W3C High Resolution Time](https://www.w3.org/TR/hr-time-3/) và [Go time](https://pkg.go.dev/time).
- Cấu hình mạng theo tài liệu iproute2 cho [netem](https://man7.org/linux/man-pages/man8/tc-netem.8.html), [prio](https://man7.org/linux/man-pages/man8/tc-prio.8.html) và [flower](https://man7.org/linux/man-pages/man8/tc-flower.8.html).
- Môi trường chạy theo [Docker Compose run](https://docs.docker.com/reference/cli/docker/compose/run/), [Docker capabilities](https://docs.docker.com/engine/containers/run/) và [Playwright Chromium](https://playwright.dev/docs/browsers).
- API server tham khảo [coder/websocket](https://pkg.go.dev/github.com/coder/websocket) và [quic-go/webtransport-go](https://pkg.go.dev/github.com/quic-go/webtransport-go).
