// Drags what lies in a page at one place to another, as a person does. `escape` is for one who gives it up.
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class Drag {
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint what, UIntPtr extra);

  static void Move(int x, int y) {
    SetCursorPos(x, y);
    // Tells whoever is below that the mouse has moved
    mouse_event(1, 0, 0, 0, UIntPtr.Zero);
    Thread.Sleep(150);
  }
  public static void Run(int x, int y, int toX, int toY, bool escape) {
    Move(x, y);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero);
    Thread.Sleep(200);
    // The page begins the drag only after the mouse has gone some way
    for (var step = 1; step <= 4; step++) Move(x + step * 5, y);
    Thread.Sleep(1000);
    for (var step = 1; step <= 12; step++) Move(x + (toX - x) * step / 12, y + (toY - y) * step / 12);
    Thread.Sleep(1000);
    if (escape) {
      keybd_event(0x1B, 0, 0, UIntPtr.Zero);
      keybd_event(0x1B, 0, 2, UIntPtr.Zero);
      Thread.Sleep(2000);
    }
    mouse_event(4, 0, 0, 0, UIntPtr.Zero);
    Thread.Sleep(1000);
  }
}
