# Đối chiếu độc lập log của một cặp đo

Tín dùng bảng này để tính lại p95 của từng lượt và hiệu **WT − WS** của một cặp. Ví dụ dùng pilot `server-pilot-UYd5b0/loss`, mỗi bên gửi 1.000 ID. [Log WebSocket](../results/server-pilot-UYd5b0/loss/ws/) · [Log WebTransport](../results/server-pilot-UYd5b0/loss/wt/)

## Cách tính từ log gốc

1. Từ `clock.json`, tính `r = (c3 − c0) − (s2 − s1)` và `offset = ((s1 − c0) + (s2 − c3)) / 2` cho từng mẫu. Ở mỗi đợt trước và sau phép đo, chọn mẫu có `r` không âm nhỏ nhất. Kiểm tra `r ≤ 4 ms` ở cả hai mẫu và độ lệch giữa hai offset không vượt 2 ms. Lấy trung bình hai offset.
2. Quy mốc `cutoff_client_ms` sang đồng hồ server bằng cách cộng offset trung bình. Ghép `client.jsonl` với `server.jsonl` theo ID. Với mỗi ID, lấy lần nhận hợp lệ sớm nhất trước hoặc đúng mốc chốt nếu có timestamp gửi. So trường `stream_id` của WT và giữ lại số ID trùng, thiếu hoặc có lỗi để đối chiếu.
3. Tính `latency_ms = recv_ms − send_ms − offset`. Sắp độ trễ tăng dần, gọi số phần tử là `R`, lấy phần tử thứ `ceil(0,95 × R)` tính từ 1. Khi `R = 0`, p95 để trống. Lấy p95 của WT trừ p95 của WS trong cùng cặp, dùng giá trị gốc trước khi làm tròn.
4. Đối chiếu với `runs.csv` và `summary.json` của đúng phiên và commit. Lưu mã phiên, số cặp, đường dẫn log, các mốc ở bước 1–3 và lý do nếu lệch. Tính lại khi đầu vào của báo cáo hoặc slide đổi.

Trong pilot, mốc chốt lấy từ `send_ms` cuối cộng 5.000 ms. Hai mảng mẫu đồng hồ nằm ở `before.samples` và `after.samples`. Loạt đo chính ghi mốc chốt trong `run.json` và hai mảng `before` / `after` trong `clock.json`.

## Phép tính mẫu từ pilot

| Giao thức | Offset trung bình (ms) | `send_ms` ID 0 | `recv_ms` ID 0 | Stream ID | Độ trễ ID 0 (ms) | R | Hạng p95 | p95 (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| WS | 643,397075 | 597,600000 | 1493,587648 | — | 252,590573 | 1.000 | 950 | 202,750134 |
| WT | 500,305810 | 376,000000 | 1002,547367 | 14 | 126,241557 | 1.000 | 950 | 167,597577 |

**Δ p95 của cặp pilot là −35,152557 ms.** Đây là phép đối chiếu quy trình; số báo cáo chính lấy từ loạt đo của nhóm.

Mình tính lại trực tiếp từ timestamp, rồi kiểm tra bằng bộ phân tích của Tùng tại commit [`5369e5e`](https://github.com/tinphan247/2026-AWAD-Seminar/commit/5369e5e1f2ccf565a453d5b0fbb7f6030faf126b). Khi kiểm tra, hai mảng clock và hai snapshot mạng của pilot được chuyển sang dạng đầu vào của analyzer trong bộ nhớ. `server.jsonl` được đọc nguyên trạng. Hai cách tính p95 cho kết quả trùng đến sai số dưới `1e-8 ms`. Analyzer cũng đọc đúng chênh bộ đếm `Sent / dropped` là 773/15 với WS và 3.000/71 với WT.

## Kết quả đối chiếu cặp 1 của loạt đo chính

| Phiên và commit | Cặp | p95 WS tính lại | p95 WT tính lại | Δ tính lại | So với bảng của nhóm |
|---|---|---|---|---|---|
| [2026-12-28T162841Z-main-01](../results/2026-12-28T162841Z-main-01/) · `966c6ba` | 1 (WS → WT) | 201,276101 ms | 104,089801 ms | −97,186300 ms | Khớp `runs.csv` và `summary.json` |

Ghép được 1.000 ID gửi và nhận hợp lệ trước mốc chốt cho mỗi giao thức. WT có 1.000 stream ID riêng. Ở cả hai lượt, mẫu đồng hồ được chọn trước và sau đều có `r < 0,60 ms` và hai offset lệch dưới 0,02 ms. p95 là giá trị thứ 950 sau khi sắp xếp độ trễ.

| Lượt | Offset trung bình (ms) | ID tại p95 | `send_ms` | `recv_ms` | Stream ID |
|---|---:|---:|---:|---:|---:|
| [WS](../results/2026-12-28T162841Z-main-01/pair-01/ws/) | 544,129231 | 382 | 4.336,400000 | 5.081,805332 | — |
| [WT](../results/2026-12-28T162841Z-main-01/pair-01/wt/) | 580,027677 | 89 | 1.294,800000 | 1.978,917478 | 370 |

Tính từ timestamp gốc trước khi làm tròn. Tại hạng 950, lấy `recv_ms − (send_ms + offset)` của từng ID, sau đó lấy p95 WT trừ p95 WS. Sai số so với kết quả lưu nhỏ hơn `1e-8 ms`. [Bảng từng lượt](../results/2026-12-28T162841Z-main-01/runs.csv) · [Bảng tổng hợp](../results/2026-12-28T162841Z-main-01/summary.json)
