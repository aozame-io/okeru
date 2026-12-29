"""A camera and a microphone for a Linux without any, and the part of the desktop that lets a person share a screen.

`media.py <folder>`: the folder takes the sockets. It says `ready` when a page can use them. It ends when it is told to.
"""

import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time

from gi.repository import Gio, GLib

folder = sys.argv[1]
CAMERA = "okeru-camera"
MICROPHONE = "okeru-microphone"
# Each has a PipeWire of its own. In one for both, either could stop for good when an app began or ended a sound
SOUNDS = f"{folder}/sounds"
settings = {
    **os.environ,
    "PULSE_SERVER": f"unix:{SOUNDS}/pulse/native",
    "WIREPLUMBER_CONFIG_DIR": f"{folder}/wireplumber",
    "WIREPLUMBER_DATA_DIR": f"{folder}/wireplumber",
}
running = []


def of(place: str) -> dict[str, str]:
    return {**settings, "XDG_RUNTIME_DIR": place, "PIPEWIRE_RUNTIME_DIR": place}


def start(*command: str, place: str = SOUNDS) -> None:
    running.append(subprocess.Popen(command, env=of(place), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))


def said(*command: str, place: str = SOUNDS) -> str:
    return subprocess.run(command, env=of(place), capture_output=True, text=True, check=False).stdout


def wait(what: str, look):
    end = time.monotonic() + 20
    while time.monotonic() < end:
        if found := look():
            return found
        time.sleep(0.2)
    raise SystemExit(f"media.py: {what} did not begin")


def sound() -> None:
    """A microphone with a tone. The `audiotestsrc` of PipeWire itself may fall silent when another app begins or ends a sound."""
    pipe = f"{SOUNDS}/microphone"
    shape = ["format=s16le", "rate=48000", "channels=1"]
    said("pactl", "load-module", "module-pipe-source", f"source_name={MICROPHONE}", f"file={pipe}", *shape)
    caps = "audio/x-raw,format=S16LE,rate=48000,channels=1"
    start("gst-launch-1.0", "-q", "audiotestsrc", "!", caps, "!", "filesink", f"location={pipe}", "buffer-mode=unbuffered")


