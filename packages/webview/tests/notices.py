"""What a desktop of Linux has to show notifications, for one without a desktop. It writes what it is to show, and clicks on it."""

import json

from gi.repository import Gio, GLib

NAME = "org.freedesktop.Notifications"
SHAPE = """<node><interface name='org.freedesktop.Notifications'>
<method name='Notify'><arg type='s' direction='in'/><arg type='u' direction='in'/><arg type='s' direction='in'/>
<arg type='s' direction='in'/><arg type='s' direction='in'/><arg type='as' direction='in'/><arg type='a{sv}' direction='in'/>
<arg type='i' direction='in'/><arg type='u' direction='out'/></method>
<method name='CloseNotification'><arg type='u' direction='in'/></method>
<method name='GetCapabilities'><arg type='as' direction='out'/></method>
<method name='GetServerInformation'><arg type='s' direction='out'/><arg type='s' direction='out'/>
<arg type='s' direction='out'/><arg type='s' direction='out'/></method>
<signal name='ActionInvoked'><arg type='u'/><arg type='s'/></signal>
<signal name='NotificationClosed'><arg type='u'/><arg type='u'/></signal>
</interface></node>"""


def answer(bus, sender, path, interface, method, given, invocation) -> None:
    if method == "Notify":
        app, _, _, title, body, *_ = given.unpack()
        print(json.dumps([app, title, body], ensure_ascii=False, separators=(",", ":")), flush=True)
        invocation.return_value(GLib.Variant("(u)", (1,)))

        def click() -> None:
            bus.emit_signal(None, path, NAME, "ActionInvoked", GLib.Variant("(us)", (1, "default")))

        GLib.timeout_add_seconds(2, click)
    elif method == "GetCapabilities":
        invocation.return_value(GLib.Variant("(as)", (["body", "actions"],)))
    elif method == "GetServerInformation":
        invocation.return_value(GLib.Variant("(ssss)", ("test", "okeru", "1", "1.2")))
    else:
        invocation.return_value(None)


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
shape = Gio.DBusNodeInfo.new_for_xml(SHAPE).interfaces[0]
bus.register_object("/org/freedesktop/Notifications", shape, answer, None, None)
Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, None, None)
GLib.MainLoop().run()
