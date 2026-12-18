# D3 · Kế hoạch thực hiện seminar

**Mục tiêu nội bộ** là nộp bài trước 20:00 thứ Ba 29/12/2026, sớm hơn hạn môn 26 giờ. **Hạn chính thức là 22:00 thứ Tư 30/12/2026**, giờ Việt Nam. Sau khi nộp, nhóm còn một lượt red-team theo lịch ghép cặp trên Classroom.

Đọc [SPEC.md](SPEC.md) trước khi chia nhánh. Mỗi ô dưới đây chỉ được đánh dấu sau khi người kiểm tra đã xem bằng chứng. Kế hoạch bắt đầu ngày 17/12. Mốc giờ, công nghệ, người phụ trách và lịch làm việc là đề xuất nội bộ.

## 1. Phân công

| Thành viên | Phần chịu trách nhiệm | Đầu ra bàn giao | Người kiểm tra |
|---|---|---|---|
| Tín (A) · 23120372 | Môi trường, server, mạng, TLS | Compose, server WS/WT, kiểm tra netem, log nhận và phiên bản | B đối chiếu ID và thời điểm nhận |
| B · 23120398 | Chromium, tải gửi, đồng hồ, lệnh chạy | Client, bộ điều phối 6 cặp, log gửi, mẫu đồng hồ, README chạy thử | C chạy từ clone sạch |
| C · 23120399 | Phân tích, kiểm chứng và điều phối nộp | Bộ tổng hợp, bảng kết quả, báo cáo, slide, demo nếu đủ thời gian, kiểm tra ZIP | A tính tay từ log, B đối chiếu slide |

Mỗi người viết phần báo cáo liên quan đến công việc mình làm, tự kiểm nguồn và ghi AI-LOG ngay khi sử dụng AI. C biên tập bản chung. Cả ba xuất hiện trong bản ghi và cùng duyệt điểm tự chấm. Nếu đổi vai, đổi luôn người kiểm tra để tránh tự duyệt.

## 2. Việc cần làm theo ngày

### 17–18/12 · Kiểm chứng đường truyền trước

**Mục tiêu trước 22:00 ngày 18/12** là có một kết nối thật mỗi loại và xác minh được môi trường hỗ trợ mạng giả lập.

- [ ] **C** kiểm tra dòng D3 trên sheet gồm đúng ba MSSV và câu hỏi gốc, đọc góp ý của giảng viên nếu có. Kiểm tra repo GitHub public của nhóm, thống nhất nơi lưu mã, mẫu tự chấm trên Classroom và cách ghi AI-LOG.
- [ ] **A** kiểm tra Docker Engine Linux, Compose và quyền dùng `NET_ADMIN` trong container riêng. Thử tạo rồi gỡ `prio`, `flower`, `netem` trên loopback của container. Lưu phiên bản kernel và kết quả thử.
- [ ] **A** dựng server Go tối thiểu, chứng chỉ thử, trang điều khiển, hai endpoint và hàm nhận chung. **B** mở Chromium thật qua Playwright, xác minh trạng thái sẵn sàng và gửi thử 10 ID mỗi bên. Ghi giao thức thực nhận và stream ID.
- [ ] **C** chuẩn bị fixture 1.000 ID trong mục 5 của spec, quy ước tên trường và vài dòng JSONL mẫu cho A và B. Đánh dấu rõ dữ liệu kiểm thử.
- [ ] **Cả nhóm** so log hai phía của một ID và kiểm tra gói TCP, UDP đều đi qua nhánh netem khi bật. Lưu lệnh đã dùng, phiên bản tương thích và lỗi phát hiện được.

**Điểm quyết định.** Nếu Docker Desktop thiếu tính năng kernel, chuyển ngay sang máy Linux hoặc VM Linux của nhóm, kiểm tra đủ ba thành phần mạng rồi cập nhật README. Nếu WT chưa kết nối, A và B kiểm tra theo thứ tự chứng chỉ, origin, UDP, thương lượng HTTP/3, phiên bản Chromium và thư viện. C tiếp tục làm bộ tính từ fixture trong thời gian này.

### 19–20/12 · Ghép thành một lượt đo hoàn chỉnh

