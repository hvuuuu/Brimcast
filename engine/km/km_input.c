/* GPL-3.0-or-later */
#include "km_input.h"

static int to_pos(double v) { return v <= 0 ? 0 : v >= 1 ? KM_POS_MAX : (int) (v * KM_POS_MAX + .5); }

bool km_point_to_frame(int vw, int vh, int w, int h, km_rect_t c, bool stretch, int px, int py, int *x, int *y) {
    double cw = w - c.l - c.r, ch = h - c.t - c.b;
    if (vw <= 0 || vh <= 0 || cw <= 0 || ch <= 0) return false;
    double W = vw, H = vh;                                   /* phần cửa sổ có hình */
    if (!stretch) { if (cw * vh > ch * vw) H = vw * ch / cw; else W = vh * cw / ch; }
    double u = (px + .5 - (vw - W) / 2) / W, v = (py + .5 - (vh - H) / 2) / H;
    bool in = u >= 0 && u <= 1 && v >= 0 && v <= 1;
    u = u < 0 ? 0 : u > 1 ? 1 : u; v = v < 0 ? 0 : v > 1 ? 1 : v;
    *x = to_pos((c.l + u * cw) / w); *y = to_pos((c.t + v * ch) / h);
    return in;
}

/* phím F1..F12 không gửi: F8 và F11 là của Brimcast, số còn lại iPhone không dùng */
static const uint8_t plain[0x59] = {
    [0x01] = 0x29, 0x1E, 0x1F, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x2D, 0x2E, 0x2A, 0x2B,     /* Esc 1..0 - = xoá Tab */
    [0x10] = 0x14, 0x1A, 0x08, 0x15, 0x17, 0x1C, 0x18, 0x0C, 0x12, 0x13, 0x2F, 0x30, 0x28, 0xE3,           /* QWERTYUIOP [ ] Enter Ctrl trái */
    [0x1E] = 0x04, 0x16, 0x07, 0x09, 0x0A, 0x0B, 0x0D, 0x0E, 0x0F, 0x33, 0x34, 0x35, 0xE1, 0x31,           /* ASDFGHJKL ; ' ` Shift \ */
    [0x2C] = 0x1D, 0x1B, 0x06, 0x19, 0x05, 0x11, 0x10, 0x36, 0x37, 0x38, 0xE5, 0x55, 0xE2, 0x2C, 0x39,     /* ZXCVBNM , . / Shift * Alt cách CapsLock */
    [0x47] = 0x5F, 0x60, 0x61, 0x56, 0x5C, 0x5D, 0x5E, 0x57, 0x59, 0x5A, 0x5B, 0x62, 0x63,                 /* bàn phím số */
    [0x56] = 0x64
};
uint8_t km_hid_key(unsigned s, bool ext) {
    if (!ext) return s < sizeof plain ? plain[s] : 0;
    switch (s) {
    case 0x1C: return 0x58; case 0x1D: return 0xE4; case 0x35: return 0x54; case 0x36: return 0xE5; case 0x38: return 0xE6;
    case 0x47: return 0x4A; case 0x48: return 0x52; case 0x49: return 0x4B; case 0x4B: return 0x50; case 0x4D: return 0x4F;
    case 0x4F: return 0x4D; case 0x50: return 0x51; case 0x51: return 0x4E; case 0x53: return 0x4C;
    }
    return 0;
}
