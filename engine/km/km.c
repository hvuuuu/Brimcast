/* Kín Màn – lõi điều khiển engine. GPL-3.0-or-later. */
#include "km.h"
#include <gst/video/video.h>
#include <plist/plist.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    GstElement *pipeline, *crop, *sink;
    GstPad *pad;
    gulong probe;
    char codec[8];
    GstVideoInfo info;
    bool have_info;
    km_bars_t bars;
    km_rect_t applied;
    gint64 last_scan_us;
} km_pipe_t;

#define MAX_PIPES 4
static GMutex lock;                      /* bảo vệ mọi biến bên dưới */
static km_pipe_t pipes[MAX_PIPES];
static bool enabled, active, started, demo_loop = true;
static km_mode_t mode = KM_AUTO;
static gint view_dirty = 1;
static char active_codec[8];
static char *demo_file;
static GMutex out_lock;

/* đếm cho mỗi giây */
static guint64 rx_frames, rx_bytes, last_rendered, last_dropped;
static gint64 late_min_us = G_MAXINT64, late_sum_us; static int late_n;

static const char *mode_name(km_mode_t m) {
    return m == KM_FIT ? "fit" : m == KM_FILL ? "fill" : m == KM_STRETCH ? "stretch" : "auto";
}

/* ---------- xuất JSON ---------- */
void km_json_escape(const char *in, char *out, size_t n) {
    size_t o = 0;
    for (; in && *in && o + 7 < n; in++) {
        unsigned char c = (unsigned char) *in;
        if (c == '"' || c == '\\') { out[o++] = '\\'; out[o++] = (char) c; }
        else if (c < 0x20) o += (size_t) snprintf(out + o, n - o, "\\u%04x", c);
        else out[o++] = (char) c;
    }
    out[o] = 0;
}
void km_emit(const char *fmt, ...) {
    if (!enabled) return;
    va_list ap; va_start(ap, fmt);
    char *s = g_strdup_vprintf(fmt, ap);
    va_end(ap);
    g_mutex_lock(&out_lock);
    fprintf(stdout, "@KM %s\n", s); fflush(stdout);
    g_mutex_unlock(&out_lock);
    g_free(s);
}
/* số thực luôn dùng dấu chấm, kể cả khi máy đặt vùng Việt Nam */
static const char *num(char *buf, double v) { return g_ascii_formatd(buf, 32, "%.1f", v); }

/* ---------- cấu hình ---------- */
void km_enable(void) { enabled = true; }
bool km_enabled(void) { return enabled; }

static bool set_mode(const char *v) {
    km_mode_t m;
    if (!strcmp(v, "auto")) m = KM_AUTO; else if (!strcmp(v, "fit")) m = KM_FIT;
    else if (!strcmp(v, "fill")) m = KM_FILL; else if (!strcmp(v, "stretch")) m = KM_STRETCH;
    else return false;
    g_mutex_lock(&lock); mode = m; g_mutex_unlock(&lock);
    km_view_changed();
    km_emit("{\"ev\":\"mode\",\"mode\":\"%s\"}", mode_name(m));
    return true;
}
void km_cycle_mode(void) {
    static const char *next[] = { "fit", "fill", "stretch", "auto" };   /* auto→fit→fill→stretch→auto */
    g_mutex_lock(&lock); km_mode_t m = mode; g_mutex_unlock(&lock);
    set_mode(next[m]);
}
bool km_set_option(const char *k, const char *v) {
    if (!strcmp(k, "mode")) return set_mode(v);
    if (!strcmp(k, "demo")) { g_free(demo_file); demo_file = g_strdup(v); return true; }
    if (!strcmp(k, "demo-once")) { demo_loop = false; return true; }
    km_window_command(k, v);
    return true;
}
void km_view_changed(void) { g_atomic_int_set(&view_dirty, 1); }

/* ---------- pipeline ---------- */
const char *km_pipeline_tail(void) {
#ifdef _WIN32
    return "videoconvert ! video/x-raw,format=(string){NV12,I420} ! videocrop name=km_crop ! ";
#else   /* sink X11 không nhận NV12 */
    return "videoconvert ! video/x-raw,format=(string){NV12,I420} ! videocrop name=km_crop ! videoconvert ! videoscale ! ";
#endif
}

