#!/usr/bin/env bash
# Đóng gói bản thử Brimcast Điều khiển cho Windows (chạy trên Linux): control/build.sh <file.zip>
# Gồm Python cho Windows lấy từ NuGet và các thư viện đã khoá phiên bản trong requirements.txt.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "${1:?cần tên file zip}")
py=3.13.17
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
root="$work/Brimcast Dieu khien"
mkdir -p "$root/app"
curl -fsSL -o "$work/python.nupkg" "https://api.nuget.org/v3-flatcontainer/python/$py/python.$py.nupkg"
unzip -q "$work/python.nupkg" 'tools/*' -d "$work"
mv "$work/tools" "$root/python"
python3 -m pip install -q --no-deps --no-compile --target "$root/python/Lib/site-packages" \
  --platform win_amd64 --python-version 3.13 --implementation cp --only-binary=:all: -r "$here/requirements.txt"
rm -rf "$root"/python/Lib/{test,ensurepip,idlelib,site-packages/pip} "$root"/python/Lib/site-packages/bin
cp "$here"/{brimcast_control.py,viewer_extra.js,viewer_extra.css,setup.html} "$root/app/"
cp "$here/../LICENSE" "$root/LICENSE.txt"
cp "$here/start.cmd" "$root/Brimcast Dieu khien.cmd"
cp "$here/DOC-TRUOC.txt" "$root/"
mkdir -p "$(dirname "$out")"; rm -f "$out"
(cd "$work" && zip -qr "$out" "Brimcast Dieu khien")
ls -lh "$out"
