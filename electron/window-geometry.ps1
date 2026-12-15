param([Parameter(Mandatory=$true)][long]$Handle,[switch]$TestPoint,[int]$X,[int]$Y)
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AxiomGeometry {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
'@
$window = [IntPtr]::new($Handle)
$old = [AxiomGeometry]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
if ($old -eq [IntPtr]::Zero) { throw "Per-monitor coordinates unavailable." }
try {
  if (![AxiomGeometry]::IsWindowVisible($window) -or [AxiomGeometry]::IsIconic($window)) { throw "Shared window is not visible." }
  $rect = New-Object AxiomGeometry+RECT
  if (![AxiomGeometry]::GetWindowRect($window, [ref]$rect)) { throw "Window closed." }
  $visible = New-Object AxiomGeometry+RECT
  if ([AxiomGeometry]::DwmGetWindowAttribute($window, 9, [ref]$visible, 16) -ne 0) { $visible = $rect }
  $owner = [uint32]0
  [void][AxiomGeometry]::GetWindowThreadProcessId($window, [ref]$owner)
  $hit = $false
  if ($TestPoint) {
    $point = New-Object AxiomGeometry+POINT
    $point.x = $X
    $point.y = $Y
    $top = [AxiomGeometry]::WindowFromPoint($point)
    $hit = $top -eq $window -or [AxiomGeometry]::GetAncestor($top, 2) -eq $window
  }
  @{ pid = $owner; hit = $hit; outer = $rect; visible = $visible } | ConvertTo-Json -Compress -Depth 4
} finally { [void][AxiomGeometry]::SetThreadDpiAwarenessContext($old) }
