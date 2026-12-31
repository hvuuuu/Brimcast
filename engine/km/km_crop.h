/* Dò viền đen và tính vùng cắt. Không phụ thuộc GStreamer để test riêng được. */
#ifndef KM_CROP_H
#define KM_CROP_H
#include <stdbool.h>
#include <stdint.h>

typedef enum { KM_AUTO, KM_FIT, KM_FILL, KM_STRETCH } km_mode_t;
typedef enum { KM_VIDEO, KM_GAME, KM_PORTRAIT, KM_SCENES } km_scene_t;   /* có viền đen; tràn màn (game, app); cầm dọc */
typedef struct { int l, t, r, b; } km_rect_t;   /* số pixel cắt ở mỗi cạnh */

typedef struct {
    int w, h;
    km_rect_t bars;          /* viền đang áp dụng */
    km_rect_t cand;          /* viền đang chờ xác nhận */
    int64_t cand_since;      /* ms */
    int outside;             /* số lần liên tiếp thấy hình ngoài vùng cắt */
    bool expanded_once;
} km_bars_t;

void km_bars_reset(km_bars_t *s, int w, int h);
/* đo một khung (mặt phẳng Y); trả về false nếu khung tối đen, không kết luận được */
bool km_bars_measure(const uint8_t *y, int stride, int w, int h, km_rect_t *out);
/* cập nhật trạng thái; trả về true nếu viền áp dụng vừa đổi */
bool km_bars_update(km_bars_t *s, const uint8_t *y, int stride, int64_t now_ms);
/* đang xem gì; fresh: khung vừa đổi cỡ nên xét lại từ đầu; full_since: bộ nhớ riêng của hàm, -1 lúc đầu */
km_scene_t km_scene_for(const km_bars_t *s, km_scene_t now_in, bool fresh, int64_t now_ms, int64_t *full_since);
/* stretch: phần còn lại được kéo cho kín màn thay vì chừa viền */
km_rect_t km_crop_for(km_mode_t mode, km_scene_t scene, int w, int h, km_rect_t bars, double display_aspect, bool *stretch);
#endif
