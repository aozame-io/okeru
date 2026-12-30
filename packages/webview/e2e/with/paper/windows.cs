// Another app: a window to write in. It keeps what was written in the file that it is given.
using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;

public static class Paper {
  static string Said(string text) {
    var said = new StringBuilder();
    foreach (var letter in text) said.Append("\\u" + ((int)letter).ToString("x4"));
    return "{\"text\":\"" + said + "\",\"ready\":true}";
  }
  public static void Run(string file) {
    var text = new TextBox { Multiline = true, Dock = DockStyle.Fill };
    var window = new Form { Text = "Paper", Size = new Size(300, 200) };
    window.Controls.Add(text);
    Action keep = () => File.WriteAllText(file, Said(text.Text));
    text.TextChanged += (_, __) => keep();
    window.Activated += (_, __) => { text.Focus(); keep(); };
    window.Shown += (_, __) => window.Activate();
    Application.Run(window);
  }
}
