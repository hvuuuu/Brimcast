#include "km_crop.h"
#include <string.h>
#include <math.h>
#include <stdlib.h>

#define BLACK 24             /* đen dải hẹp là 16, dải rộng là 0; chừa chỗ cho nhiễu nén */
#define FIRST_MS 700         /* lần cắt đầu tiên */
#define AGAIN_MS 2500        /* sau khi từng phải nới ra, vd thanh điều khiển vừa hiện */

static int imin(int a, int b) { return a < b ? a : b; }
static int imax(int a, int b) { return a > b ? a : b; }

void km_bars_reset(km_bars_t *s, int w, int h) {
    memset(s, 0, sizeof *s);
    s->w = w; s->h = h; s->cand_since = -1;
}

static bool col_black(const uint8_t *y, int stride, int x, int h, int step) {
    for (int j = step / 2; j < h; j += step) if (y[(size_t) j * stride + x] > BLACK) return false;
    return true;
}
static bool row_black(const uint8_t *y, int stride, int j, int w, int step) {
    const uint8_t *p = y + (size_t) j * stride;
    for (int i = step / 2; i < w; i += step) if (p[i] > BLACK) return false;
    return true;
}

bool km_bars_measure(const uint8_t *y, int stride, int w, int h, km_rect_t *out) {
    int sv = imax(1, h / 180), sh = imax(1, w / 320);
    int l = 0, r = 0, t = 0, b = 0;
    while (l < w && col_black(y, stride, l, h, sv)) l += 2;
    if (l >= w) return false;
    while (r < w - 1 && col_black(y, stride, w - 1 - r, h, sv)) r += 2;
    while (t < h && row_black(y, stride, t, w, sh)) t += 2;
    if (t >= h) return false;
    while (b < h - 1 && row_black(y, stride, h - 1 - b, w, sh)) b += 2;
    out->l = l; out->r = r; out->t = t; out->b = b;
    return true;
}

/* Chỉ tin viền đối xứng và phần còn lại có tỉ lệ phim/video quen thuộc,
 * để cảnh tối trong phim không làm hình phóng ra phóng vào. */
static bool plausible(int w, int h, km_rect_t m, km_rect_t *out) {
    static const double known[] = { 4.0/3, 1.43, 1.5, 14.0/9, 1.6, 1.66, 16.0/9, 1.85, 1.9,
                                    2.0, 2.1, 2.2, 2.35, 2.39, 2.55, 2.76 };
    int tolx = imax(6, w * 15 / 1000), toly = imax(6, h * 15 / 1000);
    km_rect_t c = {0, 0, 0, 0};
    if (abs(m.l - m.r) > tolx || abs(m.t - m.b) > toly) return false;
    c.l = c.r = imin(m.l, m.r) & ~1;
    c.t = c.b = imin(m.t, m.b) & ~1;
    if (c.l < tolx) c.l = c.r = 0;
    if (c.t < toly) c.t = c.b = 0;
    if (!c.l && !c.t) { *out = c; return true; }
    int cw = w - 2 * c.l, ch = h - 2 * c.t;
    if (cw < w / 2 || ch < h / 2) return false;
    double a = (double) cw / ch;
    for (unsigned i = 0; i < sizeof known / sizeof *known; i++)
        if (fabs(a / known[i] - 1.0) < 0.015) { *out = c; return true; }
    return false;
}

static bool near_rect(km_rect_t a, km_rect_t b, int tol) {
    return abs(a.l - b.l) <= tol && abs(a.t - b.t) <= tol && abs(a.r - b.r) <= tol && abs(a.b - b.b) <= tol;
}

