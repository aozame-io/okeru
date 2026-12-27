"""Closes a window of Linux, as the button in its corner does: nothing else sends that where no desktop draws one."""

import ctypes
import sys

x11 = ctypes.CDLL("libX11.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XInternAtom.restype = ctypes.c_ulong


class Message(ctypes.Structure):
    _fields_ = [
        ("type", ctypes.c_int),
        ("serial", ctypes.c_ulong),
        ("send_event", ctypes.c_int),
        ("display", ctypes.c_void_p),
        ("window", ctypes.c_ulong),
        ("message_type", ctypes.c_ulong),
        ("format", ctypes.c_int),
        ("data", ctypes.c_long * 5),
        # An event has this size, whatever is in it
        ("rest", ctypes.c_long * 24),
    ]


display = x11.XOpenDisplay(None)
window = int(sys.argv[1])
of, close = (x11.XInternAtom(display, name, 0) for name in (b"WM_PROTOCOLS", b"WM_DELETE_WINDOW"))
CLIENT_MESSAGE = 33
message = Message(CLIENT_MESSAGE, 0, 1, display, window, of, 32, (ctypes.c_long * 5)(close))
x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
x11.XSendEvent(display, window, 0, 0, ctypes.byref(message))
x11.XFlush.argtypes = x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay(display)
