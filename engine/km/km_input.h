/* Đổi chỗ bấm trên cửa sổ thành chỗ trên màn iPhone, và phím Windows thành mã HID. Không phụ thuộc Windows để test riêng được. */
#ifndef KM_INPUT_H
#define KM_INPUT_H
#include "km_crop.h"
#define KM_POS_MAX 65535

/* view: cỡ cửa sổ, w×h: cỡ khung iPhone gửi, crop và stretch: đang cắt và kéo ra sao.
 * x, y ra 0..KM_POS_MAX tính theo cả khung iPhone. Trả về false nếu điểm nằm ngoài hình; x, y khi đó là điểm gần nhất trên hình. */
bool km_point_to_frame(int view_w, int view_h, int w, int h, km_rect_t crop, bool stretch, int px, int py, int *x, int *y);
/* mã quét bàn phím (bộ 1) thành mã HID, 0 nếu không gửi sang iPhone. Ctrl trái thành Command để Ctrl+C, Ctrl+V chạy như trên Windows */
uint8_t km_hid_key(unsigned scan, bool extended);
#endif
