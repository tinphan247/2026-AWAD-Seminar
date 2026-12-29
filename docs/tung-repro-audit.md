# Kiểm chứng tái lập từ fresh clone · C (`23120399`)

Ghi lại lần chạy lại độc lập của C từ bản clone sạch trên commit `main` đã chốt để đối chiếu với phiên đo chính dùng trong báo cáo ([`results/2026-12-28T162841Z-main-01/`](../results/2026-12-28T162841Z-main-01/)). Toàn bộ log gốc của lần chạy lại được lưu riêng tại [`results/2026-12-29T075122Z-main-01/`](../results/2026-12-29T075122Z-main-01/).

## Môi trường, commit và lệnh chạy

- **Mã phiên chạy lại:** [`results/2026-12-29T075122Z-main-01/`](../results/2026-12-29T075122Z-main-01/)
- **Thời điểm tạo (`created_at`):** `2026-12-29T07:51:23.038Z` ([`manifest.json`](../results/2026-12-29T075122Z-main-01/manifest.json))
- **Commit `main` đầy đủ (`git_commit`):** `8b82f3e17d4a97190714393662e235a55e7c8bb1` (`git_dirty: false`)
- **Máy chạy:** AMD Ryzen 5 5600H with Radeon Graphics (12 CPU logic, 7,5 GiB RAM cấp cho Docker), Ubuntu 24.04.2 LTS trên WSL2 (`6.18.64.2-microsoft-standard-WSL2`), Docker Desktop `29.9.2`.
- **Lệnh thực hiện từ clone sạch:**
  ```sh
  git clone https://github.com/tinphan247/2026-AWAD-Seminar.git _fresh_clone_d3_repro
  cd _fresh_clone_d3_repro
  docker compose run --build --rm measure
  ```
- **Kết quả chạy:** Tổng thời gian `4m03s` (image từ cache), mã thoát `0`, `6/6` cặp hợp lệ (`Setup success: WS 6/6, WT 6/6`).
- **Kiểm tra delay trước loạt ([`checks/summary.json`](../results/2026-12-29T075122Z-main-01/checks/summary.json)):** WS tăng `+99,94 ms` (`0,36 → 100,31 ms`), WT tăng `+100,05 ms` (`1,34 → 101,39 ms`), cả hai `passed: true`.
- **File bằng chứng:** [`manifest.json`](../results/2026-12-29T075122Z-main-01/manifest.json) · [`checks/summary.json`](../results/2026-12-29T075122Z-main-01/checks/summary.json) · [`runs.csv`](../results/2026-12-29T075122Z-main-01/runs.csv) · [`summary.json`](../results/2026-12-29T075122Z-main-01/summary.json) · log gốc `pair-01`..`pair-06`.

## Bảng từng cặp (`2026-12-29T075122Z-main-01`)

| Pair | Order | WS p95 (ms) | WT p95 (ms) | Δ p95 (ms) | WS late (%) | WT late (%) | Δ late (pp) | WS miss (%) | WT miss (%) | Δ setup (ms) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `ws→wt` | 210,97 | 110,72 | −100,25 | 17,70 | 4,40 | −13,30 | 17,70 | 4,40 | −100,30 |
| 2 | `wt→ws` | 199,80 | 103,55 | −96,24 | 11,10 | 4,50 | −6,60 | 11,10 | 4,50 | −100,40 |
| 3 | `ws→wt` | 200,22 | 103,54 | −96,68 | 12,50 | 3,90 | −8,60 | 12,50 | 3,90 | −100,20 |
| 4 | `wt→ws` | 204,03 | 107,43 | −96,60 | 17,10 | 4,10 | −13,00 | 17,10 | 4,10 | −560,50 |
| 5 | `ws→wt` | 181,00 | 104,69 | −76,31 | 8,30 | 4,90 | −3,40 | 8,30 | 4,90 | −424,90 |
| 6 | `wt→ws` | 201,61 | 104,96 | −96,65 | 15,70 | 4,50 | −11,20 | 15,70 | 4,50 | −401,50 |

## Đối chiếu với phiên báo cáo chính (`2026-12-28T162841Z-main-01`)

| Chỉ số (Δ = WT − WS) | Phiên báo cáo (`2026-12-28T162841Z-main-01`) | Chạy lại fresh clone (`2026-12-29T075122Z-main-01`) | So sánh |
|---|---|---|---|
| **Δ p95 (ms)** | −102,33 [−115,23; −96,08] | **−96,63 [−100,25; −76,31]** | Median nằm trong khoảng gốc; đầu mút max −76,31 ms (cặp 5) vượt ngoài −96,08 ms |
| **Δ đến muộn > 150 ms (pp)** | −11,65 [−17,30; −8,50] | **−9,90 [−13,30; −3,40]** | Median nằm trong khoảng gốc; đầu mút max −3,40 pp (cặp 5) vượt ngoài −8,50 pp |
| **Chưa nhận (%)** | 0,00 [0,00; 0,00] | **0,00 [0,00; 0,00]** | Trùng khớp tuyệt đối |
| **Δ setup (ms)** | −98,55 [−101,00; +104,10] | **−250,95 [−560,50; −100,20]** | Cả 6/6 cặp WT mở nhanh hơn WS; cặp 4–6 WS setup tăng lên 629–765 ms (phù hợp giả thuyết mất gói lúc bắt tay TCP) |

*Hai phiên được lưu tách biệt: mọi con số công bố chính thức trong `REPORT.md` và `slides.pdf` lấy cố định từ [`results/2026-12-28T162841Z-main-01/`](../results/2026-12-28T162841Z-main-01/).*
