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

Nhóm đã hoàn thành thiết kế thí nghiệm. Mã chạy benchmark, hướng dẫn tái lập và kết quả thực đo đang chờ triển khai.

- [Đặc tả phép đo](SPEC.md) trình bày cách kiểm tra mạng giả lập, hiệu chỉnh đồng hồ, xử lý lượt lỗi và tính lại kết quả từ log.
- [Kế hoạch thực hiện](PLAN.md) ghi phân công, mốc kiểm chứng độc lập và tiêu chí hoàn thành bài seminar.
