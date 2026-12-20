# AI-LOG · Seminar D3

## 18/12/2026 · Hạ tầng của Tín (23120372)

Codex hỗ trợ viết server Go, cấu hình TLS, bộ lọc `tc`, pilot Playwright và hướng dẫn tích hợp. Các kiểm tra bên dưới do Codex thực hiện trên máy của nhóm. Phần đối chiếu độc lập của thành viên B sẽ được bổ sung sau khi B kiểm tra.

Prompt của Tín. “tiến hành làm công việc của Tín đã phân chia theo spec và plan. Lưu ý : mỗi khi làm phải chia nhỏ các commit ra. Nếu có bất kì điều gì cần hỏi hãy cứ hỏi lại => tiến hành làm đi”. Tín xác nhận phụ trách phần A, MSSV 23120372.

| Quyết định | Đề xuất ban đầu và cách kiểm tra | Thay đổi |
|---|---|---|
| Changed · lấy mẫu đồng hồ | Pilot đầu lấy hai mốc server qua HTTP fetch. Trong lượt kiểm tra lại, thời gian đi-về sau khi trừ thời gian xử lý server nhỏ nhất xấp xỉ 4,60 ms, vượt ngưỡng 4 ms của spec. [20 mẫu trong log lỗi](../results/server-pilot-yKaV2M/status.json) | Dùng WebSocket điều khiển mở sẵn tại cổng 8443. Ghi mốc nhận ở client trước khi giải mã JSON, giữ hai đợt hiệu chỉnh và các ngưỡng đã đăng ký. |
| Changed · nhận diện trình duyệt | Rà lệnh launch và manifest cho thấy pilot đầu dùng lựa chọn trình duyệt headless mặc định của Playwright, còn lệnh in phiên bản truy vấn đường dẫn Chromium đầy đủ. | Truyền chính đường dẫn đã truy vấn vào lệnh launch để log và tiến trình đo cùng chỉ đến một binary. |
| Changed · ngân sách stream | Pilot có mất gói ghi 401 lỗi mở stream WT và nhận 599 payload hợp lệ. Các lỗi bắt đầu thành cụm khi tải tăng. [Log gửi gốc](../results/server-pilot-YK9xhO/loss/wt/client.jsonl) | Cố định giới hạn nhận 1.024 stream đơn hướng để server có đủ chỗ cho 1.000 thông điệp và stream điều khiển. Chạy lại cả pilot và giữ phiên lỗi. [Tùy chọn MaxIncomingUniStreams trong quic-go](https://github.com/quic-go/quic-go/blob/v0.53.0/interface.go) |

Các lượt pilot dùng để kiểm tra hạ tầng. Bộ chạy chính, số liệu của báo cáo cuối và nhận xét của reviewer sẽ được ghi khi có bằng chứng tương ứng.
