$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'electron\native\AxiomInput.cs'
$out = Join-Path $root 'build\AxiomInput.dll'
New-Item -Type Directory -Force (Split-Path -Parent $out) | Out-Null
# Build output only; never alter user files, the runtime never compiles incoming data.
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
Add-Type -TypeDefinition (Get-Content -LiteralPath $source -Raw) -Language CSharp -OutputAssembly $out -OutputType Library
if (!(Test-Path -LiteralPath $out -PathType Leaf)) { throw 'Axiom input helper compilation failed.' }
Write-Output "Compiled fixed Axiom input helper: $out"
