#!/usr/bin/env bash
# Dựng phần điều khiển iPhone cho Windows (chạy trên Linux): control/build.sh, ra dist-control/
# Gồm Python cho Windows lấy từ NuGet và các thư viện đã khoá phiên bản trong requirements.txt.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../dist-control"
py=3.13.17
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
rm -rf "$out"; mkdir -p "$out"
curl -fsSL -o "$work/python.nupkg" "https://api.nuget.org/v3-flatcontainer/python/$py/python.$py.nupkg"
unzip -q "$work/python.nupkg" 'tools/*' -d "$work"
mv "$work/tools" "$out/python"
python3 -m pip install -q --no-deps --no-compile --target "$out/python/Lib/site-packages" \
  --platform win_amd64 --python-version 3.13 --implementation cp --only-binary=:all: -r "$here/requirements.txt"
rm -rf "$out"/python/Lib/{test,ensurepip,idlelib,site-packages/pip} "$out"/python/Lib/site-packages/bin
cp "$here/helper.py" "$out/"
# Cài vào Program Files thì Python không ghi được bản dịch sẵn, lần nào mở cũng phải dịch lại: dịch luôn ở đây nếu có đúng Python 3.13
p313=${PYTHON313:-$(command -v python3.13 || true)}
if [ -n "$p313" ]; then "$p313" -m compileall -q -j 0 --invalidation-mode unchecked-hash "$out/python/Lib" > /dev/null || true; fi
du -sh "$out"
