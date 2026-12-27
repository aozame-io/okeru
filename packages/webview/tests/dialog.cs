// Writes into the dialog of Windows to open or to save a file, once it is ready for that.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

public static class Dialog {
  [StructLayout(LayoutKind.Sequential)]
  struct Keys32 {
    public int Size, Flags;
    public IntPtr Active, Focus, Capture, MenuOwner, MoveSize, Caret;
    public int Left, Top, Right, Bottom;
  }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref Keys32 info);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr size, StringBuilder text);
  const uint GET_TEXT = 0x0D;

  static string ClassOf(IntPtr window) {
    var name = new StringBuilder(256);
    GetClassName(window, name, 256);
    return name.ToString();
  }
  // The field for the name, when the keys go there
  static IntPtr Field(IntPtr dialog) {
    var info = new Keys32();
    info.Size = Marshal.SizeOf(typeof(Keys32));
    if (!GetGUIThreadInfo(GetWindowThreadProcessId(dialog, IntPtr.Zero), ref info)) return IntPtr.Zero;
    return ClassOf(info.Focus) == "Edit" ? info.Focus : IntPtr.Zero;
  }
  static string TextOf(IntPtr field) {
    var text = new StringBuilder(4096);
    SendMessage(field, GET_TEXT, (IntPtr)text.Capacity, text);
    return text.ToString();
  }
  static bool Wait(int seconds, Func<bool> isSo) {
    for (var i = 0; i < seconds * 5; i++) {
      if (isSo()) return true;
      Thread.Sleep(200);
    }
    return false;
  }

  // `enters`: presses Enter then. `closes`: the dialog goes away by that
  public static void Write(string text, bool enters, bool closes) {
    var isReady = Wait(30, () => ClassOf(GetForegroundWindow()) == "#32770" && Field(GetForegroundWindow()) != IntPtr.Zero);
    var dialog = GetForegroundWindow();
    Console.WriteLine("in front: " + ClassOf(dialog) + (isReady ? "" : ", and it has no field"));
    Thread.Sleep(500);
    for (var i = 0; i < 3; i++) {
      SendKeys.SendWait("^a" + Regex.Replace(text, @"[+^%~(){}\[\]]", "{$0}"));
      if (Wait(2, () => TextOf(Field(dialog)) == text)) break;
      Console.WriteLine("the field has: " + TextOf(Field(dialog)));
    }
    if (!enters) return;
    for (var i = 0; i < 3; i++) {
      SendKeys.SendWait("{ENTER}");
      if (!closes || Wait(5, () => GetForegroundWindow() != dialog)) return;
      Console.WriteLine("it is still there");
    }
  }
}
