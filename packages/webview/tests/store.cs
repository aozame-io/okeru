// Opens an app as Windows does: one of a package, with words for it, and the one that is offered for a file.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class Opens {
  [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Activation {
    [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id, [MarshalAs(UnmanagedType.LPWStr)] string words, uint options, out uint process);
  }
  [ComImport, Guid("45ba127d-10a8-46ea-8ab7-56ea9078943c")] class Activator { }

  [ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Handlers { [PreserveSig] int Next(uint count, [MarshalAs(UnmanagedType.Interface)] out Handler handler, out uint got); }
  [ComImport, Guid("f04061ac-1659-4a3f-a954-775aa57fc083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Handler {
    [PreserveSig] int GetName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    [PreserveSig] int GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    [PreserveSig] int GetIconLocation([MarshalAs(UnmanagedType.LPWStr)] out string path, out int index);
    [PreserveSig] int IsRecommended();
    [PreserveSig] int MakeDefault([MarshalAs(UnmanagedType.LPWStr)] string description);
    [PreserveSig] int Invoke(IntPtr data);
  }
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Item { [PreserveSig] int BindToHandler(IntPtr context, ref Guid what, ref Guid wanted, out IntPtr found); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHAssocEnumHandlers(string ending, int filter, out Handlers all);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid wanted, out Item item);

  static void Check(int code) { if (code < 0) Marshal.ThrowExceptionForHR(code); }

  public static uint App(string id, string words) {
    uint process;
    Check(((Activation)new Activator()).ActivateApplication(id, words, 0, out process));
    return process;
  }
  /** Gives the names of all that are offered, and opens the file with the one of this name. */
  public static string File(string path, string name) {
    Handlers all;
    SHAssocEnumHandlers(System.IO.Path.GetExtension(path), 0, out all);
    var names = new List<string>();
    Handler handler;
    uint got;
    while (all.Next(1, out handler, out got) == 0 && got == 1) {
      string own;
      Check(handler.GetUIName(out own));
      names.Add(own);
      if (own != name) continue;
      var item = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");
      var how = new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4");
      var data = new Guid("0000010e-0000-0000-c000-000000000046");
      Item file;
      SHCreateItemFromParsingName(path, IntPtr.Zero, ref item, out file);
      IntPtr found;
      Check(file.BindToHandler(IntPtr.Zero, ref how, ref data, out found));
      Check(handler.Invoke(found));
    }
    return string.Join(", ", names);
  }
}
