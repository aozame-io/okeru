"""What a desktop of Linux has to show the tray, for one without a desktop. Each line that it reads is an entry to click on."""

import json
import sys

from gi.repository import Gio, GLib

NAME = "org.kde.StatusNotifierWatcher"
MENU = "com.canonical.dbusmenu"
SHAPE = """<node><interface name='org.kde.StatusNotifierWatcher'>
<method name='RegisterStatusNotifierItem'><arg type='s' direction='in'/></method>
<method name='RegisterStatusNotifierHost'><arg type='s' direction='in'/></method>
<property name='RegisteredStatusNotifierItems' type='as' access='read'/>
<property name='IsStatusNotifierHostRegistered' type='b' access='read'/>
<property name='ProtocolVersion' type='i' access='read'/>
<signal name='StatusNotifierItemRegistered'><arg type='s'/></signal>
<signal name='StatusNotifierHostRegistered'/>
</interface></node>"""
VALUES = {
    "RegisteredStatusNotifierItems": GLib.Variant("as", []),
    "IsStatusNotifierHostRegistered": GLib.Variant("b", True),
    "ProtocolVersion": GLib.Variant("i", 0),
}
# The last one that an app has put there: who, and where
items = []


def say(**what) -> None:
    print(json.dumps(what, ensure_ascii=False), flush=True)


def answer(bus, sender, path, interface, method, given, invocation) -> None:
    if method == "RegisterStatusNotifierItem":
        items.append((sender, given.unpack()[0]))
    invocation.return_value(None)


def ask(who, path, interface, method, given):
    return bus.call_sync(who, path, interface, method, given, None, Gio.DBusCallFlags.NONE, 5000, None)


def lines(item):
    number, about, inside = item
    yield number, about.get("label", ""), about.get("type", "")
    for one in inside:
        yield from lines(one)


def click(source, condition) -> bool:
    label = sys.stdin.readline()
    if not label:
        return False
    if not items:
        say(error="the tray is empty")
        return True
    who, path = items[-1]
    of = ("org.kde.StatusNotifierItem", "Menu")
    (menu,) = ask(who, path, "org.freedesktop.DBus.Properties", "Get", GLib.Variant("(ss)", of))
    _, root = ask(who, menu, MENU, "GetLayout", GLib.Variant("(iias)", (0, -1, [])))
    found = list(lines(root))
    say(items=[[name, kind] for _, name, kind in found[1:]])
    for number, name, _ in found:
        if name == label.strip():
            event = GLib.Variant("(isvu)", (number, "clicked", GLib.Variant("i", 0), 0))
            ask(who, menu, MENU, "Event", event)
    return True


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
shape = Gio.DBusNodeInfo.new_for_xml(SHAPE).interfaces[0]
bus.register_object("/StatusNotifierWatcher", shape, answer, lambda *given: VALUES[given[4]], None)
Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, None, None)
GLib.io_add_watch(sys.stdin, GLib.IO_IN, click)
GLib.MainLoop().run()
