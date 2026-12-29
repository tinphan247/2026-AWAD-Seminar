# Self-Assessment Report · Seminar D3

**Nhóm:** `23120372` · `23120398` · `23120399`  
**Repository:** https://github.com/tinphan247/2026-AWAD-Seminar  
*(Bản đã điền đầy đủ bằng chứng cho các phần hoàn thành; chỉ còn ô điểm & link video `TALK.md` để cả nhóm chốt sau khi quay xong.)*

| # | Tiêu chí | Tối đa | Tự chấm | Bằng chứng (file, mục, log, mốc thời gian) |
|---|---|---:|---:|---|
| 1 | The question and the baseline | 15 | TBD | `REPORT.md` mục 1–2 (câu hỏi D3 nguyên văn, bảng WS vs WT, danh sách điều kiện giữ cố định và `SPEC.md`). |
| 2 | The measurement re-runs | 30 | TBD | `README.md` (`docker compose run --build --rm measure`), mã nguồn `runner/` + `server/` + `analyzer/`, log gốc 6 cặp tại `results/2026-12-28T162841Z-main-01/` (`runs.csv`, `summary.json`, `pair-01`..`pair-06`), đối chiếu tay cặp 1 của A (`docs/tin-log-audit.md`), kiểm tra `analyzer/cli.mjs --strict`, và chạy lại từ fresh clone của C lưu đầy đủ log gốc tại `results/2026-12-29T075122Z-main-01/` (`docs/tung-repro-audit.md`, `EXIT=0`). |
| 3 | Findings and recommendation | 20 | TBD | `REPORT.md` mục 3–5 (bảng median + `[min, max]` của WS, WT và `Δ = WT − WS`; phân tích chi phí 3,9× gói tin & spike setup 417,30 ms; khi nào giữ WS; giới hạn loopback). |
| 4 | The talk | 15 | TBD | `[TODO]` Trỏ tới link video trong `TALK.md`, `slides.pdf`, và mốc thời gian thật cho phần của A, B, C (tổng ≤ 8 phút). |
| 5 | Sources and facts | 10 | TBD | `REPORT.md` mục 6 (9 nguồn chính thức kèm ngày đọc `17–18/12/2026` khớp đúng phiên bản trong `results/2026-12-28T162841Z-main-01/manifest.json`). |
| 6 | `AI-LOG.md` | 10 | TBD | `AI-LOG.md` (ghi đủ công cụ, prompt, phần việc của A, B, C kèm các mục `Changed` thật: đồng hồ `/clock-stream`, đường dẫn Chromium, `MaxIncomingUniStreams: 1024`, `FLOAT_EPS = 1e-9`, `tc dropped` & `ERR_CERT_VERIFIER_CHANGED`). |
| | **Tổng** | **100** | **TBD** | Dùng đúng tổng này cho tên ZIP: `23120372-23120398-23120399_<total>.zip` |

## What we did not manage

- Chỉ đo trên một máy qua `loopback` với `tc netem` một chiều (mất gói ngẫu nhiên độc lập, chưa mô phỏng mạng WAN/burst loss hay nhiều client đồng thời).
- Chưa khảo sát thêm WebTransport datagrams (unreliable) hay SSE, và không làm trang demo web tương tác để tập trung hoàn thiện độ tái lập của bộ đo và kiểm chứng log gốc.