bool km_bars_update(km_bars_t *s, const uint8_t *y, int stride, int64_t now) {
    if (s->h >= s->w) return false;          /* iPhone đang dọc: không dò */
    km_rect_t m, c;
    if (!km_bars_measure(y, stride, s->w, s->h, &m)) { s->cand_since = -1; return false; }

    /* có hình nằm ngoài vùng đang giữ: nới ra gần như ngay, chỉ ở chiều bị lấn */
    const int tol = 6;
    bool ox = m.l < s->bars.l - tol || m.r < s->bars.r - tol;
    bool oy = m.t < s->bars.t - tol || m.b < s->bars.b - tol;
    if (ox || oy) {
        s->cand_since = -1;
        if (++s->outside < 2) return false;
        s->outside = 0; s->expanded_once = true;
        if (ox) s->bars.l = s->bars.r = 0;
        if (oy) s->bars.t = s->bars.b = 0;
        return true;
    }
    s->outside = 0;

    if (!plausible(s->w, s->h, m, &c) || near_rect(c, s->bars, tol)) { s->cand_since = -1; return false; }
    if (s->cand_since < 0 || !near_rect(c, s->cand, tol)) { s->cand = c; s->cand_since = now; return false; }
    bool cropped = s->bars.l || s->bars.t;
    int64_t wait = (cropped || s->expanded_once) ? AGAIN_MS : FIRST_MS;
    if (now - s->cand_since < wait) return false;
    s->bars = s->cand; s->cand_since = -1;
    return true;
}

#define GAME_MS 7000         /* thanh điều khiển video hiện lên cũng làm mất viền chừng 5-6 giây, đừng tưởng là game */

km_scene_t km_scene_for(const km_bars_t *s, km_scene_t in, bool fresh, int64_t now, int64_t *since) {
    if (s->h >= s->w) { *since = -1; return KM_PORTRAIT; }
    if (s->bars.l || s->bars.t) { *since = -1; return KM_VIDEO; }
    if (fresh || in != KM_VIDEO) { *since = -1; return KM_GAME; }
    if (*since < 0) *since = now;
    return now - *since < GAME_MS ? KM_VIDEO : KM_GAME;
}

#define EDGE 0.06             /* Tự động được cắt tối đa 6% mỗi mép: iPhone chừa sẵn khoảng 6,5% mỗi bên cho phần tai thỏ */
#define MAX_STRETCH 1.10      /* rồi kéo thêm tối đa 10%, lúc thanh điều khiển video che mất viền */
#define GAME_STRETCH 1.25     /* game và app: không cắt gì vì nút nằm sát mép, chỉ kéo cho kín. iPhone trên màn 16:9 cần 1,22 */

static void crop_to(km_rect_t *c, int cw, int ch, double da) {
    double a = (double) cw / ch;
    if (a > da) { int x = (int) ((cw - ch * da) / 2); c->l += x; c->r += x; }
    else        { int x = (int) ((ch - cw / da) / 2); c->t += x; c->b += x; }
}

km_rect_t km_crop_for(km_mode_t mode, km_scene_t scene, int w, int h, km_rect_t bars, double da, bool *stretch) {
    const km_rect_t none = {0, 0, 0, 0};
    *stretch = mode == KM_STRETCH;
    if (mode == KM_FIT || w <= 0 || h <= 0 || da <= 0) return none;
    km_rect_t c = bars;
    int cw = w - c.l - c.r, ch = h - c.t - c.b;
    if (cw < 16 || ch < 16) return none;
    double a = (double) cw / ch;
    bool same_orientation = (a < 1.0) == (da < 1.0);
    if (mode == KM_FILL && same_orientation) crop_to(&c, cw, ch, da);
    else if (mode == KM_AUTO && same_orientation) {
        double over = a > da ? a / da : da / a;               /* cần bỏ hoặc kéo bao nhiêu lần */
        double keep = 1.0 - 2 * EDGE;
        bool whole = !bars.l && !bars.t && !bars.r && !bars.b;
        if (scene == KM_GAME && whole) *stretch = over <= GAME_STRETCH;
        else if (over * keep <= 1.0) crop_to(&c, cw, ch, da);      /* chỉ cần cắt chút mép */
        else if (whole && a > da && over * keep <= MAX_STRETCH) {     /* video đang hiện thanh điều khiển */
            int x = (int) (cw * EDGE); c.l += x; c.r += x; *stretch = true;
        }                                                     /* phim màn rộng: giữ nguyên */
    }
    c.l &= ~1; c.r &= ~1; c.t &= ~1; c.b &= ~1;
    return c;
}