| Ngày | A · server và mạng | B · client và điều phối | C · phân tích |
|---|---|---|---|
| 19/12 | Cài lọc theo cổng, endpoint đồng hồ, đọc đồng thời các stream và log trước/sau | Tạo payload, lịch tuyệt đối, profile mới từng lượt, timestamp và trạng thái gửi | Ghép log bằng phiên, cặp, giao thức và ID. Kiểm thử ngưỡng, p95, ID trùng và thiếu |
| 20/12 | Lưu bằng chứng netem, kiểm tra tính toàn vẹn của payload và lỗi đóng stream | Ghép hiệu chỉnh trước/sau, setup, timeout và chốt nhận. Điều khiển một cặp WS/WT | Xuất bảng từng lượt, kiểm tra tổng ID, chênh lệch, cảnh báo lệch đồng hồ và trễ lịch |

**Nghiệm thu lúc 21:00 ngày 20/12**

- [ ] Chạy kiểm tra không delay và chỉ thêm 100 ms cho cả hai bên, thỏa tiêu chí mục 3 của spec.
- [ ] Chạy một cặp pilot đủ tải và mất gói 2%. Kiểm tra 1.000 lần bắt đầu gửi mỗi bên, payload 100 byte, hash giống nhau, lịch gửi, số stream và mốc chốt.
- [ ] C chọn một ID kịp hạn, một ID muộn hoặc thiếu nếu có, giải thích đường đi từ log đến bảng. A và B kiểm tra lại bằng tay.
- [ ] Tách pilot khỏi dữ liệu chính. Nếu cần sửa ngưỡng kiểm tra hoặc định nghĩa, ghi lý do trong spec và chạy lại pilot trước khi đo chính.

### 21–22/12 · Hoàn thiện lệnh và thử như người chấm

- [ ] **21/12 · B** hoàn thiện `docker compose run --build --rm measure`, luân phiên thứ tự 6 cặp, đặt mã phiên riêng, lưu mọi lần thất bại, in bảng và mã thoát. Viết README từ fresh clone.
- [ ] **21/12 · A** kiểm tra dọn tài nguyên khi dừng giữa chừng, chạy lại không đè log. Khóa phiên bản image, Chromium, Playwright, thư viện Go và lưu thông tin máy. Kiểm tra repo không chứa khóa riêng hoặc file cấu hình cá nhân.
- [ ] **21/12 · C** tính lại bảng từ log khi server đã tắt. Kiểm tra median chẵn, min–max, dấu Δ, đơn vị điểm phần trăm và ví dụ 4% / 1% / 5%. So với số tính tay.
- [ ] **22/12 · C** clone vào thư mục mới, ưu tiên máy thứ hai cùng loại môi trường, chỉ làm theo README. Chạy đủ lệnh chính. Lưu thời gian chạy, cảnh báo, bước thiếu và khác biệt nếu có.
- [ ] **22/12 · A và B** sửa lỗi tái lập, kiểm tra lại từ đầu. Chốt commit mã đo và tham số. C xác nhận mọi con số có thể truy ngược về log.

**Điều kiện chuyển bước** là một người ngoài phần viết lệnh đã chạy được cả loạt từ clone sạch. Nếu trễ mốc này, chuyển thời gian làm giao diện sang sửa lỗi tái lập và dùng bảng log cho video.

### 23–24/12 · Đo chính và kiểm tra độc lập

- [ ] **23/12 · A** chuẩn bị một máy ổn định, hạn chế tác vụ nền, ghi CPU, RAM, hệ điều hành và giới hạn tài nguyên container. **B** chạy lệnh trên commit đã chốt, ghi mã phiên, thời gian bắt đầu/kết thúc và mọi lỗi. Giữ nguyên log gốc.
- [ ] **23/12 · C** rà từng cặp về thứ tự, số ID, clock offset, trễ timer, số drop, p95, tỷ lệ muộn, tỷ lệ lỡ hạn và setup. Tính median cùng min–max của mỗi bên và Δ từng cặp. Gắn đường dẫn phiên vào bảng.
- [ ] **24/12 · A** tính lại p95 một lượt và Δ một cặp từ log thô. **C** chạy lại độc lập, so kết quả với khoảng đã báo. Nếu ngoài khoảng, kiểm tra môi trường, tải nền, phiên bản, lịch gửi và ngẫu nhiên mất gói. Tường thuật khác biệt còn tồn tại.
- [ ] **24/12 · Cả nhóm** chọn phát hiện chính theo câu hỏi định trước, nêu chi phí, tình huống nên dùng và giới hạn. Nếu phát hiện lỗi đo, lưu phiên lỗi, sửa mã, chạy lại toàn bộ và cập nhật nguồn số liệu.