/* gọi khi đang giữ lock; trả về true nếu cần đặt lại videocrop */
static bool recompute(km_pipe_t *p, km_rect_t *out) {
    int w = GST_VIDEO_INFO_WIDTH(&p->info), h = GST_VIDEO_INFO_HEIGHT(&p->info);
    km_rect_t c = km_crop_for(mode, w, h, p->bars.bars, km_window_aspect());
    if (!memcmp(&c, &p->applied, sizeof c)) return false;
    p->applied = c; *out = c;
    return true;
}

static GstPadProbeReturn on_frame(GstPad *pad, GstPadProbeInfo *pi, gpointer data) {
    km_pipe_t *p = data;
    (void) pad;
    if (GST_PAD_PROBE_INFO_TYPE(pi) & GST_PAD_PROBE_TYPE_EVENT_DOWNSTREAM) {
        GstEvent *e = GST_PAD_PROBE_INFO_EVENT(pi);
        if (GST_EVENT_TYPE(e) == GST_EVENT_CAPS) {
            GstCaps *caps; gst_event_parse_caps(e, &caps);
            GstVideoInfo vi;
            if (gst_video_info_from_caps(&vi, caps)) {
                g_mutex_lock(&lock);
                bool changed = !p->have_info || vi.width != p->info.width || vi.height != p->info.height;
                p->info = vi; p->have_info = true;
                if (changed) km_bars_reset(&p->bars, vi.width, vi.height);
                /* bỏ vùng cắt cũ trước khi khung cỡ mới đi qua */
                if (changed) memset(&p->applied, 0, sizeof p->applied);
                g_mutex_unlock(&lock);
                if (changed) {
                    g_object_set(p->crop, "left", 0, "right", 0, "top", 0, "bottom", 0, NULL);
                    km_view_changed();
                    km_emit("{\"ev\":\"video\",\"w\":%d,\"h\":%d,\"codec\":\"%s\"}", vi.width, vi.height, p->codec);
                }
            }
        }
        return GST_PAD_PROBE_OK;
    }
    if (!p->have_info) return GST_PAD_PROBE_OK;

    gint64 now = g_get_monotonic_time();
    bool dirty = g_atomic_int_compare_and_exchange(&view_dirty, 1, 0);
    if (now - p->last_scan_us >= 100000) {
        p->last_scan_us = now;
        GstVideoFrame f;
        if (gst_video_frame_map(&f, &p->info, GST_PAD_PROBE_INFO_BUFFER(pi), GST_MAP_READ)) {
            g_mutex_lock(&lock);
            if (km_bars_update(&p->bars, GST_VIDEO_FRAME_PLANE_DATA(&f, 0),
                               GST_VIDEO_FRAME_PLANE_STRIDE(&f, 0), now / 1000)) dirty = true;
            g_mutex_unlock(&lock);
            gst_video_frame_unmap(&f);
        }
    }
    if (dirty) {
        km_rect_t c;
        g_mutex_lock(&lock);
        bool set = recompute(p, &c);
        bool keep = mode != KM_STRETCH;
        g_mutex_unlock(&lock);
        if (set) {
            g_object_set(p->crop, "left", c.l, "right", c.r, "top", c.t, "bottom", c.b, NULL);
            km_emit("{\"ev\":\"crop\",\"l\":%d,\"t\":%d,\"r\":%d,\"b\":%d}", c.l, c.t, c.r, c.b);
        }
        if (p->sink && g_object_class_find_property(G_OBJECT_GET_CLASS(p->sink), "force-aspect-ratio"))
            g_object_set(p->sink, "force-aspect-ratio", keep, NULL);
    }
    return GST_PAD_PROBE_OK;
}

