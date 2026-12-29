"""Puts a window of Linux into the list of open windows, in front, as the desktop does: here there is none."""

import ctypes
import sys

x11 = ctypes.CDLL("libX11.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XInternAtom.restype = x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XDefaultRootWindow.argtypes = x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
x11.XChangeProperty.argtypes = [
    ctypes.c_void_p,
    *[ctypes.c_ulong] * 3,
    *[ctypes.c_int] * 2,
    ctypes.c_void_p,
    ctypes.c_int,
]

display = x11.XOpenDisplay(None)
window = ctypes.c_ulong(int(sys.argv[1]))
OF_WINDOWS, REPLACE = 33, 0
for name in (b"_NET_CLIENT_LIST", b"_NET_ACTIVE_WINDOW"):
    place = x11.XInternAtom(display, name, 0)
    root = x11.XDefaultRootWindow(display)
    x11.XChangeProperty(display, root, place, OF_WINDOWS, 32, REPLACE, ctypes.byref(window), 1)
x11.XCloseDisplay(display)
