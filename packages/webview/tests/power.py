"""What a Linux with systemd and GNOME says of sleep and of the hands of the person, for one without. `sleep` and `wake` on its input are said to all.
With `idle` nobody has touched the computer for 90.5 seconds."""

import sys
import threading

from gi.repository import Gio, GLib

IDLE = """<node><interface name='org.gnome.Mutter.IdleMonitor'>
<method name='GetIdletime'><arg type='t' direction='out'/></method></interface></node>"""
MANAGER = "org.freedesktop.login1"


def read() -> None:
    for line in sys.stdin:
        bus.emit_signal(None, "/org/freedesktop/login1", f"{MANAGER}.Manager", "PrepareForSleep", GLib.Variant("(b)", (line.strip() == "sleep",)))
        # Not of systemd
        bus.emit_signal(None, "/org/example", "org.example.Other", "PrepareForSleep", GLib.Variant("(b)", (True,)))


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
Gio.bus_own_name_on_connection(bus, MANAGER, Gio.BusNameOwnerFlags.NONE, None, None)
if "idle" in sys.argv:
    shape = Gio.DBusNodeInfo.new_for_xml(IDLE).interfaces[0]
    bus.register_object(
        "/org/gnome/Mutter/IdleMonitor/Core", shape, lambda *said: said[-1].return_value(GLib.Variant("(t)", (90500,))), None, None
    )
    Gio.bus_own_name_on_connection(bus, "org.gnome.Mutter.IdleMonitor", Gio.BusNameOwnerFlags.NONE, None, None)
threading.Thread(target=read, daemon=True).start()
GLib.MainLoop().run()