static GstElement *find_sink(GstElement *pipeline) {
    GstIterator *it = gst_bin_iterate_sinks(GST_BIN(pipeline));
    GValue v = G_VALUE_INIT; GstElement *r = NULL;
    if (gst_iterator_next(it, &v) == GST_ITERATOR_OK) { r = GST_ELEMENT(g_value_dup_object(&v)); g_value_unset(&v); }
    gst_iterator_free(it);
    return r;
}

void km_attach(GstElement *pipeline, const char *codec) {
    if (!enabled || !pipeline) return;
    km_pipe_t *p = NULL;
    g_mutex_lock(&lock);
    for (int i = 0; i < MAX_PIPES && !p; i++) if (!pipes[i].pipeline) p = &pipes[i];
    if (p) { memset(p, 0, sizeof *p); p->pipeline = pipeline; g_strlcpy(p->codec, codec, sizeof p->codec); }
    g_mutex_unlock(&lock);
    if (!p) return;
    if (!strcmp(codec, "hls")) {
        g_object_get(pipeline, "video-sink", &p->sink, NULL);
        return;
    }
    p->sink = find_sink(pipeline);
    p->crop = gst_bin_get_by_name(GST_BIN(pipeline), "km_crop");
    if (p->crop) {
        p->pad = gst_element_get_static_pad(p->crop, "sink");
        p->probe = gst_pad_add_probe(p->pad, GST_PAD_PROBE_TYPE_BUFFER | GST_PAD_PROBE_TYPE_EVENT_DOWNSTREAM, on_frame, p, NULL);
    }
}
/* gọi sau khi pipeline đã về NULL nên không còn khung nào chạy qua probe */
void km_detach(GstElement *pipeline) {
    if (!enabled) return;
    for (int i = 0; i < MAX_PIPES; i++) {
        km_pipe_t *p = &pipes[i];
        if (p->pipeline != pipeline) continue;
        if (p->pad) { gst_pad_remove_probe(p->pad, p->probe); gst_object_unref(p->pad); }
        g_mutex_lock(&lock);
        GstElement *crop = p->crop, *sink = p->sink;
        memset(p, 0, sizeof *p);
        g_mutex_unlock(&lock);
        if (crop) gst_object_unref(crop);
        if (sink) gst_object_unref(sink);
    }
}

void km_stream_begin(const char *codec, int w, int h) {
    if (!enabled) return;
    g_mutex_lock(&lock);
    bool was = active; active = true;
    g_strlcpy(active_codec, codec, sizeof active_codec);
    if (!was) { rx_frames = rx_bytes = last_rendered = last_dropped = 0; late_min_us = G_MAXINT64; late_sum_us = 0; late_n = 0; }
    g_mutex_unlock(&lock);
    km_view_changed();
    if (!was) { km_emit("{\"ev\":\"stream\",\"on\":true,\"codec\":\"%s\",\"w\":%d,\"h\":%d}", codec, w, h); km_window_show(true); }
}
void km_stream_end(void) {
    if (!enabled) return;
    g_mutex_lock(&lock); bool was = active; active = false; g_mutex_unlock(&lock);
    if (was) { km_emit("{\"ev\":\"stream\",\"on\":false}"); km_window_show(false); }
}
void km_frame_received(int bytes, uint64_t ntp_ns) {
    if (!enabled) return;
    gint64 late = g_get_real_time() - (gint64) (ntp_ns / 1000);
    g_mutex_lock(&lock);
    rx_frames++; rx_bytes += (guint64) bytes;
    if (ntp_ns) { if (late < late_min_us) late_min_us = late; late_sum_us += late; late_n++; }
    g_mutex_unlock(&lock);
}

