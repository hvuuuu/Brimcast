/* Test chỗ bấm và mã phím, chạy được mà không cần Windows. */
#include "../km/km_input.h"
#include <stdio.h>
#include <stdlib.h>
static int fails;
#define OK(c, ...) do { if (!(c)) { fails++; printf("LOI dong %d: ", __LINE__); printf(__VA_ARGS__); puts(""); } } while (0)
static const km_rect_t none = {0, 0, 0, 0};
/* bấm vào (px, py) phải ra (fx, fy) phần nghìn của khung iPhone */
static void at(int line, int vw, int vh, int w, int h, km_rect_t c, bool st, int px, int py, int fx, int fy, bool in) {
    int x = -1, y = -1; bool i = km_point_to_frame(vw, vh, w, h, c, st, px, py, &x, &y);
    int gx = (int) (x * 1000.0 / KM_POS_MAX + .5), gy = (int) (y * 1000.0 / KM_POS_MAX + .5);
    if (i != in || abs(gx - fx) > 1 || abs(gy - fy) > 1) { fails++; printf("LOI dong %d: (%d,%d) -> %d %d trong=%d, can %d %d %d\n", line, px, py, gx, gy, i, fx, fy, in); }
}
#define AT(...) at(__LINE__, __VA_ARGS__)
int main(void) {
    /* cầm dọc giữa màn ngang: hình rộng 497 px, từ 711 tới 1208 */
    AT(1920, 1080, 1320, 2868, none, false, 960, 540, 500, 500, true);
    AT(1920, 1080, 1320, 2868, none, false, 712, 0, 1, 0, true);
    AT(1920, 1080, 1320, 2868, none, false, 1207, 1079, 999, 1000, true);
    AT(1920, 1080, 1320, 2868, none, false, 600, 540, 0, 500, false);        /* viền đen */
    AT(1920, 1080, 1320, 2868, none, false, 1500, 270, 1000, 250, false);
    /* game xoay ngang kéo cho kín màn */
    AT(3840, 2160, 2868, 1320, none, true, 0, 0, 0, 0, true);
    AT(3840, 2160, 2868, 1320, none, true, 960, 1620, 250, 750, true);
    AT(3840, 2160, 2868, 1320, none, true, 3839, 2159, 1000, 1000, true);
    /* xoay ngang, vừa khung: cao 884 px, từ 98 */
    AT(1920, 1080, 2868, 1320, none, false, 960, 98, 500, 0, true);
    AT(1920, 1080, 2868, 1320, none, false, 960, 50, 500, 0, false);
    AT(1920, 1080, 2868, 1320, none, false, 480, 319, 250, 250, true);
    /* video cắt viền hai bên 261 px: mép màn là mép video chứ không phải mép iPhone */
    AT(1920, 1080, 2868, 1320, (km_rect_t) {261, 0, 261, 0}, false, 0, 540, 91, 500, true);
    AT(1920, 1080, 2868, 1320, (km_rect_t) {261, 0, 261, 0}, false, 1919, 540, 909, 500, true);
    /* cắt lệch và kéo giãn cùng lúc */
    AT(1000, 1000, 2000, 1000, (km_rect_t) {200, 100, 800, 400}, true, 500, 500, 350, 350, true);
    /* kéo ra ngoài cửa sổ lúc đang giữ chuột */
    AT(1920, 1080, 2868, 1320, none, true, -50, 5000, 0, 1000, false);
    int x, y; OK(!km_point_to_frame(0, 0, 0, 0, none, true, 1, 1, &x, &y), "chua co hinh");

    static const struct { unsigned scan; bool ext; uint8_t hid; const char *name; } keys[] = {
        {0x1E, 0, 0x04, "A"}, {0x32, 0, 0x10, "M"}, {0x2C, 0, 0x1D, "Z"}, {0x15, 0, 0x1C, "Y"}, {0x26, 0, 0x0F, "L"}, {0x02, 0, 0x1E, "1"}, {0x0B, 0, 0x27, "0"},
        {0x0E, 0, 0x2A, "xoa"}, {0x1C, 0, 0x28, "Enter"}, {0x39, 0, 0x2C, "cach"}, {0x35, 0, 0x38, "/"}, {0x2B, 0, 0x31, "\\"}, {0x29, 0, 0x35, "`"}, {0x3A, 0, 0x39, "Caps"},
        {0x1D, 0, 0xE3, "Ctrl trai"}, {0x1D, 1, 0xE4, "Ctrl phai"}, {0x2A, 0, 0xE1, "Shift"}, {0x38, 0, 0xE2, "Alt"}, {0x01, 0, 0x29, "Esc"},
        {0x48, 1, 0x52, "len"}, {0x50, 1, 0x51, "xuong"}, {0x4B, 1, 0x50, "trai"}, {0x4D, 1, 0x4F, "phai"}, {0x48, 0, 0x60, "8 so"}, {0x53, 0, 0x63, ". so"},
        {0x42, 0, 0, "F8"}, {0x57, 0, 0, "F11"}, {0x5B, 1, 0, "Windows"}, {0x200, 0, 0, "la"} };
    for (unsigned i = 0; i < sizeof keys / sizeof *keys; i++) OK(km_hid_key(keys[i].scan, keys[i].ext) == keys[i].hid, "phim %s -> %02X", keys[i].name, km_hid_key(keys[i].scan, keys[i].ext));
    printf("%d loi\n", fails); return fails != 0;
}
