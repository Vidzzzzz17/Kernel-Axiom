$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$programFilesX86 = [Environment]::GetFolderPath("ProgramFilesX86")
$vswhere = Join-Path $programFilesX86 "Microsoft Visual Studio\Installer\vswhere.exe"
if (!(Test-Path $vswhere)) { throw "Visual Studio Build Tools (vswhere.exe) are required." }
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw "The Visual C++ x64 build tools are not installed." }
$vcvars = Join-Path $vs "VC\Auxiliary\Build\vcvars64.bat"
$out = Join-Path $root "build\kernel-appcontainer.exe"
New-Item -ItemType Directory -Force (Split-Path -Parent $out) | Out-Null
$source = Join-Path $root "electron\native\appcontainer_launcher.cpp"
$object = Join-Path $root "build\appcontainer_launcher.obj"
$command = 'call "' + $vcvars + '" && cl.exe /nologo /std:c++17 /EHsc /O2 /DUNICODE /D_UNICODE "' + $source + '" /Fo:"' + $object + '" /link /OUT:"' + $out + '" userenv.lib advapi32.lib'
cmd.exe /d /c $command
if ($LASTEXITCODE -ne 0 -or !(Test-Path $out)) { throw "AppContainer launcher compilation failed." }
Write-Output "Built $out"