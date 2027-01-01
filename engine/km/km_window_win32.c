/* Cửa sổ hình trên Windows: chọn màn, toàn màn hình, đổi chế độ màn. GPL-3.0-or-later. */
#ifdef _WIN32
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define COBJMACROS
#include <winsock2.h>
#include <windows.h>
#include <windowsx.h>
#include <initguid.h>
#include <shobjidl.h>
#include <stdio.h>
#include "km.h"
#include "km_input.h"

#define WM_KM_CMD  (WM_APP + 1)
#define WM_KM_SHOW (WM_APP + 2)
#define WM_KM_QUIT (WM_APP + 3)
#define TIMER_CURSOR 1

static HWND hwnd;
static HANDLE thread, ready;
static bool visible, fullscreen = true, ontop, mode_changed;
static WCHAR device[32];                 /* \\.\DISPLAYn; rỗng là màn chính */
static WCHAR changed_device[32];
static int want_w, want_h, want_hz;      /* 0: giữ nguyên */
static RECT win_rect;                    /* vị trí khi không toàn màn hình */
static bool have_win_rect;
static volatile LONG view_w = 1920, view_h = 1080;
static ITaskbarList2 *taskbar;
static POINT last_mouse;
static bool cursor_hidden;
static bool control;                     /* chuột và phím đi tới iPhone */
static bool plain_keys = true;           /* nhận cả phím chữ M, F, S, H, R, Esc và bấm đúp. Ai dùng điều khiển thì tắt:
                                            cùng một phím lúc thì gõ vào iPhone, lúc thì đổi app, rất dễ nhầm */

typedef struct { char cmd[32]; char arg[256]; } msg_t;

static void utf8(const WCHAR *w, char *out, int n) { if (!WideCharToMultiByte(CP_UTF8, 0, w, -1, out, n, NULL, NULL)) out[0] = 0; }

/* ---------- danh sách màn hình ---------- */
static void friendly_name(const WCHAR *dev, WCHAR *out, size_t n) {
    UINT32 np = 0, nm = 0;
    out[0] = 0;
    if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &np, &nm)) return;
    DISPLAYCONFIG_PATH_INFO *p = calloc(np + 1, sizeof *p);
    DISPLAYCONFIG_MODE_INFO *m = calloc(nm + 1, sizeof *m);
    if (p && m && !QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &np, p, &nm, m, NULL))
        for (UINT32 i = 0; i < np; i++) {
            DISPLAYCONFIG_SOURCE_DEVICE_NAME s = {0};
            s.header.type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME; s.header.size = sizeof s;
            s.header.adapterId = p[i].sourceInfo.adapterId; s.header.id = p[i].sourceInfo.id;
            if (DisplayConfigGetDeviceInfo(&s.header) || wcscmp(s.viewGdiDeviceName, dev)) continue;
            DISPLAYCONFIG_TARGET_DEVICE_NAME t = {0};
            t.header.type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME; t.header.size = sizeof t;
            t.header.adapterId = p[i].targetInfo.adapterId; t.header.id = p[i].targetInfo.id;
            if (!DisplayConfigGetDeviceInfo(&t.header)) { wcsncpy(out, t.monitorFriendlyDeviceName, n - 1); out[n - 1] = 0; }
            break;
        }
    free(p); free(m);
}

