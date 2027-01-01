# Brimcast

[English](../README.md)

*Trước bản 0.4.0 app này tên là Kín Màn.*

Chiếu màn iPhone lên màn hình Windows qua wifi, tự bỏ viền đen để video phủ kín màn. Miễn phí, không quảng cáo, không cần đăng nhập, không cài gì lên iPhone.

## Cài và dùng

1. Tải `Brimcast-Setup-….exe` ở mục [Releases](https://github.com/hvuuuu/Brimcast/releases) rồi cài. File chưa có chữ ký số nên Windows sẽ cảnh báo; bấm **More info**, rồi **Run anyway**.
2. Cho iPhone và máy tính vào cùng một wifi, mở app.
3. Trên iPhone: Trung tâm điều khiển, **Phản chiếu màn hình**, chọn **Brimcast**.

Có bản mới thì app tự tải về từ Releases rồi hiện nút **Cập nhật**; bấm là ghi đè đúng thư mục cũ, giữ nguyên cài đặt. Bản zip không tự cập nhật, chỉ báo.

| Kiểu hình | Làm gì |
|---|---|
| Tự động | Phủ kín màn khi xoay ngang: bỏ viền đen quanh video; game và app thì hiện đủ hình, không cắt mép, kéo cao thêm khoảng 22% trên màn 16:9. Phim màn rộng giữ đúng tỉ lệ |
| Vừa khung | Hiện đủ từng góc màn iPhone, có viền đen |
| Phủ kín | Lấp hết màn, cắt phần thừa ở mép |
| Kéo giãn | Lấp hết màn, hình bị méo |

App nhớ kiểu hình riêng cho ba tình huống: xem video, chơi game (và dùng app), cầm dọc. Đổi lúc đang xem gì thì chỉ áp dụng cho thứ đó.

Phím trên cửa sổ hình: `F1` ẩn hoặc hiện hướng dẫn phím, `F2` số liệu, `F3` đổi kiểu hình, `F8` đổi chuột phím giữa iPhone và Windows (khi đã thiết lập điều khiển), `F11` toàn màn hình. Khi hình giật ở mức Tự động, app mời bấm `F5` để kết nối lại ở mức thấp hơn.

**Báo lỗi** lưu nhật ký vào thư mục Tải xuống, đã lọc tên máy, tên iPhone và địa chỉ mạng. App không tự gửi gì đi.

## Giới hạn

- Netflix và các app phim có bản quyền ra màn đen, vì app đó chặn phản chiếu.
- Không điều khiển được iPhone từ máy tính.
- Độ phân giải chốt lúc iPhone kết nối, nên muốn đổi thì phải phản chiếu lại.
- 4K là mức app xin; iPhone tự quyết gửi bao nhiêu. Số thực nhận hiện ngay trong app.
- iPhone không thấy máy tính: tắt VPN ở cả hai bên, và tránh wifi khách.

## Tự build

App là Electron + React (`app/`). Phần nhận hình là [UxPlay](https://github.com/FDH2/UxPlay) với một bản vá nhỏ (`engine/uxplay.patch`) và phần cắt viền, chọn màn (`engine/km/`).

```
engine/build.sh                    # trên Linux (hoặc WSL): biên dịch chéo engine, ra dist-engine/
cd app && npm ci && npm run dist   # trên Windows: đóng gói app, ra app/dist/
```

Các gói cần cài ghi ở đầu `engine/build.sh`.

Test: `engine/tests/windows_check.py` chụp màn hình và đo vị trí hình. `engine/tests/fake_iphone.py` đóng vai iPhone, bắt tay và phát hình đúng giao thức AirPlay qua mạng. `engine/tests/switch_check.py` chuyển qua lại giữa phản chiếu và phát thẳng kiểu YouTube nhiều lần.

`samples/*.kmv` là luồng hình giả lập iPhone, tạo bằng `engine/tests/make_samples.py`, dùng cho nút **Phát thử** và cho test.

## Giấy phép

GPL-3.0-or-later. Xem [LICENSE](../LICENSE) và [THIRD-PARTY.md](../THIRD-PARTY.md).
