// Goes through the windows of an installer as a person does: each part of them has a number, and the messages here are what a mouse
// makes Windows send. The one interface that is made for such work does not know the buttons of NSIS.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Clicks {
  delegate bool Each(IntPtr window, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr window, Each each, IntPtr extra);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint what, IntPtr one, IntPtr two);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr one, string two);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr one, StringBuilder two);
  const uint SET_TEXT = 0x0C, GET_TEXT = 0x0D, SET_CHECK = 0xF1, COMMAND = 0x111;
  const int NEXT = 1, FOLDER = 1019, RUN = 1203, DESKTOP = 1204;
  static Process setup;

  static List<IntPtr> Parts() {
    var parts = new List<IntPtr>();
    EnumWindows((window, extra) => {
      uint process;
      GetWindowThreadProcessId(window, out process);
      if (process == setup.Id && IsWindowVisible(window)) {
        parts.Add(window);
        EnumChildWindows(window, (part, more) => { if (IsWindowVisible(part)) parts.Add(part); return true; }, IntPtr.Zero);
      }
      return true;
    }, IntPtr.Zero);
    return parts;
  }
  static string Text(IntPtr part) {
    var text = new StringBuilder(1024);
    SendMessage(part, GET_TEXT, (IntPtr)text.Capacity, text);
    return text.ToString();
  }
  static string Shown() {
    return string.Join("|", Parts().ConvertAll(part => GetDlgCtrlID(part) + "=" + Text(part)));
  }
  static IntPtr Part(int id) {
    for (var i = 0; i < 150; i++) {
      foreach (var part in Parts()) if (GetDlgCtrlID(part) == id && IsWindowEnabled(part)) return part;
      Thread.Sleep(200);
    }
    throw new Exception("there is no " + id + " in: " + Shown());
  }
  static void Next(string page) {
    var button = Part(NEXT);
    Console.WriteLine(page + ": " + Shown());
    PostMessage(GetParent(button), COMMAND, (IntPtr)NEXT, button);
    Thread.Sleep(1000);
  }

  public static void Run(string installer, string folder) {
    setup = Process.Start(new ProcessStartInfo(installer) { UseShellExecute = false });
    try {
      Next("first");
      Next("whom");
      Next("terms");
      SendMessage(Part(FOLDER), SET_TEXT, IntPtr.Zero, folder);
      Next("folder");
      SendMessage(Part(RUN), SET_CHECK, IntPtr.Zero, (string)null);
      SendMessage(Part(DESKTOP), SET_CHECK, (IntPtr)1, (string)null);
      Next("last");
      if (!setup.WaitForExit(20000)) throw new Exception("it is still open: " + Shown());
    } finally {
      if (!setup.HasExited) setup.Kill();
    }
  }
}
