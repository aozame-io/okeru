// Clicks with the mouse in the menus of an app: those of its window, and the one of its picture beside the clock.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Menus {
  struct Rect { public int Left, Top, Right, Bottom; }
  delegate bool Each(IntPtr window, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern IntPtr GetMenu(IntPtr window);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr menu);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr menu, uint at, StringBuilder text, int size, uint how);
  [DllImport("user32.dll")] static extern uint GetMenuState(IntPtr menu, uint at, uint how);
  [DllImport("user32.dll")] static extern bool GetMenuItemRect(IntPtr window, IntPtr menu, uint at, out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr one, IntPtr two);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint what, IntPtr one, IntPtr two);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint how, UIntPtr extra);
  const uint BY_PLACE = 0x400, GET_MENU = 0x1E1, CLOSE = 0x10, TRAY = 6002;
  const string POPUP = "#32768";

  static IntPtr Window(int process, Func<IntPtr, string, bool> isIt) {
    var found = IntPtr.Zero;
    EnumWindows((window, extra) => {
      uint of;
      GetWindowThreadProcessId(window, out of);
      var name = new StringBuilder(256);
      GetClassName(window, name, 256);
      if (of == process && isIt(window, name.ToString())) found = window;
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    return found;
  }
  static IntPtr Wait(int process, string what, Func<IntPtr, string, bool> isIt) {
    for (var i = 0; i < 50; i++) {
      var found = Window(process, isIt);
      if (found != IntPtr.Zero) return found;
      Thread.Sleep(200);
    }
    throw new Exception("there is no " + what);
  }
  static void Click(IntPtr window, IntPtr menu, string label) {
    var all = "";
    for (uint at = 0; at < GetMenuItemCount(menu); at++) {
      var text = new StringBuilder(256);
      GetMenuString(menu, at, text, 256, BY_PLACE);
      all += "[" + text + " " + (GetMenuState(menu, at, BY_PLACE) & 0xFF) + "]";
      Rect rect;
      if (text.ToString().Split('\t')[0] != label || !GetMenuItemRect(window, menu, at, out rect)) continue;
      SetCursorPos((rect.Left + rect.Right) / 2, (rect.Top + rect.Bottom) / 2);
      Thread.Sleep(300);
      mouse_event(2, 0, 0, 0, UIntPtr.Zero);
      mouse_event(4, 0, 0, 0, UIntPtr.Zero);
      Thread.Sleep(700);
      Console.WriteLine("clicked: " + label);
      return;
    }
    throw new Exception("there is no " + label + " in: " + all);
  }
  static IntPtr Shown(int process) { return Wait(process, "window", (window, name) => IsWindowVisible(window) && GetMenu(window) != IntPtr.Zero); }
  static void ClickInPopup(int process, string label) {
    var popup = Wait(process, "menu", (window, name) => name == POPUP && IsWindowVisible(window));
    Click(IntPtr.Zero, SendMessage(popup, GET_MENU, IntPtr.Zero, IntPtr.Zero), label);
  }

  public static void InWindow(int process, string menu, string label) {
    var window = Shown(process);
    Click(window, GetMenu(window), menu);
    ClickInPopup(process, label);
  }
  // In the middle of the page, with the other button or with the key that is there for it
  public static void InPage(int process, string label, bool byKey) {
    Rect rect;
    GetWindowRect(Shown(process), out rect);
    SetCursorPos((rect.Left + rect.Right) / 2, (rect.Top + rect.Bottom) / 2);
    Thread.Sleep(300);
    if (byKey) {
      keybd_event(0x5D, 0, 0, UIntPtr.Zero);
      keybd_event(0x5D, 0, 2, UIntPtr.Zero);
    } else {
      mouse_event(8, 0, 0, 0, UIntPtr.Zero);
      mouse_event(16, 0, 0, 0, UIntPtr.Zero);
    }
    ClickInPopup(process, label);
  }
  // Windows may keep the picture where only the person finds it. This is what it tells the app when it is clicked
  static void Tray(int process, int button) {
    PostMessage(Wait(process, "tray", (window, name) => name == "tray_icon_app"), TRAY, IntPtr.Zero, (IntPtr)button);
  }
  public static void InTray(int process, string label) {
    Tray(process, 0x205);
    ClickInPopup(process, label);
  }
  public static void IsShown(int process) { Shown(process); Console.WriteLine("the window is there"); }
  public static void OnTray(int process) { Tray(process, 0x202); }
  // Also one without menus. The app has another window that counts as visible, by which tao wakes its loop
  public static void Close(int process) {
    var window = Wait(process, "window", (one, name) => name == "Window Class" && IsWindowVisible(one));
    PostMessage(window, CLOSE, IntPtr.Zero, IntPtr.Zero);
  }
  // Control, Shift and 9
  public static void Everywhere() {
    byte[] keys = { 0x11, 0x10, 0x39 };
    foreach (var key in keys) { keybd_event(key, 0, 0, UIntPtr.Zero); Thread.Sleep(50); }
    Array.Reverse(keys);
    foreach (var key in keys) { keybd_event(key, 0, 2, UIntPtr.Zero); Thread.Sleep(50); }
  }
}
