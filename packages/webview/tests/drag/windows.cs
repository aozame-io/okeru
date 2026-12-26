// Shows a small window, takes the files that are named from it and drops them at x, y: only a program with a window can begin a drag.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class Drag {
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr extra);

  public static void Run(int x, int y, string[] files) {
    var form = new Form {
      FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual,
      Location = new Point(20, 20), Size = new Size(150, 150), TopMost = true, ShowInTaskbar = false,
    };
    form.MouseDown += (sender, e) => {
      Console.WriteLine("begins");
      var done = form.DoDragDrop(new DataObject(DataFormats.FileDrop, files), DragDropEffects.Copy);
      Console.WriteLine("dropped: " + done);
    };
    form.Shown += (sender, e) => new Thread(() => {
      Thread.Sleep(1500);
      SetCursorPos(90, 90);
      Thread.Sleep(200);
      mouse_event(2, 0, 0, 0, UIntPtr.Zero);
      for (var step = 1; step <= 12; step++) {
        Thread.Sleep(150);
        SetCursorPos(90 + (x - 90) * step / 12, 90 + (y - 90) * step / 12);
        // Tells whoever is below that the mouse has moved
        mouse_event(1, 0, 0, 0, UIntPtr.Zero);
      }
      Thread.Sleep(1000);
      mouse_event(4, 0, 0, 0, UIntPtr.Zero);
      Thread.Sleep(2000);
      form.Invoke(new Action(form.Close));
    }).Start();
    Application.Run(form);
  }
}
