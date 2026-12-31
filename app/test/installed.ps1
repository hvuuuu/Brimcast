# Cài bằng bộ cài thật, chạy app như người dùng, chụp lại, rồi gỡ.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$out = "$root/test-out/app"; New-Item -ItemType Directory -Force $out | Out-Null
$setup = Get-ChildItem "$root/app/dist/KinMan-Setup-*.exe" | Select-Object -First 1
Write-Host "Bo cai: $($setup.Name) $([math]::Round($setup.Length/1MB)) MB"
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$dir = "$env:ProgramFiles\Kin Man"
if (!(Test-Path "$dir\Kin Man.exe")) { throw "khong thay app trong $dir" }
Write-Host "Da cai: $([math]::Round((Get-ChildItem $dir -Recurse | Measure-Object Length -Sum).Sum/1MB)) MB"
$fw = netsh advfirewall firewall show rule name="Kin Man" verbose | Out-String
Write-Host $fw
if ($fw -notmatch 'kinman-engine.exe' -or $fw -notmatch 'LocalSubnet') { throw 'thieu luat tuong lua' }

# PATH sạch để chắc chắn không mượn thư viện của máy build
$old = $env:PATH; $env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
$p = Start-Process "$dir\Kin Man.exe" -ArgumentList "--lang=vi", "--shot=$($out -replace '/','\')" -PassThru
$env:PATH = $old
$end = (Get-Date).AddMinutes(4)
while (!$p.HasExited -and (Get-Date) -lt $end) {
  if ((Test-Path "$out/fullscreen-now") -and !(Test-Path "$out/screen-done")) {
    python -c "from PIL import ImageGrab; ImageGrab.grab().save(r'$out/screen.png')"
    New-Item "$out/screen-done" | Out-Null
  }
  Start-Sleep -Milliseconds 300
}
$alive = !$p.HasExited; if ($alive) { Stop-Process $p -Force }
Copy-Item "$env:APPDATA\KinMan-test\kinman.log" $out -ErrorAction SilentlyContinue
if ($alive) { throw 'app khong tu dong xong' }
$r = Get-Content "$out/result.json" -Raw | ConvertFrom-Json
$r | ConvertTo-Json -Depth 6 | Write-Host
if (!$r.waiting -or !$r.streaming -or !$r.waitingAgain) { Get-Content "$out/kinman.log" -Encoding utf8 -Tail 120 | Write-Host }
if (!$r.waiting -or !$r.streaming -or !$r.waitingAgain) { throw 'luong chinh khong chay het' }
if (!$r.theme[0] -or $r.theme[1]) { throw 'doi sang/toi khong an' }
if ($r.scenes.scene -ne 'game' -or $r.scenes.mode -ne 'fit' -or $r.scenes.saved.video -ne 'auto' -or $r.scenes.saved.game -ne 'fit') { throw 'kieu hinh theo tinh huong sai' }
$rep = Get-Content (Get-ChildItem "$out/KinMan-log-*.txt" | Select-Object -First 1) -Raw -Encoding utf8
if ($rep -notmatch 'engine' -or $rep -match [regex]::Escape($env:COMPUTERNAME)) { throw 'nhat ky thieu hoac con lo ten may' }
Start-Sleep 2
if (Get-Process kinman-engine -ErrorAction SilentlyContinue) { throw 'engine con chay sau khi dong app' }

Start-Process "$dir\Uninstall Kin Man.exe" -ArgumentList '/S' -Wait; Start-Sleep 8
if (Test-Path "$dir\Kin Man.exe") { throw 'go khong sach' }
if ((netsh advfirewall firewall show rule name="Kin Man" | Out-String) -match 'Kin Man') { throw 'con sot luat tuong lua' }
Write-Host 'Cai, chay, go: dat'

# Cập nhật trong app: bản cũ nằm ở thư mục tự chọn, máy chủ giả phát bản vừa build.
$old = Get-ChildItem "$root/app/dist-old/KinMan-Setup-*.exe" | Select-Object -First 1
$new = (Get-Content "$root/app/package.json" -Raw | ConvertFrom-Json).version
$dir = 'C:\Do choi\May chieu'; $exe = "$dir\Kin Man.exe"
Start-Process $old.FullName -ArgumentList '/S', "/D=$dir" -Wait
if (!(Test-Path $exe)) { throw "khong cai duoc vao $dir" }
Write-Host "Ban cu: $((Get-Item $exe).VersionInfo.ProductVersion)"
# bản phát hành phải tìm đúng repo; sau đó trỏ sang GitHub giả để thử trọn đường Releases mà không cần phát hành thật
$yml = Get-Content "$dir\resources\app-update.yml" -Raw
if ($yml -notmatch 'provider: github' -or $yml -notmatch 'owner: hvuuuu' -or $yml -notmatch 'repo: kinman') { throw "app-update.yml sai: $yml" }
Set-Content "$dir\resources\app-update.yml" "provider: github`nowner: hvuuuu`nrepo: kinman`nhost: 127.0.0.1:8123`nprotocol: http`nupdaterCacheDirName: kinman-updater"
$web = Start-Process python -ArgumentList "`"$root/app/test/fake_github.py`"", "`"$root/app/dist`"", $new, '8123' -PassThru -WindowStyle Hidden
try {
  Start-Process $exe -ArgumentList '--lang=vi', "--shot=$($out -replace '/','\')", '--update'
  $end = (Get-Date).AddMinutes(4); $ok = $false
  while (!$ok -and (Get-Date) -lt $end) {
    Start-Sleep 2
    # bản mới đã nằm đúng chỗ, tự mở lại và phần nhận hình đã chạy
    $ok = (Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like "$new*" -and
      (Get-Process 'Kin Man' -ErrorAction SilentlyContinue) -and (Get-Process kinman-engine -ErrorAction SilentlyContinue)
  }
} finally { Stop-Process $web -Force }
Copy-Item "$env:APPDATA\KinMan-test\kinman.log" "$out/update.log" -ErrorAction SilentlyContinue
Get-Content "$out/update.log" -Encoding utf8 | Select-String 'update|Update|bộ cài|cập nhật' | Write-Host
if (!$ok) { throw 'cap nhat trong app khong xong' }
if (Test-Path "$env:ProgramFiles\Kin Man\Kin Man.exe") { throw 'cap nhat vao nham thu muc' }
Get-Process 'Kin Man' | Stop-Process -Force; Start-Sleep 3
Write-Host "Cap nhat trong app len ${new}: dat"
exit 0