def hears() -> bool:
    """Whether a sound comes out of it. For a moment after it is listed, one who listens may get nothing, and never will."""
    command = ["timeout", "2", "parec", f"--device={MICROPHONE}"]
    with subprocess.Popen(command, env=of(SOUNDS), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as listening:
        heard = any(listening.stdout.read(48_000))
        listening.kill()
    return heard


def film() -> None:
    """A camera with a moving picture. It is for one app, and once: when that lets go of it, no picture comes any more.
    The `videotestsrc` of PipeWire itself says that it has every size, and WebKit would take the largest number that there is."""
    stream = f"props,media.class=Video/Source,media.role=Camera,node.name={CAMERA},node.description={CAMERA}"
    caps = "video/x-raw,format=YUY2,width=640,height=480,framerate=30/1"
    sink = ["pipewiresink", "mode=provide", f"stream-properties={stream}"]
    start("gst-launch-1.0", "-q", "videotestsrc", "is-live=true", "!", caps, "!", *sink, place=folder)


def node(name: str) -> int | None:
    nodes = json.loads(said("pw-dump", place=folder) or "[]")
    named = (one["id"] for one in nodes if (one.get("info") or {}).get("props", {}).get("node.name") == name)
    return next(named, None)


def changed(path: str, change) -> None:
    with open(path, encoding="utf8") as file:
        text = file.read()
    with open(path, "w", encoding="utf8") as file:
        file.write(change(text))


# Its part for Bluetooth wants a login, and ends all of it where there is none
shutil.copytree("/usr/share/wireplumber", f"{folder}/wireplumber")
changed(
    f"{folder}/wireplumber/wireplumber.conf",
    lambda text: "".join(line for line in text.splitlines(keepends=True) if "bluetooth" not in line),
)

os.mkdir(SOUNDS)
for place in (folder, SOUNDS):
    start("pipewire", place=place)
    wait("pipewire", lambda at=place: os.path.exists(f"{at}/pipewire-0"))
    start("wireplumber", place=place)
start("pipewire-pulse")
wait("the sound system", lambda: said("pactl", "info"))
sound()
wait("the microphone", lambda: MICROPHONE in said("pactl", "list", "short", "sources"))
said("pactl", "set-default-source", MICROPHONE)
wait("its sound", hears)
# As long as somebody listens it is not put to sleep, and what comes next does not have to wake it
start("parec", f"--device={MICROPHONE}")
film()
# It is given as the screen, too: that something is given is all that can be seen without a graphics card
camera = wait("the camera", lambda: node(CAMERA))

# https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.ScreenCast.html
CAST = "org.freedesktop.portal.ScreenCast"
SHAPE = f"""<node><interface name='{CAST}'>
<method name='CreateSession'><arg type='a{{sv}}' direction='in'/><arg type='o' direction='out'/></method>
<method name='SelectSources'><arg type='o' direction='in'/><arg type='a{{sv}}' direction='in'/><arg type='o' direction='out'/></method>
<method name='Start'><arg type='o' direction='in'/><arg type='s' direction='in'/><arg type='a{{sv}}' direction='in'/>
<arg type='o' direction='out'/></method>
<method name='OpenPipeWireRemote'><arg type='o' direction='in'/><arg type='a{{sv}}' direction='in'/><arg type='h' direction='out'/></method>
<property name='AvailableSourceTypes' type='u' access='read'/><property name='AvailableCursorModes' type='u' access='read'/>
<property name='version' type='u' access='read'/>
</interface></node>"""
PATH = "/org/freedesktop/portal/desktop"


def answer(bus, sender, _path, _interface, method, given, invocation) -> None:
    if method == "OpenPipeWireRemote":
        link = socket.socket(socket.AF_UNIX)
        link.connect(f"{folder}/pipewire-0")
        files = Gio.UnixFDList.new()
        at = files.append(link.fileno())
        invocation.return_value_with_unix_fd_list(GLib.Variant("(h)", (at,)), files)
        return
    options = given.unpack()[-1]
    who = sender[1:].replace(".", "_")
    request = f"{PATH}/request/{who}/{options.get('handle_token', 'none')}"
    # The person agrees at once
    results = {
        "CreateSession": {"session_handle": GLib.Variant("s", f"{PATH}/session/{who}/{options.get('session_handle_token', 'none')}")},
        "Start": {"streams": GLib.Variant("a(ua{sv})", [(camera, {"source_type": GLib.Variant("u", 1), "size": GLib.Variant("(ii)", (640, 480))})])},
    }.get(method, {})
    # WebKit waits for this for a few milliseconds only
    invocation.return_value(GLib.Variant("(o)", (request,)))

    def respond() -> None:
        body = GLib.Variant("(ua{sv})", (0, results))
        bus.emit_signal(sender, request, "org.freedesktop.portal.Request", "Response", body)

    GLib.timeout_add(100, respond)


def read(_bus, _sender, _path, _interface, name):
    return GLib.Variant("u", {"AvailableSourceTypes": 3, "AvailableCursorModes": 7}.get(name, 4))


bus = Gio.bus_get_sync(Gio.BusType.SESSION)
# It ends with a signal, and takes what it began with it
bus.set_exit_on_close(False)
bus.register_object(PATH, Gio.DBusNodeInfo.new_for_xml(SHAPE).interfaces[0], answer, read, None)
Gio.bus_own_name_on_connection(bus, "org.freedesktop.portal.Desktop", Gio.BusNameOwnerFlags.NONE, None, None)
loop = GLib.MainLoop()
GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, loop.quit)
print("ready", flush=True)
try:
    loop.run()
finally:
    for one in reversed(running):
        one.kill()
