"""What BlueZ says of Bluetooth on Linux, for a computer without it: one that is connected, one that is paired, one that is only near."""

from gi.repository import Gio, GLib

NAME = "org.bluez"
SHAPE = """<node><interface name='org.freedesktop.DBus.ObjectManager'>
<method name='GetManagedObjects'><arg type='a{oa{sa{sv}}}' direction='out'/></method>
</interface></node>"""


def device(name: str, paired: bool, connected: bool) -> dict:
    return {
        "org.freedesktop.DBus.Properties": {},
        "org.bluez.Device1": {
            "Address": GLib.Variant("s", "00:11:22:33:44:55"),
            "Alias": GLib.Variant("s", name),
            "Paired": GLib.Variant("b", paired),
            "Connected": GLib.Variant("b", connected),
        },
    }


THINGS = {
    "/org/bluez/hci0": {"org.bluez.Adapter1": {"Alias": GLib.Variant("s", "このパソコン")}},
    "/org/bluez/hci0/dev_1": device("居間のスピーカー", True, True),
    "/org/bluez/hci0/dev_2": device("マウス", True, False),
    "/org/bluez/hci0/dev_3": device("隣の家のテレビ", False, False),
}


def answer(bus, sender, path, interface, method, given, invocation) -> None:
    invocation.return_value(GLib.Variant("(a{oa{sa{sv}}})", (THINGS,)))


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
shape = Gio.DBusNodeInfo.new_for_xml(SHAPE).interfaces[0]
bus.register_object("/", shape, answer, None, None)
Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, None, None)
GLib.MainLoop().run()