**Bàn giao cuối ngày 24/12** gồm mã commit, mã phiên được báo cáo, log kiểm tra, log gốc, bảng tổng hợp và kết quả chạy lại độc lập. Đây là nguồn chung cho báo cáo, slide và lời thoại.

### 25–26/12 · Báo cáo, slide và demo

- [ ] **25/12 · A** viết môi trường, hai cấu hình, điều kiện giữ cố định và giới hạn của loopback. Đối chiếu thông tin kỹ thuật với tài liệu chính thức, ghi ngày truy cập.
- [ ] **25/12 · B** viết quy trình đo, mốc thời gian, hiệu chỉnh, cách tái lập và xử lý lỗi. Chuẩn bị cảnh quay lệnh chạy hoặc log thật.
- [ ] **25/12 · C** viết bảng số liệu, mức thay đổi, đánh đổi, khuyến nghị và khi nào nên giữ WS. Đặt URL repo ngay dòng đầu `REPORT.md`. Kiểm tra bản in tối đa 3 trang.
- [ ] **26/12 · C** làm slide theo kịch bản bên dưới. **B** làm trang xem lại log nếu các kiểm tra đã đạt, giới hạn nửa ngày. **A** so mọi số trên slide và giao diện với log. Ưu tiên sửa sai số trước khi quay.
- [ ] **Cả nhóm** rà AI-LOG. Mỗi mục nêu công cụ, việc đã giao, đầu ra, quyết định giữ/sửa/bác bỏ và bằng chứng kiểm tra. Ghi lỗi AI thật khi phát hiện, kèm cách phát hiện và cách sửa. Tránh dựng sự cố để điền rubric.

### 27–28/12 · Quay và tự chấm

Mục tiêu video **7 phút 20 giây**, còn 40 giây dự phòng. Có thể nói tiếng Việt. Bảo đảm người xem đọc được đơn vị và khoảng dao động trên màn hình.

| Mốc dự kiến | Người nói | Nội dung và hình cần thấy |
|---|---|---|
| 00:00–00:45 | A | Mở bằng câu D3, tình huống cập nhật độc lập, mốc 150 ms |
| 00:45–02:10 | A | Hai cấu hình, đường đi của gói, điều kiện giữ cố định |
| 02:10–03:20 | B | Chạy lệnh hoặc chỉ log thật, chỉ ra cách xác nhận netem |
| 03:20–04:35 | B | Theo một ID từ lúc gửi đến lúc nhận, giải thích setup, p95, muộn và thiếu |
| 04:35–06:10 | C | Kết quả chính có dấu Δ, đơn vị và khoảng dao động, đối chiếu tỷ lệ và setup |
| 06:10–07:20 | C | Chi phí, giới hạn, trường hợp nên chọn mỗi bên và khuyến nghị cuối |

- [ ] **27/12** tập một lần có bấm giờ, sửa chỗ khó đọc, quay đủ phần của ba người. Xuất `slides.pdf` đúng phiên bản xuất hiện trong video.
- [ ] **28/12** kiểm tra video thực tế ≤ 8 phút, âm thanh và link xem bằng cửa sổ chưa đăng nhập. Đặt link vào `TALK.md`. Ghi mốc thời gian thật của bản cuối.
- [ ] **28/12** điền `SELF_ASSESSMENT_REPORT.md` theo mẫu Classroom. Cả nhóm kiểm từng dòng bằng chứng, cộng điểm, thêm đoạn ngắn về phần chưa làm được. Chấm phần trình bày dựa vào bản ghi.

## 3. Bảng kiểm theo rubric

