#!/usr/bin/env bash
# Chạy trong MSYS2 UCRT64. Tạo ../dist-engine: engine + GStreamer đi kèm, không cần cài gì thêm.
set -euo pipefail
cd "$(dirname "$0")"
COMMIT=026f9ba0a59d41002958e32f594c50d4be12c687     # UxPlay 1.74
OUT="$PWD/../dist-engine"; SRC="$PWD/.uxplay"
P=/ucrt64

if [ ! -d "$SRC" ]; then
  git init -q "$SRC"
  git -C "$SRC" remote add origin https://github.com/FDH2/UxPlay.git
  git -C "$SRC" fetch -q --depth 1 origin "$COMMIT"
fi
git -C "$SRC" -c core.autocrlf=false checkout -q -f "$COMMIT"
git -C "$SRC" clean -qfdx
git -C "$SRC" apply --whitespace=nowarn "$PWD/uxplay.patch"
mkdir -p "$SRC/km"; cp km/*.[ch] "$SRC/km/"; cp engine.rc engine.manifest ../app/build/icon.ico "$SRC/km/"; mv "$SRC/km/icon.ico" "$SRC/km/app.ico"

cmake -S "$SRC" -B "$SRC/build" -G Ninja -DCMAKE_BUILD_TYPE=Release
ninja -C "$SRC/build"

rm -rf "$OUT"; mkdir -p "$OUT/bin" "$OUT/lib/gstreamer-1.0" "$OUT/lib/gio/modules" "$OUT/etc/ssl"
strip -o "$OUT/bin/kinman-engine.exe" "$SRC/build/uxplay.exe"
cp $P/libexec/gstreamer-1.0/gst-plugin-scanner.exe "$OUT/bin/"

# nhận hình, giải mã, hiện hình, tiếng, và YouTube (HLS)
for n in coreelements app typefindfunctions playback videoparsersbad videoconvertscale videocrop videorate videofilter \
         d3d11 libav audioparsers audioconvert audioresample audiorate volume level autodetect wasapi2 wasapi directsound \
         isomp4 mpegtsdemux soup hls adaptivedemux2 id3demux icydemux opus vpx subparse pango audiofx rtp; do
  f="$P/lib/gstreamer-1.0/libgst$n.dll"
  if [ -f "$f" ]; then cp "$f" "$OUT/lib/gstreamer-1.0/"; else echo "::warning::thiếu plugin $n"; fi
done
cp $P/lib/gio/modules/*.dll "$OUT/lib/gio/modules/" 2>/dev/null || echo "::warning::không có glib-networking"
cp $P/etc/ssl/certs/ca-bundle.crt "$OUT/etc/ssl/" 2>/dev/null || cp $P/ssl/certs/ca-bundle.crt "$OUT/etc/ssl/" 2>/dev/null || echo "::warning::không có ca-bundle"
# libsoup được nạp động nên ldd không thấy
cp $P/bin/libsoup-3.0-0.dll "$OUT/bin/"

# gom DLL phụ thuộc cho tới khi không còn thiếu
while :; do
  added=0
  while read -r dll; do
    b=$(basename "$dll")
    [ -f "$OUT/bin/$b" ] || { cp "$dll" "$OUT/bin/"; added=1; }
  done < <(find "$OUT" -name '*.dll' -o -name '*.exe' | xargs -d '\n' -n 20 ldd 2>/dev/null | grep -oiE '/ucrt64/bin/[^ ]+\.dll' | sort -u)
  [ $added = 1 ] || break
done

# danh sách thư viện kèm phiên bản
{ echo "Built from MSYS2 packages (https://packages.msys2.org):"; find "$OUT" -name '*.dll' -printf '%f\n' | while read -r b; do for d in bin lib/gstreamer-1.0 lib/gio/modules; do [ -f "$P/$d/$b" ] && pacman -Qo "$P/$d/$b"; done; done 2>/dev/null | sed -E 's/.* is owned by //' | sort -u; } > "$OUT/LIBRARIES.txt" || true
du -sh "$OUT"; ls "$OUT/bin" | wc -l