typedef struct { GString *s; bool first; } enum_t;
static BOOL CALLBACK each_monitor(HMONITOR hm, HDC dc, LPRECT r, LPARAM lp) {
    enum_t *e = (enum_t *) lp; (void) dc; (void) r;
    MONITORINFOEXW mi; mi.cbSize = sizeof mi;
    if (!GetMonitorInfoW(hm, (MONITORINFO *) &mi)) return TRUE;
    WCHAR fw[64]; char dev[64], name[128], jd[128], jn[256];
    friendly_name(mi.szDevice, fw, 64);
    utf8(mi.szDevice, dev, sizeof dev); utf8(fw, name, sizeof name);
    km_json_escape(dev, jd, sizeof jd); km_json_escape(name, jn, sizeof jn);
    DEVMODEW cur = {0}; cur.dmSize = sizeof cur;
    EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &cur);
    /* chế độ người dùng đặt trong Windows, không đổi theo chế độ tạm lúc đang chiếu */
    DEVMODEW home = {0}; home.dmSize = sizeof home;
    if (!EnumDisplaySettingsW(mi.szDevice, ENUM_REGISTRY_SETTINGS, &home) || !home.dmPelsWidth || home.dmDisplayFrequency < 24) home = cur;
    g_string_append_printf(e->s, "%s{\"id\":\"%s\",\"name\":\"%s\",\"primary\":%s,\"x\":%ld,\"y\":%ld,\"w\":%lu,\"h\":%lu,\"hz\":%lu,\"home\":[%lu,%lu,%lu],\"modes\":[",
        e->first ? "" : ",", jd, jn, (mi.dwFlags & MONITORINFOF_PRIMARY) ? "true" : "false",
        mi.rcMonitor.left, mi.rcMonitor.top, cur.dmPelsWidth, cur.dmPelsHeight, cur.dmDisplayFrequency,
        home.dmPelsWidth, home.dmPelsHeight, home.dmDisplayFrequency);
    e->first = false;
    DWORD seen[256][3]; int ns = 0;
    for (DWORD i = 0; ns < 256; i++) {
        DEVMODEW d = {0}; d.dmSize = sizeof d;
        if (!EnumDisplaySettingsW(mi.szDevice, i, &d)) break;
        if (d.dmBitsPerPel != 32 || d.dmPelsWidth < 1280 || d.dmDisplayFrequency < 24) continue;
        bool dup = false;
        for (int k = 0; k < ns && !dup; k++) dup = seen[k][0] == d.dmPelsWidth && seen[k][1] == d.dmPelsHeight && seen[k][2] == d.dmDisplayFrequency;
        if (dup) continue;
        seen[ns][0] = d.dmPelsWidth; seen[ns][1] = d.dmPelsHeight; seen[ns][2] = d.dmDisplayFrequency;
        g_string_append_printf(e->s, "%s[%lu,%lu,%lu]", ns ? "," : "", d.dmPelsWidth, d.dmPelsHeight, d.dmDisplayFrequency);
        ns++;
    }
    g_string_append(e->s, "]}");
    return TRUE;
}
static void dpi_aware(void) {
    typedef BOOL (WINAPI *fn)(HANDLE);
    fn f = (fn) (void *) GetProcAddress(GetModuleHandleW(L"user32"), "SetProcessDpiAwarenessContext");
    if (!f || !f((HANDLE) -4)) SetProcessDPIAware();
}
int km_print_monitors(void) {
    dpi_aware();
    enum_t e = { g_string_new(""), true };
    EnumDisplayMonitors(NULL, NULL, each_monitor, (LPARAM) &e);
    printf("@KM {\"ev\":\"monitors\",\"list\":[%s]}\n", e.s->str); fflush(stdout);
    g_string_free(e.s, TRUE);
    return 0;
}

