"""Another app: a window to write in. It keeps what was written in the file that it is given."""

import json
import os
import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402

file = sys.argv[1]
text = Gtk.TextView()


def keep(*_) -> None:
    buffer = text.get_buffer()
    said = buffer.get_text(*buffer.get_bounds(), False)
    with open(f"{file}.new", "w", encoding="utf-8") as into:
        json.dump({"text": said, "ready": True}, into)
    os.replace(f"{file}.new", file)


window = Gtk.Window(title="Paper")
window.set_default_size(300, 200)
window.add(text)
text.get_buffer().connect("changed", keep)
window.connect("focus-in-event", keep)
window.connect("destroy", Gtk.main_quit)
window.show_all()
window.present()
Gtk.main()
