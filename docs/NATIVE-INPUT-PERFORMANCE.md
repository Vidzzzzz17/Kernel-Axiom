# Native input latency

The Windows input helper preserves the former inline PowerShell C# implementation, with an additional foreground check immediately before SendInput and a second covered-point check for clicks. It is compiled once during the Windows build and loaded as a fixed packaged assembly rather than recompiled for every action. The native process still runs separately per action, with the existing timeout, stop/generation check, target identity, focus, covered-point and fresh snapshot enforcement. This is a final best-effort focus check, not an atomic OS binding of input to a window. No persistent privileged worker, no runtime compilation of model data, and no automatic action retry.

Measure latency in the packaged disposable fixture and real CI Windows agent path. Individual runner measurements vary; these are not physical-device benchmarks.
