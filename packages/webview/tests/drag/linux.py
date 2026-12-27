"""Shows a small window, takes the files that are named from it and drops them at x, y: only a program with a window can begin a drag."""

import subprocess
import sys
import threading
import time
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gtk  # noqa: E402

x, y, *files = sys.argv[1:]


def move() -> None:
    def do(*args: object) -> None:
        subprocess.run(["xdotool", *map(str, args)], check=True)
        time.sleep(0.2)

    time.sleep(1.5)
    do("mousemove", 90, 90)
    do("mousedown", 1)
    for step in range(1, 11):
        do("mousemove", 90 + (int(x) - 90) * step // 10, 90 + (int(y) - 90) * step // 10)
    time.sleep(0.5)
    do("mouseup", 1)
    time.sleep(2)
    Gdk.threads_add_idle(0, Gtk.main_quit)


window = Gtk.Window(type=Gtk.WindowType.POPUP)
window.set_default_size(150, 150)
window.move(20, 20)
label = Gtk.EventBox()
label.drag_source_set(Gdk.ModifierType.BUTTON1_MASK, [], Gdk.DragAction.COPY)
label.drag_source_add_uri_targets()
label.connect("drag-data-get", lambda _w, _c, data, _i, _t: data.set_uris([Path(f).as_uri() for f in files]))
window.add(label)
window.show_all()
threading.Thread(target=move, daemon=True).start()
Gtk.main()
