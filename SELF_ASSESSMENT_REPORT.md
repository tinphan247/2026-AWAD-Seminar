# Self-Assessment Report · Seminar D3

**Nhóm:** `23120372` · `23120398` · `23120399`  
**Repository:** https://github.com/tinphan247/2026-AWAD-Seminar  
*Đã tự chấm năm tiêu chí có đủ bằng chứng. Nhóm sẽ chốt tiêu chí trình bày và tổng điểm sau khi kiểm tra video cuối.*

| # | Tiêu chí | Tối đa | Tự chấm | Bằng chứng (file, mục, log, mốc thời gian) |
|---|---|---:|---:|---|
| 1 | The question and the baseline | 15 | 15 | `REPORT.md` mục 1–2 và `SPEC.md` mục 1–2 nêu câu hỏi D3, baseline WebSocket, cấu hình thay đổi WebTransport một stream cho mỗi tin và đơn vị của ba chỉ số. Hai bên dùng cùng máy, tải, lịch gửi và điều kiện mạng. |
| 2 | The measurement re-runs | 30 | 25 | `README.md` hướng dẫn chạy `docker compose run --build --rm measure`. `results/2026-12-28T162841Z-main-01/` có log gốc 6 cặp, `runs.csv` và `summary.json`. A đối chiếu cặp 1 trong `docs/tin-log-audit.md`. Lần chạy lại từ bản clone sạch của C đạt 6/6 cặp, có log tại `results/2026-12-29T075122Z-main-01/`. `docs/tung-repro-audit.md` ghi rõ trung vị Δ setup và một số đầu mút p95, tỷ lệ đến muộn vượt khoảng của phiên báo cáo. |
| 3 | Findings and recommendation | 20 | 20 | `REPORT.md` mục 3–5 báo trung vị và khoảng `[min, max]` của WS, WT và Δ từng cặp. Tỷ số hai trung vị bộ đếm gói `Sent` là 3,94. Ở cặp 2, WT mất 417,30 ms để mở kết nối, chậm hơn WS 104,10 ms. Báo cáo nêu khi nào nên chọn mỗi giao thức và giới hạn của phép đo. |
| 4 | The talk | 15 | TBD | `[TODO]` Trỏ tới link video trong `TALK.md`, `slides.pdf`, và mốc thời gian thật cho phần của A, B, C (tổng ≤ 8 phút). |
| 5 | Sources and facts | 10 | 10 | `REPORT.md` mục 2 và 6 dẫn tài liệu chuẩn, trang phát hành hoặc mã nguồn đúng phiên bản, kèm ngày đọc. Nguồn Node.js v22.18.0, iproute2 6.1.0, Go 1.24.6 và Chromium 139.0.7258.5 đi kèm Playwright v1.54.2 đã được đối chiếu với `results/2026-12-28T162841Z-main-01/manifest.json`. |
| 6 | `AI-LOG.md` | 10 | 10 | `AI-LOG.md` ghi công cụ, phần việc và cách kiểm tra của cả ba thành viên. Các mục `Changed` chỉ ra lỗi cụ thể và cách phát hiện, chẳng hạn sai số tại biên 4 ms qua unit test, hoặc lỗi lấy mẫu đồng hồ qua log pilot. |
| | **Tổng** | **100** | **TBD** | Dùng đúng tổng này cho tên ZIP: `23120372-23120398-23120399_<total>.zip` |

## What we did not manage

- Chỉ đo trên một máy qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập, chưa mô phỏng mạng WAN/burst loss hay nhiều client đồng thời).
- Chưa khảo sát thêm WebTransport datagrams (unreliable) hay SSE, và không làm trang demo web tương tác để tập trung hoàn thiện độ tái lập của bộ đo và kiểm chứng log gốc.
