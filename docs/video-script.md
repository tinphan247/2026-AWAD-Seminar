# Kịch bản video seminar D3 · 7 phút 20 giây

Quay **một video chung** theo [9 slide đã merge](https://github.com/tinphan247/2026-AWAD-Seminar/blob/095633c/slides.pdf). Tùng ghi hình, dựng và đăng. Tín, Tuệ và Tùng lần lượt trình bày. Các dòng **Trên màn hình** là chỉ dẫn thao tác. Thời lượng đã tính cả chuyển slide, chuyển người nói và phần chiếu log.

| Slide | Mốc video | Thời lượng | Người nói |
|---|---|---:|---|
| 1 · Câu hỏi | 00:00–00:45 | 0:45 | Tín |
| 2 · Hai cấu hình | 00:45–01:28 | 0:43 | Tín |
| 3 · Đường truyền | 01:28–02:10 | 0:42 | Tín |
| 4 · Tái lập và kiểm chứng | 02:10–03:20 | 1:10 | Tuệ |
| 5 · Theo vết một ID | 03:20–04:35 | 1:15 | Tuệ |
| 6 · Kết quả chính | 04:35–05:26 | 0:51 | Tùng |
| 7 · Lỡ hạn và setup | 05:26–06:10 | 0:44 | Tùng |
| 8 · Đánh đổi và giới hạn | 06:10–06:44 | 0:34 | Tùng |
| 9 · Khuyến nghị | 06:44–07:20 | 0:36 | Tùng |
| **Tổng** | **00:00–07:20** | **7:20** | **Tín 2:10 · Tuệ 2:25 · Tùng 2:45** |

## Tín · 00:00–02:10

### Slide 1 · 00:00–00:45

**Trên màn hình** · Giữ slide bìa ngay từ câu đầu. Chỉ vào ba thông số ở chân slide khi nêu tải và ngưỡng.

> Khi mạng mất gói, đổi từ WebSocket sang WebTransport thì những bản cập nhật đến chậm cải thiện được bao nhiêu, và thời gian mở kết nối thay đổi thế nào?
>
> Hãy hình dung một ứng dụng gửi vị trí 100 lần mỗi giây. Server có thể dùng ngay vị trí mới dù vị trí cũ còn trên đường. Nhóm mình gửi 1.000 thông điệp, mỗi thông điệp 100 byte, cách nhau 10 mili giây. Trong điều kiện thêm 100 mili giây trễ và 2 phần trăm mất gói, nhóm đo p95, tỷ lệ tin đến sau mốc 150 mili giây và thời gian mở kết nối.

### Slide 2 · 00:45–01:28

**Trên màn hình** · Chỉ lần lượt cột WebSocket, cột WebTransport và dòng điều kiện giữ cố định.

> Nhóm dùng WebSocket làm đối chứng. Mỗi lượt có một kết nối WSS trên TCP, mỗi ID là một thông điệp nhị phân. Với WebTransport, mỗi lượt có một phiên HTTP/3 trên QUIC và mỗi ID đi trên một stream đơn hướng riêng.
>
> Hai bên chạy cùng máy và container, dùng cùng bản Chromium, cùng dữ liệu, lịch gửi và cùng cách ghi thời điểm nhận ở server. Mỗi lượt mở Chromium với profile sạch. Nhóm chạy sáu cặp và đổi thứ tự: cặp lẻ chạy WebSocket trước, cặp chẵn chạy WebTransport trước.

### Slide 3 · 01:28–02:10

**Trên màn hình** · Đi theo mũi tên từ Chromium đến Go, rồi chỉ dòng chiều về và cổng điều khiển.

> Chromium và server Go chạy trên cùng máy. Bộ lọc đưa gói TCP và UDP đi tới cổng 4443 qua netem ở chiều gửi lên server. Cấu hình chính thêm 100 mili giây trễ và chọn bỏ gói ngẫu nhiên với xác suất 2 phần trăm.
>
> Chiều trả về đi thẳng. Trang điều khiển và kênh hiệu chỉnh đồng hồ dùng cổng 8443, đi thẳng cả hai chiều. Vì vậy, 100 mili giây là phần trễ thêm trên chiều gửi được mô phỏng. Tiếp theo, Tuệ sẽ chỉ cách kiểm tra đường truyền và tính độ trễ từ log.

## Tuệ · 02:10–04:35

### Slide 4 · 02:10–03:20

**Trên màn hình** · Chỉ lệnh trên slide khoảng 20 giây. Sau đó chuyển sang cửa sổ đã mở log của pilot, phóng to hai số delay và dòng `Sent` / `dropped`. Quay lại slide để kết thúc đoạn. Có thể chiếu log đã lưu thay cho chờ một lượt chạy mới.

> Từ repo, nhóm chạy một lệnh Docker Compose như trên slide. Lệnh dựng môi trường, chạy sáu cặp luân phiên và tạo một thư mục kết quả mới. Trong đó, `runs.csv` có số liệu từng lượt, `summary.json` có bảng tổng hợp, còn các file JSONL giữ log từng thông điệp.
>
> Trước khi dùng kết quả chính, nhóm kiểm tra xem gói có thật sự đi qua netem. Đây là log pilot. Khi chỉ bật delay và để mất gói bằng không, độ trễ trung vị tăng khoảng 100,07 mili giây với WebSocket và 100,34 mili giây với WebTransport. Cả hai nằm trong ngưỡng kiểm tra 90 đến 110 mili giây.
>
> Đây là bộ đếm khi bật mất gói. `dropped` đếm gói ở tầng mạng. Ở tầng ứng dụng, nhóm kiểm số thông điệp nhận đủ bằng ID. Pilot cũng ghi nhận 1.000 stream ID khác nhau cho 1.000 thông điệp WebTransport.

### Slide 5 · 03:20–04:35

**Trên màn hình** · Mở hai dòng log WS ID 174 ở cặp 1. Tô sáng `send_ms` và `recv_ms`, rồi trở về phép tính ở chân slide. Giữ kết quả 230,26 ms vài giây.

> Mình lấy ID 174 của WebSocket ở cặp 1. Dòng phía gửi ghi khoảng 2.255,70 mili giây. Dòng phía nhận ghi 3.030,09 mili giây, tại lúc server đọc đủ 100 byte.
>
> Hai đồng hồ có gốc khác nhau. Nhóm lấy 20 mẫu trước và 20 mẫu sau lượt, chọn mẫu có thời gian đi-về đã hiệu chỉnh nhỏ nhất hợp lệ ở mỗi đợt, rồi lấy trung bình hai offset. Với lượt này, cộng offset 544,13 mili giây vào mốc gửi để quy về đồng hồ server. Lấy mốc nhận trừ mốc gửi đã quy đổi, ta được 230,26 mili giây. ID này đến sau ngưỡng 150.
>
> Nhóm lặp phép tính cho mọi ID nhận hợp lệ trước mốc chốt, rồi sắp độ trễ tăng dần. Khi có đủ 1.000 mẫu, p95 là giá trị thứ 950. Tỷ lệ lỡ hạn tính cả tin đến muộn và tin thiếu trên tổng 1.000. Riêng setup tính từ lúc bắt đầu mở kết nối đến lúc sẵn sàng. Mời Tùng trình bày kết quả sáu cặp.

## Tùng · 04:35–07:20

### Slide 6 · 04:35–05:26

**Trên màn hình** · Chỉ hai số lớn trước. Di con trỏ xuống dòng p95 và chú thích về Δ.

> Cả sáu cặp đo chính đều hợp lệ. Với p95, trung vị của WebSocket là 206,57 mili giây, còn WebTransport là 104,13. Nhóm lấy WebTransport trừ WebSocket trong từng cặp. Trung vị của sáu chênh lệch này là âm 102,33 mili giây, dao động từ âm 115,23 đến âm 96,08.
>
> Với tỷ lệ đến sau 150 mili giây, trung vị của hai bên lần lượt là 15,55 và 3,75 phần trăm. Tính theo cặp, mức giảm trung vị là 11,65 điểm phần trăm. Cả hai cấu hình đều nhận đủ thông điệp trước mốc chốt, nên tỷ lệ chưa nhận bằng không trong loạt này.

### Slide 7 · 05:26–06:10

**Trên màn hình** · Chỉ dòng lỡ hạn, sau đó giữ ở kết quả setup của cặp 2.

> Vì không có ID bị thiếu, tỷ lệ lỡ hạn trong loạt này bằng tỷ lệ đến muộn. Khi áp dụng phép đo cho tải khác, cần đọc tỷ lệ lỡ hạn cùng p95 vì p95 chỉ dùng những tin nhận hợp lệ.
>
> Về mở kết nối, WebTransport nhanh hơn ở năm trong sáu cặp. Trung vị chênh lệch là âm 98,55 mili giây. Riêng cặp 2, WebTransport mất 417,30 mili giây, chậm hơn WebSocket 104,10 mili giây. Chênh lệch đó cho thấy kết quả setup có thể thay đổi đáng kể giữa các lượt.

### Slide 8 · 06:10–06:44

**Trên màn hình** · Chỉ dòng 3,94 lần và hai giới hạn đầu tiên.

> Một đánh đổi là trung vị số gói `Sent` qua netem của WebTransport gấp 3,94 lần WebSocket trong phép đo. Con số này phản ánh cả cấu hình đã thử, gồm cách gửi mỗi tin trên một stream. Việc chuyển sang WebTransport cũng cần cấu hình giới hạn stream và đường truyền hỗ trợ UDP.
>
> Phép đo của nhóm dùng một client trên loopback, với tải cố định và mất gói ngẫu nhiên một chiều. Mạng thực tế có thể cho kết quả khác.

### Slide 9 · 06:44–07:20

**Trên màn hình** · Chỉ lần lượt hai khung khuyến nghị. Giữ slide cuối đến hết câu.

> Với tải cập nhật độc lập, tần số cao, mạng tương tự điều kiện đã đo và hạ tầng hỗ trợ UDP, nhóm khuyến nghị cân nhắc WebTransport. Lợi ích quan sát được là giảm p95 khoảng 102 mili giây và giảm tỷ lệ đến muộn 11,65 điểm phần trăm.
>
> Nhóm sẽ giữ WebSocket nếu ứng dụng cần thứ tự giữa mọi thông điệp hoặc mạng hạn chế UDP. Với phiên ngắn nhạy với setup, nên đo lại thời gian mở trên tải thực tế trước khi chọn. Cảm ơn thầy và các bạn.

## Chuẩn bị trước khi bấm quay

- Tùng mở sẵn slide 1 và thống nhất tín hiệu chuyển người nói ở **02:10** và **04:35**.
- Tuệ mở sẵn bộ log pilot `results/server-pilot-UYd5b0/` để minh họa bước kiểm tra, và log phiên chính để chỉ ID 174. Sau đây là lệnh PowerShell lọc đúng hai dòng cho slide 5.

```powershell
$pair = 'results/2026-12-28T162841Z-main-01/pair-01/ws'
Select-String -LiteralPath "$pair/client.jsonl","$pair/server.jsonl" -SimpleMatch '"id":174,'
```

- Tập thử một lần có bấm giờ. Các mốc trên là mục tiêu dựng, còn mốc trong `TALK.md` lấy từ bản video cuối. Nếu phần chiếu log bị dài, giữ một ví dụ ID 174 và chuyển thẳng về slide.
