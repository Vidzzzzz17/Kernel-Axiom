# Only run on a disposable GitHub Actions Windows runner.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP -or !$env:GITHUB_SHA) { throw 'Release installation checks require an isolated CI runner.' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($version -ne '0.2.0-rc.1') { throw 'Unexpected release candidate version.' }
$installer = (Resolve-Path 'release/KernelAxiom-Setup-x64.exe').Path
$unpacked = (Resolve-Path 'release/win-unpacked').Path
$installDir = Join-Path $env:RUNNER_TEMP ('axiom-rc-install-' + [Guid]::NewGuid().ToString('N'))
$profile = Join-Path $env:RUNNER_TEMP ('axiom-rc-profile-' + [Guid]::NewGuid().ToString('N'))
$exe = Join-Path $installDir 'Kernel Axiom.exe'
$installed = $false
try {
  $installation = Start-Process -FilePath $installer -ArgumentList "/S /D=$installDir" -PassThru -Wait
  if ($installation.ExitCode -ne 0 -or !(Test-Path -LiteralPath $exe -PathType Leaf)) { throw "Installer did not produce an app; exit $($installation.ExitCode)." }
  $installed = $true
  # Prove selected installed bytes are identical to the tested unpacked package.
  foreach ($item in @('Kernel Axiom.exe','resources/app.asar','resources/app.asar.unpacked/dist-electron/AxiomInput.dll','resources/app.asar.unpacked/dist-electron/computer.ps1','resources/app.asar.unpacked/dist-electron/voice-recognition.ps1','resources/app.asar.unpacked/dist-electron/kernel-appcontainer.exe')) {
    $actual = (Get-FileHash -LiteralPath (Join-Path $installDir $item) -Algorithm SHA256).Hash
    $expected = (Get-FileHash -LiteralPath (Join-Path $unpacked $item) -Algorithm SHA256).Hash
    if ($actual -ne $expected) { throw "Installed file mismatch: $item" }
  }
  New-Item -ItemType Directory -Path $profile | Out-Null
  $env:AXIOM_SMOKE_EXE = $exe
  $env:AXIOM_SMOKE_PROFILE = $profile
  $env:AXIOM_EXPECT_VERSION = $version
  node scripts/desktop-smoke.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Installed app smoke test failed.' }
  Write-Host "PASS: actual NSIS install, installed version $version, hash identity and native smoke."
} finally {
  Remove-Item Env:AXIOM_SMOKE_EXE,Env:AXIOM_SMOKE_PROFILE,Env:AXIOM_EXPECT_VERSION -ErrorAction SilentlyContinue
  if ($installed) {
    $uninstallers = @(Get-ChildItem -LiteralPath $installDir -Filter 'Uninstall*.exe' -File)
    if ($uninstallers.Count -ne 1) { throw 'Installed app did not include exactly one uninstaller.' }
    $removal = Start-Process -FilePath $uninstallers[0].FullName -ArgumentList '/S' -PassThru -Wait
    if ($removal.ExitCode -ne 0) { throw "Uninstaller failed: $($removal.ExitCode)." }
    for ($i=0; $i -lt 50 -and (Test-Path -LiteralPath $exe); $i++) { Start-Sleep -Milliseconds 100 }
    if (Test-Path -LiteralPath $exe) { throw 'Installed executable remains after uninstall.' }
    Write-Host 'PASS: actual silent NSIS uninstall removed the installed executable.'
  }
  if (Test-Path -LiteralPath $profile) { Remove-Item -LiteralPath $profile -Recurse -Force }
}
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
$signature = (Get-AuthenticodeSignature -FilePath $installer).Status.ToString()
[IO.File]::WriteAllText((Join-Path (Get-Location) 'release/SHA256SUMS.txt'), ("$hash  KernelAxiom-Setup-x64.exe" + [char]10), [Text.UTF8Encoding]::new($false))
$info = [ordered]@{
  version=$version
  source_commit=$env:GITHUB_SHA
  workflow_run=$env:GITHUB_RUN_ID
  installer='KernelAxiom-Setup-x64.exe'
  sha256=$hash
  bytes=(Get-Item -LiteralPath $installer).Length
  authenticode=$signature
  installed_smoke='passed'
  uninstaller='passed'
  test_environment='GitHub Actions Windows runner; physical device not verified'
  distribution='unsigned owner-test candidate; public stable release not authorized'
}
$info | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath 'release/BUILD-PROVENANCE.json' -Encoding utf8
Write-Host "Installer SHA256: $hash ; Authenticode: $signature"
