# Theo vết một thông điệp từ lúc gửi đến bảng kết quả

Ví dụ lấy từ cặp 1 của loạt đo chính [`2026-12-28T162841Z-main-01`](../results/2026-12-28T162841Z-main-01/). Mỗi giao thức chọn một thông điệp đến muộn để thấy điều gì xảy ra với các thông điệp gửi sau nó.

## Xem log gốc

```sh
cd results/2026-12-28T162841Z-main-01/pair-01
grep '"id":174,' ws/client.jsonl ws/server.jsonl
grep '"id":139,' wt/client.jsonl wt/server.jsonl
```

## Từ log đến độ trễ

Client và server dùng hai đồng hồ khác gốc, nên phải cộng offset vào giờ gửi trước khi trừ. Offset là trung bình của hai mẫu tốt nhất trước và sau lượt đo trong `clock.json`.

| Bước | WS · ID 174 | WT · ID 139 |
|---|---:|---:|
| Lịch gửi `due_ms` | 2255,10 | 1793,80 |
| Bắt đầu gửi `send_ms` (đồng hồ client) | 2255,70 | 1794,50 |
| Offset trung bình | + 544,13 | + 580,03 |
| Giờ gửi quy về đồng hồ server | 2799,83 | 2374,53 |
| Nhận đủ 100 byte `recv_ms` (đồng hồ server) | 3030,09 | 2587,41 |
| **Độ trễ một chiều** | **230,26 ms** | **212,88 ms** |
| So với mốc 150 ms | Muộn | Muộn |

## Điều xảy ra với các thông điệp phía sau

| WS · ID | Giờ nhận (ms) | Độ trễ (ms) | | WT · ID | Giờ nhận (ms) | Độ trễ (ms) |
|---:|---:|---:|---|---:|---:|---:|
| 173 | 2891,06 | 100,83 | | 138 | 2466,44 | 102,41 |
| **174** | **3030,09** | **230,26** | | **139** | **2587,41** | **212,88** |
| 175 | 3030,10 | 219,67 | | 140 | 2486,56 | 102,53 |
| 176 | 3030,11 | 210,28 | | 141 | 2497,13 | 102,81 |
| 177 | 3030,11 | 199,88 | | 142 | 2507,54 | 103,21 |

- **WebSocket:** ID 174 đến 185 được gửi trong khoảng 110 ms nhưng server nhận gần như cùng lúc, trong chưa đầy 0,1 ms. Chín thông điệp từ 174 đến 182 đều quá 150 ms. TCP giao dữ liệu theo đúng thứ tự, nên một đoạn bị thiếu giữ lại mọi thứ phía sau.
- **WebTransport:** chỉ ID 139 đến muộn. Mười thông điệp gửi sau nó, từ 140 đến 149, tới server trước. Mỗi thông điệp có stream riêng (ID 139 dùng stream 570) nên không phải đợi nhau.

Log ứng dụng không ghi gói nào bị mất. Mất gói rồi gửi lại là cách giải thích phù hợp với các mốc thời gian và bộ đếm `dropped` trong `network.txt`, chưa phải điều log chứng minh trực tiếp.

## Từ một lượt đến bảng tổng hợp

| Cặp 1 | WS | WT |
|---|---:|---:|
| Thông điệp quá 150 ms | 130 / 1.000 = 13,0% | 36 / 1.000 = 3,6% |
| Số cụm ID muộn liên tiếp | 13 | 34 |
| p95, phần tử thứ 950 của 1.000 | 201,28 ms (ID 382) | 104,09 ms (ID 89) |
| **Δ p95 = WT − WS** | | **−97,19 ms** |

WS có ít cụm hơn nhưng mỗi cụm kéo theo khoảng 10 thông điệp. WT có 34 cụm, hầu hết chỉ một thông điệp. Với WS, hơn 5% thông điệp đến muộn nên p95 vượt 150 ms. Với WT, tỷ lệ muộn dưới 5% nên p95 nằm gần mức trễ 100 ms của mạng. **Vì vậy cần đọc p95 cùng tỷ lệ đến muộn.**

Sáu giá trị Δ, mỗi cặp một giá trị, cho median **−102,33 ms** [−115,23; −96,08] trong [`summary.json`](../results/2026-12-28T162841Z-main-01/summary.json).
