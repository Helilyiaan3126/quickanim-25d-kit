[CmdletBinding()]
param(
  [string]$Prompt,
  [ValidateSet('science', '25d', 'chat')]
  [string]$Mode,
  [string]$Query,
  [string]$Model,
  [string]$OutFile,
  [switch]$NoMem,
  [switch]$DryRun,
  [switch]$Help
)

$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)
$root = Split-Path -Parent $PSScriptRoot
$cliArgs = @((Join-Path $root 'scripts\ask_quick.mjs'))
$optionNames = [ordered]@{ Prompt = 'prompt'; Mode = 'mode'; Query = 'query'; Model = 'model'; OutFile = 'out' }
foreach ($name in $optionNames.Keys) {
  if ($PSBoundParameters.ContainsKey($name)) {
    $value = $PSBoundParameters[$name]
    if ($name -eq 'Mode') { $value = $value.ToLowerInvariant() }
    $cliArgs += '--' + $optionNames[$name] + '=' + $value
  }
}
if ($NoMem) { $cliArgs += '--no-mem' }
if ($DryRun) { $cliArgs += '--dry-run' }
if ($Help) { $cliArgs += '--help' }

$previousEncoding = [Console]::OutputEncoding
$previousOutputEncoding = $OutputEncoding
try {
  [Console]::OutputEncoding = $utf8
  $OutputEncoding = $utf8
  $PSNativeCommandUseErrorActionPreference = $false
  if ($PSVersionTable.PSVersion -lt [version]'7.3' -or $PSNativeCommandArgumentPassing -eq 'Legacy') {
    # Escape quotes for the Windows PowerShell legacy native argument binder.
    $cliArgs = $cliArgs -replace '(\\*)"', '$1$1\"'
    $cliArgs = $cliArgs -replace '^(?=.*\s)(.*?)(\\+)$', '$1$2$2'
  }
  & node @cliArgs
  $exitCode = $LASTEXITCODE
} finally {
  [Console]::OutputEncoding = $previousEncoding
  $OutputEncoding = $previousOutputEncoding
}
exit $exitCode