| Tiêu chí | Tối đa | Bằng chứng cần trỏ tới khi tự chấm |
|---|---:|---|
| Câu hỏi và baseline | 15 | Mục câu hỏi, bảng hai cấu hình, điều kiện giữ cố định trong REPORT |
| Chạy lại phép đo | 30 | README, lệnh chạy, log gốc mọi lượt, bảng median và spread, kiểm tra clone sạch |
| Phát hiện và khuyến nghị | 20 | Bảng Δ, chi phí setup, khi nào nên giữ WS, giới hạn và yếu tố có thể đổi kết quả |
| Bài nói | 15 | Link và mốc thời gian thật cho câu hỏi, log, số chính, khuyến nghị, ba người nói |
| Nguồn và dữ kiện | 10 | Tài liệu chính thức hoặc release notes kèm ngày đọc, phiên bản khớp manifest |
| AI-LOG | 10 | Các mục Changed / Rejected thực tế và bằng chứng nhóm phát hiện lỗi của AI |
| **Tổng** | **100** | Tổng điểm nhóm tự cho dùng trong tên ZIP |

Mỗi dòng tự chấm phải chỉ tới file, mục, log hoặc thời điểm cụ thể. Brief quy định thiếu báo cáo tự chấm bị trừ 10 điểm và có điều chỉnh khi tự chấm lệch nhiều. Tính lại tổng sau lần duyệt cuối.

## 4. Nộp ngày 29/12 và dự phòng ngày 30/12

- [ ] **Trước 15:00 ngày 29/12 · A** kiểm tra URL GitHub public từ phiên chưa đăng nhập, commit cuối, README, mã đo, dữ liệu `results/`, báo cáo, slide, link video, AI-LOG và báo cáo tự chấm đều có trên repo.
- [ ] **Trước 17:00 · C** tạo ZIP từ bản clone đầy đủ có thư mục ẩn `.git`. Tên theo mẫu `23120372-23120398-23120399_<tổng-điểm-tự-chấm>.zip`, thay phần trong ngoặc nhọn bằng tổng thực tế. Kiểm tra không kèm khóa riêng, dependency cài cục bộ hoặc video dung lượng lớn.
- [ ] **Trước 18:00 · B** giải nén sang thư mục khác, xác minh `git log -1`, `git status`, đối chiếu commit, xem đủ log và các file bắt buộc. Kiểm tra lại quyền xem video.
- [ ] **Trước 20:00 · C** đại diện nhóm dùng tài khoản `23120399@student.hcmus.edu.vn` nộp một ZIP trên Classroom. Xác nhận trạng thái đã nộp, lưu biên nhận. Một thành viên đăng trong nhóm Facebook, mở đầu bằng `#AWADSeminar23_3`, tiếp theo là tiêu đề, câu hỏi, một số chính có đơn vị và link video. Mốc vote đã qua.
- [ ] **30/12** dành cho sự cố nộp, sai ZIP hoặc quyền xem. Xác nhận trạng thái cuối trước **22:00**.

## 5. Red-team sau khi nộp

Nếu nộp ngày 29/12 theo kế hoạch, kiểm tra danh sách ghép cặp **thứ Năm 31/12/2026**. Hạn đợt này là **22:00 thứ Năm 07/01/2027**. Nếu nộp sớm và được ghép vào thứ Hai, dùng hạn thứ Hai kế tiếp lúc 22:00 theo Classroom.

- [ ] **Ngày nhận cặp · C** ghi URL repo đối tác, commit kiểm tra và hạn thật.
- [ ] **Trong 2 ngày · A** clone sạch, đọc README, chạy lệnh, lưu môi trường, log và số liệu.
- [ ] **Trong 4 ngày · B** đặt số đo của hai nhóm cạnh nhau, kiểm tra baseline, spread, khả năng truy số về log và nguồn. Chọn ít nhất một phát hiện cụ thể có bằng chứng.
- [ ] **Trước hạn một ngày · C** mở đúng một issue trên repo được giao, tiêu đề `[red-team] 23120372-23120398-23120399`. Ghi lệnh, bảng đối chiếu, phát hiện, bằng chứng và cách tái hiện. A xác nhận issue đã hiện công khai, lưu URL. Bỏ lượt này bị trừ 10 điểm.
