"""What a desktop of Linux has to stay awake, for one without a desktop. It writes who holds it after each change: `gnome` or `kde`."""

import json
import sys

from gi.repository import Gio, GLib

ONE = """<node><interface name='%s'>
<method name='Inhibit'><arg type='s' direction='in'/>%s<arg type='s' direction='in'/>%s<arg type='u' direction='out'/></method>
<method name='%s'><arg type='u' direction='in'/></method></interface></node>"""
NUMBER = "<arg type='u' direction='in'/>"
PLACES = {
    "gnome": [("org.gnome.SessionManager", "/org/gnome/SessionManager", "org.gnome.SessionManager")],
    "kde": [
        ("org.freedesktop.PowerManagement", "/org/freedesktop/PowerManagement/Inhibit", "org.freedesktop.PowerManagement.Inhibit"),
        ("org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver", "org.freedesktop.ScreenSaver"),
    ],
}
held = {}
number = 0


def tell() -> None:
    print(json.dumps(sorted(what for _, what in held.values())), flush=True)


def answer(bus, sender, path, interface, method, given, invocation) -> None:
    global number
    if method == "Inhibit":
        number += 1
        said = given.unpack()
        what = {4: "system", 12: "screen"}.get(said[3], "?") if len(said) == 4 else interface.split(".")[2]
        held[number] = (sender, f"{said[0]} {what}")
        invocation.return_value(GLib.Variant("(u)", (number,)))
    else:
        del held[given.unpack()[0]]
        invocation.return_value(None)
    tell()


def left(bus, sender, path, interface, signal, given) -> None:
    name, _, now = given.unpack()
    gone = [one for one, (who, _) in held.items() if who == name and now == ""]
    for one in gone:
        del held[one]
    if gone:
        tell()


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
kind = sys.argv[1]
for name, path, interface in PLACES[kind]:
    more = (NUMBER, NUMBER, "Uninhibit") if kind == "gnome" else ("", "", "UnInhibit")
    shape = Gio.DBusNodeInfo.new_for_xml(ONE % (interface, *more)).interfaces[0]
    bus.register_object(path, shape, answer, None, None)
    Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.NONE, None, None)
bus.signal_subscribe("org.freedesktop.DBus", "org.freedesktop.DBus", "NameOwnerChanged", None, None, 0, left)
GLib.MainLoop().run()