static gboolean on_second(gpointer d) {
    (void) d;
    static gint64 prev; gint64 now = g_get_monotonic_time();
    double dt = prev ? (now - prev) / 1e6 : 1.0; prev = now;
    if (dt <= 0) dt = 1;
    g_mutex_lock(&lock);
    if (!active) { g_mutex_unlock(&lock); return G_SOURCE_CONTINUE; }
    km_pipe_t *p = NULL;
    for (int i = 0; i < MAX_PIPES; i++) if (pipes[i].pipeline && !strcmp(pipes[i].codec, active_codec)) p = &pipes[i];
    GstElement *sink = p && p->sink ? gst_object_ref(p->sink) : NULL;
    guint64 f = rx_frames, b = rx_bytes; rx_frames = rx_bytes = 0;
    double late = late_n ? (late_sum_us / late_n - late_min_us) / 1000.0 : 0; late_sum_us = 0; late_n = 0;
    if (late_min_us != G_MAXINT64) late_min_us += 100;      /* đồng hồ hai máy trôi dần, đừng tính nhầm thành trễ */
    km_rect_t c = {0, 0, 0, 0}; int w = 0, h = 0;
    if (p) { c = p->applied; if (p->have_info) { w = p->info.width; h = p->info.height; } }
    const char *mn = mode_name(mode);
    g_mutex_unlock(&lock);

    guint64 rendered = 0, dropped = 0;
    if (sink) {
        GstStructure *st = NULL;
        if (g_object_class_find_property(G_OBJECT_GET_CLASS(sink), "stats")) g_object_get(sink, "stats", &st, NULL);
        if (st) { gst_structure_get_uint64(st, "rendered", &rendered); gst_structure_get_uint64(st, "dropped", &dropped); gst_structure_free(st); }
        if (!w) {                       /* HLS: lấy cỡ hình từ sink */
            GstPad *sp = gst_element_get_static_pad(sink, "sink");
            GstCaps *caps = sp ? gst_pad_get_current_caps(sp) : NULL;
            if (caps) { gst_structure_get_int(gst_caps_get_structure(caps, 0), "width", &w); gst_structure_get_int(gst_caps_get_structure(caps, 0), "height", &h); gst_caps_unref(caps); }
            if (sp) gst_object_unref(sp);
        }
        gst_object_unref(sink);
    }
    guint64 dr = rendered >= last_rendered ? rendered - last_rendered : rendered;
    guint64 dd = dropped >= last_dropped ? dropped - last_dropped : dropped;
    last_rendered = rendered; last_dropped = dropped;
    char a[32], s[32], m[32], l[32];
    km_emit("{\"ev\":\"stats\",\"rx\":%s,\"shown\":%s,\"dropped\":%" G_GUINT64_FORMAT ",\"mbps\":%s,\"late\":%s,"
            "\"w\":%d,\"h\":%d,\"codec\":\"%s\",\"mode\":\"%s\",\"crop\":[%d,%d,%d,%d]}",
            num(a, f / dt), num(s, dr / dt), dd, num(m, b * 8 / dt / 1e6), num(l, late), w, h, active_codec, mn, c.l, c.t, c.r, c.b);
    return G_SOURCE_CONTINUE;
}

/* ---------- sự kiện kết nối ---------- */
void km_client(const char *name, const char *model) {
    char n[256], m[128]; km_json_escape(name, n, sizeof n); km_json_escape(model, m, sizeof m);
    km_emit("{\"ev\":\"client\",\"name\":\"%s\",\"model\":\"%s\"}", n, m);
}
void km_connections(int n) { km_emit("{\"ev\":\"connections\",\"n\":%d}", n); }
void km_error(const char *code, const char *detail) {
    char d[512]; km_json_escape(detail, d, sizeof d);
    km_emit("{\"ev\":\"error\",\"code\":\"%s\",\"detail\":\"%s\"}", code, d);
}
void km_ready(int port) { km_emit("{\"ev\":\"ready\",\"port\":%d}", port); }

