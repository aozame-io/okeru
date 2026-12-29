using System;
using System.Drawing;
using System.Windows.Forms;

/// What can be seen in the taskbar of Windows.
public static class Taskbar {
  /// How many dots are red as the mark on an icon, and how many are green as a bar.
  public static string Dots() {
    var all = Screen.PrimaryScreen.Bounds;
    var height = 60;
    using (var picture = new Bitmap(all.Width, height)) {
      using (var on = Graphics.FromImage(picture))
        on.CopyFromScreen(0, all.Height - height, 0, 0, picture.Size);
      int red = 0, green = 0;
      for (var y = 0; y < height; y++)
        for (var x = 0; x < all.Width; x++) {
          var dot = picture.GetPixel(x, y);
          if (Math.Abs(dot.R - 196) < 24 && Math.Abs(dot.G - 43) < 24 && Math.Abs(dot.B - 28) < 24) red++;
          if (dot.G > dot.R + 60 && dot.G > dot.B + 60) green++;
        }
      return red + " " + green;
    }
  }
}
