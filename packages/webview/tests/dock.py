"""What a dock of Linux hears about the icons of the apps. Each time it is told something, it writes that down."""

import json

from gi.repository import Gio, GLib


def hear(bus, sender, path, interface, signal, given) -> None:
    print(json.dumps(given.unpack()), flush=True)


bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
bus.signal_subscribe(None, "com.canonical.Unity.LauncherEntry", "Update", None, None, Gio.DBusSignalFlags.NONE, hear)
GLib.MainLoop().run()
