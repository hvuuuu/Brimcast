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
if (!$r.waiting -or !$r.streaming -or !$r.waitingAgain) { throw 'luong chinh khong chay het' }
Start-Sleep 2
if (Get-Process kinman-engine -ErrorAction SilentlyContinue) { throw 'engine con chay sau khi dong app' }

Start-Process "$dir\Uninstall Kin Man.exe" -ArgumentList '/S' -Wait; Start-Sleep 8
if (Test-Path "$dir\Kin Man.exe") { throw 'go khong sach' }
if ((netsh advfirewall firewall show rule name="Kin Man" | Out-String) -match 'Kin Man') { throw 'con sot luat tuong lua' }
Write-Host 'Cai, chay, go: dat'
exit 0
