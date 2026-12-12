# Run only on a disposable GitHub Actions Windows runner, never a user's PC.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or -not $env:RUNNER_TEMP) {
    throw 'Installer smoke tests require a disposable GitHub Actions runner.'
}
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$install = Join-Path ([IO.Path]::GetFullPath($env:RUNNER_TEMP)) ('axiom-install-' + [guid]::NewGuid())
if (Test-Path -LiteralPath $install) { throw 'Test installation must be new.' }
$setup = Join-Path $root 'release/KernelAxiom-Setup-x64.exe'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\KernelAxiom'
if (Test-Path -LiteralPath $registry) { throw 'Refusing to replace an existing installation.' }
function Assert-EmbeddedIcon([string]$file) {
    $expectedIcon = [Drawing.Icon]::new((Join-Path $root 'src/assets/kernel-icon.ico'), 32, 32)
    $actualIcon = [Drawing.Icon]::ExtractAssociatedIcon($file)
    if (-not $actualIcon) { throw "Missing embedded icon: $file" }
    $expected = $expectedIcon.ToBitmap()
    $actual = $actualIcon.ToBitmap()
    try {
        if ($actual.Width -ne $expected.Width -or $actual.Height -ne $expected.Height) {
            throw "Unexpected embedded icon dimensions: $file"
        }
        $difference = 0L
        for ($y = 0; $y -lt $actual.Height; $y++) {
            for ($x = 0; $x -lt $actual.Width; $x++) {
                $a = $actual.GetPixel($x, $y)
                $b = $expected.GetPixel($x, $y)
                $difference += [Math]::Abs([int]$a.R - $b.R) + [Math]::Abs([int]$a.G - $b.G) + [Math]::Abs([int]$a.B - $b.B)
            }
        }
        if ($difference / ($actual.Width * $actual.Height * 3) -gt 4) {
            throw "Embedded icon does not match the approved artwork: $file"
        }
    } finally {
        $expected.Dispose(); $actual.Dispose(); $expectedIcon.Dispose(); $actualIcon.Dispose()
    }
}
Assert-EmbeddedIcon $setup
$process = Start-Process -FilePath $setup -ArgumentList @('/S', "/D=$install") -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Installer exited $($process.ExitCode)" }
$executable = Join-Path $install 'Kernel Axiom.exe'
$uninstaller = Join-Path $install 'Uninstall.exe'
if (-not (Test-Path -LiteralPath $executable)) { throw 'Installed executable missing.' }
Assert-EmbeddedIcon $executable
Assert-EmbeddedIcon $uninstaller
$registration = Get-ItemProperty -LiteralPath $registry
if ($registration.DisplayIcon -ne ('"' + $executable + '",0')) { throw 'Installed app icon registration is incorrect.' }
$shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Kernel Axiom.lnk'
$shell = New-Object -ComObject WScript.Shell
if ($shell.CreateShortcut($shortcut).TargetPath -ne $executable) { throw 'Desktop shortcut is incorrect.' }
$env:KERNEL_SMOKE_EXECUTABLE = $executable
& node (Join-Path $PSScriptRoot 'desktop-smoke.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Installed desktop smoke test failed.' }
# Verify uninstall removes shipped files but preserves unrelated user-created files.
$sentinel = Join-Path $install 'user-notes.txt'
[IO.File]::WriteAllText($sentinel, 'Preserve this user file')
$process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Uninstaller exited $($process.ExitCode)" }
# NSIS launches a temporary uninstaller; wait for that child to finish as well.
$deadline = [DateTime]::UtcNow.AddSeconds(60)
while ((Test-Path -LiteralPath $uninstaller) -and [DateTime]::UtcNow -lt $deadline) {
    Start-Sleep -Milliseconds 250
}
if (Test-Path -LiteralPath $uninstaller) { throw 'Uninstaller did not finish within 60 seconds.' }
if (Test-Path -LiteralPath $executable) { throw 'Uninstall left the application installed.' }
if (Test-Path -LiteralPath $registry) { throw 'Uninstall left its registration.' }
if (Test-Path -LiteralPath $shortcut) { throw 'Uninstall left its desktop shortcut.' }
if ([IO.File]::ReadAllText($sentinel) -ne 'Preserve this user file') { throw 'Uninstall modified user data.' }
Write-Output 'Installer smoke passed: embedded icons, install, shortcuts, installed app, uninstall and user-file preservation.'
