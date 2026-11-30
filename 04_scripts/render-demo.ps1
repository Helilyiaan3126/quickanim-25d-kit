$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  & python "$root\scripts\generate_demo_audio.py" --out "$root\scenes\demo_25d_science\demo_audio.wav"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & node "$root\scripts\render_scene.mjs" --scene "$root\scenes\demo_25d_science"
  exit $LASTEXITCODE
} finally {
  Pop-Location
}
