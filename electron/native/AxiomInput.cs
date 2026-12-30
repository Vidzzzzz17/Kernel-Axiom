using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class AxiomInput {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct UNION { [FieldOffset(0)] public MOUSEINPUT mouse; [FieldOffset(0)] public KEYBDINPUT key; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public UNION data; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int command);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  delegate bool WindowCallback(IntPtr h, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdcBlt, uint flags);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  public static uint ProcessId(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static string Title(IntPtr h) { var text=new StringBuilder(512); GetWindowText(h,text,text.Capacity); return text.ToString(); }
  public static IntPtr[] Windows() {
    var windows=new List<IntPtr>();
    EnumWindows((h,data) => { if (IsWindowVisible(h) && Title(h).Length>0) windows.Add(h); return true; },IntPtr.Zero);
    return windows.ToArray();
  }
  public static RECT Bounds(IntPtr h) { RECT r; if (!GetWindowRect(h, out r)) throw new Exception("Window disappeared."); return r; }
  public static void Send(INPUT[] inputs) { if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) != inputs.Length) throw new Exception("Windows blocked input. Elevated or protected apps cannot be controlled."); }
  static void SendToTarget(IntPtr target, INPUT[] inputs) {
    if (GetForegroundWindow() != target) throw new Exception("Foreground target changed immediately before input. Inspect again.");
    Send(inputs);
  }
  static INPUT Key(ushort vk, ushort scan, uint flags) { return new INPUT { type=1, data=new UNION { key=new KEYBDINPUT { vk=vk, scan=scan, flags=flags } } }; }
  public static void Type(IntPtr target, string text) {
    var inputs = new List<INPUT>();
    foreach (char c in text) {
      if (c == '\n' || c == '\t') { ushort vk=(ushort)(c == '\n' ? 13 : 9); inputs.Add(Key(vk,0,0)); inputs.Add(Key(vk,0,2)); }
      else { inputs.Add(Key(0,c,4)); inputs.Add(Key(0,c,6)); }
    }
    SendToTarget(target,inputs.ToArray());
  }
  public static void Shortcut(IntPtr target, ushort[] keys) {
    var inputs = new List<INPUT>();
    foreach (ushort k in keys) inputs.Add(Key(k,0,0));
    for (int i=keys.Length-1;i>=0;i--) inputs.Add(Key(keys[i],0,2));
    SendToTarget(target,inputs.ToArray());
  }
  public static void Click(IntPtr target, int x, int y, bool right, int count) {
    POINT p=new POINT { X=x, Y=y };
    if (GetAncestor(WindowFromPoint(p),2) != target) throw new Exception("Another window covers that point. Inspect again.");
    if (!SetCursorPos(x,y)) throw new Exception("Cannot move pointer.");
    var inputs = new List<INPUT>();
    for(int i=0;i<count;i++) {
      inputs.Add(new INPUT { type=0, data=new UNION { mouse=new MOUSEINPUT { dwFlags=(uint)(right ? 8 : 2) } } });
      inputs.Add(new INPUT { type=0, data=new UNION { mouse=new MOUSEINPUT { dwFlags=(uint)(right ? 16 : 4) } } });
    }
    if (GetAncestor(WindowFromPoint(p),2) != target) throw new Exception("Another window covers that point. Inspect again.");
    SendToTarget(target,inputs.ToArray());
  }
  public static void Scroll(IntPtr target, int amount) { SendToTarget(target,new INPUT[] { new INPUT { type=0, data=new UNION { mouse=new MOUSEINPUT { dwFlags=0x800, mouseData=unchecked((uint)(amount*120)) } } } }); }
}
