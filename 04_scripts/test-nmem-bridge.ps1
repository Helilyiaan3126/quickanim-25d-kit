$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& node --test "$root\tools\nmem-stdio-bridge.test.mjs"
exit $LASTEXITCODE
