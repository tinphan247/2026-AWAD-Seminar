# Kiểm chứng tái lập từ fresh clone · C (`23120399`)

Ghi lại lần chạy lại độc lập của C từ bản clone sạch `https://github.com/tinphan247/2026-AWAD-Seminar.git` theo đúng [`README.md`](../README.md) để đối chiếu với phiên đo chính [`results/2026-12-28T162841Z-main-01/`](../results/2026-12-28T162841Z-main-01/).

## Môi trường & lệnh chạy

- **Ngày chạy:** 29/12/2026 (bắt đầu `02:38:45Z`, tức 09:38 giờ VN) · **Commit `origin/main` tại thời điểm clone:** `1ad20c4` (sau khi merge PR #6, trước PR #4/#8). *(Lưu ý: thư mục tạm `_fresh_clone_d3_verify` đã được dọn sau khi ghi lại bảng kết quả terminal, nên không lưu kèm `manifest.json`/log gốc của phiên chạy lại này trong repo.)*
- **Máy chạy:** Windows host + Docker Desktop `29.9.2` (Linux container, 12 CPUs cấp cho Docker)
- **Lệnh thực hiện:**
  ```sh
  git clone https://github.com/tinphan247/2026-AWAD-Seminar.git _fresh_clone_d3_verify
  cd _fresh_clone_d3_verify
  docker compose run --build --rm measure
  ```
- **Mã phiên sinh ra cục bộ:** `2026-12-29T023845Z-main-01` · **Thời gian tổng:** `11m22s` (gồm tải image lần đầu và build) · **Mã thoát:** `0` (`6/6` cặp hợp lệ, setup `WS 6/6`, `WT 6/6`).
- **Kiểm tra delay trước loạt (0% loss, +100 ms):** WS tăng `+100,04 ms`, WT tăng `+99,92 ms` (đạt chuẩn 90–110 ms).

## Bảng từng cặp (`2026-12-29T023845Z-main-01`)

| Pair | Order | WS p95 (ms) | WT p95 (ms) | Δ p95 (ms) | WS late (%) | WT late (%) | Δ late (pp) | WS miss (%) | WT miss (%) | Δ setup (ms) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `ws→wt` | 199,31 | 103,59 | −95,73 | 11,80 | 4,30 | −7,50 | 11,80 | 4,30 | −100,30 |
| 2 | `wt→ws` | 213,52 | 102,99 | −110,53 | 14,70 | 4,30 | −10,40 | 14,70 | 4,30 | −100,60 |
| 3 | `ws→wt` | 210,94 | 102,29 | −108,65 | 18,50 | 3,40 | −15,10 | 18,50 | 3,40 | −100,10 |
| 4 | `wt→ws` | 200,38 | 102,06 | −98,31 | 11,70 | 3,40 | −8,30 | 11,70 | 3,40 | −99,90 |
| 5 | `ws→wt` | 211,59 | 102,64 | −108,95 | 17,70 | 4,20 | −13,50 | 17,70 | 4,20 | −99,60 |
| 6 | `wt→ws` | 200,39 | 102,12 | −98,27 | 11,70 | 3,50 | −8,20 | 11,70 | 3,50 | −100,20 |

## Đối chiếu với phiên báo cáo (`2026-12-28T162841Z-main-01`)

| Chỉ số (Δ = WT − WS) | Phiên báo cáo (`2026-12-28T162841Z-main-01`) | Chạy lại fresh clone (`2026-12-29T023845Z-main-01`) | So sánh |
|---|---|---|---|
| **Δ p95 (ms)** | −102,33 [−115,23; −96,08] | **−103,48 [−110,53; −95,73]** | Median nằm trong khoảng gốc; đầu mút max −95,73 ms vượt nhẹ −96,08 ms (+0,35 ms) |
| **Δ đến muộn > 150 ms (pp)** | −11,65 [−17,30; −8,50] | **−9,35 [−15,10; −7,50]** | Median nằm trong khoảng gốc; đầu mút max −7,50 pp vượt nhẹ −8,50 pp (+1,00 pp) |
| **Chưa nhận (%)** | 0,00 [0,00; 0,00] | **0,00 [0,00; 0,00]** | Trùng khớp tuyệt đối |
| **Δ setup (ms)** | −98,55 [−101,00; +104,10] | **−100,15 [−100,60; −99,60]** | Nằm gọn trong khoảng gốc (không gặp spike handshake ở lần chạy lại) |

*Lưu ý: Lần chạy lại dùng riêng cho kiểm chứng tái lập trên máy thứ hai; số liệu công bố chính thức vẫn giữ cố định từ phiên [`results/2026-12-28T162841Z-main-01/`](../results/2026-12-28T162841Z-main-01/).*
