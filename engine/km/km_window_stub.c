/* Bản chạy test trên Linux: GStreamer tự mở cửa sổ. */
#ifndef _WIN32
#include "km.h"
#include <stdio.h>
#include <string.h>
static int W = 1920, H = 1080;
uintptr_t km_window_create(void) { return 0; }
void km_window_show(bool s) { km_emit("{\"ev\":\"window\",\"visible\":%s,\"fullscreen\":true,\"x\":0,\"y\":0,\"w\":1920,\"h\":1080}", s ? "true" : "false"); }
void km_window_command(const char *c, const char *a) { if (!strcmp(c, "size")) { if (sscanf(a, "%dx%d", &W, &H) == 2) km_view_changed(); } }
void km_window_size(int *w, int *h) { *w = W; *h = H; }
void km_window_destroy(void) {}
int km_print_monitors(void) { puts("@KM {\"ev\":\"monitors\",\"list\":[]}"); return 0; }
#endif
