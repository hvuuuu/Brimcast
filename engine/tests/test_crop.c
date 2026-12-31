/* Test phần dò viền và cắt hình, chạy được mà không cần GStreamer. */
#include "../km/km_crop.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static int fails;
#define OK(c, ...) do { if (!(c)) { fails++; printf("LOI dong %d: ", __LINE__); printf(__VA_ARGS__); puts(""); } } while (0)
enum { W = 2346, H = 1080 };
static uint8_t img[W * H];
static void paint(int l, int t, int r, int b, int bright) {
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
        bool in = x >= l && x < W - r && y >= t && y < H - b;
        img[y * W + x] = in ? (uint8_t) (bright + (x * 7 + y * 13) % 60) : (uint8_t) (rand() % 6 + 14);   /* đen có nhiễu */
    }
}
static int run(km_bars_t *s, int64_t from, int64_t ms) { int n = 0; for (int64_t t = from; t < from + ms; t += 100) n += km_bars_update(s, img, W, t); return n; }
int main(void) {
    const double da = 16.0 / 9;
    km_bars_t s; km_rect_t c; bool st;
    /* video 16:9 giữa khung iPhone: cắt đúng 213 px mỗi bên, phủ kín */
    km_bars_reset(&s, W, H); paint(213, 0, 213, 0, 80);
    run(&s, 0, 500); OK(s.bars.l == 0, "cat qua som");
    run(&s, 500, 1000); c = km_crop_for(KM_AUTO, KM_VIDEO, W, H, s.bars, da, &st);
    OK(abs(c.l - 213) <= 4 && abs(c.r - 213) <= 4 && c.t <= 4, "16:9 -> %d %d %d %d", c.l, c.t, c.r, c.b);
    double a = (double) (W - c.l - c.r) / (H - c.t - c.b); OK(a > da * .995 && a < da * 1.005, "ti le %f", a);
    /* thanh điều khiển sáng lên ở viền: nới ra trong 0.2 s, rồi phải đợi lâu hơn mới cắt lại */
    paint(0, 0, 0, 0, 80); run(&s, 2000, 200); OK(s.bars.l == 0, "chua noi ra");
    paint(213, 0, 213, 0, 80); run(&s, 3000, 2000); OK(s.bars.l == 0, "cat lai qua som"); run(&s, 5000, 1200); OK(s.bars.l > 200, "khong cat lai");
    /* cảnh tối hẳn: giữ nguyên */
    paint(W, H, 0, 0, 0); OK(run(&s, 7000, 5000) == 0, "canh toi lam doi vung cat");
    /* cảnh tối, chỉ một vật sáng lệch bên: không được cắt thêm */
    paint(300, 200, 1400, 300, 80); OK(run(&s, 13000, 5000) == 0, "vat sang lech lam doi vung cat");
    /* vật sáng ở giữa, tỉ lệ lạ */
    paint(700, 300, 700, 300, 80); OK(run(&s, 19000, 5000) == 0, "vat sang giua lam doi vung cat");
    /* phim 2.39 trong khung 16:9: viền cả bốn phía */
    int fh = (int) (1920 / 2.39), tb = (H - fh) / 2;
    km_bars_reset(&s, W, H); paint(213, tb, 213, tb, 60); run(&s, 0, 1500); c = km_crop_for(KM_AUTO, KM_VIDEO, W, H, s.bars, da, &st);
    OK(abs(c.l - 213) <= 4 && abs(c.t - tb) <= 4 && !st, "2.39 -> %d %d", c.l, c.t);
    /* phụ đề nằm trong viền dưới: không cắt mất phụ đề */
    for (int k = 0; k < 36; k++) memset(img + (H - 80 + k) * W + 900, 220, 400); run(&s, 2000, 300); OK(s.bars.b == 0 && s.bars.l > 200, "phu de bi cat: b=%d l=%d", s.bars.b, s.bars.l);
    /* game tràn viền: Auto hiện đủ hình, không cắt pixel nào, chỉ kéo cho kín */
    km_bars_reset(&s, W, H); paint(0, 0, 0, 0, 80); run(&s, 0, 3000);
    c = km_crop_for(KM_AUTO, KM_GAME, W, H, s.bars, da, &st); OK(!c.l && !c.r && !c.t && !c.b && st, "auto game: cat %d, keo %d", c.l, st);
    c = km_crop_for(KM_AUTO, KM_GAME, 3840, 1768, s.bars, da, &st); OK(!c.l && !c.r && !c.t && !c.b && st, "game 4K: cat %d, keo %d", c.l, st);
    c = km_crop_for(KM_AUTO, KM_GAME, W, H, s.bars, 21.0 / 9, &st); OK(!c.l && !c.t && st, "game tren man 21:9: cat %d %d", c.l, c.t);
    c = km_crop_for(KM_AUTO, KM_GAME, 1440, 1080, s.bars, da, &st); OK(!c.l && !c.t && !st, "khung 4:3 bi keo qua tay");
    /* thanh điều khiển video che mất viền: chưa coi là game nên vẫn cắt nhẹ như trước */
    c = km_crop_for(KM_AUTO, KM_VIDEO, W, H, s.bars, da, &st); OK(c.l == 140 && c.r == 140 && !c.t && st, "video hien thanh dieu khien: cat %d", c.l);
    /* video m từng xem: 1.84 và 1.90, trước đây chừa viền mỏng trên dưới */
    c = km_crop_for(KM_AUTO, KM_VIDEO, 3840, 1768, (km_rect_t) {292, 0, 292, 0}, da, &st); a = (3840.0 - c.l - c.r) / (1768 - c.t - c.b); OK(!st && a > da * .997 && a < da * 1.003, "1.84 -> %f", a);
    c = km_crop_for(KM_AUTO, KM_VIDEO, 3840, 1768, (km_rect_t) {298, 32, 298, 32}, da, &st); a = (3840.0 - c.l - c.r) / (1768 - c.t - c.b); OK(!st && a > da * .997 && a < da * 1.003, "1.90 -> %f", a);
    c = km_crop_for(KM_FILL, KM_VIDEO, W, H, s.bars, da, &st); OK(c.l == 212 && c.r == 212 && !c.t, "fill %d %d", c.l, c.t);
    c = km_crop_for(KM_FIT, KM_VIDEO, W, H, s.bars, da, &st); OK(!c.l && !c.t, "fit");
    /* iPhone dọc: Fill không được cắt mất gần hết hình */
    c = km_crop_for(KM_FILL, KM_PORTRAIT, 498, 1080, (km_rect_t) {0,0,0,0}, da, &st); OK(!c.l && !c.t, "doc bi cat");
    c = km_crop_for(KM_AUTO, KM_PORTRAIT, 498, 1080, (km_rect_t) {0,0,0,0}, da, &st); OK(!c.l && !c.t && !st, "auto doc bi cat");
    /* tình huống: video có viền, game tràn màn, cầm dọc */
    int64_t since = -1; km_bars_reset(&s, W, H);
    OK(km_scene_for(&s, KM_PORTRAIT, true, 0, &since) == KM_GAME, "tran man phai la game");
    s.bars.l = s.bars.r = 213; OK(km_scene_for(&s, KM_GAME, false, 1000, &since) == KM_VIDEO, "co vien phai la video");
    s.bars.l = s.bars.r = 0;                         /* thanh điều khiển hiện lên */
    OK(km_scene_for(&s, KM_VIDEO, false, 2000, &since) == KM_VIDEO && km_scene_for(&s, KM_VIDEO, false, 8000, &since) == KM_VIDEO, "doi sang game qua som");
    OK(km_scene_for(&s, KM_VIDEO, false, 9100, &since) == KM_GAME, "khong nhan ra game");
    OK(km_scene_for(&s, KM_VIDEO, true, 9200, &since) == KM_GAME, "khung moi phai xet lai ngay");
    km_bars_reset(&s, 498, 1080); OK(km_scene_for(&s, KM_VIDEO, false, 0, &since) == KM_PORTRAIT, "doc");
    printf(fails ? "%d loi\n" : "crop: dat het\n", fails);
    return fails != 0;
}