/* ---------- đặt cửa sổ ---------- */
typedef struct { const WCHAR *dev; MONITORINFOEXW mi; bool found; } find_t;
static BOOL CALLBACK find_monitor(HMONITOR hm, HDC dc, LPRECT r, LPARAM lp) {
    find_t *f = (find_t *) lp; (void) dc; (void) r;
    MONITORINFOEXW mi; mi.cbSize = sizeof mi;
    if (!GetMonitorInfoW(hm, (MONITORINFO *) &mi)) return TRUE;
    bool hit = f->dev[0] ? !wcscmp(mi.szDevice, f->dev) : (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
    if (hit) { f->mi = mi; f->found = true; return FALSE; }
    return TRUE;
}
static MONITORINFOEXW target_monitor(void) {
    find_t f = { device, {0}, false };
    EnumDisplayMonitors(NULL, NULL, find_monitor, (LPARAM) &f);
    if (!f.found) { f.dev = L""; EnumDisplayMonitors(NULL, NULL, find_monitor, (LPARAM) &f); }   /* màn đã rút */
    return f.mi;
}
static void restore_mode(void) {
    if (!mode_changed) return;
    ChangeDisplaySettingsExW(changed_device, NULL, NULL, 0, NULL);
    mode_changed = false;
}
static void apply_mode(void) {
    MONITORINFOEXW mi = target_monitor();
    if (!want_w) { restore_mode(); return; }
    if (mode_changed && wcscmp(changed_device, mi.szDevice)) restore_mode();
    DEVMODEW cur = {0}; cur.dmSize = sizeof cur;
    EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &cur);
    if ((int) cur.dmPelsWidth == want_w && (int) cur.dmPelsHeight == want_h && (int) cur.dmDisplayFrequency == want_hz) return;
    DEVMODEW d = {0}; d.dmSize = sizeof d;
    d.dmPelsWidth = (DWORD) want_w; d.dmPelsHeight = (DWORD) want_h; d.dmDisplayFrequency = (DWORD) want_hz;
    d.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY;
    /* CDS_FULLSCREEN: chỉ tạm thời, Windows tự trả lại khi engine thoát */
    LONG r = ChangeDisplaySettingsExW(mi.szDevice, &d, NULL, CDS_FULLSCREEN, NULL);
    if (r == DISP_CHANGE_SUCCESSFUL) { mode_changed = true; wcscpy(changed_device, mi.szDevice); }
    else km_error("display-mode", "not supported");
}
static void report_window(void) {
    RECT c; POINT o = {0, 0};
    GetClientRect(hwnd, &c); ClientToScreen(hwnd, &o);
    if (visible && c.right > 15 && c.bottom > 15) { InterlockedExchange(&view_w, c.right); InterlockedExchange(&view_h, c.bottom); }
    km_view_changed();
    km_emit("{\"ev\":\"window\",\"visible\":%s,\"fullscreen\":%s,\"x\":%ld,\"y\":%ld,\"w\":%ld,\"h\":%ld}",
        visible ? "true" : "false", fullscreen ? "true" : "false", o.x, o.y, c.right, c.bottom);
}
static void window_size(const MONITORINFOEXW *mi, LONG *w, LONG *h) {      /* phần hình của cửa sổ thường, 16:9 */
    LONG W = mi->rcWork.right - mi->rcWork.left, H = mi->rcWork.bottom - mi->rcWork.top;
    *w = W * 7 / 10; *h = *w * 9 / 16; if (*h > H * 8 / 10) { *h = H * 8 / 10; *w = *h * 16 / 9; }
}
/* chưa hiện thì báo trước cỡ sẽ hiện, để pipeline dựng đúng cỡ ngay từ đầu */
static void predict(void) {
    MONITORINFOEXW mi = target_monitor(); LONG w, h;
    if (!fullscreen) window_size(&mi, &w, &h);
    else if (want_w) { w = want_w; h = want_h; }
    else { w = mi.rcMonitor.right - mi.rcMonitor.left; h = mi.rcMonitor.bottom - mi.rcMonitor.top; }
    if (w > 15 && h > 15) { InterlockedExchange(&view_w, w); InterlockedExchange(&view_h, h); }
}
static void place(void) {
    if (!visible) { predict(); return; }
    if (fullscreen) apply_mode(); else restore_mode();
    MONITORINFOEXW mi = target_monitor();
    HWND z = ontop ? HWND_TOPMOST : HWND_NOTOPMOST;
    RECT r;
    if (fullscreen) {
        r = mi.rcMonitor;
        SetWindowLongPtrW(hwnd, GWL_STYLE, WS_POPUP | WS_CLIPCHILDREN | WS_VISIBLE);
    } else {
        SetWindowLongPtrW(hwnd, GWL_STYLE, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN | WS_VISIBLE);
        POINT mid = { (win_rect.left + win_rect.right) / 2, (win_rect.top + win_rect.bottom) / 2 };
        if (have_win_rect && PtInRect(&mi.rcMonitor, mid)) r = win_rect;
        else {
            LONG W = mi.rcWork.right - mi.rcWork.left, H = mi.rcWork.bottom - mi.rcWork.top, w, h;
            window_size(&mi, &w, &h);
            RECT f = { 0, 0, w, h };                       /* phần hình 16:9, chưa tính viền cửa sổ */
            AdjustWindowRectEx(&f, WS_OVERLAPPEDWINDOW, FALSE, 0);
            w = f.right - f.left; h = f.bottom - f.top;
            r.left = mi.rcWork.left + (W - w) / 2; r.top = mi.rcWork.top + (H - h) / 2; r.right = r.left + w; r.bottom = r.top + h;
        }
    }
    if (taskbar) ITaskbarList2_MarkFullscreenWindow(taskbar, hwnd, fullscreen);
    SetWindowPos(hwnd, HWND_TOPMOST, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    if (!ontop) SetWindowPos(hwnd, z, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
    SetForegroundWindow(hwnd);
    report_window();
}
static void set_fullscreen(bool f) {
    if (f == fullscreen) return;
    if (f && visible) { GetWindowRect(hwnd, &win_rect); have_win_rect = true; }
    fullscreen = f;
    place();
}

/* ---------- điều khiển iPhone ----------
 * Cửa sổ chỉ báo "bấm ở đâu, giữ phím gì"; app chuyển cho phần điều khiển gửi tới iPhone.
 * Mất tiêu điểm, ẩn hình hay tắt điều khiển giữa chừng thì phải nhả hết, nếu không iPhone tưởng còn đang giữ. */
static bool touching, held[256];
static int touch_x, touch_y, touch_w, touch_h;
static ULONGLONG touch_sent;

static void send_touch(const char *t) {
    touch_sent = GetTickCount64();
    km_emit("{\"ev\":\"touch\",\"t\":\"%s\",\"x\":%d,\"y\":%d,\"w\":%d,\"h\":%d}", t, touch_x, touch_y, touch_w, touch_h);
}
static void touch_end(void) {
    if (!touching) return;
    touching = false; send_touch("up");
    if (GetCapture() == hwnd) ReleaseCapture();
}
static void send_keys(void) {
    GString *s = g_string_new("");
    for (int i = 1; i < 256; i++) if (held[i]) g_string_append_printf(s, "%s%d", s->len ? "," : "", i);
    km_emit("{\"ev\":\"keys\",\"usages\":[%s]}", s->str);
    g_string_free(s, TRUE);
}
static void release_all(void) {
    touch_end();
    bool any = false;
    for (int i = 0; i < 256; i++) { any |= held[i]; held[i] = false; }
    if (any) send_keys();
}
/* phím của Brimcast, như nhau dù chuột phím đang ở iPhone hay Windows */
static bool own_key(WPARAM k) { return k == VK_F1 || k == VK_F2 || k == VK_F3 || k == VK_F5 || k == VK_F8 || k == VK_F11; }
static void action(const char *name) { km_emit("{\"ev\":\"action\",\"name\":\"%s\"}", name); }
static void key(LPARAM lp, bool down) {
    uint8_t k = km_hid_key((unsigned) (lp >> 16) & 0xFF, lp & (1 << 24));
    if (!k || held[k] == down) return;      /* giữ phím thì iPhone tự lặp */
    held[k] = down; send_keys();
}
static void wheel(HWND h, WPARAM wp, LPARAM lp, bool side) {
    POINT p = { GET_X_LPARAM(lp), GET_Y_LPARAM(lp) }; int x, y, w, ht;
    ScreenToClient(h, &p);
    int d = GET_WHEEL_DELTA_WPARAM(wp);
    if (touching || !km_point(p.x, p.y, &x, &y, &w, &ht)) return;
    if (!side && (GET_KEYSTATE_WPARAM(wp) & MK_SHIFT)) { side = true; d = -d; }
    km_emit("{\"ev\":\"wheel\",\"dx\":%d,\"dy\":%d,\"x\":%d,\"y\":%d,\"w\":%d,\"h\":%d}", side ? d : 0, side ? 0 : d, x, y, w, ht);
}
/* trả về true nếu đã xử lý xong, kết quả ở *r */
static bool control_msg(HWND h, UINT msg, WPARAM wp, LPARAM lp, LRESULT *r) {
    int px = GET_X_LPARAM(lp), py = GET_Y_LPARAM(lp);
    *r = 0;
    switch (msg) {
    case WM_LBUTTONDOWN: case WM_LBUTTONDBLCLK:
        if (!touching && km_point(px, py, &touch_x, &touch_y, &touch_w, &touch_h)) { touching = true; SetCapture(h); send_touch("down"); }
        return true;
    case WM_MOUSEMOVE:
        if (touching) {
            int x = 0, y = 0, w, ht; km_point(px, py, &x, &y, &w, &ht);
            /* hình vừa xoay giữa lúc kéo: chỗ cũ không còn nghĩa */
            if (w != touch_w || ht != touch_h) { touch_end(); return false; }
            if (x != touch_x || y != touch_y) { touch_x = x; touch_y = y; if (GetTickCount64() - touch_sent >= 8) send_touch("move"); }
        }
        return false;
    case WM_LBUTTONUP: touch_end(); return true;
    case WM_CAPTURECHANGED: touch_end(); return true;
    case WM_KILLFOCUS: release_all(); return false;
    case WM_RBUTTONUP: action("home"); return true;
    case WM_MBUTTONUP: action("recents"); return true;
    case WM_XBUTTONUP: if (HIWORD(wp) == XBUTTON1) action("back"); *r = TRUE; return true;
    case WM_MOUSEWHEEL: wheel(h, wp, lp, false); return true;
    case WM_MOUSEHWHEEL: wheel(h, wp, lp, true); return true;
    case WM_KEYDOWN: case WM_SYSKEYDOWN:
        if (own_key(wp) || (msg == WM_SYSKEYDOWN && wp == VK_F4)) return false;
        key(lp, true); return true;
    case WM_KEYUP: case WM_SYSKEYUP: key(lp, false); return true;
    case WM_SYSCHAR: return true;                       /* không kêu bíp khi bấm Alt + chữ */
    case WM_SYSCOMMAND: return (wp & 0xFFF0) == SC_KEYMENU;
    }
    return false;
}

static void handle(const msg_t *m) {
    if (!strcmp(m->cmd, "monitor")) { MultiByteToWideChar(CP_UTF8, 0, m->arg, -1, device, 32); device[31] = 0; have_win_rect = false; place(); }
    else if (!strcmp(m->cmd, "display")) {
        int w, h, z;
        if (sscanf(m->arg, "%dx%d@%d", &w, &h, &z) == 3) { want_w = w; want_h = h; want_hz = z; } else want_w = want_h = want_hz = 0;
        place();
    }
    else if (!strcmp(m->cmd, "fullscreen")) set_fullscreen(m->arg[0] == '1');
    else if (!strcmp(m->cmd, "ontop")) { ontop = m->arg[0] == '1'; place(); }
    else if (!strcmp(m->cmd, "control")) { if (control && m->arg[0] != '1') release_all(); control = m->arg[0] == '1'; plain_keys = m->arg[0] == '0'; cursor_hidden = false; }   /* 0: không dùng, 1: đang ở iPhone, 2: tạm về Windows */
    else km_error("bad-command", m->cmd);
}

static LRESULT CALLBACK proc(HWND h, UINT msg, WPARAM wp, LPARAM lp) {
    LRESULT done;
    if (control && visible && control_msg(h, msg, wp, lp, &done)) return done;
    switch (msg) {
    case WM_KM_CMD: { msg_t *m = (msg_t *) lp; handle(m); free(m); return 0; }
    case WM_KM_SHOW:
        if (wp && !visible) { visible = true; SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED); place(); }
        else if (!wp && visible) {
            release_all();
            if (!fullscreen) { GetWindowRect(h, &win_rect); have_win_rect = true; }
            visible = false; ShowWindow(h, SW_HIDE); restore_mode(); predict(); SetThreadExecutionState(ES_CONTINUOUS); report_window();
        }
        return 0;
    case WM_KM_QUIT: restore_mode(); DestroyWindow(h); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    case WM_CLOSE: km_emit("{\"ev\":\"key\",\"key\":\"close\"}"); return 0;    /* app sẽ ngắt kết nối */
    case WM_KEYDOWN:
        if (lp & (1 << 30)) return 0;                    /* giữ phím không bật tắt liên tục */
        if (!plain_keys && !own_key(wp)) return 0;
        switch (wp) {
        case 'F': case VK_F11: set_fullscreen(!fullscreen); return 0;
        case VK_ESCAPE: set_fullscreen(false); return 0;
        case VK_F8: km_emit("{\"ev\":\"key\",\"key\":\"control\"}"); return 0;
        case 'M': case VK_F3: km_cycle_mode(); return 0;
        case 'R': case VK_F5: km_emit("{\"ev\":\"key\",\"key\":\"lower\"}"); return 0;    /* app chỉ nhận khi đang mời hạ mức */
        case 'H': case VK_F1: km_emit("{\"ev\":\"key\",\"key\":\"keys\"}"); return 0;
        case 'S': case VK_F2: km_emit("{\"ev\":\"key\",\"key\":\"stats\"}"); return 0;
        }
        break;
    case WM_LBUTTONDBLCLK: if (plain_keys) set_fullscreen(!fullscreen); return 0;
    case WM_SETFOCUS: case WM_KILLFOCUS: km_emit("{\"ev\":\"focus\",\"on\":%s}", msg == WM_SETFOCUS ? "true" : "false"); break;
    case WM_MOUSEMOVE: {
        POINT p = { GET_X_LPARAM(lp), GET_Y_LPARAM(lp) };
        if (p.x != last_mouse.x || p.y != last_mouse.y) { last_mouse = p; cursor_hidden = false; SetTimer(h, TIMER_CURSOR, 2000, NULL); }
        return 0;
    }
    case WM_TIMER: if (wp == TIMER_CURSOR) { KillTimer(h, TIMER_CURSOR); if (fullscreen && !control) { cursor_hidden = true; SetCursor(NULL); } } return 0;
    case WM_SETCURSOR: if (LOWORD(lp) == HTCLIENT) { SetCursor(cursor_hidden && fullscreen ? NULL : LoadCursor(NULL, IDC_ARROW)); return TRUE; } break;
    case WM_SIZE: case WM_MOVE: if (visible) report_window(); break;     /* GStreamer cũng cần WM_SIZE */
    case WM_DISPLAYCHANGE: if (visible && fullscreen) {
            MONITORINFOEXW mi = target_monitor(); RECT r; GetWindowRect(h, &r);
            if (!EqualRect(&r, &mi.rcMonitor)) SetWindowPos(h, NULL, mi.rcMonitor.left, mi.rcMonitor.top, mi.rcMonitor.right - mi.rcMonitor.left, mi.rcMonitor.bottom - mi.rcMonitor.top, SWP_NOZORDER | SWP_NOACTIVATE);
        } break;
    }
    return DefWindowProcW(h, msg, wp, lp);
}

static DWORD WINAPI run(LPVOID x) {
    (void) x;
    CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    if (SUCCEEDED(CoCreateInstance(&CLSID_TaskbarList, NULL, CLSCTX_INPROC_SERVER, &IID_ITaskbarList2, (void **) &taskbar))) ITaskbarList2_HrInit(taskbar);
    WNDCLASSEXW wc = {0};
    wc.cbSize = sizeof wc; wc.style = CS_DBLCLKS; wc.lpfnWndProc = proc; wc.hInstance = GetModuleHandleW(NULL);
    wc.hbrBackground = (HBRUSH) GetStockObject(BLACK_BRUSH); wc.lpszClassName = L"BrimcastVideo";
    wc.hIcon = LoadIconW(wc.hInstance, MAKEINTRESOURCEW(1));
    RegisterClassExW(&wc);
    hwnd = CreateWindowExW(0, wc.lpszClassName, L"Brimcast", WS_POPUP | WS_CLIPCHILDREN, 0, 0, 1280, 720, NULL, NULL, wc.hInstance, NULL);
    predict();
    SetEvent(ready);
    MSG m;
    while (hwnd && GetMessageW(&m, NULL, 0, 0) > 0) { TranslateMessage(&m); DispatchMessageW(&m); }
    if (taskbar) ITaskbarList2_Release(taskbar);
    CoUninitialize();
    return 0;
}

uintptr_t km_window_create(void) {
    dpi_aware();
    ready = CreateEventW(NULL, TRUE, FALSE, NULL);
    thread = CreateThread(NULL, 0, run, NULL, 0, NULL);
    WaitForSingleObject(ready, 5000);
    return (uintptr_t) hwnd;
}
void km_window_show(bool s) { if (hwnd) PostMessageW(hwnd, WM_KM_SHOW, s, 0); }
void km_window_command(const char *c, const char *a) {
    msg_t *m = calloc(1, sizeof *m);
    if (!m) return;
    g_strlcpy(m->cmd, c, sizeof m->cmd); g_strlcpy(m->arg, a, sizeof m->arg);
    if (!hwnd) { handle(m); free(m); return; }           /* tham số lúc khởi động, chưa có cửa sổ */
    if (!PostMessageW(hwnd, WM_KM_CMD, 0, (LPARAM) m)) free(m);
}
void km_window_size(int *w, int *h) { *w = (int) view_w; *h = (int) view_h; }
void km_window_destroy(void) {
    if (!hwnd) return;
    PostMessageW(hwnd, WM_KM_QUIT, 0, 0);
    WaitForSingleObject(thread, 2000);
    hwnd = NULL;
}
#endif
