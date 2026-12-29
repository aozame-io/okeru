using System;
using System.Runtime.InteropServices;
using System.Threading;

/// Presses the mouse at one place and lets it go at another.
public static class Mouse {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr extra);
  const uint Moves = 1, Down = 2, Up = 4;

  static void To(double x, double y) {
    SetCursorPos((int)x, (int)y);
    // Some look only at what a mouse says
    mouse_event(Moves, 0, 0, 0, UIntPtr.Zero);
    Thread.Sleep(40);
  }
  public static void Press(double fromX, double fromY, double x, double y, int times) {
    SetProcessDPIAware();
    To(fromX, fromY);
    Thread.Sleep(300);
    for (var time = 0; time < times; time++) {
      mouse_event(Down, 0, 0, 0, UIntPtr.Zero);
      Thread.Sleep(60);
      if (fromX != x || fromY != y) {
        Thread.Sleep(300);
        for (var step = 1; step <= 10; step++)
          To(fromX + (x - fromX) * step / 10, fromY + (y - fromY) * step / 10);
      }
      mouse_event(Up, 0, 0, 0, UIntPtr.Zero);
      Thread.Sleep(60);
    }
  }
}