/* báo cáo mỗi giây từ iPhone: chỉ chuyển các trường là số */
void km_client_report(void *node) {
    if (!enabled || !node || plist_get_node_type((plist_t) node) != PLIST_DICT) return;
    GString *s = g_string_new("{\"ev\":\"report\",\"data\":{");
    plist_dict_iter it = NULL; plist_dict_new_iter((plist_t) node, &it);
    bool first = true;
    for (;;) {
        char *k = NULL; plist_t v = NULL;
        plist_dict_next_item((plist_t) node, it, &k, &v);
        if (!v) { free(k); break; }
        char buf[G_ASCII_DTOSTR_BUF_SIZE] = "", key[96];
        plist_type t = plist_get_node_type(v);
        if (t == PLIST_UINT) { uint64_t u; plist_get_uint_val(v, &u); g_snprintf(buf, sizeof buf, "%" G_GINT64_FORMAT, (gint64) u); }
        else if (t == PLIST_REAL) { double d; plist_get_real_val(v, &d); if (d == d && d < 1e300 && d > -1e300) g_ascii_formatd(buf, sizeof buf, "%.3f", d); }
        if (*buf) { km_json_escape(k, key, sizeof key); g_string_append_printf(s, "%s\"%s\":%s", first ? "" : ",", key, buf); first = false; }
        free(k);
    }
    free(it);
    g_string_append(s, "}}");
    km_emit("%s", s->str);
    g_string_free(s, TRUE);
}

/* ---------- lệnh từ app ---------- */
static gpointer stdin_thread(gpointer d) {
    (void) d;
    char line[512];
    while (fgets(line, sizeof line, stdin)) {
        g_strstrip(line);
        if (!*line) continue;
        char *arg = strchr(line, ' ');
        if (arg) *arg++ = 0; else arg = "";
        if (!strcmp(line, "quit")) break;
        if (!km_set_option(line, arg)) km_error("bad-command", line);
    }
    km_request_quit();                   /* app đóng hoặc bảo thoát */
    return NULL;
}

/* ---------- phát thử, không cần iPhone ----------
 * File .kmv: "KMV1" | u8 h265 | u8 fps | u16 rộng | u16 cao, rồi lặp [u32 dài][một khung Annex-B]; số little-endian */
#include "../renderers/video_renderer.h"
static gpointer demo_thread(gpointer d) {
    gchar *buf = NULL; gsize len = 0; GError *err = NULL;
    (void) d;
    if (!g_file_get_contents(demo_file, &buf, &len, &err)) { km_error("demo", err->message); g_error_free(err); return NULL; }
    const guint8 *b = (const guint8 *) buf;
    if (len < 10 || memcmp(b, "KMV1", 4)) { km_error("demo", "bad file"); g_free(buf); return NULL; }
    bool h265 = b[4]; int fps = b[5] ? b[5] : 60; int w = b[6] | b[7] << 8, h = b[8] | b[9] << 8;
    g_usleep(300000);
    video_geometry_t g; memset(&g, 0, sizeof g);
    g.width = g.width_source = w; g.height = g.height_source = h;
    if (video_renderer_choose_codec_and_size(false, h265, &g) < 0) { km_error("demo", "codec"); g_free(buf); return NULL; }
    gint64 t0 = g_get_monotonic_time(), r0 = g_get_real_time(); guint64 n = 0;
    do {
        for (gsize o = 10; o + 4 <= len;) {
            guint32 sz = b[o] | b[o + 1] << 8 | b[o + 2] << 16 | (guint32) b[o + 3] << 24; o += 4;
            if (!sz || o + sz > len) break;
            gint64 due = (gint64) (n * 1000000 / fps), wait = t0 + due - g_get_monotonic_time();
            if (wait > 0) g_usleep((gulong) wait);
            int isz = (int) sz, nal = 1; uint64_t ntp = (uint64_t) (r0 + due) * 1000;
            video_renderer_render_buffer((unsigned char *) (b + o), &isz, &nal, &ntp);
            o += sz; n++;
        }
    } while (demo_loop);
    km_emit("{\"ev\":\"demo-done\",\"frames\":%" G_GUINT64_FORMAT "}", n);
    g_free(buf);
    return NULL;
}

void km_start(void) {
    if (!enabled || started) return;
    started = true;
    uintptr_t h = km_window_create();
    if (h) video_renderer_set_window_handle(h);
    g_timeout_add(1000, on_second, NULL);
    g_thread_unref(g_thread_new("km-stdin", stdin_thread, NULL));
    if (demo_file) g_thread_unref(g_thread_new("km-demo", demo_thread, NULL));
}
void km_shutdown(void) { if (started) km_window_destroy(); }
