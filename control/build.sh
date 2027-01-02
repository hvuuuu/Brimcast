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
lib="$out/python/Lib"; site="$lib/site-packages"
rm -rf "$out"/python/{include,libs,tcl} "$lib"/{test,ensurepip,idlelib,tkinter,turtledemo,site-packages/pip} "$site"/{bin,adodbapi,isapi,pythonwin,win32com,win32comext,PyWin32.chm}
find "$site" -name '*.pyi' -delete
cp "$here/helper.py" "$out/"
# Cài vào Program Files thì Python không ghi được bản dịch sẵn, lần nào mở cũng phải dịch lại: dịch luôn ở đây nếu có đúng Python 3.13.
# Thư viện chuẩn gom vào python313.zip như bản Python nhúng chính thức: bớt hàng nghìn file nhỏ, bộ cài chạy nhanh hơn hẳn.
p313=${PYTHON313:-$(command -v python3.13 || true)}
if [ -n "$p313" ]; then
  find "$lib" -name __pycache__ -prune -exec rm -rf {} +
  # chỉ kèm bản đã dịch (.pyc). Mã nguồn từng gói nằm trên PyPI, đúng phiên bản trong requirements.txt
  "$p313" -m compileall -q -b -j 0 -s "$out/python/Lib" --invalidation-mode unchecked-hash "$lib" > /dev/null
  find "$lib" -name '*.py' ! -path "$lib/os.py" -delete
  mv "$site" "$work/site"
  (cd "$lib" && zip -q -0 -r -X "$out/python/python313.zip" . -x ./os.py)
  # os.py ở lại để Python nhận ra thư mục Lib của nó
  find "$lib" -mindepth 1 ! -name os.py -delete
  mv "$work/site" "$site"
fi
echo "$(find "$out" -type f | wc -l) file"; du -sh "$out"
