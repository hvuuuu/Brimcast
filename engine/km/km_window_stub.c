/* Bản chạy test trên Linux: GStreamer tự mở cửa sổ. */
#ifndef _WIN32
#include "km.h"
#include <stdio.h>
#include <string.h>
static double aspect = 16.0 / 9;
uintptr_t km_window_create(void) { return 0; }
void km_window_show(bool s) { km_emit("{\"ev\":\"window\",\"visible\":%s,\"fullscreen\":true,\"x\":0,\"y\":0,\"w\":1920,\"h\":1080}", s ? "true" : "false"); }
void km_window_command(const char *c, const char *a) { int w, h; if (!strcmp(c, "aspect") && sscanf(a, "%d:%d", &w, &h) == 2) { aspect = (double) w / h; km_view_changed(); } }
double km_window_aspect(void) { return aspect; }
void km_window_destroy(void) {}
int km_print_monitors(void) { puts("@KM {\"ev\":\"monitors\",\"list\":[]}"); return 0; }
#endif
