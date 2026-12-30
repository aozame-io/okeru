using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Focus {
  [StructLayout(LayoutKind.Sequential)] struct Info { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public int l, t, r, b; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref Info info);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr one, IntPtr two);
  static string Name(IntPtr window) {
    var all = "";
    while (window != IntPtr.Zero) {
      var name = new StringBuilder(256); uint process;
      GetClassName(window, name, 256); GetWindowThreadProcessId(window, out process);
      all += name + "(" + window + " of " + process + (IsWindowVisible(window) ? "" : " hidden") + ") < ";
      window = GetParent(window);
    }
    return all;
  }
  public static string Say() {
    var front = GetForegroundWindow(); uint process;
    var info = new Info(); info.size = Marshal.SizeOf(typeof(Info));
    var is_there = GetGUIThreadInfo(GetWindowThreadProcessId(front, out process), ref info);
    var all = new Info(); all.size = info.size; GetGUIThreadInfo(0, ref all);
    return "front " + Name(front) + "\n own " + is_there + " active " + Name(info.active) + " focus " + Name(info.focus) + "\n all active " + Name(all.active) + " focus " + Name(all.focus);
  }
  public static void Give() { SendMessage(GetForegroundWindow(), 7, IntPtr.Zero, IntPtr.Zero); }
}
