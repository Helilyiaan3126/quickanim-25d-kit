$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  Write-Host "=== 1. 运行时检查 ==="
  Write-Host ("Node: " + (& node -v))
  Write-Host ("Python: " + (& python --version 2>&1))
  $ff = (& ffmpeg -version 2>&1 | Select-Object -First 1)
  Write-Host ("FFmpeg: " + $ff)
  $hf = (& cmd.exe /d /c "npx --no-install hyperframes --version" 2>&1)
  Write-Host ("HyperFrames: " + $hf)

  Write-Host "`n=== 2. Python 图像与音频依赖 ==="
  & python -c "import numpy, PIL, cv2, scipy; print('numpy/PIL/cv2/scipy: OK')"

  Write-Host "`n=== 3. 本地服务连通性 ==="
  $nmem = (& nmem status 2>&1 | Out-String).Trim()
  Write-Host $nmem
  try {
    $m = Invoke-RestMethod -Uri "http://127.0.0.1:3425/v1/models" -TimeoutSec 3
    $hasQuick = ($m.data | Where-Object { $_.id -like 'aws-quick/*' }).Count
    Write-Host ("Magpie :3425 ONLINE (aws-quick models: " + $hasQuick + ")")
  } catch {
    Write-Warning ("Magpie :3425 offline: " + $_.Exception.Message)
  }

  Write-Host "`n=== 4. 运行核心单元测试与桥接握手检查 ==="
  & node --test "$root\lib\*.test.mjs" "$root\tools\*.test.mjs" "$root\scripts\*.test.mjs"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "`nALL CHECKS PASSED"
} finally {
  Pop-Location
}
